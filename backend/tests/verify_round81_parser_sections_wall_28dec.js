/**
 * Round81 parser/sections/header/links/projects/education/
 * certifications/skills-wall audit (deterministic, no paid, no push).
 * Run: node backend/tests/verify_round81_parser_sections_wall_28dec.js
 * Every case was probe-confirmed broken before the fix.
 */
import assert from 'node:assert/strict'
import { ResumeNormalizer as N, assessDeterministicParse } from '../agents/resume/resumeAgent.normalizer.js'
import { buildSkillManifest, ensureClaimedSkillsInWall, skillPresentInWall } from '../agents/resume/synthesis/skillManifest.js'
import { measureSkillsWall } from '../agents/resume/synthesis/skillsWallCritic27Dec.js'
import { buildContactHeaderItems } from '../agents/resume/synthesis/contactHeader27Dec.js'
import { TextNormalizer } from '../services/documentParser/textNormalizer.js'
import { formatSkillTitleCase, normalizeCategorizedSkills } from '../services/skillCasing.js'
import { groupByCategory } from '../services/docxResumeService.js'
import { normalizeEducationItem, normalizeCanonical } from '../services/resumeValidator.js'
import { resumeToExportedText } from '../utils/renderCandidateResumePdf.js'
import { extractLinkedInUrl } from '../utils/linkedinUrlUtils.js'

let pass = 0
const check = (name, fn) => { fn(); pass++; console.log(`ok ${pass} - ${name}`) }

// ── Header / name / location / links ──────────────────────────────
check('name|role, name-role, name,role headers keep name + role headline', () => {
  for (const h of ['John Smith | Data Analyst', 'John Smith - Data Analyst', 'John Smith, Data Analyst']) {
    const c = N.normalize(`${h}\njohn@x.com\nSUMMARY\nData analyst with 3 years building dashboards for teams.`)
    assert.equal(c.candidate.name, 'John Smith', h)
    assert.equal(c.candidate.headline, 'Data Analyst', h)
  }
})
check('long multi-part name (>50 chars) preserved', () => {
  const name = 'Venkata Subrahmanyam Krishna Murthy Chakravarthy Rao'
  const c = N.normalize(`${name}\nData Analyst\njohn@x.com\nSKILLS\nSQL, Python`)
  assert.equal(c.candidate.name, name)
})
check('Indian location + portfolio harvested, +91 inferred', () => {
  const c = N.normalize('Priya Sharma\nData Analyst\nBengaluru, India | 9876543210 | priya@x.com | priya.dev\nSKILLS\nSQL, Python')
  assert.equal(c.candidate.contact.location, 'Bengaluru, India')
  assert.equal(c.candidate.phone, '+91 9876543210')
  assert.equal(c.candidate.contact.portfolio, 'https://priya.dev')
})
check('full-state location, LinkedIn colon form, evil GitHub host rejected', () => {
  const c = N.normalize('Priya Sharma\nData Analyst\nDallas, Texas | priya@x.com | LinkedIn:linkedin.com/in/priya-sharma | evilgithub.com/priya\nSKILLS\nSQL')
  assert.equal(c.candidate.contact.location, 'Dallas, Texas')
  assert.equal(c.candidate.contact.linkedin, 'https://www.linkedin.com/in/priya-sharma')
  assert.equal(c.candidate.contact.github, '')
  assert.equal(extractLinkedInUrl('evil.example/linkedin.com/in/x'), '')
})
check('contact header skips N/A placeholders and unsafe schemes', () => {
  const items = buildContactHeaderItems({ location: 'N/A', phone: 'null', email: 'N/A', portfolio: 'javascript:alert(1)', github: 'github.com/john' })
  assert.deepEqual(items.map((i) => i.kind), ['github'])
})

