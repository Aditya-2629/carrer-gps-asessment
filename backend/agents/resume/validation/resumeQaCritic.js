/**
 * Magic QA Critic Agent — Final Full-Resume Quality Gate
 *
 * Inspects the complete assembled updated resume (Summary + all rewritten / NEW ADDED
 * bullets + Categorized Skills) via a dedicated OpenRouter LLM pass (maxTokens: 8192)
 * plus a deterministic safety sweep to eliminate:
 *  - Stemmed typos (Examin, Replac, Compar) & broken verbs (Automate partner, Review on past roles)
 *  - Robotic / AI buzzwords
 *  - Keyword stuffing or duplicate synonyms
 *  - Metric repetition / domain nonsense / YOE mismatches
 */

import { llmGateway } from '../../../ai/gateway/llmGateway.js'
import { ResumeAgentValidator } from '../resumeAgent.validator.js'
import { normalizeAtsPunctuation, hasSkillOrSynonym } from '../synthesis/fullResumeRewrite.js'

const STEMMED_TYPO_FIXES = [
  [/\bExamin\b/g, 'Examined'],
  [/\bReplac\b/g, 'Replaced'],
  [/\bCompar\b/g, 'Compared'],
  [/\bInvestigat\b/g, 'Investigated'],
  [/\bAutomate\s+partner\s+with\b/gi, 'Partnered with'],
  [/\bAutomated\s+partner\s+with\b/gi, 'Partnered with'],
]

const AI_BUZZWORD_REPLACEMENTS = [
  [/\bsynergistic(?:ally)?\b/gi, 'collaborative'],
  [/\brevolutionize[sd]?\b/gi, 'modernized'],
  [/\bgame-changing\b/gi, 'high-impact'],
  [/\bcutting-edge\b/gi, 'modern'],
]

export function applyDeterministicQaSweep({ summary = '', bullets = [], verifiedYoe = '' } = {}) {
  const issuesFixed = []

  const fixText = (txt, label) => {
    if (!txt || typeof txt !== 'string') return txt
    let out = normalizeAtsPunctuation(txt)
    for (const [re, rep] of STEMMED_TYPO_FIXES) {
      if (re.test(out)) {
        out = out.replace(re, rep)
        issuesFixed.push(`${label}: fixed stemmed/broken verb`)
      }
    }
    for (const [re, rep] of AI_BUZZWORD_REPLACEMENTS) {
      if (re.test(out)) {
        out = out.replace(re, rep)
        issuesFixed.push(`${label}: humanized AI buzzword`)
      }
    }
    return out.replace(/\s{2,}/g, ' ').trim()
  }

  let fixedSummary = fixText(summary, 'summary')
  if (verifiedYoe && /\b\d+\+?\s*years?\b/i.test(fixedSummary) && !fixedSummary.toLowerCase().includes(verifiedYoe.toLowerCase())) {
    fixedSummary = fixedSummary.replace(/\b\d+\+?\s*years?\b/i, verifiedYoe)
    issuesFixed.push(`summary: enforced ${verifiedYoe}`)
  }

  let seen100Pct = 0
  const fixedBullets = (Array.isArray(bullets) ? bullets : []).map((b, idx) => {
    if (!b || typeof b !== 'object') return b
    const rwKey = b.rewrittenText ? 'rewrittenText' : (b.rewritten ? 'rewritten' : 'readyToUseRewrite')
    const rawRw = b[rwKey] || b.rewritten || b.rewrittenText || b.readyToUseRewrite || ''
    let cleanRw = fixText(rawRw, b.bulletId || `bullet_${idx}`)
    const origLower = String(b.original || b.originalText || '').toLowerCase()
    const isProjectBullet = /^proj/i.test(String(b.bulletId || '')) || String(b.roleTitle || '').toLowerCase() === 'project'
    if (isProjectBullet) {
      if (/\$\s*\d+(?:\.\d+)?\s*[mb]\b/i.test(cleanRw) && !/\$\s*\d+(?:\.\d+)?\s*[mb]\b/i.test(origLower)) {
        cleanRw = cleanRw
          .replace(/(?:driving|influencing|guiding|supporting|worth|of)\s+\$\s*\d+(?:\.\d+)?\s*[mb]\+?\s*(?:in\s+)?(?:investment\s+decisions?|revenue|savings|budget)?/gi, 'supporting key analytical decisions')
          .replace(/\$\s*\d+(?:\.\d+)?\s*[mb]\+?/gi, 'key')
          .replace(/\s{2,}/g, ' ')
          .trim()
        issuesFixed.push(`${b.bulletId || `bullet_${idx}`}: removed ungrounded $M claim from Project bullet`)
      }
      if (/\b\d+(?:\.\d+)?\s*tb\b/i.test(cleanRw) && !/\b\d+(?:\.\d+)?\s*tb\b/i.test(origLower)) {
        cleanRw = cleanRw.replace(/\b\d+(?:\.\d+)?\s*tb\b/gi, '50K+ records').replace(/\s{2,}/g, ' ').trim()
        issuesFixed.push(`${b.bulletId || `bullet_${idx}`}: scaled TB claim to realistic project dataset size`)
      }
    }
    if (/\b100%/.test(cleanRw) && !origLower.includes('100%')) {
      seen100Pct += 1
      if (seen100Pct > 1) {
        cleanRw = cleanRw
          .replace(/\b100%\s+traceability\b/gi, 'full end-to-end traceability')
          .replace(/\b100%\s+accuracy\b/gi, 'zero post-launch defects')
          .replace(/\b100%\s+/gi, 'full ')
          .replace(/\s{2,}/g, ' ')
          .trim()
        issuesFixed.push(`${b.bulletId || `bullet_${idx}`}: replaced repeated 100% with concrete outcome`)
      }
    }
    return {
      ...b,
      ...(b.rewrittenText !== undefined ? { rewrittenText: cleanRw } : {}),
      ...(b.rewritten !== undefined ? { rewritten: cleanRw } : {}),
      ...(b.readyToUseRewrite !== undefined ? { readyToUseRewrite: cleanRw } : {}),
    }
  })

  return {
    summary: fixedSummary,
    bullets: fixedBullets,
    issuesFixed,
    fixedCount: issuesFixed.length,
  }
}

