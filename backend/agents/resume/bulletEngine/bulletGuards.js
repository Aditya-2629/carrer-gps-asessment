/**
 * Bullet Engine Guards — deterministic checks on rewritten bullets.
 *
 * Complements rewriteGuards.checkRewrite (which owns section/cert/degree
 * preservation, YOE, summary invention, traceability). This layer adds
 * the evidence-first checks checkRewrite does not do:
 *   keyword retention (proven keyword dropped = error, with a list)
 *   ownership calibration (contributed/supported -> led = error)
 *   summary-only skill claimed as proven = error
 *   invented metric via metric ladder (unflagged new number = error)
 *   invented bullet (unknown id / unflagged new bullet)
 *   one-bullet-one-proof (two separate claims = review, split suggestion)
 *   length guard (~2 lines / 240 chars = review)
 * Tense reuses checkBulletTense (irregular verbs included).
 * Section/cert/degree guard jod: runSectionGuards() delegates to
 * checkRewrite and filters its section issue types — not duplicated here.
 *
 * Issue shape matches rewriteGuards: { type, severity, bulletId, detail, fix }
 * plus source: 'bullet_engine'.
 */

import {
  checkBulletTense,
  checkRewrite,
  wordBoundaryIncludes,
  foldUnicode,
} from '../validation/rewriteGuards.js'
import { classifyBullet, detectOwnership, SKILL_ALIASES, provenSkillsInBullet, isNonUseForSkill, canonicalSkillKey, skillProvenByVerbForm, GENERIC_FUNCTION_SKILLS } from './bulletParser.js'
import { classifyMetric } from './metricLadder.js'

export const LENGTH_WARN_CHARS = 240

function skillPresent(text, skill) {
  // Negated / licence-only mention is not retention: "no experience
  // with Pandas" must not satisfy Pandas keyword retention.
  if (wordBoundaryIncludes(text, skill) && !isNonUseForSkill(skill, text)) return true
  // Verb-form proof retained: "Gather requirements..." still proves
  // Requirements Gathering after a rewrite that keeps the verb form.
  if (skillProvenByVerbForm(skill, text) && !isNonUseForSkill(skill, text)) return true
  if (String(skill).includes('(')) {
    const base = String(skill).replace(/\s*\(.*\)\s*$/, '').trim()
    if (base && wordBoundaryIncludes(text, base) && !isNonUseForSkill(base, text)) return true
  }
  const alias = SKILL_ALIASES[String(skill).toLowerCase()]
  return alias ? (wordBoundaryIncludes(text, alias) && !isNonUseForSkill(alias, text)) : false
}

// drove counts only at candidate-subject position (opener / and /
// then / ; / ,): "categories drove most of the variance" is a data
// finding, not an ownership claim (overnight Unit A).
const LED_CLAIM_RE = /(?:\b(?:led|lead|leads|spearheaded|owned|sole\s+owner|owner\s+of|directed|headed|single-handedly|solely)\b|(?:^|[.;]\s*|,\s*(?:and\s+)?|\band\s+|\bthen\s+)drove\b)/i
const OWNERSHIP_RANK = { unknown: 0, supported: 1, contributed: 2, led: 3 }

/**
 * bullets: rewritten entries [{ bulletId, section, company, isCurrentRole,
 *   original, rewritten, isNewAdded, addedMetrics, addedKeywords,
 *   metricStatus, needsConfirmation, provenSkills?, matchedInExperience? }]
 * classifiedById: Map/object bulletId -> classifyBullet(original)
 * claimedOnlySkills: summary/Skills-only skills (never proven)
 * knownBulletIds: canonical ids (invented-bullet detection)
 * weavePlan: planWeaves() result (anchor enforcement, optional)
 */
