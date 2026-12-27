// Teen quality rule — Aditya approve, 27 Dec 2026 IST 03:03.
// Shartein exact, teeno mein ek hi usool: candidate ke original
// mein jo explicitly hai wahi chalega, hum invent nahi karenge.
//
// 1. Project label work/personal sirf tab jab original mein
//    explicitly dikhe; internship label sirf tab jab original
//    mein explicitly mention ho. Nahi dikhe to label invent
//    mat karo (date overlap dekh kar intern guess karna banned).
// 2. Kamzor number sirf humare added/suggested hat sakte hain;
//    candidate ke original number chahe weak lagein, bilkul
//    mat chhedo — risky hai. (dropped_number gate pehle se
//    original number bachata hai; ye module humare weak
//    suggested ko pakadta hai.)
// 3. Fraud bullet mein precision/recall sirf tab jab candidate
//    ne original mein DONO shabd pehle se likhe hon. Ek hi
//    likha ho ya koi na ho to accuracy waisa hi rahega —
//    zyadatar candidate par ye rule chalega hi nahi.

const LABEL_PATTERNS = [
  { kind: 'personal_project', re: /\bpersonal\s+project\b/i, label: 'Personal Project' },
  { kind: 'work_project', re: /\bwork\s+project\b/i, label: 'Work Project' },
  { kind: 'academic_project', re: /\bacademic\s+project\b/i, label: 'Academic Project' },
  { kind: 'internship', re: /\bintern(?:ship)?\b/i, label: 'Internship' },
]

// Original context = bullet + role title + company/project name.
// Label wahi explicit mana jayega jo inmein dikhe.
export function explicitLabelsIn(text) {
  const t = String(text || '')
  return LABEL_PATTERNS.filter((p) => p.re.test(t)).map((p) => p.kind)
}

export function checkLabelRule({ original = '', originalContext = '', rewritten = '' } = {}) {
  const issues = []
  const origKinds = new Set(explicitLabelsIn(`${original} ${originalContext}`))
  for (const p of LABEL_PATTERNS) {
    if (p.re.test(String(rewritten || '')) && !origKinds.has(p.kind)) {
      issues.push({
        kind: 'invented_label',
        label: p.label,
        fix: `Remove the "${p.label}" label from this bullet: the candidate's original does not explicitly say it. Never guess personal/work/internship from dates or overlap. Touch nothing else.`,
      })
    }
  }
  return issues
}

// Humara added/suggested kamzor number: tiny percent (<3% result)
// ya chhota count jo impact nahi dikhata ("3 customer groups",
// "10+ recommendations" — Claude ke example). Candidate ka
// original number is check ke dayre se bahar hai, hamesha.
const WEAK_COUNT_NOUNS = /\b(groups?|recommendations?|items?|reports?|dashboards?|categories|segments?|clusters?)\b/i
export function weakSuggestedMetrics(addedMetrics = [], rewritten = '') {
  const weak = []
  for (const m of Array.isArray(addedMetrics) ? addedMetrics : []) {
    const s = String(m || '')
    const pct = s.match(/(\d+(?:\.\d+)?)\s*%/)
    if (pct && Number(pct[1]) < 3) { weak.push(s); continue }
    const count = s.match(/(\d+(?:\.\d+)?)\s*\+?/)
    if (count && Number(count[1]) <= 10 && WEAK_COUNT_NOUNS.test(`${s} ${rewritten}`)) {
      // Number ke aas-paas weak noun ho tabhi; "3 hours" type
      // time/scale kamzor nahi mana jayega.
      const at = String(rewritten || '').indexOf(count[1])
      const window = at >= 0 ? String(rewritten).slice(at, at + 40) : s
      if (WEAK_COUNT_NOUNS.test(window) || WEAK_COUNT_NOUNS.test(s)) weak.push(s)
    }
  }
  return weak
}

export function checkWeakSuggestedRule({ addedMetrics = [], rewritten = '' } = {}) {
  return weakSuggestedMetrics(addedMetrics, rewritten).map((m) => ({
    kind: 'weak_suggested_metric',
    metric: m,
    fix: `Remove our added weak number "${m}" from this bullet (and from addedMetrics): a tiny suggested count/percent weakens the bullet. Candidate ke original number bilkul mat chhedo, chahe weak lagein. Touch nothing else.`,
  }))
}

// Fraud precision/recall: dono shabd original mein hon tabhi
// rewritten mein aa sakte hain. Dono hon aur rewritten sirf
// accuracy bole to review (writer ko dono istemaal karne the).
export function checkFraudMetricRule({ original = '', rewritten = '' } = {}) {
  const issues = []
  const orig = String(original || '')
  const rw = String(rewritten || '')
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

export const QUALITY_RULES_WRITER_27DEC = `19. Teen quality rule (27 Dec 2026 IST 03:03, Aditya decision — teeno mein usool ek hai: jo candidate ke original mein explicitly hai wahi chalega, invent kuchh nahi): (a) Project label "Personal Project" / "Work Project" / "Academic Project" aur role label "Internship"/"Intern" sirf tab likho jab candidate ke original resume mein woh label explicitly dikhe (project name, role title ya bullet mein). Original mein nahi dikhta to label mat lagao — date overlap ya degree ke saath job dekh kar internship/personal guess karna banned hai, woh prep verify item hai. Explicit label original mein hai to use preserve karo. (b) Kamzor number: humare added/suggested number kamzor hon (tiny under-3% result, ya "3 customer groups" / "10+ recommendations" jaisa chhota count jo impact nahi dikhata) to woh suggested number hi hata do, majboot suggested rakho. Candidate ke ORIGINAL number chahe weak lagein ya zyada lagein, bilkul mat chhedo — woh candidate ke number hain, hatana risky hai; har original number exact preserve hoga. (c) Fraud bullet mein precision/recall sirf tab likho jab candidate ne original mein DONO shabd (precision aur recall) pehle se likhe hon; tab model result ko unhi do shabdon mein bolo, bare "accuracy" nahi. Sirf ek shabd likha ho ya koi na ho to candidate ki accuracy wording waisi hi rakho, precision/recall invent mat karo — ye rule zyadatar candidate par lagega hi nahi, aur woh theek hai.\n`
