/**
 * LinkedIn Guards — honesty layer (pure, deterministic, 0 LLM).
 * Rules: proven-only skills, verified-only YOE, invented claim = flag+remove
 * (never silently pass), missing LinkedIn = not assessed (never 0/default),
 * JD keywords = seekho ya mat likho.
 */
export const HEADLINE_MAX_CHARS = 220
export const HEADLINE_FRONTLOAD_CHARS = 120
export const ABOUT_TARGET_MIN = 1400
export const ABOUT_TARGET_MAX = 1800
export const ABOUT_HARD_CAP = 2600
export const SKILLS_BANK_MAX = 25
export const SKILLS_GOOD_MIN = 20
export const LINKEDIN_OPENROUTER_MODELS = [
  'openai/gpt-oss-120b',
  'google/gemini-3.5-flash',
  'deepseek/deepseek-v3.2',
  'google/gemini-3.5-flash-lite',
]
export const LINKEDIN_LLM_ROUTING = {
  preferredProvider: 'openrouter',
  providerScope: 'openrouter_only',
  allowFallback: true,
  fallbackModels: LINKEDIN_OPENROUTER_MODELS.slice(1),
}
const arr = (v) => (Array.isArray(v) ? v : [])
const str = (v) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim())
export const normKey = (s) => str(s).toLowerCase().replace(/[^a-z0-9+#.]/g, '')
const nameOf = (s) => str(typeof s === 'string' ? s : s?.name || s?.skill || s?.title || s?.keyword)
export function dedupeNames(list, cap = 100) {
  const seen = new Set(); const out = []
  for (const item of arr(list)) { const n = nameOf(item); const k = normKey(n); if (n && k && !seen.has(k)) { seen.add(k); out.push(n); if (out.length >= cap) break } }
  return out
}

/** Compaction: retain every audited section; caps must not make score unreachable. */
export function compactLinkedinData(raw) {
  if (!raw || typeof raw !== 'object') return null
  const experiences = arr(raw.experiences).length ? raw.experiences : arr(raw.positions).length ? raw.positions : arr(raw.experience)
  const skillsRaw = arr(raw.skills).length ? raw.skills : arr(raw.skillsList)
  const featuredRaw = Array.isArray(raw.featured?.slides) ? raw.featured.slides : arr(raw.featured)
  const recRaw = raw.recommendationsCount ?? raw.recommendationCount ?? raw.receivedRecommendations ??
    (Array.isArray(raw.recommendations) ? raw.recommendations.length : raw.recommendations)
  const bannerUrl = str(raw.bannerUrl || raw.coverUrl || raw.backgroundUrl || raw.coverPicture || raw.backgroundPicture || raw.banner)
  const pictureUrl = str(raw.pictureUrl || raw.profilePic || raw.profilePicHighQuality || raw.profilePicture || raw.avatar || raw.photoUrl)
  const loc = raw.location?.parsed?.text || raw.location?.linkedinText || raw.location?.text || raw.location?.name || raw.location
  return {
    fullName: str(raw.fullName || raw.name || [raw.firstName, raw.lastName].filter(Boolean).join(' ')),
    headline: str(raw.headline || raw.title),
    pictureUrl, hasPicture: typeof raw.hasPicture === 'boolean' ? raw.hasPicture : Boolean(pictureUrl),
    bannerUrl, hasBanner: typeof raw.hasBanner === 'boolean' ? raw.hasBanner : Boolean(bannerUrl),
    about: str(raw.about || raw.summary || raw.bio).slice(0, ABOUT_HARD_CAP),
    connectionsCount: raw.connectionsCount ?? raw.connections ?? raw.connectionCount ?? null,
    recommendationsCount: recRaw ?? null,
    recommendations: arr(raw.recommendations).slice(0, 10),
    experiences: experiences.slice(0, 15), experienceCount: experiences.length,
    education: (arr(raw.education).length ? raw.education : arr(raw.educations).length ? raw.educations : arr(raw.schools)).slice(0, 10),
    featured: featuredRaw.slice(0, 10), featuredCount: featuredRaw.length,
    projects: (arr(raw.projects).length ? raw.projects : arr(raw.featuredProjects)).slice(0, 15),
    certifications: (arr(raw.certifications).length ? raw.certifications : arr(raw.licensesAndCertifications).length ? raw.licensesAndCertifications : arr(raw.licenses)).slice(0, 15),
    skills: skillsRaw.slice(0, 50), skillsCount: skillsRaw.length,
    topSkills: arr(raw.topSkills).slice(0, 10),
    url: str(raw.url || raw.profileUrl || raw.linkedinUrl),
    location: str(loc), industry: str(raw.industry || raw.industryName),
    currentTitle: str(raw.currentTitle || raw.jobTitle || experiences[0]?.title || experiences[0]?.position || experiences[0]?.role),
    currentCompany: str(raw.currentCompany || raw.companyName || experiences[0]?.company || experiences[0]?.companyName),
    contactEmail: str(raw.contactEmail || raw.email || raw.contactInfo?.email),
    openToWork: raw.openToWork ?? raw.isOpenToWork ?? null,
    sectionTotals: raw.sectionTotals || null,
  }
}

export function provenSkills(profile = {}, resumeContext = {}) {
  const c = resumeContext?.canonicalResume || resumeContext?.resumeJson || {}
  return dedupeNames([
    ...arr(c.skills), ...arr(c.top_skills), ...arr(c.technical_skills),
    ...arr(resumeContext?.verifiedSkills), ...arr(resumeContext?.candidateSnapshot?.coreSkills),
    ...arr(profile?.skills), ...arr(profile?.topSkills),
  ], SKILLS_BANK_MAX)
}
export function marketKeywords(resumeContext = {}) {
  const ka = resumeContext?.keywordAlignment || resumeContext?.resumeAgent?.keywordAlignment || {}
  return dedupeNames([
    ...arr(resumeContext?.marketTopMissingSkills), ...arr(resumeContext?.jdKeywords),
    ...arr(resumeContext?.marketKeywords), ...arr(ka.missingFromResume),
    ...arr(ka.missingMarketSkillsRanked), ...arr(ka.missingCoreSkills),
  ], 30)
}
export function buildKeywordMap(profile = {}, resumeContext = {}) {
  const proven = provenSkills(profile, resumeContext)
  const provenKeys = new Set(proven.map(normKey))
  const market = marketKeywords(resumeContext)
  const missing = market.filter((k) => !provenKeys.has(normKey(k)))
  const provenMarket = market.filter((k) => provenKeys.has(normKey(k)))
  return {
    marketKeywords: market, proven, provenMarketKeywords: provenMarket,
    missingMarketKeywords: missing,
    learnDoNotWrite: missing.map((keyword) => ({ keyword, action: 'learn_first', guidance: 'JD mein demand hai, proof nahi — pehle seekho/project banao, tabhi profile par likho.' })),
    note: market.length ? 'Market keywords JD data se; missing = seekho ya mat likho.' : 'JD keyword data available nahi — koi market claim nahi banaya gaya.',
  }
}

/** Verified YOE only. No explicit value + no parseable dates => null (omit claim). */
export function verifiedYoe(profile = {}, resumeContext = {}) {
  const c = resumeContext?.canonicalResume || {}
  const explicit = [c.totalExperienceYears, resumeContext?.totalExperienceYears, c.years_of_experience, resumeContext?.years_of_experience, resumeContext?.yearsOfExperience, profile?.years_of_experience]
  for (const v of explicit) {
    if (typeof v === 'number' && v > 0 && v < 60) return { years: Math.floor(v), text: `${Math.floor(v)}+ years`, source: 'explicit' }
    const m = str(v).match(/^(\d{1,2})(?:\.\d+)?\s*\+?\s*(?:years|yrs)?$/i)
    if (m && +m[1] > 0) return { years: +m[1], text: `${+m[1]}+ years`, source: 'explicit' }
  }
  const exps = arr(c.experience).length ? c.experience : arr(c.experiences).length ? c.experiences : arr(profile?.experiences)
  let months = 0; let dated = 0
  for (const e of exps) {
    const text = `${e?.dates || e?.duration || e?.dateRange || ''} ${e?.startDate || ''} ${e?.endDate || ''}`
    const years = [...text.matchAll(/\b(19|20)\d{2}\b/g)].map((x) => +x[0])
    if (years.length >= 2) { months += Math.max(0, (Math.max(...years) - Math.min(...years)) * 12); dated++ }
    else if (years.length === 1 && /present|current/i.test(text)) { months += Math.max(0, (new Date().getFullYear() - years[0]) * 12); dated++ }
  }
  if (dated && months >= 6) { const y = Math.floor(months / 12); if (y > 0) return { years: y, text: `${y}+ years`, source: 'dates' } }
  return null
}

// Known-skill lexicon for invented-skill detection in generated copy.
export const KNOWN_SKILLS = ['Python','Java','JavaScript','TypeScript','React','Angular','Vue','Node.js','Next.js','Go','Rust','C++','C#','PHP','Ruby','Swift','Kotlin','SQL','PostgreSQL','MySQL','MongoDB','Redis','Kafka','Spark','Apache Spark','Airflow','dbt','BigQuery','Snowflake','Databricks','Tableau','Power BI','Excel','AWS','Azure','GCP','Docker','Kubernetes','Terraform','Jenkins','Git','GraphQL','REST APIs','CI/CD','Machine Learning','Deep Learning','TensorFlow','PyTorch','scikit-learn','LangChain','RAG','LLM','NLP','Computer Vision','Epic Systems','Cerner','SAP','Salesforce','HubSpot','Figma','Jira','Agile','Scrum','HIPAA','GAAP','SOX','Financial Modeling','A/B Testing','ETL','Data Modeling','Microservices','System Design','Distributed Systems','Spring Boot','Django','Flask','FastAPI','Express','HTML','CSS','Selenium','Cypress','Playwright','Linux','Bash','Hadoop','Elasticsearch','Firebase','Supabase','Prisma','Tailwind']
function sourceCorpus(profile, resumeContext) {
  try { return JSON.stringify({ p: profile, r: resumeContext?.canonicalResume || {}, s: resumeContext?.verifiedSkills || [] }).toLowerCase() } catch { return '' }
}
/** Validate generated copy. Invented skill/YOE/metric => removed + flagged. */
export function validateGeneratedCopy({ headlines = [], aboutText = '', skills = [], top3 = [] } = {}, profile = {}, resumeContext = {}) {
  const flags = []
  const proven = provenSkills(profile, resumeContext)
  const provenKeys = new Set(proven.map(normKey))
  const corpus = sourceCorpus(profile, resumeContext)
  const inventedIn = (text) => KNOWN_SKILLS.filter((s) => {
    const re = new RegExp(`(^|[^a-z0-9])${s.replace(/[.*+?^${'{}'}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i')
    return re.test(text) && !provenKeys.has(normKey(s)) && !corpus.includes(s.toLowerCase())
  })
  const cleanSkills = (list, field) => dedupeNames(list, SKILLS_BANK_MAX).filter((s) => {
    if (provenKeys.has(normKey(s)) || corpus.includes(s.toLowerCase())) return true
    flags.push({ type: 'invented_skill_removed', field, value: s }); return false
  })
  const yoe = verifiedYoe(profile, resumeContext)
  const cleanText = (text, field) => {
    let out = str(text)
    for (const s of inventedIn(out)) {
      flags.push({ type: 'invented_skill_removed', field, value: s })
      out = out.split('|').map((seg) => seg.trim()).filter((seg) => !new RegExp(s.replace(/[.*+?^${'{}'}()|[\]\\]/g, '\\$&'), 'i').test(seg) || seg.length > 60).join(' | ')
      out = out.replace(new RegExp(`\\b${s.replace(/[.*+?^${'{}'}()|[\]\\]/g, '\\$&')}\\b,?\\s*`, 'gi'), '')
    }
    out = out.replace(/\b(?:over\s+|more than\s+)?(\d{1,2})\+?\s*(?:years|yrs)(?:\s+of\s+experience)?\b/gi, (m, n) => {
      if (yoe && +n === yoe.years) return m
      flags.push({ type: 'unverified_yoe_removed', field, value: m }); return ''
    })
    out = out.replace(/\b\d+(?:\.\d+)?\s*(?:%|x\b|percent)/gi, (m) => {
      if (corpus.includes(m.replace(/\s/g, '').toLowerCase()) || corpus.includes(m.toLowerCase())) return m
      flags.push({ type: 'unverified_metric_flagged', field, value: m }); return '[verify metric]'
    })
    return out.replace(/\s{2,}/g, ' ').replace(/\s*\|\s*\|/g, ' | ').replace(/^\s*\|\s*|\s*\|\s*$/g, '').trim()
  }
  const cleanHeadlines = arr(headlines).map((h) => {
    const text = typeof h === 'string' ? h : h?.headline || h?.text || ''
    let cleaned = cleanText(text, 'headline').slice(0, HEADLINE_MAX_CHARS)
    return typeof h === 'string' ? cleaned : { ...h, headline: cleaned }
  }).filter((h) => str(typeof h === 'string' ? h : h.headline))
  let cleanAbout = cleanText(aboutText, 'about')
  if (cleanAbout.length > ABOUT_HARD_CAP) { flags.push({ type: 'about_over_hard_cap_truncated', field: 'about', value: cleanAbout.length }); cleanAbout = cleanAbout.slice(0, ABOUT_HARD_CAP).replace(/\s+\S*$/, '') }
  return { headlines: cleanHeadlines.slice(0, 2), aboutText: cleanAbout, skills: cleanSkills(skills, 'skills'), top3: cleanSkills(top3, 'top3PinnedSkills').slice(0, 3), flags, provenSkills: proven, verifiedYoe: yoe }
}

export function recruiterFilterChecklist(profile = {}, resumeContext = {}) {
  const answers = resumeContext?.answers || {}
  const targetLocation = str(answers.targetLocation || answers.location || resumeContext?.targetLocation || profile?.location)
  const item = (key, label, current, status, guidance) => ({ key, label, current: current || null, status, guidance })
  return [
    item('location', 'Location (target city/remote)', profile?.location, profile?.location ? (targetLocation && normKey(profile.location) !== normKey(targetLocation) ? 'check' : 'ok') : 'missing',
      `Recruiter location filter sabse pehle lagta hai. Profile location target se match karo${targetLocation ? `: ${targetLocation}` : ''}; remote chahiye to Open-to-Work locations mein bhi wahi set karo.`),
    item('industry', 'Industry', profile?.industry, profile?.industry ? 'ok' : 'missing', 'Industry field target JD industry se match karo — galat industry = filter se bahar.'),
    item('current_title_company', 'Current title + company', [profile?.currentTitle, profile?.currentCompany].filter(Boolean).join(' @ '),
      profile?.currentTitle && profile?.currentCompany ? 'ok' : 'missing', 'Current title/company resume se exact match rakho; title filter isi par chalta hai. Company page link select karo taaki logo dikhe.'),
    item('open_to_work', 'Open-to-Work settings + privacy', profile?.openToWork == null ? '' : String(profile.openToWork), profile?.openToWork == null ? 'check' : 'ok',
      'Privacy: "Recruiters only" rakho agar current employer se chhupana hai (LinkedIn guarantee nahi deta ki employer ko kabhi nahi dikhega). Public #OpenToWork frame sirf tab jab openly searching ho. Titles sirf real JD titles, locations target wale.'),
    item('contact_email', 'Contact email visible', profile?.contactEmail, profile?.contactEmail ? 'ok' : 'missing',
      'Contact info mein professional email visible rakho (connections/recruiters ke liye) taaki recruiter bina InMail ke reach kar sake. Phone public mat karo.'),
  ]
}
export function pasteGuide() {
  return {
    headline: { where: 'Profile > pencil icon (intro) > Headline field mein paste karo.', doNotChange: 'Pehle 120 chars mein target title + proven skills hi rakho; unverified skill/metric mat jodo.' },
    about: { where: 'Profile > About section > pencil > poora text paste karo.', doNotChange: 'Proof wale numbers/skills mat badlo; 2600 chars se zyada mat karo; jo kaam nahi kiya wo mat likho.' },
    skills: { where: 'Profile > Skills > Add skill, ek-ek karke; top 3 pin karo.', doNotChange: 'Sirf proven skills (20-25). JD missing keywords pehle seekho, phir add karo.' },
    experience: { where: 'Profile > Experience > har role ke Description mein bullets paste karo.', doNotChange: 'Company/title/dates resume se exact rakho; metric sirf wahi jo sach mein hua.' },
    openToWork: { where: 'Profile > Open to > Finding a new job > titles + locations set karo.', doNotChange: 'Privacy "Recruiters only" rakho agar job chhupi rakhni hai; generic Specialist/II/III titles mat dalo.' },
    featured: { where: 'Profile > Featured > Add media/link.', doNotChange: 'Raw resume PDF (phone/address) public pin mat karo; project/case-study link rakho.' },
  }
}
export function alreadyGoodGate(profile = {}, resumeContext = {}, targetRole = '') {
  const headline = str(profile?.headline); const about = str(profile?.about)
  const skills = arr(profile?.skills).length || profile?.skillsCount || 0
  const roleOk = !targetRole || headline.toLowerCase().includes(str(targetRole).toLowerCase().split(' ')[0])
  const checks = {
    headline: headline.length >= 60 && headline.length <= HEADLINE_MAX_CHARS && roleOk,
    about: about.length >= 600 && about.length <= ABOUT_HARD_CAP && /\d/.test(about),
    skills: skills >= SKILLS_GOOD_MIN,
    experience: arr(profile?.experiences).some((e) => str(e?.description).length > 60),
  }
  const good = Object.values(checks).filter(Boolean).length >= 3
  return { alreadyGood: good, checks, mode: good ? 'delta_fixes_only' : 'full_optimization',
    deltaFixes: good ? Object.entries(checks).filter(([, v]) => !v).map(([k]) => `Sirf ${k} fix karo — baaki profile achhi hai, rewrite mat karo.`) : [] }
}
/** Missing pillar => renormalize over assessed pillars; never 0/free points. */
export function renormalizeOverall(pillars) {
  const assessed = pillars.filter((p) => typeof p.score === 'number' && p.max > 0)
  if (!assessed.length) return { overall: null, status: 'not_assessed', assessedMax: 0 }
  const earned = assessed.reduce((a, p) => a + p.score, 0)
  const max = assessed.reduce((a, p) => a + p.max, 0)
  return { overall: Math.round((earned / max) * 100), status: assessed.length === pillars.length ? 'assessed' : 'partial_not_assessed_pillars_excluded', assessedMax: max, earned }
}
export function jdTitles(resumeContext = {}, targetRole = '') {
  const raw = dedupeNames([...arr(resumeContext?.jdTitles), ...arr(resumeContext?.marketTitles), ...arr(resumeContext?.realJdTitles), ...arr(resumeContext?.keywordAlignment?.jdTitles)], 10)
  const generic = /\b(specialist|ii|iii|iv)\s*$/i
  const real = raw.filter((t) => !generic.test(t))
  const held = dedupeNames(arr(resumeContext?.canonicalResume?.experience || resumeContext?.canonicalResume?.experiences).map((e) => e?.role || e?.title), 5).filter((t) => !generic.test(t))
  return dedupeNames([targetRole, ...real, ...held].filter(Boolean), 5)
}
