import React, { useEffect, useState } from 'react'
import { X, DownloadSimple, Sparkle, ArrowCounterClockwise } from '@phosphor-icons/react'

function resolveCompanyLabel(bullet, canonicalResume) {
  const direct =
    bullet?.company ||
    bullet?.employer ||
    bullet?.projectName ||
    bullet?.projectTitle
  if (direct) return direct
  const bId = String(bullet?.bulletId || '')
  const expMatch = /^(?:experience|exp)_(\d+)/i.exec(bId)
  if (expMatch) {
    const idx = Number(expMatch[1])
    const expList = canonicalResume?.experiences || canonicalResume?.experience || []
    if (expList[idx]?.company) return expList[idx].company
  }
  const projMatch = /^(?:projects|proj)_(\d+)/i.exec(bId)
  if (projMatch) {
    const idx = Number(projMatch[1])
    const projList = canonicalResume?.projects || []
    if (projList[idx]?.title || projList[idx]?.name) return projList[idx].title || projList[idx].name
  }
  return bullet?.roleTitle || 'Experience'
}

export default function StarterMetricsReviewModal({
  isOpen,
  bullets = [],
  canonicalResume = null,
  isDownloading = false,
  onClose,
  onConfirm,
}) {
  const [drafts, setDrafts] = useState({})

  useEffect(() => {
    if (!isOpen) return
    const next = {}
    for (const b of bullets) {
      if (!b?.bulletId) continue
      next[b.bulletId] = String(b.rewrittenText || b.readyToUseRewrite || b.rewritten || '').trim()
    }
    setDrafts(next)
  }, [isOpen, bullets])

  if (!isOpen) return null

  const handleConfirm = () => {
    const editedMap = {}
    for (const b of bullets) {
      if (!b?.bulletId) continue
      const origRw = String(b.rewrittenText || b.readyToUseRewrite || b.rewritten || '').trim()
      const current = String(drafts[b.bulletId] ?? origRw).trim()
      if (current && current !== origRw) {
        editedMap[b.bulletId] = current
      }
    }
    onConfirm(editedMap)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="starter-metrics-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl bg-white dark:bg-[#0B1711] border border-slate-200 dark:border-[#1B3326] shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-100 dark:border-[#1B3326]">
          <div className="space-y-1">
            <h3
              id="starter-metrics-modal-title"
              className="text-sm sm:text-base font-bold text-slate-900 dark:text-[#F0FDF4] flex items-center gap-2"
            >
              <Sparkle size={18} weight="fill" className="text-emerald-600 dark:text-emerald-400 shrink-0" />
              Review Calibrated Starter Metrics
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              We added realistic starter metrics to unquantified bullets. Confirm or tweak them to match your exact numbers before exporting your <code>.docx</code>.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isDownloading}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#102118] cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {bullets.map((b, idx) => {
            const id = b.bulletId || `metric_${idx}`
            const company = resolveCompanyLabel(b, canonicalResume)
            const origRw = String(b.rewrittenText || b.readyToUseRewrite || b.rewritten || '').trim()
            const val = drafts[id] ?? origRw
            const isModified = val.trim() !== origRw
            const metrics = Array.isArray(b.addedMetrics) ? b.addedMetrics : []

            return (
              <div
                key={id}
                className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-[#102118] border border-slate-200 dark:border-[#1B3326] space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-200/80 dark:bg-[#162C20] text-slate-800 dark:text-slate-200">
                      {company}
                    </span>
                    {metrics.map((m, mi) => (
                      <span
                        key={mi}
                        className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30"
                      >
                        +{m}
                      </span>
                    ))}
                  </div>
                  {isModified && (
                    <button
                      type="button"
                      onClick={() => setDrafts((prev) => ({ ...prev, [id]: origRw }))}
                      className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ArrowCounterClockwise size={12} />
                      Reset
                    </button>
                  )}
                </div>

                <textarea
                  rows={2}
                  value={val}
                  onChange={(e) => setDrafts((prev) => ({ ...prev, [id]: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 dark:border-[#244433] bg-white dark:bg-[#0B1711] px-3 py-2 text-xs text-slate-900 dark:text-[#F0FDF4] leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-500/40 resize-y"
                />
              </div>
            )
          })}
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-slate-100 dark:border-[#1B3326] bg-slate-50/60 dark:bg-[#0E1D15]">
          <button
            type="button"
            onClick={onClose}
            disabled={isDownloading}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-[#162C20] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isDownloading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-[#15803D] hover:bg-[#166534] text-white shadow-xs disabled:opacity-60 cursor-pointer"
          >
            <DownloadSimple size={15} weight="bold" />
            {isDownloading ? 'Generating .docx...' : 'Confirm & Download .docx'}
          </button>
        </div>
      </div>
    </div>
  )
}
