/**
 * Local/Oracle supervisor (25 Dec 2026 auto-recovery): server process
 * crash/kill ho jaye to apne aap dobara utha deta hai, backoff ke saath.
 *
 * Render par ye NAHI chahiye — Render crashed instance khud restart
 * karta hai. Oracle VM par systemd (Restart=always) isse behtar hai;
 * ye script wahan ke liye hai jahan systemd setup abhi nahi hai, aur
 * local test mein yahi mechanism prove hota hai.
 *
 * Usage: node scripts/supervise.js [command...]   (default: npm start wala server)
 * Env: SUPERVISE_MAX_RESTARTS (default 10), SUPERVISE_WINDOW_MS
 *      (default 10 min) — window mein isse zyada crash = ruk jao,
 *      crash-loop mein CPU/DB hammer mat karo; host/monitor ko dikhega.
 */
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const backendDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const args = process.argv.slice(2)
const command = args.length ? args[0] : process.execPath
const commandArgs = args.length
  ? args.slice(1)
  : ['--dns-result-order=ipv4first', path.join(backendDir, 'server.js')]

const maxRestarts = Number.parseInt(process.env.SUPERVISE_MAX_RESTARTS || '', 10) || 10
const windowMs = Number.parseInt(process.env.SUPERVISE_WINDOW_MS || '', 10) || 10 * 60 * 1000

let child = null
let stopping = false
const restartTimes = []

function start() {
  child = spawn(command, commandArgs, { cwd: backendDir, stdio: 'inherit', env: process.env })
  console.log(`[Supervise] Server shuru (pid ${child.pid})`)
  child.on('exit', (code, signal) => {
    if (stopping) return
    const now = Date.now()
    while (restartTimes.length && now - restartTimes[0] > windowMs) restartTimes.shift()
    restartTimes.push(now)
    console.error(
      `[Supervise] Server band ho gaya (code=${code} signal=${signal}) — restart ${restartTimes.length}/${maxRestarts}`,
    )
    if (restartTimes.length > maxRestarts) {
      console.error('[Supervise] Bahut zyada crash — ruk raha hoon, asal wajah theek karo.')
      process.exit(1)
    }
    const delay = Math.min(30_000, 1000 * 2 ** Math.min(restartTimes.length - 1, 5))
    setTimeout(start, delay)
  })
}

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    stopping = true
    child?.kill(signal)
    setTimeout(() => process.exit(0), 500).unref()
  })
}

start()
