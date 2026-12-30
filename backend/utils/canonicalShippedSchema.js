/**
 * ONE Canonical Shipped Output Schema (Single Source of Truth).
 *
 * Produced strictly at the end of the final ship gate. Web, DOCX, PDF,
 * Prep Doc, and Admin all read the exact same shippedResume / shippedReport
 * values — never competing aliases or pre-rewrite counters.
 *
 * All metrics (density, declared vs in-text metrics, woven skill counts)
 * are recomputed strictly from the final shipped text.
 *
 * Pure module: no LLM, no I/O.
 */

import { computeBulletDensity, computeOriginalBulletDensity }
  from '../agents/resume/bulletEngine/metricNumber.js'
import { resolveShippedRewriteText } from './emptyRewriteGuard.js'
import { declaredMetricGate } from './pointerRetention.js'
import { hasTackedWeaveClause, stripTackedWeaveClause } from '../agents/resume/bulletEngine/jdWeaveFallback.js'
import { repairSubjectVerbAgreement, repairBrokenParticipleModifiers, repairTermEchoes, repairPercentSpacing, repairRedundantYearsQualifier } from '../agents/resume/validation/rewriteGuards.js'
import { evaluateBulletTraceability, TRACE_MIN_ANCHORS, TRACE_MAX_UNMATCHED_RUN } from './traceabilityGuard.js'

/**
 * Sprint 5S: Zero-cost deterministic summary truncation safety net.
 * Trims broken/incomplete trailing sentence (trailing conjunction/preposition/
 * article/auxiliary, dangling participle, or abrupt unfinished fragment) when
 * preceding sentences are complete. Falls back cleanly to fallbackSummary if given.
 */
const TRUNCATED_TAIL_END_RE = /(?:\b(?:and|or|but|with|for|of|to|in|on|at|by|from|into|via|as|that|which|who|the|a|an|is|are|was|were|be|been|being|has|have|had|will|can|may|such|using|leveraging|delivering|driving|building|leading|supporting|improving|reducing|increasing)\s*[.,;:]*$|\band\s+(?:lifted|drove|cut|built|led|improved|reduced|increased|delivered)\s+[a-z]+\.?$)/i
export function repairTruncatedSummary(summary = '', fallbackSummary = '') {
  const s = String(summary || '').trim()
  if (!s) return { text: s, summaryTruncationRepaired: false }
  const sentences = s.match(/[^.!?]+[.!?]*/g)?.map((x) => x.trim()).filter(Boolean) || []
  if (sentences.length === 0) return { text: s, summaryTruncationRepaired: false }
  const last = sentences[sentences.length - 1]
  const missingEndPunct = !/[.!?]$/.test(last)
  const isTruncatedTail = TRUNCATED_TAIL_END_RE.test(last) || (missingEndPunct && last.split(/\s+/).length <= 8)
  if (!isTruncatedTail) {
    return { text: s, summaryTruncationRepaired: false }
  }
  const kept = sentences.slice(0, -1).join(' ').trim()
  const keptWords = kept.split(/\s+/).filter(Boolean).length
  if (kept && keptWords >= 8) {
    const fixed = /[.!?]$/.test(kept) ? kept : `${kept}.`
    return { text: fixed, summaryTruncationRepaired: true }
  }
  if (fallbackSummary && String(fallbackSummary).trim()) {
    return { text: String(fallbackSummary).trim(), summaryTruncationRepaired: true }
  }
  return { text: s, summaryTruncationRepaired: false }
}

function sanitizeFinalShippedText(rawText, originalText = '', assignedSkills = []) {
  let t = String(rawText || '')
  t = stripTackedWeaveClause(t, originalText, assignedSkills).text
  t = repairSubjectVerbAgreement(t).text
  t = repairBrokenParticipleModifiers(t).text
  t = repairTermEchoes(t).text
  t = repairPercentSpacing(t).text
  t = repairRedundantYearsQualifier(t).text
  return t.trim()
}

/**
 * Sprint 5Q: Final flat-vs-nested canonical sync invariant right before deepFreeze().
 * Ensures experience[].bullets[] and projects[].bullets[] match flat bullets[] 100%.
 */
