/**
 * Magic QA Critic Agent — Final Full-Resume Quality Gate
 *
 * Inspects the complete assembled updated resume (Summary + all rewritten / NEW ADDED
 * bullets + Categorized Skills) via a dedicated OpenRouter LLM pass (maxTokens: 8192)
 * plus a deterministic safety sweep to eliminate:
 *  - Stemmed typos (Examin, Replac, Compar) & broken verbs (Automate partner, Review on past roles)
 *  - Robotic / AI buzzwords
 *  - Keyword stuffing or duplicate synonyms
 *  - Metric repetition / domain nonsense / YOE mismatches
 */

import { llmGateway } from '../../../ai/gateway/llmGateway.js'
import { ResumeAgentValidator } from '../resumeAgent.validator.js'
import { normalizeAtsPunctuation, hasSkillOrSynonym } from '../synthesis/fullResumeRewrite.js'

const STEMMED_TYPO_FIXES = [
  [/\bExamin\b/g, 'Examined'],
  [/\bReplac\b/g, 'Replaced'],
  [/\bCompar\b/g, 'Compared'],
  [/\bInvestigat\b/g, 'Investigated'],
  [/\bAutomate\s+partner\s+with\b/gi, 'Partnered with'],
  [/\bAutomated\s+partner\s+with\b/gi, 'Partnered with'],
  [/\bused-cases?\b/gi, (m) => (m.toLowerCase().endsWith('s') ? (m[0] === m[0].toUpperCase() ? 'Use cases' : 'use cases') : (m[0] === m[0].toUpperCase() ? 'Use case' : 'use case'))],
  [/\bdata-governance\b/gi, (m) => (m[0] === m[0].toUpperCase() ? 'Data Governance' : 'data governance')],
]

const WEAK_PHRASING_FIXES = [
  [/\bhelped\s+teams?\s+monitor\b/gi, (m) => (m[0] === m[0].toUpperCase() ? 'Enabled teams to monitor' : 'enabled teams to monitor')],
  [/\bhelped\s+(?:to\s+)?prioritize\b/gi, (m) => (m[0] === m[0].toUpperCase() ? 'Prioritized' : 'prioritized')],
  [/\bhelped\s+(?:to\s+)?prepare\b/gi, (m) => (m[0] === m[0].toUpperCase() ? 'Prepared' : 'prepared')],
  [/\bhelped\s+(?:to\s+)?support\b/gi, (m) => (m[0] === m[0].toUpperCase() ? 'Supported' : 'supported')],
  [/\bhelping\s+mitigate\b/gi, (m) => (m[0] === m[0].toUpperCase() ? 'Mitigating' : 'mitigating')],
  [/\bworked\s+with\b/gi, (m) => (m[0] === m[0].toUpperCase() ? 'Partnered with' : 'partnered with')],
  [/^Work\s+with\b/i, 'Partner with'],
  [/\bassisted\s+(?:in|with)\b/gi, (m) => (m[0] === m[0].toUpperCase() ? 'Supported' : 'supported')],
]

const TRAILING_FILLER_RE = /,?\s+(?:improving|ensuring|supporting|driving|enabling|enhancing|fostering|maintaining|promoting)\s+(?:overall\s+)?(?:team\s+|stakeholder\s+|cross-functional\s+|business\s+|release\s+|operational\s+|process\s+)?(?:alignment|quality|goals|efficiency|collaboration|visibility|consistency|excellence|success|outcomes)\.?\s*$/i

const NUMBER_WORD_MAP = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10' }

export function findDroppedNumbers(original = '', rewritten = '') {
  const orig = String(original || '').trim()
  const rw = String(rewritten || '').trim()
  if (!orig || !rw) return []
  const tokens = orig.match(/\$?\d[\d,.]*\s*(?:[%KMBkmb+]|-\d+[%KMBkmb+]?)?|\b(?:two|three|four|five|six|seven|eight|nine|ten)\s+(?:days?|weeks?|months?|years?|hours?|releases?|teams?|systems?)\b/gi) || []
  const rwLow = rw.toLowerCase().replace(/,/g, '')
  const dropped = []
  for (const tok of tokens) {
    const cleanTok = tok.trim()
    const numMatch = cleanTok.replace(/,/g, '').match(/\d+(?:\.\d+)?/)
    if (numMatch) {
      if (!rwLow.includes(numMatch[0])) dropped.push(cleanTok)
    } else {
      const wordNum = cleanTok.toLowerCase().split(/\s+/)[0]
      const digit = NUMBER_WORD_MAP[wordNum]
      if (!rwLow.includes(wordNum) && (!digit || !rwLow.includes(digit))) {
        dropped.push(cleanTok)
      }
    }
  }
  return Array.from(new Set(dropped))
}

const AI_BUZZWORD_REPLACEMENTS = [
  [/\bsynergistic(?:ally)?\b/gi, 'collaborative'],
  [/\brevolutionize[sd]?\b/gi, 'modernized'],
  [/\bgame-changing\b/gi, 'high-impact'],
  [/\bcutting-edge\b/gi, 'modern'],
  [/\b(?:leveraging|utilizing)\b/gi, (m) => (m[0] === m[0].toUpperCase() ? 'Using' : 'using')],
  [/\bspearheaded\b/gi, (m) => (m[0] === m[0].toUpperCase() ? 'Led' : 'led')],
  [/\borchestrated\b/gi, (m) => (m[0] === m[0].toUpperCase() ? 'Coordinated' : 'coordinated')],
  [/\borchestrate\b/gi, (m) => (m[0] === m[0].toUpperCase() ? 'Coordinate' : 'coordinate')],
  [/\brobust\b/gi, (m) => (m[0] === m[0].toUpperCase() ? 'Reliable' : 'reliable')],
]

