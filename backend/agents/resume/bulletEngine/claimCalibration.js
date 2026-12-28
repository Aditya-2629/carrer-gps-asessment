/**
 * Claim calibration — deterministic repair pass on the exact bullets
 * that ship (overnight Unit A, 25 Dec 2026, local only).
 *
 * GOLDEN RULE (USP always up): suggested metrics stay, skills wall
 * stays, JD coverage does not fall, nothing is pointer/metric-cut.
 * This pass never deletes a bullet, a declared metric, a proven
 * keyword or a link. It only calibrates claims the original bullet
 * does not support:
 *
 *  1. Undeclared skill weave: a skill that appears in the rewritten
 *     bullet but was not proven in the original and is not declared
 *     in addedKeywords/wovenMissingSkills is a silent fake story.
 *     The skill mention is removed from the bullet (core story,
 *     metrics and proven keywords validated intact afterwards);
 *     the skill itself does NOT disappear — claimed/target skills
 *     go wall-only + prep-verify, invented skills (never claimed,
 *     never a JD target) go prep/admin-verify only, because putting
 *     a never-claimed tool in the wall would invent the claim.
 *     Declared weaves (addedKeywords / wovenMissingSkills, the
 *     anchor + admin-flag lane) are untouched.
 *  2. Ownership inflation: led/owned/spearheaded/drove wording is
 *     downgraded to contributed/supported ONLY where the original
 *     proof is weaker (supported/contributed/unknown). An original
 *     that itself says led/owned keeps its verb. No bullet is cut.
 *     Data-subject "categories drove variance" is not ownership.
 *  2b. Keyword retention + ownership-verb repair (verify6,
 *     28 Dec 2026): dropped proven keywords are reinserted
 *     (expansion/clause) or the bullet reverts; a weak original
 *     opener (contributed/supported/collaborated/partnered/
 *     helped) rewritten solo (decomposed/delivered/led/...)
 *     is restored to the original ownership level. The old
 *     delivery-verb ladder (supported -> delivered) is retired:
 *     verify6 named that exact move ownership inflation.
 *  3. Bolding perfect-or-off: unbalanced ** or spans bolding
 *     verbs/filler/whole clauses lose their markers (text kept);
 *     tool/metric/result spans stay, capped at 2 spans/bullet and
 *     <=18% bold chars (% result > scale > tool priority).
 *  4. Clean-version X placeholders never ship in a bullet: bracket
 *     X / $X / X% fragments are removed, story validated after.
 *     (Draft lane with capped yellow X lives in resumePlaceholders.)
 */

import { wordBoundaryIncludes, foldUnicode } from '../validation/rewriteGuards.js'
import {
  classifyBullet, detectOwnership, provenSkillsInBullet,
  canonicalSkillKey, SKILL_ALIASES, GENERIC_FUNCTION_SKILLS,
} from './bulletParser.js'
import { applyKeywordOwnershipGuard } from './keywordOwnershipGuard.js'
import { cleanStripGarble } from '../../../utils/stripGarble.js'
import { stripPlaceholders } from '../../../utils/placeholderGuard.js'

const OWNERSHIP_RANK = { unknown: 0, supported: 1, contributed: 2, led: 3 }

const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const skillPattern = (skill) => escRe(String(skill).trim()).replace(/\s+/g, '[\\s\\-_/]+')

function repairSpacing(t) {
  return String(t)
    .replace(/\(\s*\)/g, '')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/([,;])\s*([.;])/g, '$2')
    .replace(/,\s*,/g, ',')
    .replace(/\band\s+([.;])/gi, '$1')
    .replace(/\s{2,}/g, ' ')
    .replace(/^\s*[,;]\s*/, '')
    .trim()
}

function articleFix(t) {
  // "an pipeline" after skill removal -> "a pipeline"; "a DAG" stays.
  return t.replace(/\ban\s+(?=[bcdfgjklmnpqrstvwxyz])/gi, (m) =>
    m[0] === 'A' ? 'A ' : 'a ')
}

