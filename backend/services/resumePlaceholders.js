// Candidate-review X placeholders (v12 / H, 23 Dec 2026 IST).
//
// Aditya correction: G had 12 yellow X — resume form jaisa lag raha
// tha, aankhon mein khatak raha tha. Naya niyam:
//  1. Metrics system khud banata hai jahan candidate ke diye
//     number/scale/frequency se banta hai (derived arithmetic, e.g.
//     weekly hours -> monthly hours), aur sense-based suggested
//     metric default-allow lane (metricLadder cap ke andar) prep
//     document mein basis + defence ke saath disclose hota hai.
//  2. Baseline/count/period ke liye inline X NAHI. Woh prep-doc
//     verify entry banta hai: suggested framing + basis + interview
//     defence, candidate wahan verify/adjust karta hai. Resume
//     bullet bina X mazboot rehta hai (stated % waisa hi).
//  3. Inline X sirf wahan jahan fact sirf candidate jaanta hai aur
//     bullet uske bina jhootha/adhoora hoga: ERP/system naam aur
//     dollar disclosure permission. Role-type label KABHI inline X
//     nahi (v13/I, Aditya: intern/part-time wala kahin nahi daalna) —
//     degree-overlap sirf internalFaults (fault/admin level) mein
//     rehta hai, resume par nahi, prep doc mein bracket roop mein nahi.
//  4. Hard cap: zyada se zyada MAX_CANDIDATE_PLACEHOLDERS (4) X
//     poore resume mein. Cap se bahar wale candidate-fact bhi
//     prep-doc verify mein jaate hain, resume mein nahi.
// Ek hi fact do jagah X nahi maangta (ERP naam ek baar; doosri
// jagah plain "ERP" rehta hai, jawab prep doc se dono jagah lagega).
// Placeholder wording English only, no digits (dollar X mein bhi
// sirf "$X"), taaki % inventory / JD coverage recount na bigde.
// Opt-in only: candidate-review copy ke liye, send-ready render
// ke liye kabhi nahi. Bina bhare employer ko bhejna nahi.
export const MAX_CANDIDATE_PLACEHOLDERS = 4

