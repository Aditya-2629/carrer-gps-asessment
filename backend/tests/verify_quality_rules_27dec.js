// Teen quality rule tod-phod — Aditya approve 27 Dec 2026 IST 03:03.
// Zero-paid, offline. Har shart ka seedha aur ulta case.
import { checkRewrite } from '../agents/resume/validation/rewriteGuards.js'
import { checkLabelRule, checkWeakSuggestedRule, checkFraudMetricRule } from '../agents/resume/validation/qualityRules27Dec.js'

let pass = 0, total = 0
const t = (name, cond) => { total++; if (cond) pass++; else console.log('FAIL:', name) }
const gate = (bullets) => checkRewrite({ bullets }).issues
const types = (issues) => issues.map((i) => i.type)
const B = (over) => ({ bulletId: 'b1', section: 'projects', company: 'Proj', roleTitle: '', original: '', rewritten: '', addedMetrics: [], addedKeywords: [], ...over })

// ---- Rule 1: label sirf explicit original par ----
// Explicit personal project original mein -> rewritten label theek.
t('explicit personal label ok', checkLabelRule({
  original: 'RAG Chatbot (Personal Project) built with LangChain',
  rewritten: 'Built a RAG chatbot (Personal Project) with LangChain',
}).length === 0)
// No-label original -> personal invent pakda.
t('invented personal label caught', checkLabelRule({
  original: 'RAG Chatbot built with LangChain',
  rewritten: 'Built a RAG chatbot (Personal Project) with LangChain',
}).some((i) => i.kind === 'invented_label'))
// Internship explicit role title mein -> theek.
t('explicit intern role ok', checkLabelRule({
  original: 'Built reports in SQL', originalContext: 'Business Analyst Intern MetLife',
  rewritten: 'Built SQL reports during the internship',
}).length === 0)
// Date overlap wala guess: original mein intern nahi -> pakda.
t('invented intern caught', checkLabelRule({
  original: 'Built reports in SQL during B.Tech years',
  rewritten: 'Built SQL reports as an intern',
}).some((i) => i.kind === 'invented_label'))
// "internal tools" intern nahi hai -> false positive nahi.
t('internal not intern', checkLabelRule({
  original: 'Reviewed documents with internal tools',
  rewritten: 'Reviewed documents with approved internal tools',
}).length === 0)
// Work project explicit -> theek; invent -> pakda.
t('explicit work label ok', checkLabelRule({
  original: 'Migration dashboard (Work Project) for claims team',
  rewritten: 'Built a migration dashboard (Work Project) for the claims team',
}).length === 0)
t('invented work label caught', checkLabelRule({
  original: 'Migration dashboard for claims team',
  rewritten: 'Built a migration dashboard (Work Project) for the claims team',
}).some((i) => i.kind === 'invented_label'))
// Gate wiring: invented label error severity.
t('gate invented_label error', gate([B({
  original: 'Built a chatbot with LangChain for document search',
  rewritten: 'Built a chatbot (Personal Project) with LangChain for document search',
})]).some((i) => i.type === 'invented_label' && i.severity === 'error'))

// ---- Rule 2: kamzor sirf humara added; candidate ka bacha ----
// Humara weak count pakda.
t('our weak count caught', checkWeakSuggestedRule({
  addedMetrics: ['3 customer groups'], rewritten: 'Segmented buyers into 3 customer groups for targeting',
}).length === 1)
t('our weak 10+ recommendations caught', checkWeakSuggestedRule({
  addedMetrics: ['10+ recommendations'], rewritten: 'Delivered 10+ recommendations to the planning team',
}).length === 1)
// Humara tiny percent pakda.
t('our tiny percent caught', checkWeakSuggestedRule({
  addedMetrics: ['2%'], rewritten: 'Improved forecast accuracy by 2%',
}).length === 1)
// Majboot suggested nahi pakda.
t('strong suggested ok', checkWeakSuggestedRule({
  addedMetrics: ['25 hours a month'], rewritten: 'Saved 25 hours a month on reporting',
}).length === 0)
t('strong percent ok', checkWeakSuggestedRule({
  addedMetrics: ['18%'], rewritten: 'Cut inventory holding by 18%',
}).length === 0)
// Candidate ka original weak number: gate use bachata hai
// (dropped_number error), weak check use chhoota nahi.
const candWeakKept = gate([B({
  section: 'experience', company: 'KPIT',
  original: 'Segmented buyers into 3 customer groups and shared 10+ recommendations with planners',
  rewritten: 'Segmented buyers into 3 customer groups and shared 10+ recommendations with planners',
})])
t('candidate weak number kept, no weak flag', !types(candWeakKept).includes('weak_suggested_metric')
  && !types(candWeakKept).includes('dropped_number'))
