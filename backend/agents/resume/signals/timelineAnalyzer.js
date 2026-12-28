/**
 * Timeline Analyzer
 * Deterministically analyzes start/end dates across experience, education, and projects.
 * Identifies chronological ordering, career duration, current role, career gaps,
 * promotions/progressions, and concurrent overlapping periods as objective facts.
 */

const MONTH_NAMES = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
}

/**
 * Resolves dynamic year and month (1-indexed) based on system clock or optional reference date.
 */
export function getCurrentDate(referenceDate = new Date()) {
  const d = referenceDate instanceof Date ? referenceDate : new Date(referenceDate)
  return {
    year: d.getFullYear(),
    month: d.getMonth() + 1,
  }
}

/**
 * Parses raw date string into a comparable numeric epoch { year, month, raw, isPresent, isYearOnly }
 */
export function parseDateToken(token, referenceDate = new Date()) {
  if (!token || typeof token !== 'string') return null
  const clean = token.trim().toLowerCase()

  if (/^(?:present|current|now|ongoing|till\s+date|to\s+date|active)$/i.test(clean)) {
    const { year, month } = getCurrentDate(referenceDate)
    return { year, month, raw: token.trim(), isPresent: true }
  }

  // Format: "Month Year" (e.g. "March 2023", "June 2021", "Mar 2023", "Sept 2020")
  const monthYearMatch = clean.match(/^([a-z]+)\.?\s+(\d{4})$/)
  if (monthYearMatch) {
    const monthKey = monthYearMatch[1].slice(0, 3)
    const month = MONTH_NAMES[monthKey] || MONTH_NAMES[monthYearMatch[1]]
    if (!month) return null // Team1: a wrong month (Smarch) does not become January
    const year = parseInt(monthYearMatch[2], 10)
    if (year < 1900 || year > 2100) return null // Team5: keep a future/absurd year token; parseDateRange will flag it (no silent null)
    return { year, month, raw: token.trim(), isPresent: false }
  }

  // Format: "Jan'20" (month + 2-digit year)
  const shortYearMatch = clean.match(/^([a-z]+)\.?\s*['’](\d{2})$/)
  if (shortYearMatch) {
    const month = MONTH_NAMES[shortYearMatch[1].slice(0, 3)] || MONTH_NAMES[shortYearMatch[1]]
    if (!month) return null
    return { year: 2000 + parseInt(shortYearMatch[2], 10), month, raw: token.trim(), isPresent: false }
  }

  // Format: "YYYY/MM"
  const yearFirstMatch = clean.match(/^(\d{4})\/(\d{1,2})$/)
  if (yearFirstMatch) {
    const month = parseInt(yearFirstMatch[2], 10)
    if (month < 1 || month > 12) return null
    return { year: parseInt(yearFirstMatch[1], 10), month, raw: token.trim(), isPresent: false }
  }

  // Format: "MM/YYYY" or "MM-YYYY"
  const slashMatch = clean.match(/^(\d{1,2})[-\/](\d{4})$/)
  if (slashMatch) {
    const month = parseInt(slashMatch[1], 10)
    if (month < 1 || month > 12) return null // Team1: month 13 is not accepted
    return { year: parseInt(slashMatch[2], 10), month, raw: token.trim(), isPresent: false }
  }

  // Format: Year only "2021", "2017"
  const yearOnlyMatch = clean.match(/^(\d{4})$/)
  if (yearOnlyMatch) {
    return { year: parseInt(yearOnlyMatch[1], 10), month: 1, raw: token.trim(), isPresent: false, isYearOnly: true }
  }

  return null
}

/**
 * Extracts start and end date from a range string (e.g. "March 2023 – Present", "June 2021 – February 2023", "2017 – 2021")
 */
export function parseDateRange(rangeStr, referenceDate = new Date()) {
  if (!rangeStr || typeof rangeStr !== 'string') return null
  // "Since Jan 2020" and "2020-22" need pre-normalizing before the dash split
  let range = rangeStr.trim()
  const sinceMatch = range.match(/^since\s+(.+)$/i)
  if (sinceMatch) range = `${sinceMatch[1].trim()} - Present`
  const shortRange = range.match(/^((?:19|20)\d{2})\s*-\s*(\d{2})$/)
  if (shortRange) range = `${shortRange[1]} - ${shortRange[1].slice(0, 2)}${shortRange[2]}`
  const parts = range.split(/\s*[–—]\s*|\s+-\s+|(?:\s+to\s+)/i).map((s) => s.trim()).filter(Boolean)
  if (parts.length === 0) return null

  const startParsed = parseDateToken(parts[0], referenceDate)
  let endParsed = parts.length > 1 ? parseDateToken(parts[1], referenceDate) : (startParsed?.isPresent ? startParsed : null)

  if (!startParsed) return null

  if (endParsed && endParsed.isYearOnly) {
    endParsed = { ...endParsed, month: 12 }
  }

  const startVal = startParsed.year * 12 + startParsed.month
  const rawEndVal = (endParsed || startParsed).year * 12 + (endParsed || startParsed).month
  // Team1 wire-up date guard (the wireupGuards.validateDateRange rule):
  // flag future/reversed/absurd dates; never false months in YOE.
  const { year: nowYear, month: nowMonth } = getCurrentDate(referenceDate)
  const nowVal = nowYear * 12 + nowMonth
  const flags = []
  if (startVal > nowVal + 1) flags.push('future_start_date')
  if (rawEndVal > nowVal + 1 && !(endParsed || startParsed).isPresent) flags.push('future_end_date')
  if (rawEndVal < startVal) flags.push('reversed_date_range')
  if (startParsed.year < 1950 || (endParsed || startParsed).year < 1950) flags.push('absurd_past_date')
  if (startParsed.year > nowYear + 1 || (endParsed || startParsed).year > nowYear + 1) flags.push('absurd_future_date')
  const validForDuration = !flags.includes('future_start_date') &&
    !flags.includes('reversed_date_range') && !flags.includes('absurd_past_date')
  const endVal = Math.min(rawEndVal, nowVal) // the future part is not in YOE
  const durationMonths = validForDuration ? Math.max(0, endVal - startVal + 1) : 0

  return {
    rawRange: rangeStr.trim(),
    start: startParsed,
    end: endParsed || startParsed,
    startVal,
    endVal,
    durationMonths,
    flags,
    validForDuration,
  }
}

/**
 * Checks if two date ranges overlap.
 */
function checkOverlap(rangeA, rangeB) {
  if (!rangeA || !rangeB || !rangeA.start || !rangeB.start) return false

  const aStartVal = rangeA.startVal ?? (rangeA.start.year * 12 + rangeA.start.month)
  const aEndVal = rangeA.endVal ?? ((rangeA.end?.year || rangeA.start.year) * 12 + (rangeA.end?.month || 12))

  const bStartVal = rangeB.startVal ?? (rangeB.start.year * 12 + rangeB.start.month)
  const bEndVal = rangeB.endVal ?? ((rangeB.end?.year || rangeB.start.year) * 12 + (rangeB.end?.month || 12))

  return aStartVal <= bEndVal && bStartVal <= aEndVal
}

/**
 * Main timeline analysis across canonical resume.
 *
 * @param {Object} canonicalResume
 * @param {Object} [options]
 * @param {Date|string} [options.referenceDate=new Date()] - Dynamic reference date for current employment calculations
 * @returns {{
 *   careerDuration: Object,
 *   currentRole: Object,
 *   careerGaps: Array,
 *   promotions: Array,
 *   overlaps: Array,
 *   items: Array,
 *   summary: Object
 * }}
 */
export function analyzeTimeline(canonicalResume, options = {}) {
  const referenceDate = options.referenceDate || new Date()
  const { year: currentYear, month: currentMonth } = getCurrentDate(referenceDate)

  const emptyResult = {
    careerDuration: { totalMonths: 0, totalYears: 0, formatted: '0 months', yearsOfExperience: '0 years' },
    currentRole: { isCurrentlyEmployed: false, role: null, company: null, dates: null, startDate: null, tenureMonths: 0 },
    careerGaps: [],
    promotions: [],
    overlaps: [],
    items: [],
    summary: { totalItemsWithDates: 0, overlapCount: 0, gapCount: 0, promotionCount: 0, totalExperienceYears: 0, yearsOfExperience: '0 years', isCurrentlyEmployed: false },
  }

  if (!canonicalResume || typeof canonicalResume !== 'object') {
    return emptyResult
  }

  const timelineItems = []
  const experienceEntries = []

  // 1. Experience dates
  const expList = canonicalResume.experience || canonicalResume.experiences
  if (Array.isArray(expList)) {
    for (const exp of expList) {
      if (!exp) continue
      const itemId = exp.id || 'exp_unknown'
      const dateText = exp.dates || (exp.startDate && exp.endDate ? `${exp.startDate} - ${exp.endDate}` : '') || exp.startDate || exp.company || ''
      const range = parseDateRange(dateText, referenceDate)
      if (range) {
        const entry = {
          itemId,
          section: 'experience',
          title: exp.role || exp.company || itemId,
          role: exp.role || '',
          company: exp.company || '',
          range,
        }
        timelineItems.push(entry)
        if (range.validForDuration !== false) experienceEntries.push(entry)
      }
    }
  }

  // 2. Education dates
  if (Array.isArray(canonicalResume.education)) {
    for (const edu of canonicalResume.education) {
      if (!edu) continue
      const itemId = edu.id || 'edu_unknown'
      const dateText = edu.dates || edu.year || edu.degree || ''
      const range = parseDateRange(dateText, referenceDate)
      if (range) {
        timelineItems.push({
          itemId,
          section: 'education',
          title: edu.degree || edu.institution || itemId,
          range,
        })
      }
    }
  }

  // 3. Detect overlaps between items
  const overlaps = []
  for (let i = 0; i < timelineItems.length; i++) {
    for (let j = i + 1; j < timelineItems.length; j++) {
      const itemA = timelineItems[i]
      const itemB = timelineItems[j]

      if (checkOverlap(itemA.range, itemB.range)) {
        overlaps.push({
          itemA: itemA.itemId,
          itemB: itemB.itemId,
          sectionA: itemA.section,
          sectionB: itemB.section,
          titleA: itemA.title,
          titleB: itemB.title,
          startA: itemA.range.start.raw,
          endA: itemA.range.end.raw,
          startB: itemB.range.start.raw,
          endB: itemB.range.end.raw,
        })
      }
    }
  }

  // 4. Compute Career Duration across Experience (merging overlapping periods)
  const sortedExp = [...experienceEntries].sort((a, b) => a.range.startVal - b.range.startVal)
  const mergedIntervals = []

  for (const exp of sortedExp) {
    const { startVal, endVal } = exp.range
    if (mergedIntervals.length === 0) {
      mergedIntervals.push({ startVal, endVal })
    } else {
      const prev = mergedIntervals[mergedIntervals.length - 1]
      if (startVal <= prev.endVal) {
        prev.endVal = Math.max(prev.endVal, endVal)
      } else {
        mergedIntervals.push({ startVal, endVal })
      }
    }
  }

  let totalExperienceMonths = 0
  for (const intv of mergedIntervals) {
    totalExperienceMonths += Math.max(0, intv.endVal - intv.startVal + 1)
  }
  const totalExperienceYears = Math.round((totalExperienceMonths / 12) * 10) / 10
  const yrs = Math.floor(totalExperienceMonths / 12)
  const mos = totalExperienceMonths % 12
  const formattedDuration = yrs > 0 ? (mos > 0 ? `${yrs} yrs ${mos} mos` : `${yrs} years`) : `${mos} months`

  // 5. Detect Current Role (isPresent or most recent within 3 months)
  let currentRole = {
    isCurrentlyEmployed: false,
    role: null,
    company: null,
    dates: null,
    startDate: null,
    tenureMonths: 0,
  }

  const activeExp = experienceEntries.find((e) => e.range.end?.isPresent) ||
    sortedExp.filter((e) => (currentYear * 12 + currentMonth) - e.range.endVal <= 3).pop()

  if (activeExp) {
    currentRole = {
      isCurrentlyEmployed: true,
      role: activeExp.role || activeExp.title,
      company: activeExp.company,
      dates: activeExp.range.rawRange,
      startDate: activeExp.range.start.raw,
      tenureMonths: Math.max(1, (currentYear * 12 + currentMonth) - activeExp.range.startVal + 1),
    }
  }

  // 6. Detect Career Gaps (> 6 months between consecutive professional jobs)
  const careerGaps = []
  for (let i = 0; i < sortedExp.length - 1; i++) {
    const prevJob = sortedExp[i]
    const nextJob = sortedExp[i + 1]

    if (nextJob.range.startVal > prevJob.range.endVal + 1) {
      const gapMonths = nextJob.range.startVal - prevJob.range.endVal - 1
      if (gapMonths > 6) {
        // Education covering the gap explains it: Dec 2021 -> Feb 2023
        // with an M.S. Jan 2022 - May 2023 is a degree, not an unexplained
        // career gap, and must not be flagged significant to recruiters.
        const gapStart = prevJob.range.endVal + 1
        const gapEnd = nextJob.range.startVal - 1
        let educationCoveredMonths = 0
        for (const item of timelineItems) {
          if (item.section !== 'education') continue
          const overlapStart = Math.max(gapStart, item.range.startVal)
          const overlapEnd = Math.min(gapEnd, item.range.endVal)
          if (overlapEnd >= overlapStart) educationCoveredMonths += overlapEnd - overlapStart + 1
        }
        const unexplainedMonths = Math.max(0, gapMonths - educationCoveredMonths)
        careerGaps.push({
          gapMonths,
          unexplainedMonths,
          explainedByEducation: educationCoveredMonths > 0 && unexplainedMonths <= 6,
          previousCompany: prevJob.company || prevJob.title,
          nextCompany: nextJob.company || nextJob.title,
          previousRole: prevJob.role || '',
          nextRole: nextJob.role || '',
          fromDate: prevJob.range.end.raw,
          toDate: nextJob.range.start.raw,
          isSignificant: unexplainedMonths > 6,
        })
      }
    }
  }

  // 7. Detect Promotions & Career Progressions (multiple roles at same company)
  const promotions = []
  const companyMap = new Map()

  for (const exp of sortedExp) {
    const rawComp = (exp.company || '').split('|')[0].trim().toLowerCase()
    if (!rawComp || rawComp.length < 3) continue
    if (!companyMap.has(rawComp)) {
      companyMap.set(rawComp, [])
    }
    companyMap.get(rawComp).push(exp)
  }

  for (const [compKey, roles] of companyMap.entries()) {
    if (roles.length >= 2) {
      promotions.push({
        company: roles[0].company || compKey,
        roleCount: roles.length,
        roles: roles.map((r) => r.role || r.title),
        progressionSummary: roles.map((r) => r.role || r.title).join(' → '),
      })
    }
  }

  const yearsOfExperienceText = yrs >= 1 ? `${yrs}+ years` : `${totalExperienceMonths} months`

  return {
    careerDuration: {
      totalMonths: totalExperienceMonths,
      totalYears: totalExperienceYears,
      formatted: formattedDuration,
      yearsOfExperience: yearsOfExperienceText,
    },
    currentRole,
    careerGaps,
    promotions,
    overlaps,
    items: timelineItems.map((it) => ({
      itemId: it.itemId,
      section: it.section,
      title: it.title,
      start: it.range.start.raw,
      end: it.range.end.raw,
      durationMonths: it.range.durationMonths,
      flags: it.range.flags || [],
    })),
    dateFlags: timelineItems.flatMap((it) => (it.range.flags || []).map((f) => `${it.title}: ${f}`)),
    summary: {
      totalItemsWithDates: timelineItems.length,
      overlapCount: overlaps.length,
      gapCount: careerGaps.length,
      promotionCount: promotions.length,
      totalExperienceYears,
      yearsOfExperience: yearsOfExperienceText,
      isCurrentlyEmployed: currentRole.isCurrentlyEmployed,
    },
  }
}

export default analyzeTimeline

/**
 * Years source of truth (Lane C, 28 Dec 2026): role DATES first.
 * A parser/questionnaire number (often current-role-only or a
 * bucket pick, e.g. 3 shown against 6-8 years of role dates) is an
 * estimate only when no role date parses. Before this, resumeAgent
 * recomputed from dates only when the parser number was missing,
 * so a wrong parser number shipped everywhere downstream
 * (verifiedYoe, benchmark tier, report years).
 */
export function resolveExperienceYears(canonicalResume, { answersYears = null } = {}) {
  const timeline = canonicalResume?.timeline?.careerDuration?.totalMonths > 0
    ? canonicalResume.timeline
    : analyzeTimeline(canonicalResume || {})
  const months = timeline?.careerDuration?.totalMonths || 0
  if (months > 0) {
    const years = Math.round((months / 12) * 10) / 10
    const floor = Math.floor(years)
    return { years, months, source: 'role-dates', timeline,
      label: floor >= 1 ? `${floor}+ years` : `${months} months` }
  }
  const estimate = [canonicalResume?.totalExperienceYears,
    canonicalResume?.candidate?.totalExperienceYears, answersYears]
    .map((v) => (typeof v === 'number' && Number.isFinite(v) ? v
      : (typeof v === 'string' && /^\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : null)))
    .find((v) => v !== null && v > 0)
  if (estimate) {
    const floor = Math.floor(estimate)
    return { years: estimate, months: 0, source: 'parser-estimate', timeline,
      label: floor >= 1 ? `${floor}+ years` : `${Math.round(estimate * 12)} months` }
  }
  return { years: null, months: 0, source: 'unknown', timeline, label: '' }
}

export function applyExperienceYears(canonicalResume) {
  if (!canonicalResume || typeof canonicalResume !== 'object') return canonicalResume
  const resolved = resolveExperienceYears(canonicalResume)
  canonicalResume.timeline = resolved.timeline
  canonicalResume.yearsSource = resolved.source
  if (resolved.years !== null) {
    canonicalResume.totalExperienceYears = resolved.years
    canonicalResume.years_of_experience = resolved.label
    if (canonicalResume.candidate) {
      canonicalResume.candidate.totalExperienceYears = resolved.years
      canonicalResume.candidate.years_of_experience = resolved.label
    }
  }
  return canonicalResume
}
