// ─── Live API Layer connected to Node.js Backend ───
import axios from 'axios'
import { getAttribution, getVisitorSessionId } from './analytics.js'
// Bundle (25 Dec, round 2): assessmentSteps (~13.6 KB) is only needed at
// report-submit time, so it is dynamically imported in the two methods
// below instead of riding the landing index chunk via this module.
import { getResumeFileFromStorage } from './resumeStorage.js'
import { sanitizeFormData } from '../store/useAppStore.js'
import {
  persistReportJobId, markAnswersSaved, isTransientStatus,
} from './reportJobRecovery.js'

// Ek canonical profile dono paths mein (start + resume): pehle resume
// path sanitize nahi karta tha, File wala profile alag hash banata tha
// aur self-heal duplicate paid job bana sakta tha (22:40 audit).
export function linkedinSkipState(formData = {}) {
  const raw = String(formData?.linkedin || formData?.linkedinUrl || '').trim()
  const slug = raw.toLowerCase().match(/linkedin\.com\/in\/([^/?#\s]+)/i)?.[1] || ''
  const skipLinkedin = formData?.skipLinkedin === true || formData?.skipLinkedin === 'true' || !slug
  return { skipLinkedin, linkedinUrl: skipLinkedin ? '' : raw }
}

export async function buildCanonicalSemanticProfile(formData) {
  const cleanFormData = sanitizeFormData(formData || {})
  const { buildSemanticAssessmentPayload } = await import('./assessmentSteps.js')
  const semanticProfile = buildSemanticAssessmentPayload(cleanFormData)
  // Phase 6R item 1: skipLinkedin end-to-end. The semantic profile is
  // what survives refresh/orphan-retry, so the opt-out must live here,
  // not only in the save-answers payload.
  const { skipLinkedin, linkedinUrl } = linkedinSkipState(cleanFormData)
  semanticProfile.skipLinkedin = skipLinkedin
  semanticProfile.linkedinUrl = linkedinUrl
  semanticProfile.answers = {
    ...(semanticProfile.answers && typeof semanticProfile.answers === 'object' ? semanticProfile.answers : {}),
    linkedin: linkedinUrl,
    linkedinUrl,
    skipLinkedin,
  }
  return { cleanFormData, semanticProfile }
}

const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms))

// Save-answers transient 502/503/network par retry backoff ke saath;
// error screen sirf retry exhaust hone par (deploy cutover 502 se
// completed report gayab nahi hoga).
export async function postWithTransientRetry(fn, { attempts = 4, delays = [2000, 5000, 10000] } = {}) {
  let lastErr = null
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await fn()
    } catch (err) {
      lastErr = err
      const status = err?.response?.status || err?.status || 0
      if (!isTransientStatus(status) || i === attempts - 1) throw err
      await sleepMs(delays[Math.min(i, delays.length - 1)])
    }
  }
  throw lastErr
}

export { getApiBaseUrl } from './apiBase.js'
import { getApiBaseUrl } from './apiBase.js'

const API_BASE = getApiBaseUrl()

const client = axios.create({
  baseURL: API_BASE,
  headers: {
    'Content-Type': 'application/json',
  },
})

