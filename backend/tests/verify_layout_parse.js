/**
 * Layout merge + parse cleanup regression suite (23 Dec 2026 IST).
 * SAMPLE fictional data only, no live LLM, no DB, no spend.
 * Run: node backend/tests/verify_layout_parse.js
 *
 * Contract for BOTH renderers (docxResumeService.js and the python
 * fallback pythonDocxGenerator.py, which is the one runnable locally):
 *   header, Professional Summary, Work Experience, Projects,
 *   Technical Skills (compact categorized dense wall), Education,
 *   Certifications — proof first, wall second (Alekya universal
 *   v11/G), regardless of input order. No section dropped.
 *   Header lines use explicit " | " text separators (role|dates,
 *   company|location, school|dates, degree|location, project
 *   title|meta): tab-separated runs extract joined in ATS text
 *   extraction ("Data AnalystAug 2025", "PwCUSA",
 *   "University of Illinois ChicagoAug 2023").
 *   No duplicate Links/LinkedIn section.
 *
 * The DOCX is rendered via the python generator; the JS renderer
 * cannot run locally (the `docx` package is not installed in this
 * checkout), so its order/separators are asserted statically on the
 * source and labelled as such.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

let passed = 0
let failed = 0
const failures = []
function check(name, fn) {
  try { fn(); passed += 1; console.log(`  PASS ${name}`) } catch (err) {
    failed += 1; failures.push(`${name}: ${err.message}`); console.log(`  FAIL ${name}: ${err.message}`)
  }
}

// Fixture: skills deliberately AFTER experience/projects/education in
// the input JSON — rendered order must not follow input order.
const FIXTURE = {
  candidate_name: 'Sample Candidate',
  target_role: 'Data Analyst',
  contact: {
    email: 'sample@example.com', phone: '+1 555-010-0100',
    location: 'Chicago, IL', linkedin: 'linkedin.com/in/sample-candidate',
  },
  summary: 'Data Analyst with SQL and Power BI reporting experience.',
  experiences: [{
    role: 'Data Analyst', company: 'PwC', location: 'USA',
    duration: 'Aug 2025 - Present',
    bullets: [
      'Built SQL reports for operations stakeholders, cutting manual effort by about half.',
      'Automated weekly Power BI dashboards for inventory KPIs.',
    ],
  }],
  projects: [{
    title: 'Forecasting Dashboard', techStack: 'Python, Pandas',
    dates: 'Jan 2025 - Mar 2025', link: 'github.com/sample-candidate/forecasting',
    bullets: ['Built a sample forecasting model in Python.'],
  }],
  education: [{
    school: 'University of Illinois Chicago',
    degree: 'MS Business Analytics',
    dates: 'Aug 2023 - May 2025', location: 'Chicago, IL',
  }],
  certifications: ['Sample Analytics Certificate'],
  skills: {
    'Programming Languages': ['Python', 'SQL'],
    'BI & Reporting': ['Power BI', 'Tableau'],
  },
  // Duplicate of the contact-line LinkedIn (www/https variant), a bare
  // generic label, and one genuinely distinct link.
  links: [
    'https://www.linkedin.com/in/sample-candidate',
    'LinkedIn',
    { label: 'Kaggle', url: 'kaggle.com/samplecandidate' },
  ],
}

function renderViaPython(resume) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'layout-parse-'))
  const inPath = path.join(tmp, 'in.json')
  const outPath = path.join(tmp, 'out.docx')
  fs.writeFileSync(inPath, JSON.stringify(resume))
  const stdout = execFileSync('python3',
    [new URL('../services/pythonDocxGenerator.py', import.meta.url).pathname, inPath, outPath],
    { encoding: 'utf8' })
  const report = JSON.parse(stdout.split('RENDER_REPORT ')[1])
  const text = execFileSync('python3', ['-c',
    'import docx,sys; print("\\n".join(p.text for p in docx.Document(sys.argv[1]).paragraphs))', outPath],
    { encoding: 'utf8' })
  return { report, text }
}

const { report, text } = renderViaPython(structuredClone(FIXTURE))
const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
// Simulate ATS extraction that drops tab characters entirely.
const tabStripped = text.replace(/\t/g, '')

check('python DOCX: proof-first order header < summary < experience < projects < skills < education < certifications', () => {
  const order = ['SAMPLE CANDIDATE', 'PROFESSIONAL SUMMARY',
    'WORK EXPERIENCE', 'PROJECTS', 'TECHNICAL SKILLS', 'EDUCATION', 'CERTIFICATIONS']
  const idx = order.map((h) => text.indexOf(h))
  idx.forEach((i, k) => assert.ok(i > -1, `${order[k]} missing`))
  for (let k = 1; k < idx.length; k += 1) {
    assert.ok(idx[k] > idx[k - 1], `${order[k]} must come after ${order[k - 1]}`)
  }
  assert.deepEqual(report.sectionOrder.slice(0, 6),
    ['Professional Summary', 'Work Experience', 'Projects',
      'Technical Skills', 'Education', 'Certifications'], JSON.stringify(report.sectionOrder))
})

check('python DOCX: skills compact + categorized, one line per category, after projects (proof first)', () => {
  const langLine = lines.find((l) => l.startsWith('Programming Languages:')) || ''
  const biLine = lines.find((l) => l.startsWith('BI & Reporting:')) || ''
  assert.ok(langLine.includes('Python') && langLine.includes('SQL'), langLine)
  assert.ok(biLine.includes('Power BI') && biLine.includes('Tableau'), biLine)
  assert.ok(text.indexOf(langLine) > text.indexOf('PROJECTS'), 'skills wall must follow proof sections')
})

check('python DOCX: experience bulleted, employer/title/dates/location separately present', () => {
  assert.ok(lines.includes('Data Analyst | Aug 2025 - Present'), lines.join(' / '))
  assert.ok(lines.includes('PwC | USA'), lines.join(' / '))
  const segments = lines.flatMap((l) => l.split('|').map((s) => s.trim()))
  for (const part of ['Data Analyst', 'Aug 2025 - Present', 'PwC', 'USA']) {
    assert.ok(segments.includes(part), `${part} not a separate segment`)
  }
  assert.ok(lines.some((l) => l.startsWith('•') && l.includes('Built SQL reports')), 'experience bullet missing')
  assert.equal(report.experienceBulletsRendered, 2)
  assert.equal(report.experienceBulletsCut, 0)
})

check('python DOCX: project title|meta and education school|dates, degree|location separated', () => {
  const projLine = lines.find((l) => l.startsWith('Forecasting Dashboard')) || ''
  assert.ok(projLine.includes('Forecasting Dashboard | Python, Pandas'), projLine)
  assert.ok(projLine.includes(' | Jan 2025 - Mar 2025'), projLine)
  assert.ok(lines.includes('University of Illinois Chicago | Aug 2023 - May 2025'), lines.join(' / '))
  assert.ok(lines.includes('MS Business Analytics | Chicago, IL'), lines.join(' / '))
})

check('python DOCX: no joined strings, even under tab-dropping extraction', () => {
  assert.ok(!text.includes('\t'), 'tab character present in extracted text')
  for (const joined of ['Data AnalystAug', 'PwCUSA', 'University of Illinois ChicagoAug',
    'AnalyticsChicago', 'DashboardPython']) {
    assert.ok(!tabStripped.includes(joined), `joined string present: ${joined}`)
  }
  // Generic shape: lowercase letter glued to a month-year date.
  assert.ok(!/[a-z](?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}/.test(tabStripped),
    'letter-glued date present')
})

check('python DOCX: no duplicate Links/LinkedIn — contact URL once, distinct link kept once', () => {
  const occurrences = text.split('linkedin.com/in/sample-candidate').length - 1
  assert.equal(occurrences, 1, `linkedin URL appears ${occurrences} times`)
  assert.equal(lines.filter((l) => l === 'LINKS').length, 1, 'Links heading must appear at most once')
  assert.ok(text.includes('kaggle.com/samplecandidate'), 'distinct link dropped')
  assert.ok(!/linkedin\.com\/in\/LinkedIn/.test(text), 'invented generic LinkedIn URL present')
})

check('python DOCX: links that only duplicate the contact line render no Links section', () => {
  const dupOnly = structuredClone(FIXTURE)
  dupOnly.links = ['https://www.linkedin.com/in/sample-candidate/', 'LinkedIn']
  const { text: t2 } = renderViaPython(dupOnly)
  assert.ok(!/^LINKS$/m.test(t2), 'duplicate-only Links section rendered')
  assert.equal(t2.split('linkedin.com/in/sample-candidate').length - 1, 1)
})

check('JS renderer (static, docx pkg not installed locally): same order + pipe separators, no tab runs', () => {
  const src = fs.readFileSync(new URL('../services/docxResumeService.js', import.meta.url), 'utf8')
  const headingAt = (t) => src.indexOf(`createSectionHeading('${t}'`)
  // 27 Dec: skills heading section-order variant se aata hai
  // (default Technical Skills, competencies-first mein Core
  // Competencies); block order source mein wahi proof-first hai,
  // render order variant resolver tay karta hai.
  const variantSrc = fs.readFileSync(
    new URL('../agents/resume/synthesis/sectionOrder27Dec.js', import.meta.url), 'utf8')
  assert.ok(variantSrc.includes("'Technical Skills'")
    && variantSrc.includes("'Core Competencies'")
    && src.includes('sectionOrder.skillsHeading'), 'skills heading variant wiring missing')
  const order = ['Professional Summary', 'Work Experience', 'Projects',
    'Education', 'Certifications']
  const idx = order.map(headingAt)
  const skillsIdx = src.indexOf("collectSection('skills'")
  assert.ok(skillsIdx > headingAt('Projects') && skillsIdx < headingAt('Education'),
    'JS: skills block must sit between projects and education blocks')
  idx.forEach((i, k) => assert.ok(i > -1, `${order[k]} heading missing in JS renderer`))
  for (let k = 1; k < idx.length; k += 1) {
    assert.ok(idx[k] > idx[k - 1], `JS: ${order[k]} must come after ${order[k - 1]}`)
  }
  assert.ok(!src.includes('`\\t${'), 'JS: tab-separated run still present')
  for (const sep of ['` | ${duration}`', "join(' | ')", '` | ${dates}`', '` | ${location}`', '` | ${rightMeta}`']) {
    assert.ok(src.includes(sep), `JS: separator missing: ${sep}`)
  }
  const pySrc = fs.readFileSync(new URL('../services/pythonDocxGenerator.py', import.meta.url), 'utf8')
  assert.ok(!pySrc.includes('f"\\t{'), 'python: tab-separated run still present')
})

console.log(`\n${passed} passed, ${failed} failed (SAMPLE data, no live LLM)`)
if (failed > 0) { console.log(failures.join('\n')); process.exit(1) }
