// 28 Dec unlocked report quality (Alekya live): bullet rewrites gayab,
// numbers contradiction, tooti headline, hard/soft classifier, skills
// duplicate, contractor framing, garbled fragment. NO paid calls.
import assert from 'node:assert'
import fs from 'node:fs'
let n = 0
const ok = (c, m) => { assert(c, m); n++; console.log('ok', n, m) }

const uq = await import('../utils/unlockedQualityFixes.js')
const { repairHeadlineText } = await import('../utils/candidateText.js')
const { ensureOpenToWork } = await import('../agents/linkedin/linkedinSynthesis.js')
const { ensureOpenToWorkHeadline } = await import('../agents/resume/synthesis/writerRules26Dec.js')
const dyn = await import('../agents/resume/market/dynamicSkillExtractor.js')
const cross = await import('../agents/linkedin/linkedinCrossAnalyzer.js')
const { redactReportForTeaser } = await import('../utils/teaserRedactor.js')
const { dedupeSkillList, dedupeCategorizedSkills, isSoftSkillName } =
  await import('../services/skillCasing.js')

// ── Fixture: Alekya-jaisa report (28 bullets, header/body/resume alag) ──
const bullets = Array.from({ length: 28 }, (_, i) => ({
  bulletId: `exp_0_b${i + 1}`,
  original: i % 3 === 0
    ? `Built SQL dashboards for finance team, cutting reporting time by ${10 + i}%`
    : `Worked on reporting tasks for stakeholders in team ${i}`,
  proposedRewrite: `Delivered SQL dashboards for finance stakeholders, cutting reporting time by ${10 + i}% with weekly KPI packs`,
  rewrittenText: `Delivered SQL dashboards for finance stakeholders, cutting reporting time by ${10 + i}% with weekly KPI packs`,
  verdict: i % 3 === 0 ? 'helping' : 'hurting',
  hasQuantifier: i % 3 === 0,
  addedMetrics: [{ metric: `${10 + i}%` }],
  addedKeywords: ['SQL'],
}))
const report = {
  score: 75, gps_score: 75, careerScore: 75,
  gps_scores: { gps_score: 75, four_pillars: { resume: { points: 20 }, linkedin: { points: 20 }, outbound: { points: 18 }, interview: { points: 17 } } },
  score_breakdown: {
    resume: { score: 17, assessed: true, maxScore: 25 },
    linkedin: { score: 17, assessed: true, maxScore: 25 },
    outbound: { score: 18, assessed: true, maxScore: 25 },
    interview: { score: 17, assessed: true, maxScore: 25 },
  },
  career_health_score: { overall: 75 },
  allBulletRewrites: bullets,
  resume_agent: {
    dashboard: {
      score: 68,
      // Scorecard ne rewrite null kiya tha — yahi gayab wala drop tha
      bulletAudit: bullets.map((b) => ({ ...b, rewrite: null, rewritten: null, proposedRewrite: null, rewrittenText: undefined })),
      quantification: { totalBullets: 28, quantifiedBullets: 3 },
      helpingSummary: { totalBullets: 28, helpingCount: 2, hurtingCount: 26 },
      writingQualityAudit: { starMethodAudit: { totalBullets: 28, compliantCount: 5, nonStarCount: 23, flaggedBullets: [] } },
    },
    categorizedSkills: { Tools: ['SQL', 'sql', 'Power BI', 'power-bi'], Core: ['SQL', 'Python', 'Communication'] },
    keywordAlignment: {
      missingKeywords: ['Tableau', 'tableau', 'dbt'],
      verifiedSkills: ['SQL', 'sql'],
      skillsOnlyUnverified: ['PowerBI', 'Power BI'],
    },
  },
  linkedin_agent: {
    dataAvailable: true, score: 68,
    discrepancies: [{
      type: 'vendor_client_alignment',
      title: 'Vendor / Client Framing Alignment ("Acme / Beta")',
      diagnosis: 'staffing vendor vs. end-client representations must be synchronized; as a contractor you should align them.',
      recommendation: 'Ensure consistent Vendor/Client framing ("Acme — Client: Beta")',
    }],
    optimizations: { categorizedSkills: { toolsAndPlatforms: ['SQL', 'Tableau'], coreFunctional: ['sql', 'Communication'], totalCount: 4 } },
  },
  milestonePathway: [
    { period: '30 Days', goal: 'Fix resume proof', actions: ['Rewrite top bullets with numbers.'] },
    { period: '60 Days', goal: 'Apply with proof', actions: ['Send tailored applications every week.'] },
    { period: '90 Days', goal: 'Convert screens', actions: [
      'safely: If the line is still hurting, rewrite it with a number and a clear result.',
      'If the line is still',
      'Track every application in one sheet and review replies every Friday.',
    ] },
  ],
  straightTalkReasons: ['As a contractor, your contractor framing is hurting you.'],
}
const canonicalResume = {
  experiences: [{ company: 'Acme / Beta', role: 'Data Analyst', bullets: bullets.map((b) => b.original) }],
  summary: 'Data Analyst with SQL and Python reporting experience.',
}
uq.applyUnlockedQualityFixes(report, { canonicalResume, answers: {} })

