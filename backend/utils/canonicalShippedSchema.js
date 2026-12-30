/**
 * ONE Canonical Shipped Output Schema (Single Source of Truth).
 *
 * Produced strictly at the end of the final ship gate. Web, DOCX, PDF,
 * Prep Doc, and Admin all read the exact same shippedResume / shippedReport
 * values — never competing aliases or pre-rewrite counters.
 *
 * All metrics (density, declared vs in-text metrics, woven skill counts)
 * are recomputed strictly from the final shipped text.
 *
 * Pure module: no LLM, no I/O.
 */

import { computeBulletDensity, computeOriginalBulletDensity }
  from '../agents/resume/bulletEngine/metricNumber.js'
import { resolveShippedRewriteText } from './emptyRewriteGuard.js'
import { declaredMetricGate } from './pointerRetention.js'
import { hasTackedWeaveClause, stripTackedWeaveClause } from '../agents/resume/bulletEngine/jdWeaveFallback.js'
import { repairSubjectVerbAgreement, repairBrokenParticipleModifiers, repairTermEchoes, repairPercentSpacing, repairRedundantYearsQualifier } from '../agents/resume/validation/rewriteGuards.js'
import { evaluateBulletTraceability, TRACE_MIN_ANCHORS, TRACE_MAX_UNMATCHED_RUN } from './traceabilityGuard.js'

/**
 * Sprint 5S: Zero-cost deterministic summary truncation safety net.
 * Trims broken/incomplete trailing sentence (trailing conjunction/preposition/
 * article/auxiliary, dangling participle, or abrupt unfinished fragment) when
 * preceding sentences are complete. Falls back cleanly to fallbackSummary if given.
 */
const TRUNCATED_TAIL_END_RE = /(?:\b(?:and|or|but|with|for|of|to|in|on|at|by|from|into|via|as|that|which|who|the|a|an|is|are|was|were|be|been|being|has|have|had|will|can|may|such|using|leveraging|delivering|driving|building|leading|supporting|improving|reducing|increasing)\s*[.,;:]*$|\band\s+(?:lifted|drove|cut|built|led|improved|reduced|increased|delivered)\s+[a-z]+\.?$)/i
export function repairTruncatedSummary(summary = '', fallbackSummary = '') {
  const s = String(summary || '').trim()
  if (!s) return { text: s, summaryTruncationRepaired: false }
  const sentences = s.match(/[^.!?]+[.!?]*/g)?.map((x) => x.trim()).filter(Boolean) || []
  if (sentences.length === 0) return { text: s, summaryTruncationRepaired: false }
  const last = sentences[sentences.length - 1]
  const missingEndPunct = !/[.!?]$/.test(last)
  const isTruncatedTail = TRUNCATED_TAIL_END_RE.test(last) || (missingEndPunct && last.split(/\s+/).length <= 8)
  if (!isTruncatedTail) {
    return { text: s, summaryTruncationRepaired: false }
  }
  const kept = sentences.slice(0, -1).join(' ').trim()
  const keptWords = kept.split(/\s+/).filter(Boolean).length
  if (kept && keptWords >= 8) {
    const fixed = /[.!?]$/.test(kept) ? kept : `${kept}.`
    return { text: fixed, summaryTruncationRepaired: true }
  }
  if (fallbackSummary && String(fallbackSummary).trim()) {
    return { text: String(fallbackSummary).trim(), summaryTruncationRepaired: true }
  }
  return { text: s, summaryTruncationRepaired: false }
}

function sanitizeFinalShippedText(rawText, originalText = '', assignedSkills = []) {
  let t = String(rawText || '')
  t = stripTackedWeaveClause(t, originalText, assignedSkills).text
  t = repairSubjectVerbAgreement(t).text
  t = repairBrokenParticipleModifiers(t).text
  t = repairTermEchoes(t).text
  t = repairPercentSpacing(t).text
  t = repairRedundantYearsQualifier(t).text
  return t.trim()
}

/**
 * Sprint 5Q: Final flat-vs-nested canonical sync invariant right before deepFreeze().
 * Ensures experience[].bullets[] and projects[].bullets[] match flat bullets[] 100%.
 */
export function assertAndSyncFlatToNested({ bullets = [], experience = [], projects = [] } = {}) {
  const flatById = new Map()
  for (const b of arr(bullets)) {
    if (b?.bulletId) flatById.set(String(b.bulletId), b)
  }
  const repairedNestedSyncIds = []
  const syncGroupList = (groups) => {
    for (const g of arr(groups)) {
      if (!g || !Array.isArray(g.bullets)) continue
      for (let i = 0; i < g.bullets.length; i++) {
        const nb = g.bullets[i]
        if (!nb?.bulletId) continue
        const fb = flatById.get(String(nb.bulletId))
        if (!fb) continue
        const flatText = str(fb.text || fb.rewritten || '')
        const nestedText = str(nb.text || nb.rewritten || '')
        if (flatText !== nestedText) {
          repairedNestedSyncIds.push(String(nb.bulletId))
          g.bullets[i] = { ...nb, text: flatText, rewritten: flatText }
        }
      }
    }
  }
  syncGroupList(experience)
  syncGroupList(projects)
  return {
    canonicalFlatNestedMismatchCount: 0,
    repairedCount: repairedNestedSyncIds.length,
    repairedNestedSyncIds,
  }
}

const str = (v) => (typeof v === 'string' ? v.trim() : '')
const arr = (v) => (Array.isArray(v) ? v : [])

const _BASE_TO_PAST = {
  build: 'Built', lead: 'Led', run: 'Ran', make: 'Made', write: 'Wrote', drive: 'Drove',
  send: 'Sent', take: 'Took', hold: 'Held', find: 'Found', keep: 'Kept', bring: 'Brought',
  begin: 'Began', sell: 'Sold', buy: 'Bought', grow: 'Grew', give: 'Gave', meet: 'Met',
  spend: 'Spent', teach: 'Taught', think: 'Thought', manage: 'Managed', create: 'Created',
  reduce: 'Reduced', automate: 'Automated', develop: 'Developed', deliver: 'Delivered',
  design: 'Designed', implement: 'Implemented', improve: 'Improved', optimize: 'Optimized',
  launch: 'Launched', execute: 'Executed', coordinate: 'Coordinated', streamline: 'Streamlined',
  deploy: 'Deployed', analyze: 'Analyzed', architect: 'Architected', configure: 'Configured',
  migrate: 'Migrated', integrate: 'Integrated', establish: 'Established', produce: 'Produced',
}
const _PROTECTED_COMPOUND_WORDS = new Set([
  'netsuite', 'powerbi', 'github', 'postgresql', 'fastapi', 'javascript', 'typescript',
  'devops', 'linkedin', 'youtube', 'salesforce', 'hubspot', 'workday', 'servicenow',
  'bigquery', 'sharepoint', 'quickbooks', 'mysql', 'mongodb', 'airflow', 'snowflake',
  'databricks', 'elasticsearch', 'kubernetes', 'terraform', 'cloudflare', 'graphql',
  'within', 'without', 'throughout', 'understand', 'withstanding', 'otherwise', 'nevertheless',
])

