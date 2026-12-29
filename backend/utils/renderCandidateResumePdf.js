// Candidate resume PDF — old layout wired into the pipeline
// (Aditya preference 26 Dec 2026): plain black headings #111111 with
// thin line, serif (Times), Alekya why-rule bolding (tool/standard or
// scale/result spans only, filler bold 0, cap 2 spans/bullet and
// ~18% chars), single column, hanging indent, heading orphan 0,
// clickable links. No Crafture green on the candidate resume — brand
// stays on the report. Local only.
import PDFDocument from 'pdfkit'
import { buildContactHeaderItems } from '../agents/resume/synthesis/contactHeader27Dec.js'

export const HEADING_COLOR = '#111111'
// Q4 Option B parity with DOCX (Calibri 10pt, 0.60in margins, 1.16 line spacing)
export const PDF_MARGIN_PT = 43.2 // 0.60 in (within 0.55–0.65in band)
export const PDF_MARGIN_IN = 0.60
export const PDF_BODY_SIZE_PT = 10
export const PDF_LINE_SPACING = 1.16
export const PDF_FONT_FAMILY = 'Helvetica' // built-in modern sans-serif (zero Inter, zero external TTF dependency)
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function whyRuleBoldSpans(text, toolTerms = []) {
  const cands = []
  const metricRe = /\$[\d,.]+[KMB]?\+?|\d[\d,.]*\s?%\+?|\d[\d,.]*\+?\s(?:seconds?|hours?|days?|months?|years?|users?|employees?|pages?|components?|jobs?|services?|reports?|KPIs?|systems?|views?|records?|claims?|SKUs?|notes?|sprints?|dashboards?|types?|requests?|cases?|defects?|members?)\b/gi
  for (const m of String(text).matchAll(metricRe))
    cands.push({ start: m.index, end: m.index + m[0].length, text: m[0], why: 'scale/result', pri: 0 })
  for (const term of toolTerms) {
    if (!term || term.length < 3) continue
    const m = String(text).match(new RegExp(`(?<![A-Za-z0-9])${esc(term)}(?![A-Za-z0-9])`, 'i'))
    if (m) cands.push({ start: m.index, end: m.index + m[0].length, text: m[0], why: 'tool/standard', pri: 1 })
  }
  cands.sort((a, b) => a.pri - b.pri || (b.end - b.start) - (a.end - a.start))
  const picked = []
  let boldChars = 0
  for (const c of cands) {
    while (c.start > 0 && !/\s/.test(text[c.start - 1])) c.start--
    while (c.end < text.length && !/\s/.test(text[c.end])) c.end++
    c.text = text.slice(c.start, c.end)
    if (picked.length >= 2) break
    if (picked.some((p) => c.start < p.end && c.end > p.start)) continue
    if (boldChars + (c.end - c.start) > text.length * 0.18) continue
    picked.push(c); boldChars += c.end - c.start
  }
  // Bold the span, not its trailing punctuation: expansion above
  // pulled "30%." / "95%," / "(SQL)" into the span, so the period
  // and comma rendered bold (28 Dec bullet/metric audit lane).
  for (const c of picked) {
    while (c.end > c.start && '.,;:)'.includes(text[c.end - 1])) c.end--
    while (c.start < c.end && '([{"\''.includes(text[c.start])) c.start++
    c.text = text.slice(c.start, c.end)
  }
  return picked.filter((c) => c.end > c.start).sort((a, b) => a.start - b.start)
}

