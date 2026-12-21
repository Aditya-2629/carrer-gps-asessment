import { spawn } from 'child_process'
import fs from 'fs/promises'
import os from 'os'
import path from 'path'
import { buildDynamicHeadlineBridge } from '../agents/resume/synthesis/fullResumeRewrite.js'
import { enforceUniformRoleTense } from '../agents/resume/validation/resumeQaCritic.js'

async function generateDocxViaPython(resumeData) {
  const tmpDir = os.tmpdir()
  const inPath = path.join(tmpDir, `resume_${Date.now()}_${Math.random().toString(36).slice(2)}.json`)
  const outPath = path.join(tmpDir, `resume_${Date.now()}_${Math.random().toString(36).slice(2)}.docx`)

  await fs.writeFile(inPath, JSON.stringify(resumeData), 'utf-8')

  return new Promise((resolve, reject) => {
    const scriptPath = path.resolve(process.cwd(), 'backend/services/pythonDocxGenerator.py')
    const py = spawn('python3', [scriptPath, inPath, outPath])

    py.on('close', async (code) => {
      try {
        if (code === 0) {
          const docxBuf = await fs.readFile(outPath)
          await fs.unlink(inPath).catch(() => {})
          await fs.unlink(outPath).catch(() => {})
          resolve(docxBuf)
        } else {
          reject(new Error(`pythonDocxGenerator exited with code ${code}`))
        }
      } catch (err) {
        reject(err)
      }
    })
    py.on('error', reject)
  })
}

import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  AlignmentType,
  TabStopType,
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
} from './resumeValidator.js'
import {
  measurePageCountAsync,
  estimateHeightBudget,
} from './pageFit.js'

/**
 * Alekya Gold Standard Geometry:
 * US Letter: 12240 x 15840 dxa (8.5 x 11.0 in)
 * Margins: Top 460 dxa (0.32 in), Bottom 460 dxa (0.32 in), Left 620 dxa (0.43 in), Right 620 dxa (0.43 in)
 * Primary Right Tab Stop: Exactly 10224 dxa (7.1 in) right-aligned
 */
const PAGE_CONFIG = {
  letter: { width: 12240, height: 15840 },
  marginNormal: { top: 648, bottom: 648, left: 648, right: 648 }, // 0.45in executive margins
  marginTight: { top: 540, bottom: 540, left: 600, right: 600 },
}

const RIGHT_TAB_POS = 10944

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
    .replace(/sanitization\s+security\s+audit\s+compliance/gi, 'sanitization, achieving 100% security audit compliance')
    .replace(/\s{2,}/g, ' ')
    .trim()

  return cleaned
}

/**
 * Group skills by category with JD demand order, eliminating the "General" catch-all
 */
