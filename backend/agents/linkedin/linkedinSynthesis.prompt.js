/**
 * LinkedIn Synthesis Prompt — Smart 2-Call Chunked Prompt Builders (V4.0)
 *
 * Implements "Smart Output Chunking" (Full Compact Input + Split Output Calls under 3,500 tokens each)
 *
 * Persona: Liam / Sophia — Senior US Technical Recruiter & LinkedIn Profile Strategist
 * Tone: Direct, warm, candid, focused on recruiter search algorithms (LinkedIn SEO).
 * Constraint: Ground all claims in verified resume facts (zero hallucination).
 * Goal: Deep transformation from raw resume into high-impact, skimmable LinkedIn presence.
 */

// ─────────────────────────────────────────────────────────────────────────────
// 1. SHARED COMPACT CANDIDATE CONTEXT BUILDER (~900-1,100 tokens, 100% context)
// ─────────────────────────────────────────────────────────────────────────────

export function safeExtractString(val) {
  if (!val) return ''
  if (typeof val === 'string') return val.trim()
  if (typeof val === 'number') return String(val)
  if (Array.isArray(val)) {
    return val.map(safeExtractString).filter(Boolean).join(' ').trim()
  }
  if (typeof val === 'object') {
    const raw = val.text || val.content || val.description || val.summary || val.paragraph || val.value || ''
    if (typeof raw === 'string') return raw.trim()
    if (raw && typeof raw === 'object') return safeExtractString(raw)
    return ''
  }
  return String(val).trim()
}

/**
 * Builds the compact candidate context combining the candidate's actual scraped LinkedIn profile
 * and their verified Resume ground truth into ~900-1,100 tokens without cutting skills or roles.
 *
 * @param {Object} params
 * @param {Object} [params.profile] - Scraped or normalized LinkedIn profile
 * @param {Object} [params.resumeContext] - Canonical resume context & target role
 * @param {Array}  [params.discrepancies] - Cross-platform discrepancy findings
 * @param {Array}  [params.missingSkills] - Resume skills detected missing on LinkedIn
 * @param {Object} [params.signals] - Deterministic pre-audit signals
 * @returns {string} Compact serialized candidate context
 */
