/**
 * AI Resume Parser Agent — Career GPS
 * LLM structured extraction, used ONLY when the deterministic parser's
 * output is insufficient (see ResumeNormalizer.normalizeAsync).
 * Paid chain (28 Dec 2026): openai/gpt-oss-120b primary, GPT-OSS retry,
 * GPT-OSS retry again (Gemini paid lane blocked). Deterministic parser
 * pehle chalta hai; yeh LLM parser sirf uske insufficient hone par. Each attempt runs
 * with the gateway's inner fallback OFF so the chain is exactly this and
 * every attempt is visible in parserMeta.fallbackTrace.
 */

import { llmGateway } from '../../../ai/gateway/llmGateway.js'
import { PRECISION } from '../../../ai/promptPrecision.js'
import { jsonrepair } from 'jsonrepair'

export const RESUME_PARSER_SYSTEM_PROMPT = `You are a World-Class ATS Resume Parser. Your sole mission is to extract structured JSON from raw resume text with 100% accuracy and fidelity.

CRITICAL EXTRACTION RULES:
1. COMPANY NAMES: Extract ONLY the legal company, employer, or client name (e.g., "PwC USA", "Shure Incorporated USA", "Recibo Technologies", "Collabera / Bank of America"). 
   - NEVER put job titles, dates, or locations into the company field.
   - If a bullet mentions working at a client (e.g., "delivered pipelines at Shure Incorporated USA"), recognize "Shure Incorporated USA" as the company for that role.
2. JOB ROLES: Extract standard professional job titles (e.g., "Data Analyst", "Senior Full Stack Software Developer"). Do not append dates or company names to the role.
3. DATES: Extract start and end dates cleanly (e.g., startDate: "July 2024", endDate: "May 2025" or "Present"). If current job, set isCurrent: true.
4. EDUCATION: Strictly separate into 4 distinct fields:
   - school: University or College name ONLY (e.g., "University of Illinois Chicago (UIC)", "Stevens Institute of Technology")
   - degree: Degree and Major (e.g., "M.S., Business Analytics", "B.Tech, Computer Science and Engineering")
   - location: City, State/Country (e.g., "Chicago, IL", "Hoboken, NJ", "Kolhapur, India")
   - dates: "August 2023 – May 2025"
5. PROJECTS: Extract project title, tech stack (comma-separated), dates, link/url if present, description if present, and bullet points. Never drop a project link or date. A CONSULTING PROJECTS / CLIENT PROJECTS / CLIENT ENGAGEMENTS / PROFESSIONAL PROJECTS heading is projects[] — never fold those entries into the preceding employer's experiences[] bullets, and never drop the section. Do not label a project personal/work/academic/internship unless the candidate explicitly stated that label.
6. TECHNICAL SKILLS: Extract categorized skills (e.g., "Programming Languages", "Cloud & DevOps", "Databases & Messaging"). Do not split parentheses or slashes across items.
7. CERTIFICATIONS: Extract certifications as a clean array of strings (e.g., ["Google Data Analytics", "Bloomberg Market Concepts"]).
8. CONTACT: Extract candidate's name, email, phone, location, LinkedIn URL, GitHub URL, and portfolio/website URL if present.
9. ACHIEVEMENTS / LANGUAGES / LINKS: Extract these sections verbatim when present (achievements and languages as string arrays; links as {label, url} objects, e.g. Portfolio, Kaggle, personal site). Never file them under certifications or education.
10. ZERO FABRICATION: Extract strictly what is present in the text. Never invent dates, companies, or metrics.

OUTPUT FORMAT (JSON ONLY):
{
  "candidate": {
    "name": "Candidate Full Name",
    "targetRole": "Primary Target Title from resume",
    "contact": {
      "location": "City, State",
      "phone": "Phone number",
      "email": "Email address",
      "linkedin": "LinkedIn profile link or username",
      "github": "GitHub profile link or username",
      "portfolio": "Portfolio/website URL or empty string"
    }
  },
  "summary": "Full professional summary text if present",
  "experiences": [
    {
      "company": "Clean Legal Company Name",
      "role": "Clean Job Title",
      "location": "City, State/Country (e.g. Chicago, IL)",
      "startDate": "Start Month Year",
      "endDate": "End Month Year or Present",
      "isCurrent": false,
      "bullets": ["Bullet 1", "Bullet 2"]
    }
  ],
  "projects": [
    {
      "title": "Project Title",
      "techStack": "Tools & frameworks used",
      "dates": "Project dates or empty string",
      "link": "Project/demo/code URL or empty string",
      "description": "Project description or empty string",
      "bullets": ["Bullet 1"]
    }
  ],
  "skills": [
    { "category": "Programming Languages", "skills": ["Python", "SQL"] }
  ],
  "education": [
    {
      "school": "University Name",
      "degree": "Degree and Major",
      "location": "City, State/Country",
      "dates": "Start Month Year – End Month Year"
    }
  ],
  "certifications": ["Cert 1", "Cert 2"],
  "achievements": ["Achievement 1"],
  "languages": ["English (Fluent)", "Hindi (Native)"],
  "links": [{ "label": "Portfolio", "url": "example.com" }],
  "inferredSpecialization": "concise open-ended PRIMARY functional/domain specialization using evidence weighting: Paid experiences[] = 1.0 (primary), Academic/Independent projects[] = 0.4 (secondary, NEVER override paid work), Skills-list-only = 0.2. Return null if generic. ONE weak word never decides a domain: a lone mention like 'healthcare engagements' in a supply-chain resume is NOT Healthcare Payer — a niche domain needs at least two distinct strong anchors in paid work (e.g. Medicaid + claims, payer + HIPAA) and must outweigh the dominant paid-work domain.",
  "industryVertical": "regulated/niche industry vertical ONLY if directly proven in paid experiences[] (e.g. 'Healthcare Payer', 'FinTech', else null)",
  "secondarySpecializations": ["optional 0-2 secondary project or emerging tracks (e.g. 'Applied GenAI / RAG')"],
  "specializationEvidence": ["1-3 verbatim phrases from paid experiences[] directly proving inferredSpecialization (NOT generic tools/firms like 'SQL', 'FAISS', or 'PwC')"]
}
`

