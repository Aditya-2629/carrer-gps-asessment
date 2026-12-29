/**
 * Supervisor + watchdog + keep-alive (27 Dec 2026, Aditya: "admin panel
 * khul hi nahi raha, backend so ja raha hai kya, permanent fix kyun nahi").
 *
 * Root cause found in Render logs that night, two failure shapes:
 *  1. Render free spins the instance down after ~15 min without inbound
 *     HTTP. Internal timers (market scheduler) do NOT count as traffic, so
 *     logs simply stop. The next request then pays a full cold start:
 *     heavy imports + Mongo connect BEFORE listen meant /health/live took
 *     60-90s+, the Vercel admin proxy gave up first -> HTTP 502 on
 *     /api/admin/leads and /api/admin/telemetry/llm-calls-and-quotas,
 *     Overview showed zeros. This supervisor pings the public URL every
 *     10 min (inbound traffic) so the instance does not sleep.
 *  2. A main-thread spin (the PDF freezes earlier that evening) stops the
 *     event loop: scheduler ticks stop, /health/live (a sync handler)
 *     times out, and nothing ever restarts the process. The worker sends
 *     a heartbeat every 5s; if the primary hears nothing for 45s the loop
 *     is provably stuck, so the primary kills and reforks the worker.
 *     Orphan report jobs are recovered by the existing stuck-job sweep.
 *
 * The primary imports nothing heavy (512MB free instance): it only forks
 * server.js via cluster, watches heartbeats and pings keep-alive.
 * Kill switches: WATCHDOG=off (no heartbeat kill), KEEP_ALIVE=off.
 */
import cluster from 'node:cluster'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const HEARTBEAT_STALE_MS = Number(process.env.WATCHDOG_STALE_MS) || 45_000
const BOOT_GRACE_MS = Number(process.env.WATCHDOG_BOOT_GRACE_MS) || 120_000
const KEEP_ALIVE_MS = Number(process.env.KEEP_ALIVE_MS) || 10 * 60_000
const watchdogOn = !['0', 'false', 'no', 'off'].includes(
  String(process.env.WATCHDOG || 'on').trim().toLowerCase(),
)
const keepAliveOn = !['0', 'false', 'no', 'off'].includes(
  String(process.env.KEEP_ALIVE || 'on').trim().toLowerCase(),
)

const maxOldSpaceMb = Number(process.env.NODE_MAX_OLD_SPACE_MB) || 384
const workerWarnRssMb = Number(process.env.WORKER_WARN_RSS_MB) || 340

cluster.setupPrimary({
  exec: path.join(here, 'server.js'),
  execArgv: ['--dns-result-order=ipv4first', `--max-old-space-size=${maxOldSpaceMb}`],
})

let worker = null
let lastHeartbeatAt = 0
let workerStartedAt = 0
let restartCount = 0
let shuttingDown = false

function forkWorker() {
  workerStartedAt = Date.now()
  lastHeartbeatAt = Date.now()
  worker = cluster.fork()
  worker.on('message', (msg) => {
    if (msg && msg.type === 'heartbeat') {
      lastHeartbeatAt = Date.now()
      const rssMb = Number(msg.rssMb)
      if (Number.isFinite(rssMb) && rssMb >= workerWarnRssMb) {
        console.warn(`[Supervisor] Worker memory high rss=${rssMb}MB heap=${msg.heapMb ?? '?'}MB (limit=${maxOldSpaceMb}MB)`)
      }
    }
  })
  worker.on('exit', (code, signal) => {
    console.error(`[Supervisor] Worker exited code=${code} signal=${signal} restarts=${restartCount}`)
    if (shuttingDown) return
    restartCount += 1
    // Backoff so a crash loop does not burn the whole CPU quota.
    const delay = Math.min(30_000, 1000 * 2 ** Math.min(restartCount, 5))
    setTimeout(forkWorker, delay) // ref: primary must stay alive to refork
  })
  console.log(`[Supervisor] Worker forked pid=${worker.process.pid} watchdog=${watchdogOn} keepAlive=${keepAliveOn}`)
}

forkWorker()

if (watchdogOn) {
  setInterval(() => {
    if (!worker || worker.isDead()) return
    const now = Date.now()
    if (now - workerStartedAt < BOOT_GRACE_MS && lastHeartbeatAt <= workerStartedAt) return
    if (now - lastHeartbeatAt > HEARTBEAT_STALE_MS) {
      console.error(
        `[Supervisor] Event loop frozen: no heartbeat for ${Math.round((now - lastHeartbeatAt) / 1000)}s — killing worker for restart`,
      )
      lastHeartbeatAt = now // do not kill the fresh worker on the next tick
      worker.kill('SIGKILL')
    }
  }, 5000) // ref: primary must stay alive while worker runs
}

if (keepAliveOn) {
  const publicUrl = process.env.RENDER_EXTERNAL_URL || process.env.PUBLIC_BACKEND_URL
  if (publicUrl) {
    const ping = async () => {
      try {
        const res = await fetch(`${publicUrl.replace(/\/$/, '')}/health/live`, {
          signal: AbortSignal.timeout(15_000),
        })
        console.log(`[Supervisor] Keep-alive ping ${res.status}`)
      } catch (err) {
        console.warn('[Supervisor] Keep-alive ping failed:', err?.message || err)
      }
    }
    setInterval(ping, KEEP_ALIVE_MS).unref?.()
  } else {
    console.log('[Supervisor] Keep-alive skipped: RENDER_EXTERNAL_URL not set (local run)')
  }
}

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    shuttingDown = true
    if (worker && !worker.isDead()) worker.kill(signal)
    setTimeout(() => process.exit(0), 12_000).unref?.()
  })
}
