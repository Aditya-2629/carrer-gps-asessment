/**
 * PDF Document Parser
 * Extracts text from PDF buffers while preserving page boundaries and detecting layout anomalies.
 */

import { TextNormalizer } from './textNormalizer.js'
import { PARSER_WARNINGS } from './parserTypes.js'
import { ocrPdfBuffer } from './ocrParser.js'

export class PDFParser {
  /**
   * Parses PDF file buffer
   * @param {Buffer} buffer
   * @returns {Promise<{ text: string, pages: Array<{ pageNumber: number, text: string }>, pageCount: number, confidence: number, warnings: string[] }>}
   */
  static async parse(buffer) {
    if (!buffer || buffer.length === 0) {
      return {
        text: '',
        pages: [],
        pageCount: 0,
        confidence: 0,
        warnings: [PARSER_WARNINGS.SCANNED_OR_EMPTY_PDF],
      }
    }

    try {
      const { PDFParse } = await import('pdf-parse')
      const parser = new PDFParse({ data: buffer })
      let pageCount = 1
      let pagesToRead = 1
      const pages = []
      let aggregatedText = ''
      try {
        const docInfo = await parser.getInfo().catch(() => null)
        // Round35: pdf-parse v2 mein page count `total` hai; `pages`
        // hamesha array hai. Purana `docInfo?.pages || 1` [] deta tha,
        // pagesToRead 0 ho jaata tha, per-page loop kabhi chalta hi
        // nahi tha aur fallback getText() BINA cap saari pages
        // (1000-page PDF bhi) extract karta tha — 15-page cap kagaz
        // par tha, asal mein nahi. Node-proven: 30-page PDF ka
        // page-30 text bhi aa raha tha, pageCount [] return hota tha.
        const total = Number(docInfo?.total)
        pageCount = Number.isFinite(total) && total > 0 ? Math.floor(total) : 1
        // Team E 28 Dec: a 100-page PDF looped page-by-page with no cap —
        // upload freeze. A resume lives in the first pages; cap the read.
        pagesToRead = Math.min(pageCount, 15)

        // Ek hi capped call: getText({first}) sirf pehli pages padhta
        // hai (purana parser.getPageText(p) private API tha, page
        // object maangta hai — number dene par woh lane waise bhi
        // kabhi sahi chalti nahi thi).
        const textRes = await parser.getText({ first: pagesToRead })
        const rawPages = Array.isArray(textRes?.pages) && textRes.pages.length
          ? textRes.pages
          : [{ num: 1, text: typeof textRes === 'string' ? textRes : textRes?.text || '' }]
        for (const rawPage of rawPages.slice(0, pagesToRead)) {
          // Per-page slice cleanText regex chain se PEHLE: ek page
          // decompress hoke MBs text ban sakta hai.
          const cleanedPageText = TextNormalizer.cleanText(String(rawPage?.text || '').slice(0, 100_000))
          const pageNumber = Number(rawPage?.num) || pages.length + 1
          pages.push({ pageNumber, text: cleanedPageText })
          aggregatedText += `\n--- Page ${pageNumber} ---\n${cleanedPageText}\n`
          if (aggregatedText.length >= 300_000) { aggregatedText = aggregatedText.slice(0, 300_000); break }
        }
      } finally {
        // Round35: parser kabhi destroy nahi hota tha — har upload par
        // pdf.js worker/document leak class (Render 384MB).
        await parser.destroy?.().catch(() => {})
      }

      // Scan buffer for embedded PDF /URI hyperlink annotations (e.g. clickable "LinkedIn" or "GitHub" links)
      try {
        const rawPdfString = buffer.toString('latin1')
        const discoveredLinks = new Set()

        // 1. Literal /URI (...) strings
        const uriLiteralMatches = rawPdfString.matchAll(/\/URI\s*\(([^)]+)\)/gi)
        for (const match of uriLiteralMatches) {
          const rawUrl = match[1]?.trim()
          if (rawUrl && rawUrl.length <= 2048 && discoveredLinks.size < 20 && (/linkedin\.com\/in\//i.test(rawUrl) || /github\.com\//i.test(rawUrl))) {
            discoveredLinks.add(rawUrl)
          }
        }

        // 2. Hex-encoded /URI <...> strings
        const uriHexMatches = rawPdfString.matchAll(/\/URI\s*<([0-9a-fA-F\s]+)>/gi)
        for (const match of uriHexMatches) {
          try {
            const cleanHex = match[1].replace(/\s+/g, '')
            if (cleanHex.length % 2 === 0) {
              const decodedUrl = Buffer.from(cleanHex, 'hex').toString('utf8').trim()
              if (decodedUrl && decodedUrl.length <= 2048 && discoveredLinks.size < 20 && (/linkedin\.com\/in\//i.test(decodedUrl) || /github\.com\//i.test(decodedUrl))) {
                discoveredLinks.add(decodedUrl)
              }
            }
          } catch {
            // ignore hex decode error
          }
        }

        if (discoveredLinks.size > 0) {
          const linksFooter = `\n\n[Extracted Document Links: ${Array.from(discoveredLinks).join(', ')}]\n`
          aggregatedText += linksFooter
        }
      } catch (_linkErr) {
        // non-blocking link extraction
      }

      // Scanned / image-only PDF: almost no text layer. Read the pages
      // with OCR instead of rejecting the candidate's resume.
      const textOnly = aggregatedText.replace(/--- Page \d+ ---/g, '').trim()
      if (textOnly.length < 200) {
        try {
          // OCR has no internal timeout and shares one worker: a stuck
          // scan must fail with the scanned-file message, not hang upload.
          // Round35: race timer clear nahi hota tha — OCR jeetne ke
          // baad bhi 45s timer event loop ko zinda rakhta tha.
          let raceTimer = null
          const ocrText = await Promise.race([
            ocrPdfBuffer(buffer),
            new Promise((resolve) => { raceTimer = setTimeout(() => resolve(''), 45000) }),
          ]).finally(() => clearTimeout(raceTimer))
          if (ocrText && ocrText.trim().length > textOnly.length) {
            aggregatedText = TextNormalizer.cleanText(String(ocrText).slice(0, 300_000)) // Round35 cap regex se pehle
            pages.length = 0
            pages.push({ pageNumber: 1, text: aggregatedText })
            console.log(`[PDFParser] OCR recovered ${aggregatedText.length} chars from scanned/image PDF`)
          }
        } catch (ocrErr) {
          console.warn('[PDFParser] OCR fallback failed:', ocrErr.message)
        }
      }

      // Evaluate quality and warnings
      const evaluation = TextNormalizer.evaluateExtraction(aggregatedText, pagesToRead)

      return {
        text: aggregatedText.trim(),
        pages,
        pageCount,
        confidence: evaluation.confidence,
        warnings: evaluation.warnings,
      }
    } catch (err) {
      console.error('[PDFParser] Parsing error:', err)
      return {
        text: '',
        pages: [],
        pageCount: 0,
        confidence: 0.1,
        warnings: [PARSER_WARNINGS.LOW_EXTRACTION_CONFIDENCE, err.message],
      }
    }
  }
}

export default PDFParser
