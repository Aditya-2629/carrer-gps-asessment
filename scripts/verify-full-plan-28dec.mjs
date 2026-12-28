import fs from 'node:fs'
const web = fs.readFileSync('src/components/report/RoadmapTimeline.jsx', 'utf8')
const pdf = fs.readFileSync('src/components/pdf/CareerReportPdf.jsx', 'utf8')
const checks = [
  ['web no show-days button', !/Show Days|Hide Days|showRestOfWeek/.test(web)],
  ['web no show-goals button', !/Show 60-day|showLaterGoals/.test(web)],
  ['web no view switcher hiding plan', !/activeView/.test(web)],
  ['web all capped days visible', web.includes('const visibleDays = cappedWeek')],
  ['web all milestones visible', web.includes('{aiMilestones.map')],
  ['pdf all seven days', pdf.includes(': sevenDayTasksAll') && !pdf.includes('sevenDayTasksAll.slice(0, 3)')],
  ['pdf no remaining-days note', !/day-steps come after/.test(pdf)],
  ['pdf heading full plan', pdf.includes('Your 7-Day Plan') && !pdf.includes('Your First 3 Days')],
]
let fail = 0
for (const [name, ok] of checks) { console.log(ok ? 'PASS' : 'FAIL', name); if (!ok) fail++ }
console.log(`${checks.length - fail}/${checks.length} pass`)
process.exit(fail ? 1 : 0)
