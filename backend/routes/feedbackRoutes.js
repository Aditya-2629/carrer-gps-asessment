/**
 * Candidate feedback routes — /api/feedback (Phase E).
 * Lightweight, userId-based (same trust level as the rest of the candidate
 * flow). Rate-limit friendly: one row per (user, agent, finding) via upsert.
 * Connects directly to PromptExample for dynamic few-shot learning.
 */

import { Router } from 'express'
import mongoose from 'mongoose'
import FindingFeedback from '../models/FindingFeedback.js'
import PromptExample from '../models/PromptExample.js'
import { resolveDomainFromRole, normalizeRoleKey } from '../services/promptExampleService.js'

function stripPii(text = '') {
  if (!text || typeof text !== 'string') return ''
  return text
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[email]')
    .replace(/(\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g, '[phone]')
    .replace(/https?:\/\/[^\s]+/g, '[link]')
    .trim()
}

const router = Router()

router.post('/', async (req, res) => {
  try {
    const {
      userId,
      agent,
      findingId,
      rating,
      comment,
      roleKey,
      sectionType,
      beforeText,
      afterText,
    } = req.body || {}

    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({ success: false, message: 'Valid userId is required.' })
    }
    if (!agent || !findingId || !['up', 'down'].includes(rating)) {
      return res.status(400).json({ success: false, message: 'agent, findingId and rating (up|down) are required.' })
    }

    await FindingFeedback.findOneAndUpdate(
      { userId, agent, findingId },
      { userId, agent, findingId, rating, comment: comment || null },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    )

    // Dynamic Few-Shot Upsert
    if (rating === 'up' && afterText) {
      const cleanRole = normalizeRoleKey(roleKey || req.body?.targetRole || 'general')
      const domain = resolveDomainFromRole(roleKey || req.body?.targetRole || '')
      const cleanSection = ['bullet_rewrite', 'linkedin_headline', 'linkedin_about'].includes(sectionType)
        ? sectionType
        : (agent === 'linkedin' ? 'linkedin_headline' : 'bullet_rewrite')

      const cleanBefore = stripPii(beforeText || '')
      const cleanAfter = stripPii(afterText)

      await PromptExample.findOneAndUpdate(
        { roleKey: cleanRole, sectionType: cleanSection, anonymizedAfter: cleanAfter },
        {
          $setOnInsert: {
            roleKey: cleanRole,
            domain,
            sectionType: cleanSection,
            anonymizedBefore: cleanBefore,
            anonymizedAfter: cleanAfter,
          },
          $inc: { upVotes: 1 },
          $set: { lastVotedAt: new Date() },
        },
        { upsert: true, new: true }
      )
    } else if (rating === 'down' && afterText) {
      const cleanAfter = stripPii(afterText)
      await PromptExample.findOneAndUpdate(
        { anonymizedAfter: cleanAfter },
        {
          $inc: { downVotes: 1 },
          $set: { lastVotedAt: new Date() },
        }
      )
    }

    return res.status(200).json({ success: true, message: 'Feedback recorded.' })
  } catch (err) {
    console.error('[Feedback] failed:', err)
    return res.status(500).json({ success: false, message: 'Failed to record feedback.' })
  }
})


// ── Widget feedback proxy (27 Dec 2026) ──────────────────────────────────
// The frontend widget used to call the vault endpoint directly with a hardcoded key.
// Now the key is only in the backend environment (FEEDBACK_API_KEY);
// the widget calls its own backend, and the backend forwards to the vault.
// Rate limit: the server.js feedbackLimiter (10 / 15 min / IP) also applies on this path
// because it is under /api/feedback.
const VAULT_FEEDBACK_ENDPOINT = process.env.FEEDBACK_VAULT_ENDPOINT || 'https://vault.api.crafture.space/api/feedback'

router.post('/widget', async (req, res) => {
  const { app, type, message, pageUrl, version, contactEmail, images } = req.body || {}
  if (!message || typeof message !== 'string' || !message.trim() || message.length > 5000) {
    return res.status(400).json({ success: false, message: 'Feedback message is required.' })
  }
  if (images !== undefined && (!Array.isArray(images) || images.length > 4 || images.some((i) => typeof i !== 'string' || i.length > 2_000_000))) {
    return res.status(400).json({ success: false, message: 'Images too large or too many.' })
  }
  const apiKey = process.env.FEEDBACK_API_KEY
  if (!apiKey) {
    // Admin-visible flag; the key is never logged. The candidate flow does not break;
    // the widget only shows "try again".
    console.error('[FeedbackWidget] ADMIN_FLAG feedback_widget_key_missing: FEEDBACK_API_KEY env not set, widget feedback dropped')
    return res.status(503).json({ success: false, message: 'Feedback is temporarily unavailable.' })
  }
  try {
    const payload = {
      app: typeof app === 'string' ? app.slice(0, 100) : 'career-gps',
      type: ['bug', 'feature', 'feedback'].includes(type) ? type : 'feedback',
      message: message.trim(),
      pageUrl: typeof pageUrl === 'string' ? pageUrl.slice(0, 500) : undefined,
      ...(version ? { version: String(version).slice(0, 50) } : {}),
      ...(contactEmail ? { contactEmail: String(contactEmail).slice(0, 200) } : {}),
      ...(images?.length ? { images } : {}),
    }
    const vaultRes = await fetch(VAULT_FEEDBACK_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    })
    if (!vaultRes.ok) {
      console.error(`[FeedbackWidget] ADMIN_FLAG feedback_vault_error: vault responded ${vaultRes.status}`)
      return res.status(502).json({ success: false, message: 'Could not send feedback right now.' })
    }
    return res.status(200).json({ success: true, message: 'Feedback sent.' })
  } catch (err) {
    console.error('[FeedbackWidget] ADMIN_FLAG feedback_vault_unreachable:', err?.name || 'error')
    return res.status(502).json({ success: false, message: 'Could not send feedback right now.' })
  }
})

export default router
