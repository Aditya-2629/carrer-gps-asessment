/**
 * Resume rewrite foolproof edge-case suite (deterministic + STUB LLM).
 * Run: node backend/tests/verify_resume_rewrite_foolproof.js
 *
 * All resumes are labelled SAMPLE data (fictional). No live LLM call runs:
 * the writer/critic are scripted stubs injected via llmGenerate, clearly
 * labelled STUB below. Live GPT-OSS 120B behaviour still needs a real-key
 * run (see qualityGate.critic degraded flag for honest failure surfacing).
 *
 * Covers: bullet styles, heading variants, section preservation, fresher,
 * career switcher, very long/short, two-column text, table text,
 * current+past jobs, irregular tense, skill-in-skills-only, metrics
 * present/absent, brief JD evidence, code checks, critic pass/issues/
 * degraded, full pipeline fix rounds, weaver guard revert/degraded.
 */
import assert from 'node:assert/strict'
import { ResumeNormalizer } from '../agents/resume/resumeAgent.normalizer.js'
import {
  detectVerbTense, checkBulletTense, buildRewriteBrief, checkRewrite, buildAdminFlags,
} from '../agents/resume/validation/rewriteGuards.js'
import { runRewriteCritic, parseCriticVerdict } from '../agents/resume/validation/rewriteCritic.js'
import { buildFullResumeRewritePrompt, runFullResumeRewritePass } from '../agents/resume/synthesis/fullResumeRewrite.js'
import { batchWeaveBulletsWithLLM } from '../agents/resume/market/smartKeywordWeaver.js'

let passed = 0
let failed = 0
const failures = []
function check(name, fn) {
  try {
    fn()
    passed += 1
    console.log(`  PASS ${name}`)
  } catch (err) {
    failed += 1
    failures.push(`${name}: ${err.message}`)
    console.log(`  FAIL ${name}: ${err.message}`)
  }
}
async function checkAsync(name, fn) {
  try {
    await fn()
    passed += 1
    console.log(`  PASS ${name}`)
  } catch (err) {
    failed += 1
    failures.push(`${name}: ${err.message}`)
    console.log(`  FAIL ${name}: ${err.message}`)
  }
}
const bulletsOf = (c) => (c.experiences || c.experience || []).flatMap((e) => (e.bullets || []).map((b) => b.text || b))
const expsOf = (c) => c.experiences || c.experience || []

console.log('== tense detection (irregular verbs included) ==')
check('irregular past: went/did/has->had/built/led/caught', () => {
  assert.equal(detectVerbTense('went').tense, 'past')
  assert.equal(detectVerbTense('did').tense, 'past')
  assert.equal(detectVerbTense('had').tense, 'past')
  assert.equal(detectVerbTense('built').tense, 'past')
  assert.equal(detectVerbTense('led').tense, 'past')
  assert.equal(detectVerbTense('caught').tense, 'past')
  assert.equal(detectVerbTense('has').tense, 'present')
  assert.equal(detectVerbTense('builds').tense, 'present')
  assert.equal(detectVerbTense('building').tense, 'gerund')
  assert.equal(detectVerbTense('cut').tense, 'either')
  assert.equal(detectVerbTense('dashboard').tense, 'unknown')
})
check('current role: past opener flagged, present clean', () => {
  assert.ok(checkBulletTense('Built SQL reports for operations teams', 'present').length > 0)
  assert.equal(checkBulletTense('Build SQL reports for operations teams', 'present').length, 0)
  assert.ok(checkBulletTense('Has led the reporting migration', 'past').length > 0)
})
check('past role: present + secondary verb flagged', () => {
  assert.ok(checkBulletTense('Build SQL reports and review dashboards', 'past').length >= 1)
  assert.ok(checkBulletTense('Built SQL reports and review dashboards weekly', 'past').length >= 1)
  assert.equal(checkBulletTense('Built SQL reports and reviewed dashboards weekly', 'past').length, 0)
  assert.equal(checkBulletTense('Cut report turnaround by automating Excel refreshes', 'past').length, 0)
  assert.equal(checkBulletTense('Cut report turnaround by automating Excel refreshes', 'present').length, 0)
})

