/**
 * Overview repeat gate (27 Dec 2026). Overview suggestions used to come
 * repeated/templatized; anti-repetition was only a prompt line,
 * there was no code gate. This gate catches duplicate/near-
 * duplicate cards and steps inside one plan and replaces a duplicate step with a candidate-
 * specific step. Cross-candidate similarity cannot be measured on one
 * report in production, so personalizing a template title with
 * candidate context is the deterministic builder's job.
 */
// Round54: ['hello world'] array String() se similarity 1.0 fake banta
// tha, {x:1} already-tried '[object Object]' free-text ban jaata tha.
const norm = (t) => (typeof t === 'string' ? t : '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
export function fiveGrams(t) {
  const w = norm(t).split(' ').filter(Boolean)
  const s = new Set()
  for (let i = 0; i + 5 <= w.length; i++) s.add(w.slice(i, i + 5).join(' '))
  if (!s.size && w.length) s.add(w.join(' '))
  return s
}
export function textSimilarity(a, b) {
  const A = fiveGrams(a), B = fiveGrams(b)
  if (!A.size || !B.size) return 0
  let inter = 0
  for (const g of A) if (B.has(g)) inter++
  return inter / (A.size + B.size - inter)
}
const TEMPLATE_PHRASES = [
  'audit your current assets against domain standards',
  'review output against target criteria',
  'execute core milestone objectives with measurable weekly quotas',
  'track stage conversion gates to confirm advancement',
  'essential for advancing through your current hiring stage',
]
export function checkOverviewRepetition(planIn = {}) {
  const plan = planIn && typeof planIn === 'object' && !Array.isArray(planIn) ? planIn : {}
  const arrOf = (v) => (Array.isArray(v) ? v : [])
  const cards = [
    ...arrOf(plan.priorityActions),
    ...arrOf(plan.sevenDayQuickPlan),
    ...arrOf(plan.milestonePathway),
  ].filter((c) => c && typeof c === 'object' && !Array.isArray(c))
  const texts = cards.map((c) => [c.title, c.whyItMatters, c.whatToDo, c.action, c.goal,
    ...arrOf(c.steps), ...arrOf(c.actions)]
    .filter((x) => typeof x === 'string' && x).join(' '))
  const flags = []
  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      const sim = textSimilarity(texts[i], texts[j])
      if (sim >= 0.5) flags.push({ type: 'near_duplicate_card', i, j, similarity: Math.round(sim * 1000) / 10 })
    }
    for (const p of TEMPLATE_PHRASES) {
      if (norm(texts[i]).includes(p)) flags.push({ type: 'template_phrase', i, phrase: p })
    }
  }
  const steps = cards.flatMap((c) => [...(Array.isArray(c.steps) ? c.steps : []),
    ...(Array.isArray(c.actions) ? c.actions : [])])
    .filter((s) => typeof s === 'string' && s.trim())
  const seen = new Map()
  steps.forEach((s, idx) => {
    const k = norm(s)
    if (seen.has(k)) flags.push({ type: 'duplicate_step', i: seen.get(k), j: idx })
    else seen.set(k, idx)
  })
  return { pass: flags.length === 0, flags, cardCount: cards.length, stepCount: steps.length }
}
export function dedupeOverviewPlan(plan = {}, ctx = {}) {
  const seenSteps = new Set()
  let replaced = 0
  const fixList = (list, key) => (Array.isArray(list) ? list.map((card, ci) => {
    const items = Array.isArray(card?.[key]) ? card[key] : null
    if (!items) return card
    const next = items.map((s, si) => {
      const k = norm(s)
      const nearDup = [...seenSteps].some((prev) => textSimilarity(prev, s) >= 0.6)
      if (seenSteps.has(k) || nearDup) {
        replaced++
        const skill = (ctx.missingSkills || [])[replaced % Math.max(1, (ctx.missingSkills || []).length)] || ctx.targetRole || 'your target role'
        const company = ctx.presentCompany || 'your latest role'
        const freshVariants = [
          `For ${company}, write one dated proof line for ${skill} and attach it to card ${ci + 1} step ${si + 1} before sending the next application batch.`,
          `Take your ${skill} work at ${company} and write what changed because of it, in one plain line with a date.`,
          `Before the next batch, check two ${ctx.targetRole || 'target'} posts for ${skill} and note the exact words they use.`,
          `Say your ${skill} story from ${company} out loud once; cut any line you cannot back up with real work.`,
          `Write the ${skill} question a recruiter is most likely to ask you, and your honest two-line answer.`,
        ]
        let fresh = freshVariants[replaced % freshVariants.length]
        // The replacement itself must not become a duplicate: rotate variants; if it still
        // clashes, add the card/step anchor.
        for (let k = 1; k <= freshVariants.length && seenSteps.has(norm(fresh)); k++) {
          fresh = freshVariants[(replaced + k) % freshVariants.length]
        }
        if (seenSteps.has(norm(fresh))) fresh = `${fresh} (Card ${ci + 1}, step ${si + 1}.)`
        seenSteps.add(norm(fresh))
        return fresh
      }
      seenSteps.add(k)
      return s
    })
    return { ...card, [key]: next }
  }) : list)
  const out = { ...plan }
  out.priorityActions = fixList(plan.priorityActions, 'steps')
  out.top_actions = out.priorityActions
  out.sevenDayQuickPlan = fixList(plan.sevenDayQuickPlan, 'steps')
  out.milestonePathway = fixList(plan.milestonePathway, 'actions')
  out.strategicRoadmap = out.milestonePathway
  out.roadmap = out.milestonePathway
  out.overview_repeat_check = { ...checkOverviewRepetition(out), replacedSteps: replaced }
  return out
}
export default { checkOverviewRepetition, dedupeOverviewPlan, textSimilarity }

