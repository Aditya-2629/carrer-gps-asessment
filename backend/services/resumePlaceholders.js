// Candidate-review X placeholders (v12 / H, 23 Dec 2026 IST).
//
// Aditya correction: G had 12 yellow X — the resume looked like a form,
// it was jarring to the eyes. New rule:
//  1. The system itself makes metrics where they are built from the number/
//     scale/frequency given by the candidate (derived arithmetic, e.g.
//     weekly hours -> monthly hours), and a sense-based suggested
//     metric in the default-allow lane (inside the metricLadder cap) is disclosed in the prep
//     document with basis + defence.
//  2. No inline X for baseline/count/period. That becomes a prep-doc
//     verify entry: suggested framing + basis + interview
//     defence; the candidate verifies/adjusts there. The resume
//     bullet stays strong without X (the stated % as it is).
//  3. Inline X only where the fact is known only to the candidate and
//     the bullet would be false/incomplete without it: ERP/system name and
//     dollar disclosure permission. A role-type label is NEVER inline X
//     (v13/I, Aditya: do not put an intern/part-time one anywhere) —
//     degree-overlap stays only in internalFaults (fault/admin level),
//     not on the resume, not in bracket form in the prep doc.
//  4. Hard cap: at most MAX_CANDIDATE_PLACEHOLDERS (4) X
//     in the whole resume. Candidate facts beyond the cap also
//     go into prep-doc verify, not into the resume.
// One fact does not ask for X in two places (ERP name once; in the second
// place plain "ERP" stays; the answer from the prep doc will apply in both places).
// Placeholder wording English only, no digits (in the dollar X too,
// only "$X"), so the % inventory / JD coverage recount does not break.
// Opt-in only: for the candidate-review copy, never for the send-ready
// render. Do not send to an employer unfilled.
export const MAX_CANDIDATE_PLACEHOLDERS = 4

// Inline-X eligible rules only (priority: ERP name > dollar
// disclosure). A role label is not eligible at all. The rest are PREP_VERIFY_RULES.
const INLINE_RULES = [
  {
    id: 'erp_name', priority: 1,
    fault: 'ERP system name (SAP or other) — only candidate knows it',
    pattern: /\bERP\b/,
    // v14/J: droppable shape — if the bracket drops, only "ERP"
    // remains and the sentence stays complete (as-submitted clean).
    replace: 'ERP [name: X]',
    placeholder: '[name: X]',
  },
  {
    id: 'inventory_dollar_disclosure', priority: 3,
    fault: 'dollar size of excess-inventory cut + disclosure permission (client confidentiality)',
    pattern: /(excess inventory by \d+(?:\.\d+)?%)/i,
    replace: '$1 [about $X]',
    placeholder: '[about $X]',
  },
]
const ROLE_PLACEHOLDER_RE = /\s*\[Intern\/Part-time[^\]]*\]/gi

// Baseline/count/period/runtime/impact facts: no inline X,
// prep-doc verify. Every entry has a suggested framing (built by the system
// from the stated number of the candidate), basis and defence —
// the candidate verifies/adjusts before the interview; no form has to be
// filled on the resume.
const PREP_VERIFY_RULES = [
  {
    id: 'accuracy_baseline',
    pattern: /(?:accuracy (?:improved|increased|rose|grew) by (\d+(?:\.\d+)?)%)|(?:(?:improved|increased|raised|lifted|boosted) (?:forecast )?accuracy by (\d+(?:\.\d+)?)%)/i,
    fault: 'baseline behind forecast-accuracy %',
    suggested: (m) => `Keep the stated ${m[1] || m[2]}% in the resume. Suggested defence framing: error metric (MAPE/WAPE) fell by that share — new error = old error x (1 - ${(Number(m[1] || m[2]) / 100).toFixed(2)}).`,
    basis: 'Derived from the candidate-stated % itself; no new number invented for the resume.',
    defence: 'Be ready to name MAPE or WAPE, the before/after values and the period. If the real before/after gives a different %, correct the stated % before sending.',
  },
  {
    id: 'inventory_baseline',
    pattern: /excess inventory by (\d+(?:\.\d+)?)%/i,
    fault: 'baseline/period behind excess-inventory %',
    suggested: (m) => `Keep the stated ${m[1]}% in the resume. Suggested defence framing: excess units/value after = before x (1 - ${(Number(m[1]) / 100).toFixed(2)}), over the period you measured.`,
    basis: 'Derived from the candidate-stated %; dollar size stays an inline disclosure X because confidentiality is a candidate-only call.',
    defence: 'Be ready with before/after excess (units or value), the SKU scope and the period. Omit the dollar figure if it is client-confidential.',
  },
  {
    id: 'discrepancy_count_period',
    pattern: /discrepancies by (\d+(?:\.\d+)?)%/i,
    fault: 'discrepancy count and period behind %',
    suggested: (m) => `Keep the stated ${m[1]}% in the resume. Suggested defence framing: discrepancies per period after = before x (1 - ${(Number(m[1]) / 100).toFixed(2)}).`,
    basis: 'Derived from the candidate-stated %; count/period verified in prep, not as a resume X.',
    defence: 'Be ready with the count unit (rows, records, breaks), before/after per period, and which source systems the tests covered.',
  },
  {
    id: 'error_count_period',
    pattern: /reporting errors by (\d+(?:\.\d+)?)%/i,
    fault: 'reporting-error count, measure and period behind %',
    suggested: (m) => `Keep the stated ${m[1]}% in the resume. Suggested defence framing: reporting errors per period after = before x (1 - ${(Number(m[1]) / 100).toFixed(2)}).`,
    basis: 'Derived from the candidate-stated %; count/period verified in prep, not as a resume X.',
    defence: 'Be ready with what counted as an error, before/after counts and the period.',
  },
  {
    id: 'delivery_before_after',
    pattern: /(?:on-time )?delivery (?:improved by|was) (\d+(?:\.\d+)?)%/i,
    fault: 'on-time delivery before/after, order count and period (relative vs percentage points)',
    suggested: (m) => `Keep the stated ${m[1]}% in the resume. Suggested defence framing: on-time % before -> after across the order volume in that period; state clearly whether the ${m[1]}% is relative or percentage points.`,
    basis: 'Candidate-stated % kept; before/after and order count verified in prep, not as a resume X.',
    defence: 'Be ready with before/after on-time %, number of orders and the period, and why the t-test was the right check.',
  },
  {
    id: 'sql_runtime',
    pattern: /tune slow SQL/i,
    skipIf: /runtime[^.]*\d|\d+\s*(?:min|sec|hours?|s)\b[^.]*\bto\b/i,
    fault: 'SQL tuning runtime before/after',
    suggested: () => 'No runtime number added to the resume (none was given). Suggested prep framing: typical recurring-query runtime before -> after tuning, in minutes/seconds.',
    basis: 'Tuning claim kept qualitative in the resume; inventing a runtime would be a false metric.',
    defence: 'Be ready with one concrete slow query: what made it slow (join, scan, window) and the before/after runtime.',
  },
  {
    id: 'recommendations_impact',
    pattern: /(\d+\+?\s+(?:business\s+)?recommendations)/i,
    fault: 'recommendations adopted count and result (volume is not impact)',
    suggested: (m) => `Keep "${m[1]}" as a scope count in the resume. Suggested prep framing: how many were adopted and what changed after adoption.`,
    basis: 'Scope count is candidate-stated; adoption/result verified in prep, not as a resume X.',
    defence: 'Be ready to name two or three recommendations, who adopted them and what changed.',
  },
]

