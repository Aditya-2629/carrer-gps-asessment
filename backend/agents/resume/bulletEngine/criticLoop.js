/**
 * Critic Loop — per-bullet rewrite -> checker -> retry ONLY failed bullets.
 *
 * rewriteFn is injectable: stub/mock in tests, live GPT-OSS adapter later.
 * The whole resume is never retried; bullets that pass are never re-sent
 * (rewriteCalls proves it). Retry cap 2 per bullet; after the cap the
 * result is honest degraded + admin flag — never a fake pass.
 *
 * rewriteFn({ bullet, issues, briefEntry, attempt })
 *   -> { rewritten, addedMetrics?, addedKeywords?, metricStatus? } | string
 * checkerFn(bullets) -> { issues, errors }  (default: bulletGuards)
 */

import { checkBulletEngine } from './bulletGuards.js'
import { repairFinalTenseBullet, neighbourGrammarIssues }
  from '../validation/dictionaryRepair.js'
import { formatExactFaultBrief, normalizeExactFaults }
  from '../validation/exactFaultContract.js'
import { ensureNonEmptyRewrites } from '../../../utils/emptyRewriteGuard.js'

export const MAX_BULLET_RETRIES = 2

export async function runBulletCriticLoop({
  bullets = [],
  rewriteFn,
  checkerFn = null,
  briefByBulletId = null,
  maxRetries = MAX_BULLET_RETRIES,
  guardArgs = {},
} = {}) {
  const cap = Math.max(0, Math.min(Number(maxRetries) || 0, MAX_BULLET_RETRIES))
  let work = (bullets || []).map((b) => ({ ...b }))
  // Dictionary-first final tense + neighbour repair (28 Dec): a
  // current-role past opener ("Showcased...") or "and triggered" /
  // "to triggered" is code-certain — fix it here instead of spending
  // a paid per-bullet retry, and re-apply after every rewrite return.
  const deterministicFixes = []
  const grammarFlags = []
  const applyDeterministic = (bullet) => {
    const text = typeof bullet.rewritten === 'string' ? bullet.rewritten : ''
    if (!text) return
    const current = Boolean(bullet.isCurrentRole) && bullet.section !== 'projects'
    // Completeness guard (verify4): truncated / incomplete-phrase
    // rewrites roll back to the original bullet + flag, never ship.
    const r = repairFinalTenseBullet(text, { current,
      original: typeof bullet.original === 'string' ? bullet.original : null })
    for (const f of r.flags || [])
      if (!grammarFlags.some((g) => g.bulletId === bullet.bulletId
        && g.kind === f.kind))
        grammarFlags.push({ bulletId: bullet.bulletId, ...f })
    if (r.text !== text) {
      bullet.rewritten = r.text
      if (typeof bullet.rewrittenText === 'string') bullet.rewrittenText = r.text
      if (r.rolledBack) {
        // Added metric/keyword claims belonged to the rolled-back
        // rewrite; keeping them would prep a metric no longer in
        // the bullet.
        bullet.addedMetrics = []
        bullet.addedKeywords = []
      }
      deterministicFixes.push({ bulletId: bullet.bulletId, fixes: r.fixes })
    }
  }
  // Verify5: an empty rewrite fills from the original before
  // checking (the retry loop can still improve it); removal only
  // when the original is empty too, count flagged.
  const emptyGuard = ensureNonEmptyRewrites(work, { source: 'bullet_critic_loop' })
  work = emptyGuard.bullets
  if (emptyGuard.flag) grammarFlags.push({ bulletId: null,
    kind: emptyGuard.flag.kind, action: emptyGuard.flag.action,
    count: emptyGuard.flag.count })
  work.forEach(applyDeterministic)
  const byId = new Map(work.map((b) => [String(b.bulletId), b]))
  const check = typeof checkerFn === 'function'
    ? checkerFn
    : (list) => checkBulletEngine({ bullets: list, ...guardArgs })

  if (typeof rewriteFn !== 'function') {
    const initial = check(work)
    return {
      status: 'degraded', degraded: true, reason: 'rewrite_fn_not_configured',
      bullets: work, rewriteCalls: 0, attemptsByBulletId: {},
      remainingIssues: initial.issues,
      adminFlags: [{
        bulletId: null, kind: 'bullet_engine_degraded',
        action: 'Bullet critic loop has no rewriteFn configured; bullets were checked but not fixed. Do not treat as passed.',
      }, ...grammarFlags.map((f) => ({
        bulletId: f.bulletId, kind: f.kind, action: f.action }))],
      grammarFlags, deterministicFixes,
    }
  }

  // Duplicate bulletIds make per-bullet retry ambiguous (map keeps one
  // copy, the other fails forever) — honest degraded, never fake pass.
  const idCounts = new Map()
  for (const b of work) idCounts.set(String(b.bulletId), (idCounts.get(String(b.bulletId)) || 0) + 1)
  const duplicateIds = [...idCounts.entries()].filter(([, n]) => n > 1).map(([id]) => id)
  if (duplicateIds.length > 0) {
    const initial = check(work)
    return {
      status: 'degraded', degraded: true, reason: 'duplicate_bullet_ids',
      bullets: work, rewriteCalls: 0, attemptsByBulletId: {},
      remainingIssues: initial.issues, remainingErrors: initial.errors,
      adminFlags: [...duplicateIds.map((id) => ({
        bulletId: id, kind: 'duplicate_bullet_id',
        action: `bulletId "${id}" appears more than once; per-bullet retry cannot target it safely. Admin must dedupe before sending.`,
      })), ...grammarFlags.map((f) => ({
        bulletId: f.bulletId, kind: f.kind, action: f.action }))],
      grammarFlags, deterministicFixes,
    }
  }

  const attemptsByBulletId = {}
  let rewriteCalls = 0
  // Lane D: neighbour-grammar faults (infinitive+past, conjunction
  // mismatch) were computed only AFTER the loop, so they never
  // reached the writer brief and shipped as remaining errors. Merge
  // them into the checked errors so the exact span/rule/fix is what
  // the per-bullet retry is asked to repair.
  const neighbourErrorsOf = () => work.flatMap((b) =>
    neighbourGrammarIssues(b.rewritten || '', {
      current: Boolean(b.isCurrentRole) && b.section !== 'projects' })
      .map((i) => ({ bulletId: b.bulletId,
        type: i.subtype || 'neighbour_grammar',
        severity: 'error', detail: i.detail, fix: i.fix,
        span: b.rewritten || '' })))
  const checkWithNeighbour = () => {
    const base = check(work)
    const seen = new Set(base.errors.map((e) =>
      `${e.bulletId}|${e.type}|${e.detail}`))
    const extra = neighbourErrorsOf().filter((e) =>
      !seen.has(`${e.bulletId}|${e.type}|${e.detail}`))
    return { ...base, errors: [...base.errors, ...extra],
      issues: [...base.issues, ...extra] }
  }
  let current = checkWithNeighbour()
  const failedIds = () => [...new Set(
    current.errors.map((i) => i.bulletId).filter((id) => id != null).map(String)
  )]
  // Errors with no bulletId cannot be retried per-bullet; they stay
  // remaining and force degraded at the end (honest, not hidden).
  let pending = failedIds()

  for (let round = 1; round <= cap && pending.length > 0; round += 1) {
    const stillFailing = []
    for (const id of pending) {
      const bullet = byId.get(id)
      if (!bullet) continue
      const issues = current.errors.filter((i) => String(i.bulletId) === id)
      attemptsByBulletId[id] = (attemptsByBulletId[id] || 0) + 1
      rewriteCalls += 1
      try {
        const out = await rewriteFn({
          bullet: { ...bullet },
          issues,
          briefEntry: briefByBulletId
            ? (briefByBulletId instanceof Map ? briefByBulletId.get(id) : briefByBulletId[id]) || null
            : null,
          attempt: round,
          // Precise brief per fault: canonical { location, verbatimSpan, ruleBroken, expectedFix }.
          feedback: formatExactFaultBrief(normalizeExactFaults(issues, {
            defaultLocation: id,
            currentText: bullet.rewritten || '',
          })) + `\nConstraints: keep every verified number/tool/qualifier from the original, declared suggested metric/keyword stays (prep-disclosed, never delete), ${bullet.isCurrentRole && bullet.section !== 'projects' ? 'current role: present tense' : 'ended role/project: past tense'}, natural candidate-written wording (no tacked "including X as part of this work" clauses), one bullet only. Touch nothing else in this bullet.`,
        })
        const rewritten = typeof out === 'string' ? out : out?.rewritten || out?.rewrittenText
        if (!rewritten || !String(rewritten).trim()) {
          stillFailing.push(id)
          continue
        }
        bullet.rewritten = String(rewritten).trim()
        applyDeterministic(bullet)
        if (out && typeof out === 'object') {
          if (Array.isArray(out.addedMetrics)) bullet.addedMetrics = out.addedMetrics
          if (Array.isArray(out.addedKeywords)) bullet.addedKeywords = out.addedKeywords
          if (out.metricStatus) bullet.metricStatus = out.metricStatus
          if (out.needsConfirmation != null) bullet.needsConfirmation = out.needsConfirmation
        }
      } catch {
        stillFailing.push(id)
      }
    }
    // Re-check everything (cheap, deterministic) but only failed bullets
    // were re-sent to the writer above.
    current = checkWithNeighbour()
    pending = failedIds()
    if (pending.length === 0) break
    // If a bullet failed to produce output this round it stays pending
    // for the next round until the cap; no infinite loop.
    void stillFailing
  }

  // Lane A repair-weightage fallback: precise repair was attempted
  // first (bounded rounds above); only when it still fails validation
  // does the deterministic fallback run — roll that bullet back to
  // its original, and only when the original is strictly cleaner for
  // that bullet and total errors do not rise. A small bullet fault
  // then ships as the candidate's own words + flag, never a block.
  const fallbackRollbacks = []
  {
    const failingIds = [...new Set(current.errors
      .map((i) => i.bulletId).filter((id) => id != null).map(String))]
    // Small faults only: grammar/tense/neighbour garble. Invented
    // experience / dropped tools / wall loss are NOT small — those
    // stay honest degraded for admin, never silently rolled back.
    const SMALL_FAULT_RE = /grammar|tense|neighbour|infinitive|conjunction|punctuation|word_form|garble|truncated|incomplete/i
    for (const id of failingIds) {
      const bulletErrors = current.errors
        .filter((i) => String(i.bulletId) === id)
      if (!bulletErrors.every((i) => SMALL_FAULT_RE.test(i.type || '')))
        continue
      const bullet = byId.get(id)
      const original = typeof bullet?.original === 'string'
        ? bullet.original.trim() : ''
      if (!bullet || !original || original === bullet.rewritten) continue
      const beforeForBullet = current.errors
        .filter((i) => String(i.bulletId) === id).length
      const saved = { rewritten: bullet.rewritten,
        rewrittenText: bullet.rewrittenText,
        addedMetrics: bullet.addedMetrics,
        addedKeywords: bullet.addedKeywords }
      bullet.rewritten = original
      if (typeof bullet.rewrittenText === 'string')
        bullet.rewrittenText = original
      const trial = checkWithNeighbour()
      const afterForBullet = trial.errors
        .filter((i) => String(i.bulletId) === id).length
      if (afterForBullet < beforeForBullet
          && trial.errors.length <= current.errors.length) {
        bullet.addedMetrics = []
        bullet.addedKeywords = []
        current = trial
        fallbackRollbacks.push({ bulletId: id,
          faultsBefore: beforeForBullet, faultsAfter: afterForBullet })
        grammarFlags.push({ bulletId: id,
          kind: 'bullet_repair_fallback_original',
          action: `Precise repair still failed validation after ${attemptsByBulletId[id] || 0} round(s); bullet rolled back to the candidate's original wording (deterministic fallback). Admin: check before sending — report not blocked for this small fault.` })
        deterministicFixes.push({ bulletId: id,
          fixes: [{ via: 'repair-fallback-original-rollback' }] })
      } else {
        Object.assign(bullet, saved)
      }
    }
  }
  // Neighbour-word grammar the bullet guards do not scan (infinitive+
  // past, conjunction mismatch with an unknown verb) stays an honest
  // remaining error — never a silent pass.
  const neighbourErrors = neighbourErrorsOf()
  const remainingSeen = new Set(current.errors.map((e) =>
    `${e.bulletId}|${e.type}|${e.detail}`))
  const remainingErrors = [...current.errors,
    ...neighbourErrors.filter((e) =>
      !remainingSeen.has(`${e.bulletId}|${e.type}|${e.detail}`))]
  const passed = remainingErrors.length === 0
  const adminFlags = grammarFlags.map((f) => ({
    bulletId: f.bulletId, kind: f.kind, action: f.action }))
  if (!passed) {
    for (const id of [...new Set(remainingErrors.map((i) => i.bulletId).filter(Boolean).map(String))]) {
      adminFlags.push({
        bulletId: id, kind: 'bullet_retry_exhausted',
        action: `Bullet ${id} still fails checks after ${attemptsByBulletId[id] || 0} targeted retr${(attemptsByBulletId[id] || 0) === 1 ? 'y' : 'ies'} (cap ${cap}): ${remainingErrors.filter((i) => String(i.bulletId) === id).map((i) => i.type).join(', ')}. Admin must fix/verify before sending — not a pass.`,
      })
    }
    if (remainingErrors.some((i) => !i.bulletId)) {
      adminFlags.push({
        bulletId: null, kind: 'bullet_engine_degraded',
        action: 'Resume-level bullet-engine errors remain that per-bullet retry cannot fix. Admin review required.',
      })
    }
  }

  const reviewCount = current.reviews ? current.reviews.length
    : current.issues.filter((i) => i.severity === 'review').length
  return {
    // Review-only is not a clean pass: one-proof/length/ownership-review
    // bullets surface as passed_with_reviews for admin/critic eyes.
    status: !passed ? 'degraded' : (reviewCount > 0 ? 'passed_with_reviews' : 'passed'),
    passed,
    reviewCount,
    degraded: !passed,
    reason: passed ? null : 'bullet_checks_still_failing_after_retry_cap',
    bullets: work,
    rewriteCalls,
    attemptsByBulletId,
    retryCap: cap,
    remainingIssues: [...current.issues,
      ...neighbourErrors.filter((e) =>
        !remainingSeen.has(`${e.bulletId}|${e.type}|${e.detail}`))],
    remainingErrors,
    deterministicFixes,
    fallbackRollbacks,
    grammarFlags,
    adminFlags,
  }
}

export default { runBulletCriticLoop, MAX_BULLET_RETRIES }
