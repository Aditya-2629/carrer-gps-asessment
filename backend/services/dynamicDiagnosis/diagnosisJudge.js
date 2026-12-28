/**
 * Diagnosis judge — deterministic genericness + evidence-grounding gate for
 * the dynamic diagnosis (DIRECT main flow).
 *
 * Checks:
 *  1. Strict schema: only the prompted fields, correct types, stage and
 *     confidence enums. Extra fields (e.g. an invented
 *     successProbability) are rejected, never silently stored.
 *  2. Evidence grounding: every cited ref exists in the dossier; the
 *     primary cause cites at least two independent evidence items.
 *  3. Number grounding: numbers in prose must exist in the dossier.
 *     Evidence refs / situation ids mentioned in prose are identifiers,
 *     not claims, and are excluded from the scan — but only when they
 *     actually exist (dossier evidence ids / provided situation ids).
 *     An unknown prose id ("E987 applications", "SIT-987 fits") is
 *     rejected, not silently stripped (fix round 4).
 *  4. Swap test (genericness): the core text must touch at least three
 *     candidate-specific tokens. Role words alone do not count.
 *  5. Honesty: no hiring predictions / guarantees / success percentages,
 *     including spelled-out percentages and "X% more callbacks" reuse of
 *     an unrelated dossier number.
 *  6. Playbook discipline: used situation ids must come from the
 *     reference list actually provided.
 *  7. Missing-data discipline: no LinkedIn claim when LinkedIn data does
 *     not exist — checked clause by clause so an absence marker cannot
 *     smuggle a finding into the same sentence.
 *
 * A failed diagnosis gets ONE rewrite with these flags as feedback; if it
 * still fails it is returned as JUDGE_REJECTED (direct mode — the candidate
 * gets the report with a fallback label).
 */

import { dossierNumbers, dossierSpecificTokens } from './causeDossier.js'
import { garbleIn } from '../sectionGarbleGuard28Dec.js'

const GENERIC_PHRASES = [
  /\bimprove your resume\b/i,
  /\bnetwork more\b/i,
  /\bapply (to )?more jobs\b/i,
  /\bstand out from the crowd\b/i,
  /\bin today'?s (competitive|job) market\b/i,
  /\bkey to success\b/i,
  /\btake your career to the next level\b/i,
]

const SPELLED_PCT =
  '(?:one hundred|ninety|eighty|seventy|sixty|fifty|forty|thirty|twenty|ten|five)(?:[- ](?:five|four|three|two|one))?\\s*(?:%|percent|per cent)'

const PREDICTION_PATTERNS = [
  /\bwill (get|receive|land|secure) (a |an |the )?(job|offer|interview|callback)/i,
  /\bguarantee/i,
  /\b\d+\s*%\s*(chance|probability|likelihood) of (getting|landing|an offer|a job)/i,
  /\b(predict|forecast)s?\b.*\b(hiring|offer|callback)/i,
  // Guarantee synonyms: "offer is certain", "assured interview", ...
  /\b(offer|job|interview|callback|placement)s?\s+(is|are|will be|becomes?)\s+(certain|assured|guaranteed|inevitable|a certainty|a sure thing)\b/i,
  /\b(certain|assured|guaranteed|inevitable)\s+(offer|job|interview|callback|placement)s?\b/i,
  /\b(definitely|certainly|surely|bound to|certain to|sure to)\s+(get|receive|land|secure|be hired|be shortlisted)\b/i,
  /\bwill definitely\b/i,
  // Spelled-out percentages: "ninety percent likely to get an offer".
  new RegExp(`\\b${SPELLED_PCT}\\s*(chance|probability|likelihood|likely|certain|assured)`, 'i'),
  new RegExp(`\\b${SPELLED_PCT}\\s*(more|increase|higher|boost|improvement)`, 'i'),
  // Numeric improvement predictions, incl. wrong reuse of a dossier
  // number: "150% more callbacks" is a prediction even if 150 exists
  // in the dossier as an application count.
  /\b\d+(?:\.\d+)?\s*%\s*(more|increase|higher|boost|improvement|growth)\b[^.!?]{0,40}\b(callbacks?|interviews?|offers?|responses?|screens?|calls?)\b/i,
  /\b(callbacks?|interviews?|offers?|responses?|screens?)\b[^.!?]{0,30}\b\d+(?:\.\d+)?\s*%\s*(more|increase|higher|boost)\b/i,
  /\b(likely|expected) to (get|receive|land|secure) (a |an |the )?(job|offer|interview|callback)/i,
]

const DEFAULT_BANNED_SLOP =
  /\b(spearheaded|leveraged|synerg(y|istic)|cutting-edge|results-driven|passionate|pivotal|instrumental|testament to|proven track record|delved|seamlessly integrated)\b/i

// Strict schema: exactly the shape diagnosisPrompt asks for.
const SCHEMA = {
  bottleneck: { title: 'string', stage: 'string', summary: 'string' },
  primaryCause: {
    statement: 'string', mechanism: 'string', evidenceRefs: 'string[]',
    confidence: 'string', confidenceReason: 'string',
  },
  alternativeCause: {
    statement: 'string', evidenceRefs: 'string[]',
    whyLessLikely: 'string', whatWouldConfirm: 'string',
  },
  unknowns: 'string[]',
  commentResponse: 'string',
  playbookFit: { usedSituationIds: 'string[]', rejectedSituationIds: 'string[]', note: 'string' },
  firstTest: {
    action: 'string', timeframeDays: 'number',
    successSignal: 'string', failureSignal: 'string',
  },
}
const STAGES = ['application', 'screening', 'technical', 'final', 'offer', 'readiness']
const CONFIDENCES = ['high', 'medium', 'low']