// 1. Bullet rewrites audit mein wapas
const audit = report.resume_agent.dashboard.bulletAudit
ok(audit.length === 28 && audit.every((b) => b.rewrittenText && b.rewrittenText !== b.original),
  '1a unlocked audit: har pointer ka rewrite dikhega (28/28)')
ok(audit.every((b) => b.rewrite === b.rewrittenText && b.proposedRewrite === b.rewrittenText),
  '1b rewrite fields sync (rewrite/rewrittenText/proposedRewrite ek)')
ok(audit[0].addedMetrics.length === 1, '1c suggested metric sync mein bacha (USP)')

// 2. Canonical numbers ek source
const cn = report.canonicalNumbers
ok(cn && cn.resumeScore === 68 && cn.linkedinScore === 68, '2a resume/linkedin score canonical stamp mein')
ok(cn.overallScore === cn.pillars.resume25 + cn.pillars.linkedin25 + cn.pillars.outbound25 + cn.pillars.interview25,
  '2b overall = chaar pillars ka sum, ek hi math')
ok(report.score === cn.overallScore && report.gps_score === cn.overallScore &&
   report.career_health_score.overall === cn.overallScore && report.gps_scores.gps_score === cn.overallScore,
  '2c purane score fields canonical se mirror (header 75 wala contradiction khatm)')
// Verify11: density shipped rewrites se (har rewrite quantified hai
// is fixture mein); original count alag labelled field mein.
ok(cn.bullets.total === 28 && cn.bullets.quantified === 28 && cn.bullets.unquantified === 0 &&
   cn.bullets.quantifiedPct === 100 && cn.bullets.originalQuantified === 28,
  '2d quantified count final SHIPPED list se (28/28); fixture originals mein bhi team-number hai, original labelled 28/28')
ok(cn.bullets.starCompliant + cn.bullets.starNeedsWork === cn.bullets.starTotal,
  '2e STAR compliant+needsWork = total')
const dash = report.resume_agent.dashboard
ok(dash.quantification.quantifiedBullets === cn.bullets.quantified &&
   dash.writingQualityAudit.starMethodAudit.nonStarCount === cn.bullets.starNeedsWork &&
   dash.helpingSummary.helpingCount === cn.bullets.helping,
  '2f dashboard quantification/STAR/helping canonical se sync')
const teaser = redactReportForTeaser(structuredClone(report), {})
ok(JSON.stringify(teaser.canonicalNumbers) === JSON.stringify(cn),
  '2g locked (teaser) canonical numbers = unlocked numbers, bilkul wahi')

// 3. Headline guard
for (const [input, label] of [
  ['Data Analyst | SQL, Python and', 'dangling and'],
  ['Data Analyst | SQL, Python, Tableau for', 'dangling for'],
  ['Data Analyst | SQL (Python, Tableau', 'unbalanced bracket'],
  ['Data Analyst | SQL, Python | Not Open to Work', 'negation'],
  [`Data Analyst | ${'SQL, Python, Tableau, Power BI, Excel, stakeholder dashboards, weekly KPI packs, monthly business reviews, finance reporting, data quality checks, '.repeat(3)}`, 'over cap'],
]) {
  const h = ensureOpenToWork(input)
  ok(h.length <= 220 && /\bOpen to Work\b/.test(h) && !/\b(and|for|with|to|the)\s*(\||$)/.test(h.replace('Open to Work', '')),
    `3 headline complete + OTW + cap: ${label} -> "${h.slice(0, 60)}..."`)
}
ok(repairHeadlineText('Data Analyst | SQL, Python') === 'Data Analyst | SQL, Python | Open to Work',
  '3b chhoti headline salamat + OTW')
