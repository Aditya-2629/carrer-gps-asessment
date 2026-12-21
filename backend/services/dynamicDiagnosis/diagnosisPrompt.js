/**
 * Diagnosis prompt builder for the dynamic (shadow) bottleneck diagnosis.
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

export function buildDiagnosisMessages({ dossier, playbookReference = [], judgeFeedback = null } = {}) {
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
9. FALSIFIABLE FIRST TEST. End with one concrete test the candidate can run in days, with the signal that would confirm the cause and the signal that would prove it wrong.

Return ONLY valid JSON with exactly this shape:
{
  "bottleneck": { "title": "short specific title naming the stage and constraint", "stage": "application|screening|technical|final|offer|readiness", "summary": "2-3 sentences, candidate-specific, with numbers from the dossier" },
  "primaryCause": { "statement": "the most likely real cause", "mechanism": "how this cause produces the observed funnel pattern", "evidenceRefs": ["E1", "E2"], "confidence": "high|medium|low", "confidenceReason": "why this confidence level, including sample size" },
  "alternativeCause": { "statement": "second most likely cause", "evidenceRefs": ["E3"], "whyLessLikely": "...", "whatWouldConfirm": "observable evidence that would make this the primary cause" },
  "unknowns": ["things the dossier cannot tell us that matter"],
  "playbookFit": { "usedSituationIds": [], "rejectedSituationIds": [], "note": "why the used situations fit the evidence, or why none fit" },
  "firstTest": { "action": "one concrete action", "timeframeDays": 7, "successSignal": "observable result if the cause is right", "failureSignal": "observable result if the cause is wrong" }
}`

  const userParts = [
    'CAUSE DOSSIER (the only candidate facts you may use):',
    JSON.stringify(dossier, null, 2),
    '',
    'PLAYBOOK REFERENCE LIBRARY (patterns that might fit — reference only, never a script):',
    playbookReference.length
      ? JSON.stringify(playbookReference, null, 2)
      : '(no situations matched — diagnose from evidence alone)',
  ]

  if (judgeFeedback?.length) {
    userParts.push(
      '',
      'YOUR PREVIOUS DIAGNOSIS WAS REJECTED BY THE QUALITY JUDGE FOR THESE REASONS:',
      ...judgeFeedback.map((f) => `- ${f}`),
      'Rewrite the full JSON diagnosis fixing every point. Stay inside the dossier evidence.'
    )
  }

  userParts.push('', 'Return ONLY the JSON object now.')

  return [
    { role: 'system', content: system },
    { role: 'user', content: userParts.join('\n') },
  ]
}

export default { buildDiagnosisMessages, summarizePlaybookReference }
