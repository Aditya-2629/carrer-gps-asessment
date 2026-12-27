// Cross-section action dedupe (24 Dec 2026 fix).
// Bug: the same work showed 3x on one screen — Top-3 (PrimaryBottleneck) +
// Day 1-3 (RoadmapTimeline, no exclusion at all) + Extra 3 (MissionBoard,
// exact-title exclusion only) = 9 visible cards, mostly duplicates.
// Fix: normalized + token-overlap matching so reworded duplicates also drop.

const STOP = new Set(['the','a','an','to','of','for','and','or','your','you','in','on','with','top','5','3'])

export function normActionTitle(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

function tokens(s) {
  return new Set(normActionTitle(s).split(' ').filter((w) => w && !STOP.has(w)))
}

export function isDuplicateAction(title, excludeTitles = []) {
  const t = tokens(title)
  if (!t.size) return false
  return (excludeTitles || []).some((ex) => {
    const e = tokens(ex)
    if (!e.size) return false
    if (normActionTitle(title) === normActionTitle(ex)) return true
    const inter = [...t].filter((w) => e.has(w)).length
    const union = new Set([...t, ...e]).size
    return inter / union >= 0.5 || inter / Math.min(t.size, e.size) >= 0.75
  })
}

export function dedupeActions(items, excludeTitles = [], titleOf = (i) => i?.title) {
  const seen = [...(excludeTitles || [])]
  return (items || []).filter((item) => {
    const title = titleOf(item)
    if (isDuplicateAction(title, seen)) return false
    if (title) seen.push(title)
    return true
  })
}
