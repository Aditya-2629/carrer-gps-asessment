/**
 * Candidate-facing text hygiene (download-report critic, 24 Dec 2026):
 * joined-word repair, internal field names never render, focus lines
 * must not claim a metric/keyword that was not actually added.
 */
const JOINED = [
  [/supplychain/gi, 'supply chain'], [/demandforecast/gi, 'demand forecast'],
  [/analysthours/gi, 'analyst hours'], [/dataquality/gi, 'data quality'],
  [/selfservice/gi, 'self-service'], [/starschema/gi, 'star schema'],
  [/datagovernance/gi, 'data governance'], [/effortsaving/gi, 'effort-saving'],
  [/defectrate/gi, 'defect-rate'], [/reworkreduction/gi, 'rework-reduction'],
  [/outcomefirst/gi, 'outcome-first'], [/fastmoving/gi, 'fast-moving'],
  [/datadriven/gi, 'data-driven'], [/\bhandson\b/g, 'hands-on'],
  [/PythonSQLAirflow/g, 'Python, SQL, Airflow'], [/PySparkSQL/g, 'PySpark, SQL'],
  [/Power\/BI/g, 'Power BI'], [/Power\/Query/g, 'Power Query'],
  [/\b(\d+)Mrow\b/g, '$1M-row'],
  [/missingCoreMarketKeywords/g, 'missing market keywords'],
  [/missingCoreSkills/g, 'missing core skills'],
  [/skillsOnlyUnverified/g, 'skills listed only'],
  [/matchedInExperience/g, 'proven in experience'],
]

export function repairJoinedWords(text) {
  // Round50: object/true/array text "[object Object]"/"true" candidate copy mein.
  let out = typeof text === 'string' ? text : ''
  // Round38: camel split FIRST - JOINED-first turned dataDrivenDashboards
  // into "data-drivenDashboards" (still chipka). Capitalized Handson is a
  // surname, not the adjective; only lowercase handson repairs.
  out = out.replace(/\b[a-z]+(?:[A-Z][a-z]+){2,}\b/g, (m) =>
    m.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase())
  for (const [re, rep] of JOINED) out = out.replace(re, rep)
  return out.replace(/\s{2,}/g, ' ').trim()
}

// Round38: 1,000 vs 1000 and "35 percent" vs "35%" are the SAME candidate
// number re-formatted - treating them as new let a false "added a metric"
// focus note stand. Normalize commas + percent word before comparing.
const numbersIn = (t) => new Set(
  ((typeof t === 'string' ? t : '').replace(/,/g, '').replace(/(\d+(?:\.\d+)?)\s*(?:percent|per cent)\b/gi, '$1%')
    .match(/~?\d+(?:\.\d+)?%?/g) || []).map((x) => x.replace('~', '')))

/** Focus/why line honesty: claim must match the actual edit. */
export function honestFocusNote(input) {
  const { focusNote, original, rewritten, addedMetrics, addedKeywords } = input && typeof input === 'object' ? input : {}
  let note = repairJoinedWords(focusNote || '')
  // Round46: ulta claim ("A metric was inserted", "Keywords were added")
  // regex se bach ke jhootha focus note candidate ko jaata tha.
  const claimsMetric = /(?:added|inserted|included)[^.]*\bmetric|\bmetric[^.]*(?:added|inserted|included)/i.test(note)
  const origNums = numbersIn(original)
  const newNums = [...numbersIn(rewritten)].filter((n) => !origNums.has(n))
  const hasAddedMetric = (Array.isArray(addedMetrics) && addedMetrics.length > 0) || newNums.length > 0
  if (claimsMetric && !hasAddedMetric) {
    note = 'Wording tightened from your original bullet; no new metric was added here.'
  }
  const claimsKeyword = /(?:added|inserted|woven|included)[^.]*\bkeyword|\bkeyword[^.]*(?:added|inserted|woven|included)/i.test(note)
  if (claimsKeyword && !(Array.isArray(addedKeywords) && addedKeywords.length > 0)) {
    note = note.replace(/[^.]*keyword[^.]*\.?/i, '').trim() ||
      'Wording tightened from your original bullet.'
  }
  if (/clear, specific, no defects/i.test(note)) {
    note = 'Your original bullet was already specific; the rewrite only tightens wording.'
  }
  return note
}

export default { repairJoinedWords, honestFocusNote }

/**
 * Headline completeness guard (28 Dec live, Alekya): generated headline
 * tooti/truncated aayi thi — mid-word cut, dangling "and/with/for",
 * aadha segment. Repair dictionary-first: har segment complete rakho,
 * dangling tail word/comma/colon hatao, unbalanced bracket wala segment
 * girao, length cap par sirf word-boundary cut. "Open to Work" exact
 * phrase hamesha, cap ke andar.
 */
