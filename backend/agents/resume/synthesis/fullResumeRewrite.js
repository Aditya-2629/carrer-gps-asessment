/**
 * Dedicated Dynamic Full-Resume LLM Rewrite Pass
 *
 * Rewrites/polishes ALL bullets across every role and project (zero truncation)
 * using full resume context (detectedDomain, targetRole, verifiedYoe, missingRelevantSkills).
 * Preserves already-quantified bullets and upgrades weak/unquantified bullets with
 * domain-authentic STAR phrasing + addedMetrics, addedKeywords, and focusNote.
 */

import { llmGateway } from '../../../ai/gateway/llmGateway.js'
import { ResumeAgentValidator } from '../resumeAgent.validator.js'

const METRIC_NOTE_DEFAULT = 'Verify or adjust this metric with your exact numbers before sending.'

export function extractAddedMetrics(original = '', rewritten = '') {
  if (!rewritten || typeof rewritten !== 'string') return []
  const origLower = (original || '').toLowerCase()
  const metricMatches = rewritten.match(
    /(?:\$[\d,.]+[kmb]?|\b\d+(?:\.\d+)?%|\b\d+\+?\s*(?:UAT\s+defects?|defects?|bugs?|release\s+cycles?|cycles?|claims?|providers?|clinics?|reports?|dashboards?|stakeholders?|teams?|hours?|hrs?|days?|weeks?|months?|records?|rows?|queries|pipelines?|workflows?|k\b|m\b))/gi
  ) || []
  const unique = []
  for (const m of metricMatches) {
    const clean = m.trim()
    if (clean && !origLower.includes(clean.toLowerCase()) && !unique.includes(clean)) {
      unique.push(clean)
    }
  }
  return unique
}

export function extractAddedKeywords(original = '', rewritten = '', candidateKeywords = []) {
  if (!rewritten || typeof rewritten !== 'string' || !Array.isArray(candidateKeywords)) return []
  const origLower = (original || '').toLowerCase()
  const rwLower = rewritten.toLowerCase()
  const added = []
  for (const kw of candidateKeywords) {
    const k = typeof kw === 'string' ? kw.trim() : (kw?.keyword || kw?.name || '').trim()
    if (!k || k.length < 2) continue
    const kLower = k.toLowerCase()
    if (rwLower.includes(kLower) && !origLower.includes(kLower) && !added.includes(k)) {
      added.push(k)
    }
  }
  return added
}

