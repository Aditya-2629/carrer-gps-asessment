/**
 * LinkedIn Sections Checklist + Dates Consistency (deterministic, 0 LLM).
 *
 * A clean view in one place: which section is built, which is weak/empty,
 * and which has no data at all (not_assessed — honest, no guessing).
 * Whether a featured item has a real file/link/media or only a title — that too is checked.
 * Dates: LinkedIn job/education dates vs resume dates, matching company/degree
 * and flagging start/end differences; match = ok, no data = not_assessed.
 */

const arr = (v) => (Array.isArray(v) ? v : [])
// Round64: array/object garbage String() se asal metric/skill fake na kare (asal number saal jaisa chale)
const str = (v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '')
const norm = (v) => str(v).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const normKey = (v) => norm(v).replace(/\s+/g, '')

// The scraper shape keeps changing (imageUrl/postUrl/thumbnailUrl/articleUrl…)
// — recognize media by the key-name pattern, not a fixed list. A link
// is sometimes inside the description text (no url field at all) — extract the
// real URL from there too, otherwise a strong profile will get a false fail.
const MEDIA_KEY_RE = /(url|link|href|media|image|thumbnail|video|document|file|attachment|slides|preview|cover)/i
const TEXT_KEY_RE = /^(description|summary|text|caption|subtitle|details)$/i
const URL_RE = /^(https?:\/\/|www\.)[^\s]+$/i
const EMBEDDED_URL_RE = /(?:https?:\/\/|www\.)[^\s<>"')\]]+/gi

/** The real media/link URLs inside an item (in the media field or description). */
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

/** Does a featured/experience item have a real file/link/media or only a title? */
export function itemHasMedia(item) {
  return mediaUrlsOf(item).length > 0
}

function normalizeUrlKey(u) {
  try {
    const url = new URL(/^www\./i.test(u) ? `https://${u}` : u)
    const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '')
    // Two URL forms of the same YouTube video (watch?v= / youtu.be/ / shorts/)
    // are one and the same proof — canonicalize on the video id.
    if (host === 'youtu.be') return `youtube:${url.pathname.split('/').filter(Boolean)[0] || ''}`
    if (host.endsWith('youtube.com')) {
      const vid = url.searchParams.get('v') ||
        (url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/) || [])[1]
      if (vid) return `youtube:${vid}`
    }
    // Repo root + the same repo's README is one and the same proof — pinning twice
    // does not make two separate case studies.
    const segs = url.pathname.split('/').filter(Boolean)
    if (['github.com', 'gitlab.com', 'bitbucket.org'].includes(host) && segs.length >= 2) {
      const rest = segs.slice(2).map((x) => x.toLowerCase())
      const isReadme = rest.length === 0 ||
        (rest.length === 1 && /^readme(\..+)?$/.test(rest[0])) ||
        (rest.some((x) => ['blob', 'tree', 'raw'].includes(x)) && /^readme(\..+)?$/.test(rest[rest.length - 1]))
      if (isReadme) return `${host}/${segs[0].toLowerCase()}/${segs[1].toLowerCase()}`
    }
    // A query-param variant is one and the same proof: changing a Tableau viz's :language /
    // :display_count and pinning twice is not two proofs. Only
    // identity params (v/id/p/post/article) will remain; the rest display/
    // tracking params are outside the dedupe key.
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
// A profile/homepage URL is not featured proof: a LinkedIn/GitHub/Medium
// profile, blog or site homepage (root path) — only a specific case study,
// repo, article or video is proof. A GitHub repo (user/repo) is proof,
// a GitHub profile (only the user) is not.
export function isProofUrl(u) {
  try {
    const url = new URL(/^www\./i.test(u) ? `https://${u}` : u)
    const host = url.hostname.toLowerCase().replace(/^www\./, '')
    const segments = url.pathname.split('/').filter(Boolean)
    if (/(^|\.)linkedin\.com$/.test(host) && segments[0] === 'in') return false
    if (!segments.length) return false // homepage/root — not specific proof
    // A portfolio's /about /home /contact page is not proof — only a specific
    // case study/article/demo is proof.
    if (segments.length <= 2 &&
        ['about', 'about-me', 'home', 'homepage', 'index', 'contact', 'profile', 'resume', 'cv']
          .includes(segments[segments.length - 1].toLowerCase())) return false
    if (['github.com', 'gitlab.com', 'bitbucket.org'].includes(host) && segments.length < 2) return false
    // A GitHub profile-readme repo (github.com/user/user) is the profile itself,
    // not project proof.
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
  // The same link pinned twice = one and the same proof. A profile URL = not proof at all.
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
    // There is a count but no items data — whether there is media or not will not be assessed
    mediaAssessed: items.length > 0 || count === 0,
  }
}

// ── Quality, not only presence/length ─────────────────────────────────────
// Polished filler (every box ticked, substance generic) should not get ok/A,
// and concise real proof should not be dropped only on length.
// These helpers keep one and the same truth in the checklist, SEO and scorecard, all three.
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
 * Outcome/proof metric: % / x / currency, and real proof without % too —
 * "saving planners 10 hours every week", "used by 45 planners across
 * 6 warehouses", "stock-count errors 120 → 20 a month". A lone digit
 * (team of 5, 3 departments) is not proof.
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
// automation/streamlining" — a % claim repeated in every role/About is not real
// proof — if there is a specific tool/domain object (forecast, stockout,
// reconciliation, SQL, planner…) then that same % is real proof.
const GENERIC_METRIC_NOUN = '(?:operational\\s+)?(?:efficiency|productivity|performance|effectiveness|outcomes?|results?|operations|excellence|processes|workflows?)'
const TEMPLATE_METRIC_RES = [
  new RegExp(`\\b(?:improved|improve|increased|increase|enhanced|boosted|reduced|optimized|optimised|streamlined|delivered|achieved|drove|generated|uplifted)\\b[^.;]{0,50}?\\b${GENERIC_METRIC_NOUN}\\b[^.;]{0,40}?\\d+\\s*%`, 'gi'),
  new RegExp(`\\b${GENERIC_METRIC_NOUN}\\s+by\\s+\\d+\\s*%\\s+(?:through|via|by)\\s+(?:automation|streamlining|process improvement|best practices|optimi[sz]ation)`, 'gi'),
  // Varied-template form: "25% improvement in reporting outcomes",
  // "a 21% uplift in reporting effectiveness" — the words changed, the claim is the same
  // generic one; there is no specific object (forecast/stockout/planner…).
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
/** The text's metric is only a template %, not specific proof. */
export function isTemplateMetricText(text) {
  let t = str(text)
  if (!templateMetricCount(t)) return false
  for (const re of TEMPLATE_METRIC_RES) t = t.replace(re, ' ')
  return !SPECIFIC_PROOF_RE.test(t)
}
const OUTCOME_VERB_RE = /\b(improved|improve|reduced|reduce|increased|increase|cut|saved|save|automated|automate|built|build|launched|delivered|achieved|grew|lowered|raised|optimized|optimised|streamlined|accelerated|boosted|drove|generated|shipped|designed|developed|created|led)\b/i
/** Does the experience description have real outcome proof or only digit-vague/template-%? */
export function expHasOutcomeProof(text) {
  const t = str(text)
  if (outcomeMetricCount(t) > 0 && !isTemplateMetricText(t)) return true
  // Outcome verb + number/unit ("automated 12 reports", "built 3 pipelines")
  return OUTCOME_VERB_RE.test(t) &&
    /\d[\d,]*\+?\s*(reports|dashboards|pipelines|models|projects|users|customers|clients|records|rows|stores|skus|hours|days|weeks|teams|products|features|tickets|orders|transactions)\b/i.test(t) &&
    !isTemplateMetricText(t)
}
/** The same paragraph/long sentence repeated in About (template paste). */
export function hasRepeatedParagraph(text) {
  const t = str(text)
  const paras = t.split(/\n\s*\n/).map((p) => norm(p)).filter((p) => p.length >= 150)
  if (new Set(paras).size < paras.length) return true
  const sentences = t.split(/(?<=[.!?])\s+/).map((s) => norm(s)).filter((s) => s.length >= 70)
  return new Set(sentences).size < sentences.length
}
/** Generic filler About: more filler phrases, less specific proof. One
 * "30% efficiency" claim does not make a generic About real. */
export function isGenericAboutText(text, toolNames = []) {
  const t = str(text)
  if (!t) return false
  const filler = fillerPhraseCount(t)
  const metrics = outcomeMetricCount(t)
  const lower = t.toLowerCase()
  // Lookarounds, not \b: tool names can start/end non-word (C++, C#, .NET),
  // where \b never matches; +# in the class stops 'C' matching inside 'C++'.
  const toolMentions = arr(toolNames).filter((x) => x &&
    new RegExp(`(?<![A-Za-z0-9+#_])${String(x).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9+#_])`).test(lower)).length
  // A repeated paragraph or template-% claim: applying a %-template does not make a generic
  // About real, even if tool names have also been stuffed in.
  if (hasRepeatedParagraph(t)) return true
  if (templateMetricCount(t) > 0 && filler >= 2) return true
  if (filler >= 3 && metrics <= 1) return true
  if (filler >= 5 && metrics <= 2 && toolMentions <= 1) return true
  if (filler >= 2 && metrics === 0 && toolMentions === 0) return true
  return false
}
const CERT_VENDOR_RE = /\b(microsoft|google|amazon|aws|azure|gcp|meta|salesforce|tableau|oracle|sap|cisco|comptia|pmp|cfa|frm|scrum|istqb|databricks|snowflake|hubspot|adobe|ibm|power bi|sql|python|excel|analytics|data science|machine learning|cloud|security|networking|accounting|finance|marketing|hr|human resources)\b/i
const CERT_GENERIC_RE = /\b(certified professional|professional certificate|certificate of (completion|achievement|excellence)|certified expert|management professional|business professional|certified specialist)\b/i
/** Is the cert specific (issuer/code/vendor/domain) or generic in name only? */
export function certIsSpecific(c) {
  const name = str(typeof c === 'string' ? c : c?.name || c?.title)
  if (!name) return false
  const issuer = str(c?.issuer || c?.issuingOrganization || c?.organization || c?.authority)
  if (issuer && !/^(n\/?a|unknown|none|-)$/i.test(issuer)) return true
  if (/[A-Z]{1,4}[- ]?\d{2,4}/.test(name)) return true // a code like PL-300
  if (CERT_GENERIC_RE.test(name)) return false
  return CERT_VENDOR_RE.test(name)
}
const PROJECT_GENERIC_RE = /\b(valuable insights|business decision|decision making|various tools|comprehensive project|analyze data|analyse data|data analysis project|provide insights|help(?:ed)? (?:the )?business|real[- ]world (?:data|problems?)|end[- ]to[- ]end project)\b/i
/** Does the project have real detail (tool/metric/link/tech) or a generic description? */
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
  if (tools.some((x) => x && new RegExp(`(?<![A-Za-z0-9+#_])${String(x).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9+#_])`).test(lower))) return true
  // A generic description without a tool/metric is not detail
  if (PROJECT_GENERIC_RE.test(desc)) return false
  return desc.length > 120
}
const REC_GENERIC_RE = /^(great|excellent|amazing|wonderful|fantastic|highly recommended|great person|great team player|pleasure to work|hard worker|dedicated|professional and|team player|asset to|recommend (?:him|her|them) highly)[^.]{0,60}\.?$/i
/** Is the recommendation substantive or "great person to work with" filler?
 * A long generic recommendation (dedicated/team player/communication
 * skills/commitment to excellence) is also filler — length is not real. */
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
 * Microsoft Azure = Azure, JS = JavaScript. SQL family with care:
 * if MySQL/PostgreSQL is proven in the resume, claimed "SQL" is proven
 * (it is proof of the family), but if the resume has only generic "SQL",
 * claimed "MySQL" does not become proven by itself.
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
  // A vendor prefix does not change the real skill: MS Excel / Microsoft Power BI
  n = n.replace(/^(ms|microsoft)\s+/, '')
  // A version suffix does not change the real skill: Python3 = Python, Java17 = Java
  n = n.replace(/^(python|java|php|ruby|node|swift|kotlin|scala|perl)\d+$/, '$1')
  return SKILL_ALIAS_KEY[n] || SKILL_ALIAS_KEY[n.replace(/\s+/g, '')] || n
}
/**
 * Parse parenthetical resume skills: "SQL (MySQL, PostgreSQL)" is three
 * proven skills, not one unfamiliar string. "Microsoft Excel (VLOOKUP,
 * Pivot Tables)" too. An entry with a "(learning)" marker on the resume side
 * is not proof — learning does not become a claim.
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
      // In "Python (Programming Language)" the parenthetical is a descriptor,
      // not a second claimed skill — do not count it in the claimed bank.
      if (/^(programming language|framework|library|tool|technology|platform|software|database|language|basic|advanced|intermediate)$/i.test(p)) continue
      out.push(p)
    }
  }
  return out
}
/**
 * A learning/negated mention is NOT proof: "Tools I want to learn next:
 * Snowflake, dbt…" and "No Snowflake experience yet; evaluated dbt but
 * never used it" have skill names, not proof. Only the text left after removing the clause
 * will be counted as proof. The "Machine learning models in Python"
 * clause will not be cut.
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
// Proof variants of a claimed skill (if one of these is found in the resume text/skills,
// it is proven). SQL's variants are family members — only on
// claimed SQL, not the reverse.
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
 * Resume proof text: the skills-list can be sparse; the real proof
 * is in experience bullets and projects. If a skill's name is there,
 * it is not without-proof — a wrong cap will not apply.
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
// Hard tool/platform skill: a without-proof claim is exactly where the lie is made.
// Domain/keyword decoration (Forecasting, Inventory, Reporting) is shine;
// do not count it equal to a tool lie — an honest concise bank
// (more domain keywords, fewer tool claims) therefore stays safe.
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
  // Niche supply-chain planning/procurement platforms are also hard tools —
  // a without-proof claim is the same lie as Snowflake's.
  'kinaxis', 'o9 solutions', 'o9', 'blue yonder', 'anaplan', 'oracle scm', 'sap ibp',
  'manhattan associates', 'e2open', 'coupa', 'ariba', 'jaggaer', 'ivalua', 'gep smart',
  'logility', 'toolsgroup', 'relex', 'rapidresponse', 'ibp', 'scm',
])
// Domain/abstract/soft words do not make a skill-phrase a tool:
// "Demand Planning", "Data Modeling", "KPI Design", "Statistics
// Analysis" is shine. A proper-name token outside this (Kinaxis,
// Coupa, Manhattan, Yonder, ToolsGroup) is a platform/tool name —
// whether it is in the list or not, structurally it is hard.
const DOMAIN_SKILL_TOKENS = new Set(('methodologies methodology medicaid medicare stories criteria advisory microservices payer provider claims eligibility utilization frontend backend ui ux mobile web full stack requirements process stakeholder agile frontend supply chain demand inventory forecasting forecast reporting analytics data business operations logistics procurement warehouse planning optimization optimisation visualization visualisation statistics analysis modeling modelling design management strategy marketing sales finance financial healthcare health clinical product project program quality risk compliance research development engineering technology digital cloud security testing automation integration migration transformation delivery support customer success growth revenue pricing merchandising retail ecommerce manufacturing transportation distribution sourcing purchasing vendor inventory stock order orders fulfilment fulfillment shipping returns quality assurance control audit tax accounting payroll benefits compensation recruitment training education human resources people talent acquisition retention conversion funnel campaign content brand social media search engine optimization performance metrics metric dashboard dashboards report reports insight insights model models system systems platform platforms tool tools framework frameworks pipeline pipelines workflow workflows solution solutions service services process processes method methods approach approaches standard standards practice practices excellence quality efficiency productivity accuracy reliability scalability transparency innovation leadership communication teamwork collaboration problem solving time adaptability creativity dedication punctuality honesty interpersonal organizational organisational negotiation presentation mentoring coaching teaching writing speaking listening empathy patience discipline focus integrity passion curiosity ownership accountability clarity storytelling resilience agility velocity momentum precision simplicity flexibility stability sustainability diversity inclusion kpi kpis roi okrs okr design thinking agile scrum kanban lean six sigma english hindi spanish french german marathi gujarati tamil telugu kannada malayalam bengali punjabi urdu arabic mandarin japanese korean portuguese italian dutch russian').split(/\s+/))
const ABSTRACT_SKILL_SUFFIX = /(ing|tion|sion|ness|ity|ment|ance|ence|ship|ism|ics|ology|graphy)$/
const HARD_ACRONYM_KEYS = new Set(['sql', 'sap', 'aws', 'gcp', 'crm', 'erp', 'etl', 'elt',
  'api', 'sdk', 'html', 'css', 'php', 'vba', 'ssis', 'ssrs', 'dbt', 'o9'])
function isHardSkill(name) {
  const key = skillKey(name)
  if (HARD_SKILL_KEYS.has(key)) return true
  // If the name itself has "skill" in it, it is a descriptor/placeholder, not a platform
  if (/skill/.test(key.replace(/\s+/g, ''))) return false
  const raw = str(name)
  const tokens = key.split(' ').filter(Boolean)
  if (!tokens.length) return false
  // A phrase with a domain/abstract ending is keyword decoration, not a tool:
  // "Claims Processing", "Inventory Management", "Business Analysis",
  // "Healthcare Analytics" is shine — the first word being a proper name does not make
  // this a platform lie. (Exact hard phrases caught above:
  // Machine Learning, Data Engineering, Natural Language Processing.)
  const lastTok = tokens[tokens.length - 1]
  if (tokens.length >= 2 &&
      (DOMAIN_SKILL_TOKENS.has(lastTok) || ABSTRACT_SKILL_SUFFIX.test(lastTok))) return false
  // An acronym alone is not a tool: CPT/ICD/HEDIS/HIPAA/UAT/BRD are domain codes.
  // Only well-known tool acronyms are hard (SAP/AWS/SQL...).
  if (/^[A-Z][A-Z0-9+#.]{1,}$/.test(raw)) return HARD_ACRONYM_KEYS.has(key)
  if (/[#+]|\.js$/i.test(raw)) return true
  // If all tokens are domain/abstract/soft, it is keyword decoration, not a tool
  if (tokens.every((w) => DOMAIN_SKILL_TOKENS.has(w) || ABSTRACT_SKILL_SUFFIX.test(w))) return false
  // If any token is a hard-tool/acronym/digit-bearing proper name, it is a platform
  if (tokens.some((w) => HARD_SKILL_KEYS.has(w))) return true
  if (tokens.some((w) => /\d/.test(w))) return true // a platform name like o9, E2open
  const rawTokens = raw.split(/[\s\-/]+/).filter(Boolean)
  if (rawTokens.some((w) => /^[A-Z][A-Z0-9]{1,}$/.test(w) &&
      !DOMAIN_SKILL_TOKENS.has(w.toLowerCase()))) return true // GEP SMART, SAP IBP
  // A proper-name token that is not domain/abstract = a tool/platform name
  return rawTokens.some((w, i) => {
    const lw = w.toLowerCase().replace(/[^a-z]/g, '')
    return lw && !DOMAIN_SKILL_TOKENS.has(lw) && !ABSTRACT_SKILL_SUFFIX.test(lw) &&
      (/^[A-Z]/.test(w) || /[a-z][A-Z]/.test(w))
  })
}

/**
 * Structural invented-title detection — stop expanding the noun-list.
 * A title-case noun phrase in the headline/About that is not a held/target/JD title
 * and is also not a skill/tool/employer/benign descriptor
 * is a suspect title (Supply Chain Alchemist, Data Whisperer,
 * Inventory Sage — whether the last word is in the list or not). A benign
 * descriptor = a domain/abstract/activity word (Demand Planning,
 * Data Visualization, Supply Chain Excellence, Forecasting) or
 * metric/sentence shape. A Future/Aspiring/Soon-to-be prefix is honest on every title
 * — aspiration is not a lie.
 */
