// Quality lanes — Aditya approved 26 Dec 2026 17:38 IST (local only).
// (a) Real GPT-OSS criticTenseFn production caller: dictionary first
//     (criticTenseFallback.js), unknown verb -> critic returns ONLY the
//     exact replacement word + max 2 exact neighbour fixes; code
//     validates/applies, unsure/wrong form blocks for admin.
// (b) Reader critic lane: full-resume quality/naturalness 0-10 (0.5
//     steps), exact weak bullet keys + specific fix instruction each.
//     Below READER_FLAG_THRESHOLD it FLAGS admin/gate, never blocks:
//     reader taste is subjective and a hard block would trade the USP
//     (suggested metrics / wall / JD coverage) for one model's mood;
//     the gate checklist remains the only hard ship block. 7.0 chosen
//     because Claude-reader ceiling on these resumes is ~7.5-8 and
//     gate-passing finals scored 6.0-6.5 in live runs — flagging below
//     7.0 catches the weak tail without flagging every resume; below
//     6.0 is a strong flag (admin reads before send, still no auto-cut).
// (c) Summary best-of-2: writer returns exactly 2 versions in ONE call,
//     code scores both against the hard rules (40-75 words, cap
//     raised 28 Dec verify5 / writer aim 55-65, code years,
//     1 result lead, employer at most once, no dump/markdown/invented
//     number), reader critic picks the more natural of the code-valid
//     ones. Strict loop (28 Dec night): when the summary critic
//     catches a fault, the exact faults go back to the LLM in a
//     specific reprompt rewrite loop and every rewrite is
//     code-validated; deterministic repair / code summary is the
//     fallback ONLY after that loop fails validation.
// (d) Prep prose lane: LLM fills basis/defence/swap/verify per suggested
//     metric, traceable to the exact bullet + metric, no repetition
//     across cards; any invalid/missing/repeated card falls back to
//     the deterministic code prep card for that metric.
// USP intact: wall never trimmed, cap 6/4, density 40-50%, no invented
// events/dollar/intern/one-page, old layout untouched. Every lane is
// bounded (maxTokens) and cost-estimated at Crusoe rates before call.
import { llmGateway } from '../../../ai/gateway/llmGateway.js'
import { PRECISION } from '../../../ai/promptPrecision.js'
import { buildCriticTenseInstruction } from './criticTenseFallback.js'
import { summaryNeedsRebuild, buildCodeSummary, stripMarkdown,
  repairUnbackedSummaryAcronyms } from './codeEnforcement.js'
import { computeDomainYears } from '../synthesis/writerRules26Dec.js'
import { CRUSOE } from './writerRetry.js'
import { measureSummaryCoverage, repairSummaryGarble }
  from '../synthesis/summaryCritic27Dec.js'

export const READER_FLAG_THRESHOLD = 7.0
// Round63: ['8']/['10']/true Number()/String() se asal score/YOE/role fake
const n63=(v)=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&/^-?\d+(?:\.\d+)?$/.test(v.trim())?Number(v.trim()):null
const s63=(v)=>typeof v==='string'?v:''
export const READER_STRONG_FLAG_THRESHOLD = 6.0
export const QUALITY_MODEL = 'openai/gpt-oss-120b'
// Sprint 4 hard cap: prevent runaway hidden retries inside qualityLanes
// (previously criticTense + summaryBestOf2 + summaryFix + reader + gateLoop
// could burn 12+ extra calls on a single flagged resume).
export const LANE_LLM_MAX_CALLS = 4

const gen = (llmGenerate) => typeof llmGenerate === 'function'
  ? llmGenerate : (params) => llmGateway.generate(params)
const parseJson = (text) => {
  try { return JSON.parse(String(text || '').replace(/^```(?:json)?|```$/gm, '').trim()) }
  catch {
    const m = String(text || '').match(/\{[\s\S]*\}/)
    try { return m ? JSON.parse(m[0]) : null } catch { return null }
  }
}
export function estimateLaneCostPaise(messages, maxOutputTokens) {
  const chars = (Array.isArray(messages) ? messages : []).reduce((n, m) => n + s63(m?.content).length, 0)
  maxOutputTokens = n63(maxOutputTokens) ?? 0
  const inputTokens = Math.ceil(chars / 4)
  const usd = (inputTokens / 1e6) * CRUSOE.inputPer1M
    + (maxOutputTokens / 1e6) * CRUSOE.outputPer1M
  return { inputTokens, maxOutputTokens,
    estPaise: +(usd * CRUSOE.inrPerUSD * 100).toFixed(2),
    rates: `Crusoe $${CRUSOE.inputPer1M}/$${CRUSOE.outputPer1M} per 1M, Rs${CRUSOE.inrPerUSD}/$ (labelled estimate)` }
}

// ---- (a) critic tense production caller -----------------------------
export function makeCriticTenseFn(llmGenerate = null, { model = QUALITY_MODEL } = {}) {
  const generate = gen(llmGenerate)
  return async ({ task, instruction }) => {
    const messages = [
      { role: 'system', content: `You are the tense critic. Dictionary repair already failed for this one verb. Return ONLY the exact JSON named in the instruction: one replacement word, at most 2 exact neighbouring-word fixes, or notVerb/unsure. Never rewrite the bullet, never change a number, tool or fact. ${PRECISION.critic}` },
      { role: 'user', content: instruction || buildCriticTenseInstruction(task) },
    ]
    const out = await generate({ model, purpose: 'critic_tense_fallback',
      messages, temperature: 0, maxTokens: 220, responseFormat: 'json_object' })
    const parsed = parseJson(out?.text || out?.content || '')
    // Unparseable critic answer = unsure = block/admin, never guess.
    return parsed && typeof parsed === 'object' ? parsed : { unsure: true }
  }
}

// ---- (c) summary best-of-2 ------------------------------------------
// Permanent summary-number handling (26 Dec 2026 evening, Aditya:
// "no makeshift fix"). Root cause of live invented-number:0 on 8/8 versions:
// prompt bullets were labelled [0_7] style keys and the model copied
// the citation into the summary; the checker then read 0 (and 7) as
// invented metrics. Fix at every layer, not one regex:
//  (1) prompt bullets carry NO numeric keys, allowed numbers are listed
//      verbatim, word target sits inside the hard range with buffer;
//  (2) deterministic artifact strip (citations/markdown) before scoring;
//  (3) number comparison by VALUE (600K = 600,000, 1.5M, commas,
//      trailing punctuation, %/+) instead of raw string equality;
//  (4) deterministic repair only where certain: sentence-trim over-long
//      versions, drop a later sentence carrying an invented number;
//      invented number in the lead sentence is never repaired away —
//      version invalid, code summary fallback ships. Re-score after
//      every repair; nothing ships on the pre-repair verdict.
export function extractNumberValues(text) {
  const out = []
  const re = /\$?\d[\d,]*(?:\.\d+)?\s*([KMB])?\b\+?%?/gi
  let m
  // Round77: array text/sentence/summary coercion/crash se asal number/result fake tha.
  while ((m = re.exec(typeof text === 'string' ? text : ''))) {
    const raw = m[0]
    const num = parseFloat(raw.replace(/[$,+%\s]/g, '').replace(/[KMB]$/i, ''))
    if (!Number.isFinite(num)) continue
    const mult = { K: 1e3, M: 1e6, B: 1e9 }[(m[1] || '').toUpperCase()] || 1
    out.push({ raw, value: Math.round(num * mult * 100) / 100, index: m.index })
  }
  return out
}
export function stripSummaryArtifacts(summary) {
  return stripMarkdown(summary || '')
    .replace(/\[\s*(?:exp|proj|experience|projects)?_?\d+_\d+\s*\]/gi, '')
    .replace(/\(\s*(?:exp|proj)?_?\d+_\d+\s*\)/gi, '')
    .replace(/\s+([.,;])/g, '$1').replace(/\s{2,}/g, ' ').trim()
}
const splitSentences = (s) => s.split(/(?<=[.!?])\s+/).filter(Boolean)
const wordCount = (s) => s.split(/\s+/).filter(Boolean).length

// Label-leak (live Sanjana 26 Dec 18:29 IST): the model pushed a bullet-label
// like fragment into the summary — "achieved Healthcare 3:
// Refined dashboard..." — and when 3 matched the code years, the
// invented-number check did not catch it at all, and the awkward summary shipped.
// This is a small-fault class (Aditya 18:25: on a small fault, no
// fallback; a critic specific change + gate recheck), not fact
// invention: the label digit is not a metric claim, so
// it is not counted in invented-number either (position-aware).
// Anchor pattern: an achieved/delivered/result/highlight type word +
// 0-3 label words + a bare 1-2 digit + colon + a Capitalised clause.
// Generic pattern: Title-Case label + bare digit + colon + past/
// gerund verb. Legit colons survive: percent ("95%:"), a number after a noun
// ("3 teams:"), a year ("2023:"), a ratio ("3:1"), a code
// ("ICD-10:"), a real Phase/Version/Step/Level type label.
const LABEL_LEAK_ANCHOR = /\b(?:achieved|delivered|completed|result|outcome|highlight|achievement|bullet|experience|project|role|task)\b(?:\s+(?!(?:achieved|delivered|completed|result|outcome|highlight|achievement|bullet|experience|project|role|task)\b)(?![A-Za-z]+(?:ed|ing)\b)[A-Za-z][\w&/-]*){0,3}?\s+\d{1,2}\s*:\s+(?=[A-Z][a-z]+)/gi
const LABEL_LEAK_GENERIC = /\b(?!(?:Phase|Version|Step|Part|Level|Tier|Grade|Class|Type|Category)\b)[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2}\s+\d{1,2}\s*:\s+(?=[A-Z][a-z]+(?:ed|ing)\b)/g
export function findSummaryLabelLeaks(summary) {
  const s = String(summary || '')
  const found = []
  for (const re of [LABEL_LEAK_ANCHOR, LABEL_LEAK_GENERIC]) {
    let m
    while ((m = re.exec(s))) {
      const text = m[0].replace(/\s+$/, '')
      if (!found.some((f) => m.index < f.end && m.index + text.length > f.index))
        found.push({ text, index: m.index, end: m.index + text.length })
    }
  }
  return found.sort((a, b) => a.index - b.index)
}

