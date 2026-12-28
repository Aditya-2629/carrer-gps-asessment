/**
 * Resume QA Critic — final quality gate (check, don't write).
 *
 * Production path: runFullResumeRewritePass already runs code checks
 * (rewriteGuards) + critic (rewriteCritic) + model fix rounds, so
 * reportGeneration no longer calls this separately. This entry point is
 * kept for direct/manual QA of an assembled rewrite with the same design:
 * code catches, critic judges, the writer model fixes. Code never swaps
 * verbs or rewrites sentences itself — the deterministic sweep helpers
 * below are legacy exports (applyDeterministicQaSweep /
 * enforceUniformRoleTense) retained only for compatibility, not used here.
 * Critic failure returns an honest degraded qualityGate, never a fake pass.
 * Primary GPT-OSS 120B OpenRouter, fallback ON (inside OpenRouter), flagged when used.
 */

import { llmGateway } from '../../../ai/gateway/llmGateway.js'
import { ResumeAgentValidator } from '../resumeAgent.validator.js'
import { normalizeAtsPunctuation, hasSkillOrSynonym } from '../synthesis/fullResumeRewrite.js'
import { checkRewrite, buildAdminFlags } from './rewriteGuards.js'
import { runRewriteCritic, buildFixRetryMessages, runDeterministicResumeCritic, revalidateCriticIssuesAgainstShipped, actionableFixIssues } from './rewriteCritic.js'
const s67=(v)=>typeof v==='string'?v:'' // Round67: array/object garbage asal text nahi

