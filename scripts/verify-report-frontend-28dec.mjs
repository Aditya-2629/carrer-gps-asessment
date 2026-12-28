// Static regression checks — 28 Dec live frontend issues (no paid calls).
// Run: node scripts/verify-report-frontend-28dec.mjs
import { readFileSync } from 'node:fs'
import { resolveLinkedInIdentity } from '../src/lib/linkedinIdentity.js'
import { resolveOverallDisplay, resolveFourPillars } from '../src/lib/reportMetrics.js'

let pass = 0
let fail = 0
const check = (name, cond, detail = '') => {
  if (cond) { pass += 1; console.log(`PASS ${name}`) }
  else { fail += 1; console.log(`FAIL ${name} ${detail}`) }
}
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

// ── 1. Teaser LinkedIn identity ──────────────────────────────────────
// Live shape: verified profile exists (72/100 + photo unlocked) but
// teaser agent flags stripped; identity preserved in scrapedProfile.
{
  const id = resolveLinkedInIdentity(
    { __teaserRedacted: true, linkedin_json: {}, user_answers: { linkedin: 'https://www.linkedin.com/in/x' } },
    { dataAvailable: false, score: null, scrapedProfile: { name: 'A Candidate', title: 'Data Analyst', avatar: 'https://media.licdn.com/a.jpg', connections: 640 } },
  )
  check('teaser identity from scrapedProfile (empty linkedin_json stub does not shadow)',
    id.hasIdentity && id.name === 'A Candidate' && id.headline === 'Data Analyst' && id.photoUrl.includes('licdn'))
  check('teaser identity => not blank, not could-not-access', !id.isBlankProfile && !id.couldNotAccess)
}
// Every plausible field name the backend may preserve.
for (const [label, profile] of [
  ['photoUrl/fullName/headline', { photoUrl: 'https://x/p.jpg', fullName: 'N One', headline: 'H' }],
  ['profilePicture/name/title', { profilePicture: 'https://x/p.jpg', name: 'N Two', title: 'T' }],
  ['avatar', { avatar: 'https://x/p.jpg' }],
  ['image', { image: 'https://x/p.jpg' }],
  ['first+last', { firstName: 'First', lastName: 'Last' }],
]) {
  const id = resolveLinkedInIdentity({ linkedin_json: profile }, null)
  check(`identity field shape: ${label}`, id.hasIdentity && !id.couldNotAccess, JSON.stringify(id))
}
// Flat teaser fields on the agent + score under alternate names.
{
  const id = resolveLinkedInIdentity({}, { name: 'Flat Name', headline: 'Flat Headline', photoUrl: 'https://x/p.jpg', linkedinScore: 72 })
  check('flat agent identity + linkedinScore', id.hasIdentity && id.score === 72 && !id.isBlankProfile)
  const id2 = resolveLinkedInIdentity({ linkedin_agent: { profileScore: '72' } }, null)
  check('score-only (string) => data, not blank', id2.score === 72 && id2.hasLinkedInData && !id2.couldNotAccess)
  const id3 = resolveLinkedInIdentity({ linkedin_json: JSON.stringify({ name: 'Json Name', headline: 'H' }) }, null)
  check('linkedin_json as JSON string', id3.name === 'Json Name' && id3.hasIdentity)
}
// Backend teaser shape (28 Dec, parallel backend): identity-only
// linkedin_json + scrapedProfile, dataAvailable:true, score, url,
// currentHeadline; connections/followers may be absent.
{
  const identityOnly = {
    teaserIdentityOnly: true,
    fullName: 'Teaser Candidate',
    name: 'Teaser Candidate',
    headline: 'Data Analyst | SQL',
    pictureUrl: 'https://media.licdn.com/p.jpg',
    profilePic: 'https://media.licdn.com/p.jpg',
    photoUrl: 'https://media.licdn.com/p.jpg',
    avatarUrl: 'https://media.licdn.com/p.jpg',
    url: 'https://www.linkedin.com/in/teaser',
    linkedinUrl: 'https://www.linkedin.com/in/teaser',
    location: 'Austin, Texas',
    experiencesCount: 4,
    // connectionsCount / followersCount absent
  }
  const id = resolveLinkedInIdentity(
    { __teaserRedacted: true, linkedin_json: identityOnly },
    { dataAvailable: true, score: 72, url: identityOnly.url, currentHeadline: identityOnly.headline, scrapedProfile: identityOnly },
  )
  check('backend teaser identity: name/headline/photo/score',
    id.name === 'Teaser Candidate' && id.headline === 'Data Analyst | SQL'
    && id.photoUrl.includes('licdn') && id.score === 72 && !id.isBlankProfile && !id.couldNotAccess)
  check('backend teaser identity: experiencesCount read, connections/followers null (dash, not 500+)',
    id.experiencesCount === 4 && id.profile.experiencesCount === 4
    && id.connections === null && id.followers === null)
  const idHeadline = resolveLinkedInIdentity({}, { currentHeadline: 'Current Headline Only', score: 72 })
  check('currentHeadline alone resolves headline', idHeadline.headline === 'Current Headline Only')
  const idPlaceholder = resolveLinkedInIdentity(
    { linkedin_json: { name: 'Real Name', headline: 'Not Specified', location: 'Not Specified' } }, null)
  check("'Not Specified' headline/location guarded to empty",
    idPlaceholder.headline === '' && idPlaceholder.location === '' && idPlaceholder.name === 'Real Name')
  const src = read('src/components/report/LinkedInDeepDiagnosis.jsx')
  check("snapshot: absent connections/followers show '—', experiencesCount ?? length",
    src.includes("connections || '—'") && src.includes("followers || '—'")
    && src.includes('profileData.experiencesCount'))
}
// Genuinely no data => blank / could-not-access stays honest.
{
  const id = resolveLinkedInIdentity({ linkedin_agent: { dataAvailable: false, score: null, reason: 'not_provided' } }, null)
  check('no data => blank + could-not-access', id.isBlankProfile && id.couldNotAccess && id.score === null)
  const idUrl = resolveLinkedInIdentity({ user_answers: { linkedin: 'https://www.linkedin.com/in/x' }, linkedin_agent: { dataAvailable: false, score: null } }, null)
  check('URL but no data => not blank, still could-not-access', !idUrl.isBlankProfile && idUrl.couldNotAccess)
  const idFake = resolveLinkedInIdentity({ name: 'Candidate Name', title: 'Report Title' }, null)
  check('report-level name/title does not fake verified identity', !idFake.hasIdentity && idFake.couldNotAccess)
}
// Component wiring: identity card gets score, no invented 500+ tiles.
{
  const src = read('src/components/report/LinkedInDeepDiagnosis.jsx')
  check('identity card receives score', src.includes('score={linkedInScore}'))
  check('no invented 500+ / Not Specified defaults', !src.includes("|| '500+'") && !src.includes("|| 'Not Specified'"))
  check('blank/could-not-access from identity resolver',
    src.includes('identity.isBlankProfile') && src.includes('identity.couldNotAccess'))
  check('identity-but-no-score honest state exists', src.includes('linkedin-profile-read-no-score'))
}

