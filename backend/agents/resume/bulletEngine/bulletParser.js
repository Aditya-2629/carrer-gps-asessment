/**
 * Bullet Parser / Classifier — Evidence-First Bullet Engine (22 Dec 2026).
 *
 * Pure deterministic code: no LLM, no I/O. Code classifies what a bullet
 * actually proves; the model (later, live GPT-OSS) only writes text from
 * the light brief this engine produces. Reuses rewriteGuards primitives
 * (tense detection incl. irregular verbs, word-boundary skill matching,
 * exact number tokens, non-use context) instead of duplicating them.
 *
 * provenSkills = skills named as work performed IN this bullet.
 * claimedOnlySkills = skills in summary / Skills section that no bullet
 * proves. Claimed is never silently promoted to proven.
 */

import {
  detectVerbTense,
  wordBoundaryIncludes,
  isNonUseForSkill,
  extractNumberTokens,
  foldUnicode,
  CURATED_SKILL_VOCAB,
  vocabSkillInText,
  stripBulletMarker,
} from '../validation/rewriteGuards.js'
import { derivablePercents } from './metricLadder.js'

// isNonUseForSkill lives in rewriteGuards (pure leaf) so anchorScore.js
// can reuse it without a bulletParser<->metricLadder cycle; re-exported
// here for existing callers.
export { isNonUseForSkill }

// Domain / data vocab beyond the curated tech list in rewriteGuards.
// HIPAA/DAX/Pandas-class keywords are exactly the ones retention and
// domain-weight checks must see.
export const EXTRA_SKILL_VOCAB = [
  'Pandas', 'NumPy', 'DAX', 'Power Query', 'Power Pivot', 'VBA', 'Macros',
  'HIPAA', 'EDI', 'HL7', 'FHIR', 'ICD-10', 'CPT', 'Medicaid', 'Medicare',
  'EHR', 'EMR', 'BRD', 'FRD', 'UAT', 'SRS', 'Agile', 'Scrum', 'Kanban',
  'Jira', 'Confluence', 'ServiceNow', 'Salesforce', 'SAP', 'Workday',
  'Oracle', 'SQL Server', 'SSIS', 'SSRS', 'Informatica', 'Alteryx',
  'Looker', 'SharePoint', 'Figma', 'GitHub', 'GitLab', 'CI/CD', 'REST API',
  'ETL', 'ELT', 'Data Modeling', 'Data Modelling', 'Requirements Gathering',
  'Stakeholder Management', 'Root Cause Analysis', 'Process Mapping',
  'Inventory Management', 'Supply Chain', 'Procurement', 'Logistics',
  'Forecasting', 'Demand Planning', 'Warehouse Management', 'WMS', 'TMS',
  'ERP', 'CRM', 'KPI', 'A/B Testing', 'Statistical Analysis',
  'Machine Learning', 'Scikit-learn', 'TensorFlow', 'PyTorch',
  'Google Analytics', 'SEO', 'SEM', 'HubSpot', 'Marketo', 'C++', 'C#',
  'Financial Modeling', 'Financial Modelling', 'FP&A', 'KYC', 'AML',
  'PCI-DSS', 'SOX', 'GAAP', 'Reconciliation',
]

export const ALL_SKILL_VOCAB = [...new Set([...CURATED_SKILL_VOCAB, ...EXTRA_SKILL_VOCAB])]

// Generic function words a rewrite may use descriptively (logistics,
// forecasting, KPI): undeclared use is a review, not a hard-claim
// error, unless the candidate claims them / the plan targets them.
// Shared by bulletGuards (judge) and claimCalibration (repair).
export const GENERIC_FUNCTION_SKILLS = new Set([
  'agile', 'scrum', 'kanban', 'brd', 'frd', 'uat', 'srs', 'etl', 'elt',
  'data modeling', 'data modelling', 'requirements gathering',
  'stakeholder management', 'root cause analysis', 'process mapping',
  'inventory management', 'supply chain', 'procurement', 'logistics',
  'forecasting', 'demand planning', 'warehouse management', 'erp',
  'crm', 'kpi', 'a/b testing', 'statistical analysis',
  'financial modeling', 'financial modelling', 'reconciliation', 'macros',
])

