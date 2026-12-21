/**
 * Added-items review — what the AI ADDED to a candidate's resume that was not
 * in the original (woven missing skills, added metrics, brand-new bullets).
 *
 * Aditya's flow: the ATS resume + prep doc are sent by HIM from the admin
 * panel after the call. So the gate lives in admin: before sending, he sees
 * this flagged list and explicitly acknowledges it. There is deliberately NO
 * candidate-facing confirmation screen.
 */

function asStringList(value) {
  if (!Array.isArray(value)) return []
  return value
    .map((v) => (typeof v === 'string' ? v : v?.keyword || v?.name || v?.metric || v?.text || ''))
    .map((s) => String(s).trim())
    .filter(Boolean)
}

function bulletText(b) {
  return String(b?.rewrittenText || b?.readyToUseRewrite || b?.rewritten || b?.rewrite || b?.text || '').trim()
}

function originalBulletText(b) {
  return String(b?.original || b?.originalText || b?.sourceText || '').trim()
}

/**
 * Collect every AI-added skill/metric/new bullet from a report, flagged for
 * admin review. Pure function — unit-testable without DB/LLM.
 */
export function collectAddedItemsReview(aiReport = {}) {
  const ra = aiReport?.resume_agent || {}
  const bullets = [
    ...(Array.isArray(aiReport?.bulletRewrites) ? aiReport.bulletRewrites : []),
    ...(Array.isArray(ra.bulletRewrites) ? ra.bulletRewrites : []),
    ...(Array.isArray(ra.dashboard?.bulletAudit) ? ra.dashboard.bulletAudit : []),
  ]
  // Dedupe bullets mirrored across alias keys.
  const seenBullet = new Set()
  const uniqueBullets = []
  for (const b of bullets) {
    if (!b || typeof b !== 'object') continue
    const key = `${b.bulletId || ''}|${originalBulletText(b).toLowerCase()}|${bulletText(b).toLowerCase()}`
    if (seenBullet.has(key)) continue
    seenBullet.add(key)
    uniqueBullets.push(b)
  }

  const addedSkills = new Set()
  const addedMetrics = []
  const newBullets = []

  for (const b of uniqueBullets) {
    for (const kw of asStringList(b.addedKeywords)) addedSkills.add(kw)
    for (const m of asStringList(b.addedMetrics)) {
      addedMetrics.push({
        metric: m,
        bulletId: b.bulletId || null,
        original: originalBulletText(b),
        rewritten: bulletText(b),
        flagged: true,
        reason: 'Metric added by AI — not present in the original bullet. Verify with the candidate before sending.',
      })
    }
    if (b.isNewAdded && bulletText(b)) {
      newBullets.push({
        bulletId: b.bulletId || null,
        company: b.company || b.roleTitle || null,
        text: bulletText(b),
        addedKeywords: asStringList(b.addedKeywords),
        flagged: true,
        reason: 'Brand-new bullet written by AI (no original bullet). Verify with the candidate before sending.',
      })
    }
  }

  // Woven keywords recorded on keyword alignment (missing skills woven in).
  for (const kw of asStringList(aiReport?.keywordAlignment?.wovenKeywords)) addedSkills.add(kw)
  for (const kw of asStringList(ra.keywordAlignment?.wovenKeywords)) addedSkills.add(kw)

  const addedSkillsList = [...addedSkills].map((skill) => ({
    skill,
    flagged: true,
    reason: 'Skill woven into the rewritten resume — confirm the candidate actually has it before sending.',
  }))

  return {
    requiresAdminReview: addedSkillsList.length > 0 || addedMetrics.length > 0 || newBullets.length > 0,
    counts: {
      addedSkills: addedSkillsList.length,
      addedMetrics: addedMetrics.length,
      newBullets: newBullets.length,
    },
    addedSkills: addedSkillsList,
    addedMetrics,
    newBullets,
  }
}

export default collectAddedItemsReview
