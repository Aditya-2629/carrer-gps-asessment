// Five-critic pipeline improvements tod-phod (23 Dec 2026 IST).
// Accepted 1-8 exact breaking cases + synthetic edge cases.
// Rejected guards: no core-skills strip, no 40-55 word cap, no
// diluter ban, no years floor, no page-fill spacing. Bolding WHY
// untouched (verify_emphasis_bolding alag se chalta hai).
import assert from 'assert'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { execFileSync } from 'child_process'
import {
  polishResume, fixSummaryGrammar, canonicalHeadlineSegment,
  canonicalConsistency, formatPhone, normalizeDateRange,
  validateContactLinks, addSummaryProofSlot, bulletStrength,
} from '../services/resumeClaudePolish.js'
import { buildTwoVersions } from '../services/resumePlaceholders.js'

let n = 0
const check = (label, cond, extra = '') => {
  n++; assert.ok(cond, `${label} ${extra}`); console.log(`ok ${n} - ${label}`)
}
const exp = (company, dates, bullets, isCurrent = false) =>
  ({ role: 'Analyst', company, dates, isCurrent,
     bullets: bullets.map((text) => ({ text })) })
const base = (o) => ({
  candidate: { name: o.name || 'Test Candidate', headline: o.headline,
    contact: o.contact || {} },
  headline: o.headline, header: o.header || [], summary: o.summary,
  experiences: o.experiences, projects: o.projects || [],
  education: o.education || [], skills: o.skills || [],
  certifications: o.certifications || [], links: [],
})
const skill = (name, category = 'Tools') => ({ name, category })

// ---- (2) Summary grammar gate: exact Sanjana cases ----
{
  const changes = []
  const out = fixSummaryGrammar(
    'Experience automating building Power BI and Tableau dashboards that monitor KPIs across health insurance and medical claims and clinical operations.',
    changes)
  check('grammar: double gerund fixed', !/automating building/.test(out), out)
  check('grammar: concrete gerund kept', /Experience building Power BI/.test(out), out)
  check('grammar: conjunction chain -> commas + final and',
    out.includes('health insurance, medical claims, and clinical operations'), out)
  const keep = fixSummaryGrammar(
    'Experience including building dashboards and automating reporting.', [])
  check('grammar: "including building" legitimate, untouched',
    keep.includes('including building'), keep)
  const jd = fixSummaryGrammar('Experience automating building dashboards.', [],
    ['Automation'])
  check('grammar: JD-demanded gerund kept with and (coverage)',
    jd.includes('automating and building'), jd)
  const chain2 = fixSummaryGrammar(
    'Skilled in SQL and Python and Power BI.', [])
  check('grammar: tool list chain fixed',
    chain2.includes('SQL, Python, and Power BI'), chain2)
  const verbClause = fixSummaryGrammar(
    'Translates needs into specifications and coordinates UAT and validates results.', [])
  check('grammar: verb clause chain not mangled into noun list',
    !verbClause.includes('specifications, and coordinates'), verbClause)
}

// ---- (3) Headline canonical exact term ----
{
  const proved = 'Built Spring Boot microservices with Spring Security. Power BI dashboards.'
  check('canonical: Spring -> Spring Boot when proved',
    canonicalHeadlineSegment('Spring', proved) === 'Spring Boot')
  check('canonical: Spring stays when Spring Boot unproved (no invent)',
    canonicalHeadlineSegment('Spring', 'Java and SQL work.') === 'Spring')
  check('canonical: Spring Security distinct, untouched',
    canonicalHeadlineSegment('Spring Security', proved) === 'Spring Security')
  check('canonical: casing exact (power bi -> Power BI)',
    canonicalHeadlineSegment('power bi', proved) === 'Power BI')
  const r = polishResume(base({
    headline: 'Senior Full Stack Software Developer | React | Node.js | Java | Spring',
    summary: 'Senior developer building web applications with React and Java Spring Boot.',
    experiences: [exp('Bank', 'Apr 2025 - Present', [
      'Design React proof-of-concepts on Spring Boot microservices for HR modernization.'], true)],
    skills: [skill('Spring Boot', 'Backend'), skill('React', 'Frontend')],
  })).resume
  check('canonical: Alekya headline Spring Boot exact',
    r.headline.endsWith('Spring Boot'), r.headline)
  check('canonical: consistency gate clean after polish',
    canonicalConsistency(r).length === 0, canonicalConsistency(r).join(';'))
}

