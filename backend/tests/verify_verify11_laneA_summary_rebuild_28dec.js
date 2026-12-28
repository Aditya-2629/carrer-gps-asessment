// Verify11 Lane A (28 Dec): deterministic_rebuild shipped thin —
// "Core tools include React Hooks, Redux, Next.js. Day-to-day work
// uses TypeScript, HTML5, CSS3, jQuery with documented definitions
// and validated outputs..." — must-cover breadth missing (MERN,
// Angular, Kubernetes, WCAG, Docker...), tense mix (uses/validated),
// ship gate blocked on the rebuild itself. Stub replay of the
// verify11 report inputs (zero paid): the rebuild must cover the
// gate's own must-cover set in present-tense prose, 40-75 words,
// no repeat sentence (check 53), no unbacked acronym, no first
// person, composite employer never narrowed. Generic second
// candidate + fresher + first-person bullet guards included.
// Run: node tests/verify_verify11_laneA_summary_rebuild_28dec.js
import fs from 'node:fs'
import { buildCodeSummary, summaryRepeatPairs,
  unbackedSummaryAcronyms, resolveShippedSummaryCheck53 }
  from '../agents/resume/validation/codeEnforcement.js'
import { measureSummaryCoverage }
  from '../agents/resume/synthesis/summaryCritic27Dec.js'

let pass = 0, fail = 0
const ck = (name, cond, extra = '') => {
  if (cond) { pass++; console.log('PASS', name) }
  else { fail++; console.log('FAIL', name, extra) }
}
const words = (t) => t.split(/\s+/).filter(Boolean).length
const shape = (label, s, { bullets, skills, targetRole, originalSummary }) => {
  const m = measureSummaryCoverage({ summary: s, bullets, skills,
    targetRole, originalSummary })
  console.log(`  ${label} (${words(s)}w):`, s)
  ck(`${label}: 40-75 words`, words(s) >= 40 && words(s) <= 75, `${words(s)}w`)
  ck(`${label}: must-cover breadth complete`,
    m.missingMustCoverSkills.length === 0,
    `missing ${m.missingMustCoverSkills.join(', ')}`)
  ck(`${label}: tense clean`, m.tense.ok,
    m.tense.issues.map((i) => i.detail).join('; '))
  ck(`${label}: no repeat sentence (check53)`,
    summaryRepeatPairs(s).pairs.length === 0)
  ck(`${label}: no first person`, !/\bI\b|\bmy\b|\bme\b/i.test(s))
  ck(`${label}: no generic pad prose`,
    !/documented definitions|validated outputs|stakeholder reviews/.test(s))
  return m
}

// --- verify11 stub replay from the shipped report ---
const REPORT = '/home/hatch/workspace/your_files/alekya-gptoss-verify11-28dec/report.json'
if (fs.existsSync(REPORT)) {
  const d = JSON.parse(fs.readFileSync(REPORT, 'utf8'))
  const ra = d.resume_agent, br = ra.allBulletRewrites
  const byCompany = new Map()
  for (const b of br) {
    const k = b.itemName || 'Role'
    if (!byCompany.has(k)) byCompany.set(k, {
      title: 'Senior Full Stack Software Developer', company: k,
      dates: /Collabera/.test(k) ? 'April 2025 - Present' : '2020 - 2025',
      bullets: [], section: b.section })
    byCompany.get(k).bullets.push(b.rewritten || b.text)
  }
  const groups = [...byCompany.values()]
  const resume = {
    headline: 'Senior Full Stack Software Developer - React / Node.js / Java / Spring',
    roles: groups.filter((r) => r.section !== 'projects'),
    projects: groups.filter((r) => r.section === 'projects')
      .map((r) => ({ title: r.company, bullets: r.bullets })),
    skillsLines: Object.entries(ra.categorizedSkills)
      .map(([category, names]) => ({ category, names })),
  }
  const originalSummary = ra.summaryOptimization.originalSummary
  const factBullets = br.map((b) => ({ original: b.original,
    rewritten: b.rewritten, company: b.itemName }))
  const skills = Object.values(ra.categorizedSkills).flat()
  const rebuilt = buildCodeSummary(resume, { claimableYears: 6,
    domainLabel: 'Banking & Healthcare Web Applications',
    originalSummary, factBullets })
  shape('verify11 rebuild', rebuilt, { bullets: factBullets, skills,
    targetRole: 'Senior Full Stack Software Developer', originalSummary })
  for (const name of ['Kubernetes', 'Angular', 'MERN', 'WCAG', 'Docker'])
    ck(`verify11 rebuild names ${name}`, rebuilt.includes(name))
  ck('verify11 rebuild: composite employer intact, not narrowed',
    rebuilt.includes('Collabera / Bank of America')
    && !/\b(?:at|for|through) Bank of America\b/.test(rebuilt))
  ck('verify11 rebuild: no unbacked acronym vs shipped bullets',
    unbackedSummaryAcronyms(rebuilt,
      br.map((b) => b.rewritten).join(' ')).length === 0)
  // Adoption path: writer summary with unbacked AWS/AI (verify11
  // shape) adopts the rebuilt summary, which now passes coverage.
  const writer = 'Senior Full Stack Software Developer with 6+ years delivering accessible web applications in banking and healthcare, deploying with Docker/Kubernetes and CI/CD on AWS and Azure, and exploring Generative AI (RAG, LangChain) for provider tools and member portals across enterprise platforms.'
  const adopted = resolveShippedSummaryCheck53({ summary: writer,
    codeSummary: rebuilt,
    backingCorpus: br.map((b) => b.rewritten).join(' ') })
  ck('verify11 adoption: code summary adopted over unbacked writer',
    adopted.source === 'code_summary_adopted'
    && adopted.summary === rebuilt)
} else {
  console.log('SKIP verify11 replay: report.json not present')
}

