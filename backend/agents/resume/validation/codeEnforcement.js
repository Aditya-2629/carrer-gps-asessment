// Code-side enforcement — 26 Dec 2026 evening (Aditya approved).
// Live GPT-OSS ignored writerRules26Dec prompt rules (gate 0/9):
// prompt rules are necessary, not sufficient. Everything in this
// module is deterministic: the model cannot break it because code
// runs after the writer, before the gate, on every iteration.
// USP intact: skills wall only grows (reverse-wall), suggested
// metrics stay within cap 6/4 (excess reverted, never wall trimmed),
// no one-page cut, no invented labels/facts. Local only.
import { computeDomainYears, dedupeObviousSkillDuplicates } from '../synthesis/writerRules26Dec.js'
import { cleanStripGarble, hasStripGarble } from '../../../utils/stripGarble.js'
import { hasMetricNumber as hasMetricNumberOneSource } from '../bulletEngine/metricNumber.js'
import { measureSummaryCoverage, measureSummaryGarble,
  normalizeSummaryTense, repairSummaryCoverage, repairSummaryGarble,
  summaryPhraseMatch } from '../synthesis/summaryCritic27Dec.js'

export const CAP_TOTAL = 6
export const CAP_PER_ROLE = 4
// Round69: array/object String() coercion se asal fake/crash nahi
const s69=(v)=>typeof v==='string'?v:(typeof v==='number'&&Number.isFinite(v)?String(v):'')

