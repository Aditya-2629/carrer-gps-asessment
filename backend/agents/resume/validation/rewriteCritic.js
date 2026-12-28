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
import { toExactFault } from './exactFaultContract.js'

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
2. Faltu skill: a woven skill that does not make sense for that bullet's actual original work. EXCEPTION (USP, hard rule): a skill declared in a bullet's addedKeywords/wovenMissingSkills is a declared woven skill, prep-disclosed to the candidate — its absence from the original bullet is EXPECTED and is never by itself skill_no_sense or invented_experience, and never tell the writer to remove it for that reason. Flag only a declared weave that is genuinely unrelated to the bullet's actual work, naming the mismatch.
3. Invented experience: claims, tools, employers, scope, or a whole bullet not traceable to the original (flagged new bullets may only prove a skill already in the Skills section). EXCEPTION (USP, hard rule): a number declared in a bullet's addedMetrics or suggestedBaseline with metricStatus "suggested_unverified" is a declared suggested metric/baseline, prep-disclosed to the candidate (metricBasis/metricVerify: please check / swap / defend) — its absence from the original is EXPECTED and is never invented_experience. Never tell the writer to remove/delete a declared suggested metric or baseline.
4. Dropped content: original numbers/qualifiers/tools removed, or sections (certificates, achievements, languages, links, project dates) missing.
5. Generic bullets: filler, buzzwords, repeated openers, responsibility-only phrasing with no specific work.
6. Metric sense: ONLY a declared suggested metric/baseline that is implausible for the work or overscaled for a project/IC role (e.g. million-user or dollar claims on a personal project) is an issue, type "metric_no_sense" with a right-sized replacement — never removal, and never merely because the number is new, unverified, or not in the original. Declared suggested metrics/baselines are the product USP; the candidate verifies/swaps/defends them from the prep document.
7. Years of experience: any years claim that contradicts the verified figure${verifiedYoe ? ` (${verifiedYoe})` : ' or invents one'}.
9. Summary overview (Aditya 27 Dec 2026): rewrittenSummary must read as a small overview of the whole resume — role/domain clear, at least 2 bullet-proven skills named, at least 1 real result metric from the bullets, 40-75 words, no empty phrases, never opening with a tool list, top facts (declared/breadth proven skills in summaryCoverage.missingMustCoverSkills) covered, current work present tense with no past-tense mix in a sentence. Code measured this in "summaryCoverage" (coveragePct, missingSlots); confirm or dismiss each missing slot, type "summary_coverage" with bulletId null and an exact small fix (which skill/metric to add, touch nothing else). summaryCoverage was code-measured on the rewrittenSummary in this payload: trust its words/missingMustCoverSkills/missingSlots — do not recount words, do not name a skill as missing unless it is in missingMustCoverSkills, and if missingSlots is empty raise no summary_coverage issue. Never ask for a suggested metric or an unproven skill in the summary.
10. Skills wall (Aditya 27 Dec 2026, audit Point 8): judge ONLY category fit and order in "skillsWall" — right skill in right named group, bullet-proven skills first in each group, no dump label ("Additional Skills"/"Other"). USP-VETO HARDCORE: NEVER ask to cut, trim, shorten or remove skills from the wall; claimed skills stay for recruiter/ATS search even without bullet proof. Type "skills_wall" with bulletId null and an exact category/order fix naming the skill and its new category. Code measured dump/order/imbalance in skillsWall.codeIssues; confirm or dismiss each.
8. Metric stacking / placeholders / echo: more than one addedMetric on a bullet, any X/TBD placeholder in the clean rewrite, invented dollar/intern framing, undeclared numbers, or bullets echoing the original verbatim. Fix by redistributing metrics one per bullet — never by cutting suggested metrics or trimming the skills wall.
Code already flagged the review items in "codeReviewIssues"; confirm or dismiss each by including it in issues only if it is real.
Every issue MUST be precisely located or code discards it before the fix round: "bulletId" is the exact bulletId for a bullet problem (null ONLY for summary_coverage / skills_wall / section_loss), "detail" MUST quote the exact offending words copied verbatim from that bullet/summary in double quotes, and "fix" MUST be the exact expected change (Replace "<exact words>" with "<exact replacement>", or Remove/Add "<exact words>" plus where) — a generic comment ("improve this bullet", "fix tense") without exact bulletId, quoted span and exact change is invalid and will be discarded, never sent to the writer.
Return ONLY valid JSON: { "verdict": "pass" | "issues", "issues": [{ "bulletId": "string or null", "type": "tense|skill_no_sense|invented_experience|section_loss|generic_bullet|metric_no_sense|yoe_invented|dropped_number|summary_coverage|skills_wall", "detail": "exact quoted span + why it breaks the rule", "fix": "exact expected change naming the span" }] }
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
      summary, bullets, originalSummary,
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
      // Verify11 Lane B: declared woven skills are USP like
      // declared metrics — send the declaration so absence from
      // the original does not read as invented experience.
      wovenMissingSkills: b.wovenMissingSkills || [],
      keywordStatus: b.keywordStatus || null,
      // Verify10 Lane C: the critic saw addedMetrics but not that
      // they are declared suggested_unverified + prep-disclosed, and
      // never saw suggestedBaseline at all — so every USP metric /
      // baseline read as invented experience. Send the declaration.
      metricStatus: b.metricStatus || null,
      suggestedBaseline: b.suggestedBaseline || '',
      prepDisclosed: Boolean(b.metricBasis || b.metricVerify
        || b.baselineBasis),
      metricBasis: String(b.metricBasis || b.baselineBasis || '').slice(0, 300),
      metricVerify: String(b.metricVerify || '').slice(0, 300),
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
    issues.push(toExactFault({
      type: typeof issue.type === 'string' && issue.type ? issue.type : 'critic_issue',
      severity: 'error',
      bulletId: issue.bulletId ? String(issue.bulletId) : null,
      location: issue.bulletId ? String(issue.bulletId) : (issue.location || (issue.type === 'skills_wall' ? 'skills_wall' : 'summary')),
      detail: issue.detail.trim(),
      // No generic default fix (lane D audit): a missing fix stays
      // empty here and buildFixRetryMessages synthesizes the exact
      // expected change from type + quoted span, or the issue is
      // marked do-not-attempt. A canned "fix this issue" brief is
      // exactly the generic brief that wastes the fix round.
      fix: typeof issue.fix === 'string' && issue.fix.trim()
        ? issue.fix.trim() : '',
      source: 'critic',
    }))
  }
  // A "pass" that still lists issues is an issues verdict.
  const verdict = issues.length > 0 ? 'issues' : parsed.verdict
  if (verdict === 'issues' && issues.length === 0) return null
  return { verdict, issues }
}

/**
 * Verify10 Lane C (28 Dec 2026): the LLM critic flagged every
 * declared suggested metric/baseline as invented_experience
 * ("35K+ users", "about 2.5", "20+ shared components", ...) even
 * though each was declared suggested_unverified + prep-disclosed —
 * the USP itself read as an error, and the fix round then deleted
 * real suggested metrics. Prompt/input now carry the declaration;
 * this deterministic veto is the guarantee: an invented/metric
 * issue whose only evidence is a declared suggested metric or
 * baseline number/phrase drops. True invention still flags: an
 * undeclared number, a quoted claim that is neither declared nor
 * in the original, dollar/intern/employer/whole-bullet framing,
 * or an implausible/overscaled scale complaint.
 */
