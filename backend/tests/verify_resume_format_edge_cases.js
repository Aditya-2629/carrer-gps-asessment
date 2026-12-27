/**
 * Resume FORMAT edge-case regression suite (deterministic, no LLM — STUB:
 * rawText shapes simulate PDF/DOCX extraction output; the extraction layer
 * itself lives outside this checkout).
 * Run: node backend/tests/verify_resume_format_edge_cases.js
 * Covers: two-column (pipe/tab/gutter), tables, text-box contact at end,
 * header/footer contact, photo placeholders, icons/skill-bars, heading
 * variants + inline headings, date formats, overlapping/gap jobs, fresher,
 * 10-page, 5-line, Devanagari/accented names, special chars, emoji, bullet
 * symbols, tab-separated, skill separators, section order/duplicates/empty,
 * long lines/URLs, email/phone formats, degree/cert routing.
 */
import { ResumeNormalizer } from '../agents/resume/resumeAgent.normalizer.js'

const results = []
function check(name, text, fn) {
  let c
  try { c = ResumeNormalizer.normalize({ rawText: text }) }
  catch (e) { results.push([name, false, 'THREW ' + e.message]); return }
  let ok, detail = ''
  try { const r = fn(c); ok = r === true; if (typeof r === 'string') { ok = false; detail = r } }
  catch (e) { ok = false; detail = 'assert threw: ' + e.message }
  if (!ok && !detail) detail = JSON.stringify({
    name: c.candidate?.name, email: c.candidate?.contact?.email, phone: c.candidate?.contact?.phone,
    exp: c.experience?.map(e => [e.role, e.company, e.dates, e.bullets.length]),
    edu: c.education?.map(e => [e.degree, e.institution, e.dates]),
    skills: c.skills?.map(s => s.name), certs: c.certifications?.map(x => x.name),
    proj: c.projects?.map(p => [p.title, p.bullets.length]),
    summary: (c.summary?.text || '').slice(0, 80),
    ach: c.achievements?.map(a => a.text), lang: c.languages?.map(a => a.text), links: c.links?.map(l => l.url),
    warn: c.document?.warnings,
  })
  results.push([name, ok, detail])
}
const HEAD = `Priya Sharma\nData Analyst\npriya.sharma@example.com | +1 312-555-0147 | Chicago, IL\n`
const EXP = `\nWORK EXPERIENCE\nData Analyst\nRetailMetrics Inc, Chicago, IL\nJan 2022 - Present\n- Built weekly SQL reports for store managers covering sales.\n- Cleaned Excel trackers and reduced manual reporting effort.\n`
const EDU = `\nEDUCATION\nM.S., Business Analytics\nUniversity of Illinois Chicago, Chicago, IL\n2020\n`
const SKILLS = `\nTECHNICAL SKILLS\nSQL, Excel, Python\n`
const base = HEAD + SKILLS + EXP + EDU
const skillNames = c => c.skills.map(s => s.name.toLowerCase())
const hasSkill = (c, s) => skillNames(c).some(x => x.includes(s))
const bullets = c => c.experience.reduce((n, e) => n + e.bullets.length, 0)

// ---------- layout / extraction shapes ----------
check('01 baseline', base, c => c.experience.length === 1 && bullets(c) === 2 && c.education.length === 1 && hasSkill(c, 'sql') || 'baseline broken')
check('02 two-column pipe rows', `${HEAD}\nSKILLS | WORK EXPERIENCE\nSQL, Excel, Python | Data Analyst, RetailMetrics Inc\nEDUCATION | Jan 2022 - Present\nM.S. Business Analytics, University of Illinois Chicago | - Built weekly SQL reports for store managers.\nCERTIFICATIONS | - Cleaned Excel trackers and reduced manual effort.\nGoogle Data Analytics Certificate | \n`, c =>
  (hasSkill(c, 'sql') && c.experience.length >= 1 && bullets(c) >= 2 && c.education.length >= 1) || 'pipe two-col loss')
check('03 two-column TAB rows', `${HEAD}\nSKILLS\tWORK EXPERIENCE\nSQL, Excel, Python\tData Analyst\nEDUCATION\tRetailMetrics Inc, Chicago, IL\nM.S. Business Analytics\tJan 2022 - Present\nUniversity of Illinois Chicago\t- Built weekly SQL reports for store managers.\n`, c =>
  (hasSkill(c, 'sql') && bullets(c) >= 1 && c.education.length >= 1) || 'tab two-col loss')
