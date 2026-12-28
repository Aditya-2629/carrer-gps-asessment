/**
 * craftureKnowledgeBase.js
 *
 * Dedicated Crafture Career GPS Knowledge Base, Persona & Compliance Engine
 * Encapsulates:
 *  - CRAFTURE_BRAND: Multi-domain scope, contact channels, brand principles
 *  - CAREER_GPS_PHASES: 6-Phase end-to-end candidate hiring journey
 *  - CRAFTURE_PROGRAMS: Official catalog ($0 Free, $150 AI, $300 Elite)
 *  - CRAFTURE_SAFETY_RULES: Legal, immigration, and ethical guardrails
 *  - mapToCareerGpsPhase: Deterministic bottleneck-to-phase heuristic mapper
 *  - getCraftureFaqContext: Intent-targeted grounded snippet retrieval
 */

export const CRAFTURE_BRAND = {
  name: 'Crafture',
  product: 'Career GPS',
  domainScope: 'Multi-domain across all U.S. professional fields (engineering, data, finance, healthcare, operations, marketing, product, and design). Never IT-only.',
  supportEmail: 'support@crafture.me',
  portalUrl: 'https://crafture.me',
  tagline: 'Precision Career Intelligence & Strategic Navigation',
  values: [
    'Radical Candor & Grounded Truth',
    'Evidence-Backed Execution',
    'Multi-Domain Expertise',
    'Strict Legal & Regulatory Integrity',
  ],
}

export const CAREER_GPS_PHASES = {
  PHASE_1: {
    number: 1,
    name: 'Resume → Screening Call',
    key: 'phase_1_resume_screening',
    objective: 'Match job keywords, show clear STAR Method results, and apply directly on company portals to get more recruiter calls and assessments.',
    typicalBottlenecks: [
      'Resume missing key skills and tools from job descriptions',
      'Relying too much on 1-click Easy Apply instead of direct company sites',
      'Bullets list daily duties without clear actions or measurable results',
    ],
    tacticalFixes: [
      'Use a clean 1-column resume layout with exact job keywords',
      'Rewrite bullets with the STAR Method (Situation, Task, Action, Result) and real numbers',
      'Apply directly on company career portals and send short notes to hiring managers',
    ],
  },
  PHASE_2: {
    number: 2,
    name: 'Screening → Technical Round',
    key: 'phase_2_screening_technical',
    objective: 'Turn recruiter calls and assessments into live technical interviews with a crisp 1-minute intro and clear project stories.',
    typicalBottlenecks: [
      'Getting recruiter calls or assessments, but dropping before live technical rounds',
      'Rambling or unclear 1-minute intro on phone screens',
      'Mismatch or confusion around salary expectations, job dates, or visa status',
    ],
    tacticalFixes: [
      'Practice a clear 60-second intro showing your role, core skills, and top result',
      'Keep a 1-page fact sheet with exact job dates, titles, and visa status open on calls',
      'Finish online assessments quickly and follow up politely with the recruiter',
    ],
  },
  PHASE_3: {
    number: 3,
    name: 'Technical → Final Round',
    key: 'phase_3_technical_final',
    objective: 'Turn live coding, SQL, and system design rounds into final interviews by explaining your thinking and personal work clearly.',
    typicalBottlenecks: [
      'Coding silently without explaining edge cases or trade-offs out loud',
      'Saying "we built" instead of showing what you personally built and owned',
      'Knowing textbook definitions without explaining real project trade-offs',
    ],
    tacticalFixes: [
      'Talk through requirements, edge cases, and step-by-step logic out loud',
      'Separate your personal code and design choices from team work',
      'Explain complex systems in simple, plain English',
    ],
  },
  PHASE_4: {
    number: 4,
    name: 'Final Round → Offer',
    key: 'phase_4_final_offer',
    objective: 'Turn final interviews into job offers by building human trust, asking smart closing questions, aligning on pay, and preparing references.',
    typicalBottlenecks: [
      'Robotic behavioral answers, weak "Why this company?" stories, or no 24-hour thank-you note',
      'Rigid salary, location, or sponsorship demands without market research',
      'Offer delays from decision paralysis, unprepared references, or missing HR/visa documents',
    ],
    tacticalFixes: [
      'Share warm, honest STAR stories, send a 24-hour thank-you note, and ask the 5 Closing Questions',
      'Set 3 pay numbers (target, acceptable, minimum) and focus on total pay calmly',
      'Brief 2-3 references early and keep genuine ID, degree, and visa papers ready',
    ],
  },
}

