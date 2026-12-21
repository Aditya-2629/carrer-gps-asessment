/**
 * Pipeline observability: durable PipelineEvent logging + admin failure alerts
 * + daily digest. Uses the existing Resend email infra (sendResendEmail).
 *
 * Alert recipient comes from env (never hardcoded):
 *   PIPELINE_ALERT_EMAIL  — where failure/degraded alerts + digest go.
 * If it is unset, events are still stored in DB; only the email is skipped
 * (and that skip is logged, not faked as sent).
 */
import mongoose from 'mongoose'
import PipelineEvent from '../models/PipelineEvent.js'
import { sendResendEmail } from './adminEmails.js'

const ALERT_THROTTLE_MS = 15 * 60 * 1000
const lastAlertAtByKey = new Map()

export function getPipelineAlertEmail() {
  return String(process.env.PIPELINE_ALERT_EMAIL || '').trim() || null
}

/**
 * Store one pipeline outcome. Never throws into the report path — but a
 * logging failure is itself logged loudly (not silently swallowed).
 */
export async function logPipelineEvent({
  runId = null,
  userId = null,
  agent,
  event,
  status,
  message = '',
  errorCode = null,
  degradedSections = [],
  meta = {},
} = {}) {
  const doc = {
    runId: runId ? String(runId) : null,
    userId: userId && mongoose.Types.ObjectId.isValid(userId) ? userId : null,
    agent: String(agent || 'unknown'),
    event: String(event || 'agent_event'),
    status: ['success', 'failed', 'degraded'].includes(status) ? status : 'failed',
    message: String(message || '').slice(0, 1000),
    errorCode: errorCode ? String(errorCode).slice(0, 120) : null,
    degradedSections: Array.isArray(degradedSections) ? degradedSections.map(String).slice(0, 20) : [],
    meta: meta && typeof meta === 'object' ? meta : {},
  }
  try {
    if (mongoose.connection.readyState !== 1) {
      console.warn('[PipelineEvent] DB not connected, event not stored:', doc.agent, doc.event, doc.status)
      return null
    }
    return await PipelineEvent.create(doc)
  } catch (err) {
    console.error('[PipelineEvent] Failed to store event:', err.message, doc.agent, doc.event)
    return null
  }
}

/**
 * Email Aditya on failure/degraded. Throttled per (agent+event) so a failure
 * storm sends one alert per 15 min, not hundreds. Fire-and-forget safe.
 */
export async function alertAdminPipelineFailure({ agent, event, status, message, runId, userId, degradedSections } = {}) {
  const to = getPipelineAlertEmail()
  if (!to) {
    console.warn('[PipelineAlert] PIPELINE_ALERT_EMAIL not set — alert email skipped (event still in DB).')
    return { ok: false, skipped: true, error: 'PIPELINE_ALERT_EMAIL not configured' }
  }
  const key = `${agent}:${event}:${status}`
  const now = Date.now()
  if (now - (lastAlertAtByKey.get(key) || 0) < ALERT_THROTTLE_MS) {
    return { ok: false, skipped: true, error: 'throttled' }
  }
  lastAlertAtByKey.set(key, now)
  const subject = `[Career GPS] Pipeline ${status}: ${agent} (${event})`
  const lines = [
    `Status: ${status}`,
    `Agent: ${agent}`,
    `Event: ${event}`,
    runId ? `Run ID: ${runId}` : null,
    userId ? `User ID: ${userId}` : null,
    degradedSections?.length ? `Degraded sections: ${degradedSections.join(', ')}` : null,
    message ? `Detail: ${String(message).slice(0, 800)}` : null,
    '',
    'See admin: GET /api/admin/telemetry/failed-degraded',
  ].filter(Boolean)
  const res = await sendResendEmail({
    to,
    subject,
    text: lines.join('\n'),
    html: `<pre style="font-family:monospace;white-space:pre-wrap">${lines.join('\n').replace(/</g, '&lt;')}</pre>`,
  })
  if (!res.ok) console.error('[PipelineAlert] Alert email failed:', res.error)
  return res
}

/** Log + (for failed/degraded) alert. The one call sites should use. */
export async function recordPipelineOutcome(outcome = {}) {
  const saved = await logPipelineEvent(outcome)
  if (outcome.status === 'failed' || outcome.status === 'degraded') {
    // Alert must not block or break report generation.
    alertAdminPipelineFailure(outcome).catch((err) =>
      console.error('[PipelineAlert] Unexpected alert error:', err.message)
    )
  }
  return saved
}

