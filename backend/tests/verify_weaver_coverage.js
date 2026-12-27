/**
 * Weaver coverage suite (STUB llmGenerate, canned JSON — Muse stand-in).
 * Run: node backend/tests/verify_weaver_coverage.js
 *
 * No live LLM/OpenRouter call runs. Covers the Haswanth v3 blind-test
 * failure (six confirmed labels never woven): anchored labels must be
 * selected, their anchored bullets sent (experience AND projects, even
 * beyond the first 10 bullets), literal presence verified after
 * assembly, ONE coverage retry for missing anchored labels, and a
 * never-silent missingAnchoredLabels + degraded flag if still missing.
 * Senseless (unanchored) labels are not forced.
 * v10/F: Process Improvement / Data Visualization / Statistics are
 * skills-row labels — evidence declared in wovenSkills, literal
 * words NOT forced into bullets (that read as stuffing); coverage
 * retry mechanics are exercised on Data Modeling instead.
 */
import assert from 'node:assert/strict'
import {
  batchWeaveBulletsWithLLM,
  BULLET_REWRITE_CACHE,
} from '../agents/resume/market/smartKeywordWeaver.js'

let passed = 0
let failed = 0
const failures = []
async function checkAsync(name, fn) {
  BULLET_REWRITE_CACHE.clear()
  try { await fn(); passed += 1; console.log(`  PASS ${name}`) } catch (err) {
    failed += 1; failures.push(`${name}: ${err.message}`); console.log(`  FAIL ${name}: ${err.message}`)
  }
}

const stubResponse = (rewrittenBullets) => ({
  text: JSON.stringify({ rewrittenBullets }),
  provider: 'stub', actualModel: 'stub',
})
const promptInputOf = (params) => {
  const user = params.messages.find((m) => m.role === 'user').content
  return JSON.parse(user.slice(user.indexOf('{')))
}
const tailoredText = (out) => [...(out.tailoredExperiences || []), ...(out.tailoredProjects || [])]
  .flatMap((o) => (o.bullets || []).map((b) => (typeof b === 'string' ? b : b.text || '')))
  .join('\n')

const STATS_BULLET = 'Designed A/B tests and ran t-tests to compare supplier lead times across regions'
const VIZ_BULLET = 'Built dashboards and charts tracking KPI trends for business users each week'
const statsExp = () => [{
  company: 'SampleCorp', role: 'Data Analyst', dates: 'Jan 2021 - Dec 2022',
  bullets: [STATS_BULLET, VIZ_BULLET],
}]

console.log('== weaver coverage (STUB) ==')

const MODEL_BULLET = 'Designed a star schema with dimensional model tables for sales reporting marts'
const modelExp = () => [{
  company: 'SampleCorp', role: 'Data Analyst', dates: 'Jan 2021 - Dec 2022',
  bullets: [MODEL_BULLET, VIZ_BULLET],
}]