check('04 two-column space-gutter rows', `${HEAD}\nSKILLS          WORK EXPERIENCE\nSQL, Excel      Data Analyst\nPython          RetailMetrics Inc, Chicago, IL\nEDUCATION       Jan 2022 - Present\nM.S. Analytics     - Built weekly SQL reports for managers.\n`, c =>
  (hasSkill(c, 'sql') && bullets(c) >= 1) || 'gutter two-col loss')
check('05 table education (docx pipe cells)', HEAD + EXP + `\nEDUCATION\n| Degree | University | Year |\n| M.S. Business Analytics | University of Illinois Chicago | 2020 |\n| B.S. Statistics | Sample State University | 2018 |\n`, c =>
  (c.education.length === 2 && /Business Analytics/.test(c.education[0].degree) && /Illinois/.test(c.education[0].institution)) || 'edu table wrong')
check('06 table skills', HEAD + EXP + `\nTECHNICAL SKILLS\n| SQL | Excel | Python |\n| Tableau | Power BI | Git |\n`, c =>
  (hasSkill(c, 'sql') && hasSkill(c, 'tableau') && !hasSkill(c, 'skill')) || 'skills table wrong')
check('07 table experience row', HEAD + `\nWORK EXPERIENCE\n| Data Analyst | RetailMetrics Inc | Jan 2022 - Present |\n- Built weekly SQL reports for store managers covering sales.\n`, c =>
  (c.experience.length === 1 && /RetailMetrics/.test(c.experience[0].company) && /2022/.test(c.experience[0].dates)) || 'exp table wrong')
check('08 textbox contact at END', `Priya Sharma\nData Analyst\n` + SKILLS + EXP + EDU + `\npriya.sharma@example.com\n+1 312-555-0147\nChicago, IL\nlinkedin.com/in/priyasharma-sample\n`, c =>
  (c.candidate.contact.email === 'priya.sharma@example.com' && /312/.test(c.candidate.contact.phone || '') && /linkedin/.test(c.candidate.contact.linkedin || '')) || 'end contact lost')
check('09 textbox skills interleaved mid-exp', HEAD + `\nWORK EXPERIENCE\nData Analyst\nRetailMetrics Inc, Chicago, IL\nJan 2022 - Present\n- Built weekly SQL reports for store managers covering sales.\nSKILLS\nSQL, Excel, Python\n- Cleaned Excel trackers and reduced manual reporting effort.\n` + EDU, c =>
  (hasSkill(c, 'sql') && bullets(c) >= 1) || 'interleaved skills lost')
check('10 header repeated per page', HEAD + SKILLS + EXP + `\nPriya Sharma | priya.sharma@example.com | Page 2\n` + EDU, c =>
  (c.education.length === 1 && !/Priya/.test(JSON.stringify(c.education))) || 'repeated header polluted')
check('11 footer contact + page numbers only', `Priya Sharma\nData Analyst\n` + SKILLS + EXP + EDU + `\n-- 1 of 2 --\npriya.sharma@example.com | +1 312-555-0147\nPage 2 of 2\n`, c =>
  (c.candidate.contact.email === 'priya.sharma@example.com' && bullets(c) === 2) || 'footer contact lost')
check('12 photo placeholder lines', `[Photo]\nPriya Sharma\nData Analyst\npriya.sharma@example.com | Chicago, IL\nprofile-photo.jpg\n` + SKILLS + EXP, c =>
  (c.candidate.name === 'Priya Sharma' && bullets(c) === 2) || 'photo placeholder broke name')
check('13 icons before contact', `Priya Sharma\nData Analyst\n✉ priya.sharma@example.com\n☎ +1 312-555-0147\n📍 Chicago, IL\n🔗 linkedin.com/in/priyasharma-sample\n` + SKILLS + EXP, c =>
  (c.candidate.contact.email === 'priya.sharma@example.com' && /312/.test(c.candidate.contact.phone || '') && /linkedin/.test(c.candidate.contact.linkedin || '')) || 'icon contact lost')
