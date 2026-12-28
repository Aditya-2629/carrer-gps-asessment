/**
 * adminAggregates (Round18 load): admin stats/overview/balance 30-90 din
 * ke SAARE LlmCallLog + saare report users RAM mein laate the (100 user
 * par theek, 100k log par Render 384MB heap phat-ta). Ab DB-side group:
 * daily rows <= din x 3 kind, phase rows <= distinct phase combos.
 * Numbers wahi — sirf ginne ki jagah badli.
 */
export function dailyCostPipeline(since) {
  return [
    { $match: { createdAt: { $gte: since } } },
    {
      $group: {
        _id: {
          date: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } },
          kind: {
            $cond: [
              { $regexMatch: { input: { $toUpper: { $ifNull: ['$stage', ''] } }, regex: 'MARKET_JD_DYNAMIC_ANALYSIS' } },
              'market',
              { $cond: [{ $eq: [{ $toLower: { $ifNull: ['$provider', ''] } }, 'apify'] }, 'apify', 'candidate'] },
            ],
          },
        },
        costUsd: { $sum: { $ifNull: ['$costUsd', 0] } },
        calls: { $sum: 1 },
        promptTokens: { $sum: { $ifNull: ['$promptTokens', 0] } },
        completionTokens: { $sum: { $ifNull: ['$completionTokens', 0] } },
      },
    },
    { $sort: { '_id.date': 1 } },
  ]
}

// Round46: garbage costUsd ("garbage"/Infinity/[5]/true) poori din ki
// costing NaN/Infinity/fake kar deta tha, negative count phase ghata
// deta tha, pid 2.5 par counts[2.5]=NaN banta tha. Sirf asal finite
// non-negative number/string ginega, baaki 0 (costing jhoothi nahi).
const safeAggNum = (v) => {
  const n = typeof v === 'number' ? v
    : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN
  return Number.isFinite(n) && n > 0 ? n : 0
}

/** Aggregated rows -> Map date -> {costUsd,candidateReportCostUsd,marketScrapeCostUsd,calls,promptTokens,completionTokens} */
export function foldDailyCostRows(rows) {
  const byDate = new Map()
  for (const row of Array.isArray(rows) ? rows : []) { // Round18 garbage guard
    const dk = row?._id?.date
    if (typeof dk !== 'string' || !dk) continue
    const cur = byDate.get(dk) || { date: dk, costUsd: 0, candidateReportCostUsd: 0, marketScrapeCostUsd: 0, calls: 0, promptTokens: 0, completionTokens: 0 }
    const usd = safeAggNum(row.costUsd)
    cur.costUsd += usd
    if (row._id.kind === 'market') cur.marketScrapeCostUsd += usd
    else if (row._id.kind === 'candidate') cur.candidateReportCostUsd += usd
    cur.calls += safeAggNum(row.calls)
    cur.promptTokens += safeAggNum(row.promptTokens)
    cur.completionTokens += safeAggNum(row.completionTokens)
    byDate.set(dk, cur)
  }
  return byDate
}

export function phaseGroupPipeline() {
  return [
    { $match: { aiReport: { $ne: null } } },
    {
      $group: {
        _id: {
          pid: { $ifNull: ['$aiReport.phase.id', { $ifNull: ['$aiReport.bottleneckStageId', '$aiReport.funnel_stages.bottleneckStageId'] }] },
          p1: '$aiReport.primary_bottleneck.phase',
          p2: '$aiReport.detectedPhase',
          p3: '$aiReport.funnel_phase_90d',
        },
        count: { $sum: 1 },
      },
    },
  ]
}

/** Grouped phase rows -> {1,2,3,4} counts (purana JS classifier, count-weighted). */
export function foldPhaseRows(rows) {
  const counts = { 1: 0, 2: 0, 3: 0, 4: 0 }
  for (const row of Array.isArray(rows) ? rows : []) { // Round18 garbage guard
    const n = safeAggNum(row?.count)
    if (!n) continue
    const pidRaw = row._id?.pid
    const pid = (typeof pidRaw === 'number' || typeof pidRaw === 'string')
      ? Number(pidRaw) : NaN
    if (Number.isInteger(pid) && pid >= 1 && pid <= 4) { counts[pid] += n; continue }
    const pStr = [row._id?.p1, row._id?.p2, row._id?.p3]
      .find((v) => typeof v === 'string' && v) || ''
    if (/phase\s*1|resume\s*->\s*screen|ats/i.test(pStr)) counts[1] += n
    else if (/phase\s*2|screen\s*->\s*tech/i.test(pStr)) counts[2] += n
    else if (/phase\s*3|tech\s*->\s*final/i.test(pStr)) counts[3] += n
    else if (/phase\s*4|final\s*->\s*offer/i.test(pStr)) counts[4] += n
  }
  return counts
}