// --- generic candidate: data analyst, declared breadth ---
{
  const bullets = [
    'Cut duplicate records 24% in monthly claims extracts using SQL validation checks.',
    'Built Tableau dashboards tracking 18 KPIs for weekly operations reviews with managers.',
    'Profiled 2 million claims records with Python to find duplicate submission patterns.',
    'Automated Excel reporting with Power Query, saving 6 hours each month for finance teams.',
    'Wrote dbt models and Snowflake queries for provider network reporting.',
  ]
  const skills = ['SQL', 'Tableau', 'Python', 'Excel', 'Power Query', 'dbt', 'Snowflake']
  const originalSummary = 'Data Analyst with 4 years in healthcare analytics using SQL, Tableau, Python, dbt, and Snowflake for claims and provider reporting.'
  const s = buildCodeSummary({
    headline: 'Data Analyst', name: 'Casey Reed',
    roles: [{ title: 'Data Analyst', company: 'HealthCo',
      dates: 'Jan 2022 - Present', bullets }],
    skillsLines: [{ category: 'Tools', names: skills }],
  }, { claimableYears: 4, domainLabel: 'healthcare analytics', originalSummary })
  shape('analyst rebuild', s, { bullets, skills,
    targetRole: 'Data Analyst', originalSummary })
  ck('analyst rebuild: domain stated', s.includes('healthcare'))
}

// --- first-person bullets never leak into a no-I rebuild ---
{
  const bullets = [
    'I cut page load time by 45% for my team using React and Redis caching.',
    'Built Angular dashboards for 40,000 users with TypeScript and RxJS streams.',
    'Deployed Docker services on Kubernetes with Jenkins pipelines for weekly releases.',
  ]
  const skills = ['React', 'Redis', 'Angular', 'TypeScript', 'Docker', 'Kubernetes', 'Jenkins']
  const originalSummary = 'Frontend developer with 3 years building React and Angular applications, deploying Docker services on Kubernetes.'
  const s = buildCodeSummary({
    headline: 'Frontend Developer',
    roles: [{ title: 'Frontend Developer', company: 'VendorCo / ClientBank',
      dates: '2023 - Present', bullets }],
    skillsLines: [{ category: 'Frontend', names: skills }],
  }, { claimableYears: 3, originalSummary })
  shape('first-person-guard rebuild', s, { bullets, skills,
    targetRole: 'Frontend Developer', originalSummary })
  ck('contractor composite intact', s.includes('VendorCo / ClientBank'))
}

// --- fresher: no years claim invented, still a real overview ---
{
  const bullets = [
    'Built a React expense tracker with Node.js and MongoDB for 200 student users.',
    'Wrote Python scripts cleaning 10,000 survey records for a college project.',
  ]
  const skills = ['React', 'Node.js', 'MongoDB', 'Python']
  const s = buildCodeSummary({
    headline: 'Software Developer',
    roles: [{ title: 'Intern', company: 'StartupCo', dates: '2026 - Present', bullets }],
    skillsLines: [{ category: 'Skills', names: skills }],
  }, { claimableYears: 0, originalSummary: '' })
  console.log(`  fresher rebuild (${words(s)}w):`, s)
  ck('fresher: no invented years', !/\d+\+?\s+years/.test(s))
  ck('fresher: no first person / repeat / pad',
    !/\bI\b|\bmy\b|\bme\b/i.test(s)
    && summaryRepeatPairs(s).pairs.length === 0
    && !/documented definitions/.test(s))
  ck('fresher: proven names present', s.includes('React') && s.includes('Python'))
}

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