// Synonym pairs for retention: renaming Postgres -> PostgreSQL is not a
// keyword drop; dropping Pandas entirely is.
export const SKILL_ALIASES = {
  postgres: 'postgresql', postgresql: 'postgres',
  powerbi: 'power bi', 'power-bi': 'power bi', 'power bi': 'powerbi',
  js: 'javascript', javascript: 'js',
  css: 'css3', css3: 'css', // CSS3 present => CSS is not missing (Alekya 28 Dec)
  ts: 'typescript', typescript: 'ts',
  k8s: 'kubernetes', kubernetes: 'k8s',
  golang: 'go', go: 'golang',
  'node.js': 'node', node: 'node.js', nodejs: 'node.js',
  'react.js': 'react', react: 'react.js',
  mongo: 'mongodb', mongodb: 'mongo',
  'ms excel': 'excel', 'microsoft excel': 'excel', excel: 'ms excel',
  'etl/elt': 'etl',
  // NOTE: ETL and ELT are different process orders — never aliases
  // (critic round: ETL -> ELT rewrite passed retention as a rename).
}

/** Alias-aware canonical key: Postgres == PostgreSQL, PowerBI == Power BI. */
const SKILL_CANONICAL = {
  postgres: 'postgresql', powerbi: 'powerbi', 'power-bi': 'powerbi',
  js: 'javascript', ts: 'typescript', k8s: 'kubernetes', go: 'golang', css3: 'css',
  node: 'nodejs', 'node.js': 'nodejs', react: 'reactjs', 'react.js': 'reactjs',
  mongo: 'mongodb', excel: 'msexcel', 'ms excel': 'msexcel',
  'microsoft excel': 'msexcel', 'etl/elt': 'etl',
}
// Round65: ['SQL'] String() se asal skill key/proof fake — string-only.
const s65 = (v) => (typeof v === 'string' ? v : '')
export function canonicalSkillKey(skill = '') {
  const k = s65(skill).toLowerCase().trim().replace(/\s+/g, ' ')
  const canon = SKILL_CANONICAL[k] || k
  return canon.replace(/[\s-]+/g, '')
}
export function sameSkill(a, b) {
  const ka = canonicalSkillKey(a)
  return ka !== '' && ka === canonicalSkillKey(b)
}

/**
 * Alias present as its own token. Verify9 Lane A: alias "js" matched
 * the ".js" suffix of "React.js 19", so a declared React.js weave
 * read as an undeclared JavaScript weave. An alias occurrence glued
 * to a dotted name (preceded by '.' or alphanumerics) is part of
 * that name, not the alias skill.
 */
export function skillAliasInText(skill, text) {
  const alias = SKILL_ALIASES[s65(skill).toLowerCase().trim()]
  if (!alias) return false
  const clean = foldUnicode(s65(text))
  const esc = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // Hyphen-compound is not the alias: "go-live" is not Go/Golang,
  // "data-driven" is not a Data skill alias (28 Dec Darshan replay:
  // every go-live bullet read as an undeclared Golang weave).
  return new RegExp(`(?<![A-Za-z0-9.-])${esc}(?![A-Za-z0-9+#-])`, 'i').test(clean)
    && !isNonUseForSkill(alias, clean)
}

const WEAK_OPENERS = [
  'responsible for', 'worked on', 'helped with', 'helped', 'assisted',
  'participated in', 'participated', 'involved in', 'tasked with',
  'supported', 'handled', 'did', 'made', 'used', 'utilized', 'utilised',
]

const LED_RE = /\b(led|lead|leads|leading|owned|own|owns|sole\s+owner|owner\s+of|spearheaded|directed|headed|drove|managed\s+(?:a\s+)?(?:team|group|\d)|team\s+of\s+\d|end-to-end\s+ownership|solely\s+responsible|single-handedly)\b/i
const CONTRIBUTED_RE = /\b(contributed|contributing|collaborated|collaborating|partnered|partnering|co-led|co-developed|co-authored|worked\s+with|working\s+with|cross-functional|as\s+part\s+of\s+(?:a\s+)?team|team\s+effort|jointly)\b/i
const SUPPORTED_RE = /\b(supported|supporting|assisted|assisting|helped|helping|provided\s+support|participated|shadowed)\b/i

