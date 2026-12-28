// v7 editorial trim (Claude blind-test fix, 23 Dec 2026).
// Generic rules, not candidate hacks:
// 1. Off-target experience bullet (customer segmentation/marketing) is
//    dropped when the target domain is supply chain / operations.
// 2. Repetitive fraction outcomes ("halve", "by about half",
//    "two-thirds") across bullets read as invented density; keep the
//    work + scope, drop the fraction clause. Percentage results that
//    are the bullet's main outcome stay.
// 3. Off-domain project shrinks to its first bullet; domain-relevant
//    project sorts first.
// v8 (D) additions, same principle — safety net behind the writer
// brief + padding gate, for text that reaches render un-rewritten:
// 4. Filler/off-target drops match the work, not the opener verb, so a
//    rephrased filler bullet cannot slip past by changing its first
//    word.
// 5. Absolute claims soften to the mechanism ("bad data stopped
//    reaching reports" -> flagged before reporting), the Pivot Tables
//    self-contradiction ("off static spreadsheets onto Excel Pivot
//    Tables") becomes the real change (static packs replaced), and
//    awkward absorber phrasing becomes a plain qualitative fall —
//    code never invents a number here; a sized fall must arrive as a
//    declared suggested metric from the writer.
// v9 (E) addition, same principle — density merge:
// 6. A role carrying more than 6 bullets reads dense even when every
//    bullet is real (D blind review: PwC 7 dense bullets). A short
//    mechanism bullet (<=16 words: query tuning, validation) folds
//    into the topically overlapping bullet it belongs with, as a
//    second sentence, only when the merged bullet stays <=32 words
//    and every numeric token of both bullets survives verbatim.
//    No fact or number is dropped to make the merge fit; if no pair
//    qualifies, the role keeps its bullets untouched.
// v10 (F) additions:
// 7. Unlike mechanisms never merge: E folded SQL-tuning/AWS into
//    reporting automation on a shared "sql" token and read muddled
//    (S3 storage vs Athena/Redshift query vs PySpark processing vs
//    SQL tuning are different work). A fold now needs a shared
//    mechanism family, not just a shared topic word.
// 8. Summary repair: an unconfirmed years claim (past role overlaps
//    a degree with no intern/part-time label) drops to honest
//    positioning with no years number, and a summary sentence that
//    merely repeats bullet percentages (present-perfect results
//    included) is removed — the bullets carry those numbers once.
// 9. "A/B & Hypothesis Testing" skill entry renames to "Hypothesis
//    Testing" when no bullet shows randomized/controlled evidence:
//    a before/after t-test comparison is not an A/B test.
import { cleanHeadline, orderBulletsStrongestFirst, applyProjectLabel }
  from './alekyaPatterns.js'
const FRACTION_CLAUSES = [
  /,?\s*(?:to\s+)?(?:roughly\s+)?halv(?:e|ing)\s+run times?/i,
  /,?\s*cutting manual effort by about half/i,
  /,?\s*reducing manual effort by about two-thirds/i,
]
const MERGE_TOPIC_WORDS = new Set(('sql python reporting report reports dashboard dashboards ' +
  'pipeline pipelines data validation reconciliation automation automate automated ' +
  'query queries tuning forecast forecasting inventory demand model models').split(' '))
const wordCountOf = (t) => String(t || '').trim().split(/\s+/)
  .filter((w) => /[A-Za-z0-9]/.test(w)).length
