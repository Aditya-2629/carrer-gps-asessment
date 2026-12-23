/**
 * Admin comparison for the dynamic diagnosis shadow runs.
 *
 * The admin UI lives in a separate repo, so this repo exposes the data as
 * protected endpoints (mounted behind adminGuard in routes/adminRoutes.js):
 *
 *   GET /api/admin/dynamic-diagnosis/shadow?limit=25&status=SUCCESS
 *     -> recent shadow runs, compact side-by-side summary
 *   GET /api/admin/dynamic-diagnosis/shadow/:id
 *     -> one run in full: old bottleneck/score vs new diagnosis/score,
 *        judge verdict, and the redacted cause dossier that was used
 *
 * Storage is the existing AgentRun collection (agent =
 * 'dynamic_diagnosis_shadow'), which auto-expires after 30 days — the
 * comparison window is therefore the last 30 days of shadow runs.
 */

import mongoose from 'mongoose'
import AgentRun from '../models/AgentRun.js'

const SHADOW_AGENT = 'dynamic_diagnosis_shadow'

function summarizeRun(run) {
  const out = run.output || {}
  return {
    id: String(run._id),
    userId: run.userId ? String(run.userId) : null,
    status: run.status,
    model: run.model,
    provider: run.provider,
    latencyMs: run.latencyMs,
    attempts: run.attempts,
    createdAt: run.createdAt,
    old: {
      bottleneckTitle: out.old?.bottleneck?.title || null,
      score: out.old?.score?.overall ?? out.old?.score ?? null,
    },
    new: {
      bottleneckTitle: out.new?.diagnosis?.bottleneck?.title || null,
      primaryCause: out.new?.diagnosis?.primaryCause?.statement || null,
      confidence: out.new?.diagnosis?.primaryCause?.confidence || null,
      judgePass: out.new?.judge?.pass ?? null,
      judgeFlags: out.new?.judge?.flags || [],
      evidenceScore: out.new?.evidenceScore?.score ?? null,
      evidenceScoreStatus: out.new?.evidenceScore?.scoreStatus || null,
      evidenceCoverage: out.new?.evidenceScore?.coverage ?? null,
    },
  }
}

export async function listDynamicDiagnosisShadowRuns(req, res) {
  try {
    const limit = Math.min(100, Math.max(1, Number(req.query?.limit) || 25))
    const query = { agent: SHADOW_AGENT }
    if (req.query?.status) query.status = String(req.query.status)
    const runs = await AgentRun.find(query)
      .sort({ createdAt: -1 })
      .limit(limit)
      .select('userId status model provider latencyMs attempts createdAt output.old.bottleneck.title output.old.score output.new.diagnosis.bottleneck.title output.new.diagnosis.primaryCause output.new.judge output.new.evidenceScore.score output.new.evidenceScore.scoreStatus output.new.evidenceScore.coverage')
      .lean()
    return res.status(200).json({
      success: true,
      flag: 'DYNAMIC_DIAGNOSIS_SHADOW',
      flagEnabled: String(process.env.DYNAMIC_DIAGNOSIS_SHADOW || '').toLowerCase() === 'true',
      count: runs.length,
      runs: runs.map(summarizeRun),
    })
  } catch (err) {
    console.error('[AdminDynamicDiagnosis] list failed:', err)
    return res.status(500).json({ success: false, message: 'Failed to load shadow runs.' })
  }
}

export async function getDynamicDiagnosisShadowRun(req, res) {
  try {
    const { id } = req.params
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ success: false, message: 'Shadow run not found.' })
    }
    const run = await AgentRun.findOne({ _id: id, agent: SHADOW_AGENT }).lean()
    if (!run) {
      return res.status(404).json({ success: false, message: 'Shadow run not found.' })
    }
    return res.status(200).json({
      success: true,
      run: {
        id: String(run._id),
        userId: run.userId ? String(run.userId) : null,
        status: run.status,
        model: run.model,
        provider: run.provider,
        latencyMs: run.latencyMs,
        attempts: run.attempts,
        createdAt: run.createdAt,
        error: run.error || null,
        // Full side-by-side: old report values vs new diagnosis + score,
        // plus the exact redacted dossier the diagnosis was allowed to use.
        old: run.output?.old || null,
        new: run.output?.new || null,
        dossier: run.output?.dossier || null,
        playbookReferenceIds: run.output?.playbookReferenceIds || [],
      },
    })
  } catch (err) {
    console.error('[AdminDynamicDiagnosis] detail failed:', err)
    return res.status(500).json({ success: false, message: 'Failed to load shadow run.' })
  }
}

export default { listDynamicDiagnosisShadowRuns, getDynamicDiagnosisShadowRun }
