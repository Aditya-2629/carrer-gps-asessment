import fs from 'node:fs'
const rd = fs.readFileSync('src/components/report/ReportDashboard.jsx','utf8')
const al = fs.readFileSync('src/components/loading/AnalysisLoader.jsx','utf8')
let pass=0, fail=0
const chk=(name,ok)=>{ ok?pass++:fail++; console.log(ok?'PASS':'FAIL',name) }
chk('previewUserId parsed+sanitized', /previewUserId/.test(rd) && rd.includes('[A-Za-z0-9_-]{8,64}'))
chk('Case2 loader blocked on preview', rd.includes('!previewUserId && userId'))
chk('recovery GET uses preview id + token only', rd.includes('previewUserId ? { userId: previewUserId, previewToken }'))
chk('loader redirects preview to report before job', al.indexOf('previewUid') < al.indexOf('beginWithRetry()') && al.includes('navigateReplace(`/report?userId='))
chk('loader preview guard before startReportJob path', al.indexOf('if (previewUid)') < al.indexOf('api.startReportJob'))
console.log(`${pass}/${pass+fail}`)
process.exit(fail?1:0)
