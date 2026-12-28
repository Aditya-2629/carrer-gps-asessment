/**
 * Unified Document Parser
 * Entry point for parsing PDF, DOCX, and plain-text resumes.
 */

import { PDFParser } from './pdfParser.js'
import { DOCXParser } from './docxParser.js'
import { TextNormalizer } from './textNormalizer.js'
import { DOCUMENT_TYPES, PARSER_WARNINGS } from './parserTypes.js'

export class DocumentParser {
  /**
   * Universal parser method
   *
   * @param {Object} options
   * @param {Buffer} [options.buffer] - Raw file buffer
   * @param {string} [options.mimeType] - MIME type (e.g. 'application/pdf')
   * @param {string} [options.filename] - Original filename
   * @param {string} [options.text] - Plain text if already supplied
   * @returns {Promise<{ type: string, rawText: string, pages: Array, pageCount: number, confidence: number, warnings: string[] }>}
   */
  static async parse({ buffer, mimeType = '', filename = '', text = '' }) {
    // 1. Direct text mode
    if (text && typeof text === 'string' && text.trim().length > 0) {
      const cleaned = TextNormalizer.cleanText(text)
      const evaluation = TextNormalizer.evaluateExtraction(cleaned, 1)
      return {
        type: DOCUMENT_TYPES.PLAIN_TEXT,
        rawText: cleaned,
        pages: [{ pageNumber: 1, text: cleaned }],
        pageCount: 1,
        confidence: evaluation.confidence,
        warnings: evaluation.warnings,
      }
    }

    if (!buffer || buffer.length === 0) {
      return {
        type: DOCUMENT_TYPES.PLAIN_TEXT,
        rawText: '',
        pages: [],
        pageCount: 0,
        confidence: 0,
        warnings: [PARSER_WARNINGS.SCANNED_OR_EMPTY_PDF],
      }
    }

    const lowerMime = (mimeType || '').toLowerCase()
    const lowerFilename = (filename || '').toLowerCase()

    // Team E 28 Dec: sniff the real bytes first. A DOCX renamed to .pdf
    // (or a PDF renamed to .docx) used to die in the wrong parser with a
    // generic "scanned" error; an old binary .doc (OLE) was promised in
    // the UI but mammoth can never read it. Content wins over the name.
    const head = buffer.subarray(0, 8)
    const isPdfBytes = head.subarray(0, 5).toString('latin1') === '%PDF-'
    const isZipBytes = head[0] === 0x50 && head[1] === 0x4b && (head[2] === 0x03 || head[2] === 0x05 || head[2] === 0x07)
    const isOleBytes = head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0
    if (isOleBytes) {
      return {
        type: DOCUMENT_TYPES.DOCX,
        rawText: '',
        pages: [],
        pageCount: 0,
        confidence: 0,
        warnings: [PARSER_WARNINGS.OLD_DOC_FORMAT],
        userMessage: 'This is an old-format Word file (.doc) that we cannot read. Please open it in Word, save it as .docx or PDF, and upload again.',
        userCode: 'OLD_DOC_FORMAT',
      }
    }
    const sniffedPdf = isPdfBytes
    const sniffedDocx = isZipBytes
    if (!sniffedPdf && !sniffedDocx &&
        (lowerFilename.endsWith('.pdf') || lowerFilename.endsWith('.docx') || lowerFilename.endsWith('.doc'))) {
      return {
        type: DOCUMENT_TYPES.PLAIN_TEXT,
        rawText: '',
        pages: [],
        pageCount: 0,
        confidence: 0,
        warnings: [PARSER_WARNINGS.NOT_A_DOCUMENT],
        userMessage: 'This file is not really a PDF or Word document, even though its name ends that way. Please upload your resume as a real PDF or .docx file.',
        userCode: 'NOT_A_DOCUMENT',
      }
    }

    // 2. PDF
    if (
      sniffedPdf ||
      (!sniffedDocx && (lowerMime.includes('pdf') || lowerFilename.endsWith('.pdf')))
    ) {
      const parsed = await PDFParser.parse(buffer)
      return {
        type: DOCUMENT_TYPES.PDF,
        rawText: parsed.text,
        pages: parsed.pages,
        pageCount: parsed.pageCount,
        confidence: parsed.confidence,
        warnings: parsed.warnings,
        ...(parsed.userMessage ? { userMessage: parsed.userMessage, userCode: parsed.userCode } : {}), // Round13: saaf wajah candidate tak
      }
    }

    // 3. DOCX / DOC
    if (
      sniffedDocx ||
      lowerMime.includes('word') ||
      lowerMime.includes('officedocument') ||
      lowerFilename.endsWith('.docx') ||
      lowerFilename.endsWith('.doc')
    ) {
      const parsed = await DOCXParser.parse(buffer)
      return {
        type: DOCUMENT_TYPES.DOCX,
        rawText: parsed.text,
        pages: parsed.pages,
        pageCount: parsed.pageCount,
        confidence: parsed.confidence,
        warnings: parsed.warnings,
        ...(parsed.userMessage ? { userMessage: parsed.userMessage, userCode: parsed.userCode } : {}),
      }
    }

    // 4. Fallback: treat buffer as UTF-8 text
    const fallbackText = TextNormalizer.cleanText(buffer.toString('utf-8'))
    const evaluation = TextNormalizer.evaluateExtraction(fallbackText, 1)

    return {
      type: DOCUMENT_TYPES.PLAIN_TEXT,
      rawText: fallbackText,
      pages: [{ pageNumber: 1, text: fallbackText }],
      pageCount: 1,
      confidence: evaluation.confidence,
      warnings: [PARSER_WARNINGS.UNSUPPORTED_FORMAT, ...evaluation.warnings],
    }
  }
}

export { DOCUMENT_TYPES, PARSER_WARNINGS }
export default DocumentParser
