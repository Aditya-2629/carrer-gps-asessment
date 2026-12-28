/**
 * Shared LinkedIn URL Normalizer — Round42: frontend mirror ab backend
 * jaisa strict hai. Pehle regex unanchored tha: evil.example/linkedin.com/in/boss,
 * notlinkedin.com/in/boss, sentence ke beech ka boss profile, placeholder slug
 * aur bare in/marketing — sab saaf linkedin.com/in/<slug> ban jaata tha, phir
 * backend usi laundered URL ko candidate ka profile maan leta tha (dusre
 * insaan ka LinkedIn audit / USP honesty hit). Ab sirf poora URL:
 * (https://)?(subdomain.)?linkedin.com/in/<slug> + query/fragment/trailing
 * punctuation. Document text se nikaalna hai to extractLinkedInUrl (token
 * boundary), form field ke liye sirf normalizeLinkedInUrl.
 */
export function normalizeLinkedInUrl(raw) {
  if (!raw || typeof raw !== 'string') return ''
  const s = raw.trim().replace(/[\u0000-\u0020]/g, '')
  if (/^(?:javascript|vbscript|data|file|blob):/i.test(s)) return ''
  const m = s.match(/^(?:https?:\/\/)?(?:[a-z0-9-]+\.)?linkedin\.com\/in\/([A-Za-z0-9\-_%]+)\/?(?:[?#].*)?$/i)
    || s.match(/^(?:https?:\/\/)?(?:[a-z0-9-]+\.)?linkedin\.com\/in\/([A-Za-z0-9\-_%]+)[.,;)>\]"']+$/i)
  if (!m) return ''
  const slug = m[1].replace(/[.,;)>\]"']+$/, '')
  if (!slug || /^(?:linkedin|profile|user|username|name)$/i.test(slug)) return ''
  return `https://www.linkedin.com/in/${slug}`
}

export function extractLinkedInUrl(text) {
  if (!text || typeof text !== 'string') return ''
  const m = text.match(/(?:^|[\s|(<"'])((?:https?:\/\/)?(?:[a-z0-9-]+\.)?linkedin\.com\/in\/[A-Za-z0-9\-_%]+\/?)/i)
  return m ? normalizeLinkedInUrl(m[1]) : ''
}

export default { normalizeLinkedInUrl, extractLinkedInUrl }