export function checkBulletEngine({
  bullets = [],
  classifiedById = null,
  claimedOnlySkills = [],
  knownSkills = [],
  knownBulletIds = null,
  weavePlan = null,
} = {}) {
  const issues = []
  const push = (type, severity, bulletId, detail, fix) =>
    issues.push({ type, severity, bulletId: bulletId || null, detail, fix, source: 'bullet_engine' })

  const claimedSet = new Set((claimedOnlySkills || []).map((s) => canonicalSkillKey(s)))
  const knownIdSet = Array.isArray(knownBulletIds) ? new Set(knownBulletIds.map(String)) : null
  const anchorBySkill = new Map()
  if (weavePlan?.plans) {
    // Duplicate plans for one skill: weave_anchor wins over a later
    // prep_doc_only duplicate (defence in depth; planner dedupes too).
    const laneRank = { weave_anchor: 3, secondary_note: 2, prep_doc_only: 1, already_proven: 0 }
    for (const p of weavePlan.plans) {
      const k = String(p.skill).toLowerCase()
      const prev = anchorBySkill.get(k)
      if (!prev || (laneRank[p.lane] ?? 0) > (laneRank[prev.lane] ?? 0)) anchorBySkill.set(k, p)
    }
  }
  const getClassified = (b) => {
    if (classifiedById) {
      const c = classifiedById instanceof Map
        ? classifiedById.get(String(b.bulletId))
        : classifiedById[String(b.bulletId)]
      if (c) return c
    }
    return b.original ? classifyBullet(b.original, { knownSkills }) : null
  }

  for (const b of Array.isArray(bullets) ? bullets : []) {
    if (!b || typeof b !== 'object') {
      push('empty_bullet', 'error', null, 'Bullet entry is null or not an object.', 'Return a full bullet object for every bulletId.')
      continue
    }
    const id = b.bulletId || null
    // Round75: array rewritten/original String() coercion se asal bullet fake tha.
    const s75 = (v) => (typeof v === 'string' ? v : '')
    const rewritten = foldUnicode(s75(b.rewritten) || s75(b.rewrittenText)).trim()
    const original = s75(b.original)
    if (!rewritten) {
      push('empty_bullet', 'error', id, 'Rewritten bullet is empty.', 'Return the full rewritten bullet text.')
      continue
    }

    // Invented bullet: unknown id, or new bullet without confirmation flag
    // / proving only a missing (unclaimed) skill.
    if (knownIdSet && !b.isNewAdded && id && !knownIdSet.has(String(id))) {
      push('invented_bullet', 'error', id,
        `bulletId "${id}" is not a bullet on this resume.`,
        'Use only the exact bulletIds given; invented bullets are dropped.')
    }
    if (b.isNewAdded) {
      if (!b.needsConfirmation) {
        push('invented_bullet', 'error', id,
          'New bullet is not flagged needsConfirmation; invented experience must never ship unflagged.',
          'Flag needsConfirmation and keep it out of DOCX until admin confirms it on the call.')
      }
      const provesMissingOnly = (b.addedKeywords || []).length > 0 &&
        (b.addedKeywords || []).every((k) => !claimedSet.has(canonicalSkillKey(k)) &&
          !(knownSkills || []).some((s) => canonicalSkillKey(s) === canonicalSkillKey(k)))
      if (provesMissingOnly) {
        push('invented_bullet', 'error', id,
          `New bullet proves only missing skill(s) ${(b.addedKeywords || []).join(', ')} the candidate never claimed.`,
          'A new bullet may only prove a skill already in the Skills section/summary; missing skills go to the preparation document.')
      }
    }

    const classified = getClassified(b)

    // Keyword retention: every keyword the original bullet PROVED must
    // survive the rewrite (alias rename allowed, disappearance is not).
    if (classified && original && !b.isNewAdded) {
      const dropped = classified.provenSkills.filter((s) => !skillPresent(rewritten, s))
      if (dropped.length > 0) {
        push('keyword_dropped', 'error', id,
          `Proven keyword(s) dropped from bullet: ${dropped.join(', ')}. Original proved them; rewrite lost them.`,
          `Restore ${dropped.join(', ')} in this bullet — proven keywords never disappear in a rewrite.`)
      }
    }

    // Tense by role dates (current present, past past, irregular verbs).
    issues.push(...checkBulletTense(rewritten, b.isCurrentRole ? 'present' : 'past', id)
      .map((i) => ({ ...i, source: 'bullet_engine' })))

    // Ownership calibration.
    if (classified && original) {
      const rwOwnership = detectOwnership(rewritten).ownership
      const origOwnership = classified.ownership
      if (OWNERSHIP_RANK[origOwnership] > 0 && OWNERSHIP_RANK[rwOwnership] > OWNERSHIP_RANK[origOwnership]) {
        // Any rung up is inflation: supported -> co-led/contributed and
        // contributed -> led/sole-owner both invent ownership.
        push('ownership_inflation', 'error', id,
          `Ownership inflated: original was "${origOwnership}" ("${classified.ownershipEvidence || ''}") but rewrite claims "${rwOwnership}".`,
          `Calibrate back to ${origOwnership}: the candidate ${origOwnership === 'supported' ? 'supported' : 'contributed to'} this work, they did not ${rwOwnership === 'led' ? 'lead' : 'co-lead/contribute to'} it.`)
      } else if (origOwnership === 'unknown' && LED_CLAIM_RE.test(rewritten) && !LED_CLAIM_RE.test(original)) {
        push('ownership_inflation', 'review', id,
          'Rewrite adds a "led/owned" claim the original bullet does not support (ownership unknown).',
          'Keep "led" only if the candidate confirms they led this work on the call.')
      }
    }

    // Summary-only skill claimed as proven.
    const claimedProven = [
      ...(Array.isArray(b.provenSkills) ? b.provenSkills : []),
      ...(Array.isArray(b.matchedInExperience) ? b.matchedInExperience : []),
    ]
    for (const sk of claimedProven) {
      if (claimedSet.has(canonicalSkillKey(sk))) {
        push('summary_only_proven_claim', 'error', id,
          `Skill "${sk}" is summary/Skills-section only (claimed, no bullet proves it) but is claimed as proven/matched in experience.`,
          `Keep "${sk}" as claimed-only until a real bullet proves it or the candidate confirms the work.`)
      }
    }
    // Weaving a claimed-only skill into a bullet is a claim to confirm,
    // and weaving a missing skill outside its anchor bullet is off-plan.
    for (const kw of Array.isArray(b.addedKeywords) ? b.addedKeywords : []) {
      const plan = anchorBySkill.get(String(kw).toLowerCase())
      if (plan && plan.lane === 'secondary_note') {
        push('domain_hijack_weave', 'error', id,
          `Skill "${kw}" is a secondary-domain note (${plan.skillDomain} vs primary ${weavePlan.primaryDomain}); weaving it into a main-role bullet hijacks the domain.`,
          `Remove "${kw}" from this bullet; it stays a secondary note / preparation-document item.`)
      } else if (plan && plan.lane === 'weave_anchor' && plan.anchorBulletId && String(plan.anchorBulletId) !== String(id)) {
        push('weave_off_anchor', 'review', id,
          `Skill "${kw}" was planned for anchor bullet ${plan.anchorBulletId} but woven into ${id}.`,
          `Move "${kw}" to its anchor bullet where the work actually fits, or leave it out.`)
      } else if (plan && plan.lane === 'prep_doc_only') {
        push('weave_off_anchor', 'review', id,
          `Skill "${kw}" has no honest anchor bullet (prep-doc only) but was woven in.`,
          `Remove "${kw}" from the bullet; it belongs in the preparation document.`)
      }
    }

    // Undeclared skill weave: a skill that appears in the rewritten text
    // but was not proven in the original and is not declared in
    // addedKeywords is an invented claim hiding from every flag path
    // (critic round: DAX + HIPAA woven silently passed all guards and
    // raised proof-report coverage). Declared weaves go through the
    // anchor/admin-flag path above; undeclared ones are errors.
    {
      const declaredKeys = new Set((Array.isArray(b.addedKeywords) ? b.addedKeywords : [])
        .map((k) => canonicalSkillKey(k)))
      const origSkillKeys = new Set([
        ...(classified?.provenSkills || []),
        ...provenSkillsInBullet(original, knownSkills),
      ].map((sk) => canonicalSkillKey(sk)))
      const presentSkills = provenSkillsInBullet(rewritten, [
        ...(knownSkills || []),
        ...(claimedOnlySkills || []),
        ...(weavePlan?.plans || []).map((pl) => pl.skill),
      ])
      const undeclared = presentSkills.filter((sk) =>
        !origSkillKeys.has(canonicalSkillKey(sk)) && !declaredKeys.has(canonicalSkillKey(sk)))
      // Hard-claim skills (tools/compliance/claimed/target) = error.
      // Generic function words a rewrite may use descriptively
      // (logistics, forecasting, KPI) = review, unless the candidate
      // claims them / the plan targets them.
      const GENERIC_FUNCTION = GENERIC_FUNCTION_SKILLS
      const knownKeys = new Set([
        ...(knownSkills || []), ...(claimedOnlySkills || []),
        ...(weavePlan?.plans || []).map((pl) => pl.skill),
      ].map((sk) => canonicalSkillKey(sk)))
      const hard = undeclared.filter((sk) =>
        !GENERIC_FUNCTION.has(String(sk).toLowerCase()) || knownKeys.has(canonicalSkillKey(sk)))
      const generic = undeclared.filter((sk) => !hard.includes(sk))
      if (hard.length > 0) {
        push('undeclared_skill_weave', 'error', id,
          `Skill(s) ${hard.join(', ')} appear in the rewritten bullet but were not proven in the original and are not declared in addedKeywords.`,
          `Remove ${hard.join(', ')}, or declare in addedKeywords so it stays a claim to confirm on the call — never weave silently.`)
      }
      if (generic.length > 0) {
        push('undeclared_skill_weave', 'review', id,
          `Generic skill word(s) ${generic.join(', ')} appear in the rewritten bullet but were not in the original.`,
          `Confirm ${generic.join(', ')} describes the original work, or remove it.`)
      }
    }

    // Metric ladder: invented/unflagged number = error; flagged suggested
    // is honest but stays out of DOCX (admin flag, not an error here).
    const metric = classifyMetric(b)
    if (metric.level === 'suggested_unverified' && metric.unflagged) {
      push('invented_metric', 'error', id,
        `New number(s) ${metric.newTokens.join(', ')} appear with no addedMetrics/suggested_unverified flag — invented metric.`,
        'Remove the number, derive it from the original, or list it in addedMetrics as suggested_unverified for admin verification.')
    }

    // One bullet, one proof: two separate result claims or 2+ new skills
    // in one bullet reads as two achievements crammed together.
    const resultClaims = (rewritten.match(/\b(reduced|reducing|increased|increasing|improved|improving|cut|cutting|saved|saving|achieved|boosted|boosting|lowered|lowering|raised|raising|eliminated|eliminating|accelerated|accelerating|doubled|halved)\b/gi) || []).length
    const newSkillCount = (Array.isArray(b.addedKeywords) ? b.addedKeywords : [])
      .filter((k) => !wordBoundaryIncludes(original, k)).length
    // No semicolon needed: "reduced X by 20%, increased Y by 30% and
    // cut Z by 40%" is three claims in one bullet (critic round).
    if (resultClaims >= 2 || newSkillCount >= 2) {
      push('one_bullet_one_proof', 'review', id,
        newSkillCount >= 2
          ? `Bullet weaves ${newSkillCount} new skills at once; one bullet should prove one claim.`
          : 'Bullet carries two separate result claims; one bullet should prove one claim.',
        'Split into two bullets, or keep the stronger proof here and move the other claim to its own bullet.')
    }

    // Length guard: ~2 lines review; 400+ chars is an error, never a
    // clean pass (critic round: 592-char bullet passed critic loop).
    if (rewritten.length > 400) {
      push('bullet_too_long', 'error', id,
        `Bullet is ${rewritten.length} chars (over 400 chars / ~4 lines).`,
        'Split or tighten to roughly 2 lines without dropping proven keywords or verified numbers.')
    } else if (rewritten.length > LENGTH_WARN_CHARS) {
      push('bullet_too_long', 'review', id,
        `Bullet is ${rewritten.length} chars (over ~2 lines / ${LENGTH_WARN_CHARS} chars).`,
        'Tighten to roughly 2 lines without dropping proven keywords or verified numbers.')
    }
  }

  return {
    issues,
    errors: issues.filter((i) => i.severity === 'error'),
    reviews: issues.filter((i) => i.severity === 'review'),
    passed: issues.every((i) => i.severity !== 'error'),
  }
}

/**
 * Existing cert/degree/section guard, joined not duplicated: delegates to
 * rewriteGuards.checkRewrite and returns only its section-family issues.
 * In fullResumeRewrite the full checkRewrite already runs, so this is for
 * standalone bullet-engine evaluation.
 */
export function runSectionGuards(args = {}) {
  const res = checkRewrite(args)
  const sectionTypes = new Set(['section_loss', 'invented_section_item', 'duplicate_skill'])
  const issues = res.issues.filter((i) => sectionTypes.has(i.type))
  return { issues, errors: issues.filter((i) => i.severity === 'error') }
}

export default { checkBulletEngine, runSectionGuards, LENGTH_WARN_CHARS }
