/**
 * LinkedIn headline/about genericness critic (27 Dec 2026, critic audit
 * Point 5, Aditya approve 03:26 IST).
 *
 * State before: the code guard (~1,800+ lines) caught false claims, not generic
 * copy — LLM critic 0%, generic measured 30%. Whether the headline will stand in recruiter
 * search or not is judged for the first time here.
 *
 * Locked rules are bound into both prompt + code:
 * - Polish is not wrong — LinkedIn's job is recruiter search/notice.
 *   Only a false claim is a fault (invented title/skill/metric/date,
 *   false current job). The critic will never ask to cut for being
 *   polished/keyword-rich.
 * - Exact "Open to Work" required in every headline (code enforces).
 * - Only one final LinkedIn score goes to the candidate; the critic's
 *   genericScore is internal (stripped from the candidate payload;
 *   the name itself is *Score, so candidateStripSubScores removes it).
 *
 * Flow (audit pros): zero-paid code check first. If the copy is strong,
 * critic calls 0%. Only on a weak case (generic flag), a bounded
 * critic->specific-reprompt loop (max 2 rounds, round 2 = exact remaining faults);
 * ask for the exact fix — touch only the flagged field, the rest as it is.
 *
 * Standing rule 03:23 (fallback if quality falls): a critic fix applies only
 * when (a) validateGeneratedCopy (false-claim guard) passes,
 * (b) genericScore is better than the original, (c) proven-skill touches do not fall,
 * (d) Open to Work survives, (e) the about does not shrink. Otherwise old
 * headline/about rollback + admin flag. On critic fail/parse-fail,
 * old copy + degraded flag — not silent 0%.
 */
