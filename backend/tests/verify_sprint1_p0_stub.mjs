/**
 * Sprint 1 — Core Resume P0 Fixes Verification (STUB / LOCAL ONLY — ₹0, zero paid API calls).
 * Proves:
 *  a) Global retry budget NEVER exceeds maxWriterCalls=3 across all lanes.
 *  b) Clean resume triggers 0 extra retry calls AND skips summary_best_of_2 / reader_critic.
 *  c) Admin DOCX download path has 0 LLM weave calls and reads canonical shippedResume.
 *  d) Post-summary wall mutation count = 0 and shippedResume is Object.freeze'd.
 *  e) Loose 2-word adjacency weave is REJECTED; jdWeaveFallback clause stapling = 0.
 *  f) Single-asterisk markdown leaks (*25 hours per month*, *40% relative*) stripped; math preserved.
 *  g) reportMetrics, prepDocGenerator, adminUpdatedResume read canonical shippedResume directly.
 * Run: node backend/tests/verify_sprint1_p0_stub.mjs
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { stripMarkdownLeak, hasMarkdownLeak } from '../utils/markdownGuard.js'
import { scoreAnchorEvidence } from '../agents/resume/validation/rewriteGuards.js'
import { applyJdWeaveFallback } from '../agents/resume/bulletEngine/jdWeaveFallback.js'
import { buildShippedResume } from '../utils/canonicalShippedSchema.js'
import { buildAdminUpdatedResume } from '../utils/adminUpdatedResume.js'
import { runQualityLanes } from '../agents/resume/validation/qualityLanes.js'
import { resolveBulletRewrites } from '../../src/lib/reportMetrics.js'
import { matchVerifiedTechResources } from '../services/prepDocGenerator.js'
import { runFullResumeRewritePass } from '../agents/resume/synthesis/fullResumeRewrite.js'
import { createHostileStub } from './hostile_stub_28dec/hostileWriterStub.mjs'

let pass = 0
const ok = (name, fn) => { fn(); pass++; console.log(`PASS ${name}`) }
const oka = async (name, fn) => { await fn(); pass++; console.log(`PASS ${name}`) }

// (a) Global retry budget NEVER exceeds maxWriterCalls=3 even under hostile faults
await oka('Sprint 1 #1a: globalRetryBudget.used <= 3 across all lanes under hostile writer', async () => {
  const stub = createHostileStub()
  const canon = {
    candidate: { name: 'Test Candidate', email: 't@example.com' },
    headline: 'Data Analyst',
    summary: 'Data Analyst with 3+ years building SQL ETL pipelines.',
    skills: ['SQL', 'Python', 'Power BI', 'ETL', 'Excel', 'DAX'],
    experiences: [{
      company: 'Acme Analytics', role: 'Data Analyst', dates: 'Jan 2023 - Present', isCurrent: true,
      bullets: [
        'Build SQL ETL pipelines processing 400K+ monthly claims records with Python checks.',
        'Maintain Power BI dashboards tracking 18 KPIs across weekly operations reviews.',
        'Automate recurring Excel reporting packs saving roughly 10 analyst hours weekly.',
      ],
    }],
    projects: [], certifications: [], education: [],
  }
  const res = await runFullResumeRewritePass({
    canonicalResume: canon,
    targetRole: 'Data Analyst',
    detectedDomain: 'healthcare analytics',
    verifiedYoe: '3+ years',
    missingSkillsEvidence: [{ skill: 'Golang', tier: 'Core', count: 12, totalJds: 20 }],
    llmGenerate: async (req) => {
      const r = stub.respond({ model: req.model || 'openai/gpt-oss-120b', messages: req.messages || [] })
      return { provider: 'openrouter', actualModel: r.model, text: r.choices[0].message.content }
    },
  })
  const budget = res?.qualityGate?.globalRetryBudget
  assert.ok(budget, 'globalRetryBudget must be stamped on qualityGate')
  assert.ok(budget.used <= 3, `globalRetryBudget.used=${budget.used} exceeded 3`)
  assert.equal(budget.max, 3)
  assert.equal(res?.qualityGate?.postSummaryWallMutations, 0)
  assert.equal(Object.isFrozen(res?.shippedResume), true, 'shippedResume must be frozen')
})

// (b) Clean resume skips summary_best_of_2 and reader_critic (0 extra calls)
await oka('Sprint 1 #1b: clean resume skips summary_best_of_2 and reader_critic in qualityLanes', async () => {
  const called = []
  const resume = {
    name: 'Test Candidate',
    headline: 'Full Stack Developer',
    contact: { email: 't@example.com' },
    summary: 'Full Stack Developer with 3 years in software engineering building React and TypeScript customer portals serving 25K+ monthly users over REST APIs. Maintains Node.js and PostgreSQL services handling 1,200 requests per minute, with Docker and AWS deployments for engineering teams.',
    roles: [{
      company: 'Northwind Web', title: 'Full Stack Developer', dates: 'Jan 2023 - Present',
      bullets: [
        'Build React and TypeScript customer portal screens serving 25K+ monthly users with REST APIs.',
        'Maintain Node.js and PostgreSQL services handling 1,200 requests per minute during peak traffic.',
        'Support Docker container deployments and AWS releases for 4 engineering teams.',
      ],
    }],
    projects: [],
    skillsLines: [{ category: 'Core Stack', names: ['React', 'TypeScript', 'Node.js', 'PostgreSQL', 'Docker', 'AWS', 'REST APIs'] }],
    education: [],
    certifications: [],
  }
  const lane = await runQualityLanes(resume, {
    domainLabel: 'software engineering',
    claimableYears: 3,
    llmGenerate: async ({ purpose }) => {
      called.push(purpose)
      return { text: '{}' }
    },
  })
  assert.ok(!called.includes('summary_best_of_2'), `summary_best_of_2 should be skipped on clean resume, got ${JSON.stringify(called)}`)
  assert.ok(!called.includes('reader_critic'), `reader_critic should be skipped on clean resume, got ${JSON.stringify(called)}`)
  assert.equal(lane.writerCalls, 0)
})

// (c) Admin DOCX download has ZERO LLM weave calls
ok('Sprint 1 #3c: assessmentController.js downloadAtsResumeDocx kills fresh LLM weave call', () => {
  const src = fs.readFileSync('backend/controllers/assessmentController.js', 'utf8')
  const start = src.indexOf('export const downloadAtsResumeDocx')
  const end = src.indexOf('export const ', start + 30)
  const fnBody = src.slice(start, end > start ? end : src.length)
  assert.ok(!/await\s+batchWeaveBulletsWithLLM\s*\(/.test(fnBody), 'downloadAtsResumeDocx MUST NOT call batchWeaveBulletsWithLLM')
  assert.match(fnBody, /shippedCanonical/)
})

// (d) Canonical bypasses dead in reportMetrics, prepDocGenerator, adminUpdatedResume
ok('Sprint 1 #3a/b/d: reportMetrics, prepDocGenerator, adminUpdatedResume read canonical shippedResume', () => {
  const canonicalBullet = {
    bulletId: 'exp_0_b0',
    schemaVersion: 'shipped-v1',
    original: 'Old bullet.',
    rewritten: 'Canonical shipped bullet text with 15 KPIs.',
    addedMetrics: ['15 KPIs'],
    addedKeywords: ['SQL'],
  }
  const repBullets = resolveBulletRewrites({
    shippedReport: { bullets: [canonicalBullet] },
    bulletAudit: [{ bulletId: 'exp_0_b0', original: 'Old bullet.', rewritten: 'STALE LEGACY TEXT' }],
  })
  assert.equal(repBullets.length, 1)
  assert.equal(repBullets[0].rewritten, 'Canonical shipped bullet text with 15 KPIs.')

  const matchedDocs = matchVerifiedTechResources({}, {
    skillsWall: { Data: ['Snowflake'] },
    summary: 'Canonical summary',
    bullets: [{ rewritten: 'Canonical PostgreSQL pipeline work' }],
  }, [{ rewritten: 'Docker LEGACY_SHOULD_NOT_WIN' }])
  assert.ok(matchedDocs.some((d) => /postgres/i.test(d.title || d.label || d.url || '')))
  assert.ok(!matchedDocs.some((d) => /docker/i.test(d.title || d.label || d.url || '')))

  const preview = buildAdminUpdatedResume({
    canonical: { experiences: [{ company: 'Co', bullets: [{ id: 'exp_0_b0', text: 'Old bullet.' }] }] },
    rewrites: [canonicalBullet],
  })
  assert.equal(preview.experiences[0].bullets[0].rewritten, 'Canonical shipped bullet text with 15 KPIs.')
})

// (e) Loose 2-word adjacency rejected; jdWeaveFallback clause stapling = 0
ok('Sprint 1 #4: weak 2-word adjacency rejected & jdWeaveFallback does 0 clause stapling', () => {
  const res = scoreAnchorEvidence({
    skill: 'Analytics Suite',
    groups: [
      ['analytics', 'dashboard', 'chart', 'report'],
      ['reporting', 'dashboard', 'chart'],
      ['bi', 'dashboard', 'chart'],
    ],
    hit: (term) => term === 'dashboard' || term === 'chart',
  })
  assert.ok(res.score < 2, `weak adjacency alone must score < 2, got ${res.score}`)

  const bullets = [{
    bulletId: 'exp_0_b0',
    original: 'Built SQL ETL pipelines and dashboards for operations.',
    rewritten: 'Built SQL ETL pipelines and dashboards for operations.',
    addedKeywords: [],
  }]
  const fb = applyJdWeaveFallback(bullets, {
    plans: [{ skill: 'data pipelines', lane: 'weave_anchor', anchorBulletId: 'exp_0_b0' }],
  })
  assert.equal(fb.woven.length, 0, 'clause stapling MUST be disabled (0 code-stapled weaves)')
  assert.ok(!/applying data pipelines|built into the|as part of this work/i.test(fb.bullets[0].rewritten))
  assert.ok(fb.skipped.some((s) => s.reason === 'clause_stapling_disabled_wall_only'))
})

// (f) Single-asterisk markdown leaks caught/stripped while arithmetic survives
ok('Sprint 1 #5: single-asterisk markdown leaks stripped (*25 hours per month*, *40% relative*)', () => {
  const leak1 = 'Saved *25 hours per month* in manual reporting.'
  const leak2 = 'Cut runtime by *40% relative* to baseline.'
  const leak3 = 'Built * Power BI* dashboards with *SQL* queries.'
  assert.equal(hasMarkdownLeak(leak1), true)
  assert.equal(hasMarkdownLeak(leak2), true)
  assert.equal(stripMarkdownLeak(leak1), 'Saved 25 hours per month in manual reporting.')
  assert.equal(stripMarkdownLeak(leak2), 'Cut runtime by 40% relative to baseline.')
  assert.equal(stripMarkdownLeak(leak3), 'Built Power BI dashboards with SQL queries.')
  assert.equal(stripMarkdownLeak('Calculated 5 * 3 = 15 and a*b ratios.'), 'Calculated 5 * 3 = 15 and a*b ratios.')
})

console.log(`SPRINT1_P0_STUB ${pass}/${pass} PASS (STUB / LOCAL ONLY — ₹0)`)