// 4-Tier Root Cause Classification & Priority Order (Root Cause Diagnosis Guide)
export const ROOT_CAUSE_PRIORITY_TIERS = [
  {
    tier: 1,
    name: 'Critical Blocker',
    description: 'Issues that stop hiring right away, such as work authorization mismatch, unresolved background check (BGC) errors, or a missing required qualification.',
  },
  {
    tier: 2,
    name: 'High-Priority Root Cause',
    description: 'The main reason you are getting stuck in your current phase (for example: weak resume keywords in Phase 1, rambling intros in Phase 2, silent coding in Phase 3, or weak closing/pay alignment in Phase 4).',
  },
  {
    tier: 3,
    name: 'Supporting Root Cause',
    description: 'Habits that slow down results across every stage: low networking/referrals, no 24-hour follow-ups, messy job tracking, or poor interview audio/camera setup.',
  },
  {
    tier: 4,
    name: 'External Constraint',
    description: 'Things outside your control—like hiring freezes, sponsorship limits, or slow employer timelines—kept separate from actions you can fix today.',
  },
]

// Phase 1-4 Root Cause -> Problem -> Fix Matrix (5th-grade plain English)
export const PHASE_ROOT_CAUSE_MATRIX = {
  1: [
    { problem: 'Few calls from applications', rootCause: 'Missing job keywords or messy multi-column layout', fix: 'Use a clean 1-column resume and match exact job keywords.' },
    { problem: 'No replies on Easy Apply', rootCause: 'Relying on crowded 1-click boards instead of company sites', fix: 'Apply directly on company portals and message hiring managers.' },
    { problem: 'Bullets sound like job duties', rootCause: 'No clear action verb or measurable result', fix: 'Rewrite bullets with the STAR Method (Action + Result).' },
  ],
  2: [
    { problem: 'Recruiters call, no tech round', rootCause: 'Rambling intro or unclear fit in the first 60 seconds', fix: 'Practice a 60-second intro and keep a 1-page fact sheet open.' },
    { problem: 'Assessments do not advance', rootCause: 'Slow submission or no follow-up note after finishing', fix: 'Finish tests within 24-48 hours and send a short note to the recruiter.' },
  ],
  3: [
    { problem: 'Fail live coding or SQL rounds', rootCause: 'Coding silently or skipping edge cases', fix: 'Think out loud: clarify inputs, state your plan, then code and test.' },
    { problem: 'Rejected for "lack of ownership"', rootCause: 'Saying "we did" instead of showing what you built', fix: 'Explain the exact code, design choices, and bugs you fixed yourself.' },
  ],
  4: [
    { problem: 'Lose at final manager round', rootCause: 'Robotic answers, weak company fit, or no follow-up', fix: 'Research the team, ask the 5 Closing Questions, and send a 24-hour thank-you.' },
    { problem: 'Stall on salary or visa talk', rootCause: 'Rigid demands without market research or tact', fix: 'Set target/acceptable/minimum total pay and share must-haves calmly.' },
    { problem: 'Offer delayed or BGC blocked', rootCause: 'Unbriefed references, missing HR forms, or date mismatches', fix: 'Brief references early, use genuine job dates, and finish forms before deadlines.' },
  ],
}

// Experience-Level Diagnostic Lens (Root Cause Diagnosis Guide)
export const EXPERIENCE_DIAGNOSTIC_LENS = {
  '0-1': {
    label: '0–1 yr (Entry-Level / New Grad)',
    focus: 'Show hands-on projects, internships, clean fundamentals, and coachability. Never claim senior or lead titles.',
  },
  '1-3': {
    label: '1–3 yrs (Early Career)',
    focus: 'Prove you can ship real production work independently, pair tools with real outcomes, and explain your own contributions clearly.',
  },
  '3-5': {
    label: '3–5 yrs (Mid-Level)',
    focus: 'Show measurable business results, end-to-end ownership of features/pipelines, and solid trade-off reasoning.',
  },
  '5+': {
    label: '5+ yrs (Senior / Lead)',
    focus: 'Show system-level architecture, mentoring, cross-team impact, business ROI, and calm leadership in final rounds.',
  },
}

