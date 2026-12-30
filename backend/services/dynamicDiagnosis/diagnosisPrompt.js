/**
 * Diagnosis prompt builder for the dynamic bottleneck diagnosis (DIRECT main flow).
 *
 * Design intent:
 *  - The dossier is the ONLY source of candidate facts. Every claim must
 *    cite evidence ids from it.
 *  - The situational playbook is a REFERENCE LIBRARY of real-market
 *    patterns, not a script. The model may use a situation only when the
 *    dossier evidence actually fits it, and must say when none fit.
 *    (This replaces "GROUNDING IN SITUATIONAL PLAYBOOK (MANDATORY)" in the
 *    new path only; the old action-plan path is untouched.)
 *  - The deterministic phase is a signal that can be wrong.
 *  - Honesty rules are in the prompt AND enforced by the judge afterwards:
 *    no invented numbers, no hiring predictions, calibrated confidence,
 *    explicit unknowns, a falsifiable first test.
 */

import { redactPiiText } from './causeDossier.js'

import { PRECISION } from '../../ai/promptPrecision.js'

export function summarizePlaybookReference(matchedSituations = [], max = 4, knownName = '') {
  // ID + trigger + phase ONLY. Matched situations in the live report have
  // already been token-interpolated with invented defaults (fallback tech
  // stacks, call/application counts, real company/project names) — sending
  // rootCause/actionableFix verbatim would smuggle fabricated candidate
  // facts past dossier redaction. The trigger describes the pattern; the
  // diagnosis must still prove fit from dossier evidence.
  return (Array.isArray(matchedSituations) ? matchedSituations : [])
    .slice(0, max)
    .map((s) => ({
      id: s.id,
      trigger: redactPiiText(s.trigger || '', knownName).slice(0, 240),
      phase: s.phase || null,
    }))
    .filter((s) => s.id)
}

