import React from 'react'
import { Buffer } from 'buffer'
if (typeof globalThis !== 'undefined' && !globalThis.Buffer) {
  globalThis.Buffer = Buffer
}
import useAppStore, { showToast } from '../store/useAppStore'
import { getFriendlyErrorMessage } from './errorMessages'
import { isPublicHttpsImageUrl } from './publicHttpsImageUrl.js'
// NOTE (bundle, 25 Dec): @react-pdf/renderer, CareerReportPdf and the teaser
// redactor are dynamically imported inside downloadFullVisualReport() below,
// on download click only. Static imports here dragged the ~1.2 MB pdf-vendor
// chunk into the landing page's modulepreload list.

/**
 * downloadFullReport.js
 * Generates a clean, vector-rendered A4 PDF directly using @react-pdf/renderer
 * without triggering browser print preview or freezing the main thread.
 */

let isCurrentlyGenerating = false

// Round50: candidateName object/true/array ho to PDF naam
// "Career_GPS_Report_object_Object.pdf"/"true"/"Asha,Rao" banta tha.
export function safeReportFileName(candidateName) {
  const safeName = (typeof candidateName === 'string' ? candidateName : '')
    .trim().replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_-]/g, '')
  return `Career_GPS_Report_${safeName || 'Candidate'}.pdf`
}

const MAX_IMAGE_BYTES = 2 * 1024 * 1024 // Round33: avatar/logo 2MB se bada kabhi legit nahi
export async function resolveSafeImageDataUri(url, size = 96) {
  if (!url || typeof url !== 'string') return null
  // Round33: data-URI unbounded tha — report/config mein ghusa 50MB
  // base64 seedha PDF render memory mein jaata tha.
  if (/^data:image\/(png|jpeg|jpg);base64,/i.test(url)) return url.length <= MAX_IMAGE_BYTES * 1.4 ? url : null
  if (!isPublicHttpsImageUrl(url)) return null
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 2500)
    const res = await fetch(url, { mode: 'cors', signal: controller.signal, referrerPolicy: 'no-referrer' })
    if (!res.ok) { clearTimeout(timer); return null }
    // Round33: pehle timer headers par clear + res.blob() unbounded —
    // slow/huge body candidate ke phone par memory/time khaata tha.
    // Ab poora download 2.5s budget + 2MB cap ke andar, stream se.
    const declared = Number(res.headers.get('content-length') || 0)
    if (declared > MAX_IMAGE_BYTES) { clearTimeout(timer); try { await res.body?.cancel() } catch {} return null }
    let blob
    if (res.body?.getReader) {
      const reader = res.body.getReader()
      const chunks = []
      let total = 0
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        total += value.byteLength
        if (total > MAX_IMAGE_BYTES) { clearTimeout(timer); try { await reader.cancel() } catch {} return null }
        chunks.push(value)
      }
      blob = new Blob(chunks, { type: res.headers.get('content-type') || 'image/png' })
    } else {
      blob = await res.blob()
      if (blob.size > MAX_IMAGE_BYTES) { clearTimeout(timer); return null }
    }
    clearTimeout(timer)
    const bitmap = await createImageBitmap(blob)
    // Round33: chhoti file, vishaal dimensions (decompression bomb)
    // canvas/PDF ko phula sakta tha — avatar/logo ke liye 4096 cap.
    if (bitmap.width > 4096 || bitmap.height > 4096) { bitmap.close?.(); return null }
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(bitmap, 0, 0, size, size)
    return canvas.toDataURL('image/png')
  } catch (assetErr) {
    console.warn('[PDF] Skipping unreachable/CORS-blocked image asset:', assetErr?.message || 'fetch failed')
    return null
  }
}

export async function downloadFullVisualReport(
  reportDataOrName,
  candidateNameParam,
  { isTeaserLocked = false } = {}
) {
  if (typeof window === 'undefined') return false
  if (isCurrentlyGenerating) {
    showToast('Your PDF is already being prepared. Please wait a few seconds.', 'info')
    return false
  }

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

    const fileName = safeReportFileName(candidateName)

    // Single-pass redaction: if already server-redacted (__teaserRedacted === true), use as-is;
    // otherwise if isTeaserLocked is true, redact ONCE here.
    let baseReportData = reportData
    // Defense-in-depth (27 Dec): even if the caller forgets isTeaserLocked,
    // it will redact from the report's own teaser flags — no teaser PDF leak.
    const flagsLocked = reportData?.teaserModeEnabled === true && reportData?.reportUnlocked !== true // Round79 array unlock PDF leak nahi
    if (reportData?.__teaserRedacted !== true && (isTeaserLocked || flagsLocked)) {
      const { redactReportForTeaser } = await import('../../backend/utils/teaserRedactor.js')
      baseReportData = redactReportForTeaser(reportData, { teaserModeEnabled: true, reportUnlocked: false })
    }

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

    const [{ pdf }, { default: CareerReportPdf }] = await Promise.all([
      import('@react-pdf/renderer'),
      import('../components/pdf/CareerReportPdf.jsx'),
    ])
    const element = React.createElement(CareerReportPdf, { reportData: finalReportData })
    let blob
    try {
      // Team E 28 Dec: no timeout meant a hung render froze the download
      // forever (flag never reset, every later click silently ignored).
      blob = await Promise.race([
        pdf(element).toBlob(),
        new Promise((_, reject) => setTimeout(
          () => reject(new Error('PDF generation timed out. Please tap Download again.')), 45000)),
      ])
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
      err?.isLocalPdfError === true || // Round80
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
