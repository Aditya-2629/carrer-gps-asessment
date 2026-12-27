// Admin Updated Resume Preview builder (27 Dec): canonical original par
// full rewrites apply karo. Pehle preview canonicalResume hi tha —
// 0/28 rewrites applied, metrics gayab, sections adhoore.
const norm = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const textOf = (b) => (typeof b === 'string' ? b : b?.text || b?.original || b?.originalText || '')
const rewriteOf = (r) => r?.proposedRewrite || r?.rewrittenText || r?.rewritten || r?.rewrite || r?.suggestedRewrite || r?.correctedText || ''


// --- Remaining preview fixes (27 Dec night) ---
const FABRICATED = [
  /[,;]?\s*identified the step where most users dropped off[^.]*/gi,
  /[,;]?\s*concentrated among returning users[^.]*/gi,
  /\s*\|\s*personal finance[^.]*/gi,
]
export function cleanRewriteText(text='', original=''){
  let t=String(text||'').trim()
  for(const re of FABRICATED){ if(!re.test(String(original||''))) t=t.replace(re,''); re.lastIndex=0 }
  const fixes=[
    [/^Cuts\b/,'Cut'],[/\band boost\b/g,'and boosted'],[/\band test\b/g,'and tested'],
    [/\band develop\b/g,'and developed'],[/\band build\b/g,'and built'],[/\band design\b/g,'and designed'],
    [/\bDeveloped and test\b/g,'Developed and tested'],[/\bBuilt and test\b/g,'Built and tested'],
    [/\s+([,.;])/g,'$1'],[/\s{2,}/g,' '],
  ]
  for(const [re,r] of fixes) t=t.replace(re,r)
  if(t && !/[.!?]$/.test(t)) t+='.'
  return t
}
// Chief-critic fix 28 Dec: same senseless-fallback class as the
// writing lane — default was "reaching <anything>" per metric
// ("reaching 3x faster queries, reaching 2 senior analysts"). Verb
// attachment only on clear fit; otherwise one neutral "with ..." clause.
function metricPhrase(metric){
  const lower=metric.toLowerCase()
  if(/^(serving|reaching|covering|handling|supporting|indexing|processing|across|for)\b/i.test(metric)) return metric
  const count=/^[\d][\d,.]*[KMB]?\+?\s/i.test(metric)
  if(count&&/\b(chunks?|documents?|records?|rows?)\b/.test(lower)) return `covering ${metric}`
  if(count&&/\b(checks?|tests?|validations?)\b/.test(lower)) return `backed by ${metric}`
  if(count&&/\b(views?|dashboards?|reports?)\b/.test(lower)) return `surfacing ${metric}`
  if(count&&/\b(users?|stakeholders?|clients?|teams?)\b/.test(lower)) return `reaching ${metric}`
  if(/%/.test(metric)&&/\b(reduction|improvement|increase|decrease|accuracy|boost|lift)\b/.test(lower)) return `achieving ${/^[aeiou]/i.test(metric)?'an':'a'} ${metric}`
  if(/\$\d/.test(metric)&&/\b(savings?|revenue|cost|sales)\b/.test(lower)) return `delivering ${metric}`
  return `with ${metric}`
}
export function weaveMetrics(text='', metrics=[]){
  let t=String(text||'').trim()
  const missing=[]
  for(const m of metrics||[]){
    const metric=String(m?.text||m||'').trim(); if(!metric) continue
    if(t.toLowerCase().includes(metric.toLowerCase())) continue
    missing.push(metric)
  }
  if(!missing.length||!t) return t
  const clause=missing.length===1
    ? metricPhrase(missing[0])
    : `with ${missing.length===2?missing.join(' and '):missing.slice(0,-1).join(', ')+', and '+missing[missing.length-1]}`
  return t.replace(/\.?\s*$/, '')+', '+clause+'.'
}
const SKILL_CATEGORY={
  enzyme:'Testing & Quality',jest:'Testing & Quality','react testing library':'Testing & Quality',junit:'Testing & Quality',pytest:'Testing & Quality',jasmine:'Testing & Quality',karma:'Testing & Quality',protractor:'Testing & Quality',supertest:'Testing & Quality',
  jwt:'Security & Accessibility',oauth:'Security & Accessibility','oauth 2 0':'Security & Accessibility',rbac:'Security & Accessibility',wcag:'Security & Accessibility','wcag 2 1 aa':'Security & Accessibility','section 508':'Security & Accessibility',aria:'Security & Accessibility',jaws:'Security & Accessibility',nvda:'Security & Accessibility',voiceover:'Security & Accessibility',lighthouse:'Security & Accessibility','spring security':'Security & Accessibility',
  langgraph:'AI / LLM',langchain:'AI / LLM',rag:'AI / LLM','retrieval augmented generation':'AI / LLM',embeddings:'AI / LLM','prompt engineering':'AI / LLM','chunking strategies':'AI / LLM','microsoft copilot':'AI / LLM',
}
const eduText=(e)=>typeof e==='string'?e:[e?.degree,e?.program,e?.title,e?.name,e?.field,e?.major,e?.institution,e?.school,e?.university,e?.college,e?.text,e?.description].filter(Boolean).join(' ')
function normalizeEducation(...sources){
  const out=[],seen=new Set()
  for(const src of sources) for(const e of [].concat(src||[])){
    if(!e) continue
    const raw=eduText(e).trim(); const n=norm(raw)
    if(!n||n==='degree'||n==='degree degree') continue
    const degree=typeof e==='string'?e:(e.degree||e.program||e.title||e.name||e.text||'')
    const institution=typeof e==='object'?(e.institution||e.school||e.university||e.college||''):''
    if(norm(degree)==='degree'&&!institution) continue
    const key=norm(`${degree} ${institution} ${e?.field||e?.major||''}`)
    if(seen.has(key)) continue; seen.add(key)
    out.push(typeof e==='string'?{degree:e}:{...e,degree:degree||institution,institution,field:e.field||e.major||'',dates:e.dates||e.date||e.year||e.graduationYear||'',location:e.location||''})
  }
  return out
}
function normalizeCertifications(...sources){
  const out=[],seen=new Set()
  for(const src of sources) for(const c of [].concat(src||[])){
    if(!c) continue
    const name=typeof c==='string'?c:(c.name||c.title||c.certification||c.text||'')
    if(!name||seen.has(norm(name))) continue; seen.add(norm(name))
    out.push(typeof c==='string'?c:{...c,name})
  }
  return out
}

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
      const addedMetricsRaw = Array.isArray(r?.addedMetrics) ? r.addedMetrics.filter(Boolean) : []
      const rwClean = r ? cleanRewriteText(rewriteOf(r), textOf(b)) : ''
      const rw = rwClean ? weaveMetrics(rwClean, addedMetricsRaw) : ''
      if (rw && norm(rw) !== norm(textOf(b))) applied += 1
      const addedMetrics = addedMetricsRaw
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
      seenSkill.add(norm(name)); const forced=SKILL_CATEGORY[norm(name)]; if(forced&&forced!==cat){(cleanSkills[forced]=cleanSkills[forced]||[]).push(name)}else out.push(name)
    }
    if (out.length) cleanSkills[cat] = [...(cleanSkills[cat]||[]), ...out]
  }
  const cleanEdu = normalizeEducation(base.education, original.education, base.educations, original.educations)
  const certifications = normalizeCertifications(base.certifications, original.certifications, base.certificates, original.certificates)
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
