// Crafture prep brief (24 Dec 2026): concept-level learning only —
// strongest signals first, risk-prioritised claim defence, aggregated
// gaps, easiest-first questions with why-asked, a short time-boxed
// plan. Original Crafture structure/wording. Difference by design:
// every question carries a good-answer skeleton (structure only, the
// candidate fills real facts), suggested metrics/skills keep their
// basis/defence/swap/verify USP, and the doc stays compact — no
// repetition wall, no generic resource list, no panic-sized plan.
// Deterministic code, 0 paid calls; nothing here invents a fact:
// signals come from resume bullets, risks from suggested/unverified
// claims, gaps from JD-missing/prep-verify lists.

// Round53: arr() string ko [string] aur clean() array/object ko
// 'SQL,Python'/'[object Object]' bana deta tha — prep doc mein fake
// claim/skill. Sirf asal array/plain/string (number sirf text lane).
const arr = (v) => (Array.isArray(v) ? v : [])
const plain = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null)
const clean = (v) => (typeof v === 'string' ? v
  : typeof v === 'number' && Number.isFinite(v) ? String(v) : '')
  .replace(/\s+/g, ' ').trim()
const str = (v) => (typeof v === 'string' ? clean(v) : '')
const hasNumber = (t) => /\d/.test(str(t))

const DIFFICULTY_ORDER = { easy: 0, medium: 1, hard: 2 }

function bulletText(b) {
  if (!plain(b)) return ''
  return str(b.rewritten) || str(b.rewrittenText) || str(b.text) || str(b.original)
}
function originalText(b) {
  if (!plain(b)) return ''
  return str(b.original) || str(b.originalText)
}

/** Strongest signals: original-number bullets first, then tool-dense. */
export function strongestSignals(opts = {}) {
  const { resume = null, linkedin = null } = plain(opts) || {}
  const max = Number.isInteger(opts?.max) && opts.max >= 0 && opts.max <= 20 ? opts.max : 5
  const bullets = arr(plain(resume)?.bullets).filter(plain)
  const scored = bullets.map((b, i) => {
    const orig = originalText(b)
    const text = bulletText(b)
    let score = 0
    if (hasNumber(orig)) score += 4 // candidate's own number, not suggested
    if (arr(b.addedKeywords).length) score += 1
    if (/\b(?:SQL|Python|Excel|Tableau|Power BI|AWS|Azure|React|Node|Epic|EHR|Salesforce|HubSpot|Workday|SAP)\b/i.test(text)) score += 2
    if (b.isCurrentRole === true) score += 1
    if (b.section === 'projects') score -= 1
    return { bulletId: typeof b.bulletId === 'string' || typeof b.bulletId === 'number' ? b.bulletId : null,
      company: str(b.company), text, score, i,
      evidence: hasNumber(orig) ? 'your own number in the original bullet'
        : 'named tools/work in the bullet' }
  }).filter((s) => s.text.length >= 30)
    .sort((a, b) => b.score - a.score || a.i - b.i)
  const signals = scored.slice(0, max).map((s) => ({
    bulletId: s.bulletId, company: s.company, signal: s.text, evidence: s.evidence,
  }))
  const li = plain(linkedin)
  if (li?.dataAvailable === true && typeof li.score === 'number'
    && Number.isFinite(li.score) && li.score >= 75 && li.score <= 100) {
    signals.push({ bulletId: null, company: '',
      signal: `LinkedIn profile scores ${li.score} with ${arr(li.truthIssues).length} truth issue(s) — recruiter search should find you.`,
      evidence: 'one-score LinkedIn audit' })
  }
  return signals.slice(0, max)
}

/**
 * Claim cards: evidence -> what it implies -> likely probe.
 * Suggested metrics/findings and woven missing skills are the risky
 * claims; each keeps basis/defence/swap/verify (Crafture USP).
 */