/** Remove every mention of one skill; returns repaired text. */
export function removeSkillMention(text, skill) {
  const sk64 = typeof skill === 'string' ? skill : ''
  const forms = [sk64, SKILL_ALIASES[sk64.toLowerCase()]].filter(Boolean)
  let t = typeof text === 'string' ? text : '' // Round64 array skill/text fake nahi
  for (const form of forms) {
    const sk = skillPattern(form)
    // Appendage clause carrying only the undeclared claim, no digit:
    // ", including HEDIS quality measures in the payer reporting."
    // A clause with a digit may carry a suggested metric — never cut
    // it here; the narrower patterns below handle that case.
    t = t.replace(new RegExp(`,\\s*(?:including|using|with|via|through)\\s+${sk}\\b[^.;]*`, 'gi'),
      (clause) => (/\d/.test(clause) ? clause : ''))
    t = t.replace(new RegExp(`;\\s*(?:including|using|with|via|through)\\s+${sk}\\b[^.;]*`, 'gi'),
      (clause) => (/\d/.test(clause) ? clause : ''))
    // "<Skill>-based/-driven/-led" adjective.
    t = t.replace(new RegExp(`\\b${sk}[-–—][a-z]{3,}\\b`, 'gi'), '')
    t = t.replace(new RegExp(`\\b${sk}[-\\s](?:based|driven|led|powered|hosted|native|enabled|managed|backed|ready)\\b`, 'gi'), '')
    t = t.replace(new RegExp(`(?<![A-Za-z0-9+#])${sk}['’]s\\s+`, 'gi'), '')
    // Preposition + skill + generic noun: "with DAX measures" (when a
    // digit kept the clause alive) -> drop the whole phrase.
    t = t.replace(new RegExp(`\\b(?:using|with|via|through)\\s+${sk}\\s+(?:measures?|models?|pipelines?|dashboards?|reports?|workflows?|queries|scripts?|jobs?|features?)\\b`, 'gi'), '')
    // Preposition + skill: "in Snowflake", "using dbt" -> drop both.
    t = t.replace(new RegExp(`\\b(?:using|with|via|through|in|on)\\s+${sk}(?![A-Za-z0-9+#])`, 'gi'), '')
    // Skill as adjective before a work noun: "HIPAA compliance" ->
    // "compliance", "Snowflake pipelines" -> "pipelines".
    t = t.replace(new RegExp(`\\b${sk}\\s+(?=(?:compliance|dashboards?|reports?|pipelines?|models?|measures?|analysis|analytics|workflows?|queries|data|reporting|checks?|controls?)\\b)`, 'gi'), '')
    // Standalone mention.
    t = t.replace(new RegExp(`(?<![A-Za-z0-9+#])${sk}(?![A-Za-z0-9+#])`, 'gi'), '')
  }
  return cleanStripGarble(articleFix(repairSpacing(t)))
}

function calibrationKeepsCore(before, after, bullet, classified) {
  if (!after || after.length < 15) return false
  // Proven keywords from the original never disappear (USP/retention).
  for (const s of classified?.provenSkills || []) {
    if (wordBoundaryIncludes(before, s) && !wordBoundaryIncludes(after, s) &&
        !provenSkillsInBullet(after, [s]).some((x) => canonicalSkillKey(x) === canonicalSkillKey(s))) return false
  }
  // Declared suggested metrics stay (USP): every digit token of a
  // declared metric that was in the text must still be there.
  for (const m of bullet.addedMetrics || []) {
    const digits = String(m).match(/\d[\d,.]*\+?%?/g) || []
    for (const d of digits) if (before.includes(d) && !after.includes(d)) return false
  }
  // Links/contact details in the bullet are preserved verbatim.
  for (const url of String(before).match(/https?:\/\/\S+|[\w.+-]+@[\w-]+\.[\w.]+/g) || []) {
    if (!after.includes(url)) return false
  }
  return true
}

const LED_OPENER_RE = /^(led|lead|leads|leading|owned|own|owns|spearheaded|directed|headed|drove)\b/i
const LED_MID_RE = /\b(and|then)\s+(led|owned|spearheaded|directed|headed)\b/gi

