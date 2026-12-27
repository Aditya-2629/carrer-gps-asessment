/**
 * JD grounding gate (Point 9, 27 Dec 2026 IST) — zero-paid code check.
 * Extracted skill asal JD text mein hona chahiye; invented skill bucket
 * mein nahi ghusegi. Synonym galti se reject na ho, isliye alias table +
 * token-containment (order-free, halka stem) dono raaste hain.
 * JD text khaali/chhota (<50 chars) ho to verify mumkin nahi — skill
 * rakho, 'unverifiable' flag karo (quality girane wala tod-phod guard).
 * Rollback flag: JD_GROUNDING_GATE=off ya options.groundingGate===false.
 */
export const jdGroundingEnabled = (options = {}) =>
  options?.groundingGate !== false &&
  !['0', 'false', 'no', 'off'].includes(String(process.env.JD_GROUNDING_GATE || 'on').trim().toLowerCase())

// canonical -> JD mein milne wale roop (chhota alias bhi, lamba bhi)
const ALIASES = {
  javascript: ['javascript', 'js', 'ecmascript'],
  typescript: ['typescript', 'ts'],
  'node.js': ['node.js', 'nodejs', 'node'],
  'react': ['react', 'react.js', 'reactjs'],
  'angular': ['angular', 'angularjs'],
  'vue.js': ['vue.js', 'vuejs', 'vue'],
  kubernetes: ['kubernetes', 'k8s'],
  postgresql: ['postgresql', 'postgres', 'psql'],
  'amazon web services': ['amazon web services', 'aws'],
  aws: ['aws', 'amazon web services'],
  'google cloud platform': ['google cloud platform', 'google cloud', 'gcp'],
  gcp: ['gcp', 'google cloud'],
  'microsoft azure': ['microsoft azure', 'azure'],
  azure: ['azure', 'microsoft azure'],
  'machine learning': ['machine learning', 'ml'],
  'artificial intelligence': ['artificial intelligence', 'ai'],
  'natural language processing': ['natural language processing', 'nlp'],
  'rest api': ['rest api', 'restful', 'rest apis', 'rest'],
  'rest apis': ['rest apis', 'rest api', 'restful', 'rest'],
  'ci/cd': ['ci/cd', 'ci cd', 'continuous integration', 'continuous delivery', 'continuous deployment'],
  'power bi': ['power bi', 'powerbi'],
  'microsoft excel': ['microsoft excel', 'excel', 'ms excel'],
  excel: ['excel', 'microsoft excel'],
  'sql server': ['sql server', 'mssql', 'microsoft sql server'],
  'electronic health record': ['electronic health record', 'ehr', 'emr'],
  ehr: ['ehr', 'electronic health record'],
  'hipaa compliance': ['hipaa'],
  hipaa: ['hipaa'],
  'a/b testing': ['a/b testing', 'ab testing', 'a b testing'],
  'data visualization': ['data visualization', 'data visualisation', 'visualization', 'visualisation'],
  'stakeholder management': ['stakeholder'],
  'requirements gathering': ['requirements gathering', 'gather requirements', 'requirement gathering'],
  'user acceptance testing': ['user acceptance testing', 'uat'],
  uat: ['uat', 'user acceptance testing'],
  'quality assurance': ['quality assurance', 'qa'],
  'supply chain management': ['supply chain'],
  'inventory management': ['inventory'],
  'root cause analysis': ['root cause'],
  'process improvement': ['process improvement', 'improve processes', 'process improvements'],
  'statistical analysis': ['statistical analysis', 'statistics', 'statistical'],
  'data analysis': ['data analysis', 'analyse data', 'analyze data', 'analyzing data', 'analysing data', 'data analytics'],
  'data analytics': ['data analytics', 'data analysis', 'analytics'],
  'etl': ['etl', 'extract transform load'],
  'data warehousing': ['data warehousing', 'data warehouse'],
  'business intelligence': ['business intelligence', 'bi tools', 'bi reporting'],
  'financial modeling': ['financial modeling', 'financial modelling', 'financial models'],
  'project management': ['project management', 'manage projects', 'managing projects'],
  'agile methodologies': ['agile'],
  agile: ['agile'],
  'scrum': ['scrum'],
  'c#': ['c#', 'c sharp', 'csharp'],
  'c++': ['c++'],
  '.net': ['dotnet', 'asp.net'],
  'asp.net': ['asp.net', 'dotnet'],
  'spring boot': ['spring boot', 'spring'],
  'apache spark': ['apache spark', 'spark'],
  'apache kafka': ['apache kafka', 'kafka'],
  'apache airflow': ['apache airflow', 'airflow'],
  'google analytics': ['google analytics', 'ga4'],
  'search engine optimization': ['search engine optimization', 'seo'],
  seo: ['seo', 'search engine optimization'],
}