const PRESENT_TO_PAST_OPENERS = {
  investigate: 'Investigated',
  coordinate: 'Coordinated',
  analyze: 'Analyzed',
  define: 'Defined',
  implement: 'Implemented',
  validate: 'Validated',
  manage: 'Managed',
  lead: 'Led',
  develop: 'Developed',
  design: 'Designed',
  build: 'Built',
  create: 'Created',
  automate: 'Automated',
  streamline: 'Streamlined',
  review: 'Reviewed',
  prepare: 'Prepared',
  document: 'Documented',
  support: 'Supported',
  conduct: 'Conducted',
  partner: 'Partnered',
  collaborate: 'Collaborated',
  track: 'Tracked',
  drive: 'Drove',
  optimize: 'Optimized',
  establish: 'Established',
  spearhead: 'Spearheaded',
  consolidate: 'Consolidated',
  audit: 'Audited',
  facilitate: 'Facilitated',
  deliver: 'Delivered',
  convert: 'Converted',
  ensure: 'Ensured',
  perform: 'Performed',
  execute: 'Executed',
  translate: 'Translated',
  map: 'Mapped',
  test: 'Tested',
  verify: 'Verified',
  maintain: 'Maintained',
  generate: 'Generated',
  produce: 'Produced',
  resolve: 'Resolved',
  identify: 'Identified',
  extract: 'Extracted',
  clean: 'Cleaned',
  transform: 'Transformed',
  integrate: 'Integrated',
  configure: 'Configured',
  deploy: 'Deployed',
  monitor: 'Monitored',
  evaluate: 'Evaluated',
  assess: 'Assessed',
  gather: 'Gathered',
  elicit: 'Elicited',
  author: 'Authored',
  draft: 'Drafted',
  compile: 'Compiled',
  reconcile: 'Reconciled',
  escalate: 'Escalated',
  engineer: 'Engineered',
  architect: 'Architected',
  orchestrate: 'Orchestrated',
  accelerate: 'Accelerated',
  reduce: 'Reduced',
  improve: 'Improved',
  increase: 'Increased',
  decrease: 'Decreased',
  enhance: 'Enhanced',
  modernize: 'Modernized',
  refactor: 'Refactored',
  migrate: 'Migrated',
  launch: 'Launched',
  enable: 'Enabled',
  train: 'Trained',
  benchmark: 'Benchmarked',
  quantify: 'Quantified',
  standardize: 'Standardized',
  eliminate: 'Eliminated',
  boost: 'Boosted',
  scale: 'Scaled',
  own: 'Owned',
  mentor: 'Mentored',
  ship: 'Shipped',
  diagnose: 'Diagnosed',
  debug: 'Debugged',
  tune: 'Tuned',
  provision: 'Provisioned',
  publish: 'Published',
  align: 'Aligned',
  apply: 'Applied',
  forecast: 'Forecasted',
  model: 'Modeled',
  predict: 'Predicted',
  process: 'Processed',
  visualize: 'Visualized',
  query: 'Queried',
  ingest: 'Ingested',
  parse: 'Parsed',
  report: 'Reported',
  prioritize: 'Prioritized',
  capture: 'Captured',
  catch: 'Caught',
  pinpoint: 'Pinpointed',
  uncover: 'Uncovered',
  mitigate: 'Mitigated',
  shorten: 'Shortened',
  save: 'Saved',
  cut: 'Cut',
  lower: 'Lowered',
  log: 'Logged',
  triage: 'Triaged',
  secure: 'Secured',
  use: 'Used',
  install: 'Installed',
  utilize: 'Utilized',
  leverage: 'Leveraged',
  examine: 'Examined',
  replace: 'Replaced',
  compare: 'Compared',
  clarify: 'Clarified',
  meet: 'Met',
}
const PAST_TO_PRESENT_VERBS = new Set(Object.values(PRESENT_TO_PAST_OPENERS).map((v) => v.toLowerCase()))
const PAST_TO_PRESENT_OPENERS = Object.fromEntries([
  ...Object.entries(PRESENT_TO_PAST_OPENERS).map(([pres, past]) => [past.toLowerCase(), pres.charAt(0).toUpperCase() + pres.slice(1)]),
  ['prototyped', 'Prototype'],
  ['installing', 'Install'],
  ['leading', 'Lead'],
  ['developing', 'Develop'],
  ['using', 'Use'],
  ['building', 'Build'],
  ['managing', 'Manage'],
  ['monitoring', 'Monitor'],
  ['automating', 'Automate'],
  ['reviewing', 'Review'],
  ['investigating', 'Investigate'],
  ['examining', 'Examine'],
  ['replacing', 'Replace'],
  ['comparing', 'Compare'],
  ['triaging', 'Triage'],
  ['securing', 'Secure'],
  ['capturing', 'Capture'],
  ['utilizing', 'Utilize'],
  ['leveraging', 'Leverage'],
])

