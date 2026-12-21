// ─── Zustand Global Store ───
import { create } from 'zustand'
import { saveResumeFileToStorage, getResumeFileFromStorage, clearResumeFileFromStorage } from '../lib/resumeStorage'

export const PHASES = {
  GATE: 'GATE',
  ASSESSMENT: 'ASSESSMENT',
  LOADING: 'LOADING',
  REPORT: 'REPORT',
}

export const GATE_STEPS = {
  EMAIL: 'EMAIL',
  OTP: 'OTP',
}

export const STORAGE_KEYS = {
  REPORT_DATA: 'career_gps_report_data',
  USER_ID: 'career_gps_user_id',
  EMAIL: 'career_gps_email',
  FORM_DATA: 'career_gps_form_data',
  IS_VERIFIED: 'career_gps_is_verified',
}

export const VALID_FORM_KEYS = new Set([
  'opportunityType', 'targetRole', 'apps30d', 'appsWeek', 'targetedMatchPct',
  'searchMethods', 'searchStyle', 'externalHelp', 'outreach', 'referralsMonth', 'funnel90d',
  'applications90d', 'recruiterScreens', 'assessments', 'aiInterviews', 'technicalRounds', 'finalRounds', 'offers', 'joiningStatus',
  'interviews', 'humanScreen', 'DropOffStage', 'biggestChallenge', 'biggestProblem', 'alreadyTried', 'frustration',
  'helpNeed', 'visa', 'location', 'experience', 'profileStage',
  'name', 'email', 'phone', 'linkedin', 'linkedinData',
  'searchDuration', 'prepLevel', 'SwitchReason',
])

export function sanitizeFormData(data) {
  if (!data || typeof data !== 'object') return {}
  const clean = {}
  for (const key of Object.keys(data)) {
    if (VALID_FORM_KEYS.has(key)) {
      clean[key] = data[key]
    }
  }
  return clean
}

function clearCachedLinkedinAndReportStorage() {
  if (typeof window === 'undefined') return
  try {
    sessionStorage.removeItem(STORAGE_KEYS.REPORT_DATA)
    sessionStorage.removeItem('craftureFullReport')
    sessionStorage.removeItem('craftureLinkedinScrape')
    sessionStorage.removeItem('craftureResumeReport')
    localStorage.removeItem(STORAGE_KEYS.REPORT_DATA)
    localStorage.removeItem('craftureFullReport')
    localStorage.removeItem('craftureLinkedinScrape')
    localStorage.removeItem('craftureResumeReport')
    localStorage.removeItem('crafture_session_token')
    localStorage.removeItem('x-user-token')
    localStorage.removeItem('pendingAccessCode')
    localStorage.removeItem('craftureResumeReport')
    window.__linkedinScrapeInProgress = null
    window.__linkedinScrapePromise = null
  } catch (_e) {}
}

function purgeLegacyLocalStorage() {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(STORAGE_KEYS.REPORT_DATA)
    localStorage.removeItem(STORAGE_KEYS.FORM_DATA)
    localStorage.removeItem(STORAGE_KEYS.USER_ID)
    localStorage.removeItem(STORAGE_KEYS.EMAIL)
    localStorage.removeItem(STORAGE_KEYS.IS_VERIFIED)
    localStorage.removeItem('craftureFullReport')
    localStorage.removeItem('craftureLinkedinScrape')
    localStorage.removeItem('craftureResumeReport')
    localStorage.removeItem('crafture_session_token')
    localStorage.removeItem('x-user-token')
    localStorage.removeItem('pendingAccessCode')
  } catch (_e) {}
}

function loadInitialState() {
  if (typeof window === 'undefined') {
    return {
      reportData: null,
      userId: null,
      email: '',
      formData: {},
      isVerified: false,
    }
  }

  // Strictly tab-isolated sessionStorage ONLY — never leak stale data from global localStorage
  purgeLegacyLocalStorage()

  let reportData = null
  let userId = null
  let email = ''
  let formData = {}
  let isVerified = false

  try {
    userId = sessionStorage.getItem(STORAGE_KEYS.USER_ID) || null
    email = sessionStorage.getItem(STORAGE_KEYS.EMAIL) || ''
    isVerified = sessionStorage.getItem(STORAGE_KEYS.IS_VERIFIED) === 'true'
    const rawForm = sessionStorage.getItem(STORAGE_KEYS.FORM_DATA)
    if (rawForm) {
      const parsed = JSON.parse(rawForm)
      delete parsed.resume
      formData = sanitizeFormData(parsed)
      sessionStorage.setItem(STORAGE_KEYS.FORM_DATA, JSON.stringify(formData))
    }
  } catch (e) {
    console.warn('[Store] Failed to parse stored auth/formData:', e)
  }

  try {
    const rawReport = sessionStorage.getItem(STORAGE_KEYS.REPORT_DATA)
    if (rawReport) {
      const parsedReport = JSON.parse(rawReport)
      const ownerUserId = parsedReport?._ownerUserId || parsedReport?.userId || null
      if (ownerUserId && userId && String(ownerUserId) !== String(userId)) {
        sessionStorage.removeItem(STORAGE_KEYS.REPORT_DATA)
        sessionStorage.removeItem('craftureFullReport')
        reportData = null
      } else {
        reportData = parsedReport
      }
    }
  } catch (e) {
    console.warn('[Store] Failed to parse stored reportData:', e)
  }

  return { reportData, userId, email, formData, isVerified }
}