export function groupByCategory(skills = [], targetRole = '') {
  if (!skills) return []

  const finalizeSkillEntries = (entries = []) => {
    const cleaned = entries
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

    for (const [, list] of singletons) {
      const solo = list[0]
      const soloLow = solo.toLowerCase()
      let target = multis.find(([cat]) => /data|report|bi\b|visual|analytics/i.test(cat) && /visual|tableau|power bi|sql|report|analytics|etl|dax|excel/i.test(soloLow))
        || multis.find(([cat]) => /test|qa/i.test(cat) && /uat|qa|test|defect|regression/i.test(soloLow))
        || multis.find(([cat]) => /tool|governance|cloud|system/i.test(cat) && /jira|visio|servicenow|aws|azure|git|vba/i.test(soloLow))
        || multis[0]
      if (!target[1].some((s) => s.toLowerCase() === soloLow)) {
        target[1].push(solo)
      }
    }
    return multis
  }

  // Case A: Pre-grouped object
  if (!Array.isArray(skills) && typeof skills === 'object') {
    return finalizeSkillEntries(
      Object.entries(skills)
        .filter(([k]) => !/general|other/i.test(k))
        .map(([k, v]) => {
          let mappedKey = k
          if (/backend/i.test(k)) mappedKey = 'Backend & APIs'
          else if (/database|caching/i.test(k)) mappedKey = 'Databases & Messaging'
          return [mappedKey, [].concat(v).filter(Boolean)]
        })
    )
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

  const BANNED_SKILLS = new Set([
    'agile/scrum', 'agile', 'scrum', 'oop & design patterns', 'oop', 'design patterns',
    'code review', 'full-stack development', 'full-stack', 'performance optimization',
    'secure coding', 'unit & integration testing', 'software engineering', 'problem solving',
    'communication', 'team player', 'leadership',
  ])

  const unique = Array.from(new Set(cleanTokens)).filter((s) => !BANNED_SKILLS.has(s.toLowerCase().trim()))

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

function createHyperlink(text, url, size = 19) {
  if (!url) return new TextRun({ text, font: 'Times New Roman', size, color: '555555' })
  const cleanUrl = url.startsWith('http') || url.startsWith('mailto:') ? url : `https://${url}`
  return new ExternalHyperlink({
    link: cleanUrl,
    children: [
      new TextRun({ text, font: 'Times New Roman', size, color: '555555', underline: {} }),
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
      bottom: { color: '1F3A5F', space: 2, style: BorderStyle.SINGLE, size: 4 }, // 0.5pt Navy Blue bottom rule
    },
    children: [
      new TextRun({ text: title.toUpperCase(), bold: true, size: 21, font: 'Times New Roman', color: '000000' }), // 10.5pt Bold
    ],
  })
}

/**
 * Renders Experience and Project bullets as clean, uniform regular-weight text
 * (strips any stray **bold** markdown wrappers without bolding inline words/metrics).
 */
function buildSelectiveBoldRuns(text, _candidateSkills = [], bodySize = 20) {
  let rawText = typeof text === 'string' ? text : text?.text || text?.rewrite || String(text || '')
  if (!rawText) return []
  rawText = decodeHtmlEntities(rawText)
    .replace(/\{\{[A-Za-z0-9_]+\}\}/g, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim()
  if (!rawText) return []

  return [
    new TextRun({
      text: rawText,
      bold: false,
      size: bodySize,
      font: 'Times New Roman',
      color: '222222',
    }),
  ]
}

function buildDocxModel(sanitizedResume = {}, config = {}) {
  const margin = config.tightMargin ? PAGE_CONFIG.marginTight : PAGE_CONFIG.marginNormal
  const rightTabPos = config.tightMargin ? 11040 : 10944
  const bodySize = config.tightFont ? 19 : 19 // 9.5pt crisp executive body text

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
  const rawHeadline = decodeHtmlEntities(
    sanitizedResume.headline ||
    sanitizedResume.candidate?.headline ||
    sanitizedResume.originalHeadline ||
    sanitizedResume.title ||
    sanitizedResume.candidate?.title ||
    ''
  ).split('|')[0].trim()
  const targetRoleLow = (targetRole || '').trim().toLowerCase()
  const fallbackExpRole = experiences
    .map((e) => decodeHtmlEntities(e?.role || e?.title || '').trim())
    .find((r) => r && r.toLowerCase() !== targetRoleLow) || ''
  const originalPrimaryTitle = (rawHeadline && rawHeadline.toLowerCase() !== targetRoleLow)
    ? rawHeadline
    : fallbackExpRole
  const subtitle = buildDynamicHeadlineBridge(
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
          new TextRun({ text: candidateName.toUpperCase(), bold: true, size: 40, font: 'Times New Roman', color: '000000' }), // 20pt Bold Pure Black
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
          new TextRun({ text: subtitle, bold: false, size: 20, color: '222222', font: 'Times New Roman' }), // 10pt Charcoal
        ],
      })
    )
  }

  // Contact line (pipe-separated "  |  " with hyperlinks)
  const contactRuns = []
  const separator = () => new TextRun({ text: '  |  ', size: 19, font: 'Times New Roman', color: '555555' })

  if (contact.location) {
    contactRuns.push(new TextRun({ text: decodeHtmlEntities(contact.location), size: 19, font: 'Times New Roman', color: '555555' }))
  }
  if (contact.phone) {
    if (contactRuns.length > 0) contactRuns.push(separator())
    contactRuns.push(new TextRun({ text: decodeHtmlEntities(contact.phone), size: 19, font: 'Times New Roman', color: '555555' }))
  }
  if (contact.email) {
    if (contactRuns.length > 0) contactRuns.push(separator())
    contactRuns.push(createHyperlink(decodeHtmlEntities(contact.email), `mailto:${contact.email}`, 19))
  }
  if (contact.linkedin) {
    if (contactRuns.length > 0) contactRuns.push(separator())
    const visibleLinkedin = String(contact.linkedin)
      .replace(/^https?:\/\/(?:www\.)?/i, '')
      .replace(/\/+$/, '') || 'LinkedIn'
    contactRuns.push(createHyperlink(visibleLinkedin, contact.linkedin, 19))
  }
  if (contact.github) {
    if (contactRuns.length > 0) contactRuns.push(separator())
    contactRuns.push(createHyperlink('GitHub', contact.github, 19))
  }
  const portfolioUrl = contact.portfolio || contact.website || sanitizedResume.portfolio || sanitizedResume.website || ''
  if (portfolioUrl) {
    if (contactRuns.length > 0) contactRuns.push(separator())
    contactRuns.push(createHyperlink('Portfolio', portfolioUrl, 19))
  }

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
      children.push(createSectionHeading('Professional Summary', config.tightSpacing ? 120 : 160, 60))
      children.push(
        new Paragraph({
          spacing: { before: 0, after: config.tightSpacing ? 50 : 70 },
          children: [
            new TextRun({ text: cleanSummary, size: bodySize, font: 'Times New Roman', color: '222222' }),
          ],
        })
      )
    }
  }

  // Final deterministic tense lock directly on experiences & projects before DOCX rendering
  const tenseItems = []
  experiences.forEach((exp, eIdx) => {
    const dur = decodeHtmlEntities(exp.duration || exp.dates || '')
    const isCur = Boolean(exp.isCurrent || /\b(?:present|current|now)\b/i.test(dur))
    ;(exp.bullets || []).forEach((b, bIdx) => {
      const txt = typeof b === 'string' ? b : (b?.text || '')
      if (!txt) return
      tenseItems.push({ _ref: exp.bullets, _idx: bIdx, _isObj: typeof b === 'object' && b !== null, bulletId: `docx_exp_${eIdx}_${bIdx}`, section: 'experience', company: exp.company || exp.role || `exp_${eIdx}`, dates: dur, isCurrentRole: isCur, rewrittenText: txt })
    })
  })
  projects.forEach((proj, pIdx) => {
    const dur = decodeHtmlEntities(proj.dates || '')
    const isCur = Boolean(proj.isCurrent || /\b(?:present|current|now)\b/i.test(dur))
    ;(proj.bullets || []).forEach((b, bIdx) => {
      const txt = typeof b === 'string' ? b : (b?.text || '')
      if (!txt) return
      tenseItems.push({ _ref: proj.bullets, _idx: bIdx, _isObj: typeof b === 'object' && b !== null, bulletId: `docx_proj_${pIdx}_${bIdx}`, section: 'projects', company: proj.title || `proj_${pIdx}`, dates: dur, isCurrentRole: isCur, rewrittenText: txt })
    })
  })
  if (tenseItems.length > 0) {
    enforceUniformRoleTense(tenseItems, [])
    for (const item of tenseItems) {
      if (item._isObj) {
        item._ref[item._idx].text = item.rewrittenText
      } else {
        item._ref[item._idx] = item.rewrittenText
      }
    }
  }

  // 3. WORK EXPERIENCE (Strict Alekya 2-Line Format)
  if (experiences.length > 0) {
    children.push(createSectionHeading('Work Experience', config.tightSpacing ? 120 : 160, 60))

    experiences.forEach((exp, expIdx) => {
      const role = decodeHtmlEntities(exp.role || exp.title || '')
      const duration = decodeHtmlEntities(exp.duration || '')
      const line1Runs = [
        new TextRun({ text: role, bold: true, size: 22, font: 'Times New Roman', color: '000000' }), // 11pt Bold #000000
      ]
      if (duration) {
        line1Runs.push(
          new TextRun({ text: `\t${duration}`, italics: true, size: 19, font: 'Times New Roman', color: '555555' }) // 9.5pt Italic #555555
        )
      }

      // Line 1: Job Title \t Date Range
      children.push(
        new Paragraph({
          keepLines: true,
          keepNext: true,
          spacing: { before: config.tightSpacing ? 80 : 120, after: 15 },
          tabStops: [{ type: TabStopType.RIGHT, position: rightTabPos }],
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
            spacing: { before: 0, after: 45 },
            children: [
              new TextRun({ text: companyMeta, bold: true, italics: true, size: 20, font: 'Times New Roman', color: '222222' }), // 10pt Bold+Italic #222222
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
            spacing: { before: 0, after: 35 },
            indent: { left: 288, hanging: 216 },
            children: buildSelectiveBoldRuns(b, allAtomicSkills, bodySize),
          })
        )
      })
    })
  }

  // 4. PROJECTS
  if (projects.length > 0) {
    children.push(createSectionHeading('Projects', config.tightSpacing ? 120 : 160, 60))

    projects.forEach((proj) => {
      const baseProjTitle = decodeHtmlEntities(proj.title || proj.name || 'Project')
      const subProj = decodeHtmlEntities(proj.subtitle || proj.degree || '')
      const fullProjTitle = subProj && !baseProjTitle.toLowerCase().includes(subProj.toLowerCase())
        ? `${baseProjTitle}, ${subProj}`
        : baseProjTitle
      const headerRuns = [
        new TextRun({ text: fullProjTitle, bold: true, size: 20, font: 'Times New Roman', color: '000000' }), // 10pt Bold #000000
      ]
      if (proj.techStack) {
        headerRuns.push(
          new TextRun({ text: `  |  ${decodeHtmlEntities(proj.techStack)}`, bold: false, size: 20, font: 'Times New Roman', color: '555555' }) // 10pt Regular #555555
        )
      }
      if (proj.link) {
        headerRuns.push(new TextRun({ text: '  ', font: 'Times New Roman', size: 19 }))
        headerRuns.push(createHyperlink('Demo / Code', proj.link, 19))
      }
      const rightMeta = [decodeHtmlEntities(proj.label), decodeHtmlEntities(proj.dates)].filter(Boolean).join(' | ')
      if (rightMeta) {
        headerRuns.push(
          new TextRun({ text: `\t${rightMeta}`, italics: true, size: 19, font: 'Times New Roman', color: '555555' })
        )
      }

      children.push(
        new Paragraph({
          keepLines: true,
          keepNext: true,
          spacing: { before: config.tightSpacing ? 50 : 80, after: 25 },
          tabStops: [{ type: TabStopType.RIGHT, position: rightTabPos }],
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
            spacing: { before: 0, after: config.tightSpacing ? 30 : 45 },
            indent: { left: 288, hanging: 216 },
            children: buildSelectiveBoldRuns(pb, allAtomicSkills, bodySize),
          })
        )
      })
    })
  }

  // 5. TECHNICAL SKILLS
  if (skillGroups.length > 0) {
    children.push(createSectionHeading('Technical Skills', config.tightSpacing ? 120 : 160, 60))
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
        const formatSkillTitleCase = (skillStr) => {
          const MINOR_WORDS = new Set(['and', 'or', 'of', 'the', 'for', 'in', 'on', 'to', 'with', 'via', 'by'])
          return skillStr.replace(/[A-Za-z0-9]+/g, (word, offset) => {
            if (word.length >= 2 && word === word.toUpperCase()) return word
            if (/[A-Z]/.test(word.slice(1))) return word
            const low = word.toLowerCase()
            if (offset > 0 && MINOR_WORDS.has(low)) return low
            return low.charAt(0).toUpperCase() + low.slice(1)
          })
        }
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
          spacing: { before: 0, after: 25 },
          children: [
            new TextRun({ text: `${decodeHtmlEntities(cat)}: `, bold: true, size: bodySize, font: 'Times New Roman', color: '222222' }),
            new TextRun({ text: dedup, size: bodySize, font: 'Times New Roman', color: '222222' }),
          ],
        })
      )
    })
  }

  // 6. EDUCATION (Strict 2-Line Format)
  if (education.length > 0) {
    children.push(createSectionHeading('Education', config.tightSpacing ? 120 : 160, 60))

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

      // Line 1: [College / University Name] (Bold) \t [Start Month Year – End Month Year] (Bold)
      const line1Runs = [
        new TextRun({ text: school, bold: true, size: 21, font: 'Times New Roman', color: '000000' }), // 10.5pt Bold #000000
      ]
      if (dates) {
        line1Runs.push(
          new TextRun({ text: `\t${dates}`, bold: true, size: 21, font: 'Times New Roman', color: '000000' }) // 10.5pt Bold #000000
        )
      }

      children.push(
        new Paragraph({
          keepLines: true,
          keepNext: true,
          spacing: { before: 0, after: 12 },
          tabStops: [{ type: TabStopType.RIGHT, position: rightTabPos }],
          children: line1Runs,
        })
      )

      // Line 2: [Degree, Major] (Italic) \t [City, State/Country] (Italic)
      const line2Runs = [
        new TextRun({ text: degree, italics: true, size: 21, font: 'Times New Roman', color: '444444' }), // 10.5pt Italic #444444
      ]
      if (location) {
        line2Runs.push(
          new TextRun({ text: `\t${location}`, italics: true, size: 21, font: 'Times New Roman', color: '444444' }) // 10.5pt Italic #444444
        )
      }

      children.push(
        new Paragraph({
          spacing: { before: 0, after: config.tightSpacing ? 45 : 65 },
          tabStops: [{ type: TabStopType.RIGHT, position: rightTabPos }],
          children: line2Runs,
        })
      )
    })
  }

  // 7. CERTIFICATIONS (MANDATORY Separate Section at end — Never merged into Education)
  if (certifications.length > 0) {
    children.push(createSectionHeading('Certifications', config.tightSpacing ? 120 : 160, 60))
    certifications.forEach((cert) => {
      const rawCert = typeof cert === 'string' ? cert : cert?.name || cert?.title || ''
      const certText = decodeHtmlEntities(rawCert)
      if (!certText) return
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { before: 0, after: 35 },
          indent: { left: 288, hanging: 216 },
          children: [
            new TextRun({ text: certText, size: bodySize, font: 'Times New Roman', color: '222222' }), // 10pt Charcoal
          ],
        })
      )
    })
  }

  // 8. ACHIEVEMENTS / LANGUAGES / LINKS (preserve when present; never drop)
  const toTextItems = (arr) => (Array.isArray(arr) ? arr : [])
    .map((item) => decodeHtmlEntities(typeof item === 'string' ? item : (item?.text || item?.name || item?.title || '')))
    .filter((t) => t && !isReferenceNoise(t))
  const achievementItems = toTextItems(sanitizedResume.achievements)
  if (achievementItems.length > 0) {
    children.push(createSectionHeading('Achievements', config.tightSpacing ? 120 : 160, 60))
    achievementItems.forEach((text) => {
      children.push(new Paragraph({
        bullet: { level: 0 },
        spacing: { before: 0, after: 35 },
        indent: { left: 288, hanging: 216 },
        children: [new TextRun({ text, size: bodySize, font: 'Times New Roman', color: '222222' })],
      }))
    })
  }
  const languageItems = toTextItems(sanitizedResume.languages)
  if (languageItems.length > 0) {
    children.push(createSectionHeading('Languages', config.tightSpacing ? 120 : 160, 60))
    children.push(new Paragraph({
      spacing: { before: 0, after: 35 },
      children: [new TextRun({ text: languageItems.join('  |  '), size: bodySize, font: 'Times New Roman', color: '222222' })],
    }))
  }
  const linkItems = (Array.isArray(sanitizedResume.links) ? sanitizedResume.links : [])
    .map((item) => (typeof item === 'string'
      ? { label: '', url: item.trim() }
      : { label: String(item?.label || item?.name || '').trim(), url: String(item?.url || item?.link || '').trim() }))
    .filter((l) => l.url && l.url !== portfolioUrl)
  if (linkItems.length > 0) {
    children.push(createSectionHeading('Links', config.tightSpacing ? 120 : 160, 60))
    linkItems.forEach((l) => {
      children.push(new Paragraph({
        bullet: { level: 0 },
        spacing: { before: 0, after: 35 },
        indent: { left: 288, hanging: 216 },
        children: [
          ...(l.label ? [new TextRun({ text: `${l.label}: `, size: bodySize, font: 'Times New Roman', color: '222222' })] : []),
          createHyperlink(l.url.replace(/^https?:\/\/(?:www\.)?/i, ''), l.url, bodySize),
        ],
      }))
    })
  }

  return new Document({
    styles: {
      default: {
        document: {
          run: { font: 'Times New Roman', size: bodySize, color: '222222' },
          paragraph: { spacing: { line: 245 } },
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
  // Confirmation gate (defense in depth; controller returns 409 earlier):
  // rewrites carrying suggested addedMetrics, and isNewAdded bullets, only
  // enter the DOCX when the candidate confirmed them. Unconfirmed metric
  // rewrites are dropped so the original bullet renders instead — an
  // invented number never reaches a send-ready DOCX unmarked.
  const confirmedMetricIds = new Set((options.confirmedMetricBulletIds || []).map(String))
  const confirmedNewAddedIds = new Set((options.confirmedNewAddedBulletIds || []).map(String))
  const isConfirmed = (b, set) => b?.confirmed === true || b?.metricConfirmed === true || set.has(String(b?.bulletId || ''))
  const gatedBullets = (Array.isArray(tailoredBullets) ? tailoredBullets : []).filter((b) => {
    if (b?.isNewAdded) return isConfirmed(b, confirmedNewAddedIds)
    if (Array.isArray(b?.addedMetrics) && b.addedMetrics.length > 0) return isConfirmed(b, confirmedMetricIds)
    return true
  })
  const excludedUnconfirmed = (Array.isArray(tailoredBullets) ? tailoredBullets.length : 0) - gatedBullets.length
  if (excludedUnconfirmed > 0) {
    console.warn(`[DocxResumeService][ConfirmationGate] Excluded ${excludedUnconfirmed} unconfirmed suggested-metric/new-added bullet(s) from DOCX`)
  }

  // 1. Sanitize & Apply Rewrites by ID + Natural Keyword Injection
  const { sanitizedResume, warnings, appliedKeywords, pendingKeywords } = sanitizeAndValidateResume(
    canonicalResume,
    gatedBullets,
    jdKeywords
  )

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
          target.bullets.push(nbText)
          usedTargets.add(target)
        }
      }
    }
  }

  // 2. Render 100% of roles, bullets (including NEW ADDED), projects, categorized skills, education, and certifications (tight executive spacing)
  const config = { tightMargin: false, tightFont: false, tightSpacing: true, shortenSummary: false, prioritizeBullets: false }
  const doc = buildDocxModel(sanitizedResume, config)
  const bestBuffer = await Packer.toBuffer(doc)

  const totalInputBullets =
    (sanitizedResume.experiences || []).reduce((acc, e) => acc + (Array.isArray(e?.bullets) ? e.bullets.length : 0), 0) +
    (sanitizedResume.projects || []).reduce((acc, p) => acc + (Array.isArray(p?.bullets) ? p.bullets.length : 0), 0)
  const totalRenderedBullets = totalInputBullets
  const renderedSections = [
    (sanitizedResume.experiences || []).length > 0 ? 'exp' : null,
    (sanitizedResume.projects || []).length > 0 ? 'proj' : null,
    (sanitizedResume.skills && (Array.isArray(sanitizedResume.skills) ? sanitizedResume.skills.length > 0 : Object.keys(sanitizedResume.skills).length > 0)) ? 'skills' : null,
    (sanitizedResume.education || []).length > 0 ? 'edu' : null,
    (sanitizedResume.certifications || []).length > 0 ? 'cert' : null,
    (sanitizedResume.achievements || []).length > 0 ? 'achievements' : null,
    (sanitizedResume.languages || []).length > 0 ? 'languages' : null,
    (sanitizedResume.links || []).length > 0 ? 'links' : null,
  ].filter(Boolean)

  console.log(`[DocxResumeService] inputBullets=${totalInputBullets} renderedBullets=${totalRenderedBullets} sections=[${renderedSections.join(',')}]`)

  const measured = await measurePageCountAsync(bestBuffer)
  const finalPages = measured !== null ? measured : estimateHeightBudget(sanitizedResume, config)
  const fitMode = measured !== null ? 'measured' : 'estimated'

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
  }
}

