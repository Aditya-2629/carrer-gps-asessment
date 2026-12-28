/**
 * Weave Planner — where (and whether) a missing JD skill may enter a bullet.
 *
 * Rules:
 * - A missing skill weaves ONLY into its single best anchor bullet
 *   (score >= 2, same-work evidence), max 1 new skill per bullet.
 *   No anchor -> preparation document, never forced into a bullet.
 * - The brief carries JD evidence per skill: "x/y JDs, required a /
 *   preferred b, tier T". Preferred-only skills are never Core
 *   (JD-pipeline rule, 22 Dec 2026: requiredCount=0 must be respected).
 * - Domain weight: the main role/domain is primary; a side project is
 *   secondary. A skill whose domain only appears in a side project
 *   (Haswanth-type case: supply-chain main role + clinical side project
 *   -> HIPAA) is at most a secondary note — never a missing-core skill
 *   for the main role, never woven into main-role bullets.
 *
 * Evidence shapes accepted (JD pipeline + this repo):
 * { skill|keyword|name, count|jdCount|frequency, totalJds|jdSampleSize|
 *   sampleSize, requiredCount, preferredCount, tier|category|band,
 *   percentage|weightedPercentage, isSample }
 */

import { foldUnicode } from '../validation/rewriteGuards.js'
import { canonicalSkillKey } from './bulletParser.js'
import { anchorScore } from './anchorScore.js'

// anchorScore lives in ./anchorScore.js (leaf, shared with the DOCX
// gate); re-exported here for existing callers.
export { anchorScore }

// Round60: ['80']/true Number()/String() se asal JD count/skill fake
// ban jaata tha — sirf asal number, saaf numeric string, asal string gine.
const n60 = (v) => (typeof v === 'number' && Number.isFinite(v) ? v
  : typeof v === 'string' && /^-?\d+(?:\.\d+)?$/.test(v.trim()) ? Number(v.trim()) : null)
const s60 = (v) => (typeof v === 'string' ? v : '')


export const isProjectSection = (section) => /^projects?$/i.test(s60(section).trim())

export const DOMAIN_PATTERNS = {
  healthcare: /\b(hipaa|clinical|patient|healthcare|claims|payer|medicaid|medicare|ehr|emr|hl7|fhir|icd-?10|provider\s+billing|hospital|pharma)\b/i,
  supply_chain: /\b(supply\s+chain|logistics|procurement|inventory|warehouse|sku|3pl|wms|tms|freight|shipment|vendor\s+management|demand\s+planning)\b/i,
  fintech: /\b(fintech|payments?|banking|kyc|aml|pci-?dss|gaap|ifrs|ledger|trading|insurance\s+underwriting|loan)\b/i,
  marketing: /\b(campaign|seo|sem|content\s+marketing|brand|social\s+media|conversion\s+rate\s+optimi|audience)\b/i,
  sales: /\b(sales\s+pipeline|quota|lead\s+generation|crm|account\s+executive|business\s+development)\b/i,
  manufacturing: /\b(manufacturing|production\s+line|quality\s+control|lean|six\s+sigma|plant\s+operations)\b/i,
  education: /\b(curriculum|students?|classroom|e-?learning|lms|instructional)\b/i,
}

const DOMAIN_SKILLS = {
  healthcare: ['hipaa', 'hl7', 'fhir', 'icd-10', 'cpt', 'medicaid', 'medicare', 'ehr', 'emr', 'edi 837', 'edi 835', 'claims processing', 'clinical data'],
  supply_chain: ['wms', 'tms', 'sap mm', 'inventory management', 'demand planning', 'procurement', 'logistics', 'warehouse management', 'supply chain'],
  fintech: ['kyc', 'aml', 'pci-dss', 'gaap', 'ifrs', 'fp&a', 'financial modeling', 'financial modelling'],
  marketing: ['seo', 'sem', 'google analytics', 'hubspot', 'marketo'],
  sales: ['salesforce', 'crm'],
}

