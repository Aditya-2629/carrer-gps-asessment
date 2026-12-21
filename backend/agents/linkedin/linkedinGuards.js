/**
 * LinkedIn Guards — honesty layer (pure, deterministic, 0 LLM).
 * Rules: proven-only skills, verified-only YOE, invented claim = flag+remove
 * (never silently pass), missing LinkedIn = not assessed (never 0/default),
 * JD keywords = seekho ya mat likho.
 * Round-2: inferred markers har shape mein reject, SAARE LLM fields validate,
 * non-lexicon capitalized tool names bhi pakdo, word-boundary matching
 * (Java != JavaScript, Go != going), YOE/metric ke sab forms.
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
const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Word-boundary term match: Java JavaScript mein nahi, Go going mein nahi. */
export function termInText(term, text) {
  const t = str(term); if (!t) return false
  return new RegExp(`(?<![A-Za-z0-9+#.])${escRe(t)}(?![A-Za-z0-9+#])`, 'i').test(String(text || ''))
}

/** Inferred/fallback profile markers — koi bhi shape ho, reject. */
export function isInferredProfile(raw) {
  if (!raw || typeof raw !== 'object') return false
  if (raw.inferredFromResume || raw.inferred || raw.isInferred || raw.resumeInferred ||
      raw.generatedFromResume || raw.apifyQuotaFallback || raw.isFallbackScrape ||
      raw.isFallbackProfile || raw.syntheticProfile || raw.isSynthetic) return true
  const src = str(raw.profileSource || raw.source || raw.dataSource || raw.origin || raw.profileOrigin).toLowerCase()
  return /inferred|resume[_ -]?fallback|fallback[_ -]?resume|synthetic|fabricated/.test(src)
}
export function inferredMarkers(raw) {
  if (!raw || typeof raw !== 'object') return {}
  const out = {}
  for (const k of ['inferredFromResume','inferred','isInferred','resumeInferred','generatedFromResume','apifyQuotaFallback','isFallbackScrape','isFallbackProfile','syntheticProfile','isSynthetic','profileSource','source','dataSource','origin','profileOrigin']) {
    if (raw[k] !== undefined) out[k] = raw[k]
  }
  return out
}

/** Compaction: retain every audited section + truncation counts + markers.
 *  Stale banner/recommendations recompute: URL/array hi sach hai. */
