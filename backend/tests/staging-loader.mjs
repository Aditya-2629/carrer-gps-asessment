// Staging test loader (24 Dec 2026, local only, 0 paid calls).
// backend/node_modules absent hai staging copy mein, isliye suites
// ERR_MODULE_NOT_FOUND par mar jati thi (joined_x_grades, skills_only_ats).
// Yeh loader PEHLE asal package resolve karta hai; sirf jab package
// sach mein missing ho tab ek inert stub deta hai aur stderr par
// ek baar warn karta hai — stub kabhi chup-chaap asal behaviour
// ka daava nahi karta. Production run ke liye `npm install` hi sahi hai.
// Usage: node --import ./tests/staging-register.mjs tests/verify_x.js
const STUBS = {
  dotenv: `export default { config: () => ({}) }`,
  mongoose: `
    class Schema { constructor(def, opts) { this.def = def; this.opts = opts }
      index() {} pre() {} post() {} method() {} virtual() { return { get() {}, set() {} } } }
    Schema.Types = { ObjectId: String, Mixed: Object }
    const mongoose = { connection: { readyState: 0 }, Schema,
      model: (n) => ({ modelName: n }), models: {}, Types: Schema.Types,
      connect: async () => { throw new Error('staging stub: no DB (npm install karo asal run ke liye)') } }
    export default mongoose`,
  natural: `
    const natural = { NGrams: { bigrams: () => [], trigrams: () => [], ngrams: () => [] },
      WordTokenizer: class { tokenize(s) { return String(s).split(/\\W+/).filter(Boolean) } },
      PorterStemmer: { stem: (w) => w }, TfIdf: class { addDocument() {} } }
    export default natural`,
  'apify-client': `
    export class ApifyClient { constructor() { throw new Error('staging stub: Apify not called (0 paid)') } }
    export default { ApifyClient }`,
  '@google/generative-ai': `
    export class GoogleGenerativeAI { constructor() { throw new Error('staging stub: Gemini SDK missing (npm install)') } }
    export default { GoogleGenerativeAI }`,
  mammoth: `export default {
    extractRawText: async () => { throw new Error('staging stub: mammoth missing (npm install)') },
    convertToHtml: async () => { throw new Error('staging stub: mammoth missing (npm install)') } }`,
  'pdf-parse': `
    export class PDFParse { constructor() { throw new Error('staging stub: pdf-parse missing (npm install)') } }
    export default async () => { throw new Error('staging stub: pdf-parse missing (npm install)') }`,
  // Minimal repair only: valid JSON passes through untouched; trailing
  // commas / code fences stripped. Asal jsonrepair isse zyada karta hai —
  // malformed-JSON behaviour ka proof yeh stub NAHI hai.
  jsonrepair: `
    export function jsonrepair(s) {
      let t = String(s || '').trim().replace(/^\`\`\`(?:json)?/i, '').replace(/\`\`\`$/, '').trim()
      try { JSON.parse(t); return t } catch {}
      t = t.replace(/,\\s*([}\\]])/g, '$1')
      return t
    }
    export default jsonrepair`,
  express: `
    const e = () => ({ use() {}, get() {}, post() {}, put() {}, delete() {}, listen() {} })
    e.json = () => () => {}; e.urlencoded = () => () => {}; e.static = () => () => {}
    e.Router = () => ({ use() {}, get() {}, post() {}, put() {}, delete() {} })
    export default e`,
  cors: `export default () => () => {}`,
  multer: `
    const m = () => ({ single: () => () => {}, array: () => () => {}, fields: () => () => {}, none: () => () => {} })
    m.memoryStorage = () => ({}); m.diskStorage = () => ({})
    export default m`,
  'express-rate-limit': `export default () => () => {}`,
  nodemailer: `export default { createTransport: () => ({ sendMail: async () => ({}) }) }`,
  docx: `
    export class Document {} export class Paragraph {} export class TextRun {}
    export class Table {} export class TableRow {} export class TableCell {}
    export const Packer = { toBuffer: async () => Buffer.from('') }
    export const AlignmentType = {}; export const HeadingLevel = {}
    export const BorderStyle = {}; export const WidthType = {}
    export class ExternalHyperlink {} export class TabStopType {} export const UnderlineType = {}
    export const ShadingType = {}; export const LevelFormat = {}; export class SectionType {}`,
  esbuild: `export const build = async () => ({}); export const transform = async () => ({ code: '' }); export default { build, transform }`,
  resend: `export class Resend { constructor() { this.emails = { send: async () => ({}) } } }`,
  pdfkit: `export default class PDFDocument { constructor() { throw new Error('staging stub: pdfkit missing (npm install)') } }`,
  react: `export default {}; export const createElement = () => null; export const Fragment = 'Fragment'`,
  'react/jsx-runtime': `export const jsx = () => null; export const jsxs = () => null; export const Fragment = 'Fragment'`,
  '@react-pdf/renderer': `export const Document = () => null; export const Page = () => null;
    export const Text = () => null; export const View = () => null;
    export const StyleSheet = { create: (x) => x }; export const Font = { register() {} };
    export const renderToBuffer = async () => Buffer.from(''); export default {}`,
  'tesseract.js': `export default { createWorker: async () => { throw new Error('staging stub: tesseract missing (npm install)') } }`,
}
const warned = new Set()
export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context)
  } catch (err) {
    const bare = !specifier.startsWith('.') && !specifier.startsWith('/') &&
      !specifier.startsWith('node:') && !specifier.includes(':')
    if (bare && err?.code === 'ERR_MODULE_NOT_FOUND' && STUBS[specifier]) {
      if (!warned.has(specifier)) {
        warned.add(specifier)
        console.error(`[staging-loader] missing package "${specifier}" -> inert stub (asal run: npm install in backend/)`)
      }
      return { url: 'data:text/javascript,' + encodeURIComponent(STUBS[specifier]), shortCircuit: true }
    }
    // Bundler-style extensionless relative imports (frontend src/lib)
    // Node ESM mein fail hote hain; asal file .js hai to wahi resolve
    // karo — stub nahi, asal code.
    if (specifier.startsWith('.') && err?.code === 'ERR_MODULE_NOT_FOUND' &&
        !/\.[a-z]+$/i.test(specifier)) {
      for (const ext of ['.js', '.mjs', '/index.js']) {
        try { return await nextResolve(specifier + ext, context) } catch {}
      }
    }
    throw err
  }
}
