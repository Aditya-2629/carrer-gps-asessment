/**
 * Dynamic diagnosis — DIRECT main flow (Team7, 24 Dec 2026).
 *
 * Aditya correction 15:41 IST: "there is no such thing as shadow mode.
 * If he likes it, he will push it directly."
 *
 * Meaning: no flag, no shadow storage. In every report generation,
 * candidate answers (+ answers.frustration.note comment) -> Cause
 * Dossier -> diagnosis (GPT-OSS 120B via OpenRouter gateway, fallback
 * only inside OpenRouter) -> judge gate (1 rewrite) -> the diagnosis
 * becomes the candidate-facing report's primary bottleneck + section guidance.
 * The old static lane (the normalizeAtlasShapes funnel-phase title
 * overwrite) is now only a phase SIGNAL, not a candidate-facing title.
 *
 * Failure honesty: after an LLM fail / judge reject, the report is still made,
 * but a clear label is put on the bottleneck
 * (diagnosis_source='phase_signal_fallback') — static text will never be sold
 * by calling it dynamic. The USP lanes (suggested metrics clean+prep,
 * skills wall, JD coverage, bullet story) are not touched by this module.
 *
 * Dependencies injected (generateFn) so a Muse stand-in can run in tests
 * — never call a stand-in live GPT-OSS proof.
 */

import crypto from 'crypto'
import { buildCauseDossier } from './causeDossier.js'
import { buildDiagnosisMessages, summarizePlaybookReference } from './diagnosisPrompt.js'
import { judgeDiagnosis } from './diagnosisJudge.js'
import { computeEvidenceScore } from './evidenceScore.js'
import { resolveFirstActionClash } from '../overviewRepeatGate27Dec.js'
import { cleanSectionText } from '../sectionGarbleGuard28Dec.js'

export const DYNAMIC_DIAGNOSIS_MODEL = 'openai/gpt-oss-120b'
export const DYNAMIC_DIAGNOSIS_VERSION = 'direct-v1-team7'

// On the same candidate + same evidence, two concurrent report runs should not spend two LLM
// calls (double-submit / retry). For the cross-process race, a
// DB unique index is pending — it is labelled in the report.
const inFlight = new Map()

export function parseDiagnosisJson(rawText) {
  if (!rawText || typeof rawText !== 'string') return null
  try { return JSON.parse(rawText) } catch (_e) { /* fall through */ }
  const fenced = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fenced) { try { return JSON.parse(fenced[1]) } catch (_e2) { /* fall through */ } }
  const start = rawText.indexOf('{')
  const end = rawText.lastIndexOf('}')
  if (start >= 0 && end > start) {
    try { return JSON.parse(rawText.slice(start, end + 1)) } catch (_e3) { return null }
  }
  return null
}

/**
 * @param {Object} input - buildCauseDossier input + userId + matchedSituations
 * @param {Object} deps - { generateFn({messages,attempt}) => {text,actualModel,provider,tokens}, bannedSlopPattern? }
 * @returns diagnosis result; NEVER throws for LLM/judge failure (status field).
 */
