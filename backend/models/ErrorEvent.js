/**
 * ErrorEvent — grouped backend error tracking (25 Dec 2026).
 *
 * Ek document per (step + code) jodi: wahi galti dobara aaye to naya
 * document nahi banta, count badhta hai aur lastSeenAt update hota hai.
 * Admin panel ko plain-language summary dikhta hai ("LinkedIn profile
 * nahi khula"), asal technical message detail mein.
 *
 * PRIVACY (hard rule): candidate ka private data yahan kabhi store
 * nahi hota — na email, na resume text, na LinkedIn URL, na coupon
 * code. Sirf userId / reportRef (ids) aur sanitized meta
 * (services/errorTracking.js ka sanitizer ye enforce karta hai).
 */
import mongoose from 'mongoose'

// 'security' 25 Dec 2026 ko joda (admin login brute-force) — admin UI
// mein is step ka label jodna hoga ("Security / Login").
export const ERROR_STEPS = [
  'diagnosis', 'resume', 'linkedin', 'prep', 'deliver',
  'coupon', 'scrape', 'pdf', 'database', 'llm', 'security', 'other',
]

const errorEventSchema = new mongoose.Schema(
  {
    step: { type: String, required: true, enum: ERROR_STEPS },
    code: { type: String, required: true, trim: true },
    // Plain Hinglish/English line jo admin list mein dikhegi.
    summary: { type: String, required: true },
    // Latest asal error message, sanitized + truncated (detail view).
    message: { type: String, default: '' },
    count: { type: Number, default: 1 },
    firstSeenAt: { type: Date, required: true },
    lastSeenAt: { type: Date, required: true },
    status: { type: String, enum: ['open', 'resolved'], default: 'open' },
    resolvedAt: { type: Date, default: null },
    // Kitni baar resolve ke baad wapas aaya — "fix kaam nahi kiya" signal.
    reopenedCount: { type: Number, default: 0 },
    // Affected candidates — sirf ids, kabhi email/naam nahi. Sirf
    // aakhri 100 ids (cap, services/errorTracking.js); kul distinct
    // count affectedCandidateCount mein alag rehta hai taaki document
    // aur list query kabhi na phoolein.
    affectedUserIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    affectedCandidateCount: { type: Number, default: 0 },
    lastUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    // Report/job id string (ReportJob _id ya user id) — sirf id.
    lastReportRef: { type: String, default: null },
    // Sanitized chhota context (status code, model naam, gate reasons…).
    meta: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
)

// Grouping ki jaan: ek (step, code) = ek document, upsert isi par hota hai.
errorEventSchema.index({ step: 1, code: 1 }, { unique: true })
// Admin list default: open errors, sabse recent pehle.
errorEventSchema.index({ status: 1, lastSeenAt: -1 })

const ErrorEvent = mongoose.model('ErrorEvent', errorEventSchema)
export default ErrorEvent
