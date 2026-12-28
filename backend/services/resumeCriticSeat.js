// Critic seat (Aditya idea, 23 Dec 2026 IST): after the resume is complete,
// a small critic catches the exact place where the problem
// is, fixes it, critic again — until clean or max two rounds.
// Live, this will be one small API call (GPT-OSS via OpenRouter,
// on the final resume text); right now Muse stand-in = deterministic
// critic, same contract: exact line quote + fixed line.
// Fixes only grammar/tense/repetition/summary/headline/bolding.
// USP guard: a fix that drops keyword/coverage is REJECTED.
//
// THE GAP ADITYA CAUGHT (23 Dec 2026): the first critic was only a
// known-class checklist — it caught only faults already in the list.
// There was no fresh recruiter-eye read, so
// Claude, reading without a checklist, easily broke it
// (summary claim, older role bigger, bold only tools). Now the critic
// runs in TWO passes, in one call:
//  PASS 1 recruiter-eye fresh-read: read the whole resume without a checklist
//   like a recruiter — six-second scan (headline,
//   current role, did an achievement show), match every summary claim
//   against the bullets, is an older role bigger than the current one, does bold
//   show accomplishment or only tools. Whatever snags is the finding.
//  PASS 2 checklist: grammar/tense/repetition/headline/bolding.
// A candidate-fact finding (no result at all in the current role)
// is not fixable — it goes to prep-verify, no number is invented,
// and the loop does not spin trying to clean it.
//
// FIVE RECRUITER PANEL (Aditya design, 23 Dec 2026): every seat
// one experienced recruiter, specialized in one section. The goal is NOT to reject the resume
// — it is to make the response-driven resume fit to forward,
// with the USP guard (a fix that drops keyword/coverage is rejected, skills never cut).
//  Seat 1: six-second scan + headline + summary claim-vs-proof
//  Seat 2: bullets achievement/metric/tense/repetition
//  Seat 3: skills wall + ATS keyword coverage (response gate)
//  Seat 4: timeline/truth/red-flag (candidate facts separate)
//  Seat 5: layout/bolding/readability/links/sections
// In the product NOT five separate API calls — one call, five lenses,
// JSON output by seats. Five calls = five times the cost
// (estimate); in one call the lens prompt is just longer.
import { polishResume, safeFixSummaryClaims, fixSummaryGrammar } from './resumeClaudePolish.js'
import { cleanStripGarble } from '../utils/stripGarble.js'

// Round56: array/true bullet text String() se asal bullet fake, section
// string/null item par critic crash — sirf asal string/object chale.
const txt = (b) => (typeof b === 'string' ? b : (typeof b?.text === 'string' ? b.text : ''))
const plain = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
const rows = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object' && !Array.isArray(x)) : [])
const str = (v) => (typeof v === 'string' ? v : '')
const shape = (resumeIn) => {
  const r = plain(resumeIn)
  const sec = (v) => rows(v).map((e) => ({ ...e, bullets: Array.isArray(e.bullets) ? e.bullets : [] }))
  return { ...r, headline: str(r.headline), summary: str(r.summary),
    experiences: sec(r.experiences), projects: sec(r.projects),
    education: rows(r.education),
    skills: Array.isArray(r.skills) ? r.skills : [] }
}
const isCurrent = (exp) => /present|current/i.test(`${exp?.dates || exp?.duration || ''}`)

export const CRITIC_MAX_ROUNDS = 2
// Estimate only (label): one round ~1,500 input + ~300 output tokens
// (final resume text + small instruction). Actual cost will be counted in the live test
// from OpenRouter actuals, not from a guess.
export const CRITIC_COST_ESTIMATE = {
  label: 'estimate', inputTokensPerRound: 1900, outputTokensPerRound: 500, callsPerRound: 1, lenses: 5,
  maxRounds: CRITIC_MAX_ROUNDS,
  note: 'this is an estimate; actual cost will be counted on the live API call',
}

// Only JSON will go to the critic (Aditya, 23 Dec 2026): headline,
// summary, every role's bullets with role+dates, projects.
// Do NOT send skills wall / education / contact — tokens will be saved,
// and the critic does not need them either.
export function buildCriticPayload(resumeIn, { boldSpans = [] } = {}) {
  const resume = plain(resumeIn)
  const spans = Array.isArray(boldSpans) ? boldSpans.filter((x) => typeof x === 'string') : []
  return {
    ...(spans.length ? { boldSpans: spans } : {}),
    headline: str(resume.headline),
    summary: str(resume.summary),
    roles: rows(resume.experiences).map((exp) => ({
      role: str(exp.role), company: str(exp.company),
      dates: str(exp.dates) || str(exp.duration),
      bullets: (Array.isArray(exp.bullets) ? exp.bullets : []).map(txt),
    })),
    projects: rows(resume.projects).map((proj) => ({
      title: str(proj.title),
      bullets: (Array.isArray(proj.bullets) ? proj.bullets : []).map(txt),
    })),
  }
}

