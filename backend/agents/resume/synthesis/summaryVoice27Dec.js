// Summary voice dynamic (Aditya 27 Dec 2026 IST): candidate ki awaaz
// mazboot hai to wahi rakho, kamzor hai to badlo — faisla code naap se,
// andaze se nahi. Teen signal: (1) "I" kitni baar / natural hai ya bhara
// hua, (2) specific number/asal kaam hai ya khaali badi baatein,
// (3) bullet bhasha template wali hai ya alag-alag.
// Faisla: I natural + specific = first-person rakho, sirf JD shabd ghusao.
// I hai par khaali = no-I mein badlo, specific banao. I hai hi nahi =
// no-I rakho, zabardasti I kabhi nahi. Summary hi nahi = bullet se
// specific no-I summary banao. Zero paid, pure code, local only.

export const KHAALI_PHRASES = [
  'results-driven', 'results driven', 'proven track record', 'passionate',
  'dynamic professional', 'detail-oriented', 'detail oriented', 'team player',
  'fast-paced', 'fast paced', 'strong communication', 'excellent communication',
  'leveraging', 'synergy', 'synergies', 'go-getter', 'self-starter',
  'aiming to', 'seeking to', 'seeking a', 'looking for an opportunity',
  'highly motivated', 'hardworking', 'hard-working', 'dedicated professional',
  'seasoned professional', 'thought leader', 'best-in-class', 'world-class',
  'cutting-edge', 'state-of-the-art', 'robust solutions', 'drive success',
  'deliver excellence', 'proven ability', 'strong background',
  'extensive experience', 'wealth of experience', 'key player',
  'utilizing my skills', 'apply my skills', 'data-driven insights',
  'enhance operational efficiency', 'support strategic decision',
]

// Specificity: result number sabse bada saboot (max 50%), phir tool/
// system naam (max 40%). Dono na ho to summary khaali hai, chahe
// lambai kitni bhi ho.
export function specificityOf(spec) {
  return Math.min(100,
    Math.min(spec.resultNumbers.length, 2) * 25
    + Math.min(spec.toolLike.length, 8) * 5
    + (spec.numbers.length > spec.resultNumbers.length ? 10 : 0))
}

const wordsOf = (t) => String(t || '').trim().split(/\s+/).filter(Boolean)
const sentencesOf = (t) => String(t || '').split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean)
const pct = (n, d) => (d > 0 ? Math.round((100 * n) / d) : 0)