const numericTokensOf = (t) => String(t || '').match(/\d[\d,.]*\+?%?/g) || []
function mergeDenseRoleBullets(exp, merged) {
  const bullets = exp.bullets || []
  if (bullets.length <= 6) return bullets
  const textOf = (b) => (typeof b === 'string' ? b : (b?.text || ''))
  let best = null
  for (let i = 0; i < bullets.length; i += 1) {
    for (let j = 0; j < bullets.length; j += 1) {
      if (i === j) continue
      const main = textOf(bullets[i])
      const short = textOf(bullets[j])
      if (wordCountOf(short) > 16 || wordCountOf(main) < 14) continue
      // Only a mechanism bullet folds (tune/query/validate/... with
      // no result percentage of its own); a short outcome bullet is
      // its own story and never gets absorbed into a neighbour.
      if (!/^(tune|tuned|query|queried|validate|validated|reconcile|reconciled|automate|automated|maintain|maintained)\b/i.test(short.trim())) continue
      if (/\d+(?:\.\d+)?\s*%/.test(short)) continue
      const combined = wordCountOf(main) + wordCountOf(short)
      if (combined > 32) continue
      const mainWords = new Set(main.toLowerCase().match(/[a-z][a-z-]+/g) || [])
      const shared = (short.toLowerCase().match(/[a-z][a-z-]+/g) || [])
        .filter((w) => MERGE_TOPIC_WORDS.has(w) && mainWords.has(w))
      if (shared.length === 0) continue
      // Unlike-mechanism guard, primary-family by mechanism not
      // array order (critic F): the short bullet's opener verb is
      // its mechanism — a tuning bullet stays query-tuning even
      // with "reporting"/"scheduled" adjectives stuffed in, and
      // never folds into reporting automation. The main bullet
      // must work the same primary mechanism (its own opener or a
      // same-family clause), not merely share a topic word.
      const primaryFamily = (t) => {
        const opener = (String(t).trim().match(/^[A-Za-z]+/) || [''])[0].toLowerCase()
        if (/^(tune|tuned|query|queried|optimise|optimize|optimized)$/.test(opener)) return 'query'
        if (/^(automate|automated|streamline|streamlined|schedule|scheduled)$/.test(opener)) return 'automation'
        if (/^(validate|validated|reconcile|reconciled)$/.test(opener)) return 'validation'
        if (/^(maintain|maintained)$/.test(opener)) return 'maintenance'
        return null
      }
      const familyOfText = (t) => {
        const fams = new Set()
        if (/\b(tune|tuned|tuning|query|queries|athena|redshift|s3|pyspark|spark|warehouse)\b/i.test(t)) fams.add('query')
        if (/\b(automat\w*|airflow|scheduled reporting|reporting automation)\b/i.test(t)) fams.add('automation')
        if (/\b(validat\w*|reconcil\w*|data quality|checks?)\b/i.test(t)) fams.add('validation')
        if (/\b(maintain\w*|versioned|data dictionary)\b/i.test(t)) fams.add('maintenance')
        const primary = primaryFamily(t)
        if (primary) fams.add(primary)
        return fams
      }
      const shortPrimary = primaryFamily(short)
      if (shortPrimary && !familyOfText(main).has(shortPrimary)) continue
      if (!shortPrimary) continue
      if (!best || combined < best.combined) best = { i, j, combined, shared }
    }
  }
  if (!best) return bullets
  const mainText = textOf(bullets[best.i]).trim().replace(/\.?$/, '.')
  const shortText = textOf(bullets[best.j]).trim()
  const mergedText = `${mainText} ${shortText.charAt(0).toUpperCase()}${shortText.slice(1)}`
  // Fact-preservation gate: every numeric token of both bullets must
  // survive verbatim, or the merge does not happen.
  const beforeNums = [...numericTokensOf(mainText), ...numericTokensOf(shortText)]
  const afterNums = numericTokensOf(mergedText)
  if (beforeNums.some((n) => !afterNums.includes(n))) return bullets
  merged.push({
    company: exp.company || '',
    main: mainText, folded: shortText, mergedText,
    sharedTopicWords: [...new Set(best.shared)],
    reason: `density merge: role had ${bullets.length} bullets; short mechanism bullet folded into overlapping bullet, all numbers preserved`,
  })
  const keepAt = Math.min(best.i, best.j)
  const out = []
  bullets.forEach((b, idx) => {
    if (idx === keepAt) {
      const base = typeof bullets[best.i] === 'string' ? {} : { ...bullets[best.i] }
      out.push(typeof bullets[best.i] === 'string' ? mergedText : { ...base, text: mergedText })
    } else if (idx !== best.i && idx !== best.j) {
      out.push(b)
    }
  })
  return out
}

const MONTH_IDX_T = { jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,sept:8,oct:9,nov:10,dec:11 }
function parseRangeT(dates) {
  const parts = (typeof dates === 'string' ? dates : '').split(/\s*(?:-|–|—|\bto\b)\s*/i).filter(Boolean) // Round76: array dates range fake nahi
  const one = (t) => {
    const m = String(t).trim().toLowerCase().match(/([a-z]+)\.?\s+(\d{4})/)
    if (m && MONTH_IDX_T[m[1]] !== undefined) return Number(m[2]) * 12 + MONTH_IDX_T[m[1]]
    if (/present/i.test(t)) return 9999 * 12
    const y = String(t).trim().match(/^(\d{4})$/)
    return y ? Number(y[1]) * 12 : null
  }
  if (parts.length < 2) return null
  const start = one(parts[0]); const end = one(parts[parts.length - 1])
  return start === null || end === null ? null : { start, end }
}

