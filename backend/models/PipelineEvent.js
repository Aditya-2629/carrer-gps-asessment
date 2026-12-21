/**
 * PipelineEvent — durable observability record for the report pipeline.
 * One row per agent/job outcome (success | failed | degraded) so failures are
 * visible in admin + daily digest instead of disappearing into console.log.
 */
import mongoose from 'mongoose'

const pipelineEventSchema = new mongoose.Schema(
  {
    runId: { type: String, default: null, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    agent: { type: String, required: true, index: true }, // e.g. unified_synthesis, resume_rewrite, action_plan, report_job, linkedin, market
    event: { type: String, required: true }, // e.g. agent_success, agent_failed, report_degraded, job_failed, job_done
    status: { type: String, enum: ['success', 'failed', 'degraded'], required: true, index: true },
    message: { type: String, default: '' },
    errorCode: { type: String, default: null },
    degradedSections: { type: [String], default: [] },
    meta: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
)

pipelineEventSchema.index({ createdAt: -1 })
pipelineEventSchema.index({ status: 1, createdAt: -1 })

const PipelineEvent = mongoose.model('PipelineEvent', pipelineEventSchema)
export default PipelineEvent
