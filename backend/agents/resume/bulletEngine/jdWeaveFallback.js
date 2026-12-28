/**
 * JD missing-skill weave CODE FALLBACK (24 Dec 2026, USP up).
 *
 * Problem (RERATE2): the writer model (in stand-in, and sometimes live too)
 * simply did not weave missing JD skills into bullets —
 * wovenAfter 0% for every user, even when an anchor bullet existed. JD
 * coverage is the USP; the whole USP should not fall on a writer omission.
 *
 * This fallback runs AFTER the writer and weaves only the skill
 * that the bullet-engine weave plan already gave the `weave_anchor`
 * lane (anchorScore >= 2 on the original bullet, domain gate
 * pass, max 1 new skill per bullet, prep-doc-only / secondary-note
 * never). Named-tool skills (Snowflake, dbt, Tableau...) stay blocked by the strict
 * anchor — if the tool name/mechanism is not in the bullet,
 * code does NOT invent tool usage. A weave always
 * goes with suggested_unverified + needsConfirmation + prep disclosure
 * (proofReport defaultAllowedWoven); proven coverage
 * (`after`) does not rise from this — only the wovenAfter lane rises.
 *
 * The clause is a natural work-clause for mapped generic labels;
 * an unmapped label is woven only when a clause can be built from the anchor token,
 * otherwise it stays in the prep-doc lane (not padding staple).
 */
import { skillSense } from './anchorScore.js'

// Skills-row labels: ATS reads these in the skills wall; forcing them into a bullet
// is padding (the weaver's v10/F rule, the same here).
const SKILLS_ROW_LABELS = new Set([
  'process improvement', 'data visualization', 'statistics',
])

// Natural clause per generic label family (universal, not candidate-
// specific). The clause names the bullet's own work;
// the skill comes as part of that work, not as a separate claim.
const CLAUSE_BY_SKILL = new Map(Object.entries({
  'hedis': ', including HEDIS quality measures in the payer reporting',
  'icd-10': ', including ICD-10 denial patterns in the claims reporting',
  'a/b testing': ', including A/B testing readouts for the funnel work',
  'system design': ', including system design decisions behind the APIs',
  'uat': ', including UAT checks against the workflow requirements',
  'brd': ', including BRD documentation for the workflow requirements',
  'acceptance criteria': ', including acceptance criteria for the workflow requirements',
  'territory planning': ', including territory planning in the pipeline reporting',
  'forecasting': ', including forecasting in this reporting cycle',
  'crm': ', including CRM pipeline hygiene in this reporting',
  'hris': ', including HRIS reporting for hiring and onboarding',
  'benefits administration': ', including benefits administration in the onboarding operations',
  'financial modeling': ', including financial modeling in the variance and budget work',
  'budgeting': ', including budgeting in the monthly variance tracking',
  'demand planning': ', including demand planning in the inventory reporting',
  'inventory management': ', including inventory management in the replenishment reporting',
  'variance analysis': ', including variance analysis in the budget tracking',
  'data modeling': ', including data modeling for the reporting tables',
  'data quality': ', including data quality checks before reporting',
  'root cause analysis': ', including root cause analysis of the exceptions found',
  'requirements gathering': ', including requirements gathering with the stakeholders',
  'stakeholder management': ', including stakeholder management across the reporting cycle',
}))

const s73 = (v) => (typeof v === 'string' ? v : '') // Round73 array skill/bullet coercion se asal JD weave nahi
const presentIn = (skill, text) => {
  if (!s73(skill) || !s73(text)) return false
  const esc = String(skill).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\s+/g, '[\\s\\-_/]+')
  return new RegExp(`(?<![A-Za-z0-9])${esc}(?![A-Za-z0-9])`, 'i')
    .test(String(text || ''))
}

/**
 * bullets: final writer bullets [{bulletId, original, rewritten,
 *   addedKeywords, isNewAdded, ...}]
 * weavePlan: bulletEnginePlan.weavePlan ({plans:[{skill,lane,
 *   anchorBulletId,anchorScore,anchorReasons}]})
 * Returns { bullets, woven: [{skill,bulletId,anchorScore,reasons,
 *   source}], skipped: [{skill,reason}] }
 * Input bullets are not mutated; a copy of the woven bullet is made.
 */
