/**
 * Evidence Score — direct-flow evidence design for the Career GPS score.
 *
 * Why the old score feels templated (audit summary, see README.md):
 *  - computeCareerGpsScore spreads ONE overall ratio across every sub-check
 *    (points = max * ratio), so sub-checks are never actually measured.
 *  - Missing agents silently became 68 (resume) / 65 (LinkedIn) with a
 *    "Strong Match" consistency badge.
 *  - reportGeneration computes a SECOND, different 4x25 score with its own
 *    invented values (no applications => outbound 48-72 from market match;
 *    no screens => interview 50-76 from resume score), so the same
 *    candidate can see two different totals in one report.
 *  - Interview pillar ignores final-round conversion entirely.
 *
 * This module's rules:
 *  1. Every check is either MEASURED from dossier evidence or UNAVAILABLE.
 *     Unavailable checks earn nothing and are excluded from the denominator
 *     — missing data is shown as missing, never as a mid-range score.
 *  2. No proportional spreading: a check's points come from its own inputs.
 *  3. Conversion checks need a minimum sample; below it they are
 *     unavailable ("insufficient sample"), not extrapolated.
 *  4. Overall score is only reported when coverage is sufficient;
 *     otherwise score = null with an explicit reason. Confidence travels
 *     with the score.
 *  5. The score is linked to the bottleneck: the weakest measured pillar /
 *     funnel stage is named, so the number explains the diagnosis instead
 *     of floating next to it.
 *  6. Honesty: this measures evidence strength in the search so far. It
 *     does not predict hiring, callbacks or offers.
 *
 * Pure module, dossier in -> score out. Shadow only (feature-flagged).
 */

const round1 = (n) => Math.round(n * 10) / 10
const finiteOrNull = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

function check(id, label, max, measured, points, basis) {
  return {
    id,
    label,
    max,
    status: measured ? 'measured' : 'unavailable',
    points: measured ? round1(Math.max(0, Math.min(max, Number.isFinite(points) ? points : 0))) : null,
    basis: basis || (measured ? '' : 'No data in dossier for this check.'),
  }
}

function pillar(id, title, checks) {
  const measured = checks.filter((c) => c.status === 'measured')
  const earned = round1(measured.reduce((a, c) => a + c.points, 0))
  const availableMax = measured.reduce((a, c) => a + c.max, 0)
  const totalMax = checks.reduce((a, c) => a + c.max, 0)
  return {
    id,
    title,
    checks,
    earned,
    availableMax,
    totalMax,
    dataAvailable: measured.length > 0,
    // Pillar percentage only over what was actually measured.
    percentage: availableMax > 0 ? Math.round((earned / availableMax) * 100) : null,
    // Exact fraction, never rounded: rounding 0.55 up crossed the
    // minimum-coverage threshold on paper only.
    coverage: totalMax > 0 ? availableMax / totalMax : 0,
  }
}