// Inline-X eligible rules only (priority: ERP naam > dollar
// disclosure). Role label eligible hi nahi. Baaki PREP_VERIFY_RULES.
const INLINE_RULES = [
  {
    id: 'erp_name', priority: 1,
    fault: 'ERP system name (SAP or other) — only candidate knows it',
    pattern: /\bERP\b/,
    // v14/J: droppable shape — bracket gir jaye to sirf "ERP"
    // bachta hai aur sentence poora rehta hai (as-submitted saaf).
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

// Baseline/count/period/runtime/impact facts: inline X nahi,
// prep-doc verify. Har entry mein suggested framing (system ne
// candidate ke stated number se banaya), basis aur defence hai —
// candidate interview se pehle verify/adjust kare, resume par
// form nahi bharna padta.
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

// Derived metrics: candidate ke diye frequency number se system
// khud metric banata hai (weekly hours -> monthly hours). Ye
// arithmetic hai, invented fact nahi; prep doc mein basis ke
// saath disclose hota hai. Result-% nahi banta, isliye metric
// cap (RESULT_PERCENT_CAP) par koi asar nahi.
function deriveMetrics(text, location, derived) {
  // v14/J: weekly->monthly restatement padding padta hai (Claude
  // re-review). Ab derive nahi hota; purana bracket ho to strip.
  return text.replace(/\s*\(about [\d\u2013-]+ hours a month\)/gi, '')
}

export function injectCandidatePlaceholders(resume) {
  const out = JSON.parse(JSON.stringify(resume))
  // Kahin bhi purana role placeholder ho (role/bullet/summary) — hatao.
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
  // v14/J idempotency: purana guidance-wala dollar placeholder
  // hatao, saaf [about $X] ek hi baar lagega (guidance prep doc mein).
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
  // Writer-injected X overflow (pre-final tod-phod B): writer khud
  // 14-16 [X ...] bhar de to draft cap lagta hi nahi tha — cap sirf
  // system ke lagaye X gin raha tha. Ab pehle se maujood X bhi cap
  // mein gine jaate hain: document kram mein pehle
  // MAX_CANDIDATE_PLACEHOLDERS bache, baaki graceful strip (clean
  // wala hi tareeka, sentence poora) + prep verify note. System
  // ke naye X bhi kul cap ke andar hi lagenge (neeche pass 2).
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
      fault: 'writer output mein X placeholder cap se zyada the',
      location: 'summary/bullets',
      suggestedMetric: `Draft mein sirf pehle ${MAX_CANDIDATE_PLACEHOLDERS} X bache, ${existingXStripped} zyada X graceful hata diye gaye (sentence poora rakha). Baaki fact prep document mein verify karo; resume form nahi banta.`,
      basis: `Inline X hard cap is ${MAX_CANDIDATE_PLACEHOLDERS}, writer ke bhare X par bhi wahi cap hai.`,
      defence: 'Har bache hue X ke liye asli number taiyaar rakho; hataye gaye fact interview mein bolne ke liye taiyaar rakho.',
      status: 'suggested_verify_in_prep_doc',
    })
  }
  const derivedMetrics = []
  const internalFaults = []
  const experiences = out.experiences || []
  const degreeRanges = (out.education || [])
    .map((e) => parseRange(e.dates || e.duration || ''))
    .filter(Boolean)

  // Pass 1: prep-verify scan + derived metrics (text mazboot,
  // X nahi). Inline-X candidates collect karo, abhi lagao mat —
  // cap priority se decide hoga.
  const inlineCandidates = []
  // Idempotency / same-fact-once: resume mein pehle se [ERP name]
  // hai to doosri plain ERP mention par naya X nahi lagega.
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
    // v13/I: role-type placeholder resume mein kahin nahi. Purana
    // placeholder input mein ho to hatao; degree-overlap sirf
    // internal fault/admin level par note karo.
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

  // Project dataset/result: inline X nahi, prep verify.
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

  // Candidate-fact prep verify (Sanjana retest 6.5/10): ye fact
  // system invent nahi karega — current-role result/scale,
  // % baseline, turnaround number, timeline gap. Resume par
  // koi label/X nahi, sirf prep doc verify list.
  {
    const addPrep = (id, fault, location, suggestedMetric, defence) => {
      if (prepSeen.has(id)) return
      prepSeen.add(id)
      prepVerify.push({ id, fault, location, suggestedMetric,
        basis: 'Candidate ka apna fact hai; system ne resume mein koi number/result invent nahi kiya.',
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
          'Resume mein result invent nahi kiya. Prep mein taiyaar karo: current role ke 2-3 asli outcome — kya insight mili, kis decision mein use hui, kya badla.',
          'Interview mein har current-role bullet par ek concrete outcome: decision, stakeholder, asar. Number sach ho tabhi resume mein jodo.')
        addPrep('current_role_scale',
          'current role scale missing (members/claims volume/users)',
          `${cur.company || ''} bullet`,
          'Scale invent nahi kiya. Prep mein asli scale likho: members, claim volume, report users, data size — jo sach hai.',
          'Scale poochha jayega; bina number ke kaam chhota lagta hai. Asli volume yaad rakho, andaaz ko fact mat bano.')
      }
    }
    // Har % jiska baseline bullet mein nahi aur specific rule ne
    // pehle se cover nahi kiya (95/15/20 type).
    for (const exp of experiences) {
      for (const b of exp.bullets || []) {
        const text = typeof b === 'string' ? b : (b?.text || '')
        for (const m of text.matchAll(/(\d+(?:\.\d+)?)%/g)) {
          if (hasBaseline(text)) continue
          if (/accuracy (?:improved|increased)|excess inventory|discrepancies by|reporting errors by|delivery (?:improved|was)/i.test(text)) continue
          addPrep(`percent_baseline_${m[1].replace('.', '_')}`,
            `baseline/before-after behind ${m[1]}% claim`,
            `${exp.company || ''} bullet`,
            `Stated ${m[1]}% resume mein barkarar. Prep mein before/after, measure ki definition aur period taiyaar karo.`,
            `${m[1]}% ka matlab: kya measure hua, pehle kitna tha, baad mein kitna, kitne samay mein, tumhara hissa kitna.`)
        }
        if (/reducing[^.]*turnaround time/i.test(text) && !/\d/.test(text)) {
          addPrep('turnaround_quantification',
            'report turnaround reduction unquantified',
            `${exp.company || ''} bullet`,
            'Turnaround number invent nahi kiya. Prep mein pehle/baad ka asli samay (hours/days) taiyaar karo.',
            'Kitne samay se kitna hua aur kaise — ye number bina claim kamzor padta hai.')
        }
      }
    }
    // Abstract efficiency % (Sahil retest 7.5/10: "decision-making
    // efficiency by 22%" — kya badla, saaf nahi). Baseline entry
    // ke upar definition bhi candidate fact hai; system matlab
    // invent nahi karega, number resume mein barkarar.
    for (const exp of experiences) {
      for (const b of exp.bullets || []) {
        const text = typeof b === 'string' ? b : (b?.text || '')
        const m = text.match(/\b(decision-making|reporting|operational|process|workflow|team)\s+efficiency\s+by\s+(?:approximately\s+)?(\d+(?:\.\d+)?)%/i)
        if (m) {
          addPrep(`abstract_efficiency_${m[2].replace('.', '_')}`,
            `abstract "${m[1]} efficiency by ${m[2]}%" claim: what changed is undefined`,
            `${exp.company || ''} bullet`,
            `${m[2]}% resume mein barkarar, definition invent nahi ki. Prep mein taiyaar karo: efficiency ka matlab kya tha (report banne ka samay, manual steps, decision cycle), pehle kitna tha, baad mein kitna.`,
            `Recruiter poochhega ${m[2]}% efficiency matlab exactly kya badla; concrete before/after bina ye number abstract lagta hai.`)
        }
      }
    }
    // Model accuracy bina precision/recall/AUC (Sahil 8/10:
    // fraud model "~85% accuracy" — fraud rare hota hai, sirf
    // accuracy gumrah karti hai). Number candidate ka hai,
    // system doosra metric invent nahi karega; prep verify.
    for (const proj of out.projects || []) {
      const pText = (proj.bullets || [])
        .map((b) => typeof b === 'string' ? b : (b?.text || '')).join(' ')
      if (/~?\d+(?:\.\d+)?%\s*accuracy|accuracy[^.]*\d+(?:\.\d+)?%/i.test(pText) &&
          !/\b(precision|recall|auc|f1)\b/i.test(pText)) {
        addPrep('model_accuracy_metric',
          'model accuracy claim without precision/recall/AUC',
          `${proj.title || 'project'} bullet`,
          'Accuracy resume mein barkarar. Agar precision, recall ya AUC asal mein ginna tha to prep mein taiyaar rakho aur resume mein wahi jodo; nahi ginna tha to invent mat karo, class balance aur baseline batao.',
          'Imbalanced data par accuracy gumrah karti hai; interviewer precision/recall/AUC aur positive-class rate poochhega.')
      }
      // Dashboard project vague: dataset ka naam/size, ek
      // finding, link — teeno candidate fact hain (Sahil 8/10).
      if (/dashboard/i.test(`${proj.title || ''} ${pText}`) &&
          !proj.link && !proj.url &&
          !/https?:|github|tableau public/i.test(pText)) {
        addPrep('dashboard_project_evidence',
          'dashboard project: dataset name/size, one finding and link missing',
          `${proj.title || 'project'}`,
          'Resume mein dataset/finding/link invent nahi kiya. Prep mein taiyaar karo: dataset ka naam aur size, ek concrete finding, aur GitHub/portfolio link agar hai to.',
          'Bina dataset/finding ke project coursework jaisa lagta hai; ek asli finding aur link use saboot banata hai.')
      }
    }
    // Certification issuers gayab (Sahil 8/10): course title
    // akela kamzor hai, issuer candidate fact hai.
    const certs = (out.certifications || [])
      .map((c) => typeof c === 'string' ? c : (c?.name || c?.title || '')).filter(Boolean)
    if (certs.length && certs.every((c) =>
        !/\b(issuer|issued by|aws|microsoft|google|pmi|iiba|ecba|ccba|coursera|udemy|linkedin learning|datacamp|pluralsight)\b/i.test(c))) {
      addPrep('certification_issuers',
        'certifications listed without issuers',
        'Certifications section',
        `Issuer invent nahi kiya. Prep mein har certification ka asal issuer taiyaar rakho (${certs.join('; ')}); recognized credential (ECBA/CCBA jaisa) ho to wahi aage rakho.`,
        'Bina issuer ke certification course-title jaisa lagta hai; interviewer poochhega kisne diya aur kab.')
    }
    // Domain line-of-business / platform / code-set confirm
    // (Sahil baseline-ignore 7.5/10): MetLife health tha ya nahi,
    // claims platform ka naam, ICD-10/CPT jaisi code-set asal mein
    // istemal hui ya nahi — teeno candidate fact hain, system
    // resume mein invent nahi karega. HEDIS/Star/Risk proof
    // claimed_skill_proof grouped entry mein pehle se hai.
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
              'Resume mein line of business invent nahi ki. Agar ye role health/dental tha to prep mein confirm karo aur bullet mein sachha domain shabd jodo; nahi tha to summary ka domain-years daava waisa hi rakho jaisa system ne rakha hai (total years alag, domain alag).',
              'Recruiter poochhega ye kaam health insurance ka tha ya doosri line ka; sachha jawab taiyaar rakho, domain ghata-badha kar mat bolo.')
          }
        }
        if (/\b(claims|adjudication)\b/i.test(allBulletText) &&
            !/\b(facets|qnxt|healthedge|health edge|amysis|triZetto|trizetto|claimsx|sap|oracle health|epic|cerner)\b/i.test(allBulletText)) {
          addPrep('claims_platform_confirm',
            'claims platform/system name missing from bullets',
            'Work Experience bullet',
            'Platform naam invent nahi kiya. Jis claims platform par asal mein kaam kiya (Facets, QNXT, HealthEdge ya jo sach hai) use prep mein confirm karo; sach ho tabhi bullet mein jodo.',
            'Healthcare BA se platform ka naam pakka poochha jayega; bina naam ke domain depth kamzor lagti hai.')
        }
        if (!/\b(icd-?10|cpt|hcpcs|drg)\b/i.test(allBulletText)) {
          addPrep('code_sets_confirm',
            'code sets (ICD-10/CPT/HCPCS/DRG) not shown in bullets',
            'Work Experience bullet',
            'Code-set istemal invent nahi kiya. Agar asal mein ICD-10/CPT/HCPCS/DRG ke saath kaam kiya hai to prep mein ek example taiyaar karo aur tabhi resume mein jodo; nahi kiya to mat jodo.',
            'Claims role mein code-set sawaal aayega; sirf wahi bolo jo asal mein kiya hai.')
        }
      }
    }
    // Timeline gap: do role ke beech 6+ month, degree se cover na ho.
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
        'Resume par koi label/explanation stamp nahi kiya. Prep mein gap ki sachhi wajah ek line mein taiyaar rakho.',
        'Gap par sawaal pakka hai; shaant, sachha, chhota jawab do — padhai, parivaar, visa, job search, jo sach hai.')
    }
  }


    // Anchored-outcome flag gate (five-critic, 23 Dec 2026 IST):
    // flag sirf prep verify mein, resume rewrite invent nahi
    // hota. Teen check: (a) current-role anchored rate purane
    // role se kam, (b) % bina anchor ke, (c) repeated
    // verb-object-tool bina progression ke. Ordering strongest
    // first polish mein pehle se hai (bulletStrength), yahan
    // sirf flag hai.
    {
      const addPrep = (id, fault, location, suggestedMetric, defence) => {
        if (prepSeen.has(id)) return
        prepSeen.add(id)
        prepVerify.push({ id, fault, location, suggestedMetric,
          basis: 'Candidate ka apna fact hai; system ne resume mein koi number/result invent nahi kiya.',
          defence, status: 'suggested_verify_in_prep_doc' })
      }
      const bulletTextOf = (b) => (typeof b === 'string' ? b : (b?.text || ''))
      // Anchor = % ke saath wahi bullet mein baseline / scale /
      // count / period / dollar. Hedge (approximately) anchor
      // nahi hai.
      const hasAnchor = (text) =>
        hasBaseline(text) ||
        /\b\d[\d,]*\+?\s+(?:users|employees|customers|members|patients|records|rows|pages|SKUs|orders|claims|reports|dashboards|hours|days|weeks|teams|clients|releases|scenarios|defects|warehouses|stores|transactions)\b/i.test(text) ||
        /\$[\d,.]+[MK]?\+?/.test(text) ||
        /\b(?:per|each|every)\s+(?:month|week|day|quarter|year)\b|\bmonthly\b|\bweekly\b|\bover\s+\d+\s+(?:months|weeks|quarters|years)\b/i.test(text) ||
        /\b(?:across|for|of)\s+\d[\d,]*\+?\b/.test(text)
      // Anchored-outcome rate = metric/scale wala bullet / kul
      // bullet, per role. Sirf % bullets ginne se Sanjana jaisa
      // case miss hota tha: current role mein % hi nahi, purane
      // mein 95/20/15% outcome hain — recent saboot kamzor hai,
      // flag banna chahiye. % ke anchor ki sakhti alag check (b)
      // mein hai.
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
      // (a) Current anchored rate purane best rate se kam.
      if (curStats && olderStats.length && curStats.bullets.length >= 3) {
        const olderBest = Math.max(...olderStats.map((r) => r.rate))
        const curRate = curStats.rate === null ? 0 : curStats.rate
        const olderAnchored = olderStats.reduce((a, r) => a + r.anchored, 0)
        if (olderAnchored >= 2 && curRate < olderBest) {
          addPrep('anchored_rate_current_below_older',
            `current role anchored-outcome rate (${curStats.anchored}/${curStats.bullets.length} bullet metric/scale wale) older role se kam hai (best older rate ${Math.round(olderBest * 100)}%)`,
            `${curStats.exp.company || ''} bullet`,
            'Resume mein anchor invent nahi kiya. Prep mein current role ke har % ke liye baseline/scale/period taiyaar karo; purane role jitna anchored saboot current mein bhi chahiye, warna recruiter ko lagta hai recent kaam kamzor hai.',
            'Recent role sabse pehle padha jaata hai; bina anchor wala % wahan sabse zyada sawaal khada karta hai.')
        }
      }
      // (b) % bina anchor: grouped ek entry, saare % gin kar.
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
          `% claims bina anchor (baseline/scale/period usi bullet mein nahi): ${unanchored.join(', ')}`,
          'Work Experience bullet',
          'Har % resume mein barkarar, anchor invent nahi kiya. Prep mein har ek ke liye before/after, denominator/scale aur period taiyaar karo; sachha anchor mile to bullet mein wahi jodo.',
          'Bina anchor % interview mein sabse pehle pakda jaata hai: kitne par, kab se kab tak, pehle kitna tha.')
      }
      // (c) Repeated verb-object-tool bina progression: ek hi
      // leading verb + object/tool signature 3+ bullet, 2+ role
      // mein, aur recent bullet mein scale/metric/leadership/
      // naya tool jaisi progression na ho.
      const HEAD_NOUNS = ['dashboards', 'dashboard', 'data', 'reports',
        'reporting', 'requirements', 'claims', 'pipelines', 'models',
        'test cases', 'test scenarios', 'specifications', 'queries']
      const TOOLS_SIG = ['Power BI', 'Tableau', 'SQL', 'Python', 'Excel',
        'Snowflake', 'dbt', 'Airflow', 'AWS', 'Azure', 'React', 'Node.js']
      const verbLemma = (text) => {
        // Stem: analyze/analyzed -> analyz, validate/validated
        // -> validat, develop/developed -> develop. Bina stem ke
        // Sanjana ka Analyze/Analyzed signature do hisso mein
        // bant jaata tha aur repeated flag miss hota tha.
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
          `repeated verb-object-tool bina progression: "${sig}" ${hits.length} bullet, ${roles.size} role mein (${[...roles].map((i) => experiences[i].company || experiences[i].role).join(', ')})`,
          'Work Experience bullet',
          'Resume rewrite invent nahi kiya. Prep mein taiyaar karo ki recent role mein ye kaam purane se bada/gehra kaise hai — scale, ownership, mushkil hissa; sachha farq mile to recent bullet mein wahi jodo.',
          'Ek jaisa kaam har role mein bina badhat ke dikhe to recruiter ko growth nahi dikhti; recent wala sabse majboot hona chahiye.')
      }
    }

  // Guard change (Aditya, 23 Dec 2026 IST): candidate-claimed
  // skill bullet saboot na ho to bhi skills wall mein rehti hai
  // (search gate USP). Saboot ki kami yahan prep-doc verify list
  // mein jaati hai — ek grouped entry, resume se kuch nahi girta.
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
        suggestedMetric: `Skills wall mein barkarar (search gate): ${unsupported.join(', ')}. Har ek ke liye ek asli kaam ka example taiyaar rakho; jo skill sach mein istemal nahi ki, use bhejne se pehle khud hata do.`,
        basis: 'Candidate ne khud claim kiye hain; system ne koi skill jodi nahi. Bullet saboot na hona skill girane ki wajah nahi (guard change, 23 Dec 2026).',
        defence: 'Interview mein har claimed skill par ek concrete example: kahan, kis kaam mein, kya result. Example na ho to skill resume se hata do.',
        status: 'suggested_verify_in_prep_doc',
        skills: unsupported,
      })
    }
  }

  // Pass 2: hard cap. Priority order mein X lagao; ek hi rule
  // (ek hi fact) do baar X nahi. Cap/rule se bahar wale prep
  // verify mein jaate hain — resume form nahi banta.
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

// v15/K: DO version niyam (Claude prompt-test of J: 5/10 as
// submitted — X pehle do bullet mein impression collapse kar
// deta hai, data analyst ka kaam hi ye error pakadna hai).
//  (1) DRAFT: injectCandidatePlaceholders wala, X yellow
//      highlight, candidate bharne ke liye.
//  (2) CLEAN SEND version: ek bhi visible X/bracket placeholder
//      NAHI. Dollar clause gira hua, ERP sirf "ERP" (client
//      ERP context prep doc mein), har sentence poora.
// Clean hi default bhejne/test karne wala PDF hai.
export function renderCleanResume(resume) {
  const out = JSON.parse(JSON.stringify(resume))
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
