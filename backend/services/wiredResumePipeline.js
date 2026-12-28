// Wired resume pipeline — Team1 land 24 Dec 2026 (local only).
// One production caller: sanitize -> parse gate -> profile derive -> OptionC
// (thin density) -> polish (flag default OFF, fail-open) -> planner full opts
// -> content audit -> summary chain 9 -> skills proven-first (wall not cut,
// unconfirmed JD skills not in the wall) -> headline -> two versions -> prep
// admin outbox (no candidate download, locked flow).
// Canned-metric personalisation is Team2's (templatized) unit — here there is only
// an optional personaliseFn hook; by default no change.
import * as md from '../agents/resume/bulletEngine/metricDensity.js'
import { polishResume } from './resumeClaudePolish.js'
import { buildTwoVersions } from './resumePlaceholders.js'
import { runGateRepairLoopSync } from '../agents/resume/validation/gateRepairLoop.js'
import { shipGateDisposition } from '../agents/resume/validation/guardHardening.js'
import { clone, txt, sanitizeResume, assessParse, deriveProfile,
  capForPlanner, honestReportDefaults } from './wireupGuards.js'

export function bulletsOf(resumeIn) {
  // Round56: experiences 'abc'/null item/bullets string par crash tha.
  const resume = resumeIn && typeof resumeIn === 'object' && !Array.isArray(resumeIn) ? resumeIn : {}
  const rows56 = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object' && !Array.isArray(x)) : [])
  const bullets = []
  rows56(resume.experiences || resume.experience).forEach((e, i) =>
    (Array.isArray(e.bullets) ? e.bullets : []).forEach((b, k) => bullets.push({
      bulletId: `experience_${i}_b${k}`, section: 'experience', company: e.company,
      dates: e.dates, isCurrentRole: e.isCurrent === true || /present/i.test(typeof e.dates === 'string' ? e.dates : ''), // Round80
      rewritten: txt(b), addedMetrics: [] })))
  rows56(resume.projects).forEach((p, i) =>
    (Array.isArray(p.bullets) ? p.bullets : []).forEach((b, k) => bullets.push({
      bulletId: `projects_${i}_b${k}`, section: 'projects', company: p.title,
      rewritten: txt(b), addedMetrics: [] })))
  return bullets
}
export function applyBullets(resume, plannedBullets, removedBulletIds = []) {
  const removed = new Set(removedBulletIds)
  const map = Object.fromEntries(plannedBullets.map((b) => [b.bulletId, b.rewritten]))
  const orderIdx = Object.fromEntries(plannedBullets.map((b, i) => [b.bulletId, i]))
  const rebuild = (items, prefix) => items.forEach((item, i) => {
    const rows = (item.bullets || []).map((b, k) => ({ b, id: `${prefix}_${i}_b${k}` }))
      .filter(({ id }) => !removed.has(id))
    for (const pb of plannedBullets) {
      if ((pb.restoredRoleProof || pb.bulletId?.endsWith('_split')) &&
          pb.bulletId?.startsWith(`${prefix}_${i}_`)) {
        const anchor = pb.anchorBulletId || pb.bulletId.replace(/_split$/, '')
        const at = rows.findIndex((r) => r.id === anchor)
        if (at >= 0) rows.splice(at + 1, 0, { b: pb.rewritten, id: pb.bulletId })
      }
    }
    item.bullets = rows.sort((x, y) => (orderIdx[x.id] ?? 999) - (orderIdx[y.id] ?? 999))
      .map(({ b, id }) => map[id] ? (typeof b === 'object' ? { ...b, text: map[id] } : map[id]) : b)
  })
  rebuild(resume.experiences || resume.experience || [], 'experience')
  resume.experience = resume.experiences
  rebuild(resume.projects || [], 'projects')
  return resume
}
export const coverageOf = (resume, labels) => {
  // Round56: label ['SQL']/true par crash, resume array JSON se fake coverage.
  const text = (resume && typeof resume === 'object' && !Array.isArray(resume)
    ? JSON.stringify(resume) : '').toLowerCase()
  return (Array.isArray(labels) ? labels : [])
    .filter((l) => typeof l === 'string' && l && text.includes(l.toLowerCase())).length
}

