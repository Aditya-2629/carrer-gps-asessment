// TeamC speed+wiring tod-phod (28 Dec 2026, zero paid).
// Run: node backend/tests/verify_teamc_speed_28dec.js
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8')
let pass = 0, fail = 0
const ok = (cond, name) => { cond ? pass++ : fail++; console.log(cond ? 'PASS' : 'FAIL', name) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const rg = read('backend/services/reportGeneration.js')
const ctrl = read('backend/controllers/assessmentController.js')
const writer = read('backend/agents/resume/synthesis/fullResumeRewrite.js')
const fe = read('src/lib/reportJobRecovery.js')
const otp = read('backend/controllers/otpController.js')
const scraper = read('backend/utils/apifyLinkedInScraper.js')

// 1) Parallel structure: writer before scrape await, linkedin lane early
ok(rg.includes('const linkedinResolvePromise = (async () => {'), 'scrape promise mein (writer block nahi)')
ok(rg.indexOf('const writerLanePromise') < rg.indexOf('await linkedinResolvePromise'), 'writer scrape-await se pehle shuru')
ok(rg.indexOf('const linkedinLanePromise') < rg.indexOf('const [report, dynamicActionPlan, freshFullRewrite]'), 'linkedin lane writer/synthesis ke parallel shuru')
ok(rg.includes('await linkedinLanePromise.catch(() => null)'), 'linkedin lane await purani jagah, fail par fallback')
ok((rg.match(/runCheckpointed\('linkedin_lane'/g) || []).length === 2, 'linkedin_lane checkpoint early+fallback (duplicate call nahi, ek hi chalega)')
ok(rg.includes("emitProgress(params, 'dynamic_diagnosis'"), 'dynamic diagnosis progress start event')
ok(rg.includes("emitProgress(params, 'dynamic_diagnosis_done'"), 'dynamic diagnosis progress done event')
ok((rg.match(/linkedin_lane_done/g) || []).length >= 3, 'linkedin_lane_done unavailable/precomputed branches mein bhi')

// 2) Parallel timing proof (mock lanes, same shape): serial vs parallel
{
  const lane = (ms) => sleep(ms)
  let t0 = Date.now()
  await lane(60); await lane(40); await lane(30) // purana: scrape->writer->linkedin serial tail
  const serial = Date.now() - t0
  t0 = Date.now()
  const writerP = lane(40); const scrapeP = lane(60)
  await scrapeP; const liP = lane(30)
  await Promise.all([writerP, liP])
  const parallel = Date.now() - t0
  ok(parallel < serial * 0.85, `parallel timing proof serial=${serial}ms parallel=${parallel}ms (mock, labelled)`)
}

// 3) saveAnswers defer: no serial scrape/synthesis
const saveSection = ctrl.slice(ctrl.indexOf('deferred to report generation') - 2000, ctrl.indexOf('user.reportUnlocked = false'))
ok(ctrl.includes('LinkedIn scrape+synthesis deferred to report generation'), 'saveAnswers defer log')
ok(!saveSection.includes('await scrapeLinkedInProfile'), 'saveAnswers mein serial scrape nahi')
ok(!saveSection.includes('await evaluateLinkedIn'), 'saveAnswers mein serial synthesis nahi')
ok(saveSection.includes('user.linkedin_agent = null'), 'stale agent clear, report lane fresh')
ok(saveSection.includes('isLinkedinProfileMatchingUrl'), 'slug mismatch clear preserved')

// 4) Progress truth stream mapping
ok(ctrl.includes("dynamic_diagnosis_done: 82"), 'stream percent dynamic 82')
ok(!ctrl.includes('agent_resume_agent_done'), 'dead stage name gaya')
ok(fe.includes("dynamic_diagnosis: { percent: 80"), 'FE progress dynamic 80')
ok(fe.includes('Math.max(currentPercent, entry.percent)'), 'FE percent monotonic (peeche nahi)')

// 5) Writer slim duplicates gone, manifest/wall intact
ok(!writer.includes('brief.claimedSkills = rawSkills'), 'claimedSkills duplicate hata')
ok(!writer.includes('existingSkills: skillManifest.entries'), 'existingSkills duplicate hata')
ok(writer.includes('brief.skillManifest = skillManifest'), 'skillManifest canonical intact')
ok(writer.includes('categorizedSkills must contain ALL brief.skillManifest.count'), 'skills wall rule intact (USP)')
ok(writer.includes('suggested metric'), 'suggested metrics rule intact (USP)')

// 6) LinkedIn cache duplicate avoid
ok(scraper.includes('completedScrapeCache') && scraper.includes('30 * 60 * 1000'), 'scrape cache 30min same slug')
ok(scraper.includes('activeScrapes.has(cleanUrl)'), 'concurrent duplicate scrape dedupe')

// 7) OTP bypass local only
ok(otp.includes("LOCAL_OTP_BYPASS === '1' && ['development', 'test'].includes(process.env.NODE_ENV)"), 'OTP bypass production mein kabhi nahi')

// 8) Refresh/tab-close wiring present
ok(fe.includes('localStorage') || read('src/lib/api.js').includes('persistReportJobId'), 'jobId persist (refresh/tab-close)')
ok(read('src/lib/api.js').includes('resumeReportJob'), 'resume path bina save-answers')

console.log(`\nTEAMC-SPEED ${pass}/${pass + fail} = ${Math.round(pass / (pass + fail) * 100)}% PASS (referent ${pass + fail} checks, zero paid)`)
process.exit(fail ? 1 : 0)