// Specific = asal number (saal wala number nahi), %/$/scale, ya
// tool/system jaisa capitalized naam jo aam shabd nahi hai.
export function specificSignals(text = '') {
  const t = String(text || '')
  const raw = [...t.matchAll(/(\$?\d[\d,]*(?:\.\d+)?\s*(?:%|\+|k\b|m\b|million|billion)?)(\s*(?:years?|yrs?)\b)?/gi)]
  const numbers = raw.map((m) => m[1].trim())
    .filter((n) => !/^(?:19|20)\d{2}$/.test(n)) // calendar year specific nahi
  // Result number: %/$/scale wala. Saal wala ("6+ years"), code wala
  // (Section 508, EDI 837, ICD-10) result nahi hai — woh sirf number hai.
  const resultNumbers = raw
    .filter((m) => !m[2])
    .map((m) => m[1].trim())
    .filter((n) => /%|\$|k$|m$|million|billion/i.test(n)
      || (/\+$/.test(n) && Number(n.replace(/[^\d.]/g, '')) >= 20)
      || Number(n.replace(/[^\d.]/g, '')) >= 10000)
  // Tool/system/employer naam: vaakya ke beech mein capitalized shabd
  // (Python, Tableau, Snowflake) ya acronym/code shape (SQL, CI/CD).
  // Vaakya-shuru wala capitalized shabd saboot nahi hai.
  const STOP_CAP = /^(The|And|With|For|In|At|On|To|Of|A|An|I|My|Currently|Before|Day|Strong|Skilled|Healthcare|Senior|Data|Business|Full|Stack|Software|Developer|Analyst|Engineer|Manager|Consultant|Professional|Summary|Experience|Years|Year|United|States|India|Chicago|Dallas|January|February|March|April|May|June|July|August|September|October|November|December)$/
  const toolLike = [...new Set(sentencesOf(t).flatMap((sent) =>
    wordsOf(sent).slice(1)
      .map((w) => w.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9.+#/-]+$/g, ''))
      .filter((w) => /^[A-Z][A-Za-z0-9.+#/-]{1,20}$/.test(w) && !STOP_CAP.test(w))))]
  return { numbers, resultNumbers, toolLike }
}

export function khaaliHits(text = '') {
  const low = String(text || '').toLowerCase()
  return KHAALI_PHRASES.filter((p) => low.includes(p))
}

// Bullet bhasha: opener dohraav + lambai ek-jaisi = template tell.
export function bulletTemplateSignal(bullets = []) {
  const texts = (bullets || []).map((b) => (typeof b === 'string' ? b : b?.text || b?.rewritten || '')).filter(Boolean)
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
  // Template tell: opener dohraav zyada + lambai bilkul ek-jaisi (CV kam).
  const templatePct = Math.min(100, Math.round(openerRepeatPct * 0.7
    + Math.max(0, 35 - lengthCvPct) * 0.85))
  return { bullets: texts.length, openerRepeatPct, lengthCvPct, templatePct }
}

// Original summary + bullet naap. Har score percent mein.
export function measureSummaryVoice({ summary = '', bullets = [], role = '' } = {}) {
  const text = String(summary || '').trim()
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
  // I natural: hai, par har vaakya I se shuru nahi, ghana bhi nahi.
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
    // Awaaz ki taakat: specific upar, khaali/template neeche.
    voiceStrengthPct: Math.max(0, Math.min(100, Math.round(
      specificityPct * 0.65 + (100 - khaaliPct) * 0.2 + (100 - tpl.templatePct) * 0.15
      - (words > 60 ? 10 : 0)))),
    role: String(role || ''),
  }
}

const SPECIFIC_OK = 35 // specificityPct isse upar = asal baat hai
const KHAALI_OK = 34    // ek khaali phrase tak chalega, zyada = khaali summary

// First-person VARIANT option (27 Dec 2026, unseen test ke baad):
// chaaron asal original summary mein I 0% tha, par Alekya r7 mein
// writer-made first-person jeeta tha. Isliye mazboot+specific summary
// par first-person ek OPTION hai (judge A/B ke liye), default nahi —
// default faisla upar wala dynamic hi rahega. Threshold exact aur
// labelled hai, judge confidence ka andaza code mein hardcode nahi:
//   specificityPct >= 50  (Alekya original 50%, Darshan unseen 50%,
//                          Deepanjan unseen 75% — isse neeche baat patli)
//   voiceStrengthPct >= 55 (Darshan 57%, Alekya 58%, Deepanjan 84%)
//   khaaliPct <= 34       (max ek khaali phrase; Sanjana specificity
//                          100% par khaali 100% thi — woh bahar rahegi)
//   summary maujood ho, I bhara hua na ho.
// Kamzor/khaali/bina-summary par variant milega hi nahi, no-I hi.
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
      ? `mazboot specific summary hai (specificity ${m.specificityPct}% >= ${th.minSpecificityPct}%, strength ${m.voiceStrengthPct}% >= ${th.minVoiceStrengthPct}%, khaali ${m.khaaliPct}% <= ${th.maxKhaaliPct}%) — first-person variant option khula hai, default faisla alag rahega`
      : `first-person variant band hai (specificity ${m.specificityPct ?? 0}%/${th.minSpecificityPct}%, strength ${m.voiceStrengthPct ?? 0}%/${th.minVoiceStrengthPct}%, khaali ${m.khaaliPct ?? 0}%/${th.maxKhaaliPct}% max, summary ${m.hasSummary ? 'hai' : 'nahi hai'}) — kamzor/khaali par no-I hi` }
}

// Faisla dynamic — har candidate ka naap alag, faisla alag.
export function decideSummaryVoice(measure) {
  const m = measure || {}
  if (!m.hasSummary) {
    return { voice: 'no-i', mode: 'build-specific-no-i',
      reason: 'original summary hai hi nahi — bullet ke sabse mazboot result se specific no-I summary banao, I zabardasti nahi' }
  }
  const specific = m.specificityPct >= SPECIFIC_OK
  const khaali = m.khaaliPct > KHAALI_OK || !specific
  if (m.iCount > 0 && m.iNatural && specific && m.khaaliPct <= KHAALI_OK) {
    return { voice: 'first-person', mode: 'keep-first-person',
      reason: `I natural hai (${m.iCount} baar, ${m.iPerSentence}/vaakya) aur baat specific hai (${m.specificityPct}%) — candidate ki awaaz rakho, sirf JD shabd ghusao` }
  }
  if (m.iCount > 0 && m.iBhara) {
    return { voice: 'no-i', mode: 'thin-i-to-no-i',
      reason: `I bhara hua hai (${m.iCount} baar, ${m.iPerSentence}/vaakya) — machine/self-obsessed lagta hai, no-I mein badlo aur specific rakho` }
  }
  if (m.iCount > 0 && m.iNatural && specific && m.khaaliPct > KHAALI_OK) {
    return { voice: 'first-person', mode: 'keep-first-person-strip-khaali',
      reason: `I natural hai aur baat specific hai (${m.specificityPct}%), par khaali phrase bhare hain (${m.khaaliPct}%) — awaaz rakho, khaali phrase hatao` }
  }
  if (m.iCount > 0 && khaali) {
    return { voice: 'no-i', mode: 'convert-khaali-to-no-i-specific',
      reason: `I hai par baat khaali hai (specificity ${m.specificityPct}%, khaali ${m.khaaliPct}%) — no-I mein badlo, asal number/kaam lao` }
  }
  if (m.iCount > 0) {
    return { voice: 'first-person', mode: 'keep-first-person',
      reason: `I hai aur baat theek hai (specificity ${m.specificityPct}%) — awaaz rakho` }
  }
  // I hai hi nahi.
  if (specific && m.khaaliPct > KHAALI_OK) {
    return { voice: 'no-i', mode: 'keep-no-i-strip-khaali',
      reason: `I 0 baar, baat specific hai (${m.specificityPct}%) par khaali phrase bhare hain (${m.khaaliPct}%: ${m.khaaliPhrases.join(', ')}) — number/tool rakho, khaali phrase hatao, lambai 40-60 karo` }
  }
  if (specific && m.khaaliPct <= KHAALI_OK) {
    return { voice: 'no-i', mode: 'keep-no-i-preserve-words',
      reason: `I 0 baar, baat specific hai (${m.specificityPct}%) — candidate ke shabd barkaraar, sirf JD shabd ghusao, I zabardasti nahi` }
  }
  return { voice: 'no-i', mode: 'rebuild-no-i-specific',
    reason: `I 0 baar aur baat khaali hai (specificity ${m.specificityPct}%, khaali ${m.khaaliPct}%) — no-I hi rakho par asal number/kaam se dobara banao` }
}

export function summaryVoiceDecision({ summary = '', bullets = [], role = '', variant = null } = {}) {
  const measure = measureSummaryVoice({ summary, bullets, role })
  const decision = decideSummaryVoice(measure)
  // Variant option hamesha naap ke saath brief mein jayega taaki judge
  // A/B bina dobara naape ban sake; variant manga hi nahi to default
  // faisla bilkul nahi badlega.
  const firstPersonVariant = firstPersonVariantEligibility(measure)
  const variantRequested = variant === 'first-person' || variant?.summary === 'first-person'
  if (variantRequested && firstPersonVariant.eligible) {
    return { voice: 'first-person', mode: 'variant-first-person-strong-specific',
      reason: `VARIANT mode: ${firstPersonVariant.reason}. Original I ${measure.iCount} baar tha — ye writer-made first-person hai, candidate ke asal number/tool/shabd barkaraar rahenge.`,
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

// Writer ko exact instruction: kaun si awaaz, kitne shabd, kya rakho
// kya badlo. Vague "achha likho" kabhi nahi (prompt precision rule).
export function buildSummaryVoiceInstruction(decision, { jdKeywords = [] } = {}) {
  const d = decision || {}
  const m = d.measure || {}
  const keep = []
  if (m.resultNumbers?.length) keep.push(`asal number barkaraar: ${m.resultNumbers.join(', ')}`)
  if (m.toolLike?.length) keep.push(`tool/system naam barkaraar: ${m.toolLike.slice(0, 6).join(', ')}`)
  const drop = m.khaaliPhrases?.length
    ? `ye khaali phrase summary mein bilkul nahi: ${m.khaaliPhrases.join(', ')}`
    : 'khaali phrase ("results-driven", "proven track record", "passionate") bilkul nahi'
  const jd = jdKeywords.length
    ? `JD shabd sirf proof wale ghusao, exact phrase mein: ${jdKeywords.slice(0, 6).join(', ')} — jiska bullet proof nahi woh summary mein nahi`
    : 'JD shabd sirf wahi ghusao jiska bullet proof hai'
  const voiceLine = d.voice === 'first-person'
    ? 'Awaaz FIRST-PERSON rakho jaise candidate khud bol raha hai: "I" kul 1-4 baar, har vaakya "I" se shuru mat karo, "my" chalega. Candidate ke apne shabd jahan sahi hain wahan barkaraar.'
    : 'Awaaz bina-"I" wali rakho: "I", "my", "me" summary mein 0 baar. Zabardasti first-person mat banao.'
  const modeLine = {
    'keep-first-person': 'Original awaaz mazboot hai — usi ko rakho, sirf JD shabd aur sabse mazboot result pehle vaakya mein lao.',
    'keep-no-i-preserve-words': 'Original baat specific hai — candidate ke shabd barkaraar rakho, sirf JD shabd ghusao aur lambai theek karo.',
    'convert-khaali-to-no-i-specific': 'Original khaali hai — badi baatein hatao, bullet ka sabse mazboot asal result/scale pehle vaakya mein lao.',
    'thin-i-to-no-i': 'Original mein "I" bhara hai — use hata kar seedhi specific baat likho.',
    'rebuild-no-i-specific': 'Original khaali hai — bullet ke asal number/kaam se summary dobara banao, khaali phrase ek bhi nahi.',
    'keep-first-person-strip-khaali': 'Awaaz aur specific baat rakho, sirf khaali phrase hatao.',
    'keep-no-i-strip-khaali': 'Number/tool wali specific baat rakho, khaali phrase hatao, lambai 40-60 words karo.',
    'build-specific-no-i': 'Original summary nahi hai — bullet ke sabse mazboot result, domain aur bullet-proven tool se summary banao.',
    'variant-first-person-strong-specific': 'VARIANT mode hai: summary mazboot+specific hai isliye writer-made first-person allowed hai — "I" exact 1-3 baar natural jagah par, pehla vaakya sabse mazboot proven result se, candidate ke asal number/tool/domain shabd barkaraar. Ye awaaz candidate ki apni lage, har vaakya "I" se shuru mat karo, naya number/skill invent mat karo.',
  }[d.mode] || ''
  const variantLine = d.variant?.applied
    ? `Variant threshold pass hai (specificity ${d.measure?.specificityPct}% >= ${FIRST_PERSON_VARIANT_THRESHOLDS.minSpecificityPct}%, strength ${d.measure?.voiceStrengthPct}% >= ${FIRST_PERSON_VARIANT_THRESHOLDS.minVoiceStrengthPct}%, khaali ${d.measure?.khaaliPct}% <= ${FIRST_PERSON_VARIANT_THRESHOLDS.maxKhaaliPct}%) — gate first-person allow karega, khaali phrase phir bhi 0.`
    : (d.variant?.requested
      ? `Variant manga tha par threshold pass nahi (${d.variant.reason}) — upar wali awaaz hi final hai, zabardasti first-person mat banao.`
      : '')
  return [
    `SUMMARY VOICE FAISLA (code naap se, brief.summaryVoice): voice=${d.voice}, mode=${d.mode}.`,
    voiceLine, modeLine, variantLine,
    'Lambai exact 40-60 words, 2-3 vaakya. Pehla vaakya sabse mazboot proven result/scale, phir domain.',
    keep.length ? `Rakho: ${keep.join('; ')}.` : 'Rakho: bullet-proven asal kaam hi, naya number/skill invent nahi.',
    `Badlo/hatao: ${drop}.`,
    jd + '.',
    'Machine-generated bilkul na lage: har vaakya ek hi shape ka nahi, candidate ke domain ke shabd, seedhi baat.',
  ].filter(Boolean).join('\n')
}

// Gate: output summary faisle se milti hai ya nahi. Chhoti galti =
// exact repair instruction (small-fault pattern), fallback nahi.
export function checkSummaryVoiceOutput(summary = '', decision = null) {
  const text = String(summary || '').trim()
  const words = wordsOf(text).length
  const issues = []
  if (!text) issues.push({ type: 'summary_missing', fix: '40-60 words ki summary likho, faisle wali awaaz mein.' })
  if (text && (words < 40 || words > 60)) {
    issues.push({ type: 'summary_words', detail: `${words} words`,
      fix: `Summary exact 40-60 words karo (abhi ${words}), pointer/number kaate bina.` })
  }
  const khaali = khaaliHits(text)
  if (khaali.length) {
    issues.push({ type: 'summary_khaali_phrase', detail: khaali.join(', '),
      fix: `Ye khaali phrase hatao: ${khaali.join(', ')} — unki jagah bullet ka asal number/kaam likho, baaki summary mat chhedo.` })
  }
  if (decision?.voice === 'no-i') {
    const fp = text.match(/\bI\b|\bmy\b|\bme\b/gi) || []
    if (fp.length) issues.push({ type: 'summary_voice_mismatch', detail: `no-I faisla par first-person ${fp.length} baar`,
      fix: 'Summary se "I/my/me" hatao, wahi baat bina-"I" mein likho, number/tool barkaraar rakho.' })
  }
  if (decision?.voice === 'first-person') {
    const iCount = (text.match(/\bI\b/g) || []).length
    if (iCount === 0) issues.push({ type: 'summary_voice_mismatch', detail: 'first-person faisla par I 0 baar',
      fix: 'Candidate ki first-person awaaz rakho: "I" 1-4 baar natural jagah par, har vaakya I se shuru mat karo.' })
    if (iCount > 4) issues.push({ type: 'summary_voice_mismatch', detail: `I ${iCount} baar bhara hua`,
      fix: `Summary mein "I" max 4 baar rakho (abhi ${iCount}), baaki vaakya seedhe likho.` })
    // Variant writer-made hai, candidate ki apni awaaz nahi — isliye
    // gate yahan sakht hai: I exact 1-3, zyada = machine/self-obsessed.
    if (decision?.variant?.applied && iCount > 3) {
      issues.push({ type: 'summary_variant_i_too_many', detail: `variant mode mein I ${iCount} baar`,
        fix: `Variant summary mein "I" exact 1-3 baar rakho (abhi ${iCount}), baaki vaakya seedhe likho, number/tool barkaraar rakho.` })
    }
  }
  const spec = specificSignals(text)
  if (text && spec.resultNumbers.length === 0 && spec.toolLike.length === 0) {
    issues.push({ type: 'summary_not_specific',
      fix: 'Summary mein bullet-proven asal number/scale ya tool naam lao — khaali badi baat nahi chalegi, naya number invent mat karo.' })
  }
  return { ok: issues.length === 0, words, wordsOk: words >= 40 && words <= 60,
    voice: decision?.voice || null, mode: decision?.mode || null,
    khaaliPhrases: khaali, specificityPct: specificityOf(spec),
    issues }
}

// --- Machine tell naap (27 Dec 2026, unseen test: naya machine 62%
// vs original 42.5% judge par). Code naap judge % ka daava nahi hai —
// ye sirf template line ke teen pakke nishaan naapta hai jo code se
// dikhte hain: (1) opener dohraav, (2) lambai ek-jaisi, (3) khaali
// phrase. Candidate ke asal shabd kitne bache, ye bhi naap hai.
// Threshold exact labelled, andaza confidence hardcode nahi.
export const MACHINE_TELL_THRESHOLDS = Object.freeze({
  maxOpenerRepeat: 3,        // ek opener 3 se zyada bullet mein = template
  minLengthCvPct: 15,        // lambai CV isse kam = sab bullet ek naap ke
  minBulletsForLengthGate: 6,
  maxTemplatePct: 40,        // bulletTemplateSignal isse upar = template line
  minCandidateWordRetentionPct: 50,
})

const bulletTextOf = (b) => (typeof b === 'string' ? b
  : b?.rewritten || b?.text || b?.original || '')
const STOP_WORDS = new Set(['with', 'from', 'that', 'this', 'were', 'have',
  'been', 'across', 'using', 'used', 'into', 'their', 'they', 'them',
  'then', 'than', 'over', 'under', 'about', 'which', 'while', 'where'])
const contentWordsOf = (texts) => new Set(texts.flatMap((t) =>
  String(t).toLowerCase().match(/[a-z][a-z0-9+#.-]{3,}/g) || [])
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
      detail: `opener "${maxOpener}" ${maxOpenerCount} bullet mein (max ${th.maxOpenerRepeat})`,
      fix: `"${maxOpener}" se shuru hone wale ${maxOpenerCount - th.maxOpenerRepeat} bullet ka opener badlo — har bullet ka asal kaam wala verb use karo (candidate ke shabd se), pointer/number mat kaato.` })
  }
  if (texts.length >= th.minBulletsForLengthGate && tpl.lengthCvPct < th.minLengthCvPct) {
    issues.push({ type: 'machine_length_uniform',
      detail: `bullet lambai CV ${tpl.lengthCvPct}% (min ${th.minLengthCvPct}%), lambai ${Math.min(...lens)}-${Math.max(...lens)} words`,
      fix: `Sab bullet ek naap ke mat rakho: kuch chhote scope bullet chhote hi rakho, kuch detail wale lambe — har bullet original ke 90-115% ke andar, pointer kaat kar lambai mat ghatao.` })
  }
  if (tpl.templatePct > th.maxTemplatePct) {
    issues.push({ type: 'machine_template_high',
      detail: `template naap ${tpl.templatePct}% (max ${th.maxTemplatePct}%), opener dohraav ${tpl.openerRepeatPct}%, lambai CV ${tpl.lengthCvPct}%`,
      fix: 'Template line todo: opener alag-alag karo, lambai natural vary karo, ek hi tail clause do bullet mein mat rakho — candidate ke asal domain shabd barkaraar rakho.' })
  }
  if (khaali.length) {
    issues.push({ type: 'machine_khaali_phrase', detail: khaali.join(', '),
      fix: `Ye khaali phrase summary/bullet se hatao: ${khaali.join(', ')} — unki jagah candidate ka asal kaam/number likho, baaki text mat chhedo.` })
  }
  if (candidateWordRetentionPct !== null
      && candidateWordRetentionPct < th.minCandidateWordRetentionPct) {
    issues.push({ type: 'machine_candidate_words_lost',
      detail: `candidate ke asal shabd sirf ${candidateWordRetentionPct}% bache (min ${th.minCandidateWordRetentionPct}%)`,
      fix: 'Candidate ke asal domain shabd/phrase wapas lao jahan sahi the — synonym se har bullet ko template bhasha mein mat badlo, sirf galti/tense/kamzor jagah badlo.' })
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
    // Code naap: template 65% wazan + khaali 35%. Judge ka machine %
    // isse alag hai, ye sirf code-pakde nishaan ka score hai.
    machineTellPct: Math.round(tpl.templatePct * 0.65 + khaaliPct * 0.35),
    thresholds: th, issues }
}

// Writer ko exact machine-tell instruction, original naap ke saath.
export function buildMachineTellInstruction(originalMeasure = null) {
  const th = MACHINE_TELL_THRESHOLDS
  const lines = [
    `MACHINE TELL GATE (code naapega, brief.machineTell): ek opener max ${th.maxOpenerRepeat} bullet mein, bullet lambai CV kam se kam ${th.minLengthCvPct}% (${th.minBulletsForLengthGate}+ bullet ho to), template naap max ${th.maxTemplatePct}%.`,
    'Opener diversity: har bullet ka opener uske asal kaam se aaye — ek hi verb ("Built", "Developed", "Led") baar-baar mat lagao, candidate ke apne verb/shabd jahan sahi hain wahan barkaraar rakho.',
    'Lambai variance: sab bullet 18-30 words ke ek naap par mat lao — chhota scope bullet chhota, detail wala lamba, har bullet original lambai ke 90-115% ke andar. Lambai badalne ke liye pointer/detail mat kaato, filler tail kaat sakte ho.',
    'Khaali phrase ban hai summary aur bullet dono mein: "results-driven", "proven track record", "passionate", "leveraging", "utilizing", "robust solutions", "enhance operational efficiency" type badi baat bilkul nahi — asal kaam, asal number, candidate ke domain shabd likho.',
    'Ek hi tail clause do bullet mein nahi, har bullet mein number ghusana bhi machine tell hai — density rule ke andar raho, suggested metric clean mein prep defence ke saath rahega (USP).',
  ]
  if (originalMeasure?.maxOpenerCount > th.maxOpenerRepeat) {
    lines.push(`Original mein opener "${originalMeasure.maxOpener}" ${originalMeasure.maxOpenerCount} baar hai — rewrite mein use max ${th.maxOpenerRepeat} par lao, baaki bullet ke opener asal kaam se badlo.`)
  }
  if (originalMeasure && originalMeasure.bullets >= th.minBulletsForLengthGate
      && originalMeasure.lengthCvPct < th.minLengthCvPct) {
    lines.push(`Original lambai CV sirf ${originalMeasure.lengthCvPct}% hai — rewrite mein natural variance lao (chhote bullet chhote, lambe lambe), detail kaate bina.`)
  }
  return lines.join('\n')
}