export function applyDeterministicQaSweep({ summary = '', bullets = [], verifiedYoe = '', targetRole = '' } = {}) {
  const issuesFixed = []

  const fixText = (txt, label) => {
    if (!txt || typeof txt !== 'string') return txt
    let out = normalizeAtsPunctuation(txt)
    if (/^Prototype\b\s+/i.test(out)) {
      out = out.replace(/^Prototype\b\s+/i, 'Prototyped ')
      issuesFixed.push(`${label}: fixed bare 'Prototype' to past-tense 'Prototyped'`)
    }
    const openerMatch = out.match(/^([A-Za-z]+)\b(.*)$/s)
    if (openerMatch) {
      const openerLow = openerMatch[1].toLowerCase()
      const pastOpener = PRESENT_TO_PAST_OPENERS[openerLow]
      if (
        pastOpener &&
        /\b(?:coordinated|validated|analyzed|delivered|implemented|designed|developed|managed|automated|conducted|documented|defined|streamlined|leveraged|created|supported|reviewed|prepared|tracked|collaborated|partnered|built|led|drove|optimized|established|spearheaded|consolidated|audited|facilitated|ensured|converted|performed|executed|translated|mapped|tested|verified|maintained|generated|produced|resolved|identified|extracted|cleaned|transformed|integrated|configured|deployed|monitored|evaluated|assessed|gathered|elicited|authored|drafted|compiled|reconciled|escalated)\b/i.test(openerMatch[2])
      ) {
        out = `${pastOpener}${openerMatch[2]}`
        issuesFixed.push(`${label}: fixed intra-bullet tense mixing (${openerMatch[1]} -> ${pastOpener})`)
      }
    }
    for (const [re, rep] of STEMMED_TYPO_FIXES) {
      if (re.test(out)) {
        out = out.replace(re, rep)
        issuesFixed.push(`${label}: fixed stemmed/broken verb`)
      }
    }
    for (const [re, rep] of WEAK_PHRASING_FIXES) {
      if (re.test(out)) {
        out = out.replace(re, rep)
        issuesFixed.push(`${label}: upgraded weak supporting verb`)
      }
    }
    for (const [re, rep] of AI_BUZZWORD_REPLACEMENTS) {
      if (re.test(out)) {
        out = out.replace(re, rep)
        issuesFixed.push(`${label}: humanized AI buzzword`)
      }
    }
    const fillerMatch = out.match(TRAILING_FILLER_RE)
    if (fillerMatch && !/[\d%$]/.test(fillerMatch[0])) {
      out = out.slice(0, fillerMatch.index).replace(/[,;\s]+$/, '').trim()
      if (/\.\s*$/.test(txt) && out && !/[.!?]$/.test(out)) out += '.'
      issuesFixed.push(`${label}: stripped vague trailing filler`)
    }
    const WORD_NUM_PLUS = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10' }
    return out
      .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\+/gi, (_, w) => `${WORD_NUM_PLUS[w.toLowerCase()]}+`)
      .replace(/(^|[\s(])>(\d+(?:\.\d+)?%?)/g, '$1$2+')
      .replace(/\b(\d{1,3})-(\d{1,3})\b(?![-\d])/g, '$1–$2')
      .replace(/\bmore\s+than\s+(\$[\d,.]+[KMB]?|\d+(?:\.\d+)?%?)\b/gi, '$1+')
      .replace(/\bapproximately\s+(\$[\d,.]+[KMB]?|\d+(?:\.\d+)?%?)\b/gi, '~$1')
      .replace(/(\d)\s+%/g, '$1%')
      .replace(/\s{2,}/g, ' ')
      .trim()
  }

  let fixedSummary = fixText(summary, 'summary')
  if (verifiedYoe && /\b\d+\+?\s*years?\b/i.test(fixedSummary) && !fixedSummary.toLowerCase().includes(verifiedYoe.toLowerCase())) {
    fixedSummary = fixedSummary.replace(/\b\d+\+?\s*years?\b/i, verifiedYoe)
    issuesFixed.push(`summary: enforced ${verifiedYoe}`)
  }
  if (/\b(?:Expert\s+(?:in|at)|Mastery\s+of|proven\s+track\s+record)\b/i.test(fixedSummary)) {
    fixedSummary = fixedSummary
      .replace(/\bExpert\s+in\b/gi, 'Skilled in')
      .replace(/\bExpert\s+at\b/gi, 'Skilled at')
      .replace(/\bMastery\s+of\b/gi, 'Hands-on with')
      .replace(/\bproven\s+track\s+record\b/gi, 'experience')
    issuesFixed.push('summary: calibrated senior buzzword to truthful tone')
  }
  if (/\bconcepts\b/i.test(summary) && /\b(HL7\/FHIR)\b/i.test(fixedSummary)) {
    fixedSummary = fixedSummary
      .replace(/\b(?:Expert|Mastery|Proficient)\s+in\s+(HL7\/FHIR)\b(?:\s+concepts)?/gi, '$1 concepts')
      .replace(/\b(HL7\/FHIR)\b(?!\s+concepts)/gi, '$1 concepts')
    issuesFixed.push('summary: preserved HL7/FHIR concepts qualifier')
  }
  const origCorpusLower = (Array.isArray(bullets) ? bullets : [])
    .map((b) => String(b?.original || b?.originalText || ''))
    .join('\n')
    .toLowerCase()
  if (/\bend-to-end\b/i.test(fixedSummary) && !/\bend-to-end\b/i.test(origCorpusLower)) {
    fixedSummary = fixedSummary.replace(/\bend-to-end\b/gi, 'full')
    issuesFixed.push('summary: removed ungrounded end-to-end claim')
  }
  if (/\bcommercial\s+payer\b/i.test(fixedSummary) && !/\bcommercial\s+payer\b/i.test(origCorpusLower)) {
    fixedSummary = fixedSummary.replace(/\bcommercial\s+payer\b/gi, 'payer')
    issuesFixed.push('summary: removed ungrounded commercial payer claim')
  }

  let seen100Pct = 0
  const fixedBullets = (Array.isArray(bullets) ? bullets : []).map((b, idx) => {
    if (!b || typeof b !== 'object') return b
    const rwKey = b.rewrittenText ? 'rewrittenText' : (b.rewritten ? 'rewritten' : 'readyToUseRewrite')
    const rawRw = b[rwKey] || b.rewritten || b.rewrittenText || b.readyToUseRewrite || ''
    let cleanRw = fixText(rawRw, b.bulletId || `bullet_${idx}`)
    const origText = normalizeAtsPunctuation(String(b.original || b.originalText || '')).trim()
    const origLower = origText.toLowerCase()
    if (/\bconcepts\b/i.test(origLower) && /\b(?:Expert|Mastery|Proficient)\s+in\s+(HL7\/FHIR)/i.test(cleanRw)) {
      cleanRw = cleanRw.replace(/\b(?:Expert|Mastery|Proficient)\s+in\s+(HL7\/FHIR)\b/gi, '$1 concepts')
      issuesFixed.push(`${b.bulletId || `bullet_${idx}`}: preserved concepts qualifier`)
    }
    const section = b.section || (/^proj/i.test(String(b.bulletId || '')) || String(b.roleTitle || '').toLowerCase() === 'project' ? 'projects' : 'experience')
    const flags = Array.isArray(b.flags) ? [...b.flags] : []

    if (section === 'projects') {
      const hasOverScaledDollar = /\$\s*\d+(?:\.\d+)?\s*[mb]\b/i.test(cleanRw) && !/\$\s*\d+(?:\.\d+)?\s*[mb]\b/i.test(origLower)
      const hasOverScaledTb = /\b\d+(?:\.\d+)?\s*tb\b/i.test(cleanRw) && !/\b\d+(?:\.\d+)?\s*tb\b/i.test(origLower)
      const hasOverScaledUsers = /\b\d+(?:\.\d+)?\s*(?:million|m)\s+users?\b/i.test(cleanRw) && !/\b\d+(?:\.\d+)?\s*(?:million|m)\s+users?\b/i.test(origLower)
      if (hasOverScaledDollar || hasOverScaledTb || hasOverScaledUsers) {
        flags.push('overscaled_project_metric')
      }
    } else if (!/\$/.test(origLower) && /\$\s*\d+(?:\.\d+)?\s*[mb]\b/i.test(cleanRw)) {
      flags.push('overscaled_ic_revenue_claim')
    }

    // For non-engineering roles, avoid 'Engineered' on isNewAdded data/SQL bullets
    const isNonEngineeringRole = targetRole && !/\b(?:engineer|developer|architect|sre|devops|programmer|scientist)\b/i.test(targetRole)
    if (b.isNewAdded && isNonEngineeringRole) {
      if (/^Engineered\b/.test(cleanRw)) {
        cleanRw = cleanRw.replace(/^Engineered\b/, 'Developed')
        issuesFixed.push(`${b.bulletId || `bullet_${idx}`}: replaced Engineered with Developed for non-engineering role`)
      } else if (/^Engineer\b/.test(cleanRw)) {
        cleanRw = cleanRw.replace(/^Engineer\b/, 'Develop')
        issuesFixed.push(`${b.bulletId || `bullet_${idx}`}: replaced Engineer with Develop for non-engineering role`)
      }
    }

    // Detect dropped original numeric counts/timeframes
    const droppedTokens = findDroppedNumbers(origText, cleanRw)
    if (droppedTokens.length > 0 && !b?.isNewAdded) {
      flags.push(`dropped_original_metric: ${droppedTokens.join(', ')}`)
    }

    // Detect > 2 newly added numeric metrics stacked into a single rewritten bullet
    const rwNumbers = cleanRw.match(/\b\d+(?:[.,]\d+)?%?(?:\+)?\b/g) || []
    const origNumbersSet = new Set((origText.match(/\b\d+(?:[.,]\d+)?%?(?:\+)?\b/g) || []).map((n) => n.toLowerCase()))
    const newlyAddedNumbers = rwNumbers.filter((n) => !origNumbersSet.has(n.toLowerCase()))
    if (newlyAddedNumbers.length > 2) {
      flags.push('metric_overstacking')
    }

    if (/\b100%/.test(cleanRw) && !origLower.includes('100%')) {
      seen100Pct += 1
      if (seen100Pct > 1) {
        cleanRw = cleanRw
          .replace(/\b100%\s+traceability\b/gi, 'full end-to-end traceability')
          .replace(/\b100%\s+accuracy\b/gi, 'zero post-launch defects')
          .replace(/\b100%\s+/gi, 'full ')
          .replace(/\s{2,}/g, ' ')
          .trim()
        issuesFixed.push(`${b.bulletId || `bullet_${idx}`}: replaced repeated 100% with concrete outcome`)
      }
    }
    return {
      ...b,
      section,
      ...(flags.length > 0 ? { flags: Array.from(new Set(flags)) } : {}),
      ...(b.rewrittenText !== undefined ? { rewrittenText: cleanRw } : {}),
      ...(b.rewritten !== undefined ? { rewritten: cleanRw } : {}),
      ...(b.readyToUseRewrite !== undefined ? { readyToUseRewrite: cleanRw } : {}),
    }
  })

  enforceUniformRoleTense(fixedBullets, issuesFixed)
  varyRepetitiveOpeners(fixedBullets, issuesFixed)

  return {
    summary: fixedSummary,
    bullets: fixedBullets,
    issuesFixed,
    fixedCount: issuesFixed.length,
  }
}