export function scoreSummaryVersion(summary, resume,
  { claimableYears = null, voice = null } = {}) {
  const s = stripSummaryArtifacts(summary)
  const years = claimableYears
    ?? computeDomainYears(resume.roles || [], []).claimableDomainYears
  // Backing corpus = roles AND projects (verify10 hunt: a
  // project-backed acronym/number, e.g. RAG, read as unbacked
  // here while check 53 and coverage counted the project bullet).
  const bulletCorpus = [...(resume.roles || []), ...(resume.projects || [])]
    .flatMap((r) => r.bullets || []).join(' ')
  // Acronym backing also counts role titles/companies (check 53);
  // invented-number backing stays bullet-only.
  const acronymCorpus = bulletCorpus + ' '
    + (resume.roles || []).map((r) => `${r.title || ''} ${r.company || ''}`).join(' ')
  const rebuild = summaryNeedsRebuild(s,
    { claimableYears: years, bulletCorpus: acronymCorpus })
  const words = wordCount(s)
  const employers = (resume.roles || []).map((r) => (r.company || '').replace(/\s*\([^)]*\)\s*$/, '').trim())
    .filter((c) => c.length >= 3)
  // Lookarounds, not \b: employer can end non-word (Yahoo!, Acme Inc.).
  const employerRepeats = employers.filter((c) =>
    (s.match(new RegExp(`(?<![A-Za-z0-9+#_])${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9+#_])`, 'g')) || []).length > 1)
  // Invented number guard by value: every number in the summary must
  // already exist in a bullet (years claim excepted, code-checked).
  const bulletValues = new Set(extractNumberValues(bulletCorpus).map((n) => n.value))
  const labelLeaks = findSummaryLabelLeaks(s)
  const inventedNums = [...new Map(extractNumberValues(s)
    // A label-leak digit is not a metric claim — it is only
    // a label-leak issue (a small fault), not an invented fact.
    .filter((n) => !labelLeaks.some((l) => n.index >= l.index && n.index < l.end))
    .filter((n) => n.value !== years && !bulletValues.has(n.value))
    .map((n) => [n.value, n.raw])).values()]
  // Unified summary system (27 Dec): best-of-2 version must also pass
  // live overview coverage (role/domain + >=2 bullet-proven skills +
  // >=1 real metric, no tool-list opener, no empty phrase, 40-75 words).
  const coverage = measureSummaryCoverage({ summary: s,
    bullets: [...(resume.roles || []), ...(resume.projects || [])]
      .flatMap((x) => x.bullets || []),
    skills: (resume.skillsLines || []).flatMap((l) => l.names || []),
    targetRole: resume.headline || resume.roles?.[0]?.title || '',
    domainWords: resume.domainKeywords || [],
    // Declared top facts / years come from the candidate's own
    // summary; without it the lane measure diverged from the gate.
    originalSummary: resume.originalSummary || '' })
  const coverageIssues = coverage.issues
    .filter((i) => i.slot !== 'words') // words already via rebuild
    .map((i) => `summary-coverage-${i.slot}`)
  // No suggested metric in the summary: a number that came only from addedMetricMeta
  // and was not in the original bullet is a leak.
  const originalValues = new Set(extractNumberValues(
    (resume.originalBullets || []).join(' ')).map((n) => n.value))
  const suggestedValues = new Set((resume.addedMetricMeta || [])
    .flatMap((m) => extractNumberValues(String(m.metric || '')).map((n) => n.value))
    .filter((v) => v !== years && !originalValues.has(v)))
  const suggestedLeak = extractNumberValues(s)
    .filter((n) => suggestedValues.has(n.value)).map((n) => n.raw)
  const issues = [rebuild, ...coverageIssues,
    suggestedLeak.length ? `suggested-metric-in-summary:${[...new Set(suggestedLeak)].join(',')}` : null,
    employerRepeats.length ? `employer-repeat:${employerRepeats.join(',')}` : null,
    labelLeaks.length ? `label-leak:${labelLeaks.map((l) => l.text).join(' | ')}` : null,
    inventedNums.length ? `invented-number:${inventedNums.join(',')}` : null,
    (voice || resume.summaryVoice) !== 'first-person'
      && /\bI\b|\bmy\b|\bme\b/i.test(s)
      ? 'first-person-in-no-i-summary' : null,
    /\b(intern|internship)\b/i.test(s) && !/\b(intern|internship)\b/i.test(bulletCorpus)
      ? 'intern-label-not-in-input' : null].filter(Boolean)
  const sentences = splitSentences(s)
  const lens = sentences.map((x) => x.split(/\s+/).length)
  const variance = lens.length > 1
    ? Math.min(1, (Math.max(...lens) - Math.min(...lens)) / 20) : 0
  const templateHits = (s.match(/\b(results-driven|passionate|proven track record|dynamic|synergy|leveraging|utilizing)\b/gi) || []).length
  const naturalness = +(variance - templateHits * 0.25).toFixed(2)
  return { summary: s, words, years, valid: issues.length === 0, issues,
    naturalness, coveragePct: coverage.coveragePct,
    // Exact critic packet: the reprompt loop names these faults
    // verbatim instead of a generic "fix the summary" brief.
    coverage: {
      coveragePct: coverage.coveragePct,
      failedSlots: coverage.issues.map((i) => ({ slot: i.slot,
        severity: i.severity, detail: i.detail, fix: i.fix })),
      mustCoverSkills: coverage.mustCoverSkills || [],
      missingMustCoverSkills: coverage.missingMustCoverSkills || [],
      topSkills: coverage.topSkills || [],
      missingTopSkills: coverage.missingTopSkills || [],
      topMetrics: coverage.topMetrics || [],
      missingTopMetrics: coverage.missingTopMetrics || [],
      garbleIssues: (coverage.garble?.issues || []).map((i) => ({
        type: i.type, sentence: i.sentence, detail: i.detail })),
      tenseIssues: (coverage.tense?.issues || []).map((i) => ({
        type: i.type, detail: i.detail })),
      declaredYears: coverage.declaredYears || null,
      yearsMissing: Boolean(coverage.yearsMissing),
    } }
}

// Deterministic repair, certain cases only, re-scored after repair.
export function repairSummaryVersion(summary, resume, opts = {}) {
  const repairs = []
  let s = stripSummaryArtifacts(summary)
  const garbleFix = repairSummaryGarble(s)
  if (garbleFix.actions.length && garbleFix.text) {
    s = garbleFix.text
    repairs.push(...garbleFix.actions)
  }
  if (s !== stripMarkdown(summary || '')) repairs.push('citation-artifact-stripped')
  const floor = (opts.claimableYears ?? 1) < 1 ? 30 : 40 // 40-75 (28 Dec cap sync), fresher floor 30
  // Over-long: drop trailing sentences (lead + years sentence is first
  // by prompt contract) while staying at/above the floor.
  let sentences = splitSentences(s)
  while (wordCount(sentences.join(' ')) > 75 && sentences.length > 2
      && wordCount(sentences.slice(0, -1).join(' ')) >= floor) {
    sentences = sentences.slice(0, -1); repairs.push('trailing-sentence-trimmed')
  }
  s = sentences.join(' ')
  // Invented number in a later sentence: drop that sentence only if
  // the remainder still meets floor; lead-sentence invention = invalid.
  let scored = scoreSummaryVersion(s, resume, opts)
  if (scored.issues.some((i) => i.startsWith('invented-number'))) {
    const bulletCorpus = [...(resume.roles || []), ...(resume.projects || [])].flatMap((r) => r.bullets || []).join(' ')
    const bulletValues = new Set(extractNumberValues(bulletCorpus).map((n) => n.value))
    const years = scored.years
    sentences = splitSentences(s)
    const kept = sentences.filter((sent, i) => i === 0
      || !extractNumberValues(sent).some((n) => n.value !== years && !bulletValues.has(n.value)))
    if (kept.length < sentences.length && wordCount(kept.join(' ')) >= floor) {
      s = kept.join(' '); repairs.push('invented-number-sentence-dropped')
      scored = scoreSummaryVersion(s, resume, opts)
    }
  }
  return { ...scored, repairs }
}

// ---- summary result-lead critic fix (Aditya 26 Dec 18:24 IST) -------
// On a small fault, do not reject the whole summary: if the gate caught it, get
// a small specific change made. The order is fixed:
//  (1) code/dictionary certain first — if there is a fragment first sentence +
//      a result second sentence, a deterministic merge, no LLM;
//  (2) otherwise an exact instruction to the critic LLM: the exact current first
//      sentence, the exact result bullet + exact number code-chosen,
//      only the first sentence back, touch nothing else;
//  (3) code replaces only the first sentence, the other sentences
//      stay byte-identical, then a full gate recheck
//      (scoreSummaryVersion); on fail the version stays invalid
//      and pickSummary gives the code summary fallback. The fault never goes
//      out. This runs only when no version is valid
//      and at least one version's SOLE issue
//      is no-result-lead — if a valid version exists, zero extra calls.
export function hasResultLead(sentence) {
  const first = (typeof sentence === 'string' ? sentence : '')
    .replace(/\b\d+\+?\s*(?:years?|yrs?)\b/gi, 'YEARS')
  return /\$?\d[\d,.]*\s*(?:%|\+|[KMB]\b)/.test(first)
    || /\d[\d,.]*\+?\s+(?:pages|users|SKUs|KPIs|reports|records|claims|employees|dashboards|systems|stores|classes|students|patients|clients|members|experiments|tests|models|queries)\b/i.test(first)
}

export function codeResultLeadRepair(summary, resume, opts = {}) {
  const s = stripSummaryArtifacts(summary)
  const sentences = splitSentences(s)
  if (sentences.length < 2) return null
  const [s1, s2, ...rest] = sentences
  if (hasResultLead(s1) || !hasResultLead(s2)) return null
  if (wordCount(s1) > 10) return null
  // Code knows the fragment patterns for certain: "Title – 3 years." /
  // "Title 3 years." / "Title, 3 years." Merge: "Title with 3 years
  // experience <result sentence decapitalised>".
  const m = s1.match(/^(.+?)[\s,]*[–—-]?\s*(\d+)\+?\s*(?:years?|yrs?)\.?$/i)
  if (!m) return null
  const title = m[1].replace(/[\s,–—-]+$/, '').trim()
  if (!title || /\b(I|we|my)\b/.test(title)) return null
  const body = /^I\b/.test(s2) ? `, ${s2}`
    : ` ${s2.charAt(0).toLowerCase()}${s2.slice(1)}`
  const merged = `${title} with ${m[2]} years experience${body}`
  const candidate = [merged, ...rest].join(' ')
  const scored = scoreSummaryVersion(candidate, resume, opts)
  if (!scored.valid) return null
  // Number multiset must not change: merge invents nothing.
  const vals = (t) => extractNumberValues(t).map((n) => n.value).sort().join(',')
  if (vals(candidate) !== vals(s)) return null
  return { ...scored, repairs: ['code-result-lead-merge'] }
}

// Code-chosen exact result for the critic: improvement % first,
// scale count second, accuracy-type % last; a light bonus for the current role.
// The critic does not choose the number; code gives it.
export function pickSummaryResultBullet(resume) {
  let best = null
  ;(Array.isArray(resume?.roles) ? resume.roles : []).forEach((r, ri) => (r.bullets || []).forEach((b, bi) => {
    const text = String(b || '')
    if (!hasResultLead(text)) return
    let score = ri === 0 ? 2 : 0
    if (/\d\s*%/.test(text) && /\b(reduc|improv|increas|cut|sav|lower|boost|faster|shorten)/i.test(text)) score += 10
    else if (/\d\s*%/.test(text)) score += 4
    else score += 6
    if (/\baccuracy\b/i.test(text)) score -= 5
    if (!best || score > best.score)
      best = { key: `${ri}_${bi}`, company: r.company || '', bullet: text, score,
        numbers: extractNumberValues(text).map((n) => n.raw.replace(/[.,;]+$/, '')) }
  }))
  return best
}

// Small fault = a specific change to one sentence. A big/fact fault
// (invented number, years overclaim, intern label, broken grammar)
// does NOT come here — it stays a fallback/block.
export const SUMMARY_SMALL_ISSUES = ['no-result-lead', 'years-missing']
export const isSummarySmallIssue = (i) => SUMMARY_SMALL_ISSUES.includes(i)
  || i.startsWith('employer-repeat:') || i.startsWith('unbacked-acronym:')
  || i.startsWith('label-leak:')
  || /^too-short-\d+w$/.test(i)
export function summaryFixSentenceIndex(version, resume) {
  const sentences = splitSentences(stripSummaryArtifacts(version.summary || ''))
  for (const issue of version.issues || []) {
    if (issue === 'no-result-lead' || issue === 'years-missing') return 0
    if (issue.startsWith('employer-repeat:')) {
      const emp = issue.split(':')[1].split(',')[0]
      let seen = 0
      for (let i = 0; i < sentences.length; i++) {
        seen += (sentences[i].split(emp).length - 1)
        if (seen > 1) return i
      }
    }
    if (issue.startsWith('unbacked-acronym:')) {
      const ac = issue.split(':')[1].split(',')[0]
      const i = sentences.findIndex((x) => new RegExp(`\\b${ac}\\b`).test(x))
      if (i >= 0) return i
    }
    if (issue.startsWith('label-leak:')) {
      const i = sentences.findIndex((x) => findSummaryLabelLeaks(x).length)
      if (i >= 0) return i
    }
    if (/^too-short-/.test(issue)) return Math.max(0, sentences.length - 1)
  }
  return 0
}
// Code-certain small repairs: if the employer appears a second time in an "at/for/with X"
// phrase, remove the phrase; remove an unbacked acronym paren/standalone
// token. Every repair goes through a gate recheck, otherwise null.
export function codeSmallSummaryRepair(version, resume, opts = {}) {
  let s = stripSummaryArtifacts(version.summary || '')
  const repairs = []
  for (const issue of version.issues || []) {
    if (issue.startsWith('label-leak:')) {
      // A code-certain strip only when there is a past/gerund verb after the colon:
      // "experience achieved Healthcare 3: Refined" ->
      // "experience refined". If a proper noun comes, code does not guess;
      // the critic will make the specific change. Gate recheck is certain.
      for (const leak of [...findSummaryLabelLeaks(s)].reverse()) {
        const after = s.slice(leak.end).replace(/^\s+/, '')
        // The whole token must be the verb: stripping the "United" fragment of
        // "UnitedHealth" as past tense would be a wrong fix.
        const verb = (after.match(/^[A-Z][a-z]+(?=[\s,.;])/) || [])[0]
        if (!verb || !/(?:ed|ing)$/i.test(verb)) continue
        const before = s.slice(0, leak.index)
        const sentenceStart = !before.trim() || /[.!?]\s*$/.test(before)
        const keepExperience = /^experience\b/i.test(leak.text)
          && !/^experience\s+\d/i.test(leak.text)
        const replacement = (keepExperience ? 'experience ' : '')
          + (sentenceStart && !keepExperience ? verb : verb.toLowerCase())
        s = (before + replacement + after.slice(verb.length))
          .replace(/\s{2,}/g, ' ').replace(/\s+([.,;])/g, '$1').trim()
        repairs.push('code-label-leak-strip')
      }
    }
    if (issue.startsWith('employer-repeat:')) {
      for (const emp of issue.split(':')[1].split(',')) {
        const esc = emp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        let seen = 0
        s = s.replace(new RegExp(`(?:^|(?<=[.!?]\\s))(?:At|For|With)\\s+${esc}\\s+(?=[A-Z])|\\s+(?:at|for|with)\\s+${esc}\\b`, 'g'),
          (m) => (++seen > 1 ? '' : m))
        if (seen > 1) repairs.push('code-employer-repeat-strip')
      }
    }
    if (issue.startsWith('unbacked-acronym:')) {
      // Clause-aware removal only (verify10 hunt: the naive token
      // strip shipped "CI/CD on and Azure, and Generative (RAG...)"
      // as valid). Unrepairable shape = no code repair, critic or
      // code-summary fallback decides — never garble.
      const corpus = [...(resume.roles || []), ...(resume.projects || [])]
        .flatMap((r) => r.bullets || []).join(' ')
        + ' ' + (resume.roles || [])
          .map((r) => `${r.title || ''} ${r.company || ''}`).join(' ')
      const acr = repairUnbackedSummaryAcronyms(s, corpus)
      if (acr.changed) {
        s = acr.summary
        repairs.push(...acr.applied.map(
          (a) => `code-${a}`))
      }
    }
  }
  if (!repairs.length) return null
  // Acronym removal can leave the list clause it sat in spliced
  // into a gerund tail ("Experience spans ..., sustaining 95%+");
  // deterministic garble repair splits that clause before scoring,
  // so a certain repair is not rejected for a fault code created.
  const garbleFix = repairSummaryGarble(s)
  if (garbleFix.actions.length && garbleFix.text) {
    s = garbleFix.text
    repairs.push(...garbleFix.actions)
  }
  const scored = scoreSummaryVersion(s, resume, opts)
  if (scored.valid) return { ...scored, repairs }
  // Partial: one small fault went by code, the second is left for the critic
  // (in a different sentence). Issue count may stay equal when the
  // repair itself creates a small fault (acronym removal drops the
  // summary under the word floor -> too-short for the critic to
  // lengthen), as long as every remaining issue is small and at
  // least one original issue is gone — otherwise a full reject.
  if (opts.partial && scored.issues.length <= (version.issues || []).length
      && scored.issues.every(isSummarySmallIssue)
      && (version.issues || []).some((i) => !scored.issues.includes(i)))
    return { ...scored, repairs, partial: true }
  return null
}

