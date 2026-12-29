import { useState, useEffect, useRef } from 'react'
import { getApiBaseUrl } from '../../lib/apiBase.js'
import { AnimatePresence, motion } from 'framer-motion'
import {
  MessageSquarePlus,
  Bug,
  Sparkles,
  MessageCircle,
  X,
  ImagePlus,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Send,
} from 'lucide-react'
import useAppStore from '../../store/useAppStore'

const FEEDBACK_ENDPOINT = `${getApiBaseUrl()}/feedback/widget`
const MAX_IMAGES = 4

const TYPES = [
  {
    id: 'bug',
    label: 'Bug',
    icon: Bug,
    placeholder: 'What broke or looked off? Mention the step or button if possible...',
  },
  {
    id: 'feature',
    label: 'Feature',
    icon: Sparkles,
    placeholder: 'What feature or improvement would make Career GPS more useful?',
  },
  {
    id: 'feedback',
    label: 'Feedback',
    icon: MessageCircle,
    placeholder: 'Share your thoughts, experience, or anything confusing...',
  },
]

function compressImageToDataUrl(file, maxDim = 1280, quality = 0.78) {
  // Round34: pehle file size/dimension dono unbounded the — badi photo
  // ya decompression-bomb image candidate phone par FileReader+decode
  // mein freeze kar sakti thi. Asal screenshot kuch MB ke andar hota hai.
  if (!file || file.size > 12 * 1024 * 1024) return Promise.reject(new Error('Image too large'))
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Failed to read image'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('Invalid image file'))
      img.onload = () => {
        if (!img.width || !img.height || img.width > 8192 || img.height > 8192 || img.width * img.height > 40 * 1000 * 1000) {
          reject(new Error('Image dimensions too large'))
          return
        }
        let { width, height } = img
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height)
          width = Math.round(width * ratio)
          height = Math.round(height * ratio)
        }
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, width, height)
        resolve(canvas.toDataURL('image/jpeg', quality))
      }
      img.src = reader.result
    }
    reader.readAsDataURL(file)
  })
}

