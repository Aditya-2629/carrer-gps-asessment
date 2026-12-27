/**
 * ReportJob — async report generation job (Phase C).
 * The client creates a job, subscribes to its SSE stream, and receives live
 * agent progress + the final report without holding an HTTP request open for
 * 60+ seconds of silence.
 */

import mongoose from 'mongoose'

const reportJobSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    status: { type: String, enum: ['queued', 'running', 'done', 'failed'], default: 'queued', index: true },
    events: [
      {
        at: String,
        stage: String,
        message: String,
        agent: { type: String, default: null },
      },
    ],
    aiReport: { type: mongoose.Schema.Types.Mixed, default: null },
    error: { type: String, default: null },
    // 25 Dec 2026 idempotency: set to String(userId) while queued/running,
    // unset on done/failed. Unique sparse index below makes concurrent
    // duplicate POSTs collide in the DB (11000) instead of both spending —
    // the in-memory guard alone had a check-then-await race.
    activeKey: { type: String, default: undefined },
    // Hash of the submitted profile: refresh with same answers returns this
    // job instead of starting (and paying for) a second run.
    profileHash: { type: String, default: '' },
    // Submitted profile, stored so a job orphaned by a deploy restart can be
    // re-queued by the server itself (startup sweep / poll) without waiting
    // for the candidate's browser to re-send it. Cleared with the 24h TTL.
    semanticProfile: { type: mongoose.Schema.Types.Mixed, default: null },
    sessionId: { type: String, default: null },
    // Finished paid-lane results { synthesis|action_plan|full_rewrite:
    // { at, data } }. A deploy restart orphans the job; on resume these
    // lanes are reused instead of re-running/re-billing the whole pipeline.
    checkpoints: { type: mongoose.Schema.Types.Mixed, default: {} },
    // Lease/claim (27 Dec 2026 night): exactly one worker runs a job.
    // Claim is atomic (utils/reportJobResume.js claimFilter); heartbeat
    // renews the lease while running. Watchdog SIGKILL / deploy restart
    // leaves the lease to expire, then the orphan sweep re-queues the job
    // and checkpoints make finished paid lanes free on resume.
    workerId: { type: String, default: null },
    leaseExpiresAt: { type: Date, default: null },
    heartbeatAt: { type: Date, default: null },
    attempts: { type: Number, default: 0 },
    lastResumedAt: { type: Date, default: null },
  },
  { timestamps: true }
)

// 24-hour TTL index: automatically purges completed/failed in-flight job documents after 24 hours
// without affecting the permanent User.aiReport stored on the User document.
reportJobSchema.index({ createdAt: 1 }, { expireAfterSeconds: 86400 })
// One active (queued/running) job per user, enforced by Mongo itself.
// NOTE deploy: if legacy duplicate active jobs exist, index build fails —
// clear stale queued/running jobs first (staging checklist).
reportJobSchema.index({ activeKey: 1 }, { unique: true, sparse: true })

const ReportJob = mongoose.model('ReportJob', reportJobSchema)
export default ReportJob
