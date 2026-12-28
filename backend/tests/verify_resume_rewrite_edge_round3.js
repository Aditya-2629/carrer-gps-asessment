/**
 * Resume rewrite edge-case suite ROUND 3 (tester round, 22 Dec 2026 IST).
 * Run: node backend/tests/verify_resume_rewrite_edge_round3.js
 *
 * All resumes are labelled SAMPLE data (fictional). No live LLM call runs:
 * writer/critic/weaver/gateway providers are scripted STUBS. Live GPT-OSS
 * 120B behaviour still needs a real-key run.
 *
 * Covers what round 1/2 did not: internship/freelance/training headings,
 * languages-known / recognition / online-presence / programming-languages
 * headings, obscure certificates, Till Date, arrow bullets, second-project
 * split, notice-period/CTC pollution, personal-details warning, invented
 * section items (fake cert/link/degree upgrade), PII in bullet, antonym
 * flips (automated->manual), keyword stuffing, skill synonyms (JS/Postgres),
 * weak openers, shuffled writer bullet order, buried invented metric in 48
 * bullets, gateway fallback inside OpenRouter only (stub provider),
 * DOCX (python generator) section completeness.
 * JS DOCX path cannot run in the partial local snapshot (docx package +
 * pageFit.js not fetched); sanitize layer + python generator are tested,
 * JS render is static-checked in the round-2 suite. No fake pass.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { ResumeNormalizer } from '../agents/resume/resumeAgent.normalizer.js'
import {
  detectVerbTense, checkBulletTense, checkRewrite, wordBoundaryIncludes,
} from '../agents/resume/validation/rewriteGuards.js'
import { runFullResumeRewritePass, buildFullResumeRewritePrompt } from '../agents/resume/synthesis/fullResumeRewrite.js'
import { sanitizeAndValidateResume } from '../services/resumeValidator.js'

let passed = 0
let failed = 0
let skipped = 0
const failures = []
function check(name, fn) {
  try { fn(); passed += 1; console.log(`  PASS ${name}`) } catch (err) {
    failed += 1; failures.push(`${name}: ${err.message}`); console.log(`  FAIL ${name}: ${err.message}`)
  }
}
async function checkAsync(name, fn) {
  try { await fn(); passed += 1; console.log(`  PASS ${name}`) } catch (err) {
    failed += 1; failures.push(`${name}: ${err.message}`); console.log(`  FAIL ${name}: ${err.message}`)
  }
}
const J = (x) => JSON.stringify(x)
const N = (s) => ResumeNormalizer.normalize(s)
const bulletsOf = (c) => (c.experiences || []).flatMap((e) => (e.bullets || []).map((b) => b.text || b))
const base = (exp, extra = '') => `Sample Candidate\nData Analyst\nsample@example.com | Chicago, IL\n\nSKILLS\nSQL, Excel, Power BI\n\nWORK EXPERIENCE\n${exp}\n${extra}\nEDUCATION\nB.Tech Computer Science, Sample Institute, 2020\n`

console.log('== normalizer: headings round 3 (SAMPLE data) ==')
check('internship/freelance/contract/training headings keep experience', () => {
  for (const h of ['INTERNSHIP', 'Internships', 'Internship Experience', 'FREELANCE EXPERIENCE', 'Contract Experience', 'Part-Time Experience', 'Training & Internship', 'Industrial Training']) {
    const c = N(`Sample Candidate\nsample@example.com\n\nSKILLS\nSQL\n\n${h}\nData Intern | SampleCorp | Jun 2024 - Aug 2024\n• Cleaned Excel data for reporting packs\n`)
    assert.ok(bulletsOf(c).length >= 1, `${h}: experience lost ${J(c.experiences)}`)
  }
})
check('languages/recognition/links/coursework/programming-languages headings', () => {
  for (const [h, key, body, needle] of [
    ['Languages Known', 'languages', 'English, Hindi', 'Hindi'],
    ['Language Proficiency', 'languages', 'English (Fluent), Hindi', 'Hindi'],
    ['Mother Tongue', 'languages', 'Hindi', 'Hindi'],
    ['Awards and Recognition', 'achievements', 'Sample Award 2023', 'Sample Award'],
    ['Recognition', 'achievements', 'Sample Award 2023', 'Sample Award'],
    ['Key Accomplishments', 'achievements', 'Sample Award 2023', 'Sample Award'],
    ['Online Presence', 'links', 'Portfolio: https://sample.example.com', 'sample.example.com'],
    ['Social Profiles', 'links', 'GitHub: https://github.com/samplecand', 'github.com/samplecand'],
    ['Relevant Coursework', 'certifications', 'Statistics Course - Sample University', 'Statistics'],
    ['Programming Languages', 'skills', 'Python, Java, SQL', 'Java'],
    ['Professional Certificates', 'certifications', 'Advanced SQL Certificate - DataSchool', 'Advanced SQL'],
    ['Certificates & Courses', 'certifications', 'Advanced SQL Certificate - DataSchool', 'Advanced SQL'],
    ['Certifications and Training', 'certifications', 'Advanced SQL Certificate - DataSchool', 'Advanced SQL'],
    ['Licenses & Certifications', 'certifications', 'Advanced SQL Certificate - DataSchool', 'Advanced SQL'],
  ]) {
    const c = N(base('Data Analyst | SampleCorp | Jan 2023 - Present\n• Built SQL reports', `\n${h}\n${body}\n`))
    assert.ok(J(c[key]).includes(needle), `${h} -> ${key}=${J(c[key])}`)
  }
})
check('obscure certificate preserved verbatim; empty cert section invents nothing', () => {
  const c = N(base('Data Analyst | SampleCorp | Jan 2023 - Present\n• Built SQL reports',
    '\nProfessional Certificates\nZorblax Quantum Basket-Weaving Certificate - Institute of Nowhere, 2019\nObscure Data Wrangling Badge (Credential ID: ZX-9911) - TinyLearn\n'))
  assert.ok(J(c.certifications).includes('Zorblax') && J(c.certifications).includes('TinyLearn'), J(c.certifications))
  const empty = N(base('Data Analyst | SampleCorp | Jan 2023 - Present\n• Built SQL reports', '\nCERTIFICATIONS\n\nACHIEVEMENTS\n'))
  assert.equal((empty.certifications || []).length, 0)
  assert.equal((empty.achievements || []).length, 0)
})
check('no LinkedIn on resume -> no invented link; portfolio links kept', () => {
  const c = N(base('Data Analyst | SampleCorp | Jan 2023 - Present\n• Built SQL reports'))
  assert.ok(!/linkedin\.com/i.test(J(c.links)), J(c.links))
  const c2 = N(base('Data Analyst | SampleCorp | Jan 2023 - Present\n• Built SQL reports',
    '\nLINKS\nPortfolio: https://sample.example.com/work\nKaggle: https://kaggle.com/samplecand\n'))
  assert.ok(J(c2.links).includes('kaggle.com/samplecand') && J(c2.links).includes('sample.example.com/work'), J(c2.links))
})
check('Till Date / Current / 01-2023 dates = current role', () => {
  for (const d of ['Jan 2023 - Till Date', 'Jan 2023 - Current', '01/2023 - Present', '2023 - Present', "Jan'23 - Present", 'Jan 2023 to Present']) {
    const c = N(base(`Data Analyst | SampleCorp | ${d}\n• Built SQL reports`))
    assert.equal(c.experiences[0]?.isCurrent, true, `${d}: ${J(c.experiences[0])}`)
    assert.equal(c.experiences[0]?.company, 'SampleCorp', d)
  }
})
check('arrow/angle/check bullets kept, bullet char not in text', () => {
  for (const m of ['→', '»', '>', '✓', '➤', '*', '-']) {
    const c = N(base(`Data Analyst | SampleCorp | Jan 2023 - Present\n${m} Built SQL reports for operations teams\n${m} Automated Excel dashboards for reviews`))
    assert.equal(bulletsOf(c).length, 2, `${m}: ${J(bulletsOf(c))}`)
    assert.ok(!bulletsOf(c)[0].startsWith('•'), `${m}: bullet char leaked ${J(bulletsOf(c))}`)
  }
})
check('fresher: internship + two projects (second title not merged into bullet)', () => {
  const c = N(`Sample Fresher\nsample@example.com\n\nSKILLS\nSQL, Python\n\nINTERNSHIP\nData Intern | SampleCorp | Jun 2024 - Aug 2024\n• Cleaned Excel data for reporting\n\nPROJECTS\nSales Dashboard - https://github.com/samplecand/sales\n• Built Power BI dashboard\nChurn Model\n• Wrote Python notebook for churn features\n\nEDUCATION\nBCA, Sample University, 2024\n`)
  assert.ok(bulletsOf(c).length >= 1, J(c.experiences))
  assert.equal((c.projects || []).length, 2, J(c.projects))
  assert.ok(J(c.projects).includes('github.com/samplecand/sales'))
})
check('notice period / CTC never pollute bullets; personal details warned', () => {
  const c = N(base('Data Analyst | SampleCorp | Jan 2023 - Present\n• Built SQL reports', '\nNotice Period: 30 days\nCurrent CTC: 8 LPA\n'))
  assert.ok(!J(bulletsOf(c)).includes('CTC'), J(bulletsOf(c)))
  const c2 = N(base('Data Analyst | SampleCorp | Jan 2023 - Present\n• Built SQL reports', '\nPERSONAL DETAILS\nDate of Birth: 01 Jan 2000\nNotice Period: 30 days\n'))
  assert.ok((c2.document?.warnings || []).some((w) => w.type === 'misc_section_not_carried'), J(c2.document?.warnings))
})
check('degree variants + B.Tech preserved; metrics verbatim', () => {
  for (const deg of ['B.Tech Computer Science', 'B.E. Mechanical Engineering', 'M.Sc Statistics', 'BCA', 'MBA Marketing', 'Bachelor of Technology in Electronics', 'Diploma in Data Analytics']) {
    const c = N(`Sample Candidate\nsample@example.com\n\nSKILLS\nSQL\n\nEXPERIENCE\nData Analyst | SampleCorp | Jan 2023 - Present\n• Built SQL reports\n\nEDUCATION\n${deg}, Sample University, 2020\n`)
    assert.ok(J(c.education).includes(deg.split(' ')[0]), `${deg}: ${J(c.education)}`)
  }
  const c = N(base('Data Analyst | SampleCorp | Jan 2023 - Present\n• Supported $1.2M pipeline reporting for 5,000 users at 99.9% accuracy\n• Cut refresh time 3x, from 2-3 days to same day'))
  for (const s of ['$1.2M', '5,000', '99.9%', '3x', '2-3']) assert.ok(bulletsOf(c).join(' ').includes(s), s)
})
check('inline headings, slash skills, table headers, at/em-dash headers', () => {
  assert.ok(J(N(`${base('Data Analyst | SampleCorp | Jan 2023 - Present\n• Built SQL reports')}\nLanguages: English, Hindi\n`).languages).includes('Hindi'))
  const c = N('Sample Candidate\nsample@example.com\n\nSKILLS\nCI/CD, HTML/CSS, SQL\n\nEXPERIENCE\nDeveloper | SampleCorp | Jan 2023 - Present\n• Built internal tools\n')
  assert.ok(J(c.skills).includes('CI/CD') && J(c.skills).includes('HTML/CSS'), J(c.skills))
  const c2 = N('Sample Candidate\nsample@example.com\n\nSKILLS\nSQL\n\nEXPERIENCE\nData Analyst at SampleCorp (Jan 2023 - Present)\n• Built SQL reports for operations\n')
  assert.ok(bulletsOf(c2).length === 1 && J(c2.experiences).includes('SampleCorp'), J(c2.experiences))
})

console.log('== tense round 3 ==')
check('irregular past + British present + weak opener', () => {
  for (const v of ['wrote', 'taught', 'brought', 'sold', 'kept', 'met', 'sent', 'spent', 'chose', 'drove', 'gave', 'took', 'won', 'slept', 'forgot']) {
    assert.equal(detectVerbTense(v).tense, 'past', v)
  }
  assert.equal(detectVerbTense('analyses').tense, 'present')
  assert.equal(detectVerbTense('read').tense, 'either')
  assert.ok(checkBulletTense('Responsible for SQL reporting for operations', 'present').some((i) => i.type === 'weak_opener'))
  assert.ok(checkBulletTense('Has built SQL reports for operations', 'past').length > 0)
  assert.equal(checkBulletTense('Had built SQL reports before the migration', 'past').length, 0)
  assert.ok(checkBulletTense('Building SQL reports for operations teams', 'present').length > 0)
})

console.log('== guards round 3: adversarial writer output ==')
const canon = {
  summary: { text: 'Data Analyst with SQL reporting experience.' },
  experiences: [{ role: 'Data Analyst', company: 'SampleCorp', dates: 'Jan 2023 - Present', isCurrent: true, bullets: [{ id: 'experience_0_b0', text: 'Built SQL reports for 5 teams, cutting turnaround by up to 30%' }] }],
  projects: [{ name: 'Sales Dashboard', dates: 'Jan 2024 - Mar 2024', bullets: [{ id: 'projects_0_b0', text: 'Built a sample sales dashboard' }] }],
  skills: ['SQL', 'Excel', 'JavaScript', 'PostgreSQL'],
  certifications: [{ name: 'Zorblax Certificate' }], achievements: [{ text: 'Star Performer' }],
  languages: [{ text: 'English, Hindi' }], links: [{ label: 'Portfolio', url: 'https://sample.example.com' }],
  education: [{ degree: 'B.Tech Computer Science', school: 'Sample Institute', dates: '2020' }],
}
const bl = (over = {}) => ({
  bulletId: 'experience_0_b0', original: 'Built SQL reports for 5 teams, cutting turnaround by up to 30%',
  rewritten: 'Build SQL reports for 5 teams, cutting turnaround by up to 30%',
  section: 'experience', company: 'SampleCorp', isCurrentRole: true, addedMetrics: [], addedKeywords: [], ...over,
})
const types = (r) => [...r.errors, ...r.reviews].map((i) => i.type)
const chk = (over = {}) => checkRewrite({ canonicalResume: canon, existingSkills: canon.skills, bullets: [bl()], summary: '', originalSummary: '', ...over })
const fullSections = {
  certifications: canon.certifications, achievements: canon.achievements, languages: canon.languages,
  links: canon.links, education: canon.education, projects: [{ name: 'Sales Dashboard', dates: 'Jan 2024 - Mar 2024' }],
}

check('invented section items caught: fake cert / LinkedIn / award / degree upgrade', () => {
  const r = chk({ outputSections: { ...fullSections,
    certifications: [...canon.certifications, { name: 'AWS Solutions Architect' }],
    achievements: [...canon.achievements, { text: 'Employee of the Year' }],
    links: [...canon.links, { label: 'LinkedIn', url: 'https://linkedin.com/in/fake' }] } })
  assert.ok(types(r).includes('invented_section_item'), J(types(r)))
  const r2 = chk({ outputSections: { ...fullSections, education: [{ degree: 'M.Tech Computer Science', school: 'Sample Institute', dates: '2020' }] } })
  assert.ok(types(r2).length > 0, `degree upgrade clean: ${J(types(r2))}`)
  const r3 = chk({ outputSections: fullSections })
  assert.ok(!types(r3).includes('invented_section_item') && !types(r3).includes('section_loss'), J(types(r3)))
})
check('section loss each section + project dates flip', () => {
  for (const k of Object.keys(fullSections)) {
    assert.ok(types(chk({ outputSections: { ...fullSections, [k]: [] } })).includes('section_loss'), k)
  }
  assert.ok(types(chk({ outputSections: { ...fullSections, projects: [{ name: 'Sales Dashboard', dates: 'Jan 2020 - Mar 2020' }] } })).includes('section_loss'))
})
check('PII in bullet, placeholder, keyword stuffing, duplicate bullets', () => {
  assert.ok(types(chk({ bullets: [bl({ rewritten: 'Build SQL reports for 5 teams, cutting turnaround by up to 30%; contact sample@example.com' })] })).includes('pii_in_bullet'))
  assert.ok(types(chk({ bullets: [bl({ rewritten: 'Build SQL reports for [ADD NUMBER] teams, cutting turnaround by up to 30%' })] })).includes('placeholder'))
  assert.ok(types(chk({ bullets: [bl({ rewritten: 'Build SQL SQL SQL SQL SQL SQL reports for 5 teams, cutting turnaround by up to 30%' })] })).includes('keyword_stuffing'))
  assert.ok(types(chk({ bullets: [bl(), bl({ bulletId: 'experience_0_b1' })] })).includes('duplicate_bullet'))
})
check('antonym flips: automated->manual, reduced->increased; verified numbers locked', () => {
  for (const [o, rw] of [
    ['Automated Excel refreshes saving 5 hours', 'Manually refreshed Excel files saving 5 hours'],
    ['Reduced reporting errors by 30% for teams', 'Increased reporting errors by 30% for teams'],
    ['Built reports for 5 teams', 'Built reports for 50 teams'],
    ['Tracked $2M pipeline for sales teams', 'Tracked $20M pipeline for sales teams'],
    ['Cleaned 10K records for reporting', 'Clean 10M records for reporting'],
    ['Supported over 5 teams with SQL reports', 'Supported 5 teams with SQL reports'],
  ]) {
    assert.ok(types(chk({ bullets: [bl({ original: o, rewritten: rw, isCurrentRole: false })] })).length > 0, `${o} -> ${rw}`)
  }
})
check('substring traps: Go/governance, Java/JavaScript, C/CSS, AI/available', () => {
  assert.ok(!wordBoundaryIncludes('Led data governance reviews', 'Go'))
  assert.ok(!wordBoundaryIncludes('Maintained JavaScript dashboards', 'Java'))
  assert.ok(wordBoundaryIncludes('Maintained Java services', 'Java'))
  assert.ok(!wordBoundaryIncludes('Built CSS layouts', 'C'))
  assert.ok(!wordBoundaryIncludes('Available for reporting work', 'AI'))
  const r = chk({ bullets: [bl({ original: 'Maintained JavaScript dashboards for operations reviews', rewritten: 'Maintain Java dashboards and Java services for operations reviews', addedKeywords: ['Java'] })] })
  assert.ok(types(r).length > 0, J(types(r)))
  const r2 = chk({ bullets: [bl({ rewritten: 'Build SQL reports with Kubernetes and Rust for 5 teams, cutting turnaround by up to 30%', addedKeywords: ['Kubernetes', 'Rust'] })] })
  assert.ok(types(r2).length > 0, J(types(r2)))
})
check('skill synonyms JS/Postgres not invented; Kubernetes still invented', () => {
  const okR = chk({ outputSections: { categorizedSkills: { Data: ['SQL', 'JS', 'Postgres'] } } })
  assert.ok(!types(okR).includes('invented_skill'), J(okR.errors))
  const badR = chk({ outputSections: { categorizedSkills: { Data: ['SQL', 'Kubernetes'] } } })
  assert.ok(types(badR).includes('invented_skill'), J(types(badR)))
})
check('brief: no JD data -> no invented counts; no LinkedIn invented', () => {
  const { brief, messages } = buildFullResumeRewritePrompt({ canonicalResume: canon, targetRole: 'Data Analyst', missingSkillsEvidence: [], jdSampleSize: 0 })
  assert.ok(!/in \d+ of \d+ JDs/.test(J(messages)))
  assert.equal((brief.missingSkills || []).length, 0)
  assert.ok(!/linkedin\.com/i.test(messages[1].content))
})

console.log('== pipeline round 3 (STUB writer/critic) ==')
const verbatim = fullSections
const goodBullets = [
  { bulletId: 'experience_0_b0', rewritten: 'Build SQL reports for 5 teams, cutting turnaround by up to 30%', isNewAdded: false, addedMetrics: [], addedKeywords: [] },
  { bulletId: 'projects_0_b0', rewritten: 'Built a sample sales dashboard', isNewAdded: false, addedMetrics: [], addedKeywords: [] },
]
const stub = (script) => async () => {
  const n = script.shift()
  if (!n) throw new Error('stub exhausted')
  return { text: typeof n === 'string' ? n : J(n), provider: 'openrouter', actualModel: 'openai/gpt-oss-120b' }
}
await checkAsync('writer drops sections / invents cert+link -> canonical kept', async () => {
  const rw = await runFullResumeRewritePass({ canonicalResume: canon, targetRole: 'Data Analyst', llmGenerate: stub([
    { rewrittenSummary: 'Data Analyst with SQL reporting experience.', categorizedSkills: { Data: ['SQL', 'Excel'] },
      certifications: [{ name: 'AWS Solutions Architect' }], achievements: [], languages: [],
      links: [{ label: 'LinkedIn', url: 'https://linkedin.com/in/fake' }], education: [], projects: [], bullets: goodBullets },
    { verdict: 'pass', issues: [] },
  ]) })
  assert.equal(rw.certifications[0].name, 'Zorblax Certificate')
  assert.ok(!J(rw.links).includes('linkedin'))
  assert.equal(rw.achievements.length, 1)
  assert.equal(rw.languages.length, 1)
})
await checkAsync('writer shuffled order -> canonical order restored; metadata flip dodged', async () => {
  const rw = await runFullResumeRewritePass({ canonicalResume: canon, targetRole: 'Data Analyst', llmGenerate: stub([
    { rewrittenSummary: 'Data Analyst with SQL reporting experience.', categorizedSkills: { Data: ['SQL', 'Excel'] }, ...verbatim,
      bullets: [
        { ...goodBullets[1], rewritten: 'Build a sample sales dashboard for executive teams', section: 'experience', company: 'FakeCorp', isCurrentRole: true },
        goodBullets[0],
      ] },
    { verdict: 'pass', issues: [] },
  ]) })
  assert.equal(rw.bullets[0].bulletId, 'experience_0_b0')
  const p = rw.bullets.find((b) => b.bulletId === 'projects_0_b0')
  assert.equal(p.section, 'projects')
  assert.notEqual(p.isCurrentRole, true)
})
await checkAsync('48 bullets, invented metric buried at #37 -> admin flag', async () => {
  const longCanon = { summary: { text: 'Analyst.' }, experiences: [], projects: [], skills: ['SQL'], certifications: [], achievements: [], languages: [], links: [], education: [] }
  for (let r = 0; r < 6; r += 1) {
    longCanon.experiences.push({ role: 'Data Analyst', company: `SampleCorp${r}`, dates: `Jan ${2018 + r} - Dec ${2018 + r}`, isCurrent: false,
      bullets: Array.from({ length: 8 }, (_, b) => ({ id: `experience_${r}_b${b}`, text: `Built SQL report number ${b} for team ${r} operations` })) })
  }
  let call = 0
  const rw = await runFullResumeRewritePass({ canonicalResume: longCanon, targetRole: 'Data Analyst', llmGenerate: async (params) => {
    call += 1
    if (call === 1) {
      const user = JSON.parse(params.messages[1].content)
      return { text: J({ rewrittenSummary: 'Data Analyst with SQL reporting experience.', categorizedSkills: { Data: ['SQL'] },
        certifications: [], achievements: [], languages: [], links: [], education: [], projects: [],
        bullets: user.bullets.map((b, i) => ({ bulletId: b.bulletId, rewritten: i === 37 ? `${b.text} saving 99 hours weekly` : b.text, isNewAdded: false, addedMetrics: [], addedKeywords: [] })) }),
        provider: 'openrouter', actualModel: 'openai/gpt-oss-120b' }
    }
    return { text: '{"verdict":"pass","issues":[]}', provider: 'openrouter', actualModel: 'openai/gpt-oss-120b' }
  } })
  assert.equal(rw.bullets.length, 48)
  assert.ok(rw.qualityGate.needsAdminReview, J(rw.qualityGate).slice(0, 400))
})
await checkAsync('critic-fix invented metric -> suggested_metric admin flag, never clean', async () => {
  const script = [
    { rewrittenSummary: 'Data Analyst with SQL reporting.', categorizedSkills: { Data: ['SQL', 'Excel'] }, ...verbatim, bullets: goodBullets },
    { verdict: 'issues', issues: [{ bulletId: 'experience_0_b0', type: 'generic_bullet', detail: 'generic', fix: 'add outcome' }] },
    { bullets: [{ bulletId: 'experience_0_b0', rewritten: 'Build SQL reports for 5 teams, cutting turnaround by up to 30%, saving 99 hours weekly', isNewAdded: false, addedMetrics: [], addedKeywords: [] }] },
  ]
  const rw = await runFullResumeRewritePass({ canonicalResume: canon, targetRole: 'Data Analyst', llmGenerate: stub(script) })
  assert.ok(rw.qualityGate.needsAdminReview)
  assert.ok(rw.adminFlags.some((f) => f.kind === 'suggested_metric'), J(rw.adminFlags))
})
await checkAsync('empty canonical / zero bullets -> degraded, no crash, no fake pass', async () => {
  const rw = await runFullResumeRewritePass({
    canonicalResume: { summary: { text: '' }, experiences: [], projects: [], skills: [], certifications: [], achievements: [], languages: [], links: [], education: [] },
    targetRole: 'Data Analyst', llmGenerate: async () => { throw new Error('should not be called (STUB)') },
  })
  assert.ok(rw && (rw.degraded === true || rw.qualityGate?.needsAdminReview), J(rw).slice(0, 300))
})

console.log('== gateway fallback: OpenRouter ke andar hi (STUB provider, no network) ==')
delete process.env.LLM_DIRECT_PROVIDER_TESTING
const gw = await import('../ai/gateway/llmGateway.js')
const stubConfig = { openRouter: {}, groq: {}, fallbackEnabled: true, totalDeadlineMs: 60000, defaultResumeModel: 'openai/gpt-oss-120b', defaultProvider: 'openrouter' }
check('production chain OpenRouter only, testing flag default OFF, no groq instance', () => {
  assert.equal(J(gw.PRODUCTION_FALLBACK_CHAIN), '["openrouter"]')
  assert.equal(gw.isDirectProviderTestingEnabled(), false)
  const g = new gw.LLMGateway(stubConfig)
  assert.ok(!g.providers.groq, 'direct Groq instance must not exist in production')
  for (const [task, model] of Object.entries(gw.TASK_MODEL_ROUTING)) assert.ok(model.includes('/'), `${task}=${model}`)
})
await checkAsync('primary GPT-OSS fails -> GPT-OSS retry (OpenRouter), trace+flag visible', async () => {
  const g = new gw.LLMGateway(stubConfig)
  const seen = []
  g.providers.openrouter = { generate: async ({ model }) => {
    seen.push(model)
    if (seen.length === 1) { const e = new Error('primary down (STUB)'); e.statusCode = 503; e.isRetryable = true; throw e }
    return { text: '{"ok":true}', actualModel: model, tokens: { prompt: 11, completion: 7, total: 18 }, usage: { prompt_tokens: 11, completion_tokens: 7 } }
  } }
  const r = await g.generate({ purpose: 'full_resume_rewrite', model: 'openai/gpt-oss-120b', messages: [{ role: 'user', content: 'hi' }], allowFallback: true, preferredProvider: 'openrouter' })
  assert.equal(r.fallbackTriggered, true)
  assert.equal(r.provider, 'openrouter')
  assert.ok(seen.length >= 2 && seen.every((m) => m.includes('/')), J(seen))
  assert.ok(J(r.fallbackTrace).includes('gpt-oss'), J(r.fallbackTrace))
})
await checkAsync('preferredProvider groq coerced; bare gemini id blocked -> GPT-OSS', async () => {
  const g = new gw.LLMGateway(stubConfig)
  const seen = []
  g.providers.openrouter = { generate: async ({ model }) => { seen.push(model); return { text: '{"ok":true}', actualModel: model, tokens: { prompt: 1, completion: 1, total: 2 } } } }
  const r1 = await g.generate({ purpose: 'full_resume_rewrite', model: 'openai/gpt-oss-120b', messages: [{ role: 'user', content: 'hi' }], allowFallback: true, preferredProvider: 'groq' })
  assert.equal(r1.provider, 'openrouter')
  const r2 = await g.generate({ purpose: 'resume_analysis', model: 'gemini-2.5-flash', messages: [{ role: 'user', content: 'hi' }], allowFallback: true })
  assert.equal(seen[1], 'openai/gpt-oss-120b')
  assert.equal(r2.geminiBlocked, true)
  assert.equal(r2.provider, 'openrouter')
})

console.log('== DOCX completeness (python generator; JS path missing deps in snapshot) ==')
check('sanitize layer preserves every section incl obscure cert', () => {
  const out = sanitizeAndValidateResume({ ...canon, candidate_name: 'Sample Candidate', summary: 'Data Analyst with SQL reporting experience.' }, [], [])
  const s = J(out)
  for (const needle of ['Zorblax', 'Star Performer', 'Hindi', 'sample.example.com', 'B.Tech', 'Sales Dashboard']) {
    assert.ok(s.includes(needle), `${needle} lost: ${s.slice(0, 500)}`)
  }
})
check('python DOCX renders all sections with exact numbers', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'foolproof-docx-'))
  const inPath = path.join(tmp, 'in.json')
  const outPath = path.join(tmp, 'out.docx')
  fs.writeFileSync(inPath, J({
    candidate_name: 'Sample Candidate', target_role: 'Data Analyst',
    summary: 'Data Analyst with SQL reporting experience.', email: 'sample@example.com', location: 'Chicago, IL',
    skills: ['SQL', 'Excel', 'Power BI'],
    experiences: [{ role: 'Data Analyst', company: 'SampleCorp', dates: 'Jan 2023 - Present', isCurrent: true,
      bullets: ['Build SQL reports for 5 teams, cutting turnaround by up to 30%'] }],
    projects: [{ name: 'Sales Dashboard', title: 'Sales Dashboard', dates: 'Jan 2024 - Mar 2024', bullets: ['Built a sample sales dashboard'] }],
    education: canon.education, certifications: [{ name: 'Zorblax Quantum Basket-Weaving Certificate' }],
    achievements: canon.achievements, languages: canon.languages, links: canon.links,
  }))
  try {
    execFileSync('python3', [new URL('../services/pythonDocxGenerator.py', import.meta.url).pathname, inPath, outPath], { stdio: 'pipe' })
    const text = execFileSync('python3', ['-c',
      'import docx,sys; print("\\n".join(p.text for p in docx.Document(sys.argv[1]).paragraphs))', outPath], { encoding: 'utf8' })
    for (const needle of ['SQL', 'SampleCorp', '5 teams', '30%', 'Sales Dashboard', 'Jan 2024', 'B.Tech', 'Zorblax', 'Star Performer', 'Hindi', 'sample.example.com']) {
      assert.ok(text.includes(needle), `${needle} missing in DOCX:\n${text}`)
    }
  } catch (err) {
    if (/No module named/.test(String(err.stderr || err.message))) {
      skipped += 1
      passed -= 1 // check() will re-increment; a skip is not a pass
      console.log('  SKIP python-docx not installed in this environment (not a pass)')
      return
    }
    throw err
  }
})


console.log('== resume types round 3b: sales / teacher / healthcare / title-only job ==')
check('non-tech resumes: role/company not swapped, certs stay certs', () => {
  const sales = N('Sample Seller\nsample@example.com\n\nSKILLS\nCRM, Negotiation\n\nEXPERIENCE\nSales Executive | SampleCorp | Jan 2022 - Present\n• Achieved 112% of quarterly quota across 40 accounts\n')
  assert.ok(bulletsOf(sales).join(' ').includes('112%'), J(bulletsOf(sales)))
  const nurse = N('Sample Nurse\nsample@example.com\n\nSKILLS\nPatient Care, Triage, EMR\n\nEXPERIENCE\nStaff Nurse | Sample Hospital | Jan 2021 - Present\n• Care for 18 patients per shift in the medical ward\n\nCERTIFICATIONS\nBasic Life Support (BLS) - Sample Institute, expires 2026\n')
  assert.equal(nurse.experiences[0].role, 'Staff Nurse', J(nurse.experiences))
  assert.equal(nurse.experiences[0].company, 'Sample Hospital', J(nurse.experiences))
  assert.ok(J(nurse.certifications).includes('Basic Life Support'), J(nurse.certifications))
  const teacher = N('Sample Teacher\nsample@example.com\n\nSKILLS\nMathematics\n\nEXPERIENCE\nSchool Teacher | Sample School | Jan 2019 - Dec 2023\n• Taught mathematics to 120 students across 4 classes\n\nEDUCATION\nB.Ed, Sample University, 2018\n')
  assert.ok(J(teacher.education).includes('B.Ed'), J(teacher.education))
})
check('title-only job not swallowed; its successor keeps own bullet', () => {
  const c = N('Sample Candidate\nsample@example.com\n\nSKILLS\nSQL\n\nEXPERIENCE\nData Analyst | SampleCorp | Jan 2023 - Present\nJunior Analyst | OldSampleCo | Jan 2021 - Dec 2022\n• Cleaned Excel data for monthly packs\n')
  assert.equal((c.experiences || []).length, 2, J(c.experiences))
  assert.equal(c.experiences[1].company, 'OldSampleCo')
  assert.equal((c.experiences[1].bullets || []).length, 1)
})
check('multiple degrees kept; version number change flagged; skill drop flagged', () => {
  const c = N(base('Data Analyst | SampleCorp | Jan 2023 - Present\n• Built SQL reports',
    '\nEDUCATION\nMBA Marketing, Sample Business School, 2022\n'))
  assert.ok(J(c.education).includes('MBA'), J(c.education))
  const r = chk({ bullets: [bl({ original: 'Built Python 3.11 pipelines for 5 teams', rewritten: 'Build Python 3.12 pipelines for 5 teams' })] })
  assert.ok(types(r).length > 0, J(types(r)))
  const r2 = chk({ outputSections: { categorizedSkills: { Data: ['SQL'] } } })
  assert.ok(types(r2).includes('section_loss'), J(types(r2)))
})

console.log(`\n${passed} passed, ${failed} failed, ${skipped} skipped (STUB LLM, SAMPLE data)`)
if (failed > 0) {
  console.error(failures.join('\n'))
  process.exit(1)
}
