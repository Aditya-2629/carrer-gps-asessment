/**
 * Diagnosis judge — deterministic genericness + evidence-grounding gate for
 * the dynamic (shadow) diagnosis.
 *
 * The existing judgeAgent scores full reports / bullet rewrites on a
 * 7-dimension rubric; it has no notion of evidence ids or a swap test, so
 * it cannot gate a diagnosis. This judge reuses its banned-slop pattern
 * (passed in by the adapter when available) and adds diagnosis-specific
 * checks:
 *
 *  1. Schema completeness.
 *  2. Evidence grounding: every cited ref exists in the dossier; the
 *     primary cause cites at least two independent evidence items.
 *  3. Number grounding: numbers in the bottleneck/cause text must exist
 *     in the dossier (no invented metrics).
 *  4. Swap test (genericness): the text must touch candidate-specific
 *     tokens (role, visa, missing skills, channels, past titles...). A
 *     diagnosis that fits any other user unchanged fails.
 *  5. Honesty: no hiring predictions / guarantees / success percentages.
 *  6. Playbook discipline: used situation ids must come from the
 *     reference list actually provided.
 *  7. Missing-data discipline: no LinkedIn claim when LinkedIn data does
 *     not exist.
 *
 * A failed diagnosis gets ONE rewrite with these flags as feedback; if it
 * still fails it is stored as JUDGE_REJECTED (shadow mode — the candidate
 * never sees it either way).
 */

import { dossierNumbers, dossierSpecificTokens } from './causeDossier.js'

const GENERIC_PHRASES = [
  /\bimprove your resume\b/i,
  /\bnetwork more\b/i,
  /\bapply (to )?more jobs\b/i,
  /\bstand out from the crowd\b/i,
  /\bin today'?s (competitive|job) market\b/i,
  /\bkey to success\b/i,
  /\btake your career to the next level\b/i,
]

const PREDICTION_PATTERNS = [
  /\bwill (get|receive|land|secure) (a |an |the )?(job|offer|interview|callback)/i,
  /\bguarantee/i,
  /\b\d+\s*%\s*(chance|probability|likelihood) of (getting|landing|an offer|a job)/i,
  /\b(predict|forecast)s?\b.*\b(hiring|offer|callback)/i,
]

const DEFAULT_BANNED_SLOP =
  /\b(spearheaded|leveraged|synerg(y|istic)|cutting-edge|results-driven|passionate|pivotal|instrumental|testament to|proven track record|delved|seamlessly integrated)\b/i

function textOf(diagnosis) {
  // EVERY text field is judged. Checking only bottleneck/cause fields let
  // invented claims hide in unknowns / firstTest / confidenceReason /
  // whyLessLikely / whatWouldConfirm / playbookFit.note.
  if (!diagnosis || typeof diagnosis !== 'object') return ''
  const parts = []
  const walk = (v) => {
    if (typeof v === 'string') parts.push(v)
    else if (Array.isArray(v)) v.forEach(walk)
    else if (v && typeof v === 'object') Object.values(v).forEach(walk)
  }
  walk(diagnosis)
  return parts.join(' ')
}

function coreTextOf(diagnosis) {
  // Bottleneck + causes only: used for the swap test, which must measure
  // whether the DIAGNOSIS itself is candidate-specific, not boilerplate.
  if (!diagnosis || typeof diagnosis !== 'object') return ''
  return [
    diagnosis.bottleneck?.title,
    diagnosis.bottleneck?.summary,
    diagnosis.primaryCause?.statement,
    diagnosis.primaryCause?.mechanism,
    diagnosis.alternativeCause?.statement,
  ]
    .filter(Boolean)
    .join(' ')
}