export function getDiagnosticLensForProfile(phaseNumber = 1, yoe = 3) {
  // Round48: Number([10])=10 se garbage YOE senior lens deta tha — sirf
  // asal number/numeric string, garbage par conservative entry lens.
  const scalar48 = (v) => (typeof v === 'number' && Number.isFinite(v) ? v
    : typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v.trim()) : null)
  const numYoe = Math.max(0, scalar48(yoe) ?? 0)
  const expLens =
    numYoe <= 1
      ? EXPERIENCE_DIAGNOSTIC_LENS['0-1']
      : numYoe <= 3
      ? EXPERIENCE_DIAGNOSTIC_LENS['1-3']
      : numYoe <= 5
      ? EXPERIENCE_DIAGNOSTIC_LENS['3-5']
      : EXPERIENCE_DIAGNOSTIC_LENS['5+']
  const matrix = PHASE_ROOT_CAUSE_MATRIX[scalar48(phaseNumber)] || PHASE_ROOT_CAUSE_MATRIX[1]
  return {
    priorityTiers: ROOT_CAUSE_PRIORITY_TIERS,
    phaseMatrix: matrix,
    experienceLens: expLens,
  }
}

// Aliases for backward compatibility
CAREER_GPS_PHASES.PHASE_5 = CAREER_GPS_PHASES.PHASE_4
CAREER_GPS_PHASES.PHASE_6 = CAREER_GPS_PHASES.PHASE_4

export const CRAFTURE_PROGRAMS = {
  starter: {
    name: 'Crafture Career GPS Starter',
    price: '$0 (Free Forever)',
    cadence: 'One-time & Ongoing Free Access',
    description: 'Comprehensive candidate self-diagnosis and market benchmarking report.',
    features: [
      '100-Point Weighted Career Health Scorecard',
      'ATS Resume Keyword & Formatting Deep Diagnosis',
      'LinkedIn SEO & Discrepancy Cross-Analysis',
      'Primary Funnel Bottleneck Identification',
      'Self-guided 7-Day Action Plan',
      'Interactive Chatbot Support (Atlas Copilot)',
    ],
    bestFor: 'Candidates seeking an immediate, data-driven audit of their current job search materials.',
  },
  ai: {
    name: 'Crafture Career GPS AI',
    price: '$150 / month',
    cadence: 'Monthly Subscription (Cancel Anytime)',
    description: 'Autonomous AI-powered pipeline execution, continuous resume tailoring, and high-velocity outreach tools.',
    features: [
      'Everything in Starter',
      'Continuous dynamic resume tailoring for every job application',
      'Tailored 50-word InMail and cold email generator for hiring managers',
      'Automated weekly application tracking and pipeline analytics',
      'Daily curated job match recommendations calibrated to your seniority tier',
      'Live AI mock interview practice with instant trade-off feedback',
    ],
    bestFor: 'Active job seekers applying to 30-60 roles weekly who want an autonomous AI copilot to maximize response rates.',
  },
  elite: {
    name: 'Crafture Elite (AI + Dedicated Human Partner)',
    price: '$300 / month',
    cadence: 'Monthly Retainer (Cancel Anytime)',
    description: 'Full-spectrum career strategy combining autonomous AI tools with dedicated 1-on-1 U.S.-based executive talent consultants.',
    features: [
      'Everything in Career GPS AI ($150 value)',
      'Dedicated U.S.-based senior talent advisor assigned to your search',
      'Bi-weekly 1-on-1 strategy and pipeline review calls',
      'Comprehensive human-reviewed resume and LinkedIn portfolio overhaul',
      'Live 1-on-1 behavioral and technical mock interviews with personalized critique',
      'Direct offer evaluation and salary negotiation representation',
      'Priority email and Slack support with <12 hour response time',
    ],
    bestFor: 'Senior, lead, or career-transition candidates who want end-to-end human partnership, accountability, and maximum offer leverage.',
  },
}

export const CRAFTURE_SAFETY_RULES = {
  noGuarantees: 'Zero employment or interview guarantees unless explicitly stated in a signed, written legal contract. Crafture is an optimization and intelligence platform that drives process mastery, not a placement agency.',
  visaGuardrails: 'Educational career guidance only on OPT, STEM OPT, H-1B, H-4 EAD, and CPT. Never provide formal legal counsel. Always direct complex immigration questions to licensed immigration attorneys or Designated School Officials (DSOs). Never guarantee visa sponsorship or USCIS petition approval.',
  multiDomainOnly: 'Crafture serves professionals across Engineering, Data, Healthcare, Finance, Marketing, Product, Operations, and Legal. Never describe Crafture as serving only IT candidates or software developers.',
  transparentPricing: 'Strictly adhere to official Crafture pricing: Free Starter ($0), Career GPS AI ($150/mo), and Elite AI+Human ($300/mo). Never quote unverified placement fees, cut-of-salary models, or arbitrary add-ons.',
}