// Attach session token to outgoing requests to protect against IDOR and authorize AI calls
client.interceptors.request.use((config) => {
  try {
    const token =
      typeof window !== 'undefined'
        ? window.__useAppStore?.getState()?.sessionToken ||
          localStorage?.getItem('crafture_session_token') ||
          sessionStorage?.getItem('crafture_session_token')
        : null
    if (token && !config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${token}`
    }
  } catch (_e) {}
  return config
})

export const api = {
  // Expose HTTP verbs for direct endpoint calls
  post: (url, data, config) => client.post(url, data, config),
  get: (url, config) => client.get(url, config),
  put: (url, data, config) => client.put(url, data, config),
  delete: (url, config) => client.delete(url, config),
  patch: (url, data, config) => client.patch(url, data, config),

  // Background evaluation method called by FileUpload.jsx
  analyzeResumeFile: async (file, options) =>
    api.evaluateResume({
      file,
      onProgress: typeof options === 'function' ? options : options?.onProgress,
    }),

  // POST /api/otp/send-otp
  // Errors carry .status and, when the backend sends it, .retryAfterSeconds
  // (429 rate limit) so the UI can run an accurate resend cooldown.
  sendOtp: async ({ email, previousEmail }) => {
    try {
      const res = await client.post('/otp/send-otp', { email, previousEmail })
      return res.data
    } catch (err) {
      const e = new Error(err.response?.data?.message || 'We could not send the code. Please try again.')
      e.status = err.response?.status || 500
      e.retryAfterSeconds =
        err.response?.data?.retryAfterSeconds ?? err.response?.data?.cooldownSeconds ?? null
      throw e
    }
  },

  // POST /api/otp/resend-otp
  resendOtp: async ({ email }) => {
    try {
      const res = await client.post('/otp/resend-otp', { email })
      return res.data
    } catch (err) {
      const e = new Error(err.response?.data?.message || 'We could not send the code. Please try again.')
      e.status = err.response?.status || 500
      e.retryAfterSeconds =
        err.response?.data?.retryAfterSeconds ?? err.response?.data?.cooldownSeconds ?? null
      throw e
    }
  },

  // POST /api/report/redeem-code — admin coupon (single-use); unlocks own report only.
  // Failure throws with server message; caller keeps call/WhatsApp fallback visible.
  redeemAccessCode: async (code) => {
    try {
      // Round51: coupon ['ABC123'] String() se asal code ban ke jaata tha (backend mirror).
      const res = await client.post('/report/redeem-code', { code: typeof code === 'string' ? code.trim() : '' })
      return res.data
    } catch (err) {
      const status = err.response?.status || 500
      // A shared report link has no OTP session — a coupon works only on your own
      // verified report. Say this clearly (the code is not burned).
      const message = status === 401
        ? 'Please verify your email first, then apply your coupon again. A coupon works only on your own report.'
        : (err.response?.data?.message || 'The coupon code could not be applied. Please check it and try again.')
      const e = new Error(message)
      e.status = status
      throw e
    }
  },

  // POST /api/otp/verify-otp
  verifyOtp: async ({ email, otp }) => {
    try {
      const res = await client.post('/otp/verify-otp', { email, otp })
      return res.data
    } catch (err) {
      const e = new Error(err.response?.data?.message || 'That code did not work. Please check it and try again.')
      e.status = err.response?.status || 500
      throw e
    }
  },

  // POST /api/resume-agent/parse-deterministic (0 LLM calls, deterministic extraction)
  parseResumeDeterministic: async (file, options = {}) => {
    const onProgress = typeof options === 'function' ? options : options?.onProgress
    const timeoutMs = 35000
    const startedAt = Date.now()
    try {
      const form = new FormData()
      form.append('resume', file)
      const res = await client.post('/resume-agent/parse-deterministic', form, {
        // Explicit >=30s timeout handles Render cold starts; let browser attach multipart boundary
        timeout: timeoutMs,
        headers: { 'Content-Type': undefined },
        onUploadProgress: (progressEvent) => {
          if (typeof onProgress === 'function' && progressEvent.total) {
            const rawPercent = Math.min(100, Math.round((progressEvent.loaded * 100) / progressEvent.total))
            const percent = Math.min(35, Math.round((rawPercent / 100) * 35))
            onProgress({ percent, stage: 'uploading', rawPercent })
          }
        },
      })
      let data = res.data
      const respBytes = typeof data === 'string' ? data.length : (JSON.stringify(data || {}).length)
      if (typeof data === 'string') {
        try { data = JSON.parse(data) } catch (_e) {}
      }
      console.info('[ResumeParse] outcome', { status: res.status, timeoutMs, elapsedMs: Date.now() - startedAt, respBytes, state: 'parsed' })
      return data
    } catch (err) {
      const status = Number(err.response?.status || err.status || 0)
      const isTimeout = err.code === 'ECONNABORTED' || /timeout/i.test(String(err.message || ''))
      const state = isTimeout ? 'error_timeout' : (!err.response || err.code === 'ERR_NETWORK' ? 'error_network' : (status >= 400 && status < 500 ? 'error_invalid' : 'error_timeout'))
      console.warn('[ResumeParse] outcome', { status, timeoutMs, elapsedMs: Date.now() - startedAt, respBytes: 0, state })
      const msg = err.response?.data?.message || err.response?.data?.error || err.message || 'Failed to extract resume data.'
      const apiErr = new Error(msg)
      apiErr.code = err.response?.data?.code || (isTimeout ? 'TIMEOUT' : (!err.response || err.code === 'ERR_NETWORK' ? 'NETWORK_ERROR' : (err.code || 'UPLOAD_FAILED')))
      apiErr.status = status
      apiErr.response = err.response
      throw apiErr
    }
  },

  // Immediate background resume agent evaluation on upload (Step 5) or LinkedIn step advance (Step 11)
  evaluateResume: async ({
    file,
    resumeText = '',
    targetRole = '',
    targetJobDescription = '',
    linkedinUrl = '',
    signal,
    onProgress,
  }) => {
    try {
      const form = new FormData()
      if (file) {
        form.append('resume', file)
      } else if (resumeText) {
        form.append('resumeText', resumeText)
      }
      if (targetRole) form.append('targetRole', targetRole)
      if (targetJobDescription) form.append('targetJobDescription', targetJobDescription)
      if (linkedinUrl) form.append('linkedinUrl', linkedinUrl)
      const sessionId = getVisitorSessionId()
      if (sessionId) form.append('sessionId', sessionId)

      const res = await client.post('/resume-agent/evaluate', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 180000,
        signal,
        onUploadProgress: (progressEvent) => {
          if (typeof onProgress === 'function' && progressEvent.total) {
            const rawPercent = Math.min(100, Math.round((progressEvent.loaded * 100) / progressEvent.total))
            const percent = Math.min(35, Math.round((rawPercent / 100) * 35))
            onProgress({ percent, stage: 'uploading', rawPercent })
          }
        },
      })
      return res.data
    } catch (err) {
      if (axios.isCancel?.(err) || err.name === 'CanceledError' || err.name === 'AbortError') {
        throw err
      }
      throw new Error(err.response?.data?.error || err.response?.data?.message || err.message || 'Failed to evaluate resume.')
    }
  },

  // POST /api/resume-agent/confirm-metric (Layer C Interactive Metric Confirmation)
  confirmBulletMetric: async (payload) => {
    try {
      const res = await client.post('/resume-agent/confirm-metric', payload)
      return res.data
    } catch (err) {
      throw new Error(err.response?.data?.message || err.response?.data?.error || 'Failed to confirm bullet metric.')
    }
  },

  // Background scrape LinkedIn profile on Step 11
  scrapeLinkedInProfile: async (url) => {
    return client
      .post('/linkedin-agent/scrape', { url, sessionId: getVisitorSessionId() })
      .then((r) => r.data)
      .catch(() => ({ success: false, profile: null }))
  },

  // POST /api/assessment/prefetch-market (Questionnaire-time Fast-Catch trigger)
  prefetchMarket: async ({ targetRole, experienceYears, experience }) => {
    if (!targetRole || targetRole.trim().length < 2) return null
    return client
      .post('/assessment/prefetch-market', {
        targetRole: targetRole.trim(),
        experienceYears,
        experience,
      })
      .then((r) => r.data)
      .catch((err) => {
        console.warn('[prefetchMarket] Non-fatal prefetch notice:', err.message)
        return null
      })
  },

  // Phase C: async job flow — save answers, then create a report job and
  // stream progress via SSE instead of holding one request open.
  startReportJob: async ({ userId, formData }) => {
    try {
      const { cleanFormData, semanticProfile } = await buildCanonicalSemanticProfile(formData)
      let resumeAnalysis = typeof window !== 'undefined' ? window.__useAppStore?.getState()?.resumeAnalysis?.data : null
      if (!resumeAnalysis && typeof sessionStorage !== 'undefined') {
        try {
          const cached = sessionStorage.getItem('craftureResumeReport')
          if (cached) {
            const parsed = JSON.parse(cached)
            resumeAnalysis = {
              analysis: parsed.analysis,
              canonicalResume: parsed.meta?.canonicalResume,
              marketContext: parsed.meta?.marketContext,
            }
          }
        } catch (_e) {}
      }

      const allAnswers = { ...cleanFormData }

      // Retrieve pre-scraped LinkedIn profile ONLY when a real /in/<slug> URL is present.
      // Never leak stale sessionStorage/in-flight LinkedIn data when LinkedIn was cleared/OFF.
      const extractSlug = (u) => {
        const s = String(u || '').trim()
        if (!s || /^(n\/?a|none|null|undefined|-)$/i.test(s)) return ''
        const m = s.toLowerCase().match(/linkedin\.com\/in\/([^/?#\s]+)/i)
        return m && m[1] ? m[1].replace(/\/+$/, '') : ''
      }
      const targetLinkedinSlug = extractSlug(cleanFormData.linkedin)
      let preScrapedLinkedin = null

      if (!targetLinkedinSlug) {
        allAnswers.linkedin = ''
        allAnswers.linkedinUrl = ''
        allAnswers.skipLinkedin = true
        delete allAnswers.linkedinData
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.removeItem('craftureLinkedinScrape')
        }
        if (typeof window !== 'undefined') {
          window.__linkedinScrapeInProgress = null
          window.__linkedinScrapePromise = null
        }
      } else {
        allAnswers.skipLinkedin = false
        preScrapedLinkedin = cleanFormData.linkedinData || null
        if (!preScrapedLinkedin && typeof sessionStorage !== 'undefined') {
          try {
            const cached = sessionStorage.getItem('craftureLinkedinScrape')
            if (cached) preScrapedLinkedin = JSON.parse(cached)
          } catch (_e) {}
        }

        // Guard against stale cross-candidate LinkedIn profile cache
        if (preScrapedLinkedin) {
          const scrapedSlug = extractSlug(preScrapedLinkedin.url || preScrapedLinkedin.profileUrl || preScrapedLinkedin.linkedinUrl) ||
            String(preScrapedLinkedin.publicIdentifier || '').toLowerCase().trim()
          if (scrapedSlug && scrapedSlug !== targetLinkedinSlug) {
            preScrapedLinkedin = null
            if (typeof sessionStorage !== 'undefined') {
              sessionStorage.removeItem('craftureLinkedinScrape')
            }
          }
        }

        if (!preScrapedLinkedin && typeof window !== 'undefined' && window.__linkedinScrapePromise) {
          try {
            const awaited = await Promise.race([
              window.__linkedinScrapePromise,
              new Promise((r) => setTimeout(() => r(null), 6000)),
            ])
            if (awaited) {
              const awaitedSlug = extractSlug(awaited.url || awaited.profileUrl || awaited.linkedinUrl) ||
                String(awaited.publicIdentifier || '').toLowerCase().trim()
              if (!awaitedSlug || awaitedSlug === targetLinkedinSlug) {
                preScrapedLinkedin = awaited
              }
            }
          } catch (_e) {}
        }
        if (preScrapedLinkedin) {
          allAnswers.linkedinData = preScrapedLinkedin
        } else {
          delete allAnswers.linkedinData
        }
      }

      let resumeFile = null
      if (formData.resume instanceof File) {
        resumeFile = formData.resume
      } else if (formData.resume instanceof FileList && formData.resume.length > 0) {
        resumeFile = formData.resume[0]
      } else if (Array.isArray(formData.resume) && formData.resume.length > 0 && formData.resume[0] instanceof File) {
        resumeFile = formData.resume[0]
      }

      // Recover original raw File if formData.resume was sanitized to { name, size, type } by localStorage
      if (!resumeFile && typeof window !== 'undefined') {
        const storeResume = window.__useAppStore?.getState()?.resumeFile
        if (storeResume instanceof File) {
          resumeFile = storeResume
        } else if (window.__uploadedResumeFile instanceof File) {
          resumeFile = window.__uploadedResumeFile
        } else {
          try {
            const storedFile = await getResumeFileFromStorage()
            if (storedFile instanceof File) {
              resumeFile = storedFile
              window.__useAppStore?.getState()?.setResumeFile?.(storedFile)
            }
          } catch (_e) {}
        }
      }
      delete allAnswers.resume

      // Guarantee at least baseline answers exist so save-answers and generateReportBundle succeed
      if (Object.keys(allAnswers).length === 0) {
        allAnswers.resumeVersions = '1'
        allAnswers.customizeResume = 'Yes'
        if (resumeAnalysis?.canonicalResume?.candidate?.targetRole) {
          allAnswers.targetRole = resumeAnalysis.canonicalResume.candidate.targetRole
        }
      }

      const bodyFormData = new FormData()
      bodyFormData.append('userId', userId)
      bodyFormData.append('answers', JSON.stringify(allAnswers))
      bodyFormData.append('semanticProfile', JSON.stringify(semanticProfile))
      bodyFormData.append('attribution', JSON.stringify(getAttribution()))
      if (resumeFile) {
        bodyFormData.append('resume', resumeFile)
      }
      if (resumeAnalysis?.canonicalResume) {
        bodyFormData.append('precomputedResumeJson', JSON.stringify(resumeAnalysis.canonicalResume))
      }

      await postWithTransientRetry(() => client.post('/assessment/save-answers', bodyFormData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 120000,
      }))
      markAnswersSaved(userId, formData)

      const res = await client.post('/report-jobs', {
        userId,
        sessionId: getVisitorSessionId(),
        semanticProfile,
        skipLinkedin: semanticProfile.skipLinkedin === true,
        linkedinUrl: semanticProfile.linkedinUrl || '',
        precomputedResumeAgent: resumeAnalysis?.analysis || null,
        precomputedResumeJson: resumeAnalysis?.canonicalResume || null,
        linkedinData: preScrapedLinkedin || null,
      })
      if (!res.data?.jobId) throw new Error('Failed to start report job.')
      persistReportJobId(userId, res.data.jobId)
      return { jobId: res.data.jobId, done: res.data.done === true, duplicate: res.data.duplicate === true, semanticProfile, queuePosition: res.data.queuePosition, estimatedWaitSeconds: res.data.estimatedWaitSeconds } // Round79 array done/duplicate queue fake nahi
    } catch (err) {
      // Round8: QUEUE_FULL/RATE_LIMITED ki pehchan loader tak pahunche,
      // taaki woh error-drop ki jagah honest wait + auto-retry kare.
      const e = new Error(err.response?.data?.message || err.message || 'Failed to start report job.')
      e.status = err.response?.status || err.status || 500
      e.code = err.response?.data?.code || err.code || null
      e.retryAfterSeconds = err.response?.data?.retryAfterSeconds ?? null
      throw e
    }
  },

  // POST /api/report-jobs only (no save-answers): refresh/resume path.
  // Same answers return the existing job; an orphaned job is re-queued.
  resumeReportJob: async ({ userId, formData }) => {
    const { semanticProfile } = await buildCanonicalSemanticProfile(formData || {})
    const res = await postWithTransientRetry(() => client.post('/report-jobs', {
      userId,
      sessionId: getVisitorSessionId(),
      semanticProfile,
      skipLinkedin: semanticProfile.skipLinkedin === true,
      linkedinUrl: semanticProfile.linkedinUrl || '',
    }, { timeout: 30000 }))
    if (!res.data?.jobId) throw new Error('Failed to resume report job.')
    persistReportJobId(userId, res.data.jobId)
    return {
      jobId: res.data.jobId,
      done: res.data.done === true, // Round79 array done queue-complete fake nahi
      duplicate: res.data.duplicate === true,
      resumed: res.data.resumed === true,
    }
  },

  // GET /api/report-jobs/:id — poll fallback when SSE unavailable
  getReportJob: async (jobId) => {
    // Timeout zaroori: hung poll overlapping polls stack karta tha aur
    // loader hamesha ke liye 95% par atka rehta tha.
    const res = await client.get(`/report-jobs/${jobId}`, { timeout: 15000 })
    return res.data
  },

  // POST /api/assessment/generate-report
  generateReport: async ({ userId, formData }) => {
    try {
      // 1. Build Layer-2 AI Semantic Assessment Profile
      const { semanticProfile } = await buildCanonicalSemanticProfile(formData)

      // 2. Build multipart/form-data to support Multer resume upload
      const allAnswers = { ...formData }
      
      // Safe extraction of the resume File object from react-hook-form value
      let resumeFile = null
      if (formData.resume instanceof File) {
        resumeFile = formData.resume
      } else if (formData.resume instanceof FileList && formData.resume.length > 0) {
        resumeFile = formData.resume[0]
      } else if (Array.isArray(formData.resume) && formData.resume.length > 0 && formData.resume[0] instanceof File) {
        resumeFile = formData.resume[0]
      }

      // Recover original raw File if formData.resume was sanitized to { name, size, type } by localStorage
      if (!resumeFile && typeof window !== 'undefined') {
        const storeResume = window.__useAppStore?.getState()?.resumeFile
        if (storeResume instanceof File) {
          resumeFile = storeResume
        } else if (window.__uploadedResumeFile instanceof File) {
          resumeFile = window.__uploadedResumeFile
        } else {
          try {
            const storedFile = await getResumeFileFromStorage()
            if (storedFile instanceof File) {
              resumeFile = storedFile
              window.__useAppStore?.getState()?.setResumeFile?.(storedFile)
            }
          } catch (_e) {}
        }
      }

      // Remove resume from JSON text answers object to avoid serialization errors
      delete allAnswers.resume

      const bodyFormData = new FormData()
      bodyFormData.append('userId', userId)
      bodyFormData.append('answers', JSON.stringify(allAnswers))
      bodyFormData.append('semanticProfile', JSON.stringify(semanticProfile))
      bodyFormData.append('attribution', JSON.stringify(getAttribution()))
      if (resumeFile) {
        bodyFormData.append('resume', resumeFile)
      }

      // Save answers & AI-semantic profile with multipart/form-data
      await client.post('/assessment/save-answers', bodyFormData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      })

      // 3. Generate report from Gemini with semantic profile
      const res = await client.post('/assessment/generate-report', {
        userId,
        semanticProfile,
        skipLinkedin: semanticProfile.skipLinkedin === true,
        linkedinUrl: semanticProfile.linkedinUrl || '',
      })
      return normalizeReportData(res.data)
    } catch (err) {
      throw new Error(err.response?.data?.message || 'Failed to generate AI report.')
    }
  },

  // GET /api/assessment/report?userId=... or email=...
  getReport: async ({ userId, email, previewToken }) => {
    try {
      const params = {}
      if (userId) params.userId = userId
      if (email) params.email = email
      const res = await client.get('/assessment/report', { params, timeout: 20000, headers: previewToken ? { 'x-preview-token': previewToken } : {} })
      if (!res.data || res.data.reportReady === false) return null
      return normalizeReportData(res.data)
    } catch (err) {
      if (err.response?.status === 404) {
        return null
      }
      throw new Error(err.response?.data?.message || 'Failed to retrieve AI report.')
    }
  },

  // POST /api/feedback — candidate's 👍/👎 on an agent finding (Phase E)
  sendFindingFeedback: async ({ userId, agent, findingId, rating, comment }) => {
    try {
      const res = await client.post('/feedback', { userId, agent, findingId, rating, comment })
      return res.data
    } catch (err) {
      throw new Error(err.response?.data?.message || 'Failed to record feedback.')
    }
  },

  // POST /api/assessment/resume-talk
  askResumeAI: async ({ userId, question }) => {
    try {
      const res = await client.post('/assessment/resume-talk', { userId, question })
      return res.data
    } catch (err) {
      throw new Error(err.response?.data?.message || 'Failed to talk with AI Resume Coach.')
    }
  },

  // POST /api/assessment/book-call
  bookCall: async ({ email }) => {
    try {
      const res = await client.post('/assessment/book-call', { email })
      return res.data
    } catch (err) {
      throw new Error(err.response?.data?.message || 'Failed to send call request.')
    }
  },
}

export function normalizeReportData(data) {
  if (!data) return null

  const scoresResume = data.resume_agent?.dashboard?.score ?? data.scores?.resume?.score ?? data.score_breakdown?.resume?.score ?? data.resume_json?.ats_score ?? null
  const scoresResumeDiag = data.scores?.resume?.diagnosis ?? data.score_breakdown?.resume?.diagnosis ?? data.resume_agent?.overallReview?.summary ?? data.resume_agent?.issues?.[0]?.diagnosis ?? 'Lacks customized keyword matching.'
  const scoresLinkedin = data.linkedin_agent?.score ?? data.scores?.linkedin?.score ?? data.score_breakdown?.linkedin?.score ?? null
  const scoresLinkedinDiag = data.scores?.linkedin?.diagnosis ?? data.score_breakdown?.linkedin?.diagnosis ?? data.linkedin_agent?.issues?.[0]?.diagnosis ?? 'Profile activity is low.'
  const scoresOutreach = data.scores?.outreach?.score ?? data.score_breakdown?.outreach?.score ?? data.score_breakdown?.outreach ?? null
  const scoresOutreachDiag = data.scores?.outreach?.diagnosis ?? data.score_breakdown?.outreach?.diagnosis ?? 'Needs multi-channel networking.'
  const scoresInterview = data.scores?.interview?.score ?? data.score_breakdown?.interviews?.score ?? data.score_breakdown?.interview?.score ?? null
  const scoresInterviewDiag = data.scores?.interview?.diagnosis ?? data.score_breakdown?.interviews?.diagnosis ?? data.score_breakdown?.interview?.diagnosis ?? 'Needs more structured practice.'

  const critical_issues = (data.critical_issues || []).map((issue, idx) => ({
    id: issue.id || `ci-${idx}`,
    title: issue.title,
    description: issue.description || issue.diagnosis || issue.fix || '',
    severity: issue.severity || 'High',
    icon: issue.icon || issue.icon_suggestion || (idx === 0 ? 'alert-triangle' : idx === 1 ? 'zap-off' : 'shield-off'),
    action_steps: issue.action_steps || []
  }))

  const roadmap = (data.roadmap || []).map((w, idx) => {
    const rawTasks = Array.isArray(w.tasks) && w.tasks.length > 0
      ? w.tasks
      : Array.isArray(w.actions) && w.actions.length > 0
      ? w.actions
      : [w.action, w.description, w.impact].filter(Boolean)
    return {
      week: w.week || w.timeframe || `Phase ${idx + 1}`,
      title: w.title || w.theme || w.stage || w.goal || `Phase ${idx + 1}`,
      goal: w.goal || w.impact || w.objective || '',
      tasks: rawTasks,
      successSignal: w.successSignal || w.success_signal || w.impact || '',
    }
  })

  const defaultUrls = {
    'jobscan': 'https://jobscan.co',
    'teal': 'https://tealhq.com',
    'otta': 'https://otta.com',
    'lemlist': 'https://lemlist.com',
    'levels': 'https://levels.fyi',
  }

  const recommended_tools = (data.recommended_tools || []).map((tool, idx) => {
    const name = tool.name || tool.tool_name || ''
    const lowerName = name.toLowerCase()
    let matchedUrl = tool.url || 'https://google.com'
    if (!tool.url) {
      for (const [key, url] of Object.entries(defaultUrls)) {
        if (lowerName.includes(key)) {
          matchedUrl = url
          break
        }
      }
    }
    const icons = ['🎯', '📊', '💼', '📧', '🎤', '💰']
    return {
      name,
      category: tool.category || 'Job Search Tool',
      reason: tool.reason || 'To track applications and optimize outreach.',
      url: matchedUrl,
      icon: tool.icon || icons[idx % icons.length],
    }
  })

  return {
    ...data,
    // Lane C: canonical stamp pehle — admin/candidate ek hi number.
    career_health_score: (typeof data.canonicalNumbers?.overallScore === 'number'
      ? data.canonicalNumbers.overallScore
      : typeof data.career_health_score === 'object' && data.career_health_score !== null
        ? data.career_health_score.overall
        : data.career_health_score) ?? null,
    score_label: data.score_label ?? 'Survival Mode',
    scores: {
      resume: { score: scoresResume, diagnosis: scoresResumeDiag },
      linkedin: { score: scoresLinkedin, diagnosis: scoresLinkedinDiag },
      outreach: { score: scoresOutreach, diagnosis: scoresOutreachDiag },
      interview: { score: scoresInterview, diagnosis: scoresInterviewDiag },
    },
    market_reality_check: data.market_reality_check ?? null,
    critical_issues,
    roadmap,
    recommended_tools,
    coach_intervention: data.coach_intervention ?? null,
    career_journey: data.career_journey ?? null,
    funnel_stages: data.funnel_stages ?? null,
    rejection_factors: data.rejection_factors ?? null,
    rejection_insight: data.rejection_insight ?? null,
    risk_heatmap: data.risk_heatmap ?? null,
    mission_board: data.mission_board ?? null,
    resume_json: data.resume_json ?? null,
    linkedin_json: data.linkedin_json ?? null,
    resume_agent: data.resume_agent ?? data.resumeAgent ?? {
      summaryOptimization: data.summaryOptimization ?? data.dashboard?.summaryOptimization ?? null,
      bulletRewrites: data.allBulletRewrites ?? data.fullBulletRewrites ?? data.bulletRewrites ?? data.bullet_rewrites ?? [],
      allBulletRewrites: data.allBulletRewrites ?? data.fullBulletRewrites ?? [],
      dashboard: data.dashboard ?? null,
      issues: data.critical_issues ?? [],
      canonicalResume: data.resume_json ?? null,
      categorizedSkills: data.categorizedSkills ?? null,
    },
    linkedin_agent: data.linkedin_agent ?? data.linkedinAgent ?? null,
    judge: data.judge ?? null,
    dashboard: data.dashboard ?? null,
    user_answers: data.user_answers ?? null,
    semantic_profile: data.semantic_profile ?? null,
    summary: data.summary || 'Your custom AI assessment report has been successfully generated and compiled based on your 31 answers.',
    // Explicit preservation & aliases for funnel diagnosis, phase, and dynamic action plans
    phase: data.phase ?? (data.primary_bottleneck ? { id: data.primary_bottleneck.phaseId || data.primary_bottleneck.id, name: data.primary_bottleneck.phaseName } : null),
    bottleneckStageId: data.bottleneckStageId ?? data.phase?.id ?? 1,
    current_phase_id: data.current_phase_id ?? data.phase?.id ?? 1,
    primary_bottleneck: data.primary_bottleneck ?? data.primaryBottleneck ?? null,
    primaryBottleneck: data.primaryBottleneck ?? data.primary_bottleneck ?? null,
    priority_actions: data.priority_actions ?? data.priorityActions ?? data.top_actions ?? data.topActions ?? null,
    priorityActions: data.priorityActions ?? data.priority_actions ?? data.top_actions ?? data.topActions ?? null,
    top_actions: data.top_actions ?? data.topActions ?? data.priority_actions ?? data.priorityActions ?? null,
    topActions: data.topActions ?? data.top_actions ?? data.priority_actions ?? data.priorityActions ?? null,
    sevenDayQuickPlan: data.sevenDayQuickPlan ?? data.seven_day_quick_plan ?? null,
    milestonePathway: data.milestonePathway ?? data.milestone_pathway ?? data.strategicRoadmap ?? null,
    strategicRoadmap: data.strategicRoadmap ?? data.milestonePathway ?? null,
    action_plan: data.action_plan ?? data.dynamic_action_plan ?? null,
    dynamic_action_plan: data.dynamic_action_plan ?? data.action_plan ?? null,
    funnel_diagnosis: data.funnel_diagnosis ?? data.funnelDiagnosis ?? data.phase?.diagnosis ?? null,
    funnelDiagnosis: data.funnelDiagnosis ?? data.funnel_diagnosis ?? data.phase?.diagnosis ?? null,
    roleBenchmark: data.roleBenchmark ?? data.role_benchmark ?? data.funnel_stages?.roleBenchmark ?? null,
    role_benchmark: data.role_benchmark ?? data.roleBenchmark ?? data.funnel_stages?.roleBenchmark ?? null,
    matched_situations: data.matched_situations ?? data.matchedSituations ?? null,
    matchedSituations: data.matchedSituations ?? data.matched_situations ?? null,
    recruiterVerdict: data.recruiterVerdict ?? data.sixSecondRecruiterVerdict ?? null,
    sixSecondRecruiterVerdict: data.sixSecondRecruiterVerdict ?? data.recruiterVerdict ?? null,
    hiringManagerSearches: Array.isArray(data.hiringManagerSearches) ? data.hiringManagerSearches : null,
    hiringManagerSearchQuery: data.hiringManagerSearchQuery ?? data.booleanSearchString ?? null,
    booleanSearchString: data.booleanSearchString ?? data.hiringManagerSearchQuery ?? null,
    coldOutreachScript: data.coldOutreachScript ?? null,
    easyApplyPct: data.easyApplyPct ?? data.funnel_diagnosis?.easyApplyPct ?? null,
    longApplyPct: data.longApplyPct ?? data.funnel_diagnosis?.longApplyPct ?? null,
    easyApplyTrap: data.easyApplyTrap ?? data.funnel_diagnosis?.easyApplyTrap ?? null,
    writingQualityAudit: data.writingQualityAudit ?? data.dashboard?.writingQualityAudit ?? data.resume_agent?.writingQualityAudit ?? data.resume_agent?.dashboard?.writingQualityAudit ?? null,
    bulletRewrites: Array.isArray(data.allBulletRewrites) ? data.allBulletRewrites : (Array.isArray(data.fullBulletRewrites) ? data.fullBulletRewrites : (Array.isArray(data.bulletRewrites) ? data.bulletRewrites : (Array.isArray(data.bullet_rewrites) ? data.bullet_rewrites : (data.resume_agent?.dashboard?.bulletAudit ?? data.resume_agent?.allBulletRewrites ?? data.resume_agent?.bulletRewrites ?? null)))),
    summaryOptimization: data.summaryOptimization ?? data.resume_agent?.summaryOptimization ?? data.resume_agent?.dashboard?.summaryOptimization ?? null,
    humanRecruiterDiagnosis: Array.isArray(data.humanRecruiterDiagnosis)
      ? data.humanRecruiterDiagnosis
      : (Array.isArray(data.resume_agent?.humanRecruiterDiagnosis)
          ? data.resume_agent.humanRecruiterDiagnosis
          : (Array.isArray(data.resume_agent?.dashboard?.humanRecruiterDiagnosis)
              ? data.resume_agent.dashboard.humanRecruiterDiagnosis
              : null)),
    straightTalkReasons: Array.isArray(data.straightTalkReasons) ? data.straightTalkReasons : (Array.isArray(data.straight_talk_reasons) ? data.straight_talk_reasons : null),
    targetFitVerdict: (data.targetFitVerdict && typeof data.targetFitVerdict === 'object') ? data.targetFitVerdict : null,
    seniorityToneAudit: (data.seniorityToneAudit && typeof data.seniorityToneAudit === 'object') ? data.seniorityToneAudit : null,
    whatToTrim: Array.isArray(data.whatToTrim) ? data.whatToTrim : [],
  }
}