console.log('== brief: code gives information, prompt stays light ==')
const sampleCanonical = {
  summary: { text: 'Data Analyst working with SQL reporting.' },
  experiences: [
    {
      role: 'Data Analyst', company: 'SampleCorp', dates: 'Jan 2023 - Present', isCurrent: true,
      bullets: [
        { id: 'experience_0_b0', text: 'Built SQL reports and dashboards for operations teams' },
        { id: 'experience_0_b1', text: 'Partnered with stakeholders on requirements and acceptance criteria' },
      ],
    },
    {
      role: 'Junior Analyst', company: 'OldSampleCo', dates: 'Jan 2021 - Dec 2022', isCurrent: false,
      bullets: [{ id: 'experience_1_b0', text: 'Cleaned Excel data for monthly reporting packs, saving 5 hours weekly' }],
    },
  ],
  projects: [{ name: 'Sample Project', dates: 'Jan 2024 - Mar 2024', bullets: [{ id: 'projects_0_b0', text: 'Built a sample sales dashboard' }] }],
  skills: ['SQL', 'Excel', 'Power BI'],
  certifications: [{ name: 'Google Data Analytics Certificate' }],
  achievements: [{ text: 'Won Sample Hackathon 2024' }],
  languages: [{ text: 'English, Hindi' }],
  links: [{ label: 'Portfolio', url: 'https://sample.example.com/portfolio' }],
  education: [{ degree: 'B.S. Statistics', school: 'Sample University', dates: '2022' }],
}
check('brief carries real JD counts, anchors, metric fit, role tense', () => {
  const { brief, messages } = buildFullResumeRewritePrompt({
    canonicalResume: sampleCanonical,
    targetRole: 'Data Analyst',
    verifiedYoe: '',
    skillsToProve: ['Power BI'],
    missingSkillsEvidence: [
      { keyword: 'Tableau', count: 20, totalJds: 50 },
      { keyword: 'Kubernetes', count: 8, totalJds: 50 },
    ],
    jdSampleSize: 50,
  })
  const tableau = brief.missingSkills.find((s) => s.skill === 'Tableau')
  assert.equal(tableau.jdEvidence.label, 'in 20 of 50 JDs')
  assert.ok(tableau.suggestedBullets.length > 0, 'Tableau should anchor to dashboard bullet')
  const k8s = brief.missingSkills.find((s) => s.skill === 'Kubernetes')
  assert.equal(k8s.suggestedBullets.length, 0)
  assert.match(k8s.guidance, /Do not force/)
  assert.equal(brief.roles[0].tense, 'present')
  assert.equal(brief.roles[1].tense, 'past')
  assert.match(brief.yoeGuidance, /NOT verified/)
  const fit = Object.fromEntries(brief.metricFit.map((m) => [m.bulletId, m.fit]))
  assert.equal(fit.experience_1_b0, 'preserve_existing')
  assert.ok(['volume_or_count', 'time_or_speed', 'percentage_outcome'].includes(fit.experience_0_b0))
  assert.equal(fit.experience_0_b1, 'qualitative_only')
  assert.ok(brief.sectionsToPreserve.certifications.length === 1)
  // Light prompt: system rules well under the old heavy prompt size.
  assert.ok(messages[0].content.length < 6000, `system prompt ${messages[0].content.length} chars`)
  assert.match(messages[1].content, /in 20 of 50 JDs/)
})

console.log('== code checks catch, never write ==')
const baseBullet = {
  bulletId: 'experience_0_b0', section: 'experience', company: 'SampleCorp',
  isCurrentRole: true, original: 'Built SQL reports and dashboards for operations teams',
  rewritten: 'Build SQL reports and Power BI dashboards for operations teams',
  isNewAdded: false, addedMetrics: [], addedKeywords: ['Power BI'], metricStatus: 'none',
}
check('clean bullet passes; faltu skill is review, not silent fix', () => {
  const clean = checkRewrite({ bullets: [baseBullet], brief: buildRewriteBrief({ bulletItems: [{ bulletId: baseBullet.bulletId, section: 'experience', company: 'SampleCorp', roleTitle: 'Data Analyst', dates: 'Jan 2023 - Present', isCurrentRole: true, text: baseBullet.original }], skillsToProve: ['Power BI'] }) })
  assert.equal(clean.errors.length, 0)
  const faltu = checkRewrite({ bullets: [{ ...baseBullet, rewritten: 'Build SQL reports with Kubernetes for operations teams', addedKeywords: ['Kubernetes'] }] })
  assert.ok(faltu.reviews.some((i) => i.type === 'skill_no_sense'))
})
check('invented experience / dropped number / unflagged metric / YOE', () => {
  const invented = checkRewrite({ bullets: [{ ...baseBullet, rewritten: 'Lead a blockchain trading platform serving crypto exchanges worldwide' }] })
  assert.ok(invented.errors.some((i) => i.type === 'invented_experience'))
  const dropped = checkRewrite({ bullets: [{ ...baseBullet, original: 'Cleaned Excel data, saving 5 hours weekly', rewritten: 'Clean Excel data for monthly reporting packs', addedKeywords: [] }] })
  assert.ok(dropped.errors.some((i) => i.type === 'dropped_number'))
  const unflagged = checkRewrite({ bullets: [{ ...baseBullet, rewritten: 'Build SQL reports for 40 operations teams monthly', addedKeywords: [] }] })
  assert.ok(unflagged.errors.some((i) => i.type === 'metric_unflagged'))
  const flagged = checkRewrite({ bullets: [{ ...baseBullet, rewritten: 'Build SQL reports for 40 operations teams monthly', addedKeywords: [], addedMetrics: ['40 operations teams'], metricStatus: 'suggested_unverified', needsConfirmation: true }] })
  assert.ok(!flagged.errors.some((i) => i.type === 'metric_unflagged'))
  const yoe = checkRewrite({ bullets: [baseBullet], summary: 'Data Analyst with 9 years of experience.', originalSummary: 'Data Analyst.', verifiedYoe: '3+ years' })
  assert.ok(yoe.errors.some((i) => i.type === 'yoe_invented'))
  const yoeUnknown = checkRewrite({ bullets: [baseBullet], summary: 'Data Analyst with 9 years of experience.', originalSummary: 'Data Analyst.', verifiedYoe: '' })
  assert.ok(yoeUnknown.errors.some((i) => i.type === 'yoe_invented'))
})
check('section loss + project overscale + new bullet rules', () => {
  const loss = checkRewrite({
    canonicalResume: sampleCanonical, bullets: [baseBullet],
    outputSections: { certifications: [], achievements: [], languages: [], links: [], education: sampleCanonical.education, projects: [{ name: 'Sample Project', dates: '' }] },
  })
  assert.ok(loss.errors.filter((i) => i.type === 'section_loss').length >= 4)
  const overscale = checkRewrite({ bullets: [{ ...baseBullet, section: 'projects', isCurrentRole: false, original: 'Built a sample sales dashboard', rewritten: 'Built a sample sales dashboard driving $2M revenue', addedKeywords: [], addedMetrics: ['$2M'], metricStatus: 'suggested_unverified' }] })
  assert.ok(overscale.errors.some((i) => i.type === 'metric_no_sense'))
  const newBad = checkRewrite({
    canonicalResume: sampleCanonical, existingSkills: ['SQL', 'Excel'],
    bullets: [{ bulletId: 'experience_0_new_1', section: 'experience', company: 'InventedCo', isCurrentRole: true, original: '', rewritten: 'Deploy Kubernetes clusters for production workloads', isNewAdded: true, addedMetrics: [], addedKeywords: ['Kubernetes'], metricStatus: 'none', needsConfirmation: false }],
  })
  assert.ok(newBad.errors.filter((i) => i.type === 'invented_experience').length >= 1)
  assert.ok(newBad.errors.some((i) => i.type === 'unflagged_new_bullet'))
  const flags = buildAdminFlags([{ ...baseBullet, addedMetrics: ['40 operations teams'], metricStatus: 'suggested_unverified' }])
  assert.equal(flags[0].kind, 'suggested_metric')
  assert.match(flags[0].action, /on the call/)
})

