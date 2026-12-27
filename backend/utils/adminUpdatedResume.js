// Admin Updated Resume Preview builder (27 Dec): canonical original par
// full rewrites apply karo. Pehle preview canonicalResume hi tha —
// 0/28 rewrites applied, metrics gayab, sections adhoore.
const norm = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const textOf = (b) => (typeof b === 'string' ? b : b?.text || b?.original || b?.originalText || '')
const rewriteOf = (r) => r?.proposedRewrite || r?.rewrittenText || r?.rewritten || r?.rewrite || r?.suggestedRewrite || r?.correctedText || ''

export function buildAdminUpdatedResume({ canonical = {}, original = {}, rewrites = [], summaryRewrite = '', categorizedSkills = null, candidate = {} } = {}) {
  const base = canonical && Object.keys(canonical).length ? canonical : original
  const byId = new Map(), byText = new Map()
  for (const r of rewrites || []) {
    if (r?.bulletId) byId.set(String(r.bulletId), r)
    const t = norm(r?.original || r?.originalText || r?.text)
    if (t) byText.set(t, r)
  }
  let total = 0, applied = 0, metrics = 0
  const applyGroup = (group) => (group || []).map((g) => ({
    ...g,
    bullets: (g?.bullets || g?.bulletPoints || []).map((b) => {
      total += 1
      const id = typeof b === 'object' ? String(b.id || b.bulletId || '') : ''
      const r = (id && byId.get(id)) || byText.get(norm(textOf(b)))
      const rw = r ? rewriteOf(r) : ''
      if (rw && norm(rw) !== norm(textOf(b))) applied += 1
      const addedMetrics = Array.isArray(r?.addedMetrics) ? r.addedMetrics.filter(Boolean) : []
      metrics += addedMetrics.length
      return {
        bulletId: id || r?.bulletId || null,
        original: textOf(b),
        rewritten: rw || textOf(b),
        text: rw || textOf(b),
        addedMetrics,
        addedKeywords: Array.isArray(r?.addedKeywords) ? r.addedKeywords.filter(Boolean) : [],
        isNewAdded: Boolean(r?.isNewAdded),
      }
    }),
  }))
  const experience = applyGroup(base.experiences || base.experience || [])
  const projects = applyGroup(base.projects || [])
  // Skills categorized + dedup (flat 106 pills band)
  let skills = categorizedSkills || base.categorizedSkills || null
  if (!skills || Array.isArray(skills)) {
    const flat = Array.isArray(skills) ? skills : (base.skills || base.flatSkills || [])
    skills = { Skills: flat }
  }
  const seenSkill = new Set(); const cleanSkills = {}
  for (const [cat, list] of Object.entries(skills || {})) {
    const out = []
    for (const s of [].concat(list || [])) {
      const name = typeof s === 'string' ? s : s?.name
      if (!name || seenSkill.has(norm(name))) continue
      seenSkill.add(norm(name)); out.push(name)
    }
    if (out.length) cleanSkills[cat] = out
  }
  const cleanEdu = (base.education || original.education || []).filter((e) => {
    const t = norm(typeof e === 'string' ? e : `${e?.degree || ''} ${e?.school || e?.institution || ''} ${e?.field || ''}`)
    return t && t !== 'degree' && t !== 'degree degree'
  })
  const certifications = (base.certifications || original.certifications || []).filter(Boolean)
  const links = base.links || original.links || []
  const contact = base.contact || base.candidate?.contact || {}
  const header = {
    name: candidate.name || base.name || base.candidate?.name || '',
    targetRole: candidate.targetRole || base.targetRole || base.target_role || '',
    email: candidate.email || contact.email || '',
    phone: candidate.phone || contact.phone || '',
    location: candidate.location || contact.location || base.location || '',
    linkedin: candidate.linkedin || contact.linkedin || links.find?.((l) => /linkedin/i.test(l?.label || l?.url || ''))?.url || '',
    github: candidate.github || contact.github || links.find?.((l) => /github/i.test(l?.label || l?.url || ''))?.url || '',
    links,
  }
  const summary = (summaryRewrite && norm(summaryRewrite) !== norm(base.summary?.text || base.summary))
    ? summaryRewrite : (base.summary?.text || base.summary || '')
  const sendReady = total > 0 && applied === total
  return {
    candidate: header, header, summary, experience, experiences: experience, projects,
    skills: cleanSkills, categorizedSkills: cleanSkills,
    education: cleanEdu, certifications,
    sendReadyVerdict: {
      sendReady,
      label: sendReady ? 'Send-ready — all rewrites applied' : 'Not send-ready — check rewrites',
      rewritesApplied: applied, rewritesTotal: total,
      rewritesPct: total ? Math.round((applied / total) * 100) : 0,
      suggestedMetrics: metrics,
      sections: { summary: Boolean(summary), experience: experience.length > 0, projects: projects.length > 0, skills: Object.keys(cleanSkills).length > 0, education: cleanEdu.length > 0, certifications: certifications.length > 0 },
    },
  }
}