// Plain exported text in the exact layout the gate parses.
export function resumeToExportedText(r) {
  // Round77: array naam/summary/company/bullet template coercion se asal PDF text fake + undefined role tha.
  const s77 = (v) => (typeof v === 'string' ? v : '')
  const a77 = (v) => (Array.isArray(v) ? v : [])
  const src = r && typeof r === 'object' ? r : {}
  const c = src.contact && typeof src.contact === 'object' ? src.contact : {}
  // Round81: exported/gate text carries the FULL fixed header order
  // (github/portfolio were missing) and only sections with content
  // (fresher with no experience got an empty WORK EXPERIENCE heading).
  const hidePhone = c.phoneSkipped === true || src.phoneSkipped === true
  const lines = [s77(src.name), s77(src.headline),
    [c.location, hidePhone ? '' : c.phone, c.email, c.linkedin, c.github, c.portfolio || c.website].map(s77).filter(Boolean).join('  |  ')]
  if (s77(src.summary)) lines.push('', 'PROFESSIONAL SUMMARY', s77(src.summary))
  if (a77(src.roles).length) lines.push('', 'WORK EXPERIENCE')
  for (const role of a77(src.roles)) {
    if (!role || typeof role !== 'object') continue
    lines.push(`${s77(role.title)} — ${s77(role.company)}`, s77(role.dates))
    for (const b of a77(role.bullets)) if (typeof b === 'string') lines.push(`• ${b}`)
  }
  if (a77(src.projects).length) {
    lines.push('', 'PROJECTS')
    for (const p of a77(src.projects)) {
      if (!p || typeof p !== 'object') continue
      lines.push([s77(p.title), s77(p.techStack), s77(p.link || p.url), s77(p.dates)].filter(Boolean).join(' | '))
      for (const b of a77(p.bullets)) if (typeof b === 'string') lines.push(`• ${b}`)
    }
  }
  if (a77(src.skillsLines).length) {
    lines.push('', 'TECHNICAL SKILLS')
    for (const l of a77(src.skillsLines)) if (l && typeof l === 'object') lines.push(`${s77(l.category)}: ${a77(l.names).filter((x) => typeof x === 'string').join(', ')}`)
  }
  if (a77(src.education).length) {
    lines.push('', 'EDUCATION')
    for (const e of a77(src.education)) {
      if (!e || typeof e !== 'object') continue
      lines.push(s77(e.school) ? `${s77(e.degree)} — ${s77(e.school)}` : s77(e.degree))
      if (s77(e.dates)) lines.push(s77(e.dates))
      if (s77(e.gpa)) lines.push(s77(e.gpa))
      for (const d of a77(e.details)) if (typeof d === 'string') lines.push(d)
    }
  }
  if (a77(src.certifications).length) {
    lines.push('', 'CERTIFICATIONS')
    for (const cert of a77(src.certifications)) {
      if (typeof cert === 'string') { lines.push(`• ${cert}`); continue }
      const parts = [s77(cert?.name), s77(cert?.issuer), s77(cert?.year)].filter(Boolean)
      lines.push(`• ${parts.join(' | ')}`)
    }
  }
  const textItems = (arr) => a77(arr).map((x) => typeof x === 'string' ? x : s77(x?.text || x?.name)).filter(Boolean)
  if (textItems(src.achievements).length) {
    lines.push('', 'ACHIEVEMENTS')
    for (const t of textItems(src.achievements)) lines.push(`• ${t}`)
  }
  if (textItems(src.languages).length) {
    lines.push('', 'LANGUAGES', textItems(src.languages).join('  |  '))
  }
  const linkItems = a77(src.links).map((x) => typeof x === 'string' ? x : [s77(x?.label), s77(x?.url || x?.link)].filter(Boolean).join(': ')).filter(Boolean)
  if (linkItems.length) {
    lines.push('', 'LINKS')
    for (const t of linkItems) lines.push(`• ${t}`)
  }
  if (textItems(src.misc).length) {
    lines.push('', 'ADDITIONAL INFORMATION')
    for (const t of textItems(src.misc)) lines.push(`• ${t}`)
  }
  return lines.join('\n')
}