/**
 * Maps any candidate bottleneck, leak stage, or query to the official 4-Phase 90-Day Career GPS Framework.
 *
 * @param {string} text - Diagnostic bottleneck, leak description, or candidate question
 * @returns {object} Phase object from CAREER_GPS_PHASES
 */
export function mapToCareerGpsPhase(text = '') {
  const norm = String(text || '').toLowerCase()

  // Phase 4: Final Round -> Offer Closing & Compensation
  if (/\b(phase\s*[456]|offers?|negotiat\w*|compensation|salary|equity|bonus|counter-offer\w*|executive round|final.*offer|joining|onboarding)\b/i.test(norm)) {
    return CAREER_GPS_PHASES.PHASE_4
  }
  // Phase 3: Technical -> Final Round (System Design, Live Coding, Technical Assessments)
  if (/\b(phase\s*3|technical|system design|coding|case study|panel|trade-off\w*|star method|tech.*round\w*|live problem)\b/i.test(norm)) {
    return CAREER_GPS_PHASES.PHASE_3
  }
  // Phase 2: Screening -> Technical Round (Recruiter Screens, Elevator Pitch, Initial Gate)
  if (/\b(phase\s*2|screening.*tech|recruiter screen\w*|screening call\w*|recruiter call\w*|phone screen\w*|elevator pitch)\b/i.test(norm)) {
    return CAREER_GPS_PHASES.PHASE_2
  }
  // Phase 1: Resume -> Screening Call (Top of Funnel, ATS keywords, Easy Apply trap, low calls)
  if (/\b(phase\s*1|resume|ats|keyword\w*|formatting|single-column|readability|applicant tracking|application\w*|apply\w*|portal|easy apply|outreach|inmail|ghosting)\b/i.test(norm)) {
    return CAREER_GPS_PHASES.PHASE_1
  }

  // Default to Phase 1 (Resume -> Screening Call)
  return CAREER_GPS_PHASES.PHASE_1
}

/**
 * Retrieves grounded Crafture FAQ and policy context matching user intent.
 * Grounded in the 90-Question Crafture FAQ knowledge base.
 *
 * @param {string} query - Raw candidate question
 * @returns {string} Clean formatted context snippet for injection into chat prompts
 */