// ---- Point 6 (27 Dec 2026 IST, audit): alreadyTried repeat repair ----
// What the candidate already tried coming again in the plan is the biggest
// credibility hit. The questionnaire's 6 real options are tied to concepts;
// "Other: <free text>" is caught by token-overlap.
// Repair replaces the step with next-level work (why it did not work,
// measure, change one thing) — never the same work again. Cost 0:
// code gate + code repair, no LLM call.
export const ALREADY_TRIED_CONCEPTS = [
  { id: 'resume_ats', value: 'Rewrote resume for ATS',
    detect: /\b(rewrite|rewrote|redo|revise|update|optimi[sz]e|fix|tailor|rework|refresh|improve|polish|add keywords? (to|in)|keyword[- ]?(stuff|optimi[sz]e))\b[^.]{0,60}\b(resume|cv|ats)\b|\b(resume|cv)\b[^.]{0,40}\b(rewrite|revise|update|optimi[sz]e|tailor|ats[- ]?friendly|keywords?)\b|\bats[- ]?(friendly|optimi[sz]e|keywords?)\b/i },
  { id: 'linkedin', value: 'Optimized LinkedIn profile',
    detect: /\b(optimi[sz]e|fix|update|revamp|improve|polish|rewrite|complete)\b[^.]{0,50}\blinkedin\b|\blinkedin\b[^.]{0,40}\b(profile|headline|about|banner|optimi[sz]e|fix|update)\b/i },
  { id: 'volume', value: 'Increased application volume',
    detect: /\b(apply|applied|applying|applications?)\b[^.]{0,40}\b(more|many|100|200|daily|every day|volume|mass|bulk)\b|\b(increase|boost|raise|double)\b[^.]{0,30}\b(application|applying|volume)\b|\bmore applications\b/i },
  { id: 'outreach', value: 'Reached out to recruiters/vendors',
    detect: /\b(message|messaged|dm|reach(ed)? out|contact|email|write|wrote)\b[^.]{0,50}\b(recruiters?|hiring managers?|vendors?)\b|\b(recruiter|hiring manager)\b[^.]{0,30}\b(outreach|messages?|dms?)\b/i },
  { id: 'mock', value: 'Practiced mock technical/HR interviews',
    detect: /\bmock\b[^.]{0,30}\b(interviews?|practice|rounds?)\b|\bpracti[cs]e\b[^.]{0,30}\b(interviews?|mock)\b|\binterview practice\b/i },
  { id: 'course', value: 'Course or certificate',
    detect: /\b(take|took|complete|finish|enrol+|do|get)\b[^.]{0,40}\b(course|certificate|certification)\b|\b(course|certification)\b[^.]{0,30}\b(complete|finish|enrol+)\b/i },
]
// Next-level framing is not a repeat: measuring / why it failed / changing one thing
// is real new work, so the detector leaves it alone.
const NEXT_LEVEL_RE = /\b(already (tried|did|done)|you (already|tried)|why it (did not|didn't|has not)|measure|compare (the )?results?|what changed|which (one|version) (worked|got)|stop (doing|repeating)|instead of (repeating|doing)|do not repeat|don't repeat|next level|one variable|change only one)\b/i

export function triedConceptsOf(alreadyTried = []) {
  const list = (Array.isArray(alreadyTried) ? alreadyTried
    : (typeof alreadyTried === 'string' ? [alreadyTried] : []))
    .map((t) => (typeof t === 'string' ? t : '').trim()).filter(Boolean)
  const concepts = []
  const freeText = []
  for (const item of list) {
    if (/nothing structured yet/i.test(item)) continue
    const hit = ALREADY_TRIED_CONCEPTS.find((c) =>
      item.toLowerCase() === c.value.toLowerCase() || c.detect.test(item))
    if (hit) { if (!concepts.includes(hit.id)) concepts.push(hit.id) }
    else {
      const text = item.replace(/^other:\s*/i, '').trim()
      if (text && !/^other$/i.test(text)) freeText.push(text)
    }
  }
  return { concepts, freeText }
}

const contentTokens = (t) => new Set(norm(t).split(' ')
  .filter((w) => w.length >= 5 && !['already', 'tried', 'twice', 'again', 'with', 'from', 'that', 'this'].includes(w)))

// Whether one text is an alreadyTried repeat. Returns concept id / 'other' / null.
export function alreadyTriedHit(text, triedIn = {}) {
  const tried = triedIn && typeof triedIn === 'object' && !Array.isArray(triedIn) ? triedIn : {}
  const t = typeof text === 'string' ? text : ''
  if (!t.trim() || NEXT_LEVEL_RE.test(t)) return null
  for (const id of tried.concepts || []) {
    const c = ALREADY_TRIED_CONCEPTS.find((x) => x.id === id)
    if (c && c.detect.test(t)) return id
  }
  for (const ft of tried.freeText || []) {
    const tokens = contentTokens(ft)
    if (tokens.size < 2) continue
    const hit = [...tokens].filter((w) => norm(t).includes(w.replace(/rewrote$/, 'rewrit'))).length
    if (hit >= Math.min(3, tokens.size)) return 'other'
  }
  return null
}

const PLAN_LISTS = [['priorityActions', 'steps'], ['sevenDayQuickPlan', 'steps'], ['milestonePathway', 'actions']]
const CARD_TEXT_FIELDS = ['title', 'whyItMatters', 'whatToDo', 'action', 'goal']

export function checkPlanAlreadyTried(plan = {}, alreadyTried = []) {
  const tried = triedConceptsOf(alreadyTried)
  const flags = []
  if (!tried.concepts.length && !tried.freeText.length)
    return { pass: true, flags, tried }
  for (const [listKey, stepKey] of PLAN_LISTS) {
    ;(plan[listKey] || []).forEach((card, ci) => {
      for (const f of CARD_TEXT_FIELDS) {
        const hit = card?.[f] && alreadyTriedHit(card[f], tried)
        if (hit) flags.push({ type: 'already_tried_repeat', list: listKey, card: ci, field: f, concept: hit })
      }
      ;(card?.[stepKey] || []).forEach((s, si) => {
        const hit = alreadyTriedHit(s, tried)
        if (hit) flags.push({ type: 'already_tried_repeat', list: listKey, card: ci, field: stepKey, step: si, concept: hit })
      })
    })
  }
  return { pass: flags.length === 0, flags, tried }
}

// Next-level replacement: not the same work again, the work after it —
// measure why it did not work, change one thing, add proof. A candidate
// anchor (skill/company/role) in every replacement, so it does not look generic.
function nextLevelStep(concept, ctx = {}, n = 0) {
  const skill = (ctx.missingSkills || [])[n % Math.max(1, (ctx.missingSkills || []).length)] || ctx.targetRole || 'your target role'
  const company = ctx.presentCompany || 'your latest role'
  const role = ctx.targetRole || 'target'
  const pools = {
    resume_ats: [
      `You already changed your resume once, so measure before touching it again: send the current version to ten ${role} posts, note which ones reply, and change only one variable after that.`,
      `Compare the results of the version you already sent against your older one: count calls per twenty applications for each, then keep the stronger opening line.`,
      `Stop repeating the same edit. Pick two live ${role} posts, mark the exact ${skill} words they ask for that your ${company} bullets already prove, and note the gap on paper first.`,
    ],
    linkedin: [
      `You already fixed your profile once, so measure it now: note profile views and recruiter messages for seven days, then change only one variable — the headline proof line.`,
      `Compare what changed after your last profile edit: which searches found you, and did any message mention ${skill}? Write the answer before editing anything again.`,
    ],
    volume: [
      `More applications already did not fix this, so measure quality instead: for the next ten ${role} posts, note the match level and reply for each, then change only one variable.`,
      `Stop repeating bulk applying. Pick five ${role} posts where your ${company} work matches closely and track replies per five, not per hundred.`,
    ],
    outreach: [
      `You already wrote to recruiters, so measure the replies first: count answers per ten messages, note which line got answers, and change only one variable in the next batch.`,
      `Compare the messages that got replies with the ones that did not; keep the proof line about ${skill} from ${company} and drop the rest.`,
    ],
    mock: [
      `You already practiced with a person, so measure the weak spot now: record one ${skill} answer from your ${company} work, listen once, and fix only the one place you stumbled.`,
      `Compare your last practice feedback with a fresh recording; note which question still breaks, and prepare that single answer with a real number.`,
    ],
    course: [
      `You already took a course, so prove it instead of taking another: write one dated proof line showing ${skill} used in your ${company} work, or mark it prep-verify honestly.`,
      `Measure what the certificate changed: list two ${role} posts asking for it and the exact proof each wants beyond the certificate name.`,
    ],
    other: [
      `You already tried this once, so measure what it changed before repeating it: write the before and after numbers, then change only one variable.`,
      `Stop repeating what did not move the result. Note why it did not work in one line, then pick the next level: proof of ${skill} from your ${company} work.`,
    ],
  }
  const pool = pools[concept] || pools.other
  return pool[n % pool.length]
}

export function repairPlanAlreadyTried(plan = {}, ctx = {}) {
  const tried = triedConceptsOf(ctx.alreadyTried || [])
  if (!tried.concepts.length && !tried.freeText.length)
    return { plan, repaired: 0, flags: [] }
  const out = JSON.parse(JSON.stringify(plan || {}))
  let repaired = 0
  const used = new Set()
  const fresh = (concept) => {
    let s = nextLevelStep(concept, ctx, repaired)
    for (let k = 1; k <= 6 && used.has(norm(s)); k++)
      s = nextLevelStep(concept, ctx, repaired + k)
    if (used.has(norm(s))) s = `${s} (Step ${repaired + 1}.)`
    used.add(norm(s)); repaired++
    return s
  }
  for (const [listKey, stepKey] of PLAN_LISTS) {
    if (!Array.isArray(out[listKey])) continue
    out[listKey] = out[listKey].map((card) => {
      if (!card || typeof card !== 'object') return card
      const next = { ...card }
      for (const f of ['title', 'whyItMatters', 'whatToDo', 'action', 'goal']) {
        const hit = next[f] && alreadyTriedHit(next[f], tried)
        if (hit) next[f] = f === 'title'
          ? `Next level after what you already tried: measure, then change one thing`
          : fresh(hit)
      }
      if (Array.isArray(next[stepKey]))
        next[stepKey] = next[stepKey].map((s) => {
          const hit = alreadyTriedHit(s, tried)
          return hit ? fresh(hit) : s
        })
      return next
    })
  }
  out.top_actions = out.priorityActions
  out.strategicRoadmap = out.milestonePathway
  out.roadmap = out.milestonePathway
  return { plan: out, repaired, flags: checkPlanAlreadyTried(out, ctx.alreadyTried).flags }
}

// Standing-rule rollback decision (pure, testable): after repair, if repeats did not
// drop, or duplicate/template rose, or the step count changed — then
// the old good state ships, with a flag.
export function decidePlanRollback(before = {}, after = {}) {
  const worsened = []
  if ((after.alreadyTriedRepeats ?? 0) > (before.alreadyTriedRepeats ?? 0))
    worsened.push(`alreadyTried repeats ${before.alreadyTriedRepeats}->${after.alreadyTriedRepeats}`)
  // Net quality: an alreadyTried repeat is a big improvement; in exchange,
  // a small rise in near-duplicate flags is not a rollback. Quality counts as
  // dropped only if the flag increase is bigger than the improvement.
  const repeatGain = Math.max(0, (before.alreadyTriedRepeats ?? 0)
    - (after.alreadyTriedRepeats ?? 0))
  if ((after.repeatFlags ?? 0) - (before.repeatFlags ?? 0) > repeatGain)
    worsened.push(`repeat flags ${before.repeatFlags}->${after.repeatFlags}`)
  if (after.stepCount !== before.stepCount)
    worsened.push(`step count ${before.stepCount}->${after.stepCount}`)
  if ((after.cardCount ?? 0) !== (before.cardCount ?? 0))
    worsened.push(`card count ${before.cardCount}->${after.cardCount}`)
  return { rollback: worsened.length > 0, worsened }
}

const planShape = (plan, alreadyTried) => {
  const rep = checkOverviewRepetition(plan)
  return { repeatFlags: rep.flags.length, stepCount: rep.stepCount,
    cardCount: rep.cardCount,
    alreadyTriedRepeats: checkPlanAlreadyTried(plan, alreadyTried).flags.length }
}

// One finalize: dedupe -> alreadyTried repair -> check again.
// Nobody will ignore overview_repeat_check.fail now: pass only
// when duplicate/template AND alreadyTried repeats are both 0; a leftover
// repeat becomes an admin flag (needsAdminReview), no silent ship.
export function finalizeOverviewPlan(plan = {}, ctx = {}) {
  const deduped = dedupeOverviewPlan(plan, ctx)
  const before = planShape(deduped, ctx.alreadyTried || [])
  const { plan: repairedPlan, repaired } = repairPlanAlreadyTried(deduped, ctx)
  const after = planShape(repairedPlan, ctx.alreadyTried || [])
  const decision = decidePlanRollback(before, after)
  const finalPlan = decision.rollback ? deduped : repairedPlan
  const repCheck = checkOverviewRepetition(finalPlan)
  const triedCheck = checkPlanAlreadyTried(finalPlan, ctx.alreadyTried || [])
  finalPlan.overview_repeat_check = {
    ...repCheck,
    pass: repCheck.pass && triedCheck.pass,
    replacedSteps: deduped.overview_repeat_check?.replacedSteps || 0,
    alreadyTried: { concepts: triedCheck.tried.concepts,
      freeTextCount: triedCheck.tried.freeText.length,
      repeatsBefore: before.alreadyTriedRepeats,
      repeatsAfter: triedCheck.flags.length,
      repairedSteps: decision.rollback ? 0 : repaired,
      flags: triedCheck.flags },
    repairRolledBack: decision.rollback,
    rollbackReasons: decision.worsened,
  }
  if (!finalPlan.overview_repeat_check.pass || decision.rollback) {
    finalPlan.needsAdminReview = true
    finalPlan.adminFlags = [...(finalPlan.adminFlags || []), {
      kind: decision.rollback ? 'plan_repair_rolled_back' : 'plan_repeat_unresolved',
      action: decision.rollback
        ? `Plan repair looked like it dropped quality (${decision.worsened.join('; ')}), rolled back to the old state. Admin please check by hand.`
        : `A repeat is left in the plan (duplicate/template ${repCheck.flags.length}, alreadyTried repeat ${triedCheck.flags.length}). Exact fault(s): ${[...repCheck.flags, ...triedCheck.flags].slice(0, 6).map((f) => JSON.stringify(f)).join('; ')}. Expected fix: change only the named card/step (next-level step for alreadyTried concepts, never the same suggestion again), then re-check. Admin please fix before sending.`,
    }]
  }
  return finalPlan
}

// Diagnosis firstAction gate bypass closed (audit Point 6): if firstTest is an
// alreadyTried repeat it becomes next-level (cause/why unchanged); if the
// Day-1 card's same step clashes, the Day-1 step changes — the first
// step only once, not the same in two places.
export function resolveFirstActionClash({ firstAction = null,
  sevenDayQuickPlan = [], alreadyTried = [], ctx = {} } = {}) {
  const flags = []
  let repaired = 0
  let fa = firstAction ? { ...firstAction } : firstAction
  const tried = triedConceptsOf(alreadyTried)
  const hit = fa?.title && alreadyTriedHit(fa.title, tried)
  if (hit) {
    flags.push({ type: 'first_action_already_tried', concept: hit })
    fa = { ...fa, title: nextLevelStep(hit, ctx, 0),
      originalFirstTestAction: fa.title, reframedNextLevel: true }
    repaired++
  }
  let plan7 = Array.isArray(sevenDayQuickPlan) ? sevenDayQuickPlan : []
  if (fa?.title && plan7[0] && Array.isArray(plan7[0].steps)) {
    const day1 = { ...plan7[0] }
    let changed = false
    day1.steps = day1.steps.map((s, si) => {
      const dup = textSimilarity(s, fa.title) >= 0.45
        || (hit && alreadyTriedHit(s, tried) === hit)
      if (!dup) return s
      changed = true; repaired++
      flags.push({ type: 'day1_first_action_clash', step: si })
      return nextLevelStep(hit || 'other', ctx, si + 1)
    })
    if (changed) plan7 = [day1, ...plan7.slice(1)]
  }
  return { firstAction: fa, sevenDayQuickPlan: plan7, flags, repaired }
}
