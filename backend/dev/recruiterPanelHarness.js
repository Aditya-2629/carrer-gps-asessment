// ============================================================
// PAANCH RECRUITER PANEL — DEVELOPMENT / TESTING ONLY
// (Aditya, 23 Dec 2026 IST: "ye sab tujhe banane ka bol raha
// hoon main" + "paanch call testing pipeline mein hai,
// production mein OpenRouter se paanch API call nahi hone
// chahiye")
//
// Ye harness dev-time quality gate hai: pipeline ke niyam
// sudhaarne ke liye paanch specialized experienced-recruiter
// seat resume ko fresh aankh se padhte hain. Goal reject
// karna NAHI — response-driven resume ko hiring manager ko
// forward karne layak banana hai.
//
// HARD GUARD: production mein ye module chalega hi nahi.
// NODE_ENV=production ya production flag set ho to throw.
// Production path mein paanch API call kabhi nahi hongi;
// production mein zyada se zyada EK chhota critic call hai
// (resumeCriticSeat.js, ek call paanch lens). Panel ki
// seekh code niyam ban kar production jaati hai, panel khud
// nahi jaata.
//
// Seat jawab do tareeke se aate hain, dono record hote hain:
//  1. deterministic stand-in (recruiterPanel, koi API nahi)
//  2. bahar se diye gaye seatAnswers (dev mein Muse / koi
//     model seat bankar jawab de, JSON mein record ho jaye)
// Live API is harness mein hai hi nahi — kharcha zero.
// ============================================================
import { recruiterPanel } from '../services/resumeCriticSeat.js'

export const PANEL_DEV_ONLY = true

export function assertDevOnly(env = process.env) {
  const prod = String(env.NODE_ENV || '').toLowerCase() === 'production'
    || env.RECRUITER_PANEL_PRODUCTION === '1'
    || env.RECRUITER_PANEL_PRODUCTION === 'true'
    || env.PRODUCTION === '1' || env.PRODUCTION === 'true'
  if (prod) {
    throw new Error(
      'RECRUITER PANEL BLOCKED: ye development/testing harness hai, '
      + 'production mein nahi chalega. Production mein paanch API call '
      + 'kabhi nahi — zyada se zyada ek chhota critic call '
      + '(resumeCriticSeat.js). Panel ki seekh code niyam banao, '
      + 'panel ko production mat le jao.')
  }
  return true
}

export const PANEL_SEATS = [
  { seat: 1, name: 'Six-second scan + headline + summary daava-vs-saboot',
    lens: 'Headline, summary ka har daava bullet saboot se milao, current role mein achievement dikha kya. Unsupported tool summary/headline se jayega, skills wall mein rahega.' },
  { seat: 2, name: 'Bullets achievement/metric/tense/repetition/balance',
    lens: 'Har bullet kaam ka ya filler, metric+baseline, tense/grammar, dohraaya kaam, purana role current se bada to nahi.' },
  { seat: 3, name: 'Response/ATS skills wall + keyword coverage (veto seat)',
    lens: 'JD keyword coverage aur claimed skills wall response gate hai. Trim skills / one-page / keyword hatane wale fix par VETO. Claimed skill saboot bina bhi wall mein, kami prep verify mein.' },
  { seat: 4, name: 'Timeline/truth/red-flag (override seat)',
    lens: 'Gap, overlap, jhootha/inflated daava, baseline bina %. Candidate fact prep verify jaayega, number/label invent nahi, intern/part-time label kabhi nahi. Jhooth par ye seat sab par bhaari.' },
  { seat: 5, name: 'Layout/bolding accomplishment/links/sections',
    lens: 'Bold accomplishment dikhata hai ya sirf tool/filler, heading atka to nahi, links clickable, section miss nahi, pages/readability.' },
]

// Seat 3 veto: jo fix coverage/keyword giraye, skills kaate,
// one-page zabardasti kare — reject, verdict mein ginna nahi.
const VETO_RE = /\b(trim|cut|remove|drop|delete|shorten)\b[^.]*\b(skills?|keywords?|skills wall)\b|\bone[- ]page\b|\bremove\b[^.]*\b(bullets?|metrics?)\b[^.]*\b(length|shorter)\b/i
const FALSEHOOD_RE = /falsehood|invented|jhooth|fake|fabricat/i

