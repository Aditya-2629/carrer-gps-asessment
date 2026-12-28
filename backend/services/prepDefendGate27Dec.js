// Prep DEFEND gate — Aditya approved 27 Dec 2026 IST 03:18
// (critic audit Point 1). On the real prep path (prepDocGenerator,
// admin-trigger) earlier critic 0%, gate 0%: addedMetrics capped
// at 6, the LLM could drop whatever it wanted from addedInRewrite, normalize
// sliced at 12, basis 0%, swap 0%, only a 1-line defenseTip +
// verify tag. A suggested metric could reach the candidate without a defence,
// and could also quietly drop out of prep.
//
// The rule is now in code, not in a prompt: every suggested metric
// and every suggested baseline must have ONE prep entry, and every
// entry has four slots — basis, defence, swap, verify — every
// slot names that same metric. The gate first measures, then
// deterministic repair fills the missing/incomplete entry
// (0-paid, no separate LLM call), then measures again.
// Still failing after repair = do not ship (caller throws/blocks).
// USP up: the metric is not cut, the defence is made certain.
import { buildBaselinePrepEntry } from '../agents/resume/validation/baselineMetric27Dec.js'

const arr = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v])
const clean = (v) => (typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim() // Round56: ['25%'] metric/basis asal fake
const norm = (v) => clean(v).toLowerCase()
export const DEFEND_SLOTS = ['basis', 'defence', 'swap', 'verify']

// Slot text must talk about that same metric: the first number of the metric or
// the opening part of the metric must be in the text. A copy-paste generic
// basis (with another number) does not pass the slot.
function mentionsMetric(text, metric) {
  const t = norm(text)
  const m = norm(metric)
  if (!t || !m) return false
  if (t.includes(m.slice(0, 24))) return true
  const num = m.match(/\d[\d,.]*/)
  return Boolean(num && t.includes(num[0]))
}

const keyOf = (kind, bulletId, metric) =>
  `${kind || 'suggested_metric'}|${bulletId || ''}|${norm(metric)}`

/**
 * Expected DEFEND items: the addedMetrics of writer bullets +
 * suggestedBaseline + prepDocEntries (suggested_metric /
 * suggested_baseline / redistributed) + redistributedMetrics.
 * Dedup on kind+bullet+metric — if the same metric is on two bullets,
 * two entries (each bullet defence is separate); if declared twice on
 * one bullet, one entry.
 */
export function collectExpectedDefendItems({ bullets = [], prepDocEntries = [], redistributedMetrics = [] } = {}) {
  const out = []
  const seen = new Set()
  const push = (item) => {
    const metric = clean(item.metric)
    if (!metric || !/\d/.test(metric)) return
    const kind = item.kind || 'suggested_metric'
    const key = keyOf(kind, item.bulletId, metric)
    if (seen.has(key)) return
    seen.add(key)
    out.push({ ...item, kind, metric, bulletId: item.bulletId || null })
  }
  for (const b of arr(bullets)) {
    for (const m of arr(b?.addedMetrics)) push({
      kind: 'suggested_metric', bulletId: b.bulletId, metric: m,
      company: b.company || '', originalBullet: b.original || '',
      rewrittenBullet: b.rewritten || b.rewrittenText || '',
      metricBasis: b.metricBasis, metricVerify: b.metricVerify,
      metricInterviewQuestion: b.metricInterviewQuestion,
      metricDefend: b.metricDefend,
    })
    if (clean(b?.suggestedBaseline)) push({
      kind: 'suggested_baseline', bulletId: b.bulletId,
      metric: b.suggestedBaseline, company: b.company || '',
      originalBullet: b.original || '',
      rewrittenBullet: b.rewritten || b.rewrittenText || '',
      metricBasis: b.baselineBasis,
    })
  }
  for (const e of arr(prepDocEntries)) {
    if (!['suggested_metric', 'suggested_baseline',
      'suggested_metric_redistributed_scope_slot'].includes(e?.kind)) continue
    push({
      kind: e.kind === 'suggested_baseline' ? 'suggested_baseline' : 'suggested_metric',
      bulletId: e.bulletId, metric: e.metric || arr(e.metrics)[0],
      company: e.company || '', originalBullet: e.originalBullet || e.original || '',
      rewrittenBullet: e.rewrittenBullet || e.suggested || '',
      metricBasis: e.metricBasis || e.basis, metricVerify: e.metricVerify || e.verifyInstruction,
      metricInterviewQuestion: e.metricInterviewQuestion || e.interviewQuestion,
      metricDefend: e.metricDefend || e.defence || e.defenseTip,
      swapInstruction: e.swapInstruction,
    })
  }
  for (const o of arr(redistributedMetrics)) push({
    kind: 'suggested_metric', bulletId: o.fromBulletId || o.bulletId,
    metric: o.metric, company: o.company || '',
    originalBullet: o.original || '', rewrittenBullet: o.bulletText || o.suggestedText || '',
    metricBasis: o.metricBasis, metricVerify: o.metricVerify,
    metricInterviewQuestion: o.metricInterviewQuestion, metricDefend: o.metricDefend,
  })
  return out
}

/** The full DEFEND entry for one expected item (four slots certain). */
export function buildDefendEntry(item = {}) {
  const metric = clean(item.metric)
  const isBaseline = item.kind === 'suggested_baseline'
  const base = isBaseline
    ? buildBaselinePrepEntry({
      bulletId: item.bulletId || 'baseline', originalBullet: item.originalBullet,
      rewrittenBullet: item.rewrittenBullet, baseline: metric, basis: item.metricBasis,
    })
    : null
  const writerBasis = clean(item.metricBasis)
  const basisOk = mentionsMetric(writerBasis, metric)
  const baseBasis = clean(base?.metricBasis)
  const basis = basisOk ? writerBasis
    : mentionsMetric(baseBasis, metric) ? baseBasis
    : writerBasis ? `Baseline "${metric}" was added by us — ${writerBasis} This is a suggested size, not a verified fact.`
    : `Suggested metric "${metric}" was set by us from the size of work in this bullet${item.company ? ` (${item.company})` : ''} — this is a suggested size, not a verified fact; keep it only after matching it with your real scope.`
  const writerDefend = clean(item.metricDefend)
  const defence = mentionsMetric(writerDefend, metric) ? writerDefend
    : clean(base?.metricDefend) || `In the interview, explain the scope, period and source of "${metric}" — what you counted, from when to when, and what your own part was; if your real number is different, say that one.`
  const writerVerify = clean(item.metricVerify)
  const verify = mentionsMetric(writerVerify, metric) ? writerVerify
    : clean(base?.metricVerify) || `Please check: does "${metric}" match your real scope or not? Before sending, confirm from your records; if not, adjust or remove it.`
  const writerSwap = clean(item.swapInstruction)
  const swap = mentionsMetric(writerSwap, metric) ? writerSwap
    : `Swap: if your real number is better or different from "${metric}", put that one in; keep this size only if you can defend the scope in the interview.`
  return {
    item: metric,
    metric,
    type: 'metric',
    kind: item.kind || 'suggested_metric',
    bulletId: item.bulletId || null,
    company: item.company || '',
    verifyTag: '[VERIFY BEFORE INTERVIEW]',
    basis,
    basisMissing: !basisOk && !clean(item.metricBasis),
    defence,
    defenseTip: defence,
    swapInstruction: swap,
    verifyInstruction: verify,
    interviewQuestion: clean(item.metricInterviewQuestion)
      || clean(base?.metricInterviewQuestion)
      || `How did you measure "${metric}", over what period, and what was your own part in it?`,
    originalBullet: item.originalBullet || '',
    rewrittenBullet: item.rewrittenBullet || '',
  }
}

const slotText = (entry, slot) => {
  if (!entry) return ''
  if (slot === 'basis') return clean(entry.basis || entry.metricBasis)
  if (slot === 'defence') return clean(entry.defence || entry.defenseTip || entry.metricDefend)
  if (slot === 'swap') return clean(entry.swapInstruction || entry.swap)
  if (slot === 'verify') return clean(entry.verifyInstruction || entry.metricVerify)
  return ''
}
const entryMetric = (e) => clean(e?.metric || e?.item)
const entryKind = (e) => e?.kind === 'suggested_baseline' ? 'suggested_baseline' : 'suggested_metric'

function matchEntry(expectedItem, entries, used) {
  const m = norm(expectedItem.metric)
  // First bulletId+metric exact, then metric only (a legacy entry
  // had no bulletId at all).
  let idx = entries.findIndex((e, i) => !used.has(i)
    && entryKind(e) === expectedItem.kind
    && e.bulletId && expectedItem.bulletId && e.bulletId === expectedItem.bulletId
    && norm(entryMetric(e)) === m)
  if (idx < 0) idx = entries.findIndex((e, i) => !used.has(i)
    && norm(entryMetric(e)) === m)
  if (idx < 0) idx = entries.findIndex((e, i) => !used.has(i)
    && entryMetric(e) && (norm(entryMetric(e)).includes(m) || m.includes(norm(entryMetric(e)))))
  return idx
}

/**
 * Gate measure: coverage % (how many of the expected were found in prep),
 * coverage % of every slot, missing/incomplete list with the exact fix.
 * Ship only when coverage is 100% and all four slots are 100%.
 * If expected is empty, ship true (there is no suggested metric at all).
 */
export function checkPrepDefendGate({ expected = [], entries = [] } = {}) {
  const exp = arr(expected)
  const ents = arr(entries)
  const used = new Set()
  const missing = []
  const incomplete = []
  const slotPass = Object.fromEntries(DEFEND_SLOTS.map((s) => [s, 0]))
  let covered = 0
  for (const item of exp) {
    const idx = matchEntry(item, ents, used)
    if (idx < 0) {
      missing.push({
        kind: item.kind, bulletId: item.bulletId, metric: item.metric,
        fix: `The entry for "${item.metric}" is missing in prep — add the entry with basis/defence/swap/verify, do not cut the metric.`,
      })
      continue
    }
    used.add(idx)
    covered++
    const badSlots = []
    for (const slot of DEFEND_SLOTS) {
      if (mentionsMetric(slotText(ents[idx], slot), item.metric)) slotPass[slot]++
      else badSlots.push(slot)
    }
    if (badSlots.length) incomplete.push({
      kind: item.kind, bulletId: item.bulletId, metric: item.metric, slots: badSlots,
      fix: `In the entry for "${item.metric}", the ${badSlots.join(', ')} slot is empty or belongs to another number — write every slot naming this same metric.`,
    })
  }
  const pct = (n) => (exp.length ? Math.round((n / exp.length) * 1000) / 10 : 100)
  const slotCoveragePct = Object.fromEntries(DEFEND_SLOTS.map((s) => [s, pct(slotPass[s])]))
  const coveragePct = pct(covered)
  return {
    ok: coveragePct === 100 && DEFEND_SLOTS.every((s) => slotCoveragePct[s] === 100),
    ship: coveragePct === 100 && DEFEND_SLOTS.every((s) => slotCoveragePct[s] === 100),
    expectedCount: exp.length,
    coveredCount: covered,
    coveragePct,
    slotCoveragePct,
    missing,
    incomplete,
  }
}

/**
 * Deterministic repair: build the full entry for every expected item,
 * keep the good slots of an existing entry (if the LLM defenseTip names the metric,
 * that is the defence), fill empty slots, add missing entries.
 * No cap on metric entries. Non-metric (keyword) entries
 * stay separately, with a cap.
 */
export function repairPrepDefendEntries({ expected = [], entries = [], keywordCap = 6 } = {}) {
  const exp = arr(expected)
  const ents = arr(entries)
  const used = new Set()
  const defendEntries = exp.map((item) => {
    const built = buildDefendEntry(item)
    const idx = matchEntry(item, ents, used)
    if (idx < 0) return built
    used.add(idx)
    const old = ents[idx]
    const keep = (slot, builtText) => {
      const t = slotText(old, slot)
      return mentionsMetric(t, item.metric) ? t : builtText
    }
    const defence = keep('defence', built.defence)
    return {
      ...built,
      basis: keep('basis', built.basis),
      defence,
      defenseTip: defence,
      swapInstruction: keep('swap', built.swapInstruction),
      verifyInstruction: keep('verify', built.verifyInstruction),
      interviewQuestion: clean(old.interviewQuestion) || built.interviewQuestion,
    }
  })
  const keywordEntries = ents
    // Lane D 28 Dec: an extra METRIC entry not in expected is an
    // invented metric (cached-doc path kept it); plain keyword
    // entries stay, capped.
    .filter((e, i) => !used.has(i) && entryMetric(e)
      && e.type !== 'metric'
      && !/^\$?\d/.test(entryMetric(e))
      && !exp.some((x) => norm(x.metric) === norm(entryMetric(e))))
    .slice(0, keywordCap)
    .map((e) => ({
      item: entryMetric(e), metric: entryMetric(e),
      type: e.type === 'metric' ? 'metric' : 'keyword',
      kind: e.kind || 'keyword', bulletId: e.bulletId || null,
      verifyTag: '[VERIFY BEFORE INTERVIEW]',
      defenseTip: clean(e.defenseTip || e.defence)
        || `Anchor "${entryMetric(e)}" to a concrete deliverable you personally built or maintained.`,
      basis: clean(e.basis || e.metricBasis),
      defence: clean(e.defence || e.defenseTip),
      swapInstruction: clean(e.swapInstruction),
      verifyInstruction: clean(e.verifyInstruction || e.metricVerify),
    }))
  return [...defendEntries, ...keywordEntries]
}

/** Gate + repair + gate again on the prep doc (legacy shape). */
export function applyPrepDefendGateToPrepDoc(prepDoc = {}, expected = []) {
  const entries = arr(prepDoc.addedInRewrite)
  const gateBefore = checkPrepDefendGate({ expected, entries })
  const repaired = repairPrepDefendEntries({ expected, entries })
  const gateAfter = checkPrepDefendGate({ expected, entries: repaired })
  return {
    prepDoc: { ...prepDoc, addedInRewrite: repaired, defendGate: gateAfter },
    gateBefore,
    gateAfter,
  }
}

/**
 * The same gate on joined prep cards: the card shape (basis/defence/
 * swapInstruction/verifyInstruction) already has four slots,
 * but a suggested baseline card was never built — repair
 * adds the missing baseline/metric card; an existing card stays
 * exactly as it is.
 */
export function applyPrepDefendGateToCards(cards = [], expected = []) {
  const gateBefore = checkPrepDefendGate({ expected, entries: cards })
  if (gateBefore.ok) return { cards, gateBefore, gateAfter: gateBefore }
  const repairedEntries = repairPrepDefendEntries({ expected, entries: cards, keywordCap: 0 })
  const used = new Set()
  const out = []
  for (const item of arr(expected)) {
    const idx = matchEntry(item, cards, used)
    if (idx >= 0) {
      used.add(idx)
      const old = cards[idx]
      const built = repairedEntries.find((e) => norm(e.metric) === norm(item.metric)
        && e.kind === item.kind && (e.bulletId || null) === (item.bulletId || null))
        || buildDefendEntry(item)
      out.push({
        ...old,
        basis: mentionsMetric(slotText(old, 'basis'), item.metric) ? old.basis : built.basis,
        defence: mentionsMetric(slotText(old, 'defence'), item.metric) ? old.defence : built.defence,
        swapInstruction: mentionsMetric(slotText(old, 'swap'), item.metric) ? old.swapInstruction : built.swapInstruction,
        verifyInstruction: mentionsMetric(slotText(old, 'verify'), item.metric) ? old.verifyInstruction : built.verifyInstruction,
      })
    } else {
      const built = buildDefendEntry(item)
      out.push({
        id: `${item.kind === 'suggested_baseline' ? 'B' : 'M'}-${String(out.length + 1).padStart(2, '0')}`,
        bulletId: item.bulletId, kind: item.kind, metric: item.metric,
        status: item.kind === 'suggested_baseline'
          ? 'SUGGESTED BASELINE — we added this baseline, please check / swap / defend'
          : 'SUGGESTED — stays in clean resume; swap in your real number if better, otherwise verify/adjust/remove',
        suggested: item.rewrittenBullet || '', original: item.originalBullet || '',
        company: item.company || '',
        basis: built.basis, basisMissing: built.basisMissing,
        swapInstruction: built.swapInstruction,
        verifyInstruction: built.verifyInstruction,
        interviewQuestion: built.interviewQuestion,
        defence: built.defence,
        yourNumber: '______ (typed by candidate, never pre-filled)',
      })
    }
  }
  // Finding / other cards that are not in expected stay exactly as they are.
  cards.forEach((c, i) => { if (!used.has(i)) out.push(c) })
  const gateAfter = checkPrepDefendGate({ expected, entries: out })
  return { cards: out, gateBefore, gateAfter }
}

export default {
  DEFEND_SLOTS, collectExpectedDefendItems, buildDefendEntry,
  checkPrepDefendGate, repairPrepDefendEntries,
  applyPrepDefendGateToPrepDoc, applyPrepDefendGateToCards,
}