// Round57: string proven 'SQLPython' length se fake proven, array
// targeted/referral/bullet-count fake points, methods string crash,
// discrepancies null crash — sirf asal array/string/number gine.
const plain = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
const arrLen = (v) => (Array.isArray(v) ? v.length : null)
export function computeEvidenceScore(dossierIn = {}) {
  const dossier = plain(dossierIn)
  const funnel = plain(dossier.funnel)
  const resume = plain(dossier.resume)
  const linkedinRaw = plain(dossier.linkedin)
  // Inferred-from-resume LinkedIn is not LinkedIn evidence.
  const linkedin = linkedinRaw.inferredFromResume === true
    ? { ...linkedinRaw, dataAvailable: false, reason: 'inferred_from_resume' }
    : linkedinRaw
  const ka = plain(resume.keywordAlignment)

  // ── Pillar 1: Resume evidence (max 25) ────────────────────────────────
  const proven = arrLen(ka.provenInExperience)
  const missing = arrLen(ka.missingFromResume)
  const skillsOnly = arrLen(ka.skillsOnlyUnverified)
  const keywordMeasured = ka.marketDataPending !== true
    && proven != null && missing != null && proven + missing > 0
  const bulletsRaw = plain(resume.bullets)
  const bullets = (finiteOrNull(bulletsRaw.total) != null && finiteOrNull(bulletsRaw.quantified) != null)
    ? bulletsRaw : null

  const resumeChecks = [
    check(
      'resume_keyword_proof',
      'Market keywords proven in experience',
      10,
      keywordMeasured,
      keywordMeasured ? (proven / (proven + missing)) * 10 : 0,
      keywordMeasured
        ? `${proven} proven vs ${missing} missing market skills.`
        : (ka.marketDataPending === true
          ? 'Job keyword match not assessed yet: the JD bucket for this role has no real job posts loaded, so no market comparison was invented.'
          : 'Keyword alignment not available.')
    ),
    check(
      'resume_skills_only',
      'Skills claimed but not proven in bullets',
      5,
      skillsOnly != null,
      skillsOnly != null ? Math.max(0, 5 - skillsOnly) : 0,
      skillsOnly != null
        ? `${skillsOnly} skills listed without bullet evidence (each costs 1 pt, floor 0).`
        : 'Skills-only analysis not available.'
    ),
    check(
      'resume_quantified_bullets',
      'Bullets with measurable results',
      5,
      Boolean(bullets && bullets.total >= 3),
      bullets && bullets.total >= 3 ? (bullets.quantified / bullets.total) * 5 : 0,
      bullets
        ? `${bullets.quantified} of ${bullets.total} bullets contain a number.`
        : 'Bullet counts not available.'
    ),
    check(
      'resume_agent_score',
      'Resume agent overall assessment',
      5,
      finiteOrNull(resume.score) != null,
      finiteOrNull(resume.score) != null ? (resume.score / 100) * 5 : 0,
      finiteOrNull(resume.score) != null
        ? `Resume agent score ${resume.score}/100, scaled to 5. One input, not spread across other checks.`
        : 'Resume agent produced no score.'
    ),
  ]

  // ── Pillar 2: LinkedIn evidence (max 25, fully unavailable w/o data) ──
  const linkedinChecks = linkedin.dataAvailable
    ? [
        check(
          'linkedin_agent_score',
          'LinkedIn agent overall assessment',
          15,
          finiteOrNull(linkedin.score) != null,
          finiteOrNull(linkedin.score) != null ? (linkedin.score / 100) * 15 : 0,
          finiteOrNull(linkedin.score) != null
            ? `LinkedIn agent score ${linkedin.score}/100, scaled to 15. Sub-checks are not invented from this ratio.`
            : 'LinkedIn agent produced no score.'
        ),
        check(
          'linkedin_consistency',
          'Resume / LinkedIn consistency',
          10,
          Array.isArray(linkedin.discrepancies),
          Array.isArray(linkedin.discrepancies)
            ? Math.max(
                0,
                10 -
                  linkedin.discrepancies.reduce(
                    (a, d) => a + (d?.severity === 'high' ? 4 : d?.severity === 'medium' ? 2 : 1),
                    0
                  )
              )
            : 0,
          Array.isArray(linkedin.discrepancies)
            ? `${linkedin.discrepancies.length} discrepancies (high -4, medium -2, low -1).`
            : 'Discrepancy analysis not available.'
        ),
      ]
    : [
        check('linkedin_agent_score', 'LinkedIn agent overall assessment', 15, false, 0,
          `LinkedIn data unavailable (${linkedin.reason || 'not_provided'}). No score is invented.`),
        check('linkedin_consistency', 'Resume / LinkedIn consistency', 10, false, 0,
          'Cannot compare against a profile we never saw.'),
      ]

  // ── Pillar 3: Pipeline / outreach behaviour (max 25) ──────────────────
  const targetedText = typeof funnel.targetedMatchPct === 'string' ? funnel.targetedMatchPct : ''
  const targetedRecognized = /80|highly|50|moderately|20|broad|under/i.test(targetedText)
  const targetedMeasured = targetedText.length > 0 && targetedRecognized
  // Order matters: "Under 20% Broad" contains both "20" and "broad" but
  // is the LOWEST band (1 pt), not the 20% band (2.5).
  const targetedPoints = /under/i.test(targetedText)
    ? 1
    : /80|highly/i.test(targetedText)
      ? 7
      : /50|moderately/i.test(targetedText)
        ? 5
        : /20|broad/i.test(targetedText)
          ? 2.5
          : 0 // unrecognized answer => check unavailable, no mid default
  const methods = (Array.isArray(funnel.searchMethods) ? funnel.searchMethods : [])
    .filter((m) => typeof m === 'string')
  const methodsMeasured = methods.length > 0
  const hasDirect = methods.some((m) => /career pages|direct|portal/i.test(m))
  const hasReferral = methods.some((m) => /referral/i.test(m))
  const hasOutreachChannel = methods.some((m) => /recruiter|hiring manager|outreach/i.test(m))
  const onlyBoards = methodsMeasured && methods.length === 1 && /easy apply|job boards/i.test(methods[0])
  const channelRecognized = hasDirect || hasReferral || hasOutreachChannel || onlyBoards
  const channelMeasured = methodsMeasured && channelRecognized
  const channelPoints = hasDirect && (hasReferral || hasOutreachChannel)
    ? 8
    : hasDirect || hasReferral || hasOutreachChannel
      ? 5.5
      : onlyBoards
        ? 2
        : 0 // unrecognized channel mix => unavailable, no mid default
  const outreach = finiteOrNull(funnel.outreachPerWeek)
  const referralsText = typeof funnel.referralsPerMonth === 'string' ? funnel.referralsPerMonth : ''
  const referralsRecognized = /10\+|4\s*[–-]\s*10|1\s*[–-]\s*3|^\s*0\s*$|none|never/i.test(referralsText)
  const referralsMeasured = referralsText.length > 0 && referralsRecognized
  const referralPoints = /10\+/.test(referralsText)
    ? 5
    : /4\s*[–-]\s*10/.test(referralsText)
      ? 4
      : /1\s*[–-]\s*3/.test(referralsText)
        ? 2.5
        : 0

  const pipelineChecks = [
    check('pipeline_targeting', 'Targeted application match', 7, targetedMeasured, targetedPoints,
      targetedMeasured ? `Self-reported targeting: ${targetedText}.` : 'Targeting not reported.'),
    check('pipeline_channels', 'Channel mix (direct / referral / outreach vs boards only)', 8, channelMeasured, channelPoints,
      channelMeasured ? `Channels: ${methods.join(', ')}.` : methodsMeasured ? `Channels not recognized for scoring: ${methods.join(', ')}.` : 'Search methods not reported.'),
    check('pipeline_outreach_volume', 'Weekly outreach volume', 5, outreach != null,
      outreach != null ? (outreach >= 15 ? 5 : outreach >= 8 ? 4 : outreach >= 3 ? 2.5 : outreach > 0 ? 1 : 0) : 0,
      outreach != null ? `${outreach} outreach actions/week (self-reported).` : 'Outreach volume not reported.'),
    check('pipeline_referrals', 'Referral frequency', 5, referralsMeasured, referralPoints,
      referralsMeasured ? `Referrals: ${referralsText}/month (self-reported).` : 'Referral frequency not reported.'),
  ]

  // ── Pillar 4: Funnel conversion (max 25, minimum samples enforced) ────
  const ratesRaw = plain(funnel.rates)
  const rates = { appToScreenPct: finiteOrNull(ratesRaw.appToScreenPct), screenToTechPct: finiteOrNull(ratesRaw.screenToTechPct), techToFinalPct: finiteOrNull(ratesRaw.techToFinalPct) }
  const apps = finiteOrNull(funnel.applications90d)
  const screens = finiteOrNull(funnel.recruiterScreens90d)
  const techs = finiteOrNull(funnel.technicalRounds90d)
  const finals = finiteOrNull(funnel.finalRounds90d)
  const offers = finiteOrNull(funnel.offers90d)

  const appScreenMeasured = apps != null && apps >= 30 && screens != null
  const screenTechMeasured = screens != null && screens >= 4 && techs != null
  const techFinalMeasured = techs != null && techs >= 3 && finals != null
  const finalOfferMeasured = finals != null && finals >= 2 && offers != null

  const funnelChecks = [
    check('funnel_app_to_screen', 'Application-to-screen conversion', 7, appScreenMeasured,
      appScreenMeasured
        ? rates.appToScreenPct >= 8 ? 7 : rates.appToScreenPct >= 4 ? 5.5 : rates.appToScreenPct >= 2 ? 4 : rates.appToScreenPct >= 1 ? 2.5 : 1
        : 0,
      appScreenMeasured
        ? `${screens} screens from ${apps} applications (${rates.appToScreenPct}%).`
        : `Insufficient sample (need >=30 applications reported; have ${apps ?? 'none'}).`),
    check('funnel_screen_to_tech', 'Screen-to-technical conversion', 6, screenTechMeasured,
      screenTechMeasured
        ? rates.screenToTechPct >= 50 ? 6 : rates.screenToTechPct >= 30 ? 4.5 : rates.screenToTechPct >= 15 ? 3 : 1.5
        : 0,
      screenTechMeasured
        ? `${techs} technical rounds from ${screens} screens (${rates.screenToTechPct}%).`
        : `Insufficient sample (need >=4 screens; have ${screens ?? 'none'}).`),
    check('funnel_tech_to_final', 'Technical-to-final conversion', 6, techFinalMeasured,
      techFinalMeasured
        ? rates.techToFinalPct >= 40 ? 6 : rates.techToFinalPct >= 25 ? 4.5 : rates.techToFinalPct >= 10 ? 3 : 1.5
        : 0,
      techFinalMeasured
        ? `${finals} finals from ${techs} technical rounds (${rates.techToFinalPct}%).`
        : `Insufficient sample (need >=3 technical rounds; have ${techs ?? 'none'}).`),
    check('funnel_final_to_offer', 'Final-to-offer conversion', 6, finalOfferMeasured,
      finalOfferMeasured
        ? offers >= 1 ? 6 : finals >= 4 ? 1 : 2.5
        : 0,
      finalOfferMeasured
        ? `${offers} offers from ${finals} finals. Zero offers after many finals scores low on purpose — this stage was previously ignored.`
        : `Insufficient sample (need >=2 finals; have ${finals ?? 'none'}).`),
  ]

  const pillars = {
    resume: pillar('resume', 'Resume evidence', resumeChecks),
    linkedin: pillar('linkedin', 'LinkedIn evidence', linkedinChecks),
    pipeline: pillar('pipeline', 'Pipeline & outreach behaviour', pipelineChecks),
    funnel: pillar('funnel', 'Funnel conversion', funnelChecks),
  }

  const earned = round1(Object.values(pillars).reduce((a, p) => a + p.earned, 0))
  const availableMax = Object.values(pillars).reduce((a, p) => a + p.availableMax, 0)
  const totalMax = Object.values(pillars).reduce((a, p) => a + p.totalMax, 0)
  const coverage = totalMax > 0 ? availableMax / totalMax : 0

  // Overall only when MORE than half the evidence exists (coverage 0.5
  // exactly is withheld). Below that, an honest "not enough data" beats
  // a precise-looking invented number.
  const MIN_COVERAGE = 0.5
  const score = coverage > MIN_COVERAGE && availableMax > 0
    ? Math.round((earned / availableMax) * 100)
    : null
  const confidence = coverage >= 0.85 ? 'high' : coverage >= 0.65 ? 'medium' : coverage > MIN_COVERAGE ? 'low' : 'insufficient_data'

  // Bottleneck link: weakest measured pillar (by percentage). Ties break
  // by pillar declaration order (resume, linkedin, pipeline, funnel) —
  // deterministic, not a claim about importance.
  const measuredPillars = Object.values(pillars).filter((p) => p.percentage != null)
  const weakest = measuredPillars.length
    ? [...measuredPillars].sort((a, b) => a.percentage - b.percentage)[0]
    : null
  const weakestFunnelCheck = funnelChecks
    .filter((c) => c.status === 'measured')
    .sort((a, b) => a.points / a.max - b.points / b.max)[0] || null

  const missingPillars = Object.values(pillars)
    .filter((p) => p.coverage < 0.5).map((p) => p.title)
  return {
    version: 'evidence-score-v1',
    score,
    scoreStatus: score == null ? 'insufficient_data' : 'measured',
    // RERATE2: evidence score null 70/100 with no labelled UI state.
    // Frontend renders displayState, never a bare blank/null.
    displayState: score == null
      ? { status: 'insufficient_data', value: null,
          label: `Evidence score not made yet — only ${Math.round(coverage * 100)}% evidence is measured (${availableMax}/${totalMax} points of checks). Missing: ${missingPillars.join(', ') || 'some checks'}. No number was invented.`,
          coveragePct: Math.round(coverage * 100), missingPillars }
      : { status: 'measured', value: score,
          label: `Evidence score ${score}/100 (${Math.round(coverage * 100)}% evidence measured, confidence ${confidence}).`,
          coveragePct: Math.round(coverage * 100), missingPillars },
    earned,
    availableMax,
    totalMax,
    coverage,
    confidence,
    pillars,
    bottleneckLink: weakest
      ? {
          weakestPillar: weakest.id,
          weakestPillarTitle: weakest.title,
          weakestPillarPercentage: weakest.percentage,
          weakestFunnelStage: weakestFunnelCheck
            ? { id: weakestFunnelCheck.id, label: weakestFunnelCheck.label, basis: weakestFunnelCheck.basis }
            : null,
          explanation:
            `Lowest measured area is ${weakest.title} at ${weakest.percentage}% of its measured checks. ` +
            'The diagnosis should explain this area first; if it points elsewhere, it must say why.',
        }
      : null,
    honestyNote:
      'This score summarises the strength of evidence in the search so far (documents, behaviour, conversion). ' +
      'It does not predict hiring, callbacks or offers. Unavailable checks are excluded, not scored as zero or as an average.',
  }
}

export default { computeEvidenceScore }
