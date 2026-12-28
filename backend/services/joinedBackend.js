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
import { buildPrepDesignData } from './prepDesignAdapter.js'
import { computeAdminTriage } from '../agents/resume/validation/adminTriage.js'
import { computeShipGate } from '../agents/resume/validation/guardHardening.js'
import {
  collectExpectedDefendItems, applyPrepDefendGateToCards,
} from './prepDefendGate27Dec.js'

const arr = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v])
const txt = (v) => (typeof v === 'string' ? v : v?.selected || v?.note || '')

/**
 * SINGLE metric source (critic rerate: prep count == suggested metrics
 * was true for only 75/100 + 72/100 users). The addedMetrics of writer bullets +
 * redistributed scope-slot metrics are made into ONE list; synthesis
 * count, action-plan count and prep cards all count from THIS list
 * — the wired pipeline planner does not run a second metric
 * system for prep. If the basis is missing, the card is still made
 * (with a basisMissing flag); the metric does not quietly drop — otherwise
 * the count would differ again and the candidate would defend a number
 * without a defence. USP up: no metric is cut, only the counting became one.
 */
export function collectSuggestedMetrics(resume) {
  const out = []
  const seen = new Set()
  const push = (entry) => {
    const metric = (typeof entry.metric === 'string' ? entry.metric : '').trim() // Round56: ['25%'] asal metric fake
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
  // Redistributed metrics went from a bullet into a scope slot; they did not
  // disappear — their card in prep will also count (USP: metric not cut).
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
      const finding = (typeof f?.finding === 'string' ? f.finding : typeof f?.metric === 'string' ? f.metric : '').trim()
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
    status: 'SUGGESTED FINDING (not a metric) — once on the project bullet; swap/verify with your real finding',
    suggested: f.bulletText, original: f.original, company: f.company,
    basis: f.metricBasis, basisMissing: !String(f.metricBasis || '').trim(),
    swapInstruction: 'Write your real finding if it is different; remove what you cannot defend.',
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
    basis: s.metricBasis || 'The writer did not give a basis — confirm your real scope on the admin call; do not defend this number in the interview without confirming.',
    basisMissing: s.basisMissing,
    swapInstruction: 'Swap in your real number if it is better; keep the suggested floor only if you can defend the scope in interview.',
    verifyInstruction: s.metricVerify || `Please confirm: does "${s.metric}" match your real scope or not? Write your real number.`,
    interviewQuestion: s.metricInterviewQuestion || `You may be asked in the interview: where did this "${s.metric}" come from, what was the scope?`,
    defence: s.metricDefend || 'Explain the number by tying it to your real scope (team size, volume, cadence); if the scope cannot be defended, remove the number.',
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
 * Candidate payload boundary: actually remove the grades/sub-score parts.
 * Only one final LinkedIn score + scoreReason + truthIssues will go to the
 * candidate. This same strip applies to an old precomputed payload (saved with grades)
 * too. An adminDebug opt-in payload does not come here.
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
 * one-score audit + generative synthesis (headlines/About) TOGETHER.
 * Earlier the joined path ran only analyzeLinkedInProfile, so
 * optimizedHeadlines was null 200/200 and the candidate got a generic frontend
 * fallback headline. Now evaluateLinkedIn runs:
 * the synthesis LLM call is wired (production = llmGateway OpenRouter-only
 * GPT-OSS; deps.linkedinGenerateFn is only a test stand-in/mock seam,
 * 0 paid calls). "Open to Work" code-enforced on every headline
 * (ensureOpenToWorkInHeadlines at exit), <=220 chars.
 * No-data/inferred profile = honest not_assessed, score null,
 * optimizedHeadlines null — headline/score will NOT be invented.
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
    // headlines (labelled fallback), never a quiet null-headline
    // when the profile is actually assessed.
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
    // Exit guarantee: on an assessed profile, headlines non-null + OTW.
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
 * The summary is now built from four parts — diagnosis cause, resume writer
 * state, LinkedIn one-score/truth state, first action — and where these
 * parts clash with each other, the conflict is written clearly,
 * no false claim of agreement. It is deterministic (0 paid calls);
 * every number comes from the single metric source above / a real stage output,
 * it is not invented.
 */
export function synthesisConflicts({ diagnosis, resume, linkedin, candidateComment = null }) {
  const d = diagnosis?.diagnosis || null
  const conflicts = []
  const stage = String(d?.bottleneck?.stage || '').toLowerCase()
  const truth = linkedin?.dataAvailable ? (linkedin.truthIssues || []) : []
  const liScore = linkedin?.dataAvailable ? linkedin.score : null
  if (d && truth.length && ['application', 'screening'].includes(stage))
    conflicts.push({ kind: 'linkedin_truth_vs_screening_cause',
      text: `There are also ${truth.length} truth issue(s) on LinkedIn (${[...new Set(truth.map((t) => t.type))].join(', ')}) — the screening leak may not be from the resume alone; a recruiter sees both the resume and LinkedIn, so fixing the mismatch will run alongside the first test.` })
  if (d && truth.length && ['technical', 'final', 'offer'].includes(stage))
    conflicts.push({ kind: 'linkedin_truth_vs_downstream_stage',
      text: `The funnel is going to downstream (${stage}), but LinkedIn truth issue(s) (${[...new Set(truth.map((t) => t.type))].join(', ')}) can become a blocker any time in a panel/recruiter cross-check — clean this up along with the downstream fix.` })
  if (d && typeof liScore === 'number' && liScore >= 85 && ['application', 'screening'].includes(stage))
    conflicts.push({ kind: 'strong_linkedin_vs_screening_leak',
      text: `The LinkedIn score ${liScore} is strong, yet screens are few — so the leak does not look like profile visibility; suspicion is more on targeting, the sponsorship filter or resume proof, do not spend more time decorating LinkedIn.` })
  if (d && typeof liScore === 'number' && liScore < 60 && ['technical', 'final', 'offer'].includes(stage))
    conflicts.push({ kind: 'weak_linkedin_vs_downstream_progress',
      text: `The LinkedIn score ${liScore} is weak, yet the funnel has reached ${stage} — meaning the profile has not become the gate yet; first the downstream constraint, LinkedIn improvement after that (the reverse order will waste time).` })
  if (resume?.degraded && d)
    conflicts.push({ kind: 'writer_degraded_vs_diagnosis_confidence',
      text: 'The resume writer stayed degraded in this run (a real rewrite was not proven), so the diagnosis cause may be certain but do not treat the rewritten resume as final — admin review/retry is needed.' })
  if (d && candidateComment) {
    const c = String(candidateComment)
    const commentStage = /final round/i.test(c) ? 'final'
      : /technical round|depth question/i.test(c) ? 'technical'
      : /sponsor/i.test(c) ? 'application'
      : /recruiter (call|ghost)|ghost|first call/i.test(c) ? 'screening' : null
    if (commentStage && stage && commentStage !== stage)
      conflicts.push({ kind: 'comment_stage_vs_diagnosis_stage',
        text: `The stage in your comment (${commentStage}) and the primary stage of the diagnosis (${stage}) are different — do not treat both as one; the answer to your comment is given separately below and the primary constraint is kept at ${stage}, the reason is in commentResponse.` })
  }
  if (!linkedin?.dataAvailable && d && ['application', 'screening'].includes(stage))
    conflicts.push({ kind: 'linkedin_not_assessed_screening_unknown',
      text: 'LinkedIn was not assessed (no data), so one part of the screening cause is unknown — as soon as the profile is available this part will be checked again; for now no score has been invented.' })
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
    ? `The resume writer stayed degraded — ${resume?.bullets?.length || 0} bullet(s) are kept in their real form, the rewrite is not final.`
    : `The rewritten resume has ${resume?.bullets?.length || 0} bullet(s), ${suggested.length} suggested metric(s) (each one has a basis/swap in the prep doc) and a wall of ${wallCount} skill(s)${wovenKeywords.length ? `; JD keyword weave: ${wovenKeywords.slice(0, 6).join(', ')}` : '; the JD keyword weave stayed weak in this run, see the prep-verify list'}.`
  const linkedinLine = linkedin?.dataAvailable
    ? `The one final LinkedIn score is ${linkedin.score}${linkedin.truthIssues?.length ? `, with ${linkedin.truthIssues.length} truth issue(s) given below with proof` : ', with no truth issue'}.`
    : 'LinkedIn was not assessed (no data found) — no score has been invented.'
  const fb = diagnosis?.fallbackDiagnosis || null
  const executiveSummary = [
    d ? `${d.bottleneck.title}. ${d.primaryCause?.statement || d.bottleneck.summary}`
      : fb ? `${fb.bottleneck.title}. ${fb.primaryCause?.statement || ''} (Labelled fallback — the dynamic diagnosis could not pass the judge, no claim of a dynamic cause.)`
      : 'The dynamic diagnosis could not pass the judge in this run; this summary is a labelled fallback, no claim of a dynamic cause.',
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
  // The JD weave was weak (critic: addedKeywords teamD 0/100): the writer got
  // only parts of keywordAlignment, not jdLabels — if alignment was
  // empty, JD coverage never reached the writer at all. Now
  // jdLabels are split into claimed/unclaimed and the full JD set goes:
  // claimed JD skill = prove it (it is in the wall), unclaimed JD skill =
  // missing (weave only if real work fits, suggested_unverified +
  // prep-verify; not in the wall without proof). USP: JD coverage up,
  // no false claim.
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
      if (qualityLanes.resume?.summary) { resume.rewrittenSummary = qualityLanes.resume.summary; resume.shippedSummary = qualityLanes.resume.summary; resume.shippedSummarySource = (qualityLanes.summary?.chosen === 'code-summary' || qualityLanes.summary?.gateFallback) ? 'deterministic_rebuild' : 'writer_rewrite' }
      stages.push({ stage: 'quality_lanes',
        status: qualityLanes.gatePass ? 'SUCCESS' : 'FLAGGED_GATE',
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
  //    deps.linkedinGenerateFn = test stand-in seam; in production
  //    undefined = llmGateway (OpenRouter-only) real synthesis call.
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
  // Suggested metrics are counted ONCE; synthesis + prep both use the same
  // list (single source, count equality by construction).
  const suggestedMetrics = collectSuggestedMetrics(resume)
  const synthesis = buildUnifiedSynthesis({ diagnosis, resume, linkedin, actionPlan, answers, suggestedMetrics })
  stages.push({ stage: 'unified_synthesis', status: synthesis.source,
    conflicts: synthesis.conflicts.length })
  // 6) Prep: the wired pipeline is only for clean/draft + prep-verify;
  //    prep cards/doc are built from writer suggested metrics (single source),
  //    NOT from the wired planner own metrics — otherwise prep would
  //    defend numbers that are not in the clean/report resume at all
  //    (critic prep FAIL). Candidate download off (locked flow).
  const wired = runWiredPipeline(JSON.parse(JSON.stringify(resumeJson)),
    { jdLabels, confirmedSkills, answers })
  const suggestedFindings = collectSuggestedFindings(resume)
  // DEFEND gate (27 Dec 2026 IST, audit Point 1): expected =
  // every suggested metric + every suggested baseline. Earlier
  // a baseline card was never built (collectSuggestedMetrics
  // counted only addedMetrics) — gate repair adds the missing card,
  // four slots (basis/defence/swap/verify) certain.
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
    // 28 Dec Team D (PDF worker all paths): ye akela bacha main-thread
    // pdfkit render tha — production mein deps.renderPrepPdfPath koi
    // pass nahi karta (dormant), par kal koi pass kare to ek pathological
    // prep doc poora backend freeze kar sakta tha, bilkul 27 Dec wale
    // do freezes jaisa. Ab admin wala worker-thread render hi chalega
    // (hard timeout + terminate), buffer file mein likha jayega.
    prepDesignPdf = await (async () => {
      const { renderPrepDesignPdfBuffer } = await import('./adminV2View.js')
      const fs = await import('node:fs')
      const r = await renderPrepDesignPdfBuffer(prepDesignData)
      fs.writeFileSync(deps.renderPrepPdfPath, r.buffer)
      return { path: deps.renderPrepPdfPath, pages: r.pages, scale: null,
        lastFill: null, validation: r.validation }
    })().catch((err) => ({ path: null, error: String(err?.message || err) }))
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
  // Ship gate over post-repair remainders: small faults flag only
  // (report/resume/prep ship), safety holds resume/prep, report
  // always ships flagged. Never a silent ship, never wasted.
  const shipGate = computeShipGate({
    diagnosisStatus: diagnosis.status || null,
    codeErrors: resumeGate.codeChecks?.errors || [],
    criticUnresolved: Boolean(resumeGate.criticUnresolved),
    deterministicIssues: resumeGate.critic?.deterministicFinal?.issues || [],
    // Verify7 audit: bullet-engine + quality-lanes blockers belong in
    // reasons here too, not only in triage.
    guardErrors: resumeGate.bulletEngine?.guards?.errors || [],
    qualityLanes: resumeGate.qualityLanes || qualityLanes || null,
    identityIssues: resumeGate.identityIssues || [],
    // Repair/fallback already ran upstream (gate repair loop,
    // ship-gate repair, code-summary/original fallbacks).
    repairAttempted: Boolean(resumeGate.shipGateRepair?.attempted
      || qualityLanes?.history?.length),
    fallbackAttempted: Boolean(qualityLanes?.summary?.gateFallback
      || qualityLanes?.summary?.chosen === 'code-summary'
      || resumeGate.qualityLanes?.rollback?.rollbackAll),
  })
  // Small fault: prep stays pending_admin_send, flagged only.
  // Safety remainder: prep held; report still ships flagged.
  prep.shipGate = shipGate
  prep.shipGateFlagged = shipGate.flagged
  if (shipGate.resumeHeld) prep.status = 'pending_admin_send_blocked'
  // No shipping a metric without a defence: undisclosed suggested
  // metric is a safety fault for prep (report still ships flagged).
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
    summaryOptimization: { rewrittenSummary: resume.shippedSummary || resume.rewrittenSummary || '',
      shippedSummary: resume.shippedSummary || resume.rewrittenSummary || '',
      shippedSummarySource: resume.shippedSummarySource || undefined,
      status: resume.shippedSummarySource === 'deterministic_rebuild' ? 'rebuilt'
        : resume.shippedSummarySource === 'original_fallback' ? 'needs_rewrite' : 'rewritten' },
    candidateSnapshot: { name: input.candidateName || '', targetRole } }
  const report = { score_breakdown, keyword_alignment, funnel_stages, resume_agent,
    user_answers: answers, targetRole,
    priorityActions: actionPlan.priorityActions,
    laterActions: actionPlan.laterActions || [],
    shipGate,
    adminTriage,
    needsAdminReview: adminTriage.needsAdminReview || shipGate.flagged,
    adminSendChecklistRequired: adminTriage.adminSendChecklistRequired || shipGate.flagged }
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
