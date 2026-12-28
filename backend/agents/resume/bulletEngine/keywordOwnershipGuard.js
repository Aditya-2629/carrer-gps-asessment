/**
 * Keyword-retention + ownership-inflation REPAIR guard
 * (28 Dec 2026, Alekya GPT-OSS verify6).
 *
 * checkBulletEngine already DETECTED keyword_dropped /
 * ownership_inflation, but detection only flagged for admin — the
 * shipped bullet still lost the keywords / kept the inflated verb:
 *   exp_002_b01 "MERN stack (MongoDB, Express.js, React, Node.js)"
 *     -> "MERN stack" (React/Node.js/MongoDB/Express.js dropped,
 *        plus garble "patient care, recorded, and provider ...")
 *   exp_002_b05 "Contributed to decomposing ... on Azure
 *     Kubernetes Service (AKS)" -> "Decomposed ... on AKS"
 *     (Kubernetes/Azure dropped, contributed -> decomposed solo)
 *   exp_003_b06 "Supported product features ..." -> "Delivered ..."
 * proofReport.keywordRetention.dropped listed all 6 drops and they
 * shipped anyway. This pass repairs deterministically before ship:
 *
 *  1. Keyword retention: every proven keyword of the original
 *     bullet that the rewrite dropped is reinserted —
 *     parenthetical expansion restored after its retained anchor
 *     ("MERN stack (MongoDB, Express.js, React, Node.js)"), a
 *     retained acronym expanded back to its original full name
 *     ("AKS" -> "Azure Kubernetes Service (AKS)"), otherwise a
 *     ", using X and Y" clause before the final period / weave
 *     clause. If reinsertion cannot be done cleanly (over length
 *     cap, garbled list in the rewrite, still missing afterwards)
 *     the bullet reverts to the original text and its added
 *     metric/keyword declarations are cleared + flagged. A
 *     keyword-dropped rewrite never ships silently.
 *  2. Ownership inflation: a weak/collaborative original opener
 *     (contributed/supported/collaborated/partnered/helped/
 *     assisted/participated, present or past) rewritten with a
 *     solo delivery/ownership verb (led/drove/decomposed/
 *     delivered/owned/built/...) is restored to the original
 *     ownership level, tense-aware (current role = present base
 *     form, past role = past form). Managing/coordinating only
 *     escalates against led-class verbs. A strong verb the
 *     original itself used solo (clause-initial) is exempt.
 *     Unrepairable shapes revert to the original.
 *
 * Pure deterministic code, no LLM, input not mutated.
 */

import { classifyBullet, SKILL_ALIASES, isNonUseForSkill, skillProvenByVerbForm } from './bulletParser.js'
import { wordBoundaryIncludes, foldUnicode } from '../validation/rewriteGuards.js'

