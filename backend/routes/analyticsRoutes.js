import express, { Router } from 'express'
import rateLimit from 'express-rate-limit'
import mongoose from 'mongoose'
import VisitorSession from '../models/VisitorSession.js'
import DailyAnalyticsSummary from '../models/DailyAnalyticsSummary.js'
import User from '../models/User.js'
import { stepOrder } from '../services/ghostLeads.js'
import { verifyUserToken } from '../utils/userAuth.js'
import { wrapRouter } from '../utils/asyncHandler.js' // Round17 async-crash class: har handler surakshit

const router = Router()
wrapRouter(router) // Round17: async throw = honest 500, poora process crash nahi

// Round18: unauth track har naye sessionId par VisitorSession doc banata
// tha — rotating sessionIds se DB bloat (120/min/IP limiter ke andar bhi
// 7200 doc/hour/IP). Naye session per IP cap; existing heartbeat kabhi
// nahi rukta (candidate flow safe), analytics drop hona flow nahi todta.
const newSessionHits = new Map() // ip -> [ts]
function allowNewSession(ip) {
  const now = Date.now()
  const hits = (newSessionHits.get(ip) || []).filter((t) => now - t < 3600_000)
  if (hits.length >= 30) { newSessionHits.set(ip, hits); return false }
  hits.push(now)
  if (newSessionHits.size > 10000 && !newSessionHits.has(ip)) newSessionHits.delete(newSessionHits.keys().next().value)
  newSessionHits.set(ip, hits)
  return true
}

const analyticsLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, message: 'Too many analytics pings' },
})

function detectDevice(userAgent = '', explicitDevice = '') {
  if (explicitDevice && ['mobile', 'tablet', 'desktop'].includes(explicitDevice)) {
    return explicitDevice
  }
  const ua = String(userAgent).toLowerCase()
  if (/ipad|tablet/.test(ua)) return 'tablet'
  if (/mobile|android|iphone|ipod/.test(ua)) return 'mobile'
  return 'desktop'
}

/**
 * POST /api/analytics/track
 * Public non-blocking endpoint for live visitor heartbeats, step progression, and abandoned lead draft capture.
 * Accepts both application/json and text/plain (navigator.sendBeacon).
 */
