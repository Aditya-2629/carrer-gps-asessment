/**
 * AnalysisLoader v2 — the Phase C showpiece.
 *
 * Instead of a spinner with fake messages, the candidate watches their actual
 * agent team work (SSE-streamed, real progress): Resume Agent → LinkedIn Agent
 * → Atlas, each with a live status, above shape-matched skeletons of the
 * report sections that are about to fill in.
 *
 * Best practices applied (2026 AI loading-UX): feedback matched to wait time,
 * skeletons shaped like the incoming output, transparent "thinking" states,
 * perceived performance via motion (framer-motion), prefers-reduced-motion
 * respected.
 */

import { useEffect, useRef, useState } from 'react'
import { getApiBaseUrl } from '../../lib/apiBase.js'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { WarningCircle, ArrowLeft, FileText, LinkedinLogo, Compass, Check, CheckCircle, Sparkle, ChartBar, Clock, MagnifyingGlass, Target, TrendUp } from '@phosphor-icons/react'
import useAppStore, { PHASES } from '../../store/useAppStore'
import { api, normalizeReportData } from '../../lib/api'
import { navigateTo, navigateReplace } from '../../lib/navigation'
import {
  readPersistedReportJobId, clearPersistedReportJobId, answersAlreadySaved,
  progressForStage, queueWaitText,
} from '../../lib/reportJobRecovery.js'
import brandLogo from '../../assets/images/crafture-logo.jpg'
import CraftureAnimatedMascot from '../common/CraftureAnimatedMascot'
import { AnimatedBeam, Confetti } from '../motion'

const API_BASE = getApiBaseUrl()

// Module-level in-flight job map keyed by userId:
// Prevents React.StrictMode double-mounts from canceling or swallowing the job creation promise.
const inflightJobByUser = new Map()

// ── Agent pipeline model ─────────────────────────────────────────────────────
const AGENT_NODES = [
  { id: 'resume', shortLabel: 'Your resume', label: '1. Reading your resume', hint: 'We check 90+ things in your resume.', icon: FileText },
  { id: 'linkedin', shortLabel: 'LinkedIn and job posts', label: '2. Checking LinkedIn and real job posts', hint: 'We compare your resume with up to 100 real job posts for your type of job.', icon: LinkedinLogo },
  { id: 'overall', shortLabel: 'Your plan', label: '3. Making your plan', hint: 'We write what is wrong, why, and what to do first.', icon: Compass },
]

const RESUME_CHECKS = [
  'ATS Format & Layout',
  'Missing Job Keywords',
  'Numbers & Results',
  'Role & Experience Match',
]

const LINKEDIN_CHECKS = [
  'Recruiter Search Headline',
  'About Story & CTA',
  'Top 3 Skills Match',
  'Resume Consistency',
]

const CAREER_INSIGHTS = [
  {
    icon: ChartBar,
    stat: 'Numbers help',
    text: 'A resume with numbers is easy to trust. Example: I saved my team 10 hours every week.',
  },
  {
    icon: Clock,
    stat: 'Recruiters read fast',
    text: 'A recruiter looks at a resume for a very short time. Your best work must come first.',
  },
  {
    icon: MagnifyingGlass,
    stat: 'Job posts tell us the words',
    text: 'We read real job posts. Then we find the words your resume is missing.',
  },
  {
    icon: Target,
    stat: 'LinkedIn search',
    text: 'Recruiters search LinkedIn with job words. Your headline must have those words.',
  },
  {
    icon: TrendUp,
    stat: 'Tell your story simply',
    text: 'Say what you did, how you did it, and what got better. Keep it short.',
  },
]

function mapEventToState(stage, agent, message) {
  if (!stage) return null
  const s = String(stage).toLowerCase()
  const a = String(agent || '').toLowerCase()

  // Terminal report event: all agents complete
  if (s === 'report_ready') {
    return [
      { agent: 'resume', state: 'done' },
      { agent: 'linkedin', state: 'done' },
      { agent: 'overall', state: 'done' },
    ]
  }

  // Job failed event
  if (s === 'job_failed' || (s.includes('error') && (a === 'all' || !a))) {
    return [
      { agent: 'resume', state: 'error' },
      { agent: 'linkedin', state: 'error' },
      { agent: 'overall', state: 'error' },
    ]
  }

  // Multi-agent trigger events: start all 3 agents immediately in WORKING state
  if (s === 'agents_running' || s === 'preparing' || s === 'job_started' || a === 'all') {
    return [
      { agent: 'resume', state: 'working' },
      { agent: 'linkedin', state: 'working' },
      { agent: 'overall', state: 'working' },
    ]
  }

  // CRITICAL: apify_done is ONLY the background profile scrape completing.
  // It MUST NOT mark LinkedIn as 'done'; LinkedIn synthesis is still working.
  if (s === 'apify_done' || s === 'apify_started') {
    return { agent: 'linkedin', state: 'working' }
  }

  // Resolve target agent from agent parameter or stage name
  let targetAgent = null
  if (a === 'resume' || s.includes('resume')) targetAgent = 'resume'
  else if (a === 'linkedin' || s.includes('linkedin') || s.includes('apify') || s.includes('cross_audit')) targetAgent = 'linkedin'
  else if (a === 'overall' || a === 'atlas' || s.includes('overall') || s.includes('atlas') || s.includes('action_plan') || s.includes('composing')) targetAgent = 'overall'

  if (!targetAgent) {
    const m = stage.match(/^agent_([a-z]+)_agent_(\w+)$/)
    if (m) {
      targetAgent = m[1] === 'atlas' ? 'overall' : m[1]
      return { agent: targetAgent, state: m[2] === 'done' ? 'done' : m[2] === 'error' ? 'error' : 'working' }
    }
    return null
  }

  // Determine state for target agent
  if (s === 'agent_done' || s.endsWith('_done') || s.endsWith('_complete') || s === 'cache_hit') {
    return { agent: targetAgent, state: 'done' }
  }
  if (s === 'agent_error' || s.includes('failed') || s.includes('error')) {
    return { agent: targetAgent, state: 'error' }
  }
  return { agent: targetAgent, state: 'working' }
}

