/**
 * Pre-computed Deterministic Signals — V2.5 Phase 1
 *
 * Computes deterministic signals directly before the LLM synthesis call:
 * 1. Per-bullet signals (wordCount, quantifiers, technology mentions from declared skills, outcome verbs, tool dump candidates)
 * 2. Document-level contact merge signal for summary_001
 * 3. Resume-level quantification rollup (totalBullets, quantifiedBullets, density)
 *
 * Injects structured facts into the prompt to fix issue-selection drift
 * without adding non-deterministic LLM hops.
 */

import {
  QUANTIFIER_PATTERNS,
  stripVersionNumbersForQuantifier,
  OUTCOME_VERBS_REGEX,
  CONTACT_PATTERNS,
  QUALITATIVE_OUTCOME_REGEX,
  WEAK_OPENER_REGEX,
  AI_BUZZWORDS_REGEX,
  IRREGULAR_PAST_VERBS,
  COMMON_PRESENT_VERBS,
  getVerbStem,
} from './patterns.js'
import { hasMetricNumber } from '../bulletEngine/metricNumber.js'
const s67=(v)=>typeof v==='string'?v:'' // Round67: array/object garbage asal text nahi


/**
 * Escapes regex special characters in a string
 */
function escapeRegex(str) {
  return s67(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Extracts a normalized dictionary of candidate-declared skills from skills_001 text
 * or canonical resume skills array.
 *
 * @param {string|Array<Object>} skillsInput - skills_001 text or canonical.skills
 * @returns {string[]} Array of unique declared skill names/phrases
 */
export function extractDeclaredSkillDictionary(skillsInput) {
  if (!skillsInput) return []

  const rawSkills = new Set()

  if (Array.isArray(skillsInput)) {
    // Array of skill objects: { id, name, category }
    for (const item of skillsInput) {
      if (!item) continue
      const name = typeof item === 'string' ? item : item.name || item.text || ''
      if (name) {
        // May contain category prefixes like "Languages: Python"
        const clean = name.includes(':') ? name.split(':')[1] : name
        clean.split(/[,;|]/).forEach((s) => {
          const trimmed = s.trim().replace(/^[-•*]\s*/, '')
          if (trimmed) rawSkills.add(trimmed)
        })
      }
    }
  } else if (typeof skillsInput === 'string') {
    // Plain text block of skills (e.g. from skills_001)
    const lines = skillsInput.split('\n')
    for (const line of lines) {
      if (!line.trim()) continue
      // If line has category prefix like "Backend & Cloud: Node.js, FastAPI..."
      const content = line.includes(':') ? line.split(':').slice(1).join(':') : line
      // Split by commas, semicolons, pipe
      const tokens = content.split(/[,;|]/)
      for (let token of tokens) {
        token = token.trim().replace(/^[-•*]\s*/, '')
        if (!token) continue
        // Extract parenthetical items: e.g. "Vector DBs (Pinecone, ChromaDB)" -> "Vector DBs", "Pinecone", "ChromaDB"
        const parenMatch = token.match(/^(.*?)\((.*?)\)$/)
        if (parenMatch) {
          const mainPart = parenMatch[1].trim()
          if (mainPart) rawSkills.add(mainPart)
          parenMatch[2].split(',').forEach((sub) => {
            const subTrimmed = sub.trim()
            if (subTrimmed) rawSkills.add(subTrimmed)
          })
        } else {
          rawSkills.add(token)
        }
      }
    }
  }

  // Filter out noise tokens and sort by length descending to match longest phrases first
  return Array.from(rawSkills)
    .filter((s) => s.length >= 2 && !/^(and|or|etc|with|in|for)$/i.test(s))
    .sort((a, b) => b.length - a.length)
}

/**
 * Computes deterministic signals for a single bullet.
 *
 * @param {string} bulletId - Unique bullet ID (e.g. 'exp_001_b01', 'proj_002_b01')
 * @param {string} text - Verbatim bullet text
 * @param {string[]} skillDictionary - Declared skills list
 * @param {Object} [options] - Additional context: { isCurrentRole, repetitiveVerbIssue, openingVerbCount }
 * @returns {Object} BulletSignals
 */
export function computeBulletSignals(bulletId, text = '', skillDictionary = [], options = {}) {
  const cleanText = s67(text).trim()
  const wordCount = cleanText ? cleanText.split(/\s+/).filter(Boolean).length : 0

  // 1. Quantifiers (version/year numbers stripped first — Lane B)
  const quantifierText = stripVersionNumbersForQuantifier(cleanText)
  const quantifierMatches = []
  for (const pattern of QUANTIFIER_PATTERNS) {
    // Clone regex with sticky/global index reset
    const regex = new RegExp(pattern.source, pattern.flags)
    let match
    while ((match = regex.exec(quantifierText)) !== null) {
      quantifierMatches.push(match[0].trim())
    }
  }
  const uniqueQuantifierMatches = Array.from(new Set(quantifierMatches))
  // Verify11: one density predicate (patterns stay as match detail).
  const hasQuantifier = hasMetricNumber(cleanText)

  // 2. Technology Mentions from Declared Skills Dictionary
  const technologyMentions = []
  for (const skill of (Array.isArray(skillDictionary)?skillDictionary:[])) {
    if (!s67(skill)) continue
    // Match skill as complete word or phrase
    const escaped = escapeRegex(skill)
    const regex = new RegExp(`(?:^|[^a-zA-Z0-9_#+.-])${escaped}(?:$|[^a-zA-Z0-9_#+.-])`, 'i')
    if (regex.test(cleanText)) {
      technologyMentions.push(skill)
    }
  }
  const uniqueTechnologies = Array.from(new Set(technologyMentions))
  const technologyCount = uniqueTechnologies.length

  // 3. Outcome Verbs & Qualitative Outcomes
  const hasOutcomeVerb = OUTCOME_VERBS_REGEX.test(cleanText)
  const hasQualitativeOutcome = QUALITATIVE_OUTCOME_REGEX.test(cleanText) || hasOutcomeVerb

  // 4. Tool Dump Candidate: technologyCount >= 3 AND hasOutcomeVerb === false AND hasQuantifier === false AND hasQualitativeOutcome === false
  const isToolDumpCandidate =
    technologyCount >= 3 && hasOutcomeVerb === false && hasQuantifier === false && hasQualitativeOutcome === false

  // 5. Opener & First Word Extraction (strip leading bullet points and CAR/STAR labels like "Action:", "Challenge:")
  const strippedText = cleanText
    .replace(/^[•\-*▪–—\s]+/, '')
    .replace(/^(?:Action|Challenge|Result|Context|Task|Situation|Impact)\s*[:\-–—]\s*/i, '')
  const openerMatch = strippedText.match(/^([A-Za-z]+)/)
  const openingWord = openerMatch ? openerMatch[1] : ''
  const openingVerbStem = getVerbStem(openingWord)

  // 6. Weak / Passive Opening Verbs
  const weakMatch = strippedText.match(WEAK_OPENER_REGEX)
  const weakVerbIssue = Boolean(weakMatch)
  const weakVerbMatch = weakMatch ? weakMatch[0].trim() : ''

  // 7. Gerund & Tense Issues
  const isCurrentRole = options.isCurrentRole === true // Round80
  let tenseIssue = null
  const isGerund = /^[A-Za-z]+ing$/i.test(openingWord)
  if (isGerund) {
    tenseIssue = 'gerund_opening'
  } else if (!isCurrentRole && openingWord) {
    const lowerWord = openingWord.toLowerCase()
    const isPastTense = lowerWord.endsWith('ed') || IRREGULAR_PAST_VERBS.has(lowerWord)
    if (!isPastTense && COMMON_PRESENT_VERBS.has(lowerWord)) {
      tenseIssue = 'wrong_tense'
    }
  }

  // 8. Repetitive Verb Issue
  const repetitiveVerbIssue = Boolean(options.repetitiveVerbIssue)
  const openingVerbCount = options.openingVerbCount || 1

  // 9. AI Buzzwords & Robotic Clichés
  const buzzwordMatchResult = cleanText.match(AI_BUZZWORDS_REGEX)
  const buzzwordIssue = Boolean(buzzwordMatchResult)
  const buzzwordMatch = buzzwordMatchResult ? buzzwordMatchResult[0].trim() : ''

  return {
    bulletId,
    parentId: options.parentId || null,
    wordCount,
    hasQuantifier,
    quantifierMatches: uniqueQuantifierMatches,
    technologyMentions: uniqueTechnologies,
    technologyCount,
    hasOutcomeVerb,
    hasQualitativeOutcome,
    isToolDumpCandidate,
    openingWord,
    openingVerbStem,
    weakVerbIssue,
    weakVerbMatch,
    tenseIssue,
    isCurrentRole,
    repetitiveVerbIssue,
    openingVerbCount,
    buzzwordIssue,
    buzzwordMatch,
  }
}

/**
 * Computes contact-merge signal for summary_001.
 *
 * @param {string} summaryText - Text of summary_001
 * @returns {Object} ContactMergeSignal
 */
export function computeContactMergeSignal(summaryText = '') {
  const text = s67(summaryText)
  const emailDetected = CONTACT_PATTERNS.email.test(text)
  const phoneDetected = CONTACT_PATTERNS.phone.test(text)

  // Strip email from text before testing URL to ensure email domain is not double-counted as URL
  const textWithoutEmail = emailDetected
    ? text.replace(new RegExp(CONTACT_PATTERNS.email.source, 'gi'), '')
    : text
  const urlDetected = CONTACT_PATTERNS.url.test(textWithoutEmail)

  const detectedCount =
    (emailDetected ? 1 : 0) + (phoneDetected ? 1 : 0) + (urlDetected ? 1 : 0)
  const isContactMerged = detectedCount >= 2 && text.length > 50

  return {
    section: 'summary',
    itemId: 'summary_001',
    bulletId: 'summary_001',
    emailDetected,
    phoneDetected,
    urlDetected,
    isContactMerged,
  }
}

/**
 * Computes resume-level quantification rollup.
 * Excludes summary and skills, counts experience + projects.
 *
 * @param {Array<Object>} bulletSignals - Array of BulletSignals for experience and project bullets
 * @returns {Object} QuantificationRollup
 */
export function computeQuantificationRollup(bulletSignals = []) {
  const totalBullets = bulletSignals.length
  const quantifiedBullets = bulletSignals.filter((b) => b.hasQuantifier).length
  const density = totalBullets > 0 ? Number((quantifiedBullets / totalBullets).toFixed(3)) : 0.0

  return {
    totalBullets,
    quantifiedBullets,
    unquantifiedBullets: totalBullets - quantifiedBullets,
    quantifiedPct: totalBullets ? Math.round((100 * quantifiedBullets) / totalBullets) : null,
    density,
    // Signals run on the original resume; shipped density is
    // canonicalNumbers (restamped at assembly/read).
    source: 'original_bullets_pre_rewrite',
  }
}

/**
 * Computes the complete pre-computed signal package from a canonical resume
 * or parsed resume object.
 *
 * @param {Object} resumeInput - Canonical resume object or parsed JSON with bullets
 * @returns {{ bulletSignals: Object<string, Object>, bulletSignalsList: Object[], contactMerge: Object, quantification: Object }}
 */
export function computePrecomputedSignals(resumeInput) {
  if (!resumeInput || typeof resumeInput !== 'object') {
    return {
      bulletSignals: {},
      bulletSignalsList: [],
      contactMerge: computeContactMergeSignal(''),
      quantification: computeQuantificationRollup([]),
    }
  }

  // 1. Extract Summary Text
  let summaryText = ''
  if (typeof resumeInput.summary_001 === 'string') {
    summaryText = resumeInput.summary_001
  } else if (resumeInput.summary) {
    summaryText = typeof resumeInput.summary === 'string' ? resumeInput.summary : resumeInput.summary.text || ''
  }

  // 2. Extract Declared Skills
  let skillsInput = null
  if (typeof resumeInput.skills_001 === 'string') {
    skillsInput = resumeInput.skills_001
  } else if (resumeInput.skills) {
    skillsInput = resumeInput.skills
  }
  const skillDictionary = extractDeclaredSkillDictionary(skillsInput)

  // 3. Extract Experience and Project Bullets
  const bulletEntries = [] // Array of { bulletId, text, isCurrentRole, parentId }

  // Case A: Canonical resume shape with experience[] and projects[]
  const rawExperiences =
    resumeInput?.experiences ||
    resumeInput?.experience ||
    resumeInput?.work_experience ||
    resumeInput?.workExperience ||
    []
  if (Array.isArray(rawExperiences)) {
    for (const exp of rawExperiences) {
      if (!exp || !Array.isArray(exp.bullets)) continue
      const isCurrent = exp.isCurrent === true || /present|current|now/i.test(exp.endDate || '') || /present|current|now/i.test(exp.dates || '')
      for (const b of exp.bullets) {
        if (!b || !b.text) continue
        const bulletId = b.id || `${exp.id}_b01`
        bulletEntries.push({ bulletId, text: b.text, isCurrentRole: isCurrent, parentId: exp.id || 'exp_001' })
      }
    }
  }

  if (Array.isArray(resumeInput.projects)) {
    for (const proj of resumeInput.projects) {
      if (!proj || !Array.isArray(proj.bullets)) continue
      const isCurrent = /present|current|now/i.test(proj.dates || '')
      for (const b of proj.bullets) {
        if (!b || !b.text) continue
        const bulletId = b.id || `${proj.id}_b01`
        bulletEntries.push({ bulletId, text: b.text, isCurrentRole: isCurrent, parentId: proj.id || 'proj_001' })
      }
    }
  }

  // Case B: Flattened object with bulletId keys (e.g., { exp_001_b01: '...', proj_002_b01: '...' })
  if (bulletEntries.length === 0) {
    for (const [key, val] of Object.entries(resumeInput)) {
      if ((key.startsWith('exp_') || key.startsWith('proj_')) && typeof val === 'string') {
        bulletEntries.push({ bulletId: key, text: val, isCurrentRole: false, parentId: 'entry_001' })
      }
    }
  }

  // 4. Compute Bullet Signals with repetition and tense tracking
  const bulletSignalsList = []
  const bulletSignalsMap = {}

  const globalStemSeen = new Map()
  const entryStemSeen = new Map()

  for (const entry of bulletEntries) {
    const cleanText = (typeof entry.text === 'string' ? entry.text : '').trim() // Round71 array text crash nahi
    const strippedText = cleanText
      .replace(/^[•\-*▪–—\s]+/, '')
      .replace(/^(?:Action|Challenge|Result|Context|Task|Situation|Impact)\s*[:\-–—]\s*/i, '')
    const openerMatch = strippedText.match(/^([A-Za-z]+)/)
    const openingWord = openerMatch ? openerMatch[1] : ''
    const stem = getVerbStem(openingWord)

    const parentId = entry.parentId || 'entry_001'
    if (!entryStemSeen.has(parentId)) {
      entryStemSeen.set(parentId, new Map())
    }

    let repetitiveVerbIssue = false
    let openingVerbCount = 1

    if (stem && stem.length > 2) {
      const gCount = (globalStemSeen.get(stem) || 0) + 1
      globalStemSeen.set(stem, gCount)

      const pMap = entryStemSeen.get(parentId)
      const eCount = (pMap.get(stem) || 0) + 1
      pMap.set(stem, eCount)

      openingVerbCount = gCount
      if (gCount >= 3 || eCount >= 2) {
        repetitiveVerbIssue = true
      }
    }

    const sig = computeBulletSignals(entry.bulletId, entry.text, skillDictionary, {
      parentId: entry.parentId || 'entry_001',
      isCurrentRole: entry.isCurrentRole ?? false,
      repetitiveVerbIssue,
      openingVerbCount,
    })
    bulletSignalsList.push(sig)
    bulletSignalsMap[entry.bulletId] = sig
  }

  // 5. Compute Rollup, Contact Merge, and Writing Quality Audit
  const contactMerge = computeContactMergeSignal(summaryText)
  const quantification = computeQuantificationRollup(bulletSignalsList)
  const writingQualityAudit = computeWritingQualityAudit(resumeInput, bulletSignalsList)

  return {
    bulletSignals: bulletSignalsMap,
    bulletSignalsList,
    contactMerge,
    quantification,
    writingQualityAudit,
    skillDictionary,
  }
}

export const ING_ADJECTIVE_OR_NOUN_SKIP = new Set([
  'recurring', 'existing', 'incoming', 'ongoing', 'remaining', 'missing',
  'leading', 'training', 'marketing', 'engineering', 'accounting',
  'consulting', 'pricing', 'billing', 'reporting',
])

export const ING_TO_PAST_VERB_MAP = {
  managing: 'Managed',
  building: 'Built',
  leading: 'Led',
  developing: 'Developed',
  creating: 'Created',
  designing: 'Designed',
  analyzing: 'Analyzed',
  automating: 'Automated',
  running: 'Ran',
  driving: 'Drove',
  supporting: 'Supported',
  coordinating: 'Coordinated',
  writing: 'Wrote',
  testing: 'Tested',
  implementing: 'Implemented',
  maintaining: 'Maintained',
  optimizing: 'Optimized',
  deploying: 'Deployed',
  integrating: 'Integrated',
  architecting: 'Architected',
  streamlining: 'Streamlined',
  improving: 'Improved',
  reducing: 'Reduced',
  scaling: 'Scaled',
  delivering: 'Delivered',
  monitoring: 'Monitored',
  migrating: 'Migrated',
  configuring: 'Configured',
}

export const AI_BUZZWORD_REPLACEMENTS = {
  spearheaded: 'led',
  spearhead: 'lead',
  spearheading: 'leading',
  leveraged: 'used',
  leverage: 'use',
  leveraging: 'using',
  utilized: 'used',
  utilize: 'use',
  utilizing: 'using',
  synergistic: 'collaborative',
  synergized: 'partnered',
  holistic: 'complete',
  paradigm: 'approach',
  'cutting-edge': 'modern',
  'results-driven': 'proven',
  orchestrated: 'managed',
  orchestrating: 'managing',
  orchestrate: 'manage',
  robust: 'reliable',
  delved: 'researched',
  delve: 'research',
  fostered: 'built',
  foster: 'build',
  elevated: 'improved',
  elevate: 'improve',
  seamlessly: 'smoothly',
  'mission-critical': 'essential',
  'best-in-class': 'top-tier',
  'world-class': 'high-standard',
  tapestry: 'blend',
}

export const STAR_VERB_ALTERNATIVES = {
  developed: ['Built', 'Engineered', 'Architected', 'Created', 'Deployed'],
  develop: ['Build', 'Engineer', 'Architect', 'Create', 'Deploy'],
  managed: ['Directed', 'Oversaw', 'Guided', 'Led', 'Coordinated'],
  manage: ['Direct', 'Oversee', 'Guide', 'Lead', 'Coordinate'],
  created: ['Authored', 'Established', 'Designed', 'Launched', 'Built'],
  create: ['Author', 'Establish', 'Design', 'Launch', 'Build'],
  built: ['Engineered', 'Architected', 'Constructed', 'Designed', 'Delivered'],
  build: ['Engineer', 'Architect', 'Construct', 'Design', 'Deliver'],
  implemented: ['Executed', 'Deployed', 'Configured', 'Integrated', 'Rolled out'],
  implement: ['Execute', 'Deploy', 'Configure', 'Integrate', 'Roll out'],
  worked: ['Engineered', 'Collaborated', 'Delivered', 'Built', 'Resolved'],
  work: ['Engineer', 'Collaborate', 'Deliver', 'Build', 'Resolve'],
  led: ['Directed', 'Guided', 'Mentored', 'Oversaw', 'Steered'],
  lead: ['Direct', 'Guide', 'Mentor', 'Oversee', 'Steer'],
  analyzed: ['Evaluated', 'Investigated', 'Modeled', 'Quantified', 'Audited'],
  analyze: ['Evaluate', 'Investigate', 'Model', 'Quantify', 'Audit'],
  designed: ['Architected', 'Engineered', 'Modeled', 'Formulated', 'Drafted'],
  design: ['Architect', 'Engineer', 'Model', 'Formulate', 'Draft'],
  maintained: ['Sustained', 'Supported', 'Preserved', 'Upgraded', 'Monitored'],
  maintain: ['Sustain', 'Support', 'Preserve', 'Upgrade', 'Monitor'],
  automated: ['Streamlined', 'Programmed', 'Scripted', 'Optimized', 'Accelerated'],
  automate: ['Streamline', 'Program', 'Script', 'Optimize', 'Accelerate'],
  improved: ['Boosted', 'Elevated', 'Refined', 'Enhanced', 'Strengthened'],
  improve: ['Boost', 'Refine', 'Enhance', 'Strengthen', 'Advance'],
  supported: ['Facilitated', 'Assisted', 'Reinforced', 'Maintained', 'Partnered'],
  conducted: ['Performed', 'Executed', 'Led', 'Administered', 'Carried out'],
  assisted: ['Collaborated with', 'Contributed to', 'Co-developed', 'Supported'],
}

export const WEAK_OPENER_FIXES = {
  'responsible for': 'Managed, led, or owned',
  'worked on': 'Engineered, built, or delivered',
  'helped': 'Assisted, co-developed, or partnered to',
  'assisted': 'Collaborated on, contributed to, or supported',
  'participated in': 'Contributed to, co-designed, or executed',
  'duties included': 'Owned, executed, or delivered',
  'tasked with': 'Led, directed, or delivered',
  'involved in': 'Drove, delivered, or contributed to',
  'supported': 'Facilitated, maintained, or reinforced',
  'contributed to': 'Co-engineered, authored, or implemented',
  'handled': 'Resolved, administered, or operated',
}

/**
 * Computes a structured Writing Quality Audit across resume text and bullets:
 * 1. AI Buzzwords (with count, matched words, and simple plain-English swaps)
 * 2. Repetitive opening verbs/phrases (used >= 3 times) with fresh STAR verb alternatives
 * 3. Power Phrase Mismatches (weak/passive openers, gerund -ing openings, tense mismatches)
 *
 * @param {Object} resumeInput
 * @param {Array<Object>} [bulletSignalsList=[]]
 * @returns {Object} WritingQualityAudit
 */
export function computeWritingQualityAudit(resumeInput, bulletSignalsList = []) {
  // Always collect 100% of bullets from resumeInput experiences & projects,
  // enriching each with any precomputed signal from bulletSignalsList.
  const sigById = new Map()
  const sigByText = new Map()
  if (Array.isArray(bulletSignalsList)) {
    for (const s of bulletSignalsList) {
      if (typeof s?.bulletId === 'string' && s.bulletId) sigById.set(s.bulletId, s) // Round71
      if (typeof s?.text === 'string' && s.text) sigByText.set(s.text.trim(), s)
    }
  }

  const bullets = []
  const seenKeys = new Set()
  const rawExp = resumeInput?.experiences || resumeInput?.experience || resumeInput?.work_experience || []
  if (Array.isArray(rawExp)) {
    for (let eIdx = 0; eIdx < rawExp.length; eIdx++) {
      const exp = rawExp[eIdx]
      if (!exp) continue
      const isCurrent = exp.isCurrent === true || /present|current|now/i.test(typeof exp.endDate === 'string' ? exp.endDate : (typeof exp.dates === 'string' ? exp.dates : ''))
      const expBullets = Array.isArray(exp.bullets) ? exp.bullets : []
      for (let bIdx = 0; bIdx < expBullets.length; bIdx++) {
        const b = expBullets[bIdx]
        const text = typeof b === 'string' ? b.trim() : (typeof b?.text === 'string' ? b.text : '').trim() // Round71
        if (!text) continue
        const bId = (typeof b === 'object' && b?.id) ? String(b.id) : `${exp.id || `exp_${eIdx}`}_b${bIdx}`
        const sig = sigById.get(bId) || sigByText.get(text) || {}
        seenKeys.add(bId)
        bullets.push({
          id: bId,
          section: 'Experience',
          text,
          isCurrentRole: sig.isCurrentRole !== undefined ? sig.isCurrentRole === true : isCurrent,
          openingWord: sig.openingWord || text.replace(/^[•\-*▪–—\s]+/, '').split(/\s+/)[0] || '',
          weakVerbIssue: sig.weakVerbIssue,
          weakVerbMatch: sig.weakVerbMatch,
          tenseIssue: sig.tenseIssue,
        })
      }
    }
  }

  if (Array.isArray(resumeInput?.projects)) {
    for (let pIdx = 0; pIdx < resumeInput.projects.length; pIdx++) {
      const proj = resumeInput.projects[pIdx]
      if (!proj) continue
      const pBullets = Array.isArray(proj.bullets) ? proj.bullets : []
      for (let bIdx = 0; bIdx < pBullets.length; bIdx++) {
        const b = pBullets[bIdx]
        const text = typeof b === 'string' ? b.trim() : (typeof b?.text === 'string' ? b.text : '').trim() // Round71
        if (!text) continue
        const bId = (typeof b === 'object' && b?.id) ? String(b.id) : `${proj.id || `proj_${pIdx}`}_b${bIdx}`
        const sig = sigById.get(bId) || sigByText.get(text) || {}
        seenKeys.add(bId)
        bullets.push({
          id: bId,
          section: 'Projects',
          text,
          isCurrentRole: false,
          openingWord: sig.openingWord || text.replace(/^[•\-*▪–—\s]+/, '').split(/\s+/)[0] || '',
          weakVerbIssue: sig.weakVerbIssue,
          weakVerbMatch: sig.weakVerbMatch,
          tenseIssue: sig.tenseIssue,
        })
      }
    }
  }

  // Fallback if resumeInput had no bullets (e.g. caller only passed bulletSignalsList)
  if (bullets.length === 0 && Array.isArray(bulletSignalsList)) {
    for (const b of bulletSignalsList) {
      if (b && (b.text || b.bulletId) && !seenKeys.has(String(b.bulletId))) {
        bullets.push({
          id: b.bulletId,
          section: /^proj/i.test(String(b.bulletId || '')) ? 'Projects' : 'Experience',
          text: b.text || '',
          isCurrentRole: b.isCurrentRole === true,
          openingWord: b.openingWord || '',
          weakVerbIssue: b.weakVerbIssue,
          weakVerbMatch: b.weakVerbMatch,
          tenseIssue: b.tenseIssue,
        })
      }
    }
  }

  // Also extract summary text if present
  const summaryText = typeof resumeInput?.summary_001 === 'string'
    ? resumeInput.summary_001
    : (typeof resumeInput?.summary === 'string' ? resumeInput.summary : resumeInput?.summary?.text || '')
  const allTexts = [...bullets.map((b) => b.text), summaryText].filter(Boolean)

  // 1. AI BUZZWORD DETECTION
  const buzzwordMatchesMap = new Map()
  let totalBuzzwords = 0

  for (const [buzzword, plainReplacement] of Object.entries(AI_BUZZWORD_REPLACEMENTS)) {
    const escaped = escapeRegex(buzzword)
    // \b kept deliberately: AI_BUZZWORD_REPLACEMENTS keys are fixed [a-z-]
    // words starting/ending in a letter; \b is the exact boundary wanted.
    const regex = new RegExp(`\\b${escaped}\\b`, 'gi')

    for (const text of allTexts) {
      const matches = text.match(regex)
      if (matches && matches.length > 0) {
        totalBuzzwords += matches.length
        if (!buzzwordMatchesMap.has(buzzword)) {
          // Extract snippet (up to 90 chars around the word)
          const snippetMatch = text.match(new RegExp(`(?:\\S+\\s+){0,3}${escaped}(?:\\s+\\S+){0,4}`, 'i'))
          const snippet = snippetMatch ? `"...${snippetMatch[0].trim()}..."` : ''
          buzzwordMatchesMap.set(buzzword, {
            word: buzzword,
            replacement: plainReplacement,
            count: 0,
            snippets: [],
          })
        }
        const record = buzzwordMatchesMap.get(buzzword)
        record.count += matches.length
        if (record.snippets.length < 2) {
          const snippetMatch = text.match(new RegExp(`(?:\\S+\\s+){0,3}${escaped}(?:\\s+\\S+){0,4}`, 'i'))
          if (snippetMatch) {
            record.snippets.push(`"...${snippetMatch[0].trim()}..."`)
          }
        }
      }
    }
  }

  const aiBuzzwords = {
    count: totalBuzzwords,
    matches: Array.from(buzzwordMatchesMap.values()).sort((a, b) => b.count - a.count),
  }

  // 2. REPETITIVE OPENING VERBS & PHRASES (>= 3 times)
  const openerCounts = new Map()
  for (const b of bullets) {
    const clean = (b.text || '')
      .trim()
      .replace(/^[•\-*▪–—\s]+/, '')
      .replace(/^(?:Action|Challenge|Result|Context|Task|Situation|Impact)\s*[:\-–—]\s*/i, '')
    const firstWord = clean.match(/^([A-Za-z]+)/)?.[1]
    if (firstWord && firstWord.length > 2) {
      const stem = getVerbStem(firstWord).toLowerCase()
      const canonicalKey = firstWord.charAt(0).toUpperCase() + firstWord.slice(1).toLowerCase()
      const entry = openerCounts.get(stem) || { phrase: canonicalKey, count: 0, rawWords: new Set() }
      entry.count++
      entry.rawWords.add(firstWord)
      openerCounts.set(stem, entry)
    }
  }

  const repetitiveList = []
  let totalRepeatsCount = 0
  for (const [stem, data] of openerCounts.entries()) {
    if (data.count >= 3) {
      totalRepeatsCount += data.count
      const keyLower = stem.toLowerCase()
      const alternatives = STAR_VERB_ALTERNATIVES[keyLower] || ['Built', 'Engineered', 'Architected', 'Delivered', 'Designed']
      repetitiveList.push({
        phrase: `${data.phrase} (${data.count}x)`,
        rawPhrase: data.phrase,
        count: data.count,
        alternatives: alternatives.slice(0, 4),
      })
    }
  }
  repetitiveList.sort((a, b) => b.count - a.count)

  const repetitivePhrases = {
    count: repetitiveList.length,
    totalInstances: totalRepeatsCount,
    repeats: repetitiveList,
  }

  // 3. POWER VERBS & TENSE CHECK (Weak openers, gerunds, tense mismatches)
  const mismatchItems = []

  for (const b of bullets) {
    const clean = (b.text || '')
      .trim()
      .replace(/^[•\-*▪–—\s]+/, '')
      .replace(/^(?:Action|Challenge|Result|Context|Task|Situation|Impact)\s*[:\-–—]\s*/i, '')
    if (clean.length < 10) continue

    const snippet = clean.length > 70 ? clean.slice(0, 67) + '...' : clean
    const firstWord = clean.match(/^([A-Za-z]+)/)?.[1] || ''
    const lowerClean = clean.toLowerCase()

    // Check weak openers (e.g. "Responsible for", "Worked on", "Helped", "Assisted")
    let foundWeakOpener = null
    for (const [weakOpener, fix] of Object.entries(WEAK_OPENER_FIXES)) {
      if (lowerClean.startsWith(weakOpener)) {
        foundWeakOpener = { opener: weakOpener, fix }
        break
      }
    }

    if (foundWeakOpener) {
      mismatchItems.push({
        type: 'weak_opener',
        bulletId: b.id,
        issue: `Weak opener: "${foundWeakOpener.opener}"`,
        snippet,
        suggestedFix: foundWeakOpener.fix,
      })
      continue
    }

    // Check -ing verb opener (skip adjectives/nouns like "Recurring", "Existing", "Reporting", etc.)
    if (/^[A-Za-z]+ing$/i.test(firstWord)) {
      const lowerFirst = firstWord.toLowerCase()
      if (!ING_ADJECTIVE_OR_NOUN_SKIP.has(lowerFirst)) {
        const mappedPast = ING_TO_PAST_VERB_MAP[lowerFirst]
        mismatchItems.push({
          type: 'gerund_opener',
          bulletId: b.id,
          issue: `Starts with "-ing" word: "${firstWord}"`,
          snippet,
          suggestedFix: mappedPast
            ? `Change to past-tense verb: "${mappedPast}"`
            : 'Start with a strong past-tense verb (e.g., "Built", "Led", "Managed")',
        })
      }
      continue
    }

    // Check tense in past roles (present tense used in past job)
    if (!b.isCurrentRole && firstWord) {
      const lowerWord = firstWord.toLowerCase()
      const isPast = lowerWord.endsWith('ed') || IRREGULAR_PAST_VERBS.has(lowerWord)
      if (!isPast && COMMON_PRESENT_VERBS.has(lowerWord)) {
        const pastTense = lowerWord.endsWith('e') ? `${lowerWord}d` : `${lowerWord}ed`
        mismatchItems.push({
          type: 'tense_mismatch',
          bulletId: b.id,
          issue: `Present tense in past role: "${firstWord}"`,
          snippet,
          suggestedFix: `Change to past tense: "${pastTense.charAt(0).toUpperCase() + pastTense.slice(1).toLowerCase()}"`,
        })
      }
    }
  }

  const powerPhraseMismatches = {
    count: mismatchItems.length,
    items: mismatchItems.slice(0, 8),
  }

  // 4. STAR METHOD COMPLETENESS AUDIT (Action + Result + Situation/Task)
  const starMethodAudit = computeStarMethodAudit(bullets)

  return {
    aiBuzzwords,
    repetitivePhrases,
    powerPhraseMismatches,
    starMethodAudit,
    totalIssues: totalBuzzwords + repetitiveList.length + mismatchItems.length,
    isClean: totalBuzzwords === 0 && repetitiveList.length === 0 && mismatchItems.length === 0 && starMethodAudit.nonStarCount === 0,
  }
}

const STAR_OUTCOME_PHRASE_REGEX = /\b(?:reducing|reduced|resulting in|which improved|improving|improved|cutting|cut\b.*\bby|boosted|boosting|saved|saving|increasing|increased|eliminating|eliminated|accelerating|accelerated|achieving|achieved|lowering|lowered|doubling|tripling|zero downtime|on-time|ahead of schedule)\b/i
const STAR_CONTEXT_REGEX = /\b(?:for|across|during|within|to\s+(?:solve|support|automate|enable|improve|scale|handle|streamline|power|build|migrate|deliver|reduce|track)|for\s+(?:users|customers|clients|teams|enterprise|production|internal)|team|platform|system|application|service|pipeline|workflow)\b/i

/**
 * Audits every bullet in Experience and Projects for STAR Method completeness:
 * - Action (A): strong active verb (not passive opener or -ing gerund)
 * - Result (R): measurable metric/number or clear outcome phrase
 * - Situation / Task (S/T): context, scope, system, or purpose
 */
export function computeStarMethodAudit(bullets = []) {
  const validBullets = bullets.filter((b) => (typeof b?.text === 'string' ? b.text : '').trim().length >= 8) // Round71
  const flaggedBullets = []

  for (const b of validBullets) {
    const clean = (b.text || '')
      .trim()
      .replace(/^[•\-*▪–—\s]+/, '')
      .replace(/^(?:Action|Challenge|Result|Context|Task|Situation|Impact)\s*[:\-–—]\s*/i, '')
    const lowerClean = clean.toLowerCase()
    const firstWord = clean.match(/^([A-Za-z]+)/)?.[1] || ''

    // Action (A): not passive opener and not -ing gerund
    const hasWeakOpener = Object.keys(WEAK_OPENER_FIXES).some((w) => lowerClean.startsWith(w)) || WEAK_OPENER_REGEX.test(clean)
    const isGerund = /^[A-Za-z]+ing$/i.test(firstWord)
    const hasAction = Boolean(firstWord) && !hasWeakOpener && !isGerund

    // Result (R): measurable metric/number OR clear outcome phrase
    const hasMetric = QUANTIFIER_PATTERNS.some((pattern) => new RegExp(pattern.source, pattern.flags).test(stripVersionNumbersForQuantifier(clean)))
    const hasOutcomePhrase = STAR_OUTCOME_PHRASE_REGEX.test(clean) || QUALITATIVE_OUTCOME_REGEX.test(clean)
    const hasResult = hasMetric || hasOutcomePhrase

    // Situation / Task (S/T): context, scope, system, or purpose
    const wordCount = clean.split(/\s+/).filter(Boolean).length
    const hasContext = STAR_CONTEXT_REGEX.test(clean) || wordCount >= 12

    if (!hasAction || !hasResult) {
      const missing = []
      if (!hasAction) missing.push('Action')
      if (!hasContext && !hasResult && hasAction) {
        missing.push('Context & Result')
      } else if (!hasResult) {
        missing.push('Result')
      }
      flaggedBullets.push({
        text: clean,
        section: b.section || (/^proj/i.test(String(b.id || '')) ? 'Projects' : 'Experience'),
        missing,
      })
    }
  }

  const totalBullets = validBullets.length
  const nonStarCount = flaggedBullets.length
  const compliantCount = Math.max(0, totalBullets - nonStarCount)
  const complianceRate = totalBullets > 0 ? Math.round((compliantCount / totalBullets) * 100) : 100

  return {
    totalBullets,
    compliantCount,
    nonStarCount,
    complianceRate,
    flaggedBullets,
  }
}

/**
 * Formats pre-computed signals into the exact prompt block specified in V2.5 Phase 1.
 *
 * @param {Object} signalsPackage - Output from computePrecomputedSignals()
 * @returns {string} Text block ready for LLM prompt injection
 */
export function formatPrecomputedSignalsForPrompt(signalsPackage) {
  if (!signalsPackage) return ''

  const { bulletSignalsList = [], contactMerge, quantification } = signalsPackage

  const lines = [
    'PRECOMPUTED SIGNALS (deterministic, do not recompute — treat as ground truth',
    'for these specific facts; you still decide whether each signal is worth',
    'surfacing as an issue and how to phrase it):\n',
  ]

  // 1. Quantification Rollup
  if (quantification) {
    lines.push(
      `quantification: { totalBullets: ${quantification.totalBullets}, quantifiedBullets: ${quantification.quantifiedBullets}, density: ${quantification.density.toFixed(2)} }\n`
    )
  }

  // 2. Bullet Signals
  lines.push('bulletSignals:')
  for (const b of bulletSignalsList) {
    if (b.isToolDumpCandidate) {
      lines.push(
        `- ${b.bulletId}: hasQuantifier=false, technologyCount=${b.technologyCount}, hasOutcomeVerb=false, isToolDumpCandidate=true`
      )
    } else {
      lines.push(
        `- ${b.bulletId}: hasQuantifier=${b.hasQuantifier}, technologyCount=${b.technologyCount}, isToolDumpCandidate=false`
      )
    }
  }
  lines.push('')

  // 3. Contact Merge
  if (contactMerge) {
    lines.push(
      `contactMerge: { emailDetected=${contactMerge.emailDetected}, phoneDetected=${contactMerge.phoneDetected}, urlDetected=${contactMerge.urlDetected}, isContactMerged=${contactMerge.isContactMerged} }`
    )
  }

  return lines.join('\n')
}

export default {
  extractDeclaredSkillDictionary,
  computeBulletSignals,
  computeContactMergeSignal,
  computeQuantificationRollup,
  computePrecomputedSignals,
  formatPrecomputedSignalsForPrompt,
  computeWritingQualityAudit,
  computeStarMethodAudit,
}