const RESULT_RE = /\b(reduc\w*|increas\w*|improv\w*|cut\w*|sav\w*|achiev\w*|deliver\w*|resulting\s+in|leading\s+to|enabl\w*|boost\w*|lower\w*|rais\w*|accelerat\w*|eliminat\w*|prevent\w*|grew|grow\w*|drove\s+\w+\s+(?:up|down)|brought\s+down|shrank|shrink\w*|halv\w*|doubl\w*|tripl\w*|dropped|fell|freeing|freed|saving|saved|shorten\w*|streamlin\w*|automat\w*)\b/i
const OUTCOME_NOUN_RE = /\b(accuracy|efficiency|turnaround|adoption|satisfaction|retention|revenue|cost|savings|quality|compliance|uptime|coverage|throughput|productivity|error\s+rate|defect\s+rate|defects?|errors?|delays?|backlog|effort|run\s+times?|turnaround\s+time|manual\s+work|hours?\s+(?:a|per)\s+(?:week|month|day))\b/i
const PROBLEM_RE = /\b(manual|error-prone|bottleneck|backlog|inconsistent|fragmented|duplicate|duplicated|slow|inefficient|delay(?:ed|s)?|gap|issue|challenge|problem|risk|outdated|legacy|broken|failing|missed\s+deadlines?|no\s+visibility|lack\s+of)\b/i
const DUTY_RE = /\b(responsible\s+for|day-to-day|daily\s+operations|routine|ongoing|maintain(?:ed|s|ing)?|monitor(?:ed|s|ing)?|handle[sd]?|handling|respond(?:ed|s|ing)?\s+to|attend(?:ed|s|ing)?|participate[sd]?)\b/i
const FREQUENCY_RE = /\b(daily|weekly|monthly|quarterly|annually|yearly|per\s+(?:day|week|month|quarter)|every\s+(?:day|week|month|sprint))\b/i
const STAKEHOLDER_RE = /\b(stakeholders?|leadership|executives?|clients?|customers?|users?|departments?|teams?|vendors?|providers?|clinicians?|managers?|directors?|cross-functional)\b/gi
const ORG_SCOPE_RE = /\b(enterprise-wide|company-wide|organi[sz]ation-wide|across\s+(?:the\s+)?(?:company|organi[sz]ation|business|regions?|countries|markets|departments|teams)|global(?:ly)?|nationwide|multi-site|multi-region)\b/i

function firstWords(text, n = 3) {
  return foldUnicode(text).trim().split(/\s+/).slice(0, n).join(' ')
}