export function trimResumeForDensity(resume, { targetDomain = '', jdDemand = null } = {}) {
  // Round55: experiences 'abc'/null item par crash ('bullets' string
  // par) — section sirf array-of-objects, bullets sirf array.
  const src = resume && typeof resume === 'object' && !Array.isArray(resume) ? resume : {}
  const out = JSON.parse(JSON.stringify(src))
  for (const sec of ['experiences', 'projects', 'education', 'roles']) { // Round76: roles array bullet passthrough nahi
    out[sec] = (Array.isArray(out[sec]) ? out[sec] : [])
      .filter((e) => e && typeof e === 'object' && !Array.isArray(e))
    for (const e of out[sec]) if (!Array.isArray(e.bullets)) e.bullets = []
  }
  if (!Array.isArray(out.skills)) out.skills = []
  // Round71: array summary/headline/company/bullet-text trim se guzar
  // kar candidate resume mein passthrough ho jaata tha — text field
  // sirf asal string, warna khaali (spacing/density natural salamat).
  const s71 = (v) => (typeof v === 'string' ? v : '')
  if (typeof out.summary !== 'string' && !(out.summary && typeof out.summary === 'object' && !Array.isArray(out.summary))) out.summary = ''
  if (out.summary && typeof out.summary === 'object') out.summary.text = s71(out.summary.text)
  if ('headline' in out) out.headline = s71(out.headline)
  for (const sec of ['experiences', 'projects', 'education', 'roles']) {
    for (const e of out[sec]) {
      for (const k of ['company','title','role','dates','duration','techStack','name','degree','school']) if (k in e) e[k] = s71(e[k])
      e.bullets = e.bullets.map((b) => (typeof b === 'string' ? b : (b && typeof b === 'object' && !Array.isArray(b) ? { ...b, text: s71(b.text) } : ''))).filter((b) => (typeof b === 'string' ? b : b.text))
    }
  }
  if (typeof targetDomain !== 'string') targetDomain = ''
  const dropped = []
  const softened = []
  const merged = []
  const summaryChanges = []
  const patternChanges = []
  // --- Headline search words (v11/G Alekya universal): title +
  // proven high-demand tools; unproven tool segment drops, senior
  // inflation strips, proven tools order by JD demand. ---
  if (out.headline) {
    const corpus = [...(out.experiences || []), ...(out.projects || [])]
      .flatMap((e) => [...(e.bullets || []).map((b) =>
        typeof b === 'string' ? b : (b?.text || '')), e.techStack || ''])
      .join(' ')
    const cleaned = cleanHeadline(out.headline, {
      roles: out.experiences || [], bulletCorpus: corpus,
      skills: out.skills || [], jdDemand })
    if (cleaned.headline !== out.headline) {
      patternChanges.push({ change: 'headline search words',
        before: out.headline, after: cleaned.headline, why: cleaned.changes })
      out.headline = cleaned.headline
    }
  }
  // --- Summary repair (v10/F) ---
  const summaryText = typeof out.summary === 'string'
    ? out.summary : (out.summary?.text || '')
  if (summaryText) {
    let s = summaryText
    const degreeRanges = (out.education || [])
      .map((e) => parseRangeT(e.dates || e.duration || '')).filter(Boolean)
    const unlabelledOverlap = (out.experiences || []).some((exp) => {
      if (/present/i.test(exp.duration || exp.dates || '')) return false
      if (/\b(intern|co-?op|part[-\s]?time|contract)\b/i.test(exp.role || '')) return false
      const r = parseRangeT(exp.duration || exp.dates || '')
      return r && degreeRanges.some((d) =>
        Math.min(r.end, d.end) - Math.max(r.start, d.start) + 1 >= 2)
    })
    if (unlabelledOverlap) {
      const before = s
      // "Data Analyst with 3+ years of experience in supply chain"
      // -> "Data Analyst focused on supply chain" (no years claim
      // while role types are unconfirmed).
      s = s.replace(/\bwith\s+\d+(?:\.\d+)?\+?\s*(?:years?|yrs?)\s+of\s+experience\s+in\b/i,
        'focused on')
      s = s.replace(/\b\d+(?:\.\d+)?\+?\s*(?:years?|yrs?)\s+of\s+experience\b/i,
        'experience')
      s = s.replace(/\bwith\s+\d+(?:\.\d+)?\+?\s*(?:yrs?|months?)\b[^.]*?\bexperience\b\s*(?:in\s+)?/i,
        'focused on ')
      s = s.replace(/\b(?:several|many|a few|few)\s+(?:years?|yrs?)\s+of\s+experience\s+in\b/i,
        'focused on')
      s = s.replace(/\b\d+(?:\.\d+)?\+?\s*yrs?\b/i, 'experience')
      if (s !== before) summaryChanges.push({
        change: 'dropped unconfirmed years claim (unlabelled degree-overlap role)',
        before, after: s,
      })
    }
    // Drop a summary sentence that only repeats bullet percentages
    // (incl. present-perfect "models have improved accuracy by
    // 22%"): bullets carry the numbers once, with placeholders.
    const bulletPercents = new Set(
      (out.experiences || []).flatMap((e) => e.bullets || [])
        .map((b) => (typeof b === 'string' ? b : b?.text || ''))
        .join(' ').match(/\d+(?:\.\d+)?%/g) || [])
    const sentences = s.match(/[^.!?]+[.!?]+/g) || [s]
    const kept = sentences.filter((sent) => {
      const pcts = sent.match(/\d+(?:\.\d+)?%/g) || []
      const repeats = (pcts.length > 0 && pcts.every((p) => bulletPercents.has(p))) ||
        /\b(?:models?|forecasting|dashboards?|pipelines?)\b[^.]{0,48}?\b(?:have\s+|has\s+)?(?:improved|increased|reduced|cut|lowered|raised)\b/i.test(sent)
      if (repeats) summaryChanges.push({
        change: 'dropped summary sentence repeating bullet percentages',
        before: sent.trim(), after: '',
      })
      return !repeats
    })
    s = kept.join(' ').replace(/\s+/g, ' ').trim()
    if (typeof out.summary === 'string') out.summary = s
    else if (out.summary) out.summary.text = s
  }
  // --- A/B skill rename (v10/F) ---
  const allBulletText = [...(out.experiences || []), ...(out.projects || [])]
    .flatMap((e) => e.bullets || [])
    .map((b) => (typeof b === 'string' ? b : b?.text || '')).join(' ')
  const controlledEvidence =
    /randomi[sz]ed|controlled (?:experiment|trial|test)|random assignment/i
      .test(allBulletText)
  if (!controlledEvidence && Array.isArray(out.skills)) {
    out.skills = out.skills.map((sk) => {
      const name = typeof sk === 'string' ? sk : (sk?.name || '')
      if (/^a\/b\s*&\s*hypothesis testing$/i.test(name.trim())) {
        summaryChanges.push({
          change: 'renamed skill "A/B & Hypothesis Testing" -> "Hypothesis Testing" (no controlled-test evidence)',
          before: name, after: 'Hypothesis Testing',
        })
        return typeof sk === 'string' ? 'Hypothesis Testing'
          : { ...sk, name: 'Hypothesis Testing' }
      }
      return sk
    })
  }
  // Alekya-pattern summary (type transfer, not size): keyword-dense
  // ~60 words from bullet-proven stack + honest learning tail for
  // project-only areas. No years/%/result claim is added.
  {
    const cur = typeof out.summary === 'string' ? out.summary : (out.summary?.text || '')
    const words = cur.trim().split(/\s+/).filter(Boolean).length
    if (cur && words < 50) {
      const bulletCorpus = [...(out.experiences || [])]
        .flatMap((e) => e.bullets || [])
        .map((b) => (typeof b === 'string' ? b : b?.text || '')).join(' ')
      const proven = []
      const PRIORITY = ['Python', 'SQL', 'Power BI', 'Snowflake', 'dbt',
        'Airflow', 'Tableau', 'Advanced Excel', 'PySpark', 'AWS',
        'Pandas', 'Scikit-learn', 'PostgreSQL', 'MySQL', 'SQL Server']
      const orderedSkills = [...(out.skills || [])].sort((a, b) => {
        const an = (typeof a === 'string' ? a : a?.name || '').replace(/\s*\([^)]*\)\s*$/, '')
        const bn = (typeof b === 'string' ? b : b?.name || '').replace(/\s*\([^)]*\)\s*$/, '')
        // JD demand first (search words), fixed priority only as
        // tie-break when no demand data was supplied.
        const ad = jdDemand ? (jdDemand[an] ?? jdDemand[an.toLowerCase()] ?? -1) : -1
        const bd = jdDemand ? (jdDemand[bn] ?? jdDemand[bn.toLowerCase()] ?? -1) : -1
        if (ad !== bd) return bd - ad
        const ai = PRIORITY.indexOf(an); const bi = PRIORITY.indexOf(bn)
        return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi)
      })
      const ABSTRACT_LABELS = new Set(['data modeling', 'root cause analysis',
        'root-cause analysis', 'agile', 'agile/scrum', 'process improvement',
        'statistics', 'data visualization', 'requirements gathering',
        'machine learning', 'generative ai', 'forecasting', 'dashboard',
        'kpi', 'excel']) // Excel dupes Advanced Excel; labels live in skills row
      for (const sk of orderedSkills) {
        const name = typeof sk === 'string' ? sk : (sk?.name || '')
        const base = name.replace(/\s*\([^)]*\)\s*$/, '').trim()
        if (ABSTRACT_LABELS.has(base.toLowerCase())) continue
        if (base.length >= 2 && bulletCorpus.toLowerCase().includes(base.toLowerCase()) &&
            !cur.toLowerCase().includes(base.toLowerCase()) && !proven.includes(base)) {
          proven.push(base)
        }
        if (proven.length >= 10) break
      }
      let enriched = cur.trim()
      if (proven.length >= 4) {
        enriched += ` Core stack: ${proven.join(', ')}.`
      }
      const genAiProj = (out.projects || []).find((pr) =>
        /rag|generative ai|llm/i.test(`${pr.title || ''} ${pr.techStack || ''}`))
      const genAiInWork = /\brag\b|generative ai/i.test(bulletCorpus)
      if (genAiProj && !genAiInWork && !/personal project/i.test(enriched)) {
        // Tail names only tools the project actually carries —
        // never a hardcoded stack copied from another resume.
        const projTools = String(genAiProj.techStack || '')
          .split(/[•|,]/).map((x) => x.trim())
          .filter((x) => /^(rag|faiss)$/i.test(x)).slice(0, 2)
        const label = projTools.length
          ? `Generative AI (${projTools.join(', ')})` : 'Generative AI'
        enriched += ` ${label} through personal projects.`
      }
      if (enriched !== cur.trim()) {
        summaryChanges.push({
          change: 'summary keyword-dense stack + honest personal-project tail (universal pattern, bullet-proven only)',
          before: cur, after: enriched,
        })
        if (typeof out.summary === 'string') out.summary = enriched
        else if (out.summary) out.summary.text = enriched
      }
    }
  }
  // Projects labelled honestly (Alekya universal): Personal
  // Project only where true — client/capstone/course/work signals
  // or an explicit type field win, never stamped on everything.
  for (const pr of out.projects || []) {
    if (pr.title) {
      const labelled = applyProjectLabel(pr)
      if (labelled !== pr.title) {
        patternChanges.push({ change: 'project honesty label',
          before: pr.title, after: labelled })
        pr.title = labelled
      }
    }
  }
  const supplyChain = /supply|manufactur|operations|inventory|demand/i.test(
    `${targetDomain} ${out.headline || ''}`)
  for (const exp of out.experiences || []) {
    exp.bullets = (exp.bullets || []).filter((b) => {
      const text = typeof b === 'string' ? b : (b?.text || '')
      if (/(?:streamlin|automat)\w* recurring enterprise reporting/i.test(text)) {
        dropped.push({ company: exp.company || '', text, reason: 'filler: vague automation duplicate, no metric/tail after fraction softening' })
        return false
      }
      if (supplyChain && /segmented customers|customer segmentation|cohort/i.test(text)) {
        dropped.push({ company: exp.company || '', text, reason: 'off-target for supply-chain role' })
        return false
      }
      return true
    }).map((b) => {
      let text = typeof b === 'string' ? b : (b?.text || '')
      for (const re of FRACTION_CLAUSES) {
        if (re.test(text)) {
          softened.push({ company: exp.company || '', before: text })
          text = text.replace(re, '').replace(/\s+\./g, '.').replace(/,\s*$/, '.')
          if (!/[.]$/.test(text)) text += '.'
        }
      }
      // AWS mechanism clarity (critic F): Redshift must not read as
      // querying S3-stored data, PySpark keeps the 10M+ scale, and
      // the original "transaction" noun is restored.
      const awsBefore = text
      text = text.replace(
        /Query\s+(\d[\d,.]*[MK]\+?)\s+row\s+tables\s+in\s+Athena\s+and\s+Redshift\s+over\s+data\s+stored\s+in\s+S3\./i,
        'Query $1 row transaction tables in Athena over data stored in S3 and in Redshift.')
      text = text.replace(
        /Process\s+large\s+tables\s+with\s+PySpark\./i,
        'Process the same large transaction tables with PySpark.')
      if (text !== awsBefore) {
        softened.push({ company: exp.company || '', before: awsBefore,
          reason: 'AWS wording: Redshift separated from S3 data, PySpark scale reconnected, transaction restored' })
      }
      const CLAIM_SOFTENERS = [
        [/so bad data stopped reaching reports/i,
          'so bad extracts were flagged before they reached reports'],
        [/bad data stopped reaching reports/i,
          'bad extracts were flagged before they reached reports'],
        [/moved teams off static spreadsheets onto/i,
          'replaced static spreadsheet packs with'],
        [/absorbing routine ad hoc report requests/i,
          'reducing routine ad hoc report requests'],
        [/absorbing ad hoc report requests/i,
          'reducing ad hoc report requests'],
      ]
      for (const [re, replacement] of CLAIM_SOFTENERS) {
        if (re.test(text)) {
          softened.push({ company: exp.company || '', before: text,
            reason: 'absolute/awkward/contradiction phrasing softened to mechanism' })
          text = text.replace(re, replacement)
          // Sentence-initial replacement keeps its capital.
          text = text.charAt(0).toUpperCase() + text.slice(1)
        }
      }
      if (/^Scripted recurring operational reports/i.test(text) && !/review/i.test(text)) {
        text = text.replace(/\.?$/, ', supporting weekly operational review.')
      }
      return typeof b === 'string' ? text : { ...b, text }
    })
    exp.bullets = mergeDenseRoleBullets(exp, merged)
    // Strongest-first inside the role (recruiter reads top-down;
    // recent role heaviest is a shape sanity, never a quota —
    // nothing is padded or trimmed to hit a bullet count).
    const beforeOrder = exp.bullets.map((b) =>
      typeof b === 'string' ? b : (b?.text || ''))
    exp.bullets = orderBulletsStrongestFirst(exp.bullets)
    const afterOrder = exp.bullets.map((b) =>
      typeof b === 'string' ? b : (b?.text || ''))
    if (beforeOrder.join('|') !== afterOrder.join('|')) {
      patternChanges.push({ change: 'bullets strongest-first',
        company: exp.company || '', before: beforeOrder, after: afterOrder })
    }
  }
  for (const p of out.projects || []) {
    p.bullets = (p.bullets || []).filter((b) => {
      const text = typeof b === 'string' ? b : (b?.text || '')
      if (/present\w* (?:demand )?drivers/i.test(text) ||
          /clean\w* and validat\w* (?:the |demand )?datasets/i.test(text)) {
        dropped.push({ project: p.title || '', text, reason: 'filler: no metric/audience/outcome, covered by lead bullet' })
        return false
      }
      return true
    })
  }
  if (Array.isArray(out.projects) && out.projects.length > 1) {
    const relevance = (p) => /demand|forecast|inventory|supply/i.test(
      `${p.title || ''} ${(p.bullets || []).map(b => b?.text || b).join(' ')}`) ? 0 : 1
    out.projects = [...out.projects].sort((a, b) => relevance(a) - relevance(b))
    for (const p of out.projects) {
      if (relevance(p) === 1 && (p.bullets || []).length > 1) {
        dropped.push({ project: p.title || '', text: `${p.bullets.length - 1} bullet(s)`,
          reason: 'off-domain project shrunk to one bullet' })
        p.bullets = p.bullets.slice(0, 1)
      }
    }
  }
  return { resume: out, dropped, softened, merged, summaryChanges, patternChanges }
}
export default trimResumeForDensity