/** Aggregate the last 24h (or given window) of pipeline events for the digest. */
export async function buildPipelineDigest({ sinceHours = 24 } = {}) {
  const since = new Date(Date.now() - sinceHours * 60 * 60 * 1000)
  const [byStatus, byAgent, recentFailures] = await Promise.all([
    PipelineEvent.aggregate([
      { $match: { createdAt: { $gte: since } } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    PipelineEvent.aggregate([
      { $match: { createdAt: { $gte: since }, status: { $in: ['failed', 'degraded'] } } },
      { $group: { _id: { agent: '$agent', status: '$status' }, count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 20 },
    ]),
    PipelineEvent.find({ createdAt: { $gte: since }, status: { $in: ['failed', 'degraded'] } })
      .sort({ createdAt: -1 })
      .limit(25)
      .select('agent event status message runId userId degradedSections createdAt')
      .lean(),
  ])
  const counts = { success: 0, failed: 0, degraded: 0 }
  for (const row of byStatus) counts[row._id] = row.count
  return {
    since: since.toISOString(),
    windowHours: sinceHours,
    counts,
    problemsByAgent: byAgent.map((r) => ({ agent: r._id.agent, status: r._id.status, count: r.count })),
    recentFailures: recentFailures.map((e) => ({
      at: e.createdAt,
      agent: e.agent,
      event: e.event,
      status: e.status,
      message: e.message,
      runId: e.runId,
      userId: e.userId ? String(e.userId) : null,
      degradedSections: e.degradedSections || [],
    })),
  }
}

/** Send the daily digest email. Returns honest { ok } — never fakes a send. */
export async function sendPipelineDigestEmail({ sinceHours = 24 } = {}) {
  const digest = await buildPipelineDigest({ sinceHours })
  const to = getPipelineAlertEmail()
  if (!to) return { ok: false, skipped: true, error: 'PIPELINE_ALERT_EMAIL not configured', digest }
  const lines = [
    `Career GPS pipeline digest — last ${digest.windowHours}h (since ${digest.since})`,
    `Success: ${digest.counts.success} | Degraded: ${digest.counts.degraded} | Failed: ${digest.counts.failed}`,
    '',
    ...(digest.problemsByAgent.length
      ? ['Problems by agent:', ...digest.problemsByAgent.map((p) => `- ${p.agent} (${p.status}): ${p.count}`)]
      : ['No failed/degraded events in this window.']),
    '',
    ...(digest.recentFailures.length
      ? [
          'Recent failures/degraded:',
          ...digest.recentFailures.map(
            (f) => `- [${f.status}] ${f.agent}/${f.event} run=${f.runId || '-'} ${f.message || ''}`.slice(0, 300)
          ),
        ]
      : []),
  ]
  const res = await sendResendEmail({
    to,
    subject: `[Career GPS] Daily pipeline digest — ${digest.counts.failed} failed, ${digest.counts.degraded} degraded`,
    text: lines.join('\n'),
    html: `<pre style="font-family:monospace;white-space:pre-wrap">${lines.join('\n').replace(/</g, '&lt;')}</pre>`,
  })
  return { ...res, digest }
}

let digestTimer = null
/**
 * In-process daily digest scheduler (same setInterval pattern as the market
 * auto-scheduler; single-instance deployment). Opt-in via env so it never
 * double-sends unexpectedly: PIPELINE_DIGEST_ENABLED=true
 * Optional PIPELINE_DIGEST_HOUR_IST (0-23, default 9).
 */
export function initPipelineDigestScheduler() {
  if (String(process.env.PIPELINE_DIGEST_ENABLED || '').toLowerCase() !== 'true') {
    console.log('[PipelineDigest] Disabled (set PIPELINE_DIGEST_ENABLED=true to enable daily digest email).')
    return null
  }
  if (digestTimer) return digestTimer
  const targetHourIst = Math.min(23, Math.max(0, Number(process.env.PIPELINE_DIGEST_HOUR_IST ?? 9) || 0))
  let lastSentDateIst = null
  const tick = async () => {
    try {
      const nowIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000)
      const dateIst = nowIst.toISOString().slice(0, 10)
      if (nowIst.getUTCHours() === targetHourIst && lastSentDateIst !== dateIst) {
        lastSentDateIst = dateIst
        const res = await sendPipelineDigestEmail({ sinceHours: 24 })
        console.log('[PipelineDigest] Daily digest send result:', res.ok ? 'sent' : `not sent (${res.error || 'unknown'})`)
      }
    } catch (err) {
      console.error('[PipelineDigest] Tick failed:', err.message)
    }
  }
  digestTimer = setInterval(tick, 10 * 60 * 1000)
  digestTimer.unref?.()
  console.log(`[PipelineDigest] Daily digest scheduled at ${targetHourIst}:00 IST.`)
  return digestTimer
}