console.log('== critic: pass / issues / honest degraded (STUB LLM) ==')
await checkAsync('critic pass and issues parse; bad output degraded', async () => {
  const pass = await runRewriteCritic({ llmGenerate: async () => ({ text: '{"verdict":"pass","issues":[]}', actualModel: 'openai/gpt-oss-120b' }), bullets: [baseBullet] })
  assert.equal(pass.status, 'passed')
  assert.equal(pass.degraded, false)
  const issues = await runRewriteCritic({
    llmGenerate: async () => ({ text: JSON.stringify({ verdict: 'issues', issues: [{ bulletId: 'experience_0_b0', type: 'tense', detail: 'past opener in current role', fix: 'present tense' }] }) }),
    bullets: [baseBullet],
  })
  assert.equal(issues.status, 'issues_found')
  const bad = await runRewriteCritic({ llmGenerate: async () => ({ text: 'not json' }), bullets: [baseBullet] })
  assert.equal(bad.status, 'degraded')
  assert.equal(bad.degraded, true)
  const thrown = await runRewriteCritic({ llmGenerate: async () => { throw new Error('provider down') }, bullets: [baseBullet] })
  assert.equal(thrown.status, 'degraded')
  assert.match(thrown.reason, /provider down/)
  const slow = await runRewriteCritic({
    llmGenerate: () => new Promise((r) => setTimeout(() => r({ text: '{"verdict":"pass","issues":[]}' }), 200)),
    bullets: [baseBullet], timeoutMs: 30,
  })
  assert.equal(slow.status, 'degraded')
  assert.match(slow.reason, /timed out/)
  assert.equal(parseCriticVerdict('{"verdict":"pass","issues":[{"bulletId":null,"detail":"x"}]}').verdict, 'issues')
  assert.equal(parseCriticVerdict('{"verdict":"issues","issues":[]}'), null)
})