// '.' separator hai (Python. / Node.js dono sahi pakdein); dono taraf
// ek jaisa norm hota hai isliye node.js -> 'node js' match ho jata hai.
const norm = (s) => ` ${String(s || '').toLowerCase().replace(/[^a-z0-9+#/]+/g, ' ').replace(/\s+/g, ' ')} `
const stem = (w) => w.length > 5 ? w.replace(/(ing|edly|ed|es|s)$/, '') : w
const STOP = new Set(['and', 'the', 'for', 'with', 'management', 'development', 'skills', 'skill', 'tools', 'tool', 'experience', 'knowledge', 'proficiency', 'expertise', 'using', 'based', 'driven'])

/** Ek skill JD text mein grounded hai ya nahi. */
export function isSkillGroundedInJd(skill, jdText) {
  const raw = String(skill || '').trim()
  const text = String(jdText || '')
  if (!raw) return { grounded: false, via: 'empty_skill' }
  if (text.trim().length < 50) return { grounded: true, via: 'unverifiable_short_jd' }
  const hay = norm(text)
  const forms = ALIASES[raw.toLowerCase()] || [raw.toLowerCase()]
  for (const f of forms) {
    const needle = norm(f).trim()
    if (needle && hay.includes(` ${needle} `)) return { grounded: true, via: f === raw.toLowerCase() ? 'exact' : 'alias' }
    // c#, c++, node.js jaise symbol wale roop raw text mein dekho
    if (/[+#]/.test(f) && text.toLowerCase().includes(f)) return { grounded: true, via: 'symbol' }
  }
  // Token containment: skill ke saare arth-wale shabd JD mein kahin bhi
  // (order alag chalega, halka stem chalega). Ek-shabd skill yahan nahi
  // aayegi — uske liye exact/alias hi saboot hai, warna 'data' jaisi
  // aam cheez har JD mein grounded ban jayegi.
  const tokens = norm(raw).trim().split(' ').filter((w) => w.length > 2 && !STOP.has(w))
  if (tokens.length >= 2) {
    const hayTokens = new Set(hay.trim().split(' ').map(stem))
    if (tokens.every((t) => hayTokens.has(stem(t)) || hay.includes(` ${t} `))) {
      return { grounded: true, via: 'token_containment' }
    }
    // Acronym: "Electronic Health Record" -> EHR JD mein
    const acronym = tokens.map((t) => t[0]).join('')
    if (acronym.length >= 3 && hay.includes(` ${acronym} `)) return { grounded: true, via: 'acronym' }
  }
  return { grounded: false, via: 'not_in_jd' }
}

/**
 * Ek JD ki skill list par gate. Return {kept, dropped, unverifiable}.
 * Rollback (gate off) par sab kept, dropped khaali.
 */
export function groundSkillsForJd(skills = [], jdText = '', options = {}) {
  const list = [...new Set((Array.isArray(skills) ? skills : []).filter(Boolean))]
  if (!jdGroundingEnabled(options)) {
    return { kept: list, dropped: [], unverifiable: 0, gateEnabled: false }
  }
  const kept = [], dropped = []
  let unverifiable = 0
  for (const skill of list) {
    const r = isSkillGroundedInJd(skill, jdText)
    if (r.via === 'unverifiable_short_jd') unverifiable++
    ;(r.grounded ? kept : dropped).push(skill)
  }
  return { kept, dropped, unverifiable, gateEnabled: true }
}

export default { isSkillGroundedInJd, groundSkillsForJd, jdGroundingEnabled }