export function applyJdWeaveFallback(bullets = [], weavePlan = {}, { maxWeaves = 3 } = {}) {
  const list = (Array.isArray(bullets) ? bullets : []).filter((b) => b && typeof b === 'object' && !Array.isArray(b)).map((b) => ({ ...b }))
  const byId = new Map(list.filter((b) => s73(b.bulletId)).map((b) => [b.bulletId, b]))
  const woven = []
  const skipped = []
  const alreadyWovenMissing = new Set()
  for (const b of list) {
    for (const kw of Array.isArray(b.wovenMissingSkills) ? b.wovenMissingSkills : []) if (s73(kw)) alreadyWovenMissing.add(kw.toLowerCase())
  }
  // If the writer already wove some missing skills, the fallback fills
  // only the remaining space; total woven-missing cap 3 (no stuffing).
  let budget = Math.max(0, maxWeaves - alreadyWovenMissing.size)
  const wovenSkillKeys = new Set(alreadyWovenMissing)
  const usedBullets = new Set(list
    .filter((b) => (Array.isArray(b.wovenMissingSkills) ? b.wovenMissingSkills : []).some((k) => s73(k)))
    .map((b) => s73(b.bulletId)))

  for (const plan of weavePlan?.plans || []) {
    const skill = s73(plan?.skill).trim()
    if (!skill) continue
    if (plan.lane !== 'weave_anchor' || !s73(plan.anchorBulletId)) {
      if (plan.lane === 'prep_doc_only' || plan.lane === 'secondary_note') {
        skipped.push({ skill, reason: plan.lane })
      }
      continue
    }
    if (wovenSkillKeys.has(skill.toLowerCase())) {
      skipped.push({ skill, reason: 'skill_already_woven' }); continue }
    if (budget <= 0) { skipped.push({ skill, reason: 'weave_budget_reached' }); continue }
    if (SKILLS_ROW_LABELS.has(skill.toLowerCase())) {
      skipped.push({ skill, reason: 'skills_row_label_wall_satisfies' }); continue
    }
    const bullet = byId.get(plan.anchorBulletId)
    if (!bullet || bullet.isNewAdded) {
      skipped.push({ skill, reason: 'anchor_bullet_missing_or_new' }); continue
    }
    // Code fallback only on a paid-experience bullet: a missing-skill claim on a project bullet
    // is the weakest proof; if the writer does it that is a different matter,
    // code itself does not push a claim into a project.
    if (/^projects?$/i.test(s73(bullet.section))) {
      skipped.push({ skill, reason: 'project_anchor_code_fallback_skips' }); continue
    }
    if (usedBullets.has(s73(bullet.bulletId))) {
      skipped.push({ skill, reason: 'anchor_bullet_already_carries_new_skill' }); continue
    }
    const original = s73(bullet.original)
    const rewritten = s73(bullet.rewritten)
    if (!rewritten || presentIn(skill, rewritten) || presentIn(skill, original)) {
      skipped.push({ skill, reason: 'already_present' }); continue
    }
    // Sense check again on the original (the plan may be old;
    // the strict tool anchor stops invention here too).
    const sense = skillSense(skill, original)
    if (!sense.sense) {
      skipped.push({ skill, reason: 'anchor_sense_failed', reasons: sense.reasons }); continue
    }
    const clause = CLAUSE_BY_SKILL.get(skill.toLowerCase())
    if (!clause) {
      skipped.push({ skill, reason: 'no_natural_clause_prep_doc_only' }); continue
    }
    const base = rewritten.replace(/[.;\s]+$/, '')
    bullet.rewritten = `${base}${clause}.`
    if (bullet.rewrittenText) bullet.rewrittenText = bullet.rewritten
    if (bullet.text) bullet.text = bullet.rewritten
    bullet.addedKeywords = [...new Set([...(Array.isArray(bullet.addedKeywords) ? bullet.addedKeywords.filter((k) => s73(k)) : []), skill])]
    bullet.wovenMissingSkills = [...new Set([...(Array.isArray(bullet.wovenMissingSkills) ? bullet.wovenMissingSkills.filter((k) => s73(k)) : []), skill])]
    bullet.keywordStatus = 'suggested_unverified'
    bullet.needsConfirmation = true
    bullet.weaveSource = 'code_fallback_anchored'
    usedBullets.add(s73(bullet.bulletId))
    wovenSkillKeys.add(skill.toLowerCase())
    budget -= 1
    woven.push({
      skill, bulletId: bullet.bulletId, anchorScore: sense.score,
      reasons: sense.reasons, source: 'code_fallback_anchored',
      status: 'suggested_unverified',
      disclosure: `"${skill}" was woven into the anchor bullet by code fallback (the writer had left it out); it is suggested-unverified, will be disclosed in the prep doc, and is proven only if the candidate confirms it.`,
    })
  }
  return { bullets: list, woven, skipped }
}

export default { applyJdWeaveFallback }