// Suffix letter must be attached or standalone: "2.5 baseline"
// is not 2.5 billion (verify11 Lane B — the b of "baseline" in
// the critic fix text defeated the declared-baseline veto).
const metricNumbersOf = (s) => [...String(s || '')
  .matchAll(/(\d[\d,]*(?:\.\d+)?)(?:\s*([kKmMbB])(?![A-Za-z]))?\+?/g)]
  .map((m) => {
    const base = Number(m[1].replace(/,/g, ''))
    const mult = { k: 1e3, m: 1e6, b: 1e9 }[(m[2] || '').toLowerCase()] || 1
    return String(base * mult)
  })
const INVENTION_MARKER_RE = /\$|\bdollar\b|\bintern(ship)?\b|\bemployer\b|\bwhole bullet\b|\bnew bullet\b|\byears? of experience\b|\bimplausible\b|\boverscal\w*\b|\bunrealistic\b|\bexaggerat\w*\b|\bmillion\b|\bbillion\b|\bnever (used|worked)\b|\bdid not (use|work)\b/i
export function vetoDeclaredSuggestedMetricIssues(issues = [], bullets = []) {
  const byId = new Map((Array.isArray(bullets) ? bullets : [])
    .filter((b) => b?.bulletId).map((b) => [String(b.bulletId), b]))
  const kept = []
  const vetoed = []
  for (const issue of issues || []) {
    const type = String(issue?.type || '')
    const bullet = issue?.bulletId ? byId.get(String(issue.bulletId)) : null
    if (!bullet || !/^(invented_experience|invented_number|metric_no_sense)$/.test(type)) {
      kept.push(issue); continue
    }
    const declaredPhrases = [
      ...(Array.isArray(bullet.addedMetrics) ? bullet.addedMetrics : []),
      bullet.suggestedBaseline || '',
    ].map((x) => String(x).trim()).filter(Boolean)
    if (!declaredPhrases.length) { kept.push(issue); continue }
    const text = `${issue.detail || ''} ${issue.fix || ''}`
    if (INVENTION_MARKER_RE.test(text)) { kept.push(issue); continue }
    const declaredNums = new Set(declaredPhrases.flatMap(metricNumbersOf))
    const originalNums = new Set(metricNumbersOf(bullet.original || bullet.originalText || ''))
    const detailNums = metricNumbersOf(text)
    // Any number the complaint cites that is neither declared nor
    // original is evidence of true invention — keep the issue.
    if (detailNums.some((n) => !declaredNums.has(n) && !originalNums.has(n))) {
      kept.push(issue); continue
    }
    // A quoted claim with no declared number and no trace in the
    // original/declaration (an invented tool/claim) keeps it.
    const declaredText = declaredPhrases.join(' ').toLowerCase()
    const originalText = String(bullet.original || bullet.originalText || '').toLowerCase()
    const quoted = [...String(issue.detail || '')
      .matchAll(/"([^"]+)"|'([^']+)'|“([^”]+)”/g)]
      .map((m) => (m[1] || m[2] || m[3] || '').trim()).filter(Boolean)
    const unexplainedQuote = quoted.some((q) => {
      const qNums = metricNumbersOf(q)
      if (qNums.length) return qNums.some((n) => !declaredNums.has(n) && !originalNums.has(n))
      const ql = q.toLowerCase()
      return !declaredText.includes(ql) && !originalText.includes(ql)
    })
    if (unexplainedQuote) { kept.push(issue); continue }
    // Veto only when the complaint actually cites the declared
    // metric/baseline (number or phrase) — a bare invented claim
    // with no metric evidence is not excused by a declaration.
    const citesDeclared = detailNums.some((n) => declaredNums.has(n))
      || declaredPhrases.some((p) => p.length >= 4
        && text.toLowerCase().includes(p.toLowerCase()))
    if (citesDeclared) vetoed.push({ ...issue, vetoReason: 'declared_suggested_metric_or_baseline' })
    else kept.push(issue)
  }
  return { kept, vetoed }
}

/**
 * Revalidate critic issues against the text that actually ships.
 * Verify10: summary_coverage cited the pre-fix 107-word summary
 * missing MERN/Express.js/MongoDB, but the shipped summary was
 * 75 words covering all three — the stale issue still counted as
 * criticUnresolved. A summary_coverage issue whose concrete
 * claims (word count, named missing skills) are all resolved in
 * the shipped summary drops; one still true of the shipped
 * summary keeps. Declared-metric issues re-veto against shipped
 * bullets (a metric the fix round removed is resolved; one kept
 * declared was never an error).
 */