export function calibrateOwnershipText(text, { originalOwnership = 'unknown', isCurrentRole = false } = {}) {
  text = typeof text === 'string' ? text : '' // Round73 array bullet passthrough/coercion se asal ownership claim nahi
  originalOwnership = typeof originalOwnership === 'string' ? originalOwnership : 'unknown'
  const origRank = OWNERSHIP_RANK[originalOwnership] ?? 0
  if (origRank >= OWNERSHIP_RANK.led) return { text, changed: false }
  const rw = detectOwnership(text).ownership
  if (OWNERSHIP_RANK[rw] <= origRank) return { text, changed: false }
  const supported = originalOwnership === 'supported'
  const present = isCurrentRole === true // Round79 array isCurrent present-tense fake nahi
  // supported proof -> Supported/Support; contributed or unknown
  // (weak proof) -> Contributed to/Contribute to. Never a cut.
  const openerVerb = supported ? (present ? 'Support' : 'Supported')
    : (present ? 'Contribute to' : 'Contributed to')
  const midVerb = supported ? (present ? 'support' : 'supported')
    : (present ? 'contribute to' : 'contributed to')
  let t = String(text || '')
  const before = t
  // Co-led is contributed rank: only inflated over supported proof.
  if (supported) {
    t = t.replace(/^co-led\b/i, openerVerb)
      .replace(/\b(and|then)\s+co-led\b/gi, `$1 ${midVerb}`)
  }
  t = t.replace(/^sole\s+owner\s+of\b/i, supported ? openerVerb : 'Contributor to')
    .replace(/\bas\s+(?:the\s+)?(?:sole\s+)?owner\s+of\b/gi, 'as a contributor to')
    .replace(/\bowner\s+of\b/gi, 'contributor to')
    .replace(/\b(single-handedly|solely)\s+/gi, '')
    .replace(/\bmanaged\s+(a\s+team\s+of\s+\d+)/gi,
      supported ? `${midVerb} $1` : `${present ? 'work' : 'worked'} with $1`)
  t = t.replace(LED_OPENER_RE, openerVerb)
  t = t.replace(LED_MID_RE, (m, conj) => `${conj} ${midVerb}`)
  // "; led the ..." / ", led the ..." candidate-subject fragments.
  t = t.replace(/([;,])\s*(led|owned|spearheaded|directed|headed)\b/gi,
    (m, punct) => `${punct} ${midVerb}`)
  t = repairSpacing(t)
  return { text: t, changed: t !== before }
}

/**
 * Verb delivery ladder (overnight round 3, route 3): weak opener +
 * owned deliverable object -> delivery verb, never led/owned.
 *   Supported Excel reporting for managers -> Delivered ...
 *   Helped with dashboard reporting         -> (object check)
 *   Worked on SQL dashboards                -> Developed ...
 * Safety: only when the rewritten opener still equals the
 * original weak opener (writer kept it; a downgrade this pass
 * produced is never re-upgraded), the direct object is a
 * deliverable noun (not a team/person), and no led/owned/team-
 * management claim is introduced. Object, keywords and metrics
 * are untouched — verb only.
 */
const DELIVERABLE_OBJECT_RE =
  /\b(?:reporting|reports?|dashboards?|analysis|analytics|extracts?|checks?|trackers?|pipelines?|workflows?|queries|scripts?|models?|features?|apis?|applications?|systems?|tools?|documentation|requirements?|processes?|operations|coordination|onboarding|recruiting)\b/i
const PEOPLE_OBJECT_RE = /^(?:the\s+|a\s+|an\s+)?(?:team|manager|managers|stakeholders?|users?|clients?|leadership|engineers?|analysts?|department|business)\b/i