export default function FeedbackWidget({ appName = 'Career GPS', version = '1.0.0' }) {
  // Prefill verified report email (OTP wala), resume se extract hua
  // email nahi — dono alag ho sakte hain (test/report email vs resume
  // email, Alekya test 28 Dec). Verified na ho to hi resume email.
  const verifiedEmail = useAppStore((s) => s.email || '')
  const resumeEmail = useAppStore((s) => s.formData?.email || '')
  const storeEmail = verifiedEmail || resumeEmail
  const [open, setOpen] = useState(false)
  const [type, setType] = useState('bug')
  const [message, setMessage] = useState('')
  const [contactEmail, setContactEmail] = useState('')
  const [images, setImages] = useState([])
  const [isDragging, setIsDragging] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const fileInputRef = useRef(null)

  const lastPrefillRef = useRef('')
  useEffect(() => {
    // Field khaali ho ya pichhla prefill hi pada ho to current verified
    // email lagao; user ne khud type kiya ho to kabhi overwrite nahi.
    if (open && storeEmail && (!contactEmail || contactEmail === lastPrefillRef.current)) {
      lastPrefillRef.current = storeEmail
      if (contactEmail !== storeEmail) setContactEmail(storeEmail)
    }
  }, [open, storeEmail, contactEmail])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) setOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, submitting])

  const handleFiles = async (fileList) => {
    const validFiles = Array.from(fileList || []).filter((f) => f.type?.startsWith('image/'))
    if (!validFiles.length) return

    const remaining = MAX_IMAGES - images.length
    if (remaining <= 0) {
      setError(`You can attach up to ${MAX_IMAGES} screenshots.`)
      return
    }

    setError('')
    try {
      const compressed = await Promise.all(
        validFiles.slice(0, remaining).map((file) => compressImageToDataUrl(file))
      )
      setImages((prev) => [...prev, ...compressed].slice(0, MAX_IMAGES))
    } catch {
      setError('Could not process one of the selected images.')
    }
  }

  const handlePaste = (e) => {
    const items = e.clipboardData?.items
    if (!items) return
    const pastedImages = []
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile()
        if (file) pastedImages.push(file)
      }
    }
    if (pastedImages.length) {
      e.preventDefault()
      handleFiles(pastedImages)
    }
  }

  const resetAndClose = () => {
    setOpen(false)
    setTimeout(() => {
      setSubmitted(false)
      setError('')
    }, 200)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!message.trim() || submitting) return

    setSubmitting(true)
    setError('')

    try {
      const payload = {
        app: appName,
        type,
        message: message.trim(),
        pageUrl: (window.location.origin + window.location.pathname).replace(/\/report\/[^/]+/g, '/report/:id'), // Round25: pathname report-id bhi vault nahi
        ...(version ? { version } : {}),
        ...(contactEmail.trim() ? { contactEmail: contactEmail.trim() } : {}),
        ...(images.length ? { images } : {}),
      }

      const res = await fetch(FEEDBACK_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      })

      if (!res.ok) {
        throw new Error(`Request failed (${res.status})`)
      }

      setSubmitted(true)
      setMessage('')
      setImages([])
      setTimeout(() => {
        resetAndClose()
      }, 1600)
    } catch {
      setError('Could not send feedback right now. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const activeType = TYPES.find((t) => t.id === type) || TYPES[0]

  return (
    <>
      {/* Global Floating Trigger */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Send feedback or report a bug"
        data-floating="feedback" className="fixed bottom-[calc(0.5rem+env(safe-area-inset-bottom))] left-2.5 right-auto lg:left-auto lg:bottom-5 lg:right-5 z-[9990] inline-flex min-h-[34px] lg:min-h-0 items-center gap-1.5 lg:gap-2 rounded-full border border-[var(--border-default)] bg-[var(--surface-card)]/90 lg:bg-[var(--surface-card)]/95 px-2 py-1.5 lg:px-3.5 lg:py-2.5 text-[11px] lg:text-xs font-semibold text-[var(--text-primary)] shadow-md lg:shadow-lg backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-[var(--primary)] hover:shadow-xl active:scale-95 cursor-pointer"
      >
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--primary-light)] text-[var(--primary)]">
          <MessageSquarePlus className="h-3.5 w-3.5" />
        </span>
        {/* Below 1024px icon-only compact pill so report text is never covered */}
        <span className="hidden lg:inline">Feedback</span>
      </button>

      {/* Feedback Modal */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => !submitting && resetAndClose()}
            className="fixed inset-0 z-[9995] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              onPaste={handlePaste}
              role="dialog"
              aria-modal="true"
              aria-labelledby="feedback-modal-title"
              className="w-full max-w-md overflow-hidden rounded-2xl border border-[var(--border-default)] bg-[var(--surface-card)] text-[var(--text-primary)] shadow-2xl"
            >
              {/* Header */}
              <div className="flex items-center justify-between border-b border-[var(--border-default)] px-5 py-4">
                <div>
                  <h2 id="feedback-modal-title" className="text-sm font-bold text-[var(--text-primary)]">
                    Send Feedback
                  </h2>
                  <p className="text-[11px] text-[var(--text-subtle)]">
                    Found a bug or have an idea? Tell us directly.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => !submitting && resetAndClose()}
                  aria-label="Close feedback modal"
                  className="rounded-lg p-1.5 text-[var(--text-subtle)] transition-colors hover:bg-[var(--surface-sunken)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {submitted ? (
                <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
                  <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600">
                    <CheckCircle2 className="h-6 w-6" />
                  </div>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    Thanks! Feedback received.
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-subtle)]">
                    We appreciate you helping improve Career GPS.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4 p-5">
                  {/* Type Tabs */}
                  <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[var(--surface-sunken)] p-1">
                    {TYPES.map((item) => {
                      const Icon = item.icon
                      const active = type === item.id
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setType(item.id)}
                          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all cursor-pointer ${
                            active
                              ? 'bg-[var(--surface-card)] text-[var(--primary)] shadow-sm'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{item.label}</span>
                        </button>
                      )
                    })}
                  </div>

                  {/* Message */}
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                      Message <span className="text-rose-500">*</span>
                    </label>
                    <textarea
                      required
                      rows={4}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder={activeType.placeholder}
                      className="w-full resize-none rounded-xl border border-[var(--border-default)] bg-[var(--surface-base)] px-3 py-2 sm:px-3.5 sm:py-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-subtle)] focus:border-[var(--primary)] focus:outline-none focus:ring-2 focus:ring-[var(--primary-ring)]"
                    />
                  </div>

                  {/* Screenshots (File, Drag & Drop, or Ctrl+V Paste) */}
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="text-xs font-semibold text-[var(--text-secondary)]">
                        Screenshots <span className="font-normal text-[var(--text-subtle)]">(optional, paste or upload)</span>
                      </label>
                      <span className="text-[11px] text-[var(--text-subtle)]">
                        {images.length}/{MAX_IMAGES}
                      </span>
                    </div>

                    {images.length < MAX_IMAGES && (
                      <div
                        onDragOver={(e) => {
                          e.preventDefault()
                          setIsDragging(true)
                        }}
                        onDragLeave={() => setIsDragging(false)}
                        onDrop={(e) => {
                          e.preventDefault()
                          setIsDragging(false)
                          handleFiles(e.dataTransfer.files)
                        }}
                        onClick={() => fileInputRef.current?.click()}
                        className={`flex items-center justify-center gap-2 rounded-xl border border-dashed px-3 py-3 text-xs transition-colors cursor-pointer ${
                          isDragging
                            ? 'border-[var(--primary)] bg-[var(--primary-light)] text-[var(--primary)]'
                            : 'border-[var(--border-default)] bg-[var(--surface-base)] text-[var(--text-subtle)] hover:border-[var(--primary)]'
                        }`}
                      >
                        <ImagePlus className="h-4 w-4 shrink-0" />
                        <span>Click to attach, drop, or paste (Ctrl+V)</span>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          multiple
                          className="hidden"
                          onChange={(e) => {
                            handleFiles(e.target.files)
                            e.target.value = ''
                          }}
                        />
                      </div>
                    )}

                    {images.length > 0 && (
                      <div className="mt-2.5 grid grid-cols-4 gap-2">
                        {images.map((src, idx) => (
                          <div
                            key={idx}
                            className="group relative aspect-square overflow-hidden rounded-lg border border-[var(--border-default)] bg-[var(--surface-sunken)]"
                          >
                            <img
                              src={src}
                              alt={`Screenshot ${idx + 1}`}
                              className="h-full w-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                              aria-label={`Remove screenshot ${idx + 1}`}
                              className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900/80 text-white opacity-90 transition hover:bg-rose-600 cursor-pointer"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Contact Email */}
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                      Email <span className="font-normal text-[var(--text-subtle)]">(optional, if you want a reply)</span>
                    </label>
                    <input
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-base)] px-3.5 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-subtle)] focus:border-[var(--primary)] focus:outline-none focus:ring-2 focus:ring-[var(--primary-ring)]"
                    />
                  </div>

                  {error && (
                    <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600">
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}

                  {/* Footer */}
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[10px] text-[var(--text-subtle)]">
                      Current page URL attached automatically
                    </span>
                    <button
                      type="submit"
                      disabled={submitting || !message.trim()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:bg-[var(--primary-hover)] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Sending...</span>
                        </>
                      ) : (
                        <>
                          <Send className="h-3.5 w-3.5" />
                          <span>Send</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
