/**
 * Pipeline DOCX-stage regression suite — reality-test critic round
 * (22 Dec 2026 IST). SAMPLE fictional data only, no live LLM.
 * Run: node backend/tests/verify_pipeline_docx_fixes.js
 *
 * Covers the 8 critic breaks: nested contact dropped, silent bullet
 * cap (23 -> 13), headline reduced to bare role, skills after projects
 * + Dbt/Bi/Ai titlecase + Regression/A-B wrong bucket, outcome bullets
 * classified duty (derived metrics ignored), Requirements Gathering /
 * KPI Development verb-form proof missed, 0-JD bucket synthesizing a
 * match percent, weak_opener false positives on present-tense verbs.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

import { sanitizeAndValidateResume, normalizeCanonical, isWeakOpener } from '../services/resumeValidator.js'
import { formatSkillTitleCase, normalizeCategorizedSkills } from '../services/skillCasing.js'
import { preserveHeadline } from '../agents/resume/resumeAgent.normalizer.js'
import { classifyBullet, classifyResumeBullets } from '../agents/resume/bulletEngine/bulletParser.js'
import { classifyMetric, derivablePercents } from '../agents/resume/bulletEngine/metricLadder.js'
import { planWeaves } from '../agents/resume/bulletEngine/weavePlanner.js'
import { computeKeywordAlignment } from '../agents/resume/market/keywordAlignment.js'
import { buildRewriteBrief } from '../agents/resume/validation/rewriteGuards.js'

let passed = 0
let failed = 0
const failures = []
function check(name, fn) {
  try { fn(); passed += 1; console.log(`  PASS ${name}`) } catch (err) {
    failed += 1; failures.push(`${name}: ${err.message}`); console.log(`  FAIL ${name}: ${err.message}`)
  }
}

const SAMPLE = {
  candidate: {
    name: 'Sample Candidate',
    headline: 'Data Analyst',
    targetRole: 'Data Analyst',
    contact: {
      email: 'sample@example.com', phone: '+1 555-010-0100',
      location: 'Chicago, IL', linkedin: 'linkedin.com/in/sample-candidate',
      github: '', portfolio: '', website: '',
    },
  },
  header: [
    'SAMPLE CANDIDATE',
    'DATA ANALYST | SUPPLY CHAIN & MANUFACTURING ANALYTICS | SQL | PYTHON | POWER BI',
    'Chicago, IL | sample@example.com | linkedin.com/in/sample-candidate',
  ],
  summary: 'Data Analyst with SQL and Power BI reporting experience.',
  experiences: [0, 1, 2].map((r) => ({
    role: 'Data Analyst', company: `SampleCorp ${r + 1}`,
    duration: r === 0 ? 'Jan 2024 - Present' : `Jan ${2021 + r} - Dec ${2021 + r}`,
    bullets: Array.from({ length: r === 0 ? 7 : 6 }, (_, i) => ({
      id: `exp_00${r + 1}_b0${i + 1}`,
      text: `Build SQL report ${r + 1}-${i + 1} for operations stakeholders, cutting manual effort by about half.`,
    })),
  })),
  projects: [{
    title: 'Sample Project', techStack: 'Python',
    bullets: [{ id: 'proj_001_b01', text: 'Built a sample forecasting model in Python.' },
      { id: 'proj_001_b02', text: 'Cleaned sample datasets with Pandas.' },
      { id: 'proj_001_b03', text: 'Presented findings with Matplotlib charts.' }],
  }],
  skills: {
    'Domain & Analytics': ['Forecasting', 'KPI Development'],
    'Data Engineering, Quality & Cloud': ['Regression', 'A/B & Hypothesis Testing', 'Dbt', 'Snowflake'],
    'Bi & Reporting': ['Power BI (DAX, Power Query)'],
    'Tools & Ai (Project)': ['Git', 'RAG'],
  },
  education: [{ degree: 'MS Business Analytics', school: 'Sample University', dates: '2022 - 2024', location: '' }],
  certifications: ['Sample Analytics Certificate'],
}

check('sanitizer: nested contact exposed nested AND flattened top-level', () => {
  const { sanitizedResume } = sanitizeAndValidateResume(structuredClone(SAMPLE), [], [])
  assert.equal(sanitizedResume.contact.email, 'sample@example.com')
  assert.equal(sanitizedResume.email, 'sample@example.com')
  assert.equal(sanitizedResume.phone, '+1 555-010-0100')
  assert.equal(sanitizedResume.location, 'Chicago, IL')
  assert.ok(sanitizedResume.linkedin.includes('linkedin.com'))
})

check('sanitizer: top-level-only contact shape also merged into nested', () => {
  const flat = structuredClone(SAMPLE)
  flat.candidate.contact = {}
  flat.email = 'flat@example.com'; flat.phone = '+1 555-010-0101'; flat.location = 'Austin, TX'
  const n = normalizeCanonical(flat)
  assert.equal(n.contact.email, 'flat@example.com')
  assert.equal(n.email, 'flat@example.com')
})

check('headline: domain + tool keywords preserved, not bare role', () => {
  const { sanitizedResume } = sanitizeAndValidateResume(structuredClone(SAMPLE), [], [])
  assert.ok(sanitizedResume.headline.includes('Supply Chain'), sanitizedResume.headline)
  assert.ok(sanitizedResume.headline.includes('SQL'), sanitizedResume.headline)
  assert.ok(sanitizedResume.headline.includes('Power BI'), sanitizedResume.headline)
  assert.equal(preserveHeadline('DATA ANALYST | SUPPLY CHAIN ANALYTICS | SQL | POWER BI'),
    'Data Analyst | Supply Chain Analytics | SQL | Power BI')
})

check('acronym casing: dbt / BI / AI never Dbt / Bi / Ai', () => {
  assert.equal(formatSkillTitleCase('Dbt'), 'dbt')
  assert.equal(formatSkillTitleCase('Bi & Reporting'), 'BI & Reporting')
  assert.equal(formatSkillTitleCase('Ai (Project)'), 'AI (Project)')
  assert.equal(formatSkillTitleCase('Sql'), 'SQL')
})

check('skills: Regression + A/B leave engineering bucket for analytics', () => {
  const out = normalizeCategorizedSkills(structuredClone(SAMPLE.skills))
  assert.ok(!out['Data Engineering, Quality & Cloud'].includes('Regression'))
  assert.ok(!out['Data Engineering, Quality & Cloud'].some((s) => s.startsWith('A/B')))
  assert.ok(out['Domain & Analytics'].includes('Regression'))
  assert.ok(out['Domain & Analytics'].some((s) => s.startsWith('A/B')))
  assert.ok(out['Data Engineering, Quality & Cloud'].includes('dbt'))
  assert.ok(out['BI & Reporting'])
  assert.ok(out['Tools & AI (Project)'])
})

check('weak_opener: present-tense action verbs are strong, duty phrases weak', () => {
  for (const t of ['Develop forecasting models', 'Automate weekly reporting',
    'Gather requirements from stakeholders', 'Query transaction tables',
    'Run UAT with business users', 'Scripted recurring reports', 'Set up a RAG pipeline']) {
    assert.equal(isWeakOpener(t), false, t)
  }
  for (const t of ['Responsible for reporting', 'Worked on dashboards', 'Helped with data cleaning']) {
    assert.equal(isWeakOpener(t), true, t)
  }
  const { warnings } = sanitizeAndValidateResume(structuredClone(SAMPLE), [], [])
  assert.equal(warnings.filter((w) => w.type === 'weak_opener').length, 0, JSON.stringify(warnings))
})

check('bullet engine: derived-metric outcome bullets are achievements, not duty', () => {
  const cases = [
    'Automate weekly supply chain reporting with Python, SQL and Airflow, freeing up about 15 analyst hours a week.',
    'Query 10M+ row transaction tables and tune slow SQL to roughly halve run times.',
    'Scripted recurring operational reports in Python, cutting manual effort by about half.',
    'Streamlined enterprise reporting with Python and SQL, reducing manual effort by about two-thirds.',
  ]
  for (const t of cases) assert.equal(classifyBullet(t).type, 'achievement', t)
  assert.equal(classifyBullet('Maintain weekly reports for stakeholders.').type, 'duty')
})

check('metric ladder: halve -> ~50% derived; about half / two-thirds stay derived', () => {
  assert.deepEqual(derivablePercents('roughly halve run times').map((d) => d.pct), [50])
  assert.equal(classifyMetric({ original: 'tune SQL to roughly halve run times', rewritten: 'tuned SQL, cutting run times by ~50%' }).level, 'derived')
  assert.equal(classifyMetric({ original: 'cutting manual effort by about half', rewritten: 'cutting manual effort by ~50%' }).level, 'derived')
  assert.equal(classifyMetric({ original: 'reducing manual effort by about two-thirds', rewritten: 'reducing manual effort by ~66%' }).level, 'derived')
})

check('metricFit: derived metric reads preserve_existing, no second number invited', () => {
  const brief = buildRewriteBrief({
    bulletItems: [
      { bulletId: 'exp_001_b01', section: 'experience', company: 'SampleCorp', roleTitle: 'Data Analyst', text: 'Scripted reports in Python, cutting manual effort by about half.' },
      { bulletId: 'exp_001_b02', section: 'experience', company: 'SampleCorp', roleTitle: 'Data Analyst', text: 'Streamlined reporting, reducing manual effort by about two-thirds.' },
    ],
  })
  assert.equal(brief.metricFit[0].fit, 'preserve_existing', JSON.stringify(brief.metricFit))
  assert.equal(brief.metricFit[1].fit, 'preserve_existing', JSON.stringify(brief.metricFit))
})

check('planner: Gather requirements proves Requirements Gathering (not prep-doc-only)', () => {
  const items = [
    { bulletId: 'exp_001_b01', section: 'experience', text: 'Gather requirements from planning stakeholders and build Power BI dashboards for 15+ inventory KPIs, now used by 40+ people.' },
    { bulletId: 'exp_002_b01', section: 'experience', text: 'Created Power BI and Tableau dashboards covering 12+ operational KPIs.' },
  ]
  const { classified, claimedOnlySkills } = classifyResumeBullets({
    bulletItems: items, knownSkills: ['Requirements Gathering', 'KPI Development'],
    skillsSection: ['Requirements Gathering', 'KPI Development'],
  })
  assert.ok(!claimedOnlySkills.includes('Requirements Gathering'), JSON.stringify(claimedOnlySkills))
  assert.ok(!claimedOnlySkills.includes('KPI Development'), JSON.stringify(claimedOnlySkills))
  const plan = planWeaves({ classified, skillsToProve: ['Requirements Gathering', 'KPI Development'] })
  for (const p of plan.plans) assert.equal(p.lane, 'already_proven', `${p.skill}: ${p.lane} ${p.reason}`)
})

check('JD bucket 0 JD: match % null, missing empty, no complete-coverage claim', () => {
  const a = computeKeywordAlignment({
    canonicalResume: structuredClone(SAMPLE), targetJobDescription: '',
    targetRole: 'Data Analyst', marketProfile: null, detectedDomain: '', industryVertical: null,
  })
  assert.equal(a.totalJds, 0)
  assert.equal(a.matchPercent, null)
  assert.equal(a.marketDataPending, true)
  assert.equal(a.marketDataState, 'empty_bucket')
  assert.deepEqual(a.missingFromResume, [])
  assert.equal(a.isCompleteCoverage, false)
  assert.ok(/empty|no jd/i.test(a.sourceLabel), a.sourceLabel)
})

check('python DOCX: nested contact renders, NO bullet cap, headline + skills order + casing', () => {
  const { sanitizedResume } = sanitizeAndValidateResume(structuredClone(SAMPLE), [], [])
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pipeline-docx-'))
  const inPath = path.join(tmp, 'in.json')
  const outPath = path.join(tmp, 'out.docx')
  fs.writeFileSync(inPath, JSON.stringify(sanitizedResume))
  const stdout = execFileSync('python3',
    [new URL('../services/pythonDocxGenerator.py', import.meta.url).pathname, inPath, outPath],
    { encoding: 'utf8' })
  const report = JSON.parse(stdout.split('RENDER_REPORT ')[1])
  assert.equal(report.contactRendered, true)
  assert.equal(report.experienceBulletsRendered, 19, JSON.stringify(report))
  assert.equal(report.experienceBulletsCut, 0)
  assert.equal(report.projectBulletsRendered, 3)
  assert.equal(report.projectBulletsCut, 0)
  assert.ok(report.sectionOrder.indexOf('Technical Skills') > report.sectionOrder.indexOf('Projects'),
    JSON.stringify(report.sectionOrder))
  const text = execFileSync('python3', ['-c',
    'import docx,sys; print("\\n".join(p.text for p in docx.Document(sys.argv[1]).paragraphs))', outPath],
    { encoding: 'utf8' })
  assert.ok(text.includes('sample@example.com'), 'contact email missing')
  assert.ok(text.includes('SUPPLY CHAIN'), 'headline domain missing')
  assert.ok(text.includes('POWER BI'), 'headline tool missing')
  assert.ok(!/\bDbt\b|\bBi &|\bAi \(/.test(text), 'titlecase gadbad present')
  assert.ok(text.includes('dbt'), 'dbt casing missing')
  const skillsAt = text.indexOf('TECHNICAL SKILLS')
  const projectsAt = text.indexOf('\nPROJECTS')
  assert.ok(skillsAt > -1 && skillsAt > projectsAt, 'proof first: skills wall after projects')
  const domainLine = text.split('\n').find((l) => l.startsWith('Domain & Analytics')) || ''
  assert.ok(domainLine.includes('Regression'), domainLine)
})

check('parenthetical skill: claimedOnly cleared by base proof, no per-bullet retention obligation', () => {
  const items = [{ bulletId: 'exp_001_b01', section: 'experience', text: 'Automate reporting with Python and SQL, freeing up about 15 analyst hours a week.' }]
  const { classified, claimedOnlySkills } = classifyResumeBullets({
    bulletItems: items,
    skillsSection: ['Python (Pandas, NumPy, SciPy)', 'SQL (CTEs, Window Functions)'],
  })
  assert.deepEqual(claimedOnlySkills, [])
  assert.ok(!classified[0].provenSkills.some((s) => s.includes('(')),
    JSON.stringify(classified[0].provenSkills))
})

console.log(`\n${passed} passed, ${failed} failed (SAMPLE data, no live LLM)`)
if (failed > 0) { console.log(failures.join('\n')); process.exit(1) }
