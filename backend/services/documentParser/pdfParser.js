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
      const docInfo = await parser.getInfo().catch(() => null)
      const pageCount = docInfo?.pages || 1
      // Team E 28 Dec: a 100-page PDF looped page-by-page with no cap —
      // upload freeze. A resume lives in the first pages; cap the read.
      const pagesToRead = Math.min(pageCount, 15)

      const pages = []
      let aggregatedText = ''

      // Attempt per-page extraction
      let perPageFailed = false
      for (let p = 1; p <= pagesToRead; p++) {
        try {
          const pageRes = await parser.getPageText(p)
          const rawPageText = typeof pageRes === 'string' ? pageRes : pageRes?.text || ''
          const cleanedPageText = TextNormalizer.cleanText(rawPageText)

          pages.push({
            pageNumber: p,
            text: cleanedPageText,
          })

          aggregatedText += `\n--- Page ${p} ---\n${cleanedPageText}\n`
        } catch (_pageErr) {
          // If per-page text extraction fails, break immediately to full getText()
          perPageFailed = true
          break
        }
      }

      // If per-page loop failed or didn't yield text, call full getText()
      if (perPageFailed || !aggregatedText.trim()) {
        pages.length = 0
        aggregatedText = ''
        const fullTextRes = await parser.getText()
        const rawFullText = typeof fullTextRes === 'string' ? fullTextRes : fullTextRes?.text || ''
        aggregatedText = TextNormalizer.cleanText(rawFullText)
        pages.push({
          pageNumber: 1,
          text: aggregatedText,
        })
      }

      // Scan buffer for embedded PDF /URI hyperlink annotations (e.g. clickable "LinkedIn" or "GitHub" links)
      try {
        const rawPdfString = buffer.toString('latin1')
        const discoveredLinks = new Set()

        // 1. Literal /URI (...) strings
        const uriLiteralMatches = rawPdfString.matchAll(/\/URI\s*\(([^)]+)\)/gi)
        for (const match of uriLiteralMatches) {
          const rawUrl = match[1]?.trim()
          if (rawUrl && (/linkedin\.com\/in\//i.test(rawUrl) || /github\.com\//i.test(rawUrl))) {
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
              if (decodedUrl && (/linkedin\.com\/in\//i.test(decodedUrl) || /github\.com\//i.test(decodedUrl))) {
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
          const ocrText = await Promise.race([
            ocrPdfBuffer(buffer),
            new Promise((resolve) => setTimeout(() => resolve(''), 45000)),
          ])
          if (ocrText && ocrText.trim().length > textOnly.length) {
            aggregatedText = TextNormalizer.cleanText(ocrText)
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
