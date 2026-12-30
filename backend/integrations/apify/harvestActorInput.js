/**
 * Shared query & budget capping helpers compatible with both
 * harvestapi/* (per-title maxItems) and cheap_scraper/* (total maxItems).
 */

export function buildActorQueries({ role = 'Software Engineer', specialization = 'general' } = {}) {
  const cleanRole = String(role || 'Software Engineer').trim() || 'Software Engineer'
  const spec = String(specialization || '').trim()
  const hasSpec = spec && spec.toLowerCase() !== 'general' && !cleanRole.toLowerCase().includes(spec.toLowerCase())
  const primary = hasSpec ? `${spec} ${cleanRole}`.trim() : cleanRole
  return hasSpec ? [primary, cleanRole] : [cleanRole]
}

export function capApifyInputForBudget(input = {}, maxItems = 35, { isCheap = false } = {}) {
  const n = Number(maxItems)
  const safeTotal = (Number.isFinite(n) && n > 0) ? Math.floor(n) : 35
  const out = { ...(input && typeof input === 'object' ? input : {}) }
  if (isCheap) {
    out.maxItems = safeTotal
    out.saveOnlyUniqueItems = true
    return out
  }
  const titles = Array.isArray(out.jobTitles) ? Math.max(1, out.jobTitles.length)
    : Array.isArray(out.titles) ? Math.max(1, out.titles.length) : 1
  const perTitle = Math.max(1, Math.floor(safeTotal / titles))
  if (out.jobTitles) out.maxItems = perTitle
  else if (out.titles) out.rows = perTitle
  else out.maxItems = safeTotal
  return out
}

export default { buildActorQueries, capApifyInputForBudget }
