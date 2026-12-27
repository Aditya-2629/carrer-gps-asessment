import React, { useEffect } from 'react'
import { Check, AlertCircle, AlertTriangle, Info, X } from 'lucide-react'
import useAppStore from '../../store/useAppStore'

// Crafture toast: clean white card, Crafture green accent, dark readable text.
// Positioned top-center so it never covers the Next button, mascot or Feedback.
const TYPE_CONFIGS = {
  success: {
    icon: Check,
    iconBg: '#15803D',
    borderColor: 'rgba(21, 128, 61, 0.35)',
    accentColor: '#15803D',
  },
  error: {
    icon: AlertCircle,
    iconBg: '#DC2626',
    borderColor: 'rgba(220, 38, 38, 0.35)',
    accentColor: '#DC2626',
  },
  warning: {
    icon: AlertTriangle,
    iconBg: '#D97706',
    borderColor: 'rgba(217, 119, 6, 0.35)',
    accentColor: '#D97706',
  },
  info: {
    icon: Info,
    iconBg: '#15803D',
    borderColor: 'rgba(21, 128, 61, 0.35)',
    accentColor: '#15803D',
  },
}

function ToastCard({ message, type = 'success', onClose, dataToast }) {
  const config = TYPE_CONFIGS[type] || TYPE_CONFIGS.info
  const IconComponent = config.icon
  const lines = String(message || '').replace(/^✓\s*/, '').split('\n').filter(Boolean)

  return (
    <div
      role="alert"
      aria-live="assertive"
      data-toast={dataToast}
      className="fixed top-3 left-3 right-3 sm:top-5 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-[min(26rem,calc(100vw-2rem))] z-[9999] flex items-start gap-3 rounded-2xl bg-white px-4 py-3.5 shadow-[0_16px_40px_-12px_rgba(21,128,61,0.35)] border transition-all animate-in fade-in slide-in-from-top-4 duration-200"
      style={{ borderColor: config.borderColor, borderLeft: `4px solid ${config.accentColor}` }}
    >
      <span
        className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white"
        style={{ backgroundColor: config.iconBg }}
      >
        <IconComponent className="h-3.5 w-3.5" strokeWidth={3} />
      </span>
      <span className="flex-1 min-w-0">
        {lines.map((line, i) => (
          <span
            key={i}
            className={
              i === 0
                ? 'block text-[13px] font-semibold leading-snug text-slate-900'
                : 'mt-0.5 block text-xs font-medium leading-snug text-slate-600'
            }
          >
            {line}
          </span>
        ))}
      </span>
      <button
        type="button"
        onClick={onClose}
        className="ml-1 shrink-0 rounded-full p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
        aria-label="Close notification"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}

export function GlobalToast() {
  const toast = useAppStore((s) => s.toast)
  const clearToast = useAppStore((s) => s.clearToast)

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => {
      clearToast()
    }, 4000)
    return () => clearTimeout(timer)
  }, [toast?.id, clearToast])

  if (!toast) return null

  return <ToastCard message={toast.message} type={toast.type} onClose={clearToast} dataToast="global" />
}

export default function Toast({ message, onClose, type = 'success' }) {
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => onClose?.(), 3000)
    return () => clearTimeout(timer)
  }, [message, onClose])

  if (!message) return null

  return <ToastCard message={message} type={type} onClose={onClose} dataToast="local" />
}