function schemaFlags(d) {
  const flags = []
  if (!d || typeof d !== 'object' || Array.isArray(d)) return ['Diagnosis must be a JSON object.']
  const checkObject = (obj, spec, path) => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      flags.push(`${path} must be an object.`)
      return
    }
    for (const key of Object.keys(obj)) {
      if (!(key in spec)) flags.push(`Unexpected field ${path}.${key} is not in the diagnosis schema, at ${path}.${key}. Expected fix: remove ${path}.${key} entirely; keep every schema field unchanged.`)
    }
    for (const [key, kind] of Object.entries(spec)) {
      const v = obj[key]
      if (v === undefined) { flags.push(`Missing field ${path}.${key}. Expected fix: add ${path}.${key} as ${kind === 'string[]' ? 'an array of strings' : kind === 'number' ? 'a number' : 'a string'} from dossier evidence only.`); continue }
      if (kind === 'string' && typeof v !== 'string') flags.push(`${path}.${key} must be a string; got ${Array.isArray(v) ? 'array' : typeof v} at ${path}.${key}. Expected fix: rewrite ${path}.${key} as one plain string.`)
      if (kind === 'number' && (typeof v !== 'number' || !Number.isFinite(v))) flags.push(`${path}.${key} must be a number; got ${quote(v)} at ${path}.${key}. Expected fix: set ${path}.${key} to a plain number, no units or words.`)
      if (kind === 'string[]' && (!Array.isArray(v) || v.some((x) => typeof x !== 'string'))) {
        flags.push(`${path}.${key} must be an array of strings; got ${Array.isArray(v) ? 'array with non-string item(s)' : typeof v} at ${path}.${key}. Expected fix: make ${path}.${key} an array where every item is a string.`)
      }
    }
  }
  for (const key of Object.keys(d)) {
    if (!(key in SCHEMA)) flags.push(`Unexpected field ${key} is not in the diagnosis schema, at ${key}. Expected fix: remove top-level ${key} entirely; return exactly the schema fields.`)
  }
  for (const [key, spec] of Object.entries(SCHEMA)) {
    if (d[key] === undefined) { flags.push(`Missing field ${key}. Expected fix: add top-level ${key} exactly in the schema shape, from dossier evidence only.`); continue }
    if (spec === 'string') {
      if (typeof d[key] !== 'string') flags.push(`${key} must be a string; got ${Array.isArray(d[key]) ? 'array' : typeof d[key]} at ${key}. Expected fix: rewrite ${key} as one plain string (empty string only where the schema allows it).`)
    } else if (spec === 'string[]') {
      if (!Array.isArray(d[key]) || d[key].some((x) => typeof x !== 'string')) {
        flags.push(`${key} must be an array of strings at ${key}. Expected fix: make ${key} an array where every item is a string.`)
      }
    } else {
      checkObject(d[key], spec, key)
    }
  }
  if (typeof d.bottleneck?.stage === 'string' && !STAGES.includes(d.bottleneck.stage.toLowerCase())) {
    flags.push(`Bottleneck stage must be one of: ${STAGES.join(', ')}; got ${quote(d.bottleneck.stage)} at bottleneck.stage. Expected fix: set bottleneck.stage to the one stage the title/summary actually name.`)
  }
  if (typeof d.primaryCause?.confidence === 'string' &&
      !CONFIDENCES.includes(d.primaryCause.confidence.toLowerCase())) {
    flags.push(`Primary cause confidence must be high, medium or low; got ${quote(d.primaryCause.confidence)} at primaryCause.confidence. Expected fix: set primaryCause.confidence to exactly "high", "medium" or "low".`)
  }
  const days = d.firstTest?.timeframeDays
  if (typeof days === 'number' && (!Number.isInteger(days) || days < 1 || days > 30)) {
    flags.push(`First test timeframeDays must be a whole number of days between 1 and 30; got ${days} at firstTest.timeframeDays. Expected fix: set firstTest.timeframeDays to an integer 1-30.`)
  }
  return flags
}

// Identifier fields are not prose claims: E12 / SIT-01 digits must never
// enter the number scan.
const IDENTIFIER_KEYS = new Set(['evidenceRefs', 'usedSituationIds', 'rejectedSituationIds'])

function textOf(diagnosis, excludeKeys = null) {
  if (!diagnosis || typeof diagnosis !== 'object') return ''
  const parts = []
  const walk = (v, key) => {
    if (IDENTIFIER_KEYS.has(key)) return
    if (excludeKeys && excludeKeys.has(key)) return
    if (typeof v === 'string') parts.push(v)
    else if (Array.isArray(v)) v.forEach((x) => walk(x, key))
    else if (v && typeof v === 'object') {
      for (const [k, val] of Object.entries(v)) walk(val, k)
    }
  }
  walk(diagnosis, '')
  // Lane C 28 Dec (verify7): newline join, not space. Space-joining made
  // adjacent unknowns bleed into one clause ("LinkedIn profile details"
  // + "Resume ATS score..." read as a LinkedIn score claim).
  return parts.join('\n')
}

function coreTextOf(diagnosis) {
  if (!diagnosis || typeof diagnosis !== 'object') return ''
  return [
    diagnosis.bottleneck?.title,
    diagnosis.bottleneck?.summary,
    diagnosis.primaryCause?.statement,
    diagnosis.primaryCause?.mechanism,
    diagnosis.alternativeCause?.statement,
  ]
    .filter((x) => typeof x === 'string')
    .join(' ')
}