console.log('== full pipeline with STUB writer+critic ==')
await checkAsync('code error -> model fix round -> critic issue -> fix round -> gate', async () => {
  const calls = []
  // STUB LLM script: 1) rewrite with tense error, 2) code-check fix,
  // 3) critic flags generic, 4) critic fix. No live model involved.
  const script = [
    { // writer: past tense in current role + suggested metric properly listed
      rewrittenSummary: 'Data Analyst working with SQL reporting and dashboards.',
      categorizedSkills: { 'Data & Reporting': ['SQL', 'Excel', 'Power BI'] },
      bullets: [
        { bulletId: 'experience_0_b0', rewritten: 'Built SQL reports and Power BI dashboards for 40 operations teams', isNewAdded: false, addedMetrics: ['40 operations teams'], addedKeywords: ['Power BI'], focusNote: 'sample' },
        { bulletId: 'experience_0_b1', rewritten: 'Partner with stakeholders on requirements and acceptance criteria', isNewAdded: false, addedMetrics: [], addedKeywords: [], focusNote: 'sample' },
        { bulletId: 'experience_1_b0', rewritten: 'Cleaned Excel data for monthly reporting packs, saving 5 hours weekly', isNewAdded: false, addedMetrics: [], addedKeywords: [], focusNote: 'sample' },
        { bulletId: 'projects_0_b0', rewritten: 'Built a sample sales dashboard in Power BI', isNewAdded: false, addedMetrics: [], addedKeywords: ['Power BI'], focusNote: 'sample' },
      ],
    },
    { bullets: [{ bulletId: 'experience_0_b0', rewritten: 'Build SQL reports and Power BI dashboards for 40 operations teams', isNewAdded: false, addedMetrics: ['40 operations teams'], addedKeywords: ['Power BI'], focusNote: 'tense fixed by stub model' }] },
    { verdict: 'issues', issues: [{ bulletId: 'experience_0_b1', type: 'generic_bullet', detail: 'generic stakeholder phrasing', fix: 'name the specific artifacts' }] },
    { bullets: [{ bulletId: 'experience_0_b1', rewritten: 'Partner with operations stakeholders on reporting requirements and acceptance criteria for monthly packs', isNewAdded: false, addedMetrics: [], addedKeywords: [], focusNote: 'specific' }] },
  ]
  const llmGenerate = async (params) => {
    calls.push(params)
    assert.equal(params.model, 'openai/gpt-oss-120b')
    assert.equal(params.allowFallback, false)
    assert.equal(params.preferredProvider, 'openrouter')
    const next = script.shift()
    assert.ok(next, 'STUB script exhausted')
    return { text: JSON.stringify(next), provider: 'openrouter', actualModel: 'openai/gpt-oss-120b' }
  }
  const rw = await runFullResumeRewritePass({
    canonicalResume: sampleCanonical, targetRole: 'Data Analyst', verifiedYoe: '',
    skillsToProve: ['Power BI'],
    missingSkillsEvidence: [{ keyword: 'Tableau', count: 20, totalJds: 50 }],
    jdSampleSize: 50, llmGenerate,
  })
  assert.ok(rw, 'rewrite returned')
  assert.equal(rw.bullets.length, 4)
  assert.match(rw.bullets.find((b) => b.bulletId === 'experience_0_b0').rewritten, /^Build /)
  assert.equal(rw.qualityGate.critic.status, 'issues_found')
  assert.equal(rw.qualityGate.critic.fixAttempted, true)
  assert.equal(rw.qualityGate.retries.length, 2)
  assert.equal(rw.qualityGate.codeChecks.errors.length, 0)
  assert.ok(rw.adminFlags.some((f) => f.kind === 'suggested_metric'))
  assert.equal(rw.qualityGate.needsAdminReview, true) // suggested metric to verify on call
  assert.equal(rw.certifications.length, 1)
  assert.equal(rw.achievements.length, 1)
  assert.equal(rw.languages.length, 1)
  assert.equal(rw.links.length, 1)
  assert.equal(calls.length, 4)
})
await checkAsync('critic failure -> degraded flag, bullets still returned, no fake pass', async () => {
  let n = 0
  const llmGenerate = async () => {
    n += 1
    if (n === 1) {
      return { text: JSON.stringify({
        rewrittenSummary: 'Data Analyst working with SQL reporting.',
        categorizedSkills: { 'Data & Reporting': ['SQL', 'Excel', 'Power BI'] },
        bullets: [
          { bulletId: 'experience_0_b0', rewritten: 'Build SQL reports and dashboards for operations teams', isNewAdded: false, addedMetrics: [], addedKeywords: [], focusNote: 's' },
          { bulletId: 'experience_0_b1', rewritten: 'Partner with stakeholders on requirements and acceptance criteria', isNewAdded: false, addedMetrics: [], addedKeywords: [], focusNote: 's' },
          { bulletId: 'experience_1_b0', rewritten: 'Cleaned Excel data for monthly reporting packs, saving 5 hours weekly', isNewAdded: false, addedMetrics: [], addedKeywords: [], focusNote: 's' },
          { bulletId: 'projects_0_b0', rewritten: 'Built a sample sales dashboard', isNewAdded: false, addedMetrics: [], addedKeywords: [], focusNote: 's' },
        ],
      }), provider: 'openrouter', actualModel: 'openai/gpt-oss-120b' }
    }
    throw new Error('critic provider down (STUB)')
  }
  const rw = await runFullResumeRewritePass({ canonicalResume: sampleCanonical, targetRole: 'Data Analyst', llmGenerate })
  assert.ok(rw)
  assert.equal(rw.qualityGate.critic.status, 'degraded')
  assert.equal(rw.qualityGate.critic.degraded, true)
  assert.equal(rw.qualityGate.needsAdminReview, true)
})
await checkAsync('weaver guard: bad weave reverted, model failure unwoven+degraded (STUB)', async () => {
  const experiences = [{ role: 'Data Analyst', company: 'SampleCorp', dates: 'Jan 2021 - Dec 2022', bullets: ['Built SQL reports and dashboards for operations teams'] }]
  const badWeave = await batchWeaveBulletsWithLLM({
    experiences, targetSkills: ['Kubernetes'], targetRole: 'Data Analyst',
    llmGenerate: async () => ({ text: JSON.stringify({ rewrittenBullets: [{ bulletId: 'exp_001_b01', wovenSkills: ['Kubernetes'], rewrittenText: 'Build SQL reports with Kubernetes clusters for operations teams daily' }] }) }),
  })
  assert.equal(badWeave.tailoredExperiences[0].bullets[0], experiences[0].bullets[0])
  assert.ok(badWeave.weaveQualityGate.revertedBullets.length >= 1)
  const down = await batchWeaveBulletsWithLLM({
    experiences, targetSkills: ['Tableau'], targetRole: 'Data Analyst',
    llmGenerate: async () => { throw new Error('provider down (STUB)') },
  })
  assert.equal(down.tailoredExperiences[0].bullets[0], experiences[0].bullets[0])
  assert.equal(down.weaveQualityGate.degraded, true)
  assert.equal(down.totalKeywordsWoven, 0)
})

