/**
 * Proof Report — evidence numbers a candidate/admin can verify, no
 * invented rating.
 *
 * - JD coverage before/after over the evidence skill list. SAMPLE label
 *   is mandatory when the JD data is sample; when sample size is unknown
 *   the report says so instead of inventing a denominator.
 *   Sense-based woven missing skills enter the DOCX by default
 *   (defaultAllowedWoven, disclosed in prepDocEntries) but do NOT
 *   count as covered — coverage only rises on proof. Senseless weaves
 *   are blockedSenselessWoven. pendingConfirmation is a deprecated
 *   alias of woven-but-unproven, not a confirm gate.
 * - Truth check result (bullet-engine guards).
 * - Keyword retention % (proven keywords kept / proven keywords total).
 * - Bullet quality score with a transparent formula, calculation shown:
 *     action 20 + tool 20 + scope 20 + result 25 + ownership 15 = 100
 *   Suggested-unverified metrics score 0 on result until confirmed.
 */

import { classifyBullet, SKILL_ALIASES, isNonUseForSkill, canonicalSkillKey, skillProvenByVerbForm } from './bulletParser.js'
import { classifyMetric, docxGate } from './metricLadder.js'
import { wordBoundaryIncludes } from '../validation/rewriteGuards.js'
import { skillSense } from './anchorScore.js'

export const QUALITY_FORMULA =
  'action(20: strong verb=20, weak opener=5, none=0) + tool(20: proven tool in bullet) + scope(20: 2+ scope signals=20, 1=10) + result(25: verified/derived metric=25, qualitative outcome=15, suggested-unverified=0 until confirmed) + ownership(15: clear led/contributed/supported=15, unknown=5) = 100'

export function scoreBullet(classified, { metricLevel = null } = {}) {
  classified = classified && typeof classified === 'object' && !Array.isArray(classified) ? classified : {} // Round73 array classified crash/passthrough nahi
  const action = !classified.actionVerb?.word ? 0 : classified.actionVerb.weak ? 5 : 20
  const tool = classified.provenSkills?.length > 0 ? 20 : 0
  const scopeSignals = classified.scope?.signals?.length || 0
  const scope = scopeSignals >= 2 ? 20 : scopeSignals === 1 ? 10 : 0
  let result = 0
  let resultNote = 'no result proven'
  if (metricLevel === 'suggested_unverified') {
    result = 0
    resultNote = 'suggested metric unverified: in DOCX by default + disclosed, quality result 0 until verified'
  } else if (classified.result?.hasMetric) {
    result = 25
    resultNote = metricLevel === 'derived' ? 'derived metric' : 'verified metric'
  } else if (classified.result?.qualitative || classified.result?.hasResult) {
    result = 15
    resultNote = 'qualitative outcome'
  }
  const ownership = classified.ownership && classified.ownership !== 'unknown' ? 15 : 5
  const total = action + tool + scope + result + ownership
  return {
    bulletId: typeof classified.bulletId === 'string' ? classified.bulletId : null, // Round73 array bulletId pointer passthrough nahi
    total,
    breakdown: { action, tool, scope, result, ownership },
    resultNote,
    type: typeof classified.type === 'string' ? classified.type : null, // Round73 array type passthrough nahi
  }
}

// Round65: array skill/text/sampleSize crash ya fake JD coverage — string/number hi asal.
const s65 = (v) => (typeof v === 'string' ? v : '')
const n65 = (v) => (typeof v === 'number' && Number.isFinite(v) ? v
  : (typeof v === 'string' && /^\d+(\.\d+)?$/.test(v.trim()) ? Number(v.trim()) : null))
function skillInAnyBullet(skill, texts) {
  if (!s65(skill)) return false
  // Negated / licence-only mention is not coverage, before or after.
  const alias = SKILL_ALIASES[skill.toLowerCase()]
  return texts.some((t) =>
    (wordBoundaryIncludes(t, skill) && !isNonUseForSkill(skill, t)) ||
    (alias && wordBoundaryIncludes(t, alias) && !isNonUseForSkill(alias, t)))
}

