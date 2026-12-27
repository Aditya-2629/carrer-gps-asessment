// 27 Dec 2026 second-freeze tod-phod: prep-v2 design PDF (pdfkit, up to
// 11 synchronous layout combos) must render in a worker thread, never on
// the main thread — one pathological prep document froze the whole
// backend (/health/live dead, zero error logs) the same evening the
// career-report PDF got its worker.
import assert from 'node:assert'
import { renderPrepDesignPdfBuffer } from '../services/adminV2View.js'
import { buildPrepDesignData } from '../services/prepDesignAdapter.js'

let ticks = 0
const ticker = setInterval(() => { ticks++ }, 50)
const designData = buildPrepDesignData({
  name: 'Test Candidate',
  targetRole: 'Supply Chain Analyst',
  prepBrief: {
    claims: [
      { text: 'Cut freight cost by 12% across 40 lanes using TMS routing rules and weekly carrier scorecards.' },
    ],
  },
  resume: {
    bullets: [
      {
        original:
          'Cut freight cost by 12% across 40 lanes using TMS routing rules and weekly carrier scorecards for regional distribution centres.',
        rewritten:
          'Cut freight cost by 12% across 40 lanes using TMS routing rules and weekly carrier scorecards for regional distribution centres.',
        company: 'Acme Logistics',
        addedMetrics: [],
        addedKeywords: ['TMS'],
      },
    ],
  },
})
const { buffer, pages } = await renderPrepDesignPdfBuffer(designData)
clearInterval(ticker)
assert.ok(Buffer.isBuffer(buffer) && buffer.subarray(0, 4).toString() === '%PDF', 'design pdf buffer')
assert.ok(ticks >= 2, `main loop ticked ${ticks}x during render (must stay alive)`)
console.log(`PASS prep design pdf ${buffer.length} bytes pages=${pages} mainLoopTicks=${ticks}`)
console.log('ALL PASS verify_prep_design_worker_27dec')
