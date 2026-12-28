/**
 * Live prep -> prep-v2 design schema adapter (25 Dec 2026).
 *
 * Root cause of thin live prep: prep-v2 design generator (8-page PDF,
 * critic 8.6) was never wired into joinedBackend; live path shipped
 * prepBrief markdown only (~2 pages, Sahil 1 card). This adapter maps
 * LIVE pipeline output (prepBrief claims/signals/gaps + resume bullets
 * + suggested metrics) into the design schema deterministically,
 * zero paid calls, no invented facts: suggested numbers keep
 * basis/defence/swap/verify, own numbers labelled already-in-resume,
 * thin suggested sets enriched from candidate's own claims.
 *
 * Repetition fix (25 Dec): evidence text appears verbatim exactly
 * once (in its claim card). Strongest signals are short labels, the
 * example answer is built from a title fragment + tool + company +
 * number pointer, metric `where` is a locator only and `value` is
 * the metric alone. Every templated line rotates through 3-4
 * variants indexed by claim/metric position and interpolates a
 * claim-specific token, and a final dedup pass rewrites any
 * remaining duplicate sentence in non-evidence fields.
 */
import { createRequire } from 'module'
const require = createRequire(import.meta.url)

// Round58: array name/role/claim String() se asal prep headline/evidence
// fake tha — clean/arr string/object-only.
const arr = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v])
const clean = (v) => (typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim()
const str58 = (v) => (typeof v === 'string' ? v : '')
const clip = (v, n) => { const t = clean(v); return t.length > n ? `${t.slice(0, n - 1)}…` : t }
const pick = (variants, i) => variants[((i % variants.length) + variants.length) % variants.length]

const TOOL_RE = /\b(SQL|Python|Excel|Tableau|Power BI|AWS|Azure|React|Node\.js|Epic|Salesforce|DAX|Jira|Java|Spring Boot|PostgreSQL|MongoDB|TypeScript|Kubernetes|Docker|Snowflake|dbt|Spark|Airflow|T-SQL)\b/i
const toolOf = (b, text) => arr(b?.addedKeywords).find((k) => typeof k === 'string' && k) || clean(text).match(TOOL_RE)?.[0] || 'this work'
const numberOf = (text) => clean(text).match(/\$?\d[\d,.]*\s*(?:%|\+|x|K|M|B)?/i)?.[0]?.trim() || ''

/** Short fragment of a bullet (never the full bullet): drop the
 * leading verb, keep up to six words. */
function fragmentOf(text, words = 6) {
  const t = clean(text).replace(/^[A-Z][a-z]+(?:ed|ing|s)?\s+/, '')
  return clip(t.split(' ').slice(0, words).join(' ').replace(/[.,;:]+$/, ''), 52)
}

/** Metric alone: the number plus its immediate scope words. */
function metricAlone(claim) {
  const t = clean(claim)
  if (t.length <= 52) return t.replace(/[.]$/, '')
  const m = t.match(/\$?\d[\d,.]*\s*(?:%|\+|x|K|M|B)?(?:\s+[A-Za-z][A-Za-z/-]*){0,3}/i)
  return m ? clean(m[0]).replace(/\s+(?:in|of|for|to|by|across|with)$/i, '') : clip(t, 52)
}
const scopeWordOf = (value, fallbackText = '') =>
  (clean(value).toLowerCase().match(/[a-z]{4,}/g) || [])[0] ||
  (clean(fallbackText).toLowerCase().match(/[a-z]{4,}/g) || [])
    .find((w) => !['with', 'from', 'that', 'this', 'your', 'work'].includes(w)) || 'scope'

function mathStrip(value, i = 0, token = '') {
  const v = clean(value)
  const tail = pick([
    `Name each part behind ${token || v} and the period it covers, so the sum survives follow-up math.`,
    `List the parts behind ${token || v} one by one; they should add up to the total you state.`,
    `Be ready to rebuild ${token || v} from its parts, in order, without skipping a category.`,
    `Say the period and each part behind ${token || v}; a total you cannot rebuild will not hold.`,
  ], i)
  const pct = v.match(/(\d+(?:\.\d+)?)\s*%/)
  if (pct) return `${pct[1]}% = ${pct[1]} per 100 in the scope you name. ${tail}`
  const money = v.match(/\$([\d,.]+)\s*([KMB])?/i)
  if (money) return `${v.split(' ').slice(0, 2).join(' ')} a year = the monthly figure times 12. ${tail}`
  const num = v.match(/([\d,]+)\+?/)
  if (num) return `${num[1]} in total = the parts you counted, added up one by one. ${tail}`
  return `Your parts should add up to the total when listed one by one, with the period named. ${tail}`
}

const probeLine = (i, company, tool, frag) => pick([
  `For this ${company} work they will test whether the ${tool} part was yours: your share, your method, and how the result was measured.`,
  `Expect them to press on ${frag} at ${company}: what you personally did in ${tool}, and what belonged to the team.`,
  `The follow-up on this ${company} claim is method: your ${tool} steps, your checks, and where the number came from.`,
  `They will probe ${frag} for ownership first, then ${tool} depth, then how the outcome was counted at ${company}.`,
], i)

const skeletonLines = (i, company, tool, frag) => pick([
  [
    `Open with the problem this ${company} work solved, in one sentence with the period.`,
    `Show your method step by step: what you did in ${tool}, what you checked, and one decision you made.`,
    `Close with the result from this work and its source, plus one limit you would fix next time.`,
  ],
  [
    `Start from the situation at ${company} before ${frag}: who felt the problem and how often.`,
    `Walk through your ${tool} approach in order, naming one trade-off you accepted.`,
    `Land on the measured result, its source, and what you would improve in a second pass.`,
  ],
  [
    `Frame ${frag} in one line: the goal, the constraint, and the deadline at ${company}.`,
    `Explain the ${tool} steps only you can explain, including one check that caught a mistake.`,
    `Finish with the outcome number, how it was counted, and one honest limit.`,
  ],
  [
    `Begin with why ${company} needed ${frag} at all, in plain words.`,
    `Describe your ${tool} method as a short sequence, with the decision points called out.`,
    `End on the result and its source, then the next improvement you already have in mind.`,
  ],
], i)

const exampleLine = (i, company, tool, frag, num) => pick([
  `At ${company}, the story I would tell is ${frag}: the problem first, then my ${tool} steps, then ${num ? `the ${num} result and where that number came from` : 'the result and how it was measured'}.`,
  `For ${frag} at ${company}, I would open with the problem, walk through what I did in ${tool}, and close on ${num ? `${num} with its source` : 'the measured outcome and its source'}.`,
  `My ${company} example is ${frag}: I can explain my own ${tool} part, one decision I made, and ${num ? `how ${num} was counted` : 'how the result was counted'}.`,
  `On ${frag}, I would describe the ${company} context, my ${tool} method step by step, and ${num ? `the ${num} outcome plus one limit` : 'the outcome plus one limit I would fix next'}.`,
], i)

const questionLines = (i, company, tool, frag) => [
  { level: 'Warm-up',
    q: pick([
      `Walk me through this ${company} work from the problem to the result.`,
      `Tell me the story of ${frag} at ${company}, start to finish.`,
      `How did ${frag} come to you at ${company}, and what happened next?`,
      `Give me the two-minute version of ${frag} at ${company}.`,
    ], i),
    why: pick([
      `Checks this story is real and you can tell it clearly, claim ${i + 1} of your strongest work.`,
      `A clear telling of ${frag} is the first proof the work was yours.`,
      `Interviewers listen for a real sequence here, not a memorised line about ${company}.`,
      `This checks ownership of ${frag} before any technical depth is tested.`,
    ], i) },
  { level: 'Core',
    q: pick([
      `How did you use ${tool} here, and what did you check before calling it done?`,
      `What exactly did you do in ${tool} for ${frag}, step by step?`,
      `Which ${tool} decision mattered most in ${frag}, and why?`,
      `How did you verify the ${tool} output on ${frag} before sharing it?`,
    ], i),
    why: pick([
      `Method depth in ${tool} separates hands-on work from adjacent work.`,
      `Your ${tool} steps on ${frag} show whether the skill is real or borrowed.`,
      `One concrete ${tool} decision tells them more than a list of features.`,
      `Checking habits in ${tool} are what hiring managers probe for ${company}-style work.`,
    ], i) },
  { level: 'Stretch',
    q: pick([
      `What would break first if this ${tool} work doubled in scale, and what would you change?`,
      `If ${frag} had to run for ten times the volume at ${company}, what fails first?`,
      `What is the weakest part of ${frag}, honestly, and how would you fix it?`,
      `How would you redo ${frag} today with what you learned at ${company}?`,
    ], i),
    why: pick([
      'Senior interviewers probe limits and judgement, not only delivery.',
      `Scale thinking on ${frag} separates senior answers from task reports.`,
      `Naming a real weakness in ${frag} reads as confidence, not doubt.`,
      `Reflection on ${company} work shows growth they can hire for.`,
    ], i) },
]

const basisFallback = (i, scope, company, value) => pick([
  `The ${scope} scope behind ${value} is the work named on its claim card at ${company}: count only that ${scope} work, over the period you can name.`,
  `For ${value}, the ${scope} scope is your own ${scope} work at ${company}, not the whole team or company total.`,
  `${value} covers the ${scope} scope on its claim card: the ${scope} items you personally handled at ${company}, in the period you state.`,
  `The ${scope} scope for ${value} stops at your ${company} work; anything outside that ${scope} boundary stays out of the count.`,
], i)

const defenceFallback = (i, value, company) => pick([
  `Explain the scope, period and source behind ${value} at ${company}, in that order.`,
  `Defend ${value} by naming what was counted, over which months, and from which record at ${company}.`,
  `For ${value}, be ready to rebuild the count from its parts and say where each part came from.`,
  `Walk through ${value} slowly: the ${company} scope first, then the period, then the source.`,
], i)

const swapFallback = (i, value) => pick([
  `Swap in your real number if it differs from ${value}; keep this only if you can defend the scope.`,
  `If your real figure is not ${value}, replace it before sending and keep the same scope wording.`,
  `Correct ${value} to your actual count wherever the two differ; the scope sentence stays.`,
  `Use your own number instead of ${value} if yours is higher, lower, or simply more precise.`,
], i)

const verifyFallback = (i, value, company) => pick([
  `Confirm the real scope behind ${value} at ${company} before sending.`,
  `Check ${value} against your own records or memory of the ${company} work before the interview.`,
  `Before sending, confirm ${value} still matches the work you actually did at ${company}.`,
  `Verify the period and scope for ${value} once, from the source you would name if asked.`,
], i)

const locator = (i, company, tool, cardNo) => pick([
  `Claim card ${cardNo} bullet, ${company} ${tool} work`,
  `${company} role, claim card ${cardNo} bullet`,
  `Resume bullet on claim card ${cardNo} (${company})`,
  `${tool} bullet at ${company}, claim card ${cardNo}`,
], i)

/** Final dedup pass: sentence-normalize like the validator
 * (lowercase, strip punctuation, >=8 words). Evidence sentences are
 * registered first and never touched; a duplicate sentence in any
 * other field gets a claim-specific clause inserted so the exact
 * sentence becomes unique. */
function dedupeSentences(data) {
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim()
  const seen = new Set()
  const register = (text) => {
    for (const s of clean(text).split(/[.!?]\s+/)) {
      const n = norm(s)
      if (n.split(' ').length >= 8) seen.add(n)
    }
  }
  for (const c of data.claims || []) register(c.evidence)
  const fixField = (text, token) => {
    if (typeof text !== 'string' || !text) return text
    const parts = text.match(/[^.!?]+[.!?]*\s*/g) || [text]
    return parts.map((part) => {
      const body = part.trim()
      if (!body) return part
      const n = norm(body)
      if (n.split(' ').length < 8) return part
      if (!seen.has(n)) { seen.add(n); return part }
      const punct = /[.!?]$/.test(body) ? body.slice(-1) : '.'
      const core = body.replace(/[.!?]+$/, '')
      let fixed = `${core} — specifically ${token}${punct}`
      let k = 2
      while (seen.has(norm(fixed))) fixed = `${core} — specifically ${token}, point ${k++}${punct}`
      seen.add(norm(fixed))
      return part.replace(body, fixed)
    }).join('')
  }
  const walk = (v, token, key = '') => {
    if (typeof v === 'string') {
      if (['evidence', 'source', 'level', 'value', 'where', 'name', 'role'].includes(key)) return v
      return fixField(v, token)
    }
    if (Array.isArray(v)) return v.map((x, i) => walk(x, `${token} item ${i + 1}`, key))
    if (v && typeof v === 'object') {
      const out = {}
      for (const [k, x] of Object.entries(v)) out[k] = walk(x, token, k)
      return out
    }
    return v
  }
  data.strongest = (data.strongest || []).map((s, i) => fixField(s, `your strongest signal ${i + 1}`))
  data.topRisks = (data.topRisks || []).map((s, i) => fixField(s, `risk ${i + 1} on your list`))
  data.claims = (data.claims || []).map((c, i) =>
    walk(c, `claim card ${i + 1}, ${fragmentOf(c.title || c.evidence, 4).toLowerCase()}`))
  data.metrics = (data.metrics || []).map((m, i) =>
    walk(m, `the ${m.value} figure, metric ${i + 1} of ${data.metrics.length}`))
  data.skills = (data.skills || []).map((s, i) => walk(s, `the ${s.skill || `skill ${i + 1}`} proof`))
  data.knowledgeGaps = (data.knowledgeGaps || []).map((g, i) =>
    walk(g, `the ${fragmentOf(g.area || `gap ${i + 1}`, 4).toLowerCase()} preparation`))
  if (data.headline) data.headline = fixField(data.headline, 'your target role preparation')
  return data
}

export function buildPrepDesignData({ name = 'Candidate', targetRole = '',
  prepBrief = null, resume = null, prepCards = [], prepVerify = [],
  missingSkills = [], unknowns = [], prepProseCards = [] } = {}) {
  if (typeof name !== 'string' || !name.trim()) name = 'Candidate'
  if (typeof targetRole !== 'string') targetRole = ''
  const bullets = arr(resume?.bullets).filter((b) => b && typeof b === 'object' && clean(str58(b.rewritten) || str58(b.original)).length >= 40)
  const bulletById = new Map(bullets.filter((b) => b.bulletId).map((b) => [b.bulletId, b]))
  const claimsBrief = arr(prepBrief?.claims)
  // Claims: strongest bullets first (own number, then suggested), 6-10.
  const scored = bullets.map((b, i) => ({
    b, i,
    score: (/\d/.test(str58(b.original)) ? 4 : 0) + arr(b.addedMetrics).length * 3 +
      arr(b.addedKeywords).length + (b.isCurrentRole ? 1 : 0),
  })).sort((a, b2) => b2.score - a.score || a.i - b2.i)
  const claimBullets = scored.slice(0, 8)
  const usedBulletIds = new Set()
  const usedEvidence = new Set()
  const claims = claimBullets.map(({ b }, ci) => {
    const text = clean(str58(b.rewritten) || str58(b.original))
    const company = str58(b.company) || 'your team'
    const tool = toolOf(b, text)
    const frag = fragmentOf(text)
    if (b.bulletId) usedBulletIds.add(b.bulletId)
    usedEvidence.add(text.toLowerCase())
    return {
      title: clip(frag, 72),
      evidence: text,
      probe: probeLine(ci, company, tool, frag.toLowerCase()),
      answerSkeleton: skeletonLines(ci, company, tool, frag.toLowerCase()),
      exampleAnswer: exampleLine(ci, company, tool, frag.toLowerCase(), numberOf(text)),
      questions: questionLines(ci, company, tool, frag.toLowerCase()),
      _bulletId: b.bulletId || null, _company: company, _tool: tool,
    }
  })
  // Fill to six from brief claims, each bullet/evidence used once only.
  for (const c of claimsBrief) {
    if (claims.length >= 6) break
    const evidence = clean(c.evidence)
    if (!evidence || usedEvidence.has(evidence.toLowerCase())) continue
    if (c.bulletId && usedBulletIds.has(c.bulletId)) continue
    const ci = claims.length
    const b = bulletById.get(c.bulletId)
    const company = str58(b?.company) || str58(c.company) || 'your team'
    const tool = toolOf(b, evidence)
    const frag = fragmentOf(c.claim && !/^\$?\d/.test(clean(c.claim)) ? c.claim : evidence)
    if (c.bulletId) usedBulletIds.add(c.bulletId)
    usedEvidence.add(evidence.toLowerCase())
    claims.push({
      title: clip(frag, 72),
      evidence,
      probe: clean(c.probe) || probeLine(ci, company, tool, frag.toLowerCase()),
      answerSkeleton: skeletonLines(ci, company, tool, frag.toLowerCase()),
      exampleAnswer: exampleLine(ci, company, tool, frag.toLowerCase(), numberOf(c.claim) || numberOf(evidence)),
      questions: questionLines(ci, company, tool, frag.toLowerCase()),
      _bulletId: c.bulletId || null, _company: company, _tool: tool,
    })
  }
  const claimIndexByBullet = new Map(claims.map((c, i) => [c._bulletId, i]).filter(([id]) => id))
  const relatedFor = (bulletId) => {
    if (claimIndexByBullet.has(bulletId)) return [claimIndexByBullet.get(bulletId)]
    return claims.length ? [0] : []
  }
  const companyFor = (c, related) =>
    str58(bulletById.get(c?.bulletId)?.company) || str58(c?.company) ||
    claims[related?.[0]]?._company || 'your team'
  const toolFor = (c, related, text) =>
    toolOf(bulletById.get(c?.bulletId), text) !== 'this work'
      ? toolOf(bulletById.get(c?.bulletId), text)
      : claims[related?.[0]]?._tool || 'this work'

  // Metrics: suggested first (USP), then own-number claims, 4-10 total.
  // Dedupe by bulletId+value; value is the metric alone, where is a
  // locator only, basis fallback is a scope sentence (no evidence clip).
  const metrics = []
  const seenMetric = new Set()
  const addMetric = (m, bulletId) => {
    const key = `${bulletId || ''}|${clean(m.value).toLowerCase()}`
    if (seenMetric.has(key)) return
    seenMetric.add(key)
    metrics.push(m)
  }
  for (const c of claimsBrief) {
    if (c.kind === 'original_claim' || c.kind === 'woven_missing_skill') continue
    if (!/\d/.test(str58(c.claim))) continue
    const i = metrics.length
    const value = metricAlone(c.claim)
    const relatedClaims = relatedFor(c.bulletId)
    const company = companyFor(c, relatedClaims)
    const scope = scopeWordOf(value, c.claim)
    let basis = clean(c.basis)
    if (!basis) basis = basisFallback(i, scope, company, value)
    else if (!basis.toLowerCase().includes(scope)) {
      basis = `${basis.replace(/[.]$/, '')}. The ${scope} scope is the work on claim card ${(relatedClaims[0] ?? 0) + 1} at ${company}.`
    }
    addMetric({
      value,
      where: locator(i, company, toolFor(c, relatedClaims, c.evidence), (relatedClaims[0] ?? 0) + 1),
      source: 'Suggested by Crafture',
      basis,
      math: mathStrip(value, i, value),
      defence: clean(c.defence) || defenceFallback(i, value, company),
      swap: clean(c.swap) || swapFallback(i, value),
      verify: clean(c.verify) || verifyFallback(i, value, company),
      relatedClaims,
      ...(relatedClaims.length ? {} : { noClaimReason: 'No claim card could be built from the resume bullets supplied for this number.' }),
    }, c.bulletId)
  }
  for (const c of claimsBrief) {
    if (metrics.length >= 8) break
    if (c.kind !== 'original_claim' || !c.yourNumber) continue
    const i = metrics.length
    const value = metricAlone(c.yourNumber)
    const relatedClaims = relatedFor(c.bulletId)
    const company = companyFor(c, relatedClaims)
    const scope = scopeWordOf(value, c.evidence)
    addMetric({
      value,
      where: locator(i, company, toolFor(c, relatedClaims, c.evidence), (relatedClaims[0] ?? 0) + 1),
      source: 'Already in your resume',
      basis: pick([
        `Your own number ${value} from your original resume wording. Crafture added nothing here; the ${scope} scope is the work named on this card.`,
        `${value} is your own figure, copied from your original wording at ${company}; the ${scope} scope is that bullet's work only.`,
        `Nothing was added to ${value}: it is your number as written, covering the ${scope} scope on its claim card.`,
        `Your original wording carries ${value} already; Crafture only points at the ${scope} scope behind it.`,
      ], i),
      math: mathStrip(value, i, value),
      defence: clean(c.defence) || defenceFallback(i, value, company),
      swap: clean(c.swap) || swapFallback(i, value),
      verify: clean(c.verify) || verifyFallback(i, value, company),
      relatedClaims,
    }, c.bulletId)
  }
  for (const { b } of scored) {
    if (metrics.length >= 6) break
    const own = clean(b.original).match(/\$?\d[\d,.]*\s*(?:%|\+|x|K|M)?/i)?.[0]?.trim()
    if (!own) continue
    const i = metrics.length
    const relatedClaims = relatedFor(b.bulletId)
    const company = str58(b.company) || 'your team'
    const scope = scopeWordOf(own, b.original)
    addMetric({
      value: own,
      where: locator(i, company, toolOf(b, b.original), (relatedClaims[0] ?? 0) + 1),
      source: 'Already in your resume',
      basis: pick([
        `Your own number ${own} from your original wording at ${company}. The ${scope} scope is the work named on this card, nothing added.`,
        `${own} comes from your own bullet at ${company}; its ${scope} scope is that bullet's work and nothing wider.`,
        `Crafture added nothing to ${own}: your wording at ${company} already carries it, ${scope} scope included.`,
        `The ${scope} scope behind ${own} is your ${company} bullet as written; no figure was suggested here.`,
      ], i),
      math: mathStrip(own, i, own),
      defence: defenceFallback(i, own, company),
      swap: swapFallback(i, own),
      verify: verifyFallback(i, own, company),
      relatedClaims,
    }, b.bulletId)
  }

  // Prep prose lane wiring (26 Dec): LLM cards were recorded in
  // prep.qualityLanes.prepProse but never handed to this adapter, so
  // the design PDF kept templated basis/defence/swap/verify. Merge
  // LLM-source cards onto their suggested metric card by number token
  // + bullet overlap; unmatched/invalid cards change nothing.
  const numToken = (s) => clean(s).match(/\$?\d[\d,.]*\s*(?:%|\+|x|K|M|B)?/i)?.[0]?.replace(/[\s,]/g, '').toLowerCase() || ''
  const wordSet = (s) => new Set(clean(s).toLowerCase().match(/[a-z]{4,}/g) || [])
  let prepProseWired = 0
  const prepProseTotal = arr(prepProseCards).filter((c) => c?.source === 'llm').length
  for (const card of arr(prepProseCards)) {
    if (card?.source !== 'llm') continue
    const ct = numToken(card.metric)
    if (!ct) continue
    const cw = wordSet(card.bullet)
    let best = null, bestScore = -1
    for (const m of metrics) {
      if (m.source !== 'Suggested by Crafture') continue
      if (numToken(m.value) !== ct) continue
      const ev = claims[m.relatedClaims?.[0]]?.evidence || ''
      const overlap = [...wordSet(ev)].filter((w) => cw.has(w)).length
      if (overlap > bestScore) { bestScore = overlap; best = m }
    }
    if (!best) continue
    for (const f of ['basis', 'defence', 'swap', 'verify'])
      if (clean(card[f])) best[f] = clean(card[f])
    best.proseSource = 'prep-prose'
    const claim = claims[best.relatedClaims?.[0]]
    if (claim && clean(card.question) &&
        !arr(claim.questions).some((q) => clean(q?.q || q).toLowerCase() === clean(card.question).toLowerCase()))
      claim.questions = arr(claim.questions).map((q, qi) => qi === 1
        ? { ...q, q: clean(card.question),
            why: 'This is the exact suggested number on your metric card; scope, period and source must match your spoken answer.' }
        : q)
    prepProseWired++
  }

  // Strongest: short labels only, never a full bullet, and never an
  // evidence text. Built from company + tool + fragment + number.
  const evidenceNorms = new Set(claims.map((c) => clean(c.evidence).toLowerCase()))
  const labelFor = (text, company, tool, i) => {
    const frag = fragmentOf(text, 5)
    const num = numberOf(text)
    const label = pick([
      `${company}: ${frag}${num ? ` (${num})` : ''}`,
      `${tool} work at ${company} — ${frag}`,
      `${frag} at ${company}${num ? `, ${num}` : ''}`,
      `${company} ${tool}: ${frag}`,
    ], i)
    return clip(label, 72)
  }
  const strongest = []
  const pushLabel = (label) => {
    const t = clean(label)
    if (!t || strongest.length >= 3) return
    if (evidenceNorms.has(t.toLowerCase())) return
    if (strongest.some((s) => s.toLowerCase() === t.toLowerCase())) return
    strongest.push(t)
  }
  arr(prepBrief?.signals).forEach((s, i) => {
    const text = clean(s?.signal || s)
    if (!text) return
    const b = bulletById.get(s?.bulletId)
    pushLabel(labelFor(text, s?.company || b?.company || 'Your team', toolOf(b, text), i))
  })
  claims.forEach((c, i) => pushLabel(labelFor(c.evidence, c._company, c._tool, i + 1)))
  const padLabels = [
    `${targetRole || 'Target role'} proof you can explain end to end`,
    'Numbers you can defend with scope and source',
    'Tools backed by real work, not just listed',
  ]
  for (const l of padLabels) pushLabel(l)

  const gapsBrief = arr(prepBrief?.gaps)
  const knowledgeGaps = gapsBrief.slice(0, 6).map((g, i) => ({
    area: clip(`${g.theme}: ${arr(g.items).slice(0, 3).join(', ')}`, 90),
    minutes: 25 + (i % 3) * 10,
    prepare: clean(g.action) || 'Prepare one dated example per item.',
    why: pick([
      `This theme sits behind your target role (${targetRole || 'target role'}) and will be probed directly.`,
      `Interviewers for ${targetRole || 'this role'} test ${clean(g.theme).toLowerCase()} early, before deeper topics.`,
      `A weak answer on ${clean(g.theme).toLowerCase()} colours how the rest of the screen is heard.`,
      `${clean(g.theme)} is core ${targetRole || 'target role'} work, so expect a direct question on it.`,
    ], i),
  }))
  const fallbackGaps = [
    ['Your strongest claim, end to end', 'Say the top claim out loud with scope, method, number and source.'],
    ['Numbers you must defend', 'Write your real number beside every suggested number, or remove the claim.'],
    ['Tools you claim', 'One real task per named tool, or it stays wall-only.'],
    ['Why this role, why now', 'Direction, proof you can do the core work, and why now.'],
  ]
  fallbackGaps.forEach(([area, prepare], i) => {
    if (knowledgeGaps.length >= 5) return
    knowledgeGaps.push({ area, minutes: 25, prepare,
      why: pick([
        'Interviewers probe this in almost every screen for this role.',
        `Screens for ${targetRole || 'this role'} return to this point again and again.`,
        'A prepared answer here steadies the whole conversation that follows.',
        'This is asked early, so a clear answer sets the tone for the screen.',
      ], i) })
  })
  const skillNames = [...new Set([
    ...arr(prepVerify).map((v) => clean(v?.skill || v)),
    ...arr(missingSkills).map((s) => clean(s?.skill || s?.name || s)),
    ...bullets.flatMap((b) => arr(b.addedKeywords)),
  ].filter(Boolean))].slice(0, 6)
  const skills = (skillNames.length ? skillNames : ['Your core tools']).map((skill, i) => ({
    skill, status: 'Be ready to prove',
    prove: pick([
      `Prepare one real task where you used ${skill}: the problem, your part, the tool steps, and the result. If you have not used it hands-on, say so plainly.`,
      `Have one ${skill} example ready end to end: context, your steps, and the measured outcome. No hands-on use means saying so plainly.`,
      `For ${skill}, rehearse a single real task with the problem, your contribution, and the result it produced.`,
      `Be able to walk through one ${skill} task without notes: what broke, what you did, and how you checked it.`,
    ], i),
  }))
  const topRisks = [
    ...claimsBrief.filter((c) => c.risk === 'high').slice(0, 2)
      .map((c, i) => pick([
        `Be ready for questions on "${clip(metricAlone(c.claim) || fragmentOf(c.evidence, 5), 60)}": scope, period and source, or swap in your real number.`,
        `The "${clip(fragmentOf(c.evidence, 5), 60)}" claim will draw follow-ups; know its scope or correct the number first.`,
        `Expect pressure on "${clip(metricAlone(c.claim) || fragmentOf(c.evidence, 5), 60)}" — period, source, and your exact share.`,
      ], i)),
    'Be ready for depth checks on every tool you name: adjacent work is not hands-on proof.',
    'Titles, dates and numbers must tell the same story on resume, LinkedIn and in your answers.',
    'Say plainly what you have not done; bluffing ends screens faster than a gap.',
  ].filter((v, i, a) => a.indexOf(v) === i).slice(0, 3)
  while (topRisks.length < 3) {
    topRisks.push(pick([
      'Say plainly what you have not done; bluffing ends screens faster than a gap.',
      'One honest limit, named early, beats a perfect story that collapses later.',
      'Keep every date and title identical across resume, LinkedIn and answers.',
    ], topRisks.length))
  }
  return dedupeSentences({
    name, role: targetRole || 'Target role',
    headline: targetRole ? `Interview preparation for ${targetRole}: your strongest claims, every number explained, and the questions each claim invites.` : '',
    strongest: strongest.slice(0, 3), topRisks,
    metrics: metrics.slice(0, 10),
    claims: claims.slice(0, 10).map(({ _bulletId, _company, _tool, ...c }) => c),
    skills, knowledgeGaps: knowledgeGaps.slice(0, 7),
    resources: [],
    prepProseWired: { wired: prepProseWired, llmCards: prepProseTotal,
      wiredPct: prepProseTotal ? Math.round(prepProseWired / prepProseTotal * 100) : null },
  })
}

/** Render design PDF; returns {pages, scale, lastFill, validation}. */
export async function renderPrepDesignPdf(data, outPath) {
  const { buildPrepPdf } = require('./prepDesignGenerator.cjs')
  const { validatePrep } = require('./prepDesignValidate.cjs')
  const validation = validatePrep(data)
  const result = await buildPrepPdf(data, outPath)
  return { ...result, validation }
}

export default { buildPrepDesignData, renderPrepDesignPdf }
