/**
 * Teaser LinkedIn identity regression (28 Dec 2026 live fault) — zero paid, zero DB.
 * Run: node backend/tests/verify_teaser_linkedin_identity_28dec.js
 * Scraped+assessed profile teaser mein Blank/Unlinked bol raha tha kyunki
 * redactor fullName/pictureUrl/url/connectionsCount/scrapedProfile lock
 * kar deta tha. Ab identity+score teaser mein rahega, locked rewrites
 * (headline options 2-3, About rewrite) leak nahi honge, aur scrape
 * na hua ho to honest reason waisa hi rahega.
 */
import assert from 'node:assert'
import { redactReportForTeaser } from '../utils/teaserRedactor.js'

let n = 0
const ok = (c, m) => { assert(c, m); n++; console.log('ok', n, m) }
const teaser = (r) => redactReportForTeaser(r, { teaserModeEnabled: true, reportUnlocked: false })
const flat = (v) => JSON.stringify(v ?? '')

const PHOTO = 'https://media.licdn.com/dms/image/test/photo.jpg'
const URL_ = 'https://www.linkedin.com/in/test-candidate'
function scrapedReport() {
  return {
    user_answers: { linkedin: URL_, targetRole: 'Data Analyst' },
    linkedin_json: {
      scraped_via: 'harvestapi/linkedin-profile-scraper',
      url: URL_,
      fullName: 'Test Candidate',
      headline: 'Data Analyst | SQL | Python',
      about: 'CURRENT_ABOUT_TEXT candidate ki apni bio',
      location: 'Austin, Texas, United States',
      pictureUrl: PHOTO,
      bannerUrl: 'https://media.licdn.com/banner.jpg',
      hasPicture: true, hasBanner: true,
      experiences: [{ title: 'Data Analyst', company: 'Acme', description: 'EXP_DESC_TEXT' }],
      education: [{ school: 'State University' }],
      skills: ['SQL', 'Python'], topSkills: ['SQL'],
      connectionsCount: '500+', followersCount: 812, recommendationsCount: 3,
    },
    linkedin_agent: {
      agent: 'linkedin', dataAvailable: true, inferredFromResume: false,
      score: 72, gradeLabel: 'Good', url: URL_,
      optimizedHeadlines: ['OPT_HEADLINE_1 Open to Work', 'OPT_HEADLINE_2_LOCKED', 'OPT_HEADLINE_3_LOCKED'],
      optimizations: {
        headlines: [{ headline: 'OPT_HEADLINE_1 Open to Work' }, { headline: 'OPT_HEADLINE_2_LOCKED' }, { headline: 'OPT_HEADLINE_3_LOCKED' }],
        headlineOptions: [{ text: 'OPT_HEADLINE_1 Open to Work' }, { text: 'OPT_HEADLINE_2_LOCKED' }],
        aboutRewrite: { fullText: `${'About opening sentence. '.repeat(30)}ABOUT_REWRITE_TAIL_LOCKED` },
        summaryRewrite: 'SUMMARY_REWRITE_LOCKED',
      },
      issues: [], discrepancies: [],
      missingSkills: ['MissA', 'MissB', 'MissC', 'MissD'],
    },
    optimizedHeadlines: ['OPT_HEADLINE_1 Open to Work', 'OPT_HEADLINE_2_LOCKED', 'OPT_HEADLINE_3_LOCKED'],
  }
}

