import mongoose from 'mongoose'

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    otp: {
      type: String,
      default: null,
    },
    otpExpiresAt: {
      type: Date,
      default: null,
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    reportUnlocked: {
      type: Boolean,
      default: false,
    },
    unlockedAt: {
      type: Date,
      default: null,
    },
    // Access-code (coupon) grant that unlocked the report, if any.
    accessGrant: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    // Admin explicitly overrode a blocked ship gate to deliver/unlock.
    adminShipGateOverrideAt: {
      type: Date,
      default: null,
    },
    adminShipGateOverride: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    callBooked: {
      type: Boolean,
      default: false,
    },
    callBookedAt: {
      type: Date,
      default: null,
    },
    pipelineStage: {
      type: String,
      enum: ['new', 'call_booked', 'follow_up', 'unlocked', 'converted', 'lost', 'contacted', 'scheduled', 'placed'],
      default: 'new',
    },
    adminNotes: {
      type: String,
      default: '',
    },
    followUpDate: {
      type: Date,
      default: null,
    },
    deliveredAt: {
      type: Date,
      default: null,
    },
    totalCostUsd: {
      type: Number,
      default: 0,
    },
    totalCostInr: {
      type: Number,
      default: 0,
    },
    costBreakdown: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    attribution: {
      source: { type: String, default: 'direct', index: true },
      medium: { type: String, default: '' },
      campaign: { type: String, default: '' },
      referrer: { type: String, default: '' },
    },
    answers: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    semanticProfile: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    aiReport: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    // Delivery-lane stale marker: set when new answers/resume are saved
    // over an existing report, cleared when a fresh report for the
    // current profile is generated/reused. While set, aiReport is the
    // PREVIOUS report — candidate/public reads, coupon redeem and
    // admin deliver/unlock must not treat it as current.
    reportStaleAt: {
      type: Date,
      default: null,
    },
    // Profile hash the stored aiReport was generated for (cross-lane
    // duplicate-generation reuse: direct generate -> report-job).
    reportProfileHash: {
      type: String,
      default: '',
    },
    resumeData: {
      type: Buffer,
      default: null,
    },
    resumeName: {
      type: String,
      default: null,
    },
    resumeR2Key: {
      type: String,
      default: null,
    },
    // Round23: deliver par R2 deliveries/ docx keys track — pehle ye
    // objects candidate delete cascade se bahar the (orphan PII hamesha).
    deliveryR2Keys: {
      type: [String],
      default: [],
    },
    resumeJson: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    // SHA-256 of the uploaded resume file whose parse is stored in
    // resumeJson. Same hash on re-upload/refresh = reuse the stored parse,
    // never re-parse (and never re-bill an AI parse) for identical bytes.
    resumeFileHash: {
      type: String,
      default: '',
    },
    // Last OTP email send time — per-email cooldown survives restarts.
    otpLastSentAt: {
      type: Date,
      default: null,
    },
    linkedinUrl: {
      type: String,
      default: null,
    },
    linkedinData: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    linkedinActivityData: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    linkedinActivitySignals: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    linkedin_agent: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    linkedinAgent: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    resume_agent: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    interviewPrepDoc: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    interviewPrepDocMeta: {
      generatedAt: { type: Date, default: null },
      resumeHash: { type: String, default: '' },
      model: { type: String, default: '' },
    },
  },
  {
    timestamps: true,
  }
)

// ── Indexes (25 Dec 2026 prod-ready pass; every index from a real query) ─────
// The admin/CRM list is newest-first + paginated (adminController.listUsers,
// adminLeadController.listLeads sort {createdAt:-1|1}) aur telemetry/stats
// run a createdAt range (today's users, last-30-days) — without an index there was a
// full collection scan + in-memory sort. One index does both jobs:
// the range filter and the sort (oldest-first too, by reverse scan).
userSchema.index({ createdAt: -1 })
// CRM kanban/stage filter: the canonical field is pipelineStage (updateLeadStage
// writes this, calculateLeadMetrics reads this) — a compound for the
// newest-first list with the stage filter.
userSchema.index({ pipelineStage: 1, createdAt: -1 })
// Legacy dual-write: the listLeads stage filter still
// queries answers.leadPipeline.stage (updateLeadStage writes in both
// places). Until that query shifts to pipelineStage,
// this index serves that real query; after the shift it can be removed.
userSchema.index({ 'answers.leadPipeline.stage': 1, createdAt: -1 })
// email unique (above) serves report/OTP lookup by email, and the _id default
// index serves report lookup by id. The attribution.source index already exists (analytics
// group-by). No more indexes than this — User is write-heavy (report save), and a
// useless index would slow every save.

const User = mongoose.model('User', userSchema)
export default User