await checkAsync('coverage retry: first response omits anchored label, retry adds it literally', async () => {
  const calls = []
  const llmGenerate = async (params) => {
    calls.push(params)
    if (calls.length === 1) {
      // Claims Data Modeling in wovenSkills but the words never land
      // in the bullet — exactly the silent blind-test failure.
      // Statistics/Data Visualization are skills-row labels: no
      // literal bullet words demanded for them.
      return stubResponse([
        { bulletId: 'exp_001_b01', wovenSkills: ['Data Modeling'], rewrittenText: 'Designed a star schema with dimensional tables for sales reporting marts used by finance teams', interviewDefense: {} },
        { bulletId: 'exp_001_b02', wovenSkills: ['Data Visualization'], rewrittenText: 'Designed dashboards and charts tracking KPI trends for business users in weekly reviews', interviewDefense: {} },
      ])
    }
    return stubResponse([
      { bulletId: 'exp_001_b01', wovenSkills: ['Data Modeling'], rewrittenText: 'Owned data modeling for a star schema with dimensional tables serving sales reporting marts', interviewDefense: {} },
    ])
  }
  const out = await batchWeaveBulletsWithLLM({
    experiences: modelExp(), targetSkills: ['Data Modeling', 'Data Visualization'],
    targetRole: 'Data Analyst', llmGenerate,
  })
  assert.equal(calls.length, 2, 'expected primary + one coverage retry')
  assert.equal(calls[1].purpose, 'bullet_batch_weave_coverage_retry')
  const retryInput = promptInputOf(calls[1])
  assert.deepEqual(retryInput.targetSkillsToWeave, ['Data Modeling'], 'retry asks only for the missing label')
  assert.deepEqual(retryInput.bulletsToReengineer.map((b) => b.bulletId), ['exp_001_b01'],
    'retry sends the anchored bullet for the missing label')
  assert.ok(tailoredText(out).includes('data modeling'), 'Data Modeling literally present after retry')
  assert.deepEqual(out.weaveQualityGate.skillsRowLabels, ['Data Visualization'])
  assert.deepEqual(out.weaveQualityGate.missingAnchoredLabels, [])
  assert.equal(out.weaveQualityGate.coverageRetryAttempted, true)
  assert.equal(out.weaveQualityGate.degraded, false)
  assert.deepEqual(out.tailoredProjects, [], 'backward compat: no projects arg -> tailoredProjects []')
})

await checkAsync('coverage retry still omits: missingAnchoredLabels + degraded, never silent', async () => {
  let calls = 0
  const llmGenerate = async () => {
    calls += 1
    return stubResponse([
      { bulletId: 'exp_001_b01', wovenSkills: ['Data Modeling'], rewrittenText: 'Designed a star schema with dimensional tables for sales reporting marts used by finance teams', interviewDefense: {} },
      { bulletId: 'exp_001_b02', wovenSkills: ['Data Visualization'], rewrittenText: 'Designed dashboards and charts tracking KPI trends for business users in weekly reviews', interviewDefense: {} },
    ])
  }
  const out = await batchWeaveBulletsWithLLM({
    experiences: modelExp(), targetSkills: ['Data Modeling', 'Data Visualization'],
    targetRole: 'Data Analyst', llmGenerate,
  })
  assert.equal(calls, 2, 'exactly one retry, no loop')
  assert.deepEqual(out.weaveQualityGate.missingAnchoredLabels, ['Data Modeling'])
  assert.equal(out.weaveQualityGate.degraded, true)
  assert.equal(out.weaveQualityGate.needsAdminReview, true)
})

await checkAsync('project bullets weave: ML/GenAI evidence in projects, no experiences needed', async () => {
  let calls = 0
  const llmGenerate = async (params) => {
    calls += 1
    const input = promptInputOf(params)
    assert.deepEqual(
      input.bulletsToReengineer.map((b) => b.bulletId).sort(),
      ['proj_001_b01', 'proj_002_b01'])
    return stubResponse([
      { bulletId: 'proj_001_b01', wovenSkills: ['Generative AI'], rewrittenText: 'Built Generative AI retrieval with a RAG pipeline, embeddings and FAISS vector search over clinical notes', interviewDefense: {} },
      { bulletId: 'proj_002_b01', wovenSkills: ['Machine Learning'], rewrittenText: 'Applied Machine Learning with regression and classification models in Scikit-learn to rank demand scenarios', interviewDefense: {} },
    ])
  }
  const out = await batchWeaveBulletsWithLLM({
    experiences: [],
    projects: [
      { id: 'proj_001', title: 'RAG-Based Clinical Notes Q&A', bullets: [{ id: 'proj_001_b01', text: 'Set up a RAG pipeline with embeddings and FAISS vector search over de-identified clinical notes' }] },
      { id: 'proj_002', title: 'Demand Prediction', bullets: [{ id: 'proj_002_b01', text: 'Trained regression and classification models in Scikit-learn to rank demand scenarios by predicted impact' }] },
    ],
    targetSkills: ['Machine Learning', 'Generative AI'],
    targetRole: 'Data Analyst', llmGenerate,
  })
  assert.equal(calls, 1)
  assert.ok(out.tailoredProjects[0].bullets[0].text.includes('Generative AI'))
  assert.ok(out.tailoredProjects[1].bullets[0].text.includes('Machine Learning'))
  assert.deepEqual(out.weaveQualityGate.missingAnchoredLabels, [])
  assert.ok(out.interviewLedger.every((l) => l.section === 'projects'))
  assert.deepEqual(out.interviewLedger.map((l) => l.keyword).sort(), ['Generative AI', 'Machine Learning'])
})

