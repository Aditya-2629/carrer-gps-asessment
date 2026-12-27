// Resume header contact fixed order (Aditya, 27 Dec 2026 IST):
// location pehle, phir mobile, phir email, phir LinkedIn, phir
// GitHub, phir portfolio. Candidate kisi bhi order mein de, output
// hamesha isi order mein. Header lamba ho to font size kam karke ek
// line mein adjust karo — mobile number neeche kabhi na gire
// (Darshan mein gira tha). Jo item candidate ke paas nahi woh skip,
// invent kabhi nahi. Link clickable preserved rahega.
// Python renderer (services/pythonDocxGenerator.py) yahi constants
// mirror karta hai — ek jagah badlo to doosri bhi badlo.

export const CONTACT_HEADER_ORDER = Object.freeze([
  'location', 'phone', 'email', 'linkedin', 'github', 'portfolio',
])

// Ek-line naap exact labelled: US Letter 612pt, margin 620dxa=31pt
// dono taraf, usable 550pt. Times New Roman ausat akshar chaudaai
// 0.46em se hisaab. Font 9.5pt se shuru, 0.5pt kadam se ghatega,
// floor 7pt — usse chhota padhna mushkil. Floor par bhi na aaye to
// display label chhota hoga (LinkedIn/Portfolio shabd, href wahi
// clickable) — item giraega nahi, mobile neeche nahi jayega.
export const CONTACT_HEADER_FONT = Object.freeze({
  baseSizePt: 9.5,
  minSizePt: 7,
  stepPt: 0.5,
  usableWidthPt: 550,
  avgCharWidthEm: 0.46,
  separator: '  |  ',
})

const clean = (v) => String(v ?? '').trim()
const isGenericLink = (v) => {
  const s = clean(v).toLowerCase()
  return !s
    || /^(linkedin|github|portfolio|website|profile|link)$/.test(s)
    || /linkedin\.com\/in\/(linkedin|profile|user|username|name)\/?$/.test(s)
    || /github\.com\/(github|profile|user|username)\/?$/.test(s)
}
const visibleUrl = (v) => clean(v).replace(/^https?:\/\/(?:www\.)?/i, '').replace(/\/+$/, '')
const hrefOf = (v) => (/^https?:\/\//i.test(clean(v)) ? clean(v) : `https://${visibleUrl(v)}`)

// Candidate fields kisi bhi order/shape mein aaye, items hamesha
// fixed order mein bante hain. Missing/generic item skip — URL
// invent kabhi nahi hota.
export function buildContactHeaderItems(fields = {}) {
  const items = []
  const push = (kind, display, href = null) => {
    if (display) items.push({ kind, display, href })
  }
  push('location', clean(fields.location))
  push('phone', clean(fields.phone))
  const email = clean(fields.email)
  push('email', email, email ? `mailto:${email}` : null)
  if (!isGenericLink(fields.linkedin)) {
    push('linkedin', visibleUrl(fields.linkedin), hrefOf(fields.linkedin))
  }
  // Asal URL hi display hoga (Claude 27 Dec: header mein sirf
  // "GitHub" shabd tha, URL nahi) — label sirf tab jab header
  // font floor par bhi ek line mein na aaye (neeche wala shrink).
  if (!isGenericLink(fields.github)) {
    push('github', visibleUrl(fields.github), hrefOf(fields.github))
  }
  if (!isGenericLink(fields.portfolio)) {
    push('portfolio', visibleUrl(fields.portfolio), hrefOf(fields.portfolio))
  }
  // Font floor (7pt) par bhi ek line na aaye to lamba display label
  // chhota karo — href/clickable wahi rahega, item gayab nahi hoga.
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
  return items.map((i) => i.display).join(CONTACT_HEADER_FONT.separator)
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

// Gate: order sahi, ek line, link clickable, kuch invented nahi.
// sourceFields candidate ke asal fields hain — har item unhi se
// trace hona chahiye.
export function checkContactHeader(items = [], sourceFields = {}) {
  const issues = []
  const orderIdx = items.map((i) => CONTACT_HEADER_ORDER.indexOf(i.kind))
  if (orderIdx.some((v) => v < 0)) {
    issues.push({ type: 'contact_unknown_kind',
      detail: items.filter((i) => !CONTACT_HEADER_ORDER.includes(i.kind))
        .map((i) => i.kind).join(', '),
      fix: 'Header mein sirf location/phone/email/linkedin/github/portfolio rakho.' })
  }
  for (let k = 1; k < orderIdx.length; k++) {
    if (orderIdx[k] <= orderIdx[k - 1]) {
      issues.push({ type: 'contact_order_wrong',
        detail: items.map((i) => i.kind).join(' > '),
        fix: `Contact order fixed hai: ${CONTACT_HEADER_ORDER.join(' > ')} — isi order mein rakho.` })
      break
    }
  }
  const font = contactHeaderFontSize(items)
  if (items.length && !font.fitsOneLine) {
    issues.push({ type: 'contact_header_wraps',
      detail: `${font.chars} chars, ${font.sizePt}pt par bhi ~${font.estimatedWidthPt}pt > ${font.usableWidthPt}pt usable`,
      fix: 'Header ek line mein rakho: font floor 7pt tak ghatao, phir bhi na aaye to display chhota karo (label), item girao/invent mat karo.' })
  }
  for (const item of items) {
    const source = clean(sourceFields[item.kind])
    if (!source) {
      issues.push({ type: 'contact_invented', detail: `${item.kind}: ${item.display}`,
        fix: `${item.kind} candidate ke paas nahi hai — header se hatao, invent mat karo.` })
      continue
    }
    if (['email', 'linkedin', 'github', 'portfolio'].includes(item.kind)
        && !item.href) {
      issues.push({ type: 'contact_link_not_clickable', detail: item.kind,
        fix: `${item.kind} clickable hyperlink rakho, href candidate ke diye URL se hi bane.` })
    }
    if (item.href && item.kind !== 'email') {
      const hrefKey = visibleUrl(item.href).toLowerCase()
      const sourceKey = visibleUrl(source).toLowerCase()
      if (!hrefKey.includes(sourceKey) && !sourceKey.includes(hrefKey)) {
        issues.push({ type: 'contact_link_invented',
          detail: `${item.kind} href ${item.href} candidate ke ${source} se trace nahi hota`,
          fix: 'Link candidate ka diya URL hi rakho, naya URL mat banao.' })
      }
    }
    if (item.kind === 'email' && item.href !== `mailto:${source}`) {
      issues.push({ type: 'contact_link_invented', detail: `email href ${item.href}`,
        fix: 'Email href candidate ke email ka mailto hi rakho.' })
    }
  }
  return { ok: issues.length === 0, order: items.map((i) => i.kind),
    text: contactHeaderText(items), font, issues }
}
