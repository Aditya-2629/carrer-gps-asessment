/**
 * LinkedIn Generative Optimizer (V3.0)
 *
 * Unified LinkedIn synthesis via OpenRouter ONLY (openai/gpt-oss-120b primary, fallback inside OpenRouter only; NO direct Groq/Gemini)
 * that analyzes the concrete differences between the candidate's actual scraped LinkedIn profile
 * and their parsed Resume.
 *
 * Directives:
 * 1. Zero Hallucination: Grounded in verified resume facts.
 * 2. Never Copy Raw Resume Bullets: Generates LinkedIn-native skimmable impact statements,
 *    identifies exact LinkedIn gaps per role, and outputs project replace notes.
 * 3. Robust Graceful Degradation: High-fidelity deterministic fallback if LLM is unavailable.
 */

import { jsonrepair } from 'jsonrepair'
import { llmGateway } from '../../ai/gateway/llmGateway.js'
import { matchCompany, isConcreteTechSkill, formatSkillName, isValidSkill } from './linkedinCrossAnalyzer.js'
import { cleanTargetRoleTitle } from '../../services/resumeValidator.js'
import {
  buildTask1HeadlinesAndBannerPrompt,
  buildTask2AboutAndFeaturedPrompt,
} from './linkedinSynthesis.prompt.js'
import { getDynamicFewShotExamples } from '../../services/promptExampleService.js'
import { getHiringManagerSearches } from '../../utils/situationalPlaybookEngine.js'
import { repairJoinedWords, repairHeadlineText } from '../../utils/candidateText.js'
import { provenSkills, verifiedYoe, buildKeywordMap, recruiterFilterChecklist, pasteGuide, alreadyGoodGate, validateGeneratedCopy, jdTitles, jdTitlesWithSource, otwVisibilityTrick, LINKEDIN_LLM_ROUTING, ABOUT_HARD_CAP } from './linkedinGuards.js'
import { buildSectionsChecklist, checkDateConsistency, featuredMediaSummary, pruneDuplicateAdvice } from './linkedinSections.js'
import { applyLinkedInCritic } from './linkedinCritic27Dec.js'
import { dedupeSkillList, dedupeCategorizedSkills } from '../../services/skillCasing.js'

/**
 * Dynamically derives 5 YOE-aware Open-to-Work titles based on the candidate's actual target role and experience.
 * Never outputs Senior/Lead/Staff/Principal for 0-2 yrs, and never outputs Lead/Staff/Principal for 3-5 yrs.
 */
export function deriveOpenToWorkTitles(targetRole, resumeContext = {}) {
  // Only real JD titles / held titles. Never generic Specialist/II/III.
  const titles = jdTitles(resumeContext, typeof targetRole === 'string' ? targetRole.trim() : '')
  return titles.length ? titles : []
}

/**
 * Locked rule (Aditya, 24 Dec 2026): every rewritten LinkedIn headline must
 * have the exact phrase "Open to Work" — hiring managers use this very phrase in Boolean
 * search. Code-enforced (no relying on the prompt),
 * headline always <=220 chars: if the phrase is absent, add it at the end;
 * to make room, cut the middle segments from the back, leaving the first title segment.
 * Replace variants (#OpenToWork, open-to-work,
 * Open for Work) with the exact phrase.
 */
export function ensureOpenToWork(headline, maxChars = 220) {
  // 28 Dec: tooti headline guard — complete segments, dangling tail
  // hatao, cap par word-boundary cut, "Open to Work" exact hamesha.
  return repairHeadlineText(headline, maxChars)
}

/** ensureOpenToWork on every item of the headline list (string or object shape). */
export function ensureOpenToWorkInHeadlines(headlines) {
  // Round50: true/array/null item spread se garbage headline object banta tha.
  return (Array.isArray(headlines) ? headlines : []).map((h) =>
    typeof h === 'string'
      ? ensureOpenToWork(h)
      : h && typeof h === 'object' && !Array.isArray(h)
        ? { ...h, headline: ensureOpenToWork(h.headline || h.text || '') }
        : { headline: ensureOpenToWork('') })
}

const FALLBACK_NOTE = 'Basic suggestions (deterministic fallback) — LLM synthesis was not available, so this copy is a proof-only basic version.'

/**
 * Headline metric↔employer fact-check (28 Dec fix 5, Alekya): a headline
 * shipped "40% latency reduction at Bank of America" while the 40%
 * bullet belongs to the Abbott Laboratories role. Code rule, no prompt
 * reliance: if a headline carries a % metric AND names an employer
 * (anywhere in the headline — juxtaposition reads as attribution), that
 * metric must appear in the original bullets of that employer
 * (composite "Collabera / Bank of America" and short "Abbott" for
 * "Abbott Laboratories" both match). Mismatch/unproven pairing rejects
 * the variant; a proven fallback or a metric-free stripped variant
 * replaces it, the rejection is admin-flagged, and "Open to Work" is
 * enforced on every headline that ships. A metric with no employer
 * named is not an attribution and passes this check.
 */
const COMPANY_SUFFIX_RE = /\b(laboratories|laboratory|labs?|inc\.?|llc|ltd\.?|corp\.?|corporation|company|technologies|technology|systems|solutions|group|holdings|international|global)\b/gi
function employerAliases(company) {
  const raw = typeof company === 'string' ? company : (company?.name || company?.text || '')
  const aliases = new Set()
  for (const part of String(raw).split(/\s*[/|\\]\s*|\s+[–—]\s+/)) {
    const clean = part.replace(/[.,;]+$/g, '').trim()
    if (clean.length < 3) continue
    aliases.add(clean)
    const short = clean.replace(COMPANY_SUFFIX_RE, ' ').replace(/\s+/g, ' ').trim()
    if (short.length >= 3) aliases.add(short)
  }
  return [...aliases].sort((a, b) => b.length - a.length)
}
const normalizePercent = (num) => `${parseFloat(num)}%`
function percentsIn(text) {
  return [...String(text || '').matchAll(/(\d+(?:\.\d+)?)\s*(?:%|percent\b)/gi)]
    .map((m) => normalizePercent(m[1]))
}
function headlineFactCheckExperiences(resumeContext = {}, profile = {}) {
  const canonical = resumeContext?.canonicalResume || resumeContext?.resumeJson || {}
  const lists = [canonical.experience, canonical.experiences,
    resumeContext?.experience, resumeContext?.experiences,
    profile?.experiences, profile?.experience]
  const list = lists.find((l) => Array.isArray(l) && l.length) || []
  return list.map((e) => {
    const company = typeof e?.company === 'string' ? e.company
      : (e?.company?.name || e?.companyName || e?.organization || '')
    const bulletText = [
      ...(Array.isArray(e?.bullets) ? e.bullets.map((b) => (typeof b === 'string' ? b : b?.text || '')) : []),
      ...(Array.isArray(e?.highlights) ? e.highlights.map((b) => (typeof b === 'string' ? b : b?.text || '')) : []),
      typeof e?.description === 'string' ? e.description : '',
      typeof e?.summary === 'string' ? e.summary : '',
    ].join('\n')
    return { company: String(company || '').trim(), aliases: employerAliases(company),
      metrics: new Set(percentsIn(bulletText)) }
  }).filter((e) => e.company)
}
const escapeRegExp = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const AT_EMPLOYER_STOP = new Set(['scale', 'present', 'once', 'least', 'risk', 'work', 'home', 'large'])

/** Returns null when the headline passes, else the mismatch detail. */
export function headlineMetricEmployerMismatch(headline, resumeContext = {}, profile = {}) {
  const text = typeof headline === 'string' ? headline : (headline?.headline || headline?.text || '')
  const metrics = [...new Set(percentsIn(text))]
  if (!metrics.length) return null
  const experiences = headlineFactCheckExperiences(resumeContext, profile)
  const claimedIdx = new Set()
  experiences.forEach((exp, i) => {
    if (exp.aliases.some((a) => new RegExp(`(?:^|[^A-Za-z0-9])${escapeRegExp(a)}(?:[^A-Za-z0-9]|$)`, 'i').test(text))) {
      claimedIdx.add(i)
    }
  })
  // "at <Capitalized Name>" with no matching original employer is still
  // an employer claim paired with the metric — unproven, reject.
  const unknownClaimed = []
  for (const m of String(text).matchAll(/\bat\s+([A-Z][A-Za-z0-9&.'-]*(?:\s+(?:of|the|and|&|[A-Z][A-Za-z0-9&.'-]*))*)/g)) {
    const name = m[1].replace(/[.,;|]+$/g, '').trim()
    if (!name || AT_EMPLOYER_STOP.has(name.toLowerCase())) continue
    const known = experiences.some((exp) => exp.aliases.some((a) =>
      a.toLowerCase() === name.toLowerCase() ||
      a.toLowerCase().startsWith(`${name.toLowerCase()} `) ||
      name.toLowerCase().startsWith(`${a.toLowerCase()} `)))
    if (!known) unknownClaimed.push(name)
  }
  if (!claimedIdx.size && !unknownClaimed.length) return null
  for (const metric of metrics) {
    const ownerIdx = experiences.map((exp, i) => (exp.metrics.has(metric) ? i : -1)).filter((i) => i >= 0)
    if (!unknownClaimed.length && ownerIdx.some((i) => claimedIdx.has(i))) continue
    return {
      type: 'headline_metric_employer_mismatch',
      field: 'headline',
      metric,
      claimedEmployer: unknownClaimed[0] ||
        [...claimedIdx].map((i) => experiences[i].company).join(', '),
      actualEmployers: ownerIdx.map((i) => experiences[i].company),
      headline: text,
      adminFlag: true,
      action: 'headline_variant_rejected_metric_employer_mismatch',
      fix: ownerIdx.length
        ? `The ${metric} metric is in the ${ownerIdx.map((i) => experiences[i].company).join(', ')} bullets, not the claimed employer — variant rejected, metric-free/correct fallback shipped.`
        : `The ${metric} metric paired with an employer is not in that employer's original bullets — variant rejected, metric-free/correct fallback shipped.`,
    }
  }
  return null
}