export function buildDiagnosisMessages({ dossier, playbookReference = [], judgeFeedback = null, priorJudgeFeedback = null, previousDiagnosis = null } = {}) {
  const system = `You are a senior hiring-market diagnostician for Crafture Career GPS. Your job is to find the ONE real bottleneck in this candidate's job search and the most likely cause behind it, using only the evidence dossier provided.

HARD RULES:
1. EVIDENCE ONLY. Every factual claim must cite evidence ids from the dossier (like "E3"). If the dossier does not contain it, you do not know it. Never invent numbers, percentages, company names, skills, or history.
2. MISSING DATA IS NOT A FINDING. If a section says dataAvailable=false (for example no LinkedIn), make no claim about it. List it under unknowns instead.
3. PHASE IS A SIGNAL, NOT THE ANSWER. The deterministic phase in the dossier comes from funnel thresholds and can be wrong, especially with small samples. Agree or disagree based on evidence, and say why.
4. PLAYBOOK IS A REFERENCE LIBRARY, NOT A SCRIPT. The playbook situations below are real-market patterns that MIGHT fit. Use one only when dossier evidence fits its trigger. If none fit, say so and diagnose from evidence alone. Never force the candidate into a situation, and never copy playbook wording as if it were this candidate's facts. Generic advice that would not work in the real market (for example "apply more" to someone already applying heavily with a sponsorship filter problem, or "network more" with no specific mechanism) is a failure.
5. ONE BOTTLENECK, ONE PRIMARY CAUSE. Also give the strongest alternative cause and what evidence would confirm it. Do not list five equal problems.
6. CALIBRATED CONFIDENCE. Use high only when multiple independent evidence items point the same way and sample sizes are meaningful. Small funnel numbers mean low or medium confidence, and you must say what is unknown.
7. NO PREDICTIONS. Numbers anywhere in your output (including unknowns and firstTest text) must come from the dossier; only timeframeDays may be a new number. Never predict hiring, callbacks, offers, timelines to a job, or success percentages. No guarantees. A score in the dossier describes evidence strength, not hiring probability.
8. PLAIN LANGUAGE. Short sentences. No corporate buzzwords (leverage, synergy, holistic, cutting-edge, spearheaded, passionate, results-driven). Name the candidate's actual role, numbers and constraints.
9. CANDIDATE COMMENT. If the dossier has candidateComment, your commentResponse must answer that exact concern in the candidate's own terms — what the evidence says about it, agree or disagree with evidence. Ignoring it or generic reassurance is a failure. If there is no candidateComment, commentResponse must be an empty string. Dossier otherFreeText (e.g. searchMethodsOther) is a questionnaire answer, NOT the candidate comment: use it as evidence, never quote it as "You wrote" and never put it in commentResponse.
10. FALSIFIABLE FIRST TEST. End with one concrete test the candidate can run in days, with the signal that would confirm the cause and the signal that would prove it wrong.
11. FUNNEL SANITY. A band answer (funnel.bands, e.g. "151–300") is a range: quote the band, never a single exact count or midpoint. If funnel.sanity.ok is false, say plainly that the reported numbers do not line up, keep confidence low, and do not assert a stage leak from inconsistent numbers. Missing numbers are unknown, not zero and not a finding.
12. OFFER / HEALTHY FUNNEL. If funnel.hasOffer or funnel.healthy is true, acknowledge the offer or the converting funnel first. Never call such a candidate a screening "proof gap"; the bottleneck is downstream (final/offer/readiness) or it is about choosing and negotiating well.
13. COMMENT RECONCILIATION. commentResponse must reconcile the comment with the funnel numbers: "you said X; the numbers show Y; that lines up / does not line up because Z; the primary constraint is ...". Never claim agreement ("your comment points at the same stage") when the funnel contradicts the comment.
14. ONE STAGE EVERYWHERE. bottleneck.title, bottleneck.stage, bottleneck.summary, primaryCause and commentResponse must all name the SAME primary constraint/stage. If the title says sponsorship filter (application stage), commentResponse must not call the primary leak "after the first call" (screening) or final-round unless it explicitly reconciles: "you said X; the numbers show Y; that does not line up because Z; the primary constraint is still <stage> because ...". A title/stage/comment mismatch is a judge failure.

16. CLEAN ENGLISH ONLY. Every candidate-facing sentence is plain English. Never mix Hindi/Hinglish internal wording, never explain the judge/fallback process in another language.
15. PRE-RETURN SELF-CHECK (judge rejects on these — verify silently before answering): (a) scan every number in your output; each must appear verbatim in the dossier, else delete it (timeframeDays excepted); (b) primaryCause.evidenceRefs must contain at least two evidence ids from two different dossier sources; (c) name at least three candidate-specific details (visa, missing skills, channels, past titles, stated challenge) so this could not fit another user; (d) if LinkedIn dataAvailable=false, the word LinkedIn may appear only in unknowns as not-provided; (e) bottleneck.title stage words must match bottleneck.stage exactly (application title = application stage, screening title = screening stage).

Return ONLY valid JSON with exactly this shape:
{
  "bottleneck": { "title": "short specific title naming the stage and constraint", "stage": "application|screening|technical|final|offer|readiness", "summary": "2-3 sentences, candidate-specific, with numbers from the dossier" },
  "primaryCause": { "statement": "the most likely real cause", "mechanism": "how this cause produces the observed funnel pattern", "evidenceRefs": ["E1", "E2"], "confidence": "high|medium|low", "confidenceReason": "why this confidence level, including sample size" },
  "alternativeCause": { "statement": "second most likely cause", "evidenceRefs": ["E3"], "whyLessLikely": "...", "whatWouldConfirm": "observable evidence that would make this the primary cause" },
  "unknowns": ["things the dossier cannot tell us that matter"],
  "playbookFit": { "usedSituationIds": [], "rejectedSituationIds": [], "note": "why the used situations fit the evidence, or why none fit" },
  "commentResponse": "direct answer to the candidate's own comment, or empty string if none",
  "firstTest": { "action": "one concrete action", "timeframeDays": 7, "successSignal": "observable result if the cause is right", "failureSignal": "observable result if the cause is wrong" }
}`

  const systemPrecise = system + PRECISION.diagnosis
  const appsUnknown = dossier?.funnel?.applications90d == null || dossier?.funnel?.applications90d === 'not_sure'
  const userParts = [
    ...(appsUnknown ? [
      'UNKNOWN FUNNEL GUARD (MANDATORY):',
      "Applications: NOT PROVIDED (do NOT write 'submitted no applications', 'no applications', 'not submitted any applications', '0 applications', '0% Easy Apply', or 'Easy Apply share')",
      '',
    ] : []),
    'CAUSE DOSSIER (the only candidate facts you may use):',
    JSON.stringify(dossier, null, 2),
    '',
    'PLAYBOOK REFERENCE LIBRARY (patterns that might fit — reference only, never a script):',
    playbookReference.length
      ? JSON.stringify(playbookReference, null, 2)
      : '(no situations matched — diagnose from evidence alone)',
  ]

  if (judgeFeedback?.length) {
    // Lane E (28 Dec 2026) critic->repair brief: each judge flag
    // already carries exact fault + field location + expected fix.
    // The previous diagnosis itself must reach the repair call —
    // without it the model rewrites blind and rotates into new
    // faults. Current faults are the work list; prior faults are
    // do-not-reintroduce only, not still-failing claims.
    userParts.push(
      '',
      'REPAIR BRIEF — YOUR PREVIOUS DIAGNOSIS WAS REJECTED BY THE QUALITY JUDGE. Fix ONLY the numbered faults below, at the exact field location each one names, exactly as its Expected fix says. Keep every field and sentence not named in a fault EXACTLY as in your previous diagnosis below. Return the COMPLETE corrected JSON object.',
      ...judgeFeedback.map((f, i) => `${i + 1}. FAULT: ${f}`),
    )
    if (priorJudgeFeedback?.length) {
      userParts.push(
        'Earlier faults already fixed in your previous diagnosis — do NOT reintroduce any of these:',
        ...priorJudgeFeedback.map((f) => `- ${f}`),
      )
    }
    if (previousDiagnosis) {
      userParts.push(
        'YOUR PREVIOUS DIAGNOSIS (repair this exact object; do not start over):',
        typeof previousDiagnosis === 'string'
          ? previousDiagnosis.slice(0, 4000)
          : JSON.stringify(previousDiagnosis, null, 2),
      )
    }
    userParts.push('Stay inside the dossier evidence. No new numbers, no new claims beyond fixing the named faults.')
  }

  userParts.push('', 'Return ONLY the JSON object now.')

  return [
    { role: 'system', content: systemPrecise },
    { role: 'user', content: userParts.join('\n') },
  ]
}

export default { buildDiagnosisMessages, summarizePlaybookReference }
