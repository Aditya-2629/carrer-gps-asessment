/**
 * Jev System One Discriminative Classifier — Career GPS Skill Intelligence
 *
 * Ultrafast, zero-hallucination decision gatekeeper powered by TypeSafe AI's Jev
 * (typesafe/jev-1.14 via OpenRouter Decisions API) with automatic fallback to Gemini 2.5 Flash-Lite.
 * Validates domain and technical tokens against:
 * - VALID_SKILL: Approved domain tool / framework / language / methodology
 * - LOCATION: Country / state / city / work arrangement
 * - BOILERPLATE: Scraped job board disclaimers, headers, perks
 * - GENERIC_NOISE: General soft skills, non-technical business nouns
 */

import { costTracker } from '../../../utils/costTracker.js'
import mongoose from 'mongoose'
import SkillDecisionCache from '../../../models/SkillDecisionCache.js'
import { isConcreteTechSkill } from './dynamicSkillExtractor.js'
import { normalizeCanonicalSkill } from './llmJdSkillAnalyzer.js'
import { isValidMarketSkillToken } from './marketSkillDemandRegistry.js'

const JEV_GENERIC_SOFT_PHRASES = new Set([
  'best practices', 'team collaboration', 'concept communication',
  'experience transformation', 'supplier utilization', 'programming languages',
  'soft skills', 'problem solving', 'critical thinking', 'attention to detail',
])

function passesLocalSkillSanity(term = '') {
  const clean = String(term || '').trim()
  if (!clean) return false
  if (JEV_GENERIC_SOFT_PHRASES.has(clean.toLowerCase())) return false
  return isValidMarketSkillToken(clean)
}

export const JEV_DECISION_CACHE = new Map()

// Pre-seed known technical entities and confirmed noise into O(1) cache
const SEED_APPROVED_SKILLS = [
  'python', 'sql', 'snowflake', 'dbt', 'tableau', 'power bi', 'aws', 'gcp', 'azure',
  'docker', 'kubernetes', 'terraform', 'spark', 'kafka', 'airflow', 'databricks',
  'react', 'node.js', 'typescript', 'java', 'c++', 'c#', 'go', 'rust', 'excel',
  'patient care', 'clinical assessment', 'epic systems', 'epic ehr', 'hipaa',
  'financial modeling', 'bloomberg terminal', 'sap s/4hana', 'gaap', 'salesforce', 'hubspot'
]

const SEED_LOCATION_TOKENS = [
  'uk', 'ca', 'us', 'usa', 'ny', 'tx', 'fl', 'il', 'pa', 'remote', 'hybrid', 'onsite'
]

const SEED_REJECTED_TOKENS = [
  'ai-generated', 'ai generated', 'generated', 'disclaimer', 'overviewwe', 'opportunitywe',
  'positionwe', 'summarywe', 'descriptionwe', 'companywe', 'communication', 'teamwork',
  'leadership', 'insights', 'solutions', 'environment', 'server', 'servers', 'data'
]

SEED_APPROVED_SKILLS.forEach((s) => JEV_DECISION_CACHE.set(s, { decision: 'VALID_SKILL', isSkill: true, confidence: 1.0 }))
SEED_LOCATION_TOKENS.forEach((l) => JEV_DECISION_CACHE.set(l, { decision: 'LOCATION', isSkill: false, confidence: 1.0 }))
SEED_REJECTED_TOKENS.forEach((n) => JEV_DECISION_CACHE.set(n, { decision: 'BOILERPLATE', isSkill: false, confidence: 1.0 }))

let _gatewayInstance = null
async function getLlmGateway() {
  if (_gatewayInstance) return _gatewayInstance
  try {
    const gwMod = await import('../../../ai/gateway/llmGateway.js')
    _gatewayInstance = gwMod.llmGateway || null
  } catch {
    _gatewayInstance = null
  }
  return _gatewayInstance
}

/**
 * Classifies a list of extracted candidate skill tokens using Jev System One discriminative model.
 *
 * @param {string[]} tokens - List of candidate skill strings
 * @param {string} [role='Professional'] - Target role context
 * @param {object} [options={}] - Options (model override, timeoutMs)
 * @returns {Promise<{ validSkills: string[], rejectedTerms: Array<{ term: string, decision: string, reason: string }> }>}
 */
