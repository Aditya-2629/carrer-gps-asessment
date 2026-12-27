/**
 * apifyRunCost.js — read the REAL charge of a finished Apify actor run.
 *
 * Why this exists (27 Dec 2026): the run object returned by
 * `client.actor(id).call(...)` reports `usageTotalUsd` as 0 — Apify's
 * charges keep accruing for several seconds after the run reaches
 * SUCCEEDED and do not arrive whole. Reading the cost off the call()
 * return value therefore recorded a fake $0 "actual" for every scrape,
 * which is why the admin panel never had a real Apify number and fell
 * back to a flat per-lead estimate.
 *
 * The charge is available from the run endpoint
 * (GET /v2/actor-runs/{runId} -> usageTotalUsd, with the per-resource
 * breakdown in usageUsd). This helper re-reads the run until the figure
 * is positive and holds steady across two consecutive reads, or the
 * bounded attempt budget runs out. If it never settles above zero the
 * cost stays unknown (null) — callers must label any fallback number as
 * an estimate, never present it as the actual charge.
 */

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function positiveUsd(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : null
}

/**
 * @param {object} client  ApifyClient (or a mock with run(id).get())
 * @param {object} run     run object returned by actor().call()
 * @param {object} [opts]
 * @param {number} [opts.attempts=5]   max re-reads of the run endpoint
 * @param {number} [opts.delayMs=1200] wait between re-reads
 * @param {Function} [opts.sleep]      injectable for tests (zero paid calls)
 * @returns {Promise<{costUsd: number|null, source: string, reads: number}>}
 */
export async function settleApifyRunCost(
  client,
  run,
  { attempts = 5, delayMs = 1200, sleep = defaultSleep } = {}
) {
  const runId = run?.id
  // A positive figure already on the returned object is still not final
  // (charges accrue after SUCCEEDED), so it only seeds the stability
  // check; without a run id there is nothing to re-read.
  let last = positiveUsd(run?.usageTotalUsd)
  if (!client || !runId || typeof client.run !== 'function') {
    return {
      costUsd: last,
      source: last !== null ? 'apify_actual' : 'apify_cost_not_returned',
      reads: 0,
    }
  }

  let reads = 0
  for (let i = 0; i < attempts; i += 1) {
    if (i > 0 || last === null) {
      // First re-read is immediate when call() reported 0/null (the
      // common case); later reads wait for charges to settle.
      if (i > 0) await sleep(delayMs)
    }
    let fresh = null
    try {
      fresh = await client.run(runId).get()
    } catch (_) {
      fresh = null // transient read failure: keep trying within budget
    }
    reads += 1
    const value = positiveUsd(fresh?.usageTotalUsd)
    if (value !== null) {
      if (last !== null && value === last) {
        return { costUsd: value, source: 'apify_actual', reads }
      }
      last = value
    }
  }

  // Budget exhausted: a positive last-seen figure is the best actual we
  // have; zero/never-reported stays unknown, never a fake $0 actual.
  return {
    costUsd: last,
    source: last !== null ? 'apify_actual' : 'apify_cost_not_returned',
    reads,
  }
}

/** Flat per-scrape fallback used ONLY where the actual charge is unknown.
 *  Every surface that adds this must label the result as an estimate. */
export const APIFY_ESTIMATED_COST_PER_SCRAPE_USD = 0.008
