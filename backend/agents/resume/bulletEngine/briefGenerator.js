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
      anchorReasons: p.anchorReasons,
    })
  }
  const secondaryNotes = plans
    .filter((p) => p.lane === 'secondary_note')
    .map((p) => ({ skill: s65(p.skill), note: s65(p.reason) }))
  const prepDocOnly = plans
    .filter((p) => p.lane === 'prep_doc_only')
    .map((p) => ({ skill: s65(p.skill), jdEvidence: s65(p.jdEvidence?.label) || null }))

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
      'Weave an anchor skill only into its anchor bullet (max 1 new skill per bullet); secondary-note and prep-doc skills never enter main-role bullets.',
      'Tense per bullet: current role present, ended role/project past, irregular verbs included.',
      'Ownership calibration: contributed/supported never becomes led.',
      'Suggested metrics must be listed in addedMetrics (suggested_unverified) for admin verification.',
    ],
    primaryDomain: s65(weavePlan?.primaryDomain) || null,
    secondaryDomains: (Array.isArray(weavePlan?.secondaryDomains) ? weavePlan.secondaryDomains : []).filter((x) => typeof x === 'string'),
    missingCoreSkills: (Array.isArray(weavePlan?.missingCoreSkills) ? weavePlan.missingCoreSkills : []).filter((x) => typeof x === 'string'),
    secondaryNotes,
    prepDocOnly,
    bullets,
  }
  brief.briefChars = JSON.stringify(brief).length
  return brief
}

export default { buildBulletBrief }
