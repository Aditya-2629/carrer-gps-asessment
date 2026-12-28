// Code-side enforcement — 26 Dec 2026 evening (Aditya approved).
// Live GPT-OSS ignored writerRules26Dec prompt rules (gate 0/9):
// prompt rules are necessary, not sufficient. Everything in this
// module is deterministic: the model cannot break it because code
// runs after the writer, before the gate, on every iteration.
// USP intact: skills wall only grows (reverse-wall), suggested
// metrics stay within cap 6/4 (excess reverted, never wall trimmed),
// no one-page cut, no invented labels/facts. Local only.
import { computeDomainYears, dedupeObviousSkillDuplicates } from '../synthesis/writerRules26Dec.js'
import { stripCodedNames } from './checklistAudit.js'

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

const CODED = /\b(?:EDI|ICD|CPT|HCPCS|WCAG|Section|Bootstrap|Python|Java|Node|Angular|React|HIPAA|ISO|SOC|PCI|HL7|FHIR)\s*-?\s*\d+(?:\.\d+)?\b/gi
export function hasMetricNumber(t) {
  // Same coded-name stripping as the gate audit, else density
  // budget overcounts originals (WCAG 2.1, EDI 837 are not metrics).
  const s = stripCodedNames(s69(t)).replace(CODED, ' ')
    .replace(/\b(?:19|20)\d{2}\b/g, ' ')
    .replace(/\b24\/7\b/g, ' ')
  return /\d/.test(s)
}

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
    ? Math.round(originalNumbered / totalBullets * 1000) / 10 : null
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