// ── 2. One overall score source ──────────────────────────────────────
// Live numbers: raw gps pillar sum 75, hero pillars 69, resume 68,
// LinkedIn 72. Header (resolveOverallDisplay) must equal hero pillars.
{
  const report = {
    gps_score: 75,
    career_health_score: 75,
    gps_scores: { four_pillars: { resume: { points: 20 }, linkedin: { points: 21 }, outbound: { points: 17 }, interview: { points: 17 } } },
    score_breakdown: { resume: { points: 17 }, linkedin: { points: 21 }, outbound: { points: 16 }, interview: { points: 18 } },
    resume_agent: { dashboard: { score: 68 } },
    linkedin_agent: { dataAvailable: true, score: 72 },
  }
  const rawSum = Object.values(report.gps_scores.four_pillars).reduce((a, p) => a + p.points, 0)
  const display = resolveOverallDisplay(report)
  const pillars = resolveFourPillars(report)
  check('fixture raw gps sum is the old wrong header (75)', rawSum === 75)
  check('header display == hero pillars (69), not raw sum/gps_score',
    display.score === 69 && display.max === 100 && display.score === pillars.overallScore,
    JSON.stringify(display))
  check('LinkedIn pillar from one LinkedIn score 72 -> 18/25', pillars.linkedin25 === 18)
  check('resume pillar 17/25 matches resume score 68', pillars.resume25 === 17)
}
// Teaser: score preserved, dataAvailable stripped -> pillar still counts.
{
  const report = {
    score_breakdown: { resume: { points: 17 }, outbound: { points: 16 }, interview: { points: 17 } },
    linkedin_agent: { score: 72, scrapedProfile: { name: 'N', headline: 'H' } },
  }
  const display = resolveOverallDisplay(report)
  check('teaser preserved LinkedIn score counts in overall', display.score === 68 && display.max === 100, JSON.stringify(display))
}
// Partial / nothing measured: honest partial max, never invented 72.
{
  const partial = resolveOverallDisplay({ score_breakdown: { resume: { points: 17 } } })
  check('partial overall carries its own max', partial.score === 17 && partial.max === 25 && partial.isPartial)
  check('nothing measured => null (no guessed score)', resolveOverallDisplay({ gps_score: 75, career_health_score: 72 }) === null)
}
{
  const dash = read('src/components/report/ReportDashboard.jsx')
  check('dashboard header score from resolveOverallDisplay only',
    dash.includes('resolveOverallDisplay(reportData)') && !dash.includes('computedSum') && !dash.includes('|| 72'))
  const hero = read('src/components/report/ReportHero.jsx')
  check('hero score from same helper', hero.includes('resolveOverallDisplay(reportData)'))
  const chat = read('src/components/report/ReportChatbot.jsx')
  check('chatbot score from same helper, no 72 default',
    chat.includes('resolveOverallDisplay(reportData)') && !chat.includes('?? 72'))
  const sticky = read('src/components/report/StickyReportNav.jsx')
  check('header pill shows score/max, no 72 default',
    sticky.includes('healthScoreMax') && !sticky.includes('healthScore = 72'))
}

