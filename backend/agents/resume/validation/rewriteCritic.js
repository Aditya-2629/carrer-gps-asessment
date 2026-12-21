/**
 * Rewrite Critic — final LLM check after the rewrite pass.
 *
 * The critic only judges; it never rewrites. Issues it finds go back to
 * the writer model in one specific-feedback retry round (fullResumeRewrite).
 * If the critic call fails, times out, or returns unusable JSON, the
 * result is an honest { status: 'degraded', degraded: true, reason } —
 * never a fake pass. Admin sees the degraded flag in the quality gate.
 *
 * Model stays GPT-OSS 120B on OpenRouter (allowFallback: false pins it;
 * the gateway would otherwise walk its fallback chain to other models).
 */

export const CRITIC_MODEL = 'openai/gpt-oss-120b'

export function buildCriticMessages({
  summary = '',
  originalSummary = '',
  bullets = [],
  brief = null,
  codeReviewIssues = [],
  targetRole = 'Professional',
  verifiedYoe = '',
} = {}) {
  const system = `You are the final critic for a rewritten resume (${targetRole}${verifiedYoe ? `, verified experience ${verifiedYoe}` : ', years of experience unverified'}).
You do not rewrite anything. You check the rewritten bullets against their originals and report only real problems:
1. Tense: current-role bullets present tense, ended-role/project bullets past tense, including secondary verbs. Irregular verbs count (went, did, has, built, led).
2. Faltu skill: a woven skill that does not make sense for that bullet's actual original work.
3. Invented experience: claims, tools, scope, or a whole bullet not traceable to the original (flagged new bullets may only prove a skill already in the Skills section).
4. Dropped content: original numbers/qualifiers/tools removed, or sections (certificates, achievements, languages, links, project dates) missing.
5. Generic bullets: filler, buzzwords, repeated openers, responsibility-only phrasing with no specific work.
6. Metric sense: suggested metrics that are implausible for the work, overscaled for a project/IC role, or presented as verified fact. Suggested metrics flagged in addedMetrics are expected; judge only whether the number makes sense.
7. Years of experience: any years claim that contradicts the verified figure${verifiedYoe ? ` (${verifiedYoe})` : ' or invents one'}.
Code already flagged the review items in "codeReviewIssues"; confirm or dismiss each by including it in issues only if it is real.
Return ONLY valid JSON: { "verdict": "pass" | "issues", "issues": [{ "bulletId": "string or null", "type": "tense|skill_no_sense|invented_experience|section_loss|generic_bullet|metric_no_sense|yoe_invented|dropped_number", "detail": "specific problem", "fix": "specific instruction for the writer" }] }
If everything is clean return { "verdict": "pass", "issues": [] }. Do not invent problems to look thorough.`

  const user = JSON.stringify({
    targetRole,
    verifiedYoe: verifiedYoe || null,
    originalSummary,
    rewrittenSummary: summary,
    roles: brief?.roles || [],
    sectionsToPreserve: brief?.sectionsToPreserve || {},
    codeReviewIssues,
    bullets: (Array.isArray(bullets) ? bullets : []).map((b) => ({
      bulletId: b.bulletId,
      section: b.section,
      company: b.company,
      roleTitle: b.roleTitle,
      dates: b.dates,
      isCurrentRole: Boolean(b.isCurrentRole),
      isNewAdded: Boolean(b.isNewAdded),
      original: b.original || '',
      rewritten: b.rewritten || b.rewrittenText || '',
      addedMetrics: b.addedMetrics || [],
      addedKeywords: b.addedKeywords || [],
    })),
  })
  return [{ role: 'system', content: system }, { role: 'user', content: user }]
}

/** Validate critic JSON. Returns null when unusable (caller marks degraded). */
export function parseCriticVerdict(rawText) {
  if (!rawText || typeof rawText !== 'string') return null
  const cleaned = rawText.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '').trim()
  let parsed
  try { parsed = JSON.parse(cleaned) } catch { return null }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  if (parsed.verdict !== 'pass' && parsed.verdict !== 'issues') return null
  if (!Array.isArray(parsed.issues)) return null
  const issues = []
  for (const issue of parsed.issues) {
    if (!issue || typeof issue !== 'object') return null
    if (typeof issue.detail !== 'string' || !issue.detail.trim()) return null
    issues.push({
      type: typeof issue.type === 'string' && issue.type ? issue.type : 'critic_issue',
      severity: 'error',
      bulletId: issue.bulletId ? String(issue.bulletId) : null,
      detail: issue.detail.trim(),
      fix: typeof issue.fix === 'string' && issue.fix.trim()
        ? issue.fix.trim()
        : 'Fix this issue while keeping the bullet traceable to the original.',
      source: 'critic',
    })
  }
  // A "pass" that still lists issues is an issues verdict.
  const verdict = issues.length > 0 ? 'issues' : parsed.verdict
  if (verdict === 'issues' && issues.length === 0) return null
  return { verdict, issues }
}