/** Skills proven by work performed in this one bullet (non-use excluded). */
// Verb-form proof: a skill named as a noun phrase in the Skills section
// is proven when the bullet performs it as a verb. "Gather requirements
// from planning stakeholders" proves Requirements Gathering — the exact
// phrase never appears, so exact matching called it claimed-only and
// the planner parked it prep-doc-only (critic, 22 Dec 2026).
const SKILL_VERB_FORM_PATTERNS = [
  { skill: 'requirements gathering', re: /\b(?:gather|gathered|gathering|elicit|elicited|eliciting|capture|captured|capturing|collect|collected|collecting|document|documented|documenting|define|defined|defining)\w*\s+(?:\w+\s+){0,2}?requirements?\b/i },
  { skill: 'kpi development', re: /\b(?:build|built|building|create|created|creating|design|designed|designing|develop|developed|developing|define|defined|defining|set\s+up|track|tracked|tracking)\w*\b[^.;]{0,100}\bkpis?\b|\b(?:dashboards?|reports?)\b[^.;]{0,60}\bkpis?\b|\bkpis?\b[^.;]{0,40}\b(?:dashboards?|reports?)\b/i },
  { skill: 'data governance', re: /\b(?:governance|data\s+definitions?|data\s+dictionary|lineage|stewardship)\b/i },
  { skill: 'data validation', re: /\bvalidation\b[^.;]{0,30}\b(?:checks?|tests?|rules?)\b|\bvalidat\w+\b[^.;]{0,30}\b(?:data|datasets?|records?|inputs?)\b/i },
  { skill: 'data reconciliation', re: /\breconcil\w+\b/i },
  { skill: 'root-cause analysis', re: /\broot[- ]cause\b/i },
  { skill: 'root cause analysis', re: /\broot[- ]cause\b/i },
  { skill: 'a/b & hypothesis testing', re: /\ba\/b\s+tests?\b|\bhypothesis\s+tests?\b|\bt-?tests?\b/i },
  { skill: 'a/b testing', re: /\ba\/b\s+tests?\b/i },
  { skill: 'agile/scrum', re: /\bagile\b|\bscrum\b/i },
  { skill: 'variance analysis', re: /\bvariances?\b[^.;]{0,30}\b(?:analysis|analy[sz]\w*|trends?)\b|\banaly[sz]\w+\b[^.;]{0,30}\bvariances?\b/i },
  { skill: 'cohort analysis', re: /\bcohort\b/i },
  { skill: 'demand planning', re: /\bdemand\s+(?:forecast\w*|planning|prediction)\b/i },
  { skill: 'inventory management', re: /\binventory\b[^.;]{0,40}\b(?:kpis?|dashboards?|forecast\w*|excess|levels?)\b/i },
  { skill: 'supply chain analytics', re: /\bsupply\s+chain\b/i },
  { skill: 'manufacturing analytics', re: /\bmanufacturing\b[^.;]{0,40}\b(?:data|inventory|analytics|reports?)\b/i },
  { skill: 'erp data', re: /\berp\b/i },
  { skill: 'prompt engineering', re: /\bprompts?\b[^.;]{0,30}\b(?:tuned|tuning|grounded|design\w*|engineer\w*)\b|\btuned\s+prompts?\b/i },
  { skill: 'llm apis', re: /\brag\s+pipeline\b|\bembeddings?\b[^.;]{0,30}\bvector\b/i },
]
export function skillProvenByVerbForm(skill, text) {
  const low = s65(skill).toLowerCase().trim()
  const hit = SKILL_VERB_FORM_PATTERNS.find((p) => p.skill === low)
  if (hit) return hit.re.test(foldUnicode(text))
  // Generic: "<Object> <verb-noun>" skill ("Requirements Gathering",
  // "Stakeholder Management", "Process Mapping") proven by verb form +
  // object noun in either order within a short window.
  const m = low.match(/^(.+?)\s+(gathering|management|mapping|development|analysis|testing|planning|reporting|modeling|modelling)$/)
  if (!m) return false
  const object = m[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const verbStem = { gathering: 'gather', management: 'manag', mapping: 'map', development: 'develop', analysis: 'analy[sz]', testing: 'test', planning: 'plan', reporting: 'report', modeling: 'model', modelling: 'model' }[m[2]]
  const clean = foldUnicode(text)
  return new RegExp(`\\b${verbStem}\\w*\\b[^.;]{0,40}\\b${object}\\b`, 'i').test(clean) ||
    new RegExp(`\\b${object}\\b[^.;]{0,40}\\b${verbStem}\\w*\\b`, 'i').test(clean)
}

export function provenSkillsInBullet(text, knownSkills = []) {
  const clean = foldUnicode(s65(text))
  const found = []
  const seen = new Set()
  const candidates = [...ALL_SKILL_VOCAB, ...(Array.isArray(knownSkills) ? knownSkills : [])]
  for (const skill of candidates) {
    const name = s65(skill).trim()
    // Single-letter skills (C, R) only when explicitly known — the
    // word-boundary matcher demands the uppercase standalone form, so
    // "C++" never proves "C" and a stray letter never proves "R".
    if (!name || (name.length < 2 && !(Array.isArray(knownSkills) ? knownSkills : []).some((k) => s65(k).trim() === name))) continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    let inText = ALL_SKILL_VOCAB.includes(name)
      ? vocabSkillInText(clean, name)
      : wordBoundaryIncludes(clean, name)
    if (!inText && skillAliasInText(name, clean)) inText = true
    // Verb-form proof only for skills the caller actually tracks
    // (Skills section / target list): expanding the whole vocab by verb
    // form would create retention obligations for phrases never written.
    if (!inText && (Array.isArray(knownSkills) ? knownSkills : []).some((k) => s65(k).trim().toLowerCase() === key) &&
        skillProvenByVerbForm(name, clean)) inText = true
    if (!inText) continue
    // Licence/invoice/migration-away mention is not proof of use.
    if (isNonUseForSkill(name, clean)) continue
    seen.add(key)
    found.push(name)
  }
  // Prefer the longest form when both match ("Power BI" over "BI"-class dupes,
  // "REST API" over "REST"): drop a skill fully contained in another found one.
  // Word-boundary containment only: "C++" contains the letter C but
  // does not contain the skill C (critic round).
  return found.filter((s) => !found.some(
    (o) => o !== s && o.length > s.length && wordBoundaryIncludes(o, s)
  ))
}

export function detectOwnership(text) {
  const clean = stripBulletMarker(s65(text))
  // Order matters: "contributed to a team led by..." is contributed, and
  // "co-led" is contributed, never solo led.
  if (/\bco-led\b/i.test(clean)) return { ownership: 'contributed', evidence: 'co-led' }
  // Data-subject result verbs are not candidate ownership: "a small
  // share of categories and regions drove most of the variance" and
  // "the same segment leading" describe the data, not who led work.
  // drove/leading only count as ownership at candidate-subject
  // position (bullet opener, or after and/then/;/,).
  const led = [...clean.matchAll(new RegExp(LED_RE.source, 'gi'))].find((m) =>
    !(/^(drove|leading)$/i.test(m[0]) &&
      !/(?:^|[.;]\s*|,\s*(?:and\s+)?|\band\s+|\bthen\s+)$/i.test(clean.slice(0, m.index)))) || null
  const contributed = clean.match(CONTRIBUTED_RE)
  const supported = clean.match(SUPPORTED_RE)
  const opener = firstWords(clean, 2).toLowerCase()
  if (/^(supported|assisted|helped|participated)\b/.test(opener)) {
    return { ownership: 'supported', evidence: opener.split(' ')[0] }
  }
  if (/^(contributed|collaborated|partnered)\b/.test(opener)) {
    return { ownership: 'contributed', evidence: opener.split(' ')[0] }
  }
  if (led && !contributed) return { ownership: 'led', evidence: led[0] }
  if (contributed && !led) return { ownership: 'contributed', evidence: contributed[0] }
  if (led && contributed) {
    // Both present: the earlier marker in the sentence owns the claim.
    return led.index <= contributed.index
      ? { ownership: 'led', evidence: led[0] }
      : { ownership: 'contributed', evidence: contributed[0] }
  }
  if (supported) return { ownership: 'supported', evidence: supported[0] }
  return { ownership: 'unknown', evidence: null }
}

/**
 * Classify one bullet.
 * opts: { bulletId, section, company, roleTitle, isCurrentRole,
 *         knownSkills (existing+target, for matching), summarySkills,
 *         skillsSection }
 */
export function classifyBullet(text, opts = {}) {
  // Hyphen/bullet marker is list formatting, not part of the verb:
  // "- Built…" must classify exactly like "Built…".
  const clean = stripBulletMarker(s65(text))
  const openerWord = clean.match(/^([A-Za-z][A-Za-z'-]*)/)?.[1] || ''
  const tenseInfo = detectVerbTense(openerWord)
  const weakOpener = WEAK_OPENERS.find((w) => clean.toLowerCase().startsWith(w)) || null
  const actionVerb = {
    word: openerWord || null,
    base: tenseInfo.base,
    tense: tenseInfo.tense,
    weak: Boolean(weakOpener),
    weakOpener,
  }

  const provenSkills = provenSkillsInBullet(clean, opts.knownSkills || [])
  const claimedPool = [...(opts.summarySkills || []), ...(opts.skillsSection || [])]
    .map((s) => String(s || '').trim()).filter(Boolean)
  const provenSet = new Set(provenSkills.map((s) => canonicalSkillKey(s)))
  const claimedNotProvenHere = [...new Set(claimedPool)]
    .filter((s) => !provenSet.has(canonicalSkillKey(s)) && !wordBoundaryIncludes(clean, s))

  const numberTokens = extractNumberTokens(clean)
  const metricTokens = numberTokens.filter((t) =>
    /%|\$|x$/.test(t.raw) || ['hour', 'day', 'week', 'month', 'percent'].includes(t.unit) ||
    /\b(reduc|increas|improv|cut|sav|lower|rais|boost|drop|fell|rose|grew|shrank)/i.test(clean))
  // "freeing up about 15 analyst hours a week": number + adjective + unit
  // is a metric even though the token unit is not adjacent.
  const adjectiveUnitMetric = /\b\d[\d,.]*\+?\s+(?:[a-z]+\s+){0,2}?(?:hours?|days?|weeks?|minutes?)\b/i.test(clean) &&
    /\b(freeing|freed|sav\w*|reduc\w*|cut\w*|eliminat\w*|automat\w*)/i.test(clean)
  // Derived metrics are metrics: "about half" (~50%), "two-thirds"
  // (~66%), "roughly halve run times" (~50%) prove an outcome with no
  // digit present. metricFit/classifier ignoring them called outcome
  // bullets duty/scope-only (critic, 22 Dec 2026).
  const derivedMetrics = derivablePercents(clean)
  const frequency = clean.match(FREQUENCY_RE)?.[0]?.toLowerCase() || null
  const stakeholders = [...new Set(
    [...clean.matchAll(STAKEHOLDER_RE)].map((m) => m[0].toLowerCase())
  )]
  const orgScope = clean.match(ORG_SCOPE_RE)?.[0] || null
  const scaleTokens = numberTokens.filter((t) => !metricTokens.includes(t))
  const scopeSignals = [
    ...(scaleTokens.length ? [`scale:${scaleTokens.map((t) => t.raw).join(',')}`] : []),
    ...(frequency ? [`frequency:${frequency}`] : []),
    ...(stakeholders.length ? [`stakeholder:${stakeholders.join(',')}`] : []),
    ...(orgScope ? [`org:${orgScope}`] : []),
  ]

  const hasResultVerb = RESULT_RE.test(clean)
  const hasOutcomeNoun = OUTCOME_NOUN_RE.test(clean)
  const hasMetric = metricTokens.length > 0 || adjectiveUnitMetric || derivedMetrics.length > 0
  const hasProblem = PROBLEM_RE.test(clean)
  const problemEvidence = clean.match(PROBLEM_RE)?.[0] || null
  const isDutyWording = DUTY_RE.test(clean) || Boolean(weakOpener)

  // Achievement needs an outcome (metric or result verb + outcome noun).
  // A duty bullet stays a duty even if it names tools and frequency —
  // dressing it as an achievement would be inventing impact.
  let type = 'duty'
  const typeReasons = []
  if (hasMetric && hasResultVerb) { type = 'achievement'; typeReasons.push('result verb + metric') }
  else if (hasMetric && hasOutcomeNoun) { type = 'achievement'; typeReasons.push('metric + outcome noun') }
  else if (hasResultVerb && hasOutcomeNoun) {
    // Duty wording + proven qualitative outcome ("Maintain reports
    // improving accuracy") is still a proven result — scope-only with
    // outcomeClaimAllowed=false would erase real evidence.
    type = 'achievement'; typeReasons.push('result verb + qualitative outcome')
  } else if (isDutyWording) typeReasons.push('duty wording (responsible/maintain/monitor/weak opener), no proven outcome')
  else typeReasons.push('no metric or outcome proven in bullet')

  const { ownership, evidence: ownershipEvidence } = detectOwnership(clean)

  return {
    bulletId: opts.bulletId || null,
    section: opts.section || null,
    company: opts.company || null,
    roleTitle: opts.roleTitle || null,
    isCurrentRole: opts.isCurrentRole === true, // Round79 array isCurrent present-tense fake nahi
    text: clean,
    actionVerb,
    tools: provenSkills,
    provenSkills,
    claimedNotProvenHere,
    scope: { signals: scopeSignals, scaleTokens, frequency, stakeholders, orgScope },
    result: {
      hasResult: type === 'achievement',
      hasMetric,
      metricTokens,
      derivedMetrics,
      qualitative: hasResultVerb && hasOutcomeNoun && !hasMetric,
    },
    ownership,
    ownershipEvidence,
    type,
    typeReasons,
    problem: { hasProblem, evidence: problemEvidence },
    numberTokens,
    charCount: clean.length,
    wordCount: clean ? clean.split(/\s+/).length : 0,
  }
}

/**
 * Classify a whole resume's bullets and split proven vs claimed-only.
 * bulletItems: [{ bulletId, section, company, roleTitle, isCurrentRole, text }]
 * claimedOnlySkills: in summary/Skills section, proven by NO bullet.
 */
export function classifyResumeBullets({
  bulletItems = [],
  knownSkills = [],
  summarySkills = [],
  skillsSection = [],
  summaryText = '',
} = {}) {
  const summaryClaimed = [...(Array.isArray(summarySkills) ? summarySkills : [])].filter((x) => typeof x === 'string')
  if (typeof summaryText === 'string' && summaryText) {
    for (const s of provenSkillsInBullet(summaryText, knownSkills)) {
      if (!summaryClaimed.some((x) => s65(x).toLowerCase() === s.toLowerCase())) summaryClaimed.push(s)
    }
  }
  // Skills-section/summary names are known candidates for proven
  // detection too ("Postgres" bullet proves skills-section PostgreSQL
  // via alias) — otherwise claimedOnly keeps a proven skill.
  const allKnown = [...(Array.isArray(knownSkills) ? knownSkills : []), ...(Array.isArray(skillsSection) ? skillsSection : []), ...summaryClaimed]
  const classified = (Array.isArray(bulletItems) ? bulletItems : []).map((b) => classifyBullet(s65(b?.text) || s65(b?.original) || '', {
    bulletId: b?.bulletId, section: b?.section, company: b?.company,
    roleTitle: b?.roleTitle, isCurrentRole: b?.isCurrentRole,
    knownSkills: allKnown, summarySkills: summaryClaimed, skillsSection,
  }))
  const provenAnywhere = new Set(
    classified.flatMap((c) => c.provenSkills.map((s) => canonicalSkillKey(s)))
  )
  const claimedPool = [...new Set([...summaryClaimed, ...(Array.isArray(skillsSection) ? skillsSection : [])]
    .map((s) => s65(s).trim()).filter(Boolean))]
  const claimedOnlySkills = claimedPool.filter((s) => {
    if (provenAnywhere.has(canonicalSkillKey(s))) return false
    // Parenthetical Skills-section entry ("Python (Pandas, NumPy...)",
    // "Power BI (DAX, Power Query)") is proven when its base tool or a
    // named sub-tool is proven in any bullet. It is NOT added to
    // per-bullet provenSkills: that created retention obligations for
    // the full parenthetical string in every Python/SQL bullet
    // (19 false admin flags, reality-test rerun 22 Dec 2026).
    if (s.includes('(')) {
      const base = s.replace(/\s*\(.*\)\s*$/, '').trim()
      const subs = (s.match(/\(([^)]*)\)/)?.[1] || '').split(/[,/]/).map((x) => x.trim()).filter(Boolean)
      if (provenAnywhere.has(canonicalSkillKey(base)) ||
          subs.some((sub) => provenAnywhere.has(canonicalSkillKey(sub)))) return false
    }
    return true
  })
  const provenSkills = [...new Set(classified.flatMap((c) => c.provenSkills))]
  return { classified, provenSkills, claimedOnlySkills, summaryClaimed }
}

export default { classifyBullet, classifyResumeBullets, provenSkillsInBullet, detectOwnership, isNonUseForSkill, ALL_SKILL_VOCAB, SKILL_ALIASES, canonicalSkillKey, sameSkill }