// A role already labelled in its title needs no role-X.
const ROLE_LABEL_RE =
  /\b(intern|internship|co-?op|cooperative education|part[-\s]?time|full[-\s]?time|contract(?:or)?|trainee|apprentice|working student|werkstudent|work[-\s]?study|graduate (?:research )?assistant|research assistant|teaching assistant|student assistant|freelance|temporary|seasonal)\b/i
const stripBrackets = (t) => String(t || '').replace(/\[[^\]]*\]/g, ' ')

const hasBaseline = (text) =>
  /\d+(?:\.\d+)?\s*%\s*(?:→|->)\s*\d+(?:\.\d+)?\s*%/.test(text) ||
  /\d+(?:\.\d+)?\s*%\s+(?:down\s+|up\s+)?to\s+\d+(?:\.\d+)?\s*%/i.test(text) ||
  /\bfrom\s+\d+(?:\.\d+)?\s*%/i.test(text) ||
  /\bbaseline\b/i.test(text)

const hasNamedSystem = (text) =>
  /\b(SAP|Oracle|NetSuite|Microsoft Dynamics|Dynamics 365|Workday|Infor|Epicor|JD Edwards|PeopleSoft|Kinaxis|Blue Yonder|o9|S\/4HANA)\b/i
    .test(text)

const MONTH_IDX = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7,
  sep: 8, sept: 8, oct: 9, nov: 10, dec: 11, january: 0,
  february: 1, march: 2, april: 3, june: 5, july: 6, august: 7,
  september: 8, october: 9, november: 10, december: 11,
}
function parseRange(dates) {
  const parts = String(dates || '')
    .split(/\s*(?:-|–|—|\bto\b)\s*/i).filter(Boolean)
  const one = (t) => {
    if (/present|current/i.test(String(t))) return 9999 * 12
    const m = String(t).trim().toLowerCase()
      .match(/([a-z]+)\.?\s+(\d{4})/)
    if (m && MONTH_IDX[m[1]] !== undefined) {
      return Number(m[2]) * 12 + MONTH_IDX[m[1]]
    }
    const y = String(t).trim().match(/^(\d{4})$/)
    return y ? Number(y[1]) * 12 : null
  }
  if (!parts.length) return null
  const start = one(parts[0])
  let end = parts.length > 1 ? one(parts[parts.length - 1]) : start
  if (parts.length > 1 && /^\d{4}$/.test(parts[parts.length - 1].trim())) {
    end += 11
  }
  if (start === null || end === null || end < start) return null
  return { start, end }
}

// Derived metrics: from a frequency number given by the candidate, the system
// itself makes a metric (weekly hours -> monthly hours). This is
// arithmetic, not an invented fact; it is disclosed in the prep doc with
// a basis. No result-% is made, so there is no effect on the metric
// cap (RESULT_PERCENT_CAP).
function deriveMetrics(text, location, derived) {
  // v14/J: a weekly->monthly restatement reads as padding (Claude
  // re-review). It is no longer derived; if an old bracket exists, strip it.
  return text.replace(/\s*\(about [\d\u2013-]+ hours a month\)/gi, '')
}