export function claimCards(opts = {}) {
  const { resume = null } = plain(opts) || {}
  const cards = arr(plain(opts)?.cards).filter(plain)
  const out = []
  for (const c of cards) {
    const claim = str(c.metric) || (typeof c.metric === 'number' && Number.isFinite(c.metric) ? c.metric : '')
    if (claim === '') continue
    out.push({
      id: str(c.id) || `C-${String(out.length + 1).padStart(2, '0')}`,
      kind: str(c.kind), claim,
      risk: c.basisMissing === true ? 'high' : 'medium',
      evidence: str(c.suggested) || str(c.original),
      implied: c.kind === 'suggested_finding'
        ? 'You can explain how you found this and how you checked it.'
        : 'You know the scope, period and source behind this number.',
      probe: str(c.interviewQuestion) || `How did you get "${claim}"?`,
      basis: str(c.basis) || 'Basis not recorded — treat this as unverified until you confirm the real scope and source.',
      defence: str(c.defence) || 'Name the artefact, your part, and one decision; if you cannot, remove the claim before sending.',
      swap: str(c.swapInstruction) || 'Swap in your real number, or remove the claim.',
      verify: str(c.verifyInstruction) || 'Confirm this against your real work before the interview.',
      yourNumber: typeof c.yourNumber === 'string' || typeof c.yourNumber === 'number' ? c.yourNumber : null,
    })
  }
  const seen = new Set(out.map((c) => String(c.claim).toLowerCase()))
  for (const b of arr(plain(resume)?.bullets).filter(plain)) {
    for (const rawSkill of arr(b.wovenMissingSkills)) {
      const skill = str(rawSkill)
      if (!skill) continue
      const key = skill.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      out.push({
        id: `S-${String(out.length + 1).padStart(2, '0')}`,
        kind: 'woven_missing_skill', claim: skill, risk: 'high',
        evidence: bulletText(b),
        implied: `Hands-on ${skill} work, not just adjacent work.`,
        probe: `Walk me through where you used ${skill} yourself — what did you build or decide?`,
        basis: 'JD-demanded label woven only where your original bullet already touches this work; marked suggested-unverified.',
        defence: 'Name the artefact, your part, and one decision. If you have not used it hands-on, say so and remove it before sending.',
        swap: 'Keep only if true; otherwise remove the label and keep the underlying work.',
        verify: `Confirm honestly: have you used ${skill} in real work?`,
        yourNumber: null,
      })
    }
  }
  // Prep thin where metrics thin (Sahil 1 / Haswanth 2 cards live):
  // enrich from candidate's OWN existing claims — original-number
  // bullets first, then tool-dense bullets. No invented metric; these
  // are labelled original_claim, never counted as suggested metrics.
  if (out.length < 5) {
    const usedBullets = new Set(out.map((c) => clean(c.evidence).toLowerCase()))
    const candidates = arr(plain(resume)?.bullets).filter(plain)
      .map((b, i) => ({ b, i, orig: originalText(b), text: bulletText(b) }))
      .filter(({ text }) => text.length >= 40 && !usedBullets.has(text.toLowerCase()))
      .sort((a, b2) => (hasNumber(b2.orig) - hasNumber(a.orig)) || a.i - b2.i)
    for (const { b, orig, text } of candidates) {
      if (out.length >= 5) break
      const ownNumber = orig.match(/\$?\d[\d,.]*\s*(?:%|\+|x|k|m)?/i)?.[0]?.trim()
      out.push({
        id: `O-${String(out.length + 1).padStart(2, '0')}`,
        kind: 'original_claim',
        claim: ownNumber ? `Your own number: ${ownNumber}` : 'Your own claim (no suggested number added)',
        risk: ownNumber ? 'medium' : 'low',
        evidence: text,
        implied: ownNumber
          ? 'You can explain the scope, period and source behind your own number.'
          : 'You can walk through this work with a dated example and your exact part.',
        probe: ownNumber
          ? `How did you measure "${ownNumber}", and over what period?`
          : 'Walk me through this work: what was yours, what tool did you use, and what changed?',
        basis: 'Already in your original resume — Crafture added no number here.',
        defence: 'Use your real scope and source. Keep the number exactly as written; do not scale it up in the interview.',
        swap: 'No swap needed. Correct it only if your real number differs.',
        verify: 'Confirm this still matches your real work before sending.',
        yourNumber: ownNumber || null,
        bulletId: typeof b.bulletId === 'string' || typeof b.bulletId === 'number' ? b.bulletId : null,
      })
    }
  }
  const riskRank = { high: 0, medium: 1, low: 2 }
  return out.sort((a, b) => riskRank[a.risk] - riskRank[b.risk])
}

