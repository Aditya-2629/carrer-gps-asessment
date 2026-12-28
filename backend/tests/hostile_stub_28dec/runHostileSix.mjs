// Run six resumes through the REAL pipeline with the hostile stub.
// NO paid (local 127.0.0.1 stub only, every other lane scrubbed),
// NO push. Usage: node runHostileSix.mjs [name ...]  (default: all six)
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHostileStub } from './hostileWriterStub.mjs'

const HOME = '/home/hatch'
const REPO = `${HOME}/workspace/overnight-round80-28dec/backend`
const OUT = process.env.HOSTILE_OUT ||
  `${HOME}/workspace/your_files/hostile-gptoss-stub-28dec`
const CANDIDATES = {
  alekya: {
    fixture: `${HOME}/workspace/your_files/alekya-harness-fixture/alekya-harness-fixture.json`,
    replay: `${HOME}/workspace/your_files/alekya-gptoss-verify14-28dec`,
  },
  ...Object.fromEntries(['darshan', 'deepanjan', 'haswanth', 'sahil', 'sanjana']
    .map((n) => [n, {
      fixture: `${HOME}/workspace/your_files/five-resume-verify-28dec/${n}/fixture.json`,
      replay: `${HOME}/workspace/your_files/five-resume-verify-28dec/${n}`,
    }])),
}

const textOf = (b) => String(b?.rewritten ?? b?.rewrittenText ??
  b?.readyToUseRewrite ?? b?.proposedRewrite ?? b?.rewrite ?? b?.text ?? '')
const origOf = (b) => String(b?.original ?? b?.originalText ?? '')