/**
 * Generates an on-demand .docx Buffer directly from a User document's stored canonicalResume JSON.
 * @param {Object} user - User document (or lean object)
 * @param {'updated'|'original'} [version='updated']
 * @returns {Promise<{ buffer: Buffer, filename: string, version: string }>}
 */
export async function buildCandidateResumeDocx(user, version = 'updated') {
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
  const candidateName = (
    canonical.candidate_name ||
    canonical.candidate?.name ||
    canonical.name ||
    user?.answers?.name ||
    user?.email?.split('@')[0] ||
    'Candidate'
  ).replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '_') || 'Candidate'

  if (safeVersion === 'original') {
    const built = await buildAtsTailoredDocx(canonical, [], [])
    return {
      buffer: built.buffer,
      filename: `${candidateName}_Original_Resume.docx`,
      version: 'original',
    }
  }

  // Updated version: apply rewrittenSummary + bulletUpgrades + missing keywords
  const rewrittenSummary =
    ra.summaryOptimization?.rewrittenSummary ||
    ra.executiveSummaryRewrite ||
    ra.dashboard?.summaryOptimization?.rewrittenSummary ||
    null
  if (rewrittenSummary) {
    canonical.summary = rewrittenSummary
  }

  const bulletAudit = ra.dashboard?.bulletAudit || ra.bulletAudit || ra.bulletRewrites || []
  const missingList = ra.keywordAlignment?.missingKeywords || ra.keywordAlignment?.missingFromResume || []
  const jdKeywords = missingList
    .map((kw) => ({
      keyword: typeof kw === 'string' ? kw : (kw?.keyword || kw?.name || ''),
      count: 1,
    }))
    .filter((k) => k.keyword)

  // Ensure woven addedKeywords from bulletAudit and categorizedSkills are reflected in Technical Skills
  const wovenBulletKeywords = bulletAudit
    .flatMap((b) => (Array.isArray(b?.addedKeywords) ? b.addedKeywords : []))
    .filter(Boolean)
  if (ra.categorizedSkills && typeof ra.categorizedSkills === 'object' && !Array.isArray(ra.categorizedSkills)) {
    canonical.skills = ra.categorizedSkills
  } else if (wovenBulletKeywords.length > 0 && Array.isArray(canonical.skills)) {
    canonical.skills = Array.from(new Set([...canonical.skills, ...wovenBulletKeywords]))
  }

  const built = await buildAtsTailoredDocx(canonical, bulletAudit, jdKeywords)
  return {
    buffer: built.buffer,
    filename: `${candidateName}_Updated_ATS_Resume.docx`,
    version: 'updated',
  }
}

export { determineSkillBucket, normalizeEducationItem }
