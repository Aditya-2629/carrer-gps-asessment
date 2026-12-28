// Round41 verify: sponsor substring false-verified (FE+BE) + resumeStorage expiry/abort
import assert from 'node:assert'
import fs from 'node:fs'
let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log('ok', n, m) }
const fe = await import('../../src/lib/sponsorIntelligence.js')
const be = await import('../utils/sponsorIntelligence.js')
for (const [label, f] of [['FE', fe.getCompanySponsorStatus], ['BE', be.getCompanySponsorStatus]]) {
  ok(!f('MoneyGram').isVerified && !f('Honeywell').isVerified, `${label} MoneyGram/Honeywell EY nahi (mon-ey/hon-ey)`)
  ok(!f('Metallurgy Inc').isVerified && !f("Applebee's").isVerified, `${label} Metallurgy/Applebee's Meta/Apple nahi`)
  ok(!f('!!!').isVerified && !f('A').isVerified && !f('Go').isVerified && !f('Micro').isVerified, `${label} empty/single/prefix PwC/Google/Microsoft nahi`)
  ok(!f(123).isVerified && !f(null).isVerified && !f({}).isVerified, `${label} non-string crash nahi`)
  ok(f('Uber Technologies').isVerified && f('Amazon Web Services').isVerified && f('AWS').isVerified, `${label} asal Uber/AWS salamat`)
  ok(f('EY').isVerified && f('EY-Parthenon').isVerified && f('Ernst & Young').isVerified, `${label} asal EY salamat`)
  ok(f('PricewaterhouseCoopers').isVerified && f('PwC India').isVerified && f('Deloitte Consulting LLP').isVerified, `${label} asal PwC/Deloitte salamat`)
  ok(f('Meta Platforms').isVerified && f('JP Morgan Chase').isVerified && f('Capital One Financial').isVerified, `${label} asal Meta/JPMorgan/Capital One salamat`)
  ok(!f('Random Startup LLC').isVerified && !f('Assure Health').isVerified && !f('Intelligence Corp').isVerified, `${label} random/Assure/Intelligence unverified`)
}
const rs = await import('../../src/lib/resumeStorage.js')
const now = 1_800_000_000_000
ok(rs.isResumeExpired(now - 25 * 3600e3, now) && !rs.isResumeExpired(now - 3600e3, now), 'resume 25h expired, 1h salamat')
ok(rs.isResumeExpired(now + 365 * 864e5, now) && !rs.isResumeExpired(now + 60e3, now), 'future savedAt expired (skew 1min salamat)')
ok(rs.isResumeExpired('123', now) && rs.isResumeExpired(NaN, now) && rs.isResumeExpired(undefined, now), 'string/NaN/missing savedAt expired, guess nahi')
const src = fs.readFileSync(new URL('../../src/lib/resumeStorage.js', import.meta.url), 'utf8')
ok((src.match(/tx\.onabort/g) || []).length >= 2 && src.includes('request.onblocked'), 'tx abort + DB blocked par hang nahi (source)')
console.log(`ROUND41 ${n}/${n} PASS`)
