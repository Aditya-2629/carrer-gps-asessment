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
import { userSessionGuard } from '../utils/userAuth.js'
import { wrapRouter } from '../utils/asyncHandler.js' // Round17 async-crash class: har handler surakshit
import { isPublicHttpsImageUrl } from '../utils/publicHttpsImageUrl.js' // Round30 widget https image private-host band

function stripPii(text = '') {
  if (!text || typeof text !== 'string') return ''
  return text
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[email]')
    .replace(/(\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g, '[phone]')
    .replace(/https?:\/\/[^\s]+/g, '[link]')
    .trim()
}

const router = Router()
wrapRouter(router) // Round17: async throw = honest 500, poora process crash nahi

// Round8: pehle unauthenticated tha — koi bhi kisi userId se feedback +
// PromptExample upvote poison kar sakta tha. Widget neeche public rehta hai.
router.post('/', userSessionGuard, async (req, res) => {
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
    // Round10 caps: 2MB comment/before/after DB + PromptExample bloat,
    // stripPii regex CPU. Asal feedback chhota hota hai.
    const cap = (v, n) => (typeof v === 'string' ? v.slice(0, n) : v)
    const agentC = cap(String(agent), 60), findingC = cap(String(findingId), 120)
    const commentC = cap(comment, 1000), beforeC = cap(beforeText, 2000), afterC = cap(afterText, 2000)
    // Round14 vote poisoning (Round10 fix adhoora tha): vote uniqueness
    // (user, agent, findingId) par thi — findingId arbitrary string hai,
    // ek user f1/f2/f3... bhej ke ya up->down->up flip karke upVotes
    // akele >=2 gate tak inflate kar sakta tha, fabricated bullet sabke
    // prompt mein. Ab uniqueness (example, user) par hai: PromptExample
    // upVoters/downVoters atomic $addToSet + $ne filter, ek user ka ek
    // up aur ek down hi ginega, race mein bhi.
    await FindingFeedback.findOneAndUpdate(
      { userId, agent: agentC, findingId: findingC },
      { userId, agent: agentC, findingId: findingC, rating, comment: commentC || null },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    )

    // Dynamic Few-Shot Upsert — vote sirf tab count jab yeh user is
    // example par pehle wohi rating na de chuka ho (atomic, race-safe).
    // score bhi $inc se saath badhta hai (pre-save hook update par chalta
    // nahi tha, sort stale score par hota tha).
    if (afterC && typeof afterC === 'string') {
      const cleanAfter = stripPii(afterC)
      if (cleanAfter) {
        const voterField = rating === 'up' ? 'upVoters' : 'downVoters'
        const countField = rating === 'up' ? 'upVotes' : 'downVotes'
        let exampleId = null
        if (rating === 'up') {
          const cleanRole = normalizeRoleKey(roleKey || req.body?.targetRole || 'general')
          const domain = resolveDomainFromRole(roleKey || req.body?.targetRole || '')
          const cleanSection = ['bullet_rewrite', 'linkedin_headline', 'linkedin_about'].includes(sectionType)
            ? sectionType
            : (agent === 'linkedin' ? 'linkedin_headline' : 'bullet_rewrite')
          const ex = await PromptExample.findOneAndUpdate(
            { roleKey: cleanRole, sectionType: cleanSection, anonymizedAfter: cleanAfter },
            {
              $setOnInsert: {
                roleKey: cleanRole,
                domain,
                sectionType: cleanSection,
                anonymizedBefore: stripPii(beforeC || ''),
                anonymizedAfter: cleanAfter,
                upVotes: 0, downVotes: 0, score: 0, upVoters: [], downVoters: [],
              },
            },
            { upsert: true, new: true }
          )
          exampleId = ex?._id
        } else {
          const ex = await PromptExample.findOne({ anonymizedAfter: cleanAfter }).select('_id').lean()
          exampleId = ex?._id
        }
        if (exampleId) {
          await PromptExample.findOneAndUpdate(
            { _id: exampleId, [voterField]: { $ne: userId } },
            {
              $inc: { [countField]: 1, score: rating === 'up' ? 1 : -1 },
              $addToSet: { [voterField]: userId },
              $set: { lastVotedAt: new Date() },
            }
          )
        }
      }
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
  // Round10: arbitrary string vault jaata tha — svg/html data-URL stored
  // XSS class admin vault mein. Sirf raster data-URL ya https image.
  // Round30: https image koi bhi host tha — https://169.254.x / LAN naam
  // vault tak jaata tha (vault fetch kare to SSRF class). Sirf public https.
  const okImage = (i) => typeof i === 'string' && i.length <= 2_000_000
    && (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/.test(i) || isPublicHttpsImageUrl(i))
  if (images !== undefined && (!Array.isArray(images) || images.length > 4 || images.some((i) => !okImage(i)))) {
    return res.status(400).json({ success: false, message: 'Images too large or too many.' })
  }
  // Round31: length cap regex se PEHLE — 2MB pageUrl/contactEmail par
  // regex CPU unauth lane par chalta tha, slice baad mein hota tha.
  if (pageUrl !== undefined && (typeof pageUrl !== 'string' || pageUrl.length > 2048 || !/^https?:\/\//.test(pageUrl))) {
    return res.status(400).json({ success: false, message: 'Invalid page URL.' })
  }
  if (contactEmail !== undefined && contactEmail !== ''
      && (typeof contactEmail !== 'string' || contactEmail.trim().length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim()))) {
    return res.status(400).json({ success: false, message: 'Invalid contact email.' })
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
      pageUrl: typeof pageUrl === 'string' ? pageUrl.split(/[?#]/)[0].replace(/^(https?:\/\/)[^/@]+@/i, '$1').replace(/\/report\/[^/]+/g, '/report/:id').slice(0, 500) : undefined, // Round25 report-id + Round26 userinfo creds vault nahi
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
