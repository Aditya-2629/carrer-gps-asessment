/**
 * ErrorEvent — grouped backend error tracking (25 Dec 2026).
 *
 * One document per (step + code) pair: if the same fault comes again, no new
 * document is made; the count increases and lastSeenAt updates.
 * The admin panel sees a plain-language summary ("LinkedIn profile
 * did not open"), and the real technical message in the detail.
 *
 * PRIVACY (hard rule): a candidate's private data is never stored here
 * — no email, no resume text, no LinkedIn URL, no coupon
 * code. Only userId / reportRef (ids) and sanitized meta
 * (the services/errorTracking.js sanitizer enforces this).
 */
import mongoose from 'mongoose'

// 'security' was added on 25 Dec 2026 (admin login brute-force) — the label for
// this step must be added in the admin UI ("Security / Login").
export const ERROR_STEPS = [
  'diagnosis', 'resume', 'linkedin', 'prep', 'deliver',
  'coupon', 'scrape', 'pdf', 'database', 'llm', 'security', 'other',
]

const errorEventSchema = new mongoose.Schema(
  {
    step: { type: String, required: true, enum: ERROR_STEPS },
    code: { type: String, required: true, trim: true },
    // A plain English line that will show in the admin list.
    summary: { type: String, required: true },
    // The latest real error message, sanitized + truncated (detail view).
    message: { type: String, default: '' },
    count: { type: Number, default: 1 },
    firstSeenAt: { type: Date, required: true },
    lastSeenAt: { type: Date, required: true },
    status: { type: String, enum: ['open', 'resolved'], default: 'open' },
    resolvedAt: { type: Date, default: null },
    // How many times it came back after resolve — a "the fix did not work" signal.
    reopenedCount: { type: Number, default: 0 },
    // Affected candidates — only ids, never email/name. Only
    // the last 100 ids (cap, services/errorTracking.js); the total distinct
    // count stays separate in affectedCandidateCount so the document
    // and list query never swell.
    affectedUserIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    affectedCandidateCount: { type: Number, default: 0 },
    lastUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    // Report/job id string (ReportJob _id or user id) — only the id.
    lastReportRef: { type: String, default: null },
    // Sanitized small context (status code, model name, gate reasons…).
    meta: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
)

// The heart of grouping: one (step, code) = one document; the upsert happens on this.
errorEventSchema.index({ step: 1, code: 1 }, { unique: true })
// Admin list default: open errors, most recent first.
errorEventSchema.index({ status: 1, lastSeenAt: -1 })

const ErrorEvent = mongoose.model('ErrorEvent', errorEventSchema)
export default ErrorEvent