// 1. Scraped+assessed: identity+score teaser mein salamat
{
  const input = scrapedReport()
  const r = teaser(input)
  const lj = r.linkedin_json || {}
  const la = r.linkedin_agent || {}
  const sp = la.scrapedProfile || {}
  ok(lj.fullName === 'Test Candidate' && lj.name === 'Test Candidate', 'teaser linkedin_json fullName/name salamat')
  ok(lj.headline === 'Data Analyst | SQL | Python', 'teaser current headline salamat (generated nahi)')
  ok(lj.pictureUrl === PHOTO && lj.profilePic === PHOTO && lj.photoUrl === PHOTO && lj.avatarUrl === PHOTO && lj.hasPicture === true,
    'teaser photo URL sab FE aliases mein salamat')
  ok(lj.url === URL_ && lj.linkedinUrl === URL_ && la.url === URL_, 'teaser profile url salamat (blank-check sach bolega)')
  ok(lj.connectionsCount === '500+' && lj.connections === '500+' && lj.followersCount === 812 && lj.followers === 812,
    'teaser connections/followers salamat')
  ok(lj.location === 'Austin, Texas, United States' && lj.experiencesCount === 1, 'teaser location + experiencesCount salamat')
  ok(la.dataAvailable === true && la.score === 72, 'teaser dataAvailable+score salamat (could-not-access jhooth band)')
  ok(sp.fullName === 'Test Candidate' && sp.pictureUrl === PHOTO && sp.headline === lj.headline && sp.connectionsCount === '500+',
    'teaser linkedin_agent.scrapedProfile identity subset salamat')
  ok(la.fullName === 'Test Candidate' && la.currentHeadline === lj.headline && la.profilePic === PHOTO && la.avatarUrl === PHOTO,
    'teaser linkedin_agent identity aliases salamat')
  ok(r.user_answers?.linkedin === URL_, 'teaser user_answers.linkedin url salamat')
  ok(lj.teaserIdentityOnly === true && sp.teaserIdentityOnly === true, 'identity subset marker laga')
  // Locked content leak nahi
  const f = flat(r)
  ok(!f.includes('OPT_HEADLINE_2_LOCKED') && !f.includes('OPT_HEADLINE_3_LOCKED'), 'headline options 2-3 locked, leak nahi')
  ok(f.includes('OPT_HEADLINE_1'), 'headline option 1 teaser-visible (purana contract)')
  ok(!f.includes('ABOUT_REWRITE_TAIL_LOCKED') && !f.includes('SUMMARY_REWRITE_LOCKED'), 'about/summary rewrite locked, leak nahi')
  ok(!f.includes('CURRENT_ABOUT_TEXT') && !f.includes('EXP_DESC_TEXT') && !('about' in lj) && !('experiences' in lj) && !('skills' in lj),
    'scraped detail (about/experiences/skills) teaser identity subset se bahar')
  ok(flat(input).includes('OPT_HEADLINE_3_LOCKED'), 'input report mutate nahi hua')
}

// 2. Scraped profile sirf scrapedProfile mein (linkedin_json null) — phir bhi identity
{
  const r = teaser({
    linkedin_json: null,
    linkedin_agent: {
      dataAvailable: true, score: 72, url: URL_,
      scrapedProfile: { name: 'Test Candidate', headline: 'Data Analyst | SQL', photoUrl: PHOTO, connections: 500, url: URL_, about: 'CURRENT_ABOUT_TEXT' },
      optimizations: { headlines: [{ headline: 'OPT_HEADLINE_1 Open to Work' }, { headline: 'OPT_HEADLINE_2_LOCKED' }] },
    },
  })
  ok(r.linkedin_json?.fullName === 'Test Candidate' && r.linkedin_json?.pictureUrl === PHOTO &&
     r.linkedin_json?.connectionsCount === 500 && r.linkedin_agent?.score === 72,
    'scrapedProfile-only shape se bhi identity+score salamat')
  ok(!flat(r).includes('CURRENT_ABOUT_TEXT') && !flat(r).includes('OPT_HEADLINE_2_LOCKED'), 'scrapedProfile-only: about/headline2 leak nahi')
}

// 3. Scrape nahi hua: honest reason/status/score-null, identity invent nahi
{
  const r = teaser({
    user_answers: { linkedin: URL_ },
    linkedin_json: null,
    linkedin_agent: {
      dataAvailable: false, status: 'not_assessed', reason: 'scrape_failed', score: null,
      scoreReason: 'You gave a LinkedIn URL, but we could not access that profile in this run',
      url: URL_, optimizedHeadlines: null, optimizations: null,
    },
  })
  ok(r.linkedin_agent?.dataAvailable === false && r.linkedin_agent?.score === null &&
     r.linkedin_agent?.reason === 'scrape_failed',
    'scrape_failed: dataAvailable/score/reason honest salamat')
  ok(!r.linkedin_json?.fullName && !r.linkedin_agent?.scrapedProfile?.fullName && !flat(r).includes(PHOTO),
    'scrape_failed: identity invent nahi hui')
  ok(r.linkedin_agent?.url === URL_ && r.user_answers?.linkedin === URL_,
    'scrape_failed: submitted url salamat (FE Blank/Unlinked jhooth nahi bolega, could-not-access honest rahega)')
}