function withTimeout(promise, timeoutMs) {
  if (!timeoutMs || timeoutMs <= 0) return promise
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`critic timed out after ${timeoutMs}ms`)), timeoutMs)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

/**
 * Run the critic. llmGenerate is injected (gateway in production, stub in
 * tests) with the llmGateway.generate signature.
 * Returns { status: 'passed'|'issues_found'|'degraded', degraded, reason?,
 *           issues, model, tokens }.
 */
export async function runRewriteCritic({
  llmGenerate,
  summary = '',
  originalSummary = '',
  bullets = [],
  brief = null,
  codeReviewIssues = [],
  targetRole = 'Professional',
  verifiedYoe = '',
  model = CRITIC_MODEL,
  timeoutMs = 60000,
  signal = null,
} = {}) {
  if (typeof llmGenerate !== 'function') {
    return { status: 'degraded', degraded: true, reason: 'critic_not_configured', issues: [], model }
  }
  if (!Array.isArray(bullets) || bullets.length === 0) {
    return { status: 'degraded', degraded: true, reason: 'no_bullets_to_criticize', issues: [], model }
  }
  try {
    const res = await withTimeout(llmGenerate({
      purpose: 'resume_qa_critic',
      model,
      preferredProvider: 'openrouter',
      excludeProvider: 'groq',
      allowFallback: false,
      responseFormat: 'json_object',
      reasoning: { effort: 'low' },
      temperature: 0.1,
      maxTokens: 4000,
      signal,
      messages: buildCriticMessages({ summary, originalSummary, bullets, brief, codeReviewIssues, targetRole, verifiedYoe }),
    }), timeoutMs)
    const verdict = parseCriticVerdict(String(res?.text || ''))
    if (!verdict) {
      return {
        status: 'degraded', degraded: true, reason: 'critic_output_unusable',
        issues: [], model: res?.actualModel || model, tokens: res?.tokens || null,
      }
    }
    return {
      status: verdict.verdict === 'pass' ? 'passed' : 'issues_found',
      degraded: false,
      issues: verdict.issues,
      model: res?.actualModel || model,
      provider: res?.provider || 'openrouter',
      tokens: res?.tokens || null,
    }
  } catch (err) {
    return {
      status: 'degraded', degraded: true,
      reason: `critic_failed: ${err?.message || err}`,
      issues: [], model,
    }
  }
}

/** Specific-feedback retry prompt: model fixes only the flagged bullets. */
export function buildFixRetryMessages({
  bullets = [],
  issues = [],
  summary = '',
  originalSummary = '',
  brief = null,
  targetRole = 'Professional',
  verifiedYoe = '',
} = {}) {
  const flaggedIds = new Set(issues.map((i) => i.bulletId).filter(Boolean))
  const summaryFlagged = issues.some((i) => !i.bulletId)
  const system = `You are fixing specific problems in a rewritten resume (${targetRole}${verifiedYoe ? `, verified experience ${verifiedYoe}` : ''}).
Rules:
1. Fix only the listed issues. Keep every other word that is already correct, including verified numbers and qualifiers.
2. Stay traceable to each bullet's original work. Never invent experience, tools, employers, or years of experience.
3. Current-role bullets present tense, ended-role/project bullets past tense (irregular verbs included).
4. A skill stays only where it makes sense for that bullet's work; a suggested metric stays only where a number naturally fits, listed in addedMetrics.
5. Return every flagged bulletId exactly once${summaryFlagged ? ', plus fixedSummary if the summary was flagged' : ''}.
Return ONLY valid JSON: { ${summaryFlagged ? '"fixedSummary": "string", ' : ''}"bullets": [{ "bulletId": "string", "rewritten": "string", "isNewAdded": false, "addedMetrics": ["string"], "addedKeywords": ["string"], "focusNote": "string" }] }`
  const user = JSON.stringify({
    issues: issues.map(({ bulletId, type, detail, fix }) => ({ bulletId, type, detail, fix })),
    ...(summaryFlagged ? { originalSummary, currentSummary: summary } : {}),
    roles: brief?.roles || [],
    bullets: (Array.isArray(bullets) ? bullets : [])
      .filter((b) => flaggedIds.has(b.bulletId))
      .map((b) => ({
        bulletId: b.bulletId, section: b.section, company: b.company,
        isCurrentRole: Boolean(b.isCurrentRole), isNewAdded: Boolean(b.isNewAdded),
        original: b.original || '', currentRewritten: b.rewritten || b.rewrittenText || '',
        addedMetrics: b.addedMetrics || [], addedKeywords: b.addedKeywords || [],
      })),
  })
  return [{ role: 'system', content: system }, { role: 'user', content: user }]
}

export default { runRewriteCritic, buildCriticMessages, parseCriticVerdict, buildFixRetryMessages, CRITIC_MODEL }
