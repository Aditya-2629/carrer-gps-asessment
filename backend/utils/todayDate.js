// Today-date + code-computed date facts — 26 Dec 2026 (Aditya commission).
// The LLM does not know today's date; it assumes an old training date
// and gets the gap / experience-years / current-role calculation wrong
// and confused. Fix: (1) in every LLM prompt, "Today's date is ..."
// is injected from IST (gateway single entry point), (2) CODE counts and gives the gap/years
// calculation — the LLM will not do date maths itself.

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 }
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December']

// Today's date in IST (Asia/Kolkata). now is injectable for tests.
export function todayIST(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now)
  const get = (t) => Number(parts.find((p) => p.type === t)?.value)
  const year = get('year'); const month = get('month'); const day = get('day')
  return {
    iso: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    long: `${day} ${MONTH_NAMES[month - 1]} ${year}`,
    year, month, day,
    monthIndex: year * 12 + (month - 1),
    timeZone: 'Asia/Kolkata',
  }
}

export function todayPromptLine(now = new Date()) {
  const t = todayIST(now)
  return `Today's date is ${t.long} (${t.iso}, IST). Use this date for every `
    + 'date, gap, tenure and experience-years judgement. Do not assume any '
    + 'other current date from your training data.'
}

// Role dates parse: "Jan 2022 - Present", "2022-01 - 2024-06", "2020 - 2023",
// or separate startDate/endDate fields. Present/current = today (IST).
// Round70: array startDate/endDate/dates String() coercion se asal tenure/
// years fake bante the (summary years claim lane). Sirf asal string dates.
const s70 = (v) => (typeof v === 'string' ? v : '')
export function parseRoleSpan(role = {}, today = todayIST()) {
  const parseOne = (p, isEnd) => {
    const s = s70(p).trim()
    if (!s) return null
    if (/\b(present|current|now|ongoing)\b|till\s*date/i.test(s)) return today.monthIndex
    // Round39: sirf asal month naam (Marketing 2022 -> March nahi),
    // month 1-12 validate (2022-13 Jan 2023 / 2022-00 Dec 2021 nahi),
    // MM/YYYY bhi (06/2022 pehle Jan 2022 ban jaata tha).
    let m = s.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{4})\b/i)
    if (m) return Number(m[2]) * 12 + MONTHS[m[1].slice(0, 3).toLowerCase()]
    m = s.match(/\b(\d{4})[-/](\d{1,2})\b/)
    if (m) {
      const mo = Number(m[2])
      return mo >= 1 && mo <= 12 ? Number(m[1]) * 12 + (mo - 1) : null
    }
    m = s.match(/\b(\d{1,2})[-/](\d{4})\b/)
    if (m) {
      const mo = Number(m[1])
      return mo >= 1 && mo <= 12 ? Number(m[2]) * 12 + (mo - 1) : null
    }
    m = s.match(/\b(\d{4})\b/)
    if (m) return Number(m[1]) * 12 + (isEnd ? 11 : 0)
    return null
  }
  let start = null; let end = null; let isCurrent = false
  if (role.startDate || role.endDate) {
    start = parseOne(role.startDate, false)
    isCurrent = /present|current|now|ongoing/i.test(s70(role.endDate))
      || role.isCurrent === true
    end = isCurrent ? today.monthIndex : parseOne(role.endDate, true)
  } else {
    // Round39: dash-split YYYY-MM ke andar bhi kaat deta tha
    // ("2022-06 - 2024-01" start Jan 2022, 5 mahine inflate).
    // Date atoms nikalo: pehla start, dusra end.
    const atoms = s70(role.dates).match(
      /\b(?:present|current|now|ongoing)\b|till\s*date|\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+\d{4}\b|\b\d{4}[-/]\d{1,2}\b|\b\d{1,2}[-/]\d{4}\b|\b\d{4}\b/gi,
    ) || []
    isCurrent = /\b(present|current|now|ongoing)\b/i.test(s70(role.dates))
      || role.isCurrent === true || role.isCurrentRole === true
    if (atoms.length >= 2) {
      start = parseOne(atoms[0], false)
      end = parseOne(atoms[1], true)
    } else if (atoms.length === 1) {
      start = parseOne(atoms[0], false)
      end = isCurrent ? today.monthIndex : parseOne(atoms[0], true)
    }
  }
  if (start === null || end === null) return null
  // Round39: future end (typo/hallucination Dec 2062) 43 saal claimable
  // bana deta tha — end aaj par cap, future start wala role drop.
  end = Math.min(end, today.monthIndex)
  if (end < start) return null
  return { start, end, isCurrent }
}

const monthLabel = (idx) => `${MONTH_NAMES[idx % 12].slice(0, 3)} ${Math.floor(idx / 12)}`