// 4. URL diya hi nahi: not_provided honest, koi identity nahi
{
  const r = teaser({
    linkedin_json: null,
    linkedin_agent: { dataAvailable: false, status: 'not_assessed', reason: 'not_provided', score: null, url: null },
  })
  ok(r.linkedin_agent?.dataAvailable === false && r.linkedin_agent?.reason === 'not_provided' && !r.linkedin_json,
    'not_provided: honest state, linkedin_json invent nahi')
}

// 5. Resume-inferred profile ko verified scraped nahi bolenge
{
  const r = teaser({
    linkedin_json: { fullName: 'Test Candidate', headline: 'Data Analyst', pictureUrl: PHOTO, url: URL_, inferredFromResume: true },
    linkedin_agent: { dataAvailable: true, inferredFromResume: true, score: 72, url: URL_ },
  })
  ok(!r.linkedin_json?.fullName && !r.linkedin_agent?.scrapedProfile,
    'inferred-from-resume: identity verified bolke restore nahi')
}

// 6. Unsafe photo (http/private) restore nahi, baaki identity salamat
{
  const r = teaser({
    linkedin_json: { fullName: 'Test Candidate', headline: 'Data Analyst', pictureUrl: 'http://169.254.169.254/photo.jpg', url: URL_, connectionsCount: 500 },
    linkedin_agent: { dataAvailable: true, score: 72, url: URL_ },
  })
  ok(r.linkedin_json?.fullName === 'Test Candidate' && !r.linkedin_json?.pictureUrl && !flat(r).includes('169.254'),
    'unsafe photo URL teaser mein nahi, naam salamat')
}

// 7. Mapper placeholders (Not Specified / N/A) identity nahi bante
{
  const r = teaser({
    linkedin_json: { fullName: 'Not Specified', headline: 'Not Specified', pictureUrl: '', url: URL_, connectionsCount: 'N/A', location: 'Not Specified' },
    linkedin_agent: { dataAvailable: false, status: 'not_assessed', reason: 'scrape_failed', score: null, url: URL_ },
  })
  ok(!r.linkedin_json?.fullName && r.linkedin_agent?.reason === 'scrape_failed' && r.linkedin_agent?.url === URL_,
    'placeholder profile: identity invent nahi, honest reason+url salamat')
}

// 8. Assessed score hai par identity fields gayab: score/url salamat, naam invent nahi
{
  const r = teaser({
    linkedin_json: null,
    linkedin_agent: { dataAvailable: true, score: 72, url: URL_, optimizations: { headlines: [{ headline: 'OPT_HEADLINE_1 Open to Work' }, { headline: 'OPT_HEADLINE_2_LOCKED' }] } },
  })
  ok(r.linkedin_agent?.dataAvailable === true && r.linkedin_agent?.score === 72 && r.linkedin_agent?.url === URL_ &&
     !r.linkedin_json?.fullName && !flat(r).includes('OPT_HEADLINE_2_LOCKED'),
    'assessed bina identity: score/url salamat, identity invent nahi, headline2 locked')
}

// 9. Unlocked report untouched (full scraped detail waisa hi)
{
  const full = redactReportForTeaser(scrapedReport(), { teaserModeEnabled: true, reportUnlocked: true })
  ok(full.linkedin_json?.about?.includes('CURRENT_ABOUT_TEXT') && flat(full).includes('OPT_HEADLINE_3_LOCKED'),
    'unlocked: full report passthrough')
}

console.log(`\nPASS ${n}/${n} teaser LinkedIn identity checks`)
