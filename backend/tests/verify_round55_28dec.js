// Round55 verify: health crash/fake-connected/queue garbage, docx
// bold array fake/crash, prep corpus fake tech-doc, trim/placeholder
// section-string crash, fallback array model/text/actualModel
import assert from 'node:assert'
let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log('ok', n, m) }
const hc = await import('../services/healthCheck.js')
const hg = hc.buildHealthReport({ dbReadyState: ['1'], queueStats: { running: ['5'], waiting: true, concurrency: '0x4', oldestRunningAgeMs: ['60000'] }, stuckJobCount: ['2'], llmKeys: [null, 'x'], lastLlmCall: { ok: 'yes', at: ['2026-01-01'], code: { x: 1 } }, now: 'garbage', uptimeSeconds: '0x10', stuckMs: 'abc' })
ok(hg.checks.database.state === 'disconnected' && hg.checks.queue.running === 0
  && hg.checks.queue.waiting === 0 && hg.checks.queue.concurrency === null
  && hg.checks.queue.stuckJobs === 0 && hg.uptimeSeconds === 0
  && hg.checks.llm.keysActive === 0 && hg.checks.llm.lastCall.ok === false
  && hg.checks.llm.lastCall.at === null && typeof hg.checkedAt === 'string',
  'health garbage crash/fake-connected/queue nahi, honest dikkat')
const hr = hc.buildHealthReport({ dbReadyState: 1, dbPingOk: true, queueStats: { running: 2, waiting: 3, concurrency: 4, oldestRunningAgeMs: 60000 }, stuckJobCount: 0, llmKeys: [{ status: 'active' }], lastLlmCall: { ok: true, at: new Date().toISOString() }, now: new Date(), uptimeSeconds: 99 })
ok(hr.status === 'UP' && hr.checks.queue.running === 2 && hr.checks.queue.concurrency === 4
  && hr.checks.queue.oldestRunningAgeSeconds === 60 && hr.uptimeSeconds === 99,
  'health asal UP/queue/uptime salamat')
const dx = await import('../services/docxResumeService.js')
ok(dx.validateEmphasisSpans(['Built SQL dashboards'], ['SQL']).length === 0
  && dx.validateEmphasisSpans('Built SQL dashboards', [{ text: ['SQL'] }, ['SQL'], true]).length === 0
  && dx.validateEmphasisSpans('Built SQL dashboards', ['SQL']).join() === 'SQL',
  'docx validate array text/span fake bold nahi, asal SQL salamat')
ok(dx.autoEmphasisSpans(['Built SQL dashboards cutting effort by 25% weekly'], ['SQL']).length === 0
  && !dx.autoEmphasisSpans('Built SQL dashboards cutting effort by 25% weekly', [{ name: ['SQL'] }])
    .some(([a, b]) => 'Built SQL dashboards cutting effort by 25% weekly'.slice(a, b) === 'SQL')
  && dx.autoEmphasisSpans('Built SQL dashboards cutting effort by 25% weekly', ['SQL']).length > 0,
  'docx auto array bullet/skill-name fake bold nahi, asal salamat')
ok(dx.buildSelectiveBoldRuns(['Built SQL dashboards'], ['SQL']).length === 0
  && dx.buildSelectiveBoldRuns({ text: ['Built SQL dashboards'] }, ['SQL']).length === 0
  && dx.buildSelectiveBoldRuns(true, ['SQL']).length === 0
  && dx.buildSelectiveBoldRuns('Built SQL dashboards weekly for teams', ['SQL']).length > 0,
  'docx bold-runs array/true crash/fake bullet nahi, asal salamat')
const pd = await import('../services/prepDocGenerator.js')
ok(pd.matchVerifiedTechResources({ skills: [true, ['SQL'], { name: ['Python'] }, { items: [['dbt']] }] }, null, [{ rewritten: ['Python pipelines'], addedKeywords: [['SQL']] }]).length === 0
  && pd.matchVerifiedTechResources({ skills: ['SQL', 'Python'] }, null, []).length >= 2,
  'prep corpus garbage fake tech-doc nahi, asal SQL/Python salamat')
const rt = await import('../services/resumeTrim.js')
const tg = rt.trimResumeForDensity({ summary: ['x'], experiences: 'abc', projects: [null, 'abc', { bullets: 'Built SQL' }], skills: 'SQL' }, { targetDomain: ['data'] })
ok(tg.resume.experiences.length === 0 && tg.resume.projects.length === 1
  && tg.resume.projects[0].bullets.length === 0 && tg.resume.skills.length === 0
  && rt.trimResumeForDensity({ summary: 'Data analyst', experiences: [{ company: 'Acme', bullets: ['Built SQL dashboards weekly for 5 teams cutting effort 25%'] }], skills: ['SQL'] })
    .resume.experiences[0].bullets[0].includes('SQL dashboards'),
  'trim section-string/null crash nahi, asal bullet salamat')
const rp = await import('../services/resumePlaceholders.js')
const ig = rp.injectCandidatePlaceholders({ summary: ['Built SQL'], experiences: 'abc', projects: [null, { bullets: 'x' }] })
ok(ig.resume.experiences.length === 0 && ig.resume.projects.length === 1
  && rp.buildTwoVersions('abc').draftResume.experiences.length === 0
  && rp.renderCleanResume({ summary: 'Built [X%] SQL' }).summary === 'Built SQL',
  'placeholder section-string crash nahi, asal clean salamat')
const fb = await import('../services/fallbackChain27Dec.js')
let seen = []
const fr = await fb.runFallbackChain({ lane: ['report'], primaryModel: ['evil/model'], request: 'abc', generate: async (req) => { seen.push(req.model); return { text: 'ok', actualModel: ['fake/model'] } } })
ok(seen.join() === 'openai/gpt-oss-120b' && fr.actualModel === 'openai/gpt-oss-120b'
  && fr.trace[0].model === 'openai/gpt-oss-120b' && fr.usedTemplate === false,
  'fallback array model/actualModel paid lane nahi, GPT-OSS salamat')
const fr2 = await fb.runFallbackChain({ lane: 'report', request: {}, generate: async () => ({ text: ['ok'] }) })
ok(fr2.usedTemplate === true && fr2.trace.length === 3
  && fr2.adminFlags[0].kind === 'llm_fallback_template',
  'fallback array text usable fake nahi, template flag honest')
console.log(`ROUND55 ${n}/${n} PASS`)