export function domainOfText(text = '') {
  // Same guard for bullet text: "data warehouse" mentions must not
  // vote supply_chain in the domain weights.
  const clean = foldUnicode(s60(text)).replace(/\bdata\s+warehous\w*/gi, 'data platform')
  let best = null
  let bestHits = 0
  for (const [domain, re] of Object.entries(DOMAIN_PATTERNS)) {
    const hits = (clean.match(new RegExp(re.source, 'gi')) || []).length
    if (hits > bestHits) { bestHits = hits; best = domain }
  }
  return bestHits > 0 ? best : null
}

export function domainOfSkill(skill = '') {
  const low = s60(skill).toLowerCase().trim()
  // Lane B six-verify: "Data Warehouse" is a data-platform label,
  // not supply-chain warehouse work — the bare 'warehouse' pattern
  // made it secondary_note on healthcare/data main roles
  // (Sanjana/Deepanjan) and it could never weave or count missing.
  if (/^data\s+warehous/.test(low)) return null
  for (const [domain, skills] of Object.entries(DOMAIN_SKILLS)) {
    if (skills.includes(low)) return domain
  }
  return domainOfText(skill)
}

/**
 * Primary domain = paid experience bullets (weighted), secondary =
 * projects / side work. A project domain never outranks the main role.
 */
export function computeDomainWeights(classified = []) {
  const expCounts = {}
  const projCounts = {}
  for (const c of classified || []) {
    const d = domainOfText(`${s60(c?.roleTitle)} ${s60(c?.text)}`)
    if (!d) continue
    if (isProjectSection(c.section)) projCounts[d] = (projCounts[d] || 0) + 1
    else expCounts[d] = (expCounts[d] || 0) + 1
  }
  // Tie = both are main domains. Picking whichever bullet came first
  // arbitrarily demoted a real main domain to secondary (critic round).
  const sorted = Object.entries(expCounts).sort((a, b) => b[1] - a[1])
  const topCount = sorted[0]?.[1] || 0
  const primaryDomains = sorted.filter(([, n]) => n === topCount && n > 0).map(([d]) => d)
  const primaryDomain = primaryDomains.length === 1 ? primaryDomains[0] : null
  const secondaryDomains = [...new Set([
    ...Object.keys(projCounts),
    ...Object.keys(expCounts),
  ])].filter((d) => !primaryDomains.includes(d))
  return { primaryDomain, primaryDomains, secondaryDomains, experienceDomainCounts: expCounts, projectDomainCounts: projCounts }
}

/** Tier rule mirrors keywordAlignment.computeMarketSkillTier + preferred-only correction. */
export function tierForEvidence({ jdCount: jdIn, totalJds: totalIn, requiredCount: reqIn, preferredCount: prefIn, tier } = {}) {
  const jdCount = n60(jdIn); const totalJds = n60(totalIn)
  const requiredCount = n60(reqIn); const preferredCount = n60(prefIn)
  let t = ['Core','Supporting','Bonus'].includes(tier) ? tier : null
  if (!t && jdCount != null && totalJds > 0) {
    const pct = Math.round((jdCount / totalJds) * 100)
    t = pct >= 12 && jdCount >= 3 ? 'Core' : pct >= 5 && jdCount >= 3 ? 'Supporting' : 'Bonus'
  }
  // Preferred-only is never Core, whatever the upstream tier says.
  if (requiredCount === 0 && preferredCount != null && preferredCount > 0 && t === 'Core') {
    t = 'Supporting'
  }
  // 1-2 JD skill is never Core/missingCore; Core below 12% is Supporting
  // (mirrors keywordAlignment, live-bucket critic).
  if (jdCount != null && totalJds >= 8 && jdCount < 3) t = 'Bonus'
  else if (t === 'Core' && jdCount != null && totalJds >= 8 &&
    Math.round((jdCount / totalJds) * 100) < 12) {
    t = Math.round((jdCount / totalJds) * 100) >= 5 && jdCount >= 3 ? 'Supporting' : 'Bonus'
  }
  return t || 'Bonus'
}

