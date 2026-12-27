// TeamA joined backend (24 Dec 2026, local copy only, no push).
// Fix: reportGeneration.js ran synthesis+actionPlan+resumeWriter in
// Promise.all BEFORE dynamic diagnosis, so diagnosis fed nothing except
// a post-hoc bottleneck overwrite; LinkedIn one-score agent was absent
// from the slice (scraped profile discarded unless precomputed agent
// existed); prep (wiredResumePipeline) was never called by report flow.
// Order here: diagnosis -> resume writer -> LinkedIn one-score ->
// action plan -> unified synthesis -> prep. Each stage consumes the
// previous stage's output. USP up: metrics/wall/JD coverage untouched;
// diagnosis guidance only steers emphasis, never cuts content.
// LLM lanes are injected (deps); no silent stand-in in production path:
// missing generateFn = labelled degraded/fallback, never fake success.
import { runDynamicDiagnosisDirect, applyDynamicDiagnosisToReport } from './dynamicDiagnosis/dynamicDiagnosisDirect.js'
import { runFullResumeRewritePass, runWriterRetryPass } from '../agents/resume/synthesis/fullResumeRewrite.js'
import { runQualityLanes, structuredResumeFromWriter } from '../agents/resume/validation/qualityLanes.js'
import { analyzeLinkedInProfile, evaluateLinkedIn } from '../agents/linkedin/linkedinAgent.js'
import { buildDeterministicOptimizations, ensureOpenToWorkInHeadlines } from '../agents/linkedin/linkedinSynthesis.js'
import { runWiredPipeline } from './wiredResumePipeline.js'
import { realisticApplicationTarget, extractCandidateComment } from './wireupGuards.js'
import { computeEvidenceScore } from './dynamicDiagnosis/evidenceScore.js'
import { buildPrepBrief } from './prepBrief.js'
import { buildPrepDesignData, renderPrepDesignPdf } from './prepDesignAdapter.js'
import { computeAdminTriage } from '../agents/resume/validation/adminTriage.js'
import { computeShipGate } from '../agents/resume/validation/guardHardening.js'
import {
  collectExpectedDefendItems, applyPrepDefendGateToCards,
} from './prepDefendGate27Dec.js'

const arr = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v])
const txt = (v) => (typeof v === 'string' ? v : v?.selected || v?.note || '')

/**
 * SINGLE metric source (critic rerate: prep count == suggested metrics
 * sirf 75/100 + 72/100 users par tha). Writer bullets ke addedMetrics +
 * redistributed scope-slot metrics EK list mein bante hain; synthesis
 * count, action-plan count aur prep cards teeno ISI list se gin-te
 * hain — wired pipeline ka apna planner prep ke liye doosra metric
 * system nahi chalata. Basis missing ho to card phir bhi banta hai
 * (basisMissing flag ke saath), metric chup-chaap girta nahi — warna
 * count phir alag ho jayega aur candidate bina defence ke number
 * defend karega. USP up: koi metric kata nahi, sirf gin-ti ek hui.
 */
export function collectSuggestedMetrics(resume) {
  const out = []
  const seen = new Set()
  const push = (entry) => {
    const metric = String(entry.metric || '').trim()
    // RERATE2: digit-less fragment is never a suggested metric, and the
    // same metric on two bullets is ONE prep card (was duplicated).
    if (!metric || !/\d/.test(metric)) return
    const key = metric.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    const mentions = (t) => String(t || '').toLowerCase()
      .includes(metric.toLowerCase().slice(0, 24))
    // Basis/verify/defend must name THIS metric; a copied basis about a
    // different number (dataset basis on experience bullet) is replaced.
    const basis = mentions(entry.metricBasis) ? String(entry.metricBasis).trim()
      : `Suggested metric "${metric}" for this bullet at ${entry.company || 'this employer'}; swap in your real number if better, keep the floor only if you can defend the scope.`
    out.push({ ...entry, metric, metricBasis: basis,
      metricVerify: mentions(entry.metricVerify) ? String(entry.metricVerify).trim()
        : `Verify, adjust or remove "${metric}" before sending. Confirm the real scope from the system, table or person you counted.`,
      metricInterviewQuestion: String(entry.metricInterviewQuestion || '').trim() ||
        `How did you measure "${metric}"?`,
      metricDefend: mentions(entry.metricDefend) ? String(entry.metricDefend).trim()
        : `Explain the scope, period and source behind "${metric}"; correct it to your real count if it differs.`,
      basisMissing: !mentions(entry.metricBasis) })
  }
  for (const b of resume?.bullets || []) {
    for (const m of arr(b.addedMetrics)) push({
      bulletId: b.bulletId || null, kind: 'suggested_metric', metric: m,
      bulletText: b.rewritten || b.rewrittenText || '', original: b.original || '',
      company: b.company || '', metricBasis: b.metricBasis,
      metricVerify: b.metricVerify,
      metricInterviewQuestion: b.metricInterviewQuestion,
      metricDefend: b.metricDefend })
  }
  // Redistributed metrics bullet se scope slot mein gaye hain, gayab
  // nahi hue — prep mein unka card bhi count hoga (USP: metric kata nahi).
  for (const o of resume?.redistributedMetrics || []) push({
    bulletId: o.fromBulletId || o.bulletId || null,
    kind: 'suggested_metric_redistributed_scope_slot', metric: o.metric,
    bulletText: o.bulletText || o.suggestedText || '', original: o.original || '',
    company: o.company || '', metricBasis: o.metricBasis,
    metricVerify: o.metricVerify,
    metricInterviewQuestion: o.metricInterviewQuestion,
    metricDefend: o.metricDefend })
  return out
}

export function collectSuggestedFindings(resume) {
  const out = []; const seen = new Set()
  for (const b of resume?.bullets || []) {
    for (const f of arr(b.suggestedFindings)) {
      const finding = String(f?.finding || f?.metric || '').trim()
      if (!finding || seen.has(finding.toLowerCase())) continue
      seen.add(finding.toLowerCase())
      out.push({ bulletId: b.bulletId || null, kind: 'suggested_finding',
        finding, metric: finding, bulletText: b.rewritten || '',
        original: b.original || '', company: b.company || '',
        metricBasis: f.metricBasis || '', metricVerify: f.metricVerify || '',
        metricInterviewQuestion: f.metricInterviewQuestion || '',
        metricDefend: f.metricDefend || '' })
    }
  }
  return out
}