// Lane E (28 Dec 2026): every flag is a repair-brief line — exact
// fault + field location + expected fix. A generic flag ("slop
// detected") sent the repair model hunting; locate() names the field
// path that actually contains the offending text.
export function diagnosisFieldTexts(diagnosis) {
  const out = []
  const walk = (v, path) => {
    if (typeof v === 'string') out.push({ path, text: v })
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`))
    else if (v && typeof v === 'object') {
      for (const [k, val] of Object.entries(v)) walk(val, path ? `${path}.${k}` : k)
    }
  }
  walk(diagnosis || {}, '')
  return out
}
const quote = (t, n = 140) => JSON.stringify(String(t || '').slice(0, n))
function locate(diagnosis, needle) {
  if (!needle) return 'diagnosis (field not located)'
  const n = String(needle).toLowerCase()
  const hit = diagnosisFieldTexts(diagnosis)
    .find((f) => f.text.toLowerCase().includes(n))
  return hit ? hit.path : 'diagnosis (field not located)'
}
function matchFlag(diagnosis, text, re, label, expected) {
  const m = re.exec(text)
  if (!m) return null
  // Quote the surrounding clause, not just the regex hit ("definitely
  // get" alone does not show the repair model what to delete).
  const start = Math.max(text.lastIndexOf('.', m.index), text.lastIndexOf('\n', m.index)) + 1
  const endDot = text.indexOf('.', m.index + m[0].length)
  const clause = text.slice(start, endDot >= 0 ? endDot + 1 : m.index + m[0].length + 60).trim()
  return `${label}: ${quote(m[0])} in ${quote(clause || m[0])} at ${locate(diagnosis, m[0])}. Expected fix: ${expected}`
}

// A clause is a pure absence statement only when it says the data does
// not exist and makes no finding. "LinkedIn is missing a banner" is a
// finding (missing + a profile element), not an absence statement.
const ABSENCE_CLAUSE =
  /\b(linkedin\s+(data|profile|url|information)?\s*(is|was)?\s*(not[ _]provided|not[ _]available|unavailable|missing|absent|not accessed|never (saw|seen|accessed))|no linkedin\s*(data|profile|url|information)?\b|without (a )?linkedin\s*(data|profile|url)?\b|linkedin\s*[:\-]?\s*(not[ _]provided|not[ _]available|unavailable|scrape[ _]failed|inferred[ _]from[ _]resume|could not be accessed)|profile quality is unknown|not provided|never saw|never accessed|could not be accessed|cannot be (assessed|evaluated|judged)|unknown)\b/i
const LINKEDIN_CLAIM_WORDS =
  /\b(weak|strong|poor|good|bad|low|high|headline|banner|about section|profile (is|score)|connections?|activity|seo|score|optimis|optimiz|needs?|should|missing a|missing an|lacks?|dormant|inactive|visibility|search ranking|discoverability)\b/i

function linkedinClaimClause(rawText) {
  // Team7: "LinkedIn Easy Apply" is an application CHANNEL, not a profile
  // claim — without this exemption, every Easy Apply candidate's
  // (without a LinkedIn profile) diagnosis was wrongly rejected.
  const text = String(rawText).replace(/linkedin\s+easy\s+apply/gi, 'Easy Apply channel')
  const sentences = text.split(/(?<=[.!?])\s+|\n+/).filter(Boolean)
  for (const sentence of sentences) {
    if (!/\blinkedin\b/i.test(sentence)) continue
    // Clause split: commas/semicolons and contrast conjunctions are the
    // smuggling seams ("LinkedIn not provided, but headline is weak").
    const clauses = sentence.split(/[,;]|\b(?:but|however|yet|although|though|while|whereas)\b|—|--/i)
    for (const clause of clauses) {
      const c = clause.trim()
      if (!c) continue
      const mentionsLinkedin = /\blinkedin\b/i.test(c)
      const isAbsence = ABSENCE_CLAUSE.test(c)
      if (mentionsLinkedin && !isAbsence && LINKEDIN_CLAIM_WORDS.test(c)) return c
      if (mentionsLinkedin && !isAbsence && /\blinkedin\b[^.!?]*\b(is|was|has|have|shows?|lacks?|needs?)\b/i.test(c)) return c
      // Non-LinkedIn clause in a LinkedIn sentence carrying a profile
      // finding is still a LinkedIn claim by context.
      if (!mentionsLinkedin && !isAbsence && LINKEDIN_CLAIM_WORDS.test(c)) return c
      // Absence wording plus a finding in the same clause is a claim.
      if (isAbsence && /\b(weak|strong|poor|headline|banner|missing a|missing an|lacks?|dormant|inactive|score)\b/i.test(c) &&
          !/\b(unknown|not provided|not available|unavailable)\b/i.test(c.replace(/linkedin[^,;]*/i, ''))) {
        // "LinkedIn not provided, so profile quality is unknown" stays
        // honest; only flag when a concrete finding word remains.
        if (/\b(weak|strong|poor|headline|banner|missing a|missing an|lacks?|dormant|inactive)\b/i.test(c)) return c
      }
    }
  }
  return null
}

export function judgeDiagnosis({ diagnosis, dossier, playbookReference = [], bannedSlopPattern = null } = {}) {
  const flags = []
  const d = diagnosis || {}

  // 1. Strict schema + completeness
  flags.push(...schemaFlags(d))
  if (!d.bottleneck?.title) flags.push('Missing bottleneck title at bottleneck.title. Expected fix: short title naming the stage and the exact constraint, same stage as bottleneck.stage.')
  if (!d.bottleneck?.summary) flags.push('Missing bottleneck summary at bottleneck.summary. Expected fix: 2-3 sentences with this candidate\'s dossier numbers naming the same primary constraint as the title.')
  if (!d.primaryCause?.statement) flags.push('Missing primary cause statement at primaryCause.statement. Expected fix: one sentence naming the most likely real cause from dossier evidence.')
  if (!d.primaryCause?.mechanism) flags.push('Missing primary cause mechanism at primaryCause.mechanism. Expected fix: how that cause produces the observed funnel pattern, in plain words.')
  if (!d.alternativeCause?.statement) flags.push('Missing alternative cause at alternativeCause.statement. Expected fix: the strongest second cause, with its own evidenceRefs.')
  if (!Array.isArray(d.unknowns) || d.unknowns.length === 0) flags.push('Unknowns must list at least one thing the dossier cannot tell us, at unknowns. Expected fix: unknowns with at least one honest missing-data item (absent data listed here, never claimed as a finding).')
  for (const k of ['action', 'successSignal', 'failureSignal']) {
    if (!d.firstTest?.[k]) flags.push(`First test needs ${k} at firstTest.${k} (falsifiable). Expected fix: ${k === 'action' ? 'one concrete action runnable in days' : k === 'successSignal' ? 'the observable result if the primary cause is right' : 'the observable result if the primary cause is wrong'}.`)
  }

  // 2. Evidence grounding
  const evidenceById = new Map((dossier?.evidence || []).map((e) => [e.id, e]))
  const validIds = new Set(evidenceById.keys())
  const primaryRefs = Array.isArray(d.primaryCause?.evidenceRefs) ? d.primaryCause.evidenceRefs : []
  const altRefs = Array.isArray(d.alternativeCause?.evidenceRefs) ? d.alternativeCause.evidenceRefs : []
  const validIdList = [...validIds].slice(0, 30).join(', ') || '(dossier has no evidence ids)'
  primaryRefs.forEach((ref, i) => {
    if (!validIds.has(ref)) flags.push(`Evidence ref ${ref} does not exist in the dossier, at primaryCause.evidenceRefs[${i}]. Expected fix: replace ${ref} with a real dossier evidence id (${validIdList}) that actually supports the primary cause, or remove it.`)
  })
  altRefs.forEach((ref, i) => {
    if (!validIds.has(ref)) flags.push(`Evidence ref ${ref} does not exist in the dossier, at alternativeCause.evidenceRefs[${i}]. Expected fix: replace ${ref} with a real dossier evidence id (${validIdList}) that actually supports the alternative cause, or remove it.`)
  })
  const uniquePrimaryRefs = [...new Set(primaryRefs.filter((r) => validIds.has(r)))]
  const primarySources = new Set(uniquePrimaryRefs.map((r) => evidenceById.get(r)?.source))
  if (uniquePrimaryRefs.length < 2 || primarySources.size < 2) {
    flags.push(`Primary cause must cite at least two unique dossier evidence items from at least two different sources; at primaryCause.evidenceRefs it cites ${JSON.stringify(primaryRefs)} (valid unique: ${uniquePrimaryRefs.join(', ') || 'none'}; sources: ${[...primarySources].filter(Boolean).join(', ') || 'none'}). Expected fix: add evidence id(s) from a different dossier source than the one(s) already cited — available ids: ${validIdList}.`)
  }
  if (altRefs.filter((r) => validIds.has(r)).length < 1) {
    flags.push(`Alternative cause must cite at least one dossier evidence item; at alternativeCause.evidenceRefs it cites ${JSON.stringify(altRefs)}. Expected fix: cite at least one real dossier evidence id (${validIdList}) supporting the alternative cause.`)
  }

  // Quoting the candidate's own words is not a diagnosis claim —
  // the verbatim part of the comment is outside the prediction/generic scan, otherwise
  // the diagnosis of a candidate who wrote "guaranteed offer chahiye" would always
  // be rejected (Team7 break-test U2k).
  let text = textOf(d)
  if (dossier?.candidateComment) {
    for (const frag of [dossier.candidateComment, dossier.candidateComment.slice(0, 140)]) {
      if (frag && frag.length >= 20) text = text.split(frag).join(' ')
    }
  }
  const coreText = coreTextOf(d)

  // 3. Number grounding (prose only; identifier fields excluded above)
  const allowedNumbers = dossierNumbers(dossier)
  for (const n of ['0', '1', '2', '3']) allowedNumbers.add(n)
  // Identifier tokens mentioned in prose (playbookFit.note: "SIT-01
  // fits", "see E12") are references, not numeric claims — strip them
  // before scanning so they cannot false-reject as invented numbers.
  // But stripping is earned, not automatic (fix round 4): the id must
  // exist — E# in the dossier evidence, SIT-# in the situation list
  // actually provided (same discipline as usedSituationIds below).
  // An unknown prose id ("E987 applications", "SIT-987 fits") would
  // otherwise smuggle an invented number past the scan, so it is
  // rejected outright. Zero-padding is normalized (SIT-1 == SIT-01).
  const providedIds = new Set((playbookReference || []).map((s) => s.id))
  const knownSituationNums = new Set(
    [...providedIds]
      .map((id) => /^SIT-0*(\d+)$/i.exec(String(id).trim())?.[1])
      .filter(Boolean)
      .map(Number)
  )
  const knownEvidenceNums = new Set(
    [...validIds]
      .map((id) => /^E0*(\d+)$/i.exec(String(id).trim())?.[1])
      .filter(Boolean)
      .map(Number)
  )
  const unknownProseIds = []
  const numberScanText = text
    .replace(/\bSIT-(\d+)\b/gi, (token, num) => {
      if (!knownSituationNums.has(Number(num))) unknownProseIds.push(token.toUpperCase())
      return ' '
    })
    .replace(/\bE(\d+)\b/gi, (token, num) => {
      if (!knownEvidenceNums.has(Number(num))) unknownProseIds.push(token.toUpperCase())
      return ' '
    })
  if (unknownProseIds.length) {
    flags.push(
      `Prose cites identifier(s) that do not exist: ${[...new Set(unknownProseIds)].join(', ')}. ` +
        `Cite only dossier evidence ids (E#) and provided situation ids (SIT-#), or remove the reference. Location(s): ${[...new Set(unknownProseIds)].map((id) => `${id} at ${locate(d, id)}`).join(', ')}. Expected fix: replace each unknown id with a real dossier/provided id or delete the reference.`
    )
  }
  const claimedNumbers = [...numberScanText.matchAll(/\d+(?:\.\d+)?/g)].map((m) => m[0])
  const invented = [...new Set(claimedNumbers.filter((n) => !allowedNumbers.has(n) && !allowedNumbers.has(String(Math.round(Number(n))))))]
  if (invented.length) {
    flags.push(`Numbers not present in the dossier: ${invented.map((n) => `${n} (at ${locate(d, n)})`).join(', ')}. Expected fix: delete each named number or replace it with the exact dossier number for that fact; timeframeDays is the only new number allowed.`)
  }

  // 4. Swap test: candidate-specific tokens (role words excluded in
  // dossierSpecificTokens; three distinct touches required so stuffing
  // two generic skill names cannot pass).
  const tokens = dossierSpecificTokens(dossier)
  const coreNorm = coreText.replace(/[\u2010-\u2015]/g, '-') // GPT-OSS H\u20111B non-breaking hyphen
  // Lookarounds, not \b: tokens keep +#/. (c++, c#, .net) and \b misses those.
  const touched = [...tokens].filter((t) => {
    const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`(?<![A-Za-z0-9+#_])${escaped}(?![A-Za-z0-9+#_])`, 'i').test(coreNorm)
  })
  if (touched.length < 3) {
    const untouched = [...tokens].filter((t) => !touched.includes(t)).slice(0, 12)
    flags.push(
      `Diagnosis is generic: it touches ${touched.length} candidate-specific detail(s) (${touched.join(', ') || 'none'}) in bottleneck.title/summary + primaryCause.statement/mechanism + alternativeCause.statement; at least three are required. ` +
        `Role words alone do not count. It would fit another user unchanged. Expected fix: name this candidate's actual constraint in those core fields using dossier details not yet touched, e.g. ${untouched.join(', ') || '(see dossier evidence)'} — only where the evidence truly supports it.`
    )
  }
  for (const re of GENERIC_PHRASES) {
    const f = matchFlag(d, text, re, 'Generic phrase detected',
      'delete that exact phrase and replace it with the specific mechanism/constraint from dossier evidence; change nothing else in that field.')
    if (f) flags.push(f)
  }
  // Candidate-facing text is clean English only. Internal Hinglish
  // fallback wording reached the candidate layer live (Alekya flag);
  // judge rejects it so the retry/fallback stays English.
  {
    const f = matchFlag(d, text,
      /\b(nahi kar payi|nahi ban payi|is run mein|asal cause|daava nahi|admin review\/re-?run par|resume ka kaam|main rukawat|cause ko todna)\b/i,
      'Internal Hinglish wording detected',
      'rewrite that exact wording in clean plain English; candidate-facing diagnosis is English only, same facts.')
    if (f) flags.push(f)
  }
  const slop = bannedSlopPattern || DEFAULT_BANNED_SLOP
  {
    const f = matchFlag(d, text, slop, 'Banned AI-slop wording detected',
      'delete/replace that exact word with plain language naming the actual skill, number or constraint; keep the rest of the sentence.')
    if (f) flags.push(f)
  }

  // 5. Honesty
  for (const re of PREDICTION_PATTERNS) {
    const f = matchFlag(d, text, re, 'Hiring prediction / guarantee language is not allowed',
      'delete that exact prediction/guarantee wording; describe the dossier evidence and the test signal instead, never a hiring outcome.')
    if (f) flags.push(f)
  }

  // 6. Playbook discipline (providedIds computed in section 3)
  const usedIds = Array.isArray(d.playbookFit?.usedSituationIds) ? d.playbookFit.usedSituationIds : []
  const rejectedIds = Array.isArray(d.playbookFit?.rejectedSituationIds) ? d.playbookFit.rejectedSituationIds : []
  const providedList = [...providedIds].join(', ') || '(none provided — usedSituationIds and rejectedSituationIds must both be empty)'
  usedIds.forEach((id, i) => {
    if (!providedIds.has(id)) flags.push(`Playbook situation ${id} was not in the provided reference list, at playbookFit.usedSituationIds[${i}]. Expected fix: remove ${id}; cite only provided situation ids: ${providedList}.`)
  })
  rejectedIds.forEach((id, i) => {
    if (!providedIds.has(id)) flags.push(`Playbook situation ${id} was not in the provided reference list, at playbookFit.rejectedSituationIds[${i}]. Expected fix: remove ${id}; cite only provided situation ids: ${providedList}.`)
  })

  // 7. Missing-data discipline (clause-level). unknowns[] is where absent
  // data is SUPPOSED to be listed (prompt rule 2/15d), so it is excluded
  // from this scan — verify7 attempt 2 was rejected for listing
  // "LinkedIn profile details" as an unknown. Claims anywhere else
  // (title/summary/cause/comment/firstTest) still flag.
  const missingDataText = textOf(d, new Set(['unknowns']))
  // Audit hunt 28 Dec: excluding unknowns wholesale let an assertive
  // finding hide there ("Your LinkedIn headline is weak..."). The
  // clause checker already exempts honest absence statements
  // ("LinkedIn profile details" / "not provided, quality unknown"),
  // so scan unknowns with it too; only findings flag.
  const unknownsText = (Array.isArray(d.unknowns) ? d.unknowns : [])
    .filter((u) => typeof u === 'string').join('\n')
  if (dossier?.linkedin?.dataAvailable === false) {
    const clause = linkedinClaimClause(missingDataText) || linkedinClaimClause(unknownsText)
    if (clause) {
      flags.push(`LinkedIn data does not exist for this candidate, but the diagnosis makes a LinkedIn claim: ${quote(clause.trim())} at ${locate(d, clause.trim().slice(0, 60))}. Only an honest not-provided statement in unknowns is allowed. Expected fix: delete that exact claim; in unknowns only, state LinkedIn data was not provided and profile quality is unknown.`)
    }
  }
  if (dossier?.resume?.dataAvailable === false
      && /\bresume (score|shows|bullets)\b/i.test(`${missingDataText}\n${unknownsText}`)) {
    const m = /\bresume (score|shows|bullets)\b[^.!?\n]*/i.exec(`${missingDataText}\n${unknownsText}`)
    flags.push(`Resume evidence does not exist, but the diagnosis makes resume findings: ${quote(m?.[0] || 'resume finding')} at ${locate(d, (m?.[0] || '').slice(0, 60))}. Expected fix: delete that exact resume finding; list resume data as not provided in unknowns instead.`)
  } else if (dossier?.resume?.agentScoreAvailable === false &&
      /\bresume (agent )?score (is|was|of|:)\s*\d/i.test(`${missingDataText}\n${unknownsText}`)) {
    // Keyword evidence may be cited; only an invented agent score flags.
    const m = /\bresume (agent )?score (is|was|of|:)\s*\d[^.!?\n]*/i.exec(`${missingDataText}\n${unknownsText}`)
    flags.push(`Resume agent score does not exist in the dossier, but the diagnosis claims one: ${quote(m?.[0] || 'resume score claim')} at ${locate(d, (m?.[0] || '').slice(0, 60))}. Expected fix: delete that exact score claim; cite the keyword evidence instead.`)
  }

  // 8. Candidate comment gate (Team7, Deepanjan 23 Dec): if a comment is given,
  // the diagnosis must answer it — empty/generic = reject.
  if (dossier?.candidateComment) {
    const cr = typeof d.commentResponse === 'string' ? d.commentResponse.trim() : ''
    if (cr.length < 40) {
      flags.push(`Candidate wrote a comment (${quote(dossier.candidateComment, 200)}) but commentResponse is only ${cr.length} character(s) at commentResponse and does not address it. Expected fix: commentResponse of at least 40 characters answering that exact concern with dossier evidence, reconciled with the funnel numbers.`)
    } else {
      const commentWords = new Set(String(dossier.candidateComment).toLowerCase().split(/[^a-z0-9+#.]+/).filter((w) => w.length >= 5))
      const overlap = [...commentWords].filter((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(cr))
      if (commentWords.size >= 3 && overlap.length === 0) {
        flags.push(`commentResponse does not touch the candidate's own words/concern at commentResponse; none of their key words (${[...commentWords].slice(0, 10).join(', ')}) appear in it. Expected fix: answer what they actually wrote, using their own terms, then reconcile with the funnel numbers.`)
      }
    }
  } else if (typeof d.commentResponse === 'string' && d.commentResponse.trim().length > 0) {
    flags.push(`commentResponse must be empty when the candidate gave no comment (invented concern); got ${quote(d.commentResponse)} at commentResponse. Expected fix: set commentResponse to "" exactly.`)
  }

  // 9. Funnel sanity / offer-healthy / band / comment-reconciliation
  // gates (critic 24 Dec). These are deterministic facts about the
  // dossier; a diagnosis contradicting them fails even if fluent.
  const funnel = dossier?.funnel || {}
  const stage = String(d.bottleneck?.stage || '').toLowerCase()
  if (funnel.hasOffer) {
    if (!/\boffer/i.test(text)) {
      flags.push(`Candidate already has an offer but the diagnosis never acknowledges it; bottleneck.title is ${quote(d.bottleneck?.title)} at bottleneck.title and bottleneck.summary never mentions the offer. Expected fix: acknowledge the offer first in bottleneck.summary, then name the downstream constraint; keep primaryCause evidence as cited.`)
    }
    if (stage === 'screening' || stage === 'application' || /proof gap/i.test(d.bottleneck?.title || '')) {
      flags.push(`Offer-holder diagnosed as an application/screening proof gap: bottleneck.title ${quote(d.bottleneck?.title)} at bottleneck.title with bottleneck.stage "${stage}". Expected fix: set bottleneck.stage to the downstream stage the evidence names (final/offer/readiness), retitle bottleneck.title to that constraint, and acknowledge the offer in bottleneck.summary.`)
    }
  } else if (funnel.healthy && stage === 'screening') {
    flags.push(`Funnel is converting past screening (application-to-screen ${funnel.rates?.appToScreenPct}% with technical rounds), but bottleneck.stage is "screening" and bottleneck.title is ${quote(d.bottleneck?.title)} at bottleneck.title. Expected fix: acknowledge the converting funnel in bottleneck.summary, move bottleneck.stage/title to the downstream constraint the evidence names, and keep the cited evidence.`)
  }
  if (funnel.sanity && funnel.sanity.ok === false) {
    if (!/(do(es)? not line up|doesn't line up|inconsistent|numbers (do not|don't) match|form (error|mistake)|check (the|your) numbers|reported numbers)/i.test(text)) {
      flags.push(`Funnel numbers are inconsistent (${funnel.sanity.issues.join('; ')}) but bottleneck.summary ${quote(d.bottleneck?.summary)} at bottleneck.summary asserts a cause without acknowledging it. Expected fix: add to bottleneck.summary that the reported numbers do not line up, set primaryCause.confidence to "low", and soften primaryCause.statement to a hypothesis, not a confirmed cause.`)
    }
    if (String(d.primaryCause?.confidence || '').toLowerCase() === 'high') {
      flags.push(`Confidence cannot be high when the funnel numbers are inconsistent; got "high" at primaryCause.confidence. Expected fix: set primaryCause.confidence to "low" and say the reported numbers do not line up.`)
    }
  }
  const appBand = funnel.bands?.applications90d
  if (appBand) {
    // Quoting a band bound (or midpoint, already caught as invented
    // number) as an exact application count is invented precision.
    const bounds = [appBand.min, appBand.max].filter((n) => n != null).join('|')
    const exactBandClaim = new RegExp(`\\b(${bounds})\\s+applications\\b`, 'i')
    if (exactBandClaim.test(text) && !text.includes(appBand.label)) {
      flags.push(`Applications were reported as a band (${appBand.label}), not an exact count, but the diagnosis quotes an exact bound as the count at ${locate(d, (exactBandClaim.exec(text) || [''])[0])}. Expected fix: replace that exact count with the band label "${appBand.label}" verbatim; change no other number.`)
    }
  }
  if (dossier?.candidateComment) {
    const cr = typeof d.commentResponse === 'string' ? d.commentResponse : ''
    const comment = String(dossier.candidateComment)
    // Comment topic vs funnel contradiction: claiming agreement here is
    // the false-agreement failure (final-round comment, 0 finals).
    const contradictions = []
    if (/final round/i.test(comment) && (funnel.finalRounds90d ?? 0) === 0) contradictions.push('comment mentions final rounds but the funnel reports 0 finals')
    if (/technical round|depth question/i.test(comment) && (funnel.technicalRounds90d ?? 0) === 0) contradictions.push('comment mentions technical rounds but the funnel reports 0 technical rounds')
    if (/sponsor/i.test(comment) && /citizen|green card|gc-?ead/i.test(String(dossier.answers?.visa || ''))) contradictions.push('comment blames sponsorship but work authorization does not need sponsorship')
    if (/recruiter (call|ghost)|ghost/i.test(comment) && (funnel.recruiterScreens90d ?? 0) === 0) contradictions.push('comment mentions recruiter calls but the funnel reports 0 recruiter screens')
    const claimsAgreement = /(points at the same stage|same stage|numbers back (it|that|you)|evidence (speaks to that directly|agrees|backs)|your concern is addressed by fixing that constraint)/i.test(`${cr} ${d.bottleneck?.summary || ''}`)
    if (contradictions.length && claimsAgreement) {
      flags.push(`False agreement: ${contradictions.join('; ')}, yet commentResponse/bottleneck.summary claims the comment and numbers agree (commentResponse: ${quote(cr)} at commentResponse). Expected fix: rewrite commentResponse to reconcile explicitly — you said X, the numbers show Y, that does not line up, primary constraint is ${stage || 'the stage in bottleneck.stage'} because Z — using only dossier numbers.`)
    }
    if (contradictions.length && !/(does not line up|do not line up|doesn't line up|numbers show|funnel shows|reported numbers|mismatch|contradict)/i.test(cr)) {
      flags.push(`commentResponse does not reconcile the comment with the funnel (${contradictions.join('; ')}); current commentResponse is ${quote(cr)} at commentResponse. Expected fix: rewrite commentResponse stating what the numbers show, that it does not line up with the comment, and why the primary constraint still sits at ${stage || 'bottleneck.stage'}.`)
    }
  }

  // 10. Title/stage/comment consistency (critic rerate sample: title
  // sponsor-filter, commentResponse "leak after first call" — the inside
  // inconsistency is visible to the candidate). The stage the title states
  // must be bottleneck.stage; if commentResponse calls another
  // stage the primary leak, explicit reconciliation is necessary
  // (a different comment topic is not wrong; stating two
  // primary stages without reconciling is wrong).
  {
    const STAGE_CUES = [
      ['application', /\b(sponsor\w* (filter|gate|screen\w*)|filter before (the )?resume|before (a human|humans|anyone) (sees|reads)|application (filter|gate|question)|easy apply (trap|filter|volume))\b/i],
      ['screening', /\b(leak after (the )?first call|after (the )?first (call|screen)|recruiter (call|screen) (leak|drop|ghost\w*)|screened out|screening (leak|proof gap|gap)|keyword proof gap|resume is screened)\b/i],
      ['technical', /\b(technical (round|depth|leak)|depth questions?|coding (round|test) (leak|drop))\b/i],
      ['final', /\b(final[- ]round (conversion|leak|stall)|finals?,? no offer|last room|final panel)\b/i],
      ['offer', /\b(offer (in hand|already|decision|negotiat\w*)|choose and negotiate)\b/i],
      ['readiness', /\b(numbers do not line up|funnel (check|recount|needs a recount)|measure before diagnosing|unmeasured|tracking first)\b/i],
    ]
    const cuesIn = (text) => STAGE_CUES.filter(([, re]) => re.test(String(text || ''))).map(([s]) => s)
    const titleCues = cuesIn(d.bottleneck?.title)
    if (stage && titleCues.length && !titleCues.includes(stage)) {
      flags.push(`Title/stage inconsistency: bottleneck.title ${quote(d.bottleneck?.title)} at bottleneck.title points at ${titleCues.join('/')} stage but bottleneck.stage is "${stage}". Expected fix: change whichever is wrong so title, stage, summary and commentResponse name the same primary constraint — retitle bottleneck.title to the ${stage} constraint, or set bottleneck.stage to ${titleCues[0]} if the evidence supports that stage.`)
    }
    const cr = typeof d.commentResponse === 'string' ? d.commentResponse : ''
    if (cr && stage) {
      // Quoting the candidate's own words is not a primary-stage claim.
      let crOwn = cr
      if (dossier?.candidateComment) crOwn = crOwn.split(String(dossier.candidateComment).slice(0, 140)).join(' ')
      const crCues = cuesIn(crOwn).filter((s) => s !== stage)
      const reconciles = /(does not line up|do not line up|doesn't line up|numbers show|funnel shows|reported numbers|primary constraint|primary stage|still sits|mismatch|contradict)/i.test(cr)
      if (crCues.length && !reconciles) {
        flags.push(`Title/comment inconsistency: bottleneck.stage is "${stage}" (bottleneck.title ${quote(d.bottleneck?.title)}) but commentResponse ${quote(cr)} at commentResponse names a ${crCues.join('/')} leak as primary without reconciling. Expected fix: rewrite commentResponse to reconcile explicitly — you said X, numbers show Y, primary constraint is ${stage} because Z — or fix bottleneck.title/stage to the stage the evidence supports.`)
      }
    }
    const summaryCues = cuesIn(d.bottleneck?.summary).filter((s) => s !== stage)
    // A summary sentence that explicitly reconciles the comment with
    // the funnel ("does not line up... primary constraint is X") may
    // name the other stage without claiming it as primary.
    const summaryReconciles = /(does not line up|do not line up|doesn't line up|checked against the funnel|primary constraint|primary stage)/i
      .test(String(d.bottleneck?.summary || ''))
    if (stage && summaryCues.length && titleCues.length && !summaryReconciles &&
        !summaryCues.some((s) => titleCues.includes(s))) {
      flags.push(`Title/summary inconsistency: bottleneck.title ${quote(d.bottleneck?.title)} points at ${titleCues.join('/')} but bottleneck.summary ${quote(d.bottleneck?.summary)} at bottleneck.summary points at ${summaryCues.join('/')} while bottleneck.stage is "${stage}". Expected fix: rewrite bottleneck.summary so it names the same ${stage} primary constraint as the title/stage, or explicitly reconcile the other stage as checked-and-not-primary.`)
    }
  }

  // Lane D 28 Dec audit: markdown/garble shapes, duplicate
  // primary/alternative cause, and thin title/summary had no code
  // check (live summary garble classes, diagnosis edition).
  for (const f of diagnosisFieldTexts(d)) {
    if (['evidenceRefs', 'usedSituationIds', 'rejectedSituationIds']
      .some((k) => f.path.includes(k))) continue
    const g = garbleIn(f.text)
    if (g.length) {
      flags.push(`Garble/markdown in diagnosis (${g[0].kind}: ${quote(g[0].match)}) at ${f.path}. Expected fix: rewrite ${f.path} in plain complete sentences, no markdown, balanced parentheses, same facts.`)
      break
    }
  }
  {
    const normCause = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
    const prim = normCause(d.primaryCause?.statement)
    const alt = normCause(d.alternativeCause?.statement)
    if (prim && alt && prim === alt) {
      flags.push('Alternative cause repeats the primary cause verbatim at alternativeCause.statement. Expected fix: name a genuinely different second cause with its own evidenceRefs, or state why no alternative fits the dossier.')
    }
    if (typeof d.bottleneck?.title === 'string' && d.bottleneck.title.trim()
        && d.bottleneck.title.trim().split(/\s+/).length < 3) {
      flags.push(`Bottleneck title is too thin (${quote(d.bottleneck.title)}) at bottleneck.title. Expected fix: title naming the stage and the exact constraint in at least three words.`)
    }
    if (typeof d.bottleneck?.summary === 'string' && d.bottleneck.summary.trim()
        && d.bottleneck.summary.trim().split(/\s+/).length < 12) {
      flags.push(`Bottleneck summary is too thin (${quote(d.bottleneck.summary)}) at bottleneck.summary. Expected fix: 2-3 sentences with this candidate's dossier numbers naming the same primary constraint as the title.`)
    }
  }

  return {
    pass: flags.length === 0,
    flags,
    touchedSpecificTokens: touched.slice(0, 10),
    evidenceRefsChecked: [...primaryRefs, ...altRefs],
  }
}

export default { judgeDiagnosis }
