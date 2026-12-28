/**
 * Skill casing + category sanity — shared by the rewrite pass, the
 * sanitizer and both DOCX builders (JS + Python mirror).
 *
 * Titlecase must never mangle known acronyms / brand casings:
 * "Dbt" -> "dbt", "Bi & Reporting" -> "BI & Reporting",
 * "Ai (Project)" -> "AI (Project)", "Sql" -> "SQL".
 * (Reality-test critic round, 22 Dec 2026.)
 */

export const SKILL_ACRONYM_MAP = {
  dbt: 'dbt',
  bi: 'BI',
  ai: 'AI',
  ml: 'ML',
  sql: 'SQL',
  nosql: 'NoSQL',
  etl: 'ETL',
  elt: 'ELT',
  aws: 'AWS',
  gcp: 'GCP',
  api: 'API',
  apis: 'APIs',
  rest: 'REST',
  ci: 'CI',
  cd: 'CD',
  kpi: 'KPI',
  kpis: 'KPIs',
  dax: 'DAX',
  eda: 'EDA',
  uat: 'UAT',
  erp: 'ERP',
  crm: 'CRM',
  // RERATE2: HR-domain acronyms were case-mangled (ATS->Ats, HRIS->Hris).
  ats: 'ATS',
  hris: 'HRIS',
  shrm: 'SHRM',
  fmla: 'FMLA',
  eeoc: 'EEOC',
  sku: 'SKU',
  skus: 'SKUs',
  hipaa: 'HIPAA',
  rag: 'RAG',
  llm: 'LLM',
  faiss: 'FAISS',
  jira: 'JIRA',
  hp: 'HP', // Round6: "HP ALM" rendered "Hp Alm"
  alm: 'ALM',
  sop: 'SOP',
  sops: 'SOPs',
  rtm: 'RTM',
  vba: 'VBA',
  seo: 'SEO',
  sem: 'SEM',
  html: 'HTML',
  css: 'CSS',
  js: 'JS',
  ui: 'UI',
  ux: 'UX',
  qa: 'QA',
  brd: 'BRD',
  frd: 'FRD',
  srs: 'SRS',
  wms: 'WMS',
  tms: 'TMS',
  hr: 'HR',
  fp: 'FP',
  pandas: 'Pandas',
  numpy: 'NumPy',
  scipy: 'SciPy',
  pyspark: 'PySpark',
  postgresql: 'PostgreSQL',
  mysql: 'MySQL',
  snowflake: 'Snowflake',
  airflow: 'Airflow',
  tableau: 'Tableau',
  excel: 'Excel',
  git: 'Git',
  github: 'GitHub',
  gitlab: 'GitLab',
  streamlit: 'Streamlit',
  'scikit-learn': 'Scikit-learn',
  statsmodels: 'Statsmodels',
  matplotlib: 'Matplotlib',
  seaborn: 'Seaborn',
  xlookup: 'XLOOKUP',
  athena: 'Athena',
  redshift: 'Redshift',
  s3: 'S3',
  // Live-bucket critic acronyms (Html5/Css3/Jwt/Rbac/Wcag/Jaws/Nvda/Tdd/
  // Sdlc/Json/Rtm/Hedis/Fhir/Edi/Icd-10/Cpt/Hcpcs/Drg/Phi/Sas/Pmpm
  // stop the mangling).
  html5: 'HTML5',
  css3: 'CSS3',
  jwt: 'JWT',
  rbac: 'RBAC',
  wcag: 'WCAG',
  jaws: 'JAWS',
  nvda: 'NVDA',
  tdd: 'TDD',
  bdd: 'BDD',
  sdlc: 'SDLC',
  json: 'JSON',
  xml: 'XML',
  rtm: 'RTM',
  hedis: 'HEDIS',
  fhir: 'FHIR',
  hl7: 'HL7',
  edi: 'EDI',
  icd: 'ICD',
  'icd-10': 'ICD-10',
  cpt: 'CPT',
  hcpcs: 'HCPCS',
  drg: 'DRG',
  phi: 'PHI',
  pii: 'PII',
  sas: 'SAS',
  pmpm: 'PMPM',
  r: 'R',
  c: 'C',
  // Alekya v2 critic: Jsp/Ajax/Aria/Pytest/WCAG 2.1 Aa mangling.
  jsp: 'JSP',
  ajax: 'AJAX',
  aria: 'ARIA',
  pytest: 'pytest',
  aa: 'AA',
  oauth: 'OAuth',
  sap: 'SAP', ecc: 'ECC', mm: 'MM', ewm: 'EWM', mrp: 'MRP', otif: 'OTIF',
  's/4hana': 'S/4HANA', hana: 'HANA', scm: 'SCM',
  websockets: 'WebSockets',
  socket: 'Socket',
  // Round37: common brand/acronym casing mangled from lowercase LLM/JD
  // input (Javascript/Php/Mongodb/Ios/Graphql/Devops...) — skills wall
  // natural-writing fault, recruiter search exact brand matters.
  javascript: 'JavaScript', typescript: 'TypeScript', php: 'PHP',
  mongodb: 'MongoDB', ios: 'iOS', graphql: 'GraphQL',
  devops: 'DevOps', mlops: 'MLOps', nlp: 'NLP', genai: 'GenAI',
  openai: 'OpenAI', chatgpt: 'ChatGPT', vlookup: 'VLOOKUP',
  salesforce: 'Salesforce', hubspot: 'HubSpot', wordpress: 'WordPress',
  autocad: 'AutoCAD', solidworks: 'SolidWorks', matlab: 'MATLAB',
  spss: 'SPSS', servicenow: 'ServiceNow', quickbooks: 'QuickBooks',
  freshdesk: 'Freshdesk', zendesk: 'Zendesk', sharepoint: 'SharePoint',
  onedrive: 'OneDrive', powerpoint: 'PowerPoint', nextjs: 'Next.js',
  ms: 'MS', fico: 'FICO', golang: 'Golang',
  // Round81: brand casing mangled (.Net / Powerbi) — recruiter search exact.
  powerbi: 'Power BI', dotnet: '.NET', 'aspnet': 'ASP.NET',
}