export function buildCriticPrompt(resume, { boldSpans = [] } = {}) {
  return [
    'You are a panel of five experienced recruiters in ONE call.',
    'Your goal is not to reject: make this response-driven resume',
    'forwardable, without dropping keywords/coverage (USP guard).',
    'Input is JSON with headline,',
    'summary, roles (role, company, dates, bullets), projects, and',
    'boldSpans when present. Work in TWO passes, in this order.',
    'SEAT 1 six-second/headline/summary-claims, SEAT 2 bullets',
    'achievement/metric/tense/repetition, SEAT 3 skills wall + ATS',
    'keyword coverage (response gate, never cut claimed skills),',
    'SEAT 4 timeline/truth/red-flags (candidate facts separate,',
    'never invent, no intern labels), SEAT 5 layout/bolding/',
    'readability/links/sections. Each seat: verdict forward,',
    'forward-with-questions, or not-yet, and why.',
    'PASS 1 — recruiter-eye fresh read, NO checklist: read the whole',
    'resume as a recruiter seeing it first time. Six-second scan:',
    'headline, current role, and is an achievement visible at once?',
    'Match every summary claim against the bullets (a tool claimed',
    'in the summary with no bullet proof is a finding, badge-only',
    'tools stay in skills/certifications). Is an older role bigger',
    'than the current/most-recent role? Does bold show an',
    'accomplishment/result, or only tool names? Whatever stops the',
    'fresh read is a finding, even if no checklist rule names it.',
    'PASS 2 — checklist: grammar, verb tense (infinitive chains stay',
    'base form: "to extract, clean, and prepare"; parallel verbs in',
    'a past role stay past: "Reviewed ... and resolved"; use role',
    'dates for current vs past), repetition across roles, summary',
    'joining two separate metrics into one achievement, self-labels',
    'like "mid-level", headline tools with no bullet proof,',
    '"proven track record" on fewer than two supporting bullets,',
    'vague "with experience" with no concrete domain focus (never',
    'invent years), scattered bolding of generic phrases.',
    'A finding that is a candidate fact (current role has no result',
    'or scale) is fixable:false, route:"prep-verify" — never invent',
    'a number, outcome, timeline label or years to fix it.',
    'Never suggest removing keywords, skills, metrics or bullets',
    'for length; never suggest one page or intern/part-time labels.',
    'Output JSON only, one object, five seats, exact line + fix:',
    '{"seats":[{"seat":1,"verdict":"forward|forward-with-questions|not-yet",',
    '"why":"short reason","findings":[{"type":"recruiter-eye|grammar|tense|repetition|summary|headline|bolding|bullet-balance|ats|timeline|layout",',
    '"quote":"exact line","fixed":"fixed line","why":"short reason","fixable":true}]}]}.',
    '', JSON.stringify(buildCriticPayload(resume, { boldSpans })),
  ].join('\n')
}

const PAST_TO_BASE = { prepared:'prepare', analyzed:'analyze', resolved:'resolve',
  extracted:'extract', reconciled:'reconcile', validated:'validate',
  transformed:'transform', developed:'develop', built:'build', created:'create',
  documented:'document', reviewed:'review', gathered:'gather', translated:'translate', cleaned:'clean', checked:'check', maintained:'maintain', followed:'follow', employed:'employ', performed:'perform', refined:'refine', improved:'improve' }
const BASE_TO_PAST = Object.fromEntries(
  Object.entries(PAST_TO_BASE).map(([p, b]) => [b, p]))


const EYE_TOOLS = ['Snowflake','BigQuery','Airflow','dbt','Spark','PySpark','Looker','Tableau','Power BI','Python','SQL','AWS','Azure','Docker','Kubernetes','React','Node.js','Java','Spring','TypeScript','MongoDB','PostgreSQL','Excel','DAX','SAS','R']
const ACHIEVEMENT_RE = /\d+(?:\.\d+)?\s*%|\$\d|\d[\d,.]*\+?\s+(?:users|members|claims|records|rows|reports|dashboards|hours|teams|clients|employees|pages|queries|SKUs|KPIs)\b/i