export async function runDynamicDiagnosisDirect(input = {}, deps = {}) {
  const { generateFn, bannedSlopPattern = null } = deps
  if (typeof generateFn !== 'function') {
    return { status: 'ERROR', error: { message: 'dynamic diagnosis generateFn missing' }, diagnosis: null, llmCalls: 0 }
  }
  let dossier
  try { dossier = buildCauseDossier(input) } catch (err) {
    return { status: 'ERROR', error: { message: `dossier build failed: ${err?.message || err}` }, diagnosis: null, llmCalls: 0 }
  }
  const inputHash = crypto.createHash('sha256')
    .update(`${input.userId || 'anonymous'}:${JSON.stringify(dossier.evidence)}`)
    .digest('hex').slice(0, 32)
  const lockKey = `${input.userId || 'anonymous'}:${inputHash}`
  if (inFlight.has(lockKey)) return inFlight.get(lockKey)

  const run = (async () => {
    const startedAt = Date.now()
    const knownName = {
      names: [input.candidateName, input.answers?.name, input.resumeJson?.candidate?.name]
        .filter((n) => typeof n === 'string' && n.trim().length >= 2),
      companies: (Array.isArray(input.resumeJson?.experiences) ? input.resumeJson.experiences : [])
        .map((e) => e?.company || e?.employer)
        .filter((c) => typeof c === 'string' && c.trim().length >= 3),
    }
    const playbookReference = summarizePlaybookReference(input.matchedSituations || [], 4, knownName)
    const evidenceScore = computeEvidenceScore(dossier)
    let diagnosis = null, judge = null, modelMeta = null, error = null, llmCalls = 0
    const attempts = []
    const seenFlags = []
    let lastFlags = []
    let lastDiagnosis = null
    try {
      // Lane C 28 Dec (verify7): attempt 1 failed on invented-number +
      // generic, attempt 2 fixed both but rotated into two NEW flags —
      // a hard 2-attempt cap shipped the fallback. A 3rd GPT-OSS attempt
      // is allowed ONLY when the flags rotated (progress); identical
      // repeat flags mean the model is stuck and no extra call is spent.
      // Feedback is cumulative so a fix cannot reintroduce an old fault.
      for (let attempt = 1; attempt <= 3; attempt++) {
        const messages = buildDiagnosisMessages({
          dossier, playbookReference,
          // Lane E: current faults = repair work list; earlier
          // faults = do-not-reintroduce; previous diagnosis included
          // so the repair model edits the exact object it wrote.
          judgeFeedback: attempt > 1 ? lastFlags : null,
          priorJudgeFeedback: attempt > 1
            ? [...new Set(seenFlags)].filter((f) => !lastFlags.includes(f)) : null,
          previousDiagnosis: attempt > 1 ? lastDiagnosis : null,
        })
        llmCalls += 1
        const response = await generateFn({ messages, attempt })
        modelMeta = {
          requestedModel: DYNAMIC_DIAGNOSIS_MODEL,
          actualModel: response?.actualModel || null,
          provider: response?.provider || null,
          tokens: response?.tokens || null,
        }
        const rawText = typeof response?.text === 'string' ? response.text
          : typeof response?.content === 'string' ? response.content : ''
        diagnosis = parseDiagnosisJson(rawText)
        if (!diagnosis) {
          judge = { pass: false, flags: [`Model output was not valid JSON at response.text; it starts: ${JSON.stringify(rawText.slice(0, 160))}. Expected fix: return the complete diagnosis as ONE raw JSON object only — no markdown fences, no prose before or after, exactly the schema fields bottleneck/primaryCause/alternativeCause/unknowns/playbookFit/commentResponse/firstTest.`] }
          attempts.push({ attempt, parseError: true, judge })
          lastFlags = judge.flags
          lastDiagnosis = rawText.slice(0, 4000)
          seenFlags.push(...judge.flags)
          continue
        }
        judge = judgeDiagnosis({ diagnosis, dossier, playbookReference, bannedSlopPattern })
        attempts.push({ attempt, judge })
        if (judge.pass) break
        const prevFlags = [...seenFlags]
        lastFlags = [...new Set(judge.flags || [])]
        lastDiagnosis = diagnosis
        seenFlags.push(...(judge.flags || []))
        if (attempt === 2 && prevFlags.length &&
            (judge.flags || []).every((f) => prevFlags.includes(f))) break
      }
    } catch (err) {
      error = { message: err?.message || String(err) }
    }
    // Lane B: LLM repair failed validation (or a repair attempt hit a
    // transport error) — deterministic small-fault repair next, re-judged,
    // before the labelled fallback. Never waste a diagnosis on a small fault.
    let deterministicRepair = null
    if (!judge?.pass && lastDiagnosis && typeof lastDiagnosis === 'object') {
      const repaired = repairDiagnosisDeterministic(lastDiagnosis, dossier, playbookReference)
      if (repaired.diagnosis && repaired.applied.length) {
        const rejudge = judgeDiagnosis({
          diagnosis: repaired.diagnosis, dossier, playbookReference, bannedSlopPattern })
        deterministicRepair = { applied: repaired.applied, pass: rejudge.pass, flagsAfter: rejudge.flags }
        attempts.push({ attempt: 'deterministic_repair', judge: rejudge, applied: repaired.applied })
        if (rejudge.pass) { diagnosis = repaired.diagnosis; judge = rejudge; error = null }
      }
    }
    const status = error ? 'ERROR' : judge?.pass ? 'SUCCESS' : 'JUDGE_REJECTED'
    return {
      status,
      version: DYNAMIC_DIAGNOSIS_VERSION,
      source: 'dynamic_direct',
      diagnosis: status === 'SUCCESS' ? diagnosis : null,
      fallbackDiagnosis: status === 'SUCCESS' ? null : buildFallbackDiagnosis(dossier),
      otherFreeText: dossier.otherFreeText || [],
      rejectedDiagnosis: status === 'SUCCESS' ? null : diagnosis,
      judge, attempts, llmCalls, inputHash, evidenceScore, deterministicRepair,
      candidateComment: dossier.candidateComment,
      candidateCommentEvidenceId: dossier.candidateCommentEvidenceId,
      dataGaps: dossier.dataGaps,
      playbookReferenceIds: playbookReference.map((s) => s.id),
      model: modelMeta,
      latencyMs: Date.now() - startedAt,
      error,
      // For admin/debug; the raw dossier does not go in the candidate report.
      _dossier: dossier,
    }
  })()
  inFlight.set(lockKey, run)
  run.finally(() => { if (inFlight.get(lockKey) === run) inFlight.delete(lockKey) }).catch(() => {})
  return run
}