export function buildSummaryCriticFixMessages(resume, version, { years = null } = {}) {
  const sentences = splitSentences(stripSummaryArtifacts(version.summary || version.rawVersion || ''))
  const first = sentences[0] || ''
  const rest = sentences.slice(1).join(' ')
  const result = pickSummaryResultBullet(resume)
  const title = (resume.headline || resume.roles?.[0]?.title || 'Professional').split('|')[0].trim()
  const fixIndex = summaryFixSentenceIndex(version, resume)
  const targetSentence = sentences[fixIndex] || first
  const unchanged = sentences.filter((_, i) => i !== fixIndex).join(' ')
  const employersInUnchanged = (resume.roles || []).map((r) => (r.company || '').trim())
    .filter((c) => c.length >= 3 && unchanged.includes(c))
  const restWords = unchanged.split(/\s+/).filter(Boolean).length
  const maxFixWords = Math.max(10, 75 - restWords) // total cap 75, synced 28 Dec
  const minFixWords = Math.max(8, 40 - restWords)
  // Lane D precise brief: one exact fault line per PRESENT issue
  // (rule + exact span in the target sentence + expected fix), never
  // the conditional menu of every possible small fault. The
  // title/years/result-lead rule applies only when sentence 1 is the
  // target or the fault is no-result-lead/years-missing — before, a
  // sentence-2 employer-repeat fix was told its replacement must
  // contain title+years+result number, which broke the word budget.
  const faults = (version.issues || []).map((issue) => {
    if (issue === 'no-result-lead')
      return `FAULT no-result-lead at sentence ${fixIndex + 1} span "${targetSentence}": it carries no result number. EXPECTED FIX: rewrite only this sentence to open with title "${title}", exactly "${years} years", and the exact result number "${result?.numbers?.[0] || ''}" copied verbatim from the result bullet below; no other number.`
    if (issue === 'years-missing')
      return `FAULT years-missing at sentence ${fixIndex + 1} span "${targetSentence}": no code years claim. EXPECTED FIX: insert exactly "${years} years" into only this sentence; change nothing else, add no other number.`
    if (issue.startsWith('employer-repeat:')) {
      const emp = issue.split(':')[1].split(',')[0]
      return `FAULT employer-repeat at sentence ${fixIndex + 1}: employer "${emp}" is already named in the unchanged sentences and repeats in span "${targetSentence}". EXPECTED FIX: remove only the repeated "${emp}" mention (and its at/for/with phrase) from this sentence; keep every number/tool.`
    }
    if (issue.startsWith('unbacked-acronym:')) {
      const ac = issue.split(':')[1].split(',')[0]
      return `FAULT unbacked-acronym at sentence ${fixIndex + 1}: acronym "${ac}" in span "${targetSentence}" appears in no bullet. EXPECTED FIX: remove only "${ac}" (or spell it out using only bullet words) in this sentence; keep the clause grammatical and every number.`
    }
    if (issue.startsWith('label-leak:')) {
      const frag = issue.slice('label-leak:'.length)
      return `FAULT label-leak at sentence ${fixIndex + 1}: exact label fragment "${frag}" inside span "${targetSentence}". EXPECTED FIX: delete only "${frag}" and join the sentence naturally; keep every real number/tool.`
    }
    if (/^too-short-/.test(issue)) {
      const total = sentences.join(' ').split(/\s+/).filter(Boolean).length
      return `FAULT ${issue} at sentence ${fixIndex + 1} span "${targetSentence}": whole summary is ${total} words (floor 40). EXPECTED FIX: lengthen ONLY this sentence to ${minFixWords}-${maxFixWords} words with facts from the result bullet below; invent no number/tool.`
    }
    return `FAULT ${issue} at sentence ${fixIndex + 1} span "${targetSentence}". EXPECTED FIX: change only this sentence so "${issue}" no longer holds; keep every number/tool.`
  })
  const leadRule = (fixIndex === 0
    || (version.issues || []).some((i) => i === 'no-result-lead' || i === 'years-missing'))
    ? ` The replacement first sentence must contain title "${title}", exactly "${years} years" and the exact result number "${result?.numbers?.[0] || '(none)'}" copied verbatim, and no other number.`
    : ' Do NOT add title, years or a result number to this sentence — sentence 1 already carries them.'
  return { first, rest, result, fixIndex, targetSentence, faults, messages: [
    { role: 'system', content: `You are the summary critic. Fix ONLY the exact fault(s) listed below, in exactly one sentence (sentence ${fixIndex + 1}). Return ONLY JSON {"fixedSentenceIndex":${fixIndex},"fixedSentence":"<one sentence>"} — exactly 1 sentence replacing sentence ${fixIndex + 1} only. Your sentence must be ${minFixWords}-${maxFixWords} words (code counted: unchanged sentences are ${restWords} words, total must stay 40-75).${leadRule} No markdown, no bracket citation, no unbacked acronym${employersInUnchanged.length ? `; do NOT name ${employersInUnchanged.join(' or ')} — the unchanged sentences already do` : ''}. Touch nothing else: every other sentence stays exactly as it is, code replaces only sentence ${fixIndex + 1} and re-checks the whole summary. If you cannot do it without inventing a fact, return {"unsure":true}. ${PRECISION.critic}` },
    { role: 'user', content: `${faults.join('\n')}\nTitle: ${title}\nCode years: ${years}\nExact sentence ${fixIndex + 1} (replace only this): "${targetSentence}"\nExact result bullet (only source for the result): "${result?.bullet || ''}"\nExact result number to copy verbatim: ${result?.numbers?.[0] || '(none)'}\nAll other sentences (unchanged, do not repeat them): "${unchanged}"` },
  ] }
}

// Apply the critic answer: only sentence 1 changes, the rest byte-identical,
// then a full gate recheck. If anything is off, reject — fallback code summary.
export function applySummaryCriticFix(version, parsed, resume, opts = {}) {
  const reject = (reason) => ({ accepted: false, reason })
  if (!parsed || typeof parsed !== 'object' || parsed.unsure)
    return reject('critic-unsure-or-unparseable')
  const fixed = stripSummaryArtifacts(String(parsed.fixedSentence || parsed.fixedFirstSentence || ''))
  if (!fixed) return reject('critic-empty-fixed-sentence')
  if (splitSentences(fixed).length !== 1) return reject('critic-not-one-sentence')
  const sentences = splitSentences(stripSummaryArtifacts(version.summary || ''))
  if (!sentences.length) return reject('version-empty')
  const expectedIndex = summaryFixSentenceIndex(version, resume)
  const fixIndex = parsed.fixedSentenceIndex ?? 0
  if (fixIndex !== expectedIndex) return reject(`critic-wrong-sentence-index:${fixIndex}!=${expectedIndex}`)
  if (fixIndex === 0 && !hasResultLead(fixed)) return reject('critic-still-no-result-lead')
  if (findSummaryLabelLeaks(fixed).length) return reject('critic-still-label-leak')
  const candidate = sentences.map((x, i) => i === fixIndex ? fixed : x).join(' ')
  const scored = scoreSummaryVersion(candidate, resume, opts)
  if (!scored.valid) return reject(`gate-recheck-fail:${scored.issues.join(';')}`)
  return { accepted: true, reason: 'critic-sentence-accepted',
    version: { ...version, ...scored,
      repairs: [...(version.repairs || []), 'summary-critic-sentence'] } }
}

// ---- summary critic rewrite loop (strict, 28 Dec night) -----------
// Summary critic pakde to flag laga ke done nahi: the exact faults
// go back to the LLM as a specific reprompt, the rewrite is
// code-validated, and a still-invalid rewrite goes round again with
// ITS exact faults (bounded). Deterministic repair / code summary
// runs only after this loop fails validation — never before it.
export const SUMMARY_CRITIC_LOOP_MAX_ROUNDS = 2

export function summaryCriticFaults(resume, version,
  { years = null, voice = null, extraFaults = [] } = {}) {
  const scored = version?.issues ? version
    : scoreSummaryVersion(version?.summary || version || '', resume,
      { claimableYears: years, voice })
  const cov = scored.coverage || {}
  const faults = []
  const push = (fault) => {
    if (fault && !faults.includes(fault)) faults.push(fault)
  }
  for (const issue of scored.issues || []) {
    if (issue.startsWith('summary-coverage-')) {
      const slot = issue.slice('summary-coverage-'.length)
      const failed = (cov.failedSlots || []).find((f) => f.slot === slot)
      push(failed
        ? `FAULT ${issue}: ${failed.detail} EXPECTED FIX: ${failed.fix}`
        : `FAULT ${issue} in span "${scored.summary}". EXPECTED FIX: rewrite so the ${slot} slot passes; keep every verified fact.`)
    } else if (issue.startsWith('invented-number:')) {
      push(`FAULT ${issue}: number(s) ${issue.slice('invented-number:'.length)} appear in no bullet. EXPECTED FIX: remove exactly those number(s); use only an allowed bullet number copied verbatim, invent no replacement number.`)
    } else if (issue.startsWith('suggested-metric-in-summary:')) {
      push(`FAULT ${issue}: suggested metric(s) ${issue.slice('suggested-metric-in-summary:'.length)} must never enter the summary. EXPECTED FIX: remove exactly those metric(s); carry an actual original-bullet result instead.`)
    } else if (issue.startsWith('unbacked-acronym:')) {
      push(`FAULT ${issue}: acronym(s) ${issue.slice('unbacked-acronym:'.length)} appear in no shipped bullet. EXPECTED FIX: remove exactly those acronym(s) or spell the work out with bullet words only; keep the clause grammatical.`)
    } else if (issue.startsWith('employer-repeat:')) {
      push(`FAULT ${issue}: employer named more than once. EXPECTED FIX: keep one mention only; remove the repeated employer phrase and keep every number/tool.`)
    } else if (issue.startsWith('label-leak:')) {
      push(`FAULT ${issue}: exact label fragment "${issue.slice('label-leak:'.length)}" leaked into prose. EXPECTED FIX: delete only that fragment and join the sentence naturally.`)
    } else if (issue === 'first-person-in-no-i-summary') {
      push('FAULT first-person-in-no-i-summary: summary voice is no-I. EXPECTED FIX: zero "I", "my" or "me" in the rewrite; keep the same facts in third person.')
    } else if (issue === 'no-result-lead') {
      const result = pickSummaryResultBullet(resume)
      push(`FAULT no-result-lead: sentence 1 carries no result number. EXPECTED FIX: sentence 1 must contain the exact result number "${result?.numbers?.[0] || ''}" copied verbatim from this bullet: "${result?.bullet || ''}"; no other new number.`)
    } else if (issue === 'years-missing') {
      push(`FAULT years-missing: no code years claim. EXPECTED FIX: state exactly "${years ?? scored.years} years" in sentence 1; change no other number.`)
    } else if (/^too-(short|long)-\d+w$/.test(issue)) {
      push(`FAULT ${issue}: whole summary is ${scored.words} words. EXPECTED FIX: rewrite to 55-65 words (hard range 40-75) without dropping a must-cover fact or inventing one.`)
    } else if (issue === 'intern-label-not-in-input') {
      push('FAULT intern-label-not-in-input: no bullet says intern/internship. EXPECTED FIX: remove that label; never add an intern claim.')
    } else {
      push(`FAULT ${issue} in span "${scored.summary}". EXPECTED FIX: rewrite only as needed so "${issue}" no longer holds; keep every verified number/tool/fact.`)
    }
  }
  for (const extra of extraFaults || []) {
    if (typeof extra === 'string') push(extra)
    else if (extra && typeof extra === 'object')
      push(`FAULT ${extra.rule || extra.type || 'summary_gate'}: ${extra.detail || ''} EXPECTED FIX: ${extra.fix || extra.expectedFix || 'rewrite the summary so this gate fault no longer holds; keep every verified fact.'}`)
  }
  return faults
}

