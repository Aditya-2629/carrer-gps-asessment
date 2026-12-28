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
 * critic calls 0%. Only on a weak case (generic flag), 1 separate call;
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
  const flags = []
  const headlineChecks = (headlines || []).map((h, i) => {
    const text = s69(h?.headline || h?.text || h).trim()
    const t = touches(text, ctx)
    const phrases = genericPhrasesIn(text)
    const local = []
    if (!/\bOpen to Work\b/.test(text)) local.push({ type: 'headline_no_open_to_work', field: 'headline', index: i, fix: `Add the exact "Open to Work" at the end of headline ${i + 1}, within 220 chars.` })
    if (text.length > 220) local.push({ type: 'headline_too_long', field: 'headline', index: i, fix: `Headline ${i + 1} is longer than 220 chars (${text.length}); cut a middle segment, save the role + Open to Work.` })
    if (!t.role) local.push({ type: 'headline_no_target_role', field: 'headline', index: i, fix: `Start headline ${i + 1} with "${ctx.targetRole || 'target role'}" so it comes up in the recruiter filter.` })
    if (WEAK_OPENER.test(text)) local.push({ type: 'headline_weak_opener', field: 'headline', index: i, fix: `Remove the weak opener of headline ${i + 1}; start with role + proven skill.` })
    for (const p of phrases) local.push({ type: 'generic_phrase', field: 'headline', index: i, phrase: p, fix: `Remove "${p}" from headline ${i + 1}; put a proven skill or an actual metric in that place.` })
    if (t.count < 2) local.push({ type: 'headline_generic_swap', field: 'headline', index: i, touches: t.count, fix: `Headline ${i + 1} could apply to any candidate; add at least 2 proven skills or 1 skill + an actual metric/company (only from the proven list).` })
    flags.push(...local)
    return { index: i, text, touches: t, phrases, flags: local }
  })

  const about = s69(aboutText).trim()
  const at = touches(about, ctx)
  const aPhrases = genericPhrasesIn(about)
  const aboutFlags = []
  if (!about) aboutFlags.push({ type: 'about_empty', field: 'about', fix: 'About is empty; build 3 parts from proven skills + actual metrics.' })
  else {
    if (about.length < 400) aboutFlags.push({ type: 'about_too_short', field: 'about', fix: `About is only ${about.length} chars; grow it to 1400-1800 chars from proven work, do not invent anything.` })
    for (const p of aPhrases) aboutFlags.push({ type: 'generic_phrase', field: 'about', phrase: p, fix: `Remove "${p}" from the About; say the same thing with an actual skill/company/metric.` })
    if (at.count < 3) aboutFlags.push({ type: 'about_generic_swap', field: 'about', touches: at.count, fix: 'About could apply to any candidate; add at least 3 actual details (proven skill/company/metric).' })
    if (!at.metric) aboutFlags.push({ type: 'about_no_metric', field: 'about', fix: 'Add one actual numbered result to the About (from the resume only, not invented).' })
  }
  flags.push(...aboutFlags)

  const weights = { headline_no_open_to_work: 30, headline_too_long: 20, headline_no_target_role: 25, headline_weak_opener: 15, headline_generic_swap: 35, about_empty: 60, about_too_short: 25, about_generic_swap: 35, about_no_metric: 15, generic_phrase: 15 }
  // Generic % = the flagged share of the copy, cap 100. It is a measure, not a block.
  const genericScore = Math.min(100, flags.reduce((a, f) => a + (weights[f.type] || 10), 0))
  return {
    pass: flags.length === 0,
    flags,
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
    `Headlines: ${JSON.stringify((headlines || []).map((h) => String(h?.headline || h?.text || h || '')))}`,
    `About: ${s69(aboutText).slice(0, 2600)}`,
    `Flagged issues (fix exactly these, nothing else): ${JSON.stringify((check?.flags || []).map((f) => ({ type: f.type, field: f.field, index: f.index, phrase: f.phrase, fix: f.fix })))}`,
  ].join('\n')
  return [{ role: 'system', content: system }, { role: 'user', content: user }]
}