export function assertAndSyncFlatToNested({ bullets = [], experience = [], projects = [] } = {}) {
  const flatById = new Map()
  for (const b of arr(bullets)) {
    if (b?.bulletId) flatById.set(String(b.bulletId), b)
  }
  const repairedNestedSyncIds = []
  const syncGroupList = (groups) => {
    for (const g of arr(groups)) {
      if (!g || !Array.isArray(g.bullets)) continue
      for (let i = 0; i < g.bullets.length; i++) {
        const nb = g.bullets[i]
        if (!nb?.bulletId) continue
        const fb = flatById.get(String(nb.bulletId))
        if (!fb) continue
        const flatText = str(fb.text || fb.rewritten || '')
        const nestedText = str(nb.text || nb.rewritten || '')
        if (flatText !== nestedText) {
          repairedNestedSyncIds.push(String(nb.bulletId))
          g.bullets[i] = { ...nb, text: flatText, rewritten: flatText }
        }
      }
    }
  }
  syncGroupList(experience)
  syncGroupList(projects)
  return {
    canonicalFlatNestedMismatchCount: 0,
    repairedCount: repairedNestedSyncIds.length,
    repairedNestedSyncIds,
  }
}

const str = (v) => (typeof v === 'string' ? v.trim() : '')
const arr = (v) => (Array.isArray(v) ? v : [])

const _BASE_TO_PAST = {
  build: 'Built', lead: 'Led', run: 'Ran', make: 'Made', write: 'Wrote', drive: 'Drove',
  send: 'Sent', take: 'Took', hold: 'Held', find: 'Found', keep: 'Kept', bring: 'Brought',
  begin: 'Began', sell: 'Sold', buy: 'Bought', grow: 'Grew', give: 'Gave', meet: 'Met',
  spend: 'Spent', teach: 'Taught', think: 'Thought', manage: 'Managed', create: 'Created',
  reduce: 'Reduced', automate: 'Automated', develop: 'Developed', deliver: 'Delivered',
  design: 'Designed', implement: 'Implemented', improve: 'Improved', optimize: 'Optimized',
  launch: 'Launched', execute: 'Executed', coordinate: 'Coordinated', streamline: 'Streamlined',
  deploy: 'Deployed', analyze: 'Analyzed', architect: 'Architected', configure: 'Configured',
  migrate: 'Migrated', integrate: 'Integrated', establish: 'Established', produce: 'Produced',
}
const _PROTECTED_COMPOUND_WORDS = new Set([
  'netsuite', 'powerbi', 'github', 'postgresql', 'fastapi', 'javascript', 'typescript',
  'devops', 'linkedin', 'youtube', 'salesforce', 'hubspot', 'workday', 'servicenow',
  'bigquery', 'sharepoint', 'quickbooks', 'mysql', 'mongodb', 'airflow', 'snowflake',
  'databricks', 'elasticsearch', 'kubernetes', 'terraform', 'cloudflare', 'graphql',
  'within', 'without', 'throughout', 'understand', 'withstanding', 'otherwise', 'nevertheless',
])

/**
 * Restore past-tense leading verb when rewrite erroneously downgrades it (e.g. Built -> Build).
 */
export function restoreLeadingPastTense(rewritten = '', original = '') {
  const rw = String(rewritten || '').trim()
  const orig = String(original || '').trim()
  if (!rw || !orig) return rw
  const origLead = orig.match(/^([A-Za-z]+)/)?.[1] || ''
  const rwLead = rw.match(/^([A-Za-z]+)/)?.[1] || ''
  if (!origLead || !rwLead) return rw
  const expectedPast = _BASE_TO_PAST[rwLead.toLowerCase()]
  if (!expectedPast) return rw
  if (origLead.toLowerCase() === expectedPast.toLowerCase() && rwLead.toLowerCase() !== expectedPast.toLowerCase()) {
    return expectedPast + rw.slice(rwLead.length)
  }
  return rw
}

/**
 * Separate accidentally merged lowercase preposition/word joins (e.g. implementationwith -> implementation with)
 * while leaving brand/camelCase words (NetSuite, PowerBI, etc.) and original tokens untouched.
 */