function persistFormData(data) {
  if (typeof window === 'undefined') return
  try {
    const clean = sanitizeFormData(data)
    sessionStorage.setItem(STORAGE_KEYS.FORM_DATA, JSON.stringify(clean))
    localStorage.removeItem(STORAGE_KEYS.FORM_DATA)
  } catch (e) {
    console.warn('[Store] Failed to persist formData:', e)
  }
}

function persistReportData(reportData, ownerUserId = null) {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(STORAGE_KEYS.REPORT_DATA)
    if (reportData) {
      const payload =
        ownerUserId && typeof reportData === 'object'
          ? { ...reportData, _ownerUserId: String(ownerUserId) }
          : reportData
      sessionStorage.setItem(STORAGE_KEYS.REPORT_DATA, JSON.stringify(payload))
      sessionStorage.setItem('craftureFullReport', JSON.stringify(payload))
    } else {
      sessionStorage.removeItem(STORAGE_KEYS.REPORT_DATA)
      sessionStorage.removeItem('craftureFullReport')
    }
  } catch (e) {
    console.warn('[Store] Failed to persist reportData:', e)
  }
}

const initial = loadInitialState()

const useAppStore = create((set) => ({
  // Phase control
  phase: PHASES.ASSESSMENT,
  gateStep: GATE_STEPS.EMAIL,
  setPhase: (phase) => {
    if (phase === PHASES.ASSESSMENT) {
      clearResumeFileFromStorage().catch(() => {})
      if (typeof window !== 'undefined') {
        window.__uploadedResumeFile = null
      }
      set({ phase, resumeFile: null })
    } else {
      set({ phase })
    }
  },
  setGateStep: (gateStep) => set({ gateStep }),

  // Auth
  email: initial.email,
  userId: initial.userId,
  isVerified: initial.isVerified,
  sessionToken: typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('crafture_session_token') : null,
  setSessionToken: (token) => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('crafture_session_token')
        if (token) {
          sessionStorage.setItem('crafture_session_token', token)
        } else {
          sessionStorage.removeItem('crafture_session_token')
        }
      }
    } catch (_e) {}
    set({ sessionToken: token })
  },
  setEmail: (email) => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.removeItem(STORAGE_KEYS.EMAIL)
        if (email) {
          sessionStorage.setItem(STORAGE_KEYS.EMAIL, email)
        } else {
          sessionStorage.removeItem(STORAGE_KEYS.EMAIL)
        }
      }
    } catch (e) {}
    set({ email })
  },
  setUserId: (userId) =>
    set((state) => {
      try {
        if (typeof window !== 'undefined') {
          localStorage.removeItem(STORAGE_KEYS.USER_ID)
          localStorage.removeItem(STORAGE_KEYS.IS_VERIFIED)
          if (userId) {
            sessionStorage.setItem(STORAGE_KEYS.USER_ID, userId)
            sessionStorage.setItem(STORAGE_KEYS.IS_VERIFIED, 'true')
          } else {
            sessionStorage.removeItem(STORAGE_KEYS.USER_ID)
            sessionStorage.removeItem(STORAGE_KEYS.IS_VERIFIED)
          }
        }
      } catch (e) {}
      const switchingUsers = Boolean(state.userId && userId && String(state.userId) !== String(userId))
      if (switchingUsers) {
        clearCachedLinkedinAndReportStorage()
        const cleanForm = { ...state.formData, linkedin: '', linkedinData: null }
        persistFormData(cleanForm)
        return {
          userId,
          isVerified: Boolean(userId),
          reportData: null,
          formData: cleanForm,
        }
      }
      return { userId, isVerified: Boolean(userId) }
    }),

  // Assessment
  currentStep: 0,
  direction: 1, // 1 = forward, -1 = backward
  formData: initial.formData,
  setCurrentStep: (currentStep, direction = 1) => set({ currentStep, direction }),
  setFormData: (key, value) =>
    set((state) => {
      const nextFormData = { ...state.formData, [key]: value }
      const extra = {}
      if (key === 'resume') {
        const rawFile =
          value instanceof File
            ? value
            : Array.isArray(value) && value[0] instanceof File
            ? value[0]
            : null
        if (rawFile) {
          // New resume uploaded: explicitly clear stale linkedin, linkedinData, and reportData
          nextFormData.linkedin = ''
          nextFormData.linkedinData = null
          clearCachedLinkedinAndReportStorage()
          extra.reportData = null
          extra.resumeFile = rawFile
          if (typeof window !== 'undefined') window.__uploadedResumeFile = rawFile
          saveResumeFileToStorage(rawFile)
        }
      }
      persistFormData(nextFormData)
      return { formData: nextFormData, ...extra }
    }),
  setBulkFormData: (data) =>
    set((state) => {
      const nextFormData = { ...state.formData, ...data }
      const extra = {}
      if (data.resume) {
        const rawFile =
          data.resume instanceof File
            ? data.resume
            : Array.isArray(data.resume) && data.resume[0] instanceof File
            ? data.resume[0]
            : null
        if (rawFile) {
          if (!('linkedin' in data)) nextFormData.linkedin = ''
          if (!('linkedinData' in data)) nextFormData.linkedinData = null
          clearCachedLinkedinAndReportStorage()
          extra.reportData = null
          extra.resumeFile = rawFile
          if (typeof window !== 'undefined') window.__uploadedResumeFile = rawFile
          saveResumeFileToStorage(rawFile)
        }
      }
      persistFormData(nextFormData)
      return { formData: nextFormData, ...extra }
    }),

  // Raw resume File in memory (never sanitized or cleared by sessionStorage JSON serialization)
  resumeFile: null,
  setResumeFile: (resumeFile) =>
    set((state) => {
      if (resumeFile instanceof File) {
        if (typeof window !== 'undefined') window.__uploadedResumeFile = resumeFile
        saveResumeFileToStorage(resumeFile)
        if (state.resumeFile && state.resumeFile !== resumeFile) {
          clearCachedLinkedinAndReportStorage()
          const cleanForm = { ...state.formData, linkedin: '', linkedinData: null }
          persistFormData(cleanForm)
          return { resumeFile, formData: cleanForm, reportData: null }
        }
      }
      return { resumeFile }
    }),

  // Background Resume Agent Analysis state: { status: 'idle' | 'analyzing' | 'completed' | 'error', data: null, error: null, filename: null }
  resumeAnalysis: { status: 'idle', data: null, error: null, filename: null },
  setResumeAnalysis: (update) =>
    set((state) => ({
      resumeAnalysis: typeof update === 'function' ? update(state.resumeAnalysis) : { ...state.resumeAnalysis, ...update },
    })),

  // Report
  reportData: initial.reportData,
  setReportData: (reportData) =>
    set((state) => {
      persistReportData(reportData, state.userId)
      return { reportData }
    }),

  // Layer C: Update confirmed bullet rewrite across issues, bulletUpgrades, and bulletAudit
  updateConfirmedBulletRewrite: (
    bulletId,
    updatedRewrite,
    evidenceStatus = 'CANDIDATE_CONFIRMED',
    confirmedMetric = '',
    whyItWorks = ''
  ) =>
    set((state) => {
      if (!state.reportData) return {}

      const reportData = JSON.parse(JSON.stringify(state.reportData))
      const cleanRewrite = typeof updatedRewrite === 'string' ? updatedRewrite.trim() : updatedRewrite

      const updateItem = (item) => {
        if (!item || typeof item !== 'object') return false
        if (item.bulletId === bulletId || item.id === bulletId) {
          item.rewritten = cleanRewrite
          item.rewrittenText = cleanRewrite
          item.rewrite = cleanRewrite
          item.improved = cleanRewrite
          item.evidenceStatus = evidenceStatus
          if (confirmedMetric) item.confirmedMetric = confirmedMetric
          if (whyItWorks) item.whyItWorks = whyItWorks
          return true
        }
        return false
      }

      if (reportData.resume_agent) {
        const ra = reportData.resume_agent
        if (Array.isArray(ra.bulletUpgrades)) ra.bulletUpgrades.forEach(updateItem)
        if (Array.isArray(ra.bulletRewrites)) ra.bulletRewrites.forEach(updateItem)
        if (Array.isArray(ra.bulletAudit)) ra.bulletAudit.forEach(updateItem)
        if (Array.isArray(ra.bulletSuggestions)) ra.bulletSuggestions.forEach(updateItem)
        if (ra.dashboard && Array.isArray(ra.dashboard.bulletAudit)) ra.dashboard.bulletAudit.forEach(updateItem)

        if (Array.isArray(ra.issues)) {
          ra.issues.forEach((iss) => {
            const matchesEv =
              Array.isArray(iss.evidence) &&
              iss.evidence.some((ev) => ev.bulletId === bulletId || ev.itemId === bulletId)
            if (matchesEv || iss.bulletId === bulletId) {
              iss.correctedText = cleanRewrite
              iss.evidenceStatus = evidenceStatus
              if (confirmedMetric) iss.confirmedMetric = confirmedMetric
              if (whyItWorks) iss.whyItWorks = whyItWorks
            }
          })
        }
      }

      if (reportData.resumeDashboard && Array.isArray(reportData.resumeDashboard.bulletAudit)) {
        reportData.resumeDashboard.bulletAudit.forEach(updateItem)
      }

      if (Array.isArray(reportData.bulletRewrites)) reportData.bulletRewrites.forEach(updateItem)
      if (Array.isArray(reportData.bullet_rewrites)) reportData.bullet_rewrites.forEach(updateItem)

      persistReportData(reportData, state.userId)

      return { reportData }
    }),

  // Theme ('light' | 'dark')
  theme: 'light',
  toggleTheme: () => set((state) => {
    const next = state.theme === 'light' ? 'dark' : 'light'
    if (next === 'dark') {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }
    return { theme: next }
  }),

  // Global Toast Notifications
  toast: null,
  showToast: (message, type = 'info') => {
    if (!message) return
    set({
      toast: {
        id: Date.now() + Math.random(),
        message: typeof message === 'string' ? message : String(message),
        type,
      },
    })
  },
  clearToast: () => set({ toast: null }),

  // Dev OTP fallback
  devOtp: '',
  setDevOtp: (devOtp) => set({ devOtp }),

  // Reset / Start New Assessment (clears all transient LinkedIn, report, and form state)
  reset: () => {
    try {
      if (typeof window !== 'undefined') {
        clearCachedLinkedinAndReportStorage()
        purgeLegacyLocalStorage()
        sessionStorage.removeItem(STORAGE_KEYS.REPORT_DATA)
        sessionStorage.removeItem(STORAGE_KEYS.USER_ID)
        sessionStorage.removeItem(STORAGE_KEYS.EMAIL)
        sessionStorage.removeItem(STORAGE_KEYS.FORM_DATA)
        sessionStorage.removeItem(STORAGE_KEYS.IS_VERIFIED)
        sessionStorage.removeItem('crafture_session_token')
        sessionStorage.removeItem('pendingAccessCode')
        localStorage.removeItem('crafture_session_token')
        localStorage.removeItem('pendingAccessCode')
        window.__uploadedResumeFile = null
      }
      clearResumeFileFromStorage()
    } catch (e) {}
    set({
      phase: PHASES.ASSESSMENT,
      gateStep: GATE_STEPS.EMAIL,
      email: '',
      userId: null,
      isVerified: false,
      sessionToken: null,
      currentStep: 0,
      direction: 1,
      formData: { linkedin: '', linkedinData: null },
      reportData: null,
      resumeFile: null,
      resumeAnalysis: { status: 'idle', data: null, error: null, filename: null },
      toast: null,
    })
  },
  startNewAssessment: () => useAppStore.getState().reset(),
}))

export const showToast = (message, type = 'info') => {
  useAppStore.getState().showToast(message, type)
}

if (typeof window !== 'undefined') {
  window.__useAppStore = useAppStore
  // Never hydrate resume in ASSESSMENT phase — always show fresh empty dropzone
  if (useAppStore.getState().phase === PHASES.ASSESSMENT) {
    clearResumeFileFromStorage().catch(() => {})
    window.__uploadedResumeFile = null
    useAppStore.setState({ resumeFile: null })
  } else {
    getResumeFileFromStorage().then((storedFile) => {
      if (storedFile && !useAppStore.getState().resumeFile) {
        window.__uploadedResumeFile = storedFile
        useAppStore.setState({ resumeFile: storedFile })
      }
    }).catch(() => {})
  }
}

export default useAppStore