export function compactLinkedinData(raw) {
  if (!raw || typeof raw !== 'object') return null
  const experiences = arr(raw.experiences).length ? raw.experiences : arr(raw.positions).length ? raw.positions : arr(raw.experience)
  const skillsRaw = arr(raw.skills).length ? raw.skills : arr(raw.skillsList)
  const featuredRaw = Array.isArray(raw.featured?.slides) ? raw.featured.slides : arr(raw.featured)
  const educationRaw = arr(raw.education).length ? raw.education : arr(raw.educations).length ? raw.educations : arr(raw.schools)
  const projectsRaw = arr(raw.projects).length ? raw.projects : arr(raw.featuredProjects)
  const certsRaw = arr(raw.certifications).length ? raw.certifications : arr(raw.licensesAndCertifications).length ? raw.licensesAndCertifications : arr(raw.licenses)
  const recArr = arr(raw.recommendations)
  const recCountRaw = raw.recommendationsCount ?? raw.recommendationCount ?? raw.receivedRecommendations ??
    (typeof raw.recommendations === 'number' ? raw.recommendations : null)
  // Stale count band: array maujood hai to array hi sach (cap-truncated 10+ wala case chhod ke)
  const recommendationsCount = recArr.length
    ? (typeof recCountRaw === 'number' && recArr.length >= 10 && recCountRaw > recArr.length ? recCountRaw : recArr.length)
    : (typeof recCountRaw === 'number' && Number.isFinite(recCountRaw) ? recCountRaw : null)
  const bannerUrl = str(raw.bannerUrl || raw.coverUrl || raw.backgroundUrl || raw.coverPicture || raw.backgroundPicture || raw.banner)
  const pictureUrl = str(raw.pictureUrl || raw.profilePic || raw.profilePicHighQuality || raw.profilePicture || raw.avatar || raw.photoUrl)
  const loc = raw.location?.parsed?.text || raw.location?.linkedinText || raw.location?.text || raw.location?.name || raw.location
  const sectionTotals = {
    experiences: experiences.length, education: educationRaw.length, projects: projectsRaw.length,
    certifications: certsRaw.length, featured: featuredRaw.length, skills: skillsRaw.length,
    recommendations: recommendationsCount,
  }
  return {
    fullName: str(raw.fullName || raw.name || [raw.firstName, raw.lastName].filter(Boolean).join(' ')),
    headline: str(raw.headline || raw.title),
    pictureUrl, hasPicture: Boolean(pictureUrl),
    bannerUrl, hasBanner: Boolean(bannerUrl), // stale hasBanner:true bina URL ke = false
    about: str(raw.about || raw.summary || raw.bio).slice(0, ABOUT_HARD_CAP),
    connectionsCount: raw.connectionsCount ?? raw.connections ?? raw.connectionCount ?? null,
    recommendationsCount,
    recommendations: recArr.slice(0, 10),
    experiences: experiences.slice(0, 15), experienceCount: experiences.length,
    education: educationRaw.slice(0, 10), educationCount: educationRaw.length,
    featured: featuredRaw.slice(0, 10), featuredCount: featuredRaw.length,
    projects: projectsRaw.slice(0, 15), projectsCount: projectsRaw.length,
    certifications: certsRaw.slice(0, 15), certificationsCount: certsRaw.length,
    skills: skillsRaw.slice(0, 50), skillsCount: skillsRaw.length,
    topSkills: arr(raw.topSkills).slice(0, 10),
    url: str(raw.url || raw.profileUrl || raw.linkedinUrl),
    location: str(loc), industry: str(raw.industry || raw.industryName),
    currentTitle: str(raw.currentTitle || raw.jobTitle || experiences[0]?.title || experiences[0]?.position || experiences[0]?.role),
    currentCompany: str(raw.currentCompany || raw.companyName || experiences[0]?.company || experiences[0]?.companyName),
    contactEmail: str(raw.contactEmail || raw.email || raw.contactInfo?.email),
    openToWork: raw.openToWork ?? raw.isOpenToWork ?? null,
    sectionTotals,
    // Markers preserve — compaction guard ko andha nahi karegi
    ...inferredMarkers(raw),
    inferredFromResume: isInferredProfile(raw),
  }
}