/** Aggregate gaps into themes instead of a flat repeated list. */
export function aggregateGaps(opts = {}) {
  const { prepVerify = [], missingSkills = [], unknowns = [] } = plain(opts) || {}
  const themes = new Map()
  const add = (theme, item) => {
    if (!themes.has(theme)) themes.set(theme, [])
    if (!themes.get(theme).some((x) => x.toLowerCase() === item.toLowerCase()))
      themes.get(theme).push(item)
  }
  const themeOf = (s) => {
    const t = String(s).toLowerCase()
    if (/\b(?:sql|python|excel|tableau|power bi|snowflake|dbt|aws|azure|kubernetes|docker|salesforce|hubspot|workday|sap|react|node|typescript|jira|confluence|looker|airflow)\b/.test(t))
      return 'Named tools — prove hands-on use or keep out'
    if (/\b(?:hedis|icd|hipaa|claims|payer|clinical|ehr|epic)\b/.test(t))
      return 'Domain depth — explain the workflow, not just the label'
    if (/\b(?:stakeholder|communication|leadership|collaboration|presentation)\b/.test(t))
      return 'Story proof — one dated example each'
    return 'JD labels to confirm'
  }
  for (const v of arr(prepVerify)) {
    const skill = str(plain(v)?.skill) || str(v)
    if (skill) add(themeOf(skill), skill)
  }
  for (const s of arr(missingSkills)) {
    const skill = str(plain(s)?.skill) || str(plain(s)?.name) || str(s)
    if (skill) add(themeOf(skill), skill)
  }
  const gaps = [...themes.entries()].map(([theme, items]) => ({
    theme, items: items.slice(0, 8), count: items.length,
    action: theme.startsWith('Named tools')
      ? 'For each: one real task you did in it, or it stays off the resume.'
      : theme.startsWith('Domain')
        ? 'Prepare a 60-second workflow walk-through per label you keep.'
        : 'Prepare one short example with a date, your part, and the result.',
  }))
  const unknownList = arr(unknowns).map(str).filter(Boolean).slice(0, 5)
  if (unknownList.length) gaps.push({
    theme: 'Diagnosis unknowns — answer these for yourself first',
    items: unknownList, count: unknownList.length,
    action: 'Write one honest line per unknown; do not guess in the interview.',
  })
  return gaps
}

const SKELETON = 'Good-answer skeleton: context (1 line) -> your part (not the team\'s) -> method/tool -> number and where it came from -> result -> one limit or what you would do next. Fill it with your real facts only.'

/** Easiest-first questions, each with difficulty + why it gets asked. */
export function prepQuestions(opts = {}) {
  const o = plain(opts) || {}
  const signals = arr(o.signals).filter(plain)
  const claims = arr(o.claims).filter(plain)
  const gaps = arr(o.gaps).filter(plain)
  const targetRole = str(o.targetRole)
  const qs = []
  if (signals[0] && str(signals[0].signal)) qs.push({
    difficulty: 'easy',
    question: 'Tell me about the work you are most proud of in your current or last role.',
    whyAsked: 'Opens almost every screen; your strongest signal should be the answer.',
    skeleton: SKELETON, anchor: str(signals[0].signal),
  })
  qs.push({
    difficulty: 'easy',
    question: `Why are you targeting ${targetRole || 'this role'} now?`,
    whyAsked: 'Checks direction and whether you will stay; vague answers end screens early.',
    skeleton: 'Good-answer skeleton: where you are -> what this role adds -> one proof you can do the core work -> why now. No salary or visa detail unless asked.',
    anchor: null,
  })
  for (const c of claims.slice(0, 6)) { if (!str(c.probe)) continue; qs.push({
    difficulty: c.risk === 'high' ? 'hard' : 'medium',
    question: str(c.probe),
    whyAsked: c.kind === 'woven_missing_skill'
      ? 'A JD label on the resume invites a hands-on check; adjacent work is not enough.'
      : 'Every suggested number must survive one follow-up about scope and source.',
    skeleton: SKELETON, anchor: str(c.evidence) || null,
    claimId: str(c.id) || null,
  }) }
  for (const g of gaps.filter((x) => !String(x.theme || '').startsWith('Diagnosis unknowns')).slice(0, 3)) {
    const items = arr(g.items).map(str).filter(Boolean)
    if (!items.length) continue
    qs.push({
      difficulty: 'medium',
      question: `How would you handle ${items[0]} work in the first month?`,
      whyAsked: 'Tests the gap honestly: a concrete first-month plan beats pretending depth.',
      skeleton: 'Good-answer skeleton: what you already know -> what you would check first -> who/what you would learn from -> first small deliverable. Say plainly what you have not done.',
      anchor: str(g.theme) || null,
    })
  }
  qs.push({
    difficulty: 'hard',
    question: 'What is the weakest part of your fit for this role?',
    whyAsked: 'Senior interviewers probe self-awareness; denial reads as risk.',
    skeleton: 'Good-answer skeleton: name one real gap -> evidence you are closing it -> how you would cover it in month one. Never name a core requirement you cannot do at all.',
    anchor: null,
  })
  return qs.sort((a, b) => DIFFICULTY_ORDER[a.difficulty] - DIFFICULTY_ORDER[b.difficulty])
    .slice(0, 10)
}

