// Per-bullet strength audit (Aditya, 23 Dec 2026): every bullet should be strong;
// it should never look like anything was just written. Strong action verb,
// no filler, action + tool/method + scope-or-result, no vague ending.
// Ownership honesty: if a weak verb is the truth, the scope is clear, no sole credit.
import { paddingIssuesFor } from '../agents/resume/bulletEngine/paddingGuard.js'
const STRONG_VERBS = new Set(('forecast build built automate automated consolidate consolidated query queried design designed run ran analyze analyzed scripted combined created versioned streamlined explored moved introduced trained cleaned presented gather gathered drive drove cut reduced improved developed develop automate consolidate build design run query analyze script combine create version streamline explore move introduce train clean present gather drive cut reduce improve lead led own owned deliver delivered ship shipped launch launched migrate migrated optimize optimized standardize standardized architect architected engineer engineered orchestrate orchestrated set tuned tune validate validated reconcile reconciled trace traced document documented recommend recommended partner partnered collaborate collaborated support supported enable enabled free freed save saved rank ranked segment segmented maintain maintained write wrote test tested own owned lead led add added flag flagged group grouped replace replaced apply applied').split(' '))
const FILLER = [/^helped\s+(?:with|in|on)\b/i, // vague opener only; 'helping cut X by 18%' is honest attribution /\bworked on\b/i, /\bresponsible for\b/i,
  /\bvarious\b/i, /\binvolved in\b/i, /\bassisted\b/i, /\butilized\b/i,
  /\bin order to\b/i, /\bvarious tasks\b/i]
const VAGUE_ENDING = /(much quicker|dropped|improved|better|faster|down|up)\.?$/i
const TOOL_OR_METHOD = /\b(python|sql|power bi|tableau|excel|snowflake|dbt|airflow|pyspark|aws|git|jira|scikit|pandas|numpy|regression|arima|forecast|dashboard|pipeline|model|analysis|tests?|uat|validation|reconciliation|embedding|faiss|rag|streamlit|matplotlib|seaborn|postgresql|mysql|dax|power query|pivot|xlookup|statistics|machine learning|generative ai|data modeling|data visualization|process improvement|root cause)\b/i
const SCOPE_OR_RESULT = /(\d|%|hours?|users?|skus?|kpis?|systems?|scenarios?|anomalies|rows?|groups?|people|stakeholders?|workflows?|extracts?|scenarios?|downstream|manufacturing|inventory|exceptions?|definitions?|source|clinical notes|operational)/i

// Round52: array/true/object bullet String() se asal strong bullet
// ban jaata tha (audit jhootha 'help'); sirf asal string text.
export function auditBullet(text) {
  const t = (typeof text === 'string' ? text : '').trim()
  const first = (t.match(/^[A-Za-z]+/) || [''])[0].toLowerCase()
  const issues = []
  if (!STRONG_VERBS.has(first)) issues.push(`weak opener "${first}"`)
  for (const re of FILLER) if (re.test(t)) issues.push(`filler ${re.source}`)
  if (!TOOL_OR_METHOD.test(t)) issues.push('no tool/method')
  if (!SCOPE_OR_RESULT.test(t)) issues.push('no scope/result')
  if (VAGUE_ENDING.test(t) && !/\d/.test(t)) issues.push('vague ending')
  const wordCount = t.split(/\s+/).length
  if (wordCount < 8) issues.push('too thin')
  // v8 sakht audit: long bullets read dense (blind review), padded
  // labels / absolutes / awkward phrasing are harmful even when the
  // bullet carries a metric — a reviewer who spots padding doubts
  // the numbers next to it.
  if (wordCount > 32) issues.push(`too long (${wordCount} words)`)
  for (const hit of paddingIssuesFor(t)) {
    issues.push(`${hit.pattern} "${hit.phrase}"`)
  }
  // 5-part formula (reference technique only): action verb, hard
  // skill/tool, soft/collaboration, metric, achievement tail.
  const parts = {
    actionVerb: STRONG_VERBS.has(first),
    hardSkill: TOOL_OR_METHOD.test(t),
    collaboration: /\b(stakeholders?|planners?|teams?|operations|users?|people|leadership|partner\w*|collaborat\w*)\b/i.test(t),
    metric: /\d/.test(t),
    achievementTail: /(?:,|;|\bto)\s+[^,;]*\b(cut|reduc\w*|improv\w*|free\w*|sav\w*|rank\w*|ground\w*|consistent|access|decisions?|impact|accuracy|inventory|discrepancies|delivery|errors?|hours?|requests?|recommendations?|root cause|stable|self-service|review|corrective actions|workflows?)\b[^.]*\.?$/i.test(t),
  }
  const partCount = Object.values(parts).filter(Boolean).length
  if (partCount < 3) issues.push(`only ${partCount}/5 parts`)
  if (!parts.metric && !parts.achievementTail) issues.push('no metric or achievement tail')
  // Aditya principle: every bullet either helps or is harmful;
  // there is no neutral filler. Weak = harmful until rewritten/removed.
  return { text: t, strong: issues.length === 0, issues, parts,
    verdict: issues.length === 0 ? 'help' : 'harmful' }
}
export function auditResumeBullets(resume) {
  // Round52: null resume/item crash, bullets string char-char rows,
  // owner object passthrough — sirf asal shape gina jaayega.
  const src = resume && typeof resume === 'object' && !Array.isArray(resume) ? resume : {}
  const rows = []
  for (const sec of ['experiences', 'projects']) {
    for (const item of Array.isArray(src[sec]) ? src[sec] : []) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue
      for (const b of Array.isArray(item.bullets) ? item.bullets : []) {
        const text = typeof b === 'string' ? b
          : (b && typeof b === 'object' && typeof b.text === 'string' ? b.text : '')
        const owner = typeof item.company === 'string' ? item.company
          : (typeof item.title === 'string' ? item.title : '')
        rows.push({ section: sec, owner, ...auditBullet(text) })
      }
    }
  }
  return { rows, strong: rows.filter(r => r.strong).length,
    weak: rows.filter(r => !r.strong) }
}
export default auditResumeBullets
