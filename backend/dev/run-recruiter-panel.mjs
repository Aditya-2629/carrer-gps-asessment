#!/usr/bin/env node
// Dev-only recruiter panel runner. It will not run in production
// at all (the guard is in the module). No live API call.
//
// Run:
//   node backend/dev/run-recruiter-panel.mjs --four-real
//   node backend/dev/run-recruiter-panel.mjs --input resume.json --jd-labels "SQL,Python" --out panel.json
//   node backend/dev/run-recruiter-panel.mjs --input resume.txt
//   node backend/dev/run-recruiter-panel.mjs --input resume.json --seat-answers answers.json
import fs from 'fs'
import path from 'path'
import { runRecruiterPanel, formatPanelSummary, parseResumeText, assertDevOnly }
  from './recruiterPanelHarness.js'

assertDevOnly() // if production, it will stop right here

const args = process.argv.slice(2)
const get = (flag) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : null }

const FOUR_REAL = [
  { key: 'alekya-maddu', jdLabels: ['React','TypeScript','Node.js','Java','Spring Boot','REST APIs','WCAG 2.1 AA','Section 508','JWT','OAuth 2.0','Docker','Kubernetes','CI/CD','AWS','Azure','MongoDB','PostgreSQL','Microservices','Agile','RAG'] },
  { key: 'sanjana-nalluru', jdLabels: ['SQL','Python','Power BI','Tableau','Snowflake','HEDIS','HIPAA','ICD-10','CPT/HCPCS','DRG','Medicare','Medicaid','DAX','Data Quality','Data Modeling','AWS Glue','PMPM','Value-Based Care','ETL','Root Cause Analysis'] },
  { key: 'haswanth-valluru', jdLabels: ['SQL','Power BI','Python','Snowflake','dbt','Inventory Management','Process Improvement','DAX','Airflow','Statistics'] },
  { key: 'sahil-healthcare-ba', jdLabels: ['Medicaid','Medicare','Claims Adjudication','Prior Authorization','UAT','BRD','EDI X12 837/835','HL7','FHIR','HIPAA','HEDIS','SQL','Power BI','DAX','Agile','Requirements Gathering','Process Improvement','Data Quality','JIRA','Azure DevOps'] },
]

function loadResume(file) {
  const raw = fs.readFileSync(file, 'utf8')
  return file.endsWith('.json') ? JSON.parse(raw) : parseResumeText(raw)
}

if (args.includes('--four-real')) {
  const dir = get('--dir') || path.join(process.env.HOME, 'workspace/your_files/other-candidates-run')
  const results = {}
  for (const c of FOUR_REAL) {
    const resume = loadResume(path.join(dir, `${c.key}-clean.json`))
    const verify = JSON.parse(fs.readFileSync(path.join(dir, 'verify-four-real.json'), 'utf8'))
    const v = verify[c.key] || {}
    const result = runRecruiterPanel(resume, {
      jdLabels: c.jdLabels, boldSpans: v.boldSpans ?? [],
      links: v.pdfLinks ?? null, sections: v.sections ?? null,
      strandedHeadings: v.strandedHeadings ?? [], pages: v.cleanPages ?? resume.document?.pageCount ?? null,
    })
    results[c.key] = result
    console.log(formatPanelSummary(result), '\n')
  }
  const out = get('--out') || path.join(dir, 'recruiter-panel-verify.json')
  fs.writeFileSync(out, JSON.stringify(results, null, 2))
  console.log(`Panel JSON likha: ${out}`)
} else if (get('--input')) {
  const resume = loadResume(get('--input'))
  const seatAnswers = get('--seat-answers')
    ? JSON.parse(fs.readFileSync(get('--seat-answers'), 'utf8')) : null
  const result = runRecruiterPanel(resume, {
    jdLabels: (get('--jd-labels') || '').split(',').map((x) => x.trim()).filter(Boolean),
    seatAnswers,
  })
  console.log(formatPanelSummary(result))
  if (get('--out')) {
    fs.writeFileSync(get('--out'), JSON.stringify(result, null, 2))
    console.log(`Panel JSON likha: ${get('--out')}`)
  }
} else {
  console.log('Use: --four-real | --input <resume.json|resume.txt> [--jd-labels "SQL,Python"] [--seat-answers answers.json] [--out panel.json]')
  process.exit(1)
}
