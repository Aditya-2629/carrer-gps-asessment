/**
 * Exact quality-gate reason logging (28 Dec 2026 overnight, Team D).
 *
 * Pehle log sirf count bolta tha — `qualityGate codeErrors=8` — aur
 * exact 8 reasons logs rotate hone par hamesha ke liye kho gaye
 * (list-fix report 27 Dec: "exact 8 reasons saved output se prove
 * nahi hue"). Ab har code error ki type + bulletId + detail ek hi
 * log line mein aati hai, taaki agli baar count ke saath wajah bhi
 * proof ke saath mile. Detail truncate hoti hai taaki ek pathological
 * detail poori log line na kha jaye; type/bulletId kabhi truncate nahi.
 *
 * Candidate par koi asar nahi: ye sirf server log hai, gate flag-only
 * hi rehta hai (ship gate candidate report kabhi nahi rokta).
 */
const DETAIL_MAX = 160

export function formatCodeErrorReasons(errors) {
  const list = Array.isArray(errors) ? errors : []
  if (!list.length) return 'none'
  return list
    .map((e) => {
      if (!e || typeof e !== 'object') return String(e).slice(0, DETAIL_MAX)
      const type = e.type || e.kind || e.code || 'error'
      const where = e.bulletId ? `@${e.bulletId}` : ''
      const detail = String(e.detail || e.message || e.action || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, DETAIL_MAX)
      return detail ? `${type}${where}: ${detail}` : `${type}${where}`
    })
    .join(' | ')
}

/** Ship-gate reasons already exact strings hain; bas safe join. */
export function formatShipGateReasons(shipGate) {
  const reasons = Array.isArray(shipGate?.reasons) ? shipGate.reasons : []
  return reasons.length ? reasons.join(',') : 'none'
}