const s = (v) => (typeof v === 'string' ? v : '')
const escRe = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// ------------------------------------------------------------------
// Verb dictionary: base -> [past, gerund]. Present bullet form is
// the base form (Support / Contribute to / Partner with ...).
// ------------------------------------------------------------------
const VERB_FORMS = {
  support: ['supported', 'supporting'], assist: ['assisted', 'assisting'],
  help: ['helped', 'helping'], contribute: ['contributed', 'contributing'],
  collaborate: ['collaborated', 'collaborating'],
  partner: ['partnered', 'partnering'],
  participate: ['participated', 'participating'],
  coordinate: ['coordinated', 'coordinating'],
  manage: ['managed', 'managing'],
  lead: ['led', 'leading'], drive: ['drove', 'driving'],
  own: ['owned', 'owning'], spearhead: ['spearheaded', 'spearheading'],
  direct: ['directed', 'directing'], head: ['headed', 'heading'],
  deliver: ['delivered', 'delivering'], decompose: ['decomposed', 'decomposing'],
  build: ['built', 'building'], develop: ['developed', 'developing'],
  create: ['created', 'creating'], implement: ['implemented', 'implementing'],
  design: ['designed', 'designing'], architect: ['architected', 'architecting'],
  launch: ['launched', 'launching'], ship: ['shipped', 'shipping'],
  orchestrate: ['orchestrated', 'orchestrating'],
  pioneer: ['pioneered', 'pioneering'], establish: ['established', 'establishing'],
  found: ['founded', 'founding'], engineer: ['engineered', 'engineering'],
  automate: ['automated', 'automating'], integrate: ['integrated', 'integrating'],
  migrate: ['migrated', 'migrating'], translate: ['translated', 'translating'],
  convert: ['converted', 'converting'], configure: ['configured', 'configuring'],
  deploy: ['deployed', 'deploying'], secure: ['secured', 'securing'],
  optimize: ['optimized', 'optimizing'], optimise: ['optimised', 'optimising'],
  refactor: ['refactored', 'refactoring'], modernize: ['modernized', 'modernizing'],
  streamline: ['streamlined', 'streamlining'],
  consolidate: ['consolidated', 'consolidating'],
  restructure: ['restructured', 'restructuring'],
  revamp: ['revamped', 'revamping'], overhaul: ['overhauled', 'overhauling'],
  introduce: ['introduced', 'introducing'], institute: ['instituted', 'instituting'],
  author: ['authored', 'authoring'], code: ['coded', 'coding'],
  program: ['programmed', 'programming'], produce: ['produced', 'producing'],
  prepare: ['prepared', 'preparing'], write: ['wrote', 'writing'],
  analyze: ['analyzed', 'analyzing'], analyse: ['analysed', 'analysing'],
  test: ['tested', 'testing'], validate: ['validated', 'validating'],
  remediate: ['remediated', 'remediating'], resolve: ['resolved', 'resolving'],
  maintain: ['maintained', 'maintaining'], operate: ['operated', 'operating'],
  administer: ['administered', 'administering'],
  provision: ['provisioned', 'provisioning'],
  containerize: ['containerized', 'containerizing'],
  redesign: ['redesigned', 'redesigning'], rebuild: ['rebuilt', 'rebuilding'],
  replace: ['replaced', 'replacing'], retire: ['retired', 'retiring'],
  roll: ['rolled', 'rolling'],
}
const FORM_TO_BASE = new Map()
for (const [base, [past, gerund]] of Object.entries(VERB_FORMS)) {
  FORM_TO_BASE.set(base, base)
  FORM_TO_BASE.set(past, base)
  FORM_TO_BASE.set(gerund, base)
  FORM_TO_BASE.set(`${base}s`, base) // supports / delivers / leads
  if (base.endsWith('e')) FORM_TO_BASE.set(`${base.slice(0, -1)}s`, base)
}

// Weak/collaborative ownership level. supported-class (1) sits
// below contributed-class (2); a rung up either way is inflation.
const WEAK_LEVEL = {
  support: 1, assist: 1, help: 1, participate: 1,
  contribute: 2, collaborate: 2, partner: 2,
}
// Mid ownership: managing/coordinating work is real ownership of
// the process; only a led-class verb inflates it.
const MID_BASES = new Set(['manage', 'coordinate'])
const LED_BASES = new Set(['lead', 'drive', 'own', 'spearhead', 'direct', 'head'])
const STRONG_BASES = new Set([
  ...LED_BASES,
  'deliver', 'decompose', 'build', 'develop', 'create', 'implement',
  'design', 'architect', 'launch', 'ship', 'manage', 'orchestrate',
  'pioneer', 'establish', 'found', 'engineer', 'automate', 'integrate',
  'migrate', 'translate', 'convert', 'configure', 'deploy', 'secure',
  'optimize', 'optimise', 'refactor', 'modernize', 'streamline',
  'consolidate', 'restructure', 'revamp', 'overhaul', 'introduce',
  'institute', 'author', 'code', 'program', 'produce', 'prepare',
  'write', 'analyze', 'analyse', 'test', 'validate', 'remediate',
  'resolve', 'maintain', 'operate', 'administer', 'provision',
  'containerize', 'redesign', 'rebuild', 'replace', 'retire',
])

