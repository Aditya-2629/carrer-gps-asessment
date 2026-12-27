/**
 * LinkedIn Sections Checklist + Dates Consistency (deterministic, 0 LLM).
 *
 * Ek jagah saaf view: kaunsi section bani hai, kaunsi kamzor/khaali hai,
 * aur kis par data hi nahi (not_assessed — imaandaar, guess nahi).
 * Featured item mein asal file/link/media hai ya sirf title — ye bhi check.
 * Dates: LinkedIn job/education dates vs resume dates, company/degree
 * match karke start/end farak flag; match = ok, data na ho = not_assessed.
 */

const arr = (v) => (Array.isArray(v) ? v : [])
const str = (v) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim())
const norm = (v) => str(v).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const normKey = (v) => norm(v).replace(/\s+/g, '')

// Scraper shape badalta rehta hai (imageUrl/postUrl/thumbnailUrl/articleUrl…)
// — key naam ke pattern par media pehchano, fixed list par nahi. Link
// kabhi description text ke andar hota hai (url field hi nahi) — wahan
// se bhi asal URL nikalo, warna strong profile ko false fail milega.
const MEDIA_KEY_RE = /(url|link|href|media|image|thumbnail|video|document|file|attachment|slides|preview|cover)/i
const TEXT_KEY_RE = /^(description|summary|text|caption|subtitle|details)$/i
const URL_RE = /^(https?:\/\/|www\.)[^\s]+$/i
const EMBEDDED_URL_RE = /(?:https?:\/\/|www\.)[^\s<>"')\]]+/gi

/** Item ke andar ke asal media/link URLs (media field ya description mein). */
export function mediaUrlsOf(item, depth = 0) {
  if (!item || typeof item !== 'object' || depth > 3) return []
  const urls = []
  for (const [k, v] of Object.entries(item)) {
    if (TEXT_KEY_RE.test(k) && typeof v === 'string') {
      for (const m of v.matchAll(EMBEDDED_URL_RE)) urls.push(m[0].replace(/[.,;]+$/, ''))
      continue
    }
    if (!MEDIA_KEY_RE.test(k)) continue
    if (typeof v === 'string' && URL_RE.test(v.trim())) urls.push(v.trim())
    else if (Array.isArray(v)) {
      for (const x of v) {
        if (typeof x === 'string' && URL_RE.test(x.trim())) urls.push(x.trim())
        else if (x && typeof x === 'object') urls.push(...mediaUrlsOf(x, depth + 1))
      }
    } else if (v && typeof v === 'object') urls.push(...mediaUrlsOf(v, depth + 1))
  }
  return urls
}

/** Featured/experience item mein asal file/link/media hai ya sirf title? */
export function itemHasMedia(item) {
  return mediaUrlsOf(item).length > 0
}

function normalizeUrlKey(u) {
  try {
    const url = new URL(/^www\./i.test(u) ? `https://${u}` : u)
    const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '')
    // Ek hi YouTube video ke do URL form (watch?v= / youtu.be/ / shorts/)
    // ek hi proof hain — video id par canonical karo.
    if (host === 'youtu.be') return `youtube:${url.pathname.split('/').filter(Boolean)[0] || ''}`
    if (host.endsWith('youtube.com')) {
      const vid = url.searchParams.get('v') ||
        (url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/) || [])[1]
      if (vid) return `youtube:${vid}`
    }
    // Repo root + usi repo ka README ek hi proof hai — do baar pin
    // karne se do alag case study nahi ban jate.
    const segs = url.pathname.split('/').filter(Boolean)
    if (['github.com', 'gitlab.com', 'bitbucket.org'].includes(host) && segs.length >= 2) {
      const rest = segs.slice(2).map((x) => x.toLowerCase())
      const isReadme = rest.length === 0 ||
        (rest.length === 1 && /^readme(\..+)?$/.test(rest[0])) ||
        (rest.some((x) => ['blob', 'tree', 'raw'].includes(x)) && /^readme(\..+)?$/.test(rest[rest.length - 1]))
      if (isReadme) return `${host}/${segs[0].toLowerCase()}/${segs[1].toLowerCase()}`
    }
    // Query-param variant ek hi proof hai: Tableau viz ka :language /
    // :display_count badal kar do baar pin karna do proof nahi. Sirf
    // identity param (v/id/p/post/article) bachega, baaki display/
    // tracking param dedupe key se bahar.
    for (const k of [...url.searchParams.keys()]) {
      if (!/^(v|id|p|post|article|video)$/i.test(k)) url.searchParams.delete(k)
    }
    const path = url.pathname.replace(/\/+$/, '') || '/'
    const q = url.searchParams.toString()
    return `${host}${path}${q ? `?${q}` : ''}`
  } catch {
    return String(u).trim().toLowerCase().replace(/\/+$/, '')
  }
}
// Profile/homepage URL featured proof nahi hai: LinkedIn/GitHub/Medium
// profile, blog ya site ka homepage (root path) — specific case study,
// repo, article ya video hi proof hai. GitHub repo (user/repo) proof hai,
// GitHub profile (sirf user) nahi.
export function isProofUrl(u) {
  try {
    const url = new URL(/^www\./i.test(u) ? `https://${u}` : u)
    const host = url.hostname.toLowerCase().replace(/^www\./, '')
    const segments = url.pathname.split('/').filter(Boolean)
    if (/(^|\.)linkedin\.com$/.test(host) && segments[0] === 'in') return false
    if (!segments.length) return false // homepage/root — specific proof nahi
    // Portfolio ke /about /home /contact page proof nahi — specific
    // case study/article/demo hi proof hai.
    if (segments.length <= 2 &&
        ['about', 'about-me', 'home', 'homepage', 'index', 'contact', 'profile', 'resume', 'cv']
          .includes(segments[segments.length - 1].toLowerCase())) return false
    if (['github.com', 'gitlab.com', 'bitbucket.org'].includes(host) && segments.length < 2) return false
    // GitHub profile-readme repo (github.com/user/user) profile hi hai,
    // project proof nahi.
    if (['github.com', 'gitlab.com', 'bitbucket.org'].includes(host) &&
        segments.length === 2 &&
        segments[0].toLowerCase() === segments[1].toLowerCase()) return false
    if (host.endsWith('medium.com') && segments.length < 2 && segments[0]?.startsWith('@')) return false
    if (['twitter.com', 'x.com', 'instagram.com', 'kaggle.com', 'behance.net', 'dribbble.com']
      .includes(host) && segments.length < 2) return false
    if (host.endsWith('youtube.com') && ['channel', 'user', 'c'].includes(segments[0]) && segments.length < 3) return false
    if (host.endsWith('youtube.com') && segments[0]?.startsWith('@') && segments.length < 2) return false
    return true
  } catch {
    return false
  }
}
const isProfileUrl = (u) => !isProofUrl(u)

export function featuredMediaSummary(profile = {}) {
  const items = Array.isArray(profile?.featured?.slides) ? profile.featured.slides : arr(profile?.featured)
  const count = Math.max(items.length, typeof profile?.featuredCount === 'number' ? profile.featuredCount : 0)
  const ownUrlKey = str(profile?.url) ? normalizeUrlKey(profile.url) : null
  // Ek hi link do baar pin = ek hi proof. Profile URL = proof hi nahi.
  const seen = new Set()
  let withMedia = 0
  let duplicateOrProfileLink = 0
  for (const item of items) {
    const all = mediaUrlsOf(item)
    const fresh = all.filter((u) => !isProfileUrl(u) && normalizeUrlKey(u) !== ownUrlKey)
    if (!fresh.length) {
      if (all.length) duplicateOrProfileLink++
      continue
    }
    if (fresh.some((u) => !seen.has(normalizeUrlKey(u)))) {
      withMedia++
      fresh.forEach((u) => seen.add(normalizeUrlKey(u)))
    } else duplicateOrProfileLink++
  }
  return {
    count,
    itemsKnown: items.length,
    withMedia,
    titleOnly: items.length - withMedia - duplicateOrProfileLink,
    duplicateOrProfileLink,
    // Count hai lekin items ka data nahi — media hai ya nahi, assess nahi hoga
    mediaAssessed: items.length > 0 || count === 0,
  }
}

// ── Quality, sirf presence/length nahi ─────────────────────────────────────
// Polished filler (har box tick, substance generic) ko ok/A nahi milna
// chahiye, aur concise asal proof ko sirf length par nahi girana chahiye.
// Ye helpers checklist, SEO aur scorecard teeno mein ek hi sach rakhte hain.
const FILLER_PHRASES = [
  'results-driven', 'results driven', 'proven track record', 'passionate', 'dedicated',
  'team player', 'continuous improvement', 'continuous learning', 'dynamic environment',
  'fast-paced', 'best practices', 'cross-functional collaboration', 'innovative solutions',
  'stakeholder value', 'stakeholder management', 'communication skills', 'problem-solving skills',
  'problem solving skills', 'detail-oriented', 'detail oriented', 'highly motivated',
  'self-starter', 'hardworking', 'hard working', 'excellence', 'synergy', 'leverage',
  'leveraging', 'utilize my skills', 'grow with the organization', 'growth opportunities',
  'think outside the box', 'go-getter', 'value addition', 'in a dynamic', 'commitment to',
]
export function fillerPhraseCount(text) {
  const t = ` ${str(text).toLowerCase()} `
  return FILLER_PHRASES.filter((p) => t.includes(p)).length
}
/**
 * Outcome/proof metric: % / x / currency ke saath bina-% asal proof bhi —
 * "saving planners 10 hours every week", "used by 45 planners across
 * 6 warehouses", "stock-count errors 120 → 20 a month". Sirf digit
 * (team of 5, 3 departments) proof nahi hai.
 */
export function outcomeMetricCount(text) {
  const t = str(text)
  const spans = []
  const patterns = [
    /\d+(\.\d+)?\s*%/g,
    /\d+(\.\d+)?x\b/gi,
    /[$₹]\s?\d[\d,]*/g,
    /\b\d[\d,]*\+?\s*(?:hours?|hrs?)\b[^.;]{0,30}?\b(?:every|per|a|each)\s+(?:week|month|day)\b/gi,
    /\b(?:saving|saved|save|cut|reduced|reducing|reduction of)\b[^.;]{0,40}?\b\d[\d,]*\+?\s*(?:hours?|hrs?)\b/gi,
    /\b\d[\d,]*\+?\s*(?:planners|users|customers|clients|warehouses|stores|skus|records|rows|orders|tickets|patients|students|members|transactions|releases|workflows|dashboards|reports|pipelines|models|projects)\b/gi,
    /\bfrom\s+\d[\d,]*\s+to\s+\d[\d,]*\b/gi,
    /\b\d[\d,]*\s*(?:→|->)\s*\d[\d,]*\b/g,
  ]
  for (const re of patterns) {
    for (const m of t.matchAll(re)) spans.push([m.index, m.index + m[0].length])
  }
  spans.sort((a, b) => a[0] - b[0])
  let count = 0; let coveredUntil = -1
  for (const [s, e] of spans) {
    if (s >= coveredUntil) { count++; coveredUntil = e }
  }
  return count
}
// Metric-template: "improved (reporting) efficiency by 30% through
// automation/streamlining" har role/About mein dohraaya hua % dawa asal
// proof nahi hai — specific tool/domain object (forecast, stockout,
// reconciliation, SQL, planner…) ho to wahi % asal proof hai.
const GENERIC_METRIC_NOUN = '(?:operational\\s+)?(?:efficiency|productivity|performance|effectiveness|outcomes?|results?|operations|excellence|processes|workflows?)'
const TEMPLATE_METRIC_RES = [
  new RegExp(`\\b(?:improved|improve|increased|increase|enhanced|boosted|reduced|optimized|optimised|streamlined|delivered|achieved|drove|generated|uplifted)\\b[^.;]{0,50}?\\b${GENERIC_METRIC_NOUN}\\b[^.;]{0,40}?\\d+\\s*%`, 'gi'),
  new RegExp(`\\b${GENERIC_METRIC_NOUN}\\s+by\\s+\\d+\\s*%\\s+(?:through|via|by)\\s+(?:automation|streamlining|process improvement|best practices|optimi[sz]ation)`, 'gi'),
  // Varied-template roop: "25% improvement in reporting outcomes",
  // "a 21% uplift in reporting effectiveness" — shabd badle, dawa wahi
  // generic hai, specific object (forecast/stockout/planner…) nahi.
  /\b\d+\s*%\s+(?:improvement|uplift|increase|growth|gain|enhancement)\s+(?:in|of|across)\s+(?:reporting\s+)?(?:efficiency|productivity|performance|effectiveness|outcomes?|results?|operations|excellence|processes|workflows?)\b/gi,
  /\b(?:improvement|uplift|increase|growth|gain)\s+of\s+\d+\s*%\s+(?:in|across)\s+(?:reporting\s+)?(?:efficiency|productivity|performance|effectiveness|outcomes?|results?|operations|excellence|processes|workflows?)\b/gi,
]
const SPECIFIC_PROOF_RE = /\b(sql|python|power bi|tableau|excel|forecast\w*|stockout\w*|reconciliation|inventory|planner\w*|warehouse\w*|sku\w*|order\w*|ticket\w*|customer\w*|revenue|cost|invoice\w*|dashboard\w*|pipeline\w*|model\w*|accuracy|error\w*|manual|hours?|users?|records?|rows?|stores?|reporting time|turnaround|churn|conversion|retention|sales|margin|profit|downtime|latency)\b/i
export function templateMetricCount(text) {
  const t = str(text)
  const spans = []
  for (const re of TEMPLATE_METRIC_RES) {
    for (const m of t.matchAll(re)) spans.push([m.index, m.index + m[0].length])
  }
  spans.sort((a, b) => a[0] - b[0])
  let count = 0; let coveredUntil = -1
  for (const [s, e] of spans) {
    if (s >= coveredUntil) { count++; coveredUntil = e }
  }
  return count
}
/** Text ka metric sirf template % hai, specific proof nahi. */
export function isTemplateMetricText(text) {
  let t = str(text)
  if (!templateMetricCount(t)) return false
  for (const re of TEMPLATE_METRIC_RES) t = t.replace(re, ' ')
  return !SPECIFIC_PROOF_RE.test(t)
}
const OUTCOME_VERB_RE = /\b(improved|improve|reduced|reduce|increased|increase|cut|saved|save|automated|automate|built|build|launched|delivered|achieved|grew|lowered|raised|optimized|optimised|streamlined|accelerated|boosted|drove|generated|shipped|designed|developed|created|led)\b/i
/** Experience description mein asal outcome proof hai ya sirf digit-vague/template-%? */
export function expHasOutcomeProof(text) {
  const t = str(text)
  if (outcomeMetricCount(t) > 0 && !isTemplateMetricText(t)) return true
  // Outcome verb + number/unit ("automated 12 reports", "built 3 pipelines")
  return OUTCOME_VERB_RE.test(t) &&
    /\d[\d,]*\+?\s*(reports|dashboards|pipelines|models|projects|users|customers|clients|records|rows|stores|skus|hours|days|weeks|teams|products|features|tickets|orders|transactions)\b/i.test(t) &&
    !isTemplateMetricText(t)
}
/** About mein wahi paragraph/lamba sentence dohraaya gaya hai (template paste). */
export function hasRepeatedParagraph(text) {
  const t = str(text)
  const paras = t.split(/\n\s*\n/).map((p) => norm(p)).filter((p) => p.length >= 150)
  if (new Set(paras).size < paras.length) return true
  const sentences = t.split(/(?<=[.!?])\s+/).map((s) => norm(s)).filter((s) => s.length >= 70)
  return new Set(sentences).size < sentences.length
}
/** Generic filler About: filler phrases zyada, specific proof kam. Ek
 *  "30% efficiency" claim generic About ko asal nahi banata. */
