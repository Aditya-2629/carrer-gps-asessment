/**
 * Rewrite Critic — final LLM check after the rewrite pass.
 *
 * The critic only judges; it never rewrites. Issues it finds go back to
 * the writer model in one specific-feedback retry round (fullResumeRewrite).
 * If the critic call fails, times out, or returns unusable JSON, the
 * result is an honest { status: 'degraded', degraded: true, reason } —
 * never a fake pass. Admin sees the degraded flag in the quality gate.
 *
 * Primary model GPT-OSS 120B on OpenRouter with allowFallback: true —
 * fallback MUST stay on but only inside OpenRouter (Aditya, 22 Dec 2026);
 * if the primary fails another OpenRouter model judges, flagged in gate.
 */

import { PRECISION } from '../../../ai/promptPrecision.js'
import { measureSummaryCoverage, summaryCriticPacket } from '../synthesis/summaryCritic27Dec.js'
import { measureSkillsWall, skillsWallCriticPacket, vetoWallCutIssues }
  from '../synthesis/skillsWallCritic27Dec.js'

export const CRITIC_MODEL = 'openai/gpt-oss-120b'
const s67=(v)=>typeof v==='string'?v:'' // Round67: array/object garbage asal text nahi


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
9. Summary overview (Aditya 27 Dec 2026): rewrittenSummary must read as a small overview of the whole resume — role/domain clear, at least 2 bullet-proven skills named, at least 1 real result metric from the bullets, 40-60 words, no empty phrases, never opening with a tool list. Code measured this in "summaryCoverage" (coveragePct, missingSlots); confirm or dismiss each missing slot, type "summary_coverage" with bulletId null and an exact small fix (which skill/metric to add, touch nothing else). Never ask for a suggested metric or an unproven skill in the summary.
10. Skills wall (Aditya 27 Dec 2026, audit Point 8): judge ONLY category fit and order in "skillsWall" — right skill in right named group, bullet-proven skills first in each group, no dump label ("Additional Skills"/"Other"). USP-VETO HARDCORE: NEVER ask to cut, trim, shorten or remove skills from the wall; claimed skills stay for recruiter/ATS search even without bullet proof. Type "skills_wall" with bulletId null and an exact category/order fix naming the skill and its new category. Code measured dump/order/imbalance in skillsWall.codeIssues; confirm or dismiss each.
8. Metric stacking / placeholders / echo: more than one addedMetric on a bullet, any X/TBD placeholder in the clean rewrite, invented dollar/intern framing, undeclared numbers, or bullets echoing the original verbatim. Fix by redistributing metrics one per bullet — never by cutting suggested metrics or trimming the skills wall.
Code already flagged the review items in "codeReviewIssues"; confirm or dismiss each by including it in issues only if it is real.
Return ONLY valid JSON: { "verdict": "pass" | "issues", "issues": [{ "bulletId": "string or null", "type": "tense|skill_no_sense|invented_experience|section_loss|generic_bullet|metric_no_sense|yoe_invented|dropped_number", "detail": "specific problem", "fix": "specific instruction for the writer" }] }
If everything is clean return { "verdict": "pass", "issues": [] }. Do not invent problems to look thorough.` + PRECISION.critic

  const user = JSON.stringify({
    targetRole,
    verifiedYoe: verifiedYoe || null,
    originalSummary,
    rewrittenSummary: summary,
    roles: brief?.roles || [],
    sectionsToPreserve: brief?.sectionsToPreserve || {},
    codeReviewIssues,
    skillsWall: skillsWallCriticPacket(measureSkillsWall({
      categorizedSkills: brief?.categorizedSkills || {}, bullets })),
    summaryCoverage: summaryCriticPacket(measureSummaryCoverage({
      summary, bullets,
      skills: brief?.claimedSkills || brief?.skillManifest?.entries?.map((e) => e.name) || [],
      targetRole })),
    bullets: (Array.isArray(bullets) ? bullets : []).map((b) => ({
      bulletId: b.bulletId,
      section: b.section,
      company: b.company,
      roleTitle: b.roleTitle,
      dates: b.dates,
      isCurrentRole: b.isCurrentRole === true, // Round80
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

const normText = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const numbersIn = (s) => [...String(s || '').matchAll(/\d+(?:\.\d+)?/g)].map((x) => x[0])

/**
 * Deterministic resume critic — CAN FAIL (critic 24 Dec: stand-in
 * critic always passed, stacking/X/invented/echo unverifiable).
 * Pure code, no LLM: an LLM "pass" cannot override these issues.
 * USP guard: fixes say redistribute/declare, never cut metrics or
 * trim the skills wall.
 */
/**
 * X/TBD placeholder hits. Standalone X/XX/XXX, [X], TBD only — legit
 * alphanumeric terms are NOT placeholders: EDI X12, X12 837/835, ICD-10,
 * HL7, 3x. (Bug 24 Dec rerate: the X in "EDI X12" was counted as a placeholder
 * because the old regex allowed a digit after X.)
 * "improved by X%", "X users", "[X]" are still caught.
 */
export function findXPlaceholders(text) {
  return [...s67(text).matchAll(
    /(?<![A-Za-z0-9])X{1,3}(?![A-Za-z0-9])|\[X\]|\bTBD\b/g)]
}

/**
 * RERATE2 metric-integrity guard (24 Dec 2026). A suggested METRIC must
 * carry a digit. Digit-less sentence fragments (project findings like
 * "showed X held up after removing outliers...") are qualitative
 * findings, never metrics: they must not be promoted into addedMetrics,
 * duplicated across bullets, woven as keywords, or appended with
 * ", covering <fragment>" grammar. A finding may stay ONCE on its own
 * project bullet as suggestedFindings with its own prep basis/verify.
 */
export const isDigitMetric = (m) => /\d/.test(s67(m))
export const isFragmentMetric = (m) => {
  const s = s67(m).trim()
  return Boolean(s) && !/\d/.test(s)
}
const FINDING_VERB_RE = /^(showed|found|surfaced|identified|revealed|highlighted)\b/i
export const isFindingFragment = (m) => isFragmentMetric(m) &&
  (FINDING_VERB_RE.test(s67(m).trim()) || s67(m).trim().split(/\s+/).length >= 6)

/** Grammar corruption left by fragment/metric clause surgery. */
export function repairBulletGrammar(text = '') {
  let t = s67(text)
  t = t.replace(/,\s*covering\s*,/gi, ',')
    .replace(/;\s*;/g, ';')
    .replace(/,\s*;/g, ';')
    .replace(/;\s*,/g, ';')
    .replace(/\s+,/g, ',')
    .replace(/,{2,}/g, ',')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.;])/g, '$1')
    .replace(/,(\s*\.)/g, '.')
    .trim()
  // ", covering showed/found/..." is never English: a finding clause
  // joins with a semicolon, a scope metric with covering + digit.
  t = t.replace(/,\s*covering\s+(showed|found|surfaced|identified|revealed)\b/gi, '; $1')
  return t
}

function stripPhraseEverywhere(text, phrase) {
  let t = String(text || '')
  if (!phrase) return repairBulletGrammar(t)
  // Remove ", covering <phrase>" / "; <phrase>" / bare phrase, all copies.
  while (t.toLowerCase().includes(String(phrase).toLowerCase())) {
    const idx = t.toLowerCase().indexOf(String(phrase).toLowerCase())
    let start = idx
    const before = t.slice(0, idx)
    const clause = before.match(/,\s*covering\s*$/i) || before.match(/[;,]\s*$/)
    if (clause) start = idx - clause[0].length
    t = t.slice(0, start) + t.slice(idx + String(phrase).length)
  }
  t = repairBulletGrammar(t)
  if (t && !/[.]$/.test(t)) t += '.'
  return t
}

/**
 * Sanitize metric declarations resume-wide (idempotent):
 * - digit-less addedMetrics leave addedMetrics; a finding fragment on a
 *   project bullet becomes suggestedFindings (text kept once, grammar
 *   repaired); on any other bullet the fragment clause is stripped.
 * - the same digit metric declared on 2+ bullets keeps only the first
 *   declaration; later copies are stripped from text + declaration.
 * - sentence-fragment addedKeywords (the fragment re-labelled as a
 *   woven skill) are dropped and stripped when not in the original.
 * Digit metrics themselves are never cut (USP up).
 */
export function sanitizeMetricDeclarations(bullets = []) {
  const list = (Array.isArray(bullets) ? bullets : []).map((b) => ({ ...b,
    addedMetrics: [...(b.addedMetrics || [])],
    addedKeywords: [...(b.addedKeywords || [])],
    suggestedFindings: [...(b.suggestedFindings || [])] }))
  const seenMetrics = new Set()
  const removed = []
  for (const b of list) {
    const kept = []
    for (const m of b.addedMetrics.map((x) => String(x).trim()).filter(Boolean)) {
      if (isFragmentMetric(m)) {
        removed.push({ bulletId: b.bulletId || null, metric: m, reason: 'digitless_fragment_not_a_metric' })
        if (b.section === 'projects' && isFindingFragment(m)) {
          if (!b.suggestedFindings.some((f) => (f.finding || f.metric) === m)) {
            b.suggestedFindings.push({ finding: m, kind: 'suggested_finding',
              metricBasis: b.metricBasis && b.metricBasis.includes(m.slice(0, 30)) ? b.metricBasis
                : `Suggested finding for "${b.company || 'this project'}": "${m}" — swap in your real finding if it differs; keep only if you can explain the grouping behind it.`,
              metricVerify: `Verify, adjust or remove the suggested finding "${m}" before sending.`,
              metricInterviewQuestion: 'How did you find that pattern, and what did you compare it against?',
              metricDefend: 'Explain the grouping/comparison behind the finding; correct it to your real result if it differs.' })
          }
          // Text: keep exactly one copy, joined as a finding clause.
          for (const key of ['rewritten', 'rewrittenText', 'text']) {
            if (typeof b[key] !== 'string' || !b[key]) continue
            const copies = b[key].toLowerCase().split(m.toLowerCase()).length - 1
            if (copies > 1) {
              let t = stripPhraseEverywhere(b[key], m)
              t = `${t.replace(/[.;]\s*$/, '')}; ${m}.`
              b[key] = repairBulletGrammar(t)
            } else if (copies === 1) {
              b[key] = repairBulletGrammar(b[key])
            }
          }
        } else {
          for (const key of ['rewritten', 'rewrittenText', 'text']) {
            if (typeof b[key] === 'string' && b[key]) b[key] = stripPhraseEverywhere(b[key], m)
          }
        }
        continue
      }
      const key = m.toLowerCase()
      if (seenMetrics.has(key)) {
        removed.push({ bulletId: b.bulletId || null, metric: m, reason: 'duplicate_metric_across_bullets' })
        for (const k of ['rewritten', 'rewrittenText', 'text']) {
          if (typeof b[k] === 'string' && b[k] &&
              !(b.original && b.original.toLowerCase().includes(key))) {
            // Only strip the appended clause form, never original text.
            const clauseRe = new RegExp(`[,;]\\s*(?:covering\\s+|across\\s+|on\\s+)?${m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=[.;]|$)`, 'gi')
            if (clauseRe.test(b[k])) b[k] = repairBulletGrammar(b[k].replace(clauseRe, ''))
            if (b[k] && !/[.]$/.test(b[k])) b[k] += '.'
          }
        }
        continue
      }
      seenMetrics.add(key)
      kept.push(m)
    }
    b.addedMetrics = kept
    // Fragment keywords: a woven skill is a short name, never a sentence.
    b.addedKeywords = b.addedKeywords.filter((k) => {
      const s = String(k || '').trim()
      const fragment = s.length > 40 || s.split(/\s+/).length > 4 || isFindingFragment(s)
      if (fragment) {
        removed.push({ bulletId: b.bulletId || null, metric: s, reason: 'fragment_keyword' })
        if (!(b.original && b.original.toLowerCase().includes(s.toLowerCase())) &&
            !b.suggestedFindings.some((f) => (f.finding || '') === s)) {
          for (const key of ['rewritten', 'rewrittenText', 'text']) {
            if (typeof b[key] === 'string' && b[key]) b[key] = stripPhraseEverywhere(b[key], s)
          }
        }
      }
      return !fragment
    })
    for (const key of ['rewritten', 'rewrittenText', 'text']) {
      if (typeof b[key] === 'string' && b[key]) b[key] = repairBulletGrammar(b[key])
    }
    if (!b.addedMetrics.length && b.metricStatus === 'suggested_unverified' &&
        !b.suggestedFindings.length) {
      b.metricStatus = 'none'
      b.needsMetricConfirmation = false
    }
  }
  return { bullets: list, removed }
}

export function runDeterministicResumeCritic({
  bullets = [], summary = '', originalSummary = '',
  categorizedSkills = null, claimedSkills = [],
} = {}) {
  const issues = []
  const list = Array.isArray(bullets) ? bullets : []
  const totalMetrics = list.reduce((n, b) => n + (b.addedMetrics?.length || 0), 0)
  if (list.length && totalMetrics > list.length) {
    issues.push({ bulletId: null, type: 'metric_stacking', severity: 'error', source: 'deterministic_critic',
      detail: `${totalMetrics} suggested metrics on ${list.length} bullets (more than one per bullet on average).`,
      fix: 'Redistribute suggested metrics to at most one per bullet (summary/project scope slot or prep-verify for overflow). Do not cut suggested metrics.' })
  }
  let echoCount = 0
  const seenMetricKeys = new Set()
  for (const b of list) {
    for (const m of Array.isArray(b.addedMetrics) ? b.addedMetrics : []) {
      const k = String(m).trim().toLowerCase()
      if (k && seenMetricKeys.has(k)) {
        issues.push({ bulletId: b.bulletId || null, type: 'duplicate_metric', severity: 'error', source: 'deterministic_critic',
          detail: `Suggested metric "${m}" is declared on more than one bullet.`,
          fix: 'Keep the metric on one bullet only; other bullets get their own scope metric or none.' })
      }
      seenMetricKeys.add(k)
    }
    const rewritten = b.rewritten || b.rewrittenText || b.text || ''
    const original = b.original || b.originalText || ''
    const metrics = Array.isArray(b.addedMetrics) ? b.addedMetrics : []
    if (metrics.length > 1) {
      issues.push({ bulletId: b.bulletId || null, type: 'metric_stacking', severity: 'error', source: 'deterministic_critic',
        detail: `Bullet carries ${metrics.length} suggested metrics (${metrics.join(', ')}); max one per bullet.`,
        fix: 'Move the extra suggested metric(s) to a bullet with none, or to a summary/project scope slot with prep basis. Do not cut them.' })
    }
    // RERATE2: digit-less fragment declared as a metric, fragment
    // keyword, duplicate metric, or covering/;; grammar corruption.
    for (const m of metrics) {
      if (isFragmentMetric(m)) {
        issues.push({ bulletId: b.bulletId || null, type: 'fragment_metric', severity: 'error', source: 'deterministic_critic',
          detail: `Digit-less fragment declared as a suggested metric: "${String(m).slice(0, 100)}". A metric must carry a number; a finding belongs in suggestedFindings on its own project bullet only.`,
          fix: 'Remove it from addedMetrics; keep a project finding once as suggestedFindings with prep basis, never redistribute or duplicate it.' })
      }
    }
    if (/,\s*covering\s+(showed|found|surfaced|identified|revealed)\b/i.test(rewritten) ||
        /;;|,\s*covering\s*,|,\s*,/.test(rewritten)) {
      issues.push({ bulletId: b.bulletId || null, type: 'grammar_corruption', severity: 'error', source: 'deterministic_critic',
        detail: `Bullet grammar corrupted by clause surgery: "${rewritten.slice(0, 140)}"`,
        fix: 'Repair punctuation: scope metric joins as ", covering <digit>...", a finding joins as "; <finding>."; no double semicolons or empty covering clauses.' })
    }
    for (const k of Array.isArray(b.addedKeywords) ? b.addedKeywords : []) {
      if (String(k).length > 40 || String(k).split(/\s+/).length > 4) {
        issues.push({ bulletId: b.bulletId || null, type: 'fragment_keyword', severity: 'error', source: 'deterministic_critic',
          detail: `Sentence fragment declared as a woven keyword: "${String(k).slice(0, 100)}".`,
          fix: 'A woven keyword is a short skill name from the JD/claimed set; remove the fragment declaration.' })
      }
    }
    // Clean send version = zero X placeholders (locked rule).
    const xHits = findXPlaceholders(rewritten)
    if (xHits.length) {
      issues.push({ bulletId: b.bulletId || null, type: 'x_placeholder', severity: 'error', source: 'deterministic_critic',
        detail: `Clean bullet still contains ${xHits.length} X/TBD placeholder(s): "${rewritten.slice(0, 120)}"`,
        fix: 'Replace with a suggested metric with prep basis, or remove the placeholder clause. Clean version ships with zero X.' })
    }
    // Invented: dollar impact / intern placeholder / undeclared numbers.
    if (/\$\s?\d/.test(rewritten) && !/\$\s?\d/.test(original)) {
      issues.push({ bulletId: b.bulletId || null, type: 'invented_experience', severity: 'error', source: 'deterministic_critic',
        detail: 'Dollar impact appears in the rewrite but not the original.',
        fix: 'Remove invented dollar impact; use scope/frequency/time suggested metric with prep basis instead.' })
    }
    if (/\bintern(ship)?\b/i.test(rewritten) && !/\bintern(ship)?\b/i.test(original)) {
      issues.push({ bulletId: b.bulletId || null, type: 'invented_experience', severity: 'error', source: 'deterministic_critic',
        detail: 'Intern/internship framing invented; it was not in the original bullet.',
        fix: 'Remove the intern placeholder; frame the real work honestly.' })
    }
    const declaredNums = new Set(metrics.flatMap(numbersIn))
    const originalNums = new Set(numbersIn(original))
    const undeclared = [...new Set(numbersIn(rewritten))]
      .filter((n) => !originalNums.has(n) && !declaredNums.has(n))
    if (undeclared.length && !b.isNewAdded) {
      issues.push({ bulletId: b.bulletId || null, type: 'invented_number', severity: 'error', source: 'deterministic_critic',
        detail: `Number(s) ${undeclared.join(', ')} in rewrite are neither in the original nor declared in addedMetrics.`,
        fix: 'Declare each suggested metric in addedMetrics with basis/verify/defend, or remove the undeclared number.' })
    }
    // Echo = original verbatim, or original + only a planner metric
    // clause appended (writer did not rewrite; planner rescued it).
    let stripped = String(rewritten)
    for (const metric of metrics) stripped = stripped.split(metric).join(' ')
    if (metrics.length) stripped = stripped.replace(/\bcovering\b/gi, ' ')
    if (original && normText(stripped) === normText(original) &&
        !(b.addedKeywords?.length)) echoCount += 1
  }
  if (list.length >= 3 && echoCount >= Math.ceil(list.length / 2)) {
    issues.push({ bulletId: null, type: 'echo_rewrite', severity: 'error', source: 'deterministic_critic',
      detail: `${echoCount} of ${list.length} bullets echo the original verbatim with no added metric or keyword.`,
      fix: 'Actually rewrite: strongest-first, dated proof, one suggested metric where it fits, JD keywords woven only where true.' })
  }
  const summaryX = findXPlaceholders(summary)
  if (summaryX.length) {
    issues.push({ bulletId: null, type: 'x_placeholder', severity: 'error', source: 'deterministic_critic',
      detail: 'Rewritten summary contains X/TBD placeholder(s).',
      fix: 'Clean summary ships with zero X; use verified facts or a suggested metric with prep basis.' })
  }
  // Skills wall kept (USP): every claimed skill must survive, categorized.
  if (categorizedSkills && claimedSkills.length) {
    const wall = Object.values(categorizedSkills).flat()
      .map((s) => normText(typeof s === 'string' ? s : s?.name))
    // "SQL" claimed vs "SQL (Oracle)" on wall is present, not lost.
    const onWall = (claimed) => wall.some((w) => w === claimed ||
      w.startsWith(`${claimed} `) || claimed.startsWith(`${w} `))
    const lost = claimedSkills.filter((s) => !onWall(normText(typeof s === 'string' ? s : s?.name)))
    if (lost.length) {
      issues.push({ bulletId: null, type: 'skills_wall_loss', severity: 'error', source: 'deterministic_critic',
        detail: `Claimed skill(s) dropped from the skills wall: ${lost.join(', ')}.`,
        fix: 'Restore every claimed skill to the categorized wall (dedupe/categorize, never trim the wall).' })
    }
  }
  return { verdict: issues.length ? 'issues' : 'pass', issues,
    metricsTotal: totalMetrics, bulletsTotal: list.length, echoCount }
}

/**
 * Redistribute stacked suggested metrics to at most one per bullet
 * WITHOUT cutting any (USP up). Extras move to bullets with none
 * (metric text appended so declaration and text agree); overflow with
 * no empty bullet goes to a scope-slot list for summary/project/prep.
 * Total preserved = bullets metrics + overflow length.
 */
export function redistributeMetricStacking(bullets = []) {
  // RERATE2: sanitize FIRST. Digit-less fragments and duplicate metrics
  // never enter redistribution — that promotion/duplication into clean
  // experience bullets (", covering showed...") was the corruption.
  const { bullets: list, removed } = sanitizeMetricDeclarations(bullets)
  const extras = []
  const fieldsFor = (b, metric) => {
    // Prep basis/verify must describe THIS metric. Source-bullet fields
    // that quote a different metric (dataset basis pasted onto a moved
    // fragment) are regenerated, never carried across.
    const mentions = (t) => String(t || '').toLowerCase()
      .includes(String(metric).toLowerCase().slice(0, 24))
    return {
      metricBasis: mentions(b.metricBasis) ? b.metricBasis
        : `Suggested metric "${metric}" redistributed from a stacked bullet; verify against actuals and swap in your real number if better.`,
      metricVerify: mentions(b.metricVerify) ? b.metricVerify
        : `Verify, adjust or remove "${metric}" before sending. Confirm the real scope from the system/table/person you counted.`,
      metricInterviewQuestion: b.metricInterviewQuestion || `How did you measure "${metric}"?`,
      metricDefend: mentions(b.metricDefend) ? b.metricDefend
        : `Explain the scope, period and source behind "${metric}"; correct it to your real count if it differs.`,
    }
  }
  for (const b of list) {
    while (b.addedMetrics.length > 1) {
      const metric = b.addedMetrics.pop()
      if (!isDigitMetric(metric)) continue // belt: sanitize already removed
      extras.push({ metric, fromBulletId: b.bulletId || null, ...fieldsFor(b, metric) })
      for (const key of ['rewritten', 'rewrittenText', 'text']) {
        if (typeof b[key] === 'string' && b[key].includes(metric)) {
          b[key] = stripPhraseEverywhere(b[key], metric)
        }
      }
    }
  }
  const overflow = []
  const declaredElsewhere = new Set(list.flatMap((b) => b.addedMetrics.map((m) => m.toLowerCase())))
  for (const extra of extras) {
    if (declaredElsewhere.has(extra.metric.toLowerCase())) {
      overflow.push({ ...extra, slot: 'prep_verify_duplicate_not_promoted' })
      continue
    }
    const target = list.find((b) => b.addedMetrics.length === 0 && !b.isNewAdded &&
        !(b.rewritten || '').toLowerCase().includes(extra.metric.toLowerCase())) ||
      list.find((b) => b.addedMetrics.length === 0)
    if (!target) { overflow.push({ ...extra, slot: 'summary_project_scope_or_prep_verify' }); continue }
    target.addedMetrics.push(extra.metric)
    declaredElsewhere.add(extra.metric.toLowerCase())
    Object.assign(target, fieldsFor(target, extra.metric), {
      metricBasis: extra.metricBasis, metricVerify: extra.metricVerify,
      metricInterviewQuestion: extra.metricInterviewQuestion,
      metricDefend: extra.metricDefend,
      metricStatus: 'suggested_unverified',
      needsMetricConfirmation: true, needsConfirmation: true })
    for (const key of ['rewritten', 'rewrittenText', 'text']) {
      if (typeof target[key] === 'string' && target[key] && !target[key].includes(extra.metric)) {
        // Digit scope metric only: ", covering 200K+ members covered."
        // would double the verb — strip a trailing covered/analysed.
        const phrase = extra.metric.replace(/\s+(covered|analysed|analyzed)$/i, '')
        target[key] = repairBulletGrammar(
          `${target[key].replace(/[.;]\s*$/, '')}, covering ${phrase}.`)
      }
    }
    extra.movedToBulletId = target.bulletId || null
  }
  return { bullets: list, overflow, moved: extras.length, removed,
    totalPreserved: list.reduce((n, b) => n + b.addedMetrics.length, 0) + overflow.length }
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
  // Deterministic critic runs regardless of the LLM lane: stacking, X,
  // invented, echo and wall-loss can FAIL the rewrite even when the
  // LLM critic (or a stand-in) says pass.
  const deterministic = runDeterministicResumeCritic({
    bullets, summary, originalSummary,
    categorizedSkills: brief?.categorizedSkills || null,
    claimedSkills: brief?.claimedSkills || brief?.skillManifest?.entries?.map((e) => e.name) || [],
  })
  if (!Array.isArray(bullets) || bullets.length === 0) {
    return { status: 'degraded', degraded: true, reason: 'no_bullets_to_criticize',
      issues: deterministic.issues, deterministic, model }
  }
  if (typeof llmGenerate !== 'function') {
    return { status: deterministic.issues.length ? 'issues_found' : 'degraded',
      degraded: true, reason: 'critic_not_configured',
      issues: deterministic.issues, deterministic, model }
  }
  try {
    const res = await withTimeout(llmGenerate({
      purpose: 'resume_qa_critic',
      model,
      preferredProvider: 'openrouter',
      allowFallback: true,
      responseFormat: 'json_object',
      reasoning: { effort: 'low' },
      temperature: 0.1,
      maxTokens: 4000,
      signal,
      // Code-counted gap/years also go to the critic (26 Dec 2026).
      roles: [...new Map(bullets.filter((b) => b?.dates && b?.section !== 'projects')
        .map((b) => [`${b.company}|${b.dates}`, { title: b.roleTitle, company: b.company, dates: b.dates, isCurrent: b.isCurrentRole }])).values()],
      messages: buildCriticMessages({ summary, originalSummary, bullets, brief, codeReviewIssues, targetRole, verifiedYoe }),
    }), timeoutMs)
    const verdict = parseCriticVerdict(String(res?.text || ''))
    if (!verdict) {
      return {
        status: deterministic.issues.length ? 'issues_found' : 'degraded',
        degraded: true, reason: 'critic_output_unusable',
        issues: deterministic.issues, deterministic,
        model: res?.actualModel || model, tokens: res?.tokens || null,
        provider: res?.provider || 'openrouter', fallbackTriggered: res?.fallbackTriggered === true, fallbackTrace: res?.fallbackTrace || [],
      }
    }
    // Point 8: merge the code wall-quality measurement (dump/order/imbalance)
    // with the critic verdict; if the critic says trim the wall, USP-veto —
    // that issue itself drops, the wall is never cut.
    const wallMeasure = measureSkillsWall({
      categorizedSkills: brief?.categorizedSkills || {}, bullets })
    const { kept, vetoed } = vetoWallCutIssues(verdict.issues)
    const mergedIssues = [...deterministic.issues, ...wallMeasure.issues, ...kept]
    deterministic.skillsWall = { total: wallMeasure.total,
      proven: wallMeasure.provenCount, issues: wallMeasure.issues.length,
      vetoedWallCutIssues: vetoed.length }
    return {
      status: mergedIssues.length ? 'issues_found' : 'passed',
      degraded: false,
      issues: mergedIssues, deterministic,
      model: res?.actualModel || model,
      provider: res?.provider || 'openrouter',
      fallbackTriggered: res?.fallbackTriggered === true,
      fallbackTrace: res?.fallbackTrace || [],
      tokens: res?.tokens || null,
      usage: res?.usage || res?.tokens || null,
    }
  } catch (err) {
    return {
      status: deterministic.issues.length ? 'issues_found' : 'degraded',
      degraded: true,
      reason: `critic_failed: ${err?.message || err}`,
      issues: deterministic.issues, deterministic, model,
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
  const summaryFlagged = issues.some((i) => !i.bulletId
    && !String(i.type || '').startsWith('skills_wall'))
  const wallFlagged = issues.some((i) =>
    String(i.type || '').startsWith('skills_wall'))
  const system = `You are fixing specific problems in a rewritten resume (${targetRole}${verifiedYoe ? `, verified experience ${verifiedYoe}` : ''}).
