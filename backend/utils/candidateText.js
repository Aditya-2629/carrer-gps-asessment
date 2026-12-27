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
  [/datadriven/gi, 'data-driven'], [/handson/gi, 'hands-on'],
  [/PythonSQLAirflow/g, 'Python, SQL, Airflow'], [/PySparkSQL/g, 'PySpark, SQL'],
  [/Power\/BI/g, 'Power BI'], [/Power\/Query/g, 'Power Query'],
  [/\b(\d+)Mrow\b/g, '$1M-row'],
  [/missingCoreMarketKeywords/g, 'missing market keywords'],
  [/missingCoreSkills/g, 'missing core skills'],
  [/skillsOnlyUnverified/g, 'skills listed only'],
  [/matchedInExperience/g, 'proven in experience'],
]

export function repairJoinedWords(text) {
  let out = String(text ?? '')
  for (const [re, rep] of JOINED) out = out.replace(re, rep)
  out = out.replace(/\b[a-z]+(?:[A-Z][a-z]+){2,}\b/g, (m) =>
    m.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase())
  return out.replace(/\s{2,}/g, ' ').trim()
}

const numbersIn = (t) => new Set((String(t || '').match(/~?\d+(?:\.\d+)?%?/g) || []).map((x) => x.replace('~', '')))

/** Focus/why line honesty: claim must match the actual edit. */
export function honestFocusNote({ focusNote, original, rewritten, addedMetrics, addedKeywords }) {
  let note = repairJoinedWords(focusNote || '')
  const claimsMetric = /added[^.]*metric|metric[^.]*added|inserted[^.]*metric/i.test(note)
  const origNums = numbersIn(original)
  const newNums = [...numbersIn(rewritten)].filter((n) => !origNums.has(n))
  const hasAddedMetric = (Array.isArray(addedMetrics) && addedMetrics.length > 0) || newNums.length > 0
  if (claimsMetric && !hasAddedMetric) {
    note = 'Wording tightened from your original bullet; no new metric was added here.'
  }
  const claimsKeyword = /added[^.]*keyword|inserted[^.]*keyword|woven[^.]*keyword/i.test(note)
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
