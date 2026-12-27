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

const normText = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ')

/** Metric declaration text mein hai ya nahi — number-core match. */
export function metricPresentInText(metric, text) {
  const m = String(metric || '').trim()
  const t = String(text || '')
  if (!m || !t) return false
  if (t.toLowerCase().includes(m.toLowerCase())) return true
  // Number core: "1,000+ document chunks" -> 1000 ; "35K+ users" -> 35k
  const core = m.replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*([kKmM%]|\+)?/)
  if (!core) return false
  const num = core[1]
  const suffix = (core[2] || '').toLowerCase()
  const flat = t.replace(/,/g, '').toLowerCase()
  if (suffix === 'k' || suffix === 'm') {
    return new RegExp(`\\b${num.replace('.', '\\.')}\\s*${suffix}\\b`).test(flat)
      || flat.includes(`${num}${suffix}`)
  }
  return new RegExp(`\\b${num.replace('.', '\\.')}\\b`).test(flat)
}

function writerTextOf(b) {
  return b?.proposedRewrite || b?.rewrittenText || b?.readyToUseRewrite
    || b?.rewritten || b?.rewrite || b?.suggestedRewrite || null
}

/**
 * Full pointer list: audit (dashboard) + writer bullets merge.
 * Har entry mein original + proposedRewrite (writer text) dono rehte
 * hain, chahe scorecard ne rewrite null kiya ho.
 */
export function buildFullBulletList({ auditBullets = [], writerBullets = [] } = {}) {
  const writerById = new Map()
  const writerByOriginal = new Map()
  for (const w of writerBullets || []) {
    if (w?.bulletId) writerById.set(String(w.bulletId), w)
    const orig = normText(w?.original || w?.text || w?.originalText)
    if (orig) writerByOriginal.set(orig, w)
  }
  const seen = new Set()
  const full = []
  for (const b of auditBullets || []) {
    const writer = (b?.bulletId && writerById.get(String(b.bulletId)))
      || writerByOriginal.get(normText(b?.original || b?.text || b?.originalText))
      || null
    const proposedRewrite = writerTextOf(writer) || writerTextOf(b) || null
    if (writer?.bulletId) seen.add(String(writer.bulletId))
    full.push({
      ...b,
      bulletId: b?.bulletId || writer?.bulletId || null,
      original: b?.original || b?.text || b?.originalText || writer?.original || '',
      originalText: b?.originalText || b?.text || b?.original || writer?.original || '',
      // Scorecard ka rewrite (candidate-facing, null ho sakta hai) aur
      // writer ka asal text (proposedRewrite) — dono alag, koi gayab nahi.
      rewrite: b?.rewrite ?? null,
      proposedRewrite,
      rewrittenText: proposedRewrite,
      addedMetrics: (Array.isArray(writer?.addedMetrics) && writer.addedMetrics.length)
        ? writer.addedMetrics : (b?.addedMetrics || []),
      addedKeywords: (Array.isArray(writer?.addedKeywords) && writer.addedKeywords.length)
        ? writer.addedKeywords : (b?.addedKeywords || []),
      isNewAdded: Boolean(b?.isNewAdded || writer?.isNewAdded),
      metricStatus: writer?.metricStatus || b?.metricStatus || null,
      focusNote: b?.focusNote || writer?.focusNote || null,
    })
  }
  // Writer bullets jo audit mein nahi aaye (naye added / id mismatch) —
  // woh bhi full list mein, pointer kabhi chup-chaap drop nahi.
  for (const w of writerBullets || []) {
    if (w?.bulletId && seen.has(String(w.bulletId))) continue
    if (full.some((f) => normText(f.original) && normText(f.original) === normText(w?.original || w?.text))) continue
    const proposedRewrite = writerTextOf(w)
    full.push({
      bulletId: w?.bulletId || null,
      section: w?.section || 'experience',
      original: w?.original || w?.text || '',
      originalText: w?.original || w?.text || '',
      rewrite: proposedRewrite,
      proposedRewrite,
      rewrittenText: proposedRewrite,
      addedMetrics: w?.addedMetrics || [],
      addedKeywords: w?.addedKeywords || [],
      isNewAdded: Boolean(w?.isNewAdded),
      metricStatus: w?.metricStatus || null,
      focusNote: w?.focusNote || null,
    })
  }
  return full
}

/** Declared-metric vs text gate. Flags bante hain, metric drop nahi hota. */
export function declaredMetricGate(fullList = []) {
  const flags = []
  let declared = 0
  let inText = 0
  for (const b of fullList) {
    const text = b?.proposedRewrite || b?.rewrittenText || b?.rewrite || ''
    for (const metric of b?.addedMetrics || []) {
      declared += 1
      if (metricPresentInText(metric, text)) {
        inText += 1
      } else {
        flags.push({
          kind: 'declared_metric_text_mismatch',
          bulletId: b?.bulletId || null,
          metric: String(metric),
          action: 'Declared suggested metric rewritten text mein nahi hai — admin/prep mein candidate se verify karo, resume text mein claim mat karo jab tak text mein na aaye.',
        })
        b.metricStatus = 'declared_not_in_text'
      }
    }
  }
  return { flags, declared, inText }
}

/**
 * Showcase flag: filter ne kitne pointers teaser se bahar kiye.
 * Full list preserve hai, ye sirf visibility ke liye hai.
 */
export function showcaseFilterFlag(fullCount, showcaseCount) {
  if (!fullCount || showcaseCount >= fullCount) return null
  return {
    kind: 'showcase_filter_applied',
    fullPointers: fullCount,
    showcasePointers: showcaseCount,
    action: `Candidate teaser showcase mein ${showcaseCount}/${fullCount} pointers dikhte hain; full list allBulletRewrites mein preserve hai, admin wahi se padhe.`,
  }
}