export function renderCandidateResumePdf(r, { timeoutMs = 15000 } = {}) {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now()
    const deadlineAt = startedAt + Math.max(2000, Math.min(60000, Number(timeoutMs) || 15000))
    const checkDeadline = (where) => {
      if (Date.now() > deadlineAt) {
        const err = new Error(`Candidate resume PDF render exceeded ${timeoutMs}ms budget at ${where}`)
        err.code = 'PDF_RENDER_TIMEOUT'
        throw err
      }
    }
    const doc = new PDFDocument({ size: 'LETTER', margins: { top: PDF_MARGIN_PT, bottom: PDF_MARGIN_PT, left: PDF_MARGIN_PT, right: PDF_MARGIN_PT } })
    const chunks = []
    doc.on('data', (ch) => chunks.push(ch))
    const audit = {
      spans: [],
      bulletChars: 0,
      boldChars: 0,
      pages: 1,
      headingColor: HEADING_COLOR,
      links: 0,
      linkHrefs: [],
      font: PDF_FONT_FAMILY,
      fontPairing: 'Calibri (DOCX) / Helvetica (PDF built-in sans-serif)',
      hasInter: false,
      marginPt: PDF_MARGIN_PT,
      marginIn: PDF_MARGIN_IN,
      bodySizePt: PDF_BODY_SIZE_PT,
      lineSpacing: PDF_LINE_SPACING,
      certBoldRuns: 0,
    }
    doc.on('pageAdded', () => { audit.pages += 1 })
    doc.on('end', () => resolve({ buffer: Buffer.concat(chunks), audit }))
    doc.on('error', reject)
    try {
    const W = doc.page.width - PDF_MARGIN_PT * 2
    const toolTerms = (r.skillsLines || []).flatMap((l) => l.names || [])
      .sort((a, b) => b.length - a.length)
    const keepWithNext = (need = 90) => { if (doc.y > doc.page.height - PDF_MARGIN_PT - need) doc.addPage() }
    // Heading orphan 0% (Claude 27 Dec: Darshan "Projects" heading
    // stuck at the bottom of page 1, content on page 2): a heading only on
    // this page when at least 2 lines of content also come after it.
    // A bullet is atomic (if it does not fit fully, the next page), so reserve the first
    // block's real height, not just an estimate of 2 lines.
    const blockH = (text, width = W - 20, size = PDF_BODY_SIZE_PT) => {
      doc.font(PDF_FONT_FAMILY).fontSize(size)
      const lines = Math.max(1, Math.ceil(doc.widthOfString(String(text || '')) / width))
      return lines * size * PDF_LINE_SPACING + 3.2
    }
    const heading = (t, firstBlockH = 26) => {
      keepWithNext(30 + Math.max(26, firstBlockH))
      doc.x = PDF_MARGIN_PT // the cursor must never stay stuck on the right (27 Dec layout bug)
      doc.moveDown(0.55).font('Helvetica-Bold').fontSize(11).fillColor(HEADING_COLOR).text(t.toUpperCase())
      doc.moveTo(PDF_MARGIN_PT, doc.y + 1.5).lineTo(PDF_MARGIN_PT + W, doc.y + 1.5).strokeColor(HEADING_COLOR).lineWidth(0.7).stroke()
      doc.moveDown(0.32).fillColor(HEADING_COLOR)
    }
    const richText = (text, x, width, size = PDF_BODY_SIZE_PT, noBold = false) => {
      // Aditya 26 Dec 19:24 IST: nothing bold in certifications.
      const spans = noBold ? [] : whyRuleBoldSpans(text, toolTerms)
      if (noBold) audit.certBoldRuns += spans.length
      audit.spans.push(...spans.map((s) => ({ text: s.text, why: s.why })))
      audit.bulletChars += text.length
      audit.boldChars += spans.reduce((n, s) => n + (s.end - s.start), 0)
      const segs = []
      let i = 0
      for (const s of spans) {
        if (s.start > i) segs.push({ t: text.slice(i, s.start), bold: false })
        segs.push({ t: text.slice(s.start, s.end), bold: true }); i = s.end
      }
      if (i < text.length) segs.push({ t: text.slice(i), bold: false })
      const words = []
      for (const seg of segs) for (const part of seg.t.split(/(\s+)/)) {
        if (!part) continue
        if (/^\s+$/.test(part)) { if (words.length) words[words.length - 1].spaceAfter = true }
        else words.push({ t: part, bold: seg.bold, spaceAfter: false })
      }
      const wOf = (w) => { doc.font(w.bold ? 'Helvetica-Bold' : PDF_FONT_FAMILY).fontSize(size); return doc.widthOfString(w.t) }
      doc.font(PDF_FONT_FAMILY).fontSize(size)
      const spaceW = doc.widthOfString(' ')
      const lines = []; let line = [], lineW = 0
      for (const w of words) {
        const ww = wOf(w); const add = (line.length ? spaceW : 0) + ww
        if (line.length && lineW + add > width) { lines.push(line); line = [w]; lineW = ww }
        else { line.push(w); lineW += add }
      }
      if (line.length) lines.push(line)
      let y = doc.y
      for (const ln of lines) {
        let cx = x
        ln.forEach((w, k) => {
          doc.font(w.bold ? 'Helvetica-Bold' : PDF_FONT_FAMILY).fontSize(size).fillColor(HEADING_COLOR)
          doc.text(w.t, cx, y, { lineBreak: false })
          cx += wOf(w) + (k < ln.length - 1 ? spaceW : 0)
        })
        y += size * PDF_LINE_SPACING
      }
      doc.y = y + 3.2; doc.x = PDF_MARGIN_PT
    }
    const bullet = (t, noBold = false) => {
      checkDeadline('bullet')
      doc.font(PDF_FONT_FAMILY).fontSize(PDF_BODY_SIZE_PT)
      const h = doc.heightOfString(t, { width: W - 20, lineGap: 1.6 })
      if (doc.y + h > doc.page.height - PDF_MARGIN_PT) doc.addPage()
      const y = doc.y
      doc.font(PDF_FONT_FAMILY).fontSize(PDF_BODY_SIZE_PT).fillColor(HEADING_COLOR).text('•', PDF_MARGIN_PT + 6, y, { width: 10 })
      doc.y = y
      richText(t, PDF_MARGIN_PT + 20, W - 20, PDF_BODY_SIZE_PT, noBold)
    }
    const c = r.contact || {}
    doc.font('Helvetica-Bold').fontSize(17).fillColor(HEADING_COLOR).text(r.name || '', { align: 'center' })
    doc.font('Helvetica').fontSize(9.8).text(r.headline || '', { align: 'center' })
    // 27 Dec 2026 layout bug: contact line with lineBreak:false left
    // doc.x at the right end, so summary+skills rendered squeezed in
    // the right half with the left half blank (Claude layout 3/10 on
    // Alekya/Sanjana/Haswanth). Fixed order location-mobile-email-
    // LinkedIn-GitHub-portfolio, font shrinks to one line, and the
    // cursor is reset to the left margin explicitly afterwards.
    const headerItems = buildContactHeaderItems(c)
    const headerText = headerItems.map((i) => i.display).join('  |  ')
    let headerSize = 9.5
    doc.font('Helvetica')
    while (headerSize > 6.5 && doc.fontSize(headerSize).widthOfString(headerText) > W) headerSize -= 0.25
    const headerY = doc.y
    doc.fontSize(headerSize).text(headerText, PDF_MARGIN_PT, headerY, { width: W, align: 'center', lineBreak: false })
    doc.x = PDF_MARGIN_PT; doc.y = headerY + headerSize + 2
    // A clickable link annotation on every item's own rect (Claude
    // 27 Dec: in all six PDFs, clickable links were 0%).
    // Before, an overlapping link was put over the full width — the last
    // one won, and the others were pressed down. Now, in the centered line,
    // every item's real place is measured and that rect is made.
    doc.font(PDF_FONT_FAMILY).fontSize(headerSize)
    const sepW = doc.widthOfString('  |  ')
    let linkX = PDF_MARGIN_PT + Math.max(0, (W - doc.widthOfString(headerText)) / 2)
    headerItems.forEach((item, i) => {
      const itemW = doc.widthOfString(item.display)
      if (item.href) {
        doc.link(linkX, headerY, itemW, headerSize + 2, item.href)
        audit.links += 1; audit.linkHrefs.push(item.href)
      }
      linkX += itemW + (i < headerItems.length - 1 ? sepW : 0)
    })
    if (r.summary) { heading('Professional Summary', blockH(r.summary, W)); richText(r.summary || '', PDF_MARGIN_PT, W) }
    const firstRole = (r.roles || [])[0]
    if ((r.roles || []).length) heading('Work Experience', firstRole
      ? 30 + blockH((firstRole.bullets || [])[0] || '') : 26)
    for (const role of r.roles || []) {
      // Title line bold (company/title/date) — it must not dissolve into the text
      // (Claude 27 Dec: Alekya/Sanjana job titles did not stand out).
      keepWithNext(34 + blockH((role.bullets || [])[0] || ''))
      doc.font('Helvetica-Bold').fontSize(10.5).fillColor(HEADING_COLOR).text(`${role.title} — ${role.company}`, { width: W })
      doc.font('Helvetica-BoldOblique').fontSize(9).text(role.dates || '')
      doc.moveDown(0.16); (role.bullets || []).forEach((b) => bullet(b)); doc.moveDown(0.38)
    }
    if ((r.projects || []).length) {
      const firstProj = r.projects[0]
      heading('Projects', 22 + blockH((firstProj.bullets || [])[0] || ''))
      for (const p of r.projects) {
        keepWithNext(24 + blockH((p.bullets || [])[0] || ''))
        doc.font('Helvetica-Bold').fontSize(10.5).fillColor(HEADING_COLOR).text(p.title || '')
        ;(p.bullets || []).forEach((b) => bullet(b)); doc.moveDown(0.38)
      }
    }
    if ((r.skillsLines || []).length) heading('Technical Skills', 26)
    for (const line of r.skillsLines || []) {
      doc.font('Helvetica-Bold').fontSize(9.8).fillColor(HEADING_COLOR).text(`${line.category}: `, { continued: true })
      doc.font('Helvetica').fontSize(9.8).text((line.names || []).join(', '), { width: W, lineGap: 1.5 })
    }
    if ((r.education || []).length) heading('Education', 30)
    for (const e of r.education || []) {
      doc.font('Helvetica-Bold').fontSize(10).fillColor(HEADING_COLOR)
        .text(e.school ? `${e.degree} — ${e.school}` : e.degree || '', { width: W })
      if (e.dates) doc.font('Helvetica-Oblique').fontSize(9).text(e.dates)
      if (e.gpa) doc.font('Helvetica').fontSize(9.5).text(e.gpa)
      for (const d of e.details || []) doc.font('Helvetica').fontSize(9.5).text(d)
    }
    if ((r.certifications || []).length) {
      heading('Certifications', blockH(typeof r.certifications[0] === 'string' ? r.certifications[0] : r.certifications[0]?.name || ''))
      r.certifications.forEach((cert) => bullet(typeof cert === 'string' ? cert
        : [cert.name, cert.issuer, cert.year].filter(Boolean).join(' | '), true))
    }
    doc.end()
    } catch (err) {
      try { doc.end() } catch {}
      reject(err)
    }
  })
}
