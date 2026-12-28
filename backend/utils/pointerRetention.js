/**
 * Pointer retention (27 Dec 2026 Alekya audit).
 *
 * Writer ne 28/28 pointers banaye (100%, referent original 28), par
 * admin/report mein sirf 7 rewrite dikhe (25%) — do silent filter:
 *  1. Scorecard 85%-identical rule rewrite=null kar deta tha (28 -> 15).
 *  2. Showcase cosmetic filter chhoti list ko bulletRewrites par
 *     overwrite kar deta tha (28 -> 9), admin usi list se padhta tha.
 *
 * Fix contract:
 *  - FULL list alag field mein preserve hoti hai (allBulletRewrites),
 *    har pointer ka writer text proposedRewrite mein — scorecard null
 *    kare tab bhi text gayab nahi hota.
 *  - Showcase sirf candidate teaser list hai, full list kabhi overwrite
 *    nahi karti.
 *  - Showcase filter par admin flag + log banta hai (chup-chaap nahi).
 *  - Declared metric text mein na ho to gate flag lagta hai
 *    (declared 4, text mein 2 = 50% mismatch Alekya case mein).
 * USP: suggested metrics / skills wall / JD coverage yahan drop nahi
 * hote — sirf preserve + flag hote hain.
 */

import {
  ensureNonEmptyRewrites, syncShippedRewriteAliases,
  resolveShippedRewriteText,
} from './emptyRewriteGuard.js'

// Round49: object/true/array metric fake-present, string addedMetrics
// char-char declared, string bullet list char-char pointer banta tha.
const str49 = (v) => (typeof v === 'string' ? v : '')
const metricStr49 = (v) => (typeof v === 'string' ? v : (typeof v === 'number' && Number.isFinite(v) ? String(v) : ''))
const count49 = (v) => {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string' && /^\d+(\.\d+)?$/.test(v.trim())) return Number(v.trim())
  return null
}
const normText = (s) => str49(s).trim().toLowerCase().replace(/\s+/g, ' ')

/** Metric declaration text mein hai ya nahi — number-core match. */
export function metricPresentInText(metric, text) {
  const m = metricStr49(metric).trim()
  const t = str49(text)
  if (!m || !t) return false
  if (t.toLowerCase().includes(m.toLowerCase())) return true
  // Number core: "1,000+ document chunks" -> 1000 ; "35K+ users" -> 35k
  const core = m.replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*([kKmM%]|\+)?/)
  if (!core) return false
  const num = core[1]
  const suffix = (core[2] || '').toLowerCase()
  const flat = t.replace(/,/g, '').toLowerCase()
  const escNum = num.replace(/\./g, '\\.')
  if (m.trimStart().startsWith('$')) {
    // Regex-audit 28 Dec: raw suffix interpolation turned "$1,000+"
    // into /\$\s*1000\s*+/ ("Nothing to repeat"). Branch the
    // suffix like metricPresentLocal (baselineMetric27Dec): each
    // kind escaped, suffix still required (Round37), and a bare
    // "$1000" must not prefix-match "$10000".
    if (suffix === '+') return new RegExp(`\\$\\s*${escNum}\\s*\\+`).test(flat)
    if (suffix === '%') return new RegExp(`\\$\\s*${escNum}\\s*%`).test(flat)
    if (suffix === 'k' || suffix === 'm') {
      return new RegExp(`\\$\\s*${escNum}\\s*${suffix}\\b`).test(flat)
        || flat.includes(`$${num}${suffix}`)
    }
    return new RegExp(`\\$\\s*${escNum}(?![\\d.])`).test(flat)
  }
  if (suffix === 'k' || suffix === 'm') {
    return new RegExp(`\\b${escNum}\\s*${suffix}\\b`).test(flat)
      || flat.includes(`${num}${suffix}`)
  }
  // Round37: suffix sach mein chahiye — "35%" declared, text mein sirf
  // "35 users" ho to pehle gate pass ho jaata tha (declared metric text
  // mein hai hi nahi, flag banna chahiye tha). %/+/x/$ exact.
  if (suffix === '%') return new RegExp(`\\b${escNum}\\s*%`).test(flat)
  if (suffix === '+') return new RegExp(`\\b${escNum}\\+`).test(flat)
  const mult = m.match(new RegExp(`\\b${escNum}\\s*x\\b`, 'i'))
  if (mult) return new RegExp(`\\b${escNum}\\s*x\\b`).test(flat)
  return new RegExp(`\\b${escNum}\\b`).test(flat)
}