const AMBIGUOUS_SECONDARY_NOUNS = new Set([
  'support', 'design', 'report', 'test', 'track', 'build', 'review', 'audit',
  'model', 'process', 'query', 'scale', 'own', 'clean', 'map', 'tune', 'drive',
])

export function enforceUniformRoleTense(bullets = [], issuesFixed = []) {
  const roleGroups = new Map()
  for (const b of bullets) {
    if (!b || typeof b !== 'object') continue
    const sec = String(b.section || 'experience').toLowerCase()
    const roleKey = `${sec}::${String(b.company || b.roleTitle || 'default').toLowerCase()}`
    if (!roleGroups.has(roleKey)) roleGroups.set(roleKey, [])
    roleGroups.get(roleKey).push(b)
  }
  for (const group of roleGroups.values()) {
    const getText = (b) => String(b.rewrittenText ?? b.rewritten ?? b.readyToUseRewrite ?? '').trim()
    const isCurrent = group.some(
      (b) => Boolean(b.isCurrentRole) || /\b(?:present|current|now)\b/i.test(String(b.dates || ''))
    )
    for (const b of group) {
      let txt = getText(b)
      const m = txt.match(/^([A-Za-z]+)\b(.*)$/s)
      if (!m) continue
      const openerLow = m[1].toLowerCase()
      const targetOpener = isCurrent
        ? PAST_TO_PRESENT_OPENERS[openerLow]
        : PRESENT_TO_PAST_OPENERS[openerLow]
      let changed = false
      if (targetOpener && targetOpener !== m[1]) {
        txt = `${targetOpener}${m[2]}`
        issuesFixed.push(`${b.bulletId || 'role'}: enforced ${isCurrent ? 'present' : 'past'} tense (${m[1]} -> ${targetOpener})`)
        changed = true
      }
      if (!isCurrent) {
        const fixedSecondary = txt.replace(
          /(,\s+(?:and|then)\s+|\b(?:and|then)\s+|;\s*|,\s+)([a-z]+)\b/g,
          (full, prefix, verb, offset, str) => {
            const before = str.slice(Math.max(0, offset - 80), offset)
            if (/\b(?:and|then)\b/i.test(prefix) && /\bto\s+[a-z]+(?:\s+[a-z-]+){0,4}\s+$/i.test(before)) {
              const base = PAST_TO_PRESENT_OPENERS[verb]
              return base ? `${prefix}${base.toLowerCase()}` : full
            }
            if (AMBIGUOUS_SECONDARY_NOUNS.has(verb)) return full
            const past = PRESENT_TO_PAST_OPENERS[verb]
            return past ? `${prefix}${past.toLowerCase()}` : full
          }
        )
        if (fixedSecondary !== txt) {
          txt = fixedSecondary
          issuesFixed.push(`${b.bulletId || 'role'}: normalized secondary verb to past tense`)
          changed = true
        }
      } else {
        const PARTICIPLE_FROM_PAST = {
          triaged: 'triaging', secured: 'securing', validated: 'validating', built: 'building',
          automated: 'automating', monitored: 'monitoring', analyzed: 'analyzing', streamlined: 'streamlining',
          reduced: 'reducing', improved: 'improving', delivered: 'delivering', coordinated: 'coordinating',
          tracked: 'tracking', identified: 'identifying', resolved: 'resolving', created: 'creating',
          developed: 'developing', designed: 'designing', implemented: 'implementing', maintained: 'maintaining',
          reviewed: 'reviewing', investigated: 'investigating', examined: 'examining', captured: 'capturing',
          managed: 'managing', led: 'leading', tested: 'testing', verified: 'verifying',
          documented: 'documenting', defined: 'defining', established: 'establishing', consolidated: 'consolidating',
          supported: 'supporting', prepared: 'preparing', conducted: 'conducting', evaluated: 'evaluating',
          assessed: 'assessing', integrated: 'integrating', deployed: 'deploying', configured: 'configuring',
          transformed: 'transforming', extracted: 'extracting', cleaned: 'cleaning', mapped: 'mapping',
          reconciled: 'reconciling',
        }
        const BASE_FROM_PARTICIPLE = {
          triaging: 'triage', securing: 'secure', validating: 'validate', building: 'build',
          automating: 'automate', monitoring: 'monitor', analyzing: 'analyze', streamlining: 'streamline',
          reducing: 'reduce', improving: 'improve', delivering: 'deliver', coordinating: 'coordinate',
          tracking: 'track', identifying: 'identify', resolving: 'resolve', creating: 'create',
          developing: 'develop', designing: 'design', implementing: 'implement', maintaining: 'maintain',
          reviewing: 'review', investigating: 'investigate', examining: 'examine', capturing: 'capture',
          managing: 'manage', leading: 'lead', testing: 'test', verifying: 'verify',
          documenting: 'document', defining: 'define', establishing: 'establish', consolidating: 'consolidate',
          supporting: 'support', preparing: 'prepare', conducting: 'conduct', evaluating: 'evaluate',
          assessing: 'assess', integrating: 'integrate', deploying: 'deploy', configuring: 'configure',
          transforming: 'transform', extracting: 'extract', cleaning: 'clean', mapping: 'map',
          reconciling: 'reconcile',
        }
        const gerundChainMatch = txt.match(/\bby\s+[a-z]+ing\b/i)
        const splitIdx = gerundChainMatch ? gerundChainMatch.index : -1
        const headPart = splitIdx >= 0 ? txt.slice(0, splitIdx) : txt
        const tailPart = splitIdx >= 0 ? txt.slice(splitIdx) : ''

        let fixedHead = headPart
          .replace(
            /(,\s+(?:and|then)\s+|\b(?:and|then)\s+|;\s*|,\s+)([a-z]+)\b/g,
            (full, prefix, verb) => {
              if (AMBIGUOUS_SECONDARY_NOUNS.has(verb)) return full
              const pres = PAST_TO_PRESENT_OPENERS[verb]
              return pres ? `${prefix}${pres.toLowerCase()}` : full
            }
          )
          .replace(
            /,?\s*\bthat\s+(improved|reduced|increased|saved|cut|helped|streamlined|accelerated|boosted)\b/gi,
            (_full, pastV) => {
              const participles = {
                improved: ', improving',
                reduced: ', reducing',
                increased: ', increasing',
                saved: ', saving',
                cut: ', cutting',
                helped: ', helping',
                streamlined: ', streamlining',
                accelerated: ', accelerating',
                boosted: ', boosting',
              }
              return participles[pastV.toLowerCase()] || _full
            }
          )
        // Normalize stray -ing verbs inside a parallel base-form verb list (e.g. "Coordinate ..., validating ..., and secure ...")
        fixedHead = fixedHead.replace(
          /(,\s+(?:and|then)\s+|\b(?:and|then)\s+|;\s*|,\s+)([a-z]+ing)\b/g,
          (full, prefix, ingVerb, offset, str) => {
            const before = str.slice(Math.max(0, offset - 80), offset)
            if (/\b(?:and|then)\b/i.test(prefix) && /\bto\s+[a-z]+(?:\s+[a-z-]+){0,4}\s+$/i.test(before)) return full
            const base = BASE_FROM_PARTICIPLE[ingVerb.toLowerCase()]
            if (!base) return full
            const isConjunction = /^(?:,\s+(?:and|then)\s+|\b(?:and|then)\s+)$/i.test(prefix)
            const rest = str.slice(offset + full.length)
            const hasLaterConjunctionVerb = /^[^.;]*,\s*(?:and|then)\s+[a-z]+\b/i.test(rest)
            if (isConjunction || hasLaterConjunctionVerb) {
              return `${prefix}${base}`
            }
            return full
          }
        )
        const fixedTail = tailPart
          ? tailPart.replace(
              /(,\s+(?:and|then)\s+|\b(?:and|then)\s+|;\s*|,\s+)([a-z]+ed)\b/gi,
              (full, prefix, pastVerb, offset, str) => {
                const before = str.slice(Math.max(0, offset - 80), offset)
                if (/\b(?:and|then)\b/i.test(prefix) && /\bto\s+[a-z]+(?:\s+[a-z-]+){0,4}\s+$/i.test(before)) {
                  const base = PAST_TO_PRESENT_OPENERS[pastVerb.toLowerCase()]
                  return base ? `${prefix}${base.toLowerCase()}` : full
                }
                const ing = PARTICIPLE_FROM_PAST[pastVerb.toLowerCase()]
                return ing ? `${prefix}${ing}` : full
              }
            )
          : ''
        const fixedSecondaryPresent = `${fixedHead}${fixedTail}`
        if (fixedSecondaryPresent !== txt) {
          txt = fixedSecondaryPresent
          issuesFixed.push(`${b.bulletId || 'role'}: normalized secondary verb to present tense`)
          changed = true
        }
      }
      if (changed) {
        if (b.rewrittenText !== undefined) b.rewrittenText = txt
        if (b.rewritten !== undefined) b.rewritten = txt
        if (b.readyToUseRewrite !== undefined) b.readyToUseRewrite = txt
      }
    }
  }
}

