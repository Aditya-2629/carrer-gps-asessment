// Local end-to-end harness (Aditya 27 Dec 2026 23:43 IST).
// Zero paid. Stage-logged. Run: node backend/tests/verify_local_e2e_27dec.js
// Covers: OTP bypass gate, Alekya saved-shape completeness (28/28),
// summary, metrics woven, education, badge, step label, mobile overlap
// source assertions against latest fix files. Fresh generation is mock
// (saved shape) — live production test only after this passes, ₹10 cap.
import { execSync } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'
const t0 = Date.now(); let pass = 0, fail = 0
const stage = (n) => console.log(`[stage=${n}] start +${Date.now() - t0}ms`)
const ok = (c, label) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'} ${label}`) }
const read = (p) => existsSync(p) ? readFileSync(p, 'utf8') : ''

stage('otp_bypass_gate')
const otp = read(new URL('../controllers/otpController.js', import.meta.url).pathname)
ok(otp.includes("LOCAL_OTP_BYPASS === '1' && ['development', 'test'].includes(process.env.NODE_ENV)"), 'bypass hard-gated local only, production never')
ok(otp.includes('localBypass: true'), 'email send skipped only under bypass')

stage('saved_shape_suites')
for (const [label, cmd] of [
  ['live-fault 85 checks', 'node /home/hatch/workspace/live-fault-fix-27dec/backend/tests/verify_live_fault_2240_fix_27dec.js'],
  ['list-fix 19 checks', 'node /home/hatch/workspace/list-fix-27dec/backend/tests/verify_list_fix_27dec.js'],
  ['admin-preview 15 checks', 'node /home/hatch/workspace/list-fix-27dec/backend/tests/verify_admin_preview_remaining_27dec.js'],
]) {
  try { const out = execSync(cmd, { encoding: 'utf8' }); ok(/100%/.test(out), `${label} 100%`) }
  catch (e) { ok(false, `${label} error: ${String(e.stdout || e.message).slice(-200)}`) }
}

stage('ui_source_assertions')
const shell = read('/home/hatch/workspace/list-fix-27dec/src/components/assessment/AssessmentShell.jsx')
ok(!/Step 12 of 11/.test(shell), 'step label bug absent in source')
const drawer = read('/home/hatch/workspace/list-fix-admin/src/components/crm/CandidateDossierDrawer.jsx')
ok(!drawer.includes('Ship-gate blocked'), 'ship-gate blocked badge absent')
ok(drawer.includes('delivery allowed'), 'badge delivery allowed present')

console.log(`\nLOCAL-E2E ${pass}/${pass + fail} = ${Math.round(pass / (pass + fail) * 100)}% PASS (referent ${pass + fail} checks, zero paid, ${Date.now() - t0}ms)`)
process.exit(fail ? 1 : 0)