Rules:
1. Fix only the listed issues. Keep every other word that is already correct, including verified numbers and qualifiers.
2. Stay traceable to each bullet's original work. Never invent experience, tools, employers, or years of experience.
3. Current-role bullets present tense, ended-role/project bullets past tense (irregular verbs included).
4. A skill stays only where it makes sense for that bullet's work; a suggested metric stays only where a number naturally fits, listed in addedMetrics.
5. Return every flagged bulletId exactly once${summaryFlagged ? ', plus fixedSummary if the summary was flagged' : ''}.${wallFlagged ? ' Skills wall fix: return fixedCategorizedSkills with EVERY current skill exactly once, names verbatim, count unchanged — only category/order may change. Cutting or renaming any skill makes code reject the whole wall fix (USP veto).' : ''}
Return ONLY valid JSON: { ${summaryFlagged ? '"fixedSummary": "string", ' : ''}${wallFlagged ? '"fixedCategorizedSkills": { "Category Name": ["Skill"] }, ' : ''}"bullets": [{ "bulletId": "string", "rewritten": "string", "isNewAdded": false, "addedMetrics": ["string"], "addedKeywords": ["string"], "focusNote": "string" }] }` + PRECISION.critic
  const user = JSON.stringify({
    issues: issues.map(({ bulletId, type, detail, fix }) => ({ bulletId, type, detail, fix })),
    ...(summaryFlagged ? { originalSummary, currentSummary: summary } : {}),
    ...(wallFlagged ? { currentCategorizedSkills: brief?.categorizedSkills || {} } : {}),
    roles: brief?.roles || [],
    bullets: (Array.isArray(bullets) ? bullets : [])
      .filter((b) => flaggedIds.has(b.bulletId))
      .map((b) => ({
        bulletId: b.bulletId, section: b.section, company: b.company,
        isCurrentRole: b.isCurrentRole === true, // Round80 isNewAdded: Boolean(b.isNewAdded),
        original: b.original || '', currentRewritten: b.rewritten || b.rewrittenText || '',
        addedMetrics: b.addedMetrics || [], addedKeywords: b.addedKeywords || [],
      })),
  })
  return [{ role: 'system', content: system }, { role: 'user', content: user }]
}

export default { runRewriteCritic, buildCriticMessages, parseCriticVerdict, buildFixRetryMessages, runDeterministicResumeCritic, redistributeMetricStacking, sanitizeMetricDeclarations, repairBulletGrammar, isDigitMetric, isFragmentMetric, CRITIC_MODEL }