function writerTextOf(b) {
  // Verify6: declared-keyword-aware shipped text — the alias
  // carrying the woven skill wins over a stale alias without it.
  return resolveShippedRewriteText(b) || null
}
const strList49 = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' || (typeof x === 'number' && Number.isFinite(x))) : [])

/**
 * Full pointer list: audit (dashboard) + writer bullets merge.
 * Har entry mein original + proposedRewrite (writer text) dono rehte
 * hain, chahe scorecard ne rewrite null kiya ho.
 */
export function buildFullBulletList(input = {}) {
  const { auditBullets: auditIn = [], writerBullets: writerIn = [] } =
    input && typeof input === 'object' ? input : {}
  const auditBullets = Array.isArray(auditIn) ? auditIn : []
  const writerBullets = Array.isArray(writerIn) ? writerIn : []
  // Round37: duplicate original/id par Map overwrite — do role mein ek
  // jaisa bullet ho to dono pointer ko dusra rewrite milta tha, pehla
  // gayab. Queue FIFO: har audit apna writer consume karta hai.
  const writerById = new Map()
  const writerByOriginal = new Map()
  const pushQ = (map, k, w) => { if (!map.has(k)) map.set(k, []); map.get(k).push(w) }
  for (const w of writerBullets) {
    if (w?.bulletId) pushQ(writerById, String(w.bulletId), w)
    const orig = normText(w?.original || w?.text || w?.originalText)
    if (orig) pushQ(writerByOriginal, orig, w)
  }
  const seen = new Set() // consumed writer objects
  const full = []
  for (const b of auditBullets) {
    const takeQ = (map, k) => {
      const q = k ? map.get(k) : null
      while (q && q.length && seen.has(q[0])) q.shift()
      return q && q.length ? q.shift() : null
    }
    const writer = takeQ(writerById, b?.bulletId ? String(b.bulletId) : null)
      || takeQ(writerByOriginal, normText(b?.original || b?.text || b?.originalText))
      || null
    const proposedRewrite = writerTextOf(writer) || writerTextOf(b) || null
    if (writer) seen.add(writer)
    const entry = {
      ...b,
      bulletId: (typeof b?.bulletId === 'string' && b.bulletId) || (typeof writer?.bulletId === 'string' && writer.bulletId) || null,
      original: str49(b?.original) || str49(b?.text) || str49(b?.originalText) || str49(writer?.original),
      originalText: str49(b?.originalText) || str49(b?.text) || str49(b?.original) || str49(writer?.original),
      proposedRewrite,
      rewrittenText: proposedRewrite,
      // Verify7: writer declaration is authoritative when a writer
      // bullet exists — an EMPTY writer list means reconciliation
      // removed phantom/duplicate declarations; falling back to the
      // audit copy resurrected them (declared 8 vs in-text 5).
      addedMetrics: writer
        ? strList49(writer.addedMetrics) : strList49(b?.addedMetrics),
      suggestedBaseline: str49(writer?.suggestedBaseline)
        || str49(b?.suggestedBaseline) || '',
      baselineBasis: str49(writer?.baselineBasis)
        || str49(b?.baselineBasis) || '',
      addedKeywords: strList49(writer?.addedKeywords).length
        ? strList49(writer?.addedKeywords) : strList49(b?.addedKeywords),
      isNewAdded: Boolean(b?.isNewAdded || writer?.isNewAdded),
      metricStatus: writer?.metricStatus || b?.metricStatus || null,
      needsMetricConfirmation: Boolean(
        writer?.needsMetricConfirmation || b?.needsMetricConfirmation),
      focusNote: b?.focusNote || writer?.focusNote || null,
    }
    // Verify6 shipped-text truth: ONE shipped text in every alias.
    // Scorecard rewrite=null (85%-identical weave clause) beside
    // proposedRewrite=clause shipped the original to rewrite/text
    // consumers while weaveGate counted the weave. Audit `text`
    // stays the original (before/after); every rewrite alias now
    // carries the writer text. No writer text: leave as-is, the
    // empty guard below fills from original + flags.
    if (proposedRewrite) syncShippedRewriteAliases(entry, proposedRewrite)
    else entry.rewrite = b?.rewrite ?? null
    full.push(entry)
  }
  // Writer bullets jo audit mein nahi aaye (naye added / id mismatch) —
  // woh bhi full list mein, pointer kabhi chup-chaap drop nahi.
  for (const w of writerBullets) {
    if (seen.has(w)) continue
    // Round37: same-original extra writer bhi pointer hai — drop nahi.
    const proposedRewrite = writerTextOf(w)
    const entry = {
      bulletId: (typeof w?.bulletId === 'string' && w.bulletId) || null,
      section: w?.section || 'experience',
      original: str49(w?.original) || str49(w?.originalText),
      originalText: str49(w?.originalText) || str49(w?.original),
      rewrite: proposedRewrite,
      proposedRewrite,
      rewrittenText: proposedRewrite,
      addedMetrics: strList49(w?.addedMetrics),
      suggestedBaseline: str49(w?.suggestedBaseline) || '',
      baselineBasis: str49(w?.baselineBasis) || '',
      addedKeywords: strList49(w?.addedKeywords),
      isNewAdded: Boolean(w?.isNewAdded),
      metricStatus: w?.metricStatus || null,
      focusNote: w?.focusNote || null,
    }
    if (proposedRewrite) syncShippedRewriteAliases(entry, proposedRewrite)
    full.push(entry)
  }
  // Verify5: shipped full list never carries an empty rewrite —
  // original fills it (flagged on the entry), removal only when the
  // original is empty too.
  return ensureNonEmptyRewrites(full, { source: 'full_bullet_list' }).bullets
}