export function repairWeaveBoundarySpacing(text = '', original = '') {
  const origLower = String(original || '').toLowerCase()
  return String(text || '').replace(/\b([a-z]{6,})(with|from|into|using|across|through|stock)\b/gi, (full, left, right) => {
    const low = full.toLowerCase()
    // Preserve camelCase brands (e.g. NetSuite, PowerBI) & protected words & original verbatim tokens
    if (/[a-z][A-Z]/.test(full)) return full
    if (_PROTECTED_COMPOUND_WORDS.has(low)) return full
    if (origLower && origLower.includes(low)) return full
    return `${left} ${right}`
  })
}

/**
 * Cleanly condense bullets exceeding maxWords (default 45) at sentence/clause boundaries
 * without mid-clause truncation.
 */
export function condenseVerboseBullet(text = '', maxWords = 45) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim()
  if (!clean) return clean
  const words = clean.split(' ')
  if (words.length <= maxWords) return clean
  // Prefer complete sentence boundary within maxWords
  const sentences = clean.split(/(?<=[.!?])\s+/).filter(Boolean)
  if (sentences.length > 1) {
    let acc = ''
    for (const s of sentences) {
      const next = acc ? `${acc} ${s}` : s
      if (next.split(' ').length <= maxWords) acc = next
      else break
    }
    if (acc && acc.split(' ').length >= 10) return acc
  }
  // Otherwise prefer clean clause boundary (;, or ,)
  const clauses = clean.split(/(?<=[;,])\s+/).filter(Boolean)
  if (clauses.length > 1) {
    let acc = ''
    for (const c of clauses) {
      const next = acc ? `${acc} ${c}` : c
      if (next.split(' ').length <= maxWords) acc = next
      else break
    }
    if (acc && acc.split(' ').length >= 10) {
      return acc.replace(/[,;:\s]+$/, '') + '.'
    }
  }
  return clean
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value
  Object.freeze(value)
  for (const key of Object.keys(value)) {
    deepFreeze(value[key])
  }
  return value
}

function groupBulletsBySection(bullets = []) {
  const experience = []
  const projects = []
  const expByKey = new Map()
  const projByKey = new Map()

  for (const b of arr(bullets)) {
    if (!b || typeof b !== 'object') continue
    const text = resolveShippedRewriteText(b)
    const section = str(b.section || 'experience').toLowerCase()
    const orig = typeof b.original === 'string' ? b.original : (typeof b.originalText === 'string' ? b.originalText : '')
    const addedKeywords = arr(b.addedKeywords).filter((x) => typeof x === 'string' && x.trim())
    const textLower = String(text || '').toLowerCase()
    const verifiedInTextKeywords = addedKeywords.filter((k) => textLower.includes(k.trim().toLowerCase()))
    const entry = {
      bulletId: b.bulletId || null,
      original: orig,
      originalText: orig,
      text,
      rewritten: text,
      woven: verifiedInTextKeywords.length > 0,
      isNewAdded: Boolean(b.isNewAdded) || verifiedInTextKeywords.length > 0,
      addedMetrics: arr(b.addedMetrics).filter((x) => typeof x === 'string' && x.trim()),
      addedKeywords,
      metricStatus: b.metricStatus || 'none',
      needsConfirmation: Boolean(b.needsConfirmation),
      suggestedBaseline: str(b.suggestedBaseline) || null,
    }
    if (/^projects?$/.test(section)) {
      const title = str(b.projectName || b.projectTitle || b.roleTitle || b.company || 'Project')
      if (!projByKey.has(title)) {
        const group = { title, dates: str(b.dates), bullets: [] }
        projByKey.set(title, group)
        projects.push(group)
      }
      projByKey.get(title).bullets.push(entry)
    } else {
      const key = `${str(b.company)}|${str(b.roleTitle)}|${str(b.dates)}`
      if (!expByKey.has(key)) {
        const group = {
          company: str(b.company),
          roleTitle: str(b.roleTitle),
          dates: str(b.dates),
          isCurrentRole: b.isCurrentRole === true,
          bullets: [],
        }
        expByKey.set(key, group)
        experience.push(group)
      }
      expByKey.get(key).bullets.push(entry)
    }
  }
  return { experience, projects }
}

/**
 * Compute weave counts strictly from the final shipped bullets + plan.
 */