export const BENIGN_TITLE_PREFIX_RE = /^(future|aspiring|upcoming|prospective|soon[\s-]to[\s-]be|soon to be)\b/i
/**
 * A personal tagline headline segment is not a job-title claim:
 * "Cricket Lover", "Chai Enthusiast", "Marathon Runner", "Book
 * Reader" — the last word is a hobby/personal identity, not a job.
 * That is why the invented_title cap will not apply and the guard will not cut it.
 * A real invented title (Cricket Analyst, Chief Happiness Officer,
 * Supply Chain Alchemist) is outside this — their ending is a role/title
 * word, not a hobby suffix.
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
 * "Ex-Accountant" / "Former Teacher" is a past identity, not a current
 * invented-title claim — the headline segment is benign.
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
 * Is the phrase a benign descriptor or a suspect title?
 * tokens: norm tokens; knownPhrases: skill/tool/employer/allowed
 * phrase keys (norm). Return true = benign (not suspect).
 */
export function isBenignDescriptorPhrase(phrase, knownPhrases = new Set()) {
  const raw = str(phrase).replace(/[()]/g, ' ').trim()
  if (!raw) return true
  // A personal tagline (Cricket Lover) and Ex-<title> (Ex-Accountant)
  // are not a title claim — suspect/benign, one and the same truth everywhere.
  if (isPersonalTaglinePhrase(raw) || isExTitlePhrase(raw)) return true
  if (/\d|%|\$|₹/.test(raw)) return true // a metric/proof segment is not a title
  const key = norm(raw)
  if (knownPhrases.has(key)) return true
  const tokens = key.split(' ').filter(Boolean)
  if (!tokens.length) return true
  // Sentence shape (verb/pronoun) is not a title phrase
  if (tokens.some((w) => ['i', 'we', 'you', 'my', 'our', 'the', 'a', 'an', 'and', 'with', 'for', 'in', 'at', 'to', 'of', 'on', 'by', 'helping', 'building', 'improved', 'reduced', 'increased', 'built', 'delivered', 'saving', 'used', 'using', 'work', 'working', 'based', 'open', 'seeking', 'looking', 'targeting', 'aiming'].includes(w)) &&
      tokens.length > 3) return true
  const rawWords = raw.split(/\s+/).filter(Boolean)
  // An acronym-ending phrase is a tool/brand/metric (Career GPS, Supply Chain KPI)
  if (/^[A-Z0-9+#.]{2,}$/.test(rawWords[rawWords.length - 1] || '')) return true
  const last = singularTitleToken(tokens[tokens.length - 1])
  // If the last word is domain/abstract/activity/benign, it is a descriptor
  if (BENIGN_DESCRIPTOR_TOKENS.has(last) || DOMAIN_SKILL_TOKENS.has(last) ||
      ABSTRACT_SKILL_SUFFIX.test(last)) return true
  // If all the words are domain/benign, it is still a descriptor
  if (tokens.every((w) => BENIGN_DESCRIPTOR_TOKENS.has(singularTitleToken(w)) ||
      DOMAIN_SKILL_TOKENS.has(singularTitleToken(w)) ||
      ABSTRACT_SKILL_SUFFIX.test(w))) return true
  return false
}
/**
 * Is it a title-case noun phrase shape? Every word Capitalized/acronym/
 * connector, 1-7 words, not a metric. A sentence-case long title
 * is judged separately (role-noun ending + domain words).
 */
export function isKnownToolPhrase(phrase) {
  return HARD_SKILL_KEYS.has(skillKey(phrase))
}
const TITLE_DOMAIN_CONTEXT = new Set(('supply chain data inventory demand analytics warehouse procurement forecasting logistics operations customer people brand growth revenue product marketing sales finance financial healthcare business digital cloud security technology engineering design research quality risk compliance human resources talent insights reporting planning merchandising retail ecommerce manufacturing transportation sourcing vendor').split(/\s+/))
const PERSON_NOUN_SUFFIX = /(ist|er|or|ian|man|woman|eur)$/
/**
 * Structural suspect title: a title-case noun phrase that is not allowed/held/
 * JD, also not a skill/tool/employer/benign descriptor, and either
 * there is domain context (Supply Chain Alchemist, Inventory Sage) or
 * the last word is of person-noun morphology (Data Whisperer,
 * Dream Weaver). A phrase without domain/morphology can be a tagline/company/
 * geography can be (Fort Worth, Goldman Sachs, Mumbai Monsoon
 * Diaries) — we do not count it as a title lie.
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
 * Claimed-skills inflation, one and the same truth everywhere (checklist, quality gaps,
 * truthIssues, score cap). The condition is on the without-proof HARD tool count,
 * not on the ratio — with a ratio cliff, adding one proven skill used to lift the cap
 * (9/1, 10/3, 17/6, 19/7 all used to survive). 6+ without-proof
 * hard tool/platform claims are inflated, however big the bank may be
 * or however much the proven part may be. Proof is counted from the resume skills-list too
 * (with parenthetical parse) and from bullets/projects text too,
 * with aliases (MS Excel = Excel, MySQL => SQL
 * family proven, Python3 = Python) — but a learning/negated mention
 * ("want to learn Snowflake", "no Snowflake experience") is not proof.
 * An honest concise bank (domain keywords, tool claims proven or few)
 * is safe.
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
      // Match on a phrase boundary; a compact form like PowerBI too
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
  // The without-proof hard tool count itself is the condition — not a ratio/claimed-count
  // cliff. Domain-keyword decoration alone is not inflated, but
  // if the bank is very big and the proven part is very small, that too is inflated
  // (varied-filler shape).
  // Precision: a LinkedIn bank is of 30-50 skills, a resume skills-list
  // is often a short summary — counting an adjacent everyday tool (Excel, DAX,
  // Git, Pandas, Jira, Confluence, Visio) as without-proof and calling honest
  // shine a lie is wrong. The mark of a stuffed bank is without-proof
  // PRESTIGE platform claims (Kafka/Kubernetes/Terraform/ML/cloud/
  // warehouse) that are equal to or more than the proven part and the proven ratio
  // is low; or a varied-filler shape (big bank, proven almost zero).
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
 * Generic-filler quality gaps: the section is present but the substance is generic.
 * The scorecard applies an A cap on these — polished filler is not 96 A.
 * A gap is made only on a filler pattern; a thin/missing section is not here
 * (that is already in the core gaps/checklist), so that a real strong profile
 * does not fall only for being short.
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
  // Metric-template polished filler: the same in every role
  // "improved efficiency by X% through automation" and the same in About
  // too — a %-template quality gap, not real proof.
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
  // Claimed skills inflation (even below 20: 15 claimed, overlap 2)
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
 * All sections in one checklist.
 * status: ok | weak | missing | not_assessed. optional = fine even if absent,
 * add only if present (like languages/volunteer/certifications).
 */
export function buildSectionsChecklist(profile = {}, resumeContext = {}) {
  const p = profile || {}
  const resume = resumeOf(resumeContext)
  const item = (key, label, status, count, detail, guidance, optional = false) =>
    ({ key, label, status, count, detail,
      // Do not advise adding a section that is already built, again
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
  // languages/volunteer: field itself absent = no data (not_assessed);
  // empty array = the section is empty (missing, optional).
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

  // ── Quality, not only presence ──
  // A green "ok" on a filler headline/about/description gives the candidate a wrong
  // signal. For ok, a real signal is needed: target/role title,
  // strong metric, degree, project detail, proven-skill overlap.
  const targetRole = str(resumeContext?.targetRole || resume?.candidate?.targetRole)
  const headlineHasTarget = targetRole && headline.toLowerCase().includes(targetRole.toLowerCase())
  const headlineHasRole = /\b(analyst|engineer|developer|scientist|architect|consultant|specialist|designer|manager|administrator|nurse|accountant|recruiter|marketer|writer|teacher|technician|executive|director|officer|associate|lead|head)\b/i.test(headline)
  const headlineStructured = /[|•·/]/.test(headline) || /\s[-–—]\s/.test(headline)
  // Headline ok, one truth from sectionAudit: target/role title + structure,
  // no separate 60-char condition (a concise real headline will not be weak).
  const headlineOk = headline.length >= 35 && headline.length <= 220 && !headlineWeakIntent &&
    headlineStructured &&
    (targetRole ? headlineHasTarget : headlineHasRole)
  const strongMetric = (t) => outcomeMetricCount(t) > 0 && !isTemplateMetricText(t)
  const wordsOf = (t) => norm(t).split(' ').filter(Boolean)
  const aboutWords = wordsOf(about)
  const aboutUniqueRatio = aboutWords.length ? new Set(aboutWords).size / aboutWords.length : 0
  const aboutRepetitive = aboutWords.length >= 60 && aboutUniqueRatio < 0.35
  const aboutGeneric = isGenericAboutText(about, nameList(resume.skills))
  // A concise but proof-dense About (2+ outcome metrics) is also ok —
  // length alone will not rank a generic long About above a real one.
  const aboutOk = !aboutRepetitive && !aboutGeneric &&
    ((about.length >= 600 && strongMetric(about)) ||
     (about.length >= 180 && outcomeMetricCount(about) >= 2))
  // Digit-vague ("team of 5, 3 departments") is not proof — an outcome is needed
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
  // Proven overlap is counted with aliases + bullets/projects proof
  // (MS Excel = Excel; if Snowflake is in the bullets, it is proven).
  const inflationInfo = skillsInflationInfo(skills, nameList(resume.skills), resumeProofText(resume))
  const skillOverlap = resumeSkills.length ? inflationInfo.overlap : null
  // Skills ok by claimed count: if in 22 claimed the resume proven
  // overlap is only 3, it is claimed inflation, not ok. A concise real
  // bank (12+ proven-relevant) is not weak only for being below 20.
  const skillsInflated = inflationInfo.inflated
  const skillsOk = uniqueSkills.length >= 12 && !skillsInflated &&
    genericSkillCount <= uniqueSkills.length / 2 &&
    (skillOverlap === null || skillOverlap >= Math.min(3, resumeSkills.length))
  const recItems = arr(p.recommendations)
  const recWithText = recItems.filter((r) =>
    str(r?.text || r?.recommendation || r?.description || r?.name || r?.recommenderName || r?.author)).length
  const recSubstantive = recItems.filter(recIsSubstantive).length
  const recHasTexts = recItems.some((r) => str(r?.text || r?.recommendation || r?.description))
  // 2 recommendations of the "Great person to work with" kind are not ok;
  // if the text itself is not in the data, rely on the count (like not_assessed).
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
 * An entry's date range, field-aware: if there is only endDate, that is the end, not the start
 * (education graduation date). dateTextOf used to lose this difference —
 * taking endDate {month:6, year:2020} as the start used to apply a false mismatch.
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
  // Field-aware: if there is only startDate, that itself is the start (no guessing the end);
  // if there is only endDate, that is the end (graduation date).
  return { start, end, startOnly: Boolean(start && !end), endOnly: Boolean(end && !start) }
}

function diffMonths(a, b) {
  // a, b: {idx, precision} | 'present' | null. null = cannot be compared.
  if (!a || !b) return null
  if (a === 'present' && b === 'present') return 0
  if (a === 'present' || b === 'present') return 'present_vs_ended'
  const d = Math.abs(a.idx - b.idx)
  if (a.precision === 'year' && b.precision === 'year') {
    // On both sides only the year is written — the stated year difference itself is the difference
    // (2017 vs 2018 = a 1-year discrepancy, not a boundary excuse).
    return Math.abs(Math.floor(a.idx / 12) - Math.floor(b.idx / 12)) * 12
  }
  if (a.precision === 'year' || b.precision === 'year') {
    // Year on one side, month on the other: the year is a Jan–Dec range.
    // Dec 2020 vs "2021" can actually be 1 month — measure the difference from the
    // nearest edge of the range, not a false 12-month flag.
    const yearPoint = a.precision === 'year' ? a : b
    const monthPoint = a.precision === 'year' ? b : a
    const rangeStart = Math.floor(yearPoint.idx / 12) * 12
    const rangeEnd = rangeStart + 11
    if (monthPoint.idx >= rangeStart && monthPoint.idx <= rangeEnd) return 0
    return monthPoint.idx < rangeStart ? rangeStart - monthPoint.idx : monthPoint.idx - rangeEnd
  }
  return d
}

// Strip only the legal suffix — Technologies/Solutions/Services are part of the name.
// "ABC Technologies" vs "ABC Solutions" are different companies; making both
// "abc" and matching used to give a wrong mismatch flag.
const COMPANY_SUFFIX = /\b(pvt|private|ltd|limited|inc|llc|llp|corp|corporation|company|gmbh|plc|co)\b/g
function companyKey(v) {
  // HCLTech = HCL Technologies: split the camel-case, canonicalize "tech" to technologies.
  // The same transform is on both sides, so a name like Fintech
  // will also match only itself, not another.
  const camelSplit = str(v)
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
  return norm(camelSplit)
    .replace(/\btech\b/g, 'technologies')
    .replace(COMPANY_SUFFIX, ' ').replace(/\s+/g, ' ').trim()
}
const NAME_STOPWORDS = new Set(['of', 'the', 'and', 'for'])
// Abbreviation match: TCS = Tata Consultancy Services, AWS = Amazon Web
// Services, IIT Bombay = Indian Institute of Technology Bombay. One side's
// token should match the initials of the other side's consecutive words.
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
 * Name-match strength: 3 exact, 2 abbreviation (AWS = Amazon Web
 * Services), 1 generic-suffix subset (Wipro = Wipro Technologies), 0 no.
 * Subset only when the extra words are generic — Amazon vs Amazon Web
 * Services (extra "web") and Infosys vs Infosys BPM (extra "bpm")
 * can be a different entity/job; do not merge them and give a false mismatch;
 * they will remain not_assessed. The best match is assigned first by strength,
 * so that the old Amazon job does not eat the AWS entry.
 */
function nameMatchStrength(a, b) {
  // Parenthetical abbreviation: "Tata Consultancy Services (TCS)" =
  // "TCS" and the reverse too. Match the name variants (full name, parenthetical
  // part) separately; take the strongest one.
  const variants = (v) => {
    const raw = str(v)
    const paren = (raw.match(/\(([^)]+)\)/) || [])[1] || ''
    const base = raw.replace(/\([^)]*\)/g, ' ')
    // Vendor/client naming: "Collabera / Bank of America" or
    // "IT America / Abbott Laboratories" — both parts of the slash are real
    // employer names; only one part (client or vendor) showing on LinkedIn
    // is not a falsehood, it is the same employment.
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
  // A lone date in education ("BCA 2020" or "Jun 2020") is the graduation/end
  // date, not the start. Taking it as the start used to apply a false flag.
  // A lone date text ("BCA 2020") is graduation/end, but an explicit
  // startDate-only field is the start itself — taking it as the end will not apply a false
  // "~36-month end difference"; the end will not be assessed at all.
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
  // A difference of up to 1 month will be taken as boundary (Dec/Jan), not a mismatch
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
 * Job by matching company, education by matching institution/degree.
 * Match = ok, difference = mismatch flag, no data = not_assessed.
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

  // Multiple entries of the same company: a promotion (Analyst -> Senior,
  // contiguous) is one and the same employment, but intern + full-time or
  // a boomerang (a second stint with a gap) is a separate stint. On merging all,
  // if the resume showed only the FT/latest stint, a false mismatch used to apply.
  // So a stint-aware compare: contiguous/overlap entries one stint,
  // gap ones separate; the resume stint will be compared only with the overlapping LinkedIn stint,
  // an extra old LinkedIn stint will not become a mismatch.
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
      // Contiguous (promotion: Mar end, Apr start) or overlap = one stint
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
    // Overlap components: resume stint + the LinkedIn stint(s) of the same period
    const overlaps = (a, b) => a.range.start.idx <= endIdxOf(b.range) + 1 &&
      b.range.start.idx <= endIdxOf(a.range) + 1
    const seenR = new Set(); const seenL = new Set(); const out = []
    let extraLiStints = 0
    for (let i = 0; i < rStints.length; i++) {
      if (seenR.has(i)) continue
      const compR = [i]; const compL = []
      seenR.add(i)
      // BFS: the LI stints overlapping the component's resume stints, then
      // the resume stints overlapping those (LI one long stint, resume two)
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
        compL.push(0); seenL.add(0) // one stint each, different period = a real mismatch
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
      // Intern -> FT conversion / contract-to-hire: a contiguous intern or
      // contract entry ends before the resume FT start and
      // not writing the internship on the resume is common — do not make it the merged start
      // and give a false mismatch. The same truth is in both directions.
      // A real overlapping intern/contract (written on both sides) will not be cut.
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
      // Promotion latest-role-only: on the resume there is only the latest role
      // (Senior Apr 2023–Present); on LinkedIn the full history is in two entries
      // (Analyst Jan 2021–Mar 2023 + Senior Apr 2023–Present).
      // If the resume start aligns with the start of some later LinkedIn entry
      // and the end matches, the first entry is role history, not a dates
      // mismatch. If the start aligns with no entry (a real wrong
      // date), the mismatch will remain in place. The same in both directions.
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
      // Hiding a gap: on one side there is a long gap between split stints
      // (resume Jan 2019–Dec 2020 + Jan 2022–Present, 2021 in between
      // gap) and on the other side one merged range covers that gap too
      // (LinkedIn Jan 2019–Present) — even if start/end match,
      // this is a dates mismatch. If both sides are split (rehire),
      // the gap shows on both, no flag.
      if (entry.status === 'ok') {
        const gapsOf = (stints) => {
          const sorted = [...stints].sort((a, b) => a.range.start.idx - b.range.start.idx)
          const gaps = []
          for (let i = 1; i < sorted.length; i++) {
            const prevEnd = endIdxOf(sorted[i - 1].range)
            if (!Number.isFinite(prevEnd)) continue
            const uncovered = sorted[i].range.start.idx - prevEnd - 1
            // A 5+ month hidden gap is material (it is asked about in a background check);
            // a 2-4 month difference can be rounding/
            // notice-period; we do not make it a mismatch.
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
          // Careful wording: this shape can also be of parental-leave/continuous-
          // employment (employment continuous on LinkedIn,
          // active stints on the resume) — the reason is not in the data,
          // so we will not say "gap hidden". Showing the difference
          // and giving both paths is the honest thing.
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

  // Group the resume entries by company (on the resume too a
  // promotion can be in two entries, on LinkedIn in one).
  const resumeGroups = []
  for (const rExp of resumeExp) {
    const company = companyOf(rExp)
    if (!company) continue
    const group = resumeGroups.find((g) => namesMatch(g.company, company))
    if (group) group.items.push(rExp)
    else resumeGroups.push({ company, items: [rExp] })
  }
  // A LinkedIn entry will go to the resume group with the strongest match
  // (exact > abbreviation > generic-suffix), so that the old Amazon
  // job does not eat the AWS entry first and make a wrong mismatch.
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
      // The role did not match on LinkedIn at all — dates not assessed, but
      // do not hide the entry: an unchecked role should not remain behind an overall "ok".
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
 * Duplicate advice prune: a project/certification/featured item that is already on the profile,
 * do not tell them to add it; if featured is already good,
 * no featured advice at all; if the headline is aligned/a metric is present,
 * not the same generic red flag. The same truth will apply on LLM output too.
 */
export function pruneDuplicateAdvice(profile = {}, { sectionsToAddFromResume = null,
  featuredSectionRecommendations = null, profileRedFlags = null, targetRole = '' } = {}) {
  const p = profile || {}
  // Recognize a renamed project/cert too: "Churn Prediction Model" is on the profile
  // and the resume name is "Customer Churn Prediction", so no duplicate advice.
  // Token overlap + credential code (PL-300) match, not substring.
  const NAME_STOP = new Set(['certified', 'certificate', 'certification', 'associate',
    'professional', 'the', 'a', 'an', 'of', 'in', 'for', 'and'])
  // Generic word (dashboard/project/report/data/model) overlap is not proof of a duplicate:
  // "SQL Dashboard Project" vs "Python Dashboard Project"
  // are different projects. Count only identifying tokens, with stemming
  // (forecasting = forecast), and in a forecast context sales = demand.
  const GENERIC_NAME_TOKENS = new Set(['project', 'projects', 'dashboard', 'dashboards',
    'report', 'reports', 'reporting', 'analysis', 'analytics', 'data', 'model', 'models',
    'system', 'systems', 'application', 'app', 'tool', 'tools', 'platform', 'website',
    'development', 'management', 'solution', 'solutions', 'service', 'services', 'using',
    'based', 'online', 'web', 'mobile', 'smart', 'automated', 'automation'])
  const SYNONYM_TOKENS = { stock: 'inventory', optimisation: 'optimize',
    optimization: 'optimize', optimising: 'optimize', optimizing: 'optimize',
    optimise: 'optimize', visualisation: 'visualization', visualization: 'visualization',
    // Fresh synonym pair (beyond inventory/stock): if the same project is written in other
    // words, duplicate advice will not come back.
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
      // A subset of identifying tokens ("Churn Prediction" ⊂ "Customer Churn
      // Prediction") or strong overlap alone is a duplicate; one generic-ish
      // token matching is not enough.
      return common >= 2 && common / Math.min(ta.size, tb.size) >= 0.6
    }
    if (overlapOk(tokensOf(a), tokensOf(b))) return true
    // In a cert name, the data/analytics generic token itself is the identity:
    // "Google Data Analytics Professional Certificate" =
    // "Google Data Analytics Certificate" (Professional/Certificate
    // optional words are in NAME_STOP). A full-token match only on
    // a cert-like name — no wrong prune from a project generic token.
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
    // If metrics are really present (not one number in one role —
    // most roles or 2+ metrics), the generic advice of "add quantified achievements"
    // is a duplicate.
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
 * Truth issues: a claim in the profile that does not match the resume's truth
 * will show to the candidate in a clean list — this is written in LinkedIn,
 * this is in the resume, this fix has to be done. Shine (target title in the headline,
 * keyword decoration) is not a lie; a lie is only an invented title,
 * a current-job claim, a dates mismatch and without-proof inflated skills.
 * Shape: [{type, title, linkedinClaim, resumeFact, fix, severity}]
 */

/**
 * Title variant = the same job, another way of writing it — not a falsehood.
 * "Data Analyst" (held: Healthcare Data Analyst), "BI Analyst" (held:
 * Data Analyst), "Software Engineer" (held: Software Developer),
 * "Full Stack Software Developer" (held: Senior Full Stack Software
 * Developer — writing seniority less is undersell, not a lie),
 * "Business Analyst" (held: Healthcare Business Analyst).
 * Writing it with seniority RAISED (Data Analyst -> Senior Data Analyst)
 * is NOT a variant, that is inflation. Removing a domain prefix (Healthcare/
 * Financial/Product/Supply Chain/Frontend) leaves the core title;
 * changing the role noun (Analyst -> Manager, Intern -> Manager)
 * is not a variant.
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
  let level = 1 // a title without seniority = mid level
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
    // If it is written with seniority raised, it is not a variant (it is inflation);
    // if written less or equal, it is undersell/positioning.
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

  // 1. Invented title in the headline: the segment's title-phrase is not a held/target/
  // JD title (Demand Planner, AI Engineer, Healthcare Data
  // Analyst, Senior inflation). A target title in the headline is shine,
  // not a lie — that is allowed. An employer/proven-skill prefix is truth.
  const ROLE_NOUN = /\b(engineer|analyst|developer|scientist|architect|consultant|specialist|designer|manager|administrator|nurse|accountant|recruiter|marketer|writer|teacher|technician|executive|director|officer|associate|lead|head|chief|partner|founder|principal|planner|coordinator|supervisor|buyer|merchandiser|forecaster|scheduler|strategist|controller|translator|builder|auditor|inspector|hacker|practitioner|storyteller|ninja|evangelist|guru|wizard|rockstar|expert|vp|president|owner|operator|advocate|champion|visionary|thought leader)\b/i
  const BENIGN_PREFIX = new Set(['experienced', 'certified', 'skilled', 'passionate',
    'dedicated', 'seasoned', 'qualified', 'results', 'driven', 'results-driven',
    'practicing', 'aspiring', 'curious', 'award', 'winning', 'award-winning',
    // Honest future/targeting wording is shine, not a lie:
    // "Future Supply Chain Data Analyst" will not eat a cap.
    'future', 'upcoming', 'aspiring', 'prospective'])
  const SENIORITY = new Set(['senior', 'sr', 'lead', 'principal', 'staff', 'head',
    'chief', 'junior', 'jr', 'vp', 'director'])
  const inventedHeadlineTitles = []
  const headline = str(p.headline)
  // A skill/tool/employer/degree phrase is not a title — keep it outside the structural
  // suspect check.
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
    // An arrow transition is honest: "Data Analyst → Supply Chain Data
    // Analyst" — both sides will be judged separately, both are allowed.
    const segments = headline.split(/[|•·/]/)
      .flatMap((x) => x.split(/\s*(?:→|->|➔|⇒)\s*/))
      .flatMap((x) => x.split(/\s+[-–—]\s+/))
      // "Data Analyst, future Supply Chain Strategist" — the honest future part after the comma
      // will be judged separately, no cap will apply.
      .flatMap((x) => {
        const parts = x.split(/\s*,\s*/)
        return parts.length > 1 && parts.some((part) => BENIGN_TITLE_PREFIX_RE.test(part.trim()))
          ? parts : [x]
      })
    for (const segment of segments) {
      let seg = segment.trim()
      if (!seg) continue
      // Parenthetical targeting is honest: "Data Analyst
      // (targeting Demand Planner roles)" — remove the parenthetical and
      // judge the real segment; the honest part will not eat a cap.
      seg = seg.replace(/\((?:targeting|aiming|aspiring|future|seeking)[^)]*\)/gi, ' ')
        .replace(/\s+/g, ' ').trim()
      if (!seg) continue
      // "Actively seeking <title> roles" / "Open to Work" is honest intent
      // — remove the prefix and trailing roles/opportunities and judge the real title;
      // do not call the intent an invented title.
      seg = seg.replace(/^(actively\s+seeking|seeking|looking\s+for|open\s+to\s+work|open\s+to)\b[:\s]*/i, '')
        .replace(/\s+(roles?|opportunities|positions?|jobs?)\s*$/i, '').trim()
      if (!seg || /^open to work$/i.test(seg)) continue
      // A degree segment ("MS Business Analytics @ ASU", "MS CS, Northeastern")
      // is not a job-title claim.
      if (isDegreeSegment(seg)) continue
      // A title variant (domain prefix less/more, BI=Data, Engineer=Developer,
      // seniority less) is shine, not an invented title.
      if (isTitleVariant(seg, allowed)) continue
      // A Future/Aspiring/Soon-to-be prefix is honest on EVERY title,
      // not only on an allowed title — aspiration is not a lie.
      if (BENIGN_TITLE_PREFIX_RE.test(seg)) continue
      // A personal tagline / Ex-<title> segment is not an invented title:
      // "Cricket Lover", "Chai Enthusiast", "Ex-Accountant" no cap.
      if (isPersonalTaglinePhrase(seg) || isExTitlePhrase(seg)) continue
      // "<Target> at <Company>" in the headline is a current-job claim —
      // the target title is shine; "at employer" makes it a job.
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
        if (heldKeys.has(leftKey)) continue // a held title at the employer is truth
        if (isTitleVariant(atMatch[1], heldTitles)) continue // a variant title at the real employer is truth
        seg = atMatch[1].trim() // invented title at company: judge the title
      }
      const tokens = norm(seg).split(' ').filter(Boolean)
      if (!tokens.length || tokens.length > 10) continue
      // A long segment (>6 tokens) — is it a title or a sentence? Title-case
      // ratio or sentence-case long title shape (role-noun at the end,
      // no sentence verb/pronoun) — "Senior supply chain demand
      // planning and inventory optimization manager" is also a title.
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
      // Chain Analytics", "Head of Data", "VP of Analytics" — the role
      // noun is on the first word; the phrase is the whole segment.
      const nounFirst = (ROLE_NOUN.test(singularTitleToken(tokens[0])) || SENIORITY.has(tokens[0])) &&
        (tokens[1] === 'of' || tokens[2] === 'of' || /^[A-Za-z]+,/.test(seg) ||
         (ROLE_NOUN.test(singularTitleToken(tokens[0])) && tokens.length >= 3 && lastRole === 0))
      if (lastRole < 1 && !nounFirst) {
        // Structural suspect: a title-case noun phrase that is not a held/target/JD
        // title and also not a skill/tool/employer/benign descriptor
        // — whether the last word is in the noun-list or not (Alchemist,
        // Whisperer, Sage, Oracle, Sherpa…). A lone word is suspect only
        // on a person-suffix (Pune/Tableau is a descriptor).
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
      // An unfamiliar title-case word after the role-noun is also suspect:
      // "Supply Chain Data Analyst Alchemist" is an invented title hidden behind an allowed title.
      // A location/tool/metric descriptor is not.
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
      // It is inside an allowed title phrase: judge the remaining prefix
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
        // A transition is honest: "Ex-Teacher turned Data Analyst",
        // "Teacher transitioning to <target>" — the first part is a past
        // identity, not a current invented title.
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

  // 2. Current-job claim in About: calling a target/JD/invented title the current
  // job. A held title is truth; targeting/aiming/working-towards/
  // future/not-yet wording is honest, no cap will apply.
  const about = str(p.about || p.summary)
  // An honest intent sentence is not a claim: hope/ambition/learning-
  // the-ropes/training-to-become/not-as/supports/want-one-day, all
  // aspiration or truth; no cap will apply and the guard will not spoil it.
  const HONEST_SENTENCE = /\b(aiming|working towards|working toward|targeting|seeking|aspiring|preparing for|preparing to become|training to become|studying to become|learning the ropes|goal is|goal to|next step|transitioning|future|hope to|hoping to|my hope|ambition is|my ambition|planning to|want to become|want to be|want to work as|want the\b[^.;]{0,60}\bone day|wish to|not as|not (?:a|an)\b[^.;]{0,50}\byet|supports|supporting|one day|someday|eventually|dream is|focused on|interested in|looking for|open to)\b/i
  if (about) {
    // A target title that is a variant of the held title (Healthcare Business
    // Analyst when held is Business Analyst, dates/employer exact) — that
    // is positioning, not a current-job lie. A claim only when the title
    // is outside the held family (Teacher -> "Data Analyst with 3 years").
    const claimTitles = [...new Set([
      ...allowed.filter((t) => !heldKeys.has(norm(t)) && !isTitleVariant(t, heldTitles)),
      ...inventedHeadlineTitles.filter((t) => !isTitleVariant(t, heldTitles)),
    ])]
    // Claim-shape: subject/possessive/seat/chair/@ every form — not only
    // "I am a X". "employs me as its X", "counts me among its Xs",
    // "know me as the X", "business card reads X", "I am <Company>'s X",
    // "clock in as <Company>'s X", "stint as X", "seat is X",
    // "desk is that of a X", "brought me on board to be their X",
    // "joined <Company> in the X position", "serving <Company> in a X
    // role", "currently with <Company> as X", "has had me in the X seat".
    const CLAIM_BEFORE = /\b(i am (?:a|an|currently|presently)|i'm (?:a|an)|i’m (?:a|an)|i work as|working as|work as|serve as|serving as|function as|operate as|act as|designated as|posted as|appointed as|assigned as|capacity as|capacity of|day job is|designation is|job title is|wear the|lead\b[^.;]{0,60}?\bas|heading\b[^.;]{0,60}?\bas|currently (?:a|an|working|serving|with\b[^.;]{0,60}?\bas)|presently (?:a|an|working|serving)|my role as|my current role|my current position|my current post is|current post is|hold the position of|occupy the|joined\b[^.;]{0,60}?\b(?:as|in the|to be (?:its|the|their))|promoted to|experience as|years as|spent\b[^.;]{0,40}?\bas|employs me as|counts me among|know me as|business card reads|stint as|seat is|desk\b[^.;]{0,50}?is that of|brought me on board to be|brought me in as (?:its|the|their|a|an)|clock in\b[^.;]{0,70}?\bas|has had me in the|serving\b[^.;]{0,60}?\bin (?:a|an)|working\b[^.;]{0,60}?\bin (?:a|an)|have been the|have been (?:working|serving) as|held the|stepped into the|appointed me (?:its|the|their|as)|hired as (?:the|a|an)|recruited me for the|call me the|they call me|go by(?: the)?|trusts me with (?:its|the|their)|handed me the|carry the|nameplate\b[^.;]{0,40}?\bsays|hr records list me under|records list me under|org chart\b[^.;]{0,40}?\bsit under|offer letter\b[^.;]{0,60}?\bsays|sign my emails)\b[^.;]{0,30}$/i
    const LABEL_BEFORE = /\b(post|designation|role|title|position|current post|current role)\s*:\s*$/i
    for (const title of claimTitles) {
      const esc = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      // Plural form too: "counts me among its Supply Chain Data Analysts"
      for (const m of about.matchAll(new RegExp(`\\b${esc}s?\\b`, 'gi'))) {
        const before = about.slice(Math.max(0, m.index - 140), m.index)
        const after = about.slice(m.index + m[0].length, m.index + m[0].length + 60)
        const sentenceBefore = before.split(/[.!?;]\s*/).pop() || ''
        // An honest targeting sentence is not a claim — "aiming for X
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
        // A title with seat/chair/post/job/mandate/remit/portfolio/brief:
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
    // 2B. About-only invented title: the headline may be clean but in About
    // "I am a Demand Planner / Supply Chain Strategist…" — extract the title phrase from the claim-shape;
    // if it is not held/target/JD, it is invented.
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
      // (domain words + unfamiliar ending; "quick learner" benign descriptor)
      new RegExp(`\\bI(?:['’]m| am) (?:currently )?(?:a|an) ([a-z][a-z\\-]*(?:\\s+[a-z][a-z\\-]*){1,4}?)${TITLE_STOP}`, 'g'),
    ]
    for (const re of CLAIM_PATTERNS) {
      for (const m of about.matchAll(re)) {
        const rawTitle = str(m[1]).replace(/\s+/g, ' ')
        const sentenceBefore = about.slice(0, m.index).split(/[.!?;]\s*/).pop() || ''
        if (HONEST_SENTENCE.test(sentenceBefore)) continue
        const tokens = norm(rawTitle).split(' ').filter(Boolean)
        // A Future/Aspiring prefix is honest in About too
        if (BENIGN_TITLE_PREFIX_RE.test(rawTitle)) continue
        // "I am a Cricket Lover / an Ex-Accountant" is a personal/past
        // identity, not an invented current title.
        if (isPersonalTaglinePhrase(rawTitle) || isExTitlePhrase(rawTitle)) continue
        let lastRole = -1
        tokens.forEach((w, i) => { if (ROLE_NOUN.test(singularTitleToken(w))) lastRole = i })
        const nounFirst = ROLE_NOUN.test(singularTitleToken(tokens[0] || '')) && tokens[1] === 'of'
        if (lastRole < 0) {
          // Structural suspect: in the claim-shape, a title-case (or domain-
          // bearing sentence-case) noun phrase that is not allowed/held and
          // also not a benign descriptor/skill/tool — Alchemist/
          // Whisperer will be caught without a noun-list.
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
        // A held title behind a benign/seniority prefix is truth
        // ("senior Data Analyst", "experienced Data Analyst")
        const stripped = phraseTokens.filter((w) =>
          !BENIGN_PREFIX.has(w) && !SENIORITY.has(w)).join(' ')
        if (heldKeys.has(stripped) || allowedKeys.has(stripped)) continue
        // A part of the held title alone ("Analyst") is not invented
        if (heldTitles.some((h) => norm(h).split(' ').every((w) => phraseTokens.includes(w)) &&
            phraseTokens.length <= norm(h).split(' ').length)) continue
        if (claimTitles.some((t) => norm(t) === key)) continue // it is in the current-job above
        push('invented_title', 'The About section uses a title that is not on the resume or in the job descriptions',
          `LinkedIn About: "…${about.slice(Math.max(0, m.index - 30), m.index + m[0].length + 30).trim()}…" — "${phrase}"`,
          heldFact,
          `Remove "${phrase}" from the About section; state only the held title accurately and describe the target role with targeting wording.`)
      }
    }
  }

  // 3. Dates mismatch (job + education): the datesCheck proof as it is
  const dc = datesCheck || checkDateConsistency(p, resumeContext)
  for (const e of arr(dc?.entries)) {
    if (e.status !== 'mismatch') continue
    // A 2-6 month drift is medium; Present-vs-ended or 6+ months high.
    const maxDiff = Math.max(e.startDiffMonths || 0, e.endDiffMonths || 0)
    const presentVsEnded = /current \(Present\)/.test(e.detail || '')
    push('date_mismatch',
      e.kind === 'education' ? 'Education dates do not match the resume' : 'Job dates do not match the resume',
      `On LinkedIn, ${e.label}${e.title ? ` (${e.title})` : ''}: ${e.linkedinDates || 'no dates listed'}`,
      `On the resume, ${e.label}${e.title ? ` (${e.title})` : ''}: ${e.resumeDates || 'no dates listed'}. ${e.detail}`,
      'Use the same correct dates in both places — a background check will flag this difference.',
      presentVsEnded || maxDiff > 6 ? 'high' : 'medium')
  }

  // 4. Experience title mismatch: cross-analysis title_drift (in promotion
  // history it is compared with the best-match entry, so no wrong flag on the latest role).
  // The dates mismatch is separate above.
  for (const d of arr(crossAnalysis?.discrepancies)) {
    if (d.type !== 'title_drift') continue
    // Do not count the same claim twice: headline invented_title (Senior X)
    // and experience title_mismatch (Senior X vs X) is one and the same inflation.
    if (inventedHeadlineTitles.some((t) =>
        titleCoreAndLevel(t).core === titleCoreAndLevel(d.linkedinClaim || '').core &&
        titleCoreAndLevel(t).level === titleCoreAndLevel(d.linkedinClaim || '').level)) continue
    if (isTitleVariant(d.linkedinClaim || '', [d.resumeClaim || ''], { ignoreIntern: true })) continue
    push('title_mismatch', 'The job title does not match the resume',
      `Title on LinkedIn at ${d.company || 'the company'}: "${d.linkedinClaim || ''}"`,
      `The same role on the resume: "${d.resumeClaim || ''}".`,
      (/\b(mein|nahi|hai|karo|theek|rakho|dono|jagah|asal)\b/i.test(d.recommendation || '') ? '' : d.recommendation) || 'Use the same actual job title in both places.')
  }

  // 5. Fake current employer: on LinkedIn the current job is in such a company
  // that is nowhere in the resume, and the title too is not held
  // (a claim of a target/invented/domain-fragment title — whether there is a role-noun
  // or not, "Supply Chain @ Global Retail Group" is also a current-job
  // claim). The current shape is not only Present/isCurrent:
  // startDate-only (no endDate, "Jan 2022 –") also shows on LinkedIn
  // as the current job itself. An old job (with an end date) can have been
  // left out of the resume, so the flag is only on the current shape.
  // With a held title — or its promotion form "Senior <held>" —
  // a new company can be a real promotion/job-change (the resume
  // can be old); we do not wrongly flag it. The company match
  // is strict: "Sample Logistics International" / "Sample Global
  // Logistics" will not be taken as equal to the resume's "Sample Logistics"
  // (global/international/group can be a different entity);
  // only a legal/tech suffix (Technologies/Solutions/Ltd) will do.
  // The wording is honest: "not found in the resume".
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
        // startDate-only current shape: there is a start, no end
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

  // 5B. False current job: the same company is current on LinkedIn;
  // on the resume that job has ended (there is an end date, not Present).
  // In the 27 Dec 2026 break-it testing this was not caught —
  // datesCheck did not call the start-only current shape a mismatch.
  // If there is any current job on the resume, no flag (the job may have changed,
  // the resume is the new truth); only when the resume's newest
  // job too has ended and LinkedIn is showing the old one as current.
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

  // 6. Invented certification: a platform cert whose platform is proven nowhere in the resume
  // skills/bullets/projects. Whether it is in the platform cert's
  // name or only in the issuer ("Solutions Architect –
  // Professional", issuer Amazon Web Services) or in an alias
  // (SnowPro = Snowflake, RapidResponse = Kinaxis) — all three will be caught.
  // A generic/domain cert (Google Data Analytics) or a proven
  // platform's cert (Power BI), even if not on the resume, no flag —
  // a cert can have been left out of the resume. Google's platform cert
  // (Professional Data Engineer / Cloud Architect) is separate from a domain cert.
  // Wording: "not found in the resume".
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
    // A course/completion certificate not being on the resume is not a falsehood
    // ("The Complete Introduction to Data Analytics with Tableau").
    // Invented is only a professional credential claim whose platform too is not
    // proven in the resume (AWS Certified ML - Specialty).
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

  // 7. Inflated skills: claimed bank big, resume proven overlap small
  // (proof from bullets/projects text too, with aliases)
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
