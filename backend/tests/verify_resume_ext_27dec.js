// Resume upload: only PDF, DOC, DOCX extensions allowed (27 Dec 2026).
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8')

let pass = 0, fail = 0
const check = (name, cond) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}`) }

// Same predicate the frontend + backend filters use.
const isAllowedExt = (name) => {
  const n = (name || '').toLowerCase()
  return n.endsWith('.pdf') || n.endsWith('.docx') || n.endsWith('.doc')
}
for (const ok of ['resume.pdf', 'Resume.PDF', 'resume.doc', 'resume.DOCX', 'my.resume.v2.docx', 'a.doc.pdf'])
  check(`allow ${ok}`, isAllowedExt(ok))
for (const bad of ['resume.txt', 'resume.png', 'resume.jpg', 'resume.zip', 'resume', 'resume.pdf.exe', 'resume.pdf.txt', 'resume.rtf', 'resume.odt', '.pdfx', ''])
  check(`reject ${bad || '(empty)'}`, !isAllowedExt(bad))

const fe = read('src/components/ui/FileUpload.jsx')
check('frontend accept has no txt', !fe.includes('.txt') && !fe.includes('text/plain'))
check('frontend rejects on extension alone', fe.includes('if (!isAllowedExt)'))
check('frontend simple English error', fe.includes('Please upload your resume as a PDF, DOC, or DOCX file. Other file types are not allowed.'))

for (const route of ['backend/routes/assessmentRoutes.js', 'backend/routes/resumeAgentRoutes.js', 'backend/routes/linkedinAgentRoutes.js']) {
  const s = read(route)
  check(`${route} no txt allowed`, !s.includes(".txt") && !s.includes('text/plain'))
  check(`${route} extension-only filter`, s.includes("endsWith('.pdf')") && s.includes("endsWith('.docx')") && s.includes("endsWith('.doc')"))
  check(`${route} simple English error`, s.includes('Only PDF, DOC, and DOCX files are allowed.'))
  check(`${route} mime alone cannot pass`, !/allowed\w*\.includes\(file\.mimetype\)/.test(s))
}

console.log(`\n${pass}/${pass + fail} passed (${Math.round((pass / (pass + fail)) * 100)}%)`)
process.exit(fail ? 1 : 0)