/** Declared-metric vs shipped-text gate (Verify7 contract:
 * declared count == in-text count on the shipped list). A declared
 * metric absent from the shipped text is a phantom: declaration
 * removed + admin flag, prep never defends it. The number was not
 * in the shipped resume, so no USP text is lost; a real size must
 * be woven into the bullet properly and re-declared. */
export function declaredMetricGate(fullList = []) {
  const flags = []
  let declared = 0
  let inText = 0
  let dropped = 0
  for (const b of Array.isArray(fullList) ? fullList : []) {
    if (!b || typeof b !== 'object') continue
    const text = str49(b.proposedRewrite) || str49(b.rewrittenText) || str49(b.rewrite)
    const kept = []
    for (const metric of strList49(b.addedMetrics)) {
      if (metricPresentInText(metric, text)) {
        kept.push(metric)
        declared += 1
        inText += 1
      } else {
        dropped += 1
        flags.push({
          kind: 'declared_metric_text_mismatch',
          bulletId: b.bulletId || null,
          metric: metricStr49(metric),
          removed: true,
          action: 'Declared suggested metric shipped rewritten text mein nahi hai — declaration hata di gayi taaki declared count shipped text se match kare aur prep phantom number defend na kare. Size real hai to bullet mein sahi se weave karke re-declare karo.',
        })
      }
    }
    b.addedMetrics = kept
    if (!kept.length && !str49(b.suggestedBaseline).trim()
      && b.metricStatus === 'suggested_unverified') {
      b.metricStatus = 'none'
      b.needsMetricConfirmation = false
    }
  }
  return { flags, declared, inText, dropped }
}

/**
 * Showcase flag: filter ne kitne pointers teaser se bahar kiye.
 * Full list preserve hai, ye sirf visibility ke liye hai.
 */
export function showcaseFilterFlag(fullIn, showcaseIn) {
  const fullCount = count49(fullIn)
  const showcaseCount = count49(showcaseIn)
  if (!fullCount || showcaseCount === null || showcaseCount >= fullCount) return null
  return {
    kind: 'showcase_filter_applied',
    fullPointers: fullCount,
    showcasePointers: showcaseCount,
    action: `Candidate teaser showcase mein ${showcaseCount}/${fullCount} pointers dikhte hain; full list allBulletRewrites mein preserve hai, admin wahi se padhe.`,
  }
}