check('14 skill bars / ratings graphics', HEAD + `\nTECHNICAL SKILLS\nPython ████████░░ 80%\nSQL ★★★★☆\nExcel ●●●●○\n` + EXP, c =>
  (hasSkill(c, 'python') && hasSkill(c, 'sql') && !skillNames(c).some(s => /█|★|●|%/.test(s))) || 'skill graphics polluted')
check('15 extracted-links footer (pdfParser shape)', base + `\n[Extracted Document Links: https://linkedin.com/in/priyasharma-sample, https://github.com/priyasharma-sample]\n`, c =>
  (/linkedin/.test(c.candidate.contact.linkedin || '') && !JSON.stringify(c.certifications).includes('Extracted')) || 'links footer mishandled')

// ---------- headings ----------
for (const [label, h] of [['16 ALL CAPS', 'WORK EXPERIENCE'], ['17 Title Case no colon', 'Work Experience'], ['18 colon', 'Work Experience:'], ['19 markdown ##', '## Work Experience'], ['20 numbered', '1. Work Experience'], ['21 emoji heading', '💼 Work Experience'], ['22 trailing dots', 'Work Experience...'], ['23 lowercase', 'work experience'], ['24 underlined ===', 'Work Experience\n================'], ['25 decorated stars', '★ WORK EXPERIENCE ★']]) {
  check(label + ' heading', HEAD + SKILLS + `\n${h}\nData Analyst\nRetailMetrics Inc, Chicago, IL\nJan 2022 - Present\n- Built weekly SQL reports for store managers covering sales.\n` + EDU, c =>
    (c.experience.length === 1 && bullets(c) === 1 && /RetailMetrics/.test(c.experience[0].company)) || 'heading not routed')
}
check('26 inline heading+content SKILLS: ...', HEAD + `\nSKILLS: SQL, Excel, Python\n` + EXP + EDU, c => hasSkill(c, 'sql') && hasSkill(c, 'python') || 'inline skills lost')
check('27 inline heading+content Summary: ...', HEAD + `\nSummary: Data Analyst with four years of SQL reporting experience.\n` + EXP, c => /four years/.test(c.summary.text) || 'inline summary lost')
check('28 heading synonyms (Employment History/Core Competencies/Academic Background)', HEAD + `\nCore Competencies\nSQL, Excel, Python\n\nEmployment History\nData Analyst\nRetailMetrics Inc, Chicago, IL\nJan 2022 - Present\n- Built weekly SQL reports for store managers covering sales.\n\nAcademic Background\nM.S., Business Analytics\nUniversity of Illinois Chicago\n2020\n`, c =>
  (hasSkill(c, 'sql') && bullets(c) === 1 && c.education.length === 1) || 'synonym heading lost')
check('29 unknown sections (Volunteer/Publications/Interests) warn not pollute', base + `\nVOLUNTEER EXPERIENCE\nMentored students at a community coding club on weekends.\n\nPUBLICATIONS\nA Study of Retail Dashboards, Journal of Examples, 2023\n\nINTERESTS\nChess, photography, hiking\n`, c =>
  (c.education.length === 1 && c.certifications.length === 0 && (c.document.warnings || []).length > 0) || 'unknown section polluted/silent')

// ---------- dates ----------
for (const [label, d] of [['30 Jan 2020 - Present', 'Jan 2020 - Present'], ['31 01/2020 - 12/2022', '01/2020 - 12/2022'], ['32 2020-2022', '2020-2022'], ['33 2020 – Present (endash)', '2020 – Present'], ["34 Jan'20 - Dec'22", "Jan'20 - Dec'22"], ['35 2020/01 - 2022/12', '2020/01 - 2022/12'], ['36 Jan 2020 to Dec 2022', 'Jan 2020 to Dec 2022'], ['37 Jan 2020 - Current', 'Jan 2020 - Current'], ['38 Jan 2020 - Till Date', 'Jan 2020 - Till Date'], ['39 Since Jan 2020', 'Since Jan 2020'], ['40 January 2020 — December 2022', 'January 2020 — December 2022']]) {
  check('date ' + label, HEAD + `\nWORK EXPERIENCE\nData Analyst\nRetailMetrics Inc, Chicago, IL\n${d}\n- Built weekly SQL reports for store managers covering sales.\n`, c =>
    (c.experience.length === 1 && c.experience[0].dates.length > 3 && bullets(c) === 1 && /RetailMetrics/.test(c.experience[0].company)) || 'date format broke header')
}
check('41 overlapping jobs (2 current)', HEAD + `\nWORK EXPERIENCE\nData Analyst\nRetailMetrics Inc, Chicago, IL\nJan 2022 - Present\n- Built weekly SQL reports for store managers covering sales.\n\nConsultant\nSideGig LLC, Remote\nJun 2023 - Present\n- Advised small retailers on dashboard design and metrics.\n`, c =>
  (c.experience.length === 2 && c.experience.every(e => e.bullets.length === 1)) || 'overlapping jobs merged')
