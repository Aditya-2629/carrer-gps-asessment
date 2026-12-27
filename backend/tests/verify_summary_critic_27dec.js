// Summary critic tod-phod (27 Dec 2026 IST 03:09, Aditya): overview
// coverage, proven skill, metric, tool-list, khaali, lambai — har
// kharab case pakda jaye, achha case pass ho, exact fix mile.
import { measureSummaryCoverage, buildSummaryOverviewInstruction, summaryCriticPacket }
  from '../agents/resume/synthesis/summaryCritic27Dec.js'
import { buildCriticMessages } from '../agents/resume/validation/rewriteCritic.js'

let pass = 0, total = 0
const check = (name, cond) => { total++; if (cond) pass++; else console.log('FAIL', name) }

const bullets = [
  { bulletId: 'b1', original: 'Built SQL and Python dashboards cutting reporting time by 30% for claims teams', rewritten: 'SQL and Python dashboards cut reporting time by 30% for claims teams' },
  { bulletId: 'b2', original: 'Power BI views track PMPM for 200K+ patient records', rewritten: 'Power BI views track PMPM across 200K+ patient records' },
]
const skills = ['SQL', 'Python', 'Power BI', 'Snowflake']
const good = 'Healthcare data analyst working on claims and clinical operations for a national payer. SQL and Python pipelines feed Power BI dashboards that replaced about 25 hours a month of manual reporting, and utilization views now guide monthly business reviews across regions.'
const base = { bullets, skills, targetRole: 'Healthcare Data Analyst' }

const g = measureSummaryCoverage({ summary: good, ...base })
check('achhi summary coverage 100%', g.coveragePct === 100 && g.ok)
check('proven skill 2+', g.inSummarySkills.length >= 2)
check('metric mila', g.resultNumbers.length >= 1)

const noMetric = measureSummaryCoverage({ summary: good.replace('about 25 hours a month', 'a large amount'), ...base })
check('metric gayab pakda', noMetric.issues.some((i) => i.slot === 'metric'))
check('metric fix mein bullet number', noMetric.issues.find((i) => i.slot === 'metric')?.fix.includes('30%'))

const toolList = measureSummaryCoverage({ summary: 'Skilled in SQL, Python, Power BI and Tableau with experience across healthcare claims, clinical operations and payer reporting programs, building dashboards and pipelines that replaced about 25 hours a month of manual reporting work for regional teams.', ...base })
check('tool-list shuruaat pakdi', toolList.toolListOpener && toolList.issues.some((i) => i.slot === 'not_tool_list'))

const khaali = measureSummaryCoverage({ summary: good.replace('Healthcare data analyst', 'Results-driven healthcare data analyst with a proven track record'), ...base })
check('khaali phrase pakda', khaali.issues.some((i) => i.slot === 'no_khaali'))

const short = measureSummaryCoverage({ summary: 'Healthcare data analyst. SQL and Python dashboards cut reporting by 30%.', ...base })
check('chhoti summary pakdi', short.issues.some((i) => i.slot === 'words'))

const long = measureSummaryCoverage({ summary: `${good} ${good}`, ...base })
check('lambi summary pakdi', long.issues.some((i) => i.slot === 'words'))

const noSkill = measureSummaryCoverage({ summary: 'Healthcare data analyst working on claims and clinical operations for a national payer, building reporting that replaced about 25 hours a month of manual work and guiding monthly business reviews with utilization and quality views across regional programs and teams.', ...base })
check('skill gayab pakda', noSkill.issues.some((i) => i.slot === 'skills'))
check('skill fix mein proven naam', noSkill.issues.find((i) => i.slot === 'skills')?.fix.includes('SQL'))

const wallOnly = measureSummaryCoverage({ summary: good.replace('SQL and Python', 'Snowflake and Databricks'), ...base })
check('wall-only skill summary mein ginna nahi', !wallOnly.inSummarySkills.includes('Snowflake'))

const noRole = measureSummaryCoverage({ summary: 'Reporting specialist building dashboards for regional programs and monthly reviews. SQL and Python pipelines feed Power BI views that replaced about 25 hours a month of manual reporting, and utilization tracking now guides business decisions across teams and service lines every month.', ...base })
check('role/domain gayab pakda', noRole.issues.some((i) => i.slot === 'role_domain'))

check('writer instruction overview bolti hai', buildSummaryOverviewInstruction().includes('overview'))
const packet = summaryCriticPacket(g)
check('packet chhota hai', JSON.stringify(packet).length < 400)

const msgs = buildCriticMessages({ summary: good, bullets, brief: { claimedSkills: skills }, targetRole: 'Healthcare Data Analyst' })
check('critic call mein packet piggyback', msgs[1].content.includes('"summaryCoverage"'))
check('critic system mein summary rule', msgs[0].content.includes('Summary overview'))

console.log(`summary-critic tod-phod: ${pass}/${total} = ${Math.round(100 * pass / total)}%`)
process.exit(pass === total ? 0 : 1)
