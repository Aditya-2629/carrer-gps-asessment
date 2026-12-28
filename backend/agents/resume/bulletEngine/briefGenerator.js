/**
 * Brief Generator — a light brief for the writer model, not a heavy prompt.
 *
 * Per bullet: method + reason, tense, ownership, metric rule, anchor
 * skills with JD evidence. Global rules stay one short list. The model
 * thinks/writes; code already did the classifying/planning.
 */

import { selectMethod } from './methodSelector.js'

export function buildBulletBrief({
  classified = [],
  weavePlan = null,
} = {}) {
  // Round65: array skill/JD-label/metric writer brief mein asal evidence fake — string-only.
  const s65 = (v) => (typeof v === 'string' ? v : '')
  const plans = Array.isArray(weavePlan?.plans) ? weavePlan.plans : []
  const anchorsByBullet = new Map()
  for (const p of plans) {
    if (p.lane !== 'weave_anchor' || !p.anchorBulletId) continue
    if (!anchorsByBullet.has(String(p.anchorBulletId))) anchorsByBullet.set(String(p.anchorBulletId), [])
    anchorsByBullet.get(String(p.anchorBulletId)).push({
      skill: s65(p.skill),
      jdEvidence: s65(p.jdEvidence?.label) || 'JD frequency not available',
      tier: p.jdEvidence?.tier || null,
      anchorScore: typeof p.anchorScore === 'number' ? p.anchorScore : null,
      anchorReasons: p.anchorReasons,
      disposition: 'weave_anchor',
      instruction: `Weave "${s65(p.skill)}" into this bullet only and declare it in addedKeywords; the original work in this bullet is its anchor.`,
    })
  }
  // Code-side skill -> anchored bullet mapping (28 Dec 2026): every
  // missing/prove skill is either assigned an anchored bullet here or
  // explicitly wall-only + prep-verify below. Nothing is left for the
  // writer to guess, and an unanchored skill is never woven.
  const skillAssignments = plans
    .filter((p) => p.lane === 'weave_anchor' && p.anchorBulletId)
    .map((p) => ({
      skill: s65(p.skill), bulletId: String(p.anchorBulletId),
      anchorScore: typeof p.anchorScore === 'number' ? p.anchorScore : null,
      anchorReasons: p.anchorReasons,
      jdEvidence: s65(p.jdEvidence?.label) || null,
    }))
  const wallOnlyMarking = (p) => ({
    disposition: 'wall_only_prep_verify',
    wallOnly: true,
    prepVerify: true,
    instruction: `"${s65(p.skill)}" has no anchored bullet: skills-wall only + prep-doc verify. Never weave it into any bullet.`,
  })
  const secondaryNotes = plans
    .filter((p) => p.lane === 'secondary_note')
    .map((p) => ({ skill: s65(p.skill), note: s65(p.reason), ...wallOnlyMarking(p) }))
  const prepDocOnly = plans
    .filter((p) => p.lane === 'prep_doc_only')
    .map((p) => ({ skill: s65(p.skill), jdEvidence: s65(p.jdEvidence?.label) || null, ...wallOnlyMarking(p) }))
  const wallOnlyPrepVerify = [...prepDocOnly, ...secondaryNotes]
    .map((p) => ({ skill: p.skill, disposition: p.disposition, instruction: p.instruction }))
  const weaveGate = weavePlan?.weaveGate && typeof weavePlan.weaveGate === 'object'
    ? weavePlan.weaveGate
    : {
      target: 6,
      anchoredCandidates: skillAssignments.length,
      shortfall: Math.max(0, 6 - skillAssignments.length),
      honestShortfall: skillAssignments.length < 6,
      status: skillAssignments.length < 6 ? 'honest_shortfall_no_anchor' : 'anchored_candidates_meet_target',
    }

  const bullets = (Array.isArray(classified) ? classified : []).map((c) => {
    const m = selectMethod(c)
    return {
      bulletId: c.bulletId,
      section: c.section,
      type: c.type,
      method: m.method,
      methodReason: m.reason,
      template: m.template,
      tense: c.isCurrentRole ? 'present' : 'past',
      ownership: c.ownership,
      provenSkills: c.provenSkills,
      metricRule: c.result?.hasMetric
        ? `Preserve verified metric(s) ${(Array.isArray(c.result.metricTokens) ? c.result.metricTokens : []).map((t) => s65(t?.raw)).filter(Boolean).join(', ')} exactly; add no new number.`
        : 'No verified number in original. Suggested metric only if it naturally fits, listed in addedMetrics as suggested_unverified; otherwise qualitative/scope outcome. Invented percent is never final.',
      outcomeClaimAllowed: m.outcomeClaimAllowed,
      anchorSkills: anchorsByBullet.get(String(c.bulletId)) || [],
    }
  })

  const brief = {
    rules: [
      'Rewrite only the work in each original bullet; preserve proven keywords and verified numbers exactly.',
      'Follow each bullet method: duty bullets stay scope-only, never invent an outcome.',
      'Integrate each assigned skill naturally inside its assigned bullet\'s existing action/outcome phrasing (max 1 new skill per bullet). Never append meta-labels (like "added as a skill") or trailing tacked phrases; secondary-note and prep-doc skills never enter main-role bullets.',
      `skillAssignments is the code-side mapping: weave every assigned skill into its assigned bullet and declare it in addedKeywords (target ${weaveGate.target} anchored weaves; ${weaveGate.anchoredCandidates} anchored candidate(s) assigned${weaveGate.honestShortfall ? `, honest shortfall ${weaveGate.shortfall} — do not force unanchored skills to hit the target` : ''}).`,
      'wallOnlyPrepVerify skills have no anchored bullet: skills-wall only + prep-doc verify, never weave them into any bullet.',
      'Never add a new outcome phrase (instituted/introduced/identified/ensured/eliminated ...) whose object is not in the original bullet or the metric plan; such a bullet is rolled back to the original.',
      'Tense per bullet: current role present, ended role/project past, irregular verbs included.',
      'Ownership calibration: contributed/supported never becomes led.',
      'Suggested metrics must be listed in addedMetrics (suggested_unverified) for admin verification.',
    ],
    primaryDomain: s65(weavePlan?.primaryDomain) || null,
    secondaryDomains: (Array.isArray(weavePlan?.secondaryDomains) ? weavePlan.secondaryDomains : []).filter((x) => typeof x === 'string'),
    missingCoreSkills: (Array.isArray(weavePlan?.missingCoreSkills) ? weavePlan.missingCoreSkills : []).filter((x) => typeof x === 'string'),
    skillAssignments,
    wallOnlyPrepVerify,
    weaveGate,
    secondaryNotes,
    prepDocOnly,
    bullets,
  }
  brief.briefChars = JSON.stringify(brief).length
  return brief
}

export default { buildBulletBrief }