const OPENER_SYNONYMS_PAST = {
  examined: ['Analyzed', 'Assessed', 'Audited'],
  automated: ['Engineered', 'Streamlined', 'Accelerated'],
  standardized: ['Normalized', 'Aligned', 'Unified'],
  built: ['Developed', 'Architected', 'Designed'],
  analyzed: ['Evaluated', 'Examined', 'Investigated'],
  reviewed: ['Audited', 'Evaluated', 'Verified'],
  streamlined: ['Optimized', 'Accelerated', 'Consolidated'],
  managed: ['Directed', 'Coordinated', 'Oversaw'],
}

const OPENER_SYNONYMS_PRESENT = {
  examine: ['Analyze', 'Assess', 'Audit'],
  automate: ['Engineer', 'Streamline', 'Accelerate'],
  standardize: ['Normalize', 'Align', 'Unify'],
  build: ['Develop', 'Architect', 'Design'],
  analyze: ['Evaluate', 'Examine', 'Investigate'],
  review: ['Audit', 'Evaluate', 'Verify'],
  streamline: ['Optimize', 'Accelerate', 'Consolidate'],
  manage: ['Direct', 'Coordinate', 'Oversee'],
}

function varyRepetitiveOpeners(bullets = [], issuesFixed = []) {
  const seenCounts = new Map()
  for (const b of bullets) {
    if (!b || typeof b !== 'object') continue
    const txt = String(b.rewrittenText ?? b.rewritten ?? b.readyToUseRewrite ?? '').trim()
    const m = txt.match(/^([A-Za-z]+)\b(.*)$/s)
    if (!m) continue
    const openerLow = m[1].toLowerCase()
    const rootVerb = (PAST_TO_PRESENT_OPENERS[openerLow] || openerLow).toLowerCase()
    const count = (seenCounts.get(rootVerb) || 0) + 1
    seenCounts.set(rootVerb, count)
    if (count < 3) continue

    const isCurrent = b.section !== 'projects' && (Boolean(b.isCurrentRole) || /\b(?:present|current|now)\b/i.test(String(b.dates || '')))
    const pool = isCurrent ? OPENER_SYNONYMS_PRESENT[rootVerb] : OPENER_SYNONYMS_PAST[PRESENT_TO_PAST_OPENERS[rootVerb]?.toLowerCase() || openerLow]
    if (!pool || pool.length === 0) continue

    const replacement = pool[(count - 3) % pool.length]
    const varied = `${replacement}${m[2]}`
    if (b.rewrittenText !== undefined) b.rewrittenText = varied
    if (b.rewritten !== undefined) b.rewritten = varied
    if (b.readyToUseRewrite !== undefined) b.readyToUseRewrite = varied
    issuesFixed.push(`${b.bulletId || 'bullet'}: varied repeated opener (${m[1]} -> ${replacement})`)
  }
}