export function getCraftureFaqContext(query = '') {
  const q = String(query || '').toLowerCase()
  const snippets = []

  // 1. Programs & Pricing Intent
  if (/\b(pricing|price|cost|tier|programs?|plans?|\$150|\$300|free|starter|elite|membership|subscription|charge|fee)\b/i.test(q)) {
    snippets.push(`
[CRAFTURE OFFICIAL PROGRAMS & PRICING]
- Starter Experience: Free ($0). Includes 100-Point Weighted Career Health Report, ATS resume audit, LinkedIn cross-diagnosis, bottleneck breakdown, and 7-day triage.
- Career GPS AI: $150/month. Adds dynamic tailored resume generators, automated application tracking, cold InMail generators, and live AI interview drills. Cancel anytime.
- Elite (AI + Dedicated Human Consultant): $300/month. Pairs candidate with a dedicated U.S.-based executive talent consultant, bi-weekly 1-on-1 strategy sessions, live mock interview critiques, complete resume overhaul, and hands-on salary negotiation representation. Cancel anytime.
- Policy: No percentage-of-salary fees, no hidden placement cuts, month-to-month flexibility.`)
  }

  // 2. Cancellation & Refund Intent
  if (/\b(refund|cancel|money back|contract|commitment|guarantee fee)\b/i.test(q)) {
    snippets.push(`
[CRAFTURE CANCELLATION & REFUND POLICY]
- All paid Crafture subscriptions ($150/mo AI and $300/mo Elite) operate on a flexible month-to-month basis with zero long-term lock-in.
- Candidates can cancel anytime with one click in their portal settings prior to their next monthly renewal.
- Direct contact for billing inquiries: support@crafture.me.`)
  }

  // 3. Visa & Work Authorization Intent
  if (/\b(visa|opt|stem opt|h-?1b|h4|ead|cpt|sponsorship|sponsor|uscis|dso|legal|attorney)\b/i.test(q)) {
    snippets.push(`
[CRAFTURE VISA & WORK AUTHORIZATION GUIDANCE]
- Educational Guidance: Candidates on F-1 OPT / STEM OPT must clearly communicate their current work authorization status without raising premature recruiter hesitation. E-Verify employers are the safest target for STEM extensions.
- Sponsorship Strategy: We guide candidates to target companies with a documented history of filing LCA and H-1B petitions (visible via the USCIS H-1B Employer Data Hub).
- MANDATORY LEGAL DISCLAIMER: Crafture provides educational career strategy only, not legal or immigration advice. Candidates must always verify specific visa steps with their Designated School Official (DSO) or a licensed U.S. immigration attorney. We never guarantee visa sponsorship.`)
  }

  // 4. Guarantees & Placement Promises Intent
  if (/\b(guarantee|promise|placement|find me a job|guaranteed offer|how long to get a job)\b/i.test(q)) {
    snippets.push(`
[CRAFTURE GUARANTEE & TIMELINE POLICY]
- Zero Job Guarantees: Crafture does NOT promise or guarantee job placement, interview invites, or specific compensation figures. Such guarantees are unethical and violate our standards unless covered by an explicit written contract.
- Expected Impact: Our system provides measurable process optimization—improving ATS keyword match, conversion from application to recruiter screen (typically shifting from <2% to 12-18%), and structured STAR technical performance. Candidates disciplined in our 6-Phase Framework typically experience significant funnel traction within 14-28 days.`)
  }

  // 5. Multi-Domain Scope Intent
  if (/\b(domain\w*|field\w*|non-tech|tech only|it only|only for it|only it|software only|only tech|healthcare|finance|marketing|sales|operations|design)\b/i.test(q)) {
    snippets.push(`
[CRAFTURE MULTI-DOMAIN SCOPE]
- Crafture Career GPS is a UNIVERSAL career diagnostic and execution platform serving candidates across ALL professional domains: Engineering & Technology, Data & Analytics, Finance & Accounting, Healthcare & Clinical Operations, Product & Design, Sales & GTM, and Legal.
- Never state that Crafture serves only IT or software candidates. Each domain is analyzed using dedicated domain rubrics, role archetypes, and industry-specific proof artifacts.`)
  }

  // 6. 6-Phase Framework Intent
  if (/\b(phase|framework|journey|6 phases|choke point|pipeline|leak)\b/i.test(q)) {
    snippets.push(`
[CRAFTURE 6-PHASE CAREER GPS FRAMEWORK]
- Phase 1: Resume → Application Readiness (ATS architecture, linear typography, STAR Method bullets)
- Phase 2: Application → Screening Call (Velocity, warm alumni referrals, 50-word InMail to team leads)
- Phase 3: Screening Call → Technical / Role Interview (90-sec executive pitch, experience substantiation)
- Phase 4: First Interview → Subsequent / Final Rounds (STAR format, architectural trade-offs, proof artifacts)
- Phase 5: Final Round → Written Offer (Executive positioning, value thesis, batched counter-offer strategy)
- Phase 6: Offer → Background Verification & Joining (Payroll documentation alignment, I-20 / H-1B transfers)`)
  }

  // 7. Human Consultant & Elite Tier Intent
  if (/\b(human|coach|advisor|consultant|1-on-1|talk to a person|elite tier)\b/i.test(q)) {
    snippets.push(`
[CRAFTURE ELITE CONSULTANT PARTNERSHIP]
- Elite Members ($300/mo) work directly with a dedicated U.S.-based executive talent consultant.
- Includes 1-on-1 strategy sessions, direct line for resume overhauls, live mock interview drills, and real-time negotiation coaching when offers arrive.
- Candidates can schedule an initial strategy consultation directly from their dashboard.`)
  }

  return snippets.join('\n\n').trim()
}

export default {
  CRAFTURE_BRAND,
  CAREER_GPS_PHASES,
  ROOT_CAUSE_PRIORITY_TIERS,
  PHASE_ROOT_CAUSE_MATRIX,
  EXPERIENCE_DIAGNOSTIC_LENS,
  CRAFTURE_PROGRAMS,
  CRAFTURE_SAFETY_RULES,
  mapToCareerGpsPhase,
  getDiagnosticLensForProfile,
  getCraftureFaqContext,
}