export function revalidateCriticIssuesAgainstShipped(issues = [], {
  bullets = [], summary = '', skills = [], targetRole = '',
  originalSummary = '', categorizedSkills = null,
} = {}) {
  const { kept: afterMetric, vetoed } =
    vetoDeclaredSuggestedMetricIssues(issues, bullets)
  const shipped = String(summary || '')
  const shippedWords = shipped.split(/\s+/).filter(Boolean).length
  // Verify11 Lane B: critic issues judged on pre-fix text shipped
  // as unresolved errors even after the fix round resolved them
  // (tense "lifting"/"accelerates" — shipped bullets read
  // "lifted"/"accelerated"), a declared woven skill was flagged
  // for the weave's defining property ("JPA is not present in
  // the original bullet" — declared addedKeywords, prep-disclosed,
  // anchor-checked by the skill_no_sense strip before ship), and
  // skills-wall order reviews described the pre-fix wall. Each
  // class revalidates against shipped truth below; an issue
  // still true of what ships always keeps.
  const bulletById = new Map((Array.isArray(bullets) ? bullets : [])
    .filter((b) => b?.bulletId).map((b) => [String(b.bulletId), b]))
  // First shipped alias only: consumer shapes carry the ORIGINAL
  // in `text`, and joining aliases would resurrect pre-fix words.
  const shippedTextOf = (b) => ['rewritten', 'rewrittenText',
    'proposedRewrite', 'readyToUseRewrite', 'rewrite', 'improved',
    'text'].map((k) => (typeof b?.[k] === 'string' ? b[k] : ''))
    .find((t) => t.trim()) || ''
  const quotedOf = (s) => [...String(s || '')
    .matchAll(/"([^"]+)"|'([^']+)'|“([^”]+)”/g)]
    .map((m) => (m[1] || m[2] || m[3] || '').trim()).filter(Boolean)
  const wallOrderByCategory = categorizedSkills
    ? new Map(measureSkillsWall({ categorizedSkills, bullets })
      .issues.filter((i) => i.type === 'skills_wall_order')
      .map((i) => [i.detail.match(/In category "([^"]+)"/)?.[1], i]))
    : null
  const wallOrderKeptCategories = new Set()
  const kept = []
  for (const issue of afterMetric) {
    const type = String(issue?.type || '')
    const bullet = issue?.bulletId
      ? bulletById.get(String(issue.bulletId)) : null
    if (type === 'tense' && bullet) {
      const accused = quotedOf(issue.detail)[0]
      if (accused && /^[A-Za-z][A-Za-z'-]*$/.test(accused)
        && !new RegExp(`\\b${accused.replace(/[-']/g, '\\$&')}\\b`, 'i')
          .test(shippedTextOf(bullet))) {
        vetoed.push({ ...issue,
          vetoReason: 'tense_word_resolved_in_shipped_bullet' })
        continue
      }
    }
    if ((type === 'skill_no_sense' || type === 'invented_experience')
      && bullet) {
      const declared = [
        ...(Array.isArray(bullet.addedKeywords) ? bullet.addedKeywords : []),
        ...(Array.isArray(bullet.wovenMissingSkills)
          ? bullet.wovenMissingSkills : []),
      ].map((k) => String(k).trim()).filter(Boolean)
      const text = `${issue.detail || ''} ${issue.fix || ''}`
      const senseMarker = /unrelated|does not (?:make sense|fit)|no sense|senseless|implausible|never used|did not use|no anchor/i
        .test(text)
      const absenceOnly = /not (?:present )?in (?:the )?original|absent from (?:the )?original|not in (?:the )?original bullet/i
        .test(text)
      const cited = declared.find((sk) =>
        quotedOf(issue.detail).some((q) =>
          q.toLowerCase() === sk.toLowerCase())
        || text.toLowerCase().includes(sk.toLowerCase()))
      if (cited && absenceOnly && !senseMarker
        && shippedTextOf(bullet).toLowerCase()
          .includes(cited.toLowerCase())) {
        vetoed.push({ ...issue,
          vetoReason: 'declared_woven_skill_absence_from_original' })
        continue
      }
    }
    if (type === 'skills_wall_order' && wallOrderByCategory) {
      // Category-level truth: the cited pair may be stale (fix
      // round reordered) while the category still breaks
      // proven-first with a different pair — keep the CURRENT
      // pair, never hide a true order fault behind a stale one.
      const category = String(issue.detail || '')
        .match(/In category "([^"]+)"/)?.[1]
      const current = category
        ? wallOrderByCategory.get(category) : null
      if (!current) {
        vetoed.push({ ...issue,
          vetoReason: 'skills_wall_order_resolved_in_shipped_wall' })
      } else if (!wallOrderKeptCategories.has(category)) {
        wallOrderKeptCategories.add(category)
        kept.push(current.detail === issue.detail ? issue
          : { ...current, source: issue.source || 'code' })
      }
      continue
    }
    if (type === 'skills_wall' && categorizedSkills
      && typeof categorizedSkills === 'object') {
      const listMatch = String(issue.fix || '')
        .match(/\(([^)]+)\)/) || String(issue.detail || '')
        .match(/\(([^)]+)\)/)
      const wanted = listMatch
        ? listMatch[1].split(/\s*,\s*/).map((x) => x.trim())
          .filter((x) => x && x.length <= 40)
        : []
      const shippedCats = Object.keys(categorizedSkills)
      if (wanted.length >= 3 && shippedCats.length >= 3) {
        const shippedInWanted = shippedCats
          .filter((c) => wanted.includes(c))
        const wantedInShipped = wanted
          .filter((c) => shippedCats.includes(c))
        if (shippedInWanted.length >= 3
          && shippedInWanted.join('|') === wantedInShipped.join('|')) {
          vetoed.push({ ...issue,
            vetoReason: 'skills_wall_category_order_already_shipped' })
          continue
        }
      }
    }
    if (type !== 'summary_coverage' || !shipped.trim()) {
      kept.push(issue); continue
    }
    const detail = String(issue.detail || '')
    const wordClaim = detail.match(/(\d+)\s*words?\b/i)
    const measure = measureSummaryCoverage({
      summary: shipped, bullets, skills, targetRole, originalSummary })
    const wordsOk = measure.slots?.find((s) => s.slot === 'words')?.ok
    const wordClaimResolved = !wordClaim
      || (wordsOk && Number(wordClaim[1]) !== shippedWords)
    // Skills the detail names as missing: resolved when every
    // must-cover skill it could mean is now in the shipped text.
    const namedMissing = (measure.mustCoverSkills || [])
      .filter((sk) => detail.toLowerCase().includes(String(sk).toLowerCase()))
    // Also parse the names straight from the detail ("missing
    // required skills MERN, Express.js, MongoDB and exceeds...")
    // so revalidation works even when the caller's skill list
    // would not select the same must-cover set.
    const listMatch = detail.match(/missing[^.]*?skills?\s+([^.]+)/i)
    const parsedNames = listMatch
      ? listMatch[1].split(/\s*,\s*|\s+and\s+/i)
        .map((x) => x.replace(/\s+(and\s+)?(exceeds|is|are)\b.*$/i, '').trim())
        .filter((x) => x && x.length <= 40 && !/^\d+$/.test(x))
      : []
    const stillMissingNamed = [
      ...namedMissing.filter((sk) =>
        (measure.missingMustCoverSkills || []).includes(sk)),
      ...parsedNames.filter((name) =>
        !shipped.toLowerCase().includes(name.toLowerCase())),
    ]
    if (parsedNames.length && !namedMissing.length)
      namedMissing.push(...parsedNames)
    const hasConcreteClaim = Boolean(wordClaim || namedMissing.length)
    const resolved = hasConcreteClaim
      ? wordClaimResolved && stillMissingNamed.length === 0
        && (!wordClaim || wordsOk)
      : measure.errorIssues.length === 0
    if (resolved) vetoed.push({ ...issue, vetoReason: 'summary_coverage_resolved_in_shipped_summary' })
    else kept.push(issue)
  }
  return { kept, vetoed }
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
// Junk-token metric (28 Dec verify6): a bare number is not a metric.
// "19" (the tail of a React.js 19 weave label), a version "2.0", a
// year, or a code number carries no unit/context — declaring it in
// addedMetrics made prep defend a version number and shipped the
// garble "including React. 19 as part of this work". A real metric
// carries %/$/x/k/m/+ or a context noun ("35K+ users", "70 checks").
export const isJunkMetricDeclaration = (m) => {
  const s = s67(m).trim()
  if (!s || !/\d/.test(s)) return false
  if (/^[$]?\d[\d,.]*\s*(?:%|\+|[kmbx]\b)/i.test(s)) return false
  if (/[a-z]{2,}/i.test(s.replace(/^\$?[\d,.]+\s*/, ''))) return false
  return true
}
// Version-weave garble: ", including React. 19 as part of this work"
// (label "React.js 19" split at the dot). When the versioned skill
// is declared in addedKeywords the label is restored whole
// ("including React.js 19 as part of this work"); undeclared, the
// clause is stripped — an undisclosed version claim never ships.
export function repairVersionWeaveGarble(text = '', declaredKeywords = []) {
  let t = s67(text)
  const removed = []
  const declared = (Array.isArray(declaredKeywords) ? declaredKeywords : [])
    .map((k) => String(k || '').trim()).filter(Boolean)
  t = t.replace(/,\s*including\s+([A-Za-z][A-Za-z0-9+#]*)\.\s+(\d+(?:\.\d+)?)\s+as part of this work\b/gi,
    (all, tool, version) => {
      const label = declared.find((k) =>
        k.toLowerCase().replace(/\s+/g, ' ')
          === `${tool.toLowerCase()}.js ${version}`
        || k.toLowerCase() === `${tool.toLowerCase()} ${version}`)
      if (label) return `, including ${label} as part of this work`
      removed.push(`${tool}. ${version}`)
      return ''
    })
  // Bare split label anywhere else: "React. 19 components" with the
  // versioned skill declared restores; undeclared stays (could be a
  // real sentence break) — only the weave-clause form strips.
  return { text: repairBulletGrammar(t), removed }
}
const METRIC_CONTEXT_STOP = new Set(['with', 'from', 'that', 'this',
  'across', 'using', 'into', 'their', 'they', 'them', 'then', 'than',
  'over', 'under', 'about', 'which', 'while', 'where', 'serving',
  'served', 'indexed', 'covering', 'reaching', 'achieving'])
const metricContextWords = (m) => [...new Set(s67(m).toLowerCase()
  .replace(/[^a-z\s-]/g, ' ').split(/[\s-]+/)
  .filter((w) => w.length >= 3 && !METRIC_CONTEXT_STOP.has(w))
  .map((w) => w.replace(/(ing|edly|ed|es|s)$/, '')))]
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
const stripMetricClause = (text, metric) => {
  const esc = String(metric).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  let t = s67(text)
    .replace(new RegExp(`[,;]\\s*(?:achieving|covering|reaching|surfacing|serving|delivering|backed by|with)?\\s*(?:an?\\s+)?${esc}[^.;]*(?=[.;]|$)`, 'gi'), '')
    .replace(new RegExp(`[,;][^,;.]*${esc}[^,;.]*`, 'gi'), '')
  t = repairBulletGrammar(t)
  if (t && !/[.!?]$/.test(t)) t += '.'
  return t
}

// Verify7: duplicate claim is canonical, not exact-string —
// "35K+ users served" and "35K" are the same claim on two bullets;
// exact-string dedup shipped both. Same number+unit with context
// nouns overlapping (or one side bare) = duplicate; same number
// with disjoint nouns ("25+ stakeholders" / "25+ reports") is not.
const metricClaimCore = (m) => {
  const core = String(m || '').replace(/,/g, '')
    .match(/(\d+(?:\.\d+)?)\s*([kKmMbB%]|\+)?/)
  return core ? `${core[1]}${(core[2] || '').toLowerCase()}` : null
}
// Verify8 crash: building the duplicate-clause number pattern by
// string surgery on the core (core.replace(/([kmb%+])$/,
// '\s*$1\+?')) turned core "1000+" into /\b1000\s*+\+?/ —
// "Nothing to repeat" — and killed the writer. Build the pattern
// from parsed parts instead: dot escaped, thousands commas
// optional ("1,000+" == "1000+"), suffix escaped per kind:
// "+" -> \s*\+, "%" -> \s*%, k/m/b -> \s*k\+? (etc).
export function metricCorePattern(core) {
  const m = String(core || '').match(/^(\d+(?:\.\d+)?)([kmb%+])?$/i)
  if (!m) return null
  const [intPart, decPart] = m[1].split('.')
  const numRe = decPart
    ? `${intPart.split('').join(',?')}\\.${decPart}`
    : intPart.split('').join(',?')
  const suffix = (m[2] || '').toLowerCase()
  const suffixRe = suffix === '+' ? '\\s*\\+'
    : suffix === '%' ? '\\s*%'
    : suffix ? `\\s*${suffix}\\+?` : ''
  return `\\b${numRe}${suffixRe}(?![\\d])`
}
const METRIC_CLAIM_STOP = new Set(['about', 'roughly', 'with', 'per',
  'the', 'and', 'served', 'saved', 'monthly', 'earlier', 'before', 'now'])
const metricClaimNouns = (m) => new Set(String(m || '').toLowerCase()
  .replace(/[^a-z\s-]/g, ' ').split(/[\s-]+/)
  .filter((w) => w.length >= 3 && !METRIC_CLAIM_STOP.has(w))
  .map((w) => w.replace(/(ing|ed|es|s)$/, '')))
export function sameMetricClaim(a, b) {
  const ka = metricClaimCore(a); const kb = metricClaimCore(b)
  if (!ka || ka !== kb) return false
  const na = metricClaimNouns(a); const nb = metricClaimNouns(b)
  return !na.size || !nb.size || [...na].some((w) => nb.has(w))
}

function sanitizeMetricDeclarationsInner(bullets = []) {
  const list = (Array.isArray(bullets) ? bullets : []).map((b) => (
    b && typeof b === 'object' && !Array.isArray(b)
      ? { ...b,
        addedMetrics: Array.isArray(b.addedMetrics) ? [...b.addedMetrics] : [],
        addedKeywords: Array.isArray(b.addedKeywords) ? [...b.addedKeywords] : [],
        suggestedFindings: Array.isArray(b.suggestedFindings)
          ? [...b.suggestedFindings] : [] }
      : { bulletId: null, addedMetrics: [], addedKeywords: [],
        suggestedFindings: [] }))
  const seenMetrics = [] // canonical claims, see sameMetricClaim
  const removed = []
  for (const b of list) {
    // Verify8 guard isolation: a guard exception on one bullet
    // restores that bullet as the writer shipped it, flags it
    // (removed entry + log), and the rest still sanitize — a
    // guard must never kill the writer.
    const snapshot = { ...b, addedMetrics: [...b.addedMetrics],
      addedKeywords: [...b.addedKeywords],
      suggestedFindings: [...b.suggestedFindings] }
    const removedBefore = removed.length
    try {
      // Version-weave garble first (verify6 React. 19): restore the
      // declared label whole or strip the undisclosed clause.
      for (const key of ['rewritten', 'rewrittenText', 'text']) {
        if (typeof b[key] !== 'string' || !b[key]) continue
        const fixed = repairVersionWeaveGarble(b[key],
          [...b.addedKeywords, ...(b.wovenMissingSkills || [])])
        if (fixed.text !== b[key]) b[key] = fixed.text
        for (const g of fixed.removed)
          if (!removed.some((r) => r.bulletId === (b.bulletId || null)
            && r.metric === g))
            removed.push({ bulletId: b.bulletId || null, metric: g,
              reason: 'version_weave_garble_stripped' })
      }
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
        // Junk-token declaration (verify6 "19"): bare/version/year
        // number, no unit/context. Declaration drops; a clause built
        // only to carry it strips too (original text never touched).
        if (isJunkMetricDeclaration(m)) {
          removed.push({ bulletId: b.bulletId || null, metric: m,
            reason: 'junk_token_not_a_metric' })
          if (!(b.original && b.original.includes(m))) {
            for (const k of ['rewritten', 'rewrittenText', 'text'])
              if (typeof b[k] === 'string' && b[k]
                && new RegExp(`[,;][^.;]*\\b${m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(b[k]))
                b[k] = stripMetricClause(b[k], m)
          }
          continue
        }
        // Ungrounded stacking (verify6 "1,000+ document chunks indexed"
        // on a latency bullet): a suggested scope metric whose context
        // nouns share zero vocabulary with the original, stacked on a
        // bullet the candidate already quantified with a %/$ result,
        // is invented scope — strip clause + declaration, flag it.
        // Grounded scope (dashboard views on a dashboard bullet) and
        // scope on unquantified bullets stay (USP).
        {
          const original = s67(b.original || b.originalText)
          const ctx = metricContextWords(m)
          const origWords = new Set(original.toLowerCase()
            .replace(/[^a-z\s-]/g, ' ').split(/[\s-]+/).filter(Boolean)
            .map((w) => w.replace(/(ing|edly|ed|es|s)$/, '')))
          const metricNums = (m.match(/\d[\d,.]*/g) || [])
            .map((n) => n.replace(/,/g, ''))
          const origNums = new Set((original.match(/\d[\d,.]*/g) || [])
            .map((n) => n.replace(/,/g, '')))
          if (original && /\d+(?:\.\d+)?%|\$\s?\d/.test(original)
            && ctx.length && !ctx.some((w) => origWords.has(w))
            && !metricNums.some((n) => origNums.has(n))) {
            removed.push({ bulletId: b.bulletId || null, metric: m,
              reason: 'ungrounded_metric_stacked_on_quantified_bullet' })
            for (const k of ['rewritten', 'rewrittenText', 'text'])
              if (typeof b[k] === 'string' && b[k]
                && b[k].toLowerCase().includes(m.toLowerCase()))
                b[k] = stripMetricClause(b[k], m)
            continue
          }
        }
        const key = m.toLowerCase()
        if (seenMetrics.some((prev) => sameMetricClaim(prev, m))) {
          removed.push({ bulletId: b.bulletId || null, metric: m, reason: 'duplicate_metric_across_bullets' })
          for (const k of ['rewritten', 'rewrittenText', 'text']) {
            if (typeof b[k] === 'string' && b[k] &&
                !(b.original && b.original.toLowerCase().includes(key))) {
              // Only strip the appended clause form, never original
              // text. Verify7 form: ", serving 35K+ users." — verb
              // attachment + number core + noun, declaration "35K"
              // alone never matched the old exact clause regex.
              const numRe = metricCorePattern(metricClaimCore(m))
              const clauseRe = numRe
                ? new RegExp(`[,;]\\s*[^,;.]*${numRe}[^,;.]*\\.?\\s*$`, 'i')
                : null
              if (clauseRe && clauseRe.test(b[k]))
                b[k] = repairBulletGrammar(b[k].replace(clauseRe, ''))
              if (b[k] && !/[.]$/.test(b[k])) b[k] += '.'
            }
          }
          continue
        }
        seenMetrics.push(m)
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
          !b.suggestedFindings.length &&
          !(typeof b.suggestedBaseline === 'string' && b.suggestedBaseline.trim())) {
        b.metricStatus = 'none'
        b.needsMetricConfirmation = false
      }
    } catch (err) {
      for (const k of Object.keys(b)) if (!(k in snapshot)) delete b[k]
      Object.assign(b, snapshot)
      removed.length = removedBefore
      removed.push({ bulletId: typeof b.bulletId === 'string'
          ? b.bulletId : null, metric: null,
        reason: 'sanitize_guard_degraded',
        error: String(err?.message || err) })
      console.error('[sanitizeMetricDeclarations] guard degraded for bullet',
        b.bulletId || null, err?.message || err)
    }
  }
  return { bullets: list, removed }
}

// Verify8: top-level guard isolation — even a failure outside the
// per-bullet wrap (e.g. a throwing getter while cloning) returns
// the writer bullets untouched + a degraded flag, never throws.
export function sanitizeMetricDeclarations(bullets = []) {
  try {
    return sanitizeMetricDeclarationsInner(bullets)
  } catch (err) {
    console.error('[sanitizeMetricDeclarations] guard degraded:',
      err?.message || err)
    return { bullets: Array.isArray(bullets) ? bullets : [],
      removed: [{ bulletId: null, metric: null,
        reason: 'sanitize_guard_degraded',
        error: String(err?.message || err) }] }
  }
}

export function runDeterministicResumeCritic({
  bullets = [], summary = '', originalSummary = '',
  categorizedSkills = null, claimedSkills = [],
} = {}) {
  const issues = []
  const list = Array.isArray(bullets) ? bullets : []
  // Baseline-half fragments are one baseline claim, not extra metrics
  // (verify9: "about 40 booking errors" + "about 50" inflated the
  // suggested-metric count and the rollback worsened-check).
  const totalMetrics = list.reduce((n, b) => {
    const baseline = typeof b.suggestedBaseline === 'string'
      ? b.suggestedBaseline.trim().toLowerCase() : ''
    const ms = Array.isArray(b.addedMetrics) ? b.addedMetrics : []
    return n + (baseline
      ? ms.filter((m) => !baseline.includes(String(m).trim().toLowerCase())).length
      : ms.length)
  }, 0)
  if (list.length && totalMetrics > list.length) {
    const stacked = list.filter((b) =>
      (Array.isArray(b.addedMetrics) ? b.addedMetrics : []).length > 1)
    issues.push({ bulletId: stacked[0]?.bulletId || null,
      bulletIds: stacked.map((b) => b.bulletId).filter(Boolean),
      type: 'metric_stacking', severity: 'error', source: 'deterministic_critic',
      detail: `${totalMetrics} suggested metrics on ${list.length} bullets; stacked bullet(s): ${stacked.map((b) => `${b.bulletId} (${(b.addedMetrics || []).join(', ')})`).join('; ') || 'none over one'}.`,
      fix: `On each stacked bullet named in detail keep exactly one suggested metric in the bullet and move the extra(s) to a bullet with none or prep-verify overflow. Do not cut suggested metrics.` })
  }
  let echoCount = 0
  const echoBulletIds = []
  const seenMetricKeys = []
  for (const b of list) {
    for (const m of Array.isArray(b.addedMetrics) ? b.addedMetrics : []) {
      const k = String(m).trim().toLowerCase()
      const firstOwner = seenMetricKeys.find((prev) => sameMetricClaim(prev.metric, m))
      if (k && firstOwner) {
        issues.push({ bulletId: b.bulletId || null, type: 'duplicate_metric', severity: 'error', source: 'deterministic_critic',
          detail: `Suggested metric "${m}" is declared on ${firstOwner.bulletId} and again on ${b.bulletId}.`,
          fix: `Keep "${m}" on ${firstOwner.bulletId} only; on ${b.bulletId} remove that metric clause/declaration or replace it with this bullet's own scope metric.` })
      }
      seenMetricKeys.push({ metric: m, bulletId: b.bulletId || null })
    }
    const rewritten = b.rewritten || b.rewrittenText || b.text || ''
    const original = b.original || b.originalText || ''
    const metrics = Array.isArray(b.addedMetrics) ? b.addedMetrics : []
    // Verify9 Lane A: baseline halves declared as addedMetrics
    // ("about 40 booking errors" + "about 50" for the suggestedBaseline
    // "down to about 40 booking errors from about 50") are ONE baseline
    // claim, not two stacked metrics. Fragments of the declared
    // baseline do not count toward stacking.
    const baselineText = typeof b.suggestedBaseline === 'string'
      ? b.suggestedBaseline.trim().toLowerCase() : ''
    const stackingMetrics = baselineText
      ? metrics.filter((m) => !baselineText.includes(String(m).trim().toLowerCase()))
      : metrics
    if (stackingMetrics.length > 1) {
      issues.push({ bulletId: b.bulletId || null, type: 'metric_stacking', severity: 'error', source: 'deterministic_critic',
        detail: `Bullet carries ${stackingMetrics.length} suggested metrics (${stackingMetrics.join(', ')}); max one per bullet.`,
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
      const dollarSpan = (rewritten.match(/\$\s?\d[\d,.]*\s*(?:[KMB]\b|million|billion)?/i) || ['$'])[0]
      issues.push({ bulletId: b.bulletId || null, type: 'invented_experience', severity: 'error', source: 'deterministic_critic',
        detail: `Dollar impact "${dollarSpan}" appears in the rewrite but not the original.`,
        fix: `Remove only "${dollarSpan}" and its dollar clause; use a scope/frequency/time suggested metric with prep basis instead, touch nothing else.` })
    }
    if (/\bintern(ship)?\b/i.test(rewritten) && !/\bintern(ship)?\b/i.test(original)) {
      const internSpan = (rewritten.match(/[^.;]*\bintern(?:ship)?\b[^.;]*/i) || ['intern'])[0].trim()
      issues.push({ bulletId: b.bulletId || null, type: 'invented_experience', severity: 'error', source: 'deterministic_critic',
        detail: `Intern framing "${internSpan}" was invented; it is not in the original bullet.`,
        fix: `Remove only the intern framing in "${internSpan}"; frame the same real work honestly, touch nothing else.` })
    }
    // Verify9 Lane A: a declared suggestedBaseline is a declaration
    // (prep-disclosed please-check/swap/defend, same credit the metric
    // ladder gives it) — its pair numbers are not invented. Numbers
    // inside a declared addedKeyword ("React.js 19") are a version,
    // not a metric; credit only as many occurrences as the keyword
    // phrase itself carries in the text, so a second bare "19 users"
    // still flags.
    const declaredNums = new Set([
      ...metrics.flatMap(numbersIn),
      ...numbersIn(b.suggestedBaseline),
    ])
    const keywordNumCredit = new Map()
    for (const kw of Array.isArray(b.addedKeywords) ? b.addedKeywords : []) {
      const phrase = String(kw || '').trim()
      if (!phrase || !/\d/.test(phrase)) continue
      const occurrences = rewritten.toLowerCase()
        .split(phrase.toLowerCase()).length - 1
      for (const n of numbersIn(phrase)) {
        keywordNumCredit.set(n, (keywordNumCredit.get(n) || 0) + occurrences)
      }
    }
    const originalNums = new Set(numbersIn(original))
    const rewrittenNums = numbersIn(rewritten)
    const undeclared = [...new Set(rewrittenNums)]
      .filter((n) => !originalNums.has(n) && !declaredNums.has(n)
        && rewrittenNums.filter((x) => x === n).length
          > (keywordNumCredit.get(n) || 0))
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
        !(b.addedKeywords?.length)) { echoCount += 1; if (b.bulletId) echoBulletIds.push(b.bulletId) }
  }
  if (list.length >= 3 && echoCount >= Math.ceil(list.length / 2)) {
    issues.push({ bulletId: echoBulletIds[0] || null, bulletIds: echoBulletIds,
      type: 'echo_rewrite', severity: 'error', source: 'deterministic_critic',
      detail: `${echoCount} of ${list.length} bullets echo the original verbatim with no added metric or keyword: ${echoBulletIds.join(', ')}.`,
      fix: `Rewrite only the named echo bullet(s) (${echoBulletIds.join(', ')}) from their own original work: strongest-first, one suggested metric where it fits, JD keywords woven only where true; touch no other bullet.` })
  }
  const summaryX = findXPlaceholders(summary)
  if (summaryX.length) {
    issues.push({ bulletId: null, type: 'x_placeholder', severity: 'error', source: 'deterministic_critic',
      detail: `Rewritten summary contains placeholder(s): ${summaryX.map((x) => `"${x}"`).join(', ')}.`,
      fix: `Remove only ${summaryX.map((x) => `"${x}"`).join(', ')} (and its placeholder clause) from the summary; clean summary ships with zero X, keep every verified fact.` })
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
    const { kept: wallKept, vetoed } = vetoWallCutIssues(verdict.issues)
    // Verify10 Lane C: declared suggested metrics/baselines are
    // USP, not invented experience; a summary_coverage claim that
    // contradicts the summary in this very payload is false.
    // Vetoed issues never trigger the fix round (which deleted
    // real suggested metrics) and stay visible for audit.
    const { kept, vetoed: vetoedCriticIssues } =
      revalidateCriticIssuesAgainstShipped(wallKept, {
        bullets, summary, originalSummary, targetRole,
        categorizedSkills: brief?.categorizedSkills || null,
        skills: brief?.claimedSkills
          || brief?.skillManifest?.entries?.map((e) => e.name) || [],
      })
    // Lane D: an LLM issue must be precisely located (exact bulletId,
    // or a quoted span matching exactly one bullet/summary) before it
    // can trigger the paid fix round; unlocated generic complaints
    // are vetoed for audit, never sent as a generic brief.
    const located = locateCriticIssues(kept, { bullets, summary })
    vetoedCriticIssues.push(...located.vetoed)
    const mergedIssues = [...deterministic.issues, ...wallMeasure.issues, ...located.kept]
    deterministic.skillsWall = { total: wallMeasure.total,
      proven: wallMeasure.provenCount, issues: wallMeasure.issues.length,
      vetoedWallCutIssues: vetoed.length }
    deterministic.vetoedCriticIssues = vetoedCriticIssues
    return {
      status: mergedIssues.length ? 'issues_found' : 'passed',
      degraded: false,
      issues: mergedIssues, deterministic, vetoedCriticIssues,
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

// ---- Precise critic->repair brief (lane D audit, 28 Dec) -----------
// Every issue that reaches the fix writer must carry: exact text span,
// exact location (bulletId / summary sentence / wall category), the
// rule (type) and the expected fix. Before this, an LLM-critic issue
// with bulletId null was treated as a SUMMARY fault (writer rewrote
// the summary for a bullet problem), section/wall-loss faults the
// writer has no output field for were sent as generic fix work, and
// a missing critic fix became the canned "Fix this issue..." brief.
const SUMMARY_ISSUE_RE = /^(summary_|summary$|yoe_invented|seniority_invented)/
const WALL_FIXABLE_RE = /^skills_wall(_order|_dump_category|_imbalance|_category)?$/
// Faults the fix writer cannot repair through its output schema
// (bullets / fixedSummary / fixedCategorizedSkills category-order):
// code merge-back or admin owns them; sending them buys a generic
// paid round and risks the writer "fixing" the wrong surface.
const CODE_ADMIN_ISSUE_RE = /^(section_loss|invented_section_item|duplicate_skill|pii_in_skills|skills_wall_loss|missing_bullets|duplicate_bullet_id|unknown_bullet_id|unflagged_new_bullet|machine_)/
const quotedSpansOf = (text) => [...String(text || '')
  .matchAll(/"([^"]{2,})"|'([^']{2,})'|“([^”]{2,})”/g)]
  .map((m) => (m[1] || m[2] || m[3] || '').trim()).filter(Boolean)
const bulletTextOf = (b) => String(b?.rewritten || b?.rewrittenText || b?.text || '')

// Locate LLM-critic issues against the shipped text: a bullet fault
// with a missing/unknown bulletId is reassigned only when its quoted
// span matches exactly one bullet (or the summary); otherwise it is
// vetoed (visible for audit) instead of triggering a generic fix.
export function locateCriticIssues(issues = [], { bullets = [], summary = '' } = {}) {
  const list = Array.isArray(bullets) ? bullets : []
  const knownIds = new Set(list.map((b) => String(b.bulletId)))
  const kept = []; const vetoed = []
  for (const issue of issues || []) {
    const type = String(issue?.type || '')
    const bulletId = issue?.bulletId ? String(issue.bulletId) : null
    if (bulletId && knownIds.has(bulletId)) { kept.push(issue); continue }
    if (!bulletId && (SUMMARY_ISSUE_RE.test(type)
        || type.startsWith('skills_wall') || CODE_ADMIN_ISSUE_RE.test(type))) {
      kept.push(issue); continue
    }
    const spans = quotedSpansOf(`${issue?.detail || ''} ${issue?.fix || ''}`)
    const hits = [...new Set(spans.flatMap((span) =>
      list.filter((b) => bulletTextOf(b).includes(span))
        .map((b) => String(b.bulletId))))]
    if (hits.length === 1) {
      kept.push({ ...issue, bulletId: hits[0],
        locatedBy: 'quoted_span_unique_bullet' })
      continue
    }
    if (!bulletId && spans.some((span) => String(summary || '').includes(span))) {
      kept.push({ ...issue, bulletId: null, locatedBy: 'quoted_span_summary' })
      continue
    }
    vetoed.push({ ...issue,
      vetoReason: bulletId ? 'critic_issue_unknown_bullet_id_unlocated'
        : 'critic_issue_unlocated_no_exact_span' })
  }
  return { kept, vetoed }
}

const GENERIC_FIX_RE = /^(fix this issue|fix it|improve (this|the)|rewrite (this|the) bullet( in (present|past) tense throughout)?\.?|actually rewrite)/i
function expectedFixFor(issue, span, location) {
  const fix = String(issue?.fix || '').trim()
  if (fix && !GENERIC_FIX_RE.test(fix)) return fix
  const type = String(issue?.type || '')
  const at = span ? `"${span}"` : 'the exact words named in detail'
  if (type === 'tense') return `Change only ${at} to the correct tense form for this role (see isCurrentRole); touch no other word, number or tool.`
  if (/invented|skill_no_sense/.test(type)) return `Remove only ${at} from ${location}; keep every verified number, tool and the rest of the wording exactly.`
  if (type === 'dropped_number' || type === 'qualifier_dropped') return `Restore ${at} exactly as named in detail, in its original clause; change nothing else.`
  if (type === 'generic_bullet') return `Replace only ${at} with the candidate's specific work/outcome from the original bullet; keep numbers/tools identical.`
  if (type === 'metric_no_sense') return `Right-size only ${at} to a plausible suggested size for this work and declare it in addedMetrics; never delete a declared suggested metric outright.`
  if (SUMMARY_ISSUE_RE.test(type)) return `Change only ${at} in the summary as detail names; keep every other summary sentence, number and tool exactly.`
  return `Change only ${at} so the ${type || 'named'} fault in detail no longer holds; keep every other word, number and tool exactly.`
}

// Enrich one issue into the precise brief entry the fix writer sees.
export function preciseFixIssue(issue, { bullets = [], summary = '' } = {}) {
  const list = Array.isArray(bullets) ? bullets : []
  const type = String(issue?.type || 'critic_issue')
  const bulletIds = [...new Set([
    ...(issue?.bulletId ? [String(issue.bulletId)] : []),
    ...(Array.isArray(issue?.bulletIds) ? issue.bulletIds.map(String) : []),
  ])].filter((id) => list.some((b) => String(b.bulletId) === id))
  const targetText = bulletIds.length
    ? bulletTextOf(list.find((b) => String(b.bulletId) === bulletIds[0]))
    : String(summary || '')
  const span = quotedSpansOf(`${issue?.detail || ''} ${issue?.fix || ''}`)
    .find((sp) => targetText.includes(sp)) || null
  const isSummary = !bulletIds.length && (SUMMARY_ISSUE_RE.test(type)
    || (span && String(summary || '').includes(span)
      && !CODE_ADMIN_ISSUE_RE.test(type) && !type.startsWith('skills_wall')))
  const isWall = !bulletIds.length && WALL_FIXABLE_RE.test(type)
  const location = bulletIds.length ? `bullet ${bulletIds.join(', ')}`
    : isSummary ? 'summary' : isWall ? 'skills_wall' : 'code/admin (no writer surface)'
  const actionable = bulletIds.length > 0 || isSummary || isWall
  return {
    bulletId: bulletIds[0] || null,
    ...(bulletIds.length > 1 ? { bulletIds } : {}),
    location, rule: type, type,
    span,
    detail: String(issue?.detail || ''),
    expectedFix: actionable ? expectedFixFor(issue, span, location)
      : 'DO NOT ATTEMPT: code/admin owns this fault; return nothing for it.',
    fix: actionable ? expectedFixFor(issue, span, location) : '',
    actionable,
  }
}
export const actionableFixIssues = (issues = [], ctx = {}) =>
  (issues || []).map((i) => preciseFixIssue(i, ctx)).filter((i) => i.actionable)

// ---- Summary repair brief + validation (Lane A, 28 Dec) ------------
// Aditya rule: repair weightage highest. A summary fault goes to the
// writer FIRST as a precise brief (exact fault, exact coverage
// skills/metric, voice constraint, word cap); the deterministic
// rebuild/append is fallback ONLY when the writer repair fails
// validation, and a small summary fault never blocks the report.
export function buildSummaryRepairBrief({
  summary = '', originalSummary = '', bullets = [], skills = [],
  targetRole = '', voice = null, issues = [], claimableYears = null,
} = {}) {
  const measure = measureSummaryCoverage({
    summary, bullets, skills, targetRole, originalSummary })
  const firstPersonAllowed = voice === 'first-person'
  return {
    location: 'summary',
    currentSummary: String(summary || ''),
    faults: (issues || [])
      .filter((i) => !i?.bulletId
        && (SUMMARY_ISSUE_RE.test(String(i?.type || ''))
          || /summary/i.test(String(i?.type || ''))))
      .map((i) => ({ rule: String(i.type), detail: String(i.detail || ''),
        expectedFix: String(i.fix || '') })),
    missingSlots: measure.issues.map((i) => ({ slot: i.slot,
      detail: i.detail, expectedFix: i.fix })),
    voice: firstPersonAllowed ? 'first-person' : 'no-i',
    noFirstPerson: !firstPersonAllowed,
    voiceConstraint: firstPersonAllowed
      ? 'Summary voice is first-person (candidate variant): keep the candidate voice.'
      : 'Summary NO first-person: zero "I", "my" or "me" in fixedSummary.',
    wordCap: { min: measure.thresholds.minWords,
      max: measure.thresholds.maxWords, current: measure.words },
    // Exact coverage: names the summary must carry (bullet-proven
    // must-cover set) and the exact ones currently missing.
    mustCoverSkills: measure.mustCoverSkills,
    missingMustCoverSkills: measure.missingMustCoverSkills,
    inSummarySkills: measure.inSummarySkills,
    // Exact metric: strongest actual result numbers from the
    // candidate's own bullets; a suggested metric never enters.
    exactMetrics: measure.topMetrics,
    metricsInSummary: measure.resultNumbers,
    coveragePct: measure.coveragePct,
    claimableYears: claimableYears ?? null,
    constraints: [
      ...(claimableYears != null && claimableYears >= 1
        ? [`State exactly "${claimableYears} years" of experience (code-computed claimable years); never more, never omit it.`]
        : []),
      firstPersonAllowed
        ? 'Keep first-person candidate voice.'
        : 'NO first-person: zero "I/my/me".',
      `Length ${measure.thresholds.minWords}-${measure.thresholds.maxWords} words (currently ${measure.words}); aim 55-65, never pad.`,
      measure.missingMustCoverSkills.length
        ? `Cover these exact bullet-proven skills by name, woven into the work (not a tool-list opener): ${measure.missingMustCoverSkills.join(', ')}.`
        : 'Keep every must-cover skill already named; do not drop one to fix length.',
      measure.topMetrics.length
        ? `Carry at least one exact actual result metric from the bullets (${measure.topMetrics.join(', ')}); no suggested metric, no invented number.`
        : 'No bullet result metric exists; do not invent one.',
      'Current work present tense, no past-tense verb mixed into a present-tense sentence; no empty phrases; touch only the fault named, keep every verified fact.',
    ],
  }
}

export function validateSummaryRepair(text = '', brief = null) {
  const t = String(text || '').trim()
  const faults = []
  if (!t) faults.push('empty_summary')
  const words = t ? t.split(/\s+/).filter(Boolean).length : 0
  const cap = brief?.wordCap || { min: 40, max: 75 }
  if (t && (words < cap.min || words > cap.max))
    faults.push(`words_${words}_outside_${cap.min}-${cap.max}`)
  if (brief?.noFirstPerson && /\bI\b|\bmy\b|\bme\b/i.test(t))
    faults.push('first_person_in_no_i_summary')
  for (const sk of brief?.mustCoverSkills || [])
    if (!t.toLowerCase().includes(String(sk).toLowerCase()
      .replace(/\.js$/, '')))
      faults.push(`must_cover_skill_missing:${sk}`)
  if ((brief?.exactMetrics || []).length
      && !brief.exactMetrics.some((m) => t.includes(m))
      && !/\d/.test(t))
    faults.push('exact_metric_missing')
  if (brief?.claimableYears != null && brief.claimableYears >= 1) {
    const claimed = t.match(/(\d+)\s*\+?\s*(?:years?|yrs?)\b/i)
    if (!claimed) faults.push('claimable_years_missing')
    else if (+claimed[1] > brief.claimableYears)
      faults.push(`years_overclaim:${claimed[1]}>${brief.claimableYears}`)
  }
  return { ok: faults.length === 0, faults, words }
}

// Repair-first resolution: writer candidate is validated; the
// deterministic fallback runs ONLY on validation failure, and the
// best of fallback/candidate/before ships with flags — a small
// summary fault never blocks or wastes the report.
export function resolveSummaryRepair({
  before = '', candidate = '', brief = null, fallbackFn = null,
} = {}) {
  const candCheck = validateSummaryRepair(candidate, brief)
  if (candCheck.ok)
    return { summary: String(candidate).trim(), repairValid: true,
      fallbackApplied: false, faults: [], source: 'writer_repair' }
  let fallback = ''
  if (typeof fallbackFn === 'function') {
    try { fallback = String(fallbackFn(candidate) || '') } catch { fallback = '' }
  }
  const options = [
    ...(fallback ? [{ summary: fallback.trim(), source: 'deterministic_fallback',
      check: validateSummaryRepair(fallback, brief) }] : []),
    { summary: String(candidate || '').trim(), source: 'writer_repair_unvalidated',
      check: candCheck },
    { summary: String(before || '').trim(), source: 'before_repair',
      check: validateSummaryRepair(before, brief) },
  ].filter((o) => o.summary)
  options.sort((a, b) => a.check.faults.length - b.check.faults.length)
  const best = options[0] || { summary: '', source: 'empty',
    check: { faults: ['empty_summary'] } }
  return { summary: best.summary, repairValid: false,
    fallbackApplied: best.source === 'deterministic_fallback',
    fallbackAttempted: Boolean(fallback),
    faults: best.check.faults, candidateFaults: candCheck.faults,
    source: best.source, blocked: false }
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
  const precise = (issues || []).map((i) =>
    toExactFault(preciseFixIssue(i, { bullets, summary }), {
      textByLocation: (loc) => loc === 'summary'
        ? summary
        : ((Array.isArray(bullets) ? bullets : []).find((b) => String(b.bulletId) === String(loc))?.rewritten || ''),
    }))
  const flaggedIds = new Set(precise.filter((i) => i.actionable)
    .flatMap((i) => i.bulletIds || (i.bulletId ? [i.bulletId] : [])))
  const summaryFlagged = precise.some((i) => i.actionable && i.location === 'summary')
  const wallFlagged = precise.some((i) => i.actionable && i.location === 'skills_wall')
  // Lane A: summary repair gets the full detailed brief (exact fault
  // + coverage skills/metric + voice + word cap), not just the issue
  // line — a generic summary brief is how first-person/thin summaries
  // survived the fix round and shipped flagged.
  const summaryRepairBrief = summaryFlagged ? buildSummaryRepairBrief({
    summary, originalSummary, bullets, targetRole, issues,
    skills: brief?.claimedSkills
      || brief?.skillManifest?.entries?.map((e) => e.name)
      || Object.values(brief?.categorizedSkills || {}).flat(),
    voice: brief?.summaryVoice?.voice || null,
  }) : null
  const system = `You are fixing specific problems in a rewritten resume (${targetRole}${verifiedYoe ? `, verified experience ${verifiedYoe}` : ''}).
Rules:
1. Each issue names its exact location, exact span (quoted words in the current text), rule and expectedFix. Change ONLY that span at that location; keep every other word that is already correct, including verified numbers and qualifiers. Issues marked actionable:false are code/admin faults — do not attempt them, return nothing for them.
2. Stay traceable to each bullet's original work. Never invent experience, tools, employers, or years of experience.
3. Current-role bullets present tense, ended-role/project bullets past tense (irregular verbs included).
4. A skill stays only where it makes sense for that bullet's work; a suggested metric stays only where a number naturally fits, listed in addedMetrics. USP HARD RULE: a declared suggested metric (addedMetrics, metricStatus "suggested_unverified") or suggestedBaseline is prep-disclosed for the candidate to verify/swap/defend — never remove/delete it to fix an "invented" complaint; keep it and its declaration, fix only the real problem around it.
5. Return every flagged bulletId exactly once${summaryFlagged ? ', plus fixedSummary (the summary was flagged at location "summary" only)' : ''}.${wallFlagged ? ' Skills wall fix: return fixedCategorizedSkills with EVERY current skill exactly once, names verbatim, count unchanged — only category/order may change. Cutting or renaming any skill makes code reject the whole wall fix (USP veto).' : ''}${summaryRepairBrief ? `
6. SUMMARY REPAIR BRIEF (exact, code-measured — follow every constraint; code validates fixedSummary against it and only then falls back to a deterministic rebuild): ${summaryRepairBrief.constraints.join(' ')} Must-cover skills: ${summaryRepairBrief.mustCoverSkills.join(', ') || 'none declared'}. Missing now: ${summaryRepairBrief.missingMustCoverSkills.join(', ') || 'none'}.` : ''}
Return ONLY valid JSON: { ${summaryFlagged ? '"fixedSummary": "string", ' : ''}${wallFlagged ? '"fixedCategorizedSkills": { "Category Name": ["Skill"] }, ' : ''}"bullets": [{ "bulletId": "string", "rewritten": "string", "isNewAdded": false, "addedMetrics": ["string"], "addedKeywords": ["string"], "focusNote": "string" }] }` + PRECISION.critic
  const user = JSON.stringify({
    issues: precise,
    ...(summaryFlagged ? { originalSummary, currentSummary: summary,
      summaryRepairBrief } : {}),
    ...(wallFlagged ? { currentCategorizedSkills: brief?.categorizedSkills || {} } : {}),
    roles: brief?.roles || [],
    bullets: (Array.isArray(bullets) ? bullets : [])
      .filter((b) => flaggedIds.has(String(b.bulletId)))
      .map((b) => ({
        bulletId: b.bulletId, section: b.section, company: b.company,
        isCurrentRole: b.isCurrentRole === true, isNewAdded: Boolean(b.isNewAdded),
        original: b.original || '', currentRewritten: b.rewritten || b.rewrittenText || '',
        addedMetrics: b.addedMetrics || [], addedKeywords: b.addedKeywords || [],
        metricStatus: b.metricStatus || null,
        suggestedBaseline: b.suggestedBaseline || '',
      })),
  })
  return [{ role: 'system', content: system }, { role: 'user', content: user }]
}

export default { runRewriteCritic, buildCriticMessages, parseCriticVerdict, buildFixRetryMessages, locateCriticIssues, preciseFixIssue, actionableFixIssues, runDeterministicResumeCritic, redistributeMetricStacking, sanitizeMetricDeclarations, repairBulletGrammar, isDigitMetric, isFragmentMetric, vetoDeclaredSuggestedMetricIssues, revalidateCriticIssuesAgainstShipped, buildSummaryRepairBrief, validateSummaryRepair, resolveSummaryRepair, CRITIC_MODEL }