export function buildPrepCardsFromSuggested(suggested = [], findings = []) {
  const findingCards = findings.map((f, i) => ({
    id: `F-${String(i + 1).padStart(2, '0')}`,
    bulletId: f.bulletId, kind: 'suggested_finding', metric: f.finding,
    finding: f.finding,
    status: 'SUGGESTED FINDING (not a metric) — project bullet par ek baar; asal finding se swap/verify karein',
    suggested: f.bulletText, original: f.original, company: f.company,
    basis: f.metricBasis, basisMissing: !String(f.metricBasis || '').trim(),
    swapInstruction: 'Apni asal finding likhein agar alag hai; jo defend nahi kar sakte wo hata dein.',
    verifyInstruction: f.metricVerify,
    interviewQuestion: f.metricInterviewQuestion,
    defence: f.metricDefend,
    yourNumber: '______ (typed by candidate, never pre-filled)',
  }))
  return [...buildMetricPrepCards(suggested), ...findingCards]
}

function buildMetricPrepCards(suggested = []) {
  return suggested.map((s, i) => ({
    id: `M-${String(i + 1).padStart(2, '0')}`,
    bulletId: s.bulletId, kind: s.kind, metric: s.metric,
    status: 'SUGGESTED — stays in clean resume; swap in your real number if better, otherwise verify/adjust/remove',
    suggested: s.bulletText, original: s.original, company: s.company,
    basis: s.metricBasis || 'Basis writer ne nahi diya — admin call par asal scope confirm karein; bina confirm kiye ye number interview mein defend mat karein.',
    basisMissing: s.basisMissing,
    swapInstruction: 'Swap in your real number if it is better; keep the suggested floor only if you can defend the scope in interview.',
    verifyInstruction: s.metricVerify || `Confirm karein: "${s.metric}" asal scope se match karta hai ya nahi? Apna asal number likhein.`,
    interviewQuestion: s.metricInterviewQuestion || `Interview mein poochha ja sakta hai: ye "${s.metric}" kahan se aaya, scope kya tha?`,
    defence: s.metricDefend || 'Apne asal scope (team size, volume, cadence) se number ko jod kar samjhayein; scope defend na ho to number hata dein.',
    yourNumber: '______ (typed by candidate, never pre-filled)',
  }))
}

export function buildPrepDocFromSuggested({ name = 'Candidate', cards = [],
  prepVerify = [], unknowns = [], commentResponse = '', targetRole = '',
  resume = null, linkedin = null, missingSkills = [] } = {}) {
  // Prep brief v2 (24 Dec 2026): strongest signals + risk + start-here
  // front, claim cards evidence->implied->probe, aggregated gaps,
  // easiest-first questions with difficulty/why + answer skeleton,
  // short time-boxed plan. Suggested metric/skill basis/defence/
  // swap/verify USP unchanged; counts single-source as before.
  return buildPrepBrief({ name, targetRole, cards, prepVerify, unknowns,
    commentResponse, resume, linkedin, missingSkills }).markdown
}

/**
 * Candidate payload boundary: grades/sub-score hisse asal mein hatao.
 * Ek final LinkedIn score + scoreReason + truthIssues hi candidate ko
 * jayega. Purane precomputed payload (grades ke saath saved) par bhi
 * yehi strip lagega. adminDebug opt-in wala payload yahan nahi aata.
 */
export function stripCandidateLinkedInPayload(agent) {
  if (!agent || typeof agent !== 'object') return agent
  const { grades: _grades, adminDebug: _adminDebug, ...rest } = agent
  if (rest.optimizations && typeof rest.optimizations === 'object') {
    const { grades: _og, ...opts } = rest.optimizations
    rest.optimizations = opts
  }
  return rest
}

/**
 * Joined LinkedIn lane (RERATE veto fix, 24 Dec 2026): deterministic
 * one-score audit + generative synthesis (headlines/About) EK saath.
 * Pehle joined path sirf analyzeLinkedInProfile chalata tha, isliye
 * optimizedHeadlines 200/200 null tha aur candidate ko generic frontend
 * fallback headline milta tha. Ab evaluateLinkedIn chalta hai:
 * synthesis LLM call wired hai (production = llmGateway OpenRouter-only
 * GPT-OSS; deps.linkedinGenerateFn sirf test stand-in/mock seam hai,
 * 0 paid calls). Har headline par "Open to Work" code-enforced
 * (ensureOpenToWorkInHeadlines exit par), <=220 chars.
 * No-data/inferred profile = honest not_assessed, score null,
 * optimizedHeadlines null — headline/score invent NAHI hoga.
 */
export async function runJoinedLinkedInLane(input = {}, deps = {}) {
  const { linkedinData = null, targetRole = '', resumeJson = {},
    answers = {}, jdLabels = [], confirmedSkills = null,
    activityData = null } = input
  const resumeContext = { canonicalResume: resumeJson, targetRole,
    answers, jdLabels, confirmedSkills }
  let linkedin
  try {
    linkedin = await evaluateLinkedIn({
      linkedinData, activityData, resumeContext, answers,
      runLlm: deps.runLinkedInLlm !== false,
      options: {
        generateFn: typeof deps.linkedinGenerateFn === 'function'
          ? deps.linkedinGenerateFn : undefined,
      },
    })
  } catch (e) {
    // Synthesis lane fail = deterministic audit + deterministic
    // headlines (labelled fallback), kabhi null-headline chup-chaap nahi
    // jab profile asal mein assessed hai.
    try {
      const base = analyzeLinkedInProfile(linkedinData, resumeContext)
      if (base.dataAvailable) {
        const det = buildDeterministicOptimizations(linkedinData || {},
          resumeContext, base.missingSkills || [], base.discrepancies || [], base.truthIssues || [])
        linkedin = { ...base, optimizations: det,
          optimizedHeadlines: ensureOpenToWorkInHeadlines(det?.headlines || []),
          synthesisDegraded: true, synthesisError: e.message }
      } else linkedin = base
    } catch (e2) {
      linkedin = { dataAvailable: false, score: null, optimizedHeadlines: null,
        reason: `linkedin_error:${e2.message}` }
    }
  }
  if (linkedin?.dataAvailable) {
    // Exit guarantee: assessed profile par headlines non-null + OTW.
    let headlines = ensureOpenToWorkInHeadlines(linkedin.optimizedHeadlines || [])
    if (!headlines.length) {
      const det = buildDeterministicOptimizations(linkedinData || {},
        resumeContext, linkedin.missingSkills || [], linkedin.discrepancies || [], linkedin.truthIssues || [])
      headlines = ensureOpenToWorkInHeadlines(det?.headlines || [])
      linkedin = { ...linkedin, optimizations: linkedin.optimizations || det,
        synthesisDegraded: true }
    }
    linkedin = { ...linkedin, optimizedHeadlines: headlines }
  } else if (linkedin && !('optimizedHeadlines' in linkedin)) {
    linkedin = { ...linkedin, optimizedHeadlines: null }
  }
  return stripCandidateLinkedInPayload(linkedin)
}