check('42 gap years timeline', HEAD + `\nWORK EXPERIENCE\nData Analyst\nRetailMetrics Inc, Chicago, IL\nJan 2022 - Present\n- Built weekly SQL reports for store managers covering sales.\n\nJunior Analyst\nOldCorp Inc, Chicago, IL\nJan 2016 - Dec 2017\n- Prepared monthly sales summaries for regional managers.\n`, c =>
  (c.experience.length === 2 && c.timeline && JSON.stringify(c.timeline).length > 10) || 'gap timeline missing')
check('43 dates on same line as role/company pipe', HEAD + `\nWORK EXPERIENCE\nData Analyst | RetailMetrics Inc | Jan 2022 - Present\n- Built weekly SQL reports for store managers covering sales.\n`, c =>
  (c.experience.length === 1 && /Data Analyst/.test(c.experience[0].role) && /RetailMetrics/.test(c.experience[0].company) && /2022/.test(c.experience[0].dates)) || 'pipe header wrong')
check('44 tab-separated role/company/dates', HEAD + `\nWORK EXPERIENCE\nData Analyst\tRetailMetrics Inc\tJan 2022 - Present\n- Built weekly SQL reports for store managers covering sales.\n`, c =>
  (c.experience.length === 1 && /RetailMetrics/.test(c.experience[0].company) && !/\t/.test(c.experience[0].role + c.experience[0].company)) || 'tab header wrong')

// ---------- size ----------
check('45 fresher 1-page no experience', HEAD + `\nOBJECTIVE\nRecent graduate seeking a data analyst role using SQL and Excel.\n` + SKILLS + EDU + `\nPROJECTS\nSales Tracker\n- Built an Excel dashboard tracking weekly sales by region.\n`, c =>
  (c.experience.length === 0 && c.projects.length === 1 && c.education.length === 1 && hasSkill(c, 'sql')) || 'fresher broken')
check('46 10-page long (12 jobs)', HEAD + SKILLS + '\nWORK EXPERIENCE\n' + Array.from({ length: 12 }, (_, i) =>
  `Data Analyst ${i + 1}\nCompany${i + 1} Inc, Chicago, IL\nJan ${2010 + i} - Dec ${2010 + i}\n- Built report number ${i + 1} for store managers covering sales data.\n- Cleaned tracker number ${i + 1} and reduced manual effort.\n`).join('\n') + EDU, c =>
  (c.experience.length === 12 && bullets(c) === 24) || `long resume exp=${c.experience.length} bullets=${bullets(c)}`)
check('47 only 5 lines', `Priya Sharma\nData Analyst\npriya.sharma@example.com\nSQL, Excel, Python\nM.S. Business Analytics, University of Illinois Chicago, 2020\n`, c =>
  (c.candidate.name === 'Priya Sharma' && c.candidate.contact.email.includes('@')) || '5-line broken')
check('48 empty text', ``, c => c.experience.length === 0 && c.candidate.name === 'Candidate' || 'empty not graceful')
check('49 whitespace/garbage only', `   \n\n\t\n....\n`, c => c.experience.length === 0 || 'garbage not graceful')

// ---------- names / chars / emoji ----------
check('50 Devanagari name', `आदित्य चौधरी\nData Analyst\naditya@example.com | Mumbai, India\n` + SKILLS + EXP + EDU, c =>
  (c.candidate.name.includes('आदित्य') && bullets(c) === 2) || 'devanagari name lost')
check('51 accented name', `José García\nData Analyst\njose@example.com | Austin, TX\n` + SKILLS + EXP, c =>
  (/José|Jose/.test(c.candidate.name) && bullets(c) === 2) || 'accented name lost')
