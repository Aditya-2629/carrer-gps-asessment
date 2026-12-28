import { spawn } from 'child_process'
import crypto from 'crypto'
import fs from 'fs/promises'
import os from 'os'
import path from 'path'
import { buildDynamicHeadlineBridge } from '../agents/resume/synthesis/fullResumeRewrite.js'
import { checkBulletTense } from '../agents/resume/validation/rewriteGuards.js'
import { formatSkillTitleCase as acronymSafeTitleCase, normalizeCategorizedSkills } from './skillCasing.js'
import { gateBulletsForDocx, classifyConfirmations, normalizeSkillKey, isMarkedInProgress, stripSkillPhrase } from './confirmationRecord.js'
import { stripSuggestedMetrics } from './docxGate.js'
import { polishResume } from './resumeClaudePolish.js'
import { resolveSectionOrderVariant } from '../agents/resume/synthesis/sectionOrder27Dec.js'
import { buildContactHeaderItems, contactHeaderFontSize, checkContactHeader } from '../agents/resume/synthesis/contactHeader27Dec.js'
import { finalBulletList } from '../utils/unlockedQualityFixes.js'

async function generateDocxViaPython(resumeData) {
  const tmpDir = os.tmpdir()
  const inPath = path.join(tmpDir, `resume_${crypto.randomUUID()}.json`)
  const outPath = path.join(tmpDir, `resume_${crypto.randomUUID()}.docx`)
  const cleanup = async () => {
    await fs.unlink(inPath).catch(() => {})
    await fs.unlink(outPath).catch(() => {})
  }

  await fs.writeFile(inPath, JSON.stringify(resumeData), 'utf-8')

  return new Promise((resolve, reject) => {
    // Round14: pehle (1) timeout nahi tha — python atak jaye to download
    // request hamesha latki, (2) stderr drain nahi hota tha — 64KB se
    // zyada log par pipe bhar ke deadlock, (3) error path par temp files
    // leak, (4) script path cwd par nirbhar tha (backend/ se boot ho to
    // galat path). Ab module-relative path + 20s kill + drain + cleanup.
    const scriptPath = path.resolve(path.dirname(decodeURIComponent(new URL(import.meta.url).pathname)), 'pythonDocxGenerator.py')
    const py = spawn('python3', [scriptPath, inPath, outPath])
    let settled = false
    const finish = async (fn, value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      await cleanup()
      fn(value)
    }
    const timer = setTimeout(() => {
      try { py.kill('SIGKILL') } catch {}
      void finish(reject, new Error('pythonDocxGenerator timed out after 20000ms'))
    }, 20000)
    if (timer.unref) timer.unref()
    py.stdout?.resume()
    py.stderr?.resume()
    py.on('close', async (code) => {
      if (settled) return
      try {
        if (code === 0) {
          const docxBuf = await fs.readFile(outPath)
          await finish(resolve, docxBuf)
        } else {
          await finish(reject, new Error(`pythonDocxGenerator exited with code ${code}`))
        }
      } catch (err) {
        await finish(reject, err)
      }
    })
    py.on('error', (err) => { void finish(reject, err) })
  })
}

import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  AlignmentType,
  BorderStyle,
  ExternalHyperlink,
} from 'docx'
import {
  sanitizeAndValidateResume,
  tokenizeSkillsSafe,
  determineSkillBucket,
  normalizeEducationItem,
  cleanTargetRoleTitle,
  decodeHtmlEntities,
  cleanPlaceholderGraceful,
  normalizeLinkKey,
  isGenericOrInventedLink,
} from './resumeValidator.js'
import {
  measurePageCountAsync,
  estimateHeightBudget,
} from './pageFit.js'

/**
 * Alekya Gold Standard Geometry:
 * US Letter: 12240 x 15840 dxa (8.5 x 11.0 in)
 * Margins: Top 460 dxa (0.32 in), Bottom 460 dxa (0.32 in), Left 620 dxa (0.43 in), Right 620 dxa (0.43 in)
 * Header lines use explicit " | " separators (tab runs extract joined in ATS parsing)
 */
const PAGE_CONFIG = {
  letter: { width: 12240, height: 15840 },
  marginNormal: { top: 864, bottom: 864, left: 864, right: 864 }, // Q4 Option B: 0.60in all sides (0.55-0.65in band)
  marginTight: { top: 792, bottom: 792, left: 792, right: 792 },   // Q4 Option B floor: 0.55in minimum, never cramped
}

/**
 * Splits text into sentences safely without prematurely breaking on common
 * academic, professional, or colloquial abbreviations (e.g., M.S., B.S., Ph.D., B.Tech, M.Tech, e.g., i.e., Dr., U.S.).
 */
export function splitIntoSentencesSafely(text) {
  if (!text || typeof text !== 'string') return []
  return text
    .split(/(?<=(?<!\b(?:M\.S|B\.S|Ph\.D|B\.Tech|M\.Tech|e\.g|i\.e|Dr|Mr|Ms|U\.S))[.?!])\s+/i)
    .map((s) => s.trim())
    .filter(Boolean)
}

/**
 * Strips street numbers and building identifiers, preserving City, State or City, Country for ATS safety.
 */