function summaryLoopContext(resume, scored, { years = null, domainLabel = '' } = {}) {
  const title = (resume.headline || resume.roles?.[0]?.title || 'Professional')
    .split('|')[0].trim()
  const allBullets = [...(resume.roles || []), ...(resume.projects || [])]
    .flatMap((r) => (r.bullets || []).map((b) => ({
      text: `- (${r.company || r.title || 'Role'}${r.dates ? `, ${r.dates}` : ''}) ${b}`,
      result: hasResultLead(b) })))
  const picked = [...allBullets.filter((b) => b.result),
    ...allBullets.filter((b) => !b.result)].slice(0, 14)
  const suggestedOnlyValues = new Set((resume.addedMetricMeta || [])
    .flatMap((m) => extractNumberValues(String(m.metric || '')).map((n) => n.value))
    .filter((v) => !extractNumberValues((resume.originalBullets || []).join(' '))
      .some((n) => n.value === v)))
  const allowedNumbers = [...new Set(extractNumberValues(
    allBullets.map((b) => b.text).join(' '))
    .filter((n) => !suggestedOnlyValues.has(n.value))
    .map((n) => n.raw.replace(/[.,;]+$/, '')))]
  return { title, years: years ?? scored?.years ?? null,
    domain: domainLabel || (resume.domainKeywords || []).join(', ')
      || 'as in bullets',
    bullets: picked.map((b) => b.text), allowedNumbers,
    mustCoverSkills: scored?.coverage?.mustCoverSkills || [],
    missingMustCoverSkills: scored?.coverage?.missingMustCoverSkills || [],
    topMetrics: scored?.coverage?.topMetrics || [] }
}

export function buildSummaryCriticRewriteMessages(resume, version,
  { years = null, voice = null, domainLabel = '', round = 1,
    maxRounds = SUMMARY_CRITIC_LOOP_MAX_ROUNDS, extraFaults = [],
    previousFailure = '' } = {}) {
  const scored = version?.issues ? version
    : scoreSummaryVersion(version?.summary || version || '', resume,
      { claimableYears: years, voice })
  const faults = summaryCriticFaults(resume, scored,
    { years, voice, extraFaults })
  const ctx = summaryLoopContext(resume, scored, { years, domainLabel })
  const firstPerson = (voice || resume.summaryVoice) === 'first-person'
  const yearsRule = ctx.years >= 1
    ? `exactly "${ctx.years} years" (code-computed, never change it)`
    : 'no years-of-experience claim (code years <1; never invent tenure)'
  return { faults, context: ctx, messages: [
    { role: 'system', content: `You are the summary critic rewrite loop, round ${round} of ${maxRounds}. The summary below FAILED code validation. Rewrite the WHOLE summary fixing EVERY exact fault listed; a flag alone is not done. Return ONLY JSON {"summary":"<rewritten summary>"} or {"unsure":true} if a fault cannot be fixed without inventing a fact. Hard rules code will re-check: 55-65 words (hard range 40-75, count words); sentence 1 opens with title "${ctx.title}", ${yearsRule}, and one exact actual result number from the bullets; whole-resume overview (role/domain, bullet-proven skills woven into work, top facts by name); must-cover skills ${ctx.mustCoverSkills.join(', ') || 'none declared'} all named; at most one name-list sentence, no sentence enumerating 10+ names, no tool-list opener; 3-4 natural prose sentences, each with a finite main verb, current work present tense, completed achievements in their own past-tense sentence; no gerund chain, adjective+gerund, who-clause subject splice, "the role produces" meta subject, subjectless imperative opener, label fragment, markdown or unbalanced parentheses; ${firstPerson ? 'keep first-person candidate voice' : 'zero first-person "I/my/me"'}; current employer at most once; no invented/suggested number, no unbacked acronym, no intern label, no dollar figure absent from a bullet. Use ONLY these allowed numbers copied verbatim plus code years: ${ctx.allowedNumbers.join(', ') || '(none — write no number except code years)'}. Preserve every verified fact that is not itself a fault; do not cut the USP (top facts, proven skills, actual metric) to pass. ${PRECISION.critic}` },
    { role: 'user', content: `Exact faults from code validation (fix every one):\n${faults.join('\n') || '- (no fault packet; rewrite to the hard rules)'}\n${previousFailure ? `Previous loop round failed because: ${previousFailure}\n` : ''}Current failed summary (${scored.words} words): "${scored.summary}"\nTitle: ${ctx.title}\nDomain: ${ctx.domain}\nCode years: ${ctx.years}\nMust-cover skills: ${ctx.mustCoverSkills.join(', ') || 'none declared'}\nMissing must-cover now: ${ctx.missingMustCoverSkills.join(', ') || 'none'}\nExact actual top metrics: ${ctx.topMetrics.join(', ') || 'none'}\nBullets (only source of facts/numbers):\n${ctx.bullets.join('\n')}` },
  ] }
}

export async function runSummaryCriticRewriteLoop(resume, version,
  { llmGenerate = null, years = null, voice = null, domainLabel = '',
    maxRounds = SUMMARY_CRITIC_LOOP_MAX_ROUNDS, extraFaults = [],
    validateCandidate = null, pipelineRetryBudget = null } = {}) {
  const rounds = []
  let current = version?.issues ? version
    : scoreSummaryVersion(version?.summary || version || '', resume,
      { claimableYears: years, voice })
  const initialIssues = [...(current.issues || [])]
  if (current.valid && !(extraFaults || []).length)
    return { accepted: true, version: current, rounds, criticCalls: 0,
      estCostPaise: 0, initialIssues, reason: 'already-code-valid',
      deterministicFallbackAllowed: false }
  let estCostPaise = 0
  let previousFailure = ''
  let previousFaultKey = ''
  // Sprint 5I: hard cap summary_repair at max 2 rounds (never runaway 6-call loops).
  const boundedRounds = Math.max(1,
    Math.min(2, Number(maxRounds) || SUMMARY_CRITIC_LOOP_MAX_ROUNDS))
  for (let round = 1; round <= boundedRounds; round++) {
    // Charge every summary_repair call to the shared pipelineRetryBudget when provided.
    if (pipelineRetryBudget && typeof pipelineRetryBudget.consume === 'function') {
      if (!pipelineRetryBudget.consume('summary_repair', `round_${round}`)) {
        return { accepted: false, version: current, rounds,
          criticCalls: rounds.length, estCostPaise, initialIssues,
          reason: 'pipeline_retry_budget_exhausted',
          deterministicFallbackAllowed: true }
      }
    }
    const { messages, faults } = buildSummaryCriticRewriteMessages(
      resume, current, { years, voice, domainLabel, round,
        maxRounds: boundedRounds,
        extraFaults,
        previousFailure })
    const currentFaultKey = [...(faults || [])].map((f) => String(f || '').trim().toLowerCase()).sort().join('|')
    if (round > 1 && previousFaultKey && currentFaultKey === previousFaultKey) {
      return { accepted: false, version: current, rounds,
        criticCalls: rounds.length, estCostPaise, initialIssues,
        reason: 'repeating_fault_halted',
        deterministicFallbackAllowed: true }
    }
    previousFaultKey = currentFaultKey
    const est = estimateLaneCostPaise(messages, 1200)
    estCostPaise = +(estCostPaise + est.estPaise).toFixed(2)
    let parsed = null
    let callError = ''
    try {
      const out = await gen(llmGenerate)({ model: QUALITY_MODEL,
        purpose: 'summary_critic_rewrite', messages, temperature: 0.1,
        maxTokens: 1200, responseFormat: 'json_object' })
      const rawText = String(out?.text || out?.content || '')
      parsed = parseJson(rawText)
      if (!parsed && rawText) {
        const cleaned = rawText
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim()
        const start = cleaned.indexOf('{')
        const end = cleaned.lastIndexOf('}')
        if (start >= 0 && end > start) {
          parsed = parseJson(cleaned.slice(start, end + 1))
        }
      }
    } catch (err) {
      callError = String(err?.message || err || 'llm_call_failed')
    }
    const candidateText = stripSummaryArtifacts(String(
      parsed?.summary || parsed?.fixedSummary || parsed?.versionA
      || parsed?.text || ''))
    if (callError || !parsed || parsed.unsure || !candidateText) {
      const reason = callError ? `llm-call-failed:${callError}`
        : parsed?.unsure ? 'critic-unsure' : 'critic-unparseable-or-empty'
      rounds.push({ round, faults, issuesBefore: [...(current.issues || [])],
        candidateWords: 0, issuesAfter: [...(current.issues || [])],
        accepted: false, reason })
      previousFailure = reason
      // A provider failure is not retried inside the loop; the
      // deterministic fallback decision belongs to the caller.
      if (callError) break
      continue
    }
    const scored = scoreSummaryVersion(candidateText, resume,
      { claimableYears: years, voice })
    const unchanged = scored.summary === current.summary
    // Caller-side shipped-text validation (unbacked acronym,
    // repeat sentence, composite employer, across cap, number
    // audit) is part of loop acceptance, not a later silent
    // deterministic fix: its faults go into the next reprompt.
    let candidateFaults = []
    if (typeof validateCandidate === 'function') {
      try {
        candidateFaults = validateCandidate(scored.summary, scored) || []
      } catch (err) {
        candidateFaults = [`FAULT shipped_validation_error: ${err?.message || err} EXPECTED FIX: rewrite the summary cleanly from bullet facts.`]
      }
    }
    const accepted = scored.valid && !unchanged && !candidateFaults.length
    rounds.push({ round, faults, issuesBefore: [...(current.issues || [])],
      candidateWords: scored.words, issuesAfter: [...scored.issues],
      candidateFaults, accepted,
      reason: accepted ? 'code-validation-passed'
        : unchanged ? 'rewrite-unchanged'
          : `code-validation-failed:${[...scored.issues, ...candidateFaults].join(';')}` })
    if (accepted)
      return { accepted: true,
        version: { ...version, ...scored,
          repairs: [...(version?.repairs || []),
            `summary-critic-rewrite-loop:round-${round}`] },
        rounds, criticCalls: rounds.length, estCostPaise,
        initialIssues, reason: `loop-accepted-round-${round}`,
        deterministicFallbackAllowed: false }
    current = { ...version, ...scored }
    previousFailure = unchanged
      ? 'rewrite was unchanged; change the faulty wording'
      : `rewrite still failed: ${[...scored.issues, ...candidateFaults].join('; ')}`
    // Next round's exact faults include caller-side faults.
    if (candidateFaults.length) extraFaults = candidateFaults
  }
  return { accepted: false, version: current, rounds,
    criticCalls: rounds.length, estCostPaise, initialIssues,
    reason: 'loop-failed-validation',
    deterministicFallbackAllowed: true }
}