/**
 * originalBullets / rewrittenBullets: [{ bulletId, original, rewritten,
 *   addedKeywords, addedMetrics, metricStatus, isNewAdded, ... }]
 * jdEvidence: normalized evidence list (weavePlanner.normalizeJdEvidence)
 * guardResult: checkBulletEngine() result (truth check)
 */
export function buildProofReport({
  classifiedOriginals = [],
  rewrittenBullets = [],
  jdEvidence = [],
  jdSampleSize = null,
  isSampleJdData = false,
  guardResult = null,
  knownSkills = [],
  // keywordAlignment match% (benchmark denominator) when available, so the
  // two calculations sit side by side instead of contradicting each other.
  alignmentCoverage = null,
  // RERATE2 measurement wiring: skills wall + full JD skill set, so
  // coverage is reported on labelled denominators instead of a single
  // misleading 0% (proven-only over missing-only evidence).
  skillsWall = [],
  jdSkillSet = [],
  summaryText = '',
  // Admin-verified bullet ids from a trusted caller. Stored
  // confirmed/metricConfirmed flags on bullets are forgeable and
  // count for nothing here (critic, 22 Dec 2026).
  confirmedBulletIds = [],
} = {}) {
  const confirmedIds = new Set((Array.isArray(confirmedBulletIds) ? confirmedBulletIds : []).filter((x) => typeof x === 'string' || typeof x === 'number').map(String))
  const isConfirmed = (b) => confirmedIds.has(String(b?.bulletId || ''))
  const origTexts = (Array.isArray(classifiedOriginals) ? classifiedOriginals : []).map((c) => s65(c?.text))
  const rwTexts = (Array.isArray(rewrittenBullets) ? rewrittenBullets : [])
    .map((b) => s65(b?.rewritten) || s65(b?.rewrittenText))
    .filter(Boolean)

  // JD coverage: before = proven in original bullets; after = retained
  // proven skill, or a weave the admin has CONFIRMED. A sense-based
  // woven skill goes into the DOCX by default (disclosed) but is still
  // NOT coverage proof (critic round: plain declared Tableau weave
  // raised coverage 0 -> 100%); senseless weave is blocked.
  const confirmedWeaveKeys = new Set()
  for (const b of Array.isArray(rewrittenBullets) ? rewrittenBullets : []) {
    if (isConfirmed(b)) {
      for (const kw of Array.isArray(b.addedKeywords) ? b.addedKeywords : []) {
        confirmedWeaveKeys.add(canonicalSkillKey(kw))
      }
    }
  }
  const pendingSkills = new Set()
  const evidenceSkills = [...new Map(
    (Array.isArray(jdEvidence) ? jdEvidence : []).filter((e) => s65(e?.skill)).map((e) => [e.skill.toLowerCase(), e])
  ).values()]
  const beforeMatched = evidenceSkills.filter((e) => skillInAnyBullet(e.skill, origTexts))
  const afterMatched = evidenceSkills.filter((e) =>
    skillInAnyBullet(e.skill, rwTexts) &&
    (skillInAnyBullet(e.skill, origTexts) || confirmedWeaveKeys.has(canonicalSkillKey(e.skill))))
  const pending = evidenceSkills.filter((e) =>
    skillInAnyBullet(e.skill, rwTexts) && !afterMatched.includes(e))
  for (const e of pending) pendingSkills.add(e.skill.toLowerCase())
  // Labelled coverage lanes (RERATE2): proven (after, above) is the
  // strict lane; woven = skill text now in rewritten bullets (incl.
  // suggested-unverified weave, disclosed in prep); inResume = bullet
  // OR skills wall OR summary presence. None of these inflate proven.
  const wallTexts = (Array.isArray(skillsWall) ? skillsWall : [])
    .flatMap((s) => (typeof s === 'string' ? [s] : (s && typeof s === 'object' && !Array.isArray(s) ? Object.values(s).flat() : [])))
    .map((s) => (typeof s === 'string' ? s : s65(s?.name))).filter(Boolean)
  const inResumeTexts = [...rwTexts, wallTexts.join(' | '), s65(summaryText)]
  const wovenMatched = evidenceSkills.filter((e) => skillInAnyBullet(e.skill, rwTexts))
  const wallMatched = evidenceSkills.filter((e) => skillInAnyBullet(e.skill, [wallTexts.join(' | ')]))
  const inResumeMatched = evidenceSkills.filter((e) => skillInAnyBullet(e.skill, inResumeTexts))
  const lane = (list) => ({ matched: list.map((e) => e.skill), matchedCount: list.length,
    coveragePct: evidenceSkills.length ? Math.floor((list.length / evidenceSkills.length) * 100) : null })
  // Overall JD presence over the FULL JD skill set (proven + missing),
  // when the caller wires it — the number a candidate actually reads.
  const fullSet = [...new Map((Array.isArray(jdSkillSet) ? jdSkillSet : [])
    .map((s) => (typeof s === 'string' ? s : s65(s?.skill) || s65(s?.name)).trim())
    .filter(Boolean).map((s) => [s.toLowerCase(), s])).values()]
  const overallLane = (texts) => {
    const matched = fullSet.filter((s) => skillInAnyBullet(s, texts))
    return { matched, matchedCount: matched.length, total: fullSet.length,
      coveragePct: fullSet.length ? Math.floor((matched.length / fullSet.length) * 100) : null }
  }
  // Floor, never round up: 199/200 retained is not "100%".
  const pct = (n) => evidenceSkills.length ? Math.floor((n / evidenceSkills.length) * 100) : null
  const sampleSize = n65(jdSampleSize) ?? n65(evidenceSkills.find((e) => n65(e.totalJds))?.totalJds)
  const sampleLabel = isSampleJdData === true || evidenceSkills.some((e) => e.isSample === true) // Round79 array SAMPLE label fake nahi
    ? `SAMPLE JD data${sampleSize ? ` (n=${sampleSize} JDs)` : ''} — illustrative coverage, not live market proof`
    : sampleSize
      ? `Based on ${sampleSize} JDs`
      : 'JD sample size not available — coverage is over the evidence skill list only, no market denominator claimed'

  // Keyword retention over proven keywords.
  let provenTotal = 0
  let retained = 0
  const droppedKeywords = []
  const rwById = new Map((Array.isArray(rewrittenBullets) ? rewrittenBullets : []).map((b) => [String(b?.bulletId), b]))
  for (const c of Array.isArray(classifiedOriginals) ? classifiedOriginals : []) {
    const rw = rwById.get(String(c.bulletId))
    const rwText = rw ? (s65(rw.rewritten) || s65(rw.rewrittenText)) : ''
    for (const sk of (Array.isArray(c?.provenSkills) ? c.provenSkills : []).filter((x) => typeof x === 'string')) {
      provenTotal += 1
      const alias = SKILL_ALIASES[sk.toLowerCase()]
      if (rwText && ((wordBoundaryIncludes(rwText, sk) && !isNonUseForSkill(sk, rwText)) ||
          (skillProvenByVerbForm(sk, rwText) && !isNonUseForSkill(sk, rwText)) ||
          (sk.includes('(') && wordBoundaryIncludes(rwText, sk.replace(/\s*\(.*\)\s*$/, '').trim())) ||
          (alias && wordBoundaryIncludes(rwText, alias) && !isNonUseForSkill(alias, rwText)))) retained += 1
      else droppedKeywords.push({ bulletId: c.bulletId, keyword: sk })
    }
  }

  // Bullet quality before/after (same formula both sides).
  const beforeScores = (Array.isArray(classifiedOriginals) ? classifiedOriginals : []).map((c) => scoreBullet(c || {}))
  const afterScores = (Array.isArray(rewrittenBullets) ? rewrittenBullets : [])
    .filter((b) => (s65(b?.rewritten) || s65(b?.rewrittenText)).trim())
    // An unconfirmed invented bullet must not raise the quality average.
    .filter((b) => !b.isNewAdded || isConfirmed(b))
    .map((b) => scoreBullet(
      classifyBullet(s65(b.rewritten) || s65(b.rewrittenText), { bulletId: b.bulletId, knownSkills }),
      { metricLevel: classifyMetric(b).level }
    ))
  const avg = (list) => list.length
    ? Math.round((list.reduce((s, x) => s + x.total, 0) / list.length) * 10) / 10
    : null

  const metricLevels = { verified: 0, derived: 0, suggested_unverified: 0, none: 0 }
  const prepDocEntries = []
  for (const b of Array.isArray(rewrittenBullets) ? rewrittenBullets : []) {
    const m = classifyMetric(b)
    metricLevels[m.level] = (metricLevels[m.level] || 0) + 1
    if (m.prepDocEntry) prepDocEntries.push(m.prepDocEntry)
  }
  // Every added thing in the prep doc: woven skills too, not only metrics.
  // Declared addedKeywords + evidence skills detected in the rewrite
  // (undeclared weave) that no original bullet proves.
  const defaultAllowedWoven = []
  const blockedSenselessWoven = []
  const prepSkillSeen = new Set()
  for (const b of Array.isArray(rewrittenBullets) ? rewrittenBullets : []) {
    const original = s65(b?.original) || s65(b?.originalBullet)
    const rewritten = s65(b?.rewritten) || s65(b?.rewrittenText)
    const candidates = new Set([
      ...(Array.isArray(b.addedKeywords) ? b.addedKeywords : []),
      ...(Array.isArray(b.wovenMissingSkills) ? b.wovenMissingSkills : []),
      ...evidenceSkills.map((e) => e.skill)
        .filter((sk) => skillInAnyBullet(sk, [rewritten]) && !skillInAnyBullet(sk, [original])),
    ])
    for (const skill of candidates) {
      if (!s65(skill) || skillInAnyBullet(skill, origTexts)) continue
      const key = `${b.bulletId || ''}::${String(skill).toLowerCase()}`
      if (prepSkillSeen.has(key)) continue
      prepSkillSeen.add(key)
      const sense = skillSense(skill, original)
      const newAddedBlocked = b.isNewAdded === true && !isConfirmed(b) // Round79 array newAdded block fake nahi
      const allowed = sense.sense && !newAddedBlocked
      if (allowed) defaultAllowedWoven.push(skill)
      else blockedSenselessWoven.push(skill)
      prepDocEntries.push({
        bulletId: b.bulletId || null,
        kind: allowed ? 'woven_skill' : 'blocked_senseless_skill',
        skill,
        status: allowed ? 'default_allowed_disclosed' : 'blocked',
        anchorScore: sense.score,
        anchorReasons: sense.reasons,
        question: allowed
          ? `Added to your resume by default: "${skill}" now appears in this bullet because the work described connects to it (${sense.reasons.join('; ')}). Be ready to explain your real hands-on experience with ${skill} in the interview; if you do not have it, tell admin and it will be removed.`
          : `Not added to your resume: "${skill}" was suggested for this bullet but the original work does not connect to it (or the bullet itself needs verification), so it was blocked. If you genuinely used ${skill} here, tell admin with a real example; otherwise prepare/learn it before claiming it.`,
      })
    }
  }

  return {
    jdCoverage: {
      // One calculation, clear label: this % is over the MISSING-skill evidence
      // list only, so "before" is ~0% by construction. It is NOT the
      // keywordAlignment match% (benchmark denominator) and the two must
      // never be shown as the same number (live-bucket critic: 0% vs
      // alignment clash).
      basis: 'missing_skill_evidence_only',
      basisLabel: `Coverage of the ${evidenceSkills.length} missing JD skill(s) targeted for weaving — before is near 0% by construction (these skills were missing). This is not the overall JD match %.`,
      alignmentMatchPercent: alignmentCoverage?.matchPercent ?? alignmentCoverage?.beforePercent ?? null,
      alignmentCoverageAfterPercent: alignmentCoverage?.afterPercent ?? null,
      alignmentNote: alignmentCoverage
        ? 'Overall JD match % comes from keywordAlignment (benchmark denominator); jdCoverage here tracks only the targeted missing skills.'
        : 'Overall JD match % is computed separately by keywordAlignment (benchmark denominator) and is not this number.',
      sampleLabel,
      isSample: isSampleJdData === true || evidenceSkills.some((e) => e.isSample === true), // Round79 array sample fake nahi
      sampleSize,
      evidenceSkillCount: evidenceSkills.length,
      before: { matched: beforeMatched.map((e) => e.skill), matchedCount: beforeMatched.length, coveragePct: pct(beforeMatched.length) },
      after: { matched: afterMatched.map((e) => e.skill), matchedCount: afterMatched.length, coveragePct: pct(afterMatched.length) },
      // RERATE2: after=proven-only can legitimately be 0% while the
      // rewrite DID weave/wall skills. Report every lane labelled so
      // 0% proven is never read as "JD coverage did nothing".
      wovenAfter: lane(wovenMatched),
      wallAfter: lane(wallMatched),
      inResumeAfter: lane(inResumeMatched),
      overallJdPresence: fullSet.length ? {
        basis: 'full_jd_skill_set_in_resume_text',
        before: overallLane(origTexts),
        after: overallLane(inResumeTexts),
      } : null,
      coverageLanesNote: 'after = proven/confirmed only; wovenAfter = skill text in rewritten bullets (suggested-unverified weave included, prep-disclosed); inResumeAfter = bullets + skills wall + summary. Only after counts as proof.',
      defaultAllowedWoven: [...new Set(defaultAllowedWoven)],
      blockedSenselessWoven: [...new Set(blockedSenselessWoven)],
      // Deprecated alias: woven-but-unproven, NOT awaiting confirmation.
      pendingConfirmation: pending.map((e) => e.skill),
      pendingConfirmationMeaning: 'woven_unproven_disclosed_not_awaiting_confirmation',
      stillMissing: evidenceSkills
        .filter((e) => !afterMatched.includes(e) && !pending.includes(e))
        .map((e) => ({ skill: e.skill, jdEvidence: e.label, tier: e.tier })),
    },
    truthCheck: guardResult
      ? {
          passed: guardResult.passed,
          errorCount: guardResult.errors.length,
          reviewCount: guardResult.reviews.length,
          errorTypes: [...new Set(guardResult.errors.map((i) => i.type))],
        }
      : null,
    keywordRetention: {
      provenTotal,
      retained,
      retentionPct: provenTotal ? Math.floor((retained / provenTotal) * 100) : null,
      dropped: droppedKeywords,
    },
    bulletQuality: {
      formula: QUALITY_FORMULA,
      beforeAvg: avg(beforeScores),
      afterAvg: avg(afterScores),
      before: beforeScores,
      after: afterScores,
    },
    metricLadder: metricLevels,
    prepDocEntries,
    docxGate: docxGate(Array.isArray(rewrittenBullets) ? rewrittenBullets : [], { missingSkills: evidenceSkills.map((e) => e.skill), confirmedBulletIds }),
    note: 'Scores are deterministic counts from the formula above, not a hiring prediction. Sense-based woven skills and declared suggested metrics are in the DOCX by default and disclosed in prepDocEntries; they count as coverage/quality proof only once verified.',
  }
}

export default { buildProofReport, scoreBullet, QUALITY_FORMULA }