export async function classifySkillsWithJev(tokens = [], role = 'Professional', options = {}) {
  if (!Array.isArray(tokens) || tokens.length === 0) {
    return { validSkills: [], rejectedTerms: [] }
  }

  const validSkills = []
  const rejectedTerms = []
  const uncached = []

  // Stage 1: In-Memory O(1) Cache + Entity Rule Filter
  for (const token of tokens) {
    if (!token || typeof token !== 'string') continue
    const clean = token.trim()
    const lower = clean.toLowerCase()

    if (JEV_DECISION_CACHE.has(lower)) {
      const cached = JEV_DECISION_CACHE.get(lower)
      const safeCachedSkill = Boolean(cached.isSkill) && isConcreteTechSkill(clean) && passesLocalSkillSanity(clean)
      if (safeCachedSkill) {
        validSkills.push(cached.canonical || clean)
      } else {
        if (cached.isSkill) {
          JEV_DECISION_CACHE.set(lower, { decision: 'BOILERPLATE', isSkill: false, confidence: 1.0 })
        }
        rejectedTerms.push({ term: clean, decision: cached.isSkill ? 'BOILERPLATE' : cached.decision, reason: 'Cached in-memory decision' })
      }
      continue
    }

    if (!isConcreteTechSkill(clean) || !passesLocalSkillSanity(clean)) {
      const isLoc = /^(?:uk|ca|us|usa|remote|hybrid|onsite)$/i.test(clean)
      const decision = isLoc ? 'LOCATION' : 'BOILERPLATE'
      JEV_DECISION_CACHE.set(lower, { decision, isSkill: false, confidence: 1.0 })
      rejectedTerms.push({ term: clean, decision, reason: 'Failed structural entity guard' })
      continue
    }

    uncached.push(clean)
  }

  if (uncached.length === 0) {
    return { validSkills: Array.from(new Set(validSkills)), rejectedTerms }
  }

  // Stage 2: Persistent MongoDB Cache Batch-Lookup
  const uniqueUncached = Array.from(new Set(uncached))
  const missingFromBoth = []

  if (mongoose.connection && mongoose.connection.readyState === 1) {
    try {
      const uncachedLowers = uniqueUncached.map((t) => t.toLowerCase())
      const dbDocs = await SkillDecisionCache.find({
        termLower: { $in: uncachedLowers },
      }).lean()

      const dbMap = new Map(dbDocs.map((d) => [d.termLower, d]))

      for (const term of uniqueUncached) {
        const lower = term.toLowerCase()
        if (dbMap.has(lower)) {
          const doc = dbMap.get(lower)
          const safeIsSkill = Boolean(doc.isSkill) && isConcreteTechSkill(term) && passesLocalSkillSanity(term)
          const safeDecision = safeIsSkill ? doc.decision : (doc.isSkill ? 'BOILERPLATE' : doc.decision)
          JEV_DECISION_CACHE.set(lower, {
            decision: safeDecision,
            isSkill: safeIsSkill,
            canonical: doc.canonical,
            confidence: 1.0,
          })
          if (safeIsSkill) {
            validSkills.push(doc.canonical || term)
          } else {
            rejectedTerms.push({ term, decision: safeDecision, reason: doc.isSkill ? 'Blocked stale cached VALID_SKILL via local sanity filter' : 'Cached DB decision' })
          }
        } else {
          missingFromBoth.push(term)
        }
      }
    } catch (dbErr) {
      console.warn(`[JevClassifier] MongoDB cache lookup error: ${dbErr.message}`)
      missingFromBoth.push(...uniqueUncached)
    }
  } else {
    missingFromBoth.push(...uniqueUncached)
  }

  if (missingFromBoth.length === 0) {
    return { validSkills: Array.from(new Set(validSkills)), rejectedTerms }
  }

  // Stage 3: Query typesafe/jev-1.14 ONLY for terms missing from both caches
  let decisionMap = new Map()
  let jevSucceeded = false
  const openRouterKey = (process.env.OPENROUTER_API_KEY || '').trim()

  if (openRouterKey) {
    try {
      console.log(`[JevClassifier] Querying typesafe/jev-1.14 for ${missingFromBoth.length} uncached terms...`)
      const questionsObj = {}
      missingFromBoth.forEach((term, idx) => {
        questionsObj[`term_${idx}`] = {
          type: 'choice',
          instructions: `Classify the candidate term "${term}" for professional role "${role}".`,
          criteria: {
            VALID_SKILL: 'A legitimate software tool, framework, programming language, database, clinical competency, or financial methodology',
            LOCATION: 'A country, state, city code, or remote/hybrid work tag (e.g. UK, CA, US, NY, Texas)',
            BOILERPLATE: 'A disclaimer (AI-generated), EEO statement, concatenated header (OverviewWe, OpportunityWe), or hiring perk',
          },
        }
      })

      const candidateEndpoints = [
        'https://openrouter.ai/api/v1/decisions',
        'https://openrouter.ai/api/alpha/decisions',
      ]
      let decJson = null
      for (const endpoint of candidateEndpoints) {
        try {
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${openRouterKey}`,
              'Content-Type': 'application/json',
              'HTTP-Referer': process.env.APP_URL || 'http://localhost:5000',
              'X-Title': 'Career GPS Executive AI',
            },
            body: JSON.stringify({
              model: options.model || 'typesafe/jev-1.14',
              state: `Evaluating candidate skill extraction for target role: ${role}`,
              questions: questionsObj,
            }),
            signal: AbortSignal.timeout(options.timeoutMs || 8000),
          })
          if (res.ok) {
            decJson = await res.json()
            // Direct Decisions API call: record exact usage if the
            // response returned it; otherwise usage stays 'missing'.
            try {
              costTracker.trackLlmCall({
                stage: 'JEV_SKILL_VALIDATION_DECISION', provider: 'openrouter',
                model: decJson?.model || options.model || 'typesafe/jev-1.14',
                usage: decJson?.usage || null,
                generationId: decJson?.id || null,
              })
            } catch (_trackErr) {}
            break
          }
          try {
            costTracker.trackLlmCall({
              stage: 'JEV_SKILL_VALIDATION_DECISION', provider: 'openrouter',
              model: options.model || 'typesafe/jev-1.14',
              status: 'failed', errorCode: `HTTP_${res.status}`,
            })
          } catch (_trackErr) {}
        } catch (_epErr) {}
      }

      if (decJson) {
        const answers = decJson?.answers || {}
        missingFromBoth.forEach((term, idx) => {
          const ans = answers[`term_${idx}`]
          if (ans?.choice) {
            decisionMap.set(term.toLowerCase(), {
              term,
              choice: ans.choice,
              confidence: ans.confidence || 0.95,
            })
          }
        })
        if (decisionMap.size > 0) {
          jevSucceeded = true
          console.log(`[JevClassifier] ✔ Successfully classified ${decisionMap.size} terms via typesafe/jev-1.14!`)
        }
      }
    } catch (decErr) {
      console.warn(`[JevClassifier] Direct Decisions API call failed: ${decErr.message}. Falling back to LLM gateway...`)
    }
  }

  // Gateway fallback (Gemini 2.5 Flash-Lite) — chunked into batches of max 35 terms
  if (!jevSucceeded) {
    const gw = await getLlmGateway()
    if (gw) {
      for (let i = 0; i < missingFromBoth.length; i += 35) {
        const chunk = missingFromBoth.slice(i, i + 35)
        try {
          const decisionPrompt = `You are the Jev System One Discriminative Classifier.
Target Role Context: "${role}"

TASK:
For each term in the candidate list below, output a structured Choice decision:
- "VALID_SKILL": A genuine technical software tool, programming language, database, cloud infrastructure, clinical competency, or financial methodology.
- "LOCATION": Geographic country, state, city code, or work arrangement (e.g. UK, CA, Remote, Hybrid).
- "BOILERPLATE": Scraped job board noise, disclaimers, concatenated headers (e.g. OverviewWe), or employment perks.
- "GENERIC_NOISE": General soft skill or non-technical business noun (e.g. communication, insights, server, data).

CANDIDATE TERMS:
${JSON.stringify(chunk)}

OUTPUT SCHEMA (STRICT JSON ONLY):
{
  "decisions": [
    { "term": "Snowflake", "choice": "VALID_SKILL", "confidence": 0.99 },
    { "term": "UK", "choice": "LOCATION", "confidence": 0.99 }
  ]
}`

          let response = null
          try {
            response = await gw.generate({
              purpose: 'skill_validation_decision',
              preferredProvider: 'openrouter',
              model: 'openai/gpt-oss-20b',
              messages: [
                { role: 'system', content: 'You are a strict discriminative decision classifier.' },
                { role: 'user', content: decisionPrompt },
              ],
              responseFormat: { type: 'json_object' },
              temperature: 0.0,
              maxTokens: 2500,
              timeoutMs: options.timeoutMs || 8000,
            })
          } catch (_microErr) {
            response = await gw.generate({
              purpose: 'skill_validation_decision',
              preferredProvider: 'openrouter',
              model: 'google/gemini-2.5-flash-lite',
              messages: [
                { role: 'system', content: 'You are a strict discriminative decision classifier.' },
                { role: 'user', content: decisionPrompt },
              ],
              responseFormat: { type: 'json_object' },
              temperature: 0.0,
              maxTokens: 2500,
              timeoutMs: options.timeoutMs || 8000,
            })
          }

          const rawText = response?.text || response?.content || '{}'
          const cleaned = String(rawText).replace(/^[\s\S]*?```(?:json)?\s*/i, '').replace(/```[\s\S]*$/, '').trim()
          const parsed = JSON.parse(cleaned)
          const decisionList = Array.isArray(parsed?.decisions) ? parsed.decisions : []
          for (const d of decisionList) {
            if (d?.term) decisionMap.set(String(d.term).toLowerCase(), d)
          }
        } catch (gwErr) {
          console.warn(`[JevClassifier] Gateway fallback batch failed (${chunk.length} terms):`, gwErr?.message || gwErr)
        }
      }
    }
  }

  // Stage 4: Aggregate verdicts, update in-memory cache, and bulkWrite ONLY verified verdicts to MongoDB
  const newDocsToPersist = []

  for (const term of missingFromBoth) {
    const lower = term.toLowerCase()
    const d = decisionMap.get(lower)
    const hasVerifiedVerdict = Boolean(d?.choice)
    let choice = d?.choice
    let confidence = typeof d?.confidence === 'number' ? d.confidence : 0.9

    if (!hasVerifiedVerdict) {
      const isPass = isConcreteTechSkill(term) && passesLocalSkillSanity(term)
      choice = isPass ? 'VALID_SKILL' : 'BOILERPLATE'
      confidence = 0.85
    }

    const isSkill = choice === 'VALID_SKILL' && isConcreteTechSkill(term) && passesLocalSkillSanity(term)
    const finalChoice = (choice === 'VALID_SKILL' && !isSkill) ? 'BOILERPLATE' : choice
    const canonical = isSkill ? (normalizeCanonicalSkill(term) || term) : ''

    JEV_DECISION_CACHE.set(lower, { decision: finalChoice, isSkill, canonical, confidence })

    if (isSkill) validSkills.push(canonical || term)
    else rejectedTerms.push({ term, decision: finalChoice, reason: hasVerifiedVerdict ? `Jev classified as ${finalChoice}` : 'Local fallback (not persisted to DB)' })

    if (hasVerifiedVerdict) {
      newDocsToPersist.push({
        termLower: lower,
        decision: finalChoice,
        isSkill,
        canonical,
      })
    }
  }

  // Background bulkWrite upsert into MongoDB so verdicts persist forever
  if (mongoose.connection && mongoose.connection.readyState === 1 && newDocsToPersist.length > 0) {
    const ops = newDocsToPersist.map((rec) => ({
      updateOne: {
        filter: { termLower: rec.termLower },
        update: {
          $set: {
            termLower: rec.termLower,
            decision: rec.decision,
            isSkill: rec.isSkill,
            canonical: rec.canonical,
          },
        },
        upsert: true,
      },
    }))
    SkillDecisionCache.bulkWrite(ops, { ordered: false }).catch((err) => {
      console.warn(`[JevClassifier] Failed to bulkWrite persistent skill decisions: ${err.message}`)
    })
  }

  return {
    validSkills: Array.from(new Set(validSkills)),
    rejectedTerms,
  }
}

