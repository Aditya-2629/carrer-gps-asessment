/**
 * Final bullet safety repair (28 Dec 2026, six-resume GPT-OSS
 * verify: resume/prep HELD 5/6).
 *
 * Why this exists: every safety repair lane (identity lock,
 * repairGuardErrors, claim calibration, no-sense/hijack strip,
 * invented-outcome rollback) runs BEFORE later mutation lanes —
 * critic fix round, metric/weave top-ups after rollback, quality
 * lanes, ship-gate tense/baseline repair, keyword guard, metric
 * reconcile. Those lanes reintroduced safety faults on the exact
 * shipped text (unknown _split id, qualifier dropped by baseline
 * insertion, undeclared/invented skill, undeclared metric), and
 * the ship gate then held resume/prep for faults code could have
 * repaired precisely. Detection without a final repair is a hold,
 * not a fix.
 *
 * Repair weightage (standing rule): precise repair first (strip
 * only the false clause / restore only the qualifier / declare
 * only the number), revert-to-original fallback second, flag
 * last. A safety fault that survives this pass still holds
 * resume/prep via computeShipGate; a small fault never does.
 * USP is never cut to pass: declared anchored weaves, declared
 * suggested metrics/baselines and the skills wall are untouched;
 * only undeclared/false claims leave the bullet, and each repair
 * is admin-flagged, never silent.
 *
 * Dynamic rules only — no candidate/skill/bullet-specific cases.
 * Pure code, no LLM. Input bullets are not mutated.
 */
import {
  extractNumberTokens, restoreDroppedQualifiers, isCodeSplitBulletId,
  CURATED_SKILL_VOCAB, vocabSkillInText, wordBoundaryIncludes,
} from './rewriteGuards.js'
import {
  provenSkillsInBullet, canonicalSkillKey, GENERIC_FUNCTION_SKILLS,
} from '../bulletEngine/bulletParser.js'
import { skillProvedByOriginal, applyInventedOutcomeGuard } from '../bulletEngine/bulletGuards.js'
import { stripSkillMention } from '../bulletEngine/jdWeaveFallback.js'
import { syncShippedRewriteAliases } from '../../../utils/emptyRewriteGuard.js'
import { placeholderHits } from '../../../utils/placeholderGuard.js'

const s = (v) => (typeof v === 'string' ? v : '')
const esc = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const VERSION_RE = /\b(?:react|angular|vue|java|python|node|typescript|javascript|kubernetes|docker|postgresql|postgres|mysql|mongodb|redis|kafka|next|express|django|flask|php|go|rust|swift|kotlin|android|ios|html|css|oauth|spring|jest|webpack|bootstrap|laravel|rails|dotnet|\.net)\s*(?:\.js)?\s*v?(\d+(?:\.\d+)*)/gi
const MULTIPLIER_RE = /\b(doubled|tripled|quadrupled|halved|tenfold|twofold|threefold|fourfold|fivefold|hundredfold)\b/gi
const LABEL_RE = /\b(personal|work|academic|internship|freelance)\s+(project|internship|work)\b|\binternship\b/i
const BASELINE_CLAUSE_RE = /\((?:down to|up to|from|about)[^)]*?\babout\s+[\d$][^)]*?\)|\b(?:down to|up to)\s+about\s+[\d$][^.;]*?\bfrom\s+about\s+[\d$][^.;]*/i

function setText(b, text) {
  b.rewritten = text
  syncShippedRewriteAliases(b, text)
  if (!s(b.text) || s(b.text) !== s(b.original)) b.text = text
  return b
}

function clearDeclarationsNotInText(b, text) {
  const low = text.toLowerCase()
  b.addedKeywords = (Array.isArray(b.addedKeywords) ? b.addedKeywords : [])
    .filter((k) => wordBoundaryIncludes(text, k))
  if (Array.isArray(b.wovenMissingSkills)) {
    b.wovenMissingSkills = b.wovenMissingSkills
      .filter((k) => wordBoundaryIncludes(text, k))
    if (!b.wovenMissingSkills.length && b.keywordStatus === 'suggested_unverified') {
      delete b.keywordStatus
    }
  }
  b.addedMetrics = (Array.isArray(b.addedMetrics) ? b.addedMetrics : [])
    .filter((m) => extractNumberTokens(String(m)).every((t) =>
      extractNumberTokens(text).some((x) => x.key === t.key)))
  if (s(b.suggestedBaseline) && !low.includes(s(b.suggestedBaseline).toLowerCase().trim())) {
    b.suggestedBaseline = ''
    b.baselineBasis = ''
  }
  if (!b.addedMetrics.length && !s(b.suggestedBaseline)
      && b.metricStatus === 'suggested_unverified') {
    b.metricStatus = 'none'
    b.needsMetricConfirmation = false
  }
  return b
}

