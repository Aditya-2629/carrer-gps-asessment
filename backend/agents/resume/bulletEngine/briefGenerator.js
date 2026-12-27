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
  const anchorsByBullet = new Map()
  for (const p of weavePlan?.plans || []) {
    if (p.lane !== 'weave_anchor' || !p.anchorBulletId) continue
    if (!anchorsByBullet.has(String(p.anchorBulletId))) anchorsByBullet.set(String(p.anchorBulletId), [])
    anchorsByBullet.get(String(p.anchorBulletId)).push({
      skill: p.skill,
      jdEvidence: p.jdEvidence?.label || 'JD frequency not available',
      tier: p.jdEvidence?.tier || null,
      anchorReasons: p.anchorReasons,
    })
  }
  const secondaryNotes = (weavePlan?.plans || [])
    .filter((p) => p.lane === 'secondary_note')
    .map((p) => ({ skill: p.skill, note: p.reason }))
  const prepDocOnly = (weavePlan?.plans || [])
    .filter((p) => p.lane === 'prep_doc_only')
    .map((p) => ({ skill: p.skill, jdEvidence: p.jdEvidence?.label || null }))

  const bullets = (classified || []).map((c) => {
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
        ? `Preserve verified metric(s) ${c.result.metricTokens.map((t) => t.raw).join(', ')} exactly; add no new number.`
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
    primaryDomain: weavePlan?.primaryDomain || null,
    secondaryDomains: weavePlan?.secondaryDomains || [],
    missingCoreSkills: weavePlan?.missingCoreSkills || [],
    secondaryNotes,
    prepDocOnly,
    bullets,
  }
  brief.briefChars = JSON.stringify(brief).length
  return brief
}

export default { buildBulletBrief }
