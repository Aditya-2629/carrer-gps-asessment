/**
 * Sprint 5J (P3) — Dynamic Traceability, Claim Atoms & Revert-Not-Block Guard.
 *
 * Pure deterministic module (0 LLM calls, ~0ms):
 *  - Extracts claim atoms: numbers/percents/currency, capitalized tools/tech tokens,
 *    title/seniority terms, and ownership verbs (assist vs strong).
 *  - Computes lowercase content-word anchors and longest unmatched word run.
 *  - Distinguishes legitimate heavy paraphrasing (matching claim atoms + sufficient
 *    anchors) from fabricated claim atoms (new numbers/tools/titles/ownership upgrade)
 *    or unanchored rewrites.
 *  - REVERT bullet ONLY (never hard-block the whole resume).
 */

export const TRACE_MIN_ANCHORS = 2
export const TRACE_MAX_UNMATCHED_RUN = 3

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'over', 'across',
  'through', 'using', 'used', 'via', 'per', 'all', 'its', 'their', 'was', 'were',
  'are', 'have', 'has', 'had', 'been', 'will', 'can', 'our', 'your', 'not', 'but',
  'while', 'when', 'where', 'such', 'more', 'most', 'than', 'then', 'each', 'both',
])

const SENIORITY_TERMS = [
  'senior', 'staff', 'principal', 'distinguished', 'lead', 'manager',
  'director', 'vp', 'vice president', 'architect', 'head of', 'chief',
]
const STRONG_OWNERSHIP_RE = /\b(led|owned|architected|spearheaded|founded|directed|managed|headed|drove|authored)\b/gi
const ASSIST_OWNERSHIP_RE = /\b(assisted|supported|helped|contributed|participated|collaborated|shadowed|aided|partnered)\b/gi
const COMMON_CAP_WORDS = new Set([
  'Built', 'Led', 'Managed', 'Created', 'Designed', 'Developed', 'Implemented',
  'Analyzed', 'Automated', 'Delivered', 'Reduced', 'Increased', 'Improved',
  'Optimized', 'Streamlined', 'Coordinated', 'Maintained', 'Supported', 'Assisted',
  'Collaborated', 'Processed', 'Validated', 'Audited', 'Monitored', 'Tracked',
  'Reported', 'Generated', 'Prepared', 'Conducted', 'Performed', 'Executed',
  'Established', 'Launched', 'Migrated', 'Deployed', 'Integrated', 'Refactored',
  'Engineered', 'Architected', 'Owned', 'Directed', 'Spearheaded', 'Reduced',
  'Helped', 'Worked', 'Handled', 'Reviewed', 'Updated', 'Ensured', 'Enabled',
  'Evaluated', 'Tested', 'Verified', 'Resolved', 'Investigated', 'Documented',
  'Presented', 'Partnered', 'Facilitated', 'Scheduled', 'Trained', 'Mentored',
  'Team', 'Teams', 'Client', 'Clients', 'Data', 'System', 'Systems', 'Process',
  'Monthly', 'Weekly', 'Daily', 'Quarterly', 'Annual', 'Global', 'Enterprise',
  'Internal', 'External', 'Cross', 'Production', 'Development', 'Testing',
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December',
])

const NUMBER_TOKEN_RE = /(?:[$€£₹]\s*)?\b\d+(?:[.,]\d+)?(?:\s*[kKmMbB+])?%?/g

function normWord(w = '') {
  return String(w || '').toLowerCase().replace(/[^a-z0-9]/g, '')
}

function contentWords(text = '') {
  return String(text || '')
    .split(/\s+/)
    .map(normWord)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w))
}

function extractNumbers(text = '') {
  const out = new Set()
  const s = String(text || '')
  for (const m of s.matchAll(NUMBER_TOKEN_RE)) {
    const raw = m[0].replace(/\s+/g, '').replace(/,/g, '').toLowerCase()
    if (raw) out.add(raw)
  }
  return out
}

