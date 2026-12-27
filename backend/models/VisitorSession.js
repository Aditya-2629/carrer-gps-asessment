import mongoose from 'mongoose'

const visitorSessionSchema = new mongoose.Schema(
  {
    sessionId: { type: String, required: true, unique: true, index: true },
    visitorId: { type: String, default: '', index: true },
    currentPhase: { type: String, default: 'assessment' },
    currentStep: { type: String, default: '1' },
    currentStepName: { type: String, default: '' },
    currentStepLabel: { type: String, default: '' },
    // The person has already completed with this identity (opened the site again) — not a ghost.
    convertedElsewhere: { type: Boolean, default: false, index: true },
    maxStepReached: { type: Number, default: 0, index: true },
    completed: { type: Boolean, default: false, index: true },
    lastHeartbeatAt: { type: Date, default: Date.now },
    device: { type: String, default: 'desktop' },
    referrer: { type: String, default: '' },
    attribution: {
      source: { type: String, default: 'direct', index: true },
      medium: { type: String, default: '' },
      campaign: { type: String, default: '' },
      referrer: { type: String, default: '' },
    },
    city: { type: String, default: '' },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    abandonedDraft: {
      name: { type: String, default: '' },
      email: { type: String, default: '' },
      phone: { type: String, default: '' },
      linkedin: { type: String, default: '' },
      targetRole: { type: String, default: '' },
      resumeFilename: { type: String, default: '' },
    },
  },
  { timestamps: true }
)

// Auto-expire raw visitor sessions after 7 days (604800s) to protect MongoDB 512MB tier
visitorSessionSchema.index({ lastHeartbeatAt: 1 }, { expireAfterSeconds: 604800 })
// The admin overview 30-day funnel/device aggregation runs on createdAt
visitorSessionSchema.index({ createdAt: -1 })

const VisitorSession = mongoose.model('VisitorSession', visitorSessionSchema)
export default VisitorSession