/** Short time-boxed plan. Cap 120 minutes — calm, finishable. */
export function timeBoxedPlan(opts = {}) {
  const claims = arr(plain(opts)?.claims).filter(plain)
  const linkedinAvailable = plain(opts)?.linkedinAvailable === true
  const high = claims.filter((c) => c.risk === 'high').length
  const blocks = [
    { minutes: 20, task: 'Swap/verify every suggested number: write your real number or remove the claim.' },
    { minutes: high ? 30 : 20, task: 'Say each claim card out loud once, using the skeleton. Record yourself if possible.' },
    { minutes: 25, task: 'Answer the easy + medium questions out loud; keep each answer under 2 minutes.' },
    { minutes: 15, task: 'Hard questions + gap plan: one honest line per gap, no bluffing.' },
    { minutes: 10, task: linkedinAvailable ? 'Final read: resume, LinkedIn and your answers must tell the same story (titles, dates, numbers).' : 'Final read: resume and your answers must tell the same story (titles, dates, numbers). LinkedIn was not assessed here.' },
  ]
  const total = blocks.reduce((n, b) => n + b.minutes, 0)
  return { totalMinutes: Math.min(total, 120), blocks,
    note: 'One sitting. If time is short, do block 1 and the easy questions first.' }
}

export function buildPrepBrief(opts = {}) {
  const o = plain(opts) || {}
  const name = str(o.name) || 'Candidate'
  const targetRole = str(o.targetRole)
  const cards = arr(o.cards).filter(plain)
  const { prepVerify = [], unknowns = [], resume = null,
    linkedin = null, missingSkills = [] } = o
  const commentResponse = str(o.commentResponse)
  const signals = strongestSignals({ resume, linkedin })
  const claims = claimCards({ cards, resume })
  const gaps = aggregateGaps({ prepVerify, missingSkills, unknowns })
  const questions = prepQuestions({ signals, claims, gaps, targetRole })
  const plan = timeBoxedPlan({ claims, questions, linkedinAvailable: plain(linkedin)?.dataAvailable === true })
  const startHere = [
    ...claims.filter((c) => c.risk === 'high').slice(0, 3)
      .map((c) => `Verify "${c.claim}" first — highest probe risk (${c.id}).`),
    ...(signals[0] ? ['Prepare your strongest-signal story (first question below).'] : []),
    ...(gaps[0] ? [`Close the top gap theme: ${gaps[0].theme} (${gaps[0].items.slice(0, 3).join(', ')}).`] : []),
  ].slice(0, 5)
  const metricCount = cards.filter((c) => c.kind !== 'suggested_finding').length
  const brief = { name, targetRole, signals, claims, gaps, questions, plan,
    startHere, metricCount, cardCount: cards.length,
    findingCount: cards.filter((c) => c.kind === 'suggested_finding').length }
  brief.markdown = renderPrepBriefMarkdown({ ...brief, commentResponse })
  brief.wordCount = brief.markdown.split(/\s+/).filter(Boolean).length
  return brief
}

const clip = (v, n) => { const t = clean(v); if (t.length <= n) return t; const cut = t.slice(0, n - 1); const sp = cut.lastIndexOf(' '); return `${sp > n * 0.6 ? cut.slice(0, sp) : cut}…` }
const SHORT_SKELETON = 'Good-answer skeleton: context -> your part -> method -> number + source -> result -> one limit.'