function metricFreeVariant(h) {
  const text = typeof h === 'string' ? h : (h?.headline || h?.text || '')
  const segments = String(text).split(/\s*[|•·]\s*/).filter(Boolean)
  // Drop only the metric clause inside a segment ("React, Spring Boot,
  // 40% latency reduction at Bank of America" keeps the skills).
  let kept = segments.map((s) => {
    if (!percentsIn(s).length) return s
    return s.split(/\s*,\s*/).filter((part) => part && !percentsIn(part).length).join(', ')
  }).filter(Boolean)
  if (!kept.length || percentsIn(kept.join(' | ')).length) {
    const stripped = String(text)
      .replace(/,?[^,|•·]*\d+(?:\.\d+)?\s*(?:%|percent\b)[^,|•·]*/gi, '')
      .replace(/\s{2,}/g, ' ').replace(/^[\s,|•·-]+|[\s,|•·-]+$/g, '').trim()
    kept = stripped ? [stripped] : []
  }
  if (!kept.length) return null
  const headline = ensureOpenToWork(kept.join(' | '))
  if (!headline || percentsIn(headline).length) return null
  return typeof h === 'string' ? headline
    : { ...h, headline,
        whyItWorks: 'Metric-free variant: the original metric was paired with the wrong employer, so the metric segment was removed. Target title and proven skills stay, ending with "Open to Work".' }
}

/**
 * Fact-checks headline variants, replaces rejected ones from
 * fallbackHeadlines (proven first), then a metric-free stripped variant.
 * Every shipped headline carries the exact "Open to Work".
 */
export function applyHeadlineFactCheck(headlines, fallbackHeadlines = [], resumeContext = {}, profile = {}, { targetCount = null } = {}) {
  const input = (Array.isArray(headlines) ? headlines : []).slice(0, 2)
  const target = Math.min(2, targetCount ?? input.length)
  const accepted = []
  const rejected = []
  const adminFlags = []
  const seen = new Set()
  const push = (h) => {
    const text = typeof h === 'string' ? h : (h?.headline || h?.text || '')
    if (!String(text).trim()) return false
    const shipped = typeof h === 'string' ? ensureOpenToWork(text)
      : { ...h, headline: ensureOpenToWork(text) }
    const key = String(typeof shipped === 'string' ? shipped : shipped.headline).toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    accepted.push(shipped)
    return true
  }
  for (const h of input) {
    const mismatch = headlineMetricEmployerMismatch(h, resumeContext, profile)
    if (mismatch) { rejected.push(h); adminFlags.push(mismatch) } else push(h)
  }
  for (const cand of (Array.isArray(fallbackHeadlines) ? fallbackHeadlines : [])) {
    if (accepted.length >= target) break
    if (!headlineMetricEmployerMismatch(cand, resumeContext, profile)) push(cand)
  }
  for (const h of rejected) {
    if (accepted.length >= target) break
    const variant = metricFreeVariant(h)
    if (variant && !headlineMetricEmployerMismatch(variant, resumeContext, profile)) push(variant)
  }
  return { headlines: accepted.slice(0, 2), rejected, adminFlags, flags: adminFlags }
}

/** If the headline falls after validation, re-pad from the proven fallback and make it 2. */
function padHeadlinesWithFlags(validatedHeadlines, candidates, profile, resumeContext) {
  const validatedCandidates = []
  for (const cand of candidates || []) {
    const v = validateGeneratedCopy({ headlines: [cand] }, profile, resumeContext)
    if (v.headlines[0]) validatedCandidates.push(v.headlines[0])
  }
  // Fact-check is the last gate here; Open to Work is enforced inside it,
  // after validation, so a guard cutting the phrase cannot ship it missing.
  return applyHeadlineFactCheck(validatedHeadlines || [], validatedCandidates,
    resumeContext, profile, { targetCount: 2 })
}

/**
 * Builds a 50+ categorized skills bank partitioned into 4 recruiter-friendly buckets:
 * coreFunctional, toolsAndPlatforms, industrySpecific, transferable.
 */
export function buildCategorizedSkillsBank(effectiveSkills = [], targetRole = '', canonical = {}) {
  // Proven-only, max 25. Domain packs removed — an invented skill will not go on the profile.
  const proven = dedupeSkillList(provenSkills({ skills: effectiveSkills }, { canonicalResume: canonical })).slice(0, 25)
  const toolsAndPlatforms = proven.filter((s) => isConcreteTechSkill(s))
  const coreFunctional = proven.filter((s) => !isConcreteTechSkill(s))
  return { ...dedupeCategorizedSkills({ coreFunctional, toolsAndPlatforms, industrySpecific: [], transferable: [] }),
    totalCount: proven.length, provenOnly: true, note: 'Only proven skills (20-25 target). Learn JD missing keywords first, or do not list them.' }
}

/**
 * Builds deterministic fallback optimizations if LLM calls fail or are unavailable.
 *
 * @param {Object} profile - Normalized or scraped LinkedIn profile
 * @param {Object} resumeContext - Verified resume facts & target role
 * @param {Array} missingSkills - Verified resume skills missing on LinkedIn
 * @param {Array} discrepancies - Cross-agent discrepancies detected
 * @returns {Object} Fallback optimization bundle
 */