export function normalizeJdEvidence(entry, { jdSampleSize = 0, isSample = false } = {}) {
  if (!entry) return null
  const skill = typeof entry === 'string'
    ? entry.trim()
    : (s60(entry.skill) || s60(entry.keyword) || s60(entry.name)).trim()
  if (!skill) return null
  const obj = entry && typeof entry === 'object' && !Array.isArray(entry) ? entry : {}
  const jdCountRaw = obj.count ?? obj.jdCount ?? obj.frequency ?? null
  const totalRaw = obj.totalJds ?? obj.jdSampleSize ?? obj.sampleSize ?? jdSampleSize ?? null
  const jdCount = n60(jdCountRaw)
  const totalParsed = n60(totalRaw)
  const totalJds = totalParsed == null || totalParsed === 0 ? null : totalParsed
  const requiredCount = n60(obj.requiredCount)
  const preferredCount = n60(obj.preferredCount)
  const tier = tierForEvidence({
    jdCount, totalJds, requiredCount, preferredCount,
    tier: s60(obj.tier) || s60(obj.category) || s60(obj.band) || null,
  })
  const sample = (obj.isSample ?? isSample) === true // Round79 array isSample SAMPLE label fake nahi
  const labelParts = []
  if (jdCount != null && totalJds) labelParts.push(`in ${jdCount} of ${totalJds} JDs`)
  else labelParts.push('JD frequency not available for this skill')
  if (requiredCount != null || preferredCount != null) {
    labelParts.push(`required ${requiredCount ?? '?'}, preferred ${preferredCount ?? '?'}`)
  }
  labelParts.push(`tier ${tier}`)
  if (sample) labelParts.push('SAMPLE JD data')
  return {
    skill,
    jdCount: Number.isFinite(jdCount) ? jdCount : null,
    totalJds,
    requiredCount,
    preferredCount,
    tier,
    percentage: n60(obj.weightedPercentage) ?? n60(obj.percentage) ??
      (jdCount != null && totalJds ? Math.round((jdCount / totalJds) * 100) : null),
    isSample: sample,
    preferredOnly: requiredCount === 0 && preferredCount != null && preferredCount > 0,
    label: labelParts.join(', '),
  }
}

/** USP weave target: anchored weaves to aim for, never forced. */
export const WEAVE_TARGET = 6

function decoratePlan(plan) {
  const wallOnly = plan.lane === 'prep_doc_only' || plan.lane === 'secondary_note'
  return {
    ...plan,
    disposition: wallOnly ? 'wall_only_prep_verify' : plan.lane,
    wallOnly,
    prepVerify: wallOnly,
    wallOnlyPrepVerify: wallOnly,
  }
}

/**
 * Plan weaves for missing + claimed skills.
 * Returns per-skill plan entries; lane:
 *   weave_anchor      -> weave into anchorBulletId only
 *   secondary_note    -> side-project domain skill; note/prep-doc only,
 *                        never missing-core, never main-role weave
 *   prep_doc_only     -> no honest anchor
 *   already_proven    -> a bullet already proves it
 * prep_doc_only / secondary_note are explicitly wall-only +
 * prep-verify (disposition 'wall_only_prep_verify'): the skill stays
 * in the skills wall for ATS/recruiter search and is verified in the
 * prep document, never woven into a bullet.
 *
 * Assignment is a maximum bipartite matching (skill -> anchored
 * bullet, max 1 new skill per bullet), not first-come greedy: a
 * skill with several anchor bullets must not starve a skill whose
 * only anchor is one of them (28 Dec 2026 — anchored candidates were
 * left unassigned and wovenTotal stayed at 2). The gate reports the
 * anchored-candidate count against WEAVE_TARGET and an honest
 * shortfall when fewer anchored candidates exist; it never forces
 * an unanchored weave to hit the target.
 */