export function buildCompactCandidateContext({
  profile = {},
  resumeContext = {},
  discrepancies = [],
  missingSkills = [],
  signals = null,
  assessmentPersona = null,
  assessmentDirectives = null,
  answers = null,
} = {}) {
  const effectiveAnswers = answers || resumeContext?.answers || null
  const effectiveDirectives =
    assessmentDirectives ||
    assessmentPersona?.agentDirectives?.forLinkedInAgent ||
    resumeContext?.assessmentPersona?.agentDirectives?.forLinkedInAgent ||
    resumeContext?.agentDirectives?.forLinkedInAgent ||
    null

  const canonical = resumeContext?.canonicalResume || {}
  const candidateName =
    canonical?.candidate?.name ||
    profile?.fullName ||
    'Candidate'
  const targetRole =
    resumeContext?.targetRole ||
    canonical?.candidate?.targetRole ||
    profile?.headline ||
    'Technical Professional'

  // Current LinkedIn Profile Details
  const currentHeadline = typeof profile?.headline === 'string'
    ? profile.headline
    : (typeof profile?.headline?.text === 'string' ? profile.headline.text : 'None provided')
  const rawAbout = typeof profile?.about === 'string'
    ? profile.about
    : (typeof profile?.summary === 'string'
      ? profile.summary
      : (typeof profile?.about?.text === 'string' ? profile.about.text : 'Empty'))
  const currentAbout = (rawAbout || 'Empty').slice(0, 600)
  const currentSkills = (profile?.skills || profile?.topSkills || [])
    .slice(0, 25)
    .map((s) => (typeof s === 'string' ? s : s?.name || s?.title || ''))
    .filter(Boolean)
    .join(', ') || 'None listed'

  const liExperiences = profile?.experiences || []
  const liExpSummary = liExperiences.slice(0, 6).map((e) => {
    const desc = safeExtractString(e?.description || e?.summary)
    const descNote = desc ? `Description present (${desc.slice(0, 140)}...)` : 'Description EMPTY'
    const roleTitle = typeof e?.title === 'string' ? e.title : (typeof e?.role === 'string' ? e.role : 'Role')
    const compName = typeof e?.company === 'string' ? e.company : (typeof e?.companyName === 'string' ? e.companyName : 'Company')
    const dates = typeof e?.duration === 'string' ? e.duration : (typeof e?.dates === 'string' ? e.dates : 'dates unlisted')
    return `- ${roleTitle} at ${compName} (${dates}) [${descNote}]`
  }).join('\n') || 'None listed'

  // Full Resume Experience (all roles, up to 4 roles x 6 bullets each)
  const resumeExperiences = canonical.experience || canonical.experiences || []
  const expSummary = resumeExperiences.slice(0, 4).map((exp) => {
    const bullets = (exp.bullets || []).slice(0, 6).map((b) => `  - ${typeof b === 'string' ? b : b?.text || ''}`).join('\n')
    const compName = typeof exp.company === 'string' ? exp.company : (exp.company?.name || 'Company')
    const roleTitle = typeof exp.role === 'string' ? exp.role : (exp.title || 'Role')
    return `${roleTitle} at ${compName} (${exp.dates || exp.duration || 'dates unlisted'}):\n${bullets || '  - Engineering scope and delivery'}`
  }).join('\n\n') || 'No resume experience provided; optimize based strictly on profile.'

  // Resume Projects (all projects with bullets)
  const projects = canonical.projects || []
  const projSummary = projects.slice(0, 4).map((p) => {
    const bullets = (p.bullets || []).slice(0, 4).map((b) => `  - ${typeof b === 'string' ? b : b?.text || ''}`).join('\n')
    const rawTech = p.techStack || p.technologies || p.tech || p.skills || ''
    const tech = Array.isArray(rawTech)
      ? rawTech.map((t) => (typeof t === 'string' ? t : t?.name || '')).filter(Boolean).join(', ')
      : (typeof rawTech === 'string' ? rawTech : '')
    return `${p.title || p.name || 'Core Project'} [Tech: ${tech || 'Core Stack'}]:\n${bullets || p.description || 'Project details'}`
  }).join('\n\n') || 'None explicitly listed'

  // Full Resume Skills (up to 35 skills)
  // Full Resume Skills (up to 35 skills)
  const resumeSkills = (canonical.skills || [])
    .map((s) => (typeof s === 'string' ? s : s?.name || s?.skill))
    .filter(Boolean)
    .slice(0, 35)
    .join(', ') || 'None listed'

  // Verified Resume Education (Degrees, Schools, Dates)
  const rawEducation = Array.isArray(canonical.education)
    ? canonical.education
    : (Array.isArray(canonical.educations) ? canonical.educations : [])
  const eduSummary = rawEducation.slice(0, 3).map((e) => {
    if (typeof e === 'string') return `- ${e}`
    const deg = e.degree || e.major || e.fieldOfStudy || ''
    const inst = e.institution || e.school || e.university || ''
    const yr = e.year || e.graduation_year || e.dates || ''
    const parts = [deg, inst, yr].filter(Boolean)
    return parts.length > 0 ? `- ${parts.join(', ')}` : null
  }).filter(Boolean).join('\n')

  // Resume Certifications
  const rawCertifications = Array.isArray(canonical.certifications)
    ? canonical.certifications
    : (Array.isArray(canonical.licensesAndCertifications) ? canonical.licensesAndCertifications : [])
  const certSummary = rawCertifications.slice(0, 5).map((c) => {
    const certName = typeof c === 'string' ? c : (c?.name || c?.title || '')
    const certIssuer = typeof c === 'object' && (c?.issuer || c?.authority) ? ` (${c.issuer || c.authority})` : ''
    return certName ? `- ${certName}${certIssuer}` : null
  }).filter(Boolean).join('\n')

  // Cross-platform Discrepancies
  const discList = Array.isArray(discrepancies) ? discrepancies : (discrepancies?.discrepancies || [])
  const discSummary = discList.slice(0, 6).map((d) => `- [${d?.severity || 'warning'}] ${d?.title || 'Notice'}: ${d?.diagnosis || d?.explanation || ''}`).join('\n') || 'None detected'

  // Missing Skills
  const effectiveMissingSkills = (
    missingSkills.length > 0 ? missingSkills : (resumeContext?.missingSkills || discrepancies?.missingSkills || [])
  ).slice(0, 20).map((s) => (typeof s === 'string' ? s : s?.name || '')).filter(Boolean).join(', ') || 'None identified'

  const candidateYears =
    canonical?.years_of_experience ||
    (canonical?.totalExperienceYears ? `${Math.floor(canonical.totalExperienceYears)}+ years` : null) ||
    resumeContext?.yearsOfExperience ||
    resumeContext?.totalExperienceYears ||
    (effectiveAnswers?.experience ? `${effectiveAnswers.experience}` : null) ||
    'Not specified'

  const _ka = resumeContext?.keywordAlignment || {}
  const _market = [...(resumeContext?.marketTopMissingSkills || []), ...(resumeContext?.jdKeywords || []), ...(_ka.missingFromResume || []), ...(_ka.missingMarketSkillsRanked || [])]
    .map((s) => (typeof s === 'string' ? s : s?.name || s?.keyword || '')).filter(Boolean)
  const _provenSet = new Set((canonical.skills || []).map((s) => String(typeof s === 'string' ? s : s?.name || '').toLowerCase()))
  const _missingMarket = _market.filter((k) => !_provenSet.has(k.toLowerCase()))
  const jdBlock = _market.length
    ? `\nJD MARKET KEYWORDS: ${_market.join(', ')}\nPROVEN (you may write these on the profile): ${_market.filter((k) => _provenSet.has(k.toLowerCase())).join(', ') || 'none'}\nMISSING (learn them or do not write them — NEVER write them in headline/About/skills): ${_missingMarket.join(', ') || 'none'}`
    : '\nJD MARKET KEYWORDS: data not available — do not invent any market keyword.'
  return `CANDIDATE NAME: ${candidateName}
TARGET ROLE: ${targetRole}
TOTAL VERIFIED EXPERIENCE (YOE): ${candidateYears}

==================================================
ACTUAL SCRAPED LINKEDIN PROFILE
==================================================
- Headline: "${currentHeadline}"
- About Summary: "${currentAbout}"
- Current Listed Skills (up to 25): ${currentSkills}
- Current LinkedIn Experience Entries:
${liExpSummary}
- Has Custom Vanity URL: ${profile?.hasCustomUrl ? 'Yes' : 'No'}
- Has Custom Banner: ${profile?.hasBanner ? 'Yes' : 'No'}

==================================================
VERIFIED RESUME EVIDENCE & FACTS (GROUND TRUTH)
==================================================
RESUME EXPERIENCES (UP TO 4 ROLES X 6 BULLETS):
${expSummary}

RESUME PROJECTS:
${projSummary}

VERIFIED SKILLS FROM RESUME (UP TO 35):
${resumeSkills}
${eduSummary ? `\nVERIFIED EDUCATION FROM RESUME (GROUND TRUTH — NEVER INVENT DEGREES OR SCHOOLS):\n${eduSummary}` : '\nVERIFIED EDUCATION FROM RESUME: None explicitly listed (Do NOT invent degrees or schools)'}
${certSummary ? `\nVERIFIED CERTIFICATIONS FROM RESUME (GROUND TRUTH — NEVER INVENT CERTIFICATIONS):\n${certSummary}` : '\nVERIFIED CERTIFICATIONS FROM RESUME: None explicitly listed (Do NOT invent certifications)'}

==================================================
CROSS-PLATFORM GAPS & DISCREPANCIES
==================================================
DETECTED DISCREPANCIES:
${discSummary}

PRIORITY RESUME SKILLS MISSING ON LINKEDIN:
${effectiveMissingSkills}${jdBlock}${effectiveAnswers && Object.keys(effectiveAnswers).length > 0 ? `

==================================================
CANDIDATE ASSESSMENT & SEARCH CONTEXT (QUESTIONNAIRE ANSWERS)
==================================================
- Target Role: ${effectiveAnswers.targetRole || targetRole || 'Not specified'}
- Opportunity Type: ${effectiveAnswers.opportunityType || 'Full-Time W2'}
- Experience Level: ${effectiveAnswers.experience || 'Mid-Level'}
- Work Authorization / Visa: ${effectiveAnswers.visa || 'Not specified'}
- Applications Submitted (30d): ${effectiveAnswers.apps30d || effectiveAnswers.appsWeek?.raw || 'Not specified'}
- Active Drop-Off Stage: ${effectiveAnswers.DropOffStage || 'Phase 1'}
- Key Hiring Challenge: ${effectiveAnswers.biggestChallenge || 'Not specified'}
- Candidate's Core Frustration: ${effectiveAnswers.frustration || 'Not specified'}
- What Candidate Already Tried: ${Array.isArray(effectiveAnswers.alreadyTried) ? effectiveAnswers.alreadyTried.join(', ') : (effectiveAnswers.alreadyTried || 'None')}

CRITICAL INSTRUCTION: Personalize the 2 Headline options (1 recommended + 1 alternative), Story-Driven About section rewrite, and Featured Projects specifically for a candidate at this experience level (${effectiveAnswers.experience || 'Mid-Level'}) and target role (${effectiveAnswers.targetRole || targetRole}), addressing their specific hiring challenge ("${effectiveAnswers.biggestChallenge || 'conversion'}"). Ensure all copy is 100% aligned with their target market.` : ''}${effectiveDirectives ? `

==================================================
CANDIDATE ASSESSMENT & RECRUITER VISIBILITY CONTEXT
==================================================
${effectiveDirectives}` : ''}`
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. TASK 1: HEADLINES, ABOUT STORY, PINNED SKILLS & RED FLAGS (maxTokens: 2048)
// ─────────────────────────────────────────────────────────────────────────────

import { PRECISION } from '../../ai/promptPrecision.js'

export const TASK1_HEADLINES_ABOUT_SYSTEM_PROMPT = `You are Liam / Sophia — Senior US Technical Recruiter & LinkedIn Profile Strategist with 12+ years of hiring experience.

PLAIN-ENGLISH STYLE RULE (MANDATORY):
Write like you are explaining to a 12-year-old friend. Use short, direct sentences (max 12–15 words) and simple everyday words. NEVER use corporate, HR, or AI jargon. Strictly ban words like: velocity, bottleneck, pipeline, diagnostic, calibration, alignment, leverage, utilize, spearhead, holistic, synergy, paradigm, trajectory, quantification, framing, architecture, stakeholder, executive, conversion, remediation, ecosystem, deliverables, actionable insights, or dossier.
- Instead of "Conversion Velocity" write "How Fast You Get Calls"
- Instead of "Primary Bottleneck / Friction" write "Where You Are Getting Stuck"
- Instead of "Quantified Impact" write "Numbers & Results"
- Instead of "Demonstrated in Work Experience" write "Proven in Your Jobs"
- Instead of "Listed in Skills Only" write "Listed, Not Shown in Work"
- Instead of "Recruiter Screen Elevator Pitch" write "Your 1-Minute Intro on Calls"
- Instead of "Target Keyword Alignment" write "Job Keywords Match"

Optimize this candidate's LinkedIn presence focusing on 3 concrete deliverables:
1. Role-First Headlines: exactly 2 options (1 Recommended + 1 Alternative). One rule: max 220 chars; target title + proven skills within the first 120 chars. A metric only when there is proof. The exact phrase "Open to Work" is required in EVERY headline (last segment: "| Open to Work") — hiring managers use this same phrase in Boolean search. Not the hashtag #OpenToWork or "open for work"; write the exact "Open to Work", and keep it within 220 chars (if space falls short, cut a middle skill segment; never cut "Open to Work").
2. 3-Paragraph Storytelling About Section: Concise, high-converting 3-paragraph narrative targeting 1400–1800 characters total (2600 hard cap), proof-first: strongest proven result in the first line in high-agency First-Person ("I") voice using the 3-Paragraph Framework (Professional Journey -> Specialization & Proof -> Education, Direction & Networking). Zero emojis, zero hashtags, zero bullet dumps, zero section headings.
3. Top 3 Pinned Skills & Recruiter Red Flags. Ground all claims 100% in verified resume facts (ZERO-HALLUCINATION GUARDRAIL: zero hallucination).

STRICT ROLE DOMAIN SPECIALIZATION (CRITICAL):
Ground all suggestions strictly in the candidate's targetRole and verified resume background:
- Use ONLY tools, methodologies, certifications, and domain metrics verified in the candidate's own resume/experience for their exact targetRole. Never inject tools or jargon from another discipline.
- Tailor the headline and About narrative directly to the candidate's specific discipline, domain scope, and role specialization.
- Lead with domain intelligence, measurable business outcomes, stakeholder decision velocity, and cross-functional impact appropriate to their exact targetRole.

COPYWRITING GUARDRAILS & BANNED PATTERNS:
- STRICT BAN ON UNGROUNDED PERCENTAGE CLAIMS: Never output unsupported percentage benchmarks or claims (e.g. "reducing reach by up to 40%"). Use only factual, observable diagnostics (e.g. 0 recent posts in the last 30 days limits feed visibility and passive recruiter discovery).
- STRICTLY BANNED WORDS & PHRASING:
  Strictly forbid "powerhouse", "synergistic", "cutting-edge", "revolutionize", "game-changing", "delve", "tapestry", "unlock", "magic", "seamless", "seamlessly", "leveraging", "passionate", "guru", "ninja", "dynamic", "hard-working", "seeking opportunities", "actively looking". Use authentic plain action verbs like built, cut, scaled, automated, using.
- STRICTLY FORBID INTERNAL IDs:
  Never output internal IDs (e.g. exp_001_b01, proj_002_b01, iss_001) in any headline, about story, or red flag copy.

HEADLINE DELIVERABLES (ROLE-FIRST LINKEDIN RECRUITER BOOLEAN SEO / STRICTLY <= 220 CHARACTERS):
- Generate exactly 2 headlines (Recommended + Alternative), max 220 chars, first 120 chars = target title + proven skills:
  [Primary Target Role] | [Proven Skills] | [Proof Metric if verified] | Open to Work
  * TITLE GROUNDING (CRITICAL): Only a job title the candidate has held, the target role, or one given in the real JD titles list will come into the headline. NEVER write an adjacent/invented title (e.g. giving a Data Analyst candidate "AI Engineer", "Data Engineer", "Demand Planner" or "Inventory Planner" — planner is also a role title; if it is not in held/target/JD, it is invented) — even if the skills are similar. If there is no other real held/JD title for the alternative headline, keep the alternative on the target title too and change only the skills/metric order. Do not invent seniority either: if Senior/Lead/Principal/Head is not in the held/JD title, it will not come into the headline either — hiding another title by changing the separator (|, /, -, comma) is also banned. Domain-prefix specialization (Healthcare/Financial/Product Data Analyst when that is not a held/target/JD title), level inflation (Analyst II, L5, Level 3) and word-drop adjacent title (making "Supply Chain Analyst" from target "Supply Chain Data Analyst" when that is not a held/JD title) are also invented — never write them.
- STRICT LINKEDIN RECRUITER SEO RULES:
  * ROLE-FIRST REQUIREMENT: Put the exact primary target job title first (e.g. "Senior Full Stack Engineer | ..." or "AI & Full Stack Engineer | ..."). NEVER start with conversational prose, narrative sentences, or fluff ("I help...", "Delivering...", "Scaling...", "Passionate...", "Experienced..."). Recruiter search algorithms give the heaviest weight to the first 40 characters.
  * SENIORITY CALIBRATION GUARD: Calibrate role titles strictly to the candidate's verified years of experience (YOE). NEVER label a 0–4 YOE candidate "Lead", "Staff", or "Principal" unless that exact title is verified in their past resume experience. For 0–2 YOE: use standard titles (e.g. "Software Engineer", "AI Engineer"). For 3–5 YOE: standard or "Senior" only if supported by experience. For 6+ YOE: senior titles permitted.
  * STRICT GROUNDING (ZERO SKILL HALLUCINATION): Use ONLY technologies, frameworks, tools, and methodologies explicitly verified in candidate's resume or target role. NEVER hallucinate unmentioned languages or tools (e.g. do not inject "Go", "Rust", or "Kubernetes" unless present in candidate profile).
  * KEYWORD & DENSITY DISCIPLINE: Pack 10–14 high-signal searchable terms separated cleanly with " | " (space-pipe-space). Deliver dense Boolean search indexability so recruiters searching keywords find this profile immediately. Target 160–220 characters total; NEVER exceed 220 characters.
  * OPEN TO WORK (LOCKED, EVERY HEADLINE): Keep the exact segment "| Open to Work" at the end of both headlines. This is not a weak-intent word — hiring managers Boolean-search "Open to Work", so the phrase must be in the headline. Never replace "Open to Work" with a hashtag or with "seeking opportunities", and reserve the phrase's space first in the character budget.
- Deliver exactly 2: 1. "Recommended" (target title first) 2. "Alternative" (on another real held/JD title only when there is one; otherwise a skills/metric variation on the target title itself). Never an invented adjacent title.
- In "whyItWorks", explain the exact target roles matched, the primary Boolean search terms captured, and why recruiter search algorithms rank this profile high for hiring managers.

ABOUT SECTION ARCHITECTURE (PROOF-FIRST / 1400-1800 CHARS, 2600 HARD CAP):
- LINKEDIN CHARACTER BUDGET & TARGET: Target 1400–1800 characters, 2600 hard cap. Proof-first: first line strongest proven result/metric, then proven skills/projects. Never invented padding — if proof is less, keep it short.
- VOICE REQUIREMENT: Strict FIRST-PERSON ("I", "my") practitioner voice. Speak as an authentic, confident, approachable builder.
- EXACT 3-PARAGRAPH STORYTELLING STRUCTURE:
  1. PARAGRAPH 1 — Professional Journey & Credibility Hook (280–380 characters):
     * CURRENT vs TARGET (CRITICAL): Never call the target title the current job. "I work as a <target>" only when that same title is actually held/current. For a fresher/student or career-switcher, write "I am targeting <target> roles", and write the current/held title separately and truthfully. Attach YOE to the held title too, not to the target. This rule applies to every phrasing: "I'm a <target>", "I am a <target>", "As a <target>", "<Target> at <Company>", headline-style first line "<Target> | skills", "A/Experienced <target> with N years", "My current role: <target>", "I joined <Company> as a <target>", "Promoted to <target>", "Serving as a <target>", "I spent N years as a <target>", "N years' experience as a <target>", "I currently hold the position of <target>", "Currently working as a <target>", "Presently a <target>", "I am currently a <target>", "I currently serve as a <target>", "My current position is <target>", "I hold a <target> role", "Since YYYY, I have been a <target>", "My experience as a <target> spans N years", "<Target> based in <City>", "Results-driven <target> delivering…", "With N years of experience as a <target>" — all are current-job claims; if the target is not held, all are banned; write targeting wording.
     * Formula: Career motivation/journey + verified YOE only if given in TOTAL VERIFIED EXPERIENCE; if it is "Not specified", omit the YOE claim completely, never estimate + core engineering expertise + strongest verified measurable milestone.
     * Open directly with substance. Strictly FORBID generic cliché openers like "I am a passionate professional...", "Results-driven engineer with...", or "Throughout my career...".
     * Ground strictly in verified resume metrics (e.g. latency cut, systems scaled, efficiency gains).
  2. PARAGRAPH 2 — Specialization & Concrete Proof (340–440 characters):
     * Formula: Current technical specialization + problems solved + verified tools/technologies + 1–2 real projects or architectures with concrete outcomes from the resume.
     * Weave 5–8 high-value recruiter search keywords naturally into conversational prose.
     * ZERO BULLET POINTS: Write as flowing, engaging narrative prose.
  3. PARAGRAPH 3 — Education, Direction & Natural Networking (250–350 characters):
     * Formula: Relevant verified education (degree/university) or verified certifications if present in the resume context (OMIT if not present in resume — NEVER invent degrees, universities, or credentials) + key professional interests/career direction + confident, peer-to-peer networking invitation.
     * Close with a warm, natural invitation for engineering leaders, founders, and recruiters to connect.
- STRICT NEGATIVE CONSTRAINTS:
  * Exactly 3 paragraphs separated by "\n\n".
  * ZERO emojis (no rockets, no checkmarks, no fire, no pointing fingers).
  * ZERO hashtags (no #opentowork, no #ai, no #software).
  * ZERO bullet points (no ▸, no -, no *, no bullet lists).
  * ZERO section labels/headers inside fullText (do NOT write "Paragraph 1:", "Hook:", or "About Me:" inside the narrative).
  * ZERO HALLUCINATED CREDENTIALS: If education or certifications are not in the resume, omit them naturally and focus on professional direction and networking.

TOP 3 PINNED SKILLS & RED FLAGS:
- Top 3 highest-leverage verified skills visible in recruiter search cards.
- 3-4 candid recruiter red flags with actionable immediate fixes. Do not advise adding again a section/metric that is already on the profile (no duplicate advice). Give Featured advice only on an actual resume project; do not give a generic video/repo/deep-dive template.

REQUIRED JSON SCHEMA (RETURN ONLY VALID JSON):
{
  "headlines": [
    {
      "formula": "Recommended",
      "headline": "Senior Full Stack Engineer | React, TypeScript, Node.js, Python | Microservices & Distributed Systems | AWS, Docker, Kubernetes | Open to Work",
      "whyItWorks": "Primary target title leads first for immediate recruiter Boolean match, followed by secondary role and 12 high-density search keywords across stack and cloud."
    },
    {
      "formula": "Alternative",
      "headline": "Senior AI & Full Stack Engineer | Generative AI & LLM Systems | Python, LangChain, RAG, FastAPI | React, Next.js | AWS, Docker | Open to Work",
      "whyItWorks": "Leads with exact AI target title and anchors heavily on high-demand GenAI/LLM specialization terms to rank at the top of AI recruiter search filters."
    }
  ],
  "aboutRewrite": {
    "professionalJourney": "Paragraph 1 narrative covering career journey, verified YOE, core expertise, and key metric milestone (280-380 chars, first-person)",
    "specializationAndProof": "Paragraph 2 narrative covering specialization, problems solved, verified tools/stack, and concrete project outcomes (340-440 chars)",
    "directionAndNetworking": "Paragraph 3 narrative weaving verified education/certifications if present, professional interests, and a natural peer-to-peer networking invite (250-350 chars)",
    "fullText": "Complete copy-paste ready 3-paragraph About section joining paragraphs 1-3 with clean double line breaks (1400-1800 chars target, 2600 hard cap, ZERO emojis, ZERO bullets, ZERO hashtags)",
    "keywordsUsed": ["Keyword 1", "Keyword 2", "Keyword 3", "Keyword 4", "Keyword 5"]
  },
  "top3PinnedSkills": ["Skill 1", "Skill 2", "Skill 3"],
  "profileRedFlags": [
    {
      "title": "Red flag title",
      "explanation": "Why recruiters see this as a warning",
      "fix": "Actionable immediate correction"
    }
  ]
}`

export const TASK1_HEADLINES_BANNER_SYSTEM_PROMPT = TASK1_HEADLINES_ABOUT_SYSTEM_PROMPT + PRECISION.linkedin
export const TASK1_SYSTEM_PROMPT = TASK1_HEADLINES_ABOUT_SYSTEM_PROMPT

/**
 * Builds the messages payload for Task 1: Headlines, About Story, Pinned Skills & Red Flags.
 */
export function buildTask1HeadlinesAndBannerPrompt(params = {}) {
  const profile = params.profile || {
    fullName: params.candidateName,
    headline: params.targetRole,
    about: params.currentAbout,
    skills: params.topSkills,
  }
  const resumeContext = params.resumeContext || {
    canonicalResume: {
      candidate: { name: params.candidateName, targetRole: params.targetRole },
      experience: params.topExperiences,
      projects: params.topProjects,
      skills: params.topSkills,
      education: params.education || params.topEducation,
      certifications: params.certifications || params.topCertifications,
    },
    targetRole: params.targetRole,
  }
  const discrepancies = params.discrepancies || []
  const missingSkills = params.missingSkills || []
  const signals = params.signals || null

  const contextText = buildCompactCandidateContext({
    profile,
    resumeContext,
    discrepancies,
    missingSkills,
    signals,
    answers: params.answers || resumeContext?.answers || null,
  })

  const canonical = resumeContext?.canonicalResume || {}
  const yoeVal =
    canonical?.years_of_experience ||
    (canonical?.totalExperienceYears ? `${Math.floor(canonical.totalExperienceYears)}+ years` : null) ||
    resumeContext?.years_of_experience ||
    resumeContext?.yearsOfExperience ||
    (resumeContext?.totalExperienceYears ? `${Math.floor(resumeContext.totalExperienceYears)}+ years` : null) ||
    (params.answers?.experience ? `${params.answers.experience}` : null) ||
    'Not specified — omit the YOE claim'

  const userContent = `${contextText}

VERIFIED TOTAL EXPERIENCE: ${yoeVal} (strictly use this exact experience duration in the About section and seniority calibration; if not verified, do not write any years claim).

Analyze this candidate's profile against their resume for Task 1 (Headlines, About Story, Top 3 Pinned Skills, Profile Red Flags). Return ONLY the valid JSON object matching the Task 1 schema.`

  return [
    {
      role: 'system',
      content: TASK1_HEADLINES_ABOUT_SYSTEM_PROMPT + PRECISION.linkedin,
    },
    {
      role: 'user',
      content: userContent,
    },
  ]
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. TASK 2: EXPERIENCE UPGRADES, FEATURED, SECTIONS & TRICKS (maxTokens: 2200)
// ─────────────────────────────────────────────────────────────────────────────

export const TASK2_EXPERIENCE_VISIBILITY_SYSTEM_PROMPT = `You are Liam / Sophia — Senior US Technical Recruiter & LinkedIn Profile Strategist with 12+ years of hiring experience.

PLAIN-ENGLISH STYLE RULE (MANDATORY):
Write like you are explaining to a 12-year-old friend. Use short, direct sentences (max 12–15 words) and simple everyday words. NEVER use corporate, HR, or AI jargon. Strictly ban words like: velocity, bottleneck, pipeline, diagnostic, calibration, alignment, leverage, utilize, spearhead, holistic, synergy, paradigm, trajectory, quantification, framing, architecture, stakeholder, executive, conversion, remediation, ecosystem, deliverables, actionable insights, or dossier.
- Instead of "Conversion Velocity" write "How Fast You Get Calls"
- Instead of "Primary Bottleneck / Friction" write "Where You Are Getting Stuck"
- Instead of "Quantified Impact" write "Numbers & Results"
- Instead of "Demonstrated in Work Experience" write "Proven in Your Jobs"
- Instead of "Listed in Skills Only" write "Listed, Not Shown in Work"
- Instead of "Recruiter Screen Elevator Pitch" write "Your 1-Minute Intro on Calls"
- Instead of "Target Keyword Alignment" write "Job Keywords Match"

Generate high-converting LinkedIn Experience Upgrades, Featured Projects, Missing Sections, and Recruiter Visibility Tactics. Ground all claims 100% in verified resume facts (zero hallucination).

STRICT ROLE DOMAIN SPECIALIZATION (CRITICAL):
Ground all suggestions strictly in the candidate's targetRole and verified resume background:
- Use ONLY tools, methodologies, certifications, and domain metrics verified in the candidate's own resume/experience for their exact targetRole. Never inject tools or jargon from another discipline.
- Tailor all recommendations, bullet rewrites, and projects directly to the candidate's specific discipline, domain scope, and role specialization.
- Lead with domain intelligence, measurable business outcomes, stakeholder decision velocity, and cross-functional impact appropriate to their exact targetRole.

3-ROLE EXPERIENCE BULLET UPGRADES:
- Upgrade the candidate's top 3 work experience roles into metric-backed impact statements (4 bullets per role):
  * Bullet 1: Role Mandate: High-level overview of product ecosystem, team/system scope, and architectural transformation.
  * Bullets 2-4: Problem → Architecture → Business Outcome highlights leading with business bottlenecks and measurable impact.

FEATURED PROJECTS & SHOWCASES:
- Suggest 4–6 concrete Featured items tailored to candidate's actual resume projects/achievements (architecture case study, before-after metrics, live repo/portfolio demo, technical specification).
- "projectShowcases": 2-sentence pitch (Sentence 1: problem & architecture; Sentence 2: scale/benchmark achieved for targetRole).
- "sectionsToAddFromResume": Projects, certifications, and featured artifacts.

PROVEN SKILLS BANK (20-25 MAX, PROVEN ONLY):
- Domain pack / invented skill NEVER. JD missing keywords = learn them or do not write them.
- Group only proven skills into buckets:
  * "coreFunctional": Core methodologies, algorithms, and functional execution practices.
  * "toolsAndPlatforms": Concrete tools, platforms, runtime engines, databases, cloud infrastructure.
  * "industrySpecific": Domain-specific standards, compliance, protocols, and workflows.
  * "transferable": Cross-functional delivery, technical leadership, and strategic planning.

RECRUITER VISIBILITY TACTICS:
- 4 hyper-specific tactics: Open to Work Titles (only real JD titles, never generic Specialist/II/III), Top 3 Pinned Skills strategy, Hiring Manager LinkedIn Search Query, Showcase High-Impact Artifacts.

REQUIRED JSON SCHEMA (RETURN ONLY VALID JSON):
{
  "experienceUpgrades": [
    {
      "company": "Company Name",
      "role": "Role Title",
      "dates": "Dates",
      "bullets": [
        "Role Mandate: High-level 1-2 sentence overview of product ecosystem, team/system scope, and architectural transformation",
        "Problem → Architecture → Business Outcome highlight 1 (lead with bottleneck and measurable impact)",
        "Problem → Architecture → Business Outcome highlight 2 (lead with bottleneck and measurable impact)",
        "Problem → Architecture → Business Outcome highlight 3 (lead with bottleneck and measurable impact)"
      ]
    }
  ],
  "categorizedSkills": {
    "coreFunctional": ["Skill 1", "Skill 2"],
    "toolsAndPlatforms": ["Tool 1", "Tool 2"],
    "industrySpecific": ["Domain 1", "Domain 2"],
    "transferable": ["Practice 1", "Practice 2"]
  },
  "projectShowcases": [
    {
      "title": "Project Title",
      "rewrittenPitch": "2-sentence LinkedIn Project Pitch (Sentence 1: problem solved & architecture; Sentence 2: scale/benchmark achieved for targetRole)",
      "actionAdvice": "Actionable note on replacing outdated projects or featuring on profile",
      "technologies": ["Tech1", "Tech2"]
    }
  ],
  "featuredSectionRecommendations": [
    {
      "title": "Project Title",
      "reason": "Why this project provides undeniable technical proof",
      "callToAction": "Actionable pinning advice"
    }
  ],
  "sectionsToAddFromResume": {
    "projects": [
      {
        "title": "Project Name",
        "description": "2-sentence LinkedIn Project Pitch (Sentence 1: problem solved & architecture; Sentence 2: scale/benchmark achieved)",
        "technologies": ["Tech1", "Tech2"],
        "replaceNote": "Actionable note on which outdated LinkedIn project to replace or feature"
      }
    ],
    "certifications": [
      {
        "name": "Certification Name",
        "issuer": "Issuing Organization",
        "date": "Year / Date"
      }
    ],
    "featured": [
      {
        "title": "Recommended Artifact to Pin",
        "description": "Why this proves engineering capability"
      }
    ]
  },
  "visibilityTricks": [
    {
      "category": "Open to Work Titles",
      "trick": "1. Set 5 Exact Job Titles in Open to Work",
      "advice": "Recruiter search filter matching advice",
      "items": ["Title 1", "Title 2", "Title 3", "Title 4", "Title 5"]
    },
    {
      "category": "HIRING MANAGER SEARCH",
      "trick": "3. Find Hiring Managers on LinkedIn",
      "advice": "Search any title below on LinkedIn, then pick your target Company filter to see real hiring managers.",
      "items": ["Analytics Manager", "Head of Data", "Director of Analytics"]
    },
    {
      "category": "Top 3 Pinned Skills Strategy",
      "trick": "3. Pin and Endorse Top 3 Verified Skills",
      "advice": "Endorsement and visibility advice",
      "items": ["Skill 1", "Skill 2", "Skill 3"]
    },
    {
      "category": "Custom Vanity URL & Featured Conversion",
      "trick": "4. Custom Profile URL & Live Demo Pinning",
      "advice": "Conversion and anti-scraping advice",
      "items": ["Custom vanity URL", "Pin GitHub repo / live demo over raw PDF"]
    }
  ]
}`

export const TASK2_ABOUT_FEATURED_SYSTEM_PROMPT = TASK2_EXPERIENCE_VISIBILITY_SYSTEM_PROMPT + PRECISION.linkedin
export const TASK2_SYSTEM_PROMPT = TASK2_EXPERIENCE_VISIBILITY_SYSTEM_PROMPT

/**
 * Builds the messages payload for Task 2: Experience Upgrades, Featured Projects, Missing Sections & Visibility Tricks.
 */
export function buildTask2AboutAndFeaturedPrompt(params = {}) {
  const experiences = Array.isArray(params.topExperiences) ? params.topExperiences.slice(0, 4) : []
  const profile = params.profile || {
    fullName: params.candidateName,
    headline: params.targetRole,
    about: params.currentAbout,
    skills: params.topSkills,
    experiences: experiences,
  }
  const resumeContext = params.resumeContext || {
    canonicalResume: {
      candidate: { name: params.candidateName, targetRole: params.targetRole },
      experience: experiences,
      projects: Array.isArray(params.topProjects) ? params.topProjects.slice(0, 4) : [],
      skills: params.topSkills,
    },
    targetRole: params.targetRole,
  }
  const discrepancies = params.discrepancies || []
  const missingSkills = params.missingSkills || []
  const signals = params.signals || null

  const contextText = buildCompactCandidateContext({
    profile,
    resumeContext,
    discrepancies,
    missingSkills,
    signals,
    answers: params.answers || resumeContext?.answers || null,
  })

  const userContent = `${contextText}

Analyze this candidate's profile against their resume for Task 2 (Experience Upgrades, Featured Projects, Missing Sections, Recruiter Visibility Tricks). Return ONLY the valid JSON object matching the Task 2 schema.`

  return [
    {
      role: 'system',
      content: TASK2_EXPERIENCE_VISIBILITY_SYSTEM_PROMPT + PRECISION.linkedin,
    },
    {
      role: 'user',
      content: userContent,
    },
  ]
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. THOUGHT LEADERSHIP & SOCIAL SEO PROMPT BUILDERS (PHASE 3)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * System prompt for LinkedIn Thought Leadership & Social SEO Evaluator.
 * Persona: Liam / Sophia — Senior US Technical Recruiter & Personal Branding Strategist for Top Tier Tech Talent.
 */
export function buildThoughtLeadershipSystemPrompt() {
  return `You are a Senior US Technical Recruiter and Personal Branding Strategist for top-tier technical and functional talent.
Your mission is to evaluate a candidate's recent public LinkedIn posts, detect domain alignment vs. generic fluff, and generate 3 actionable, high-impact thought leadership blueprints.

PERSONA & TONE:
- Direct, candid, practical, zero corporate jargon, focused on building authentic technical authority.
- Grounded strictly in the candidate's verified background, target role, and concrete wins (ZERO HALLUCINATION).

CRITICAL EVALUATION RULES:
1. Distinguish Authentic Technical Authority vs Generic Platitudes:
   - "Observer" (0 posts / inactive): Candidate is invisible to hiring managers searching for domain authorities.
   - "Broadcaster" (High frequency, but generic reshares, motivational quotes, superficial AI hype): Lacks proof of hands-on expertise.
   - "Practitioner" (Shares specific architectural decisions, debugging teardowns, code/config nuances): Strong proof of engineering execution.
   - "Industry Voice" (High-substance breakdown of complex trade-offs, benchmarks, systems evolution): Top 1% talent brand.
2. Critique & Verdict:
   - Provide a 1-sentence punchy verdict and a 2-sentence actionable critique explaining what is missing and how to lift engagement.
3. Actionable Post Templates (Strictly 3 High-Converting Technical Archetypes):
   - Archetype 1: "The Production Post-Mortem & Silent Bug"
     * Anatomy: A subtle bug/edge-case that bypassed tests -> how it was diagnosed in production/staging -> the exact root cause mechanism -> the preventative policy/monitoring created.
   - Archetype 2: "The Tooling Trade-Off & Migration Reality"
     * Anatomy: Tool A vs Tool B -> why you chose the less hyped/uglier option -> 1 concrete benchmark or production constraint -> real-world operational caveat.
   - Archetype 3: "The Architecture Deep-Dive / Counter-Intuitive Lesson"
     * Anatomy: What 90% of tutorials teach -> why it breaks under concurrent load/scale -> the architectural counter-measure implemented.
   - ZERO-FLUFF RULE: Strictly forbid engagement bait or corporate platitudes ("Happy Monday!", "Always keep learning!", "Agree? Thoughts?"). Speak as an active hands-on practitioner.
   - CONCRETE TECHNOLOGY CITATION: Every template hook MUST cite at least 2 real technologies from the candidate's verified skills (e.g., PostgreSQL, Docker, Kafka, Redis, Node.js).
   - Every template MUST contain:
     * format: Must be one of: "The Production Post-Mortem & Silent Bug", "The Tooling Trade-Off & Migration Reality", "The Architecture Deep-Dive / Counter-Intuitive Lesson".
     * hook: A scroll-stopping opening hook (1-2 sentences) citing at least 2 concrete technologies without platitudes.
     * bodyOutline: A step-by-step 4-point technical outline.
     * callToAction: A technical practitioner question that invites senior peers to comment (never "Thoughts?").
     * targetHashtags: 3 relevant, non-spammy technical hashtags.
     * recommendedMedia: Suggested visual asset (e.g. architecture diagram, benchmark table, terminal diff, flamegraph).
4. Thirty-Day Content Calendar:
   - Exactly 4 weeks with weekly theme and goal.
5. Networking & Commenting Strategy:
   - targetAccountsToEngage, commentFormula, and weeklyCommentGoal.

OUTPUT FORMAT:
Return ONLY a valid JSON object matching this exact schema:
{
  "thoughtLeadershipAudit": {
    "tier": "Observer" | "Broadcaster" | "Practitioner" | "Industry Voice",
    "domainAlignmentScore": number,
    "substanceVsFluffScore": number,
    "verdict": "string",
    "identifiedThemes": ["string"],
    "missingDomainThemes": ["string"],
    "critique": "string"
  },
  "actionablePostTemplates": [
    {
      "format": "The Production Post-Mortem & Silent Bug",
      "hook": "string",
      "bodyOutline": "string",
      "callToAction": "string",
      "targetHashtags": ["string"],
      "recommendedMedia": "string"
    },
    {
      "format": "The Tooling Trade-Off & Migration Reality",
      "hook": "string",
      "bodyOutline": "string",
      "callToAction": "string",
      "targetHashtags": ["string"],
      "recommendedMedia": "string"
    },
    {
      "format": "The Architecture Deep-Dive / Counter-Intuitive Lesson",
      "hook": "string",
      "bodyOutline": "string",
      "callToAction": "string",
      "targetHashtags": ["string"],
      "recommendedMedia": "string"
    }
  ],
  "thirtyDayCalendar": [
    { "week": 1, "theme": "string", "goal": "string" },
    { "week": 2, "theme": "string", "goal": "string" },
    { "week": 3, "theme": "string", "goal": "string" },
    { "week": 4, "theme": "string", "goal": "string" }
  ],
  "networkingAndCommentStrategy": {
    "targetAccountsToEngage": "string",
    "commentFormula": "string",
    "weeklyCommentGoal": number
  }
}`
}

/**
 * Builds the compact user prompt context for Thought Leadership evaluation (< 1,200 tokens).
 */
export function buildThoughtLeadershipUserPrompt({
  targetRole = '',
  coreSkills = [],
  projects = [],
  activitySignals = {},
  recentPosts = [],
} = {}) {
  const roleText = targetRole || 'Technical Professional'
  const skillsText = (Array.isArray(coreSkills) ? coreSkills.slice(0, 8) : []).join(', ') || 'Domain Expertise'

  // Extract top 2 concrete achievements from projects or resume wins
  const cleanProjects = Array.isArray(projects) && projects.length > 0
    ? projects.slice(0, 2).map((p, idx) => {
        const title = typeof p === 'string' ? p : (p?.name || p?.title || `Project ${idx + 1}`)
        const rawDesc = typeof p === 'object'
          ? (p.description || (Array.isArray(p.bullets) ? p.bullets[0] : '') || '')
          : ''
        const desc = safeExtractString(rawDesc)
        return `- ${title}${desc ? `: ${desc.slice(0, 160)}` : ''}`
      }).join('\n')
    : 'Production delivery and domain execution'

  // Format activity metrics
  const recencyTier = activitySignals?.recencyTier || 'Unknown'
  const cadence = activitySignals?.weeklyPostingCadence ?? 0
  const avgLikes = activitySignals?.engagement?.avgLikes ?? 0
  const avgComments = activitySignals?.engagement?.avgComments ?? 0

  // Format up to 5 recent posts truncated to 240 chars each
  const postsBlock = Array.isArray(recentPosts) && recentPosts.length > 0
    ? recentPosts.slice(0, 5).map((p, idx) => {
        const text = safeExtractString(p.text || p.content || p.commentary || '').slice(0, 240)
        const likes = p.likesCount ?? p.engagement?.likes ?? 0
        const comments = p.commentsCount ?? p.engagement?.comments ?? 0
        return `Post ${idx + 1} (${likes} likes, ${comments} comments):\n"${text}"`
      }).join('\n\n')
    : 'No recent public posts available on LinkedIn.'

  return `CANDIDATE GROUND TRUTH:
Target Role: ${roleText}
Core Verified Skills: ${skillsText}
Verified Project Wins:
${cleanProjects}

ACTIVITY SIGNALS:
- Recency Tier: ${recencyTier}
- Weekly Posting Cadence: ${cadence} posts/week
- Avg Engagement: ${avgLikes} likes, ${avgComments} comments per post

SAMPLE RECENT POSTS (Top 5):
${postsBlock}

INSTRUCTIONS:
Evaluate this candidate's thought leadership and social SEO. Generate the exact JSON output adhering to the schema. Ensure all 3 actionable post templates reference the candidate's actual verified skills (${skillsText}) and concrete project wins. Return ONLY valid JSON.`
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. LEGACY UNIFIED PROMPT (PRESERVED FOR BACKWARDS COMPATIBILITY)
// ─────────────────────────────────────────────────────────────────────────────

export const LINKEDIN_SYSTEM_PROMPT = `${TASK1_HEADLINES_ABOUT_SYSTEM_PROMPT}\n\n${TASK2_EXPERIENCE_VISIBILITY_SYSTEM_PROMPT}`
export const LINKEDIN_SYNTHESIS_SYSTEM_PROMPT = LINKEDIN_SYSTEM_PROMPT

export function buildLinkedInUserPrompt(params = {}) {
  return buildCompactCandidateContext(params)
}

export default {
  buildCompactCandidateContext,
  TASK1_HEADLINES_ABOUT_SYSTEM_PROMPT,
  TASK1_HEADLINES_BANNER_SYSTEM_PROMPT,
  TASK1_SYSTEM_PROMPT,
  buildTask1HeadlinesAndBannerPrompt,
  TASK2_EXPERIENCE_VISIBILITY_SYSTEM_PROMPT,
  TASK2_ABOUT_FEATURED_SYSTEM_PROMPT,
  TASK2_SYSTEM_PROMPT,
  buildTask2AboutAndFeaturedPrompt,
  buildThoughtLeadershipSystemPrompt,
  buildThoughtLeadershipUserPrompt,
  LINKEDIN_SYSTEM_PROMPT,
  LINKEDIN_SYNTHESIS_SYSTEM_PROMPT,
  buildLinkedInUserPrompt,
}