export function buildDeterministicOptimizations(
  profile = {},
  resumeContext = {},
  missingSkills = [],
  discrepancies = [],
  blockers = []
) {
  // Support both object argument style { profile, resumeContext, ... } and positional args
  let effectiveProfile = profile || {}
  let effectiveResumeContext = resumeContext || {}
  let effectiveMissing = missingSkills || []
  let effectiveDiscrepancies = discrepancies || []

  if (profile && typeof profile === 'object' && ('resumeContext' in profile || 'canonicalResume' in profile)) {
    effectiveResumeContext = profile.resumeContext || profile
    effectiveProfile = profile.profile || {}
    effectiveMissing = profile.missingSkills || missingSkills || []
    effectiveDiscrepancies = profile.discrepancies || discrepancies || []
  }

  const canonical = effectiveResumeContext?.canonicalResume || effectiveResumeContext || {}
  const candidateSnap = effectiveResumeContext?.candidateSnapshot || {}
  const exp = canonical.experience || canonical.experiences || []

  let rawRole =
    effectiveResumeContext?.targetRole ||
    candidateSnap.targetRole ||
    canonical?.candidate?.targetRole ||
    canonical?.target_role ||
    canonical?.targetRole ||
    exp[0]?.role ||
    effectiveProfile?.headline ||
    ''
  let targetRole = (typeof rawRole === 'string' ? rawRole : (rawRole?.title || rawRole?.name || rawRole?.targetRole || String(rawRole || ''))).trim()
  if (!targetRole) {
    targetRole = 'Target Role'
  }

  const topCompany = exp[0]?.company || 'Enterprise'

  // Extract candidate verified skills strictly from resume context & profile
  const candidateSkills = [
    ...(canonical.skills || []),
    ...(canonical.top_skills || []),
    ...(canonical.technical_skills || []),
    ...(candidateSnap.coreSkills || []),
    ...(candidateSnap.topSkills || []),
    ...(effectiveResumeContext.verifiedSkills || []),
    ...(effectiveProfile.skills || []),
  ]
    .map((s) => (typeof s === 'string' ? s : s?.name || s?.skill))
    .filter(Boolean)
    .filter(isValidSkill)
    .map(formatSkillName)

  const uniqueCandidateSkills = Array.from(new Set(candidateSkills))

  const filteredMissing = (Array.isArray(missingSkills) ? missingSkills : [])
    .filter(isValidSkill)
    .map(formatSkillName)

  const marketSkills = (effectiveResumeContext.marketTopMissingSkills || [])
    .map((s) => (typeof s === 'string' ? s : s?.name || s?.skill))
    .filter(Boolean)
    .filter(isValidSkill)
    .map(formatSkillName)

  // Proven only. Market/missing skills NOT in profile copy (learn list in keywordMap).
  const effectiveSkills = uniqueCandidateSkills.slice(0, 25)

  const topStack = effectiveSkills.slice(0, 3).join(' | ')
  const topSkillList = effectiveSkills.slice(0, 3).join(', ') || 'Domain Specialization'

  let isHealthRole = /nurse|clinical|health|patient|medical|doctor|therapy/i.test(targetRole)
  let isFinanceRole = /finance|financial|accountant|accounting|audit|tax|cpa|banking|bank/i.test(targetRole)

  let specialistTopic = isHealthRole
    ? 'Clinical Operations, Patient Care Excellence & Healthcare Compliance'
    : (isFinanceRole
        ? 'Financial Reporting, Variance Modeling & Capital Strategy'
        : `${topSkillList} & High-Impact Delivery`)

  // Scan all experience bullets across the resume for high-impact metric clauses
  const allBullets = exp.flatMap((e) =>
    (Array.isArray(e.bullets) ? e.bullets : [])
      .map((b) => (typeof b === 'string' ? b : b.text || ''))
      .filter(Boolean)
  )

  let bestMetricPhrase = ''
  let bestMetricNum = ''

  for (const b of allBullets) {
    if (!bestMetricPhrase) {
      const verbMetricMatch = b.match(/\b(reducing|improving|scaling|boosting|increasing|accelerating|cutting|delivering|optimizing|saving)\s+([^,.;]{10,80}?(?:\d+[%xXkKMbB]?|\d+)[^,.;]*)/i)
      if (verbMetricMatch) {
        bestMetricPhrase = `${verbMetricMatch[1]} ${verbMetricMatch[2]}`.trim()
      }
    }
    if (!bestMetricNum) {
      const numMatch = b.match(/\b\d+[%xXkKMbB]?\b/)
      if (numMatch) {
        bestMetricNum = numMatch[0]
      }
    }
    if (bestMetricPhrase && bestMetricNum) break
  }

  // Only the bullet's real verb+metric phrase. A lone number ("400 SKUs",
  // "3 stores") is scope, not a gain — turning it into "driving 400 performance
  // gains" is a false metric, so no fallback phrase.
  const metricPhrase = bestMetricPhrase || ''
  const yoeInfo = verifiedYoe(effectiveProfile, effectiveResumeContext)
  const yoeText = yoeInfo?.text || null
  const yoeClause = yoeText || ''

  const bullet1 = allBullets[0] || ''
  const bullet2 = allBullets[1] || ''
  const bullet3 = allBullets[2] || ''

  // Alternative headline title: ONLY a held title, target title, or real JD
  // title. Never an adjacent/invented title (like AI Engineer, Data Engineer, which is neither
  // held nor in the JD) — the recruiter will search in the wrong role
  // and it will be caught in the interview.
  const otwTitlesEarly = jdTitlesWithSource(effectiveResumeContext, targetRole)
  const normTitleKey = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '')
  const currentHeldTitle = String(exp[0]?.role || exp[0]?.title ||
    effectiveProfile?.currentTitle || effectiveProfile?.experiences?.[0]?.title || '').trim()
  const alternativeTitle = [...(otwTitlesEarly.jdTitles || []),
    ...(currentHeldTitle ? [currentHeldTitle] : [])]
    .find((t) => t && normTitleKey(t) !== normTitleKey(targetRole)) || null

  const buildRoleFirstHeadline = (parts, maxLen = 220) => {
    const valid = parts.filter(Boolean)
    let res = valid.join(' | ')
    while (res.length > maxLen && valid.length > 2) {
      valid.pop()
      res = valid.join(' | ')
    }
    if (res.length > maxLen) {
      res = res.slice(0, maxLen).replace(/\s*\|?\s*[^|]*$/, '').trim()
    }
    return res
  }

  const primaryDomainSkill = effectiveSkills[0] || targetRole
  const top4Skills = effectiveSkills.slice(0, 4).join(', ')
  const next3Skills = effectiveSkills.slice(4, 7).join(', ')
  const allTop6Skills = effectiveSkills.slice(0, 6).join(', ')

  const fallbackHeadlines = [
    { formula: 'Recommended', headline: buildRoleFirstHeadline([targetRole, top4Skills, metricPhrase || next3Skills]),
      whyItWorks: 'Target title in the first 120 characters, only proven skills. A metric only when there is proof.' },
    { formula: 'Alternative',
      headline: alternativeTitle
        ? buildRoleFirstHeadline([alternativeTitle, allTop6Skills, metricPhrase])
        : buildRoleFirstHeadline([targetRole,
            effectiveSkills.slice(0, 6).reverse().join(', ') || allTop6Skills,
            metricPhrase || next3Skills]),
      whyItWorks: alternativeTitle
        ? `The alternative uses only the real title "${alternativeTitle}" (held/target/JD title) — no invented adjacent title. Only proven skills are used.`
        : 'No second real held/JD title is in the data, so the alternative also stays on the target title — no invented adjacent title was created.' },
  ].filter((h) => h.headline)
    .map((h) => ({ ...h, headline: ensureOpenToWork(h.headline) }))

  const top3PinnedSkills = effectiveSkills.slice(0, 3)

  const recommendedSkillsToAdd = Array.from(new Set([
    ...filteredMissing.filter((s) => effectiveSkills.includes(s)),
    ...effectiveSkills.slice(3, 25),
  ])).slice(0, 22)

  const finalSkillsToAdd = recommendedSkillsToAdd

  // Critique current LinkedIn profile
  const currentAbout = profile?.about || ''
  const currentCritique = currentAbout.length < 210
    ? 'Your current About section is under 210 characters, wasting prime above-the-fold real estate before recruiters click "...see more".'
    : 'Your current About section reads as a generic summary without leading with your strongest verified production metrics or target specialization.'

  // Extract verified education & certifications strictly from canonical resume
  const rawEducation = Array.isArray(canonical.education)
    ? canonical.education
    : (Array.isArray(canonical.educations) ? canonical.educations : [])
  const firstEdu = rawEducation[0]
  let verifiedEduPhrase = ''
  if (firstEdu) {
    if (typeof firstEdu === 'string') {
      verifiedEduPhrase = firstEdu
    } else {
      const deg = firstEdu.degree || firstEdu.major || firstEdu.fieldOfStudy || ''
      const inst = firstEdu.institution || firstEdu.school || firstEdu.university || ''
      if (deg && inst) {
        verifiedEduPhrase = `a ${deg} from ${inst}`
      } else if (deg) {
        verifiedEduPhrase = `academic training in ${deg}`
      } else if (inst) {
        verifiedEduPhrase = `education at ${inst}`
      }
    }
  }

  const rawCertifications = Array.isArray(canonical.certifications)
    ? canonical.certifications
    : (Array.isArray(canonical.licensesAndCertifications) ? canonical.licensesAndCertifications : [])
  const firstCert = rawCertifications[0]
  let verifiedCertPhrase = ''
  if (firstCert) {
    const cName = typeof firstCert === 'string' ? firstCert : (firstCert.name || firstCert.title || '')
    if (cName) {
      verifiedCertPhrase = `certified in ${cName}`
    }
  }

  // About proof-first: 1400-1800 target, 2600 hard cap. Only proven bullets/skills.
  const proofBullets = allBullets.slice(0, 6)
  // Current/held title is separate, target title is separate. We will never call the target the current job
  // (for a fresher, "I work as a Data Analyst" is a lie).
  const currentTitle = String(exp[0]?.role || exp[0]?.title ||
    effectiveProfile?.currentTitle || effectiveProfile?.experiences?.[0]?.title || '').trim()
  const targetIsCurrent = currentTitle && normTitleKey(currentTitle) === normTitleKey(targetRole)
  const yoeLead = !exp.length && !currentTitle
    ? `I am targeting ${targetRole} roles. `
    : yoeClause
      ? (targetIsCurrent
          ? `I have ${yoeClause} of experience as a ${targetRole}. `
          : `I have ${yoeClause} of experience${currentTitle ? ` as a ${currentTitle}` : ''} and I am targeting ${targetRole} roles. `)
      : targetIsCurrent
        ? `I work as a ${targetRole}. `
        : `I currently work${currentTitle ? ` as a ${currentTitle}` : ''} and I am targeting ${targetRole} roles. `
  let professionalJourney = (yoeLead + (proofBullets[0] ? `Strongest proof from my work: ${proofBullets[0]} ` : '') +
    (proofBullets[1] ? `${proofBullets[1]} ` : '') +
    (exp[0]?.company ? `Most recently at ${exp[0].company}, my work has centred on ${topSkillList || targetRole}.` : '')).trim()
  let specializationAndProof = (`My proven skills are ${effectiveSkills.slice(0, 12).join(', ') || 'listed on my resume'}. ` +
    proofBullets.slice(2, 5).join(' ')).trim()
  let eduOrCertPrefix = verifiedEduPhrase && verifiedCertPhrase ? `With ${verifiedEduPhrase} and ${verifiedCertPhrase}, I `
    : verifiedEduPhrase ? `With ${verifiedEduPhrase}, I `
    : verifiedCertPhrase ? `As a practitioner ${verifiedCertPhrase}, I ` : 'I '
  let directionAndNetworking = `${eduOrCertPrefix}am focused on ${targetRole} roles where ${primaryDomainSkill} proof matters. ` +
    (proofBullets[5] ? `${proofBullets[5]} ` : '') +
    `If you are hiring for ${targetRole} or building in this space, let's connect.`
  // Add only proven material up to the target length (no invented padding).
  const extraProof = [...proofBullets.slice(6), ...(canonical.projects || []).flatMap((pr) => (pr.bullets || []).map((b) => typeof b === 'string' ? b : b.text || ''))].filter(Boolean)
  let fullText = [professionalJourney, specializationAndProof, directionAndNetworking].join('\n\n')
  let ei = 0
  while (fullText.length < 1400 && ei < extraProof.length) {
    specializationAndProof += ` ${extraProof[ei++]}`.trimEnd()
    fullText = [professionalJourney, specializationAndProof, directionAndNetworking].join('\n\n')
  }
  if (fullText.length > ABOUT_HARD_CAP) {
    fullText = fullText.slice(0, ABOUT_HARD_CAP).replace(/\s+\S*$/, '')
    const parts = fullText.split('\n\n'); professionalJourney = parts[0] || ''; specializationAndProof = parts[1] || ''; directionAndNetworking = parts.slice(2).join('\n\n')
  }
  const aboutInsufficientProof = fullText.length < 1400
  const keywordsUsed = effectiveSkills.slice(0, 8)
  const hook = professionalJourney
  const audienceAndProblem = ''
  const approachAndSkills = specializationAndProof
  const closingCta = directionAndNetworking
  const proof = specializationAndProof
  const callToAction = directionAndNetworking

  const bannerStrategy = {
    bannerTagline: `${targetRole} | ${isHealthRole ? 'Clinical Excellence & Patient Care' : (isFinanceRole ? 'Financial Strategy & Analytical Modeling' : 'Operational Excellence & Scalable Impact')}`,
    bannerSecondaryText: `${topStack} · ${isHealthRole ? 'Clinical Protocols · Care Delivery' : (isFinanceRole ? 'GAAP / IFRS · Variance Modeling' : 'Proven Execution · Measurable Delivery')}`,
    designAdvice: 'Design a clean 1584x396px canvas in Canva. Keep key text in the center-right to avoid the circular profile avatar on mobile. Use professional background with bold typography.',
  }

  const rawProjects = canonical.projects || []
  const liProjects = effectiveProfile?.projects || []
  const liExp = effectiveProfile?.experiences || []
  const liCertifications = effectiveProfile?.certifications || effectiveProfile?.licensesAndCertifications || []
  const liFeaturedItems = Array.isArray(effectiveProfile?.featured?.slides)
    ? effectiveProfile.featured.slides : (effectiveProfile?.featured || [])
  const nameAlreadyOnProfile = (name, list) => {
    const key = normTitleKey(String(name || '').split('|')[0])
    if (!key) return false
    return (list || []).some((x) => {
      const other = normTitleKey(typeof x === 'string' ? x : x?.title || x?.name || '')
      return other && (other === key || other.includes(key) || key.includes(other))
    })
  }
  const featuredSummary = featuredMediaSummary(effectiveProfile)
  const featuredAlreadyGood = featuredSummary.withMedia >= 2

  // Domain-Adaptive Experience Bullet Prefixes & Upgrades
  const experienceUpgrades = exp.slice(0, 3).map((e) => {
    let p0 = isHealthRole ? 'Clinical Excellence' : (isFinanceRole ? 'Financial Analysis' : 'Core Execution')
    let p1 = isHealthRole ? 'Patient Care & Safety' : (isFinanceRole ? 'Process Optimization' : 'Operational Impact')

    const rawBullets = Array.isArray(e.bullets)
      ? e.bullets.map((b) => (typeof b === 'string' ? b : b.text || '')).filter(Boolean)
      : []

    const upgradedBullets = rawBullets.slice(0, 4).map((b, idx) => {
      const cleanB = b.replace(/^[•\s\t*▸-]+\s*/, '').trim()
      const prefix = idx === 0 ? p0 : (idx === 1 ? p1 : (idx === 2 ? 'Strategic Impact' : 'Operational Excellence'))
      return `${prefix}: ${cleanB}`
    })

    // Find corresponding LinkedIn role using multi-segment vendor/client matching
    const compParts = String(e.company || '').split(/[/|\\—–-]/).map((p) => p.trim()).filter(Boolean)
    const matchedLi = liExp.find((le) => {
      const rawLiComp = le.company || le.companyName || le.organization || ''
      const liComp = typeof rawLiComp === 'string' ? rawLiComp : (rawLiComp?.name || rawLiComp?.text || '')
      if (!liComp || !e.company) return false
      if (matchCompany(e.company, liComp)?.matched) return true
      return compParts.some((part) => matchCompany(part, liComp)?.matched)
    })

    let linkedinGap = 'Resume bullets provide concrete domain scope; adding these structured impact bullets bridges your recruiter credibility gap.'
    const matchedLiTitle = typeof matchedLi?.title === 'string' ? matchedLi.title : (matchedLi?.title?.text || '')
    if (matchedLi && matchedLiTitle && e.role && matchedLiTitle.toLowerCase() !== String(e.role).toLowerCase()) {
      linkedinGap = `Job title alignment: Your LinkedIn profile lists "${matchedLiTitle}" while your resume positions you as "${e.role}". Standardize to "${e.role}" to maintain unified recruiter indexing.`
    }

    const bullets = upgradedBullets.length > 0 ? upgradedBullets : [
      `${p0}: Spearheaded key initiatives utilizing ${topStack} to drive core operational goals.`,
      `${p1}: Optimized workflow throughput and elevated delivery standards across cross-functional teams.`,
    ]

    return {
      company: e.company || 'Enterprise',
      role: e.role || targetRole,
      dates: e.dates || e.duration || `${e.startDate || ''} – ${e.endDate || 'Present'}`,
      linkedinGap,
      beforeText: matchedLi?.description || 'Blank description on LinkedIn — 0 keywords indexed',
      afterText: bullets.join('\n'),
      bullets,
    }
  })

  // Projects to add from resume with clean title splitting and actual resume bullets
  const sectionsToAddFromResume = {
    projects: rawProjects.filter((p) => !nameAlreadyOnProfile(p.title || p.name, liProjects)).slice(0, 3).map((p) => {
      const rawTitle = p.title || p.name || 'Core Project'
      const titleParts = String(rawTitle).split('|')
      const pTitle = titleParts[0].trim()
      const techFromTitle = titleParts.length > 1
        ? titleParts[1].split(/[,/]+/).map((t) => t.trim()).filter(Boolean)
        : []

      const isMissingOnLi = !liProjects.some((lp) => (lp.title || lp.name || '').toLowerCase().includes(pTitle.toLowerCase().slice(0, 6)))
      const pTech = Array.isArray(p.technologies) && p.technologies.length > 0
        ? p.technologies
        : Array.isArray(p.skills) && p.skills.length > 0
        ? p.skills
        : []
      const mergedTech = Array.from(new Set([...pTech, ...techFromTitle]))

      const bulletList = Array.isArray(p.bullets) ? p.bullets : []
      const joinedBullets = bulletList.map((b) => (typeof b === 'string' ? b : b.text || '')).filter(Boolean).join(' ')
      const rawBullet = joinedBullets || p.description || ''
      const cleanBullet = rawBullet.replace(/^[•\-*▪–—\s]+/, '').trim()

      const synthPitch = mergedTech.length > 0
        ? `${pTitle} focused on ${mergedTech.slice(0, 4).join(', ')} to deliver verified outcomes and measurable impact in ${primaryDomainSkill}.`
        : `${pTitle} designed to deliver verified outcomes and measurable impact in ${primaryDomainSkill}.`
      const pitch = cleanBullet
        ? (cleanBullet.length > 240 ? cleanBullet.slice(0, 240).replace(/[.]+$/, '') + '.' : (cleanBullet.replace(/[.]+$/, '') + '.'))
        : (typeof p?.description === 'string' && p.description.trim() ? p.description.trim() : synthPitch)

      return {
        title: pTitle,
        description: pitch,
        technologies: mergedTech,
        replaceNote: isMissingOnLi && liProjects.length > 0
          ? `Archive/replace outdated older project "${liProjects[0]?.title || 'Older Project'}" on LinkedIn with this modern project showcase.`
          : 'Feature this modern project prominently on LinkedIn to prove hands-on execution competency.',
      }
    }),
    certifications: (canonical.certifications || []).filter((c) => !nameAlreadyOnProfile(typeof c === 'string' ? c : c?.name || c?.title, liCertifications)).slice(0, 5).map((c) => ({
      name: typeof c === 'string' ? c : (c?.name || c?.title || 'Certification'),
      issuer: typeof c === 'object' ? (c?.issuer || c?.authority || '') : '',
      date: typeof c === 'object' ? (c?.date || c?.year || '') : '',
    })),
    featured: featuredAlreadyGood ? [] : rawProjects.filter((p) => !nameAlreadyOnProfile(p.title || p.name, liFeaturedItems)).slice(0, 2).map((p) => {
      const bulletList = Array.isArray(p.bullets) ? p.bullets : []
      const joinedBullets = bulletList.map((b) => (typeof b === 'string' ? b : b.text || '')).filter(Boolean).join(' ')
      const rawBullet = joinedBullets || p.description || ''
      const cleanBullet = rawBullet.replace(/^[•\-*▪–—\s]+/, '').trim()
      const pitch = cleanBullet
        ? (cleanBullet.length > 200 ? cleanBullet.slice(0, 200).replace(/[.]+$/, '') + '.' : (cleanBullet.replace(/[.]+$/, '') + '.'))
        : `Proves practical depth in ${primaryDomainSkill} directly at the top of your profile without exposing contact info.`
      return {
        title: String(p.title || p.name || 'Featured Project').split('|')[0].trim(),
        reason: pitch,
        callToAction: 'Pin project documentation, case study presentation, or live demo link rather than a raw resume PDF.',
      }
    }),
  }

  const projectItems = rawProjects.slice(0, 3).map((p) => {
    const bulletList = Array.isArray(p.bullets) ? p.bullets : []
    const joinedBullets = bulletList.map((b) => (typeof b === 'string' ? b : b.text || '')).filter(Boolean).join(' ')
    const rawBullet = joinedBullets || p.description || ''
    const cleanBullet = rawBullet.replace(/^[•\-*▪–—\s]+/, '').trim()
    const techArr = Array.isArray(p.technologies) ? p.technologies : Array.isArray(p.skills) ? p.skills : []
    const pTitle = String(p.title || p.name || 'Core Project').split('|')[0].trim()
    const synthPitch = techArr.length > 0
      ? `${pTitle} focused on ${techArr.slice(0, 4).join(', ')} to deliver verified outcomes and measurable impact in ${primaryDomainSkill}.`
      : `${pTitle} designed to deliver verified outcomes and measurable impact in ${primaryDomainSkill}.`
    const pitch = cleanBullet
      ? (cleanBullet.length > 200 ? cleanBullet.slice(0, 200).replace(/[.]+$/, '') + '.' : (cleanBullet.replace(/[.]+$/, '') + '.'))
      : (typeof p?.description === 'string' && p.description.trim() ? p.description.trim() : synthPitch)
    return {
      title: pTitle,
      reason: pitch,
      callToAction: 'Pin this project with case study documentation, key results, and a live portfolio link or demo.',
    }
  })

  // Generic featured template (60-second video / live repo / architecture
  // deep-dive) stopped — no advice without knowing whether the candidate has it or not.
  // Only a real resume project that is not already on featured.
  const featuredSectionRecommendations = featuredAlreadyGood ? []
    : projectItems.filter((pi) => !nameAlreadyOnProfile(pi.title, liFeaturedItems)).slice(0, 3)

  const categorizedSkills = buildCategorizedSkillsBank(effectiveSkills, targetRole, canonical)

  const topResultMetric = metricPhrase || (allBullets[0] ? allBullets[0].slice(0, 80).replace(/[.]+$/, '') : `Proven delivery in ${targetRole}`)
  const topSkillStr = effectiveSkills.slice(0, 4).join(', ')

  const profilePicturePrompt = `Professional studio headshot of a candidate targeting ${targetRole}. Maintain candidate's authentic facial features, natural hairstyle, and confident approachable expression. Upgrade styling to a modern tailored blazer / smart professional business attire in neutral tones (navy, charcoal, or dark graphite). Soft studio butterfly lighting with gentle fill, crisp focus on the eyes, head-and-shoulders composition. Clean, minimalist defocused architectural or neutral matte gradient background with zero clutter. 8k resolution, cinematic commercial photography style.`

  const coverBannerPrompt = `Design a high-converting, professional LinkedIn Cover Banner (1584x396 px) for a ${targetRole} with 6 core visual elements:
1. Main Authority Headline: "${targetRole} | ${topSkillStr}"
2. Proof / Primary Metric Hook: "${topResultMetric}"
3. 3-4 Core Value Pillars: ${effectiveSkills.slice(0, 4).map((s) => `• ${s}`).join(' ')}
4. Target Audience / Specialty: Solving complex domain challenges for engineering and enterprise teams
5. Soft CTA: "Let's Connect & Collaborate"
6. Layout & Color Direction: Clean executive layout, high-contrast dark slate / deep navy base with subtle Electric Indigo accents. Keep the lower-left 30% area completely clear to prevent overlap with the mobile/desktop circular profile photo.`

  const bannerShowcaseOptions = [
    {
      style: 'Minimalist Dark Slate',
      colorPalette: 'Deep Charcoal (#111827), Electric Indigo (#6366F1), Crisp White typography',
      layout: 'Headline on the top-right, 3 value pill badges horizontally centered, clean negative space on the left for avatar.',
    },
    {
      style: 'Executive Clean Studio',
      colorPalette: 'Soft Matte Gray (#F8FAFC), Navy (#0F172A), Slate Blue accent',
      layout: 'Structured split layout: Bold role title and metric callout on the right, subtle architectural grid background.',
    },
    {
      style: 'Modern Technical Dossier',
      colorPalette: 'Deep Onyx (#090D16), Cyber Teal / Indigo gradient hairline border, mono-spaced pill badges',
      layout: 'Terminal-inspired crisp typography highlighting core skills and scale outcomes, optimized for maximum recruiter glance value.',
    },
  ]

  const visualPrompts = {
    profilePicturePrompt,
    coverBannerPrompt,
    bannerShowcaseOptions,
  }

  const visualPresenceTips = [
    'Profile Headshot: Use front-facing soft lighting with eyes aligned to the upper third. Avoid heavy background clutter.',
    'Custom Vanity URL: Ensure your profile URL is customized to linkedin.com/in/yourname instead of the auto-generated numeric suffix.',
    'Canva Banner: Use 1584x396px resolution, high-contrast dark theme, and leave the lower-left 30% area clear for mobile avatar overlap.',
  ]

  const otw = jdTitlesWithSource(effectiveResumeContext, targetRole)
  const openToWorkTitles = otw.titles
  const top3Tools = top3PinnedSkills

  const visibilityTricks = [
    otwVisibilityTrick(otw),
    {
      category: 'Top 3 Pinned Skills',
      trick: '2. Pin Your Top 3 Skills to the Top of Skills Section',
      advice: 'Recruiters see the first 3 pinned skills immediately on mobile and search cards. Pin these 3 core skills to maximize recruiter match score:',
      items: top3PinnedSkills,
    },
    {
      category: 'HIRING MANAGER SEARCH',
      trick: '3. Find Hiring Managers on LinkedIn',
      advice: 'Search any title below on LinkedIn, then pick your target Company filter to see real hiring managers.',
      items: getHiringManagerSearches(targetRole),
    },
    {
      category: 'Featured Media Architecture',
      trick: '4. Showcase High-Impact Career Artifacts',
      advice: 'Recruiters and hiring managers spend 80% of their review time on evidence of real execution. Pin high-impact professional artifacts directly to your profile top.',
      items: [`${top3Tools.join(' + ')} Portfolio & Case Study`, 'Live Portfolio / Demo Link'],
    },
    {
      category: 'Featured Section Asset',
      trick: '5. Pin Live Case Study Over Raw Resume PDF',
      advice: 'Never pin a raw PDF resume with your phone number and physical address exposed to scrapers. Instead, pin a project case study with a live portfolio link or demo.',
      items: ['Pin top project case study to Featured section'],
    },
  ]

  const gate = alreadyGoodGate(effectiveProfile, effectiveResumeContext, targetRole, [...effectiveDiscrepancies, ...(Array.isArray(blockers) ? blockers : [])])
  const keywordMap = buildKeywordMap(effectiveProfile, effectiveResumeContext)
  // Red flags by looking at the real profile: if the headline is already aligned or
  // a metric is already in the experience, do not give the same generic advice again.
  const currentHeadlineText = String(effectiveProfile?.headline || '')
  const headlineAligned = currentHeadlineText.toLowerCase().includes(targetRole.toLowerCase()) &&
    !/\b(aspiring|seeking|looking for|fresher|student)\b/i.test(currentHeadlineText)
  const liExpText = liExp.map((e) => String(e?.description || e?.summary || '')).join(' ')
  const metricsAlreadyOnProfile = /\d+\s*%|\d+x\b/.test(liExpText)
  const profileRedFlags = [
    ...(!headlineAligned ? [{ title: 'Align Headline with Target Role',
      explanation: 'Your current headline should directly lead with your target role to rank in recruiter candidate filters.',
      fix: `Update your headline to lead with "${targetRole}".` }] : []),
    ...(!metricsAlreadyOnProfile && liExp.length ? [{ title: 'Transfer Verified Metrics to Role Descriptions',
      explanation: 'LinkedIn experience entries without metrics read as task lists rather than demonstrated impact.',
      fix: 'Add 2-3 outcome-driven bullets with numbers from your resume into each role.' }] : []),
  ]
  // Already-good: keep current. If About >2600, keep-current is not a contradiction —
  // only trim to the cap, mode labelled separately, clear in deltaFix.
  const currentAboutText = String(effectiveProfile?.about || '')
  const keepAbout = gate.alreadyGood && currentAboutText && currentAboutText.length <= ABOUT_HARD_CAP
  const trimAbout = gate.alreadyGood && currentAboutText.length > ABOUT_HARD_CAP
  const aboutMode = keepAbout ? 'keep_current_delta_only' : trimAbout ? 'keep_current_trim_to_cap' : 'proof_first_rewrite'
  const aboutInput = keepAbout ? currentAboutText
    : trimAbout ? currentAboutText.slice(0, ABOUT_HARD_CAP).replace(/\s+\S*$/, '')
    : fullText
  const aboutParts = (keepAbout || trimAbout)
    ? { professionalJourney: aboutInput.split(/\n\n/)[0] || aboutInput,
        specializationAndProof: aboutInput.split(/\n\n/)[1] || '',
        directionAndNetworking: aboutInput.split(/\n\n/).slice(2).join('\n\n') }
    : { professionalJourney, specializationAndProof, directionAndNetworking }
  const validated = validateGeneratedCopy(
    { headlines: gate.alreadyGood && effectiveProfile?.headline ? [{ formula: 'Keep current (already good)', headline: effectiveProfile.headline, whyItWorks: 'The profile is already good — only delta fixes.' }, fallbackHeadlines[1]].filter(Boolean) : fallbackHeadlines,
      aboutText: aboutInput,
      about: { ...aboutParts, fullText: aboutInput, keywordsUsed, currentCritique },
      skills: effectiveSkills, top3: top3PinnedSkills,
      experienceUpgrades, featuredSectionRecommendations, sectionsToAddFromResume,
      visibilityTricks, bannerStrategy, visualPrompts, profileRedFlags, visualPresenceTips,
      recommendedSkills: finalSkillsToAdd.map((skill) => ({ skill, reason: 'Verified on your resume; adding to LinkedIn broadens recruiter search visibility.' })) },
    effectiveProfile, effectiveResumeContext)
  const paddedHeadlines = padHeadlinesWithFlags(validated.headlines,
    [...fallbackHeadlines, { formula: 'Alternative', headline: `${targetRole} | ${effectiveSkills.slice(0, 4).join(', ')}` }],
    effectiveProfile, effectiveResumeContext)
  const headlines = paddedHeadlines.headlines
  const vAbout = validated.about || {}
  return {
    headlines,
    keywordMap,
    recruiterFilterChecklist: recruiterFilterChecklist(effectiveProfile, effectiveResumeContext),
    pasteGuide: pasteGuide(),
    alreadyGoodGate: gate,
    deltaFixes: gate.deltaFixes,
    validationFlags: [...(validated.flags || []), ...paddedHeadlines.adminFlags],
    adminFlags: paddedHeadlines.adminFlags,
    openToWorkTitles, openToWorkTitlesSource: otw.source, openToWorkNote: otw.note,
    jdTitles: otw.jdTitles, targetHeldTitles: otw.targetHeldTitles,
    jdTitleCounts: otw.jdTitleCounts, jdTitlesSample: otw.jdTitlesSample,
    jdBucketKey: otw.jdBucketKey, jdTargetRole: otw.jdTargetRole,
    aboutRewrite: {
      currentCritique: vAbout.currentCritique || currentCritique,
      professionalJourney: vAbout.professionalJourney || '',
      specializationAndProof: vAbout.specializationAndProof || '',
      directionAndNetworking: vAbout.directionAndNetworking || '',
      fullText: validated.aboutText,
      charCount: validated.aboutText.length,
      targetChars: '1400-1800', hardCap: ABOUT_HARD_CAP,
      insufficientProof: aboutInsufficientProof,
      mode: aboutMode,
      keywordsUsed: vAbout.keywordsUsed || keywordsUsed,
      hook: vAbout.professionalJourney || '',
      audienceAndProblem: '',
      approachAndSkills: vAbout.specializationAndProof || '',
      closingCta: vAbout.directionAndNetworking || '',
      callToAction: vAbout.directionAndNetworking || '',
    },
    experienceUpgrades: (validated.experienceUpgrades || experienceUpgrades).map((e) => ({ ...e, afterText: (e.bullets || []).join('\n') })),
    sectionsToAddFromResume: validated.sectionsToAddFromResume || sectionsToAddFromResume,
    visibilityTricks: validated.visibilityTricks || visibilityTricks,
    bannerStrategy: validated.bannerStrategy || bannerStrategy,
    featuredSectionRecommendations: validated.featuredSectionRecommendations || featuredSectionRecommendations,
    top3PinnedSkills: validated.top3,
    visualPresenceTips: validated.visualPresenceTips || visualPresenceTips,
    visualPrompts: validated.visualPrompts || visualPrompts,
    categorizedSkills,
    recommendedSkillsToAdd: validated.skills,
    recommendedSkills: validated.recommendedSkills || [],
    profileRedFlags: validated.profileRedFlags || profileRedFlags,
    sectionsChecklist: buildSectionsChecklist(effectiveProfile, effectiveResumeContext),
    datesCheck: checkDateConsistency(effectiveProfile, effectiveResumeContext),
    isFallback: true, degraded: true, generationMode: 'deterministic_fallback',
    fallbackNote: FALLBACK_NOTE,
  }
}

