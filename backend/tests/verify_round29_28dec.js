// Round29 tod-phod: image-src intranet class completion (localhost.
// / foo.localhost bypass, PDF http/private, raw img sinks), ghost-leads
// unbounded identity arrays -> cursor, admin query/cache-key caps.
import assert from 'node:assert'
import fs from 'node:fs'
import { isPublicHttpsImageUrl } from '../../src/lib/publicHttpsImageUrl.js'
import { fetchTrueGhosts, buildConvertedIndex, filterTrueGhosts } from '../services/ghostLeads.js'
import { createAccessCodeService } from '../services/accessCodeService.js'

let pass = 0
const check = async (name, fn) => { await fn(); pass++; console.log('ok', name) }
const src = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')

await check('image guard: localhost./foo.localhost/userinfo band, asal public https pass', () => {
  for (const bad of [
    'https://localhost./x.png', 'https://foo.localhost/x.png',
    'https://localhost/x.png', 'https://127.0.0.1/x.png',
    'https://169.254.169.254/latest/meta-data.png',
    'https://10.0.0.5/x.png', 'https://192.168.1.1/x.png',
    'http://example.com/x.png', 'https://user:pass@example.com/x.png',
    'https://[::1]/x.png', 'data:image/svg+xml;base64,PHN2Zz4=', 'javascript:alert(1)',
  ]) assert.equal(isPublicHttpsImageUrl(bad), false, bad)
  for (const good of [
    'https://media.licdn.com/dms/image/abc.jpg',
    'https://example.com/logo.png', 'https://cdn.example.co.in/a/b.webp?x=1',
  ]) assert.equal(isPublicHttpsImageUrl(good), true, good)
})

await check('raw img sinks band: FinalNextAction/LinkedIn/PDF guard wired', () => {
  const fna = src('../../src/components/report/FinalNextAction.jsx')
  assert.ok(fna.includes('isPublicHttpsImageUrl(item.customLogoUrl)'))
  assert.ok(!fna.includes('{item.customLogoUrl ? ('), 'raw customLogo img ab bhi hai')
  const li = src('../../src/components/report/LinkedInDeepDiagnosis.jsx')
  assert.ok(li.includes('safePictureUrl'))
  assert.ok(!li.includes('src={pictureUrl}'), 'raw pictureUrl img ab bhi hai')
  const pdf = src('../../src/components/pdf/CareerReportPdf.jsx')
  assert.ok(!pdf.includes('https?:\\/\\/'), 'PDF image http regex ab bhi hai')
  assert.ok((pdf.match(/isPublicHttpsImageUrl/g) || []).length >= 3)
})

await check('ghost cursor stream: purani array logic ke barabar result', async () => {
  const candidates = [
    { sessionId: 'g1', abandonedDraft: { email: 'ghost@example.com' } },
    { sessionId: 'g2', abandonedDraft: { email: 'done@example.com' } },
    { sessionId: 'g3', visitorId: 'v9', abandonedDraft: { email: 'same@example.com' } },
    { sessionId: 'g4', abandonedDraft: { phone: '+91 98765 43210' } },
  ]
  const completed = [{ visitorId: 'v9', abandonedDraft: { email: 'same@example.com' } }]
  const reportUsers = [
    { email: 'done@example.com' },
    { email: 'other@example.com', answers: { phone: '9876543210' } },
  ]
  const expected = filterTrueGhosts(candidates, buildConvertedIndex(completed, reportUsers))
    .map((g) => g.sessionId)
  const chain = (rows) => ({
    sort: () => chain(rows), limit: () => chain(rows), select: () => chain(rows),
    lean: () => ({ cursor: async function* () { for (const r of rows) yield r },
      then: (res) => res(rows) }),
  })
  // candidates query lean() await hota hai, identity queries cursor()
  const VisitorSession = { find: (q) => chain(q.completed === true ? completed : candidates) }
  const User = { find: () => chain(reportUsers) }
  const got = (await fetchTrueGhosts({ VisitorSession, User, limit: 50 })).map((g) => g.sessionId)
  assert.deepEqual(got, expected)
  assert.deepEqual(got, ['g1'])
  const g = src('../services/ghostLeads.js')
  assert.ok(g.includes('.lean().cursor()'))
  assert.ok(!g.includes('buildConvertedIndex(completedSessions, reportUsers)'))
})

await check('access-code list: page skip cap + q regex length cap', async () => {
  let seen = null
  const store = {
    find: (query, opts) => { seen = { query, opts }; return Promise.resolve([]) },
    count: () => Promise.resolve(0),
  }
  const svc = createAccessCodeService(store)
  await svc.list({ page: '999999', limit: '50', q: 'x'.repeat(5000) })
  assert.ok(seen.opts.skip <= 999 * 50, `skip ${seen.opts.skip}`)
  const re = seen.query.$or[0].code
  assert.ok(re.source.length <= 100, `regex len ${re.source.length}`)
})

await check('admin caps source: skill-gaps targetRole + leads cache key', () => {
  assert.ok(src('../controllers/adminTelemetryController.js')
    .includes("String(req.query?.targetRole || '').trim().slice(0, 100)"))
  const leads = src('../controllers/adminLeadController.js')
  // Round45: cache key ab encodeURIComponent + caps array [40,60,100,100,40]
  assert.ok(leads.includes('[40, 60, 100, 100, 40]') && leads.includes('encodeURIComponent'))
  assert.ok(!leads.includes('${tier || \'\'}:${stage'))
})

console.log(`\nRound29 backend: ${pass}/${pass} = 100% (referent: Round29 backend checks)`)