check('52 special chars C++/C#/.NET + AT&T', HEAD + `\nTECHNICAL SKILLS\nC++, C#, .NET, Node.js, AT&T Tools\n\nWORK EXPERIENCE\nSoftware Engineer\nAT&T Labs, Dallas, TX\nJan 2022 - Present\n- Built C++ services handling billing events at scale daily.\n`, c =>
  (hasSkill(c, 'c++') && hasSkill(c, 'c#') && hasSkill(c, '.net') && /AT&T/.test(c.experience[0].company)) || 'special chars lost')
check('53 emoji in bullets/summary', HEAD + `\nPROFESSIONAL SUMMARY\n🚀 Data Analyst who loves dashboards 📊 and clean data.\n` + SKILLS + `\nWORK EXPERIENCE\nData Analyst\nRetailMetrics Inc, Chicago, IL\nJan 2022 - Present\n- 🚀 Built weekly SQL reports for store managers covering sales.\n- ✅ Cleaned Excel trackers and reduced manual reporting effort.\n`, c =>
  (bullets(c) === 2 && /Data Analyst/.test(c.summary.text)) || 'emoji broke parse')
for (const [label, b] of [['54 bullet •', '•'], ['55 bullet -', '-'], ['56 bullet *', '*'], ['57 bullet >', '>'], ['58 bullet ▪', '▪'], ['59 bullet numbered', '1.'], ['60 bullet ✓', '✓'], ['61 bullet ◦', '◦'], ['62 bullet –', '–'], ['63 bullet ➤', '➤']]) {
  const b2 = b === '1.' ? '2.' : b
  check(label, HEAD + SKILLS + `\nWORK EXPERIENCE\nData Analyst\nRetailMetrics Inc, Chicago, IL\nJan 2022 - Present\n${b} Built weekly SQL reports for store managers covering sales.\n${b2} Cleaned Excel trackers and reduced manual reporting effort.\n`, c =>
    (bullets(c) === 2 && !/^[•\-*>▪◦–➤✓]/.test(c.experience[0].bullets[0].text)) || `bullet marker mishandled bullets=${bullets(c)} first=${c.experience[0]?.bullets[0]?.text}`)
}