export default function AnalysisLoader() {
  const { userId, formData, setReportData, setPhase, setCurrentStep } = useAppStore()
  const [errorMessage, setErrorMessage] = useState(null)
  const [jobStarted, setJobStarted] = useState(false)
  const [agentStates, setAgentStates] = useState({ resume: 'idle', linkedin: 'idle', overall: 'idle' })
  // Sach wala progress: sirf real stage events se, time se kabhi nahi.
  const [stageProgress, setStageProgress] = useState({ percent: 5, text: 'Starting your report…' })
  const [agentLogs, setAgentLogs] = useState({
    resume: 'Parsing structure & auditing bullet points…',
    linkedin: 'Auditing profile visibility & public records…',
    overall: 'Synthesizing 7-day recruiter playbook…',
  })
  const [liveMessages, setLiveMessages] = useState([])
  const [elapsedSecs, setElapsedSecs] = useState(0)
  const [insightIndex, setInsightIndex] = useState(0)
  const [resumeCheckIdx, setResumeCheckIdx] = useState(0)
  const [linkedinCheckIdx, setLinkedinCheckIdx] = useState(0)
  const [isCompleteMorph, setIsCompleteMorph] = useState(false)
  const redirectedRef = useRef(false)
  const sourceRef = useRef(null)
  const hubContainerRef = useRef(null)
  const resumeNodeRef = useRef(null)
  const linkedinNodeRef = useRef(null)
  const marketNodeRef = useRef(null)
  const mascotCenterRef = useRef(null)
  const confettiRef = useRef(null)
  const hasConfettiFiredRef = useRef(false)
  const reduceMotion = useReducedMotion()

  useEffect(() => {
    const timer = setInterval(() => {
      setElapsedSecs((s) => s + 1)
    }, 1000)
    return () => clearInterval(timer)
  }, [])

  // Phase 6R item 1: LinkedIn cleared/OFF = no LinkedIn node, card,
  // stepper step, beam, insight or live message anywhere in loader.
  const skipLinkedin = formData?.skipLinkedin === true || formData?.skipLinkedin === 'true' ||
    !String(formData?.linkedin || formData?.linkedinUrl || '').trim().match(/linkedin\.com\/in\/([^/?#\s]+)/i)?.[1]
  const visibleAgentNodes = skipLinkedin ? AGENT_NODES.filter((n) => n.id !== 'linkedin') : AGENT_NODES
  const visibleInsights = skipLinkedin
    ? CAREER_INSIGHTS.filter((i) => !/linkedin/i.test(`${i.stat} ${i.text}`))
    : CAREER_INSIGHTS

  useEffect(() => {
    const timer = setInterval(() => {
      setInsightIndex((i) => (i + 1) % visibleInsights.length)
    }, 6500)
    return () => clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skipLinkedin])

  useEffect(() => {
    const rTimer = setInterval(() => {
      setResumeCheckIdx((prev) => (prev + 1) % RESUME_CHECKS.length)
    }, 2200)
    const lTimer = setInterval(() => {
      setLinkedinCheckIdx((prev) => (prev + 1) % LINKEDIN_CHECKS.length)
    }, 2400)
    return () => {
      clearInterval(rTimer)
      clearInterval(lTimer)
    }
  }, [])

  const currentInsight = visibleInsights[insightIndex % visibleInsights.length]

  const handleReport = (report) => {
    if (!report || redirectedRef.current) return
    // Normalize PEHLE, redirectedRef baad mein: pehle normalize throw
    // kare to loader report haath mein hote hue bhi hamesha ke liye
    // brick ho jata tha (har poll/stream early-return).
    let normalized
    try {
      normalized = normalizeReportData(report)
    } catch (_e) {
      normalized = report
    }
    redirectedRef.current = true
    setStageProgress({ percent: 100, text: 'Your report is ready.' })
    if (userId) inflightJobByUser.delete(userId)
    setAgentStates({ resume: 'done', linkedin: 'done', overall: 'done' })
    setIsCompleteMorph(true)
    if (!hasConfettiFiredRef.current) {
      hasConfettiFiredRef.current = true
      confettiRef.current?.fire({
        particleCount: 65,
        spread: 70,
        origin: { y: 0.6 },
      })
    }
    setTimeout(() => {
      // Replace /loading in history FIRST: Back from /report must not
      // return here and restart generation, and the report must never
      // render under a /loading URL (28 Dec live symptom).
      navigateReplace('/report')
      setReportData(normalized)
      setPhase(PHASES.REPORT)
    }, reduceMotion ? 60 : 700)
  }

  const applyEvent = (event) => {
    if (!event?.stage) return
    const stage = event.stage
    const agent = event.agent
    const message = event.message || ''

    if (message && !(skipLinkedin && (String(agent || '').toLowerCase() === 'linkedin' || /linkedin/i.test(message)))) {
      setLiveMessages((m) => {
        const entry = {
          text: message,
          stage,
          agent: agent || 'all',
          at: event.at || new Date().toISOString(),
        }
        return [...m.slice(-11), entry]
      })
    }

    // Update per-agent live status logs
    if (agent && agent !== 'all' && message) {
      const normalizedAgent = (agent === 'atlas' ? 'overall' : agent).toLowerCase()
      if (['resume', 'linkedin', 'overall'].includes(normalizedAgent)) {
        setAgentLogs((prev) => ({ ...prev, [normalizedAgent]: message }))
      }
    } else if ((agent === 'all' || stage === 'agents_running' || stage === 'preparing') && message) {
      setAgentLogs((prev) => ({
        resume: prev.resume || message,
        linkedin: prev.linkedin || message,
        overall: prev.overall || message,
      }))
    }

    const updates = mapEventToState(stage, agent, message)
    if (updates) {
      if (Array.isArray(updates)) {
        setAgentStates((s) => {
          const next = { ...s }
          for (const u of updates) {
            if (next[u.agent] !== 'done' || u.state === 'done') {
              next[u.agent] = u.state
            }
          }
          return next
        })
      } else if (updates.agent) {
        setAgentStates((s) => {
          if (s[updates.agent] === 'done' && updates.state === 'working') return s
          return { ...s, [updates.agent]: updates.state }
        })
      }
    }

    setStageProgress((prev) => {
      const next = progressForStage(stage, prev.percent)
      // Round8 honest waiting: queue position/ETA server se aaye to wahi
      // sach screen par, generic "soon" nahi.
      const text = stage === 'queued' && event.queuePosition != null
        ? queueWaitText(event.queuePosition, event.estimatedWaitSeconds)
        : (next.text || prev.text)
      return { percent: next.percent, text }
    })
    if (stage === 'report_ready' && event.report) {
      handleReport(event.report)
    }
    if (stage === 'job_failed') {
      setErrorMessage(event.message || 'Report generation failed. Please try again.')
    }
  }

  // ── Start job + subscribe ──────────────────────────────────────────────────
  // Refresh-safe (22:40 fix): persisted jobId pehle poll/stream, phir
  // resume-first POST (answers saved hon to save-answers re-upload
  // bilkul nahi), phir hi full start. Poll error counter + getReport
  // fallback + SSE reconnect — ek rasta band ho to dusra report layega.
  useEffect(() => {
    // Preview link (?userId=...) loading screen par aa jaye to report
    // par bhejo — yahan job start/resume kabhi nahi, paid regen risk.
    const previewUid = (() => {
      try {
        const v = new URLSearchParams(window.location.search).get('userId') || ''
        return /^[A-Za-z0-9_-]{8,64}$/.test(v) ? v : null
      } catch (_e) { return null }
    })()
    if (previewUid) {
      navigateReplace(`/report?userId=${encodeURIComponent(previewUid)}`)
      setPhase(PHASES.REPORT)
      return
    }
    if (!userId || window.location.search.includes('preview=true') || window.location.search.includes('mock=true')) return

    // Completed report already in store (Back/forward, re-OTP with same
    // answers, tab restore): never auto-start a new generation — go
    // straight to the existing report. Zero paid calls on this path.
    if (useAppStore.getState().reportData) {
      navigateReplace('/report')
      setPhase(PHASES.REPORT)
      return
    }

    let pollTimer = null
    let resumeTimer = null
    let active = true
    let currentJobId = null
    let pollErrors = 0
    let failed = false
    const seenEvents = new Set()
    const abort = new AbortController()

    const stopSelfHeal = () => {
      if (resumeTimer) { clearInterval(resumeTimer); resumeTimer = null }
    }

    const applyJob = (job) => {
      for (const ev of job.events || []) {
        const key = `${ev.at}|${ev.stage}|${ev.agent || ''}|${ev.message || ''}`
        if (seenEvents.has(key)) continue
        seenEvents.add(key)
        applyEvent(ev)
      }
      if (job.status === 'done' && job.aiReport) { handleReport(job.aiReport); return true }
      if (job.status === 'done' && !job.aiReport) {
        // Done hai par report payload nahi aaya — getReport fallback.
        fallbackGetReport()
        return false
      }
      if (job.queuePosition > 0) {
        setStageProgress((prev) => ({ percent: Math.max(prev.percent, 5), text: queueWaitText(job.queuePosition, job.estimatedWaitSeconds) }))
      }
      if (job.status === 'failed') {
        failed = true
        stopSelfHeal()
        setErrorMessage(job.error || 'Generation failed.')
        return true
      }
      return false
    }

    const fallbackGetReport = async () => {
      try {
        const report = await api.getReport({ userId })
        if (active && report && !redirectedRef.current) handleReport(report)
      } catch (_e) { /* polling continues */ }
    }

    const pollOnce = async () => {
      if (!active || redirectedRef.current || failed || !currentJobId) return
      try {
        const job = await api.getReportJob(currentJobId)
        pollErrors = 0
        if (active && !redirectedRef.current) applyJob(job)
      } catch (err) {
        pollErrors += 1
        const status = err?.response?.status || err?.status || 0
        if (status === 404 || status === 403) {
          // Persisted job gaya (TTL/ownership) — purana id saaf, fresh begin.
          // Lekin completed report store mein ho to fresh generation kabhi nahi.
          if (useAppStore.getState().reportData) {
            navigateReplace('/report')
            setPhase(PHASES.REPORT)
            return
          }
          clearPersistedReportJobId(userId)
          currentJobId = null
          begin(true).catch(() => {})
          return
        }
        // Lagatar poll fail = backend down/frozen ho sakta hai; report
        // phir bhi getReport se aa sakta hai, aur SSE reconnect hoga.
        if (pollErrors === 4 || pollErrors % 12 === 0) fallbackGetReport()
      }
    }

    const startPolling = (jobId) => {
      if (jobId) currentJobId = jobId
      if (pollTimer) { pollOnce(); return }
      pollTimer = setInterval(pollOnce, 4000) // Round8: SSE primary hai; 2.5s poll 100 user par Render saturate karta tha
      pollOnce()
    }

    const streamEvents = async (jobId, attempt = 0) => {
      if (!active || redirectedRef.current || failed) return
      try {
        const token = useAppStore.getState().sessionToken || localStorage.getItem('crafture_session_token') || ''
        const res = await fetch(`${API_BASE}/report-jobs/${jobId}/stream`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: abort.signal,
        })
        if (!res.ok || !res.body) throw new Error(`stream ${res.status}`)
        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        while (active && !redirectedRef.current && !failed) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const frames = buffer.split('\n\n')
          buffer = frames.pop() || ''
          for (const frame of frames) {
            const line = frame.split('\n').find((l) => l.startsWith('data: '))
            if (!line) continue
            try {
              const event = JSON.parse(line.slice(6))
              // Payload-less report_ready terminal nahi hai — turant poll.
              if (event.stage === 'report_ready' && !event.report) { pollOnce(); continue }
              const key = `${event.at}|${event.stage}|${event.agent || ''}|${event.message || ''}`
              if (!seenEvents.has(key)) { seenEvents.add(key); applyEvent(event) }
              if (event.stage === 'job_failed') { failed = true; stopSelfHeal() }
            } catch (_e) { /* malformed frame */ }
          }
        }
      } catch (_e) { /* reconnect below; polling continues */ }
      // SSE reconnect backoff ke saath, jab tak report/error na aaye.
      if (active && !redirectedRef.current && !failed && currentJobId === jobId && attempt < 12) {
        const delay = Math.min(15000, 2000 * (attempt + 1))
        setTimeout(() => { if (active) streamEvents(jobId, attempt + 1) }, delay)
        pollOnce()
      }
    }

    const attachJob = (jobId) => {
      if (!jobId || !active || redirectedRef.current) return
      setJobStarted(true)
      startPolling(jobId)
      streamEvents(jobId)
    }

    const startSelfHeal = () => {
      if (resumeTimer) return
      resumeTimer = setInterval(async () => {
        if (!active || redirectedRef.current || failed) { stopSelfHeal(); return }
        try {
          const r = await api.resumeReportJob({ userId, formData })
          if (r.done) { pollOnce(); fallbackGetReport(); return }
          if (r.jobId && r.jobId !== currentJobId) {
            currentJobId = r.jobId
            pollOnce()
            streamEvents(r.jobId)
          }
        } catch (_e) { /* next tick retries */ }
      }, 45000)
    }

    const begin = async (forceFresh = false) => {
      // 1) Persisted job (refresh / tab close-reopen): poll/stream pehle,
      //    koi POST nahi, koi save-answers nahi, zero naya job.
      const persistedJobId = forceFresh ? null : readPersistedReportJobId(userId)
      if (persistedJobId) {
        attachJob(persistedJobId)
        startSelfHeal()
        return
      }
      // 2) Answers pehle save ho chuke hain: resume-first, re-upload nahi.
      if (!forceFresh && answersAlreadySaved(userId, formData)) {
        const r = await api.resumeReportJob({ userId, formData })
        attachJob(r.jobId)
        if (r.done) { pollOnce(); fallbackGetReport() }
        startSelfHeal()
        return
      }
      // 3) Full start (save-answers retry api ke andar hai).
      let jobPromise = inflightJobByUser.get(userId)
      if (!jobPromise) {
        jobPromise = api.startReportJob({ userId, formData }).catch((err) => {
          inflightJobByUser.delete(userId)
          throw err
        })
        inflightJobByUser.set(userId, jobPromise)
      }
      const { jobId, done } = await jobPromise
      attachJob(jobId)
      if (done) { pollOnce(); fallbackGetReport() }
      startSelfHeal()
    }

    // Begin transient failure par backoff retry; error screen sirf
    // retry exhaust hone par. Beech mein getReport bhi try hota hai —
    // completed report 502 ki wajah se kabhi gayab nahi hoga.
    const beginWithRetry = async (attempt = 0) => {
      try {
        await begin()
      } catch (err) {
        if (!active || redirectedRef.current) return
        await fallbackGetReport()
        if (redirectedRef.current) return
        // Round8 queue/honest waiting: queue full ya rate limit par user
        // drop nahi hoga — sach batao, page khula rahe to khud retry.
        if ((err?.code === 'QUEUE_FULL' || err?.code === 'RATE_LIMITED' || err?.status === 429) && attempt < 30) {
          const waitSecs = Math.min(Math.max(Number(err.retryAfterSeconds) || 60, 15), 60)
          setStageProgress((prev) => ({
            percent: Math.max(prev.percent, 5),
            text: err?.code === 'QUEUE_FULL'
              ? 'Many reports are in line right now. Your answers are saved — keep this page open and we will start yours automatically as space opens.'
              : (err.message || 'Many people are using Career GPS right now. Please keep this page open — we will try again automatically.'),
          }))
          setTimeout(() => { if (active) beginWithRetry(attempt + 1) }, waitSecs * 1000)
          return
        }
        if (attempt < 3) {
          setStageProgress((prev) => ({ ...prev, text: 'Connection is slow. Trying again…' }))
          setTimeout(() => { if (active) beginWithRetry(attempt + 1) }, [3000, 8000, 15000][attempt])
          return
        }
        failed = true
        stopSelfHeal()
        setErrorMessage(err?.message || 'Failed to start report generation.')
      }
    }

    const onVisible = () => { if (!document.hidden) pollOnce() }
    const onOnline = () => pollOnce()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)

    beginWithRetry()

    return () => {
      active = false
      abort.abort()
      if (pollTimer) clearInterval(pollTimer)
      stopSelfHeal()
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
      sourceRef.current?.close()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  // ── Error panel ───────────────────────────────────────────────────────────
  if (errorMessage && !window.location.search.includes('preview=true') && !window.location.search.includes('mock=true')) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 bg-[var(--surface-base)] text-[var(--text-primary)]">
        <motion.div
          initial={{ scale: 0.95, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="bg-[var(--surface-card)] max-w-md w-full p-6 rounded-2xl border border-rose-500/30 text-center space-y-4 shadow-xl"
        >
          <div className="w-14 h-14 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center mx-auto text-rose-500">
            <WarningCircle size={32} weight="fill" />
          </div>
          <h3 className="text-xl font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-head)' }}>
            We hit a problem
          </h3>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            {/resume/i.test(errorMessage)
              ? 'We could not read your resume file. Please go back and upload the original PDF or Word file again.'
              : 'Something went wrong while making your report. Your answers are safe. Please go back and try again.'}
          </p>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Your saved answers will stay as they are.
          </p>
          <button
            onClick={() => {
              // Error screen often sits on /report/:id, where App keeps the
              // report route from the URL alone. Changing phase/step without
              // leaving that URL re-rendered this same error screen, so the
              // button looked dead. Go to '/' (upload step = step 0) too.
              // Saved answers stay: no reset here.
              setCurrentStep(0, -1)
              setPhase(PHASES.ASSESSMENT)
              navigateTo('/')
            }}
            className="w-full btn-primary min-h-[44px] text-xs py-3 rounded-xl flex items-center justify-center gap-2 cursor-pointer"
          >
            <ArrowLeft size={16} weight="bold" />
            <span>Go back and try again</span>
          </button>
        </motion.div>
      </div>
    )
  }

  // Sach wala percent: sirf real stage event se (stageProgress).
  // Fake time math (80% plateau / 95% cap) hata diya — percent jo
  // dikhe woh real stage hai, 100 sirf report ready par.
  const displayProgress = isCompleteMorph ? 100 : Math.min(95, stageProgress.percent)
  const mascotPose = isCompleteMorph
    ? 'thumbsup'
    : displayProgress >= 65
      ? 'chart'
      : displayProgress >= 35
        ? 'reading'
        : 'laptop'

  const doneCount = visibleAgentNodes.filter((n) => agentStates[n.id] === 'done').length
  const trackPct = isCompleteMorph || doneCount === visibleAgentNodes.length
    ? 100
    : doneCount === 0 ? 14 : Math.round((doneCount / visibleAgentNodes.length) * 100)

  const isResumeDone = agentStates.resume === 'done' || isCompleteMorph
  const isLinkedinDone = agentStates.linkedin === 'done' || isCompleteMorph
  const resumeProgress = isResumeDone ? 100 : agentStates.resume === 'working' ? Math.min(90, displayProgress) : 5
  const linkedinProgress = isLinkedinDone ? 100 : agentStates.linkedin === 'working' ? Math.min(90, displayProgress) : 5

  const visibleLiveMessages = skipLinkedin
    ? liveMessages.filter((m) => m.agent !== 'linkedin' && !/linkedin/i.test(m.text))
    : liveMessages
  const latestMsg = visibleLiveMessages[visibleLiveMessages.length - 1]
  const activeNode = visibleAgentNodes.find((n) => agentStates[n.id] === 'working') || visibleAgentNodes[visibleAgentNodes.length - 1]
  const activeStageSubtext = isCompleteMorph
    ? 'Your report is ready.'
    : stageProgress.text || activeNode.hint
  const InsightIcon = currentInsight.icon

  return (
    <div
      className="min-h-[100dvh] flex items-center justify-center px-4 py-6 bg-gradient-to-b from-white via-slate-50/70 to-emerald-50/30 dark:from-[#050C08] dark:via-[#08140E] dark:to-[#0B1711]"
      role="status"
      aria-live="polite"
      aria-label="Agents are analyzing your career assessment"
    >
      <Confetti ref={confettiRef} />
      <div className="w-full max-w-lg flex flex-col items-center text-center">
        {/* Compact Brand Strip */}
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
          className="inline-flex items-center gap-2.5 mb-3"
        >
          <img
            src={brandLogo}
            alt="Crafture"
            className="w-8 h-8 rounded-lg object-cover border border-slate-200 dark:border-[#163323] shadow-2xs"
          />
          <span className="text-base font-bold tracking-tight text-[#0F172A] dark:text-[#F0FDF4] font-['Poppins']">
            Crafture <span className="text-[#15803D] dark:text-emerald-400">Career GPS</span>
          </span>
        </motion.div>

        {/* 1. AnimatedBeam 3-Stream Convergence Hub */}
        <div
          ref={hubContainerRef}
          className="relative w-full max-w-md mx-auto py-2 px-2 flex flex-col items-center justify-center min-h-[220px] mb-3"
        >
          {/* Top Row: Stream 1 (Resume & ATS) and Stream 2 (LinkedIn Profile) */}
          <div className="w-full flex items-center justify-between px-2 mb-2 z-10">
            {/* Stream 1: Resume */}
            <motion.div
              ref={resumeNodeRef}
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.3 }}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold backdrop-blur-sm transition-all ${
                agentStates.resume === 'done' || isCompleteMorph
                  ? 'bg-emerald-50 dark:bg-[#102419] border-[#15803D]/40 dark:border-emerald-500/50 text-[#15803D] dark:text-emerald-300 shadow-xs'
                  : 'bg-white/90 dark:bg-[#0B1711]/90 border-slate-200 dark:border-[#163323] text-slate-700 dark:text-emerald-100 shadow-2xs'
              }`}
            >
              <div className="w-6 h-6 rounded-lg bg-[#15803D]/10 dark:bg-emerald-500/20 text-[#15803D] dark:text-emerald-400 flex items-center justify-center shrink-0">
                <FileText size={14} weight="bold" />
              </div>
              <div className="text-left">
                <div className="text-[11px] font-bold leading-tight">Resume &amp; ATS</div>
                <div className="text-[9px] font-mono opacity-70">
                  {agentStates.resume === 'done' || isCompleteMorph ? '✓ Audited' : 'Auditing...'}
                </div>
              </div>
            </motion.div>

            {/* Stream 2: LinkedIn (hidden cleanly when LinkedIn is cleared/OFF) */}
            {!skipLinkedin && (
            <motion.div
              ref={linkedinNodeRef}
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.3, delay: 0.1 }}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold backdrop-blur-sm transition-all ${
                agentStates.linkedin === 'done' || isCompleteMorph
                  ? 'bg-emerald-50 dark:bg-[#102419] border-[#15803D]/40 dark:border-emerald-500/50 text-[#15803D] dark:text-emerald-300 shadow-xs'
                  : 'bg-white/90 dark:bg-[#0B1711]/90 border-slate-200 dark:border-[#163323] text-slate-700 dark:text-emerald-100 shadow-2xs'
              }`}
            >
              <div className="w-6 h-6 rounded-lg bg-[#0A66C2]/10 dark:bg-[#0A66C2]/20 text-[#0A66C2] dark:text-sky-400 flex items-center justify-center shrink-0">
                <LinkedinLogo size={14} weight="bold" />
              </div>
              <div className="text-left">
                <div className="text-[11px] font-bold leading-tight">LinkedIn SEO</div>
                <div className="text-[9px] font-mono opacity-70">
                  {agentStates.linkedin === 'done' || isCompleteMorph ? '✓ Benchmarked' : 'Benchmarking...'}
                </div>
              </div>
            </motion.div>
            )}
          </div>

          {/* Center Hub: Crafture Mascot Target Node */}
          <div
            ref={mascotCenterRef}
            className="relative z-10 flex items-center justify-center my-1"
          >
            {/* Soft ambient glow */}
            <div
              className="absolute w-36 h-36 rounded-full blur-xl opacity-50 pointer-events-none"
              style={{
                background: isCompleteMorph
                  ? 'radial-gradient(circle, rgba(21,128,61,0.38) 0%, transparent 70%)'
                  : 'radial-gradient(circle, rgba(34,197,94,0.25) 0%, rgba(21,128,61,0.18) 55%, transparent 75%)',
              }}
            />
            {/* Orbital SVG ring */}
            <motion.svg
              viewBox="0 0 140 140"
              className="w-32 h-32 sm:w-36 sm:h-36 pointer-events-none"
              animate={reduceMotion || isCompleteMorph ? {} : { rotate: 360 }}
              transition={{ duration: 14, repeat: Infinity, ease: 'linear' }}
            >
              <defs>
                <linearGradient id="loaderOrbitGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#15803D" />
                  <stop offset="100%" stopColor="#10B981" />
                </linearGradient>
              </defs>
              <circle
                cx="70"
                cy="70"
                r="64"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="text-slate-200/80 dark:text-[#163323]"
              />
              <circle
                cx="70"
                cy="70"
                r="64"
                fill="none"
                stroke="url(#loaderOrbitGrad)"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray="110 295"
              />
            </motion.svg>
            <div className="absolute inset-0 flex items-center justify-center">
              <CraftureAnimatedMascot
                pose={mascotPose}
                size={98}
                showShadow={false}
                interactive={false}
              />
            </div>
          </div>

          {/* Bottom Stream 3: Market JDs Node */}
          <div className="z-10 mt-2">
            <motion.div
              ref={marketNodeRef}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: 0.2 }}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold backdrop-blur-sm transition-all ${
                agentStates.overall === 'done' || isCompleteMorph
                  ? 'bg-emerald-50 dark:bg-[#102419] border-[#15803D]/40 dark:border-emerald-500/50 text-[#15803D] dark:text-emerald-300 shadow-xs'
                  : 'bg-white/90 dark:bg-[#0B1711]/90 border-slate-200 dark:border-[#163323] text-slate-700 dark:text-emerald-100 shadow-2xs'
              }`}
            >
              <div className="w-6 h-6 rounded-lg bg-teal-500/10 dark:bg-teal-500/20 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                <Target size={14} weight="bold" />
              </div>
              <div className="text-left">
                <div className="text-[11px] font-bold leading-tight">Up to 100 real job posts</div>
                <div className="text-[9px] font-mono opacity-70">
                  {agentStates.overall === 'done' || isCompleteMorph ? '✓ Matched' : 'Comparing with up to 100 real job posts...'}
                </div>
              </div>
            </motion.div>
          </div>

          {/* Animated Beams converging into the Mascot Hub */}
          <AnimatedBeam
            containerRef={hubContainerRef}
            fromRef={resumeNodeRef}
            toRef={mascotCenterRef}
            curvature={-24}
            duration={2.6}
            gradientStartColor="#15803D"
            gradientStopColor="#22C55E"
          />
          {!skipLinkedin && (
          <AnimatedBeam
            containerRef={hubContainerRef}
            fromRef={linkedinNodeRef}
            toRef={mascotCenterRef}
            curvature={24}
            duration={2.6}
            delay={0.4}
            gradientStartColor="#0A66C2"
            gradientStopColor="#22C55E"
          />
          )}
          <AnimatedBeam
            containerRef={hubContainerRef}
            fromRef={marketNodeRef}
            toRef={mascotCenterRef}
            curvature={0}
            duration={2.4}
            delay={0.8}
            gradientStartColor="#0D9488"
            gradientStopColor="#22C55E"
          />
        </div>

        {/* Progress & Elapsed Pills */}
        <div className="inline-flex items-center gap-2 mb-3">
          <span
            className={`px-3 py-1 rounded-full text-xs font-bold tabular-nums border ${
              isCompleteMorph
                ? 'bg-emerald-50 dark:bg-[#102419] text-[#15803D] dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/40'
                : 'bg-white dark:bg-[#0B1711] text-[#0F172A] dark:text-[#F0FDF4] border-slate-200 dark:border-[#163323] shadow-2xs'
            }`}
          >
            {isCompleteMorph ? '✓ 100% Complete' : `${displayProgress}% Complete`}
          </span>
          <span className="px-2.5 py-1 rounded-full text-xs font-mono tabular-nums bg-slate-100 dark:bg-[#102419] text-slate-600 dark:text-emerald-200 border border-slate-200 dark:border-[#163323]">
            {elapsedSecs}s
          </span>
        </div>

        <h2
          className="text-xl sm:text-2xl font-bold text-[#0F172A] dark:text-[#F0FDF4] tracking-tight mb-1"
          style={{ fontFamily: 'var(--font-head)' }}
        >
          {isCompleteMorph ? 'Report Ready' : 'Building your Career GPS'}
        </h2>
        <p className="text-xs text-slate-500 dark:text-emerald-100/70 mb-4 max-w-sm truncate">
          {activeStageSubtext}
        </p>

        {/* Live-check cards: resume 90+ checks, LinkedIn 40+ checks */}
        <div className={`w-full grid grid-cols-1 ${skipLinkedin ? '' : 'sm:grid-cols-2'} gap-3 mb-4 text-left`}>
          {/* Card 1: Resume Agent */}
          <div className="bg-white/90 dark:bg-[#0B1711]/90 border border-slate-200 dark:border-[#163323] rounded-2xl p-3.5 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-[#15803D]/10 dark:bg-emerald-500/20 text-[#15803D] dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <FileText size={14} weight="bold" />
                  </div>
                  <span className="text-xs font-bold text-[#0F172A] dark:text-[#F0FDF4]">
                    Resume Agent
                  </span>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 dark:bg-[#102419] text-[#15803D] dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/30">
                  <span className={`w-1.5 h-1.5 rounded-full bg-[#10B981] ${isResumeDone ? '' : 'animate-ping'}`} />
                  {isResumeDone ? '90+ checks done' : '90+ checks'}
                </span>
              </div>

              <div className="text-[11px] font-semibold text-slate-700 dark:text-emerald-100/90 mb-2">
                Checking 90+ things in your resume...
              </div>

              {/* Smooth Progress Bar */}
              <div className="w-full h-1.5 bg-slate-100 dark:bg-[#163323] rounded-full overflow-hidden mb-2.5">
                <motion.div
                  className="h-full rounded-full bg-gradient-to-r from-[#15803D] to-[#10B981]"
                  initial={{ width: '15%' }}
                  animate={{ width: `${resumeProgress}%` }}
                  transition={{ duration: 0.35, ease: 'easeOut' }}
                />
              </div>

              {/* Staggered Checklist */}
              <div className="space-y-1">
                {RESUME_CHECKS.map((check, idx) => {
                  const isPassed = isResumeDone || idx < resumeCheckIdx
                  const isCurrent = !isResumeDone && idx === resumeCheckIdx
                  return (
                    <div key={check} className="flex items-center justify-between text-[10px] leading-tight py-0.5">
                      <span className={isPassed || isCurrent ? 'text-slate-800 dark:text-emerald-100 font-medium' : 'text-slate-400 dark:text-slate-500'}>
                        {check}
                      </span>
                      {isPassed ? (
                        <span className="text-[#15803D] dark:text-emerald-400 font-bold flex items-center gap-1">
                          <CheckCircle size={12} weight="fill" />
                          <span>Pass</span>
                        </span>
                      ) : isCurrent ? (
                        <span className="text-[#15803D] dark:text-emerald-400 font-medium flex items-center gap-1">
                          <Sparkle size={11} weight="fill" className="animate-spin" />
                          <span>Checking...</span>
                        </span>
                      ) : (
                        <span className="text-slate-300 dark:text-slate-600 font-mono">queued</span>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Card 2: LinkedIn Agent (hidden when LinkedIn is OFF) */}
          {!skipLinkedin && (
          <div className="bg-white/90 dark:bg-[#0B1711]/90 border border-slate-200 dark:border-[#163323] rounded-2xl p-3.5 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-[#0A66C2]/10 dark:bg-[#0A66C2]/20 text-[#0A66C2] dark:text-sky-400 flex items-center justify-center shrink-0">
                    <LinkedinLogo size={14} weight="bold" />
                  </div>
                  <span className="text-xs font-bold text-[#0F172A] dark:text-[#F0FDF4]">
                    LinkedIn Agent
                  </span>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 dark:bg-[#102419] text-[#15803D] dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/30">
                  <span className={`w-1.5 h-1.5 rounded-full bg-[#10B981] ${isLinkedinDone ? '' : 'animate-ping'}`} />
                  {isLinkedinDone ? '40+ checks done' : '40+ checks'}
                </span>
              </div>

              <div className="text-[11px] font-semibold text-slate-700 dark:text-emerald-100/90 mb-2">
                Checking 40+ things on your LinkedIn...
              </div>

              {/* Smooth Progress Bar */}
              <div className="w-full h-1.5 bg-slate-100 dark:bg-[#163323] rounded-full overflow-hidden mb-2.5">
                <motion.div
                  className="h-full rounded-full bg-gradient-to-r from-[#0A66C2] to-[#10B981]"
                  initial={{ width: '15%' }}
                  animate={{ width: `${linkedinProgress}%` }}
                  transition={{ duration: 0.35, ease: 'easeOut' }}
                />
              </div>

              {/* Staggered Checklist */}
              <div className="space-y-1">
                {LINKEDIN_CHECKS.map((check, idx) => {
                  const isPassed = isLinkedinDone || idx < linkedinCheckIdx
                  const isCurrent = !isLinkedinDone && idx === linkedinCheckIdx
                  return (
                    <div key={check} className="flex items-center justify-between text-[10px] leading-tight py-0.5">
                      <span className={isPassed || isCurrent ? 'text-slate-800 dark:text-emerald-100 font-medium' : 'text-slate-400 dark:text-slate-500'}>
                        {check}
                      </span>
                      {isPassed ? (
                        <span className="text-[#15803D] dark:text-emerald-400 font-bold flex items-center gap-1">
                          <CheckCircle size={12} weight="fill" />
                          <span>Pass</span>
                        </span>
                      ) : isCurrent ? (
                        <span className="text-[#15803D] dark:text-emerald-400 font-medium flex items-center gap-1">
                          <Sparkle size={11} weight="fill" className="animate-spin" />
                          <span>Checking...</span>
                        </span>
                      ) : (
                        <span className="text-slate-300 dark:text-slate-600 font-mono">queued</span>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
          )}
        </div>

        {/* 2. Connected Pipeline Stepper (2 stages when LinkedIn OFF) */}
        <div className="w-full bg-white dark:bg-[#0B1711] border border-slate-200 dark:border-[#163323] rounded-2xl p-4 sm:p-5 shadow-xs mb-4">
          <div className="relative flex items-start justify-between">
            {/* Background track */}
            <div className="absolute top-4 left-8 right-8 h-1 bg-slate-100 dark:bg-[#163323] rounded-full overflow-hidden">
              <motion.div
                className="h-full rounded-full bg-gradient-to-r from-[#15803D] to-[#10B981]"
                initial={{ width: '10%' }}
                animate={{ width: `${trackPct}%` }}
                transition={{ duration: 0.45, ease: 'easeOut' }}
              />
            </div>

            {visibleAgentNodes.map((node, idx) => {
              const state = isCompleteMorph ? 'done' : agentStates[node.id]
              const isDone = state === 'done'
              const isWorking = state === 'working'
              const Icon = node.icon

              return (
                <div key={node.id} className="relative z-10 flex-1 flex flex-col items-center px-1">
                  <div
                    className={`relative w-8 h-8 rounded-full flex items-center justify-center border-2 transition-colors duration-200 ${
                      isDone
                        ? 'bg-[#15803D] border-[#15803D] text-white'
                        : isWorking
                          ? 'bg-white dark:bg-[#0B1711] border-[#15803D] dark:border-emerald-400 text-[#15803D] dark:text-emerald-400'
                          : 'bg-slate-50 dark:bg-[#102419] border-slate-200 dark:border-[#163323] text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {isDone ? (
                      <motion.span
                        initial={reduceMotion ? false : { scale: 0.5, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                      >
                        <Check size={15} weight="bold" />
                      </motion.span>
                    ) : (
                      <>
                        <Icon size={15} weight="bold" />
                        {isWorking && !reduceMotion && (
                          <motion.span
                            className="absolute -inset-1 rounded-full border-2 border-[#15803D]/50 dark:border-emerald-400/50"
                            animate={{ scale: [1, 1.25, 1], opacity: [0.7, 0, 0.7] }}
                            transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
                          />
                        )}
                      </>
                    )}
                  </div>
                  <span
                    className={`mt-2 text-[11px] sm:text-xs font-semibold leading-tight ${
                      isDone ? 'text-[#15803D] dark:text-emerald-400' : isWorking ? 'text-[#0F172A] dark:text-[#F0FDF4]' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {idx + 1}. {node.shortLabel}
                  </span>
                </div>
              )
            })}
          </div>
        </div>

        {/* 3. Live Activity / Insight Ticker (Single Frosted Card) */}
        <div className="w-full max-w-lg bg-white/85 dark:bg-[#0B1711]/90 backdrop-blur-sm border border-slate-200 dark:border-[#163323] rounded-2xl p-4 shadow-xs min-h-[76px] flex items-center text-left">
          <AnimatePresence mode="wait">
            {latestMsg ? (
              <motion.div
                key={`evt-${visibleLiveMessages.length}-${latestMsg.stage}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.22, ease: 'easeOut' }}
                className="flex items-start gap-3 w-full"
              >
                <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-[#102419] border border-emerald-200 dark:border-emerald-500/40 text-[#15803D] dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Sparkle size={16} weight="fill" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#15803D] dark:text-emerald-400 mb-0.5">
                    Live Pipeline Update
                  </div>
                  <p className="text-xs text-slate-700 dark:text-emerald-100/90 font-medium leading-snug line-clamp-2">
                    {latestMsg.text}
                  </p>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key={`insight-${insightIndex}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.24, ease: 'easeOut' }}
                className="flex items-start gap-3 w-full"
              >
                <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-[#102419] border border-emerald-200 dark:border-emerald-500/40 text-[#15803D] dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <InsightIcon size={16} weight="bold" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#15803D] dark:text-emerald-400 mb-0.5">
                    Recruiter Intelligence • {currentInsight.stat}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-emerald-100/80 leading-snug line-clamp-2">
                    {currentInsight.text}
                  </p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <p className="mt-4 text-[11px] text-slate-400 dark:text-slate-500">
          Keep this tab open — redirecting automatically when complete.
        </p>
      </div>
    </div>
  )
}