export function upgradeDeliveryVerb(text, { original = '', isCurrentRole = false } = {}) {
  const t = typeof text === 'string' ? text : '' // Round73 array text/original coercion se asal verb upgrade nahi
  const orig = typeof original === 'string' ? original : ''
  if (!t || !orig || t.startsWith('**')) return { text: t, changed: false }
  const openerOf = (s) => (String(s).trim().match(/^([A-Za-z]+(?:\s+on)?)\b/i)?.[1] || '').toLowerCase()
  const rwOpener = openerOf(t)
  const origOpener = openerOf(orig)
  // Writer must have kept the weak opener; anything else is the
  // writer's/downgrade lane's decision, not ours to re-upgrade.
  const weakForms = {
    supported: 'delivered', support: 'deliver', supports: 'delivers',
    helped: 'built', help: 'build', helps: 'builds',
    'worked on': 'developed', 'work on': 'develop', 'works on': 'develops',
  }
  if (!weakForms[rwOpener] || origOpener !== rwOpener) return { text: t, changed: false }
  const rest = t.trim().slice(rwOpener.length).trim()
  // "Helped build/automate ..." already carries a delivery verb.
  if (/^(?:to\s+)?(?:build|built|develop|automate|deliver|create|design|write|prepare|produce)\b/i.test(rest)) {
    return { text: t, changed: false }
  }
  // Direct object must be an owned deliverable, not people/team.
  const objectPhrase = rest.replace(/^(?:with|on|in)\s+/i, '')
  if (PEOPLE_OBJECT_RE.test(objectPhrase)) return { text: t, changed: false }
  if (!DELIVERABLE_OBJECT_RE.test(objectPhrase.split(/[,;]/)[0])) return { text: t, changed: false }
  // Never introduce leadership scope the original does not claim.
  if (/\b(?:led|owned|spearheaded|managed a team|team of \d+)\b/i.test(t) &&
      !/\b(?:led|owned|spearheaded|managed a team|team of \d+)\b/i.test(orig)) {
    return { text: t, changed: false }
  }
  let verb = weakForms[rwOpener]
  // Helped -> built only for a buildable object; reporting-type
  // objects read honestly as delivered.
  if (rwOpener.startsWith('help') &&
      /\b(?:reporting|reports?|analysis|analytics|operations|coordination)\b/i.test(objectPhrase.split(/[,;]/)[0]) &&
      !/\b(?:dashboards?|pipelines?|apis?|applications?|features?|scripts?|models?|tools?|systems?)\b/i.test(objectPhrase.split(/[,;]/)[0])) {
    verb = rwOpener === 'helped' ? 'delivered' : rwOpener === 'helps' ? 'delivers' : 'deliver'
  }
  const capitalized = verb[0].toUpperCase() + verb.slice(1)
  // "Helped with X" / "Worked on X": the preposition belongs to
  // the weak verb, not the delivery verb.
  const newRest = /^(?:help|worked on|work on|works on)/.test(rwOpener)
    ? rest.replace(/^(?:with|on)\s+/i, '')
    : rest
  const out = `${capitalized} ${newRest}`
  return { text: out, changed: out !== t, from: rwOpener, to: verb }
}

const BOLD_FILLER = new Set(('led lead owned built build delivered deliver responsible various multiple several key strong robust leveraging utilizing spearheaded worked helped supported contributed managed handled did made used using work team teams stakeholders business data reports reporting dashboards analysis project projects role roles experience skills skill tools tool system systems process processes results result impact quality performance').split(' '))

/**
 * Bolding cap (25 Dec 2026 refinement, mirrors the renderer
 * contract in verify_emphasis_bolding): max 2 spans per bullet,
 * total bold chars <= 18% of the bullet's plain chars. A single
 * % result span may exceed 18% alone — then nothing else bolds.
 * Priority when spans compete: % result > scale number >
 * tool/named system; ties keep the earlier span. Text is never
 * changed apart from ** markers: losing spans keep their words.
 */
export function boldingCapStats(text) {
  const t = typeof text === 'string' ? text : '' // Round64 array bolding fake nahi
  const spans = [...t.matchAll(/\*\*([^*]+)\*\*/g)].map((m) => m[1])
  const plainLength = t.replace(/\*\*/g, '').length
  const boldChars = spans.reduce((n, span) => n + span.length, 0)
  const singlePercentAlone = spans.length === 1 && spans[0].includes('%')
  return {
    spans: spans.length,
    boldChars,
    plainLength,
    ratio: plainLength > 0 ? boldChars / plainLength : 0,
    ok: spans.length <= 2 &&
      (boldChars <= plainLength * 0.18 || singlePercentAlone),
  }
}

function boldSpanPriority(span) {
  if (span.includes('%')) return 0 // % result first
  if (/\d/.test(span)) return 1 // scale number second
  return 2 // tool / named system last
}