export function buildActionPlan({ diagnosis, resume, linkedin, answers = {}, keywordAlignment = {} }) {
  const d = diagnosis?.diagnosis || diagnosis?.fallbackDiagnosis || null
  const tried = arr(answers.alreadyTried).map(txt).filter(Boolean)
  const funnel = diagnosis?._dossier?.funnel || {}
  const target = realisticApplicationTarget({
    apps90d: answers.applications90d ?? answers.funnel90d?.applications90d ?? null,
    experienceYears: answers.experienceYears ?? null, visa: txt(answers.visa),
    diagnosisStage: d?.bottleneck?.stage || null,
    diagnosisCause: d?.primaryCause?.statement || '',
    screenRatePct: funnel.rates?.appToScreenPct ?? null,
  })
  const actions = []
  if (d?.firstTest) actions.push({ title: d.firstTest.action, why: d.primaryCause.statement,
    timeframeDays: d.firstTest.timeframeDays, successSignal: d.firstTest.successSignal,
    failureSignal: d.firstTest.failureSignal, source: 'dynamic_direct_first_test' })
  const missing = keywordAlignment.missingFromResume || []
  if (missing.length) actions.push({ title: `Prove ${missing.slice(0, 3).join(', ')} in dated bullets or prep-verify them`,
    why: 'JD-demanded skills missing from resume block recruiter search.', source: 'keyword_alignment' })
  if (linkedin?.dataAvailable && linkedin.truthIssues?.length) {
    // Lie-type list deduped with counts (was "invented_title,
    // invented_title, ..." for 60/200 users, candidate-visible).
    const typeCounts = new Map()
    for (const t of linkedin.truthIssues) typeCounts.set(t.type, (typeCounts.get(t.type) || 0) + 1)
    const typeList = [...typeCounts.entries()]
      .map(([type, n]) => (n > 1 ? `${type} x${n}` : type)).join(', ')
    actions.push({ title: `Fix ${linkedin.truthIssues.length} LinkedIn truth issue(s): ${typeList}`,
      why: linkedin.scoreReason || 'Only false claims cap the one LinkedIn score.', source: 'linkedin_one_score' })
  }
  else if (!linkedin?.dataAvailable)
    actions.push({ title: 'Add LinkedIn URL so profile can be assessed (not assessed now, no score invented)',
      why: `LinkedIn state: ${linkedin?.reason || 'not_provided'}.`, source: 'linkedin_one_score' })
  actions.push({ title: target.filterFirst
      ? `Apply to at most ${target.weeklyApplications} sponsor-matched roles/week (filter first, not more volume)`
      : `Apply to at most ${target.weeklyApplications} matched roles/week`,
    why: target.basis, source: 'realistic_target' })
  if (answers.externalHelp) actions.push({ title: `Re-check what "${txt(answers.externalHelp)}" help already changed; do not repeat it blindly`,
    why: 'Questionnaire externalHelp must shape the plan, not be ignored.', source: 'questionnaire' })
  if (answers.location) actions.push({ title: `Target postings matching location preference: ${txt(answers.location)}`,
    why: 'Questionnaire location shapes targeting.', source: 'questionnaire' })
  if (answers.joiningStatus) actions.push({ title: `Plan start-date messaging around joining status: ${txt(answers.joiningStatus)}`,
    why: 'Questionnaire joiningStatus shapes recruiter messaging.', source: 'questionnaire' })
  if (answers.aiInterviews != null) actions.push({ title: `Prepare for AI-interview stage (${answers.aiInterviews} reported): record 15-min solo answers`,
    why: 'Questionnaire aiInterviews shapes prep.', source: 'questionnaire' })
  // RERATE2: verify-metrics is a prep checklist item, NOT a top-3
  // priority (was occupying a priority slot for 100/100). Pushed last
  // so it lands in laterActions; prep doc still carries every basis.
  const added = collectSuggestedMetrics(resume)
  if (added.length) actions.push({ title: `Verify ${added.length} suggested metric(s) against actuals before sending`,
    why: 'Suggested metrics stay in clean resume; prep doc carries basis/swap (USP).', source: 'resume_writer_prep_checklist' })
  // alreadyTried: never re-suggest what candidate already did. Token
  // overlap, not substring: "Rewrote resume twice" must block a fresh
  // "rewrite the resume" action (critic: dedupe never fired).
  const triedTokens = tried.map((t) => new Set(t.toLowerCase().split(/[^a-z]+/)
    .filter((w) => w.length >= 5 && !['twice', 'already', 'tried', 'nothing'].includes(w))))
  const deduped = actions.filter((a) => a.source === 'dynamic_direct_first_test' ||
    !triedTokens.some((tokens) => tokens.size >= 2 &&
      [...tokens].filter((w) => a.title.toLowerCase().includes(w.replace(/rewrote$/, 'rewrit'))).length >= 2))
  // Deepanjan fix: at most 3 priority actions visible; the rest is a
  // labelled later list, not 7-9 equal actions (critic: 866 slots/100).
  return { priorityActions: deduped.slice(0, 3), laterActions: deduped.slice(3, 9),
    realisticTarget: target,
    sevenDayFocus: d?.firstTest || null, alreadyTried: tried }
}