import { computeAdminTriage } from './adminTriage.js'
import { formatCodeErrorReasons } from '../../../utils/qualityGateLog.js'
import { ensureNonEmptyRewrites } from '../../../utils/emptyRewriteGuard.js'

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
  const orig = s67(original).trim()
  const rw = s67(rewritten).trim()
  if (!orig || !rw) return []
  const tokens = orig.match(/\$?\d[\d,.]*\s*(?:[%KMBkmb+]|-\d+[%KMBkmb+]?)?|\b(?:two|three|four|five|six|seven|eight|nine|ten)\s+(?:days?|weeks?|months?|years?|hours?|releases?|teams?|systems?)\b/gi) || []
  const rwLow = rw.toLowerCase().replace(/,/g, '')
  const dropped = []
  for (const tok of tokens) {
    const cleanTok = tok.trim()
    const numMatch = cleanTok.replace(/,/g, '').match(/\d+(?:\.\d+)?/)
    if (numMatch) {
      const rwNums = new Set((rw.match(/\d+(?:\.\d+)?/g) || []))
      if (!rwNums.has(numMatch[0])) dropped.push(cleanTok)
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
      (b) => b.isCurrentRole === true || /\b(?:present|current|now)\b/i.test(String(b.dates || '')) // Round80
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

    const isCurrent = b.section !== 'projects' && (b.isCurrentRole === true || /\b(?:present|current|now)\b/i.test(String(b.dates || '')))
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
  signal = null,
  canonicalResume = {},
  brief = null,
  existingSkills = [],
  missingSkills = [],
  outputSections = null,
  llmGenerate = null,
  criticTimeoutMs = 60000,
} = {}) {
  const generate = typeof llmGenerate === 'function'
    ? llmGenerate
    : (params) => llmGateway.generate(params)
  let currentSummary = normalizeAtsPunctuation(String(summary || '')).trim()
  let currentBullets = (Array.isArray(bullets) ? bullets : []).map((b) => ({
    ...b,
    rewritten: normalizeAtsPunctuation(String(b?.rewritten || b?.rewrittenText || b?.readyToUseRewrite || '')).trim(),
  }))

  const runChecks = () => checkRewrite({
    canonicalResume,
    bullets: currentBullets,
    summary: currentSummary,
    originalSummary: typeof originalSummary === 'string' ? originalSummary : (originalSummary?.text || ''),
    verifiedYoe,
    brief,
    // Check the assembled OUTPUT sections the caller passes; copying
    // canonical sections in here made section-loss checks a tautology.
    outputSections: outputSections || { categorizedSkills },
    existingSkills,
    targetSkills: [...(missingSkills || []), ...(skillsToProve || [])],
    knownBulletIds: currentBullets.filter((b) => !b.isNewAdded).map((b) => b.bulletId).filter(Boolean),
  })

  let checks = runChecks()
  const critic = await runRewriteCritic({
    llmGenerate: generate,
    summary: currentSummary,
    originalSummary: typeof originalSummary === 'string' ? originalSummary : (originalSummary?.text || ''),
    bullets: currentBullets,
    brief,
    codeReviewIssues: checks.reviews,
    targetRole,
    verifiedYoe,
    model,
    timeoutMs: criticTimeoutMs,
    signal,
  })

  const issues = [...checks.errors, ...(critic.issues || [])]
  const issuesFixed = []
  let fixError = null
  // Lane D: no writer-actionable precisely-located fault = no paid
  // generic fix round; code/admin faults stay flagged below.
  if (actionableFixIssues(issues, { bullets: currentBullets, summary: currentSummary }).length > 0) {
    try {
      const res = await generate({
        purpose: 'full_resume_rewrite',
        model,
        preferredProvider: 'openrouter',
        allowFallback: true,
        responseFormat: 'json_object',
        reasoning: { effort: 'low' },
        temperature: 0.2,
        maxTokens: 6000,
        signal,
        messages: buildFixRetryMessages({
          bullets: currentBullets, issues, summary: currentSummary,
          originalSummary: typeof originalSummary === 'string' ? originalSummary : (originalSummary?.text || ''),
          brief, targetRole, verifiedYoe,
        }),
      })
      const raw = String(res?.text || '').replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '').trim()
      let parsed = null
      try { parsed = JSON.parse(raw) } catch { parsed = ResumeAgentValidator.cleanAndParse(raw) }
      if (!parsed || typeof parsed !== 'object') throw new Error('fix_output_unusable')
      if (typeof parsed.fixedSummary === 'string' && parsed.fixedSummary.trim()) {
        currentSummary = normalizeAtsPunctuation(parsed.fixedSummary).trim()
      }
      const fixMap = new Map((Array.isArray(parsed.bullets) ? parsed.bullets : []).map((f) => [f.bulletId, f]))
      currentBullets = currentBullets.map((b) => {
        const fix = fixMap.get(b.bulletId)
        if (!fix?.rewritten) return b
        issuesFixed.push(`${b.bulletId}: model fix applied`)
        const cleanFix = normalizeAtsPunctuation(fix.rewritten).trim()
        return {
          ...b,
          rewritten: cleanFix,
          ...(b.rewrittenText !== undefined ? { rewrittenText: cleanFix } : {}),
          ...(b.readyToUseRewrite !== undefined ? { readyToUseRewrite: cleanFix } : {}),
          ...(Array.isArray(fix.addedMetrics) ? { addedMetrics: fix.addedMetrics } : {}),
          ...(Array.isArray(fix.addedKeywords) ? { addedKeywords: fix.addedKeywords } : {}),
        }
      })
      checks = runChecks()
    } catch (err) {
      fixError = String(err?.message || err)
      console.warn('[ResumeQACritic] Model fix round failed:', fixError)
    }
  }

  // Metadata honesty: addedKeywords/addedMetrics must literally appear,
  // and suggested metrics stay flagged suggested_unverified for admin.
  currentBullets = currentBullets.map((b) => {
    const rwLow = String(b.rewritten || '').toLowerCase()
    const addedMetrics = (Array.isArray(b.addedMetrics) ? b.addedMetrics : [])
      .map((m) => normalizeAtsPunctuation(String(m)).trim())
      .filter((m) => m && rwLow.includes(m.toLowerCase()))
    return {
      ...b,
      ...(Array.isArray(b.addedKeywords)
        ? { addedKeywords: b.addedKeywords.map((k) => normalizeAtsPunctuation(String(k)).trim()).filter((k) => k && rwLow.includes(k.toLowerCase()) && (b.isNewAdded || !hasSkillOrSynonym(b.original || b.originalText || '', k))) }
        : {}),
      addedMetrics,
      metricStatus: addedMetrics.length > 0 ? 'suggested_unverified' : 'none',
      needsMetricConfirmation: addedMetrics.length > 0,
      needsConfirmation: Boolean(b.isNewAdded || addedMetrics.length > 0),
    }
  })

  // Verify5: QA output never ships an empty rewrite.
  const emptyGuard = ensureNonEmptyRewrites(currentBullets,
    { source: 'resume_qa_critic' })
  currentBullets = emptyGuard.bullets
  const adminFlags = buildAdminFlags(currentBullets, { missingSkills, existingSkills, skillsToProve })
  if (emptyGuard.flag) adminFlags.push(emptyGuard.flag)
  const deterministicFinal = runDeterministicResumeCritic({
    bullets: currentBullets, summary: currentSummary,
    originalSummary: typeof originalSummary === 'string' ? originalSummary : (originalSummary?.text || ''),
  })
  // Verify10 Lane C: revalidate pre-fix critic issues against the
  // shipped summary/bullets (stale summary_coverage + declared
  // suggested-metric complaints are not unresolved errors).
  const shippedCritic = revalidateCriticIssuesAgainstShipped(
    critic.issues || [], {
      bullets: currentBullets, summary: currentSummary, targetRole,
      originalSummary: typeof originalSummary === 'string' ? originalSummary : (originalSummary?.text || ''),
      skills: existingSkills || [],
      categorizedSkills: categorizedSkills || null,
    })
  const criticUnresolved =
    (critic.status === 'issues_found' && shippedCritic.kept.length > 0) ||
    deterministicFinal.issues.length > 0
  const finalCriticStatus = criticUnresolved ? 'issues_found'
    : critic.degraded ? 'degraded' : 'passed'
  const adminTriage = computeAdminTriage({
    adminFlags, codeErrors: checks.errors, codeReviews: checks.reviews,
    criticStatus: finalCriticStatus, criticDegraded: Boolean(critic.degraded),
    criticUnresolved, deterministicIssues: deterministicFinal.issues,
    degraded: Boolean(fixError),
  })
  const qualityGate = {
    codeChecks: { passed: checks.passed, errors: checks.errors, reviews: checks.reviews },
    critic: {
      status: finalCriticStatus, llmStatus: critic.status,
      degraded: Boolean(critic.degraded),
      reason: critic.reason || null,
      issues: [...new Map([...deterministicFinal.issues, ...shippedCritic.kept]
        .map((i) => [`${i.bulletId || ''}|${i.type}|${i.detail || ''}`, i])).values()],
      llmIssues: critic.issues || [], deterministicFinal,
      vetoedStaleIssues: shippedCritic.vetoed,
      vetoedCriticIssues: critic.vetoedCriticIssues || [],
      model: critic.model || model,
      provider: critic.provider || null, fallbackTriggered: critic.fallbackTriggered === true,
      fallbackTrace: critic.fallbackTrace || [],
    },
    modelFallback: { fallbackTriggered: critic.fallbackTriggered === true, actualModel: critic.model || model },
    degraded: critic.fallbackTriggered === true,
    fixError,
    remainingIssues: checks.issues,
    adminFlags,
    // No fake-clean: critic issues are not re-verified after the fix
    // round, and remaining review issues stay visible to admin.
    criticUnresolved,
    adminTriage,
    adminSendChecklistRequired: adminTriage.adminSendChecklistRequired,
    needsAdminReview: adminTriage.needsAdminReview,
  }
  console.log(`[ResumeQACritic] codeErrors=${checks.errors.length} reviews=${checks.reviews.length} critic=${critic.status}${critic.degraded ? ` (${critic.reason})` : ''} fixed=${issuesFixed.length}`)
  if (checks.errors.length) console.warn(`[ResumeQACritic] codeErrorReasons (${checks.errors.length}): ${formatCodeErrorReasons(checks.errors)}`)
  if (checks.reviews.length) console.log(`[ResumeQACritic] codeReviewReasons (${checks.reviews.length}): ${formatCodeErrorReasons(checks.reviews)}`)
  return {
    summary: currentSummary,
    bullets: currentBullets,
    categorizedSkills,
    fixedCount: issuesFixed.length,
    issuesFixed,
    qualityGate,
    adminFlags,
    tokens: critic.tokens || null,
  }
}

export default {
  applyDeterministicQaSweep,
  runResumeQaCritic,
}
