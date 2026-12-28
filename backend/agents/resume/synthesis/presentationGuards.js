/**
 * Presentation guards — overnight round 3 routes 4 + 5
 * (25 Dec 2026, local only, deterministic, 0 paid calls).
 *
 * GOLDEN RULE (USP always up): these guards never cut a suggested
 * metric, a wall skill or JD coverage, and never invent a fact.
 *  1. Summary specificity: a generic/templated summary ("proven
 *     stack in dated bullets below", target role twice, "1 years")
 *     is rebuilt ONLY from candidate evidence — target title once,
 *     verified years with correct grammar, domain phrase from the
 *     candidate's own summary/bullets, bullet-proven tools, and a
 *     cadence clause the original bullets already claim. No
 *     suggested number ever enters the summary (critics
 *     double-count it against the bullets). A specific writer
 *     summary (domain/tool/strength in the first two sentences,
 *     no filler, no suggested metric) is never full-rebuilt for
 *     naming fewer than two proven tools — proven tools are
 *     counted against the full proven list, and a missing one is
 *     inserted/appended with every original sentence kept. A
 *     specific summary whose strength is not in the first two
 *     sentences gets it there by moving its own later strength
 *     sentence to position two, or inserting a proven strength
 *     clause from the original bullets as sentence two —
 *     reorder/insert only, no invented fact, no suggested metric.
 *  2. Skills-wall relabel: dump categories ("Additional Skills"
 *     and friends) are rebucketed into named domain/tool groups,
 *     proven-first inside each group. Term count is an invariant:
 *     if the multiset of skills would change, the original wall
 *     is returned untouched.
 */
import { inferSkillCategory } from './skillManifest.js'