/** Headline-only shell = score nahi. Minimum real profile evidence chahiye. */
export function profileEvidence(profile = {}) {
  const p = profile || {}
  const cats = {
    about: str(p.about).length >= 50,
    experience: arr(p.experiences).length > 0 || (p.experienceCount || 0) > 0,
    skills: dedupeNames([...arr(p.skills), ...arr(p.topSkills)]).length >= 3 || (p.skillsCount || 0) >= 3,
    education: arr(p.education).length > 0 || (p.educationCount || 0) > 0,
    proofSections: arr(p.projects).length > 0 || arr(p.featured).length > 0 || arr(p.certifications).length > 0 ||
      (p.projectsCount || 0) > 0 || (p.featuredCount || 0) > 0 || (p.certificationsCount || 0) > 0,
    socialProof: (typeof p.connectionsCount === 'number' && p.connectionsCount > 0) ||
      (typeof p.recommendationsCount === 'number' && p.recommendationsCount > 0),
  }
  const count = Object.values(cats).filter(Boolean).length
  return { categories: cats, count, sufficient: count >= 2 }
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

const MONTHS = { jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11 }
function parseInterval(e) {
  const text = `${e?.dates || e?.duration || e?.dateRange || ''} ${e?.startDate || ''} ${e?.endDate || ''}`.trim()
  if (!text) return null
  const now = new Date(); const nowIdx = now.getFullYear() * 12 + now.getMonth()
  const points = []
  for (const m of text.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+((?:19|20)\d{2})\b/gi)) {
    points.push(+m[2] * 12 + MONTHS[m[1].slice(0,3).toLowerCase()])
  }
  if (!points.length) for (const m of text.matchAll(/\b((?:19|20)\d{2})[-/](0?[1-9]|1[0-2])\b/g)) points.push(+m[1] * 12 + (+m[2] - 1))
  if (!points.length) for (const m of text.matchAll(/\b(0?[1-9]|1[0-2])[-/]((?:19|20)\d{2})\b/g)) points.push(+m[2] * 12 + (+m[1] - 1))
  if (!points.length) for (const m of text.matchAll(/\b((?:19|20)\d{2})\b/g)) points.push(+m[1] * 12)
  const present = /present|current|now/i.test(text) || e?.isCurrent
  if (points.length >= 2) return [Math.min(...points), Math.max(...points)]
  if (points.length === 1 && present) return [points[0], nowIdx]
  return null
}
/** Verified YOE only. Overlapping jobs double-count NAHI (intervals merge). */
export function verifiedYoe(profile = {}, resumeContext = {}) {
  const c = resumeContext?.canonicalResume || {}
  const explicit = [c.totalExperienceYears, resumeContext?.totalExperienceYears, c.years_of_experience, resumeContext?.years_of_experience, resumeContext?.yearsOfExperience, profile?.years_of_experience]
  for (const v of explicit) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 60) return { years: Math.floor(v), text: `${Math.floor(v)}+ years`, source: 'explicit' }
    const m = str(v).match(/^(\d{1,2})(?:\.\d+)?\s*\+?\s*(?:years|yrs)?$/i)
    if (m && +m[1] > 0) return { years: +m[1], text: `${+m[1]}+ years`, source: 'explicit' }
  }
  const exps = arr(c.experience).length ? c.experience : arr(c.experiences).length ? c.experiences : arr(profile?.experiences)
  const intervals = exps.map(parseInterval).filter(Boolean).sort((a, b) => a[0] - b[0])
  if (!intervals.length) return null
  let months = 0; let [cs, ce] = intervals[0]
  for (const [s, e] of intervals.slice(1)) {
    if (s <= ce) ce = Math.max(ce, e)
    else { months += ce - cs; cs = s; ce = e }
  }
  months += ce - cs
  if (months >= 6) { const y = Math.floor(months / 12); if (y > 0) return { years: y, text: `${y}+ years`, source: 'dates' } }
  return null
}