await checkAsync('anchored bullet beyond first 10 selected; anchored label not dropped by capacity', async () => {
  const fillers = ['north', 'south', 'east', 'west', 'central', 'harbor', 'inland', 'coastal', 'urban', 'rural', 'metro', 'valley']
    .map((w) => `Coordinated vendor schedules and documented meeting notes for operations team members in the ${w} region`)
  let seenInput = null
  const llmGenerate = async (params) => {
    seenInput = promptInputOf(params)
    return stubResponse([
      { bulletId: 'exp_001_b13', wovenSkills: ['Data Modeling'], rewrittenText: 'Owned data modeling for a star schema with dimensional tables serving sales reporting marts', interviewDefense: {} },
    ])
  }
  const out = await batchWeaveBulletsWithLLM({
    experiences: [{ company: 'SampleCorp', role: 'Data Analyst', dates: 'Jan 2021 - Dec 2022', bullets: [...fillers, MODEL_BULLET] }],
    // 11 unanchored labels ahead of the anchored one: capacity slice
    // must not drop Data Modeling.
    targetSkills: ['Kubernetes', 'Docker', 'Kafka', 'React', 'Angular', 'Vue', 'Terraform', 'Jenkins', 'Redis', 'MongoDB', 'GraphQL', 'Data Modeling'],
    targetRole: 'Data Analyst', llmGenerate,
  })
  assert.ok(seenInput.bulletsToReengineer.some((b) => b.bulletId === 'exp_001_b13'),
    `anchored 13th bullet not sent: ${seenInput.bulletsToReengineer.map((b) => b.bulletId)}`)
  assert.equal(seenInput.targetSkillsToWeave[0], 'Data Modeling', 'anchored label prioritized first')
  assert.ok(tailoredText(out).includes('data modeling'))
  assert.deepEqual(out.weaveQualityGate.missingAnchoredLabels, [])
})

await checkAsync('senseless label not forced: no retry, not in missingAnchoredLabels, weave reverted', async () => {
  let calls = 0
  const llmGenerate = async () => {
    calls += 1
    return stubResponse([
      { bulletId: 'exp_001_b01', wovenSkills: ['Statistics'], rewrittenText: 'Compared supplier lead times before and after policy changes using t-tests across regions to guide sourcing', interviewDefense: {} },
      { bulletId: 'exp_001_b02', wovenSkills: ['HIPAA'], rewrittenText: 'Handled HIPAA vendor schedules and documented meeting notes for operations team members', interviewDefense: {} },
    ])
  }
  const out = await batchWeaveBulletsWithLLM({
    experiences: [{
      company: 'SampleCorp', role: 'Data Analyst', dates: 'Jan 2021 - Dec 2022',
      bullets: [STATS_BULLET, 'Coordinated vendor schedules and documented meeting notes for operations team members'],
    }],
    targetSkills: ['Statistics', 'HIPAA'],
    targetRole: 'Data Analyst', llmGenerate,
  })
  assert.equal(calls, 1, 'unanchored HIPAA must not trigger a coverage retry')
  assert.equal(out.weaveQualityGate.coverageRetryAttempted, false)
  assert.deepEqual(out.weaveQualityGate.missingAnchoredLabels, [])
  assert.ok(!tailoredText(out).includes('HIPAA'), 'senseless weave reverted')
  assert.ok(out.weaveQualityGate.revertedBullets.some((r) => r.bulletId === 'exp_001_b02'))
})