export async function runSummaryCriticFix(resume, versions,
  { llmGenerate = null, years = null, voice = null, domainLabel = '',
    maxRounds = SUMMARY_CRITIC_LOOP_MAX_ROUNDS } = {}) {
  const meta = { attempted: false, method: 'none', accepted: false,
    reason: 'valid-version-exists', criticCalls: 0, estCostPaise: 0,
    loop: null, deterministicFallback: { attempted: false,
      accepted: false, reason: 'valid-version-exists' } }
  if ((versions || []).some((v) => v.valid))
    return { versions, criticFix: meta }
  const invalid = (versions || []).filter((v) => v && !v.valid)
  if (!invalid.length)
    return { versions, criticFix: { ...meta, attempted: true,
      reason: 'no-summary-version-to-rewrite',
      deterministicFallback: { attempted: false, accepted: false,
        reason: 'pick-summary-code-fallback-after-empty-loop' } } }
  // Best invalid candidate first: fewest faults, least garble,
  // highest coverage, then naturalness / word fit.
  const target = [...invalid].sort((a, b) =>
    (a.issues?.length || 99) - (b.issues?.length || 99)
    || (a.coverage?.garbleIssues?.length || 0)
      - (b.coverage?.garbleIssues?.length || 0)
    || (b.coveragePct || 0) - (a.coveragePct || 0)
    || (b.naturalness || 0) - (a.naturalness || 0)
    || Math.abs((a.words || 0) - 60) - Math.abs((b.words || 0) - 60))[0]
  const loop = await runSummaryCriticRewriteLoop(resume, target,
    { llmGenerate, years, voice, domainLabel, maxRounds })
  const loopEvidence = { attempted: true, accepted: loop.accepted,
    reason: loop.reason, targetKey: target.key || null,
    initialIssues: loop.initialIssues, rounds: loop.rounds,
    criticCalls: loop.criticCalls, estCostPaise: loop.estCostPaise }
  if (loop.accepted) {
    const out = versions.map((v) => v.key === target.key
      ? loop.version : v)
    return { versions: out, criticFix: { ...meta, attempted: true,
      method: 'summary-critic-rewrite-loop', accepted: true,
      reason: loop.reason, criticCalls: loop.criticCalls,
      estCostPaise: loop.estCostPaise, loop: loopEvidence,
      deterministicFallback: { attempted: false, accepted: false,
        reason: 'loop-accepted-no-deterministic-fallback' } } }
  }
  // Deterministic fallback ONLY now, after the loop failed
  // validation: certain repairs on every version, then the
  // code-result / small-fault repairs, all re-scored. If none
  // validates, pickSummary's code summary is the last fallback.
  const deterministic = (versions || []).map((v) => {
    const repaired = repairSummaryVersion(v.summary, resume,
      { claimableYears: years, voice })
    let best = { ...v, ...repaired,
      repairs: [...(v.repairs || []), ...(repaired.repairs || [])] }
    if (!best.valid) {
      const code = codeResultLeadRepair(best.summary, resume,
        { claimableYears: years, voice })
        || codeSmallSummaryRepair(best, resume,
          { claimableYears: years, voice })
      if (code) best = { ...best, ...code,
        repairs: [...(best.repairs || []), ...(code.repairs || [])] }
    }
    return best
  })
  const deterministicAccepted = deterministic.some((v) => v.valid)
  return { versions: deterministic, criticFix: { ...meta,
    attempted: true,
    method: deterministicAccepted
      ? 'deterministic-fallback-after-loop' : 'loop-failed-code-summary-next',
    accepted: deterministicAccepted,
    reason: deterministicAccepted
      ? 'loop-failed-validation-deterministic-repair-accepted'
      : 'loop-and-deterministic-repair-failed-validation',
    criticCalls: loop.criticCalls, estCostPaise: loop.estCostPaise,
    loop: loopEvidence,
    deterministicFallback: { attempted: true,
      accepted: deterministicAccepted,
      reason: deterministicAccepted
        ? 'deterministic-repair-valid-after-loop-failure'
        : 'deterministic-repair-invalid-code-summary-fallback-next',
      repairs: deterministic.flatMap((v) => v.repairs || []) } } }
}

// Summary naturalness rubric (%): 8 binary criteria, code-scored.
// valid rules (words/years/lead/acronym via summaryNeedsRebuild),
// employer <=1, no invented number, no template words, sentence-length
// variance >0, 3-5 sentences. 100% = all 8.
export function summaryNaturalnessPct(version) {
  if (!version || typeof version !== 'object') return 0
  const s = typeof version.summary === 'string' ? version.summary : ''
  const sentences = s.split(/(?<=[.!?])\s+/).filter(Boolean)
  const checks = [
    version.valid === true,
    !(Array.isArray(version.issues) ? version.issues : []).some((i) => typeof i === 'string' && i.startsWith('employer-repeat')),
    !(Array.isArray(version.issues) ? version.issues : []).some((i) => typeof i === 'string' && i.startsWith('invented-number')),
    !/\b(results-driven|passionate|proven track record|dynamic|synergy|leveraging|utilizing)\b/i.test(s),
    (version.naturalness ?? 0) > 0,
    sentences.length >= 3 && sentences.length <= 5,
    !/\*\*/.test(s),
    !/\b(intern|internship)\b/i.test(s) || !(Array.isArray(version.issues) ? version.issues : []).includes('intern-label-not-in-input'),
  ]
  return Math.round(checks.filter(Boolean).length / checks.length * 100)
}

export function buildSummaryBestOf2Messages(resume, { domainLabel = '' } = {}) {
  const years = computeDomainYears(resume.roles || [], []).claimableDomainYears
  const title = (resume.headline || resume.roles?.[0]?.title || 'Professional').split('|')[0].trim()
  // No numeric bullet keys here: live GPT-OSS copied [0_7] citations
  // into summaries, which read as invented numbers (26 Dec).
  // Result-bearing bullets first (live 26 Dec Sanjana: the first 14
  // bullets had only 95% accuracy, the 20%/15% improvement bullets
  // were cut, and the model gave error JSON "missing numeric result
  // leads"). Keep current-role bullets too; the cap is still 14.
  const allBullets = (resume.roles || []).flatMap((r, ri) =>
    (r.bullets || []).map((b) => ({ ri, text: `- (${r.company}, ${r.dates}) ${b}`,
      result: hasResultLead(b) })))
  const picked = [...allBullets.filter((b) => b.result),
    ...allBullets.filter((b) => !b.result && b.ri === 0),
    ...allBullets.filter((b) => !b.result && b.ri !== 0)].slice(0, 14)
  const topBullets = picked.map((b) => b.text)
  const suggestedOnlyValues = new Set((resume.addedMetricMeta || [])
    .flatMap((m) => extractNumberValues(String(m.metric || '')).map((n) => n.value))
    .filter((v) => !extractNumberValues((resume.originalBullets || []).join(' '))
      .some((n) => n.value === v)))
  const allowedNumbers = [...new Set(extractNumberValues(
    allBullets.map((b) => b.text).join(' '))
    .filter((n) => !suggestedOnlyValues.has(n.value))
    .map((n) => n.raw.replace(/[.,;]+$/, '')))]
  const fresher = years < 1
  const wordRule = fresher ? '40-55 words (hard range 30-75)' : '55-65 words (hard range 40-75; count words, stay inside 55-65)' // cap/aim synced 28 Dec verify5
  const yearsRule = fresher
    ? 'no years-of-experience claim (code years <1; never invent tenure, never add an intern label that is not in a bullet)'
    : `exactly "${years} years" (code-computed, never change it)`
  return { years, fresher, messages: [
    { role: 'system', content: `You write resume summaries that read like the candidate wrote them. Return ONLY JSON {"versionA":"...","versionB":"..."}: exactly 2 different versions, each ${wordRule}, each opening with the target title and ${yearsRule}, each with exactly 1 result lead taken from a bullet below (copy its number exactly, invent no number, never a suggested metric), at least 2 bullet-proven skills named with the work they did (wall-only skills never), role/domain clear so the summary alone gives the whole-resume overview, never opening with a tool list, current employer named at most 1 time, no keyword dump, no markdown, no unbacked acronym (every acronym must appear in a bullet below), no intern label, no dollar figure that is not in a bullet. FIRST sentence of BOTH versions must contain the result number (code checks sentence 1 only); version B puts domain/scope in that same first sentence before the result, never in a later sentence. Use ONLY these allowed numbers copied verbatim plus the code years: ${allowedNumbers.join(', ') || '(none — write no number except code years)'}. Write no other number (no team size, date, count, percent, bullet reference or bracket citation). Never write a bracketed reference like [0_1] or a label fragment like "achieved Healthcare 3:" — no label, heading or bullet reference before a colon anywhere in either version. ${PRECISION.writer}` },
    { role: 'user', content: `Title: ${title}\nDomain: ${domainLabel || (resume.domainKeywords || []).join(', ') || 'as in bullets'}\nCode years: ${years}\nBullets (only source of facts/numbers):\n${topBullets.join('\n')}` },
  ] }
}

// Salvage complete version strings from truncated JSON: a finished
// versionA must not be discarded because versionB ran out of tokens.
export function parseSummaryVersions(rawText) {
  const parsed = parseJson(rawText)
  if (parsed && (parsed.versionA || parsed.versionB))
    return { versionA: parsed.versionA || '', versionB: parsed.versionB || '', salvaged: false }
  const out = { versionA: '', versionB: '', salvaged: true }
  for (const k of ['versionA', 'versionB']) {
    const m = String(rawText || '').match(new RegExp(`"${k}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"`))
    if (m) { try { out[k] = JSON.parse(`"${m[1]}"`) } catch { out[k] = m[1] } }
  }
  return out
}

export async function runSummaryBestOf2(resume, { llmGenerate = null, domainLabel = '' } = {}) {
  const { years, messages } = buildSummaryBestOf2Messages(resume, { domainLabel })
  // 2200: GPT-OSS reasoning tokens count against maxTokens; live
  // 26 Dec 900 truncated 3/4 summaries (empty/truncated JSON) while
  // the summary text itself is ~160 tokens. Cost is per actual token.
  const est = estimateLaneCostPaise(messages, 2200)
  const out = await gen(llmGenerate)({ model: QUALITY_MODEL,
    purpose: 'summary_best_of_2', messages, temperature: 0.4,
    maxTokens: 2200, responseFormat: 'json_object' })
  const rawText = out?.text || out?.content || ''
  const parsed = parseSummaryVersions(rawText)
  const scoredVersions = ['versionA', 'versionB'].map((k) => {
    const rawVersion = typeof parsed[k] === 'string' ? parsed[k] : ''
    const scored = scoreSummaryVersion(rawVersion, resume,
      { claimableYears: years, voice: resume.summaryVoice || null })
    return { key: k, rawVersion, preRepairIssues: scored.issues,
      preRepairWords: scored.words, ...scored, repairs: [] }
  })
  // Strict order: critic fault -> specific reprompt rewrite loop
  // with code validation each round -> deterministic repair only
  // after loop failure -> code summary only after that (pickSummary).
  const { versions, criticFix } = await runSummaryCriticFix(resume,
    scoredVersions, { llmGenerate, years,
      voice: resume.summaryVoice || null, domainLabel })
  return { versions, years, rawText, salvaged: parsed.salvaged, criticFix,
    parseOk: Boolean(parsed.versionA || parsed.versionB),
    estCostPaise: +(est.estPaise + (criticFix.estCostPaise || 0)).toFixed(2),
    est, expectedOutputTokens: 240, maxOutputTokens: 2200 }
}

// Code+critic pick: critic may only choose among code-valid versions;
// code-valid + higher naturalness wins ties/no-critic; none valid ->
// code summary (rules intact by construction).
export function pickSummary(resume, versions, criticPick = null,
  { domainLabel = '', originalSummary = '' } = {}) {
  const valid = (versions || []).filter((v) => v.valid)
  if (!valid.length) {
    const years = computeDomainYears(resume.roles || [], []).claimableDomainYears
    return { summary: buildCodeSummary(resume, { claimableYears: years, domainLabel,
        originalSummary: originalSummary || resume.originalSummary || '' }),
      chosen: 'code-summary', reason: 'writer versions and critic rewrite loop failed code validation; deterministic code-summary fallback' }
  }
  const criticChoice = valid.find((v) => v.key === criticPick)
  if (criticChoice) return { summary: criticChoice.summary, chosen: criticChoice.key,
    reason: 'reader critic pick among code-valid versions' }
  const best = [...valid].sort((a, b) => b.naturalness - a.naturalness)[0]
  return { summary: best.summary, chosen: best.key,
    reason: valid.length === 1 ? 'only code-valid version' : 'code naturalness pick (critic pick invalid/absent)' }
}

// ---- (b) reader critic ----------------------------------------------
export function buildReaderCriticMessages(resume, { summaryVersions = [] } = {}) {
  const bullets = (resume.roles || []).flatMap((r, ri) =>
    (r.bullets || []).map((b, bi) => `[${ri}_${bi}] (${r.company}, ${r.dates}) ${b}`))
  const projects = (resume.projects || []).flatMap((p, pi) =>
    (p.bullets || []).map((b, bi) => `[p${pi}_${bi}] (${p.title}) ${b}`))
  const wall = (resume.skillsLines || []).map((l) => `${l.category}: ${(l.names || []).join(', ')}`)
  const summaryBlock = summaryVersions.length
    ? summaryVersions.map((v) => `${v.key} (${v.valid ? 'code-valid' : `code-invalid: ${v.issues.join('; ')}`}): ${v.summary}`).join('\n')
    : `versionA (current): ${resume.summary || ''}`
  return [
    { role: 'system', content: `You are a hiring-manager reader. Score ONLY writing quality/naturalness of this resume as a human reader: does it read candidate-written, specific, varied, scannable? Do NOT score ATS keywords, do NOT ask to cut the skills wall, remove suggested metrics, shorten to one page, or add intern/dollar claims. Return ONLY JSON {"score":<0-10 in 0.5 steps>,"summaryPick":"versionA"|"versionB"|null,"summaryPickReason":"<at most 20 words>","weakBullets":[{"key":"<exact role_bullet key>","problem":"<exact words that are weak, at most 12>","fix":"Replace \"<exact words from that bullet>\" with \"<exact replacement words>\"; touch nothing else"}],"deductions":["<1 reason per point deducted from 10>"]}. At most 5 weakBullets, weakest first. Every finding MUST have the exact bullet key, the exact weak words copied from that bullet as problem, and a fix in the exact form Replace \"...\" with \"...\" — a generic comment without exact key/problem/replacement is invalid and will be discarded by code. summaryPick must name a code-valid version; if only one is code-valid pick that one. ${PRECISION.critic}` },
    { role: 'user', content: `Headline: ${resume.headline || ''}\nSummary versions:\n${summaryBlock}\nBullets:\n${[...bullets, ...projects].join('\n')}\nSkills wall (never trim):\n${wall.join('\n')}` },
  ]
}

