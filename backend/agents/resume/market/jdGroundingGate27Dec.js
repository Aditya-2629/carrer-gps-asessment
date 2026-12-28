// Round68: array/object garbage asal text nahi — string-only guard.
const s68=(v)=>typeof v==='string'?v:''
/**
 * JD grounding gate (Point 9, 27 Dec 2026 IST) — zero-paid code check.
 * An extracted skill must be in the real JD text; an invented skill will not
 * enter the bucket. So a synonym is not rejected by mistake, there are two paths:
 * the alias table + token-containment (order-free, light stem).
 * If the JD text is empty/small (<50 chars), verification is not possible — keep
 * the skill and flag it 'unverifiable' (a break-test guard against lowering quality).
 * Rollback flag: JD_GROUNDING_GATE=off or options.groundingGate===false.
 */
export const jdGroundingEnabled = (options = {}) =>
  options?.groundingGate !== false &&
  !['0', 'false', 'no', 'off'].includes(String(process.env.JD_GROUNDING_GATE || 'on').trim().toLowerCase())

// canonical -> forms found in the JD (short alias and long form)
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

// '.' is a separator (so Python. / Node.js are both caught correctly); both sides
// get the same norm, so node.js -> 'node js' matches.
const norm = (s) => ` ${s68(s).toLowerCase().replace(/[^a-z0-9+#/]+/g, ' ').replace(/\s+/g, ' ')} `
const stem = (w) => w.length > 5 ? w.replace(/(ing|edly|ed|es|s)$/, '') : w
const STOP = new Set(['and', 'the', 'for', 'with', 'management', 'development', 'skills', 'skill', 'tools', 'tool', 'experience', 'knowledge', 'proficiency', 'expertise', 'using', 'based', 'driven'])

/** Whether one skill is grounded in the JD text. */
export function isSkillGroundedInJd(skill, jdText) {
  const raw = s68(skill).trim()
  const text = s68(jdText)
  if (!raw) return { grounded: false, via: 'empty_skill' }
  if (text.trim().length < 50) return { grounded: true, via: 'unverifiable_short_jd' }
  const hay = norm(text)
  const forms = ALIASES[raw.toLowerCase()] || [raw.toLowerCase()]
  for (const f of forms) {
    const needle = norm(f).trim()
    if (needle && hay.includes(` ${needle} `)) return { grounded: true, via: f === raw.toLowerCase() ? 'exact' : 'alias' }
    // look for symbol forms like c#, c++, node.js in the raw text
    if (/[+#]/.test(f) && text.toLowerCase().includes(f)) return { grounded: true, via: 'symbol' }
  }
  // Token containment: all the meaningful words of the skill anywhere in the JD
  // (a different order is fine, a light stem is fine). A one-word skill does not
  // come here — for it, exact/alias is the only proof, otherwise a common thing
  // like 'data' would become grounded in every JD.
  const tokens = norm(raw).trim().split(' ').filter((w) => w.length > 2 && !STOP.has(w))
  if (tokens.length >= 2) {
    const hayTokens = new Set(hay.trim().split(' ').map(stem))
    if (tokens.every((t) => hayTokens.has(stem(t)) || hay.includes(` ${t} `))) {
      return { grounded: true, via: 'token_containment' }
    }
    // Acronym: "Electronic Health Record" -> EHR in the JD
    const acronym = tokens.map((t) => t[0]).join('')
    if (acronym.length >= 3 && hay.includes(` ${acronym} `)) return { grounded: true, via: 'acronym' }
  }
  return { grounded: false, via: 'not_in_jd' }
}

/**
 * Gate on one JD's skill list. Returns {kept, dropped, unverifiable}.
 * On rollback (gate off), everything is kept and dropped is empty.
 */
export function groundSkillsForJd(skills = [], jdText = '', options = {}) {
  const list = [...new Set((Array.isArray(skills) ? skills : []).filter((x)=>typeof x==='string'&&x.trim()))]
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
