/**
 * JD missing-skill weave CODE FALLBACK (24 Dec 2026, USP up).
 *
 * Problem (RERATE2): writer model (stand-in mein, aur live mein bhi
 * kabhi-kabhi) missing JD skills bullet mein weave hi nahi karta tha —
 * wovenAfter 0% har user par, chahe anchor bullet maujood ho. JD
 * coverage USP hai; writer ki omission par poora USP girna nahi chahiye.
 *
 * Yeh fallback writer ke BAAD chalta hai aur sirf wohi skill weave
 * karta hai jo bullet-engine weave plan ne pehle se `weave_anchor`
 * lane diya ho (anchorScore >= 2 original bullet par, domain gate
 * pass, max 1 new skill per bullet, prep-doc-only / secondary-note
 * kabhi nahi). Named-tool skills (Snowflake, dbt, Tableau...) strict
 * anchor se blocked rehte hain — bullet mein tool ka naam/mechanism
 * nahi to code tool usage invent NAHI karta. Weave hamesha
 * suggested_unverified + needsConfirmation + prep disclosure ke saath
 * jata hai (proofReport defaultAllowedWoven), proven coverage
 * (`after`) isse nahi badhta — sirf wovenAfter lane badhta hai.
 *
 * Clause mapped generic labels ke liye natural work-clause hai;
 * unmapped label tabhi weave hota hai jab anchor token se clause ban
 * sake, warna prep-doc lane hi rehta hai (padding staple nahi).
 */
import { skillSense } from './anchorScore.js'

// Skills-row labels: ATS inhe skills wall mein padhta hai; bullet mein
// force karna padding hai (weaver ka v10/F rule, yahan bhi wahi).
const SKILLS_ROW_LABELS = new Set([
  'process improvement', 'data visualization', 'statistics',
])

// Natural clause per generic label family (universal, candidate-
// specific nahi). Clause bullet ke apne kaam ko naam deta hai;
// skill usi kaam ka hissa bankar aata hai, alag daava bankar nahi.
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

const presentIn = (skill, text) => {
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
 * Input bullets mutate nahi hote; woven bullet ki copy banti hai.
 */
export function applyJdWeaveFallback(bullets = [], weavePlan = {}, { maxWeaves = 3 } = {}) {
  const list = (Array.isArray(bullets) ? bullets : []).map((b) => ({ ...b }))
  const byId = new Map(list.map((b) => [String(b.bulletId), b]))
  const woven = []
  const skipped = []
  const alreadyWovenMissing = new Set()
  for (const b of list) {
    for (const kw of b.wovenMissingSkills || []) alreadyWovenMissing.add(String(kw).toLowerCase())
  }
  // Writer ne pehle se kuch missing weave kiya ho to fallback sirf
  // bachi hui jagah bharta hai; total woven-missing cap 3 (stuffing nahi).
  let budget = Math.max(0, maxWeaves - alreadyWovenMissing.size)
  const wovenSkillKeys = new Set(alreadyWovenMissing)
  const usedBullets = new Set(list
    .filter((b) => (b.wovenMissingSkills || []).length > 0)
    .map((b) => String(b.bulletId)))

  for (const plan of weavePlan?.plans || []) {
    const skill = String(plan?.skill || '').trim()
    if (!skill) continue
    if (plan.lane !== 'weave_anchor' || !plan.anchorBulletId) {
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
    const bullet = byId.get(String(plan.anchorBulletId))
    if (!bullet || bullet.isNewAdded) {
      skipped.push({ skill, reason: 'anchor_bullet_missing_or_new' }); continue
    }
    // Code fallback sirf paid-experience bullet par: project bullet
    // par missing-skill claim sabse kamzor proof hai, writer kare to
    // alag baat, code khud project mein claim nahi ghusata.
    if (/^projects?$/i.test(String(bullet.section || ''))) {
      skipped.push({ skill, reason: 'project_anchor_code_fallback_skips' }); continue
    }
    if (usedBullets.has(String(bullet.bulletId))) {
      skipped.push({ skill, reason: 'anchor_bullet_already_carries_new_skill' }); continue
    }
    const original = String(bullet.original || '')
    const rewritten = String(bullet.rewritten || '')
    if (!rewritten || presentIn(skill, rewritten) || presentIn(skill, original)) {
      skipped.push({ skill, reason: 'already_present' }); continue
    }
    // Dobara sense check original par (plan purana ho sakta hai;
    // strict tool anchor yahan bhi invention rokta hai).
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
    bullet.addedKeywords = [...new Set([...(bullet.addedKeywords || []), skill])]
    bullet.wovenMissingSkills = [...new Set([...(bullet.wovenMissingSkills || []), skill])]
    bullet.keywordStatus = 'suggested_unverified'
    bullet.needsConfirmation = true
    bullet.weaveSource = 'code_fallback_anchored'
    usedBullets.add(String(bullet.bulletId))
    wovenSkillKeys.add(skill.toLowerCase())
    budget -= 1
    woven.push({
      skill, bulletId: bullet.bulletId, anchorScore: sense.score,
      reasons: sense.reasons, source: 'code_fallback_anchored',
      status: 'suggested_unverified',
      disclosure: `"${skill}" code fallback se anchor bullet mein weave hua (writer ne chhoda tha); suggested-unverified hai, prep doc mein disclose hoga, candidate confirm kare to hi proven.`,
    })
  }
  return { bullets: list, woven, skipped }
}

export default { applyJdWeaveFallback }