export function validateReaderCritic(parsed, resume, { summaryVersions = [] } = {}) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false, reason: 'reader-unparseable' }
  const score = n63(parsed.score)
  if (!Number.isFinite(score) || score < 0 || score > 10 || (score * 2) % 1 !== 0)
    return { ok: false, reason: `reader-score-invalid:${parsed.score}` }
  const validKeys = new Set()
  ;(Array.isArray(resume?.roles) ? resume.roles : []).forEach((r, ri) => (r.bullets || []).forEach((_, bi) => validKeys.add(`${ri}_${bi}`)))
  ;(Array.isArray(resume?.projects) ? resume.projects : []).forEach((p, pi) => (p.bullets || []).forEach((_, bi) => validKeys.add(`p${pi}_${bi}`)))
  const USP_CUT = /\b(remove|cut|trim|delete|drop|shorten)\b[^.]{0,60}\b(skills? wall|skills? section|suggested metrics?|metrics?|one page|1 page|jd keywords?)\b|\b(add|label|call)\b[^.]{0,40}\b(intern|internship)\b|\b(add|invent)\b[^.]{0,40}\$\s?\d/i
  const rawWeak = Array.isArray(parsed.weakBullets) ? parsed.weakBullets : []
  const vetoReasons = rawWeak.filter((w) => USP_CUT.test(s63(w?.fix)))
    .map((w) => `usp-cut-fix:${s63(w?.key)}`)
  const bulletByKey = {}
  ;(Array.isArray(resume?.roles) ? resume.roles : []).forEach((r, ri) => (Array.isArray(r?.bullets) ? r.bullets : []).forEach((b, bi) => { bulletByKey[`${ri}_${bi}`] = b }))
  ;(resume.projects || []).forEach((pr, pi) => (Array.isArray(pr?.bullets) ? pr.bullets : []).forEach((b, bi) => { bulletByKey[`p${pi}_${bi}`] = b }))
  const exactFinding = (w) => {
    const bullet = bulletByKey[s63(w?.key)] || ''
    const problem = s63(w?.problem).trim()
    const m = s63(w?.fix).match(/Replace\s+"([^"]+)"\s+with\s+"([^"]+)"/i)
    return Boolean(bullet && problem.length >= 3 && bullet.includes(problem)
      && m && bullet.includes(m[1]) && m[2].trim() && m[1] !== m[2])
  }
  const genericRejected = rawWeak.filter((w) => validKeys.has(s63(w?.key))
    && !USP_CUT.test(s63(w?.fix)) && !exactFinding(w)).length
  const weak = rawWeak.slice(0, 5)
    .filter((w) => validKeys.has(s63(w?.key)) && exactFinding(w)
      && !USP_CUT.test(s63(w?.fix)))
    .map((w) => ({ key: s63(w.key), problem: s63(w.problem).slice(0, 160),
      fix: s63(w.fix).trim() }))
  const validSummaryKeys = (Array.isArray(summaryVersions) ? summaryVersions : []).filter((v) => v?.valid === true).map((v) => s63(v.key))
  const summaryPick = validSummaryKeys.includes(parsed.summaryPick) ? parsed.summaryPick : null
  return { ok: true, score, weakBullets: weak, summaryPick,
    summaryPickReason: s63(parsed.summaryPickReason).slice(0, 160),
    deductions: (Array.isArray(parsed.deductions) ? parsed.deductions : []).filter((d) => typeof d === 'string').slice(0, 10),
    flag: score < READER_STRONG_FLAG_THRESHOLD ? 'strong-admin-flag'
      : score < READER_FLAG_THRESHOLD ? 'admin-flag' : 'none',
    uspVeto: vetoReasons.length > 0, vetoReasons, genericRejected,
    threshold: READER_FLAG_THRESHOLD }
}

export async function runReaderCritic(resume, { llmGenerate = null, summaryVersions = [] } = {}) {
  const messages = buildReaderCriticMessages(resume, { summaryVersions })
  const est = estimateLaneCostPaise(messages, 650)
  const out = await gen(llmGenerate)({ model: QUALITY_MODEL,
    purpose: 'reader_critic', messages, temperature: 0.1,
    maxTokens: 650, responseFormat: 'json_object' })
  const v = validateReaderCritic(parseJson(out?.text || out?.content || ''), resume, { summaryVersions })
  return { ...v, estCostPaise: est.estPaise, est, expectedOutputTokens: 380, maxOutputTokens: 650 }
}

// Apply the reader critic exact fix (Aditya 18:25): if the critic gave an exact
// Replace "x" with "y", apply that small change; do not just
// flag it and leave it. Code guards: the exact words must be in the bullet,
// the number multiset must not change, and the length must not change much. The caller
// gate-rechecks and reverts if it worsens.
export function applyReaderWeakBulletFixes(resume, reader) {
  const out = JSON.parse(JSON.stringify(resume))
  const applied = [], rejected = []
  const vals = (t) => extractNumberValues(t).map((n) => n.value).sort().join(',')
  for (const w of reader?.weakBullets || []) {
    const m = String(w.fix || '').match(/Replace\s+"([^"]+)"\s+with\s+"([^"]+)"/i)
    if (!m) { rejected.push(`${w.key}:not-exact-replace`); continue }
    const pm = String(w.key).match(/^p(\d+)_(\d+)$/)
    const rm = String(w.key).match(/^(\d+)_(\d+)$/)
    const list = pm ? out.projects?.[+pm[1]]?.bullets
      : rm ? out.roles?.[+rm[1]]?.bullets : null
    const idx = pm ? +pm[2] : rm ? +rm[2] : -1
    const bullet = list?.[idx]
    if (!bullet || !bullet.includes(m[1])) { rejected.push(`${w.key}:exact-words-not-in-bullet`); continue }
    const candidate = bullet.replace(m[1], m[2])
    if (vals(candidate) !== vals(bullet)) { rejected.push(`${w.key}:number-change`); continue }
    if (Math.abs(wordCount(candidate) - wordCount(bullet)) > 6) { rejected.push(`${w.key}:length-change-too-big`); continue }
    list[idx] = candidate
    applied.push({ key: w.key, from: m[1], to: m[2] })
  }
  return { resume: out, applied, rejected }
}

// ---- (d) prep prose lane --------------------------------------------
export function codePrepCard(meta, resume) {
  const bullet = resume.roles?.[meta.roleIndex]?.bullets?.[meta.bulletIndex] || ''
  const company = resume.roles?.[meta.roleIndex]?.company || 'this employer'
  return { key: `${meta.roleIndex}_${meta.bulletIndex}`, metric: meta.metric,
    bullet, source: 'code-fallback',
    basis: `Suggested size for the work this bullet already claims at ${company}; it sizes scope, it is not a measured result.`,
    defence: `For "${meta.metric}" at ${company}, explain what you counted, over which period, and from which system or list.`,
    swap: `Swap "${meta.metric}" for your real ${company} count if it differs; keep it only if the real scope is at least this size.`,
    verify: `Verify "${meta.metric}" against the ${company} source system before sending; if you cannot verify it, remove the metric.`,
    question: `How did you arrive at "${meta.metric}" at ${company}?` }
}

export function buildPrepProseMessages(resume, metas) {
  const cards = metas.map((m) => ({
    key: `${m.roleIndex}_${m.bulletIndex}`, metric: m.metric,
    company: resume.roles?.[m.roleIndex]?.company || '',
    bullet: resume.roles?.[m.roleIndex]?.bullets?.[m.bulletIndex] || '',
    originalBullet: m.original || '',
  }))
  return [
    { role: 'system', content: `You write interview-prep cards for SUGGESTED metrics. Each metric sizes work the bullet already claims; it is not the candidate's measured result. Return ONLY JSON {"cards":[{"key":"<exact key>","basis":"15-30 words: what scope this number sizes, naming the exact metric","defence":"at most 25 words: how the candidate explains the count honestly","swap":"at most 20 words: swap in the real number instruction naming the exact metric","verify":"at most 20 words: where to verify the real count","question":"1 likely interview question about this exact metric"}]}. Exactly 1 card per input key, same keys, no extra cards. Every card must copy its exact metric string verbatim in basis, defence AND swap (code checks exact string in at least 2 fields). No two cards may share a sentence. Invent no baseline, tool, client, dollar figure or event not in the bullet. ${PRECISION.prep}` },
    { role: 'user', content: JSON.stringify({ cards }) },
  ]
}

const normSentence = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim()
export function validatePrepProse(parsed, resume, metas) {
  const byKey = new Map((Array.isArray(parsed?.cards) ? parsed.cards : [])
    .map((c) => [String(c?.key), c]))
  const seenSentences = new Set()
  const cards = metas.map((m) => {
    const fallback = codePrepCard(m, resume)
    const c = byKey.get(fallback.key)
    if (!c) return { ...fallback, invalidReason: 'llm-card-missing' }
    const fields = ['basis', 'defence', 'swap', 'verify', 'question']
    const card = { key: fallback.key, metric: m.metric, bullet: fallback.bullet, source: 'llm' }
    for (const f of fields) card[f] = stripMarkdown(String(c[f] || ''))
    const metricCore = (String(m.metric).match(/\d[\d,.]*\+?%?/) || [''])[0].toLowerCase()
    const metricNamed = fields.slice(0, 4).filter((f) =>
      card[f].toLowerCase().includes(String(m.metric).toLowerCase())
      || (metricCore && card[f].toLowerCase().replace(/,/g,'').includes(metricCore.replace(/,/g,'')))).length
    const inventedDollar = /\$\s?\d/.test(fields.map((f) => card[f]).join(' '))
      && !/\$\s?\d/.test(fallback.bullet)
    const repeated = fields.some((f) => {
      const n = normSentence(card[f])
      if (n.length > 25 && seenSentences.has(n)) return true
      if (n.length > 25) seenSentences.add(n)
      return false
    })
    const tooShort = fields.some((f) => card[f].split(/\s+/).filter(Boolean).length < 4)
    if (tooShort || metricNamed < 2 || inventedDollar || repeated)
      return { ...fallback, invalidReason: tooShort ? 'field-too-short'
        : metricNamed < 2 ? 'metric-not-named-traceability'
        : inventedDollar ? 'invented-dollar' : 'repeated-sentence-across-cards' }
    return card
  })
  const llmCards = cards.filter((c) => c.source === 'llm').length
  return { cards, llmCards, totalCards: cards.length,
    llmSharePct: cards.length ? Math.round(llmCards / cards.length * 100) : null }
}

// No code fallback on a prep card small fault (Aditya 18:25):
// invalid card -> a critic exact key/field/metric specific change,
// validatePrepProse gate recheck, and only on fail the code card fallback.
// An invented dollar = fact invention (a big fault) — no critic,
// straight to the code fallback.
export const PREP_SMALL_REASONS = ['llm-card-missing', 'field-too-short',
  'metric-not-named-traceability', 'repeated-sentence-across-cards']
