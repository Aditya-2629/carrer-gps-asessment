/**
 * Bullet Engine Guards — deterministic checks on rewritten bullets.
 *
 * Complements rewriteGuards.checkRewrite (which owns section/cert/degree
 * preservation, YOE, summary invention, traceability). This layer adds
 * the evidence-first checks checkRewrite does not do:
 *   keyword retention (proven keyword dropped = error, with a list)
 *   ownership calibration (contributed/supported -> led = error)
 *   summary-only skill claimed as proven = error
 *   invented metric via metric ladder (unflagged new number = error)
 *   invented bullet (unknown id / unflagged new bullet)
 *   one-bullet-one-proof (two separate claims = review, split suggestion)
 *   length guard (~2 lines / 240 chars = review)
 * Tense reuses checkBulletTense (irregular verbs included).
 * Section/cert/degree guard jod: runSectionGuards() delegates to
 * checkRewrite and filters its section issue types — not duplicated here.
 *
 * Issue shape matches rewriteGuards: { type, severity, bulletId, detail, fix }
 * plus source: 'bullet_engine'.
 */

import {
  checkBulletTense,
  checkRewrite,
  wordBoundaryIncludes,
  foldUnicode,
  isCodeSplitBulletId,
  CURATED_SKILL_VOCAB,
  vocabSkillInText,
} from '../validation/rewriteGuards.js'
import { normalizeExactFaults } from '../validation/exactFaultContract.js'
import { classifyBullet, detectOwnership, provenSkillsInBullet, isNonUseForSkill, canonicalSkillKey, skillProvenByVerbForm, skillAliasInText, GENERIC_FUNCTION_SKILLS } from './bulletParser.js'
import { classifyMetric } from './metricLadder.js'
import { detectOwnershipInflation } from './keywordOwnershipGuard.js'

export const LENGTH_WARN_CHARS = 240

function skillPresent(text, skill) {
  // Negated / licence-only mention is not retention: "no experience
  // with Pandas" must not satisfy Pandas keyword retention.
  if (wordBoundaryIncludes(text, skill) && !isNonUseForSkill(skill, text)) return true
  // Verb-form proof retained: "Gather requirements..." still proves
  // Requirements Gathering after a rewrite that keeps the verb form.
  if (skillProvenByVerbForm(skill, text) && !isNonUseForSkill(skill, text)) return true
  if (String(skill).includes('(')) {
    const base = String(skill).replace(/\s*\(.*\)\s*$/, '').trim()
    if (base && wordBoundaryIncludes(text, base) && !isNonUseForSkill(base, text)) return true
  }
  // Alias as its own token only: "React.js" does not retain JavaScript.
  return skillAliasInText(skill, text)
}

/**
 * Does the ORIGINAL bullet prove this skill, under the same loose
 * matching that detects the skill in the rewrite? (28 Dec
 * six-resume verify: Sanjana "data profiling, validation, and
 * reconciliation" -> rewrite verb-form "validate" read as
 * undeclared Data Validation; Deepanjan "ETL/ELT cloud pipelines"
 * -> "ETL/ELT pipelines" read as undeclared ETL/ELT Pipelines.
 * Detection was looser than original-credit, so honest rewrites
 * held resume/prep.) Credit routes, all dynamic:
 * exact/alias/verb-form presence (skillPresent), or every content
 * word of the skill present in the original as a token/stem
 * (intervening modifier "cloud" does not un-prove the work).
 * Single-word skills get no word-subset credit beyond presence.
 */
