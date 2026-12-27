/**
 * DEPRECATED / REMOVED (Aditya, 24 Dec 2026 IST): the three metric
 * critics scored 8 every time — no signal. Do not report their
 * scores as evidence anywhere. The five-seat recruiter panel
 * (recruiterPanelHarness.js) is the critic evidence now.
 *
 * What remains here is only the underlying deterministic audits as
 * pass/fail checks with exact findings — fake-risk, density, shape
 * repetition. No scores, no seats.
 *
 * Production never depended on this module: it lived in backend/dev
 * and only dev harnesses imported it (verified 24 Dec 2026 IST).
 */
import { scoreMetricFakeRisk } from '../agents/resume/bulletEngine/metricPlanner.js'

export const METRIC_CRITICS_DEPRECATED = true

export function runMetricAudits(bullets = [], added = []) {
  const fake = scoreMetricFakeRisk(bullets, added)
  const checks = [
    { check: 'fake-risk', pass: fake.score >= 7,
      detail: `fake-risk ${fake.score}/10, repeatedShape ${fake.repeatedShape}, density ${fake.density}` },
    { check: 'shape-repetition', pass: fake.repeatedShape <= 2,
      detail: `same shape max ${fake.repeatedShape} (cap 2/resume)` },
    { check: 'density-not-stuffed', pass: fake.density <= 0.8,
      detail: `quantified density ${Math.round(fake.density * 100)}%` },
    { check: 'prep-defence-present',
      pass: added.every((a) => a.metricBasis && a.metricVerify && a.metricDefend && a.metricInterviewQuestion),
      detail: added.filter((a) => !(a.metricBasis && a.metricVerify && a.metricDefend && a.metricInterviewQuestion))
        .map((a) => `${a.bulletId}: ${a.metric} missing basis/verify/defence/question`).join('; ') || 'all suggested metrics carry basis/verify/defence/question' },
  ]
  return { deprecated: 'metric critics removed 24 Dec 2026 IST — audits only, no scores',
    pass: checks.every((c) => c.pass), checks, fakeRisk: fake }
}

// Back-compat name for old dev harnesses: returns audits, NOT seat scores.
export function runMetricCritics(bullets = [], added = []) {
  return runMetricAudits(bullets, added)
}

export default { runMetricAudits, runMetricCritics, METRIC_CRITICS_DEPRECATED }
