/**
 * Exact-Fault Repair Contract (shared across all critics & repair loops).
 *
 * Every critic fault must emit:
 *   { location, verbatimSpan, ruleBroken, expectedFix }
 * while preserving caller-specific fields (bulletId, type, detail, fix,
 * field, quote, expected, severity) for backward compatibility.
 *
 * Pure module: no LLM, no I/O.
 */

const s = (v) => (typeof v === 'string' ? v.trim() : '')

/**
 * Extract the first double-quoted verbatim span from a detail message,
 * falling back to an explicit span/quote or the current text snippet.
 */
function extractVerbatimSpan(issue = {}, fallbackText = '') {
  const direct = s(issue.verbatimSpan) || s(issue.span) || s(issue.quote)
  if (direct) return direct
  const detail = s(issue.detail) || s(issue.fault) || ''
  const quoted = detail.match(/"([^"]{2,220})"/)
  if (quoted) return quoted[1].trim()
  return s(fallbackText).slice(0, 220)
}

/**
 * Normalize any critic/guard issue into the canonical exact-fault shape:
 *   { location, verbatimSpan, ruleBroken, expectedFix }
 * plus all original fields preserved untouched.
 */
export function toExactFault(issue = {}, ctx = {}) {
  const raw = issue && typeof issue === 'object' ? issue : { detail: String(issue || '') }
  const location = s(raw.location)
    || s(raw.bulletId)
    || s(raw.field)
    || (ctx.defaultLocation ? s(ctx.defaultLocation) : 'resume')
  const fallbackText = typeof ctx.textByLocation === 'function'
    ? ctx.textByLocation(location)
    : (ctx.currentText || '')
  const verbatimSpan = extractVerbatimSpan(raw, fallbackText)
  const ruleBroken = s(raw.ruleBroken)
    || s(raw.type)
    || s(raw.rule)
    || s(raw.check)
    || 'validation_fault'
  const expectedFix = s(raw.expectedFix)
    || s(raw.expected)
    || s(raw.fix)
    || `Repair "${verbatimSpan || location}" so rule "${ruleBroken}" passes without altering verified facts, numbers, or qualifiers.`

  return {
    ...raw,
    location,
    verbatimSpan,
    ruleBroken,
    expectedFix,
  }
}

export function normalizeExactFaults(issues = [], ctx = {}) {
  return (Array.isArray(issues) ? issues : [])
    .filter(Boolean)
    .map((issue) => toExactFault(issue, ctx))
}

/**
 * Render exact faults into a compact, unambiguous targeted-reprompt block.
 */
export function formatExactFaultBrief(faults = []) {
  const list = normalizeExactFaults(faults)
  if (!list.length) return ''
  return list.map((f, i) => [
    `${i + 1}. LOCATION: ${f.location}`,
    `RULE_BROKEN: ${f.ruleBroken}`,
    `VERBATIM_SPAN: ${JSON.stringify(f.verbatimSpan)}`,
    `EXPECTED_FIX: ${f.expectedFix}`,
  ].join(' | ')).join('\n')
}

export default { toExactFault, normalizeExactFaults, formatExactFaultBrief }
