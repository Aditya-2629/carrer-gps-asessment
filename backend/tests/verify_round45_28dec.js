// Round45 verify: parseRange comma/fake + funnel fake + gzip q spaces + queue NaN + cache key
import assert from 'node:assert'
import fs from 'node:fs'
let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log('ok', n, m) }
const { parseRangeOrNumber, extractQuantMetric } = await import('../agents/assessment/assessmentAgent.js')
ok(parseRangeOrNumber('1,200') === 1200 && parseRangeOrNumber('1,200-2,400') === 1800, '"1,200" ab 1200 (pehle 1), comma range salamat')
ok(parseRangeOrNumber(Infinity) === 0 && parseRangeOrNumber('-5') === 0 && parseRangeOrNumber([5]) === 0 && parseRangeOrNumber(true) === 0, 'Infinity/-5/array/bool fake number nahi')
ok(parseRangeOrNumber('30-60') === 45 && parseRangeOrNumber('2.5-3.5') === 3 && parseRangeOrNumber('1e3') === 1000 && parseRangeOrNumber(7) === 7, 'asal range/decimal/scientific/number salamat')
ok(extractQuantMetric(Infinity).rawNum === 0 && extractQuantMetric(20).rawNum === 20, 'extractQuantMetric Infinity fake nahi, asal salamat')
const f = await import('../../src/lib/formValidation.js')
ok(f.parseRangeOrNumber('1,200') === 1200 && f.parseRangeOrNumber('-5') === 0 && f.parseRangeOrNumber([5]) === 0 && f.parseRangeOrNumber('1e3') === 1000, 'FE mirror parseRange salamat')
ok(f.validateFunnelStep({ applications90dExact: true }).ok === false && f.validateFunnelStep({ applications90dExact: [500] }).ok === false, 'funnel exact bool/array fake nahi')
ok(f.validateFunnelStep({ applications90dExact: '1,200' }).value.applications90d === 1200, 'funnel exact "1,200" asal 1200')
ok(f.validateFunnelStep({ applications90dBand: '300', recruiterScreens: [7] }).ok === false && f.validateFunnelStep({ applications90dBand: '300', recruiterScreens: 7 }).value.recruiterScreens === 7, 'funnel stage array fake nahi, asal 7 salamat')
const g = await import('../utils/gzipJson.js')
const run = (ae) => new Promise((resolve) => {
  const r = { headersSent: false, writableEnded: false, _h: {}, getHeader(k) { return this._h[k] }, setHeader(k, v) { this._h[k] = v }, removeHeader() {}, end() { resolve({ enc: this._h['Content-Encoding'] }) }, json() { resolve({ json: true }) } }
  g.gzipJson({ headers: { 'accept-encoding': ae } }, r, () => r.json({ x: 'y'.repeat(2000) }))
})
ok((await run('gzip ; q = 0')).json === true, '"gzip ; q = 0" spaces par plain JSON (pehle gzip bheja)')
ok((await run('gzip')).enc === 'gzip' && (await run('gzip;q=0')).json === true, 'asal gzip accept + q=0 salamat')
const { ReportJobQueue } = await import('../utils/reportJobQueue.js')
const q = new ReportJobQueue({ concurrency: NaN, maxWaiting: NaN, estJobSeconds: NaN })
let ran = 0; q.enqueue('j1', async () => { ran++ })
await new Promise((r) => setTimeout(r, 50))
ok(ran === 1 && q.concurrency === 4 && Number.isFinite(q.retryAfterSeconds()), 'NaN queue config par job chala, candidate waiting mein nahi phansa')
const q2 = new ReportJobQueue({ concurrency: 1, maxWaiting: 1, estJobSeconds: 90 })
ok(q2.concurrency === 1 && q2.maxWaiting === 1, 'asal queue config salamat')
const src = fs.readFileSync(new URL('../controllers/adminLeadController.js', import.meta.url), 'utf8')
ok(src.includes('encodeURIComponent(String(v'), 'leads cache key component encode (colon takraav band)')
const key = (tier, stage) => `leads:1:20:${[tier, stage, '', '', 'newest'].map((v) => encodeURIComponent(String(v || ''))).join(':')}`
ok(key('a:b', 'c') !== key('a', 'b:c'), 'cache key collision joda ab alag')
console.log(`ROUND45 ${n}/${n} PASS`)