/**
 * Attempts to parse raw LLM text into a JSON object using native parse and jsonrepair.
 */
function tryParseJson(text) {
  if (!text || typeof text !== 'string') return null
  try {
    return JSON.parse(text)
  } catch (_e1) {
    try {
      return JSON.parse(jsonrepair(text))
    } catch (_e2) {
      return null
    }
  }
}

/**
 * Executes LinkedIn Profile Synthesis via OpenRouter only (fallback also OpenRouter-internal, logged).
 *
 * Directives:
 * - Compares candidate's actual scraped LinkedIn profile against their verified Resume
 * - Never copies raw resume bullets
 * - Outputs headlines, about rewrite with critique, experience upgrades with linkedinGap,
 *   sections to add with replaceNote, and 5 visibility tricks
 *
 * @param {Object} profile - Normalized or raw LinkedIn profile
 * @param {Object} resumeContext - { canonicalResume, extractedFacts, targetRole }
 * @param {Array} [missingSkills] - Skills detected missing by cross-analyzer
 * @param {Array} [discrepancies] - Discrepancy findings
 * @param {Object} [signals] - Deterministic pre-audit signals
 * @param {Object} [options] - Routing and provider options
 * @returns {Promise<Object>} Synthesized optimizations
 */
export async function runLinkedInSynthesis(
  profile = {},
  resumeContext = {},
  missingSkills = [],
  discrepancies = [],
  signals = null,
  options = {}
) {
  if (options?.bypassAI) {
    return buildDeterministicOptimizations(profile, resumeContext, missingSkills, discrepancies, options?.truthIssues || [])
  }

  let lazyFallback = null
  const getFallback = () => {
    if (!lazyFallback) {
      lazyFallback = buildDeterministicOptimizations(profile, resumeContext, missingSkills, discrepancies, options?.truthIssues || [])
    }
    return lazyFallback
  }

  const canonical = resumeContext?.canonicalResume || resumeContext?.resumeJson || {}
  const targetRole =
    resumeContext?.targetRole ||
    canonical?.candidate?.targetRole ||
    canonical?.target_role ||
    canonical?.targetRole ||
    profile?.headline ||
    'Professional'

  const yoeInfo = verifiedYoe(profile, resumeContext)
  const yoeClause = yoeInfo?.text || null

  // Already-good gate on the LLM path too: delta only, do NOT generate a full rewrite
  const gate = alreadyGoodGate(profile, resumeContext, typeof targetRole === 'string' ? targetRole : '', [...discrepancies, ...(options?.truthIssues || [])])
  if (gate.alreadyGood && !options?.forceRewrite) {
    const det = buildDeterministicOptimizations(profile, resumeContext, missingSkills, discrepancies, options?.truthIssues || [])
    return { ...det, isFallback: false, degraded: false, fallbackNote: null,
      generationMode: 'delta_only_no_llm', llmMeta: [], fallbackTriggered: false }
  }

  // MODEL RULE: OpenRouter only, fallback inside OpenRouter only (NO direct Groq/Gemini).
  const effectiveModel = options?.model || 'openai/gpt-oss-120b'
  const llmMeta = []
  const effectiveAnswers = options?.answers || resumeContext?.answers || null

  try {
    // Fetch dynamic vetted few-shot examples for headlines & about in parallel (non-blocking)
    let headlineExamples = ''
    let aboutExamples = ''
    try {
      const [hlEx, abEx] = await Promise.all([
        getDynamicFewShotExamples(targetRole, 'linkedin_headline', 2),
        getDynamicFewShotExamples(targetRole, 'linkedin_about', 1),
      ])
      headlineExamples = hlEx || ''
      aboutExamples = abEx || ''
    } catch (_exErr) {
      headlineExamples = ''
      aboutExamples = ''
    }

    const task1Messages = buildTask1HeadlinesAndBannerPrompt({
      profile,
      resumeContext,
      discrepancies,
      missingSkills,
      signals,
      answers: effectiveAnswers,
    })
    if (headlineExamples && task1Messages[1]) {
      task1Messages[1].content += `\n\n${headlineExamples}`
    }

    const task2Messages = buildTask2AboutAndFeaturedPrompt({
      profile,
      resumeContext,
      discrepancies,
      missingSkills,
      signals,
      answers: effectiveAnswers,
    })
    if (aboutExamples && task2Messages[1]) {
      task2Messages[1].content += `\n\n${aboutExamples}`
    }

    async function executeTask(taskName, messages, maxTokens) {
      try {
        // options.generateFn = test seam (stand-in/mock, 0 paid calls).
        // In production, undefined = the real llmGateway (OpenRouter-only).
        const generate = typeof options?.generateFn === 'function'
          ? options.generateFn
          : (req) => llmGateway.generate(req)
        const response = await generate({
          purpose: 'linkedin_analysis', task: 'linkedin_synthesis',
          ...LINKEDIN_LLM_ROUTING, model: effectiveModel,
          messages, temperature: 0.25, maxTokens,
          // Code-counted gap/years (26 Dec 2026): the gateway will add a dateFacts block.
          roles: profile?.experiences || resumeContext?.canonicalResume?.experiences
            || resumeContext?.canonicalResume?.experience || [],
          responseFormat: { type: 'json_object' }, timeoutMs: 60000,
        })
        llmMeta.push({ task: taskName, provider: response?.provider || 'openrouter',
          requestedModel: effectiveModel, actualModel: response?.actualModel || null,
          fallbackTriggered: response?.fallbackTriggered === true, // Round80 fallbackTrace: response?.fallbackTrace || [],
          usage: response?.usage || response?.tokens || null })
        if (response?.fallbackTriggered) console.warn(`[LinkedInSynthesis] ${taskName} fallback (OpenRouter-internal):`, JSON.stringify(response.fallbackTrace))
        let parsed = tryParseJson(response?.text)
        if (!parsed && response?.text) { try { parsed = JSON.parse(jsonrepair(response.text)) } catch {} }
        if (parsed) return parsed
        console.warn(`[LinkedInSynthesis] ${taskName} unparseable JSON — deterministic fallback (labelled)`)
      } catch (err) {
        llmMeta.push({ task: taskName, provider: 'openrouter', requestedModel: effectiveModel, error: err.message, fallbackTriggered: true })
        console.warn(`[LinkedInSynthesis] ${taskName} failed after OpenRouter fallback chain:`, err.message)
      }
      return null
    }

    // Run Task 1 and Task 2 in parallel for lower latency
    const [task1Result, task2Result] = await Promise.all([
      executeTask('Task 1 (Headlines & About)', task1Messages, 4096),
      executeTask('Task 2 (Experience & Tricks)', task2Messages, 4096),
    ])

    if (!task1Result && !task2Result) {
      console.warn('[LinkedInSynthesis] Both tasks failed, using deterministic fallback (labelled, not real LLM output)')
      return { ...getFallback(), isFallback: true, degraded: true, generationMode: 'deterministic_fallback', fallbackNote: FALLBACK_NOTE, llmMeta, fallbackTriggered: true }
    }

    const fallback = getFallback()

    // Merge outputs from Task 1 and Task 2
    // Headlines (Task 1) - Natural Recruiter-Searchable Headlines (15–20 words)
    let headlines = fallback.headlines
    const rawHeadlines = task1Result?.headlines || task2Result?.headlines
    if (Array.isArray(rawHeadlines) && rawHeadlines.length > 0) {
      headlines = rawHeadlines.slice(0, 2).map((h, i) => {
        // 28 Dec: hard slice headline tod deta tha — ensureOpenToWork
        // (repairHeadlineText) hi cap + completeness sambhalega.
        const text = String(h.headline || h.text || fallback.headlines[i]?.headline || '').trim()
        return {
          formula: h.formula || fallback.headlines[i]?.formula || `Option ${i + 1}`,
          headline: ensureOpenToWork(text),
          whyItWorks: h.whyItWorks || fallback.headlines[i]?.whyItWorks || 'Recruiter search ranking optimization.',
        }
      })
      while (headlines.length < 2 && fallback.headlines[headlines.length]) {
        headlines.push(fallback.headlines[headlines.length])
      }
    }

    // About rewrite (Task 1) - 3-Paragraph Storytelling Framework (~1,000 chars)
    const cleanAboutStraySlashes = (text = '') => {
      if (!text || typeof text !== 'string') return text
      return repairJoinedWords(text)
        .replace(/(\$\d+(?:\.\d+)?|\d+(?:\.\d+)?)\s*\/\s*(%|hours?|[KMB]\b|yrs?)/gi, (_m, num, unit) =>
          /^hours?$/i.test(unit) ? `${num} ${unit}` : `${num}${unit}`
        )
        .replace(/\$(\d+(?:\.\d+)?)\s*\/\s*([KMB])\b/gi, '$$$1$2')
        .replace(/(\d+(?:\.\d+)?)\s*\/\s*%/g, '$1%')
        .replace(/\bPower\s*\/\s*BI\b/gi, 'Power BI')
        .replace(/\bAzure\s*\/\s*DevOps\b/gi, 'Azure DevOps')
        .replace(/\bFannie\s*\/\s*Mae\b/gi, 'Fannie Mae')
    }

    let aboutRewrite = {
      ...fallback.aboutRewrite,
      professionalJourney: cleanAboutStraySlashes(fallback.aboutRewrite?.professionalJourney || ''),
      specializationAndProof: cleanAboutStraySlashes(fallback.aboutRewrite?.specializationAndProof || ''),
      directionAndNetworking: cleanAboutStraySlashes(fallback.aboutRewrite?.directionAndNetworking || ''),
      fullText: cleanAboutStraySlashes(fallback.aboutRewrite?.fullText || ''),
    }
    const rawAbout = task1Result?.aboutRewrite || task2Result?.aboutRewrite
    if (rawAbout && typeof rawAbout === 'object') {
      let professionalJourney = cleanAboutStraySlashes(rawAbout.professionalJourney || rawAbout.hook || fallback.aboutRewrite.professionalJourney)
      let specializationAndProof = cleanAboutStraySlashes(rawAbout.specializationAndProof || rawAbout.approachAndSkills || rawAbout.audienceAndProblem || fallback.aboutRewrite.specializationAndProof)
      let directionAndNetworking = cleanAboutStraySlashes(rawAbout.directionAndNetworking || rawAbout.closingCta || rawAbout.callToAction || fallback.aboutRewrite.directionAndNetworking)
      const keywordsUsed = Array.isArray(rawAbout.keywordsUsed) && rawAbout.keywordsUsed.length > 0
        ? rawAbout.keywordsUsed
        : fallback.aboutRewrite.keywordsUsed || []

      // YOE guard: only the verified YOE will stay; validateGeneratedCopy will remove the rest
      if (yoeClause) {
        const understatedRegex = /\b(?:over\s+)?(?:5\+|5|3\+|3)\s*(?:years|yrs)\b/gi
        if (understatedRegex.test(professionalJourney)) {
          professionalJourney = professionalJourney.replace(understatedRegex, yoeClause)
        }
      }

      let combined = cleanAboutStraySlashes(rawAbout.fullText || [professionalJourney, specializationAndProof, directionAndNetworking].filter(Boolean).join('\n\n'))
      if (yoeClause) {
        const understatedRegex = /\b(?:over\s+)?(?:5\+|5|3\+|3)\s*(?:years|yrs)\b/gi
        if (understatedRegex.test(combined)) {
          combined = combined.replace(understatedRegex, yoeClause)
        }
      }

      aboutRewrite = {
        currentCritique: rawAbout.currentCritique || fallback.aboutRewrite.currentCritique || '',
        professionalJourney,
        specializationAndProof,
        directionAndNetworking,
        keywordsUsed,
        fullText: combined || aboutRewrite.fullText,
        // Backward-compatible aliases for legacy consumers:
        hook: professionalJourney,
        audienceAndProblem: rawAbout.audienceAndProblem || '',
        approachAndSkills: specializationAndProof,
        closingCta: directionAndNetworking,
        callToAction: directionAndNetworking,
      }
    } else if (typeof rawAbout === 'string' && rawAbout.length > 80) {
      aboutRewrite = {
        ...aboutRewrite,
        fullText: cleanAboutStraySlashes(rawAbout),
      }
    }

    // Top 3 pinned skills (Task 1)
    let top3PinnedSkills = fallback.top3PinnedSkills
    const rawPinned = task1Result?.top3PinnedSkills || task2Result?.top3PinnedSkills
    if (Array.isArray(rawPinned) && rawPinned.length > 0) {
      const validPinned = rawPinned
        .filter(isValidSkill)
        .map(formatSkillName)
        .sort((a, b) => (isConcreteTechSkill(b) ? 1 : 0) - (isConcreteTechSkill(a) ? 1 : 0))
      top3PinnedSkills = validPinned.length >= 3 ? validPinned.slice(0, 3) : fallback.top3PinnedSkills
    }

    // Profile red flags (Task 1)
    let profileRedFlags = fallback.profileRedFlags
    const rawFlags = task1Result?.profileRedFlags || task2Result?.profileRedFlags
    if (Array.isArray(rawFlags) && rawFlags.length > 0) {
      profileRedFlags = rawFlags.slice(0, 4)
    }

    // Experience Upgrades (Task 2)
    let experienceUpgrades = fallback.experienceUpgrades
    const rawExp = task2Result?.experienceUpgrades || task1Result?.experienceUpgrades
    if (Array.isArray(rawExp) && rawExp.length > 0) {
      experienceUpgrades = rawExp.slice(0, 4).map((eu, idx) => ({
        company: eu.company || fallback.experienceUpgrades[idx]?.company || 'Company',
        role: eu.role || fallback.experienceUpgrades[idx]?.role || 'Role',
        dates: eu.dates || fallback.experienceUpgrades[idx]?.dates || '',
        linkedinGap: cleanAboutStraySlashes(eu.linkedinGap || fallback.experienceUpgrades[idx]?.linkedinGap || 'Missing quantified metrics and verified stack proof.'),
        bullets: Array.isArray(eu.bullets) && eu.bullets.length > 0
          ? eu.bullets.slice(0, 4).map((b) => cleanAboutStraySlashes(b))
          : (fallback.experienceUpgrades[idx]?.bullets || []).map((b) => cleanAboutStraySlashes(b)),
      }))
    }

    // Featured section recommendations (Task 2)
    let featuredSectionRecommendations = fallback.featuredSectionRecommendations
    const rawFeatured = task2Result?.featuredSectionRecommendations || task1Result?.featuredSectionRecommendations
    if (Array.isArray(rawFeatured) && rawFeatured.length > 0) {
      featuredSectionRecommendations = rawFeatured.slice(0, 3).map((f, idx) => {
        const fallbackItem = fallback.featuredSectionRecommendations[idx]
        const fallbackReason = fallbackItem?.reason || ''
        let customReason = f.reason || f.description || f.summary || f.details || ''
        if (!customReason || customReason.includes('Showcases end-to-end technical implementation')) {
          customReason = fallbackReason
        }
        if (!customReason) {
          const matchCanonical = (resumeContext?.canonicalResume?.projects || []).find(
            (cp) => (cp.title || cp.name || '').toLowerCase().includes((f.title || '').toLowerCase().slice(0, 8))
          )
          const joinedBullets = (matchCanonical?.bullets || [])
            .map((b) => (typeof b === 'string' ? b : b.text || ''))
            .filter(Boolean)
            .join(' ')
          customReason = joinedBullets
            ? (joinedBullets.length > 240 ? joinedBullets.slice(0, 240).replace(/[.]+$/, '') + '.' : joinedBullets)
            : `Proves practical technical execution and system architecture delivery for ${f.title || 'Core Project'}.`
        }

        return {
          title: f.title || fallbackItem?.title || 'Core Project',
          reason: customReason,
          callToAction: f.callToAction || fallbackItem?.callToAction || 'Pin this project with GitHub repository link, architecture diagrams, and a live deployment demo.',
        }
      })
    }

    // Sections to add from resume (Task 2: Projects, Certifications, Featured)
    let sectionsToAddFromResume = fallback.sectionsToAddFromResume
    const rawSections = task2Result?.sectionsToAddFromResume || task1Result?.sectionsToAddFromResume
    const projectShowcases = Array.isArray(task2Result?.projectShowcases) && task2Result.projectShowcases.length > 0
      ? task2Result.projectShowcases
      : (Array.isArray(task1Result?.projectShowcases) && task1Result.projectShowcases.length > 0
          ? task1Result.projectShowcases
          : null)

    const rawProjectList = projectShowcases || (Array.isArray(rawSections?.projects) ? rawSections.projects : null)

    if (rawProjectList && rawProjectList.length > 0) {
      sectionsToAddFromResume = {
        ...sectionsToAddFromResume,
        projects: rawProjectList.slice(0, 4).map((pr, idx) => {
          const fallbackProj = fallback.sectionsToAddFromResume.projects[idx]
          let description = pr.rewrittenPitch || pr.description || pr.summary || pr.details
          if (!description || description.includes('Showcases end-to-end technical implementation')) {
            description = fallbackProj?.description || ''
          }
          if (!description) {
            const matchCanonical = (resumeContext?.canonicalResume?.projects || []).find(
              (cp) => (cp.title || cp.name || '').toLowerCase().includes((pr.title || '').toLowerCase().slice(0, 8))
            )
            const joinedBullets = (matchCanonical?.bullets || [])
              .map((b) => (typeof b === 'string' ? b : b.text || ''))
              .filter(Boolean)
              .join(' ')
            if (joinedBullets) {
              description = joinedBullets.length > 240 ? joinedBullets.slice(0, 240).replace(/[.]+$/, '') + '.' : joinedBullets
            } else {
              const tech = Array.isArray(pr.technologies) ? pr.technologies : []
              description = tech.length > 0
                ? `Production-grade ${pr.title || 'project'} engineered with ${tech.slice(0, 4).join(', ')} to solve core technical workflows and deliver verified business impact.`
                : `Production-grade ${pr.title || 'project'} engineered to deliver verified technical and operational impact.`
            }
          }
          return {
            title: pr.title || fallbackProj?.title || 'Core Project',
            description,
            technologies: Array.isArray(pr.technologies) && pr.technologies.length > 0 ? pr.technologies : (fallbackProj?.technologies || []),
            replaceNote: pr.actionAdvice || pr.replaceNote || fallbackProj?.replaceNote || '',
          }
        }),
      }
    }

    if (rawSections && typeof rawSections === 'object') {
      sectionsToAddFromResume = {
        ...sectionsToAddFromResume,
        certifications: Array.isArray(rawSections.certifications) && rawSections.certifications.length > 0
          ? rawSections.certifications.slice(0, 5)
          : fallback.sectionsToAddFromResume.certifications,
        featured: Array.isArray(rawSections.featured) && rawSections.featured.length > 0
          ? rawSections.featured.slice(0, 3)
          : fallback.sectionsToAddFromResume.featured,
      }
    }

    // Recommended skills to add
    let recommendedSkillsToAdd = fallback.recommendedSkillsToAdd
    const rawSkills = task1Result?.recommendedSkillsToAdd || task2Result?.recommendedSkillsToAdd
    if (Array.isArray(rawSkills) && rawSkills.length > 0) {
      recommendedSkillsToAdd = rawSkills
        .filter(isValidSkill)
        .map(formatSkillName)
        .sort((a, b) => (isConcreteTechSkill(b) ? 1 : 0) - (isConcreteTechSkill(a) ? 1 : 0))
        .slice(0, 12)
    }

    // Visibility Tricks — preserve LLM output if returned by Task 2, else construct fallback
    let visibilityTricks = fallback.visibilityTricks
    const rawTricks = task2Result?.visibilityTricks || task1Result?.visibilityTricks
    if (Array.isArray(rawTricks) && rawTricks.length > 0) {
      visibilityTricks = rawTricks
    } else {
      const otwInfo = jdTitlesWithSource(resumeContext, targetRole)
      const topHardSkills = (top3PinnedSkills.length >= 3 ? top3PinnedSkills : fallback.top3PinnedSkills)
        .filter(isValidSkill)
        .map(formatSkillName)
        .slice(0, 3)

      const candidateHardSkills = Array.from(new Set([
        ...topHardSkills,
        ...recommendedSkillsToAdd.filter(isConcreteTechSkill),
      ])).filter(isValidSkill).filter(isConcreteTechSkill).slice(0, 4)

      const booleanRolePart = `("${targetRole || 'Professional'}")`
      const booleanSkillsPart = candidateHardSkills.length > 0
        ? `(${candidateHardSkills.map((s) => `"${s}"`).join(' OR ')})`
        : '("Core Expertise")'
      const booleanQuery = `${booleanRolePart} AND ${booleanSkillsPart}`

      visibilityTricks = [
        otwVisibilityTrick(otwInfo),
        {
          category: 'Top 3 Pinned Skills',
          trick: '2. Pin Your Top 3 Skills to the Top of Skills Section',
          advice: 'Recruiters see the first 3 pinned skills immediately on mobile and search cards. Pin these 3 core skills to maximize recruiter match score:',
          items: topHardSkills,
        },
        {
          category: 'HIRING MANAGER SEARCH',
          trick: '3. Find Hiring Managers on LinkedIn',
          advice: 'Search any title below on LinkedIn, then pick your target Company filter to see real hiring managers.',
          items: getHiringManagerSearches(targetRole),
        },
        {
          category: 'Featured Media Architecture',
          trick: '4. Showcase High-Scale Technical Artifacts',
          advice: 'Recruiters and hiring managers spend 80% of their review time on evidence of real system delivery. Pin high-impact technical artifacts directly to your profile top.',
          items: [`${topHardSkills.join(' + ')} Portfolio & Case Study`, 'Live Demo URL'],
        },
        {
          category: 'Featured Section Asset',
          trick: '5. Pin Live Case Study Over Raw Resume PDF',
          advice: 'Never pin a raw PDF resume with your phone number and physical address exposed to scrapers. Instead, pin a GitHub architecture repo with a live deployed demo.',
          items: ['Pin top architecture case study to Featured section'],
        },
      ]
    }

    // Banner Strategy (Task 1 or fallback)
    let bannerStrategy = fallback.bannerStrategy
    const rawBanner = task1Result?.bannerStrategy || task2Result?.bannerStrategy
    if (rawBanner && typeof rawBanner === 'object') {
      bannerStrategy = {
        bannerTagline: rawBanner.bannerTagline || fallback.bannerStrategy.bannerTagline,
        bannerSecondaryText: rawBanner.bannerSecondaryText || fallback.bannerStrategy.bannerSecondaryText,
        designAdvice: rawBanner.designAdvice || fallback.bannerStrategy.designAdvice,
      }
    }

    // Visual presence tips
    let visualPresenceTips = fallback.visualPresenceTips
    const rawTips = task1Result?.visualPresenceTips || task2Result?.visualPresenceTips
    if (Array.isArray(rawTips) && rawTips.length > 0) {
      visualPresenceTips = rawTips.slice(0, 4)
    }

    const categorizedSkills = fallback.categorizedSkills // proven-only; LLM bank ignore (invented risk)
    const visualPrompts = fallback.visualPrompts

    // OTW items not left to the LLM — only derived real JD/target titles will go
    const otwFinal = jdTitlesWithSource(resumeContext, targetRole)
    visibilityTricks = (visibilityTricks || []).map((t) =>
      /open to work/i.test(`${t?.category || ''} ${t?.trick || ''}`)
        ? { ...t, ...otwVisibilityTrick(otwFinal) }
        : t)
    // Validate ALL LLM fields — experience bullets, about sub-fields, featured,
    // project technologies, certifications, visibility/OTW, banner, prompts, flags
    const validatedFinal = validateGeneratedCopy(
      { headlines, aboutText: aboutRewrite?.fullText || '', about: aboutRewrite,
        skills: recommendedSkillsToAdd, top3: top3PinnedSkills,
        experienceUpgrades, featuredSectionRecommendations, sectionsToAddFromResume,
        visibilityTricks, bannerStrategy, visualPrompts, profileRedFlags, visualPresenceTips },
      profile, resumeContext)
    const paddedFinalHeadlines = padHeadlinesWithFlags(validatedFinal.headlines, fallback.headlines, profile, resumeContext)
    headlines = paddedFinalHeadlines.headlines
    aboutRewrite = { ...aboutRewrite, ...(validatedFinal.about || {}),
      fullText: validatedFinal.aboutText, charCount: validatedFinal.aboutText.length,
      targetChars: '1400-1800', hardCap: ABOUT_HARD_CAP,
      hook: validatedFinal.about?.professionalJourney || aboutRewrite.hook,
      approachAndSkills: validatedFinal.about?.specializationAndProof || aboutRewrite.approachAndSkills,
      closingCta: validatedFinal.about?.directionAndNetworking || aboutRewrite.closingCta,
      callToAction: validatedFinal.about?.directionAndNetworking || aboutRewrite.callToAction }
    recommendedSkillsToAdd = validatedFinal.skills
    top3PinnedSkills = validatedFinal.top3
    experienceUpgrades = (validatedFinal.experienceUpgrades || experienceUpgrades).map((e) => ({ ...e, afterText: (e.bullets || []).join('\n') }))
    featuredSectionRecommendations = validatedFinal.featuredSectionRecommendations || featuredSectionRecommendations
    sectionsToAddFromResume = validatedFinal.sectionsToAddFromResume || sectionsToAddFromResume
    // Duplicate advice stopped — even if the LLM says to add a section that already exists,
    // prune it (do not give a maintained profile the same advice again).
    const pruned = pruneDuplicateAdvice(profile, {
      sectionsToAddFromResume, featuredSectionRecommendations,
      profileRedFlags: validatedFinal.profileRedFlags || profileRedFlags, targetRole })
    sectionsToAddFromResume = pruned.sectionsToAddFromResume
    featuredSectionRecommendations = pruned.featuredSectionRecommendations
    profileRedFlags = pruned.profileRedFlags
    visibilityTricks = validatedFinal.visibilityTricks || visibilityTricks
    bannerStrategy = validatedFinal.bannerStrategy || bannerStrategy
    visualPresenceTips = validatedFinal.visualPresenceTips || visualPresenceTips
    // Point 5 (27 Dec): headline/about genericness critic — code check
    // first, 0% calls on strong copy, 1 call on weak copy; if quality
    // falls, roll back to the old copy + flag (03:23 rule).
    const criticCompanies = [...new Set([
      ...((canonical.experience || canonical.experiences || []).map((e) => e?.company).filter(Boolean)),
      ...((profile?.experiences || []).map((e) => e?.company).filter(Boolean)),
    ])]
    // Lane E: supplied metrics for the critic brief — numbered
    // results verbatim from resume bullets, so about_no_metric /
    // generic-swap repairs use a real number instead of inventing.
    const criticMetrics = [...new Set(
      [...(canonical.experience || canonical.experiences || []), ...(canonical.projects || [])]
        .flatMap((e) => (e?.bullets || e?.bulletPoints || e?.highlights || []))
        .map((b) => (typeof b === 'string' ? b : b?.text || ''))
        .filter((b) => /\d+\s*(%|x\b|k\b|m\b|hours?|days?|regions?|users?|teams?|departments?|rows?|reports?)/i.test(b))
        .map((b) => b.trim().slice(0, 160)),
    )].slice(0, 5)
    const criticResult = await applyLinkedInCritic(
      { headlines, aboutRewrite },
      { targetRole: typeof targetRole === 'string' ? targetRole : '', provenSkills: provenSkills(profile, resumeContext), companies: criticCompanies, metrics: criticMetrics },
      {
        generateFn: typeof options?.generateFn === 'function' ? options.generateFn : (req) => llmGateway.generate(req),
        routing: LINKEDIN_LLM_ROUTING, model: effectiveModel,
        validateFn: validateGeneratedCopy, ensureOtw: ensureOpenToWork,
        profile, resumeContext,
      })
    // 28 Dec fix 5: the critic rewrite is not exempt — metric↔employer
    // fact-check runs again as the final headline gate before shipping.
    const factCheckedHeadlines = applyHeadlineFactCheck(
      criticResult.headlines, fallback.headlines, resumeContext, profile)
    headlines = factCheckedHeadlines.headlines
    aboutRewrite = criticResult.aboutRewrite
    if (criticResult.critic.callCount) {
      llmMeta.push({ task: 'LinkedIn headline/about critic', provider: 'openrouter', requestedModel: effectiveModel, usage: criticResult.critic.usage || null })
    }
    return {
      headlines,
      keywordMap: buildKeywordMap(profile, resumeContext),
      recruiterFilterChecklist: recruiterFilterChecklist(profile, resumeContext),
      pasteGuide: pasteGuide(),
      alreadyGoodGate: alreadyGoodGate(profile, resumeContext, targetRole, [...discrepancies, ...(options?.truthIssues || [])]),
      validationFlags: [...(validatedFinal.flags || []),
        ...paddedFinalHeadlines.adminFlags, ...factCheckedHeadlines.adminFlags],
      linkedinCritic: criticResult.critic,
      adminFlags: [...(criticResult.adminFlags || []),
        ...paddedFinalHeadlines.adminFlags, ...factCheckedHeadlines.adminFlags],
      llmMeta, fallbackTriggered: llmMeta.some((m) => m.fallbackTriggered),
      degraded: llmMeta.some((m) => m.fallbackTriggered),
      aboutRewrite,
      experienceUpgrades,
      sectionsToAddFromResume,
      visibilityTricks,
      bannerStrategy,
      featuredSectionRecommendations,
      top3PinnedSkills,
      visualPresenceTips,
      visualPrompts: validatedFinal.visualPrompts || visualPrompts,
      categorizedSkills,
      openToWorkTitles: otwFinal.titles, openToWorkTitlesSource: otwFinal.source, openToWorkNote: otwFinal.note,
      jdTitles: otwFinal.jdTitles, targetHeldTitles: otwFinal.targetHeldTitles,
      jdTitleCounts: otwFinal.jdTitleCounts, jdTitlesSample: otwFinal.jdTitlesSample,
      jdBucketKey: otwFinal.jdBucketKey, jdTargetRole: otwFinal.jdTargetRole,
      recommendedSkillsToAdd,
      recommendedSkills: recommendedSkillsToAdd.map((skill) => ({
        skill,
        reason: 'Verified on your resume; adding to LinkedIn broadens recruiter search visibility.',
      })),
      profileRedFlags,
      sectionsChecklist: buildSectionsChecklist(profile, resumeContext),
      datesCheck: checkDateConsistency(profile, resumeContext),
      isFallback: false, generationMode: 'llm_synthesis', fallbackNote: null,
    }
  } catch (err) {
    console.warn('[LinkedInSynthesis] Synthesis failed, using deterministic fallback (labelled):', err.message)
    return { ...getFallback(), isFallback: true, degraded: true, generationMode: 'deterministic_fallback',
      fallbackNote: FALLBACK_NOTE, fallbackTriggered: true, llmMeta, fallbackReason: err.message }
  }
}