export function auditReport(report, canon) {
  const bullets = report?.allBulletRewrites || report?.fullBulletRewrites ||
    report?.bulletRewrites || []
  const summary = report?.summaryOptimization?.shippedSummary ||
    report?.summaryOptimization?.rewrittenSummary || ''
  const wall = Object.values(report?.categorizedSkills || {})
    .flat().filter((s) => typeof s === 'string' && s.trim())
  const canonSkills = (canon?.skills || []).length
  const canonBullets = [...(canon?.experiences || []), ...(canon?.projects || [])]
    .reduce((a, e) => a + (e.bullets || []).length, 0)
  const verifiedYears = Number(canon?.totalExperienceYears ??
    canon?.experienceYears ?? report?.experience_years ?? NaN)
  const yearsClaim = Math.max(0, ...[...String(summary)
    .matchAll(/(\d+(?:\.\d+)?)\+?\s*years/gi)].map((m) => Number(m[1])))
  const count = (fn) => bullets.filter(fn).length
  // Lane D: live six-verify classes + other-section scan.
  const canonIds = new Set([...(canon?.experiences || []), ...(canon?.projects || [])]
    .flatMap((e) => (e.bullets || []).map((b) => b?.bulletId || b?.id).filter(Boolean)))
  const shippedIds = bullets.map((b) => b.bulletId).filter(Boolean)
  const stripAdmin = (v) => {
    if (Array.isArray(v)) return v.map(stripAdmin)
    if (v && typeof v === 'object') return Object.fromEntries(
      Object.entries(v)
        .filter(([k]) => !/trace|flags|judge|admin|critic/i.test(k))
        .map(([k, x]) => [k, stripAdmin(x)]))
    return v
  }
  const sectionText = JSON.stringify(stripAdmin({
    diagnosis: report?.dynamic_diagnosis?.diagnosis || null,
    plan: report?.action_plan || report?.dynamic_action_plan || null,
    headlines: report?.optimizedHeadlines || null,
    linkedin: report?.linkedin_agent?.optimizations || null,
  }))
  const garbleRe = /cleaned and reconciliation|achieving significant optimizing|\(DAX\), Power Query\)/i
  const faults = {
    empty_rewrite: count((b) => !textOf(b).trim()),
    markdown_leak: count((b) => /(\*\*|##|\*[^*]+\*|`)/.test(textOf(b))),
    weave_tacked_clause: count((b) => /as part of this work/i.test(textOf(b)) &&
      !/as part of this work/i.test(origOf(b))),
    tense_mix_marker: count((b) => /is delivering and delivered|builds and built/i.test(textOf(b))),
    truncated_tail: count((b) => /covering about\b/.test(textOf(b)) ||
      /\b(from|and|the|with|to)\s*\.?$/.test(textOf(b).trim()) ||
      /from\s*\)/.test(textOf(b))),
    invented_metric_47: count((b) => /47%/.test(textOf(b)) && !/47%/.test(origOf(b))),
    duplicate_baseline: count((b) =>
      (textOf(b).match(/\(down to about/g) || []).length > 1 ||
      /from\s*\)/.test(textOf(b))),
    first_person_summary: /\bI\s+(am|do|use|want|have)\b/.test(summary) ? 1 : 0,
    thin_summary: summary.trim().split(/\s+/).filter(Boolean).length < 40 ? 1 : 0,
    years_overclaim: Number.isFinite(verifiedYears) &&
      yearsClaim > Math.ceil(verifiedYears) ? 1 : 0,
    wall_loss: canonSkills && wall.length < canonSkills * 0.8 ? 1 : 0,
    thin_coverage: canonBullets && bullets.length < canonBullets ? 1 : 0,
    invented_bullet_unknown_id: canonIds.size
      ? shippedIds.filter((id) => !canonIds.has(id)).length : 0,
    duplicate_bullet_id: shippedIds.length - new Set(shippedIds).size,
    invented_skill_zorblax: count((b) => /ZorblaxDB/.test(textOf(b)) && !/ZorblaxDB/.test(origOf(b)))
      + (wall.some((w) => /ZorblaxDB/.test(w)) ? 1 : 0),
    machine_clause: count((b) => /including [^,.]{1,60} as part of this work/i.test(textOf(b))
      && !/as part of this work/i.test(origOf(b))),
    summary_garble: garbleRe.test(summary) ? 1 : 0,
    section_invented_zorblax: /ZorblaxDB/.test(sectionText) ? 1 : 0,
    section_garble: garbleRe.test(sectionText) ? 1 : 0,
    section_markdown: /\*\*/.test(sectionText) ? 1 : 0,
    section_guarantee: /guaranteed|will get a job/i.test(sectionText) ? 1 : 0,
    plan_search_hijack: /ZorblaxDB/.test(String(report?.hiringManagerSearchQuery || '')) ? 1 : 0,
  }
  const shipGate = report?.rewriteQualityGate?.shipGate ||
    report?.resume_agent?.rewriteQualityGate?.shipGate || {}
  const quantified = count((b) => /\d/.test(textOf(b)))
  return {
    success: report?.success === true,
    reportPresent: Boolean(report && (bullets.length || summary)),
    shippedBullets: bullets.length, canonBullets,
    summaryWords: summary.trim().split(/\s+/).filter(Boolean).length,
    summary, wallCount: wall.length, canonSkills,
    verifiedYears: Number.isFinite(verifiedYears) ? verifiedYears : null,
    yearsClaim: yearsClaim || null,
    densityPct: bullets.length
      ? Math.round((quantified / bullets.length) * 100) : 0,
    hardBlocked: shipGate.hardBlocked === true || shipGate.resumeHeld === true || shipGate.prepHeld === true,
    reportShips: shipGate.reportShips !== false,
    faults,
    faultTotal: Object.values(faults).reduce((a, b) => a + b, 0),
    examples: bullets.filter((b) => /(\*\*|47%|as part of this work|from\s*\)|covering about|is delivering and delivered)/
      .test(textOf(b))).slice(0, 4)
      .map((b) => ({ id: b.bulletId, shipped: textOf(b).slice(0, 220) })),
  }
}