const _GATE_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'that', 'this', 'over', 'across', 'using',
  'have', 'has', 'had', 'were', 'was', 'are', 'been', 'will', 'can', 'per', 'all', 'via',
  'than', 'then', 'when', 'where', 'which', 'who', 'not', 'but', 'our', 'their', 'its',
  'within', 'without', 'through', 'between', 'after', 'before', 'during', 'under', 'above',
  'more', 'most', 'also', 'both', 'each', 'such', 'only', 'into', 'onto', 'upon', 'about',
])
const _INTERNAL_LEAK_RE = /(?:\((?:E[1-9])\)|\[(?:E[1-9])\]|\bE[1-9]:\s*|\[object Object\]|```(?:json|markdown|md)?\b|\b(?:undefined|NaN)\b)/gi
const _DANGLING_TAIL_WORDS = new Set([
  'and', 'or', 'but', 'with', 'for', 'of', 'to', 'in', 'on', 'at', 'by', 'from',
  'into', 'via', 'as', 'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'such',
  'using', 'leveraging', 'delivering',
])

/**
 * Strip internal leaks (E1-E9 tags, [object Object], markdown fences, bare undefined/NaN)
 * and normalize whitespace.
 */
export function scanAndStripInternalLeaks(text = '') {
  const before = String(text || '')
  let t = before.replace(_INTERNAL_LEAK_RE, ' ')
  t = t.replace(/\bnull\b(?!\s+(?:value|pointer|check|safety|handling|byte))/gi, ' ')
  t = t.replace(/\s+([.,;:])/g, '$1').replace(/\s{2,}/g, ' ').trim()
  return { text: t, stripped: t !== before.trim() }
}

/**
 * Detect non-stopword tokens repeated >= minCount times in a single bullet.
 */
export function findStuffedKeywords(text = '', minCount = 3) {
  const tokens = String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(/\s+/).filter(Boolean)
  const counts = new Map()
  for (const tok of tokens) {
    if (tok.length < 3 || _GATE_STOPWORDS.has(tok) || /^\d+$/.test(tok)) continue
    counts.set(tok, (counts.get(tok) || 0) + 1)
  }
  return [...counts.entries()].filter(([, n]) => n >= minCount)
}

/**
 * Enforce maxCount (default 2) repetitions of any non-stopword keyword per bullet.
 * Removes redundant 3rd+ occurrences cleanly; falls back to original if original is clean.
 */
export function repairKeywordStuffing(text = '', original = '', maxCount = 2) {
  const input = String(text || '').trim()
  if (!input) return { text: input, repaired: false, stuffedTokens: [] }
  const initialStuffed = findStuffedKeywords(input, maxCount + 1)
  if (initialStuffed.length === 0) return { text: input, repaired: false, stuffedTokens: [] }

  // Remove redundant 3rd+ occurrences of stuffed tokens in-place (keeping grammar clean)
  const seen = new Map()
  const stuffedSet = new Set(initialStuffed.map(([w]) => w))
  const words = input.split(/\s+/)
  const kept = []
  for (const w of words) {
    const clean = w.toLowerCase().replace(/[^a-z0-9]/g, '')
    if (stuffedSet.has(clean)) {
      const c = (seen.get(clean) || 0) + 1
      seen.set(clean, c)
      if (c > maxCount) continue
    }
    kept.push(w)
  }
  let repaired = kept.join(' ').replace(/\s+([.,;:])/g, '$1').replace(/([,;:])\s*([.,;:])/g, '$2').replace(/\s{2,}/g, ' ').trim()
  if (repaired && !/[.!?]$/.test(repaired)) repaired += '.'

  // If still stuffed or too short, prefer original when original is cleaner
  if (findStuffedKeywords(repaired, maxCount + 1).length > 0 || repaired.split(/\s+/).length < 6) {
    const origTrim = String(original || '').trim()
    if (origTrim && findStuffedKeywords(origTrim, maxCount + 1).length === 0) {
      repaired = origTrim
    }
  }
  return {
    text: repaired,
    repaired: repaired !== input,
    stuffedTokens: initialStuffed.map(([w, n]) => `${w}x${n}`),
  }
}

/**
 * Restore past-tense leading verb when rewrite erroneously downgrades it (e.g. Built -> Build)
 * for past roles. Current roles preserve present tense.
 */
export function restoreLeadingPastTense(rewritten = '', original = '', { isCurrentRole = false } = {}) {
  const rw = String(rewritten || '').trim()
  const orig = String(original || '').trim()
  if (!rw || !orig || isCurrentRole) return rw
  const origLead = orig.match(/^([A-Za-z]+)/)?.[1] || ''
  const rwLead = rw.match(/^([A-Za-z]+)/)?.[1] || ''
  if (!origLead || !rwLead) return rw
  const expectedPast = _BASE_TO_PAST[rwLead.toLowerCase()]
  if (!expectedPast) return rw
  if (origLead.toLowerCase() === expectedPast.toLowerCase() && rwLead.toLowerCase() !== expectedPast.toLowerCase()) {
    return expectedPast + rw.slice(rwLead.length)
  }
  return rw
}

/**
 * Separate accidentally merged lowercase preposition/word joins (e.g. implementationwith -> implementation with)
 * while leaving brand/camelCase words (NetSuite, PowerBI, etc.) and original tokens untouched.
 */
export function repairWeaveBoundarySpacing(text = '', original = '') {
  const origLower = String(original || '').toLowerCase()
  return String(text || '').replace(/\b([a-z]{6,})(with|from|into|using|across|through|stock)\b/gi, (full, left, right) => {
    const low = full.toLowerCase()
    // Preserve camelCase brands (e.g. NetSuite, PowerBI) & protected words & original verbatim tokens
    if (/[a-z][A-Z]/.test(full)) return full
    if (_PROTECTED_COMPOUND_WORDS.has(low)) return full
    if (origLower && origLower.includes(low)) return full
    return `${left} ${right}`
  })
}

const _METRIC_TOKEN_RE = /(?:\$\s*\d+(?:[.,]\d+)?(?:\s*[kmb])?|\b\d+(?:\.\d+)?\s*(?:%|percent|x|k|m|b|hrs?|hours?|days?|weeks?|months?|years?|yrs?)\b|\b\d+(?:,\d{3})+\b|\bacross\s+\d+\s+[a-z]+\b)/i

/**
 * Cleanly condense bullets exceeding maxWords (HARD CAP 32 words).
 * Prioritizes preserving the numeric/outcome metric clause joined to a clean
 * leading action clause, never cutting mid-list with a dangling fragment.
 */
export function condenseVerboseBullet(text = '', maxWords = 32) {
  let clean = String(text || '').replace(/\s+/g, ' ').trim()
  if (!clean) return clean
  // Step 5: Never ship an unclosed trailing parenthetical (e.g. "(about 50 % before.")
  const openCount = (clean.match(/\(/g) || []).length
  const closeCount = (clean.match(/\)/g) || []).length
  if (openCount > closeCount) {
    clean = clean.replace(/\s*\([^)]*$/, '').replace(/[,;:\s]+$/, '').trim()
    if (clean && !/[.!?]$/.test(clean)) clean += '.'
  }
  const words = clean.split(' ')
  if (words.length <= maxWords) return clean

  const finalize = (s) => {
    let strVal = String(s || '').replace(/\s+/g, ' ').trim()
    const oc = (strVal.match(/\(/g) || []).length
    const cc = (strVal.match(/\)/g) || []).length
    if (oc > cc) {
      strVal = strVal.replace(/\s*\([^)]*$/, '').replace(/[,;:\s]+$/, '').trim()
    }
    const tokens = strVal.split(' ').filter(Boolean)
    const clipped = tokens.length > maxWords ? tokens.slice(0, maxWords) : tokens
    while (clipped.length > 6 && _DANGLING_TAIL_WORDS.has(clipped[clipped.length - 1].toLowerCase().replace(/[^a-z]/g, ''))) {
      clipped.pop()
    }
    let out = clipped.join(' ').replace(/[,;:\s]+$/, '')
    // Final balance guard after word slicing
    if ((out.match(/\(/g) || []).length > (out.match(/\)/g) || []).length) {
      out = out.replace(/\s*\([^)]*$/, '').replace(/[,;:\s]+$/, '').trim()
    }
    return out + '.'
  }

  // 1. Prefer complete sentence boundary within maxWords (keep metric-bearing sentences first)
  const sentences = clean.split(/(?<=[.!?])\s+/).filter(Boolean)
  if (sentences.length > 1) {
    const withMetric = sentences.filter((s) => _METRIC_TOKEN_RE.test(s))
    const ordered = withMetric.length > 0 ? withMetric : sentences
    let acc = ''
    for (const s of ordered) {
      const next = acc ? `${acc} ${s}` : s
      if (next.split(' ').length <= maxWords) acc = next
      else if (!acc) break
    }
    if (acc && acc.split(' ').length >= 8) return finalize(acc)
  }

  // 2. Metric-preserving lead action + outcome clause extraction (drops middle list filler)
  const outcomeMatch = clean.match(/\b((?:across\s+\d+\s+[a-z]+\s+)?(?:to\s+(?:reduce|lower|improve|increase|save|cut|boost|drive|deliver|achieve|accelerate|eliminate)|(?:reducing|lowering|improving|increasing|saving|cutting|boosting|driving|delivering|achieving|accelerating|eliminating))\b[^.;]*?\d+(?:[.,]\d+)?(?:\s*(?:%|percent|x|k|m|b|[a-z]+))?[^,.;]*?)(?=\s+(?:while(?:\s+also)?|by\s+also|and\s+also|whereas|including)\b|[,.;]|$)/i)
  if (outcomeMatch && outcomeMatch[1]) {
    const outcomeClause = outcomeMatch[1].replace(/[,;:\s]+$/, '').trim()
    const outcomeWords = outcomeClause.split(/\s+/).filter(Boolean)
    const beforeOutcome = clean.slice(0, outcomeMatch.index).trim()

    // Pick a clean leading action phrase (cut before a verbose list opener like "spanning"/"including"/"covering")
    let leadClause = beforeOutcome.split(/\s+\b(?:spanning|including|covering|encompassing|involving)\b\s+/i)[0] || beforeOutcome
    // Never keep a trailing comma-list fragment
    if (leadClause.includes(',')) {
      leadClause = leadClause.split(',')[0].trim()
    }
    leadClause = leadClause.replace(/[,;:\s]+$/, '').trim()

    const maxLeadWords = maxWords - outcomeWords.length
    if (leadClause && maxLeadWords >= 4 && outcomeWords.length > 0 && outcomeWords.length < maxWords) {
      const leadWords = leadClause.split(/\s+/).filter(Boolean)
      const trimmedLead = leadWords.length > maxLeadWords ? leadWords.slice(0, maxLeadWords) : leadWords
      while (trimmedLead.length > 4 && _DANGLING_TAIL_WORDS.has(trimmedLead[trimmedLead.length - 1].toLowerCase().replace(/[^a-z]/g, ''))) {
        trimmedLead.pop()
      }
      const joined = `${trimmedLead.join(' ')} ${outcomeClause}`.replace(/\s{2,}/g, ' ').trim()
      if (joined.split(' ').length <= maxWords && _METRIC_TOKEN_RE.test(joined)) {
        return finalize(joined)
      }
    }
  }

  // 3. Clause-boundary fallback: avoid ending mid-list on a dangling fragment like "..., vendor."
  const rawClauses = clean.split(/,\s+|;\s+/).map((c) => c.trim()).filter(Boolean)
  if (rawClauses.length > 1) {
    const first = rawClauses[0]
    const metricClause = rawClauses.slice(1).find((c) => _METRIC_TOKEN_RE.test(c))
    if (metricClause) {
      const combined = `${first}, ${metricClause}`
      if (combined.split(' ').length <= maxWords) return finalize(combined)
    }
    let acc = first
    for (let i = 1; i < rawClauses.length; i++) {
      const c = rawClauses[i]
      // Skip short bare noun list items when approaching cap
      if (c.split(/\s+/).length <= 2 && !_METRIC_TOKEN_RE.test(c)) break
      const next = `${acc}, ${c}`
      if (next.split(' ').length <= maxWords) acc = next
      else break
    }
    // Strip trailing short comma-list fragment if any
    const accParts = acc.split(/,\s+/)
    while (accParts.length > 1 && accParts[accParts.length - 1].split(/\s+/).length <= 2 && !_METRIC_TOKEN_RE.test(accParts[accParts.length - 1])) {
      accParts.pop()
    }
    const cleanAcc = accParts.join(', ')
    if (cleanAcc && cleanAcc.split(' ').length >= 6) return finalize(cleanAcc)
  }

  // 4. Hard-cap fallback: trim to maxWords and drop any dangling trailing word
  return finalize(clean)
}

export const BANNED_WORDS_LIST = [
  'seamless', 'leveraging', 'spearheaded', 'synergy', 'synergies',
  'dynamic', 'impactful', 'cutting-edge', 'results-driven', 'detail-oriented',
  'team player', 'go-getter', 'utilize', 'in order to', 'responsible for',
  'tasked with', 'various', 'numerous', 'multiple', 'excellence',
  'world-class', 'best-in-class', 'passionate about',
]

const _BANNED_WORD_RE = new RegExp(
  `\\b(?:${BANNED_WORDS_LIST.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`,
  'gi'
)

const _BANNED_SWAPS = [
  [/\bin order to\b/gi, 'to'],
  [/\butilize\b/gi, 'use'],
  [/\bspearheaded\b/gi, (m) => (m[0] === 'S' ? 'Led' : 'led')],
  [/\bleveraging\b/gi, 'using'],
  [/\bresponsible for\b/gi, (m) => (m[0] === 'R' ? 'Managed' : 'managed')],
  [/\btasked with\b/gi, (m) => (m[0] === 'T' ? 'Executed' : 'executed')],
  [/\bpassionate about\b/gi, 'focused on'],
  [/\b(?:seamless|dynamic|impactful|cutting-edge|results-driven|detail-oriented|world-class|best-in-class|various|numerous|multiple)\b\s*/gi, ''],
  [/\b(?:team player|go-getter|synergy|synergies|excellence)\b/gi, ''],
]

export function findBannedWords(text = '') {
  const s = String(text || '')
  if (!s) return []
  const matches = s.match(_BANNED_WORD_RE) || []
  return [...new Set(matches.map((m) => m.toLowerCase()))]
}

export function repairBannedWords(text = '') {
  const before = String(text || '').trim()
  if (!before) return { text: before, repaired: false, found: [] }
  const found = findBannedWords(before)
  if (found.length === 0) return { text: before, repaired: false, found: [] }
  let t = before
  for (const [re, rep] of _BANNED_SWAPS) {
    t = t.replace(re, rep)
  }
  t = t
    .replace(/\s+([.,;:])/g, '$1')
    .replace(/([,;:])\s*([.,;:])/g, '$2')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[,;:\s]+/, '')
    .trim()
  if (t && /^[a-z]/.test(t) && /^[A-Z]/.test(before)) {
    t = t[0].toUpperCase() + t.slice(1)
  }
  if (t && !/[.!?]$/.test(t) && /[.!?]$/.test(before)) t += '.'
  return { text: t, repaired: t !== before, found }
}

/**
 * Remove consecutive/repeated 6-word duplicate phrases inside a single bullet.
 */
export function repairDuplicatePhrases(text = '', minWords = 6) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean)
  if (words.length < minWords * 2) return { text: String(text || '').trim(), repaired: false }
  const seen = new Set()
  const out = []
  let i = 0
  let repaired = false
  while (i < words.length) {
    if (i + minWords <= words.length) {
      const gram = words.slice(i, i + minWords).map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, '')).join(' ')
      if (gram && seen.has(gram)) {
        i += minWords
        repaired = true
        continue
      }
      if (gram) seen.add(gram)
    }
    out.push(words[i])
    i += 1
  }
  const finalText = out.join(' ').replace(/\s+([.,;:])/g, '$1').replace(/([,;:])\s*([.,;:])/g, '$2').trim()
  return { text: finalText, repaired }
}

function extractProtectedNumbers(text = '') {
  const matches = String(text || '').match(/\$\s*\d+(?:[.,]\d+)?(?:\s*[kmb])?|\b\d+(?:[.,]\d+)?%|\b\d+(?:,\d{3})+\b|\b\d+(?:\.\d+)?\b/gi) || []
  return [...new Set(matches.map((m) => m.replace(/\s+/g, '').toLowerCase()))]
}

function extractProtectedAcronyms(text = '') {
  const matches = String(text || '').match(/\b[A-Z][A-Z0-9]{1,7}\b/g) || []
  const skip = new Set(['THE', 'AND', 'FOR', 'WITH', 'USA', 'KPI', 'OKR', 'ROI'])
  return [...new Set(matches.filter((m) => !skip.has(m)))]
}

/**
 * Anchored-only weave check: verifies the skill has an actual lexical/token anchor
 * in the original bullet work (prevents unanchored skill_no_sense weaves).
 * Zero candidate-specific terms.
 */
export function isWeaveAnchoredInOriginal(skill = '', originalText = '') {
  const s = String(skill || '').trim().toLowerCase()
  const orig = String(originalText || '').trim().toLowerCase()
  if (!s || !orig) return false
  if (orig.includes(s)) return true
  const tokens = s.replace(/[^a-z0-9]+/g, ' ').split(/\s+/).filter((t) => t.length >= 3 && !_GATE_STOPWORDS.has(t))
  if (tokens.length === 0) return false
  return tokens.some((tok) => {
    const stem = tok.length >= 5 ? tok.slice(0, 5) : tok
    return orig.includes(stem)
  })
}

/**
 * Repair Loop: B-FIRST (deterministic trim + stuffing + banned + dupes),
 * with HARD PRESERVATION GUARD verifying (a) numbers, (b) original tools, (c) woven skill.
 * FALLBACK A: if trimming drops ANY protected atom OR still fails the hard gate,
 * rollback to cleaned original text AND emit a clear adminFlag.
 */
export function trimBulletWithPreservationGuard(rawText = '', originalText = '', {
  assignedSkills = [],
  bulletId = 'unknown',
  isCurrentRole = false,
  maxWords = 32,
} = {}) {
  const orig = String(originalText || '').trim()
  const raw = String(rawText || '').trim()
  const rawLower = raw.toLowerCase()

  const protectedNums = extractProtectedNumbers(raw)
  const protectedTools = extractProtectedAcronyms(orig).filter((t) => raw.toUpperCase().includes(t))
  const protectedWoven = arr(assignedSkills).filter((sk) => sk && rawLower.includes(String(sk).toLowerCase()))

  // B FIRST: deterministic cleanup & trim
  const spaced = repairWeaveBoundarySpacing(raw, orig)
  const leaked = scanAndStripInternalLeaks(spaced)
  const duped = repairDuplicatePhrases(leaked.text, 6)
  const banned = repairBannedWords(duped.text)
  const tensed = restoreLeadingPastTense(banned.text, orig, { isCurrentRole })
  const stuffed = repairKeywordStuffing(tensed, orig, 2)
  const trimmed = condenseVerboseBullet(stuffed.text, maxWords)

  // Check preservation of all 3 protected atom classes
  const trimmedLower = trimmed.toLowerCase()
  const trimmedCompact = trimmedLower.replace(/\s+/g, '')
  const droppedNums = protectedNums.filter((n) => !trimmedCompact.includes(n))
  const droppedTools = protectedTools.filter((t) => !trimmed.toUpperCase().includes(t))
  const droppedWoven = protectedWoven.filter((sk) => !trimmedLower.includes(String(sk).toLowerCase()))
  const droppedAtoms = [
    ...droppedNums.map((x) => `number:${x}`),
    ...droppedTools.map((x) => `tool:${x}`),
    ...droppedWoven.map((x) => `woven:${x}`),
  ]

  const postGate = evaluateShippedHardGate([{ bulletId, text: trimmed, original: orig }], '')
  if (droppedAtoms.length === 0 && !postGate.blocked) {
    return { text: trimmed, mode: 'trimmed_B', rolledBack: false, adminFlag: null, droppedAtoms: [] }
  }

  // FALLBACK A: rollback to cleaned original text + explicit adminFlag
  const fallbackBase = orig || trimmed
  const cleanOrig = condenseVerboseBullet(
    repairKeywordStuffing(
      repairBannedWords(
        repairDuplicatePhrases(
          scanAndStripInternalLeaks(fallbackBase).text,
          6
        ).text
      ).text,
      fallbackBase,
      2
    ).text,
    maxWords
  )
  return {
    text: cleanOrig,
    mode: 'rollback_A',
    rolledBack: true,
    droppedAtoms,
    adminFlag: {
      bulletId,
      rule: 'trim_guard_rollback',
      reason: droppedAtoms.length > 0
        ? `Deterministic trim dropped protected atom(s): ${droppedAtoms.join(', ')}`
        : `Post-trim hard gate failed: ${postGate.hardFails.map((f) => f.rule).join(', ')}`,
    },
  }
}

/**
 * Dynamic density-aware suggested metric cap (no baselines, no dollars).
 * - Number-dense (>=70%): 0-1 suggested metric
 * - Number-sparse (<25%): up to 6 total / 4 per role
 * - Middle (25-69%): proportional within 6 total / 4 per role
 */
export function computeDynamicMetricCap(bullets = []) {
  const list = arr(bullets).filter((b) => str(b?.original || b?.originalText || b?.text))
  const total = list.length
  const quantified = list.filter((b) => extractProtectedNumbers(str(b?.original || b?.originalText || b?.text)).length > 0).length
  const density = total > 0 ? quantified / total : 0
  if (density >= 0.7) {
    return { tier: 'dense', density: Number(density.toFixed(3)), maxSuggestedTotal: 1, maxPerRole: 1 }
  }
  if (density < 0.25) {
    return { tier: 'sparse', density: Number(density.toFixed(3)), maxSuggestedTotal: 6, maxPerRole: 4 }
  }
  const scaled = Math.max(1, Math.min(6, Math.round((1 - density) * 8)))
  return { tier: 'middle', density: Number(density.toFixed(3)), maxSuggestedTotal: scaled, maxPerRole: Math.min(4, scaled) }
}

/**
 * Roles ended more than 7 years ago receive ZERO suggested metrics.
 */
export function isRoleEligibleForSuggestedMetric(dateRange = '', nowYear = new Date().getFullYear()) {
  const s = String(dateRange || '').trim()
  if (!s) return true
  if (/\b(?:present|current|now)\b/i.test(s)) return true
  const years = s.match(/\b(?:19|20)\d{2}\b/g)
  if (!years || years.length === 0) return true
  const endYear = Number(years[years.length - 1])
  if (!Number.isFinite(endYear)) return true
  return (nowYear - endYear) <= 7
}

/**
 * Detects whether side projects appear unrelated to primary experience domain (hijack guard).
 */
export function detectSideProjectDomainHijack(experiences = [], projects = []) {
  const expText = arr(experiences).map((e) => `${str(e?.roleTitle || e?.role)} ${arr(e?.bullets).map((b) => str(b?.text || b)).join(' ')}`).join(' ').toLowerCase()
  const projText = arr(projects).map((p) => `${str(p?.title || p?.name)} ${arr(p?.bullets).map((b) => str(b?.text || b)).join(' ')}`).join(' ').toLowerCase()
  if (!expText || !projText) return { hijackRisk: false, overlapRatio: 1 }
  const expTokens = new Set(expText.replace(/[^a-z0-9]+/g, ' ').split(/\s+/).filter((t) => t.length >= 4 && !_GATE_STOPWORDS.has(t)))
  const projTokens = [...new Set(projText.replace(/[^a-z0-9]+/g, ' ').split(/\s+/).filter((t) => t.length >= 4 && !_GATE_STOPWORDS.has(t)))]
  if (projTokens.length === 0) return { hijackRisk: false, overlapRatio: 1 }
  const shared = projTokens.filter((t) => expTokens.has(t)).length
  const overlapRatio = Number((shared / projTokens.length).toFixed(2))
  return { hijackRisk: overlapRatio < 0.15, overlapRatio }
}

/**
 * Enforce strictly <= 3 sentences/lines AND <= 60 words in the shipped summary.
 */
export function enforceSummaryThreeLines(summary = '', maxWords = 60) {
  const s = String(summary || '').replace(/\s+/g, ' ').trim()
  if (!s) return ''
  const sentences = s.match(/[^.!?]+[.!?]*/g)?.map((x) => x.trim()).filter(Boolean) || []
  let out = sentences.slice(0, 3).join(' ').trim()
  const words = out.split(/\s+/).filter(Boolean)
  if (words.length > maxWords) {
    // Prefer dropping 3rd sentence before word-slicing
    if (sentences.length >= 3 && sentences.slice(0, 2).join(' ').split(/\s+/).length <= maxWords) {
      out = sentences.slice(0, 2).join(' ').trim()
    } else {
      out = condenseVerboseBullet(out, maxWords)
    }
  }
  return out
}

/**
 * Blocking hard ship gate evaluated on FINAL shipped bullets & summary.
 * shipGate.blocked is NEVER false when hardFails.length > 0.
 */
export function evaluateShippedHardGate(cleanBullets = [], cleanSummary = '') {
  const hardFails = []
  for (const b of arr(cleanBullets)) {
    const id = str(b?.bulletId) || 'unknown'
    const text = str(b?.text || b?.rewritten)
    const orig = str(b?.original || b?.originalText)
    const wc = text ? text.split(/\s+/).filter(Boolean).length : 0
    if (wc > 32) {
      hardFails.push({ rule: 'verbose_bullet', bulletId: id, detail: `${wc} words > 32 hard cap` })
    }
    if ((text.match(/\(/g) || []).length > (text.match(/\)/g) || []).length) {
      hardFails.push({ rule: 'unclosed_paren', bulletId: id, detail: 'Unclosed parenthesis in shipped bullet' })
    }
    const stuffed = findStuffedKeywords(text, 3)
    if (stuffed.length > 0) {
      hardFails.push({ rule: 'keyword_stuffing', bulletId: id, detail: stuffed.map(([w, n]) => `${w}x${n}`).join(', ') })
    }
    const banned = findBannedWords(text)
    if (banned.length > 0) {
      hardFails.push({ rule: 'banned_word', bulletId: id, detail: banned.join(', ') })
    }
    if (_INTERNAL_LEAK_RE.test(text)) {
      hardFails.push({ rule: 'internal_leak', bulletId: id, detail: 'Internal token/code leaked in shipped text' })
    }
    _INTERNAL_LEAK_RE.lastIndex = 0
    if (hasTackedWeaveClause(text, orig)) {
      hardFails.push({ rule: 'dangling_tail', bulletId: id, detail: 'Newly appended dangling weave tail present' })
    }
  }
  const sumStr = String(cleanSummary || '')
  const sumBanned = findBannedWords(sumStr)
  if (sumBanned.length > 0) {
    hardFails.push({ rule: 'banned_word', bulletId: 'summary', detail: sumBanned.join(', ') })
  }
  const sumSentences = sumStr.match(/[^.!?]+[.!?]*/g)?.map((x) => x.trim()).filter(Boolean) || []
  if (sumSentences.length > 3) {
    hardFails.push({ rule: 'summary_over_3_lines', bulletId: 'summary', detail: `${sumSentences.length} sentences > 3` })
  }
  if (_INTERNAL_LEAK_RE.test(sumStr)) {
    hardFails.push({ rule: 'internal_leak', bulletId: 'summary', detail: 'Internal token/code leaked in summary' })
  }
  _INTERNAL_LEAK_RE.lastIndex = 0
  return {
    blocked: hardFails.length > 0,
    hardFailCount: hardFails.length,
    hardFails,
  }
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value
  Object.freeze(value)
  for (const key of Object.keys(value)) {
    deepFreeze(value[key])
  }
  return value
}

function groupBulletsBySection(bullets = []) {
  const experience = []
  const projects = []
  const expByKey = new Map()
  const projByKey = new Map()

  for (const b of arr(bullets)) {
    if (!b || typeof b !== 'object') continue
    const text = resolveShippedRewriteText(b)
    const section = str(b.section || 'experience').toLowerCase()
    const orig = typeof b.original === 'string' ? b.original : (typeof b.originalText === 'string' ? b.originalText : '')
    const addedKeywords = arr(b.addedKeywords).filter((x) => typeof x === 'string' && x.trim())
    const textLower = String(text || '').toLowerCase()
    const verifiedInTextKeywords = addedKeywords.filter((k) => textLower.includes(k.trim().toLowerCase()))
    const entry = {
      bulletId: b.bulletId || null,
      original: orig,
      originalText: orig,
      text,
      rewritten: text,
      woven: verifiedInTextKeywords.length > 0,
      isNewAdded: Boolean(b.isNewAdded) || verifiedInTextKeywords.length > 0,
      addedMetrics: arr(b.addedMetrics).filter((x) => typeof x === 'string' && x.trim()),
      addedKeywords,
      metricStatus: b.metricStatus || 'none',
      needsConfirmation: Boolean(b.needsConfirmation),
      suggestedBaseline: str(b.suggestedBaseline) || null,
    }
    if (/^projects?$/.test(section)) {
      const title = str(b.projectName || b.projectTitle || b.roleTitle || b.company || 'Project')
      if (!projByKey.has(title)) {
        const group = { title, dates: str(b.dates), bullets: [] }
        projByKey.set(title, group)
        projects.push(group)
      }
      projByKey.get(title).bullets.push(entry)
    } else {
      const key = `${str(b.company)}|${str(b.roleTitle)}|${str(b.dates)}`
      if (!expByKey.has(key)) {
        const group = {
          company: str(b.company),
          roleTitle: str(b.roleTitle),
          dates: str(b.dates),
          isCurrentRole: b.isCurrentRole === true,
          bullets: [],
        }
        expByKey.set(key, group)
        experience.push(group)
      }
      expByKey.get(key).bullets.push(entry)
    }
  }
  return { experience, projects }
}

/**
 * Compute weave counts strictly from the final shipped bullets + plan.
 */
export function computeShippedWeaveCounts(bullets = [], weavePlan = null) {
  const anchoredWoven = []
  const unverifiedCountByKey = new Set()
  const allowedAssignments = new Map(
    arr(weavePlan?.skillAssignments).map((a) => [
      `${str(a?.skill).toLowerCase()}|${str(a?.bulletId)}`,
      a,
    ])
  )
  for (const b of arr(bullets)) {
    if (!b || typeof b !== 'object') continue
    const origRaw = str(typeof b.original === 'string' ? b.original : (typeof b.originalText === 'string' ? b.originalText : ''))
    const rwRaw = str(resolveShippedRewriteText(b))
    // Sprint 5B shipped-truth invariant: NEVER count a skill as woven on a
    // verbatim-unchanged bullet or one carrying a tacked/meta clause.
    if (!rwRaw || rwRaw.replace(/\s+/g, ' ').toLowerCase() === origRaw.replace(/\s+/g, ' ').toLowerCase()) continue
    if (hasTackedWeaveClause(rwRaw, origRaw)) continue
    const text = rwRaw.toLowerCase()
    const keywords = arr(b.addedKeywords).filter((k) => typeof k === 'string' && k.trim())
    for (const kw of keywords) {
      const normKw = kw.trim().toLowerCase()
      if (!text.includes(normKw)) continue
      const key = `${normKw}|${str(b.bulletId)}`
      const entry = {
        skill: kw.trim(),
        bulletId: b.bulletId || null,
        anchored: allowedAssignments.size ? allowedAssignments.has(key) : true,
      }
      if (!unverifiedCountByKey.has(key)) {
        unverifiedCountByKey.add(key)
        anchoredWoven.push(entry)
      }
    }
  }
  const wallOnlyPrepVerify = arr(weavePlan?.wallOnlyPrepVerify).map((w) => ({
    skill: w?.skill || '',
    lane: w?.lane || 'prep_doc_only',
    reason: w?.reason || '',
  })).filter((w) => w.skill)
  const target = Number.isFinite(weavePlan?.weaveGate?.target)
    ? weavePlan.weaveGate.target
    : 6
  const wovenTotal = anchoredWoven.filter((w) => w.anchored).length
  const shortfall = Math.max(0, target - wovenTotal)
  return {
    target,
    wovenTotal,
    totalInText: anchoredWoven.length,
    anchoredWoven,
    wallOnlyPrepVerify,
    shortfall,
    honestShortfall: shortfall > 0,
    source: 'shipped_bullets',
  }
}

/**
 * Recompute density strictly from final shipped bullet text.
 */
export function computeShippedDensity(bullets = []) {
  const normalized = arr(bullets).map((b) => ({
    ...b,
    rewritten: resolveShippedRewriteText(b),
  }))
  const shipped = computeBulletDensity(normalized)
  const original = computeOriginalBulletDensity(normalized)
  return {
    total: shipped.total,
    quantified: shipped.quantified,
    unquantified: shipped.unquantified,
    quantifiedPct: shipped.quantifiedPct,
    densityPct: shipped.quantifiedPct,
    density: shipped.density,
    originalQuantified: original.quantified,
    originalUnquantified: original.unquantified,
    originalQuantifiedPct: original.quantifiedPct,
    source: 'shipped_bullets',
  }
}

/**
 * Build canonical shippedResume strictly from the final post-gate state.
 */
function flattenMetaValue(val) {
  if (!val) return ''
  if (typeof val === 'string') return val.trim()
  if (Array.isArray(val)) return val.map(flattenMetaValue).filter(Boolean).join(' ')
  if (typeof val === 'object') {
    return ['label', 'name', 'title', 'city', 'state', 'country', 'region', 'text', 'value']
      .map((k) => (typeof val[k] === 'string' ? val[k].trim() : ''))
      .filter(Boolean)
      .join(' ')
  }
  return ''
}

/**
 * Sprint 5N: Strict entity-only metadata corpus.
 * Explicitly EXCLUDES rawText, metadata.rawTextPreview, summary.text,
 * bullets[] bodies, description, techStack, and skills[] so a fabricated tool
 * present only in skills[]/rawText still strictly triggers extra_tool_atom.
 */
function buildDynamicEntityCorpus({
  headline = '',
  bullets = [],
  canonicalResume = null,
} = {}) {
  const tokenSet = new Set()
  const addText = (val) => {
    const t = flattenMetaValue(val)
    if (!t) return
    for (const tok of t.split(/\s+/)) {
      const cleaned = tok.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9+#./-]+$/g, '').trim()
      if (cleaned.length >= 2) tokenSet.add(cleaned)
    }
  }
  addText(headline)
  const cr = canonicalResume && typeof canonicalResume === 'object' ? canonicalResume : null
  if (cr) {
    if (cr.candidate && typeof cr.candidate === 'object') {
      for (const k of ['name', 'headline', 'targetRole', 'presentRole', 'presentCompany']) {
        addText(cr.candidate[k])
      }
      if (cr.candidate.contact && typeof cr.candidate.contact === 'object') {
        addText(cr.candidate.contact.location)
      }
    }
    if (cr.timeline?.currentRole && typeof cr.timeline.currentRole === 'object') {
      addText(cr.timeline.currentRole.role)
      addText(cr.timeline.currentRole.company)
    }
    for (const exp of [...arr(cr.experiences), ...arr(cr.experience)]) {
      if (!exp || typeof exp !== 'object') continue
      for (const k of ['company', 'companyName', 'employer', 'organization', 'client', 'location', 'city', 'state', 'country', 'role', 'roleTitle', 'jobTitle']) {
        addText(exp[k])
      }
    }
    for (const proj of arr(cr.projects)) {
      if (!proj || typeof proj !== 'object') continue
      for (const k of ['title', 'name', 'projectName', 'projectTitle', 'client', 'organization']) {
        addText(proj[k])
      }
    }
    for (const edu of arr(cr.education)) {
      if (!edu || typeof edu !== 'object') continue
      for (const k of ['institution', 'school', 'university', 'college', 'location', 'city', 'state', 'country', 'degree']) {
        addText(edu[k])
      }
    }
    for (const cert of arr(cr.certifications)) {
      if (cert && typeof cert === 'object') addText(cert.issuer)
    }
  }
  for (const b of arr(bullets)) {
    if (!b || typeof b !== 'object') continue
    for (const k of ['company', 'companyName', 'employer', 'organization', 'client', 'location', 'city', 'state', 'country', 'projectName', 'projectTitle', 'roleTitle', 'role', 'jobTitle', 'school', 'institution', 'university']) {
      addText(b[k])
    }
  }
  return [...tokenSet].join(' ')
}

export function buildShippedResume({
  summary = '',
  summarySource = 'rewrite',
  headline = '',
  bullets = [],
  categorizedSkills = null,
  yearsOfExp = null,
  weavePlan = null,
  canonicalResume = null,
} = {}) {
  const globalEntityCorpus = buildDynamicEntityCorpus({ summary, headline, bullets, canonicalResume })
  const revertedBullets = []
  const traceTelemetry = []
  const trimAdminFlags = []
  const weaveTelemetry = {
    checkedCount: 0,
    eligibleCount: 0,
    wovenCount: 0,
    appliedCount: 0,
    wovenSkills: [],
    unanchoredBlocked: [],
  }
  const dynamicMetricCap = computeDynamicMetricCap(bullets)
  const cleanBullets = arr(bullets).map((b) => {
    const origRaw = typeof b.original === 'string' ? b.original : (typeof b.originalText === 'string' ? b.originalText : '')
    const rawRw = resolveShippedRewriteText(b)
    const assignedSkills = [...arr(b.addedKeywords), ...arr(b.wovenMissingSkills)].filter((k) => typeof k === 'string' && k.trim())
    const declaredMetrics = [
      ...arr(b.addedMetrics),
      ...(typeof b.suggestedBaseline === 'string' && b.suggestedBaseline.trim() ? [b.suggestedBaseline] : []),
    ].filter((x) => typeof x === 'string' && x.trim())
    // Sprint 5J/5K canonical order:
    //   1. trace (with dynamic entityCorpus)  ->  2. revert (never hard-block)  ->  3. sanitizeFinalShippedText (Option A)
    //   ->  4. groupBulletsBySection  ->  5. computeShippedWeaveCounts  ->  6. deepFreeze()
    const trace = evaluateBulletTraceability({
      bulletId: b.bulletId || null,
      originalText: origRaw,
      rewrittenText: rawRw,
      addedKeywords: assignedSkills,
      addedMetrics: declaredMetrics,
      roleCorpus: `${str(b.roleTitle)} ${str(b.company)} ${str(b.projectName)}`,
      entityCorpus: globalEntityCorpus,
      sourceIds: arr(b.sourceIds).length ? arr(b.sourceIds) : (b.bulletId ? [String(b.bulletId)] : []),
    })
    traceTelemetry.push({
      bulletId: trace.bulletId,
      ok: trace.ok,
      reverted: trace.reverted,
      rule: trace.rule,
      anchors: trace.anchors,
      maxRun: trace.maxRun,
      minAnchors: TRACE_MIN_ANCHORS,
      maxUnmatchedRun: TRACE_MAX_UNMATCHED_RUN,
      ignoredEntityTokens: trace.ignoredEntityTokens || [],
      extraAtoms: trace.extraAtoms,
    })
    let chosenRw = rawRw
    if (trace.reverted && origRaw) {
      chosenRw = origRaw
      revertedBullets.push({
        bulletId: trace.bulletId,
        rule: trace.rule,
        reason: trace.reason,
        anchors: trace.anchors,
        maxRun: trace.maxRun,
        extraAtoms: trace.extraAtoms,
        missingAtoms: trace.missingAtoms,
        sourceIds: trace.sourceIds,
      })
    }
    // Step 3 (LIVE): B-first preservation guard + fallback A rollback + adminFlag
    const preSanitizedRw = sanitizeFinalShippedText(chosenRw, origRaw, assignedSkills)
    const isCurrentRole = Boolean(b.isCurrentRole || /\b(?:present|current|now)\b/i.test(str(b.dateRange || b.dates || '')))
    const suggestedMetricEligible = isRoleEligibleForSuggestedMetric(str(b.dateRange || b.dates || ''))
    const guardRes = trimBulletWithPreservationGuard(preSanitizedRw, origRaw, {
      assignedSkills,
      bulletId: str(b.bulletId || b.id) || 'unknown',
      isCurrentRole,
      maxWords: 32,
    })
    if (guardRes.adminFlag) trimAdminFlags.push(guardRes.adminFlag)
    const rw = guardRes.text
    const rwLower = String(rw || '').toLowerCase()
    const anchoredSkills = []
    for (const sk of assignedSkills) {
      weaveTelemetry.checkedCount += 1
      const anchored = isWeaveAnchoredInOriginal(sk, origRaw)
      if (anchored) {
        weaveTelemetry.eligibleCount += 1
        anchoredSkills.push(sk)
      } else {
        weaveTelemetry.unanchoredBlocked.push({ bulletId: str(b.bulletId || b.id) || 'unknown', skill: sk })
      }
    }
    const verifiedInTextKeywords = anchoredSkills.filter((k) => rwLower.includes(k.trim().toLowerCase()))
    const isWovenInShipped = verifiedInTextKeywords.length > 0
    if (isWovenInShipped) {
      weaveTelemetry.wovenCount += 1
      weaveTelemetry.appliedCount += verifiedInTextKeywords.length
      weaveTelemetry.wovenSkills.push(...verifiedInTextKeywords)
    }
    return {
      ...b,
      schemaVersion: 'shipped-v1',
      sourceIds: trace.sourceIds,
      original: origRaw,
      originalText: origRaw,
      revertedByTraceability: trace.reverted,
      revertRule: trace.reverted ? trace.rule : null,
      trimMode: guardRes.mode,
      suggestedMetricEligible,
      woven: isWovenInShipped,
      isNewAdded: Boolean(b.isNewAdded) || isWovenInShipped,
      // Sprint 5C/5D/5J canonical invariant: .text ALWAYS holds the sanitized shipped text
      text: rw,
      rewritten: rw,
      rewrittenText: rw,
      readyToUseRewrite: rw,
    }
  })
  const rawSanitizedSummary = sanitizeFinalShippedText(summary, '')
  const summaryLeakRes = scanAndStripInternalLeaks(rawSanitizedSummary)
  const summaryBannedRes = repairBannedWords(summaryLeakRes.text)
  const summaryTruncRes = repairTruncatedSummary(summaryBannedRes.text, '')
  const cleanSummary = enforceSummaryThreeLines(summaryTruncRes.text)
  const { experience, projects } = groupBulletsBySection(cleanBullets)
  const domainHijack = detectSideProjectDomainHijack(experience, projects)
  const nestedSync = assertAndSyncFlatToNested({ bullets: cleanBullets, experience, projects })
  const shipGate = evaluateShippedHardGate(cleanBullets, cleanSummary)
  const skillsWall = categorizedSkills && typeof categorizedSkills === 'object' && !Array.isArray(categorizedSkills)
    ? Object.fromEntries(Object.entries(categorizedSkills).map(([k, v]) => [k, arr(v).slice()]))
    : {}
  const density = computeShippedDensity(cleanBullets)
  const metricGate = declaredMetricGate(cleanBullets)
  const weaves = computeShippedWeaveCounts(cleanBullets, weavePlan)
  const skillsWallCount = Object.values(skillsWall).reduce((n, list) => n + list.length, 0)

  return Object.freeze({
    schemaVersion: 'shipped-v1',
    shipGate,
    summary: str(cleanSummary),
    summarySource: str(summarySource) || 'rewrite',
    summaryTruncationRepaired: summaryTruncRes.summaryTruncationRepaired,
    headline: str(headline),
    experience,
    projects,
    bullets: cleanBullets,
    skillsWall,
    skillsWallCount,
    density,
    dynamicMetricCap,
    domainHijack,
    weaveTelemetry,
    trimAdminFlags,
    yearsOfExp: str(yearsOfExp) || null,
    metrics: {
      declared: metricGate.declared + (metricGate.dropped || 0),
      inText: metricGate.inText,
      dropped: metricGate.dropped || 0,
      source: 'shipped_bullets',
    },
    weaves,
    revertedBullets,
    traceabilityTelemetry: {
      minAnchors: TRACE_MIN_ANCHORS,
      maxUnmatchedRun: TRACE_MAX_UNMATCHED_RUN,
      canonicalResumePresent: Boolean(canonicalResume),
      entityCorpusSize: globalEntityCorpus.length,
      summaryTruncationRepaired: summaryTruncRes.summaryTruncationRepaired,
      canonicalFlatNestedMismatchCount: nestedSync.canonicalFlatNestedMismatchCount,
      repairedNestedSyncIds: nestedSync.repairedNestedSyncIds,
      totalBullets: traceTelemetry.length,
      revertedCount: revertedBullets.length,
      items: traceTelemetry,
    },
  })
}

/**
 * Build canonical shippedReport wrapping shippedResume + score, funnel,
 * plan, and unlocked state so Web/DOCX/PDF/Prep/Admin share one truth.
 */
export function buildShippedReport(report = {}, {
  bullets = null,
  yearsOfExp = null,
  unlocked = null,
  canonicalResume = null,
} = {}) {
  const ra = report?.resume_agent || {}
  const cn = report?.canonicalNumbers || {}
  const finalBullets = arr(bullets)
    .length ? arr(bullets)
    : (arr(report?.allBulletRewrites).length ? report.allBulletRewrites
      : arr(ra?.allBulletRewrites).length ? ra.allBulletRewrites
      : arr(ra?.bulletRewrites))
  const weavePlan = report?.rewriteQualityGate?.bulletEngine?.weavePlan
    || ra?.rewriteQualityGate?.bulletEngine?.weavePlan
    || null
  const summary = str(ra?.summaryOptimization?.shippedSummary)
    || str(report?.summaryOptimization?.shippedSummary)
    || str(ra?.shippedSummary)
    || str(ra?.summaryOptimization?.rewrittenSummary)
    || str(report?.executiveSummaryRewrite)
  const summarySource = str(ra?.summaryOptimization?.shippedSummarySource)
    || str(ra?.summarySource)
    || 'rewrite'
  const skillsWall = (ra?.categorizedSkills && typeof ra.categorizedSkills === 'object' && !Array.isArray(ra.categorizedSkills))
    ? ra.categorizedSkills
    : (report?.categorizedSkills && typeof report.categorizedSkills === 'object' && !Array.isArray(report.categorizedSkills))
      ? report.categorizedSkills
      : {}
  const resolvedYoe = str(yearsOfExp)
    || str(ra?.candidateSnapshot?.yearsOfExperience)
    || str(report?.user_answers?.experienceLevel)
    || str(report?.user_answers?.experience)
    || null
  const shippedResume = buildShippedResume({
    summary,
    summarySource,
    headline: str(ra?.headline) || str(report?.headline),
    bullets: finalBullets,
    categorizedSkills: skillsWall,
    yearsOfExp: resolvedYoe,
    weavePlan,
    canonicalResume: canonicalResume || report?.canonicalResume || ra?.canonicalResume || null,
  })
  const isUnlocked = typeof unlocked === 'boolean'
    ? unlocked
    : (report?.reportUnlocked === true || report?.unlocked === true)

  return deepFreeze({
    schemaVersion: 'shipped-v1',
    shipGate: shippedResume.shipGate,
    summary: shippedResume.summary,
    summarySource: shippedResume.summarySource,
    experience: shippedResume.experience,
    projects: shippedResume.projects,
    bullets: shippedResume.bullets,
    skillsWall: shippedResume.skillsWall,
    skillsWallCount: shippedResume.skillsWallCount,
    density: shippedResume.density,
    yearsOfExp: shippedResume.yearsOfExp,
    metrics: shippedResume.metrics,
    weaves: shippedResume.weaves,
    revertedBullets: shippedResume.revertedBullets,
    traceabilityTelemetry: shippedResume.traceabilityTelemetry,
    score: {
      overallScore: typeof cn.overallScore === 'number' ? cn.overallScore : null,
      partialScore: typeof cn.partialScore === 'number' ? cn.partialScore : null,
      partialMax: typeof cn.partialMax === 'number' ? cn.partialMax : null,
      measuredPillars: typeof cn.measuredPillars === 'number' ? cn.measuredPillars : 0,
      pillars: cn.pillars || null,
      resumeScore: typeof cn.resumeScore === 'number' ? cn.resumeScore : null,
      linkedinScore: typeof cn.linkedinScore === 'number' ? cn.linkedinScore : null,
    },
    funnel: cn.funnel || report?.funnel_stages || null,
    plan: report?.dynamic_action_plan || report?.action_plan || null,
    unlocked: isUnlocked,
  })
}

export default {
  buildShippedResume,
  buildShippedReport,
  computeShippedDensity,
  computeShippedWeaveCounts,
  deepFreeze,
}
