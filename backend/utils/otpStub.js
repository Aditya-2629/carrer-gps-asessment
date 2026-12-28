// OTP stub = the User record send-otp creates before the candidate has
// verified anything. It is NOT an attempt: no report, no resume, no
// answers, zero score only because nothing ever ran (27 Dec 2026: a
// candidate typed a wrong email, changed it, and admin showed the wrong
// email as a separate zero-score attempt).
//
// Two rules use this:
// 1. Email change renames the stub instead of creating a second record
//    (otpController.sendOtp with previousEmail).
// 2. Admin leads/stats hide stubs, so old wrong-email records do not
//    show up as zero-score attempts (adminLeadController).

export function normalizeEmail(email) {
  // Round74: ['a@b.com'] array coercion se asal email ban ke OTP stub
  // rename/lookup mein jaata tha — email sirf asal string hi.
  return typeof email === 'string' ? email.toLowerCase().trim() : ''
}

function isEmptyObject(value) {
  return !value || (typeof value === 'object' && Object.keys(value).length === 0)
}

// Strict check before renaming a record to a new email: only a record
// with nothing candidate-owned in it may move. A verified user, a report,
// a resume, answers or any spend means this is a real candidate record —
// never rename it on an unauthenticated OTP request.
export function isRenamableOtpStub(user) {
  // Round74: array user saare check pass karke renamable ban jaata tha.
  if (!user || typeof user !== 'object' || Array.isArray(user)) return false
  if (user.isVerified) return false
  if (user.reportUnlocked || user.callBooked) return false
  if (!isEmptyObject(user.aiReport)) return false
  if (!isEmptyObject(user.resumeJson)) return false
  if (!isEmptyObject(user.linkedinData)) return false
  if (!isEmptyObject(user.answers)) return false
  if (Number(user.totalCostUsd || 0) > 0) return false
  return true
}

// Mongo filter fragment: exclude OTP stubs from admin lead lists/stats.
// aiReport/resumeJson null also matches a missing field. A stub that
// somehow gained a report or resume stops matching and shows normally.
export const OTP_STUB_EXCLUSION = {
  $nor: [
    {
      isVerified: { $ne: true },
      aiReport: null,
      resumeJson: null,
    },
  ],
}
