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
    resumeJson: {
      type: mongoose.Schema.Types.Mixed,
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

// ── Indexes (25 Dec 2026 prod-ready pass; har index asal query se) ──────────
// Admin/CRM list newest-first + paginated hai (adminController.listUsers,
// adminLeadController.listLeads sort {createdAt:-1|1}) aur telemetry/stats
// createdAt range chalate hain (aaj ke users, last-30-days) — bina index ke
// poora collection scan + in-memory sort hota tha. Ek hi index dono kaam:
// range filter bhi, sort bhi (reverse scan se oldest-first bhi).
userSchema.index({ createdAt: -1 })
// CRM kanban/stage filter: canonical field pipelineStage hai (updateLeadStage
// yahi likhta hai, calculateLeadMetrics yahi padhta hai) — stage filter ke
// saath newest-first list ke liye compound.
userSchema.index({ pipelineStage: 1, createdAt: -1 })
// Legacy dual-write: listLeads ka stage filter abhi bhi
// answers.leadPipeline.stage par query karta hai (updateLeadStage dono
// jagah likhta hai). Jab tak wo query pipelineStage par shift nahi hoti,
// ye index us asal query ko serve karta hai; shift ke baad hataya ja sakta hai.
userSchema.index({ 'answers.leadPipeline.stage': 1, createdAt: -1 })
// email unique (upar) report/OTP lookup by email serve karta hai, _id default
// index report lookup by id. attribution.source index pehle se hai (analytics
// group-by). Isse zyada index nahi — User write-heavy hai (report save),
// faltu index har save slow karega.

const User = mongoose.model('User', userSchema)
export default User