router.post('/track', analyticsLimiter, express.text({ type: 'text/plain', limit: '32kb' }), async (req, res) => {
  try {
    let payload = req.body
    if (typeof payload === 'string') {
      try {
        payload = JSON.parse(payload)
      } catch {
        return res.status(400).json({ ok: false })
      }
    }
    if (!payload || typeof payload !== 'object') {
      return res.status(400).json({ ok: false })
    }

    const sessionId = String(payload.sessionId || '').trim().slice(0, 128)
    if (!sessionId) {
      return res.status(400).json({ ok: false, message: 'sessionId required' })
    }

    const updateFields = {
      lastHeartbeatAt: new Date(),
      device: detectDevice(req.headers['user-agent'], payload.device),
    }

    if (payload.visitorId) updateFields.visitorId = String(payload.visitorId).trim().slice(0, 128)
    if (payload.currentPhase) updateFields.currentPhase = String(payload.currentPhase).slice(0, 32)
    if (payload.currentStep !== undefined && payload.currentStep !== null) {
      updateFields.currentStep = String(payload.currentStep).slice(0, 32)
    }
    if (payload.currentStepName) updateFields.currentStepName = String(payload.currentStepName).slice(0, 64)
    if (payload.currentStepLabel) updateFields.currentStepLabel = String(payload.currentStepLabel).slice(0, 128)
    if (payload.referrer) updateFields.referrer = String(payload.referrer).split(/[?#]/)[0].replace(/^(https?:\/\/)[^/@]+@/i, '$1').replace(/\/report\/[^/]+/g, '/report/:id').slice(0, 256) // Round24 query/hash/report-id + Round26 userinfo creds DB mein nahi

    const attr = payload.attribution && typeof payload.attribution === 'object' ? payload.attribution : {}
    const attrSource = String(attr.source || payload.utm_source || '').trim().slice(0, 100)
    const attrMedium = String(attr.medium || payload.utm_medium || '').trim().slice(0, 100)
    const attrCampaign = String(attr.campaign || payload.utm_campaign || '').trim().slice(0, 128)
    const attrReferrer = String(attr.referrer || payload.referrer || '').trim().split(/[?#]/)[0].replace(/^(https?:\/\/)[^/@]+@/i, '$1').replace(/\/report\/[^/]+/g, '/report/:id').slice(0, 256) // Round24 + Round26 userinfo
    if (attrSource) updateFields['attribution.source'] = attrSource
    if (attrMedium) updateFields['attribution.medium'] = attrMedium
    if (attrCampaign) updateFields['attribution.campaign'] = attrCampaign
    if (attrReferrer) updateFields['attribution.referrer'] = attrReferrer

    const city =
      payload.city ||
      req.headers['x-vercel-ip-city'] ||
      req.headers['cf-ipcity'] ||
      ''
    if (city) {
      // Malformed %-encoding par decodeURIComponent throw karta tha aur
      // poora ping 200 ok:false mein kho jaata tha (28 Dec Team D).
      try { updateFields.city = decodeURIComponent(String(city)).slice(0, 100) }
      catch { updateFields.city = String(city).slice(0, 100) }
    }

    // Round12: unauth analytics kisi bhi userId ko session se jod sakta
    // tha + completed mark karke ghost/CRM stats poison kar sakta tha.
    // userId binding + completed sirf tab jab session token wahi user
    // prove kare; baaki heartbeat waise hi chalta hai (flow drop nahi).
    const bearer = String(req.headers.authorization || '').startsWith('Bearer ')
      ? String(req.headers.authorization).slice(7) : (req.headers['x-user-token'] || '')
    const vt = bearer ? verifyUserToken(bearer) : { valid: false }
    const verifiedSelf = Boolean(vt.valid && payload.userId
      && String(vt.userId) === String(payload.userId))
    if (verifiedSelf && mongoose.Types.ObjectId.isValid(payload.userId)) {
      updateFields.userId = payload.userId
    }

    // Merge non-empty abandonedDraft fields without overwriting existing captured values with blanks
    const draft = payload.abandonedDraft || {}
    if (draft && typeof draft === 'object') {
      const draftKeys = ['name', 'email', 'phone', 'linkedin', 'targetRole', 'resumeFilename']
      for (const key of draftKeys) {
        if (typeof draft[key] === 'string' && draft[key].trim()) {
          updateFields[`abandonedDraft.${key}`] = draft[key].trim().slice(0, 256)
        }
      }
    }

    const existing = await VisitorSession.findOne({ sessionId }).select('currentPhase currentStep currentStepName currentStepLabel maxStepReached completed convertedElsewhere abandonedDraft.email abandonedDraft.linkedin').lean()

    // Map phase/step to monotonic step rank: 0=landing, 1=step1(1-3), 2=step2(4-7), 3=step3(8+/otp/loading), 4=report
    let stepRank = 0
    const phaseLower = String(updateFields.currentPhase || '').toLowerCase()
    const stepStr = String(updateFields.currentStep || '').toLowerCase()
    const stepNum = parseInt(stepStr, 10)
    if (phaseLower === 'report' || stepStr === 'report') {
      stepRank = 4
      if (verifiedSelf) updateFields.completed = true
    } else if (
      phaseLower === 'loading' ||
      phaseLower === 'otp' ||
      stepStr === 'step3_context' ||
      stepStr === 'email' ||
      stepStr === 'otp' ||
      (!isNaN(stepNum) && stepNum >= 8)
    ) {
      stepRank = 3
    } else if (stepStr === 'step2_linkedin' || (!isNaN(stepNum) && stepNum >= 4)) {
      stepRank = 2
    } else if (stepStr === 'step1_resume' || phaseLower === 'assessment' || (!isNaN(stepNum) && stepNum >= 1)) {
      stepRank = 1
    }

    // The step never goes back: a heartbeat/revisit ping will not show a step 11 person at step 1.
    // The exact drop-off point stays where the person actually stopped.
    const incomingOrder = stepOrder(updateFields.currentStep, updateFields.currentPhase)
    const existingOrder = existing ? stepOrder(existing.currentStep, existing.currentPhase) : -1
    if (existing && incomingOrder < existingOrder) {
      delete updateFields.currentStep
      delete updateFields.currentStepName
      delete updateFields.currentStepLabel
      if (existing.completed || existingOrder >= 12) delete updateFields.currentPhase
    }

    // Converted check only the first time an identity is seen (no query on every heartbeat):
    // a session opened again after the report should not become a ghost.
    // Round12: draftEmail uncapped RegExp + Mongo query mein jaata tha.
    const draftEmailRaw = String(draft?.email || '').trim().slice(0, 254)
    const draftEmail = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(draftEmailRaw) ? draftEmailRaw : ''
    const draftLinkedin = String(draft?.linkedin || '').trim().slice(0, 300)
    const identityFirstSeen = Boolean(
      (draftEmail && !existing?.abandonedDraft?.email) ||
      (draftLinkedin && !existing?.abandonedDraft?.linkedin) ||
      (!existing && (draftEmail || draftLinkedin))
    )
    if (!existing?.completed && !existing?.convertedElsewhere && identityFirstSeen) {
      try {
        const escRe = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        const checks = []
        if (draftEmail) {
          checks.push(User.exists({ aiReport: { $ne: null }, email: new RegExp(`^${escRe(draftEmail)}$`, 'i') }))
          if (updateFields.visitorId) {
            checks.push(VisitorSession.exists({
              completed: true,
              visitorId: updateFields.visitorId,
              'abandonedDraft.email': new RegExp(`^${escRe(draftEmail)}$`, 'i'),
            }))
          }
        }
        if (draftLinkedin) {
          checks.push(User.exists({ aiReport: { $ne: null }, linkedinUrl: draftLinkedin }))
        }
        const results = await Promise.all(checks)
        if (results.some(Boolean)) updateFields.convertedElsewhere = true
      } catch {
        // Analytics is non-blocking; the read-side ghost filter still stops completed ones.
      }
    }

    if (!existing && !allowNewSession(String(req.ip || req.socket?.remoteAddress || 'unknown'))) {
      return res.status(200).json({ ok: false, code: 'SESSION_CAP' })
    }
    const upsertRes = await VisitorSession.updateOne(
      { sessionId },
      {
        $set: updateFields,
        $max: { maxStepReached: stepRank },
        $setOnInsert: { sessionId },
      },
      { upsert: true }
    )

    // Roll up lightweight daily counts (~500 bytes/day) — increment totalVisitors ONLY on brand-new VisitorSession insert
    const todayKey = new Date().toISOString().slice(0, 10)
    const inc = {}
    if ((upsertRes?.upsertedCount || 0) > 0) inc.totalVisitors = 1
    if (verifiedSelf && stepRank === 4 && !existing?.completed && existing?.currentPhase !== 'report') {
      inc.completedReports = 1
    }
    // Round10: currentStep seedha $inc path banta tha — "a.b.$x" nested
    // path injection + har distinct string DailyAnalyticsSummary mein naya
    // field (doc bloat DoS). Sirf asal funnel steps count hote hain.
    const KNOWN_STEPS = new Set(['landing','step1_resume','step2_linkedin','step3_context','email','otp','loading','report',
      ...Array.from({ length: 12 }, (_, i) => String(i + 1))])
    if (updateFields.currentStep && updateFields.currentStep !== existing?.currentStep
        && KNOWN_STEPS.has(String(updateFields.currentStep).toLowerCase())) {
      inc[`stepDropoffs.${String(updateFields.currentStep).toLowerCase()}`] = 1
    }
    if (Object.keys(inc).length > 0) {
      DailyAnalyticsSummary.findOneAndUpdate(
        { date: todayKey },
        { $inc: inc, $setOnInsert: { date: todayKey } },
        { upsert: true }
      ).catch(() => {})
    }

    return res.status(200).json({ ok: true })
  } catch (err) {
    console.warn('[AnalyticsTrack] Non-fatal error:', err.message)
    return res.status(200).json({ ok: false })
  }
})

export default router
