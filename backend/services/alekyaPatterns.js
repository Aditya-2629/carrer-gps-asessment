// Alekya universal patterns (v11/G, 23 Dec 2026 IST) — WHY rules,
// never quotas. Aditya rule: only a pattern that makes sense, works in the market,
// and gives a response signal; do not catch a wrong pattern.
// Transferred (universal): headline search words, summary structure
// with honest learning tail only where true, strongest-first bullets
// with recent role heaviest, metric attached to a named object +
// scale numbers, categorized dense bullet-proven skills wall,
// honest project label, honest attribution verbs, proof-first
// section order. REJECTED (Alekya-specific, never enforced here):
// named-client density as a requirement, senior/years inflation,
// 9-bullets-per-role quota, 111-entry skills-wall quota. Counts in
// this module are sanity signals only — nothing pads or trims a
// resume to hit a number.
// Round52: array/true/object String() se asal bullet/headline/corpus
// proof ban jaata tha; har helper sirf asal string/array/plain shape.
const str = (v) => (typeof v === 'string' ? v : '')
const arr = (v) => (Array.isArray(v) ? v : [])
const plain = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
const stripBrackets = (t) => str(t).replace(/\[[^\]]*\]/g, ' ')
const textOf = (b) => (typeof b === 'string' ? b : str(plain(b).text))
const norm = (t) => str(t).toLowerCase().replace(/[^a-z0-9+#. ]+/g, ' ')
  .replace(/\s+/g, ' ').trim()

// --- Bullet strength: why a recruiter keeps reading -------------
// Result attached to a named object > scale > tool/method density >
// audience. Placeholder brackets never count (they are questions,
// not proof). Filler/weak openers subtract. No target score: the
// score only orders bullets inside a role, strongest first.
const RESULT_RE = /\d+(?:\.\d+)?\s*%|\babout a third\b|\bhalv(?:e|ed|ing)\b|\btwo[- ]thirds\b|\b(?:freeing|saving|saved|frees)\b[^.]{0,32}\bhours?\b/i
const SCALE_RE = /\b\d[\d,.]*\+?\s*(?:\w+\s+)?(?:skus?|users?|kpis?|rows?|records?|systems?|dashboards?|reports?|anomalies|orders?|customers?|clients?|pages?|employees?|hours?|extracts?|scenarios?|tables?|pipelines?|models?)\b|\b\d[\d,.]*[mk]\+?\b/i
const AUDIENCE_RE = /\b(?:users?|stakeholders?|planners?|operations|leadership|clients?|customers?|teams?|managers?)\b/i
const WEAK_OPENER_RE = /^(?:helped|assisted|worked|responsible|involved|participated|supported various)\b/i
export function bulletStrengthScore(text) {
  const t = stripBrackets(text)
  let score = 0
  if (RESULT_RE.test(t)) score += 4
  if (SCALE_RE.test(t)) score += 3
  const tools = new Set((t.match(/\b(?:python|sql|power bi|tableau|excel|snowflake|dbt|airflow|pyspark|spark|aws|azure|gcp|git|jira|scikit-learn|pandas|numpy|regression|arima|forecast\w*|dashboard\w*|pipeline\w*|model\w*|uat|validation|reconciliation|faiss|rag|streamlit|matplotlib|seaborn|postgresql|mysql|dax|power query|pivot\w*|xlookup|react|node\.js|java|spring|kubernetes|docker|kafka|typescript|javascript)\b/gi) || [])
    .map((x) => x.toLowerCase()))
  score += Math.min(tools.size, 4)
  if (AUDIENCE_RE.test(t)) score += 1
  if (WEAK_OPENER_RE.test(t.trim())) score -= 3
  if (/\bvarious\b|\bin order to\b/i.test(t)) score -= 1
  return score
}
// Stable strongest-first: equal scores keep the writer's order
// (chronology/logic chains survive); only a clear strength gap
// moves a bullet. Nothing is dropped or added.
export function orderBulletsStrongestFirst(bullets) {
  return arr(bullets)
    .filter((b) => typeof b === 'string' || typeof plain(b).text === 'string')
    .map((b, i) => ({ b, i, s: bulletStrengthScore(textOf(b)) }))
    .sort((a, z) => (z.s - a.s) || (a.i - z.i))
    .map((x) => x.b)
}
// Sanity only: recent role should normally carry the heaviest
// proof. Inverted weight is a review note, never a trim/pad order
// (a long older role can legitimately be heavier).
export function roleWeightSanity(roles) {
  const counts = arr(roles).map((r) => arr(plain(r).bullets).length)
  if (counts.length < 2) return null
  const recent = counts[0]
  const olderHeavier = counts.slice(1).some((c) => c > recent)
  return olderHeavier
    ? { inverted: true, counts,
        note: 'Older role carries more bullets than the recent role; keep only if that older proof is genuinely more relevant — never pad the recent role or trim strong older proof to fix the shape.' }
    : { inverted: false, counts }
}

// --- Headline: search words a recruiter actually types ----------
// Title + proven high-demand tools. A segment that names a skill
// is a tool claim and must be bullet/project-proven or it drops;
// a positioning segment (domain) stays. Senior/Lead/Principal is
// stripped unless a real role title carries it (no confidence
// inflation copied from a senior resume). Proven tool segments
// order by JD demand when demand data is supplied.
export function cleanHeadline(headline, opts = {}) {
  const { roles = [], bulletCorpus = '', skills = [], jdDemand = null } = plain(opts)
  const changes = []
  const raw = str(headline).trim()
  if (!raw) return { headline: raw, changes }
  const corpus = norm(bulletCorpus)
  const skillNames = new Set(arr(skills).map((s) =>
    norm(typeof s === 'string' ? s : str(plain(s).name)).replace(/\s*\(.*$/, '')))
  const roleTitles = arr(roles).map((r) => str(plain(r).role) || str(plain(r).title)).join(' ')
  const demandMap = plain(jdDemand)
  const segments = raw.split('|').map((s) => s.trim()).filter(Boolean)
  const kept = []
  segments.forEach((seg, idx) => {
    let s = seg
    if (idx === 0) {
      const m = s.match(/^(senior|lead|principal|staff)\s+/i)
      if (m && !new RegExp(`\\b${m[1]}\\b`, 'i').test(roleTitles)) {
        changes.push(`stripped "${m[1]}" from headline: no role title carries it`)
        s = s.slice(m[0].length)
      }
      kept.push({ seg: s, kind: 'title' })
      return
    }
    const key = norm(s)
    const isToolClaim = skillNames.has(key) ||
      Object.keys(demandMap).some((k) => norm(k) === key)
    if (isToolClaim && !corpus.includes(key)) {
      changes.push(`dropped headline tool "${s}": not bullet/project-proven`)
      return
    }
    kept.push({ seg: s, kind: isToolClaim ? 'tool' : 'positioning' })
  })
  if (Object.keys(demandMap).length) {
    const demandOf = (seg) => {
      const hit = Object.entries(demandMap)
        .find(([k]) => norm(k) === norm(seg))
      // Round52: demand ['9'] Number() se fake 9 ban ke tool order badal
      // deta tha; sirf asal finite number demand gina jaayega.
      return hit && typeof hit[1] === 'number' && Number.isFinite(hit[1]) ? hit[1] : -1
    }
    const tools = kept.filter((k) => k.kind === 'tool')
    const sortedSegs = tools.map((k) => k.seg)
      .sort((a, z) => demandOf(z) - demandOf(a))
    if (sortedSegs.some((seg, i) => seg !== tools[i].seg)) {
      changes.push('headline tools ordered by JD demand (search words first)')
      let ti = 0
      for (const k of kept) if (k.kind === 'tool') { k.seg = sortedSegs[ti]; ti += 1 }
    }
  }
  return { headline: kept.map((k) => k.seg).join(' | '), changes }
}

// --- Metric attachment: a % must name what it moved -------------
// "accuracy improved by 22%" / "cut discrepancies by 40%" pass;
// bare "Improved by 22%." / "achieved 22% improvement" flag —
// the recruiter cannot tell what changed, so the number is noise.
export function metricAttachmentIssues(text) {
  const t = stripBrackets(text)
  const issues = []
  for (const m of t.matchAll(/(\d+(?:\.\d+)?\s*%)/g)) {
    const before = t.slice(Math.max(0, m.index - 64), m.index)
    const after = t.slice(m.index + m[0].length, m.index + m[0].length + 48)
    const objectBefore = /\b(?:accuracy|inventory|discrepanc\w*|errors?|latency|delivery|costs?|revenue|efficiency|time|effort|requests?|defects?|churn|conversion|throughput|runtime|turnaround|manual|reporting|forecast\w*|sales|margin|uptime|availability|adoption|retention|tickets?|backlog|waste|downtime|response|load|query|processing|rework|manual effort|ad hoc requests?)\b[^.]*$/i.test(before) ||
      /\b(?:cut\w*|reduc\w*|improv\w*|increas\w*|lower\w*|rais\w*|grew|grow\w*|drop\w*|sav\w*|free\w*)\s+(?:the\s+|a\s+)?[a-z][a-z\s-]{2,40}?\s+by\s+(?:about\s+|roughly\s+|around\s+)?$/i.test(before) ||
      /\bof\s+(?:the\s+)?[a-z]/i.test(after) // "80% of SKUs" scope share
    const objectAfter = /^\s*(?:improvement|reduction|increase|decrease|growth|drop|fall|rise)\s+in\s+[a-z]/i.test(after)
    if (!objectBefore && !objectAfter) {
      issues.push(`"${m[1].trim()}" has no named object in "${t.trim().slice(0, 90)}"`)
    }
  }
  return issues
}

// --- Honest attribution: contribution never upgrades to sole ----
// Original contributed/partnered/helped/assisted/supported + rewrite
// sole-ownership verb (led/owned/drove/spearheaded/headed) with no
// contribution word left = upgrade, blocked. "helping cut X by 18%"
// is honest and legal; vague opener "Helped with various tasks"
// is filler and stays banned elsewhere.
const CONTRIBUTION_RE = /\b(?:contribut\w*|partner\w*|help(?:ed|ing|s)?|assist\w*|support\w*|collaborat\w*|alongside|with the team|team effort)\b/i
const SOLE_RE = /^(?:led|lead|owned|own|drove|drive|spearheaded|headed|single-handedly|solely)\b/i
export function attributionUpgrade(original, rewritten) {
  const o = str(original); const r = str(rewritten)
  if (!CONTRIBUTION_RE.test(o)) return null
  if (CONTRIBUTION_RE.test(r)) return null
  if (SOLE_RE.test(r.trim()) || /\bsolely\b|\bsingle-handedly\b/i.test(r)) {
    return 'original shows shared contribution but rewrite claims sole ownership; keep contributed/partnered/helped language where it is true'
  }
  return null
}

// --- Project honesty label: only where true ---------------------
// "(Personal Project)" is a trust signal, not a stamp for every
// project. Client/work/capstone/course/freelance/open-source
// signals (or an explicit type field) win; only a project with no
// such signal takes the personal label.
export function projectLabel(project) {
  const p = plain(project)
  // Round71: explicit type/company/client array ho to str() use ignore
  // karke Personal Project stamp lag jaata tha — unknown label par
  // koi stamp nahi (candidate ne jo kaha wahi, guess nahi).
  for (const k of ['projectType','kind','source','label','company','client']) {
    if (p[k] != null && p[k] !== '' && typeof p[k] !== 'string') return null
  }
  const explicit = str(p.projectType) || str(p.kind) || str(p.source) || str(p.label)
  const hay = `${str(p.title)} ${str(p.company)} ${str(p.client)} ` +
    arr(p.bullets).map(textOf).join(' ')
  if (/personal|self[- ]initiated|side project/i.test(explicit)) return 'Personal Project'
  if (/client|work|employer|company|capstone|course|academic|freelance|open[- ]source|internship/i.test(explicit)) return null
  if (str(p.company) || str(p.client)) return null
  if (/\b(?:capstone|coursework|course project|academic project|client project|freelance|open[- ]source contribution|built for (?:a|the) client|at work|employer)\b/i.test(hay)) return null
  if (/\(personal project\)/i.test(str(p.title))) return 'Personal Project'
  return 'Personal Project'
}
export function applyProjectLabel(project) {
  const title = str(plain(project).title)
  if (!title) return title
  const label = projectLabel(project)
  const bare = title.replace(/\s*\((?:personal project|capstone|client project)\)\s*/i, '').trim()
  return label ? `${bare} (${label})` : bare
}

// --- Summary structure: years+domain+stack+strength -------------
// Honest learning tail ONLY where true: a project-only area claimed
// as work experience flags; "through personal projects / currently
// learning" passes. Missing domain/stack are review notes — code
// never fabricates them.
export function summaryStructureIssues(summary, opts = {}) {
  const { domainKeywords: dk = [], provenTools: pt = [],
    projectOnlyAreas: poa = [] } = plain(opts)
  const domainKeywords = arr(dk).filter((x) => typeof x === 'string' && x)
  const provenTools = arr(pt).filter((x) => typeof x === 'string' && x)
  const projectOnlyAreas = arr(poa).filter((x) => typeof x === 'string' && x)
  const s = str(summary)
  const issues = []
  if (!s.trim()) return ['summary missing']
  if (domainKeywords.length &&
      !domainKeywords.some((k) => s.toLowerCase().includes(k.toLowerCase()))) {
    issues.push('summary names no domain (recruiter cannot place the candidate)')
  }
  if (provenTools.length &&
      !provenTools.some((t) => norm(s).includes(norm(t)))) {
    issues.push('summary carries no bullet-proven stack (search words missing)')
  }
  for (const area of projectOnlyAreas) {
    const a = area
    if (!s.toLowerCase().includes(a.toLowerCase())) continue
    const honestTail = new RegExp(
      `${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^.]{0,60}(?:personal project|currently learning|learning|self[- ]initiated)`, 'i')
    const claimedAsWork = new RegExp(
      `(?:experience|expertise|proficient|skilled|worked|delivered|built)[^.]{0,48}${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i')
    if (claimedAsWork.test(s) && !honestTail.test(s)) {
      issues.push(`"${a}" is project-only but summary claims it as work experience; label it learning/personal where true`)
    }
  }
  return issues
}

// --- Skills wall: categorized, dense, bullet-proven -------------
// Density is earned by proof, not a count target. An entry with no
// bullet/project evidence (literal or known alias evidence) is a
// review note; the renderer already keeps only supported entries
// when the wall is large.
const SKILL_ALIAS_EVIDENCE = {
  statistics: ['t-test', 'regression', 'hypothesis'],
  'data visualization': ['dashboard', 'charts'],
  'process improvement': ['automat', 'streamlin', 'freeing'],
  'data modeling': ['star schema', 'data model', 'schema'],
  'machine learning': ['machine learning models', 'regression', 'classification'],
  'generative ai': ['rag', 'generative ai'],
  'requirements gathering': ['stakeholder requirements', 'requirements'],
  'root cause analysis': ['root cause'],
  'root-cause analysis': ['root cause'],
  'aws': ['athena', 's3', 'redshift'],
  'llm apis': ['llm api'],
  'etl/elt': ['pipeline', 'etl', 'dbt', 'airflow'],
  'hypothesis testing': ['t-test'],
  forecasting: ['forecast'],
  'demand planning': ['forecast demand', 'demand'],
  'inventory management': ['inventory'],
  'supply chain analytics': ['supply-chain', 'supply chain'],
  'manufacturing analytics': ['manufacturing'],
  'erp data': ['erp'],
  'data quality': ['data-quality', 'data quality', 'validation'],
  'data validation': ['validation', 'validated'],
  'data reconciliation': ['reconciliation'],
  'kpi development': ['kpis', 'kpi'],
  'eda': ['explored', 'eda'],
  'agile/scrum': ['agile', 'sprints'],
  'uat': ['uat'],
  'star schema': ['star schema'],
  'advanced excel': ['advanced excel', 'excel'],
}
export function unprovenSkillEntries(skills, bulletCorpus) {
  const corpus = str(bulletCorpus).toLowerCase()
  const out = []
  for (const sk of arr(skills)) {
    const name = typeof sk === 'string' ? sk : str(plain(sk).name)
    const base = name.replace(/\s*\([^)]*\)\s*$/, '').trim()
    if (!base) continue
    if (corpus.includes(base.toLowerCase())) continue
    const aliases = SKILL_ALIAS_EVIDENCE[base.toLowerCase()] || []
    if (aliases.some((a) => corpus.includes(a))) continue
    // Parenthetical sub-skills prove the head entry ("SQL (CTEs…)"
    // is proven by SQL; the reverse also holds).
    const head = base.split(/[\/&]/)[0].trim().toLowerCase()
    if (head.length >= 3 && corpus.includes(head)) continue
    out.push(base)
  }
  return out
}
export default {
  bulletStrengthScore, orderBulletsStrongestFirst, roleWeightSanity,
  cleanHeadline, metricAttachmentIssues, attributionUpgrade,
  projectLabel, applyProjectLabel, summaryStructureIssues,
  unprovenSkillEntries,
}
