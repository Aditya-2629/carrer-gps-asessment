/**
 * Tod-phod: backend freeze/sleep fix (27 Dec 2026).
 * 1. adminCache stale fallback returns last payload after TTL expiry.
 * 2. Supervisor kills + reforks a worker whose event loop is frozen
 *    (heartbeat stops) — simulated with a fake server.js that spins.
 * 3. server.js opens the port before Mongo connect (listen-first) and
 *    package.json start runs the supervisor.
 */
import assert from 'node:assert'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { adminCacheSet, adminCacheGet, adminCacheGetStale, adminCacheClear } from '../utils/adminCache.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const backend = path.join(here, '..')

// 1. stale cache
adminCacheClear()
adminCacheSet('llm-quotas', { success: true, summary: { totalSpendUsd: 1 } })
assert.equal(adminCacheGet('llm-quotas', 1)?.success, true)
await new Promise((r) => setTimeout(r, 10))
assert.equal(adminCacheGet('llm-quotas', 1), null, 'expired entry is a miss')
assert.equal(adminCacheGetStale('llm-quotas')?.summary.totalSpendUsd, 1, 'stale still served')
assert.equal(adminCacheGetStale('never-set'), null)
console.log('PASS stale-cache fallback')

// 2. listen-first + supervisor start (static wiring proof)
const serverSrc = fs.readFileSync(path.join(backend, 'server.js'), 'utf8')
assert.ok(serverSrc.indexOf('app.listen(PORT') < serverSrc.indexOf('await connectWithRetry'),
  'port opens before Mongo connect')
assert.ok(serverSrc.includes("process.send({ type: 'heartbeat' })"), 'heartbeat wired')
assert.ok(serverSrc.includes('retryAfterSeconds: 5'), 'fast 503 while starting')
const pkg = JSON.parse(fs.readFileSync(path.join(backend, 'package.json'), 'utf8'))
assert.equal(pkg.scripts.start, 'node supervisor.js')
console.log('PASS listen-first + heartbeat + supervisor start')

// 3. frozen worker is killed and reforked
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'watchdog-'))
fs.copyFileSync(path.join(backend, 'supervisor.js'), path.join(tmp, 'supervisor.js'))
fs.writeFileSync(path.join(tmp, 'server.js'), `
  if (process.send) setInterval(() => process.send({ type: 'heartbeat' }), 200)
  console.log('FAKE_WORKER_UP pid=' + process.pid)
  setTimeout(() => { console.log('FAKE_WORKER_FREEZING'); while (true) {} }, 800)
`)
const child = spawn(process.execPath, [path.join(tmp, 'supervisor.js')], {
  env: { ...process.env, WATCHDOG_STALE_MS: '2000', WATCHDOG_BOOT_GRACE_MS: '500', KEEP_ALIVE: 'off' },
})
let out = ''
child.stdout.on('data', (d) => { out += d })
child.stderr.on('data', (d) => { out += d })
const deadline = Date.now() + 20_000
while (Date.now() < deadline) {
  const ups = (out.match(/FAKE_WORKER_UP/g) || []).length
  if (ups >= 2 && out.includes('Event loop frozen')) break
  await new Promise((r) => setTimeout(r, 250))
}
child.kill('SIGKILL')
assert.ok(out.includes('Event loop frozen'), `watchdog detected freeze:\n${out}`)
assert.ok((out.match(/FAKE_WORKER_UP/g) || []).length >= 2, `worker reforked:\n${out}`)
console.log('PASS watchdog kills frozen worker and reforks')
console.log('ALL PASS verify_backend_freeze_fix_27dec')