// ── 3. One PDF button in header ──────────────────────────────────────
{
  const sticky = read('src/components/report/StickyReportNav.jsx')
  const buttons = (sticky.match(/onClick=\{handleDownloadPdf\}/g) || []).length
  check('exactly one PDF download button in header', buttons === 1, `found ${buttons}`)
}

// ── 4. Back never lands on /loading ──────────────────────────────────
{
  const app = read('src/App.jsx')
  check('App replaces stray /loading entry when report exists (popstate + mount)',
    (app.match(/isLoadingPath\(window\.location\.pathname\)/g) || []).length >= 2
    && app.includes("window.history.replaceState(null, '', '/report')"))
  const loader = read('src/components/loading/AnalysisLoader.jsx')
  const replaceIdx = loader.indexOf("navigateReplace('/report')")
  const phaseIdx = loader.indexOf('setPhase(PHASES.REPORT)')
  check('loader replaces URL before flipping phase to REPORT',
    replaceIdx > -1 && phaseIdx > replaceIdx && !loader.includes("navigateTo('/report')"))
  check('loader never pushes /report or /loading',
    !loader.includes("navigateTo('/loading')") && !loader.includes('pushState'))
  const otp = read('src/components/gate/OTPStep.jsx')
  check('OTP pushes /loading exactly once (loader replaces it)',
    (otp.match(/navigateTo\('\/loading'\)/g) || []).length === 1)
  const dash = read('src/components/report/ReportDashboard.jsx')
  check('tab hash never preserves /loading pathname',
    dash.includes("isLoadingPath(window.location.pathname) ? '/report'"))
  const nav = read('src/lib/navigation.js')
  check('navigateReplace uses replaceState', nav.includes('window.history.replaceState'))
}


// ── Unlocked quality 28 Dec: canonical numbers + headline guard ─────
{
  const { ensureOpenToWork, dedupeSkillChips } = await import('../src/lib/reportMetrics.js')
  const rep = {
    score: 75, gps_score: 75,
    canonicalNumbers: {
      overallScore: 69, measuredPillars: 4, resumeScore: 68, linkedinScore: 68,
      pillars: { resume25: 17, linkedin25: 17, outbound25: 18, interview25: 17 },
      bullets: { total: 28, quantified: 10, starNeedsWork: 21 },
    },
  }
  check('canonical overall 69 header/body ek (75 wala purana field ignore)',
    resolveOverallDisplay(rep).score === 69 && resolveFourPillars(rep).overallScore === 69)
  const h = ensureOpenToWork('Data Analyst | SQL, Python and')
  check('headline dangling tail hata + Open to Work', h === 'Data Analyst | SQL, Python | Open to Work', h)
  check('skill chips dedupe case-insensitive',
    JSON.stringify(dedupeSkillChips(['SQL', 'sql', 'Power BI', 'power-bi'])) === JSON.stringify(['SQL', 'Power BI']))
  console.log(fail === 0 ? 'ALL PASS (incl. unlocked quality)' : `${fail} FAILED`)
  if (fail) process.exit(1)
}

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
