/**
 * backend/services/keywordInjector.js
 * Injects verified JD keywords naturally into bullets/skills without hallucinations.
 */

// Regex for extracting numbers (percentages, currency, multipliers, integers, with optional trailing +)
const NUM_REGEX = /(?:\$?\d+(?:,\d+)*(?:\.\d+)?(?:k|m|b)?%?\+?|\b\d+x\b)/gi

export function extractNumbers(text) {
  if (!text || typeof text !== 'string') return []
  const matches = text.match(NUM_REGEX) || []
  // Exact tokens: keep value+unit+plus so 5 != 50, 12 != 120, 5+ != 5.
  return matches.map((n) => n.toLowerCase().replace(/[,\s]/g, '').trim())
}

export function findNumberViolations(originalText, rewrittenText) {
  const origNums = extractNumbers(originalText)
  const rewNums = extractNumbers(rewrittenText)

  // Every number in rewritten text must exist in original text
  const origSet = new Set(origNums)
  const violations = []

  for (const num of rewNums) {
    if (!origSet.has(num)) {
      violations.push(num)
    }
  }

  return violations
}

export function injectKeywordNaturally(bulletText, keyword) {
  // Code checks, it does not write: keyword weaving is the model's job
  // (pinned writer/weaver lanes with admin flags). Never splice a keyword
  // into a sentence by regex.
  // Round53: array/object bullet passthrough caller tak jaata tha.
  return { text: typeof bulletText === 'string' ? bulletText : '', injected: false }
}

function escapeRegExp(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
