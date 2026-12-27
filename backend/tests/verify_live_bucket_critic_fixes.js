/**
 * Live-bucket critic fixes regression suite (22 Dec 2026 IST).
 * SAMPLE fictional data only, STUB writer, no live LLM/OpenRouter.
 * Run: node backend/tests/verify_live_bucket_critic_fixes.js
 *
 * Covers the 10 priority fixes from the four-resume live-bucket pipeline
 * critic round: company-header bullet loss, summary-only proven,
 * addedMetrics strip, sampleSize mismatch, domain lift, duplicate LINKS /
 * invented LinkedIn URL, skills rebucket dump + acronym casing,
 * sanitizer related-skill injection + DOCX woven-missing gate,
 * benchmark junk/variants/Bonus, proofReport coverage label.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

import { ResumeNormalizer } from '../agents/resume/resumeAgent.normalizer.js'
import {
  computeKeywordAlignment, computeBeforeAfterKeywordAlignment, canonicalizeSkillName, computeMarketSkillTier,
} from '../agents/resume/market/keywordAlignment.js'
import {
  runFullResumeRewritePass, buildFullResumeRewritePrompt, isRealMetricWithUnit, extractAddedMetrics,
  metricPresentInText, retainDeclaredMetrics,
} from '../agents/resume/synthesis/fullResumeRewrite.js'
import { buildProofReport, docxGate, classifyResumeBullets } from '../agents/resume/bulletEngine/index.js'
import {
  sanitizeAndValidateResume, normalizeCanonical, isLeakedHeader,
} from '../services/resumeValidator.js'
import { formatSkillTitleCase, normalizeCategorizedSkills } from '../services/skillCasing.js'
import { stripSuggestedMetrics } from '../services/docxGate.js'
// docxResumeService imports npm 'docx' (missing in partial snapshot), so
// groupByCategory is extracted from source and evaluated with its one
// dependency injected — same trick as verify_upload_parsing.
const docxSrc = fs.readFileSync(new URL('../services/docxResumeService.js', import.meta.url), 'utf8')
const groupFnSrc = docxSrc.slice(
  docxSrc.indexOf('export function groupByCategory'),
  docxSrc.indexOf('// Case A: Pre-grouped object')
) + '  return finalizeSkillEntries(Object.entries(normalizeCategorizedSkills(skills)))\n}\n'
const groupByCategory = new Function(
  'normalizeCategorizedSkills',
  `${groupFnSrc.replace('export function groupByCategory', 'function groupByCategory')}; return groupByCategory`
)(normalizeCategorizedSkills)

let passed = 0
let failed = 0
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

const jobs = (n, extra = '') => Array.from({ length: n }, (_, i) => ({
  title: 'Data Analyst',
  description: `SQL Python dashboards reporting ${i < 6 ? extra : ''}`,
  skills: ['SQL', 'Python'],
}))

console.log('== 1. company-header regex: Corporate/technology bullets survive ==')
check('1a structured bullet "Worked with corporate technology solutions..." kept; real header dropped', () => {
  const out = ResumeNormalizer.normalize({
    candidate: { name: 'Sample Candidate' },
    experiences: [{
      role: 'Data Analyst', company: 'SampleCorp', dates: 'Jan 2023 - Present',
      bullets: [
        'Worked with corporate technology solutions teams to automate claims reporting in SQL',
        'Partnered with technology solutions stakeholders on dashboard requirements',
        'Sample Technologies Bengaluru, India',
        'Built SQL reports for operations teams',
      ],
    }],
    skills: ['SQL'],
  })
  const texts = (out.experience || out.experiences || []).flatMap((e) => (e.bullets || []).map((b) => b.text))
  assert.ok(texts.some((t) => /Worked with corporate technology/.test(t)), JSON.stringify(texts))
  assert.ok(texts.some((t) => /Partnered with technology solutions/.test(t)), JSON.stringify(texts))
  assert.ok(!texts.some((t) => /^Sample Technologies/.test(t)), JSON.stringify(texts))
})
check('1b isLeakedHeader: Worked/Corporate bullet is not a header; bare header is', () => {
  assert.equal(isLeakedHeader('Worked on corporate technology solutions for claims teams'), false)
  assert.equal(isLeakedHeader('Sample Technologies Bengaluru, India'), true)
})

console.log('== 2. summary-only skill = claimed, never matched/proven ==')
check('2a summary Snowflake+Databricks do not raise match; claimed lane holds them', () => {
  const mp = {
    sampleSize: 48, jobs: jobs(48),
    skills: [
      { name: 'SQL', count: 40, category: 'Core' },
      { name: 'Snowflake', count: 20, category: 'Core' },
      { name: 'Databricks', count: 18, category: 'Core' },
      { name: 'Tableau', count: 22, category: 'Core' },
    ],
  }
  const resume = {
    summary: 'Analyst with Snowflake and Databricks experience.',
    skills: ['SQL'],
    experiences: [{ role: 'Analyst', company: 'Acme', bullets: [{ text: 'Built SQL queries and Tableau dashboards for finance' }] }],
    projects: [],
  }
  const a = computeKeywordAlignment({ canonicalResume: resume, targetRole: 'Data Analyst', marketProfile: mp })
  assert.ok(a.matchedInExperience.includes('SQL') && a.matchedInExperience.includes('Tableau'))
  assert.ok(!a.matchedInExperience.includes('Snowflake'), JSON.stringify(a.matchedInExperience))
  assert.ok(!a.matchedInExperience.includes('Databricks'))
  assert.ok(a.summaryOnlyClaimed.includes('Snowflake') && a.summaryOnlyClaimed.includes('Databricks'))
  assert.ok(a.claimedOnlySkills.includes('Snowflake'))
  // 2 proven / 4 benchmark = 50, summary claims do not inflate it
  assert.equal(a.matchPercent, 50, JSON.stringify({ m: a.matchedCount, t: a.totalTargetKeywords }))
})

console.log('== 3. addedMetrics: declared flag never stripped; bare 25+ counts ==')
check('3a isRealMetricWithUnit + extract: bare 25+/40+ are suggested metrics', () => {
  assert.equal(isRealMetricWithUnit('25+'), true)
  assert.equal(isRealMetricWithUnit('10+'), true)
  assert.equal(isRealMetricWithUnit('25'), false)
  assert.ok(extractAddedMetrics('Supported stakeholders', 'Supported 25+ stakeholders across teams').length > 0)
  assert.ok(extractAddedMetrics('Prepared reports', 'Prepared reports for 40+ clinics').length > 0)
})
check('3b number-token match, not substring; retain never drops declared', () => {
  assert.equal(metricPresentInText('10+ reports', 'Prepared 10+ weekly reports for leadership'), true)
  assert.equal(metricPresentInText('40% reduction', 'Reduced turnaround by 40% through automation'), true)
  assert.deepEqual(retainDeclaredMetrics(['25+', '25+ stakeholders'], 'x'), ['25+ stakeholders'])
  assert.deepEqual(retainDeclaredMetrics(['12+ dashboards'], 'no number here'), ['12+ dashboards'])
})
await checkAsync('3c STUB writer declared 25+ / 10+ reports flags survive the pass', async () => {
  const canonical = {
    summary: 'Data Analyst with SQL reporting experience.',
    experiences: [{
      role: 'Data Analyst', company: 'SampleCorp', dates: 'Jan 2023 - Present', isCurrent: true,
      bullets: [
        { id: 'experience_0_b0', text: 'Supported stakeholders with SQL reporting' },
        { id: 'experience_0_b1', text: 'Prepared weekly reports for leadership' },
      ],
    }],
    projects: [], skills: ['SQL'], certifications: [], achievements: [], languages: [], links: [], education: [],
  }
  const llmGenerate = async (params) => {
    if (params.purpose === 'resume_qa_critic') {
      return { text: JSON.stringify({ verdict: 'pass', issues: [] }), actualModel: 'stub', provider: 'openrouter' }
    }
    return {
      text: JSON.stringify({
        rewrittenSummary: 'Data Analyst with SQL reporting experience.',
        categorizedSkills: { Data: ['SQL'] },
        certifications: [], achievements: [], languages: [], links: [], education: [], projects: [],
        bullets: [
          { bulletId: 'experience_0_b0', rewritten: 'Support 25+ stakeholders with SQL reporting for weekly reviews', isNewAdded: false, addedMetrics: ['25+'], addedKeywords: [] },
          { bulletId: 'experience_0_b1', rewritten: 'Prepare 10+ weekly reports for leadership reviews', isNewAdded: false, addedMetrics: ['10+ reports'], addedKeywords: [] },
        ],
      }),
      actualModel: 'stub', provider: 'openrouter',
    }
  }
  const out = await runFullResumeRewritePass({ canonicalResume: canonical, targetRole: 'Data Analyst', llmGenerate })
  const b0 = out.bullets.find((b) => b.bulletId === 'experience_0_b0')
  const b1 = out.bullets.find((b) => b.bulletId === 'experience_0_b1')
  assert.ok(b0.addedMetrics.length > 0 && b0.needsMetricConfirmation, JSON.stringify(b0))
  assert.ok(b1.addedMetrics.length > 0 && b1.needsMetricConfirmation, JSON.stringify(b1))
})

console.log('== 4. sampleSize = jobs.length on mismatch, percentages recalculated ==')
check('4a declared 49 vs 48 jobs: sampleSize 48, mismatch flag, pct from 48', () => {
  const mp = {
    sampleSize: 49, jobs: jobs(48),
    skills: [{ name: 'SQL', count: 24, percentage: 49, category: 'Core' }, { name: 'Tableau', count: 12, percentage: 24, category: 'Core' }],
  }
  const resume = {
    summary: 'Analyst.', skills: ['SQL'],
    experiences: [{ role: 'Analyst', company: 'Acme', bullets: [{ text: 'Built SQL queries for finance' }] }],
    projects: [],
  }
  const a = computeKeywordAlignment({ canonicalResume: resume, targetRole: 'Data Analyst', marketProfile: mp })
  assert.equal(a.sampleSize, 48)
  assert.deepEqual(a.sampleSizeMismatch, { declaredSampleSize: 49, actualJobsCount: 48, resolvedSampleSize: 48 })
  const tableau = a.missingMarketSkillsRanked.find((m) => m.keyword === 'Tableau')
  assert.equal(tableau.percentage, 25) // 12/48 recalculated, not stored 24
  assert.equal(tableau.totalJds, 48)
})

console.log('== 5. domain lift: 1-JD never Core; candHealth paid-experience only ==')
check('5a side-project clinical + detectedDomain healthcare does not lift HIPAA to missingCore', () => {
  const mp = {
    sampleSize: 48, jobs: jobs(48, 'healthcare claims hipaa payer'),
    skills: [
      { name: 'SQL', count: 40, category: 'Core' },
      { name: 'HIPAA', count: 4, category: 'Core' },
      { name: 'RareDomainTool', count: 1, category: 'Core' },
    ],
  }
  const resume = {
    summary: 'Supply chain analyst.',
    skills: ['SQL'],
    experiences: [{ role: 'Analyst', company: 'Acme', bullets: [{ text: 'Built SQL inventory reports for warehouse procurement teams' }] }],
    projects: [{ title: 'Clinic Dashboard', bullets: [{ text: 'Built a clinical patient dashboard for a local clinic' }] }],
  }
  const a = computeKeywordAlignment({
    canonicalResume: resume, targetRole: 'Data Analyst', marketProfile: mp, detectedDomain: 'healthcare',
  })
  assert.ok(!a.missingCoreSkills.includes('HIPAA'), JSON.stringify(a.missingCoreSkills))
  assert.ok(!a.missingCoreSkills.includes('RareDomainTool'))
  assert.ok(!a.missingFromResume.includes('RareDomainTool')) // Bonus, out of missing list
  assert.equal(computeMarketSkillTier(1, 49, 'Core'), 'Bonus')
  assert.equal(computeMarketSkillTier(4, 49, 'Core'), 'Supporting')
})

console.log('== 6. duplicate LINKS + invented LinkedIn URL ==')
check('6a normalizeCanonical: contact-duplicate links dropped, generic LinkedIn label cleared', () => {
  const out = normalizeCanonical({
    candidate: { name: 'Sample', contact: { email: 's@example.com', linkedin: 'LinkedIn', github: 'github.com/sample-dev' } },
    links: [
      { label: 'GitHub', url: 'https://www.github.com/sample-dev/' },
      { label: 'LinkedIn', url: 'linkedin.com/in/LinkedIn' },
      { label: 'Kaggle', url: 'kaggle.com/sampledev' },
      { label: 'Kaggle again', url: 'https://kaggle.com/sampledev' },
    ],
    experiences: [], projects: [], skills: [], education: [], certifications: [],
  })
  assert.equal(out.contact.linkedin, '')
  assert.deepEqual(out.links.map((l) => l.url), ['kaggle.com/sampledev'])
})
check('6b python DOCX: no linkedin.com/in/LinkedIn, no duplicate Links section', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'links-'))
  const inPath = path.join(dir, 'in.json')
  const outPath = path.join(dir, 'out.docx')
  fs.writeFileSync(inPath, JSON.stringify({
    candidate_name: 'Sample Candidate', headline: 'Data Analyst',
    contact: { email: 's@example.com', linkedin: 'LinkedIn', github: 'github.com/sample-dev' },
    summary: 'Data Analyst with SQL experience.',
    experiences: [{ role: 'Analyst', company: 'Acme', duration: '2023 - Present', bullets: [{ text: 'Built SQL reports for finance teams' }] }],
    skills: { Data: ['SQL', 'R'] },
    links: [
      { label: 'GitHub', url: 'https://github.com/sample-dev' },
      { label: 'LinkedIn', url: 'linkedin.com/in/LinkedIn' },
    ],
    education: [], certifications: [], projects: [],
  }))
  execFileSync('python3', [new URL('../services/pythonDocxGenerator.py', import.meta.url).pathname, inPath, outPath])
  const text = execFileSync('python3', ['-c',
    'import docx,sys; print("\\n".join(p.text for p in docx.Document(sys.argv[1]).paragraphs))', outPath],
    { encoding: 'utf8' })
  assert.ok(!/linkedin\.com\/in\/LinkedIn/i.test(text), text)
  assert.ok(!/^Links$/m.test(text), text)
  assert.ok(/\bR\b/.test(text), text) // single-letter R skill preserved
})

console.log('== 7. rebucket dump band + acronym casing + R ==')
check('7a acronym casing map', () => {
  const cases = {
    html5: 'HTML5', css3: 'CSS3', jwt: 'JWT', rbac: 'RBAC', wcag: 'WCAG',
    jaws: 'JAWS', nvda: 'NVDA', tdd: 'TDD', sdlc: 'SDLC', json: 'JSON',
    rtm: 'RTM', hedis: 'HEDIS', fhir: 'FHIR', edi: 'EDI', 'icd-10': 'ICD-10',
    cpt: 'CPT', hcpcs: 'HCPCS', drg: 'DRG', phi: 'PHI', sas: 'SAS', pmpm: 'PMPM', r: 'R',
  }
  for (const [input, expected] of Object.entries(cases)) {
    assert.equal(formatSkillTitleCase(input), expected, input)
  }
})
check('7b DOCX groupByCategory: unmatched singleton keeps original category, no AI dump', () => {
  const grouped = groupByCategory({
    'AI & LLM': ['LangChain', 'RAG'],
    'Data & Reporting': ['SQL', 'Tableau'],
    'Accessibility': ['WCAG'],
  })
  const ai = grouped.find(([cat]) => /AI/.test(cat))
  assert.ok(!ai[1].includes('WCAG'), JSON.stringify(grouped))
  assert.ok(grouped.some(([cat, list]) => cat === 'Accessibility' && list.includes('WCAG')), JSON.stringify(grouped))
})
await checkAsync('7c STUB rewrite: overloaded category unmatched skills stay, not AI/LLM dump', async () => {
  const manySkills = ['SQL', 'Excel', 'Tableau', 'Python', 'Pandas', 'Git', 'Jira', 'Agile', 'Scrum',
    'WCAG', 'JAWS', 'NVDA', 'HTML5', 'CSS3', 'JWT', 'RBAC', 'JSON', 'TDD', 'SDLC', 'R']
  const canonical = {
    summary: 'Analyst with SQL experience.',
    experiences: [{
      role: 'Analyst', company: 'SampleCorp', dates: 'Jan 2023 - Present', isCurrent: true,
      bullets: [{ id: 'experience_0_b0', text: 'Built SQL reports for finance teams' }],
    }],
    projects: [], skills: manySkills, certifications: [], achievements: [], languages: [], links: [], education: [],
  }
  const llmGenerate = async (params) => {
    if (params.purpose === 'resume_qa_critic') {
      return { text: JSON.stringify({ verdict: 'pass', issues: [] }), actualModel: 'stub', provider: 'openrouter' }
    }
    return {
      text: JSON.stringify({
        rewrittenSummary: 'Analyst with SQL experience.',
        categorizedSkills: {
          'AI & LLM': ['LangChain'],
          'Tools & Platforms': manySkills,
        },
        certifications: [], achievements: [], languages: [], links: [], education: [], projects: [],
        bullets: [{ bulletId: 'experience_0_b0', rewritten: 'Build SQL reports for finance teams', isNewAdded: false, addedMetrics: [], addedKeywords: [] }],
      }),
      actualModel: 'stub', provider: 'openrouter',
    }
  }
  const out = await runFullResumeRewritePass({ canonicalResume: canonical, targetRole: 'Data Analyst', llmGenerate })
  const cats = out.categorizedSkills || {}
  const aiSkills = Object.entries(cats).filter(([c]) => /AI|LLM/i.test(c)).flatMap(([, l]) => l)
  for (const sk of ['WCAG', 'JAWS', 'HTML5', 'R']) {
    assert.ok(!aiSkills.includes(sk), `${sk} dumped into AI: ${JSON.stringify(cats)}`)
    assert.ok(Object.values(cats).flat().includes(sk), `${sk} lost: ${JSON.stringify(cats)}`)
  }
})

console.log('== 8. sanitizer related injection + DOCX woven-missing gate ==')
check('8a Tableau bullet does not silently inject Data Visualization; adminFlag raised', () => {
  const out = sanitizeAndValidateResume({
    candidate: { name: 'Sample', contact: { email: 's@example.com' } },
    summary: 'Analyst with Tableau dashboards.',
    skills: ['Tableau', 'SQL'],
    experiences: [{ role: 'Analyst', company: 'Acme', bullets: [{ text: 'Built Tableau dashboards for finance teams' }] }],
    projects: [], education: [], certifications: [],
  }, [], [{ keyword: 'Data Visualization', count: 10 }])
  const skillText = JSON.stringify(out.sanitizedResume.skills)
  assert.ok(!/Data Visualization/.test(skillText), skillText)
  assert.ok(out.adminFlags.some((f) => f.kind === 'related_skill_injection_blocked'), JSON.stringify(out.adminFlags))
  assert.ok(out.pendingKeywords.some((p) => p.keyword === 'Data Visualization'))
  assert.ok(!out.appliedKeywords.some((p) => p.keyword === 'Data Visualization'))
})
check('8b docxGate: generic-label sense woven-missing default-allow, tool/senseless blocked (confirm flag unlock nahi)', () => {
  // 23 Dec 2026 Aditya decision (strict tool anchor): a SQL bullet
  // does NOT prove Snowflake — the old family-anchor default-allow
  // is now blocked. The generic label for pipeline work (ETL, on an
  // Airflow bullet) still default-allows.
  const bullet = {
    bulletId: 'b1', original: 'Built SQL reports', rewritten: 'Built SQL reports with Snowflake pipelines',
    addedKeywords: ['Snowflake'], addedMetrics: [],
  }
  const gate = docxGate([bullet], { missingSkills: ['Snowflake'] })
  assert.deepEqual(gate.eligibleIds, [], 'SQL bullet Snowflake ka saboot nahi: blocked rahe')
  assert.ok(!gate.defaultAllowed.some((d) => d.kind === 'keyword' && d.skills.includes('Snowflake')))
  const generic = docxGate([{
    bulletId: 'b3', original: 'Automate weekly reporting with Airflow pipelines',
    rewritten: 'Automate weekly ETL reporting with Airflow pipelines',
    addedKeywords: ['ETL'], addedMetrics: [],
  }], { missingSkills: ['ETL'] })
  assert.deepEqual(generic.eligibleIds, ['b3'], 'Airflow bullet mein ETL generic label anchor hai: bina confirm jaaye')
  assert.ok(generic.defaultAllowed.some((d) => d.kind === 'keyword' && d.skills.includes('ETL')))
  const senseless = {
    bulletId: 'b2', original: 'Cleaned shipment datasets', rewritten: 'Cleaned shipment datasets under HIPAA rules',
    addedKeywords: ['HIPAA'], addedMetrics: [], keywordConfirmed: true,
  }
  const gate2 = docxGate([senseless], { missingSkills: ['HIPAA'] })
  assert.deepEqual(gate2.eligibleIds, [], 'senseless weave stored confirm flag se bhi nahi khulta')
  assert.equal(gate2.excluded[0].reason, 'senseless_woven_skill_blocked')
})

check('8c DOCX gate: missing list outranks polluted categorizedSkills corpus + skills strip', () => {
  // Writer prompt rule 6 puts a woven skill into categorizedSkills, which
  // callers assign onto canonical.skills; corpus-only gate checking then
  // passed unconfirmed HIPAA/Data Visualization (Haswanth v2, 22 Dec 2026).
  const gateSrc = fs.readFileSync(new URL('../services/confirmationRecord.js', import.meta.url), 'utf8')
  assert.ok(gateSrc.includes('missingSet.has(normalizeSkillKey(kw))'), 'gate must check jdKeywords missing set')
  assert.ok(docxSrc.includes('blockedWoven'), 'blocked senseless woven skills must be stripped from Technical Skills')
})
check('8d brief: secondary-note HIPAA carries no weave suggestion, core label honest', () => {
  const canonical = {
    summary: 'Data Analyst with 3+ years in supply chain reporting.',
    skills: [{ category: 'BI', skills: ['Power BI', 'SQL'] }],
    experiences: [{
      company: 'Acme', role: 'Data Analyst', startDate: 'Jan 2023', endDate: 'Present', isCurrent: true,
      bullets: ['Consolidate supply chain inventory ERP data into a Snowflake model; data quality tests cut discrepancies by 40%.'],
    }],
    projects: [{
      name: 'Clinical Notes Q&A', title: 'Clinical Notes Q&A',
      bullets: ['Set up a RAG pipeline over de-identified clinical notes.'],
    }],
    education: [], certifications: [],
  }
  const { brief, recruiterSignals } = buildFullResumeRewritePrompt({
    canonicalResume: canonical, targetRole: 'Data Analyst', detectedDomain: 'Data Analyst',
    verifiedYoe: '3+ years',
    missingRelevantSkills: ['Data Visualization', 'HIPAA'],
    missingSkillsEvidence: [
      { keyword: 'Data Visualization', count: 4, totalJds: 48, tier: 'Core' },
      { keyword: 'HIPAA', count: 4, totalJds: 48, tier: 'Supporting' },
    ],
    jdSampleSize: 48,
  })
  const hipaa = brief.missingSkills.find((m) => m.skill === 'HIPAA')
  assert.deepEqual(hipaa.suggestedBullets, [], JSON.stringify(hipaa))
  assert.ok(/Do not weave/.test(hipaa.guidance), hipaa.guidance)
  assert.ok(!recruiterSignals.missingCoreMarketKeywords.includes('HIPAA'),
    JSON.stringify(recruiterSignals.missingCoreMarketKeywords))
})

console.log('== 9. benchmark junk / variant merge / Bonus out ==')
check('9a variants merge, count-1 held excluded from denominator, composition reported', () => {
  assert.equal(canonicalizeSkillName('data warehouses'), 'Data Warehouse')
  assert.equal(canonicalizeSkillName('Data Warehouse'), 'Data Warehouse')
  assert.equal(canonicalizeSkillName('BI'), 'Business Intelligence (BI)')
  assert.equal(canonicalizeSkillName('Business Intelligence'), 'Business Intelligence (BI)')
  const mp = {
    sampleSize: 48, jobs: jobs(48),
    skills: [
      { name: 'SQL', count: 40, category: 'Core' },
      { name: 'ObscureTool', count: 1, category: 'Core' },
      { name: 'data warehouses', count: 15 },
      { name: 'Data Warehouse', count: 14 },
      { name: 'BI', count: 16 },
      { name: 'Business Intelligence', count: 15 },
      { name: 'BonusTool', count: 2 },
    ],
  }
  const resume = {
    summary: 'Analyst.', skills: ['SQL', 'ObscureTool'],
    experiences: [{ role: 'Analyst', company: 'Acme', bullets: [{ text: 'Built SQL queries for finance' }] }],
    projects: [],
  }
  const a = computeKeywordAlignment({ canonicalResume: resume, targetRole: 'Data Analyst', marketProfile: mp })
  assert.equal(a.missingFromResume.filter((s) => /warehouse/i.test(s)).length, 1, JSON.stringify(a.missingFromResume))
  assert.equal(a.missingFromResume.filter((s) => /business intelligence/i.test(s)).length, 1)
  assert.ok(!a.missingFromResume.includes('BonusTool'))
  assert.ok(a.benchmarkComposition.excludedLowCountHeld.some((s) => s.name === 'ObscureTool'))
  assert.equal(a.totalTargetKeywords, a.benchmarkComposition.total, JSON.stringify(a.benchmarkComposition))
})

console.log('== 10. proofReport coverage basis label vs alignment ==')
check('10a jdCoverage labelled missing-only; alignment % shown separately', () => {
  const { classified } = classifyResumeBullets({
    bulletItems: [{ bulletId: 'b1', section: 'experience', text: 'Built SQL reports for finance teams' }],
    skillsSection: ['SQL'], summaryText: '',
  })
  const report = buildProofReport({
    classifiedOriginals: classified,
    rewrittenBullets: [{ bulletId: 'b1', rewritten: 'Build SQL reports for finance teams', addedKeywords: [], addedMetrics: [] }],
    jdEvidence: [{ skill: 'Snowflake', count: 20, totalJds: 48, label: 'in 20 of 48 JDs', tier: 'Core' }],
    jdSampleSize: 48,
    alignmentCoverage: { matchPercent: 62 },
  })
  assert.equal(report.jdCoverage.basis, 'missing_skill_evidence_only')
  assert.match(report.jdCoverage.basisLabel, /not the overall JD match/i)
  assert.equal(report.jdCoverage.before.coveragePct, 0)
  assert.equal(report.jdCoverage.alignmentMatchPercent, 62)
})


console.log('== 11. Sanjana v2 re-run critic fixes ==')
check('11a gained count-1 skill outside denominator does not lift coverageAfter', () => {
  const mp = {
    sampleSize: 48, jobs: jobs(48),
    skills: [
      { name: 'SQL', count: 40, category: 'Core' },
      { name: 'Tableau', count: 20, category: 'Core' },
      { name: 'Advanced SQL Queries', count: 1, category: 'Core' },
    ],
  }
  const before = {
    summary: 'Analyst.', skills: ['SQL', 'Advanced SQL Queries'],
    experiences: [{ role: 'Analyst', company: 'Acme', bullets: [{ text: 'Built SQL queries for finance' }] }],
    projects: [],
  }
  const after = {
    ...before,
    experiences: [{ role: 'Analyst', company: 'Acme', bullets: [{ text: 'Built advanced SQL queries for finance' }] }],
  }
  const ba = computeBeforeAfterKeywordAlignment({
    beforeResume: before, afterResume: after, targetRole: 'Data Analyst', marketProfile: mp,
  })
  assert.ok(ba.gainedSkillsRaw.includes('Advanced SQL Queries'), JSON.stringify(ba))
  assert.ok(!ba.gainedSkills.includes('Advanced SQL Queries'), JSON.stringify(ba.gainedSkills))
  assert.equal(ba.coverageAfterPercent, ba.after.matchPercent, JSON.stringify(ba))
  assert.equal(ba.coverageAfterPercent, ba.coverageBeforePercent)
})
check('11b benchmarkComposition audits denominator incl. suppressed competing tool', () => {
  const mp = {
    sampleSize: 48, jobs: jobs(48),
    skills: [
      { name: 'SQL', count: 40, category: 'Core' },
      { name: 'Power BI', count: 20, category: 'Core' },
      { name: 'Tableau', count: 18, category: 'Core' },
      { name: 'Looker', count: 6, category: 'Core' },
    ],
  }
  const resume = {
    summary: 'Analyst.', skills: ['SQL', 'Power BI', 'Tableau'],
    experiences: [{ role: 'Analyst', company: 'Acme', bullets: [{ text: 'Built SQL queries with Power BI and Tableau dashboards' }] }],
    projects: [],
  }
  const a = computeKeywordAlignment({ canonicalResume: resume, targetRole: 'Data Analyst', marketProfile: mp })
  assert.ok(!a.missingFromResume.includes('Looker'), JSON.stringify(a.missingFromResume))
  assert.equal(a.benchmarkComposition.total, a.totalTargetKeywords, JSON.stringify(a.benchmarkComposition))
  assert.ok(a.benchmarkComposition.suppressedCompetingTools.includes('looker'))
})
await checkAsync('11c STUB rewrite: candidate original skill categories preserved (array form)', async () => {
  const canonical = {
    summary: 'Healthcare analyst with SQL and HIPAA experience.',
    experiences: [{
      role: 'Healthcare Data Analyst', company: 'Sample Health', dates: 'Jan 2023 - Present', isCurrent: true,
      bullets: [{ id: 'experience_0_b0', text: 'Built SQL claims reports under HIPAA rules' }],
    }],
    projects: [],
    skills: [
      { name: 'SQL', category: 'Programming & Querying' },
      { name: 'R', category: 'Programming & Querying' },
      { name: 'SAS', category: 'Programming & Querying' },
      { name: 'Data Validation', category: 'Data Engineering & Warehousing' },
      { name: 'HIPAA', category: 'Healthcare Analytics' },
      { name: 'Agile', category: 'Business & Reporting' },
    ],
    certifications: [], achievements: [], languages: [], links: [], education: [],
  }
  const llmGenerate = async (params) => {
    if (params.purpose === 'resume_qa_critic') {
      return { text: JSON.stringify({ verdict: 'pass', issues: [] }), actualModel: 'stub', provider: 'openrouter' }
    }
    return {
      text: JSON.stringify({
        rewrittenSummary: 'Healthcare Data Analyst with SQL and HIPAA experience.',
        categorizedSkills: { 'Data Analysis': ['SQL', 'R', 'SAS', 'Data Validation', 'HIPAA', 'Agile'] },
        certifications: [], achievements: [], languages: [], links: [], education: [], projects: [],
        bullets: [{ bulletId: 'experience_0_b0', rewritten: 'Build SQL claims reports under HIPAA rules', isNewAdded: false, addedMetrics: [], addedKeywords: [] }],
      }),
      actualModel: 'stub', provider: 'openrouter',
    }
  }
  const out = await runFullResumeRewritePass({ canonicalResume: canonical, targetRole: 'Healthcare Data Analyst', llmGenerate })
  const cats = out.categorizedSkills || {}
  assert.ok((cats['Programming & Querying'] || []).includes('SAS'), JSON.stringify(cats))
  assert.ok((cats['Data Engineering & Warehousing'] || []).includes('Data Validation'), JSON.stringify(cats))
  assert.ok((cats['Healthcare Analytics'] || []).includes('HIPAA'), JSON.stringify(cats))
  assert.ok(!(cats['Testing & QA'] || []).includes('Data Validation'), JSON.stringify(cats))
})
check('11d company legal suffix survives location dedupe; separated suffix stripped', () => {
  const out = sanitizeAndValidateResume({
    candidate: { name: 'Sample', contact: { email: 's@example.com' } },
    summary: 'Analyst.', skills: ['SQL'],
    experiences: [
      { role: 'Analyst', company: 'OPTUM INDIA', location: 'India', bullets: [{ text: 'Built SQL reports' }] },
      { role: 'Analyst', company: 'Acme, Chicago', location: 'Chicago', bullets: [{ text: 'Built SQL reports' }] },
    ],
    projects: [], education: [], certifications: [],
  }, [], [])
  const companies = out.sanitizedResume.experiences.map((e) => e.company)
  assert.deepEqual(companies, ['OPTUM INDIA', 'Acme'], JSON.stringify(companies))
})


console.log('== 12. Sahil v2 re-run fixes ==')
check('12a coverageAfter only counts denominator gains (no 75 vs 65 inflation)', () => {
  const before = {
    matchPercent: 55, matchedCount: 11, totalTargetKeywords: 20,
    matchedInExperience: ['SQL'], skillsOnlyUnverified: ['Data Governance', 'SRS', 'RTM'],
    benchmarkSkillsOnly: ['Data Governance'],
    missingFromResume: ['Snowflake', 'Data Visualization'],
  }
  const afterResume = {
    summary: 'Analyst.', skills: ['SQL'],
    experiences: [{ role: 'Analyst', company: 'Acme', bullets: [
      { text: 'Built SQL reports with data governance standards and SRS RTM traceability' },
    ] }],
    projects: [],
  }
  const mp = { sampleSize: 46, totalAnalyzed: 46, jobs: Array.from({ length: 46 }, () => ({})), skills: [
    { name: 'SQL', count: 30, percentage: 65, category: 'Core' },
    { name: 'Data Governance', count: 6, percentage: 13, category: 'Core' },
    { name: 'Snowflake', count: 8, percentage: 17, category: 'Core' },
    { name: 'Data Visualization', count: 6, percentage: 13, category: 'Core' },
  ] }
  const ba = computeBeforeAfterKeywordAlignment({
    beforeResume: afterResume, afterResume, targetRole: 'Analyst',
    marketProfile: mp, beforeAlignment: before, unverifiedSkills: ['Data Visualization'],
  })
  assert.deepEqual(ba.gainedSkills, ['Data Governance'], JSON.stringify(ba.gainedSkills))
  assert.equal(ba.coverageAfterPercent, 60, JSON.stringify(ba))
})
check('12b stripSuggestedMetrics removes bare count, keeps tense, fails closed', () => {
  assert.equal(
    stripSuggestedMetrics('Reviews 25+ provider implementations and tracks defects.', ['25+ provider']),
    'Reviews provider implementations and tracks defects.')
  assert.equal(
    stripSuggestedMetrics('Works with stakeholders across 40+ requirement sessions.', ['40+']),
    'Works with stakeholders across requirement sessions.')
  assert.equal(stripSuggestedMetrics('Reviews 25+ and 25+ more items.', ['25+']), null)
})
check('12c docx service gate: jd missing-set outranks cert/categorizedSkills corpus', () => {
  const gateSrc = fs.readFileSync(new URL('../services/confirmationRecord.js', import.meta.url), 'utf8')
  assert.match(gateSrc, /missingSet\.has/)
  assert.match(gateSrc, /stripSuggestedMetrics/)
  assert.match(docxSrc, /gateBulletsForDocx/)
  assert.match(docxSrc, /blockedWoven/)
})

check('12d dotted-brand casing + null payloads sentinel (Alekya v2)', () => {
  assert.equal(formatSkillTitleCase('React.js 19'), 'React.js 19')
  assert.equal(formatSkillTitleCase('Node.js'), 'Node.js')
  assert.equal(formatSkillTitleCase('D3.js'), 'D3.js')
  assert.equal(formatSkillTitleCase('JSP'), 'JSP')
  assert.equal(formatSkillTitleCase('AJAX'), 'AJAX')
  assert.equal(formatSkillTitleCase('ARIA'), 'ARIA')
  assert.equal(formatSkillTitleCase('pytest'), 'pytest')
  assert.equal(formatSkillTitleCase('WCAG 2.1 AA'), 'WCAG 2.1 AA')
  assert.equal(formatSkillTitleCase('React Router 7.x'), 'React Router 7.x')
  assert.equal(formatSkillTitleCase('Bootstrap 4.x/5.x'), 'Bootstrap 4.x/5.x')
  const { sanitizedResume } = sanitizeAndValidateResume({
    candidate: { name: 'Sample Person', contact: {} },
    experiences: [{ company: 'Acme', role: 'Developer', bullets: [
      { id: 'exp_001_b01', text: 'Drafted unit tests for edge cases such as null payloads and expired tokens.' },
    ] }],
    projects: [], skills: {}, education: [],
  }, [], [])
  const bulletText = JSON.stringify(sanitizedResume.experiences)
  assert.match(bulletText, /null payloads/)
})

console.log(`\n${passed} passed, ${failed} failed (STUB LLM, SAMPLE data)`)
if (failures.length) {
  console.log(failures.join('\n'))
  process.exit(1)
}