export function runWiredPipeline(rawResume, {
  jdLabels = [], confirmedSkills = null, polishLane = null,
  answers = {}, now = new Date(), ledger = null, personaliseFn = null,
  writerRetryFn = null, criticTenseFn = null, domainKeywords = [], domainLabel = '',
  sectionOrderVariant = null,
} = {}) {
  const t0 = Date.now()
  ledger?.beginUser?.()
  // Polish flag behaviour, clear: explicit opt > env > OFF default.
  const polishOn = polishLane === true ||
    (polishLane === null && process.env.RESUME_POLISH_LANE === 'on')
  const polishFlag = { on: polishOn, source: polishLane !== null ? 'explicit_opt'
    : process.env.RESUME_POLISH_LANE === 'on' ? 'env_RESUME_POLISH_LANE=on' : 'default_OFF',
    failOpen: true, note: 'flag OFF = production behaviour unchanged; even when ON, failure = original resume' }

  const { resume: sanitized, dropped: sanitizeDropped } = sanitizeResume(rawResume)
  const parse = assessParse({ text: JSON.stringify(sanitized), resume: sanitized })
  if (!parse.ok) return { ok: false, stage: 'parse_gate', parse, polishFlag, ledger: ledger?.summary?.() || null }

  const profile = deriveProfile(sanitized, { now, answers })
  const originalBullets = bulletsOf(clone(sanitized))
  const coverageBefore = coverageOf(sanitized, jdLabels)
  const claimedSkills = (sanitized.skills || []).map((s) => s?.name || s).filter(Boolean)
  // Unconfirmed JD skills NOT in the wall: jdDemanded only QA-confirmed
  // (if not found, claimed∩JD). JD labels are separate for the coverage audit.
  const confirmed = confirmedSkills ??
    jdLabels.filter((l) => claimedSkills.some((s) => s.toLowerCase() === l.toLowerCase()))

  let resume = clone(sanitized)
  const rawDensity = originalBullets.length
    ? originalBullets.filter((b) => md.hasMetricNumber(b.rewritten)).length / originalBullets.length : 0
  let optionC = { audit: { merges: [], cuts: [], skipped: 'dense' } }
  if (rawDensity < 0.40) { optionC = md.applyOptionC(resume, { jdLabels, targetBullets: 28 }); resume = optionC.resume }

  let polishChanges = 0
  // Team5 integration: confirmedSkills production wiring — send all
  // JD labels, QA-confirmed separate; unconfirmed not in the wall,
  // in prep-verify (the list is built even with polish OFF, USP wall up).
  let prepVerify = jdLabels
    .filter((l) => !confirmed.some((c) => c.toLowerCase() === l.toLowerCase())
      && !claimedSkills.some((c) => String(c).toLowerCase() === l.toLowerCase()))
    .map((skill) => ({ kind: 'jd_skill_unconfirmed', skill,
      question: `Have you used ${skill} in real work? If confirmed, it will go into the skills wall.` }))
  if (polishOn) {
    try {
      const polished = polishResume(resume, { jdDemandedSkills: jdLabels, claimedSkills, confirmedSkills: confirmed })
      if (polished?.resume) { resume = polished.resume; polishChanges = (polished.changes || []).length
        if (polished.prepVerify?.length) prepVerify = polished.prepVerify }
    } catch { polishFlag.failedOpen = true }
  }

  const bullets = bulletsOf(resume)
  const cap = capForPlanner(bullets, { jdLabels })
  ledger?.record?.('writer_fullResumeRewrite', { inputText: JSON.stringify({ resume: sanitized, jdLabels, confirmed }), outputText: bullets.map((b) => b.rewritten).join(' ') })

  const plannerOpts = {
    level: profile.level, roleFamily: profile.roleFamily || undefined,
    yearsExperience: profile.yearsExperience, employerScale: profile.employerScale,
    jdLabels, summary: resume.summary, education: resume.education,
    skills: sanitized.skills, originalBullets,
  }
  let planned = md.planDensityMetrics(cap.plannerBullets, plannerOpts)
  // Add bullets beyond the cap back untouched (content must not be cut)
  if (cap.cappedOut > 0) {
    const plannedIds = new Set(planned.bullets.map((b) => b.bulletId))
    planned = { ...planned, bullets: [...planned.bullets,
      ...bullets.filter((b) => !plannedIds.has(b.bulletId))] }
  }
  if (personaliseFn) planned = personaliseFn(planned, { resume: sanitized, profile, originalBullets })
  const contentAudit = md.auditContentPreservation(originalBullets, planned.bullets, { jdLabels })
  const resumeBeforeApply = clone(resume)
  applyBullets(resume, planned.bullets, planned.removedBulletIds || [])
  if (planned.summaryLine && resume.summary &&
      !resume.summary.includes(planned.summaryLine.split(',')[0].replace('Currently at ', '')))
    resume.summary = `${resume.summary.replace(/\s+$/, '')} ${planned.summaryLine}`

  // Summary chain caller
  const summarySteps = []
  const runSummary = (name, fn) => {
    const r = fn(resume.summary); if (r?.summary) resume.summary = r.summary
    summarySteps.push(name)
  }
  runSummary('compressSummary', (s) => md.compressSummary(s, { jdLabels }))
  runSummary('addCurrentEmployerToSummary', (s) => md.addCurrentEmployerToSummary(s, planned.bullets))
  runSummary('fixSummaryResultSource', (s) => md.fixSummaryResultSource(s, planned.bullets, { jdLabels, coverageText: JSON.stringify(resume.skills) }))
  runSummary('addSummaryScaleFigure', (s) => md.addSummaryScaleFigure(s, planned.bullets))
  runSummary('tightenSummaryClaudeStyle', (s) => md.tightenSummaryClaudeStyle(s, planned.bullets, { jdLabels, coverageText: JSON.stringify(resume.skills) }))
  runSummary('addSummaryDifferentiator', (s) => md.addSummaryDifferentiator(s, planned.bullets, { jdLabels, coverageText: JSON.stringify(resume.skills) }))
  runSummary('varySummaryOutcomeFraming', (s) => md.varySummaryOutcomeFraming(s, planned.bullets, { jdLabels, coverageText: JSON.stringify(resume.skills) }))
  runSummary('fixSummaryLastSentence', (s) => md.fixSummaryLastSentence(s, planned.bullets, { jdLabels, coverageText: JSON.stringify(resume.skills) }))
  runSummary('dedupeSummaryImpactNumbers', (s) => md.dedupeSummaryImpactNumbers(s, planned.bullets, { jdLabels, coverageText: JSON.stringify(resume.skills) }))

  // Skills chain caller (proven-first, wall not cut)
  const skillsBefore = (resume.skills || []).length
  resume.skills = md.ensureDashboardSkills(resume).skills
  resume.skills = md.ensureHeadlineSkills(resume, { jdLabels: confirmed }).skills
  resume.skills = md.splitOversizedSkillCategories(resume.skills).skills
  resume.skills = md.orderSkillCategories(resume.skills).skills
  resume.skills = md.condenseSkillCategories(resume.skills, { target: 6 }).skills
  const sectionDecision = md.decideSectionOrder(resume, { sectionOrderVariant })
  resume.sectionOrder = sectionDecision.sectionOrder
  resume.sectionOrderVariant = sectionDecision.variant
  md.restoreLostSearchTerms(resume, JSON.stringify(sanitized), { jdLabels })
  resume.skills = md.condenseSkillCategories(md.orderSkillCategories(resume.skills).skills, { target: 6 }).skills
  resume.skills = md.dedupeNearDuplicateSkills(resume.skills, { jdLabels }).skills
  const backed = md.orderSkillsWithinCategory(resume.skills, planned.bullets)
  resume.skills = backed.skills
  // USP guard: an original claimed skill must never be cut from the wall (not even
  // as a near-duplicate) — a missing claimed skill goes back into the wall.
  {
    const have = new Set(resume.skills.map((x) => String(x?.name || x).toLowerCase()))
    for (const orig of sanitized.skills || []) {
      const name = orig?.name || orig
      if (name && !have.has(String(name).toLowerCase())) {
        resume.skills.push(typeof orig === 'object' ? orig : { name: orig, category: 'Additional Skills' })
        have.add(String(name).toLowerCase())
      }
    }
  }

  // Headline domain caller
  const headlineDomain = md.addHeadlineDomainSegment(resume, { jdLabels, bullets: planned.bullets })
  if (headlineDomain.changed) {
    resume.headline = headlineDomain.headline
    if (resume.candidate) resume.candidate.headline = headlineDomain.headline
  }
  md.syncProjectTechStack(resume)
  const timelinePrepCards = md.buildTimelinePrepCards(resume)
  const impactPrepCards = md.buildImpactPrepCards(planned.bullets)
  const two = buildTwoVersions(resume)
  const coverageAfter = coverageOf(two.cleanResume, jdLabels)

  // 26 Dec wiring: final exported resume gate. Code FAIL blocks
  // delivery with reasons (ship-gate style); warns pass. Bounded
  // deterministic repair loop, every iteration counted.
  const structuredForGate = {
    name: two.cleanResume.candidate?.name || two.cleanResume.name || '',
    headline: two.cleanResume.headline || two.cleanResume.candidate?.headline || '',
    contact: two.cleanResume.candidate?.contact || two.cleanResume.contact || {},
    summary: two.cleanResume.summary || '',
    roles: (two.cleanResume.experiences || two.cleanResume.experience || []).map((e) => ({
      title: e.title || e.role || '', company: e.company || e.employer || '',
      dates: e.dates || '', bullets: (e.bullets || []).map((b) => txt(b)) })),
    projects: (two.cleanResume.projects || []).map((pr) => ({
      title: pr.title || pr.name || '', bullets: (pr.bullets || []).map((b) => txt(b)) })),
    skillsLines: (() => { const byCat = new Map()
      for (const sk of two.cleanResume.skills || []) {
        const cat = (typeof sk === 'object' && sk.category) || 'Skills'
        const name = typeof sk === 'object' ? sk.name : sk
        if (!name) continue
        if (!byCat.has(cat)) byCat.set(cat, [])
        byCat.get(cat).push(name)
      }
      return [...byCat].map(([category, names]) => ({ category, names })) })(),
    education: two.cleanResume.education || [],
    certifications: two.cleanResume.certifications || [],
    addedCount: (planned.prepCards || []).length,
    addedCurrentCount: (planned.bullets || []).filter((b) => b.isCurrentRole && (b.addedMetrics || []).length).length,
    // 26 Dec evening: code enforcement needs per-bullet added-metric
    // meta (cap revert to original) + prep cards (prune on revert).
    // Exact original per structured slot for truncated/incomplete
    // rollback in the ship gate (verify4).
    originalByKey: Object.fromEntries((planned.bullets || []).flatMap((b) => {
      const m = String(b.bulletId || '').match(/^(?:experience|exp)_(\d+)_b(\d+)$/)
      return m && typeof b.original === 'string'
        ? [[`${m[1]}_${m[2]}`, b.original]] : []
    })),
    addedMetricMeta: (planned.bullets || []).flatMap((b) => {
      const m = String(b.bulletId || '').match(/^(?:experience|exp)_(\d+)_b(\d+)$/)
      if (!m) return []
      return (b.addedMetrics || []).map((metric) => ({
        roleIndex: +m[1], bulletIndex: +m[2], metric,
        original: b.original || null, bulletId: b.bulletId }))
    }),
    prepCards: planned.prepCards || [],
    domainKeywords,
    // Input-wall union: writer may drop wall skills (Haswanth -10%
    // live); enforcement restores union, never shrinks wall.
    inputSkillsLines: (() => { const byCat = new Map()
      for (const sk of sanitized.skills || []) {
        const cat = (typeof sk === 'object' && sk.category) || 'Skills'
        const name = typeof sk === 'object' ? sk.name : sk
        if (!name) continue
        if (!byCat.has(cat)) byCat.set(cat, [])
        byCat.get(cat).push(name)
      }
      return [...byCat].map(([category, names]) => ({ category, names })) })(),
  }
  const gateResult = runGateRepairLoopSync(structuredForGate, {
    maxIterations: 4, maxWriterCalls: 3, writerRetryFn, criticTenseFn,
    // Detail/depth gate (26 Dec): original pointers + bullet length in the
    // gate; weaving plan in the proof-only audit.
    gateOpts: { originalBullets, keywords: jdLabels },
    enforceOpts: { domainLabel } })
  // Enforced/repaired text is what ships: map summary + bullets +
  // wall back into the clean resume (gate version = delivery version).
  if (gateResult.resume) {
    two.cleanResume.summary = gateResult.resume.summary
    ;(two.cleanResume.experiences || two.cleanResume.experience || []).forEach((e, i) => {
      const role = gateResult.resume.roles?.[i]
      if (role) e.bullets = role.bullets
    })
    if (gateResult.resume.skillsLines?.length)
      two.cleanResume.skills = gateResult.resume.skillsLines.flatMap((l) =>
        (l.names || []).map((name) => ({ name, category: l.category })))
    if (gateResult.resume.prepCards) planned.prepCards = gateResult.resume.prepCards
  }

  // Prep delivery local flow: admin outbox entry (NO candidate download)
  const prepDoc = buildPrepDoc({ resume: two.cleanResume, planned, timelinePrepCards, impactPrepCards, prepVerify })
  // The prep doc is deterministic — LLM tokens 0, not in the ledger.
  // Repair loop already ran (repair first, writer-retry fallback).
  // Small checklist remainder: prep pending + flagged, never held.
  // Safety check remainder: prep held, report still ships flagged.
  const gateDisposition = shipGateDisposition(
    (gateResult.blockReasons || []).map((r) => {
      const label = typeof r === 'string' ? r : (r?.check || r?.type || '')
      const num = String(label).match(/^\s*(\d+)\b/)?.[1]
      return num ? `quality_lanes_check_${num}`
        : `quality_lanes_${String(label).toLowerCase()
            .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')}`
    }), { repairAttempted: true,
      fallbackAttempted: (gateResult.writerCalls || 0) > 0 })
  const adminDelivery = {
    status: gateDisposition.resumeHeld
      ? 'blocked_gate_fail' : 'pending_admin_send',
    gateFlagged: gateDisposition.flagged,
    shipGate: gateDisposition,
    gate: { pass: gateResult.pass, iterationsUsed: gateResult.iterationsUsed,
      blockReasons: gateResult.blockReasons, history: gateResult.history,
      writerCalls: gateResult.writerCalls,
      estRetryCostPaise: gateResult.estRetryCostPaise },
    channel: 'admin_outbox_local',
    candidateDownloadAllowed: false,
    cleanResume: two.cleanResume, draftResume: two.draftResume,
    prepDocMarkdown: prepDoc, prepCards: planned.prepCards || [], prepVerify,
    note: 'locked flow: admin will send the free ATS resume + prep after the call booking; no candidate download',
  }
  return { ok: true, resume, cleanResume: two.cleanResume, draftResume: two.draftResume,
    planned, profile, plannerOpts: { ...plannerOpts, originalBullets: `${originalBullets.length} bullets`,
      skills: `${(sanitized.skills || []).length} skills` },
    polishFlag, polishChanges, parse, sanitizeDropped, cap,
    coverage: { before: coverageBefore, after: coverageAfter, of: jdLabels.length },
    skillsWall: { before: skillsBefore, after: (two.cleanResume.skills || []).length,
      unsupportedKeptInWall: backed.unsupportedSkills || [] },
    summarySteps, headline: resume.headline, sectionOrder: resume.sectionOrder,
    sectionOrderVariant: resume.sectionOrderVariant, sectionDecision,
    contentAudit, optionC: optionC.audit, adminDelivery, gateResult,
    honestDefaults: honestReportDefaults({ resume: sanitized, answers }),
    confirmedSkills: confirmed, prepVerify, ms: Date.now() - t0, ledger: ledger?.summary?.() || null }
}