// Known-skill lexicon (round-2 expanded: Looker/Fivetran/Airbyte/Alteryx etc.)
export const KNOWN_SKILLS = ['Python','Java','JavaScript','TypeScript','React','Angular','Vue','Node.js','Next.js','Go','Rust','C++','C#','PHP','Ruby','Swift','Kotlin','SQL','PostgreSQL','MySQL','MongoDB','Redis','Kafka','Spark','Apache Spark','Airflow','dbt','BigQuery','Snowflake','Databricks','Tableau','Power BI','Excel','AWS','Azure','GCP','Docker','Kubernetes','Terraform','Jenkins','Git','GraphQL','REST APIs','CI/CD','Machine Learning','Deep Learning','TensorFlow','PyTorch','scikit-learn','LangChain','RAG','LLM','NLP','Computer Vision','Epic Systems','Cerner','SAP','Salesforce','HubSpot','Figma','Jira','Agile','Scrum','HIPAA','GAAP','SOX','Financial Modeling','A/B Testing','ETL','Data Modeling','Microservices','System Design','Distributed Systems','Spring Boot','Django','Flask','FastAPI','Express','HTML','CSS','Selenium','Cypress','Playwright','Linux','Bash','Hadoop','Elasticsearch','Firebase','Supabase','Prisma','Tailwind','Looker','Fivetran','Airbyte','Alteryx','ThoughtSpot','Domo','Qlik','Informatica','Talend','Matillion','Amplitude','Mixpanel','Segment','Zendesk','Intercom','Gong','Outreach','Salesloft','Anaplan','NetSuite','Workday','Greenhouse','Lever','Ashby','ServiceNow','Confluence','Asana','ClickUp','Notion','Airtable','Smartsheet','Miro','Mode','Hex','Sigma','Stitch','Heap','Pendo','Clari','SuccessFactors','SmartRecruiters','iCIMS','Taleo','Marketo','Pardot','Braze','Iterable','Klaviyo','Shopify','WordPress','Webflow','Framer','Retool','Zapier','Make','n8n','Snowplow','RudderStack','Hightouch','Census','Monte Carlo','Great Expectations','Prefect','Dagster','Luigi','Airtable','Monday.com','Power Automate','SharePoint','Dynamics 365','Oracle','Teradata','Redshift','Athena','Glue','EMR','Lambda','S3','EC2','Bigtable','Firestore','DynamoDB','Cassandra','Neo4j','Pinecone','Weaviate','Chroma','OpenAI','Anthropic','Hugging Face','Vertex AI','SageMaker','Bedrock','PowerShell','Ansible','Puppet','Chef','Splunk','Datadog','Grafana','Prometheus','Sentry','LaunchDarkly','Optimizely','VWO','Hotjar','FullStory','Tableau Prep','Alation','Collibra','Atlan','dbt Cloud','Looker Studio','Google Analytics','Adobe Analytics','Mixpanel','Amplitude']
function sourceCorpus(profile, resumeContext) {
  // Market/missing/JD fields corpus mein NAHI — warna missing skill "proven" ban jayegi
  try {
    return JSON.stringify({
      p: profile, r: resumeContext?.canonicalResume || resumeContext?.resumeJson || {},
      s: resumeContext?.verifiedSkills || [], snap: resumeContext?.candidateSnapshot || {},
      exp: resumeContext?.experience || [], proj: resumeContext?.projects || [], sk: resumeContext?.skills || [],
    })
  } catch { return '' }
}
const WORD_NUM = { one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20 }
const COMMON_CAPS = new Set(('I Data Analyst Analytics Engineer Engineering Manager Management Senior Junior Lead Principal Staff Software Developer Development Product Project Program Business Operations Marketing Sales Finance Financial Healthcare Health Clinical Nurse Nursing Registered Patient Care Customer Success Support Specialist Consultant Architect Scientist Science Machine Learning Artificial Intelligence Cloud Platform Systems System Design Strategy Strategic Growth Revenue Quality Assurance Testing Security Network Infrastructure Digital Technology Technical Professional Executive Director Head Chief Officer Founder Co-Founder Owner Partner Associate Vice President General Regional National Global Enterprise Commercial Industrial Manufacturing Supply Chain Logistics Human Resources People Talent Acquisition Recruitment Training Education Research Development Innovation Transformation Delivery Service Services Solutions Solution Consulting Advisory Risk Compliance Legal Audit Tax Accounting Payroll Benefits Compensation Procurement Vendor Client Account Relationship Partnership Alliance Channel Field Inside Outside Territory Area District Zone Division Department Team Group Unit Function Practice Center Centre Institute University College School Hospital Clinic Medical Dental Pharmacy Insurance Banking Capital Markets Investment Wealth Asset Portfolio Credit Risk Underwriting Claims Policy Regulatory Government Public Private Nonprofit Foundation Association Society Board Committee Council Commission Agency Bureau Office Bureau January February March April May June July August September October November December Monday Tuesday Wednesday Thursday Friday Saturday Sunday English Hindi Spanish French German LinkedIn Resume Profile About Featured Experience Skills Education Projects Certifications Open Work Hiring Recruiters Recruiter Search Visibility Keyword Keywords Proof Impact Results Outcome Outcomes Performance Excellence Operational Scalable Measurable Verified Proven Core Key Top Best High Low New Modern Advanced Basic Standard Custom Clean Clear Strong Fast Real True Full Part Time Remote Hybrid Onsite India Indian USA America American York Francisco Angeles Chicago Boston Seattle Austin Denver Atlanta Dallas Houston Phoenix Miami London Toronto Sydney Singapore Dubai Mumbai Delhi Bangalore Bengaluru Hyderabad Chennai Pune Kolkata Ahmedabad Remote First Second Third Next Last Recent Current Previous Former Future Today Tomorrow Weekly Monthly Daily Annual Quarterly Year Years Month Months Week Weeks Day Days Hour Hours Minute Minutes').split(/\s+/))