const DANGLING_TAIL = /\s+(?:and|or|with|for|to|the|a|an|in|on|of|by|using|via|through|across|including|&|\+)$/i
export function repairHeadlineSegment(segment) {
  let s = (typeof segment === 'string' ? segment : '').replace(/\s+/g, ' ').trim()
    .replace(/^[\s|•·,;:–—-]+/, '').replace(/[\s,;:–—-]+$/, '').trim()
  // Unbalanced bracket: "(SQL, Python" -> bracket se pehle wala hissa
  const open = (s.match(/\(/g) || []).length
  const close = (s.match(/\)/g) || []).length
  if (open > close) s = s.slice(0, s.lastIndexOf('(')).replace(/[\s,;:–—-]+$/, '').trim()
  else if (close > open) s = s.replace(/\)+$/, '').trim()
  let prev = ''
  while (s && s !== prev) {
    prev = s
    s = s.replace(DANGLING_TAIL, '').replace(/[\s,;:–—-]+$/, '').trim()
  }
  // Aadha skill list tail: "SQL, Python," upar saaf; "SQL, Pyth" jaisa
  // single lowercase fragment segment pura girao (caller decide karega)
  return s
}
export function isCompleteHeadlineSegment(segment) {
  const s = repairHeadlineSegment(segment)
  if (!s) return false
  if (DANGLING_TAIL.test(s)) return false
  // Ek akela lowercase shabd segment nahi hota (truncation ka nishan),
  // par "dbt"/"SQL" jaise asal tool naam chalenge.
  if (/^[a-z]{2,}$/.test(s) && !/^(dbt|sql|aws|gcp|api|etl|elt|sap|crm|erp|bi|ai|ml|ux|ui|qa|hr)$/.test(s)) return false
  return true
}
export function repairHeadlineText(headline, maxChars = 220) {
  const OTW = 'Open to Work'
  let text = repairJoinedWords(typeof headline === 'string' ? headline : '')
    .replace(/\b(?:not|never|no longer)\s+#?open[\s-]*to[\s-]*work\b/gi, '')
    .replace(/\b(?:not|never|no longer)\s+open for work\b/gi, '')
    .replace(/#?\bopen[\s-]*to[\s-]*work\b/gi, OTW)
    .replace(/\bopen for work\b/gi, OTW)
    .replace(/\s+/g, ' ').trim()
  let segments = text.split(/\s*[|•·]\s*/)
    .map(repairHeadlineSegment)
    .filter((s, i) => s && (i === 0 || isCompleteHeadlineSegment(s) || /\bOpen to Work\b/.test(s)))
  // OTW ko apna segment banao taaki cap-cut use kabhi aadha na kare
  segments = segments.flatMap((s) => {
    if (!/\bOpen to Work\b/.test(s) || s === OTW) return [s]
    const rest = repairHeadlineSegment(s.replace(/\bOpen to Work\b/g, ''))
    return rest ? [rest, OTW] : [OTW]
  }).filter(Boolean)
  if (!segments.some((s) => s === OTW)) segments.push(OTW)
  // Cap: pehle middle segments peeche se girao, phir longest middle ko
  // comma/word boundary par trim, aakhir mein title word-boundary cut.
  while (segments.join(' | ').length > maxChars && segments.length > 2) {
    const excess = segments.join(' | ').length - maxChars
    let trimIdx = -1
    segments.forEach((s, i) => {
      if (i > 0 && s !== OTW && (trimIdx < 0 || s.length > segments[trimIdx].length)) trimIdx = i
    })
    if (trimIdx > 0 && segments[trimIdx].length > excess + 8) {
      const room = segments[trimIdx].length - excess
      const trimmed = repairHeadlineSegment(
        segments[trimIdx].slice(0, room).replace(/,\s*[^,]*$/, '').replace(/\s+\S*$/, ''))
      if (trimmed && isCompleteHeadlineSegment(trimmed)) { segments[trimIdx] = trimmed; continue }
    }
    let dropIdx = segments.length - 1
    if (segments[dropIdx] === OTW) dropIdx -= 1
    if (dropIdx <= 0) break
    segments.splice(dropIdx, 1)
  }
  let out = segments.join(' | ')
  if (out.length > maxChars) {
    const suffix = ` | ${OTW}`
    const head = segments.filter((s) => s !== OTW).join(' | ')
    const room = Math.max(0, maxChars - suffix.length)
    let cut = repairHeadlineSegment(head.slice(0, room).replace(/\s+\S*$/, ''))
    if (!cut) cut = repairHeadlineSegment(head.slice(0, room))
    out = cut ? `${cut}${suffix}` : OTW
  }
  return out
}
