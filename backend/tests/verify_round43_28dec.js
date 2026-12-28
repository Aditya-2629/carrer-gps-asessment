// Round43 verify: follow-up false conflict (visa substring/waiting note/
// garbage funnel) + chunkReload future/storage loop + profileHash collision
import assert from 'node:assert'
import fs from 'node:fs'
import crypto from 'node:crypto'
let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log('ok', n, m) }
const fu = await import('../../src/lib/followUpQuestion27Dec.js')
const citizen = { visa: 'US Citizen / Green Card / GC-EAD', sponsor: 'No', funnel90d: { applications90d: 300, recruiterScreens: 5, technicalRounds: 3, finalRounds: 2, offers: 0 } }
ok(fu.detectConflictFollowUp({ ...citizen, frustration: 'I reach final rounds, but struggle with salary, visa, or behavioral questions' }) === null, 'citizen final-round option par jhootha visa conflict nahi')
ok(fu.detectConflictFollowUp({ ...citizen, frustration: 'Visa or sponsorship problem' })?.followUpKind === 'visa_vs_frustration', 'asal visa option par conflict salamat')
ok(fu.detectConflictFollowUp({ frustration: { selected: 'Other', note: 'I am waiting for interview calls, none yet' }, funnel90d: { applications90d: 300, recruiterScreens: 0, technicalRounds: 0, finalRounds: 0 } }) === null, 'waiting-for-interview note jhootha conflict nahi')
ok(fu.detectConflictFollowUp({ frustration: { selected: 'Other', note: 'I got an offer last week' }, funnel90d: { applications90d: 300, recruiterScreens: 0, technicalRounds: 0, finalRounds: 0 } })?.followUpKind === 'comment_vs_funnel', 'asal offer note conflict salamat')
ok(fu.detectConflictFollowUp({ funnel90d: { applications90d: true, recruiterScreens: 3 } }) === null, 'boolean funnel fake 1 applications nahi')
ok(fu.detectConflictFollowUp({ funnel90d: { applications90d: '', recruiterScreens: 3 } }) === null, 'empty funnel fake 0 applications nahi')
ok(fu.detectConflictFollowUp({ funnel90d: { applications90d: [5], recruiterScreens: 9 } }) === null, 'array funnel fake number nahi')
ok(fu.detectConflictFollowUp({ funnel90d: { applications90d: 2, recruiterScreens: 5 } })?.followUpKind === 'funnel_impossible', 'asal impossible funnel salamat')
ok(fu.detectConflictFollowUp({ funnel90d: { applications90d: '300', recruiterScreens: '5' }, frustration: 'I apply to lots of jobs, but almost nobody calls me back' })?.followUpKind === 'frustration_vs_funnel', 'numeric string funnel + asal conflict salamat')
const ph = await import('../utils/profileHash.js')
ok(ph.profileHashOf({ a: NaN }) !== ph.profileHashOf({ a: null }), 'NaN vs null hash alag (galat reuse nahi)')
ok(ph.profileHashOf({ a: Infinity }) !== ph.profileHashOf({ a: null }) && ph.profileHashOf({ a: -Infinity }) !== ph.profileHashOf({ a: Infinity }), 'Infinity hash alag')
ok(ph.profileHashOf({ a: -0 }) !== ph.profileHashOf({ a: 0 }), '-0 vs 0 hash alag')
ok(ph.profileHashOf({ a: 10n }).length === 64 && ph.profileHashOf({ a: 10n }) !== ph.profileHashOf({ a: 10 }), 'BigInt hash banta hai, number se alag')
const circ = { a: 1 }; circ.self = circ
ok(ph.profileHashOf(circ).length === 64, 'circular profile hash khaali nahi (duplicate paid risk nahi)')
ok(ph.profileHashOf(JSON.parse('{"__proto__":{"x":1},"a":1}')) !== ph.profileHashOf({ a: 1 }), '__proto__ key gayab nahi, hash alag')
ok(ph.profileHashOf({ a: new Date(0) }) !== ph.profileHashOf({ a: '1970-01-01T00:00:00.000Z' }), 'Date vs string hash alag')
const normal = { name: 'A', skills: ['SQL'], yoe: 3 }
const legacyCanonical = crypto.createHash('sha256').update(JSON.stringify({ name: 'A', skills: ['SQL'], yoe: 3 })).digest('hex')
ok(ph.profileHashOf(normal) === legacyCanonical, 'asal normal profile hash bilkul wahi (stored reuse salamat)')
ok(ph.profileHashOf({ b: 1, a: 2, updatedAt: 999 }) === ph.profileHashOf({ a: 2, b: 1, updatedAt: 111 }), 'key order + volatile strip salamat')
const chunkSrc = fs.readFileSync(new URL('../../src/lib/chunkReload.js', import.meta.url), 'utf8')
ok(chunkSrc.includes('last <= now') && chunkSrc.includes('window.name'), 'chunkReload future timestamp + window.name fallback (source)')
const cr = await import('../../src/lib/chunkReload.js')
ok(cr.isChunkLoadError(new Error('Failed to fetch dynamically imported module')) === true && cr.isChunkLoadError(new Error('boom')) === false, 'chunk error pehchan salamat')
console.log(`ROUND43 ${n}/${n} PASS`)