const s66 = (v) => (typeof v === 'string' ? v : '') // Round66: array summary/years asal writing fake nahi, spacing/density/Alekya bold salamat
const clean = (s) => s66(s).replace(/\s+/g, ' ').trim()
const escRe = (s) => s66(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export const GENERIC_SUMMARY_RE =
  /\b(?:proven stack|results[-\s]driven|passionate|dated bullets below|dynamic professional|detail[-\s]oriented|team player|hard[-\s]working|self[-\s]starter|go[-\s]getter|synergy|leverage[sd]? (?:my|his|her|their) skills)\b/i

function countOccurrences(haystack, needle) {
  if (!needle) return 0
  return (s66(haystack).toLowerCase().split(s66(needle).toLowerCase()).length - 1)
}

export function fixYearsGrammar(text) {
  return s66(text)
    .replace(/\b1\s+years\b/gi, '1 year')
    .replace(/\b1\s+yrs\b/gi, '1 yr')
    .replace(/\b1\s+months\b/gi, '1 month')
}

/** Domain phrase from the candidate's own words, numbers stripped. */
function extractDomainPhrase({ originalSummary = '', originalBullets = [] } = {}) {
  const stripNumbers = (s) => clean(String(s || '')
    .replace(/\b\d[\d,.]*\+?\s*(?:%|k|m|years?|yrs?|months?|stakeholders?|users?|records?|reports?)?\b/gi, ' ')
    .replace(/\s+([,.;])/g, '$1'))
  const usable = (s) => {
    const t = stripNumbers(s).replace(/[.;]+$/, '').trim()
    // A domain phrase is a short noun phrase, not a whole bullet.
    return (t.length >= 8 && t.length <= 90 && t.split(/\s+/).length <= 12 &&
      !GENERIC_SUMMARY_RE.test(t)) ? t : ''
  }
  const summary = clean(originalSummary)
  if (summary) {
    // "<Title> with N years using <tools> for <domain>."
    const usingFor = summary.match(/\busing\b[^.;]*?\bfor\s+([^.;]+)/i)
    if (usingFor && usable(usingFor[1])) return usable(usingFor[1])
    const inDomain = summary.match(/\bexperience\s+in\s+([^.;]+)/i)
    if (inDomain && usable(inDomain[1])) return usable(inDomain[1])
    const forDomain = summary.match(/\bfor\s+([^.;]+)$/i)
    if (forDomain && usable(forDomain[1])) return usable(forDomain[1])
  }
  for (const b of originalBullets || []) {
    const t = clean(typeof b === 'string' ? b : (b?.text || b?.original || ''))
    const covering = t.match(/\bcovering\s+([^.;]+)/i)
    if (covering && usable(covering[1])) return usable(covering[1])
  }
  return ''
}

/** Cadence clause the original bullets already claim, e.g. weekly reports. */
function extractCadenceClause(originalBullets = []) {
  for (const b of originalBullets || []) {
    const t = clean(typeof b === 'string' ? b : (b?.text || b?.original || ''))
    const m = t.match(/\b(weekly|monthly|daily)\s+((?:stakeholder|leadership|business|management)\s+)?(reports?|reviews?|reporting|dashboards?)\b/i)
    if (m) return `${m[1].toLowerCase()} ${clean(`${m[2] || ''}${m[3]}`).toLowerCase()}`
  }
  return ''
}

function joinList(items) {
  const list = items.filter(Boolean)
  if (list.length <= 1) return list[0] || ''
  if (list.length === 2) return `${list[0]} and ${list[1]}`
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`
}

/** Base name of a parenthetical proven tool: "SQL (CTEs)" -> "SQL". */
function baseToolName(tool) {
  return clean(String(tool || '').replace(/\s*\(.*$/, ''))
}

function toolPresentIn(text, tool) {
  const name = baseToolName(tool)
  if (!name) return false
  return new RegExp(`(?<![A-Za-z0-9+#])${escRe(name)}(?![A-Za-z0-9+#])`, 'i')
    .test(String(text || ''))
}

// Specificity signals for the first two summary sentences: a
// domain word, a proven tool, or a strength (outcome verb/noun
// or a metric). A summary carrying any of these is the writer's
// specific summary and must never be full-rebuilt merely because
// it names fewer than two proven tools (25 Dec fix: a 4-sentence
// specific summary was rebuilt to 1 sentence and lost its
// strength from the first two lines).
const SUMMARY_DOMAIN_RE = /\b(?:healthcare|claims?|payer|patients?|providers?|clinical|insurance|payments?|finance|financial|banking|retail|supply chain|logistics|manufacturing|education|recruiting|hiring|sales|marketing|revenue cycle|denials?|eligibility|enrollment|pharmacy|hospital|telecom|e-?commerce|saas|hr operations|human resources)\b/i
const SUMMARY_STRENGTH_RE = /\b(?:reduc\w*|cut|cutting|improv\w*|increas\w*|sav\w*|boost\w*|accelerat\w*|faster|accuracy|quality|efficiency|turnaround|adoption|retention|conversion|throughput|latency|compliance|achiev\w*|deliver\w*)\b|\d[\d,.]*\s*(?:%|\+|x\b|teams?|users?|records?|reports?|dashboards?|claims?|stakeholders?|hours?)/i

// Strength as the refinement audit counts it (outcome verb or a
// metric in the first two sentences) — narrower than the
// specificity signal above: "quality measures" alone is specific
// but is not a strength a recruiter can rank. A specific summary
// with no audit-strength in its first two sentences gets one
// deterministically, reorder/insert only, never invented:
//  1. an existing strength sentence later in the summary moves
//     to position two, every original sentence kept verbatim;
//  2. otherwise a proven strength clause from the candidate's
//     ORIGINAL bullets is inserted as sentence two (a gerund
//     clause takes its past form so it can stand alone; no
//     suggested metric, no placeholder, no new fact).
const SUMMARY_AUDIT_STRENGTH_RE =
  /\b(?:reduc\w*|cut|cutting|improv\w*|increas\w*|sav\w*|eliminat\w*|accelerat\w*|shorten\w*|lower\w*|rais\w*|boost\w*|grow\w*|growth|faster|halv\w*|doubl\w*|tripl\w*|lift\w*|gain\w*|drop\w*|declin\w*|shrink\w*|expand\w*|scale[ds]?|scaling)\b|(?:\$\s?\d|\d[\d,.]*\s*(?:%|\+|x\b|[kmb]\b|teams?|users?|records?|reports?|dashboards?|claims?|tickets?|hours?|days?|weeks?|stakeholders?|systems?|pipelines?|projects?|releases?|defects?|queries|rows?|accounts?|providers?|members?|engineers?|people|clients?|customers?|documents?|workflows?|processes?|regions?|sites?|branches?|stores?|vendors?|partners?|locations?|markets?|countries|warehouses?|departments?|leads?|opportunities|scenarios?|checks?|controls?|models?|features?|apis?|applications?|tools?|scripts?|extracts?|trackers?|requirements?|specifications?|changes?|cycles?|months?|years?))/i
const SUMMARY_OUTCOME_NOUN_RE =
  /\b(?:quality|accuracy|efficiency|productivity|turnaround|savings?|revenue|growth|adoption|satisfaction|retention|conversion|throughput|latency|uptime|downtime|reliability|compliance|risk|errors?|denials?|defects?|rework|backlog|delays?|costs?|expenses?|spend|waste|leakage|effort|workload|times?|speed|performance|coverage|utilization|utilisation|capacity|output|yield|margin|profit|sales|engagement|visibility|churn|attrition|incidents?|outages?|complaints?|improvement)\b/i
const GERUND_TO_PAST = {
  reducing: 'Reduced', improving: 'Improved', cutting: 'Cut',
  increasing: 'Increased', saving: 'Saved', boosting: 'Boosted',
  accelerating: 'Accelerated', eliminating: 'Eliminated',
  shortening: 'Shortened', lowering: 'Lowered', raising: 'Raised',
  expanding: 'Expanded', scaling: 'Scaled', growing: 'Grew',
  achieving: 'Achieved', delivering: 'Delivered',
  contributing: 'Contributed', driving: 'Drove', lifting: 'Lifted',
  halving: 'Halved', doubling: 'Doubled', tripling: 'Tripled',
  shrinking: 'Shrank', dropping: 'Dropped', declining: 'Declined',
  gaining: 'Gained',
}

function splitSummarySentences(text) {
  return clean(text)
    ? clean(text).split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean)
    : []
}

/**
 * Best proven strength clause from the ORIGINAL bullets, as a
 * stand-alone sentence, or ''. Candidate clauses are whole
 * bullets, semicolon/comma segments and "and <outcome verb> ..."
 * tails. A clause qualifies only with an outcome verb (or a
 * metric beside an outcome noun), 4-16 words, no placeholder,
 * no suggested metric phrase or number, and no text already in
 * the summary. Ranking prefers a number-free outcome clause of
 * summary length, then the earliest bullet — deterministic.
 */
function extractProvenStrengthClause(originalBullets = [], { summary = '', suggestedMetrics = [] } = {}) {
  const summaryNorm = clean(summary).toLowerCase()
  const suggestedPhrases = (suggestedMetrics || []).map(clean)
    .filter((p) => p.length >= 4).map((p) => p.toLowerCase())
  const suggestedNumbers = new Set((suggestedMetrics || [])
    .flatMap((m) => String(m).match(/\d+(?:\.\d+)?/g) || []))
  const candidates = []
  ;(originalBullets || []).forEach((b, bulletIdx) => {
    const raw = clean(String(typeof b === 'string' ? b : (b?.text || b?.original || ''))
      .replace(/\*\*/g, '').replace(/^[-•·▪◦*–—>»]\s+/, ''))
    if (!raw) return
    const segments = [raw,
      ...raw.split(/\s*;\s*/),
      ...raw.split(/\s*,\s*/),
      ...(raw.match(/\b(?:and|while)\s+(?:reduc\w*|improv\w*|cut\w*|increas\w*|sav\w*|boost\w*|accelerat\w*|eliminat\w*|shorten\w*|lower\w*|rais\w*|expand\w*|scal\w*|achiev\w*|deliver\w*|contribut\w*)\b[^.;]*$/i) || [])
        .map((m) => m.replace(/^(?:and|while)\s+/i, '')),
    ]
    for (const segment of segments) {
      let clause = clean(segment).replace(/[.;]+$/, '').trim()
      if (!clause) continue
      const firstWord = (clause.match(/^[A-Za-z]+/) || [''])[0].toLowerCase()
      if (GERUND_TO_PAST[firstWord]) {
        clause = GERUND_TO_PAST[firstWord] + clause.slice(firstWord.length)
      } else if (/^[a-z]/.test(clause)) {
        continue // fragment that cannot stand as a sentence
      }
      const words = clause.split(/\s+/).filter(Boolean)
      if (words.length < 4 || words.length > 16) continue
      if (/^(?:this|that|it|they|these|those)\b/i.test(clause)) continue
      if (/\b(?:and|or|to|for|with|by|of|in|on|at|the|a|an)$/i.test(clause)) continue
      if (/\bX{1,3}\b/.test(clause) || /[[\]{}]/.test(clause)) continue
      if ((clause.match(/\(/g) || []).length !== (clause.match(/\)/g) || []).length) continue
      if (!SUMMARY_AUDIT_STRENGTH_RE.test(clause)) continue
      const hasOutcomeVerb = /\b(?:reduc\w*|cut|cutting|improv\w*|increas\w*|sav\w*|eliminat\w*|accelerat\w*|shorten\w*|lower\w*|rais\w*|boost\w*|grow\w*|halv\w*|doubl\w*|tripl\w*|lift\w*|gain\w*|drop\w*|declin\w*|shrink\w*|expand\w*|scale[ds]?|scaling|achiev\w*|deliver\w*|contribut\w*)\b/i.test(clause)
      if (!hasOutcomeVerb && !SUMMARY_OUTCOME_NOUN_RE.test(clause)) continue
      const clauseNorm = clause.toLowerCase()
      if (summaryNorm.includes(clauseNorm)) continue
      if (suggestedPhrases.some((p) => clauseNorm.includes(p))) continue
      const numbers = clause.match(/\d+(?:\.\d+)?/g) || []
      if (numbers.some((n) => suggestedNumbers.has(n))) continue
      const startsWithOutcome = /^(?:reduc\w*|cut|improv\w*|increas\w*|sav\w*|eliminat\w*|accelerat\w*|shorten\w*|lower\w*|rais\w*|boost\w*|grew|grow\w*|halv\w*|doubl\w*|tripl\w*|lift\w*|gain\w*|drop\w*|declin\w*|shrink\w*|expand\w*|scal\w*|achiev\w*|deliver\w*|contribut\w*|drove)\b/i.test(clause)
      const score = (numbers.length === 0 ? 3 : 0) +
        (startsWithOutcome ? 2 : 0) +
        (words.length >= 6 && words.length <= 12 ? 2 : 0) +
        (SUMMARY_OUTCOME_NOUN_RE.test(clause) ? 1 : 0) -
        bulletIdx * 0.01 - words.length * 0.001
      candidates.push({ clause: `${clause}.`, score, bulletIdx })
    }
  })
  candidates.sort((a, b) => b.score - a.score || a.bulletIdx - b.bulletIdx)
  return candidates[0]?.clause || ''
}

/**
 * Put audit-strength into the first two sentences of a specific
 * summary: move an existing later strength sentence to position
 * two, else insert a proven bullet clause as sentence two.
 * Every original sentence is preserved; nothing is invented.
 * Returns { text, action } with action null when strength is
 * already early or no safe clause exists.
 */
function ensureStrengthInFirstTwo(text, { originalBullets = [], suggestedMetrics = [] } = {}) {
  const sentences = splitSummarySentences(text)
  if (!sentences.length) return { text, action: null }
  if (SUMMARY_AUDIT_STRENGTH_RE.test(sentences.slice(0, 2).join(' '))) {
    return { text, action: null }
  }
  const laterIdx = sentences.findIndex((s, i) => i >= 2 &&
    SUMMARY_AUDIT_STRENGTH_RE.test(s) &&
    /^[A-Z0-9"“]/.test(s) &&
    !/^(?:this|that|it|they|these|those)\b/i.test(s))
  if (laterIdx >= 2) {
    const reordered = [...sentences]
    const [strengthSentence] = reordered.splice(laterIdx, 1)
    reordered.splice(1, 0, strengthSentence)
    return { text: reordered.join(' '), action: 'moved_existing_sentence' }
  }
  const clause = extractProvenStrengthClause(originalBullets,
    { summary: text, suggestedMetrics })
  if (!clause) return { text, action: null }
  const inserted = [...sentences]
  inserted.splice(Math.min(1, inserted.length), 0, clause)
  return { text: inserted.join(' '), action: 'inserted_proven_clause' }
}

/**
 * Repair a generic summary from candidate evidence only.
 * provenTools: skills/tools present in the candidate's ORIGINAL
 * bullets (caller-verified) — never claimed-but-unproven wall
 * skills. suggestedMetrics: declared metric strings that must
 * not appear in the summary.
 * Returns { summary, changed, issues, rebuilt }.
 */
export function repairSummarySpecificity({
  summary = '', targetRole = '', verifiedYoe = '', originalSummary = '',
  originalBullets = [], provenTools = [], suggestedMetrics = [],
} = {}) {
  const input = clean(summary)
  const role = clean(targetRole)
  const issues = []
  if (!input) issues.push('summary_empty')
  if (GENERIC_SUMMARY_RE.test(input)) issues.push('generic_filler')
  if (role && countOccurrences(input, role) >= 2) issues.push('target_role_twice')
  if (/\b1\s+(?:years|yrs|months)\b/i.test(input)) issues.push('years_grammar')
  // Proven tools are counted against the FULL proven list (base
  // names, deduped), never an arbitrary first-three slice: a
  // summary naming proven tools beyond the first three wall-order
  // entries is not missing tools.
  const allProvenTools = [...new Map((provenTools || [])
    .map(baseToolName).filter(Boolean)
    .map((t) => [t.toLowerCase(), t])).values()]
  const tools = allProvenTools.slice(0, 3)
  const toolsInSummary = allProvenTools.filter((t) => toolPresentIn(input, t))
  if (allProvenTools.length >= 2 && toolsInSummary.length < 2) {
    issues.push('fewer_than_two_proven_tools')
  }
  const suggestedInSummary = (suggestedMetrics || []).some((m) => {
    const phrase = clean(m)
    return phrase.length >= 4 && input.toLowerCase().includes(phrase.toLowerCase())
  })
  if (suggestedInSummary) issues.push('suggested_metric_in_summary')

  // Already specific: domain/tool/strength in the first two
  // sentences, no generic filler, no suggested (invented) metric.
  // Such a summary is never full-rebuilt for the tool count alone;
  // the missing proven tool is inserted/appended instead below.
  // Full rebuild stays for empty/generic/invented summaries and
  // for summaries with no specificity signal at all.
  const firstTwoSentences = input
    ? input.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ')
    : ''
  const domainPhrase = extractDomainPhrase({ originalSummary, originalBullets })
  const alreadySpecific = Boolean(input) &&
    !GENERIC_SUMMARY_RE.test(input) && !suggestedInSummary &&
    (allProvenTools.some((t) => toolPresentIn(firstTwoSentences, t)) ||
      SUMMARY_STRENGTH_RE.test(firstTwoSentences) ||
      SUMMARY_DOMAIN_RE.test(firstTwoSentences) ||
      (domainPhrase &&
        firstTwoSentences.toLowerCase().includes(domainPhrase.toLowerCase())) ||
      (role && firstTwoSentences.toLowerCase().includes(role.toLowerCase())))

  const needsRebuild = issues.some((i) =>
    ['summary_empty', 'generic_filler', 'suggested_metric_in_summary']
      .includes(i)) ||
    (issues.includes('fewer_than_two_proven_tools') && !alreadySpecific) ||
    (issues.includes('target_role_twice') && GENERIC_SUMMARY_RE.test(input))

  if (!needsRebuild) {
    // Specific writer summary: grammar + single role mention only,
    // plus the missing proven tool when the count alone flagged it.
    let out = fixYearsGrammar(input)
    if (role && countOccurrences(out, role) >= 2) {
      // Drop a trailing "; <role>" / " in <role>" repeat, keep the rest.
      const repeatRe = new RegExp(`\\s*(?:;|,)?\\s*(?:in\\s+)?${escRe(role)}\\s*(?=[.;]|$)`, 'i')
      const firstIdx = out.toLowerCase().indexOf(role.toLowerCase())
      const tail = out.slice(firstIdx + role.length)
      if (repeatRe.test(tail)) out = clean(out.slice(0, firstIdx + role.length) + tail.replace(repeatRe, ''))
      if (!/[.!?]$/.test(out)) out += '.'
    }
    if (issues.includes('fewer_than_two_proven_tools')) {
      const named = allProvenTools.filter((t) => toolPresentIn(out, t))
      const missing = allProvenTools.filter((t) => !toolPresentIn(out, t))
      const toAdd = missing.slice(0, Math.max(0, 2 - named.length))
      if (toAdd.length === 1 && named.length === 1) {
        // Insert beside the named tool when grammar is safe:
        // "using SQL for claims" -> "using SQL and Python for claims".
        const insertRe = new RegExp(
          `(\\b(?:using|with|in)\\s+${escRe(named[0])})(?=\\s+(?:for|to|across|in|on)\\b|[.;]|$)`, 'i')
        if (insertRe.test(out)) {
          out = out.replace(insertRe, `$1 and ${toAdd[0]}`)
        }
      }
      if (toAdd.length > 0 &&
          !toAdd.every((t) => toolPresentIn(out, t))) {
        // Append a short proven-tool clause; every original
        // sentence (and its first-two strength) stays untouched.
        if (!/[.!?]$/.test(out)) out += '.'
        out = `${out} Hands-on with ${joinList(toAdd)} in role work.`
      }
    }
    // Specific but strength buried/absent in the first two
    // sentences (Sanjana-type): move an existing strength
    // sentence to position two, or insert a proven clause from
    // the original bullets as sentence two. Reorder/insert only
    // — every original sentence and fact is preserved.
    let strengthRepair = null
    const specificAnywhere = Boolean(input) &&
      !GENERIC_SUMMARY_RE.test(input) && !suggestedInSummary &&
      (alreadySpecific ||
        allProvenTools.some((t) => toolPresentIn(input, t)) ||
        SUMMARY_STRENGTH_RE.test(input) ||
        SUMMARY_DOMAIN_RE.test(input) ||
        (role && input.toLowerCase().includes(role.toLowerCase())))
    if (specificAnywhere &&
        !SUMMARY_AUDIT_STRENGTH_RE.test(
          splitSummarySentences(out).slice(0, 2).join(' '))) {
      issues.push('strength_not_in_first_two_sentences')
      const ensured = ensureStrengthInFirstTwo(out,
        { originalBullets, suggestedMetrics })
      out = ensured.text
      strengthRepair = ensured.action
    }
    return { summary: out, changed: out !== input, issues, rebuilt: false, strengthRepair }
  }

  // Rebuild from evidence. Every noun below is the candidate's own.
  const yearsNum = parseFloat(String(verifiedYoe || '').match(/\d+(?:\.\d+)?/)?.[0] || '')
  const yearsClause = Number.isFinite(yearsNum) && yearsNum > 0
    ? ` with ${Number.isInteger(yearsNum) ? yearsNum : yearsNum} ${yearsNum === 1 ? 'year' : 'years'} of experience`
    : ''
  const domain = extractDomainPhrase({ originalSummary, originalBullets })
  const cadence = extractCadenceClause(originalBullets)
  const title = role || clean(String(originalSummary).split(/\bwith\b/i)[0]).slice(0, 60)
  if (!title && !tools.length && !domain) {
    // No evidence to rebuild from: grammar/filler-strip only, never empty.
    const out = fixYearsGrammar(input.replace(GENERIC_SUMMARY_RE, '').replace(/\s{2,}/g, ' '))
    return { summary: clean(out) || input, changed: clean(out) !== input, issues, rebuilt: false, strengthRepair: null }
  }
  const parts = []
  parts.push(`${title || 'Professional'}${yearsClause}`)
  if (domain) parts.push(`in ${domain}`)
  if (tools.length) parts.push(`using ${joinList(tools)}`)
  if (cadence && !(domain && domain.toLowerCase().includes(cadence.split(' ')[0]))) {
    parts.push(`for ${cadence}`)
  }
  let out = `${clean(parts.join(' '))}.`
  out = fixYearsGrammar(out)
  // Hard guarantee: no suggested metric phrase, role at most once
  // (domain phrase could theoretically repeat the title).
  if (role && countOccurrences(out, role) >= 2) {
    const firstIdx = out.toLowerCase().indexOf(role.toLowerCase())
    out = out.slice(0, firstIdx + role.length) +
      out.slice(firstIdx + role.length).replace(new RegExp(escRe(role), 'gi'), '').replace(/\s{2,}/g, ' ')
    out = clean(out).replace(/\s+([,.;])/g, '$1')
    if (!/[.!?]$/.test(out)) out += '.'
  }
  return { summary: out, changed: out !== input, issues, rebuilt: true, strengthRepair: null }
}

// Must cover every label measureSkillsWall (skillsWallCritic27Dec)
// flags as a dump category, or the surviving label merges into the
// critic issues and creates a paid fix round for a rename code can
// do free (28 Dec: bare "Tools" did exactly that on a critic pass).
// "Core Skills"/"Core Competencies" stay exempt, matching the measure.
const DUMP_CATEGORY_RE = /^(?:additional|other|miscellaneous|misc|general|various|uncategorized|uncategorised)(?:\s+(?:skills?|competencies|tools?|technologies))?$|^(?:skills?|competencies|tools?|technologies)$|^core\s+(?:tools?|technologies)$/i
const DOMAIN_CATEGORY_RE = /domain|healthcare|hr operations|finance|supply chain|crm|business analysis/i

/**
 * Relabel dump wall categories into named groups + proven-first
 * order inside each group. Skill multiset invariant or revert.
 * provenSkills: skills with bullet proof (caller-verified).
 */
export function relabelSkillsWall(categorizedSkills, { provenSkills = [] } = {}) {
  if (!categorizedSkills || typeof categorizedSkills !== 'object' || Array.isArray(categorizedSkills)) {
    return { categorizedSkills, changed: false, countBefore: 0, countAfter: 0, dumpCategoriesRemoved: [] }
  }
  const entries = Object.entries(categorizedSkills)
    .map(([cat, list]) => [clean(cat), (Array.isArray(list) ? list : []).map(clean).filter(Boolean)])
    .filter(([, list]) => list.length > 0)
  const flatBefore = entries.flatMap(([, list]) => list)
  const provenKeys = new Set((provenSkills || []).map((s) => clean(s).toLowerCase()))
  // Parenthetical skill proven when its base skill is proven —
  // the same definition auditRefinement uses, whether the caller
  // passes the base name or a parenthetical variant of it.
  const provenBases = new Set([...provenKeys]
    .map((k) => baseToolName(k).toLowerCase()).filter(Boolean))
  const isProven = (sk) => provenKeys.has(clean(sk).toLowerCase()) ||
    provenBases.has(baseToolName(sk).toLowerCase()) ||
    [...provenKeys].some((k) => k && clean(sk).toLowerCase().startsWith(`${k} (`))

  const grouped = new Map()
  const dumpCategoriesRemoved = []
  const addTo = (cat, sk) => {
    if (!grouped.has(cat)) grouped.set(cat, [])
    if (!grouped.get(cat).some((x) => x.toLowerCase() === sk.toLowerCase())) grouped.get(cat).push(sk)
    else grouped.get(cat).push(sk) // duplicate term: keep count, invariant check decides
  }
  // Non-dump groups first so dump skills can merge into a named
  // group that already exists on the wall.
  for (const [cat, list] of entries) {
    if (DUMP_CATEGORY_RE.test(cat)) continue
    for (const sk of list) addTo(cat, sk)
  }
  for (const [cat, list] of entries) {
    if (!DUMP_CATEGORY_RE.test(cat)) continue
    dumpCategoriesRemoved.push(cat)
    for (const sk of list) {
      const named = inferSkillCategory(sk, [...grouped.keys()]) || 'Tools & Practices'
      addTo(named, sk)
    }
  }
  // Proven-first inside each group, stable otherwise.
  for (const [cat, list] of grouped) {
    grouped.set(cat, list
      .map((sk, i) => ({ sk, i, p: isProven(sk) ? 0 : 1 }))
      .sort((a, b) => a.p - b.p || a.i - b.i)
      .map((x) => x.sk))
  }
  // Domain group first, Tools & Practices last, rest stable.
  const ordered = [...grouped.entries()]
    .map(([cat, list], i) => ({
      cat, list, i,
      rank: DOMAIN_CATEGORY_RE.test(cat) ? 0 : /tools & practices/i.test(cat) ? 2 : 1,
    }))
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
  const out = Object.fromEntries(ordered.map(({ cat, list }) => [cat, list]))
  const flatAfter = Object.values(out).flat()
  const multiset = (list) => list.map((s) => s.toLowerCase()).sort().join('|')
  if (flatAfter.length !== flatBefore.length || multiset(flatAfter) !== multiset(flatBefore)) {
    return { categorizedSkills, changed: false, countBefore: flatBefore.length,
      countAfter: flatBefore.length, dumpCategoriesRemoved: [], reverted: true }
  }
  const changed = JSON.stringify(out) !== JSON.stringify(Object.fromEntries(entries))
  return { categorizedSkills: out, changed, countBefore: flatBefore.length,
    countAfter: flatAfter.length, dumpCategoriesRemoved }
}

export default { repairSummarySpecificity, relabelSkillsWall, fixYearsGrammar, GENERIC_SUMMARY_RE }