export function buildFullResumeRewritePrompt({
  canonicalResume = {},
  targetRole = 'Professional',
  detectedDomain = 'General',
  verifiedYoe = '5+ years',
  priorityMissingSkills = [],
  unprovenSkillsInResume = [],
  missingRelevantSkills = [],
}) {
  const exps = Array.isArray(canonicalResume?.experiences)
    ? canonicalResume.experiences
    : (Array.isArray(canonicalResume?.experience) ? canonicalResume.experience : [])
  const projs = Array.isArray(canonicalResume?.projects) ? canonicalResume.projects : []

  const bulletItems = []
  exps.forEach((exp, eIdx) => {
    const company = exp?.company || exp?.employer || `Company ${eIdx + 1}`
    const roleTitle = exp?.role || exp?.title || targetRole
    const dates = exp?.dates || `${exp?.startDate || ''} - ${exp?.endDate || ''}`
    const isCurrent = Boolean(exp?.isCurrent || /present|current|now/i.test(dates))
    ;(exp?.bullets || []).forEach((b, bIdx) => {
      const text = typeof b === 'string' ? b : (b?.text || b?.original || '')
      if (!text.trim()) return
      const bulletId = (typeof b === 'object' && b?.id) ? b.id : `experience_${eIdx}_b${bIdx}`
      bulletItems.push({ bulletId, section: 'experience', company, roleTitle, dates, isCurrentRole: isCurrent, text: text.trim() })
    })
  })

  projs.forEach((proj, pIdx) => {
    const title = proj?.name || proj?.title || `Project ${pIdx + 1}`
    ;(proj?.bullets || []).forEach((b, bIdx) => {
      const text = typeof b === 'string' ? b : (b?.text || b?.original || '')
      if (!text.trim()) return
      const bulletId = (typeof b === 'object' && b?.id) ? b.id : `projects_${pIdx}_b${bIdx}`
      bulletItems.push({ bulletId, section: 'projects', company: title, roleTitle: 'Project', dates: proj?.dates || '', isCurrentRole: false, text: text.trim() })
    })
  })

  const rawSummary = typeof canonicalResume?.summary === 'string'
    ? canonicalResume.summary
    : (canonicalResume?.summary?.text || '')

  const rawSkills = Array.isArray(canonicalResume?.skills) ? canonicalResume.skills : []

  const effectivePriorityMissing = Array.isArray(priorityMissingSkills) && priorityMissingSkills.length > 0
    ? priorityMissingSkills
    : (Array.isArray(missingRelevantSkills) ? missingRelevantSkills : [])
  const effectiveUnproven = Array.isArray(unprovenSkillsInResume) ? unprovenSkillsInResume : []

  const systemPrompt = `You are an elite executive resume writer and domain specialist.
Your task is to polish and upgrade EVERY bullet in the candidate's resume without truncating any role, project, or bullet.

STRICT RULES:
1. PRESERVE ALL VERIFIED NUMBERS & METRICS: If a bullet already has real numbers/metrics (e.g., $1.5M, 35%, 41%, 14%, 20 hours, three days), keep 100% of those exact verified numbers intact while still tightening bloated phrasing around them.
2. TRUE EXECUTIVE REWRITING (NO LAZY TAIL-APPENDING):
   - NEVER copy a weak bullet verbatim and merely append ", resolving X+" or ", tracking Y+" at the end.
   - Restructure every weak bullet into crisp Action + Mechanism + Outcome (18-30 words): lead with a strong past-tense power verb (Spearheaded, Architected, Consolidated, Streamlined, Automated), cut filler ("approximately", "helped support", "worked with ... to"), and make the business/technical impact unmistakably clear.
   - Vary metric types naturally across bullets (% cycle/effort saved, $ cost avoidance, # claims/SKUs/records, defect catch count, SLA/turnaround days) so no two bullets repeat the same metric pattern.
   - NEVER repeat "100%" across multiple bullets — prefer concrete outcomes like "zero post-launch defects" or "full end-to-end traceability".
3. 100% SKILL COVERAGE + NEW ADDED BULLETS:
   - EVERY skill in "priorityMissingSkills" and relevant "unprovenSkillsInResume" MUST appear naturally inside an Experience or Project bullet.
   - Either weave each skill seamlessly into the most relevant existing bullet, OR create a clean, grounded NEW bullet ("isNewAdded": true) tied to that role's real context (company & roleTitle) — allow up to 3-4 "isNewAdded": true bullets if needed so zero priority skills are left orphaned. Zero static templates.
4. TENSE ACCURACY: Past roles (isCurrentRole=false) MUST always start with strong past-tense verbs (Partnered with, Reviewed, Spearheaded, Automated, Streamlined). Never output "Automate partner with..." or present-tense verbs on past jobs.
5. ZERO BRACKET PLACEHOLDERS: Never output "[Add metric]", "[ADD: ...]", or "[X%]" inside the rewritten bullet text.
6. YOE SINGLE SOURCE OF TRUTH: Use "${verifiedYoe}" in rewrittenSummary. NEVER substitute a different years-of-experience number.
7. NEVER TRUNCATE & NEVER RETURN EMPTY/UNCHANGED REWRITES WITH TAGS: Return an entry in "bullets" for EVERY bulletId provided, plus any "isNewAdded": true bullets. For existing bullets use the exact input "bulletId"; for new bullets use "<rolePrefix>_new_1" (e.g. "experience_0_new_1" or "exp_001_new_1"). Do NOT echo "original", "roleTitle", or "company" in JSON. Whenever "addedMetrics" or "addedKeywords" is non-empty, "rewritten" MUST contain the full updated bullet text (never empty, never identical to original).
8. SPOTLIGHT WHAT CHANGED: For each bullet, populate:
   - "isNewAdded": boolean (false for rewritten existing bullets, true for newly created skill-coverage bullets)
   - "addedMetrics": ONLY numeric/count/time/cost measures newly added (must contain digits/numbers, e.g. ["40+ UAT defects", "3 release cycles", "28% faster"]) or [] if original already had metrics. NEVER put skill/methodology phrases here.
   - "addedKeywords": exact target skills or methodology phrases naturally woven into this bullet (e.g. ["Requirements traceability", "descriptive and correlational statistics"]) or [].
   - "focusNote": 1-line simple English note explaining what changed and why it helps.
9. CATEGORIZE SKILLS: Group the candidate's skills (plus only genuinely relevant missing skills if natural) into clean categories (e.g., "Business Analysis", "Healthcare Payer", "Data & Reporting", "Tools & Governance").

Return ONLY valid JSON matching:
{
  "rewrittenSummary": "string",
  "categorizedSkills": { "Category Name": ["Skill 1", "Skill 2"] },
  "bullets": [
    {
      "bulletId": "string",
      "rewritten": "string",
      "isNewAdded": false,
      "addedMetrics": ["string"],
      "addedKeywords": ["string"],
      "focusNote": "string"
    }
  ]
}`

  const userPrompt = JSON.stringify({
    targetRole,
    detectedDomain,
    verifiedYoe,
    originalSummary: rawSummary,
    existingSkills: rawSkills,
    priorityMissingSkills: effectivePriorityMissing.slice(0, 15),
    unprovenSkillsInResume: effectiveUnproven.slice(0, 15),
    bullets: bulletItems,
  })

  return {
    bulletItems,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
  }
}