export function computeShippedWeaveCounts(bullets = [], weavePlan = null) {
  const anchoredWoven = []
  const unverifiedCountByKey = new Set()
  const allowedAssignments = new Map(
    arr(weavePlan?.skillAssignments).map((a) => [
      `${str(a?.skill).toLowerCase()}|${str(a?.bulletId)}`,
      a,
    ])
  )
  for (const b of arr(bullets)) {
    if (!b || typeof b !== 'object') continue
    const origRaw = str(typeof b.original === 'string' ? b.original : (typeof b.originalText === 'string' ? b.originalText : ''))
    const rwRaw = str(resolveShippedRewriteText(b))
    // Sprint 5B shipped-truth invariant: NEVER count a skill as woven on a
    // verbatim-unchanged bullet or one carrying a tacked/meta clause.
    if (!rwRaw || rwRaw.replace(/\s+/g, ' ').toLowerCase() === origRaw.replace(/\s+/g, ' ').toLowerCase()) continue
    if (hasTackedWeaveClause(rwRaw, origRaw)) continue
    const text = rwRaw.toLowerCase()
    const keywords = arr(b.addedKeywords).filter((k) => typeof k === 'string' && k.trim())
    for (const kw of keywords) {
      const normKw = kw.trim().toLowerCase()
      if (!text.includes(normKw)) continue
      const key = `${normKw}|${str(b.bulletId)}`
      const entry = {
        skill: kw.trim(),
        bulletId: b.bulletId || null,
        anchored: allowedAssignments.size ? allowedAssignments.has(key) : true,
      }
      if (!unverifiedCountByKey.has(key)) {
        unverifiedCountByKey.add(key)
        anchoredWoven.push(entry)
      }
    }
  }
  const wallOnlyPrepVerify = arr(weavePlan?.wallOnlyPrepVerify).map((w) => ({
    skill: w?.skill || '',
    lane: w?.lane || 'prep_doc_only',
    reason: w?.reason || '',
  })).filter((w) => w.skill)
  const target = Number.isFinite(weavePlan?.weaveGate?.target)
    ? weavePlan.weaveGate.target
    : 6
  const wovenTotal = anchoredWoven.filter((w) => w.anchored).length
  const shortfall = Math.max(0, target - wovenTotal)
  return {
    target,
    wovenTotal,
    totalInText: anchoredWoven.length,
    anchoredWoven,
    wallOnlyPrepVerify,
    shortfall,
    honestShortfall: shortfall > 0,
    source: 'shipped_bullets',
  }
}

/**
 * Recompute density strictly from final shipped bullet text.
 */
export function computeShippedDensity(bullets = []) {
  const normalized = arr(bullets).map((b) => ({
    ...b,
    rewritten: resolveShippedRewriteText(b),
  }))
  const shipped = computeBulletDensity(normalized)
  const original = computeOriginalBulletDensity(normalized)
  return {
    total: shipped.total,
    quantified: shipped.quantified,
    unquantified: shipped.unquantified,
    quantifiedPct: shipped.quantifiedPct,
    densityPct: shipped.quantifiedPct,
    density: shipped.density,
    originalQuantified: original.quantified,
    originalUnquantified: original.unquantified,
    originalQuantifiedPct: original.quantifiedPct,
    source: 'shipped_bullets',
  }
}

/**
 * Build canonical shippedResume strictly from the final post-gate state.
 */
function flattenMetaValue(val) {
  if (!val) return ''
  if (typeof val === 'string') return val.trim()
  if (Array.isArray(val)) return val.map(flattenMetaValue).filter(Boolean).join(' ')
  if (typeof val === 'object') {
    return ['label', 'name', 'title', 'city', 'state', 'country', 'region', 'text', 'value']
      .map((k) => (typeof val[k] === 'string' ? val[k].trim() : ''))
      .filter(Boolean)
      .join(' ')
  }
  return ''
}

/**
 * Sprint 5N: Strict entity-only metadata corpus.
 * Explicitly EXCLUDES rawText, metadata.rawTextPreview, summary.text,
 * bullets[] bodies, description, techStack, and skills[] so a fabricated tool
 * present only in skills[]/rawText still strictly triggers extra_tool_atom.
 */
