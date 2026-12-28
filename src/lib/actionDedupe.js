// Cross-section action dedupe (24 Dec 2026 fix).
// Bug: the same work showed 3x on one screen — Top-3 (PrimaryBottleneck) +
// Day 1-3 (RoadmapTimeline, no exclusion at all) + Extra 3 (MissionBoard,
// exact-title exclusion only) = 9 visible cards, mostly duplicates.
// Fix: normalized + token-overlap matching so reworded duplicates also drop.

const STOP = new Set(['the','a','an','to','of','for','and','or','your','you','in','on','with','top','5','3'])

export function normActionTitle(s) {
  // Round50: object/true/array title String() se "object object"/"true"
  // ban ke distinct actions ek dusre ko duplicate kha jaate the.
  return (typeof s === 'string' ? s : '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

function tokens(s) {
  return new Set(normActionTitle(s).split(' ').filter((w) => w && !STOP.has(w)))
}

export function isDuplicateAction(title, excludeTitles = []) {
  const t = tokens(title)
  if (!t.size) return false
  return (Array.isArray(excludeTitles) ? excludeTitles : []).some((ex) => {
    const e = tokens(ex)
    if (!e.size) return false
    if (normActionTitle(title) === normActionTitle(ex)) return true
    const inter = [...t].filter((w) => e.has(w)).length
    const union = new Set([...t, ...e]).size
    // Round37: 0.5 jaccard distinct actions kha jaata tha — "Add SQL to
    // your resume" vs "Add Python to your resume" (0.5) duplicate ban
    // ke dusra action gayab. Asli reworded duplicate containment ya
    // >=2/3 jaccard se pakda jaata hai; containment ko >=2 shared
    // token chahiye ("SQL" akela title sab mein duplicate nahi).
    return inter / union >= 2 / 3
      || (inter >= 2 && inter / Math.min(t.size, e.size) >= 0.8)
  })
}

export function dedupeActions(items, excludeTitles = [], titleOf = (i) => i?.title) {
  // Round50: items/exclude string ho to char-char seen/crash tha.
  const seen = [...(Array.isArray(excludeTitles) ? excludeTitles : [])]
  return (Array.isArray(items) ? items : []).filter((item) => {
    const title = titleOf(item)
    if (isDuplicateAction(title, seen)) return false
    if (typeof title === 'string' && title) seen.push(title)
    return true
  })
}