export function skillProvedByOriginal(skill, original) {
  const orig = typeof original === 'string' ? original : ''
  if (!orig || !skill) return false
  // Curated vocab skills use the context-aware matcher: "go-live"
  // in the original does not prove Go/Golang (Darshan), "excel at"
  // does not prove Excel.
  if (CURATED_SKILL_VOCAB.includes(skill)) return vocabSkillInText(orig, skill)
  if (skillPresent(orig, skill)) return true
  const words = String(skill).toLowerCase()
    .split(/[^a-z0-9+#]+/).filter((w) => w.length >= 2
      && !['and', 'of', 'the', 'for', 'with'].includes(w))
  if (words.length < 2) return false
  const origStems = contentStems(orig)
  const origTokens = new Set(orig.toLowerCase().split(/[^a-z0-9+#]+/).filter(Boolean))
  return words.every((w) => origTokens.has(w) || origStems.has(stemWord(w))
    || [...origTokens].some((t) => stemWord(t) === stemWord(w)))
}

// drove counts only at candidate-subject position (opener / and /
// then / ; / ,): "categories drove most of the variance" is a data
// finding, not an ownership claim (overnight Unit A).
const LED_CLAIM_RE = /(?:\b(?:led|lead|leads|spearheaded|owned|sole\s+owner|owner\s+of|directed|headed|single-handedly|solely)\b|(?:^|[.;]\s*|,\s*(?:and\s+)?|\band\s+|\bthen\s+)drove\b)/i
const OWNERSHIP_RANK = { unknown: 0, supported: 1, contributed: 2, led: 3 }

/**
 * Invented-outcome guard (28 Dec 2026, Alekya GPT-OSS run).
 *
 * A rewrite may rephrase the original work and may add a suggested
 * metric from the metric plan, but it may not claim a NEW outcome /
 * activity whose object is in neither the original bullet nor the
 * metric plan — "identified drop-off steps" (no funnel work in the
 * original), "instituted test automation" (no test work in that
 * bullet). Direction verbs (reduced/improved/increased) are the
 * metric ladder's territory: a declared suggested metric is allowed,
 * an undeclared number already errors as invented_metric. This guard
 * covers institution / discovery / assurance / elimination verbs,
 * where the invented part is the object, not a number.
 *
 * Allowed object sources: original bullet, declared addedMetrics +
 * metric-plan fields (metricBasis/metricVerify/metricDefend/
 * suggestedBaseline/baselineBasis), and an anchored assigned skill
 * declared in addedKeywords (its weave is suggested-unverified +
 * prep-disclosed, not an invented outcome). An unanchored declared
 * keyword (AWS with no anchor) does NOT allow the phrase.
 */
const OUTCOME_VERBS = [
  'instituted', 'instituting', 'introduced', 'introducing', 'established',
  'establishing', 'launched', 'launching', 'pioneered', 'implemented',
  'implementing', 'identified', 'identifying', 'uncovered', 'pinpointed',
  'diagnosed', 'ensured', 'ensuring', 'guaranteed', 'prevented',
  'eliminated', 'eliminating', 'achieved', 'achieving', 'eradicated',
  'rolled out', 'set up', 'setting up',
]
const OUTCOME_VERB_RE = new RegExp(
  `\\b(${OUTCOME_VERBS.map((v) => v.replace(/ /g, '\\s+')).join('|')})\\b`, 'gi')
const OUTCOME_STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'to', 'for', 'in', 'on', 'with',
  'by', 'across', 'into', 'that', 'this', 'these', 'those', 'all',
  'new', 'full', 'complete', 'end', 'each', 'every', 'per', 'via',
  'using', 'used', 'use', 'while', 'within', 'over', 'under', 'from',
  'at', 'as', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'before', 'after', 'during', 'between', 'among', 'through', 'throughout',
])
const stemWord = (w) => String(w).toLowerCase()
  .replace(/[^a-z0-9+#/]/g, '')
  .replace(/(ing|edly|ed|es|s)$/, '')
function contentStems(text) {
  return new Set(String(text || '').toLowerCase()
    .split(/[^a-z0-9+#/-]+/)
    .flatMap((t) => [t, ...t.split('-')])
    .map(stemWord)
    .filter((t) => t.length >= 3 && !OUTCOME_STOPWORDS.has(t)))
}

/**
 * bullet: { original, rewritten, addedMetrics, addedKeywords,
 *   metricBasis, metricVerify, metricDefend, suggestedBaseline,
 *   baselineBasis }
 * anchoredSkills: skills code assigned to THIS bullet (weave_anchor).
 * Returns [{ phrase, verb, objectWords, absentWords }].
 */
export function detectInventedOutcomes(bullet = {}, { anchoredSkills = [] } = {}) {
  const s = (v) => (typeof v === 'string' ? v : '')
  const original = s(bullet.original)
  const rewritten = foldUnicode(s(bullet.rewritten) || s(bullet.rewrittenText)).trim()
  if (!original || !rewritten || bullet.isNewAdded) return []
  const anchoredKeys = new Set((anchoredSkills || []).map((k) => canonicalSkillKey(k)))
  const allowedText = [
    original,
    ...(Array.isArray(bullet.addedMetrics) ? bullet.addedMetrics.filter((m) => typeof m === 'string') : []),
    s(bullet.metricBasis), s(bullet.metricVerify), s(bullet.metricDefend),
    s(bullet.suggestedBaseline), s(bullet.baselineBasis),
    ...(Array.isArray(bullet.addedKeywords) ? bullet.addedKeywords : [])
      .filter((k) => typeof k === 'string' && anchoredKeys.has(canonicalSkillKey(k))),
  ].join(' ')
  const allowed = contentStems(allowedText)
  const findings = []
  for (const m of rewritten.matchAll(OUTCOME_VERB_RE)) {
    const verb = m[1].toLowerCase()
    const rest = rewritten.slice(m.index + m[0].length)
    // Object = content words right after the verb, stopping at a
    // clause boundary / purpose clause ("... to ensure ...", ", ...").
    // Verify9 Lane A: the "to" inside "end-to-end" is not a clause
    // boundary — splitting there left object "end-" and flagged the
    // verbatim original "Implemented an end-to-end RAG chatbot" as an
    // invented outcome. Boundary words must not touch a hyphen.
    const objectText = rest.split(/[,;.()]|(?<![-\w])(?:to|for|by|while|before|after|during|resulting)(?![-\w])/i)[0]
    const objectWords = objectText.toLowerCase()
      .split(/[^a-z0-9+#/-]+/)
      .map((t) => t.replace(/^-+|-+$/g, ''))
      .filter((t) => t.length >= 3 && !OUTCOME_STOPWORDS.has(t))
      .slice(0, 4)
    if (objectWords.length === 0) continue
    const absentWords = objectWords.filter((w) =>
      ![w, ...w.split('-')].some((part) => allowed.has(stemWord(part))))
    // Majority-absent object = new outcome. A single absent modifier
    // on otherwise-original work ("created automation scripts" where
    // scripts are original) is a paraphrase, not an invention.
    const invented = objectWords.length === 1
      ? absentWords.length === 1
      : absentWords.length > objectWords.length / 2
    if (invented) {
      findings.push({
        phrase: `${verb} ${objectWords.join(' ')}`,
        verb, objectWords, absentWords,
      })
    }
  }
  return findings
}

/**
 * Roll invented-outcome bullets back to their original text (the
 * safe rewrite: proven keywords + verified numbers intact by
 * construction) and flag each one. Suggested metrics / woven skills
 * on a rolled-back bullet are removed with the rewrite and recorded
 * on the flag; the JD weave fallback may then re-weave an anchored
 * skill clause onto the original. Input is not mutated.
 */
export function applyInventedOutcomeGuard(bullets = [], { weavePlan = null } = {}) {
  const anchoredByBullet = new Map()
  for (const p of weavePlan?.plans || []) {
    if (p.lane !== 'weave_anchor' || !p.anchorBulletId) continue
    const k = String(p.anchorBulletId)
    if (!anchoredByBullet.has(k)) anchoredByBullet.set(k, [])
    anchoredByBullet.get(k).push(p.skill)
  }
  const rolledBack = []
  const out = (Array.isArray(bullets) ? bullets : []).map((b) => {
    if (!b || typeof b !== 'object' || Array.isArray(b)) return b
    const findings = detectInventedOutcomes(b, {
      anchoredSkills: anchoredByBullet.get(String(b.bulletId)) || [],
    })
    if (findings.length === 0) return { ...b }
    const original = String(b.original).trim()
    const flag = {
      bulletId: b.bulletId || null,
      kind: 'invented_outcome_rollback',
      phrases: findings.map((f) => f.phrase),
      action: `Rewrite claimed new outcome(s) ${findings.map((f) => `"${f.phrase}"`).join(', ')} absent from the original bullet and metric plan; rolled back to the original bullet. Verify with the candidate before claiming it.`,
      removedAddedKeywords: Array.isArray(b.addedKeywords) ? [...b.addedKeywords] : [],
      removedAddedMetrics: Array.isArray(b.addedMetrics) ? [...b.addedMetrics] : [],
    }
    rolledBack.push(flag)
    const next = {
      ...b,
      rewritten: original,
      addedKeywords: [],
      wovenMissingSkills: [],
      addedMetrics: [],
      inventedOutcomeRollback: flag,
      needsConfirmation: true,
    }
    if (b.rewrittenText) next.rewrittenText = original
    if (b.text) next.text = original
    if (b.metricStatus) next.metricStatus = 'none'
    if (b.metricNote) next.metricNote = null
    return next
  })
  return { bullets: out, rolledBack, flags: rolledBack }
}

/**
 * bullets: rewritten entries [{ bulletId, section, company, isCurrentRole,
 *   original, rewritten, isNewAdded, addedMetrics, addedKeywords,
 *   metricStatus, needsConfirmation, provenSkills?, matchedInExperience? }]
 * classifiedById: Map/object bulletId -> classifyBullet(original)
 * claimedOnlySkills: summary/Skills-only skills (never proven)
 * knownBulletIds: canonical ids (invented-bullet detection)
 * weavePlan: planWeaves() result (anchor enforcement, optional)
 */
export function checkBulletEngine({
  bullets = [],
  classifiedById = null,
  claimedOnlySkills = [],
  knownSkills = [],
  knownBulletIds = null,
  weavePlan = null,
} = {}) {
  const issues = []
  const push = (type, severity, bulletId, detail, fix) =>
    issues.push({ type, severity, bulletId: bulletId || null, detail, fix, source: 'bullet_engine' })

  const claimedSet = new Set((claimedOnlySkills || []).map((s) => canonicalSkillKey(s)))
  const knownIdSet = Array.isArray(knownBulletIds) ? new Set(knownBulletIds.map(String)) : null
  const anchorBySkill = new Map()
  if (weavePlan?.plans) {
    // Duplicate plans for one skill: weave_anchor wins over a later
    // prep_doc_only duplicate (defence in depth; planner dedupes too).
    const laneRank = { weave_anchor: 3, secondary_note: 2, prep_doc_only: 1, already_proven: 0 }
    for (const p of weavePlan.plans) {
      const k = String(p.skill).toLowerCase()
      const prev = anchorBySkill.get(k)
      if (!prev || (laneRank[p.lane] ?? 0) > (laneRank[prev.lane] ?? 0)) anchorBySkill.set(k, p)
    }
  }
  const getClassified = (b) => {
    if (classifiedById) {
      const c = classifiedById instanceof Map
        ? classifiedById.get(String(b.bulletId))
        : classifiedById[String(b.bulletId)]
      if (c) return c
    }
    return b.original ? classifyBullet(b.original, { knownSkills }) : null
  }

  for (const b of Array.isArray(bullets) ? bullets : []) {
    if (!b || typeof b !== 'object') {
      push('empty_bullet', 'error', null, 'Bullet entry is null or not an object.', 'Return a full bullet object for every bulletId.')
      continue
    }
    const id = b.bulletId || null
    // Round75: array rewritten/original String() coercion se asal bullet fake tha.
    const s75 = (v) => (typeof v === 'string' ? v : '')
    const rewritten = foldUnicode(s75(b.rewritten) || s75(b.rewrittenText)).trim()
    const original = s75(b.original)
    if (!rewritten) {
      push('empty_bullet', 'error', id, 'Rewritten bullet is empty.', 'Return the full rewritten bullet text.')
      continue
    }

    // Invented bullet: unknown id, or new bullet without confirmation flag
    // / proving only a missing (unclaimed) skill.
    if (knownIdSet && !b.isNewAdded && id && !knownIdSet.has(String(id))
        && !isCodeSplitBulletId(id, knownIdSet)) {
      push('invented_bullet', 'error', id,
        `bulletId "${id}" is not a bullet on this resume.`,
        'Use only the exact bulletIds given; invented bullets are dropped.')
    }
    if (b.isNewAdded) {
      if (!b.needsConfirmation) {
        push('invented_bullet', 'error', id,
          'New bullet is not flagged needsConfirmation; invented experience must never ship unflagged.',
          'Flag needsConfirmation and keep it out of DOCX until admin confirms it on the call.')
      }
      const provesMissingOnly = (b.addedKeywords || []).length > 0 &&
        (b.addedKeywords || []).every((k) => !claimedSet.has(canonicalSkillKey(k)) &&
          !(knownSkills || []).some((s) => canonicalSkillKey(s) === canonicalSkillKey(k)))
      if (provesMissingOnly) {
        push('invented_bullet', 'error', id,
          `New bullet proves only missing skill(s) ${(b.addedKeywords || []).join(', ')} the candidate never claimed.`,
          'A new bullet may only prove a skill already in the Skills section/summary; missing skills go to the preparation document.')
      }
    }

    const classified = getClassified(b)

    // Keyword retention: every keyword the original bullet PROVED must
    // survive the rewrite (alias rename allowed, disappearance is not).
    if (classified && original && !b.isNewAdded) {
      const dropped = classified.provenSkills.filter((s) => !skillPresent(rewritten, s))
      if (dropped.length > 0) {
        push('keyword_dropped', 'error', id,
          `Proven keyword(s) dropped from bullet: ${dropped.join(', ')}. Original proved them; rewrite lost them.`,
          `Restore ${dropped.join(', ')} in this bullet — proven keywords never disappear in a rewrite.`)
      }
    }

    // Tense by role dates (current present, past past, irregular verbs).
    issues.push(...checkBulletTense(rewritten, b.isCurrentRole ? 'present' : 'past', id)
      .map((i) => ({ ...i, source: 'bullet_engine' })))

    // Ownership calibration.
    if (classified && original) {
      const rwOwnership = detectOwnership(rewritten).ownership
      const origOwnership = classified.ownership
      if (OWNERSHIP_RANK[origOwnership] > 0 && OWNERSHIP_RANK[rwOwnership] > OWNERSHIP_RANK[origOwnership]) {
        // Any rung up is inflation: supported -> co-led/contributed and
        // contributed -> led/sole-owner both invent ownership.
        push('ownership_inflation', 'error', id,
          `Ownership inflated: original was "${origOwnership}" ("${classified.ownershipEvidence || ''}") but rewrite claims "${rwOwnership}".`,
          `Calibrate back to ${origOwnership}: the candidate ${origOwnership === 'supported' ? 'supported' : 'contributed to'} this work, they did not ${rwOwnership === 'led' ? 'lead' : 'co-lead/contribute to'} it.`)
      } else if (detectOwnershipInflation(original, rewritten)) {
        // Verify6: contributed -> decomposed / supported -> delivered
        // is ownership inflation even though neither verb is
        // led-class; detectOwnership alone called it unknown.
        const f = detectOwnershipInflation(original, rewritten)
        push('ownership_inflation', 'error', id,
          `Ownership inflated: original opener was "${f.weakBase}" but rewrite claims solo "${f.strongForm}".`,
          `Restore the original ownership level (${f.weakBase}); a solo ${f.strongBase} claim needs candidate proof.`)
      } else if (origOwnership === 'unknown' && LED_CLAIM_RE.test(rewritten) && !LED_CLAIM_RE.test(original)) {
        push('ownership_inflation', 'review', id,
          'Rewrite adds a "led/owned" claim the original bullet does not support (ownership unknown).',
          'Keep "led" only if the candidate confirms they led this work on the call.')
      }
    }

    // Summary-only skill claimed as proven.
    const claimedProven = [
      ...(Array.isArray(b.provenSkills) ? b.provenSkills : []),
      ...(Array.isArray(b.matchedInExperience) ? b.matchedInExperience : []),
    ]
    for (const sk of claimedProven) {
      if (claimedSet.has(canonicalSkillKey(sk))) {
        push('summary_only_proven_claim', 'error', id,
          `Skill "${sk}" is summary/Skills-section only (claimed, no bullet proves it) but is claimed as proven/matched in experience.`,
          `Keep "${sk}" as claimed-only until a real bullet proves it or the candidate confirms the work.`)
      }
    }
    // Weaving a claimed-only skill into a bullet is a claim to confirm,
    // and weaving a missing skill outside its anchor bullet is off-plan.
    for (const kw of Array.isArray(b.addedKeywords) ? b.addedKeywords : []) {
      const plan = anchorBySkill.get(String(kw).toLowerCase())
      if (plan && plan.lane === 'secondary_note') {
        push('domain_hijack_weave', 'error', id,
          `Skill "${kw}" is a secondary-domain note (${plan.skillDomain} vs primary ${weavePlan.primaryDomain}); weaving it into a main-role bullet hijacks the domain.`,
          `Remove "${kw}" from this bullet; it stays a secondary note / preparation-document item.`)
      } else if (plan && plan.lane === 'weave_anchor' && plan.anchorBulletId && String(plan.anchorBulletId) !== String(id)) {
        push('weave_off_anchor', 'review', id,
          `Skill "${kw}" was planned for anchor bullet ${plan.anchorBulletId} but woven into ${id}.`,
          `Move "${kw}" to its anchor bullet where the work actually fits, or leave it out.`)
      } else if (plan && plan.lane === 'prep_doc_only') {
        push('weave_off_anchor', 'review', id,
          `Skill "${kw}" has no honest anchor bullet (prep-doc only) but was woven in.`,
          `Remove "${kw}" from the bullet; it belongs in the preparation document.`)
      }
    }

    // Undeclared skill weave: a skill that appears in the rewritten text
    // but was not proven in the original and is not declared in
    // addedKeywords is an invented claim hiding from every flag path
    // (critic round: DAX + HIPAA woven silently passed all guards and
    // raised proof-report coverage). Declared weaves go through the
    // anchor/admin-flag path above; undeclared ones are errors.
    {
      const declaredKeys = new Set((Array.isArray(b.addedKeywords) ? b.addedKeywords : [])
        .map((k) => canonicalSkillKey(k)))
      const origSkillKeys = new Set([
        ...(classified?.provenSkills || []),
        ...provenSkillsInBullet(original, knownSkills),
      ].map((sk) => canonicalSkillKey(sk)))
      // Numeric/version wall junk ("7", "10", "19") is not a skill
      // weave (28 Dec Alekya replay: baseline numbers read as
      // undeclared skills 7 and 10 and held resume/prep).
      const presentSkills = provenSkillsInBullet(rewritten, [
        ...(knownSkills || []),
        ...(claimedOnlySkills || []),
        ...(weavePlan?.plans || []).map((pl) => pl.skill),
      ]).filter((sk) => /[a-z]/i.test(sk) && sk.trim().length >= 2)
      const undeclared = presentSkills.filter((sk) =>
        !origSkillKeys.has(canonicalSkillKey(sk)) && !declaredKeys.has(canonicalSkillKey(sk))
        && !skillProvedByOriginal(sk, original))
      // Hard-claim skills (tools/compliance/claimed/target) = error.
      // Generic function words a rewrite may use descriptively
      // (logistics, forecasting, KPI) = review, unless the candidate
      // claims them / the plan targets them.
      const GENERIC_FUNCTION = GENERIC_FUNCTION_SKILLS
      const knownKeys = new Set([
        ...(knownSkills || []), ...(claimedOnlySkills || []),
        ...(weavePlan?.plans || []).map((pl) => pl.skill),
      ].map((sk) => canonicalSkillKey(sk)))
      const hard = undeclared.filter((sk) =>
        !GENERIC_FUNCTION.has(String(sk).toLowerCase()) || knownKeys.has(canonicalSkillKey(sk)))
      const generic = undeclared.filter((sk) => !hard.includes(sk))
      if (hard.length > 0) {
        push('undeclared_skill_weave', 'error', id,
          `Skill(s) ${hard.join(', ')} appear in the rewritten bullet but were not proven in the original and are not declared in addedKeywords.`,
          `Remove ${hard.join(', ')}, or declare in addedKeywords so it stays a claim to confirm on the call — never weave silently.`)
      }
      if (generic.length > 0) {
        push('undeclared_skill_weave', 'review', id,
          `Generic skill word(s) ${generic.join(', ')} appear in the rewritten bullet but were not in the original.`,
          `Confirm ${generic.join(', ')} describes the original work, or remove it.`)
      }
    }

    // Metric ladder: invented/unflagged number = error; flagged suggested
    // is honest but stays out of DOCX (admin flag, not an error here).
    const metric = classifyMetric(b)
    if (metric.level === 'suggested_unverified' && metric.unflagged) {
      push('invented_metric', 'error', id,
        `New number(s) ${metric.newTokens.join(', ')} appear with no addedMetrics/suggested_unverified flag — invented metric.`,
        'Remove the number, derive it from the original, or list it in addedMetrics as suggested_unverified for admin verification.')
    }

    // Invented outcome: new institution/discovery/assurance phrase
    // whose object is in neither the original nor the metric plan
    // (anchored assigned skill allowed). Error here; the rollback
    // itself runs in applyInventedOutcomeGuard before shipping.
    {
      const anchoredSkills = [...anchorBySkill.values()]
        .filter((p) => p.lane === 'weave_anchor' && String(p.anchorBulletId) === String(id))
        .map((p) => p.skill)
      const invented = detectInventedOutcomes(
        { ...b, original, rewritten }, { anchoredSkills })
      for (const f of invented) {
        push('invented_outcome_claim', 'error', id,
          `Rewrite claims new outcome "${f.phrase}" — "${f.absentWords.join(', ')}" appear in neither the original bullet nor the metric plan.`,
          'Roll back to the original/safe rewrite, or verify the outcome with the candidate and record it in the prep document before claiming it.')
      }
    }

    // Decision #2: ban tacked machine clauses like ", including X as part of this work".
    const tackedMatch = rewritten.match(/,\s*(?:including|incorporating|encompassing|utilizing|leveraging)\s+[^.;,]{1,60}\s+(?:as part of this work|into this work|in this work)\b/i)
    if (tackedMatch) {
      push('tacked_machine_clause', 'error', id,
        `Tacked machine clause "${tackedMatch[0].trim()}" reads robotic and non-candidate-written.`,
        `Remove "${tackedMatch[0].trim()}" and either integrate the proven skill naturally into the work mechanism or remove it if the original bullet has no proof.`)
    }

    // One bullet, one proof: two separate result claims or 2+ new skills
    // in one bullet reads as two achievements crammed together.
    const resultClaims = (rewritten.match(/\b(reduced|reducing|increased|increasing|improved|improving|cut|cutting|saved|saving|achieved|boosted|boosting|lowered|lowering|raised|raising|eliminated|eliminating|accelerated|accelerating|doubled|halved)\b/gi) || []).length
    const newSkillCount = (Array.isArray(b.addedKeywords) ? b.addedKeywords : [])
      .filter((k) => !wordBoundaryIncludes(original, k)).length
    // No semicolon needed: "reduced X by 20%, increased Y by 30% and
    // cut Z by 40%" is three claims in one bullet (critic round).
    if (resultClaims >= 2 || newSkillCount >= 2) {
      push('one_bullet_one_proof', 'review', id,
        newSkillCount >= 2
          ? `Bullet weaves ${newSkillCount} new skills at once; one bullet should prove one claim.`
          : 'Bullet carries two separate result claims; one bullet should prove one claim.',
        'Split into two bullets, or keep the stronger proof here and move the other claim to its own bullet.')
    }

    // Length guard: ~2 lines review; 400+ chars is an error, never a
    // clean pass (critic round: 592-char bullet passed critic loop).
    if (rewritten.length > 400) {
      push('bullet_too_long', 'error', id,
        `Bullet is ${rewritten.length} chars (over 400 chars / ~4 lines).`,
        'Split or tighten to roughly 2 lines without dropping proven keywords or verified numbers.')
    } else if (rewritten.length > LENGTH_WARN_CHARS) {
      push('bullet_too_long', 'review', id,
        `Bullet is ${rewritten.length} chars (over ~2 lines / ${LENGTH_WARN_CHARS} chars).`,
        'Tighten to roughly 2 lines without dropping proven keywords or verified numbers.')
    }
  }

  const normalizedIssues = normalizeExactFaults(issues, {
    defaultLocation: 'bullet',
    textByLocation: (loc) => {
      const hit = (Array.isArray(bullets) ? bullets : []).find((b) => b && String(b.bulletId) === String(loc))
      return hit ? (hit.rewritten || hit.rewrittenText || hit.original || '') : ''
    },
  })
  return {
    issues: normalizedIssues,
    errors: normalizedIssues.filter((i) => i.severity === 'error'),
    reviews: normalizedIssues.filter((i) => i.severity === 'review'),
    passed: normalizedIssues.every((i) => i.severity !== 'error'),
  }
}

/**
 * Existing cert/degree/section guard, joined not duplicated: delegates to
 * rewriteGuards.checkRewrite and returns only its section-family issues.
 * In fullResumeRewrite the full checkRewrite already runs, so this is for
 * standalone bullet-engine evaluation.
 */
export function runSectionGuards(args = {}) {
  const res = checkRewrite(args)
  const sectionTypes = new Set(['section_loss', 'invented_section_item', 'duplicate_skill'])
  const issues = res.issues.filter((i) => sectionTypes.has(i.type))
  return { issues, errors: issues.filter((i) => i.severity === 'error') }
}

export default { checkBulletEngine, runSectionGuards, LENGTH_WARN_CHARS, detectInventedOutcomes, applyInventedOutcomeGuard, skillProvedByOriginal }