export async function runPrepCriticFix(resume, metas, parsed, validated, { llmGenerate = null } = {}) {
  const meta = { attempted: false, criticCalls: 0, fixedCards: 0, estCostPaise: 0, reason: 'no-small-invalid-card' }
  const invalid = validated.cards.filter((c) => c.source === 'code-fallback'
    && PREP_SMALL_REASONS.includes(c.invalidReason))
  if (!invalid.length) return { ...validated, criticFix: meta }
  const byKey = new Map((Array.isArray(parsed?.cards) ? parsed.cards : []).map((c) => [String(c?.key), c]))
  const jobs = invalid.map((c) => {
    const m = metas.find((x) => `${x.roleIndex}_${x.bulletIndex}` === c.key)
    return { key: c.key, metric: c.metric, invalidReason: c.invalidReason,
      bullet: c.bullet, company: resume.roles?.[m?.roleIndex]?.company || '',
      currentCard: byKey.get(c.key) || null }
  })
  const messages = [
    { role: 'system', content: `You are the prep-card critic. Each card below failed one small code check (named per card). Make ONLY that small change per card. Return ONLY JSON {"cards":[{"key":"<exact key>","basis":"15-30 words naming the exact metric verbatim","defence":"at most 25 words naming the exact metric","swap":"at most 20 words naming the exact metric","verify":"at most 20 words","question":"1 likely interview question about this exact metric"}]}. Exactly 1 card per input key, same keys. Fix rules: metric-not-named-traceability = copy the exact metric string verbatim into basis, defence AND swap; field-too-short = lengthen only the short field(s) with bullet facts; repeated-sentence-across-cards = rewrite the repeated sentence in different words for this company/metric; llm-card-missing = write the card from the bullet. No two cards may share a sentence. Invent no baseline, tool, client, dollar figure or event not in the bullet. Touch nothing else. ${PRECISION.critic}` },
    { role: 'user', content: JSON.stringify({ jobs }) },
  ]
  const est = estimateLaneCostPaise(messages, 160 * jobs.length + 120)
  let criticParsed = null
  try {
    const out = await gen(llmGenerate)({ model: QUALITY_MODEL,
      purpose: 'prep_critic_fix', messages, temperature: 0.1,
      maxTokens: 160 * jobs.length + 120, responseFormat: 'json_object' })
    criticParsed = parseJson(out?.text || out?.content || '')
  } catch { criticParsed = null }
  if (!criticParsed?.cards)
    return { ...validated, criticFix: { ...meta, attempted: true, criticCalls: 1,
      estCostPaise: est.estPaise, reason: 'critic-unparseable-code-fallback' } }
  // Merge: critic cards only for invalid keys, the rest original.
  const merged = { cards: metas.map((m) => {
    const key = `${m.roleIndex}_${m.bulletIndex}`
    const fixed = criticParsed.cards.find((c) => String(c?.key) === key)
    return jobs.some((j) => j.key === key) && fixed ? fixed : byKey.get(key)
  }).filter(Boolean) }
  const revalidated = validatePrepProse(merged, resume, metas)
  const fixedCards = revalidated.cards.filter((c, i) =>
    c.source === 'llm' && validated.cards[i].source !== 'llm').length
  // Gate recheck: if an already valid card gets worse, reject everything.
  const regressed = revalidated.cards.some((c, i) =>
    validated.cards[i].source === 'llm' && c.source !== 'llm')
  if (regressed) return { ...validated, criticFix: { ...meta, attempted: true,
    criticCalls: 1, estCostPaise: est.estPaise, reason: 'gate-recheck-regression-code-fallback' } }
  return { ...revalidated, criticFix: { ...meta, attempted: true, criticCalls: 1,
    fixedCards, estCostPaise: est.estPaise,
    reason: fixedCards ? 'critic-card-accepted' : 'critic-still-invalid-code-fallback' } }
}

export function codeSkillPrepCard(skill) {
  const name = typeof skill === 'string' ? skill : skill.name || skill.skill || ''
  return { key: `skill:${name.toLowerCase()}`, metric: name, kind: 'suggested_skill',
    bullet: '', source: 'code-fallback',
    basis: `"${name}" is a JD-demanded skill added for recruiter search; it is wall-only until you can prove it.`,
    defence: `Be ready to explain where you used "${name}", on what work, and what came out of it.`,
    swap: `Keep "${name}" only if you have really used it; otherwise remove it before sending.`,
    verify: `Verify "${name}" against your real tool history; never claim a tool you have not used.`,
    question: `Where have you used "${name}" in real work?` }
}

export async function runPrepProseLane(resume, { llmGenerate = null } = {}) {
  const metas = resume.addedMetricMeta || []
  const skillCards = (resume.suggestedSkills || []).map(codeSkillPrepCard)
  if (!metas.length) return { cards: skillCards, llmCards: 0,
    totalCards: skillCards.length,
    llmSharePct: skillCards.length ? 0 : null, estCostPaise: 0,
    skipped: 'no suggested metrics — code prep only (skill cards code-built)' }
  const messages = buildPrepProseMessages(resume, metas)
  const est = estimateLaneCostPaise(messages, 160 * metas.length + 120)
  const out = await gen(llmGenerate)({ model: QUALITY_MODEL,
    purpose: 'prep_prose', messages, temperature: 0.3,
    maxTokens: 160 * metas.length + 120, responseFormat: 'json_object' })
  const parsedPrep = parseJson(out?.text || out?.content || '')
  const v0 = validatePrepProse(parsedPrep, resume, metas)
  const v = await runPrepCriticFix(resume, metas, parsedPrep, v0, { llmGenerate })
  const cards = [...v.cards, ...skillCards]
  return { ...v, cards, totalCards: cards.length,
    llmSharePct: cards.length ? Math.round(v.llmCards / cards.length * 100) : null,
    estCostPaise: +(est.estPaise + (v.criticFix?.estCostPaise || 0)).toFixed(2), est,
    expectedOutputTokens: 130 * metas.length + 40,
    maxOutputTokens: 160 * metas.length + 120 }
}

export function prepCardsToMarkdown(name, prep) {
  const lines = [`# ${name} — preparation document (quality lane)`, '',
    'SUGGESTED vs ACTUAL: every number is SUGGESTED — swap/verify it with the real number; do not keep what you cannot defend.', '']
  if (!prep.cards.length) lines.push('_No suggested metric — the resume is already metric-dense._')
  for (const c of prep.cards) lines.push(
    `## [${c.key}] SUGGESTED: ${c.metric} (${c.source})`,
    `- Bullet: ${c.bullet}`, `- Basis: ${c.basis}`, `- Defence: ${c.defence}`,
    `- Swap: ${c.swap}`, `- Verify: ${c.verify}`, `- Interview question: ${c.question}`, '')
  return lines.join('\n')
}

// ---- orchestrator: production caller for all four lanes -------------
import { runGateRepairLoop, deterministicRepairs } from './gateRepairLoop.js'
import { enforceAll } from './codeEnforcement.js'
import { auditExportedPdfText } from './checklistAudit.js'
import { shipGateDisposition } from './guardHardening.js'
import { resumeToExportedText } from '../../../utils/renderCandidateResumePdf.js'

export function structuredResumeFromWriter(canonical, writer, { name = '', domainKeywords = [] } = {}) {
  const byId = {}
  for (const b of writer.bullets || []) {
    const id = String(b.bulletId)
    let m = id.match(/^(exp|proj)_(\d+)_b(\d+)$/)
    if (m) byId[`${m[1]}_${+m[2] - 1}_${+m[3] - 1}`] = b
    m = id.match(/^(experience|projects)_(\d+)_b(\d+)$/)
    if (m) byId[`${m[1] === 'experience' ? 'exp' : 'proj'}_${+m[2]}_${+m[3]}`] = b
  }
  const meta = []
  const roles = (canonical.experiences || canonical.experience || []).map((e, i) => ({
    title: e.title || e.role || '', company: e.company || '',
    dates: e.dates || `${e.startDate || ''} - ${e.endDate || ''}`,
    bullets: (e.bullets || []).map((b, k) => {
      const w = byId[`exp_${i}_${k}`]
      if (w) for (const metric of w.addedMetrics || [])
        meta.push({ roleIndex: i, bulletIndex: k, metric, original: w.original })
      return w?.rewritten || (typeof b === 'string' ? b : b.text || '')
    }) }))
  const projects = (canonical.projects || []).map((p, i) => ({
    title: p.title || p.name || `Project ${i + 1}`,
    bullets: (p.bullets || []).map((b, k) => byId[`proj_${i}_${k}`]?.rewritten
      || (typeof b === 'string' ? b : b.text || '')) }))
  const linesFrom = (skills) => {
    const byCat = new Map()
    for (const s of skills || []) {
      const cat = (typeof s === 'object' && s.category) || 'Skills'
      const nm = typeof s === 'object' ? s.name : s
      if (!nm) continue
      if (!byCat.has(cat)) byCat.set(cat, [])
      byCat.get(cat).push(nm)
    }
    return [...byCat].map(([category, names]) => ({ category, names }))
  }
  const skillsLines = writer.categorizedSkills
    ? Object.entries(writer.categorizedSkills).map(([category, names]) => ({ category, names }))
    : linesFrom(canonical.skills)
  return { name: name || canonical.candidate?.name || canonical.name || '',
    headline: writer.headline || canonical.headline || '',
    summary: writer.rewrittenSummary
      || (typeof canonical.summary === 'string' ? canonical.summary : canonical.summary?.text || ''),
    originalSummary: typeof canonical.summary === 'string'
      ? canonical.summary : canonical.summary?.text || '',
    roles, projects, skillsLines,
    contact: canonical.candidate?.contact || canonical.contact || {},
    education: (canonical.education || []).map((e) => ({
      degree: e.degree || '', school: e.school || e.institution || '',
      dates: e.dates || e.year || '' })),
    certifications: canonical.certifications || [],
    addedMetricMeta: meta, addedCount: meta.length,
    addedCurrentCount: meta.filter((m) =>
      /present|current/i.test(roles[m.roleIndex]?.dates || '')).length,
    prepCards: meta.map((m) => ({ metric: m.metric,
      bulletId: `exp_${m.roleIndex}_b${m.bulletIndex}` })),
    domainKeywords, inputSkillsLines: linesFrom(canonical.skills),
    // The real original bullets (canonical) for the detail/depth gate,
    // not the writer's rewritten ones.
    originalBullets: [...(canonical.experiences || canonical.experience || []),
      ...(canonical.projects || [])]
      .flatMap((e) => (e.bullets || []).map((b) =>
        typeof b === 'string' ? b : b.text || '')).filter(Boolean) }
}

// Exact shipped-text adapter (27 Dec Point 2 live wire): final
// bullets[] are the source — an isNewAdded bullet also comes in,
// with no dependence on a canonical slot. Through the bulletId map, a gate/reader fix
// lands back on that same bullet.
export function structuredResumeFromFinalBullets({
  canonical = {}, bullets = [], categorizedSkills = {}, summary = '',
  headline = '', name = '', domainKeywords = [], originalSummary = '',
  summaryVoice = null,
} = {}) {
  const roles = [], projects = [], bulletIdByKey = {}, meta = []
  const originalByKey = {}
  const roleByKey = new Map(), projByKey = new Map()
  for (const b of bullets || []) {
    const text = String(b.rewritten || b.rewrittenText || '').trim()
    if (!text) continue
    const isProject = /project/i.test(String(b.section || ''))
    if (isProject) {
      const title = b.roleTitle || b.company || 'Project'
      if (!projByKey.has(title)) {
        const pr = { title, bullets: [] }; projByKey.set(title, pr); projects.push(pr)
      }
      const pr = projByKey.get(title)
      bulletIdByKey[`p${projects.indexOf(pr)}_${pr.bullets.length}`] = b.bulletId
      originalByKey[`p${projects.indexOf(pr)}_${pr.bullets.length}`] =
        typeof b.original === 'string' ? b.original : ''
      pr.bullets.push(text)
    } else {
      const key = `${b.roleTitle || ''}|${b.company || ''}|${b.dates || ''}`
      if (!roleByKey.has(key)) {
        const r = { title: b.roleTitle || '', company: b.company || '',
          dates: b.dates || '', bullets: [] }
        roleByKey.set(key, r); roles.push(r)
      }
      const r = roleByKey.get(key)
      const bi = r.bullets.length
      bulletIdByKey[`${roles.indexOf(r)}_${bi}`] = b.bulletId
      originalByKey[`${roles.indexOf(r)}_${bi}`] =
        typeof b.original === 'string' ? b.original : ''
      for (const metric of b.addedMetrics || [])
        meta.push({ roleIndex: roles.indexOf(r), bulletIndex: bi,
          metric, original: b.original || '' })
      r.bullets.push(text)
    }
  }
  const skillsLines = Object.entries(categorizedSkills || {})
    .map(([category, names]) => ({ category, names: [...(names || [])] }))
  return { name: name || canonical.candidate?.name || canonical.name || '',
    headline, summary, roles, projects, skillsLines,
    contact: canonical.candidate?.contact || canonical.contact || {},
    education: (canonical.education || []).map((e) => ({
      degree: e.degree || '', school: e.school || e.institution || '',
      dates: e.dates || e.year || '' })),
    certifications: canonical.certifications || [],
    addedMetricMeta: meta, addedCount: meta.length,
    addedCurrentCount: meta.filter((m) =>
      /present|current/i.test(roles[m.roleIndex]?.dates || '')).length,
    prepCards: meta.map((m) => ({ metric: m.metric,
      bulletId: bulletIdByKey[`${m.roleIndex}_${m.bulletIndex}`] })),
    domainKeywords, originalSummary, summaryVoice,
    inputSkillsLines: skillsLines,
    originalBullets: (bullets || []).map((b) => b.original || '').filter(Boolean),
    bulletIdByKey, originalByKey }
}

// After gate/reader, structured text goes back onto the final bullets[]:
// only the text changes; bulletId/metric/keyword metadata stays the same.
export function applyStructuredTextToBullets(bullets, structured) {
  const textById = {}
  ;(structured.roles || []).forEach((r, ri) => (r.bullets || []).forEach((t, bi) => {
    const id = structured.bulletIdByKey?.[`${ri}_${bi}`]
    if (id) textById[id] = t
  }))
  ;(structured.projects || []).forEach((pr, pi) => (pr.bullets || []).forEach((t, bi) => {
    const id = structured.bulletIdByKey?.[`p${pi}_${bi}`]
    if (id) textById[id] = t
  }))
  let changed = 0
  const out = (bullets || []).map((b) => {
    const t = textById[b.bulletId]
    if (t && t !== b.rewritten) { changed++; return { ...b, rewritten: t } }
    return b
  })
  return { bullets: out, changed }
}