// Round69: array/object String() coercion se asal fake/crash nahi
import { garbleIn, cleanSectionText } from '../../services/sectionGarbleGuard28Dec.js'
import { toExactFault } from '../resume/validation/exactFaultContract.js'
const s69=(v)=>typeof v==='string'?v:(typeof v==='number'&&Number.isFinite(v)?String(v):'')
const norm = (t) => s69(t).toLowerCase().replace(/[^a-z0-9+#% ]+/g, ' ').replace(/\s+/g, ' ').trim()

// Generic/hollow phrases — could apply to any candidate.
export const LINKEDIN_GENERIC_PHRASES = [
  'results-driven', 'results driven', 'proven track record', 'dynamic professional',
  'passionate about', 'detail-oriented', 'detail oriented', 'team player',
  'hardworking', 'self-motivated', 'go-getter', 'thought leader',
  'cutting-edge', 'game-changing', 'synergistic', 'holistic approach',
  'robust skill set', 'diverse skill set', 'wide range of skills',
  'various tools and technologies', 'leveraging expertise',
  'drive business outcomes', 'deliver value', 'best-in-class',
  'world-class', 'seasoned professional', 'experienced professional',
  'skilled professional', 'dedicated professional', 'motivated professional',
  'seeking new opportunities', 'looking for new opportunities',
  'open to new opportunities', 'aspiring', 'enthusiast',
]
const WEAK_OPENER = /^\s*(aspiring|seeking|looking for|fresher|student|entry[-\s]level)\b/i

function touches(text, ctx = {}) {
  const n = ` ${norm(text)} `
  const hit = { skills: [], companies: [], metric: false, role: false }
  for (const s of (ctx.provenSkills || []).slice(0, 25)) {
    const k = norm(s)
    if (k.length >= 2 && (n.includes(` ${k} `) || n.includes(` ${k},`) || n.includes(` ${k}|`))) hit.skills.push(s)
  }
  for (const c of (ctx.companies || [])) {
    const k = norm(c)
    if (k.length >= 3 && n.includes(` ${k} `)) hit.companies.push(c)
  }
  hit.metric = /\d+\s*(%|x\b|k\b|m\b|hours?|days?|regions?|users?|teams?|departments?)/i.test(s69(text))
  const role = norm(ctx.targetRole)
  hit.role = role.length >= 3 && n.includes(` ${role} `) || (role.length >= 3 && n.trim().startsWith(role))
  hit.count = hit.skills.length + hit.companies.length + (hit.metric ? 1 : 0)
  return hit
}

function genericPhrasesIn(text) {
  const n = norm(text)
  return LINKEDIN_GENERIC_PHRASES.filter((p) => n.includes(norm(p)))
}

/**
 * Zero-paid code check. Headline swap-test: role alone is not specific
 * (it is in a template too) — need at least 2 proven-skill touches or
 * 1 skill + metric/company. About: at least 3 touches.
 */
export function checkLinkedInCopy({ headlines = [], aboutText = '' } = {}, ctx = {}) {
  // Lane E (28 Dec 2026): every flag carries exact fault + location
  // (headline[index]/about) + quote + touches present + proven items
  // still missing + expected fix, so the critic repair brief is
  // precise. A generic "add proven skills" brief named neither the
  // skills already present nor the ones to add, and about_no_metric
  // asked for a metric the brief never supplied (invent risk).
  const flags = []
  const proven = (ctx.provenSkills || []).filter(Boolean)
  const companies = (ctx.companies || []).filter(Boolean)
  const metrics = (ctx.metrics || []).filter(Boolean)
  const missingFrom = (t) => proven.filter((sk) => !t.skills.includes(sk)).slice(0, 8)
  const headlineChecks = (headlines || []).map((h, i) => {
    const text = s69(h?.headline || h?.text || h).trim()
    const t = touches(text, ctx)
    const phrases = genericPhrasesIn(text)
    const local = []
    const base = { field: 'headline', index: i, location: `headline[${i}]`, quote: text,
      touchesPresent: { skills: t.skills, companies: t.companies, metric: t.metric, role: t.role },
      provenSkillsMissing: missingFrom(t) }
    const push = (f) => local.push({ ...base, ...f, expected: f.fix })
    for (const g of garbleIn(text)) push({ type: `headline_garble_${g.kind}`, phrase: g.match, fix: `Rewrite headline ${i + 1} without the garbled wording "${g.match}": plain segments, balanced parentheses, no markdown, keep role, proven skills and "Open to Work".` })
    if (!/\bOpen to Work\b/.test(text)) push({ type: 'headline_no_open_to_work', fix: `Add the exact "Open to Work" at the end of headline ${i + 1}, within 220 chars; keep role and every proven skill already in it.` })
    if (text.length > 220) push({ type: 'headline_too_long', chars: text.length, overBy: text.length - 220, fix: `Headline ${i + 1} is ${text.length} chars, ${text.length - 220} over the 220 cap; cut a middle segment (not the role, not a proven skill, not "Open to Work") to land at or under 220.` })
    if (!t.role) push({ type: 'headline_no_target_role', fix: `Start headline ${i + 1} with the exact target role "${ctx.targetRole || 'target role'}" so it comes up in the recruiter filter; keep the proven skills after it.` })
    const weak = WEAK_OPENER.exec(text)
    if (weak) push({ type: 'headline_weak_opener', phrase: weak[0].trim(), fix: `Remove the exact weak opener "${weak[0].trim()}" from headline ${i + 1}; start with "${ctx.targetRole || 'target role'}" + a proven skill (${missingFrom(t).join(', ') || proven.join(', ') || 'none supplied — use only skills already in the headline'}).` })
    for (const p of phrases) push({ type: 'generic_phrase', phrase: p, fix: `Remove the exact phrase "${p}" from headline ${i + 1}; put ${missingFrom(t).length ? `a missing proven skill (${missingFrom(t).slice(0, 3).join(', ')})` : metrics.length ? `a supplied metric (${metrics[0]})` : 'a proven skill already named in the brief'} in that place. Invent nothing.` })
    if (t.count < 2) push({ type: 'headline_generic_swap', touches: t.count, fix: `Headline ${i + 1} could apply to any candidate: it touches ${t.count} specific item(s) (skills present: ${t.skills.join(', ') || 'none'}; companies: ${t.companies.join(', ') || 'none'}; metric: ${t.metric ? 'yes' : 'no'}), at least 2 required. Add from the proven skills not yet in it: ${missingFrom(t).join(', ') || '(none supplied)'}${companies.length && !t.companies.length ? `, or the company ${companies[0]}` : ''}${metrics.length && !t.metric ? `, or the supplied metric "${metrics[0]}"` : ''}. Only supplied items; invent nothing.` })
    flags.push(...local)
    return { index: i, text, touches: t, phrases, flags: local }
  })

  const about = s69(aboutText).trim()
  const at = touches(about, ctx)
  const aPhrases = genericPhrasesIn(about)
  const aboutFlags = []
  const aBase = { field: 'about', location: 'about', quote: about.slice(0, 240), chars: about.length,
    touchesPresent: { skills: at.skills, companies: at.companies, metric: at.metric, role: at.role },
    provenSkillsMissing: missingFrom(at) }
  const aPush = (f) => aboutFlags.push({ ...aBase, ...f, expected: f.fix })
  for (const g of garbleIn(about)) aPush({ type: `about_garble_${g.kind}`, phrase: g.match, fix: `Rewrite the About sentence carrying "${g.match}" in plain complete sentences: no markdown, balanced parentheses, same proven facts only.` })
  if (!about) aPush({ type: 'about_empty', fix: `About is empty (0 chars); build 1400-1800 chars in 3 parts from proven skills (${proven.slice(0, 8).join(', ') || 'none supplied'})${companies.length ? ` at ${companies.join(', ')}` : ''}${metrics.length ? ` and supplied metric(s): ${metrics.slice(0, 3).join('; ')}` : ''}. Invent nothing.` })
  else {
    if (about.length < 400) aPush({ type: 'about_too_short', fix: `About is only ${about.length} chars; grow it to 1400-1800 chars from proven work — add the missing proven skills (${missingFrom(at).join(', ') || 'none'})${companies.length ? `, company context (${companies.join(', ')})` : ''}${metrics.length ? `, supplied metric(s): ${metrics.slice(0, 3).join('; ')}` : ''}. Do not invent anything.` })
    for (const p of aPhrases) aPush({ type: 'generic_phrase', phrase: p, fix: `Remove the exact phrase "${p}" from the About; say the same thing with ${missingFrom(at).length ? `a missing proven skill (${missingFrom(at).slice(0, 3).join(', ')})` : companies.length ? `the company ${companies[0]}` : 'a supplied proven skill/company/metric'}. Invent nothing.` })
    if (at.count < 3) aPush({ type: 'about_generic_swap', touches: at.count, fix: `About could apply to any candidate: it touches ${at.count} specific item(s) (skills present: ${at.skills.join(', ') || 'none'}; companies: ${at.companies.join(', ') || 'none'}; metric: ${at.metric ? 'yes' : 'no'}), at least 3 required. Add from proven skills not yet in it: ${missingFrom(at).join(', ') || '(none supplied)'}${companies.length && !at.companies.length ? `, the company ${companies[0]}` : ''}${metrics.length && !at.metric ? `, supplied metric "${metrics[0]}"` : ''}. Only supplied items; invent nothing.` })
    if (!at.metric) aPush({ type: 'about_no_metric', fix: metrics.length
      ? `About has no numbered result; add exactly one supplied metric verbatim in context: ${metrics.slice(0, 3).join('; ')}. Do not change its number or invent another.`
      : 'About has no numbered result and NO metric was supplied in this brief: do NOT invent a number. Strengthen it only with the missing proven skills/company named in this brief and leave the metric out.' })
  }
  flags.push(...aboutFlags)

  const weights = { headline_no_open_to_work: 30, headline_too_long: 20, headline_no_target_role: 25, headline_weak_opener: 15, headline_generic_swap: 35, about_empty: 60, about_too_short: 25, about_generic_swap: 35, about_no_metric: 15, generic_phrase: 15 }
  // Generic % = the flagged share of the copy, cap 100. It is a measure, not a block.
  const genericScore = Math.min(100, flags.reduce((a, f) => a + (weights[f.type] || 10), 0))
  return {
    pass: flags.length === 0,
    flags: flags.map((f) => toExactFault({
      ...f,
      location: f.location || f.field,
      verbatimSpan: f.phrase || f.quote || '',
      ruleBroken: f.type,
      expectedFix: f.expected || f.fix,
    })),
    genericScore,
    headlineChecks: headlineChecks.map(({ index, touches: t, phrases }) => ({ index, skillTouches: t.skills.length, companyTouches: t.companies.length, metric: t.metric, role: t.role, phrases })),
    aboutCheck: { skillTouches: at.skills.length, companyTouches: at.companies.length, metric: at.metric, phrases: aPhrases, chars: about.length },
  }
}

/** Precise critic prompt — polish rule bound in, exact fix, touch-nothing-else. */
export function buildLinkedInCriticMessages({ headlines = [], aboutText = '', check, ctx = {} } = {}) {
  const system = [
    'You are a LinkedIn headline/about critic for ONE candidate. Return ONLY JSON.',
    'LOCKED RULE: a polished, keyword-rich profile is NOT a fault — LinkedIn exists for recruiter search and notice, like ATS for a resume. The ONLY fault is a false claim: invented title, invented skill, invented metric, invented date, or claiming a current job the candidate does not hold. Never ask to cut keywords, skills, or polish to look "more human".',
    'Every headline MUST contain the exact phrase "Open to Work" and stay within 220 characters, and must lead with the target role.',
    'Fix ONLY the flagged fields listed. Touch nothing else. Use ONLY the proven skills, companies and metrics supplied — invent nothing. Keep every proven skill already present.',
    'Each fix must be specific: exact replacement text for that headline, or exact replacement About text. No vague advice.',
    'JSON schema: {"headlineFixes":[{"index":0,"headline":"exact new headline"}],"aboutFix":"exact new about text or empty string if about not flagged"}',
  ].join('\n')
  const user = [
    `Target role: ${ctx.targetRole || ''}`,
    `Proven skills (only these may be named): ${(ctx.provenSkills || []).join(', ')}`,
    `Companies (only these may be named): ${(ctx.companies || []).join(', ')}`,
    `Supplied metrics (only these numbers may be added, verbatim, never invented or altered): ${(ctx.metrics || []).join('; ') || '(none supplied — add no number)'}`,
    `Headlines: ${JSON.stringify((headlines || []).map((h) => String(h?.headline || h?.text || h || '')))}`,
    `About (${s69(aboutText).length} chars): ${s69(aboutText).slice(0, 2600)}`,
    // Lane E repair brief: exact fault/location/quote/touches/
    // missing/expected per flag — nothing the checker measured is
    // dropped on the way to the repair model.
    'REPAIR BRIEF — fix ONLY these flagged faults, at the exact location each names, exactly as its expected fix says; touch nothing else:',
    ...(check?.flags || []).map((f, i) => `${i + 1}. FAULT: ${f.type}${f.phrase ? ` ("${f.phrase}")` : ''} | LOCATION: ${f.location || f.field} | CURRENT TEXT: ${JSON.stringify(f.quote || '')} | TOUCHES PRESENT: ${JSON.stringify(f.touchesPresent || {})} | PROVEN SKILLS MISSING THERE: ${(f.provenSkillsMissing || []).join(', ') || '(none)'} | EXPECTED FIX: ${f.expected || f.fix}`),
  ].join('\n')
  return [{ role: 'system', content: system }, { role: 'user', content: user }]
}

function parseJson(text) {
  if (!text || typeof text !== 'string') return null
  try { return JSON.parse(text) } catch { /* fall through */ }
  // Lane B: a fenced/prose-wrapped JSON fix is a small fault — extract
  // the object deterministically instead of rolling the repair back.
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fenced) { try { return JSON.parse(fenced[1]) } catch { /* fall through */ } }
  const start = text.indexOf('{'); const end = text.lastIndexOf('}')
  if (start >= 0 && end > start) {
    try { return JSON.parse(text.slice(start, end + 1)) } catch { return null }
  }
  return null
}

/**
 * Deterministic small-fault repair (Lane B, 28 Dec 2026). Order:
 * precise-brief LLM repair FIRST; this runs only when that repair
 * is unavailable, unparseable, or fails validation. Code fixes
 * what code can fix with certainty from supplied facts only:
 * exact "Open to Work" + 220 cap, weak opener / generic phrase
 * removal, missing proven skills appended to a generic headline,
 * supplied metric/proven skills appended to a thin About.
 * Invents nothing; caller re-checks + false-claim guard before ship.
 */
export function deterministicLinkedInRepair({ headlines = [], aboutText = '' } = {}, ctx = {}, deps = {}) {
  const applied = []
  const ensureOtw = typeof deps.ensureOtw === 'function' ? deps.ensureOtw : (h) => {
    let t = s69(h).trim()
    if (!/\bOpen to Work\b/.test(t)) t = t ? `${t} | Open to Work` : 'Open to Work'
    if (t.length > 220) {
      const room = 220 - ' | Open to Work'.length
      t = `${t.replace(/\s*\|?\s*Open to Work\b.*$/i, '').slice(0, room).replace(/\s+\S*$/, '').trim()} | Open to Work`
    }
    return t
  }
  const stripGeneric = (text, where) => {
    let out = s69(text)
    for (const phrase of LINKEDIN_GENERIC_PHRASES) {
      const re = new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
      if (re.test(out)) { out = out.replace(re, ''); applied.push(`removed generic phrase "${phrase}" from ${where}`) }
    }
    return out.replace(/\s{2,}/g, ' ').replace(/\s+([.,;:!?|])/g, '$1')
      .replace(/\|\s*\|/g, '|').replace(/^\s*[|,.-]+\s*/, '').trim()
  }
  const proven = (ctx.provenSkills || []).filter(Boolean)
  const newHeadlines = (headlines || []).map((h, i) => {
    let text = s69(h?.headline || h?.text || h).trim()
    const weak = WEAK_OPENER.exec(text)
    if (weak) {
      text = text.slice(weak[0].length).replace(/^\s*[|,.-]+\s*/, '').trim()
      applied.push(`removed weak opener "${weak[0].trim()}" from headline[${i}]`)
      if (ctx.targetRole && !norm(text).startsWith(norm(ctx.targetRole))) {
        text = text ? `${ctx.targetRole} | ${text}` : ctx.targetRole
      }
    }
    text = stripGeneric(text, `headline[${i}]`)
    { const c = cleanSectionText(text); if (c.applied.length) { text = c.text; applied.push(`cleaned garble/markdown in headline[${i}] (${c.applied.join('; ')})`) } }
    const t = touches(text, ctx)
    if (t.count < 2) {
      const missing = proven.filter((sk) => !t.skills.includes(sk)).slice(0, 2 - t.count)
      if (missing.length) {
        const core = text.replace(/\s*\|?\s*Open to Work\b.*$/i, '').trim()
        text = core ? `${core} | ${missing.join(', ')}` : missing.join(', ')
        applied.push(`appended proven skill(s) ${missing.join(', ')} to headline[${i}]`)
      }
    }
    const fixed = ensureOtw(text)
    if (fixed !== s69(h?.headline || h?.text || h).trim()) applied.push(`ensured Open to Work / 220 cap on headline[${i}]`)
    return typeof h === 'string' ? fixed : { ...h, headline: fixed }
  })
  let newAbout = stripGeneric(aboutText, 'about')
  { const c = cleanSectionText(newAbout); if (c.applied.length) { newAbout = c.text; applied.push(`cleaned garble/markdown in about (${c.applied.join('; ')})`) } }
  const at = touches(newAbout, ctx)
  const additions = []
  const missingSkills = proven.filter((sk) => !at.skills.includes(sk)).slice(0, 3)
  if ((newAbout.length < 400 || at.count < 3) && missingSkills.length) {
    additions.push(`My proven work includes ${missingSkills.join(', ')}${(ctx.companies || [])[0] && !at.companies.length ? ` at ${ctx.companies[0]}` : ''}.`)
  }
  if (!at.metric && (ctx.metrics || []).length) {
    additions.push(`One result from that work: ${String(ctx.metrics[0]).replace(/\.*$/, '')}.`)
  }
  if (additions.length) {
    newAbout = [newAbout, ...additions].filter(Boolean).join(' ')
    applied.push('appended supplied proven skill/company/metric sentence(s) to about')
  }
  return { headlines: newHeadlines, aboutText: newAbout, applied }
}

/**
 * Critic apply + 03:23 fallback. deps: generateFn (mock seam / gateway),
 * validateFn = validateGeneratedCopy (false-claim guard), ensureOtw.
 * If the copy is strong, calls 0%. If a fix drops quality, rollback + flag.
 */
export async function applyLinkedInCritic({ headlines = [], aboutRewrite = {} } = {}, ctx = {}, deps = {}) {
  const aboutText = s69(aboutRewrite?.fullText)
  const before = checkLinkedInCopy({ headlines, aboutText }, ctx)
  const base = {
    headlines, aboutRewrite,
    critic: { ran: false, callCount: 0, genericScore: { before: before.genericScore, after: before.genericScore }, flags: before.flags, rolledBack: false, degraded: false },
    adminFlags: [],
  }
  if (before.pass) return base
  const ensureOtw = typeof deps.ensureOtw === 'function' ? deps.ensureOtw : (h) => h
  const aboutFlagged = before.flags.some((f) => f.field === 'about')
  const skillTouchOf = (check) => check.headlineChecks.reduce((a, c) => a + c.skillTouches, 0) + check.aboutCheck.skillTouches
  const headlineTouchOf = (check) => check.headlineChecks.reduce((a, c) => a + c.skillTouches, 0)

  // Validate one candidate copy (both fields, headline-only, or
  // about-only). Lane B: acceptance is PER FIELD — a good headline
  // fix must not roll back because the About fix shrank, and vice
  // versa (all-or-nothing rollback wasted the repair).
  const evaluate = (candHeadlines, candAboutText) => {
    let hs = candHeadlines; let at = candAboutText; let guardOk = true
    if (typeof deps.validateFn === 'function') {
      const v = deps.validateFn({ headlines: hs, aboutText: at, about: { ...aboutRewrite, fullText: at } }, deps.profile || {}, deps.resumeContext || {})
      guardOk = (v.headlines || []).length >= (headlines || []).length && Boolean(v.aboutText)
      if (guardOk) {
        hs = (v.headlines || []).map((h, i) => (typeof headlines[i] === 'string' ? String(h.headline || h) : { ...headlines[i], ...(typeof h === 'object' ? h : {}), headline: ensureOtw(String(h.headline || h.text || h)) }))
        at = v.aboutText
      }
    }
    const after = checkLinkedInCopy({ headlines: hs, aboutText: at }, ctx)
    const otwOk = hs.every((h) => /\bOpen to Work\b/.test(String(h?.headline || h?.text || h || '')))
    const aboutNotShrunk = !aboutFlagged || at.length >= Math.min(aboutText.length, 400) * 0.6
    const headlineChanged = JSON.stringify(hs) !== JSON.stringify(headlines)
    const aboutChanged = at !== aboutText
    const touchesOk = skillTouchOf(after) >= skillTouchOf(before)
      || (headlineChanged && !aboutChanged && headlineTouchOf(after) >= headlineTouchOf(before))
      || (aboutChanged && !headlineChanged && after.aboutCheck.skillTouches >= before.aboutCheck.skillTouches)
    return {
      headlines: hs, aboutText: at, after, guardOk,
      better: guardOk && otwOk && aboutNotShrunk && touchesOk
        && after.genericScore < before.genericScore,
    }
  }
  const ship = (cand, criticExtra, adminFlags) => {
    const parts = cand.aboutText.split(/\n\n+/)
    const newAboutRewrite = cand.aboutText !== aboutText
      ? { ...aboutRewrite, fullText: cand.aboutText, charCount: cand.aboutText.length,
          professionalJourney: parts[0] || cand.aboutText,
          specializationAndProof: parts[1] || '',
          directionAndNetworking: parts.slice(2).join('\n\n'),
          hook: parts[0] || cand.aboutText,
          approachAndSkills: parts[1] || '',
          closingCta: parts.slice(2).join('\n\n'),
          callToAction: parts.slice(2).join('\n\n') }
      : aboutRewrite
    return {
      headlines: cand.headlines,
      aboutRewrite: newAboutRewrite,
      critic: { ...base.critic, ...criticExtra,
        genericScore: { before: before.genericScore, after: cand.after.genericScore },
        flagsAfter: cand.after.flags },
      adminFlags,
    }
  }
  // Deterministic tier: only after the precise-brief LLM repair is
  // unavailable / unparseable / not better. Ship it only if it
  // re-checks better behind the false-claim guard; else old copy.
  const deterministicTier = (reason, action) => {
    const det = deterministicLinkedInRepair({ headlines, aboutText }, ctx, deps)
    if (det.applied.length) {
      const cand = evaluate(det.headlines, det.aboutText)
      if (cand.better) {
        return ship(cand,
          { deterministicRepair: { applied: det.applied, reason } },
          [{ kind: 'linkedin_critic_review', severity: 'review', reason: 'deterministic_repair_applied',
             action: `LLM critic repair unavailable/not better (${reason}); deterministic small-fault repair applied: ${det.applied.join('; ')}. Generic ${before.genericScore}% -> ${cand.after.genericScore}%.` }])
      }
    }
    return { ...base, critic: { ...base.critic, degraded: true, rolledBack: true },
      adminFlags: [{ kind: 'linkedin_critic_review', severity: 'review', reason, action }] }
  }

  if (typeof deps.generateFn !== 'function') {
    return deterministicTier('critic_unavailable',
      'Headline/about has a generic flag but no critic call is available and deterministic repair did not improve it; old copy kept, admin to look.')
  }

  // Bounded critic->specific-reprompt->rewrite loop (Lane E, 28 Dec
  // night): one critic call that only partly repairs used to ship
  // the remainder flag-only. Now round 2 gets the EXACT remaining
  // faults (location/quote/expected, from checkLinkedInCopy on the
  // round-1 shipped candidate) and must fix only those; every
  // candidate is revalidated (false-claim guard + generic score +
  // touches + Open to Work + about-not-shrunk) before it can ship.
  // Deterministic repair runs ONLY after the loop fails to produce
  // a better copy; a remainder after round 2 ships flagged.
  const maxRounds = Math.max(1, Math.min(2, Number(deps.maxCriticRounds) || 2))
  let current = { headlines, aboutText, after: before }
  let best = null
  let attemptedScore = null
  const rounds = []
  base.critic.ran = true
  for (let round = 1; round <= maxRounds; round++) {
    const check = checkLinkedInCopy(
      { headlines: current.headlines, aboutText: current.aboutText }, ctx)
    if (!check.flags.length) break
    let parsed = null
    try {
      const response = await deps.generateFn({
        purpose: 'linkedin_analysis', task: 'linkedin_headline_about_critic',
        ...(deps.routing || {}), model: deps.model,
        messages: buildLinkedInCriticMessages({
          headlines: current.headlines, aboutText: current.aboutText,
          check, ctx }),
        temperature: 0.2, maxTokens: 2048,
        responseFormat: { type: 'json_object' }, timeoutMs: 60000,
      })
      parsed = parseJson(response?.text)
      base.critic.usage = response?.usage || response?.tokens || null
    } catch (err) {
      base.critic.error = err.message
    }
    base.critic.callCount = round
    if (!parsed) {
      rounds.push({ round, faults: check.flags.map((f) => f.type),
        accepted: false, reason: 'critic_failed_or_unparseable' })
      break
    }
    const flaggedIdx = new Set(check.flags
      .filter((f) => f.field === 'headline').map((f) => f.index))
    const roundAboutFlagged = check.flags.some((f) => f.field === 'about')
    let newHeadlines = current.headlines
    if (Array.isArray(parsed.headlineFixes) && flaggedIdx.size) {
      newHeadlines = current.headlines.map((h, i) => {
        const fix = parsed.headlineFixes.find((x) => x && x.index === i
          && typeof x.headline === 'string' && x.headline.trim())
        if (!fix || !flaggedIdx.has(i)) return h
        const text = ensureOtw(fix.headline.trim())
        return typeof h === 'string' ? text : { ...h, headline: text }
      })
    }
    let newAboutText = current.aboutText
    if (roundAboutFlagged && typeof parsed.aboutFix === 'string'
        && parsed.aboutFix.trim().length > 80) {
      newAboutText = parsed.aboutFix.trim().slice(0, 2600)
    }
    // Per-field candidates, revalidated against the ORIGINAL copy
    // (evaluate) and required to also beat the current round input,
    // so round 2 can never ship worse than round 1.
    const candidates = [
      evaluate(newHeadlines, newAboutText),
      evaluate(newHeadlines, current.aboutText),
      evaluate(current.headlines, newAboutText),
    ].filter((c) => c.better
        && c.after.genericScore < check.genericScore)
      .sort((a, b) => a.after.genericScore - b.after.genericScore)
    attemptedScore = checkLinkedInCopy(
      { headlines: newHeadlines, aboutText: newAboutText }, ctx).genericScore
    if (!candidates.length) {
      rounds.push({ round, faults: check.flags.map((f) => f.type),
        genericBefore: check.genericScore, attempted: attemptedScore,
        accepted: false, reason: 'fix_not_better_revalidated' })
      break
    }
    best = candidates[0]
    rounds.push({ round, faults: check.flags.map((f) => f.type),
      genericBefore: check.genericScore,
      genericAfter: best.after.genericScore,
      flagsAfter: best.after.flags.map((f) => f.type), accepted: true })
    current = best
    if (!best.after.flags.length) break
  }
  base.critic.rounds = rounds
  if (!best) {
    const det = deterministicTier(
      rounds.some((r) => r.reason === 'critic_failed_or_unparseable')
        ? 'critic_failed' : 'critic_fix_rolled_back',
      `Critic repair loop (${rounds.length} round(s)) produced no revalidated-better copy (generic ${before.genericScore}%${attemptedScore !== null ? ` -> attempted ${attemptedScore}%` : ''}) and deterministic repair did not improve it; old headline/about kept.`)
    if (attemptedScore !== null) det.critic.genericScore.attempted = attemptedScore
    det.critic.rounds = rounds
    det.critic.callCount = base.critic.callCount
    det.critic.ran = true
    return det
  }
  // Shipped copy revalidated clean-or-flagged: flagsAfter is measured
  // on the exact headlines/about that ship (evaluate -> checkLinkedInCopy).
  return ship(best, { rounds }, best.after.flags.length
    ? [{ kind: 'linkedin_critic_review', severity: 'review', reason: 'generic_remaining',
        action: `Generic flags remain after ${rounds.length} critic repair round(s) (${best.after.genericScore}%): ${best.after.flags.map((f) => `${f.type} at ${f.location || f.field}`).join('; ')}. Admin to look — remainder only, repaired fields already shipped.` }]
    : [])
}