// ── Sections ──────────────────────────────────────────────────────
check('heading variants route (research/additional/prior/leadership/clinical/volunteer)', () => {
  for (const h of ['Research Experience', 'Additional Experience', 'Prior Experience', 'Leadership Experience', 'Clinical Experience', 'Volunteer Work']) {
    assert.equal(N.matchSectionHeading(h), 'experience', h)
  }
  assert.equal(N.matchSectionHeading('Key Skills & Competencies'), 'skills')
  assert.equal(N.matchSectionHeading('Technical Skills & Certifications'), 'skills_and_certifications')
  assert.equal(N.matchSectionHeading('Education & Skills'), 'education_and_skills')
  assert.equal(N.matchSectionHeading('Publications & Presentations'), 'achievements')
})
check('combined Experience & Projects: project is not a fake job', () => {
  const c = N.normalize('John Smith\nData Analyst\njohn@x.com\nEXPERIENCE & PROJECTS\nSales Dashboard | Power BI\n• Built dashboard for sales teams.\nAnalyst | Acme | Jan 2022 - Present\n• Built reports for sales teams using SQL.')
  assert.equal(c.projects.length, 1)
  assert.equal(c.projects[0].title, 'Sales Dashboard')
  assert.equal(c.experience.length, 1)
  assert.equal(c.experience[0].company, 'Acme')
})
check('misc section preserved in canonical (interests/visa/notice)', () => {
  const c = N.normalize('John Smith\nData Analyst\njohn@x.com\nSKILLS\nSQL, Python\nINTERESTS\nChess, Photography\nPERSONAL DETAILS\nVisa Status: H-1B, requires sponsorship\nNotice Period: 30 days')
  const texts = c.misc.map((m) => m.text)
  assert.ok(texts.some((t) => t.includes('Chess')))
  assert.ok(texts.some((t) => t.includes('H-1B')))
  assert.ok(texts.some((t) => t.includes('Notice Period')))
})
check('empty education/certifications headings respected, nothing invented', () => {
  const c = N.normalize('John Smith\nData Analyst\njohn@x.com\nSUMMARY\nB.S. graduate from State University with dashboard experience for sales teams.\nSKILLS\nSQL, PMP, Python\nEDUCATION\nCERTIFICATIONS\nPROJECTS\nSales Dashboard | Power BI\n• Built dashboard tracking revenue for regional sales teams.')
  assert.equal(c.education.length, 0)
  assert.equal(c.certifications.length, 0)
})
check('duplicate education/project entries render once, skills deduped', () => {
  const c = N.normalize('John Smith\nData Analyst\njohn@x.com\nEDUCATION\nB.S. CS, State University, 2020\nB.S. CS, State University, 2020\nPROJECTS\nDash | Power BI\n• Built one.\nDash | Power BI\n• Built one.\nSKILLS\nSQL\nSKILLS\nPython, SQL')
  assert.equal(c.education.length, 1)
  assert.equal(c.projects.length, 1)
  assert.deepEqual(c.skills.map((s) => s.name), ['SQL', 'Python'])
})
check('fresher (education+skills, no experience) is a sufficient parse', () => {
  const c = N.normalize('John Smith\nData Analyst\njohn@x.com\nEDUCATION\nBCA, Gujarat University, 2024\nSKILLS\nSQL, Python, Excel, Power BI')
  assert.equal(assessDeterministicParse(c, c.rawText).sufficient, true)
})
check('two-column gutter survives cleanText', () => {
  const two = 'SKILLS          WORK EXPERIENCE\nSQL, Python     Built dashboards\nExcel           Led reporting'
  assert.equal(TextNormalizer.detectMultiColumn(TextNormalizer.cleanText(two)), true)
})

// ── Projects ──────────────────────────────────────────────────────
check('bullet-less project list does not merge into one mega-title', () => {
  const p = N.parseProjects(['Chat App | React, Node.js', 'Weather App | Python, Flask', 'Sales Dashboard', 'Tech Stack: Power BI, SQL', '• Built dashboard for sales.'])
  assert.equal(p.length, 3)
  assert.equal(p[0].title, 'Chat App')
  assert.equal(p[0].techStack, 'React, Node.js')
  assert.equal(p[2].techStack, 'Power BI, SQL')
  assert.equal(p[2].bullets.length, 1)
})