/**
 * Validate generated copy — SAARE LLM fields.
 * Invented skill/YOE/metric => removed + flagged. Paste copy mein
 * '[verify metric]' jaisa placeholder KABHI nahi — sirf flag.
 */
export function validateGeneratedCopy(input = {}, profile = {}, resumeContext = {}) {
  const { headlines = [], aboutText = '', about = null, skills = [], top3 = [],
    experienceUpgrades = null, featuredSectionRecommendations = null,
    sectionsToAddFromResume = null, visibilityTricks = null, bannerStrategy = null,
    visualPrompts = null, profileRedFlags = null, recommendedSkills = null,
    visualPresenceTips = null } = input || {}
  const flags = []
  const proven = provenSkills(profile, resumeContext)
  const provenKeys = new Set(proven.map(normKey))
  const corpus = sourceCorpus(profile, resumeContext)
  const inCorpus = (term) => termInText(term, corpus)
  const isProven = (s) => provenKeys.has(normKey(s)) || inCorpus(s)
  const yoe = verifiedYoe(profile, resumeContext)

  const inventedLexiconIn = (text) => [...new Set(KNOWN_SKILLS)].filter((s) => termInText(s, text) && !isProven(s))
  // Non-lexicon capitalized tool names: headline segments + about mid-sentence caps
  const inventedCapsIn = (text, field) => {
    if (field !== 'headline' && field !== 'about' && !String(field).startsWith('about.')) return []
    const out = new Set()
    const checkToken = (tok) => {
      const t = tok.replace(/[^A-Za-z0-9+#.]/g, '')
      if (!t || t.length < 3 || COMMON_CAPS.has(t) || isProven(t)) return
      if (/^[A-Z][a-z]+(?:[A-Z][a-z]*)*$/.test(t) || /^[A-Z]{3,}$/.test(t)) out.add(t)
    }
    if (field === 'headline') {
      for (const seg of String(text).split(/[|·•]/)) {
        const toks = seg.trim().split(/[\s,;]+/).filter(Boolean)
        // Pehla segment aksar role title hota hai — uske aam role words COMMON_CAPS mein hain;
        // phir bhi unknown caps tool wahi chhupa sakta hai, isliye sab check karo
        toks.forEach(checkToken)
      }
    } else {
      // Sentence-start caps chhodo (grammar), beech wale caps tool/company hote hain
      const body = String(text).replace(/(^|[.!?\n]\s+)[A-Z][A-Za-z]+/g, '$1')
      for (const m of body.matchAll(/\b([A-Z][a-z]+(?:[A-Z][a-z]*)*|[A-Z]{3,})\b/g)) checkToken(m[1])
    }
    return [...out]
  }
  const cleanSkills = (list, field) => dedupeNames(list, SKILLS_BANK_MAX).filter((s) => {
    if (isProven(s)) return true
    flags.push({ type: 'invented_skill_removed', field, value: s }); return false
  })
  const metricInCorpus = (metric) => {
    const norm = (x) => String(x).toLowerCase().replace(/[\s,]/g, '')
    const c = norm(corpus); const m = norm(metric)
    if (c.includes(m)) return true
    const alt = m.replace(/million/g, 'm').replace(/thousand/g, 'k').replace(/billion/g, 'b')
    if (c.includes(alt)) return true
    const alt2 = m.replace(/(\d)m\b/g, '$1million').replace(/(\d)k\b/g, '$1thousand')
    return c.includes(alt2)
  }
  const cleanText = (text, field) => {
    let out = str(text)
    if (!out) return out
    const invented = [...new Set([...inventedLexiconIn(out), ...inventedCapsIn(out, field)])]
    for (const s of invented) {
      flags.push({ type: 'invented_skill_removed', field, value: s })
      out = out.replace(new RegExp(`(?<![A-Za-z0-9+#.])${escRe(s)}(?![A-Za-z0-9+#])\\s*,?\\s*`, 'gi'), '')
    }
    // YOE sab forms: 8+ years / eight years / a decade / 10-year / 10+ yr
    const yoeOk = (n) => yoe && n === yoe.years
    out = out.replace(/\b(?:over\s+|more than\s+|nearly\s+|almost\s+)?(a|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|\d{1,2})\+?\s*(?:-\s*)?(?:years?|yrs?)(?:\s+of\s+(?:experience|exp))?\b/gi,
      (m, n) => { const v = /^\d+$/.test(n) ? +n : (n.toLowerCase() === 'a' ? 1 : WORD_NUM[n.toLowerCase()])
        if (yoeOk(v)) return m
        flags.push({ type: 'unverified_yoe_removed', field, value: m }); return '' })
    out = out.replace(/\b(?:over\s+|more than\s+|nearly\s+|almost\s+)?(?:a\s+|one\s+|half\s+a\s+)?decade(?:\s+of\s+(?:experience|exp))?\b/gi,
      (m) => { if (yoe && yoe.years >= 10 && !/half/i.test(m)) return m
        flags.push({ type: 'unverified_yoe_removed', field, value: m }); return '' })
    // Metrics sab forms — paste copy se hatao, sirf flag (placeholder nahi)
    const metricPatterns = [
      /\$\s?\d+(?:\.\d+)?\s*(?:[KMB]\b|million|billion|thousand)?/gi,
      /\b\d+(?:\.\d+)?\s*(?:%|percent\b|x\b)/gi,
      /\b\d[\d,]*(?:\.\d+)?\s*(?:[KMB]\+?\s+)?(?:users|customers|clients|patients|students|members|subscribers|downloads|requests|transactions|records|rows|leads|deals|accounts|employees|engineers|people|team members)\b/gi,
      /\bteam of\s+\d+\b/gi,
      /\b(?:led|managed|mentored|supervised)\s+(?:a\s+team\s+of\s+)?\d+\b/gi,
      /\b\d+(?:\.\d+)?\s*(?:hours?|hrs?|days?|weeks?|months?)\s+(?:saved|reduced|cut|shaved)\b/gi,
    ]
    for (const re of metricPatterns) {
      out = out.replace(re, (m) => {
        if (metricInCorpus(m)) return m
        flags.push({ type: 'unverified_metric_removed', field, value: m.trim() }); return ''
      })
    }
    return out.replace(/\s{2,}/g, ' ').replace(/\s+([,.;:!?])/g, '$1')
      .replace(/\s*\|\s*\|/g, ' | ').replace(/^\s*\|\s*|\s*\|\s*$/g, '')
      .replace(/\b(?:with|for|of|a|an|the)\s*([.!?])/gi, '$1').replace(/^[\s,;:\-–—]+/, '').trim()
  }
  const cleanDeep = (value, field) => {
    if (typeof value === 'string') return cleanText(value, field)
    if (Array.isArray(value)) return value.map((v, i) => cleanDeep(v, `${field}[${i}]`))
    if (value && typeof value === 'object') {
      const o = {}
      for (const [k, v] of Object.entries(value)) {
        if (['url','link','id','category','formula','status','type'].includes(k)) { o[k] = v; continue }
        if (k === 'technologies' || k === 'skills' || k === 'keywordsUsed' || k === 'items') {
          // items visibility tricks mein titles/skills mix hote hain — neeche alag handle
          o[k] = Array.isArray(v) ? v.map((x) => typeof x === 'string' ? cleanText(x, `${field}.${k}`) : cleanDeep(x, `${field}.${k}`)).filter((x) => x !== '') : v
          continue
        }
        o[k] = cleanDeep(v, `${field}.${k}`)
      }
      return o
    }
    return value
  }
  // Certifications: sirf proven certs rahenge, invented cert item hi gaya
  const cleanSections = (sections) => {
    if (!sections || typeof sections !== 'object') return sections
    const out = cleanDeep(sections, 'sectionsToAddFromResume')
    if (Array.isArray(out.projects)) out.projects = out.projects.map((p, i) => ({
      ...p, technologies: cleanSkills(sections.projects?.[i]?.technologies || [], 'project.technologies'),
    }))
    if (Array.isArray(sections.certifications)) {
      out.certifications = sections.certifications.filter((c) => {
        const n = nameOf(c); if (n && inCorpus(n)) return true
        flags.push({ type: 'invented_certification_removed', field: 'certifications', value: n }); return false
      }).map((c) => cleanDeep(c, 'certifications'))
    }
    return out
  }
  const cleanHeadlines = arr(headlines).map((h) => {
    const text = typeof h === 'string' ? h : h?.headline || h?.text || ''
    const cleaned = cleanText(text, 'headline').slice(0, HEADLINE_MAX_CHARS)
    return typeof h === 'string' ? cleaned : { ...h, headline: cleaned,
      ...(h?.whyItWorks ? { whyItWorks: cleanText(h.whyItWorks, 'headline.whyItWorks') } : {}) }
  }).filter((h) => str(typeof h === 'string' ? h : h.headline))
  let cleanAbout = cleanText(aboutText, 'about')
  let cleanAboutObj = null
  if (about && typeof about === 'object') {
    cleanAboutObj = cleanDeep(about, 'about')
    if (Array.isArray(about.keywordsUsed)) cleanAboutObj.keywordsUsed = cleanSkills(about.keywordsUsed, 'about.keywordsUsed')
    if (!cleanAbout && cleanAboutObj.fullText) cleanAbout = cleanAboutObj.fullText
  }
  if (cleanAbout.length > ABOUT_HARD_CAP) {
    flags.push({ type: 'about_over_hard_cap_truncated', field: 'about', value: cleanAbout.length })
    cleanAbout = cleanAbout.slice(0, ABOUT_HARD_CAP).replace(/\s+\S*$/, '')
  }
  if (cleanAboutObj) { cleanAboutObj.fullText = cleanAbout; cleanAboutObj.charCount = cleanAbout.length }
  const result = {
    headlines: cleanHeadlines.slice(0, 2), aboutText: cleanAbout, about: cleanAboutObj,
    skills: cleanSkills(skills, 'skills'), top3: cleanSkills(top3, 'top3PinnedSkills').slice(0, 3),
    flags, provenSkills: proven, verifiedYoe: yoe,
  }
  if (experienceUpgrades != null) result.experienceUpgrades = cleanDeep(experienceUpgrades, 'experienceUpgrades')
  if (featuredSectionRecommendations != null) result.featuredSectionRecommendations = cleanDeep(featuredSectionRecommendations, 'featuredSectionRecommendations')
  if (sectionsToAddFromResume != null) result.sectionsToAddFromResume = cleanSections(sectionsToAddFromResume)
  if (visibilityTricks != null) result.visibilityTricks = cleanDeep(visibilityTricks, 'visibilityTricks')
  if (bannerStrategy != null) result.bannerStrategy = cleanDeep(bannerStrategy, 'bannerStrategy')
  if (visualPrompts != null) result.visualPrompts = cleanDeep(visualPrompts, 'visualPrompts')
  if (profileRedFlags != null) result.profileRedFlags = cleanDeep(profileRedFlags, 'profileRedFlags')
  if (visualPresenceTips != null) result.visualPresenceTips = cleanDeep(visualPresenceTips, 'visualPresenceTips')
  if (recommendedSkills != null) result.recommendedSkills = cleanDeep(recommendedSkills, 'recommendedSkills')
  return result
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

const isGibberish = (text) => {
  const t = str(text); if (t.length < 20) return true
  if (/lorem ipsum|asdf|qwerty|xxxx|test test|placeholder/i.test(t)) return true
  const words = t.split(/\s+/).filter(Boolean)
  if (words.length < 8) return true
  const letters = t.replace(/[^a-z]/gi, '')
  const vowels = (letters.match(/[aeiou]/gi) || []).length
  if (letters.length && vowels / letters.length < 0.18) return true
  const unique = new Set(words.map((w) => w.toLowerCase())).size
  if (unique / words.length < 0.35) return true // same shabd baar-baar
  if (/(.)\1{5,}/.test(t)) return true
  return false
}
export function alreadyGoodGate(profile = {}, resumeContext = {}, targetRole = '') {
  const headline = str(profile?.headline); const about = str(profile?.about)
  const uniqueSkills = dedupeNames([...arr(profile?.skills), ...arr(profile?.topSkills)])
  const skillCount = Math.max(uniqueSkills.length, Math.min(profile?.skillsCount || 0, uniqueSkills.length || profile?.skillsCount || 0))
  // Role match FULL phrase — sirf pehla shabd (Data) match kaafi nahi
  const role = str(targetRole)
  const roleOk = !role || termInText(role, headline)
  const expDesc = arr(profile?.experiences).map((e) => str(e?.description)).filter((d) => d.length > 60 && !isGibberish(d))
  const checks = {
    headline: headline.length >= 60 && headline.length <= HEADLINE_MAX_CHARS && roleOk && !isGibberish(headline),
    about: about.length >= 600 && about.length <= ABOUT_HARD_CAP && /\d/.test(about) && !isGibberish(about),
    skills: skillCount >= SKILLS_GOOD_MIN,
    experience: expDesc.length > 0,
  }
  const good = Object.values(checks).filter(Boolean).length >= 3
  const deltaFixes = []
  if (good) {
    for (const [k, v] of Object.entries(checks)) if (!v) {
      deltaFixes.push(k === 'about' && about.length > ABOUT_HARD_CAP
        ? 'About 2600 chars se zyada hai — sirf trim karke cap ke andar lao, rewrite mat karo.'
        : `Sirf ${k} fix karo — baaki profile achhi hai, rewrite mat karo.`)
    }
    if (!deltaFixes.length) deltaFixes.push('Profile already good hai — koi rewrite nahi, sirf chhote delta fixes agar chahiye.')
  }
  return { alreadyGood: good, checks, mode: good ? 'delta_fixes_only' : 'full_optimization', deltaFixes }
}
/** Missing pillar => renormalize over assessed pillars; never 0/free points. NaN = not assessed. */
export function renormalizeOverall(pillars) {
  const assessed = pillars.filter((p) => typeof p.score === 'number' && Number.isFinite(p.score) && p.max > 0)
  if (!assessed.length) return { overall: null, status: 'not_assessed', assessedMax: 0 }
  const earned = assessed.reduce((a, p) => a + p.score, 0)
  const max = assessed.reduce((a, p) => a + p.max, 0)
  return { overall: Math.round((earned / max) * 100), status: assessed.length === pillars.length ? 'assessed' : 'partial_not_assessed_pillars_excluded', assessedMax: max, earned }
}
export function jdTitlesWithSource(resumeContext = {}, targetRole = '') {
  const raw = dedupeNames([...arr(resumeContext?.jdTitles), ...arr(resumeContext?.marketTitles), ...arr(resumeContext?.realJdTitles),
    ...arr(resumeContext?.keywordAlignment?.jdTitles), ...arr(resumeContext?.keywordAlignment?.marketTitles)], 10)
  const generic = /\b(specialist|ii|iii|iv)\s*$/i
  const real = raw.filter((t) => !generic.test(t))
  const held = dedupeNames(arr(resumeContext?.canonicalResume?.experience || resumeContext?.canonicalResume?.experiences).map((e) => e?.role || e?.title), 5).filter((t) => !generic.test(t))
  const titles = dedupeNames([targetRole, ...real, ...held].filter(Boolean), 5)
  return { titles, source: real.length ? 'jd_data' : (titles.length ? 'target_or_held_title_only' : 'none'),
    jdTitles: real, note: real.length ? 'Real JD titles JD data se aaye hain.' : 'JD title data available nahi — sirf target/held title hai, JD claim nahi.' }
}
export function jdTitles(resumeContext = {}, targetRole = '') {
  return jdTitlesWithSource(resumeContext, targetRole).titles
}