export function isGenericAboutText(text, toolNames = []) {
  const t = str(text)
  if (!t) return false
  const filler = fillerPhraseCount(t)
  const metrics = outcomeMetricCount(t)
  const lower = t.toLowerCase()
  const toolMentions = arr(toolNames).filter((x) => x &&
    new RegExp(`\\b${String(x).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(lower)).length
  // Dohraaya paragraph ya template-% dawa: %-template lagate hi generic
  // About asal nahi ban jata, chahe tool naam bhi ghusa diye hon.
  if (hasRepeatedParagraph(t)) return true
  if (templateMetricCount(t) > 0 && filler >= 2) return true
  if (filler >= 3 && metrics <= 1) return true
  if (filler >= 5 && metrics <= 2 && toolMentions <= 1) return true
  if (filler >= 2 && metrics === 0 && toolMentions === 0) return true
  return false
}
const CERT_VENDOR_RE = /\b(microsoft|google|amazon|aws|azure|gcp|meta|salesforce|tableau|oracle|sap|cisco|comptia|pmp|cfa|frm|scrum|istqb|databricks|snowflake|hubspot|adobe|ibm|power bi|sql|python|excel|analytics|data science|machine learning|cloud|security|networking|accounting|finance|marketing|hr|human resources)\b/i
const CERT_GENERIC_RE = /\b(certified professional|professional certificate|certificate of (completion|achievement|excellence)|certified expert|management professional|business professional|certified specialist)\b/i
/** Cert specific hai (issuer/code/vendor/domain) ya naam-matra generic? */
export function certIsSpecific(c) {
  const name = str(typeof c === 'string' ? c : c?.name || c?.title)
  if (!name) return false
  const issuer = str(c?.issuer || c?.issuingOrganization || c?.organization || c?.authority)
  if (issuer && !/^(n\/?a|unknown|none|-)$/i.test(issuer)) return true
  if (/[A-Z]{1,4}[- ]?\d{2,4}/.test(name)) return true // PL-300 jaisa code
  if (CERT_GENERIC_RE.test(name)) return false
  return CERT_VENDOR_RE.test(name)
}
const PROJECT_GENERIC_RE = /\b(valuable insights|business decision|decision making|various tools|comprehensive project|analyze data|analyse data|data analysis project|provide insights|help(?:ed)? (?:the )?business|real[- ]world (?:data|problems?)|end[- ]to[- ]end project)\b/i
/** Project mein asal detail hai (tool/metric/link/tech) ya generic varnan? */
export function projectIsDetailed(pr, toolNames = []) {
  if (!pr || typeof pr !== 'object') return false
  if (itemHasMedia(pr)) return true
  const tech = arr(pr.technologies || pr.skills).map((x) => str(typeof x === 'string' ? x : x?.name)).filter(Boolean)
  if (tech.length) return true
  const desc = str(pr.description || pr.summary)
  if (desc.length <= 40) return false
  if (outcomeMetricCount(desc) > 0) return true
  const lower = desc.toLowerCase()
  const tools = [...arr(toolNames), 'sql', 'python', 'power bi', 'tableau', 'excel', 'java',
    'javascript', 'react', 'node', 'aws', 'azure', 'spark', 'pandas', 'tensorflow', 'api']
  if (tools.some((x) => x && new RegExp(`\\b${String(x).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(lower))) return true
  // Generic varnan bina tool/metric ke detail nahi hai
  if (PROJECT_GENERIC_RE.test(desc)) return false
  return desc.length > 120
}
const REC_GENERIC_RE = /^(great|excellent|amazing|wonderful|fantastic|highly recommended|great person|great team player|pleasure to work|hard worker|dedicated|professional and|team player|asset to|recommend (?:him|her|them) highly)[^.]{0,60}\.?$/i
/** Recommendation substantive hai ya "great person to work with" filler?
 *  Lambi generic recommendation (dedicated/team player/communication
 *  skills/commitment to excellence) bhi filler hai — length asal nahi. */
export function recIsSubstantive(r) {
  const text = str(r?.text || r?.recommendation || r?.description)
  if (!text) return false
  if (REC_GENERIC_RE.test(text.trim())) return false
  const specific = outcomeMetricCount(text) > 0 ||
    /\b(sql|python|power bi|tableau|excel|dashboard|forecast|model|project|pipeline|report|analysis|built|automated|delivered|led|managed|planners|warehouse|reconciliation|stockout)\b/i.test(text)
  if (fillerPhraseCount(text) >= 2 && !specific) return false
  if (/\b(great pleasure|pleasure working|true team player|positive attitude|hardworking professional|excellent communication|highly recommended professional|asset to (?:any|the) (?:team|organization))\b/i.test(text) && !specific) return false
  if (text.length >= 120) return true
  return specific
}

/**
 * Skill alias canonical key: MS Excel = Excel, PowerBI = Power BI,
 * Microsoft Azure = Azure, JS = JavaScript. SQL family savdhaan se:
 * resume mein MySQL/PostgreSQL proven hai to claimed "SQL" proven hai
 * (family ka saboot hai), lekin resume mein sirf generic "SQL" hai to
 * claimed "MySQL" apne aap proven nahi banta.
 */
const SKILL_ALIAS_KEY = {
  powerbi: 'power bi', 'power-bi': 'power bi',
  js: 'javascript', ts: 'typescript', nodejs: 'node js', 'node.js': 'node js',
  reactjs: 'react', vuejs: 'vue', angularjs: 'angular',
  postgres: 'postgresql', pgsql: 'postgresql',
  'ms sql server': 'sql server', mssql: 'sql server',
  gcp: 'google cloud', 'google cloud platform': 'google cloud',
  aws: 'amazon web services', 'amazon aws': 'amazon web services',
  ml: 'machine learning', dl: 'deep learning', nlp: 'natural language processing',
  'a b testing': 'ab testing', 'a/b testing': 'ab testing',
  'react js': 'react', 'claims processing': 'claims', 'claims analysis': 'claims',
  'epic systems': 'epic', 'epic clarity': 'epic', 'rest apis': 'rest api',
  'advanced excel': 'excel', 'microsoft office': 'office', 'ms office': 'office',
}
export function skillKey(name) {
  let n = norm(name)
  // Vendor prefix asal skill nahi badalta: MS Excel / Microsoft Power BI
  n = n.replace(/^(ms|microsoft)\s+/, '')
  // Version suffix asal skill nahi badalta: Python3 = Python, Java17 = Java
  n = n.replace(/^(python|java|php|ruby|node|swift|kotlin|scala|perl)\d+$/, '$1')
  return SKILL_ALIAS_KEY[n] || SKILL_ALIAS_KEY[n.replace(/\s+/g, '')] || n
}
/**
 * Parenthetical resume skills parse karo: "SQL (MySQL, PostgreSQL)" teen
 * proven skills hain, ek ajnabi string nahi. "Microsoft Excel (VLOOKUP,
 * Pivot Tables)" bhi. Resume side par "(learning)" marker wali entry
 * proof nahi hai — seekhna daava nahi banta.
 */
export function expandSkillNames(list, { dropLearning = false } = {}) {
  const out = []
  for (const item of arr(list)) {
    const name = str(typeof item === 'string' ? item : item?.name || item?.title)
    if (!name) continue
    if (dropLearning && /\b(learning|to learn|wishlist|beginner|novice|familiar only)\b/i.test(name)) continue
    const paren = [...name.matchAll(/\(([^)]+)\)/g)].flatMap((m) =>
      m[1].split(/[,;/]/).map((x) => x.trim()).filter(Boolean))
    const base = name.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()
    if (base) out.push(base)
    for (const p of paren) {
      if (dropLearning && /\b(learning|beginner|novice|basic|familiar)\b/i.test(p)) continue
      // "Python (Programming Language)" mein parenthetical descriptor hai,
      // doosri claimed skill nahi — use claimed bank mein mat gino.
      if (/^(programming language|framework|library|tool|technology|platform|software|database|language|basic|advanced|intermediate)$/i.test(p)) continue
      out.push(p)
    }
  }
  return out
}
/**
 * Learning/negated mention proof NAHI hai: "Tools I want to learn next:
 * Snowflake, dbt…" aur "No Snowflake experience yet; evaluated dbt but
 * never used it" mein skill ke naam hain, saboot nahi. Clause hata kar
 * bacha text hi proof gina jayega. "Machine learning models in Python"
 * wala clause nahi katega.
 */
const NON_PROOF_CLAUSE_RE = new RegExp([
  '\\b(?:want|wants|wanted|planning|plan|aiming|hoping|looking|interested|keen|eager|wish)\\b[^.;]{0,40}?\\b(?:learn|learning|study|explore|pick up)\\b',
  '\\b(?:to learn|learn next|learning next|next to learn|yet to learn|not yet learned|wishlist|wish list|future tools?|tools? to learn|skills? to learn)\\b',
  '\\bcurrently learning\\b|\\blearning the ropes\\b|\\bi(?:\'m| am) learning\\b|\\bstarted learning\\b',
  '\\b(?<!machine )(?<!deep )learning\\b[^.;]{0,30}?\\b(?:next|soon|currently)\\b',
  '\\b(?:no|never|not|haven\'t|havent|hasn\'t|didn\'t|don\'t|doesn\'t|without)\\s+(?:\\w+\\s+){0,3}?(?:experience|used|exposure)\\b',
  '\\bno experience (?:with|in|of)\\b|\\bwithout (?:any )?experience\\b',
  '\\bevaluated\\b[^.;]{0,60}?\\b(?:never|not|no)\\b',
  '\\b(?:beginner|novice|familiar only|basic knowledge|theoretical knowledge)\\b',
].join('|'), 'i')
export function scrubLearningProofText(text) {
  return str(text).split(/(?<=[.!?;])\s+|\n+/)
    .filter((clause) => clause && !NON_PROOF_CLAUSE_RE.test(clause))
    .join(' ')
}
// Claimed skill ke proof variants (resume text/skills mein inmein se
// koi mile to proven). SQL ke variants family members hain — sirf
// claimed SQL par, ulta nahi.
const SKILL_PROOF_VARIANTS = {
  sql: ['sql', 'mysql', 'postgresql', 'postgres', 'sql server', 'sqlite', 'oracle sql', 'pl sql', 't sql'],
  excel: ['excel', 'ms excel', 'microsoft excel'],
  'power bi': ['power bi', 'powerbi'],
  javascript: ['javascript', 'js'],
  typescript: ['typescript', 'ts'],
  'node js': ['node js', 'nodejs', 'node'],
  react: ['react', 'reactjs'],
  'amazon web services': ['amazon web services', 'aws'],
  'google cloud': ['google cloud', 'gcp', 'google cloud platform'],
  'machine learning': ['machine learning', 'ml'],
  postgresql: ['postgresql', 'postgres'],
  'sql server': ['sql server', 'ms sql server', 'mssql'],
  claims: ['claims', 'claims processing', 'claims analysis', 'medical claims'],
  epic: ['epic', 'epic clarity', 'epic systems'],
  react: ['react', 'reactjs', 'react js'],
  excel: ['excel', 'ms excel', 'microsoft excel', 'advanced excel'],
}
/**
 * Resume proof text: skills-list sparse ho sakti hai, asal proof
 * experience bullets aur projects mein hota hai. Wahan skill ka naam
 * hai to wo bina-proof nahi hai — galat cap nahi lagega.
 */
export function resumeProofText(resume = {}) {
  const parts = []
  const collect = (v) => {
    if (typeof v === 'string') parts.push(v)
    else if (Array.isArray(v)) v.forEach(collect)
    else if (v && typeof v === 'object') {
      for (const k of ['bullets', 'description', 'summary', 'title', 'name', 'text',
        'technologies', 'skills', 'tools', 'highlights', 'achievements']) {
        if (v[k] != null) collect(v[k])
      }
    }
  }
  collect(arr(resume.experience).length ? resume.experience : resume.experiences)
  collect(resume.projects)
  collect(resume.featuredProjects)
  collect(resume.certifications)
  collect(resume.skills)
  if (typeof resume.summary === 'string') parts.push(resume.summary)
  return parts.join('\n')
}
// Hard tool/platform skill: bina-proof daava yahi jhooth banta hai.
// Domain/keyword sajawat (Forecasting, Inventory, Reporting) chamak
// hai, use tool-jhooth ke barabar mat gino — imaandaar concise bank
// (domain keywords zyada, tool daave kam) isiliye safe rehta hai.
const HARD_SKILL_KEYS = new Set([
  'sql', 'mysql', 'postgresql', 'sql server', 'sqlite', 'oracle', 'mongodb', 'redis',
  'python', 'java', 'javascript', 'typescript', 'go', 'golang', 'rust', 'php', 'ruby',
  'swift', 'kotlin', 'scala', 'matlab', 'excel', 'power bi', 'tableau', 'looker', 'qlik',
  'sap', 'salesforce', 'hubspot', 'snowflake', 'databricks', 'bigquery', 'redshift',
  'spark', 'kafka', 'airflow', 'dbt', 'fivetran', 'kubernetes', 'docker', 'terraform',
  'jenkins', 'git', 'github', 'gitlab', 'amazon web services', 'azure', 'google cloud',
  'firebase', 'supabase', 'react', 'angular', 'vue', 'node js', 'express', 'django',
  'flask', 'spring', 'laravel', 'rails', 'tensorflow', 'pytorch', 'scikit learn', 'pandas',
  'numpy', 'keras', 'hadoop', 'hive', 'elasticsearch', 'solr', 'rabbitmq', 'graphql',
  'linux', 'bash', 'powershell', 'vba', 'alteryx', 'informatica', 'talend', 'ssis', 'ssrs',
  'power query', 'dax', 'sharepoint', 'servicenow', 'workday', 'netsuite', 'tally',
  'quickbooks', 'figma', 'photoshop', 'illustrator', 'jira', 'confluence', 'wordpress',
  'shopify', 'magento', 'machine learning', 'deep learning', 'natural language processing',
  'computer vision', 'data engineering', 'ab testing', 'seo', 'google analytics',
  // Niche supply-chain planning/procurement platform bhi hard tool hain —
  // bina-proof daava wahi jhooth hai jo Snowflake ka hai.
  'kinaxis', 'o9 solutions', 'o9', 'blue yonder', 'anaplan', 'oracle scm', 'sap ibp',
  'manhattan associates', 'e2open', 'coupa', 'ariba', 'jaggaer', 'ivalua', 'gep smart',
  'logility', 'toolsgroup', 'relex', 'rapidresponse', 'ibp', 'scm',
])
// Domain/abstract/soft shabd skill-phrase ko tool nahi banate:
// "Demand Planning", "Data Modeling", "KPI Design", "Statistics
// Analysis" chamak hai. Iske bahar ka proper-name token (Kinaxis,
// Coupa, Manhattan, Yonder, ToolsGroup) platform/tool ka naam hai —
// list mein ho ya na ho, structural roop se hard hai.
const DOMAIN_SKILL_TOKENS = new Set(('methodologies methodology medicaid medicare stories criteria advisory microservices payer provider claims eligibility utilization frontend backend ui ux mobile web full stack requirements process stakeholder agile frontend supply chain demand inventory forecasting forecast reporting analytics data business operations logistics procurement warehouse planning optimization optimisation visualization visualisation statistics analysis modeling modelling design management strategy marketing sales finance financial healthcare health clinical product project program quality risk compliance research development engineering technology digital cloud security testing automation integration migration transformation delivery support customer success growth revenue pricing merchandising retail ecommerce manufacturing transportation distribution sourcing purchasing vendor inventory stock order orders fulfilment fulfillment shipping returns quality assurance control audit tax accounting payroll benefits compensation recruitment training education human resources people talent acquisition retention conversion funnel campaign content brand social media search engine optimization performance metrics metric dashboard dashboards report reports insight insights model models system systems platform platforms tool tools framework frameworks pipeline pipelines workflow workflows solution solutions service services process processes method methods approach approaches standard standards practice practices excellence quality efficiency productivity accuracy reliability scalability transparency innovation leadership communication teamwork collaboration problem solving time adaptability creativity dedication punctuality honesty interpersonal organizational organisational negotiation presentation mentoring coaching teaching writing speaking listening empathy patience discipline focus integrity passion curiosity ownership accountability clarity storytelling resilience agility velocity momentum precision simplicity flexibility stability sustainability diversity inclusion kpi kpis roi okrs okr design thinking agile scrum kanban lean six sigma english hindi spanish french german marathi gujarati tamil telugu kannada malayalam bengali punjabi urdu arabic mandarin japanese korean portuguese italian dutch russian').split(/\s+/))
const ABSTRACT_SKILL_SUFFIX = /(ing|tion|sion|ness|ity|ment|ance|ence|ship|ism|ics|ology|graphy)$/
const HARD_ACRONYM_KEYS = new Set(['sql', 'sap', 'aws', 'gcp', 'crm', 'erp', 'etl', 'elt',
  'api', 'sdk', 'html', 'css', 'php', 'vba', 'ssis', 'ssrs', 'dbt', 'o9'])