// PASS 1 stand-in: recruiter-eye fresh read. Not checklist names;
// whatever snags at first sight.
export function recruiterEyeRead(resumeIn, { boldSpans: boldIn = [] } = {}) {
  const resume = shape(resumeIn)
  const boldSpans = Array.isArray(boldIn) ? boldIn.filter((x) => typeof x === 'string') : []
  const findings = []
  const exps = resume.experiences || []
  const recent = exps.find(isCurrent) || exps[0]
  const bulletTexts = exps.flatMap((e) => (e.bullets || []).map(txt))
  const projectTexts = (resume.projects || []).flatMap((pr) => (pr.bullets || []).map(txt))
  const proofLow = [...bulletTexts, ...projectTexts].join(' ').toLowerCase()
  // Six-second scan: headline + current role + achievement.
  if (!resume.headline) {
    findings.push({ type: 'recruiter-eye', key: 'six-second-headline',
      quote: resume.summary || '(no headline)', fixed: resume.summary || '',
      why: 'six-second scan: no headline at all, the recruiter does not see role/tool at a glance',
      fixable: false, route: 'prep-verify' })
  }
  if (recent) {
    const recentText = (recent.bullets || []).map(txt).join(' ')
    if (!ACHIEVEMENT_RE.test(recentText)) {
      findings.push({ type: 'recruiter-eye', key: 'current-achievement',
        quote: txt((recent.bullets || [])[0]) || str(recent.company) || str(recent.role) || '(current role)',
        fixed: txt((recent.bullets || [])[0]) || '',
        why: `six-second scan: in the current role (${str(recent.company) || str(recent.role) || 'current role'}) duty shows, not achievement/result — this is a candidate fact, will not be invented`,
        fixable: false, route: 'prep-verify' })
    }
    // Is an older role bigger than the current one?
    const recentCount = (recent.bullets || []).length
    for (const exp of exps) {
      if (exp === recent) continue
      const count = (exp.bullets || []).length
      if (count > recentCount) {
        findings.push({ type: 'bullet-balance', key: 'bullet-balance',
          quote: `${exp.company || exp.role} (${exp.dates || exp.duration || ''}): ${count} bullets`,
          fixed: `${exp.company || exp.role}: ${Math.max(4, recentCount - 1)} bullets`,
          why: `fresh read: older role (${exp.company || exp.role}, ${count} bullets) looks bigger than the current one (${recent.company || recent.role}, ${recentCount} bullets)`,
          fixable: true })
      }
    }
  }
  // Match every summary claim against the bullets.
  const summary = resume.summary || ''
  const unsupported = EYE_TOOLS.filter((tool) => {
    const re = new RegExp(`(?<![A-Za-z])${tool.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`, 'i')
    return re.test(summary) && !re.test(proofLow)
  })
  const claimChanges = []
  let fixedSummary = safeFixSummaryClaims(summary, resume, claimChanges)
  if (unsupported.length || claimChanges.length) {
    // Remove an unsupported claim outside the skilled-list too.
    for (const tool of unsupported) {
      // Regex-audit 28 Dec: 'Node.js' is literal — unescaped dot
      // matched/stripped 'NodeXjs'. Escape + lookaround boundary
      // (\b never fires after C#/C++-style endings). Guard
      // isolation: a removal crash degrades to keeping the summary
      // + flag, never kills the critic/writer/report.
      try {
        const escTool = String(tool).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        if (new RegExp(`(?<![A-Za-z0-9+#])${escTool}(?![A-Za-z0-9+#])`, 'i').test(fixedSummary)) {
          fixedSummary = fixedSummary
            .replace(new RegExp(`\\b(?:strong in|skilled in|experience with|expertise in) ${escTool}(?![A-Za-z0-9+#])(?:,| and)?\\s*`, 'i'), '')
            .replace(new RegExp(`,?\\s*(?:and\\s+)?${escTool}(?![A-Za-z0-9+#])`, 'i'), '')
            .replace(/\s{2,}/g, ' ').replace(/\s+([.;,])/g, '$1')
          fixedSummary = cleanStripGarble(fixedSummary)
        }
      } catch (e) {
        const flag = `summary-claim removal guard degraded for ${tool}: skipped (${e?.message || e}); summary kept as-is`
        claimChanges.push(flag)
        console.warn(`[critic] ${flag}`)
      }
    }
    findings.push({ type: 'recruiter-eye', key: 'summary-claim',
      quote: summary, fixed: fixedSummary,
      why: `fresh read: summary claim does not match the bullets${unsupported.length ? ` (${unsupported.join(', ')} without bullet proof)` : ''}${claimChanges.length ? '; ' + claimChanges.join('; ') : ''}`,
      fixable: fixedSummary !== summary })
  }
  // Does bold show accomplishment or only tools?
  if (boldSpans.length) {
    const TOOL_ONLY = /^(sql|t-sql|python|power bi|tableau|excel|aws( glue|s3)?|snowflake|dax|power query|r|spark|dbt|airflow|azure|docker|kubernetes|react|node\.js|java|spring|typescript|mongodb|postgresql)$/i
    const allToolOnly = boldSpans.every((span) => TOOL_ONLY.test(String(span).trim()))
    const resultBullet = bulletTexts.find((b) =>
      /\b(reducing|cutting|improving|increasing|lowering)\b[^.]*\d+%|\d+%\s+(improvement|accuracy)/i.test(b))
    if (allToolOnly && resultBullet) {
      findings.push({ type: 'bolding', key: 'bolding-tool-only',
        quote: resultBullet, fixed: resultBullet,
        why: 'fresh read: bold shows only tool names; accomplishment/result is not bold (recruiter-scan WHY chain: tool + result + standard)',
        fixable: true })
    }
  }
  return findings
}