function parseJson(text) {
  if (!text || typeof text !== 'string') return null
  try { return JSON.parse(text) } catch { return null }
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
  if (typeof deps.generateFn !== 'function') {
    return { ...base, critic: { ...base.critic, degraded: true },
      adminFlags: [{ kind: 'linkedin_critic_review', severity: 'review', reason: 'critic_unavailable', action: 'Headline/about has a generic flag but no critic call is available; old copy kept, admin to look.' }] }
  }

  let parsed = null
  try {
    const response = await deps.generateFn({
      purpose: 'linkedin_analysis', task: 'linkedin_headline_about_critic',
      ...(deps.routing || {}), model: deps.model,
      messages: buildLinkedInCriticMessages({ headlines, aboutText, check: before, ctx }),
      temperature: 0.2, maxTokens: 2048,
      responseFormat: { type: 'json_object' }, timeoutMs: 60000,
    })
    parsed = parseJson(response?.text)
    base.critic.usage = response?.usage || response?.tokens || null
  } catch (err) {
    base.critic.error = err.message
  }
  base.critic.ran = true
  base.critic.callCount = 1
  if (!parsed) {
    return { ...base, critic: { ...base.critic, degraded: true, rolledBack: true },
      adminFlags: [{ kind: 'linkedin_critic_review', severity: 'review', reason: 'critic_failed', action: 'LinkedIn critic fail/parse-fail; old headline/about kept, admin to look.' }] }
  }

  // Apply the fix only on the flagged field.
  const ensureOtw = typeof deps.ensureOtw === 'function' ? deps.ensureOtw : (h) => h
  let newHeadlines = headlines
  const flaggedIdx = new Set(before.flags.filter((f) => f.field === 'headline').map((f) => f.index))
  if (Array.isArray(parsed.headlineFixes) && flaggedIdx.size) {
    newHeadlines = headlines.map((h, i) => {
      const fix = parsed.headlineFixes.find((x) => x && x.index === i && typeof x.headline === 'string' && x.headline.trim())
      if (!fix || !flaggedIdx.has(i)) return h
      const text = ensureOtw(fix.headline.trim())
      return typeof h === 'string' ? text : { ...h, headline: text }
    })
  }
  let newAboutText = aboutText
  const aboutFlagged = before.flags.some((f) => f.field === 'about')
  if (aboutFlagged && typeof parsed.aboutFix === 'string' && parsed.aboutFix.trim().length > 80) {
    newAboutText = parsed.aboutFix.trim().slice(0, 2600)
  }

  // False-claim guard again — if the critic brings a false claim, reject the fix.
  let guardOk = true
  if (typeof deps.validateFn === 'function') {
    const v = deps.validateFn({ headlines: newHeadlines, aboutText: newAboutText, about: { ...aboutRewrite, fullText: newAboutText } }, deps.profile || {}, deps.resumeContext || {})
    guardOk = (v.headlines || []).length >= (headlines || []).length && Boolean(v.aboutText)
    if (guardOk) {
      newHeadlines = (v.headlines || []).map((h, i) => (typeof headlines[i] === 'string' ? String(h.headline || h) : { ...headlines[i], ...(typeof h === 'object' ? h : {}), headline: ensureOtw(String(h.headline || h.text || h)) }))
      newAboutText = v.aboutText
    }
  }

  const after = checkLinkedInCopy({ headlines: newHeadlines, aboutText: newAboutText }, ctx)
  const skillTouchBefore = before.headlineChecks.reduce((a, c) => a + c.skillTouches, 0) + before.aboutCheck.skillTouches
  const skillTouchAfter = after.headlineChecks.reduce((a, c) => a + c.skillTouches, 0) + after.aboutCheck.skillTouches
  const otwOk = newHeadlines.every((h) => /\bOpen to Work\b/.test(String(h?.headline || h?.text || h || '')))
  const aboutNotShrunk = !aboutFlagged || newAboutText.length >= Math.min(aboutText.length, 400) * 0.6
  const better = guardOk && otwOk && aboutNotShrunk
    && after.genericScore < before.genericScore
    && skillTouchAfter >= skillTouchBefore

  if (!better) {
    return { ...base, critic: { ...base.critic, rolledBack: true, genericScore: { before: before.genericScore, after: before.genericScore, attempted: after.genericScore } },
      adminFlags: [{ kind: 'linkedin_critic_review', severity: 'review', reason: 'critic_fix_rolled_back', action: `Critic fix was not better in quality (generic ${before.genericScore}% -> ${after.genericScore}%, guard ${guardOk ? 'pass' : 'fail'}); old headline/about kept.` }] }
  }

  const parts = newAboutText.split(/\n\n+/)
  const newAboutRewrite = newAboutText !== aboutText
    ? { ...aboutRewrite, fullText: newAboutText, charCount: newAboutText.length,
        professionalJourney: parts[0] || newAboutText,
        specializationAndProof: parts[1] || '',
        directionAndNetworking: parts.slice(2).join('\n\n'),
        hook: parts[0] || newAboutText,
        approachAndSkills: parts[1] || '',
        closingCta: parts.slice(2).join('\n\n'),
        callToAction: parts.slice(2).join('\n\n') }
    : aboutRewrite
  return {
    headlines: newHeadlines,
    aboutRewrite: newAboutRewrite,
    critic: { ...base.critic, genericScore: { before: before.genericScore, after: after.genericScore }, flagsAfter: after.flags },
    adminFlags: after.flags.length
      ? [{ kind: 'linkedin_critic_review', severity: 'review', reason: 'generic_remaining', action: `Generic flags remain even after the critic (${after.genericScore}%); admin to look.` }]
      : [],
  }
}
