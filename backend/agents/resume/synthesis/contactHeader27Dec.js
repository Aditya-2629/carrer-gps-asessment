// Resume header contact fixed order (Aditya, 27 Dec 2026 IST):
// location first, then mobile, then email, then LinkedIn, then
// GitHub, then portfolio. Whatever order the candidate gives, the output
// is always in this order. If the header is long, reduce the font size and adjust it into one
// line — the mobile number must never fall below
// (it fell in Darshan's case). An item the candidate does not have is skipped,
// never invented. Links will stay clickable and preserved.
// The Python renderer (services/pythonDocxGenerator.py) mirrors these same constants
// — change one place and change the other too.

export const CONTACT_HEADER_ORDER = Object.freeze([
  'location', 'phone', 'email', 'linkedin', 'github', 'portfolio',
])

// One-line measure exact labelled: US Letter 612pt, margin 620dxa=31pt
// on both sides, usable 550pt. Calculated from Times New Roman average character width
// 0.46em. Font starts at 9.5pt, shrinks in 0.5pt steps,
// floor 7pt — smaller than that is hard to read. If it still does not fit at the floor,
// the display label becomes short (the word LinkedIn/Portfolio, href stays
// clickable) — the item will not drop, the mobile will not go below.
export const CONTACT_HEADER_FONT = Object.freeze({
  baseSizePt: 9.5,
  minSizePt: 7,
  stepPt: 0.5,
  usableWidthPt: 550,
  avgCharWidthEm: 0.46,
  separator: '  |  ',
})

const cleanRaw = (v) => (typeof v === 'string' ? v.trim() : (typeof v === 'number' && Number.isFinite(v) ? String(v) : '')) // Round66: array location/phone/email/link asal contact fake nahi, link invent nahi
// Round81: placeholders (N/A, null, TBD...) are missing items, never
// header text; unsafe schemes (javascript:/data:) are never links.
const clean = (v) => {
  const t = cleanRaw(v)
  return /^(n\/?a|null|none|tbd|not provided|not available|-+)$/i.test(t) ? '' : t
}
const isUnsafeLink = (v) => /^(javascript|vbscript|data|file|blob):/i.test(clean(v).replace(/[\u0000-\u0020]/g, ''))
const isGenericLink = (v) => {
  const s = clean(v).toLowerCase()
  return !s
    || /^(linkedin|github|portfolio|website|profile|link)$/.test(s)
    || /linkedin\.com\/in\/(linkedin|profile|user|username|name)\/?$/.test(s)
    || /github\.com\/(github|profile|user|username)\/?$/.test(s)
}
const visibleUrl = (v) => clean(v).replace(/^https?:\/\/(?:www\.)?/i, '').replace(/\/+$/, '')
const hrefOf = (v) => (/^https?:\/\//i.test(clean(v)) ? clean(v) : `https://${visibleUrl(v)}`)

// Whatever order/shape candidate fields come in, items always
// build in the fixed order. Missing/generic item skipped — a URL
// is never invented.
export function buildContactHeaderItems(fields = {}) {
  const items = []
  const push = (kind, display, href = null) => {
    if (display) items.push({ kind, display, href })
  }
  push('location', clean(fields.location))
  push('phone', clean(fields.phone))
  const email = clean(fields.email)
  // Only a real address renders (and mailto-links); "N/A"/garbage skipped.
  if (/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)) push('email', email, `mailto:${email}`)
  if (!isGenericLink(fields.linkedin) && !isUnsafeLink(fields.linkedin)) {
    push('linkedin', visibleUrl(fields.linkedin), hrefOf(fields.linkedin))
  }
  // Only the actual URL will display (Claude 27 Dec: the header had only
  // the word "GitHub", not the URL) — label only when the header
  // does not fit in one line even at the font floor (the shrink below).
  if (!isGenericLink(fields.github) && !isUnsafeLink(fields.github)) {
    push('github', visibleUrl(fields.github), hrefOf(fields.github))
  }
  if (!isGenericLink(fields.portfolio) && !isUnsafeLink(fields.portfolio)) {
    push('portfolio', visibleUrl(fields.portfolio), hrefOf(fields.portfolio))
  }
  // If it does not fit in one line even at the font floor (7pt), shorten the long display label
  // — href/clickable stays the same, the item will not disappear.
  const fitsAtFloor = (list) => contactHeaderText(list).length
    * CONTACT_HEADER_FONT.avgCharWidthEm * CONTACT_HEADER_FONT.minSizePt
    <= CONTACT_HEADER_FONT.usableWidthPt
  if (!fitsAtFloor(items)) {
    for (const item of items) {
      if (item.kind === 'linkedin') item.display = 'LinkedIn'
      if (item.kind === 'github') item.display = 'GitHub'
      if (item.kind === 'portfolio') item.display = 'Portfolio'
    }
  }
  return items
}

