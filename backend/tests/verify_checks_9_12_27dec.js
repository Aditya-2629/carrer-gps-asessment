// Points 9-12 tod-phod (27 Dec 2026 IST) — zero-paid mock, koi API nahi.
import fs from 'node:fs'
import { groundSkillsForJd, isSkillGroundedInJd } from '../agents/resume/market/jdGroundingGate27Dec.js'
import { JD_PIPELINE_CONFIG, runBucketFill } from '../jobs/marketJd/jdBucketPipeline.js'
import { extractReportVisibility, leadV2Flags, buildV2Dossier } from '../services/adminV2View.js'
import { buildGamifiedMissionBoard, MISSION_BOARD_ENABLED } from '../services/atlasDeterministicBuilders.js'
import { normalizeAtlasShapes } from '../services/reportGeneration.js'
import { buildCauseDossier } from '../services/dynamicDiagnosis/causeDossier.js'
import { detectConflictFollowUp } from '../../src/lib/followUpQuestion27Dec.js'

let pass = 0, fail = 0
const check = (name, cond) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}`) }

// ── Point 9 grounding ──
const jd = 'Senior Data Analyst. Strong SQL and Python. Build dashboards in Power BI. ' +
  'Experience with JS frameworks a plus. HIPAA compliance required. Stakeholder updates weekly. ' +
  'You will analyse data from claims systems and present findings to leadership teams.'
let g = groundSkillsForJd(['SQL', 'Python', 'Power BI', 'JavaScript', 'HIPAA Compliance', 'Stakeholder Management', 'Data Analysis', 'Kubernetes', 'Snowflake', 'Tableau'], jd)
check('9 asal skill kept (SQL/Python/PowerBI)', ['SQL', 'Python', 'Power BI'].every((s) => g.kept.includes(s)))
check('9 synonym kept (JavaScript~JS, HIPAA Compliance~HIPAA)', g.kept.includes('JavaScript') && g.kept.includes('HIPAA Compliance'))
check('9 token/stem kept (Stakeholder Mgmt, Data Analysis~analyse data)', g.kept.includes('Stakeholder Management') && g.kept.includes('Data Analysis'))
check('9 invented dropped (Kubernetes/Snowflake/Tableau JD mein nahi)', ['Kubernetes', 'Snowflake', 'Tableau'].every((s) => g.dropped.includes(s)))
check('9 chhota JD unverifiable, skill nahi giri', groundSkillsForJd(['SQL'], 'SQL role').kept.length === 1)
check('9 khaali JD/null tod-phod crash nahi', groundSkillsForJd(null, null).kept.length === 0 && groundSkillsForJd(['SQL'], '').kept.length === 1)
check('9 rollback flag gate off = sab kept', groundSkillsForJd(['Kubernetes'], jd, { groundingGate: false }).dropped.length === 0)
check('9 ek-shabd skill JD mein na ho to grounded nahi (Server)', !isSkillGroundedInJd('Server', jd).grounded)
check('9 full-stop wala Python. grounded (tod-phod bug fix)', isSkillGroundedInJd('Python', jd).grounded)
check('9 C# symbol grounded', isSkillGroundedInJd('C#', 'We need a C# developer with .NET experience building APIs for healthcare clients in production systems today.').grounded)

// ── Point 9 paid fallback band ──
check('9 paidFallbackEnabled default BAND', JD_PIPELINE_CONFIG.paidFallbackEnabled === false)
{
  let paidCalls = 0
  const fill = await runBucketFill({
    bucketKey: 'test::3-5',
    scrapeStream: async (onItems) => { const items = Array.from({ length: 10 }, (_, i) => ({ title: 'DA', company: `C${i}`, url: `u${i}` })); onItems(items); return items },
    analyzeFreeBatch: async () => { throw new Error('free chain 429') },
    analyzePaidFallbackBatch: async (b) => { paidCalls++; return { analysedJobs: b } },
  })
  check('9 free fail par paid call 0%', paidCalls === 0 && fill.paidFallbackCount === 0)
  check('9 free fail par flag + analysed-so-far honest', fill.freeFailureCount === 1 && fill.adminFlags[0]?.kind === 'jd_free_analysis_failed' && fill.analysedCount === 0)
}
{
  // Explicit opt-in (Aditya approval) par hi paid chalega — rollback raasta zinda
  let paidCalls = 0
  const fill = await runBucketFill({
    bucketKey: 'test::3-5',
    config: { ...JD_PIPELINE_CONFIG, paidFallbackEnabled: true },
    scrapeStream: async (onItems) => { const items = Array.from({ length: 10 }, (_, i) => ({ title: 'DA', company: `C${i}`, url: `u${i}` })); onItems(items); return items },
    analyzeFreeBatch: async () => { throw new Error('free chain 429') },
    analyzePaidFallbackBatch: async (b) => { paidCalls++; return { analysedJobs: b } },
  })
  check('9 explicit opt-in par paid fallback chala (1 batch)', paidCalls === 1 && fill.analysedCount === 10)
}
{
  const src = fs.readFileSync(new URL('../agents/resume/market/llmJdSkillAnalyzer.js', import.meta.url), 'utf8')
  check('9 analyzer default paid band (allowPaidFallback===true shart)', src.includes('options?.allowPaidFallback === true'))
  check('9 paidFallbackOnly bina approval stop+flag code', src.includes('JD_FREE_FAILED_PAID_DISABLED'))
  check('9 grounding gate analyzer mein wired', src.includes('groundSkillsForJd(candidateSkills'))
}

// ── Point 10 admin visibility ──
{
  const vis = extractReportVisibility({ usedTemplate: true, adminFlags: [{ kind: 'llm_fallback_template' }],
    primary_bottleneck: { isFallback: true }, dynamic_diagnosis: { status: 'ERROR' } })
  check('10 template flag dikha, severity review (urgent nahi)', vis.templateUsed === true && vis.reasons[0].severity === 'review')
  check('10 diagnosis fail flag dikha', vis.diagnosisFlag === true && vis.visibilityPriority === 'review')
  const clean = extractReportVisibility({ usedTemplate: false, dynamic_diagnosis: { status: 'SUCCESS' }, primary_bottleneck: { isFallback: false } })
  check('10 saaf report routine, jhootha alarm nahi', clean.visibilityPriority === 'routine' && clean.templateUsed === false)
  const old = extractReportVisibility({})
  check('10 purani report honest null (pata nahi), invented false nahi', old.templateUsed === null && old.diagnosisFlag === false)
  const flags = leadV2Flags({ aiReport: { usedTemplate: true } })
  check('10 lead queue flags mein templateUsed+needsAdminReview', flags.templateUsed === true && flags.needsAdminReview === true)
  const dossier = buildV2Dossier({ aiReport: { usedTemplate: true, dynamic_diagnosis: { status: 'ERROR' } } })
  check('10 dossier visibility object', dossier.visibility?.templateUsed === true && dossier.visibility?.diagnosisFlag === true)
  check('10 tod-phod null/garbage crash nahi', (() => { try { extractReportVisibility(null); leadV2Flags(null); buildV2Dossier({}); return true } catch { return false } })())
}

// ── Point 11 follow-up ──
{
  const ok = { funnel90d: { applications90d: 120, recruiterScreens: 3, technicalRounds: 1, finalRounds: 0, offers: 0 },
    frustration: { selected: 'I apply to lots of jobs, but almost nobody calls me back', note: '' }, alreadyTried: ['Rewrote resume for ATS'] }
  check('11 takraav nahi = sawal nahi (purana flow)', detectConflictFollowUp(ok) === null)
  const impossible = detectConflictFollowUp({ ...ok, funnel90d: { applications90d: 10, recruiterScreens: 40, technicalRounds: 1, finalRounds: 0, offers: 0 } })
  check('11 impossible funnel par 1 sawal', impossible?.followUpKind === 'funnel_impossible')
  check('11 sawal skip-able + required false', impossible.required === false && impossible.skippable === true && /skip/i.test(impossible.sublabel))
  const frust = detectConflictFollowUp({ ...ok, funnel90d: { applications90d: 120, recruiterScreens: 9, technicalRounds: 2, finalRounds: 0, offers: 0 } })
  check('11 frustration-vs-funnel takraav pakda', frust?.followUpKind === 'frustration_vs_funnel')
  const comment = detectConflictFollowUp({ funnel90d: { applications90d: 50, recruiterScreens: 0, technicalRounds: 0, finalRounds: 0, offers: 0 },
    frustration: { selected: 'Other', note: 'In my final round interview they rejected me over salary' }, alreadyTried: [] })
  check('11 comment-vs-funnel takraav pakda', comment?.followUpKind === 'comment_vs_funnel')
  const tried = detectConflictFollowUp({ ...ok, alreadyTried: ['Nothing structured yet', 'Rewrote resume for ATS'] })
  check('11 alreadyTried takraav pakda', tried?.followUpKind === 'already_tried_conflict')
  check('11 rollback enabled=false = sawal band', detectConflictFollowUp({ funnel90d: { applications90d: 1, recruiterScreens: 9 } }, { enabled: false }) === null)
  check('11 tod-phod garbage crash nahi', (() => { try { detectConflictFollowUp(null); detectConflictFollowUp({ funnel90d: 'x', frustration: 42, alreadyTried: 'y' }); return true } catch { return false } })())
  const dossier = buildCauseDossier({ answers: { ...ok, conflictFollowUp: 'Calls are from consultancies, not real companies' }, targetRole: 'Data Analyst' })
  check('11 follow-up jawab dossier evidence mein', JSON.stringify(dossier.evidence).includes('consultancies'))
  const shell = fs.readFileSync(new URL('../../src/components/assessment/AssessmentShell.jsx', import.meta.url), 'utf8')
  check('11 shell mein wired (dynamic step)', shell.includes('detectConflictFollowUp'))
}

// ── Point 12 mission board guard ──
{
  check('12 MISSION_BOARD_ENABLED default band', MISSION_BOARD_ENABLED === false)
  check('12 builder galti se wire ho to bhi null', buildGamifiedMissionBoard([{ title: 'Do X thing now please' }], 1, 80) === null)
  const report = { mission_board: { xp_level: 'Level 3', missions: [{ title: 'Drill coding assessments' }] } }
  normalizeAtlasShapes(report, {})
  check('12 LLM mission_board bheje to strip + flag', report.mission_board === null && report.missionBoardStripped === true)
  const prompt = fs.readFileSync(new URL('../utils/geminiPrompt.js', import.meta.url), 'utf8')
  check('12 prompt schema se mission_board hata (token bhi bacha)', !prompt.includes('"mission_board"'))
  const rg = fs.readFileSync(new URL('../services/reportGeneration.js', import.meta.url), 'utf8')
  check('12 completeness keys mein mission_board nahi', !/ATLAS_SCHEMA_KEYS = \[[^\]]*'mission_board'/.test(rg))
}

console.log(`\nTOTAL pass=${pass} fail=${fail} passRate=${Math.round(pass / (pass + fail) * 1000) / 10}%`)
process.exit(fail ? 1 : 0)