await checkAsync('six blind-test labels all selected and woven (experience + projects)', async () => {
  const six = ['Process Improvement', 'Statistics', 'Data Modeling', 'Data Visualization', 'Machine Learning', 'Generative AI']
  let calls = 0
  // Cooperative stub: weaves every anchoredTargetSkill the weaver
  // assigned to each bullet, literally, into that bullet.
  const llmGenerate = async (params) => {
    calls += 1
    const input = promptInputOf(params)
    assert.deepEqual(
      [...input.anchoredLabelsThatMustAppearLiterally].sort(),
      ['Data Modeling', 'Generative AI', 'Machine Learning'],
      'only non-skills-row labels demanded literally in bullets')
    assert.deepEqual([...input.skillsRowLabelsEvidenceOnly].sort(),
      ['Data Visualization', 'Process Improvement', 'Statistics'])
    const trio = new Set(['Process Improvement', 'Data Visualization', 'Statistics'])
    return stubResponse(input.bulletsToReengineer
      .filter((b) => b.anchoredTargetSkills.length > 0)
      .map((b) => {
        const literal = b.anchoredTargetSkills.filter((s) => !trio.has(s))
        return {
          bulletId: b.bulletId,
          wovenSkills: b.anchoredTargetSkills,
          rewrittenText: literal.length
            ? `Owned ${literal.join(' and ').toLowerCase()} delivery where I ${b.currentText.charAt(0).toLowerCase()}${b.currentText.slice(1).replace(/\.$/, '')}`
            : `For the weekly operations review, ${b.currentText.charAt(0).toLowerCase()}${b.currentText.slice(1).replace(/\.$/, '')}`,
          interviewDefense: {},
        }
      }))
  }
  const out = await batchWeaveBulletsWithLLM({
    experiences: [{
      company: 'SampleCorp', role: 'Data Analyst', dates: 'Jan 2021 - Dec 2022',
      bullets: [
        'Automated weekly manual reporting workflows, reducing manual effort for the operations team',
        STATS_BULLET,
        'Designed a star schema with dimensional model tables for sales reporting marts',
        VIZ_BULLET,
      ],
    }],
    projects: [
      { id: 'proj_001', title: 'Clinical Notes Q&A', bullets: [{ id: 'proj_001_b01', text: 'Set up a RAG pipeline with embeddings and FAISS vector search over de-identified clinical notes' }] },
      { id: 'proj_002', title: 'Demand Prediction', bullets: [{ id: 'proj_002_b01', text: 'Trained regression and classification models in Scikit-learn to rank demand scenarios by predicted impact' }] },
    ],
    targetSkills: six,
    targetRole: 'Data Analyst', llmGenerate,
  })
  assert.equal(calls, 1, 'cooperative primary weave needs no retry')
  for (const label of ['Data Modeling', 'Machine Learning', 'Generative AI']) {
    assert.ok(tailoredText(out).toLowerCase().includes(label.toLowerCase()),
      `${label} not literally in tailored text`)
  }
  assert.deepEqual([...out.weaveQualityGate.skillsRowLabels].sort(),
    ['Data Visualization', 'Process Improvement', 'Statistics'])
  assert.deepEqual(out.weaveQualityGate.missingAnchoredLabels, [])
  assert.deepEqual([...out.weaveQualityGate.anchoredTargetLabels].sort(), [...six].sort())
})

await checkAsync('model down: one retry, then unwoven + degraded + missing anchored listed', async () => {
  let calls = 0
  const out = await batchWeaveBulletsWithLLM({
    experiences: modelExp(), targetSkills: ['Data Modeling'],
    targetRole: 'Data Analyst',
    llmGenerate: async () => { calls += 1; throw new Error('provider down (STUB)') },
  })
  assert.equal(calls, 2, 'primary + exactly one coverage retry')
  assert.equal(out.tailoredExperiences[0].bullets[0], MODEL_BULLET, 'original preserved')
  assert.equal(out.totalKeywordsWoven, 0)
  assert.equal(out.weaveQualityGate.degraded, true)
  assert.equal(out.weaveQualityGate.needsAdminReview, true)
  assert.deepEqual(out.weaveQualityGate.missingAnchoredLabels, ['Data Modeling'])
})

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) {
  console.error(failures.join('\n'))
  process.exit(1)
}