// ---- (4) Alias expansion first occurrence, nothing removed ----
{
  const r = polishResume(base({
    headline: 'Healthcare Business Analyst | SQL | Power BI',
    summary: 'Business Analyst with 6 years of experience. Identified $1.5M+ in estimated annual opportunities. Translates needs into BRD/FRD documentation and coordinates UAT through sign-off.',
    experiences: [exp('HCSC', 'Sep 2025 - Present', [
      'Coordinate UAT for 8 releases and translate needs into BRD and FRD documents.'], true)],
    skills: [skill('UAT', 'Testing'), skill('BRD', 'BA'), skill('FRD', 'BA'),
      skill('UAT', 'Testing'), skill('HIPAA', 'Healthcare'),
      skill('SQL', 'Data'), skill('Power BI', 'Data')],
  }))
  const names = r.resume.skills.map((s) => s.name)
  check('alias: UAT expanded first occurrence',
    names[0] === 'UAT (User Acceptance Testing)', names.join('|'))
  check('alias: BRD/FRD expanded',
    names.includes('BRD (Business Requirements Document)') &&
    names.includes('FRD (Functional Requirements Document)'), names.join('|'))
  check('alias: duplicate second UAT not re-expanded',
    names.filter((x) => x === 'UAT').length === 1, names.join('|'))
  check('alias: nothing removed (count same)', names.length === 7, names.join('|'))
  check('alias: acronym match surface retained',
    names.every((x) => x.length >= 2) && names.join(' ').includes('UAT'))
  const again = polishResume(r.resume).resume
  check('alias: idempotent, no double expansion',
    !again.skills.some((s) => /\(.*\(/.test(s.name)),
    again.skills.map((s) => s.name).join('|'))
  const many = polishResume(base({
    headline: 'Analyst | SQL',
    summary: 'Analyst. Saved $50K in estimated costs.',
    experiences: [exp('Co', 'Jan 2024 - Present', ['Analyze data in SQL.'], true)],
    skills: ['UAT','BRD','FRD','RTM','SRS','HIPAA','HEDIS','PMPM','PHI','DRG']
      .map((x) => skill(x)),
  })).resume
  const expanded = many.skills.filter((s) => s.name.includes('(')).length
  check('alias: overflow cap <=6 expansions', expanded <= 6, `expanded=${expanded}`)
}

// ---- (5) Contact/date normalization ----
{
  check('phone: Sanjana +1 7036236655 -> +1 (703) 623-6655',
    formatPhone('+1 7036236655', 'Dallas, TX') === '+1 (703) 623-6655')
  check('phone: Alekya (913) 257-7715 -> +1 format',
    formatPhone('(913) 257-7715', 'Chicago, IL') === '+1 (913) 257-7715')
  check('phone: Haswanth +1 331-234-4540 -> +1 (331) 234-4540',
    formatPhone('+1 331-234-4540', 'Oswego, IL, USA') === '+1 (331) 234-4540')
  check('phone: Sahil already canonical, unchanged',
    formatPhone('+1 (872) 808-4534', 'Chicago, IL') === '+1 (872) 808-4534')
  check('phone: extension preserved',
    formatPhone('703-623-6655 x42', 'Dallas, TX') === '+1 (703) 623-6655 x42')
  check('phone: India +91 formatted, no +1 invent',
    formatPhone('+91 9876543210', 'India') === '+91 98765 43210')
  check('date: en dash -> one separator',
    normalizeDateRange('Sep 2025 – Present') === 'Sep 2025 - Present')
  check('date: "to" -> one separator',
    normalizeDateRange('Oct 2024 to Sep 2025') === 'Oct 2024 - Sep 2025')
  check('date: MM/YYYY + full month -> Mon YYYY',
    normalizeDateRange('09/2025 - September 2026') === 'Sep 2025 - Sep 2026')
  const r = polishResume(base({
    headline: 'Analyst | SQL',
    summary: 'Analyst. Saved $50K in estimated costs.',
    contact: { email: 'Sanjana.N49129@Gmail.com', phone: '+1 7036236655',
      location: 'Dallas, TX', linkedin: 'https://www.linkedin.com/in/sanjana‑nalluru/' },
    header: ['Test', 'ANALYST | SQL',
      'Dallas, TX | +1 7036236655 | Sanjana.N49129@Gmail.com | linkedin.com/in/sanjana-nalluru'],
    experiences: [exp('Co', 'June 2025 – Present', ['Analyze data in SQL.'], true)],
    skills: [skill('SQL')],
  })).resume
  check('contact: email lowercase everywhere',
    r.candidate.contact.email === 'sanjana.n49129@gmail.com' &&
    r.header[2].includes('sanjana.n49129@gmail.com'), JSON.stringify(r.header))
  check('contact: LinkedIn slug ASCII-normalized, no trailing slash',
    r.candidate.contact.linkedin === 'linkedin.com/in/sanjana-nalluru',
    r.candidate.contact.linkedin)
  check('date: experience dates normalized in JSON',
    r.experiences[0].dates === 'Jun 2025 - Present', r.experiences[0].dates)
}

// ---- (1) Link gate JSON level ----
{
  const bad = validateContactLinks(base({
    headline: 'Analyst', summary: 'x', experiences: [],
    contact: { email: 'A@Gmail.com', linkedin: 'linkedin.com/in/sanjana‑nalluru' },
  }))
  check('link gate: U+2011 URI flagged', !bad.ok &&
    bad.issues.some((i) => /ASCII/.test(i)), bad.issues.join(';'))
  const bare = validateContactLinks(base({
    headline: 'Analyst', summary: 'x', experiences: [],
    contact: { linkedin: 'LinkedIn' },
  }))
  check('link gate: bare LinkedIn label flagged, no invented URL',
    !bare.ok && bare.issues.some((i) => /bare label/.test(i)))
  const good = validateContactLinks(base({
    headline: 'Analyst', summary: 'x', experiences: [],
    contact: { email: 'a@gmail.com', linkedin: 'linkedin.com/in/sanjana-nalluru' },
  }))
  check('link gate: clean contact passes', good.ok, good.issues.join(';'))
}

// ---- (6) Summary quantified-proof slot ----
{
  // Alekya shape: summary zero metric, current bullet scale+%
  const alekyaLike = base({
    headline: 'Senior Developer | React | Spring Boot',
    summary: 'Senior developer with 6+ years of experience in banking and healthcare, building web applications with React, TypeScript, Node.js, and Java Spring Boot. Strong in accessibility, REST API design, secure authentication, and microservices delivered with Docker, Kubernetes, and CI/CD on Azure. Currently learning Generative AI through personal projects.',
    experiences: [exp('Bank', 'Apr 2025 - Present', [
      'Remediate WCAG 2.1 AA gaps across 50+ legacy JSP pages in HR Connect with semantic HTML5, sustaining 95%+ Lighthouse accessibility scores for 100,000+ bank employees.',
      'Design React proof-of-concepts on Spring Boot microservices.'], true)],
    skills: [skill('React'), skill('Spring Boot')],
  })
  const out = polishResume(alekyaLike).resume
  check('proof slot: Alekya summary gains quantified proof',
    /95%\+/.test(out.summary) && /50\+/.test(out.summary), out.summary)
  check('proof slot: learning tail retained last (diluter ban rejected)',
    out.summary.trim().endsWith('through personal projects.'), out.summary)
  check('proof slot: no 40-55 word cap (summary stays dense)',
    out.summary.split(/\s+/).length > 55, `${out.summary.split(/\s+/).length} words`)
  const again = polishResume(out).resume
  check('proof slot: idempotent, proof not duplicated',
    (again.summary.match(/95%\+/g) || []).length === 1, again.summary)

  // Hedge preserved: estimated/contributing never upgraded
  const hedge = base({
    headline: 'Analyst | SQL',
    summary: 'Analyst focused on claims analytics and reporting for payer operations.',
    experiences: [exp('Payer', 'Jan 2025 - Present', [
      'Examine claims data in SQL, contributing to approximately 35% faster resolution for 40+ analysts.'], true)],
    skills: [skill('SQL')],
  })
  const hedgeOut = polishResume(hedge).resume
  check('proof slot: hedge preserved (contributing + approximately)',
    /contributing to approximately 35%/.test(hedgeOut.summary), hedgeOut.summary)

  // Sanjana shape: current role no metric -> verified scope only,
  // old role metric NOT pulled in as recent proof
  const sanjanaLike = base({
    headline: 'Healthcare Data Analyst | SQL | Python | Power BI',
    summary: 'Healthcare Data Analyst focused on dashboards and reporting analytics across health insurance, medical claims, and clinical operations. Skilled in SQL and Python.',
    experiences: [
      exp('UnitedHealth Group', 'Jun 2025 - Present', [
        'Develop Power BI and Tableau dashboards to monitor KPIs, PMPM, and HEDIS quality measures.',
        'Analyze claims and EHR data using SQL.'], true),
      exp('Optum India', 'May 2021 - Jun 2022', [
        'Validated health insurance data with approximately 95% accuracy.',
        'Automated recurring reports, reducing manual effort by 20%.'])],
    skills: [skill('SQL'), skill('Power BI')],
  })
  const sOut = polishResume(sanjanaLike).resume
  check('proof slot: Sanjana verified scope added (PMPM/HEDIS)',
    sOut.summary.includes('covering PMPM and HEDIS quality measures') && !/Current scope includes/.test(sOut.summary),
    sOut.summary)
  check('proof slot: old metric not dressed as recent proof',
    !/95%|20%/.test(sOut.summary), sOut.summary)

  // Summary already quantified -> untouched
  const quantified = 'Analyst. Identified $1.5M+ in estimated annual opportunities.'
  const qOut = addSummaryProofSlot({ summary: quantified,
    experiences: [exp('Co', 'Jan 2025 - Present',
      ['Save 20 hours each month for 40+ users.'], true)] }, [])
  check('proof slot: quantified summary unchanged', qOut === quantified)
}

// ---- (8) Anchored-outcome flags + ordering strongest first ----
{
  const resume = base({
    headline: 'Healthcare Data Analyst | SQL | Power BI',
    summary: 'Healthcare Data Analyst focused on dashboards and reporting.',
    experiences: [
      exp('UnitedHealth Group', 'Jun 2025 - Present', [
        'Analyze healthcare data using SQL for performance reporting.',
        'Develop Power BI dashboards to monitor KPIs and HEDIS measures.',
        'Prepare recurring management reports for stakeholders.'], true),
      exp('Corewell Health', 'Nov 2023 - Apr 2024', [
        'Analyze hospital data using SQL and Excel for reporting.',
        'Develop Power BI dashboards for operational KPIs.']),
      exp('Optum India', 'May 2021 - Jun 2022', [
        'Analyze health insurance data using SQL to support reporting.',
        'Validated data with approximately 95% accuracy across 200+ reports each month.',
        'Automated reports, reducing manual effort by 20%.'])],
    skills: [skill('SQL'), skill('Power BI')],
  })
  const two = buildTwoVersions(resume)
  const ids = two.prepVerify.map((x) => x.id)
  check('anchored: current rate below older flagged (prep only)',
    ids.includes('anchored_rate_current_below_older'), ids.join(','))
  check('anchored: % without anchor grouped flag',
    ids.includes('anchored_percent_without_anchor'), ids.join(','))
  check('anchored: repeated verb-object without progression flagged',
    ids.some((i) => i.startsWith('repeated_verb_object_')), ids.join(','))
  check('anchored: flags only, resume text not rewritten with invented anchor',
    !JSON.stringify(two.cleanResume).includes('anchored'), '')

  // Progression case: recent bullet has scale -> no repeated flag
  const prog = base({
    headline: 'Analyst | SQL', summary: 'Analyst focused on reporting.',
    experiences: [
      exp('NewCo', 'Jan 2025 - Present', [
        'Analyze claims data in SQL for 200+ users, reducing errors by 30% across 50+ reports each month.'], true),
      exp('MidCo', 'Jan 2023 - Dec 2024', ['Analyze claims data in SQL for reporting.']),
      exp('OldCo', 'Jan 2021 - Dec 2022', ['Analyze claims data in SQL for reporting.'])],
    skills: [skill('SQL')],
  })
  const progIds = buildTwoVersions(prog).prepVerify.map((x) => x.id)
  check('anchored: progression present -> no repeated flag',
    !progIds.some((i) => i.startsWith('repeated_verb_object_')), progIds.join(','))

  // Sanjana exact: Analyze/Analyzed stem + current 0 outcome
  const sanjanaAnchored = buildTwoVersions(base({
    headline: 'Healthcare Data Analyst | SQL', summary: 'Analyst focused on reporting.',
    experiences: [
      exp('UnitedHealth Group', 'Jun 2025 - Present', [
        'Analyze healthcare data using SQL and Excel for reporting.',
        'Develop Power BI dashboards to monitor KPIs.',
        'Prepare recurring management reports.'], true),
      exp('Corewell Health', 'Nov 2023 - Apr 2024', [
        'Analyzed hospital operational data using SQL and Excel.']),
      exp('Optum India', 'May 2021 - Jun 2022', [
        'Analyzed healthcare data using SQL and Tableau for reporting.',
        'Validated data with approximately 95% accuracy.',
        'Automated reports, reducing manual effort by 20%.'])],
    skills: [skill('SQL')],
  })).prepVerify.map((x) => x.id)
  check('anchored: Sanjana exact rate + repeated analyze flagged',
    sanjanaAnchored.includes('anchored_rate_current_below_older') &&
    sanjanaAnchored.some((i) => i.startsWith('repeated_verb_object_')),
    sanjanaAnchored.join(','))

  // Ordering strongest first already exists: verify tiers descend
  const ordered = polishResume(base({
    headline: 'Analyst | SQL', summary: 'Analyst. Saved $50K estimated.',
    experiences: [exp('Co', 'Jan 2024 - Present', [
      'Prepare recurring reports for stakeholders.',
      'Examine claims in SQL, identifying $1.5M in estimated opportunities.',
      'Coordinate UAT for 8 releases with 150+ test scenarios.'], true)],
    skills: [skill('SQL')],
  })).resume
  const tiers = ordered.experiences[0].bullets.map((b) => bulletStrength(b.text).tier)
  check('ordering: strongest first (dollar > scale > duty)',
    tiers[0] >= tiers[1] && tiers[1] >= tiers[2] && tiers[0] === 4,
    tiers.join(','))
}

// ---- (1)+(5)+(7) Renderer: annotations, normalization, widow ----
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fivecritic-'))
  const gen = (resume, name) => {
    const json = path.join(tmp, `${name}.json`)
    const docx = path.join(tmp, `${name}.docx`)
    fs.writeFileSync(json, JSON.stringify(resume))
    const out = execFileSync('python3',
      [new URL('../services/pythonDocxGenerator.py', import.meta.url).pathname, json, docx],
      { encoding: 'utf8' })
    const report = JSON.parse(out.split('RENDER_REPORT ')[1])
    const rels = execFileSync('python3', ['-c',
      'import zipfile,sys; print(zipfile.ZipFile(sys.argv[1]).read("word/_rels/document.xml.rels").decode())',
      docx], { encoding: 'utf8' })
    const xml = execFileSync('python3', ['-c',
      'import zipfile,sys; print(zipfile.ZipFile(sys.argv[1]).read("word/document.xml").decode())',
      docx], { encoding: 'utf8' })
    return { report, rels, xml, docx }
  }
  // Sanjana exact: slug hyphen must stay ASCII in URI + display
  const sanjana = gen(base({
    name: 'Sanjana Nalluru', headline: 'Healthcare Data Analyst | SQL | Python',
    summary: 'Healthcare Data Analyst focused on dashboards and reporting analytics.',
    contact: { email: 'Sanjana.n49129@gmail.com', phone: '+1 7036236655',
      location: 'Dallas, TX', linkedin: 'linkedin.com/in/sanjana-nalluru' },
    experiences: [exp('UnitedHealth Group', 'Jun 2025 – Present', [
      'Analyze claims data using SQL for performance reporting and business reviews.',
      'Develop Power BI dashboards to monitor KPIs and HEDIS quality measures.',
      'Document data definitions following HIPAA standards for reporting.'], true)],
    skills: [skill('SQL'), skill('Python')],
  }), 'sanjana')
  check('renderer link gate: ok for Sanjana shape', sanjana.report.linkGate.ok,
    JSON.stringify(sanjana.report.linkGate))
  check('renderer: LinkedIn URI ASCII slug exact in rels',
    sanjana.rels.includes('https://linkedin.com/in/sanjana-nalluru') &&
    !/%E2%80%91|‑/.test(sanjana.rels), sanjana.rels.slice(0, 400))
  check('renderer: email mailto lowercase annotation',
    sanjana.report.contactLinks.includes('mailto:sanjana.n49129@gmail.com'),
    sanjana.report.contactLinks.join(','))
  check('renderer: display slug == URI slug',
    sanjana.report.contactDisplay.includes('linkedin.com/in/sanjana-nalluru'),
    sanjana.report.contactDisplay.join('|'))
  check('renderer: phone one format + date one separator enforced',
    sanjana.report.contactDisplay.includes('+1 (703) 623-6655') &&
    sanjana.xml.includes('Jun 2025 - Present') &&
    !sanjana.xml.includes('Jun 2025 – Present'),
    sanjana.report.contactDisplay.join('|'))

  // Haswanth N regression: contact present -> annotations exist (not 0)
  const haswanth = gen(base({
    name: 'Haswanth Valluru', headline: 'Data Analyst | SQL | Power BI',
    summary: 'Data Analyst in supply-chain analytics. Forecasts demand for 1,500+ SKUs.',
    contact: { email: 'Haswanthv7@gmail.com', phone: '+1 331-234-4540',
      location: 'Oswego, IL, USA', linkedin: 'linkedin.com/in/haswanth-valluru/' },
    experiences: [exp('PwC', 'Aug 2025 - Present', [
      'Forecast demand for 1,500+ SKUs with regression models in Python.',
      'Build Power BI dashboards for 40+ users across supply chain teams.'], true)],
    skills: [skill('SQL'), skill('Power BI')],
  }), 'haswanth')
  check('renderer: Haswanth annotations exist (>=2, N had 0)',
    haswanth.report.contactLinks.length >= 2 &&
    haswanth.report.linkGate.ok, JSON.stringify(haswanth.report.contactLinks))

  // Bare LinkedIn label: gate fails/reports, display preserved, no invent
  const bare = gen(base({
    name: 'Test', headline: 'Analyst | SQL',
    summary: 'Analyst focused on reporting analytics and dashboards.',
    contact: { email: 'a@gmail.com', phone: '7036236655',
      location: 'Dallas, TX', linkedin: 'LinkedIn' },
    experiences: [exp('Co', 'Jan 2024 - Present', [
      'Analyze data in SQL for reporting.', 'Build dashboards in Power BI.'], true)],
    skills: [skill('SQL')],
  }), 'bare')
  check('renderer: bare LinkedIn gate fails + reported',
    !bare.report.linkGate.ok &&
    bare.report.linkGate.issues.some((i) => /bare label/.test(i)),
    JSON.stringify(bare.report.linkGate))
  check('renderer: bare label preserved, no invented URL',
    bare.report.contactDisplay.includes('LinkedIn') &&
    !bare.report.contactLinks.some((h) => h.includes('linkedin')),
    JSON.stringify(bare.report.contactLinks))

  // Widow control: long role header+first2 chained, last2 chained,
  // middle bullet free to flow
  const longRole = gen(base({
    name: 'Test', headline: 'Analyst | SQL',
    summary: 'Analyst focused on reporting analytics and dashboards.',
    contact: { email: 'a@gmail.com', location: 'Dallas, TX' },
    experiences: [exp('Co', 'Jan 2020 - Present',
      Array.from({ length: 7 }, (_, i) =>
        `Analyze dataset ${i + 1} in SQL and build reporting views for stakeholder reviews.`), true)],
    skills: [skill('SQL')],
  }), 'widow')
  const paras = longRole.xml.split('<w:p>').slice(1)
  const bulletParas = paras.filter((p) => p.includes('Analyze dataset'))
  const keepNext = bulletParas.map((p) => p.includes('keepNext'))
  check('widow: first bullet keepNext (header + >=2 bullets together)',
    keepNext[0] === true, keepNext.join(','))
  check('widow: second-last bullet keepNext (no single orphan either side)',
    keepNext[keepNext.length - 2] === true, keepNext.join(','))
  check('widow: middle bullets flow (no half-empty page chain)',
    keepNext[2] === false && keepNext[3] === false, keepNext.join(','))
  fs.rmSync(tmp, { recursive: true, force: true })
}

console.log(`\nPASS verify_five_critic_gates: ${n} checks`)
