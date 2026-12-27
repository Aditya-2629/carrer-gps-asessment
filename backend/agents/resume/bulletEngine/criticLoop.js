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
  const work = (bullets || []).map((b) => ({ ...b }))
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
      }],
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
      adminFlags: duplicateIds.map((id) => ({
        bulletId: id, kind: 'duplicate_bullet_id',
        action: `bulletId "${id}" appears more than once; per-bullet retry cannot target it safely. Admin must dedupe before sending.`,
      })),
    }
  }

  const attemptsByBulletId = {}
  let rewriteCalls = 0
  let current = check(work)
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
          feedback: issues.map((i) => `${i.type}: ${i.detail} Fix: ${i.fix}`).join('\n'),
        })
        const rewritten = typeof out === 'string' ? out : out?.rewritten || out?.rewrittenText
        if (!rewritten || !String(rewritten).trim()) {
          stillFailing.push(id)
          continue
        }
        bullet.rewritten = String(rewritten).trim()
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
    current = check(work)
    pending = failedIds()
    if (pending.length === 0) break
    // If a bullet failed to produce output this round it stays pending
    // for the next round until the cap; no infinite loop.
    void stillFailing
  }

  const remainingErrors = current.errors
  const passed = remainingErrors.length === 0
  const adminFlags = []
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
    remainingIssues: current.issues,
    remainingErrors,
    adminFlags,
  }
}

export default { runBulletCriticLoop, MAX_BULLET_RETRIES }