export function sanitizeLocation(loc) {
  if (!loc || typeof loc !== 'string') return ''
  let s = decodeHtmlEntities(loc).trim()
  s = s.replace(/^\s*\d+[\w\s.,#-]+?(?=[A-Z][a-zA-Z\s]+,\s*[A-Z]{2}\b)/, '')
  s = s.replace(/\b(?:apt|suite|ste|unit|bldg|floor|fl|rm)\s*#?\d+[\w-]*\s*,?/gi, '')
  s = s.replace(/\s{2,}/g, ' ').trim()
  return s
}

/**
 * Detects obsolete filler like "References available upon request" to protect 1-page resume discipline.
 */
export function isReferenceNoise(text) {
  if (!text || typeof text !== 'string') return false
  return /^\s*[-•*▪]?\s*references?\s+(?:are\s+)?available\s+(?:upon|on)\s+request[.!]?\s*$/i.test(text.trim())
}

/**
 * Eliminates stray bracketed placeholders ([ADD: ...]), collapses duplicated prepositions
 * (e.g. "by by", "with with"), removes dangling prepositions before punctuation, and normalizes whitespace.
 */
export function cleanGrammarArtifacts(text) {
  if (!text || typeof text !== 'string') return ''
  let cleaned = text
    .replace(/(\s+(?:by|to|of|across|for|with|at|in|from|and|on))?\s*\[(?:ADD|TODO|TBD|INSERT)[^\]]*\]/gi, '')
    .replace(/\[(?:ADD|TODO|TBD|INSERT)[^\]]*\]/gi, '')
    .replace(/\b(by|with|to|in|of|for|and|on|at|from|that|the|is)\s+\1\b/gi, '$1')
    .replace(/\s+\b(?:by|to|of|across|for|with|at|in|from|on)\s*([.,;!?])/gi, '$1')
    // No invented-metric grammar repair (old 100% compliance fabrication removed).
    .replace(/\s{2,}/g, ' ')
    .trim()

  return cleaned
}

/**
 * Group skills by category with JD demand order, eliminating the "General" catch-all
 */
export function groupByCategory(skills = [], targetRole = '') {
  if (!skills) return []

  // Richer-entry-wins dedupe, GLOBAL across categories (mirror of
  // pythonDocxGenerator.rich_dedupe_skill_entries): "SQL" beside
  // "SQL (CTEs, Window Functions)", "Excel" beside "Advanced Excel",
  // "Agile" beside "Agile/Scrum", "Power BI" in two categories — the
  // bare duplicate drops, the richer entry keeps its category/position.
  const skillNorm = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9+#]+/g, ' ').replace(/\s+/g, ' ').trim()
  const skillCore = (name) => {
    const words = skillNorm(String(name || '').replace(/\([^)]*\)/g, ' ')).split(' ').filter(Boolean)
    while (words.length && ['advanced', 'expert', 'intermediate', 'basic', 'proficient', 'strong', 'extensive'].includes(words[0])) words.shift()
    return words.join(' ')
  }
  const isBareDuplicateOf = (a, b) => {
    const na = skillNorm(a); const nb = skillNorm(b)
    if (!na || na === nb) return Boolean(na) && na === nb
    if (skillCore(a) && skillCore(a) === skillCore(b)) return String(a).length < String(b).length
    return new RegExp(`(?:^| )${na.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?: |$)`).test(nb)
  }
  const richDedupeEntries = (entries = []) => {
    const kept = [] // [cat, name]
    for (const [cat, list] of entries) {
      for (const name of [].concat(list || [])) {
        const clean = String(name || '').trim()
        if (!clean) continue
        if (kept.some(([, other]) => isBareDuplicateOf(clean, other))) continue
        for (let i = kept.length - 1; i >= 0; i -= 1) {
          if (isBareDuplicateOf(kept[i][1], clean)) kept.splice(i, 1)
        }
        kept.push([cat, clean])
      }
    }
    const grouped = []
    const byCat = new Map()
    for (const [cat, name] of kept) {
      if (!byCat.has(cat)) { byCat.set(cat, []); grouped.push([cat, byCat.get(cat)]) }
      byCat.get(cat).push(name)
    }
    return grouped
  }

  const finalizeSkillEntries = (entries = []) => {
    const cleaned = richDedupeEntries(entries)
      .map(([cat, list]) => {
        const seen = new Set()
        const deduped = []
        for (const item of [].concat(list || [])) {
          const s = String(item || '').trim().replace(/\bAs-Is\/to-Be\b/gi, 'As-Is/To-Be')
          const low = s.toLowerCase()
          if (!s || seen.has(low)) continue
          seen.add(low)
          deduped.push(s)
        }
        return [cat, deduped]
      })
      .filter(([, list]) => list.length > 0)

    if (cleaned.length <= 1) return cleaned
    const singletons = cleaned.filter(([, list]) => list.length === 1)
    const multis = cleaned.filter(([, list]) => list.length > 1)
    if (singletons.length === 0 || multis.length === 0) return cleaned

    const keptSingletons = []
    for (const [soloCat, list] of singletons) {
      const solo = list[0]
      const soloLow = solo.toLowerCase()
      const target = multis.find(([cat]) => /data|report|bi\b|visual|analytics/i.test(cat) && /visual|tableau|power bi|sql|report|analytics|etl|dax|excel/i.test(soloLow))
        || multis.find(([cat]) => /test|qa/i.test(cat) && /uat|qa|test|defect|regression/i.test(soloLow))
        || multis.find(([cat]) => /tool|governance|cloud|system/i.test(cat) && /jira|visio|servicenow|aws|azure|git|vba/i.test(soloLow))
      // Unmatched singleton keeps its original category — never dumped
      // into the first category (AI/LLM dump, live-bucket critic).
      if (!target) {
        keptSingletons.push([soloCat, list])
        continue
      }
      if (!target[1].some((s) => s.toLowerCase() === soloLow)) {
        target[1].push(solo)
      }
    }
    return [...multis, ...keptSingletons]
  }

  // Case A: Pre-grouped object
  if (!Array.isArray(skills) && typeof skills === 'object') {
    return finalizeSkillEntries(
      Object.entries(normalizeCategorizedSkills(skills))
        // Round81 (wall audit): General/Other categories were FILTERED
        // OUT here — every skill under them vanished from the DOCX
        // wall (USP cut at render). Dump label renamed to a named
        // group instead; count invariant, no skill dropped.
        .map(([k, v]) => [/^(general|other( skills)?|additional( skills)?|miscellaneous|misc|various)$/i.test(k.trim()) ? 'Tools & Practices' : k, v])
        .map(([k, v]) => {
          let mappedKey = k
          // Round6 six-resume visual: compound categories keep the
          // candidate's own name ("Programming & Databases" was
          // renamed "Databases & Messaging", programming vanished).
          const singleConcept = !/[&,/]|\band\b/i.test(k)
          if (singleConcept && /backend/i.test(k)) mappedKey = 'Backend & APIs'
          else if (singleConcept && /database|caching/i.test(k)) mappedKey = 'Databases & Messaging'
          return [mappedKey, [].concat(v).filter(Boolean)]
        })
    )
  }

  // Case B: [{name, category}] — the model/pipeline already categorized;
  // render grouped one line per category (rich dedupe in finalize).
  if (Array.isArray(skills) && skills.some((i) => i && typeof i === 'object' && (i.category || i.cat || i.group))) {
    const entries = []
    const byCat = new Map()
    const existingCategories = [...new Set(skills.map((item) => item && typeof item === 'object' ? (item.category || item.cat || item.group) : null).filter(Boolean))]
    for (const item of skills) {
      const name = typeof item === 'string' ? item : (item?.name || item?.keyword || '')
      const declaredCat = item && typeof item === 'object' ? (item.category || item.cat || item.group) : null
      const cat = (!declaredCat || declaredCat === 'Additional Skills')
        ? (knownSkillCategory(name, existingCategories) || declaredCat || 'Additional Skills')
        : declaredCat
      if (!String(name).trim()) continue
      if (!byCat.has(cat)) { byCat.set(cat, []); entries.push([cat, byCat.get(cat)]) }
      byCat.get(cat).push(String(name).trim())
    }
    return finalizeSkillEntries(entries)
  }

  // Pre-process: stitch array elements where unclosed parentheses span multiple items
  // (e.g. ["AWS (ECS Fargate", "Lambda", "S3", "SQS)", "CI/CD"])
  const rawItems = Array.isArray(skills) ? skills : [skills]
  const stitchedItems = []
  let pendingGroup = null

  for (const raw of rawItems) {
    const str = typeof raw === 'string' ? raw : raw?.name || raw?.keyword || ''
    if (!str) continue

    if (pendingGroup !== null) {
      pendingGroup += `, ${str}`
      const openCount = (pendingGroup.match(/\(/g) || []).length
      const closeCount = (pendingGroup.match(/\)/g) || []).length
      if (closeCount >= openCount) {
        stitchedItems.push(pendingGroup)
        pendingGroup = null
      }
    } else {
      const openCount = (str.match(/\(/g) || []).length
      const closeCount = (str.match(/\)/g) || []).length
      if (openCount > closeCount) {
        pendingGroup = str
      } else {
        stitchedItems.push(str)
      }
    }
  }
  if (pendingGroup !== null) {
    stitchedItems.push(`${pendingGroup})`)
  }

  // Tokenize safely
  const flatTokens = []
  stitchedItems.forEach((str) => {
    if (str.includes(',') && str.includes('(')) {
      flatTokens.push(...tokenizeSkillsSafe(str))
    } else if (str.includes(',') && !str.includes('A/B') && !str.includes('CI/CD')) {
      flatTokens.push(...tokenizeSkillsSafe(str))
    } else if (str) {
      flatTokens.push(str.trim())
    }
  })

  // Normalize and balance individual tokens
  const cleanTokens = flatTokens.map((item) => {
    let s = String(item || '').trim()
    if (!s) return ''
    const openP = (s.match(/\(/g) || []).length
    const closeP = (s.match(/\)/g) || []).length
    if (openP > closeP) s += ')'.repeat(openP - closeP)
    else if (closeP > openP) {
      while (s.startsWith(')')) s = s.slice(1).trim()
      const excess = (s.match(/\)/g) || []).length - (s.match(/\(/g) || []).length
      if (excess > 0) s = s.replace(/\)+$/, '')
    }
    return s.trim()
  }).filter((s) => s.length >= 1)

  // Round81: no banned-skill cut at render. Agile/Scrum/OOP/code
  // review are JD keywords the candidate claimed — claimed skills
  // stay in the wall for ATS/recruiter search (USP rule); quality
  // ordering belongs to the critic, never a silent render-time drop.
  const unique = Array.from(new Set(cleanTokens))

  const isNonTech =
    /product\s+manager|project\s+manager|scrum|design|ux\b|ui\b|marketing|sales|recruiter|human\s+resources|hr\b|finance|financial|accountant|nurse|healthcare|clinical|operations|supply\s+chain|compliance|business\s+analyst/i.test(targetRole) &&
    !/engineer|developer|architect|data\s+scientist|data\s+engineer|devops/i.test(targetRole)

  if (isNonTech) {
    const buckets = {
      'Core Competencies': [],
      'Tools & Systems': [],
    }
    unique.forEach((s) => {
      const bucket = determineSkillBucket(s, targetRole)
      if (bucket === 'Tools & Systems') buckets['Tools & Systems'].push(s)
      else buckets['Core Competencies'].push(s)
    })
    return finalizeSkillEntries(
      Object.entries(buckets).filter(([_, items]) => items.length > 0)
    )
  }

  const isDataRole = /data|analyst|analytics|bi\b|sql|tableau|power bi/i.test(targetRole) && !/software|full\s*stack|backend/i.test(targetRole)

  if (isDataRole) {
    const buckets = {
      'SQL & Core Database': [],
      'BI & Visualization': [],
      'Analytics & Machine Learning': [],
      'Cloud & Data Engineering': [],
      'Business Analysis & Process': [],
    }
    unique.forEach((s) => {
      const bucket = determineSkillBucket(s, targetRole)
      if (buckets[bucket]) buckets[bucket].push(s)
      else buckets['Business Analysis & Process'].push(s)
    })
    return finalizeSkillEntries(
      Object.entries(buckets).filter(([_, items]) => items.length > 0)
    )
  }

  // SWE / AI / Full Stack
  const buckets = {
    'Programming Languages': [],
    'Backend & APIs': [],
    'Cloud & DevOps': [],
    'Databases & Messaging': [],
    'AI & Machine Learning Systems': [],
  }
  unique.forEach((s) => {
    let bucket = determineSkillBucket(s, targetRole)
    if (bucket === 'Backend & Architecture') bucket = 'Backend & APIs'
    if (bucket === 'Databases & Caching') bucket = 'Databases & Messaging'

    if (buckets[bucket]) buckets[bucket].push(s)
    else if (buckets['Backend & APIs']) buckets['Backend & APIs'].push(s)
    else buckets['Databases & Messaging'].push(s)
  })
  return finalizeSkillEntries(
    Object.entries(buckets).filter(([_, items]) => items.length > 0)
  )
}


const KNOWN_SKILL_CATEGORY_RULES = [
  [/^(process improvement|continuous improvement|lean|six sigma)$/i, /tools|practices|process|operations/i, 'Tools & Practices'],
  [/^(statistics|statistical analysis|machine learning|predictive modeling|forecasting)$/i, /^analytics$|statistics|analysis/i, 'Analytics'],
  [/^(data modeling|data modelling|dimensional modeling|star schema)$/i, /data engineering|cloud|database/i, 'Data Engineering & Cloud'],
  [/^(data visualization|data visualisation|dashboarding|business intelligence)$/i, /bi|reporting|visual/i, 'BI & Reporting'],
  [/^(generative ai|genai|large language models?|llms?)$/i, /^ai\b|machine learning/i, 'AI (Project)'],
]
function knownSkillCategory(name, existingCategories) {
  const base = String(name || '').replace(/\s*\([^)]*\)\s*$/, '').trim()
  for (const [nameRe, catRe, fallback] of KNOWN_SKILL_CATEGORY_RULES) {
    if (nameRe.test(base)) { const matches = existingCategories.filter((c) => c && catRe.test(c)); return matches.sort((a, b) => b.length - a.length)[0] || fallback }
  }
  return null
}

function createHyperlink(text, url, size = 19) {
  if (!url) return new TextRun({ text, font: 'Calibri', size, color: '555555' })
  const cleanUrl = url.startsWith('http') || url.startsWith('mailto:') ? url : `https://${url}`
  return new ExternalHyperlink({
    link: cleanUrl,
    children: [
      new TextRun({ text, font: 'Calibri', size, color: '555555', underline: {} }),
    ],
  })
}

function createSectionHeading(title, spacingBefore = 120, spacingAfter = 45) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    keepLines: true,
    keepNext: true,
    spacing: { before: spacingBefore, after: spacingAfter },
    border: {
      bottom: { color: '111111', space: 2, style: BorderStyle.SINGLE, size: 4 }, // old layout 26 Dec: plain black thin line, no brand colour on candidate resume
    },
    children: [
      new TextRun({ text: title.toUpperCase(), bold: true, size: 22, font: 'Calibri', color: '111111' }), // 10.5pt Bold, black heading
    ],
  })
}

/**
 * Bullet emphasis ON, Alekya-benchmark style (Aditya, 23 Dec 2026):
 * bolding inside every bullet on connection words/phrases — tools/
 * skills from the candidate's own skills list, scale numbers, %
 * results, key noun phrases — repeated consistently, dense bullets
 * and skills wall retained. Model emphasisSpans/**markers** union
 * with renderer-derived spans; placeholders never bold. Mirror of
 * pythonDocxGenerator.select_emphasis_spans anti-overbold caps
 * (blind re-test 'over-bold', Sahil 'heavy bolding competes with
 * itself'; overnight round 2 aligned this JS primary renderer,
 * which had drifted to 8/bullet + 50% + 240/doc while the Python
 * fallback held 2 + 18% + 60): max 2/bullet, each <=60 chars,
 * together <=18% of bullet chars (a % result phrase may exceed
 * the ratio alone, then blocks further spans), max 60/doc.
 * Bolding perfect-or-off: sparse connection words, never quota.
 * RESUME_BULLET_EMPHASIS_ENABLED=false is the only off switch.
 */
export const BULLET_EMPHASIS_ENABLED = !['0', 'false', 'no', 'off'].includes(String(process.env.RESUME_BULLET_EMPHASIS_ENABLED || 'true').trim().toLowerCase())
export const EMPHASIS_MAX_SPANS_PER_BULLET = 2
export const EMPHASIS_MAX_BULLET_CHAR_RATIO = 0.18
export const EMPHASIS_MAX_SPANS_PER_DOC = 60
let emphasisState = { seen: new Set(), rendered: [] }
export function resetEmphasisState() {
  emphasisState = { seen: new Set(), rendered: [] }
  return emphasisState
}
export function getRenderedEmphasisSpans() {
  return [...emphasisState.rendered]
}

