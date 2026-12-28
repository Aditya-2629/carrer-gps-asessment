// Summary voice dynamic (Aditya 27 Dec 2026 IST): if the candidate's voice
// is strong, keep it; if weak, change it — the decision comes from code measurement,
// not from a guess. Three signals: (1) how many times "I" appears / natural or stuffed,
// (2) specific numbers/actual work or empty big claims,
// (3) bullet language is template-like or varied.
// Decision: I natural + specific = keep first-person, only weave in JD words.
// I present but empty = change to no-I, make it specific. No I at all =
// keep no-I, never force I. No summary at all = build a
// specific no-I summary from the bullets. Zero paid, pure code, local only.

import { verbFormOf } from '../validation/dictionaryRepair.js'
import { cleanStripGarble } from '../../../utils/stripGarble.js'

const s67=(v)=>typeof v==='string'?v:'' // Round67: array/object garbage asal text nahi
export const KHAALI_PHRASES = [

  'results-driven', 'results driven', 'proven track record', 'passionate',
  'dynamic professional', 'detail-oriented', 'detail oriented', 'team player',
  'fast-paced', 'fast paced', 'strong communication', 'excellent communication',
  // Verify7: base 'leverage' was missing (only 'leveraging'), so
  // "Leverage React, Angular ..." passed khaaliHits and the
  // leverage->use dictionary repair never ran (early return).
  'leverage', 'leveraging', 'synergy', 'synergies', 'go-getter', 'self-starter',
  // Verify9 lane: "utilizing Docker" / "robust platform" /
  // "seamless delivery" escaped khaaliHits entirely (only
  // "utilizing my skills" / "robust solutions" were listed).
  'utilizing', 'utilize', 'utilised', 'utilized', 'robust', 'seamless',
  'aiming to', 'seeking to', 'seeking a', 'looking for an opportunity',
  'highly motivated', 'hardworking', 'hard-working', 'dedicated professional',
  'seasoned professional', 'thought leader', 'best-in-class', 'world-class',
  'cutting-edge', 'state-of-the-art', 'robust solutions', 'drive success',
  'deliver excellence', 'proven ability', 'strong background',
  'extensive experience', 'wealth of experience', 'key player',
  'utilizing my skills', 'apply my skills', 'data-driven insights',
  'enhance operational efficiency', 'support strategic decision',
]

// Specificity: a result number is the biggest proof (max 50%), then tool/
// system names (max 40%). If neither is there, the summary is empty, whatever
// its length.
export function specificityOf(spec) {
  // Round77: array/garbage spec par .length crash tha — honest 0, asal spec salamat.
  const arr77 = (v) => (Array.isArray(v) ? v : [])
  const rn = arr77(spec?.resultNumbers), tl = arr77(spec?.toolLike), nums = arr77(spec?.numbers)
  return Math.min(100,
    Math.min(rn.length, 2) * 25
    + Math.min(tl.length, 8) * 5
    + (nums.length > rn.length ? 10 : 0))
}

const wordsOf = (t) => s67(t).trim().split(/\s+/).filter(Boolean)
const sentencesOf = (t) => s67(t).split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean)
const pct = (n, d) => (d > 0 ? Math.round((100 * n) / d) : 0)