export async function runResumeQaCritic({
  summary = '',
  originalSummary = '',
  bullets = [],
  categorizedSkills = null,
  skillsToProve = [],
  verifiedYoe = '',
  targetRole = 'Professional',
  model = 'openai/gpt-oss-120b',
  fallbackModel = 'google/gemini-2.5-flash',
  signal = null,
} = {}) {
  // Always run deterministic safety sweep first
  const localPass = applyDeterministicQaSweep({ summary, bullets, verifiedYoe, targetRole })
  let currentSummary = localPass.summary
  let currentBullets = localPass.bullets
  const allIssuesFixed = [...localPass.issuesFixed]

  if (currentBullets.length === 0) {
    // Unchanged-bullet & literal-substring metadata guard
  currentBullets = currentBullets.map((b) => {
    const rwText = String(b?.rewrittenText || b?.rewritten || b?.readyToUseRewrite || '').trim()
    const origText = String(b?.original || b?.originalText || '').trim()
    if (!rwText || (!b?.isNewAdded && origText && rwText === origText)) {
      return { ...b, addedMetrics: [], addedKeywords: [] }
    }
    const rwLow = rwText.toLowerCase()
    return {
      ...b,
      ...(Array.isArray(b.addedKeywords) ? { addedKeywords: b.addedKeywords.filter((k) => rwLow.includes(String(k).toLowerCase())) } : {}),
      ...(Array.isArray(b.addedMetrics) ? { addedMetrics: b.addedMetrics.filter((m) => rwLow.includes(String(m).toLowerCase())) } : {}),
    }
  })

  console.log(`[ResumeQACritic] fixedCount=${allIssuesFixed.length} issuesFixed=${JSON.stringify(allIssuesFixed)}`)
    return { summary: currentSummary, bullets: currentBullets, categorizedSkills, fixedCount: allIssuesFixed.length, issuesFixed: allIssuesFixed }
  }

  let lastTokens = null
  const qaMessages = [
    {
      role: 'system',
      content: `You are the final Magic QA Critic Agent reviewing a complete updated resume for ${targetRole} (${verifiedYoe}).
Actively rewrite ANY flagged or defective bullet that:
1. Uses enterprise $M revenue/investment, TB scale, multi-million users, or speculative organizational/executive claims (e.g., "senior leadership", "organization-wide", "enterprise-wide") on a "projects" bullet or IC analyst bullet where "original" had no $/scale.
2. Stacks 3+ newly invented metrics in one bullet, or dropped any original number/timeframe (flagged "dropped_original_metric" — restore the exact original metric/count!).
3. Forces a domain-mismatched skill into an unrelated role, or uses a generic AI/productivity tool as the bullet centerpiece instead of Outcome-First phrasing (lead with business outcome, e.g., "Cut issue-investigation turnaround by ~40% by synthesizing...", never "Streamline ... with Microsoft Copilot").
4. Has any grammar, stemmed typo (Examin, Replac, Compar), broken verb (Automate partner, Review on past roles, bare "Prototype " at bullet start, intra-bullet tense splits, or mixed past/present openers across bullets in the same role — especially isCurrentRole=true roles), AI cliché, repeated "100%", or ${verifiedYoe} mismatch.
5. Preserve Exact Financial/Metric Qualifiers, Original Tech Stack & Logical Causality: When "original", "originalSummary", or "summary" contains a $ or % figure with a qualifier (e.g., "estimated $1.5M+ in annual cost-containment opportunities", "approximately $120K"), preserve its EXACT headline $ figures and qualifiers ("cost-containment opportunities", "approximately $120K") — NEVER drop verified $ figures when tightening summary length, NEVER upgrade "opportunities" to "savings", and never contradict bullet numbers. Reject illogical causal links (e.g., "Applying <process mapping> to maintain traceability" or "to support forecasting" when unrelated). Verify NO technical tool, model, or framework present in "original" (e.g. Python, Med-PaLM, RAG, FAISS) was deleted in "rewritten" — restore any dropped original tool.
6. Check that "categorizedSkills" has NO duplicate synonyms and NO newly added skill that isn't backed by at least one bullet or the summary (note any issues in "issuesFixed").

Return ONLY valid JSON:
{
  "fixedSummary": "string (only if summary needed a fix, else empty string)",
  "bulletFixes": [
    { "bulletId": "string", "rewritten": "string", "issue": "string" }
  ],
  "issuesFixed": ["string"]
}`,
    },
    {
      role: 'user',
      content: JSON.stringify({
        verifiedYoe,
        targetRole,
        summary: currentSummary,
        ...(originalSummary ? { originalSummary } : {}),
        categorizedSkills,
        ...(Array.isArray(skillsToProve) && skillsToProve.length > 0 ? { skillsToProve } : {}),
        bullets: currentBullets.map((b) => ({
          bulletId: b.bulletId,
          section: b.section || (/^proj/i.test(String(b.bulletId || '')) ? 'projects' : 'experience'),
          company: b.company || '',
          roleTitle: b.roleTitle || '',
          original: b.original || b.originalText || '',
          rewritten: b.rewrittenText || b.rewritten || b.readyToUseRewrite || '',
          ...(Array.isArray(b.flags) && b.flags.length > 0 ? { flags: b.flags } : {}),
        })),
      }),
    },
  ]
  try {
    let res
    try {
      res = await llmGateway.generate({
        purpose: 'resume_qa_critic',
        model,
        preferredProvider: 'openrouter',
        excludeProvider: 'groq',
        responseFormat: 'json_object',
        reasoning: { effort: 'low' },
        temperature: 0.1,
        maxTokens: 8192,
        signal,
        messages: qaMessages,
      })
    } catch (primaryErr) {
      if (fallbackModel && fallbackModel !== model) {
        console.warn(`[ResumeQACritic] Primary model ${model} failed (${primaryErr?.message}); falling back to ${fallbackModel}`)
        res = await llmGateway.generate({
          purpose: 'resume_qa_critic',
          model: fallbackModel,
          preferredProvider: 'openrouter',
          excludeProvider: 'groq',
          responseFormat: 'json_object',
          reasoning: { effort: 'low' },
          temperature: 0.1,
          maxTokens: 8192,
          signal,
          messages: qaMessages,
        })
      } else {
        throw primaryErr
      }
    }

    lastTokens = res?.tokens || null
    const rawQaText = String(res?.text || '')
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim()
    let parsed = null
    try {
      parsed = JSON.parse(rawQaText)
    } catch {
      parsed = ResumeAgentValidator.cleanAndParse(rawQaText)
    }
    if (parsed && typeof parsed === 'object') {
      if (parsed.fixedSummary && typeof parsed.fixedSummary === 'string' && parsed.fixedSummary.trim()) {
        currentSummary = normalizeAtsPunctuation(parsed.fixedSummary).trim()
      }
      if (Array.isArray(parsed.bulletFixes) && parsed.bulletFixes.length > 0) {
        const fixMap = new Map(parsed.bulletFixes.map((f) => [f.bulletId, f]))
        currentBullets = currentBullets.map((b) => {
          const fix = fixMap.get(b.bulletId)
          if (!fix?.rewritten) return b
          const cleanFix = normalizeAtsPunctuation(fix.rewritten).trim()
          return {
            ...b,
            ...(b.rewrittenText !== undefined ? { rewrittenText: cleanFix } : {}),
            ...(b.rewritten !== undefined ? { rewritten: cleanFix } : {}),
            ...(b.readyToUseRewrite !== undefined ? { readyToUseRewrite: cleanFix } : {}),
          }
        })
      }
      if (Array.isArray(parsed.issuesFixed)) {
        allIssuesFixed.push(...parsed.issuesFixed.map(String))
      }
    }
  } catch (err) {
    console.error('[ResumeQACritic] LLM critic failed:', err?.message || err, {
      statusCode: err?.statusCode,
      provider: err?.provider,
      model,
    })
  }

  // Re-enforce uniform present tense on current roles / past tense on ended roles after LLM critic fixes
  enforceUniformRoleTense(currentBullets, allIssuesFixed)
  varyRepetitiveOpeners(currentBullets, allIssuesFixed)

  // Unchanged-bullet & literal-substring metadata guard + ATS punctuation normalization
  currentBullets = currentBullets.map(({ flags: _flags, ...b }) => {
    const rwText = normalizeAtsPunctuation(String(b?.rewrittenText || b?.rewritten || b?.readyToUseRewrite || '')).trim()
    const origText = normalizeAtsPunctuation(String(b?.original || b?.originalText || '')).trim()
    if (!rwText || (!b?.isNewAdded && origText && rwText === origText)) {
      return { ...b, addedMetrics: [], addedKeywords: [] }
    }
    const rwLow = rwText.toLowerCase()
    return {
      ...b,
      ...(b.rewrittenText !== undefined ? { rewrittenText: rwText } : {}),
      ...(b.rewritten !== undefined ? { rewritten: rwText } : {}),
      ...(b.readyToUseRewrite !== undefined ? { readyToUseRewrite: rwText } : {}),
      ...(Array.isArray(b.addedKeywords)
        ? { addedKeywords: b.addedKeywords.map((k) => normalizeAtsPunctuation(String(k)).trim()).filter((k) => k && rwLow.includes(k.toLowerCase()) && (b.isNewAdded || !hasSkillOrSynonym(origText, k))) }
        : {}),
      ...(Array.isArray(b.addedMetrics)
        ? { addedMetrics: b.addedMetrics.map((m) => normalizeAtsPunctuation(String(m)).trim()).filter((m) => m && rwLow.includes(m.toLowerCase())) }
        : {}),
    }
  })

  const normalizedCategorizedSkills = categorizedSkills && typeof categorizedSkills === 'object'
    ? Object.fromEntries(
        Object.entries(categorizedSkills).map(([cat, skills]) => {
          const splitAgileWaterfall = []
          for (const rawSk of Array.isArray(skills) ? skills : []) {
            const sk = normalizeAtsPunctuation(String(rawSk)).trim()
            if (!sk) continue
            const agileMatch = sk.match(/^Agile\s*\(([^)]+)\)$/i)
            if (agileMatch && /\bwaterfall\b/i.test(agileMatch[1])) {
              const inner = agileMatch[1].split(',').map((s) => s.trim()).filter((s) => s && !/^waterfall$/i.test(s))
              splitAgileWaterfall.push(inner.length > 0 ? `Agile (${inner.join(', ')})` : 'Agile')
              splitAgileWaterfall.push('Waterfall')
            } else {
              splitAgileWaterfall.push(sk)
            }
          }
          const seen = new Set()
          const deduped = splitAgileWaterfall.filter((s) => {
            const k = s.toLowerCase()
            if (seen.has(k)) return false
            seen.add(k)
            return true
          })
          return [normalizeAtsPunctuation(String(cat)).trim(), deduped]
        })
      )
    : categorizedSkills

  console.log(`[ResumeQACritic] fixedCount=${allIssuesFixed.length} issuesFixed=${JSON.stringify(allIssuesFixed)}`)
  return {
    summary: normalizeAtsPunctuation(currentSummary),
    bullets: currentBullets,
    categorizedSkills: normalizedCategorizedSkills,
    fixedCount: allIssuesFixed.length,
    issuesFixed: allIssuesFixed,
    tokens: lastTokens,
  }
}

export default {
  applyDeterministicQaSweep,
  runResumeQaCritic,
}
