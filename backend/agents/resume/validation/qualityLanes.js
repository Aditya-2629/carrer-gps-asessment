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
//     code scores both against the hard rules (40-60 words unified
//     27 Dec with live summary critic, code years,
//     1 result lead, employer at most once, no dump/markdown/invented
//     number), reader critic picks the more natural of the code-valid
//     ones; if neither is code-valid the code summary ships instead.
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
import { summaryNeedsRebuild, buildCodeSummary, stripMarkdown }
  from './codeEnforcement.js'
import { computeDomainYears } from '../synthesis/writerRules26Dec.js'
import { CRUSOE } from './writerRetry.js'
import { measureSummaryCoverage } from '../synthesis/summaryCritic27Dec.js'

export const READER_FLAG_THRESHOLD = 7.0
// Round63: ['8']/['10']/true Number()/String() se asal score/YOE/role fake
const n63=(v)=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&/^-?\d+(?:\.\d+)?$/.test(v.trim())?Number(v.trim()):null
const s63=(v)=>typeof v==='string'?v:''
export const READER_STRONG_FLAG_THRESHOLD = 6.0
export const QUALITY_MODEL = 'openai/gpt-oss-120b'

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

export function scoreSummaryVersion(summary, resume, { claimableYears = null } = {}) {
  const s = stripSummaryArtifacts(summary)
  const years = claimableYears
    ?? computeDomainYears(resume.roles || [], []).claimableDomainYears
  const bulletCorpus = (resume.roles || []).flatMap((r) => r.bullets || []).join(' ')
  const rebuild = summaryNeedsRebuild(s, { claimableYears: years, bulletCorpus })
  const words = wordCount(s)
  const employers = (resume.roles || []).map((r) => (r.company || '').replace(/\s*\([^)]*\)\s*$/, '').trim())
    .filter((c) => c.length >= 3)
  const employerRepeats = employers.filter((c) =>
    (s.match(new RegExp(`\\b${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g')) || []).length > 1)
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
  // >=1 real metric, no tool-list opener, no empty phrase, 40-60 words).
  const coverage = measureSummaryCoverage({ summary: s,
    bullets: [...(resume.roles || []), ...(resume.projects || [])]
      .flatMap((x) => x.bullets || []),
    skills: (resume.skillsLines || []).flatMap((l) => l.names || []),
    targetRole: resume.headline || resume.roles?.[0]?.title || '',
    domainWords: resume.domainKeywords || [] })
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
    /\b(intern|internship)\b/i.test(s) && !/\b(intern|internship)\b/i.test(bulletCorpus)
      ? 'intern-label-not-in-input' : null].filter(Boolean)
  const sentences = splitSentences(s)
  const lens = sentences.map((x) => x.split(/\s+/).length)
  const variance = lens.length > 1
    ? Math.min(1, (Math.max(...lens) - Math.min(...lens)) / 20) : 0
  const templateHits = (s.match(/\b(results-driven|passionate|proven track record|dynamic|synergy|leveraging|utilizing)\b/gi) || []).length
  const naturalness = +(variance - templateHits * 0.25).toFixed(2)
  return { summary: s, words, years, valid: issues.length === 0, issues, naturalness, coveragePct: coverage.coveragePct }
}

// Deterministic repair, certain cases only, re-scored after repair.
export function repairSummaryVersion(summary, resume, opts = {}) {
  const repairs = []
  let s = stripSummaryArtifacts(summary)
  if (s !== stripMarkdown(summary || '')) repairs.push('citation-artifact-stripped')
  const floor = (opts.claimableYears ?? 1) < 1 ? 30 : 40 // unified 40-60, fresher 30
  // Over-long: drop trailing sentences (lead + years sentence is first
  // by prompt contract) while staying at/above the floor.
  let sentences = splitSentences(s)
  while (wordCount(sentences.join(' ')) > 60 && sentences.length > 2
      && wordCount(sentences.slice(0, -1).join(' ')) >= floor) {
    sentences = sentences.slice(0, -1); repairs.push('trailing-sentence-trimmed')
  }
  s = sentences.join(' ')
  // Invented number in a later sentence: drop that sentence only if
  // the remainder still meets floor; lead-sentence invention = invalid.
  let scored = scoreSummaryVersion(s, resume, opts)
  if (scored.issues.some((i) => i.startsWith('invented-number'))) {
    const bulletCorpus = (resume.roles || []).flatMap((r) => r.bullets || []).join(' ')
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
      for (const ac of issue.split(':')[1].split(',')) {
        const esc = ac.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        const before = s
        s = s.replace(new RegExp(`\\s*\\(${esc}s?\\)`, 'g'), '')
          .replace(new RegExp(`\\b${esc}s?\\b\\s*`, 'g'), '')
          .replace(/\s{2,}/g, ' ').replace(/\s+([.,;])/g, '$1').trim()
        if (s !== before) repairs.push('code-unbacked-acronym-strip')
      }
    }
  }
  if (!repairs.length) return null
  const scored = scoreSummaryVersion(s, resume, opts)
  if (scored.valid) return { ...scored, repairs }
  // Partial: one small fault went by code, the second is left for the critic
  // (in a different sentence). Only when issues have decreased and no new
  // issue has come — otherwise a full reject; the fallback is right.
  if (opts.partial && scored.issues.length < (version.issues || []).length
      && scored.issues.every(isSummarySmallIssue))
    return { ...scored, repairs, partial: true }
  return null
}

export function buildSummaryCriticFixMessages(resume, version, { years = null } = {}) {
  const sentences = splitSentences(stripSummaryArtifacts(version.summary || version.rawVersion || ''))
  const first = sentences[0] || ''
  const rest = sentences.slice(1).join(' ')
  const result = pickSummaryResultBullet(resume)
  const title = (resume.headline || resume.roles?.[0]?.title || 'Professional').split('|')[0].trim()
  const employersInRest = (resume.roles || []).map((r) => (r.company || '').trim())
    .filter((c) => c.length >= 3 && rest.includes(c))
  const fixIndex = summaryFixSentenceIndex(version, resume)
  const targetSentence = sentences[fixIndex] || first
  const issueText = (version.issues || []).join('; ')
  const restWords = sentences.filter((_, i) => i !== fixIndex)
    .join(' ').split(/\s+/).filter(Boolean).length
  const maxFixWords = Math.max(10, 60 - restWords)
  const minFixWords = Math.max(8, 40 - restWords)
  return { first, rest, result, fixIndex, targetSentence, messages: [
    { role: 'system', content: `You are the summary critic. The summary below failed only small code check(s): ${issueText}. Make ONLY that small change in exactly one sentence. Return ONLY JSON {"fixedSentenceIndex":${fixIndex},"fixedSentence":"<one sentence>"} — exactly 1 sentence replacing sentence ${fixIndex + 1} only. Rules for the replacement: your sentence must be ${minFixWords}-${maxFixWords} words exactly (code counted: unchanged sentences are ${restWords} words, total must stay 40-60); first sentence must contain title, exactly "${years} years" and the exact result number named below copied verbatim; no other number anywhere in your sentence; no markdown, no bracket citation, no unbacked acronym${employersInRest.length ? `; do NOT name ${employersInRest.join(' or ')} more than the unchanged sentences already do` : ''}; if the issue is employer-repeat, remove the repeated employer name; if unbacked-acronym, remove or spell out that acronym using only bullet words; if label-leak, remove the exact label fragment named in the issue (for example "achieved Healthcare 3:") and join the sentence naturally, keeping every real number; if too-short, lengthen only this sentence with bullet facts. Touch nothing else: every other sentence stays exactly as it is, code replaces only sentence ${fixIndex + 1} and re-checks the whole summary. If you cannot do it without inventing a fact, return {"unsure":true}. ${PRECISION.critic}` },
    { role: 'user', content: `Title: ${title}\nCode years: ${years}\nExact sentence ${fixIndex + 1} (replace only this): "${targetSentence}"\nExact result bullet (only source for the result): "${result?.bullet || ''}"\nExact result number to copy verbatim: ${result?.numbers?.[0] || '(none)'}\nAll other sentences (unchanged, do not repeat them): "${sentences.filter((_, i) => i !== fixIndex).join(' ')}"` },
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

export async function runSummaryCriticFix(resume, versions, { llmGenerate = null, years = null } = {}) {
  const meta = { attempted: false, method: 'none', accepted: false,
    reason: 'valid-version-exists', criticCalls: 0, estCostPaise: 0 }
  if ((versions || []).some((v) => v.valid)) return { versions, criticFix: meta }
  const candidates = (versions || []).filter((v) =>
    v.issues?.length >= 1 && v.issues.length <= 2
    && v.issues.every(isSummarySmallIssue))
  if (!candidates.length)
    return { versions, criticFix: { ...meta, reason: 'no-small-issue-fail-big-or-fact-fallback' } }
  // (1) code certain first, zero calls. Repair all candidates
  // (a label-leak can be in both versions) so the pick can choose the natural
  // version, and the first repaired one does not become forced.
  const codeRepaired = new Map()
  for (const c of candidates) {
    const repaired = codeResultLeadRepair(c.summary, resume, { claimableYears: years })
      || codeSmallSummaryRepair(c, resume, { claimableYears: years })
    if (repaired) codeRepaired.set(c.key, repaired)
  }
  if (codeRepaired.size) {
    const out = versions.map((v) => codeRepaired.has(v.key)
      ? { ...v, ...codeRepaired.get(v.key),
          repairs: [...(v.repairs || []), ...codeRepaired.get(v.key).repairs] } : v)
    return { versions: out, criticFix: { ...meta, attempted: true,
      method: 'code-repair', accepted: true,
      reason: `code-repair:${[...codeRepaired].map(([k, r]) => `${k}:${r.repairs.join(',')}`).join(';')}` } }
  }
  // (2) a critic specific small change, one call, on the best candidate.
  // The candidate with the most headroom: the replacement sentence must stay
  // inside the word budget (break-test: a 69w version + an 18w
  // replacement = 82w gate fail; a 65w version fits easily).
  // Partial code repair first: if one issue went code-certain, the critic
  // only has to fix the one remaining sentence (label-leak +
  // unbacked-acronym in different sentences can still pass).
  const criticCandidates = candidates.map((c) => {
    const partial = codeSmallSummaryRepair(c, resume,
      { claimableYears: years, partial: true })
    return partial ? { ...c, ...partial,
      repairs: [...(c.repairs || []), ...partial.repairs] } : c
  })
  const target = [...criticCandidates].sort((a, b) =>
    a.issues.length - b.issues.length || a.words - b.words)[0]
  const { messages, result } = buildSummaryCriticFixMessages(resume, target, { years })
  if (!result && target.issues.includes('no-result-lead'))
    return { versions, criticFix: { ...meta, attempted: true,
      reason: 'no-result-bullet-in-resume-code-fallback' } }
  const est = estimateLaneCostPaise(messages, 900)
  let parsed = null
  try {
    const out = await gen(llmGenerate)({ model: QUALITY_MODEL,
      purpose: 'summary_critic_fix', messages, temperature: 0,
      maxTokens: 900, responseFormat: 'json_object' })
    parsed = parseJson(out?.text || out?.content || '')
  } catch { parsed = null }
  const applied = applySummaryCriticFix(target, parsed, resume, { claimableYears: years })
  if (!applied.accepted) return { versions, criticFix: { ...meta, attempted: true,
    method: 'critic', reason: applied.reason, criticCalls: 1,
    estCostPaise: est.estPaise, resultBulletKey: result?.key || null } }
  const out = versions.map((v) => v.key === target.key ? applied.version : v)
  return { versions: out, criticFix: { ...meta, attempted: true, method: 'critic',
    accepted: true, reason: applied.reason, criticCalls: 1,
    estCostPaise: est.estPaise, resultBulletKey: result?.key || null } }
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
  const wordRule = fresher ? '40-55 words (hard range 30-60)' : '45-58 words (hard range 40-60; count words, stay inside 45-58)' // unified 27 Dec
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
    const pre = scoreSummaryVersion(rawVersion, resume, { claimableYears: years })
    const repaired = repairSummaryVersion(rawVersion, resume, { claimableYears: years })
    return { key: k, rawVersion, preRepairIssues: pre.issues,
      preRepairWords: pre.words, ...repaired }
  })
  // Result-lead sole fail -> code merge, otherwise a critic small change,
  // gate recheck, and on fail the code summary fallback (pickSummary).
  const { versions, criticFix } = await runSummaryCriticFix(resume,
    scoredVersions, { llmGenerate, years })
  return { versions, years, rawText, salvaged: parsed.salvaged, criticFix,
    parseOk: Boolean(parsed.versionA || parsed.versionB),
    estCostPaise: +(est.estPaise + (criticFix.estCostPaise || 0)).toFixed(2),
    est, expectedOutputTokens: 240, maxOutputTokens: 2200 }
}

// Code+critic pick: critic may only choose among code-valid versions;
// code-valid + higher naturalness wins ties/no-critic; none valid ->
// code summary (rules intact by construction).
export function pickSummary(resume, versions, criticPick = null, { domainLabel = '' } = {}) {
  const valid = (versions || []).filter((v) => v.valid)
  if (!valid.length) {
    const years = computeDomainYears(resume.roles || [], []).claimableDomainYears
    return { summary: buildCodeSummary(resume, { claimableYears: years, domainLabel }),
      chosen: 'code-summary', reason: 'neither writer version passed code rules' }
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
  headline = '', name = '', domainKeywords = [],
} = {}) {
  const roles = [], projects = [], bulletIdByKey = {}, meta = []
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
    domainKeywords,
    inputSkillsLines: skillsLines,
    originalBullets: (bullets || []).map((b) => b.original || '').filter(Boolean),
    bulletIdByKey }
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

// Full quality path on a structured resume. writerRetryFn injected by
// caller (production: runWriterRetryPass; harness: same, Crusoe-pinned).
// Reader flag never blocks; critic-tense unresolved blocks via gate.
export async function runQualityLanes(resume, {
  llmGenerate = null, writerRetryFn = null, domainLabel = '', maxWriterCalls = 2,
  originalBullets = null, keywords = [], includePrepProse = true,
} = {}) {
  // The call count is the real count (mock/live both); the estimate is labelled separately.
  const callCounts = {}
  const baseGenerate = gen(llmGenerate)
  const countingGenerate = async (params) => {
    const purpose = params?.purpose || 'unknown'
    callCounts[purpose] = (callCounts[purpose] || 0) + 1
    return baseGenerate(params)
  }
  llmGenerate = countingGenerate
  const stages = {}
  stages.preGate = gateAuditOf(resume).gate
  const loop = await runGateRepairLoop(resume, {
    maxIterations: 4, maxWriterCalls, writerRetryFn,
    criticTenseFn: makeCriticTenseFn(llmGenerate),
    requireCriticTense: true, enforceOpts: { domainLabel },
    // The detail/depth gate in the async path too (gateOfResume common).
    gateOpts: { originalBullets: originalBullets || resume.originalBullets || [],
      keywords } })
  stages.afterGateLoop = loop.gate
  let current = loop.resume
  // Summary AFTER gate loop (break-test 26 Dec): summary-first let a
  // reverted invented-event metric (65% recall) re-enter via the
  // summary lead. The final bullets are the source of the summary.
  const summaryLane = await runSummaryBestOf2(current, { llmGenerate, domainLabel })
  const reader = await runReaderCritic(current,
    { llmGenerate, summaryVersions: summaryLane.versions })
  const pick = pickSummary(current, summaryLane.versions,
    reader.ok ? reader.summaryPick : null, { domainLabel })
  current = { ...current, summary: pick.summary }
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
  // Summary swap re-checked by code enforcement + gate (0 paid): if the
  // picked summary somehow breaks the gate, code summary replaces it.
  let finalAudit = gateAuditOf(current)
  let summaryGateFallback = false
  if (!finalAudit.gate.pass && loop.pass) {
    const years = computeDomainYears(current.roles || [], []).claimableDomainYears
    current = { ...current,
      summary: buildCodeSummary(current, { claimableYears: years, domainLabel }) }
    finalAudit = gateAuditOf(current)
    summaryGateFallback = true
  }
  stages.final = finalAudit.gate
  // Prep prose off on the live wire (the Point 1 prep gate is a separate lane,
  // no clash); if joinedBackend wants the old behaviour, it keeps true.
  const prep = includePrepProse
    ? await runPrepProseLane(current, { llmGenerate })
    : { skipped: true, reason: 'prep-prose-off-live-wire-point1-owns-prep', estCostPaise: 0 }
  return { resume: current, stages, gatePass: finalAudit.gate.pass,
    audit: finalAudit.audit, blockReasons: loop.blockReasons,
    criticTense: loop.criticTense, writerCalls: loop.writerCalls, readerFix,
    history: loop.history, reader,
    summary: { versions: summaryLane.versions, chosen: pick.chosen,
      reason: pick.reason, gateFallback: summaryGateFallback,
      criticFix: summaryLane.criticFix,
      estCostPaise: summaryLane.estCostPaise },
    prep, callCounts,
    totalCalls: Object.values(callCounts).reduce((a, b) => a + b, 0),
    estLaneCostPaise: +(summaryLane.estCostPaise
      + (reader.estCostPaise || 0) + (prep.estCostPaise || 0)).toFixed(2) }
}
