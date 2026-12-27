// Prep DEFEND gate — Aditya approve 27 Dec 2026 IST 03:18
// (critic audit Point 1). Asal prep path (prepDocGenerator,
// admin-trigger) par pehle critic 0%, gate 0%: addedMetrics
// 6 par cap, LLM addedInRewrite jo chaahe gira de, normalize
// 12 par slice, basis 0%, swap 0%, sirf 1-line defenseTip +
// verify tag. Suggested metric bina defence candidate tak ja
// sakta tha, prep se chup-chaap gir bhi sakta tha.
//
// Rule ab code mein hai, prompt mein nahi: har suggested metric
// aur har suggested baseline ki EK prep entry lazmi, aur har
// entry par chaar slot — basis, defence, swap, verify — har
// slot usi metric ka naam le. Gate pehle naapta hai, phir
// deterministic repair missing/incomplete entry bhar deta hai
// (0-paid, koi alag LLM call nahi), phir dobara naapta hai.
// Repair ke baad bhi fail = ship nahi (caller throw/block).
// USP up: metric kata nahi, defence pakki hui.
import { buildBaselinePrepEntry } from '../agents/resume/validation/baselineMetric27Dec.js'

const arr = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v])
const clean = (v) => String(v || '').replace(/\s+/g, ' ').trim()
const norm = (v) => clean(v).toLowerCase()
export const DEFEND_SLOTS = ['basis', 'defence', 'swap', 'verify']

// Slot text usi metric ki baat kare: metric ka pehla number ya
// metric ka shuru ka hissa text mein ho. Copy-paste generic
// basis (doosre number wali) slot pass nahi karti.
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
 * Expected DEFEND items: writer bullets ke addedMetrics +
 * suggestedBaseline + prepDocEntries (suggested_metric /
 * suggested_baseline / redistributed) + redistributedMetrics.
 * Dedup kind+bullet+metric par — wahi metric do bullet par ho
 * to do entry (har bullet ki defence alag), ek bullet par
 * do baar declare ho to ek.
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

/** Ek expected item ki poori DEFEND entry (chaar slot pakke). */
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
    : writerBasis ? `Baseline "${metric}" humne add kiya hai — ${writerBasis} Ye suggested size hai, verified fact nahi.`
    : `Suggested metric "${metric}" humne is bullet ke kaam ke size par rakha hai${item.company ? ` (${item.company})` : ''} — ye suggested size hai, verified fact nahi; asal scope se mila kar hi rakhein.`
  const writerDefend = clean(item.metricDefend)
  const defence = mentionsMetric(writerDefend, metric) ? writerDefend
    : clean(base?.metricDefend) || `Interview mein "${metric}" ka scope, period aur source samjhayein — kya gina, kab se kab tak, aur aapka apna hissa kya tha; asal number alag ho to wahi bol dein.`
  const writerVerify = clean(item.metricVerify)
  const verify = mentionsMetric(writerVerify, metric) ? writerVerify
    : clean(base?.metricVerify) || `Please check: "${metric}" asal scope se match karta hai ya nahi? Bhejne se pehle apne record se confirm karein, nahi to adjust ya hata dein.`
  const writerSwap = clean(item.swapInstruction)
  const swap = mentionsMetric(writerSwap, metric) ? writerSwap
    : `Swap: apna asal number "${metric}" se behtar ya alag ho to wahi laga dein; ye size tabhi rakhein jab scope interview mein defend kar saken.`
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
  // Pehle bulletId+metric exact, phir sirf metric (legacy entry
  // mein bulletId hota hi nahi tha).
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
 * Gate naap: coverage % (expected mein se kitne prep mein mile),
 * har slot ki coverage %, missing/incomplete list exact fix ke
 * saath. ship tabhi jab coverage 100% aur chaaro slot 100%.
 * Expected khaali ho to ship true (koi suggested metric hi nahi).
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
        fix: `Prep mein "${item.metric}" ki entry gayab hai — basis/defence/swap/verify ke saath entry jodo, metric mat katao.`,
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
      fix: `"${item.metric}" ki entry mein ${badSlots.join(', ')} slot khaali ya doosre number ka hai — har slot mein isi metric ka naam lekar likho.`,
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
 * Deterministic repair: har expected item ki poori entry banao,
 * maujood entry ke achhe slot rakho (LLM defenseTip metric ka
 * naam le to wahi defence), khaali slot bharo, gayab entry jodo.
 * Metric entry par koi cap nahi. Non-metric (keyword) entry
 * alag se cap ke saath bachi rehti hai.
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
    .filter((e, i) => !used.has(i) && entryMetric(e)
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

/** Prep doc (legacy shape) par gate + repair + dobara gate. */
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
 * Joined prep cards par wahi gate: card shape (basis/defence/
 * swapInstruction/verifyInstruction) pehle se chaar slot rakhta
 * hai, par suggested baseline card banta hi nahi tha — repair
 * gayab baseline/metric card jod deta hai, maujood card waisa
 * ka waisa rehta hai.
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
          ? 'SUGGESTED BASELINE — baseline humne add kiya hai, please check / swap / defend'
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
  // Finding / doosre card jo expected mein nahi, waisi ki waisi.
  cards.forEach((c, i) => { if (!used.has(i)) out.push(c) })
  const gateAfter = checkPrepDefendGate({ expected, entries: out })
  return { cards: out, gateBefore, gateAfter }
}

export default {
  DEFEND_SLOTS, collectExpectedDefendItems, buildDefendEntry,
  checkPrepDefendGate, repairPrepDefendEntries,
  applyPrepDefendGateToPrepDoc, applyPrepDefendGateToCards,
}