/**
 * Deterministic small-fault repair (Lane B, 28 Dec 2026). Repair
 * weightage: LLM repair with the precise judge brief runs FIRST
 * (attempts above); only when that repair still fails validation
 * does code fix the faults code can fix with certainty — schema
 * extras, enum casing, timeframe clamp, dead evidence/playbook
 * refs, invented commentResponse, slop/generic wording — using
 * supplied facts only, inventing nothing. The repaired object is
 * re-judged; the labelled deterministic fallback ships only if
 * this also fails. A small fault must never waste the whole
 * diagnosis (report never waste).
 */
const DIAGNOSIS_SCHEMA_KEYS = {
  bottleneck: ['title', 'stage', 'summary'],
  primaryCause: ['statement', 'mechanism', 'evidenceRefs', 'confidence', 'confidenceReason'],
  alternativeCause: ['statement', 'evidenceRefs', 'whyLessLikely', 'whatWouldConfirm'],
  playbookFit: ['usedSituationIds', 'rejectedSituationIds', 'note'],
  firstTest: ['action', 'timeframeDays', 'successSignal', 'failureSignal'],
}
const SMALL_FAULT_SLOP = /\b(spearheaded|leveraged|synerg(?:y|istic)|cutting-edge|results-driven|passionate|pivotal|instrumental|testament to|proven track record|delved|seamlessly integrated)\b/gi
const SMALL_FAULT_GENERIC = [
  /\bimprove your resume\b/gi, /\bnetwork more\b/gi,
  /\bapply (?:to )?more jobs\b/gi, /\bstand out from the crowd\b/gi,
  /\bin today'?s (?:competitive|job) market\b/gi, /\bkey to success\b/gi,
  /\btake your career to the next level\b/gi,
]
export function repairDiagnosisDeterministic(diagnosis, dossier = {}, playbookReference = []) {
  if (!diagnosis || typeof diagnosis !== 'object' || Array.isArray(diagnosis)) {
    return { diagnosis: null, applied: [] }
  }
  const applied = []
  const d = JSON.parse(JSON.stringify(diagnosis))
  const topKeys = [...Object.keys(DIAGNOSIS_SCHEMA_KEYS), 'unknowns', 'commentResponse']
  for (const k of Object.keys(d)) {
    if (!topKeys.includes(k)) { delete d[k]; applied.push(`dropped unexpected field ${k}`) }
  }
  for (const [section, keys] of Object.entries(DIAGNOSIS_SCHEMA_KEYS)) {
    if (!d[section] || typeof d[section] !== 'object' || Array.isArray(d[section])) continue
    for (const k of Object.keys(d[section])) {
      if (!keys.includes(k)) { delete d[section][k]; applied.push(`dropped unexpected field ${section}.${k}`) }
    }
  }
  if (typeof d.bottleneck?.stage === 'string' && d.bottleneck.stage !== d.bottleneck.stage.toLowerCase()) {
    d.bottleneck.stage = d.bottleneck.stage.toLowerCase(); applied.push('lowercased bottleneck.stage')
  }
  if (typeof d.primaryCause?.confidence === 'string') {
    const c = d.primaryCause.confidence.toLowerCase()
    if (!['high', 'medium', 'low'].includes(c)) {
      d.primaryCause.confidence = 'low'; applied.push('invalid confidence -> low')
    } else if (c !== d.primaryCause.confidence) {
      d.primaryCause.confidence = c; applied.push('lowercased primaryCause.confidence')
    }
  }
  if (dossier?.funnel?.sanity?.ok === false && d.primaryCause?.confidence === 'high') {
    d.primaryCause.confidence = 'low'; applied.push('confidence high -> low (inconsistent funnel)')
  }
  const days = d.firstTest?.timeframeDays
  if (typeof days === 'number' && Number.isFinite(days)) {
    const clamped = Math.min(30, Math.max(1, Math.round(days)))
    if (clamped !== days) { d.firstTest.timeframeDays = clamped; applied.push(`timeframeDays ${days} -> ${clamped}`) }
  }
  const validIds = new Set((dossier?.evidence || []).map((e) => e.id))
  for (const section of ['primaryCause', 'alternativeCause']) {
    const refs = d[section]?.evidenceRefs
    if (Array.isArray(refs)) {
      const kept = [...new Set(refs.filter((r) => validIds.has(r)))]
      if (kept.length !== refs.length) { d[section].evidenceRefs = kept; applied.push(`removed dead evidence refs at ${section}.evidenceRefs`) }
    }
  }
  const providedIds = new Set((playbookReference || []).map((x) => x.id))
  for (const k of ['usedSituationIds', 'rejectedSituationIds']) {
    const ids = d.playbookFit?.[k]
    if (Array.isArray(ids)) {
      const kept = ids.filter((id) => providedIds.has(id))
      if (kept.length !== ids.length) { d.playbookFit[k] = kept; applied.push(`removed unprovided situation ids at playbookFit.${k}`) }
    }
  }
  if (!dossier?.candidateComment && typeof d.commentResponse === 'string' && d.commentResponse.trim()) {
    d.commentResponse = ''; applied.push('cleared invented commentResponse (no candidate comment)')
  }
  if (!Array.isArray(d.unknowns) || d.unknowns.length === 0) {
    d.unknowns = ['What the dossier cannot confirm about the primary cause.']
    applied.push('added honest unknowns entry')
  }
  const stripWording = (v, path) => {
    if (typeof v === 'string') {
      let out = v.replace(SMALL_FAULT_SLOP, '')
      for (const re of SMALL_FAULT_GENERIC) out = out.replace(re, '')
      out = out.replace(/\s{2,}/g, ' ').replace(/\s+([.,;:!?])/g, '$1').trim()
      if (out !== v) applied.push(`stripped slop/generic wording at ${path}`)
      return out
    }
    if (Array.isArray(v)) return v.map((x, i) => stripWording(x, `${path}[${i}]`))
    if (v && typeof v === 'object') {
      for (const [k, val] of Object.entries(v)) v[k] = stripWording(val, path ? `${path}.${k}` : k)
    }
    return v
  }
  stripWording(d, '')
  // Lane D 28 Dec: markdown/garble sentence clean (same shapes as
  // live summary garble) before re-judge.
  const cleanGarble = (v, path) => {
    if (typeof v === 'string') {
      const { text, applied: a } = cleanSectionText(v)
      if (a.length && text !== v) applied.push(`cleaned garble/markdown at ${path} (${a.join('; ')})`)
      return text
    }
    if (Array.isArray(v)) return v.map((x, i) => cleanGarble(x, `${path}[${i}]`))
    if (v && typeof v === 'object') {
      for (const [k, val] of Object.entries(v)) v[k] = cleanGarble(val, path ? `${path}.${k}` : k)
    }
    return v
  }
  cleanGarble(d, '')
  return { diagnosis: d, applied }
}

