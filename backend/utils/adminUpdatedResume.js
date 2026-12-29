// Admin Updated Resume Preview builder (27 Dec): canonical original par
// full rewrites apply karo. Pehle preview canonicalResume hi tha —
// 0/28 rewrites applied, metrics gayab, sections adhoore.
// Round58: array text/metric/company/summary String() se asal preview
// fake + '[object Object]' metric — string-only har lane mein.
import { classifyMetric, suggestedMetricPolicyViolations, metricBasisDisclosure } from '../agents/resume/bulletEngine/metricLadder.js'
import { resolveShippedRewriteText } from './emptyRewriteGuard.js'

const str58 = (v) => (typeof v === 'string' ? v : '')
const norm = (t) => str58(t).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const textOf = (b) => (typeof b === 'string' ? b : str58(b?.original) || str58(b?.originalText) || str58(b?.text))
// Verify6: readyToUseRewrite/improved missing + proposed-first
// without declared check could preview the stale alias.
const rewriteOf = (r) => resolveShippedRewriteText(r)


// --- Remaining preview fixes (27 Dec night) ---
const FABRICATED = [
  /[,;]?\s*identified the step where most users dropped off[^.]*/gi,
  /[,;]?\s*concentrated among returning users[^.]*/gi,
  /\s*\|\s*personal finance[^.]*/gi,
]
export function cleanRewriteText(text='', original=''){
  let t=str58(text).trim()
  for(const re of FABRICATED){ if(!re.test(str58(original))) t=t.replace(re,''); re.lastIndex=0 }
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
  let t=str58(text).trim()
  const missing=[]
  for(const m of (Array.isArray(metrics)?metrics:[])){
    const metric=(typeof m==='string'?m:str58(m?.text)).trim(); if(!metric) continue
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
const eduText=(e)=>typeof e==='string'?e:[e?.degree,e?.program,e?.title,e?.name,e?.field,e?.major,e?.institution,e?.school,e?.university,e?.college,e?.text,e?.description].filter((v)=>typeof v==='string'&&v).join(' ')
function normalizeEducation(...sources){
  const out=[],seen=new Set()
  for(const src of sources) for(const e of [].concat(src||[])){
    if(!e) continue
    const raw=eduText(e).trim(); const n=norm(raw)
    if(!n||n==='degree'||n==='degree degree') continue
    const degree=typeof e==='string'?e:([e.degree,e.program,e.title,e.name,e.text].find((v)=>typeof v==='string'&&v)||'')
    const institution=typeof e==='object'?([e.institution,e.school,e.university,e.college].find((v)=>typeof v==='string'&&v)||''):''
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
    const name=typeof c==='string'?c:([c.name,c.title,c.certification,c.text].find((v)=>typeof v==='string'&&v)||'')
    if(!name||seen.has(norm(name))) continue; seen.add(norm(name))
    out.push(typeof c==='string'?c:{...c,name})
  }
  return out
}

export function buildAdminUpdatedResume({ canonical = {}, original = {}, rewrites = [], summaryRewrite = '', categorizedSkills = null, candidate = {} } = {}) {
  if (!canonical || typeof canonical !== 'object' || Array.isArray(canonical)) canonical = {}
  if (!original || typeof original !== 'object' || Array.isArray(original)) original = {}
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) candidate = {}
  if (!Array.isArray(rewrites)) rewrites = []
  const base = canonical && Object.keys(canonical).length ? canonical : original
  const byId = new Map(), byText = new Map()
  for (const r of rewrites || []) {
    if (r?.bulletId) byId.set(String(r.bulletId), r)
    const t = norm(r?.original || r?.originalText || r?.text)
    if (t) byText.set(t, r)
  }
  let total = 0, applied = 0, metrics = 0
  const blockedInvented = [] // Round81
  const applyGroup = (group) => (Array.isArray(group) ? group : []).map((g) => ({
    ...(g && typeof g === 'object' && !Array.isArray(g) ? g : {}),
    company: str58(g?.company) || str58(g?.employer) || str58(g?.name),
    bullets: (Array.isArray(g?.bullets) ? g.bullets : Array.isArray(g?.bulletPoints) ? g.bulletPoints : []).map((b) => {
      total += 1
      const id = typeof b === 'object' && b ? String([b.id, b.bulletId].find((v) => typeof v === 'string' || typeof v === 'number') || '') : ''
      const r = (id && byId.get(id)) || byText.get(norm(textOf(b)))
      const isCanonicalShipped = Boolean(r && r.schemaVersion === 'shipped-v1') || Boolean(canonical?.schemaVersion === 'shipped-v1')
      const addedMetricsRaw = Array.isArray(r?.addedMetrics) ? r.addedMetrics.filter(Boolean) : []
      const rwClean = r ? cleanRewriteText(rewriteOf(r), textOf(b)) : ''
      // Decision #3: when rendering canonical shippedResume bullets, keep
      // the exact shipped text directly with ZERO preview re-write/re-weave.
      if (isCanonicalShipped && rwClean) {
        if (norm(rwClean) !== norm(textOf(b))) applied += 1
        metrics += addedMetricsRaw.length
        return {
          bulletId: id || (typeof r?.bulletId === 'string' || typeof r?.bulletId === 'number' ? r.bulletId : null),
          original: textOf(b),
          rewritten: rwClean,
          text: rwClean,
          addedMetrics: addedMetricsRaw,
          addedKeywords: Array.isArray(r?.addedKeywords) ? r.addedKeywords.filter((v) => typeof v === 'string' && v) : [],
          isNewAdded: Boolean(r?.isNewAdded),
          inventedMetricBlocked: false,
          metricStatus: addedMetricsRaw.length ? 'suggested_unverified' : (r?.metricStatus || null),
        }
      }
      // Round81 invented-metric guard: preview/admin resume mein sirf
      // wahi naya number jaaye jo declared suggested + prep-disclosed
      // hai (classifyMetric flagged). Undeclared/policy-blocked naya
      // number = invented — woh bullet preview mein original par
      // wapas, metric weave bhi nahi. Quality team bullet text dekhti
      // hai; yeh guard sirf preview assembly par hai.
      const verdict = rwClean ? classifyMetric({
        bulletId: r?.bulletId || id || null,
        original: textOf(b),
        rewritten: rwClean,
        addedMetrics: addedMetricsRaw,
        metricStatus: r?.metricStatus,
        needsMetricConfirmation: r?.needsMetricConfirmation,
        metricBasis: r?.metricBasis,
        isNewAdded: Boolean(r?.isNewAdded),
      }) : null
      const inventedBlocked = Boolean(verdict?.unflagged)
      if (inventedBlocked) blockedInvented.push({
        bulletId: r?.bulletId || id || null,
        metrics: verdict.undeclaredNewTokens?.length ? verdict.undeclaredNewTokens : verdict.newTokens,
        reason: verdict.policyBlockedMetrics?.[0]?.reason || 'undeclared_metric',
      })
      // Weave lane: declared metric text mein na ho tab bhi size
      // policy pass kare tabhi weave ho — 95% declared number weave
      // se preview mein nahi ghusega. Basis-less declared metric
      // kept hai, basis reconstructed + flagged (Lane A audit).
      const policyBad = new Set(suggestedMetricPolicyViolations({
        declaredMetrics: addedMetricsRaw, rewrittenText: rwClean, bullet: r || {},
      }).map((v) => String(v.metric)))
      const weaveable = addedMetricsRaw.filter((m) => !policyBad.has(String(m)))
      const rw = inventedBlocked ? '' : (rwClean ? weaveMetrics(rwClean, weaveable) : '')
      if (rw && norm(rw) !== norm(textOf(b))) applied += 1
      const addedMetrics = inventedBlocked ? [] : weaveable
      metrics += addedMetrics.length
      return {
        bulletId: id || (typeof r?.bulletId === 'string' || typeof r?.bulletId === 'number' ? r.bulletId : null),
        original: textOf(b),
        rewritten: rw || textOf(b),
        text: rw || textOf(b),
        addedMetrics,
        ...(addedMetrics.length ? (() => { const d = metricBasisDisclosure(r || {}, addedMetrics)
          return { metricBasis: d.metricBasis, basisMissing: d.basisMissing, basisReconstructed: d.basisReconstructed } })() : {}),
        addedKeywords: Array.isArray(r?.addedKeywords) ? r.addedKeywords.filter((v) => typeof v === 'string' && v) : [],
        isNewAdded: Boolean(r?.isNewAdded),
        inventedMetricBlocked: inventedBlocked, // Round81 preview guard
        metricStatus: inventedBlocked ? 'blocked_invented' : (addedMetrics.length ? 'suggested_unverified' : (r?.metricStatus || null)),
      }
    }),
  }))
  const experience = applyGroup(base.experiences || base.experience || [])
  const projects = applyGroup(base.projects || [])
  // Skills categorized + dedup (flat 106 pills band)
  let skills = categorizedSkills || base.categorizedSkills || null
  if (!skills || Array.isArray(skills)) {
    const flat = Array.isArray(skills) ? skills : (Array.isArray(base.skills) ? base.skills : Array.isArray(base.flatSkills) ? base.flatSkills : [])
    skills = { Skills: flat }
  }
  const seenSkill = new Set(); const cleanSkills = {}
  for (const [cat, list] of Object.entries(skills || {})) {
    const out = []
    for (const s of [].concat(list || [])) {
      const name = typeof s === 'string' ? s : str58(s?.name)
      if (!name || seenSkill.has(norm(name))) continue
      seenSkill.add(norm(name)); const forced=SKILL_CATEGORY[norm(name)]; if(forced&&forced!==cat){(cleanSkills[forced]=cleanSkills[forced]||[]).push(name)}else out.push(name)
    }
    if (out.length) cleanSkills[cat] = [...(cleanSkills[cat]||[]), ...out]
  }
  const cleanEdu = normalizeEducation(base.education, original.education, base.educations, original.educations)
  const certifications = normalizeCertifications(base.certifications, original.certifications, base.certificates, original.certificates)
  const links = Array.isArray(base.links) ? base.links : Array.isArray(original.links) ? original.links : []
  const contact = (base.contact && typeof base.contact === 'object' && !Array.isArray(base.contact)) ? base.contact : (base.candidate?.contact && typeof base.candidate.contact === 'object' ? base.candidate.contact : {})
  const pick58 = (...vs) => vs.find((v) => typeof v === 'string' && v) || ''
  const phoneSkipped = candidate.phoneSkipped === true || base.phoneSkipped === true || contact.phoneSkipped === true || base.candidate?.phoneSkipped === true
  const header = {
    name: pick58(candidate.name, base.name, base.candidate?.name),
    targetRole: pick58(candidate.targetRole, base.targetRole, base.target_role),
    email: pick58(candidate.email, contact.email),
    phone: phoneSkipped ? '' : pick58(candidate.phone, contact.phone),
    phoneSkipped,
    location: pick58(candidate.location, contact.location, base.location),
    linkedin: pick58(candidate.linkedin, contact.linkedin, links.find((l) => /linkedin/i.test(str58(l?.label) || str58(l?.url)))?.url),
    github: pick58(candidate.github, contact.github, links.find((l) => /github/i.test(str58(l?.label) || str58(l?.url)))?.url),
    links,
  }
  const baseSummary = typeof base.summary === 'string' ? base.summary : str58(base.summary?.text)
  const summary = (typeof summaryRewrite === 'string' && summaryRewrite && norm(summaryRewrite) !== norm(baseSummary))
    ? summaryRewrite : baseSummary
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
      inventedMetricsBlocked: blockedInvented, // Round81: preview se roke gaye invented numbers
      sections: { summary: Boolean(summary), experience: experience.length > 0, projects: projects.length > 0, skills: Object.keys(cleanSkills).length > 0, education: cleanEdu.length > 0, certifications: certifications.length > 0 },
    },
  }
}
