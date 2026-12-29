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
  'helpNeed', 'visa', 'location', 'experience', 'profileStage', 'sponsor', 'jobType', 'workingNow', 'applications90dBand', 'applications90dExact', 'applications90dIsEstimate',
  'name', 'email', 'phone', 'linkedin', 'linkedinUrl', 'linkedinData', 'skipLinkedin',
  'searchDuration', 'prepLevel', 'SwitchReason',
])

// Round20: report + form (name/email/phone/LinkedIn) + token device par
// bina expiry pade rehte the — shared device par agla insaan pichhle
// candidate ka report khol sakta tha (Round19 ne sirf resume file fix
// kiya tha). 7 din baad device-PII saaf; server report OTP se wapas milta
// hai. Legacy data (timestamp nahi) ko ek grace stamp milta hai taaki
// beech-flow candidate ka data deploy par na ude.
export const DEVICE_PII_TTL_MS = 7 * 24 * 60 * 60 * 1000
export const SAVED_AT_KEY = 'career_gps_saved_at'
export function isDevicePiiExpired(savedAt, now = Date.now()) {
  const t = Number(savedAt)
  return Number.isFinite(t) && t > 0 && now - t > DEVICE_PII_TTL_MS
}
function touchSavedAt() {
  try {
    localStorage.setItem(SAVED_AT_KEY, String(Date.now()))
    sessionStorage.setItem(SAVED_AT_KEY, String(Date.now()))
  } catch (_e) {}
}
const DEVICE_PII_KEYS = [
  STORAGE_KEYS.REPORT_DATA, STORAGE_KEYS.USER_ID, STORAGE_KEYS.EMAIL,
  STORAGE_KEYS.FORM_DATA, STORAGE_KEYS.IS_VERIFIED,
  'crafture_session_token', 'craftureFullReport', 'career_gps_user_id',
  // Round23: ye session keys purge se bahar the — canonicalResume +
  // poora LinkedIn profile + resume filename shared-device tab-restore
  // par agle insaan ko mil sakte the.
  'craftureResumeReport', 'craftureLinkedinScrape', 'cgps_resume_file_in_session',
]
function clearDevicePii() {
  for (const k of DEVICE_PII_KEYS) {
    try { localStorage.removeItem(k) } catch (_e) {}
    try { sessionStorage.removeItem(k) } catch (_e) {}
  }
  try { localStorage.removeItem(SAVED_AT_KEY) } catch (_e) {}
  try { sessionStorage.removeItem(SAVED_AT_KEY) } catch (_e) {}
  // Round23: userId-keyed recovery keys (key naam mein hi userId hai).
  for (const store of [localStorage, sessionStorage]) {
    try {
      for (const k of Object.keys(store)) {
        if (k.startsWith('craftureReportJob:') || k.startsWith('craftureAnswersSaved:')) store.removeItem(k)
      }
    } catch (_e) {}
  }
}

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

  try {
    const savedAt = localStorage.getItem(SAVED_AT_KEY) || sessionStorage.getItem(SAVED_AT_KEY)
    if (isDevicePiiExpired(savedAt)) {
      clearDevicePii()
      return { reportData: null, userId: null, email: '', formData: {}, isVerified: false }
    }
    if (!savedAt && (localStorage.getItem(STORAGE_KEYS.REPORT_DATA) || localStorage.getItem(STORAGE_KEYS.FORM_DATA))) {
      touchSavedAt() // legacy grace stamp (Round20)
    }
  } catch (_e) {}

  let reportData = null
  let userId = null
  let email = ''
  let formData = {}
  let isVerified = false

  // 1. Prioritize tab-isolated sessionStorage (prevents Tab 2 from overwriting Tab 1)
  try {
    const rawReport = sessionStorage.getItem(STORAGE_KEYS.REPORT_DATA) || localStorage.getItem(STORAGE_KEYS.REPORT_DATA)
    if (rawReport) {
      reportData = JSON.parse(rawReport)
    }
  } catch (e) {
    console.warn('[Store] Failed to parse stored reportData:', e)
  }

  try {
    userId = sessionStorage.getItem(STORAGE_KEYS.USER_ID) || localStorage.getItem(STORAGE_KEYS.USER_ID) || null
    email = sessionStorage.getItem(STORAGE_KEYS.EMAIL) || localStorage.getItem(STORAGE_KEYS.EMAIL) || ''
    isVerified = (sessionStorage.getItem(STORAGE_KEYS.IS_VERIFIED) || localStorage.getItem(STORAGE_KEYS.IS_VERIFIED)) === 'true'
    // Questionnaire answers sirf same-tab session se prefill honge.
    // Pehle localStorage fallback tha: naya session / naya candidate
    // khulta tha to pichhle candidate ka email, problem statement,
    // funnel aur answers pehle se selected milte the (Alekya test
    // 28 Dec). Report/userId/email recovery ke liye localStorage se
    // aate rahenge, lekin answers nahi. Same-tab refresh par
    // sessionStorage maujood hai, wahan resume barkarar hai.
    const rawForm = sessionStorage.getItem(STORAGE_KEYS.FORM_DATA)
    if (rawForm) {
      const parsed = JSON.parse(rawForm)
      delete parsed.resume
      formData = sanitizeFormData(parsed)
    }
  } catch (e) {
    console.warn('[Store] Failed to parse stored auth/formData:', e)
  }

  return { reportData, userId, email, formData, isVerified }
}