const candWeakDropped = gate([B({
  section: 'experience', company: 'KPIT',
  original: 'Segmented buyers into 3 customer groups and shared 10+ recommendations with planners',
  rewritten: 'Segmented buyers for targeting and shared recommendations with planners',
})])
t('candidate weak number dropped = error', candWeakDropped.some(
  (i) => i.type === 'dropped_number' && i.severity === 'error'))
// Humara weak gate wiring review severity.
t('gate weak_suggested review', gate([B({
  section: 'experience', company: 'KPIT',
  original: 'Segmented buyers for targeting campaigns',
  rewritten: 'Segmented buyers into 3 customer groups for targeting campaigns',
  addedMetrics: ['3 customer groups'], metricStatus: 'suggested_unverified',
  metricBasis: 'Segmentation scope size for the targeting work described',
})]).some((i) => i.type === 'weak_suggested_metric' && i.severity === 'review'))

// ---- Rule 3: fraud precision/recall dono original mein hon tabhi ----
// Dono original mein, rewritten dono bole -> theek.
t('both words original, both used ok', checkFraudMetricRule({
  original: 'Fraud model reached precision 0.82 and recall 0.74 on claims',
  rewritten: 'Built a fraud model reaching precision 0.82 and recall 0.74 on claims',
}).length === 0)
// Dono original mein, rewritten sirf accuracy -> review.
t('both original, accuracy only review', checkFraudMetricRule({
  original: 'Fraud model reached precision 0.82 and recall 0.74 on claims',
  rewritten: 'Built a fraud model reaching 85% accuracy on claims',
}).some((i) => i.kind === 'fraud_metric_wording'))
// Sirf ek shabd original mein -> precision/recall jodna invent.
t('one word original, adding both caught', checkFraudMetricRule({
  original: 'Fraud model reached precision 0.82 on claims',
  rewritten: 'Built a fraud model reaching precision 0.82 and recall 0.74 on claims',
}).some((i) => i.kind === 'invented_precision_recall'))
// Koi shabd nahi, accuracy original -> accuracy rakho, theek.
t('accuracy original kept ok', checkFraudMetricRule({
  original: 'Fraud detection model reached 85% accuracy on claims data',
  rewritten: 'Built a fraud detection model reaching 85% accuracy on claims data',
}).length === 0)
// Koi shabd nahi, precision/recall invent -> pakda.
t('accuracy original, inventing caught', checkFraudMetricRule({
  original: 'Fraud detection model reached 85% accuracy on claims data',
  rewritten: 'Built a fraud model with strong precision and recall on claims data',
}).some((i) => i.kind === 'invented_precision_recall'))
// Non-fraud bullet par rule lagu nahi.
t('non-fraud bullet untouched', checkFraudMetricRule({
  original: 'Forecast model reached 83% accuracy',
  rewritten: 'Built a forecast model with precision checks and recall of past cycles',
}).length === 0)
// Gate wiring error severity.
t('gate invented_precision_recall error', gate([B({
  section: 'projects', company: 'Fraud Analysis',
  original: 'Analyzed insurance claims fraud patterns reaching 85% accuracy with Python and SQL',
  rewritten: 'Analyzed insurance claims fraud patterns with precision and recall using Python and SQL',
})]).some((i) => i.type === 'invented_precision_recall' && i.severity === 'error'))

// Project-name label gate: explicit wala theek, dusre project
// ka label udhaar nahi chalega.
const projGate = (input, output) => checkRewrite({
  canonicalResume: { projects: input },
  outputSections: { projects: output },
}).issues
t('project explicit label ok', !projGate(
  [{ name: 'RAG Chatbot (Personal Project)' }],
  [{ name: 'RAG Chatbot (Personal Project)' }],
).some((i) => i.type === 'invented_label'))
t('project invented label caught', projGate(
  [{ name: 'Demand Prediction Analysis' }],
  [{ name: 'Demand Prediction Analysis (Personal Project)' }],
).some((i) => i.type === 'invented_label' && i.severity === 'error'))
t('project label not borrowed from sibling', projGate(
  [{ name: 'RAG Chatbot (Personal Project)' }, { name: 'Demand Prediction Analysis' }],
  [{ name: 'RAG Chatbot (Personal Project)' }, { name: 'Demand Prediction Analysis (Personal Project)' }],
).some((i) => i.type === 'invented_label'))

console.log(`quality-rules tod-phod: ${pass}/${total} = ${Math.round(pass / total * 100)}%`)
process.exit(pass === total ? 0 : 1)