export function calibrateBolding(text) {
  let t = typeof text === 'string' ? text : '' // Round64
  if (!t.includes('**')) return { text: t, changed: false }
  const markers = (t.match(/\*\*/g) || []).length
  if (markers % 2 === 1) {
    // Unbalanced bolding is never perfect: bolding off, text kept.
    return { text: t.replace(/\*\*/g, ''), changed: true }
  }
  let changed = false
  // Pass 1: invalid spans (verbs/filler/whole clauses) lose markers.
  const valid = []
  t = t.replace(/\*\*([^*]+)\*\*/g, (m, span) => {
    const words = span.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const invalid = words.length === 0 || words.length > 6 ||
      /[.;:]/.test(span) ||
      words.every((w) => BOLD_FILLER.has(w.replace(/[^a-z]/g, '')))
    if (invalid) { changed = true; return span }
    valid.push(span)
    return m
  })
  if (valid.length === 0) return { text: t, changed }
  // Pass 2: cap. Plain length is measured after pass 1 (markers
  // stripped), so invalid-span removal cannot inflate the budget.
  const plainLength = t.replace(/\*\*/g, '').length
  const budget = plainLength * 0.18
  const ranked = valid
    .map((span, i) => ({ span, i, priority: boldSpanPriority(span) }))
    .sort((a, b) => a.priority - b.priority || a.i - b.i)
  const keep = new Set()
  let boldChars = 0
  for (const cand of ranked) {
    if (keep.size >= 2) break
    const fits = boldChars + cand.span.length <= budget
    // Single % result may exceed alone, then no more spans.
    const percentAlone = keep.size === 0 && cand.priority === 0
    if (!fits && !percentAlone) continue
    keep.add(cand.i)
    boldChars += cand.span.length
    if (!fits) break // % result exceeded alone: cap reached
  }
  if (keep.size === valid.length) return { text: t, changed }
  let idx = -1
  t = t.replace(/\*\*([^*]+)\*\*/g, (m, span) => {
    idx += 1
    return keep.has(idx) ? m : span
  })
  return { text: t, changed: true }
}

export function stripCleanPlaceholders(text) {
  // One placeholder definition (utils/placeholderGuard): numeric-slot
  // X / __% / N% / [insert %] shapes strip grammar-safely; Gen X /
  // Model X / 3X / X-ray names survive. The old local list shipped
  // "Served X+ users" and garbled "team of X engineers" -> "team
  // engineers" (28 Dec bullet/metric audit lane).
  const t = typeof text === 'string' ? text : '' // Round64
  const out = stripPlaceholders(t)
  return { text: repairSpacing(out.text), changed: out.changed }
}

/**
 * bullets: final writer bullets (original + rewritten + declarations)
 * knownSkills: existing + target skills the guard tracks
 * claimedSkills: candidate's own Skills-section/summary skills
 * targetSkills: JD missing/prove skills
 * weavePlan: bulletEngine weave plan (declared anchor lane)
 * Returns { bullets, changes, wallOnlySkills, prepVerifySkills,
 *           unresolved } — input bullets are not mutated.
 */