function persistFormData(data) {
  if (typeof window === 'undefined') return
  try {
    const clean = sanitizeFormData(data)
    sessionStorage.setItem(STORAGE_KEYS.FORM_DATA, JSON.stringify(clean))
    localStorage.setItem(STORAGE_KEYS.FORM_DATA, JSON.stringify(clean))
    touchSavedAt() // Round20 device-PII expiry clock
  } catch (e) {
    console.warn('[Store] Failed to persist formData:', e)
  }
}

const initial = loadInitialState()

const useAppStore = create((set) => ({
  // Phase control
  phase: PHASES.ASSESSMENT,
  gateStep: GATE_STEPS.EMAIL,
  setPhase: (phase) => {
    // Never clear the uploaded resume on a phase change: after OTP or a
    // reload the report step still needs the file. Explicit reset() clears it.
    set({ phase })
  },
  setGateStep: (gateStep) => set({ gateStep }),

  // Auth
  email: initial.email,
  userId: initial.userId,
  isVerified: initial.isVerified,
  sessionToken: typeof localStorage !== 'undefined' ? (localStorage.getItem('crafture_session_token') || sessionStorage.getItem('crafture_session_token')) : null,
  setSessionToken: (token) => {
    try {
      if (typeof window !== 'undefined') {
        if (token) {
          localStorage.setItem('crafture_session_token', token)
          sessionStorage.setItem('crafture_session_token', token)
        } else {
          localStorage.removeItem('crafture_session_token')
          sessionStorage.removeItem('crafture_session_token')
        }
      }
    } catch (_e) {}
    set({ sessionToken: token })
  },
  setEmail: (email) => {
    try {
      if (typeof window !== 'undefined') {
        if (email) {
          sessionStorage.setItem(STORAGE_KEYS.EMAIL, email)
          localStorage.setItem(STORAGE_KEYS.EMAIL, email)
        } else {
          sessionStorage.removeItem(STORAGE_KEYS.EMAIL)
          localStorage.removeItem(STORAGE_KEYS.EMAIL)
        }
      }
    } catch (e) {}
    set({ email })
  },
  setUserId: (userId) => {
    try {
      if (typeof window !== 'undefined') {
        if (typeof userId === 'string' && userId) { // Round80 array userId verified fake nahi
          sessionStorage.setItem(STORAGE_KEYS.USER_ID, userId)
          sessionStorage.setItem(STORAGE_KEYS.IS_VERIFIED, 'true')
          localStorage.setItem(STORAGE_KEYS.USER_ID, userId)
          localStorage.setItem(STORAGE_KEYS.IS_VERIFIED, 'true')
        } else {
          sessionStorage.removeItem(STORAGE_KEYS.USER_ID)
          sessionStorage.removeItem(STORAGE_KEYS.IS_VERIFIED)
          localStorage.removeItem(STORAGE_KEYS.USER_ID)
          localStorage.removeItem(STORAGE_KEYS.IS_VERIFIED)
        }
      }
    } catch (e) {}
    set({ userId: typeof userId === 'string' ? userId : null, isVerified: typeof userId === 'string' && Boolean(userId) }) // Round80
  },

  // Assessment
  currentStep: 0,
  direction: 1, // 1 = forward, -1 = backward
  formData: initial.formData,
  setCurrentStep: (currentStep, direction = 1) => set({ currentStep, direction }),
  setFormData: (key, value) =>
    set((state) => {
      const nextFormData = { ...state.formData, [key]: value }
      persistFormData(nextFormData)
      const extra = {}
      if (key === 'resume') {
        const rawFile =
          value instanceof File
            ? value
            : Array.isArray(value) && value[0] instanceof File
            ? value[0]
            : null
        if (rawFile) {
          extra.resumeFile = rawFile
          if (typeof window !== 'undefined') window.__uploadedResumeFile = rawFile
          saveResumeFileToStorage(rawFile)
        }
      }
      return { formData: nextFormData, ...extra }
    }),
  setBulkFormData: (data) =>
    set((state) => {
      const nextFormData = { ...state.formData, ...data }
      persistFormData(nextFormData)
      const extra = {}
      if (data.resume) {
        const rawFile =
          data.resume instanceof File
            ? data.resume
            : Array.isArray(data.resume) && data.resume[0] instanceof File
            ? data.resume[0]
            : null
        if (rawFile) {
          extra.resumeFile = rawFile
          if (typeof window !== 'undefined') window.__uploadedResumeFile = rawFile
          saveResumeFileToStorage(rawFile)
        }
      }
      return { formData: nextFormData, ...extra }
    }),

  // Raw resume File in memory (never sanitized or cleared by localStorage JSON serialization)
  resumeFile: null,
  setResumeFile: (resumeFile) => {
    if (resumeFile instanceof File) {
      if (typeof window !== 'undefined') window.__uploadedResumeFile = resumeFile
      saveResumeFileToStorage(resumeFile)
    }
    set({ resumeFile })
  },

  // Background Resume Agent Analysis state: { status: 'idle' | 'analyzing' | 'completed' | 'error', data: null, error: null, filename: null }
  resumeAnalysis: { status: 'idle', data: null, error: null, filename: null },
  setResumeAnalysis: (update) =>
    set((state) => ({
      resumeAnalysis: typeof update === 'function' ? update(state.resumeAnalysis) : { ...state.resumeAnalysis, ...update },
    })),

  // Report
  reportData: initial.reportData,
  setReportData: (reportData) => {
    try {
      if (typeof window !== 'undefined') {
        if (reportData) {
          sessionStorage.setItem(STORAGE_KEYS.REPORT_DATA, JSON.stringify(reportData))
          sessionStorage.setItem('craftureFullReport', JSON.stringify(reportData))
          localStorage.setItem(STORAGE_KEYS.REPORT_DATA, JSON.stringify(reportData))
          touchSavedAt() // Round20
        } else {
          sessionStorage.removeItem(STORAGE_KEYS.REPORT_DATA)
          sessionStorage.removeItem('craftureFullReport')
          localStorage.removeItem(STORAGE_KEYS.REPORT_DATA)
        }
      }
    } catch (e) {
      console.warn('[Store] Failed to persist reportData:', e)
    }
    set({ reportData })
  },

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

      try {
        if (typeof window !== 'undefined') {
          sessionStorage.setItem(STORAGE_KEYS.REPORT_DATA, JSON.stringify(reportData))
          sessionStorage.setItem('craftureFullReport', JSON.stringify(reportData))
          localStorage.setItem(STORAGE_KEYS.REPORT_DATA, JSON.stringify(reportData))
          touchSavedAt() // Round20
        }
      } catch (e) {
        console.warn('[Store] Failed to persist updated bullet rewrite:', e)
      }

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

  // New upload = new candidate session (28 Dec stale-prefill fix):
  // questionnaire answers, funnel, gate email, verified user, old
  // report aur purane job/answers markers sab saaf. Sirf is naye
  // resume se extract hue fields (name/LinkedIn/phone/role) baad mein
  // prefill honge. Caller iske turant baad naya resume file set karta hai.
  startNewCandidateSession: () => {
    const prevUserId = useAppStore.getState().userId
    try {
      if (typeof window !== 'undefined') {
        for (const k of [
          STORAGE_KEYS.REPORT_DATA, STORAGE_KEYS.USER_ID, STORAGE_KEYS.EMAIL,
          STORAGE_KEYS.FORM_DATA, STORAGE_KEYS.IS_VERIFIED,
          'crafture_session_token', 'craftureFullReport',
          'craftureResumeReport', 'craftureLinkedinScrape',
          ...(prevUserId ? [`craftureReportJob:${prevUserId}`, `craftureAnswersSaved:${prevUserId}`] : []),
        ]) {
          try { localStorage.removeItem(k) } catch {}
          try { sessionStorage.removeItem(k) } catch {}
        }
        window.__uploadedResumeFile = null
        window.__linkedinScrapeInProgress = null
        window.__linkedinScrapePromise = null
      }
      // IndexedDB resume file yahan clear nahi: caller turant nayi file
      // usi key par save karta hai (overwrite). Async clear baad mein
      // land hota to nayi file hi udd jati.
    } catch {}
    set({
      gateStep: GATE_STEPS.EMAIL,
      email: '',
      userId: null,
      isVerified: false,
      sessionToken: null,
      formData: {},
      reportData: null,
      resumeFile: null,
      resumeAnalysis: { status: 'idle', data: null, error: null, filename: null },
      devOtp: '',
    })
  },

  // Reset
  reset: () => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.removeItem(STORAGE_KEYS.REPORT_DATA)
        localStorage.removeItem(STORAGE_KEYS.USER_ID)
        localStorage.removeItem(STORAGE_KEYS.EMAIL)
        localStorage.removeItem(STORAGE_KEYS.FORM_DATA)
        localStorage.removeItem(STORAGE_KEYS.IS_VERIFIED)
        localStorage.removeItem('crafture_session_token')
        sessionStorage.removeItem('crafture_session_token')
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
      formData: {},
      reportData: null,
      resumeFile: null,
      resumeAnalysis: { status: 'idle', data: null, error: null, filename: null },
      toast: null,
    })
  },
}))