// Specific = an actual number (not a year number), %/$/scale, or
// a capitalized tool/system-like name that is not a common word.
export function specificSignals(text = '') {
  const t = s67(text)
  const raw = [...t.matchAll(/(\$?\d[\d,]*(?:\.\d+)?\s*(?:%|\+|k\b|m\b|million|billion)?)(\s*(?:years?|yrs?)\b)?/gi)]
  const numbers = raw.map((m) => m[1].trim())
    .filter((n) => !/^(?:19|20)\d{2}$/.test(n)) // a calendar year is not specific
  // Result number: one with %/$/scale. A year one ("6+ years") or a code one
  // (Section 508, EDI 837, ICD-10) is not a result — that is only a number.
  const resultNumbers = raw
    .filter((m) => !m[2])
    .map((m) => m[1].trim())
    .filter((n) => /%|\$|k$|m$|million|billion/i.test(n)
      || (/\+$/.test(n) && Number(n.replace(/[^\d.]/g, '')) >= 20)
      || Number(n.replace(/[^\d.]/g, '')) >= 10000)
  // Tool/system/employer name: a capitalized word in the middle of a sentence
  // (Python, Tableau, Snowflake) or acronym/code shape (SQL, CI/CD).
  // A capitalized word at the start of a sentence is not proof.
  const STOP_CAP = /^(The|And|With|For|In|At|On|To|Of|A|An|I|My|Currently|Before|Day|Strong|Skilled|Healthcare|Senior|Data|Business|Full|Stack|Software|Developer|Analyst|Engineer|Manager|Consultant|Professional|Summary|Experience|Years|Year|United|States|India|Chicago|Dallas|January|February|March|April|May|June|July|August|September|October|November|December)$/
  const toolLike = [...new Set(sentencesOf(t).flatMap((sent) =>
    wordsOf(sent).slice(1)
      .map((w) => w.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9.+#/-]+$/g, ''))
      .filter((w) => /^[A-Z][A-Za-z0-9.+#/-]{1,20}$/.test(w) && !STOP_CAP.test(w))))]
  return { numbers, resultNumbers, toolLike }
}

export function khaaliHits(text = '') {
  const low = s67(text).toLowerCase()
  return KHAALI_PHRASES.filter((p) => low.includes(p))
}

// Bullet language: opener repetition + uniform length = template tell.
export function bulletTemplateSignal(bullets = []) {
  const texts = (Array.isArray(bullets)?bullets:[]).map((b) => (typeof b === 'string' ? b : s67(b?.text) || s67(b?.rewritten))).filter(Boolean)
  if (texts.length < 3) return { bullets: texts.length, openerRepeatPct: 0, lengthCvPct: 0, templatePct: 0 }
  const openers = texts.map((t) => (wordsOf(t)[0] || '').toLowerCase().replace(/[^a-z-]/g, ''))
  const counts = {}
  for (const o of openers) counts[o] = (counts[o] || 0) + 1
  const repeated = openers.filter((o) => counts[o] >= 3).length
  const lens = texts.map((t) => wordsOf(t).length)
  const mean = lens.reduce((a, b) => a + b, 0) / lens.length
  const sd = Math.sqrt(lens.reduce((a, b) => a + (b - mean) ** 2, 0) / lens.length)
  const lengthCvPct = mean ? Math.round((100 * sd) / mean) : 0
  const openerRepeatPct = pct(repeated, texts.length)
  // Template tell: high opener repetition + length completely uniform (low CV).
  const templatePct = Math.min(100, Math.round(openerRepeatPct * 0.7
    + Math.max(0, 35 - lengthCvPct) * 0.85))
  return { bullets: texts.length, openerRepeatPct, lengthCvPct, templatePct }
}

// Original summary + bullet measure. Every score in percent.
export function measureSummaryVoice({ summary = '', bullets = [], role = '' } = {}) {
  const text = s67(summary).trim()
  const words = wordsOf(text).length
  const sentences = sentencesOf(text)
  const iCount = (text.match(/\bI\b/g) || []).length
  const myCount = (text.match(/\bmy\b/gi) || []).length
  const meCount = (text.match(/\bme\b/gi) || []).length
  const firstPersonCount = iCount + myCount + meCount
  const sentenceStartI = sentences.filter((s) => /^I\b/.test(s)).length
  const spec = specificSignals(text)
  const khaali = khaaliHits(text)
  const tpl = bulletTemplateSignal(bullets)

  const specificityPct = specificityOf(spec)
  const khaaliPct = Math.min(100, khaali.length * 34)
  // I natural: present, but not every sentence starts with I, and not dense either.
  const iPerSentence = sentences.length ? +(iCount / sentences.length).toFixed(2) : 0
  const iNatural = iCount >= 1 && iCount <= 4 && iPerSentence <= 1
    && sentenceStartI <= Math.ceil(sentences.length / 2)
  const iBhara = iCount > 4 || iPerSentence > 1
    || (sentences.length >= 2 && sentenceStartI === sentences.length && iCount >= 3)

  return {
    hasSummary: words >= 8,
    words, sentences: sentences.length,
    iCount, myCount, meCount, firstPersonCount, iPerSentence,
    sentenceStartI, iNatural, iBhara,
    numbers: spec.numbers, resultNumbers: spec.resultNumbers,
    toolLike: spec.toolLike.slice(0, 12),
    specificityPct, khaaliPhrases: khaali, khaaliPct,
    bulletTemplate: tpl,
    // Voice strength: specific up, empty/template down.
    voiceStrengthPct: Math.max(0, Math.min(100, Math.round(
      specificityPct * 0.65 + (100 - khaaliPct) * 0.2 + (100 - tpl.templatePct) * 0.15
      - (words > 75 ? 10 : 0)))),
    role: s67(role),
  }
}

const SPECIFIC_OK = 35 // specificityPct above this = real content
const KHAALI_OK = 34    // up to one empty phrase is fine; more = empty summary

// First-person VARIANT option (27 Dec 2026, after the unseen test):
// in all four actual original summaries I was 0%, but in Alekya r7
// writer-made first-person won. So on a strong+specific summary
// first-person is an OPTION (for judge A/B), not the default —
// the default decision stays the dynamic one above. Thresholds are exact and
// labelled; no guess of judge confidence is hardcoded in code:
//   specificityPct >= 50  (Alekya original 50%, Darshan unseen 50%,
//                          Deepanjan unseen 75% — below this the content is thin)
//   voiceStrengthPct >= 55 (Darshan 57%, Alekya 58%, Deepanjan 84%)
//   khaaliPct <= 34       (max one empty phrase; Sanjana had specificity
//                          100% but empty 100% — she will stay out)
//   a summary must exist, and I must not be stuffed.
// On weak/empty/no-summary there will be no variant at all, no-I only.
export const FIRST_PERSON_VARIANT_THRESHOLDS = Object.freeze({
  minSpecificityPct: 50,
  minVoiceStrengthPct: 55,
  maxKhaaliPct: KHAALI_OK,
  requiresSummary: true,
  forbidsBharaI: true,
})

export function firstPersonVariantEligibility(measure) {
  const m = measure || {}
  const th = FIRST_PERSON_VARIANT_THRESHOLDS
  const checks = {
    hasSummary: Boolean(m.hasSummary),
    specificityOk: (m.specificityPct ?? 0) >= th.minSpecificityPct,
    strengthOk: (m.voiceStrengthPct ?? 0) >= th.minVoiceStrengthPct,
    khaaliOk: (m.khaaliPct ?? 100) <= th.maxKhaaliPct,
    iNotBhara: !m.iBhara,
  }
  const eligible = Object.values(checks).every(Boolean)
  return { eligible, thresholds: th, checks,
    measured: { specificityPct: m.specificityPct ?? 0,
      voiceStrengthPct: m.voiceStrengthPct ?? 0, khaaliPct: m.khaaliPct ?? 0,
      iCount: m.iCount ?? 0 },
    reason: eligible
      ? `strong specific summary (specificity ${m.specificityPct}% >= ${th.minSpecificityPct}%, strength ${m.voiceStrengthPct}% >= ${th.minVoiceStrengthPct}%, empty ${m.khaaliPct}% <= ${th.maxKhaaliPct}%) — first-person variant option is open; the default decision will stay separate`
      : `first-person variant is closed (specificity ${m.specificityPct ?? 0}%/${th.minSpecificityPct}%, strength ${m.voiceStrengthPct ?? 0}%/${th.minVoiceStrengthPct}%, empty ${m.khaaliPct ?? 0}%/${th.maxKhaaliPct}% max, summary ${m.hasSummary ? 'present' : 'absent'}) — no-I only on weak/empty` }
}

// Decision dynamic — every candidate's measure is different, the decision is different.
export function decideSummaryVoice(measure) {
  const m = measure || {}
  if (!m.hasSummary) {
    return { voice: 'no-i', mode: 'build-specific-no-i',
      reason: 'there is no original summary at all — build a specific no-I summary from the bullet\'s strongest result; do not force I' }
  }
  const specific = m.specificityPct >= SPECIFIC_OK
  const khaali = m.khaaliPct > KHAALI_OK || !specific
  if (m.iCount > 0 && m.iNatural && specific && m.khaaliPct <= KHAALI_OK) {
    return { voice: 'first-person', mode: 'keep-first-person',
      reason: `I is natural (${m.iCount} times, ${m.iPerSentence}/sentence) and the content is specific (${m.specificityPct}%) — keep the candidate's voice, only weave in JD words` }
  }
  if (m.iCount > 0 && m.iBhara) {
    return { voice: 'no-i', mode: 'thin-i-to-no-i',
      reason: `I is stuffed (${m.iCount} times, ${m.iPerSentence}/sentence) — looks machine/self-obsessed; change to no-I and keep it specific` }
  }
  if (m.iCount > 0 && m.iNatural && specific && m.khaaliPct > KHAALI_OK) {
    return { voice: 'first-person', mode: 'keep-first-person-strip-khaali',
      reason: `I is natural and the content is specific (${m.specificityPct}%), but empty phrases are stuffed in (${m.khaaliPct}%) — keep the voice, remove the empty phrases` }
  }
  if (m.iCount > 0 && khaali) {
    return { voice: 'no-i', mode: 'convert-khaali-to-no-i-specific',
      reason: `I is present but the content is empty (specificity ${m.specificityPct}%, empty ${m.khaaliPct}%) — change to no-I, bring in actual numbers/work` }
  }
  if (m.iCount > 0) {
    return { voice: 'first-person', mode: 'keep-first-person',
      reason: `I is present and the content is fine (specificity ${m.specificityPct}%) — keep the voice` }
  }
  // No I at all.
  if (specific && m.khaaliPct > KHAALI_OK) {
    return { voice: 'no-i', mode: 'keep-no-i-strip-khaali',
      reason: `I 0 times, content is specific (${m.specificityPct}%) but empty phrases are stuffed in (${m.khaaliPct}%: ${m.khaaliPhrases.join(', ')}) — keep numbers/tools, remove empty phrases, make length 40-75` }
  }
  if (specific && m.khaaliPct <= KHAALI_OK) {
    return { voice: 'no-i', mode: 'keep-no-i-preserve-words',
      reason: `I 0 times, content is specific (${m.specificityPct}%) — keep the candidate's words, only weave in JD words; do not force I` }
  }
  return { voice: 'no-i', mode: 'rebuild-no-i-specific',
    reason: `I 0 times and the content is empty (specificity ${m.specificityPct}%, empty ${m.khaaliPct}%) — keep no-I only, but rebuild it from actual numbers/work` }
}

export function summaryVoiceDecision({ summary = '', bullets = [], role = '', variant = null } = {}) {
  const measure = measureSummaryVoice({ summary, bullets, role })
  const decision = decideSummaryVoice(measure)
  // The variant option will always go into the brief with the measure so a judge
  // A/B can be built without measuring again; if no variant was asked for, the default
  // decision will not change at all.
  const firstPersonVariant = firstPersonVariantEligibility(measure)
  const variantRequested = variant === 'first-person' || variant?.summary === 'first-person'
  if (variantRequested && firstPersonVariant.eligible) {
    return { voice: 'first-person', mode: 'variant-first-person-strong-specific',
      reason: `VARIANT mode: ${firstPersonVariant.reason}. Original I was ${measure.iCount} times — this is writer-made first-person; the candidate's actual numbers/tools/words will be kept.`,
      measure, wordTarget: { min: 40, max: 60 }, firstPersonVariant,
      variant: { requested: 'first-person', eligible: true, applied: true } }
  }
  return { ...decision, measure, wordTarget: { min: 40, max: 60 },
    firstPersonVariant,
    variant: variantRequested
      ? { requested: 'first-person', eligible: false, applied: false,
          reason: firstPersonVariant.reason }
      : null }
}

// Exact instruction to the writer: which voice, how many words, what to keep,
// what to change. Never a vague "write well" (prompt precision rule).
export function buildSummaryVoiceInstruction(decision, { jdKeywords = [] } = {}) {
  const d = decision || {}
  const m = d.measure || {}
  const keep = []
  if (m.resultNumbers?.length) keep.push(`actual numbers kept: ${m.resultNumbers.join(', ')}`)
  if (m.toolLike?.length) keep.push(`tool/system names kept: ${m.toolLike.slice(0, 6).join(', ')}`)
  const drop = m.khaaliPhrases?.length
    ? `these empty phrases must not be in the summary at all: ${m.khaaliPhrases.join(', ')}`
    : 'no empty phrases ("results-driven", "proven track record", "passionate") at all'
  const jd = jdKeywords.length
    ? `Weave in only JD words that have proof, in the exact phrase: ${jdKeywords.slice(0, 6).join(', ')} — one with no bullet proof does not go in the summary`
    : 'Weave in only JD words that have bullet proof'
  const voiceLine = d.voice === 'first-person'
    ? 'Keep the voice FIRST-PERSON, as if the candidate is speaking themselves: "I" 1-4 times in total, do not start every sentence with "I"; "my" is fine. Keep the candidate\'s own words where they are right.'
    : 'Keep the voice without "I": "I", "my", "me" 0 times in the summary. Do not force first-person.'
  const modeLine = {
    'keep-first-person': 'The original voice is strong — keep that same voice; only bring JD words and the strongest result into the first sentence.',
    'keep-no-i-preserve-words': 'The original content is specific — keep the candidate\'s words; only weave in JD words and fix the length.',
    'convert-khaali-to-no-i-specific': 'The original is empty — remove the big claims; bring the bullet\'s strongest actual result/scale into the first sentence.',
    'thin-i-to-no-i': '"I" is stuffed in the original — remove it and write straight, specific content.',
    'rebuild-no-i-specific': 'The original is empty — rebuild the summary from the bullets\' actual numbers/work; not even one empty phrase.',
    'keep-first-person-strip-khaali': 'Keep the voice and the specific content; remove only the empty phrases.',
    'keep-no-i-strip-khaali': 'Keep the specific number/tool content, remove empty phrases, make the length 40-75 words.',
    'build-specific-no-i': 'There is no original summary — build the summary from the bullets\' strongest result, domain and bullet-proven tools.',
    'variant-first-person-strong-specific': 'This is VARIANT mode: the summary is strong+specific, so writer-made first-person is allowed — "I" exactly 1-3 times in natural places, first sentence from the strongest proven result, the candidate\'s actual numbers/tools/domain words kept. This voice should sound like the candidate\'s own; do not start every sentence with "I"; do not invent a new number/skill.',
  }[d.mode] || ''
  const variantLine = d.variant?.applied
    ? `Variant threshold passes (specificity ${d.measure?.specificityPct}% >= ${FIRST_PERSON_VARIANT_THRESHOLDS.minSpecificityPct}%, strength ${d.measure?.voiceStrengthPct}% >= ${FIRST_PERSON_VARIANT_THRESHOLDS.minVoiceStrengthPct}%, empty ${d.measure?.khaaliPct}% <= ${FIRST_PERSON_VARIANT_THRESHOLDS.maxKhaaliPct}%) — the gate will allow first-person; empty phrases still 0.`
    : (d.variant?.requested
      ? `A variant was asked for but the threshold does not pass (${d.variant.reason}) — the voice above is final; do not force first-person.`
      : '')
  return [
    `SUMMARY VOICE DECISION (from code measure, brief.summaryVoice): voice=${d.voice}, mode=${d.mode}.`,
    voiceLine, modeLine, variantLine,
    'Length 40-75 words (aim 55-65), 3-4 sentences. First sentence the strongest proven result/scale, then domain.',
    keep.length ? `Keep: ${keep.join('; ')}.` : 'Keep: only bullet-proven actual work; do not invent a new number/skill.',
    `Change/remove: ${drop}.`,
    jd + '.',
    'It must not look machine-generated at all: not every sentence in one shape; the candidate\'s domain words; straight talk.',
  ].filter(Boolean).join('\n')
}

// Gate: whether the output summary matches the decision or not. Small fault =
// exact repair instruction (small-fault pattern), not fallback.
export function checkSummaryVoiceOutput(summary = '', decision = null) {
  const text = s67(summary).trim()
  const words = wordsOf(text).length
  const issues = []
  if (!text) issues.push({ type: 'summary_missing', fix: 'Write a 40-75 word summary, in the voice from the decision.' })
  if (text && (words < 40 || words > 75)) { // cap 75 synced 28 Dec (was >60 vs 40-75 fix text)
    issues.push({ type: 'summary_words', detail: `${words} words`,
      fix: `Make the summary 40-75 words (currently ${words}), without cutting pointers/numbers.` })
  }
  const khaali = khaaliHits(text)
  if (khaali.length) {
    issues.push({ type: 'summary_khaali_phrase', detail: khaali.join(', '),
      fix: `Remove these empty phrases: ${khaali.join(', ')} — write the bullet's actual number/work in their place; do not touch the rest of the summary.` })
  }
  if (decision?.voice === 'no-i') {
    const fp = text.match(/\bI\b|\bmy\b|\bme\b/gi) || []
    if (fp.length) issues.push({ type: 'summary_voice_mismatch', detail: `first-person ${fp.length} times against a no-I decision`,
      fix: 'Remove "I/my/me" from the summary; write the same content without "I"; keep numbers/tools.' })
  }
  if (decision?.voice === 'first-person') {
    const iCount = (text.match(/\bI\b/g) || []).length
    if (iCount === 0) issues.push({ type: 'summary_voice_mismatch', detail: 'I 0 times against a first-person decision',
      fix: 'Keep the candidate\'s first-person voice: "I" 1-4 times in natural places; do not start every sentence with I.' })
    if (iCount > 4) issues.push({ type: 'summary_voice_mismatch', detail: `I stuffed in ${iCount} times`,
      fix: `Keep "I" in the summary to max 4 times (currently ${iCount}); write the other sentences straight.` })
    // The variant is writer-made, not the candidate's own voice — so
    // the gate is strict here: I exactly 1-3; more = machine/self-obsessed.
    if (decision?.variant?.applied && iCount > 3) {
      issues.push({ type: 'summary_variant_i_too_many', detail: `I ${iCount} times in variant mode`,
        fix: `Keep "I" in the variant summary exactly 1-3 times (currently ${iCount}); write the other sentences straight; keep numbers/tools.` })
    }
  }
  const spec = specificSignals(text)
  if (text && spec.resultNumbers.length === 0 && spec.toolLike.length === 0) {
    issues.push({ type: 'summary_not_specific',
      fix: 'Bring a bullet-proven actual number/scale or tool name into the summary — empty big claims will not do; do not invent a new number.' })
  }
  return { ok: issues.length === 0, words, wordsOk: words >= 40 && words <= 75,
    voice: decision?.voice || null, mode: decision?.mode || null,
    khaaliPhrases: khaali, specificityPct: specificityOf(spec),
    issues }
}

// --- Machine tell measure (27 Dec 2026, unseen test: new machine 62%
// vs original 42.5% with judges). The code measure is not a claim of the judge % —
// it measures only three firm signs of a template line that are visible in code:
// (1) opener repetition, (2) uniform length, (3) empty
// phrases. How many of the candidate's actual words remain is also measured.
// Thresholds exact and labelled; no guessed confidence hardcoded.
export const MACHINE_TELL_THRESHOLDS = Object.freeze({
  maxOpenerRepeat: 3,        // one opener in more than 3 bullets = template
  minLengthCvPct: 15,        // length CV below this = all bullets one size
  minBulletsForLengthGate: 6,
  maxTemplatePct: 40,        // bulletTemplateSignal above this = template line
  minCandidateWordRetentionPct: 50,
})

const bulletTextOf = (b) => (typeof b === 'string' ? b
  : b?.rewritten || b?.text || b?.original || '')
const STOP_WORDS = new Set(['with', 'from', 'that', 'this', 'were', 'have',
  'been', 'across', 'using', 'used', 'into', 'their', 'they', 'them',
  'then', 'than', 'over', 'under', 'about', 'which', 'while', 'where'])
const contentWordsOf = (texts) => new Set(texts.flatMap((t) =>
  s67(t).toLowerCase().match(/[a-z][a-z0-9+#.-]{3,}/g) || [])
  .filter((w) => !STOP_WORDS.has(w)))

export function measureMachineTell({ bullets = [], summary = '', originalBullets = [] } = {}) {
  const texts = (bullets || []).map(bulletTextOf).filter(Boolean)
  const origTexts = (originalBullets || [])
    .map((b) => (typeof b === 'string' ? b : b?.original || b?.text || ''))
    .filter(Boolean)
  const tpl = bulletTemplateSignal(texts)
  const openers = texts.map((t) => (wordsOf(t)[0] || '').toLowerCase().replace(/[^a-z-]/g, ''))
  const counts = {}
  for (const o of openers) if (o) counts[o] = (counts[o] || 0) + 1
  const [maxOpener, maxOpenerCount] = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])[0] || ['', 0]
  const lens = texts.map((t) => wordsOf(t).length)
  const khaali = [...new Set([...khaaliHits(summary),
    ...texts.flatMap((t) => khaaliHits(t))])]
  const khaaliPct = Math.min(100, khaali.length * 34)
  let candidateWordRetentionPct = null
  if (origTexts.length && texts.length) {
    const orig = contentWordsOf(origTexts)
    const kept = contentWordsOf(texts)
    candidateWordRetentionPct = orig.size
      ? Math.round((100 * [...orig].filter((w) => kept.has(w)).length) / orig.size)
      : null
  }
  const th = MACHINE_TELL_THRESHOLDS
  const issues = []
  if (maxOpenerCount > th.maxOpenerRepeat) {
    issues.push({ type: 'machine_opener_repeat',
      detail: `opener "${maxOpener}" in ${maxOpenerCount} bullets (max ${th.maxOpenerRepeat})`,
      fix: `Change the opener of ${maxOpenerCount - th.maxOpenerRepeat} bullets starting with "${maxOpener}" — use the verb of each bullet's actual work (from the candidate's words); do not cut pointers/numbers.` })
  }
  if (texts.length >= th.minBulletsForLengthGate && tpl.lengthCvPct < th.minLengthCvPct) {
    issues.push({ type: 'machine_length_uniform',
      detail: `bullet length CV ${tpl.lengthCvPct}% (min ${th.minLengthCvPct}%), length ${Math.min(...lens)}-${Math.max(...lens)} words`,
      fix: `Do not keep all bullets one size: keep some small scope bullets small and some detailed ones long — every bullet within 90-115% of the original; do not reduce length by cutting pointers.` })
  }
  if (tpl.templatePct > th.maxTemplatePct) {
    issues.push({ type: 'machine_template_high',
      detail: `template measure ${tpl.templatePct}% (max ${th.maxTemplatePct}%), opener repetition ${tpl.openerRepeatPct}%, length CV ${tpl.lengthCvPct}%`,
      fix: 'Break the template line: make openers varied, vary length naturally, do not keep the same tail clause in two bullets — keep the candidate\'s actual domain words.' })
  }
  if (khaali.length) {
    issues.push({ type: 'machine_khaali_phrase', detail: khaali.join(', '),
      fix: `Remove these empty phrases from summary/bullets: ${khaali.join(', ')} — write the candidate's actual work/number in their place; do not touch the rest of the text.` })
  }
  if (candidateWordRetentionPct !== null
      && candidateWordRetentionPct < th.minCandidateWordRetentionPct) {
    issues.push({ type: 'machine_candidate_words_lost',
      detail: `only ${candidateWordRetentionPct}% of the candidate's actual words remain (min ${th.minCandidateWordRetentionPct}%)`,
      fix: 'Bring back the candidate\'s actual domain words/phrases where they were right — do not change every bullet into template language with synonyms; change only mistakes/tense/weak places.' })
  }
  return { ok: issues.length === 0, bullets: texts.length,
    templatePct: tpl.templatePct, openerRepeatPct: tpl.openerRepeatPct,
    lengthCvPct: tpl.lengthCvPct,
    openerDiversityPct: texts.length ? pct(Object.keys(counts).length, texts.length) : 0,
    maxOpener, maxOpenerCount,
    lengthWords: lens.length
      ? { min: Math.min(...lens), max: Math.max(...lens),
          mean: Math.round(lens.reduce((a, b) => a + b, 0) / lens.length) }
      : { min: 0, max: 0, mean: 0 },
    khaaliPhrases: khaali, khaaliPct, candidateWordRetentionPct,
    // Code measure: template 65% weight + empty 35%. The judge's machine %
    // is different from this; this is only the score of code-caught signs.
    machineTellPct: Math.round(tpl.templatePct * 0.65 + khaaliPct * 0.35),
    thresholds: th, issues }
}

// Exact machine-tell instruction to the writer, with the original measure.
export function buildMachineTellInstruction(originalMeasure = null) {
  const th = MACHINE_TELL_THRESHOLDS
  const lines = [
    `MACHINE TELL GATE (code will measure, brief.machineTell): one opener in max ${th.maxOpenerRepeat} bullets, bullet length CV at least ${th.minLengthCvPct}% (when there are ${th.minBulletsForLengthGate}+ bullets), template measure max ${th.maxTemplatePct}%.`,
    'Opener diversity: every bullet\'s opener should come from its actual work — do not use the same verb ("Built", "Developed", "Led") again and again; keep the candidate\'s own verbs/words where they are right.',
    'Length variance: do not bring all bullets to one size of 18-30 words — a small scope bullet stays small, a detailed one long; every bullet within 90-115% of the original length. Do not cut pointers/detail to change length; you may cut a filler tail.',
    'Empty phrases are banned in both summary and bullets: no big claims of the "results-driven", "proven track record", "passionate", "leveraging", "utilizing", "robust solutions", "enhance operational efficiency" type at all — write actual work, actual numbers, the candidate\'s domain words.',
    'Not the same tail clause in two bullets; pushing a number into every bullet is also a machine tell — stay inside the density rule; suggested metrics will stay in the clean version with prep defence (USP).',
  ]
  if (originalMeasure?.maxOpenerCount > th.maxOpenerRepeat) {
    lines.push(`In the original, opener "${originalMeasure.maxOpener}" appears ${originalMeasure.maxOpenerCount} times — bring it to max ${th.maxOpenerRepeat} in the rewrite; change the other bullets' openers from their actual work.`)
  }
  if (originalMeasure && originalMeasure.bullets >= th.minBulletsForLengthGate
      && originalMeasure.lengthCvPct < th.minLengthCvPct) {
    lines.push(`Original length CV is only ${originalMeasure.lengthCvPct}% — bring natural variance into the rewrite (small bullets small, long ones long), without cutting detail.`)
  }
  return lines.join('\n')
}

// ---- No-I enforcement repair (28 Dec 2026, Alekya run) --------------
// The writer shipped "I design... I also lead..." against a no-I
// decision and the gate only flagged it. Deterministic strip where the
// transform is safe: sentence-start "I (+also) <base verb>" -> the
// subjectless bullet-style opener summaries already use ("Design and
// deliver..."), "I am a/an/the" -> drop the pronoun+copula, mid-sentence
// ", and I <verb>" -> ", and <verb>", "my" -> "the". Anything not
// certainly safe (object "me", "I was responsible for...") is left and
// reported in remainingFirstPerson for the gate/admin — never guessed.
const SUMMARY_BASE_VERBS = new Set(('design deliver lead build develop implement '
  + 'manage create drive own run support work partner collaborate cut reduce '
  + 'improve automate analyze analyse write maintain migrate modernize streamline '
  + 'coordinate mentor coach ship launch deploy integrate optimize test validate '
  + 'present report track monitor handle oversee direct guide help bring focus '
  + 'specialize specialise combine translate convert rebuild remediate showcase '
  + 'publish review audit forecast model negotiate onboard prioritize refactor '
  + 'scale troubleshoot document train query reconcile extract clean configure '
  + 'connect consolidate define draft employ examine explore gather highlight '
  + 'identify increase investigate log map move perform prepare provide replace '
  + 'resolve save script secure standardize surface use add capture decompose '
  + 'include cover lower raise head shape follow segment champion spearhead '
  + 'orchestrate strengthen harden adopt introduce establish architect debug '
  + 'quantify visualize facilitate generate initiate operate participate transform '
  + 'upgrade verify').split(' '))
const capFirst = (t) => t ? t[0].toUpperCase() + t.slice(1) : t

export function stripFirstPersonSummary(summary = '') {
  let text = s67(summary).replace(/\s+/g, ' ').trim()
  const fixes = []
  if (!text) return { text, changed: false, fixes, remainingFirstPerson: 0 }
  const sentences = text.split(/(?<=[.!?])\s+/)
  // Safe verb after "I": base form from the summary list, or a
  // dictionary past form ("I also implemented JWT security, migrated
  // UI components, and authored updates" -> subjectless past chain,
  // exactly the bullet style summaries already use). 28 Dec lane-2:
  // the base-only rule left Alekya's "I also implemented..." shipped.
  const safeStripVerb = (w) => {
    const lw = s67(w).toLowerCase()
    return SUMMARY_BASE_VERBS.has(lw)
      || ['base', 'past', 'either'].includes(verbFormOf(lw))
  }
  text = sentences.map((sent) => {
    let s = sent.trim()
    // "I also lead X" / "I design and deliver X" / "I also
    // implemented X" -> "Lead X" / "Design..." / "Implemented X"
    let m = s.match(/^I\s+(also\s+)?([a-z][a-z'-]*)\b\s*/i)
    if (m && safeStripVerb(m[2])) {
      fixes.push(`I ${m[1] || ''}${m[2]} -> ${capFirst(m[2].toLowerCase())}`)
      s = capFirst(m[2].toLowerCase()) + ' ' + s.slice(m[0].length)
      return s
    }
    // "I have led/built/delivered X" -> "Led/Built/Delivered X"
    // (dictionary past participle only; "I have experience" stays).
    m = s.match(/^I\s+have\s+(also\s+)?([a-z][a-z'-]*)\b\s*/i)
    if (m && verbFormOf(m[2].toLowerCase()) === 'past') {
      fixes.push(`I have ${m[1] || ''}${m[2]} -> ${capFirst(m[2].toLowerCase())}`)
      return capFirst(m[2].toLowerCase()) + ' ' + s.slice(m[0].length)
    }
    // "I am a Senior Full Stack Developer..." -> "Senior Full Stack..."
    m = s.match(/^I\s+am\s+(a|an|the)\s+/i)
    if (m) { fixes.push('I am -> (dropped)'); return capFirst(s.slice(m[0].length)) }
    // "I have 6 years..." -> "6 years..." reads as a fragment; use
    // the neutral summary shape "With 6 years..." only before a number.
    m = s.match(/^I\s+have\s+(?=\d)/i)
    if (m) { fixes.push('I have <number> -> With <number>')
      return 'With ' + s.slice(m[0].length) }
    return s
  }).join(' ')
  // Mid-sentence coordinated first person: ", and I lead/led" ->
  // ", and lead/led" (base list or dictionary past, same rule).
  text = text.replace(/,\s+and\s+I\s+(also\s+)?([a-z][a-z'-]*)\b/gi,
    (all, also, verb) => {
      if (!safeStripVerb(verb)) return all
      fixes.push(`and I ${also || ''}${verb} -> and ${verb.toLowerCase()}`)
      return `, and ${verb.toLowerCase()}`
    })
  text = text.replace(/\band\s+I\s+(also\s+)?([a-z][a-z'-]*)\b/gi,
    (all, also, verb) => {
      if (!safeStripVerb(verb)) return all
      fixes.push(`and I ${also || ''}${verb} -> and ${verb.toLowerCase()}`)
      return `and ${verb.toLowerCase()}`
    })
  // Possessive: "my team/work/role" -> "the team/work/role" is safe.
  text = text.replace(/\bmy\s+(?=(?:team|work|role|experience|background|focus|expertise|skills?|projects?|clients?|stakeholders?|responsibilities|strengths?)\b)/gi, () => { fixes.push('my -> the'); return 'the ' })
  text = text.replace(/\s{2,}/g, ' ').replace(/\s+([.,;])/g, '$1').trim()
  const remainingFirstPerson = (text.match(/\bI\b|\bmy\b|\bme\b/gi) || []).length
  return { text, changed: text !== s67(summary).replace(/\s+/g, ' ').trim(),
    fixes, remainingFirstPerson }
}

// ---- Khaali-phrase deterministic repair (28 Dec verify6) ------------
// The gate caught "leveraging Next.js" (summary_khaali_phrase error)
// but the shipped summary still carried it — flag-only. Dictionary
// repair, meaning preserved: leveraging/utilizing -> using (the tool
// and work after it stay), empty adjectives drop, empty noun phrases
// shrink to their plain noun. Anything still khaali after this is
// returned in `remaining` for rebuild/admin — never silent.
const KHAALI_REPAIRS = [
  [/\bleveraging\b/gi, 'using'], [/\bleveraged\b/gi, 'used'],
  [/\bleverages\b/gi, 'uses'], [/\bleverage\b/gi, 'use'],
  [/\butilizing my skills\b/gi, 'using the skills'],
  [/\bapply my skills\b/gi, 'use the skills'],
  [/\butilizing\b/gi, 'using'], [/\butilized\b/gi, 'used'],
  [/\butilising\b/gi, 'using'], [/\butilised\b/gi, 'used'],
  [/\butilize\b/gi, 'use'], [/\butilise\b/gi, 'use'],
  [/\b(?:robust|seamless)(?:\s*,\s*|\s+and\s+|\s+)/gi, ''],
  [/\b(?:robust|seamless)\b/gi, ''],
  [/\bresults[-\s]driven\s+/gi, ''],
  [/\bproven track record\b/gi, 'record'],
  [/\bpassionate about\b/gi, 'focused on'], [/\bpassionate\s+/gi, ''],
  [/\bdynamic professional\b/gi, 'professional'],
  [/\bdetail[-\s]oriented\s+/gi, ''],
  [/\bteam player\b/gi, 'collaborator'],
  [/\bfast[-\s]paced\s+/gi, ''],
  [/\b(?:strong|excellent) communication\b/gi, 'communication'],
  [/\bsynergies\b/gi, 'collaboration'], [/\bsynergy\b/gi, 'collaboration'],
  [/\bgo-getter\b/gi, 'contributor'], [/\bself-starter\b/gi, 'contributor'],
  [/\bhighly motivated\s+/gi, ''], [/\bhard[-\s]?working\s+/gi, ''],
  [/\bdedicated professional\b/gi, 'professional'],
  [/\bseasoned professional\b/gi, 'professional'],
  [/\bthought leader\b/gi, 'specialist'],
  [/\b(?:best-in-class|world-class|cutting-edge|state-of-the-art)\s+/gi, ''],
  [/\brobust solutions\b/gi, 'solutions'],
  [/\bdrive success\b/gi, 'deliver results'],
  [/\bdeliver excellence\b/gi, 'deliver'],
  [/\bproven ability\b/gi, 'ability'],
  [/\bstrong background\b/gi, 'background'],
  [/\bextensive experience\b/gi, 'experience'],
  [/\bwealth of experience\b/gi, 'experience'],
  [/\bkey player\b/gi, 'contributor'],
  [/\bdata-driven insights\b/gi, 'insights'],
  [/\benhance operational efficiency\b/gi, 'improve operations'],
  [/\bsupport strategic decision\b/gi, 'support decisions'],
  // Intent phrases carry no fact; drop the intent verb, keep the goal
  // only when it is a plain infinitive ("aiming to cut X" -> "to cut X"
  // reads wrong mid-clause, so the whole intent tail goes only when
  // it ends the sentence; otherwise leave for rebuild/admin).
  [/\s*\b(?:aiming|seeking) to\b[^.;]*$/gi, ''],
  [/\s*\bseeking an?\b[^.;]*$/gi, ''],
  [/\s*\blooking for an opportunity\b[^.;]*$/gi, ''],
]
export function stripKhaaliPhrases(summary = '') {
  let text = s67(summary).replace(/\s+/g, ' ').trim()
  const fixes = []
  if (!text || !khaaliHits(text).length)
    return { text, changed: false, fixes, remaining: khaaliHits(text) }
  for (const [re, rep] of KHAALI_REPAIRS) {
    text = text.replace(re, (m) => {
      const out = /^[A-Z]/.test(m) && rep
        ? rep[0].toUpperCase() + rep.slice(1) : rep
      fixes.push(`khaali:${m.trim().toLowerCase()}->${rep || '(dropped)'}`)
      return out
    })
  }
  text = text.replace(/\s{2,}/g, ' ').replace(/\s+([.,;])/g, '$1')
    .replace(/,\s*,/g, ',').replace(/,\s*\./g, '.')
    .replace(/\b(a|an)\s+(?=[bcdfghjklmnpqrstvwxyz])/gi,
      (m, art) => (art.toLowerCase() === 'an' ? 'a ' : m))
    .trim()
  text = cleanStripGarble(text)
  if (text && !/[.!?]$/.test(text)) text += '.'
  return { text, changed: text !== s67(summary).replace(/\s+/g, ' ').trim(),
    fixes, remaining: khaaliHits(text) }
}
