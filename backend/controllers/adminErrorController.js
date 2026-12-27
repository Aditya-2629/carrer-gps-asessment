/**
 * Admin error-tracking API (25 Dec 2026) — adminGuard ke peeche
 * (routes/adminRoutes.js mein router.use(adminGuard) ke baad).
 *
 *   GET  /api/admin/errors?status=open|resolved|all&step=llm&page=1&limit=50
 *        -> plain summary, step, count, first/last (ISO + IST),
 *           status, affectedCandidateCount
 *   GET  /api/admin/errors/:id
 *        -> detail: asal sanitized message/code/meta, lastUserId,
 *           lastReportRef, affectedUserIds (sirf ids, private data nahi)
 *   POST /api/admin/errors/:id/resolve
 *        -> status resolved; wahi galti dobara aayi to khud reopen
 */
import { listErrors, getError, resolveError } from '../services/errorTracking.js'

export async function listAdminErrors(req, res) {
  try {
    const result = await listErrors({
      status: req.query?.status,
      step: req.query?.step,
      page: req.query?.page,
      limit: req.query?.limit,
    })
    return res.status(200).json({ success: true, ...result })
  } catch (err) {
    console.error('[AdminErrorController] list error:', err?.message || err)
    return res.status(500).json({ success: false, message: 'Failed to load errors.' })
  }
}

export async function getAdminError(req, res) {
  try {
    const error = await getError(req.params?.id)
    if (!error) return res.status(404).json({ success: false, message: 'Error not found.' })
    return res.status(200).json({ success: true, error })
  } catch (err) {
    console.error('[AdminErrorController] detail error:', err?.message || err)
    return res.status(500).json({ success: false, message: 'Failed to load error.' })
  }
}

export async function resolveAdminError(req, res) {
  try {
    const error = await resolveError(req.params?.id)
    if (!error) return res.status(404).json({ success: false, message: 'Error not found.' })
    return res.status(200).json({ success: true, error })
  } catch (err) {
    console.error('[AdminErrorController] resolve error:', err?.message || err)
    return res.status(500).json({ success: false, message: 'Failed to resolve error.' })
  }
}