function revertToOriginal(b) {
  const original = s(b.original).trim()
  if (!original) return b
  setText(b, original)
  clearDeclarationsNotInText(b, original)
  b.restoredOriginal = true
  return b
}

function ensureMetricDisclosure(b, metricLabel) {
  b.metricStatus = 'suggested_unverified'
  b.needsMetricConfirmation = true
  b.needsConfirmation = true
  const mentions = (t) => s(t).toLowerCase()
    .includes(String(metricLabel).toLowerCase().slice(0, 24))
  if (!mentions(b.metricBasis) || s(b.metricBasis).trim().length < 20) {
    b.metricBasis = `Suggested metric "${metricLabel}" sized to the scope of this ${b.section === 'projects' ? 'project' : 'role'} work at ${b.company || 'this employer'}; swap in your real number if it is better, keep the floor only if you can defend the scope.`
  }
  if (!mentions(b.metricVerify)) {
    b.metricVerify = `Verify, adjust or remove "${metricLabel}" before sending. Confirm the real scope from the system, table or person you counted.`
  }
  if (!b.metricInterviewQuestion) b.metricInterviewQuestion = `How did you measure "${metricLabel}"?`
  if (!mentions(b.metricDefend)) {
    b.metricDefend = `Explain the scope, period and source behind "${metricLabel}"; correct it to your real count if it differs.`
  }
}

/**
 * bullets: shipped bullet list (any lane's output).
 * opts: { knownBulletIds, bulletItems, knownSkills, claimedSkills,
 *   targetSkills, weavePlan, verifiedYoe }
 * Returns { bullets, repairs: [string], flags: [{bulletId, kind,
 *   action}], dropped: [bulletId] }.
 */