// Deterministic stand-in critic: PASS 1 fresh read + PASS 2 checklist, the same checks the live critic will do,
// with exact quote + fixed line.
export function criticResume(resumeIn, { boldSpans = [] } = {}) {
  const resume = shape(resumeIn)
  const fresh = recruiterEyeRead(resume, { boldSpans })
  const freshKeys = new Set(fresh.map((f) => f.key))
  const findings = [...fresh]
  const push = (type, quote, fixed, why) => {
    if (quote && fixed && quote !== fixed) findings.push({ type, quote, fixed, why })
  }
  // Summary checks — one combined fixed line, so all summary fixes
  // apply in one round (no reject on a stale quote).
  const summary = resume.summary || ''
  let fixedSummary = summary
  const summaryWhys = []
  if (/\b(?:mid|junior|entry)[- ]level\b/i.test(fixedSummary)) {
    fixedSummary = fixedSummary
      .replace(/\bwith (?:mid|junior|entry)[- ]level experience\b/i, 'with experience')
      .replace(/\b(?:mid|junior|entry)[- ]level\s+/gi, '')
    summaryWhys.push('remove self-label')
  }
  const pcts = [...fixedSummary.matchAll(/\d+(?:\.\d+)?%/g)].map((m) => m[0])
  if (pcts.length >= 2) {
    const bulletTexts = (resume.experiences || []).flatMap((e) => (e.bullets || []).map(txt))
    const homes = new Set(pcts.map((p) => bulletTexts.findIndex((b) => b.includes(p)))
      .filter((h) => h >= 0))
    if (homes.size >= 2) {
      fixedSummary = fixedSummary
        .replace(/,\s*(?:reducing|cutting|improving|increasing|lowering)[^,.;]*?\d+(?:\.\d+)?%[^,.;]*?(?:while|and)\s+[^,.;]*?\d+(?:\.\d+)?%[^,.;]*?(?=,\s*and\s|\.|;)/i, '')
        .replace(/\s{2,}/g, ' ')
      summaryWhys.push('stop joining two separate metrics')
    }
  }
  if (/,\s+and\s+(building|developing|creating|designing)\b/i.test(fixedSummary)) {
    fixedSummary = fixedSummary.replace(/,\s+and\s+(building|developing|creating|designing)\b/i, ' and $1')
    summaryWhys.push('comma before and without reason')
  }
  const grammarChanges = []
  fixedSummary = fixSummaryGrammar(fixedSummary, grammarChanges)
  if (grammarChanges.length) summaryWhys.push(...grammarChanges)
  const claimChanges = []
  fixedSummary = safeFixSummaryClaims(fixedSummary, resume, claimChanges)
  if (claimChanges.length) summaryWhys.push(...claimChanges)
  const grammarChanges2 = []
  fixedSummary = fixSummaryGrammar(fixedSummary, grammarChanges2)
  if (grammarChanges2.length) summaryWhys.push(...grammarChanges2)
  if (fixedSummary !== summary && !freshKeys.has('summary-claim')) push('summary', summary, fixedSummary, summaryWhys.join('; '))
  // Bullet-count balance by recency: an older role not bigger than the current one.
  const exps = resume.experiences || []
  const recent = exps.find(isCurrent) || exps[0]
  if (recent && exps.length > 1) {
    const recentCount = (recent.bullets || []).length
    for (const exp of exps) {
      if (exp === recent || freshKeys.has('bullet-balance')) continue
      const count = (exp.bullets || []).length
      if (count > recentCount) {
        findings.push({ type: 'bullet-balance',
          quote: `${exp.company || exp.role} (${exp.dates || exp.duration || ''}): ${count} bullets`,
          fixed: `${exp.company || exp.role}: ${Math.max(4, recentCount - 1)} bullets`,
          why: `older role is bigger than the current one (${recent.company || recent.role}, ${recentCount} bullets); merge-shrink the weak/repeated parts, without dropping coverage` })
      }
    }
  }
  // Headline unsupported tool
  const bulletText = [
    ...(resume.experiences || []).flatMap((e) => (e.bullets || []).map(txt)),
    ...(resume.projects || []).flatMap((p) => (p.bullets || []).map(txt)),
  ].join(' ').toLowerCase()
  const TOOLS = ['Snowflake','BigQuery','Airflow','dbt','Spark','PySpark','Looker','Tableau','Power BI','Python','SQL','AWS','Azure','Docker','Kubernetes','React','Node.js','Java','Spring']
  for (const seg of (resume.headline || '').split('|').map((x) => x.trim()).slice(1)) {
    if (TOOLS.some((t) => t.toLowerCase() === seg.toLowerCase()) &&
        !bulletText.includes(seg.toLowerCase())) {
      push('headline', resume.headline,
        resume.headline.split('|').map((x) => x.trim())
          .filter((x) => x.toLowerCase() !== seg.toLowerCase()).join(' | '),
        `${seg} is in the headline with no bullet proof (it will stay in the skills wall)`)
    }
  }
  // Grammar/tense per bullet + repetition
  const seenDashboard = []
  const checkBullet = (t, current, where) => {
    let fixed = t
    // Past verb in an infinitive chain -> base
    const verbAlt = [...Object.keys(PAST_TO_BASE), ...Object.values(PAST_TO_BASE)].join('|')
    const chainRe = new RegExp(`\\bto ((?:${verbAlt})(?:, (?:${verbAlt}))*(?:,? and (?:${verbAlt}))?)\\b`, 'gi')
    fixed = fixed.replace(chainRe, (m, chain) =>
      'to ' + chain.replace(/\b\w+\b/g, (w) => PAST_TO_BASE[w.toLowerCase()] || w))
    if (!current) {
      // Parallel secondary present -> past ("Reviewed ... and resolve")
      fixed = fixed.replace(/((?:; |, and | and ))(\w+)\b/g, (m, sep, w) =>
        BASE_TO_PAST[w.toLowerCase()] && !/\bto\s/i.test(t.slice(0, t.indexOf(m)))
          ? sep + BASE_TO_PAST[w.toLowerCase()] : m)
      // The infinitive-protect above again: the to-chain stays base only
      fixed = fixed.replace(chainRe, (m, chain) =>
        'to ' + chain.replace(/\b\w+\b/g, (w) => PAST_TO_BASE[w.toLowerCase()] || w))
    }
    if (fixed !== t) push('grammar', t, fixed, `tense/grammar (${where})`)
    if (/dashboard/i.test(t)) {
      const dup = seenDashboard.find((d) => {
        const a = new Set(t.toLowerCase().split(/\W+/)), b = new Set(d.toLowerCase().split(/\W+/))
        return [...a].filter((w) => b.has(w) && w.length > 3).length >= 8
      })
      if (dup) push('repetition', t, t, 'dashboard bullet is repeated, shrink it')
      seenDashboard.push(t)
    }
  }
  for (const exp of resume.experiences || []) {
    for (const b of exp.bullets || []) checkBullet(txt(b), isCurrent(exp), exp.company || exp.role)
  }
  for (const proj of resume.projects || []) {
    for (const b of proj.bullets || []) checkBullet(txt(b), false, proj.title)
  }
  // Bolding tool-only overcorrection (Sanjana retest): bold spans
  // are only tool names and the metric accomplishment is bold nowhere.
  if (boldSpans.length) {
    const TOOL_ONLY = /^(sql|t-sql|python|power bi|tableau|excel|aws( glue|s3)?|snowflake|dax|power query|r|spark|dbt|airflow|azure|docker|kubernetes|react|node\.js|java|spring)$/i
    const allToolOnly = boldSpans.every((span) => TOOL_ONLY.test(String(span).trim()))
    const resultBullet = (resume.experiences || [])
      .flatMap((e) => (e.bullets || []).map(txt))
      .find((b) => /\b(reducing|cutting|improving|increasing|lowering)\b[^.]*\d+%|\d+%\s+(improvement|accuracy)/i.test(b))
    if (allToolOnly && resultBullet && !freshKeys.has('bolding-tool-only')) {
      findings.push({ type: 'bolding', quote: resultBullet, fixed: resultBullet,
        why: 'bolding is only on tool names; the accomplishment/result phrase is not bold (recruiter-scan WHY chain: tool + result + standard)' })
    }
  }
  // Bolding scattered generic
  for (const span of boldSpans) {
    if (/recurring reporting|value-based care|root cause|reconciliation/i.test(span)) {
      findings.push({ type: 'bolding', quote: span, fixed: span,
        why: 'a generic phrase is bold; WHY rule: only tool/number/standard/named system' })
    }
  }
  return findings
}