export function validateEmphasisSpans(text, spans, { exclude = null, maxSpans = 8 } = {}) {
  // Round55: array text/span String() se asal bold span fake.
  const bullet = typeof text === 'string' ? text : ''
  if (!bullet || !Array.isArray(spans)) return []
  const budget = Math.floor(bullet.length * 0.5)
  const accepted = []
  const taken = []
  let usedChars = 0
  for (const raw of spans) {
    if (accepted.length >= maxSpans) break
    const span = (typeof raw === 'string' ? raw
      : (raw && typeof raw === 'object' && !Array.isArray(raw)
        ? (typeof raw.text === 'string' ? raw.text : (typeof raw.span === 'string' ? raw.span : '')) : '')).trim()
    if (!span || span.length > 60) continue
    if (accepted.some((x) => x.toLowerCase() === span.toLowerCase())) continue
    if (exclude && exclude.has(span.toLowerCase())) continue
    const start = bullet.indexOf(span)
    if (start < 0) continue
    const end = start + span.length
    if (taken.some(([a, b]) => start < b && end > a)) continue
    if (usedChars + span.length > budget) continue
    accepted.push(span)
    taken.push([start, end])
    usedChars += span.length
  }
  return accepted
}

// WHY rule: bold answers which standard / what scale / which tool /
// what result / for whom. Counts are sanity measurement, no quota.
const EMPHASIS_KEY_PHRASES = [
  'forecast accuracy', 'excess inventory', 'on-time delivery',
  'reporting errors', 'data modeling', 'star schema',
  'root cause analysis', 'machine learning models', 'generative AI',
  'MIMIC-III', 'source systems', 'operational KPIs',
  'business recommendations', 'self-service access', 'ad hoc requests',
  'analyst hours', 'bad extracts', 'data-quality tests',
  'planning decisions', 'ARIMA', 'exponential smoothing', 't-tests',
  'root cause', 'reconciliation', 'quality checks',
  'source-level validation', 'embeddings',
]
const EMPHASIS_SCALE_PATTERNS = [
  /\babout (?:a third|half)\b/gi,
  /\b\d[\d,.]*\s*[-\u2013]\s*\d+\s+(?:[A-Za-z-]+\s+){0,1}?(?:hours|extracts|users|orders|rows|reports)\b/gi,
  /\b\d[\d,.]*[MK]\+?\s+(?:row\s+(?:transaction\s+)?)?(?:tables|rows|records|users|orders)\b/gi,
  /\b\d[\d,.]*\+?\s+(?:(?:analyst|source|operational|business|bad|legacy|row|transaction|inventory|forecast|delivery)\s+){0,2}?(?:SKUs|KPIs|users|people|orders|rows|tables|systems|anomalies|extracts|recommendations|hours|pages|employees|queries|warehouses|reports|dashboards|models|records|clients|teams)\b/gi,
  /\b\d[\d,.]*\+?\s*%/g,
  /\b\d[\d,.]*\+/g,
]
// Alekya WHY chain (Sanjana retest): bold the full result phrase,
// not only the tool name; never filler/a lone verb.
const EMPHASIS_RESULT_PATTERNS = [
  /\b(?:reducing|cutting|lowering|improving|increasing|raising|shortening|eliminating|freeing)\b[^,.;]{0,45}?\d[\d,.]*\s*%/gi,
  /\b\d[\d,.]*\s*%\s+(?:improvement|increase|reduction|decrease|accuracy|efficiency)\b(?:\s+in\s+[a-z]+(?:\s+[a-z]+){0,2})?/gi,
  /\b(?:approximately\s+|about\s+)?\d[\d,.]*\s*%\s+accuracy\b/gi,
  /\b\d[\d,.]*%\+?\s+(?:[A-Za-z]+\s+){0,2}?(?:scores|accuracy|efficiency|improvement)\b/gi,
  /\b(?:accuracy|inventory|errors|effort|delivery)\s+(?:improved|increased|reduced|down|up)\s+(?:by\s+)?\d[\d,.]*\s*%/gi,
  /\b(?:reducing|cutting|shortening)\s+(?:[a-z]+\s+){0,3}?(?:turnaround time|manual effort|reporting errors)\b/gi,
]
const escapeRe = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
export function autoEmphasisSpans(text, candidateSkills = []) {
  // Round55: array bullet/skill-name se fake bold ranges.
  const clean = typeof text === 'string' ? text : ''
  const ranges = []
  for (const pat of [...EMPHASIS_RESULT_PATTERNS, ...EMPHASIS_SCALE_PATTERNS]) {
    for (const m of clean.matchAll(pat)) ranges.push([m.index, m.index + m[0].length, 0])
  }
  const terms = new Set()
  for (const raw of Array.isArray(candidateSkills) ? candidateSkills : []) {
    const name = (typeof raw === 'string' ? raw
      : (raw && typeof raw === 'object' && !Array.isArray(raw) && typeof raw.name === 'string' ? raw.name : '')).trim()
    if (!name) continue
    const base = name.replace(/\s*\([^)]*\)\s*$/, '').trim()
    if (base.length >= 2) terms.add(base)
    const paren = name.match(/\(([^)]*)\)/)
    if (paren) paren[1].split(',').forEach((x) => { if (x.trim().length >= 2) terms.add(x.trim()) })
  }
  // Filler bold zero — Python mirror (_generic_bold): generic
  // activity phrase stays in the wall; bold only tool/number/
  // standard/result chain (Sahil baseline-ignore 7.5/10 heavy
  // bolding; 70% cut rejected, WHY chain kept).
  const GENERIC_BOLD = /reporting|analysis|management|communication|collaboration|documentation|requirements|gathering|process|quality|validation|reconciliation|governance|storytelling|visualization|care$|operations|stakeholder|business|development|extraction|transformation|modeling|design$|testing|delivery|support|tracking|monitoring|specifications?|user stor|acceptance criteria|scenarios?|test cases?|stored procedures?|dictionaries|clinical|window functions?|star schema|use cases?|traceability|workflows?|guides?|sops?$|mapping|reviews?$|checks?$/i
  const STANDARDS = new Set(['HIPAA', 'PHI', 'HEDIS', 'ICD-10', 'CPT/HCPCS', 'DRG', 'PMPM', 'WCAG 2.1 AA', 'Section 508', 'EDI X12 837/835', 'HL7', 'FHIR', 'Medicaid', 'Medicare', 'Star Ratings', 'Risk Adjustment'])
  for (const term of [...terms].filter((t) => STANDARDS.has(t) || !GENERIC_BOLD.test(t))) {
    const pat = new RegExp(`(?<![A-Za-z0-9])${escapeRe(term)}(?![A-Za-z0-9])`, 'gi')
    for (const m of clean.matchAll(pat)) ranges.push([m.index, m.index + m[0].length, 1])
  }
  for (const term of EMPHASIS_KEY_PHRASES) {
    const pat = new RegExp(`(?<![A-Za-z0-9])${escapeRe(term)}(?![A-Za-z0-9])`, 'gi')
    for (const m of clean.matchAll(pat)) ranges.push([m.index, m.index + m[0].length, 1])
  }
  return ranges
}

export function buildSelectiveBoldRuns(bullet, candidateSkills = [], bodySize = 20) {
  // Round55: {text:[...]} crash, true 'true' bullet fake.
  let rawText = typeof bullet === 'string' ? bullet
    : (bullet && typeof bullet === 'object' && !Array.isArray(bullet)
      ? (typeof bullet.text === 'string' ? bullet.text
        : (typeof bullet.rewrite === 'string' ? bullet.rewrite : '')) : '')
  if (!rawText) return []
  let candidates = Array.isArray(bullet?.emphasisSpans) ? bullet.emphasisSpans : []
  rawText = decodeHtmlEntities(rawText).replace(/\{\{[A-Za-z0-9_]+\}\}/g, '')
  if (rawText.includes('**')) {
    const marked = [...rawText.matchAll(/\*\*(.+?)\*\*/g)].map((m) => m[1])
    rawText = rawText.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*\*/g, '')
    candidates = [...candidates, ...marked]
  }
  rawText = rawText.replace(/\s{2,}/g, ' ').trim()
  if (!rawText) return []
  const run = (text, bold) => new TextRun({
    text, bold, size: bodySize, font: 'Calibri', color: '222222',
  })
  if (!BULLET_EMPHASIS_ENABLED) return [run(rawText, false)]
  const ranges = autoEmphasisSpans(rawText, candidateSkills)
  for (const span of validateEmphasisSpans(rawText, candidates)) {
    const start = rawText.indexOf(span)
    if (start < 0) continue
    const low = span.toLowerCase()
    const typed = /\d|%/.test(span) ||
      (Array.isArray(candidateSkills) ? candidateSkills : []).some((t) => { const nm = typeof t === 'string' ? t : (t && typeof t === 'object' && typeof t.name === 'string' ? t.name : ''); return nm !== '' && low.includes(nm.toLowerCase()) }) ||
      EMPHASIS_KEY_PHRASES.some((k) => low.includes(k.toLowerCase()))
    if (typed) ranges.push([start, start + span.length, 0])
  }
  const phRanges = [...rawText.matchAll(/\[[^\]]*(?:\bX\b|ERP name|Intern\/Part-time|disclosable|dataset size|adopted:|runtime:|excess inventory:)[^\]]*\]/g)]
    .map((m) => [m.index, m.index + m[0].length])
  // Round7 why-rule (Darshan 32 spans heavy): a bare %/number alone
  // ("60%") answers no why by itself — the result phrase chain does.
  // Bare numbers sort last and bold only when the bullet has no
  // other span; same exact span max 2/doc (connection repeat kept,
  // 3rd+ is machine noise). Mirror: pythonDocxGenerator.
  const isBareNumber = (s, e) => /^[\d,.]+\s*[%+]?$/.test(rawText.slice(s, e).trim())
  ranges.sort((a, b) => (a[2] - b[2]) || (isBareNumber(a[0], a[1]) - isBareNumber(b[0], b[1])) || (b[1] - b[0]) - (a[1] - a[0]) || a[0] - b[0])
  const budget = Math.floor(rawText.length * EMPHASIS_MAX_BULLET_CHAR_RATIO)
  const accepted = []
  let used = 0
  for (const [start, end, tier] of ranges) {
    // Why-rule perfect-or-off (Aditya 28 Dec: bolding achhi nahi):
    // a lone single-word tool name (React/Docker/Git) answers no
    // why — scattered single-word bold reads machine-generated.
    // Tier-1 spans bold only as a chain: multi-word standard/tool
    // phrase, or a tool next to a number/result within 30 chars.
    if (tier === 1) {
      const spanText = rawText.slice(start, end)
      const nearNumber = /\d|%/.test(rawText.slice(Math.max(0, start - 30), Math.min(rawText.length, end + 30)))
      if (!/\s/.test(spanText.trim()) && !nearNumber) continue
    }
    // Python mirror: % result phrase alone may exceed the 18%
    // ratio (55% ceiling); used>budget then blocks every later span.
    const isResult = tier === 0 && rawText.slice(start, end).includes('%') && end - start > 10
    if (isBareNumber(start, end) && accepted.length >= 1) continue
    // Soft doc cap: past 24 spans only result phrases / multi-word
    // chains earn bold — heavy docs (Darshan) lighten, benchmark
    // docs under the cap are untouched.
    if (emphasisState.rendered.length + accepted.length >= 24
      && !/\s/.test(rawText.slice(start, end).trim())) continue
    const spanLow = rawText.slice(start, end).trim().toLowerCase()
    const sameCount = emphasisState.rendered.filter((s) => s.trim().toLowerCase() === spanLow).length
      + accepted.filter(([a, b]) => rawText.slice(a, b).trim().toLowerCase() === spanLow).length
    if (sameCount >= 2) continue
    if (accepted.length >= EMPHASIS_MAX_SPANS_PER_BULLET) break
    if (emphasisState.rendered.length + accepted.length >= EMPHASIS_MAX_SPANS_PER_DOC) break
    if (end - start > 60 || end <= start) continue
    if (accepted.some(([a, b]) => start < b && end > a)) continue
    if (phRanges.some(([a, b]) => start < b && end > a)) continue
    if (used + (end - start) > (isResult ? Math.floor(rawText.length * 0.55) : budget)) continue
    accepted.push([start, end])
    used += end - start
  }
  accepted.sort((a, b) => a[0] - b[0])
  for (const [start, end] of accepted) {
    const span = rawText.slice(start, end)
    emphasisState.seen.add(span.toLowerCase())
    emphasisState.rendered.push(span)
  }
  if (accepted.length === 0) return [run(rawText, false)]
  const runs = []
  let last = 0
  for (const [start, end] of accepted) {
    if (start > last) runs.push(run(rawText.slice(last, start), false))
    runs.push(run(rawText.slice(start, end), true))
    last = end
  }
  if (last < rawText.length) runs.push(run(rawText.slice(last), false))
  return runs
}