/**
 * Deterministic fallback diagnosis (RERATE2: JUDGE_REJECTED 11/100
 * shipped with NO bottleneck and NO seven-day focus). Built only from
 * dossier funnel/resume facts, labelled phase_signal_fallback — never
 * presented as the dynamic diagnosis, never copies the rejected text.
 */
export function buildFallbackDiagnosis(dossier = {}) {
  const f = dossier.funnel || {}
  const apps = f.applications90d ?? null
  const screens = f.recruiterScreens90d ?? null
  const tech = f.technicalRounds90d ?? null
  const finals = f.finalRounds90d ?? null
  const offers = f.offers90d ?? null
  const rate = f.rates?.appToScreenPct ?? null
  const role = (typeof dossier.targetRole === 'string' && dossier.targetRole.trim()) ? dossier.targetRole : 'target role' // Round76: array role candidate copy fake nahi
  const missing = (Array.isArray(dossier.resume?.keywordAlignment?.missingFromResume) ? dossier.resume.keywordAlignment.missingFromResume.filter((m) => typeof m === 'string') : []).slice(0, 3) // Round76
  const visa = typeof dossier.answers?.visa === 'string' ? dossier.answers.visa : '' // Round76: array visa sponsor fake nahi
  const sponsor = /opt|cpt|h-?1b|f-?1|sponsor/i.test(visa)
  // Lane C 28 Dec (verify7): earliest leak wins. The old order put
  // finals>=2 first, so 300 apps / 15 screens (5%) / 3 finals shipped a
  // Phase-4 final-round fallback while the funnel signal, the candidate
  // comment ("rarely get recruiter calls") and the weakest evidence
  // pillar (resume) all pointed at screening. Final stage now requires
  // the application-to-screen rate to be healthy (>=8%, the dossier's
  // own healthy threshold) or unknown.
  let stage = 'screening'
  if ((offers ?? 0) >= 1) stage = 'offer'
  else if (sponsor && rate !== null && rate < 2 && (apps ?? 0) >= 100) stage = 'application'
  else if (rate !== null && rate < 8 && (apps ?? 0) >= 50) stage = 'screening'
  else if ((finals ?? 0) >= 2) stage = 'final'
  else if ((tech ?? 0) >= 3 && (finals ?? 0) === 0) stage = 'technical'
  else if ((screens ?? 0) >= 4 && (tech ?? 0) <= 1) stage = 'screening'
  else if (apps !== null && apps < 30) stage = 'application'
  else if (rate !== null && rate < 4) stage = 'screening'
  const nums = [
    apps !== null ? `${apps} applications` : null,
    screens !== null ? `${screens} recruiter screens` : null,
    tech !== null ? `${tech} technical rounds` : null,
    finals !== null ? `${finals} finals` : null,
    offers !== null ? `${offers} offers` : null,
  ].filter(Boolean).join(', ')
  const TITLES = {
    application: sponsor
      ? `Sponsorship/application filter is the first gate for ${role}`
      : `Application volume/targeting is the first gate for ${role}`,
    screening: `Resume is screened out for ${role}${missing.length ? `: ${missing.slice(0, 2).join(' and ')} proof missing` : ''}`,
    technical: `Interviews start for ${role} and stop at technical depth`,
    final: `${finals ?? ''} finals, no offer: final-round conversion for ${role}`.trim(),
    offer: `Offer in hand for ${role}: choose and negotiate well`,
  }
  const TESTS = {
    application: 'Apply to 10 sponsor-matched, tightly-fit roles this week and record every response; no Easy Apply volume.',
    screening: `Rewrite the top role bullets to prove ${missing[0] || 'the missing JD skills'} with dated work, then send 10 targeted applications and record screens.`,
    technical: 'Record two 30-minute depth answers on your strongest project (decisions, trade-offs, numbers) and fix every gap you hear.',
    final: 'Write a one-page final-round story: strongest result, scope, why this company, and your compensation/visa facts; rehearse it aloud twice.',
    offer: 'Compare the offer against your floor (pay, sponsorship timeline, start date) in writing before responding.',
  }
  return {
    bottleneck: { title: TITLES[stage], stage,
      summary: `${nums ? `Reported funnel: ${nums}. ` : ''}${stage === 'screening' && rate !== null ? `Application-to-screen conversion is ${rate}%. ` : ''}${stage === 'screening' && missing.length ? `Market skills not yet proven in dated bullets: ${missing.join(', ')}. ` : ''}This is a clearly labelled fallback based only on your reported funnel numbers${missing.length && stage === 'screening' ? ' and the keyword evidence' : ''}, because the detailed diagnosis did not pass its quality check in this run. It is not a confirmed cause; a re-run or admin review will confirm the real constraint.` },
    primaryCause: {
      statement: stage === 'screening' && missing.length
        ? `Screeners do not see ${missing.join(', ')} proven in dated bullets for ${role}.`
        : `The funnel stops first at the ${stage} stage for ${role}${nums ? ` (${nums})` : ''}.`,
      mechanism: 'Fallback from reported funnel stage conversion only; mechanism needs admin/dynamic confirmation.',
      evidenceRefs: [], confidence: 'low',
      confidenceReason: 'Deterministic fallback after judge rejection; self-reported funnel only.',
    },
    alternativeCause: { statement: 'Channel/targeting mix could be diluting fit.',
      evidenceRefs: [], whyLessLikely: 'Fallback cannot rank alternatives without the dynamic pass.',
      whatWouldConfirm: 'First test result plus admin review of the rejected diagnosis.' },
    unknowns: ['Dynamic diagnosis judge-rejected this run; cause is fallback, not confirmed.'],
    commentResponse: '',
    firstTest: { action: TESTS[stage], timeframeDays: 7,
      successSignal: 'Response/screen movement within the test batch.',
      failureSignal: 'No movement: constraint sits earlier than this stage; escalate to admin review.' },
    diagnosis_source: 'phase_signal_fallback',
    isFallback: true,
  }
}

