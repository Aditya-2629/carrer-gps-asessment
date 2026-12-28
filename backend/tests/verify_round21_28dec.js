// Round21 tod-phod: delete-cascade completeness, LLM cache hash+bytes, teaser PII.
import assert from 'node:assert'
import fs from 'node:fs'
import { LLMCache } from '../ai/cache/llmCache.js'
import { redactReportForTeaser } from '../utils/teaserRedactor.js'

let pass = 0
const check = (name, fn) => { fn(); pass++; console.log('ok', name) }
const src = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')

check('cascade: visitor draft by email + prompt voters + error ids + sessionId null', () => {
  const s = src('../utils/candidateDeletion.js')
  assert.match(s, /abandonedDraft\.email/)
  assert.match(s, /PromptExample\.updateMany/)
  assert.match(s, /\$pull: \{ upVoters/)
  assert.match(s, /ErrorEvent\.updateMany/)
  assert.match(s, /lastUserId: null/)
  assert.match(s, /sessionId: null/)
})
check('cascade callers pass emails (3/3 delete raaste)', () => {
  assert.match(src('../controllers/adminController.js'), /\[deleted\.email\]/)
  assert.match(src('../controllers/adminController.js'), /doomedEmails/)
  assert.match(src('../controllers/adminLeadController.js'), /\[user\.email\]/)
})
check('cache hash asal messages ka (answers/directives included)', () => {
  const s = src('../agents/resume/orchestration/modeC_hybrid.js')
  assert.match(s, /update\(JSON\.stringify\(messages\)\)/)
  assert.doesNotMatch(s, /compactResume\}:\$\{effectiveRole\}/)
})
check('cache byte budget: badi entry cache nahi, kul cap ke andar', () => {
  const c = new LLMCache({ maxEntries: 500 })
  c.maxBytes = 100 * 1024
  c.set('big', { text: 'x'.repeat(600 * 1024) })
  assert.equal(c.get('big'), null)
  for (let i = 0; i < 50; i++) c.set(`k${i}`, { text: 'y'.repeat(10 * 1024) })
  assert.ok(c.totalBytes <= c.maxBytes, `totalBytes=${c.totalBytes}`)
  assert.ok(c.store.size < 50)
})
check('cache overwrite/delete byte hisaab sahi', () => {
  const c = new LLMCache()
  c.set('a', { text: 'x'.repeat(5000) })
  const once = c.totalBytes
  c.set('a', { text: 'x'.repeat(5000) })
  assert.equal(c.totalBytes, once)
  c.delete('a')
  assert.equal(c.totalBytes, 0)
  c.set('b', { text: 'z'.repeat(100) })
  c.clear()
  assert.equal(c.totalBytes, 0)
})
check('teaser: resume_json email/phone/linkedin leak nahi', () => {
  const report = {
    candidateName: 'Test Person',
    resume_json: { candidate: { name: 'Test Person', email: 'secret@example.com', phone: '+91 9999999999', linkedin: 'https://linkedin.com/in/secret' } },
    answers: { email: 'secret@example.com', phone: '9999999999' },
    score: 72,
  }
  const out = JSON.stringify(redactReportForTeaser(JSON.parse(JSON.stringify(report)), { teaserModeEnabled: true, reportUnlocked: false }))
  assert.ok(!out.includes('secret@example.com'))
  assert.ok(!out.includes('9999999999'))
  assert.ok(!out.includes('linkedin.com/in/secret'))
})
check('garbage cache input throw nahi', () => {
  const c = new LLMCache()
  c.set(null, null); c.set('x', {}); c.set('y', { text: 42 })
  assert.equal(c.get('nope'), null)
})
console.log(`ROUND21 ${pass}/${pass} PASS`)
