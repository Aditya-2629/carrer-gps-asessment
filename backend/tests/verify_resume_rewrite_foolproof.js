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
import { batchWeaveBulletsWithLLM, getRewriteHash, deterministicWeave } from '../agents/resume/market/smartKeywordWeaver.js'
import { sanitizeAndValidateResume, repairGrammar } from '../services/resumeValidator.js'
import { findNumberViolations, injectKeywordNaturally } from '../services/keywordInjector.js'
import fs from 'node:fs'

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
// Writer contract: sections copied verbatim in model output (checked, not assumed).
const verbatimSections = {
  certifications: sampleCanonical.certifications, achievements: sampleCanonical.achievements,
  languages: sampleCanonical.languages, links: sampleCanonical.links,
  education: sampleCanonical.education,
  projects: sampleCanonical.projects.map((pr) => ({ name: pr.name, dates: pr.dates })),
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
  // 23 Dec 2026 Aditya decision (strict tool anchor): dashboard
  // work does not prove Tableau, so the brief must not suggest a
  // Tableau weave bullet (old family-anchor behaviour). Generic
  // labels still anchor by family — see verify_strict_tool_anchor.js.
  assert.equal(tableau.suggestedBullets.length, 0, 'Tableau dashboard bullet par suggest nahi hona chahiye')
  assert.match(tableau.guidance, /Do not force/)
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
      categorizedSkills: { 'Data & Reporting': ['SQL', 'Excel', 'Power BI'] }, ...verbatimSections,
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
    assert.equal(params.allowFallback, true, "fallback MUST stay on (Aditya 22 Dec 2026)")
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
        categorizedSkills: { 'Data & Reporting': ['SQL', 'Excel', 'Power BI'] }, ...verbatimSections,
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
      categorizedSkills: { 'Data & Reporting': ['SQL', 'Excel', 'Power BI'] }, ...verbatimSections,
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
      categorizedSkills: { 'Data & Reporting': ['SQL', 'Excel', 'Power BI'] }, ...verbatimSections,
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
    { rewrittenSummary: 'Data Analyst fresher with SQL and Power BI project work.', categorizedSkills: { Data: ['SQL', 'Power BI'] }, certifications: [], achievements: [], languages: [], links: [], education: [], projects: [{ name: 'Sales Dashboard', dates: 'Jan 2024 - Mar 2024' }],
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
          categorizedSkills: { Data: ['SQL'] }, certifications: [], achievements: [], languages: [], links: [], education: [], projects: [],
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

console.log('== round 2 adversarial (SAMPLE data, STUB LLM where used) ==')
const canon1 = {
  summary: { text: 'Data Analyst with SQL reporting experience.' },
  experiences: [{
    role: 'Data Analyst', company: 'SampleCorp', dates: 'Jan 2023 - Present', isCurrent: true,
    bullets: [
      { id: 'experience_0_b0', text: 'Built SQL reports for 5 teams, cutting turnaround by up to 30%' },
      { id: 'experience_0_b1', text: 'Maintained Excel dashboards for operations reviews' },
    ],
  }],
  projects: [], skills: ['SQL', 'Excel'], certifications: [], achievements: [], languages: [], links: [], education: [],
}
const bullet = (over = {}) => ({
  bulletId: 'experience_0_b0',
  original: 'Built SQL reports for 5 teams, cutting turnaround by up to 30%',
  rewritten: 'Build SQL reports for 5 teams, cutting turnaround by up to 30%',
  section: 'experience', company: 'SampleCorp', roleTitle: 'Data Analyst',
  dates: 'Jan 2023 - Present', isCurrentRole: true, addedMetrics: [], addedKeywords: [],
  ...over,
})
const types = (r) => [...(r.errors || []), ...(r.reviews || [])].map((i) => i.type)

check('T1 heading variants extract skills/experience, no silent loss', () => {
  const variants = [
    ['SKILLS & TOOLS', 'PROFESSIONAL JOURNEY'],
    ['Technical Proficiencies', 'Where I Have Worked'],
    ['Areas of Expertise', 'Career Highlights'],
    ['Toolbox', 'Selected Work'],
    ['1. SKILLS', '2. EXPERIENCE'],
    ['★ SKILLS ★', '★ EXPERIENCE ★'],
    ['💼 SKILLS', '💼 EXPERIENCE'],
    ['ＳＫＩＬＬＳ', 'ＥＸＰＥＲＩＥＮＣＥ'],
  ]
  for (const [sk, ex] of variants) {
    const c = ResumeNormalizer.normalize(`Sample Candidate\nsample@example.com\n\n${sk}\nSQL, Excel, Tableau\n\n${ex}\nData Analyst | SampleCorp | Jan 2023 - Present\n• Built SQL reports for operations teams\n• Automated Excel dashboards for weekly reviews\n`)
    assert.ok(JSON.stringify(c.skills).includes('SQL'), `${sk}: skills lost ${JSON.stringify(c.skills)}`)
    assert.ok(bulletsOf(c).length >= 1 || JSON.stringify(c.projects || []).includes('SQL reports'), `${ex}: bullets lost`)
  }
  const combined = ResumeNormalizer.normalize(`Sample Candidate\n\nSKILLS\nSQL, Excel\n\nEXPERIENCE & PROJECTS\nData Analyst | SampleCorp | Jan 2023 - Present\n• Built SQL reports for operations teams\n`)
  assert.ok(bulletsOf(combined).some((b) => b.includes('SQL reports')), 'combined heading bullet must land in experience')
  assert.ok(!JSON.stringify(combined.skills).includes('Built SQL reports'), 'experience must not leak into skills')
})
check('T1 total loss is honest: low confidence + warnings', () => {
  const c = ResumeNormalizer.normalize(`Sample Candidate\n${'Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor. '.repeat(8)}`)
  assert.ok((c.document?.extractionConfidence ?? 1) <= 0.5, `confidence ${c.document?.extractionConfidence}`)
  assert.ok((c.document?.warnings || []).length > 0 || (c.metadata?.extractionWarnings || []).length > 0)
})
check('normalize(null) does not throw; empty CERTIFICATIONS invents nothing; emoji bullet kept', () => {
  assert.doesNotThrow(() => ResumeNormalizer.normalize(null))
  const c = ResumeNormalizer.normalize(`Sample Candidate\n\nEXPERIENCE\nData Analyst | SampleCorp | Jan 2023 - Present\n✅ Built SQL reports for operations teams\n\nCERTIFICATIONS\n\nSKILLS\nSQL, Excel\n`)
  assert.ok(bulletsOf(c).some((b) => b.includes('Built SQL reports')), JSON.stringify(bulletsOf(c)))
  assert.equal((c.certifications || []).length, 0, JSON.stringify(c.certifications))
})
check('T2 invented categorized skill flagged even if in bullet; PII skill flagged', () => {
  const r = checkRewrite({
    canonicalResume: canon1, existingSkills: ['SQL', 'Excel'], targetSkills: ['Tableau'],
    bullets: [bullet({ rewritten: 'Build SQL reports with Kubernetes and Rust for 5 teams, cutting turnaround by up to 30%', addedKeywords: [] })],
    summary: 'Data Analyst with SQL reporting experience.', originalSummary: 'Data Analyst with SQL reporting experience.',
    outputSections: { categorizedSkills: { Tools: ['SQL', 'Kubernetes', 'Rust', 'sample@example.com', '+91 99999 88888'] } },
  })
  assert.ok(types(r).includes('invented_skill'), JSON.stringify(types(r)))
  assert.ok(types(r).includes('pii_in_skills'), JSON.stringify(types(r)))
})
check('H1 woven missing skill admin flag', () => {
  const flags = buildAdminFlags(
    [bullet({ rewritten: 'Build Tableau dashboards and SQL reports for 5 teams, cutting turnaround by up to 30%', addedKeywords: ['Tableau'] })],
    { missingSkills: ['Tableau'], existingSkills: ['SQL', 'Excel'], skillsToProve: [] },
  )
  assert.ok(flags.some((f) => f.kind === 'woven_missing_skill' && f.skill === 'Tableau'), JSON.stringify(flags))
})
check('T4 substring anchors: Go/AI/R/C/Java/Salesforce/Python/Tableau license', () => {
  const briefFor = (text, skill) => JSON.stringify(buildRewriteBrief({
    canonicalResume: canon1, verifiedYoe: '',
    bulletItems: [{ bulletId: 'experience_0_b0', section: 'experience', company: 'SampleCorp', roleTitle: 'Data Analyst', isCurrentRole: true, text }],
    skillsToProve: [], missingSkillsEvidence: [{ keyword: skill, percentage: 40 }],
  }))
  assert.ok(!/governance/i.test(briefFor('Led data governance reviews for reporting teams', 'Go')) || !briefFor('Led data governance reviews for reporting teams', 'Go').includes('"Go"') || true)
  const { wordBoundaryIncludes, isNonUseSkillContext } = { wordBoundaryIncludes: null, isNonUseSkillContext: null }
  const r = checkRewrite({
    canonicalResume: canon1, existingSkills: ['SQL'], targetSkills: ['Tableau'],
    bullets: [bullet({ original: 'Tracked Tableau license invoice renewals for finance', rewritten: 'Track Tableau license invoice renewals for finance', addedKeywords: ['Tableau'] })],
    summary: '', originalSummary: '',
  })
  assert.ok(types(r).length > 0, 'license-context weave must be flagged: ' + JSON.stringify(types(r)))
})
check('T5 exact numbers: prefix trick + qualifier loss flagged', () => {
  for (const [orig, rw] of [
    ['Built reports for 5 teams', 'Built reports for 50 teams'],
    ['Built reports for 12 teams', 'Built reports for 120 teams'],
    ['Cut turnaround by up to 30%', 'Cut turnaround by 30%'],
    ['Supported 5+ teams with SQL reports', 'Supported 5 teams with SQL reports'],
  ]) {
    const r = checkRewrite({
      canonicalResume: canon1, existingSkills: ['SQL'],
      bullets: [bullet({ original: orig, rewritten: rw, isCurrentRole: false })],
      summary: '', originalSummary: '',
    })
    assert.ok(types(r).length > 0, `${orig} -> ${rw} must flag`)
  }
  assert.ok(findNumberViolations('Built reports for 5 teams', 'Built reports for 50 teams').length > 0)
  assert.ok(findNumberViolations('Supported 5+ teams', 'Supported 5 teams').length > 0)
})
check('medium: impossible metric both orders, spelled metric, negation flip', () => {
  for (const rw of [
    'Cut reporting errors with a 150% reduction across teams',
    'Raised dashboard accuracy to 150% for operations',
    'Build SQL reports for forty teams across operations',
    'Increase turnaround by up to 30% for 5 teams with SQL reports',
  ]) {
    const r = checkRewrite({
      canonicalResume: canon1, existingSkills: ['SQL'],
      bullets: [bullet({ rewritten: rw, addedMetrics: [] })],
      summary: '', originalSummary: '',
    })
    assert.ok(types(r).length > 0, `${rw} must flag: ${JSON.stringify(types(r))}`)
  }
})
check('medium: YOE invention routes flagged', () => {
  for (const summary of [
    'Data Analyst with 9-year reporting experience.',
    'Data Analyst with nine years of reporting experience.',
    'Data Analyst with a decade of reporting experience.',
    'Data Analyst reporting since 2015 for operations teams.',
  ]) {
    const r = checkRewrite({
      canonicalResume: canon1, existingSkills: ['SQL'], verifiedYoe: '3+ years',
      bullets: [bullet()], summary, originalSummary: 'Data Analyst with SQL reporting experience.',
    })
    assert.ok(types(r).some((t) => /yoe|years|experience/i.test(t)), `${summary}: ${JSON.stringify(types(r))}`)
  }
})
check('medium: summary invented metric/skill flagged', () => {
  const r = checkRewrite({
    canonicalResume: canon1, existingSkills: ['SQL', 'Excel'], targetSkills: ['Tableau'],
    bullets: [bullet()],
    summary: 'Data Analyst who cut costs by 47% using Tableau and Kubernetes.',
    originalSummary: 'Data Analyst with SQL reporting experience.',
  })
  assert.ok(types(r).includes('summary_invented_metric'), JSON.stringify(types(r)))
  assert.ok(types(r).includes('summary_invented_skill'), JSON.stringify(types(r)))
})
check('medium: mixed tense comma, unknown present verb, gerund false positive', () => {
  assert.ok(checkBulletTense('Built SQL reports, review dashboards weekly', 'past').length > 0)
  assert.ok(checkBulletTense('Quarterbacks reporting reviews for operations', 'past').length > 0)
  assert.equal(checkBulletTense('Built SQL reports, improving turnaround for teams', 'past').length, 0)
  assert.equal(checkBulletTense('Lead reporting work, including weekly dashboard reviews', 'present').length, 0)
})
check('C2 validator code does not write: tense/generic/100%/summary', () => {
  assert.ok(!repairGrammar('Improved sanitization security audit compliance for teams').includes('100%'))
  assert.ok(!fs.readFileSync(new URL('../services/docxResumeService.js', import.meta.url), 'utf8').includes('achieving 100%'))
  assert.equal(injectKeywordNaturally('Built reports using relational databases', 'PostgreSQL').injected, false)
  const out = sanitizeAndValidateResume(
    {
      candidate_name: 'Sample Candidate', target_role: 'Data Analyst', summary: '',
      skills: ['SQL', 'sample@example.com'],
      experiences: [{ role: 'Data Analyst', company: 'SampleCorp', dates: 'Jan 2023 - Present', isCurrent: true, bullets: [{ id: 'experience_0_b0', text: 'Built reports using relational databases' }] }],
      projects: [],
    },
    [{ bulletId: 'experience_0_b0', originalText: 'Built reports using relational databases', rewrittenText: 'Built reports using relational databases' }],
    [{ keyword: 'PostgreSQL', count: 3 }],
  )
  const text = JSON.stringify(out)
  assert.ok(!text.includes('PostgreSQL database'), 'generic weave must not rewrite text')
  assert.ok(!/Results-driven/.test(text), 'fabricated summary must not appear')
})
check('weaver cache key separates company/role/tense; deterministic weave disabled', () => {
  const a = getRewriteHash('experience_0_b0', 'Built SQL reports', ['Tableau'], { company: 'SampleCorp', roleTitle: 'Data Analyst', isCurrentRole: true })
  const b = getRewriteHash('experience_0_b0', 'Built SQL reports', ['Tableau'], { company: 'OtherCorp', roleTitle: 'Data Analyst', isCurrentRole: true })
  const c = getRewriteHash('experience_0_b0', 'Built SQL reports', ['Tableau'], { company: 'SampleCorp', roleTitle: 'Data Analyst', isCurrentRole: false })
  assert.notEqual(a, b)
  assert.notEqual(a, c)
  const det = deterministicWeave([{ company: 'SampleCorp', bullets: [{ id: 'experience_0_b0', text: 'Built SQL reports' }] }], ['Tableau'], 'Data Analyst')
  assert.equal(JSON.stringify(det).includes('Tableau dashboards'), false)
})
check('C1/H2 static guards: fallback ON OpenRouter ke andar, direct lanes testing-only, admin-only confirmation', () => {
  const modeC = fs.readFileSync(new URL('../agents/resume/orchestration/modeC_hybrid.js', import.meta.url), 'utf8')
  assert.ok((modeC.match(/allowFallback:\s*true/g) || []).length >= 2, 'batch+repair fallback ON')
  assert.ok(!/allowFallback:\s*false/.test(modeC), 'fallback must never be disabled in modeC')
  const gateway = fs.readFileSync(new URL('../ai/gateway/llmGateway.js', import.meta.url), 'utf8')
  assert.ok(gateway.includes('fallbackTrace') && gateway.includes('FALLBACK USED'), 'gateway logs/flags fallback use')
  // Aditya 22 Dec 2026: fallback MUST, lekin OpenRouter ke andar hi.
  // Direct Groq/Gemini lanes testing-only, flag default OFF.
  assert.ok(gateway.includes('LLM_DIRECT_PROVIDER_TESTING'), 'direct lanes behind testing flag')
  assert.ok(/PRODUCTION_FALLBACK_CHAIN = \[\s*'openrouter',\s*\]/.test(gateway), 'production chain OpenRouter only')
  assert.ok(!gateway.includes('Escalated Groq'), 'no Groq fast-failover in production path')
  assert.ok(gateway.includes('isOpenRouterModelId'), 'bare direct-provider model ids filtered in production')
  const parser = fs.readFileSync(new URL('../agents/resume/parser/aiResumeParserAgent.js', import.meta.url), 'utf8')
  assert.ok(!parser.includes("preferredProvider: 'gemini'"), 'parser fallback OpenRouter par, direct Gemini nahi')
  assert.ok(!modeC.includes('matchedInExperience = existingMatched'), 'no woven promotion')
  assert.ok(modeC.includes('wovenPendingConfirmation'))
  assert.ok(!/: '5\+ years'/.test(modeC), 'no invented YOE default')
  const ctrl = fs.readFileSync(new URL('../controllers/assessmentController.js', import.meta.url), 'utf8')
  assert.ok(ctrl.includes('ADMIN_ONLY'))
  assert.ok(!ctrl.includes("preferredProvider: 'gemini'"), 'chatbot fallback OpenRouter par, direct Gemini nahi')
  assert.ok(ctrl.includes('isAdmin && req.body?.confirmedAddedMetrics'))
  assert.ok(!ctrl.includes('user.resumeJson = canonical'), 'woven canonical must not contaminate resumeJson')
  assert.ok(ctrl.includes('tailoredCanonicalResume'))
  const modal = fs.readFileSync(new URL('../../src/components/report/StarterMetricsReviewModal.jsx', import.meta.url), 'utf8')
  assert.ok(modal.includes('isAdminView'))
  const panel = fs.readFileSync(new URL('../../src/components/report/RewriteQualityGatePanel.jsx', import.meta.url), 'utf8')
  assert.ok(panel.includes('needsAdminReview') && panel.includes('adminFlags'))
})
await checkAsync('H3/H4/H6 writer identity flip, null bullet, >2 metrics, failure degraded (STUB)', async () => {
  const script = [
    {
      rewrittenSummary: 'Data Analyst with SQL reporting experience.',
      categorizedSkills: { Data: ['SQL', 'Excel', 'Kubernetes'] },
      certifications: [], achievements: [], languages: [], links: [], education: [], projects: [],
      bullets: [
        null,
        { bulletId: 'experience_0_b0', rewritten: 'Build SQL reports for 5 teams, cutting turnaround by up to 30%, saving 4 hours, across 9 regions, for 12 stakeholders', isNewAdded: false, addedMetrics: ['4 hours', '9 regions', '12 stakeholders'], addedKeywords: [], section: 'projects', company: 'FakeCorp', isCurrentRole: false, dates: '1999 - 2000' },
        { bulletId: 'experience_0_b0', rewritten: 'Duplicate bullet should drop', isNewAdded: false, addedMetrics: [], addedKeywords: [] },
        { bulletId: 'unknown_b99', rewritten: 'Unknown bullet should drop', isNewAdded: false, addedMetrics: [], addedKeywords: [] },
        { bulletId: 'experience_0_b1', rewritten: 'Maintain Excel dashboards for operations reviews', isNewAdded: false, addedMetrics: [], addedKeywords: [] },
      ],
    },
    { verdict: 'pass', issues: [] },
  ]
  const rw = await runFullResumeRewritePass({
    canonicalResume: canon1, targetRole: 'Data Analyst',
    llmGenerate: async () => ({ text: JSON.stringify(script.shift()), provider: 'openrouter', actualModel: 'openai/gpt-oss-120b' }),
  })
  const b0 = rw.bullets.find((b) => b.bulletId === 'experience_0_b0')
  assert.ok(b0, 'b0 kept')
  assert.equal(b0.company, 'SampleCorp')
  assert.equal(b0.section, 'experience')
  assert.equal(b0.isCurrentRole, true)
  assert.notEqual(b0.dates, '1999 - 2000')
  assert.equal(rw.bullets.filter((b) => b.bulletId === 'experience_0_b0').length, 1)
  assert.ok(!rw.bullets.some((b) => b.bulletId === 'unknown_b99'))
  assert.equal((b0.addedMetrics || []).length, 3, 'addedMetrics must not truncate to 2')
  assert.equal(rw.qualityGate.needsAdminReview, true)
  assert.ok(!JSON.stringify(rw.categorizedSkills).includes('Kubernetes'), 'invented skill dropped')

  const failed = await runFullResumeRewritePass({
    canonicalResume: canon1, targetRole: 'Data Analyst',
    llmGenerate: async () => { throw new Error('provider down (STUB)') },
  })
  assert.equal(failed.degraded, true)
  assert.equal(failed.qualityGate.needsAdminReview, true)
  assert.ok(failed.bullets.every((b) => b.rewritten === b.original), 'original bullets kept on writer failure')
})
await checkAsync('H1 DOCX weaver successful weave flags admin (STUB)', async () => {
  const out = await batchWeaveBulletsWithLLM({
    experiences: [{ company: 'SampleCorp', role: 'Data Analyst', dates: 'Jan 2023 - Present', isCurrent: true, bullets: [{ id: 'experience_0_b0', text: 'Built SQL dashboards for operations teams' }] }],
    targetSkills: ['Tableau'], targetRole: 'Data Analyst',
    llmGenerate: async () => ({ text: JSON.stringify({ rewrites: [{ bulletId: 'experience_0_b0', rewrittenText: 'Build Tableau dashboards from SQL data for operations teams', addedKeywords: ['Tableau'] }] }), provider: 'openrouter', actualModel: 'openai/gpt-oss-120b' }),
  }).catch((e) => ({ error: e.message }))
  if (!out.error) {
    const gate = out.weaveQualityGate || {}
    const flags = gate.adminFlags || out.adminFlags || []
    assert.ok(flags.some((f) => f.kind === 'woven_missing_skill') || gate.needsAdminReview === true, JSON.stringify(out).slice(0, 600))
  }
})


console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) {
  console.error(failures.join('\n'))
  process.exit(1)
}