export const PARSER_ATTEMPTS = [
  { role: 'primary', model: 'openai/gpt-oss-120b', timeoutMs: 90000 },
  { role: 'gpt_oss_retry', model: 'openai/gpt-oss-120b', timeoutMs: 90000 },
  { role: 'gpt_oss_retry_2', model: 'openai/gpt-oss-120b', timeoutMs: 90000 },
]

export async function parseResumeWithAI(rawText = '', targetRoleContext = '', options = {}) {
  if (!rawText || rawText.trim().length < 40) {
    throw new Error('Raw resume text is too short or empty to parse.')
  }

  const userPrompt = `
TARGET ROLE CONTEXT: ${targetRoleContext || 'Not Specified'}

RESUME RAW TEXT TO PARSE:
${rawText}
`

  const generate = typeof options.generateFn === 'function'
    ? options.generateFn
    : (req) => llmGateway.generate(req)
  const fallbackTrace = []
  let rawResponse = null
  let lastError = null
  for (let i = 0; i < PARSER_ATTEMPTS.length; i++) {
    const attempt = PARSER_ATTEMPTS[i]
    try {
      rawResponse = await generate({
        purpose: 'resume_parsing',
        stage: 'resume_parsing',
        preferredProvider: 'openrouter',
        model: attempt.model,
        allowFallback: false,
        messages: [
          { role: 'system', content: RESUME_PARSER_SYSTEM_PROMPT + PRECISION.parser },
          { role: 'user', content: userPrompt },
        ],
        responseFormat: 'json_object',
        temperature: 0.0,
        timeoutMs: attempt.timeoutMs,
      })
      if (/gemini|flash-lite/i.test(String(rawResponse?.actualModel || ''))) {
        console.warn(`[ADMIN_FLAG] gemini_lane_blocked context=resume_parser model=${rawResponse.actualModel} action=response_rejected`)
        throw new Error('Gemini response rejected: paid lane is GPT-OSS 120B via OpenRouter only.')
      }
      fallbackTrace.push({ role: attempt.role, model: rawResponse?.actualModel || attempt.model, status: 'success', attemptIndex: i })
      if (i > 0) {
        console.warn(`[aiResumeParserAgent] FALLBACK USED attempt=${attempt.role} model=${attempt.model} trace=${JSON.stringify(fallbackTrace)}`)
      }
      break
    } catch (err) {
      lastError = err
      fallbackTrace.push({ role: attempt.role, model: attempt.model, status: 'failed', attemptIndex: i, error: String(err?.message || err).slice(0, 200) })
      console.warn(`[aiResumeParserAgent] attempt=${attempt.role} model=${attempt.model} failed: ${err?.message || err}`)
    }
  }
  if (!rawResponse) {
    const err = lastError || new Error('AI resume parser failed on every attempt.')
    err.fallbackTrace = fallbackTrace
    throw err
  }

  try {
    const textToParse = typeof rawResponse === 'string' ? rawResponse : rawResponse?.text || JSON.stringify(rawResponse)
    let parsed
    try {
      parsed = JSON.parse(textToParse)
    } catch {
      parsed = JSON.parse(jsonrepair(textToParse))
    }

    if (parsed && typeof parsed === 'object') {
      // Backward compatibility aliases for candidate
      if (parsed.candidate) {
        if (!parsed.candidate_name) parsed.candidate_name = parsed.candidate.name || ''
        if (!parsed.target_role) parsed.target_role = parsed.candidate.targetRole || ''
        if (!parsed.contact && parsed.candidate.contact) {
          parsed.contact = { ...parsed.candidate.contact }
        }
      } else if (parsed.candidate_name) {
        parsed.candidate = {
          name: parsed.candidate_name,
          targetRole: parsed.target_role || '',
          contact: parsed.contact || {},
        }
      }

      // Ensure education entries have both school/institution and dates/year aliases
      if (Array.isArray(parsed.education)) {
        parsed.education = parsed.education.map((edu) => {
          if (typeof edu === 'string') return edu
          const school = (edu.school || edu.institution || edu.university || '').trim()
          const dates = (edu.dates || edu.year || '').trim()
          return {
            ...edu,
            school,
            institution: school,
            dates,
            year: dates,
          }
        })
      }

      // Ensure flat array of skills and top_skills are easily accessible
      const flatSkills = []
      if (Array.isArray(parsed.skills)) {
        for (const item of parsed.skills) {
          if (typeof item === 'string') {
            flatSkills.push(item.trim())
          } else if (item && Array.isArray(item.skills)) {
            for (const sk of item.skills) {
              if (typeof sk === 'string' && sk.trim()) flatSkills.push(sk.trim())
            }
          } else if (item && (item.name || item.skill)) {
            flatSkills.push((item.name || item.skill || '').trim())
          }
        }
      }
      parsed.flatSkills = flatSkills.filter(Boolean)
      if (!parsed.top_skills || !Array.isArray(parsed.top_skills)) {
        parsed.top_skills = parsed.flatSkills.slice(0, 8)
      }

      // Ground inferredSpecialization strictly against PAID experiences[] (never projects[] alone)
      const GENERIC_NON_DOMAIN_EVIDENCE = new Set([
        'sql', 'python', 'r', 'java', 'aws', 'azure', 'gcp', 'faiss', 'langchain', 'rag', 'llm', 'llms',
        'tableau', 'power bi', 'excel', 'spark', 'snowflake', 'databricks', 'bigquery', 'docker', 'git',
        'pwc', 'deloitte', 'ey', 'kpmg', 'accenture', 'cognizant', 'infosys', 'tcs', 'wipro', 'capgemini',
        'data models', 'sql data models', 'analytics', 'machine learning', 'ai', 'generative ai',
      ])
      const paidExpCorpusLower = (Array.isArray(parsed.experiences) ? parsed.experiences : [])
        .map((e) => `${e?.company || ''} ${e?.role || e?.title || ''} ${(Array.isArray(e?.bullets) ? e.bullets : []).join(' ')}`)
        .join(' ')
        .toLowerCase()
      const rawEv = Array.isArray(parsed.specializationEvidence)
        ? parsed.specializationEvidence.map((e) => String(e || '').trim()).filter((e) => e.length >= 2)
        : []
      const groundedEv = rawEv
        .filter((ev) => !GENERIC_NON_DOMAIN_EVIDENCE.has(ev.toLowerCase()) && paidExpCorpusLower.includes(ev.toLowerCase()))
        .slice(0, 3)
      parsed.specializationEvidence = groundedEv
      parsed.inferredSpecialization = (parsed.inferredSpecialization && groundedEv.length > 0)
        ? String(parsed.inferredSpecialization).trim()
        : null
      const rawVert = parsed.industryVertical ? String(parsed.industryVertical).trim() : ''
      parsed.industryVertical = (rawVert && rawVert.toLowerCase() !== 'null' && rawVert.toLowerCase() !== 'general' && groundedEv.length > 0)
        ? rawVert
        : null
      parsed.secondarySpecializations = Array.isArray(parsed.secondarySpecializations)
        ? parsed.secondarySpecializations
            .map((s) => String(s || '').trim())
            .filter((s) => s && s.toLowerCase() !== String(parsed.inferredSpecialization || '').toLowerCase())
            .slice(0, 2)
        : []
    }

    if (parsed && typeof parsed === 'object') {
      parsed.parserMeta = {
        fallbackTrace,
        degraded: fallbackTrace.length > 1,
        actualModel: rawResponse?.actualModel || fallbackTrace[fallbackTrace.length - 1]?.model || null,
      }
    }
    return parsed
  } catch (err) {
    console.error('[AIResumeParser] Failed to parse resume with LLM:', err.message)
    throw err
  }
}

export default {
  RESUME_PARSER_SYSTEM_PROMPT,
  parseResumeWithAI,
}