export const showToast = (message, type = 'info') => {
  useAppStore.getState().showToast(message, type)
}

if (typeof window !== 'undefined') {
  window.__useAppStore = useAppStore
  // Restore the uploaded resume after a reload (same-tab session only,
  // enforced inside resumeStorage). Clearing it here broke report
  // generation after OTP/reload with a false "scanned resume" error.
  getResumeFileFromStorage().then((storedFile) => {
    if (storedFile && !useAppStore.getState().resumeFile) {
      window.__uploadedResumeFile = storedFile
      useAppStore.setState({ resumeFile: storedFile })
    }
    // Go-back/refresh Next fix: parsed result sessionStorage cache mein
    // hai, filename match par resumeAnalysis rehydrate karo — warna
    // file uploaded dikhta tha aur Next hamesha grey rehta tha.
    try {
      const cached = sessionStorage.getItem('craftureResumeReport')
      if (cached && useAppStore.getState().resumeAnalysis?.status !== 'completed') {
        const parsed = JSON.parse(cached)
        const cachedName = parsed?.meta?.filename || ''
        const fileName = storedFile?.name || useAppStore.getState().resumeFile?.name || ''
        if ((parsed?.analysis || parsed?.meta?.canonicalResume) && (!fileName || !cachedName || cachedName === fileName)) {
          useAppStore.setState({
            resumeAnalysis: {
              status: 'completed',
              filename: cachedName || fileName,
              error: null,
              data: {
                analysis: parsed.analysis,
                canonicalResume: parsed.meta?.canonicalResume,
                marketContext: parsed.meta?.marketContext,
              },
            },
          })
        }
      }
    } catch (_e) {}
  }).catch(() => {})
}

export default useAppStore