export function judgeDiagnosis({ diagnosis, dossier, playbookReference = [], bannedSlopPattern = null } = {}) {
  const flags = []
  const d = diagnosis || {}

  // 1. Schema
  if (!d.bottleneck?.title || !d.bottleneck?.summary) flags.push('Missing bottleneck title/summary.')
  if (!d.primaryCause?.statement || !d.primaryCause?.mechanism) flags.push('Missing primary cause statement/mechanism.')
  if (!['high', 'medium', 'low'].includes(String(d.primaryCause?.confidence || '').toLowerCase())) {
    flags.push('Primary cause confidence must be high, medium or low.')
  }
  if (!d.alternativeCause?.statement) flags.push('Missing alternative cause.')
  if (!Array.isArray(d.unknowns) || d.unknowns.length === 0) flags.push('Unknowns must list at least one thing the dossier cannot tell us.')
  if (!d.firstTest?.action || !d.firstTest?.successSignal || !d.firstTest?.failureSignal) {
    flags.push('First test needs action, successSignal and failureSignal (falsifiable).')
  }

  // 2. Evidence grounding
  const evidenceById = new Map((dossier?.evidence || []).map((e) => [e.id, e]))
  const validIds = new Set(evidenceById.keys())
  const primaryRefs = Array.isArray(d.primaryCause?.evidenceRefs) ? d.primaryCause.evidenceRefs : []
  const altRefs = Array.isArray(d.alternativeCause?.evidenceRefs) ? d.alternativeCause.evidenceRefs : []
  for (const ref of [...primaryRefs, ...altRefs]) {
    if (!validIds.has(ref)) flags.push(`Evidence ref ${ref} does not exist in the dossier.`)
  }
  // Unique refs from at least two different sources: E1,E1 (or two funnel
  // numbers) is one observation dressed as corroboration.
  const uniquePrimaryRefs = [...new Set(primaryRefs.filter((r) => validIds.has(r)))]
  const primarySources = new Set(uniquePrimaryRefs.map((r) => evidenceById.get(r)?.source))
  if (uniquePrimaryRefs.length < 2 || primarySources.size < 2) {
    flags.push('Primary cause must cite at least two unique dossier evidence items from at least two different sources.')
  }
  if (altRefs.filter((r) => validIds.has(r)).length < 1) {
    flags.push('Alternative cause must cite at least one dossier evidence item.')
  }

  const text = textOf(d)
  const coreText = coreTextOf(d)
  const lower = coreText.toLowerCase()

  // 3. Number grounding (bottleneck/cause text only; firstTest timeframe exempt)
  const allowedNumbers = dossierNumbers(dossier)
  // Small structural numbers are fine (e.g. "one of two causes").
  for (const n of ['0', '1', '2', '3']) allowedNumbers.add(n)
  const claimedNumbers = [...text.matchAll(/\d+(?:\.\d+)?/g)].map((m) => m[0])
  const invented = [...new Set(claimedNumbers.filter((n) => !allowedNumbers.has(n) && !allowedNumbers.has(String(Math.round(Number(n))))))]
  if (invented.length) {
    flags.push(`Numbers not present in the dossier: ${invented.join(', ')}. Remove or replace with dossier numbers.`)
  }

  // 4. Swap test: candidate-specific tokens
  const tokens = dossierSpecificTokens(dossier)
  const touched = [...tokens].filter((t) => {
    const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`\\b${escaped}\\b`, 'i').test(coreText)
  })
  if (touched.length < 2) {
    flags.push(
      'Diagnosis is generic: it touches fewer than two candidate-specific details (role, visa, missing skills, channels, past titles). ' +
        'It would fit another user unchanged. Name this candidate\'s actual constraint.'
    )
  }
  for (const re of GENERIC_PHRASES) {
    if (re.test(text)) flags.push(`Generic phrase detected (${re.source}). Replace with a specific mechanism.`)
  }
  const slop = bannedSlopPattern || DEFAULT_BANNED_SLOP
  if (slop.test(text)) flags.push('Banned AI-slop wording detected. Use plain language.')

  // 5. Honesty
  for (const re of PREDICTION_PATTERNS) {
    if (re.test(text)) flags.push('Hiring prediction / guarantee language is not allowed. Describe evidence, not outcomes.')
  }

  // 6. Playbook discipline
  const providedIds = new Set((playbookReference || []).map((s) => s.id))
  const usedIds = Array.isArray(d.playbookFit?.usedSituationIds) ? d.playbookFit.usedSituationIds : []
  for (const id of usedIds) {
    if (!providedIds.has(id)) flags.push(`Playbook situation ${id} was not in the provided reference list.`)
  }

  // 7. Missing-data discipline
  if (dossier?.linkedin?.dataAvailable === false && /\blinkedin\b/i.test(text)) {
    // Honest absence statements are allowed ("LinkedIn not provided",
    // "no LinkedIn data"); findings/scores about the profile are not.
    const absenceMarkers = /\b(not provided|not available|no profile|no data|unavailable|missing|never saw|not accessed|could not be accessed|no linkedin|without linkedin)\b/i
    const withoutAbsence = text
      .split(/(?<=[.!?])\s+|\n+/)
      .filter((sentence) => !absenceMarkers.test(sentence))
      .join(' ')
    if (/\blinkedin\b/i.test(withoutAbsence)) {
      flags.push('LinkedIn data does not exist for this candidate, but the diagnosis makes a LinkedIn claim. Only an honest not-provided statement is allowed.')
    }
  }
  if (dossier?.resume?.dataAvailable === false && /\bresume (score|shows|bullets)\b/i.test(text)) {
    flags.push('Resume agent data does not exist, but the diagnosis makes resume findings. Remove them.')
  }

  return {
    pass: flags.length === 0,
    flags,
    touchedSpecificTokens: touched.slice(0, 10),
    evidenceRefsChecked: [...primaryRefs, ...altRefs],
  }
}

export default { judgeDiagnosis }
