/**
 * OTP send cooldown (27 Dec 2026): repeated Send/Resend clicks must not spam
 * email. One code per email per cooldown window, however many times (or from
 * however many IPs) the button is clicked; a per-IP cap stops one machine
 * from spraying many addresses. The per-email last-send time is also stored
 * on the User document (otpLastSentAt) so the cooldown survives a restart;
 * this in-memory guard covers concurrent clicks before the DB write lands.
 */

export const OTP_COOLDOWN_MS = 60_000
export const OTP_IP_WINDOW_MS = 15 * 60_000
export const OTP_IP_MAX_SENDS = 10

const lastSendByEmail = new Map() // email -> timestamp ms (reserved or sent)
const sendsByIp = new Map() // ip -> timestamp ms[]

function pruneIp(ip, now) {
  // Round44: future timestamp (clock skew/corrupt) retryAfter saalon ka
  // bana deta tha — age kabhi negative nahi, clamp now par.
  const list = (sendsByIp.get(ip) || [])
    .map((t) => Math.min(t, now))
    .filter((t) => now - t < OTP_IP_WINDOW_MS)
  if (list.length) sendsByIp.set(ip, list)
  else sendsByIp.delete(ip)
  return list
}

/**
 * Reserve a send slot synchronously (before any await) so double-clicks and
 * parallel requests cannot both pass. Call releaseOtpSend() if the email
 * itself fails, so the user can retry right away.
 * @returns {{allowed:true} | {allowed:false, retryAfterSeconds:number, reason:string}}
 */
// Round71: array email/ip String() se asal candidate ka cooldown/IP
// bucket kabza kar leta tha — sirf asal string identity, warna khaali.
const s71 = (v) => (typeof v === 'string' ? v : '')
export function reserveOtpSend({ email = '', ip = '', now = Date.now(), lastSentAt = null } = {}) {
  const cleanEmail = s71(email).toLowerCase().trim()
  const cleanIp = s71(ip).trim() || 'unknown'

  const dbLast = lastSentAt ? new Date(lastSentAt).getTime() : 0
  const memLast = lastSendByEmail.get(cleanEmail) || 0
  // Round44: otpLastSentAt future ho (DB clock skew/corrupt) to candidate
  // 365-din cooldown mein phans jaata tha (retryAfter 31,536,060s proven).
  // Future ko now maano — zyada se zyada asal 60s wait, spam guard salamat.
  const last = Math.min(Math.max(dbLast || 0, memLast || 0), now)
  if (last && now - last < OTP_COOLDOWN_MS) {
    return {
      allowed: false,
      reason: 'email_cooldown',
      retryAfterSeconds: Math.max(1, Math.ceil((OTP_COOLDOWN_MS - (now - last)) / 1000)),
    }
  }

  const ipSends = pruneIp(cleanIp, now)
  if (ipSends.length >= OTP_IP_MAX_SENDS) {
    return {
      allowed: false,
      reason: 'ip_limit',
      retryAfterSeconds: Math.max(1, Math.ceil((OTP_IP_WINDOW_MS - (now - ipSends[0])) / 1000)),
    }
  }

  lastSendByEmail.set(cleanEmail, now)
  ipSends.push(now)
  sendsByIp.set(cleanIp, ipSends)
  if (lastSendByEmail.size > 5000) {
    for (const [key, t] of lastSendByEmail) {
      if (now - t >= OTP_COOLDOWN_MS) lastSendByEmail.delete(key)
    }
  }
  // Round14: sendsByIp kabhi globally prune nahi hota tha — rotating IPs
  // ki entries hamesha ke liye reh jaati theen (sirf wahi IP dobara aaye
  // to prune). Email map jaisa hi expired sweep.
  if (sendsByIp.size > 5000) {
    for (const [key, list] of sendsByIp) {
      if (!list.some((t) => now - t < OTP_IP_WINDOW_MS)) sendsByIp.delete(key)
    }
  }
  return { allowed: true }
}

export function releaseOtpSend({ email = '', ip = '' } = {}) {
  const cleanEmail = s71(email).toLowerCase().trim()
  const cleanIp = s71(ip).trim() || 'unknown'
  lastSendByEmail.delete(cleanEmail)
  const list = sendsByIp.get(cleanIp) || []
  if (list.length) {
    list.pop()
    if (list.length) sendsByIp.set(cleanIp, list)
    else sendsByIp.delete(cleanIp)
  }
}

export function _otpRateLimitSizesForTest() {
  return { emails: lastSendByEmail.size, ips: sendsByIp.size }
}

export function _resetOtpRateLimitForTest() {
  lastSendByEmail.clear()
  sendsByIp.clear()
}

export default { OTP_COOLDOWN_MS, reserveOtpSend, releaseOtpSend }