ok(ensureOpenToWorkHeadline('Data Analyst | SQL and').endsWith('| Open to Work'),
  '3c resume headline bhi wahi guard')

// 4. Hard/soft classifier
for (const soft of ['Communication', 'Team Leadership', 'Stakeholder Management', 'Problem Solving', 'Time Management']) {
  ok(isSoftSkillName(soft) && dyn.isConcreteTechSkill(soft) === false && cross.isConcreteTechSkill(soft) === false,
    `4a soft skill hard nahi: ${soft}`)
}
for (const hard of ['SQL', 'Power BI', 'Microsoft Power BI', 'Google Cloud Platform', 'Python', 'Tableau']) {
  ok(dyn.isConcreteTechSkill(hard) === true && cross.isConcreteTechSkill(hard) === true,
    `4b hard skill hard hai: ${hard}`)
}
ok(dyn.isConcreteTechSkill('Data Analysis') === true, '4c JD functional keyword coverage bachi (Data Analysis)')

// 5. Skills dedupe
ok(JSON.stringify(dedupeSkillList(['SQL', 'sql', 'Power BI', 'power-bi', 'PowerBI', 'Python'])) ===
   JSON.stringify(['SQL', 'Power BI', 'Python']), '5a dedupe case/punctuation-insensitive')
const wall = report.resume_agent.categorizedSkills
ok(JSON.stringify(wall.Tools) === JSON.stringify(['SQL', 'Power BI']) &&
   JSON.stringify(wall.Core) === JSON.stringify(['Python', 'Communication']),
  '5b wall dedupe, unique skills bache (USP wall kam nahi)')
ok(report.resume_agent.keywordAlignment.missingKeywords.length === 2 &&
   report.linkedin_agent.optimizations.categorizedSkills.coreFunctional.length === 1,
  '5c chips/keyword lists dedupe')

// 6. Contractor framing evidence bina nahi
const disc = report.linkedin_agent.discrepancies[0]
ok(!/contractor|vendor|end-client/i.test(`${disc.title} ${disc.diagnosis} ${disc.recommendation}`),
  '6a evidence bina contractor/vendor framing hata')
ok(!/contractor/i.test(report.straightTalkReasons[0]), '6b straight-talk framing hata')
ok(uq.hasContractorEvidence('Data Analyst (Contractor) at Acme') === true &&
   uq.sanitizeContractorFraming('As a contractor, align it.', true) === 'As a contractor, align it.',
  '6c asal evidence ho to framing salamat')

// 7. Garbled fragment
ok(uq.isGarbledFragment('safely: If the line is still hurting') === true, '7a splice fragment pakda')
ok(uq.sanitizeActionText('safely: If the line is still hurting, rewrite it with a number.') ===
   'If the line is still hurting, rewrite it with a number.', '7b splice prefix gira, asal sentence bacha')
ok(uq.sanitizeActionText('If the line is still', null) === null, '7c aadha conditional gira')
const day90 = report.milestonePathway[2].actions
ok(day90.length === 2 && day90.every((a) => !uq.isGarbledFragment(a)),
  '7d 90-day pathway fragment-free')

// FE wiring source checks (purane saved reports bhi)
const src = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8')
ok(src('../../src/components/report/ResumeDeepDiagnosis.jsx').includes('resolveBulletRewrites(reportData)'),
  'FE1 resume section audit+full merge')
ok(src('../../src/lib/reportMetrics.js').includes('canonicalNumbers'),
  'FE2 overall canonical se')
ok(src('../../src/components/report/ResumeWritingQuality.jsx').includes('canonicalNumbers'),
  'FE3 STAR canonical se')
ok(!src('../../src/components/report/ResumeBulletAudit.jsx').includes('|| true'),
  'FE4 hardSkill hamesha-true hata')

console.log(`UNLOCKED-QUALITY ${n}/${n} PASS`)
