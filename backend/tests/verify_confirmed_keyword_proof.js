/**
 * Confirmed-keyword wiring PROOF (22 Dec 2026, Aditya: "confirmedKeyword-
 * BulletIds wala raasta KHOLO"). Local only, no push, no DB, no LLM.
 *
 * Chaaron asal candidate (resume-testing-team-v2 canonical) ko unke naye
 * JD bucket ke top-20 par naapta hai: PEHLE original resume text ki
 * literal coverage (bucket ke apne skillDefinitions regex, rawCount ke
 * saath), BAAD mein confirmed label weave ke baad ke DOCX text ki wahi
 * coverage, same denominator (20). Label weave hand-written hai, asal
 * bullet evidence par, koi naya number/skill invent nahi — ye test
 * writer (GPT-OSS) ko nahi, wiring ko sabit karta hai:
 *   admin confirm ids -> classifyConfirmations -> gateBulletsForDocx
 *   -> buildAtsTailoredDocx (ya partial repo mein wahi gate+sanitize
 *      pipeline + python DOCX renderer) -> DOCX text mein label.
 * Senseless/invented weave confirm ke baad bhi block rehna chahiye —
 * negative controls neeche hain.
 *
 * Sahil ka asal healthcare bucket naye scrape mein hai hi nahi; uska
 * number data-analyst::6-8 PROXY par hai, match ka daava nahi.
 * Alekya/Sahil ke label (Leadership / Communication / Collaboration)
 * bucket ke genericTerms mein hain, top-20 mein nahi — unka top-20
 * number isiliye nahi badhega, generic gain alag se dikhaya hai.
 * Literal regex ke artifact bhi imaandaari se padho: Sanjana ka R gain
 * rendered skills list ke "R, SAS" comma pattern se hai, Haswanth ka
 * Root Cause gain aadha hyphen-regex ki galti sudharna hai, aur JS
 * renderer mein category heading ("AI & Machine Learning Systems")
 * ML literal hit bana deti hai — ye weave gain nahi hain.
 *
 * Run: node backend/tests/verify_confirmed_keyword_proof.js
 * Data paths: PROOF_WORKSPACE env ya repo ke upar wala workspace.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import {
  classifyConfirmations,
  buildConfirmationRecords,
  gateBulletsForDocx,
  normalizeSkillKey,
  stripSkillPhrase,
  isMarkedInProgress,
} from '../services/confirmationRecord.js'
import { sanitizeAndValidateResume } from '../services/resumeValidator.js'
import { skillSense } from '../agents/resume/bulletEngine/anchorScore.js'
import { checkRewrite } from '../agents/resume/validation/rewriteGuards.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const workspaceCandidates = [
  process.env.PROOF_WORKSPACE,
  path.resolve(here, '../../../..'),
  path.resolve(here, '../../..'),
  '/home/hatch/workspace',
].filter(Boolean)
const WS = workspaceCandidates.find((w) =>
  fs.existsSync(path.join(w, 'resume-testing-team-v2/haswanth/01-canonical.json')) &&
  fs.existsSync(path.join(w, 'jd-fresh-scrape/new-version-dasc-topup/data-analyst__supply-chain__3-5.json')))
if (!WS) {
  console.log('SKIP proof: canonical/bucket data workspace mein nahi mila (PROOF_WORKSPACE set karo)')
  process.exit(0)
}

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

// ---------- bucket literal coverage (bucket ka apna regex) ----------
function bucketRegexHit(definition, text) {
  if (!definition) return false
  const [main, caseSensitive] = String(definition).split(' OR case-sensitive ')
  if (main && new RegExp(main, 'i').test(text)) return true
  if (caseSensitive && new RegExp(caseSensitive).test(text)) return true
  return false
}
function coverage(topSkills, definitions, text) {
  const hits = []
  const misses = []
  for (const s of topSkills) {
    ;(bucketRegexHit(definitions[s.skill], text) ? hits : misses).push(s)
  }
  return { hits, misses, count: hits.length }
}
function canonicalText(c) {
  const parts = [c.headline || '', typeof c.summary === 'string' ? c.summary : (c.summary?.text || '')]
  parts.push(...(c.skills || []).map((s) => (typeof s === 'string' ? s : s?.name || '')))
  for (const sec of ['experiences', 'projects']) {
    for (const item of c[sec] || []) {
      parts.push(item.company || item.title || '', item.role || item.techStack || '')
      parts.push(...(item.bullets || []).map((b) => (typeof b === 'string' ? b : b?.text || '')))
    }
  }
  parts.push(...(c.certifications || []).map((x) => (typeof x === 'string' ? x : x?.name || '')))
  parts.push(...(c.education || []).map((x) => `${x.degree || ''} ${x.school || ''}`))
  return parts.filter(Boolean).join('\n')
}
function bulletMap(c) {
  const map = new Map()
  for (const sec of ['experiences', 'projects']) {
    for (const item of c[sec] || []) {
      for (const b of item.bullets || []) {
        if (b && typeof b === 'object' && b.id) map.set(b.id, b.text || '')
      }
    }
  }
  return map
}

// ---------- DOCX text: asal JS renderer, warna wahi pipeline + python ----------
function docxBufferToText(buffer) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'proof-docx-'))
  const file = path.join(tmp, 'resume.docx')
  fs.writeFileSync(file, buffer)
  const py = spawnSync('python3', ['-c', `
import zipfile, re, sys
xml = zipfile.ZipFile(sys.argv[1]).read('word/document.xml').decode('utf-8')
xml = re.sub(r'</w:p>', '\\n', xml)
print(re.sub(r'<[^>]+>', ' ', xml))
`, file], { encoding: 'utf8' })
  fs.rmSync(tmp, { recursive: true, force: true })
  if (py.status !== 0) throw new Error(`docx text extract failed: ${py.stderr}`)
  return py.stdout
}

async function buildDocxText({ workingCanonical, originalCanonical, bulletAudit, jdKeywords, confirmedIds }) {
  // Pehle asal buildAtsTailoredDocx (poora repo + docx package ho to).
  try {
    const { buildAtsTailoredDocx } = await import('../services/docxResumeService.js')
    const built = await buildAtsTailoredDocx(
      JSON.parse(JSON.stringify(workingCanonical)), bulletAudit, jdKeywords, {
        confirmedKeywordBulletIds: confirmedIds,
        originalCanonicalResume: originalCanonical,
      })
    return { text: docxBufferToText(built.buffer), lane: 'buildAtsTailoredDocx (JS renderer)', gate: built.confirmationGate }
  } catch (err) {
    if (err?.code !== 'ERR_MODULE_NOT_FOUND') throw err
  }
  // Partial repo: docx package / pageFit.js absent hai. Wahi gate +
  // blocked-strip + sanitize pipeline chalao jo docxResumeService
  // render se pehle chalata hai, phir repo ke python DOCX renderer se
  // asal .docx bana ke text nikalo.
  const gate = gateBulletsForDocx(bulletAudit, {
    jdKeywords,
    canonicalResume: workingCanonical,
    workingCanonicalResume: workingCanonical,
    originalCanonicalResume: originalCanonical,
    confirmedKeywordBulletIds: confirmedIds,
  })
  let canonicalForDocx = JSON.parse(JSON.stringify(workingCanonical))
  const blocked = new Set(gate.blockedWovenSkills || [])
  if (blocked.size > 0) {
    const entryBlocked = (entry) => {
      const name = String(typeof entry === 'string' ? entry : (entry?.name || entry?.skill || ''))
      if (!name || isMarkedInProgress(name)) return false
      const key = normalizeSkillKey(name.replace(/\s*\([^)]*\)\s*$/, ''))
      return blocked.has(key) || [...blocked].some((kw) => normalizeSkillKey(name).includes(kw))
    }
    if (Array.isArray(canonicalForDocx.skills)) {
      canonicalForDocx.skills = canonicalForDocx.skills.filter((e) => !entryBlocked(e))
    }
    const stripText = (t) => [...blocked].reduce((out, kw) => stripSkillPhrase(out, kw), String(t || ''))
    if (typeof canonicalForDocx.summary === 'string') canonicalForDocx.summary = stripText(canonicalForDocx.summary)
    if (canonicalForDocx.summary?.text) canonicalForDocx.summary.text = stripText(canonicalForDocx.summary.text)
    if (canonicalForDocx.headline) canonicalForDocx.headline = stripText(canonicalForDocx.headline)
    for (const sec of ['experiences', 'projects']) {
      for (const item of canonicalForDocx[sec] || []) {
        if (Array.isArray(item.bullets)) {
          item.bullets = item.bullets.map((b) =>
            (typeof b === 'string' ? stripText(b) : { ...b, text: stripText(b?.text || '') }))
        }
      }
    }
  }
  const { sanitizedResume } = sanitizeAndValidateResume(canonicalForDocx, gate.gatedBullets, jdKeywords)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'proof-py-'))
  try {
    const inPath = path.join(tmp, 'resume.json')
    const outPath = path.join(tmp, 'resume.docx')
    fs.writeFileSync(inPath, JSON.stringify(sanitizedResume))
    const script = path.resolve(here, '../services/pythonDocxGenerator.py')
    const py = spawnSync('python3', [script, inPath, outPath], { encoding: 'utf8' })
    if (py.status === 0 && fs.existsSync(outPath)) {
      return {
        text: docxBufferToText(fs.readFileSync(outPath)),
        lane: 'gate+sanitize pipeline + pythonDocxGenerator (partial repo: JS docx package absent)',
        gate,
        sanitizedResume,
      }
    }
    const strings = []
    const walk = (v) => {
      if (typeof v === 'string') strings.push(v)
      else if (Array.isArray(v)) v.forEach(walk)
      else if (v && typeof v === 'object') Object.values(v).forEach(walk)
    }
    walk(sanitizedResume)
    return { text: strings.join('\n'), lane: 'gate+sanitize pipeline text (python renderer unavailable)', gate, sanitizedResume }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

// ---------- chaaron candidate: bucket + confirmed label weave ----------
const CANDIDATES = [
  {
    key: 'haswanth',
    bucketFile: 'jd-fresh-scrape/new-version-dasc-topup/data-analyst__supply-chain__3-5.json',
    note: '35 JD topup bucket (pure 8/35) — demand disha hai, pakki baat nahi',
    weaves: [
      ['exp_001_b02', ['Process Improvement'], 'Automate weekly supply-chain reporting (Python, SQL, Airflow), freeing about 15 analyst hours a week.'],
      ['exp_001_b06', ['Statistics'], 'Compare on-time delivery before and after supplier lead-time policy changes using t-tests in Python (SciPy); after one change, delivery improved by 8%.'],
      ['exp_001_b03', ['Data Modeling'], 'Own data modeling for a Snowflake star schema built with dbt from 6+ source systems, including ERP and inventory extracts. Reconciliation and data quality tests cut data discrepancies by 40%.'],
      ['exp_001_b05', ['Data Visualization'], 'Build Power BI dashboards around planning-stakeholder requirements: 15+ inventory, forecast and delivery KPIs for 40+ users, cutting routine ad hoc requests by about a third.'],
      ['proj_002_b01', ['Machine Learning'], 'Trained machine learning regression and classification models in Scikit-learn to rank demand scenarios by predicted impact.'],
      ['proj_001_b01', ['Generative AI'], 'Set up a generative AI RAG pipeline (text chunking, embeddings, FAISS vector search) to answer questions over de-identified MIMIC-III clinical notes.'],
      ['exp_001_b07', ['Root Cause Analysis'], 'Run UAT and root cause analysis on reporting issues, tracing 30+ data anomalies back to source errors. Document data definitions and track work in JIRA during Agile sprints to keep post-release defects down.'],
    ],
  },
  {
    key: 'sanjana',
    bucketFile: 'jd-fresh-scrape/new-version-final/data-analyst__3-5.json',
    note: 'general DA bucket; healthcare DA bucket exist nahi karta',
    weaves: [
      ['exp_003_b08', ['Process Improvement'], 'Automated dashboard and KPI tracking, contributing to a 15% improvement in process efficiency.'],
    ],
  },
  {
    key: 'alekya',
    bucketFile: 'jd-fresh-scrape/new-version-final/software-engineer__6-8.json',
    note: 'Leadership genericTerms mein hai (37/100), top-20 mein nahi',
    genericLabels: ['Leadership'],
    weaves: [
      ['exp_001_b04', ['Leadership'], 'Leading Bootstrap 4.x to 5.x migration of shared UI components across enterprise HR modules — leadership that removed jQuery-dependent plugins, adopted utility-first classes, and updated themes and breakpoints to improve cross-browser consistency and reduce technical debt before the CMS cutover.'],
    ],
  },
  {
    key: 'sahil',
    bucketFile: 'jd-fresh-scrape/new-version-final/data-analyst__6-8.json',
    note: 'PROXY bucket — asal healthcare BA/consultant bucket hai hi nahi, match daava nahi',
    genericLabels: ['Communication', 'Collaboration'],
    weaves: [
      ['exp_001_b09', ['Communication', 'Collaboration'], 'Worked with claims, provider-network, operations, and IT stakeholders — stakeholder communication and collaboration across business and technical teams — to clarify requirements, document business rules and process gaps, and agree on corrective actions.'],
    ],
  },
]

const results = []
for (const cand of CANDIDATES) {
  const canonical = JSON.parse(fs.readFileSync(
    path.join(WS, `resume-testing-team-v2/${cand.key}/01-canonical.json`), 'utf8'))
  const bucket = JSON.parse(fs.readFileSync(path.join(WS, cand.bucketFile), 'utf8'))
  const mp = bucket.marketProfile
  const top20 = mp.topSkills.slice(0, 20)
  const definitions = mp.skillDefinitions
  const originals = bulletMap(canonical)

  const bulletAudit = cand.weaves.map(([bulletId, skills, rewrittenText]) => ({
    bulletId,
    original: originals.get(bulletId) || '',
    rewrittenText,
    addedKeywords: skills,
    addedMetrics: [],
  }))
  const confirmedIds = bulletAudit.map((b) => b.bulletId)
  const jdKeywords = [
    ...top20.map((s) => ({ keyword: s.skill, count: s.rawCount })),
    ...(cand.genericLabels || []).map((skill) => ({
      skill,
      keyword: skill,
      count: (mp.genericTerms.find((g) => g.skill === skill) || {}).rawCount || 0,
    })),
  ]

  // Controller jaisa working canonical: bullet text pehle se upgraded.
  const workingCanonical = JSON.parse(JSON.stringify(canonical))
  const rewriteById = new Map(bulletAudit.map((b) => [b.bulletId, b.rewrittenText]))
  for (const sec of ['experiences', 'projects']) {
    for (const item of workingCanonical[sec] || []) {
      item.bullets = (item.bullets || []).map((b) =>
        (b && typeof b === 'object' && rewriteById.has(b.id) ? { ...b, text: rewriteById.get(b.id) } : b))
    }
  }

  const beforeText = canonicalText(canonical)
  const before = coverage(top20, definitions, beforeText)
  const genericBefore = (cand.genericLabels || []).map((skill) => ({
    skill,
    rawCount: (mp.genericTerms.find((g) => g.skill === skill) || {}).rawCount,
    hit: bucketRegexHit(definitions[skill], beforeText),
  }))

  console.log(`\n== ${cand.key} vs ${bucket.bucketKey} (${bucket.jobCount} JD) — ${cand.note}`)
  console.log(`   PEHLE literal top-20: ${before.count}/20; miss: ${before.misses.map((s) => `${s.skill} ${s.rawCount}/${bucket.jobCount}`).join(', ')}`)

  check(`${cand.key}: har weave ka original asal canonical bullet hai, anchor sense hai`, () => {
    for (const b of bulletAudit) {
      assert.ok(b.original.length > 20, `${b.bulletId} original canonical mein nahi mila`)
      for (const skill of b.addedKeywords) {
        const sense = skillSense(skill, b.original)
        assert.ok(sense.sense, `${skill} @ ${b.bulletId} sense nahi: ${JSON.stringify(sense)}`)
        // v10/F: skills-row trio literal bullet mein nahi, skills
        // row mein aata hai; baaki labels literal.
        const trio = ['Process Improvement', 'Data Visualization', 'Statistics']
        assert.ok(trio.includes(skill) ||
          b.rewrittenText.toLowerCase().includes(skill.toLowerCase()),
          `${skill} rewrite mein literal nahi hai`)
      }
    }
  })

  check(`${cand.key}: weaver validation (checkRewrite) label weave ko skill_no_sense nahi bolta`, () => {
    for (const b of bulletAudit) {
      const { issues } = checkRewrite({
        bullets: [{
          bulletId: b.bulletId, section: 'experience', original: b.original,
          rewritten: b.rewrittenText, isNewAdded: false, addedMetrics: [],
          addedKeywords: b.addedKeywords, metricStatus: 'none',
        }],
      })
      const noSense = issues.filter((i) => i.type === 'skill_no_sense')
      assert.deepEqual(noSense, [], `${b.bulletId}: ${JSON.stringify(noSense)}`)
    }
  })

  const classifyOpts = {
    bulletAudit,
    jdKeywords,
    canonicalResume: canonical,
    workingCanonicalResume: workingCanonical,
    originalCanonicalResume: canonical,
    confirmedKeywordBulletIds: confirmedIds,
  }
  check(`${cand.key}: admin confirm ids -> classify defaultAllowed + admin record, blocked nahi`, () => {
    const c = classifyConfirmations(classifyOpts)
    for (const b of bulletAudit) {
      for (const skill of b.addedKeywords) {
        assert.ok(
          c.defaultAllowed.some((d) => d.kind === 'keyword' && (d.skills || []).includes(skill)),
          `${skill} defaultAllowed mein nahi`)
        assert.ok(
          !c.blockedSenseless.some((d) => (d.skills || []).includes(skill)),
          `${skill} blockedSenseless mein hai`)
        assert.ok(
          c.prepDocEntries.some((e) => e.skill === skill && e.status === 'default_allowed_disclosed'),
          `${skill} prep-doc disclosure mein nahi`)
      }
    }
    const records = buildConfirmationRecords({ ...classifyOpts, confirmedBy: 'admin' })
    for (const b of bulletAudit) {
      const rec = records.find((r) => r.kind === 'keyword' && r.bulletId === b.bulletId)
      assert.ok(rec && rec.confirmedBy === 'admin' && rec.source === 'bullet_id',
        `${b.bulletId} admin confirmation record nahi bana: ${JSON.stringify(rec)}`)
    }
  })

  await checkAsync(`${cand.key}: DOCX text mein woven label asal mein aata hai, coverage naapi gayi`, async () => {
    const { text, lane } = await buildDocxText({
      workingCanonical, originalCanonical: canonical, bulletAudit, jdKeywords, confirmedIds,
    })
    const after = coverage(top20, definitions, text)
    const genericAfter = (cand.genericLabels || []).map((skill) => ({
      skill,
      rawCount: (mp.genericTerms.find((g) => g.skill === skill) || {}).rawCount,
      hit: bucketRegexHit(definitions[skill], text),
    }))
    const gained = after.hits.filter((s) => !before.hits.some((h) => h.skill === s.skill))
    const lost = before.hits.filter((s) => !after.hits.some((h) => h.skill === s.skill))
    console.log(`   BAAD literal top-20: ${after.count}/20 via ${lane}`)
    console.log(`   gained: ${gained.map((s) => `${s.skill} ${s.rawCount}/${bucket.jobCount}`).join(', ') || 'koi nahi'}` +
      `; lost: ${lost.map((s) => `${s.skill} ${s.rawCount}/${bucket.jobCount}`).join(', ') || 'koi nahi'}` +
      `; ab bhi miss: ${after.misses.map((s) => `${s.skill} ${s.rawCount}/${bucket.jobCount}`).join(', ')}`)
    if (genericAfter.length) {
      console.log(`   generic: ${genericAfter.map((g, i) =>
        `${g.skill} ${g.rawCount}/${bucket.jobCount} ${genericBefore[i].hit ? 'hit' : 'miss'} -> ${g.hit ? 'hit' : 'miss'}`).join('; ')}`)
    }
    results.push({
      candidate: cand.key, bucket: bucket.bucketKey, jobCount: bucket.jobCount,
      before: before.count, after: after.count, gained, lost, lane,
      genericBefore, genericAfter, note: cand.note,
    })
    for (const b of bulletAudit) {
      for (const skill of b.addedKeywords) {
        assert.ok(text.toLowerCase().includes(skill.toLowerCase()),
          `${skill} DOCX text mein nahi aaya`)
      }
    }
    // Top-20 label weave se coverage girni nahi chahiye; generic-label
    // candidate ka top-20 wahi reh sakta hai (label top-20 mein nahi).
    const top20Labels = bulletAudit.flatMap((b) => b.addedKeywords)
      .filter((s) => top20.some((t) => t.skill === s))
    if (top20Labels.length > 0) {
      assert.ok(after.count > before.count,
        `top-20 label weave ke baad bhi coverage nahi badhi: ${before.count} -> ${after.count}`)
    }
  })
}

// ---------- negative controls: senseless/invented confirm se bhi band ----------
console.log('\n== negative controls (confirm ke baad bhi block)')
const NEGATIVES = [
  ['haswanth', 'exp_001_b02', 'SAP', 'Automate weekly supply chain reporting with Python, SQL and Airflow in SAP, freeing up about 15 analyst hours a week.'],
  ['haswanth', 'exp_001_b02', 'HIPAA', 'Automate weekly supply chain reporting with Python, SQL and Airflow under HIPAA rules, freeing up about 15 analyst hours a week.'],
  ['alekya', 'exp_001_b05', 'Go', 'Building and testing Highcharts visualizations in Go for pay and retirement dashboards, giving employees a clearer breakdown of compensation and benefits.'],
  ['alekya', 'exp_001_b04', 'Mentoring', 'Leading Bootstrap 4.x to 5.x migration of shared UI components across enterprise HR modules through mentoring, removing jQuery-dependent plugins and reducing technical debt before the CMS cutover.'],
  ['sanjana', 'exp_001_b03', 'Machine Learning', 'Develop Power BI (DAX, Power Query) and Tableau machine learning dashboards to monitor KPIs, utilization patterns, total cost of care, PMPM, and HEDIS quality measures.'],
  ['sahil', 'exp_001_b09', 'dbt', 'Worked with claims, provider-network, operations, and IT stakeholders using dbt to clarify requirements, document business rules and process gaps, and agree on corrective actions.'],
]
for (const [candKey, bulletId, skill, rewrittenText] of NEGATIVES) {
  const canonical = JSON.parse(fs.readFileSync(
    path.join(WS, `resume-testing-team-v2/${candKey}/01-canonical.json`), 'utf8'))
  const original = bulletMap(canonical).get(bulletId) || ''
  check(`${candKey}: invented ${skill} confirm id ke baad bhi gate se bahar`, () => {
    assert.ok(original.length > 20, `${bulletId} original nahi mila`)
    assert.ok(!skillSense(skill, original).sense,
      `${skill} ka anchor sense ban gaya — negative control kharab hai: ${JSON.stringify(skillSense(skill, original))}`)
    const bullet = { bulletId, original, rewrittenText, addedKeywords: [skill], addedMetrics: [] }
    const gate = gateBulletsForDocx([bullet], {
      jdKeywords: [{ keyword: skill }],
      canonicalResume: canonical,
      workingCanonicalResume: canonical,
      originalCanonicalResume: canonical,
      confirmedKeywordBulletIds: [bulletId],
      confirmAllKeywords: true,
      confirmedKeywordSkills: [skill],
    })
    assert.equal(gate.gatedBullets.length, 0, `${skill} gated bullets mein ghus gaya`)
    assert.ok(gate.blockedSenseless.some((d) => (d.skills || []).includes(skill)),
      `${skill} blockedSenseless disclosure mein nahi`)
    const { issues } = checkRewrite({
      bullets: [{
        bulletId, section: 'experience', original, rewritten: rewrittenText,
        isNewAdded: false, addedMetrics: [], addedKeywords: [skill], metricStatus: 'none',
      }],
    })
    assert.ok(issues.some((i) => i.type === 'skill_no_sense'),
      `weaver validation ne ${skill} ko skill_no_sense nahi bola`)
  })
}

// ---------- weaver stub: ledger mein bulletId/original aata hai ----------
await checkAsync('weaver stub (no LLM): ledger + adminFlags mein bulletId/original, label revert nahi', async () => {
  const { batchWeaveBulletsWithLLM } = await import('../agents/resume/market/smartKeywordWeaver.js')
  const canonical = JSON.parse(fs.readFileSync(
    path.join(WS, 'resume-testing-team-v2/haswanth/01-canonical.json'), 'utf8'))
  const stub = async () => ({
    text: JSON.stringify({
      rewrittenBullets: [{
        bulletId: 'exp_001_b06',
        wovenSkills: ['Statistics'],
        rewrittenText: 'Compare on-time delivery before and after supplier lead-time policy changes using t-tests in Python (SciPy); after one change, delivery improved by 8%.',
        interviewDefense: {},
      }],
    }),
    actualModel: 'stub', provider: 'stub',
  })
  const out = await batchWeaveBulletsWithLLM({
    experiences: canonical.experiences,
    targetSkills: ['Statistics'],
    targetRole: 'Data Analyst',
    llmGenerate: stub,
  })
  assert.equal(out.interviewLedger.length, 1, JSON.stringify(out.weaveQualityGate))
  assert.equal(out.interviewLedger[0].bulletId, 'exp_001_b06')
  assert.ok(out.interviewLedger[0].original.includes('A/B tests'))
  const flag = out.weaveQualityGate.adminFlags.find((f) => f.kind === 'woven_missing_skill')
  assert.ok(flag && flag.bulletId === 'exp_001_b06' && flag.original.includes('A/B tests'),
    `adminFlag mein bulletId/original nahi: ${JSON.stringify(flag)}`)
  // v10/F: Statistics skills-row label hai — bullet mein literal
  // nahi, wovenSkills/ledger mein declared hai.
  assert.deepEqual(out.weaveQualityGate.skillsRowLabels, ['Statistics'])
  assert.ok(out.interviewLedger.some((l) => l.keyword === 'Statistics'))
})

// ---------- controller wiring (source checks, partial repo) ----------
const controllerSrc = fs.readFileSync(new URL('../controllers/assessmentController.js', import.meta.url), 'utf8')
check('controller: missing + stranded dono lane, weaver merge, blocked disclosure filter', () => {
  assert.match(controllerSrc, /missingFromResume/)
  assert.match(controllerSrc, /\.\.\.strandedSkillsOnly/)
  assert.ok(!/strandedSkillsOnly\.length > 0 \? strandedSkillsOnly/.test(controllerSrc),
    'purana stranded-only priority ab bhi hai')
  assert.match(controllerSrc, /wovenByBullet/)
  assert.match(controllerSrc, /blockedSkillKeys/)
  assert.match(controllerSrc, /isAdmin && Array\.isArray\(req\.body\?\.confirmedKeywordBulletIds\)/)
  assert.match(controllerSrc, /confirmedKeywordBulletIds: effectiveConfirmedKeywordBulletIds/)
})

console.log('\n== PROOF TABLE (literal top-20, same denominator 20)')
for (const r of results) {
  console.log(`${r.candidate}: ${r.before}/20 -> ${r.after}/20 (${r.bucket}, ${r.jobCount} JD) ` +
    `gained=[${r.gained.map((s) => `${s.skill} ${s.rawCount}/${r.jobCount}`).join(', ')}] ` +
    `lost=[${r.lost.map((s) => `${s.skill} ${s.rawCount}/${r.jobCount}`).join(', ')}] lane=${r.lane}`)
}
console.log(`\n${passed} passed, ${failed} failed (asal canonical+bucket, stub weaver, no live LLM/OpenRouter)`)
if (failures.length) { console.log(failures.join('\n')); process.exit(1) }