export function calibrateBulletClaims(bullets = [], {
  knownSkills = [], claimedSkills = [], targetSkills = [], weavePlan = null,
} = {}) {
  const claimedKeys = new Set((claimedSkills || []).map(canonicalSkillKey))
  const targetKeys = new Set((targetSkills || []).map(canonicalSkillKey))
  const planSkills = (weavePlan?.plans || []).map((p) => p.skill)
  const changes = []
  const wallOnly = new Map()
  const prepVerify = new Map()
  const unresolved = []

  const out = (Array.isArray(bullets) ? bullets : []).map((b) => {
    if (!b || typeof b !== 'object') return b
    // Round77: array rewritten/original String() coercion se asal bullet fake tha.
    const s77=(v)=>typeof v==='string'?v:''
    let text = foldUnicode(s77(b.rewritten) || s77(b.rewrittenText)).trim()
    if (!text) return { ...b, rewritten: '', rewrittenText: '', text: '' }
    const original = s77(b.original)
    const classified = original ? classifyBullet(original, { knownSkills }) : null
    const bulletChanges = []

    // 1) Undeclared skill weave -> wall-only + prep verify.
    const declaredKeys = new Set([
      ...(Array.isArray(b.addedKeywords) ? b.addedKeywords : []),
      ...(Array.isArray(b.wovenMissingSkills) ? b.wovenMissingSkills : []),
    ].map(canonicalSkillKey))
    const origSkillKeys = new Set([
      ...(classified?.provenSkills || []),
      ...provenSkillsInBullet(original, knownSkills),
    ].map(canonicalSkillKey))
    const presentSkills = provenSkillsInBullet(text, [
      ...(knownSkills || []), ...(claimedSkills || []), ...planSkills,
    ])
    const undeclared = presentSkills.filter((sk) =>
      !origSkillKeys.has(canonicalSkillKey(sk)) && !declaredKeys.has(canonicalSkillKey(sk)))
    const removedSkills = []
    for (const skill of undeclared) {
      const candidate = removeSkillMention(text, skill)
      const stillThere = provenSkillsInBullet(candidate, [skill])
        .some((x) => canonicalSkillKey(x) === canonicalSkillKey(skill)) ||
        wordBoundaryIncludes(candidate, skill)
      if (stillThere || !calibrationKeepsCore(text, candidate, b, classified)) {
        unresolved.push({ bulletId: b.bulletId || null, skill,
          reason: 'undeclared_skill_removal_would_break_bullet_core' })
        continue
      }
      text = candidate
      removedSkills.push(skill)
      const key = canonicalSkillKey(skill)
      const lane = claimedKeys.has(key) ? 'claimed_wall_only'
        : (targetKeys.has(key) || planSkills.some((s) => canonicalSkillKey(s) === key))
          ? 'target_wall_only' : 'invented_prep_verify_only'
      const entry = { skill, bulletId: b.bulletId || null, lane,
        generic: GENERIC_FUNCTION_SKILLS.has(String(skill).toLowerCase()) }
      prepVerify.set(`${key}|${b.bulletId}`, entry)
      if (lane !== 'invented_prep_verify_only') wallOnly.set(key, entry)
      bulletChanges.push({ type: 'undeclared_skill_wall_only', skill, lane })
    }

    // 2) Ownership calibration (weak proof only, no cuts).
    if (original && classified) {
      const cal = calibrateOwnershipText(text, {
        originalOwnership: classified.ownership,
        isCurrentRole: b.isCurrentRole === true && b.section !== 'projects', // Round79
      })
      if (cal.changed && calibrationKeepsCore(text, cal.text, b, classified)) {
        bulletChanges.push({ type: 'ownership_calibrated',
          from: detectOwnership(text).ownership, to: classified.ownership })
        text = cal.text
      }
    }

    // 2b) Keyword retention + ownership-verb repair (verify6):
    // dropped proven keywords reinserted or bullet reverts;
    // contributed/supported/collaborated/partnered/helped never
    // ships as solo decomposed/delivered/led/owned. This replaces
    // the retired delivery-verb ladder (supported -> delivered
    // was itself the verify6 inflation).
    let keywordOwnershipRepair = null
    if (original && !b.isNewAdded) {
      const guarded = applyKeywordOwnershipGuard(
        [{ ...b, rewritten: text }], { knownSkills })
      if (guarded.repairs.length) {
        keywordOwnershipRepair = guarded.repairs[0]
        text = guarded.bullets[0].rewritten
        bulletChanges.push({ type: keywordOwnershipRepair.kind,
          droppedKeywords: keywordOwnershipRepair.droppedKeywords,
          restoredKeywords: keywordOwnershipRepair.restoredKeywords,
          ownership: keywordOwnershipRepair.ownership,
          method: keywordOwnershipRepair.method })
      }
    }

    // 3) Bolding perfect-or-off; 4) clean X zero.
    const bold = calibrateBolding(text)
    if (bold.changed) { bulletChanges.push({ type: 'bolding_calibrated' }); text = bold.text }
    const ph = stripCleanPlaceholders(text)
    if (ph.changed && calibrationKeepsCore(text, ph.text, b, classified)) {
      bulletChanges.push({ type: 'clean_placeholder_removed' }); text = ph.text
    }

    if (!bulletChanges.length) return b
    changes.push({ bulletId: b.bulletId || null, changes: bulletChanges })
    return {
      ...b,
      rewritten: text,
      rewrittenText: text,
      text,
      ...(removedSkills.length ? {
        wallOnlySkills: [...new Set([...(b.wallOnlySkills || []), ...removedSkills])],
        prepVerifySkills: [...new Set([...(b.prepVerifySkills || []), ...removedSkills])],
        needsConfirmation: true,
      } : {}),
      ...(keywordOwnershipRepair ? {
        keywordOwnershipRepair,
        needsConfirmation: true,
        ...(keywordOwnershipRepair.kind === 'keyword_ownership_reverted_to_original' ? {
          addedKeywords: [], wovenMissingSkills: [], addedMetrics: [],
        } : {}),
      } : {}),
      ...(bulletChanges.some((c) => c.type === 'ownership_calibrated') ? {
        ownershipCalibration: bulletChanges.find((c) => c.type === 'ownership_calibrated'),
        needsConfirmation: true,
      } : {}),
    }
  })

  return {
    bullets: out,
    changes,
    wallOnlySkills: [...wallOnly.values()],
    prepVerifySkills: [...prepVerify.values()],
    unresolved,
  }
}

export default { calibrateBulletClaims, calibrateOwnershipText, removeSkillMention, upgradeDeliveryVerb, calibrateBolding, boldingCapStats }
