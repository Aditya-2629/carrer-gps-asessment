/**
 * Phase 6A — Safe LinkedIn About / Audit Text Formatter.
 *
 * Ensures raw JSON strings (`{ ... }` or fenced ```json blocks) are NEVER
 * rendered verbatim on screen. Valid JSON objects are extracted into clean,
 * simple English prose paragraphs; malformed/unparseable JSON returns an
 * honest fallback message instead of dumping raw JSON.
 */

export const UNAVAILABLE_AUDIT_FALLBACK = 'Audit summary unavailable — please regenerate.'

const KNOWN_TEXT_KEYS = [
  'fullText',
  'professionalJourney',
  'hook',
  'audienceAndProblem',
  'specializationAndProof',
  'approachAndSkills',
  'directionAndNetworking',
  'closingCta',
  'callToAction',
  'summary',
  'diagnosis',
  'text',
  'content',
  'paragraph',
  'message',
  'verdict',
  'recommendation',
]

function extractProseFromObject(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return ''
  if (typeof obj.fullText === 'string' && obj.fullText.trim()) {
    const nested = obj.fullText.trim()
    return looksLikeJson(nested) ? formatAboutAuditText(nested) : nested
  }
  const parts = []
  const seen = new Set()
  for (const key of KNOWN_TEXT_KEYS) {
    const v = obj[key]
    if (typeof v === 'string' && v.trim()) {
      const cleaned = looksLikeJson(v.trim()) ? '' : v.trim()
      if (cleaned && !seen.has(cleaned)) {
        seen.add(cleaned)
        parts.push(cleaned)
      }
    }
  }
  if (parts.length > 0) return parts.join('\n\n')
  // Fallback: collect non-empty plain string values that don't look like raw JSON
  for (const [, v] of Object.entries(obj)) {
    if (typeof v === 'string' && v.trim() && !looksLikeJson(v.trim()) && v.trim().length > 10) {
      if (!seen.has(v.trim())) {
        seen.add(v.trim())
        parts.push(v.trim())
      }
    }
  }
  return parts.join('\n\n')
}

export function looksLikeJson(value) {
  if (typeof value !== 'string') return false
  const t = value.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
  return (t.startsWith('{') && (t.endsWith('}') || t.includes('":'))) ||
         (t.startsWith('[') && (t.endsWith(']') || t.includes('{"')))
}

export function formatAboutAuditText(raw) {
  if (!raw) return ''
  if (typeof raw === 'number') return String(raw)
  if (typeof raw === 'object') {
    const prose = extractProseFromObject(raw)
    return prose || UNAVAILABLE_AUDIT_FALLBACK
  }
  if (typeof raw !== 'string') return ''
  const trimmed = raw.trim()
  if (!trimmed) return ''
  const unwrapped = trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
  if (!looksLikeJson(unwrapped)) return trimmed
  try {
    const parsed = JSON.parse(unwrapped)
    if (Array.isArray(parsed)) {
      const lines = parsed.map((item) => (typeof item === 'string' ? item.trim() : extractProseFromObject(item))).filter(Boolean)
      return lines.length > 0 ? lines.join('\n\n') : UNAVAILABLE_AUDIT_FALLBACK
    }
    const prose = extractProseFromObject(parsed)
    return prose || UNAVAILABLE_AUDIT_FALLBACK
  } catch {
    return UNAVAILABLE_AUDIT_FALLBACK
  }
}

export default {
  UNAVAILABLE_AUDIT_FALLBACK,
  looksLikeJson,
  formatAboutAuditText,
}