const openerOf = (text) => {
  const m = foldUnicode(s(text)).trim().match(/^([A-Za-z][A-Za-z'-]*)\b/)
  return m ? m[1].toLowerCase() : ''
}
const baseOf = (form) => FORM_TO_BASE.get(String(form || '').toLowerCase()) || null

/**
 * Strong verbs the ORIGINAL used solo (clause-initial: opener, or
 * after ; / , and / then / and). "Contributed to decomposing ...
 * and optimized queries" — optimized is solo-original (exempt),
 * decomposing is subordinate to contributed (not exempt).
 */
function originalSoloStrongBases(original) {
  const text = foldUnicode(s(original)).trim()
  const bases = new Set()
  const re = /(?:^|[.;]\s*|,\s*(?:and\s+)?|\band\s+|\bthen\s+)([A-Za-z][A-Za-z'-]*)\b/g
  for (const m of text.matchAll(re)) {
    const base = baseOf(m[1])
    if (base && STRONG_BASES.has(base)) bases.add(base)
  }
  return bases
}

/**
 * Detect ownership-verb escalation of a weak original opener.
 * Returns null, or { weakBase, weakLevel, strongBase, strongForm,
 * position: 'opener'|'clause', index, matchLength, conjunction }.
 */
export function detectOwnershipInflation(original, rewritten) {
  const orig = foldUnicode(s(original)).trim()
  const rw = foldUnicode(s(rewritten)).trim()
  if (!orig || !rw) return null
  const weakBase = baseOf(openerOf(orig))
  const isWeak = weakBase && weakBase in WEAK_LEVEL
  const isMid = weakBase && MID_BASES.has(weakBase)
  if (!isWeak && !isMid) return null
  const solo = originalSoloStrongBases(orig)

  // Opener position.
  const rwOpener = openerOf(rw)
  if (/^co-led$/i.test(rwOpener)) {
    // Co-led is contributed-class: inflation only over supported.
    if (isWeak && WEAK_LEVEL[weakBase] < 2) {
      return { weakBase, weakLevel: WEAK_LEVEL[weakBase], strongBase: 'lead',
        strongForm: rwOpener, position: 'opener', index: 0,
        matchLength: rwOpener.length, conjunction: '' }
    }
    return null
  }
  const rwBase = baseOf(rwOpener)
  if (rwBase && rwBase !== weakBase) {
    if (isWeak && rwBase in WEAK_LEVEL && WEAK_LEVEL[rwBase] > WEAK_LEVEL[weakBase]) {
      return { weakBase, weakLevel: WEAK_LEVEL[weakBase], strongBase: rwBase,
        strongForm: rwOpener, position: 'opener', index: 0,
        matchLength: rwOpener.length, conjunction: '', weakRungUp: true }
    }
    const escalates = isWeak
      ? STRONG_BASES.has(rwBase)
      : LED_BASES.has(rwBase)
    if (escalates && !solo.has(rwBase)) {
      return { weakBase, weakLevel: isWeak ? WEAK_LEVEL[weakBase] : 2,
        strongBase: rwBase, strongForm: rwOpener, position: 'opener',
        index: 0, matchLength: rwOpener.length, conjunction: '' }
    }
  }
  if (rwBase === weakBase || (rwBase && rwBase in WEAK_LEVEL)) {
    // Opener kept at/below original level; a later solo clause can
    // still escalate ("Supported X and delivered Y" where the
    // original never delivered solo).
    const re = /([.;]\s*|,\s*(?:and\s+)?|\band\s+|\bthen\s+)([A-Za-z][A-Za-z'-]*)\b/g
    for (const m of rw.matchAll(re)) {
      const base = baseOf(m[2])
      if (!base || base === weakBase || base in WEAK_LEVEL) continue
      const escalates = isWeak ? STRONG_BASES.has(base) : LED_BASES.has(base)
      if (escalates && !solo.has(base)) {
        return { weakBase, weakLevel: isWeak ? WEAK_LEVEL[weakBase] : 2,
          strongBase: base, strongForm: m[2].toLowerCase(),
          position: 'clause', index: m.index, matchLength: m[0].length,
          conjunction: m[1] }
      }
    }
  }
  return null
}

const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t)

/**
 * Weak-verb construction carrying the strong verb at the original
 * ownership level, tense-aware:
 *   contributed -> "Contributed to decomposing" / "Contribute to ..."
 *   supported   -> "Supported delivering" (object-swap case is
 *                  handled by the caller: "Supported product ...")
 *   collaborated/partnered -> "Collaborated to translate"
 *   helped      -> "Helped deliver"
 *   assisted    -> "Assisted in delivering"
 *   participated-> "Participated in delivering"
 *   managed/coordinated (vs led-class) -> verb swap only.
 */
function weakConstruction(weakBase, strongBase, present) {
  const weak = present ? weakBase : VERB_FORMS[weakBase][0]
  const gerund = VERB_FORMS[strongBase]?.[1]
  if (!gerund) return null
  switch (weakBase) {
    case 'contribute': return `${weak} to ${gerund}`
    case 'collaborate': case 'partner': return `${weak} to ${strongBase}`
    case 'help': return `${weak} ${strongBase}`
    case 'assist': case 'participate': return `${weak} in ${gerund}`
    case 'support': return `${weak} ${gerund}`
    case 'manage': case 'coordinate': return weak
    default: return null
  }
}

/**
 * Restore the original ownership level in the rewritten text.
 * Returns { text, changed, finding } — changed:false when there is
 * no inflation; text is the original bullet when the shape cannot
 * be repaired cleanly (caller clears declarations on revert).
 */
export function repairOwnershipInflation(original, rewritten, { isCurrentRole = false } = {}) {
  const orig = s(original).trim()
  const rw = foldUnicode(s(rewritten)).trim()
  const finding = detectOwnershipInflation(orig, rw)
  if (!finding) return { text: rw, changed: false, finding: null }
  // Present tense: current role, or the rewrite opener itself is
  // present/base form ("Decompose ...", "Deliver ...").
  const present = isCurrentRole === true ||
    finding.strongForm === finding.strongBase ||
    finding.strongForm === `${finding.strongBase}s`
  const weakPresent = present
  let text = null

  if (finding.position === 'opener') {
    const rest = rw.slice(finding.matchLength).replace(/^\s+/, '')
    // Object-swap: original weak verb took the same object the
    // strong verb now takes ("Supported product features" ->
    // "Delivered product features"): swap the verb only.
    const origRest = foldUnicode(orig).trim()
      .slice(openerOf(orig).length).replace(/^\s+(?:to|with|in|on)\s+/i, '').trim()
    const firstWords = (t) => t.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).slice(0, 2).join(' ')
    const sameObject = origRest && rest &&
      firstWords(origRest) === firstWords(rest.replace(/^(?:the|a|an)\s+/i, '')) ||
      (origRest && rest && firstWords(origRest.replace(/^(?:the|a|an)\s+/i, '')) === firstWords(rest))
    if (sameObject && ['support', 'assist', 'manage', 'coordinate'].includes(finding.weakBase)) {
      const weak = weakPresent ? finding.weakBase : VERB_FORMS[finding.weakBase][0]
      text = `${cap(weak)} ${rest}`
    } else if (finding.weakRungUp) {
      // Supported -> Contributed to X: restore supported + gerund
      // of the rung-up verb is wrong ("Supported contributing");
      // swap to the weak verb keeping its complement shape.
      const weak = weakPresent ? finding.weakBase : VERB_FORMS[finding.weakBase][0]
      const complement = rest.replace(/^to\s+/i, '')
      text = finding.weakBase === 'support' || finding.weakBase === 'assist'
        ? `${cap(weak)} ${complement}`
        : `${cap(weak)} to ${complement}`
    } else {
      const construction = weakConstruction(finding.weakBase, finding.strongBase, weakPresent)
      if (construction && rest) text = `${cap(construction)} ${rest}`
    }
  } else {
    // Clause position: "Supported X and delivered Y" ->
    // "Supported X and supported delivering Y" reads badly; use
    // the weak construction in lower case after the conjunction.
    const construction = weakConstruction(finding.weakBase, finding.strongBase, weakPresent)
    if (construction) {
      const before = rw.slice(0, finding.index)
      const after = rw.slice(finding.index + finding.matchLength)
      const conj = finding.conjunction
      const sep = /[.;]/.test(conj) ? `${conj.trim()} ` : conj
      text = `${before}${sep}${construction} ${after}`.replace(/\s{2,}/g, ' ')
      if (/[.;]/.test(conj)) {
        // Sentence-initial clause verb capitalises.
        text = text.replace(new RegExp(`([.;]\\s*)([a-z])`),
          (m, p, ch) => p + ch.toUpperCase())
      }
    }
  }

  if (!text || detectOwnershipInflation(orig, text)) {
    return { text: orig, changed: true, finding, reverted: true }
  }
  return { text, changed: text !== rw, finding, reverted: false }
}

// ------------------------------------------------------------------
// Keyword retention
// ------------------------------------------------------------------

export function skillPresentIn(text, skill) {
  const t = foldUnicode(s(text))
  if (!t || !s(skill)) return false
  if (wordBoundaryIncludes(t, skill) && !isNonUseForSkill(skill, t)) return true
  if (skillProvenByVerbForm(skill, t) && !isNonUseForSkill(skill, t)) return true
  if (String(skill).includes('(')) {
    const base = String(skill).replace(/\s*\(.*\)\s*$/, '').trim()
    if (base && wordBoundaryIncludes(t, base) && !isNonUseForSkill(base, t)) return true
  }
  const alias = SKILL_ALIASES[String(skill).toLowerCase()]
  return alias ? (wordBoundaryIncludes(t, alias) && !isNonUseForSkill(alias, t)) : false
}

export function droppedProvenKeywords(original, rewritten, { knownSkills = [], provenSkills = null } = {}) {
  const proven = provenSkills && provenSkills.length
    ? provenSkills.filter((x) => typeof x === 'string')
    : classifyBullet(s(original), { knownSkills }).provenSkills
  return proven.filter((sk) => !skillPresentIn(rewritten, sk))
}

const joinList = (items) => items.length <= 1
  ? (items[0] || '')
  : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`

/**
 * Garbled noun-list: "patient care, recorded, and provider
 * communication" — a lone past-participle item inside a noun list.
 * A verb list ("designed, developed, and deployed") has -ed items
 * throughout and is not garble. Reinserting keywords into a garbled
 * rewrite would ship the garble; such bullets revert instead.
 */
export function hasGarbledList(text) {
  const m = foldUnicode(s(text)).match(/([^,.;]+),\s+([a-z]+ed),\s+and\s+([^,.;]+)/i)
  if (!m) return false
  const firstLastWord = m[1].trim().split(/\s+/).pop().toLowerCase()
  return !/ed$/.test(firstLastWord)
}

export const KEYWORD_RESTORE_MAX_CHARS = 400

/**
 * Restore dropped proven keywords into the rewrite, or revert.
 * Returns { text, dropped, restored, method, reverted }.
 */
export function restoreDroppedKeywords(original, rewritten, { knownSkills = [], provenSkills = null } = {}) {
  const orig = s(original).trim()
  let text = foldUnicode(s(rewritten)).trim()
  const dropped = droppedProvenKeywords(orig, text, { knownSkills, provenSkills })
  if (!dropped.length) return { text, dropped: [], restored: [], method: null, reverted: false }
  if (hasGarbledList(text)) {
    return { text: orig, dropped, restored: [], method: 'reverted_garbled_rewrite', reverted: true }
  }
  const methods = []
  let remaining = [...dropped]

  // 1) Parenthetical expansion in the original whose anchor the
  //    rewrite kept: "MERN stack (MongoDB, Express.js, React,
  //    Node.js)" -> rewrite "MERN stack" gets the expansion back
  //    verbatim, exactly where the anchor sits.
  for (const m of orig.matchAll(/([A-Za-z][A-Za-z0-9+#./-]*\s+(?:stack|platform|suite|framework|service|system)?)\s*\(([^)]+)\)/gi)) {
    const anchor = m[1].trim()
    const expansion = m[2].trim()
    const covered = remaining.filter((sk) => skillPresentIn(expansion, sk))
    if (!covered.length) continue
    const anchorRe = new RegExp(`(?<![A-Za-z0-9])${escRe(anchor)}(?![A-Za-z0-9])(?!\\s*\\()`, 'i')
    if (!anchorRe.test(text)) continue
    text = text.replace(anchorRe, (hit) => `${hit} (${expansion})`)
    remaining = remaining.filter((sk) => !covered.includes(sk))
    methods.push('parenthetical_expansion_restored')
    if (!remaining.length) break
  }

  // 2) Retained acronym whose original full name carries the
  //    dropped keywords: "Azure Kubernetes Service (AKS)" ->
  //    rewrite "on AKS" expands back to the full name + acronym.
  if (remaining.length) {
    for (const m of orig.matchAll(/([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+)+)\s*\(([A-Z][A-Z0-9]{1,9})\)/g)) {
      const fullName = m[1].trim()
      const acronym = m[2].trim()
      const covered = remaining.filter((sk) => skillPresentIn(fullName, sk))
      if (!covered.length) continue
      const acroRe = new RegExp(`(?<![A-Za-z0-9])${escRe(acronym)}(?![A-Za-z0-9])`)
      if (!acroRe.test(text) || skillPresentIn(text, fullName)) continue
      text = text.replace(acroRe, `${fullName} (${acronym})`)
      remaining = remaining.filter((sk) => !covered.includes(sk))
      methods.push('acronym_expanded_to_original_full_name')
      if (!remaining.length) break
    }
  }

  // 3) Generic deterministic clause: ", using X and Y" before a
  //    trailing weave clause (", including ... as part of this
  //    work.") or the final period. Whole clause or revert —
  //    never a truncated half-clause.
  if (remaining.length) {
    const clause = `, using ${joinList(remaining)}`
    const weaveTail = text.match(/,\s*including\s+[^.;]*\bas part of this work\.?$/i)
    const candidate = weaveTail
      ? `${text.slice(0, weaveTail.index)}${clause}${weaveTail[0]}`
      : `${text.replace(/[.;\s]+$/, '')}${clause}.`
    if (candidate.length <= KEYWORD_RESTORE_MAX_CHARS) {
      text = candidate
      methods.push('keyword_clause_reinserted')
      remaining = []
    }
  }

  const stillDropped = droppedProvenKeywords(orig, text, { knownSkills, provenSkills })
  if (remaining.length || stillDropped.length || text.length > KEYWORD_RESTORE_MAX_CHARS) {
    return { text: orig, dropped, restored: [], method: 'reverted_keyword_restore_unclean', reverted: true }
  }
  return { text, dropped, restored: dropped, method: methods.join('+'), reverted: false }
}

// ------------------------------------------------------------------
// Combined guard over final bullets
// ------------------------------------------------------------------

/**
 * bullets: [{ bulletId, section, isCurrentRole, original, rewritten,
 *   addedKeywords, addedMetrics, isNewAdded, ... }]
 * Returns { bullets, repairs, flags } — repairs/flags carry one
 * entry per repaired bullet for admin visibility. A revert clears
 * addedKeywords/wovenMissingSkills/addedMetrics (they described
 * the dropped rewrite) and records what was removed.
 */
export function applyKeywordOwnershipGuard(bullets = [], { knownSkills = [] } = {}) {
  const repairs = []
  const out = (Array.isArray(bullets) ? bullets : []).map((b) => {
    if (!b || typeof b !== 'object' || Array.isArray(b)) return b
    const original = s(b.original).trim()
    const rewritten = foldUnicode(s(b.rewritten) || s(b.rewrittenText)).trim()
    if (!original || !rewritten || b.isNewAdded) return { ...b }
    const isCurrentRole = b.isCurrentRole === true && b.section !== 'projects'

    const own = repairOwnershipInflation(original, rewritten, { isCurrentRole })
    let text = own.text
    let reverted = own.reverted === true
    let kw = { dropped: [], restored: [], method: null }
    if (!reverted) {
      kw = restoreDroppedKeywords(original, text, { knownSkills })
      text = kw.text
      reverted = kw.reverted === true
    } else {
      kw = { dropped: droppedProvenKeywords(original, rewritten, { knownSkills }),
        restored: [], method: 'reverted_ownership_unclean' }
    }
    if (!own.changed && !kw.dropped.length) return { ...b }

    const repair = {
      bulletId: b.bulletId || null,
      kind: reverted ? 'keyword_ownership_reverted_to_original'
        : 'keyword_ownership_repaired',
      ownership: own.finding ? {
        weakBase: own.finding.weakBase, strongBase: own.finding.strongBase,
        strongForm: own.finding.strongForm, position: own.finding.position,
      } : null,
      droppedKeywords: kw.dropped,
      restoredKeywords: reverted ? [] : kw.restored,
      method: kw.method,
      before: rewritten,
      after: text,
      ...(reverted ? {
        removedAddedKeywords: Array.isArray(b.addedKeywords) ? [...b.addedKeywords] : [],
        removedAddedMetrics: Array.isArray(b.addedMetrics) ? [...b.addedMetrics] : [],
      } : {}),
      action: reverted
        ? `Rewrite ${own.finding ? `inflated ownership (${own.finding.weakBase} -> ${own.finding.strongForm})` : ''}${own.finding && kw.dropped.length ? ' and ' : ''}${kw.dropped.length ? `dropped proven keyword(s) ${kw.dropped.join(', ')}` : ''} and could not be repaired cleanly; reverted to the original bullet. Verify with the candidate before claiming more.`
        : `Rewrite ${own.finding ? `inflated ownership (${own.finding.weakBase} -> ${own.finding.strongForm}); restored to the original ownership level` : ''}${own.finding && kw.dropped.length ? '. ' : ''}${kw.dropped.length ? `Dropped proven keyword(s) ${kw.dropped.join(', ')} restored (${kw.method})` : ''}.`,
    }
    repairs.push(repair)
    const next = {
      ...b,
      rewritten: text,
      keywordOwnershipRepair: repair,
      needsConfirmation: true,
    }
    if (b.rewrittenText) next.rewrittenText = text
    if (b.text) next.text = text
    if (reverted) {
      next.addedKeywords = []
      next.wovenMissingSkills = []
      next.addedMetrics = []
      if (b.metricStatus) next.metricStatus = 'none'
      if (b.metricNote) next.metricNote = null
      if (b.keywordStatus) delete next.keywordStatus
    }
    return next
  })
  return { bullets: out, repairs, flags: repairs }
}

export default {
  detectOwnershipInflation, repairOwnershipInflation,
  droppedProvenKeywords, restoreDroppedKeywords, hasGarbledList,
  applyKeywordOwnershipGuard, KEYWORD_RESTORE_MAX_CHARS,
}