// ---------- skills separators ----------
for (const [label, s] of [['64 skills comma', 'SQL, Excel, Python'], ['65 skills pipe', 'SQL | Excel | Python'], ['66 skills newline', 'SQL\nExcel\nPython'], ['67 skills semicolon', 'SQL; Excel; Python'], ['68 skills slash', 'SQL / Excel / Python'], ['69 skills bullet list', '- SQL\n- Excel\n- Python'], ['70 skills categories colon', 'Languages: SQL, Python\nTools: Excel, Tableau']]) {
  check(label, HEAD + `\nTECHNICAL SKILLS\n${s}\n` + EXP, c =>
    (hasSkill(c, 'sql') && hasSkill(c, 'excel') && hasSkill(c, 'python') && !skillNames(c).some(x => /;|\//.test(x))) || 'skill separator wrong: ' + skillNames(c).join(','))
}
check('71 skills parentheses commas', HEAD + `\nTECHNICAL SKILLS\nPython (Pandas, NumPy), SQL, Excel\n` + EXP, c =>
  (hasSkill(c, 'sql') && !skillNames(c).some(x => x === 'numpy)' || x === 'python (pandas')) || 'paren split: ' + skillNames(c).join(','))

// ---------- order / duplicates / empty ----------
check('72 education before experience', HEAD + EDU + SKILLS + EXP, c => c.education.length === 1 && bullets(c) === 2 || 'edu-first broken')
check('73 reversed order certs/links first', HEAD + `\nCERTIFICATIONS\nGoogle Data Analytics Professional Certificate\n\nLINKS\nPortfolio: priyasharma.example.com\n` + EXP + EDU + SKILLS, c =>
  (c.certifications.length >= 1 && c.links.length === 1 && bullets(c) === 2 && c.education.length === 1) || 'reversed order broken')
check('74 duplicate SKILLS sections merge', HEAD + `\nSKILLS\nSQL, Excel\n` + EXP + `\nTECHNICAL SKILLS\nPython, Tableau\n` + EDU, c =>
  (hasSkill(c, 'sql') && hasSkill(c, 'python') && hasSkill(c, 'tableau')) || 'duplicate skills lost: ' + skillNames(c).join(','))
check('75 duplicate EXPERIENCE sections', HEAD + EXP + `\nWORK EXPERIENCE\nJunior Analyst\nOldCorp Inc, Chicago, IL\nJan 2019 - Dec 2021\n- Prepared monthly sales summaries for regional managers.\n`, c =>
  (c.experience.length === 2 && bullets(c) === 3) || 'duplicate exp lost')
check('76 empty sections', HEAD + `\nCERTIFICATIONS\n\nACHIEVEMENTS\n` + SKILLS + EXP + `\nLANGUAGES\n`, c =>
  (c.certifications.length === 0 && c.achievements.length === 0 && bullets(c) === 2) || 'empty section invented content')
check('77 very long bullet line (600 chars)', HEAD + SKILLS + `\nWORK EXPERIENCE\nData Analyst\nRetailMetrics Inc, Chicago, IL\nJan 2022 - Present\n- ${'Built an extremely detailed reporting pipeline covering sales inventory returns pricing promotions and regional performance for every store manager across the entire national retail network while reconciling multiple source systems and validating totals against finance ledgers each week without manual intervention from the analytics team or store operations staff members. '.repeat(2)}\n`, c =>
  (bullets(c) === 1 && c.experience[0].bullets[0].text.length > 400) || 'long line truncated/lost')
check('78 long URL linkedin with query', `Priya Sharma\nData Analyst\npriya.sharma@example.com\nhttps://www.linkedin.com/in/priya-sharma-123456789/?trk=public_profile_browsemap&originalSubdomain=in\n` + SKILLS + EXP, c =>
  (/linkedin\.com\/in\/priya-sharma/.test(c.candidate.contact.linkedin || '')) || 'long linkedin lost: ' + c.candidate.contact.linkedin)
check('79 email plus-addressing + subdomain', `Priya Sharma\nData Analyst\npriya.sharma+resume@mail.example.co.in | Chicago, IL\n` + SKILLS + EXP, c =>
  (c.candidate.contact.email === 'priya.sharma+resume@mail.example.co.in') || 'plus email wrong: ' + c.candidate.contact.email)
for (const [label, p] of [['80 phone +91 spaced', '+91 98765 43210'], ['81 phone (312) parens', '(312) 555-0147'], ['82 phone dots', '312.555.0147'], ['83 phone 0091', '0091 98765 43210'], ['84 phone with label Mobile:', 'Mobile: +91-9876543210']]) {
  check(label, `Priya Sharma\nData Analyst\npriya@example.com | ${p} | Chicago, IL\n` + SKILLS + EXP, c =>
    ((c.candidate.contact.phone || '').replace(/\D/g, '').length >= 10) || 'phone lost: ' + c.candidate.contact.phone)
}
check('85 CRLF endings', base.replace(/\n/g, '\r\n'), c => bullets(c) === 2 && c.education.length === 1 || 'CRLF broken')
check('86 no blank lines anywhere', base.replace(/\n\n/g, '\n'), c => bullets(c) === 2 && c.education.length === 1 && hasSkill(c, 'sql') || 'no-blank broken')
check('87 NBSP + smart quotes', HEAD.replace(/ /g, '\u00A0') + SKILLS + EXP.replace('store managers', '“store managers”'), c =>
  (c.candidate.name.includes('Priya') && bullets(c) === 2) || 'nbsp/smartquote broken')
check('88 fullwidth heading ＳＫＩＬＬＳ', HEAD + `\nＳＫＩＬＬＳ\nSQL, Excel, Python\n` + EXP, c => hasSkill(c, 'sql') || 'fullwidth heading lost')

// ---------- degree / cert routing ----------
check('89 BCA degree (Indian)', HEAD + EXP + `\nEDUCATION\nBCA\nGujarat University, Ahmedabad, India\n2019 - 2022\n`, c =>
  (c.education.length === 1 && /BCA/.test(c.education[0].degree) && /Gujarat/.test(c.education[0].institution)) || 'BCA lost')
check('90 Bachelor of Computer Applications one line', HEAD + EXP + `\nEDUCATION\nBachelor of Computer Applications, Gujarat University, 2022\n`, c =>
  (c.education.length === 1 && /Bachelor/.test(c.education[0].degree) && /Gujarat/.test(c.education[0].institution)) || 'BCA long lost')
check('91 certificate inside EDUCATION section', HEAD + EXP + `\nEDUCATION\nM.S., Business Analytics\nUniversity of Illinois Chicago\n2020\nGoogle Data Analytics Professional Certificate\n`, c =>
  (c.education.length === 1 && c.certifications.some(x => /Google/.test(x.name))) || 'cert in edu misrouted')
check('92 degree inside CERTIFICATIONS section', HEAD + EXP + `\nCERTIFICATIONS\nGoogle Data Analytics Professional Certificate\nM.S., Business Analytics, University of Illinois Chicago, 2020\n`, c =>
  (c.certifications.some(x => /Google/.test(x.name)) && c.education.length >= 1) || 'degree in certs misrouted')
check('93 combined EDUCATION & CERTIFICATIONS', HEAD + EXP + `\nEDUCATION & CERTIFICATIONS\nM.S., Business Analytics\nUniversity of Illinois Chicago\n2020\nAdvanced Excel Certificate - LearnHub University\n`, c =>
  (c.education.length === 1 && c.certifications.some(x => /Advanced Excel/.test(x.name))) || 'combined edu/cert wrong')
check('94 two degrees stacked', HEAD + EXP + `\nEDUCATION\nM.S., Business Analytics\nUniversity of Illinois Chicago\n2020\nB.S., Statistics\nSample State University\n2018\n`, c =>
  (c.education.length === 2 && /Statistics/.test(c.education[1].degree)) || 'two degrees merged: ' + JSON.stringify(c.education))

// ---------- misc shapes ----------
check('95 summary merged with contact same line', `Priya Sharma\npriya.sharma@example.com | Data Analyst with four years of SQL reporting experience in retail analytics.\n` + SKILLS + EXP, c =>
  (c.candidate.contact.email === 'priya.sharma@example.com' && bullets(c) === 2) || 'merged contact/summary broken')
check('96 Role at Company header', HEAD + `\nWORK EXPERIENCE\nData Analyst at RetailMetrics Inc\nJan 2022 - Present\n- Built weekly SQL reports for store managers covering sales.\n`, c =>
  (/Data Analyst/.test(c.experience[0].role) && /RetailMetrics/.test(c.experience[0].company)) || 'at-company wrong')
check('97 company first then role then dates', HEAD + `\nWORK EXPERIENCE\nRetailMetrics Inc, Chicago, IL\nData Analyst\nJan 2022 - Present\n- Built weekly SQL reports for store managers covering sales.\n`, c =>
  (/Data Analyst/.test(c.experience[0].role) && /RetailMetrics/.test(c.experience[0].company)) || 'company-first wrong')
check('98 ALL CAPS whole resume', base.toUpperCase(), c => bullets(c) === 2 && c.education.length === 1 && hasSkill(c, 'sql') || 'all-caps broken')
check('99 references line at end', base + `\nREFERENCES\nAvailable upon request\n`, c => c.education.length === 1 && bullets(c) === 2 || 'references polluted')
check('100 wrapped bullet continuation', HEAD + SKILLS + `\nWORK EXPERIENCE\nData Analyst\nRetailMetrics Inc, Chicago, IL\nJan 2022 - Present\n- Built weekly SQL reports for store managers covering\nsales and inventory across all regional stores.\n- Cleaned Excel trackers.\n`, c =>
  (bullets(c) === 2 && /inventory/.test(c.experience[0].bullets[0].text)) || 'wrap stitch broken')

// ---------- extra critic cases ----------
check('101 exp table header row dropped', HEAD + `\nWORK EXPERIENCE\n| Role | Company | Dates |\n| Data Analyst | RetailMetrics Inc | Jan 2022 - Present |\n- Built weekly SQL reports for store managers covering sales.\n`, c =>
  (c.experience.length === 1 && /RetailMetrics/.test(c.experience[0].company)) || 'table header became job')
check('102 skills table header + levels dropped', HEAD + `\nSKILLS\n| Skill | Level |\n| SQL | Expert |\n| Python | Advanced |\n` + EXP, c =>
  (hasSkill(c, 'sql') && hasSkill(c, 'python') && c.skills.length === 2) || 'skills table header polluted')
check('103 CI/CD HTML/CSS skills intact', HEAD + `\nSKILLS\nCI/CD, HTML/CSS, SQL\n` + EXP, c =>
  (hasSkill(c, 'ci/cd') && hasSkill(c, 'html/css')) || 'slash skill split')
check('104 Boston University name intact', HEAD + EXP + `\nEDUCATION\nM.S. Data Science\nBoston University\n2020\n`, c =>
  (/Boston University/.test(c.education[0].institution)) || 'institution city stripped')
check('105 GPA line not a degree', HEAD + EXP + EDU.replace('2020', '2020\nGPA: 3.8/4.0'), c =>
  (c.education.length === 1) || 'GPA became degree')
check('106 languages inline heading', HEAD + `\nLanguages: English (Fluent), Hindi (Native)\n` + EXP, c =>
  (c.languages.length === 1 && /Hindi/.test(c.languages[0].text)) || 'inline languages lost')
check('107 education inline heading', HEAD + EXP + `\nEducation: BCA, Gujarat University, 2022\n`, c =>
  (c.education.length === 1 && /BCA/.test(c.education[0].degree)) || 'inline education lost')
check('108 date 2020-22', HEAD + `\nWORK EXPERIENCE\nData Analyst\nRetailMetrics Inc\n2020 - 22\n- Built weekly SQL reports for store managers covering sales.\n`, c =>
  (/2020 - 2022/.test(c.experience[0].dates)) || 'short year range wrong')
check('109 date 01-2020 - 12-2022', HEAD + `\nWORK EXPERIENCE\nData Analyst\nRetailMetrics Inc\n01-2020 - 12-2022\n- Built weekly SQL reports for store managers covering sales.\n`, c =>
  (/01\/2020/.test(c.experience[0].dates) && /RetailMetrics/.test(c.experience[0].company)) || 'MM-YYYY wrong')
check('110 name with credential comma', `Priya Sharma, MBA\nData Analyst\npriya@example.com | Chicago, IL\n` + EXP, c =>
  (c.candidate.name === 'Priya Sharma') || 'credential name lost')
check('111 institution-first edu em dash', HEAD + EXP + `\nEDUCATION\nUniversity of Illinois Chicago — M.S. Business Analytics, 2020\n`, c =>
  (c.education.length === 1 && /Business Analytics/.test(c.education[0].degree) && /Illinois Chicago/.test(c.education[0].institution)) || 'institution-first wrong')
check('112 Skills & Expertise heading', HEAD + `\nSkills & Expertise\nSQL, Excel, Python\n` + EXP, c =>
  hasSkill(c, 'sql') || 'skills&expertise heading lost')
check('113 contact first, name second', `priya@example.com | +1 312-555-0147\nPriya Sharma\nData Analyst\n` + EXP, c =>
  (c.candidate.name === 'Priya Sharma') || 'name after contact lost')
check('114 stacked degrees keep majors', HEAD + EXP + `\nEDUCATION\nM.S., Business Analytics\nUniversity of Illinois Chicago\n2020\nB.S., Statistics\nSample State University\n2018\n`, c =>
  (c.education.length === 2 && /Business Analytics/.test(c.education[0].degree) && /Statistics/.test(c.education[1].degree)) || 'stacked degree major lost')
check('115 AT&T company not a preposition', HEAD + `\nWORK EXPERIENCE\nSoftware Engineer\nAT&T Labs, Dallas, TX\nJan 2022 - Present\n- Built C++ services handling billing events at scale daily.\n`, c =>
  (/AT&T/.test(c.experience[0].company) && c.experience.length === 1 && bullets(c) === 1) || 'AT&T header broken')
check('116 company-first city is not role', HEAD + `\nWORK EXPERIENCE\nRetailMetrics Inc, Chicago, IL\nData Analyst\nJan 2022 - Present\n- Built weekly SQL reports for store managers covering sales.\n`, c =>
  (/Data Analyst/.test(c.experience[0].role) && /Chicago/.test(c.experience[0].location)) || 'city became role')

let pass = 0
for (const [name, ok, detail] of results) {
  if (ok) pass++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ' :: ' + detail}`)
}
console.log(`\nTOTAL ${results.length} PASS ${pass} FAIL ${results.length - pass}`)
if (pass !== results.length) process.exit(1)
