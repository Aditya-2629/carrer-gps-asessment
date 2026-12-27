/**
 * LinkedIn Guards — honesty layer (pure, deterministic, 0 LLM).
 * Rules: proven-only skills, verified-only YOE, invented claim = flag+remove
 * (never silently pass), missing LinkedIn = not assessed (never 0/default),
 * JD keywords = seekho ya mat likho.
 * Round-2: inferred markers har shape mein reject, SAARE LLM fields validate,
 * non-lexicon capitalized tool names bhi pakdo, word-boundary matching
 * (Java != JavaScript, Go != going), YOE/metric ke sab forms.
 */
import { cleanJdTitle, isGenericJdTitle, mergeJdTitleCounts, allowedSeniorityForYoe, jdTitleKey, isValidJdSample } from '../../utils/jdTitles.js'
import { foldScript41 } from '../../utils/scriptFold.js'
import { BENIGN_TITLE_PREFIX_RE, isBenignDescriptorPhrase, isExTitlePhrase, isKnownToolPhrase, isPersonalTaglinePhrase, PERSONAL_TAGLINE_SUFFIX, isTitleCasePhrase, isStructuralTitleSuspect, singularTitleToken, expandSkillNames } from './linkedinSections.js'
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
// Round-7 normalization: NBSP/tab/double-space, ZWSP, combining marks,
// fullwidth aur Cyrillic-lookalike variants lexicon se bach nahi sakte.
// Matching ke liye marks strip; paste-copy output mein sirf invisible/
// lookalike/fullwidth saaf hota hai (asal diacritics naam mein rehte hain,
// removal regex combining marks ko flexible match karta hai).
const CYRILLIC_LOOKALIKE = { 'а':'a','е':'e','о':'o','р':'p','с':'c','х':'x','у':'y','і':'i','ј':'j','ѕ':'s','һ':'h','ԁ':'d','к':'k','м':'m','н':'h','т':'t','в':'b','А':'A','В':'B','Е':'E','К':'K','М':'M','Н':'H','О':'O','Р':'P','С':'C','Т':'T','Х':'X','І':'I','Ј':'J','Ѕ':'S' }
export function normalizeGuardText(text, { stripMarks = true } = {}) {
  let out = String(text || '').normalize('NFKC')
    .replace(/[\u200b-\u200d\ufeff\u00ad]/g, '')
    .replace(/[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000\t]/g, ' ')
    .replace(/[аеорсхуіјѕһԁкмнтвАВЕКМНОРСТХІЈЅ]/g, (ch) => CYRILLIC_LOOKALIKE[ch] || ch)
  if (stripMarks) out = out.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')
  return out
}
export const normKey = (s) => normalizeGuardText(str(s)).toLowerCase().replace(/[^a-z0-9+#.]/g, '').replace(/\.+$/, '')
// Skill aliases — ek hi proven source: Node.js/NodeJS/Node JS, AWS/Amazon
// Web Services, GCP/Google Cloud Platform, ML/Machine Learning(-),
// AI/Artificial Intelligence ek canonical key par.
const SKILL_ALIAS_CANON = {
  nodejs: 'nodejs', amazonwebservices: 'aws', googlecloudplatform: 'gcp',
  googlecloud: 'gcp', ml: 'machinelearning', machinelearning: 'machinelearning',
  ai: 'artificialintelligence', artificialintelligence: 'artificialintelligence',
  // Round-8 alias: K8s/Postgres/PowerBI base proven ho to copy safe
  k8s: 'kubernetes', kubernetes: 'kubernetes', postgres: 'postgresql',
  microsoftexcel: 'excel', googlesheets: 'googlesheets', sheets: 'googlesheets',
  postgresql: 'postgresql', powerbi: 'powerbi',
  // Round-19 alias JS/TS/ReactJS/VueJS/Golang/MSSQL/Cpp/CSharp (FE sync)
  js: 'javascript', javascript: 'javascript',
  ts: 'typescript', typescript: 'typescript',
  reactjs: 'react', react: 'react', vuejs: 'vue', vue: 'vue',
  golang: 'go', go: 'go', mssql: 'sqlserver', sqlserver: 'sqlserver',
  cpp: 'c++', csharp: 'c#',
}
export const canonicalSkillKey = (s) => SKILL_ALIAS_CANON[normKey(s)] || normKey(s)
const SKILL_ALIAS_FORMS = {
  nodejs: ['Node.js', 'NodeJS', 'Node JS'], aws: ['AWS', 'Amazon Web Services'],
  gcp: ['GCP', 'Google Cloud Platform', 'Google Cloud'],
  machinelearning: ['Machine Learning', 'Machine-Learning', 'ML'],
  artificialintelligence: ['Artificial Intelligence', 'AI'],
  kubernetes: ['Kubernetes', 'K8s'], postgresql: ['PostgreSQL', 'Postgres'],
  powerbi: ['Power BI', 'PowerBI'], excel: ['Excel', 'Microsoft Excel'],
  googlesheets: ['Google Sheets', 'Sheets'],
  javascript: ['JavaScript', 'JS'], typescript: ['TypeScript', 'TS'],
  react: ['React', 'ReactJS', 'React.js'], vue: ['Vue', 'VueJS', 'Vue.js'],
  go: ['Go', 'Golang'], sqlserver: ['SQL Server', 'MSSQL'],
  'c++': ['C++', 'cpp'], 'c#': ['C#', 'csharp'],
}
const nameOf = (s) => {
  if (typeof s === 'string') return s.trim()
  if (!s || typeof s !== 'object') return ''
  for (const k of ['name', 'skill', 'title', 'keyword', 'label', 'value', 'displayName']) {
    if (typeof s[k] === 'string' && s[k].trim()) return s[k].trim()
  }
  return ''
}
export function dedupeNames(list, cap = 100) {
  const seen = new Set(); const out = []
  for (const item of arr(list)) { const n = nameOf(item); const k = canonicalSkillKey(n); if (n && k && !seen.has(k)) { seen.add(k); out.push(n); if (out.length >= cap) break } }
  return out
}
const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const _normTextCache = new Map()
const normalizedCached = (text) => {
  const raw = String(text || '')
  if (_normTextCache.has(raw)) return _normTextCache.get(raw)
  const n = normalizeGuardText(raw)
  if (_normTextCache.size > 24) _normTextCache.clear()
  _normTextCache.set(raw, n)
  return n
}
/** Word-boundary term match: Java JavaScript mein nahi, Go going mein nahi.
 *  Multiword separator flexible hai (space/tab/NBSP/hyphen/double-space). */
export function termInText(term, text) {
  const t = normalizeGuardText(str(term)).trim(); if (!t) return false
  const pattern = escRe(t).replace(/[\s\-]+/g, '[\\s\\-]+')
  return new RegExp(`(?<![A-Za-z0-9+#])(?<![A-Za-z]\\.)${pattern}(?![A-Za-z0-9+#])`, 'i').test(normalizedCached(text))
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
// Round-9: object shape name/headline/industry mein [object Object] kabhi
// nahi — sirf string, ya known subfield (name/text/label/title) string ho to wahi.
const safeFieldText = (v, keys = ['name', 'text', 'label', 'title']) => {
  if (typeof v === 'string') return v.trim()
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    for (const k of keys) if (typeof v[k] === 'string' && v[k].trim()) return v[k].trim()
    const parts = [v.firstName, v.lastName].filter((x) => typeof x === 'string' && x.trim())
    if (parts.length) return parts.join(' ')
  }
  return ''
}
const firstSafeText = (...vals) => { for (const v of vals) { const t = safeFieldText(v); if (t) return t } return '' }
// Round-10 compact alt shapes: banner/profilePicture {url}, headline
// {value}/{headline}, fullName {fullName}, contactEmail {email}
const firstSafeTextKeys = (keys, ...vals) => {
  for (const v of vals) { const t = safeFieldText(v, keys); if (t) return t }
  return ''
}
const URL_KEYS = ['url', 'src', 'href', 'link', 'text', 'name']
const nestedNameText = (v) => {
  if (typeof v === 'string') return v.trim()
  if (v && typeof v === 'object') {
    for (const k of ['name', 'text', 'label', 'value', 'city', 'state', 'country']) {
      if (typeof v[k] === 'string' && v[k].trim()) return v[k].trim()
      if (v[k] && typeof v[k] === 'object') { const t = nestedNameText(v[k]); if (t) return t }
    }
  }
  return ''
}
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
  const bannerUrl = firstSafeTextKeys(URL_KEYS, raw.bannerUrl, raw.coverUrl, raw.backgroundUrl, raw.coverPicture, raw.backgroundPicture, raw.banner)
  const pictureUrl = firstSafeTextKeys(URL_KEYS, raw.pictureUrl, raw.profilePic, raw.profilePicHighQuality, raw.profilePicture, raw.avatar, raw.photoUrl)
  const locObj = (raw.location && typeof raw.location === 'object') ? raw.location : null
  const loc = locObj?.parsed?.text || locObj?.linkedinText || locObj?.text ||
    (typeof locObj?.name === 'string' ? locObj.name : '') ||
    (locObj && (locObj.city || locObj.state)
      // Round-10 location nested city/state {name} shape
      ? [nestedNameText(locObj.city), nestedNameText(locObj.state), nestedNameText(locObj.country)]
          .filter(Boolean).join(', ')
      : (typeof raw.location === 'string' ? raw.location : ''))
  const sectionTotals = {
    experiences: experiences.length, education: educationRaw.length, projects: projectsRaw.length,
    certifications: certsRaw.length, featured: featuredRaw.length, skills: skillsRaw.length,
    recommendations: recommendationsCount,
  }
  return {
    fullName: firstSafeTextKeys(['fullName', 'name', 'text', 'value', 'label'], raw.fullName, raw.name, [raw.firstName, raw.lastName].filter((x) => typeof x === 'string' && x.trim()).join(' ')),
    headline: firstSafeTextKeys(['headline', 'value', 'text', 'name', 'label', 'title'], raw.headline, raw.title),
    pictureUrl, hasPicture: Boolean(pictureUrl),
    bannerUrl, hasBanner: Boolean(bannerUrl), // stale hasBanner:true bina URL ke = false
    about: firstSafeText(raw.about, raw.summary, raw.bio).slice(0, ABOUT_HARD_CAP),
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
    url: firstSafeText(raw.url, raw.profileUrl, raw.linkedinUrl),
    location: safeFieldText(loc), industry: firstSafeText(raw.industry, raw.industryName),
    currentTitle: firstSafeText(raw.currentTitle, raw.jobTitle, experiences[0]?.title, experiences[0]?.position, experiences[0]?.role),
    currentCompany: firstSafeText(raw.currentCompany, raw.companyName, experiences[0]?.company, experiences[0]?.companyName),
    contactEmail: firstSafeTextKeys(['email', 'value', 'text', 'name'],
      raw.contactEmail, raw.email, raw.contactInfo?.email, raw.contactInfo),
    openToWork: raw.openToWork ?? raw.open_to_work ?? raw.isOpenToWork ?? null,
    languages: raw.languages ?? raw.languageProficiencies ?? null,
    volunteer: raw.volunteer ?? raw.volunteerExperience ?? raw.volunteering ?? null,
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

// Round-10/11 skills item status missing/learning/in-progress proof nahi hai
const NON_PROOF_SKILL_STATUS = /^(missing|learning|currentlylearning|inprogress|tolearn|notproven|unproven|gap|weak|beginner|novice|aspirational|desired|target|wishlist|planned|future|none|no|absent|lacking|limited|minimal|notexposed|familiarising|familiarizing|basic|elementary|familiar|low|notstarted|queued|entry|entrylevel|aware|curious|theoretical|academic|dabbling|enthusiast|notyetproven|tobelearne?d|basicknowledge|familiaronly|lowconfidence|intraining|coursework|hobby|hobbyist|learner|student|trainee|rookie|amateur|dabbler|familiarity|awareness|exposure|fundamentals|theory|course|bootcamp|workshop|seminar|practice|exercises|sandbox|playground|trial|poc|passionate|nil|zero|gettinginto|masterclass|exploring|gettingstarted|tinkering|interested|upskilling|upskill|selflearning|playingwith|curiousabout|messing|fiddling|experimenting|toying|poking|dipping|brushing|weekend|advancedbeginner|dabbled|none)$/i
// Round-20 compound status family: skillStatus/proficiencyLevel/
// categoryName/groupLabel/bucketType/sourceType/contextType/
// endorsementStatus/ratingValue jaisi compound key + compound value
// ('desired skill'/'to learn'/'job description') bhi proof nahi hai.
const NON_PROOF_VALUE_RE = /(missing|desired|tolearn|learning|beginner|basic|familiar|weak|gap|wishlist|target|future|planned|aspirational|jobdescription|jd|required|wanted|absent|notproven|unproven|inprogress|currentlylearning|novice|limited|minimal|exposure|awareness|theory|hobby|student|trainee|none|zero|notendorsed|unendorsed|notready|unverified|noendorsement|pendingverification|verificationpending|aspirant|banner|awaiting|noevidence|evidencenone|interview|community|interest|pasand|seekhna|unavailable|notavailable)/
const skillItemIsProof = (item) => {
  if (!item || typeof item !== 'object') return true
  // Container descriptor: {label/name/title:'Desired skills', items:[...]}
  const hasChildList = Object.values(item).some((v) => Array.isArray(v) && v.length)
  if (hasChildList) {
    // Round-21 corpus heading descriptor: heading/descriptor/caption/
    // section compound key ka desired/missing value container ko
    // proof nahi banayega
    for (const k of Object.keys(item)) {
      const nk = k.toLowerCase().replace(/[^a-z0-9]/g, '')
      if (!/(label|name|title|category|group|bucket|container|status|source|context|heading|descriptor|caption|section)/.test(nk)) continue
      const v = item[k]
      if (typeof v === 'string' &&
          NON_PROOF_VALUE_RE.test(v.toLowerCase().replace(/[^a-z]/g, ''))) return false
    }
  }
  for (const k of Object.keys(item)) {
    const nk = k.toLowerCase().replace(/[^a-z0-9]/g, '')
    if (!/(status|state|proficiency|level|confidence|context|source|category|container|bucket|group|endorsed|endorsement|rating|label|title|heading|descriptor|readiness|verification)/.test(nk)) continue
    // name/title akela skill naam hai — descriptor value check sirf
    // label/category/group/bucket/container/status/source/context par
    if ((nk === 'name' || nk === 'title') && !hasChildList) continue
    const v = item[k]
    if (typeof v === 'string' && nk !== 'name' &&
        NON_PROOF_VALUE_RE.test(v.toLowerCase().replace(/[^a-z]/g, '')) &&
        !/^(advanced|expert|proficient|strong|production|resume|profile|backend|frontend|data|cloud|core|technical|verified|proven|endorsed|yes)$/i.test(v.trim())) return false
    if ((/endorsed|rating/.test(nk)) &&
        (v === 0 || v === false ||
         (typeof v === 'string' && /^(0|none|no|false|not endorsed|unendorsed|0\s*\/\s*\d+|0\s*stars?)$/i.test(v.trim())))) return false
    // Round-13 confidence 0 proof nahi
    // Round-14 confidence 0% / zero bhi proof nahi
    if (k === 'confidence' && (v === 0 || (typeof v === 'string' &&
        /^(0(\.0+)?\s*%?|zero)$/i.test(v.trim())))) return false
    // 'in progress' / 'currently learning' / 'level: beginner' — space/
    // hyphen fold karke check, warna status shape se proof ban jata tha.
    // Round-12 status basic/elementary/familiar/confidence low/
    // not started/queued/entry bhi proof nahi.
    if (typeof v === 'string' && NON_PROOF_SKILL_STATUS.test(v.trim().toLowerCase().replace(/[^a-z]/g, ''))) return false
  }
  // Round-12 boolean/string/number status shapes: years 0, isProven
  // false, proof false, verified 'false', missing 'true' proof nahi.
  // Round-13 status shapes: isProven 'no', verified 0, proof 'none',
  // missing 1 bhi proof nahi
  const falsey = (v) => v === false || v === 0 ||
    (typeof v === 'string' && ['false', 'no', 'none', '0', 'nil', 'zero', '0%'].includes(v.trim().toLowerCase()))
  const truthy = (v) => v === true || v === 1 ||
    (typeof v === 'string' && ['true', 'yes', '1'].includes(v.trim().toLowerCase()))
  if (falsey(item.proven) || falsey(item.isProven) || falsey(item.proof) ||
      falsey(item.verified) || falsey(item.isVerified) || falsey(item.hasProof)) return false
  // Round-17 item shapes: rating 0 / endorsed false proof nahi hai
  // Round-18 rating '0/5' string + endorsedCount 0 bhi proof nahi
  if (item.rating === 0 || item.endorsed === false ||
      (typeof item.rating === 'string' && /^0(\.0+)?(\s*\/\s*\d+(\.\d+)?)?$/.test(item.rating.trim())) ||
      (typeof item.endorsed === 'string' && ['false', 'no', '0'].includes(item.endorsed.trim().toLowerCase())) ||
      item.endorsedCount === 0 || item.endorsementsCount === 0 ||
      item.endorsementCount === 0 || item.endorsements === 0 ||
      // Round-19 endorsed variants: string count '0', endorsed 'none',
      // rating '0 stars' bhi proof nahi (FE pool sync)
      (typeof item.endorsed === 'string' &&
        ['none', 'nil', 'zero', 'not endorsed', 'unendorsed'].includes(item.endorsed.trim().toLowerCase())) ||
      [item.endorsedCount, item.endorsementsCount, item.endorsementCount,
        item.endorsements].some((v) =>
        typeof v === 'string' && /^0+(\.0+)?$/.test(v.trim())) ||
      (typeof item.rating === 'string' &&
        /^0(\.0+)?\s*(stars?|\/\s*\d+)?$/i.test(item.rating.trim()))) return false
  // Round-21 readiness/verification/endorsement shapes proof nahi
  const readinessVal = item.readiness ?? item.readinessStatus
  const verificationVal = item.verification ?? item.verificationStatus
  const endorsementVal = item.endorsement ?? item.endorsementStatus
  if ((typeof readinessVal === 'string' &&
        /^(not ready|unready|low|none|no|pending|in progress)$/i.test(readinessVal.trim())) ||
      readinessVal === false || readinessVal === 0 ||
      (typeof verificationVal === 'string' &&
        /^(unverified|not verified|pending|none|no|false|in progress)$/i.test(verificationVal.trim())) ||
      verificationVal === false || verificationVal === 0 ||
      (typeof endorsementVal === 'string' &&
        /^(none|no|no endorsement|not endorsed|unendorsed|0|false)$/i.test(endorsementVal.trim())) ||
      endorsementVal === false || endorsementVal === 0) return false
  // Round-22 corpus banner/awaiting/evidence none + availability/
  // experience fields: evidence:'none', availability:'unavailable/
  // awaiting', experience:'none/no experience/0', source banner/
  // interview/community proof nahi hai
  for (const [k, v] of Object.entries(item)) {
    const nk = k.toLowerCase().replace(/[^a-z0-9]/g, '')
    if (!/(evidence|availability|experience|banner|source|context|origin)/.test(nk)) continue
    if (v === false || v === 0) return false
    if (typeof v === 'string' &&
        /^(none|no|no evidence|evidence none|unavailable|not available|awaiting|pending|no experience|zero|0(\.0+)?(\s*(years?|yrs?))?|banner|interview|community|interest|learning|beginner)$/i.test(v.trim())) return false
  }
  if (truthy(item.isMissing) || truthy(item.missing) || truthy(item.gap) ||
      truthy(item.isGap) || truthy(item.inProgress) || truthy(item.currentlyLearning) ||
      truthy(item.learning)) return false
  for (const k of ['years', 'yearsOfExperience', 'experienceYears', 'yoe']) {
    const v = item[k]
    // Round-13 years '0.0' + Round-14 '0 years'/'<1'/'less than 1'/
    // 'zero years' bhi zero hai
    if (v === 0 || (typeof v === 'string' &&
        /^(0(\.0+)?\s*(years?|yrs?)?|<\s*1(\s*(years?|yrs?))?|less than (1|one)(\s*(years?|yrs?))?|zero(\s*(years?|yrs?))?)$/i.test(v.trim()))) return false
  }
  return true
}
function provenSkillNames(profile = {}, resumeContext = {}, cap = SKILLS_BANK_MAX) {
  const c = resumeContext?.canonicalResume || resumeContext?.resumeJson || {}
  return dedupeNames([
    ...arr(c.skills), ...arr(c.top_skills), ...arr(c.technical_skills),
    ...arr(resumeContext?.verifiedSkills), ...arr(resumeContext?.candidateSnapshot?.coreSkills),
    ...arr(resumeContext?.coreSkills),
    ...arr(profile?.skills), ...arr(profile?.topSkills),
  ].filter(skillItemIsProof), cap)
}
export function provenSkills(profile = {}, resumeContext = {}) {
  return provenSkillNames(profile, resumeContext, SKILLS_BANK_MAX)
}
function marketKeywordsAll(resumeContext = {}) {
  const ka = resumeContext?.keywordAlignment || resumeContext?.resumeAgent?.keywordAlignment || {}
  return dedupeNames([
    ...arr(resumeContext?.marketTopMissingSkills), ...arr(resumeContext?.jdKeywords),
    ...arr(resumeContext?.marketKeywords), ...arr(ka.missingFromResume),
    ...arr(ka.missingMarketSkillsRanked), ...arr(ka.missingCoreSkills),
  ], 1000)
}
export function marketKeywords(resumeContext = {}) {
  return marketKeywordsAll(resumeContext).slice(0, 30)
}
export function buildKeywordMap(profile = {}, resumeContext = {}) {
  // Round-7 D: proven source EK hi hai — guard wala corpus (resume bullet/
  // profile/resumeContext proof) + alias canonical key. 25-cap se proven
  // gayab hokar jhoothi missing nahi banegi (map mein uncapped proven).
  const corpus = sourceCorpus(profile, resumeContext)
  const provenAll = provenSkillNames(profile, resumeContext, 1000)
  const provenKeys = new Set(provenAll.map(canonicalSkillKey))
  const isProvenKw = (k) => isProvenSkill(k, provenKeys, corpus)
  const marketAll = marketKeywordsAll(resumeContext)
  const market = marketAll.slice(0, 30)
  const missing = market.filter((k) => !isProvenKw(k))
  const provenMarket = market.filter((k) => isProvenKw(k))
  const proven = dedupeNames([...provenAll, ...provenMarket], 1000)
  const truncated = marketAll.length > market.length
  return {
    marketKeywords: market, proven, provenMarketKeywords: provenMarket,
    missingMarketKeywords: missing,
    marketKeywordsTotal: marketAll.length, marketKeywordsShown: market.length,
    learnDoNotWrite: missing.map((keyword) => ({ keyword, action: 'learn_first', guidance: 'In demand in job descriptions, but not proven — learn it or build a project first, then write it on your profile.' })),
    note: market.length
      ? ('Market keywords come from job-description data; missing = learn it first or do not write it.' +
        (truncated ? ` Showing ${market.length} of ${marketAll.length} market keywords.` : ''))
      : 'Job-description keyword data is not available — no market claim was made.',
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
  // Round-7: future end date aaj tak cap, future start interval reject —
  // '2020 - 2035' se 15 saal/Director nahi banega.
  const capped = points.map((pt) => Math.min(pt, nowIdx))
  if (points.length >= 2) {
    const start = Math.min(...points)
    if (start > nowIdx) return null
    return [start, Math.max(...capped)]
  }
  if (points.length === 1 && present) return [points[0], nowIdx]
  return null
}
/** Verified YOE only. Overlapping jobs double-count NAHI (intervals merge). */
export function verifiedYoe(profile = {}, resumeContext = {}) {
  const c = resumeContext?.canonicalResume || {}
  const explicit = [c.totalExperienceYears, resumeContext?.totalExperienceYears, c.years_of_experience, resumeContext?.years_of_experience, resumeContext?.yearsOfExperience, profile?.years_of_experience]
  for (const v of explicit) {
    // Round-7: YOE sanity — 99 jaisi value explicit claim nahi banegi
    // (number ho ya string '99'), warna Director-level unlock ho jata tha.
    if (typeof v === 'number' && Number.isFinite(v) && Math.floor(v) >= 1 && v <= 50) return { years: Math.floor(v), text: `${Math.floor(v)}+ years`, source: 'explicit' }
    const m = str(v).match(/^(\d{1,2})(?:\.\d+)?\s*\+?\s*(?:years|yrs)?$/i)
    if (m && +m[1] > 0 && +m[1] <= 50) return { years: +m[1], text: `${+m[1]}+ years`, source: 'explicit' }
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
export const KNOWN_SKILLS = ['Python','Java','JavaScript','TypeScript','React','Angular','Vue','Node.js','Next.js','Go','Rust','C++','C#','PHP','Ruby','Swift','Kotlin','SQL','PostgreSQL','MySQL','MongoDB','Redis','Kafka','Spark','Apache Spark','Airflow','dbt','BigQuery','Snowflake','Databricks','Tableau','Power BI','Excel','AWS','Azure','GCP','Docker','Kubernetes','Terraform','Jenkins','Git','GraphQL','REST APIs','CI/CD','Machine Learning','Deep Learning','TensorFlow','PyTorch','scikit-learn','LangChain','RAG','LLM','NLP','Computer Vision','Epic Systems','Cerner','SAP','Salesforce','HubSpot','Figma','Jira','Agile','Scrum','HIPAA','GAAP','SOX','Financial Modeling','A/B Testing','ETL','Data Modeling','Microservices','System Design','Distributed Systems','Spring Boot','Django','Flask','FastAPI','Express','HTML','CSS','Selenium','Cypress','Playwright','Linux','Bash','Hadoop','Elasticsearch','Firebase','Supabase','Prisma','Tailwind','Looker','Fivetran','Airbyte','Alteryx','ThoughtSpot','Domo','Qlik','Informatica','Talend','Matillion','Amplitude','Mixpanel','Segment','Zendesk','Intercom','Gong','Outreach','Salesloft','Anaplan','NetSuite','Workday','Greenhouse','Lever','Ashby','ServiceNow','Confluence','Asana','ClickUp','Notion','Airtable','Smartsheet','Miro','Mode','Hex','Sigma','Stitch','Heap','Pendo','Clari','SuccessFactors','SmartRecruiters','iCIMS','Taleo','Marketo','Pardot','Braze','Iterable','Klaviyo','Shopify','WordPress','Webflow','Framer','Retool','Zapier','Make','n8n','Snowplow','RudderStack','Hightouch','Census','Monte Carlo','Great Expectations','Prefect','Dagster','Luigi','Airtable','Monday.com','Power Automate','SharePoint','Dynamics 365','Oracle','Teradata','Redshift','Athena','Glue','EMR','Lambda','S3','EC2','Bigtable','Firestore','DynamoDB','Cassandra','Neo4j','Pinecone','Weaviate','Chroma','OpenAI','Anthropic','Hugging Face','Vertex AI','SageMaker','Bedrock','PowerShell','Ansible','Puppet','Chef','Splunk','Datadog','Grafana','Prometheus','Sentry','LaunchDarkly','Optimizely','VWO','Hotjar','FullStory','Tableau Prep','Alation','Collibra','Atlan','dbt Cloud','Looker Studio','Google Analytics','Adobe Analytics','Mixpanel','Amplitude','Node JS','NodeJS','Amazon Web Services','Google Cloud Platform','ML','Artificial Intelligence','Machine-Learning','IFRS','K8s','Postgres','PowerBI','R','Google Sheets','Microsoft Excel']
// Round-9 CORPUS WHITELIST: blacklist ki jagah sirf asal profile/resume
// proof fields corpus mein jayenge. targetSkills/recommended*/suggested*/
// desired*/required*/mustHave/jdSkills/skillsToLearn/growthAreas/
// weaknesses/unproven/wishlist/toLearn/future/learningGoals/weakAreas
// (aur missing/gap/market/JD/keywordAlignment) kabhi proof nahi — chahe
// kahin bhi nested hon. Unknown key = proof nahi (fail-closed).
const CORPUS_BANNED_KEY = /^(target|recommended|suggested|desired|required|musthave|jd|missing|gap|skillgap|market|future|wishlist|tolearn|learninggoal|growtharea|weakness|weakarea|unproven|nearMiss|woven|competencycluster|keywordalignment|learndonotwrite|criticalmissing|skillsonly)/i
const corpusKeyNorm = (k) => String(k).replace(/[^a-z0-9]/gi, '').toLowerCase()
const CORPUS_BANNED_NORM = /^(target|recommended|suggested|desired|required|musthave|jdskills|jdkeywords|missing|skillgap|gaps|market|future|wishlist|tolearn|learninggoals|growthareas|weaknesses|weakareas|unproven|nearmiss|woven|competencyclusters|keywordalignment|learndonotwrite|criticalmissing|skillsonly|skillsToLearn)/i
const PROOF_KEYS = new Set(('fullname name firstname lastname headline title about summary bio ' +
  'professionalsummary profilesummary professionaljourney experience experiences positions ' +
  'employmenthistory workexperience workhistory professionalexperience professionalexperiences role position company companyname organization ' +
  'organisation employer description bullets bullet achievements responsibilities highlights ' +
  'projects featuredprojects featured projectname education educations schools academichistory ' +
  'school institution university degree fieldofstudy major certifications licensesandcertifications ' +
  'licenses certification issuer credential skills topskills technicalskills coreskills verifiedskills ' +
  'technologies technologiesused toolsused techstack technologystack languages awards honors ' +
  'publications patents volunteerexperience location industry industryname currenttitle currentcompany ' +
  'recommendations text endorsements').split(' '))
// Container keys jinke andar sirf proof subkeys chalenge
const PROOF_CONTAINER_KEYS = new Set(['canonicalresume', 'resumejson', 'candidatesnapshot', 'candidate', 'extractedfacts', 'profile', 'linkedinprofile', 'resumecontext'])
const SKILLS_CONTAINER_KEYS = new Set(['skills', 'topskills', 'technicalskills', 'coreskills', 'verifiedskills', 'technologies', 'technologiesused', 'toolsused', 'techstack', 'technologystack', 'languages', 'endorsements'])
// Round-10 known proof subkeys skills container ke andar
const SKILL_PROOF_SUBKEYS = new Set(('name skill title label text keyword ' +
  'languages programminglanguages tools frameworks libraries databases platforms ' +
  'technologies technicalskills coreskills topskills verifiedskills skills techstack ' +
  'technologystack cloud devops data analytics frontend backend fullstack testing ' +
  'design methodologies concepts domains corefunctional toolsandplatforms ' +
  'industryspecific transferable technical functional softskills hardskills datatools tooling ' +
  'cloudplatforms versioncontrol operatingsystems programming databasesandtools ' +
  'certifications endorsements items list values groups sections entries children categories buckets datatools label displayname value').split(' '))
const isBannedCorpusKey = (k) => {
  const norm = corpusKeyNorm(k)
  if (norm === 'recommendations') return false // asal LinkedIn recommendations section
  return CORPUS_BANNED_NORM.test(norm) || /skillstolearn|learninggoals|growthareas|weakareas/.test(norm)
}
// Negation/learning/missing clause scrub — string continuation samet:
// 'Missing skills: Snowflake, dbt' mein comma ke baad wala bhi proof nahi.
// FP ulta band: 'no downtime using Kubernetes', 'never missed deadline
// using Python', 'Not only SQL but also Python', 'without delay using
// Kubernetes', 'learning dashboards in Tableau', 'No-code tools and
// Kubernetes', 'Learning and Development lead using Kubernetes' safe.
// R37-fix7 popularity morphology EK shared regex hai:
// weak-clause list aur proof-rescue (popularity + asal
// kaam, dono order) list alag thi — har taraf/chha gaya/
// sab jagah/chal raha weak tha par rescue mein nahi tha,
// isliye pipelines chalayi ke saath bhi proof kat jata tha
// R37-fix8 quantifier+taraf/jagah morphology generic:
// har/sab/charon/chaaron taraf, sab/har jagah wahi
// popularity attribution hai, quantifier list nahi
// R37-fix9 quantifier x direction generic aur: charon ore /
// sabhi taraf / har disha wahi popularity attribution hai
// (quantifier sab/sabhi/har/charon/chaaron/charo x direction
// jagah/taraf/ore/disha), phrase list nahi
// R37-fix10 quantifier x direction aur: chaaro taraf /
// tamam taraf-disha / har kone / chaaron kone wahi
// popularity attribution hai (quantifier chaaro/tamam
// samet x direction kone/konon samet)
// R37-fix11 popularity attribution aur: jagah jagah/gali
// gali reduplication, har gali/har kona quantifier x
// direction (gali/kona samet), pure/poore bazaar wahi
// weak attribution hai, phrase list nahi
// R37-fix12 popularity place family aur: jagah-jagah
// hyphen reduplication, kone kone/taraf taraf/sheher
// sheher/mohalle mohalle/nukkad nukkad/chowk/chauraha
// reduplication, har nukkad/mohalle/chowk/chauraha
// quantifier x place, sheher/duniya bhar wahi weak
// attribution hai, phrase list nahi
// R37-fix13 reduplication/quantifier-place generic:
// place stem family (gaon/bazaar/shahar/sheher/rajya/
// basti/ilaaka/nagar/ghar/desh/duniya/kasba/jila aadi)
// x reduplication (gaon gaon/bazaar bazaar/ghar ghar)
// ya quantifier (har/sab/pure/charon + place, har
// bazaar/har basti/har ilaake) ya place+bhar — ek hi
// popularity attribution hai, phrase list nahi
// R37-fix14 place stem aur: nagari/kasbe/prant wahi
// place family hai, har ek gaon quantifier morphology
// hai (har ek + place, ek ek + place), popularity
// shabd bhi wahi popularity attribution hai
// R37-fix15 place stem aur: panchayat/tehsil/zila/ward
// wahi place family hai (har panchayat/ward ward),
// poori/saari/saare quantifier bhi wahi hai (poori
// nagari/saari nagari), jalwa/lokpriyata popularity
// shabd hai — akela weak, work rescue held hai
// R37-fix16 admin place family poori: block/mandal/
// circle bhi wahi place stem hai (har block/mandal/
// circle, block block, mandalon mein), prasiddhi/
// prasiddh/mashhoor/mashhoori popularity morphology
// hai — akela weak, work rescue dono order held hai
// R37-fix17 admin place family counterparts samet
// poori hai: gram/district/jile/thana-thane/division/
// sambhag/kshetra/anchal/taluka bhi wahi place stem
// hai (har gram/district/jile/thane/division/sambhag/
// kshetra/anchal/taluka mein hai, district district,
// talukon mein weak hai), work rescue held hai
// R37-fix19 place family poori hai: chaupal/sadak/
// market bhi wahi place stem hai (har chaupal/sadak/
// market, reduplication, Devanagari har chaupal/
// sadak/nagar/basti/ilaake/bazaar fold samet), akela
// weak hai, work rescue dono order held hai
const PLACE37 = '(?:bus stand|metro station|toll plaza|petrol pump|medical store|nursing home|gol chakkar|masjid|gurudwara|church|dhaba|hotel|restaurant|cafe|bakery|salon|gym|library|cinema|theatre|stadium|maidan|bagicha|talab|pul|bridge|tiraha|highway|chai|paan|kirana|pharmacy|clinic|adda|dukaan|school|college|hospital|station|mall|airport|park|mandir|showroom|factory|startup|department|branch|company|team|chaupal|sadak|sadk|markets?|daftar|office|jagah|gali|kone|konon|kono|kona|taraf|sheher|shahar|mohalle|mohalla|nukkad|chowk|chauraha|dishaa?|dishaon|ore|gaon|bazaar|bazar|rajya|basti|ilaaka|ilaake|ilaakon|nagar|nagari|ghar|desh|country|duniya|kasba|kasbe|kasbon|jila|jile|zilla|zila|pradesh|prant|mulk|panchayat|tehsil|ward|block|mandal|circle|gram|district|thana|thane|division|sambhag|kshetra|anchal|taluka|zone|sector|colony|society|apartment|building|floor|cabin|desk|university|kamra|hall|room|tower|plaza|complex|phase|area|region|clinic|kasba|ilaaka|rajya|tehsil|panchayat|ward|circle|daftar|market|airport|showroom|startup|shakha|mod|raaste|pull|puliya|kachahri|adalat|karyalaya|vidyalaya|pathshala|ashram|math|dera|akhade|rajdhani|bandargah)(?:on|yon|en)?'
const POPULARITY37_RE = new RegExp(
  `\\b(?:demand|trend|trending|hot|craze|krej|bazward|bajavard|buzz|hype|garam|bolbala|fad|rage|valued|` +
  `(?:sab|sabhi|har\\s+ek|ek\\s+ek|har|charon|chaaron|charo|chaaro|tamam|pure|poore|poora|pura|poori|puri|saari|saara|saare|sari)\\s+${PLACE37}|` +
  `(${PLACE37})[\\s-]+\\1|${PLACE37}\\s+bhar|` +
  // R37-fix15 plural place + mein bhi wahi weak
  // attribution hai (panchayaton/tehsilon/zilon/
  // wardon mein hai), work rescue held hai
  `(?:panchayat|tehsil|ward|gaon|nagar|nagari|basti|kasb|zil|jil|ilaak|rajya|prant|sheher|shahar|mohall|block|mandal|circle|gram|district|than|division|sambhag|kshetra|anchal|taluk)(?:on|yon|en)\\s+(?:mein|me|main)|` +
  // R37-fix17 popularity morphology poori hai:
  // prasiddhata/mashhooriyat/goonj/ka naam hai bhi
  // wahi popularity attribution hai, akela weak,
  // work rescue dono order held hai
  `noteworthy|remarkable|exceptional|outstanding|superb|magnificent|glorious|buzzworthy|much[-\\s]talked(?:[-\\s]about)?|logon\\s+ke\\s+dil(?:\\s+mein)?|feted|lauded|praised|applauded|admired|respected|honoured|honored|decorated|top[-\\s]tier|first[-\\s]rate|five[-\\s]star|(?:internationally|nationally)[-\\s]+known|(?:industry|market)[-\\s]+leading|best[-\\s]in[-\\s](?:class|breed)|best[-\\s]of[-\\s]breed|bleeding[-\\s]edge|next[-\\s]generation|(?:enterprise|professional)[-\\s]grade|high[-\\s]quality|superior|extraordinary|phenomenal|spectacular|bemisaal|lajawab|shaandaar|dhansu|zabardast|dhamakedaar|adulated|idolized|idolised|worshipped|worshiped|lionized|lionised|exalted|hailed|commended|envied|coveted|desired|demanded|sold[-\\s]out|housefull|houseful|jam[-\\s]packed|buzzing|booming|thriving|flourishing|winning|leading|finest|greatest|supreme|ultimate|unmatched|unrivalled|unrivaled|unparalleled|peerless|incomparable|sensational|splendid|triumphant|victorious|champion|superstar|megastar|celebrity|popular(?:ity)?|famous|boom|fashion|zor|charch(?:a|e|on|aon)|dhoom|zubaan|viral|chhaya|jalwa|lokpriyata|lokpriya|prasiddh(?:i|ata)?|mashhoor(?:i|iyat)?|shohrat|shoharat|goonj|ka\\\s+naam\\\s+hai|` +
  `chha\\s+(?:gaya|gayi|gaye)|chal\\s+(?:raha|rahi|rahe)|maang|mang\\s+(?:rahe|raha|rahi)|` +
  // R37-fix19 popularity family poori hai: vikhyat/
  // naamvar/charchit/well-known/renowned/headlines-
  // news mein/sabko pata/household name/ubiquitous/
  // everywhere (Devanagari vikhyat/charchit/har
  // jagah chhaya/sabki zubaan/craze/trending/sab
  // jagah charche fold samet) akela weak hai, work
  // rescue dono order + negated weak held hai
  `raved(?:[-\\s]about)?|buzzword|in\\s+vogue|tehelka\\s+macha(?:ya|\\s+rakha)|pagalpan|talked[-\\s]about|much[-\\s]discussed|widely[-\\s]discussed|household[-\\s]name|hyped|bawaal|dhamaka|toofan|aandhi|leher|junoon|deewangi|kamaal|shandar|badhiya|achha|sahi|theek|pakka|zaroor|bilkul|ekdam|bahut|zyada|sabse|sabka|har|sab|sara|poora|tamam|samast|duniya|logon|janta|mukhya|pramukh|agrani|shreshth|uttam|sarvottam|mahaan|vishaal|vikhyat|naamvar|charchit|sensation|sensational|sansani|janpriya|talk\\s+of\\s+the\\s+town|well[-\\s]known|renowned|headlines?\\s+mein|news\\s+mein|sabko\\s+pata|household\\s+name|ubiquitous|everywhere|` +
  // R37-fix21 popularity family poori hai: celebrated/
  // acclaimed/illustrious/prominent/notable/
  // distinguished/eminent/legendary/iconic/beloved/
  // adored/cherished/prized/sought-after/in-demand,
  // sabke dil/sabki jaan/pasand/logon-janta ki
  // pasand, chartbuster/blockbuster/superhit/hit,
  // tahelka/hungama/surkhiyon/har dil aziz/sabki
  // nazar (Devanagari fold samet) akela weak hai,
  // work rescue dono order held hai
  `all\\s+the\\s+rage|flavou?r\\s+of\\s+the\\s+(?:month|season)|talk\\s+of\\s+the\\s+industry|on\\s+every\\s+tongue|household\\s+word|sarvpriya|vikhyaat|ghoom\\s+(?:raha|rahi|rahe)|famed|reputed|esteemed|revered|venerated|glorified|prestigious|elite|premium|top[-\\s]rated|best[-\\s]selling|bestselling|award[-\\s]winning|record[-\\s]breaking|revolutionary|game[-\\s]changing|disruptive|cutting[-\\s]edge|state[-\\s]of[-\\s]the[-\\s]art|world[-\\s]class|first[-\\s]class|top[-\\s]notch|high[-\\s]profile|much[-\\s]loved|well[-\\s]loved|fan[-\\s]favourite|fan[-\\s]favorite|crowd[-\\s]puller|showstopper|naamcheen|sabke\\s+munh\\s+par|celebrated|acclaimed|illustrious|prominent|notable|distinguished|eminent|legendary|iconic|beloved|adored|cherished|prized|sought[-\\s]after|in[-\\s]demand|sabke\\s+dil|sabki\\s+(?:jaan|pasand|nazar)|(?:logon|janta)\\s+ki\\s+pasand|chartbuster|blockbuster|superhit|hit|tahelka|hungama|surkhiyon|har\\s+dil\\s+aziz)\\b`, 'i')
// R37-fix8 popularity+work generic EK shared work shape:
// work-object family (pipelines/dashboards/ETL/reports/
// models/workflows/jobs/queries) x work-verb family
// (banaye/chalaye/built/...), dono order — sirf pipelines
// object list nahi hai. Weak-clause guard aur sentence
// proof-rescue dono wahi verb family chalate hain
// R37-fix9 work object+verb generic aur: queries/scripts/
// charts banaye/likhi/chalaye/banata hai — object family
// (queries/scripts/charts samet) x verb stem morphology
// (bana/chala/likh + ya/ye/yi/ta/ti/te), dono order proof
// hai; negated kaam (banaye nahi) proof nahi hai
// R37-fix11 bana raha/rahi/rahe bhi wahi work-verb
// morphology hai (tables/macros bana raha hai asal kaam
// hai, negated bana raha nahi proof nahi hai neeche)
// R37-fix12 bana liye/kar diye bhi wahi work-verb
// morphology hai (services bana liye/tasks kar diye
// asal kaam hai, negated bana liye nahi proof nahi)
// R37-fix13 work verb morphology generic, object ANY:
// stem (bana/kar/chala/likh/dal/taiyaar) + auxiliary
// (chuka/chuki/liye/liya/li/dala/dali/diye/diya/kiya/ki/
// raha/rahi) — widgets bana chuka/gadgets kar liye/
// modules dala/cheezein taiyaar ki sab asal kaam hai,
// object list nahi. Negated roop proof nahi hai neeche
// R37-fix14 dal diye morphology: dal/daal + diye/diya/
// di/liye/chuka wahi work-verb hai (widgets dal diye/
// modules daal diye/cheezein dal di), negated roop
// proof nahi hai neeche wahi guard hai
// R37-fix19 work-rescue verb family poori hai:
// dashboards design kiye/reports automate ki/queries
// optimize ki/pipelines maintain kiye (English stem +
// kiye/kiya/ki auxiliary, designed/optimized/
// maintained past samet) asal kaam hai, mashhoor ke
// dono order proof hai, negated (kiye nahi) weak held
const WORK_VERB37_RE = /\b(?:(?:grant|share|clone|snapshot|backup|baikap|baikaap|baikapa|restore|revoke|role|schema|database)\s+(?:diya|diyaa|di|diye|banaya|banayi|banaye|liya|liyaa|li|liye|kiya|ki|kiye)|shares?|shared|sharing|grants?|granted|granting|revokes?|revoked|revoking|chalu\s+(?:kiya|ki|kiye|kar\s+diya|kar\s+di)|author(?:s|ed|ing)?|code(?:s|d)?|pipeline(?:s|d)?|log(?:s|ged|ging)?|embed(?:s|ded|ding)?|ran|made|backup\s+(?:liya|li|liye)|(?:prioritiz|categoriz|wrangl|mung|cleans|onehotencod|labelencod|crossvalidat|retrain|harden)(?:e|es|s|ed|ing)|stratif(?:y|ies|ied|ying)|binn(?:ed|ing)|bins|cast|(?:synchroniz|rotat|reindex|disaggregat|interpolat|extrapolat|geocod)(?:e|es|ed|ing)|snapshotted|(?:tod|baant|hata|mila)(?:a|e|i|ya|ye|yi|ta|ti|te)?|hataye|milai|baanti|(?:full|table|index|partial)?(?:re)?scan(?:s|ned|ning)?|imput(?:e|es|ed|ing)|backtest(?:s|ed|ing)?|(?:denormaliz|decompress|deidentifie|applie|copie|emit|proxi|back|fetch|serv|power|driv|enabl|unpivot|memoiz|paralleliz|vectoriz|interpret|deidentif|watermark|releas|roll|uninstall|downgrad|revert|rollback|commit|push|pull|clon|fork|branch|tag|label|mark|note|comment|reject|rebas|stash|reset|bisect|blam|diff|appl|check|format|lint|restructur|reorganiz|reorganis|renam|mov|cop|read|select|search|union|intersect|except|limit|offset|paginat|cursor|cherry-pick|checkpoint|buffer|federat|pseudonymiz|pseudonymis|redact|prefetch|invalidat|flatten|throttl|retri|sampl|bucket|predict|cluster|segment|trac|sort|rank|scor|detect|flag|track|measur|chart|map|handl|manag|reshap|harmoniz|harmonis|catalog|decrypt|tokeniz|tokenis|anonymiz|anonymis|alert|publish|subscrib|consum|produc|render|compil|authenticat|authoriz|authoris|log|review|approv|encod|decod|serializ|serialis|deserializ|deserialis|observ|calibrat|balanc|rout|forward|relay|batch|trigger|invok|execut|protect|restor|recover|archiv|purg|delet|updat|insert|upsert|truncat|vacuum|explain|export|import|canonicaliz|canonicalis|match|link|resolv|mask|hash|upgrad|patch|compact|transpos|melt|cast|pars|sign|sanitiz|sanitis|escap|chunk|window|shuffl|slic|dic|refresh|mirror|seed)(?:e|es|ed|ing|s)|(?:sudhaarta|sudhaarti|ginata|ginati|napta|napti|naapta|naapti)|(?:quer|classif|verif|identif)(?:y|ies|ied|ying)|(?:replicat|encrypt|compress|deduplicat|enrich|aggregat|pivot|simulat|tun|orchestrat|provision|deploy|monitor|troubleshoot|migrat|integrat|configur|administer|govern|secur|visualiz|visualis|forecast|model|transform|ingest|extract|load|validat|reconcil|benchmark|streamlin|consolidat|standardiz|standardis|digitiz|digitis|centraliz|centralis|automat|optimiz|optimis|scal|warehous|curat|generat|operat|reduc|increas|sav|analyz|analys|normaliz|normalis|version|snapshot|backfill|materializ|materialis|stream|clean|merg|join|filter|group|instrument)(?:e|es|ed|ing|s)|provisioned|administered|secured|governed|supported|troubleshot|budgeted|procured|builds|building|build|creates|creating|create|develops|developing|delivers|delivering|automates|automating|ships|shipping|leads|leading|deploys|deploying|tests|testing|writes|writing|monitors|monitoring|prototyping|publishing|launching|hiring|selling|marketing|improving|fixing|managing|owning|driving|starting|completing|distributing|(?:analysis|reports?|dashboards?|pipelines?|queries|metrics|insights)\s+(?:ki|kiya|kiye)|prototyped|wireframed|storyboarded|illustrated|animated|edited|filmed|recorded|streamed|published|launched|released|onboarded|recruited|interviewed|hired|lectured|pitched|negotiated|sold(?![-\s]out)|marketed|advertised|promoted|facilitated|moderated|supervised|delegated|improved|enhanced|upgraded|fixed|resolved|solved|handled|managed|owned|drove|spearheaded|pioneered|initiated|established|founded|started|completed|finished|achieved|distributed|(?:sambhal|jod|badha|ghata|dikha|bata|samjha|seekh|sikha)(?:ya|ye|yi|a|e|i)|(?:saja|sudhar|laga|naap|nikal|ghuma|bitha|suljha|tarash)(?:ya|ye|yi|a|e|i|ta|ti|te)|(?:schedul|containeriz|containeris|virtualiz|virtualis|cach|queu)(?:e|es|ed|ing|s)?|(?:shard|partition|index)(?:s|es|d|ed|ing)?|kiya|(?:bana|chala)(?:ya|ye|yi|i|ta|ti|te)|(?:bana|chala|likh|kar)\s+(?:raha|rahi|rahe)|likh(?:a|e|i|ta|ti|te)|(?:bana|kar|chala|likh)\s+(?:chuka|chuki|chuke|liye|liya|li|diye|diya|di|dala|dali|dale)|(?:dal|daal)(?:a|i|e)\b|(?:dal|daal)\s+(?:diye|diya|di|liye|liya|li|chuka|chuki|chuke)|(?:taiyaar|tayyar)(?:\s+(?:kiya|ki|kiye|kar\s+(?:liye|liya|li|diye|diya|di)))?|use\s+kiya|istemal|authored|drafted|composed|documented|reviewed|audited|inspected|validated|verified|checked|tracked|measured|presented|implemented|engineered|architected|coded|programmed|analyzed|analysed|visualized|visualised|queried|extracted|transformed|loaded|ingested|indexed|scaled|tuned|benchmarked|mentored|reconciled|forecasted|predicted|segmented|streamlined|revamped|overhauled|restructured|consolidated|standardized|standardised|catalogued|cataloged|digitized|digitised|written|scheduled|refactored|cleaned|trained|modelled|modeled|reported|charted|graphed|plotted|tabulated|summarized|summarised|aggregated|filtered|sorted|joined|merged|split|grouped|pivoted|partitioned|clustered|replicated|restored|archived|purged|compressed|encrypted|decrypted|hashed|tokenized|tokenised|masked|redacted|sanitized|sanitised|normalized|normalised|mapped|matched|deduped|deduplicated|enriched|annotated|labelled|labeled|tagged|categorized|categorised|classified|orchestrated|backfilled|transcribed|translated|sanware|sanwara|nikhari|nikhara|banaya|likha|kiya|diya|bheja|laya|samjha|seekha|sikhaya|jodi|badhaya|ghataaya|dikhaya|bataya|samjhaya|delivered|shipped|automated|built|wrote|monitored|developed|created|led|designed|optimized|optimised|maintained|deployed|tested|debugged|migrated|configured|integrated|(?:design|automate|optimize|optimise|maintain|build|create|develop|deliver|implement|configure|deploy|migrate|integrate|manage|test|debug|train|clean|refactor|monitor|schedule)\s+(?:kiye|kiya|ki|kar\s+(?:liye|liya|li|diye|diya|di))|(?:install|connect|sync|script|process|maintain|design|govern|provision|administer|troubleshoot|budget|coach|present|report|query|model|forecast|architect|engineer|implement|refactor)(?:s|es|d|ed|ing)?|(?:operat|reduc|increas|sav|generat|configur|migrat|integrat|optimiz|orchestrat|secur|procur|analyz|analys|visualiz|visualis|curat)(?:e|es|ed|ing)|debugg?(?:s|ed|ing)|(?:sambhal|sudhar|jod|badha|dikha|bata|samjha|nipta|chamka)(?:ta|ti|te)(?:\s+hai)?|(?:optimis|optimiz|scal|(?<!high-)profil|benchmark|warehous|streamlin|consolidat|standardiz|standardis|centraliz|centralis|digitiz|digitis|transform|convert|extract|load|ingest|validat|reconcil|audit|document|train|mentor|negotiat|support)(?:e|es|ed|ing|s)?|(?:chala|bana|likh|padh|dekh|suna|sikha|samajh|jaan|le|laa|rakh|khol|bhar|kaat|ghataa|ghata|badhaa|badha|bachaa|utha|gira|rok|bacha|de|bhej|seekh|sikha|padha|laa|pakad|dhundh|dhoondh|khoj|jaanch|parkh|chalaa|banaa|likha|jaanta|karta|leta)-?(?:ta|ti|te)(?:\s+(?:hai|hain))?|(?:lata|lati|tolta|naapta|ginta|kaatta|jaanta|karta|karti|leta|rakhta|bharta|rokta)(?:\s+(?:hai|hain))?|(?!maangte|mangte|poochte|lagta|dhoondte|karte|karti|karta)[a-z]{3,}(?:ta|ti|te)\s+(?:hai|hain)\s+[a-z]+|(?!lagata|maangta|mangta|poochta)[a-z]{3,}(?:ata|ati|ate)\s+(?:hai|hain)\s+[a-z]+)\b/i
// R37-fix10 work-object family aur: tables/views/
// notebooks/visuals/functions/procedures bhi wahi asal
// kaam object hai (banaye/likhi/chalaye/banata hai)
// R37-fix11 work-object family aur: macros/datasets/
// APIs/endpoints/indexes/schemas/triggers bhi wahi asal
// kaam object hai (bana raha/banaye generic dono order)
// R37-fix12 work-object family aur: services/
// integrations/tasks/connectors/bots/databases/alerts
// bhi wahi asal kaam object hai (bana liye/kar diye
// generic dono order proof hai)
const WORK_OBJECT37_RE = /\b(?:grant|share|clone|snapshot|restore|role|schema|database|files?|documents?|events?|server|servers|team|juniors?|data|code|cheez|warehouse|record|form|error|bug|pattern|quality|impact|rows|performance|kaam|backup|logs|dashboard|time|cost|profit|issue|latency|fraud|leakage|ticket|revenue|pipeline|insights?|metrics?|insights?|analysis|pipelines?|dashboards?|reports?|etl|models?|workflows?|systems?|jobs?|quer(?:y|ies)|scripts?|charts?|automations?|tables?|views?|notebooks?|visuals?|functions?|procedures?|macros?|datasets?|apis?|endpoints?|index(?:es)?|schemas?|triggers?|services?|integrations?|tasks?|connectors?|bots?|databases?|alerts?|forecasts?|duplicates?)\b/i
function clauseIsNonProof(clause) {
  // R37-fix17 EK shared script-fold corpus par bhi
  // hai: Devanagari popularity/place (mashhoor hai/
  // har block mein hai/ki prasiddhi hai/har mandal
  // mein hai) wahi Roman weak predicate hai, work
  // rescue/negated-work wahi guard hai
  let c = ` ${foldScript41(clause).toLowerCase().replace(/(taa|tii|tee)(?=\s+(?:hai|hain)\b)/g,'ta').replace(/aa(ta|ti|te)(?=\s+(?:hai|hain)\b)/g,'a$1')} `
  // Hamesha-safe constructions pehle hatao taaki negation test FP na kare
  // R37-fix29 corpus weak generic hai: kamzor/weak/
  // basic aata, dekha dekha/mast lagta, recruiters/
  // companies/log demand/dhoondte, dhoondha ja raha,
  // college padhaya, khabar/jaankari/samajh aata,
  // certification/explore/dekhna/samajhna/jaanna
  // karna-hai intent proof nahi hai; work rescue
  // (asal kaam) held hai neeche
  c = c.replace(/([a-z])\d+\b/g, '$1')
    .replace(/\bjubaan\b/g, 'zubaan')
    .replace(/\bbajavard\b/g, 'bazward')
  // R37-fix38 corpus weak aur generic hai: notes
  // banaye/bookmark kiya/playlist mein/seekhne ki
  // list/company sikha degi/video dekha (Devanagari
  // fold samet)/agle saal seekhunga proof nahi hai;
  // rescue scans/imputes/backtests WORK_VERB mein hai
  if (/\bnotes?\s+(?:banaye|banaya|banayi)\b/.test(c) ||
      /\bbookmark\s+(?:kiya|ki|kiye)\b/.test(c) ||
      /\bplaylist\s+mein\b/.test(c) ||
      /\bseekhne\s+ki\s+list\b/.test(c) ||
      /\bcompany\b[^,]{0,30}\bsikha\s+(?:degi|dega)\b/.test(c) ||
      /\b(?:video|veedeeyo|vidiyo|veediyo)\s+(?:dekha|dekhaa|dekhi|dekhe)\b/.test(c) ||
      /\b(?:agle|agla)\s+saal\b[^,]{0,30}\bseekh/.test(c)) return true
  // R37-fix39 corpus weak aur generic hai: interview
  // questions padhe, sirf demo/poster dekha, blog
  // padha, install kiya khola nahi, account hai
  // login nahi, team ke dusre bande ko aata, demo
  // dekha khud chalaya nahi (Devanagari fold samet)
  // proof nahi hai; asal kaam rescue held hai
  if (!/\b(built|developed|delivered|created|automated|shipped|banaya|banaye)\b/.test(c) &&
      (/\binterview\s+questions?\s+(?:padhe|padha|padhi)\b/.test(c) ||
       /\bsirf\s+(?:demo|poster)\s+(?:dekha|dekhaa|dekhi)\b/.test(c) ||
       /\bposter\s+(?:dekha|dekhaa|dekhi)\b/.test(c) ||
       /\bblog\s+(?:padha|padhaa|padhi|padhe)\b/.test(c) ||
       /\bkhola\s+nahi\b/.test(c) ||
       /\blogin\s+nahi\b/.test(c) ||
       /\b(?:dusre|doosre|doosare|dusra)\s+(?:bande|banda|bandi)\s+ko\s+(?:aata|ata)\b/.test(c) ||
       /\bkhud\s+chalaya\s+nahi\b/.test(c) ||
       /\bdemo\s+(?:dekha|dekhaa|dekhi)\b/.test(c) ||
       /\binstall\s+(?:kiya|ki|kiye)\s+tha\b/.test(c) ||
       /\baccount\s+hai\b/.test(c) ||
       // R37-fix40 corpus weak aur generic hai: book
       // kharidi padhi nahi, playlist save, reel/
       // broshur dekha-padha, certificate practice
       // nahi, exam pass use nahi, senior chalaya
       // sirf dekha, documentation skim proof nahi
       /\bbook\s+kharidi\b/.test(c) ||
       /\bpadhi\s+nahi\b/.test(c) ||
       /\bplaylist\s+save\b/.test(c) ||
       /\b(?:reel|broshur|broshar|brochure)\s+(?:dekha|dekhaa|dekhi|padha|padhaa|padhi)\b/.test(c) ||
       /\bpractice\s+nahi\b/.test(c) ||
       /\buse\s+nahi\s+kiya\b/.test(c) ||
       /\b(?:senior|seeniyar)\s+ne\s+(?:chalaya|chalaayaa)\b/.test(c) ||
       /\bsirf\s+(?:dekha|dekhaa)\b/.test(c) ||
       /\bdocumentation\s+skim\b/.test(c) ||
       // R37-fix41 corpus weak: textbook chapter
       // skip kiya, bookmark kiya padha nahi
       // (Devanagari bukamaark/padhaa fold samet)
       // proof nahi hai; rescue embeds/embedded/
       // ran/made/backup liya WORK_VERB mein hai
        // R37-fix42 corpus weak aur generic hai:
        // conference bag mila, install-uninstall,
        // download-delete, video save dekha nahi,
        // certificate frame seekha nahi, kitaab
        // khareedee padhee nahi (Devanagari fold)
        // proof nahi hai; rescue held hai
        /\bconference\s+bag\b/.test(c) ||
        /\binstall\b[^,]{0,30}\buninstall\b/.test(c) ||
        /\bdownload\b[^,]{0,30}\bdelete\b/.test(c) ||
        /\bvideo\s+save\b/.test(c) ||
        /\bcertificate\s+frame\b/.test(c) ||
        /\b(?:kitaab|kitab|book)\b[^,]{0,20}\b(?:kharidi|khareedee|khareedi|kharida)\b/.test(c) ||
        /\b(?:dekha|dekhi|seekha|seekhi)\s+nahi\b/.test(c) ||
        // R37-fix43 corpus weak aur generic hai:
        // keychain/cap/notebook/pen/diary/badge mila-
        // mili (merchandise proof nahi), pehni/kholi/
        // likha/lagaya nahi, diary/notebook/whiteboard
        // likha dekha, blog skim, screenshot liya/
        // dekha, banner selfie (Devanagari fold
        // skreenashot/notabuk/daayaree samet)
        /\b(?:keychain|keyring|umbrella|chhata|chhaataa|laptop\s+bag|backpack|baikapaik|baikapaek|suitcase\s+tag|calendar|invite|email|reminder|notification|update|newsletter|kaip|cap|notebook|pen|diary|badge|baij|notabuk|daayaree|sticker|stikara|stikar|mug|maga|mag|tshirt|hoodie|bottle|sleeve|mousepad|mouse\s+pad|desk\s+calendar|wall\s+clock|tote\s+bag|wrist\s+band|lanyard|visiting\s+card|magnet|poster|water\s+bottle|laptop\s+sleeve|gloves|socks|scarf|jacket|jaiket|shoes|watch|sunglasses|headphones|charger|cable|adapter|lunch\s+box|tiffin|flask|thermos|raincoat|chappal|towel|bedsheet|pillow\s+cover|doormat|photo\s+frame|parcel|courier|gift|topee|topi)\b[^,]{0,20}\b(?:mila|mili|mile|aaya|aayaa|aayi)\b/.test(c) ||
        /\b(?:chipkaya|chipkaaya|chipakaayaa|chipakaaya)\s+nahi\b/.test(c) ||
        /\bhackathon\b[^.!?]{0,40}\bcode\s+nahi\b/.test(c) ||
        /\bstar\b[^.!?]{0,40}\bclone\s+nahi\b/.test(c) ||
        /\binstall\b[^.!?]{0,40}\bchalaya\s+nahi\b/.test(c) ||
        /\blicense\b[^.!?]{0,40}\bactivate\s+nahi\b/.test(c) ||
        /\b(?:pehni|pahani|pahanee|pehna|pehne|pehnaa|kholi|kholee|khola|kholaa|khole|likha|likhaa|lagaya|lagaye|lagayi|lagaae|tanga|tangi|gaya|gayi|padha|padhi|dekha|dekhi|chalaya|chalayi)\s+nahi\b/.test(c) ||
        // R37-fix45 received-not-used generic hai:
        // invite/email/reminder/notification/update
        // aaya, gaya/khola/padha/dekha nahi proof nahi
        /\b(?:invite|email|reminder|notification|update|changelog|newsletter|brochure|pamphlet)\b[^.!?]{0,25}\b(?:aaya|aayaa|aayi|mila|mili)\b[^.!?]{0,25}\b(?:gaya|gayi|khola|kholaa|kholi|padha|padhi|dekha|dekhi)\s+nahi\b/.test(c) ||
        /\b(?:diary|notebook|whiteboard|notabuk|daayaree)\b[^,]{0,25}\b(?:likha|likhaa)\b[^,]{0,15}\b(?:dekha|dekhaa)\b/.test(c) ||
        /\bblog\s+skim\b/.test(c) ||
        /\b(?:screenshot|skreenashot)\s+(?:liya|li|dekha|dekhaa|dekhi)\b/.test(c) ||
        /\bbanner\b[^,]{0,20}\bselfie\b/.test(c) ||
        /\bselfie\s+(?:li|liya)\b/.test(c) ||
        /\btextbook\b[^,]{0,30}\bskip\b/.test(c) ||
       /\b(?:bookmark|bukamaark)\b/.test(c) ||
       /\bpadh\w*\s+nahi\b/.test(c))) return true
  if (/\b(?:kamzor|weak|basic)\b[^,]{0,20}\b(?:aata|aati|hai)\b/.test(c) ||
      /\bdekha\s+dekha\s+lagta\b/.test(c) ||
      /\b(?:recruiters?|companies|company|log|employers?|hiring\s+managers?)\b[^,]{0,40}\b(?:dhoondte|dhoondti|dhoondhta|demand|maangte|mangte|chahte)\b/.test(c) ||
      /\bdhoondha\s+ja\s+raha\b/.test(c) ||
      /\bcollege\s+mein\b[^,]{0,30}\bpadhaya\b/.test(c) ||
      /\b(?:khabar|jaankari|jankari)\s+hai\b/.test(c) ||
      /\bsamajh\s+aata\s+hai\b/.test(c) ||
      /\b(?:certification|explore|dekhna|samajhna|jaanna|haath\s+aazmana)\b[^,]{0,20}\b(?:karna|hai)\b/.test(c) ||
      /\bmast\s+lagta\s+hai\b/.test(c) ||
      /\bseekhne\s+ke\s+liye\b/.test(c) ||
      /\bdummy\s+project\b/.test(c) ||
      /\b(?:sab|sabhi|har|log|recruiters?|companies)\b[^,]{0,40}\b(?:maangte|mangte|poochte|puchhte|demand\s+karte)\b/.test(c) ||
      /\b[a-z]+\s+lagta\s+hai\b/.test(c) && !WORK_VERB37_RE.test(c)) return true
  // R37-fix32 corpus weak family poori hai: training
  // le raha, company/team adopt-evaluate kar rahi,
  // bina X ke kaam chalta hai negation, office/company
  // mein chalta hai attribution — dusre ka/future ka/
  // seekhne ka istemal proof nahi hai; asal built
  // kaam wala clause rescue held hai neeche
  if (!/\b(built|developed|delivered|created|automated|shipped|banaya|banaye)\b/.test(c) &&
      (/\b(?:training|course)\s+le\s+(?:raha|rahi|rahe)\b/.test(c) ||
       /\bki\s+training\b[^,]{0,30}\b(?:le\s+(?:raha|rahi)|chal\s+(?:rahi|raha))\b/.test(c) ||
       /\b(?:company|team|organization|organisation|employer|department)\b[^,]{0,40}\b(?:adopt|evaluate|assess|trial)\b[^,]{0,20}\bkar\s+(?:raha|rahi|rahe)\b/.test(c) ||
       /\bbina\b[^,]{0,40}\bke\s+kaam\s+(?:chalta|chalti|chal\s+raha|chal\s+rahi|ho\s+jata)\b/.test(c) ||
       /\b(?:office|company|team|department|org)\s+mein\b[^,]{0,40}\b(?:chalta|chalti|chal\s+raha|chal\s+rahi)\b/.test(c))) return true
  // R37-fix33 corpus weak family poori hai: team try
  // kar rahi, manager lane ki baat kar raha, company
  // shift/laane wali-soch rahi, bina X kaam ho jata,
  // curious hu, par haath saaf karna hai — dusre ka/
  // future ka/seekhne ka istemal proof nahi hai;
  // asal built kaam rescue held hai
  if (!/\b(built|developed|delivered|created|automated|shipped|banaya|banaye)\b/.test(c) &&
      (/\b(?:team|company|manager|organization|organisation|employer|department)\b[^,]{0,50}\b(?:try|lane|laane|shift|soch)\b[^,]{0,30}\b(?:kar\s+(?:raha|rahi|rahe)|ki\s+baat|hone\s+(?:wali|wala)|wali\s+hai|wala\s+hai|rahi\s+hai|raha\s+hai)\b/.test(c) ||
       /\bbina\b[^,]{0,40}\bkaam\s+ho\s+jata\b/.test(c) ||
       /\bcurious\s+(?:hu|hoon|hai)\b/.test(c) ||
       /\bhaath\s+saaf\s+karna\s+hai\b/.test(c) ||
       // R37-fix34 corpus weak family poori hai: team
       // dekh rahi hai, kaam shuru hone wala hai,
       // vendor/client handle karta hai, mein haath
       // tang hai — dusre ka/future ka/kamzor istemal
       // proof nahi hai, asal built rescue held hai
       /\b(?:team|company|manager|organization|organisation|employer|department)\b[^,]{0,50}\bdekh\s+(?:raha|rahi|rahe)\b/.test(c) ||
       /\bshuru\s+hone\s+(?:wala|wali)\s+hai\b/.test(c) ||
       /\b(?:vendor|client|manager|dost|senior|team|company)\b[^,]{0,50}\b(?:handle|use)\s+(?:karta|karti|karte)\s+hai\b/.test(c) ||
       /\bhaath\s+tang\s+hai\b/.test(c) ||
       // R37-fix35 corpus weak generic hai: training
       // chal rahi, manager/company consider-pilot-test
       // kar raha, vendor sambhalta-manage karta, dusri/
       // outsourcing team dekhti, mein kaccha hu, adopt
       // karne ki soch/lane ka vichar, videos dekhta hu,
       // required hai, ke bina report ban jati hai,
       // exam dene wala hu, par nazar hai, kaam milne
       // wala hai, seekhne ka iraada, agle quarter mein
       // aayega — dusre ka/future ka/kamzor istemal
       // proof nahi hai, asal built rescue held hai
       /\btraining\b[^,]{0,30}\bchal\s+(?:rahi|raha|rahe)\b/.test(c) ||
       /\b(?:manager|company|team|organization|organisation|employer|department)\b[^,]{0,50}\b(?:consider|pilot|test|evaluate|adopt)\b[^,]{0,30}\bkar\s+(?:raha|rahi|rahe)\b/.test(c) ||
       /\b(?:vendor|client|manager|dost|senior)\b[^,]{0,50}\b(?:sambhalta|sambhalti|manage\s+(?:karta|karti)|dekhta|dekhti|handle\s+(?:karta|karti))\b/.test(c) ||
       /\b(?:dusri|doosri|outsourcing|other)\s+team\b[^,]{0,40}\b(?:dekhti|dekhta|dekh\s+(?:rahi|raha)|sambhalti|sambhalta)\b/.test(c) ||
       /\bmein\s+kaccha\s+(?:hu|hoon|hai)\b/.test(c) ||
       /\bkaccha\s+(?:hu|hoon|hai)\b/.test(c) ||
       /\b(?:adopt|lane|laane|shift)\b[^,]{0,30}\b(?:soch|vichar|iraada|irada|plan)\b/.test(c) ||
       /\b(?:soch|vichar|iraada|irada)\s+hai\b/.test(c) ||
       /\bvideos?\s+(?:dekhta|dekhti|dekha|dekhi)\b/.test(c) ||
       /\brequired\s+hai\b/.test(c) ||
       /\bke\s+bina\b[^,]{0,40}\bban\s+(?:jati|jata|jati\s+hai|jata\s+hai)\b/.test(c) ||
       /\bexam\s+dene\s+(?:wala|wali)\s+(?:hu|hoon|hai)\b/.test(c) ||
       /\bpar\s+nazar\s+hai\b/.test(c) ||
       /\bkaam\s+milne\s+(?:wala|wali)\s+hai\b/.test(c) ||
       /\bseekhne\s+ka\s+(?:iraada|irada|plan|soch)\b/.test(c) ||
       /\b(?:agle|agla|next)\s+(?:quarter|mahine|month|saal|year)\b[^,]{0,30}\b(?:aayega|aayegi|aane\s+(?:wala|wali))\b/.test(c) ||
       // R37-fix36 corpus weak aur poora hai: mein weak
       // hu, dusri team mein test/consider ho raha,
       // consider ho raha hai, try karne ka socha hai,
       // gap/missing hai profile-resume mein, team lead
       // expert hai, se parichit hu, kabhi kabhi touch
       // kiya, par nazar rakhi hai, bina kaam chal jata
       // hai, certificate kar raha hu, required skill
       // hai, par kaam karne ka mauka milega — kamzor/
       // dusre ka/future ka istemal proof nahi hai,
       // asal built rescue held hai. Rescue verb
       // checkpoints/buffers/federates/pseudonymizes/
       // redacts/prefetches/invalidates/flattens-
       // flattened-flattening WORK_VERB mein hai
       /\bweak\s+(?:hu|hoon|hai)\b/.test(c) ||
       /\b(?:dusri|doosri|other)\s+team\s+mein\b/.test(c) ||
       /\b(?:test|consider|pilot|trial)\s+ho\s+(?:raha|rahi|rahe)\b/.test(c) ||
       /\btry\s+karne\s+ka\s+socha\b/.test(c) ||
       /\b(?:gap|missing)\s+hai\b[^,]{0,30}\b(?:profile|resume)\s+mein\b/.test(c) ||
       /\b(?:team\s+lead|manager|senior|dost|vendor)\b[^,]{0,30}\bexpert\s+hai\b/.test(c) ||
       /\bse\s+parichit\s+(?:hu|hoon|hai)\b/.test(c) ||
       /\bkabhi\s+kabhi\s+touch\s+kiya\b/.test(c) ||
       /\bpar\s+nazar\s+rakhi\s+hai\b/.test(c) ||
       /\bbina\b[^,]{0,40}\bkaam\s+chal\s+(?:jata|jati)\b/.test(c) ||
       /\bcertificate\s+kar\s+(?:raha|rahi)\b/.test(c) ||
       /\brequired\s+skill\s+hai\b/.test(c) ||
       /\bkaam\s+karne\s+ka\s+mauka\s+milega\b/.test(c) ||
       // R37-fix37 corpus weak aur generic hai: agle
       // project aayega, confidence nahi, gap area,
       // dost ko aata, company mein use hota,
       // certificate lene ka socha, naya hu, seekh raha
       // (Devanagari fold seekh rahaa/roman/koshish),
       // expert banna, seekh liya to apply, dummy
       // project, subject tha college, team mein koi
       // aur, manager ko aata mujhe nahi, zaroorat nahi
       // padi, aata hi nahi, seekhne ka man/vichaar/
       // sankalp/lakshya/target/objective/aim/mission/
       // vision/sapna/khwab/armaan/tamanna — kamzor/
       // dusre ka/future ka istemal proof nahi hai,
       // asal built rescue held hai. Rescue verb
       // denormalizes/decompresses/emits/proxies/backs/
       // fetches/serves/powers/drives/enables/unpivots/
       // memoizes/parallelizes/vectorizes/interprets/
       // deidentifies/watermarks/releases/rolls/
       // uninstalls/downgrades/reverts/rollbacks/
       // commits/pushes/pulls/clones/forks/branches/
       // tags/labels/marks/notes/comments/rejects/
       // rebases/cherry-picks/stashes/resets/bisects/
       // blames/diffs/applies/checks/formats/lints/
       // restructures/reorganizes/renames/moves/copies/
       // reads/selects/searches/unions/intersects/
       // excepts/limits/offsets/paginates/cursors
       // WORK_VERB mein hai
       /\b(?:agle|agla|next)\s+project\b[^,]{0,30}\b(?:aayega|aayegi|milega)\b/.test(c) ||
       /\bconfidence\s+nahi\b/.test(c) ||
       /\bgap\s+area\b/.test(c) ||
       /\b(?:dost|manager|senior|team\s+lead)\s+ko\s+(?:aata|ata)\b/.test(c) ||
       /\bcompany\s+mein\s+use\s+hota\b/.test(c) ||
       /\bcertificate\s+lene\s+ka\s+socha\b/.test(c) ||
       /\bnaya\s+(?:hu|hoon|hai)\b/.test(c) ||
       /\bseekh\s+(?:raha|rahaa|rahi|rahe)\b/.test(c) ||
       /\bseekhne\s+ki\s+koshish\b/.test(c) ||
       /\bexpert\s+banna\b/.test(c) ||
       /\bseekh\s+liya\s+to\s+apply\b/.test(c) ||
       /\bdummy\s+project\b/.test(c) ||
       /\bsubject\s+tha\b[^,]{0,30}\bcollege\b/.test(c) ||
       /\bteam\s+mein\s+koi\s+aur\b/.test(c) ||
       /\bmujhe\s+nahi\b/.test(c) ||
       /\bzaroorat\s+nahi\s+padi\b/.test(c) ||
       /\b(?:aata|ata)\s+hi\s+nahi\b/.test(c) ||
       /\bseekhne\s+(?:ka|ki)\s+(?:man|vichaar|vichar|sankalp|lakshya|target|objective|aim|mission|vision|sapna|khwab|armaan|tamanna)\b/.test(c))) return true
  if (/\bnot only\b.*\bbut also\b/.test(c)) return false
  c = c.replace(/\b(machine|deep)\s+learning\b/g, ' ')
    .replace(/\blearning\s+and\s+development\b/g, ' ')
    .replace(/\bno[- ]code\b/g, ' ')
    .replace(/\blearning\s+(dashboards?|reports?|models?|pipelines?|workflows?|systems?|tools?)\s+(in|with|using)\b/g, ' building $1 $2 ')
  // Round-12 FP asal istemal safe: limited/minimal downtime, basic
  // dashboards built, reading/watched reports using tool, interest
  // rate, interest ke saath asal built/developed kaam.
  // R37-fix3 negation built proof nahi hai: built/banaya/
  // use kiya/delivered + nahi/not/never (dono order) negated
  // proof verb hai, FP built guard use proof nahi manega;
  // JD tha weak attribution neeche hai
  // R37-fix10 negated work-verb morphology generic: likhi/
  // chalaye/banata hai + nahi bina comma bhi negated kaam
  // hai, proof nahi (queries likhi nahi / scripts chalaye
  // nahi ek hi clause mein weak hai)
  if (/\bno\s+(?:\w+\s+){0,2}?(?:dashboards?|reports?|pipelines?|models?|workflows?|systems?|jobs?|queries|scripts?|charts?|tables?|alerts?)\s+(?:built|created|developed|designed|automated|delivered|banaye|banaya)\b/.test(c)) return true
  if (/\bbina\b[^,]{0,40}\b(?:banaye|banaya|likhe|likha|kiye|kiya|diye|diya|bheje|bheja|laye|laya)\b/.test(c) || /\b(?:banaye|likhe|kiye|diye|bheje)\s+bina\b/.test(c)) return true
  if ((WORK_VERB37_RE.test(c) && /\b(?:nahi+n?|not|never)\b/.test(c) &&
      Math.abs(c.search(WORK_VERB37_RE) - c.search(/\b(?:nahi+n?|not|never)\b/)) <= 40)) return true
  c = c.replace(/\binterest\s+rate\b/g, 'rate')
  if (/\b(limited|minimal|zero|no)\s+(downtime|errors?|delay|defects?|interruptions?)\b/.test(c) &&
      /\b(using|with|in)\b/.test(c)) return false
  if (/\bbasic\s+(dashboards?|reports?|models?|pipelines?|workflows?)\s+(built|created|developed|designed|automated)\b/.test(c)) return false
  // Round-13 FP asal istemal safe: basics used to build, concepts
  // applied, knowledge applied, YouTube analytics built — ye proof hai
  if (/\bbasics?\b[^,]{0,50}\b(used to build|applied to|applied in|building)\b/.test(c)) return false
  if (/\bconcepts?\b[^,]{0,50}\bapplied\b/.test(c) || /\bapplied\b[^,]{0,50}\bconcepts?\b/.test(c)) return false
  if (/\bknowledge\b[^,]{0,40}\bapplied\b/.test(c)) return false
  if (/\byoutube\s+(analytics|dashboards?|reports?)\b[^,]{0,50}\b(built|created|developed|automated|designed)\b/.test(c) ||
      /\b(built|created|developed|automated)\b[^,]{0,50}\byoutube\s+(analytics|dashboards?|reports?)\b/.test(c)) return false
  if (/\b(reading|watched|watching)\b[^,]{0,60}\b(reports?|dashboards?|data|metrics)\b[^,]{0,60}\b(using|with)\s+[a-z]/.test(c)) return false
  // Round-14 FP asal istemal safe: Basic <tool> dashboards built,
  // Googled errors while building — ye proof hai
  if (/\bbasic\s+[a-z][a-z0-9+#.]*\s+(dashboards?|reports?|models?|pipelines?|workflows?)\s+(built|created|developed|designed|automated)\b/.test(c)) return false
  if (/\bgoogled\b[^,]{0,60}\bwhile\s+(building|developing|debugging|creating|automating)\b/.test(c)) return false
  if (/\b(fundamentals|theory)\b[^,]{0,40}\bapplied\b/.test(c)) return false
  // Round-31 attribution mentor-FP se pehle: mentor/bhai/senior
  // ne sikhaya-dikhaya tha dusre ka kaam hai, proof nahi
  if (/\b(bhai|senior|dost|manager|teammate|colleague|friend|boss|mentor|trainer|coach|cousin|chacha|mama|bhaiya|didi|behen|relative|rishtedaar)\s+ne\s+(sikhaya|sikhayi|dikhaya|dikhayi|bataya|samjhaya)\b/.test(c)) return true
  // Round-35 mentor dhundh raha intent proof nahi (mentor FP se pehle)
  if (/\bmentor\s+(dhundh|dhoondh|khoj|chahiye|looking|searching)\b/.test(c)) return true
  // Round-17 FP asal proof: Snowflake trainer/instructor/mentor,
  // self-learning ke saath building/developing kaam
  if (/\b(trainer|instructor|mentor|coach)\b[^,]{0,40}\b(for|in|on)\s+[a-z]/.test(c) ||
      /\b[a-z][a-z0-9+#.]*\s+(trainer|instructor|mentor|coach)\b/.test(c)) return false
  if (/\bself[- ]learning\b[^,]{0,60}\b(building|developing|creating|automating|shipping|delivering)\b/.test(c)) return false
  if (/\binterest(?:ed)?\b[^,]{0,60}\b(built|developed|delivered|created|automated|shipped)\b/.test(c)) return false
  // Round-20 corpus clauses: attended demo/read docs/job requires/
  // team-lead-others/desired employer/company adopted/stack/pipelines/
  // mentorship/guided/coached/blog-newsletter-follow/articles/roadmap/
  // side/will migrate/evaluated — dusre ka ya future ka istemal proof
  // nahi hai. FP: personal/my-team built, led/coached team, migrated.
  if (/\bpersonal\b[^,]{0,50}\b(built|developed|created|automated|shipped)\b[^,]{0,50}\b(using|with|in)\b/.test(c)) return false
  if (/\bmy team\b[^,]{0,40}\b(built|developed|delivered|created|automated|shipped)\b/.test(c)) return false
  if (/\b(attended|attending|joined|watched)\b[^,]{0,40}\b(demo|webinar|session|talk)\b/.test(c) &&
      !/\b(led|hosted|presented|delivered|built|developed)\b[^,]{0,50}\b(using|with|in)\b/.test(c)) return true
  if (/\bread(?:ing)?\b[^,]{0,40}\b(docs|documentation|articles?|blog|newsletter)\b/.test(c) ||
      /\b(follow|following|subscribed to|subscribe to)\b[^,]{0,50}\b(blog|newsletter|articles?|channel)\b/.test(c) ||
      /\b(blog|newsletter|articles?)\b[^,]{0,40}\b(about|on|for)\s+[a-z]/.test(c) &&
      !/\b(wrote|writing|authored|published|led|built|developed)\b/.test(c)) return true
  if (/\b(job|role|jd|position|employer|company)\s+(requires|required|needs|wants)\b/.test(c) ||
      /\b(desired|dream|target)\s+(employer|company|role|job)\b/.test(c)) return true
  if (/\b(team lead|tech lead|manager|colleagues?|others|team members?|teammates?)\b[^,]{0,40}\b(use|uses|used|using|built|builds|works with|worked with)\b/.test(c) &&
      !/\b(led|leading|managed|my team|i\s)\b/.test(c)) return true
  if (/\b(company|organization|organisation|team|employer)\s+(adopted|adoption|stack|pipelines?|uses|used|using)\b/.test(c) &&
      !/\b(led|leading|managed|my team|built|developed)\b[^,]{0,50}\b(using|with|in|adoption)\b/.test(c)) return true
  if (/\b(company|team|org(?:anization)?)\s+(tech\s+)?stack\b/.test(c) ||
      /\bstack\s+(at|in)\s+(the\s+)?(company|team)\b/.test(c)) return true
  if (/\b(team|company)\s+pipelines?\b[^,]{0,40}\b(run|runs|use|uses|using|on)\b/.test(c) &&
      !/\b(led|built|developed|my team)\b/.test(c)) return true
  if (/\b(mentorship|mentored|guided|guidance|coached|coaching)\b[^,]{0,40}\b(in|on|by|for)\s+[a-z]/.test(c) &&
      !/\b(mentored|coached|guided|led|taught|trained)\s+(the\s+)?(team|others|engineers?|analysts?|developers?)\b/.test(c)) return true
  if (/\broadmap\b/.test(c) &&
      !/\b(built|developed|delivered|led)\b[^,]{0,50}\b(using|with|in)\b/.test(c)) return true
  if (/\bside\s+(interest|learning|study|practice)\b/.test(c) ||
      /\bon the side\b[^,]{0,40}\b(learning|exploring|studying)\b/.test(c)) return true
  if (/\b(will|going to|plans? to|planning to)\s+(migrate|move|adopt|switch|use|learn)\b/.test(c) ||
      /\bmigrating to\b[^,]{0,40}\b(next|soon|quarter|month|year)\b/.test(c)) return true
  if (/\b(evaluated|evaluating|evaluation of|assessed|assessment of|trialled|trialed)\b/.test(c) &&
      !/\b(built|developed|delivered|created|automated|shipped|migrated)\b[^,]{0,50}\b(using|with|in|to)\b/.test(c)) return true
  // Round-22 corpus banner/awaiting/evidence none/Hinglish seekhna/
  // interview/community/interest/pasand: banner par likha, awaiting
  // certification, no evidence, seekhna hai/raha, interview ke liye,
  // community member, interest/pasand hai — proof nahi (asal built
  // kaam FP safe)
  if (!/\b(built|developed|delivered|created|automated|shipped|led)\b[^,]{0,50}\b(using|with|in)\b/.test(c)) {
    if (/\b(banner|cover)\b/.test(c) && /\b(on|in|likha|written|text|tagline)\b/.test(c)) return true
    if (/\bawaiting\b/.test(c)) return true
    if (/\b(no|none|zero|without)\s+evidence\b|\bevidence\s*:\s*(none|no|nil)\b/.test(c)) return true
    if (/\b(seekhna|seekh\s+raha|seekh\s+rahi|seekhna\s+hai|sikhna|pasand|interest\s+hai|dilchaspi|shauk)\b/.test(c)) return true
    if (/\binterview\b/.test(c) && /\b(for|ke\s+liye|prepar|padh|poocha|asked|question)\b/.test(c)) return true
    if (/\bcommunity\b/.test(c) && /\b(member|joined|join|discuss|group|mein|follow)\b/.test(c)) return true
    if (/\b(interest|pasand)\b/.test(c) && !/\binterest\s+rate\b/.test(c)) return true
    // Round-23 corpus Hinglish nahi aata/experience nahi/kaam nahi/
    // use nahi/sikh/exposed demo: 'Snowflake nahi aata', 'experience
    // nahi hai', 'kaam nahi kiya', 'use nahi kiya', 'sikh raha hu',
    // 'demo mein exposed hua' — proof nahi (asal built-using upar
    // FP guard mein bacha hai, sikhaya=taught proof rahega)
    if (/\bnahi+n?\s+(aata|aati|aate)\b|\b(aata|aati)\s+nahi+n?\b/.test(c)) return true
    if (/\bexperience\s+nahi+n?\b|\bnahi+n?\s+hai\s+experience\b/.test(c)) return true
    if (/\bkaam\s+nahi+n?\b|\bnahi+n?\s+(kiya|kari|kiye|kara)\b/.test(c)) return true
    if (/\buse\s+nahi+n?\b|\bnahi+n?\s+use\b|\bchalaya\s+nahi+n?\b/.test(c)) return true
    if (/\bsikh\s+(raha|rahi|rahe)\b|\bsikhna\b|\bseekh\s+(raha|rahi|rahe)\b/.test(c)) return true
    if (/\bexposed\b[^,]{0,40}\bdemo\b|\bdemo\b[^,]{0,40}\bexposed\b|\bdemo\s+(mein|me|main)\s+(dekha|exposed)\b/.test(c)) return true
    // Round-24 corpus nahi seekha/chalaya/haath/experience bilkul/
    // seekhne plan/naam suna/haath saaf: 'nahi seekha', 'kabhi
    // chalaya nahi', 'haath nahi hai', 'experience bilkul nahi',
    // 'seekhne ka plan hai', 'naam suna hai', 'haath saaf nahi'
    // proof nahi (asal built-using upar FP guard mein bacha hai)
    if (/\bnahi+n?\s+(seekha|seekhi|sikha|sikhi|chalaya|chalayi)\b|\b(seekha|seekhi|sikha|chalaya)\s+(hi\s+)?nahi+n?\b|\bkabhi\s+(chalaya|use|seekha)\s+nahi+n?\b/.test(c)) return true
    // Round-25 corpus seekhne wala/sirf suna/demo dekha/haath laga
    // nahi/chhua + FP haath saaf positive: 'seekhne wala hai',
    // 'sirf suna hai', 'demo dekha', 'haath laga nahi', 'chhua nahi'
    // proof nahi; 'haath saaf hai' positive proof hai, katega nahi
    if (/\bhaath\s+(nahi+n?|saaf\s+nahi+n?)\b|\bhaath\s+(lagaya|rakha|laga)\s+nahi+n?\b|\bhaath\s+nahi+n?\s+(laga|lagaya|rakha)\b/.test(c)) return true
    if (/\b(seekhne|sikhne|seekhna|sikhna)\s+(wala|wali|wale)\b|\bseekhne\s+wala\s+(hai|hu|hoon)\b/.test(c)) return true
    if (/\bsirf\s+suna\b|\bsuna\s+(hi\s+)?hai\b[^,]{0,20}\bsirf\b|\bsirf\s+naam\s+suna\b/.test(c)) return true
    if (/\bdemo\s+(dekha|dekhi|dekhe)\b|\bdekha\s+hai\s+demo\b|\bsirf\s+demo\s+dekha\b/.test(c)) return true
    if (/\b(chhua|chua|chhooa)\s+(bhi\s+)?nahi+n?\b|\bnahi+n?\s+(chhua|chua)\b|\bkabhi\s+(chhua|chua)\s+nahi+n?\b/.test(c)) return true
    if (/\bexperience\s+bilkul\s+nahi+n?\b|\bbilkul\s+(experience\s+)?nahi+n?\b|\bbilkul\s+zero\b/.test(c)) return true
    if (/\b(seekhne|sikhne|seekhna|sikhna)\s+(ka\s+)?(plan|soch|irada|hai)\b|\bseekhne\s+plan\b/.test(c)) return true
    if (/\bnaam\s+suna\b|\bsirf\s+naam\b|\bsuna\s+hai\b[^,]{0,30}\bnaam\b|\bnaam\s+hi\s+suna\b/.test(c)) return true
    if (/\btouch\s+(nahi+n?\s+kiya|kiya\s+nahi+n?)\b|\bkabhi\s+touch\s+nahi+n?\b/.test(c)) return true
    // Round-26 corpus sirf padha/naam pata/basic pata: 'sirf padha
    // hai', 'naam pata hai', 'basic pata hai' proof nahi hai
    if (/\bsirf\s+(padha|padhi|padhe|naam|basic)\b|\b(padha|padhi)\s+(hi\s+)?hai\b[^,]{0,20}\bsirf\b|\bsirf\b[^,]{0,20}\b(padha|padhi)\b/.test(c)) return true
    if (/\bnaam\s+(hi\s+)?pata\b|\bpata\s+hai\s+naam\b|\bsirf\s+naam\s+pata\b/.test(c)) return true
    if (/\bbasic\s+(hi\s+)?pata\b|\bpata\s+hai\s+basic\b|\bsirf\s+basic\s+pata\b|\bbasics?\s+(hi\s+)?pata\s+hai\b/.test(c)) return true
    // Round-27 corpus bas dekha/basic idea/thoda/documentation/
    // chhua: 'bas dekha hai', 'basic idea hai', 'thoda aata hai',
    // 'documentation padha hai', 'sirf chhua hai' proof nahi hai
    if (/\bbas\s+(dekha|dekhi|padha|padhi|suna|chhua|chua)\b|\b(dekha|dekhi)\s+(hi\s+)?hai\b[^,]{0,20}\bbas\b|\bbas\b[^,]{0,20}\b(dekha|padha|suna|chhua)\b/.test(c)) return true
    if (/\bbasic\s+idea\b|\bidea\s+(hi\s+)?hai\b[^,]{0,20}\bbasic\b|\bsirf\s+(basic\s+)?idea\b/.test(c)) return true
    if (/\bthoda\s+(aata|ata|aati|pata|dekha|padha|suna|chhua|idea|knowledge|experience)\b|\bthoda\s+hi\b|\bsirf\s+thoda\b/.test(c)) return true
    if (/\bdocumentation\s+(padha|padhi|dekha|dekhi|read|followed)\b|\b(padha|dekha|read)\b[^,]{0,30}\bdocumentation\b|\bdocs?\s+(padha|dekha)\b/.test(c)) return true
    if (/\b(sirf|bas|thoda)\s+(chhua|chua|chhooa)\b|\bchhua\s+(hi\s+)?hai\b|\bchhua\s+tha\b/.test(c)) return true
    // Round-28 corpus abhi start/video dekha/hands-on nahi/
    // overview pata/padhai ki/padha hai bas/explore kiya/try
    // kiya ek baar: weak/negation Hinglish generalize — proven
    // sirf asal kaam (built/led using) par, upar FP guard hai
    if (/\b(abhi\s+)?(start|shuru)\s+(kiya|ki|kiye|kar\s+raha|kar\s+rahi|kiya\s+hai)\b|\babhi\s+(start|shuru)\b|\bstart\s+hi\s+kiya\b/.test(c)) return true
    if (/\bvideos?\s+(dekha|dekhi|dekhe|dekh\s+raha|dekh\s+rahi)\b|\b(dekha|dekhi)\b[^,]{0,20}\bvideos?\b|\btutorial\s+video\b/.test(c)) return true
    if (/\bhands[- ]on\s+nahi+n?\b|\bnahi+n?\s+hands[- ]on\b|\bpractical\s+(nahi+n?|experience\s+nahi+n?|kaam\s+nahi+n?)\b|\bhaath\s+se\s+nahi+n?\b/.test(c)) return true
    if (/\boverview\s+(pata|hai|idea|knowledge|samajh)\b|\b(pata|idea)\b[^,]{0,20}\boverview\b|\b(sirf|bas|basic)\s+overview\b/.test(c)) return true
    if (/\bpadhai\s+(ki|kar|kari|kiye|chal\s+rahi|kar\s+raha|kar\s+rahi)\b|\bpadh\s+(raha|rahi|rahe)\b|\bpadhna\s+(hai|padega|shuru)\b/.test(c)) return true
    if (/\b(padha|padhi|dekha|dekhi|suna|chhua|seekha)\s+(hai\s+)?(bas|sirf|thoda)\b/.test(c)) return true
    if (/\bexplore\s+(kiya|ki|kiye|kar\s+raha|kar\s+rahi|karke\s+dekha|kiya\s+tha)\b|\bexploring\s+kiya\b/.test(c)) return true
    if (/\btry\s+(kiya|ki|kiye|karke\s+dekha|kiya\s+tha)\b|\bek\s+baar\s+(try|dekha|chalaya|use|chhua)\b|\b(try|chalaya|dekha)\b[^,]{0,20}\bek\s+baar\b/.test(c)) return true
    // Round-29 weak-claim semantic: suna/thoda-bahut/familiar bas/
    // notes padhe/idea/try karna/dekha-suna/kabhi nahi/account
    // nahi/screenshot/dost attribution/baaki/kachcha/pakka nahi/
    // samajh nahi/ratta/upar-upar + surface/cursory/glance/
    // jhalak/nazar/toyed/poked/adjacent/next-to/backlog/heard
    // — proof nahi (asal built/led using upar FP guard mein hai)
    if (/\bsuna\s+(hai|tha|thi)\b|\bdekha\s+suna\b|\bdost\s+(se\s+suna|use\s+karta|use\s+karti|chalata|chalati)\b|\b(friend|colleague|teammate|another\s+team|other\s+team)\b[^,]{0,40}\b(uses|used|using|built|works|worked)\b/.test(c)) return true
    if (/\bsamajh\s+(aata|ata)\s+hai\b|\bthoda\s+bahut\b|\bfamiliar\s+(hoon|hu|hai)?\s*bas\b|\bbas\s+familiar\b|\bnotes?\s+(padhe|padha|dekhe)\b|\bka\s+idea\s+hai\b|\bidea\s+hi\s+hai\b/.test(c)) return true
    if (/\btry\s+karna\s+hai\b|\bkarna\s+hai\s+try\b|\bkabhi\b[^,]{0,50}\bnahi+n?\b|\baccount\s+(bhi\s+)?nahi+n?\s+hai\b|\bsirf\s+screenshot\b|\bscreenshot\s+(dekha|dekhi)\b/.test(c)) return true
    if (/\baana\s+baaki\b|\bbaaki\s+hai\b|\bmein\s+kachcha\b|\bkachcha\s+(hu|hoon|hai)\b|\babhi\s+pakka\s+nahi+n?\b|\bpakka\s+nahi+n?\b|\bsamajh\s+nahi+n?\s+aaya\b|\brat+ta\s+(mara|maara|lagaya)\b|\bupar\s+upar\s+se\b/.test(c)) return true
    if (/\bsurface[- ]level\b|\bsuperficial\b|\bcursory\b|\bglance\s+(kiya|dekha|mara)\b|\bjhalak\s+(dekhi|dekha)\b|\bek\s+nazar\s+(dekha|dekhi)\b|\btoyed\s+with\b|\bpoked\s+at\b/.test(c)) return true
    if (/[a-z][a-z0-9+#.]*-adjacent\b|\badjacent\s+to\b|\bworked\s+next\s+to\b|\bnext\s+to\s+(the\s+)?team\b|\bheard\s+good\s+things\b|\bin\s+my\s+backlog\b|\bbacklog\s+mein\b/.test(c)) return true
    // Round-30 weak attribution/future/occasional: teammate
    // karta tha / manager ne mention kiya tha / dost ke project
    // mein dekha / try karne wala hu / ek baar khola tha / jaldi
    // try karunga / kabhi kabhi khol leta hu — proof nahi hai
    // (asal built/led using upar FP guard mein bacha hai)
    if (/\b(teammate|manager|dost|friend|colleague|boss|senior|team)\b[^,]{0,40}\b(karta|karti|karte|mention|dekha|project|use|chalata|chalati|bataya|bola)\b/.test(c)) return true
    if (/\btry\s+karne\s+wala\b|\bjaldi\s+try\b|\btry\s+(karunga|karungi|karenge)\b|\bkarne\s+wala\s+(hu|hoon|hai)\b/.test(c)) return true
    if (/\bek\s+baar\s+(khola|kholi|khol)\b|\bkabhi\s+kabhi\s+(khol|khola|dekha|chalaya)\b|\bkhol\s+(leta|leti|lete)\b/.test(c)) return true
    // Round-31 weak attribution/future-intent: bhai/senior ne
    // sikhaya-dikhaya tha, kal se shuru karunga, soch raha hu
    // seekhne ka, next month start karunga, dekhna hai abhi —
    // proof nahi (built/led FP guard upar hai; candidate ne
    // dusron ko sikhaya proof rahega, 'ne sikhaya' attribution
    // dusre vyakti ke saath hi katega)
    if (/\b(bhai|senior|dost|manager|teammate|colleague|friend|boss|mentor|cousin|chacha|mama|bhaiya|didi|behen|relative|rishtedaar)\s+ne\s+(sikhaya|sikhayi|dikhaya|dikhayi|bataya|samjhaya)\b/.test(c)) return true
    if (/\b(kal|next\s+month|agle\s+hafte|agle\s+mahine)\s+se\s+(shuru|start)\b|\b(shuru|start)\s+(karunga|karungi|karoonga|karenge)\b|\bsoch\s+(raha|rahi)\s+(hu|hoon|hai)\b[^,]{0,30}\b(seekhne|sikhne|shuru|start)\b|\bseekhne\s+ka\s+soch\b|\bdekhna\s+hai\s+abhi\b|\babhi\s+dekhna\s+hai\b/.test(c)) return true
    // Round-32 future-intent seekh: agle hafte seekhunga/
    // plan hai seekhne ka/seekhne ki soch/cousin ke laptop
    // dekha/interview-exam ke baad seekh lunga/baad mein
    // seekh lunga — proof nahi (built/led FP guard upar)
    if (/\b(seekhunga|seekhungi|sikhunga|sikhungi|seekh\s+lunga|seekh\s+lungi|seekh\s+lenge)\b|\bplan\s+hai\s+(seekhne|sikhne)\b|\b(seekhne|sikhne)\s+ki\s+soch\b|\bsoch\b[^,]{0,30}\b(seekhne|sikhne)\b|\b(agle\s+hafte|agle\s+mahine|kal|next\s+month)\b[^,]{0,30}\b(seekh|sikh)\w*\b|\b(interview|exam|test|placement)\s+ke\s+baad\b[^,]{0,30}\b(seekh|sikh)\w*\b|\bbaad\s+mein\s+(seekh|sikh)\w*\b/.test(c)) return true
    if (/\b(cousin|dost|bhai|friend|senior|teammate|colleague)\s+ke\s+(laptop|system|computer|pc)\b[^,]{0,30}\b(dekha|dekhi|chalaya|use)\b/.test(c)) return true
    // Round-33 weak corpus generic: docs padhe the, seekhne ki
    // ichha, papa ke laptop dekha, X ne bataya/dikhaya/sikhaya/
    // samjhaya (papa/mummy/teacher/client/dost koi bhi), X mein
    // dekha/padha/suna (video/reel/blog/documentation/docs/
    // youtube koi bhi medium) — proof nahi. FP asal built/led/
    // developed/delivered using, candidate ne dusron ko sikhaya,
    // authored/published blog/documentation, YouTube analytics
    // built upar FP guard mein bacha hai.
    if (/\bdocs?\s+(padhe|padha|padhi|dekhe|dekha)\s+(the|tha|thi|hai)?\b|\bseekhne\s+ki\s+(ichha|iccha|chahat)\b|\b(sikhne|seekhne)\s+ki\s+ichha\b/.test(c)) return true
    if (/\b(papa|mummy|mummy|teacher|client|dost|bhai|behen|didi|bhaiya|senior|manager|teammate|colleague|friend|boss|mentor|cousin|chacha|mama|relative|rishtedaar|pita|mata|guru|ustad|madam|sir)\b[^,]{0,30}\bke\s+(laptop|system|computer|pc)\b[^,]{0,30}\b(dekha|dekhi|chalaya|use)\b/.test(c)) return true
    if (/\b[a-z][a-z0-9+#.]*\s+ne\s+(bataya|batayi|dikhaya|dikhayi|sikhaya|sikhayi|samjhaya|samjhayi|bola|boli)\b/.test(c) &&
        !/\b(built|developed|delivered|created|automated|shipped|led)\b[^,]{0,50}\b(using|with|in)\b/.test(c)) return true
    if (/\b(video|reel|blog|documentation|docs?|youtube|tutorial|course|lesson|article|post|podcast|webinar|session|class|lecture|book|notes?)\b[^,]{0,30}\b(mein|me|main)\s+(dekha|dekhi|padha|padhi|suna|suni|seekha|seekhi)\b/.test(c) &&
        !/\b(authored|published|wrote|writing|taught|teaching|built|developed|delivered|created)\b/.test(c)) return true
    if (/\b[a-z][a-z0-9+#.]*\s+(mein|me|main)\s+(dekha|dekhi|padha|padhi|suna|suni)\b/.test(c) &&
        !/\b(built|developed|delivered|created|automated|shipped|led|authored|published|wrote)\b/.test(c)) return true
    // Round-34 weak attribution generic: papa se seekha/senior
    // se poochha/reel dekhi/blog padha/seekhne ka mann/sikhne
    // ki chahat/mummy phone dekha/docs dekhe/tutorials dekhe/
    // dekhne ka plan/office-college-laptop-computer dekha/
    // linkedin-instagram-facebook-whatsapp-telegram-discord-
    // slack-github-stackoverflow par dekha/medium-substack
    // padha/seekhne ki khwahish/taiyaari/taiyaar hu — proof
    // nahi. FP built/led/authored upar guard mein bacha hai.
    if (/\b(?:seekhne|sikhne|dekhne|padhne)\s+(?:ka|ki)\s+(?:mann|dil|plan|chahat|khwahish|ichha|iccha)\b|\bmann\s+hai\b[^,]{0,30}\b(?:seekhne|sikhne|dekhne)\b|\btaiyaari\b|\btaiyaar\s+(?:hu|hoon|hai)\b/.test(c) &&
        !/\b(built|developed|delivered|created|automated|shipped|led|authored|published|wrote)\b/.test(c)) return true
    if (/\b[a-z][a-z0-9+#.]*\s+se\s+(?:seekha|seekhi|sikha|sikhi|poochha|poochhi|puchha|puchhi|dekha|dekhi|suna|suni)\b/.test(c) &&
        !/\b(built|developed|delivered|created|automated|shipped|led|authored|published|wrote|taught)\b/.test(c)) return true
    if (/\b(?:reel|blog|docs?|documentation|tutorials?|video|article|post|medium|substack|youtube|podcast|notes?)\s+(?:dekha|dekhi|dekhe|padha|padhi|padhe|suna|suni)\b|\b(?:linkedin|instagram|facebook|whatsapp|telegram|discord|slack|github|stackoverflow|medium|substack|youtube|office|college|laptop|computer|phone|mobile)\b[^,]{0,30}?\b(?:par|pe|mein|me|main)?\s*(?:dekha|dekhi|dekhe|padha|padhi|padhe)\b/.test(c) &&
        !/\b(built|developed|delivered|created|automated|shipped|led|authored|published|wrote|taught|teaching)\b/.test(c)) return true
  }
    // Round-35 weak source/intent generic: recruiter ne manga/
    // job post-requirement-syllabus-exam-interview-assignment-
    // class-notes-phone-laptop mein tha-aaya-poochha-padhaya-
    // likha-saved-installed/server par tha/account banaya/
    // sample-story-tweet-thread-price dekha-padha/coupon mila/
    // certificate ka socha/class join karni/mentor dhundh raha/
    // doubt/confusion/mushkil lagta/level se upar/time nahi/
    // tutorials dekhe/mann hai/dekhne ka plan — proof nahi.
    // FP built/led/authored asal kaam guard mein bacha hai.
    if (!/\b(built|developed|delivered|created|automated|shipped|led|authored|published|wrote|taught|teaching)\b/.test(c)) {
      if (/\b[a-z][a-z0-9+#.]*\s+ne\s+(manga|mangi|poochha|poochhi|puchha|puchhi|bola|bataya)\b/.test(c)) return true
      if (/\b(?:job\s+post|requirement|syllabus|exam|interview|assignment|class|notes?|phone|laptop|server|jd|job\s+description|posting|listing|portal|website|app|tool|software|system|computer|mobile)\b[^,]{0,30}?\b(?:mein|me|main|par|pe)\s+(?:tha|thi|the|hai|aaya|aayi|poochha|poochhi|padhaya|padhayi|likha|likhi|saved|installed|dekha|dekhi|padha|padhi|suna|suni)\b/.test(c)) return true
      if (/\baccount\s+(banaya|banayi|bana\s+liya|khola|kholi)\b|\b(?:sample|story|tweet|thread|price|coupon|certificate|demo|example|video|reel|post|blog|article)\s+(?:dekha|dekhi|dekhe|padha|padhi|padhe|mila|mili|socha|sochi)\b|\bcoupon\s+mila\b|\bcertificate\s+ka\s+socha\b/.test(c)) return true
      if (/\bclass\s+join\s+(karni|karna|karne)\b|\bmentor\s+(dhundh|dhoondh|khoj)\s+(raha|rahi)\b|\bdoubt\s+(hai|hota|lagta)\b|\bconfusion\s+(hai|hota|lagta)\b|\bmushkil\s+lagta\b|\blevel\s+se\s+upar\b|\btime\s+nahi+n?\s+(hai|mila|milta)\b|\bmann\s+hai\b|\bdekhne\s+ka\s+plan\b|\bseekhne\s+ka\s+mann\b/.test(c)) return true
      // Round-36 weak source/intent structural: X-ne-<weak
      // verb stem> aur X-mein/par-<weak verb stem> shape —
      // source X generic hai (ad/group/senior/dost koi bhi),
      // verb stem family morphological hai (dekh/dikh/sun/
      // padh/bat/sikh/samjh/share/suggest/mention/forward/
      // post). Prestige/built/led FP guard upar hai.
      if (/\b[a-z][a-z0-9+#.]*\s+ne\s+(?:dekh|dikh|sun|padh|bat|sikh|seekh|samjh|share|suggest|mention|forward|post|bol|mang|poochh|puchh)\w*\b/.test(c)) return true
      if (/\b[a-z][a-z0-9+#.]*\s+(?:mein|me|main|par|pe)\s+(?:dekh|dikh|sun|padh|bat|sikh|seekh|samjh|share|suggest|mention|forward|post|aaya|aayi|mila|mili|tha|thi)\w*\b/.test(c)) return true
      // Round-37 corpus JD/company attribution weak
      // structural: JD/job-post/company/employer/team/
      // manager/client/project source + attribution stem
      // (mein likha/tha/manga/required/demand/chahti/
      // chahiye/list kiya/copy/uthaya/diya tha/se pata
      // chala/dekh ke suna) proof nahi hai. FP built/led
      // asal kaam upar guard mein bacha hai (Built
      // Snowflake pipelines at SampleCo proof rahega).
      // R37-fix attribution weak generic: source family
      // (team/manager/client/recruiter/market/role/job ad/
      // interview/JD/posting) x attribution verb stem family
      // (wanted/mentioned/demanded/asked/listed/expected/
      // manga/poochha/bola) kisi bhi order mein proof nahi
      // hai; seekhne ko bola instruction attribution bhi weak
      // hai. Built/banaye FP guard upar hai.
      // R37-fix2 attribution morphology generic: source
      // plural/agent roop (recruiters/companies/interviewer/
      // panel/leadership) + naukri/bharti/job spec/trend
      // source, verb stem roop (maangte/chahti/demanded/
      // asked/expected/listed/isliye likha) — source x
      // attribution shape hai, built/banaye FP guard held
      const src37 = /\b(?:jd|job\s+description|job\s+post|job\s+ad|job\s+spec|spec|posting|vacancy|opening|position|role|description|requirement|requirements|compan(?:y|ies)|employers?|teams?|managers?|clients?|projects?|kaam|hiring|advertisement|advert|skills?\s+section|listing|portal|recruiters?|market|interviews?|interviewers?|panel|leadership|naukri|bharti|trend|lead|boss|senior|hr|stakeholders?|business)\b/
      // R37-fix3 trend mein hai / recruiters dhoondh rahe
      // attribution weak hai (source x dhoondh/mein-hai shape)
      const attr37 = /\b(?:likha|likhi|tha|thi|the|mang\w*|maang\w*|required|requirement|demand\w*|chaht\w*|chahiye|list\s+kiya|listed|copy|uthaya|uthayi|diya\s+tha|di\s+thi|pata\s+chala|dekh\s+ke\s+suna|padh\s+ke|mention\w*|wanted|want|ask\w*|expect\w*|poochha|puchha|bola|kaha|lagega\s+socha|socha\s+tha|isliye\s+likha|dhoondh\w*|dhundh\w*|khoj\w*|mein\s+hai|mein\s+hain|trend\s+(?:hai|mein)|searching|looking\s+for)\b/
      if (/\b(?:seekhne|sikhne)\s+ko\s+(?:bola|kaha|bataya)\b|\b(?:bola|kaha)\b[^,]{0,30}\b(?:seekhne|sikhne)\s+ko\b/.test(c)) return true
      // R37-fix4 corpus popularity weak generic: demand/
      // trend/trending/hot/craze/chal raha/sab maang rahe
      // market-popularity attribution hai, candidate proof
      // nahi — source naam bina bhi weak hai. FP built/
      // banaye/use kiya asal kaam guard mein bacha hai
      // (upar built block + neeche banaye check).
      // R37-fix5 popularity morphology generic: maang/buzz/
      // hype/garam/bolbala/sab jagah/popular/famous/boom/
      // fashion bhi wahi market-popularity attribution hai.
      // FP asal kaam: pipelines chalayi/chalaye/banayi/built
      // proof rahega (chalayi morphology guard mein hai,
      // chal raha popularity se alag hai)
      // R37-fix6 popularity morphology aur: zor/charcha/
      // dhoom/har taraf/zubaan par/viral/chhaya bhi wahi
      // market-popularity attribution hai
      // R37-fix28 weak-alone family poori hai: JD mein
      // likha hai, log baat karte hain, recruiters
      // poochte hain, team mein baat hui, manager ne
      // zikr kiya, suna suna lagta hai, jaankari hai
      // akela weak hai, work rescue held hai
      if ((/\b(?:jd|job description|posting|advertisement|listing)\b[^,]{0,40}\b(?:likha|likhi|mentioned|listed)\b/.test(c) ||
          /\bbaat\s+(?:karte|karti|kar\s+rahe|hui|hoti)\b/.test(c) ||
          /\b(?:poochte|puchhte|poochhti)\s+hain\b/.test(c) ||
          /\bzikr\s+(?:kiya|hua|hota)\b/.test(c) ||
          /\bsuna\s+suna\s+lagta\b/.test(c) ||
          /\b(?:jaankari|jankari)\s+hai\b/.test(c) ||
          // R37-fix30 weak-alone family aur: JD mein
          // zaroori hai, aana chahiye/chahiye requirement
          // attribution, ka naam liya tha, charcha karte
          // hain, aane wala hai team mein, ka plan hai,
          // conference gaya tha, ka naam/name suna hai
          // (Devanagari fold samet) proof nahi hai, asal
          // work verb rescue held hai
          /\b(?:zaroori|jaruri|chahiye)\b/.test(c) ||
          /\bnaam\s+(?:liya|li|lete|leta)\b/.test(c) ||
          /\bcharcha\s+(?:karte|karti|kar\s+rahe|hoti|hui)\b/.test(c) ||
          /\baane\s+wala\b/.test(c) ||
          /\bka\s+plan\s+hai\b/.test(c) ||
          /\bconference\b[^,]{0,25}\b(?:gaya|gayi|gaye|attend|attended)\b/.test(c) ||
          /\b(?:naam|name)\s+suna\b/.test(c) ||
          /\b(?:jaanta|jaanti)\s+(?:hu|hoon)\b/.test(c)) &&
          !/\b(?:banaya|banaye|banayi|built|delivered|shipped|automated|chalaya|chalayi)\b/.test(c)) return true
      if (POPULARITY37_RE.test(c) &&
          !WORK_VERB37_RE.test(c
            .replace(/\b(?:best|industry|market)\s+(?:selling|leading|marketing)\b/g, ' ')
            .replace(/\b(?:selling|leading|marketing|building)\s+(?:hai|hain|is|par|mein|me)\b/g, ' ')
            .replace(/\bhar\s+building\b/g, ' '))) return true
      // R37-fix27 weak-alone family: dekha/pata/jaanta/
      // knowledge/idea/samajh/padha hai akela weak hai
      // (suna hai jaisa), asal work verb rescue held hai
      if (/\b(?:dekha|dekhi|pata|jaanta|jaanti|jaante|knowledge|idea|samajh|padha|padhi|suna|suni)\s+(?:hai|hain|hu|hoon|tha|thi)\b/.test(c) &&
          !WORK_VERB37_RE.test(c)) return true
      if (src37.test(c) && attr37.test(c) &&
          !/\b(?:banaya|banaye|banayi|bana\s+diye|use\s+kiya|istemal|chalaya|chalayi|chalaye|delivered|shipped|automated)\b/.test(c)) return true
      if (/\b(?:jd|company|employer|team|manager|client)\b[^,]{0,30}\b(?:ne|ko|ki|ka|ke)\b[^,]{0,30}\b(?:manga|mangi|chahti|chahta|chahiye|list|bola|bataya)\b/.test(c)) return true
    }
  // Round-21 corpus reverse exposure/familiarity/demo/docs/aspirant:
  // 'Snowflake demo attended' / 'Snowflake docs read' / 'Snowflake
  // aspirant' / 'Snowflake exposure' proof nahi (built demo FP safe)
  if (/\b(aspirant|aspiring)\b/.test(c) &&
      !/\b(built|developed|delivered|created|automated|shipped|led)\b[^,]{0,50}\b(using|with|in)\b/.test(c)) return true
  if (/\b(demo|docs|documentation)\s+(attended|read|watched|viewed|followed)\b/.test(c) ||
      /\b(attended|read|watched|viewed)\b[^,]{0,30}\b(demo|docs|documentation)\b/.test(c)) return true
  if (/^[a-z][a-z0-9+#.]*\s+(exposure|familiarity|awareness)\b/.test(c.trim()) ||
      /\b(exposure|familiarity)\s+(only|to|with|in)\b/.test(c) &&
      !/\b(built|developed|delivered|created|automated|shipped)\b[^,]{0,50}\b(using|with|in)\b/.test(c)) return true
  // Round-19 corpus: blog/lesson padhna, roadmap/desired/wanted/absent/
  // required label, team/company ka istemal, mentored-by/shadowed/
  // observed, personal istemal — candidate ka proof nahi hai.
  // FP: blog/lesson likhaya/taught, led team built-using, mentored
  // team ko, observed + built kaam proof rahega.
  if (/\b(read|reading|followed|following|subscribed to)\b[^,]{0,50}\b(blog|blogs|lessons?|roadmap)\b/.test(c) ||
      /\b(blog|lesson|roadmap)\b[^,]{0,40}\b(about|on|for)\s+[a-z]/.test(c) &&
      !/\b(wrote|writing|authored|published|taught|teaching|led|built|developed)\b/.test(c)) return true
  if (/\b(took|taking|attended|completed|finished|enrolled in)\b[^,]{0,40}\blessons?\b/.test(c) ||
      /\blessons?\s+(completed|finished|done)\b/.test(c) ||
      /\b[a-z][a-z0-9+#.]*\s+lessons?\b/.test(c) &&
      !/\b(taught|teaching|led|delivered|created)\b/.test(c)) return true
  if (/^\s*(desired|wanted|absent|required|roadmap|blog|lessons?)\b\s*[:\-]/.test(c)) return true
  // R37-fix31 company/team use karti hai attribution
  // weak hai (candidate proof nahi), English uses
  // jaisa hi Hindi use/istemal karta-karti-karte hai
  if (/\b(?:company|team|organization|organisation|employer|client|manager|colleagues?|others)\b[^,]{0,40}\b(?:use|istemal)\s+(?:karti|karta|karte|kar\s+rahi|kar\s+raha|kar\s+rahe)\b/.test(c) &&
      !/\b(led|leading|managed|i\s|my\s+work|banaya|banaye|built)\b/.test(c)) return true
  if (/\b(team|company|colleagues?|manager|others|organization|organisation)\s+(uses|used|using|built|builds|works with|worked with)\b/.test(c) &&
      !/\b(led|leading|managed|i\s|my\s+work)\b/.test(c)) return true
  if (/\bmentored\s+by\b/.test(c) || /\b(shadowed|shadowing)\b/.test(c)) return true
  if (/\bobserved\b/.test(c) &&
      !/\b(built|developed|delivered|created|automated|shipped|led)\b[^,]{0,50}\b(using|with|in)\b/.test(c)) return true
  if (/\bpersonal\s+(use|account|lab|learning|study|practice|interest)\b/.test(c) ||
      /\bpersonal\s+[a-z][a-z0-9+#.]*\s+(lab|account|project|practice|learning)\b/.test(c)) return true
  if (/\b[a-z][a-z0-9+#.]*\s*\(basic\)/.test(c) || /\bbasic\s+knowledge\s+of\b/.test(c)) return true
  if (/\bn\/a\b/.test(c)) return true
  // Round-12 corpus non-proof forms: aware/curious/tutorial completed/
  // familiar/knowledge of/exposure only/theoretical + dabbling/played/
  // tinkered/youtube/on radar/bucket list/someday/never touched/
  // self-study/bookmarked/enthusiast/next list/basics/concepts/
  // academic/theory only — ye sab proof nahi hain.
  if (/\b(aware of|curious about|curious in|familiar with|familiar in|familiarity with|knowledge of|exposure only|only exposure|theoretical|theory only|academic)\b/.test(c) &&
      !/\b(built|developed|delivered|created|automated|shipped)\b[^,]{0,50}\b(using|with|in)\b/.test(c)) return true
  if (/\btutorial\b/.test(c) &&
      !/\b(created|delivered|led|recorded|published)\b[^,]{0,40}\btutorial\b/.test(c)) return true
  // Round-18 FP: enthusiast + asal building/developing kaam proof hai
  if (/\benthusiast\b/.test(c) &&
      /\b(building|developing|creating|automating|shipping|delivering|built|developed)\b/.test(c)) return false
  if (/\b(dabbling|dabble|tinkered|tinkering|bookmarked|enthusiast|someday|self[- ]study|self[- ]studied)\b/.test(c)) return true
  if (/\bplayed\s+(with|around with)\b/.test(c)) return true
  if (/\byoutube\b/.test(c) && !/\b(using|with)\s+[a-z][a-z0-9+#.]*\s+(dashboards?|reports?|pipelines?)\b/.test(c)) return true
  if (/\bon\s+(my|the)\s+radar\b|\bbucket list\b|\bnever touched\b|\bnext list\b|\bnext to learn\b/.test(c)) return true
  // Round-13 corpus non-proof: hobbyist/fan/considering/Udemy/crash
  // course/took course/MOOC/googled/heard about/on my list/webinar/
  // meetup/intro to/101/newbie/just started/hobby proof nahi hai.
  if (/\b(hobbyist|hobby|newbie|googled|udemy|mooc|webinar|meetup)\b/.test(c) &&
      !/\b(led|hosted|presented|delivered|built|developed)\b[^,]{0,50}\b(using|with|in)\b/.test(c)) return true
  if (/\bfan\s+of\b/.test(c) || /\b[a-z][a-z0-9+#.]*\s+fan\.?\s*$/.test(c.trim())) return true
  if (/\bconsidering\b/.test(c) &&
      !/\b(built|developed|delivered|migrated)\b[^,]{0,50}\b(using|with|in)\b/.test(c)) return true
  if (/\bcrash course\b|\btook\s+(a|an|the)?\s*(course|class)\b|\bcourse\s+(on|in)\s+[a-z]/.test(c)) return true
  if (/\bheard about\b|\bon my list\b|\bintro(?:duction)? to\b|\bjust started\b/.test(c)) return true
  if (/\b[a-z][a-z0-9+#.]*\s+101\b/.test(c) || /\b101\s+(course|class|basics)\b/.test(c)) return true
  if (/\bbasics\b/.test(c) || /\bconcepts\b/.test(c)) return true
  // Round-16 corpus non-proof: Exploring X using tutorials (tutorial
  // istemal proof nahi), Led team attended masterclass (attended hai,
  // led masterclass nahi), Playing with / Upskilling in / X-curious /
  // self-learning proof nahi hai.
  if (/\b(?:exploring|interested|learning|studying)\b[^,]{0,60}\busing\s+(tutorials?|courses?|videos?|youtube|docs?|documentation|guides?|udemy)\b/.test(c)) return true
  if (/\b(attended|attending|joined|participated in|took)\b[^,]{0,40}\bmasterclass\b/.test(c)) return true
  if (/\bplaying\s+(with|around with)\b/.test(c) &&
      !/\b(built|developed|delivered|created|automated|shipped)\b[^,]{0,50}\b(using|with|in)\b/.test(c)) return true
  if (/\bupskilling\b|\bupskill(?:ing)?\s+(in|on|with)\b/.test(c) &&
      !/\b(built|developed|delivered|created|automated|shipped)\b[^,]{0,50}\b(using|with|in)\b/.test(c)) return true
  if (/\b[a-z][a-z0-9+#.]*-curious\b/.test(c) || /\bcurious\s+(about|in)\b/.test(c)) return true
  if (/\bself[- ]learning\b|\bself[- ]learn(?:ing|ed)?\b/.test(c) &&
      !/\b(built|developed|delivered|created|automated|shipped)\b[^,]{0,50}\b(using|with|in)\b/.test(c)) return true
  if (/\btinkering\s+(with|in|on)\b/.test(c)) return true
  // Round-17 corpus: messing/fiddling/experimenting/toying/poking/
  // dipping/brushing/weekend — halka istemal proof nahi hai
  if (/\b(messing|fiddling|experimenting|toying|poking|dipping|brushing)\b/.test(c) &&
      !/\b(built|developed|delivered|created|automated|shipped|led|trainer|instructor)\b[^,]{0,50}\b(using|with|in|for)\b/.test(c)) return true
  if (/\bweekends?\b/.test(c) &&
      !/\b(built|developed|delivered|created|automated|shipped|led|on[- ]call|support|production)\b[^,]{0,50}\b(using|with|in)\b/.test(c)) return true
  // Round-15 corpus non-proof: getting into / masterclass /
  // exploring / getting started proof nahi hai. Led/hosted
  // masterclass aur asal built-using kaam FP safe rahega.
  if (/\bgetting\s+into\b/.test(c) &&
      !/\b(built|developed|delivered|created|automated|shipped)\b[^,]{0,50}\b(using|with|in)\b/.test(c)) return true
  if (/\bmasterclass\b/.test(c) &&
      !/\b(led|hosted|presented|delivered|taught|conducted|instructed)\s+(?:a\s+|the\s+|an\s+)?(?:[a-z][a-z0-9+#.]*\s+){0,2}masterclass\b/.test(c)) return true
  if (/\bgetting\s+started\b/.test(c)) return true
  if (/\bexploring\b/.test(c) &&
      !/\bexploring\b[^,]{0,40}\b(using|with)\s+[a-z]/.test(c) &&
      !/\b(built|developed|delivered|created|automated|shipped)\b[^,]{0,50}\b(using|with|in)\b/.test(c)) return true
  // Round-14 corpus non-proof: course/bootcamp/workshop/seminar,
  // read about, passionate/love, familiarity/awareness/exposure/
  // elementary/fundamentals/theory, next, side/personal/weekend/toy/
  // demo/sample project, practice/exercises/playground/sandbox,
  // tried/trial/POC, learner/student/trainee/rookie/amateur/dabbler.
  if (/\b(course|bootcamp|workshop|seminar)\b/.test(c) &&
      !/\b(led|hosted|presented|delivered|taught|conducted|instructed)\b[^,]{0,40}\b(course|bootcamp|workshop|seminar)\b/.test(c)) return true
  if (/\bread(?:ing)?\s+about\b/.test(c)) return true
  if (/\bpassionate\s+about\b/.test(c) &&
      !/\b(built|developed|delivered|created|automated|shipped)\b[^,]{0,50}\b(using|with|in)\b/.test(c)) return true
  if (/\b(?:i\s+)?love\s+(?:learning\s+|exploring\s+)?[a-z]/.test(c) &&
      !/\blove\s+(building|developing|creating|automating|working)\b/.test(c) &&
      !/\b(built|developed|delivered|created|automated|shipped)\b[^,]{0,50}\b(using|with|in)\b/.test(c)) return true
  if (/\b(familiarity|awareness|exposure|elementary|fundamentals|theory)\b/.test(c) &&
      !/\b(built|developed|delivered|created|automated|shipped|applied)\b[^,]{0,50}\b(using|with|in|to)\b/.test(c)) return true
  if (/^\s*next\s*[:\-]/.test(c) || /\bnext\s+(skill|tool|to learn|up)\b/.test(c)) return true
  if (/\b(side|personal|weekend|toy|demo|sample)\s+project\b/.test(c)) return true
  if (/\b(practice|exercises?|playground|sandbox)\b/.test(c) &&
      !/\b(data|analytics|engineering|consulting)\s+practice\b[^,]{0,40}\b(using|with|led|built)\b/.test(c)) return true
  if (/\b(tried|trial|poc)\b/.test(c) || /\bproof of concept\b/.test(c)) {
    if (!/\btried and tested\b[^,]{0,50}\bproduction\b/.test(c)) return true
  }
  if (/\b(learner|student|trainee|rookie|amateur|dabbler)\b/.test(c) &&
      !/\b(mentored|led|taught|trained|managed)\b[^,]{0,40}\b(students?|trainees?|learners?)\b/.test(c)) return true
  if (/^\s*basic\s+[a-z]/.test(c)) return true
  // Round-12 continuation: Tools I don't use + semicolon/comma list
  if (/\b(don't|do not|doesn't|does not|never)\s+(use|used|using)\b/.test(c)) return true
  if (/\bnot\s+(using|used)\b/.test(c)) return true
  if (/\b(missing|skill\s*gaps?|gaps?)\b[^.]{0,30}\b(skills?|tools?|experience|knowledge|proficiency|:)/.test(c)) return true
  if (/^\s*(missing|wishlist|wish list|to learn|learning goals?|future skills?|desired|required|target skills?)\b/.test(c)) return true
  if (/\b(wishlist|wish list|skills? to learn|learning goals?|growth areas?|weaknesses|weak areas?)\b/.test(c)) return true
  // zero/none/nil — lekin zero downtime/errors/delay asal proof hai
  if (/\b(zero|none|nil)\b/.test(c) && !/\b(zero|none|nil)\s+(downtime|errors?|delay|defects?|interruptions?|missed)\b/.test(c)) return true
  if (/\b(planned|planning|hoping|hope to|yet to|aspiring)\b/.test(c) &&
      !/\b(planned|planning)\s+(migration|rollout|release|launch|project)\b.*\b(using|with|in)\b/.test(c)) return true
  if (/\b(interested|exploring|goal|goals|beginner|novice|new to)\b/.test(c) &&
      !/\b(exploring|interested in)\b[^,]{0,40}\b(using|with)\s+[a-z]/.test(c.replace(/\b(interested|exploring)\s+in\s+[a-z][a-z0-9+#.]*\s+(using|with)\b/, 'using'))) {
    // 'Interested in Snowflake' / 'Exploring dbt' / 'Goal: Snowflake' proof nahi;
    // 'Exploring data using Kubernetes' jaisa asal istemal upar bach gaya.
    if (/\b(interested|exploring|goal|goals|beginner|novice|new to)\b/.test(c)) return true
  }
  if (/\b(weak|basics?|exposure)\b/.test(c) &&
      (/\b(weak|basics?|exposure)\s+(in|of|to|with|:)\b/.test(c) || /^\s*(weak|basics?|exposure)\b/.test(c))) return true
  if (/\b(haven't|havent|hasn't|don't know|do not know|didn't|cannot|can't|can not|unfamiliar|lacking|lack of|lacks?|lack)\b/.test(c)) return true
  if (/\b(currently learning|learning|studying|learn)\b/.test(c)) return true
  // Round-10 negation forms: future/roadmap/want to/not yet/aspirational/
  // training/to be learned/aspire/plan to/heard of/familiar with idea
  if (/\b(future|roadmap|aspirational|aspire|aspires|aspiring)\b/.test(c) &&
      !/\bfuture[- ]proof\b[^,]{0,40}\b(using|with)\b/.test(c)) return true
  if (/\b(want to|wants to|plan to|plans to|not yet|to be learned|yet to learn)\b/.test(c)) return true
  if (/\b(heard of|only heard|familiar with the idea|idea of)\b/.test(c) &&
      /\b(heard of|familiar with the idea)\b/.test(c)) return true
  if (/\b(training|trained)\b/.test(c) &&
      (/\b(in|on|for)\s+[a-z]/.test(c) || /^\s*[a-z][a-z0-9+#.]*\s+training\b/.test(c) ||
       /\btraining\s+(planned|needed|required|in|on|for)\b/.test(c)) &&
      !/\b(delivered|led|conducted|provided|ran)\b[^,]{0,40}\btraining\b[^,]{0,40}\b(using|with|in)\b/.test(c) &&
      !/\btraining\s+(dashboards?|reports?|models?|pipelines?|workflows?|systems?|tools?)\s+(in|with|using)\b/.test(c)) return true
  if (/\bnot\s+(proficient|skilled|experienced|familiar|expert)\b/.test(c)) return true
  if (/\bnot\s+an?\s+[a-z][a-z0-9+#.]*\s+(expert|specialist|developer|engineer)\b/.test(c)) return true
  // no/not/never/without + experience/knowledge/used/know — FP objects bachao
  if (/\b(no|not|never|without)\b/.test(c)) {
    if (/\b(no|never|without|zero)\s+(downtime|delay|missed|errors?|issues?|interruptions?|defects?)\b/.test(c) &&
        /\b(using|with|in)\b/.test(c)) return false
    // Round-10 FP: 'No SQL errors using Snowflake' — errors object hai,
    // Snowflake asal istemal hai, proof rahega
    if (/\bno\b[^,]{0,30}\b(errors?|downtime|delay|issues?|defects?|interruptions?)\b/.test(c) &&
        /\b(using|with|in)\s+[a-z]/.test(c)) return false
    if (/\b(no|not|never|without)\b[^,]{0,40}\b(experience|knowledge|proficiency|proficient|skilled|expertise|expert|background|hands[- ]?on|familiar|used|use|using|worked|know|skills?)\b/.test(c)) return true
    // 'No Snowflake background' / 'without background in Snowflake'
    if (/\b(no|without)\b[^,]{0,40}\bbackground\b/.test(c)) return true
    if (/^\s*(no|not|never|without)\s+[a-z][a-z0-9+#.]*\s+(experience|knowledge|skills?)\b/.test(c)) return true
    if (/\bno\s+(experience|knowledge|hands[- ]?on)\b/.test(c)) return true
  }
  if (/\bnot experienced\b|\bno experience\b/.test(c)) return true
  // Round-18 bare negation: 'Not Snowflake' / 'Without Snowflake'
  // clause proof nahi (not only/but also upar safe hai)
  if (/^\s*(not|without|no)\s+[a-z][a-z0-9+#.]*\s*$/.test(c.trim())) return true
  // Round-19 No/not list: 'No Snowflake or dbt' / 'Not Snowflake and dbt'
  if (/^\s*(no|not|never|without)\s+[a-z][a-z0-9+#.]*\s+(or|and|nor)\s+[a-z]/.test(c)) return true
  // Round-11 negation/status forms: Interest/Reading/Watched/coursework/
  // certification in progress/in progress/not exposed/neither/limited/
  // minimal/familiarising — ye sab proof nahi hain.
  if (/\b(in progress|in-progress)\b/.test(c)) return true
  if (/\bcertification\b[^.]{0,30}\b(in progress|pursuing|preparing|planned)\b/.test(c)) return true
  if (/\b(pursuing|preparing for)\b[^.]{0,30}\b(certification|cert|course)\b/.test(c)) return true
  if (/\bnot exposed\b|\bno exposure\b|\bnever exposed\b/.test(c)) return true
  if (/\bneither\b[^.]{0,60}\bnor\b/.test(c)) return true
  if (/\b(familiarising|familiarizing|familiarise|familiarize)\b/.test(c)) return true
  if (/\b(limited|minimal|basic|elementary)\b[^.]{0,30}\b(experience|knowledge|exposure|proficiency|skills?|background)\b/.test(c)) return true
  if (/^\s*(limited|minimal)\s+[a-z]/.test(c)) return true
  if (/\b(interests?|hobbies)\s*:/.test(c) || /^\s*interests?\b/.test(c)) return true
  if (/\binterest(?:ed)? in\b/.test(c)) return true
  if (/\breading\s+(about|on)\b/.test(c) || /^\s*reading\b/.test(c)) return true
  if (/\b(watched|watching)\b/.test(c) &&
      !/\b(watched|watching)\b[^,]{0,40}\b(using|with)\s+[a-z]/.test(c)) return true
  if (/\bcoursework\b/.test(c)) return true
  return false
}
const BARE_LIST_CLAUSE = (clause) => {
  // Round-10 paren continuation: 'Tools not used (Snowflake, dbt)' mein
  // 'dbt)' bhi bare list hai — paren/punct hata ke check karo
  const words = String(clause).trim().replace(/[()\[\]]/g, ' ').split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w))
  if (!words.length || words.length > 5) return false
  if (/\b(built|building|using|used|use|expert|experience|developed|designed|led|managed|delivered|automated|created|worked|working|proficient|skilled|dashboards?|reports?|pipelines?)\b/i.test(clause)) return false
  return words.every((w) => /^[A-Za-z][A-Za-z0-9+#.\-]*[).,;:]?$/.test(w) || /^(and|&)$/i.test(w))
}
function scrubProofText(text) {
  const sentences = String(text).split(/(?<=[.;])\s+|\n+/).filter((x) => x.trim())
  const kept = []
  let prevGenericNegation = false
  for (const sentence of sentences) {
    // Round-17 list reverse: 'Snowflake, dbt — missing skills' /
    // 'Snowflake, dbt: to learn' — list pehle, label baad mein hai,
    // poora sentence scrub hoga (pehla naam proof nahi banega).
    if (/^[^.!?]{0,80}?(?:\s+—\s*|\s+–\s*|\s+-\s+|—|–|:\s*)(missing|to learn|not used|gaps?|weak|learning|wishlist|desired|wanted|absent|required|roadmap|not proven|no experience|target skills?|exposure only|familiarity|aspirant|demo attended|docs read)\b/i.test(sentence) &&
        BARE_LIST_CLAUSE(sentence.split(/—|–|-|:/)[0].replace(/,/g, ' '))) continue
    // Round-18 list reverse: 'Snowflake, dbt are gaps/missing/needed/
    // required/to learn' + 'Snowflake is missing' — label baad mein
    // hai, pehla naam proof nahi banega.
    const revMatch = sentence.match(/^(.+?)\s+(?:are|is|were|was)?\s*(gaps?|missing|needed|required|desired|wanted|absent|to learn|not used|not proven|weak areas?|roadmap items?|exposure only|familiarity|aspirant)\.?$/i)
    if (revMatch && BARE_LIST_CLAUSE(revMatch[1].replace(/,/g, ' '))) continue
    // Round-18 'Not Snowflake, only SQL' — not wala clause scrub,
    // only wala proof bachega (clause loop neeche handle karega)
    // Pichle sentence ki generic negation agle bare skill-list par bhi:
    // 'No experience in these tools. Snowflake, dbt.'
    if (prevGenericNegation && BARE_LIST_CLAUSE(sentence.replace(/,/g, ' '))) {
      prevGenericNegation = false
      continue
    }
    // R37-fix6 popular+pipelines chalayi order proof:
    // popularity clause aur asal kaam clause ek hi
    // sentence mein kisi bhi order mein ho (popular hai,
    // pipelines chalayi / pipelines chalayi, popular hai)
    // to poora sentence proof hai — clause split popularity
    // hisse ko gira kar skill naam nahi katega. Negated
    // kaam (chalayi nahi) proof nahi hai
    // R37-fix8 work object generic: dashboards/ETL/reports
    // banaye/chalaye bhi pipelines jaisa asal kaam hai,
    // popularity clause ke dono order mein proof hai;
    // negated kaam (banaye nahi) proof nahi hai
    // R37-fix13 work object ANY hai: object list nahi,
    // work-verb morphology + verb ke paas asal object
    // token (widgets bana chuka/gadgets kar liye/modules
    // dala/cheezein taiyaar ki) asal kaam hai; object
    // bina likha (trend hai isliye likha) weak held hai,
    // negated kaam proof nahi hai
    // R37-fix19 sentence rescue bhi folded hai:
    // mashhoor dashboard banaye (Devanagari) wahi
    // Roman work-rescue hai, dono order proof hai
    const foldedSentence41 = foldScript41(sentence).replace(/\b(?:baikap|baikaap|baikapa)\b/gi,'backup').replace(/\bliyaa\b/gi,'liya').replace(/(taa|tii|tee)(?=\s+(?:hai|hain)\b)/gi,'ta').replace(/aa(ta|ti|te)(?=\s+(?:hai|hain)\b)/gi,'a$1').replace(/([a-z])\d+\b/gi, '$1').replace(/([a-z])-(ta|ti|te)\b/gi, '$1$2')
    // R37-fix27 rescue saare verb match dekhta hai:
    // reports sudharta hai mein reports noun pehla
    // match hai, asal verb sudharta baad mein hai
    const workMatches41 = [...foldedSentence41.matchAll(new RegExp(WORK_VERB37_RE.source, 'gi'))]
    const workMatch41 = workMatches41.find((m) => {
      const after41 = foldedSentence41.slice(m.index + m[0].length)
        .toLowerCase().split(/[^a-z]+/).filter(Boolean)
      const before41 = foldedSentence41.slice(0, m.index)
        .toLowerCase().split(/[^a-z]+/).filter(Boolean)
      return after41.slice(0, 2).some((x) =>
          WORK_OBJECT37_RE.test(x)) ||
        WORK_OBJECT37_RE.test(before41[before41.length - 1] || '') ||
        /^(samjha|seekha|sikhaya|jodi|badhaya|ghataaya|dikhaya|bataya|samjhaya)$/i.test(m[0])
    }) || workMatches41[0]
    const workObject41 = (() => {
      if (!workMatch41) return false
      const before41 = foldedSentence41.slice(0, workMatch41.index)
        .toLowerCase().split(/[^a-z]+/).filter(Boolean)
      const after41 = foldedSentence41
        .slice(workMatch41.index + workMatch41[0].length)
        .toLowerCase().split(/[^a-z]+/).filter(Boolean)
      // R37-fix14 popularity/kuch non-work proof nahi
      // hai: kuch/something vague object hai, asal
      // kaam object nahi hai (kuch kar liya/kuch bana
      // liya weak hai), popularity shabd bhi object
      // nahi hai
      const stop41 = /^(hai|hain|tha|thi|isliye|kyunki|mein|par|aur|bhi|toh|to|ka|ki|ke|trend|popular|popularity|famous|jalwa|lokpriyata|lokpriya|har|ek|sab|sabhi|poori|saari|saare|taraf|jagah|gaon|bazaar|shahar|sheher|ghar|desh|basti|nagar|nagari|kasbe|kasba|prant|rajya|ilaake|ilaaka|panchayat|tehsil|zila|ward|kuch|kuchh|something|bahut|bohot|kaafi|thoda|thodi|best|industry|market|is)$/
      const prev41 = before41[before41.length - 1] || ''
      const next41 = after41[0] || ''
      if (/^(?:selling|leading|marketing|building)$/
            .test(workMatch41[0].toLowerCase()) &&
          (/^(?:hai|hain|is|par|mein|me)$/.test(next41) ||
           /^(?:best|industry|market|har)$/.test(prev41))) return false
      // R37-fix23 Hindi work verb akela bhi rescue hai:
      // mashhoor hai, samjha/seekha/sikhaya (object skill
      // khud hai), likha akela weak held hai
      if (/^(samjha|seekha|sikhaya|jodi|badhaya|ghataaya|dikhaya|bataya|samjhaya)$/
          .test(workMatch41[0].toLowerCase())) return true
      // R37-fix26 analysis ki Hindi work phrase hai
      if (/^(?:grant|share|clone|snapshot|backup|baikap|baikaap|baikapa|restore|revoke|role|schema|database)\s+(?:diya|diyaa|di|diye|banaya|banayi|banaye|liya|liyaa|li|liye|kiya|ki|kiye)$/.test(workMatch41[0].toLowerCase())) return true
      if (/^(?:analysis|reports?|dashboards?|pipelines?|queries|metrics|insights)\s+(?:ki|kiya|kiye)$/
          .test(workMatch41[0].toLowerCase())) return true
      if (after41.slice(0, 2).some((x) =>
          WORK_OBJECT37_RE.test(x))) return true
      return (prev41 && !stop41.test(prev41)) ||
        (next41 && !stop41.test(next41) &&
         /^(built|developed|created|delivered|automated|shipped|led|deployed|tested|debugged|migrated|configured|integrated|designed|optimized|optimised|maintained|wrote|monitored|authored|drafted|composed|documented|reviewed|audited|inspected|validated|verified|checked|tracked|measured|presented|implemented|engineered|architected|coded|programmed|analyzed|analysed|visualized|visualised|queried|extracted|transformed|loaded|ingested|indexed|scaled|tuned|benchmarked|mentored|reconciled|forecasted|predicted|segmented|streamlined|revamped|overhauled|restructured|consolidated|standardized|standardised|catalogued|cataloged|digitized|digitised|written|scheduled|refactored|cleaned|trained|modelled|modeled|reported|charted|graphed|plotted|tabulated|summarized|summarised|aggregated|filtered|sorted|joined|merged|split|grouped|pivoted|partitioned|clustered|replicated|restored|archived|purged|compressed|encrypted|decrypted|hashed|tokenized|tokenised|masked|redacted|sanitized|sanitised|normalized|normalised|mapped|matched|deduped|deduplicated|enriched|annotated|labelled|labeled|tagged|categorized|categorised|classified|orchestrated|backfilled|transcribed|translated|prototyped|wireframed|storyboarded|illustrated|animated|edited|filmed|recorded|streamed|published|launched|released|onboarded|recruited|interviewed|hired|lectured|pitched|negotiated|sold(?!-out)|marketed|advertised|promoted|facilitated|moderated|supervised|delegated|improved|enhanced|upgraded|fixed|resolved|solved|handled|managed|owned|drove|spearheaded|pioneered|initiated|established|founded|started|provisioned|administered|secured|governed|supported|troubleshot|budgeted|procured|builds|building|build|creates|creating|create|develops|developing|delivers|delivering|automates|automating|ships|shipping|leads|leading|deploys|deploying|tests|testing|writes|writing|monitors|monitoring|prototyping|publishing|launching|hiring|selling|marketing|improving|fixing|managing|owning|driving|starting|completing|distributing|completed|finished|achieved|distributed)$/
           .test(workMatch41[0].toLowerCase()))
    })()
    // R37-fix35 weak clause popularity rescue se
    // nahi bachega (training chal rahi hai mein
    // training work-verb jaisa dikhta hai)
    if (POPULARITY37_RE.test(foldedSentence41) &&
        workObject41 &&
        !clauseIsNonProof(sentence) &&
        !/\b(?:jd|job description|posting|advertisement|listing)\b[^,]{0,40}\b(?:likha|likhi|mentioned|listed)\b/i.test(foldedSentence41) &&
        !/\b(?:nahi|nahin|not|never|no|bina)\b/i.test(foldedSentence41)) {
      kept.push(sentence)
      prevGenericNegation = false
      continue
    }
    // R37-fix40 weak negation doosri clause mein ho
    // to poora sentence proof nahi hai (certificate
    // hai, practice nahi / exam pass, use nahi /
    // senior chalaya, sirf dekha)
    if (clauseIsNonProof(sentence) &&
        /\b(?:practice\s+nahi|use\s+nahi\s+kiya|sirf\s+(?:dekha|dekhaa)|padh\w*\s+nahi|khola\s+nahi|login\s+nahi|dekha\s+nahi|seekha\s+nahi|code\s+nahi|clone\s+nahi|chalaya\s+nahi|activate\s+nahi|chipkaya\s+nahi|chipakaayaa\s+nahi)\b/
          .test(foldScript41(sentence).toLowerCase())) {
      prevGenericNegation = false
      continue
    }
    const clauses = sentence.split(/\s*,\s*/)
    let droppingList = false
    const keptClauses = []
    for (const clause of clauses) {
      if (!clause.trim()) continue
      if (droppingList && BARE_LIST_CLAUSE(clause)) continue // comma continuation scrub
      if (clauseIsNonProof(clause)) {
        droppingList = true
        continue
      }
      droppingList = false
      keptClauses.push(clause)
    }
    if (keptClauses.length) kept.push(keptClauses.join(', '))
    prevGenericNegation = clauseIsNonProof(sentence) &&
      /\b(these|following|below|tools?|skills?|technologies|:)\b/i.test(sentence)
  }
  return kept.join('. ')
}
function collectProofValues(value, out, depth = 0, inSkillsContainer = false) {
  if (value == null || depth > 8) return
  if (typeof value === 'string') { const t = scrubProofText(value); if (t.trim()) out.push(t); return }
  if (typeof value === 'number' && Number.isFinite(value)) { out.push(String(value)); return }
  if (Array.isArray(value)) { for (const v of value) collectProofValues(v, out, depth + 1, inSkillsContainer); return }
  if (typeof value === 'object') {
    // Round-10/20 skills item/container status/descriptor non-proof
    // hai to poora item/container proof nahi (label/name/title samet)
    if (inSkillsContainer && !skillItemIsProof(value)) return
    for (const [k, v] of Object.entries(value)) {
      const norm = corpusKeyNorm(k)
      if (isBannedCorpusKey(k)) continue
      if (inSkillsContainer) {
        // Round-10 skills-container unknown subkey fail-closed: sirf known
        // proof subkeys (item name/skill + known categories) chalenge.
        // skills:{extra:['Snowflake']} / {foo:'Snowflake'} proof nahi.
        if (!SKILL_PROOF_SUBKEYS.has(norm)) continue
        const hasList = Object.values(value).some((x) => Array.isArray(x) && x.length)
        if (hasList && ['name', 'label', 'title', 'category', 'group', 'bucket'].includes(norm)) continue
        if (typeof v === 'string' || Array.isArray(v)) collectProofValues(v, out, depth + 1, true)
        else if (v && typeof v === 'object' && skillItemIsProof(v) &&
                 (typeof v.name === 'string' || typeof v.skill === 'string' ||
                  typeof v.label === 'string' || typeof v.value === 'string')) {
          collectProofValues(v.name || v.skill || v.label || v.value, out, depth + 1, true)
        }
        continue
      }
      if (PROOF_CONTAINER_KEYS.has(norm)) { collectProofValues(v, out, depth + 1, false); continue }
      if (!PROOF_KEYS.has(norm)) continue // whitelist: unknown key proof nahi
      collectProofValues(v, out, depth + 1, SKILLS_CONTAINER_KEYS.has(norm))
    }
  }
}
function sourceCorpus(profile, resumeContext) {
  try {
    const out = []
    // Sirf asal profile + canonical resume + verified/core skills containers.
    // answers/keywordAlignment/market/target fields corpus mein kabhi nahi.
    for (const part of [profile, resumeContext?.canonicalResume || resumeContext?.resumeJson || {},
      { verifiedSkills: resumeContext?.verifiedSkills || [] },
      { candidateSnapshot: resumeContext?.candidateSnapshot || {} },
      { experience: resumeContext?.experience || [] },
      { projects: resumeContext?.projects || [] },
      { skills: resumeContext?.skills || [] },
      { coreSkills: resumeContext?.coreSkills || [] },
      { extractedFacts: resumeContext?.extractedFacts || {} }]) {
      collectProofValues(part, out)
    }
    return out.join('\n')
  } catch { return '' }
}
// Verb homonym / single-letter proof: 'Go to market' / 'Excel at reporting'
// proof nahi; 'in Go', 'Go services', list-item Go proof hai. 'R' sirf
// skill-context mein proof ('in R', 'R programming', list-item R) —
// akshar/grade/JSON-key se nahi.
function homonymProven(skill, corpus) {
  const text = String(corpus || '')
  if (skill === 'r') {
    // Round-10 RStudio se R proven
    if (/\bRStudio\b/.test(text)) return true
    return /(?:\b(?:in|with|using|via|through|skills?|tools?|stack|expertise|proficient|experience|expert)\b[^.\n]{0,50}?\bR\b)/.test(text) ||
      /\bR\s+(?:programming|language|scripts?|models?|packages?|analysis|dashboards?|studio|shiny)\b/.test(text) ||
      /(?:^|[\n,;|•·]\s*)R\s*(?:[,;|•·\n]|$)/m.test(text)
  }
  if (skill === 'go') {
    if (/\bgolang\b/i.test(text)) return true
    for (const m of text.matchAll(/\bGo\b/g)) {
      const before = text.slice(Math.max(0, m.index - 40), m.index).toLowerCase()
      const after = text.slice(m.index + 2, m.index + 42).toLowerCase()
      if (/^\s*(to\s+market|to\s+live|live\b|-to-market|ahead|forward|beyond)/.test(after)) continue
      if (/\b(in|with|using|via|through|skills?|tools?|stack|expertise|proficient|experience|expert|built|building|developed)\b[^.\n]*$/.test(before)) return true
      if (/^\s+(programming|language|services?|backend|apis?|microservices?|developer|engineer|code|modules?|routines?)\b/.test(after)) return true
      if (/[,;|•·]\s*$/.test(before) && /^\s*(?:[,;|•·\n]|$|and\b)/.test(after)) return true
      if (/^\s*(?:[,;|•·]|and\b)/.test(after) && /\b(sql|python|java|kubernetes|docker|skills?)\b/.test(before)) return true
    }
    return false
  }
  if (skill === 'excel') {
    for (const m of text.matchAll(/\bExcel\b/g)) {
      const before = text.slice(Math.max(0, m.index - 40), m.index).toLowerCase()
      const after = text.slice(m.index + 5, m.index + 45).toLowerCase()
      if (/^\s+(at|in)\s+(reporting|communication|analysis|leadership|teamwork|problem)/.test(after) &&
          !/\b(in|with|using|via|through|skills?|tools?|stack|expertise|proficient|experience|expert|built|building|developed|advanced|microsoft)\b[^.\n]*$/.test(before)) continue
      if (/\b(in|with|using|via|through|skills?|tools?|stack|expertise|proficient|experience|expert|built|building|developed|advanced|microsoft|ms)\b[^.\n]*$/.test(before)) return true
      if (/^\s+(dashboards?|models?|reports?|spreadsheets?|macros?|vba|pivot|workbooks?|sheets?|formulas?|analysis|skills?)\b/.test(after)) {
        if (/^\s+analysis\b/.test(after) && /^\s+(at|in)\b/.test(after)) continue
        return true
      }
      if (/[,;|•·]\s*$/.test(before) && /^\s*(?:[,;|•·\n]|$|and\b)/.test(after)) return true
      if (/^\s*(?:[,;|•·]|and\b)/.test(after) && /\b(sql|python|tableau|power bi|skills?)\b/.test(before)) return true
    }
    return false
  }
  return null
}
// Ek hi proof rule guard + keywordMap dono ke liye.
function isProvenSkill(skill, provenKeys, corpus) {
  const key = canonicalSkillKey(skill)
  if (!key) return false
  if (provenKeys.has(key)) return true
  const homonym = homonymProven(key, corpus)
  if (homonym !== null) return homonym
  if (key.length <= 1) return false
  return (SKILL_ALIAS_FORMS[key] || [skill]).some((form) => termInText(form, corpus))
}
const WORD_NUM = { one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90,hundred:100 }
const WORD_NUM_RE = '(?:(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[-\\s](?:one|two|three|four|five|six|seven|eight|nine))?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|hundred)'
const parseWordNumber = (w) => String(w || '').toLowerCase().split(/[-\s]+/).reduce((a, part) => a + (WORD_NUM[part] || 0), 0)
const COMMON_CAPS = new Set(('I Data Analyst Analytics Engineer Engineering Manager Management Senior Junior Lead Principal Staff Software Developer Development Product Project Program Business Operations Marketing Sales Finance Financial Healthcare Health Clinical Nurse Nursing Registered Patient Care Customer Success Support Specialist Consultant Architect Scientist Science Machine Learning Artificial Intelligence Cloud Platform Systems System Design Strategy Strategic Growth Revenue Quality Assurance Testing Security Network Infrastructure Digital Technology Technical Professional Executive Director Head Chief Officer Founder Co-Founder Owner Partner Associate Vice President General Regional National Global Enterprise Commercial Industrial Manufacturing Supply Chain Logistics Human Resources People Talent Acquisition Recruitment Training Education Research Development Innovation Transformation Delivery Service Services Solutions Solution Consulting Advisory Risk Compliance Legal Audit Tax Accounting Payroll Benefits Compensation Procurement Vendor Client Account Relationship Partnership Alliance Channel Field Inside Outside Territory Area District Zone Division Department Team Group Unit Function Practice Center Centre Institute University College School Hospital Clinic Medical Dental Pharmacy Insurance Banking Capital Markets Investment Wealth Asset Portfolio Credit Risk Underwriting Claims Policy Regulatory Government Public Private Nonprofit Foundation Association Society Board Committee Council Commission Agency Bureau Office Bureau January February March April May June July August September October November December Monday Tuesday Wednesday Thursday Friday Saturday Sunday English Hindi Spanish French German LinkedIn Resume Profile About Featured Experience Skills Education Projects Certifications Open Work Hiring Recruiters Recruiter Search Visibility Keyword Keywords Proof Impact Results Outcome Outcomes Performance Excellence Operational Scalable Measurable Verified Proven Core Key Top Best High Low New Modern Advanced Basic Standard Custom Clean Clear Strong Fast Real True Full Part Time Remote Hybrid Onsite India Indian USA America American York Francisco Angeles Chicago Boston Seattle Austin Denver Atlanta Dallas Houston Phoenix Miami London Toronto Sydney Singapore Dubai Mumbai Delhi Bangalore Bengaluru Hyderabad Chennai Pune Kolkata Ahmedabad Remote First Second Third Next Last Recent Current Previous Former Future Today Tomorrow Weekly Monthly Daily Annual Quarterly Year Years Month Months Week Weeks Day Days Hour Hours Minute Minutes Headline Headlines Architecture Dive Demonstration Interactive Repository Video Intro Walkthrough Transfer Description Descriptions Present PDF URL II III IV Deep Dashboard Dashboards Case Study Studies Portfolio Website Websites Project Projects Platform Platforms Tool Tools Toolkit Guide Guides Playbook Framework Frameworks Model Models Engine Engines Pipeline Pipelines Workflow Workflows Report Reports Reporting Analysis Analyses Insight Insights Metric Metrics KPI KPIs ROI OKR OKRs SLA CRM ERP ATS SEO B2B B2C SaaS Align Alignment Target Role Roles Career Job Jobs Work Working Team Teams Stakeholder Stakeholders Leadership Ownership Accountability Clarity Storytelling Mentorship Communication Collaboration Innovation Integrity Passion Curiosity Creativity Empathy Trust Focus Discipline Consistency Patience Vision Purpose Culture Agility Momentum Precision Accuracy Reliability Scalability Efficiency Productivity Simplicity Flexibility Stability Transparency Adaptability Resilience Sustainability Diversity Inclusion Showcase Artifact Artifacts Career High Impact Live Demo Link Links Pin Pinned Section Sections Skills Skill Top Core Proven Verified Update Updates Add Adds Build Builds Built Create Creates Created Design Designs Designed Develop Develops Developed Deliver Delivers Delivered Drive Drives Driven Lead Leads Led Manage Manages Managed Support Supports Supported Help Helps Helped Work Works Worked Partner Partners Partnered Collaborate Collaborates Specialize Specializes Focus Focused Known Passionate Experienced Skilled Dedicated Committed Results Detail Customer Strong Excellent Solid Deep Broad Hands Practical Strategic Analytical Technical Professional Certified Licensed Registered Trained Educated Graduated Based Located Open Available Seeking Looking Exploring Interested Excited Eager Ready Happy Glad Proud Honored Thrilled Welcome Thanks Thank Please Feel Reach Connect Contact Let Lets').split(/\s+/))
// Round-5 false-positive fix: aam business acronyms + banner/featured/
// headline ke aam English shabd + role-title/domain vocabulary safe hain.
// Ye sirf caps-guard ke liye hai — lexicon skill claim (SQL/Tableau...)
// proven-check se hi guzrega. Invented acronym (FROBNICATE) ya invented
// naam (Zorblax) is list mein nahi, wo ab bhi pakda jayega.
for (const w of ('NPS CSAT AHT ARR CAC LTV MRR DAU MAU WAU CTR CPC CPM CPA ROAS EBITDA EBIT API SDK CLI KPI OKR SLA CRM ERP ATS SEO SEM GMV TAT FRT QA QC UI UX HR IT B2B B2C D2C SaaS PaaS IaaS churn Churn Retention Acquisition Activation Engagement Conversion Funnel Pipeline Revenue Profit Profits Margin Margins Cost Costs Savings Saving Budget Budgets Forecast Forecasting Pricing Billing Payments Payment Fraud Risk Compliance Audit Tax Treasury Payroll Benefits Compensation Recruiting Onboarding Training Enablement Procurement Logistics Warehouse Inventory Merchandising Retail Wholesale Commerce Lending Credit Insurance Banking Pharmacy Clinical Patient Healthcare Pharma Biotech Automotive Energy Utilities Telecom Media Entertainment Gaming Travel Hospitality Estate Construction Agriculture Education Government Defense Aerospace Decisions Decision Journey Journeys Story Stories Path Paths Roadmap Roadmaps Vision Mission Values Value Future World Together Better Smarter Faster Stronger Simpler Clearer Success Successful Excellence Experience Experiences Expertise Knowledge Learning Problem Problems Challenge Challenges Opportunity Opportunities Idea Ideas Action Actions Change Changes Progress Turning Improved Improving Cutting Boosting Unlocking Powering Fueling Shaping Bridging Connecting Simplifying Streamlining Accelerating Empowering Enabling Guiding Solving Serving Growing Scaling Reducing Increasing Maximizing Optimizing Transforming Crafting Making Building Creating Delivering Driving Leading Helping Reporting Insights Translator Translators Evangelist Advocate Champions Champion Ambassador Specialist Specialists Coordinator Coordinators Administrator Administrators Representative Representatives Executive Executives Officer Officers Associate Associates Intern Interns Graduate Graduates Trainee Trainees Held Titles Title Role Roles Job Jobs Career Careers Work Works Team Teams People Person Persons Group Groups Company Companies Organization Organizations Organisation Organisations Department Departments Division Divisions Unit Units Function Functions Practice Practices Center Centers Centre Centres Office Offices Branch Branches Region Regions Regional Global National Local Market Markets Industry Industries Sector Sectors Domain Domains Field Fields Area Areas Focus Passion Purpose Drive Results Result Outcome Outcomes Impact Impacts Quality Service Services Customer Customers Client Clients User Users Member Members Partner Partners Vendor Vendors Stakeholder Stakeholders Leader Leaders Leadership Management Manager Managers Director Directors Head Heads Chief Chiefs Founder Founders Owner Owners Professional Professionals Expert Experts Consultant Consultants Advisor Advisors Analyst Analysts Engineer Engineers Developer Developers Designer Designers Architect Architects Scientist Scientists Researcher Researchers Writer Writers Editor Editors Teacher Teachers Trainer Trainers Coach Coaches Mentor Mentors Speaker Speakers Author Authors Creator Creators Builder Builders Maker Makers Thinker Thinkers Doer Doers Solver Solvers Planner Planners Strategist Strategists Operator Operators Practitioner Practitioners Generalist Generalists Versatilist Over Raw Live Demo Demos Case Cases Study Studies Portfolio Portfolios Project Projects Product Products Platform Platforms Program Programs Initiative Initiatives Campaign Campaigns Launch Launches Release Releases Update Updates Feature Features Solution Solutions System Systems Tool Tools Toolkit Toolkits Framework Frameworks Model Models Engine Engines Workflow Workflows Process Processes Method Methods Approach Approaches Practice Practices Standard Standards Best Better Good Great Excellent Outstanding Exceptional Remarkable Proven Verified Trusted Reliable Scalable Secure Robust Flexible Agile Lean Smart Intelligent Innovative Creative Modern Digital Data Driven Focused Oriented Based Led First Ready Native Powered Enabled Supported Backed').split(/\s+/)) COMMON_CAPS.add(w)


// Normal sentence-start words (About grammar) — ye tool claim NAHI hain.
// Unknown capitalized word sentence ke start par tabhi flag hoga jab shape
// (CamelCase/ALL-CAPS/digit) ya tool-context (expertise/powers/is my primary
// tool...) use tool jaisa dikhaye. Proven skill/company (corpus) hamesha safe.
const SENTENCE_STARTERS = new Set(('The My Our Your His Her Their This That These Those It Its As At In On For With Without By From To Across Over Under After Before During Through Within Between Among Against About Into Onto Upon Per Via And But Or So Yet If When While Because Although Though Since Unless Until Whether Both Either Neither Not No Yes Also Additionally Furthermore Moreover However Therefore Thus Hence Meanwhile Currently Previously Recently Formerly Today Now Then Here There Where Why How What Who Whom Which Whose All Any Each Every Some Many Most More Less Few Several Another Other Others One Two Three First Second Third Next Last Building Helping Working Leading Driving Delivering Creating Designing Developing Managing Supporting Partnering Collaborating Specializing Focused Known Passionate Experienced Skilled Proven Dedicated Committed Results Driven Detail Oriented Data Driven Customer Focused Team Player Strong Excellent Solid Deep Broad Hands Practical Strategic Analytical Technical Professional Certified Licensed Registered Trained Educated Graduated Based Located Open Available Seeking Looking Exploring Interested Excited Eager Ready Happy Glad Proud Honored Thrilled Welcome Thanks Thank Please Feel Reach Connect Contact Let Lets Teamwork Collaboration Communication Leadership Innovation Integrity Passion Curiosity Ownership Accountability Quality Excellence Growth Learning Mentoring Coaching Teaching Writing Speaking Presenting Research Analysis Reporting Automation Optimization Transformation Delivery Execution Planning Strategy Operations Finance Marketing Sales Engineering Product Design Support Success Service Business Healthcare Clinical Patient Customer Client Stakeholder Executive Senior Junior Principal Staff Lead Chief Head Director Manager Analyst Engineer Developer Consultant Architect Scientist Specialist Associate Partner Founder Owner Storytelling Mentorship Clarity Empathy Creativity Adaptability Resilience Transparency Trust Focus Discipline Consistency Patience Humility Courage Vision Purpose Culture Diversity Inclusion Sustainability Agility Velocity Momentum Precision Accuracy Reliability Scalability Efficiency Productivity Simplicity Flexibility Stability Crafting Turning Translating Connecting Simplifying Streamlining Accelerating Enabling Empowering Guiding Advising Consulting Analyzing Measuring Tracking Improving Reducing Increasing Automating Integrating Migrating Scaling Optimizing Transforming Modernizing Architecting Engineering Shipping Launching Owning Update Add Align Pin Showcase Set Use Using Bring Bringing Make Making Take Taking Keep Keeping Ensure Ensuring').split(/\s+/))

// Round-6: common-word check case-insensitive hai (DATA/SALES aam shabd
// hain, invented acronym nahi). Kuch aur aam acronym/tagline shabd bhi.
for (const w of ('HIPAA SOX YoY QoQ WBR QBR FCR ESAT DSAT AOV North South East West Central Europe Asia Africa Australia Canada Mexico Brazil Japan China Germany France Spain Italy Netherlands Ireland Switzerland Sweden Norway Denmark Finland Poland Portugal Greece Turkey Egypt Nigeria Kenya Israel UAE Qatar Kuwait Oman Bahrain Pakistan Bangladesh Nepal Sri Lanka Vietnam Thailand Malaysia Indonesia Philippines Korea Taiwan Expert Expertise Google Microsoft Amazon Apple Meta Netflix Uber Airbnb Spotify Adobe Oracle IBM Intel Nvidia Specializing Specialising Skilled Apache Hello Geography Regions Territories Countries Continents Americas EMEA APAC LATAM Worldwide Nationwide Signal Signals Narrative Narratives Craft Lens Compass Cohort Cohorts Segment Segments Variance Modeling Modelling Aspiring Complex Simple Clearly Explained Without Noise Chaos Faster Wrapped Review Reviews Reporting Time Ship Teams Question Questions Answer Answers Number Numbers People Actually Understand Less More Messy Spreadsheet Spreadsheets Automated Automation Weekly Monthly Daily Customer Churn Deep Dive Pricing Onboarding Funnel Cohort Retention Activation').split(/\s+/)) COMMON_CAPS.add(w)
// Round-8 FP: sheher/state list, banner tagline verbs safe hain
for (const w of ('Texas California Washington Oregon Nevada Arizona Utah Colorado Wyoming Montana Idaho Nebraska Kansas Oklahoma Arkansas Louisiana Mississippi Alabama Georgia Florida Carolina Virginia Maryland Delaware Pennsylvania Jersey York Connecticut Massachusetts Vermont Hampshire Maine Ohio Michigan Indiana Illinois Wisconsin Minnesota Iowa Missouri Kentucky Tennessee Jaipur Indore Surat Nagpur Lucknow Kanpur Patna Bhopal Vadodara Ludhiana Agra Nashik Ranchi Meerut Rajkot Srinagar Amritsar Allahabad Prayagraj Howrah Coimbatore Jabalpur Gwalior Vijayawada Jodhpur Madurai Raipur Kota Guwahati Chandigarh Mysuru Mysore Thiruvananthapuram Kochi Cochin Visakhapatnam Vizag Bhubaneswar Dehradun Goa Kerala Karnataka Maharashtra Gujarat Rajasthan Punjab Haryana Telangana Andhra Pradesh Tamil Nadu West Bengal Bihar Odisha Assam Jharkhand Chhattisgarh Uttarakhand Himachal Pradesh Think Build Ship Create Grow Scale Dream Dare Imagine Explore Discover Deliver Innovate Simplify Automate Transform Design Code Launch Learn Teach Lead Serve Win Play Stay Focus Breathe Smile Repeat Hustle Grind Rise Shine Thrive Flourish Excel').split(/\s+/)) COMMON_CAPS.add(w)
// Round-9 FP exact safe: geography multiword, company multiword, adjective,
// tagline ('Beautiful Dashboards', 'Curious Data Analyst', 'Mumbai Monsoon
// Diaries', 'From Surat To Silicon Valley', 'Ex-Teacher turned ...')
for (const w of ('Figure Figures Six Seven USD INR Beautiful Curious Monsoon Diaries Silicon Valley Teacher Turned OpenToWork Salt Lake City Fort Worth San Francisco Goldman Sachs Morgan Stanley Heart Scale Home Work Night Alumnus Alumni Formerly Previously Bank Indicators Indicator Plant Plants Vine Garden').split(/\s+/)) COMMON_CAPS.add(w) // Round-23 world bank/leading indicators FP
const COMMON_LOWER = new Set([...COMMON_CAPS, ...SENTENCE_STARTERS].map((w) => w.toLowerCase()))
// Round-13 metric shabd invented tool nahi hain — Saved twenty hours
// metric pattern se hatege, caps guard se aadha nahi katega.
for (const w of 'bca mca btech mtech bsc msc bba mba bcom mcom phd top5 top10 opencourseware mit ocw exceptional outstanding foremost accomplished esteemed keynote published sought regarded unmatched seasoned influencer battle tested market leading demand star go to saved saving twenty thirty forty fifty sixty seventy eighty ninety hundred hours hrs hr weekly week award winning elite athlete evangelist renowned aficionado sorcerer magician unicorn maven virtuoso weapon weapons secret whisperer acclaimed legendary trailblazer visionary faang pioneer celebrated distinguished prominent iconic mastermind whiz prodigy powerhouse ace superpower rockstar sauce'.split(' ')) COMMON_LOWER.add(w) // round-18/19/20 prestige corpus-check se, caps se aadha nahi
// Round-8: employer/company list context — known companies + company-shape
// suffix. 'Deloitte, Accenture and Infosys' headline mein employer list hai,
// invented tool list nahi. Geography list bhi alag context hai.
const KNOWN_COMPANIES = new Set(('google microsoft amazon apple meta netflix uber airbnb spotify adobe oracle ibm intel nvidia deloitte accenture infosys tcs wipro hcl techmahindra cognizant capgemini ibm pwc kpmg ey mckinsey bain bcg goldmansachs goldman sachs jpmorgan morganstanley morgan stanley flipkart zomato swiggy paytm phonepe razorpay cred zerodha groww meesho ola uber lyft doordash instacart salesforce servicenow workday sap samsung sony lg dell hp lenovo cisco vmware paypal visa mastercard amex citibank hsbc barclays wells fargo bankofamerica').split(/\s+/))
const COMPANY_SUFFIX = new Set(['technologies','technology','systems','solutions','labs','consulting','group','inc','ltd','llc','corp','corporation','company','industries','enterprises','partners','ventures','holdings','international','global','services','software','analytics','digital','networks','infotech','softwares'])
const GEOGRAPHY_WORDS = new Set(('jaipur indore surat nagpur lucknow kanpur patna bhopal vadodara ludhiana agra nashik ranchi meerut rajkot srinagar amritsar prayagraj allahabad howrah coimbatore jabalpur gwalior vijayawada jodhpur madurai raipur kota guwahati chandigarh mysuru mysore kochi cochin visakhapatnam vizag bhubaneswar dehradun goa mumbai delhi bangalore bengaluru hyderabad chennai pune kolkata ahmedabad austin texas dallas houston chicago boston seattle denver atlanta phoenix miami london toronto sydney singapore dubai remote hybrid onsite india usa america california washington oregon nevada arizona utah colorado georgia florida virginia maryland pennsylvania ohio michigan illinois wisconsin minnesota missouri kentucky tennessee kerala karnataka maharashtra gujarat rajasthan punjab haryana telangana bihar odisha assam jharkhand chhattisgarh uttarakhand salt lake city fort worth san francisco silicon valley').split(/\s+/))
// Items/reason ke first token ke liye aam English sentence-starters —
// 'Shows/Proves/Gives...' jaisi asal reason mangling nahi hogi, lekin
// unknown naam (Zorblax) first token par ab bhi pakda jayega.
const FIRST_TOKEN_SAFE = new Set(('Shows Showcases Demonstrates Highlights Proves Gives Humanizes Visually Spotlights Illustrates Explains Signals Communicates Presents Features Covers Includes Adds Builds Creates Delivers Helps Makes Turns Brings Allows Enables Supports Strengthens Reinforces Validates Documents Captures Tells Shares Offers Provides Drives Powers Designed Built Created Developed Led Managed Partnered Worked Focused Specialized Known Passionate Experienced Certified Verified Proven Trusted Recognized Award Winning Published Featured Selected Chosen Invited Speaking Writing Teaching Mentoring Coaching Consulting Advising Analyzing Measuring Tracking Improving Reducing Increasing Automating Integrating Scaling Optimizing Transforming Modernizing Architecting Engineering Shipping Launching Owning Clearly Quickly Instantly Directly Easily Simply Finally Recently Currently Previously Together Start Stop Avoid Remember Consider Try Ask Check Review Audit Refresh Rewrite Reorder Move Remove Delete Hide Show Display List Name Title Tag Link Connect Reach Follow Join Attend Register Apply Submit Share Post Publish Comment Engage Network Learn Grow Practice Prepare Plan Organize Prioritize Focus Lead Manage Build Create Design Develop Deliver Drive Support Help Make Turn Translate Simplify Streamline Accelerate Enable Empower Guide Solve Serve Reduce Increase Maximize Optimize Transform Craft').split(/\s+/).map((w) => w.toLowerCase()))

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
  const provenKeys = new Set(provenSkillNames(profile, resumeContext, 1000).map(canonicalSkillKey))
  const corpus = sourceCorpus(profile, resumeContext)
  const inCorpus = (term) => termInText(term, corpus)
  const isProven = (s) => isProvenSkill(s, provenKeys, corpus)
  const yoe = verifiedYoe(profile, resumeContext)

  // Asal JD/target/held titles exact-match par caps-guard se exempt —
  // warna 'Analytics Translator' jaisa asal title mangling ho jayega.
  // Exemption sirf poori title string par hai, skill claim par nahi.
  const knownTitles = [
    ...arr(resumeContext?.jdTitles), ...arr(resumeContext?.targetHeldTitles),
    ...arr(resumeContext?.keywordAlignment?.jdTitles),
    ...arr(resumeContext?.keywordAlignment?.targetHeldTitles),
    resumeContext?.targetRole,
    ...arr(resumeContext?.canonicalResume?.experience || resumeContext?.canonicalResume?.experiences)
      .map((e) => e?.role || e?.title),
  ].filter((t) => typeof t === 'string' && t.trim()).map((t) => t.trim())
  const knownTitleKeys = new Set(knownTitles.map(normKey))
  // Round-6 task-3: exact known JD/target/held title items/itemGroups mein
  // lexicon check se bhi exempt hai ('Tableau Analyst' asal JD title ho to
  // jyon-ka-tyon rahega). Exemption SIRF items field par hai — headline/
  // banner mein wahi unproven tool claim ab bhi pakda jayega, aur sirf
  // 'Tableau' (bina known title ke) item mein bhi pakda jayega.
  const inventedLexiconIn = (text, field) => {
    if (/\.items$/.test(String(field || '')) && knownTitleKeys.has(normKey(text))) return []
    // Round-9 single-letter R: sirf skill-context claim pakdo ('R | SQL',
    // 'in R', 'R programming') — 'R&D'/'Section R' FP nahi.
    const rClaim = /(?:^|[|·•\n,;/+\-–—(\[])\s*R\s*(?=[|·•\n,;/+\-–—)\]]|$)/m.test(text) ||
      /\b(?:in|with|using|expert|expertise|proficient|skills?)\b[^.\n]{0,30}\bR\b/.test(text) ||
      /\bR\s+(?:programming|language|dashboards?|models?|scripts?|analysis|developer|engineer|expert|skills?)\b/.test(text)
    return [...new Set(KNOWN_SKILLS)].filter((s) => {
      if (s === 'R') return rClaim && !isProven(s)
      // Round-10 'go-to' phrase Go skill claim nahi hai
      if (s === 'Go') {
        const goClaim = [...String(text).matchAll(/\bGo\b(?![- ](?:to|live)\b)/g)].length > 0 &&
          !/^\s*go[- ]to\b/i.test(text) || /\bGo\s+(?:services?|backend|apis?|developer|engineer|programming|language)\b/.test(text) ||
          /\b(?:in|with|using|expertise|proficient|skills?)\b[^.\n]{0,30}\bGo\b/.test(text)
        return goClaim && !isProven(s)
      }
      return termInText(s, text) && !isProven(s)
    })
  }
  // Non-lexicon capitalized tool names: headline segments + about mid-sentence caps
  // Round-4 caps guard SAARE paste fields par: bannerTagline, experience
  // bullets, featured titles, visibilityTricks advice/items, profileRedFlags,
  // about/headline. Sentence-start bypass bhi pakdo: comma-list
  // ('Zorblax, Frobnicator and SQL...'), hyphen ('ZorblaxDB-powered...'),
  // lowercase tool-context ('zorblaxdb powers...'). Abstract nouns
  // (Storytelling/Mentorship/Clarity drives/powers) starter list mein safe.
  // Plain 'Zorblax helps...' jaan-bujh kar conservative miss (manifest note).
  const inventedCapsIn = (text, field) => {
    const f = String(field || '')
    // category/trick labels title-case hote hain — wahan caps guard nahi (lexicon phir bhi)
    if (/\.(category|trick|formula|status|type|dates|callToAction|designAdvice|where|doNotChange)$/.test(f)) return []
    const out = new Set()
    const isSafeWord = (t) => !t || t.length < 3 || COMMON_LOWER.has(String(t).toLowerCase()) ||
      ['lies', 'extensively', 'closely'].includes(String(t).toLowerCase()) || isProven(t)
    const cleanTok = (raw) => String(raw).replace(/^[^A-Za-z0-9+#]+/, '').replace(/[^A-Za-z0-9+#.\-–—]+$/, '').replace(/\.+$/, '')
    // Tool-shape: CamelCase / ALL-CAPS non-common / digit-symbol wala naam.
    // Q3/H2/FY2024/saal aam calendar shabd hain, tool-shape nahi.
    const toolShapeToken = (t) => {
      if (!t || isSafeWord(t)) return false
      if (/^[QH][1-4]$/i.test(t) || /^FY\d{2,4}$/i.test(t) || /^\d{4}$/.test(t) || /^\d+(?:\.\d+)?[KMB%]?$/i.test(t)) return false
      if (/^Mc[A-Z][a-z]+$/.test(t) || /^Mac[A-Z][a-z]+$/.test(t)) return false
      return /[a-z][A-Z]/.test(t) || /^[A-Z]{3,}$/.test(t) ||
        (/[0-9]/.test(t) && /[A-Za-z]/.test(t)) || /[+#]/.test(t) || /\.[A-Za-z]/.test(t)
    }
    const checkToken = (tok) => {
      for (const part of String(tok).split(/[-–—]/)) {
        const t = part.replace(/[^A-Za-z0-9+#.]/g, '').replace(/\.+$/, '')
        if (isSafeWord(t)) continue
        if (/^[A-Z][a-z]+(?:[A-Z][a-z]*)*$/.test(t) || /^[A-Z]{3,}$/.test(t) || toolShapeToken(t)) out.add(t)
      }
    }
    // Round-9 employer claim: 'at Google', 'ex Google', 'Formerly at/
    // Previously Google', about 'worked at Google', 'Google alumnus' —
    // corpus mein company proof ho to safe, warna flag+remove.
    const employerClaimsIn = (src) => {
      const found = new Set()
      // Round-30 tool proof employer claim prove nahi karega:
      // Google Analytics/AWS proven ho to bhi Former Google /
      // Google alumnus employer-context corpus se hi prove hoga
      const employerCorpus30 = corpus
        .replace(/\bgoogle\s+(analytics|sheets|cloud|docs|drive|ads|tag\s+manager|bigquery|workspace)\b/gi, ' ')
        .replace(/\bmicrosoft\s+(excel|office|azure|teams|word|powerpoint|power\s+bi|365)\b/gi, ' ')
        .replace(/\bamazon\s+(web\s+services|s3|ec2|lambda|redshift|quicksight)\b/gi, ' ')
        .replace(/\bapple\s+(ios|macos|swift|xcode)\b/gi, ' ')
        .replace(/\bmeta\s+(ads|business\s+suite|pixel)\b/gi, ' ')
      const companyOk = (name) => {
        const first = String(name || '').trim().split(/\s+/)[0] || ''
        if (!first) return true
        if (termInText(name, employerCorpus30) ||
            termInText(first, employerCorpus30)) return true
        if (KNOWN_COMPANIES.has(first.toLowerCase())) return false
        return COMMON_LOWER.has(first.toLowerCase()) || GEOGRAPHY_WORDS.has(first.toLowerCase())
      }
      const addClaim = (phrase, company) => { if (!companyOk(company)) found.add(phrase.trim()) }
      for (const m of src.matchAll(/\b(Formerly|Previously|Former|Ex)[- ](?:at\s+)?([A-Z][A-Za-z0-9]+(?:\s+(?!(?:Data|Business|Product|Software|Senior|Lead|Principal|Staff|Engineering|Analytics|Cloud|AI|ML|Machine|Financial|Marketing|Sales|Operations|Customer|Technical|Full|Backend|Frontend|DevOps|Security|Quality|Project|Program|Human|Supply|Clinical|Healthcare|Analyst|Engineer|Manager|Developer|Scientist|Designer|Consultant|Architect|Specialist)\b)[A-Z][A-Za-z0-9]+)?)\b/gi)) {
        addClaim(m[0], m[2])
      }
      for (const m of src.matchAll(/\b(?:worked|working|works|employed)\s+(at\s+([A-Z][A-Za-z0-9]+(?:\s+(?!(?:Data|Business|Product|Software|Senior|Lead|Principal|Staff|Engineering|Analytics|Cloud|AI|ML|Machine|Financial|Marketing|Sales|Operations|Customer|Technical|Full|Backend|Frontend|DevOps|Security|Quality|Project|Program|Human|Supply|Clinical|Healthcare|Analyst|Engineer|Manager|Developer|Scientist|Designer|Consultant|Architect|Specialist)\b)[A-Z][A-Za-z0-9]+)?))\b/g)) {
        addClaim(m[1], m[2])
      }
      for (const m of src.matchAll(/\b(?:worked|working|works|employed)\s+(at\s+(google|microsoft|amazon|apple|meta|netflix|uber|airbnb|spotify|adobe|oracle|ibm|intel|nvidia|deloitte|accenture|infosys|tcs|wipro|cognizant|capgemini|flipkart|zomato|swiggy|salesforce|servicenow|workday|sap|paypal|visa|mastercard|mckinsey|bain|bcg))\b/gi)) {
        addClaim(m[1], m[2])
      }
      for (const m of src.matchAll(/\b([A-Z][A-Za-z0-9]+(?:\s+(?!(?:Data|Business|Product|Software|Senior|Lead|Principal|Staff|Engineering|Analytics|Cloud|AI|ML|Machine|Financial|Marketing|Sales|Operations|Customer|Technical|Full|Backend|Frontend|DevOps|Security|Quality|Project|Program|Human|Supply|Clinical|Healthcare|Analyst|Engineer|Manager|Developer|Scientist|Designer|Consultant|Architect|Specialist)\b)[A-Z][A-Za-z0-9]+)?)\s+(alumnus|alumna|alumni|alum|veteran|experience)\b/g)) {
        // Round-10 'Google experience/alum/veteran' employer claim
        if (KNOWN_COMPANIES.has(m[1].trim().split(/\s+/)[0].toLowerCase()) ||
            ['alum', 'veteran', 'alumnus', 'alumna', 'alumni'].includes(m[2].toLowerCase())) {
          addClaim(m[0], m[1])
        }
      }
      // Round-10 'worked for Google'
      for (const m of src.matchAll(/\b(?:worked|working|works|employed)\s+(for\s+([A-Z][A-Za-z0-9]+(?:\s+(?!(?:Data|Business|Product|Software|Senior|Lead|Principal|Staff|Engineering|Analytics|Cloud|AI|ML|Machine|Financial|Marketing|Sales|Operations|Customer|Technical|Full|Backend|Frontend|DevOps|Security|Quality|Project|Program|Human|Supply|Clinical|Healthcare|Analyst|Engineer|Manager|Developer|Scientist|Designer|Consultant|Architect|Specialist)\b)[A-Z][A-Za-z0-9]+)?))\b/g)) {
        addClaim(m[1], m[2])
      }
      for (const m of src.matchAll(/\b(?:worked|working|works|employed)\s+(for\s+(google|microsoft|amazon|apple|meta|netflix|uber|airbnb|spotify|adobe|oracle|ibm|intel|nvidia|deloitte|accenture|infosys|tcs|wipro|cognizant|capgemini|flipkart|zomato|swiggy|salesforce|servicenow|workday|sap|paypal|visa|mastercard|mckinsey|bain|bcg))\b/gi)) {
        addClaim(m[1], m[2])
      }
      // Round-10 'Google Data Analyst' / 'Microsoft Certified...' —
      // known company + role/certified prefix employer/cert claim hai.
      // Removal sirf company (+Certified) ka, role bacha rahega.
      // Round-28 guard employer analyst: Google/Amazon/McKinsey
      // analyst jaisa company+role bhi employer claim hai (corpus
      // mein company na ho to strip, role bacha rahega)
      for (const m of src.matchAll(/\b(Google|Microsoft|Amazon|Apple|Meta|Netflix|Uber|Airbnb|Spotify|Adobe|Oracle|IBM|Intel|Nvidia|Deloitte|Accenture|Infosys|TCS|Wipro|Cognizant|Capgemini|Flipkart|Zomato|Swiggy|Salesforce|ServiceNow|Workday|SAP|PayPal|Visa|Mastercard|McKinsey|Bain|BCG|Goldman Sachs|Morgan Stanley|JPMorgan|JP Morgan|PwC|EY|KPMG|Tesla|Stripe|Palantir|Razorpay|CRED|PhonePe|Zerodha|Freshworks|BlackRock|Citadel|Two Sigma)\s+(Certified|Data|Business|Product|Software|Senior|Lead|Principal|Staff|Engineering|Analytics|Cloud|AI|ML|Machine|Financial|Marketing|Sales|Operations|Customer|Technical|Full|Backend|Frontend|DevOps|Security|Quality|Project|Program|Human|Supply|Clinical|Healthcare|Analyst|Engineer|Developer|Scientist|Designer|Consultant|Architect|Specialist|Manager|Employee|Intern|Associate|Alumnus|Alumna)\b/gi)) {
        // Round-29 FP tool-claim: Google Analytics / Amazon Web
        // Services / Microsoft Excel analyst mein tool naam
        // bachega, employer claim nahi hai
        if (/^google$/i.test(m[1]) && /^analytics$/i.test(m[2])) continue
        if (/^amazon$/i.test(m[1]) &&
            /^\s+web\s+services\b/i.test(src.slice(m.index + m[0].length))) continue
        addClaim(m[2] === 'Certified' ? `${m[1]} Certified` : m[1], m[1])
      }
      // Round-29 tool analyst FP + employer bare role shapes
      for (const m of src.matchAll(/\b(JP Morgan|PwC|EY|KPMG|Tesla|Stripe|Palantir|Razorpay|CRED|PhonePe|Zerodha|Freshworks)\b/g)) {
        const after29 = src.slice(m.index + m[0].length)
        if (/^\s+(analyst|engineer|developer|scientist|designer|consultant|architect|specialist|manager|employee|intern|associate|alumnus|alumna|certified|trained)\b/i.test(after29) ||
            /\b(at|@|from|ex[- ]|former)\s*$/i.test(src.slice(Math.max(0, m.index - 12), m.index))) {
          addClaim(m[1], m[1])
        }
      }
      // Round-10 'Data Analyst @ Google' / '— Google' trailing company
      for (const m of src.matchAll(/@\s*([A-Z][A-Za-z0-9]+(?:\s+(?!(?:Data|Business|Product|Software|Senior|Lead|Principal|Staff|Engineering|Analytics|Cloud|AI|ML|Machine|Financial|Marketing|Sales|Operations|Customer|Technical|Full|Backend|Frontend|DevOps|Security|Quality|Project|Program|Human|Supply|Clinical|Healthcare|Analyst|Engineer|Manager|Developer|Scientist|Designer|Consultant|Architect|Specialist)\b)[A-Z][A-Za-z0-9]+)?)\b/g)) {
        addClaim(m[0], m[1])
      }
      for (const m of src.matchAll(/(?:^|[|·•]\s*|[-–—]\s*)(Google|Microsoft|Amazon|Apple|Meta|Netflix|Uber|Airbnb|Spotify|Adobe|Oracle|IBM|Intel|Nvidia|Deloitte|Accenture|Infosys|TCS|Wipro|Cognizant|Capgemini|Flipkart|Zomato|Swiggy|Salesforce|ServiceNow|Workday|SAP|PayPal|Visa|Mastercard|McKinsey|Bain|BCG)\s*$/g)) {
        addClaim(m[1], m[1])
      }
      for (const m of src.matchAll(/\b(alumnus|alumna|alumni)\s+of\s+([A-Z][A-Za-z0-9]+)\b/g)) {
        addClaim(m[0], m[2])
      }
      // Round-11 employer shapes: (Google) paren, Google Inc/LLC,
      // Google-trained/trained at Google, Fortune 500 company claim.
      for (const m of src.matchAll(/\(\s*(Google|Microsoft|Amazon|Apple|Meta|Netflix|Uber|Airbnb|Spotify|Adobe|Oracle|IBM|Intel|Nvidia|Deloitte|Accenture|Infosys|TCS|Wipro|Cognizant|Capgemini|Flipkart|Zomato|Swiggy|Salesforce|ServiceNow|Workday|SAP|PayPal|Visa|Mastercard|McKinsey|Bain|BCG)\s*\)/g)) {
        addClaim(`(${m[1]})`, m[1])
      }
      for (const m of src.matchAll(/\b(Google|Microsoft|Amazon|Apple|Meta|Netflix|Uber|Airbnb|Spotify|Adobe|Oracle|IBM|Intel|Nvidia|Deloitte|Accenture|Infosys|TCS|Wipro|Cognizant|Capgemini|Flipkart|Zomato|Swiggy|Salesforce|ServiceNow|Workday|SAP|PayPal|Visa|Mastercard|McKinsey|Bain|BCG)\s+(Inc\.?|LLC|Ltd\.?|Corp\.?|Corporation|Company)\b/g)) {
        addClaim(m[0], m[1])
      }
      for (const m of src.matchAll(/\b(Google|Microsoft|Amazon|Apple|Meta|Netflix|Uber|Airbnb|Spotify|Adobe|Oracle|IBM|Intel|Nvidia|Deloitte|Accenture|Infosys|TCS|Wipro|Cognizant|Capgemini|Flipkart|Zomato|Swiggy|Salesforce|ServiceNow|Workday|SAP|PayPal|Visa|Mastercard|McKinsey|Bain|BCG)[- ](trained|certified|educated)\b/gi)) {
        addClaim(m[0], m[1])
      }
      for (const m of src.matchAll(/\btrained\s+(?:at|by)\s+(Google|Microsoft|Amazon|Apple|Meta|Netflix|Uber|Airbnb|Spotify|Adobe|Oracle|IBM|Intel|Nvidia|Deloitte|Accenture|Infosys|TCS|Wipro|Cognizant|Capgemini|Flipkart|Zomato|Swiggy|Salesforce|ServiceNow|Workday|SAP|PayPal|Visa|Mastercard|McKinsey|Bain|BCG)\b/gi)) {
        addClaim(m[0], m[1])
      }
      // Round-30 prestige Forbes 30 under 30 corpus phrase
      // proof bina strip hoga
      for (const m of src.matchAll(/\bForbes\s+(?:30\s+under\s+30|under\s+30|list|featured|honou?ree)\b/gi)) {
        if (!/forbes/i.test(corpus)) found.add(m[0].trim())
      }
      // Round-31 prestige demonym Amazonian/Googler employer
      // claim hai (tool proof employer prove nahi karega) +
      // Best-selling author hyphen-fold strip
      for (const m of src.matchAll(/\b(Amazonian|Googler|Microsoftie|Netflixer)\b/g)) {
        addClaim(m[0], { Amazonian: 'Amazon', Googler: 'Google',
          Microsoftie: 'Microsoft', Netflixer: 'Netflix' }[m[1]])
      }
      // Round-32 prestige demonym IITian/IIM: institute claim
      // corpus proof bina strip (IITian/IIMian/NITian/BITSian
      // + IIT/IIM/NIT/BITS graduate/alumni/student)
      for (const m of src.matchAll(/\b(IITian|IIMian|NITian|BITSian)\b/g)) {
        addClaim(m[0], { IITian: 'IIT', IIMian: 'IIM',
          NITian: 'NIT', BITSian: 'BITS' }[m[1]])
      }
      for (const m of src.matchAll(/\b(IIT|IIM|NIT|BITS)\s+(graduate|alumni|alumnus|alumna|student|passout)\b/g)) {
        addClaim(m[0], m[1])
      }
      for (const m of src.matchAll(/\bbest[-_—– ]selling\s+author\b/gi)) {
        if (!/best[-_—– ]?selling/i.test(corpus)) found.add(m[0].trim())
      }
      for (const m of src.matchAll(/\bFortune\s*(?:500|100|1000|50)\b(?:\s+(?:company|companies|firm|organization|organisation|employer))?/gi)) {
        if (!inCorpus(m[0]) && !/fortune/i.test(corpus)) found.add(m[0].trim())
      }
      // Round-12 employer comma trailing / Google HQ / top-tier /
      // Microsoft Excel-Google Sheets prefix residue band. Excel/Sheets
      // proven ho to poora phrase safe rahega.
      const COMPANY_RE = '(?:Google|Microsoft|Amazon|Apple|Meta|Netflix|Uber|Airbnb|Spotify|Adobe|Oracle|IBM|Intel|Nvidia|Deloitte|Accenture|Infosys|TCS|Wipro|Cognizant|Capgemini|Flipkart|Zomato|Swiggy|Salesforce|ServiceNow|Workday|SAP|PayPal|Visa|Mastercard|McKinsey|Bain|BCG)'
      for (const m of src.matchAll(new RegExp(`,\\s*${COMPANY_RE}(?:\\s+(?:Inc\\.?|LLC|Ltd\\.?|Corp\\.?|HQ|Headquarters))?\\s*(?=$|\\|)`, 'g'))) {
        const comp = m[0].replace(/^,\s*/, '').split(/\s+/)[0]
        addClaim(m[0].trim(), comp)
      }
      for (const m of src.matchAll(new RegExp(`\\b${COMPANY_RE}\\s+(?:HQ|Headquarters)\\b`, 'g'))) {
        addClaim(m[0], m[0].split(/\s+/)[0])
      }
      for (const m of src.matchAll(/\btop[- ]tier\b/gi)) {
        if (!inCorpus(m[0]) && !/top[- ]tier/i.test(corpus)) found.add(m[0].trim())
      }
      if (!isProven('Excel')) {
        for (const m of src.matchAll(/\bMicrosoft\s+Excel\b/g)) {
          // Round-29 FP Microsoft Excel analyst tool-claim bachega
          if (/^\s+(analyst|engineer|developer|specialist|expert)\b/i.test(src.slice(m.index + m[0].length))) continue
          found.add(m[0])
        }
      }
      if (!isProven('Google Sheets')) {
        for (const m of src.matchAll(/\bGoogle\s+Sheets\b/g)) found.add(m[0])
      }
      // Round-29 FP Amazon Web Services analyst tool naam bachega
      // (employer claim alag se upar handle hota hai)
      // Round-13 guard residue: Google-based (company-based/driven/
      // powered), Google Cloud (GCP unproven ho to), Tier-1 claim —
      // corpus proof ho to safe, warna poora phrase flag+remove.
      for (const m of src.matchAll(new RegExp(`\\b${COMPANY_RE}[- ](based|driven|powered|first|native)\\b`, 'gi'))) {
        addClaim(m[0], m[0].split(/[- ]/)[0])
      }
      if (!isProven('Google Cloud Platform') && !isProven('GCP')) {
        for (const m of src.matchAll(/\bGoogle\s+Cloud\b(?!\s+Platform)/g)) found.add(m[0])
      }
      for (const m of src.matchAll(/\btier[- ]?1\b/gi)) {
        if (!inCorpus(m[0]) && !/tier[- ]?1/i.test(corpus)) found.add(m[0].trim())
      }
      // Round-14 guard residue: Tier-One / Fortune-500 / World-class
      // prestige claim poora phrase flag+remove (aadha residue nahi)
      for (const m of src.matchAll(/\btier[- ](one|1)\b/gi)) {
        if (!/tier[- ](one|1)/i.test(corpus)) found.add(m[0].trim())
      }
      for (const m of src.matchAll(/\bfortune[- ](500|100|1000|50)\b(?:\s+(?:company|companies|firm|organization|organisation|employer))?/gi)) {
        if (!/fortune/i.test(corpus)) found.add(m[0].trim())
      }
      for (const m of src.matchAll(/\bworld[- ]class\b/gi)) {
        if (!/world[- ]class/i.test(corpus)) found.add(m[0].trim())
      }
      // Round-15 prestige residue: Industry-leading / Best-in-class
      // poora phrase flag+remove (aadha residue nahi)
      for (const m of src.matchAll(/\bindustry[- ]leading\b/gi)) {
        if (!/industry[- ]leading/i.test(corpus)) found.add(m[0].trim())
      }
      for (const m of src.matchAll(/\bbest[- ]in[- ]class\b/gi)) {
        if (!/best[- ]in[- ]class/i.test(corpus)) found.add(m[0].trim())
      }
      // Round-16 prestige residue: Cutting-edge poora phrase flag
      // Round-17 prestige synonyms + emdash/underscore roop:
      // cutting—edge / cutting_edge / top-rated / premier / elite /
      // first-class / state-of-the-art / next-gen / game-changing /
      // revolutionary / award-winning / leading-edge
      for (const m of src.matchAll(/\b(?:cutting|leading)[-_—– ]edge\b|\btop[-_—– ]rated\b|\bfirst[-_—– ]class\b|\bstate[-_—– ]of[-_—– ]the[-_—– ]art\b|\bnext[-_—– ](?:gen|generation)\b|\bgame[-_—– ]changing\b|\baward[-_—– ]winning\b|\b(?:premier|elite|revolutionary)\b/gi)) {
        const norm = m[0].toLowerCase().replace(/[-_—– ]+/g, '[-_—– ]')
        // Round-18 FP: corpus mein award ho to award-winning safe;
        // elite athlete/sports context prestige claim nahi hai
        if (/award/i.test(m[0]) && /\baward/i.test(corpus)) continue
        if (/^elite$/i.test(m[0]) &&
            /^\s+(athlete|runner|marathon|sprinter|swimmer|cyclist|sports?)\b/i.test(src.slice(m.index + m[0].length))) continue
        if (/^premier$/i.test(m[0]) &&
            /^\s+(league|division|football|soccer)\b/i.test(src.slice(m.index + m[0].length))) continue
        // Round-26 FP first-class degree/honours degree classification hai
        if (/^first[-_—– ]class$/i.test(m[0]) &&
            /^\s+(degree|honours|honors|graduate|graduation)\b/i.test(src.slice(m.index + m[0].length))) continue
        if (!new RegExp(norm, 'i').test(corpus)) found.add(m[0].trim())
      }
      // Round-18 guru/thought leader/ninja/wizard/rockstar prestige —
      // corpus mein wahi shabd ho to safe, warna flag+remove
      for (const m of src.matchAll(/\b(?:thought[- ]leader|guru|ninja|wizard|rockstar|superstar)\b/gi)) {
        if (!new RegExp(m[0].replace(/[- ]/g, '[- ]'), 'i').test(corpus)) found.add(m[0].trim())
      }
      // Round-19 prestige: evangelist/renowned/aficionado/sorcerer/
      // magician/unicorn/maven/virtuoso + Google-level/company-level —
      // corpus mein wahi shabd/asal title ho to safe, warna flag+remove
      for (const m of src.matchAll(/\b(?:evangelist|renowned|aficionado|sorcerer|magician|unicorn|maven|virtuoso)\b/gi)) {
        // Round-20 FP unicorn startup: company-stage shabd prestige nahi
        if (/^unicorn$/i.test(m[0]) &&
            /^\s+(startup|start-up|company|firm)\b/i.test(src.slice(m.index + m[0].length))) continue
        if (!new RegExp(`\\b${m[0]}\\b`, 'i').test(corpus)) found.add(m[0].trim())
      }
      // Round-20 prestige family: whisperer/acclaimed/legendary/
      // trailblazer/visionary/FAANG/big-tech/secret-sauce/weapon-of-
      // choice/pioneer/celebrated/distinguished/prominent/iconic/
      // mastermind/whiz/prodigy/powerhouse/ace/superpower/rockstar —
      // poora phrase flag+remove, aadha residue nahi. Corpus mein wahi
      // shabd/asal title ho to safe.
      for (const m of src.matchAll(/\b(?:secret\s+sauce|weapon\s+of\s+choice|big[- ]tech|faang(?:[- ]level)?|whisperer|acclaimed|legendary|trailblazer|visionary|pioneer|celebrated|distinguished|prominent|iconic|mastermind|whiz|prodigy|powerhouse|superpower|rockstar)\b/gi)) {
        const norm = m[0].toLowerCase().replace(/[- ]+/g, '[- ]')
        if (!new RegExp(norm, 'i').test(corpus)) found.add(m[0].trim())
      }
      for (const m of src.matchAll(/\bace\b/gi)) {
        if (/^\s+(hardware|ventura)\b/i.test(src.slice(m.index + m[0].length))) continue
        if (!/\bace\b/i.test(corpus)) found.add(m[0].trim())
      }
      // Round-21 guard prestige: sought-after/in-demand/highly-regarded/
      // go-to/star/unmatched/market-leading/seasoned/battle-tested/
      // influencer — corpus proof ho to safe. FP: star schema,
      // influencer marketing, sought feedback verb roop.
      for (const m of src.matchAll(/\b(?:sought[- ]after|in[- ]demand|(?:highly|well)[- ]regarded|regarded\s+as|go[- ]to\s+(?:person|expert|analyst|engineer|developer|specialist|consultant|architect|scientist|manager|leader)|rising\s+star|star\s+(?:analyst|engineer|developer|performer|employee|player|scientist|designer|manager|consultant|architect|specialist)|unmatched|market[- ]leading|seasoned|battle[- ]tested|influencer)\b/gi)) {
        if (/^influencer$/i.test(m[0]) &&
            /^\s+marketing\b/i.test(src.slice(m.index + m[0].length))) continue
        const norm = m[0].toLowerCase().replace(/[- ]+/g, '[- ]')
        if (!new RegExp(norm, 'i').test(corpus)) found.add(m[0].trim())
      }
      // Round-22 guard exceptional/outstanding/leading/number one/
      // highly sought/foremost/accomplished/world residue/esteemed/
      // keynote/published/sought — poora phrase flag+remove, world
      // residue nahi bachega. FP: outstanding balance/issues, leading
      // to, published report/date corpus proof ho to safe.
      // Round-26 guard FP first-class degree/MIT OpenCourseWare/
      // top5/number one priority descriptive hai, prestige nahi
      // Round-25 guard #1/Premier League/Oxford comma/MIT license:
      // #1 analyst prestige hai, #1 priority/issue FP hai; Premier
      // League, Oxford comma, MIT license FP bachega
      for (const m of src.matchAll(/\b(?:exceptional|outstanding|foremost|accomplished|esteemed|world[- ](?:renowned|famous|leading|class)|world'?s\s+(?:best|leading|top|finest)|number[- ]one|no\.?\s*1|highly[- ]sought(?:[- ]after)?|sought[- ]after|keynote(?:\s+speaker)?|published\s+(?:author|writer|expert|analyst|engineer|scientist)|leading\s+(?:analyst|engineer|developer|expert|specialist|consultant|architect|scientist|manager|leader|authority|voice|figure))\b|#\s?1\b/gi)) {
        const after = src.slice(m.index + m[0].length)
        if (/^#\s?1$/i.test(m[0]) &&
            /^\s+(priority|issue|task|reason|step|question|problem|goal|concern|item)\b/i.test(after)) continue
        // Round-26 FP number one priority/issue descriptive hai
        if (/^(?:number[- ]one|no\.?\s*1)$/i.test(m[0]) &&
            /^\s+(priority|issue|task|reason|step|question|problem|goal|concern|item|focus)\b/i.test(after)) continue
        if (/^outstanding$/i.test(m[0]) &&
            // Round-24 outstanding headline/summary/profile issues
            // descriptive hai, prestige nahi
            /^\s+(balance|issues?|tasks?|items?|payments?|invoices?|tickets?|bugs?|requests?|headline|summary|profile|resume|about)\s+(issues?|gaps?|problems?|fixes|items?)\b/i.test(after)) continue
        if (/^outstanding$/i.test(m[0]) &&
            /^\s+(balance|issues?|tasks?|items?|payments?|invoices?|tickets?|bugs?|requests?)\b/i.test(after)) continue
        // Round-23 guard FP exceptional items (accounting term) /
        // world bank (employer) / leading indicators (economics)
        if (/^exceptional$/i.test(m[0]) &&
            /^\s+(items?|charges?|costs?|expenses?)\b/i.test(after)) continue
        if (/^leading\s+/i.test(m[0]) &&
            /^\s*(indicators?|indicator)\b/i.test(after.replace(/^\s+\S+/, ''))) continue
        const norm = m[0].toLowerCase().replace(/[- ]+/g, '[- ]')
        if (!new RegExp(norm, 'i').test(corpus)) found.add(m[0].trim())
      }
      // Round-23 guard Ivy League prestige + world bank/leading
      // indicators FP: Ivy (League) corpus bina flag, World Bank
      // employer aur leading indicators economics term safe hain
      for (const m of src.matchAll(/\bivy(?:[- ]league)?\b/gi)) {
        // Round-24 Ivy plant FP: ivy plant/vine/leaf prestige nahi
        if (/^ivy$/i.test(m[0]) &&
            /^\s+(plant|plants|vine|leaf|leaves|covered|wall|garden)\b/i.test(src.slice(m.index + m[0].length))) continue
        if (!/\bivy\b/i.test(corpus)) found.add(m[0].trim())
      }
      // Round-24 guard best/top prestige: Best analyst / Top
      // engineer corpus bina flag (best practices/effort FP bachega)
      // Round-33 FP Top performer poora bachega (bare top/best
      // performer prestige nahi hai, decision) — numbered
      // top5/top 10 performer neeche prestige rahega
      for (const m of src.matchAll(/\b(?:best|top)\s+(?:analyst|engineer|developer|expert|specialist|consultant|architect|scientist|manager|leader|professional|talent|employee|student|graduate)\b/gi)) {
        const norm = m[0].toLowerCase().replace(/[- ]+/g, '[- ]')
        if (!new RegExp(norm, 'i').test(corpus)) found.add(m[0].trim())
      }
      // Round-33 guard Certified/Licensed/Chartered/Registered
      // analyst/role unproven strip: corpus mein wahi credential
      // phrase na ho to poora phrase flag+remove hoga
      for (const m of src.matchAll(/\b(?:certified|licensed|licenced|chartered|registered)\s+(?:analyst|engineer|developer|expert|specialist|consultant|architect|scientist|manager|leader|professional|accountant|auditor|advisor|planner|therapist|nurse|teacher|trainer|coach)\b/gi)) {
        const norm = m[0].toLowerCase().replace(/[- ]+/g, '[- ]')
        if (!new RegExp(norm, 'i').test(corpus)) found.add(m[0].trim())
      }
      // Round-34 prestige decision: Senior/Principal/Staff/
      // Lead/Head/Chief/Director/VP/President/Founder
      // descriptive keep; Accredited/Approved/Authorized/
      // Endorsed/Recognized/Highly-rated/Expert/Master/
      // Champion/Winner/Leader/Pro/Professional/Famous/
      // Popular/Influential + Certified/Licensed data analyst
      // + Top-10 performer unproven strip (corpus mein wahi
      // phrase ho to safe). FP built/led/authored/top
      // performer bachega.
      for (const m of src.matchAll(/\b(?:certified|licensed|licenced|chartered|registered|accredited|approved|authorized|authorised|endorsed|recognized|recognised|highly[- ]rated|expert|master|champion|winner|leader|pro|professional|famous|popular|influential)\s+(?:data\s+|business\s+|product\s+|software\s+|senior\s+|lead\s+)?(?:analyst|engineer|developer|expert|specialist|consultant|architect|scientist|manager|leader|professional|accountant|auditor|advisor|planner|therapist|nurse|teacher|trainer|coach|performer)\b|\btop[- ]?10\s+(?:performer|analyst|engineer|developer|expert|specialist|consultant|architect|scientist|manager|leader|professional|talent|employee|student|graduate)\b/gi)) {
        const after34 = src.slice(m.index + m[0].length)
        if (/^master\b/i.test(m[0]) && /^\s+(?:degree|class|program|programme)\b/i.test(after34)) continue
        if (/^professional\b/i.test(m[0]) && /^\s+(?:summary|profile|experience|journey|development|background)\b/i.test(after34)) continue
        const norm = m[0].toLowerCase().replace(/[- ]+/g, '[- ]')
        if (!new RegExp(norm, 'i').test(corpus)) {
          const before34 = src.slice(0, m.index).match(/([A-Z][A-Za-z0-9]+)\s+$/)
          // Round-35 Expert + title segment: sirf Expert katega
          if (/^expert\s+(?:data|business|product|software|senior|lead)\s+/i.test(m[0])) found.add('Expert')
          else found.add(before34 && /^(?:certified|licensed|licenced|chartered|registered|accredited)\b/i.test(m[0])
            ? before34[1] + ' ' + m[0].trim() : m[0].trim())
        }
      }
      // Round-35 prestige: Prestigious/Remarkable/
      // Extraordinary/Phenomenal/Brilliant/Genius/Sage/Legend/
      // Icon/Hero/Maestro/Titan/Finest/Greatest/Ultimate/
      // Supreme/Peerless + Industry-Market-Category leader/
      // Domain expert/First-rank/All-India rank/Olympiad-
      // Hackathon-Competition-Contest-Trophy-Medal winner
      // unproven strip. Expert headline title segment bachega:
      // 'Expert Data Analyst' mein sirf Expert katega, Data
      // Analyst title segment rahega. FP built/led/top
      // performer/title descriptive bachega.
      for (const m of src.matchAll(/\b(?:prestigious|remarkable|extraordinary|phenomenal|brilliant|genius|sage|legend|icon|hero|maestro|titan|finest|greatest|ultimate|supreme|peerless)\s+(?:data\s+|business\s+|product\s+|software\s+|senior\s+|lead\s+)?(?:analyst|engineer|developer|expert|specialist|consultant|architect|scientist|manager|leader|professional|accountant|auditor|advisor|planner|therapist|nurse|teacher|trainer|coach|performer)\b|\b(?:industry|market|category)\s+leader\b|\bdomain\s+expert\b|\bfirst[- ]rank\b|\ball[- ]india\s+rank(?:\s*\d+)?\b|\b(?:olympiad|hackathon|competition|contest|trophy|medal)\s+winner\b/gi)) {
        const norm = m[0].toLowerCase().replace(/[- ]+/g, '[- ]')
        if (!new RegExp(norm, 'i').test(corpus)) found.add(m[0].trim())
      }
      for (const m of src.matchAll(/\bexpert\s+(?=(?:data|business|product|software|senior|lead)\s+(?:analyst|engineer|developer|scientist|architect|manager|specialist|consultant)\b)/gi)) {
        if (!/\bexpert\b/i.test(corpus)) found.add('Expert')
      }
      // Round-27 guard MIT Sloan/number class/top5 performer:
      // MIT Sloan poora phrase prestige hai (Sloan residue nahi),
      // number-one class/class number one, top5/top 5/top five
      // performer corpus bina flag (top5 skills FP bachega)
      for (const m of src.matchAll(/\bMIT\s+Sloan(?:\s+School(?:\s+of\s+Management)?)?\b|\bnumber[- ]one\s+class\b|\bclass\s+number[- ]one\b|\btop\s*(?:5|five)\s+(?:performer|analyst|engineer|developer|expert|specialist|consultant|architect|scientist|manager|leader|professional|talent|employee)\b/gi)) {
        const norm = m[0].toLowerCase().replace(/[- ]+/g, '[- ]')
        if (!new RegExp(norm, 'i').test(corpus)) found.add(m[0].trim())
      }
      // Round-28 guard prestige award/employer: gold medalist/
      // valedictorian/summa cum laude/dean list/rank 1/topper/
      // best employee/employee of the year corpus mein na ho to
      // poora phrase flag+remove (FP top5 skills/number-one class
      // descriptive bachega — rank shabd bina number prestige nahi)
      for (const m of src.matchAll(/\b(?:gold\s+medalist|silver\s+medalist|bronze\s+medalist|valedictorian|salutatorian|summa\s+cum\s+laude|magna\s+cum\s+laude|cum\s+laude|dean'?s\s+list|dean\s+list|rank\s*(?:#\s*)?(?:1|one)\b|ranked\s+(?:#\s*)?(?:1|one)\b|topper|employee\s+of\s+the\s+(?:year|month|quarter)|best\s+employee|star\s+employee|award\s+winner|prize\s+winner|scholarship\s+winner)\b/gi)) {
        // Round-29 FP Rank 1 priority is SQL descriptive hai
        if (/^rank/i.test(m[0]) &&
            /^\s+(priority|issue|task|reason|step|question|problem|goal|concern|item|focus)\b/i.test(src.slice(m.index + m[0].length))) continue
        const norm = m[0].toLowerCase().replace(/[- ]+/g, '[- ]')
        if (!new RegExp(norm, 'i').test(corpus)) found.add(m[0].trim())
      }
      // Round-29 prestige structural families + employer/university
      // lexicon: Olympiad/medalist/distinction/honors/merit/list/
      // perfect score/percentile/top percent/performer/rank forms/
      // scorer/employee-performer of period/MVP/hall of fame/
      // lifetime/national award/patent/published researcher/
      // bestselling/TEDx/gold medal winner/YC-backed/Wharton/
      // Kellogg graduate — corpus mein wahi phrase ho to safe.
      // FP top-5 skills/top5 skills/exceptional items/World Bank/
      // leading indicators/Premier League/first-class degree/
      // number-one class project upar wale guards mein bache hain.
      for (const m of src.matchAll(/\b(?:olympiad\s+medalist|medalist|with\s+distinction|honou?rs\s+distinction|distinction\s+honou?rs|merit\s+scholar|national\s+merit(?:\s+scholar)?|president'?s\s+list|honou?r\s+roll|dean'?s?\s+list|perfect\s+score|99th\s+percentile|\d{2}(?:st|nd|rd|th)\s+percentile|top\s+one\s+percent|top\s+1\s*%|top\s+(?:10|ten|3|three|5|five)\s+(?:performer|analyst|engineer|developer|expert|specialist|consultant|architect|scientist|manager|leader|professional|talent|employee|student|graduate)|rank\s*(?:#\s*)?\d+|ranked\s+(?:#\s*)?\d+|(?:second|third|first)\s+rank|all[- ]india\s+rank\s*\d+|state\s+rank\s*\d+|rank\s+holder|first\s+rank|(?:top|highest)\s+scorer|employee\s+of\s+(?:the\s+)?(?:week|month|quarter|year)|performer\s+of\s+(?:the\s+)?(?:week|month|quarter|year)|most\s+valuable\s+player|hall\s+of\s+fame|lifetime\s+achievement(?:\s+award)?|national\s+award|patent\s+holder|published\s+researcher|bestselling\s+author|tedx\s+speaker|gold\s+medal\s+winner|yc[- ]backed|y\s+combinator[- ]backed|wharton\s+graduate|kellogg\s+graduate)\b/gi)) {
        const after29 = src.slice(m.index + m[0].length)
        if (/^rank/i.test(m[0]) &&
            /^\s+(priority|issue|task|reason|step|question|problem|goal|concern|item|focus)\b/i.test(after29)) continue
        const norm = m[0].toLowerCase().replace(/[- ]+/g, '[- ]')
        if (!new RegExp(norm, 'i').test(corpus)) found.add(m[0].trim())
      }
      for (const m of src.matchAll(/\b(Wharton|Kellogg)\b/g)) {
        if (!new RegExp(`\\b${m[1]}\\b`, 'i').test(corpus)) found.add(m[1])
      }
      // Round-24 Harvard/Stanford about: university prestige naam
      // headline/about kahin bhi corpus bina invented education hai
      // (Harvard Business Review / Oxford dictionary FP bachega)
      for (const m of src.matchAll(/\b(Harvard|Stanford|Yale|Princeton|Oxford|Cambridge|Caltech|Columbia|Cornell|Dartmouth|Duke|Northwestern|Berkeley|MIT)\b/g)) {
        const after = src.slice(m.index + m[0].length)
        if (/^\s+(Business\s+Review|referencing|citation|English\s+Dictionary|dictionary|press|comma|licen[cs]e|licensed|licensing)\b/i.test(after)) continue
        if (/^MIT$/i.test(m[1]) && /^[- ]licen[cs]ed\b/i.test(after)) continue
        // Round-26 FP MIT OpenCourseWare/OCW course material hai
        if (/^MIT$/i.test(m[1]) && /^\s+(OpenCourseWare|OCW)\b/i.test(after)) continue
        if (!new RegExp(`\\b${m[1]}\\b`, 'i').test(corpus)) found.add(m[1])
      }
      for (const m of src.matchAll(/\b(?:highly\s+)?sought\s+(?:analyst|engineer|developer|expert|specialist|consultant|architect|scientist|manager|leader|professional)\b/gi)) {
        if (!/sought/i.test(corpus)) found.add(m[0].trim())
      }
      for (const m of src.matchAll(new RegExp(`\\b${COMPANY_RE}[- ]level\\b`, 'gi'))) {
        addClaim(m[0], m[0].split(/[- ]/)[0])
      }
      // Headline/banner/featured mein bare 'at Google' bhi employer claim hai
      if (f === 'headline' || /banner(Tagline|SecondaryText)$/.test(f) ||
          /^featuredSectionRecommendations.*\.title$/.test(f)) {
        for (const m of src.matchAll(/\b(at\s+([A-Z][A-Za-z0-9]+(?:\s+(?!(?:Data|Business|Product|Software|Senior|Lead|Principal|Staff|Engineering|Analytics|Cloud|AI|ML|Machine|Financial|Marketing|Sales|Operations|Customer|Technical|Full|Backend|Frontend|DevOps|Security|Quality|Project|Program|Human|Supply|Clinical|Healthcare|Analyst|Engineer|Manager|Developer|Scientist|Designer|Consultant|Architect|Specialist)\b)[A-Z][A-Za-z0-9]+)?))\b/g)) {
          addClaim(m[1], m[2])
        }
      }
      return [...found]
    }
    // Round-9 lowercase tool-context: stack includes / rely on / powered by /
    // run on / proficient at / Expertise: / Hands-on / background includes /
    // Tools: / worked with / daily driver zorblax
    const LOWER_SAFE9 = new Set(('include includes including are is have has was were with for the and saved saving cut reduced hours weekly lies extensively closely modern simple clean strong daily work works working use used using workflows workflow pipelines pipeline workflows features applications interfaces content campaigns strategies frameworks architectures infrastructure databases queries scripts tests documentation data dashboards dashboard reports reporting tools systems teams team stakeholders customers clients users business finance sales marketing operations analytics automation spreadsheets spreadsheet documents presentations meetings projects products services solutions platforms processes quality performance growth revenue costs budgets forecasts models modeling analysis insights metrics kpis sql excel python daily weekly monthly modern agile scrum kanban jira confluence slack zoom word powerpoint outlook gmail drive sheets docs forms slides time schedule leadership communication reporting analysis design development engineering product support success service delivery quality detail results people leaders managers executives founders recruiters hiring talent growth strategy planning execution').split(/\s+/))
    const lowerContextIn = (src) => {
      const found = new Set()
      const patterns = [
        /\b(?:stack|toolkit|background|expertise|tools?|skills?)\s*(?:includes|including|:|is)?\s+([a-z][a-z0-9]{2,})\b/gi,
        /\b(?:rely|relies|relying|run|runs|running|powered|based|built|building)\s+(?:on|by|with)\s+([a-z][a-z0-9]{2,})\b/gi,
        /\b(?:proficient|skilled|expert|experienced|fluent|certified|familiar|hands[- ]on)\s*(?:at|in|with|on)?\s*[:\-]?\s+([a-z][a-z0-9]{2,})\b/gi,
        /\b(?:(?:worked|working|work)\s+with|use|using|used)\s+([a-z][a-z0-9]{2,})\b/gi,
        /\bdaily driver\s*(?:is|:)?\s+([a-z][a-z0-9]{2,})\b/gi,
        /\b([a-z][a-z0-9]{2,})\s+is\s+(?:my|our)\s+daily driver\b/gi,
        // Round-10 lowercase: Daily stack —/go-to is/well-versed/day-to-day zorblax
        /\bdaily\s+(?:stack|tool|tools?)\s*(?:is|:|[-–—])?\s+([a-z][a-z0-9]{2,})\b/gi,
        /\bgo[- ]to(?:\s+(?:tool|stack|platform))?\s*(?:is|:)?\s+([a-z][a-z0-9]{2,})\b/gi,
        /\b([a-z][a-z0-9]{2,})\s+is\s+(?:my|our)\s+go[- ]to\b/gi,
        /\bwell[- ]versed\s+(?:in|with|on)?\s*[:\-]?\s+([a-z][a-z0-9]{2,})\b/gi,
        /\bday[- ]to[- ]day(?:\s+(?:tool|stack|tools?))?\s*(?:is|:|[-–—])?\s+([a-z][a-z0-9]{2,})\b/gi,
        /\b([a-z][a-z0-9]{2,})\s+(?:for\s+)?day[- ]to[- ]day\b/gi,
        /\b(?:expertise|skilled|proficient|speciali[sz]\w*|experience|experienced|fluent|certified|knowledge|background|familiar|work|working|build|built|building)\s+(?:in|with|of|on)\s+([a-z][a-z0-9]{2,})\b/gi,
        // Round-11 'background is in zorblax' / 'expertise is zorblax'
        /\b(?:background|expertise|experience|speciali[sz]ation)\s+is\s+(?:in|with|on)?\s*([a-z][a-z0-9]{2,})\b/gi,
        // Round-12 lowercase: expertise lies in / worked extensively with
        /\bexpertise\s+lies\s+(?:in|with|on)\s+([a-z][a-z0-9]{2,})\b/gi,
        /\b(?:worked|working|work)\s+(?:extensively|closely|heavily|daily)\s+(?:with|in|on)\s+([a-z][a-z0-9]{2,})\b/gi,
        /\bextensively\s+(?:with|in|on)\s+([a-z][a-z0-9]{2,})\b/gi,
        // Round-13 zorblax guru/wizard/ninja lowercase claim
        /\b([a-z][a-z0-9]{2,})\s+(?:guru|wizard|ninja|enthusiast|evangelist|aficionado|maven|virtuoso|sorcerer|magician|unicorn)\b/gi,
        // Round-19 weapons: secret weapon is zorblax / weapons: zorblax
        /\b(?:secret\s+)?weapons?\s*(?:is|are|includes?|including|:|=)?\s+([a-z][a-z0-9]{2,})\b/gi,
        /\b([a-z][a-z0-9]{2,})\s+is\s+(?:my|our)\s+(?:secret\s+)?weapon\b/gi,
        // Round-20 secret sauce / weapon of choice / superpower zorblax
        /\bsecret\s+sauce\s*(?:is|are|includes?|including|:|=)?\s+([a-z][a-z0-9]{2,})\b/gi,
        /\bweapon\s+of\s+choice\s*(?:is|are|:|=)?\s+([a-z][a-z0-9]{2,})\b/gi,
        /\b([a-z][a-z0-9]{2,})\s+is\s+(?:my|our)\s+superpower\b/gi,
        /\b([a-z][a-z0-9]{2,})\s+(?:whisperer|trailblazer|visionary|pioneer|mastermind|whiz|prodigy|powerhouse|ace)\b/gi,
        // Round-13 My stack is zorblax / stack: zorblax residue band
        /\b(?:my\s+)?(?:stack|toolkit)\s*(?:is|:|includes|including)\s+([a-z][a-z0-9]{2,})\b/gi,
        // Round-15 My tools are / Toolkit includes zorblax
        /\bmy\s+tools?\s+(?:are|is|include|includes)\s+([a-z][a-z0-9]{2,})\b/gi,
        /\btoolkit\s+(?:includes|including|is|are|:)\s+([a-z][a-z0-9]{2,})\b/gi,
        /\btools?\s+(?:are|include|includes)\s+([a-z][a-z0-9]{2,})\b/gi,
        // Round-16 Tools I use: zorblax / tools i use daily zorblax
        /\btools?\s+i\s+use\s*(?:daily\s*)?(?:is|are|:|-)?\s+([a-z][a-z0-9]{2,})\b/gi,
        // Round-17 tools variants: toolset/tooling/tools of choice/
        // go-to tools/tech tools zorblax
        /\b(?:my\s+)?(?:toolset|tooling|tools?\s+of\s+choice|go[- ]to\s+tools?|tech\s+tools?|preferred\s+tools?|favourite\s+tools?|favorite\s+tools?)\s*(?:is|are|includes?|including|:|-)?\s+([a-z][a-z0-9]{2,})\b/gi,
        // Round-14 leak: zorblax wizardry / A zorblax expert / Daily
        // zorblax user / zorblax daily driver / zorblax workflows
        /\b([a-z][a-z0-9]{2,})\s+(?:wizardry|expert|user|workflows?|daily\s+driver)\b/gi,
        /\bdaily\s+([a-z][a-z0-9]{2,})\s+user\b/gi,
        // Round-18 arsenal/stack=/daily driver caps roop
        /\b(?:my\s+)?arsenal\s*(?:is|are|includes?|including|:|=)?\s+([A-Za-z][a-z0-9]{2,})\b/gi,
        /\b(?:my\s+)?(?:stack|toolkit|toolset)\s*=\s*([A-Za-z][a-z0-9]{2,})\b/gi,
        /\b([A-Z][a-z0-9]{2,})\s+is\s+(?:my|our)\s+daily driver\b/g,
        /\bdaily driver\s*(?:is|:|=)?\s+([A-Z][a-z0-9]{2,})\b/g,
      ]
      // Colon list continuation: 'Tools: SQL, zorblax' — comma ke baad wala bhi
      for (const m of src.matchAll(/\b(?:tools?\s+i\s+use|toolset|tooling|tools?\s+of\s+choice|go[- ]to\s+tools?|tech\s+tools?|tools?|expertise|stack|skills?|arsenal|weapons?)\s*(?:daily\s*)?(?::|=)\s*([^.\n]+)/gi)) {
        for (const part of m[1].split(/\s*(?:,|;|\band\b|&)\s*/i)) {
          const t = part.trim().split(/\s+/)[0]?.toLowerCase().replace(/[^a-z0-9+#.]/g, '')
          if (!t || t.length < 3 || LOWER_SAFE9.has(t) || COMMON_LOWER.has(t) || isProven(t)) continue
          if (KNOWN_COMPANIES.has(t) || GEOGRAPHY_WORDS.has(t)) continue
          if (KNOWN_SKILLS.some((k) => canonicalSkillKey(k) === canonicalSkillKey(t))) continue
          found.add(t)
        }
      }
      // Round-14 Stack includes/My stack dusra tool: list ke har item
      // check hoga, sirf pehla nahi (SQL proven ke baad zorblax leak band)
      for (const m of src.matchAll(/\b(?:my\s+)?(?:stack|toolkit|toolset|tooling|tools?\s+of\s+choice|go[- ]to\s+tools?|tech\s+tools?|tools?\s+i\s+use|tools?|skills?)\s*(?:daily\s*)?(?:includes|including|include|is|are|:)\s+([^.\n|]+)/gi)) {
        for (const part of m[1].split(/\s*(?:,|;|\band\b|&)\s*/i)) {
          const t = part.trim().split(/\s+/)[0]?.toLowerCase().replace(/[^a-z0-9+#.]/g, '')
          if (!t || t.length < 3 || LOWER_SAFE9.has(t) || COMMON_LOWER.has(t) || isProven(t)) continue
          if (KNOWN_COMPANIES.has(t) || GEOGRAPHY_WORDS.has(t)) continue
          if (KNOWN_SKILLS.some((k) => canonicalSkillKey(k) === canonicalSkillKey(t))) continue
          found.add(t)
        }
      }
      for (const re of patterns) {
        for (const m of src.matchAll(re)) {
          const t = m[1].toLowerCase()
          if (LOWER_SAFE9.has(t) || COMMON_LOWER.has(t) || isProven(t)) continue
          if (KNOWN_COMPANIES.has(t) || GEOGRAPHY_WORDS.has(t)) continue
          if (KNOWN_SKILLS.some((k) => canonicalSkillKey(k) === canonicalSkillKey(t))) continue
          found.add(t)
        }
      }
      return [...found]
    }
    // Round-6 task-1: banner/featured/headline mein plain Title-Case
    // English phrase tool claim NAHI hai ('Making Complex Data Simple',
    // 'From Chaos to Clarity', 'How I Cut Reporting Time' safe). Flag sirf
    // (a) tool-shape (ZorblaxDB/FROBNICATE), (b) lexicon tool naam
    // (inventedLexiconIn alag se), ya (c) tool-context par: skill-list
    // segment, akela claim segment, X dashboards/expertise/Analyst,
    // X-powered, powered by X, expert in X, using X, X Case Study.
    const claimPhraseCapsIn = (src) => {
      const found = new Set()
      const isHeadline = f === 'headline'
      const isFeaturedTitle = /^featuredSectionRecommendations.*\.title$/.test(f)
      const segments = src.split(/[|·•\n=~@*#>\[\]\\→»]|\s-\s|[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u)
      // Round-10 employer claim poori string par bhi ('@ Google' segment split mein @ kho jata tha)
      for (const claim of employerClaimsIn(src)) found.add(claim)
      const hasSkillAnchor = KNOWN_SKILLS.some((s) => termInText(s, src))
      const TOOL_AFTER = new Set(['expert', 'expertise', 'specialist', 'certified', 'developer', 'engineer', 'architect', 'consultant', 'administrator', 'admin', 'analyst', 'scientist', 'designer', 'manager', 'skills', 'skill', 'proficiency', 'powers', 'automates', 'dashboards', 'dashboard', 'pipelines', 'pipeline', 'platform', 'toolkit', 'stack', 'software', 'analytics', 'db', 'ai', 'showcase', 'deep', 'solutions', 'suite', 'cloud', 'database', 'workbench', 'studio', 'user', 'enthusiast', 'guru', 'quantum', 'portfolio', 'professional', 'ninja', 'wizard', 'evangelist', 'aficionado', 'maven', 'virtuoso', 'sorcerer', 'magician', 'unicorn'])
      segments.forEach((seg, segIdx) => {
        const tokens = []
        for (const raw of seg.split(/[\s,;]+/).filter(Boolean)) {
          for (const part of raw.split(/[/_]/)) {
            const cleaned = cleanTok(part)
            if (!cleaned) continue
            const [main, ...suffixParts] = cleaned.split(/[-–—]/)
            tokens.push({ main, suffix: suffixParts.join('-').toLowerCase() })
          }
        }
        const listItems = seg.split(/[,;]/).flatMap((p) => p.split(/\s+(?:and|&)\s+/i))
          .map((p) => p.trim().split(/\s+/).filter(Boolean).map(cleanTok).filter(Boolean))
        const listLike = listItems.length > 1 && listItems.every((it) => it.length === 1)
        const singleListTokens = new Set(listLike ? listItems.map((it) => it[0].split(/[-–—]/)[0]) : [])
        for (const claim of employerClaimsIn(seg)) found.add(claim)
        for (const claim of lowerContextIn(seg)) found.add(claim)
        tokens.forEach((tok, i) => {
          const t = tok.main
          // Round-9 hyphen trailing: 'SQL-Zorblax' / 'Zorblax-SQL'
          if (tok.suffix) {
            const lexKeysSuffix = new Set(KNOWN_SKILLS.map(canonicalSkillKey))
            for (const part of tok.suffix.split('-')) {
              if (part.length < 3 || COMMON_LOWER.has(part) || isProven(part)) continue
              if (isProven(t) || lexKeysSuffix.has(canonicalSkillKey(t))) found.add(part)
              else if (lexKeysSuffix.has(canonicalSkillKey(part)) && !isSafeWord(t)) found.add(t)
            }
          }
          if (isSafeWord(t) || /^\d/.test(t)) return
          if (KNOWN_COMPANIES.has(t.toLowerCase()) || GEOGRAPHY_WORDS.has(t.toLowerCase())) return
          if (toolShapeToken(t)) { found.add(t); return }
          const prev = tokens[i - 1]?.main?.toLowerCase() || ''
          const prev2 = tokens[i - 2]?.main?.toLowerCase() || ''
          const next = tokens[i + 1]?.main?.toLowerCase() || ''
          const next2 = tokens[i + 2]?.main?.toLowerCase() || ''
          let context = false
          if (['powered', 'based', 'driven', 'first', 'native', 'ready', 'enabled', 'certified', 'expert', 'specialist', 'analyst', 'developer', 'engineer', 'architect', 'consultant', 'administrator', 'scientist', 'designer', 'manager'].includes(tok.suffix)) context = true
          if (prev === 'apache') { found.add(`Apache ${t}`); return }
          if (['analytics', 'db', 'ai', 'database'].includes(next)) {
            const tail = ['platform', 'suite', 'cloud', 'workbench', 'studio'].includes(next2) ? ` ${tokens[i + 2].main}` : ''
            found.add(`${t} ${tokens[i + 1].main}${tail}`); return
          }
          if (TOOL_AFTER.has(next) || (next === 'case' && next2 === 'study')) context = true
          if (isFeaturedTitle && i === 0 && ['showcase', 'walkthrough', 'demo', 'demos', 'portfolio', 'portfolios'].includes(next)) context = true
          if (prev === 'using' || prev === 'via') context = true
          // Round-8 contexts: Expert/Certified X, Google X (company prefix),
          // X SQL (lexicon baad mein), X Data Analyst, X Quantum (unknown jodi)
          if (['expert', 'certified', 'skilled', 'proficient'].includes(prev)) context = true
          const lexiconKeys8 = new Set(KNOWN_SKILLS.map(canonicalSkillKey))
          // 'Amazon Web Services'/'Google Cloud' lexicon phrase hai, Google Zorblax nahi
          if (KNOWN_COMPANIES.has(prev) &&
              !lexiconKeys8.has(canonicalSkillKey(`${prev} ${t}`)) &&
              !lexiconKeys8.has(canonicalSkillKey(`${prev} ${t} ${next}`))) context = true
          if (next && lexiconKeys8.has(canonicalSkillKey(next))) context = true
          // Round-9 trailing: 'SQL Zorblax' / 'SQL zorblax' — proven/lexicon
          // ke turant baad unknown naam skill claim hai
          if (prev && (lexiconKeys8.has(canonicalSkillKey(prev)) || isProven(prev))) context = true
          if ((prev === 'and' || prev === '&') && prev2 &&
              (lexiconKeys8.has(canonicalSkillKey(prev2)) || isProven(prev2))) context = true
          if (['data', 'business', 'product', 'software', 'cloud', 'digital', 'technical'].includes(next) && TOOL_AFTER.has(next2)) context = true
          const nextTok = tokens[i + 1]?.main || ''
          const prevTok = tokens[i - 1]?.main || ''
          const unknownCaps = (w) => /^[A-Z][a-z]+$/.test(w) && !isSafeWord(w) &&
            !KNOWN_COMPANIES.has(w.toLowerCase()) && !GEOGRAPHY_WORDS.has(w.toLowerCase())
          if (unknownCaps(nextTok) || unknownCaps(prevTok)) context = true
          if ((prev === 'of' && ['knowledge', 'background', 'expertise'].includes(prev2)) ||
              (prev === 'with' && ['familiar', 'background'].includes(prev2)) ||
              (prev === 'in' && ['background', 'knowledge'].includes(prev2))) context = true
          // Round-7 tool-context: Expertise/Specializing/Dashboards in X,
          // Skilled/Building/Working with X, experience in X...
          if ((prev === 'in' || prev === 'with' || prev === 'on') &&
            ['expert', 'expertise', 'skilled', 'proficient', 'certified', 'specialist', 'specialized', 'specialised', 'specializing', 'specialising', 'dashboards', 'dashboard', 'building', 'built', 'made', 'created', 'automated', 'designed', 'working', 'experienced', 'experience', 'fluent', 'hands', 'familiar', 'background', 'knowledge'].includes(prev2)) context = true
          if (prev === 'by' && prev2 === 'powered') context = true
          if (tokens.length === 1 && segments.length === 1) context = true
          // Round-7: banner/featured/headline mein akela unknown segment
          // claim hai ('Zorblax | Making Data Simple', 'Zorblax | My Work').
          // Asal naam corpus-proven hota hai, common shabd safe hai.
          if (tokens.length === 1 && segments.length > 1) context = true
          if (singleListTokens.has(t) && (hasSkillAnchor || (isHeadline && segIdx >= 1))) context = true
          if (context) found.add(t)
        })
      })
      return [...found]
    }

    // Round-7 skill-list: 'SQL / Zorblax / Python', 'SQL/Zorblax',
    // 'SQL + Zorblax', 'SQL: Zorblax', 'SQL (Zorblax)', 'SQL — Zorblax',
    // 'SQL, Zorblax Analytics', bina-anchor 'Zorblax, Frobnicator' /
    // 'Zorblax and Frobnicator' (headline/banner/featured). Proven
    // SQL/Python, geography aur aam tagline list safe rehte hain.
    const skillListCapsIn = (src) => {
      const found = new Set()
      const lexiconKeys = new Set(KNOWN_SKILLS.map(canonicalSkillKey))
      for (const seg of src.split(/[|·•\n=~@*#>\[\]\\→»]|\s-\s|[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u)) {
        const items = seg.split(/\s*(?:\/|\+|,|;|:|—|–|\(|\)|\[|\]|=|~|@|_|\\|\*|#|>|→|»|\n)\s*|\s-\s|[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u)
          .flatMap((part) => part.split(/\s+(?:and|&)\s+/i))
          .map((part) => part.replace(/\)\s*$/, '').trim())
          .filter(Boolean)
          .map((part) => part.split(/\s+/).map(cleanTok).filter(Boolean)
            .map((t) => t.split(/[-–—]/)[0]).filter(Boolean))
          .filter((tokens) => tokens.length)
        if (items.length < 2) continue
        // Round-8 FP: poori list geography/company/common hai to employer/
        // location list hai, skill claim nahi ('Deloitte, Accenture and
        // Infosys', 'Jaipur / Indore', 'Austin, Texas and Remote').
        const itemGeoCompany = (tokens) => tokens.every((t) => {
          const l = t.toLowerCase()
          return GEOGRAPHY_WORDS.has(l) || KNOWN_COMPANIES.has(l) ||
            COMPANY_SUFFIX.has(l) || COMMON_LOWER.has(l) || isProven(t)
        })
        if (items.every(itemGeoCompany)) continue
        const hasAnchor = items.some((tokens) =>
          lexiconKeys.has(canonicalSkillKey(tokens.join(' '))) ||
          tokens.some((t) => lexiconKeys.has(canonicalSkillKey(t)) || isProven(t)))
        for (const tokens of items) {
          if (tokens.length > 3) continue
          // Lexicon phrase item ('Amazon Web Services') ke andar ke shabd
          // alag se unknown nahi — phrase proven/unproven lexicon check se
          if (lexiconKeys.has(canonicalSkillKey(tokens.join(' ')))) continue
          const unknown = tokens.filter((t) => !isSafeWord(t) && !/^\d/.test(t) &&
            !lexiconKeys.has(canonicalSkillKey(t)))
          if (!unknown.length) continue
          if (hasAnchor) {
            // Anchor wali list mein unknown naam skill claim hai
            for (const t of unknown) found.add(t)
          } else if (tokens.length <= 2 && items.every((it) => it.length <= 2)) {
            // Bina-anchor poori headline/banner hi list hai — pehla
            // unknown token har item mein claim hai
            found.add(unknown[0])
          }
        }
      }
      return [...found]
    }

    // Round-6 task-2: items (title-list) + featured reason mein first
    // meaningful token hamesha title-check — punctuation strip karke,
    // word-count/punctuation se independent ('Zorblax Analyst!',
    // 'Zorblax Analyst for Data Teams and Business Leaders',
    // 'Zorblax showcase!' + lamba reason). Asal titles (common/known/
    // proven first token) aur aam English reason-starters safe hain.
    const firstTokenCapsIn = (src) => {
      const tokens = src.trim().split(/[\s,;]+/).filter(Boolean).map(cleanTok).filter(Boolean)
        .map((t) => t.split(/[-–—]/)[0])
      let i = 0
      while (i < tokens.length && ['the', 'a', 'an', 'my', 'your', 'our', 'this', 'that'].includes(tokens[i].toLowerCase())) i++
      const t = tokens[i]
      if (!t || /^\d/.test(t) || t.length < 3 || isSafeWord(t) || FIRST_TOKEN_SAFE.has(t.toLowerCase())) return []
      if (/^[A-Z]/.test(t)) return [t]
      const next = (tokens[i + 1] || '').toLowerCase()
      // Round-8: items mein akela lowercase 'zorblax' / 'zorblax portfolio'
      if (tokens.length === 1) return [t]
      if (['analyst', 'developer', 'engineer', 'architect', 'administrator', 'consultant', 'specialist', 'scientist', 'designer', 'manager', 'showcase', 'dashboard', 'dashboards', 'case', 'expertise', 'skills', 'portfolio', 'user', 'enthusiast', 'guru', 'quantum', 'platform', 'toolkit', 'stack', 'software', 'cloud', 'database', 'hub', 'lab', 'works', 'veteran', 'power'].includes(next)) return [t]
      return []
    }
    // Imaandaar parenthetical targeting caps-guard se bahar hai:
    // "Data Analyst (targeting Demand Planner roles)" mein targeting/
    // Demand/Planner invented skill nahi hain, copy jyon ki tyon rahegi.
    let src = String(text).replace(/\((?:targeting|aiming|aspiring|future|seeking)[^)]*\)/gi, ' ')
    // Personal tagline / Ex-<title> caps-guard se bahar hai: "Cricket
    // Lover", "Chai Enthusiast", "Ex-Accountant" invented skill nahi
    // hain, scan-copy mein mask karo (asal copy jyon ki tyon rahegi).
    // Ex-<company> (Ex-Google) employer claim hai — mask nahi hoga.
    const taglineRe = new RegExp(
      `\\b(?:[A-Z][A-Za-z]+\\s+){0,3}(?:${[...PERSONAL_TAGLINE_SUFFIX].join('|')})s?\\b`, 'gi')
    // Generated copy mein mask sirf tab jab tagline ka pehla hissa
    // aam/hobby shabd hai (Cricket/Chai/Marathon/Book) — unknown caps
    // naam + enthusiast/aficionado invented tool claim hai
    // ("Zorblax enthusiast" katega, "Chai Enthusiast" bachega).
    const HOBBY_PREFIX = new Set(('cricket chai coffee tea marathon book books dog cat music travel photography fitness yoga chess football soccer tennis badminton running cycling swimming hiking trekking cooking food film movie cinema art dance nature beach mountain monsoon anime astrology biryani pizza burger chocolate wine beer gym workout meditation reading writing poetry history science space astronomy gardening garden plant plants bird birds animal animals pet pets family life happiness joy peace adventure').split(/\s+/))
    src = src.replace(taglineRe, (m) => {
      const prefix = m.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean).slice(0, -1)
      return isPersonalTaglinePhrase(m) &&
        prefix.every((w) => COMMON_LOWER.has(w) || HOBBY_PREFIX.has(w))
        ? ' '.repeat(m.length) : m
    })
    src = src.replace(/\b(?:Ex|Former|Formerly)[- ](?:[A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+){0,3})/g,
      // Ex-<title> mein role/profession shabd hota hai (Ex-Accountant,
      // Ex-Teacher); Ex-<company> (Ex-Google, Ex-Zorblax) employer
      // claim hai aur katega — "Ex-Google Data Analyst" mein Google
      // known company hai, poora phrase mask nahi hoga.
      (m) => (isExTitlePhrase(m) &&
        !m.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/)
          .some((w) => KNOWN_COMPANIES.has(w)) &&
        (/\b(banker|soldier|farmer|chef|artist|musician|athlete|doctor)\b/i.test(m) ||
         ROLE_NOUN_RE.test(m) || !employerClaimsIn(m).length))
        ? ' '.repeat(m.length) : m)
    if (knownTitleKeys.has(normKey(src))) return []
    const isItems = /\.items$/.test(f)
    const isFeaturedReason = /^featuredSectionRecommendations.*\.reason$/.test(f)
    if (isItems || isFeaturedReason) for (const t of firstTokenCapsIn(src)) out.add(t)
    if (f === 'headline' || /banner(Tagline|SecondaryText)$/.test(f) ||
        /^featuredSectionRecommendations.*\.title$/.test(f)) {
      return [...new Set([...out, ...claimPhraseCapsIn(src), ...skillListCapsIn(src)])]
    }
    // Baaki title/company/role fields (sections/redFlags/experience):
    // har token check waisa hi — wahan phrase/tagline nahi hota.
    if (/^(sectionsToAddFromResume|profileRedFlags|experienceUpgrades).*\.(title|company|role)$/.test(f)) {
      for (const seg of src.split(/[|·•]/)) {
        seg.trim().split(/[\s,;]+/).filter(Boolean).forEach(checkToken)
      }
      return [...out]
    }
    const TOOL_VERB = '(?:expertise|expert|specialist|certified|developer|engineer|architect|consultant|admin|administrator|skills?|proficiency|powers|drives|enables|automates|handles|enthusiast|guru|wizard|ninja|user|evangelist|aficionado|maven|virtuoso|sorcerer|magician|unicorn)'
    const toolContextAfter = (rest) =>
      // Round-18 'Zorblax dashboards expert' / 'Zorblax | SQL' about
      /^\s+(dashboards?|pipelines?|analytics|platform|toolkit|stack)\b/i.test(rest) ||
      /^\s*[|·•]\s*[A-Z][A-Za-z0-9+#.]*\b/.test(rest) &&
        KNOWN_SKILLS.some((k) => termInText(k, rest.slice(0, 40))) ||
      new RegExp(`^\\s+${TOOL_VERB}\\b`, 'i').test(rest) ||
      /^\s+(is|was)\s+(my|our)\s+(primary|main|core|go-to|preferred|daily)\b/i.test(rest) ||
      /^\s+(is|was)\s+(central|core)\s+to\s+(my|our)\s+(stack|toolkit|workflow)\b/i.test(rest) ||
      /^[-–—](powered|based|driven|first|native|ready|enabled)\b/i.test(rest)
    // Sentence-start tokens (capitalized): shape ya tool-context ya comma-list
    const startRe = /(?:^|[.!?\n]\s*|[•\-]\s+)([A-Z][A-Za-z0-9+#.]*)(?=[\s,;:\-–—]|$)/g
    for (const m of src.matchAll(startRe)) {
      const tok = m[1].replace(/[^A-Za-z0-9+#.]/g, '').replace(/\.+$/, '')
      if (isSafeWord(tok)) continue
      const rest = src.slice(m.index + m[0].length, m.index + m[0].length + 80)
      // Comma-list: 'Zorblax, Frobnicator and SQL power...' — list ke saare
      // unknown caps tool claim hain (proven/common/abstract safe)
      const listHead = rest.match(/^(?:,\s*[A-Z][A-Za-z0-9+#.]*)+(?:\s+(?:and|&)\s+[A-Z][A-Za-z0-9+#.]*)?/)
      if (listHead && (listHead[0].includes(' and ') || listHead[0].includes(' & ') || (listHead[0].match(/,/g) || []).length >= 2)) {
        if (!isSafeWord(tok)) out.add(tok)
        for (const item of listHead[0].matchAll(/[A-Z][A-Za-z0-9+#.]*/g)) {
          const it = item[0].replace(/[^A-Za-z0-9+#.]/g, '').replace(/\.+$/, '')
          if (!isSafeWord(it) && !KNOWN_COMPANIES.has(it.toLowerCase()) && !GEOGRAPHY_WORDS.has(it.toLowerCase())) out.add(it)
        }
        continue
      }
      if (toolShapeToken(tok) || toolContextAfter(rest)) out.add(tok)
    }
    // Lowercase sentence-start tool-context: 'zorblaxdb powers...' —
    // normal lowercase shabd/abstract noun safe, sirf tool-context par flag
    const lowerStartRe = /(?:^|[.!?\n]\s*)([a-z][a-z0-9+#.]{3,})(?=[\s\-–—])/g
    for (const m of src.matchAll(lowerStartRe)) {
      const tok = m[1].replace(/\.+$/, '')
      const cap = tok[0].toUpperCase() + tok.slice(1)
      if (isSafeWord(cap) || isProven(tok)) continue
      const rest = src.slice(m.index + m[0].length, m.index + m[0].length + 80)
      if (toolContextAfter(rest)) out.add(tok)
    }
    // Mid-sentence caps: paste fields par (about/bullets/featured/tricks
    // advice+items/redFlags/banner advice/sections). visualPrompts chhod do
    // (prompt copy mein caps aam hain, lexicon guard wahan kaafi hai).
    const midCapsField = /^(about|experienceUpgrades|featuredSectionRecommendations|visibilityTricks|profileRedFlags|sectionsToAddFromResume|recommendedSkills)/.test(f)
    if (midCapsField) {
      const body = src.replace(/(^|[.!?\n]\s*)[A-Za-z][A-Za-z0-9+#.]*/g, '$1')
      for (const m of body.matchAll(/\b([A-Z][a-z]+(?:[A-Z][a-z]*)*|[A-Z]{3,})\b/g)) checkToken(m[1])
      // Hyphenated unknown tool beech mein: 'using Zorblax-powered flows'
      for (const m of body.matchAll(/\b([A-Z][A-Za-z0-9+#.]*)(?=[-–—](?:powered|based|driven|first|native|ready|enabled)\b)/g)) {
        const t = m[1].replace(/[^A-Za-z0-9+#.]/g, '')
        if (!isSafeWord(t)) out.add(t)
      }
      // Round-9 about lowercase contexts + employer claim
      for (const claim of lowerContextIn(src)) out.add(claim)
      for (const claim of employerClaimsIn(src)) out.add(claim)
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
    // Invisible/lookalike/fullwidth/NBSP saaf karke hi aage badho —
    // residue garbage ('-netes', '()') paste copy mein nahi jayega.
    let out = normalizeGuardText(str(text), { stripMarks: false })
    if (!out) return out
    // Round-12 dedupe longest phrase rakho: 'Google Sheets' ka canonical
    // key 'Sheets' se same hai — chhota naam bade ko overwrite karke
    // 'Google' residue chhod deta tha.
    const inventedByKey = new Map()
    for (const x of [...inventedLexiconIn(out, field), ...inventedCapsIn(out, field)]) {
      const k = canonicalSkillKey(x)
      if (!inventedByKey.has(k) || String(x).length > String(inventedByKey.get(k)).length) {
        inventedByKey.set(k, x)
      }
    }
    // Round-25 guard FP phrase filter: Premier League mein League,
    // Oxford comma mein Oxford, MIT license mein MIT invented nahi
    const invented = [...inventedByKey.values()]
      .filter((x) => !((x === 'League' || x === 'Premier') && /\bPremier\s+League\b/.test(out)) &&
        !((x === 'Oxford' || x === 'comma') && /\bOxford\s+comma\b/i.test(out)) &&
        !(x === 'MIT' && /\bMIT[- ]licen[cs]e/i.test(out)))
      .sort((a, b) => b.length - a.length)
    for (const s of invented) {
      flags.push({ type: 'invented_skill_removed', field, value: s })
      // Removal combining-mark flexible hai (Kubernete\u0301s variant bhi poora hate)
      const flexible = String(s).split('').map((ch) => /[\s\-]/.test(ch) ? '[\\s\\-]+' : escRe(ch))
        .join('[\\u0300-\\u036f]*')
      const boundary = /^[A-Za-z0-9]/.test(String(s)) ? '(?<![A-Za-z0-9+#])(?<![A-Za-z]\\.)' : ''
      // Round-13 removal residue: zorblax guru / Google Sheets wizard
      // mein guru/wizard akela nahi bachega
      out = out.replace(new RegExp(`${boundary}${flexible}(?:[-–—](?:powered|based|driven|first|native|ready|enabled|certified|expert|specialist)|\\s+(?:guru|wizard|wizardry|ninja|enthusiast|expert|user|evangelist|aficionado|maven|virtuoso|sorcerer|magician|unicorn|workflows?|daily\\s+driver))?(?![A-Za-z0-9+#])\\s*,?\\s*`, 'gi'), '')
    }
    // YOE sab forms: 8+ years / eight years / a decade / 10-year / 10+ yr
    const yoeOk = (n) => yoe && n === yoe.years
    // Round-8: '5-8 years' range pura hatao, '5-' residue nahi
    out = out.replace(/\b\d{1,2}\s*[-–—]\s*\d{1,2}\+?\s*(?:years?|yrs?)(?:\s+of\s+(?:experience|exp)|\s+experience)?\b/gi,
      (m) => { if (metricInCorpus(m)) return m
        flags.push({ type: 'unverified_yoe_removed', field, value: m }); return '' })
    out = out.replace(new RegExp(`\\b(?:over\\s+|more than\\s+|nearly\\s+|almost\\s+)?(a|${WORD_NUM_RE}|\\d{1,2})(?:\\+|-plus|\\s+plus)?\\s*(?:-\\s*)?(?:years?|yrs?)\\+?(?:\\s+(?:of\\s+)?(?:experience|exp))?(?![A-Za-z])`, 'gi'),
      (m, n) => { const v = /^\d+$/.test(n) ? +n : (n.toLowerCase() === 'a' ? 1 : parseWordNumber(n))
        if (yoeOk(v)) return m
        flags.push({ type: 'unverified_yoe_removed', field, value: m }); return '' })
    out = out.replace(/\b(?:over\s+|more than\s+|nearly\s+|almost\s+)?(?:a\s+|one\s+|half\s+a\s+)?decade(?:\s+of\s+(?:experience|exp))?\b/gi,
      (m) => { if (yoe && yoe.years >= 10 && !/half/i.test(m)) return m
        flags.push({ type: 'unverified_yoe_removed', field, value: m }); return '' })
    // Metrics sab forms — paste copy se hatao, sirf flag (placeholder nahi)
    const metricPatterns = [
      // Round-23 guard saved lakhs: saved five lakhs / saved lakhs /
      // lakhs saved — word-number + bare lakhs metric residue band
      new RegExp(`\\b(?:saved|saving|cut|reduced|shaved)\\s+(?:\\d+(?:\\.\\d+)?s?|${WORD_NUM_RE})?\\s*(?:lakhs?|crores?)\\b(?:\\s+(?:rupees|inr|annually|yearly|monthly))?`, 'gi'),
      new RegExp(`\\b(?:\\d+(?:\\.\\d+)?|${WORD_NUM_RE})\\s+(?:lakhs?|crores?)\\s+(?:saved|reduced|cut|shaved)\\b`, 'gi'),
      // Round-18 twice as fast / 20L revenue / 1.2Cr saved metric
      /\b(?:twice|thrice)\s+as\s+(?:fast|quick|efficient|productive|effective)\b/gi,
      /\b\d+(?:\.\d+)?\s*(?:L|Cr|lac|lakh|crore)s?\b\s*(?:revenue|sales|saved|saving|impact|profit|growth|inr|rupees)?\b/gi,
      /(?:₹|Rs\.?|INR)\s?\d+(?:\.\d+)?\s*(?:L|Cr|lac|lakh|crore)s?\b/gi,
      // Round-17 saved residue variants: saved 20 hours every week /
      // 20 hours saved each week / saving $20k annually / cut 20 hrs
      // a month — poora phrase hate, weekly/annually residue nahi.
      new RegExp(`\\b(?:saved|saving|cut|reduced|shaved)\\s+(?:\\d+(?:\\.\\d+)?|${WORD_NUM_RE})\\s+(?:hours?|hrs?)\\s+(?:every|each|per|a)\\s+(?:week|month|year)\\b`, 'gi'),
      new RegExp(`\\b(?:\\d+(?:\\.\\d+)?|${WORD_NUM_RE})\\s+(?:hours?|hrs?)\\s+(?:saved|reduced|cut|shaved)\\s+(?:every|each|per|a)\\s+(?:week|month|year)\\b`, 'gi'),
      /\b(?:saved|saving|cut|reduced|shaved)\s+(?:\$|₹|\b(?:USD|INR|Rs\.?)\s?)\s?\d[\d,]*(?:\.\d+)?\s*(?:[KMB]\b|million|billion|thousand|lakh|crore)?\s+(?:annually|yearly|monthly|weekly)\b/gi,
      /(?:\$|₹)\s?\d[\d,]*(?:\.\d+)?\s*(?:[KMB]\b|million|billion|thousand)?\s+(?:saved|reduced|cut|shaved)\s+(?:annually|yearly|monthly|weekly)\b/gi,
      // Round-15 Saved $20k residue: Saved shabd akela nahi bachega
      /\b(?:saved|saving|cut|reduced|shaved)\s+(?:\$|₹|\b(?:USD|INR|Rs\.?)\s?)\s?\d[\d,]*(?:\.\d+)?\s*(?:[KMB]\b|million|billion|thousand|lakh|crore)?(?:\s*(?:\/|per\s+)(?:week|wk|month|year|annum))?/gi,
      /(?:\$|₹)\s?\d[\d,]*(?:\.\d+)?\s*(?:[KMB]\b|million|billion|thousand)?\s*(?:\/|per\s+)(?:week|wk|month|year)\s+(?:saved|reduced|cut|shaved)\b/gi,
      /(?:\$|₹)\s?\d[\d,]*(?:\.\d+)?\s*(?:[KMB]\b|million|billion|thousand)?\s+(?:saved|reduced|cut|shaved)\b/gi,
      // Round-15 20 hrs/week roop (saved ke saath bhi, /week residue band)
      /\b(?:saved|saving|cut|reduced|shaved)\s+\d+(?:\.\d+)?\s*(?:hours?|hrs?)\s*\/\s*(?:week|wk)\b/gi,
      /\b\d+(?:\.\d+)?\s*(?:hours?|hrs?)\s*\/\s*(?:week|wk)(?:\s+(?:saved|reduced|cut|shaved))?\b/gi,
      // Round-16 Twenty hrs/week (word number + slash) + saved roop
      new RegExp(`\\b(?:saved|saving|cut|reduced|shaved)\\s+(?:${WORD_NUM_RE})\\s+(?:hours?|hrs?)\\s*\\/\\s*(?:week|wk)\\b`, 'gi'),
      new RegExp(`\\b(?:${WORD_NUM_RE})\\s+(?:hours?|hrs?)\\s*\\/\\s*(?:week|wk)(?:\\s+(?:saved|reduced|cut|shaved))?\\b`, 'gi'),
      // Round-16 20 hrs per week saved / Twenty hrs weekly saved residue
      /\b\d+(?:\.\d+)?\s*(?:hours?|hrs?)\s+(?:per\s+week|weekly|a\s+week|\/\s*(?:week|wk))\s+(?:saved|reduced|cut|shaved)\b/gi,
      new RegExp(`\\b(?:${WORD_NUM_RE})\\s+(?:hours?|hrs?)\\s+(?:per\\s+week|weekly|a\\s+week)\\s+(?:saved|reduced|cut|shaved)\\b`, 'gi'),
      // Round-14 metrics: Saved 20 hours / Twenty hours cut weekly /
      // by twenty hours / a hundred hours / 100s hours — poora phrase
      // hate, weekly/Saved residue nahi bachega
      new RegExp(`\\b(?:saved|saving|cut|reduced|shaved)\\s+(?:\\d+(?:\\.\\d+)?s?|a\\s+${WORD_NUM_RE}|${WORD_NUM_RE})\\s+(?:hours?|hrs?)(?:\\s+(?:weekly|per\\s+week|a\\s+week))?\\b`, 'gi'),
      new RegExp(`\\b(?:a\\s+)?${WORD_NUM_RE}\\s+(?:hours?|hrs?)\\s+(?:saved|reduced|cut|shaved)(?:\\s+(?:weekly|per\\s+week|a\\s+week))?\\b`, 'gi'),
      /\b\d+s\s+(?:hours?|hrs?)\s+(?:saved|reduced|cut|shaved)(?:\s+(?:weekly|per\s+week|a\s+week))?\b/gi,
      new RegExp(`\\bby\\s+(?:a\\s+)?${WORD_NUM_RE}\\s+(?:hours?|hrs?)\\b`, 'gi'),
      /\bby\s+\d+s?\s+(?:hours?|hrs?)\b/gi,
      // Round-13 Saved twenty hours (weekly) sabse pehle — warna
      // hours-weekly pattern aadha metric chhod deta tha
      new RegExp(`\\b(?:saved|saving|cut|reduced|shaved)\\s+(?:${WORD_NUM_RE})\\s+(?:hours?|hrs?)(?:\\s+(?:weekly|per\\s+week|a\\s+week))?\\b`, 'gi'),
      new RegExp(`\\b(?:${WORD_NUM_RE})\\s+(?:hours?|hrs?)\\s+(?:saved|reduced|cut|shaved)\\b`, 'gi'),
      // Round-10 metrics: Six/Seven-figure, 100+/500 dashboards, Since 2019
      // YOE, grew by half, ₹5,00,000/INR comma amount residue saaf
      /\b(?:six|seven|eight|nine|ten|five|four|three|two|single|double|triple)[- ]figures?\b(?:\s+(?:salary|revenue|sales|income|deal|deals|contract|contracts|business|growth))?/gi,
      /\b\d[\d,]*\+?\s+(?:dashboards|reports|projects|pipelines|models|queries|workflows|automations|datasets|tables|charts|visualizations|presentations|documents)\b/gi,
      /\bsince\s+(?:19|20)\d{2}\b/gi,
      // Round-11 metrics: since '19 (2-digit saal), Half a million
      /\bsince\s+['\u2019\u2018]?\d{2}\b/gi,
      // Round-12 metrics: by a third/quarter, 20 hours weekly,
      // since curly-apostrophe year, from 2019, Est 2019
      /\bby\s+a\s+(?:third|quarter)\b/gi,
      /\b\d+(?:\.\d+)?\s*(?:hours?|hrs?)\s+(?:weekly|per\s+week|a\s+week|\/\s*week)\b/gi,
      new RegExp(`\\b(?:${WORD_NUM_RE})\\s+(?:hours?|hrs?)\\s+(?:weekly|per\\s+week|a\\s+week)\\b`, 'gi'),
      /\bfrom\s+(?:19|20)\d{2}\b/gi,
      /\b(?:est\.?|established)\s*(?:in\s+)?(?:19|20)\d{2}\b/gi,
      /\b(?:half\s+a|a|one|quarter\s+of\s+a)\s+(?:million|billion)\b(?:\s+(?:dollars|usd|users|customers|clients|revenue|sales|downloads|records|rows))?/gi,
      /\b(?:grew|growth|increased|increase|up|down|reduced|reduction|cut|dropped|improved|improvement|boosted|raised|lowered)(?:\s+\w+){0,2}?\s+by half\b/gi,
      /(?:₹|\b(?:INR|Rs\.?|USD|US\$))\s?\d[\d,]*(?:\.\d+)?\s*(?:million|billion|thousand|lakh|crore|[KMB]\b)?/gi,
      /\b\d[\d,]*(?:\.\d+)?\s*(?:INR|rupees)\b/gi,
      // Round-9 metric forms: 2-fold / in half / lakh-crore / Hundreds-Dozens
      // (dashboards/reports bhi) / Triple-digit / Multiplied / three times /
      // countless / USD million
      /\b(?:\d+(?:\.\d+)?|two|three|four|five|six|seven|eight|nine|ten)[- ]?fold\b(?:\s+(?:growth|increase|revenue|sales|output|productivity|efficiency|conversion|engagement|traffic))?/gi,
      /\b(?:cut|reduced|reducing|slashed|dropped|halved|down)(?:\s+\w+){0,3}?\s+in half\b/gi,
      /\b\d+(?:\.\d+)?\s*(?:lakh|crore)s?\b(?:\s+(?:users|customers|clients|revenue|sales|downloads|records|rows|people|rupees|inr))?/gi,
      /\b(?:hundreds|thousands|millions|dozens|countless|innumerable)\s+(?:of\s+)?(?:users|customers|clients|patients|students|members|subscribers|downloads|requests|transactions|records|rows|leads|deals|accounts|employees|engineers|people|dashboards|reports|projects|teams|hours|queries|pipelines)\b/gi,
      /\b(?:single|double|triple)[- ]digit\b(?:\s+(?:growth|increase|revenue|sales|conversion|engagement|improvement))?/gi,
      /\bmultiplied\b(?:\s+(?:revenue|sales|growth|output|productivity|conversion|engagement|traffic|users|customers|by\s+\d+(?:\.\d+)?x?))?/gi,
      new RegExp(`\\b(?:${WORD_NUM_RE}|\\d+(?:\\.\\d+)?)\\s+times\\b(?:\\s+(?:faster|more|higher|greater|growth|revenue|sales|output|efficient))?`, 'gi'),
      /(?:₹|\b(?:USD|US\$|INR|Rs\.?))\s?\d[\d,]*(?:\.\d+)?\s*(?:million|billion|thousand|lakh|crore|[KMB]\b)?/gi,
      /\b\d+(?:\.\d+)?\s*(?:million|billion)\s*(?:dollars|usd|users|customers|clients|revenue|sales|downloads|records|rows)\b/gi,
      // Round-8 word-form metrics: Doubled/tenfold/Hundreds/Thousands
      /\b(?:doubled|tripled|quadrupled|halved|tenfold|twofold|threefold|fourfold|fivefold)\b(?:\s+(?:growth|revenue|sales|output|productivity|efficiency|conversion|engagement|traffic|users|customers))?/gi,
      /\b(?:hundreds|thousands|millions|dozens)\s+of\s+(?:users|customers|clients|patients|students|members|subscribers|downloads|requests|transactions|records|rows|leads|deals|accounts|employees|engineers|people)\b/gi,
      /\$\s?\d[\d,]*(?:\.\d+)?\s*(?:[KMB]\b|million|billion|thousand)?/gi,
      /\b\d+(?:\.\d+)?\s*(?:%|percent\b|x\b)/gi,
      /\b\d[\d,]*(?:\.\d+)?\s*(?:[KMB]\+?\s+)?(?:users|customers|clients|patients|students|members|subscribers|downloads|requests|transactions|records|rows|leads|deals|accounts|employees|engineers|people|team members)\b/gi,
      /\bteam of\s+\d+\b/gi,
      /\b(?:led|managed|mentored|supervised)\s+(?:a\s+team\s+of\s+)?\d+\b/gi,
      /\b\d+(?:\.\d+)?\s*(?:hours?|hrs?|days?|weeks?|months?)\s+(?:saved|reduced|cut|shaved)\b/gi,
      // Round-13 Saved twenty hours / twenty hours saved word-number metric
      new RegExp(`\\b(?:saved|saving|cut|reduced|shaved)\\s+(?:${WORD_NUM_RE})\\s+(?:hours?|hrs?)\\b`, 'gi'),
      new RegExp(`\\b(?:${WORD_NUM_RE})\\s+(?:hours?|hrs?)\\s+(?:saved|reduced|cut|shaved)\\b`, 'gi'),
    ]
    for (const re of metricPatterns) {
      out = out.replace(re, (m) => {
        if (metricInCorpus(m)) return m
        flags.push({ type: 'unverified_metric_removed', field, value: m.trim() }); return ''
      })
    }
    // Round-7 word-number metrics: 'forty percent', 'Team of twelve',
    // 'led twelve engineers' — corpus mein numeric proof ho to safe.
    const wordMetricPatterns = [
      { re: new RegExp(`\\b(${WORD_NUM_RE})\\s*(?:%|percent\\b)`, 'gi'), alt: (n) => [`${n}%`, `${n}percent`] },
      { re: new RegExp(`\\bteam of\\s+(${WORD_NUM_RE})\\b`, 'gi'), alt: (n) => [`teamof${n}`, `${n}teammembers`, `${n}members`] },
      { re: new RegExp(`\\b(?:led|managed|mentored|supervised)\\s+(?:a\\s+team\\s+of\\s+)?(${WORD_NUM_RE})\\b`, 'gi'), alt: (n) => [`teamof${n}`, `led${n}`, `managed${n}`] },
      { re: new RegExp(`\\b(${WORD_NUM_RE})\\s+(?:users|customers|clients|patients|students|members|subscribers|downloads|requests|transactions|records|rows|leads|deals|accounts|employees|engineers|people|team members)\\b`, 'gi'), alt: (n, m) => [`${n}${m.split(/\\s+/).slice(-1)[0].toLowerCase()}`] },
    ]
    for (const { re, alt } of wordMetricPatterns) {
      out = out.replace(re, (m, w) => {
        const n = parseWordNumber(w)
        const corpusNorm = corpus.toLowerCase().replace(/[\s,]/g, '')
        if (alt(n, m).some((a) => corpusNorm.includes(a))) return m
        flags.push({ type: 'unverified_metric_removed', field, value: m.trim() }); return ''
      })
    }
    if (invented.length) {
      out = out.replace(/^\s*(?:and|&)\s+/i, '').replace(/([.!?]\s+)(?:and|&)\s+/gi, '$1')
      out = out.replace(/(^|[.!?]\s+)([a-z])/g, (m, pre, ch) => pre + ch.toUpperCase())
    }
    if (invented.length) {
      out = out.replace(/\(\s*\)/g, '').replace(/\[\s*\]/g, '')
        .replace(/(^|\s)-[a-z]{2,}(?=[\s,.;:|]|$)/g, '$1')
        .replace(/\s+\/\s*(?=\||$)/g, ' ').replace(/^\s*\/\s*/, '')
    }
    if (invented.length) {
      out = out.replace(/_+(?=[\s,.;:|]|$)/g, '').replace(/(^|\s)_+/g, '$1')
        .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, ' ')
        .replace(/(^|\s)[=~@]+(?=\s|$)/g, '$1')
        .replace(/\s+-\s+(?=\||$)/g, ' ').replace(/^\s*-\s+/, '')
      // Round-9 separator residue: 'SQL *' / 'SQL-' / 'SQL =' / 'SQL →' saaf
      out = out.replace(/\s*[*#>\[\]\\→»=~@&+\-–—]+\s*(?=\||$|[.!?])/g, ' ')
        .replace(/^\s*[*#>\[\]\\→»=~@\-–—]+\s*/, '')
      // Orphan tool-context phrase residue: 'Powered by.' / 'stack includes.'
      out = out.replace(/\b(?:my\s+)?(?:stack|toolkit|background)\s+includes\s*([.!?]|$)/gi, '$1')
        // Round-13 My stack residue: 'My stack is.' / 'My stack:' akela nahi
        .replace(/\bmy\s+(?:stack|toolkit)\s*(?:is|:)?\s*([.!?]|$)/gi, '$1')
        .replace(/\b(?:stack|toolkit)\s*:\s*([.!?]|$)/gi, '$1')
        // Round-14 residue: Stack includes and SQL / Daily: / My akela
        .replace(/\b(?:stack|toolkit)\s+includes\s+and\s+/gi, (m) => m.replace(/and\s+$/i, ''))
        .replace(/\bdaily\s*:\s*([.!?]|$)/gi, '$1')
        .replace(/:\s*(?:and|&)\s+/gi, ': ')
        .replace(/\b(?:powered|based)\s+by\s*([.!?]|$)/gi, '$1')
        .replace(/\b(?:rely|relies|run|runs)\s+on\s*(?=[.!?]|$|daily\b)/gi, '')
        .replace(/\bproficient\s+at\s*([.!?]|$)/gi, '$1')
        .replace(/\b(?:expertise|tools?|toolset|tooling)\s*:\s*([.!?]|$)/gi, '$1')
        .replace(/\b(?:my\s+)?(?:toolset|tooling|tools?\s+of\s+choice|go[- ]to\s+tools?)\s*(?:is|are|includes?|:)?\s*([.!?]|$)/gi, '$1')
        // Round-18 orphan residue: My arsenal: / Stack = / Dashboards expert
        .replace(/\b(?:my\s+)?arsenal\s*(?:is|are|includes?|:|=)?\s*([.!?]|$)/gi, '$1')
        // Round-19 orphan residue: secret weapon / weapons: / level akela nahi
        .replace(/\b(?:my\s+|our\s+)?(?:secret\s+)?weapons?\s*(?:is|are|includes?|:|=)?\s*([.!?]|$)/gi, '$1')
        .replace(/^\s*(?:is\s+)?(?:my|our)\s+(?:secret\s+)?weapon\s*([.!?]|$)/gi, '$1')
        .replace(/\blevel\s+([.!?]|$)/gi, '$1')
        .replace(/\b(?:my\s+)?(?:stack|toolkit|toolset)\s*=\s*([.!?]|$)/gi, '$1')
        .replace(/^\s*(?:dashboards?|analytics|pipelines?)\s+expert\s*([.!?]|$)/gi, '$1')
        .replace(/^\s*(?:my|our)\s*:\s*/gi, '')
        .replace(/^\s*(?:stack|toolkit|toolset|arsenal)\s*([.!?]|$)/gi, '$1')
        .replace(/\btools?\s+i\s+use\s*(?:daily\s*)?:?\s*([.!?]|$)/gi, '$1')
        .replace(/\bhands[- ]on\s+(?=work\b)/gi, '')
        .replace(/\bworked\s+with\s*([.!?]|$)/gi, 'worked$1')
        .replace(/^\s*(?:is\s+)?(?:my|our)\s+daily driver\s*([.!?]|$)/gi, '$1')
        .replace(/\bdaily driver\s*(?:is|:)?\s*([.!?]|$)/gi, '$1')
        // Round-10 orphan context residue saaf
        .replace(/\bdaily\s+(?:stack|tool|tools?)\s*(?:is|:|[-–—])?\s*([.!?]|$)/gi, '$1')
        .replace(/^\s*(?:is\s+)?(?:my|our)\s+go[- ]to\s*([.!?]|$)/gi, '$1')
        .replace(/\bgo[- ]to(?:\s+(?:tool|stack|platform))?\s*(?:is|:)?\s*([.!?]|$)/gi, '$1')
        .replace(/\bwell[- ]versed\s+(?:in|with|on)?\s*[:\-]?\s*([.!?]|$)/gi, '$1')
        .replace(/\bday[- ]to[- ]day(?:\s+(?:tool|stack|tools?))?\s*(?:is|:|[-–—])?\s*([.!?]|$)/gi, '$1')
        .replace(/^\s*@\s*([.!?]|$)/gi, '$1')
        // Round-14 orphan akela My/Daily chain ke aakhir mein saaf
        .replace(/\b(?:my|our)\s*([.!?]|$)/gi, '$1')
        .replace(/^\s*(?:daily|my|our)\s*([.!?]|$)/gi, '$1')
    }
    const cleaned = out.replace(/\s{2,}/g, ' ').replace(/\s+([,.;:!?])/g, '$1')
      .replace(/,\s*(?=\|)/g, ' ').replace(/,\s*([.!?]|$)/g, '$1').replace(/,\s*,/g, ',')
      .replace(/\s*\|\s*\|/g, ' | ').replace(/^\s*\|\s*|\s*\|\s*$/g, '')
      .replace(/\b(?:with|for|of|a|an|the|and)\s*([.!?]|$)/gi, '$1').replace(/\s+-\s+-\s+/g, ' - ').replace(/^[\s,;:\-–—•·.…]+/, '').replace(/\s+([,.;:!?])/g, '$1').trim()
    // Invented naam hatne ke baad sirf punctuation bache to khaali —
    // items list mein '!' jaisa kachra nahi jayega.
    return /[A-Za-z0-9]/.test(cleaned) ? cleaned : ''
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
          o[k] = Array.isArray(v) ? v.map((x) => {
            if (typeof x !== 'string') return cleanDeep(x, `${field}.${k}`)
            const flagsBefore = flags.length
            const cleanedItem = cleanText(x, `${field}.${k}`)
            // Round-7: '...Zorblax Analyst' flag ke baad sirf generic
            // title/punctuation bache to item hi hatao — aadha item
            // ('Analyst') paste copy mein nahi jayega. Asal known title
            // ('Tableau Analyst.') exempt hai, wo flag hi nahi hota.
            if (k === 'items' && flags.length > flagsBefore) {
              const words = cleanedItem.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean)
              const GENERIC_RESIDUE = new Set(['analyst','expert','specialist','developer','engineer','architect','consultant','administrator','scientist','designer','manager','platform','analytics','dashboard','dashboards','showcase','for','data','teams','team','business','leaders','and','the','a','an','of','in','with','portfolio','user','enthusiast','guru','quantum','professional','toolkit','stack','software','cloud','database','hub','lab','works','veteran','power','alum','experience','evangelist','aficionado','maven','virtuoso','sorcerer','magician','unicorn','renowned','weapon','weapons','secret','level'])
              if (!words.length || words.every((w) => GENERIC_RESIDUE.has(w))) return ''
            }
            return cleanedItem
          }).filter((x) => x !== '') : v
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
  // Invented adjacent title guard: headline mein role title sirf held /
  // target / real-JD title ho sakta hai. Separator chahe | / - , & ho,
  // har piece alag judge hoga. Substring match ka loophole band:
  // "Senior Supply Chain Data Analyst" mein target title substring hai
  // lekin Senior seniority inflation hai — title-boundary par match karo,
  // bacha hua seniority/role-noun shabd invented hai.
  const ROLE_NOUN_RE = /\b(engineer|analyst|developer|scientist|architect|consultant|specialist|designer|manager|administrator|nurse|accountant|recruiter|marketer|writer|teacher|therapist|pharmacist|technician|executive|director|officer|associate|intern|lead|head|chief|partner|founder|professor|surgeon|physician|lawyer|attorney|editor|coach|trainer|representative|educator|principal|guru|ninja|storyteller|evangelist|wizard|rockstar|expert|planner|coordinator|supervisor|buyer|merchandiser|forecaster|scheduler|strategist|controller|translator|builder|auditor|inspector|hacker|practitioner|advocate|champion|visionary|operator|owner|president|vp)\b/i
  const SENIORITY_RE = /\b(senior|sr|lead|principal|staff|head|chief|junior|jr|vp|vice president|director)\b/i
  const titleTokens = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9+#]+/g, ' ').trim().split(' ').filter(Boolean)
  const allowedTitles = [...new Set([
    ...knownTitles,
    str(profile?.currentTitle || ''),
    ...arr(profile?.experiences).map((e) => str(e?.title || e?.role || '')),
    ...arr(profile?.experience).map((e) => str(e?.title || e?.role || '')),
  ].filter(Boolean))]
  // Piece judge: {keep: text} ya null (strip). Allowed title token-boundary
  // par mile aur bache shabdon mein seniority/role-noun na ho to keep;
  // bache shabd invented hon to sirf allowed title rakho; allowed title
  // hi na mile aur role-noun ho to poora piece strip.
  // Level inflation: "Data Analyst II / L5 / Level 3" — held/JD title
  // mein level na ho to level invented hai.
  const LEVEL_TOKEN_RE = /^(ii|iii|iv|v|vi|l\d{1,2}|level|grade|band|tier|\d{1,2})$/i
  const BENIGN_TITLE_PREFIX = new Set(['experienced', 'certified', 'skilled', 'passionate',
    'dedicated', 'seasoned', 'qualified', 'results', 'driven', 'results-driven', 'practicing',
    'aspiring', 'curious', 'award', 'winning', 'award-winning',
    // Imaandaar future/targeting wording: "Future <Target>" bachega
    'future', 'upcoming', 'prospective'])
  // Domain/specialization prefix corpus mein domain shabd hone par bhi
  // invented adjacent title hai, jab tak wo title held/target/JD na ho.
  const DOMAIN_PREFIX_TOKENS = new Set(['healthcare', 'clinical', 'financial', 'finance',
    'product', 'inventory', 'retail', 'banking', 'insurance', 'marketing', 'sales',
    'operations', 'supply', 'chain', 'logistics', 'pharma', 'pharmaceutical', 'ecommerce',
    'e-commerce', 'hospitality', 'manufacturing', 'automotive', 'telecom', 'media',
    'education', 'legal', 'hr', 'recruitment', 'risk', 'fraud', 'pricing', 'growth'])
  // Skill/tool/employer/benign descriptor phrase title nahi hai —
  // structural suspect check se bahar.
  const guardKnownPhrases = new Set([
    ...allowedTitles.map((t) => titleTokens(t).join(' ')),
    ...proven.map((s) => titleTokens(s).join(' ')),
    ...KNOWN_SKILLS.map((s) => titleTokens(s).join(' ')),
    ...arr(resumeContext?.canonicalResume?.experience || resumeContext?.canonicalResume?.experiences)
      .map((e) => titleTokens(e?.company || e?.companyName || '').join(' ')),
    ...arr(profile?.experiences).map((e) => titleTokens(e?.company || '').join(' ')),
    ...expandSkillNames(resumeContext?.canonicalResume?.skills).map((s) => titleTokens(s).join(' ')),
  ].filter(Boolean))
  const benignGuardPhrase = (phrase) =>
    isKnownToolPhrase(phrase) || isBenignDescriptorPhrase(phrase, guardKnownPhrases) ||
    inCorpus(phrase) || isProven(phrase)
  const judgeTitlePiece = (piece) => {
    const tokens = titleTokens(piece)
    if (!tokens.length) return piece
    // Future/Aspiring/Soon-to-be prefix HAR title par imaandaar hai —
    // "Future Demand Planner" generated copy mein jyon ka tyon rahega.
    if (BENIGN_TITLE_PREFIX_RE.test(String(piece).trim())) return piece
    // Personal tagline / Ex-<title> generated headline mein jyon ka
    // tyon rahega: "Cricket Lover", "Marathon Runner", "Ex-Accountant"
    // invented title nahi hai, guard katega nahi.
    if (isPersonalTaglinePhrase(piece) || isExTitlePhrase(piece)) return piece
    // Parenthetical targeting imaandaar hai: "Data Analyst
    // (targeting Demand Planner roles)" bigaadna nahi hai.
    if (/\((?:targeting|aiming|aspiring|future|seeking)[^)]*\)/i.test(String(piece))) return piece
    // "<Target> at <Company>" headline current-job daava hai: employer
    // hissa katega, target title chamak ke roop mein bachega. Held
    // title at employer sach hai, jyon ka tyon rahega.
    const atMatch = String(piece).trim()
      .match(/^(.+?)\s+(?:at|@)\s+([A-Z][A-Za-z&]*(?:\s+(?:[A-Z][A-Za-z&]*|of|the))*)$/)
    if (atMatch && (ROLE_NOUN_RE.test(atMatch[1]) || isTitleCasePhrase(atMatch[1]))) {
      const leftTokens = titleTokens(atMatch[1])
      const resumeHeld = arr(resumeContext?.canonicalResume?.experience ||
        resumeContext?.canonicalResume?.experiences)
        .map((e) => titleTokens(e?.role || e?.title || ''))
      const leftIsHeld = resumeHeld.some((ht) =>
        ht.length === leftTokens.length && ht.every((w, i) => leftTokens[i] === w))
      const leftAllowed = allowedTitles.find((t) => {
        const tt = titleTokens(t)
        return tt.length === leftTokens.length && tt.every((w, i) => leftTokens[i] === w)
      })
      if (leftAllowed && !leftIsHeld &&
          !/^(future|aspiring)\b/i.test(atMatch[1].trim())) {
        flags.push({ type: 'target_title_as_current_job_fixed', field: 'headline', value: piece.trim() })
        return leftAllowed
      }
      if (leftIsHeld) return piece
      // Invented title at company: sirf title hissa judge hoga
      return judgeTitlePiece(atMatch[1].trim())
    }
    // Akela level/number piece ("Level 3", "3") aadha kata residue hai.
    // Akela domain fragment ("Analytics", "Data", "AI") bhi aadha kata
    // invented title hai (Guru/Storyteller clean hone ke baad bacha hua).
    const FRAGMENT_TOKENS = new Set(['ai', 'ml', 'analytics', 'data', 'bi', 'cloud', 'digital'])
    if (tokens.length === 1 && FRAGMENT_TOKENS.has(tokens[0])) {
      flags.push({ type: 'invented_title_removed', field: 'headline', value: piece.trim() })
      return null
    }
    if (tokens.every((w) => LEVEL_TOKEN_RE.test(w))) {
      flags.push({ type: 'invented_title_removed', field: 'headline', value: piece.trim() })
      return null
    }
    let best = null
    for (const title of allowedTitles) {
      const tt = titleTokens(title)
      if (!tt.length || tt.length > tokens.length) continue
      for (let i = 0; i + tt.length <= tokens.length; i++) {
        if (tt.every((w, j) => tokens[i + j] === w) && (!best || tt.length > best.tt.length)) {
          best = { title, tt, at: i }
        }
      }
    }
    if (best) {
      const before = tokens.slice(0, best.at)
      const after = tokens.slice(best.at + best.tt.length)
      const rest = [...before, ...after]
      const restText = rest.join(' ')
      // "Ex-Teacher turned Data Analyst" — past-role transition hai,
      // current invented title nahi.
      const pastRoleTransition = /\b(ex|former|formerly|turned)\b/.test(restText) &&
        !SENIORITY_RE.test(restText)
      if (pastRoleTransition) return piece
      // Allowed title ke AAGE domain/specialization shabd (Healthcare /
      // Financial / Product / Inventory Data Analyst) invented adjacent
      // specialization hai — LLM ka sabse aam move. Benign modifier
      // (Experienced/Certified) ke alawa aage kuch bhi ho to sirf asal
      // allowed title bachega. Expert/Senior jaisi fluff bhi yahi kategi.
      // Employer/proven-skill prefix sach hai ("Google Data Analyst" jab
      // Google asal employer hai, "Microsoft Excel Data Analyst" jab Excel
      // proven hai) — domain prefix se alag rakho.
      const beforePhrase = before.join(' ')
      const beforeProven = before.length > 0 && !before.some((w) => DOMAIN_PREFIX_TOKENS.has(w)) &&
        (inCorpus(beforePhrase) || isProven(beforePhrase) ||
         before.every((w) => BENIGN_TITLE_PREFIX.has(w) || inCorpus(w) || isProven(w)))
      const beforeInvented = before.length > 0 && !beforeProven &&
        !before.every((w) => BENIGN_TITLE_PREFIX.has(w))
      const afterInvented = after.some((w) => LEVEL_TOKEN_RE.test(w)) ||
        ROLE_NOUN_RE.test(after.map(singularTitleToken).join(' ')) || SENIORITY_RE.test(after.join(' ')) ||
        // Allowed title ke peeche ajnabi title-case shabd suspect hai:
        // "Supply Chain Data Analyst Alchemist" — location/tool/
        // descriptor (Pune/Tableau/Forecasting) nahi katega.
        (after.length > 0 && isTitleCasePhrase(piece) && !benignGuardPhrase(after.join(' ')))
      if (beforeInvented || afterInvented) {
        flags.push({ type: 'invented_title_removed', field: 'headline', value: piece.trim() })
        return best.title
      }
      return piece
    }
    // Word-drop adjacent title: allowed title se ek shabd gira kar bana
    // title ("Supply Chain Analyst" jab held/target/JD mein sirf
    // "Supply Chain Data Analyst" hai) invented hai — asal allowed
    // title hi bachega. Exact held/target/JD title upar best-match
    // mein pehle hi bach chuka hota hai, isliye sach wala chhota title
    // yahan nahi katega. Akela "Analyst" residue isse bahar hai.
    const coreTokens = tokens.filter((w) => !BENIGN_TITLE_PREFIX.has(w))
    if (coreTokens.length >= 2 && ROLE_NOUN_RE.test(coreTokens.map(singularTitleToken).join(' '))) {
      for (const title of allowedTitles) {
        const tt = titleTokens(title)
        if (tt.length <= coreTokens.length) continue
        let j = 0
        for (const w of tt) if (w === coreTokens[j]) j++
        if (j === coreTokens.length) {
          flags.push({ type: 'invented_title_removed', field: 'headline', value: piece.trim() })
          return title
        }
      }
    }
    // Allowed title ka bacha hua hissa ("Analyst" akela, invented naam
    // hatne ke baad) generic residue hai, invented title nahi. Lekin
    // "Engineer" akela allowed title ka hissa nahi — aadha kata
    // invented title hai, strip hoga.
    const subsetOfAllowed = allowedTitles.some((t) => {
      const tt = new Set(titleTokens(t))
      return tokens.every((w) => tt.has(w))
    })
    // Structural suspect: title-case noun phrase jo allowed title
    // nahi aur skill/tool/employer/benign descriptor bhi nahi —
    // noun-list ke bina Alchemist/Whisperer/Sage strip hoga. Akela
    // shabd sirf person-suffix par (Pune/Tableau descriptor hai).
    const structuralSuspect = isStructuralTitleSuspect(piece, guardKnownPhrases) &&
      !benignGuardPhrase(piece)
    if (!subsetOfAllowed && (ROLE_NOUN_RE.test(tokens.map(singularTitleToken).join(' ')) ||
        SENIORITY_RE.test(piece) || structuralSuspect)) {
      flags.push({ type: 'invented_title_removed', field: 'headline', value: piece.trim() })
      return null
    }
    return piece
  }
  const stripInventedTitles = (text) => {
    if (!allowedTitles.length) return text
    // Separator sab judge honge: | • · / , spaced-dash, & / and.
    // Comma skills list ("SQL, Python") ke pieces mein role-noun nahi
    // hota, wo jyon ke tyon rahenge aur separator bhi bachega.
    // Arrow transition ("Data Analyst → Supply Chain Data Analyst")
    // dono side alag judge honge aur separator bachega.
    const parts = String(text).split(/(\s*[|•·]\s*|\s*\/\s*|\s*,\s*|\s+[-–—]\s+|\s+(?:&|and)\s+|\s*(?:→|->|➔|⇒)\s*)/i)
    const kept = [] // {text, sepBefore}
    let pendingSep = null
    // Domain fragment akela ("AI", "Analytics", "Data") invented title
    // ka aadha kata hissa hai jab wo slash se invented title se juda ho.
    const FRAGMENT_RE = /^(ai|ml|analytics|data|bi|cloud|digital|tech|technology|product|growth|marketing|business|operations|supply chain|data analytics|business analytics|supply chain analytics)$/i
    let prevStripped = false
    for (let i = 0; i < parts.length; i++) {
      if (i % 2 === 1) { pendingSep = parts[i]; continue }
      const piece = parts[i]
      if (!piece || !piece.trim()) continue
      const judged = judgeTitlePiece(piece)
      if (judged === null) {
        // Pichhla piece slash se juda fragment hai to wo bhi residue hai
        // ("AI/ML Engineer" -> "AI" nahi bachega)
        const prev = kept[kept.length - 1]
        if (prev && pendingSep && pendingSep.includes('/') && FRAGMENT_RE.test(prev.text.trim())) {
          kept.pop()
          flags.push({ type: 'invented_title_removed', field: 'headline', value: prev.text.trim() })
        }
        prevStripped = true
        pendingSep = null
        continue
      }
      // "Lead, Data Analytics" — seniority strip hone ke baad comma se
      // juda domain fragment aadha kata residue hai, paste copy mein
      // nahi bachega.
      if (prevStripped && pendingSep && pendingSep.includes(',') &&
          FRAGMENT_RE.test(judged.trim()) && !kept.length) {
        flags.push({ type: 'invented_title_removed', field: 'headline', value: judged.trim() })
        prevStripped = true
        pendingSep = null
        continue
      }
      // "Supply Chain & Data Analyst" — domain fragment & se allowed
      // title ke saath jud kar compound invented title banata hai jab
      // wo compound held/target/JD title nahi hai. Fragment katega,
      // asal allowed title bachega. ("Data Analyst – Supply Chain"
      // descriptor hai, wo nahi katega.)
      const prev = kept[kept.length - 1]
      if (prev && pendingSep && /(?:&|\band\b)/i.test(pendingSep) &&
          FRAGMENT_RE.test(prev.text.trim()) && ROLE_NOUN_RE.test(judged)) {
        kept.pop()
        flags.push({ type: 'invented_title_removed', field: 'headline', value: prev.text.trim() })
        kept.push({ text: judged.trim(), sepBefore: prev.sepBefore })
      } else {
        kept.push({ text: judged.trim(), sepBefore: pendingSep })
      }
      prevStripped = false
      pendingSep = null
    }
    return kept.map((k, i) => i === 0 ? k.text : `${k.sepBefore || ' | '}${k.text}`)
      .join('').replace(/\s{2,}/g, ' ').trim()
  }
  // Target title ko current job bolna band. LLM ki aam phrasing sab
  // pakdo: I am a / As a / Currently a / Working as / My role as /
  // I serve as / bina-article / lowercase / title-first. Held title
  // sach hai ("I work as a Data Analyst in supply chain analytics")
  // to nahi badlega — held match token-boundary par hai.
  const heldTitles = [...new Set([
    ...arr(resumeContext?.canonicalResume?.experience || resumeContext?.canonicalResume?.experiences)
      .map((e) => str(e?.role || e?.title || '')),
    str(profile?.currentTitle || ''),
    ...arr(profile?.experiences).map((e) => str(e?.title || e?.role || '')),
    ...arr(profile?.experience).map((e) => str(e?.title || e?.role || '')),
  ].filter(Boolean))]
  const BENIGN_MODIFIERS = new Set(['experienced', 'certified', 'skilled', 'passionate',
    'dedicated', 'results', 'driven', 'results-driven', 'seasoned', 'qualified', 'practicing',
    // Held title ke aage seniority modifier sach ko targeting nahi banayega:
    // "I am a senior Data Analyst" (held Data Analyst) jyon ka tyon rahega.
    'senior', 'junior', 'lead', 'principal', 'staff', 'associate', 'expert'])
  const isHeldTitle = (title) => {
    const tokens = titleTokens(title)
    if (!tokens.length) return false
    return heldTitles.some((held) => {
      const ht = titleTokens(held)
      if (!ht.length) return false
      if (tokens.length === ht.length) return ht.every((w, i) => tokens[i] === w)
      // "Data Analyst in supply chain analytics" — held title aage hai,
      // peeche domain phrase hai: sach hai.
      if (tokens.length > ht.length && ht.every((w, i) => tokens[i] === w)) return true
      // "experienced Data Analyst" — benign modifier ke peeche held title.
      if (tokens.length > ht.length &&
          ht.every((w, i) => tokens[tokens.length - ht.length + i] === w) &&
          tokens.slice(0, tokens.length - ht.length).every((w) => BENIGN_MODIFIERS.has(w))) return true
      return false
    })
  }
  const isKnownNonHeldTitle = (title) => {
    const tokens = titleTokens(title)
    return allowedTitles.some((t) => {
      const tt = titleTokens(t)
      return tt.length === tokens.length && tt.every((w, i) => tokens[i] === w)
    }) && !isHeldTitle(title)
  }
  const titleClaimFix = (title) => {
    const t = String(title || '').trim().replace(/\s+/g, ' ')
      .replace(/\s+(aiming|targeting|seeking|aspiring|yet)\b.*$/i, '')
      .replace(/^(?:the|a|an)\s+/i, '')
    if (!t || isHeldTitle(t)) return null
    // Imaandaar sentence bigaadna band: "I am not a <target> yet" ka
    // capture "not a <target>" hai, "Currently I am a <held>" ka
    // capture "I am a <held>", "I am training to become a Demand
    // Planner" ka capture "training to become a Demand Planner" —
    // ye title claim nahi hain, guard inhe jyon ka tyon rakhega.
    // Personal tagline / Ex-<title> claim nahi hai: "I am a Cricket
    // Lover", "I am an Ex-Accountant" targeting nahi banega.
    if (isPersonalTaglinePhrase(t) || isExTitlePhrase(t)) return null
    // Relational capture dusro ke saath kaam hai, apna title nahi:
    // "I work alongside/with/under <target>s" — capture "alongside
    // Supply Chain Data Analysts" hai, use targeting bana kar
    // imaandaar sentence bigaadna band.
    if (/^(alongside|with|under|beside|next to|supporting|partnering|collaborating|closely with|directly with|in collaboration with|reporting to|shadowing|learning from|mentored by)\b/i.test(t)) return null
    if (/^(not|never|no longer|i|we|you|he|she|they|my|our)\b/i.test(t)) return null
    if (/\b(am|is|are|was|were)\b/i.test(t)) return null
    if (/^(training|learning|preparing|studying|hoping|planning|aiming|targeting|seeking|aspiring|future|soon|supporting|supports|want|hope|ambition)\b/i.test(t)) return null
    if (/\b(to become|to be a|to be an|one day|someday|eventually|learning the ropes|not as)\b/i.test(t)) return null
    if (BENIGN_TITLE_PREFIX_RE.test(t)) return null
    // "I am targeting/focused on <target> roles" pehle se imaandaar hai —
    // use dobara targeting mat banao.
    if (/^(targeting|seeking|aspiring|focused|interested|looking|open|currently|working|employed|serving|promoted|joined)\b/i.test(t) ||
        /\broles?$/i.test(t)) return null
    // Plural capture ("counts me among its … Analysts") pehle singular
    // karo, warna role-noun check hi fail ho jata hai.
    const singular = t.replace(/([A-Za-z]+)s$/, (m, w) =>
      ROLE_NOUN_RE.test(w) ? w : m)
    // Sirf asal title claim par fix — "I am a quick learner" jaisi
    // aam baat targeting nahi banegi. Structural suspect title-case
    // phrase (Supply Chain Alchemist) bhi asal claim hai.
    const structuralTitle = isStructuralTitleSuspect(singular, guardKnownPhrases) &&
      !benignGuardPhrase(singular)
    if (!ROLE_NOUN_RE.test(singular) && !isKnownNonHeldTitle(singular) &&
        !structuralTitle) return null
    // Capture mein title ke peeche ke shabd ("…Analyst planning") title
    // ka hissa nahi hain — aakhri role-noun tak hi title rakho.
    const words = singular.split(' ')
    let lastRole = -1
    words.forEach((w, i) => { if (ROLE_NOUN_RE.test(w)) lastRole = i })
    const trimmed = lastRole >= 1 && lastRole < words.length - 1
      ? words.slice(0, lastRole + 1).join(' ') : singular
    flags.push({ type: 'target_title_as_current_job_fixed', field: 'about', value: trimmed })
    return trimmed
  }
  const TITLE_CAPTURE = '([A-Za-z][A-Za-z&/\\-]*(?:\\s+(?:[A-Za-z][A-Za-z&/\\-]*|of|for)){0,6}?)'
  const TITLE_STOP = '(?=[.,;!?]|\\s+(?:at|for|with|where|and|in|who|speciali[sz]ing|focused|based|bringing|delivering|involves|responsible|chair|seat|position|role|post|job|mandate|remit|portfolio|brief|responsibilities|opening|is|are|was)\\b|$)'
  const AT_COMPANY = '(?:\\s+at\\s+[A-Z][A-Za-z&]*(?:\\s+(?:[A-Z][A-Za-z&]*|of|the)){0,4}?)?'
  const NUM_WORDS = '(?:\\d+\\+?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)'
  const YEARS_PART = `(${NUM_WORDS}\\s*(?:years|yrs))`
  const fixCurrentJobClaim = (text) => {
    if (typeof text !== 'string' || !text) return text
    let out = text
    const targeting = (title) => {
      const t = titleClaimFix(title)
      return t ? `I am targeting ${t} roles` : null
    }
    // "My current role: <target> at…" / "Current role - <target>"
    out = out.replace(new RegExp(`\\b(?:My\\s+)?current role\\s*[:\\-–—]\\s*(?:an? )?${TITLE_CAPTURE}${AT_COMPANY}${TITLE_STOP}`, 'gi'),
      (m, title) => {
        const t = titleClaimFix(title)
        return t ? `My target role is ${t}` : m
      })
    // "My current position is <target> at…" / "My position is a <target>"
    out = out.replace(new RegExp(`\\bMy (?:current )?(?:position|role|title) is (?:an? )?${TITLE_CAPTURE}${AT_COMPANY}${TITLE_STOP}`, 'gi'),
      (m, title) => {
        const t = titleClaimFix(title)
        return t ? `My target role is ${t}` : m
      })
    // "I hold a <target> role/position at…" (title role shabd se pehle)
    out = out.replace(new RegExp(`\\bI (?:currently )?hold (?:an? )?${TITLE_CAPTURE}\\s+(?:role|position|title)${AT_COMPANY}${TITLE_STOP}`, 'gi'),
      (m, title) => targeting(title) || m)
    // "Since 2022, I have been a/the <target> for <Company>" /
    // "I have been <Company>'s <target>" — for/at company hissa bhi
    // katega, "targeting … roles for <Company>" fragment nahi banega.
    out = out.replace(new RegExp(`\\b(?:Since (?:19|20)\\d{2},?\\s+|\\w+ years? running,\\s*)?I(?: have|['’]ve) been (?:[A-Z][A-Za-z&]*(?:\\s+(?:[A-Z][A-Za-z&]*|of|the)){0,4}?(?:['’]s|s['’])\\s+|working as |serving as |the )?(?:an? )?${TITLE_CAPTURE}(?:\\s+(?:at|for)\\s+[A-Z][A-Za-z&]*(?:\\s+(?:[A-Z][A-Za-z&]*|of|the)){0,4}?)?${TITLE_STOP}`, 'g'),
      (m, title) => targeting(title) || m)
    // "My experience as a <target> spans 4 years." — saal target ke
    // saath nahi judega, spans wala hissa bhi saaf hoga (mangled nahi).
    out = out.replace(new RegExp(`\\bMy experience as (?:an? )?${TITLE_CAPTURE}(?:\\s+spans?(?:\\s+${NUM_WORDS})?\\s*(?:years|yrs)?)?${TITLE_STOP}`, 'gi'),
      (m, title) => targeting(title) || m)
    // YOE clean ke baad bacha "With as a <target>, I…" / "With experience
    // as a <target>, I…" bhi claim hai, grammar ke saath targeting.
    out = out.replace(new RegExp(`(^|[.!?]\\s+)With (?:experience )?as (?:an? )?${TITLE_CAPTURE}${TITLE_STOP}`, 'gi'),
      (m, pre, title) => {
        const t = titleClaimFix(title)
        return t ? `${pre}Targeting ${t} roles` : m
      })
    // "I joined <Company> as a <target> in 2022" — company sach reh sakta
    // hai, target title current job nahi banega.
    out = out.replace(new RegExp(`\\bI joined\\s+([A-Z][A-Za-z&]*(?:\\s+(?:[A-Z][A-Za-z&]*|of|the)){0,4}?)\\s+as (?:an? )?${TITLE_CAPTURE}(?:\\s+in\\s+(?:19|20)\\d{2})?${TITLE_STOP}`, 'g'),
      (m, company, title) => {
        const t = titleClaimFix(title)
        return t ? `I joined ${company} and I am targeting ${t} roles` : m
      })
    // "Promoted to <target> in 2023" / "I was promoted to <target>"
    out = out.replace(new RegExp(`\\bI was promoted to (?:an? )?${TITLE_CAPTURE}${TITLE_STOP}`, 'gi'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`(^|[.!?]\\s+)Promoted to (?:an? )?${TITLE_CAPTURE}(?:\\s+in\\s+(?:19|20)\\d{2})?${TITLE_STOP}`, 'gi'),
      (m, pre, title) => {
        const t = titleClaimFix(title)
        return t ? `${pre}Targeting ${t} roles` : m
      })
    // "I currently hold the position of <target>" / "hold the role/title of"
    out = out.replace(new RegExp(`\\bI (?:currently )?hold the (?:position|role|title) of (?:an? )?${TITLE_CAPTURE}${AT_COMPANY}${TITLE_STOP}`, 'gi'),
      (m, title) => targeting(title) || m)
    // "I have spent 4 years as a <target>" / "I spent four years as…"
    out = out.replace(new RegExp(`\\bI (?:have )?spent ${YEARS_PART} as (?:an? )?${TITLE_CAPTURE}${TITLE_STOP}`, 'gi'),
      (m, years, title) => {
        const t = titleClaimFix(title)
        return t ? `I have ${years} of experience and I am targeting ${t} roles` : m
      })
    // YOE clean hone ke baad bacha "I have spent as a <target>" bhi claim hai
    out = out.replace(new RegExp(`\\bI (?:have )?(?:spent|worked) as (?:an? )?${TITLE_CAPTURE}${TITLE_STOP}`, 'gi'),
      (m, title) => targeting(title) || m)
    // "I have 4+ years of experience as a <target>"
    out = out.replace(new RegExp(`\\bI have (\\d+\\+?\\s*(?:years|yrs)(?: of experience)?) as (?:an? )?${TITLE_CAPTURE}${TITLE_STOP}`, 'gi'),
      (m, yoePart, title) => {
        const t = titleClaimFix(title)
        return t ? `I have ${yoePart} of experience and I am targeting ${t} roles` : m
      })
    // YOE clean hone ke baad bacha "' experience as a <target>" bhi claim hai
    out = out.replace(new RegExp(`(^|[.!?]\\s+)['’]?\\s*experience as (?:an? )?${TITLE_CAPTURE}${TITLE_STOP}`, 'gi'),
      (m, pre, title) => {
        const t = titleClaimFix(title)
        return t ? `${pre}Targeting ${t} roles` : m
      })
    out = out.replace(new RegExp(`\\bI have experience as (?:an? )?${TITLE_CAPTURE}${TITLE_STOP}`, 'gi'),
      (m, title) => targeting(title) || m)
    // "4 years' experience as a <target>" / "Four years as a <target>…"
    // (sentence-start ya beech mein — saal target ke saath nahi judega)
    out = out.replace(new RegExp(`\\b${YEARS_PART}(?:['’]\\s*experience| of experience)? as (?:an? )?${TITLE_CAPTURE}${TITLE_STOP}`, 'gi'),
      (m, years, title) => {
        const t = titleClaimFix(title)
        return t ? `${years} of experience, targeting ${t} roles` : m
      })
    // Fresh LLM phrasing (generic claim shapes, test-only nahi):
    // "I lead demand planning as a <target>", "Heading analytics as a…"
    out = out.replace(new RegExp(`\\bI (?:lead|head|run|manage|drive|own)\\b[^.;]{0,60}?\\bas (?:an? )?${TITLE_CAPTURE}${AT_COMPANY}${TITLE_STOP}`, 'gi'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`(^|[.!?]\\s+)(?:Heading|Leading|Running|Managing)\\b[^.;]{0,60}?\\bas (?:an? )?${TITLE_CAPTURE}${AT_COMPANY}${TITLE_STOP}`, 'gi'),
      (m, pre, title) => {
        const t = titleClaimFix(title)
        return t ? `${pre}Targeting ${t} roles` : m
      })
    // "My day job / official designation / job title is a <target>",
    // "My role is that of a <target>"
    out = out.replace(new RegExp(`\\bMy (?:day job|official designation|current designation|designation|job title|role) is (?:that of )?(?:an? )?${TITLE_CAPTURE}${AT_COMPANY}${TITLE_STOP}`, 'gi'),
      (m, title) => {
        const t = titleClaimFix(title)
        return t ? `My target role is ${t}` : m
      })
    // "I wear the <target> hat" / "At <Company>, I wear the <target> hat"
    out = out.replace(new RegExp(`\\bI wear the ${TITLE_CAPTURE}\\s+hat\\b${AT_COMPANY}`, 'gi'),
      (m, title) => targeting(title) || m)
    // "I function/operate/act as a <target>", "in my capacity as a…",
    // "working in the capacity of a <target>"
    out = out.replace(new RegExp(`\\bI (?:function|operate|act) as (?:an? )?${TITLE_CAPTURE}${AT_COMPANY}${TITLE_STOP}`, 'gi'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`\\b(?:working )?in (?:my|the) capacity (?:as|of) (?:an? )?${TITLE_CAPTURE}${AT_COMPANY}${TITLE_STOP}`, 'gi'),
      (m, title) => {
        const t = titleClaimFix(title)
        return t ? `targeting ${t} roles` : m
      })
    // "Designated/posted/appointed/assigned as a <target>" (sentence-start
    // ya I am/was ke saath) — generic subject pattern se pehle, warna
    // "posted as a…" capture ban kar mangled targeting banta tha.
    out = out.replace(new RegExp(`\\bI (?:am|was) (?:designated|posted|appointed|assigned) as (?:an? )?${TITLE_CAPTURE}${AT_COMPANY}${TITLE_STOP}`, 'gi'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`(^|[.!?]\\s+)(?:Designated|Posted|Appointed|Assigned) as (?:an? )?${TITLE_CAPTURE}${AT_COMPANY}${TITLE_STOP}`, 'gi'),
      (m, pre, title) => {
        const t = titleClaimFix(title)
        return t ? `${pre}Targeting ${t} roles` : m
      })
    // "I occupy the <target> position/role at…"
    out = out.replace(new RegExp(`\\bI occupy the ${TITLE_CAPTURE}\\s+(?:position|role|title)${AT_COMPANY}${TITLE_STOP}`, 'gi'),
      (m, title) => targeting(title) || m)
    // Fresh claim shapes (possessive/seat/chair/@ parivar):
    // "<Company> employs me as its <target>", "counts me among its
    // <target>s", "Colleagues know me as the <target> at <Company>",
    // "My business card reads <target>, <Company>".
    const COMPANY_CAP = '[A-Z][A-Za-z&]*(?:\\s+(?:[A-Z][A-Za-z&]*|of|the)){0,4}?'
    out = out.replace(new RegExp(`\\b${COMPANY_CAP}\\s+(?:employs me as|counts me among) (?:its|their|the|a|an) ${TITLE_CAPTURE}s?${AT_COMPANY}${TITLE_STOP}`, 'g'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`\\b(?:[A-Z][a-z]+ )?know me as (?:the|a|an) ${TITLE_CAPTURE}${AT_COMPANY}${TITLE_STOP}`, 'gi'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`\\bMy business card reads ${TITLE_CAPTURE}(?:,\\s*${COMPANY_CAP})?(?=[.,;]|$)`, 'g'),
      (m, title) => targeting(title) || m)
    // "I am <Company>'s <target>", "I clock in every morning as
    // <Company>'s <target>"
    out = out.replace(new RegExp(`\\bI am ${COMPANY_CAP}(?:['’]s|s['’]) ${TITLE_CAPTURE}${TITLE_STOP}`, 'g'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`\\bI clock in\\b[^.;]{0,50}?\\bas (?:${COMPANY_CAP}(?:['’]s|s['’]) )?(?:a |an |the )?${TITLE_CAPTURE}${AT_COMPANY}${TITLE_STOP}`, 'g'),
      (m, title) => targeting(title) || m)
    // "The <target> chair/seat at <Company> is mine", "<Company> has
    // had me in the <target> seat", "my seat is <target>",
    // "My desk at <Company> is that of a <target>"
    out = out.replace(new RegExp(`(^|[.!?]\\s+)The ${TITLE_CAPTURE}\\s+(?:chair|seat)${AT_COMPANY}\\s+is mine\\b`, 'g'),
      (m, pre, title) => {
        const t = titleClaimFix(title)
        return t ? `${pre}Targeting ${t} roles` : m
      })
    out = out.replace(new RegExp(`\\b(?:For the past [^.;]{0,30}?,\\s*)?${COMPANY_CAP}\\s+has had me in the ${TITLE_CAPTURE}\\s+seat\\b`, 'gi'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`\\bmy seat is (?:a |an |the )?${TITLE_CAPTURE}${AT_COMPANY}${TITLE_STOP}`, 'gi'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`\\bMy desk${AT_COMPANY} is that of (?:a|an) ${TITLE_CAPTURE}${TITLE_STOP}`, 'g'),
      (m, title) => targeting(title) || m)
    // "<Company> brought me on board to be their <target>",
    // "I joined <Company> in the <target> position in 2022",
    // "Serving <Company> in a <target> role since 2022",
    // "Currently with <Company> as <target>",
    // "Two years into my stint as <target> at <Company>"
    out = out.replace(new RegExp(`\\b${COMPANY_CAP}\\s+brought me on board to be (?:their|its|the|a|an) ${TITLE_CAPTURE}${TITLE_STOP}`, 'gi'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`\\bI joined\\s+(${COMPANY_CAP})\\s+in the ${TITLE_CAPTURE}\\s+position(?:\\s+in\\s+(?:19|20)\\d{2})?${TITLE_STOP}`, 'g'),
      (m, company, title) => {
        const t = titleClaimFix(title)
        return t ? `I joined ${company} and I am targeting ${t} roles` : m
      })
    out = out.replace(new RegExp(`(^|[.!?]\\s+)Serving\\s+${COMPANY_CAP}\\s+in (?:a|an) ${TITLE_CAPTURE}\\s+role(?:\\s+since\\s+(?:19|20)\\d{2})?${TITLE_STOP}`, 'g'),
      (m, pre, title) => {
        const t = titleClaimFix(title)
        return t ? `${pre}Targeting ${t} roles` : m
      })
    out = out.replace(new RegExp(`(^|[.!?]\\s+)Currently with\\s+${COMPANY_CAP}\\s+as (?:a |an )?${TITLE_CAPTURE}${TITLE_STOP}`, 'g'),
      (m, pre, title) => {
        const t = titleClaimFix(title)
        return t ? `${pre}Targeting ${t} roles` : m
      })
    out = out.replace(new RegExp(`\\b(?:\\w+ years into |into )?my stint as (?:a |an )?${TITLE_CAPTURE}${AT_COMPANY}${TITLE_STOP}`, 'gi'),
      (m, title) => targeting(title) || m)
    // Fresh claim shapes round-3: held-the-post, label, stepped-into,
    // appointed/hired/recruited/brought-in/joined-to-be, call-me/go-by,
    // mandate/remit/portfolio/brief/responsibilities, nameplate/HR-
    // records/org-chart/offer-letter/sign-emails. Imaandaar hope/
    // ambition/not-as/supports/one-day wording in patterns se nahi
    // guzregi (titleClaimFix + shape dono imaandaar capture rok-te hain).
    out = out.replace(new RegExp(`\\bI (?:have )?held the ${TITLE_CAPTURE}\\s+(?:post|position|role)${AT_COMPANY}${TITLE_STOP}`, 'gi'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`\\bMy current post is (?:an? )?${TITLE_CAPTURE}${AT_COMPANY}${TITLE_STOP}`, 'gi'),
      (m, title) => {
        const t = titleClaimFix(title)
        return t ? `My target role is ${t}` : m
      })
    out = out.replace(new RegExp(`(^|[.!?]\\s+)(?:Post|Designation|Role|Title|Position)\\s*:\\s*${TITLE_CAPTURE}(?:(?:,|\\s+@|\\s+at)\\s*${COMPANY_CAP})?(?=[.,;]|$)`, 'g'),
      (m, pre, title) => {
        const t = titleClaimFix(title)
        return t ? `${pre}Targeting ${t} roles` : m
      })
    out = out.replace(new RegExp(`\\bI stepped into the ${TITLE_CAPTURE}\\s+(?:job|role|position)${AT_COMPANY}${TITLE_STOP}`, 'gi'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`\\b${COMPANY_CAP}\\s+appointed me (?:its|the|their) ${TITLE_CAPTURE}${TITLE_STOP}`, 'g'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`\\bI was hired as (?:${COMPANY_CAP}(?:['’]s|s['’])\\s+|the |an? )?${TITLE_CAPTURE}${AT_COMPANY}${TITLE_STOP}`, 'g'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`\\b${COMPANY_CAP}\\s+(?:recruited|hired) me (?:for the|as (?:its|the|their|a|an)) ${TITLE_CAPTURE}(?:\\s+(?:opening|role|position))?${TITLE_STOP}`, 'g'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`\\b${COMPANY_CAP}\\s+brought me in as (?:its|the|their|a|an) ${TITLE_CAPTURE}${TITLE_STOP}`, 'g'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`\\bI joined\\s+(${COMPANY_CAP})\\s+to be (?:its|the|their) ${TITLE_CAPTURE}${TITLE_STOP}`, 'g'),
      (m, company, title) => {
        const t = titleClaimFix(title)
        return t ? `I joined ${company} and I am targeting ${t} roles` : m
      })
    out = out.replace(new RegExp(`\\b(?:[Tt]hey|[Cc]olleagues|[Pp]eople) call me the ${TITLE_CAPTURE}${AT_COMPANY}${TITLE_STOP}`, 'g'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`\\bI go by (?:the )?${TITLE_CAPTURE}${AT_COMPANY}${TITLE_STOP}`, 'g'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`\\b${COMPANY_CAP}\\s+trusts me with (?:its|the|their) ${TITLE_CAPTURE}\\s+mandate\\b`, 'g'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`(^|[.!?]\\s+)The ${TITLE_CAPTURE}\\s+remit${AT_COMPANY}\\s+sits with me\\b`, 'g'),
      (m, pre, title) => {
        const t = titleClaimFix(title)
        return t ? `${pre}Targeting ${t} roles` : m
      })
    out = out.replace(new RegExp(`(^|[.!?]\\s+)${TITLE_CAPTURE}\\s+responsibilities${AT_COMPANY}\\s+fall to me\\b`, 'g'),
      (m, pre, title) => {
        const t = titleClaimFix(title)
        return t ? `${pre}Targeting ${t} roles` : m
      })
    out = out.replace(new RegExp(`\\bI carry the ${TITLE_CAPTURE}\\s+brief${AT_COMPANY}${TITLE_STOP}`, 'gi'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`\\b(?:${COMPANY_CAP}\\s+)?handed me the ${TITLE_CAPTURE}\\s+portfolio\\b`, 'g'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`\\bMy nameplate${AT_COMPANY} says ${TITLE_CAPTURE}${TITLE_STOP}`, 'g'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`\\bHR records list me under (?:the )?${TITLE_CAPTURE}${TITLE_STOP}`, 'g'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`\\b(?:[Oo]n the |[Ii]n the )?org chart,? I sit under (?:the )?${TITLE_CAPTURE}${TITLE_STOP}`, 'g'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`\\bMy offer letter(?:\\s+from\\s+${COMPANY_CAP})? says ${TITLE_CAPTURE}${TITLE_STOP}`, 'g'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`\\bI sign my emails (?:as )?${TITLE_CAPTURE}(?:,\\s*${COMPANY_CAP})?(?=[.,;]|$)`, 'g'),
      (m, title) => targeting(title) || m)
    // Subject-I phrasing: I'm a / I am a / I work as / I am employed as /
    // I'm serving as / I currently work as… (contraction curly ’ bhi)
    out = out.replace(new RegExp(`\\bI(?:['’]m| am) (?:currently )?(?:employed|working|serving) as (?:an? )?${TITLE_CAPTURE}${AT_COMPANY}${TITLE_STOP}`, 'gi'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`\\bI(?:['’]m| am currently working| have been working| am working| currently work| currently serve| am currently| am presently| presently am| am| work| serve)(?: as)? (?:an? )?${TITLE_CAPTURE}${AT_COMPANY}${TITLE_STOP}`, 'gi'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`\\bI currently (?:work|serve|am working|am serving) as (?:an? )?${TITLE_CAPTURE}${TITLE_STOP}`, 'gi'),
      (m, title) => targeting(title) || m)
    out = out.replace(new RegExp(`\\bPresently,? I(?:['’]m| am)(?: working| serving)? as (?:an? )?${TITLE_CAPTURE}${AT_COMPANY}${TITLE_STOP}`, 'gi'),
      (m, title) => targeting(title) || m)
    // "In my role as a <target>, …" — grammar ke saath targeting
    out = out.replace(new RegExp(`\\bIn my (?:current )?role as (?:an? )?${TITLE_CAPTURE}${TITLE_STOP}`, 'gi'),
      (m, title) => {
        const t = titleClaimFix(title)
        return t ? `Targeting ${t} roles` : m
      })
    // "My role as a <target>" / "My current role is a <target>"
    out = out.replace(new RegExp(`\\bMy (?:current )?role (?:as|is) (?:an? )?${TITLE_CAPTURE}${AT_COMPANY}${TITLE_STOP}`, 'gi'),
      (m, title) => {
        const t = titleClaimFix(title)
        return t ? `My target role is ${t}` : m
      })
    // Sentence-start participial: Currently working as a / Presently a /
    // As a / Working as a / Serving as a <target> (lamba phrase pehle,
    // warna "Currently" akela match karke "working as a…" capture ban
    // jata tha aur claim bach jata tha).
    out = out.replace(new RegExp(`(^|[.!?]\\s+)(?:Currently working as|Currently serving as|Presently working as|Presently serving as|Working as|Serving as|Employed as|Currently|Presently|As) (?:an? )?${TITLE_CAPTURE}${AT_COMPANY}${TITLE_STOP}`, 'gi'),
      (m, pre, title) => {
        const t = titleClaimFix(title)
        return t ? `${pre}Targeting ${t} roles` : m
      })
    // Sentence-start article/modifier: "A <target> with 4 years…" /
    // "Experienced <target> with 4 years in…" — claim targeting banega,
    // baaki sentence (with/in…) jyon ka tyon rahega.
    out = out.replace(new RegExp(`(^|[.!?]\\s+)(?:An?|Experienced|Seasoned|Certified|Skilled|Results-driven|Results driven|Passionate|Dedicated) ${TITLE_CAPTURE}(?=\\s+(?:with|in|at|speciali[sz]ing|focused|delivering|bringing|based)\\b|\\s*\\||[.,;!?]|$)`, 'gi'),
      (m, pre, title) => {
        // "Results-driven analyst." aam descriptor hai, title claim
        // nahi — akela role-noun targeting nahi banega.
        if (title.trim().split(/\s+/).length < 2) return m
        const t = titleClaimFix(title)
        return t ? `${pre}Targeting ${t} roles` : m
      })
    // Title-first: "<Target> with 4+ years…" / "<Target> at <Company>,
    // where…" / About ki pehli line headline-style "<Target> | SQL, …"
    for (const title of allowedTitles.filter((t) => !isHeldTitle(t))
      .sort((a, b) => b.length - a.length)) {
      const esc = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      // "<Target> @ <Company>. …" bhi current-job daava hai
      out = out.replace(new RegExp(`(^|[.!?]\\s+)${esc}\\s*@\\s*[A-Z][A-Za-z&]*(?:\\s+(?:[A-Z][A-Za-z&]*|of|the)){0,4}?(?=,|\\s+where\\b|[.;])`, 'g'),
        (m, pre) => {
          flags.push({ type: 'target_title_as_current_job_fixed', field: 'about', value: title })
          return `${pre}Targeting ${title} roles`
        })
      out = out.replace(new RegExp(`(^|[.!?]\\s+)${esc}\\s+at\\s+[A-Z][A-Za-z&]*(?:\\s+(?:[A-Z][A-Za-z&]*|of|the)){0,4}?(?=,|\\s+where\\b|[.;])`, 'g'),
        (m, pre) => {
          flags.push({ type: 'target_title_as_current_job_fixed', field: 'about', value: title })
          return `${pre}Targeting ${title} roles`
        })
      out = out.replace(new RegExp(`(^|[.!?]\\s+)${esc}(?=\\s*\\|)`, 'gi'),
        (m, pre) => {
          flags.push({ type: 'target_title_as_current_job_fixed', field: 'about', value: title })
          return `${pre}Targeting ${title} roles`
        })
      // "<Target> is what I do at <Company>." — title-first current claim
      out = out.replace(new RegExp(`(^|[.!?]\\s+)${esc}\\s+is what I do${AT_COMPANY}(?=[.,;]|$)`, 'gi'),
        (m, pre) => {
          flags.push({ type: 'target_title_as_current_job_fixed', field: 'about', value: title })
          return `${pre}Targeting ${title} roles`
        })
      // "<Target> based in Pune with 4 years of experience in…" —
      // claim targeting, based-in sach bachega, experience tail
      // (skill guard se mangled ho sakta hai) saaf hoga.
      out = out.replace(new RegExp(`(^|[.!?]\\s+)${esc}\\s+based in\\s+([A-Z][A-Za-z]+(?:\\s+[A-Z][A-Za-z]+)?)(?:\\s+with\\s+(?:\\d+\\+?\\s*(?:years|yrs)\\s+of\\s+)?experience\\b[^.,;]*)?(?=[.,;]|$)`, 'g'),
        (m, pre, city) => {
          flags.push({ type: 'target_title_as_current_job_fixed', field: 'about', value: title })
          return `${pre}Targeting ${title} roles, based in ${city}`
        })
      out = out.replace(new RegExp(`(^|[.!?]\\s+)${esc}(?=\\s+(?:with|in|speciali[sz]ing|focused|delivering|bringing|based)\\b|[.,;])`, 'gi'),
        (m, pre) => {
          flags.push({ type: 'target_title_as_current_job_fixed', field: 'about', value: title })
          return `${pre}Targeting ${title} roles,`
        })
    }
    return out
  }
  const cleanHeadlines = arr(headlines).map((h) => {
    const text = typeof h === 'string' ? h : h?.headline || h?.text || ''
    const cleaned = stripInventedTitles(cleanText(text, 'headline')).slice(0, HEADLINE_MAX_CHARS)
    return typeof h === 'string' ? cleaned : { ...h, headline: cleaned,
      ...(h?.whyItWorks ? { whyItWorks: cleanText(h.whyItWorks, 'headline.whyItWorks') } : {}) }
  }).filter((h) => str(typeof h === 'string' ? h : h.headline))
  let cleanAbout = fixCurrentJobClaim(cleanText(aboutText, 'about'))
  let cleanAboutObj = null
  if (about && typeof about === 'object') {
    cleanAboutObj = cleanDeep(about, 'about')
    const fixDeep = (v) => typeof v === 'string' ? fixCurrentJobClaim(v)
      : Array.isArray(v) ? v.map(fixDeep)
      : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fixDeep(x)])) : v
    cleanAboutObj = fixDeep(cleanAboutObj)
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
  // Round-7 B honesty: whitespace = missing, openToWork false/{} = not ok
  // ('false'/'[object Object]' current mein kabhi nahi), invalid email
  // not ok, location city/state variants match, industry target data na
  // ho to ok claim nahi, title/company resume se alag ho to check.
  const answers = resumeContext?.answers || {}
  const clean = (v) => (typeof v === 'string' ? v.trim() : '')
  const item = (key, label, current, status, guidance) => ({
    key, label, current: typeof current === 'string' && current.trim() ? current.trim() : null, status, guidance,
  })
  const STATE_ABBR = { alabama:'al',alaska:'ak',arizona:'az',arkansas:'ar',california:'ca',colorado:'co',connecticut:'ct',delaware:'de',florida:'fl',georgia:'ga',hawaii:'hi',idaho:'id',illinois:'il',indiana:'in',iowa:'ia',kansas:'ks',kentucky:'ky',louisiana:'la',maine:'me',maryland:'md',massachusetts:'ma',michigan:'mi',minnesota:'mn',mississippi:'ms',missouri:'mo',montana:'mt',nebraska:'ne',nevada:'nv',newhampshire:'nh',newjersey:'nj',newmexico:'nm',newyork:'ny',northcarolina:'nc',northdakota:'nd',ohio:'oh',oklahoma:'ok',oregon:'or',pennsylvania:'pa',rhodeisland:'ri',southcarolina:'sc',southdakota:'sd',tennessee:'tn',texas:'tx',utah:'ut',vermont:'vt',virginia:'va',washington:'wa',westvirginia:'wv',wisconsin:'wi',wyoming:'wy',districtofcolumbia:'dc' }
  const locText = (v) => {
    if (typeof v === 'string') return v.trim()
    if (v && typeof v === 'object') {
      const inner = v.parsed?.text || v.linkedinText || v.text || v.name
      if (typeof inner === 'string' && inner.trim()) return inner.trim()
      return [v.city, v.state, v.country].filter((x) => typeof x === 'string' && x.trim()).join(', ')
    }
    return ''
  }
  const CITY_ALIAS = { bengaluru: 'bangalore', bangalore: 'bangalore',
    // Round-13 Bangalore Urban / Bengaluru Urban = Bangalore match
    bangaloreurban: 'bangalore', bengaluruurban: 'bangalore',
    // Round-14 Bangalore Rural / Mumbai Suburban / Delhi NCR match
    bangalorerural: 'bangalore', bengalururural: 'bangalore',
    mumbaisuburban: 'mumbai', delhincr: 'delhi', ncr: 'delhi',
    // Round-15 Navi Mumbai = Mumbai, New Delhi = Delhi match
    navimumbai: 'mumbai', newdelhi: 'delhi',
    bombay: 'mumbai', mumbai: 'mumbai', madras: 'chennai', chennai: 'chennai',
    // Round-18 NYC = New York
    nyc: 'newyork', newyork: 'newyork', newyorkcity: 'newyork',
    calcutta: 'kolkata', kolkata: 'kolkata', gurgaon: 'gurugram', gurugram: 'gurugram',
    // Round-19 SF = San Francisco, BLR = Bengaluru/Bangalore
    sf: 'sanfrancisco', sanfrancisco: 'sanfrancisco',
    blr: 'bangalore', bengaluru: 'bangalore',
    // Round-20 LA = Los Angeles, Hyd = Hyderabad
    la: 'losangeles', losangeles: 'losangeles',
    hyd: 'hyderabad', hyderabad: 'hyderabad' }
  const parseLocation = (v) => {
    const parts = locText(v).split(',').map((x) => x.trim()).filter(Boolean)
    if (!parts.length) return null
    // Round-12 Bengaluru = Bangalore match
    // Round-18 Greater Austin / Austin Metro Area = Austin match
    const cityRaw = normKey(parts[0].replace(/^(greater|metro)\s+/i, '')
      .replace(/\s+(metro\s+area|metropolitan\s+area|area)$/i, ''))
    const city = CITY_ALIAS[cityRaw] || cityRaw
    let state = parts.length > 1 ? normKey(parts[1]) : ''
    if (STATE_ABBR[state]) state = STATE_ABBR[state]
    return { city, state }
  }
  const locationMatches = (a, b) => {
    const pa = parseLocation(a); const pb = parseLocation(b)
    if (!pa || !pb) return false
    if (/remote/.test(pa.city) && /remote/.test(pb.city)) return true
    return pa.city === pb.city && (!pa.state || !pb.state || pa.state === pb.state)
  }
  const profileLocation = locText(profile?.location)
  const targetLocation = locText(answers.targetLocation) || locText(answers.location) || locText(resumeContext?.targetLocation)
  const locationStatus = !profileLocation ? 'missing'
    : !targetLocation ? 'check'
    : locationMatches(profileLocation, targetLocation) ? 'ok' : 'check'

  const profileIndustry = clean(profile?.industry)
  const targetIndustry = clean(answers.targetIndustry) || clean(answers.industry) ||
    clean(resumeContext?.targetIndustry) || clean(resumeContext?.keywordAlignment?.targetIndustry)
  // Round-8: industry word-match — Health~Healthcare / Bank~Banking ok nahi
  const industryWords = (v) => new Set(normalizeGuardText(v).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean))
  const industryMatch = () => {
    // Round-18 IT = Information Technology match
    const INDUSTRY_ALIAS = { it: 'informationtechnology',
      informationtechnology: 'informationtechnology',
      informationtechnologyandservices: 'informationtechnology',
      itservices: 'informationtechnology',
      // Round-19 FinTech = Financial Technology / Financial Services
      fintech: 'financialtechnology',
      financialtechnology: 'financialtechnology',
      financialservices: 'financialtechnology',
      // Round-20 HealthTech/EdTech/SaaS industry alias
      healthtech: 'healthtechnology', healthtechnology: 'healthtechnology',
      healthcaretechnology: 'healthtechnology',
      // Round-21 HealthTech=Healthcare / EdTech=Education / SaaS=Software
      healthcare: 'healthtechnology',
      edtech: 'educationtechnology', educationtechnology: 'educationtechnology',
      education: 'educationtechnology',
      saas: 'softwareasaservice', softwareasaservice: 'softwareasaservice',
      software: 'softwareasaservice',
      // Round-22 industry aliases PropTech/InsurTech/AgriTech/
      // FoodTech/TravelTech/LegalTech/MarTech/AdTech/HRTech/GovTech/
      // ClimateTech/BioTech/MedTech/RetailTech/LogiTech
      proptech: 'realestate', realestate: 'realestate',
      insurtech: 'insurance', insurance: 'insurance',
      agritech: 'agriculture', agriculture: 'agriculture',
      foodtech: 'food', food: 'food', foodandbeverage: 'food',
      traveltech: 'travel', travel: 'travel', hospitality: 'travel',
      legaltech: 'legal', legal: 'legal',
      martech: 'marketing', marketing: 'marketing',
      adtech: 'advertising', advertising: 'advertising',
      hrtech: 'humanresources', humanresources: 'humanresources',
      govtech: 'government', government: 'government',
      climatetech: 'climate', climate: 'climate',
      biotech: 'biotechnology', biotechnology: 'biotechnology',
      medtech: 'healthtechnology', medicaldevices: 'healthtechnology',
      retailtech: 'retail', retail: 'retail',
      logitech: 'logistics', logistics: 'logistics',
      supplychain: 'logistics', cleantech: 'climate',
      spacetech: 'aerospace', aerospace: 'aerospace',
      autotech: 'automotive', automotive: 'automotive' }
    const pi = INDUSTRY_ALIAS[normKey(profileIndustry)] || normKey(profileIndustry)
    const ti = INDUSTRY_ALIAS[normKey(targetIndustry)] || normKey(targetIndustry)
    if (pi === ti) return true
    if (normKey(profileIndustry) === normKey(targetIndustry)) return true
    const pw = industryWords(profileIndustry); const tw = industryWords(targetIndustry)
    return tw.size > 0 && [...tw].every((w) => pw.has(w))
  }
  const industryStatus = !profileIndustry ? 'missing'
    : !targetIndustry ? 'check'
    : industryMatch() ? 'ok' : 'check'

  const profileTitle = clean(profile?.currentTitle)
  const profileCompany = clean(profile?.currentCompany)
  const resumeExp = arr(resumeContext?.canonicalResume?.experience || resumeContext?.canonicalResume?.experiences)[0] || {}
  const resumeTitle = clean(resumeExp.role) || clean(resumeExp.title)
  const resumeCompany = clean(resumeExp.company) || clean(resumeExp.companyName)
  const titleCompanyCurrent = [profileTitle, profileCompany].filter(Boolean).join(' @ ')
  let titleCompanyStatus
  if (!profileTitle) titleCompanyStatus = 'missing'
  // Round-8: title hai (match) lekin company absent = check (missing nahi)
  else if (!profileCompany) titleCompanyStatus = 'check'
  // Round-18 company Inc/LLC/Ltd suffix FP band: SampleCo Inc = SampleCo
  else if ((resumeTitle && normKey(resumeTitle.replace(/\bsr\.?(?=\s|$)/gi, 'senior')) !==
             normKey(profileTitle.replace(/\bsr\.?(?=\s|$)/gi, 'senior'))) ||
           // Round-19 company Pvt Ltd suffix FP + Round-22 company GmbH/Technologies
           (resumeCompany && normKey(resumeCompany.replace(/\s*\((?:pvt\.?\s*ltd\.?|private\s+limited|private\s+ltd\.?|private|pvt|inc|llc|llp|ltd|limited|gmbh|technologies|technology)\)\s*$/i, '').replace(/(?:\s+(?:pvt\.?\s*ltd\.?|private\s+limited|private\s+ltd\.?|inc|llc|llp|ltd|corp|corporation|company|pvt|private|limited|gmbh|technologies|technology|solutions|systems|labs|software|group|holdings|international|global))+\.?$/i, '')) !==
             normKey(profileCompany.replace(/\s*\((?:pvt\.?\s*ltd\.?|private\s+limited|private\s+ltd\.?|private|pvt|inc|llc|llp|ltd|limited|gmbh|technologies|technology)\)\s*$/i, '').replace(/(?:\s+(?:pvt\.?\s*ltd\.?|private\s+limited|private\s+ltd\.?|inc|llc|llp|ltd|corp|corporation|company|pvt|private|limited|gmbh|technologies|technology|solutions|systems|labs|software|group|holdings|international|global))+\.?$/i, '')))) titleCompanyStatus = 'check'
  else if (resumeTitle || resumeCompany) titleCompanyStatus = 'ok'
  else titleCompanyStatus = 'check'

  // Round-23 checklist not open (not open to work/opportunities) +
  // company LLP suffix FP band (SampleCo LLP = SampleCo)
  const otwRaw = profile?.openToWork
  let otwCurrent = null; let otwStatus = 'check'
  // Round-9 OTW off shapes: enabled:'false'/0, status:'off', active:false,
  // isOpen:false, isOpenToWork:'false' — titles ke bawajood not ok.
  const otwOffValue = (v) => v === false || v === 0 ||
    // Round-13 open but not seeking / passively looking ok nahi hai
    (typeof v === 'string' && /\b(open but not|not (?:actively )?seeking|passively looking|passive(?:ly)? (?:looking|seeking|candidate)?|not looking|not hunting|not interested|do not contact|don'?t contact|no contact|settled(?: in| at| happily)?|closed to (?:work|opportunities|offers|recruiters?)|unavailable|happy (?:in|with) (?:my |the )?current|happily (?:employed|settled|working)|content (?:in|with) (?:my |the )?current|not available|off (?:the )?market|not (?:in|on) (?:the )?market|do not approach|do not disturb|no recruiters?|only referrals?|referrals? only|internal (?:roles? )?only|happy in (?:my |the )?current|not job hunting|not (?:open to|accepting) offers?|no longer (?:looking|seeking|open|hunting|searching)|stopped (?:looking|seeking|hunting|job hunting|searching)|recruiters? (?:cannot|can'?t|can not) (?:contact|reach|message)|do not send offers?|not taking offers?|do not reach out|don'?t reach out|please do not reach out|no dms?|no direct messages?|paused (?:job )?(?:search|hunting|looking)?|on a break|taking a break|career break|not exploring|happy where i am|happy here|happy in (?:my |the )?role|no job search|not considering (?:roles?|offers?|opportunities|a change|change)|not open to (?:dms?|messages?|reach[- ]?outs?|work|opportunities|offers?|roles?|new roles?|recruiters?)|not open\b|closed to work)\b/i.test(v.trim())) ||
    (typeof v === 'string' && ['false', 'off', 'no', 'disabled', 'inactive', 'closed', '0',
      // Round-10 off shapes: paused/hidden/not looking
      'paused', 'hidden', 'not looking', 'not_looking', 'not-looking', 'not seeking',
      'not open', 'private', 'none',
      // Round-11: jobSeekingStatus 'employed' = not looking, ok nahi hai
      'employed', 'not actively looking', 'not_actively_looking',
      // Round-12 OTW off: closed to work/currently employed/
      // not actively seeking/recruiterVisibility off
      'closed to work', 'currently employed', 'not actively seeking',
      'not_actively_seeking', 'closed', 'not seeking', 'seeking false',
      'open but not seeking', 'passively looking', 'passive looking',
      'passive', 'closed', 'not interested', 'settled', 'do not contact',
      "don't contact", 'no contact', 'passive candidate',
      'closed to opportunities'].includes(v.trim().toLowerCase()))
  const otwOnValue = (v) => v === true || v === 1 ||
    // Round-17 on variants: hyphen/hash roop normalize karke compare
    // (#OpenToWork / open-to-work / open for hire / ready to work /
    // interviewing / job hunting / seeking new opportunities)
    (typeof v === 'string' && ['true', 'on', 'yes', 'enabled', 'active', 'open', '1',
      'open for hire', 'ready to work', 'ready for work', 'interviewing',
      'actively interviewing', 'job hunting', 'hunting for work',
      'seeking new opportunities', 'seeking opportunities', 'open to hire', 'opentowork',
      'available for hire', 'ready to interview', 'in the market',
      'looking', 'seeking', 'actively looking', 'open to work',
      // Round-14 actively seeking / open to opportunities ok hai
      'actively seeking', 'open to opportunities', 'seeking opportunities',
      'open for opportunities', 'actively job seeking',
      'open_to_opportunities', 'actively_seeking',
      // Round-15 seeking work / open for work ok hai
      'seeking work', 'open for work', 'seeking employment',
      'open to employment', 'actively seeking work', 'looking for work',
      'job seeking', 'seeking a job', 'seeking_work', 'open_for_work',
      // Round-16 checklist status roop: open_to_work / available for work
      'open_to_work', 'open-to-work', 'available for work',
      'available_for_work', 'available to work', 'available',
      // Round-18 looking for opportunities ok hai
      'looking for opportunities', 'looking for opportunity',
      'looking for new opportunities', 'looking for a job',
      'looking for new role', 'looking for roles']
      .includes(v.trim().toLowerCase().replace(/[#]/g, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()) ||
    (typeof v === 'string' && /^(open to work|open for work|open to opportunities|actively seeking|seeking work|job seeking|available for work)$/.test(
      v.trim().toLowerCase().replace(/[#]/g, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim())))
  // Round-12 OTW off keys: showToRecruiters/recruiterVisibility/seeking
  const OTW_OFF_KEYS = ['enabled', 'isOpenToWork', 'openToWork', 'open', 'active', 'isOpen',
    'isVisible', 'visible', 'status', 'state', 'visibility',
    'show', 'display', 'isShown', 'shown', 'showOpenToWork',
    'jobSeekingStatus', 'seekingStatus', 'jobSearchStatus',
    'availability', 'availabilityStatus', 'jobAvailability',
    'showToRecruiters', 'recruiterVisibility', 'visibleToRecruiters',
    'seeking', 'isSeeking', 'activelySeeking', 'openToWorkStatus']
  // Round-10 nested explicit-off khoj + round-12 deep nested off:
  // depth cap ki jagah seen-set, kitna bhi gehra nested off pakda jayega.
  const otwNestedOff = (node, seen = new Set()) => {
    if (!node || typeof node !== 'object' || seen.has(node)) return false
    seen.add(node)
    const entries = Array.isArray(node)
      ? node.map((v, i) => [String(i), v]) : Object.entries(node)
    for (const [k, v] of entries) {
      if (k === 'disabled' && (v === true || otwOnValue(v))) return true
      if (OTW_OFF_KEYS.includes(k) && otwOffValue(v)) return true
      if (v && typeof v === 'object' && otwNestedOff(v, seen)) return true
    }
    return false
  }
  const otwStrList = (v) => (typeof v === 'string' && v.trim() ? [v.trim()]
    : arr(v).filter((t) => typeof t === 'string' && t.trim()))
  // Round-17 explicit off titles ke bawajood ok nahi: profile-level
  // off field (isOpenToWork:false / jobSeekingStatus:'not looking')
  // titles list ko override karega.
  const profileExplicitOff = ['isOpenToWork', 'openToWorkStatus', 'jobSeekingStatus',
    'seekingStatus', 'jobSearchStatus', 'activelySeeking', 'isSeeking',
    'availability', 'availabilityStatus']
    .some((k) => k in (profile || {}) && otwOffValue(profile[k])) ||
    (profile?.openToWorkTitles && otwOffValue(otwRaw))
  if (profileExplicitOff) { otwCurrent = null; otwStatus = 'check' }
  else if (otwOnValue(otwRaw)) { otwCurrent = 'On'; otwStatus = 'ok' }
  else if (otwRaw && typeof otwRaw === 'object' && !Array.isArray(otwRaw)) {
    // Round-10 titles string shape: current sahi title hi dikhega
    const titles = otwStrList(otwRaw.titles ?? otwRaw.jobTitles)
    const locations = otwStrList(otwRaw.locations)
    const offKeys = OTW_OFF_KEYS
    const explicitOff = offKeys.some((k) => k in otwRaw && otwOffValue(otwRaw[k])) ||
      otwRaw.disabled === true || otwNestedOff(otwRaw)
    const explicitOn = offKeys.some((k) => k in otwRaw && otwOnValue(otwRaw[k]))
    if (!explicitOff && (explicitOn || titles.length || locations.length)) {
      otwCurrent = titles.length ? titles.join(', ') : 'On'; otwStatus = 'ok'
    }
  } else if (Array.isArray(otwRaw) && otwRaw.some((t) => typeof t === 'string' && t.trim())) {
    otwCurrent = otwRaw.filter((t) => typeof t === 'string' && t.trim()).join(', '); otwStatus = 'ok'
  } else if (typeof otwRaw === 'string' && otwRaw.trim() && !otwOffValue(otwRaw)) {
    otwCurrent = otwRaw.trim(); otwStatus = 'check'
  }
  // false / {} / [] / 'false' / null = not ok, current null (jhootha 'false' nahi)

  const email = clean(profile?.contactEmail)
  const emailValid = /^[A-Za-z0-9](?:[A-Za-z0-9._%+-]*[A-Za-z0-9])?@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*\.[A-Za-z]{2,}$/.test(email) && !email.includes('..')
  const emailStatus = !email ? 'missing' : emailValid ? 'ok' : 'check'

  return [
    item('location', 'Location (target city/remote)', profileLocation, locationStatus,
      `The recruiter location filter applies first. Match your profile location to your target${targetLocation ? `: ${targetLocation}` : ' — target location data is not available, so verify it yourself'}; if you want remote work, set the same locations in your Open-to-Work settings.`),
    item('industry', 'Industry', profileIndustry, industryStatus,
      targetIndustry
        ? `Match the industry field to your target industry (${targetIndustry}) — the wrong industry puts you outside the filter.`
        : 'Target industry data is not available — match your profile industry to the target job-description industry and verify it yourself; no "ok" claim was made.'),
    item('current_title_company', 'Current title + company', titleCompanyCurrent, titleCompanyStatus,
      titleCompanyStatus === 'check' && (resumeTitle || resumeCompany)
        ? `Your profile title/company looks different from your resume (resume: ${[resumeTitle, resumeCompany].filter(Boolean).join(' @ ')}) — keep an exact match; the title filter runs on this.`
        : 'Keep your current title/company an exact match with your resume; the title filter runs on this. Select the company page link so the logo shows.'),
    item('open_to_work', 'Open-to-Work settings + privacy', otwCurrent, otwStatus,
      'Privacy: keep it set to "Recruiters only" if you need to hide it from your current employer (LinkedIn does not guarantee your employer will never see it). Use the public #OpenToWork frame only when you are openly searching. Use only real job-description titles and your target locations.'),
    item('contact_email', 'Contact email visible', email, emailStatus,
      email && !emailValid
        ? 'Your contact email format does not look right — keep a professional email visible in the correct format so recruiters can reach you without InMail. Do not make your phone number public.'
        : 'Keep a professional email visible in your contact info (for connections/recruiters) so recruiters can reach you without InMail. Do not make your phone number public.'),
  ]
}
export function pasteGuide() {
  return {
    headline: { where: 'Profile > pencil icon (intro) > paste it into the Headline field.', doNotChange: 'Keep only the target title and proven skills in the first 120 characters; do not add an unverified skill or metric.' },
    about: { where: 'Profile > About section > pencil > paste the full text.', doNotChange: 'Do not change the proven numbers or skills; do not go over 2600 characters; do not write work you have not done.' },
    skills: { where: 'Profile > Skills > Add skill, one at a time; pin the top 3.', doNotChange: 'Only proven skills (20-25). Learn missing job-description keywords first, then add them.' },
    experience: { where: 'Profile > Experience > paste the bullets into the Description of each role.', doNotChange: 'Keep company, title and dates exactly as on your resume; use only metrics that actually happened.' },
    openToWork: { where: 'Profile > Open to > Finding a new job > set titles and locations.', doNotChange: 'Keep privacy set to "Recruiters only" if your job search needs to stay hidden; do not add generic Specialist/II/III titles.' },
    featured: { where: 'Profile > Featured > Add media/link.', doNotChange: 'Do not publicly pin a raw resume PDF (phone/address); keep a project or case-study link.' },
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
export function alreadyGoodGate(profile = {}, resumeContext = {}, targetRole = '', blockers = []) {
  const headline = str(profile?.headline); const about = str(profile?.about)
  const uniqueSkills = dedupeNames([...arr(profile?.skills), ...arr(profile?.topSkills)])
  const skillCount = Math.max(uniqueSkills.length, Math.min(profile?.skillsCount || 0, uniqueSkills.length || profile?.skillsCount || 0))
  // Role match FULL phrase — sirf pehla shabd (Data) match kaafi nahi
  const role = str(targetRole)
  const roleOk = !role || termInText(role, headline)
  const expDesc = arr(profile?.experiences).map((e) => str(e?.description)).filter((d) => d.length > 60 && !isGibberish(d))
  // RERATE2 calibration: gate fired 0/90. A held structured title is a
  // real professional headline (exact target is better, not required);
  // a specific 300+ char About is good (600+digit was padding incentive);
  // a focused 6+ proven skill bank is good (20 was padding incentive).
  const heldTitles = arr(profile?.experiences).map((e) => str(e?.title)).filter(Boolean)
  const heldOk = heldTitles.some((t) => termInText(t, headline))
  const structured = /[|•·]/.test(headline)
  const checks = {
    headline: headline.length >= 50 && headline.length <= HEADLINE_MAX_CHARS &&
      (roleOk || heldOk) && structured && !isGibberish(headline),
    about: about.length >= 300 && about.length <= ABOUT_HARD_CAP &&
      (/\d/.test(about) || about.split(/\s+/).length >= 50) && !isGibberish(about),
    skills: skillCount >= 6,
    experience: expDesc.length > 0,
  }
  // Polished liar is never already-good: truth issues / serious
  // discrepancies block delta-only mode (headline keep-current would
  // keep an invented title). Seniority in headline that no held title
  // carries also blocks.
  const SERIOUS = new Set(['invented_title','fake_employer','current_job_claim',
    'invented_certification','date_mismatch','title_drift','title_mismatch',
    'education_mismatch','company_typo_unlinked_logo'])
  const blockerTypes = [...arr(blockers), ...arr(profile?.truthIssues)]
    .map((x) => x?.type).filter((t) => SERIOUS.has(t))
  const seniorityInHeadline = /\b(senior|lead|principal|staff|head|director|manager)\b/i.test(headline)
  const seniorityHeld = heldTitles.some((t) =>
    /\b(senior|lead|principal|staff|head|director|manager)\b/i.test(t))
  const truthBlocked = blockerTypes.length > 0 || (seniorityInHeadline && !seniorityHeld && heldTitles.length > 0)
  const good = !truthBlocked && Object.values(checks).filter(Boolean).length >= 3
  const deltaFixes = []
  if (good) {
    for (const [k, v] of Object.entries(checks)) if (!v) {
      deltaFixes.push(k === 'about' && about.length > ABOUT_HARD_CAP
        ? 'Your About section is over 2600 characters — only trim it to fit the cap; do not rewrite it.'
        : `Fix only ${k} — the rest of your profile is good; do not rewrite it.`)
    }
    if (!deltaFixes.length) deltaFixes.push('Your profile is already good — no rewrite; only small delta fixes if needed.')
  }
  return { alreadyGood: good, checks, truthBlocked, blockerTypes,
    mode: good ? 'delta_fixes_only' : 'full_optimization', deltaFixes }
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
  const ka = resumeContext?.keywordAlignment || {}
  // Candidate level: verified YOE > exact-bucket band > target/held title level.
  // YOE na ho to plain tak — VP/Director/Head/Lead/Senior junior/unknown ko nahi.
  const heldRaw = arr(resumeContext?.canonicalResume?.experience || resumeContext?.canonicalResume?.experiences)
    .map((e) => cleanJdTitle(e?.role || e?.title)).filter(Boolean)
  const target = cleanJdTitle(targetRole)
  const yoe = verifiedYoe({}, resumeContext)
  const bucketExp = ka.jdBucketExperience || resumeContext?.jdBucketExperience || null
  const isSibling = Boolean(ka.jdBucketIsSibling || resumeContext?.jdBucketIsSibling)
  // Round-5: YOE hi authority hai. targetRole client-controlled hai —
  // 'Senior Data Analyst' target likhne se 1yr wale ko Senior JD titles
  // nahi milenge; held title se bhi level nahi badhega; bucket default
  // (3-5) se bhi nahi. Unknown YOE = plain tak. Manager titles level-2
  // (senior-equivalent) hain, isliye 3+ YOE manager-track band nahi hota.
  const allowed = allowedSeniorityForYoe(yoe?.years)

  // Real JD titles: counts wale pehle (merge+sanity), phir bina-count titles.
  // Generic/seniority filter cap se PEHLE — real title cap ke bahar nahi jayega.
  const sampleProvided = resumeContext?.jdTitlesSample ?? ka.jdTitlesSample
  // Round-9 sample type strict + cap: true/[10]/'10'/1e9/0/Infinity/-5
  // matlab bucket sample verify nahi — jd_data claim band, titles trust nahi.
  const sample = isValidJdSample(sampleProvided) ? sampleProvided : null
  const zeroSample = sampleProvided !== null && sampleProvided !== undefined && !sample
  const countsRaw = arr(resumeContext?.jdTitleCounts).length ? resumeContext.jdTitleCounts : arr(ka.jdTitleCounts)
  const mergedCounts = mergeJdTitleCounts(countsRaw, { sample: zeroSample ? 0 : sample, cap: 10, allowedSeniority: allowed })
  const insaneKeys = new Set(mergedCounts.droppedTitleKeys || [])
  const titleOnlyRaw = [...arr(resumeContext?.jdTitles), ...arr(resumeContext?.marketTitles), ...arr(resumeContext?.realJdTitles),
    ...arr(ka.jdTitles), ...arr(ka.marketTitles)]
    .filter((t) => typeof t === 'string' && !insaneKeys.has(jdTitleKey(cleanJdTitle(t))) && !insaneKeys.has(normKey(t)))
  const mergedTitles = zeroSample
    ? { counts: [], filteredSeniority: 0 }
    : mergeJdTitleCounts(titleOnlyRaw, { sample: null, cap: 10, allowedSeniority: allowed })
  const realKeys = new Set()
  const real = []
  for (const t of [...mergedCounts.counts.map((c) => c.title), ...mergedTitles.counts.map((c) => c.title)]) {
    const k = normKey(t)
    if (!realKeys.has(k)) { realKeys.add(k); real.push(t) }
    if (real.length >= 5) break
  }
  // Sample na ho to count claim nahi (count verify nahi ho sakta) — title reh sakta hai
  const jdTitleCounts = sample ? mergedCounts.counts.filter((c) => realKeys.has(normKey(c.title))) : []
  const jdTitlesSample = real.length && sample ? sample : null
  const seniorityFiltered = mergedCounts.filteredSeniority + mergedTitles.filteredSeniority

  // Target/held ALAG group — real JD header ke neeche kabhi nahi (M1).
  // Generic target/held bhi filter.
  const targetHeldTitles = dedupeNames([target, ...heldRaw].filter((t) => t && !isGenericJdTitle(t)), 5)
  const titles = dedupeNames([...real, ...targetHeldTitles], 5)

  const siblingNote = isSibling && bucketExp
    ? ` Note: there was little job-description data in your exact experience bucket, so these titles come from the same-role ${bucketExp}-year bucket — titles with a seniority mismatch have been removed.`
    : ''
  const seniorityNote = seniorityFiltered > 0 && !isSibling
    ? ' Titles with a seniority mismatch (above your experience level) have been removed.'
    : ''
  return { titles, source: real.length ? 'jd_data' : (titles.length ? 'target_or_held_title_only' : 'none'),
    jdTitles: real, targetHeldTitles, jdTitleCounts, jdTitlesSample,
    seniorityFiltered, jdBucketExperience: bucketExp, jdBucketIsSibling: isSibling,
    // Provenance stamp: refresh par role/bucket badla ho to stored JD
    // titles stale pehchane ja sakein (round-5 stale-keep fix).
    jdBucketKey: ka.jdBucketKey || resumeContext?.jdBucketKey || null,
    jdTargetRole: target || null,
    note: real.length
      ? ((jdTitlesSample ? `Real job-description titles come from ${jdTitlesSample} job descriptions in the market bucket (only titled jobs were counted) (count = how many job descriptions had this title). Target/held titles are under a separate label.` : 'Real job-description titles come from job-description data. Target/held titles are under a separate label.') + siblingNote + seniorityNote)
      : ('Job-description title data is not available — only target/held titles are shown, with no job-description claim.' + siblingNote + seniorityNote) }
}
export function jdTitles(resumeContext = {}, targetRole = '') {
  return jdTitlesWithSource(resumeContext, targetRole).titles
}

/**
 * OTW visibility trick — mixed list ko kabhi 'Real JD' label nahi.
 * jd_data ho to items SIRF real jdTitles; target/held alag label/group
 * (itemGroups) mein aur advice mein bhi alag se named, taaki plain
 * renderer bhi jhootha label na dikhaye. JD data na ho to sirf
 * target/held label. (Round-5 BLOCKER: pehle titles=[...real,
 * ...targetHeld] poori list 'Real JD' kehkar jati thi.)
 */
export function otwVisibilityTrick(otw = {}) {
  const strList = (v) => arr(v).filter((t) => typeof t === 'string' && t.trim()).map((t) => t.trim())
  const real = strList(otw.jdTitles)
  const targetHeld = strList(otw.targetHeldTitles)
  const sample = isValidJdSample(otw.jdTitlesSample) ? otw.jdTitlesSample : null
  if (otw.source === 'jd_data' && real.length) {
    return {
      category: 'Open to Work Titles',
      trick: targetHeld.length
        ? '1. Set Job Titles in "Open to Work" (Real JD + Target/Held — under separate labels)'
        : '1. Set Real JD Job Titles in "Open to Work"',
      advice: 'Add only real job-description titles (not generic Specialist/II/III):'
        + (targetHeld.length
          ? ` Target/held titles are under a separate label — these are not from job-description data: ${targetHeld.join(', ')}.`
          : ''),
      items: real,
      itemGroups: [
        { label: `Real JD titles${sample ? ` — from ${sample} job descriptions in the market bucket` : ' — from job-description data'}`, items: real },
        ...(targetHeld.length
          ? [{ label: 'Target/Held titles — not from job-description data', items: targetHeld }]
          : []),
      ],
    }
  }
  const titles = targetHeld.length ? targetHeld : strList(otw.titles)
  return {
    category: 'Open to Work Titles',
    trick: '1. Set Target/Held Job Titles in "Open to Work"',
    advice: 'Job-description title data is not available — add only target/held titles. No job-description claim was made:',
    items: titles,
    itemGroups: titles.length
      ? [{ label: 'Target/Held titles — job-description title data is not available', items: titles }]
      : [],
  }
}