// ---- Five recruiter panel (stand-in, one call five lenses) ----
const MONTHS = { jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11 }
function parseRange(dates) {
  const m = String(dates || '').match(/([A-Za-z]{3,9})\s+(\d{4})\s*-\s*([A-Za-z]{3,9}|Present)\s*(\d{4})?/i)
  if (!m) return null
  const start = Number(m[2]) * 12 + (MONTHS[m[1].slice(0, 3).toLowerCase()] ?? 0)
  const end = /present/i.test(m[3]) ? 9999 * 12
    : Number(m[4]) * 12 + (MONTHS[m[3].slice(0, 3).toLowerCase()] ?? 0)
  return { start, end }
}

export function recruiterPanel(resumeIn, { boldSpans = [], jdLabels: jdIn = [],
  links = null, sections = null, strandedHeadings = [], pages = null } = {}) {
  const resume = shape(resumeIn)
  const jdLabels = Array.isArray(jdIn) ? jdIn.filter((x) => typeof x === 'string') : []
  const all = criticResume(resume, { boldSpans })
  const seatOf = (f) => {
    if (f.key === 'summary-claim' || f.key === 'current-achievement' ||
        f.key === 'six-second-headline' || f.type === 'headline' || f.type === 'summary') return 1
    if (f.type === 'bolding') return 5
    return 2
  }
  const seats = [
    { seat: 1, name: 'Six-second scan + headline + summary claim-vs-proof', findings: [] },
    { seat: 2, name: 'Bullets achievement/metric/tense/repetition', findings: [] },
    { seat: 3, name: 'Skills wall + ATS keyword coverage (response gate)', findings: [] },
    { seat: 4, name: 'Timeline/truth/red-flag', findings: [] },
    { seat: 5, name: 'Layout/bolding/readability/links/sections', findings: [] },
  ]
  for (const f of all) seats[seatOf(f) - 1].findings.push(f)
  const exps = resume.experiences || []
  const bulletTexts = exps.flatMap((e) => (e.bullets || []).map(txt))
  // Seat 3: ATS coverage — whether the JD label is in the resume/wall or not.
  // A missing label can be an honest miss (the candidate never claimed it
  // at all) — cutting skills never becomes a finding.
  const coverage = coverageText(resume)
  const missing = jdLabels.filter((l) => !coverage.includes(l.toLowerCase()))
  for (const label of missing) {
    seats[2].findings.push({ type: 'ats', key: 'ats-missing',
      quote: resume.headline || label, fixed: resume.headline || label,
      why: `JD keyword '${label}' is not in the resume/wall — if the candidate claims it, keep it in the wall; if there is no claim, it is an honest miss; do not invent it`,
      fixable: false, route: 'prep-verify' })
  }
  // Seat 4: timeline gap + % baseline — candidate facts, separate.
  const ranges = exps.map((e) => ({ e, r: parseRange(e.dates || e.duration) }))
    .filter((x) => x.r && x.r.end < 9999 * 12).sort((a, b) => a.r.start - b.r.start)
  const eduRanges = (resume.education || []).map((e) => parseRange(e.dates || e.duration)).filter(Boolean)
  const allRanges = exps.map((e) => ({ e, r: parseRange(e.dates || e.duration) })).filter((x) => x.r)
    .sort((a, b) => a.r.start - b.r.start)
  for (let i = 1; i < allRanges.length; i++) {
    const prev = allRanges[i - 1], next = allRanges[i]
    if (prev.r.end >= 9999 * 12) continue
    const gap = next.r.start - prev.r.end - 1
    if (gap < 6) continue
    const covered = eduRanges.some((d) => Math.min(d.end, next.r.start) - Math.max(d.start, prev.r.end) >= gap / 2)
    if (covered) continue
    seats[3].findings.push({ type: 'timeline', key: 'timeline-gap',
      quote: `${prev.e.company || prev.e.role} (${prev.e.dates || prev.e.duration}) -> ${next.e.company || next.e.role} (${next.e.dates || next.e.duration})`,
      fixed: `${prev.e.company || prev.e.role} -> ${next.e.company || next.e.role}`,
      why: `about a ${gap} month gap in the timeline — candidate fact; keep the reason ready in prep verify, no label stamp on the resume`,
      fixable: false, route: 'prep-verify' })
  }
  for (const exp of exps) {
    for (const b of exp.bullets || []) {
      const t = txt(b)
      const pct = t.match(/(\d+(?:\.\d+)?)%/)
      if (pct && !/from\s+\d|baseline|->|\d+%\s+to\s+\d+%/i.test(t)) {
        seats[3].findings.push({ type: 'timeline', key: `percent-baseline-${pct[1]}`,
          quote: t, fixed: t,
          why: `the baseline/before-after of ${pct[1]}% is not in the bullet — candidate fact, prep verify, do not invent a number`,
          fixable: false, route: 'prep-verify' })
      }
    }
  }
  // Seat 5: links/sections/pages/stranded (facts after render).
  if (links !== null && links.length === 0) {
    seats[4].findings.push({ type: 'layout', key: 'no-clickable-links',
      quote: resume.headline || '', fixed: resume.headline || '',
      why: 'not even one clickable link in the PDF — contact links should be preserved + clickable',
      fixable: true })
  }
  if (sections) {
    for (const [name, present] of Object.entries(sections)) {
      if (!present && name !== 'certifications') {
        seats[4].findings.push({ type: 'layout', key: `missing-section-${name}`,
          quote: resume.headline || name, fixed: resume.headline || name,
          why: `${name} section is missing — an original section should not be missed`,
          fixable: true })
      }
    }
  }
  for (const h of strandedHeadings) {
    seats[4].findings.push({ type: 'layout', key: 'stranded-heading',
      quote: h, fixed: h,
      why: `heading '${h}' is stuck alone at the foot of the page, content on the next page`,
      fixable: true })
  }
  if (pages !== null && pages > 2) {
    seats[4].findings.push({ type: 'layout', key: 'pages',
      quote: resume.headline || '', fixed: resume.headline || '',
      why: `${pages} pages — more than two pages, density/readability falls (no forcing one page)`,
      fixable: true })
  }
  for (const seat of seats) {
    const fixable = seat.findings.filter((f) => f.fixable !== false)
    const questions = seat.findings.filter((f) => f.fixable === false)
    seat.verdict = fixable.length ? 'not-yet'
      : questions.length ? 'forward-with-questions' : 'forward'
    seat.why = fixable.length
      ? `there is a pipeline fault (${fixable.map((f) => f.key || f.type).join(', ')}) — fix it and forward`
      : questions.length
        ? `I can forward it; questions will go along (${questions.map((f) => f.key || f.type).join(', ')}) — it is a candidate fact, the resume is not lying`
        : 'forward from this seat — no stuck point'
  }
  const overall = seats.some((x) => x.verdict === 'not-yet') ? 'not-yet'
    : seats.some((x) => x.verdict === 'forward-with-questions')
      ? 'forward-with-questions' : 'forward'
  return { seats, overall,
    design: 'one API call, five lenses, JSON seats output — not five separate calls (cost would be five times, estimate)',
    costEstimate: CRITIC_COST_ESTIMATE }
}