// Gap + experience-years + current tenure, all counted by code.
// Overlap is merged (two jobs at once = no double count).
export function computeDateFacts(roles = [], now = new Date()) {
  const today = todayIST(now)
  const spans = []
  for (const role of roles || []) {
    const span = parseRoleSpan(role, today)
    if (!span) continue
    spans.push({
      title: s70(role.title) || s70(role.role) || s70(role.roleTitle) || '',
      company: s70(role.company) || s70(role.employer) || '',
      dates: s70(role.dates) || `${s70(role.startDate)} - ${s70(role.endDate)}`.trim(),
      ...span,
      months: span.end - span.start + 1,
    })
  }
  if (!spans.length) return { today, exercised: false, roles: [], gaps: [] }
  const sorted = [...spans].sort((a, b) => a.start - b.start)
  // Merge overlaps for total experience; gaps between merged spans.
  const merged = []
  for (const s of sorted) {
    const last = merged[merged.length - 1]
    if (last && s.start <= last.end + 1) last.end = Math.max(last.end, s.end)
    else merged.push({ start: s.start, end: s.end })
  }
  const totalMonths = merged.reduce((n, s) => n + (s.end - s.start + 1), 0)
  const gaps = []
  for (let i = 1; i < merged.length; i += 1) {
    const months = merged[i].start - merged[i - 1].end - 1
    if (months > 0) gaps.push({
      from: monthLabel(merged[i - 1].end + 1),
      to: monthLabel(merged[i].start - 1),
      months,
    })
  }
  const current = sorted.filter((s) => s.isCurrent)
    .sort((a, b) => b.start - a.start)[0] || null
  const lastEnd = Math.max(...sorted.map((s) => s.end))
  return {
    today,
    exercised: true,
    totalMonths,
    totalYears: Math.round((totalMonths / 12) * 100) / 100,
    // Years fit to state in the summary: never above the computed value.
    claimableYears: Math.floor(totalMonths / 12),
    gaps,
    largestGapMonths: gaps.reduce((m, g) => Math.max(m, g.months), 0),
    currentRole: current ? {
      title: current.title, company: current.company,
      since: monthLabel(current.start), tenureMonths: current.months,
    } : null,
    monthsSinceLastRole: current ? 0 : Math.max(0, today.monthIndex - lastEnd),
    roles: sorted.map((s) => ({
      title: s.title, company: s.company, dates: s.dates,
      months: s.months, isCurrent: s.isCurrent,
    })),
    computedBy: 'code',
  }
}

// Prompt block: tell the LLM clearly that code did the calculation; do not count it yourself.
export function formatDateFactsBlock(facts) {
  if (!facts?.exercised) return todayPromptLine()
  const lines = [
    todayPromptLine(),
    'DATE FACTS (computed by code from the role dates — use these exact '
      + 'numbers; do NOT recompute dates, gaps or years yourself):',
    `- Total experience: ${facts.totalYears} years (${facts.totalMonths} months, overlaps merged). `
      + `A summary may claim at most ${facts.claimableYears} years; never claim more.`,
  ]
  if (facts.currentRole) {
    lines.push(`- Current role: ${facts.currentRole.title || 'current role'}`
      + `${facts.currentRole.company ? ` at ${facts.currentRole.company}` : ''} `
      + `since ${facts.currentRole.since} (${facts.currentRole.tenureMonths} months). Present tense for this role.`)
  } else {
    lines.push(`- No current role. Last role ended ${facts.monthsSinceLastRole} months ago. Past tense for all roles.`)
  }
  lines.push(facts.gaps.length
    ? `- Employment gaps: ${facts.gaps.map((g) => `${g.from} to ${g.to} (${g.months} months)`).join('; ')}.`
    : '- Employment gaps: none between roles.')
  return lines.join('\n')
}

// Inject the today line (+ the dateFacts block if roles are given) into messages.
// If already injected, not again (idempotent).
export function injectTodayIntoMessages(messages, { roles = null, dateFacts = null, now = new Date() } = {}) {
  const list = Array.isArray(messages) ? messages.map((m) => ({ ...m })) : []
  const already = list.some((m) => s70(m?.content).includes("Today's date is"))
  if (already) return { messages: list, injected: false, dateFacts: dateFacts || null }
  const facts = dateFacts || (roles?.length ? computeDateFacts(roles, now) : null)
  const block = facts?.exercised ? formatDateFactsBlock(facts) : todayPromptLine(now)
  const sysIdx = list.findIndex((m) => m.role === 'system')
  if (sysIdx >= 0) list[sysIdx] = { ...list[sysIdx], content: `${block}\n\n${s70(list[sysIdx].content)}` }
  else list.unshift({ role: 'system', content: block })
  return { messages: list, injected: true, dateFacts: facts }
}

export default { todayIST, todayPromptLine, parseRoleSpan, computeDateFacts, formatDateFactsBlock, injectTodayIntoMessages }