/**
 * Map the diagnosis into candidate-facing report sections.
 * The shape is the old one (the frontend will not break), and the content is from the candidate's
 * real cause. If not SUCCESS, an honest fallback label.
 */

// Single source for phase: diagnosis stage decides; old phase is a signal
// only and must never contradict the bottleneck on the same page
// (download-report critic veto 1).
const STAGE_PHASE = {
  application: { id: 1, shortName: 'Resume -> Screen' },
  screening: { id: 2, shortName: 'Screen -> Tech' },
  technical: { id: 3, shortName: 'Tech -> Final' },
  final: { id: 4, shortName: 'Final -> Offer' },
  offer: { id: 4, shortName: 'Final -> Offer' },
}
function setPhaseFromStage(report, stage) {
  const ph = STAGE_PHASE[String(stage || '').toLowerCase()]
  if (!ph) return
  report.phase = { id: ph.id, shortName: ph.shortName, name: `Phase ${ph.id}: ${ph.shortName}`, stage, source: 'dynamic_diagnosis' }
  // Saare phase mirrors ek saath: pehle sirf report.phase badalta tha,
  // funnel_stages/funnel_phase_90d purana phase rakhe rehte the —
  // overview Phase 4, bottleneck section Phase 1 (28 Dec Alekya).
  report.bottleneckStageId = ph.id
  report.current_phase_id = ph.id
  report.detectedPhase = `Phase ${ph.id}`
  report.funnel_phase_90d = `Phase ${ph.id}`
  if (report.funnel_stages && typeof report.funnel_stages === 'object' && !Array.isArray(report.funnel_stages)) {
    report.funnel_stages.bottleneckStageId = ph.id
    report.funnel_stages.phaseNumber = ph.id
    report.funnel_stages.phaseId = ph.id
    report.funnel_stages.phase90d = `Phase ${ph.id}`
  }
  if (report.career_journey && typeof report.career_journey === 'object') {
    report.career_journey.current_phase_id = ph.id
    report.career_journey.phase_name = ph.shortName
  }
  if (report.primary_bottleneck && typeof report.primary_bottleneck === 'object') {
    report.primary_bottleneck.phase = `Phase ${ph.id}`
    report.primary_bottleneck.phaseNumber = ph.id
    report.primary_bottleneck.bottleneckStageId = ph.id
  }
}