function buildDocxModel(sanitizedResume = {}, config = {}) {
  resetEmphasisState() // deterministic bold caps per document
  const margin = config.tightMargin ? PAGE_CONFIG.marginTight : PAGE_CONFIG.marginNormal
  const bodySize = config.tightFont ? 19 : 20 // 10pt body (ATS readable minimum; 9.5 read as machine-cramped)

  const candidateName = decodeHtmlEntities(
    sanitizedResume.candidate_name ||
    sanitizedResume.candidate?.name ||
    sanitizedResume.name ||
    ''
  )
  const rawTargetRole = decodeHtmlEntities(sanitizedResume.target_role || '')
  const targetRole = cleanTargetRoleTitle('', rawTargetRole)
  const rawContactLoc =
    sanitizedResume.contact?.location ||
    sanitizedResume.location ||
    sanitizedResume.candidate?.contact?.location ||
    sanitizedResume.candidate?.location ||
    ''
  const resolvedLoc = sanitizeLocation(
    typeof rawContactLoc === 'string'
      ? rawContactLoc
      : [rawContactLoc?.city, rawContactLoc?.state, rawContactLoc?.country].filter(Boolean).join(', ')
  )
  const contact = {
    ...(sanitizedResume.contact || sanitizedResume.candidate?.contact || {}),
    ...(sanitizedResume.phone ? { phone: sanitizedResume.phone } : {}),
    ...(sanitizedResume.email ? { email: sanitizedResume.email } : {}),
    ...(sanitizedResume.linkedin ? { linkedin: sanitizedResume.linkedin } : {}),
    ...(sanitizedResume.github ? { github: sanitizedResume.github } : {}),
    ...(resolvedLoc ? { location: resolvedLoc } : {}),
  }
  const summary = decodeHtmlEntities(sanitizedResume.summary || '')
  const experiences = sanitizedResume.experiences || []
  const projects = sanitizedResume.projects || []
  const education = sanitizedResume.education || []
  const rawCerts =
    (Array.isArray(sanitizedResume.certifications) && sanitizedResume.certifications.length > 0 && sanitizedResume.certifications) ||
    sanitizedResume.certificationsAndTraining ||
    sanitizedResume.certifications_and_training ||
    []
  const certifications = rawCerts.filter((c) => !isReferenceNoise(typeof c === 'string' ? c : c?.name || c?.title || ''))

  const rawSkills = sanitizedResume.skills || []
  const skillGroups = groupByCategory(rawSkills, targetRole)
  const allAtomicSkills = skillGroups.flatMap(([_, items]) => items).filter((s) => s.length <= 22 && !s.includes(';'))

  // Format: TARGET ROLE [| ORIGINAL PRIMARY TITLE] — KEY SKILL 1 / KEY SKILL 2 / KEY SKILL 3
  // Full headline preserved: domain + tool segments after the pipe are
  // ATS keywords. split('|')[0] reduced the subtitle to a bare
  // "DATA ANALYST" (reality-test critic, 22 Dec 2026).
  const rawHeadline = decodeHtmlEntities(
    sanitizedResume.headline ||
    sanitizedResume.candidate?.headline ||
    sanitizedResume.originalHeadline ||
    sanitizedResume.title ||
    sanitizedResume.candidate?.title ||
    ''
  ).trim()
  const targetRoleLow = (targetRole || '').trim().toLowerCase()
  const fallbackExpRole = experiences
    .map((e) => decodeHtmlEntities(e?.role || e?.title || '').trim())
    .find((r) => r && r.toLowerCase() !== targetRoleLow) || ''
  const originalPrimaryTitle = (rawHeadline && rawHeadline.toLowerCase() !== targetRoleLow)
    ? rawHeadline
    : fallbackExpRole
  const subtitle = (rawHeadline.includes('|') && rawHeadline.length > targetRole.length)
    ? acronymSafeTitleCase(rawHeadline).toUpperCase()
    : buildDynamicHeadlineBridge(
        targetRole ? targetRole.toUpperCase() : '',
        originalPrimaryTitle ? originalPrimaryTitle.toUpperCase() : '',
        allAtomicSkills.slice(0, 3)
      )

  const children = []

  // 1. Header (Alekya Gold Standard Typography & Geometry)
  if (candidateName) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 25 }, // 1.25pt after
        children: [
          new TextRun({ text: candidateName.toUpperCase(), bold: true, size: 40, font: 'Calibri', color: '000000' }), // 20pt Bold Pure Black
        ],
      })
    )
  }

  if (subtitle) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 55 }, // 2.75pt after
        children: [
          new TextRun({ text: subtitle, bold: false, size: 20, color: '222222', font: 'Calibri' }), // 10pt Charcoal
        ],
      })
    )
  }

  // Contact line — FIXED order (Aditya 27 Dec 2026): location >
  // mobile > email > LinkedIn > GitHub > portfolio, whatever order the
  // candidate gave. A long header shrinks its font to fit one line
  // (mobile never drops below), missing items are skipped, nothing invented,
  // links stay clickable. Gate via checkContactHeader.
  const portfolioUrl = contact.portfolio || contact.website || sanitizedResume.portfolio || sanitizedResume.website || ''
  const contactFields = {
    location: decodeHtmlEntities(contact.location || ''),
    phone: decodeHtmlEntities(contact.phone || ''),
    email: decodeHtmlEntities(contact.email || ''),
    linkedin: isGenericOrInventedLink(contact.linkedin || '') ? '' : (contact.linkedin || ''),
    github: isGenericOrInventedLink(contact.github || '') ? '' : (contact.github || ''),
    portfolio: isGenericOrInventedLink(portfolioUrl) ? '' : portfolioUrl,
  }
  const contactItems = buildContactHeaderItems(contactFields)
  const contactFont = contactHeaderFontSize(contactItems)
  const contactGate = checkContactHeader(contactItems, contactFields)
  if (!contactGate.ok) {
    console.warn(`[DocxResumeService][contact-header gate] ${contactGate.issues.map((i) => i.type).join(', ')}`)
  }
  if (config.contactHeaderReport && typeof config.contactHeaderReport === 'object') {
    Object.assign(config.contactHeaderReport, { items: contactItems, font: contactFont, gate: contactGate })
  }
  const contactRuns = []
  contactItems.forEach((item, i) => {
    if (i > 0) contactRuns.push(new TextRun({ text: '  |  ', size: contactFont.halfPoints, font: 'Calibri', color: '555555' }))
    contactRuns.push(item.href
      ? createHyperlink(item.display, item.href, contactFont.halfPoints)
      : new TextRun({ text: item.display, size: contactFont.halfPoints, font: 'Calibri', color: '555555' }))
  })

  if (contactRuns.length > 0) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: config.tightSpacing ? 70 : 90 }, // 4.5pt after
        children: contactRuns,
      })
    )
  }

  // 2. PROFESSIONAL SUMMARY
  if (summary && summary.trim() && !isReferenceNoise(summary)) {
    const cleanSummary = summary.trim().replace(/references?\s+(?:are\s+)?available\s+(?:upon|on)\s+request[.!]?/gi, '').trim()
    if (cleanSummary) {
      children.push(createSectionHeading('Professional Summary', config.tightSpacing ? 170 : 210, config.tightSpacing ? 70 : 80))
      children.push(
        new Paragraph({
          spacing: { before: 0, after: config.tightSpacing ? 70 : 90 },
          // Summary key phrases bold, same connection-word rule.
          children: buildSelectiveBoldRuns(cleanSummary, allAtomicSkills, bodySize),
        })
      )
    }
  }

  // Tense is checked, never regex-rewritten: the rewrite quality gate
  // (code checks + critic + model fix round) owns tense. Anything still
  // wrong at render time surfaces as a warning for admin instead of code
  // silently swapping verbs and possibly breaking the sentence.
  const tenseWarnings = Array.isArray(config.tenseWarnings) ? config.tenseWarnings : null
  const checkTense = (items, section) => {
    for (const item of items) {
      const dur = decodeHtmlEntities(item.duration || item.dates || '')
      const isCur = item.isCurrent === true || /\b(?:present|current|now)\b/i.test(dur) // Round80
      for (const b of item.bullets || []) {
        const txt = typeof b === 'string' ? b : (b?.text || '')
        if (!txt) continue
        for (const issue of checkBulletTense(txt, isCur ? 'present' : 'past')) {
          const warning = `[tense:${section}] ${item.company || item.title || item.role || ''} ${issue.detail} Bullet: "${txt.slice(0, 90)}"`
          if (tenseWarnings) tenseWarnings.push(warning)
          else console.warn(`[DocxResumeService] ${warning}`)
        }
      }
    }
  }
  checkTense(experiences, 'experience')
  checkTense(projects, 'projects')

  // Section order variant (27 Dec 2026): default proof-first
  // (summary > experience > projects > skills > education >
  // certifications, old layout kept); competencies-first only
  // on config/flag (summary > skills > experience > projects > ...)
  // for judge A/B. Every section block is collected, then
  // joined in variant order — content/heading style unchanged,
  // certifications bold 0% kept.
  const sectionOrder = resolveSectionOrderVariant({
    variant: config.sectionOrderVariant ?? null, resume: sanitizedResume })
  const sectionBlocks = {}
  const collectSection = (key, fn) => {
    const start = children.length
    fn()
    sectionBlocks[key] = children.splice(start)
  }

  // 3. WORK EXPERIENCE (bulleted, 2-line header per role)
  collectSection('experience', () => {
  if (experiences.length > 0) {
    children.push(createSectionHeading('Work Experience', config.tightSpacing ? 170 : 210, config.tightSpacing ? 70 : 80))

    experiences.forEach((exp, expIdx) => {
      const role = decodeHtmlEntities(exp.role || exp.title || '')
      const duration = decodeHtmlEntities(exp.duration || '')
      const line1Runs = [
        new TextRun({ text: role, bold: true, size: 22, font: 'Calibri', color: '000000' }), // 11pt Bold #000000
      ]
      if (duration) {
        line1Runs.push(
          new TextRun({ text: role ? ` | ${duration}` : duration, italics: true, size: 19, font: 'Calibri', color: '555555' }) // 9.5pt Italic #555555
        )
      }

      // Line 1: Job Title | Date Range (explicit separator: a tab run
      // extracts joined as "Data AnalystAug 2025" in ATS text extraction)
      children.push(
        new Paragraph({
          keepLines: true,
          keepNext: true,
          spacing: { before: config.tightSpacing ? 110 : 150, after: 25 },
          children: line1Runs,
        })
      )

      // Line 2: Company Name | City, State/Country (Work Mode)
      const companyMeta = [decodeHtmlEntities(exp.company), sanitizeLocation(exp.location)].filter(Boolean).join(' | ')
      if (companyMeta) {
        children.push(
          new Paragraph({
            keepLines: true,
            keepNext: true,
            spacing: { before: 0, after: 70 },
            children: [
              new TextRun({ text: companyMeta, bold: true, italics: true, size: 20, font: 'Calibri', color: '222222' }), // 10pt Bold+Italic #222222
            ],
          })
        )
      }

      const rawBullets = (exp.bullets || []).filter((b) => !isReferenceNoise(typeof b === 'string' ? b : b?.text || ''))
      const bulletsToRender = rawBullets

      bulletsToRender.forEach((b) => {
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { before: 0, after: config.tightSpacing ? 45 : 70 },
            indent: { left: 288, hanging: 216 },
            children: buildSelectiveBoldRuns(b, allAtomicSkills, bodySize),
          })
        )
      })
    })
  }

  })
  // 4. PROJECTS
  collectSection('projects', () => {
  if (projects.length > 0) {
    children.push(createSectionHeading('Projects', config.tightSpacing ? 170 : 210, config.tightSpacing ? 70 : 80))

    projects.forEach((proj) => {
      const baseProjTitle = decodeHtmlEntities(proj.title || proj.name || 'Project')
      const subProj = decodeHtmlEntities(proj.subtitle || proj.degree || '')
      const fullProjTitle = subProj && !baseProjTitle.toLowerCase().includes(subProj.toLowerCase())
        ? `${baseProjTitle}, ${subProj}`
        : baseProjTitle
      const headerRuns = [
        new TextRun({ text: fullProjTitle, bold: true, size: 20, font: 'Calibri', color: '000000' }), // 10pt Bold #000000
      ]
      if (proj.techStack) {
        headerRuns.push(
          new TextRun({ text: `  |  ${decodeHtmlEntities(proj.techStack)}`, bold: false, size: 20, font: 'Calibri', color: '555555' }) // 10pt Regular #555555
        )
      }
      if (proj.link) {
        headerRuns.push(new TextRun({ text: ' | ', font: 'Calibri', size: 19 }))
        headerRuns.push(createHyperlink('Demo / Code', proj.link, 19))
      }
      const rightMeta = [decodeHtmlEntities(proj.label), decodeHtmlEntities(proj.dates)].filter(Boolean).join(' | ')
      if (rightMeta) {
        headerRuns.push(
          new TextRun({ text: ` | ${rightMeta}`, italics: true, size: 19, font: 'Calibri', color: '555555' })
        )
      }

      children.push(
        new Paragraph({
          keepLines: true,
          keepNext: true,
          spacing: { before: config.tightSpacing ? 50 : 80, after: 25 },
          children: headerRuns,
        })
      )

      const rawProjBullets = (proj.bullets || []).filter((pb) => !isReferenceNoise(typeof pb === 'string' ? pb : pb?.text || ''))
      const projBulletsToRender = (proj.description && !rawProjBullets.some((pb) => String(typeof pb === 'string' ? pb : pb?.text || '').includes(proj.description)))
        ? [proj.description, ...rawProjBullets]
        : rawProjBullets

      projBulletsToRender.forEach((pb) => {
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { before: 0, after: config.tightSpacing ? 40 : 70 },
            indent: { left: 288, hanging: 216 },
            children: buildSelectiveBoldRuns(pb, allAtomicSkills, bodySize),
          })
        )
      })
    })
  }

  })
  // 5. SKILLS WALL (compact, categorized, dense bullet-proven wall).
  // In default proof-first, AFTER experience + projects (Alekya
  // universal, v11/G); in the competencies-first variant, right
  // after the summary. The heading comes from the variant. No section dropped.
  collectSection('skills', () => {
  if (skillGroups.length > 0) {
    children.push(createSectionHeading(sectionOrder.skillsHeading, config.tightSpacing ? 170 : 210, config.tightSpacing ? 70 : 80))
    skillGroups.forEach(([cat, list]) => {
      const cleanList = list.map((item) => {
        let s = typeof item === 'string' ? item.trim() : (item?.name || item?.keyword || '').trim()
        if (!s) return ''
        const openP = (s.match(/\(/g) || []).length
        const closeP = (s.match(/\)/g) || []).length
        if (openP > closeP) {
          s += ')'.repeat(openP - closeP)
        } else if (closeP > openP) {
          while (s.startsWith(')')) s = s.slice(1).trim()
          const excess = (s.match(/\)/g) || []).length - (s.match(/\(/g) || []).length
          if (excess > 0) {
            s = s.replace(/\)+$/, '')
          }
        }
        const formatSkillTitleCase = acronymSafeTitleCase
        return formatSkillTitleCase(s.trim())
      }).filter(Boolean)

      const seen = new Set()
      const dedupList = []
      for (const item of cleanList) {
        const low = item.toLowerCase()
        if (!seen.has(low)) {
          seen.add(low)
          dedupList.push(item)
        }
      }

      let dedup = dedupList.join(', ')

      // Ensure all brackets close within the same paragraph
      let balance = 0
      let repaired = ''
      for (const char of dedup) {
        if (char === '(') {
          balance++
          repaired += char
        } else if (char === ')') {
          if (balance > 0) {
            balance--
            repaired += char
          }
        } else {
          repaired += char
        }
      }
      if (balance > 0) {
        repaired += ')'.repeat(balance)
      }
      dedup = decodeHtmlEntities(repaired)

      children.push(
        new Paragraph({
          spacing: { before: 0, after: config.tightSpacing ? 15 : 25 },
          children: [
            new TextRun({ text: `${acronymSafeTitleCase(decodeHtmlEntities(cat))}: `, bold: true, size: bodySize, font: 'Calibri', color: '222222' }),
            new TextRun({ text: dedup, size: bodySize, font: 'Calibri', color: '222222' }),
          ],
        })
      )
    })
  }

  })
  // 6. EDUCATION (Strict 2-Line Format)
  collectSection('education', () => {
  if (education.length > 0) {
    children.push(createSectionHeading('Education', config.tightSpacing ? 170 : 210, config.tightSpacing ? 70 : 80))

    education.forEach((rawEdu) => {
      const edu = normalizeEducationItem(rawEdu)
      if (!edu.school && !edu.degree) return

      // Safeguard: Never replace valid graduation date with empty string or placeholder
      if (!edu.dates && rawEdu) {
        const rawDateCandidate = typeof rawEdu === 'string'
          ? rawEdu
          : (rawEdu.dates || rawEdu.year || rawEdu.graduationYear || rawEdu.graduationDate || rawEdu.gradYear || rawEdu.date || rawEdu.period || '')
        if (rawDateCandidate) {
          edu.dates = normalizeEducationItem(rawDateCandidate).dates || rawDateCandidate
        }
      }

      const school = decodeHtmlEntities(edu.school)
      const dates = decodeHtmlEntities(edu.dates)
      const degree = decodeHtmlEntities(edu.degree)
      const location = decodeHtmlEntities(edu.location)

      // Line 1: [College / University Name] (Bold) | [Start Month Year – End Month Year] (Bold)
      const line1Runs = [
        new TextRun({ text: school, bold: true, size: 21, font: 'Calibri', color: '111111' }), // 10.5pt Bold, black heading #000000
      ]
      if (dates) {
        line1Runs.push(
          new TextRun({ text: school ? ` | ${dates}` : dates, bold: true, size: 21, font: 'Calibri', color: '000000' }) // 10.5pt Bold #000000
        )
      }

      children.push(
        new Paragraph({
          keepLines: true,
          keepNext: true,
          spacing: { before: 0, after: 12 },
          children: line1Runs,
        })
      )

      // Line 2: [Degree, Major] (Italic) | [City, State/Country] (Italic)
      const line2Runs = [
        new TextRun({ text: degree, italics: true, size: 21, font: 'Calibri', color: '444444' }), // 10.5pt Italic #444444
      ]
      if (location) {
        line2Runs.push(
          new TextRun({ text: degree ? ` | ${location}` : location, italics: true, size: 21, font: 'Calibri', color: '444444' }) // 10.5pt Italic #444444
        )
      }

      // Round6: no degree+no location = no empty paragraph gap
      // (blank line under every such education entry).
      if (degree || location) {
        children.push(
          new Paragraph({
            spacing: { before: 0, after: config.tightSpacing ? 45 : 65 },
            children: line2Runs,
          })
        )
      }
      // Round81: GPA/coursework/honors preserved at parse must render.
      const eduExtra = [edu.gpa ? (/^(?:cgpa|gpa|percentage)/i.test(edu.gpa) ? edu.gpa : `GPA: ${edu.gpa}`) : '',
        ...(Array.isArray(edu.details) ? edu.details : [])].filter(Boolean)
      for (const extra of eduExtra) {
        children.push(new Paragraph({
          spacing: { before: 0, after: 35 },
          children: [new TextRun({ text: decodeHtmlEntities(extra), size: bodySize, font: 'Calibri', color: '444444' })],
        }))
      }
    })
  }

  })
  // 7. CERTIFICATIONS (MANDATORY Separate Section — Never merged into Education, bold 0%)
  collectSection('certifications', () => {
  if (certifications.length > 0) {
    children.push(createSectionHeading('Certifications', config.tightSpacing ? 170 : 210, config.tightSpacing ? 70 : 80))
    certifications.forEach((cert) => {
      const rawCert = typeof cert === 'string' ? cert : cert?.name || cert?.title || ''
      // Round81: issuer/year render once (not if already in the name).
      const issuer = typeof cert === 'object' ? decodeHtmlEntities(cert?.issuer || '') : ''
      const year = typeof cert === 'object' ? String(cert?.year || '') : ''
      const certText = decodeHtmlEntities(rawCert)
        + (issuer && !decodeHtmlEntities(rawCert).toLowerCase().includes(issuer.toLowerCase()) ? ` | ${issuer}` : '')
        + (year && !decodeHtmlEntities(rawCert).includes(year) ? ` | ${year}` : '')
      if (!certText) return
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { before: 0, after: 35 },
          indent: { left: 288, hanging: 216 },
          children: [
            new TextRun({ text: certText, size: bodySize, font: 'Calibri', color: '222222' }), // 10pt Charcoal
          ],
        })
      )
    })
  }

  })
  // 8. ACHIEVEMENTS / LANGUAGES / LINKS (preserve when present; never drop)
  collectSection('extras', () => {
  const toTextItems = (arr) => (Array.isArray(arr) ? arr : [])
    .map((item) => decodeHtmlEntities(typeof item === 'string' ? item : (item?.text || item?.name || item?.title || '')))
    .filter((t) => t && !isReferenceNoise(t))
  const achievementItems = toTextItems(sanitizedResume.achievements)
  if (achievementItems.length > 0) {
    children.push(createSectionHeading('Achievements', config.tightSpacing ? 170 : 210, config.tightSpacing ? 70 : 80))
    achievementItems.forEach((text) => {
      children.push(new Paragraph({
        bullet: { level: 0 },
        spacing: { before: 0, after: 35 },
        indent: { left: 288, hanging: 216 },
        children: [new TextRun({ text, size: bodySize, font: 'Calibri', color: '222222' })],
      }))
    })
  }
  const languageItems = toTextItems(sanitizedResume.languages)
  if (languageItems.length > 0) {
    children.push(createSectionHeading('Languages', config.tightSpacing ? 170 : 210, config.tightSpacing ? 70 : 80))
    children.push(new Paragraph({
      spacing: { before: 0, after: 35 },
      children: [new TextRun({ text: languageItems.join('  |  '), size: bodySize, font: 'Calibri', color: '222222' })],
    }))
  }
  // No duplicate LINKS section: drop generic labels, contact-line
  // duplicates (linkedin/github/portfolio) and repeats within the list.
  const contactLinkKeys = new Set(
    [contact.linkedin, contact.github, portfolioUrl].filter(Boolean).map(normalizeLinkKey)
  )
  const seenLinkKeys = new Set()
  const linkItems = (Array.isArray(sanitizedResume.links) ? sanitizedResume.links : [])
    .map((item) => (typeof item === 'string'
      ? { label: '', url: item.trim() }
      : { label: String(item?.label || item?.name || '').trim(), url: String(item?.url || item?.link || '').trim() }))
    .filter((l) => {
      if (!l.url || isGenericOrInventedLink(l.url)) return false
      const key = normalizeLinkKey(l.url)
      if (contactLinkKeys.has(key) || seenLinkKeys.has(key)) return false
      seenLinkKeys.add(key)
      return true
    })
  if (linkItems.length > 0) {
    children.push(createSectionHeading('Links', config.tightSpacing ? 170 : 210, config.tightSpacing ? 70 : 80))
    linkItems.forEach((l) => {
      children.push(new Paragraph({
        bullet: { level: 0 },
        spacing: { before: 0, after: 35 },
        indent: { left: 288, hanging: 216 },
        children: [
          ...(l.label ? [new TextRun({ text: `${l.label}: `, size: bodySize, font: 'Calibri', color: '222222' })] : []),
          createHyperlink(l.url.replace(/^https?:\/\/(?:www\.)?/i, ''), l.url, bodySize),
        ],
      }))
    })
  }

  // Round81: misc/additional information (interests, references,
  // visa/notice-period lines) renders — no original section missing.
  const miscItems = toTextItems(sanitizedResume.misc || sanitizedResume.additionalInformation)
  if (miscItems.length > 0) {
    children.push(createSectionHeading('Additional Information', config.tightSpacing ? 170 : 210, config.tightSpacing ? 70 : 80))
    miscItems.forEach((text) => {
      children.push(new Paragraph({
        bullet: { level: 0 },
        spacing: { before: 0, after: 35 },
        indent: { left: 288, hanging: 216 },
        children: [new TextRun({ text, size: bodySize, font: 'Calibri', color: '222222' })],
      }))
    })
  }
  })
  // Add sections in variant order (summary is already at the top).
  for (const key of sectionOrder.order) {
    if (key === 'summary') continue
    if (sectionBlocks[key]?.length) children.push(...sectionBlocks[key])
  }
  if (sectionBlocks.extras?.length) children.push(...sectionBlocks.extras)

  // Metadata gate (Claude, 24 Dec 2026 IST): author/title are the
  // candidate's, never the tool's (no python-docx/LibreOffice/Crafture
  // in file properties or PDF Author/Title).
  const metaName = candidateName && candidateName === candidateName.toUpperCase()
    ? candidateName.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
    : (candidateName || '')
  const metaRole = (targetRole || rawHeadline.split('|')[0] || '').trim()
  const metaTitle = metaRole ? `${metaName} - ${metaRole} Resume` : `${metaName} - Resume`
  if (/python-docx|libreoffice|crafture|openai|chatgpt|claude|muse/i.test(`${metaName} ${metaTitle}`)) {
    throw new Error(`metadata gate failed: tool name in author/title (${metaName} / ${metaTitle})`)
  }
  return new Document({
    creator: metaName,
    lastModifiedBy: metaName,
    title: metaTitle,
    subject: metaRole || 'Resume',
    description: '',
    keywords: '',
    styles: {
      default: {
        document: {
          run: { font: 'Calibri', size: bodySize, color: '222222' },
          paragraph: { spacing: { line: config.lineSpacing || 264 } }, // 264=1.10 normal; fit pass 252=1.05, body stays 10pt
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: PAGE_CONFIG.letter,
            margin,
          },
        },
        children,
      },
    ],
  })
}