export function repairBulletSafety(bullets = [], opts = {}) {
  const repairs = []
  const flags = []
  const dropped = []
  const flag = (bulletId, kind, action) => flags.push({ bulletId: bulletId || null, kind, action })
  const knownIds = new Set([
    ...(Array.isArray(opts.knownBulletIds) ? opts.knownBulletIds : []),
    ...(Array.isArray(opts.bulletItems) ? opts.bulletItems.map((b) => b?.bulletId) : []),
  ].filter(Boolean).map(String))
  const claimedKeys = new Set((opts.claimedSkills || []).map(canonicalSkillKey))
  const knownKeys = new Set((opts.knownSkills || []).map(canonicalSkillKey))
  const targetKeys = new Set((opts.targetSkills || []).map(canonicalSkillKey))
  const planSkills = (opts.weavePlan?.plans || []).map((p) => p.skill).filter(Boolean)
  const anchoredByBullet = new Map()
  for (const p of opts.weavePlan?.plans || []) {
    if (p.lane !== 'weave_anchor' || !p.anchorBulletId) continue
    const k = String(p.anchorBulletId)
    if (!anchoredByBullet.has(k)) anchoredByBullet.set(k, new Set())
    anchoredByBullet.get(k).add(canonicalSkillKey(p.skill))
  }
  const skillUniverse = [...new Set([
    ...(opts.knownSkills || []), ...(opts.claimedSkills || []),
    ...(opts.targetSkills || []), ...planSkills,
  ].filter((x) => typeof x === 'string' && x.trim()))]

  // --- Structural pass: null / duplicate / unknown / new-added ---
  const seenIds = new Set()
  let out = []
  for (const raw of Array.isArray(bullets) ? bullets : []) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      repairs.push('bullet-safety:null-bullet-dropped')
      flag(null, 'bullet_safety_null_dropped',
        'A null/non-object bullet entry was dropped before shipping; admin, check the bullet count against the original resume.')
      continue
    }
    const b = { ...raw }
    const id = s(b.bulletId)
    if (id && seenIds.has(id)) {
      dropped.push(id)
      repairs.push(`bullet-safety:duplicate-dropped:${id}`)
      flag(id, 'bullet_safety_duplicate_dropped',
        `Duplicate bulletId "${id}" appeared more than once; the first entry shipped and the duplicate was dropped.`)
      continue
    }
    if (id) seenIds.add(id)
    // Code split kept when the base is canonical and, where the
    // canonical text is available, the split carries that exact
    // original; a _split with a different/empty original is
    // writer-invented and dropped.
    const splitBaseItem = isCodeSplitBulletId(id, knownIds)
      ? (Array.isArray(opts.bulletItems) ? opts.bulletItems : [])
        .find((x) => String(x?.bulletId) === id.replace(/_split\d*$/, ''))
      : null
    const codeSplit = isCodeSplitBulletId(id, knownIds)
      && (!splitBaseItem || (s(b.original).trim()
        && s(b.original).trim() === s(splitBaseItem.text).trim()))
    if (knownIds.size && id && !b.isNewAdded && !knownIds.has(id) && !codeSplit) {
      dropped.push(id)
      repairs.push(`bullet-safety:unknown-bullet-dropped:${id}`)
      flag(id, 'bullet_safety_unknown_dropped',
        `BulletId "${id}" is not a bullet on this resume; the invented bullet was dropped before shipping, never remapped to another bullet.`)
      continue
    }
    if (b.isNewAdded) {
      const declared = Array.isArray(b.addedKeywords) ? b.addedKeywords : []
      const provesClaimed = declared.some((k) =>
        claimedKeys.has(canonicalSkillKey(k)) || knownKeys.has(canonicalSkillKey(k)))
      const provesOnlyMissing = declared.length > 0 && !provesClaimed
      if (provesOnlyMissing || declared.length === 0) {
        dropped.push(id || null)
        repairs.push(`bullet-safety:new-bullet-dropped:${id}`)
        flag(id, 'bullet_safety_new_bullet_dropped',
          'A new-added bullet that proves no skill the candidate already claims was dropped before shipping; missing skills stay wall-only + prep-verify.')
        continue
      }
      if (!b.needsConfirmation) {
        b.needsConfirmation = true
        repairs.push(`bullet-safety:new-bullet-flagged:${id}`)
        flag(id, 'bullet_safety_new_bullet_flagged',
          'A new-added bullet shipped unflagged; needsConfirmation was set so admin verifies it with the candidate before sending.')
      }
    }
    out.push(b)
  }
  // Missing canonical bullets restored from the candidate's own text.
  for (const item of Array.isArray(opts.bulletItems) ? opts.bulletItems : []) {
    if (!item?.bulletId || seenIds.has(String(item.bulletId))) continue
    const text = s(item.text)
    if (!text) continue
    out.push({
      bulletId: item.bulletId, section: item.section, roleTitle: item.roleTitle,
      company: item.company, dates: item.dates, isCurrentRole: item.isCurrentRole,
      original: text, rewritten: text, rewrittenText: text, text,
      isNewAdded: false, addedMetrics: [], addedKeywords: [],
      metricStatus: 'none', needsMetricConfirmation: false, needsConfirmation: false,
      restoredOriginal: true,
    })
    seenIds.add(String(item.bulletId))
    repairs.push(`bullet-safety:missing-restored:${item.bulletId}`)
    flag(item.bulletId, 'bullet_safety_missing_restored',
      'A canonical bullet was missing from the shipped list; the candidate\'s original wording was restored.')
  }
  if (knownIds.size) {
    const order = new Map([...knownIds].map((id, i) => [id, i]))
    const baseOrder = (id) => order.get(String(id).replace(/_split\d*$/, '')) ?? 1e9
    out = out.map((b, i) => ({ b, i }))
      .sort((x, y) => baseOrder(x.b.bulletId) - baseOrder(y.b.bulletId) || x.i - y.i)
      .map((x) => x.b)
  }

  // --- Per-bullet content pass (bounded: strip one fault class
  // per iteration, re-read the text, never loop forever) ---
  for (const b of out) {
    const id = b.bulletId || null
    const original = s(b.original)
    let text = s(b.rewritten) || s(b.rewrittenText)
    if (!text.trim() && original.trim()) {
      text = original.trim()
      setText(b, text)
      repairs.push(`bullet-safety:empty-restored:${id}`)
      flag(id, 'bullet_safety_empty_restored',
        'An empty rewrite was restored to the candidate\'s original bullet before shipping.')
    }
    if (!text.trim()) continue

    // PII / placeholder: strip the token, revert if garbled.
    {
      let next = text
      for (const m of text.matchAll(/[^\s]+@[^\s]+\.[a-z]{2,}|(?:\+?\d[\d\s().-]{8,}\d)/gi)) {
        if (!original.includes(m[0])) next = next.replace(m[0], ' ')
      }
      for (const hit of placeholderHits(next)) {
        next = next.replace(hit.raw, ' ')
      }
      next = next.replace(/\s{2,}/g, ' ').replace(/\s+([,.;])/g, '$1').trim()
      if (next !== text) {
        if (next.split(/\s+/).filter(Boolean).length >= 3) {
          text = next; setText(b, text)
          repairs.push(`bullet-safety:pii-placeholder-stripped:${id}`)
          flag(id, 'bullet_safety_pii_placeholder_stripped',
            'A contact detail / placeholder slot not in the original bullet was stripped before shipping.')
        } else if (original.trim()) {
          revertToOriginal(b); text = s(b.rewritten)
          repairs.push(`bullet-safety:pii-placeholder-reverted:${id}`)
          flag(id, 'bullet_safety_pii_placeholder_reverted',
            'A contact detail / placeholder slot could not be stripped cleanly; the bullet reverted to the candidate\'s original wording.')
        }
      }
    }

    if (original && !b.isNewAdded) {
      // Qualifier / plus: precise restore, rewrite kept.
      const fixed = restoreDroppedQualifiers(original, text)
      if (fixed.restored.length) {
        text = fixed.text; setText(b, text)
        repairs.push(...fixed.restored.map((r) =>
          `bullet-safety:qualifier-restored:${id}:${r.raw}`))
        flag(id, 'bullet_safety_qualifier_restored',
          `Qualifier restored exactly as the candidate wrote it (${fixed.restored.map((r) => `"${r.raw}"`).join(', ')}); the rewrite and its suggested metric/weave were kept.`)
      }
      // Dropped original number: revert + re-attach declared
      // suggested metrics (USP kept, candidate fact restored).
      const rwKeys = new Set(extractNumberTokens(text).map((t) => t.key))
      const droppedNums = extractNumberTokens(original)
        .filter((t) => !rwKeys.has(t.key))
      if (droppedNums.length) {
        let restored = original.trim().replace(/[.;]+$/, '')
        for (const metric of Array.isArray(b.addedMetrics) ? b.addedMetrics : []) {
          const toks = extractNumberTokens(String(metric))
          if (toks.length && !toks.every((t) =>
            extractNumberTokens(restored).some((x) => x.key === t.key))) {
            restored += `, achieving ${String(metric).trim().replace(/[.;]+$/, '')}`
          }
        }
        text = `${restored}.`
        setText(b, text)
        b.restoredOriginal = true
        clearDeclarationsNotInText(b, text)
        repairs.push(`bullet-safety:dropped-number-restored:${id}`)
        flag(id, 'bullet_safety_dropped_number_restored',
          `Original number(s) ${[...new Set(droppedNums.map((t) => t.raw))].join(', ')} were dropped/changed in the rewrite; the candidate's wording was restored and declared suggested metrics re-attached.`)
      }
      // Invented label / years claim / direction flip: revert.
      const labelHit = text.match(LABEL_RE)
      const yoeHit = text.match(/\b(\d+(?:\.\d+)?)\s*(?:\+)?\s*(?:years?|yrs?)\b/i)
      const verifiedNum = parseFloat(s(opts.verifiedYoe).match(/\d+(?:\.\d+)?/)?.[0] || '')
      const yoeInvented = yoeHit && !new RegExp(`\\b${esc(yoeHit[1])}\\s*(?:\\+)?\\s*(?:years?|yrs?)\\b`, 'i').test(original)
        && !(Number.isFinite(verifiedNum) && Math.abs(parseFloat(yoeHit[1]) - verifiedNum) <= 0.01)
      if ((labelHit && !LABEL_RE.test(original)) || yoeInvented) {
        revertToOriginal(b); text = s(b.rewritten)
        repairs.push(`bullet-safety:${labelHit && !LABEL_RE.test(original) ? 'invented-label' : 'yoe-invented'}-reverted:${id}`)
        flag(id, 'bullet_safety_invented_claim_reverted',
          'The rewrite added a label/years claim the candidate never stated; the bullet reverted to the original wording.')
      }
    }

    // Invented / undeclared skill. Precise repair by legitimacy:
    // a claimed/known/target/anchored skill woven without a
    // declaration is DECLARED (claim-to-confirm, prep-disclosed,
    // USP kept) — stripping it would cut JD coverage for a
    // bookkeeping fault. A hard skill from nowhere (not original,
    // not claimed/known/target/anchored) is STRIPPED, clause-
    // precisely, revert fallback. Generic function wording is
    // never stripped (descriptive, review-only).
    if (original && !b.isNewAdded) {
      const legitimateNames = [...(opts.claimedSkills || []),
        ...(opts.knownSkills || []), ...(opts.targetSkills || []), ...planSkills]
        .filter((x) => typeof x === 'string' && x.trim())
      const isLegitimate = (sk) => {
        const key = canonicalSkillKey(sk)
        if (claimedKeys.has(key) || knownKeys.has(key) || targetKeys.has(key)) return true
        if (anchoredByBullet.get(String(id))?.has(key)) return true
        // Containment: claimed "SAP S/4HANA" legitimizes "SAP",
        // claimed "SQL" legitimizes "Advanced SQL Queries".
        return legitimateNames.some((name) =>
          wordBoundaryIncludes(name, sk) || wordBoundaryIncludes(sk, name))
      }
      for (let guard = 0; guard < 6; guard += 1) {
        const declaredKeys = new Set([
          ...(Array.isArray(b.addedKeywords) ? b.addedKeywords : []),
          ...(Array.isArray(b.wovenMissingSkills) ? b.wovenMissingSkills : []),
        ].map(canonicalSkillKey))
        // Longest first: "Golang" before its alias "Go", so the
        // strip cuts the actual mention, not a substring alias.
        // Numeric/version junk from a wall ("7", "19") is not a skill.
        const present = [...new Set([
          ...provenSkillsInBullet(text, skillUniverse),
          ...CURATED_SKILL_VOCAB.filter((sk) => vocabSkillInText(text, sk)),
        ])].filter((sk) => /[a-z]/i.test(sk) && sk.trim().length >= 2)
          .sort((a, b2) => b2.length - a.length)
        let acted = false
        for (const sk of present) {
          const key = canonicalSkillKey(sk)
          if (declaredKeys.has(key)) continue
          if (skillProvedByOriginal(sk, original)) continue
          const generic = GENERIC_FUNCTION_SKILLS.has(sk.toLowerCase())
          if (isLegitimate(sk)) {
            // Undeclared legitimate weave -> declare it.
            b.addedKeywords = [...(Array.isArray(b.addedKeywords) ? b.addedKeywords : []), sk]
            b.needsConfirmation = true
            repairs.push(`bullet-safety:weave-declared:${id}:${sk}`)
            flag(id, 'bullet_safety_weave_declared',
              `"${sk}" was woven into this bullet without a declaration; it is now declared in addedKeywords as a claim to confirm on the call (prep-disclosed), not a proven fact.`)
            acted = true
            break
          }
          if (generic) continue
          const cut = stripSkillMention(text, sk)
          if (cut) {
            text = cut; setText(b, text)
            repairs.push(`bullet-safety:skill-stripped:${id}:${sk}`)
            flag(id, 'bullet_safety_skill_stripped',
              `"${sk}" appeared in this bullet but is not in the original bullet, the candidate's claimed skills, or a declared anchored weave; it was stripped before shipping. Keep it wall-only + prep-verify; do not put it back without candidate proof.`)
          } else {
            revertToOriginal(b); text = s(b.rewritten)
            repairs.push(`bullet-safety:skill-reverted:${id}:${sk}`)
            flag(id, 'bullet_safety_skill_reverted',
              `"${sk}" could not be stripped cleanly from this bullet; it reverted to the candidate's original wording. Keep "${sk}" wall-only + prep-verify.`)
            acted = 'reverted'
          }
          if (acted !== 'reverted') acted = true
          break
        }
        if (acted === 'reverted') break
        if (!acted) {
          // Declared hard skill from nowhere (declared, but not
          // claimed/known/target/anchored and not in original):
          // strip + drop the declaration. Generic declared stays.
          const declared = [...new Set([
            ...(Array.isArray(b.addedKeywords) ? b.addedKeywords : []),
            ...(Array.isArray(b.wovenMissingSkills) ? b.wovenMissingSkills : []),
          ])].filter((sk) => typeof sk === 'string' && /[a-z]/i.test(sk))
          const offender = declared.find((sk) =>
            !skillProvedByOriginal(sk, original) && !isLegitimate(sk)
            && !GENERIC_FUNCTION_SKILLS.has(sk.toLowerCase())
            && (vocabSkillInText(text, sk) || wordBoundaryIncludes(text, sk)))
          if (!offender) break
          const dropDecl = (arr) => (Array.isArray(arr) ? arr : [])
            .filter((k) => canonicalSkillKey(k) !== canonicalSkillKey(offender))
          b.addedKeywords = dropDecl(b.addedKeywords)
          if (Array.isArray(b.wovenMissingSkills)) b.wovenMissingSkills = dropDecl(b.wovenMissingSkills)
          const cut = stripSkillMention(text, offender)
          if (cut) {
            text = cut; setText(b, text)
            repairs.push(`bullet-safety:skill-stripped:${id}:${offender}`)
            flag(id, 'bullet_safety_skill_stripped',
              `"${offender}" was declared woven but is in neither the original bullet nor the candidate's claimed/target skills; it was stripped and its declaration removed. Keep it wall-only + prep-verify.`)
          } else {
            revertToOriginal(b); text = s(b.rewritten)
            repairs.push(`bullet-safety:skill-reverted:${id}:${offender}`)
            flag(id, 'bullet_safety_skill_reverted',
              `"${offender}" could not be stripped cleanly from this bullet; it reverted to the candidate's original wording.`)
            break
          }
        }
      }
    }

    // Invented / undeclared metric: declare honestly, except a
    // size-impossible claim which is stripped/reverted.
    if (!b.isNewAdded) {
      for (let guard = 0; guard < 4; guard += 1) {
        const origKeys = new Set(extractNumberTokens(original).map((t) => t.key))
        const versionNums = new Set([...text.matchAll(VERSION_RE)].map((m) => m[1]))
        const declaredTokens = [
          ...(Array.isArray(b.addedMetrics) ? b.addedMetrics : []),
          ...(s(b.suggestedBaseline).trim() ? [b.suggestedBaseline] : []),
        ].flatMap((d) => extractNumberTokens(String(d)))
        const uncovered = extractNumberTokens(text).filter((t) =>
          !origKeys.has(t.key)
          && !(versionNums.has(String(t.value)) && !/[%$+]/.test(t.raw))
          && !declaredTokens.some((d) => d.value === t.value
            && (['%', 'x', 'k', 'm', 'b'].includes(t.unit)
              ? d.unit === t.unit
              : (!d.unit || !t.unit || d.unit === t.unit))))
        const multipliers = [...text.matchAll(MULTIPLIER_RE)].map((m) => m[1].toLowerCase())
          .filter((w) => !original.toLowerCase().includes(w)
            && !(Array.isArray(b.addedMetrics) ? b.addedMetrics : [])
              .some((m) => String(m).toLowerCase().includes(w)))
        // A declared too-large percent is still a safety fault
        // (declaring cannot cure size), so it enters repair even
        // when every number is declared.
        const declaredTooLarge = extractNumberTokens(text).filter((t) =>
          !origKeys.has(t.key) && t.unit === '%' && parseFloat(t.value) > 50
          && !new RegExp(`\\b${esc(t.value)}\\s*(?:%|percent)\\s+(?:of|coverage|share|proportion)\\b`, 'i').test(text))
        if (!uncovered.length && !multipliers.length && !declaredTooLarge.length) break
        // Baseline pair whose declaration was cleared by a later
        // lane: re-declare the pair as suggestedBaseline (prep
        // disclosure), numbers unchanged.
        const clause = text.match(BASELINE_CLAUSE_RE)?.[0]
        if (clause && uncovered.length
            && uncovered.every((t) => clause.toLowerCase().includes(t.raw.toLowerCase().replace(/^about\s+/, '')))) {
          const baseline = clause.replace(/^\(|\)$/g, '').trim()
          b.suggestedBaseline = baseline
          if (!s(b.baselineBasis).trim()) {
            b.baselineBasis = `Baseline "${baseline}" was added by us, sized around the candidate's own percent claim (percent unchanged, reader math exact: change divided by before). This is a suggested size, not a verified fact — please check, swap in the real before-after, and defend the starting point, period and source.`
          }
          ensureMetricDisclosure(b, baseline)
          repairs.push(`bullet-safety:baseline-declared:${id}:${baseline}`)
          flag(id, 'bullet_safety_baseline_declared',
            `Baseline pair "${baseline}" shipped without its suggestedBaseline declaration; the declaration was restored so prep discloses it as a suggested size.`)
          continue
        }
        const tooLarge = declaredTooLarge[0] || uncovered.find((t) => t.unit === '%'
          && parseFloat(t.value) > 50
          && !new RegExp(`\\b${esc(t.value)}\\s*(?:%|percent)\\s+(?:of|coverage|share|proportion)\\b`, 'i').test(text))
        if (tooLarge) {
          // Strip the clause carrying the impossible claim; if no
          // clean cut, revert. Declaring cannot cure size.
          const clauseRe = new RegExp(`\\s*[,;]\\s*[^,;.]*?${esc(tooLarge.raw)}[^,;.]*?(?=[,.;]|$)`, 'i')
          const parenRe = new RegExp(`\\s*\\([^)]*?${esc(tooLarge.raw)}[^)]*?\\)`, 'i')
          let next = text.replace(parenRe, '').replace(clauseRe, '')
          next = next.replace(/\s{2,}/g, ' ').replace(/\s+([,.;])/g, '$1').trim()
          if (next !== text && !extractNumberTokens(next)
              .some((t) => t.key === tooLarge.key)
              && next.split(/\s+/).filter(Boolean).length >= 3) {
            text = next; setText(b, text)
            clearDeclarationsNotInText(b, text)
            repairs.push(`bullet-safety:metric-too-large-stripped:${id}:${tooLarge.raw}`)
            flag(id, 'bullet_safety_metric_too_large_stripped',
              `Suggested result "${tooLarge.raw}" is over the 50% limit for a suggested claim; its clause was stripped before shipping.`)
          } else if (original.trim()) {
            revertToOriginal(b); text = s(b.rewritten)
            repairs.push(`bullet-safety:metric-too-large-reverted:${id}:${tooLarge.raw}`)
            flag(id, 'bullet_safety_metric_too_large_reverted',
              `Suggested result "${tooLarge.raw}" is over the 50% limit and could not be stripped cleanly; the bullet reverted to the original wording.`)
          }
          break
        }
        // Declare every uncovered number / multiplier as a
        // suggested_unverified metric with basis/verify/defend.
        const declared = Array.isArray(b.addedMetrics) ? [...b.addedMetrics] : []
        for (const t of uncovered) {
          const idx = text.toLowerCase().indexOf(t.raw.toLowerCase())
          const tail = idx >= 0
            ? text.slice(idx + t.raw.length).match(/^\s+([a-z][a-z-]{2,}(?:\s+[a-z][a-z-]{2,})?)/i)?.[1]
            : ''
          const decl = tail && !/^(and|with|for|the|per|in|on|to)$/i.test(tail)
            ? `${t.raw} ${tail}`.trim() : t.raw
          if (!declared.some((d) => String(d).toLowerCase() === decl.toLowerCase())) {
            declared.push(decl)
          }
          repairs.push(`bullet-safety:metric-declared:${id}:${decl}`)
          flag(id, 'bullet_safety_metric_declared',
            `New number "${decl}" shipped undeclared; it is now declared suggested_unverified with prep disclosure — verify/adjust with the candidate, never pass it as verified.`)
        }
        for (const w of multipliers) {
          if (!declared.some((d) => String(d).toLowerCase().includes(w))) declared.push(w)
          repairs.push(`bullet-safety:multiplier-declared:${id}:${w}`)
          flag(id, 'bullet_safety_metric_declared',
            `Multiplier claim "${w}" shipped undeclared; it is now declared suggested_unverified with prep disclosure.`)
        }
        b.addedMetrics = declared
        if (declared.length) ensureMetricDisclosure(b, declared[0])
        break
      }
    }
  }

  // Invented outcome (new institution/discovery phrase): existing
  // rollback guard, re-run on the final text so a later lane
  // cannot reintroduce it past the early pass.
  const outcome = applyInventedOutcomeGuard(out, { weavePlan: opts.weavePlan || null })
  if (outcome.rolledBack.length) {
    out = outcome.bullets
    for (const f of outcome.rolledBack) {
      repairs.push(`bullet-safety:invented-outcome-rolled-back:${f.bulletId}`)
      flags.push({ bulletId: f.bulletId, kind: f.kind, action: f.action })
    }
  }

  return { bullets: out, repairs, flags, dropped }
}

export default { repairBulletSafety }