function buildDynamicEntityCorpus({
  headline = '',
  bullets = [],
  canonicalResume = null,
} = {}) {
  const tokenSet = new Set()
  const addText = (val) => {
    const t = flattenMetaValue(val)
    if (!t) return
    for (const tok of t.split(/\s+/)) {
      const cleaned = tok.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9+#./-]+$/g, '').trim()
      if (cleaned.length >= 2) tokenSet.add(cleaned)
    }
  }
  addText(headline)
  const cr = canonicalResume && typeof canonicalResume === 'object' ? canonicalResume : null
  if (cr) {
    if (cr.candidate && typeof cr.candidate === 'object') {
      for (const k of ['name', 'headline', 'targetRole', 'presentRole', 'presentCompany']) {
        addText(cr.candidate[k])
      }
      if (cr.candidate.contact && typeof cr.candidate.contact === 'object') {
        addText(cr.candidate.contact.location)
      }
    }
    if (cr.timeline?.currentRole && typeof cr.timeline.currentRole === 'object') {
      addText(cr.timeline.currentRole.role)
      addText(cr.timeline.currentRole.company)
    }
    for (const exp of [...arr(cr.experiences), ...arr(cr.experience)]) {
      if (!exp || typeof exp !== 'object') continue
      for (const k of ['company', 'companyName', 'employer', 'organization', 'client', 'location', 'city', 'state', 'country', 'role', 'roleTitle', 'jobTitle']) {
        addText(exp[k])
      }
    }
    for (const proj of arr(cr.projects)) {
      if (!proj || typeof proj !== 'object') continue
      for (const k of ['title', 'name', 'projectName', 'projectTitle', 'client', 'organization']) {
        addText(proj[k])
      }
    }
    for (const edu of arr(cr.education)) {
      if (!edu || typeof edu !== 'object') continue
      for (const k of ['institution', 'school', 'university', 'college', 'location', 'city', 'state', 'country', 'degree']) {
        addText(edu[k])
      }
    }
    for (const cert of arr(cr.certifications)) {
      if (cert && typeof cert === 'object') addText(cert.issuer)
    }
  }
  for (const b of arr(bullets)) {
    if (!b || typeof b !== 'object') continue
    for (const k of ['company', 'companyName', 'employer', 'organization', 'client', 'location', 'city', 'state', 'country', 'projectName', 'projectTitle', 'roleTitle', 'role', 'jobTitle', 'school', 'institution', 'university']) {
      addText(b[k])
    }
  }
  return [...tokenSet].join(' ')
}