// ── Education ─────────────────────────────────────────────────────
check('GPA/coursework preserved, Expected graduation kept', () => {
  const e = N.parseEducation(['BCA, Gujarat University, 2022', 'CGPA: 7.44', 'Relevant Coursework: DSA, DBMS'])
  assert.equal(e[0].gpa, 'CGPA: 7.44')
  assert.ok(e[0].details[0].includes('Coursework'))
  const e2 = N.parseEducation(['M.S. Data Science, State University, Expected May 2027'])
  assert.equal(e2[0].dates, 'Expected May 2027')
})
check('Indian degrees in combined Education & Certifications stay education', () => {
  const c = N.normalize('John Smith\nData Analyst\njohn@x.com\nEDUCATION & CERTIFICATIONS\nM.S. Data Science, State University, 2024\nBCA, GTU, 2022\nMBA, IIM Ahmedabad, 2020\nSKILLS\nSQL, Python')
  assert.equal(c.education.length, 3)
  assert.equal(c.certifications.length, 0)
})
check('validator education: CGPA is not the degree, BCA is a degree', () => {
  const e = normalizeEducationItem('BCA, Gujarat University, 2022, CGPA 7.44')
  assert.equal(e.degree, 'BCA')
  assert.equal(e.gpa, 'CGPA 7.44')
})

// ── Certifications ────────────────────────────────────────────────
check('pipe/comma cert forms parse name+issuer+year, credential id attaches', () => {
  const certs = N.parseCertifications(['AWS Certified Solutions Architect | Amazon | 2023', 'Google Data Analytics Certificate, Coursera, 2023', 'Credential ID: ABC123456'])
  assert.equal(certs.length, 2)
  assert.deepEqual([certs[0].name, certs[0].issuer, certs[0].year], ['AWS Certified Solutions Architect', 'Amazon', '2023'])
  assert.equal(certs[1].issuer, 'Coursera')
  assert.ok(certs[1].credential.includes('ABC123456'))
})
check('cert dash-variant duplicates dedupe', () => {
  const certs = N.parseCertifications(['AWS Certified Solutions Architect - Associate', 'AWS Certified Solutions Architect – Associate'])
  assert.equal(certs.length, 1)
})
check('normalizeCanonical keeps cert issuer/year and education GPA', () => {
  const c = normalizeCanonical({
    candidate: { name: 'John Smith' },
    education: [{ degree: 'BCA', school: 'Gujarat University', dates: '2022', gpa: 'CGPA: 7.44' }],
    certifications: [{ name: 'PMP', issuer: 'PMI', year: '2023' }],
    misc: ['Chess'],
  })
  assert.equal(c.education[0].gpa, 'CGPA: 7.44')
  assert.equal(c.certifications[0].issuer, 'PMI')
  assert.deepEqual(c.misc, ['Chess'])
})