/**
 * Real synthesis (critic rerate: executiveSummary = bottleneck summary
 * + "First move" passthrough template 98/98, conflict synthesis 0).
 * Summary ab chaar hisso se banta hai — diagnosis cause, resume writer
 * state, LinkedIn one-score/truth state, first action — aur jahan ye
 * hisse aapas mein takraate hain wahan conflict saaf likha jata hai,
 * agreement ka jhootha daava nahi. Deterministic hai (0 paid calls);
 * har number upar wale single metric source / asal stage output se
 * aata hai, invent nahi hota.
 */
export function synthesisConflicts({ diagnosis, resume, linkedin, candidateComment = null }) {
  const d = diagnosis?.diagnosis || null
  const conflicts = []
  const stage = String(d?.bottleneck?.stage || '').toLowerCase()
  const truth = linkedin?.dataAvailable ? (linkedin.truthIssues || []) : []
  const liScore = linkedin?.dataAvailable ? linkedin.score : null
  if (d && truth.length && ['application', 'screening'].includes(stage))
    conflicts.push({ kind: 'linkedin_truth_vs_screening_cause',
      text: `LinkedIn par ${truth.length} truth issue(s) (${[...new Set(truth.map((t) => t.type))].join(', ')}) bhi hain — screening leak sirf resume ka nahi ho sakta; recruiter resume aur LinkedIn dono dekhta hai, isliye mismatch theek karna first test ke saath-saath chalega.` })
  if (d && truth.length && ['technical', 'final', 'offer'].includes(stage))
    conflicts.push({ kind: 'linkedin_truth_vs_downstream_stage',
      text: `Funnel downstream (${stage}) tak ja raha hai, par LinkedIn truth issue(s) (${[...new Set(truth.map((t) => t.type))].join(', ')}) panel/recruiter cross-check mein kabhi bhi rukawat ban sakte hain — downstream fix ke saath ye bhi saaf karo.` })
  if (d && typeof liScore === 'number' && liScore >= 85 && ['application', 'screening'].includes(stage))
    conflicts.push({ kind: 'strong_linkedin_vs_screening_leak',
      text: `LinkedIn score ${liScore} mazboot hai, phir bhi screens kam hain — isliye leak profile visibility ka nahi lagta; targeting, sponsorship filter ya resume proof par shak zyada hai, LinkedIn sajawat par aur time mat lagao.` })
  if (d && typeof liScore === 'number' && liScore < 60 && ['technical', 'final', 'offer'].includes(stage))
    conflicts.push({ kind: 'weak_linkedin_vs_downstream_progress',
      text: `LinkedIn score ${liScore} kamzor hai, phir bhi funnel ${stage} tak gaya hai — matlab profile abhi gate nahi bana; pehle downstream constraint, LinkedIn sudhaar uske baad (ulta order time waste karega).` })
  if (resume?.degraded && d)
    conflicts.push({ kind: 'writer_degraded_vs_diagnosis_confidence',
      text: 'Resume writer is run mein degraded raha (asal rewrite prove nahi hua), isliye diagnosis ka cause pakka ho sakta hai par rewritten resume ko final mat samjho — admin review/retry chahiye.' })
  if (d && candidateComment) {
    const c = String(candidateComment)
    const commentStage = /final round/i.test(c) ? 'final'
      : /technical round|depth question/i.test(c) ? 'technical'
      : /sponsor/i.test(c) ? 'application'
      : /recruiter (call|ghost)|ghost|first call/i.test(c) ? 'screening' : null
    if (commentStage && stage && commentStage !== stage)
      conflicts.push({ kind: 'comment_stage_vs_diagnosis_stage',
        text: `Aapke comment ka stage (${commentStage}) aur diagnosis ka primary stage (${stage}) alag hain — dono ko ek mat samjho; comment ka jawab neeche alag se diya hai aur primary constraint ${stage} par rakha hai, wajah commentResponse mein hai.` })
  }
  if (!linkedin?.dataAvailable && d && ['application', 'screening'].includes(stage))
    conflicts.push({ kind: 'linkedin_not_assessed_screening_unknown',
      text: 'LinkedIn assess nahi hua (data nahi), isliye screening cause ka ek hissa unknown hai — profile milte hi ye hissa dobara check hoga, abhi score invent nahi kiya gaya.' })
  return conflicts
}