console.log('== normalizer edge resumes (SAMPLE data) ==')
const resumeWith = (bullets, extra = '') => `Sample Candidate
Data Analyst
sample@example.com | Chicago, IL

PROFESSIONAL SUMMARY
Data Analyst working with SQL reporting.

TECHNICAL SKILLS
SQL, Excel, Power BI

WORK EXPERIENCE
Data Analyst | SampleCorp | Jan 2023 - Present
${bullets}
${extra}
EDUCATION
B.S. Statistics, Sample University, 2022
`
check('bullet styles: dot / hyphen / numbered / no bullet', () => {
  for (const [label, text] of [
    ['dot', '• Built SQL reports for operations teams\n• Automated Excel dashboards for weekly reviews'],
    ['hyphen', '- Built SQL reports for operations teams\n- Automated Excel dashboards for weekly reviews'],
    ['numbered', '1. Built SQL reports for operations teams\n2. Automated Excel dashboards for weekly reviews'],
    ['nobullet', 'Built SQL reports for operations teams and shared them weekly.\nAutomated Excel dashboards for weekly business reviews.'],
  ]) {
    const c = ResumeNormalizer.normalize(resumeWith(text))
    assert.equal(bulletsOf(c).length, 2, `${label}: ${JSON.stringify(bulletsOf(c))}`)
    assert.equal(expsOf(c)[0].company, 'SampleCorp', label)
    assert.equal(expsOf(c)[0].isCurrent, true, label)
  }
})
check('heading variants + certs/achievements/languages/links preserved', () => {
  const c = ResumeNormalizer.normalize(`Sample Candidate
Data Analyst
sample@example.com

SKILLS
SQL, Excel

EXPERIENCE
Data Analyst | SampleCorp | Jan 2023 - Present
• Built SQL reports

Professional Certificates
Advanced Excel Certificate - LearnHub University

Certifications & Achievements
Google Data Analytics Certificate - Coursera
Won Sample Hackathon 2024

Spoken Languages
English (Fluent), Hindi (Native)

Online Profiles
Portfolio: https://sample.example.com/portfolio
Kaggle: https://kaggle.com/samplecandidate
`)
  assert.equal(c.certifications.length, 2, JSON.stringify(c.certifications))
  assert.equal(c.achievements.length, 1)
  assert.ok(JSON.stringify(c.languages).includes('Hindi'))
  assert.equal(c.links.length, 2)
  const c2 = ResumeNormalizer.normalize(resumeWith('• Built SQL reports', `
Certificates & Courses
Data Storytelling Certificate - VizSchool

Honors & Awards
Sample Employee of the Quarter 2023
`))
  assert.ok(JSON.stringify(c2.certifications).includes('Data Storytelling'), JSON.stringify(c2.certifications))
  assert.ok(JSON.stringify(c2.achievements).includes('Employee of the Quarter'), JSON.stringify(c2.achievements))
})
check('fresher: projects + education, no experience, no crash', () => {
  const c = ResumeNormalizer.normalize(`Sample Fresher
sample@example.com

SUMMARY
Recent graduate seeking data analyst role.

SKILLS
SQL, Python, Excel

PROJECTS
Sales Dashboard (Jan 2024 - Mar 2024)
• Built Power BI dashboard from sample sales data
• Wrote SQL queries to clean 10K records

EDUCATION
B.Tech Computer Science, Sample Institute, 2024
`)
  assert.equal(expsOf(c).length, 0)
  assert.equal(c.projects.length, 1)
  assert.equal(c.projects[0].dates, 'Jan 2024 - Mar 2024')
  assert.equal((c.projects[0].bullets || []).length, 2)
  assert.match(JSON.stringify(c.education), /B\.Tech/)
})
check('career switcher: old-domain role preserved alongside new', () => {
  const c = ResumeNormalizer.normalize(`Sample Switcher
sample@example.com

SKILLS
SQL, Excel, Teaching

WORK EXPERIENCE
Data Analyst Intern | SampleCorp | Jan 2024 - Present
• Built SQL reports for operations teams
School Teacher | Sample School | Jan 2019 - Dec 2023
• Taught mathematics to 120 students across 4 classes
• Led the school science exhibition committee
`)
  assert.equal(expsOf(c).length, 2, JSON.stringify(expsOf(c).map((e) => e.role)))
  assert.equal(expsOf(c)[0].isCurrent, true)
  assert.equal(expsOf(c)[1].isCurrent, false)
  assert.ok(bulletsOf(c).some((b) => b.includes('Taught mathematics')))
})
check('very long resume: 6 roles x 8 bullets preserved', () => {
  let text = 'Sample Long\nsample@example.com\n\nSKILLS\nSQL, Excel\n\nWORK EXPERIENCE\n'
  for (let r = 0; r < 6; r += 1) {
    text += `Data Analyst | SampleCorp${r} | Jan ${2018 + r} - Dec ${2018 + r}\n`
    for (let b = 0; b < 8; b += 1) text += `• Built SQL report number ${b} for team ${r} operations\n`
  }
  text += '\nEDUCATION\nB.S. Statistics, Sample University, 2017\n'
  const c = ResumeNormalizer.normalize(text)
  assert.equal(expsOf(c).length, 6, JSON.stringify(expsOf(c).map((e) => e.company)))
  assert.equal(bulletsOf(c).length, 48)
})
check('very short resume: no crash, skills kept', () => {
  const c = ResumeNormalizer.normalize('Sample Candidate\nsample@example.com\n\nSKILLS\nSQL, Excel\n')
  assert.equal(expsOf(c).length, 0)
  assert.ok(JSON.stringify(c.skills).includes('SQL'))
})
check('two-column pipe-interleaved text de-interleaved', () => {
  const c = ResumeNormalizer.normalize(`Sample Candidate | Data Analyst
sample@example.com | Chicago, IL
SKILLS | WORK EXPERIENCE
SQL, Excel, Power BI | Data Analyst, SampleCorp, Jan 2023 - Present
Python, Tableau | Built SQL reports for operations teams
LANGUAGES | Automated Excel dashboards for weekly reviews
English, Hindi | EDUCATION
CERTIFICATIONS | B.S. Statistics, Sample University, 2022
Google Data Analytics Certificate |
`)
  assert.equal(expsOf(c).length, 1)
  assert.equal(expsOf(c)[0].role, 'Data Analyst')
  assert.equal(expsOf(c)[0].company, 'SampleCorp')
  assert.equal(bulletsOf(c).length, 2)
  assert.ok(JSON.stringify(c.skills).includes('Tableau'))
  assert.equal(c.certifications.length, 1)
  assert.ok(JSON.stringify(c.languages).includes('Hindi'))
  assert.match(JSON.stringify(c.education), /B\.S\. Statistics/)
})
check('table-like pipe text preserved', () => {
  const c = ResumeNormalizer.normalize(`Sample Candidate
Data Analyst
sample@example.com

SKILLS
SQL | Excel | Power BI

EXPERIENCE
Data Analyst | SampleCorp | Jan 2023 - Present
• Built SQL reports | 40 reports monthly
• Automated dashboards | saved 5 hours weekly

EDUCATION
B.S. Statistics | Sample University | 2022
`)
  assert.equal(bulletsOf(c).length, 2)
  assert.equal(expsOf(c)[0].company, 'SampleCorp')
  assert.match(JSON.stringify(c.education), /B\.S\. Statistics/)
})
check('current + past jobs, irregular tense originals preserved', () => {
  const c = ResumeNormalizer.normalize(`Sample Candidate
sample@example.com

SKILLS
SQL, Excel

WORK EXPERIENCE
Data Analyst | SampleCorp | Jan 2023 - Present
• Lead weekly reporting reviews with operations stakeholders
Junior Analyst | OldSampleCo | Jan 2021 - Dec 2022
• Went to client sites and did manual data checks
• Has reconciled monthly packs for finance teams
`)
  assert.equal(expsOf(c).length, 2)
  assert.equal(expsOf(c)[0].isCurrent, true)
  assert.equal(expsOf(c)[1].isCurrent, false)
  assert.ok(bulletsOf(c).some((b) => b.includes('Went to client sites')))
  // Guards catch the irregular-tense mistakes in a rewrite of these.
  assert.ok(checkBulletTense('Went to client sites and did manual data checks', 'present').length > 0)
  assert.ok(checkBulletTense('Has reconciled monthly packs for finance teams', 'past').length > 0)
})
check('skill in Skills section only: canonical keeps it, bullets do not claim it', () => {
  const c = ResumeNormalizer.normalize(resumeWith('• Built SQL reports for operations teams'))
  assert.ok(JSON.stringify(c.skills).includes('Power BI'))
  assert.ok(!bulletsOf(c).join(' ').includes('Power BI'))
  const brief = buildRewriteBrief({
    bulletItems: [{ bulletId: 'experience_0_b0', section: 'experience', company: 'SampleCorp', roleTitle: 'Data Analyst', dates: 'Jan 2023 - Present', isCurrentRole: true, text: 'Built SQL reports for operations teams' }],
    skillsToProve: ['Power BI'],
  })
  assert.equal(brief.skillsToProve[0].source, 'in_skills_section_not_proven_in_bullets')
})
check('metrics already present vs absent drive metricFit', () => {
  const brief = buildRewriteBrief({
    bulletItems: [
      { bulletId: 'a', section: 'experience', company: 'X', roleTitle: 'Analyst', dates: '', isCurrentRole: false, text: 'Reduced reporting time by 30% across 12 dashboards' },
      { bulletId: 'b', section: 'experience', company: 'X', roleTitle: 'Analyst', dates: '', isCurrentRole: false, text: 'Partnered with stakeholders on requirements' },
    ],
  })
  assert.equal(brief.metricFit[0].fit, 'preserve_existing')
  assert.equal(brief.metricFit[1].fit, 'qualitative_only')
})


