// Resume test checklist audit v2 — 26 Dec 2026, LOCAL ONLY, 0 paid calls.
// v1 source: Claude Sahil reviews (checks 1-22). v2 source: Claude
// checklist-gap review 26 Dec 2026 — checks 23-36 + fix list. Biggest
// gap Claude named: nothing compared output with input. So every
// bullet/number/skill is tagged original vs tool-added when the data
// carries tags (bullet.original + bullet.addedMetrics); style checks
// FAIL only on added text, originals only WARN. When tags/source are
// absent the input-compare checks return exercised:false — never a
// fake pass. Check 26 (no invented events) needs an LLM judge and is
// NOT faked here; it stays manual/critic in the checklist file.
import { checkBulletTense, extractNumberTokens } from './rewriteGuards.js'
import { neighbourGrammarIssues } from './dictionaryRepair.js'
import { placeholderHits } from '../../../utils/placeholderGuard.js'
import { hasMarkdownLeak } from '../../../utils/markdownGuard.js'
import { todayIST, computeDateFacts } from '../../../utils/todayDate.js'
import { hasMetricNumber, computeDensityFromTexts } from '../bulletEngine/metricNumber.js'
const s67=(v)=>typeof v==='string'?v:'' // Round67: array/object garbage asal text nahi


const text = (b) => (typeof b==='string'?b:(s67(b?.rewritten) || s67(b?.text))).replace(/\*\*/g, '')
// Today's actual date from IST (26 Dec 2026) — a hardcoded date goes wrong tomorrow.
const REF_DATE = new Date(`${todayIST().iso}T00:00:00Z`)

// Fix: number counts ignore dates and coded names (ICD-10, EDI 837, 24/7).
export function stripCodedNames(t) {
  return s67(t)
    .replace(/\bICD[-\s]?\d+(?:\.\d+)?\b/gi, 'ICD')
    .replace(/\bEDI\s*\d{3}\b/gi, 'EDI')
    .replace(/\b24\s*\/\s*7\b/g, 'round-the-clock')
    .replace(/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+(?:19|20)\d{2}\b/gi, 'DATE')
    .replace(/\b(?:19|20)\d{2}[-/](?:0?[1-9]|1[0-2])\b/g, 'DATE')
    .replace(/\b(?:19|20)\d{2}\b/g, 'YEAR')
    // gatefix: version/standard/code numbers are NOT metrics — Claude
    // counted Alekya 7/24, digit-scan said 11/24 (WCAG 2.1, Section
    // 508, Bootstrap 4.x, OAuth 2.0, Angular 10/12, EDI 837...).
    // Lane A audit (28 Dec): tech-name versions are not metrics —
    // Angular 12 / Angular (7/10/12) / Bootstrap 4.x/5.x / React 18
    // must not count as quantified (budget + audit density).
    .replace(/\b(?:bootstrap|angular(?:js)?|react(?:\s*native)?|vue(?:\.?js)?|node(?:\.?js)?|java(?:script)?|typescript|python|spring(?:\s*boot)?|html|css|oauth|wcag|webpack|jest|kubernetes|docker|postgresql|postgres|mysql|mongodb|redis|kafka|elasticsearch|next(?:\.?js)?|express|django|flask|laravel|rails|php|\.?net|go|rust|swift|kotlin|android|ios|sql\s*server|section|iso|soc|pci(?:\s*dss)?)\s*(?:\.js)?\s*-?\s*v?\s*\(?\s*\d+(?:\.\d+)*(?:\.x)?(?:\s*\/\s*\d+(?:\.\d+)*(?:\.x)?)*\s*\)?/gi, 'VERSION')
    .replace(/\bSection\s+\d+\b/gi, 'SECTION')
    .replace(/\bWCAG\s*[\d.]*/gi, 'WCAG')
    .replace(/\bEDI(?:\s+X12)?\s*\d{3}(?:\s*\/\s*\d{3})?\b/gi, 'EDI')
    .replace(/\bX12\s*\d{3}\b/gi, 'EDI').replace(/\bX12\b/gi, 'EDI').replace(/\bHL7\b/gi, 'HL')
    .replace(/\b\d{3}\s+(?:claims|remittance)\b/gi, 'EDI')
    .replace(/(?<!\$)\b\d+(?:\.\d+)+\s*x?\b(?![kKmM]\b)(?!\s*(?:seconds?|hours?|days?|%|million|billion))/gi, 'VERSION')
    .replace(/\b\d+\.x\b/gi, 'VERSION')
    .replace(/\b\d+\s*\/\s*\d+\b/g, 'VERSION')
    .replace(/\b[A-Za-z]{1,5}\d+(?:\.\d+)?(?:\.js)?\b/g, 'CODE')
    .replace(/\b\d+-person\b/gi, 'TEAM')
    .replace(/\b\d+(?:\.\d+)?\+?\s*(?:years?|yrs?|months?)\b/gi, 'DURATION')
}
// One density predicate (verify11): metricNumber.hasMetricNumber —
// codes/versions stripped, spelled-out quantities counted, same as
// planner + canonical. stripCodedNames above stays for numbersIn.
const hasNumber = (t) => hasMetricNumber(s67(t))
const numbersIn = (t) => [...stripCodedNames(t).matchAll(/\$?\d[\d,]*(?:\.\d+)?\s*(?:%|[kKmM]\b|\+)?/g)]
  .map((m) => m[0].replace(/[\s,]/g, '').toLowerCase()).filter((s) => /\d/.test(s))
const normNum = (s) => String(s).replace(/[\s,$]/g, '').toLowerCase()

function shapeOf(t) {
  if (/;/.test(t)) return 'result-semicolon-duties'
  if (/\bby\s+\w+ing\b/i.test(t)) return 'action-by-gerund'
  const firstClause = t.split(/[,;]/)[0] || ''
  if (hasNumber(firstClause)) return 'result-first-clause'
  if (/^(?:responsible|worked|helped|involved|tasked)\b/i.test(t)) return 'weak-opener'
  return 'plain-action'
}

const SCOPE_RE = /\b(?:per|each|every)\s+(?:day|week|month|quarter|year|sprint|release)\b|\b(?:across|within|among|over|during)\b|\bfrom\s+[\d$]|\bto\s+[\d$]|\bof\s+(?:the\s+)?\d|\bmonthly\b|\bweekly\b|\bannually\b|\bannual\b/i
const BASELINE_RE = /\bfrom\b|\bto\b|\bbaseline\b|\bbefore\b|\bafter\b|\bwas\b|\bwere\b|\d+\s*(?:->|→|to)\s*\d+/i

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 }
export function parseDateRange(dates) {
  const s = s67(dates)
  const parts = s.split(/\s*[-–—]\s*/)
  const parse = (p, isEnd) => {
    if (!p) return null
    if (/present|current/i.test(p)) return REF_DATE
    let m = p.match(/([A-Za-z]{3,9})\.?\s+(\d{4})/)
    if (m && MONTHS[m[1].slice(0, 3).toLowerCase()] !== undefined)
      return new Date(Date.UTC(+m[2], MONTHS[m[1].slice(0, 3).toLowerCase()], 1))
    m = p.match(/(\d{4})[-/](\d{1,2})/)
    if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, 1))
    m = p.match(/\b(\d{4})\b/)
    if (m) return new Date(Date.UTC(+m[1], isEnd ? 11 : 0, 1))
    return null
  }
  if (parts.length < 2) return { start: parse(s, false), end: parse(s, true) }
  return { start: parse(parts[0], false), end: parse(parts.slice(1).join('-'), true) }
}

// 30. Tool release years (only tools with a clear public release year).
const TOOL_RELEASE = {
  langchain: 2022, chatgpt: 2022, 'gpt-4': 2023, 'github copilot': 2021,
  copilot: 2021, snowflake: 2014, dbt: 2016, airflow: 2015, 'power bi': 2015,
  tableau: 2003, looker: 2012, databricks: 2013, spark: 2014, kafka: 2011,
  docker: 2013, kubernetes: 2014, react: 2013, angular: 2016, vue: 2014,
  typescript: 2012, 'node.js': 2009, mongodb: 2009, postgresql: 1996,
  python: 1991, sql: 1974, excel: 1985, jira: 2002, salesforce: 1999,
  'google analytics': 2005, figma: 2016, notion: 2016, slack: 2013,
  'microsoft fabric': 2023, fabric: 2023, 'azure synapse': 2019,
  bigquery: 2011, redshift: 2013, fivetran: 2012, 'power automate': 2016,
}
const TOOL_VOCAB = [...Object.keys(TOOL_RELEASE),
  'java', 'javascript', 'html', 'css', 'aws', 'azure', 'gcp', 'git', 'linux',
  'sas', 'spss', 'r', 'vba', 'sharepoint', 'confluence', 'servicenow',
  'workday', 'sap', 'oracle', 'mysql', 'teradata', 'alteryx', 'informatica',
  'epic', 'cerner', 'meditech', 'facets', 'qnext', 'healthrules']
const toolHits = (t) => {
  const low = ` ${t.toLowerCase()} `
  return TOOL_VOCAB.filter((tool) => {
    const esc = tool.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`(?<![a-z])${esc}(?![a-z])`, 'i').test(low)
  })
}

const ACRONYMS = {
  UAT: 'user acceptance testing', ETL: 'extract transform load',
  KPI: 'key performance indicator', SLA: 'service level agreement',
  CRM: 'customer relationship management', ERP: 'enterprise resource planning',
  HIPAA: 'health insurance portability', EDI: 'electronic data interchange',
  HCPCS: 'healthcare common procedure', CPT: 'current procedural terminology',
  HEDIS: 'healthcare effectiveness data', PHI: 'protected health information',
  PII: 'personally identifiable information', SOP: 'standard operating procedure',
  BRD: 'business requirements document', FRD: 'functional requirements document',
  SDLC: 'software development life cycle', ROI: 'return on investment',
}
const BAD_CASING = ['Javascript', 'Typescript', 'Github', 'Linkedin', 'Powerbi',
  'Postgresql', 'Mongodb', 'Nodejs', 'Reactjs', 'Sql', 'Html', 'Css', 'Aws',
  'Azuredevops', 'Ms excel', 'MS-Excel', 'power-BI', 'tableau', 'snowflake']

const metricShape = (m) => {
  const s = String(m).toLowerCase()
  if (/hours?\s+(saved|per)/.test(s)) return 'hours-saved'
  if (/%/.test(s)) return 'percent'
  if (/views?/.test(s)) return 'views'
  if (/rows?|records?/.test(s)) return 'rows-records'
  if (/reports?/.test(s)) return 'reports'
  if (/stakeholders?|users?/.test(s)) return 'users-stakeholders'
  if (/\$/.test(s)) return 'dollars'
  if (/days?|weeks?|turnaround|cycle|seconds?/.test(s)) return 'time'
  if (/components?/.test(s)) return 'components'
  if (/jobs?/.test(s)) return 'jobs'
  if (/services?/.test(s)) return 'services'
  if (/kpis?/.test(s)) return 'kpi-count'
  if (/mismatch/.test(s)) return 'mismatch-types'
  if (/source systems?/.test(s)) return 'source-systems'
  return 'other'
}
const metricValue = (m) => {
  const hit = String(m).replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*([kKmM])?/)
  if (!hit) return null
  let v = parseFloat(hit[1])
  if (hit[2]) v *= hit[2].toLowerCase() === 'k' ? 1e3 : 1e6
  return v
}

const tokens = (t) => new Set(String(t).toLowerCase().replace(/[^a-z0-9 ]/g, ' ')
  .split(/\s+/).filter((w) => w.length > 2))
const overlap = (a, b) => {
  const A = tokens(a); const B = tokens(b)
  if (!A.size) return 0
  let hit = 0
  for (const w of A) if (B.has(w)) hit += 1
  return hit / A.size
}

