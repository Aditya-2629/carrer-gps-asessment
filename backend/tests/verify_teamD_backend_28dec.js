/**
 * Team D backend reliability tod-phod — 28 Dec 2026 overnight, zero paid.
 * Referent: har check neeche ginna hai; % = pass/total checks.
 * Run: node backend/tests/verify_teamD_backend_28dec.js
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { formatCodeErrorReasons, formatShipGateReasons } from '../utils/qualityGateLog.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const src = (rel) => fs.readFileSync(path.join(root, rel), 'utf8')
let pass = 0, total = 0
const check = (name, ok) => { total++; if (ok) pass++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`) }

// qualityGate exact reasons: 8 errors -> 8 reasons, type+bullet+detail
const eight = Array.from({ length: 8 }, (_, i) => ({
  type: `err_${i}`, bulletId: `b${i}`, detail: `reason number ${i} exact`,
}))
const formatted = formatCodeErrorReasons(eight)
check('codeErrors=8 ke 8 exact reasons', formatted.split(' | ').length === 8
  && eight.every((e) => formatted.includes(`${e.type}@${e.bulletId}: ${e.detail}`)))
check('empty errors = none', formatCodeErrorReasons([]) === 'none' && formatCodeErrorReasons(null) === 'none')
check('lambi detail truncate, type safe', formatCodeErrorReasons([{ type: 'x', detail: 'y'.repeat(500) }]).length < 200)
check('shipGate reasons join', formatShipGateReasons({ reasons: ['code_tense', 'critic_unresolved'] }) === 'code_tense,critic_unresolved')
check('shipGate empty = none', formatShipGateReasons(null) === 'none')

const fwr = src('backend/agents/resume/synthesis/fullResumeRewrite.js')
check('writer qualityGate exact reasons log', fwr.includes('qualityGate codeErrorReasons') && fwr.includes('formatCodeErrorReasons(checks.errors)'))
check('writer shipGate reasons log', fwr.includes('shipGateReasons='))
const qa = src('backend/agents/resume/validation/resumeQaCritic.js')
check('QA critic exact reasons log', qa.includes('[ResumeQACritic] codeErrorReasons'))

const rg = src('backend/services/reportGeneration.js')
check('lane fail stage log + rethrow', rg.includes('stage=${stage} fail') && rg.includes('throw err'))
check('dynamic_diagnosis stage start/end/fail', rg.includes("stageLog('dynamic_diagnosis', 'start')")
  && rg.includes("stageLog('dynamic_diagnosis', 'end'") && rg.includes('stage=dynamic_diagnosis fail'))

const ac = src('backend/controllers/assessmentController.js')
check('saveAnswers catch 503 retryable', ac.includes("code: 'SAVE_ANSWERS_RETRY'") && ac.includes('res.status(503)'))
check('saveAnswers raw error leak band', !ac.includes("res.status(400).json({ message: error.message"))

const an = src('backend/routes/analyticsRoutes.js')
check('analytics malformed city safe decode', an.includes('catch { updateFields.city = String(city)'))
check('analytics non-fatal 200', an.includes("return res.status(200).json({ ok: false })"))

const hc = src('backend/services/healthCheck.js')
check('health ping retry chhota 2s', hc.includes('pingOnce(2000)'))
check('health false-alarm log', hc.includes('false alarm tha'))

const jb = src('backend/services/joinedBackend.js')
check('joined prep PDF worker path', jb.includes('renderPrepDesignPdfBuffer(prepDesignData)'))
check('joined main-thread prep render band', !jb.includes('await renderPrepDesignPdf('))

console.log(`\nTEAM-D ${pass}/${total} = ${Math.round((pass / total) * 100)}% PASS (referent: ${total} checks), zero paid`)
process.exit(pass === total ? 0 : 1)