// Dotted brands titlecase splits at the dot ("React.JS", "Node.JS",
// "D3.JS" — Alekya v2 critic). Restore brand casing before word casing.
const DOTTED_BRANDS = [
  [/\bs\/4hana\b/gi, 'S/4HANA'],
  [/\breact\.js\b/gi, 'React.js'],
  [/\bnode\.js\b/gi, 'Node.js'],
  [/\bnext\.js\b/gi, 'Next.js'],
  [/\bexpress\.js\b/gi, 'Express.js'],
  [/\bd3\.js\b/gi, 'D3.js'],
  [/\bvue\.js\b/gi, 'Vue.js'],
  [/\bangular\.js\b/gi, 'Angular.js'],
  [/\bnest\.js\b/gi, 'Nest.js'],
  [/\bnuxt\.js\b/gi, 'Nuxt.js'],
  [/\bsocket\.io\b/gi, 'Socket.IO'],
  [/\basp\.net\b/gi, 'ASP.NET'],
  [/(^|\s)\.net\b/gi, '$1.NET'],
  // Version suffixes stay lowercase: "React Router 7.x", "Bootstrap 4.x/5.x".
  [/(\d)\.X\b/g, '$1.x'],
]

const MINOR_WORDS = new Set(['and', 'or', 'of', 'the', 'for', 'in', 'on', 'to', 'with', 'via', 'by'])

/** Acronym-safe titlecase for a skill or category label. */
// Round52: 'constructor'/'toString' jaise naam SKILL_ACRONYM_MAP se
// inherited function utha laate the — wall category/skill function
// ban jaata tha. Sirf own-property acronym chalega.
const acronymOf = (k) => (Object.hasOwn(SKILL_ACRONYM_MAP, k)
  ? SKILL_ACRONYM_MAP[k] : undefined)