/**
 * Main ATS Resume Generator with Dynamic Fit Loop
 * Contract: returns { buffer, pages, mode, warnings, appliedKeywords, pendingKeywords }
 */
export async function buildAtsTailoredDocx(canonicalResume = {}, tailoredBullets = [], jdKeywords = [], options = {}) {
  // Round6 failure injection: explicit null canonical crashed on
  // .headline (default param only covers undefined).
  if (!canonicalResume || typeof canonicalResume !== 'object') canonicalResume = {}
  if (!Array.isArray(tailoredBullets)) tailoredBullets = []
  if (!options || typeof options !== 'object') options = {}
  // Default-allow sense gate (Aditya, 22 Dec 2026): sense-based woven
  // skills + declared+flagged suggested metrics enter the DOCX by
  // default, disclosed in confirmationGate.defaultAllowed/prepDocEntries.
  // Senseless woven rewrites + unconfirmed isNewAdded bullets are
  // excluded (original renders); undeclared metrics are stripped.
  // The gate lives in confirmationRecord.js so controller, this
  // service and tests share one implementation.
  const gate = gateBulletsForDocx(tailoredBullets, {
    jdKeywords,
    canonicalResume,
    workingCanonicalResume: canonicalResume,
    originalCanonicalResume: options.originalCanonicalResume || null,
    confirmedKeywordBulletIds: options.confirmedKeywordBulletIds || [],
    confirmedKeywordSkills: options.confirmedKeywordSkills || [],
    confirmAllKeywords: options.confirmedAddedKeywords === true,
    confirmedMetricBulletIds: options.confirmedMetricBulletIds || [],
    confirmAllMetrics: options.confirmedAddedMetrics === true,
    editedBulletIds: options.editedBulletIds || [],
    confirmedNewAddedBulletIds: options.confirmedNewAddedBulletIds || [],
    confirmAllNewAdded: options.confirmedAddedBullets === true,
    confirmationRecords: options.confirmationRecords || [],
    candidateKey: options.candidateKey || null,
  })
  const {
    gatedBullets, excluded: gateExcluded,
    blockedWovenSkills, blockedSectionMetrics,
  } = gate
  if (gateExcluded.length > 0) {
    console.warn(`[DocxResumeService][DefaultAllowGate] Held back ${gateExcluded.length} senseless/undeclared/new-added bullet(s) from DOCX (disclosed, not a confirm block)`)
  }
  const confirmationGate = {
    policy: gate.policy,
    excluded: gateExcluded,
    defaultAllowed: gate.defaultAllowed,
    blockedSenseless: gate.blockedSenseless,
    prepDocEntries: gate.prepDocEntries,
    blockedWovenSkills,
    blockedSectionMetrics: blockedSectionMetrics || [],
    // Deprecated aliases: now mean blocked-senseless strip lists.
    unconfirmedWovenSkills: blockedWovenSkills,
    unconfirmedSectionMetrics: blockedSectionMetrics || [],
  }

  // A blocked senseless woven skill must not survive anywhere else
  // either: the writer may have copied it into categorizedSkills /
  // Technical Skills, the rewritten summary, the headline, or
  // pre-upgraded experience bullets before this gate runs. Strip
  // exactly the blocked skills (default-allowed ones stay; a marked
  // "(In-Progress)" entry is an honest label and stays). Variants —
  // "Data Visualization (Advanced)", "data-visualization", {name}
  // objects, nested lists — are the same claim and strip too.
  const blockedWoven = new Set(blockedWovenSkills)
  let canonicalForDocx = canonicalResume
  if (blockedWoven.size > 0 || (blockedSectionMetrics || []).length > 0) {
    canonicalForDocx = JSON.parse(JSON.stringify(canonicalResume || {}))
    const entryIsBlocked = (entry) => {
      const name = String(typeof entry === 'string' ? entry : (entry?.name || entry?.skill || ''))
      if (!name || isMarkedInProgress(name)) return false
      const key = normalizeSkillKey(name.replace(/\s*\([^)]*\)\s*$/, ''))
      return blockedWoven.has(key) ||
        [...blockedWoven].some((kw) => normalizeSkillKey(name).includes(kw))
    }
    const stripSkillList = (skills) => {
      if (Array.isArray(skills)) {
        return skills
          .map((e) => (Array.isArray(e) ? stripSkillList(e) : e))
          .filter((e) => Array.isArray(e) ? e.length > 0 : !entryIsBlocked(e))
      }
      if (skills && typeof skills === 'object') {
        return Object.fromEntries(Object.entries(skills)
          .map(([cat, list]) => [cat, stripSkillList(Array.isArray(list) ? list : [list])])
          .filter(([, list]) => list.length > 0))
      }
      return skills
    }
    for (const field of ['skills', 'categorizedSkills', 'technicalSkills']) {
      if (canonicalForDocx[field]) canonicalForDocx[field] = stripSkillList(canonicalForDocx[field])
    }
    const stripText = (text) => {
      let out = String(text || '')
      for (const kw of blockedWoven) out = stripSkillPhrase(out, kw)
      return out
    }
    for (const field of ['summary', 'headline', 'title', 'originalHeadline']) {
      if (canonicalForDocx[field]) canonicalForDocx[field] = stripText(canonicalForDocx[field])
    }
    if (canonicalForDocx.candidate?.headline) {
      canonicalForDocx.candidate.headline = stripText(canonicalForDocx.candidate.headline)
    }
    if (canonicalForDocx.candidate?.title) {
      canonicalForDocx.candidate.title = stripText(canonicalForDocx.candidate.title)
    }
    for (const section of ['experiences', 'experience', 'projects']) {
      for (const item of (Array.isArray(canonicalForDocx[section]) ? canonicalForDocx[section] : [])) {
        if (Array.isArray(item?.bullets)) {
          item.bullets = item.bullets.map((b) => (typeof b === 'string'
            ? stripText(b)
            : (b && typeof b === 'object' ? { ...b, text: stripText(b.text || '') } : b)))
        }
      }
    }
    // Blocked undeclared section metrics in summary/headline strip the
    // same way bullet metrics do; if stripping is not clean, the
    // sentence carrying the number goes (fail closed, never render it).
    for (const { location, metrics } of (blockedSectionMetrics || [])) {
      if (location === 'experience') {
        for (const section of ['experiences', 'experience', 'projects']) {
          for (const item of (Array.isArray(canonicalForDocx[section]) ? canonicalForDocx[section] : [])) {
            if (Array.isArray(item?.bullets)) {
              item.bullets = item.bullets.map((b) => {
                const txt = typeof b === 'string' ? b : (b?.text || '')
                const stripped = stripSuggestedMetrics(txt, metrics)
                const clean = stripped !== null ? stripped : txt
                  .split(/(?<=[.!?])\s+/)
                  .filter((sentence) => stripSuggestedMetrics(sentence, metrics) !== null)
                  .join(' ')
                return typeof b === 'string' ? clean : { ...b, text: clean }
              })
            }
          }
        }
        continue
      }
      const fields = location === 'summary' ? ['summary'] : ['headline', 'title', 'originalHeadline']
      for (const field of fields) {
        if (!canonicalForDocx[field]) continue
        const stripped = stripSuggestedMetrics(canonicalForDocx[field], metrics)
        canonicalForDocx[field] = stripped !== null ? stripped : String(canonicalForDocx[field])
          .split(/(?<=[.!?])\s+/)
          .filter((sentence) => stripSuggestedMetrics(sentence, metrics) !== null &&
            !metrics.some((m) => sentence.toLowerCase().includes(String(m).toLowerCase().replace(/\s+/g, '')) ||
              sentence.includes(String(m))))
          .join(' ')
      }
    }
  }

  // 1. Sanitize & Apply Rewrites by ID + Natural Keyword Injection
  const { sanitizedResume, warnings, appliedKeywords, pendingKeywords } = sanitizeAndValidateResume(
    canonicalForDocx,
    gatedBullets,
    jdKeywords
  )

  // Two-lane wiring (prefinal-C, 23 Dec 2026 IST): the polish lane's
  // grammar/tense/summary/headline fixes reach the production DOCX only
  // when this flag is ON. Default OFF — production
  // behaviour does not change at all until Aditya turns the flag on.
  // Even with the flag on, if polish fails the original sanitized resume
  // is rendered (fail-open, DOCX never stops).
  if (options.polishLane === true || process.env.RESUME_POLISH_LANE === 'on') {
    try {
      const flattenSkills = (src) => {
        if (Array.isArray(src)) return src.flatMap((e) =>
          typeof e === 'string' ? [e] : (e?.name ? [e.name] : flattenSkills(e?.skills || [])))
        if (src && typeof src === 'object') return Object.values(src).flatMap(flattenSkills)
        return []
      }
      const claimedSkills = [
        ...flattenSkills(canonicalForDocx?.skills),
        ...flattenSkills(canonicalForDocx?.categorizedSkills),
        ...flattenSkills(canonicalForDocx?.technicalSkills),
      ]
      const jdDemandedSkills = (jdKeywords || []).map((k) =>
        typeof k === 'string' ? k : (k?.skill || k?.name || k?.label || '')).filter(Boolean)
      const polished = polishResume(sanitizedResume, { claimedSkills, jdDemandedSkills,
        confirmedSkills: options.confirmedSkills || canonicalForDocx?.confirmedSkills || [] })
      if (polished?.resume && typeof polished.resume === 'object') {
        for (const key of Object.keys(sanitizedResume)) delete sanitizedResume[key]
        Object.assign(sanitizedResume, polished.resume)
        warnings.push(`polish lane applied (${(polished.changes || []).length} changes)`)
        if (polished.prepVerify?.length) warnings.push(`prep-verify: ${polished.prepVerify.length} unconfirmed JD skills did not go into the wall`)
      }
    } catch (err) {
      warnings.push(`polish lane skipped (fail-open): ${err?.message || err}`)
    }
  }

  // Re-attach model-chosen emphasisSpans: sanitize flattens bullets to
  // strings, which would drop the weaver's spans before either renderer
  // sees them. Sources: canonical exp/project bullet objects (weaver
  // tailoredExperiences land there) + gated bulletAudit entries. A span
  // only re-attaches if it is still an exact substring of the sanitized
  // bullet text — otherwise the bullet renders plain, never fuzzy-bold.
  {
    const normBullet = (t) => String(t || '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim().toLowerCase().replace(/[.!?]$/, '')
    const spanSources = []
    for (const section of ['experiences', 'experience', 'projects']) {
      for (const item of (Array.isArray(canonicalForDocx?.[section]) ? canonicalForDocx[section] : [])) {
        for (const b of (Array.isArray(item?.bullets) ? item.bullets : [])) {
          if (b && typeof b === 'object' && Array.isArray(b.emphasisSpans) && b.emphasisSpans.length > 0) {
            spanSources.push({ key: normBullet(b.text), spans: b.emphasisSpans })
          }
        }
      }
    }
    for (const b of gatedBullets || []) {
      if (Array.isArray(b?.emphasisSpans) && b.emphasisSpans.length > 0) {
        spanSources.push({
          key: normBullet(b.rewrittenText || b.rewritten || b.rewrite || b.readyToUseRewrite || b.text),
          spans: b.emphasisSpans,
        })
      }
    }
    if (spanSources.length > 0) {
      for (const section of ['experiences', 'projects']) {
        for (const item of (Array.isArray(sanitizedResume[section]) ? sanitizedResume[section] : [])) {
          if (!Array.isArray(item?.bullets)) continue
          item.bullets = item.bullets.map((b) => {
            const text = typeof b === 'string' ? b : (b?.text || '')
            if (!text || (b && typeof b === 'object' && Array.isArray(b.emphasisSpans))) return b
            const key = normBullet(text)
            const src = spanSources.find((x) => x.key && (x.key === key ||
              (Math.min(x.key.length, key.length) >= 35 && (x.key.startsWith(key) || key.startsWith(x.key)))))
            if (!src) return b
            const spans = validateEmphasisSpans(text, src.spans)
            return spans.length > 0 ? { text, emphasisSpans: spans } : b
          })
        }
      }
    }
  }

  // Append confirmed NEW ADDED bullets onto their matching role or project (max 1 per target on fallback)
  const newAddedBullets = gatedBullets.filter(
    (b) => b?.isNewAdded && (b.rewrittenText || b.rewritten || b.rewrite || b.readyToUseRewrite)
  )
  const experiences = Array.isArray(sanitizedResume.experiences) ? sanitizedResume.experiences : []
  const projects = Array.isArray(sanitizedResume.projects) ? sanitizedResume.projects : []
  if (newAddedBullets.length > 0 && (experiences.length > 0 || projects.length > 0)) {
    const usedTargets = new Set()
    const matchText = (a, b) => Boolean(a && b && (a.includes(b) || b.includes(a)))

    for (const nb of newAddedBullets) {
      const nbText = (nb.rewrittenText || nb.rewritten || nb.rewrite || nb.readyToUseRewrite).trim()
      const bId = String(nb.bulletId || '').trim()
      const projIdMatch = /^(?:proj|projects)_(\d+)/i.exec(bId)
      const expIdMatch = /^(?:exp|experience)_(\d+)/i.exec(bId)
      const nbCompany = String(nb.company || nb.projectTitle || nb.projectName || '').trim().toLowerCase()
      const isProjectSection =
        nb.section === 'projects' ||
        Boolean(projIdMatch) ||
        (!expIdMatch && nbCompany && projects.some((p) => matchText(String(p?.title || p?.name || '').toLowerCase(), nbCompany)))

      let target = null
      if (projIdMatch && projects[Number(projIdMatch[1])]) {
        target = projects[Number(projIdMatch[1])]
      } else if (expIdMatch && experiences[Number(expIdMatch[1])]) {
        target = experiences[Number(expIdMatch[1])]
      } else if (isProjectSection && nbCompany) {
        target = projects.find((p) => matchText(String(p?.title || p?.name || '').toLowerCase(), nbCompany)) || null
      } else if (nbCompany) {
        target = experiences.find((e) => matchText(String(e?.company || '').toLowerCase(), nbCompany)) || null
      }

      if (!target) {
        const pool = isProjectSection && projects.length > 0
          ? projects
          : (experiences.length > 0 ? experiences : projects)
        const sortedPool = [...pool].sort((a, b) => {
          const usedDiff = (usedTargets.has(a) ? 1 : 0) - (usedTargets.has(b) ? 1 : 0)
          if (usedDiff !== 0) return usedDiff
          const aLen = Array.isArray(a?.bullets) ? a.bullets.length : 0
          const bLen = Array.isArray(b?.bullets) ? b.bullets.length : 0
          return aLen - bLen
        })
        target = sortedPool[0] || null
      }

      if (target) {
        target.bullets = Array.isArray(target.bullets) ? target.bullets : []
        if (!target.bullets.some((eb) => (typeof eb === 'string' ? eb : eb?.text || '').toLowerCase() === nbText.toLowerCase())) {
          const nbSpans = validateEmphasisSpans(nbText, nb.emphasisSpans)
          target.bullets.push(nbSpans.length > 0 ? { text: nbText, emphasisSpans: nbSpans } : nbText)
          usedTargets.add(target)
        }
      }
    }
  }

  // 2. Render 100% of roles, bullets (including NEW ADDED), projects, categorized skills, education, and certifications (tight executive spacing)
  const tenseWarnings = []
  const config = { tightMargin: false, tightFont: false, tightSpacing: false, shortenSummary: false, prioritizeBullets: false, tenseWarnings,
    // Section order variant flag (27 Dec): explicit option > resume
    // field > env > default proof-first (resolver in buildDocxModel).
    sectionOrderVariant: options.sectionOrderVariant ?? canonicalResume?.sectionOrderVariant ?? null }
  const resolvedSectionOrder = resolveSectionOrderVariant({
    variant: config.sectionOrderVariant, resume: sanitizedResume })
  // The Python fallback renderer must get the same variant too (both renderers
  // give one order), and the contact header gate goes into the report result.
  sanitizedResume.sectionOrderVariant = resolvedSectionOrder.variant
  sanitizedResume.sectionOrder = resolvedSectionOrder.order.filter((x) => x !== 'summary')
  // Round6 six-resume visual (full content, current renderer):
  // 3/6 spilled to a near-empty page 3 (Alekya 36 words, Sahil 141,
  // Sanjana 50 on page 3) and nothing tightened — pages were only
  // measured/reported. Fit loop: normal -> tight spacing/margin ->
  // +1.05 line spacing. Body stays 10pt, no content/bullet/skill is
  // ever dropped to fit (USP up); still >2 after tightest renders
  // tightest + a disclosed warning instead of silent spill.
  const fitAttempts = [
    {},
    { tightSpacing: true, tightMargin: true },
    { tightSpacing: true, tightMargin: true, lineSpacing: 252 },
    { tightSpacing: true, tightMargin: true, lineSpacing: 240 }, // single spacing, last readable step
  ]
  let bestBuffer = null
  let fitPages = null
  let fitMeasured = null
  let fitAttempt = 0
  for (let i = 0; i < fitAttempts.length; i++) {
    Object.assign(config, { tightSpacing: false, tightMargin: false, lineSpacing: 264 }, fitAttempts[i])
    config.contactHeaderReport = {}
    const doc = buildDocxModel(sanitizedResume, config)
    bestBuffer = await Packer.toBuffer(doc)
    fitAttempt = i
    fitMeasured = await measurePageCountAsync(bestBuffer)
    fitPages = fitMeasured !== null ? fitMeasured : estimateHeightBudget(sanitizedResume, config)
    if (fitPages <= 2) break
  }
  if (fitPages > 2) {
    warnings.push({ type: 'pages_over_2', pages: fitPages, detail: 'Resume renders over 2 pages even at tightest readable spacing; no content was dropped. Writer/admin should trim bullets.' })
  }

  const totalInputBullets =
    (sanitizedResume.experiences || []).reduce((acc, e) => acc + (Array.isArray(e?.bullets) ? e.bullets.length : 0), 0) +
    (sanitizedResume.projects || []).reduce((acc, p) => acc + (Array.isArray(p?.bullets) ? p.bullets.length : 0), 0)
  const totalRenderedBullets = totalInputBullets
  const renderedSections = [
    (sanitizedResume.skills && (Array.isArray(sanitizedResume.skills) ? sanitizedResume.skills.length > 0 : Object.keys(sanitizedResume.skills).length > 0)) ? 'skills' : null,
    (sanitizedResume.experiences || []).length > 0 ? 'exp' : null,
    (sanitizedResume.projects || []).length > 0 ? 'proj' : null,
    (sanitizedResume.education || []).length > 0 ? 'edu' : null,
    (sanitizedResume.certifications || []).length > 0 ? 'cert' : null,
    (sanitizedResume.achievements || []).length > 0 ? 'achievements' : null,
    (sanitizedResume.languages || []).length > 0 ? 'languages' : null,
    (sanitizedResume.links || []).length > 0 ? 'links' : null,
  ].filter(Boolean)

  const boldSpans = getRenderedEmphasisSpans()
  console.log(`[DocxResumeService] inputBullets=${totalInputBullets} renderedBullets=${totalRenderedBullets} boldSpansRendered=${boldSpans.length} sections=[${renderedSections.join(',')}]`)

  if (tenseWarnings.length > 0) warnings.push(...tenseWarnings)
  const finalPages = fitPages
  const fitMode = fitMeasured !== null ? 'measured' : 'estimated'

  if (!bestBuffer || bestBuffer.length === 0 || bestBuffer[0] !== 0x50 || bestBuffer[1] !== 0x4b) {
    try {
      const pyBuf = await generateDocxViaPython(sanitizedResume)
      return {
        buffer: pyBuf,
        pages: finalPages,
        mode: fitMode,
        warnings,
        appliedKeywords,
        pendingKeywords,
        totalInputBullets,
        totalRenderedBullets,
        renderedSections,
        sectionOrderVariant: resolvedSectionOrder.variant,
        sectionOrder: [...resolvedSectionOrder.order],
        contactHeader: config.contactHeaderReport,
        boldSpansRendered: boldSpans.length,
        boldSpans,
        fitAttempt,
        confirmationGate,
      }
    } catch (pyErr) {
      console.warn('Python DOCX fallback failed:', pyErr.message)
    }
  }

  return {
    buffer: bestBuffer,
    pages: finalPages,
    mode: fitMode,
    warnings,
    appliedKeywords,
    pendingKeywords,
    totalInputBullets,
    totalRenderedBullets,
    renderedSections,
    sectionOrderVariant: resolvedSectionOrder.variant,
    sectionOrder: [...resolvedSectionOrder.order],
    contactHeader: config.contactHeaderReport,
    boldSpansRendered: boldSpans.length,
    boldSpans,
    fitAttempt,
    confirmationGate,
  }
}