// Standing fallback rule (Aditya 27 Dec 2026 IST 03:23): quality
// if quality looks like it is falling, go back to the old good state, with a flag.
// Gate fails increased = whole lane rollback; summary coverage fell =
// only the summary goes back to the old one.
export function decideLaneRollback(opts = {}) {
  const { preFails = 0, finalFails = 0 } = { preFails: n63(opts?.preFails) ?? 0, finalFails: n63(opts?.finalFails) ?? 0 }
  const originalCoveragePct = n63(opts?.originalCoveragePct), newCoveragePct = n63(opts?.newCoveragePct)
  if (finalFails > preFails)
    return { rollbackAll: true, keepOriginalSummary: true,
      reason: `gate fails ${preFails} -> ${finalFails}, quality giri` }
  if (originalCoveragePct !== null && newCoveragePct !== null
      && newCoveragePct < originalCoveragePct)
    return { rollbackAll: false, keepOriginalSummary: true,
      reason: `summary coverage ${originalCoveragePct}% -> ${newCoveragePct}%, kept the old summary` }
  return { rollbackAll: false, keepOriginalSummary: false, reason: 'quality did not fall' }
}

const gateAuditOf = (resume) => auditExportedPdfText(resumeToExportedText(resume), {
  addedCount: resume.addedCount ?? null,
  addedCurrentCount: resume.addedCurrentCount ?? null,
  domainKeywords: resume.domainKeywords || [] })

// Ship-gate reasons describe the FINAL shipped text: checklist fails
// come from the final gate (after the summary swap), while loop-only
// blocks (critic-tense unsure, grammar completeness) carry over —
// they are not checklist checks and the final gate cannot see them.
export function composeBlockReasons(loop, finalGate) {
  const loopOnly = (loop?.blockReasons || []).filter((r) =>
    !/^\d+\s/.test(String(r?.check || '')))
  if (finalGate?.pass && !loopOnly.length) return []
  return [...(finalGate?.fails || []), ...loopOnly]
}

// Full quality path on a structured resume. writerRetryFn injected by
// caller (production: runWriterRetryPass; harness: same, Crusoe-pinned).
// Reader flag never blocks; critic-tense unresolved blocks via gate.
export async function runQualityLanes(resume, {
  llmGenerate = null, writerRetryFn = null, domainLabel = '', maxWriterCalls = 3,
  originalBullets = null, keywords = [], includePrepProse = true,
  originalSummary = '', claimableYears = null, pipelineRetryBudget = null,
} = {}) {
  // Verify11: the deterministic rebuild needs the candidate's own
  // summary to know its declared must-cover facts; without it the
  // code summary shipped thin and blocked on its own coverage.
  const declaredSummary = originalSummary || resume.originalSummary || ''
  // The call count is the real count (mock/live both); the estimate is labelled separately.
  // Sprint 5F: when a shared pipelineRetryBudget is provided, consume from IT
  // instead of a separate hidden 4-call pool. Otherwise fall back to LANE_LLM_MAX_CALLS.
  const callCounts = {}
  const laneLlmBudget = pipelineRetryBudget || { used: 0, max: LANE_LLM_MAX_CALLS }
  const baseGenerate = gen(llmGenerate)
  const countingGenerate = async (params) => {
    const purpose = params?.purpose || 'unknown'
    if (pipelineRetryBudget && typeof pipelineRetryBudget.consume === 'function') {
      if (!pipelineRetryBudget.consume('quality_lanes', purpose)) {
        callCounts[`${purpose}:capped`] = (callCounts[`${purpose}:capped`] || 0) + 1
        return { text: '', content: '', capped: true, reason: 'pipeline_retry_budget_exhausted' }
      }
    } else if (laneLlmBudget.used >= laneLlmBudget.max) {
      callCounts[`${purpose}:capped`] = (callCounts[`${purpose}:capped`] || 0) + 1
      return { text: '', content: '', capped: true, reason: 'lane_llm_budget_exhausted' }
    } else {
      laneLlmBudget.used += 1
    }
    callCounts[purpose] = (callCounts[purpose] || 0) + 1
    return baseGenerate(params)
  }
  llmGenerate = countingGenerate
  const stages = {}
  stages.preGate = gateAuditOf(resume).gate
  const loop = await runGateRepairLoop(resume, {
    maxIterations: 4, maxWriterCalls, writerRetryFn,
    criticTenseFn: makeCriticTenseFn(llmGenerate),
    requireCriticTense: true,
    enforceOpts: {
      domainLabel,
      originalSummary: declaredSummary,
      ...(Number.isFinite(claimableYears) ? { claimableYears } : {}),
    },
    // The detail/depth gate in the async path too (gateOfResume common).
    gateOpts: { originalBullets: originalBullets || resume.originalBullets || [],
      keywords } })
  stages.afterGateLoop = loop.gate
  let current = loop.resume
  // Sprint 1 (Decision #1): gate summary best-of-2 + reader critic so they
  // run ONLY when a real critic/gate fault exists (clean resume = 0 extra calls).
  const preYears = Number.isFinite(claimableYears)
    ? claimableYears
    : computeDomainYears(current.roles || [], []).claimableDomainYears
  const preSummaryScore = scoreSummaryVersion(current.summary, current,
    { claimableYears: preYears, voice: current.summaryVoice || null })
  const needsSummaryAndReaderLanes = !stages.afterGateLoop.pass || !preSummaryScore.valid
  let summaryLane = { versions: [], estCostPaise: 0, criticFix: null, skipped: true }
  let reader = { ok: false, skipped: true, estCostPaise: 0, flag: 'none', summaryPick: null, weakBullets: [] }
  let pick = { chosen: 'existing-clean', summary: current.summary, reason: 'clean-after-gate-loop-0-extra-calls' }
  if (needsSummaryAndReaderLanes) {
    summaryLane = await runSummaryBestOf2(current, { llmGenerate, domainLabel })
    reader = await runReaderCritic(current,
      { llmGenerate, summaryVersions: summaryLane.versions })
    pick = pickSummary(current, summaryLane.versions,
      reader.ok ? reader.summaryPick : null,
      { domainLabel, originalSummary: declaredSummary })
    current = { ...current, summary: pick.summary }
  }
  // Apply reader exact small fixes, gate recheck; revert if it worsens.
  let readerFix = { applied: [], rejected: [], reverted: false }
  if (reader.ok && reader.weakBullets?.length) {
    const beforeFails = gateAuditOf(current).gate.fails?.length ?? 0
    const attempt = applyReaderWeakBulletFixes(current, reader)
    if (attempt.applied.length) {
      const afterFails = gateAuditOf(attempt.resume).gate.fails?.length ?? 0
      if (afterFails <= beforeFails) current = attempt.resume
      else readerFix.reverted = true
    }
    readerFix = { ...readerFix, applied: readerFix.reverted ? [] : attempt.applied,
      rejected: attempt.rejected }
  }
  // Summary swap re-checked by gate. Strict order: a summary gate
  // fault goes to the specific reprompt rewrite loop first; the
  // deterministic code summary replaces it ONLY after that loop
  // fails validation / the gate still fails on the loop rewrite.
  // A non-summary gate fault never buys a summary fallback.
  let finalAudit = gateAuditOf(current)
  let summaryGateFallback = false
  let summaryGateLoop = { attempted: false, accepted: false,
    reason: finalAudit.gate.pass ? 'gate-passed' : 'gate-failed-before-loop',
    rounds: [], criticCalls: 0, estCostPaise: 0 }
  if (!finalAudit.gate.pass && loop.pass) {
    const summaryGateFails = (finalAudit.gate.fails || [])
      .filter((f) => /^\s*(10|41|42|43|53|64|66)\b/.test(String(f))
        || /summary/i.test(String(f)))
    const years = computeDomainYears(current.roles || [], []).claimableDomainYears
    const scoredPick = scoreSummaryVersion(current.summary, current,
      { claimableYears: years, voice: current.summaryVoice || null })
    if (pick.chosen === 'code-summary') {
      // The summary lane loop already failed before this code
      // summary was chosen; do not buy a second loop for it.
      summaryGateLoop = { ...summaryGateLoop,
        reason: 'code-summary-already-after-loop-failure',
        summaryGateFails }
      summaryGateFallback = true
    } else if (summaryGateFails.length || !scoredPick.valid) {
      const gateLoop = await runSummaryCriticRewriteLoop(current,
        { key: pick.chosen, ...scoredPick },
        { llmGenerate, years, voice: current.summaryVoice || null,
          domainLabel,
          maxRounds: Math.min(1, Math.max(0, laneLlmBudget.max - laneLlmBudget.used)),
          extraFaults: summaryGateFails.map((f) => ({
            rule: 'summary_gate', detail: String(f),
            fix: 'rewrite the summary so this exact gate check passes; keep every verified fact and must-cover name' })) })
      summaryGateLoop = { attempted: true, accepted: gateLoop.accepted,
        reason: gateLoop.reason, summaryGateFails,
        initialIssues: gateLoop.initialIssues, rounds: gateLoop.rounds,
        criticCalls: gateLoop.criticCalls,
        estCostPaise: gateLoop.estCostPaise }
      if (gateLoop.accepted) {
        const loopCurrent = { ...current, summary: gateLoop.version.summary }
        const loopAudit = gateAuditOf(loopCurrent)
        if (loopAudit.gate.pass
            || (loopAudit.gate.fails || []).length
              < (finalAudit.gate.fails || []).length) {
          current = loopCurrent
          finalAudit = loopAudit
          summaryGateLoop.gatePassAfterLoop = loopAudit.gate.pass
        } else {
          summaryGateLoop.gatePassAfterLoop = false
          summaryGateLoop.reason = 'loop-rewrite-still-gate-failed'
        }
      }
      if (!finalAudit.gate.pass
          && (summaryGateFails.length || !scoredPick.valid)) {
        current = { ...current,
          summary: buildCodeSummary(current, { claimableYears: years,
            domainLabel, originalSummary: declaredSummary }) }
        finalAudit = gateAuditOf(current)
        summaryGateFallback = true
      }
    } else {
      summaryGateLoop = { ...summaryGateLoop,
        reason: 'non-summary-gate-fault-no-summary-fallback',
        summaryGateFails }
    }
  }
  stages.final = finalAudit.gate
  // Prep prose off on the live wire (the Point 1 prep gate is a separate lane,
  // no clash); if joinedBackend wants the old behaviour, it keeps true.
  const prep = includePrepProse
    ? await runPrepProseLane(current, { llmGenerate })
    : { skipped: true, reason: 'prep-prose-off-live-wire-point1-owns-prep', estCostPaise: 0 }
  const blockReasons = composeBlockReasons(loop, finalAudit.gate)
  // Disposition of the post-repair remainder: small checks ship
  // flagged, safety checks hold resume/prep, report always ships.
  const shipGate = shipGateDisposition(blockReasons.map((r) => {
    const label = typeof r === 'string' ? r : (r?.check || r?.type || '')
    const num = String(label).match(/^\s*(\d+)\b/)?.[1]
    return num ? `quality_lanes_check_${num}`
      : `quality_lanes_${String(label).toLowerCase()
          .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')}`
  }), { repairAttempted: true,
    fallbackAttempted: Boolean(summaryGateFallback
      || pick.chosen === 'code-summary' || loop.writerCalls > 0) })
  return { resume: current, stages, shipGate,
    flagged: shipGate.flagged, resumeHeld: shipGate.resumeHeld,
    prepHeld: shipGate.prepHeld, reportShips: true,
    // Loop-only blocks (critic-tense unsure / grammar completeness)
    // block too: gatePass was checklist-only, so computeShipGate
    // (which reads blockReasons only when gatePass is false) could
    // clear a resume the loop had blocked.
    gatePass: finalAudit.gate.pass && blockReasons.length === 0,
    audit: finalAudit.audit, blockReasons,
    criticTense: loop.criticTense, writerCalls: loop.writerCalls, readerFix,
    history: loop.history, reader,
    summary: { versions: summaryLane.versions, chosen: pick.chosen,
      reason: pick.reason, gateFallback: summaryGateFallback,
      gateLoop: summaryGateLoop,
      criticFix: summaryLane.criticFix,
      estCostPaise: +(summaryLane.estCostPaise
        + (summaryGateLoop.estCostPaise || 0)).toFixed(2) },
    prep, callCounts,
    totalCalls: Object.values(callCounts).reduce((a, b) => a + b, 0),
    estLaneCostPaise: +(summaryLane.estCostPaise
      + (summaryGateLoop.estCostPaise || 0)
      + (reader.estCostPaise || 0) + (prep.estCostPaise || 0)).toFixed(2) }
}