export function formatSkillTitleCase(skillStr = '') {
  if (!skillStr || typeof skillStr !== 'string') return ''
  // Whole-string ALL CAPS (headline / category shouted by a parser) is
  // decapped first; acronym map below restores SQL/BI/AI/dbt casing.
  // RERATE2: a single short ALL-CAPS token is an acronym the candidate
  // claimed (ATS, HRIS) — never decap it into Ats/Hris. Only multi-word
  // shouted strings (categories) are decapped.
  const trimmed = skillStr.trim()
  if (/^[A-Z][A-Z0-9+#.-]{1,7}$/.test(trimmed) && !acronymOf(trimmed.toLowerCase())) {
    return trimmed
  }
  const input = skillStr === skillStr.toUpperCase() && /[A-Z]{3,}/.test(skillStr) &&
      /\s/.test(trimmed)
    ? skillStr.toLowerCase()
    : skillStr
  const cased = input.replace(/[A-Za-z][A-Za-z0-9-]*/g, (word, offset) => {
    const low = word.toLowerCase()
    if (acronymOf(low)) return acronymOf(low)
    // Hyphenated compounds: case each part ("root-cause" -> "Root-Cause",
    // "scikit-learn" handled by map above).
    if (word.includes('-')) {
      return word.split('-').map((part) => {
        const pLow = part.toLowerCase()
        if (acronymOf(pLow)) return acronymOf(pLow)
        if (part.length >= 2 && part === part.toUpperCase()) return part
        if (/[A-Z]/.test(part.slice(1))) return part
        return pLow.charAt(0).toUpperCase() + pLow.slice(1)
      }).join('-')
    }
    if (word.length >= 2 && word === word.toUpperCase()) return word
    if (/[A-Z]/.test(word.slice(1))) return word // already mixed-case brand (Power, PySpark handled, DataFrame)
    // A minor word stays small only after a space; not after a slash/hyphen
    // — in "As-Is/To-Be" the To is capital, otherwise
    // "As-Is/to-Be" was made (Sahil baseline-ignore 7.5/10).
    if (offset > 0 && input[offset - 1] === ' ' && MINOR_WORDS.has(low)) return low
    return low.charAt(0).toUpperCase() + low.slice(1)
  })
  return DOTTED_BRANDS.reduce((acc, [re, rep]) => acc.replace(re, rep), cased)
}

// Statistics / experimentation skills never belong in an engineering /
// cloud bucket (critic: Regression + A/B Testing sat under
// "Data Engineering, Quality & Cloud").
const STATS_SKILL_RE = /^(regression|a\/b\b.*|hypothesis testing|statistical analysis|statistics|t-?tests?|anova|chi-?square|experiment(ation)? design|cohort analysis)$/i
const VIZ_SKILL_RE = /^(data visualization|data visualisation|dashboarding|visualization|visualisation)$/i
// "Regression" (exact) and "A/B Testing" are statistics, not software
// regression testing — they also leave a Testing & QA bucket.
const ENGINEERING_CAT_RE = /engineering|cloud|infrastructure|devops|backend|platform|testing|\bqa\b/i
const ANALYTICS_CAT_RE = /domain|analytics|statistics|analysis/i
const BI_CAT_RE = /\bbi\b|reporting|visual/i

/**
 * Normalize a categorized-skills object: acronym-safe casing on category
 * names and skill names, and move mis-bucketed stats/viz skills to the
 * analytics / BI category that already exists (or a clearly named new
 * one). Skill set is never changed — only casing and bucket.
 */
export function normalizeCategorizedSkills(categorized) {
  // Round74: array categorized as-is passthrough hota tha — skills wall
  // mein array category/skill fake. Garbage par khaali object honest.
  if (!categorized || typeof categorized !== 'object' || Array.isArray(categorized)) return {}
  const out = {}
  for (const [cat, items] of Object.entries(categorized)) {
    const cleanCat = formatSkillTitleCase(String(cat || '').replace(/_/g, ' ').trim())
    if (!cleanCat) continue
    // Round52: skill {name:['SQL','Python']} 'SQL,Python' fake skill,
    // true 'True' skill ban jaata tha; sirf asal string naam.
    const list = (Array.isArray(items) ? items : [items])
      .map((s) => formatSkillTitleCase((typeof s === 'string' ? s
        : (s && typeof s === 'object' && !Array.isArray(s)
          ? (typeof s.name === 'string' ? s.name
            : (typeof s.keyword === 'string' ? s.keyword : '')) : '')).trim()))
      .filter(Boolean)
    out[cleanCat] = [...(Object.hasOwn(out, cleanCat) ? out[cleanCat] : []), ...list]
  }
  const findCat = (re) => Object.keys(out).find((c) => re.test(c))
  const move = (skillRe, targetRe, fallbackCat) => {
    for (const cat of Object.keys(out)) {
      if (!ENGINEERING_CAT_RE.test(cat) && targetRe.test(cat)) continue
      const staying = []
      for (const skill of out[cat]) {
        const base = skill.replace(/\s*\(.*\)\s*$/, '').trim()
        if (skillRe.test(base) && ENGINEERING_CAT_RE.test(cat)) {
          const target = findCat(targetRe) || fallbackCat
          if (!Object.hasOwn(out, target)) out[target] = []
          if (!out[target].some((s) => s.toLowerCase() === skill.toLowerCase())) out[target].push(skill)
        } else {
          staying.push(skill)
        }
      }
      out[cat] = staying
    }
  }
  move(STATS_SKILL_RE, ANALYTICS_CAT_RE, 'Statistics & Analytics')
  move(VIZ_SKILL_RE, BI_CAT_RE, 'BI & Reporting')
  // Round81: dedupe is global across categories (SQL under Languages
  // AND Tools rendered twice); first category keeps the skill, the
  // unique set never shrinks. Symbol-aware key: C/C++/C# stay distinct.
  const seenGlobal = new Set()
  for (const cat of Object.keys(out)) {
    out[cat] = out[cat].filter((s) => {
      const k = s.toLowerCase().replace(/[^a-z0-9+#.]+/g, '')
      if (!k || seenGlobal.has(k)) return false
      seenGlobal.add(k)
      return true
    })
    if (out[cat].length === 0) delete out[cat]
  }
  return out
}

export default { SKILL_ACRONYM_MAP, formatSkillTitleCase, normalizeCategorizedSkills }

/**
 * Hard/soft skill classification (28 Dec live, Alekya): soft skills
 * hard bank mein ja rahe the ("Communication" = tool) aur 3-shabd wale
 * asal tools hard nahi maane ja rahe the ("Microsoft Power BI",
 * "Google Cloud Platform"). Ek hi lexicon dono classifiers ke liye.
 * Functional/JD keywords (Data Analysis, Project Management, Agile)
 * soft NAHI hain — JD coverage USP hai, woh hard/functional rahenge.
 */
const SOFT_SKILL_PHRASES = new Set([
  'communication', 'communications', 'communication skills', 'verbal communication',
  'written communication', 'interpersonal skills', 'interpersonal communication',
  'leadership', 'team leadership', 'people leadership', 'teamwork', 'team work',
  'collaboration', 'team collaboration', 'cross functional collaboration',
  'cross-functional collaboration', 'problem solving', 'critical thinking',
  'time management', 'stakeholder management', 'stakeholder engagement',
  'people management', 'conflict resolution', 'negotiation', 'negotiation skills',
  'presentation skills', 'presentations', 'public speaking', 'active listening',
  'adaptability', 'creativity', 'attention to detail', 'detail oriented',
  'decision making', 'emotional intelligence', 'mentoring', 'coaching',
  'empathy', 'patience', 'work ethic', 'self motivation', 'self motivated',
  'organizational skills', 'organisation skills', 'multitasking', 'flexibility',
  'interpersonal', 'soft skills', 'people skills', 'relationship building',
  'team player', 'fast learner', 'quick learner', 'positive attitude',
  'customer service', 'client relations', 'stakeholder communication',
])
const SOFT_SKILL_TOKENS = new Set([
  'communication', 'communications', 'leadership', 'teamwork', 'collaboration',
  'interpersonal', 'empathy', 'patience', 'adaptability', 'creativity',
  'mentoring', 'coaching', 'negotiation', 'multitasking', 'flexibility',
])
const HARD_TOOL_TOKENS = new Set([
  'sql', 'python', 'tableau', 'excel', 'salesforce', 'sap', 'oracle', 'microsoft',
  'aws', 'azure', 'gcp', 'kafka', 'spark', 'pyspark', 'airflow', 'snowflake',
  'databricks', 'looker', 'dbt', 'jira', 'confluence', 'git', 'github', 'docker',
  'kubernetes', 'react', 'angular', 'vue', 'node', 'nodejs', 'java', 'javascript',
  'typescript', 'html', 'css', 'graphql', 'mongodb', 'postgresql', 'postgres',
  'mysql', 'redis', 'elasticsearch', 'terraform', 'jenkins', 'linux', 'hadoop',
  'hive', 'presto', 'trino', 'bigquery', 'redshift', 'teradata', 'alteryx',
  'ssis', 'ssrs', 'ssas', 'vba', 'dax', 'power', 'bi', 'etl', 'elt', 'api',
  'apis', 'rest', 'pandas', 'numpy', 'tensorflow', 'pytorch', 'scikit',
  'sharepoint', 'servicenow', 'workday', 'netsuite', 'hubspot', 'marketo',
  'epic', 'cerner', 'hl7', 'fhir', 'hipaa', 'gaap', 'ifrs', 'quickbooks',
  'kinaxis', 'anaplan', 'coupa', 'ariba', 'selenium', 'cypress', 'jest',
  'pytest', 'ansible', 'helm', 'prometheus', 'grafana', 'splunk', 'tableau',
  'qlik', 'microstrategy', 'cognos', 'informatica', 'talend', 'fivetran',
  'stitch', 'segment', 'amplitude', 'mixpanel', 'google', 'amazon', 'apache',
  'cloud', 'platform', 'warehouse', 'database', 'crm', 'erp', 'ats', 'hris',
])
const skillNorm = (s) => (typeof s === 'string' ? s : '').trim().toLowerCase()
  .replace(/[-_/]+/g, ' ').replace(/\s+/g, ' ').trim()
export function isSoftSkillName(skill) {
  const norm = skillNorm(skill)
  if (!norm) return false
  if (SOFT_SKILL_PHRASES.has(norm)) return true
  const tokens = norm.split(' ')
  if (tokens.some((t) => HARD_TOOL_TOKENS.has(t))) return false
  // "Strong Communication", "Team Leadership Skills" — soft token + filler
  const filler = new Set(['strong', 'excellent', 'good', 'skills', 'skill', 'abilities', 'ability'])
  return tokens.length <= 3 && tokens.some((t) => SOFT_SKILL_TOKENS.has(t)) &&
    tokens.every((t) => SOFT_SKILL_TOKENS.has(t) || filler.has(t) || t === 'team' || t === 'people')
}
export function hasHardToolToken(skill) {
  const raw = typeof skill === 'string' ? skill.trim() : ''
  if (!raw) return false
  if (/[#+]|\.js$/i.test(raw) || /\d/.test(raw) || /[a-z][A-Z]/.test(raw)) return true
  return skillNorm(raw).split(' ').some((t) => HARD_TOOL_TOKENS.has(t))
}

/**
 * Skill dedupe (28 Dec live): wall/chips mein "SQL", "sql", "Power BI",
 * "power-bi" duplicates dikh rahe the. Case/punctuation-insensitive key,
 * pehli display form bachi, unique skill kabhi drop nahi (USP wall).
 */
export function skillDedupeKey(skill) {
  const raw = typeof skill === 'string' ? skill
    : (skill && typeof skill === 'object' ? (skill.name || skill.skill || skill.keyword || '') : '')
  return String(raw).toLowerCase().replace(/[^a-z0-9+#]/g, '')
}
export function dedupeSkillList(list) {
  const seen = new Set()
  const out = []
  for (const item of Array.isArray(list) ? list : []) {
    const key = skillDedupeKey(item)
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(typeof item === 'string' ? item.trim() : item)
  }
  return out
}
export function dedupeCategorizedSkills(categorized) {
  if (!categorized || typeof categorized !== 'object' || Array.isArray(categorized)) return categorized
  const seen = new Set()
  const out = { ...categorized }
  for (const [cat, list] of Object.entries(categorized)) {
    if (!Array.isArray(list)) continue
    out[cat] = list.filter((item) => {
      const key = skillDedupeKey(item)
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    }).map((item) => (typeof item === 'string' ? item.trim() : item))
  }
  if (typeof out.totalCount === 'number') {
    out.totalCount = Object.entries(out)
      .filter(([, v]) => Array.isArray(v)).reduce((a, [, v]) => a + v.length, 0)
  }
  return out
}
