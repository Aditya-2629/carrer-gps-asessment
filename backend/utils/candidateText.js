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