export function planWeaves({
  classified = [],
  missingSkillsEvidence = [],
  skillsToProve = [],
  jdSampleSize = 0,
  isSampleJdData = false,
} = {}) {
  // Malformed classified entries (null / missing provenSkills from an
  // upstream shape drift) must not crash the planner and kill the
  // report (Lane A probe 28 Dec); non-objects drop, provenSkills
  // coerces to string-only array, never fake text.
  classified = (Array.isArray(classified) ? classified : [])
    .filter((c) => c && typeof c === 'object' && !Array.isArray(c))
    .map((c) => ({
      ...c,
      text: s60(c.text),
      provenSkills: (Array.isArray(c.provenSkills) ? c.provenSkills : [])
        .filter((s) => typeof s === 'string'),
    }))
  const weights = computeDomainWeights(classified)
  const provenSet = new Set(classified.flatMap((c) => c.provenSkills.map((s) => canonicalSkillKey(s))))
  const entries = []

  // Phase 1: per-skill classification. Returns a final plan for
  // proven / domain-gated skills, or the scored anchor candidates
  // for skills eligible to weave (assignment happens in phase 2).
  const classifyOne = (evidence, lane0) => {
    const skill = evidence.skill
    const skillDomain = domainOfSkill(skill)
    const base = {
      skill, lane: lane0, jdEvidence: evidence, skillDomain,
      anchorBulletId: null, anchorScore: 0, anchorReasons: [],
      missingCore: false, reason: '',
    }
    if (provenSet.has(canonicalSkillKey(skill))) {
      // Proven only in side-project/secondary work while the main role is
      // another domain: secondary note, never missing-core/main proof.
      const provenInMain = classified.some((c) =>
        !isProjectSection(c.section) &&
        c.provenSkills.some((s) => canonicalSkillKey(s) === canonicalSkillKey(skill)))
      const domainMismatch0 = Boolean(
        skillDomain && weights.primaryDomains.length > 0 && !weights.primaryDomains.includes(skillDomain)
      )
      if (domainMismatch0 && !provenInMain) {
        return { final: {
          ...base, lane: 'secondary_note', missingCore: false,
          reason: `"${skill}" (${skillDomain}) is proven only in side-project/secondary work; main role domain is ${weights.primaryDomain}. Secondary note only — not a missing-core skill and not main-role proof.`,
        } }
      }
      return { final: { ...base, lane: 'already_proven', reason: 'A bullet already proves this skill; no weave needed.' } }
    }

    const scored = classified
      .map((c) => ({ c, ...anchorScore(skill, c.text) }))
      .filter((s) => s.score >= 2 && !s.blocked)
      .sort((a, b) => b.score - a.score ||
        (isProjectSection(a.c.section) ? 1 : 0) - (isProjectSection(b.c.section) ? 1 : 0))

    // Domain-weight gate (Haswanth-type regression): a skill from a
    // different domain than the main role — e.g. HIPAA (healthcare) when
    // the main role is supply_chain and clinical work is only a side
    // project — is at most a secondary note. It must never become a
    // missing-core skill for the main role or weave into main-role
    // bullets, even if a generic anchor word (audit/compliance) matches.
    const domainMismatch = Boolean(
      skillDomain && weights.primaryDomains.length > 0 && !weights.primaryDomains.includes(skillDomain)
    )
    if (domainMismatch) {
      return { final: {
        ...base, lane: 'secondary_note', missingCore: false,
        reason: `"${skill}" is a ${skillDomain} skill but the main role domain is ${weights.primaryDomains.join('/')} (secondary domains: ${weights.secondaryDomains.join(', ') || 'none'}). Secondary note only — not a missing-core skill for the main role, do not weave into main-role bullets; mention only against the side-project work if at all.`,
      } }
    }
    // Domain-compliance skill with NO domain evidence anywhere (HIPAA
    // anchored only by generic audit/compliance words) never weaves:
    // preparation document only until real domain work is confirmed.
    if (skillDomain && !classified.some((c) => domainOfText(`${s60(c?.roleTitle)} ${s60(c?.text)}`) === skillDomain)) {
      const missingCore0 = lane0 === 'missing' && evidence.tier === 'Core' && !evidence.preferredOnly
      return { final: {
        ...base, lane: 'prep_doc_only', missingCore: missingCore0,
        reason: `"${skill}" is a ${skillDomain} domain skill but no bullet shows ${skillDomain} work; a generic audit/compliance anchor is not domain evidence. Preparation document only — do not weave it into a bullet.`,
      } }
    }

    const missingCore = lane0 === 'missing' && evidence.tier === 'Core' && !evidence.preferredOnly && !domainMismatch
    return { base, scored, missingCore, evidence }
  }

  const tierRank = { Core: 0, Supporting: 1, Bonus: 2 }
  const missing = (missingSkillsEvidence || [])
    .map((e) => normalizeJdEvidence(e, { jdSampleSize, isSample: isSampleJdData }))
    .filter(Boolean)
    // Decision #2: check Core missing JD skills first, then Supporting/Bonus
    // secondary skills using the exact same strict anchorScore gate.
    .sort((a, b) => (tierRank[a.tier] ?? 2) - (tierRank[b.tier] ?? 2)
      || (b.percentage ?? 0) - (a.percentage ?? 0))
  // One plan per skill (CONTROLLABLE defect 3): a skill that is both
  // JD-missing and claimed-only was planned twice; the second plan
  // consumed another anchor / fell to prep_doc_only, and guards then
  // flagged the first plan's honest weave as weave_off_anchor
  // (100 reviews / 200 users). First (strongest-evidence) plan wins.
  const plannedKeys = new Set()
  const entryByKey = new Map()
  const addEntry = (ev, lane0) => {
    const entry = { ...classifyOne(ev, lane0), lane0, claimedOnlyAlso: false }
    entries.push(entry)
    entryByKey.set(canonicalSkillKey(ev.skill), entry)
    return entry
  }
  for (const ev of missing) {
    const k = canonicalSkillKey(ev.skill)
    if (plannedKeys.has(k)) continue
    plannedKeys.add(k)
    addEntry(ev, 'missing')
  }

  for (const entry of skillsToProve || []) {
    const ev = normalizeJdEvidence(entry, { jdSampleSize, isSample: isSampleJdData }) ||
      { skill: s60(entry) || 'skill', label: 'claimed in summary/Skills section, not proven in bullets', tier: 'Bonus', preferredOnly: false }
    const k = canonicalSkillKey(ev.skill)
    if (plannedKeys.has(k)) {
      const existing = entryByKey.get(k)
      if (existing) existing.claimedOnlyAlso = true
      continue
    }
    plannedKeys.add(k)
    addEntry(ev, 'claimed')
  }

  // Phase 2: maximum bipartite matching skill -> anchor bullet
  // (Kuhn augmenting paths, entries in evidence order, each entry's
  // candidates in anchor-score order). Maximises the number of
  // anchored assignments under max-1-new-skill-per-bullet.
  const eligibleIdx = entries
    .map((e, i) => (e.final ? -1 : i)).filter((i) => i >= 0)
  const bulletOwner = new Map() // bulletId -> entry index
  const tryAssign = (entryIdx, visited) => {
    for (const cand of entries[entryIdx].scored) {
      const bulletId = String(cand.c.bulletId)
      if (visited.has(bulletId)) continue
      visited.add(bulletId)
      const owner = bulletOwner.get(bulletId)
      if (owner === undefined || tryAssign(owner, visited)) {
        bulletOwner.set(bulletId, entryIdx)
        return true
      }
    }
    return false
  }
  for (const i of eligibleIdx) tryAssign(i, new Set())
  const assignedBulletByEntry = new Map()
  for (const [bulletId, entryIdx] of bulletOwner) assignedBulletByEntry.set(entryIdx, bulletId)

  // Phase 3: finalise plans in entry order.
  const plans = entries.map((entry, i) => {
    let plan
    if (entry.final) {
      plan = entry.final
    } else {
      const { base, scored, missingCore, evidence } = entry
      const bulletId = assignedBulletByEntry.get(i)
      const anchor = bulletId
        ? scored.find((s) => String(s.c.bulletId) === bulletId)
        : null
      if (!anchor) {
        plan = {
          ...base, lane: 'prep_doc_only', missingCore,
          reason: scored.length > 0
            ? 'Only anchor bullet(s) already carry another new skill (max 1 per bullet); leave for preparation document.'
            : 'No natural anchor in existing bullets. Do not force it; preparation document only.',
        }
      } else {
        plan = {
          ...base, lane: 'weave_anchor', missingCore,
          anchorBulletId: anchor.c.bulletId, anchorScore: anchor.score,
          anchorReasons: anchor.reasons,
          reason: `Weave only into anchor bullet ${anchor.c.bulletId} (${anchor.reasons.join('; ')}). JD evidence: ${evidence.label}.`,
        }
      }
    }
    if (entry.lane0 === 'claimed') {
      plan = {
        ...plan,
        reason: `${plan.reason} Claimed-only skill: weaving it makes it a claim to confirm, not proven, until the candidate confirms the work.`,
      }
    }
    if (entry.claimedOnlyAlso) {
      plan = {
        ...plan, claimedOnlyAlso: true,
        reason: `${plan.reason} Also claimed-only in summary/Skills: weaving it makes it a claim to confirm, not proven, until the candidate confirms the work.`,
      }
    }
    return decoratePlan(plan)
  })

  const skillAssignments = plans
    .filter((p) => p.lane === 'weave_anchor')
    .map((p) => ({
      skill: p.skill, bulletId: p.anchorBulletId,
      anchorScore: p.anchorScore, anchorReasons: p.anchorReasons,
      jdEvidence: p.jdEvidence?.label || null, missingCore: p.missingCore,
    }))
  const wallOnlyPrepVerify = plans
    .filter((p) => p.wallOnlyPrepVerify)
    .map((p) => ({
      skill: p.skill,
      lane: p.lane,
      priorityBand: p.missingCore ? 'core' : 'secondary',
      disposition: 'wall_only_prep_verify',
      jdEvidence: p.jdEvidence?.label || null,
      reason: p.reason,
      whyNotWoven: p.reason,
      verifyAndLearn: `Keep "${p.skill}" in the Skills Wall only until you can cite a concrete project or role example. To verify or build proof, document the exact tool, action, and measurable outcome where you used "${p.skill}".`,
    }))
  const anchoredCandidates = skillAssignments.length
  const shortfall = Math.max(0, WEAVE_TARGET - anchoredCandidates)
  return {
    plans,
    ...weights,
    missingCoreSkills: [...new Set(plans.filter((p) => p.missingCore).map((p) => p.skill))],
    secondaryNotes: [...new Set(plans.filter((p) => p.lane === 'secondary_note').map((p) => p.skill))],
    skillAssignments,
    wallOnlyPrepVerify,
    weaveGate: {
      target: WEAVE_TARGET,
      anchoredCandidates,
      shortfall,
      honestShortfall: shortfall > 0,
      status: shortfall > 0 ? 'honest_shortfall_no_anchor' : 'anchored_candidates_meet_target',
      note: shortfall > 0
        ? `Only ${anchoredCandidates} anchored weave candidate(s) exist against a target of ${WEAVE_TARGET}; the shortfall is honest — unanchored skills stay wall-only + prep-verify and are never force-woven to hit the target.`
        : `${anchoredCandidates} anchored weave candidate(s) assigned against a target of ${WEAVE_TARGET}; each must land in its anchor bullet.`,
    },
  }
}

export default { planWeaves, normalizeJdEvidence, anchorScore, computeDomainWeights, domainOfSkill, domainOfText, WEAVE_TARGET }