// Code-built summary: one result lead + code years, employer at most
// once, no keyword dump, no unbacked acronym. Used when the writer
// summary fails lead/years/dump/repeat — model wording not trusted.
export function buildCodeSummary(resume, { claimableYears = null, domainLabel = '' } = {}) {
  const roles = resume.roles || []
  const years = claimableYears ?? computeDomainYears(roles, []).claimableDomainYears
  const title = (resume.headline || roles[0]?.title || 'Professional').split('|')[0].trim()
  const allBullets = roles.flatMap((role, ri) => (role.bullets || []).map((b, bi) => ({ b, ri, bi })))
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
  const segCandidates = allBullets
    .flatMap((x) => x.b.split(/(?<![\dA-Z])[;.](?!\d)/).map((seg) => seg.trim())
      .filter(Boolean).map((seg) => ({ ...x, seg, v: segScore(seg) - (x.ri === 0 && x.bi === 0 ? 0.5 : 0) })))
    .sort((a, b) => b.v - a.v || a.ri - b.ri || a.bi - b.bi)
  const pick = segCandidates[0] || ranked[0]
  let resultClause = ''
  if (pick) {
    const seg = pick.seg || pick.b
    resultClause = seg.replace(/^(?:and|then)\s+/i, '')
    const VERB_PAST = { reduce:'reduced', profile:'profiled', validate:'validated',
      reconcile:'reconciled', track:'tracked', extract:'extracted', analyze:'analyzed',
      own:'owned', clean:'cleaned', build:'built', design:'designed', develop:'developed',
      create:'created', manage:'managed', lead:'led', deliver:'delivered', automate:'automated',
      improve:'improved', maintain:'maintained', support:'supported', write:'wrote', present:'presented', consolidate:'consolidated', examine:'examined', remediate:'remediated', identify:'identified', standardize:'standardized', streamline:'streamlined', coordinate:'coordinated', translate:'translated', investigate:'investigated', prepare:'prepared', gather:'gathered', perform:'performed', implement:'implemented', compare:'compared', review:'reviewed', monitor:'monitored', audit:'audited', test:'tested', deploy:'deployed', migrate:'migrated', optimize:'optimized', configure:'configured', integrate:'integrated', document:'documented', train:'trained', resolve:'resolved', investigate:'investigated' }
    resultClause = resultClause.replace(/\b(profile|validate|reconcile|extract|analyze|analyse|design|present|reduce|track|own|clean|build|develop|create|manage|lead|deliver|automate|improve|maintain|support|write|consolidate|examine|remediate|identify|standardize|streamline|coordinate|translate|investigate|prepare|gather|perform|implement|compare|review|monitor|audit|test|deploy|migrate|optimize|configure|integrate|document|train|resolve)\b/gi,
      (v, _g, offset) => offset < 60 ? (VERB_PAST[v.toLowerCase()] || v) : v)
    resultClause = resultClause.charAt(0).toLowerCase() + resultClause.slice(1)
    if (resultClause.split(/\s+/).length > 16) {
      const cut = resultClause.split(/\s+/).slice(0, 16).join(' ')
      const comma = cut.lastIndexOf(',')
      resultClause = (comma > 40 ? cut.slice(0, comma) : cut).replace(/[,;:]+$/, '')
        .replace(/\s+(?:and|with|for|to|the|a|an)$/i, '')
      if (!/\d/.test(resultClause)) {
        // Trim must never cut the result number itself.
        const words = seg.split(/\s+/)
        const numIdx = words.findIndex((w) => /\d/.test(w))
        if (numIdx >= 0) resultClause = words.slice(0, Math.min(words.length, numIdx + 4)).join(' ')
          .replace(/[,;:]+$/, '')
        resultClause = resultClause.charAt(0).toLowerCase() + resultClause.slice(1)
      }
    }
    // Verb conversion again after trim (trim rebuilds from raw seg).
    resultClause = resultClause.replace(/\b(profile|validate|reconcile|extract|analyze|analyse|design|present|reduce|track|own|clean|build|develop|create|manage|lead|deliver|automate|improve|maintain|support|write|consolidate|examine|remediate|identify|standardize|streamline|coordinate|translate|investigate|prepare|gather|perform|implement|compare|review|monitor|audit|test|deploy|migrate|optimize|configure|integrate|document|train|resolve|log)\b/gi,
      (v, _g, offset) => offset < 60 ? ({ log: 'logged' }[v.toLowerCase()] || VERB_PAST[v.toLowerCase()] || v) : v)
  }
  resultClause = resultClause.replace(/\bper$/, 'per month')
  const bulletCorpus = allBullets.map((x) => x.b).join(' ').toLowerCase()
  const wall = (resume.skillsLines || []).flatMap((l) => l.names || [])
  const provenTools = wall.filter((s) => bulletCorpus.includes(String(s).toLowerCase())).slice(0, 3)
  const domain = domainLabel || (resume.domainKeywords || []).join(' and ')
  const s1 = years >= 1
    ? `${title} with ${years} years of experience${resultClause ? ` who ${resultClause}` : ''}.`
    : `${title}${resultClause ? ` who ${resultClause}` : ' with hands-on project and internship experience'}.`
  const variant = [...`${resume.name || ''}${title}`].reduce((n, ch) => n + ch.charCodeAt(0), 0) % 3
  const toolsText = provenTools.join(', ')
  const s2 = domain && toolsText
    ? [`Background in ${domain}, working with ${toolsText}.`,
       `Work spans ${domain}, with day-to-day delivery in ${toolsText}.`,
       `Domain focus is ${domain}; core tools include ${toolsText}.`][variant]
    : domain ? `Background in ${domain}.`
    : toolsText ? `Core tools include ${toolsText}.` : ''
  const current = roles.find((role) => /present|current/i.test(role.dates || ''))
  const co = current?.company ? current.company.replace(/\s*\([^)]*\)\s*$/, '') : ''
  const s3 = co ? [`Currently working at ${co}.`, `Current role is at ${co}.`,
    `Now based with ${co}.`][variant] : ''
  const parts = [s1, s2, s3].filter(Boolean)
  const wordCount = () => parts.join(' ').split(/\s+/).filter(Boolean).length
  // 40-60 words (unified 27 Dec with live summary critic; was 50-80).
  // broken phrase, no years/result). Pad only with backed content:
  // second result bullet, more proven tools, role scope.
  const overlapCoeff = (a, b) => {
    const toks = (t) => new Set(t.toLowerCase().replace(/[^a-z0-9 ]/g, ' ')
      .split(/\s+/).filter((w) => w.length > 2))
    const A = toks(a); const B = toks(b)
    const shared = [...A].filter((w) => B.has(w)).length
    return shared / Math.max(1, Math.min(A.size, B.size))
  }
  const safePad = (sentence) => parts.every((p) => overlapCoeff(sentence, p) < 0.3)
  if (wordCount() < 40) {
    const second = ranked.find((x) => !(x.ri === pick.ri && x.bi === pick.bi) && score(x) > 0
      && !(x.ri === 0 && x.bi === 0))
    if (second) {
      const seg2 = second.b.split(/(?<![\dA-Z])[;.](?!\d)/).map((x) => x.trim())
        .find((x) => hasMetricNumber(x)) || ''
      const PAD_PAST = { examine:'examined', extract:'extracted', analyze:'analyzed',
        design:'designed', present:'presented', build:'built', log:'logged',
        track:'tracked', own:'owned', reduce:'reduced', consolidate:'consolidated',
        profile:'profiled', validate:'validated', reconcile:'reconciled', compare:'compared', review:'reviewed', monitor:'monitored', audit:'audited', test:'tested', deploy:'deployed', migrate:'migrated', optimize:'optimized', configure:'configured', integrate:'integrated', document:'documented', train:'trained', resolve:'resolved', maintain:'maintained', support:'supported', prepare:'prepared', manage:'managed', lead:'led', create:'created', develop:'developed', improve:'improved', automate:'automated', clean:'cleaned', write:'wrote', deliver:'delivered', coordinate:'coordinated', translate:'translated', standardize:'standardized', streamline:'streamlined', identify:'identified', remediate:'remediated' }
      const seg2Clean = seg2.replace(/^[A-Za-z]{1,3},\s*(?=[a-z]+ing\b)/, '')
        .replace(/\bper$/, 'per month').replace(/\bper\s+month\s+month\b/, 'per month')
      const seg2Fixed = seg2Clean.replace(/^([A-Za-z]+)/, (v) => PAD_PAST[v.toLowerCase()] || v)
        .replace(/\band (provide|support|maintain|prepare|present|compare|review|monitor|track|validate|document|test|resolve)\b/gi,
          (m, v) => `and ${{ provide: 'provided', ...PAD_PAST }[v.toLowerCase()] || v}`)
      const pad = seg2 ? `Also ${seg2Fixed.charAt(0).toLowerCase()}${seg2Fixed.slice(1).replace(/\.$/, '')}.` : ''
      if (pad && safePad(pad)) parts.splice(1, 0, pad)
    }
  }
  if (wordCount() < 50 && provenTools.length) {
    const moreTools = wall.filter((x) => bulletCorpus.includes(String(x).toLowerCase())
      && !provenTools.includes(x)).slice(0, 4)
    const toolPad = moreTools.length
      ? `Day-to-day work uses ${moreTools.join(', ')} with documented definitions and validated outputs for stakeholder reviews.` : ''
    if (toolPad && safePad(toolPad)) parts.splice(parts.length - (s3 ? 1 : 0), 0, toolPad)
  }
  const EXTRA_PADS = [
    'Focus areas include accurate reporting, clear documentation, and measurable improvements that business teams can verify each cycle.',
    'Known for careful validation, clear definitions, and presenting findings in language business stakeholders can act on without extra explanation.',
    'Comfortable owning work end to end, from data checks and analysis through to documented, repeatable reporting for review meetings.',
  ]
  for (const pad of EXTRA_PADS) {
    if (wordCount() >= 40) break
    if (safePad(pad)) parts.splice(parts.length - (s3 ? 1 : 0), 0, pad)
  }
  let summary = parts.join(' ')
  if (summary.split(/\s+/).length > 60) {
    const sentences = summary.split(/(?<=[.!?])\s+/)
    while (sentences.length > 2 && sentences.join(' ').split(/\s+/).length > 60)
      sentences.splice(sentences.length - 2, 1)
    summary = sentences.join(' ')
  }
  return summary
}