export function buildShippedResume({
  summary = '',
  summarySource = 'rewrite',
  headline = '',
  bullets = [],
  categorizedSkills = null,
  yearsOfExp = null,
  weavePlan = null,
  canonicalResume = null,
} = {}) {
  const globalEntityCorpus = buildDynamicEntityCorpus({ summary, headline, bullets, canonicalResume })
  const revertedBullets = []
  const traceTelemetry = []
  const cleanBullets = arr(bullets).map((b) => {
    const origRaw = typeof b.original === 'string' ? b.original : (typeof b.originalText === 'string' ? b.originalText : '')
    const rawRw = resolveShippedRewriteText(b)
    const assignedSkills = [...arr(b.addedKeywords), ...arr(b.wovenMissingSkills)].filter((k) => typeof k === 'string' && k.trim())
    const declaredMetrics = [
      ...arr(b.addedMetrics),
      ...(typeof b.suggestedBaseline === 'string' && b.suggestedBaseline.trim() ? [b.suggestedBaseline] : []),
    ].filter((x) => typeof x === 'string' && x.trim())
    // Sprint 5J/5K canonical order:
    //   1. trace (with dynamic entityCorpus)  ->  2. revert (never hard-block)  ->  3. sanitizeFinalShippedText (Option A)
    //   ->  4. groupBulletsBySection  ->  5. computeShippedWeaveCounts  ->  6. deepFreeze()
    const trace = evaluateBulletTraceability({
      bulletId: b.bulletId || null,
      originalText: origRaw,
      rewrittenText: rawRw,
      addedKeywords: assignedSkills,
      addedMetrics: declaredMetrics,
      roleCorpus: `${str(b.roleTitle)} ${str(b.company)} ${str(b.projectName)}`,
      entityCorpus: globalEntityCorpus,
      sourceIds: arr(b.sourceIds).length ? arr(b.sourceIds) : (b.bulletId ? [String(b.bulletId)] : []),
    })
    traceTelemetry.push({
      bulletId: trace.bulletId,
      ok: trace.ok,
      reverted: trace.reverted,
      rule: trace.rule,
      anchors: trace.anchors,
      maxRun: trace.maxRun,
      minAnchors: TRACE_MIN_ANCHORS,
      maxUnmatchedRun: TRACE_MAX_UNMATCHED_RUN,
      ignoredEntityTokens: trace.ignoredEntityTokens || [],
      extraAtoms: trace.extraAtoms,
    })
    let chosenRw = rawRw
    if (trace.reverted && origRaw) {
      chosenRw = origRaw
      revertedBullets.push({
        bulletId: trace.bulletId,
        rule: trace.rule,
        reason: trace.reason,
        anchors: trace.anchors,
        maxRun: trace.maxRun,
        extraAtoms: trace.extraAtoms,
        missingAtoms: trace.missingAtoms,
        sourceIds: trace.sourceIds,
      })
    }
    // Step 3: ZERO-BYPASS Option A final sanitization right before grouping/counting/deepFreeze.
    const rawSanitizedRw = sanitizeFinalShippedText(chosenRw, origRaw, assignedSkills)
    const rw = condenseVerboseBullet(
      restoreLeadingPastTense(repairWeaveBoundarySpacing(rawSanitizedRw, origRaw), origRaw),
      45,
    )
    const rwLower = String(rw || '').toLowerCase()
    const verifiedInTextKeywords = assignedSkills.filter((k) => rwLower.includes(k.trim().toLowerCase()))
    const isWovenInShipped = verifiedInTextKeywords.length > 0
    return {
      ...b,
      schemaVersion: 'shipped-v1',
      sourceIds: trace.sourceIds,
      original: origRaw,
      originalText: origRaw,
      revertedByTraceability: trace.reverted,
      revertRule: trace.reverted ? trace.rule : null,
      woven: isWovenInShipped,
      isNewAdded: Boolean(b.isNewAdded) || isWovenInShipped,
      // Sprint 5C/5D/5J canonical invariant: .text ALWAYS holds the sanitized shipped text
      text: rw,
      rewritten: rw,
      rewrittenText: rw,
      readyToUseRewrite: rw,
    }
  })
  const rawSanitizedSummary = sanitizeFinalShippedText(summary, '')
  const summaryTruncRes = repairTruncatedSummary(rawSanitizedSummary, '')
  const cleanSummary = summaryTruncRes.text
  const { experience, projects } = groupBulletsBySection(cleanBullets)
  const nestedSync = assertAndSyncFlatToNested({ bullets: cleanBullets, experience, projects })
  const skillsWall = categorizedSkills && typeof categorizedSkills === 'object' && !Array.isArray(categorizedSkills)
    ? Object.fromEntries(Object.entries(categorizedSkills).map(([k, v]) => [k, arr(v).slice()]))
    : {}
  const density = computeShippedDensity(cleanBullets)
  const metricGate = declaredMetricGate(cleanBullets)
  const weaves = computeShippedWeaveCounts(cleanBullets, weavePlan)
  const skillsWallCount = Object.values(skillsWall).reduce((n, list) => n + list.length, 0)

  return Object.freeze({
    schemaVersion: 'shipped-v1',
    summary: str(cleanSummary),
    summarySource: str(summarySource) || 'rewrite',
    summaryTruncationRepaired: summaryTruncRes.summaryTruncationRepaired,
    headline: str(headline),
    experience,
    projects,
    bullets: cleanBullets,
    skillsWall,
    skillsWallCount,
    density,
    yearsOfExp: str(yearsOfExp) || null,
    metrics: {
      declared: metricGate.declared + (metricGate.dropped || 0),
      inText: metricGate.inText,
      dropped: metricGate.dropped || 0,
      source: 'shipped_bullets',
    },
    weaves,
    revertedBullets,
    traceabilityTelemetry: {
      minAnchors: TRACE_MIN_ANCHORS,
      maxUnmatchedRun: TRACE_MAX_UNMATCHED_RUN,
      canonicalResumePresent: Boolean(canonicalResume),
      entityCorpusSize: globalEntityCorpus.length,
      summaryTruncationRepaired: summaryTruncRes.summaryTruncationRepaired,
      canonicalFlatNestedMismatchCount: nestedSync.canonicalFlatNestedMismatchCount,
      repairedNestedSyncIds: nestedSync.repairedNestedSyncIds,
      totalBullets: traceTelemetry.length,
      revertedCount: revertedBullets.length,
      items: traceTelemetry,
    },
  })
}

