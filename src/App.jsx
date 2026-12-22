import { useState, useEffect, lazy, Suspense } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import useAppStore, { PHASES } from './store/useAppStore'
import GatePhase from './components/gate/GatePhase'
import AssessmentShell from './components/assessment/AssessmentShell'
import AnalysisLoader from './components/loading/AnalysisLoader'
import { GlobalToast } from './components/common/Toast'
import FeedbackWidget from './components/common/FeedbackWidget'
import { trackAnalytics } from './lib/analytics'
import { resolveSharedReportId } from './lib/reportLink'

const ReportDashboard = lazy(() => import('./components/report/ReportDashboard'))

const phaseVariants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.4 } },
  exit: { opacity: 0, transition: { duration: 0.3 } },
}

export default function App() {
  const phase = useAppStore((s) => s.phase)
  const reportData = useAppStore((s) => s.reportData)
  const [pathname, setPathname] = useState(window.location.pathname)

  useEffect(() => {
    const handleLocationChange = () => {
      setPathname(window.location.pathname)
    }

    window.addEventListener('popstate', handleLocationChange)
    return () => window.removeEventListener('popstate', handleLocationChange)
  }, [])

  // Capture optional ?code=XXXXXX access code into tab-isolated sessionStorage ONLY (never localStorage)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof sessionStorage === 'undefined') return
    try {
      const params = new URLSearchParams(window.location.search)
      const rawCode = params.get('code')
      if (rawCode) {
        const normalized = String(rawCode).trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
        if (normalized) {
          sessionStorage.setItem('pendingAccessCode', normalized)
        }
      }
    } catch (_e) {}
  }, [])

  // Send initial landing visitor heartbeat & keepalive every 30s
  useEffect(() => {
    const ping = () => {
      const fd = useAppStore.getState().formData || {}
      trackAnalytics({
        currentPhase: phase === PHASES.GATE ? 'landing' : String(phase || 'landing').toLowerCase(),
        currentStep: phase === PHASES.GATE ? 'landing' : undefined,
        abandonedDraft: {
          name: fd.name || fd.fullName || '',
          email: fd.email || '',
          phone: fd.phone || '',
          linkedin: fd.linkedin || '',
          targetRole: fd.targetRole || '',
        },
      })
    }
    ping()
    const timer = setInterval(ping, 30000)
    return () => clearInterval(timer)
  }, [phase])

  // Public Report Route (supports /report, /report/:id, legacy /report?userId=:id,
  // /report-preview, /career-gps-report). Path ID wins; query ID must be strict 24-hex.
  const sharedReportId = resolveSharedReportId(pathname, window.location.search)
  const isReportRoute =
    Boolean(sharedReportId) ||
    [
      '/report',
      '/report-preview',
      '/career-gps-report',
    ].includes(pathname.toLowerCase()) ||
    window.location.search.includes('phase=report') ||
    phase === PHASES.REPORT

  if (isReportRoute) {
    return (
      <>
        <GlobalToast />
        <FeedbackWidget appName="Career GPS" version="1.0.0" />
        <div className="min-h-screen bg-[var(--surface-base)] text-[var(--text-primary)] relative transition-colors duration-150">
          <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-[var(--surface-base)] text-[var(--text-secondary)] text-sm">Loading report...</div>}>
            <ReportDashboard sharedReportId={sharedReportId} />
          </Suspense>
        </div>
      </>
    )
  }

  // Public Loading Route
  const isLoadingRoute = ['/loading', '/analysis-loading'].includes(pathname.toLowerCase())
  if (isLoadingRoute) {
    return (
      <>
        <GlobalToast />
        <FeedbackWidget appName="Career GPS" version="1.0.0" />
        <div className="min-h-screen bg-[var(--surface-base)] text-[var(--text-primary)] relative transition-colors duration-150">
          <AnalysisLoader />
        </div>
      </>
    )
  }

  // Standard Public Assessment & Gate Phases
  return (
    <>
      <GlobalToast />
      <FeedbackWidget appName="Career GPS" version="1.0.0" />
      <div className="min-h-screen bg-[var(--surface-base)] text-[var(--text-primary)] relative transition-colors duration-150">
        <div className="relative z-10">
          <AnimatePresence mode="wait">
            {phase === PHASES.GATE && (
              <motion.div key="gate" {...phaseVariants}>
                <GatePhase />
              </motion.div>
            )}
            {phase === PHASES.ASSESSMENT && (
              <motion.div key="assessment" {...phaseVariants}>
                <AssessmentShell />
              </motion.div>
            )}
            {phase === PHASES.LOADING && (
              <motion.div key="loading" {...phaseVariants}>
                <AnalysisLoader />
              </motion.div>
            )}
            {phase === PHASES.REPORT && (
              <motion.div key="report" {...phaseVariants}>
                <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-[var(--surface-base)] text-[var(--text-secondary)] text-sm">Loading report...</div>}>
                  <ReportDashboard />
                </Suspense>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </>
  )
}
