/**
 * Coupon-unlock regeneration — SAFE DEFAULT (Round 4, 28 Dec 2026).
 *
 * Problem (morning report blocker): coupon single-use hai, par report
 * regeneration unlock reset kar deta tha. Feedback candidate coupon
 * lagaye, phir bug/retry/re-submit se report dobara bane to full
 * report phir lock + coupon bhi burned — candidate ke liye dhokha,
 * Aditya ke liye complaint.
 *
 * Dusri extreme bhi galat hai: coupon unlock hamesha preserve =
 * ek coupon se unlimited naye resume/report full unlock (har
 * regeneration paid generation + USP leak).
 *
 * Safe default (Aditya subah confirm kare, tab tak yahi):
 *  - Coupon grant (accessGrant.source === 'coupon') regeneration par
 *    preserve hota hai, zyada se zyada MAX_PRESERVED_REGENERATIONS
 *    (2) baar. Uske baad re-lock + grant.exhausted = true (admin
 *    badge par dikhega, candidate ko same code par saaf message).
 *  - Call/WhatsApp/admin unlock preserve NAHI hota — naya report,
 *    naya lock (maujooda design, locked delivery flow).
 *  - Count sirf generation entry par badhta hai (report job /
 *    generateReport / stream), save-answers par nahi — ek flow mein
 *    save-answers + job-create dono reset karte hain, double-count
 *    se coupon jaldi exhaust ho jaata.
 *  - deliveredAt har regeneration par null (nayi report deliver
 *    nahi hui), unlockedAt preserve par original rehta hai.
 */

export const MAX_PRESERVED_REGENERATIONS = 2

export function isCouponGrant(user) {
  return Boolean(user?.accessGrant && user.accessGrant.source === 'coupon')
}

/**
 * Regeneration par User par $set karne wale fields.
 * @param {object|null} user { reportUnlocked, unlockedAt, accessGrant }
 * @param {object} [opts]
 * @param {boolean} [opts.countRegeneration=false] true sirf generation
 *   entry points par (job create / generate / stream).
 * @returns {{ fields: object, preserved: boolean, exhausted: boolean }}
 */
export function regenerationUnlockReset(user, { countRegeneration = false } = {}) {
  const grant = isCouponGrant(user) ? user.accessGrant : null
  if (!grant || user.reportUnlocked !== true) {
    return {
      fields: { reportUnlocked: false, unlockedAt: null, deliveredAt: null },
      preserved: false,
      exhausted: Boolean(grant?.exhausted),
    }
  }
  // Round44: garbage/negative counter cap bypass karta tha ('garbage'
  // -> NaN stored -> ek extra preserve; -5 -> 7 preserve, USP leak).
  // Sirf asal non-negative integer count hai; baaki 0 (candidate ko
  // bounded 2 preserve, unlimited kabhi nahi).
  const rawUsed = grant.preservedRegenerations
  const used = (typeof rawUsed === 'number' && Number.isFinite(rawUsed) && rawUsed > 0)
    ? Math.floor(rawUsed)
    : 0
  if (used >= MAX_PRESERVED_REGENERATIONS) {
    return {
      fields: {
        reportUnlocked: false,
        unlockedAt: null,
        deliveredAt: null,
        accessGrant: { ...grant, exhausted: true, exhaustedAt: grant.exhaustedAt || new Date() },
      },
      preserved: false,
      exhausted: true,
    }
  }
  const nextGrant = countRegeneration
    ? { ...grant, preservedRegenerations: used + 1, lastPreservedAt: new Date() }
    : grant
  return {
    fields: {
      reportUnlocked: true,
      unlockedAt: user.unlockedAt || grant.grantedAt || new Date(),
      deliveredAt: null,
      ...(countRegeneration ? { accessGrant: nextGrant } : {}),
    },
    preserved: true,
    exhausted: false,
  }
}