function coverageText(resumeIn) {
  const resume = shape(resumeIn)
  return [
    resume.summary || '',
    ...(resume.experiences || []).flatMap((e) => (e.bullets || []).map(txt)),
    ...(resume.projects || []).flatMap((p) => (p.bullets || []).map(txt)),
    ...(resume.skills || []).map((s) => typeof s === 'string' ? s : s.name || ''),
  ].join(' ').toLowerCase()
}

// Apply one fix with the USP guard: if a coverage label/skill falls,
// reject the fix; the resume stays as it was.
export function applyCriticFix(resume, findingIn, { jdLabels: jdIn = [] } = {}) {
  const finding = plain(findingIn)
  const jdLabels = Array.isArray(jdIn) ? jdIn.filter((x) => typeof x === 'string') : []
  const before = coverageText(resume)
  const next = shape(JSON.parse(JSON.stringify(plain(resume))))
  const replaceIn = (obj, key) => {
    if (typeof obj?.[key] === 'string' && obj[key] === finding.quote) {
      obj[key] = finding.fixed; return true
    }
    return false
  }
  let applied = replaceIn(next, 'summary') || replaceIn(next, 'headline')
  if (next.candidate && finding.type === 'headline') {
    applied = replaceIn(next.candidate, 'headline') || applied
    if (Array.isArray(next.header)) {
      next.header = next.header.map((l) =>
        typeof l === 'string' && l.toLowerCase().includes(finding.quote.split('|')[0].trim().toLowerCase())
          ? l.split('|').map((x) => x.trim())
              .filter((x) => finding.fixed.toLowerCase().includes(x.toLowerCase())).join(' | ')
          : l)
    }
  }
  for (const exp of next.experiences || []) {
    exp.bullets = (exp.bullets || []).map((b) => {
      if (txt(b) === finding.quote && finding.fixed !== finding.quote) {
        applied = true
        return typeof b === 'string' ? finding.fixed : { ...b, text: finding.fixed }
      }
      return b
    })
  }
  for (const proj of next.projects || []) {
    proj.bullets = (proj.bullets || []).map((b) => {
      if (txt(b) === finding.quote && finding.fixed !== finding.quote) {
        applied = true
        return typeof b === 'string' ? finding.fixed : { ...b, text: finding.fixed }
      }
      return b
    })
  }
  if (!applied) return { resume, applied: false, rejected: 'exact line not found' }
  const after = coverageText(next)
  const labels = [...jdLabels,
    ...(Array.isArray(resume?.skills) ? resume.skills : []).map((s) => typeof s === 'string' ? s : s?.name).filter((x) => typeof x === 'string' && x)]
  const dropped = labels.filter((l) =>
    before.includes(l.toLowerCase()) && !after.includes(l.toLowerCase()))
  if (dropped.length) {
    return { resume, applied: false, rejected: `USP guard: coverage falls (${dropped.join(', ')})` }
  }
  return { resume: next, applied: true }
}