export function applyDynamicDiagnosisToReport(report, result) {
  if (!report || typeof report !== 'object') return report
  const phaseSignal = report.phase
    ? { id: report.phase.id ?? null, name: report.phase.name || null, title: report.primary_bottleneck?.title || null, signalOnly: true }
    : null

  if (!result || result.status !== 'SUCCESS' || !result.diagnosis) {
    report.dynamic_diagnosis = {
      status: result?.status || 'ERROR',
      source: 'phase_signal_fallback',
      version: DYNAMIC_DIAGNOSIS_VERSION,
      note: 'The detailed diagnosis did not pass its quality check in this run; this bottleneck is a labelled funnel-stage fallback, not a confirmed cause. A re-run or admin review is needed.',
      judgeFlags: result?.judge?.flags || [],
      error: result?.error || null,
      candidateComment: result?.candidateComment || null,
      phaseSignal,
      evidenceScore: result?.evidenceScore || null,
    }
    const fb = result?.fallbackDiagnosis ||
      (result?._dossier ? buildFallbackDiagnosis(result._dossier) : null)
    // The fallback note says "admin review needed" — make that true in
    // the flags admin actually reads (verify7 shipped degraded=false,
    // needsAdminReview=false alongside the fallback).
    report.needsAdminReview = true
    if (!Array.isArray(report.adminFlags)) report.adminFlags = []
    if (!report.adminFlags.some((f) => f?.kind === 'dynamic_diagnosis_fallback')) {
      report.adminFlags.push({ kind: 'dynamic_diagnosis_fallback', severity: 'review',
        reason: result?.status || 'ERROR',
        action: 'Dynamic diagnosis did not pass its judge; candidate sees a labelled funnel fallback. Re-run or confirm the real cause before the call.' })
    }
    if (fb?.bottleneck) {
      report.primary_bottleneck = {
        title: fb.bottleneck.title, summary: fb.bottleneck.summary,
        stage: fb.bottleneck.stage,
        diagnosis_source: 'phase_signal_fallback', isFallback: true,
      }
      report.primaryBottleneck = report.primary_bottleneck
      setPhaseFromStage(report, fb.bottleneck.stage)
      report.sectionGuidance = {
        ...(report.sectionGuidance || {}),
        sevenDayFocus: { action: fb.firstTest?.action, timeframeDays: 7,
          successSignal: fb.firstTest?.successSignal,
          failureSignal: fb.firstTest?.failureSignal, isFallback: true },
      }
      report.fallbackFirstTest = fb.firstTest || null
      report.primary_bottleneck.firstTest = fb.firstTest || null
      report.dynamic_diagnosis.sectionGuidance = report.sectionGuidance
      report.dynamic_diagnosis.fallbackBottleneck = report.primary_bottleneck
      report.dynamic_diagnosis.otherFreeText = result?.otherFreeText || []
      report.dynamic_diagnosis.evidenceDisplayState =
        result?.evidenceScore?.displayState || null
    } else if (report.primary_bottleneck) {
      report.primary_bottleneck = { ...report.primary_bottleneck, diagnosis_source: 'phase_signal_fallback' }
      report.primaryBottleneck = report.primary_bottleneck
    }
    // Judge-rejected candidate comment is never silently dropped: it is
    // quoted back with the honest failure label (critic 24 Dec).
    if (result?.candidateComment && !report.commentResponse) {
      report.commentResponse = `You wrote: "${String(result.candidateComment).slice(0, 200)}" Your comment is recorded and was not ignored: the dynamic diagnosis did not pass its quality judge in this run, so this report does not pretend your concern is already answered. It needs a re-run or admin review before a cause is claimed.`
      report.commentStatus = 'judge_rejected_not_dropped'
      report.candidateComment = result.candidateComment
    }
    // Deepanjan cap also on the fallback path.
    if (Array.isArray(report.priorityActions) && report.priorityActions.length > 3) {
      report.laterActions = [...new Set([...report.priorityActions.slice(3, 9),
        ...(Array.isArray(report.laterActions) ? report.laterActions : [])])]
      report.priorityActions = report.priorityActions.slice(0, 3)
      report.top_actions = report.priorityActions
    }
    return report
  }

  const d = result.diagnosis
  const bottleneck = {
    ...(report.primary_bottleneck || {}),
    title: d.bottleneck.title,
    stage: d.bottleneck.stage,
    summary: d.bottleneck.summary,
    diagnosis: d.bottleneck.summary,
    evidence: d.primaryCause.statement,
    whyItMatters: d.primaryCause.mechanism,
    primaryCause: d.primaryCause,
    alternativeCause: d.alternativeCause,
    commentResponse: d.commentResponse || '',
    firstTest: d.firstTest,
    diagnosis_source: 'dynamic_direct',
    phaseSignal,
  }
  report.primary_bottleneck = bottleneck
  report.primaryBottleneck = bottleneck
  setPhaseFromStage(report, d.bottleneck.stage)

  // Section guidance: every section from the candidate's cause, not a playbook script.
  const sectionGuidance = {
    overview: { bottleneckTitle: d.bottleneck.title, stage: d.bottleneck.stage, summary: d.bottleneck.summary, commentResponse: d.commentResponse || '' },
    resumeFocus: d.bottleneck.stage === 'application' || d.bottleneck.stage === 'screening'
      ? `Your resume work must break this constraint: ${d.primaryCause.statement}`
      : `Your resume is not the main constraint at this stage; the cause is: ${d.primaryCause.statement}`,
    sevenDayFocus: { action: d.firstTest.action, timeframeDays: d.firstTest.timeframeDays, successSignal: d.firstTest.successSignal, failureSignal: d.firstTest.failureSignal },
    thirtySixtyNinetyFocus: {
      verifyAlternative: d.alternativeCause.whatWouldConfirm,
      unknownsToClose: d.unknowns,
    },
  }

  // Mirror to the top-level fields every surface reads (fallback path
  // already did; SUCCESS only nested them under dynamic_diagnosis, so
  // report.sectionGuidance/commentResponse stayed stale/absent).
  report.sectionGuidance = { ...(report.sectionGuidance || {}), ...sectionGuidance }
  report.commentResponse = d.commentResponse || ''
  if (result.candidateComment) report.candidateComment = result.candidateComment

  // Top priority #1 = firstTest (the action-items-overwhelming fix:
  // one clear first step, the rest of the list behind it with a cap).
  const firstAction = {
    title: d.firstTest.action,
    why: d.primaryCause.statement,
    timeframeDays: d.firstTest.timeframeDays,
    successSignal: d.firstTest.successSignal,
    source: 'dynamic_direct_first_test',
  }
  const existing = Array.isArray(report.priorityActions) ? report.priorityActions
    : Array.isArray(report.top_actions) ? report.top_actions : []
  const deduped = existing.filter((a) => {
    const t = String(a?.title || a?.action || a || '').toLowerCase()
    return t && !t.includes(String(d.firstTest.action).toLowerCase().slice(0, 40))
  })
  // Deepanjan: at most 3 priority actions visible, rest labelled later.
  // Point 6 (27 Dec 2026): firstAction gate bypass off — an alreadyTried
  // repeat becomes next-level, and a clash with Day-1 ends by changing the Day-1 step.
  // Cause/why stays the same, cost 0 (code repair).
  const clash = resolveFirstActionClash({
    firstAction,
    sevenDayQuickPlan: report.sevenDayQuickPlan || [],
    alreadyTried: report.user_answers?.alreadyTried || report.answers?.alreadyTried || [],
    ctx: { targetRole: report.targetRole || report.target_role || '' },
  })
  if (clash.repaired > 0) {
    report.sevenDayQuickPlan = clash.sevenDayQuickPlan
    report.first_action_clash_check = { repaired: clash.repaired, flags: clash.flags }
    if (clash.firstAction?.reframedNextLevel && report.sectionGuidance?.sevenDayFocus)
      report.sectionGuidance.sevenDayFocus = { ...report.sectionGuidance.sevenDayFocus,
        action: clash.firstAction.title }
  }
  const _firstIsUnstructured = !clash.firstAction?.tool && !clash.firstAction?.resourceTool && !clash.firstAction?.effort && !clash.firstAction?.duration && !(Array.isArray(clash.firstAction?.steps) && clash.firstAction.steps.length > 0)
  const _allDedupedStructured = deduped.length >= 3 && deduped.every((c) => Array.isArray(c?.steps) && c.steps.length > 0)
  const _appIntentRe = /\b(applications?|easy[\s\u2011-]*apply|one[\s\u2011-]*click|submi(?:t|ssions?)|launch\s+\d+\s+targeted)\b/i
  const _firstActionTitle = String(clash.firstAction?.title || '')
  const _firstOverlapsStructured = _appIntentRe.test(_firstActionTitle) && deduped.some(
    (a) => Array.isArray(a?.steps) && a.steps.length > 0 && _appIntentRe.test(String(a?.title || a?.action || '')),
  )
  const allActions = (_allDedupedStructured || (_firstIsUnstructured && deduped.length >= 3) || _firstOverlapsStructured)
    ? deduped
    : [clash.firstAction, ...deduped]
  report.priorityActions = allActions.slice(0, 3)
  // RERATE2: merge pre-existing laterActions; recomputing from the 3
  // priority actions alone emptied the later list (89/100).
  report.laterActions = [...new Map([...allActions.slice(3, 9),
    ...(Array.isArray(report.laterActions) ? report.laterActions : [])]
    .map((a) => [String(a?.title || a?.action || a).toLowerCase().slice(0, 80), a])).values()]
  report.top_actions = report.priorityActions

  report.dynamic_diagnosis = {
    status: 'SUCCESS',
    source: 'dynamic_direct',
    version: DYNAMIC_DIAGNOSIS_VERSION,
    diagnosis: d,
    sectionGuidance,
    evidenceScore: result.evidenceScore,
    evidenceDisplayState: result.evidenceScore?.displayState || null,
    otherFreeText: result.otherFreeText || [],
    candidateComment: result.candidateComment,
    candidateCommentEvidenceId: result.candidateCommentEvidenceId,
    dataGaps: result.dataGaps,
    playbookReferenceIds: result.playbookReferenceIds,
    playbookFit: d.playbookFit,
    phaseSignal,
    model: result.model,
    llmCalls: result.llmCalls,
    latencyMs: result.latencyMs,
  }
  return report
}

export default { runDynamicDiagnosisDirect, applyDynamicDiagnosisToReport, parseDiagnosisJson, repairDiagnosisDeterministic, DYNAMIC_DIAGNOSIS_MODEL, DYNAMIC_DIAGNOSIS_VERSION }
