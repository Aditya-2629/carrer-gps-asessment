/**
 * Coupon-unlock regeneration — Option A (Permanent Access, Sprint 2 locked).
 *
 * Once a user redeems a valid coupon (accessGrant.source === 'coupon'),
 * their report unlock stays PERMANENT across regenerations.
 * Cost protection is handled by identical-resume/JD cache hits and rate
 * limiting (paidLaneGuard), NOT by re-locking an unlocked user.
 *
 * Call/WhatsApp/admin unlocks keep their existing reset behavior unless
 * granted again. deliveredAt resets to null on every regeneration so a
 * newly generated report is never falsely marked delivered.
 */

export function isCouponGrant(user) {
  return Boolean(user?.accessGrant && user.accessGrant.source === 'coupon')
}

/**
 * Regeneration par User par $set karne wale fields.
 * @param {object|null} user { reportUnlocked, unlockedAt, accessGrant }
 * @param {object} [opts]
 * @param {boolean} [opts.countRegeneration=false] true sirf generation
 *   entry points par (job create / generate / stream). Telemetry counter only.
 * @returns {{ fields: object, preserved: boolean, exhausted: boolean }}
 */
export function regenerationUnlockReset(user, { countRegeneration = false } = {}) {
  const grant = isCouponGrant(user) ? user.accessGrant : null
  if (!grant) {
    return {
      fields: { reportUnlocked: false, unlockedAt: null, deliveredAt: null },
      preserved: false,
      exhausted: false,
    }
  }
  const rawUsed = grant.preservedRegenerations
  const used = (typeof rawUsed === 'number' && Number.isFinite(rawUsed) && rawUsed > 0)
    ? Math.floor(rawUsed)
    : 0
  const nextGrant = countRegeneration
    ? { ...grant, preservedRegenerations: used + 1, lastPreservedAt: new Date(), exhausted: false }
    : { ...grant, exhausted: false }
  return {
    fields: {
      reportUnlocked: true,
      unlockedAt: user.unlockedAt || grant.grantedAt || new Date(),
      deliveredAt: null,
      ...(countRegeneration || grant.exhausted ? { accessGrant: nextGrant } : {}),
    },
    preserved: true,
    exhausted: false,
  }
}
