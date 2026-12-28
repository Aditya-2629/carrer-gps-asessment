// Round68: array/object garbage asal text nahi — string-only guard.
const s68=(v)=>typeof v==='string'?v:''
// Three quality rules — Aditya approved, 27 Dec 2026 IST 03:03.
// Conditions exact, one principle in all three: only what is explicit
// in the candidate's original will be used; we will not invent.
//
// 1. Project label work/personal only when it shows explicitly in
//    the original; internship label only when explicitly mentioned
//    in the original. If it does not show, do not invent a label
//    (guessing intern from date overlap is banned).
// 2. Only our added/suggested weak numbers can be removed; the
//    candidate's original numbers, however weak they look, must not
//    be touched at all — it is risky. (The dropped_number gate already
//    protects original numbers; this module catches our weak
//    suggested ones.)
// 3. Precision/recall in a fraud bullet only when the candidate
//    already wrote BOTH words in the original. If only one is
//    written or none, accuracy stays as it is —
//    for most candidates this rule will not apply at all.

const LABEL_PATTERNS = [
  { kind: 'personal_project', re: /\bpersonal\s+project\b/i, label: 'Personal Project' },
  { kind: 'work_project', re: /\bwork\s+project\b/i, label: 'Work Project' },
  { kind: 'academic_project', re: /\bacademic\s+project\b/i, label: 'Academic Project' },
  { kind: 'internship', re: /\bintern(?:ship)?\b/i, label: 'Internship' },
]

// Original context = bullet + role title + company/project name.
// Only a label that shows in these counts as explicit.
export function explicitLabelsIn(text) {
  const t = s68(text)
  return LABEL_PATTERNS.filter((p) => p.re.test(t)).map((p) => p.kind)
}

export function checkLabelRule({ original = '', originalContext = '', rewritten = '' } = {}) {
  const issues = []
  const origKinds = new Set(explicitLabelsIn(`${s68(original)} ${s68(originalContext)}`))
  for (const p of LABEL_PATTERNS) {
    if (p.re.test(s68(rewritten)) && !origKinds.has(p.kind)) {
      issues.push({
        kind: 'invented_label',
        label: p.label,
        fix: `Remove the "${p.label}" label from this bullet: the candidate's original does not explicitly say it. Never guess personal/work/internship from dates or overlap. Touch nothing else.`,
      })
    }
  }
  return issues
}

// Our added/suggested weak number: tiny percent (<3% result)
// or a small count that shows no impact ("3 customer groups",
// "10+ recommendations" — Claude's examples). The candidate's
// original number is outside this check's scope, always.
const WEAK_COUNT_NOUNS = /\b(groups?|recommendations?|items?|reports?|dashboards?|categories|segments?|clusters?)\b/i
export function weakSuggestedMetrics(addedMetrics = [], rewritten = '') {
  const weak = []
  for (const m of Array.isArray(addedMetrics) ? addedMetrics : []) {
    const s = s68(m)
    const pct = s.match(/(\d+(?:\.\d+)?)\s*%/)
    if (pct && Number(pct[1]) < 3) { weak.push(s); continue }
    const count = s.match(/(\d+(?:\.\d+)?)\s*\+?/)
    if (count && Number(count[1]) <= 10 && WEAK_COUNT_NOUNS.test(`${s} ${s68(rewritten)}`)) {
      // Only if a weak noun is near the number; "3 hours" type
      // time/scale does not count as weak.
      const at = s68(rewritten).indexOf(count[1])
      const window = at >= 0 ? s68(rewritten).slice(at, at + 40) : s
      if (WEAK_COUNT_NOUNS.test(window) || WEAK_COUNT_NOUNS.test(s)) weak.push(s)
    }
  }
  return weak
}

export function checkWeakSuggestedRule({ addedMetrics = [], rewritten = '' } = {}) {
  return weakSuggestedMetrics(addedMetrics, rewritten).map((m) => ({
    kind: 'weak_suggested_metric',
    metric: m,
    fix: `Remove our added weak number "${m}" from this bullet (and from addedMetrics): a tiny suggested count/percent weakens the bullet. Do not touch the candidate's original numbers at all, however weak they look. Touch nothing else.`,
  }))
}

// Fraud precision/recall: only if both words are in the original can
// they appear in the rewritten text. If both are there and the rewritten
// text says only accuracy, review it (the writer should have used both).
export function checkFraudMetricRule({ original = '', rewritten = '' } = {}) {
  const issues = []
  const orig = s68(original)
  const rw = s68(rewritten)
  if (!/\bfraud\b/i.test(`${orig} ${rw}`)) return issues
  const origBoth = /\bprecision\b/i.test(orig) && /\brecall\b/i.test(orig)
  const rwPrecision = /\bprecision\b/i.test(rw)
  const rwRecall = /\brecall\b/i.test(rw)
  if ((rwPrecision || rwRecall) && !origBoth) {
    issues.push({
      kind: 'invented_precision_recall',
      fix: 'Remove precision/recall wording from this fraud bullet: the candidate\'s original does not contain BOTH words, so we do not add them. Keep the candidate\'s own accuracy wording exactly. Touch nothing else.',
    })
  } else if (origBoth && /\baccuracy\b/i.test(rw) && !(rwPrecision && rwRecall)) {
    issues.push({
      kind: 'fraud_metric_wording',
      fix: 'This fraud bullet\'s original already says both precision and recall: use those two words for the model result instead of bare "accuracy", keeping the candidate\'s own numbers. Touch nothing else.',
    })
  }
  return issues
}

export const QUALITY_RULES_WRITER_27DEC = `19. Three quality rules (27 Dec 2026 IST 03:03, Aditya decision — one principle in all three: only what is explicit in the candidate's original will be used, invent nothing): (a) Write the project labels "Personal Project" / "Work Project" / "Academic Project" and the role label "Internship"/"Intern" only when that label shows explicitly in the candidate's original resume (in the project name, role title or bullet). If it does not show in the original, do not add the label — guessing internship/personal from date overlap or a job alongside a degree is banned; that is a prep verify item. If the explicit label is in the original, preserve it. (b) Weak numbers: if our added/suggested numbers are weak (a tiny under-3% result, or a small count like "3 customer groups" / "10+ recommendations" that shows no impact), remove that suggested number itself and keep the strong suggested ones. The candidate's ORIGINAL numbers, however weak or however large they look, must not be touched at all — they are the candidate's numbers and removing them is risky; every original number will be preserved exactly. (c) Write precision/recall in a fraud bullet only when the candidate already wrote BOTH words (precision and recall) in the original; then state the model result in those two words, not bare "accuracy". If only one word is written or none, keep the candidate's accuracy wording as it is and do not invent precision/recall — this rule will not apply to most candidates at all, and that is fine.\n`