// ── Skills wall ───────────────────────────────────────────────────
check('C/C++/C#/F# are distinct wall skills everywhere', () => {
  const manifest = buildSkillManifest(['C', 'C++', 'C#', 'F#'])
  assert.equal(manifest.count, 4)
  const ensured = ensureClaimedSkillsInWall({ Languages: ['C'] }, ['C++', 'C#'])
  assert.deepEqual(ensured.added.sort(), ['C#', 'C++'])
  assert.equal(skillPresentInWall('CI/CD', ['CI/CD Pipelines']), true)
})
check('Power is not covered by Excel (Power Query)', () => {
  const manifest = buildSkillManifest(['Power', 'Excel (Power Query, Power Pivot)'])
  assert.equal(manifest.count, 2)
})
check('parseSkills: symbols, spaced compounds, table durations, long skill', () => {
  const names = N.parseSkills(['Languages: C, C++, C#, F#, r, .NET, CI / CD, HTML / CSS']).map((s) => s.name)
  assert.ok(names.includes('CI/CD') && names.includes('HTML/CSS') && names.includes('C++'))
  const table = N.parseSkills(['Python | 5 years | Expert', 'SQL - 4 years experience',
    'Microsoft Azure Data Factory Pipelines and Synapse Analytics Workspaces']).map((s) => s.name)
  assert.deepEqual(table, ['Python', 'SQL', 'Microsoft Azure Data Factory Pipelines and Synapse Analytics Workspaces'])
})
check('wall proven check is boundary-aware (Java!=JavaScript, Go!=going, R counts)', () => {
  const m = measureSkillsWall({ categorizedSkills: { Languages: ['Java', 'Go', 'R', 'C++'] },
    bullets: ['Built JavaScript apps going fast with R and C++'] })
  assert.equal(m.provenCount, 2)
})
check('General/Other category skills render (renamed, never dropped)', () => {
  const groups = groupByCategory({ General: ['SQL', 'Python'], 'Other Skills': ['Excel'] })
  const flat = groups.flatMap(([, list]) => list)
  assert.deepEqual(flat.sort(), ['Excel', 'Python', 'SQL'])
  assert.ok(!groups.some(([cat]) => /general|other/i.test(cat)))
})
check('claimed Agile/Scrum/Communication stay in the wall', () => {
  const groups = groupByCategory(['Agile', 'Scrum', 'Communication', 'SQL'], 'Data Analyst')
  const flat = groups.flatMap(([, list]) => list)
  for (const s of ['Agile', 'Scrum', 'Communication', 'SQL']) assert.ok(flat.includes(s), s)
})
check('casing: .NET / Power BI brands; cross-category dedupe keeps C variants', () => {
  assert.equal(formatSkillTitleCase('.net'), '.NET')
  assert.equal(formatSkillTitleCase('powerbi'), 'Power BI')
  const wall = normalizeCategorizedSkills({ Languages: ['SQL', 'C', 'C++', 'C#'], Tools: ['sql', 'Excel'] })
  assert.deepEqual(wall.Tools, ['Excel'])
  assert.equal(wall.Languages.length, 4)
})
check('ensure wall renames dump category, count invariant', () => {
  const out = ensureClaimedSkillsInWall({ General: ['SQL'] }, ['C++'])
  assert.ok(!Object.keys(out.categorizedSkills).includes('General'))
  assert.equal(Object.values(out.categorizedSkills).flat().length, 2)
})

// ── Exported text ─────────────────────────────────────────────────
check('exported text: full header order, no empty headings, extras present', () => {
  const text = resumeToExportedText({
    name: 'John', headline: 'Analyst',
    contact: { location: 'Dallas, TX', phone: '555', email: 'j@x.com', linkedin: 'linkedin.com/in/j', github: 'github.com/j', portfolio: 'j.dev' },
    summary: 'S', roles: [], projects: [{ title: 'P', techStack: 'SQL', bullets: ['b'] }],
    skillsLines: [{ category: 'Tools', names: ['SQL'] }],
    education: [{ degree: 'BCA', school: 'GU', dates: '2022', gpa: 'CGPA: 7.44' }],
    certifications: [{ name: 'PMP', issuer: 'PMI', year: '2023' }],
    achievements: ['Won X'], languages: ['English'],
    links: [{ label: 'Kaggle', url: 'kaggle.com/j' }], misc: ['Chess'],
  })
  assert.ok(text.includes('github.com/j') && text.includes('j.dev'))
  assert.ok(!text.includes('WORK EXPERIENCE'))
  assert.ok(text.includes('CGPA: 7.44') && text.includes('PMP | PMI | 2023'))
  assert.ok(text.includes('ACHIEVEMENTS') && text.includes('ADDITIONAL INFORMATION'))
})

console.log(`\nRound81 parser/sections/wall: ${pass}/${pass} checks pass`)
