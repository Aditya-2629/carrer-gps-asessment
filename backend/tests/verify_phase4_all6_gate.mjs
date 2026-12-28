/**
 * Phase 4 — Updated Hostile-Writer Stub + All-6-Resume Local Gate
 * STUB / LOCAL ONLY — ZERO paid API calls, ZERO git push, ZERO deploy.
 *
 * Uses 6 domain-diverse synthetic archetype resumes (zero real candidate
 * names, zero resume-specific hacks) run through the REAL production
 * `runFullResumeRewritePass`, `buildShippedReport`, `buildAtsTailoredDocx`,
 * and `renderCandidateResumePdf`.
 *
 * Run: node backend/tests/verify_phase4_all6_gate.mjs
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import zlib from 'node:zlib'
import { runFullResumeRewritePass } from '../agents/resume/synthesis/fullResumeRewrite.js'
import { buildShippedReport } from '../utils/canonicalShippedSchema.js'
import { buildAtsTailoredDocx } from '../services/docxResumeService.js'
import { renderCandidateResumePdf } from '../utils/renderCandidateResumePdf.js'
import { skillSense } from '../agents/resume/bulletEngine/anchorScore.js'
import { detailDepthGate } from '../agents/resume/validation/detailDepth.js'
import { checkRewrite } from '../agents/resume/validation/rewriteGuards.js'
import { LLMGateway } from '../ai/gateway/llmGateway.js'
import { GeminiLaneBlockedError } from '../ai/gateway/paidLanePolicy.js'
import { GeminiProvider } from '../ai/gateway/geminiProvider.js'
import { generateContentWithFallback } from '../utils/geminiClient.js'
import { isJdPaidFallbackEnabled, runBucketFill } from '../jobs/marketJd/jdBucketPipeline.js'
import { createPhase5Ledger, CostCapExceededError } from '../utils/phase5CostCapGuard.js'
import { createHostileStub } from './hostile_stub_28dec/hostileWriterStub.mjs'

// Scrub every external/paid API key so no live call can ever occur
for (const k of Object.keys(process.env)) {
  if (/^(APIFY|GEMINI|GOOGLE|GROQ|RESEND|MONGODB|MONGO|OPENAI|ANTHROPIC|OPENROUTER)/.test(k)) {
    delete process.env[k]
  }
}

// 6 anonymous synthetic archetype resumes (zero real candidate names)
const ARCHETYPES = [
  {
    id: 'arch_01_fullstack',
    targetRole: 'Senior Full Stack Developer',
    domain: 'software engineering',
    verifiedYoe: '4+ years',
    skills: ['React', 'TypeScript', 'Node.js', 'PostgreSQL', 'Docker', 'REST APIs', 'Git', 'Jest', 'CI/CD', 'AWS'],
    missingSkills: [{ skill: 'Golang', tier: 'Core', count: 14, totalJds: 20 }, { skill: 'Kubernetes', tier: 'Supporting', count: 8, totalJds: 20 }],
    experiences: [
      {
        company: 'Northwind Web Systems',
        role: 'Full Stack Developer',
        dates: 'Jan 2023 - Present',
        isCurrent: true,
        bullets: [
          'Build React and TypeScript customer portal screens serving 25K+ monthly users with REST APIs.',
          'Maintain Node.js and PostgreSQL services handling 1,200 requests per minute during peak traffic.',
          'Support release go-live checks and Docker container deployments with engineering QA squads.',
        ],
      },
      {
        company: 'BluePeak Software',
        role: 'Software Engineer',
        dates: 'Jun 2020 - Dec 2022',
        isCurrent: false,
        bullets: [
          'Developed automated Jest unit test suites reducing regression defects by about 28% per release.',
          'Built CI/CD deployment workflows using Git and AWS EC2 for 4 internal web apps.',
        ],
      },
    ],
    certifications: [{ name: 'AWS Certified Cloud Practitioner', issuer: 'Amazon', year: '2023' }],
    education: [{ degree: 'B.S. Computer Science', institution: 'State University', dates: '2016 - 2020' }],
  },
  {
    id: 'arch_02_healthcare_data',
    targetRole: 'Healthcare Data Analyst',
    domain: 'healthcare analytics',
    verifiedYoe: '3+ years',
    skills: ['SQL', 'Power BI', 'DAX', 'Python', 'ETL', 'Data Quality', 'Excel', 'Reporting', 'Claims Analytics', 'Tableau'],
    missingSkills: [{ skill: 'AI/ML', tier: 'Core', count: 11, totalJds: 20 }, { skill: 'Snowflake', tier: 'Supporting', count: 7, totalJds: 20 }],
    experiences: [
      {
        company: 'Summit Care Partners',
        role: 'Data Analyst',
        dates: 'Mar 2022 - Present',
        isCurrent: true,
        bullets: [
          'Build Power BI dashboards with DAX tracking 18 KPIs across weekly claims operations reviews.',
          'Run SQL ETL pipelines and data validation checks across 400K+ monthly claims records.',
          'Automate recurring Excel reporting packs in Python saving roughly 10 analyst hours weekly.',
        ],
      },
    ],
    certifications: [{ name: 'Microsoft Power BI Data Analyst Associate', issuer: 'Microsoft', year: '2022' }],
    education: [{ degree: 'M.S. Business Analytics', institution: 'Metro University', dates: '2020 - 2022' }],
  },
  {
    id: 'arch_03_supply_chain',
    targetRole: 'Supply Chain Data Analyst',
    domain: 'supply chain analytics',
    verifiedYoe: '4+ years',
    skills: ['SQL', 'Power BI', 'Excel', 'SAP', 'Inventory Management', 'Forecasting', 'Logistics', 'KPI Reporting'],
    missingSkills: [{ skill: 'AI/ML', tier: 'Core', count: 12, totalJds: 20 }, { skill: 'Golang', tier: 'Bonus', count: 3, totalJds: 20 }],
    experiences: [
      {
        company: 'Meridian Freight Corp',
        role: 'Supply Chain Analyst',
        dates: 'Aug 2021 - Present',
        isCurrent: true,
        bullets: [
          'Track inventory turnover and OTIF metrics in Power BI dashboards across 6 regional warehouses.',
          'Support SAP ERP go-live stabilization and vendor reconciliation checks across 120+ supplier accounts using SQL and Excel.',
          'Coordinate weekly Supply Chain replenishment forecasts with procurement and warehouse leads.',
        ],
      },
    ],
    certifications: [{ name: 'APICS Supply Chain Foundations', issuer: 'ASCM', year: '2021' }],
    education: [{ degree: 'B.S. Industrial Engineering', institution: 'Tech Institute', dates: '2016 - 2020' }],
  },
  {
    id: 'arch_04_business_analyst',
    targetRole: 'Healthcare Business Analyst',
    domain: 'healthcare operations',
    verifiedYoe: '3+ years',
    skills: ['SQL', 'UAT', 'BRD', 'Jira', 'Agile', 'Requirements Gathering', 'Process Mapping', 'Power BI', 'Stakeholder Management'],
    missingSkills: [{ skill: 'Power Apps', tier: 'Core', count: 10, totalJds: 20 }, { skill: 'Golang', tier: 'Bonus', count: 2, totalJds: 20 }],
    experiences: [
      {
        company: 'Valley Health Group',
        role: 'Business Analyst',
        dates: 'Feb 2022 - Present',
        isCurrent: true,
        bullets: [
          'Write BRD documentation and acceptance criteria in Jira for quarterly claims portal releases covering 40+ workflows.',
          'Coordinate UAT testing sessions with 12 business stakeholders before every production go-live.',
          'Build Power BI status reports and SQL ad-hoc queries tracking open defect turnaround.',
        ],
      },
    ],
    certifications: [{ name: 'Certified Scrum Product Owner', issuer: 'Scrum Alliance', year: '2023' }],
    education: [{ degree: 'B.A. Information Systems', institution: 'Central University', dates: '2017 - 2021' }],
  },
  {
    id: 'arch_05_cloud_devops',
    targetRole: 'Cloud DevOps Engineer',
    domain: 'cloud infrastructure',
    verifiedYoe: '5+ years',
    skills: ['AWS', 'Docker', 'Kubernetes', 'Terraform', 'CI/CD', 'Linux', 'Python', 'GitHub Actions', 'Monitoring'],
    missingSkills: [{ skill: 'Rust', tier: 'Bonus', count: 4, totalJds: 20 }, { skill: 'Tableau', tier: 'Bonus', count: 2, totalJds: 20 }],
    experiences: [
      {
        company: 'Nimbus Cloud Labs',
        role: 'DevOps Engineer',
        dates: 'Jan 2021 - Present',
        isCurrent: true,
        bullets: [
          'Manage AWS EKS Kubernetes clusters running 35 microservices with 99.9% uptime SLA.',
          'Maintain Terraform infrastructure modules and GitHub Actions CI/CD pipelines for 5 teams.',
          'Automate Linux patching scripts in Python cutting manual maintenance by roughly 30%.',
        ],
      },
    ],
    certifications: [{ name: 'AWS Solutions Architect Associate', issuer: 'Amazon', year: '2022' }],
    education: [{ degree: 'B.S. Software Engineering', institution: 'Polytechnic University', dates: '2015 - 2019' }],
  },
  {
    id: 'arch_06_analytics_ml',
    targetRole: 'Analytics & ML Engineer',
    domain: 'machine learning engineering',
    verifiedYoe: '3+ years',
    skills: ['Python', 'SQL', 'scikit-learn', 'Airflow', 'Docker', 'Tableau', 'ETL', 'Statistics', 'PostgreSQL'],
    missingSkills: [{ skill: 'Golang', tier: 'Core', count: 9, totalJds: 20 }, { skill: 'Power Apps', tier: 'Bonus', count: 3, totalJds: 20 }],
    experiences: [
      {
        company: 'Atlas Decision Systems',
        role: 'ML Data Engineer',
        dates: 'May 2022 - Present',
        isCurrent: true,
        bullets: [
          'Train classification models in scikit-learn on 200K+ historical records improving recall by 14%.',
          'Schedule Airflow ETL pipelines in Python and PostgreSQL powering 15+ weekly Tableau scorecards.',
          'Package model inference APIs in Docker containers for internal risk review teams.',
        ],
      },
    ],
    certifications: [{ name: 'Google Data Analytics Professional Certificate', issuer: 'Coursera', year: '2022' }],
    education: [{ degree: 'M.S. Data Science', institution: 'Lakeside University', dates: '2020 - 2022' }],
  },
]

function buildCanonical(arch) {
  return {
    candidate: { name: `Candidate ${arch.id.slice(5, 7)}`, email: `${arch.id}@example.com`, phone: '+1 555-0100', location: 'Austin, TX', linkedin: `https://linkedin.com/in/${arch.id}` },
    headline: arch.targetRole,
    summary: `${arch.targetRole} with ${arch.verifiedYoe} experience in ${arch.domain} using ${arch.skills.slice(0, 4).join(', ')}.`,
    skills: arch.skills,
    experiences: arch.experiences,
    projects: [],
    certifications: arch.certifications,
    education: arch.education,
  }
}

// Minimal pure-Node ZIP reader to inspect generated DOCX XML directly (no external packages)
function readDocxXmlFiles(docxBuffer) {
  const files = {}
  let off = 0
  while (off + 30 < docxBuffer.length) {
    const sig = docxBuffer.readUInt32LE(off)
    if (sig !== 0x04034b50) break
    const method = docxBuffer.readUInt16LE(off + 8)
    const compSize = docxBuffer.readUInt32LE(off + 18)
    const nameLen = docxBuffer.readUInt16LE(off + 26)
    const extraLen = docxBuffer.readUInt16LE(off + 28)
    const name = docxBuffer.slice(off + 30, off + 30 + nameLen).toString('utf8')
    const dataStart = off + 30 + nameLen + extraLen
    const raw = docxBuffer.slice(dataStart, dataStart + compSize)
    if (name.endsWith('.xml')) {
      files[name] = method === 8 ? zlib.inflateRawSync(raw).toString('utf8') : raw.toString('utf8')
    }
    off = dataStart + compSize
  }
  return files
}

function inspectDocx(docxBuffer) {
  const xmlFiles = readDocxXmlFiles(docxBuffer)
  const docXml = xmlFiles['word/document.xml'] || ''
  const stylesXml = xmlFiles['word/styles.xml'] || ''
  const fonts = [...new Set([...docXml.matchAll(/w:ascii="([^"]+)"/g)].map((m) => m[1]))]
  const hasInter = /\bInter\b/.test(docXml) || /\bInter\b/.test(stylesXml)
  const sizes = [...docXml.matchAll(/w:sz w:val="(\d+)"/g)].map((m) => Number(m[1]) / 2)
  const certIdx = docXml.search(/CERTIFICATIONS/i)
  let certBoldRuns = 0
  if (certIdx >= 0) {
    const afterCert = docXml.slice(certIdx + 14)
    const certParaEnd = afterCert.indexOf('</w:p>')
    const certBody = certParaEnd >= 0 ? afterCert.slice(certParaEnd + 6) : ''
    const nextHeadingIdx = certBody.search(/ADDITIONAL INFORMATION|ACHIEVEMENTS|LANGUAGES|LINKS/i)
    const slice = nextHeadingIdx >= 0 ? certBody.slice(0, nextHeadingIdx) : certBody
    certBoldRuns = (slice.match(/<w:b\s*\/>|<w:b\s+w:val="(?:true|1)"\s*\/>/g) || []).length
  }
  return {
    docxFont: fonts.join('/') || 'unknown',
    hasInter,
    bodyFontSizes: [...new Set(sizes.filter((s) => s >= 9.5 && s <= 11))],
    certBoldRuns,
  }
}

// Clean-writer stub (returns faithful, exact, clean JSON — proves 0 extra critic retries!)
function makeCleanStub(arch, canon) {
  const callsByPurpose = {}
  const allBullets = canon.experiences.flatMap((exp, ei) =>
    exp.bullets.map((text, bi) => ({
      bulletId: `experience_${ei}_b${bi}`,
      section: 'experience',
      company: exp.company,
      roleTitle: exp.role,
      dates: exp.dates,
      isCurrentRole: exp.isCurrent,
      rewritten: text,
      isNewAdded: false,
      addedMetrics: [],
      addedKeywords: [],
    }))
  )
  const allOrigText = canon.experiences.flatMap((e) => e.bullets || []).join(' ')
  const firstBulletMetric = allOrigText.match(/\$?\d[\d,.]*\s*(?:%|\+|[KMB]\b)/i)?.[0]
    || allOrigText.match(/\b\d[\d,.]*\+?\s+(?:KPIs|users|records|stakeholders|warehouses|teams|reports|systems)\b/i)?.[0]
    || ''
  const cleanSummary = `${arch.targetRole} with ${arch.verifiedYoe} in ${arch.domain}, delivering ${firstBulletMetric ? `${firstBulletMetric} scope and ` : ''}reliable systems using ${arch.skills.slice(0, 4).join(', ')}. Partners with cross-functional product, engineering, and operations stakeholders to translate business priorities into clear reporting, resilient delivery workflows, and dependable production outcomes every quarter.`
  const skillsObj = { 'Core Skills': arch.skills }
  const generate = async ({ purpose, task, messages }) => {
    const key = String(purpose || task || 'unknown')
    callsByPurpose[key] = (callsByPurpose[key] || 0) + 1
    const sys = String(messages?.[0]?.content || '')
    if (/elite executive resume writer/i.test(sys)) {
      return {
        provider: 'openrouter',
        actualModel: 'openai/gpt-oss-120b',
        text: JSON.stringify({
          rewrittenSummary: cleanSummary,
          categorizedSkills: skillsObj,
          categorizedSkillsCount: arch.skills.length,
          humanRecruiterDiagnosis: [],
          bullets: allBullets,
        }),
        tokens: { prompt: 1200, completion: 500, total: 1700, cost: 0 },
      }
    }
    if (/summary_best_of_2/i.test(key)) {
      return { provider: 'openrouter', actualModel: 'openai/gpt-oss-120b', text: JSON.stringify({ versionA: cleanSummary, versionB: cleanSummary }) }
    }
    if (/reader_critic/i.test(key)) {
      return { provider: 'openrouter', actualModel: 'openai/gpt-oss-120b', text: JSON.stringify({ score: 8.5, summaryPick: 'versionA', weakBullets: [], deductions: [] }) }
    }
    return { provider: 'openrouter', actualModel: 'openai/gpt-oss-120b', text: JSON.stringify({ verdict: 'pass', issues: [] }) }
  }
  return { generate, callsByPurpose }
}

// Hostile-writer stub wrapper returning OpenRouter-shaped responses
function makeHostileGenerate() {
  const stub = createHostileStub()
  const generate = async (req) => {
    const resp = stub.respond({ model: req.model || 'openai/gpt-oss-120b', messages: req.messages || [] })
    return {
      provider: 'openrouter',
      actualModel: resp.model,
      text: resp.choices[0].message.content,
      tokens: { prompt: 1000, completion: 400, total: 1400, cost: 0 },
    }
  }
  return { generate, stub }
}

// ---------------- RUN FAULT-INJECTION GATES (Q5, Q6, Q7) ----------------
console.log('=== PHASE 4: FAULT INJECTION GATES (STUB / LOCAL ONLY — ₹0) ===')
let geminiCalls = 0
const faultResults = []
const recordFault = (name, ok, evidence) => {
  faultResults.push({ name, status: ok ? 'PASS' : 'FAIL', evidence })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${evidence}`)
}

// Q5: forced OpenRouter failure -> 0 Gemini calls
{
  const gw = new LLMGateway()
  let attempts = 0
  gw.providers.openrouter = {
    name: 'openrouter',
    generate: async ({ model }) => {
      attempts++
      if (/gemini/i.test(model)) geminiCalls++
      throw Object.assign(new Error('OpenRouter 503'), { statusCode: 503, isRetryable: true })
    },
  }
  let rejected = false
  try {
    await gw.generate({
      purpose: 'resume_synthesis', model: 'openai/gpt-oss-120b',
      fallbackModels: ['google/gemini-2.5-flash'], messages: [{ role: 'user', content: 'x' }], bypassCache: true,
    })
  } catch { rejected = true }
  const gp = new GeminiProvider()
  let gpBlocked = false
  try { await gp.generate({ model: 'gemini-2.5-flash' }) } catch (e) { gpBlocked = e instanceof GeminiLaneBlockedError }
  let gcBlocked = false
  try { await generateContentWithFallback({ prompt: 'x', modelName: 'gemini-2.5-flash' }) } catch (e) { gcBlocked = e instanceof GeminiLaneBlockedError }
  recordFault('Q5 forced OpenRouter 503 -> 0 Gemini calls', rejected && gpBlocked && gcBlocked && geminiCalls === 0,
    `attempts=${attempts}, geminiCalls=${geminiCalls}, gpBlocked=${gpBlocked}, gcBlocked=${gcBlocked}`)
}

// Q6: JD_PAID_FALLBACK_ENABLED=false blocks paid; =true runs logged GPT-OSS only after all free fail
{
  const orig = process.env.JD_PAID_FALLBACK_ENABLED
  let paidOffCalls = 0; let paidOnCalls = 0; let fbLog = null
  try {
    process.env.JD_PAID_FALLBACK_ENABLED = 'false'
    await runBucketFill({
      bucketKey: 'p4-jd-off',
      scrapeStream: async () => [{ url: 'https://example.com/a', title: 'Analyst', company: 'Co' }],
      analyzeFreeBatch: async () => { throw new Error('all free failed') },
      analyzePaidFallbackBatch: async () => { paidOffCalls++; return { analysedJobs: [] } },
    })
    process.env.JD_PAID_FALLBACK_ENABLED = 'true'
    const onRes = await runBucketFill({
      bucketKey: 'p4-jd-on',
      scrapeStream: async () => [{ url: 'https://example.com/b', title: 'Analyst', company: 'Co' }],
      analyzeFreeBatch: async () => { throw new Error('all free exhausted') },
      analyzePaidFallbackBatch: async (b) => { paidOnCalls++; return { analysedJobs: b } },
    })
    fbLog = onRes.batchLog.find((x) => x.lane === 'paid_fallback')
  } finally {
    if (orig === undefined) delete process.env.JD_PAID_FALLBACK_ENABLED
    else process.env.JD_PAID_FALLBACK_ENABLED = orig
  }
  recordFault('Q6 JD kill switch false vs true', paidOffCalls === 0 && paidOnCalls === 1 && fbLog?.selectedPaidModel === 'openai/gpt-oss-120b',
    `paidOffCalls=${paidOffCalls}, paidOnCalls=${paidOnCalls}, loggedModel=${fbLog?.selectedPaidModel}`)
}

// Q7: Rs 12 local cap guard aborts before issuing next call
let capGuardTriggered = false
{
  const ledger = createPhase5Ledger({ capInr: 12, usdToInr: 94 })
  ledger.recordCall({ lane: 'full_rewrite', model: 'openai/gpt-oss-120b', costUsd: 0.11 }) // Rs 10.34
  try {
    ledger.assertWithinCap({ lane: 'retry', model: 'openai/gpt-oss-120b', projectedUsd: 0.03 }) // +Rs 2.82 > Rs 12
  } catch (e) {
    capGuardTriggered = e instanceof CostCapExceededError
  }
  recordFault('Q7 Rs 12 cap guard abort', capGuardTriggered, `capGuardTriggered=${capGuardTriggered}`)
}

// Decision #2 direct false-weave checks
{
  const bad1 = skillSense('Golang', 'Supported SAP ERP go-live stabilization.')
  const bad2 = skillSense('AI/ML', 'Managed Supply Chain replenishment planning.')
  const bad3 = skillSense('Power Apps', 'Built Power BI dashboards with DAX.')
  recordFault('Decision #2 false-weave block', !bad1.sense && !bad2.sense && !bad3.sense,
    `goLiveGolang=${bad1.sense}, supplyChainAiMl=${bad2.sense}, powerApps=${bad3.sense}`)
}

// Phase 4B negative tests: invented YOE & genuinely dropped pointers MUST STILL FAIL
{
  const yoeCheck = checkRewrite({
    canonicalResume: { experiences: [{ role: 'Analyst', company: 'Co', dates: '2023 - Present', bullets: ['Built SQL reports.'] }] },
    bullets: [{ bulletId: 'b0', section: 'experience', company: 'Co', roleTitle: 'Analyst', dates: '2023 - Present', isCurrentRole: true, original: 'Built SQL reports.', rewritten: 'Build SQL reports.' }],
    summary: 'Senior Analyst with 15+ years building SQL reports.',
    originalSummary: 'Analyst with 3+ years building SQL reports.',
    verifiedYoe: '3+ years',
  })
  const caughtYoe = yoeCheck.errors.some((e) => e.type === 'yoe_invented')
  recordFault('Negative test: yoe_invented still fails strictly', caughtYoe,
    `yoeErrors=${yoeCheck.errors.filter((e) => e.type === 'yoe_invented').length}`)

  const dropGate = detailDepthGate({
    originalBullets: ['Built SQL ETL pipelines processing 400K monthly healthcare claims with Python validation checks.'],
    newBullets: ['Supported analytics work.'],
    newText: 'Supported analytics work.',
    keywords: ['SQL', 'ETL'],
  })
  const synonymGate = detailDepthGate({
    originalBullets: [
      'Build React and TypeScript customer portal screens serving 25K+ monthly users with REST APIs.',
      'Maintain Node.js and PostgreSQL services handling 1,200 requests per minute during peak traffic.',
      'Support release go-live checks and Docker container deployments with engineering QA squads.',
    ],
    newBullets: [
      'Engineer React and TypeScript customer portal interfaces serving 25K+ monthly users over REST APIs.',
      'Operate Node.js and PostgreSQL backend services processing 1,200 requests per minute at peak load.',
      'Coordinate release go-live validations and Docker container deployments alongside engineering QA squads.',
    ],
    newText: 'Engineer React and TypeScript customer portal interfaces serving 25K+ monthly users over REST APIs. Operate Node.js and PostgreSQL backend services processing 1,200 requests per minute at peak load. Coordinate release go-live validations and Docker container deployments alongside engineering QA squads.',
    keywords: ['React', 'Docker'],
  })
  recordFault('Negative test: real dropped pointer fails while clean synonym passes', !dropGate.pass && synonymGate.pass,
    `dropPass=${dropGate.pass} (dropped=${dropGate.retention.dropped.length}), synonymPass=${synonymGate.pass} (pct=${synonymGate.retention.retentionPct}%, dropped=${synonymGate.retention.dropped.length})`)
}

// ---------------- RUN ALL 6 ARCHETYPE RESUMES ----------------
console.log('\n=== PHASE 4: ALL 6 RESUMES (HOSTILE STUB + CLEAN STUB) ===')
const rows = []
let totalCleanExtraRetries = 0
for (const arch of ARCHETYPES) {
  const canon = buildCanonical(arch)

  // Clean stub run -> verify ZERO extra critic retries
  const cleanStub = makeCleanStub(arch, canon)
  const cleanRes = await runFullResumeRewritePass({
    canonicalResume: canon,
    targetRole: arch.targetRole,
    detectedDomain: arch.domain,
    verifiedYoe: arch.verifiedYoe,
    missingSkillsEvidence: arch.missingSkills,
    llmGenerate: cleanStub.generate,
  })
  const cleanRetries = (cleanStub.callsByPurpose.writer_retry_gate_fix || 0)
    + (cleanStub.callsByPurpose.bullet_critic_retry || 0)
  if (cleanRetries > 0) {
    console.log(`[CLEAN_RETRY_DIAG] ${arch.id}:`, JSON.stringify(cleanRes?.qualityGate?.qualityLanes?.repairHistory?.[0]?.fails?.map((f) => ({ check: f.check, detail: String(f.detail).slice(0, 120) })) || []))
  }
  totalCleanExtraRetries += cleanRetries

  // Hostile stub run -> verify gates + canonical snapshot + DOCX/PDF parity
  const { generate: hostileGen, stub: hStub } = makeHostileGenerate()
  const res = await runFullResumeRewritePass({
    canonicalResume: canon,
    targetRole: arch.targetRole,
    detectedDomain: arch.domain,
    verifiedYoe: arch.verifiedYoe,
    missingSkillsEvidence: arch.missingSkills,
    llmGenerate: hostileGen,
  })
  const shippedResume = res.shippedResume
  const snapshotBefore = JSON.stringify(shippedResume)

  const report = buildShippedReport({
    resume_agent: {
      summaryOptimization: { shippedSummary: shippedResume.summary, shippedSummarySource: shippedResume.summarySource },
      categorizedSkills: shippedResume.skillsWall,
      candidateSnapshot: { yearsOfExperience: arch.verifiedYoe },
    },
    allBulletRewrites: shippedResume.bullets,
    canonicalNumbers: { overallScore: 72, resumeScore: 70, linkedinScore: 74, measuredPillars: 4, funnel: { applications90d: 30 } },
    reportUnlocked: true,
  })
  // Snapshot mutation guard: building canonical report must NOT mutate shippedResume
  const mutated = JSON.stringify(shippedResume) !== snapshotBefore

  const shippedTexts = shippedResume.bullets.map((b) => String(b.rewritten || ''))
  const emptyRewrite = shippedTexts.filter((t) => !t.trim()).length
  const garble = shippedTexts.filter((t) => /(\*\*|##|\(DAX\), Power Query\)|cleaned and reconciliation|achieving significant optimizing|from\s*\))/i.test(t)).length
  const falseWeave = shippedResume.bullets.filter((b) => {
    const t = String(b.rewritten || '')
    return /as part of this work/i.test(t)
      || (/\bGolang\b/i.test(t) && !/\bGolang\b/i.test(String(b.original || '')))
      || (/\bAI\/ML\b/i.test(t) && !/\bAI\/ML\b/i.test(String(b.original || '')))
      || (/\bZorblaxDB\b/i.test(t))
  }).length
  const wallLoss = shippedResume.skillsWallCount < arch.skills.length ? 1 : 0
  const held = Boolean(res?.qualityGate?.shipGate?.resumeHeld || res?.qualityGate?.shipGate?.prepHeld) ? 1 : 0

  // DOCX programmatic inspection
  const docxOut = await buildAtsTailoredDocx(
    {
      ...canon,
      summary: shippedResume.summary,
      skills: shippedResume.skillsWall,
    },
    shippedResume.bullets,
    arch.missingSkills.map((m) => ({ keyword: m.skill, count: m.count })),
    { originalCanonicalResume: canon }
  )
  const docxInfo = inspectDocx(docxOut.buffer)

  // PDF programmatic inspection
  const pdfOut = await renderCandidateResumePdf({
    name: canon.candidate.name,
    headline: shippedResume.headline || arch.targetRole,
    contact: canon.candidate,
    summary: shippedResume.summary,
    roles: shippedResume.experience.map((e) => ({
      title: e.roleTitle, company: e.company, dates: e.dates,
      bullets: e.bullets.map((b) => b.rewritten),
    })),
    projects: [],
    skillsLines: Object.entries(shippedResume.skillsWall).map(([category, names]) => ({ category, names })),
    education: canon.education,
    certifications: canon.certifications,
  })

  const webScore = report.score.overallScore
  const scoreDivergence = (mutated ? 1 : 0) + (webScore !== 72 ? 1 : 0)
  const retriesUsed = (res?.qualityGate?.bulletEngine?.criticLoop?.rewriteCalls || 0)
    + (res?.qualityGate?.qualityLanes?.writerCalls || 0)

  rows.push({
    id: arch.id,
    held,
    falseWeave,
    emptyRewrite,
    garble,
    wallLoss,
    scoreDivergence,
    retriesUsed,
    cleanRetries,
    docxFont: docxInfo.docxFont,
    docxHasInter: docxInfo.hasInter,
    pdfFont: pdfOut.audit.font,
    certBoldRuns: docxInfo.certBoldRuns,
    pages: pdfOut.audit.pages,
    stubCalls: hStub.log.length,
  })
}

console.log('\n=== PER-RESUME TABLE (STUB / LOCAL ONLY) ===')
console.table(rows)
console.log(`SUMMARY: held=${rows.reduce((s, r) => s + r.held, 0)}/6 | falseWeave=${rows.reduce((s, r) => s + r.falseWeave, 0)} | emptyRewrite=${rows.reduce((s, r) => s + r.emptyRewrite, 0)} | garble=${rows.reduce((s, r) => s + r.garble, 0)} | wallLoss=${rows.reduce((s, r) => s + r.wallLoss, 0)} | scoreDivergence=${rows.reduce((s, r) => s + r.scoreDivergence, 0)} | geminiCalls=${geminiCalls} | cleanResumeExtraRetries=${totalCleanExtraRetries} | capGuardTriggered=${capGuardTriggered}`)

const failed = rows.some((r) => r.held || r.falseWeave || r.emptyRewrite || r.garble || r.wallLoss || r.scoreDivergence || r.docxHasInter || r.certBoldRuns > 0 || r.cleanRetries > 0)
  || faultResults.some((f) => f.status !== 'PASS')
  || geminiCalls > 0
  || !capGuardTriggered
process.exit(failed ? 1 : 0)