export function auditChecklist(bullets = [], opts = {}) {
  const { summary = '', wallSkills = [], source = null, prepEntries = null,
    roles = null, exportedText = null, education = null, outputSections = [],
    promptMessages = null, dateFacts = null, headline = '', skillsLines = null,
    certifications = null, domainKeywords = null,
    addedCount = null, addedCurrentCount = null } = opts
  const rawList = Array.isArray(bullets) ? bullets : []
  // Empty shipped bullets were filtered out before every check, so
  // an empty bullet in the final text audited clean (28 Dec lane).
  const emptyBullets = rawList.filter((b) => !text(b).trim()).length
  const list = rawList.filter((b) => text(b).trim())
  const texts = list.map(text)
  const expIdx = list.map((b, i) => (b?.section === 'projects' ? -1 : i)).filter((i) => i >= 0)
  const expTexts = expIdx.map((i) => texts[i])
  const currentTexts = list.filter((b) => b?.isCurrentRole).map(text)
  const tagsAvailable = list.some((b) => b && (b.original !== undefined || Array.isArray(b.addedMetrics)))
  const addedTexts = list.flatMap((b) => (Array.isArray(b?.addedMetrics) ? b.addedMetrics.map(String) : []))
  const originalTexts = list.map((b) => String(b?.original ?? '')).filter(Boolean)

  // 1-2. Density. Fix: cap-limited density is a WARNING, not a fail —
  // 24 bullets, 0 original numbers, cap 6 added => 25% max, target
  // 40-50% is unreachable by construction.
  const densityOf = (arr) => {
    const d = computeDensityFromTexts(arr)
    return { withNumber: d.quantified, quantified: d.quantified,
      unquantified: d.unquantified, total: d.total, pct: d.quantifiedPct,
      quantifiedPct: d.quantifiedPct, source: d.source }
  }
  // Verify11: density denominator = ALL shipped bullets (exp +
  // projects), same as canonicalNumbers — exp-only read 43% beside
  // canonical 25%. Current-role density below stays a labelled subset.
  const density = densityOf(texts)
  const currentDensity = densityOf(currentTexts)
  const origNumberBullets = list.filter((b) => b?.original && hasNumber(b.original)).length
  const maxAchievablePct = tagsAvailable && texts.length
    ? Math.round((100 * (origNumberBullets + Math.min(6, texts.length - origNumberBullets)))
      / texts.length)
    : (addedCount !== null && texts.length
      // PDF gate: originals = numbered minus tool-added (upper bound);
      // cap 6 added total. Labelled estimate, not a tag proof.
      ? Math.round((100 * (Math.max(0, density.withNumber - addedCount)
        + Math.min(6, texts.length))) / texts.length)
      : null)
  density.maxAchievablePct = maxAchievablePct
  density.status = density.pct === null ? 'not-exercised'
    : density.pct >= 35 && density.pct <= 55 ? 'pass'
    : density.pct < 35 && maxAchievablePct !== null && maxAchievablePct < 35 ? 'warning-cap-limited'
    : 'fail'
  density.pass = density.status === 'pass' || density.status === 'warning-cap-limited'
  const addedTotalKnown = tagsAvailable ? addedTexts.length : addedCount
  currentDensity.status = currentTexts.length === 0 ? 'not-exercised'
    : currentDensity.pct >= 45 && currentDensity.pct <= 65 ? 'pass'
    // 57 tradeoff: cap full (6 added) and weakest-role-first allocation
    // can leave current at 3/8; that is labelled warn, not hidden pass.
    : currentDensity.pct < 45 && addedTotalKnown !== null && addedTotalKnown >= 6
      ? 'warning-cap-limited' : 'fail'
  currentDensity.pass = currentTexts.length === 0 ? null
    : currentDensity.status === 'pass' || currentDensity.status === 'warning-cap-limited'

  // 3. Tense. Fix: finished work in a current job may be past tense —
  // purely-past current bullet = warn; MIXED tense in one bullet = fail.
  let tenseClean = 0
  const tenseFlagged = []
  const tenseWarned = []
  list.forEach((b, i) => {
    const expected = b?.isCurrentRole ? 'present' : 'past'
    const issues = checkBulletTense(texts[i], expected, b?.bulletId || i)
      .filter((x) => x.type === 'tense')
    if (!issues.length) { tenseClean += 1; return }
    const mixed = /;/.test(texts[i])
      || /\b(?:delivered|built|led|created|designed|developed|implemented|reduced|improved|cut|saved|launched|completed)\b[^.;]*\b(?:translate|build|lead|create|design|develop|implement|reduce|improve|manage|support|work)\b/i.test(texts[i])
    if (b?.isCurrentRole && !mixed) tenseWarned.push(b?.bulletId || i)
    else tenseFlagged.push(b?.bulletId || i)
  })

  // 4. Shape variety. Fix: opener cap is a count (max 3), not 25%.
  const shapes = {}
  for (const t of expTexts) shapes[shapeOf(t)] = (shapes[shapeOf(t)] || 0) + 1
  const maxShape = Math.max(0, ...Object.values(shapes))
  const shapeSharePct = expTexts.length ? Math.round((maxShape / expTexts.length) * 1000) / 10 : null
  const semicolonSharePct = expTexts.length
    ? Math.round(((shapes['result-semicolon-duties'] || 0) / expTexts.length) * 1000) / 10 : null
  const openers = {}
  for (const t of expTexts) {
    const w = (t.match(/^[A-Za-z]+/) || [''])[0].toLowerCase()
    if (w) openers[w] = (openers[w] || 0) + 1
  }
  const openerMax = Math.max(0, ...Object.values(openers))
  const openerMaxSharePct = expTexts.length ? Math.round((openerMax / expTexts.length) * 1000) / 10 : null

  // 5+22 merged. Percent scope: scope words in bullet OR baseline in
  // prep entry (added percents). 99.9% uptime-style exempt.
  const prepByBullet = {}
  for (const p of prepEntries || []) (prepByBullet[p.bulletId] ||= []).push(p)
  let percentTotal = 0; let percentScoped = 0; let percentExempt = 0
  const percentValues = {}
  const addedPercentValues = {}
  list.forEach((b, i) => {
    const pcts = [...stripCodedNames(texts[i]).matchAll(/(\d+(?:\.\d+)?)\s*%/g)]
    for (const p of pcts) {
      percentValues[p[1]] = (percentValues[p[1]] || 0) + 1
      if (/\buptime\b|\baccuracy\b|\bavailability\b/i.test(texts[i]) && parseFloat(p[1]) >= 90) {
        percentExempt += 1; continue
      }
      percentTotal += 1
      const prepBaseline = (prepByBullet[b?.bulletId] || [])
        .some((e) => BASELINE_RE.test(`${e.metricBasis || ''} ${e.metricDefend || ''} ${e.basis || ''}`))
      if (SCOPE_RE.test(texts[i]) || prepBaseline) percentScoped += 1
    }
  })
  for (const m of addedTexts) {
    for (const p of String(m).matchAll(/(\d+(?:\.\d+)?)\s*%/g))
      addedPercentValues[p[1]] = (addedPercentValues[p[1]] || 0) + 1
  }
  // 6. Same percent repeated — fail only on added, warn on original.
  const repeatedPercents = Object.entries(percentValues)
    .filter(([, n]) => n > 1).map(([v, n]) => ({ value: `${v}%`, count: n }))
  const repeatedAddedPercents = Object.entries(addedPercentValues)
    .filter(([, n]) => n > 1).map(([v, n]) => ({ value: `${v}%`, count: n }))

  // 7-8. Plus-form / unsure — fail only on added text, warn originals.
  const plusIn = (arr) => arr.reduce((n, t) =>
    n + (stripCodedNames(t).match(/\d[\d,.]*\s*[kKmM]?\s*\+/g) || []).length
      + (t.match(/\bmore than\s+\d/gi) || []).length
      + (t.match(/\bover\s+\d/gi) || []).length, 0)
  // 45 (gatefix 26 Dec): word unsure forms count too — "about half",
  // "about two-thirds", "roughly halve" slipped past the digit-only scan.
  const unsureIn = (arr) => arr.reduce((n, t) =>
    n + (t.match(/~\s*\$?\d/g) || []).length
      + (t.match(/\babout\s+\$?\d/gi) || []).length
      + (t.match(/\bapproximately\s+\$?\d/gi) || []).length
      + (t.match(/\b(?:about|roughly|nearly|almost|approximately)\s+(?:half|a\s+half|two[-\s]thirds|a\s+third|a\s+quarter|double|halve|halved)\b/gi) || []).length, 0)
  const plusForm = plusIn(texts)
  const plusFormAdded = tagsAvailable ? plusIn(addedTexts) : null
  const plusFormOriginalWarn = tagsAvailable ? plusIn(originalTexts) : null
  const unsureForm = unsureIn(texts)
  const unsureAdded = tagsAvailable ? unsureIn(addedTexts) : null
  const unsureOriginalWarn = tagsAvailable ? unsureIn(originalTexts) : null

  // 9. Hedged. Fix: "helped" is NOT auto-penalized (removing it can
  // create a claim-bigger-than-role failure).
  const hedged = texts.reduce((n, t) =>
    n + (t.match(/\bpotential\b/gi) || []).length
      + (t.match(/\bcontributing to\b/gi) || []).length, 0)
  const helpedCount = texts.reduce((n, t) => n + (t.match(/\bhelped\b/gi) || []).length, 0)

  // 10-11. Summary: 50-80 words (not lines). Fix: years-of-experience
  // exempt from summary-bullet number match (check 29 covers it).
  const summaryText = String(summary || '').trim()
  const summaryWords = summaryText ? summaryText.split(/\s+/).filter(Boolean).length : 0
  const summarySentences = summaryText ? summaryText.split(/(?<=[.!?])\s+/).filter(Boolean).length : 0
  const bulletCorpus = texts.join(' ')
  const summaryForNumbers = summaryText
    .replace(/\b\d+\+?\s*(?:years?|yrs?)\b/gi, 'YEARS')
  const summaryNumbers = [...stripCodedNames(summaryForNumbers)
    .matchAll(/\$?\d[\d,.]*\s*[kKmM%]?\+?/g)]
    .map((m) => m[0].trim()).filter((s) => /\d/.test(s))
  const summaryNumbersNotInBullets = summaryNumbers
    .filter((n) => !bulletCorpus.includes(n.replace(/\s+/g, '')) && !bulletCorpus.includes(n))

  // 12. Joined words heuristic (unchanged from v1).
  const JOIN_VOCAB = ['cost', 'state', 'data', 'quality', 'level', 'containment',
    'health', 'care', 'claims', 'member', 'report', 'reporting', 'business',
    'analysis', 'system', 'process', 'management', 'customer', 'service']
  const JOIN_ALLOW = new Set(['healthcare', 'database', 'workflow', 'workflows'])
  const joinedWords = []
  for (const t of texts) {
    for (const w of t.match(/\b[a-z]{9,}\b/g) || []) {
      if (JOIN_ALLOW.has(w)) continue
      const hit = JOIN_VOCAB.some((a) => w.startsWith(a) && w.length > a.length + 3
        && JOIN_VOCAB.some((b) => w.slice(a.length).startsWith(b)))
      if (hit) joinedWords.push(w)
    }
  }

  // 13. Wall-only skills = prep verify list, NOT a fail.
  const corpusLower = bulletCorpus.toLowerCase()
  const wallOnly = (wallSkills || []).filter((s) => s && !corpusLower.includes(String(s).toLowerCase()))

  // ---- v2 checks 23-36 ---------------------------------------------
  const outputCorpus = `${summaryText} ${bulletCorpus} ${(wallSkills || []).join(' ')} `
    + `${(roles || []).map((r) => `${r.title || ''} ${r.company || ''}`).join(' ')} `
    + `${(outputSections || []).join(' ')}`
  const outputLower = outputCorpus.toLowerCase()

  // 23. Nothing lost (needs source).
  let nothingLost = { exercised: false }
  if (source) {
    const srcBullets = source.bullets || []
    const matched = srcBullets.filter((sb) =>
      texts.some((t) => overlap(sb, t) >= 0.35)).length
    const missingRoles = (source.roles || []).filter((r) =>
      r && !outputLower.includes(String(r).toLowerCase().split('/')[0].trim()))
    const missingSkills = (source.skills || []).filter((s) =>
      s && !outputLower.includes(String(s).toLowerCase()))
    const missingProjects = (source.projects || []).filter((p) =>
      p && overlap(p, outputCorpus) < 0.4)
    const missingCerts = (source.certifications || []).filter((c) =>
      c && overlap(c, outputCorpus) < 0.4)
    nothingLost = {
      exercised: true, sourceBullets: srcBullets.length, matchedBullets: matched,
      bulletPct: srcBullets.length ? Math.round((matched / srcBullets.length) * 1000) / 10 : null,
      missingRoles: missingRoles.length, missingSkills: missingSkills.length,
      missingProjects: missingProjects.length, missingCerts: missingCerts.length,
      pass: matched === srcBullets.length && !missingRoles.length
        && !missingSkills.length && !missingProjects.length && !missingCerts.length,
    }
  }

  // 24. Facts unchanged (needs original tags / source roles).
  let factsUnchanged = { exercised: false }
  if (tagsAvailable || source?.rolesDetailed) {
    let originalNumbersChecked = 0; let originalNumbersChanged = 0
    for (const b of list) {
      if (!b?.original) continue
      // One number definition (extractNumberTokens): spelled
      // numbers ("thirty percent" -> "40%"), versions ("Python
      // 3.11" -> "3.12") and scale forms ("1k" == "1,000",
      // "$1.2M" == "$1.2 million") compare by value+unit. The old
      // digit scan stripped versions/codes and never saw spelled
      // numbers, so those original-number changes audited clean.
      const outKeys = new Set(extractNumberTokens(text(b)).map((x) => x.key))
      for (const tok of extractNumberTokens(String(b.original))) {
        originalNumbersChecked += 1
        if (!outKeys.has(tok.key)) originalNumbersChanged += 1
      }
      // Calendar year swapped ("In 2023..." -> "In 2024...") is a
      // changed fact; a dropped year is detail loss, not a change.
      const yearsOf = (x) => new Set(String(x).match(/\b(?:19|20)\d{2}\b/g) || [])
      const origYears = yearsOf(b.original); const outYears = yearsOf(text(b))
      if (origYears.size && outYears.size
          && [...origYears].some((y) => !outYears.has(y))) {
        originalNumbersChecked += origYears.size
        originalNumbersChanged += [...origYears].filter((y) => !outYears.has(y)).length
      }
    }
    let roleFactChanges = null
    if (source?.rolesDetailed && roles) {
      roleFactChanges = 0
      for (const sr of source.rolesDetailed) {
        const hit = roles.some((r) =>
          String(r.company || '').toLowerCase() === String(sr.company || '').toLowerCase()
          && String(r.dates || '').replace(/\s/g, '') === String(sr.dates || '').replace(/\s/g, ''))
        if (!hit) roleFactChanges += 1
      }
    }
    factsUnchanged = {
      exercised: true, originalNumbersChecked, originalNumbersChanged,
      roleFactChanges, pass: originalNumbersChanged === 0 && (roleFactChanges ?? 0) === 0,
    }
  }

  // 25. Additions traceable to prep, and vice versa.
  let traceable = { exercised: false }
  if (tagsAvailable && prepEntries) {
    const added = list.flatMap((b) => [
      ...(b.addedMetrics || []).map((m) => ({ bulletId: b.bulletId, metric: String(m) })),
      ...(b.suggestedFindings || []).map((f) => ({
        bulletId: b.bulletId, metric: String(f.finding || f),
      })),
    ])
    const prepMetrics = prepEntries.map((p) => ({
      bulletId: p.bulletId, metric: String(p.metric || (p.metrics || [])[0] || ''),
    })).filter((p) => p.metric)
    // Short metrics ("40%") have no >2-char tokens, so overlap()
    // read 0 and a perfectly traced 40% counted added-without-prep
    // AND prep-without-added. Exact/number-key equality first.
    const normMetric = (x) => String(x).toLowerCase().replace(/\s+/g, ' ').trim()
    const metricKeys = (x) => new Set(extractNumberTokens(String(x)).map((k) => k.key))
    const match = (a, b) => a.bulletId === b.bulletId
      && (normMetric(a.metric) === normMetric(b.metric)
        || [...metricKeys(a.metric)].some((k) => metricKeys(b.metric).has(k))
        || overlap(a.metric, b.metric) >= 0.5 || overlap(b.metric, a.metric) >= 0.5)
    const addedWithoutPrep = added.filter((a) => !prepMetrics.some((p) => match(a, p))).length
    const prepWithoutAdded = prepMetrics.filter((p) => !added.some((a) => match(a, p))).length
    // Undeclared invented numbers: a number in the shipped bullet
    // that is in neither the original, the declared addedMetrics/
    // baseline/keywords, nor the prep entry is an undisclosed
    // claim — traceability previously only compared declarations
    // against prep, so declaring nothing audited clean.
    let undeclaredNumbers = 0
    const undeclaredDetail = []
    for (const b of list) {
      if (!b?.original) continue
      const declaredText = [
        ...(b.addedMetrics || []), b.suggestedBaseline || '',
        ...(b.addedKeywords || []), ...(b.wovenMissingSkills || []),
        ...prepMetrics.filter((p) => p.bulletId === b.bulletId).map((p) => p.metric),
      ].join(' ')
      const allowed = new Set([
        ...extractNumberTokens(String(b.original)).map((x) => x.key),
        ...extractNumberTokens(declaredText).map((x) => x.key),
      ])
      const seen = new Set()
      for (const tok of extractNumberTokens(text(b))) {
        if (allowed.has(tok.key) || seen.has(tok.key)) continue
        seen.add(tok.key); undeclaredNumbers += 1
        undeclaredDetail.push({ bulletId: b.bulletId || null, number: tok.raw, key: tok.key })
      }
    }
    traceable = {
      exercised: true, addedCount: added.length, prepCount: prepMetrics.length,
      addedWithoutPrep, prepWithoutAdded, undeclaredNumbers, undeclaredDetail,
      pass: addedWithoutPrep === 0 && prepWithoutAdded === 0 && undeclaredNumbers === 0,
    }
  }

  // 27. Metric rules on added metrics.
  let metricRules = { exercised: false }
  if (tagsAvailable) {
    const perRole = {}
    const shapesCount = {}
    const shapesPerRole = {}
    let oldRoleAdded = 0; let aboveOwnFigure = 0; let comparableChecked = 0
    const ownByShape = {}
    for (const b of list) {
      for (const n of numbersIn(b?.original || '')) {
        const shape = metricShape(b.original)
        const v = metricValue(n)
        if (v !== null) ownByShape[shape] = Math.max(ownByShape[shape] || 0, v)
      }
    }
    for (const b of list) {
      const roleKey = `${b?.company || ''}|${b?.dates || ''}`
      const { end } = parseDateRange(b?.dates)
      for (const m of b?.addedMetrics || []) {
        perRole[roleKey] = (perRole[roleKey] || 0) + 1
        const shape = metricShape(m)
        shapesCount[shape] = (shapesCount[shape] || 0) + 1
        const rk = `${roleKey}|${shape}`
        shapesPerRole[rk] = (shapesPerRole[rk] || 0) + 1
        if (end && (REF_DATE - end) / (365.25 * 864e5) > 7) oldRoleAdded += 1
        const v = metricValue(m)
        if (v !== null && ownByShape[shape]) {
          comparableChecked += 1
          if (v > ownByShape[shape]) aboveOwnFigure += 1
        }
      }
    }
    const breaches = []
    if (addedTexts.length > 6) breaches.push(`added ${addedTexts.length} > 6/resume`)
    for (const [r, n] of Object.entries(perRole)) if (n > 4) breaches.push(`role ${r} added ${n} > 4`)
    if (oldRoleAdded) breaches.push(`${oldRoleAdded} added in role ended >7y ago`)
    for (const [s, n] of Object.entries(shapesCount)) if (n > 2) breaches.push(`shape ${s} x${n} > 2/resume`)
    for (const [rk, n] of Object.entries(shapesPerRole)) if (n > 1) breaches.push(`shape-in-role ${rk} x${n} > 1`)
    if (aboveOwnFigure) breaches.push(`${aboveOwnFigure} added above candidate's own comparable figure`)
    metricRules = {
      exercised: true, addedTotal: addedTexts.length, perRole, shapesCount,
      oldRoleAdded, aboveOwnFigure, comparableChecked, breaches,
      pass: breaches.length === 0,
    }
  }

  // 28. Numbers agree: part > whole, percent >100, summary-vs-bullet
  // same-unit conflict (heuristic, labelled).
  let numbersAgreeConflicts = 0
  const agreeDetail = []
  for (const t of texts) {
    for (const m of stripCodedNames(t).matchAll(/(\d[\d,]*)\s+of\s+(\d[\d,]*)/gi)) {
      if (+m[1].replace(/,/g, '') > +m[2].replace(/,/g, '')) {
        numbersAgreeConflicts += 1; agreeDetail.push('part>whole')
      }
    }
    for (const m of stripCodedNames(t).matchAll(/(\d+(?:\.\d+)?)\s*%/g)) {
      if (parseFloat(m[1]) > 100) { numbersAgreeConflicts += 1; agreeDetail.push('percent>100') }
    }
  }
  const unitValues = (t) => {
    const out = {}
    for (const m of stripCodedNames(t).matchAll(/(\d[\d,.]*)\s+([a-z]{4,})/gi))
      (out[m[2].toLowerCase()] ||= new Set()).add(m[1].replace(/,/g, ''))
    return out
  }
  const summaryUnits = unitValues(summaryForNumbers)
  const bulletUnits = unitValues(bulletCorpus)
  for (const [unit, vals] of Object.entries(summaryUnits)) {
    if (bulletUnits[unit] && ![...vals].some((v) => bulletUnits[unit].has(v))) {
      numbersAgreeConflicts += 1; agreeDetail.push(`summary-vs-bullet ${unit}`)
    }
  }

  // 29. Experience years from role dates, overlaps merged.
  let experienceYears = { exercised: false }
  const roleList = roles || [...new Map(list.filter((b) => b?.dates && b?.section !== 'projects')
    .map((b) => [`${b.company}|${b.dates}`, { company: b.company, dates: b.dates }])).values()]
  if (roleList.length) {
    const spans = roleList.map((r) => parseDateRange(r.dates))
      .filter((s) => s.start && s.end && s.end >= s.start)
      .sort((a, b) => a.start - b.start)
    let mergedMs = 0; let cur = null
    for (const s of spans) {
      if (!cur) cur = { ...s }
      else if (s.start <= cur.end) cur.end = new Date(Math.max(cur.end, s.end))
      else { mergedMs += cur.end - cur.start; cur = { ...s } }
    }
    if (cur) mergedMs += cur.end - cur.start
    const computed = Math.round((mergedMs / (365.25 * 864e5)) * 100) / 100
    const claim = summaryText.match(/(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)\b/i)
    const claimed = claim ? parseFloat(claim[1]) : null
    experienceYears = {
      exercised: true, computedYears: computed, claimedYears: claimed,
      status: claimed === null ? 'no-claim'
        : claimed <= Math.ceil(computed) ? 'pass'
        : claimed - computed > 1 ? 'fail' : 'warn',
    }
  }

  // 30. Tool timeline vs role end date.
  let toolTimelineFlags = 0
  const toolTimelineDetail = []
  for (const b of list) {
    const { end } = parseDateRange(b?.dates)
    if (!end) continue
    const endYear = end.getUTCFullYear()
    for (const tool of toolHits(text(b))) {
      const rel = TOOL_RELEASE[tool]
      if (rel && endYear < rel) {
        toolTimelineFlags += 1
        toolTimelineDetail.push(`${tool} (released ${rel}) in role ended ${endYear}`)
      }
    }
  }
  const toolTimelineExercised = list.some((b) => b?.dates)

  // 31. Parse round-trip on exported text.
  let parseRoundTrip = { exercised: false }
  if (exportedText) {
    const exp = String(exportedText)
    const expLower = exp.toLowerCase()
    const headings = ['summary', 'experience', 'skills', 'education']
      .filter((h) => expLower.includes(h))
    const titlesFound = (roles || []).filter((r) =>
      r.title && expLower.includes(String(r.title).toLowerCase())).length
    const datesFound = (roles || []).filter((r) => {
      const yr = String(r.dates || '').match(/\d{4}/)
      return yr && exp.includes(yr[0])
    }).length
    const contactInExport = /[\w.+-]+@[\w-]+\.[\w.]+/.test(exp)
      || /\+?\d[\d\s()-]{8,}\d/.test(exp)
    parseRoundTrip = {
      exercised: true, headingsFound: headings.length,
      titlesFound, titlesTotal: (roles || []).length,
      datesFound, contactPresent: contactInExport,
      pass: headings.length >= 3 && contactInExport
        && titlesFound === (roles || []).length,
    }
  }

  // 32. Leftovers — one placeholder definition (placeholderGuard):
  // numeric-slot X shapes ("X+ users", "in X weeks", "__%", "N%",
  // "[insert %]") count; Gen X / Model X / 3X names do not.
  const leftovers = texts.reduce((n, t) => n + placeholderHits(t).length, 0)
    + placeholderHits(summaryText).length

  // 33. Keyword stuffing: >4 tools in one bullet.
  const stuffingFlags = texts.filter((t) => toolHits(t).length > 4).length

  // 34. Acronym pairs.
  const acronymFlags = Object.entries(ACRONYMS)
    .filter(([acr, exp]) => new RegExp(`\\b${acr}\\b`).test(outputCorpus)
      && !outputLower.includes(exp))
    .map(([acr]) => acr)

  // 35. Bullet length >35 words; fail if >10% flagged.
  const bulletWordCounts = texts.map((t) => t.split(/\s+/).filter(Boolean).length)
  const longBullets = bulletWordCounts.filter((n) => n > 35).length
  const maxBulletWords = Math.max(0, ...bulletWordCounts)
  const longBulletPct = texts.length ? Math.round((longBullets / texts.length) * 1000) / 10 : null

  // 36. Spelling/casing (limited known-casing dictionary, labelled).
  const casingFlags = BAD_CASING.filter((w) =>
    new RegExp(`(?<![A-Za-z])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`).test(outputCorpus))

  // 37. Whether today's date went into the prompt or not (26 Dec 2026). It is
  // exercised only when prompt messages are given, otherwise a label.
  const todayCheck = Array.isArray(promptMessages) && promptMessages.length
    ? { exercised: true,
        pass: promptMessages.some((m) => String(m?.content || '').includes("Today's date is")),
        today: todayIST().iso }
    : { exercised: false, label: 'prompt messages not given — not exercised' }
  // 38. Whether gap/years were counted by code or guessed by the LLM. dateFacts
  // should have computedBy=code, or this same code counts from the roles and checks the summary claim;
  // summary claim above computed = fail.
  const facts38 = dateFacts?.exercised ? dateFacts
    : (roleList.length ? computeDateFacts(roleList) : null)
  const dateFactsCheck = facts38?.exercised
    ? { exercised: true, computedBy: 'code',
        totalYears: facts38.totalYears, claimableYears: facts38.claimableYears,
        gaps: facts38.gaps, largestGapMonths: facts38.largestGapMonths,
        currentTenureMonths: facts38.currentRole?.tenureMonths ?? null,
        claimedYears: experienceYears.claimedYears ?? null,
        pass: experienceYears.claimedYears == null
          || experienceYears.claimedYears <= facts38.claimableYears }
    : { exercised: false, label: 'no roles/dateFacts — not exercised' }

  // ---- gatefix checks 39-50 (26 Dec 2026 Claude fresh-chat reviews) --
  // Why v2 missed these: tense scan knew only listed verbs (employ /
  // refine / build / connect / decompose slipped), unsure scan was
  // digit-only, and no check looked at summary tail, repeated terms,
  // skills-line duplicates, or the FINAL exported PDF at all.
  const PRESENT_VERBS = new Set(('employ refine build connect decompose translate develop create design '
    + 'implement manage support lead automate prepare perform analyze analyse write use gather document '
    + 'maintain follow review coordinate streamline standardize examine investigate replace compare deliver '
    + 'secure optimize optimise partner remediate query consolidate run script combine segment explore move '
    + 'add trace validate reconcile map capture define reduce improve cut save launch complete handle '
    + 'collaborate investigate present report track monitor build test publish draft surface').split(' '))
  PRESENT_VERBS.delete('cut') // same form past/present, never flag
  const PAST_VERBS = new Set(('employed refined built connected decomposed translated developed created designed '
    + 'implemented managed supported led automated prepared performed analyzed analysed wrote used gathered '
    + 'documented maintained followed reviewed coordinated streamlined standardized examined investigated '
    + 'replaced compared delivered secured optimized partnered remediated queried consolidated ran scripted '
    + 'combined segmented explored moved added traced validated reconciled mapped captured defined reduced '
    + 'improved saved launched completed handled collaborated presented reported tracked monitored tested '
    + 'published drafted surfaced identified examined standardized consolidated').split(' '))
  const midTenseFlags = []
  list.forEach((b, i) => {
    if (b?.section === 'projects') return
    // Infinitive chains are not finite verbs: "to extract, clean,
    // reconcile, and prepare" / "scripts to extract and validate".
    const scan = texts[i].replace(/\([^)]*\)/g, ' ')
      .replace(/\bPower Automate\b/gi, 'PowerAutomate')
      .replace(/\bto\s+(?:[a-z]+(?:\s*,\s*(?:and\s+)?[a-z]+|\s+and\s+[a-z]+)*)/gi, ' to ')
    const words = scan.split(/[^A-Za-z0-9'-]+/).filter(Boolean)
    const low = words.map((w) => w.toLowerCase())
    const NOUN_CTX = ['weekly', 'monthly', 'daily', 'annual', 'operational', 'senior',
      'executive', 'hospital', 'business', 'clinical', 'quality', 'performance',
      'reporting', 'management', 'prepared', 'test', 'audit', 'data', 'power', 'stakeholder', 'helping', 'reducing', 'additional', 'further']
    const presentHits = low.filter((w, j) => PRESENT_VERBS.has(w) && w !== 'test'
      && !['to', 'helped', 'help', 'let', 'lets', 'made', 'make', 'can', 'will', 'would', 'should', 'may', 'might', 'must', 'teams', 'team', 'users']
        .includes(low[j - 1] || '')
      && !((NOUN_CTX.includes(low[j - 1] || '') || /ed$/.test(low[j - 1] || '') || /^\d/.test(low[j - 1] || '') || ['manual','excel','weekly','monthly','daily','partner','business','clinical','operations','in'].includes(low[j - 1] || ''))
        && ['review', 'report', 'track', 'monitor', 'design', 'support', 'test', 'prepare', 'reduce', 'partner', 'lead'].includes(w))
      && !(low[j - 1] === 'and' && low.slice(Math.max(0, j - 9), j).includes('to'))
      && !(w === 'run' && ['times', 'time'].includes(low[j + 1] || ''))
      && !/ing$/.test(low[j - 1] || '')) // gerund + noun: shortening query response
    const pastHits = low.filter((w) => PAST_VERBS.has(w))
    if (!b?.isCurrentRole && presentHits.length)
      midTenseFlags.push({ bullet: i, role: b?.company || '', verbs: [...new Set(presentHits)] })
    if (b?.isCurrentRole && presentHits.length && pastHits.length
      && /;/.test(texts[i]))
      midTenseFlags.push({ bullet: i, role: b?.company || '', verbs: [...new Set(pastHits)], mixedCurrent: true })
    // Neighbour grammar remainder ("Improved accuracy and reducing
    // errors", current "Builds ... and delivered ..."): the same
    // dictionary check the repair loop runs, so a remainder the
    // repair could not fix fails the final audit instead of
    // shipping clean (28 Dec bullet/metric audit lane).
    if (!midTenseFlags.some((f) => f.bullet === i)) {
      const neigh = neighbourGrammarIssues(texts[i],
        { current: Boolean(b?.isCurrentRole) })
      if (neigh.length) midTenseFlags.push({ bullet: i,
        role: b?.company || '', verbs: [...new Set(neigh.map((x) => x.word))],
        neighbourGrammar: true })
    }
  })
  const midBulletTense = { exercised: expTexts.length > 0, flags: midTenseFlags.length,
    detail: midTenseFlags, status: midTenseFlags.length ? 'fail' : 'pass' }

  // 40. Repeated term/phrase inside one bullet. Calibrated 26 Dec
  // evening from live dicttest: a NATURAL single repeat is warn, not
  // block — UI/HR acronyms twice each (Alekya), one bigram twice
  // ("demographic variables" Sanjana, "time delivery" Haswanth) are
  // normal resume writing. FAIL only true stutter/near-copy shapes:
  // adjacent duplicate word, repeated trigram, one bigram 3+ times,
  // 2+ distinct repeated bigrams, or 3+ distinct repeated acronyms
  // (KPI/PMPM/HEDIS measure-term pile-up Claude flagged).
  const STOP = new Set('the and for with across into from that this their each per using used use data work team teams business'.split(' '))
  const repeatedTermFlags = []
  const repeatedTermWarns = []
  texts.forEach((t, i) => {
    const toks = t.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean)
    const countGrams = (n) => { const m = {}
      for (let j = 0; j + n <= toks.length; j += 1) {
        const g = toks.slice(j, j + n)
        if (g.some((w) => STOP.has(w))) continue
        const k = g.join(' '); m[k] = (m[k] || 0) + 1 }
      return Object.entries(m).filter(([, c]) => c > 1) }
    const stutter = toks.filter((w, j) => j > 0 && w === toks[j - 1] && w.length >= 3
      && !STOP.has(w))
    const bigrams = countGrams(2).filter(([k]) => k.split(' ').every((w) => w.length >= 4))
    const trigrams = countGrams(3).filter(([k]) => k.split(' ').every((w) => w.length >= 3))
    const acr = {}
    for (const m of t.matchAll(/\b[A-Z]{2,}s?\b/g)) acr[m[0]] = (acr[m[0]] || 0) + 1
    const repeatedAcronyms = Object.entries(acr).filter(([, n]) => n > 1)
    const failTerms = [
      ...stutter.map((w) => `${w} ${w} (stutter)`),
      ...trigrams.map(([k]) => k),
      ...bigrams.filter(([, n]) => n >= 3).map(([k]) => k),
      ...(bigrams.length >= 2 ? bigrams.map(([k]) => k) : []),
      ...(repeatedAcronyms.length >= 3 ? repeatedAcronyms.map(([k]) => k) : []),
    ]
    const warnTerms = [
      ...(bigrams.length === 1 && bigrams[0][1] === 2 ? [bigrams[0][0]] : []),
      ...(repeatedAcronyms.length >= 1 && repeatedAcronyms.length < 3
        ? repeatedAcronyms.map(([k]) => k) : []),
    ].filter((x) => !failTerms.includes(x))
    if (failTerms.length) repeatedTermFlags.push({ bullet: i, repeated: [...new Set(failTerms)] })
    else if (warnTerms.length) repeatedTermWarns.push({ bullet: i, repeated: [...new Set(warnTerms)] })
  })
  const repeatedTermInBullet = { exercised: texts.length > 0,
    flags: repeatedTermFlags.length, warnFlags: repeatedTermWarns.length,
    detail: repeatedTermFlags, warnDetail: repeatedTermWarns,
    status: repeatedTermFlags.length ? 'fail'
      : repeatedTermWarns.length ? 'warn' : 'pass' }

  // 41-43. Summary tail defects.
  const sentences = summaryText ? summaryText.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean) : []
  const straySentences = sentences.filter((s) => s.replace(/[^A-Za-z ]/g, '').trim().split(/\s+/).filter(Boolean).length <= 3)
  const summaryStray = { exercised: !!summaryText, flags: straySentences.length,
    detail: straySentences, status: straySentences.length ? 'fail' : 'pass' }
  const firstBullet = expTexts[0] || ''
  const summaryRepeatHits = sentences.filter((s) =>
    s.split(/\s+/).length >= 6 && firstBullet && overlap(s, firstBullet) >= 0.75)
  const summaryRepeatFirstBullet = { exercised: !!summaryText && !!firstBullet,
    flags: summaryRepeatHits.length, detail: summaryRepeatHits,
    status: summaryRepeatHits.length ? 'fail' : 'pass' }
  const dumpHit = /\b(?:current scope includes|scope includes|areas of expertise include|skills include)\b/i.test(summaryText)
  const summaryKeywordDump = { exercised: !!summaryText, flags: dumpHit ? 1 : 0,
    status: dumpHit ? 'fail' : 'pass' }

  // 44. Skills-section duplicate terms / orphan category lines.
  let skillsDuplicates = { exercised: false, label: 'skillsLines not given — not exercised' }
  if (Array.isArray(skillsLines) && skillsLines.length) {
    const normTerm = (s) => String(s).toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9+#. ]/g, ' ').replace(/\s+/g, ' ').trim()
    const seen = new Map(); const dupTerms = []
    for (const line of skillsLines) {
      for (const term of line.names || []) {
        const k = normTerm(term)
        if (!k) continue
        if (seen.has(k)) dupTerms.push(term)
        else seen.set(k, line.category)
        // term also inside a parenthetical of an earlier term (Power Query)
        for (const [prev] of seen) { /* exact-norm only; paren case below */ }
      }
    }
    const allText = skillsLines.map((l) => (l.names || []).join(', ')).join(', ')
    const parenDup = []
    for (const line of skillsLines) for (const term of line.names || []) {
      const k = normTerm(term)
      if (k && new RegExp(`\\([^)]*,\\s*${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b[^)]*\\)`, 'i').test(allText)
        && !String(term).includes('(')) parenDup.push(term)
    }
    const orphanLines = skillsLines.filter((l) =>
      (l.names || []).length <= 1
      || (/^(skills|tools & technologies)$/i.test(String(l.category || '').trim())
        && skillsLines.length > 2))
      .map((l) => `${l.category}: ${(l.names || []).join(', ')}`)
    const flags = dupTerms.length + parenDup.length + orphanLines.length
    skillsDuplicates = { exercised: true, duplicateTerms: dupTerms,
      parenDuplicates: [...new Set(parenDup)], orphanLines, flags,
      uniqueTerms: seen.size, status: flags ? 'fail' : 'pass' }
  }

  // 46. Education-job overlap = WARN with dates, never an intern label.
  const eduOverlap = []
  for (const e of education || []) {
    const es = parseDateRange(e.dates)
    if (!es.start || !es.end) continue
    for (const r of roleList) {
      const rs = parseDateRange(r.dates)
      if (!rs.start || !rs.end) continue
      const overlapMs = Math.min(es.end, rs.end) - Math.max(es.start, rs.start)
      const months = Math.round(overlapMs / (30.44 * 864e5))
      if (months > 3) eduOverlap.push({ education: `${e.degree || ''} ${e.dates || ''}`.trim(),
        role: `${r.company || ''} ${r.dates || ''}`.trim(), overlapMonths: months })
    }
  }
  const educationJobOverlap = { exercised: Array.isArray(education) && education.some((e) => e.dates),
    flags: eduOverlap.length, detail: eduOverlap,
    status: eduOverlap.length ? 'warn' : 'pass' }

  // 47. Percent accuracy without a named measure = WARN (prep verify).
  const MEASURE_RE = /\b(MAPE|WAPE|RMSE|MAE|precision|recall|F1|match rate|validation rate|against actuals?|forecast error)\b/i
  const percentMeasureFlags = texts.filter((t) =>
    /\baccuracy\b[^.]{0,40}\d+(?:\.\d+)?\s*%|\d+(?:\.\d+)?\s*%[^.]{0,40}\baccuracy\b/i.test(t)
    && !MEASURE_RE.test(t)).length
  const percentMeasureNamed = { exercised: percentTotal > 0 || percentExempt > 0,
    flags: percentMeasureFlags, status: percentMeasureFlags ? 'warn' : 'pass' }

  // 48. Vague machine tails (code pattern list; critic confirms).
  const VAGUE_TAILS = [/\bso rework dropped\b/i, /\bmuch quicker\b/i,
    /\brequests? to the team have dropped\b/i, /\bspeeding up\b[^.]*\banalysis\b/i,
    /\bkeeping the numbers consistent\b/i, /\bto keep [^.]* down\b/i,
    /\bimproves? decision speed\b/i, /\benhance operational efficiency\b/i]
  const vagueTailFlags = []
  texts.forEach((t, i) => { for (const re of VAGUE_TAILS) if (re.test(t)) vagueTailFlags.push({ bullet: i, pattern: String(re) }) })
  const vagueTails = { exercised: texts.length > 0, flags: vagueTailFlags.length,
    detail: vagueTailFlags, status: vagueTailFlags.length ? 'warn' : 'pass' }

  // 49. Headline skill thin / wall-only = prep-verify WARN, wall stays.
  let headlineThin = { exercised: false, label: 'headline not given — not exercised' }
  if (headline) {
    const terms = String(headline).split('|').map((s) => s.trim()).filter(Boolean).slice(1)
    const detail = terms.map((term) => {
      const parts = term.split(/\s*&\s*/).map((s) => s.trim()).filter(Boolean)
      const mentions = Math.max(...parts.map((p) =>
        texts.filter((t) => t.toLowerCase().includes(p.toLowerCase())).length))
      return { term, bulletMentions: mentions,
        status: mentions === 0 ? 'wall-only-warn' : mentions === 1 ? 'thin-warn' : 'pass' }
    })
    headlineThin = { exercised: true, detail,
      flags: detail.filter((d) => d.status !== 'pass').length,
      status: detail.some((d) => d.status !== 'pass') ? 'warn' : 'pass' }
  }

  // 50. Known-wrong technical phrases (manual critic item, code assist).
  const TECH_WRONG = [/\bFAISS embeddings\b/i, /\bSQL database language\b/i]
  const techPhraseFlags = texts.filter((t) => TECH_WRONG.some((re) => re.test(t))).length
  const technicalPhrase = { exercised: texts.length > 0, flags: techPhraseFlags,
    label: 'manual/critic item; code catches only known-wrong patterns',
    status: techPhraseFlags ? 'fail' : 'pass' }

  // ---- gatefix2 checks 51-63 (26 Dec 2026 round-2 Claude reviews) --
  const stem = (w) => w.toLowerCase().replace(/(ing|ed|es|s)$/, '')
  const contentToks = (t) => [...new Set(String(t).toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ').split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w)
      && !['using','with','across','through','into','from','that','this','their','each','per','for','and','the','was','were','are','has','have','had','will','can','all','any','new','key'].includes(w))
    .map(stem))]
  const expList = expIdx.map((i) => list[i])
  // 51. Near-copy bullets across roles + theme repeat (warn/manual).
  const nearCopyFlags = []
  for (let i = 0; i < expList.length; i += 1) for (let j = i + 1; j < expList.length; j += 1) {
    const a = expList[i]; const b = expList[j]
    if (!a?.company || !b?.company || a.company === b.company) continue
    const A = new Set(contentToks(text(a))); const B = new Set(contentToks(text(b)))
    const shared = [...A].filter((w) => B.has(w))
    const coeff = shared.length / Math.max(1, Math.min(A.size, B.size))
    const bigramsOf = (t) => { const w = contentToks(t); const o = new Set()
      for (let k = 0; k + 1 < w.length; k += 1) o.add(`${w[k]} ${w[k + 1]}`); return o }
    const sharedBigrams = [...bigramsOf(text(a))].filter((x) => bigramsOf(text(b)).has(x))
    if (coeff >= 0.34 && sharedBigrams.length >= 2)
      nearCopyFlags.push({ roles: [a.company, b.company], coeff: Math.round(coeff * 100) / 100,
        shared: shared.slice(0, 8), sharedBigrams: sharedBigrams.slice(0, 4),
        severity: coeff >= 0.55 && sharedBigrams.length >= 3 ? 'fail' : 'warn' })
  }
  const THEMES = ['extract', 'reconcil', 'root cause', 'documentation', 'duplicate', 'dashboard']
  const themeRepeat = THEMES.map((th) => ({ theme: th,
    roles: [...new Set(expList.filter((b) => text(b).toLowerCase().includes(th)).map((b) => b.company).filter(Boolean))] }))
    .filter((x) => x.roles.length >= 3)
  // Exact duplicate shipped bullets (same role included — the
  // cross-role near-copy scan above never saw them, and the final
  // exported-text audit shipped "Built SQL reports..." twice).
  {
    const seenText = new Map()
    texts.forEach((tx, i) => {
      const k = tx.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
      if (!k) return
      if (seenText.has(k)) nearCopyFlags.push({
        roles: [list[seenText.get(k)]?.company || '', list[i]?.company || ''],
        coeff: 1, exactDuplicate: true, bullet: i,
        shared: [tx.slice(0, 80)], severity: 'fail' })
      else seenText.set(k, i)
    })
  }
  const nearCopyBullets = { exercised: list.length > 1, flags: nearCopyFlags.length,
    detail: nearCopyFlags, themeRepeat, themeStatus: themeRepeat.length ? 'warn-manual' : 'pass',
    status: nearCopyFlags.some((f) => f.severity === 'fail') ? 'fail'
      : nearCopyFlags.length ? 'warn' : 'pass' }

  // 52. Suggested metric placement: POC/proposed-only work cannot carry
  // a production-size metric. Tag level + PDF heuristic (same role,
  // same tech named POC/proposed in one bullet, numbered outcome in another).
  const POC_RE = /\b(proof[- ]of[- ]concepts?|proposed|proposal|pilot|prototype)\b/i
  const placementFlags = []
  list.forEach((b, i) => {
    if ((b?.addedMetrics || []).length && POC_RE.test(texts[i]))
      placementFlags.push({ bullet: i, role: b?.company || '', reason: 'added metric on POC/proposed bullet' })
  })
  const TECH_PLACE = ['react', 'angular', 'vue', 'java', 'spring boot', 'node.js', 'python', 'power bi', 'tableau', 'snowflake', 'cms']
  for (const roleKey of [...new Set(expList.map((b) => b.company).filter(Boolean))]) {
    const roleBullets = expList.filter((b) => b.company === roleKey)
    const pocTechs = TECH_PLACE.filter((tech) => roleBullets.some((b) =>
      POC_RE.test(text(b)) && text(b).toLowerCase().includes(tech)))
    for (const b of roleBullets) {
      if (POC_RE.test(text(b)) || !hasNumber(text(b))) continue
      const tech = pocTechs.find((t) => text(b).toLowerCase().includes(t))
      if (tech && /\b(cutting|reducing|improving|increasing|across enterprise|production|live)\b/i.test(text(b)))
        placementFlags.push({ role: roleKey, tech,
          reason: `numbered ${tech} outcome in role where ${tech} is POC/proposed only`,
          bullet: text(b).slice(0, 90) })
    }
  }
  const suggestedPlacement = { exercised: expList.length > 0, flags: placementFlags.length,
    detail: placementFlags, status: placementFlags.length ? 'fail' : 'pass' }

  // 53. Summary sentence repeat + summary claim without bullet backing.
  const sentRepeatFlags = []
  for (let i = 0; i < sentences.length; i += 1) for (let j = i + 1; j < sentences.length; j += 1) {
    const A = new Set(contentToks(sentences[i])); const B = new Set(contentToks(sentences[j]))
    const shared = [...A].filter((w) => B.has(w))
    const coeff = shared.length / Math.max(1, Math.min(A.size, B.size))
    if (coeff >= 0.32 && shared.length >= 4)
      sentRepeatFlags.push({ sentences: [i, j], coeff: Math.round(coeff * 100) / 100, shared: shared.slice(0, 8) })
  }
  // Trailing hyphen is compound punctuation, not part of the
  // acronym ("AI-powered" -> AI, else backing lookup for "AI-"
  // can never match a bullet that says AI).
  const summaryAcronyms = [...new Set((summaryText.match(/\b[A-Z][A-Z0-9-]{1,6}\b/g) || [])
    .map((x) => x.replace(/-+$/, ''))
    .filter((x) => x.length >= 2
      && !['I','MS','BS','M.S','UIC','BA','MBA','PHD'].includes(x)))]
  // Backing = shipped bullets OR candidate's original bullets OR
  // role title/company (28 Dec check-53 rule in codeEnforcement):
  // rewrite detail-loss is not a false claim; original summary and
  // skills wall alone never back an acronym.
  const unbackedSummaryTerms = summaryAcronyms.filter((acr) =>
    !new RegExp(`\\b${acr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?\\b`).test(`${bulletCorpus} ${originalTexts.join(' ')} ${(roles||[]).map((r)=>`${r.title||''} ${r.company||''}`).join(' ')}`))
  const summarySentenceRepeat = { exercised: sentences.length > 1,
    flags: sentRepeatFlags.length + unbackedSummaryTerms.length,
    detail: [...sentRepeatFlags, ...unbackedSummaryTerms.map((t) => ({ unbackedSummaryTerm: t }))],
    unbackedSummaryTerms,
    summaryLinesApprox: Math.ceil(summaryText.length / 105),
    status: (sentRepeatFlags.length || unbackedSummaryTerms.length) ? 'fail' : 'pass' }

  // 54. Hyphen-loss joined word + hyphen-space line-break join.
  const HYPHEN_COMPOUNDS = ['jquerydependent','costcontainment','statelevel','datadriven',
    'crossfunctional','decisionmaking','problemsolving']
  const hyphenFlags = []
  for (const t of [...texts, summaryText]) {
    for (const w of t.match(/\b[A-Za-z]{8,}\b/g) || [])
      if (HYPHEN_COMPOUNDS.includes(w.toLowerCase())) hyphenFlags.push(w)
    for (const m of t.matchAll(/\b([A-Za-z]{3,})-\s+([a-z]{3,})\b/g))
      hyphenFlags.push(`${m[1]}- ${m[2]}`)
  }
  const hyphenLoss = { exercised: texts.length > 0, flags: hyphenFlags.length,
    detail: [...new Set(hyphenFlags)], status: hyphenFlags.length ? 'fail' : 'pass' }

  // 55. Circular bullet wording: same stem as work object and again
  // after covering/including + number ("jobs ... covering 18 recurring jobs").
  const circularFlags = []
  texts.forEach((t, i) => {
    const m = t.match(/\b([a-z]{3,}s)\b[^.]*\b(?:covering|including|across)\s+\d+\s+(?:[a-z]+\s+)?([a-z]{3,}s)\b/i)
    if (m && stem(m[1]) === stem(m[2])) circularFlags.push({ bullet: i, word: m[1] })
  })
  const circularWording = { exercised: texts.length > 0, flags: circularFlags.length,
    detail: circularFlags, status: circularFlags.length ? 'fail' : 'pass' }

  // 56. Whole-resume templating word frequency (before skills section).
  const TEMPLATE_WORDS = ['across', 'leveraging', 'utilizing', 'utilising', 'robust', 'seamless']
  const templateCounts = {}
  const preSkillsText = `${summaryText} ${bulletCorpus}`.toLowerCase()
  for (const w of TEMPLATE_WORDS)
    templateCounts[w] = (preSkillsText.match(new RegExp(`\\b${w}\\b`, 'g')) || []).length
  const templateFlags = Object.entries(templateCounts).filter(([, n]) => n > 6)
    .map(([word, count]) => ({ word, count, cap: 6 }))
  const templateFrequency = { exercised: texts.length > 0, counts: templateCounts,
    flags: templateFlags.length, detail: templateFlags,
    status: templateFlags.length ? 'fail' : 'pass' }

  // 57. Per-role density floor + weakest-first allocation.
  const roleGroups = {}
  for (const b of expList) {
    const k = `${b?.company || 'unknown'}|${b?.dates || ''}`
    ;(roleGroups[k] ||= { company: b?.company || 'unknown', dates: b?.dates || '',
      isCurrentRole: !!b?.isCurrentRole, bullets: [] }).bullets.push(text(b))
  }
  const perRoleDensity = Object.values(roleGroups).map((r) => {
    const d = densityOf(r.bullets)
    const { end } = parseDateRange(r.dates)
    const endedYearsAgo = end && !r.isCurrentRole
      ? Math.round(((REF_DATE - end) / (365.25 * 864e5)) * 10) / 10 : 0
    const status = r.bullets.length < 5 || d.pct === null ? 'pass'
      : d.pct < 20 && endedYearsAgo <= 3 ? 'fail'
      : d.pct < 35 ? 'warn' : 'pass'
    return { company: r.company, dates: r.dates, isCurrentRole: r.isCurrentRole,
      withNumber: d.withNumber, total: d.total, pct: d.pct, endedYearsAgo, status }
  })
  const roleFloorFlags = perRoleDensity.filter((r) => r.status === 'fail')
  const allocationOrder = [...perRoleDensity].sort((a, b) => (a.pct ?? 100) - (b.pct ?? 100))
    .map((r) => `${r.company} ${r.withNumber}/${r.total} ${r.pct}%`)
  const perRoleFloor = { exercised: perRoleDensity.length > 0, perRoleDensity,
    allocationRule: 'weakest-density role first, current-role target second, cap 6 total / 4 per role',
    allocationOrder, detail: perRoleDensity, flags: roleFloorFlags.length,
    warnRoles: perRoleDensity.filter((r) => r.status === 'warn').map((r) => r.company),
    status: roleFloorFlags.length ? 'fail' : perRoleDensity.some((r) => r.status === 'warn') ? 'warn' : 'pass' }

  // 58. Bullet skill not in skills wall (reverse wall / ATS miss).
  const BULLET_SKILLS = ['PySpark','ARIMA','Matplotlib','Seaborn','A/B Testing','Microsoft Copilot',
    'LangGraph','LangChain','ChromaDB','Highcharts','FastAPI','Airflow','dbt','Snowflake','Tableau',
    'Power BI','Salesforce','ServiceNow','Jenkins','Docker','Kubernetes','GraphQL','Hibernate','JUnit']
  const wallText = (wallSkills || []).join(' | ').toLowerCase()
  const bulletSkillNotInWall = BULLET_SKILLS.filter((skill) => {
    const inBullet = skill === 'A/B Testing'
      ? /\bA\/B tests?\b/i.test(bulletCorpus)
      : bulletCorpus.toLowerCase().includes(skill.toLowerCase())
    const inWall = skill === 'A/B Testing'
      ? /a\/b/.test(wallText) : wallText.includes(skill.toLowerCase())
    return inBullet && !inWall
  })
  const reverseWall = { exercised: (wallSkills || []).length > 0,
    flags: bulletSkillNotInWall.length, detail: bulletSkillNotInWall,
    status: bulletSkillNotInWall.length ? 'fail' : 'pass' }

  // 59. Stray miscategorised skill in wrong category line.
  const CATEGORY_HOME = { agile: /tools|practices|methodolog|process|delivery/i,
    dax: /bi|reporting|data|analytics/i, scrum: /tools|practices|methodolog|process|delivery/i,
    jira: /tools|practices|methodolog|process|delivery|governance/i }
  const straySkillFlags = []
  for (const line of skillsLines || []) for (const name of line.names || []) {
    const home = CATEGORY_HOME[String(name).trim().toLowerCase()]
    if (home && !home.test(line.category || '')
      && /\bAI\b|machine learning|generative/i.test(line.category || ''))
      straySkillFlags.push({ term: name, category: line.category })
  }
  const strayCategorySkill = { exercised: Array.isArray(skillsLines) && skillsLines.length > 0,
    flags: straySkillFlags.length, detail: straySkillFlags,
    status: straySkillFlags.length ? 'fail' : 'pass' }

  // 60. Vague result ending (listed phrases; purpose ending instead).
  const VAGUE_ENDINGS = [/\bfreeing (?:up )?(?:analyst )?time\b/i, /\bshorten run times\b/i,
    /\bmanual effort (?:each|per|every)\b/i, /\bimproving executive reporting\b/i,
    /\blowering manual compliance effort\b/i, /\bcutting manual effort\b(?![^.]*\d)/i,
    /\breducing manual effort\b(?![^.]*\d)/i, /\bsurfacing [^.]* earlier\b/i,
    /\bshortening each [^.]* cycle\b/i, /\breducing turnaround time on\b(?![^.]*\d)/i]
  const vagueEndingFlags = []
  texts.forEach((t, i) => { for (const re of VAGUE_ENDINGS)
    if (re.test(t)) vagueEndingFlags.push({ bullet: i, pattern: String(re), text: t.slice(0, 90) }) })
  const vagueResultEnding = { exercised: texts.length > 0, flags: vagueEndingFlags.length,
    detail: vagueEndingFlags, status: vagueEndingFlags.length ? 'fail' : 'pass' }

  // 62. Weak accuracy framing (~95% accuracy, no measure).
  const weakAccuracyFlags = texts.filter((t) =>
    /(?:approximately|about|~|around)\s*\d+(?:\.\d+)?\s*%\s*accuracy|accuracy[^.]{0,30}(?:approximately|about|~)\s*\d/i.test(t)
    && !MEASURE_RE.test(t))
  const weakAccuracy = { exercised: texts.length > 0, flags: weakAccuracyFlags.length,
    detail: weakAccuracyFlags.map((t) => t.slice(0, 90)),
    status: weakAccuracyFlags.length ? 'warn' : 'pass',
    label: 'drop the number, keep the bullet, or name the measure; do not harden the original' }

  // 63. Percent scope wording: measured thing named (time/record count).
  const percentWordingFlags = []
  texts.forEach((t, i) => {
    if (!/\d+(?:\.\d+)?\s*%/.test(t)) return
    if (/\b(efficiency|productivity)\b/i.test(t)
      && !/\b(time|hours?|days?|records?|reports?|refresh|review|cycle|turnaround)\b/i.test(t))
      percentWordingFlags.push({ bullet: i, reason: 'efficiency % without a measured thing', text: t.slice(0, 90) })
    if (/\bcleanup\b/i.test(t) && !/\b(records? per|rows? per|per extract|per month|record count)\b/i.test(t))
      percentWordingFlags.push({ bullet: i, reason: 'cleanup % without record count scope', text: t.slice(0, 90) })
  })
  const percentScopeWording = { exercised: percentTotal > 0 || percentExempt > 0,
    flags: percentWordingFlags.length, detail: percentWordingFlags,
    status: percentWordingFlags.length ? 'warn' : 'pass',
    label: 'baseline/time-period in prep; name the measured thing in the bullet' }

  // ---- round3 checks 64-67 (26 Dec 2026, old-layout Claude reviews) --
  // 64. Summary-experience alignment: if there is a domain claim with an employer in the summary,
  // that domain should be in that same employer's bullets
  // (Sahil: Optum + Medicaid/Medicare, neither in the bullets).
  // Along with that, the summary should open in its first sentence with a result/scale number
  // (a years claim does not count as a result), and if a differentiator project/tool
  // (like AI/RAG LangGraph) is in the summary, it should be bullet-backed.
  const DOMAIN_TERMS = ['Medicaid', 'Medicare', 'DRG', 'HCPCS', 'Epic', 'HEDIS',
    'Star Ratings', 'Risk Adjustment', 'prior authorization']
  const GENERIC_CO = new Set(['health', 'care', 'corporation', 'india', 'group',
    'technologies', 'technology', 'incorporated', 'laboratories', 'services',
    'service', 'grand', 'rapids', 'hospitals', 'hospital', 'america', 'the', 'of'])
  const companyKeys = (company) => {
    const keys = []
    for (const part of String(company || '').split(/[/()]/)) {
      const words = part.trim().split(/\s+/).filter(Boolean)
      const acronym = words.filter((w) => /^[A-Z]{2,6}$/.test(w))
      keys.push(...acronym)
      const distinct = words.filter((w) => w.length >= 4 && !GENERIC_CO.has(w.toLowerCase()))
      if (distinct.length) keys.push(distinct.join(' '))
      if (distinct[0]) keys.push(distinct[0])
    }
    return [...new Set(keys)].filter((k) => k.length >= 3)
  }
  const alignFlags = []
  for (const sentence of sentences) {
    const domains = DOMAIN_TERMS.filter((d) =>
      new RegExp(`\\b${d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(sentence))
    if (!domains.length) continue
    for (const role of roleList) {
      const keys = companyKeys(role.company)
      // Lookarounds, not \b: company keys can end non-word (Yahoo!, Acme Inc.).
      const mentioned = keys.some((k) =>
        new RegExp(`(?<![A-Za-z0-9+#_])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9+#_])`, 'i').test(sentence))
      if (!mentioned) continue
      const roleBullets = expList.filter((b) => b?.company === role.company).map(text).join(' ')
      for (const d of domains) {
        if (!new RegExp(`\\b${d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(roleBullets))
          alignFlags.push({ employer: role.company, domain: d,
            reason: 'summary employer+domain claim, domain not in that employer\'s bullets' })
      }
    }
  }
  const firstSentence = sentences[0] || ''
  const leadHasResult = /\$?\d[\d,.]*\s*(?:%|\+|[KMB]\b)/.test(
    firstSentence.replace(/\b\d+\+?\s*(?:years?|yrs?)\b/gi, 'YEARS'))
    || /\b\d[\d,.]*\+?\s+(?:pages|users|SKUs|KPIs|reports|records|claims|employees|dashboards|systems|stores|classes|students|patients|clients|members|experiments|tests|models|queries)\b/i.test(firstSentence)
  if (summaryText && !leadHasResult)
    alignFlags.push({ reason: 'summary first sentence does not open with a result/scale number' })
  const summaryAlignment = { exercised: !!summaryText && roleList.length > 0,
    flags: alignFlags.length, detail: alignFlags, leadHasResult,
    label: 'code: employer+domain alignment + lead result; summary claim bullet-backed manual confirm',
    status: alignFlags.length ? 'fail' : 'pass' }

  // 65. Obvious duplicate skill expansion (Excel + Advanced Excel).
  // Only the modifier duplicate is removed; not genuinely separate dialects
  // like Oracle SQL / SQL. This is not a wall trim — unique skills lost 0.
  const wallNorm = (wallSkills || []).map((s) => String(s).trim()).filter(Boolean)
  const dupExpansionFlags = []
  for (const s of wallNorm) {
    const m = s.match(/^(Advanced|Microsoft|MS)\s+(.+)$/i)
    if (m && wallNorm.some((x) => x.toLowerCase() === m[2].trim().toLowerCase()))
      dupExpansionFlags.push({ duplicate: m[2].trim(), kept: s })
  }
  const seenWall = new Set()
  for (const s of wallNorm) {
    const k = s.toLowerCase()
    if (seenWall.has(k)) dupExpansionFlags.push({ duplicate: s, kept: s, exact: true })
    seenWall.add(k)
  }
  const duplicateSkillExpansion = { exercised: wallNorm.length > 0,
    flags: dupExpansionFlags.length, detail: dupExpansionFlags,
    status: dupExpansionFlags.length ? 'fail' : 'pass',
    label: 'only obvious duplicates removed; no wall trim/USP cut' }

  // 66. Summary years present + not above claimable years.
  const claimable66 = dateFactsCheck.exercised ? dateFactsCheck.claimableYears : null
  const claimed66 = experienceYears.claimedYears ?? null
  const yearsFlags = []
  // Fresher (claimable <1y): having no years claim is itself right —
  // avoid invented years; the lack of a claim is not a defect.
  if (summaryText && claimed66 === null && (claimable66 === null || claimable66 >= 1))
    yearsFlags.push({ reason: 'no years-of-experience claim in the summary' })
  if (claimed66 !== null && claimable66 !== null && claimed66 > claimable66)
    yearsFlags.push({ claimedYears: claimed66, claimableYears: claimable66,
      reason: 'summary years above claimable' })
  const summaryYears = { exercised: !!summaryText && claimable66 !== null,
    flags: yearsFlags.length, detail: yearsFlags,
    claimedYears: claimed66, claimableYears: claimable66,
    status: yearsFlags.length ? 'fail' : 'pass' }

  // 67. Certification completeness WARN (issuer/year missing).
  // Never invent — if missing, prep verify; ask the candidate.
  const certList = (certifications || []).map((c) =>
    typeof c === 'string' ? c : (c?.name || '')).map((s) => s.trim()).filter(Boolean)
  const ISSUER_RE = /\b(Google|Microsoft|Amazon|AWS|Snowflake|Tableau|Salesforce|Oracle|Coursera|Udemy|LinkedIn Learning|Meta|IBM|dbt|Databricks|Scrum\.org|PMI)\b/i
  const certFlags = certList.map((name) => ({
    name, issuerPresent: ISSUER_RE.test(name),
    yearPresent: /\b(19|20)\d{2}\b/.test(name),
  })).filter((c) => !c.issuerPresent || !c.yearPresent)
  const certificationCompleteness = { exercised: certList.length > 0,
    flags: certFlags.length, detail: certFlags, total: certList.length,
    status: certFlags.length ? 'warn' : 'pass',
    label: 'issuer/year missing = warn/prep verify; do not invent' }


  // 68-74. Adversarial robustness checks (26 Dec 2026 evening):
  // checklist was tuned on 4 resumes; these cover defect classes
  // those 4 did not show. Code-countable; title inflation is warn
  // (candidate fact, prep verify — system never rewrites a title).
  const dateSanityFlags = []
  for (const role of roleList) {
    const { start, end } = parseDateRange(role.dates || '')
    if (!role.dates || !start) dateSanityFlags.push({ company: role.company, reason: 'missing/unparseable dates' })
    else {
      if (start > REF_DATE) dateSanityFlags.push({ company: role.company, reason: 'future start date', dates: role.dates })
      if (end && end > REF_DATE && !/present|current/i.test(role.dates))
        dateSanityFlags.push({ company: role.company, reason: 'future end date', dates: role.dates })
      if (end && end < start) dateSanityFlags.push({ company: role.company, reason: 'end before start', dates: role.dates })
    }
  }
  const dateSanity = { exercised: roleList.length > 0, flags: dateSanityFlags.length,
    detail: dateSanityFlags, status: dateSanityFlags.length ? 'fail' : 'pass' }
  const dupRoleSeen = new Map(); const dupRoleFlags = []
  for (const role of roleList) {
    const k = `${(role.title || '').toLowerCase()}|${(role.company || '').toLowerCase()}|${(role.dates || '').toLowerCase()}`
    if (dupRoleSeen.has(k)) dupRoleFlags.push({ role: k })
    dupRoleSeen.set(k, 1)
  }
  const duplicateRoles = { exercised: roleList.length > 0, flags: dupRoleFlags.length,
    detail: dupRoleFlags, status: dupRoleFlags.length ? 'fail' : 'pass' }
  const SENIOR_TITLE = /\b(senior|lead|principal|staff|manager|director|head|vp|chief)\b/i
  const titleFlags = []
  for (const role of roleList) {
    if (!SENIOR_TITLE.test(role.title || '')) continue
    const { start, end } = parseDateRange(role.dates || '')
    const roleYears = start && end ? (end - start) / (365.25 * 24 * 3600 * 1000) : null
    const roleBullets = expList.filter((b) => b?.company === role.company)
    const numberedShare = roleBullets.length
      ? roleBullets.filter((b) => hasNumber(text(b))).length / roleBullets.length : 0
    if ((roleYears !== null && roleYears < 1) || (roleBullets.length >= 4 && numberedShare === 0))
      titleFlags.push({ title: role.title, company: role.company,
        roleYears: roleYears === null ? null : +roleYears.toFixed(2),
        reason: 'senior title, thin/short evidence — prep verify; the system never changes a title' })
  }
  const titleInflation = { exercised: roleList.length > 0, flags: titleFlags.length,
    detail: titleFlags, status: titleFlags.length ? 'warn' : 'pass' }
  const HINGLISH = /\b(mera|meri|mein|hai|hain|tha|thi|karke|kiya|kiye|kaam|wala|wali|bhi|aur|nahi|bahut|accha|theek|samajh|chahiye|hota|hoti|gaya|gayi|rakha|banaya|diya|liya)\b/gi
  const hinglishHits = texts.flatMap((t) => [...t.matchAll(HINGLISH)].map((m) => m[0].toLowerCase()))
  const nonEnglish = { exercised: texts.length > 0, flags: hinglishHits.length >= 3 ? 1 : 0,
    detail: [...new Set(hinglishHits)].slice(0, 12),
    status: hinglishHits.length >= 3 ? 'fail' : 'pass',
    label: 'the candidate resume goes in English; the writer must translate Hinglish input, not copy it' }
  const emptyWall = { exercised: true, flags: wallNorm.length === 0 ? 1 : 0,
    detail: wallNorm.length === 0 ? ['skills wall empty — ATS search marega'] : [],
    status: wallNorm.length === 0 ? 'fail' : 'pass' }
  const overlapFlags = []
  const spans68 = roleList.map((r) => ({ ...r, ...parseDateRange(r.dates || '') }))
    .filter((r) => r.start && r.end)
  for (let i = 0; i < spans68.length; i++) for (let j = i + 1; j < spans68.length; j++) {
    const a = spans68[i], b = spans68[j]
    const overlapMs = Math.min(a.end, b.end) - Math.max(a.start, b.start)
    if (overlapMs > 62 * 24 * 3600 * 1000)
      overlapFlags.push({ a: a.company, b: b.company,
        overlapMonths: Math.round(overlapMs / (30.44 * 24 * 3600 * 1000)) })
  }
  const roleOverlap = { exercised: spans68.length > 1, flags: overlapFlags.length,
    detail: overlapFlags, status: overlapFlags.length ? 'warn' : 'pass',
    label: 'overlap warn/prep explanation; the system does not change dates, no intern label is added' }
  const gapFlags = []
  const sortedSpans = [...spans68].sort((a, b) => a.start - b.start)
  for (let i = 1; i < sortedSpans.length; i++) {
    const gapMs = sortedSpans[i].start - sortedSpans[i - 1].end
    if (gapMs > 18 * 30.44 * 24 * 3600 * 1000)
      gapFlags.push({ after: sortedSpans[i - 1].company, before: sortedSpans[i].company,
        gapMonths: Math.round(gapMs / (30.44 * 24 * 3600 * 1000)) })
  }
  const longGap = { exercised: sortedSpans.length > 1, flags: gapFlags.length,
    detail: gapFlags, status: gapFlags.length ? 'warn' : 'pass',
    label: 'keep a long-gap warn/prep explanation ready; do not hide/invent the gap' }
  // 75. Domain-years claim (Sahil lesson): summary "N years in X"
  // must not exceed tenure in roles showing X. Total != domain.
  const domainClaim = summaryText.match(/(\d+)\s+years?\s+in\s+([^.,;]+)/i)
  let domainYearsCheck = { exercised: false, flags: 0, detail: [], status: 'pass',
    label: 'not exercised without domainKeywords' }
  if (domainClaim && (domainKeywords || []).length) {
    const kws = domainKeywords.map((k) => String(k).toLowerCase())
    const spans = []
    for (const role of roleList) {
      const hay = `${role.title || ''} ${role.company || ''} ${expList.filter((b) => b?.company === role.company).map(text).join(' ')}`.toLowerCase()
      if (!kws.some((k) => hay.includes(k))) continue
      const { start, end } = parseDateRange(role.dates || '')
      if (start && end) spans.push([start.getTime(), end.getTime()])
    }
    spans.sort((a, b) => a[0] - b[0])
    let ms = 0, cur = null
    for (const sp of spans) {
      if (!cur) cur = [...sp]
      else if (sp[0] <= cur[1]) cur[1] = Math.max(cur[1], sp[1])
      else { ms += cur[1] - cur[0]; cur = [...sp] }
    }
    if (cur) ms += cur[1] - cur[0]
    const domainYears = ms / (365.25 * 24 * 3600 * 1000)
    const claimable = Math.floor(domainYears)
    const over = +domainClaim[1] > claimable
    domainYearsCheck = { exercised: true, flags: over ? 1 : 0,
      detail: over ? [{ claimed: +domainClaim[1], domain: domainClaim[2].trim(),
        domainYears: +domainYears.toFixed(2), claimableDomainYears: claimable }] : [],
      claimedYears: +domainClaim[1], domainYears: +domainYears.toFixed(2),
      claimableDomainYears: claimable, status: over ? 'fail' : 'pass' }
  }


  return {
    totalBullets: list.length, experienceBullets: expTexts.length,
    tagsAvailable,
    density, currentDensity,
    tenseClean, tenseTotal: list.length, tenseFlagged, tenseWarned,
    shapes, shapeSharePct, semicolonSharePct, openerMax, openerMaxSharePct,
    shapePass: semicolonSharePct !== null && semicolonSharePct <= 50 && openerMax <= 3,
    percentTotal, percentScoped, percentExempt,
    percentScopeExercised: percentTotal > 0,
    repeatedPercents, repeatedAddedPercents,
    plusForm, plusFormAdded, plusFormOriginalWarn,
    plusFormPass: tagsAvailable ? plusFormAdded <= 2 : plusForm <= 2,
    unsureForm, unsureAdded, unsureOriginalWarn,
    hedged, helpedCount,
    summarySentences, summaryWords, summaryChars: summaryText.length,
    summaryWordsStatus: !summaryText ? 'not-exercised'
      : summaryWords >= 50 && summaryWords <= 80 ? 'pass' : 'warn',
    summaryNumbersNotInBullets,
    joinedWords,
    wallTotal: (wallSkills || []).length, wallOnlyCount: wallOnly.length,
    wallOnlyStatus: 'prep-list-not-fail',
    // v2
    nothingLost, factsUnchanged, traceable,
    inventedEvents: { exercised: false, label: 'manual/critic LLM judge — not automated' },
    metricRules,
    numbersAgreeConflicts, agreeDetail,
    experienceYears,
    toolTimeline: { exercised: toolTimelineExercised, flags: toolTimelineFlags, detail: toolTimelineDetail },
    parseRoundTrip, leftovers, stuffingFlags, acronymFlags, emptyBullets,
    longBullets, longBulletPct, maxBulletWords, longBulletPass: longBulletPct !== null && longBulletPct <= 10,
    casingFlags,
    todayCheck, dateFactsCheck,
    // gatefix 39-50
    midBulletTense, repeatedTermInBullet, summaryStray,
    summaryRepeatFirstBullet, summaryKeywordDump, skillsDuplicates,
    educationJobOverlap, percentMeasureNamed, vagueTails, headlineThin,
    technicalPhrase, addedCount, addedCurrentCount,
    nearCopyBullets, suggestedPlacement, summarySentenceRepeat, hyphenLoss,
    circularWording, templateFrequency, perRoleFloor, reverseWall,
    strayCategorySkill, vagueResultEnding, weakAccuracy, percentScopeWording,
    summaryAlignment, duplicateSkillExpansion, summaryYears,
    certificationCompleteness,
    dateSanity, duplicateRoles, titleInflation, nonEnglish, emptyWall,
    roleOverlap, longGap, domainYearsCheck,
    // 76-77 live GPT-OSS defect classes (26 Dec evening):
    markdownLeak: (() => {
      // One markdown definition (utils/markdownGuard strip): the
      // old local regex saw **bold**/*italic*/code/links/headings
      // but shipped _italic_, __bold__, ~~strike~~ and <b>html</b>
      // clean (28 Dec bullet/metric audit lane). Per shipped text
      // (summary + bullets), so legit multiplication, C#, snake_case
      // and X-ray survive exactly as the strip lane preserves them.
      const hits = [summaryText, ...texts]
        .filter((x) => x && hasMarkdownLeak(x)).length
      return { exercised: true, flags: hits, status: hits ? 'fail' : 'pass',
        label: 'writer markdown leaked into the final text' }
    })(),
    addedMetricCap: {
      exercised: addedCount !== null && addedCount !== undefined,
      flags: (addedCount ?? 0) > 6 ? 1 : 0, addedCount,
      status: (addedCount ?? 0) > 6 ? 'fail' : 'pass',
      label: 'suggested metric cap 6 total code-enforced' },
    // 78. Certifications bold zero (Aditya 26 Dec 19:24 IST, Sahil
    // Do not bold Complete SQL type course names).
    certificationBold: (() => {
      const hits = certList.filter((c) => /\*\*/.test(c)).length
      return { exercised: certList.length > 0, flags: hits,
        status: hits ? 'fail' : 'pass',
        label: 'certifications section bold zero' }
    })(),
  }
}

// ---- Final-PDF gate (gatefix 26 Dec 2026) ---------------------------
// Before, the audit ran only on in-memory bullets; a hand-built PDF
// went out without a gate and Claude caught the faults the audit
// had called "clean". Now the same audit runs after parsing the FINAL exported PDF text;
// code FAIL = delivery block. WARN (original number,
// wall-only skill, overlap) goes into the report and does not block —
// the candidate's actual numbers are not hardened/deleted.
export function parseExportedResumeText(raw) {
  // Round77: array raw String() coercion se asal resume naam/headline fake tha.
  const lines = (typeof raw === 'string' ? raw : '').replace(/\f/g, '\n').split('\n')
    .map((l) => l.replace(/\s+$/g, ''))
  const HEADINGS = /^(PROFESSIONAL SUMMARY|WORK EXPERIENCE|EXPERIENCE|PROJECTS|TECHNICAL SKILLS|SKILLS|EDUCATION|CERTIFICATIONS?)$/i
  const DATE_RE = /^((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{4})\s*[-–—]\s*((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}|Present|Current)$/i
  let section = 'header'
  const header = []
  let summaryLines = []
  const roles = []
  let curRole = null
  let curBullet = null
  const projectBullets = []
  const skillsLines = []
  let curSkill = null
  const education = []
  const certifications = []
  let curEdu = null
  const pushBullet = () => { curBullet = null }
  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue
    if (HEADINGS.test(line)) {
      section = line.toUpperCase(); curRole = null; curSkill = null; curEdu = null; pushBullet()
      continue
    }
    if (section === 'header') { header.push(line); continue }
    if (section.includes('SUMMARY')) { summaryLines.push(line); continue }
    if (section.includes('EXPERIENCE')) {
      const dm = line.match(DATE_RE)
      if (dm && curRole && !curRole.dates) { curRole.dates = line; continue }
      if (line.startsWith('•')) {
        curBullet = { text: line.replace(/^•\s*/, ''), section: 'experience',
          company: curRole?.company || '', dates: curRole?.dates || '',
          isCurrentRole: /present|current/i.test(curRole?.dates || '') }
        if (curRole) curRole.bullets.push(curBullet)
        continue
      }
      if (curBullet && /^\s{2,}/.test(rawLine)) {
        curBullet.text += ` ${line}`; continue
      }
      // role heading "Title — Company"
      const parts = line.split(/\s+—\s+|\s+–\s+/)
      curRole = { title: parts[0] || line, company: parts.slice(1).join(' — ') || '',
        dates: '', bullets: [] }
      roles.push(curRole); pushBullet()
      continue
    }
    if (section === 'PROJECTS') {
      if (line.startsWith('•')) {
        curBullet = { text: line.replace(/^•\s*/, ''), section: 'projects', isCurrentRole: false }
        projectBullets.push(curBullet)
      } else if (curBullet && /^\s{2,}/.test(rawLine)) curBullet.text += ` ${line}`
      else pushBullet()
      continue
    }
    if (section.includes('SKILLS')) {
      const cm = line.match(/^([^:]{2,45}):\s*(.*)$/)
      if (cm && !/^\s{2,}/.test(rawLine)) {
        curSkill = { category: cm[1].trim(), names: cm[2] ? [cm[2]] : [] }
        skillsLines.push(curSkill)
      } else if (curSkill) curSkill.names.push(line)
      continue
    }
    if (section === 'EDUCATION') {
      if (DATE_RE.test(line) && curEdu) { curEdu.dates = line; continue }
      curEdu = { degree: line, dates: '' }; education.push(curEdu)
      continue
    }
    if (section.includes('CERTIFICATION')) {
      if (line.startsWith('•')) certifications.push(line.replace(/^•\s*/, ''))
      else if (certifications.length && /^\s{2,}/.test(rawLine))
        certifications[certifications.length - 1] += ` ${line}`
      else certifications.push(line)
      continue
    }
  }
  for (const s of skillsLines) {
    s.names = s.names.join(' ').split(/,\s*(?![^()]*\))/)
      .map((x) => x.trim()).filter(Boolean)
  }
  const bullets = [...roles.flatMap((r) => r.bullets.map((b) => ({
    ...b, dates: r.dates, isCurrentRole: /present|current/i.test(r.dates),
  }))), ...projectBullets]
  return {
    name: header[0] || '', headline: header[1] || '',
    summary: summaryLines.join(' '),
    roles: roles.map(({ title, company, dates }) => ({ title, company, dates })),
    bullets, skillsLines,
    wallSkills: skillsLines.flatMap((s) => s.names),
    education, certifications,
  }
}

export function gateChecklist(audit, opts = {}) {
  const addedCount = opts.addedCount ?? audit.addedCount ?? null
  const fails = []
  const warns = []
  const F = (check, detail) => fails.push({ check, detail })
  const W = (check, detail) => warns.push({ check, detail })
  if (audit.density.status === 'fail') {
    // If the dense density is from the candidate's actual numbers and the tool added
    // nothing at all, WARN — actual numbers are not deleted/hardened.
    // Low density is FAIL: the tool should have added size metrics within the cap.
    if (audit.density.pct > 55 && (addedCount === 0 || audit.addedCurrentCount === 0)) W('1 density high (original numbers)', `${audit.density.withNumber}/${audit.density.total} ${audit.density.pct}%`)
    else F('1 density', `${audit.density.withNumber}/${audit.density.total} ${audit.density.pct}%`)
  }
  if (audit.density.status === 'warning-cap-limited') W('1 density cap-limited', `${audit.density.pct}% (cap 6 added)`)
  if (audit.currentDensity.status === 'warning-cap-limited')
    W('2 current density cap-limited tradeoff', `${audit.currentDensity.withNumber}/${audit.currentDensity.total} ${audit.currentDensity.pct}% (cap full, weakest role first)`)
  if (audit.currentDensity.status === 'fail') {
    if (audit.currentDensity.pct > 65 && (addedCount === 0 || audit.addedCurrentCount === 0)) W('2 current density high (original numbers)', `${audit.currentDensity.withNumber}/${audit.currentDensity.total} ${audit.currentDensity.pct}%`)
    else F('2 current density', `${audit.currentDensity.withNumber}/${audit.currentDensity.total} ${audit.currentDensity.pct}%`)
  }
  if (audit.tenseFlagged.length) F('3 tense', `${audit.tenseFlagged.length} bullet flag`)
  if (!audit.shapePass) F('4 shape', `semicolon ${audit.semicolonSharePct}% openerMax ${audit.openerMax}`)
  if (audit.percentScopeExercised && audit.percentScoped < audit.percentTotal)
    W('5 percent scope', `${audit.percentScoped}/${audit.percentTotal} scoped (baseline in prep)`)
  if (audit.repeatedAddedPercents.length) F('6 repeated added percent', JSON.stringify(audit.repeatedAddedPercents))
  else if (audit.repeatedPercents.length) W('6 repeated percent (original)', JSON.stringify(audit.repeatedPercents))
  if (audit.plusFormAdded !== null && audit.plusFormAdded > 2) F('7 plus-form added', String(audit.plusFormAdded))
  else if (audit.plusForm > 2) W('7 plus-form (original, do not harden)', String(audit.plusForm))
  if (audit.unsureAdded !== null && audit.unsureAdded > 0) F('8 unsure added', String(audit.unsureAdded))
  else if (audit.unsureForm > 0) W('8 unsure form (original)', String(audit.unsureForm))
  if (audit.summaryWords && audit.summaryWords < 30)
    F('10 summary words floor', `${audit.summaryWords} words (target 50-80, hard fail under 30)`)
  else if (audit.summaryWordsStatus === 'warn') W('10 summary words', String(audit.summaryWords))
  if (audit.summaryNumbersNotInBullets.length) W('11 summary number mismatch', audit.summaryNumbersNotInBullets.join(','))
  if (audit.joinedWords.length) F('12 joined words', audit.joinedWords.join(','))
  if (audit.leftovers > 0) F('32 leftovers/X', String(audit.leftovers))
  if ((audit.longBulletPct !== null && audit.longBulletPct > 10) || (audit.maxBulletWords || 0) > 50
      || (audit.emptyBullets || 0) > 0)
    F('35 long/empty bullets', `${audit.longBullets} long (${audit.longBulletPct}%) maxWords ${audit.maxBulletWords || 0} empty ${audit.emptyBullets || 0}`)
  if (audit.casingFlags.length) W('36 casing', audit.casingFlags.join(','))
  if (audit.acronymFlags.length) W('34 acronym unpaired', audit.acronymFlags.join(','))
  if (audit.wallOnlyCount) W('13 wall-only (prep verify)', `${audit.wallOnlyCount}/${audit.wallTotal}`)
  if (audit.nothingLost.exercised && !audit.nothingLost.pass) F('23 nothing lost', `matched ${audit.nothingLost.matchedBullets}/${audit.nothingLost.sourceBullets}`)
  if (audit.factsUnchanged.exercised && !audit.factsUnchanged.pass) F('24 facts unchanged', `${audit.factsUnchanged.originalNumbersChanged} number changed`)
  if (audit.traceable.exercised && !audit.traceable.pass) F('25 additions traceable', `addedWithoutPrep ${audit.traceable.addedWithoutPrep}`)
  if (audit.metricRules.exercised && !audit.metricRules.pass) F('27 metric rules', audit.metricRules.breaches.join('; '))
  if (audit.experienceYears.status === 'fail') F('29 experience years claim', `claimed ${audit.experienceYears.claimedYears} computed ${audit.experienceYears.computedYears}`)
  const gateChecks = [
    ['39 mid-bullet tense', audit.midBulletTense],
    ['40 repeated term in bullet', audit.repeatedTermInBullet],
    ['41 summary stray sentence', audit.summaryStray],
    ['42 summary repeats first bullet', audit.summaryRepeatFirstBullet],
    ['43 summary keyword dump', audit.summaryKeywordDump],
    ['44 skills duplicates/orphan lines', audit.skillsDuplicates],
    ['46 education-job overlap', audit.educationJobOverlap],
    ['47 percent measure named', audit.percentMeasureNamed],
    ['48 vague machine tails', audit.vagueTails],
    ['49 headline skill thin/wall-only', audit.headlineThin],
    ['50 technical phrase', audit.technicalPhrase],
    ['51 near-copy bullets across roles', audit.nearCopyBullets],
    ['52 suggested metric placement (POC)', audit.suggestedPlacement],
    ['53 summary sentence repeat/unbacked', audit.summarySentenceRepeat],
    ['54 hyphen-loss joined word', audit.hyphenLoss],
    ['55 circular bullet wording', audit.circularWording],
    ['56 template word frequency', audit.templateFrequency],
    ['57 per-role density floor', audit.perRoleFloor],
    ['58 bullet skill not in wall', audit.reverseWall],
    ['59 stray miscategorised skill', audit.strayCategorySkill],
    ['60 vague result ending', audit.vagueResultEnding],
    ['62 weak accuracy framing', audit.weakAccuracy],
    ['63 percent scope wording', audit.percentScopeWording],
    ['64 summary-experience alignment', audit.summaryAlignment],
    ['65 duplicate skill expansion', audit.duplicateSkillExpansion],
    ['66 summary years claimable', audit.summaryYears],
    ['67 certification completeness', audit.certificationCompleteness],
    ['68 date sanity (future/missing/reversed)', audit.dateSanity],
    ['69 duplicate roles', audit.duplicateRoles],
    ['70 title inflation vs evidence', audit.titleInflation],
    ['71 non-English/Hinglish bullets', audit.nonEnglish],
    ['72 empty skills wall', audit.emptyWall],
    ['73 overlapping roles', audit.roleOverlap],
    ['74 long gap', audit.longGap],
    ['75 domain-years claim', audit.domainYearsCheck],
    ['76 markdown asterisk leak', audit.markdownLeak],
    ['77 suggested metric cap', audit.addedMetricCap],
    ['78 certifications bold zero', audit.certificationBold],
  ]
  for (const [name, c] of gateChecks) {
    if (!c || !c.exercised) { W(name, 'not exercised'); continue }
    const detail = c.detail || c.duplicateTerms || c.orphanLines || []
    const extra = c.orphanLines?.length ? ` orphan:${c.orphanLines.join(' | ')}` : ''
    const paren = c.parenDuplicates?.length ? ` parenDup:${c.parenDuplicates.join(',')}` : ''
    if (c.status === 'fail') F(name, `${c.flags} flag ${JSON.stringify(detail).slice(0, 220)}${extra}${paren}`)
    else if (c.status === 'warn') W(name, `${c.flags} flag ${JSON.stringify(detail).slice(0, 220)}${extra}${paren}`)
  }
  return { pass: fails.length === 0, fails, warns }
}

export function auditExportedPdfText(exportedText, opts = {}) {
  const parsed = parseExportedResumeText(exportedText)
  const audit = auditChecklist(parsed.bullets, {
    summary: parsed.summary, wallSkills: parsed.wallSkills,
    roles: parsed.roles, headline: parsed.headline,
    skillsLines: parsed.skillsLines, education: parsed.education,
    certifications: parsed.certifications,
    exportedText, ...opts,
  })
  return { parsed, audit, gate: gateChecklist(audit, opts) }
}

export default { auditChecklist, stripCodedNames, parseDateRange,
  parseExportedResumeText, gateChecklist, auditExportedPdfText }
