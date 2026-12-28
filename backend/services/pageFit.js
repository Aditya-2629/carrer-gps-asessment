import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { pathToFileURL } from 'node:url'
import { splitIntoSentencesSafely } from './docxResumeService.js'

const runExec = promisify(execFile)

// Semaphore limiting concurrent LibreOffice conversions to max 2
class Semaphore {
  constructor(max) {
    this.max = max
    this.current = 0
    this.queue = []
  }
  acquire(timeoutMs = 25000) {
    if (this.current < this.max) {
      this.current++
      return Promise.resolve(true)
    }
    // Round6 failure injection: unbounded queue wait meant 100
    // concurrent renders stacked behind 2 LibreOffice slots with no
    // bound (Render 1 CPU). Timeout -> caller falls back to the
    // calibrated estimate instead of hanging the request.
    // Round15: queue entries unbounded the (timeout tak har caller docx
    // buffer pakde khada tha). Cap par turant estimate fallback.
    if (this.queue.length >= 20) return Promise.resolve(false)
    return new Promise((resolve) => {
      const entry = { resolve, timer: null }
      entry.timer = setTimeout(() => {
        const i = this.queue.indexOf(entry)
        if (i >= 0) this.queue.splice(i, 1)
        resolve(false)
      }, timeoutMs)
      if (entry.timer.unref) entry.timer.unref()
      this.queue.push(entry)
    })
  }
  release() {
    const next = this.queue.shift()
    if (next) {
      clearTimeout(next.timer)
      next.resolve(true)
    } else {
      this.current--
    }
  }
}

const libreOfficeSemaphore = new Semaphore(2)

/**
 * Async, Isolated LibreOffice Page Counter with Guaranteed Temp Cleanup
 * Uses pathToFileURL for cross-platform Windows & Linux compatibility.
 */
export async function measurePageCountAsync(docxBuffer) {
  const acquired = await libreOfficeSemaphore.acquire()
  if (!acquired) return null // estimate fallback, never hang
  let dir = null

  try {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ats-fit-'))
    const docxPath = path.join(dir, 'resume.docx')
    const pdfPath = path.join(dir, 'resume.pdf')
    await fs.writeFile(docxPath, docxBuffer)

    const profileUrl = pathToFileURL(path.join(dir, 'profile')).href

    await runExec(
      'soffice',
      [
        `-env:UserInstallation=${profileUrl}`,
        '--headless',
        '--convert-to',
        'pdf',
        '--outdir',
        dir,
        docxPath,
      ],
      { timeout: 20000 }
    )

    const { stdout } = await runExec('pdfinfo', [pdfPath], { timeout: 5000 })
    const match = stdout.match(/Pages:\s+(\d+)/)
    return match ? parseInt(match[1], 10) : null
  } catch (_err) {
    return null // Trigger calibrated line-budget fallback
  } finally {
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {})
    }
    libreOfficeSemaphore.release()
  }
}

/**
 * Calibrated height estimator — Round6 rewrite.
 * Old version capped skills at 5 lines and NEVER returned >2 pages,
 * so on Render (no soffice/pdfinfo) a 3-page spill was invisible and
 * the fit loop could never tighten. Calibrated on the six real
 * resumes rendered through the current renderer (LibreOffice
 * measured): Alekya/Sahil/Sanjana = 3 pages, Haswanth/Darshan/
 * Deepanjan = 2. This estimator classifies all six correctly.
 * Returns uncapped page count.
 */
export function estimateHeightBudget(resumeArg = {}, configArg = {}) {
  // Round52: null resume/config crash; summary/bullet text array aur
  // lineSpacing ['240']/'false' tight flag fake page-fit dete the —
  // spill chhup sakta tha. Sirf asal shape/number/boolean.
  const sanitizedResume = resumeArg && typeof resumeArg === 'object'
    && !Array.isArray(resumeArg) ? resumeArg : {}
  const config = configArg && typeof configArg === 'object'
    && !Array.isArray(configArg) ? configArg : {}
  const exps = Array.isArray(sanitizedResume.experiences) ? sanitizedResume.experiences : []
  const projs = Array.isArray(sanitizedResume.projects) ? sanitizedResume.projects : []
  const bulletLines = (b) => {
    const t = typeof b === 'string' ? b
      : (b && typeof b === 'object' && typeof b.text === 'string' ? b.text : '')
    return Math.max(1, Math.ceil(t.length / 102)) + 0.55 // wrap + 3.5pt gap
  }
  let total = 4 // name/headline/contact
  const rawSummary = typeof sanitizedResume.summary === 'string'
    ? sanitizedResume.summary
    : (sanitizedResume.summary && typeof sanitizedResume.summary === 'object'
      && typeof sanitizedResume.summary.text === 'string'
      ? sanitizedResume.summary.text : '')
  if (rawSummary) total += 1.4 + Math.ceil(rawSummary.length / 105) + 0.5
  // Skills wall: per-category wrapped lines (old cap of 5 hid ~10 lines)
  const rawSkills = sanitizedResume.skills || []
  const skillName = (x) => (typeof x === 'string' ? x
    : (x && typeof x === 'object' && typeof x.name === 'string' ? x.name : ''))
  const skillLines = Array.isArray(rawSkills)
    ? Math.ceil(rawSkills.map(skillName).join(', ').length / 105) + 0.3
    : (rawSkills && typeof rawSkills === 'object'
      ? Object.entries(rawSkills).reduce((n, [cat, list]) =>
          n + Math.ceil((cat.length + 2
            + (Array.isArray(list) ? list : [list]).map(skillName).join(', ').length) / 105) + 0.3, 0)
      : 0)
  if (skillLines > 0.3) total += 1.4 + skillLines
  if (exps.length) {
    total += 1.4
    for (const e of exps) {
      total += 2.6 // role/date + company lines + gaps
      for (const b of Array.isArray(e?.bullets) ? e.bullets : []) total += bulletLines(b)
    }
  }
  if (projs.length) {
    total += 1.4
    for (const p of projs) {
      total += 1.6
      for (const b of Array.isArray(p?.bullets) ? p.bullets : []) total += bulletLines(b)
    }
  }
  const edu = Array.isArray(sanitizedResume.education) ? sanitizedResume.education : []
  if (edu.length) total += 1.4 + edu.length * 2.2
  const certs = Array.isArray(sanitizedResume.certifications) ? sanitizedResume.certifications : []
  if (certs.length) total += 1.4 + certs.length * 1.2
  // Capacity in estimated-line units (calibrated, see header):
  // normal 62, tight spacing/margin 67, +1.05 line spacing 71.
  const capacity = typeof config.lineSpacing === 'number'
    && Number.isFinite(config.lineSpacing) && config.lineSpacing > 0
    && config.lineSpacing <= 252 ? 71
    : (config.tightSpacing === true || config.tightMargin === true) ? 67 : 62
  return Math.max(1, Math.ceil(total / capacity))
}
