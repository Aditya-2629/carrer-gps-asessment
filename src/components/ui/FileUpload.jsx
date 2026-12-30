import { useState, useCallback, useRef, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { UploadSimple, FileDoc, FilePdf, CheckCircle, WarningCircle, Sparkle } from '@phosphor-icons/react'
import useAppStore, { showToast } from '../../store/useAppStore'
import { api } from '../../lib/api'
import { normalizeLinkedInUrl } from '../../lib/linkedinUrlUtils'
import { getFriendlyErrorMessage } from '../../lib/errorMessages'
import { fastScanResumeFile } from '../../lib/fastResumeScanner'
import { trackAnalytics } from '../../lib/analytics'
import { BorderBeam, Confetti } from '../motion'

const RING_RADIUS = 44
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

const getStageText = (progress) => {
  if (progress < 35) return 'Uploading resume...'
  if (progress < 65) return 'Extracting skills & bullet structure...'
  if (progress < 100) return 'Preparing career signals...'
  return '100% • Resume Processed'
}

export default function FileUpload({ value, onChange, error, step, onNext }) {
  const [dragOver, setDragOver] = useState(false)
  const [fileError, setFileError] = useState('')
  const [uploadProgress, setUploadProgress] = useState(0)
  const progressTimerRef = useRef(null)
  const confettiRef = useRef(null)
  const hasConfettiFiredRef = useRef(false)
  const { formData, resumeAnalysis, setResumeAnalysis } = useAppStore()

  useEffect(() => {
    return () => {
      if (progressTimerRef.current) {
        clearInterval(progressTimerRef.current)
        progressTimerRef.current = null
      }
    }
  }, [])

  const startBackgroundAnalysis = useCallback(
    async (file, fastLinkedIn = '', fastPhone = '') => {
      if (!file) return

      if (progressTimerRef.current) {
        clearInterval(progressTimerRef.current)
        progressTimerRef.current = null
      }

      hasConfettiFiredRef.current = false
      setUploadProgress(5)
      setResumeAnalysis({
        status: 'analyzing',
        filename: file.name,
        error: null,
        data: null,
      })

      const startParsingTimer = () => {
        if (progressTimerRef.current) return
        progressTimerRef.current = setInterval(() => {
          setUploadProgress((prev) => {
            if (prev >= 90) return prev
            if (prev < 35) return 35
            if (prev < 65) {
              const step = Math.max(1, Math.round((65 - prev) * 0.14))
              return prev + step
            }
            const step = Math.max(1, Math.round((92 - prev) * 0.08))
            return Math.min(90, prev + step)
          })
        }, 250)
      }

      const onProgress = ({ percent }) => {
        setUploadProgress((prev) => Math.max(prev, percent))
        if (percent >= 35) {
          startParsingTimer()
        }
      }

      // Safety kick: start asymptotic timer after brief upload window if onUploadProgress was instant
      const safetyKickTimeout = setTimeout(() => {
        setUploadProgress((prev) => Math.max(prev, 35))
        startParsingTimer()
      }, 300)

      const uploadStartMs = Date.now()
      let result = null
      try {
        const rawResult = await api.parseResumeDeterministic(file, { onProgress })
        result = typeof rawResult === 'string'
          ? (() => { try { return JSON.parse(rawResult) } catch { return null } })()
          : rawResult
        if (!result || !(result.canonicalResume || result.analysis || result.success === true)) {
          const incompleteErr = new Error('Analysis returned incomplete payload.')
          incompleteErr.code = 'TRANSIENT_SERVER_ERROR'
          incompleteErr.status = 502
          throw incompleteErr
        }
      } catch (err) {
        clearTimeout(safetyKickTimeout)
        if (progressTimerRef.current) {
          clearInterval(progressTimerRef.current)
          progressTimerRef.current = null
        }
        setUploadProgress(0)
        if (err.name === 'CanceledError' || err.name === 'AbortError') return
        const status = Number(err.response?.status || err.status || 0)
        const isTimeout = err.code === 'TIMEOUT' || err.code === 'ECONNABORTED' || /timeout/i.test(String(err.message || ''))
        const isNetwork = err.code === 'NETWORK_ERROR' || err.code === 'ERR_NETWORK' || (!err.response && !status && !isTimeout)
        const isTransient = isTimeout || isNetwork || status >= 500 || status === 429
        const resolvedCode = err.response?.data?.code || (isTimeout ? 'TIMEOUT' : isNetwork ? 'NETWORK_ERROR' : isTransient ? 'TRANSIENT_SERVER_ERROR' : 'NOT_A_RESUME')
        const uploadState = isTimeout ? 'error_timeout' : isNetwork ? 'error_network' : isTransient ? 'error_timeout' : 'error_invalid'
        console.warn('[FileUpload] upload_outcome', {
          step: 'parse_deterministic',
          status,
          timeoutMs: 35000,
          elapsedMs: Date.now() - uploadStartMs,
          respBytes: 0,
          state: uploadState,
          errCode: resolvedCode,
        })
        const friendlyMsg = isTimeout
          ? 'The server took longer than 35 seconds to read this file. Your file looks fine — please retry in a moment.'
          : isNetwork
          ? 'Connection interrupted while uploading. Please check your internet and retry.'
          : isTransient
          ? 'Our server is briefly busy. Your file looks fine — please wait a second and try again.'
          : (err.response?.data?.message || err.message || getFriendlyErrorMessage(err, 'Could not read this resume file.'))
        setFileError(friendlyMsg)
        setResumeAnalysis({
          status: 'error',
          uploadState,
          filename: file.name,
          error: friendlyMsg,
          code: resolvedCode,
          data: null,
        })
        if (!isTransient) {
          useAppStore.getState().setBulkFormData({
            name: '',
            fullName: '',
            email: '',
            location: '',
            linkedin: '',
            linkedinData: null,
            targetRole: '',
            phone: '',
          })
        }
        showToast(friendlyMsg, 'error')
        return
      }

      // HTTP 200 valid payload — commit parsed state ONCE (never revert to error if post-processing throws!)
      clearTimeout(safetyKickTimeout)
      if (progressTimerRef.current) {
        clearInterval(progressTimerRef.current)
        progressTimerRef.current = null
      }
      setFileError('')
      setUploadProgress(100)
      setResumeAnalysis({
        status: 'completed',
        uploadState: 'parsed',
        filename: file.name,
        error: null,
        code: null,
        data: result,
      })
      console.info('[FileUpload] upload_outcome', {
        step: 'parse_deterministic',
        status: 200,
        timeoutMs: 35000,
        elapsedMs: Date.now() - uploadStartMs,
        state: 'parsed',
      })

      try {
        if (!hasConfettiFiredRef.current) {
          hasConfettiFiredRef.current = true
          confettiRef.current?.fire({
            particleCount: 65,
            spread: 70,
            origin: { y: 0.6 },
          })
        }
      } catch (_cErr) {}

      showToast('✓ Resume uploaded.\nWe check your numbers and compare your resume with up to 100 real job posts.', 'success')

      // Isolated post-200 hydration — a minor field-format quirk can NEVER trigger an upload error banner
      try {
        const isCustomLocked = useAppStore.getState().customTargetRoleLocked === true
        const detectedLinkedin = normalizeLinkedInUrl(
          result.canonicalResume?.candidate?.linkedin ||
          result.canonicalResume?.linkedin ||
          result.analysis?.candidateSnapshot?.linkedinUrl ||
          fastLinkedIn ||
          ''
        )
        const detectedName =
          result.canonicalResume?.candidate?.name ||
          result.analysis?.candidateSnapshot?.name ||
          ''
        const detectedEmail =
          result.canonicalResume?.candidate?.email ||
          result.canonicalResume?.candidate?.contact?.email ||
          result.canonicalResume?.email ||
          result.analysis?.candidateSnapshot?.email ||
          ''
        const mostRecentRole =
          result.canonicalResume?.experiences?.[0]?.role ||
          result.canonicalResume?.experience?.[0]?.role ||
          result.analysis?.candidateSnapshot?.presentRole ||
          result.analysis?.candidateSnapshot?.targetRole ||
          result.canonicalResume?.candidate?.targetRole ||
          ''

        const bulkUpdates = {}
        if (detectedLinkedin) {
          bulkUpdates.linkedin = detectedLinkedin
        } else {
          bulkUpdates.linkedin = ''
          bulkUpdates.linkedinData = null
        }
        bulkUpdates.name = typeof detectedName === 'string' ? detectedName : ''
        bulkUpdates.fullName = typeof detectedName === 'string' ? detectedName : ''
        bulkUpdates.email = typeof detectedEmail === 'string' ? detectedEmail : ''
        if (!isCustomLocked || !formData.targetRole) {
          bulkUpdates.targetRole = typeof mostRecentRole === 'string' ? mostRecentRole : ''
        }

        const rawPhone =
          result.canonicalResume?.candidate?.phone ||
          result.canonicalResume?.candidate?.contact?.phone ||
          result.canonicalResume?.phone ||
          result.analysis?.candidateSnapshot?.phone ||
          ''
        const safePhoneStr = typeof rawPhone === 'string' ? rawPhone.trim() : String(rawPhone ?? '').trim()
        const cleanDigits = safePhoneStr.replace(/\D/g, '')
        if (
          safePhoneStr &&
          safePhoneStr !== 'N/A' &&
          cleanDigits.length >= 10 &&
          cleanDigits.length <= 15 &&
          !/^(?:19|20)\d{2}\s*[-–—]\s*(?:19|20)\d{2}$/.test(safePhoneStr)
        ) {
          bulkUpdates.phone = safePhoneStr
        } else if (fastPhone) {
          bulkUpdates.phone = fastPhone
        } else {
          bulkUpdates.phone = ''
        }

        const detectedLocation =
          result.canonicalResume?.candidate?.location ||
          result.canonicalResume?.location ||
          result.analysis?.candidateSnapshot?.location ||
          ''
        bulkUpdates.location = typeof detectedLocation === 'string' ? detectedLocation : ''

        if (Object.keys(bulkUpdates).length > 0) {
          useAppStore.getState().setBulkFormData(bulkUpdates)
        }

        trackAnalytics({
          currentPhase: 'assessment',
          currentStep: '1',
          abandonedDraft: {
            resumeFilename: file.name,
            name: bulkUpdates.name,
            email: bulkUpdates.email,
            phone: bulkUpdates.phone,
            linkedin: detectedLinkedin || '',
            targetRole: bulkUpdates.targetRole || '',
          },
        })

        sessionStorage.setItem(
          'craftureResumeReport',
          JSON.stringify({
            analysis: result.analysis,
            meta: {
              filename: file.name,
              analyzedAt: new Date().toISOString(),
              marketContext: result.marketContext || null,
              canonicalResume: result.canonicalResume || null,
            },
          })
        )
      } catch (hydrateErr) {
        console.warn('[FileUpload] non-fatal post-200 hydration warning:', hydrateErr?.message || hydrateErr)
      }
    },
    [formData, setResumeAnalysis]
  )

  const validateAndSet = useCallback(
    async (file) => {
      if (!file) return
      const maxBytes = (step?.maxSizeMB || 5) * 1024 * 1024
      if (file.size > maxBytes) {
        const msg = `File too large. Maximum size is ${step?.maxSizeMB || 5}MB.`
        setFileError(msg)
        showToast(msg, 'error')
        return
      }

      const lowerName = file.name.toLowerCase()
      const isAllowedExt =
        lowerName.endsWith('.pdf') ||
        lowerName.endsWith('.docx') ||
        lowerName.endsWith('.doc')

      if (!isAllowedExt) {
        const msg = 'Please upload your resume as a PDF, DOC, or DOCX file. Other file types are not allowed.'
        setFileError(msg)
        showToast(msg, 'error')
        return
      }

      setFileError('')
      // New upload = new candidate: questionnaire answers, funnel,
      // problem statement, gate email, verified user aur purana
      // report sab saaf (pehle sirf identity fields saaf hote the,
      // answers pre-selected reh jate the). Iske baad sirf is resume
      // se extract hue fields prefill honge.
      useAppStore.getState().startNewCandidateSession()
      onChange(file)
      useAppStore.getState().setResumeFile(file)
      if (typeof window !== 'undefined') {
        window.__uploadedResumeFile = file
      }
      useAppStore.getState().setResumeAnalysis({
        status: 'idle',
        data: null,
        error: null,
        filename: file.name,
      })

      // 2. Client-side instant scan for LinkedIn URL & Phone
      let fastLinkedIn = ''
      let fastPhone = ''
      try {
        const fastInfo = await fastScanResumeFile(file)
        if (fastInfo.linkedin) {
          // Prefill only — do NOT trigger Apify scrape until candidate confirms LinkedIn step.
          fastLinkedIn = fastInfo.linkedin
          useAppStore.getState().setFormData('linkedin', fastLinkedIn)
        }
        if (fastInfo.phone) {
          fastPhone = fastInfo.phone
          useAppStore.getState().setFormData('phone', fastPhone)
        }
      } catch (scanErr) {
        console.warn('[FileUpload] Fast client scan error:', scanErr.message)
      }

      startBackgroundAnalysis(file, fastLinkedIn, fastPhone)
    },
    [step, onChange, startBackgroundAnalysis]
  )

  const handleDrop = (e) => {
    e.preventDefault()
    setDragOver(false)
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      validateAndSet(e.dataTransfer.files[0])
    }
  }

  const handleInput = (e) => {
    if (e.target.files && e.target.files[0]) {
      validateAndSet(e.target.files[0])
    }
  }

  const storeFile = useAppStore((s) => s.resumeFile)

  // Refresh/go-back: file restored hai par analysis idle hai to pehle
  // sessionStorage cache se rehydrate, cache na ho to deterministic
  // parse dobara chalao (0 LLM) — Next grey atka nahi rahega.
  const rehydrateTriedRef = useRef(false)
  useEffect(() => {
    if (rehydrateTriedRef.current) return
    const state = useAppStore.getState()
    const file = state.resumeFile instanceof File ? state.resumeFile : null
    if (!file || state.resumeAnalysis?.status === 'completed' || state.resumeAnalysis?.status === 'analyzing') return
    rehydrateTriedRef.current = true
    try {
      const cached = sessionStorage.getItem('craftureResumeReport')
      if (cached) {
        const parsed = JSON.parse(cached)
        if ((parsed?.analysis || parsed?.meta?.canonicalResume)
          && (!parsed?.meta?.filename || parsed.meta.filename === file.name)) {
          setResumeAnalysis({
            status: 'completed',
            filename: file.name,
            error: null,
            data: {
              analysis: parsed.analysis,
              canonicalResume: parsed.meta?.canonicalResume,
              marketContext: parsed.meta?.marketContext,
            },
          })
          setUploadProgress(100)
          return
        }
      }
    } catch (_e) {}
    startBackgroundAnalysis(file)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeFile])
  const effectiveFile = value instanceof File ? value : (storeFile instanceof File ? storeFile : null)
  const hasFile = Boolean(effectiveFile || (value && typeof value === 'object' && value.name))
  const fileName = effectiveFile?.name || value?.name || ''
  const fileSize = effectiveFile?.size || value?.size || 0
  const lowerFileName = fileName.toLowerCase()
  const isDocx = lowerFileName.endsWith('.docx') || lowerFileName.endsWith('.doc')

  const isAnalyzing = resumeAnalysis?.status === 'analyzing'
  const isError = !isAnalyzing && Boolean(fileError || (resumeAnalysis?.status === 'error' && resumeAnalysis?.error))
  const stageText = getStageText(uploadProgress)
  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - Math.min(100, Math.max(0, uploadProgress)) / 100)

  return (
    <div className="space-y-3">
      <Confetti ref={confettiRef} />
      <label
        htmlFor={`file-input-${step?.id || 'resume'}`}
        className={`file-drop relative overflow-hidden block ${dragOver ? 'drag-over' : ''} ${
          isAnalyzing
            ? 'border-solid border-[#15803D]/60 dark:border-emerald-500/50 bg-emerald-50/20 dark:bg-[#0B1711]'
            : hasFile && !isError
            ? 'uploaded'
            : ''
        } ${isError ? 'border-red-500/50 bg-red-500/5' : ''}`}
        onDragOver={(e) => {
          e.preventDefault()
          if (!isAnalyzing) setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        style={{ cursor: isAnalyzing ? 'default' : 'pointer' }}
      >
        {(dragOver || isAnalyzing) && (
          <BorderBeam size={160} duration={isAnalyzing ? 3 : 5} colorFrom="#22C55E" colorTo="#15803D" />
        )}
        <input
          id={`file-input-${step?.id || 'resume'}`}
          type="file"
          accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          onChange={handleInput}
          disabled={isAnalyzing}
          className="sr-only"
        />

        <AnimatePresence mode="wait">
          {isAnalyzing ? (
            <motion.div
              key="analyzing"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className="flex flex-col items-center justify-center gap-3 py-1"
            >
              {/* Centered Forest Green Progress Ring */}
              <div className="relative w-28 h-28 sm:w-32 sm:h-32 flex items-center justify-center shrink-0">
                <svg viewBox="0 0 108 108" className="w-28 h-28 sm:w-32 sm:h-32 -rotate-90">
                  <circle
                    cx="54"
                    cy="54"
                    r={RING_RADIUS}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="7"
                    className="text-slate-200/90 dark:text-[#102118]"
                  />
                  <circle
                    cx="54"
                    cy="54"
                    r={RING_RADIUS}
                    fill="none"
                    stroke="#15803D"
                    strokeWidth="7"
                    strokeLinecap="round"
                    strokeDasharray={RING_CIRCUMFERENCE}
                    strokeDashoffset={strokeDashoffset}
                    style={{ transition: 'stroke-dashoffset 280ms cubic-bezier(0.22, 1, 0.36, 1)' }}
                    className="dark:stroke-emerald-400"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-[#F0FDF4] tracking-tight">
                    {uploadProgress}%
                  </span>
                </div>
              </div>

              {/* Stage Description & File Info */}
              <div className="text-center space-y-1.5 px-4 w-full max-w-xs sm:max-w-sm">
                <p className="font-semibold text-xs sm:text-sm text-[#15803D] dark:text-emerald-400 flex items-center justify-center gap-1.5 min-h-[20px]">
                  {uploadProgress === 100 ? (
                    <CheckCircle size={16} weight="fill" className="text-[#15803D] dark:text-emerald-400 shrink-0" />
                  ) : (
                    <Sparkle size={15} weight="fill" className="animate-spin text-[#15803D] dark:text-emerald-400 shrink-0" />
                  )}
                  <span className="truncate">{stageText}</span>
                </p>
                <p className="text-xs text-[var(--text-muted)] dark:text-[#94B4A2] font-medium truncate">
                  {fileName} {fileSize > 0 ? `· ${(fileSize / 1024 / 1024).toFixed(2)} MB` : ''}
                </p>

                {/* Crisp horizontal progress bar */}
                <div className="w-full h-1.5 bg-slate-200/80 dark:bg-[#102118] rounded-full overflow-hidden border border-slate-200/60 dark:border-[#1B3326] mt-2.5">
                  <div
                    className="h-full bg-[#15803D] dark:bg-emerald-500 rounded-full transition-all duration-300 ease-out"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            </motion.div>
          ) : hasFile ? (
            <motion.div
              key="uploaded"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className="flex flex-col items-center gap-3"
            >
              <div
                className="w-14 h-14 rounded-2xl flex items-center justify-center transition-transform hover:scale-105"
                style={{
                  background: isError ? 'rgba(239,68,68,0.12)' : 'rgba(21,128,61,0.12)',
                  color: isError ? '#ef4444' : '#15803D',
                }}
              >
                {isError ? (
                  <WarningCircle size={28} weight="fill" />
                ) : isDocx ? (
                  <FileDoc size={28} weight="fill" />
                ) : (
                  <FilePdf size={28} weight="fill" />
                )}
              </div>
              <div className="text-center">
                <p
                  className="font-medium text-sm flex items-center justify-center gap-1.5"
                  style={{ color: isError ? '#ef4444' : '#15803D' }}
                >
                  {isError ? <WarningCircle size={16} weight="fill" /> : <CheckCircle size={16} weight="fill" className="text-[#15803D] dark:text-emerald-400" />}
                  <span className="font-semibold text-slate-900 dark:text-[#F0FDF4]">{fileName}</span>
                </p>
                <p className="text-xs mt-1 text-[var(--text-muted)] dark:text-[#94B4A2]">
                  {isError
                    ? (resumeAnalysis?.code === 'TIMEOUT' || resumeAnalysis?.code === 'TRANSIENT_SERVER_ERROR'
                        ? 'Server busy · Click or drop to retry'
                        : resumeAnalysis?.code === 'NETWORK_ERROR'
                        ? 'Connection interrupted · Click or drop to retry'
                        : resumeAnalysis?.code === 'SCANNED_OR_EMPTY_FILE'
                        ? 'No readable text found · Click or drop to replace'
                        : 'Invalid document · Click or drop to replace')
                    : `${(fileSize / 1024 / 1024).toFixed(2)} MB · Click or drop to replace`}
                </p>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center gap-3"
            >
              <div
                className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105"
                style={{
                  background: 'var(--surface-strong)',
                  color: 'var(--primary)',
                  border: '1.5px solid var(--border-default)',
                }}
              >
                <UploadSimple size={28} />
              </div>
              <div className="text-center">
                <p className="font-medium text-sm text-[var(--text-primary)]">
                  Drop your resume (PDF, DOC or DOCX), or{' '}
                  <span style={{ color: 'var(--primary)' }} className="underline font-semibold">
                    browse
                  </span>
                </p>
                <p className="text-xs mt-1 text-[var(--text-muted)]">Max 5MB · Text-based PDF or Word docx preferred</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </label>

      {/* Real-time background analysis indicator */}
      {hasFile && isAnalyzing && !isError && (
        <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-800 dark:text-emerald-300 animate-pulse">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkle size={14} weight="fill" className="animate-spin shrink-0 text-[#15803D] dark:text-emerald-400" />
            <span className="truncate font-medium">{stageText}</span>
          </div>
          <span className="text-xs font-mono font-bold tabular-nums shrink-0 ml-2 text-[#15803D] dark:text-emerald-400">
            {uploadProgress}%
          </span>
        </div>
      )}

      {/* Prominent WCAG AA Inline Error Alert Banner */}
      {isError && (
        <motion.div
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          role="alert"
          aria-live="assertive"
          className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-xs leading-relaxed"
        >
          <WarningCircle size={18} weight="fill" className="shrink-0 text-red-500 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold text-red-700 dark:text-red-300">
              {resumeAnalysis?.code === 'SCANNED_OR_EMPTY_FILE'
                ? 'Scanned or Empty Document'
                : resumeAnalysis?.code === 'TIMEOUT'
                ? 'Upload Timed Out — Please Retry'
                : resumeAnalysis?.code === 'NETWORK_ERROR'
                ? 'Connection Interrupted — Please Retry'
                : resumeAnalysis?.code === 'TRANSIENT_SERVER_ERROR'
                ? 'Temporary Upload Issue — Please Retry'
                : 'Invalid Resume Document'}
            </p>
            <p className="mt-0.5 text-red-600 dark:text-red-400">
              {fileError || resumeAnalysis?.error || error}
            </p>
          </div>
        </motion.div>
      )}
    </div>
  )
}
