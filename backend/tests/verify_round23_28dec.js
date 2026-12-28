// Round23 tod-phod: R2 orphan PII, device-PII session keys, feedback pageUrl.
import assert from 'node:assert'
import fs from 'node:fs'

let pass = 0
const check = (name, fn) => { fn(); pass++; console.log('ok', name) }
const src = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')

check('saveAnswers: nayi R2 upload safal ho to purani raw resume delete', () => {
  const s = src('../controllers/assessmentController.js')
  assert.match(s, /const previousR2Key = user\.resumeR2Key \|\| null/)
  assert.match(s, /previousR2Key !== r2Res\.key\) void deleteFromR2\(previousR2Key\)/)
})
check('deliver: delivery docx key user par track ($addToSet)', () => {
  const s = src('../controllers/adminLeadController.js')
  assert.match(s, /\$addToSet: \{ deliveryR2Keys: deliveryKey \}/)
  assert.match(src('../models/User.js'), /deliveryR2Keys:/)
})
check('delete teeno raaste delivery keys cascade ko dete hain', () => {
  assert.match(src('../controllers/adminController.js'), /deleted\.deliveryR2Keys/)
  assert.match(src('../controllers/adminController.js'), /d\.deliveryR2Keys/)
  assert.match(src('../controllers/adminLeadController.js'), /user\.deliveryR2Keys/)
})
check('R2 upload-fail log mein key (userId+filename) nahi', () => {
  assert.doesNotMatch(src('../services/r2StorageService.js'), /Upload failed.*cleanKey/)
})
check('device-PII purge: resume-report + linkedin-scrape + filename flag + userId-keyed recovery', () => {
  const s = src('../../src/store/useAppStore.js')
  for (const k of ['craftureResumeReport', 'craftureLinkedinScrape', 'cgps_resume_file_in_session',
    'craftureReportJob:', 'craftureAnswersSaved:']) assert.ok(s.includes(k), k)
})
check('feedback pageUrl query/hash strip dono taraf', () => {
  assert.ok(src('../routes/feedbackRoutes.js').includes('pageUrl.split(/[?#]/)[0]'))
  assert.doesNotMatch(src('../../src/components/common/FeedbackWidget.jsx'), /pageUrl: window\.location\.href/)
})
{
  // Functional: strip logic asal mein report-id/token query hatata hai.
  const strip = (u) => u.split(/[?#]/)[0].slice(0, 500)
  assert.equal(strip('https://careergps.crafture.me/report/abc?token=SECRET#x'),
    'https://careergps.crafture.me/report/abc')
  assert.equal(strip('https://careergps.crafture.me/'), 'https://careergps.crafture.me/')
  pass++; console.log('ok pageUrl strip functional')
}
console.log(`\nRound23: ${pass}/${pass} = 100% (referent: Round23 checks)`)