export function summaryNeedsRebuild(summary, { claimableYears = null, bulletCorpus = '' } = {}) {
  const s = s69(summary)
  if (!s.trim()) return 'empty'
  const words = s.split(/\s+/).filter(Boolean).length
  const floor = claimableYears !== null && claimableYears < 1 ? 30 : 40 // unified 27 Dec 40-60, fresher floor 30
  if (words < floor) return `too-short-${words}w`
  if (words > 60) return `too-long-${words}w`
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
    const acronyms = [...new Set((s.match(/\b[A-Z][A-Z0-9-]{1,6}\b/g) || [])
      .filter((x) => !['I','MS','BS','BA','MBA','PHD'].includes(x)))]
    const unbacked = acronyms.filter((a) =>
      !new RegExp(`\\b${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?\\b`).test(bulletCorpus))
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
      for (const name of line.names || []) {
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
    return out.replace(/\s+\./g, '.').replace(/\.{2,}/g, '.')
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
  // 6. Summary: code rebuild when writer summary breaks the rules.
  const claimableYears = opts.claimableYears
    ?? computeDomainYears(r.roles || [], []).claimableDomainYears
  const rebuildReason = summaryNeedsRebuild(r.summary, { claimableYears,
    bulletCorpus: [...(r.roles || []), ...(r.projects || [])]
      .flatMap((x) => x.bullets || []).join(' ') })
  if (rebuildReason) {
    r.summary = buildCodeSummary(r, { claimableYears, domainLabel: opts.domainLabel || '' })
    applied.push(`summary-code-rebuild:${rebuildReason}`)
  }
  r.claimableYears = claimableYears
  return { resume: r, applied }
}
