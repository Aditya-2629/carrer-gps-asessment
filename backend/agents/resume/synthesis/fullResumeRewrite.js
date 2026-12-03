/**
 * Dedicated Dynamic Full-Resume LLM Rewrite Pass
 *
 * Rewrites/polishes ALL bullets across every role and project (zero truncation)
 * using full resume context (detectedDomain, targetRole, verifiedYoe, missingRelevantSkills).
 * Preserves already-quantified bullets and upgrades weak/unquantified bullets with
 * domain-authentic STAR phrasing + metricNote (zero [Add metric] brackets).
 */

import { llmGateway } from '../../../ai/gateway/llmGateway.js'
import { ResumeAgentValidator } from '../resumeAgent.validator.js'

const METRIC_NOTE_DEFAULT = 'Verify or adjust this metric with your exact numbers before sending.'

export function buildFullResumeRewritePrompt({
  canonicalResume = {},
  targetRole = 'Professional',
  detectedDomain = 'General',
  verifiedYoe = '5+ years',
  missingRelevantSkills = [],
}) {
  const exps = Array.isArray(canonicalResume?.experiences)
    ? canonicalResume.experiences
    : (Array.isArray(canonicalResume?.experience) ? canonicalResume.experience : [])
  const projs = Array.isArray(canonicalResume?.projects) ? canonicalResume.projects : []

  const bulletItems = []
  exps.forEach((exp, eIdx) => {
    const company = exp?.company || exp?.employer || `Company ${eIdx + 1}`
    const role = exp?.role || exp?.title || targetRole
    const dates = exp?.dates || `${exp?.startDate || ''} - ${exp?.endDate || ''}`
    const isCurrent = Boolean(exp?.isCurrent || /present|current|now/i.test(dates))
    ;(exp?.bullets || []).forEach((b, bIdx) => {
      const text = typeof b === 'string' ? b : (b?.text || b?.original || '')
      if (!text.trim()) return
      const bulletId = (typeof b === 'object' && b?.id) ? b.id : `exp_${eIdx}_b${bIdx}`
      bulletItems.push({ bulletId, section: 'experience', company, role, dates, isCurrentRole: isCurrent, text: text.trim() })
    })
  })

  projs.forEach((proj, pIdx) => {
    const title = proj?.name || proj?.title || `Project ${pIdx + 1}`
    ;(proj?.bullets || []).forEach((b, bIdx) => {
      const text = typeof b === 'string' ? b : (b?.text || b?.original || '')
      if (!text.trim()) return
      const bulletId = (typeof b === 'object' && b?.id) ? b.id : `proj_${pIdx}_b${bIdx}`
      bulletItems.push({ bulletId, section: 'projects', company: title, role: 'Project', dates: proj?.dates || '', isCurrentRole: false, text: text.trim() })
    })
  })

  const rawSummary = typeof canonicalResume?.summary === 'string'
    ? canonicalResume.summary
    : (canonicalResume?.summary?.text || '')

  const rawSkills = Array.isArray(canonicalResume?.skills) ? canonicalResume.skills : []

  const systemPrompt = `You are an elite executive resume writer and domain specialist.
Your task is to polish and upgrade EVERY bullet in the candidate's resume without truncating any role, project, or bullet.

STRICT RULES:
1. PRESERVE ALL ALREADY-QUANTIFIED BULLETS: If a bullet already has real numbers/metrics (e.g., 35%, $1.5M, 20 hours, three days), keep those exact verified numbers intact and only tighten wording/STAR flow if needed.
2. UPGRADE EVERY WEAK/UNQUANTIFIED BULLET DYNAMICALLY: Rewrite in crisp STAR format with realistic, domain-authentic, interview-defensible metrics & outcomes tailored strictly to that exact bullet's industry and task (e.g., Healthcare Claims UAT -> "triaged 40+ defects across 3 release cycles", never generic marketing or batch-ingestion claims).
3. TENSE ACCURACY: Past roles (isCurrentRole=false) MUST always start with strong past-tense verbs (Partnered with, Reviewed, Spearheaded, Automated, Streamlined). Never output "Automate partner with..." or present-tense verbs on past jobs.
4. ZERO BRACKET PLACEHOLDERS: Never output "[Add metric]", "[ADD: ...]", or "[X%]" inside the rewritten bullet text. Instead, include "metricNote": "${METRIC_NOTE_DEFAULT}" when a realistic metric is suggested.
5. YOE SINGLE SOURCE OF TRUTH: Use "${verifiedYoe}" in rewrittenSummary. NEVER substitute a different years-of-experience number.
6. NEVER TRUNCATE: Return an entry in "bullets" for EVERY bulletId provided.
7. CATEGORIZE SKILLS: Group the candidate's skills (plus only genuinely relevant missing skills if natural) into clean categories (e.g., "Business Analysis", "Healthcare Payer", "Data & Reporting", "Tools & Governance").

Return ONLY valid JSON matching:
{
  "rewrittenSummary": "string",
  "categorizedSkills": { "Category Name": ["Skill 1", "Skill 2"] },
  "bullets": [
    {
      "bulletId": "string",
      "original": "string",
      "rewritten": "string",
      "preservedOriginalMetric": boolean,
      "metricNote": "string or null",
      "whyItWorks": "string"
    }
  ]
}`

  const userPrompt = JSON.stringify({
    targetRole,
    detectedDomain,
    verifiedYoe,
    originalSummary: rawSummary,
    existingSkills: rawSkills,
    missingRelevantSkills: missingRelevantSkills.slice(0, 12),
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
  missingRelevantSkills = [],
  model = 'gemini-2.5-flash',
  signal = null,
} = {}) {
  const { bulletItems, messages } = buildFullResumeRewritePrompt({
    canonicalResume,
    targetRole,
    detectedDomain,
    verifiedYoe,
    missingRelevantSkills,
  })

  if (bulletItems.length === 0) return null

  try {
    const res = await llmGateway.generate({
      purpose: 'full_resume_rewrite',
      messages,
      model,
      responseFormat: 'json_object',
      temperature: 0.2,
      maxTokens: 8192,
      signal,
    })

    const parsed = ResumeAgentValidator.cleanAndParse(res?.text || '')
    if (!parsed || typeof parsed !== 'object') return null

    const cleanBrackets = (s) => (typeof s === 'string'
      ? s.replace(/\s*\[(?:ADD|INSERT)[^\]]*\]/gi, '').replace(/\s{2,}/g, ' ').trim()
      : '')

    const bullets = Array.isArray(parsed.bullets)
      ? parsed.bullets.map((b) => ({
          bulletId: b.bulletId,
          original: b.original,
          rewritten: cleanBrackets(b.rewritten || b.original),
          preservedOriginalMetric: Boolean(b.preservedOriginalMetric),
          metricNote: b.metricNote || (b.preservedOriginalMetric ? null : METRIC_NOTE_DEFAULT),
          whyItWorks: b.whyItWorks || 'Upgraded into crisp STAR format with domain-authentic impact.',
        }))
      : []

    return {
      rewrittenSummary: cleanBrackets(parsed.rewrittenSummary || ''),
      categorizedSkills: parsed.categorizedSkills && typeof parsed.categorizedSkills === 'object'
        ? parsed.categorizedSkills
        : null,
      bullets,
    }
  } catch (err) {
    console.warn('[FullResumeRewrite] Skipping dynamic LLM rewrite pass:', err?.message || err)
    return null
  }
}

export default {
  buildFullResumeRewritePrompt,
  runFullResumeRewritePass,
}