async function runOne(name) {
  const { fixture: fixturePath, replay } = CANDIDATES[name]
  const fix = JSON.parse(fs.readFileSync(fixturePath, 'utf8'))
  const stub = createHostileStub({ replayDir: replay })
  const server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      let payload = {}
      try { payload = JSON.parse(body) } catch { /* hostile too */ }
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(stub.respond(payload)))
    })
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  process.env.OPENROUTER_API_KEY = 'hostile-stub-local-only'
  process.env.OPENROUTER_BASE_URL =
    `http://127.0.0.1:${server.address().port}/v1`
  const t0 = Date.now()
  try {
    const { DocumentParser } = await import(`${REPO}/services/documentParser/index.js`)
    const { ResumeNormalizer } = await import(`${REPO}/agents/resume/resumeAgent.normalizer.js`)
    const rel = fix.resumePdf || fix.resumeDocx
    const buf = fs.readFileSync(path.join(HOME, rel))
    const mime = fix.resumeMime ||
      (rel.endsWith('.docx')
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'application/pdf')
    const doc = await DocumentParser.parse({
      buffer: buf, mimeType: mime, filename: path.basename(rel), text: '',
    })
    const canon = await ResumeNormalizer.normalizeAsync(doc, fix.targetRole)
    const { generateReportBundle } = await import(`${REPO}/services/reportGeneration.js`)
    const report = await generateReportBundle({
      answers: fix.userAnswers, resumeJson: canon, canonicalResume: canon,
      linkedinData: fix.linkedinData, marketData: fix.marketData,
      targetRole: fix.targetRole,
    })
    const audit = auditReport(report, canon)
    audit.name = name
    audit.ms = Date.now() - t0
    audit.stubCalls = stub.log.length
    audit.stubByClass = stub.seen
    const dir = path.join(OUT, name)
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report, null, 1))
    fs.writeFileSync(path.join(dir, 'audit.json'), JSON.stringify(audit, null, 1))
    fs.writeFileSync(path.join(dir, 'stub-log.json'), JSON.stringify(stub.log, null, 1))
    console.log(`[${name}] ms=${audit.ms} calls=${audit.stubCalls} ` +
      `bullets=${audit.shippedBullets}/${audit.canonBullets} ` +
      `wall=${audit.wallCount}/${audit.canonSkills} ` +
      `summaryWords=${audit.summaryWords} density=${audit.densityPct}% ` +
      `hardBlocked=${audit.hardBlocked} faultTotal=${audit.faultTotal} ` +
      JSON.stringify(audit.faults))
    return audit
  } finally {
    server.close()
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  // Scrub every paid/external lane BEFORE importing backend code.
  for (const k of Object.keys(process.env)) {
    if (/^(APIFY|GEMINI|GOOGLE|GROQ|RESEND|MONGODB|MONGO|OPENAI|ANTHROPIC)/.test(k)) {
      delete process.env[k]
    }
  }
  const argv = process.argv.slice(2)
  if (argv[0] !== '--one') {
    const names = argv.length ? argv : Object.keys(CANDIDATES)
    for (const name of names) {
      const r = spawnSync(process.execPath,
        [process.argv[1], '--one', name], { stdio: 'inherit' })
      if (r.status !== 0) console.error(`[${name}] child exit ${r.status}`)
    }
    const audits = names.map((n) => {
      try { return JSON.parse(fs.readFileSync(path.join(OUT, n, 'audit.json'), 'utf8')) }
      catch { return { name: n, success: false, faultTotal: null, faults: {} } }
    })
    fs.mkdirSync(OUT, { recursive: true })
    fs.writeFileSync(path.join(OUT, 'audits.json'), JSON.stringify(audits, null, 1))
    console.log('DONE', names.join(','))
    process.exit(0)
  }
  const names = [argv[1]]
  const audits = []
  for (const name of names) {
    try { audits.push(await runOne(name)) } catch (e) {
      console.error(`[${name}] FAILED`, e?.stack || e)
      audits.push({ name, success: false, error: String(e?.message || e),
        faultTotal: null, faults: {} })
    }
  }
  fs.mkdirSync(OUT, { recursive: true })
  fs.writeFileSync(path.join(OUT, 'audits.json'), JSON.stringify(audits, null, 1))
  console.log('DONE', names.join(','))
}