export function buildUnifiedSynthesis({ diagnosis, resume, linkedin, actionPlan, answers = {}, suggestedMetrics = null }) {
  const d = diagnosis?.diagnosis || null
  const candidateComment = extractCandidateComment(answers) || diagnosis?.candidateComment || null
  // Judge-rejected comment must NOT silently drop (critic: 51/81 comment
  // vanished, report shipped). Honest fallback: quote it back, label
  // the diagnosis failure, do not pretend a cause was proven.
  const commentFallback = !d && candidateComment
    ? `You wrote: "${String(candidateComment).slice(0, 200)}" Your comment is recorded and was not ignored: the dynamic diagnosis did not pass its quality judge in this run (${(diagnosis?.judge?.flags || ['no diagnosis produced'])[0]}), so this report does not pretend your concern is already answered. It needs a re-run or admin review before a cause is claimed.`
    : ''
  const suggested = Array.isArray(suggestedMetrics) ? suggestedMetrics : collectSuggestedMetrics(resume)
  const wallCount = resume?.categorizedSkills ? Object.values(resume.categorizedSkills).flat().length : 0
  const wovenKeywords = [...new Set((resume?.bullets || [])
    .flatMap((b) => arr(b.addedKeywords)).map((k) => String(k).trim())
    .filter((k) => k && k.length <= 40 && k.split(/\s+/).length <= 4))]
  const conflicts = synthesisConflicts({ diagnosis, resume, linkedin, candidateComment })
  const resumeLine = resume?.degraded
    ? `Resume writer degraded raha — ${resume?.bullets?.length || 0} bullet(s) asal roop mein rakhe hain, rewrite final nahi hai.`
    : `Rewritten resume mein ${resume?.bullets?.length || 0} bullet(s), ${suggested.length} suggested metric(s) (prep doc mein har ek ka basis/swap hai) aur ${wallCount} skill(s) ki wall hai${wovenKeywords.length ? `; JD keyword weave: ${wovenKeywords.slice(0, 6).join(', ')}` : '; JD keyword weave is run mein kamzor raha, prep-verify list dekho'}.`
  const linkedinLine = linkedin?.dataAvailable
    ? `LinkedIn ka ek final score ${linkedin.score} hai${linkedin.truthIssues?.length ? `, ${linkedin.truthIssues.length} truth issue(s) ke saath jo neeche saboot ke saath diye hain` : ', bina kisi truth issue ke'}.`
    : 'LinkedIn assess nahi hua (data nahi mila) — score invent nahi kiya gaya.'
  const fb = diagnosis?.fallbackDiagnosis || null
  const executiveSummary = [
    d ? `${d.bottleneck.title}. ${d.primaryCause?.statement || d.bottleneck.summary}`
      : fb ? `${fb.bottleneck.title}. ${fb.primaryCause?.statement || ''} (Labelled fallback — dynamic diagnosis judge pass nahi kar payi, dynamic cause ka daava nahi.)`
      : 'Dynamic diagnosis is run mein judge pass nahi kar payi; ye summary labelled fallback hai, dynamic cause ka daava nahi.',
    resumeLine,
    linkedinLine,
    ...conflicts.map((c) => `Tension: ${c.text}`),
    (d?.firstTest?.action || fb?.firstTest?.action)
      ? `First move: ${d?.firstTest?.action || fb.firstTest.action}` : '',
  ].filter(Boolean).join(' ')
  return {
    source: d ? 'joined_dynamic' : 'joined_phase_signal_fallback',
    executiveSummary,
    conflicts,
    synthesisInputs: { diagnosisStage: d?.bottleneck?.stage || null,
      suggestedMetricCount: suggested.length, skillsWall: wallCount,
      wovenKeywords, linkedinScore: linkedin?.dataAvailable ? linkedin.score : null,
      truthIssueCount: linkedin?.dataAvailable ? (linkedin.truthIssues?.length || 0) : null },
    commentResponse: d?.commentResponse || commentFallback,
    commentStatus: d?.commentResponse ? 'answered_by_diagnosis'
      : candidateComment ? 'judge_rejected_not_dropped' : 'no_comment_given',
    candidateComment,
    primaryBottleneck: d ? { title: d.bottleneck.title, stage: d.bottleneck.stage,
      summary: d.bottleneck.summary, commentResponse: d.commentResponse || '',
      diagnosis_source: 'dynamic_direct' }
      : fb ? { title: fb.bottleneck.title, stage: fb.bottleneck.stage,
          summary: fb.bottleneck.summary, commentResponse: '',
          diagnosis_source: 'phase_signal_fallback', isFallback: true } : null,
    evidenceScore: diagnosis?.evidenceScore || null,
    evidenceDisplayState: diagnosis?.evidenceScore?.displayState || null,
    otherFreeText: diagnosis?.otherFreeText || [],
    resume: { degraded: Boolean(resume?.degraded), bullets: resume?.bullets?.length || 0,
      suggestedMetrics: suggested.length,
      skillsWall: wallCount },
    linkedin: linkedin?.dataAvailable
      ? { dataAvailable: true, score: linkedin.score, scoreReason: linkedin.scoreReason,
          truthIssues: linkedin.truthIssues, // ONE candidate score only
          optimizedHeadlines: linkedin.optimizedHeadlines || [],
          aboutRewrite: linkedin.optimizations?.aboutRewrite || null }
      : { dataAvailable: false, score: null, optimizedHeadlines: null,
          reason: linkedin?.reason || 'not_provided' },
    priorityActions: actionPlan.priorityActions,
    laterActions: actionPlan.laterActions || [],
  }
}