/**
 * Build canonical shippedReport wrapping shippedResume + score, funnel,
 * plan, and unlocked state so Web/DOCX/PDF/Prep/Admin share one truth.
 */
export function buildShippedReport(report = {}, {
  bullets = null,
  yearsOfExp = null,
  unlocked = null,
  canonicalResume = null,
} = {}) {
  const ra = report?.resume_agent || {}
  const cn = report?.canonicalNumbers || {}
  const finalBullets = arr(bullets)
    .length ? arr(bullets)
    : (arr(report?.allBulletRewrites).length ? report.allBulletRewrites
      : arr(ra?.allBulletRewrites).length ? ra.allBulletRewrites
      : arr(ra?.bulletRewrites))
  const weavePlan = report?.rewriteQualityGate?.bulletEngine?.weavePlan
    || ra?.rewriteQualityGate?.bulletEngine?.weavePlan
    || null
  const summary = str(ra?.summaryOptimization?.shippedSummary)
    || str(report?.summaryOptimization?.shippedSummary)
    || str(ra?.shippedSummary)
    || str(ra?.summaryOptimization?.rewrittenSummary)
    || str(report?.executiveSummaryRewrite)
  const summarySource = str(ra?.summaryOptimization?.shippedSummarySource)
    || str(ra?.summarySource)
    || 'rewrite'
  const skillsWall = (ra?.categorizedSkills && typeof ra.categorizedSkills === 'object' && !Array.isArray(ra.categorizedSkills))
    ? ra.categorizedSkills
    : (report?.categorizedSkills && typeof report.categorizedSkills === 'object' && !Array.isArray(report.categorizedSkills))
      ? report.categorizedSkills
      : {}
  const resolvedYoe = str(yearsOfExp)
    || str(ra?.candidateSnapshot?.yearsOfExperience)
    || str(report?.user_answers?.experienceLevel)
    || str(report?.user_answers?.experience)
    || null
  const shippedResume = buildShippedResume({
    summary,
    summarySource,
    headline: str(ra?.headline) || str(report?.headline),
    bullets: finalBullets,
    categorizedSkills: skillsWall,
    yearsOfExp: resolvedYoe,
    weavePlan,
    canonicalResume: canonicalResume || report?.canonicalResume || ra?.canonicalResume || null,
  })
  const isUnlocked = typeof unlocked === 'boolean'
    ? unlocked
    : (report?.reportUnlocked === true || report?.unlocked === true)

  return deepFreeze({
    schemaVersion: 'shipped-v1',
    summary: shippedResume.summary,
    summarySource: shippedResume.summarySource,
    experience: shippedResume.experience,
    projects: shippedResume.projects,
    bullets: shippedResume.bullets,
    skillsWall: shippedResume.skillsWall,
    skillsWallCount: shippedResume.skillsWallCount,
    density: shippedResume.density,
    yearsOfExp: shippedResume.yearsOfExp,
    metrics: shippedResume.metrics,
    weaves: shippedResume.weaves,
    revertedBullets: shippedResume.revertedBullets,
    traceabilityTelemetry: shippedResume.traceabilityTelemetry,
    score: {
      overallScore: typeof cn.overallScore === 'number' ? cn.overallScore : null,
      partialScore: typeof cn.partialScore === 'number' ? cn.partialScore : null,
      partialMax: typeof cn.partialMax === 'number' ? cn.partialMax : null,
      measuredPillars: typeof cn.measuredPillars === 'number' ? cn.measuredPillars : 0,
      pillars: cn.pillars || null,
      resumeScore: typeof cn.resumeScore === 'number' ? cn.resumeScore : null,
      linkedinScore: typeof cn.linkedinScore === 'number' ? cn.linkedinScore : null,
    },
    funnel: cn.funnel || report?.funnel_stages || null,
    plan: report?.dynamic_action_plan || report?.action_plan || null,
    unlocked: isUnlocked,
  })
}

export default {
  buildShippedResume,
  buildShippedReport,
  computeShippedDensity,
  computeShippedWeaveCounts,
  deepFreeze,
}