export async function runFullResumeRewritePass({
  canonicalResume = {},
  targetRole = 'Professional',
  detectedDomain = 'General',
  verifiedYoe = '5+ years',
  priorityMissingSkills = [],
  unprovenSkillsInResume = [],
  missingRelevantSkills = [],
  model = 'google/gemini-3.5-flash-lite',
  signal = null,
} = {}) {
  const { bulletItems, messages } = buildFullResumeRewritePrompt({
    canonicalResume,
    targetRole,
    detectedDomain,
    verifiedYoe,
    priorityMissingSkills,
    unprovenSkillsInResume,
    missingRelevantSkills,
  })
  const allTargetKeywords = [
    ...(Array.isArray(priorityMissingSkills) ? priorityMissingSkills : []),
    ...(Array.isArray(unprovenSkillsInResume) ? unprovenSkillsInResume : []),
    ...(Array.isArray(missingRelevantSkills) ? missingRelevantSkills : []),
  ]

  if (bulletItems.length === 0) return null

  const metaById = new Map(bulletItems.map((b) => [b.bulletId, b]))
  const roleMetaByPrefix = new Map()
  for (const item of bulletItems) {
    const prefix = String(item.bulletId || '').replace(/_(?:b\d+|new_\d+)$/i, '')
    if (prefix && !roleMetaByPrefix.has(prefix)) {
      roleMetaByPrefix.set(prefix, item)
    }
  }
  const resolveRoleMeta = (bulletId = '') => {
    if (metaById.has(bulletId)) return metaById.get(bulletId)
    const prefix = String(bulletId || '').replace(/_(?:b\d+|new_?\d*)$/i, '')
    if (prefix && roleMetaByPrefix.has(prefix)) return roleMetaByPrefix.get(prefix)
    for (const [p, item] of roleMetaByPrefix.entries()) {
      if (String(bulletId || '').startsWith(p)) return item
    }
    return bulletItems[0] || {}
  }

  try {
    const res = await llmGateway.generate({
      purpose: 'full_resume_rewrite',
      messages,
      model,
      preferredProvider: 'openrouter',
      excludeProvider: 'groq',
      responseFormat: 'json_object',
      reasoning: { effort: 'low' },
      temperature: 0.2,
      maxTokens: 10000,
      signal,
    })

    const rawText = String(res?.text || '')
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim()
    let parsed = null
    try {
      parsed = JSON.parse(rawText)
    } catch {
      parsed = ResumeAgentValidator.cleanAndParse(rawText)
    }
    if (!parsed || typeof parsed !== 'object') {
      throw new Error(`Invalid JSON from ${res?.provider || 'openrouter'}/${res?.actualModel || model}`)
    }

    const cleanBrackets = (s) => (typeof s === 'string'
      ? s.replace(/\s*\[(?:ADD|INSERT)[^\]]*\]/gi, '').replace(/\s{2,}/g, ' ').trim()
      : '')

    const bullets = Array.isArray(parsed.bullets)
      ? parsed.bullets.map((b) => {
          const meta = resolveRoleMeta(b.bulletId)
          const isNewAdded = Boolean(b.isNewAdded)
          const original = isNewAdded ? '' : (meta.text || b.original || '')
          const rewritten = cleanBrackets(b.rewritten || original)
          const isUnchanged = !rewritten || (!isNewAdded && rewritten.toLowerCase() === original.trim().toLowerCase())

          let addedMetrics = []
          let addedKeywords = []
          if (!isUnchanged) {
            const rawMetrics = Array.isArray(b.addedMetrics) && b.addedMetrics.length > 0
              ? b.addedMetrics.map((m) => String(m).trim()).filter(Boolean)
              : extractAddedMetrics(original, rewritten)
            const rawKeywords = Array.isArray(b.addedKeywords) && b.addedKeywords.length > 0
              ? b.addedKeywords.map((k) => String(k).trim()).filter(Boolean)
              : extractAddedKeywords(original, rewritten, allTargetKeywords)

            // Reserve addedMetrics strictly for numeric/count/time/cost measures; move non-numeric phrases to addedKeywords
            const movedToKeywords = []
            for (const m of rawMetrics) {
              if (/\d/.test(m)) {
                addedMetrics.push(m)
              } else {
                movedToKeywords.push(m)
              }
            }
            addedKeywords = [...new Set([...rawKeywords, ...movedToKeywords])]
          }
          const focusNote = String(
            b.focusNote || b.whyItWorks || 'Upgraded into crisp past-tense STAR format with domain-authentic impact.'
          ).trim()
          return {
            bulletId: b.bulletId || `new_added_${meta.company || 'role'}`,
            roleTitle: b.roleTitle || meta.roleTitle || targetRole,
            company: b.company || meta.company || '',
            original,
            rewritten,
            isNewAdded: Boolean(b.isNewAdded),
            addedMetrics,
            addedKeywords,
            focusNote,
            metricNote: addedMetrics.length > 0 ? METRIC_NOTE_DEFAULT : null,
            whyItWorks: focusNote,
          }
        })
      : []

    return {
      provider: res?.provider || 'openrouter',
      model: res?.actualModel || model,
      tokens: res?.tokens || null,
      rewrittenSummary: cleanBrackets(parsed.rewrittenSummary || ''),
      categorizedSkills: parsed.categorizedSkills && typeof parsed.categorizedSkills === 'object'
        ? parsed.categorizedSkills
        : null,
      bullets,
    }
  } catch (err) {
    console.error('[FullResumeRewrite] LLM rewrite pass failed:', err?.message || err, {
      statusCode: err?.statusCode,
      provider: err?.provider,
      model,
    })
    return null
  }
}

export default {
  buildFullResumeRewritePrompt,
  runFullResumeRewritePass,
  extractAddedMetrics,
  extractAddedKeywords,
}