export function stripMarkdown(s) {
  return s69(s)
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(^|\s)\*([^*\n]+)\*/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/\*\*/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

// Verify11: one density predicate (metricNumber.js) — this module
// had its own stricter strip (3-person / 2.5 not counted), so the
// density budget disagreed with planner + quality lanes + canonical.
export const hasMetricNumber = (t) => hasMetricNumberOneSource(s69(t))

const BULLET_SKILLS = ['PySpark', 'ARIMA', 'Matplotlib', 'Seaborn', 'A/B Testing',
  'Microsoft Copilot', 'LangGraph', 'LangChain', 'ChromaDB', 'Highcharts',
  'FastAPI', 'Airflow', 'dbt', 'Snowflake', 'Tableau', 'Power BI',
  'Salesforce', 'ServiceNow', 'Jenkins', 'Docker', 'Kubernetes', 'GraphQL',
  'Hibernate', 'JUnit']

// Invented-event judge (manual/LLM-judge class, code assist):
// an ADDED metric that claims a before/after event, an accuracy/
// recall outcome, or a turnaround change is not size — it is an
// event the candidate never stated. Code reverts it; the retry
// instruction tells the writer why. Labelled honestly: heuristic
// judge, not proof; final call stays critic/admin.
const EVENT_PATTERNS = [
  { re: /\bfrom\s+[\d.]+\s*(?:days?|hours?|weeks?|minutes?)\s+to\s+[\d.]+\s*(?:days?|hours?|weeks?|minutes?)\b/i, kind: 'before-after turnaround event' },
  { re: /\b\d+(?:\.\d+)?\s*%\s*(?:recall|precision|accuracy|f1)\b/i, kind: 'added accuracy/recall outcome' },
  { re: /\b(?:recall|precision|accuracy)\s+(?:of\s+)?\d+(?:\.\d+)?\s*%/i, kind: 'added accuracy/recall outcome' },
  { re: /\bturnaround\b[^.]{0,40}\b\d+\s*(?:days?|hours?)\b/i, kind: 'added turnaround claim' },
]
export function judgeInventedEvents(addedMetricMeta = []) {
  const flags = []
  for (const m of addedMetricMeta) {
    const hit = EVENT_PATTERNS.find((p) => p.re.test(s69(m?.metric)))
    if (hit) flags.push({ ...m, kind: hit.kind, judge: 'code-heuristic (manual/LLM-judge class)' })
  }
  return flags
}

function roleDensity(role) {
  const bullets = role.bullets || []
  const numbered = bullets.filter(hasMetricNumber).length
  return { total: bullets.length, numbered, share: bullets.length ? numbered / bullets.length : 1 }
}

// Suggested-metric cap 6 total / 4 per role, weakest role first.
// Excess added metrics: bullet reverts to its original text, prep
// entry pruned, meta pruned — traceability (check 25) stays true.
export function enforceMetricCap(resume, { capTotal = CAP_TOTAL, capPerRole = CAP_PER_ROLE } = {}) {
  const r = resume
  const applied = []
  const meta = [...(r.addedMetricMeta || [])]
  if (!meta.length) { r.addedCount = r.addedCount ?? 0; return applied }
  const eventFlags = judgeInventedEvents(meta)
  const eventKeys = new Set(eventFlags.map((f) => `${f.roleIndex}:${f.bulletIndex}:${f.metric}`))
  // Priority by ORIGINAL density (pre-added): using current density
  // oscillates — kept metrics raise a role's share, next iteration
  // reverts them as "strongest" and density flip-flops.
  const densities = (r.roles || []).map((role, ri) => {
    const bullets = (role.bullets || []).map((b, bi) =>
      meta.find((x) => x.roleIndex === ri && x.bulletIndex === bi)?.original ?? b)
    const numbered = bullets.filter(hasMetricNumber).length
    return { total: bullets.length, numbered,
      share: bullets.length ? numbered / bullets.length : 1 }
  })
  const totalBullets = densities.reduce((n, d) => n + d.total, 0)
  const originalNumbered = (r.roles || []).reduce((n, role, ri) =>
    n + (role.bullets || []).filter((b, bi) => {
      const m = meta.find((x) => x.roleIndex === ri && x.bulletIndex === bi)
      return hasMetricNumber(m?.original ?? b)
    }).length, 0)
  // Density guard: added metrics only until ~50% numbered overall.
  // Metric-dense original (Alekya lesson, 26 Dec): original numbered
  // density is >=40%, suggested metrics are 0 — the real numbers are already
  // there, and adding suggested ones lowers credibility, it does not raise
  // response. All suggested ones are reverted (below), and prep is pruned.
  const originalDensityPct = totalBullets
    ? Math.round((100 * originalNumbered) / totalBullets) : null
  const metricDense = totalBullets > 0 && originalNumbered / totalBullets >= 0.40
  const densityBudget = metricDense ? 0
    : Math.max(0, Math.floor(totalBullets * 0.55) - originalNumbered)
  const keepBudget = metricDense ? 0 : Math.min(capTotal, densityBudget)
  if (metricDense)
    applied.push(`metric-dense-suggested-zero:original-density-${originalDensityPct}%`) 
  const sorted = [...meta].sort((a, b) => {
    const da = densities[a.roleIndex]?.share ?? 1
    const db = densities[b.roleIndex]?.share ?? 1
    if (da !== db) return da - db
    const ca = /present|current/i.test(r.roles?.[a.roleIndex]?.dates || '') ? 0 : 1
    const cb = /present|current/i.test(r.roles?.[b.roleIndex]?.dates || '') ? 0 : 1
    return ca - cb || a.roleIndex - b.roleIndex || a.bulletIndex - b.bulletIndex
  })
  const kept = []
  const perRole = {}
  const keptBullets = new Set()
  for (const m of sorted) {
    const key = `${m.roleIndex}:${m.bulletIndex}:${m.metric}`
    if (eventKeys.has(key)) continue
    if (kept.length >= keepBudget) continue
    if ((perRole[m.roleIndex] || 0) >= capPerRole) continue
    // one added metric per bullet keeps density honest
    if (keptBullets.has(`${m.roleIndex}:${m.bulletIndex}`)) continue
    kept.push(m); keptBullets.add(`${m.roleIndex}:${m.bulletIndex}`)
    perRole[m.roleIndex] = (perRole[m.roleIndex] || 0) + 1
  }
  const keptKeys = new Set(kept.map((m) => `${m.roleIndex}:${m.bulletIndex}:${m.metric}`))
  const revertedBullets = new Set()
  for (const m of meta) {
    const key = `${m.roleIndex}:${m.bulletIndex}:${m.metric}`
    if (keptKeys.has(key)) continue
    const bk = `${m.roleIndex}:${m.bulletIndex}`
    if (!revertedBullets.has(bk) && m.original && r.roles?.[m.roleIndex]?.bullets) {
      r.roles[m.roleIndex].bullets[m.bulletIndex] = stripMarkdown(m.original)
      revertedBullets.add(bk)
    }
    applied.push(eventKeys.has(key)
      ? `invented-event-reverted:${m.metric} (${eventFlags.find((f) => `${f.roleIndex}:${f.bulletIndex}:${f.metric}` === key)?.kind})`
      : `metric-cap-reverted:${m.metric}`)
  }
  r.addedMetricMeta = kept
  if (Array.isArray(r.prepCards)) {
    const before = r.prepCards.length
    r.prepCards = r.prepCards.filter((c) => kept.some((m) =>
      String(c.metric || '').includes(m.metric) || m.metric.includes(String(c.metric || ''))))
    if (r.prepCards.length !== before) applied.push(`prep-pruned:${before - r.prepCards.length}`)
  }
  r.addedCount = kept.length
  r.addedCurrentCount = kept.filter((m) =>
    /present|current/i.test(r.roles?.[m.roleIndex]?.dates || '')).length
  r.metricAllocation = { capTotal, capPerRole, kept: kept.length,
    reverted: meta.length - kept.length, densityBudget, keepBudget,
    originalNumbered, totalBullets, originalDensityPct, metricDense, perRole }
  return applied
}


// ---- Verify10 Lane A (28 Dec): check 44 orphan wall line + check 53
// summary sentence repeat. Both were true presentation faults with no
// deterministic repair, so the ship gate blocked forever (writer retry
// is 0 calls on the live wire): (44) a claimed skill alone in its
// category ("Programming: Data Structures") — cleanup only merged
// generic "Skills"/"Tools & Technologies" lines, and the input-wall
// union can create a 1-name line after cleanup ran; (53) the code
// summary restated the title as its "domain" sentence ("Domain focus
// is Senior Full Stack Software Developer; core tools include React")
// when detectedDomain was title-like. Repairs preserve every claimed
// skill and every summary fact; only the orphan category label and
// the repeated title clause leave.
const ORPHAN_AFFINITY = [
  [/data structures|algorithms|object[- ]oriented|design patterns|programming|computer science/i,
    /backend|software|engineering|full[- ]?stack/i], // not Frontend: Data Structures is not a frontend skill
  [/database|sql|data (?:model|storage)/i, /database|backend|data/i],
  [/testing|qa|quality/i, /test|quality|tools|methodolog/i],
  [/cloud|devops|infrastructure/i, /cloud|devops|infrastructure|tools/i],
  [/security|accessibility/i, /security|accessibility|compliance/i],
  [/ai|machine learning|llm/i, /ai|machine learning|llm|data/i],
]
export function mergeOrphanSkillLines(skillsLines) {
  const lines = (Array.isArray(skillsLines) ? skillsLines : [])
    .map((l) => ({ ...l, names: [...(l?.names || [])] }))
  const merged = []
  if (lines.length <= 1) return { lines, merged }
  const norm = (x) => String(x).toLowerCase().replace(/\([^)]*\)/g, '')
    .replace(/[^a-z0-9+#. ]/g, ' ').replace(/\s+/g, ' ').trim()
  const totalNames = lines.reduce((n, l) => n + l.names.length, 0)
  // A wall of <2 skills cannot be de-orphaned without inventing one.
  if (totalNames < 2) return { lines, merged }
  let targets = lines.filter((l) => l.names.length >= 2)
  if (!targets.length) targets = [lines[0]] // all single: fold into first
  const pickTarget = (orphan) => {
    const hay = `${orphan.category || ''} ${(orphan.names || []).join(' ')}`
    const scored = targets.filter((t) => t !== orphan).map((t) => {
      let score = t.names.length / 1000 // tie-break: largest line
      for (const [nameRe, catRe] of ORPHAN_AFFINITY)
        if (nameRe.test(hay) && catRe.test(String(t.category || ''))) score += 10
      const catToks = String(t.category || '').toLowerCase()
        .split(/[^a-z0-9+#]+/).filter((w) => w.length > 2)
      if (catToks.some((w) => hay.toLowerCase().includes(w))) score += 1
      return { t, score }
    }).sort((a, b) => b.score - a.score)
    return scored[0]?.t || null
  }
  const out = []
  for (const line of lines) {
    if (line.names.length >= 2 || (targets.length === 1 && line === targets[0]
        && !lines.some((l) => l.names.length >= 2))) { out.push(line); continue }
    if (!line.names.length) { merged.push({ from: line.category || '',
      to: null, names: [], empty: true }); continue }
    const target = pickTarget(line)
    if (!target) { out.push(line); continue }
    const have = new Set(lines.flatMap((l) => l === line ? [] : l.names).map(norm))
    const moved = []
    for (const name of line.names)
      if (!have.has(norm(name))) { target.names.push(name); have.add(norm(name)); moved.push(name) }
    merged.push({ from: line.category || '', to: target.category || '',
      names: moved, duplicatesDropped: line.names.filter((n) => !moved.includes(n)) })
  }
  return { lines: out.filter((l) => l.names.length), merged }
}

const SUMMARY_STOP = new Set(('the and for with across into from that this their each per using used use data work team teams business through was were are has have had will can all any new key')
  .split(' '))
const summaryToks = (t) => new Set(String(t).toLowerCase()
  .replace(/[^a-z0-9 ]/g, ' ').split(/\s+/)
  .filter((w) => w.length > 2 && !SUMMARY_STOP.has(w))
  .map((w) => w.replace(/(ing|ed|es|s)$/, '')))
export function summaryRepeatPairs(summary) {
  const sentences = String(summary || '').split(/(?<=[.!?])\s+/)
    .map((x) => x.trim()).filter(Boolean)
  const pairs = []
  for (let i = 0; i < sentences.length; i += 1)
    for (let j = i + 1; j < sentences.length; j += 1) {
      const A = summaryToks(sentences[i]); const B = summaryToks(sentences[j])
      const shared = [...A].filter((w) => B.has(w))
      const coeff = shared.length / Math.max(1, Math.min(A.size, B.size))
      if (coeff >= 0.32 && shared.length >= 4)
        pairs.push({ i, j, coeff: Math.round(coeff * 100) / 100, shared })
    }
  return { sentences, pairs }
}
// Deterministic check-53 repair: strip the repeated lead clause from
// the later sentence (title-as-domain shapes first), else keep its
// least-shared clause, else drop it only when no unique number is
// lost and the summary stays >=40 words. A repair is kept only when
// the repeat-pair count strictly falls; otherwise the fault stays
// honestly flagged for admin instead of shipping garbled text.
export function repairSummarySentenceRepeat(summary) {
  let current = String(summary || '')
  const applied = []
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { sentences, pairs } = summaryRepeatPairs(current)
    if (!pairs.length) break
    const { j } = pairs[0]
    const later = sentences[j]
    const candidates = []
    const clause = later.match(/^(?:Domain focus is|Background in|Work spans)\s+[^;,]+[;,]\s*(.+)$/i)
    if (clause) {
      let rest = clause[1].trim()
      rest = rest.replace(/^working with\s+/i, 'Core tools include ')
        .replace(/^with day-to-day delivery in\s+/i, 'Day-to-day delivery in ')
      candidates.push(rest.charAt(0).toUpperCase() + rest.slice(1))
    }
    if (later.includes(';')) {
      const parts = later.split(/\s*;\s*/).filter(Boolean)
      const earlierToks = summaryToks(sentences.slice(0, j).join(' '))
      const least = [...parts].sort((a, b) =>
        [...summaryToks(a)].filter((w) => earlierToks.has(w)).length
        - [...summaryToks(b)].filter((w) => earlierToks.has(w)).length)[0]
      if (least && least.split(/\s+/).length >= 5)
        candidates.push(least.charAt(0).toUpperCase()
          + least.slice(1).replace(/\.?$/, '.'))
    }
    let repaired = null
    for (const cand of candidates) {
      const next = [...sentences.slice(0, j),
        cand.replace(/\.?$/, '.'), ...sentences.slice(j + 1)].join(' ')
      if (summaryRepeatPairs(next).pairs.length < pairs.length) { repaired = next; break }
    }
    if (!repaired) {
      const rest = sentences.filter((_, k) => k !== j).join(' ')
      const uniqueNumber = (later.match(/\d[\d,.]*%?/g) || [])
        .some((n) => !rest.includes(n))
      if (!uniqueNumber && sentences.length > 2
          && rest.split(/\s+/).filter(Boolean).length >= 40) repaired = rest
    }
    if (!repaired) break
    applied.push(`summary-sentence-repeat-repaired:sentence-${j}`)
    current = repaired
  }
  return { summary: current, applied,
    remainingPairs: summaryRepeatPairs(current).pairs }
}

// Check 53 second half: summary acronym with no bullet backing.
// One definition everywhere (checklistAudit, summaryNeedsRebuild,
// lane scoring, shipped re-audit) — the exclusions and the backing
// corpus must not drift between the gate that blocks and the repair
// that claims to fix it. SIMPLE DYNAMIC RULE (28 Dec hostile Sahil
// hold): backing = candidate work evidence — shipped bullet text
// (roles AND projects) OR the candidate's original bullets OR role
// titles/companies. Rewrite detail-loss is not a false claim (the
// rewrite dropped JSON from the one bullet that proved it, and a
// true summary claim held resume/prep as safety). The original
// summary cannot back itself and the JD-grown skills wall cannot
// back a claim (verify10 AWS/AI stay unbacked: summary/wall only,
// no original bullet). Callers build the corpus accordingly.
const SUMMARY_ACRONYM_EXEMPT = new Set(
  ['I', 'MS', 'BS', 'M.S', 'UIC', 'BA', 'MBA', 'PHD'])
export function unbackedSummaryAcronyms(summary, backingCorpus = '') {
  const acronyms = [...new Set((s69(summary)
    .match(/\b[A-Z][A-Z0-9-]{1,6}\b/g) || [])
    .map((x) => x.replace(/-+$/, ''))
    .filter((x) => x.length >= 2 && !SUMMARY_ACRONYM_EXEMPT.has(x)))]
  return acronyms.filter((acr) => !new RegExp(
    `\\b${acr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?\\b`)
    .test(s69(backingCorpus)))
}

const SUMMARY_GARBLE = /(^|\s)-[A-Za-z]|\b[A-Za-z]+-(?=\s|[.;,]|$)|\b(?:on|in|with|using|via|through|and|or|the|a|an|to|for|of)\s*[,.;]|\b(?:on|in|with|and|or)\s+(?:and|or)\b|,\s*,|\(\s*\)|\s,|\bGenerative\s*\(|,\s*\.|\b(?:Generative|Artificial|Machine)\s+(?:including|through|for|with)\b|\b(?:learning|exploring|studying)\s+including\b|\bGenerative\s*[,.;]/i
const summaryNumbers = (t) => (String(t).match(/\d[\d,.]*\+?%?/g) || [])
  .map((n) => n.replace(/[.,]+$/, '')).sort().join(',')

// Clause-aware removal of unbacked acronyms (verify10 shipped
// summary: "CI/CD on AWS and Azure, and Generative AI (RAG, ...)").
// The old naive token strip shipped "CI/CD on and Azure, and
// Generative (RAG, ...)" as valid. Here every removal is a named
// grammatical shape; an acronym in a shape code cannot remove
// cleanly (sentence subject, unknown construction) stays, the
// original summary is returned untouched, and the caller falls
// back to the code summary or an honest block — never garble.
export function repairUnbackedSummaryAcronyms(summary, backingCorpus = '',
  opts = {}) {
  const original = s69(summary)
  const unbacked = unbackedSummaryAcronyms(original, backingCorpus)
  if (!unbacked.length)
    return { summary: original, changed: false, removed: [],
      remaining: [], applied: [] }
  let s = original
  const applied = []
  for (const acr of unbacked) {
    const esc = acr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const A = `${esc}s?`
    const rules = [
      // Verify12 phrase-aware shapes: the acronym is only half of a
      // named phrase. Removing AI alone shipped "learning Generative
      // including RAG...". Remove the whole unbacked phrase and keep
      // the backed items it introduced.
      [new RegExp(`\\b(?:Generative\\s+Artificial\\s+Intelligence|Artificial\\s+Intelligence|Machine\\s+Learning|Deep\\s+Learning|Natural\\s+Language\\s+Processing|Large\\s+Language\\s+Models?)\\s*\\(${A}\\)\\s*,?\\s+(?:including|such as)\\s+`, 'g'),
        '', 'spelled-phrase-including'],
      [new RegExp(`\\b(?:Generative|Artificial|Machine|Cloud|Modern|Advanced)\\s+${A}\\s*,?\\s+(?:including|such as)\\s+`, 'g'),
        '', 'modifier-acronym-including'],
      [new RegExp(`\\b${A}\\s*,\\s+(?:including|such as)\\s+`, 'g'),
        '', 'acronym-including'],
      [new RegExp(`\\b(?:Generative|Artificial|Machine|Cloud|Modern|Advanced)\\s+${A}-(?:powered|driven|based|enabled|first|native|hosted)\\s+`, 'g'),
        '', 'modifier-compound-adjective'],
      [new RegExp(`\\b(?:Generative|Artificial|Machine|Cloud|Modern|Advanced)\\s+${A}\\s+(?=(?:tools|systems|models|features|solutions|products|platforms|applications|workflows|services|pipelines|dashboards|reports|infrastructure|capabilities|technologies|frameworks|libraries|environments|deployments|integrations|interfaces|components|modules|delivery|development|engineering|migration|architecture|work|projects)\\b)`, 'g'),
        '', 'modifier-acronym-adjective-noun'],
      [new RegExp(`\\s+(?:on|in|with|using|via|through|for)\\s+(?:Generative|Artificial|Machine|Cloud|Modern|Advanced)\\s+${A}(?=\\s*(?:[,.;]|$))`, 'g'),
        '', 'modifier-acronym-prep-phrase'],
      [new RegExp(`\\b(using|with)\\s+(?:Generative|Artificial|Machine|Cloud|Modern|Advanced)\\s+${A}\\s+for\\s+`, 'g'),
        '$1 ', 'modifier-acronym-purpose'],
      [new RegExp(`,\\s*(?:Generative|Artificial|Machine|Cloud|Modern|Advanced)\\s+${A}\\s*,\\s+and\\s+`, 'g'),
        ' and ', 'modifier-acronym-list-middle-and'],
      [new RegExp(`\\b(?:Generative|Artificial|Machine|Cloud|Modern|Advanced)\\s+${A}\\s*,?\\s+and\\s+`, 'g'),
        '', 'modifier-acronym-coordination-left'],
      [new RegExp(`\\s*,?\\s+and\\s+(?:Generative|Artificial|Machine|Cloud|Modern|Advanced)\\s+${A}(?=\\s*(?:[,.;]|$))`, 'g'),
        '', 'modifier-acronym-coordination-right'],
      [new RegExp(`,\\s*(?:Generative|Artificial|Machine|Cloud|Modern|Advanced)\\s+${A}(?=\\s*,)`, 'g'),
        '', 'modifier-acronym-list-middle'],
      [new RegExp(`\\b(?:Generative|Artificial|Machine|Cloud|Modern|Advanced)\\s+${A},\\s+`, 'g'),
        '', 'modifier-acronym-list-left'],
      // "Generative AI (RAG, LangChain)" -> "RAG, LangChain": the
      // parenthetical items are the backed claim, keep them.
      [new RegExp(`\\b(?:Generative|Artificial|Machine|Cloud|Modern|Advanced)\\s+${A}\\s*\\(([^)]+)\\)`, 'g'),
        '$1', 'modifier-acronym-paren'],
      [new RegExp(`\\b${A}\\s*\\(([^)]+)\\)`, 'g'), '$1', 'acronym-paren'],
      [new RegExp(`\\s*\\(${A}\\)`, 'g'), '', 'paren-acronym'],
      // Slash compound keeps the backed half.
      [new RegExp(`\\b${A}\\s*/\\s*`, 'g'), '', 'slash-left'],
      [new RegExp(`\\s*/\\s*${A}\\b`, 'g'), '', 'slash-right'],
      // Compound adjective: "AI-powered tools" -> "tools".
      [new RegExp(`\\b${A}-(?:powered|driven|based|enabled|first|native|hosted)\\s+`, 'g'),
        '', 'compound-adjective'],
      // Coordination: "on AWS and Azure" -> "on Azure";
      // "Azure and AWS," -> "Azure,". The comma is a list boundary:
      // "Azure and AWS, and RAG" must keep "Azure, and RAG", and
      // "Azure, AWS and Docker" -> "Azure and Docker".
      [new RegExp(`\\s+and\\s+${A}(?=,\\s+and\\b)`, 'g'), '',
        'coordination-right-outer'],
      [new RegExp(`,\\s*${A}\\s*,\\s+and\\s+`, 'g'), ' and ',
        'list-middle-comma-and'],
      [new RegExp(`,\\s*${A}\\s+and\\s+`, 'g'), ' and ',
        'list-middle-and'],
      [new RegExp(`\\b${A}\\s+and\\s+`, 'g'), '', 'coordination-left'],
      [new RegExp(`\\s*,?\\s+and\\s+${A}(?=\\s*(?:[,.;]|$))`, 'g'), '', 'coordination-right'],
      // "React and AWS delivery" / "Docker and AWS for banking":
      // coordinated acronym before a noun/prep drops with its "and".
      [new RegExp(`\\s+and\\s+${A}(?=\\s+(?:delivery|development|engineering|migration|architecture|work|projects|for|with|across|in|on)\\b)`, 'g'),
        '', 'coordination-right-noun'],
      // List item: "Python, AI, SQL" -> "Python, SQL";
      // "spans AI, Python" -> "spans Python".
      [new RegExp(`,\\s*${A}(?=\\s*,)`, 'g'), '', 'list-middle'],
      [new RegExp(`\\b${A},\\s+`, 'g'), '', 'list-left'],
      // Prepositional phrase at clause end: "expert in AWS." /
      // "CI/CD on AWS, cutting..." -> drop prep + acronym.
      [new RegExp(`\\s+(?:on|in|with|using|via|through|for)\\s+${A}(?=\\s*(?:[,.;]|$))`, 'g'),
        '', 'prep-phrase'],
      // "delivery using AWS to cut costs" -> "delivery to cut costs".
      [new RegExp(`\\s+(?:using|via|through)\\s+${A}(?=\\s+to\\s+[a-z]+)`, 'g'),
        '', 'prep-purpose'],
      // Adjective before a known plural noun: "AI tools" -> "tools".
      // A verb after the acronym ("AWS is...") is a subject claim,
      // never an adjective — that shape stays unrepairable.
      [new RegExp(`\\b${A}\\s+(?=(?:tools|systems|models|features|solutions|products|platforms|applications|workflows|services|pipelines|dashboards|reports|infrastructure|capabilities|technologies|frameworks|libraries|environments|deployments|integrations|interfaces|components|modules|delivery|development|engineering|migration|architecture|work|projects)\\b)`, 'g'),
        '', 'adjective-noun'],
      // Final shipped re-audit only (opts.nounPhrase, corpus there
      // includes original bullets so only truly-unbacked acronyms
      // reach here): acronym+noun phrase in list/coordination —
      // "REST APIs, and JSON validation to support…" held Sahil
      // because no shape could remove it. Earlier lanes keep the
      // old shapes so a true claim is never stripped before the
      // original-bullet evidence is consulted.
      ...(opts.nounPhrase ? [
        [new RegExp(`\\s*,?\\s+and\\s+${A}\\s+[a-z][a-z-]*(?=\\s+(?:to|for|across|in|on|with|through)\\b)`, 'g'),
          '', 'coordination-right-nounphrase'],
        [new RegExp(`\\s*,?\\s+and\\s+${A}\\s+[a-z][a-z-]*(?=\\s*[.;])`, 'g'),
          '', 'coordination-right-nounphrase-end'],
        [new RegExp(`,\\s*${A}\\s+[a-z][a-z-]*\\s*(?=,)`, 'g'),
          '', 'list-middle-nounphrase'],
        [new RegExp(`\\b${A}\\s+[a-z][a-z-]*\\s*,\\s+and\\s+`, 'g'),
          '', 'list-left-nounphrase'],
        [new RegExp(`\\b${A}\\s+[a-z][a-z-]*\\s+and\\s+`, 'g'),
          '', 'coordination-left-nounphrase'],
        [new RegExp(`\\s+(?:with|using|via|through|for|in|on)\\s+${A}\\s+[a-z][a-z-]*(?=\\s*[.;])`, 'g'),
          '', 'prep-nounphrase-end'],
      ] : []),
    ]
    for (let guard = 0; guard < 8; guard += 1) {
      if (!new RegExp(`\\b${A}\\b`).test(s)) break
      let fired = false
      // Fail closed: while a modifier+acronym phrase occurrence
      // remains, generic list/coordination rules must not strip
      // only the acronym and strand the modifier.
      const phraseRemains = new RegExp(
        `\\b(?:Generative|Artificial|Machine|Cloud|Modern|Advanced)\\s+${A}\\b`)
        .test(s)
      for (const [re, rep, kind] of rules) {
        if (phraseRemains && !/^(?:modifier|spelled|acronym-including)/
          .test(kind)) continue
        const next = s.replace(re, rep)
        if (next !== s) {
          s = next; fired = true
          applied.push(`unbacked-acronym-removed:${acr}:${kind}`)
          break
        }
      }
      if (!fired) break
    }
  }
  s = cleanStripGarble(s.replace(/\s{2,}/g, ' ').replace(/\s+([.,;])/g, '$1')
    .replace(/,\s*\./g, '.').trim())
  // Sentence-initial removal can leave a lowercase opener.
  s = s.replace(/(^|[.!?]\s+)([a-z])/, (m, p, c) => p + c.toUpperCase())
  const remaining = unbackedSummaryAcronyms(s, backingCorpus)
  const words = s.split(/\s+/).filter(Boolean).length
  if (remaining.length || SUMMARY_GARBLE.test(s) || hasStripGarble(s) || words < 20
      || summaryNumbers(s) !== summaryNumbers(original))
    return { summary: original, changed: false, removed: [],
      remaining: unbacked, applied: [] }
  return { summary: s, changed: s !== original,
    removed: unbacked.filter((a) => !remaining.includes(a)),
    remaining, applied }
}

// Shipped-summary check-53 resolution (verify10 leftover): the
// quality lane audited its code summary, FRR discarded that summary
// and shipped the writer summary, so the lane gate verdict never
// described the shipped text (unbacked AWS/AI sailed through).
// Re-audit the ADOPTED summary against the final shipped bullets:
// repair repeat + unbacked acronyms deterministically; if that
// cannot clean it, adopt the lane code summary when IT is clean
// against the same bullets; otherwise keep the writer text and
// report remaining faults for an honest block. Never silent.
export function resolveShippedSummaryCheck53({
  summary = '', codeSummary = '', backingCorpus = '',
  coverageContext = null,
} = {}) {
  const writer = s69(summary)
  const repeat = repairSummarySentenceRepeat(writer)
  const acronym = repairUnbackedSummaryAcronyms(
    repeat.summary, backingCorpus, { nounPhrase: true })
  const repaired = acronym.summary
  const remaining = [...acronym.remaining]
  const repeatRemaining = summaryRepeatPairs(repaired).pairs
  const words = repaired.split(/\s+/).filter(Boolean).length
  // Verify12: check-53-clean is not summary-clean. The precise-brief
  // repair was rolled back, ship-gate repair rebuilt from original
  // sentences, acronym strip "succeeded", and a 75%-coverage
  // original-like summary shipped while a coverage-aware code
  // summary sat unused. When the caller supplies the gate's own
  // coverage context, the repaired writer summary and the code
  // summary compete on that measure: a writer summary with no
  // error-severity fault ships byte-identical; a failing one yields
  // to a clean / strictly rank-better deterministic rebuild.
  if (coverageContext) {
    const ctx = coverageContext
    const voice = ctx.voice || null
    const measureSafe = (text) => {
      try {
        return measureSummaryCoverage({
          summary: text,
          bullets: ctx.factBullets || ctx.bullets || [],
          skills: ctx.skills || [],
          targetRole: ctx.targetRole || '',
          domainWords: ctx.domainWords || [],
          originalSummary: ctx.originalSummary || '' })
      } catch { return null }
    }
    const factText = [
      ...((ctx.factBullets || ctx.bullets || []).map((b) =>
        typeof b === 'string' ? b
          : [b?.original, b?.text, b?.rewritten]
            .find((v) => typeof v === 'string') || '')),
      ctx.originalSummary || '',
    ].join(' ').toLowerCase().replace(/[,\s+]/g, '')
    const inventedOf = (measure) => (measure?.resultNumbers || [])
      .filter((n) => !factText.includes(
        String(n).toLowerCase().replace(/[,\s+]/g, '')))
    const firstPersonOf = (text) =>
      (String(text).match(/\bI\b|\bmy\b|\bme\b/gi) || []).length
    const errorsOf = (text, measure, unbacked, repeatPairs) => {
      const errors = [...(measure?.errorIssues || [])]
        .map((i) => i.slot || i.type)
      if (voice === 'no-i' && firstPersonOf(text)) errors.push('voice')
      if (inventedOf(measure).length) errors.push('invented_metric')
      if (unbacked.length) errors.push('unbacked_acronym')
      if (repeatPairs.length) errors.push('sentence_repeat')
      if (SUMMARY_GARBLE.test(text)) errors.push('garble')
      return [...new Set(errors)]
    }
    const rankOf = (text, measure, errors) => {
      const w = text.split(/\s+/).filter(Boolean).length
      return [measure?.garble ? measure.garble.garbleCount : 0,
        inventedOf(measure).length,
        voice === 'no-i' ? firstPersonOf(text) : 0,
        (measure?.missingMustCoverSkills || []).length,
        measure?.yearsMissing ? 1 : 0,
        measure?.tense && !measure.tense.ok ? 1 : 0,
        errors.length,
        measure?.resultNumbers?.length ? 0 : 1,
        (measure?.missingTopSkills || []).length,
        -(measure?.coveragePct || 0),
        w < 40 ? 40 - w : Math.max(0, w - 75)]
    }
    const rankBetter = (a, b) => a.some((v, i) => v !== b[i]
      && a.slice(0, i).every((u, j) => u === b[j]) && v < b[i])
    const candMeasure = measureSafe(repaired)
    const candErrors = errorsOf(repaired, candMeasure, remaining,
      repeatRemaining)
    if (candMeasure && candErrors.length) {
      // Deterministic repair candidate (six-resume verify): a
      // writer summary missing one top fact (Microsoft Copilot /
      // UAT) or carrying repairable garble must compete after
      // repairSummaryCoverage, not ship flagged while the repair
      // that fixes it sits unused at the final stage.
      try {
        const repairedShip = repairSummaryCoverage({
          summary: repaired,
          bullets: ctx.bullets || ctx.factBullets || [],
          factBullets: ctx.factBullets || ctx.bullets || [],
          skills: ctx.skills || [], targetRole: ctx.targetRole || '',
          domainWords: ctx.domainWords || [], voice,
          originalSummary: ctx.originalSummary || '' })
        const rt = s69(repairedShip.summary)
        const rm = rt ? measureSafe(rt) : null
        const rUnbacked = rt ? unbackedSummaryAcronyms(rt, backingCorpus) : []
        const rRepeat = rt ? summaryRepeatPairs(rt).pairs : []
        const rErrors = rt ? errorsOf(rt, rm, rUnbacked, rRepeat) : []
        const rWords = rt.split(/\s+/).filter(Boolean).length
        if (rt && rm && rWords >= 40 && rWords <= 75
          && !rUnbacked.length && !rRepeat.length
          && !measureSummaryGarble(rt).garbleCount
          && !(voice === 'no-i' && firstPersonOf(rt))
          && (rErrors.length < candErrors.length
            || rankBetter(rankOf(rt, rm, rErrors),
              rankOf(repaired, candMeasure, candErrors)))) {
          return { summary: rt, source: 'writer_repaired',
            removed: acronym.removed, remaining: [], repeatPairs: [],
            applied: [...repeat.applied, ...acronym.applied,
              `summary-coverage-repaired:${candErrors.join(',')}`,
              ...repairedShip.actions],
            coverage: { candidatePct: candMeasure.coveragePct,
              candidateErrors: candErrors,
              codePct: rm.coveragePct, codeErrors: rErrors },
            flag: { bulletId: null, kind: 'summary_coverage_repaired',
              action: `Writer summary failed the shipped coverage gate (${candErrors.join(', ')}) and was deterministically repaired before shipping (garble/top-fact/tense repair, no invented fact). Admin: check the summary before sending.` } }
        }
      } catch { /* repair candidate unavailable; code summary competes */ }
      const code = s69(codeSummary)
      const codeWords = code.split(/\s+/).filter(Boolean).length
      const codeMeasure = code ? measureSafe(code) : null
      const codeUnbacked = code
        ? unbackedSummaryAcronyms(code, backingCorpus) : []
      const codeRepeat = code ? summaryRepeatPairs(code).pairs : []
      const codeErrors = code
        ? errorsOf(code, codeMeasure, codeUnbacked, codeRepeat) : []
      const codeBasicValid = Boolean(code && codeMeasure
        && codeWords >= 40 && codeWords <= 75
        && !codeUnbacked.length && !codeRepeat.length
        && !SUMMARY_GARBLE.test(code)
        && !measureSummaryGarble(code).garbleCount
        && !(voice === 'no-i' && firstPersonOf(code)))
      const coverage = {
        candidatePct: candMeasure.coveragePct,
        candidateErrors: candErrors,
        codePct: codeMeasure?.coveragePct ?? null,
        codeErrors,
      }
      if (codeBasicValid && (codeErrors.length < candErrors.length
          || rankBetter(rankOf(code, codeMeasure, codeErrors),
            rankOf(repaired, candMeasure, candErrors)))) {
        return { summary: code, source: 'code_summary_adopted',
          removed: acronym.removed, remaining: [], repeatPairs: [],
          applied: [...repeat.applied, ...acronym.applied,
            `summary-code-adopted:coverage-repair-fail:${candErrors.join(',')}`],
          coverage,
          flag: { bulletId: null, kind: 'summary_code_summary_adopted',
            action: `Writer summary failed the shipped coverage gate (${candErrors.join(', ')}; coverage ${candMeasure.coveragePct}%, missing ${(candMeasure.missingMustCoverSkills || []).join(', ') || 'none'}) after precise-brief repair/rollback, so the deterministic coverage-aware rebuild ships instead (coverage ${codeMeasure.coveragePct}%${codeErrors.length ? `; remaining gaps: ${codeErrors.join(', ')}` : ''}${voice === 'first-person' ? '; voice changes to no-I' : ''}). Admin: check the summary before sending; do not restore unbacked claims without bullet proof.` } }
      }
      return { summary: remaining.length || repeatRemaining.length
          ? writer : repaired,
        source: remaining.length || repeatRemaining.length
          ? 'writer_unresolved' : 'writer_repaired',
        removed: remaining.length || repeatRemaining.length
          ? [] : acronym.removed,
        remaining, repeatPairs: repeatRemaining,
        applied: remaining.length || repeatRemaining.length
          ? [] : [...repeat.applied, ...acronym.applied],
        coverage,
        flag: { bulletId: null, kind: 'summary_coverage_unresolved',
          action: `Shipped summary still fails the coverage gate (${candErrors.join(', ')}; coverage ${candMeasure.coveragePct}%, missing ${(candMeasure.missingMustCoverSkills || []).join(', ') || 'none'}) and no clean/rank-better deterministic rebuild was available. Fix the summary by hand before sending.` } }
    }
  }
  if (!remaining.length && !repeatRemaining.length
      && (words >= 40 || repaired === writer))
    return { summary: repaired,
      source: repaired !== writer ? 'writer_repaired' : 'writer',
      removed: acronym.removed, remaining: [],
      repeatPairs: [], applied: [...repeat.applied, ...acronym.applied],
      flag: acronym.removed.length || repeat.applied.length ? {
        bulletId: null, kind: 'summary_unbacked_acronym_repaired',
        action: `Shipped summary re-audited against final bullets (check 53): removed unbacked acronym(s) ${acronym.removed.join(', ') || 'none'}${repeat.applied.length ? ' and repaired a repeated summary sentence' : ''} before shipping; the skills wall is untouched — confirm on the call where the candidate used ${acronym.removed.join('/') || 'the removed claim'} before putting it back in the summary.`,
      } : null }
  const code = s69(codeSummary)
  const codeWords = code.split(/\s+/).filter(Boolean).length
  if (code && codeWords >= 40 && codeWords <= 75
      && !SUMMARY_FIRST_PERSON.test(code)
      && !unbackedSummaryAcronyms(code, backingCorpus).length
      && !summaryRepeatPairs(code).pairs.length)
    return { summary: code, source: 'code_summary_adopted',
      removed: acronym.removed, remaining: [], repeatPairs: [],
      applied: [...repeat.applied, ...acronym.applied,
        'summary-code-adopted:check53'],
      flag: { bulletId: null, kind: 'summary_code_summary_adopted',
        action: `Writer summary failed shipped check 53 (unbacked acronym(s): ${remaining.join(', ') || 'none'}${repeatRemaining.length ? '; repeated sentence' : ''}${words < 40 ? `; ${words} words after repair` : ''}) and could not be repaired cleanly, so the deterministic code summary ships instead. Admin: check summary coverage before sending; do not restore the unbacked claim without bullet proof.` } }
  // Repair that cleans check 53 but lands under 40 words still
  // beats shipping the unbacked claim when no code summary exists.
  if (!remaining.length && !repeatRemaining.length)
    return { summary: repaired, source: 'writer_repaired',
      removed: acronym.removed, remaining: [], repeatPairs: [],
      applied: [...repeat.applied, ...acronym.applied],
      flag: { bulletId: null, kind: 'summary_unbacked_acronym_repaired',
        action: `Shipped summary re-audited against final bullets (check 53): removed unbacked acronym(s) ${acronym.removed.join(', ')}; summary is now ${words} words — admin, check it still reads as a whole-resume overview before sending.` } }
  return { summary: writer, source: 'writer_unresolved',
    removed: [], remaining, repeatPairs: repeatRemaining,
    applied: [],
    flag: { bulletId: null, kind: 'summary_unbacked_acronym_unresolved',
      action: `Shipped summary fails check 53 against final bullets (unbacked acronym(s): ${remaining.join(', ') || 'none'}${repeatRemaining.length ? '; repeated sentence' : ''}) and neither deterministic repair nor a clean code summary could fix it. Fix the summary by hand before sending; do not pass it by cutting the skills wall.` } }
}

// Code-built summary (verify11 Lane A rebuild): result lead + code
// years, then must-cover breadth in present-tense prose. The old
// builder named only the first 3 wall-order proven tools plus a
// generic "documented definitions and validated outputs" pad, so a
// deterministic_rebuild shipped thin (Kubernetes/Angular/MERN/WCAG/
// Docker missing) and tense-mixed ("uses ... validated"), and the
// ship gate blocked on the rebuild itself. Now the SAME coverage
// measure the gate uses (measureSummaryCoverage on the candidate's
// fact bullets + declared original summary) picks the names, every
// name is backed by a shipped bullet (check 53), and the prose is
// built to the gate's own rules: 40-75 words, no repeated sentence,
// present-tense anchor with past only in the result clause, no
// first person, composite employer never narrowed to one part.
// Used when the writer summary fails — model wording not trusted.
const SUMMARY_FIRST_PERSON = /\bI\b|\bmy\b|\bme\b/i
export function buildCodeSummary(resume, {
  claimableYears = null, domainLabel = '', originalSummary = '',
  mustCoverSkills = null, topSkills = null, factBullets = null,
} = {}) {
  const roles = resume.roles || []
  const projects = resume.projects || []
  const years = claimableYears ?? computeDomainYears(roles, []).claimableDomainYears
  // Headline tool suffix ("... - React / Node.js / Java / Spring")
  // eats the word budget and reads as a tool-list; the names return
  // below as backed breadth prose instead.
  let title = s69(resume.headline || roles[0]?.title || 'Professional')
    .split('|')[0].trim() || 'Professional'
  const dashAt = title.indexOf(' - ')
  if (dashAt > 0 && /[/,]/.test(title.slice(dashAt + 3)))
    title = title.slice(0, dashAt).trim()
  const bulletText = (b) => (typeof b === 'string' ? b
    : [b?.rewritten, b?.text, b?.original].find((v) => typeof v === 'string') || '')
  const allBullets = [
    ...roles.flatMap((role, ri) => (role.bullets || [])
      .map((b, bi) => ({ b: bulletText(b), ri, bi }))),
    ...projects.flatMap((p, pi) => (p.bullets || [])
      .map((b, bi) => ({ b: bulletText(b), ri: roles.length + pi, bi }))),
  ].filter((x) => x.b)
  const shippedTexts = allBullets.map((x) => x.b)
  const score = ({ b }) => {
    let s = 0
    if (/\$[\d,.]+[KMB]?/.test(b)) s += 4
    if (/\d+(?:\.\d+)?\s*%/.test(b)) s += 3
    if (/\d[\d,.]*\+?\s+(?:users|SKUs|KPIs|reports|records|claims|dashboards|systems|stores|members|clients|pages)\b/i.test(b)) s += 2
    if (hasMetricNumber(b)) s += 1
    return s
  }
  const ranked = [...allBullets].sort((a, b) => score(b) - score(a) || a.ri - b.ri)
  // Best RESULT segment across bullets (Alekya live: "3-person team"
  // segment beat the 40% latency result -> summary lead fail).
  // First-person segments never enter a no-I rebuild.
  const segScore = (seg) => {
    let v = 0
    if (/\$[\d,.]+[KMB]?/.test(seg)) v += 4
    if (/\d+(?:\.\d+)?\s*%/.test(seg)) v += 3
    if (/\d[\d,.]*\+?\s+(?:users|SKUs|KPIs|reports|records|claims|dashboards|systems|stores|members|clients|pages|employees)\b/i.test(seg)) v += 2
    if (hasMetricNumber(seg)) v += 0.5
    if (/\d+-person team|\bteam of \d+/.test(seg)) v -= 2
    if (/^[A-Z][a-z]+(?:tion|sion|ment|ness|ity)\b/.test(seg)) v -= 1.5
    return v
  }
  // Segment split never breaks Node.js / 2.5-style dots.
  const segCandidates = allBullets
    .flatMap((x) => x.b.split(/;\s*|\.\s+(?=[A-Z])/).map((seg) => seg.trim())
      .filter(Boolean).map((seg) => ({ ...x, seg, v: segScore(seg) - (x.ri === 0 && x.bi === 0 ? 0.5 : 0) })))
    .filter((x) => !SUMMARY_FIRST_PERSON.test(x.seg))
    .sort((a, b) => b.v - a.v || a.ri - b.ri || a.bi - b.bi)
  const pick = segCandidates[0] || ranked.find((x) => !SUMMARY_FIRST_PERSON.test(x.b))
  const current = roles.find((role) => /present|current/i.test(role.dates || ''))
  const co = current?.company
    ? String(current.company).replace(/\s*\([^)]*\)\s*$/, '').trim() : ''
  // Contractor-safe: a composite company line ("Vendor / Client")
  // is never narrowed to one part in the result clause either.
  const expandComposite = (text) => {
    const parts = co.split(/\s*\/\s*/).map((x) => x.trim()).filter(Boolean)
    if (parts.length < 2 || text.toLowerCase().includes(co.toLowerCase()))
      return text
    for (const part of parts) {
      if (parts.some((o) => o !== part
        && text.toLowerCase().includes(o.toLowerCase()))) continue
      const esc = part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const re = new RegExp(`\\b(at|for|with|through)\\s+${esc}(?![A-Za-z0-9/])`, 'i')
      if (re.test(text)) return text.replace(re, `$1 ${co}`)
    }
    return text
  }
  const VERB_PAST = { reduce: 'reduced', reduces: 'reduced', profile: 'profiled',
    validate: 'validated', validates: 'validated', reconcile: 'reconciled',
    track: 'tracked', tracks: 'tracked', extract: 'extracted', analyze: 'analyzed',
    own: 'owned', clean: 'cleaned', build: 'built', builds: 'built',
    design: 'designed', designs: 'designed', develop: 'developed',
    create: 'created', creates: 'created', manage: 'managed', lead: 'led',
    deliver: 'delivered', delivers: 'delivered',
    automate: 'automated', improve: 'improved', improves: 'improved',
    maintain: 'maintained', support: 'supported', write: 'wrote',
    present: 'presented', consolidate: 'consolidated', examine: 'examined',
    remediate: 'remediated', identify: 'identified', standardize: 'standardized',
    streamline: 'streamlined', coordinate: 'coordinated', translate: 'translated',
    investigate: 'investigated', prepare: 'prepared', gather: 'gathered',
    perform: 'performed', implement: 'implemented', compare: 'compared',
    review: 'reviewed', monitor: 'monitored', audit: 'audited', test: 'tested',
    deploy: 'deployed', migrate: 'migrated', optimize: 'optimized',
    configure: 'configured', integrate: 'integrated', document: 'documented',
    train: 'trained', resolve: 'resolved', log: 'logged', cut: 'cut',
    cuts: 'cut', lift: 'lifted', lifts: 'lifted', boost: 'boosted',
    boosts: 'boosted', drive: 'drove', drives: 'drove', ship: 'shipped',
    launch: 'launched', launches: 'launched' }
  const pastify = (text) => text.replace(
    new RegExp(`\\b(${Object.keys(VERB_PAST).join('|')})\\b`, 'gi'),
    (v, _g, offset) => (offset < 60 ? VERB_PAST[v.toLowerCase()] || v : v))
  const trimClause = (clause, maxWords) => {
    if (clause.split(/\s+/).length <= maxWords) return clause
    const cut = clause.split(/\s+/).slice(0, maxWords).join(' ')
    const comma = cut.lastIndexOf(',')
    let out = (comma > 40 ? cut.slice(0, comma) : cut).replace(/[,;:]+$/, '')
      .replace(/\s+(?:and|with|for|to|the|a|an)$/i, '')
      // Verify10 hunt: trim cut mid-coordination and shipped
      // "...from about 2.5) and lifted." — strip the dangling verb.
      .replace(/\s+and\s+[a-z]+(?:ed|ing)$/i, '')
      .replace(/\s+(?:and|with|for|to|the|a|an)$/i, '')
    // Verify12: trim cut after a coordinated verb + partial object
    // ("...by 40% (...) and lifted provider") — the result number is
    // already carried before "and", so drop the incomplete tail
    // instead of shipping a dangling object.
    const coord = out.match(/^(.*\d[^.;]*?)\s+and\s+[a-z]+(?:ed|ing)?(?:\s+[A-Za-z][\w-]*){0,2}$/i)
    if (coord && !/\d/.test(out.slice(coord[1].length)))
      out = coord[1].replace(/[,;:]+$/, '')
    // Trim inside a parenthetical leaves an unclosed claim.
    if ((out.match(/\(/g) || []).length > (out.match(/\)/g) || []).length)
      out = out.slice(0, out.lastIndexOf('(')).replace(/[,;:\s]+$/, '')
    if (!/\d/.test(out)) {
      // Trim must never cut the result number itself.
      const words = clause.split(/\s+/)
      const numIdx = words.findIndex((w) => /\d/.test(w))
      if (numIdx >= 0) out = words.slice(0, Math.min(words.length, numIdx + 4))
        .join(' ').replace(/[,;:]+$/, '')
    }
    return out
  }
  let resultClause = ''
  if (pick) {
    const seg = (pick.seg || pick.b).replace(/^(?:and|then)\s+/i, '')
      .replace(/\.+$/, '')
    resultClause = trimClause(pastify(seg), 16)
    resultClause = pastify(resultClause)
    resultClause = resultClause.charAt(0).toLowerCase() + resultClause.slice(1)
    resultClause = expandComposite(resultClause).replace(/\bper$/, 'per month')
    if (SUMMARY_FIRST_PERSON.test(resultClause)) resultClause = ''
  }
  // Must-cover breadth: exact gate measure on fact bullets (original
  // bullets when the caller has them, else shipped), declared facts
  // from the candidate's own summary. A name ships only when a
  // shipped bullet backs it — an unbacked acronym never re-enters
  // through the rebuild (check 53).
  const wallLines = resume.skillsLines || []
  const wallNames = wallLines.flatMap((l) => l.names || [])
  const factTexts = (factBullets || resume.originalBullets || shippedTexts)
    .map((b) => (typeof b === 'string' ? b
      : [b?.original, b?.text, b?.rewritten].find((v) => typeof v === 'string') || ''))
    .filter(Boolean)
  const declaredSummary = s69(originalSummary) || s69(resume.originalSummary)
  let measure = null
  try {
    measure = measureSummaryCoverage({
      summary: '', bullets: factTexts.length ? factTexts : shippedTexts,
      skills: wallNames, targetRole: title,
      domainWords: [domainLabel].filter(Boolean),
      originalSummary: declaredSummary })
  } catch { measure = null }
  const backed = (name) => shippedTexts.some((t) => summaryPhraseMatch(t, name))
  const cleanName = (name) => String(name || '').replace(/\*\*/g, '')
    .replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim()
  const wanted = []
  const want = (name, must) => {
    const clean = cleanName(name)
    if (!clean || clean.length > 40 || SUMMARY_FIRST_PERSON.test(clean)) return
    if (wanted.some((w) => w.name.toLowerCase() === clean.toLowerCase())) return
    if (!backed(clean)) return
    wanted.push({ name: clean, must })
  }
  for (const n of (mustCoverSkills || measure?.mustCoverSkills || [])) want(n, true)
  for (const n of (topSkills || measure?.topSkills || [])) want(n, false)
  // Filler breadth (only to reach the word floor): proven wall names
  // by bullet frequency, category-diverse, never wall-only claims.
  const filler = []
  {
    const seenCats = new Set()
    const scored = []
    for (const line of wallLines) {
      for (const raw of line.names || []) {
        const parts = String(raw).split('/').map((x) => x.trim())
        const names = parts.length > 1
          && parts.every((p) => /^[A-Za-z][A-Za-z. ]{2,}$/.test(p)) ? parts : [raw]
        for (const rawName of names) {
          const clean = cleanName(rawName)
            .replace(/(\.[A-Za-z]+)\s+\d+$/i, '$1').trim()
          if (!clean || wanted.some((w) => w.name.toLowerCase() === clean.toLowerCase())
            || scored.some((x) => x.name.toLowerCase() === clean.toLowerCase())) continue
          const freq = shippedTexts.filter((t) => summaryPhraseMatch(t, clean)).length
          if (freq) scored.push({ name: clean, freq, cat: line.category || '' })
        }
      }
    }
    scored.sort((a, b) => b.freq - a.freq)
    for (const x of scored) {
      filler.push({ ...x, diverse: !seenCats.has(x.cat) })
      seenCats.add(x.cat)
    }
    filler.sort((a, b) => (b.diverse - a.diverse) || b.freq - a.freq)
  }
  const rawDomain = s69(domainLabel) || (resume.domainKeywords || []).join(' and ')
  // Verify10: detectedDomain can BE the title; restating it is the
  // check-53 repeat. A domain whose words mostly sit in the title
  // adds nothing.
  const titleToks = summaryToks(title)
  const domainToks = [...summaryToks(rawDomain)]
  const domain = domainToks.length && domainToks.length <= 6
    && domainToks.filter((w) => titleToks.has(w)).length / domainToks.length < 0.6
    ? rawDomain.trim() : ''
  const variant = [...`${resume.name || ''}${title}`]
    .reduce((n, ch) => n + ch.charCodeAt(0), 0) % 3
  const leadOf = (clause) => (years >= 1
    ? `${title} with ${years} years of experience${clause ? ` who ${clause}` : ''}.`
    : `${title}${clause ? ` who ${clause}` : ' with hands-on project experience'}.`)
  const joinNames = (names) => (names.length <= 2 ? names.join(' and ')
    : `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`)
  const CORE = ['Core work spans', 'Day-to-day work uses', 'Core tools include']
  const BROADER = ['Broader work covers', 'Experience also covers',
    'Broader experience spans']
  const EXTRA = ['Additional work covers', 'Further experience includes',
    'Additional tools include']
  const nameSentences = (names) => {
    if (!names.length) return []
    if (names.length <= 7) return [`${CORE[variant]} ${joinNames(names)}.`]
    // One list sentence only (28 Dec six-resume verify: the builder
    // shipped three spans/covers list sentences = list dump).
    // Remaining names weave into short delivery clauses with a
    // purpose tail, at most 7 names a sentence.
    const out = [`${CORE[variant]} ${joinNames(names.slice(0, 7))}.`]
    const rest = names.slice(7)
    const tails = ['in production', 'for clients', 'across platforms']
    const verbs = ['Broader delivery uses', 'Further work applies',
      'Additional delivery covers']
    // Balance the rest over the fewest prose sentences (max 7
    // names each): a fixed chunk size made the 13th breadth name
    // buy a whole new sentence template and overflow the cap.
    const chunk = Math.ceil(rest.length / Math.ceil(rest.length / 7))
    for (let i = 0, k = 0; i < rest.length; i += chunk, k++) {
      out.push(`${verbs[k % verbs.length]} ${joinNames(rest.slice(i, i + chunk))} ${tails[k % tails.length]}.`)
    }
    return out
  }
  const employer = co ? [`Current role sits with ${co}.`,
    `Currently working with ${co}.`, `Current work is with ${co}.`][variant] : ''
  const wordsOfText = (t) => t.split(/\s+/).filter(Boolean).length
  const assemble = (names, clause, withDomain, withEmployer, extra = '') => [
    leadOf(clause), extra, ...nameSentences(names),
    withDomain && domain ? `Delivery focus is ${domain}.` : '',
    withEmployer ? employer : '',
  ].filter(Boolean).join(' ')
  // Greedy fit: must-cover names first, then top breadth, inside
  // 75 words with the employer line reserved. Domain joins only
  // when it fits after must-cover; filler/second-result only to
  // reach the 40-word floor — never generic pad prose.
  const names = []
  for (const w of wanted) {
    const trial = [...names, w.name]
    if (wordsOfText(assemble(trial, resultClause, false, true)) <= 75)
      names.push(w.name)
    // A long breadth name that does not fit must not block a
    // shorter proven name later in the list (Docker after REST APIs).
  }
  let withDomain = Boolean(domain)
    && wordsOfText(assemble(names, resultClause, true, true)) <= 75
  let text = assemble(names, resultClause, withDomain, true)
  if (wordsOfText(text) < 40) {
    for (const f of filler) {
      if (wordsOfText(text) >= 40) break
      const trial = [...names, f.name]
      const cand = assemble(trial, resultClause, withDomain, true)
      if (wordsOfText(cand) <= 75) { names.push(f.name); text = cand }
    }
  }
  // Real result/work segments as own past-tense sentences until
  // the floor is reached (max 2). "Also ..." prefix: a verbatim
  // bullet sentence in the summary is check-42 repeat, and generic
  // pad prose is what shipped thin/tense-mixed in verify11.
  const usedSegs = new Set([`${pick?.ri}:${pick?.bi}`])
  // Check 42: a summary sentence overlapping the first bullet
  // >=0.75 fails; pads stay well under that against it.
  const overlapWith = (a, b) => {
    const A = summaryToks(a); const B = summaryToks(b)
    if (!A.size || !B.size) return 0
    return [...A].filter((w) => B.has(w)).length / Math.min(A.size, B.size)
  }
  for (let padCount = 0; padCount < 2 && wordsOfText(text) < 40; padCount += 1) {
    const candidates = [
      ...segCandidates.filter((x) => !usedSegs.has(`${x.ri}:${x.bi}`)
        && score(x) > 0 && hasMetricNumber(x.seg)),
      // Thin resume: a whole factual work segment beats generic pad.
      ...segCandidates.filter((x) => !usedSegs.has(`${x.ri}:${x.bi}`)
        && x.seg.split(/\s+/).length >= 5)
        .sort((a, b) => b.seg.split(/\s+/).length - a.seg.split(/\s+/).length),
    ]
    let placed = false
    for (const second of candidates) {
      if (usedSegs.has(`${second.ri}:${second.bi}`)) continue
      usedSegs.add(`${second.ri}:${second.bi}`)
      let seg2 = trimClause(pastify(second.seg.replace(/^(?:and|then)\s+/i, '')
        .replace(/\.+$/, '')), 14)
      seg2 = expandComposite(seg2).replace(/[.\s]+$/, '')
      const pad = seg2 && !SUMMARY_FIRST_PERSON.test(seg2)
        ? `Also ${seg2.charAt(0).toLowerCase()}${seg2.slice(1)}.` : ''
      if (!pad || overlapWith(pad, shippedTexts[0] || '') >= 0.6) continue
      const cand = text.replace(/([.!?])\s+/, `$1 ${pad} `)
      if (wordsOfText(cand) > 75 || summaryRepeatPairs(cand).pairs.length) continue
      text = cand; placed = true; break
    }
    if (!placed) break
  }
  if (wordsOfText(text) > 75) {
    // Over cap (long title/result/names): drop domain, then
    // employer, then trim the result clause, then non-must names,
    // must-cover names last — coverage is the point of the rebuild.
    withDomain = false
    text = assemble(names, resultClause, false, true)
    if (wordsOfText(text) > 75) text = assemble(names, resultClause, false, false)
    if (wordsOfText(text) > 75 && resultClause) {
      resultClause = trimClause(resultClause,
        Math.max(6, wordsOfText(resultClause)
          - (wordsOfText(text) - 75)))
      text = assemble(names, resultClause, false, false)
    }
    while (wordsOfText(text) > 75 && names.length > 2) {
      names.pop()
      text = assemble(names, resultClause, false, false)
    }
  }
  // Final gate-shape safety on the exact shipped text: tense
  // dictionary-normalized, repeat repaired, first person impossible
  // by construction (asserted in tests, never shipped silently —
  // a first-person leak drops the result clause instead).
  text = normalizeSummaryTense(text).text
  if (summaryRepeatPairs(text).pairs.length)
    text = repairSummarySentenceRepeat(text).summary
  if (SUMMARY_FIRST_PERSON.test(text)) {
    text = assemble(names, '', withDomain, true)
    text = normalizeSummaryTense(text).text
  }
  // Verify12 builder guarantee: tense/repeat repair runs AFTER the
  // greedy fit and can expand past 75w; a >75w code summary is then
  // rejected by the shipped-summary resolver and the failed writer
  // summary ships instead. Re-fit after normalization: domain and
  // employer first, non-must names next, result clause trimmed,
  // must-cover names only as the last resort.
  {
    const mustNames = new Set(wanted.filter((w) => w.must)
      .map((w) => w.name.toLowerCase()))
    let withEmployer = true
    for (let guard = 0; wordsOfText(text) > 75 && guard < 40; guard += 1) {
      if (withDomain) withDomain = false
      else if (withEmployer && employer) withEmployer = false
      else {
        const dropAt = names.map((n, i) => [n, i]).reverse()
          .find(([n]) => !mustNames.has(n.toLowerCase()))?.[1]
        if (dropAt !== undefined) names.splice(dropAt, 1)
        else if (resultClause && wordsOfText(resultClause) > 6)
          resultClause = trimClause(resultClause,
            wordsOfText(resultClause) - 1)
        else if (names.length > 2) names.pop()
        else break
      }
      text = assemble(names, resultClause, withDomain, withEmployer)
      text = normalizeSummaryTense(text).text
      if (summaryRepeatPairs(text).pairs.length)
        text = repairSummarySentenceRepeat(text).summary
      if (SUMMARY_FIRST_PERSON.test(text))
        text = normalizeSummaryTense(
          assemble(names, '', withDomain, withEmployer)).text
    }
  }
  text = repairSummaryGarble(text).text || text
  text = normalizeSummaryTense(text).text
  return text.replace(/\s{2,}/g, ' ').trim()
}

export function summaryNeedsRebuild(summary, { claimableYears = null, bulletCorpus = '' } = {}) {
  const s = s69(summary)
  if (!s.trim()) return 'empty'
  const words = s.split(/\s+/).filter(Boolean).length
  const floor = claimableYears !== null && claimableYears < 1 ? 30 : 40 // 40-75 (28 Dec verify5 cap, aim 55-65), fresher floor 30
  if (words < floor) return `too-short-${words}w`
  // 61-75 is inside the writer cap: never rebuild it away before
  // summary coverage repair gets to see it (28 Dec follow-up).
  if (words > 75) return `too-long-${words}w`
  if (/\bNext using\b|\$\d+\.\s|\band\.\s|\bthe\.|\s,|,,/.test(s)) return 'broken-phrase'
  if (/\bwho (?:profile|validate|extract|analyze|analyse|design|build|track|own|reduce|examine|consolidate|present|log|standardize)\b/i.test(s))
    return 'broken-grammar-who-present-verb'
  if (/\b(?:current scope includes|scope includes|skills include)\b/i.test(s)) return 'keyword-dump'
  const first = s.split(/(?<=[.!?])\s+/)[0] || ''
  const lead = /\$?\d[\d,.]*\s*(?:%|\+|[KMB]\b)/.test(first.replace(/\b\d+\+?\s*(?:years?|yrs?)\b/gi, 'YEARS'))
    || /\d[\d,.]*\+?\s+(?:pages|users|SKUs|KPIs|reports|records|claims|employees|dashboards|systems|stores|classes|students|patients|clients|members|experiments|tests|models|queries)\b/i.test(first)
  if (!lead) return 'no-result-lead'
  const claimed = s.match(/(\d+)\s*\+?\s*(?:years?|yrs?)\b/i)
  if (claimableYears !== null && claimableYears >= 1 && !claimed) return 'years-missing'
  if (claimed && claimableYears !== null && +claimed[1] > claimableYears) return 'years-overclaim'
  if (/\*\*/.test(s)) return 'markdown'
  if (bulletCorpus) {
    const unbacked = unbackedSummaryAcronyms(s, bulletCorpus)
    if (unbacked.length) return `unbacked-acronym:${unbacked.join(',')}`
  }
  return null
}

const VAGUE_ENDING_PATTERNS = [
  /\bfreeing (?:up )?(?:analyst )?time\b/i, /\bshorten run times\b/i,
  /\bimproving executive reporting\b/i, /\blowering manual compliance effort\b/i,
  /,?\s*(?:improving|enhancing|boosting|increasing|reducing|lowering|freeing|shortening|streamlining)\s+[^.;]{0,60}$/i,
]

export function enforceAll(resume, opts = {}) {
  const r = JSON.parse(JSON.stringify(resume))
  const applied = []
  // 1. Markdown strip everywhere (writer **SQL** leak, live defect).
  const stripField = (obj, key) => {
    if (typeof obj?.[key] === 'string') {
      const out = stripMarkdown(obj[key])
      if (out !== obj[key]) applied.push(`markdown-strip:${key}`)
      obj[key] = out
    }
  }
  stripField(r, 'summary'); stripField(r, 'headline'); stripField(r, 'name')
  for (const role of r.roles || []) role.bullets = (role.bullets || []).map((b) => {
    const out = stripMarkdown(b); if (out !== b) applied.push('markdown-strip:bullet'); return out
  })
  for (const p of r.projects || []) p.bullets = (p.bullets || []).map(stripMarkdown)
  if (Array.isArray(r.addedMetricMeta))
    r.addedMetricMeta = r.addedMetricMeta.map((m) => ({ ...m,
      metric: stripMarkdown(m.metric), original: m.original ? stripMarkdown(m.original) : m.original }))
  // 2. Known-wrong technical phrase (check 50).
  const fixTech = (b) => {
    const out = b.replace(/\bFAISS embeddings\b/gi, 'FAISS vector index')
      .replace(/\bSQL database language\b/gi, 'SQL')
    if (out !== b) applied.push('technical-phrase-fix')
    return out
  }
  for (const role of r.roles || []) role.bullets = role.bullets.map(fixTech)
  for (const p of r.projects || []) p.bullets = p.bullets.map(fixTech)
  // 3. Metric cap + invented-event revert (before summary: summary
  //    result lead must come from a metric that survives the cap).
  applied.push(...enforceMetricCap(r, opts))
  // 3b. Skills wall cleanup: cross-line exact/obvious duplicates,
  // parenthetical duplicates, orphan generic lines merged (wall
  // unique skills preserved; only duplicates leave).
  if ((r.skillsLines || []).length) {
    const norm = (x) => String(x).toLowerCase().replace(/\([^)]*\)/g, '')
      .replace(/[^a-z0-9+#. ]/g, ' ').replace(/\s+/g, ' ').trim()
    const allNames = r.skillsLines.flatMap((l) => l.names || [])
    const { removed: obviousRemoved } = dedupeObviousSkillDuplicates(allNames)
    const seen = new Set()
    for (const line of r.skillsLines) {
      line.names = (line.names || []).filter((name) => {
        if (obviousRemoved.includes(name)) { applied.push(`obvious-dup-crossline:${name}`); return false }
        const k = norm(name)
        if (!k || seen.has(k)) { if (k) applied.push(`dup-skill-crossline:${name}`); return false }
        seen.add(k); return true
      })
    }
    const parenText = r.skillsLines.flatMap((l) => l.names || []).join(', ')
    for (const line of r.skillsLines)
      line.names = line.names.filter((name) => {
        const k = norm(name)
        const parenDup = k && !String(name).includes('(')
          && new RegExp(`\\([^)]*,\\s*${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b[^)]*\\)`, 'i').test(parenText)
        if (parenDup) applied.push(`paren-dup-skill:${name}`)
        return !parenDup
      })
    const orphanIdx = r.skillsLines.findIndex((l) =>
      /^(skills|tools & technologies)$/i.test(String(l.category || '').trim())
      && r.skillsLines.length > 2)
    if (orphanIdx >= 0) {
      const [orphan] = r.skillsLines.splice(orphanIdx, 1)
      const target = [...r.skillsLines].sort((a, b) => (b.names?.length || 0) - (a.names?.length || 0))[0]
      const have = new Set(r.skillsLines.flatMap((l) => l.names || []).map(norm))
      for (const name of orphan.names || [])
        if (!have.has(norm(name))) { target.names.push(name); have.add(norm(name)) }
      applied.push('orphan-skills-line-merged')
    }
    r.skillsLines = r.skillsLines.filter((l) => (l.names || []).length)
  }
  // 3c. Input-wall union (Haswanth live wall -10%): final wall =
  // union(input wall, writer wall); never shrink, dedupe only.
  const inputLines = opts.inputSkillsLines || r.inputSkillsLines || []
  if (inputLines.length) {
    r.skillsLines = r.skillsLines || []
    const normW = (x) => String(x).toLowerCase().replace(/\([^)]*\)/g, '')
      .replace(/[^a-z0-9+#. ]/g, ' ').replace(/\s+/g, ' ').trim()
    for (const line of inputLines) {
      for (const rawName of line.names || []) {
        // Lane C: input "Excel (Power Query, Power Pivot)" vs wall
        // bare "Excel" — normW strips the parenthetical, so the
        // union skipped it and Power Query/Power Pivot disappeared.
        // Base present + sub-skill absent anywhere = re-add the
        // sub-skill standalone; richer form absent entirely = add
        // the richer form itself (subs ride inside it).
        const parenSubs = (String(rawName || '').match(/\(([^)]*)\)/)?.[1] || '')
          .split(/[,/]/).map((t) => t.trim()).filter(Boolean)
        const existingNow = r.skillsLines.flatMap((l) => l.names || [])
        const basePresent = existingNow.some((x) => normW(x) === normW(rawName))
        const units = (parenSubs.length && basePresent) ? parenSubs : [rawName]
        for (const name of units) {
        const existing = r.skillsLines.flatMap((l) => l.names || [])
        if (!name || existing.some((x) => normW(x) === normW(name))) continue
        // already present inside a parenthetical expansion, e.g.
        // "Microsoft Excel (Pivot Tables, Power Query, ...)" — re-adding
        // Power Query standalone trips gate check 44 parenDup.
        const parenHit = existing.some((x) => {
          const m = String(x).match(/\(([^)]*)\)/)
          return m && m[1].split(',').some((t) => normW(t) === normW(name)) })
        if (parenHit) continue
        if (dedupeObviousSkillDuplicates([...existing, name]).removed.includes(name)) continue
        let target = r.skillsLines.find((l) =>
          String(l.category || '').toLowerCase() === String(line.category || '').toLowerCase())
        if (!target) { target = { category: line.category || 'Skills', names: [] }
          r.skillsLines.push(target) }
        target.names.push(name)
        applied.push(`wall-union-add:${name}`)
        }
      }
    }
    r.skillsLines = r.skillsLines.filter((l) => (l.names || []).length)
  }
  // 4. Reverse wall: bullet skill missing from wall -> wall grows.
  const corpus = [...(r.roles || []), ...(r.projects || [])]
    .flatMap((x) => x.bullets || []).join(' ')
  r.skillsLines = r.skillsLines || []
  const wallText = r.skillsLines.flatMap((l) => l.names || []).join(' | ').toLowerCase()
  for (const skill of BULLET_SKILLS) {
    const inBullet = skill === 'A/B Testing' ? /\bA\/B tests?\b/i.test(corpus)
      : corpus.toLowerCase().includes(skill.toLowerCase())
    const inWall = skill === 'A/B Testing' ? /a\/b/.test(wallText)
      : wallText.includes(skill.toLowerCase())
    if (inBullet && !inWall) {
      const line = [...r.skillsLines].sort((a, b) => (b.names?.length || 0) - (a.names?.length || 0))[0]
      if (line) line.names.push(skill)
      else r.skillsLines.push({ category: 'Tools', names: [skill, 'SQL'] })
      applied.push(`reverse-wall-add:${skill}`)
    }
  }
  // 4b. Orphan wall lines (check 44): a claimed skill alone in its
  // category folds into the closest existing line — name preserved,
  // only the orphan category label leaves. Runs after union +
  // reverse-wall, which can create a 1-name line post-cleanup.
  {
    const { lines, merged } = mergeOrphanSkillLines(r.skillsLines || [])
    if (merged.length) {
      r.skillsLines = lines
      for (const m of merged)
        applied.push(m.empty ? `orphan-empty-skill-line-dropped:${m.from}`
          : `orphan-skill-line-merged:${m.from}->${m.to}:${m.names.join(',')}`)
    }
  }
  // 5. Vague result endings + circular wording + long bullets.
  const fixBullet = (b) => {
    let out = b
    const VAGUE_REWRITE = [
      [/\blowering manual compliance effort\b/gi, 'cutting manual compliance work'],
      [/\bcutting manual effort\b/gi, 'cutting manual work'],
      [/\breducing manual effort\b/gi, 'reducing manual work'],
      [/\bmanual effort (each|per|every)\b/gi, 'manual work $1'],
      [/\bimproving executive reporting\b/gi, 'strengthening executive reporting'],
      [/\bfreeing (?:up )?(?:analyst )?time\b/gi, 'saving analyst time'],
      [/\bshorten run times\b/gi, 'reduce run times'],
      [/\bshortening (each [^.]*? cycle)\b/gi, 'reducing $1'],
      [/\bsurfacing ([^.]*?) earlier\b/gi, 'flagging $1 earlier'],
      [/\breducing turnaround time on\b/gi, 'cutting turnaround time on'],
    ]
    for (const [re, rep] of VAGUE_REWRITE) {
      const next = out.replace(re, rep)
      if (next !== out) applied.push('vague-phrase-rewrite')
      out = next
    }
    for (const re of VAGUE_ENDING_PATTERNS) {
      if (re.test(out) && !/\d/.test(out.match(re)?.[0] || '')) {
        out = out.replace(re, '').replace(/[,;\s]+$/, '') + '.'
        applied.push('vague-ending-strip')
      }
    }
    const circ = out.match(/\b([a-z]{3,}s)\b[^.]*\b(?:covering|including|across)\s+(\d+\s+(?:[a-z]+\s+)?)([a-z]{3,}s)\b/i)
    if (circ && circ[1].toLowerCase().replace(/s$/, '') === circ[3].toLowerCase().replace(/s$/, '')) {
      out = out.replace(circ[0], circ[0].replace(new RegExp(`${circ[3]}$`, 'i'), 'ones'))
      applied.push('circular-wording-fix')
    }
    if (out.split(/\s+/).length > 35) {
      const clauses = out.split(/(?<=[;,])\s+/)
      let kept = ''
      for (const c of clauses) {
        if ((kept + ' ' + c).split(/\s+/).length > 35 && kept) break
        kept = kept ? `${kept} ${c}` : c
      }
      if (kept && kept.split(/\s+/).length <= 35) {
        out = kept.replace(/[,;]$/, '') + (kept.endsWith('.') ? '' : '.')
        applied.push('long-bullet-trim')
      }
    }
    // Preserve a trailing ellipsis: collapsing "Framewo..." to
    // "Framewo." destroys the truncation evidence the completeness
    // guard (verify4) needs to roll the bullet back + flag it.
    const ellipsis = /\.\.\.\s*$/.test(out)
    const cleaned = out.replace(/\s+\./g, '.').replace(/\.{2,}/g, '.')
    return ellipsis ? cleaned.replace(/\.\s*$/, '...') : cleaned
  }
  for (const role of r.roles || []) role.bullets = role.bullets.map(fixBullet)
  for (const p of r.projects || []) p.bullets = p.bullets.map(fixBullet)
  // 5b. Near-copy differentiation across roles (Alekya page-load
  // bullets live): later bullet gets its company scope + opener
  // synonym so overlap coefficient drops; facts/numbers untouched.
  {
    const toks = (t) => new Set(t.toLowerCase().replace(/[^a-z0-9 ]/g, ' ')
      .split(/\s+/).filter((w) => w.length > 2))
    const SYN = { cut: 'Reduced', reduce: 'Lowered', build: 'Delivered',
      develop: 'Created', design: 'Shaped', implement: 'Shipped',
      manage: 'Ran', lead: 'Headed', create: 'Built', improve: 'Raised' }
    const flat = []
    ;(r.roles || []).forEach((role, ri) => (role.bullets || [])
      .forEach((b, bi) => flat.push({ ri, bi, company: role.company || '' })))
    for (let i = 0; i < flat.length; i++) for (let j = i + 1; j < flat.length; j++) {
      const A = flat[i]; const Bb = flat[j]
      if (!A.company || A.company === Bb.company) continue
      const aText = r.roles[A.ri].bullets[A.bi]
      const bText = r.roles[Bb.ri].bullets[Bb.bi]
      const TA = toks(aText); const TB = toks(bText)
      const shared = [...TA].filter((w) => TB.has(w)).length
      const coeff = shared / Math.max(1, Math.min(TA.size, TB.size))
      if (coeff < 0.5) continue
      let out = bText.replace(/^([A-Z][a-z]+)\b/, (v) => SYN[v.toLowerCase()] || v)
      const coShort = Bb.company.split(/[/()]/)[0].trim()
      if (coShort && !out.toLowerCase().includes(coShort.toLowerCase()))
        out = out.replace(/\.?\s*$/, '') + ` at ${coShort}.`
      if (out !== bText) { r.roles[Bb.ri].bullets[Bb.bi] = out
        applied.push('near-copy-differentiate') }
    }
  }
  // 6. Summary: repair check-53 faults (repeat + unbacked acronym)
  // clause-cleanly first; code rebuild only when the writer summary
  // still breaks the rules after that (verify10: a repairable
  // AWS/AI summary was rebuilt away, then the rebuild was discarded
  // downstream and the unrepaired writer text shipped).
  const claimableYears = opts.claimableYears
    ?? computeDomainYears(r.roles || [], []).claimableDomainYears
  // Check-53 backing includes original-bullet evidence (rule above):
  // a true acronym the rewrite dropped from its bullet is kept.
  const summaryCorpus = [...(r.roles || []), ...(r.projects || [])]
    .flatMap((x) => x.bullets || []).join(' ')
    + ' ' + (opts.factBullets || r.originalBullets || []).map((b) =>
      typeof b === 'string' ? b : b?.original || b?.text || '').join(' ')
    + ' ' + (r.roles || []).map((x) => `${x.title || ''} ${x.company || ''}`).join(' ')
  if (r.summary) {
    const rep = repairSummarySentenceRepeat(r.summary)
    if (rep.applied.length) { r.summary = rep.summary; applied.push(...rep.applied) }
    const acr = repairUnbackedSummaryAcronyms(r.summary, summaryCorpus)
    if (acr.changed) { r.summary = acr.summary; applied.push(...acr.applied) }
  }
  const rebuildReason = summaryNeedsRebuild(r.summary, { claimableYears,
    bulletCorpus: summaryCorpus })
  // Lane A repair-weightage: when a writer repair lane is available
  // the caller defers the deterministic summary rebuild — the exact
  // summary fault goes to the writer first with a precise brief, and
  // this rebuild is the fallback only if that repair fails
  // validation / the gate still fails. Default off: no-writer paths
  // keep today's rebuild-first behaviour.
  if (rebuildReason && opts.deferSummaryRebuild) {
    applied.push(`summary-rebuild-deferred-for-repair:${rebuildReason}`)
    r.summaryRebuildReason = rebuildReason
  } else if (rebuildReason) {
    r.summary = buildCodeSummary(r, { claimableYears,
      domainLabel: opts.domainLabel || '',
      originalSummary: opts.originalSummary || r.originalSummary || '',
      factBullets: opts.factBullets || r.originalBullets || null })
    applied.push(`summary-code-rebuild:${rebuildReason}`)
  }
  r.claimableYears = claimableYears
  return { resume: r, applied }
}