export function contactHeaderText(items = []) {
  // Round77: garbage items par .map crash tha — string display hi, asal header salamat.
  return (Array.isArray(items) ? items : []).map((i) => (typeof i?.display === 'string' ? i.display : '')).filter(Boolean).join(CONTACT_HEADER_FONT.separator)
}

export function contactHeaderFontSize(items = []) {
  const f = CONTACT_HEADER_FONT
  const chars = contactHeaderText(items).length
  let sizePt = f.baseSizePt
  while (sizePt > f.minSizePt
      && chars * f.avgCharWidthEm * sizePt > f.usableWidthPt) {
    sizePt = Math.round((sizePt - f.stepPt) * 10) / 10
  }
  const estimatedWidthPt = Math.round(chars * f.avgCharWidthEm * sizePt)
  return { sizePt, halfPoints: Math.round(sizePt * 2), chars,
    estimatedWidthPt, usableWidthPt: f.usableWidthPt,
    fitsOneLine: estimatedWidthPt <= f.usableWidthPt,
    shrunk: sizePt < f.baseSizePt }
}

// Gate: order right, one line, links clickable, nothing invented.
// sourceFields are the candidate's actual fields — every item must
// trace back to them.
export function checkContactHeader(items = [], sourceFields = {}) {
  const issues = []
  const orderIdx = items.map((i) => CONTACT_HEADER_ORDER.indexOf(i.kind))
  if (orderIdx.some((v) => v < 0)) {
    issues.push({ type: 'contact_unknown_kind',
      detail: items.filter((i) => !CONTACT_HEADER_ORDER.includes(i.kind))
        .map((i) => i.kind).join(', '),
      fix: 'Keep only location/phone/email/linkedin/github/portfolio in the header.' })
  }
  for (let k = 1; k < orderIdx.length; k++) {
    if (orderIdx[k] <= orderIdx[k - 1]) {
      issues.push({ type: 'contact_order_wrong',
        detail: items.map((i) => i.kind).join(' > '),
        fix: `Contact order is fixed: ${CONTACT_HEADER_ORDER.join(' > ')} — keep it in this order.` })
      break
    }
  }
  const font = contactHeaderFontSize(items)
  if (items.length && !font.fitsOneLine) {
    issues.push({ type: 'contact_header_wraps',
      detail: `${font.chars} chars, even at ${font.sizePt}pt ~${font.estimatedWidthPt}pt > ${font.usableWidthPt}pt usable`,
      fix: 'Keep the header in one line: shrink the font to the 7pt floor; if it still does not fit, shorten the display (label); do not drop or invent an item.' })
  }
  for (const item of items) {
    const source = clean(sourceFields[item.kind])
    if (!source) {
      issues.push({ type: 'contact_invented', detail: `${item.kind}: ${item.display}`,
        fix: `The candidate does not have ${item.kind} — remove it from the header, do not invent it.` })
      continue
    }
    if (['email', 'linkedin', 'github', 'portfolio'].includes(item.kind)
        && !item.href) {
      issues.push({ type: 'contact_link_not_clickable', detail: item.kind,
        fix: `Keep ${item.kind} as a clickable hyperlink; the href must be built only from the URL the candidate gave.` })
    }
    if (item.href && isUnsafeLink(item.href)) {
      issues.push({ type: 'contact_link_unsafe', detail: `${item.kind} href ${item.href}`,
        fix: 'Remove the unsafe-scheme link from the header; only http(s)/mailto links render.' })
    }
    if (item.href && item.kind !== 'email') {
      const hrefKey = visibleUrl(item.href).toLowerCase()
      const sourceKey = visibleUrl(source).toLowerCase()
      if (!hrefKey.includes(sourceKey) && !sourceKey.includes(hrefKey)) {
        issues.push({ type: 'contact_link_invented',
          detail: `${item.kind} href ${item.href} does not trace to the candidate's ${source}`,
          fix: 'Keep the link as the URL the candidate gave; do not make a new URL.' })
      }
    }
    if (item.kind === 'email' && item.href !== `mailto:${source}`) {
      issues.push({ type: 'contact_link_invented', detail: `email href ${item.href}`,
        fix: "Keep the email href as the mailto of the candidate's email." })
    }
  }
  return { ok: issues.length === 0, order: items.map((i) => i.kind),
    text: contactHeaderText(items), font, issues }
}