console.log('== adversarial round: writer misbehaviour (STUB LLM) ==')
await checkAsync('missing bullets backfilled, missing-skill new bullet dropped, summary YOE fixed', async () => {
  const script = [
    { // writer omits 2 bullets, invents YOE, adds new bullet for missing skill
      rewrittenSummary: 'Data Analyst with 9 years of experience in SQL reporting.',
      categorizedSkills: { 'Data & Reporting': ['SQL', 'Excel', 'Power BI'] },
      bullets: [
        { bulletId: 'experience_0_b0', rewritten: 'Build SQL reports and Tableau dashboards for operations teams', isNewAdded: false, addedMetrics: [], addedKeywords: ['Tableau'], focusNote: 's' },
        { bulletId: 'experience_0_new_1', rewritten: 'Build Tableau dashboards for executive reviews', isNewAdded: true, section: 'experience', company: 'SampleCorp', addedMetrics: [], addedKeywords: ['Tableau'], focusNote: 's' },
      ],
    },
    // targeted retry for the 2 omitted bullets (STUB returns them rewritten)
    { bullets: [
      { bulletId: 'experience_0_b1', rewritten: 'Partner with stakeholders on requirements and acceptance criteria', isNewAdded: false, addedMetrics: [], addedKeywords: [], focusNote: 's' },
      { bulletId: 'experience_1_b0', rewritten: 'Cleaned Excel data for monthly reporting packs, saving 5 hours weekly', isNewAdded: false, addedMetrics: [], addedKeywords: [], focusNote: 's' },
      { bulletId: 'projects_0_b0', rewritten: 'Built a sample sales dashboard', isNewAdded: false, addedMetrics: [], addedKeywords: [], focusNote: 's' },
    ] },
    // code-check fix round (summary YOE): model fixes summary
    { fixedSummary: 'Data Analyst working with SQL reporting and dashboards.', bullets: [] },
    { verdict: 'pass', issues: [] },
  ]
  const rw = await runFullResumeRewritePass({
    canonicalResume: sampleCanonical, targetRole: 'Data Analyst', verifiedYoe: '',
    missingSkillsEvidence: [{ keyword: 'Tableau', count: 20, totalJds: 50 }], jdSampleSize: 50,
    llmGenerate: async () => ({ text: JSON.stringify(script.shift()), provider: 'openrouter', actualModel: 'openai/gpt-oss-120b' }),
  })
  assert.ok(rw)
  assert.equal(rw.bullets.filter((b) => !b.isNewAdded).length, 4, 'all original bullets present (backfill)')
  assert.ok(!rw.bullets.some((b) => b.isNewAdded), 'new bullet for missing-only skill dropped')
  assert.ok(!/9 years/.test(rw.rewrittenSummary), rw.rewrittenSummary)
  assert.ok(rw.bullets.find((b) => b.bulletId === 'experience_0_b0').addedKeywords.includes('Tableau'))
})
await checkAsync('critic issue on unknown bullet -> needsAdminReview, no fake clean', async () => {
  const script = [
    {
      rewrittenSummary: 'Data Analyst working with SQL reporting.',
      categorizedSkills: { 'Data & Reporting': ['SQL', 'Excel', 'Power BI'] },
      bullets: [
        { bulletId: 'experience_0_b0', rewritten: 'Build SQL reports and dashboards for operations teams', isNewAdded: false, addedMetrics: [], addedKeywords: [], focusNote: 's' },
        { bulletId: 'experience_0_b1', rewritten: 'Partner with stakeholders on requirements and acceptance criteria', isNewAdded: false, addedMetrics: [], addedKeywords: [], focusNote: 's' },
        { bulletId: 'experience_1_b0', rewritten: 'Cleaned Excel data for monthly reporting packs, saving 5 hours weekly', isNewAdded: false, addedMetrics: [], addedKeywords: [], focusNote: 's' },
        { bulletId: 'projects_0_b0', rewritten: 'Built a sample sales dashboard', isNewAdded: false, addedMetrics: [], addedKeywords: [], focusNote: 's' },
      ],
    },
    { verdict: 'issues', issues: [{ bulletId: 'no_such_bullet', type: 'generic_bullet', detail: 'unknown', fix: 'fix it' }] },
    { bullets: [] },
  ]
  const rw = await runFullResumeRewritePass({
    canonicalResume: sampleCanonical, targetRole: 'Data Analyst',
    llmGenerate: async () => ({ text: JSON.stringify(script.shift()), provider: 'openrouter', actualModel: 'openai/gpt-oss-120b' }),
  })
  assert.equal(rw.qualityGate.needsAdminReview, true)
})
await checkAsync('fresher projects-only rewrite + very long rewrite (48 bullets, STUB)', async () => {
  const fresher = {
    summary: { text: 'Recent graduate.' }, experiences: [],
    projects: [{ name: 'Sales Dashboard', dates: 'Jan 2024 - Mar 2024', bullets: [{ id: 'projects_0_b0', text: 'Built Power BI dashboard from sample sales data' }] }],
    skills: ['SQL', 'Power BI'], certifications: [], achievements: [], languages: [], links: [], education: [],
  }
  const script = [
    { rewrittenSummary: 'Data Analyst fresher with SQL and Power BI project work.', categorizedSkills: { Data: ['SQL', 'Power BI'] },
      bullets: [{ bulletId: 'projects_0_b0', rewritten: 'Built a Power BI sales dashboard from sample sales data', isNewAdded: false, addedMetrics: [], addedKeywords: [], focusNote: 's' }] },
    { verdict: 'pass', issues: [] },
  ]
  const rw = await runFullResumeRewritePass({
    canonicalResume: fresher, targetRole: 'Data Analyst',
    llmGenerate: async () => ({ text: JSON.stringify(script.shift()), provider: 'openrouter', actualModel: 'openai/gpt-oss-120b' }),
  })
  assert.equal(rw.bullets.length, 1)
  assert.equal(rw.qualityGate.critic.status, 'passed')

  const longCanonical = { summary: { text: 'Analyst.' }, experiences: [], projects: [], skills: ['SQL'], certifications: [], achievements: [], languages: [], links: [], education: [] }
  for (let r = 0; r < 6; r += 1) {
    longCanonical.experiences.push({
      role: 'Data Analyst', company: `SampleCorp${r}`, dates: `Jan ${2018 + r} - Dec ${2018 + r}`, isCurrent: false,
      bullets: Array.from({ length: 8 }, (_, b) => ({ id: `experience_${r}_b${b}`, text: `Built SQL report number ${b} for team ${r} operations` })),
    })
  }
  let call = 0
  const rwLong = await runFullResumeRewritePass({
    canonicalResume: longCanonical, targetRole: 'Data Analyst',
    llmGenerate: async (params) => {
      call += 1
      if (call === 1) {
        const user = JSON.parse(params.messages[1].content)
        return { text: JSON.stringify({
          rewrittenSummary: 'Data Analyst with SQL reporting experience.',
          categorizedSkills: { Data: ['SQL'] },
          bullets: user.bullets.map((b) => ({ bulletId: b.bulletId, rewritten: b.text, isNewAdded: false, addedMetrics: [], addedKeywords: [], focusNote: 's' })),
        }), provider: 'openrouter', actualModel: 'openai/gpt-oss-120b' }
      }
      return { text: '{"verdict":"pass","issues":[]}', provider: 'openrouter', actualModel: 'openai/gpt-oss-120b' }
    },
  })
  assert.equal(rwLong.bullets.length, 48)
})
check('more heading variants + unicode bullets + year-only dates', () => {
  const c = ResumeNormalizer.normalize(`Sample Candidate
sample@example.com

Core Competencies:
SQL, Excel

Employment History
Data Analyst | SampleCorp | 2023 - Present
▪ Built SQL reports for operations teams
– Automated Excel dashboards for weekly reviews

Academic Background
B.S. Statistics, Sample University, 2022

Credentials
Google Data Analytics Certificate

Awards
Sample Star Performer 2023
`)
  assert.equal(bulletsOf(c).length, 2, JSON.stringify(bulletsOf(c)))
  assert.equal(expsOf(c)[0].isCurrent, true)
  assert.ok(JSON.stringify(c.skills).includes('SQL'))
  assert.ok(JSON.stringify(c.certifications).includes('Google'))
  assert.ok(JSON.stringify(c.achievements).includes('Star Performer'))
  assert.match(JSON.stringify(c.education), /B\.S\. Statistics/)
})

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) {
  console.error(failures.join('\n'))
  process.exit(1)
}