function isHardSkill(name) {
  const key = skillKey(name)
  if (HARD_SKILL_KEYS.has(key)) return true
  // Naam mein hi "skill" hai to wo descriptor/placeholder hai, platform nahi
  if (/skill/.test(key.replace(/\s+/g, ''))) return false
  const raw = str(name)
  const tokens = key.split(' ').filter(Boolean)
  if (!tokens.length) return false
  // Domain/abstract ant wala phrase keyword sajawat hai, tool nahi:
  // "Claims Processing", "Inventory Management", "Business Analysis",
  // "Healthcare Analytics" chamak hai — pehla shabd proper-name hone se
  // ye platform-jhooth nahi banta. (Exact hard phrase upar pakda gaya:
  // Machine Learning, Data Engineering, Natural Language Processing.)
  const lastTok = tokens[tokens.length - 1]
  if (tokens.length >= 2 &&
      (DOMAIN_SKILL_TOKENS.has(lastTok) || ABSTRACT_SKILL_SUFFIX.test(lastTok))) return false
  // Acronym akela tool nahi hai: CPT/ICD/HEDIS/HIPAA/UAT/BRD domain code
  // hain. Sirf jaane-pehchane tool acronym hard hain (SAP/AWS/SQL...).
  if (/^[A-Z][A-Z0-9+#.]{1,}$/.test(raw)) return HARD_ACRONYM_KEYS.has(key)
  if (/[#+]|\.js$/i.test(raw)) return true
  // Saare token domain/abstract/soft hain to keyword sajawat hai, tool nahi
  if (tokens.every((w) => DOMAIN_SKILL_TOKENS.has(w) || ABSTRACT_SKILL_SUFFIX.test(w))) return false
  // Koi token hard-tool/acronym/digit-wala proper naam hai to platform hai
  if (tokens.some((w) => HARD_SKILL_KEYS.has(w))) return true
  if (tokens.some((w) => /\d/.test(w))) return true // o9, E2open jaisa platform naam
  const rawTokens = raw.split(/[\s\-/]+/).filter(Boolean)
  if (rawTokens.some((w) => /^[A-Z][A-Z0-9]{1,}$/.test(w) &&
      !DOMAIN_SKILL_TOKENS.has(w.toLowerCase()))) return true // GEP SMART, SAP IBP
  // Proper-name token jo domain/abstract nahi hai = tool/platform naam
  return rawTokens.some((w, i) => {
    const lw = w.toLowerCase().replace(/[^a-z]/g, '')
    return lw && !DOMAIN_SKILL_TOKENS.has(lw) && !ABSTRACT_SKILL_SUFFIX.test(lw) &&
      (/^[A-Z]/.test(w) || /[a-z][A-Z]/.test(w))
  })
}

/**
 * Structural invented-title detection — noun-list badhana band.
 * Headline/About ka title-case noun phrase jo held/target/JD title
 * nahi hai aur skill/tool/employer/benign descriptor bhi nahi hai,
 * wo suspect title hai (Supply Chain Alchemist, Data Whisperer,
 * Inventory Sage — aakhri shabd list mein ho ya na ho). Benign
 * descriptor = domain/abstract/activity shabd (Demand Planning,
 * Data Visualization, Supply Chain Excellence, Forecasting) ya
 * metric/sentence shape. Future/Aspiring/Soon-to-be prefix har title
 * par imaandaar hai — aspiration jhooth nahi hai.
 */
export const BENIGN_TITLE_PREFIX_RE = /^(future|aspiring|upcoming|prospective|soon[\s-]to[\s-]be|soon to be)\b/i
/**
 * Personal tagline headline segment job title ka daava nahi hai:
 * "Cricket Lover", "Chai Enthusiast", "Marathon Runner", "Book
 * Reader" — aakhri shabd hobby/personal pehchan hai, naukri nahi.
 * Isi liye invented_title cap nahi lagega aur guard use katega nahi.
 * Asal invented title (Cricket Analyst, Chief Happiness Officer,
 * Supply Chain Alchemist) isse bahar hai — unka ant role/title
 * shabd hai, hobby suffix nahi.
 */
export const PERSONAL_TAGLINE_SUFFIX = new Set(['lover', 'enthusiast', 'fan',
  'hobbyist', 'aficionado', 'devotee', 'runner', 'reader', 'player',
  'traveller', 'traveler', 'foodie', 'cinephile', 'bibliophile',
  'audiophile', 'bookworm', 'gamer', 'cyclist', 'swimmer', 'hiker',
  'trekker', 'gardener', 'dancer', 'singer', 'painter'])
export function isPersonalTaglinePhrase(phrase) {
  const tokens = norm(phrase).split(' ').filter(Boolean)
  return tokens.length >= 1 && tokens.length <= 4 &&
    PERSONAL_TAGLINE_SUFFIX.has(singularTitleToken(tokens[tokens.length - 1]))
}
/**
 * "Ex-Accountant" / "Former Teacher" past identity hai, current
 * invented title ka daava nahi — headline segment benign hai.
 */
export function isExTitlePhrase(phrase) {
  const tokens = norm(phrase).split(' ').filter(Boolean)
  return tokens.length >= 2 && ['ex', 'former', 'formerly'].includes(tokens[0])
}
const BENIGN_DESCRIPTOR_TOKENS = new Set(('professional excellence optimization optimisation improvement growth success results result outcome outcomes impact quality service services solution solutions system systems platform platforms tool tools framework frameworks model models engine engines pipeline pipelines workflow workflows report reports reporting analysis analytics insight insights metric metrics dashboard dashboards case study studies portfolio project projects program programs initiative initiatives campaign campaigns launch launches feature features architecture design development management strategy operations planning forecasting inventory demand supply chain logistics procurement warehouse distribution sourcing purchasing vendor retail ecommerce manufacturing transportation fulfilment fulfillment shipping returns data business digital cloud security technology engineering product marketing sales finance financial healthcare health clinical customer client stakeholder leadership communication collaboration innovation transformation delivery support success revenue pricing merchandising research quality assurance risk compliance audit accounting training education human resources people talent acquisition retention conversion funnel content brand media search performance automation integration migration testing learner player enthusiast hobbyist practitioner professional specialist expert open work hiring available seeking looking based located remote hybrid onsite india global international regional national enterprise commercial industrial certified licensed registered experienced skilled seasoned qualified dedicated passionate curious results driven detail oriented customer focused team first award winning recognized recognised published featured selected invited speaking writing teaching mentoring coaching consulting advising analyzing analysing measuring tracking improving reducing increasing automating integrating scaling transforming modernizing architecting shipping launching owning helping building creating designing developing delivering driving leading managing supporting partnering specializing specialising focused known proven verified trusted reliable scalable secure robust flexible agile lean smart intelligent innovative creative modern advanced basic standard custom clean clear strong fast real true full part time new next last recent current former previous').split(/\s+/))
for (const w of ('work group technologies technology systems labs consulting industries enterprises partners ventures holdings software networks infotech corporation company limited private university institute college school hospital clinic delhi mumbai bangalore bengaluru hyderabad chennai pune kolkata ahmedabad jaipur lucknow surat indore nagpur bhopal patna vadodara ludhiana agra nashik ranchi meerut rajkot amritsar prayagraj howrah coimbatore jabalpur gwalior vijayawada jodhpur madurai raipur kota guwahati chandigarh mysuru mysore kochi visakhapatnam dehradun goa usa america uk london toronto sydney singapore dubai austin texas dallas houston chicago boston seattle denver atlanta phoenix miami california washington oregon nevada arizona utah colorado georgia florida virginia maryland pennsylvania ohio michigan illinois york francisco angeles lake city fort worth silicon valley corp inc llc ltd gmbh plc').split(/\s+/)) BENIGN_DESCRIPTOR_TOKENS.add(w)
export function singularTitleToken(w) {
  const t = String(w || '').toLowerCase()
  if (t.length <= 3) return t
  if (/ies$/.test(t)) return `${t.slice(0, -3)}y`
  if (/(ses|xes|zes|ches|shes)$/.test(t)) return t.slice(0, -2)
  if (/s$/.test(t) && !/(ss|us|is)$/.test(t)) return t.slice(0, -1)
  return t
}
/**
 * Phrase benign descriptor hai ya suspect title?
 * tokens: norm tokens; knownPhrases: skill/tool/employer/allowed
 * phrase keys (norm). Return true = benign (suspect nahi).
 */
export function isBenignDescriptorPhrase(phrase, knownPhrases = new Set()) {
  const raw = str(phrase).replace(/[()]/g, ' ').trim()
  if (!raw) return true
  // Personal tagline (Cricket Lover) aur Ex-<title> (Ex-Accountant)
  // title daava nahi hai — suspect/benign har jagah ek hi sach.
  if (isPersonalTaglinePhrase(raw) || isExTitlePhrase(raw)) return true
  if (/\d|%|\$|₹/.test(raw)) return true // metric/proof segment title nahi
  const key = norm(raw)
  if (knownPhrases.has(key)) return true
  const tokens = key.split(' ').filter(Boolean)
  if (!tokens.length) return true
  // Sentence shape (verb/pronoun) title phrase nahi hai
  if (tokens.some((w) => ['i', 'we', 'you', 'my', 'our', 'the', 'a', 'an', 'and', 'with', 'for', 'in', 'at', 'to', 'of', 'on', 'by', 'helping', 'building', 'improved', 'reduced', 'increased', 'built', 'delivered', 'saving', 'used', 'using', 'work', 'working', 'based', 'open', 'seeking', 'looking', 'targeting', 'aiming'].includes(w)) &&
      tokens.length > 3) return true
  const rawWords = raw.split(/\s+/).filter(Boolean)
  // Acronym-ant phrase tool/brand/metric hai (Career GPS, Supply Chain KPI)
  if (/^[A-Z0-9+#.]{2,}$/.test(rawWords[rawWords.length - 1] || '')) return true
  const last = singularTitleToken(tokens[tokens.length - 1])
  // Aakhri shabd domain/abstract/activity/benign hai to descriptor hai
  if (BENIGN_DESCRIPTOR_TOKENS.has(last) || DOMAIN_SKILL_TOKENS.has(last) ||
      ABSTRACT_SKILL_SUFFIX.test(last)) return true
  // Saare shabd domain/benign hain to bhi descriptor hai
  if (tokens.every((w) => BENIGN_DESCRIPTOR_TOKENS.has(singularTitleToken(w)) ||
      DOMAIN_SKILL_TOKENS.has(singularTitleToken(w)) ||
      ABSTRACT_SKILL_SUFFIX.test(w))) return true
  return false
}
/**
 * Title-case noun phrase shape hai? Har shabd Capitalized/acronym/
 * connector, 1-7 shabd, metric nahi. Sentence-case lamba title
 * alag se judge hota hai (role-noun ant + domain shabd).
 */
export function isKnownToolPhrase(phrase) {
  return HARD_SKILL_KEYS.has(skillKey(phrase))
}
const TITLE_DOMAIN_CONTEXT = new Set(('supply chain data inventory demand analytics warehouse procurement forecasting logistics operations customer people brand growth revenue product marketing sales finance financial healthcare business digital cloud security technology engineering design research quality risk compliance human resources talent insights reporting planning merchandising retail ecommerce manufacturing transportation sourcing vendor').split(/\s+/))
const PERSON_NOUN_SUFFIX = /(ist|er|or|ian|man|woman|eur)$/
/**
 * Structural suspect title: title-case noun phrase jo allowed/held/
 * JD nahi, skill/tool/employer/benign descriptor bhi nahi, aur ya to
 * domain context hai (Supply Chain Alchemist, Inventory Sage) ya
 * aakhri shabd person-noun morphology ka hai (Data Whisperer,
 * Dream Weaver). Bina domain/morphology wala phrase tagline/company/
 * geography ho sakta hai (Fort Worth, Goldman Sachs, Mumbai Monsoon
 * Diaries) — use title jhooth nahi gin-te.
 */
export function isStructuralTitleSuspect(phrase, knownPhrases = new Set()) {
  const raw = str(phrase).replace(/[()]/g, ' ').trim()
  if (!raw || raw.includes(',')) return false
  const tokens = norm(raw).split(' ').filter(Boolean)
  if (!tokens.length || tokens.length > 7) return false
  if (!isTitleCasePhrase(raw)) return false
  if (isKnownToolPhrase(raw) || isBenignDescriptorPhrase(raw, knownPhrases)) return false
  const last = singularTitleToken(tokens[tokens.length - 1])
  const personMorphology = PERSON_NOUN_SUFFIX.test(last)
  if (tokens.length === 1) return personMorphology
  return personMorphology || tokens.some((w) => TITLE_DOMAIN_CONTEXT.has(w))
}
export function isTitleCasePhrase(phrase) {
  const raw = str(phrase).replace(/[()]/g, ' ').trim()
  if (!raw || /\d|%/.test(raw)) return false
  const words = raw.split(/\s+/).filter(Boolean)
  if (!words.length || words.length > 7) return false
  return words.every((w) =>
    /^[A-Z]/.test(w) || /^(of|the|and|for|&)$/i.test(w) || /^[A-Z0-9+#.]+$/.test(w))
}

/**
 * Claimed-skills inflation ek hi sach har jagah (checklist, quality gaps,
 * truthIssues, score cap). Shart bina-proof HARD tool count par hai,
 * ratio par nahi — ratio cliff se ek proven skill jodne par cap hat
 * jata tha (9/1, 10/3, 17/6, 19/7 sab bach jate the). 6+ bina-proof
 * hard tool/platform daave inflated hain, chahe bank kitna bhi bada
 * ho ya proven hissa kitna bhi ho. Proof resume skills-list se bhi
 * (parenthetical parse ke saath) aur bullets/projects text se bhi
 * gina jata hai, alias ke saath (MS Excel = Excel, MySQL => SQL
 * family proven, Python3 = Python) — lekin learning/negated mention
 * ("want to learn Snowflake", "no Snowflake experience") proof nahi.
 * Imaandaar concise bank (domain keywords, tool daave proven ya kam)
 * safe hai.
 */
export function skillsInflationInfo(claimedSkills = [], resumeSkills = [], proofText = '') {
  const claimedRaw = expandSkillNames(claimedSkills)
  const claimed = [...new Map(claimedRaw.map((x) => [skillKey(x), x])).values()]
  const resumeKeys = new Set(expandSkillNames(resumeSkills, { dropLearning: true })
    .map((x) => skillKey(x)).filter(Boolean))
  const scrubbedProof = scrubLearningProofText(proofText)
  const proofNorm = ` ${norm(scrubbedProof)} `
  const proofCompact = proofNorm.replace(/\s+/g, '')
  const isProven = (name) => {
    const key = skillKey(name)
    if (resumeKeys.has(key)) return true
    const variants = SKILL_PROOF_VARIANTS[key] || [key]
    if (variants.some((v) => resumeKeys.has(skillKey(v)))) return true
    if (!scrubbedProof) return false
    return variants.some((v) => {
      const vn = norm(v)
      if (vn.length < 2) return false
      // Phrase boundary par match; PowerBI jaisa compact roop bhi
      return proofNorm.includes(` ${vn} `) ||
        (vn.includes(' ') && proofCompact.includes(vn.replace(/\s+/g, '')))
    })
  }
  const proven = claimed.filter(isProven)
  const unproven = claimed.filter((x) => !isProven(x))
  const overlap = proven.length
  const ratio = claimed.length ? overlap / claimed.length : 0
  const unprovenHard = unproven.filter(isHardSkill)
  const hasProofSource = resumeKeys.size > 0 || Boolean(scrubbedProof)
  // Bina-proof hard tool count hi shart hai — ratio/claimed-count ki
  // cliff nahi. Domain-keyword sajawat akeli inflated nahi hai, lekin
  // bank bohat bada aur proven hissa bohat kam ho to wo bhi inflated
  // hai (varied-filler shape).
  // Precision: LinkedIn bank 30-50 skills ka hota hai, resume skills-list
  // aksar chhoti summary hoti hai — adjacent roz-marra tool (Excel, DAX,
  // Git, Pandas, Jira, Confluence, Visio) bina-proof gin kar imaandaar
  // chamak ko jhooth mat bolo. Stuffed bank ki pehchan bina-proof
  // PRESTIGE platform daave hain (Kafka/Kubernetes/Terraform/ML/cloud/
  // warehouse) jo proven hisse ke barabar ya zyada hon aur proven ratio
  // kam ho; ya varied-filler shape (bada bank, proven lagbhag zero).
  const PRESTIGE_KEYS = new Set(['snowflake', 'databricks', 'bigquery', 'redshift',
    'spark', 'kafka', 'airflow', 'dbt', 'fivetran', 'kubernetes', 'docker',
    'terraform', 'amazon web services', 'azure', 'google cloud', 'mongodb',
    'redis', 'elasticsearch', 'hadoop', 'hive', 'tensorflow', 'pytorch',
    'machine learning', 'deep learning', 'natural language processing',
    'computer vision', 'salesforce', 'sap', 'servicenow', 'workday',
    'netsuite', 'looker', 'tableau', 'power bi', 'alteryx', 'informatica',
    'kinaxis', 'anaplan', 'blue yonder', 'graphql', 'jenkins', 'scala',
    'rust', 'golang', 'generative ai', 'large language models', 'mlops',
    'blockchain', 'data engineering'])
  const prestigeUnproven = unproven.filter((x) => PRESTIGE_KEYS.has(skillKey(x)))
  const inflated = hasProofSource &&
    ((prestigeUnproven.length >= 6 && prestigeUnproven.length >= overlap && ratio <= 0.4) ||
     (unprovenHard.length >= 12 && ratio <= 0.15 && overlap <= 4) ||
     (claimed.length >= 10 && unproven.length >= 16 && ratio <= 0.15 && overlap <= 3))
  return { claimedCount: claimed.length, overlap, ratio, inflated, proven, unproven,
    unprovenHard, prestigeUnproven, unprovenCount: unproven.length }
}

/**
 * Generic-filler quality gaps: section maujood hai lekin substance generic
 * hai. Scorecard in par A cap lagata hai — polished filler 96 A nahi.
 * Sirf filler-pattern par gap banta hai; thin/missing section yahan nahi
 * (wo core gaps/checklist mein pehle se hai), taaki asal strong profile
 * sirf chhota hone par na gire.
 */
export function genericQualityGaps(profile = {}, resumeContext = {}) {
  const p = profile || {}
  const resume = resumeOf(resumeContext)
  const toolNames = nameList(resume.skills)
  const gaps = []
  const about = str(p.about || p.summary)
  if (about && isGenericAboutText(about, toolNames)) gaps.push('the About section reads as generic filler')
  if (about && hasRepeatedParagraph(about)) gaps.push('the same paragraph is repeated in the About section')
  const experiences = arr(p.experiences).length ? arr(p.experiences) : arr(p.experience)
  const expDescs = experiences.map((e) => str(e?.description || e?.summary)).filter((d) => d.length > 40)
  // Metric-template polished filler: har role mein ek jaisa
  // "improved efficiency by X% through automation" aur About mein bhi
  // wahi — %-template quality gap hai, asal proof nahi.
  const templateTotal = templateMetricCount(about) +
    expDescs.reduce((a, d) => a + templateMetricCount(d), 0)
  const templateRoles = expDescs.filter((d) => isTemplateMetricText(d)).length
  if (templateTotal >= 3 || templateRoles >= 2) {
    gaps.push('the same percentage claim is repeated without specific proof')
  }
  if (expDescs.length && !expDescs.some(expHasOutcomeProof) &&
      expDescs.some((d) => /\d/.test(d))) gaps.push('experience entries have numbers but no outcome proof')
  else if (expDescs.length >= 2 && expDescs.filter(expHasOutcomeProof).length === 0 &&
      fillerPhraseCount(expDescs.join(' ')) >= 2) gaps.push('experience descriptions read as generic')
  // Claimed skills inflation (20 se kam par bhi: 15 claimed, overlap 2)
  if (skillsInflationInfo(nameList(p.skills), nameList(resume.skills), resumeProofText(resume)).inflated) {
    gaps.push('many claimed skills have little proven overlap with the resume')
  }
  const featured = featuredMediaSummary(p)
  if (featured.count > 0 && featured.mediaAssessed && featured.withMedia === 0 &&
      featured.duplicateOrProfileLink > 0) gaps.push('the featured link points to a profile or homepage, not proof of work')
  const certifications = arr(p.certifications).length ? arr(p.certifications) : arr(p.licensesAndCertifications)
  if (certifications.length && !certifications.some(certIsSpecific)) gaps.push('the certification listed is generic')
  const projects = arr(p.projects).length ? arr(p.projects) : arr(p.featuredProjects)
  if (projects.length && projects.some((pr) => str(pr?.description || pr?.summary).length > 40) &&
      !projects.some((pr) => projectIsDetailed(pr, toolNames))) gaps.push('the project listed is generic')
  const recItems = arr(p.recommendations)
  const recTexts = recItems.filter((r) => str(r?.text || r?.recommendation || r?.description))
  if (recTexts.length >= 1 && !recTexts.some(recIsSubstantive)) gaps.push('the recommendations read as generic')
  return gaps
}

function resumeOf(resumeContext = {}) {
  return resumeContext?.canonicalResume || resumeContext?.resumeJson || {}
}
function nameList(list) {
  return arr(list).map((x) => str(typeof x === 'string' ? x : x?.name || x?.title || x?.language)).filter(Boolean)
}

/**
 * Saari sections ek checklist mein.
 * status: ok | weak | missing | not_assessed. optional = na ho to bhi theek,
 * sirf hai to add karo (languages/volunteer/certifications jaisi).
 */
export function buildSectionsChecklist(profile = {}, resumeContext = {}) {
  const p = profile || {}
  const resume = resumeOf(resumeContext)
  const item = (key, label, status, count, detail, guidance, optional = false) =>
    ({ key, label, status, count, detail,
      // Jo section pehle se bani hai use add karne ki salah dobara nahi
      guidance: status === 'ok' ? 'This section already exists — keep it maintained; do not add a duplicate.' : guidance,
      ...(optional ? { optional: true } : {}) })

  const headline = str(p.headline)
  const headlineWeakIntent = /\b(aspiring|seeking|looking for|fresher|student)\b/i.test(headline)
  const about = str(p.about || p.summary)
  const experiences = arr(p.experiences).length ? arr(p.experiences) : arr(p.experience)
  const expWithDesc = experiences.filter((e) => str(e?.description || e?.summary).length > 60).length
  const expWithMedia = experiences.filter(itemHasMedia).length
  const education = arr(p.education).length ? arr(p.education) : arr(p.educations)
  const certifications = arr(p.certifications).length ? arr(p.certifications) : arr(p.licensesAndCertifications)
  const projects = arr(p.projects).length ? arr(p.projects) : arr(p.featuredProjects)
  const skills = nameList(p.skills)
  const skillsCount = Math.max(skills.length, typeof p.skillsCount === 'number' ? p.skillsCount : 0)
  const featured = featuredMediaSummary(p)
  const recCount = typeof p.recommendationsCount === 'number' ? p.recommendationsCount
    : Array.isArray(p.recommendations) ? p.recommendations.length : null
  // languages/volunteer: field hi absent = data nahi (not_assessed);
  // khaali array = section khaali hai (missing, optional).
  const languagesRaw = p.languages ?? p.languageProficiencies
  const volunteerRaw = p.volunteer ?? p.volunteerExperience ?? p.volunteering ?? p.volunteerExperiences
  const languages = nameList(languagesRaw)
  const volunteer = arr(volunteerRaw)
  const email = str(p.contactEmail || p.email || p.contactInfo?.email)
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)
  const otw = p.openToWork ?? p.isOpenToWork
  const otwOn = otw === true || (otw && typeof otw === 'object' &&
    (otw.enabled === true || otw.isOpenToWork === true || arr(otw.titles).length > 0 || arr(otw.jobTitles).length > 0)) ||
    (typeof otw === 'string' && /open to work|actively seeking|seeking/i.test(otw) && !/not|closed|passive/i.test(otw))
  const otwKnown = otw !== null && otw !== undefined && otw !== ''
  const resumeHas = (k) => arr(resume[k]).length > 0

  // ── Quality, sirf presence nahi ──
  // Filler headline/about/description par green "ok" candidate ko galat
  // signal deta hai. Ok ke liye asal signal chahiye: target/role title,
  // strong metric, degree, project detail, proven-skill overlap.
  const targetRole = str(resumeContext?.targetRole || resume?.candidate?.targetRole)
  const headlineHasTarget = targetRole && headline.toLowerCase().includes(targetRole.toLowerCase())
  const headlineHasRole = /\b(analyst|engineer|developer|scientist|architect|consultant|specialist|designer|manager|administrator|nurse|accountant|recruiter|marketer|writer|teacher|technician|executive|director|officer|associate|lead|head)\b/i.test(headline)
  const headlineStructured = /[|•·/]/.test(headline) || /\s[-–—]\s/.test(headline)
  // Headline ok sectionAudit se ek sach: target/role title + structure,
  // 60-char ki alag shart nahi (concise asal headline weak nahi hoga).
  const headlineOk = headline.length >= 35 && headline.length <= 220 && !headlineWeakIntent &&
    headlineStructured &&
    (targetRole ? headlineHasTarget : headlineHasRole)
  const strongMetric = (t) => outcomeMetricCount(t) > 0 && !isTemplateMetricText(t)
  const wordsOf = (t) => norm(t).split(' ').filter(Boolean)
  const aboutWords = wordsOf(about)
  const aboutUniqueRatio = aboutWords.length ? new Set(aboutWords).size / aboutWords.length : 0
  const aboutRepetitive = aboutWords.length >= 60 && aboutUniqueRatio < 0.35
  const aboutGeneric = isGenericAboutText(about, nameList(resume.skills))
  // Concise lekin proof-dense About (2+ outcome metric) bhi ok hai —
  // sirf length generic lambe About ko asal se upar nahi rakhegi.
  const aboutOk = !aboutRepetitive && !aboutGeneric &&
    ((about.length >= 600 && strongMetric(about)) ||
     (about.length >= 180 && outcomeMetricCount(about) >= 2))
  // Digit-vague ("team of 5, 3 departments") proof nahi — outcome chahiye
  const expProof = experiences.filter((e) => {
    const d = str(e?.description || e?.summary)
    return d.length > 40 && expHasOutcomeProof(d)
  }).length
  const expOk = experiences.length > 0 && expProof >= Math.min(2, experiences.length)
  const eduWithDegree = education.filter((e) =>
    str(e?.degree || e?.degreeName || e?.qualification || e?.fieldOfStudy || e?.major)).length
  const eduOk = education.length > 0 && eduWithDegree > 0
  const certSpecific = certifications.filter(certIsSpecific).length
  const certOk = certifications.length > 0 && certSpecific > 0
  const projectDetailed = projects.filter((pr) => projectIsDetailed(pr, nameList(resume.skills))).length
  const projectOk = projects.length > 0 && projectDetailed > 0
  const uniqueSkills = [...new Set(skills.map((x) => norm(x)).filter(Boolean))]
  const GENERIC_SKILLS = new Set(['communication', 'teamwork', 'leadership', 'management', 'hard working',
    'hardworking', 'problem solving', 'time management', 'adaptability', 'creativity', 'dedication',
    'punctuality', 'honesty', 'positive attitude', 'interpersonal skills', 'organizational skills'])
  const genericSkillCount = uniqueSkills.filter((x) => GENERIC_SKILLS.has(x)).length
  const resumeSkills = nameList(resume.skills).map(norm).filter(Boolean)
  // Proven overlap alias + bullets/projects proof ke saath gina jata
  // hai (MS Excel = Excel, bullets mein Snowflake hai to proven hai).
  const inflationInfo = skillsInflationInfo(skills, nameList(resume.skills), resumeProofText(resume))
  const skillOverlap = resumeSkills.length ? inflationInfo.overlap : null
  // Skills ok claimed count ke hisaab se: 22 claimed mein resume proven
  // overlap sirf 3 ho to claimed inflation hai, ok nahi. Concise asal
  // bank (12+ proven-relevant) sirf 20 se kam hone par weak nahi.
  const skillsInflated = inflationInfo.inflated
  const skillsOk = uniqueSkills.length >= 12 && !skillsInflated &&
    genericSkillCount <= uniqueSkills.length / 2 &&
    (skillOverlap === null || skillOverlap >= Math.min(3, resumeSkills.length))
  const recItems = arr(p.recommendations)
  const recWithText = recItems.filter((r) =>
    str(r?.text || r?.recommendation || r?.description || r?.name || r?.recommenderName || r?.author)).length
  const recSubstantive = recItems.filter(recIsSubstantive).length
  const recHasTexts = recItems.some((r) => str(r?.text || r?.recommendation || r?.description))
  // "Great person to work with" wali 2 recommendations ok nahi hain;
  // text hi data mein na ho to count par bharosa (not_assessed jaisa).
  const recOk = recCount !== null && recCount >= 2 &&
    (recItems.length === 0 || (recHasTexts ? recSubstantive >= 2 : recWithText >= 2))


  return [
    item('headline', 'Headline',
      !headline ? 'missing' : (headlineOk ? 'ok' : 'weak'),
      headline ? 1 : 0,
      headline ? `${headline.length} chars${headlineWeakIntent ? ', weak-intent wording (aspiring/student/seeking) is present' : targetRole && !headlineHasTarget ? `, target title "${targetRole}" is not in your headline` : ''}` : 'Your headline is empty',
      'Put the target title in the first 120 characters with proven skills; remove aspiring/seeking/student from your headline.'),
    item('about', 'About',
      !about ? 'missing' : (aboutOk ? 'ok' : 'weak'),
      about ? 1 : 0,
      about ? `${about.length} chars${aboutRepetitive ? ', keyword repetition is high' : aboutGeneric ? ', it is generic filler — write specific proof, tools and results; one metric claim is not enough' : strongMetric(about) ? ', it has a strong metric/proof' : ', it has no strong metric/proof (a year or number alone is not enough)'}` : 'Your About section is empty',
      'Proof-first About: target 1400-1800 characters, with your strongest proven result in the first line.'),
    item('experience', 'Experience',
      !experiences.length ? 'missing' : (expOk ? 'ok' : 'weak'),
      experiences.length,
      experiences.length
        ? `${experiences.length} role(s), ${expWithDesc} with a detailed description, ${expProof} with outcome proof (a digit or team size alone is not proof), ${expWithMedia} with media/file/link`
        : 'Your Experience section is empty',
      'Add 2-3 outcome bullets (with numbers) to each role, plus media or a link where possible.'),
    item('education', 'Education',
      !education.length ? 'missing' : eduOk ? 'ok' : 'weak', education.length,
      education.length ? `${education.length} education entr${education.length === 1 ? 'y' : 'ies'}${eduOk ? '' : ', degree/field is missing — a school name alone is not enough'}` : 'Your Education section is empty',
      resumeHas('education')
        ? 'Your resume has education — add the same degree, institution and dates on LinkedIn too.'
        : 'Add your degree, institution and dates — recruiters use the degree filter.'),
    item('certifications', 'Certifications / Licenses',
      !certifications.length ? 'missing' : certOk ? 'ok' : 'weak', certifications.length,
      certifications.length ? `${certifications.length} certification(s)${certOk ? '' : ', the name is generic — write a specific certification with its issuer/credential'}` : 'Your Certifications section is empty',
      resumeHas('certifications')
        ? 'Your resume has a certification — add it under LinkedIn Licenses & Certifications.'
        : 'If you have a certification, add it; if not, do not invent one.',
      !resumeHas('certifications')),
    item('projects', 'Projects',
      !projects.length ? 'missing' : projectOk ? 'ok' : 'weak', projects.length,
      projects.length ? `${projects.length} project(s)${projectOk ? '' : ', it is generic or title-only — add actual detail with tools, metrics and a link'}` : 'Your Projects section is empty',
      resumeHas('projects')
        ? 'Add the projects from your resume to the LinkedIn Projects section, with links.'
        : 'Add one real project (with a link) that shows a proven skill.'),
    item('featured', 'Featured',
      featured.count === 0 ? 'missing'
        : !featured.mediaAssessed ? 'not_assessed'
        : featured.withMedia >= 2 ? 'ok' : 'weak',
      featured.count,
      featured.count === 0 ? 'Your Featured section is empty'
        : !featured.mediaAssessed ? `${featured.count} featured item(s) are listed, but file/link/media data is not available — not assessed`
        : `${featured.count} item(s): ${featured.withMedia} with a separate file/link/media item, ${featured.titleOnly} title-only${featured.duplicateOrProfileLink ? `, ${featured.duplicateOrProfileLink} duplicate/profile/homepage link(s) (not counted as proof — a GitHub profile or blog homepage is not a specific case study)` : ''}`,
      'Pin actual files, links or media in Featured (a case study, live demo or document) — a title-only item gives no proof. Do not pin a raw resume PDF (phone/address).'),
    item('skills', 'Skills',
      skillsOk ? 'ok' : skillsCount > 0 ? 'weak' : 'missing', skillsCount,
      `${skillsCount} skill(s) listed${skills.length && uniqueSkills.length < skills.length ? ` (${uniqueSkills.length} unique)` : ''}${skillsInflated ? `, overlap with proven resume skills is only ${skillOverlap} — claimed skills have no proof` : ''}`,
      'Keep 20-25 proven skills and pin the top 3. Learn a missing job-description keyword first, then write it.'),
    item('recommendations', 'Recommendations',
      recCount === null ? 'not_assessed' : recOk ? 'ok' : recCount >= 1 ? 'weak' : 'missing',
      recCount,
      recCount === null ? 'Recommendations data is not available — not assessed'
        : `${recCount} recommendation(s)${recHasTexts && !recOk && recCount >= 2 ? ', but they are generic — you need recommendations about specific work and results' : ''}`,
      'Ask a manager or coworker for 2-3 short recommendations — proof from real people builds trust.'),
    item('languages', 'Languages',
      languagesRaw === null || languagesRaw === undefined ? 'not_assessed'
        : languages.length ? 'ok' : 'missing',
      languagesRaw == null ? null : languages.length,
      languagesRaw == null ? 'Languages data is not available — not assessed'
        : languages.length ? languages.join(', ') : 'Your Languages section is empty',
      'Add only languages you actually know, with your proficiency.', true),
    item('volunteer', 'Volunteer Experience',
      volunteerRaw === null || volunteerRaw === undefined ? 'not_assessed'
        : volunteer.length ? 'ok' : 'missing',
      volunteerRaw == null ? null : volunteer.length,
      volunteerRaw == null ? 'Volunteer data is not available — not assessed'
        : volunteer.length ? `${volunteer.length} volunteer entr${volunteer.length === 1 ? 'y' : 'ies'}` : 'Your Volunteer section is empty',
      'If you have done volunteering or mentoring, add it; if not, do not invent it.', true),
    item('contact_info', 'Contact Info',
      emailValid ? 'ok' : email ? 'weak' : 'not_assessed', email ? 1 : null,
      emailValid ? 'A professional email is visible' : email ? 'An email is listed, but its format does not look right' : 'No contact email was visible in the scrape data — not assessed (it may be hidden by a privacy setting)',
      'Keep a professional email visible in your contact info (for recruiters/connections). Do not make your phone number public.'),
    item('open_to_work', 'Open-to-Work',
      !otwKnown ? 'not_assessed' : otwOn ? 'ok' : 'missing',
      otwOn ? 1 : otwKnown ? 0 : null,
      !otwKnown ? 'Open-to-Work setting data is not available — not assessed (the privacy setting often does not show in a scrape)'
        : otwOn ? 'Open-to-Work is on' : 'Open-to-Work is off',
      'Keep only real job-description/target titles; if you need to hide it from your employer, keep privacy set to "Recruiters only".'),
    item('photo', 'Profile Photo',
      p.hasPicture && p.pictureUrl ? 'ok' : p.pictureUrl ? 'weak' : 'missing',
      p.pictureUrl ? 1 : 0,
      p.pictureUrl ? 'A photo is listed' : 'There is no profile photo',
      'Add a clear professional headshot.'),
    item('banner', 'Banner',
      p.hasBanner && p.bannerUrl ? 'ok' : p.bannerUrl ? 'weak' : 'missing',
      p.bannerUrl ? 1 : 0,
      p.bannerUrl ? 'A banner is listed' : 'Your banner is empty or the default',
      '1584x396 banner: target title and proven skills; keep the lower-left area clear.'),
    item('custom_url', 'Custom Profile URL',
      p.hasCustomUrl ? 'ok' : str(p.url) ? 'weak' : 'not_assessed',
      p.hasCustomUrl ? 1 : 0,
      p.hasCustomUrl ? 'You have a clean custom URL' : str(p.url) ? 'Your URL looks like it has a random number or suffix' : 'Profile URL data is not available',
      'Claim a clean URL like linkedin.com/in/yourname.'),
  ]
}

// ── Dates consistency ────────────────────────────────────────────────────────

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 }
const PRESENT_RE = /\b(present|current|now|ongoing|till date|to date)\b/i

function dateTextOf(e) {
  if (!e || typeof e !== 'object') return ''
  const fmt = (v) => {
    if (!v) return ''
    if (typeof v === 'object') {
      if (v.year) return `${v.month ? `${v.month}/` : ''}${v.year}`
      return str(v.text || v.label || '')
    }
    return str(v)
  }
  const direct = str(e.dates || e.dateRange || e.period || e.duration || e.timePeriod)
  if (direct) return direct
  const start = fmt(e.startDate || e.start || e.from)
  const end = e.isCurrent ? 'Present' : fmt(e.endDate || e.end || e.to)
  return [start, end].filter(Boolean).join(' – ')
}

/** Date range parse: {start:{idx,precision}, end:{idx,precision}|'present'|null} idx = year*12+month */
export function parseDateRange(text) {
  const t = str(text)
  if (!t) return null
  const points = []
  // Indian resume format: Jan'20 – Dec'21 (apostrophe 2-digit year)
  for (const m of t.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sept|sep|oct|nov|dec)[a-z]*\.?\s*['’]\s*(\d{2})\b/gi)) {
    const yy = +m[2]
    points.push({ idx: (yy >= 70 ? 1900 + yy : 2000 + yy) * 12 + MONTHS[m[1].toLowerCase()], precision: 'month' })
  }
  if (!points.length) {
    for (const m of t.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sept|sep|oct|nov|dec)[a-z]*\.?\s+((?:19|20)\d{2})\b/gi)) {
      points.push({ idx: +m[2] * 12 + MONTHS[m[1].toLowerCase()], precision: 'month' })
    }
  }
  if (!points.length) {
    for (const m of t.matchAll(/\b((?:19|20)\d{2})[-/](0?[1-9]|1[0-2])\b/g)) {
      points.push({ idx: +m[1] * 12 + (+m[2] - 1), precision: 'month' })
    }
  }
  if (!points.length) {
    for (const m of t.matchAll(/\b(0?[1-9]|1[0-2])[-/]((?:19|20)\d{2})\b/g)) {
      points.push({ idx: +m[2] * 12 + (+m[1] - 1), precision: 'month' })
    }
  }
  if (!points.length) {
    for (const m of t.matchAll(/\b((?:19|20)\d{2})\b/g)) {
      points.push({ idx: +m[1] * 12, precision: 'year' })
    }
  }
  if (!points.length) return null
  const present = PRESENT_RE.test(t)
  points.sort((a, b) => a.idx - b.idx)
  return {
    start: points[0],
    end: present ? 'present' : points.length > 1 ? points[points.length - 1] : null,
  }
}

/**
 * Entry ka date range field-aware: sirf endDate hai to wo end hai, start
 * nahi (education graduation date). dateTextOf ye farak kho deta tha —
 * endDate {month:6, year:2020} ko start maan kar false mismatch lagta tha.
 */
function rangeOfEntry(e) {
  if (!e || typeof e !== 'object') return null
  const direct = str(e.dates || e.dateRange || e.period || e.duration || e.timePeriod)
  if (direct) return parseDateRange(direct)
  const fmt = (v) => {
    if (!v) return ''
    if (typeof v === 'object') {
      if (v.year) return `${v.month ? `${v.month}/` : ''}${v.year}`
      return str(v.text || v.label || '')
    }
    return str(v)
  }
  const startText = fmt(e.startDate || e.start || e.from)
  const endText = e.isCurrent ? 'Present' : fmt(e.endDate || e.end || e.to)
  const pointOf = (text) => {
    const r = parseDateRange(text)
    return r ? r.start : null
  }
  const start = startText ? pointOf(startText) : null
  const end = PRESENT_RE.test(endText) ? 'present' : endText ? pointOf(endText) : null
  if (!start && !end) return null
  // Field-aware: sirf startDate hai to wo start hi hai (end guess nahi),
  // sirf endDate hai to wo end hai (graduation date).
  return { start, end, startOnly: Boolean(start && !end), endOnly: Boolean(end && !start) }
}

function diffMonths(a, b) {
  // a, b: {idx, precision} | 'present' | null. null = compare nahi ho sakta.
  if (!a || !b) return null
  if (a === 'present' && b === 'present') return 0
  if (a === 'present' || b === 'present') return 'present_vs_ended'
  const d = Math.abs(a.idx - b.idx)
  if (a.precision === 'year' && b.precision === 'year') {
    // Dono taraf sirf saal likha hai — stated year ka farak hi farak hai
    // (2017 vs 2018 = 1 saal ki discrepancy, boundary excuse nahi).
    return Math.abs(Math.floor(a.idx / 12) - Math.floor(b.idx / 12)) * 12
  }
  if (a.precision === 'year' || b.precision === 'year') {
    // Ek taraf saal, doosri taraf mahina: saal Jan–Dec ki range hai.
    // Dec 2020 vs "2021" asal mein 1 mahina ho sakta hai — range ke
    // sabse paas wale kinare se farak naapo, 12 mahine ka jhootha flag nahi.
    const yearPoint = a.precision === 'year' ? a : b
    const monthPoint = a.precision === 'year' ? b : a
    const rangeStart = Math.floor(yearPoint.idx / 12) * 12
    const rangeEnd = rangeStart + 11
    if (monthPoint.idx >= rangeStart && monthPoint.idx <= rangeEnd) return 0
    return monthPoint.idx < rangeStart ? rangeStart - monthPoint.idx : monthPoint.idx - rangeEnd
  }
  return d
}

// Sirf legal suffix strip — Technologies/Solutions/Services naam ka hissa
// hain. "ABC Technologies" vs "ABC Solutions" alag company hain, dono ko
// "abc" bana kar match karna galat mismatch flag deta tha.
const COMPANY_SUFFIX = /\b(pvt|private|ltd|limited|inc|llc|llp|corp|corporation|company|gmbh|plc|co)\b/g
function companyKey(v) {
  // HCLTech = HCL Technologies: camel-case todo, "tech" ko technologies
  // par canonical karo. Dono taraf yahi transform hai, isliye Fintech
  // jaisa naam bhi apne aap se hi match karega, doosre se nahi.
  const camelSplit = str(v)
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
  return norm(camelSplit)
    .replace(/\btech\b/g, 'technologies')
    .replace(COMPANY_SUFFIX, ' ').replace(/\s+/g, ' ').trim()
}
const NAME_STOPWORDS = new Set(['of', 'the', 'and', 'for'])
// Abbreviation match: TCS = Tata Consultancy Services, AWS = Amazon Web
// Services, IIT Bombay = Indian Institute of Technology Bombay. Ek taraf
// ka token doosri taraf ke consecutive shabdon ke initials se match kare.
function initialismMatch(ta, tb) {
  const align = (short, long) => {
    let i = 0; let j = 0
    while (i < short.length && j < long.length) {
      if (short[i] === long[j]) { i++; j++; continue }
      const abbr = short[i]
      if (abbr.length < 2 || !/^[a-z]+$/.test(abbr)) return false
      let initials = ''
      let k = j
      while (k < long.length && initials.length < abbr.length) {
        if (!NAME_STOPWORDS.has(long[k])) initials += long[k][0]
        k++
      }
      if (initials !== abbr) return false
      i++; j = k
    }
    return i === short.length && j === long.length
  }
  return align(ta, tb) || align(tb, ta)
}
/**
 * Naam match ki strength: 3 exact, 2 abbreviation (AWS = Amazon Web
 * Services), 1 generic-suffix subset (Wipro = Wipro Technologies), 0 nahi.
 * Subset sirf tab jab extra shabd generic hon — Amazon vs Amazon Web
 * Services (extra "web") aur Infosys vs Infosys BPM (extra "bpm")
 * alag entity/job ho sakte hain, unhe merge karke false mismatch mat do;
 * wo not_assessed rahenge. Strength se best match pehle assign hota hai,
 * taaki Amazon wali purani job AWS wali entry ko na kha jaye.
 */
function nameMatchStrength(a, b) {
  // Parenthetical abbreviation: "Tata Consultancy Services (TCS)" =
  // "TCS" aur ulta bhi. Naam ke variant (poora naam, parenthetical
  // hissa) alag-alag match karo, sabse strong wala lo.
  const variants = (v) => {
    const raw = str(v)
    const paren = (raw.match(/\(([^)]+)\)/) || [])[1] || ''
    const base = raw.replace(/\([^)]*\)/g, ' ')
    // Vendor/client naming: "Collabera / Bank of America" ya
    // "IT America / Abbott Laboratories" — slash ke dono hisse asal
    // employer naam hain; LinkedIn par sirf ek hissa (client ya vendor)
    // dikhna falsehood nahi hai, wahi employment hai.
    const slashParts = raw.split(/\s*[/|\\]\s*/).filter(Boolean)
    return [...new Set([raw, base, paren, ...slashParts].map((x) => companyKey(x)).filter(Boolean))]
  }
  let bestVariant = 0
  for (const ka of variants(a)) {
    for (const kb of variants(b)) {
      if (ka === kb) return 3
      bestVariant = Math.max(bestVariant, nameMatchStrengthKeys(ka, kb))
    }
  }
  return bestVariant
}
function nameMatchStrengthKeys(ka, kb) {
  if (!ka || !kb) return 0
  if (ka === kb) return 3
  const ta = ka.split(' ').filter(Boolean)
  const tb = kb.split(' ').filter(Boolean)
  if (initialismMatch(ta, tb)) return 2
  const setA = new Set(ta); const setB = new Set(tb)
  const [small, big] = ta.length <= tb.length ? [setA, setB] : [setB, setA]
  const GENERIC = new Set(['technologies', 'technology', 'solutions', 'systems', 'services',
    'software', 'labs', 'group', 'global', 'international', 'india', 'university', 'institute'])
  if ([...small].every((w) => big.has(w))) {
    const extra = [...big].filter((w) => !small.has(w))
    if (extra.length && extra.every((w) => GENERIC.has(w)) &&
        [...small].some((w) => w.length >= 3 && !GENERIC.has(w))) return 1
  }
  const common = [...setA].filter((w) => setB.has(w) && w.length > 2).length
  const denom = Math.min(
    [...setA].filter((w) => w.length > 2).length,
    [...setB].filter((w) => w.length > 2).length)
  return denom > 0 && common / denom >= 0.75 && common >= 2 ? 1 : 0
}
function namesMatch(a, b) {
  return nameMatchStrength(a, b) > 0
}

const DEGREE_ALIAS = [
  [/^(bca|bachelor of computer applications?)$/, 'bca'],
  [/^(mca|master of computer applications?)$/, 'mca'],
  [/^(b\.?tech|bachelor of technology|be|b\.?e\.?|bachelor of engineering)$/, 'btech'],
  [/^(m\.?tech|master of technology|me|m\.?e\.?)$/, 'mtech'],
  [/^(mba|master of business administration)$/, 'mba'],
  [/^(bba|bachelor of business administration)$/, 'bba'],
  [/^(b\.?sc|bachelor of science)$/, 'bsc'],
  [/^(m\.?sc|master of science)$/, 'msc'],
  [/^(b\.?com|bachelor of commerce)$/, 'bcom'],
  [/^(ph\.?d|doctorate)$/, 'phd'],
]
function degreeKey(v) {
  const n = norm(v)
  for (const [re, key] of DEGREE_ALIAS) if (re.test(n)) return key
  return normKey(v)
}

function comparePair(kind, label, subLabel, resumeText, linkedinText, resumeRange = null, linkedinRange = null) {
  let r = resumeRange || parseDateRange(resumeText)
  let l = linkedinRange || parseDateRange(linkedinText)
  // Education mein akeli date ("BCA 2020" ya "Jun 2020") graduation/end
  // date hoti hai, start nahi. Use start maan kar jhootha flag lagta tha.
  // Akeli date text ("BCA 2020") graduation/end hai, lekin explicit
  // startDate-only field start hi hai — use end maan kar false
  // "~36 mahine end farak" nahi lagega; end assess hi nahi hoga.
  const eduSinglePoint = (range) => kind === 'education' && range && !range.end && range.start && !range.startOnly
    ? { start: null, end: range.start } : range
  r = eduSinglePoint(r)
  l = eduSinglePoint(l)
  const base = {
    kind, label, ...(subLabel ? { title: subLabel } : {}),
    resumeDates: resumeText || null, linkedinDates: linkedinText || null,
  }
  if (!r || !l) {
    return { ...base, status: 'not_assessed', startDiffMonths: null, endDiffMonths: null,
      detail: 'Dates are not available on one side — the date match was not assessed.' }
  }
  const startDiff = diffMonths(r.start, l.start)
  const endDiff = diffMonths(r.end, l.end)
  // 1 mahine tak ka farak boundary (Dec/Jan) mana jayega, mismatch nahi
  const startBad = typeof startDiff === 'number' && startDiff > 1
  const endBad = endDiff === 'present_vs_ended' || (typeof endDiff === 'number' && endDiff > 1)
  if (!startBad && !endBad) {
    return { ...base, status: 'ok',
      startDiffMonths: typeof startDiff === 'number' ? startDiff : null,
      endDiffMonths: typeof endDiff === 'number' ? endDiff : null,
      detail: 'Your resume and LinkedIn dates match.' }
  }
  const parts = []
  if (startBad) parts.push(`the start date differs by ~${startDiff} months`)
  if (endDiff === 'present_vs_ended') {
    parts.push(r.end === 'present'
      ? 'the role is current (Present) on your resume, but LinkedIn shows an end date'
      : 'the role is current (Present) on LinkedIn, but your resume shows an end date')
  } else if (endBad) parts.push(`the end date differs by ~${endDiff} months`)
  return { ...base, status: 'mismatch',
    startDiffMonths: typeof startDiff === 'number' ? startDiff : null,
    endDiffMonths: typeof endDiff === 'number' ? endDiff : null,
    detail: `Dates mismatch: ${parts.join('; ')}. A background check may flag this difference — use the same correct dates in both places.` }
}

/**
 * LinkedIn job/education dates vs resume dates.
 * Company match karke job, institution/degree match karke education.
 * Match = ok, farak = mismatch flag, data na ho = not_assessed.
 */
export function checkDateConsistency(profile = {}, resumeContext = {}) {
  const p = profile || {}
  const resume = resumeOf(resumeContext)
  const resumeExp = arr(resume.experience).length ? arr(resume.experience) : arr(resume.experiences)
  const liExp = arr(p.experiences).length ? arr(p.experiences) : arr(p.experience)
  const resumeEdu = arr(resume.education).length ? arr(resume.education) : arr(resume.educations)
  const liEdu = arr(p.education).length ? arr(p.education) : arr(p.educations)
  const entries = []
  const companyOf = (e) => str(e?.company || e?.companyName || e?.organization)

  // Same company ki multiple entries: promotion (Analyst -> Senior,
  // contiguous) ek hi employment hai, lekin intern + full-time ya
  // boomerang (gap wala doosra stint) alag stint hai. Sab merge karne
  // par resume sirf FT/latest stint dikhaye to false mismatch lagta tha.
  // Isliye stint-aware compare: contiguous/overlap entries ek stint,
  // gap wale alag; resume stint sirf overlap wale LinkedIn stint se
  // compare hoga, extra purana LinkedIn stint mismatch nahi banega.
  const mergeRangeList = (ranges) => {
    const valid = ranges.filter(Boolean)
    if (!valid.length) return null
    const starts = valid.map((r) => r.start).filter(Boolean)
    const start = starts.length ? starts.reduce((a, b) => (a.idx <= b.idx ? a : b)) : null
    let end = null
    if (valid.some((r) => r.end === 'present')) end = 'present'
    else {
      const ends = valid.map((r) => r.end).filter(Boolean)
      if (ends.length) end = ends.reduce((a, b) => (a.idx >= b.idx ? a : b))
    }
    return { start, end }
  }
  const mergeRanges = (list) => mergeRangeList(list.map(rangeOfEntry))
  const datesText = (list) => list.map(dateTextOf).filter(Boolean).join(' + ') || null
  const endIdxOf = (range) => range.end === 'present' ? Infinity
    : range.end ? range.end.idx : range.start.idx
  const stintsOf = (items) => {
    const withRanges = items.map((e) => ({ item: e, range: rangeOfEntry(e) }))
    if (withRanges.some((x) => !x.range || !x.range.start)) return null
    const sorted = [...withRanges].sort((a, b) => a.range.start.idx - b.range.start.idx)
    const stints = []
    for (const x of sorted) {
      const cur = stints[stints.length - 1]
      // Contiguous (promotion: Mar end, Apr start) ya overlap = ek stint
      if (cur && x.range.start.idx <= endIdxOf(cur.range) + 2) {
        cur.items.push(x.item)
        cur.range = mergeRangeList([cur.range, x.range])
      } else stints.push({ items: [x.item], range: x.range })
    }
    return stints
  }
  const compareCompanyGroup = (group, liItems) => {
    const title = str(group.items[0]?.role || group.items[0]?.title) || null
    const rStints = stintsOf(group.items)
    const lStints = stintsOf(liItems)
    if (!rStints || !lStints) {
      return [comparePair('experience', group.company, title,
        datesText(group.items), datesText(liItems),
        mergeRanges(group.items), mergeRanges(liItems))]
    }
    // Overlap components: resume stint + usi period ke LinkedIn stint(s)
    const overlaps = (a, b) => a.range.start.idx <= endIdxOf(b.range) + 1 &&
      b.range.start.idx <= endIdxOf(a.range) + 1
    const seenR = new Set(); const seenL = new Set(); const out = []
    let extraLiStints = 0
    for (let i = 0; i < rStints.length; i++) {
      if (seenR.has(i)) continue
      const compR = [i]; const compL = []
      seenR.add(i)
      // BFS: component ke resume stints se overlap wale LI stints, phir
      // unse overlap wale resume stints (LI ek lamba stint, resume do)
      let grew = true
      while (grew) {
        grew = false
        lStints.forEach((ls, j) => {
          if (!seenL.has(j) && compR.some((ri) => overlaps(rStints[ri], ls))) {
            seenL.add(j); compL.push(j); grew = true
          }
        })
        rStints.forEach((rs, ri) => {
          if (!seenR.has(ri) && compL.some((j) => overlaps(rs, lStints[j]))) {
            seenR.add(ri); compR.push(ri); grew = true
          }
        })
      }
      if (!compL.length && rStints.length === 1 && lStints.length === 1) {
        compL.push(0); seenL.add(0) // ek-ek stint, period alag = asal mismatch
      }
      const rItems = compR.flatMap((ri) => rStints[ri].items)
      if (!compL.length) {
        out.push({ kind: 'experience', label: group.company, title: title || undefined,
          resumeDates: datesText(rItems), linkedinDates: datesText(liItems),
          status: 'not_assessed', startDiffMonths: null, endDiffMonths: null,
          detail: 'This resume stint was not found on LinkedIn in the same period — the dates for this stint were not assessed (an old or omitted stint is not counted as a mismatch).' })
        continue
      }
      const lItems = compL.flatMap((j) => lStints[j].items)
      // Intern -> FT conversion / contract-to-hire: contiguous intern ya
      // contract entry resume FT start se pehle khatam hoti hai aur
      // resume par internship na likhna aam hai — use merged start bana
      // kar false mismatch mat do. Dono direction mein yahi sach hai.
      // Asal overlap wala intern/contract (dono taraf likha) nahi katega.
      const PRE_CONVERSION_RE = /\b(intern|internship|trainee|contract|contractor|freelance|temporary|apprentice|co-?op)\b/i
      const dropPreConversion = (items, otherRange) => {
        if (!otherRange?.start) return { items, dropped: 0 }
        const kept = items.filter((e) => {
          const r = rangeOfEntry(e)
          const titleText = str(e?.title || e?.role || e?.position)
          const isPre = PRE_CONVERSION_RE.test(titleText) && r?.end && r.end !== 'present' &&
            r.end.idx <= otherRange.start.idx + 1 && r.start && r.start.idx < otherRange.start.idx - 1
          return !isPre
        })
        return kept.length && kept.length < items.length
          ? { items: kept, dropped: items.length - kept.length }
          : { items, dropped: 0 }
      }
      const rRange0 = mergeRangeList(compR.map((ri) => rStints[ri].range))
      const lRange0 = mergeRangeList(compL.map((j) => lStints[j].range))
      const rPre = dropPreConversion(rItems, lRange0)
      const lPre = dropPreConversion(lItems, rRange0)
      // Promotion latest-role-only: resume par sirf latest role hai
      // (Senior Apr 2023–Present), LinkedIn par poori history do entry
      // mein hai (Analyst Jan 2021–Mar 2023 + Senior Apr 2023–Present).
      // Resume start kisi baad wali LinkedIn entry ke start se align
      // kare aur end match kare to pehli entry role history hai, dates
      // mismatch nahi. Start kisi entry se align na kare (asal galat
      // date) to mismatch barkarar rahega. Dono direction mein yahi.
      const dropEarlierRoleHistory = (items, otherItems) => {
        if (items.length < 2 || otherItems.length !== 1) return { items, dropped: 0 }
        const other = rangeOfEntry(otherItems[0])
        if (!other?.start) return { items, dropped: 0 }
        const sorted = [...items].sort((a, b) =>
          (rangeOfEntry(a)?.start?.idx ?? 0) - (rangeOfEntry(b)?.start?.idx ?? 0))
        const alignedAt = sorted.findIndex((e, i) => {
          if (i === 0) return false
          const r = rangeOfEntry(e)
          return r?.start && Math.abs(r.start.idx - other.start.idx) <= 1
        })
        if (alignedAt <= 0) return { items, dropped: 0 }
        const earlier = sorted.slice(0, alignedAt)
        const earlierEndsBefore = earlier.every((e) => {
          const r = rangeOfEntry(e)
          return r?.end && r.end !== 'present' && r.end.idx <= other.start.idx + 1
        })
        if (!earlierEndsBefore) return { items, dropped: 0 }
        return { items: sorted.slice(alignedAt), dropped: alignedAt }
      }
      const rHist = dropEarlierRoleHistory(rPre.items, lPre.items)
      const lHist = dropEarlierRoleHistory(lPre.items, rPre.items)
      const rFiltered = { items: rHist.items, dropped: rPre.dropped + rHist.dropped }
      const lFiltered = { items: lHist.items, dropped: lPre.dropped + lHist.dropped }
      const entry = comparePair('experience', group.company, title,
        datesText(rItems), datesText(lItems),
        mergeRanges(rFiltered.items), mergeRanges(lFiltered.items))
      // Gap chhupana: ek taraf split stints ke beech lamba gap hai
      // (resume Jan 2019–Dec 2020 + Jan 2022–Present, beech mein 2021
      // gap) aur doosri taraf ek merged range us gap ko bhi cover
      // karti hai (LinkedIn Jan 2019–Present) — start/end match hone
      // par bhi ye dates mismatch hai. Dono taraf split ho (rehire)
      // to gap dono par dikhta hai, flag nahi.
      if (entry.status === 'ok') {
        const gapsOf = (stints) => {
          const sorted = [...stints].sort((a, b) => a.range.start.idx - b.range.start.idx)
          const gaps = []
          for (let i = 1; i < sorted.length; i++) {
            const prevEnd = endIdxOf(sorted[i - 1].range)
            if (!Number.isFinite(prevEnd)) continue
            const uncovered = sorted[i].range.start.idx - prevEnd - 1
            // 5+ mahine ka hidden gap material hai (background check
            // mein poochha jata hai); 2-4 mahine ka farak rounding/
            // notice-period ho sakta hai, use mismatch nahi banate.
            if (uncovered >= 5) gaps.push({ from: prevEnd + 1, to: sorted[i].range.start.idx - 1, months: uncovered })
          }
          return gaps
        }
        const coversGap = (stints, gap) => stints.length === 1 &&
          stints[0].range.start.idx <= gap.from && endIdxOf(stints[0].range) >= gap.to
        const rCompStints = compR.map((ri) => rStints[ri])
        const lCompStints = compL.map((j) => lStints[j])
        const hiddenGap =
          gapsOf(rCompStints).find((g) => coversGap(lCompStints, g)) ||
          gapsOf(lCompStints).find((g) => coversGap(rCompStints, g))
        if (hiddenGap) {
          entry.status = 'mismatch'
          // Savdhaan wording: ye shape parental-leave/continuous-
          // employment ki bhi ho sakti hai (LinkedIn par employment
          // continuous, resume par active stints) — wajah data mein
          // nahi hai, isliye "gap chhupaya" nahi bolenge. Farak
          // dikhana aur dono raaste dena hi imaandaar hai.
          entry.detail = `Dates mismatch: one side shows a gap of about ${hiddenGap.months} months at this company, while the other side shows one merged range covering that period. If this was leave, a rehire, or continuous employment, show it the same clear way in both places (one range on the resume too if employment was continuous); if there was a real gap, fix the merged range to show the actual stints — a background check may ask about this difference.`
        }
      }
      if (rPre.dropped || lPre.dropped) {
        entry.detail = `${entry.detail} The first period of an intern/contract-to-full-time conversion is missing on one side of the resume/LinkedIn pair — it is not counted as a date mismatch.`
      }
      if (rHist.dropped || lHist.dropped) {
        entry.detail = `${entry.detail} One side lists only the latest role while the other also shows the role history from before a promotion — the older entry is not counted as a date mismatch.`
      }
      out.push(entry)
    }
    extraLiStints = lStints.length - seenL.size
    if (extraLiStints > 0 && out.length) {
      out[out.length - 1] = { ...out[out.length - 1],
        detail: `${out[out.length - 1].detail} LinkedIn has ${extraLiStints} more older stint(s) at this company that are not on your resume — not counted as a date mismatch.` }
    }
    return out
  }

  // Resume entries ko company ke hisaab se group karo (resume par bhi
  // promotion do entry mein ho sakta hai, LinkedIn par ek).
  const resumeGroups = []
  for (const rExp of resumeExp) {
    const company = companyOf(rExp)
    if (!company) continue
    const group = resumeGroups.find((g) => namesMatch(g.company, company))
    if (group) group.items.push(rExp)
    else resumeGroups.push({ company, items: [rExp] })
  }
  // LinkedIn entry sabse strong match wale resume group ko jayegi
  // (exact > abbreviation > generic-suffix), taaki Amazon wali purani
  // job AWS wali entry ko pehle kha kar galat mismatch na banaye.
  const liAssignment = new Map()
  liExp.forEach((le, i) => {
    let bestGroup = -1; let bestStrength = 0
    resumeGroups.forEach((g, gi) => {
      const strength = nameMatchStrength(g.company, companyOf(le))
      if (strength > bestStrength) { bestStrength = strength; bestGroup = gi }
    })
    if (bestGroup >= 0) liAssignment.set(i, bestGroup)
  })
  resumeGroups.forEach((group, gi) => {
    const liItems = liExp.filter((_, i) => liAssignment.get(i) === gi)
    if (!liItems.length) {
      // Role LinkedIn par match hi nahi hua — dates assess nahi, lekin
      // entry chhupao mat: overall "ok" ke peeche unchecked role na rahe.
      entries.push({ kind: 'experience', label: group.company,
        title: str(group.items[0]?.role || group.items[0]?.title) || undefined,
        resumeDates: datesText(group.items), linkedinDates: null,
        status: 'not_assessed', startDiffMonths: null, endDiffMonths: null,
        detail: 'No matching entry for this company was found on LinkedIn — the dates for this role were not assessed.' })
      return
    }
    entries.push(...compareCompanyGroup(group, liItems))
  })

  const usedEdu = new Set()
  for (const rEdu of resumeEdu) {
    if (!rEdu || typeof rEdu !== 'object') continue
    const rSchool = str(rEdu.institution || rEdu.school || rEdu.university || rEdu.name)
    const rDegree = str(rEdu.degree || rEdu.qualification || rEdu.program)
    if (!rSchool && !rDegree) continue
    let best = -1; let bestScore = 0
    liEdu.forEach((le, i) => {
      if (usedEdu.has(i) || !le || typeof le !== 'object') return
      const lSchool = str(le.school || le.institution || le.university || le.name)
      const lDegree = str(le.degree || le.degreeName || le.qualification)
      let score = 0
      if (rSchool && lSchool && namesMatch(rSchool, lSchool)) score += 2
      if (rDegree && lDegree && degreeKey(rDegree) === degreeKey(lDegree)) score += 1
      if (score > bestScore) { bestScore = score; best = i }
    })
    if (best === -1 || bestScore < 2) {
      entries.push({ kind: 'education', label: rSchool || rDegree, title: rDegree || undefined,
        resumeDates: dateTextOf(rEdu) || null, linkedinDates: null,
        status: 'not_assessed', startDiffMonths: null, endDiffMonths: null,
        detail: 'No matching entry for this degree/institution was found on LinkedIn — education dates were not assessed.' })
      continue
    }
    usedEdu.add(best)
    entries.push(comparePair('education', rSchool || rDegree, rDegree || null,
      dateTextOf(rEdu), dateTextOf(liEdu[best]),
      rangeOfEntry(rEdu), rangeOfEntry(liEdu[best])))
  }

  const assessed = entries.filter((e) => e.status !== 'not_assessed')
  const mismatches = entries.filter((e) => e.status === 'mismatch')
  const unchecked = entries.length - assessed.length
  return {
    status: !assessed.length ? 'not_assessed' : mismatches.length ? 'mismatch' : 'ok',
    checked: assessed.length,
    mismatches: mismatches.length,
    unchecked,
    entries,
    note: !entries.length
      ? 'No matching job/education dates are available across your resume and LinkedIn — dates were not assessed.'
      : !assessed.length
        ? 'Dates for the matched role/degree are missing on one side — dates were not assessed.'
        : mismatches.length
          ? `Dates mismatch in ${mismatches.length} place(s) — keep the same correct dates on your resume and LinkedIn.`
          : unchecked
            ? `The checked job/education dates match your resume; dates for ${unchecked} entr${unchecked === 1 ? 'y' : 'ies'} could not be assessed (no matching entry or dates were found).`
            : 'The checked job/education dates match your resume.',
  }
}

/**
 * Duplicate salah prune: jo project/certification/featured item profile
 * par pehle se hai, use add karne ko mat bolo; featured pehle se achha
 * hai to featured salah hi nahi; headline aligned/metric maujood hai to
 * wahi generic red flag nahi. LLM output par bhi yahi sach lagega.
 */
export function pruneDuplicateAdvice(profile = {}, { sectionsToAddFromResume = null,
  featuredSectionRecommendations = null, profileRedFlags = null, targetRole = '' } = {}) {
  const p = profile || {}
  // Renamed project/cert bhi pehchano: "Churn Prediction Model" profile par
  // hai aur resume naam "Customer Churn Prediction" hai to duplicate salah
  // nahi. Token overlap + credential code (PL-300) match, substring nahi.
  const NAME_STOP = new Set(['certified', 'certificate', 'certification', 'associate',
    'professional', 'the', 'a', 'an', 'of', 'in', 'for', 'and'])
  // Generic shabd (dashboard/project/report/data/model) overlap duplicate
  // ka saboot nahi: "SQL Dashboard Project" vs "Python Dashboard Project"
  // alag project hain. Sirf pehchan wale token gino, stem ke saath
  // (forecasting = forecast), aur forecast context mein sales = demand.
  const GENERIC_NAME_TOKENS = new Set(['project', 'projects', 'dashboard', 'dashboards',
    'report', 'reports', 'reporting', 'analysis', 'analytics', 'data', 'model', 'models',
    'system', 'systems', 'application', 'app', 'tool', 'tools', 'platform', 'website',
    'development', 'management', 'solution', 'solutions', 'service', 'services', 'using',
    'based', 'online', 'web', 'mobile', 'smart', 'automated', 'automation'])
  const SYNONYM_TOKENS = { stock: 'inventory', optimisation: 'optimize',
    optimization: 'optimize', optimising: 'optimize', optimizing: 'optimize',
    optimise: 'optimize', visualisation: 'visualization', visualization: 'visualization',
    // Fresh synonym pair (inventory/stock se aage): wahi project doosre
    // shabd mein likha ho to duplicate salah wapas nahi aayegi.
    client: 'customer', clients: 'customer', attrition: 'churn', turnover: 'churn',
    staff: 'employee', workforce: 'employee', employees: 'employee',
    revenue: 'sale', sales: 'sale', prediction: 'forecast', predictive: 'forecast',
    forecasting: 'forecast', scam: 'fraud', depot: 'warehouse', slotting: 'slot',
    price: 'pricing', detection: 'detect', detecting: 'detect',
    recommendation: 'recommender', recommendations: 'recommender',
    photo: 'image', picture: 'image', voice: 'speech', document: 'file',
    segmentation: 'segment', clustering: 'cluster', sentiment: 'opinion' }
  const stemOf = (w) => {
    const syn = SYNONYM_TOKENS[w] || w
    return syn
      .replace(/(ing|edly|ed)$/, '')
      .replace(/ies$/, 'y')
      .replace(/(ses|xes|zes|ches|shes)$/, (m) => m.slice(0, -2))
      .replace(/s$/, '')
  }
  const tokensOf = (name, keepGeneric = false) => {
    const raw = norm(String(name || '').split('|')[0]).split(' ')
      .filter((w) => w && !NAME_STOP.has(w) && (keepGeneric || !GENERIC_NAME_TOKENS.has(w)))
      .map(stemOf).filter((w) => w.length > 1)
    const set = new Set(raw)
    if (set.has('forecast') && set.has('sale')) { set.delete('sale'); set.add('demand') }
    return set
  }
  const codesOf = (name) => new Set(
    [...String(name || '').toUpperCase().matchAll(/\b([A-Z]{1,4})[- ]?(\d{2,4})\b/g)]
      .map((m) => `${m[1]}${m[2]}`))
  const sameName = (a, b) => {
    const ka = normKey(String(a || '').split('|')[0])
    const kb = normKey(String(b || '').split('|')[0])
    if (!ka || !kb) return false
    if (ka === kb) return true
    const ca = codesOf(a); const cb = codesOf(b)
    if ([...ca].some((c) => cb.has(c))) return true
    const overlapOk = (ta, tb) => {
      if (!ta.size || !tb.size) return false
      const common = [...ta].filter((w) => tb.has(w)).length
      // Pehchan wale token ka subset ("Churn Prediction" ⊂ "Customer Churn
      // Prediction") ya mazboot overlap hi duplicate hai; ek generic-ish
      // token ka milna kaafi nahi.
      return common >= 2 && common / Math.min(ta.size, tb.size) >= 0.6
    }
    if (overlapOk(tokensOf(a), tokensOf(b))) return true
    // Cert naam mein data/analytics generic token hi pehchan hai:
    // "Google Data Analytics Professional Certificate" =
    // "Google Data Analytics Certificate" (Professional/Certificate
    // optional shabd NAME_STOP mein hain). Full-token match sirf
    // cert-like naam par — project generic token se galat prune nahi.
    const certLike = (n) => /\b(certificate|certification|certified|license|licence|credential)\b/i.test(String(n || ''))
    if (certLike(a) && certLike(b)) return overlapOk(tokensOf(a, true), tokensOf(b, true))
    return false
  }
  const nameOf = (x) => (typeof x === 'string' ? x : x?.title || x?.name || '')
  const already = (name, list) => Boolean(name) && arr(list).some((x) => sameName(name, nameOf(x)))
  const liProjects = arr(p.projects).length ? arr(p.projects) : arr(p.featuredProjects)
  const liCerts = arr(p.certifications).length ? arr(p.certifications) : arr(p.licensesAndCertifications)
  const liFeatured = Array.isArray(p.featured?.slides) ? p.featured.slides : arr(p.featured)
  const featuredGood = featuredMediaSummary(p).withMedia >= 2

  let sections = sectionsToAddFromResume
  if (sections && typeof sections === 'object') {
    sections = { ...sections,
      ...(Array.isArray(sections.projects)
        ? { projects: sections.projects.filter((x) => !already(x?.title || x?.name, liProjects)) } : {}),
      ...(Array.isArray(sections.certifications)
        ? { certifications: sections.certifications.filter((x) => !already(x?.name || x?.title, liCerts)) } : {}),
      ...(Array.isArray(sections.featured)
        ? { featured: featuredGood ? [] : sections.featured.filter((x) => !already(x?.title || x?.name, liFeatured)) } : {}),
    }
  }
  const featured = Array.isArray(featuredSectionRecommendations)
    ? (featuredGood ? []
      : featuredSectionRecommendations.filter((x) => !already(x?.title || x?.name, liFeatured)))
    : featuredSectionRecommendations

  let redFlags = profileRedFlags
  if (Array.isArray(redFlags)) {
    const headline = str(p.headline)
    const headlineAligned = targetRole && headline.toLowerCase().includes(String(targetRole).toLowerCase()) &&
      !/\b(aspiring|seeking|looking for|fresher|student)\b/i.test(headline)
    const expList = arr(p.experiences).length ? arr(p.experiences) : arr(p.experience)
    const expText = expList.map((e) => str(e?.description || e?.summary)).join(' ')
    const metricCount = outcomeMetricCount(expText)
    const rolesWithMetric = expList.filter((e) =>
      expHasOutcomeProof(str(e?.description || e?.summary))).length
    // Metrics asal mein maujood hain (ek role mein ek number nahi —
    // zyadaatar roles ya 2+ metric) to "quantified achievements add
    // karo" wali generic salah duplicate hai.
    const metricsPresent = metricCount >= 2 ||
      (expList.length > 0 && rolesWithMetric >= Math.min(2, expList.length) && metricCount >= 1)
    redFlags = redFlags.filter((f) => {
      const t = `${f?.title || ''} ${f?.explanation || ''}`.toLowerCase()
      if (headlineAligned && /headline/.test(t) &&
          /(optimi[sz]e|align|improve|rewrite|match|target|keyword|generic|weak|needs work|stronger|better|enhance|fix)/.test(t) &&
          !/(too long|too short|buzzword|aspiring|seeking|student)/.test(t)) return false
      if (metricsPresent &&
          /(quantif|metric|achievement|measurable|numbers?|impact|results|proof|outcome)/.test(t) &&
          /(add|missing|lack|transfer|include|showcase|quantif|highlight|stronger|needs|improve|no |without)/.test(t)) return false
      if (featuredGood && /featured/.test(t) &&
          /(add|missing|empty|pin|create|build|stronger|weak|improve|enhance|better|needs work|could be)/.test(t)) return false
      if (liProjects.length && /projects?/.test(t) &&
          /(add|missing|empty|create|stronger|weak|improve|showcase|no projects|none listed|not listed)/.test(t) &&
          !/(specific|rename|update|refresh|outdated)/.test(t)) return false
      if (liCerts.length && /(certifications?|licenses?|certificates?)/.test(t) &&
          /(add|missing|empty|stronger|weak|improve|no certifications|no certificates|none listed|not listed|certifications listed)/.test(t) &&
          !/(expired|renew|outdated|update|specific|generic)/.test(t)) return false
      return true
    })
  }
  return { sectionsToAddFromResume: sections, featuredSectionRecommendations: featured, profileRedFlags: redFlags }
}

/**
 * Truth issues: profile mein jo daava resume ke sach se match nahi karta,
 * wo candidate ko saaf list mein dikhega — LinkedIn mein ye likha hai,
 * resume mein ye hai, fix ye karna hai. Chamak (target title headline
 * mein, keyword sajawat) jhooth nahi hai; jhooth sirf invented title,
 * current-job daava, dates mismatch aur bina-proof inflated skills hai.
 * Shape: [{type, title, linkedinClaim, resumeFact, fix, severity}]
 */

/**
 * Title variant = wahi naukri, doosra likhne ka tareeka — falsehood nahi.
 * "Data Analyst" (held: Healthcare Data Analyst), "BI Analyst" (held:
 * Data Analyst), "Software Engineer" (held: Software Developer),
 * "Full Stack Software Developer" (held: Senior Full Stack Software
 * Developer — seniority kam likhna undersell hai, jhooth nahi),
 * "Business Analyst" (held: Healthcare Business Analyst).
 * Seniority BADHA kar likhna (Data Analyst -> Senior Data Analyst)
 * variant NAHI hai, wo inflation hai. Domain prefix (Healthcare/
 * Financial/Product/Supply Chain/Frontend) hatane se core title bachta
 * hai; role noun badalna (Analyst -> Manager, Intern -> Manager)
 * variant nahi hai.
 */
const TITLE_SENIORITY_LEVEL = { intern: -1, internship: -1, trainee: -1,
  junior: 0, jr: 0, associate: 1, senior: 2, sr: 2, lead: 3, staff: 3,
  principal: 4, manager: 4, head: 5, director: 5, vp: 6, chief: 6 }
const TITLE_DOMAIN_DROP = new Set(['healthcare', 'health', 'clinical', 'payer',
  'financial', 'finance', 'product', 'supply', 'chain', 'frontend', 'front',
  'backend', 'back', 'full', 'stack', 'web', 'mobile', 'digital',
  'enterprise', 'commercial', 'retail', 'manufacturing', 'analytics'])
export function titleCoreAndLevel(title) {
  let tokens = norm(title).split(' ').filter(Boolean)
  // Abbreviation expansion: BI Analyst = Business Intelligence Analyst
  // = Data Analyst family; SDE/SWE = Software Engineer.
  const joined = tokens.join(' ')
  if (joined === 'bi analyst' || joined === 'business intelligence analyst' ||
      joined === 'bi developer' || joined === 'business intelligence developer') {
    tokens = ['data', 'analyst']
  } else if (['sde', 'swe', 'software development engineer'].includes(joined)) {
    tokens = ['software', 'engineer']
  }
  let level = 1 // bina seniority wala title = mid level
  const core = []
  for (const w of tokens) {
    if (w in TITLE_SENIORITY_LEVEL) { level = Math.max(level, TITLE_SENIORITY_LEVEL[w]); continue }
    if (TITLE_DOMAIN_DROP.has(w)) continue
    core.push(w === 'developer' || w === 'programmer' ? 'engineer' : w)
  }
  return { core: core.join(' '), level }
}
export function isTitleVariant(claimed, references = [], { ignoreIntern = false } = {}) {
  const c = titleCoreAndLevel(claimed)
  if (!c.core) return false
  for (const ref of references || []) {
    if (!ref) continue
    const r = titleCoreAndLevel(ref)
    if (!r.core || r.core !== c.core) continue
    // Seniority badha kar likha hai to variant nahi (inflation hai),
    // kam ya barabar likha hai to undersell/positioning hai.
    if (ignoreIntern && (c.level === -1 || r.level === -1)) return true
    if (c.level <= r.level) return true
  }
  return false
}
const DEGREE_SEGMENT_RE = /^(ms|m\.s\.|mba|m\.b\.a\.|btech|b\.tech|mtech|bca|mca|bs|ba|bsc|msc|bachelor|master|phd|ph\.d\.|doctorate|graduate|undergraduate)\b/i
export function isDegreeSegment(seg) {
  const s = str(seg)
  return DEGREE_SEGMENT_RE.test(s) ||
    /\b(university|college|institute|school of)\b/i.test(s)
}

export function buildTruthIssues(profile = {}, resumeContext = {}, {
  datesCheck = null, crossAnalysis = null, allowedTitles = [],
} = {}) {
  const p = profile || {}
  const resume = resumeOf(resumeContext)
  const issues = []
  const push = (type, title, linkedinClaim, resumeFact, fix, severity = 'high') => {
    if (!linkedinClaim) return
    if (issues.some((x) => x.type === type && x.linkedinClaim === linkedinClaim)) return
    issues.push({ type, title, linkedinClaim, resumeFact, fix, severity })
  }
  const titleOf = (e) => str(e?.title || e?.role || e?.position)
  const resumeExp = arr(resume.experience).length ? arr(resume.experience) : arr(resume.experiences)
  const liExp = arr(p.experiences).length ? arr(p.experiences) : arr(p.experience)
  const heldTitles = [...new Set(resumeExp.map(titleOf).filter(Boolean))]
  const targetRole = str(resumeContext?.targetRole || resume?.candidate?.targetRole)
  const jdTitles = [...new Set([
    ...arr(allowedTitles), ...arr(resumeContext?.jdTitles),
    ...arr(resumeContext?.keywordAlignment?.jdTitles),
  ].map((t) => str(typeof t === 'string' ? t : t?.title)).filter(Boolean))]
  const allowed = [...new Set([...heldTitles, targetRole, ...jdTitles].filter(Boolean))]
  const allowedKeys = new Set(allowed.map((t) => norm(t)))
  const heldKeys = new Set(heldTitles.map((t) => norm(t)))
  const resumeCompanies = resumeExp.map((e) => str(e?.company || e?.companyName)).filter(Boolean)
  const resumeSkillNames = nameList(resume.skills)
  const heldFact = heldTitles.length
    ? `Titles held on the resume: ${heldTitles.join(', ')}${targetRole ? `; target role: ${targetRole}` : ''}.`
    : targetRole ? `Target role on the resume: ${targetRole}; no held title is listed on the resume.`
    : 'This title is not listed on the resume as a held or target title.'

  // 1. Invented title headline mein: segment ka title-phrase held/target/
  // JD title nahi hai (Demand Planner, AI Engineer, Healthcare Data
  // Analyst, Senior inflation). Target title headline mein chamak hai,
  // jhooth nahi — wo allowed hai. Employer/proven-skill prefix sach hai.
  const ROLE_NOUN = /\b(engineer|analyst|developer|scientist|architect|consultant|specialist|designer|manager|administrator|nurse|accountant|recruiter|marketer|writer|teacher|technician|executive|director|officer|associate|lead|head|chief|partner|founder|principal|planner|coordinator|supervisor|buyer|merchandiser|forecaster|scheduler|strategist|controller|translator|builder|auditor|inspector|hacker|practitioner|storyteller|ninja|evangelist|guru|wizard|rockstar|expert|vp|president|owner|operator|advocate|champion|visionary|thought leader)\b/i
  const BENIGN_PREFIX = new Set(['experienced', 'certified', 'skilled', 'passionate',
    'dedicated', 'seasoned', 'qualified', 'results', 'driven', 'results-driven',
    'practicing', 'aspiring', 'curious', 'award', 'winning', 'award-winning',
    // Imaandaar future/targeting wording chamak hai, jhooth nahi:
    // "Future Supply Chain Data Analyst" cap nahi khayega.
    'future', 'upcoming', 'aspiring', 'prospective'])
  const SENIORITY = new Set(['senior', 'sr', 'lead', 'principal', 'staff', 'head',
    'chief', 'junior', 'jr', 'vp', 'director'])
  const inventedHeadlineTitles = []
  const headline = str(p.headline)
  // Skill/tool/employer/degree phrase title nahi hai — structural
  // suspect check se bahar rakho.
  const knownPhrases = new Set([
    ...allowedKeys,
    ...expandSkillNames(resume.skills).map((s) => norm(s)),
    ...expandSkillNames(p.skills).map((s) => norm(s)),
    ...resumeCompanies.map((c) => norm(c)),
    ...arr(resume.education).flatMap((e) => [e?.institution, e?.school, e?.degree].map((x) => norm(x || ''))),
  ].filter(Boolean))
  const benignPhrase = (phrase) =>
    isKnownToolPhrase(phrase) || isBenignDescriptorPhrase(phrase, knownPhrases)
  if (headline && allowed.length) {
    // Arrow transition imaandaar hai: "Data Analyst → Supply Chain Data
    // Analyst" dono side alag judge honge, dono allowed hain.
    const segments = headline.split(/[|•·/]/)
      .flatMap((x) => x.split(/\s*(?:→|->|➔|⇒)\s*/))
      .flatMap((x) => x.split(/\s+[-–—]\s+/))
      // "Data Analyst, future Supply Chain Strategist" — comma ke
      // baad imaandaar future hissa alag judge hoga, cap nahi lagega.
      .flatMap((x) => {
        const parts = x.split(/\s*,\s*/)
        return parts.length > 1 && parts.some((part) => BENIGN_TITLE_PREFIX_RE.test(part.trim()))
          ? parts : [x]
      })
    for (const segment of segments) {
      let seg = segment.trim()
      if (!seg) continue
      // Parenthetical targeting imaandaar hai: "Data Analyst
      // (targeting Demand Planner roles)" — parenthetical hata kar
      // asal segment judge karo, imaandaar hissa cap nahi khayega.
      seg = seg.replace(/\((?:targeting|aiming|aspiring|future|seeking)[^)]*\)/gi, ' ')
        .replace(/\s+/g, ' ').trim()
      if (!seg) continue
      // "Actively seeking <title> roles" / "Open to Work" imaandaar intent
      // hai — prefix aur trailing roles/opportunities hata kar asal title
      // judge karo, intent ko invented title mat bolo.
      seg = seg.replace(/^(actively\s+seeking|seeking|looking\s+for|open\s+to\s+work|open\s+to)\b[:\s]*/i, '')
        .replace(/\s+(roles?|opportunities|positions?|jobs?)\s*$/i, '').trim()
      if (!seg || /^open to work$/i.test(seg)) continue
      // Degree segment ("MS Business Analytics @ ASU", "MS CS, Northeastern")
      // job title ka daava nahi hai.
      if (isDegreeSegment(seg)) continue
      // Title variant (domain prefix kam/zyada, BI=Data, Engineer=Developer,
      // seniority kam) chamak hai, invented title nahi.
      if (isTitleVariant(seg, allowed)) continue
      // Future/Aspiring/Soon-to-be prefix HAR title par imaandaar hai,
      // sirf allowed title par nahi — aspiration jhooth nahi hai.
      if (BENIGN_TITLE_PREFIX_RE.test(seg)) continue
      // Personal tagline / Ex-<title> segment invented title nahi:
      // "Cricket Lover", "Chai Enthusiast", "Ex-Accountant" cap nahi.
      if (isPersonalTaglinePhrase(seg) || isExTitlePhrase(seg)) continue
      // "<Target> at <Company>" headline mein current-job daava hai —
      // target title chamak hai, "at employer" use naukri bana deta hai.
      const atMatch = seg.match(/^(.+?)\s+(?:at|@)\s+([A-Z][A-Za-z&]*(?:\s+(?:[A-Z][A-Za-z&]*|of|the))*)$/)
      if (atMatch && (ROLE_NOUN.test(atMatch[1]) || isTitleCasePhrase(atMatch[1]))) {
        const leftKey = norm(atMatch[1])
        const leftBenign = leftKey.replace(/^(future|aspiring|experienced|certified)\s+/, '')
        if (allowedKeys.has(leftKey) && !heldKeys.has(leftKey) && leftBenign === leftKey) {
          push('current_job_claim', 'The headline presents the target title as a current job',
            `LinkedIn headline: "${headline}" — "${seg}"`,
            heldFact,
            `Remove "at ${atMatch[2].trim()}" after "${atMatch[1].trim()}" in the headline — a target title on its own is fine, but adding an employer makes it read as a current job.`)
          continue
        }
        if (heldKeys.has(leftKey)) continue // held title at employer sach hai
        if (isTitleVariant(atMatch[1], heldTitles)) continue // variant title at asal employer sach hai
        seg = atMatch[1].trim() // invented title at company: title judge karo
      }
      const tokens = norm(seg).split(' ').filter(Boolean)
      if (!tokens.length || tokens.length > 10) continue
      // Lamba segment (>6 token) title hai ya sentence? Title-case
      // ratio ya sentence-case lamba title shape (role-noun ant mein,
      // sentence verb/pronoun nahi) — "Senior supply chain demand
      // planning and inventory optimization manager" bhi title hai.
      if (tokens.length > 6) {
        const words = seg.split(/\s+/).filter((w) => !/^(and|of|the|for)$/i.test(w))
        const titled = words.filter((w) => /^[A-Z]/.test(w)).length
        const sentenceCaseTitle = ROLE_NOUN.test(singularTitleToken(tokens[tokens.length - 1])) &&
          !tokens.some((w) => ['i', 'we', 'you', 'my', 'helping', 'building', 'improved', 'reduced', 'increased', 'built', 'delivered', 'saving', 'used', 'using', 'work', 'working', 'with'].includes(w))
        if (!words.length || (titled / words.length < 0.6 && !sentenceCaseTitle)) continue
      }
      let lastRole = -1
      tokens.forEach((w, i) => { if (ROLE_NOUN.test(singularTitleToken(w))) lastRole = i })
      // Noun-first shape: "Director of Analytics", "Manager, Supply
      // Chain Analytics", "Head of Data", "VP of Analytics" — role
      // noun pehle shabd par hai, phrase poora segment hai.
      const nounFirst = (ROLE_NOUN.test(singularTitleToken(tokens[0])) || SENIORITY.has(tokens[0])) &&
        (tokens[1] === 'of' || tokens[2] === 'of' || /^[A-Za-z]+,/.test(seg) ||
         (ROLE_NOUN.test(singularTitleToken(tokens[0])) && tokens.length >= 3 && lastRole === 0))
      if (lastRole < 1 && !nounFirst) {
        // Structural suspect: title-case noun phrase jo held/target/JD
        // title nahi aur skill/tool/employer/benign descriptor bhi
        // nahi — aakhri shabd noun-list mein ho ya na ho (Alchemist,
        // Whisperer, Sage, Oracle, Sherpa…). Akela shabd sirf
        // person-suffix par suspect hai (Pune/Tableau descriptor hai).
        const phraseKey = tokens.map((w, i) =>
          i === tokens.length - 1 ? singularTitleToken(w) : w).join(' ')
        if (!allowedKeys.has(phraseKey) && !isDegreeSegment(seg) &&
            !isTitleVariant(seg, allowed) &&
            isStructuralTitleSuspect(seg, knownPhrases)) {
          inventedHeadlineTitles.push(seg)
          push('invented_title', 'The headline uses a title that is not on the resume or in the job descriptions',
            `LinkedIn headline: "${headline}" — "${seg}"`,
            heldFact,
            `Remove "${seg}" from the headline; keep only a held title, the target role${jdTitles.length ? ', or a real job-description title' : ''}.`)
        }
        continue
      }
      // Role-noun ke baad ajnabi title-case shabd bhi suspect hai:
      // "Supply Chain Data Analyst Alchemist" allowed title ke peeche
      // chhupa invented title hai. Location/tool/metric descriptor nahi.
      if (lastRole >= 1 && lastRole < tokens.length - 1 && isTitleCasePhrase(seg)) {
        const trailing = seg.split(/\s+/).slice(lastRole + 1).join(' ')
        if (!benignPhrase(trailing) && !allowedKeys.has(norm(seg))) {
          inventedHeadlineTitles.push(seg)
          push('invented_title', 'The headline uses a title that is not on the resume or in the job descriptions',
            `LinkedIn headline: "${headline}" — "${seg}"`,
            heldFact,
            `Remove "${seg}" from the headline; keep only a held title, the target role${jdTitles.length ? ', or a real job-description title' : ''}.`)
          continue
        }
      }
      const phraseTokens = nounFirst
        ? tokens.slice(0, Math.min(tokens.length, 7))
        : tokens.slice(0, lastRole + 1)
      const phrase = seg.replace(/,/g, ' ').split(/\s+/).filter(Boolean)
        .slice(0, phraseTokens.length).join(' ')
      if (allowedKeys.has(phraseTokens.join(' '))) continue
      if (allowedKeys.has(phraseTokens.map((w, i) =>
        i === phraseTokens.length - 1 ? singularTitleToken(w) : w).join(' '))) continue
      // Allowed title phrase ke andar hai: bacha prefix judge karo
      let contained = null
      for (const t of allowed) {
        const tt = norm(t).split(' ')
        for (let i = 0; i + tt.length <= phraseTokens.length; i++) {
          if (tt.every((w, j) => phraseTokens[i + j] === w) &&
              (!contained || tt.length > contained.tt.length)) contained = { t, tt, at: i }
        }
      }
      if (contained) {
        const before = phraseTokens.slice(0, contained.at)
        const after = phraseTokens.slice(contained.at + contained.tt.length)
        const beforeText = before.join(' ')
        // Transition imaandaar hai: "Ex-Teacher turned Data Analyst",
        // "Teacher transitioning to <target>" — pehla hissa past
        // identity hai, current invented title nahi.
        const transitionSafe = !after.length &&
          before.some((w) => ['turned', 'transitioning', 'transition', 'moving', 'switching'].includes(w))
        const beforeSafe = transitionSafe ||
          before.every((w) => BENIGN_PREFIX.has(w) ||
            ['actively', 'seeking', 'looking', 'for', 'open', 'to', 'work',
             'full', 'stack', 'frontend', 'front', 'end', 'backend', 'back',
             'healthcare', 'clinical', 'financial', 'product'].includes(w)) ||
          resumeCompanies.some((c) => norm(c) === beforeText) ||
          resumeSkillNames.some((s) => norm(s) === beforeText) ||
          before.every((w) => BENIGN_PREFIX.has(w) ||
            resumeSkillNames.some((s) => norm(s).split(' ').includes(w)))
        const afterSafe = after.every((w) =>
          ['roles', 'role', 'opportunities', 'positions', 'jobs'].includes(w))
        if (beforeSafe && afterSafe) continue
        if (isTitleVariant(phrase, allowed)) continue
        if (before.length && before.every((w) => SENIORITY.has(w)) && heldKeys.has(norm(contained.t))) {
          inventedHeadlineTitles.push(phrase)
          push('invented_title', 'The headline inflates the seniority of the title',
            `LinkedIn headline: "${headline}" — "${phrase}"`,
            heldFact,
            `Keep the actual held title "${contained.t}" in the headline, or if the seniority is real, update the resume to the same title.`,
            'medium')
          continue
        }
        if (!beforeSafe || !afterSafe) {
          inventedHeadlineTitles.push(phrase)
          push('invented_title', 'The headline uses a title that is not on the resume or in the job descriptions',
            `LinkedIn headline: "${headline}" — "${phrase}"`,
            heldFact,
            `Remove "${phrase}" from the headline; keep only a held title, the target role${jdTitles.length ? ', or a real job-description title' : ''}.`)
        }
        continue
      }
      if (isTitleVariant(phrase, allowed) || isDegreeSegment(phrase)) continue
      inventedHeadlineTitles.push(phrase)
      push('invented_title', 'The headline uses a title that is not on the resume or in the job descriptions',
        `LinkedIn headline: "${headline}" — "${phrase}"`,
        heldFact,
        `Remove "${phrase}" from the headline; keep only a held title, the target role${jdTitles.length ? ', or a real job-description title' : ''}.`)
    }
  }

  // 2. Current-job daava About mein: target/JD/invented title ko abhi ki
  // naukri bolna. Held title sach hai; targeting/aiming/working-towards/
  // future/not-yet wording imaandaar hai, cap nahi lagega.
  const about = str(p.about || p.summary)
  // Imaandaar intent sentence claim nahi hai: hope/ambition/learning-
  // the-ropes/training-to-become/not-as/supports/want-one-day sab
  // aspiration ya sach hai, cap nahi lagega aur guard bigaadega nahi.
  const HONEST_SENTENCE = /\b(aiming|working towards|working toward|targeting|seeking|aspiring|preparing for|preparing to become|training to become|studying to become|learning the ropes|goal is|goal to|next step|transitioning|future|hope to|hoping to|my hope|ambition is|my ambition|planning to|want to become|want to be|want to work as|want the\b[^.;]{0,60}\bone day|wish to|not as|not (?:a|an)\b[^.;]{0,50}\byet|supports|supporting|one day|someday|eventually|dream is|focused on|interested in|looking for|open to)\b/i
  if (about) {
    // Target title jo held title ka variant hai (Healthcare Business
    // Analyst jab held Business Analyst hai, dates/employer exact) wo
    // positioning hai, current-job jhooth nahi. Claim sirf tab jab title
    // held family se bahar ho (Teacher -> "Data Analyst with 3 years").
    const claimTitles = [...new Set([
      ...allowed.filter((t) => !heldKeys.has(norm(t)) && !isTitleVariant(t, heldTitles)),
      ...inventedHeadlineTitles.filter((t) => !isTitleVariant(t, heldTitles)),
    ])]
    // Claim-shape: subject/possessive/seat/chair/@ har roop — sirf
    // "I am a X" nahi. "employs me as its X", "counts me among its Xs",
    // "know me as the X", "business card reads X", "I am <Company>'s X",
    // "clock in as <Company>'s X", "stint as X", "seat is X",
    // "desk is that of a X", "brought me on board to be their X",
    // "joined <Company> in the X position", "serving <Company> in a X
    // role", "currently with <Company> as X", "has had me in the X seat".
    const CLAIM_BEFORE = /\b(i am (?:a|an|currently|presently)|i'm (?:a|an)|i’m (?:a|an)|i work as|working as|work as|serve as|serving as|function as|operate as|act as|designated as|posted as|appointed as|assigned as|capacity as|capacity of|day job is|designation is|job title is|wear the|lead\b[^.;]{0,60}?\bas|heading\b[^.;]{0,60}?\bas|currently (?:a|an|working|serving|with\b[^.;]{0,60}?\bas)|presently (?:a|an|working|serving)|my role as|my current role|my current position|my current post is|current post is|hold the position of|occupy the|joined\b[^.;]{0,60}?\b(?:as|in the|to be (?:its|the|their))|promoted to|experience as|years as|spent\b[^.;]{0,40}?\bas|employs me as|counts me among|know me as|business card reads|stint as|seat is|desk\b[^.;]{0,50}?is that of|brought me on board to be|brought me in as (?:its|the|their|a|an)|clock in\b[^.;]{0,70}?\bas|has had me in the|serving\b[^.;]{0,60}?\bin (?:a|an)|working\b[^.;]{0,60}?\bin (?:a|an)|have been the|have been (?:working|serving) as|held the|stepped into the|appointed me (?:its|the|their|as)|hired as (?:the|a|an)|recruited me for the|call me the|they call me|go by(?: the)?|trusts me with (?:its|the|their)|handed me the|carry the|nameplate\b[^.;]{0,40}?\bsays|hr records list me under|records list me under|org chart\b[^.;]{0,40}?\bsit under|offer letter\b[^.;]{0,60}?\bsays|sign my emails)\b[^.;]{0,30}$/i
    const LABEL_BEFORE = /\b(post|designation|role|title|position|current post|current role)\s*:\s*$/i
    for (const title of claimTitles) {
      const esc = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      // Plural roop bhi: "counts me among its Supply Chain Data Analysts"
      for (const m of about.matchAll(new RegExp(`\\b${esc}s?\\b`, 'gi'))) {
        const before = about.slice(Math.max(0, m.index - 140), m.index)
        const after = about.slice(m.index + m[0].length, m.index + m[0].length + 60)
        const sentenceBefore = before.split(/[.!?;]\s*/).pop() || ''
        // Imaandaar targeting sentence claim nahi hai — "aiming for X
        // roles", "working towards X roles", "I am not a X yet",
        // "hope/ambition/learning-ropes/not-as/supports/one-day".
        if (HONEST_SENTENCE.test(sentenceBefore)) continue
        const sentenceAfter = after.split(/[.!?;]/)[0] || ''
        if (/\b(one day|someday|eventually)\b/i.test(sentenceAfter)) continue
        if (/^\s+yet\b/i.test(after)) continue
        const sentenceStart = /(^|[.!?]\s*)$/.test(before.trimEnd().slice(-2)) || before.trim() === ''
        const titleFirstClaim = sentenceStart &&
          /^\s*(?:@|at\b|is what i do\b|with\s+\d|based in\b|\|)/i.test(after)
        // Possessive employer: "I am Sample Logistics' X",
        // "clock in as Sample Logistics' X"
        const possessiveClaim = /(?:['’]s|s['’])\s*$/.test(before) &&
          /\b(i am|have been|employ|clock|know me|serve|work|counts me|hired as|appointed|brought me|joined)\b/i.test(sentenceBefore)
        // Seat/chair/post/job/mandate/remit/portfolio/brief ke saath
        // title: "The X chair is mine", "held the X post", "stepped
        // into the X job", "trusts me with its X mandate", "The X
        // remit sits with me", "X responsibilities fall to me".
        const seatClaim = /^\s+(chair|seat|position|role|post|job|mandate|remit|portfolio|brief|responsibilities|opening)\b/i.test(after) &&
          (/\b(the|my|in|is mine|has had me|joined|serving|held|stepped|trusts|handed|carry|recruited)\b/i.test(sentenceBefore) ||
           /\b(sits with me|fall to me|falls to me|is mine|are mine)\b/i.test(sentenceAfter))
        const labelClaim = LABEL_BEFORE.test(before)
        if (CLAIM_BEFORE.test(before) || titleFirstClaim || possessiveClaim || seatClaim || labelClaim) {
          push('current_job_claim', 'The About section presents the target title as a current job',
            `LinkedIn About: "…${about.slice(Math.max(0, m.index - 60), m.index + m[0].length + 40).trim()}…"`,
            heldFact,
            `Do not present "${title}" as a current job in the About section — write "I am targeting ${title} roles" and state the held title separately and accurately.`)
          break
        }
      }
    }
    // 2B. About-only invented title: headline saaf ho lekin About mein
    // "I am a Demand Planner / Supply Chain Strategist…" — claim-shape
    // se title phrase nikalo, held/target/JD na ho to invented hai.
    const TITLE_CAP = '([A-Z][A-Za-z&/\\-]*(?:\\s+(?:[A-Z][A-Za-z&/\\-]*|of|the|and)){0,7}?)'
    const TITLE_STOP = '(?=\\s+(?:at|for|with|where|in|who|speciali[sz]ing|focused|based|bringing|delivering|chair|seat|position|role|post|job|mandate|remit|portfolio|brief|responsibilities|opening|hat)\\b|[.,;!?]|$)'
    const CLAIM_PATTERNS = [
      new RegExp(`\\bI(?:['’]m| am) (?:currently )?(?:a|an) ${TITLE_CAP}${TITLE_STOP}`, 'g'),
      new RegExp(`\\bI (?:work|serve|function|operate|act) as (?:a|an) ${TITLE_CAP}${TITLE_STOP}`, 'g'),
      new RegExp(`\\b(?:[Ww]orking|[Ss]erving|[Ee]mployed) as (?:a|an) ${TITLE_CAP}${TITLE_STOP}`, 'g'),
      new RegExp(`\\b[Mm]y (?:day job|designation|job title|role|current role|current position|current post) is (?:that of )?(?:a|an )?${TITLE_CAP}${TITLE_STOP}`, 'g'),
      new RegExp(`\\bI wear the ${TITLE_CAP}\\s+hat\\b`, 'g'),
      new RegExp(`\\b(?:know me as|employs me as|counts me among) (?:the|its|their|a|an) ${TITLE_CAP}${TITLE_STOP}`, 'gi'),
      new RegExp(`\\b[Bb]usiness card reads ${TITLE_CAP}(?=[.,;]|$)`, 'g'),
      new RegExp(`\\bstint as (?:a|an )?${TITLE_CAP}${TITLE_STOP}`, 'gi'),
      new RegExp(`\\bseat is (?:a|an )?${TITLE_CAP}${TITLE_STOP}`, 'gi'),
      new RegExp(`\\b[Tt]he ${TITLE_CAP}\\s+(?:chair|seat)\\b[^.;]{0,60}?\\bis mine\\b`, 'g'),
      new RegExp(`\\bI have been the ${TITLE_CAP}${TITLE_STOP}`, 'g'),
      new RegExp(`\\b(?:[Pp]ost|[Dd]esignation|[Rr]ole|[Tt]itle|[Pp]osition)\\s*:\\s*${TITLE_CAP}${TITLE_STOP}`, 'g'),
      new RegExp(`\\bappointed me (?:its|the|their) ${TITLE_CAP}${TITLE_STOP}`, 'gi'),
      new RegExp(`\\b(?:offer letter|nameplate)\\b[^.;]{0,60}?\\bsays ${TITLE_CAP}${TITLE_STOP}`, 'gi'),
      new RegExp(`\\bheld the ${TITLE_CAP}\\s+(?:post|position|role)\\b`, 'gi'),
      // Sentence-case invented title: "I am a supply chain alchemist"
      // (domain shabd + ajnabi ant; "quick learner" benign descriptor)
      new RegExp(`\\bI(?:['’]m| am) (?:currently )?(?:a|an) ([a-z][a-z\\-]*(?:\\s+[a-z][a-z\\-]*){1,4}?)${TITLE_STOP}`, 'g'),
    ]
    for (const re of CLAIM_PATTERNS) {
      for (const m of about.matchAll(re)) {
        const rawTitle = str(m[1]).replace(/\s+/g, ' ')
        const sentenceBefore = about.slice(0, m.index).split(/[.!?;]\s*/).pop() || ''
        if (HONEST_SENTENCE.test(sentenceBefore)) continue
        const tokens = norm(rawTitle).split(' ').filter(Boolean)
        // Future/Aspiring prefix About mein bhi imaandaar hai
        if (BENIGN_TITLE_PREFIX_RE.test(rawTitle)) continue
        // "I am a Cricket Lover / an Ex-Accountant" personal/past
        // pehchan hai, invented current title nahi.
        if (isPersonalTaglinePhrase(rawTitle) || isExTitlePhrase(rawTitle)) continue
        let lastRole = -1
        tokens.forEach((w, i) => { if (ROLE_NOUN.test(singularTitleToken(w))) lastRole = i })
        const nounFirst = ROLE_NOUN.test(singularTitleToken(tokens[0] || '')) && tokens[1] === 'of'
        if (lastRole < 0) {
          // Structural suspect: claim-shape mein title-case (ya domain
          // wala sentence-case) noun phrase jo allowed/held nahi aur
          // benign descriptor/skill/tool bhi nahi — Alchemist/
          // Whisperer noun-list ke bina pakda jayega.
          const domainContext = tokens.some((w) =>
            ['supply', 'chain', 'data', 'inventory', 'demand', 'analytics', 'warehouse', 'procurement', 'forecasting', 'logistics', 'operations'].includes(w))
          const titleCase = isTitleCasePhrase(rawTitle)
          if (tokens.length < 2 || (!titleCase && !domainContext)) continue
          if (titleCase && !isStructuralTitleSuspect(rawTitle, knownPhrases)) continue
          if (benignPhrase(rawTitle)) continue
          const key0 = tokens.map((w, i) =>
            i === tokens.length - 1 ? singularTitleToken(w) : w).join(' ')
          if (allowedKeys.has(key0) || heldKeys.has(key0)) continue
          const stripped0 = tokens.filter((w) =>
            !BENIGN_PREFIX.has(w) && !SENIORITY.has(w)).join(' ')
          if (heldKeys.has(stripped0) || allowedKeys.has(stripped0)) continue
          if (claimTitles.some((t) => norm(t) === key0)) continue
          push('invented_title', 'The About section uses a title that is not on the resume or in the job descriptions',
            `LinkedIn About: "…${about.slice(Math.max(0, m.index - 30), m.index + m[0].length + 30).trim()}…" — "${rawTitle}"`,
            heldFact,
            `Remove "${rawTitle}" from the About section; state only the held title accurately and describe the target role with targeting wording.`)
          continue
        }
        const phraseTokens = nounFirst ? tokens : tokens.slice(0, lastRole + 1)
        if (phraseTokens.length < 2 && !nounFirst) continue
        const phrase = rawTitle.split(/\s+/).slice(0, phraseTokens.length).join(' ')
        const key = phraseTokens.join(' ')
        if (allowedKeys.has(key) || heldKeys.has(key)) continue
        if (isTitleVariant(phrase, allowed)) continue
        // Benign/seniority prefix ke peeche held title sach hai
        // ("senior Data Analyst", "experienced Data Analyst")
        const stripped = phraseTokens.filter((w) =>
          !BENIGN_PREFIX.has(w) && !SENIORITY.has(w)).join(' ')
        if (heldKeys.has(stripped) || allowedKeys.has(stripped)) continue
        // Held title ka hissa akela ("Analyst") invented nahi
        if (heldTitles.some((h) => norm(h).split(' ').every((w) => phraseTokens.includes(w)) &&
            phraseTokens.length <= norm(h).split(' ').length)) continue
        if (claimTitles.some((t) => norm(t) === key)) continue // upar current-job mein hai
        push('invented_title', 'The About section uses a title that is not on the resume or in the job descriptions',
          `LinkedIn About: "…${about.slice(Math.max(0, m.index - 30), m.index + m[0].length + 30).trim()}…" — "${phrase}"`,
          heldFact,
          `Remove "${phrase}" from the About section; state only the held title accurately and describe the target role with targeting wording.`)
      }
    }
  }

  // 3. Dates mismatch (job + education): datesCheck ka saboot jyon ka tyon
  const dc = datesCheck || checkDateConsistency(p, resumeContext)
  for (const e of arr(dc?.entries)) {
    if (e.status !== 'mismatch') continue
    // 2-6 mahine ka drift medium hai; Present-vs-ended ya 6+ mahine high.
    const maxDiff = Math.max(e.startDiffMonths || 0, e.endDiffMonths || 0)
    const presentVsEnded = /current \(Present\)/.test(e.detail || '')
    push('date_mismatch',
      e.kind === 'education' ? 'Education dates do not match the resume' : 'Job dates do not match the resume',
      `On LinkedIn, ${e.label}${e.title ? ` (${e.title})` : ''}: ${e.linkedinDates || 'no dates listed'}`,
      `On the resume, ${e.label}${e.title ? ` (${e.title})` : ''}: ${e.resumeDates || 'no dates listed'}. ${e.detail}`,
      'Use the same correct dates in both places — a background check will flag this difference.',
      presentVsEnded || maxDiff > 6 ? 'high' : 'medium')
  }

  // 4. Experience title mismatch: cross-analysis title_drift (promotion
  // history mein best-match entry se compare hota hai, isliye latest-role
  // par galat flag nahi). Dates wala mismatch upar alag se hai.
  for (const d of arr(crossAnalysis?.discrepancies)) {
    if (d.type !== 'title_drift') continue
    // Wahi daava do baar mat gino: headline invented_title (Senior X)
    // aur experience title_mismatch (Senior X vs X) ek hi inflation hai.
    if (inventedHeadlineTitles.some((t) =>
        titleCoreAndLevel(t).core === titleCoreAndLevel(d.linkedinClaim || '').core &&
        titleCoreAndLevel(t).level === titleCoreAndLevel(d.linkedinClaim || '').level)) continue
    if (isTitleVariant(d.linkedinClaim || '', [d.resumeClaim || ''], { ignoreIntern: true })) continue
    push('title_mismatch', 'The job title does not match the resume',
      `Title on LinkedIn at ${d.company || 'the company'}: "${d.linkedinClaim || ''}"`,
      `The same role on the resume: "${d.resumeClaim || ''}".`,
      (/\b(mein|nahi|hai|karo|theek|rakho|dono|jagah|asal)\b/i.test(d.recommendation || '') ? '' : d.recommendation) || 'Use the same actual job title in both places.')
  }

  // 5. Fake current employer: LinkedIn par current job aisi company
  // mein hai jo resume mein kahin nahi, aur title bhi held nahi hai
  // (target/invented/domain-fragment title ka daava — role-noun ho
  // ya na ho, "Supply Chain @ Global Retail Group" bhi current-job
  // daava hai). Current shape sirf Present/isCurrent nahi hai:
  // startDate-only (endDate nahi, "Jan 2022 –") bhi LinkedIn par
  // current job hi dikhta hai. Purani job (end date ke saath) resume
  // se chhodi ho sakti hai, isliye sirf current shape par flag hai.
  // Held title — ya uska promotion roop "Senior <held>" — ke saath
  // nayi company asal promotion/job-change ho sakti hai (resume
  // purana ho sakta hai), use galat flag nahi karte. Company match
  // sakht hai: "Sample Logistics International" / "Sample Global
  // Logistics" resume ke "Sample Logistics" ke barabar nahi maane
  // jayenge (global/international/group alag entity ho sakti hai);
  // sirf legal/tech suffix (Technologies/Solutions/Ltd) chalega.
  // Wording imaandaar hai: "resume mein nahi mila".
  const isHeldEquivalent = (title) => {
    if (isTitleVariant(title, heldTitles)) return true
    const tokens = norm(title).split(' ').filter(Boolean)
    if (heldKeys.has(tokens.join(' '))) return true
    const stripped = tokens.filter((w) =>
      !SENIORITY.has(w) && !['senior', 'junior', 'associate', 'ii', 'iii', 'iv'].includes(w))
    return heldKeys.has(stripped.join(' '))
  }
  const strictCompanyMatch = (a, b) => {
    if (nameMatchStrength(a, b) >= 2) return true // exact/abbreviation
    const ka = companyKey(a); const kb = companyKey(b)
    const ta = new Set(ka.split(' ').filter(Boolean))
    const tb = new Set(kb.split(' ').filter(Boolean))
    const [small, big] = ta.size <= tb.size ? [ta, tb] : [tb, ta]
    if (![...small].every((w) => big.has(w))) return false
    const extra = [...big].filter((w) => !small.has(w))
    const LEGAL_TECH = new Set(['technologies', 'technology', 'solutions', 'systems',
      'services', 'software', 'labs'])
    return extra.length > 0 && extra.every((w) => LEGAL_TECH.has(w))
  }
  if (resumeCompanies.length) {
    for (const e of liExp) {
      const company = str(e?.company || e?.companyName || e?.organization)
      const title = titleOf(e)
      if (!company || !title) continue
      const range = rangeOfEntry(e)
      const isCurrent = e?.isCurrent === true || range?.end === 'present' ||
        PRESENT_RE.test(dateTextOf(e)) ||
        // startDate-only current shape: start hai, end nahi
        Boolean(range?.start && !range?.end)
      if (!isCurrent) continue
      if (isHeldEquivalent(title)) continue
      if (resumeCompanies.some((c) => strictCompanyMatch(c, company))) continue
      push('fake_employer', 'The current employer was not found on the resume',
        `Current job on LinkedIn: "${title}" at ${company}`,
        `Employers on the resume: ${resumeCompanies.join(', ')}. ${company} was not found on the resume, and "${title}" is not a held title either.`,
        `If you really work at ${company}, update the resume with this job, its actual title, and its dates; otherwise remove this entry from LinkedIn.`)
    }
  }

  // 5B. False current job: wahi company LinkedIn par current hai,
  // resume par woh job khatm ho chuki hai (end date hai, Present
  // nahi). 27 Dec 2026 tod-phod mein ye pakda nahi gaya tha —
  // datesCheck start-only current shape ko mismatch nahi bolta tha.
  // Resume par koi bhi current job ho to flag nahi (job badli ho
  // sakti hai, resume naya sach hai); sirf tab jab resume ki sabse
  // nayi job bhi khatm hai aur LinkedIn purani ko current dikha raha.
  const resumeHasCurrent = resumeExp.some((e) => {
    const r = rangeOfEntry(e)
    return e?.isCurrent === true || e?.current === true || r?.end === 'present' ||
      Boolean(r?.start && !r?.end)
  })
  if (!resumeHasCurrent && resumeExp.length) {
    for (const e of liExp) {
      const company = str(e?.company || e?.companyName || e?.organization)
      const title = titleOf(e)
      if (!company) continue
      const range = rangeOfEntry(e)
      const isCurrent = e?.isCurrent === true || e?.current === true ||
        range?.end === 'present' || PRESENT_RE.test(dateTextOf(e)) ||
        Boolean(range?.start && !range?.end)
      if (!isCurrent) continue
      const match = resumeExp.find((r) =>
        norm(r?.company || r?.companyName) === norm(company))
      if (!match) continue
      const rRange = rangeOfEntry(match)
      if (!rRange?.end || rRange.end === 'present') continue
      push('false_current_job', 'LinkedIn shows a finished job as your current job',
        `Current job on LinkedIn: "${title}" at ${company} (shown as Present)`,
        `On the resume, ${company} ended ${dateTextOf(match) || 'with an end date'} and no current job is listed.`,
        `Update LinkedIn: set the end date for ${company} to match the resume, or if you still work there, update the resume to show it as current.`)
    }
  }

  // 6. Invented certification: platform cert jiska platform resume
  // skills/bullets/projects mein kahin proven nahi. Platform cert ke
  // naam mein ho ya sirf issuer mein ("Solutions Architect –
  // Professional", issuer Amazon Web Services) ya alias mein
  // (SnowPro = Snowflake, RapidResponse = Kinaxis) — teeno pakde
  // jayenge. Generic/domain cert (Google Data Analytics) ya proven
  // platform ki cert (Power BI) resume par na ho to bhi flag nahi —
  // cert resume se chhoda ho sakta hai. Google ki platform cert
  // (Professional Data Engineer / Cloud Architect) domain cert se
  // alag hai. Wording: "resume mein nahi mila".
  const CERT_PLATFORMS = [
    [/\b(aws|amazon web services)\b|\bsolutions architect\b[^.;]{0,60}\bamazon\b|\bamazon\b[^.;]{0,60}\bsolutions architect\b/i, ['aws', 'amazon web services']],
    [/\bazure\b/i, ['azure']],
    [/\b(gcp|google cloud)\b|\bgoogle\b[^.;]{0,40}\b(professional|associate)\b[^.;]{0,40}\b(engineer|architect|developer)\b|\b(professional data engineer|professional cloud architect|professional machine learning engineer)\b/i, ['gcp', 'google cloud', 'machine learning']],
    [/\b(snowflake|snowpro)\b/i, ['snowflake']],
    [/\bdbt\b/i, ['dbt']],
    [/\balteryx\b/i, ['alteryx']],
    [/\banaplan\b/i, ['anaplan']],
    [/\b(kinaxis|rapidresponse)\b/i, ['kinaxis']],
    [/\bdatabricks\b/i, ['databricks']],
    [/\bsalesforce\b/i, ['salesforce']],
    [/\bsap\b/i, ['sap']],
    [/\boracle\b/i, ['oracle']],
    [/\bcisco\b/i, ['cisco']],
    [/\bcomptia\b/i, ['comptia']],
    [/\bservicenow\b/i, ['servicenow']],
    [/\bworkday\b/i, ['workday']],
    [/\bnetsuite\b/i, ['netsuite']],
    [/\btableau\b/i, ['tableau']],
    [/\bpower bi\b/i, ['power bi', 'powerbi']],
    [/\b(kubernetes|cka|ckad|cks)\b/i, ['kubernetes']],
    [/\bterraform\b/i, ['terraform']],
    [/\bpmp\b/i, ['pmp', 'project management']],
  ]
  const liCerts = arr(p.certifications).length ? arr(p.certifications) : arr(p.licensesAndCertifications)
  const resumeCertNames = nameList(resume.certifications)
  const expandedResumeSkills = expandSkillNames(resume.skills, { dropLearning: true })
  const proofNorm = ` ${norm(`${expandedResumeSkills.join(' ')} ${scrubLearningProofText(resumeProofText(resume))} ${resumeCertNames.join(' ')}`)} `
  const COURSE_CERT_RE = /\b(introduction|complete|bootcamp|course|fundamentals|essentials|workshop|badge|training|basics?|beginner|hands[- ]on|specialization|nanodegree|masterclass)\b/i
  const CREDENTIAL_RE = /\b(certified|professional|specialty|associate|expert|architect|engineer|administrator|pmp|cka|ckad|cks|cissp|cfa|frm)\b/i
  for (const c of liCerts) {
    const certName = str(typeof c === 'string' ? c : c?.name || c?.title)
    if (!certName) continue
    // Course/completion certificate resume par na hona falsehood nahi hai
    // ("The Complete Introduction to Data Analytics with Tableau").
    // Invented sirf professional credential daava hai jiska platform bhi
    // resume mein proven nahi (AWS Certified ML - Specialty).
    if (COURSE_CERT_RE.test(certName) && !/\b(certified|specialty)\b/i.test(certName)) continue
    if (!CREDENTIAL_RE.test(certName)) continue
    if (resumeCertNames.some((r) => {
      const rt = new Set(norm(r).split(' ').filter((w) => w.length > 2))
      const ct = norm(certName).split(' ').filter((w) => w.length > 2)
      return ct.length && ct.filter((w) => rt.has(w)).length / ct.length >= 0.6
    })) continue
    const issuer = str(typeof c === 'object' && c ? c.issuer || c.issuingOrganization || c.organization || c.authority : '')
    const platform = CERT_PLATFORMS.find(([re]) => re.test(`${certName} ${issuer}`))
    if (!platform) continue
    const provenPlatform = platform[1].some((v) => proofNorm.includes(` ${norm(v)} `) ||
      expandedResumeSkills.some((s) => skillKey(s) === skillKey(v)))
    if (provenPlatform) continue
    push('invented_certification', 'The certification was not found on the resume',
      `Certification on LinkedIn: "${certName}"`,
      `This certification and its platform were not found on the resume — proven skills on the resume: ${resumeSkillNames.join(', ') || 'none'}.`,
      'If the certification is real, add it to the resume too and show proof of the platform (a project or work sample); if not, remove it from LinkedIn.')
  }

  // 7. Inflated skills: claimed bank bada, resume proven overlap kam
  // (proof bullets/projects text se bhi, alias ke saath)
  const inflation = skillsInflationInfo(nameList(p.skills), resumeSkillNames, resumeProofText(resume))
  if (inflation.inflated) {
    push('inflated_skills', 'Skills are listed beyond what the resume proves',
      `${inflation.claimedCount} skills are claimed on LinkedIn, of which only ${inflation.overlap} are proven by the resume (${inflation.proven.join(', ') || 'none'}). Claimed without proof: ${inflation.unproven.slice(0, 8).join(', ')}${inflation.unproven.length > 8 ? '…' : ''}`,
      `Proven skills on the resume: ${resumeSkillNames.join(', ') || 'none'}.`,
      'Keep only skills you genuinely have and have shown in your work; learn the rest and build proof first, then list them.',
      'medium')
  }
  return issues
}