function isVetoed(f) {
  const text = `${f.why || ''} ${f.fixed || ''} ${f.suggestion || ''}`
  return f.seat !== 3 && VETO_RE.test(text)
}
function isFalsehood(f) {
  return f.seat === 4 && (f.falsehood === true || FALSEHOOD_RE.test(`${f.type || ''} ${f.why || ''}`))
}

function verdictOf(findings) {
  const live = findings.filter((f) => !f.vetoed)
  if (live.some((f) => f.fixable !== false)) return 'not-yet'
  if (live.length) return 'forward-with-questions'
  return 'forward'
}

// PDF/plain text input ke liye halka parser: headline, summary,
// bullets. JSON input hai to waisa ka waisa use karo — parser
// sirf dev suvidha hai, pipeline ka hissa nahi.
export function parseResumeText(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const headline = lines[1] || ''
  const summaryStart = lines.findIndex((l) => /professional summary|^summary$/i.test(l))
  const expStart = lines.findIndex((l) => /work experience|^experience$/i.test(l))
  const summary = summaryStart >= 0
    ? lines.slice(summaryStart + 1, expStart > summaryStart ? expStart : summaryStart + 4).join(' ')
    : ''
  const bullets = lines.filter((l) => /^[•\-*]/.test(l)).map((l) => l.replace(/^[•\-*]\s*/, ''))
  return {
    candidate: { name: lines[0] || '' }, headline, summary,
    experiences: [{ role: '', company: '', dates: 'Present', bullets }],
    projects: [], skills: [], education: [],
  }
}

