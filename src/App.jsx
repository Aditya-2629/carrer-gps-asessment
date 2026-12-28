import { useState, useEffect, lazy, Suspense } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import useAppStore, { PHASES } from './store/useAppStore'
import GatePhase from './components/gate/GatePhase'
import { GlobalToast } from './components/common/Toast'
// Bundle (25 Dec, round 2): floating feedback widget loads after first paint.
const FeedbackWidget = lazy(() => import('./components/common/FeedbackWidget'))
import { trackAnalytics } from './lib/analytics'

// Bundle (25 Dec): landing first paint is GatePhase only. Assessment,
// analysis loader (gsap/confetti mascot) and report load on phase entry.
const AssessmentShell = lazy(() => import('./components/assessment/AssessmentShell'))
const AnalysisLoader = lazy(() => import('./components/loading/AnalysisLoader'))
const ReportDashboard = lazy(() => import('./components/report/ReportDashboard'))

const PhaseFallback = (
  <div className="min-h-screen flex items-center justify-center bg-[var(--surface-base)] text-[var(--text-secondary)] text-sm">Loading...</div>
)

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
      // Back/forward sync: /report replaces /loading in history, so Back
      // lands on '/'. Phase must follow the URL or the report re-renders
      // on '/' (dead Back button). Report data stays in the store, so
      // Forward to /report shows the same report, no regeneration.
      const st = useAppStore.getState()
      if (window.location.pathname === '/' && (st.phase === PHASES.REPORT || st.phase === PHASES.LOADING)) {
        st.setCurrentStep(0, -1)
        st.setPhase(PHASES.ASSESSMENT)
      }
    }

    window.addEventListener('popstate', handleLocationChange)
    return () => window.removeEventListener('popstate', handleLocationChange)
  }, [])

  // Send initial landing visitor heartbeat & keepalive every 90s
  useEffect(() => {
    const ping = () => {
      const fd = useAppStore.getState().formData || {}
      trackAnalytics({
        // At the gate, the heartbeat was sending 'landing' and overwriting the email/OTP step.
        currentPhase: String(phase || 'landing').toLowerCase(),
        currentStep: undefined,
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
    const timer = setInterval(ping, 90000) // 30s ping frozen backend ko beacon karta tha; 90s + analytics breaker
    return () => clearInterval(timer)
  }, [phase])

  // Public Report Route (supports /report, /report/:id, /report-preview, /career-gps-report)
  const reportIdMatch = pathname.match(/^\/report\/([^/]+)\/?$/i)
  const sharedReportId = reportIdMatch ? reportIdMatch[1] : null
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
        <Suspense fallback={null}><FeedbackWidget appName="Career GPS" version="1.0.0" /></Suspense>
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
        <Suspense fallback={null}><FeedbackWidget appName="Career GPS" version="1.0.0" /></Suspense>
        <div className="min-h-screen bg-[var(--surface-base)] text-[var(--text-primary)] relative transition-colors duration-150">
          <Suspense fallback={PhaseFallback}>
            <AnalysisLoader />
          </Suspense>
        </div>
      </>
    )
  }

  // Standard Public Assessment & Gate Phases
  return (
    <>
      <GlobalToast />
      <Suspense fallback={null}><FeedbackWidget appName="Career GPS" version="1.0.0" /></Suspense>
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
                <Suspense fallback={PhaseFallback}>
                  <AssessmentShell />
                </Suspense>
              </motion.div>
            )}
            {phase === PHASES.LOADING && (
              <motion.div key="loading" {...phaseVariants}>
                <Suspense fallback={PhaseFallback}>
                  <AnalysisLoader />
                </Suspense>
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
