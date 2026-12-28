/**
 * Verify6 weave shipped-text truth (28 Dec 2026, Lane A).
 *
 * Verify6 report: weaveGate wovenTotal 5 (JPA exp_001_b02, Secure
 * development exp_001_b03, Frameworks exp_001_b05, Schema design
 * exp_002_b05, Observability exp_002_b07), clause
 * ", including X as part of this work" present in allBulletRewrites
 * rewrite fields — but a shipped-text audit counted 0.
 *
 * Root cause pinned by stub replay (no paid calls): the clause
 * survived every REWRITE alias, but `text`/`original` carry the
 * original on audit-shaped entries, and each transform stamped a
 * different alias subset (weave append rewritten+rewrittenText+text;
 * scorecard rewrite/rewritten/improved/proposedRewrite with
 * rewrite=null on 85%-identical weave clauses; mappedFresh only
 * rewrittenText+readyToUseRewrite; DOCX lookup rewritten-first with
 * no proposedRewrite/improved; assessment direct-rewrite read
 * rw.text — the original — before rewrittenText). Any consumer
 * reading the wrong alias shipped without the weave while the gate
 * counted it from `rewritten` + declared addedKeywords alone.
 *
 * Fix contract asserted here:
 *  1. One shipped text stamped into every alias at weave append,
 *     pointer/full-list assembly, completeReport, unlocked merge,
 *     DOCX gate; clause survives assembly + sanitize + admin.
 *  2. recomputeWeaveGate counts a skill only when declared AND
 *     present in EVERY non-empty shipped alias AND anchored;
 *     declared-only / divergent-alias counts 0 + honest shortfall
 *     + declaredNotInShippedText flag.
 *  3. reportGeneration recomputes the gate after assembly from the
 *     final shipped list (source order asserted).
 *
 * Run: node backend/tests/verify_verify6_weave_shipped_28dec.js
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  applyJdWeaveFallback, stripNoSenseWeaves, recomputeWeaveGate,
  skillInShippedText,
} from '../agents/resume/bulletEngine/jdWeaveFallback.js'
import { buildFullBulletList } from '../utils/pointerRetention.js'
import { ensureCompleteReport } from '../utils/completeReport.js'
import {
  finalBulletList, applyUnlockedQualityFixes,
} from '../utils/unlockedQualityFixes.js'
import { buildAdminUpdatedResume } from '../utils/adminUpdatedResume.js'
import { sanitizeAndValidateResume } from '../services/resumeValidator.js'
import { gateBulletsForDocx } from '../services/confirmationRecord.js'
import { syncShippedRewriteAliases } from '../utils/emptyRewriteGuard.js'
import { resolveBulletRewrites } from '../../src/lib/reportMetrics.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
let pass = 0
let fail = 0
function check(name, fn) {
  try { fn(); pass += 1; console.log(`PASS ${name}`) } catch (e) {
    fail += 1; console.log(`FAIL ${name}: ${e.message}`)
  }
}

const SHIPPED_FIELDS = ['proposedRewrite', 'rewrittenText', 'readyToUseRewrite',
  'rewritten', 'rewrite', 'improved']
const assertAllAliasesCarry = (bullet, skill, label) => {
  assert.ok(bullet, `${label}: bullet missing`)
  for (const f of SHIPPED_FIELDS) {
    assert.ok(typeof bullet[f] === 'string' &&
      bullet[f].toLowerCase().includes(skill.toLowerCase()),
    `${label}: ${skill} missing from shipped alias ${f}: ${bullet[f]}`)
  }
}

// ── 1. Verify6 stub replay through every shipped surface ───────────
const REPORT_PATH =
  '/home/hatch/workspace/your_files/alekya-gptoss-verify6-28dec/report.json'
const hasReport = fs.existsSync(REPORT_PATH)
const report = hasReport
  ? JSON.parse(fs.readFileSync(REPORT_PATH, 'utf8'))
  : null

check('verify6 fixture present (or synthetic fallback noted)', () => {
  console.log(hasReport
    ? '  replaying real verify6 report.json (stub, zero paid calls)'
    : '  verify6 report.json absent — synthetic cases below still pin the contract')
  assert.ok(true)
})

if (report) {
  const fallback = report.rewriteQualityGate.bulletEngine.jdWeaveFallback
  const woven = fallback.woven
  const weavePlan = report.rewriteQualityGate.bulletEngine.weavePlan
  const audit = report.resume_agent.dashboard.bulletAudit

  // Canonical resume reconstructed from shipped originals.
  const groups = new Map()
  for (const b of report.allBulletRewrites) {
    const key = `${b.section}|${b.itemName}`
    if (!groups.has(key)) {
      groups.set(key, { company: b.itemName, title: b.itemName, bullets: [] })
    }
    groups.get(key).bullets.push({ id: b.bulletId, text: b.original })
  }
  const groupList = [...groups.entries()]
  const canon = {
    candidate_name: 'Candidate',
    summary: report.summaryOptimization?.originalSummary || 'Summary.',
    target_role: 'Full Stack Developer',
    experiences: groupList.filter(([k]) => k.startsWith('experience')).map(([, v]) => v),
    projects: groupList.filter(([k]) => k.startsWith('projects')).map(([, v]) => v),
    skills: Object.values(report.categorizedSkills || {}).flat(),
    categorizedSkills: report.categorizedSkills,
    education: [], certifications: [],
  }
  // mappedFresh shape exactly as reportGeneration built it pre-fix:
  // only rewrittenText + readyToUseRewrite carried the clause.
  const mappedFresh = report.allBulletRewrites.map((b) => ({
    bulletId: b.bulletId, section: b.section, original: b.original,
    rewrittenText: b.rewrittenText, readyToUseRewrite: b.readyToUseRewrite,
    addedKeywords: b.addedKeywords, addedMetrics: b.addedMetrics,
  }))

  check('verify6 gate wovenTotal 5 with the five named weaves', () => {
    assert.equal(fallback.weaveGate.wovenTotal, 5)
    assert.deepEqual(woven.map((w) => `${w.skill}@${w.bulletId}`).sort(), [
      'Frameworks@exp_001_b05', 'JPA@exp_001_b02',
      'Observability@exp_002_b07', 'Schema design@exp_002_b05',
      'Secure development@exp_001_b03',
    ].sort())
  })

  check('replay: buildFullBulletList(audit, mappedFresh) clause in every alias', () => {
    const full = buildFullBulletList({
      auditBullets: structuredClone(audit),
      writerBullets: structuredClone(mappedFresh),
    })
    for (const w of woven) {
      assertAllAliasesCarry(
        full.find((b) => b.bulletId === w.bulletId), w.skill, 'fullList')
    }
  })

  check('replay: ensureCompleteReport + applyUnlockedQualityFixes keep clause', () => {
    const r = structuredClone(report)
    ensureCompleteReport(r, structuredClone(canon))
    applyUnlockedQualityFixes(r, { canonicalResume: structuredClone(canon), answers: {} })
    for (const w of woven) {
      assertAllAliasesCarry(
        r.allBulletRewrites.find((b) => b.bulletId === w.bulletId),
        w.skill, 'complete+unlocked.all')
      assertAllAliasesCarry(
        r.resume_agent.dashboard.bulletAudit.find((b) => b.bulletId === w.bulletId),
        w.skill, 'complete+unlocked.audit')
    }
  })

  check('replay: finalBulletList + resolveBulletRewrites (web/PDF) keep clause', () => {
    for (const [label, list] of [
      ['finalBulletList', finalBulletList(structuredClone(report))],
      ['resolveBulletRewrites', resolveBulletRewrites(structuredClone(report))],
    ]) {
      for (const w of woven) {
        assertAllAliasesCarry(
          list.find((b) => b.bulletId === w.bulletId), w.skill, label)
      }
    }
  })

  check('replay: adminUpdatedResume text carries clause', () => {
    const admin = buildAdminUpdatedResume({
      canonical: structuredClone(canon),
      rewrites: structuredClone(report.allBulletRewrites),
      summaryRewrite: report.summaryOptimization?.shippedSummary,
      categorizedSkills: report.categorizedSkills,
    })
    const bullets = [...admin.experience, ...admin.projects]
      .flatMap((e) => e.bullets)
    for (const w of woven) {
      const b = bullets.find((x) => x.bulletId === w.bulletId)
      assert.ok(b?.text?.toLowerCase().includes(w.skill.toLowerCase()),
        `admin text missing ${w.skill}: ${b?.text}`)
      assert.ok(/including .*as part of this work/i.test(b.text),
        `admin text missing clause for ${w.skill}`)
    }
  })

  check('replay: DOCX sanitizeAndValidateResume shipped text carries clause', () => {
    const { sanitizedResume } = sanitizeAndValidateResume(
      structuredClone(canon), structuredClone(report.allBulletRewrites),
      woven.map((w) => w.skill))
    const texts = [...(sanitizedResume.experiences || []),
      ...(sanitizedResume.projects || [])]
      .flatMap((e) => (e.bullets || []).map((t) => (typeof t === 'string' ? t : t.text)))
    for (const w of woven) {
      assert.ok(texts.some((t) => t?.toLowerCase().includes(w.skill.toLowerCase()) &&
        /including .*as part of this work/i.test(t)),
      `sanitized DOCX text missing clause for ${w.skill}`)
    }
  })

  check('replay: gateBulletsForDocx gated aliases carry clause', () => {
    const gate = gateBulletsForDocx(structuredClone(report.allBulletRewrites), {
      jdKeywords: woven.map((w) => w.skill),
      canonicalResume: structuredClone(canon),
      originalCanonicalResume: structuredClone(canon),
    })
    for (const w of woven) {
      assertAllAliasesCarry(
        gate.gatedBullets.find((b) => b.bulletId === w.bulletId),
        w.skill, 'docxGate')
    }
  })

  check('replay: recompute after assembly woven count == skills in shipped text', () => {
    const r = structuredClone(report)
    ensureCompleteReport(r, structuredClone(canon))
    applyUnlockedQualityFixes(r, { canonicalResume: structuredClone(canon), answers: {} })
    const shipped = r.allBulletRewrites
    const present = woven.filter((w) => {
      const b = shipped.find((x) => x.bulletId === w.bulletId)
      return b && skillInShippedText(w.skill, b).present
    }).length
    const gate = recomputeWeaveGate(shipped, weavePlan, fallback.weaveGate)
    assert.equal(present, 5, 'skills present in shipped text')
    assert.equal(gate.wovenTotal, present,
      `gate ${gate.wovenTotal} != shipped present ${present}`)
    assert.equal(gate.shippedTextVerified, true)
    assert.deepEqual(gate.declaredNotInShippedText, [])
  })
}

// ── 2. Divergent aliases: gate counts 0, assembly sync repairs ─────
const divergent = () => ({
  bulletId: 'exp_001_b02', section: 'experience',
  original: 'Designing proof-of-concepts on Spring Boot microservices for enterprise HR modernization.',
  originalText: 'Designing proof-of-concepts on Spring Boot microservices for enterprise HR modernization.',
  text: 'Designing proof-of-concepts on Spring Boot microservices for enterprise HR modernization.',
  // Scorecard-suppressed shape: clause only in proposedRewrite.
  rewrite: null, rewritten: null, improved: null,
  proposedRewrite: 'Design proof-of-concepts on Spring Boot microservices for enterprise HR modernization, including JPA as part of this work.',
  addedKeywords: ['JPA'], addedMetrics: [],
})
const jpaPlan = {
  plans: [{ skill: 'JPA', lane: 'weave_anchor', anchorBulletId: 'exp_001_b02' }],
}

check('divergent alias (clause only in proposedRewrite) counts 0 + flag', () => {
  const gate = recomputeWeaveGate([divergent()], jpaPlan, { wovenTotal: 1 })
  assert.equal(gate.wovenTotal, 0, JSON.stringify(gate.anchoredWoven))
  assert.equal(gate.declaredNotInShippedText.length, 1)
  assert.equal(gate.declaredNotInShippedText[0].skill, 'JPA')
  assert.ok(gate.shortfall > 0)
  assert.equal(gate.honestShortfall, false)
  assert.equal(gate.remainingAnchoredUnwoven[0].reason,
    'declared_skill_missing_from_some_shipped_aliases')
})

check('assembly sync repairs divergence, then gate counts it', () => {
  const full = buildFullBulletList({
    auditBullets: [divergent()],
    writerBullets: [{
      bulletId: 'exp_001_b02',
      original: divergent().original,
      rewrittenText: divergent().proposedRewrite,
      readyToUseRewrite: divergent().proposedRewrite,
      addedKeywords: ['JPA'], addedMetrics: [],
    }],
  })
  assertAllAliasesCarry(full[0], 'JPA', 'repaired fullList')
  assert.equal(full[0].text, divergent().original,
    'audit text stays original (before/after)')
  const gate = recomputeWeaveGate(full, jpaPlan, { wovenTotal: 1 })
  assert.equal(gate.wovenTotal, 1)
  assert.deepEqual(gate.declaredNotInShippedText, [])
})

check('declared-only (addedKeywords, no shipped text) counts 0 + honest flag', () => {
  const b = {
    ...divergent(),
    proposedRewrite: 'Design proof-of-concepts on Spring Boot microservices.',
    rewrittenText: 'Design proof-of-concepts on Spring Boot microservices.',
    rewritten: 'Design proof-of-concepts on Spring Boot microservices.',
    rewrite: 'Design proof-of-concepts on Spring Boot microservices.',
    improved: 'Design proof-of-concepts on Spring Boot microservices.',
    readyToUseRewrite: 'Design proof-of-concepts on Spring Boot microservices.',
  }
  const gate = recomputeWeaveGate([b], jpaPlan, { wovenTotal: 1 })
  assert.equal(gate.wovenTotal, 0)
  assert.equal(gate.declaredNotInShippedText[0].reason,
    'declared_skill_not_in_final_shipped_text')
  assert.match(gate.note, /wovenTotal 0/)
})

// ── 3. Weave append + no-sense strip stamp every alias ─────────────
check('applyJdWeaveFallback append stamps clause into every alias', () => {
  const writer = [{
    bulletId: 'exp_001_b02', section: 'experience',
    original: divergent().original,
    rewritten: 'Design proof-of-concepts on Spring Boot microservices for enterprise HR modernization.',
    addedKeywords: [], addedMetrics: [],
  }]
  const r = applyJdWeaveFallback(writer, jpaPlan)
  assert.equal(r.woven.length, 1, JSON.stringify(r.skipped))
  assertAllAliasesCarry(r.bullets[0], 'JPA', 'append')
  assert.ok(/JPA/.test(r.bullets[0].proposedRewrite) && !r.bullets[0].proposedRewrite.includes('as part of this work'))
  const gate = recomputeWeaveGate(r.bullets, jpaPlan, r.weaveGate)
  assert.equal(gate.wovenTotal, 1)
})

check('stripNoSenseWeaves strips false weave living only in proposedRewrite', () => {
  const b = {
    bulletId: 'exp_001_b01', section: 'experience',
    original: 'Built HIPAA-compliant MERN dashboards for payer claims reporting teams.',
    rewritten: 'Built HIPAA-compliant MERN dashboards for payer claims reporting teams.',
    proposedRewrite: 'Built HIPAA-compliant MERN dashboards for payer claims reporting teams, including AWS as part of this work.',
    addedKeywords: ['AWS'], addedMetrics: [],
  }
  const { bullets, stripped } = stripNoSenseWeaves([b])
  assert.equal(stripped.length, 1, JSON.stringify(stripped))
  for (const f of SHIPPED_FIELDS) {
    assert.ok(!/\bAWS\b/.test(bullets[0][f] || ''),
      `AWS still ships via ${f}: ${bullets[0][f]}`)
  }
  assert.deepEqual(bullets[0].addedKeywords, [])
})

check('DOCX sanitize reads clause carried only by proposedRewrite', () => {
  const canon = {
    candidate_name: 'Candidate', summary: 'Full stack developer summary.',
    target_role: 'Full Stack Developer',
    experiences: [{
      company: 'Collabera', role: 'Developer',
      bullets: [{ id: 'exp_001_b02', text: divergent().original }],
    }],
    projects: [], skills: [], education: [], certifications: [],
  }
  const { sanitizedResume } = sanitizeAndValidateResume(
    canon, [divergent()], ['JPA'])
  const text = sanitizedResume.experiences[0].bullets[0]
  const shipped = typeof text === 'string' ? text : text.text
  assert.ok(/JPA/.test(shipped),
    `DOCX shipped without clause: ${shipped}`)
})

check('locked teaser entry never synced/filled', () => {
  const locked = { bulletId: 'b1', locked: true, original: 'Built APIs.', rewrite: null }
  assert.equal(syncShippedRewriteAliases(locked, 'Built APIs with JPA.'), locked)
  assert.equal(locked.rewrite, null)
})

// ── 4. Assembly wiring source order ────────────────────────────────
check('reportGeneration recomputes weaveGate after assembly', () => {
  const src = fs.readFileSync(
    path.join(ROOT, 'backend/services/reportGeneration.js'), 'utf8')
  const assembly = src.indexOf('ensureCompleteReport(report, resumeJson)')
  const unlocked = src.indexOf('applyUnlockedQualityFixes(report')
  const recompute = src.indexOf('recomputedAfterAssembly')
  assert.ok(assembly > 0 && unlocked > assembly && recompute > unlocked,
    'recompute must run after completeReport + unlocked fixes')
  assert.ok(src.includes('recomputeWeaveGate(shippedBullets, weavePlan, priorGate)'))
})

check('assessment direct-rewrite no longer reads rw.text as shipped', () => {
  const src = fs.readFileSync(
    path.join(ROOT, 'backend/controllers/assessmentController.js'), 'utf8')
  assert.ok(src.includes('const target = resolveShippedRewriteText(rw).trim()'))
  assert.ok(!src.includes('rw.tailoredBullet || rw.text || rw.rewrittenText'),
    'original-text alias must not beat rewrittenText')
})

console.log(`\n${pass} pass, ${fail} fail (referent: checks in this file)`)
process.exit(fail ? 1 : 0)