export async function runJoinedBackend(input = {}, deps = {}) {
  const { answers = {}, resumeJson = {}, targetRole = '', keywordAlignment = {},
    linkedinData = null, jdLabels = [], confirmedSkills = null } = input
  const stages = []
  // 1) Diagnosis FIRST (deterministic signals in, cause out).
  const diagnosis = await runDynamicDiagnosisDirect({
    userId: input.userId || null, candidateName: input.candidateName || '',
    answers, targetRole, resumeAgent: input.resumeAgent || null,
    linkedinAgent: input.linkedinAgent || null, keywordAlignment,
    funnelStages: input.funnelStages || null, phaseSignal: input.phaseSignal || null,
    resumeJson, matchedSituations: input.matchedSituations || [],
  }, { generateFn: deps.diagnosisGenerateFn })
  stages.push({ stage: 'diagnosis', status: diagnosis.status })
  const guidance = diagnosis.diagnosis ? {
    stage: diagnosis.diagnosis.bottleneck.stage,
    primaryCause: diagnosis.diagnosis.primaryCause.statement,
    firstTest: diagnosis.diagnosis.firstTest.action,
    commentResponse: diagnosis.diagnosis.commentResponse || '',
    rule: 'Steer emphasis to this cause only. Never cut metrics, skills wall, JD coverage or bullet story (USP up).',
  } : null
  // 2) Resume writer (FULL production prompt) with diagnosis guidance.
  // JD weave kamzor tha (critic: addedKeywords teamD 0/100): writer ko
  // sirf keywordAlignment ke hisse milte the, jdLabels nahi — alignment
  // khaali ho to JD coverage writer tak pahunchta hi nahi tha. Ab
  // jdLabels claimed/unclaimed mein baant kar poora JD set jata hai:
  // claimed JD skill = prove karo (wall mein hai), unclaimed JD skill =
  // missing (sirf asal kaam fit ho to weave, suggested_unverified +
  // prep-verify; wall mein bina proof nahi). USP: JD coverage up,
  // jhootha daava nahi.
  const claimedSkills = arr(resumeJson.skills)
    .map((s) => String(s?.name || s || '').trim()).filter(Boolean)
  const claimedLower = new Set(claimedSkills.map((s) => s.toLowerCase()))
  const jdSkillNames = [...new Set(arr(jdLabels)
    .map((s) => String(s?.skill || s?.name || s || '').trim()).filter(Boolean))]
  const unionNames = (...lists) => [...new Map(lists.flat()
    .map((s) => String(s?.skill || s?.name || s || '').trim()).filter(Boolean)
    .map((s) => [s.toLowerCase(), s])).values()]
  const skillsToProve = unionNames(keywordAlignment.skillsOnlyUnverified || [],
    jdSkillNames.filter((s) => claimedLower.has(s.toLowerCase())))
  const missingRelevantSkills = unionNames(keywordAlignment.missingFromResume || [],
    keywordAlignment.missingKeywords || [],
    jdSkillNames.filter((s) => !claimedLower.has(s.toLowerCase())))
  const resume = await runFullResumeRewritePass({
    canonicalResume: resumeJson, targetRole,
    detectedDomain: input.detectedDomain || targetRole || 'General',
    verifiedYoe: input.verifiedYoe || '',
    skillsToProve,
    unprovenSkillsInResume: keywordAlignment.skillsOnlyUnverified || [],
    missingRelevantSkills,
    missingSkillsEvidence: keywordAlignment.missingMarketSkillsRanked || [],
    jdSampleSize: keywordAlignment.jdSampleSize || keywordAlignment.sampleSize || 0,
    workAuthorization: txt(answers.visa) || null,
    diagnosisGuidance: guidance,
    llmGenerate: deps.writerGenerateFn || null,
  })
  stages.push({ stage: 'resume_writer', status: resume.degraded ? 'DEGRADED' : 'SUCCESS',
    bullets: resume.bullets?.length || 0 })
  // Quality lanes (Aditya 26 Dec 17:38): critic-tense production caller
  // (dictionary first, GPT-OSS critic word+neighbours, unsure blocks),
  // summary best-of-2, reader critic flag (never blocks USP), prep
  // prose. deps.qualityGenerateFn = test seam; production = gateway.
  // Lane failure is labelled, never fake success; gate block recorded.
  let qualityLanes = null
  if (deps.qualityLanes !== false && !resume.degraded) {
    try {
      const structured = structuredResumeFromWriter(resumeJson, resume,
        { name: input.candidateName || '' })
      qualityLanes = await runQualityLanes(structured, {
        llmGenerate: deps.qualityGenerateFn || deps.writerGenerateFn || null,
        domainLabel: input.detectedDomain || '',
        keywords: jdSkillNames,
        writerRetryFn: async ({ resume: r, instructions }) => runWriterRetryPass({
          resume: r, instructions,
          llmGenerate: deps.qualityGenerateFn || deps.writerGenerateFn || null }) })
      if (qualityLanes.resume?.summary) resume.rewrittenSummary = qualityLanes.resume.summary
      stages.push({ stage: 'quality_lanes',
        status: qualityLanes.gatePass ? 'SUCCESS' : 'BLOCKED_GATE',
        readerScore: qualityLanes.reader?.score ?? null,
        readerFlag: qualityLanes.reader?.flag || null,
        summaryChosen: qualityLanes.summary?.chosen || null,
        prepLlmSharePct: qualityLanes.prep?.llmSharePct ?? null })
    } catch (e) {
      qualityLanes = { error: String(e?.message || e), degraded: true }
      stages.push({ stage: 'quality_lanes', status: 'DEGRADED', error: qualityLanes.error })
    }
  }
  // 3) LinkedIn ONE score + synthesis lane joined (headlines/About).
  //    deps.linkedinGenerateFn = test stand-in seam; production mein
  //    undefined = llmGateway (OpenRouter-only) asal synthesis call.
  const linkedin = await runJoinedLinkedInLane(
    { linkedinData, targetRole, resumeJson, answers, jdLabels,
      confirmedSkills, activityData: input.linkedinActivityData || null },
    deps)
  stages.push({ stage: 'linkedin_one_score_plus_synthesis',
    status: linkedin.dataAvailable ? 'SUCCESS' : 'NOT_ASSESSED',
    score: linkedin.dataAvailable ? linkedin.score : null,
    optimizedHeadlines: linkedin.optimizedHeadlines?.length || 0 })
  // RERATE2 evidence null 70/100: diagnosis-time score ran before the
  // LinkedIn lane existed, so that pillar was always unavailable.
  // Recompute with the assessed LinkedIn + rewritten resume bullets;
  // unknown checks stay excluded, displayState labels the result.
  if (diagnosis._dossier) {
    diagnosis.evidenceScore = computeEvidenceScore({
      ...diagnosis._dossier,
      linkedin: linkedin.dataAvailable
        ? { dataAvailable: true, score: linkedin.score,
            discrepancies: linkedin.truthIssues || [] }
        : { dataAvailable: false, reason: linkedin.reason || 'not_provided' },
      resume: { ...(diagnosis._dossier.resume || {}),
        bullets: resume.bullets || diagnosis._dossier.resume?.bullets || null },
    })
  }
  // 4) Action plan from diagnosis+resume+linkedin+questionnaire.
  const actionPlan = buildActionPlan({ diagnosis, resume, linkedin, answers, keywordAlignment })
  stages.push({ stage: 'action_plan', status: 'SUCCESS', actions: actionPlan.priorityActions.length })
  // 5) Unified synthesis from all prior stages (no parallel orphan).
  // Suggested metrics EK baar gin-te hain; synthesis + prep dono wahi
  // list use karte hain (single source, count equality by construction).
  const suggestedMetrics = collectSuggestedMetrics(resume)
  const synthesis = buildUnifiedSynthesis({ diagnosis, resume, linkedin, actionPlan, answers, suggestedMetrics })
  stages.push({ stage: 'unified_synthesis', status: synthesis.source,
    conflicts: synthesis.conflicts.length })
  // 6) Prep: wired pipeline sirf clean/draft + prep-verify ke liye;
  //    prep cards/doc writer suggested metrics (single source) se
  //    bante hain, wired planner ke apne metrics se NAHI — warna prep
  //    un numbers ko defend karta jo clean/report resume mein hain hi
  //    nahi (critic prep FAIL). Candidate download off (locked flow).
  const wired = runWiredPipeline(JSON.parse(JSON.stringify(resumeJson)),
    { jdLabels, confirmedSkills, answers })
  const suggestedFindings = collectSuggestedFindings(resume)
  // DEFEND gate (27 Dec 2026 IST, audit Point 1): expected =
  // har suggested metric + har suggested baseline. Pehle
  // baseline card banta hi nahi tha (collectSuggestedMetrics
  // sirf addedMetrics gin-ta tha) — gate repair gayab card
  // jodta hai, chaar slot (basis/defence/swap/verify) pakke.
  const expectedDefendItems = collectExpectedDefendItems({
    bullets: resume.bullets || [],
    prepDocEntries: resume.prepDocEntries || [],
    redistributedMetrics: resume.redistributedMetrics || [],
  })
  const defendGateResult = applyPrepDefendGateToCards(
    buildPrepCardsFromSuggested(suggestedMetrics, suggestedFindings),
    expectedDefendItems)
  const prepCards = defendGateResult.cards
  const prepVerify = wired.ok ? (wired.adminDelivery.prepVerify || []) : []
  const prepBrief = buildPrepBrief({
    name: input.candidateName || resumeJson.candidate?.name || 'Candidate',
    targetRole, cards: prepCards, prepVerify,
    unknowns: diagnosis.diagnosis?.unknowns || [],
    commentResponse: synthesis.commentResponse,
    resume, linkedin, missingSkills: missingRelevantSkills })
  const prepDocMarkdown = prepBrief.markdown
  // Prep-v2 design (8-page PDF) wired live: design data always built
  // from live output; PDF rendered on admin send (deps.renderPrepPdfPath)
  // so report generation stays fast. Markdown alone was the thin-prep
  // root cause — design generator existed but was never called here.
  const prepDesignData = buildPrepDesignData({
    name: input.candidateName || resumeJson.candidate?.name || 'Candidate',
    targetRole, prepBrief, resume, prepCards, prepVerify,
    missingSkills: missingRelevantSkills,
    prepProseCards: qualityLanes?.prep?.cards || [],
    unknowns: diagnosis.diagnosis?.unknowns || [] })
  let prepDesignPdf = null
  if (deps.renderPrepPdfPath) {
    prepDesignPdf = await renderPrepDesignPdf(prepDesignData, deps.renderPrepPdfPath)
      .then((r) => ({ path: deps.renderPrepPdfPath, pages: r.pages, scale: r.scale,
        lastFill: r.lastFill, validation: r.validation }))
      .catch((err) => ({ path: null, error: String(err?.message || err) }))
  }
  const prep = {
    ...(wired.ok ? wired.adminDelivery : {}),
    status: wired.ok ? 'pending_admin_send' : 'prep_partial_wired_failed',
    ...(wired.ok ? {} : { wiredStage: wired.stage }),
    candidateDownloadAllowed: false,
    prepCards, prepDocMarkdown, prepVerify, prepBrief,
    prepDesignData, prepDesignPdf,
    prepDesign: { generator: 'prep-v2-design', metrics: prepDesignData.metrics.length,
      claims: prepDesignData.claims.length, renderOn: 'admin_send' },
    metricSource: 'writer_bullets_single_source',
    suggestedMetricCount: suggestedMetrics.length,
    suggestedFindingCount: suggestedFindings.length,
    prepCardCount: prepCards.length,
    prepMetricCardCount: prepCards.filter((c) => c.kind !== 'suggested_finding').length,
    defendGate: defendGateResult.gateAfter,
    defendGateBeforeRepair: defendGateResult.gateBefore,
    prepCountMatchesSuggested:
      prepCards.filter((c) => String(c.kind || '').startsWith('suggested_metric')).length
        === suggestedMetrics.length,
    diagnosisUnknowns: diagnosis.diagnosis?.unknowns || [],
    commentResponse: synthesis.commentResponse,
    writerSuggestedMetrics: suggestedMetrics,
    qualityLanes: qualityLanes ? { gatePass: qualityLanes.gatePass ?? null,
      reader: qualityLanes.reader || null, summary: qualityLanes.summary || null,
      prepProse: qualityLanes.prep || null, criticTense: qualityLanes.criticTense || null,
      blockReasons: qualityLanes.blockReasons || [], error: qualityLanes.error || null } : null,
  }
  stages.push({ stage: 'prep', status: wired.ok ? 'SUCCESS' : 'PARTIAL',
    prepCards: prepCards.length, suggestedMetrics: suggestedMetrics.length })
  // Report-level admin triage: resume gate + LinkedIn truth issues +
  // diagnosis status, so the queue discriminates across candidates
  // (routine USP verification alone never alarms). Admin UI last.
  const resumeGate = resume.qualityGate || {}
  const adminTriage = computeAdminTriage({
    adminFlags: resume.adminFlags || resumeGate.adminFlags || [],
    codeErrors: resumeGate.codeChecks?.errors || [],
    codeReviews: resumeGate.codeChecks?.reviews || [],
    criticStatus: resumeGate.critic?.status || null,
    criticDegraded: Boolean(resumeGate.critic?.degraded),
    criticUnresolved: Boolean(resumeGate.criticUnresolved),
    deterministicIssues: resumeGate.critic?.deterministicFinal?.issues || [],
    identityIssues: resumeGate.identityIssues || [],
    guardErrors: resumeGate.bulletEngine?.guards?.errors || [],
    guardReviews: resumeGate.bulletEngine?.guards?.reviews || [],
    degraded: Boolean(resume.degraded),
    linkedinTruthIssueCount: linkedin.dataAvailable
      ? (linkedin.truthIssues?.length || 0) : 0,
    diagnosisStatus: diagnosis.status || null,
  })
  // Judge blocks bad report from admin send (25 Dec guard hardening):
  // diagnosis reject / code errors / unresolved critic = blocked with
  // reasons, never a silent ship. Candidate teaser flow unchanged.
  const shipGate = computeShipGate({
    diagnosisStatus: diagnosis.status || null,
    codeErrors: resumeGate.codeChecks?.errors || [],
    criticUnresolved: Boolean(resumeGate.criticUnresolved),
    deterministicIssues: resumeGate.critic?.deterministicFinal?.issues || [],
  })
  if (shipGate.blocked) {
    prep.status = 'pending_admin_send_blocked'
    prep.shipGate = shipGate
  }
  // Bina defence metric ship nahi: gate repair ke baad bhi fail
  // ho to prep blocked, admin ko wajah dikhegi.
  if (!defendGateResult.gateAfter.ship) {
    prep.status = 'pending_admin_send_blocked'
    prep.defendGateBlocked = true
  }
  // Download-PDF wiring (25 Dec critic 6.5): score/keyword/funnel were
  // never attached to joined report -> PDF showed all not-assessed + 0/0/0.
  // Wire from REAL dossier/input data only; no invented benchmarks.
  const _dos = diagnosis._dossier || {}
  const _kaIn = (keywordAlignment && Object.keys(keywordAlignment).length) ? keywordAlignment : (_dos.resume?.keywordAlignment || {})
  const _proven = _kaIn.matchedInExperience || _kaIn.provenInExperience || _kaIn.evidencedInWork || []
  const _missing = _kaIn.missingFromResume || _kaIn.missingKeywords || []
  const _skillsOnly = _kaIn.skillsOnlyUnverified || []
  const _wall = Object.values(resume.categorizedSkills || {}).flat().filter(Boolean)
  const keyword_alignment = { ..._kaIn, matchedInExperience: _proven, missingFromResume: _missing,
    skillsOnlyUnverified: _skillsOnly, skillsWallCount: _wall.length,
    marketMatchPct: _kaIn.marketMatchPct ?? ((_proven.length + _missing.length) > 0
      ? Math.round((_proven.length / (_proven.length + _missing.length)) * 100) : null) }
  const _f = _dos.funnel || {}
  const funnel_stages = { applications90d: _f.applications90d ?? Number(answers.applications90d) ?? null,
    recruiterScreens: _f.recruiterScreens90d ?? Number(answers.recruiterScreens) ?? null,
    aiInterviews: _f.aiInterviews90d ?? Number(answers.aiInterviews) ?? null,
    technicalRounds: _f.technicalRounds90d ?? Number(answers.technicalRounds) ?? null,
    finalRounds: _f.finalRounds90d ?? Number(answers.finalRounds) ?? null,
    offers: _f.offers90d ?? Number(answers.offers) ?? null, rates: _f.rates || null }
  const _rScore = _dos.resume?.score ?? input.resumeAgent?.dashboard?.score ?? input.resumeAgent?.score ?? null
  const _to25 = (v) => v == null || !Number.isFinite(Number(v)) ? null : Math.max(0, Math.min(25, Math.round(Number(v) / 100 * 25)))
  const _apps = Number(funnel_stages.applications90d) || 0, _scr = Number(funnel_stages.recruiterScreens) || 0
  const _tech = Number(funnel_stages.technicalRounds) || 0
  // Same deterministic funnel formulas as reportGeneration.js (real rates only)
  const _outRate = _apps > 0 ? (_scr / _apps) * 100 : null
  const _techRate = _scr > 0 ? (_tech / _scr) * 100 : null
  const score_breakdown = {
    resume: { score: _to25(_rScore), assessed: _rScore != null, maxScore: 25, diagnosis: 'Resume ATS readability & metric density' },
    linkedin: { score: linkedin.dataAvailable ? _to25(linkedin.score) : null, assessed: Boolean(linkedin.dataAvailable && linkedin.score != null), maxScore: 25, diagnosis: 'LinkedIn SEO headline & positioning' },
    outbound: { score: _outRate == null ? null : _to25(_outRate >= 5 ? Math.min(92, 65 + Math.round(_outRate * 2)) : Math.max(25, Math.round(_outRate * 12))), assessed: _outRate != null, maxScore: 25, diagnosis: 'Outreach volume & referral network velocity' },
    interview: { score: _techRate == null ? null : _to25(_techRate >= 40 ? Math.min(92, 70 + Math.round((_techRate - 40) * 0.5)) : Math.max(30, Math.round(_techRate * 1.5))), assessed: _techRate != null, maxScore: 25, diagnosis: 'Recruiter screen to technical round conversion' } }
  const resume_agent = { dashboard: { score: _rScore, keywordAlignment: keyword_alignment },
    keywordAlignment: keyword_alignment, bulletRewrites: resume.bullets || [],
    summaryOptimization: { rewrittenSummary: resume.rewrittenSummary || '' },
    candidateSnapshot: { name: input.candidateName || '', targetRole } }
  const report = { score_breakdown, keyword_alignment, funnel_stages, resume_agent,
    user_answers: answers, targetRole,
    priorityActions: actionPlan.priorityActions,
    laterActions: actionPlan.laterActions || [],
    shipGate,
    adminTriage,
    needsAdminReview: adminTriage.needsAdminReview || shipGate.blocked,
    adminSendChecklistRequired: adminTriage.adminSendChecklistRequired || shipGate.blocked }
  applyDynamicDiagnosisToReport(report, diagnosis)
  // One later list everywhere (actionPlan == synthesis == report).
  const mergedLater = [...new Map([...(report.laterActions || []),
    ...(actionPlan.laterActions || [])]
    .map((a) => [String(a?.title || a?.action || a).toLowerCase().slice(0, 80), a])).values()]
  report.laterActions = mergedLater
  actionPlan.laterActions = mergedLater
  synthesis.laterActions = mergedLater
  return { stages, diagnosis, resume, linkedin, actionPlan, synthesis, prep,
    report: { ...report, commentResponse: synthesis.commentResponse,
      commentStatus: synthesis.commentStatus,
      candidateComment: synthesis.candidateComment,
      laterActions: mergedLater,
      evidenceScore: diagnosis.evidenceScore || null,
      evidenceDisplayState: diagnosis.evidenceScore?.displayState || null,
      otherFreeText: diagnosis.otherFreeText || [],
      executiveSummary: synthesis.executiveSummary, linkedin_agent: linkedin,
      optimizedHeadlines: linkedin.optimizedHeadlines || null } }
}
export default { runJoinedBackend, buildActionPlan, buildUnifiedSynthesis,
  runJoinedLinkedInLane, stripCandidateLinkedInPayload,
  collectSuggestedMetrics, collectSuggestedFindings, buildPrepCardsFromSuggested,
  buildPrepDocFromSuggested, synthesisConflicts }