export function buildPrepDoc({ resume, planned, timelinePrepCards = [], impactPrepCards = [], prepVerify = [] }) {
  const name = resume.candidate?.name || resume.name || 'Candidate'
  const cards = planned.prepCards || []
  return `# ${name} — preparation document\n\n` +
    'SUGGESTED vs ACTUAL: every number below is SUGGESTED (the system estimated it ' +
    'from scope) — this is NOT your actual number. Before sending the resume, ' +
    'match/swap every suggested number with your actual number; do not keep a number ' +
    'you cannot defend. Keep a suggested floor only when ' +
    'the scope really is that much.\n\n' +
    (cards.length ? cards.map((c) => `## ${c.id || ''} — SUGGESTED: ${c.metric || ''} (swap/verify with your actual)\n- Bullet: ${c.suggested || ''}\n- Basis: ${c.basis || ''}\n- Swap: ${c.swapInstruction || ''}\n- Verify: ${c.verifyInstruction || ''}\n- Interview question: ${c.interviewQuestion || ''}\n- Defence: ${c.defence || ''}\n- Your number: ${c.yourNumber || ''}\n`).join('\n')
      : '_No suggested metric — the resume is already metric-dense or no defensible shape was found._\n') +
    (impactPrepCards.length ? `\n## Older-role impact questions (prep only)\n` +
      impactPrepCards.map((c) => `### ${c.title}\n- Question: ${c.question}\n- Defence: ${c.defence}\n- Swap: ${c.swapInstruction}\n`).join('\n') : '') +
    (prepVerify.length ? `\n## JD skills — please confirm (NOT in the wall yet)\n` +
      prepVerify.map((v) => `- ${v.skill}: ${v.question || 'Please confirm — have you used it in real work?'}\n`).join('') : '') +
    (timelinePrepCards.length ? `\n## Timeline questions (prep only, not printed in the resume)\n` +
      timelinePrepCards.map((c) => `### ${c.title}\n- Question: ${c.question}\n- Defence: ${c.defence}\n- Swap: ${c.swapInstruction}\n`).join('\n') : '')
}
// Page-balance: the caller gives the render callback (docx->pdf); here only
// profile trials + best choice — content is not cut, only the layout profile.
export function choosePageBalanceProfile({ renderOnce, maxTrials = 6 } = {}) {
  if (typeof renderOnce !== 'function') throw new Error('renderOnce callback is required')
  let rendered = renderOnce(null)
  const trials = [{ profile: 'default', pages: rendered.pages, ...md.pageFillReport(rendered.pageLines) }]
  const score = (r) => r.pages === 2 && r.pageLines[0] >= 36
    ? Math.abs((r.pageLines[1] || 0) / r.pageLines[0] - 0.75) * 100 : 999
  for (const profile of md.pageBalanceProfiles({ page1Lines: rendered.pageLines[0], page2Lines: rendered.pageLines[1], pages: rendered.pages }).slice(0, maxTrials)) {
    const trial = renderOnce(profile)
    trials.push({ profile: profile.name, pages: trial.pages, ...md.pageFillReport(trial.pageLines) })
    if (score(trial) < score(rendered)) rendered = trial
  }
  return { rendered, chosenProfile: rendered.profile || 'default', trials }
}
