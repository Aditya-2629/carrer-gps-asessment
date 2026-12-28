/**
 * DOCX Document Parser
 * Uses mammoth to extract paragraphs, preserve headings, bullets, hyperlinks, and table content.
 */

import { TextNormalizer } from './textNormalizer.js'
import { PARSER_WARNINGS } from './parserTypes.js'

// Round13 zip-bomb pre-check: Round9 cap mammoth ke BAAD tha — 5MB docx
// decompress hoke GBs RAM kha sakta tha, cap tak pahunchta hi nahi tha.
// Central directory se uncompressed total pehle ginno; bada = saaf reject,
// mammoth chalta hi nahi. Garbage/truncated zip par null (mammoth apna
// error dega, purana behaviour).
export function zipUncompressedTotal(buffer) {
  try {
    if (!buffer || buffer.length < 22) return null
    // End-of-central-directory record dhoondo (comment max 64KB)
    const scanFrom = Math.max(0, buffer.length - 22 - 65536)
    let eocd = -1
    for (let i = buffer.length - 22; i >= scanFrom; i--) {
      if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
    }
    if (eocd === -1) return null
    const entries = buffer.readUInt16LE(eocd + 10)
    let off = buffer.readUInt32LE(eocd + 16)
    let total = 0
    for (let n = 0; n < entries; n++) {
      if (off + 46 > buffer.length || buffer.readUInt32LE(off) !== 0x02014b50) return null
      const uncompressed = buffer.readUInt32LE(off + 24)
      if (uncompressed === 0xffffffff) return Number.MAX_SAFE_INTEGER // ZIP64 size = resume nahi hai
      total += uncompressed
      if (total > 40 * 1024 * 1024) return total // jaldi ruk, poora scan bhi nahi
      off += 46 + buffer.readUInt16LE(off + 28) + buffer.readUInt16LE(off + 30) + buffer.readUInt16LE(off + 32)
    }
    return total
  } catch { return null }
}
export const MAX_DOCX_UNCOMPRESSED = 40 * 1024 * 1024

export class DOCXParser {
  /**
   * Parses DOCX file buffer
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
        warnings: [PARSER_WARNINGS.LOW_EXTRACTION_CONFIDENCE],
      }
    }

    const uncompressedTotal = zipUncompressedTotal(buffer)
    if (uncompressedTotal !== null && uncompressedTotal > MAX_DOCX_UNCOMPRESSED) {
      console.warn(`[DOCXParser] ADMIN_FLAG docx_zip_bomb_rejected: uncompressed ${uncompressedTotal} bytes`)
      return {
        text: '', pages: [], pageCount: 0, confidence: 0.1,
        warnings: [PARSER_WARNINGS.LOW_EXTRACTION_CONFIDENCE],
        userMessage: 'This Word file is too large inside to read safely. Please save a smaller .docx or PDF and upload again.',
        userCode: 'DOCX_TOO_LARGE_INSIDE',
      }
    }
    try {
      // Lazy: if mammoth is missing (staging without node_modules), no crash on import;
      // a labelled warning on parse (catch below).
      const mammoth = (await import('mammoth')).default
      // 1. Extract HTML representation to retain headings, lists, tables, and links
      const htmlResult = await mammoth.convertToHtml({ buffer })
      // Round9 zip-bomb class: chhoti docx phool ke MBs HTML/text ban sakti
      // hai; regex chain se pehle cap. Resume isse kahin chhota hota hai.
      const rawHtml = (htmlResult.value || '').slice(0, 2_000_000)

      // 2. Extract plain text as fallback/comparison
      const rawTextResult = await mammoth.extractRawText({ buffer })
      const rawText = (rawTextResult.value || '').slice(0, 2_000_000) // Round13 raw lane par bhi cap

      // 3. Convert HTML structure to structured markdown/text preserving headings & bullets
      const structuredText = this.htmlToStructuredText(rawHtml)
      const finalText = (structuredText || TextNormalizer.cleanText(rawText)).slice(0, 300_000)

      const warnings = []
      // Round36: mammoth warnings ginati/length dono cap — hazaaron
      // warning wala docx payload/log phula sakta tha.
      if (htmlResult.messages && htmlResult.messages.length > 0) {
        for (const msg of htmlResult.messages.slice(0, 20)) {
          if (msg.type === 'warning') {
            warnings.push(String(msg.message || '').slice(0, 300))
          }
        }
      }

      const evaluation = TextNormalizer.evaluateExtraction(finalText, 1)

      return {
        text: finalText,
        pages: [
          {
            pageNumber: 1,
            text: finalText,
          },
        ],
        pageCount: 1, // DOCX does not have fixed physical pages without layout engine
        confidence: evaluation.confidence,
        warnings: [...warnings, ...evaluation.warnings],
      }
    } catch (err) {
      console.error('[DOCXParser] Parsing error:', err)
      return {
        text: '',
        pages: [],
        pageCount: 0,
        confidence: 0.1,
        warnings: [PARSER_WARNINGS.LOW_EXTRACTION_CONFIDENCE, err.message],
      }
    }
  }

  /**
   * Converts HTML fragments into structured markdown-like text
   */
  static htmlToStructuredText(html) {
    if (!html) return ''

    // Round36: nested list mein parent/child bullet chipak jaata tha
    // ("bulletChild") aur unclosed-tag HTML par (.*?) capture regex
    // quadratic tha (240KB = 6s, 1 CPU par sab candidate atke).
    // Capture ki jagah seedha tag-transform: har bullet/heading/cell
    // marker salamat, scan linear, nested structure mein text nahi
    // ghulta.
    let text = html
      // Hyperlinks (nested <a> valid nahi, tempered capture safe hai)
      .replace(/<a\s+(?:[^>]*?\s+)?href="([^"]*)"[^>]*>((?:(?!<a[\s>]).)*?)<\/a>/gi, '$2 ($1)')
      .replace(/<h[1-2][^>]*>/gi, '\n\n## ')
      .replace(/<\/h[1-2]>/gi, '\n')
      .replace(/<h[3-6][^>]*>/gi, '\n\n### ')
      .replace(/<\/h[3-6]>/gi, '\n')
      .replace(/<li[^>]*>/gi, '\n• ')
      .replace(/<\/li>/gi, '\n')
      .replace(/<\/?(?:ul|ol)[^>]*>/gi, '\n')
      .replace(/<tr[^>]*>/gi, '\n')
      .replace(/<\/tr>/gi, '')
      .replace(/<t[dh][^>]*>/gi, ' | ')
      .replace(/<\/t[dh]>/gi, '')
      .replace(/<p[^>]*>/gi, '\n')
      .replace(/<\/p>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      // Strip any remaining HTML tags
      .replace(/<[^>]+>/g, '')

    return TextNormalizer.cleanText(text)
  }
}

export default DOCXParser
