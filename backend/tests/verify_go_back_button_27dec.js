// Go back and try again button (27 Dec 2026 IST, Aditya live test).
// Bug: error screen sits on /report/:id; App keeps report route from URL,
// so setPhase(ASSESSMENT) alone re-rendered the same error screen.
// Fix: also navigateTo('/') with step 0 (upload), saved answers untouched.
// Browser tod-phod (headless Chromium, mock /api 502): old code click ->
// stayed /report/test123 FAIL; fixed click -> '/' + "Upload your resume"
// + saved formData intact PASS. Zero paid calls.
const fs = require('fs')
const path = require('path')
const root = path.join(__dirname, '..', '..')
const loader = fs.readFileSync(path.join(root, 'src/components/loading/AnalysisLoader.jsx'), 'utf8')
const boundary = fs.readFileSync(path.join(root, 'src/components/report/ReportErrorBoundary.jsx'), 'utf8')
let pass = 0, fail = 0
const check = (name, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ' ' + name); ok ? pass++ : fail++ }

const btn = loader.slice(loader.indexOf('Go back and try again') - 700, loader.indexOf('Go back and try again'))
check('loader button sets step 0', btn.includes('setCurrentStep(0, -1)'))
check('loader button sets assessment phase', btn.includes('setPhase(PHASES.ASSESSMENT)'))
check("loader button navigates to '/' (leaves /report/:id)", btn.includes("navigateTo('/')"))
check('loader button does not reset saved answers', !btn.includes('reset()'))
check('boundary retest sets step 0', boundary.includes('setCurrentStep(0, -1)'))
check("boundary retest navigates to '/'", boundary.includes("navigateTo('/')"))
check('boundary imports navigateTo', boundary.includes("from '../../lib/navigation'"))

console.log(`\n${pass}/${pass + fail} pass`)
process.exit(fail ? 1 : 0)