// Loop: critic exact line quote -> apply fix -> critic again,
// until clean or max two rounds. Live, criticFn = API call;
// right now a stand-in deterministic critic.
export function runCriticLoop(input, { jdLabels = [], boldSpans = [],
  criticFn = criticResume, maxRounds = CRITIC_MAX_ROUNDS } = {}) {
  let resume = JSON.parse(JSON.stringify(input))
  const rounds = []
  for (let round = 1; round <= maxRounds; round++) {
    const findings = criticFn(resume, { boldSpans })
    const applied = [], rejected = [], observations = []
    for (const f of findings) {
      if (f.fixable === false) { observations.push(f); continue }
      if (f.type === 'bolding' || f.type === 'repetition' || f.type === 'bullet-balance' || f.type === 'recruiter-eye') {
        // Bolding by renderer rule, repetition by polish shrink —
        // the critic reports; the fix applies by pipeline rule.
        const polished = polishResume(resume, {}).resume
        if (JSON.stringify(polished) === JSON.stringify(resume) && f.type !== 'bolding') {
          rejected.push({ ...f, rejected: 'fix did not apply by pipeline rule; will not be called applied' })
          continue
        }
        resume = polished
        applied.push({ ...f, via: 'pipeline rule (fresh-read/bolding/repetition/balance)' })
        continue
      }
      const res = applyCriticFix(resume, f, { jdLabels })
      if (res.applied) { resume = res.resume; applied.push(f) }
      else rejected.push({ ...f, rejected: res.rejected })
    }
    rounds.push({ round, findings, applied, rejected, observations })
    if (!findings.some((f) => f.fixable !== false) || !applied.length) break
  }
  const finalFindings = criticFn(resume, { boldSpans })
  const fixableFinal = finalFindings.filter((f) => f.fixable !== false)
  return { resume, rounds, clean: fixableFinal.length === 0,
    finalFindings, recruiterEyeObservations: finalFindings.filter((f) => f.fixable === false),
    costEstimate: CRITIC_COST_ESTIMATE }
}
export default runCriticLoop