export function runRecruiterPanel(resume, {
  jdLabels = [], boldSpans = [], links = null, sections = null,
  strandedHeadings = [], pages = null, seatAnswers = null,
  env = process.env, candidate = '',
} = {}) {
  assertDevOnly(env)
  const base = recruiterPanel(resume, { boldSpans, jdLabels, links, sections, strandedHeadings, pages })

  // Bahar ke seat jawab record karo (dev stand-in): har finding
  // exact line + fix ke saath, seat number ke hisaab se judega.
  const recorded = []
  if (seatAnswers) {
    for (const ans of seatAnswers) {
      const seat = base.seats.find((s) => s.seat === ans.seat)
      if (!seat) throw new Error(`seatAnswers: seat ${ans.seat} hai hi nahi (1-5)`)
      for (const f of ans.findings || []) {
        if (!f.quote) throw new Error(`seat ${ans.seat} finding mein exact line (quote) zaroori hai`)
        const finding = { ...f, seat: ans.seat, source: ans.source || 'recorded-stand-in' }
        seat.findings.push(finding)
        recorded.push(finding)
      }
      if (ans.verdict) seat.recordedVerdict = ans.verdict
      // Har seat apne section ka 1-10 score dega (Aditya).
      if (ans.score !== undefined) {
        const sc = Number(ans.score)
        if (!(sc >= 1 && sc <= 10)) throw new Error(`seat ${ans.seat} score 1-10 mein hona chahiye, mila ${ans.score}`)
        seat.score = Math.round(sc * 10) / 10
        seat.scoreWhy = ans.scoreWhy || ''
        seat.scoreSource = ans.source || 'recorded-stand-in'
      }
    }
  }

  // Conflict rules.
  const vetoed = []
  for (const seat of base.seats) {
    for (const f of seat.findings) {
      f.seat = f.seat ?? seat.seat
      if (isVetoed(f)) {
        f.vetoed = true
        f.vetoedBy = 'seat-3 response/ATS (USP guard: coverage girane wala fix reject)'
        vetoed.push(f)
      }
    }
    seat.verdict = verdictOf(seat.findings)
    // Recorded score na ho to deterministic stand-in score:
    // forward 8.5, forward-with-questions 7, not-yet 5,
    // har live finding par -0.5 (floor 1). Label saaf hai —
    // ye stand-in andaaz hai, seat ka diya score nahi.
    if (seat.score === undefined) {
      const live = seat.findings.filter((f) => !f.vetoed).length
      const baseScore = seat.verdict === 'forward' ? 8.5
        : seat.verdict === 'forward-with-questions' ? 7 : 5
      const floor = seat.verdict === 'forward-with-questions' ? 6 : 1
      seat.score = Math.max(floor, Math.round((baseScore - 0.25 * Math.max(0, live - 1)) * 10) / 10)
      seat.scoreWhy = seat.scoreWhy || `stand-in: verdict ${seat.verdict}, ${live} live finding`
      seat.scoreSource = 'deterministic-stand-in'
    }
  }
  const falsehoods = base.seats.flatMap((s) => s.findings).filter(isFalsehood)
  let overall = base.seats.some((s) => s.verdict === 'not-yet') ? 'not-yet'
    : base.seats.some((s) => s.verdict === 'forward-with-questions')
      ? 'forward-with-questions' : 'forward'
  // Truth seat override: jhooth hai to overall not-yet, baaki
  // seat forward bole tab bhi.
  if (falsehoods.length) overall = 'not-yet'
  // Overall panel score: paanch seat score ka average (1 decimal),
  // falsehood ho to cap 4 — jhooth par number bhi girta hai.
  let overallScore = Math.round((base.seats.reduce((a, s) => a + s.score, 0) / base.seats.length) * 10) / 10
  if (falsehoods.length) overallScore = Math.min(overallScore, 4)

  const coverageText = JSON.stringify(resume).toLowerCase()
  const labelsPresent = jdLabels.filter((l) => coverageText.includes(l.toLowerCase()))

  return {
    candidate: candidate || resume.candidate?.name || '',
    devOnly: true,
    productionGuard: 'panel development/testing only; production mein paanch API call kabhi nahi, zyada se zyada ek chhota critic call',
    overall,
    overallScore,
    seats: base.seats.map((s) => ({
      seat: s.seat, name: s.name, verdict: s.verdict, why: s.why,
      score: s.score, scoreWhy: s.scoreWhy, scoreSource: s.scoreSource,
      ...(s.recordedVerdict ? { recordedVerdict: s.recordedVerdict } : {}),
      findings: s.findings,
    })),
    conflictRules: {
      truthOverride: falsehoods.length
        ? `seat 4 falsehood (${falsehoods.length}) — overall not-yet, baaki verdict override`
        : 'koi falsehood nahi mila',
      responseVeto: vetoed.length
        ? `seat 3 ne ${vetoed.length} coverage-girane wala fix veto kiya`
        : 'veto ki zaroorat nahi padi',
      vetoedFindings: vetoed,
    },
    coverage: { labelsPresent: labelsPresent.length, labelsTotal: jdLabels.length, labels: labelsPresent },
    recordedSeatFindings: recorded.length,
    apiCalls: 0,
    note: 'dev harness, koi live API call nahi hua; seat jawab deterministic stand-in ya recorded JSON se aaye',
  }
}

export function formatPanelSummary(result) {
  const lines = [
    `=== Recruiter Panel (DEV ONLY) — ${result.candidate || 'candidate'} ===`,
    `Overall: ${result.overall} | panel score ${result.overallScore}/10 | coverage ${result.coverage.labelsPresent}/${result.coverage.labelsTotal} JD labels | API calls: ${result.apiCalls}`,
  ]
  for (const s of result.seats) {
    lines.push(`Seat ${s.seat} [${s.verdict}] score ${s.score}/10 — ${s.name} (${s.scoreWhy})`)
    for (const f of s.findings) {
      lines.push(`  - ${f.vetoed ? 'VETOED ' : ''}${f.key || f.type}: "${String(f.quote).slice(0, 120)}"`)
      lines.push(`    why: ${f.why}`)
      if (f.fixed && f.fixed !== f.quote) lines.push(`    fix: "${String(f.fixed).slice(0, 120)}"`)
      if (f.route) lines.push(`    route: ${f.route} (candidate fact, invent nahi)`)
    }
    if (!s.findings.length) lines.push('  - koi finding nahi, forward')
  }
  lines.push(`Truth override: ${result.conflictRules.truthOverride}`)
  lines.push(`Response veto: ${result.conflictRules.responseVeto}`)
  lines.push(result.productionGuard)
  return lines.join('\n')
}
export default runRecruiterPanel