export function renderPrepBriefMarkdown(opts = {}) {
  const o = plain(opts) || {}
  const name = str(o.name) || 'Candidate'
  const targetRole = str(o.targetRole)
  const signals = arr(o.signals).filter(plain)
  const claims = arr(o.claims).filter(plain)
  const gaps = arr(o.gaps).filter(plain)
  const questions = arr(o.questions).filter(plain)
  const plan = plain(o.plan)
  const startHere = arr(o.startHere).map(str).filter(Boolean)
  const count = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0)
  const metricCount = count(o.metricCount)
  const cardCount = count(o.cardCount)
  const findingCount = count(o.findingCount)
  const commentResponse = str(o.commentResponse)
  const lines = []
  lines.push(`# ${name} — interview preparation${targetRole ? ` (${targetRole})` : ''}`, '')
  lines.push(`Suggested metrics: ${metricCount} (prep cards: ${cardCount}; suggested findings: ${findingCount}, labelled separately — a finding is not a metric).`)
  lines.push('SUGGESTED vs ACTUAL: every suggested number below is NOT your actual number yet. Swap in your real number, or remove what you cannot defend.', '')
  if (startHere.length) {
    lines.push('## Start here (short on time? only this)', '')
    startHere.forEach((s, i) => lines.push(`${i + 1}. ${s}`))
    lines.push('')
  }
  if (signals.length) {
    lines.push('## Your strongest signals — lead with these', '')
    for (const s of signals) { if (!str(s.signal)) continue; lines.push(`- ${str(s.signal)} _(evidence: ${str(s.evidence)}${str(s.company) ? `, ${str(s.company)}` : ''})_`) }
    lines.push('')
  }
  if (claims.length) {
    lines.push('## Claim cards — evidence, what it implies, likely probe', '')
    for (const c of claims) {
      lines.push(`### ${str(c.id)} — ${c.kind === 'suggested_finding' ? 'SUGGESTED FINDING (not a metric)' : c.kind === 'woven_missing_skill' ? 'SUGGESTED SKILL (unverified)' : c.kind === 'original_claim' ? 'YOUR OWN CLAIM (already in your resume)' : 'SUGGESTED'}: ${clean(c.claim)} [risk: ${['high','medium','low'].includes(c.risk) ? c.risk : 'medium'}]`)
      lines.push(`- Evidence: ${str(c.evidence)}`)
      lines.push(`- It implies: ${str(c.implied)}`)
      lines.push(`- Likely probe: ${str(c.probe)}`)
      lines.push(`- Basis: ${clip(c.basis, 240)}`)
      lines.push(`- Defence: ${clip(c.defence, 240)}`)
      lines.push(`- Swap: ${str(c.swap)}`)
      lines.push(`- Verify: ${clip(c.verify, 200)}`)
      if (clean(c.yourNumber)) lines.push(`- Your number: ${clean(c.yourNumber)}`)
      lines.push('')
    }
  } else {
    lines.push('_No suggested metric or unverified skill to defend — resume is already metric-dense or no defensible shape was found._', '')
  }
  if (gaps.length) {
    lines.push('## Gaps, grouped — close themes, not a long list', '')
    for (const g of gaps) {
      const items = arr(g.items).map(str).filter(Boolean)
      if (!str(g.theme) || !items.length) continue
      lines.push(`- **${str(g.theme)}** (${count(g.count) || items.length}): ${items.join('; ')}`)
      lines.push(`  Action: ${str(g.action)}`)
    }
    lines.push('')
  }
  if (questions.length) {
    lines.push('## Questions, easiest first — with why each is asked', '')
    questions.forEach((q, i) => {
      if (!str(q.question)) return
      lines.push(`${i + 1}. [${['easy','medium','hard'].includes(q.difficulty) ? q.difficulty : 'medium'}] ${str(q.question)}`)
      lines.push(`   Why asked: ${str(q.whyAsked)}`)
      // Full skeleton lives in structured data; markdown repeats a
      // short form so 10 questions do not become a repetition wall.
      lines.push(`   ${str(q.skeleton).startsWith('Good-answer skeleton: context') ? SHORT_SKELETON : clip(q.skeleton, 180) || SHORT_SKELETON}`)
      if (str(q.anchor)) lines.push(`   Anchor: ${clip(q.anchor, 140)}`)
    })
    lines.push('')
  }
  if (plan) {
    lines.push(`## Time-boxed plan — ${count(plan.totalMinutes)} minutes total`, '')
    for (const b of arr(plan.blocks).filter(plain)) {
      if (str(b.task)) lines.push(`- ${count(b.minutes)} min: ${str(b.task)}`)
    }
    if (str(plan.note)) lines.push(`- ${str(plan.note)}`, '')
  }
  if (commentResponse) lines.push('## Your comment, answered', '', commentResponse, '')
  return lines.join('\n')
}

export default { buildPrepBrief, renderPrepBriefMarkdown, strongestSignals,
  claimCards, aggregateGaps, prepQuestions, timeBoxedPlan }
