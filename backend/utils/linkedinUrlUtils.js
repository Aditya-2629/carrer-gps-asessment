/**
 * Shared LinkedIn URL Normalizer — Team1 wire-up land 24 Dec 2026.
 * Sirf poora linkedin.com/in/<slug> (bare domain ya https) accept.
 * Evil host, lookalike domain, sentence se slug, bare in/<word>,
 * javascript: — sab reject (dusre ka profile candidate ka nahi banega).
 * Subdomain (in.linkedin.com) aur trailing query/fragment accept.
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
 * Document-text extraction (candidate ke apne resume text se): token-boundary
 * par linkedin.com/in/<slug> dhoondho. Evil host (evil.example/linkedin.com/...)
 * match nahi hoga kyunki token linkedin.com se shuru hona chahiye.
 * Form-field/supplied URL ke liye normalizeLinkedInUrl (strict) hi use karo.
 */
export function extractLinkedInUrl(text) {
  if (!text || typeof text !== 'string') return ''
  const m = text.match(/(?:^|[\s|(<"'])((?:https?:\/\/)?(?:[a-z0-9-]+\.)?linkedin\.com\/in\/[A-Za-z0-9\-_%]+\/?)/i)
  return m ? normalizeLinkedInUrl(m[1]) : ''
}

export default { normalizeLinkedInUrl, extractLinkedInUrl, classifyLinkedInInput }

/** Team5/patch07: supplied field ka state — khaali=not_provided,
 * bhara par galat format=invalid_format (silent not_provided nahi). */
export function classifyLinkedInInput(raw) {
  if (!raw || !String(raw).trim()) return { state: 'not_provided', url: '' }
  const url = normalizeLinkedInUrl(String(raw))
  return url ? { state: 'ok', url } : { state: 'invalid_format', url: '' }
}
