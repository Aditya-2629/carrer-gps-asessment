import React from 'react'
import { Buffer } from 'buffer'
if (typeof globalThis !== 'undefined' && !globalThis.Buffer) {
  globalThis.Buffer = Buffer
}
import useAppStore, { showToast } from '../store/useAppStore'
import { getFriendlyErrorMessage } from './errorMessages'

/**
 * downloadFullReport.js
 * Generates a clean, vector-rendered A4 PDF directly using @react-pdf/renderer
 * without triggering browser print preview or freezing the main thread.
 */

let isCurrentlyGenerating = false

async function resolveSafeImageDataUri(url, size = 96) {
  if (!url || typeof url !== 'string') return null
  if (/^data:image\/(png|jpeg|jpg);base64,/i.test(url)) return url
  if (!/^https?:\/\//i.test(url)) return null
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 2500)
    const res = await fetch(url, { mode: 'cors', signal: controller.signal })
    clearTimeout(timer)
    if (!res.ok) return null
    const blob = await res.blob()
    const bitmap = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(bitmap, 0, 0, size, size)
    return canvas.toDataURL('image/png')
  } catch (assetErr) {
    console.warn('[PDF] Skipping unreachable/CORS-blocked image asset:', url, assetErr?.message || assetErr)
    return null
  }
}

export async function downloadFullVisualReport(
  reportDataOrName,
  candidateNameParam,
  { isTeaserLocked = false } = {}
) {
  if (typeof window === 'undefined') return false
  if (isCurrentlyGenerating) return false

  isCurrentlyGenerating = true

  try {
    let reportData = {}
    let candidateName = 'Candidate'

    if (typeof reportDataOrName === 'object' && reportDataOrName !== null) {
      reportData = reportDataOrName
      candidateName =
        candidateNameParam ||
        reportData?.resume_agent?.candidateSnapshot?.name ||
        reportData?.resume_json?.candidate?.name ||
        reportData?.resume_json?.candidate_name ||
        reportData?.user_answers?.name ||
        'Candidate'
    } else if (typeof reportDataOrName === 'string') {
      candidateName = reportDataOrName
      try {
        reportData = useAppStore.getState()?.reportData || {}
      } catch (_e) {}
    }

    const safeName = String(candidateName || 'Candidate')
      .trim()
      .replace(/\s+/g, '_')
      .replace(/[^a-zA-Z0-9_-]/g, '')
    const fileName = `Career_GPS_Report_${safeName || 'Candidate'}.pdf`

    // Dynamically load @react-pdf/renderer, CareerReportPdf, and the single-source-of-truth redactor
    // Retry once if Vite dev server returns 504 (Outdated Optimize Dep) / chunk fetch mismatch.
    const loadPdfModules = () =>
      Promise.all([
        import('@react-pdf/renderer'),
        import('../components/pdf/CareerReportPdf.jsx'),
        import('../../backend/utils/teaserRedactor.js'),
      ])

    let pdf, CareerReportPdf, redactReportForTeaser
    try {
      ;[{ pdf }, { default: CareerReportPdf }, { redactReportForTeaser }] = await loadPdfModules()
    } catch (firstChunkErr) {
      const msg = String(firstChunkErr?.message || '')
      if (/dynamically imported module|outdated optimize dep|504|loading chunk|failed to fetch/i.test(msg)) {
        await new Promise((r) => setTimeout(r, 350))
        try {
          ;[{ pdf }, { default: CareerReportPdf }, { redactReportForTeaser }] = await loadPdfModules()
        } catch (retryErr) {
          const tagged = new Error(`PDF engine failed to load: ${retryErr?.message || 'module load error'}`)
          tagged.isLocalPdfError = true
          tagged.cause = retryErr
          throw tagged
        }
      } else {
        const tagged = new Error(`PDF engine failed to load: ${msg || 'module load error'}`)
        tagged.isLocalPdfError = true
        tagged.cause = firstChunkErr
        throw tagged
      }
    }

    // Single-pass redaction: if already server-redacted (__teaserRedacted === true), use as-is;
    // otherwise if isTeaserLocked is true, redact ONCE here.
    const baseReportData = reportData?.__teaserRedacted === true
      ? reportData
      : isTeaserLocked
      ? redactReportForTeaser(reportData, { teaserModeEnabled: true, reportUnlocked: false })
      : reportData

    const rawAvatarUrl =
      baseReportData?.linkedin_agent?.profilePic ||
      baseReportData?.linkedin_agent?.avatarUrl ||
      baseReportData?.linkedinActivityData?.profilePic ||
      baseReportData?.linkedinActivityData?.avatarUrl ||
      baseReportData?.linkedin_activity_data?.profilePic ||
      baseReportData?.linkedin_activity_data?.avatarUrl ||
      null
    const resolvedLinkedinPhotoDataUri = await resolveSafeImageDataUri(rawAvatarUrl, 96)

    // Pre-resolve any remote socialLinksConfig customLogoUrl so unreachable/CORS assets never fail pdf().toBlob()
    let safeSocialLinksConfig = baseReportData?.socialLinksConfig || null
    if (Array.isArray(safeSocialLinksConfig)) {
      safeSocialLinksConfig = await Promise.all(
        safeSocialLinksConfig.map(async (item) => {
          if (!item || typeof item !== 'object' || !item.customLogoUrl) return item
          const resolvedLogo = await resolveSafeImageDataUri(item.customLogoUrl, 48)
          return { ...item, customLogoUrl: resolvedLogo || null }
        })
      )
    }

    const finalReportData = {
      ...baseReportData,
      ...(resolvedLinkedinPhotoDataUri ? { resolvedLinkedinPhotoDataUri } : {}),
      ...(safeSocialLinksConfig ? { socialLinksConfig: safeSocialLinksConfig } : {}),
    }

    const element = React.createElement(CareerReportPdf, { reportData: finalReportData })
    let blob
    try {
      blob = await pdf(element).toBlob()
    } catch (pdfErr) {
      console.error('[downloadFullReport] @react-pdf/renderer toBlob failed:', pdfErr)
      const wrapped = new Error(
        /failed to fetch|network/i.test(pdfErr?.message || '')
          ? `PDF asset fetch failed while rendering report (${pdfErr.message}).`
          : (pdfErr?.message || 'Failed to generate Career GPS PDF.')
      )
      wrapped.isLocalPdfError = true
      wrapped.cause = pdfErr
      throw wrapped
    }

    // Trigger instant browser download
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)

    setTimeout(() => {
      URL.revokeObjectURL(url)
    }, 15000)

    showToast('Career GPS Report downloaded successfully!', 'success')
    return true
  } catch (err) {
    console.error('[downloadFullReport] PDF generation failed:', err)
    const errMsg = String(err?.message || '')
    const isLocalPdfOrChunk =
      Boolean(err?.isLocalPdfError) ||
      /failed to fetch|dynamically imported module|loading chunk|pdf|asset|react-pdf/i.test(errMsg)
    const friendly = isLocalPdfOrChunk
      ? (errMsg || 'Failed to generate Career GPS PDF.')
      : getFriendlyErrorMessage(err, 'Failed to generate Career GPS PDF.')
    showToast(friendly, 'error')
    return false
  } finally {
    isCurrentlyGenerating = false
  }
}

export default downloadFullVisualReport
