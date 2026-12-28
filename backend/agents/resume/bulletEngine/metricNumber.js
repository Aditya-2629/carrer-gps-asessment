/**
 * ONE bullet-density source (28 Dec 2026, verify11: canonical said
 * 7/28 = 25% while quality lanes said 43% and the action plan said
 * 14 unquantified — three predicates, three denominators, originals
 * vs shipped text, 42.9 vs 43 rounding).
 *
 * Every density consumer counts the SAME thing:
 *   numerator   = shipped bullets carrying a metric number
 *   denominator = all shipped bullets (experience + projects)
 *   pct         = Math.round(100 * quantified / total)
 * Shipped text = the resolved rewrite alias (emptyRewriteGuard),
 * falling back to the original only when no rewrite ships.
 * Original-resume density is a different, labelled number
 * (computeOriginalBulletDensity) and must never be shown as the
 * shipped density.
 */
import { resolveShippedRewriteText } from '../../../utils/emptyRewriteGuard.js'

const clean = (s) => (typeof s === 'string' ? s : '').replace(/[\u00a0\u2000-\u200b\u202f]/g, ' ')
  .replace(/[\u2010-\u2015]/g, '-').replace(/(\*\s*)+/g, '* ').replace(/\s+/g, ' ').trim()

// Tech-name versions / codes / years / durations are NOT quantified
// impact (Lane A audit, 28 Dec: Bootstrap 4.x / Angular 12 counted as
// quantified, so the suggested-metric budget shrank). Real metrics
// (%, counts, K/M, hours, money, team size) still count.
const TECH_VERSION_RE = /\b(?:bootstrap|angular(?:js)?|react(?:\s*native)?|vue(?:\.?js)?|node(?:\.?js)?|java(?:script)?|typescript|python|spring(?:\s*boot)?|html|css|oauth|wcag|webpack|jest|kubernetes|docker|postgresql|postgres|mysql|mongodb|redis|kafka|elasticsearch|next(?:\.?js)?|express|django|flask|laravel|rails|php|\.?net|go|rust|swift|kotlin|android|ios|sql\s*server|section|iso|soc|pci(?:\s*dss)?|edi|icd|cpt|hcpcs|hl7|fhir|hipaa)\s*(?:\.js)?\s*-?\s*v?\s*\(?\s*\d+(?:\.\d+)*(?:\.x)?(?:\s*\/\s*\d+(?:\.\d+)*(?:\.x)?)*\s*\)?/gi
export const CODE_RE = /\b(?:ICD-?\d+|CPT(?:\/HCPCS)?|HCPCS|HL7|FHIR(?:\s*R\d+)?|837|835|834|270|271|276|277|278|DRG|HEDIS|PMPM|PHI|HIPAA|WCAG\s*[\d.]+|Section\s*508|OAuth\s*[\d.]+|T-SQL|SQL\s*Server\s*\d+|Python\s*[\d.]+|Java\s*\d+)\b/gi

export function stripNonMetricNumbers(s) {
  return clean(s)
    // Bullet-id tokens leaked into finding text (proj_002_b02)
    // are identifiers, never quantified impact (Lane B, 28 Dec).
    .replace(/\b(?:exp|proj|edu|cert)_\d+_b\d+\b/gi, ' ')
    .replace(TECH_VERSION_RE, ' ')
    .replace(CODE_RE, ' ')
    // Attached codes: HTML5, CSS3, D3.js, ES6, S3, EC2 (not P95/P99,
    // which are latency metrics, and not digit-first counts like 5K).
    .replace(/\b(?![pP]9[59]\b)[A-Za-z]{1,4}\d+(?:\.\d+)?(?:\.js)?\b/g, ' ')
    .replace(/\bv\d+(?:\.\d+)*\b/gi, ' ')
    .replace(/\b\d+(?:\.\d+)?\.x\b/gi, ' ')
    .replace(/\b24\s*\/\s*7\b/g, ' ')
    .replace(/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+(?:19|20)\d{2}\b/gi, ' ')
    .replace(/\b(?:19|20)\d{2}[-/](?:0?[1-9]|1[0-2])\b/g, ' ')
    .replace(/\b(?:19|20)\d{2}\b/g, ' ')
    .replace(/\b\d+(?:\.\d+)?\+?\s*(?:years?|yrs?|months?)\b/gi, ' ')
}

// Spelled-out quantities are metrics too ("cutting turnaround by
// roughly half", "three Agile sprints") — checklistAudit counted
// them, the planner did not; that gap alone moved the numerator.
const WORD_FRACTION_RE = /\b(?:about|roughly|nearly|almost|approximately)\s+(?:half|a\s+half|two[-\s]thirds|a\s+third|a\s+quarter|double)\b|\broughly\s+halve[sd]?\b/i
const WORD_NUMBER_RE = /\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)\s+(?:[A-Za-z]+\s+)?(?:sprints?|teams?|reports?|dashboards?|systems?|services?|jobs?|releases?|groups?|categories|types?|sources?|stakeholders?|users?|apis?|endpoints?|pipelines?|members?|engineers?|developers?|people)\b/i

export function hasMetricNumber(s) {
  const t = clean(s)
  if (!t) return false
  return /\d/.test(stripNonMetricNumbers(t)) ||
    WORD_FRACTION_RE.test(t) || WORD_NUMBER_RE.test(t)
}

const originalTextOf = (b) => {
  if (typeof b === 'string') return clean(b)
  if (!b || typeof b !== 'object') return ''
  return clean(b.original) || clean(b.originalText) || clean(b.text)
}

/** The shipped text of one bullet entry (rewrite alias, else original). */
export function shippedBulletText(b) {
  if (typeof b === 'string') return clean(b)
  return resolveShippedRewriteText(b) || originalTextOf(b)
}

function densityOfTexts(texts, source) {
  const list = (Array.isArray(texts) ? texts : [])
    .map((t) => clean(t)).filter(Boolean)
  const quantified = list.filter(hasMetricNumber).length
  const total = list.length
  const quantifiedPct = total ? Math.round((100 * quantified) / total) : null
  return {
    source,
    total,
    totalBullets: total,
    quantified,
    quantifiedBullets: quantified,
    withNumber: quantified,
    unquantified: total - quantified,
    unquantifiedBullets: total - quantified,
    quantifiedPct,
    densityPct: quantifiedPct,
    pct: quantifiedPct,
    density: total ? Number((quantified / total).toFixed(3)) : 0,
  }
}

/** Density of the SHIPPED bullets — the one report-wide number. */
export function computeBulletDensity(bullets = []) {
  const list = Array.isArray(bullets) ? bullets : []
  return densityOfTexts(list.map(shippedBulletText), 'shipped_bullets')
}

/** Density of raw texts already known to be the shipped texts. */
export function computeDensityFromTexts(texts = []) {
  return densityOfTexts(texts, 'shipped_bullets')
}

/** Original-resume density — labelled, never the shipped number. */
export function computeOriginalBulletDensity(bullets = []) {
  const list = Array.isArray(bullets) ? bullets : []
  return densityOfTexts(list.map(originalTextOf), 'original_bullets')
}