function extractTools(text = '') {
  const out = new Set()
  const s = String(text || '')
  // Capture capitalized multi-char tech/tool tokens & acronyms (skipping first word of sentence)
  const words = s.split(/\s+/)
  for (let i = 0; i < words.length; i++) {
    const clean = words[i].replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9+#/-]+$/g, '').replace(/[.,;:!?]+$/, '')
    if (!clean || clean.length < 2) continue
    const isAllCaps = /^[A-Z][A-Z0-9+#/_-]{1,}$/.test(clean)
    const isCamelOrTool = /[a-z][A-Z]/.test(clean) || /^[A-Z][a-z]+[+#.]/.test(clean)
    // Sentence-opening regular English words (e.g. "Eliminated", "Built") are NEVER tool tokens.
    if (i === 0 && !isAllCaps && !isCamelOrTool) continue
    if (i === 0 && COMMON_CAP_WORDS.has(clean)) continue
    const isProper = /^[A-Z][a-z]{2,}$/.test(clean) && !COMMON_CAP_WORDS.has(clean)
    if (isAllCaps || isCamelOrTool || isProper) {
      out.add(clean.toLowerCase())
    }
  }
  return out
}

function extractTitles(text = '') {
  const low = String(text || '').toLowerCase()
  return new Set(SENIORITY_TERMS.filter((t) => new RegExp(`\\b${t.replace(/\s+/g, '\\s+')}\\b`, 'i').test(low)))
}

function extractOwnershipLevel(text = '') {
  const s = String(text || '')
  const strong = [...s.matchAll(STRONG_OWNERSHIP_RE)].map((m) => m[0].toLowerCase())
  const assist = [...s.matchAll(ASSIST_OWNERSHIP_RE)].map((m) => m[0].toLowerCase())
  return { strong, assist, isStrong: strong.length > 0, isAssistOnly: assist.length > 0 && strong.length === 0 }
}

export function extractClaimAtoms(text = '') {
  return {
    numbers: extractNumbers(text),
    tools: extractTools(text),
    titles: extractTitles(text),
    ownership: extractOwnershipLevel(text),
  }
}

/**
 * Evaluate a single rewritten bullet against its original text (and optional same-role corpus).
 * Purely deterministic; returns revert decision + calibration telemetry.
 */
export function evaluateBulletTraceability({
  bulletId = null,
  originalText = '',
  rewrittenText = '',
  addedKeywords = [],
  addedMetrics = [],
  roleCorpus = '',
  entityCorpus = '',
  sourceIds = null,
  minAnchors = TRACE_MIN_ANCHORS,
  maxUnmatchedRun = TRACE_MAX_UNMATCHED_RUN,
} = {}) {
  const orig = String(originalText || '').trim()
  const rw = String(rewrittenText || '').trim()
  const resolvedSourceIds = Array.isArray(sourceIds) && sourceIds.length > 0
    ? [...sourceIds]
    : (bulletId ? [String(bulletId)] : [])

  // Unchanged or empty rewrite requires no revert (handled elsewhere).
  if (!orig || !rw || orig.toLowerCase().replace(/\s+/g, ' ') === rw.toLowerCase().replace(/\s+/g, ' ')) {
    return {
      ok: true,
      reverted: false,
      rule: null,
      reason: 'unchanged_or_empty',
      bulletId: bulletId || null,
      sourceIds: resolvedSourceIds,
      anchors: contentWords(orig).length,
      maxRun: 0,
      minAnchors,
      maxUnmatchedRun,
      ignoredEntityTokens: [],
      extraAtoms: { numbers: [], tools: [], titles: [], ownershipUpgrade: false },
      missingAtoms: { numbers: [] },
    }
  }

  const origAtoms = extractClaimAtoms(orig)
  const roleAtoms = extractClaimAtoms(roleCorpus)
  const rwAtoms = extractClaimAtoms(rw)

  // Sprint 5K: dynamically build resume-entity corpus (company, location, project, role, education, header)
  // — zero hardcoded company or city blocklists!
  const entityTokenSet = new Set(
    String(entityCorpus || '')
      .toLowerCase()
      .split(/[^a-z0-9+#./-]+/)
      .filter((t) => t.length >= 2)
  )
  const ignoredEntityTokens = [...rwAtoms.tools].filter((t) => entityTokenSet.has(t))

  const allowedNums = new Set([...origAtoms.numbers, ...roleAtoms.numbers])
  for (const m of (Array.isArray(addedMetrics) ? addedMetrics : [])) {
    for (const n of extractNumbers(String(m))) allowedNums.add(n)
  }
  const extraNumbers = [...rwAtoms.numbers].filter((n) => !allowedNums.has(n))
  const missingNumbers = [...origAtoms.numbers].filter((n) => !rwAtoms.numbers.has(n))

  const allowedTools = new Set([...origAtoms.tools, ...roleAtoms.tools])
  for (const kw of (Array.isArray(addedKeywords) ? addedKeywords : [])) {
    for (const t of String(kw || '').toLowerCase().split(/[^a-z0-9+#./-]+/).filter(Boolean)) {
      allowedTools.add(t)
    }
  }
  // Ignore common words in lowercase original text OR dynamic resume entity corpus tokens
  const origCorpusLow = `${orig} ${roleCorpus} ${(addedKeywords || []).join(' ')}`.toLowerCase()
  const extraTools = [...rwAtoms.tools].filter((t) =>
    !allowedTools.has(t)
    && !entityTokenSet.has(t)
    && !new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(origCorpusLow)
  )

  const allowedTitles = new Set([...origAtoms.titles, ...roleAtoms.titles])
  const extraTitles = [...rwAtoms.titles].filter((t) => !allowedTitles.has(t))

  const ownershipUpgrade = origAtoms.ownership.isAssistOnly && rwAtoms.ownership.isStrong

  // Lowercase content-word anchors + longest unmatched run
  const origWords = new Set(contentWords(`${orig} ${roleCorpus} ${(addedKeywords || []).join(' ')}`))
  const rwWords = contentWords(rw)
  let anchors = 0
  let curRun = 0
  let maxRun = 0
  for (const w of rwWords) {
    if (origWords.has(w)) {
      anchors += 1
      curRun = 0
    } else {
      curRun += 1
      if (curRun > maxRun) maxRun = curRun
    }
  }

  const extraAtoms = { numbers: extraNumbers, tools: extraTools, titles: extraTitles, ownershipUpgrade }
  const missingAtoms = { numbers: missingNumbers }

  if (extraNumbers.length > 0) {
    return { ok: false, reverted: true, rule: 'extra_number_atom', reason: `Unsupported number(s): ${extraNumbers.join(', ')}`, bulletId, sourceIds: resolvedSourceIds, anchors, maxRun, minAnchors, maxUnmatchedRun, ignoredEntityTokens, extraAtoms, missingAtoms }
  }
  if (extraTitles.length > 0) {
    return { ok: false, reverted: true, rule: 'extra_title_atom', reason: `Unsupported title/seniority: ${extraTitles.join(', ')}`, bulletId, sourceIds: resolvedSourceIds, anchors, maxRun, minAnchors, maxUnmatchedRun, ignoredEntityTokens, extraAtoms, missingAtoms }
  }
  if (ownershipUpgrade) {
    return { ok: false, reverted: true, rule: 'ownership_upgrade_atom', reason: `Assist-only bullet upgraded to strong ownership (${rwAtoms.ownership.strong.join(', ')})`, bulletId, sourceIds: resolvedSourceIds, anchors, maxRun, minAnchors, maxUnmatchedRun, ignoredEntityTokens, extraAtoms, missingAtoms }
  }
  if (extraTools.length > 0) {
    return { ok: false, reverted: true, rule: 'extra_tool_atom', reason: `Unsupported tool/tech token(s): ${extraTools.join(', ')}`, bulletId, sourceIds: resolvedSourceIds, anchors, maxRun, minAnchors, maxUnmatchedRun, ignoredEntityTokens, extraAtoms, missingAtoms }
  }

  // Distinguish legitimate heavy paraphrasing (matching claim atoms + sufficient anchors)
  // from unanchored hallucinated rewrite.
  const hasMatchingClaimAtoms = origAtoms.numbers.size > 0 && missingNumbers.length === 0
  if (anchors < minAnchors && !hasMatchingClaimAtoms) {
    return { ok: false, reverted: true, rule: 'weak_traceability_anchors', reason: `anchors=${anchors} < ${minAnchors} and no matching claim atoms`, bulletId, sourceIds: resolvedSourceIds, anchors, maxRun, minAnchors, maxUnmatchedRun, ignoredEntityTokens, extraAtoms, missingAtoms }
  }
  if (maxRun >= maxUnmatchedRun && anchors < minAnchors && !hasMatchingClaimAtoms) {
    return { ok: false, reverted: true, rule: 'weak_traceability_run', reason: `maxRun=${maxRun} >= ${maxUnmatchedRun} with anchors=${anchors} < ${minAnchors}`, bulletId, sourceIds: resolvedSourceIds, anchors, maxRun, minAnchors, maxUnmatchedRun, ignoredEntityTokens, extraAtoms, missingAtoms }
  }

  return {
    ok: true,
    reverted: false,
    rule: null,
    reason: hasMatchingClaimAtoms && maxRun >= maxUnmatchedRun ? 'paraphrase_allowed_by_claim_atoms' : 'traced',
    bulletId: bulletId || null,
    sourceIds: resolvedSourceIds,
    anchors,
    maxRun,
    minAnchors,
    maxUnmatchedRun,
    ignoredEntityTokens,
    extraAtoms,
    missingAtoms,
  }
}

export default {
  TRACE_MIN_ANCHORS,
  TRACE_MAX_UNMATCHED_RUN,
  extractClaimAtoms,
  evaluateBulletTraceability,
}