/**
 * Generates an on-demand .docx Buffer directly from a User document's stored canonicalResume JSON.
 * @param {Object} user - User document (or lean object)
 * @param {'updated'|'original'} [version='updated']
 * @returns {Promise<{ buffer: Buffer, filename: string, version: string }>}
 */
export async function buildCandidateResumeDocx(user, version = 'updated', opts = {}) {
  const safeVersion = String(version || 'updated').toLowerCase() === 'original' ? 'original' : 'updated'
  const ra = user?.aiReport?.resume_agent || user?.resume_agent || {}
  const rawCanonical =
    safeVersion === 'original'
      ? (user?.resumeJson || ra.canonicalResume)
      : (ra.canonicalResume || user?.resumeJson)

  if (!rawCanonical || typeof rawCanonical !== 'object') {
    throw new Error('No canonical resume JSON available for on-demand .docx generation.')
  }

  const canonical = JSON.parse(JSON.stringify(rawCanonical))
  // Pristine original for the confirmation gate: summary/skills below
  // absorb writer claims, so proof must be judged against this copy.
  const originalCanonical = JSON.parse(JSON.stringify(rawCanonical))
  const candidateName = String(
    canonical.candidate_name ||
    canonical.candidate?.name ||
    canonical.name ||
    user?.answers?.name ||
    user?.email?.split('@')[0] ||
    'Candidate'
  ).replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '_').slice(0, 60) || 'Candidate' // Round14: 100k-char naam = header-too-large crash class

  if (safeVersion === 'original') {
    const built = await buildAtsTailoredDocx(canonical, [], [], { sectionOrderVariant: opts.sectionOrderVariant ?? null, originalCanonicalResume: originalCanonical }) // Round6: original download was stripping its own metrics/summary (gate had no pristine original)
    return {
      buffer: built.buffer,
      filename: `${candidateName}_Original_Resume.docx`,
      version: 'original',
    }
  }

  // Updated version: read canonical shippedReport / shippedResume FIRST,
  // with backward-compatible fallback for older stored reports.
  const shipped = user?.aiReport?.shippedReport || ra.shippedResume || null
  const rewrittenSummary =
    shipped?.summary ||
    ra.summaryOptimization?.shippedSummary ||
    ra.summaryOptimization?.rewrittenSummary ||
    ra.executiveSummaryRewrite ||
    ra.dashboard?.summaryOptimization?.shippedSummary ||
    ra.dashboard?.summaryOptimization?.rewrittenSummary ||
    user?.aiReport?.summaryOptimization?.shippedSummary ||
    user?.aiReport?.summaryOptimization?.rewrittenSummary ||
    user?.aiReport?.executiveSummaryRewrite ||
    null
  if (rewrittenSummary) {
    canonical.summary = rewrittenSummary
  }

  // One source with web/PDF: canonical shipped bullets / merged final list.
  const mergedBullets = (Array.isArray(shipped?.bullets) && shipped.bullets.length)
    ? shipped.bullets
    : finalBulletList(user?.aiReport || { resume_agent: ra })
  const bulletAudit = mergedBullets.length ? mergedBullets
    : (ra.dashboard?.bulletAudit || ra.bulletAudit || ra.bulletRewrites || [])
  const missingList = ra.keywordAlignment?.missingKeywords || ra.keywordAlignment?.missingFromResume || []
  const jdKeywords = missingList
    .map((kw) => ({
      keyword: typeof kw === 'string' ? kw : (kw?.keyword || kw?.name || ''),
      count: 1,
    }))
    .filter((k) => k.keyword)

  // Audit records (admin + system_default) ride along for provenance;
  // the gate itself re-checks sense, records unlock nothing.
  const confirmationRecords =
    user?.aiReport?.confirmationRecords ||
    user?.assessmentReport?.resume_agent?.confirmationRecords ||
    ra.confirmationRecords ||
    []
  const candidateKey = String(user?._id || user?.id || user?.email || '') || null

  // Sense-based woven skills go into Technical Skills by default
  // (disclosed); senseless ones are stripped by the gate below even
  // if categorizedSkills smuggled them in. Stored bullet flags carry
  // no provenance and unlock nothing (critic round 22 Dec 2026).
  const disclosure = classifyConfirmations({
    bulletAudit,
    jdKeywords,
    canonicalResume: originalCanonical,
    workingCanonicalResume: canonical,
    originalCanonicalResume: originalCanonical,
    confirmationRecords,
    candidateKey,
  })
  const defaultAllowedSkillKeys = new Set(disclosure.defaultAllowedSkills)
  const wovenBulletKeywords = bulletAudit
    .flatMap((b) => (Array.isArray(b?.addedKeywords) ? b.addedKeywords : [])
      .filter((kw) => defaultAllowedSkillKeys.has(normalizeSkillKey(kw))))
    .filter(Boolean)
  const shippedWall = shipped?.skillsWall && typeof shipped.skillsWall === 'object' && !Array.isArray(shipped.skillsWall) && Object.keys(shipped.skillsWall).length > 0
    ? shipped.skillsWall
    : null
  if (shippedWall) {
    canonical.skills = shippedWall
  } else if (ra.categorizedSkills && typeof ra.categorizedSkills === 'object' && !Array.isArray(ra.categorizedSkills)) {
    canonical.skills = ra.categorizedSkills
  } else if (wovenBulletKeywords.length > 0 && Array.isArray(canonical.skills)) {
    canonical.skills = Array.from(new Set([...canonical.skills, ...wovenBulletKeywords]))
  }

  const built = await buildAtsTailoredDocx(canonical, bulletAudit, jdKeywords, {
    confirmationRecords,
    candidateKey,
    originalCanonicalResume: originalCanonical,
    sectionOrderVariant: opts.sectionOrderVariant ?? null,
  })
  return {
    buffer: built.buffer,
    filename: `${candidateName}_Updated_ATS_Resume.docx`,
    version: 'updated',
  }
}

export { determineSkillBucket, normalizeEducationItem }