/**
 * Backwards-compatible alias for runLinkedInSynthesis.
 */
export async function synthesizeLinkedInOptimizations(
  profile = {},
  resumeContext = {},
  missingSkills = [],
  discrepancies = [],
  signals = null,
  options = {}
) {
  return runLinkedInSynthesis(profile, resumeContext, missingSkills, discrepancies, signals, options)
}

/**
 * Backwards-compatible helper for isolation test suite.
 */
export async function synthesizeHeadlinesAndBanner(params = {}) {
  const res = await runLinkedInSynthesis(
    params.profile || {},
    {
      canonicalResume: {
        candidate: { name: params.candidateName, targetRole: params.targetRole },
        skills: params.topSkills,
      },
      targetRole: params.targetRole,
    },
    [],
    [],
    null,
    {
      excludeProvider: params.excludeProvider,
      preferredProvider: params.preferredProvider,
    }
  )
  return {
    headlines: res.headlines,
    bannerStrategy: res.bannerStrategy,
    isFallback: res.isFallback,
  }
}

/**
 * Backwards-compatible helper for isolation test suite.
 */
export async function synthesizeAboutAndFeatured(params = {}) {
  const res = await runLinkedInSynthesis(
    params.profile || { about: params.currentAbout },
    {
      canonicalResume: {
        candidate: { name: params.candidateName, targetRole: params.targetRole },
        experience: params.topExperiences,
        projects: params.topProjects,
        skills: params.topSkills,
      },
      targetRole: params.targetRole,
    },
    [],
    [],
    null,
    {
      excludeProvider: params.excludeProvider,
      preferredProvider: params.preferredProvider,
    }
  )
  return {
    aboutRewrite: res.aboutRewrite,
    experienceUpgrades: res.experienceUpgrades,
    featuredSectionRecommendations: res.featuredSectionRecommendations,
    profileRedFlags: res.profileRedFlags,
    isFallback: res.isFallback,
  }
}

export default {
  ensureOpenToWork,
  ensureOpenToWorkInHeadlines,
  headlineMetricEmployerMismatch,
  applyHeadlineFactCheck,
  runLinkedInSynthesis,
  synthesizeLinkedInOptimizations,
  synthesizeHeadlinesAndBanner,
  synthesizeAboutAndFeatured,
  buildDeterministicOptimizations,
}