export async function runResumeQaCritic({
  summary = '',
  bullets = [],
  categorizedSkills = null,
  verifiedYoe = '',
  targetRole = 'Professional',
  model = 'openai/gpt-oss-120b',
  fallbackModel = 'google/gemini-2.5-flash',
  signal = null,
} = {}) {
  // Always run deterministic safety sweep first
  const localPass = applyDeterministicQaSweep({ summary, bullets, verifiedYoe })
  let currentSummary = localPass.summary
  let currentBullets = localPass.bullets
  const allIssuesFixed = [...localPass.issuesFixed]

  if (currentBullets.length === 0) {
    // Unchanged-bullet & literal-substring metadata guard
  currentBullets = currentBullets.map((b) => {
    const rwText = String(b?.rewrittenText || b?.rewritten || b?.readyToUseRewrite || '').trim()
    const origText = String(b?.original || b?.originalText || '').trim()
    if (!rwText || (!b?.isNewAdded && origText && rwText === origText)) {
      return { ...b, addedMetrics: [], addedKeywords: [] }
    }
    const rwLow = rwText.toLowerCase()
    return {
      ...b,
      ...(Array.isArray(b.addedKeywords) ? { addedKeywords: b.addedKeywords.filter((k) => rwLow.includes(String(k).toLowerCase())) } : {}),
      ...(Array.isArray(b.addedMetrics) ? { addedMetrics: b.addedMetrics.filter((m) => rwLow.includes(String(m).toLowerCase())) } : {}),
    }
  })

  console.log(`[ResumeQACritic] fixedCount=${allIssuesFixed.length} issuesFixed=${JSON.stringify(allIssuesFixed)}`)
    return { summary: currentSummary, bullets: currentBullets, categorizedSkills, fixedCount: allIssuesFixed.length, issuesFixed: allIssuesFixed }
  }

  let lastTokens = null
  const qaMessages = [
    {
      role: 'system',
      content: `You are the final Magic QA Critic Agent reviewing a complete updated resume for ${targetRole} (${verifiedYoe}).
Check for ANY defects:
1. Grammar & Tense: Zero stemmed typos (Examin, Replac, Compar) or broken verbs (Automate partner, Review on past roles).
2. Humanized Tone: Natural, concise, senior-human phrasing (no AI clichés).
3. Keyword Integration: Target keywords woven smoothly (no stuffing, no duplicate synonyms).
4. Metric Sanity & Repetition: Realistic domain metrics (MAX 1-2 metrics per bullet — flag stacked 4+ numbers), NO $M or TB claims on Projects/entry-level bullets, varied openers/metrics, exact YOE (${verifiedYoe}), and NO repeated "100%" across bullets (replace extra "100%" with concrete outcomes like "zero post-launch defects" or "full end-to-end traceability").

Return ONLY valid JSON:
{
  "fixedSummary": "string (only if summary needed a fix, else empty string)",
  "bulletFixes": [
    { "bulletId": "string", "rewritten": "string", "issue": "string" }
  ],
  "issuesFixed": ["string"]
}`,
    },
    {
      role: 'user',
      content: JSON.stringify({
        verifiedYoe,
        targetRole,
        summary: currentSummary,
        categorizedSkills,
        bullets: currentBullets.map((b) => ({
          bulletId: b.bulletId,
          rewritten: b.rewrittenText || b.rewritten || b.readyToUseRewrite || '',
        })),
      }),
    },
  ]
  try {
    let res
    try {
      res = await llmGateway.generate({
        purpose: 'resume_qa_critic',
        model,
        preferredProvider: 'openrouter',
        excludeProvider: 'groq',
        responseFormat: 'json_object',
        reasoning: { effort: 'low' },
        temperature: 0.1,
        maxTokens: 8192,
        signal,
        messages: qaMessages,
      })
    } catch (primaryErr) {
      if (fallbackModel && fallbackModel !== model) {
        console.warn(`[ResumeQACritic] Primary model ${model} failed (${primaryErr?.message}); falling back to ${fallbackModel}`)
        res = await llmGateway.generate({
          purpose: 'resume_qa_critic',
          model: fallbackModel,
          preferredProvider: 'openrouter',
          excludeProvider: 'groq',
          responseFormat: 'json_object',
          reasoning: { effort: 'low' },
          temperature: 0.1,
          maxTokens: 8192,
          signal,
          messages: qaMessages,
        })
      } else {
        throw primaryErr
      }
    }

    lastTokens = res?.tokens || null
    const rawQaText = String(res?.text || '')
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim()
    let parsed = null
    try {
      parsed = JSON.parse(rawQaText)
    } catch {
      parsed = ResumeAgentValidator.cleanAndParse(rawQaText)
    }
    if (parsed && typeof parsed === 'object') {
      if (parsed.fixedSummary && typeof parsed.fixedSummary === 'string' && parsed.fixedSummary.trim()) {
        currentSummary = normalizeAtsPunctuation(parsed.fixedSummary).trim()
      }
      if (Array.isArray(parsed.bulletFixes) && parsed.bulletFixes.length > 0) {
        const fixMap = new Map(parsed.bulletFixes.map((f) => [f.bulletId, f]))
        currentBullets = currentBullets.map((b) => {
          const fix = fixMap.get(b.bulletId)
          if (!fix?.rewritten) return b
          const cleanFix = normalizeAtsPunctuation(fix.rewritten).trim()
          return {
            ...b,
            ...(b.rewrittenText !== undefined ? { rewrittenText: cleanFix } : {}),
            ...(b.rewritten !== undefined ? { rewritten: cleanFix } : {}),
            ...(b.readyToUseRewrite !== undefined ? { readyToUseRewrite: cleanFix } : {}),
          }
        })
      }
      if (Array.isArray(parsed.issuesFixed)) {
        allIssuesFixed.push(...parsed.issuesFixed.map(String))
      }
    }
  } catch (err) {
    console.error('[ResumeQACritic] LLM critic failed:', err?.message || err, {
      statusCode: err?.statusCode,
      provider: err?.provider,
      model,
    })
  }

  // Unchanged-bullet & literal-substring metadata guard + ATS punctuation normalization
  currentBullets = currentBullets.map((b) => {
    const rwText = normalizeAtsPunctuation(String(b?.rewrittenText || b?.rewritten || b?.readyToUseRewrite || '')).trim()
    const origText = normalizeAtsPunctuation(String(b?.original || b?.originalText || '')).trim()
    if (!rwText || (!b?.isNewAdded && origText && rwText === origText)) {
      return { ...b, addedMetrics: [], addedKeywords: [] }
    }
    const rwLow = rwText.toLowerCase()
    return {
      ...b,
      ...(b.rewrittenText !== undefined ? { rewrittenText: rwText } : {}),
      ...(b.rewritten !== undefined ? { rewritten: rwText } : {}),
      ...(b.readyToUseRewrite !== undefined ? { readyToUseRewrite: rwText } : {}),
      ...(Array.isArray(b.addedKeywords)
        ? { addedKeywords: b.addedKeywords.map((k) => normalizeAtsPunctuation(String(k)).trim()).filter((k) => k && rwLow.includes(k.toLowerCase()) && (b.isNewAdded || !hasSkillOrSynonym(origText, k))) }
        : {}),
      ...(Array.isArray(b.addedMetrics)
        ? { addedMetrics: b.addedMetrics.map((m) => normalizeAtsPunctuation(String(m)).trim()).filter((m) => m && rwLow.includes(m.toLowerCase())) }
        : {}),
    }
  })

  const normalizedCategorizedSkills = categorizedSkills && typeof categorizedSkills === 'object'
    ? Object.fromEntries(
        Object.entries(categorizedSkills).map(([cat, skills]) => [
          normalizeAtsPunctuation(String(cat)).trim(),
          Array.isArray(skills) ? skills.map((sk) => normalizeAtsPunctuation(String(sk)).trim()).filter(Boolean) : [],
        ])
      )
    : categorizedSkills

  console.log(`[ResumeQACritic] fixedCount=${allIssuesFixed.length} issuesFixed=${JSON.stringify(allIssuesFixed)}`)
  return {
    summary: normalizeAtsPunctuation(currentSummary),
    bullets: currentBullets,
    categorizedSkills: normalizedCategorizedSkills,
    fixedCount: allIssuesFixed.length,
    issuesFixed: allIssuesFixed,
    tokens: lastTokens,
  }
}

export default {
  applyDeterministicQaSweep,
  runResumeQaCritic,
}
