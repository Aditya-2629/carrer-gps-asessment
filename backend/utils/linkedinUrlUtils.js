/**
 * Shared LinkedIn URL Normalizer — Team1 wire-up land 24 Dec 2026.
 * Accept only a full linkedin.com/in/<slug> (bare domain or https).
 * Evil host, lookalike domain, a slug from a sentence, bare in/<word>,
 * javascript: — all rejected (someone else's profile will not become the candidate's).
 * A subdomain (in.linkedin.com) and trailing query/fragment are accepted.
 */
export function normalizeLinkedInUrl(raw) {
  if (!raw || typeof raw !== 'string') return ''
  const s = raw.trim().replace(/[\u0000-\u0020]/g, '')
  if (/^(?:javascript|vbscript|data|file|blob):/i.test(s)) return ''
  const m = s.match(/^(?:https?:\/\/)?(?:[a-z0-9-]+\.)?linkedin\.com\/in\/([A-Za-z0-9\-_%]+)\/?(?:[?#].*)?$/i)
  if (!m) return ''
  const slug = m[1].replace(/[.,;)>\]"']+$/, '')
  if (!slug || /^(?:linkedin|profile|user|username|name)$/i.test(slug)) return ''
  return `https://www.linkedin.com/in/${slug}`
}

/**
 * Document-text extraction (from the candidate's own resume text): look for
 * linkedin.com/in/<slug> on a token boundary. An evil host (evil.example/linkedin.com/...)
 * will not match because the token must start with linkedin.com.
 * For a form-field/supplied URL, use only normalizeLinkedInUrl (strict).
 */
export function extractLinkedInUrl(text) {
  if (!text || typeof text !== 'string') return ''
  // Round81: "LinkedIn:linkedin.com/in/x" (colon, no space) is a real
  // header shape — colon/semicolon are token boundaries too. A dot or
  // letter before the host (evil.linkedin.com.evil / notlinkedin)
  // still cannot match: boundary set excludes word chars and dots
  // except the allowed subdomain form inside the capture.
  const m = text.match(/(?:^|[\s|(<"':;])((?:https?:\/\/)?(?:[a-z0-9-]+\.)?linkedin\.com\/in\/[A-Za-z0-9\-_%]+\/?)/i)
  return m ? normalizeLinkedInUrl(m[1]) : ''
}

export default { normalizeLinkedInUrl, extractLinkedInUrl, classifyLinkedInInput }

/** Team5/patch07: the supplied field state — empty=not_provided,
 * filled but wrong format=invalid_format (not a silent not_provided). */
export function classifyLinkedInInput(raw) {
  // Round58: ['linkedin.com/in/jane'] String() se ok-state fake tha.
  if (typeof raw !== 'string' || !raw.trim()) return { state: raw == null || raw === '' ? 'not_provided' : 'invalid_format', url: '' }
  const url = normalizeLinkedInUrl(raw)
  return url ? { state: 'ok', url } : { state: 'invalid_format', url: '' }
}