export function injectCandidatePlaceholders(resume) {
  // Round55: experiences 'abc' par crash — trim jaisa hi band.
  const src = resume && typeof resume === 'object' && !Array.isArray(resume) ? resume : {}
  const out = JSON.parse(JSON.stringify(src))
  // Round73: array summary/headline/bullet-text crash ya candidate resume mein passthrough nahi — string-only, asal text salamat
  if (typeof out.summary !== 'string') out.summary = ''
  if (typeof out.headline !== 'string') out.headline = ''
  for (const sec of ['experiences', 'projects', 'education']) {
    out[sec] = (Array.isArray(out[sec]) ? out[sec] : [])
      .filter((e) => e && typeof e === 'object' && !Array.isArray(e))
    for (const e of out[sec]) {
      if (!Array.isArray(e.bullets)) e.bullets = []
      e.bullets = e.bullets.map((b) => typeof b === 'string' ? b : (b && typeof b === 'object' && !Array.isArray(b) ? { ...b, text: typeof b.text === 'string' ? b.text : '' } : ''))
      for (const k of ['company','role','title','dates','duration','school','degree']) if (k in e && typeof e[k] !== 'string') e[k] = ''
    }
  }
  // Wherever an old role placeholder is (role/bullet/summary) — remove it.
  const stripRole = (v) => {
    if (typeof v === 'string') return v.replace(ROLE_PLACEHOLDER_RE, '').replace(/\s{2,}/g, ' ').trim()
    if (Array.isArray(v)) return v.map(stripRole)
    if (v && typeof v === 'object') {
      for (const k of Object.keys(v)) v[k] = stripRole(v[k])
      return v
    }
    return v
  }
  stripRole(out)
  // v14/J idempotency: remove the old guidance dollar placeholder;
  // a clean [about $X] will apply only once (guidance in the prep doc).
  const stripOldDollar = (v) => {
    if (typeof v === 'string') return v.replace(/\s*\[about \$X,[^\]]*\]/gi, '')
      .replace(/\[ERP name\]/gi, 'ERP')
    if (Array.isArray(v)) return v.map(stripOldDollar)
    if (v && typeof v === 'object') {
      for (const k of Object.keys(v)) v[k] = stripOldDollar(v[k])
      return v
    }
    return v
  }
  stripOldDollar(out)
  const placeholders = []
  const prepVerify = []
  // Writer-injected X overflow (pre-final fault-injection B): if the writer itself
  // filled 14-16 [X ...], the draft cap did not apply at all — the cap counted
  // only the X placed by the system. Now X already present also count in the cap:
  // in document order the first
  // MAX_CANDIDATE_PLACEHOLDERS remain, the rest are gracefully stripped (the clean
  // way, sentence complete) + a prep verify note. The new X of the system
  // will also apply inside the total cap (pass 2 below).
  let existingXKept = 0
  let existingXStripped = 0
  const capExistingX = (text) => {
    if (typeof text !== 'string' || !text.includes('[')) return text
    return text.replace(/\s*\[[^\]]*(?:\bX\b|disclosable)[^\]]*\]/gi, (m) => {
      if (existingXKept < MAX_CANDIDATE_PLACEHOLDERS) {
        existingXKept++
        return m
      }
      existingXStripped++
      return ''
    }).replace(/\s{2,}/g, ' ').replace(/\s+([.;,])/g, '$1').trim()
  }
  if (typeof out.summary === 'string') out.summary = capExistingX(out.summary)
  if (typeof out.headline === 'string') out.headline = capExistingX(out.headline)
  for (const exp of out.experiences || []) {
    exp.bullets = (exp.bullets || []).map((b) =>
      typeof b === 'string' ? capExistingX(b)
        : (b && typeof b.text === 'string' ? { ...b, text: capExistingX(b.text) } : b))
  }
  for (const proj of out.projects || []) {
    proj.bullets = (proj.bullets || []).map((b) =>
      typeof b === 'string' ? capExistingX(b)
        : (b && typeof b.text === 'string' ? { ...b, text: capExistingX(b.text) } : b))
  }
  if (existingXStripped > 0) {
    prepVerify.push({
      id: 'writer_x_overflow_prep_only',
      fault: 'the writer output had X placeholders above the cap',
      location: 'summary/bullets',
      suggestedMetric: `Only the first ${MAX_CANDIDATE_PLACEHOLDERS} X remain in the draft, ${existingXStripped} extra X were gracefully removed (the sentence was kept complete). Verify the remaining facts in the prep document; the resume does not become a form.`,
      basis: `Inline X hard cap is ${MAX_CANDIDATE_PLACEHOLDERS}; the same cap applies to X filled by the writer.`,
      defence: 'Keep the real number ready for every remaining X; keep the removed facts ready to say in the interview.',
      status: 'suggested_verify_in_prep_doc',
    })
  }
  const derivedMetrics = []
  const internalFaults = []
  const experiences = out.experiences || []
  const degreeRanges = (out.education || [])
    .map((e) => parseRange(e.dates || e.duration || ''))
    .filter(Boolean)

  // Pass 1: prep-verify scan + derived metrics (text strong,
  // no X). Collect inline-X candidates, do not apply yet —
  // the cap will decide by priority.
  const inlineCandidates = []
  // Idempotency / same-fact-once: if [ERP name] is already in the resume,
  // a new X will not apply on the second plain ERP mention.
  const erpAlreadyMarked = /\[ERP name\]|ERP \[name: X\]/.test(JSON.stringify(out))
  const prepSeen = new Set()
  experiences.forEach((exp, expIdx) => {
    const isCurrent = /present/i.test(`${exp.duration || exp.dates || ''}`)
    const roleRange = parseRange(exp.duration || exp.dates || '')
    const overlapsDegree = degreeRanges.length && roleRange
      ? degreeRanges.some((d) =>
        Math.min(roleRange.end, d.end) -
          Math.max(roleRange.start, d.start) + 1 >= 2)
      : null
    // v13/I: no role-type placeholder anywhere in the resume. If an old
    // placeholder is in the input, remove it; note degree-overlap only at
    // internal fault/admin level.
    if (exp.role) exp.role = String(exp.role).replace(ROLE_PLACEHOLDER_RE, '').trim()
    if (!isCurrent && exp.role &&
      !ROLE_LABEL_RE.test(stripBrackets(exp.role)) &&
      overlapsDegree !== false) {
      internalFaults.push({
        id: `role_type_${expIdx + 1}`,
        type: 'degree_overlap_role_type_unlabelled',
        location: `${exp.company || ''} role line`,
        detail: 'Role dates overlap a degree and title carries no employment-type label. Internal/admin note only — no label is stamped on the candidate resume or prep document.',
        visibility: 'internal_admin_only',
      })
    }
    exp.bullets = (exp.bullets || []).map((b, bIdx) => {
      let text = typeof b === 'string' ? b : (b?.text || '')
      const location = `${exp.company || ''} bullet`
      text = deriveMetrics(text, location, derivedMetrics)
      for (const rule of PREP_VERIFY_RULES) {
        if (prepSeen.has(rule.id)) continue
        if (rule.skipIf && rule.skipIf.test(text)) continue
        if (rule.id === 'accuracy_baseline' && hasBaseline(text)) continue
        const m = text.match(rule.pattern)
        if (m) {
          prepSeen.add(rule.id)
          prepVerify.push({
            id: rule.id, fault: rule.fault, location,
            suggestedMetric: rule.suggested(m),
            basis: rule.basis, defence: rule.defence,
            status: 'suggested_verify_in_prep_doc',
          })
        }
      }
      for (const rule of INLINE_RULES) {
        if (text.includes(rule.placeholder)) continue
        if (rule.id === 'erp_name' && (hasNamedSystem(text) || erpAlreadyMarked)) continue
        if (!rule.pattern.test(text)) continue
        inlineCandidates.push({
          id: rule.id, priority: rule.priority,
          order: inlineCandidates.length,
          fault: rule.fault, placeholder: rule.placeholder, location,
          apply: () => {
            const cur = typeof exp.bullets[bIdx] === 'string'
              ? exp.bullets[bIdx] : (exp.bullets[bIdx]?.text || '')
            const next = cur.replace(rule.pattern, rule.replace)
            exp.bullets[bIdx] = typeof exp.bullets[bIdx] === 'string'
              ? next : { ...exp.bullets[bIdx], text: next }
          },
        })
      }
      return typeof b === 'string' ? text : { ...b, text }
    })
  })

  // Project dataset/result: no inline X, prep verify.
  for (const proj of out.projects || []) {
    const bullets = proj.bullets || []
    const projText = bullets
      .map((b) => (typeof b === 'string' ? b : (b?.text || ''))).join(' ')
    const isModelProject = /\b(models?|trained|training|forecast|prediction|regression|classification)\b/i
      .test(`${proj.title || ''} ${projText}`)
    const hasSizeOrResult = /\d[\d,.]*\s*(?:%|rows?|records?|skus?|orders?|users?|k\b|m\b)/i
      .test(projText) || /\b(?:accuracy|rmse|mae|mape|wape|auc|f1)\b[^.]*\d/i.test(projText)
    if (!isModelProject || hasSizeOrResult || prepSeen.has('project_dataset_result')) continue
    prepSeen.add('project_dataset_result')
    prepVerify.push({
      id: 'project_dataset_result',
      fault: 'project dataset size, metric and result',
      location: `${proj.title || 'project'} bullet`,
      suggestedMetric: 'No dataset/result number added to the resume (none was given). Suggested prep framing: dataset size + period, and the model metric (e.g. MAPE/RMSE) versus a simple baseline.',
      basis: 'Project claim kept qualitative in the resume; invented dataset size or accuracy would be a false metric.',
      defence: 'Be ready with dataset size, period, features used and how the model beat a naive baseline.',
      status: 'suggested_verify_in_prep_doc',
    })
  }

  // Candidate-fact prep verify (Sanjana retest 6.5/10): the system will not
  // invent these facts — current-role result/scale,
  // % baseline, turnaround number, timeline gap. On the resume,
  // no label/X, only the prep doc verify list.
  {
    const addPrep = (id, fault, location, suggestedMetric, defence) => {
      if (prepSeen.has(id)) return
      prepSeen.add(id)
      prepVerify.push({ id, fault, location, suggestedMetric,
        basis: 'This is the own fact of the candidate; the system invented no number/result in the resume.',
        defence, status: 'suggested_verify_in_prep_doc' })
    }
    const cur = experiences.find((e) => /present/i.test(`${e.duration || e.dates || ''}`)) || experiences[0]
    if (cur) {
      const curText = (cur.bullets || []).map((b) => typeof b === 'string' ? b : (b?.text || '')).join(' ')
      const hasResult = /\d+(?:\.\d+)?\s*%|\$\d|\d[\d,.]*\+?\s+(?:users|members|claims|records|rows|reports|dashboards|hours|teams|clients)\b/i.test(curText)
      if (!hasResult) {
        addPrep('current_role_results',
          'current role shows duties, no outcome/result',
          `${cur.company || ''} bullet`,
          'No result was invented in the resume. Prepare in prep: 2-3 real outcomes of the current role — what insight came, in which decision it was used, what changed.',
          'In the interview, one concrete outcome on every current-role bullet: decision, stakeholder, effect. Add a number to the resume only if it is true.')
        addPrep('current_role_scale',
          'current role scale missing (members/claims volume/users)',
          `${cur.company || ''} bullet`,
          'Scale was not invented. Write the real scale in prep: members, claim volume, report users, data size — whatever is true.',
          'Scale will be asked; without a number the work looks small. Remember the real volume; do not make an estimate into a fact.')
      }
    }
    // Every % whose baseline is not in the bullet and which a specific rule has
    // not already covered (95/15/20 type).
    for (const exp of experiences) {
      for (const b of exp.bullets || []) {
        const text = typeof b === 'string' ? b : (b?.text || '')
        for (const m of text.matchAll(/(\d+(?:\.\d+)?)%/g)) {
          if (hasBaseline(text)) continue
          if (/accuracy (?:improved|increased)|excess inventory|discrepancies by|reporting errors by|delivery (?:improved|was)/i.test(text)) continue
          addPrep(`percent_baseline_${m[1].replace('.', '_')}`,
            `baseline/before-after behind ${m[1]}% claim`,
            `${exp.company || ''} bullet`,
            `The stated ${m[1]}% stays in the resume. Prepare the before/after, the definition of the measure and the period in prep.`,
            `What ${m[1]}% means: what was measured, how much it was before, how much after, in how much time, how much was your part.`)
        }
        if (/reducing[^.]*turnaround time/i.test(text) && !/\d/.test(text)) {
          addPrep('turnaround_quantification',
            'report turnaround reduction unquantified',
            `${exp.company || ''} bullet`,
            'No turnaround number was invented. Prepare the real before/after time (hours/days) in prep.',
            'From how much time to how much, and how — without this number the claim becomes weak.')
        }
      }
    }
    // Abstract efficiency % (Sahil retest 7.5/10: "decision-making
    // efficiency by 22%" — what changed is not clear). On top of the baseline entry,
    // the definition is also a candidate fact; the system will not invent
    // the meaning, the number stays in the resume.
    for (const exp of experiences) {
      for (const b of exp.bullets || []) {
        const text = typeof b === 'string' ? b : (b?.text || '')
        const m = text.match(/\b(decision-making|reporting|operational|process|workflow|team)\s+efficiency\s+by\s+(?:approximately\s+)?(\d+(?:\.\d+)?)%/i)
        if (m) {
          addPrep(`abstract_efficiency_${m[2].replace('.', '_')}`,
            `abstract "${m[1]} efficiency by ${m[2]}%" claim: what changed is undefined`,
            `${exp.company || ''} bullet`,
            `The ${m[2]}% stays in the resume, no definition was invented. Prepare in prep: what efficiency meant (report-making time, manual steps, decision cycle), how much it was before, how much after.`,
            `A recruiter will ask what ${m[2]}% efficiency means exactly, what changed; without a concrete before/after this number looks abstract.`)
        }
      }
    }
    // Model accuracy without precision/recall/AUC (Sahil 8/10:
    // fraud model "~85% accuracy" — fraud is rare, accuracy alone
    // misleads). The number belongs to the candidate,
    // the system will not invent another metric; prep verify.
    for (const proj of out.projects || []) {
      const pText = (proj.bullets || [])
        .map((b) => typeof b === 'string' ? b : (b?.text || '')).join(' ')
      if (/~?\d+(?:\.\d+)?%\s*accuracy|accuracy[^.]*\d+(?:\.\d+)?%/i.test(pText) &&
          !/\b(precision|recall|auc|f1)\b/i.test(pText)) {
        addPrep('model_accuracy_metric',
          'model accuracy claim without precision/recall/AUC',
          `${proj.title || 'project'} bullet`,
          'Accuracy stays in the resume. If precision, recall or AUC was really calculated, keep it ready in prep and add that same one to the resume; if it was not calculated, do not invent it, state the class balance and baseline.',
          'On imbalanced data accuracy misleads; the interviewer will ask precision/recall/AUC and the positive-class rate.')
      }
      // Dashboard project vague: dataset name/size, one
      // finding, link — all three are candidate facts (Sahil 8/10).
      if (/dashboard/i.test(`${proj.title || ''} ${pText}`) &&
          !proj.link && !proj.url &&
          !/https?:|github|tableau public/i.test(pText)) {
        addPrep('dashboard_project_evidence',
          'dashboard project: dataset name/size, one finding and link missing',
          `${proj.title || 'project'}`,
          'No dataset/finding/link was invented in the resume. Prepare in prep: the dataset name and size, one concrete finding, and a GitHub/portfolio link if there is one.',
          'Without a dataset/finding the project looks like coursework; one real finding and a link make it proof.')
      }
    }
    // Certification issuers missing (Sahil 8/10): a course title
    // alone is weak; the issuer is a candidate fact.
    const certs = (out.certifications || [])
      .map((c) => typeof c === 'string' ? c : (c?.name || c?.title || '')).filter(Boolean)
    if (certs.length && certs.every((c) =>
        !/\b(issuer|issued by|aws|microsoft|google|pmi|iiba|ecba|ccba|coursera|udemy|linkedin learning|datacamp|pluralsight)\b/i.test(c))) {
      addPrep('certification_issuers',
        'certifications listed without issuers',
        'Certifications section',
        `No issuer was invented. Keep the real issuer of every certification ready in prep (${certs.join('; ')}); if it is a recognized credential (like ECBA/CCBA), keep that one in front.`,
        'Without an issuer a certification looks like a course title; the interviewer will ask who gave it and when.')
    }
    // Domain line-of-business / platform / code-set confirm
    // (Sahil baseline-ignore 7.5/10): whether MetLife was health or not,
    // the claims platform name, whether a code-set like ICD-10/CPT was really
    // used or not — all three are candidate facts; the system
    // will not invent them in the resume. HEDIS/Star/Risk proof
    // is already in the claimed_skill_proof grouped entry.
    {
      const allBulletText = experiences
        .flatMap((e) => (e.bullets || []).map((b) =>
          typeof b === 'string' ? b : (b?.text || ''))).join(' ')
      const healthcareResume = /\b(medicaid|medicare|claims adjudication|prior authorization|hedis)\b/i
        .test(`${out.summary || ''} ${allBulletText}`)
      if (healthcareResume) {
        for (const exp of experiences) {
          const roleText = (exp.bullets || []).map((b) =>
            typeof b === 'string' ? b : (b?.text || '')).join(' ')
          const insuranceOnly = /\b(policyholder|underwriting|actuarial|renewal|churn|premium)\b/i.test(roleText) &&
            !/\b(medicaid|medicare|health|medical|clinical|patient|eligibility|prior authorization)\b/i.test(roleText)
          if (insuranceOnly) {
            addPrep(`line_of_business_${String(exp.company || 'role').toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
              `${exp.company || 'role'} line of business unclear (health, dental or other insurance)`,
              `${exp.company || ''} bullet`,
              'No line of business was invented in the resume. If this role was health/dental, confirm in prep and add the true domain word to the bullet; if it was not, keep the domain-years claim in the summary exactly as the system kept it (total years separate, domain separate).',
              'A recruiter will ask whether this work was health insurance or another line; keep the true answer ready, do not state the domain smaller or bigger.')
          }
        }
        if (/\b(claims|adjudication)\b/i.test(allBulletText) &&
            !/\b(facets|qnxt|healthedge|health edge|amysis|triZetto|trizetto|claimsx|sap|oracle health|epic|cerner)\b/i.test(allBulletText)) {
          addPrep('claims_platform_confirm',
            'claims platform/system name missing from bullets',
            'Work Experience bullet',
            'No platform name was invented. Confirm in prep the claims platform you really worked on (Facets, QNXT, HealthEdge or whatever is true); add it to the bullet only if it is true.',
            'A healthcare BA will certainly be asked the platform name; without a name, domain depth looks weak.')
        }
        if (!/\b(icd-?10|cpt|hcpcs|drg)\b/i.test(allBulletText)) {
          addPrep('code_sets_confirm',
            'code sets (ICD-10/CPT/HCPCS/DRG) not shown in bullets',
            'Work Experience bullet',
            'No code-set use was invented. If you really worked with ICD-10/CPT/HCPCS/DRG, prepare one example in prep and only then add it to the resume; if you did not, do not add it.',
            'In a claims role a code-set question will come; say only what you really did.')
        }
      }
    }
    // Timeline gap: 6+ months between two roles, not covered by a degree.
    const roleRanges = experiences
      .map((e) => ({ e, r: parseRange(e.duration || e.dates || '') }))
      .filter((x) => x.r).sort((a, b) => a.r.start - b.r.start)
    for (let i = 1; i < roleRanges.length; i++) {
      const prev = roleRanges[i - 1], next = roleRanges[i]
      const gap = next.r.start - prev.r.end - 1
      if (gap < 6) continue
      const covered = degreeRanges.some((d) => Math.min(d.end, next.r.start) - Math.max(d.start, prev.r.end) >= gap / 2)
      if (covered) continue
      addPrep('timeline_gap',
        `employment timeline gap of about ${gap} months between ${prev.e.company || 'previous role'} and ${next.e.company || 'next role'}`,
        'Work Experience dates',
        'No label/explanation was stamped on the resume. Keep the true reason for the gap ready in one line in prep.',
        'A question on the gap is certain; give a calm, true, short answer — study, family, visa, job search, whatever is true.')
    }
  }


    // Anchored-outcome flag gate (five-critic, 23 Dec 2026 IST):
    // the flag is only in prep verify; no resume rewrite is invented.
    // Three checks: (a) current-role anchored rate below the older
    // role, (b) % without an anchor, (c) repeated
    // verb-object-tool without progression. Ordering strongest
    // first is already in polish (bulletStrength); here
    // there is only a flag.
    {
      const addPrep = (id, fault, location, suggestedMetric, defence) => {
        if (prepSeen.has(id)) return
        prepSeen.add(id)
        prepVerify.push({ id, fault, location, suggestedMetric,
          basis: 'This is the own fact of the candidate; the system invented no number/result in the resume.',
          defence, status: 'suggested_verify_in_prep_doc' })
      }
      const bulletTextOf = (b) => (typeof b === 'string' ? b : (b?.text || ''))
      // Anchor = baseline / scale / count / period / dollar in the same bullet
      // with the %. A hedge (approximately) is not an
      // anchor.
      const hasAnchor = (text) =>
        hasBaseline(text) ||
        /\b\d[\d,]*\+?\s+(?:users|employees|customers|members|patients|records|rows|pages|SKUs|orders|claims|reports|dashboards|hours|days|weeks|teams|clients|releases|scenarios|defects|warehouses|stores|transactions)\b/i.test(text) ||
        /\$[\d,.]+[MK]?\+?/.test(text) ||
        /\b(?:per|each|every)\s+(?:month|week|day|quarter|year)\b|\bmonthly\b|\bweekly\b|\bover\s+\d+\s+(?:months|weeks|quarters|years)\b/i.test(text) ||
        /\b(?:across|for|of)\s+\d[\d,]*\+?\b/.test(text)
      // Anchored-outcome rate = bullets with metric/scale / total
      // bullets, per role. Counting only % bullets missed a Sanjana-like
      // case: no % at all in the current role, 95/20/15% outcomes in the older
      // one — recent proof is weak,
      // a flag should be made. The strictness of the % anchor is in separate check (b).
      // (See below.)
      const outcomeRe = /\d+(?:\.\d+)?%|\$[\d,.]+[MK]?\+?|\b\d[\d,]*\+?\s+(?:users|employees|customers|members|patients|records|rows|pages|SKUs|orders|claims|reports|dashboards|hours|days|weeks|teams|clients|releases|scenarios|defects|warehouses|stores|transactions|queries|updates)\b/i
      const roleStats = experiences.map((exp) => {
        const bullets = (exp.bullets || []).map(bulletTextOf).filter(Boolean)
        const anchored = bullets.filter((t) => outcomeRe.test(t)).length
        return { exp, bullets, anchored,
          rate: bullets.length ? anchored / bullets.length : null }
      })
      const curStats = roleStats.find((r) =>
        /present/i.test(`${r.exp.duration || r.exp.dates || ''}`)) || roleStats[0]
      const olderStats = roleStats.filter((r) => r !== curStats && r.rate !== null)
      // (a) Current anchored rate below the older best rate.
      if (curStats && olderStats.length && curStats.bullets.length >= 3) {
        const olderBest = Math.max(...olderStats.map((r) => r.rate))
        const curRate = curStats.rate === null ? 0 : curStats.rate
        const olderAnchored = olderStats.reduce((a, r) => a + r.anchored, 0)
        if (olderAnchored >= 2 && curRate < olderBest) {
          addPrep('anchored_rate_current_below_older',
            `current role anchored-outcome rate (${curStats.anchored}/${curStats.bullets.length} bullets with metric/scale) is below the older role (best older rate ${Math.round(olderBest * 100)}%)`,
            `${curStats.exp.company || ''} bullet`,
            'No anchor was invented in the resume. Prepare baseline/scale/period for every % of the current role in prep; anchored proof like the older role is needed in the current one too, otherwise a recruiter feels the recent work is weak.',
            'The recent role is read first; a % without an anchor there raises the most questions.')
        }
      }
      // (b) % without an anchor: one grouped entry, counting all %.
      const unanchored = []
      for (const exp of experiences) {
        for (const b of exp.bullets || []) {
          const text = bulletTextOf(b)
          if (hasAnchor(text)) continue
          for (const m of text.matchAll(/(\d+(?:\.\d+)?)%/g)) {
            unanchored.push(`${m[1]}% (${exp.company || exp.role || 'role'})`)
          }
        }
      }
      if (unanchored.length) {
        addPrep('anchored_percent_without_anchor',
          `% claims without an anchor (no baseline/scale/period in the same bullet): ${unanchored.join(', ')}`,
          'Work Experience bullet',
          'Every % stays in the resume, no anchor was invented. Prepare before/after, denominator/scale and period for each one in prep; if a true anchor is found, add that same one to the bullet.',
          'A % without an anchor is caught first in the interview: on how much, from when to when, how much it was before.')
      }
      // (c) Repeated verb-object-tool without progression: the same
      // leading verb + object/tool signature in 3+ bullets, 2+ roles,
      // and no progression like scale/metric/leadership/
      // a new tool in the recent bullet.
      const HEAD_NOUNS = ['dashboards', 'dashboard', 'data', 'reports',
        'reporting', 'requirements', 'claims', 'pipelines', 'models',
        'test cases', 'test scenarios', 'specifications', 'queries']
      const TOOLS_SIG = ['Power BI', 'Tableau', 'SQL', 'Python', 'Excel',
        'Snowflake', 'dbt', 'Airflow', 'AWS', 'Azure', 'React', 'Node.js']
      const verbLemma = (text) => {
        // Stem: analyze/analyzed -> analyz, validate/validated
        // -> validat, develop/developed -> develop. Without stemming,
        // the Analyze/Analyzed signature of Sanjana split into two parts
        // and the repeated flag was missed.
        const first = (String(text).trim().match(/^[A-Za-z]+/) || [''])[0].toLowerCase()
        return first.replace(/ied$/, 'y').replace(/(ing|ed|d|e)$/, '')
      }
      const signatures = new Map()
      experiences.forEach((exp, expIdx) => {
        for (const b of exp.bullets || []) {
          const text = bulletTextOf(b)
          const noun = HEAD_NOUNS.find((n) =>
            new RegExp(`\\b${n}\\b`, 'i').test(text))
          const tool = TOOLS_SIG.find((t) =>
            new RegExp(`(?<![A-Za-z])${t.replace('.', '\\.')}(?![A-Za-z])`, 'i').test(text))
          if (!noun && !tool) continue
          const sig = `${verbLemma(text)} + ${noun || tool}`
          if (!signatures.has(sig)) signatures.set(sig, [])
          signatures.get(sig).push({ exp, expIdx, text })
        }
      })
      let repeatedFlags = 0
      for (const [sig, hits] of signatures) {
        if (repeatedFlags >= 3) break
        const roles = new Set(hits.map((h) => h.expIdx))
        if (hits.length < 3 || roles.size < 2) continue
        const recentHit = hits.reduce((a, h) => (h.expIdx < a.expIdx ? h : a))
        const oldestHit = hits.reduce((a, h) => (h.expIdx > a.expIdx ? h : a))
        const progression = /\d+(?:\.\d+)?%|\$[\d,.]+|\b\d[\d,]*\+?\s+(?:users|records|rows|pages|SKUs|orders|claims|reports|dashboards|hours|clients)\b/i.test(recentHit.text) ||
          /\b(led|lead|owned|own|architected|designed|mentored|senior)\b/i.test(recentHit.text) ||
          TOOLS_SIG.filter((t) => recentHit.text.includes(t)).length >
            TOOLS_SIG.filter((t) => oldestHit.text.includes(t)).length
        if (progression) continue
        repeatedFlags++
        addPrep(`repeated_verb_object_${sig.replace(/[^a-z0-9]+/gi, '_').toLowerCase()}`,
          `repeated verb-object-tool without progression: "${sig}" in ${hits.length} bullets, ${roles.size} roles (${[...roles].map((i) => experiences[i].company || experiences[i].role).join(', ')})`,
          'Work Experience bullet',
          'No resume rewrite was invented. Prepare in prep how this work in the recent role is bigger/deeper than in the older one — scale, ownership, the hard part; if a true difference is found, add that same one to the recent bullet.',
          'If the same kind of work shows in every role without growth, a recruiter does not see growth; the recent one should be the strongest.')
      }
    }

  // Guard change (Aditya, 23 Dec 2026 IST): a candidate-claimed
  // skill stays in the skills wall even without bullet proof
  // (search gate USP). The shortage of proof goes here into the prep-doc verify list
  // — one grouped entry, nothing drops from the resume.
  {
    const corpus = [
      out.summary || '',
      ...experiences.flatMap((e) => (e.bullets || [])
        .map((b) => (typeof b === 'string' ? b : (b?.text || '')))),
      ...(out.projects || []).flatMap((p) => [
        p.title || '', p.techStack || '',
        ...(p.bullets || []).map((b) => (typeof b === 'string' ? b : (b?.text || ''))),
      ]),
    ].join(' ').toLowerCase()
    const unsupported = []
    const seenSkill = new Set()
    for (const sk of out.skills || []) {
      const name = typeof sk === 'string' ? sk : (sk?.name || '')
      const base = name.replace(/\s*\(.*\)\s*$/, '').trim()
      if (!base || seenSkill.has(base.toLowerCase())) continue
      seenSkill.add(base.toLowerCase())
      if (!corpus.includes(base.toLowerCase())) unsupported.push(base)
    }
    if (unsupported.length) {
      prepVerify.push({
        id: 'claimed_skill_proof',
        fault: 'claimed skills with no bullet/summary/project evidence in the resume',
        location: 'Technical Skills wall',
        suggestedMetric: `They stay in the skills wall (search gate): ${unsupported.join(', ')}. Keep one real work example ready for each one; remove yourself, before sending, any skill you did not really use.`,
        basis: 'The candidate claimed these themselves; the system added no skill. Having no bullet proof is not a reason to drop a skill (guard change, 23 Dec 2026).',
        defence: 'In the interview, one concrete example for every claimed skill: where, in what work, what result. If there is no example, remove the skill from the resume.',
        status: 'suggested_verify_in_prep_doc',
        skills: unsupported,
      })
    }
  }

  // Pass 2: hard cap. Apply X in priority order; the same rule
  // (the same fact) gets no X twice. Those beyond cap/rule go into prep
  // verify — the resume does not become a form.
  const sorted = [...inlineCandidates]
    .sort((a, b) => a.priority - b.priority || a.order - b.order)
  const appliedRuleIds = new Set()
  for (const cand of sorted) {
    const ruleKey = cand.id.startsWith('role_type') ? cand.id : cand.id
    if (appliedRuleIds.has(ruleKey) ||
      placeholders.length + existingXKept >= MAX_CANDIDATE_PLACEHOLDERS) {
      prepVerify.push({
        id: `${cand.id}_prep_only`, fault: cand.fault,
        location: cand.location,
        suggestedMetric: 'No inline X (placeholder cap / same fact already marked once). Verify in prep document; update the resume only if the fact changes the claim.',
        basis: `Inline X hard cap is ${MAX_CANDIDATE_PLACEHOLDERS}; this fact is candidate-only but lower priority than the marked ones.`,
        defence: 'Be ready to state this fact in the interview even though the resume does not mark it.',
        status: 'suggested_verify_in_prep_doc',
      })
      continue
    }
    cand.apply()
    appliedRuleIds.add(ruleKey)
    placeholders.push({
      id: cand.id, fault: cand.fault,
      placeholder: cand.placeholder, location: cand.location,
    })
  }

  return {
    resume: out, placeholders, prepVerify, derivedMetrics, internalFaults,
    placeholderCap: MAX_CANDIDATE_PLACEHOLDERS,
  }
}

export const PLACEHOLDER_RE =
  /\[[^\]]*(?:\bX\b|ERP name|Intern\/Part-time|disclosable)[^\]]*\]/g

export default injectCandidatePlaceholders

// v15/K: TWO-version rule (Claude prompt-test of J: 5/10 as
// submitted — X in the first two bullets collapses the impression;
// catching this error is exactly the job of a data analyst).
//  (1) DRAFT: the injectCandidatePlaceholders one, X yellow
//      highlighted, for the candidate to fill.
//  (2) CLEAN SEND version: not even one visible X/bracket placeholder.
//      The dollar clause dropped, ERP only "ERP" (client
//      ERP context in the prep doc), every sentence complete.
// Clean is the default PDF for sending/testing.
export function renderCleanResume(resume) {
  const out = JSON.parse(JSON.stringify(
    resume && typeof resume === 'object' && !Array.isArray(resume) ? resume : {}))
  // Round73: clean send version mein array summary/bullet-text passthrough nahi (zero-X lane)
  if (typeof out.summary !== 'string') out.summary = ''
  if (typeof out.headline !== 'string') out.headline = ''
  for (const sec of ['experiences','projects','education','roles']) { // Round76: roles section array bullet passthrough nahi
    out[sec] = (Array.isArray(out[sec]) ? out[sec] : []).filter((e) => e && typeof e === 'object' && !Array.isArray(e))
    for (const e of out[sec]) {
      e.bullets = (Array.isArray(e.bullets) ? e.bullets : []).map((b) => typeof b === 'string' ? b : (b && typeof b === 'object' && !Array.isArray(b) ? { ...b, text: typeof b.text === 'string' ? b.text : '' } : ''))
      for (const k of ['company','role','title','dates','duration','school','degree']) if (k in e && typeof e[k] !== 'string') e[k] = ''
    }
  }
  const clean = (v) => {
    if (typeof v === 'string') {
      return v
        .replace(/\s*\[about \$X[^\]]*\]/gi, '')
        .replace(/\bERP\s*\[name:\s*X\]/gi, 'ERP')
        .replace(/\[ERP name\]/gi, 'ERP')
        .replace(/\s*\[[^\]]*(?:\bX\b|Intern\/Part-time|disclosable)[^\]]*\]/gi, '')
        .replace(/\s{2,}/g, ' ')
        .replace(/\s+([.;,])/g, '$1')
        .trim()
    }
    if (Array.isArray(v)) return v.map(clean)
    if (v && typeof v === 'object') {
      for (const k of Object.keys(v)) v[k] = clean(v[k])
      return v
    }
    return v
  }
  return clean(out)
}

export function buildTwoVersions(resume) {
  const draft = injectCandidatePlaceholders(resume)
  const cleanResume = renderCleanResume(draft.resume)
  return {
    draftResume: draft.resume,
    cleanResume,
    placeholders: draft.placeholders,
    prepVerify: draft.prepVerify,
    derivedMetrics: draft.derivedMetrics,
    internalFaults: draft.internalFaults,
    placeholderCap: draft.placeholderCap,
  }
}
