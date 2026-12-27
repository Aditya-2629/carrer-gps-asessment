// ============================================================
// FIVE RECRUITER PANEL — DEVELOPMENT / TESTING ONLY
// (Aditya, 23 Dec 2026 IST: "I am telling you to make all this"
// + "five calls are in the testing pipeline;
// in production there must not be five API calls through OpenRouter")
//
// This harness is a dev-time quality gate: to improve the pipeline rules,
// five specialized experienced-recruiter
// seats read the resume with fresh eyes. The goal is NOT to reject
// — it is to make the response-driven resume fit to forward to a hiring manager.
//
// HARD GUARD: this module will not run in production at all.
// Throw if NODE_ENV=production or the production flag is set.
// In the production path there will never be five API calls;
// in production there is at most ONE small critic call
// (resumeCriticSeat.js, one call, five lenses). The panel's
// learning goes to production as code rules; the panel itself
// does not go.
//
// Seat answers come in two ways, and both are recorded:
//  1. deterministic stand-in (recruiterPanel, no API)
//  2. seatAnswers given from outside (in dev, Muse / some
//     model answers as a seat and it is recorded in JSON)
// There is no live API in this harness at all — cost zero.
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
      'RECRUITER PANEL BLOCKED: this is a development/testing harness; '
      + 'it will not run in production. In production, five API calls '
      + 'never — at most one small critic call '
      + '(resumeCriticSeat.js). Make the panel learning into code rules; '
      + 'do not take the panel to production.')
  }
  return true
}

export const PANEL_SEATS = [
  { seat: 1, name: 'Six-second scan + headline + summary claim-vs-proof',
    lens: 'Match the headline and every summary claim with bullet proof; did an achievement show in the current role? An unsupported tool will go from the summary/headline and stay in the skills wall.' },
  { seat: 2, name: 'Bullets achievement/metric/tense/repetition/balance',
    lens: 'Every bullet useful or filler, metric+baseline, tense/grammar, repeated work, and whether an older role is bigger than the current one.' },
  { seat: 3, name: 'Response/ATS skills wall + keyword coverage (veto seat)',
    lens: 'JD keyword coverage and the claimed skills wall are the response gate. VETO on a trim-skills / one-page / keyword-removing fix. A claimed skill stays in the wall even without proof; the gap goes in prep verify.' },
  { seat: 4, name: 'Timeline/truth/red-flag (override seat)',
    lens: 'Gap, overlap, a false/inflated claim, a % without a baseline. A candidate fact will go to prep verify; no number/label inventing, never an intern/part-time label. On a falsehood, this seat outweighs all.' },
  { seat: 5, name: 'Layout/bolding accomplishment/links/sections',
    lens: 'Does bold show an accomplishment or only a tool/filler, is a heading stuck, are links clickable, is a section missing, pages/readability.' },
]

// Seat 3 veto: a fix that drops coverage/keywords, cuts skills, or
// forces one page — rejected, and not counted in the verdict.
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

// A light parser for PDF/plain text input: headline, summary,
// bullets. If the input is JSON, use it as it is — the parser
// is only a dev convenience, not part of the pipeline.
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

  // Record outside seat answers (dev stand-in): every finding
  // with an exact line + fix will join by seat number.
  const recorded = []
  if (seatAnswers) {
    for (const ans of seatAnswers) {
      const seat = base.seats.find((s) => s.seat === ans.seat)
      if (!seat) throw new Error(`seatAnswers: seat ${ans.seat} does not exist (1-5)`)
      for (const f of ans.findings || []) {
        if (!f.quote) throw new Error(`seat ${ans.seat} finding needs an exact line (quote)`)
        const finding = { ...f, seat: ans.seat, source: ans.source || 'recorded-stand-in' }
        seat.findings.push(finding)
        recorded.push(finding)
      }
      if (ans.verdict) seat.recordedVerdict = ans.verdict
      // Every seat will give a 1-10 score for its section (Aditya).
      if (ans.score !== undefined) {
        const sc = Number(ans.score)
        if (!(sc >= 1 && sc <= 10)) throw new Error(`seat ${ans.seat} score must be within 1-10, got ${ans.score}`)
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
        f.vetoedBy = 'seat-3 response/ATS (USP guard: coverage-dropping fix rejected)'
        vetoed.push(f)
      }
    }
    seat.verdict = verdictOf(seat.findings)
    // If there is no recorded score, the deterministic stand-in score:
    // forward 8.5, forward-with-questions 7, not-yet 5,
    // -0.5 on every live finding (floor 1). The label is clear —
    // this is a stand-in estimate, not a score given by the seat.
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
  // Truth seat override: if there is a falsehood, overall not-yet, even if the other
  // seats say forward.
  if (falsehoods.length) overall = 'not-yet'
  // Overall panel score: the average of the five seat scores (1 decimal);
  // if there is a falsehood, cap 4 — on a falsehood the number also falls.
  let overallScore = Math.round((base.seats.reduce((a, s) => a + s.score, 0) / base.seats.length) * 10) / 10
  if (falsehoods.length) overallScore = Math.min(overallScore, 4)

  const coverageText = JSON.stringify(resume).toLowerCase()
  const labelsPresent = jdLabels.filter((l) => coverageText.includes(l.toLowerCase()))

  return {
    candidate: candidate || resume.candidate?.name || '',
    devOnly: true,
    productionGuard: 'panel development/testing only; in production never five API calls, at most one small critic call',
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
        ? `seat 4 falsehood (${falsehoods.length}) — overall not-yet, other verdicts overridden`
        : 'no falsehood found',
      responseVeto: vetoed.length
        ? `seat 3 vetoed ${vetoed.length} coverage-dropping fix(es)`
        : 'no veto was needed',
      vetoedFindings: vetoed,
    },
    coverage: { labelsPresent: labelsPresent.length, labelsTotal: jdLabels.length, labels: labelsPresent },
    recordedSeatFindings: recorded.length,
    apiCalls: 0,
    note: 'dev harness, no live API call happened; seat answers came from the deterministic stand-in or recorded JSON',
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
      if (f.route) lines.push(`    route: ${f.route} (candidate fact, do not invent)`)
    }
    if (!s.findings.length) lines.push('  - no finding, forward')
  }
  lines.push(`Truth override: ${result.conflictRules.truthOverride}`)
  lines.push(`Response veto: ${result.conflictRules.responseVeto}`)
  lines.push(result.productionGuard)
  return lines.join('\n')
}
export default runRecruiterPanel
