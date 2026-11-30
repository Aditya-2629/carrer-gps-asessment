// ─── Career GPS Experience & Assessment Steps (V2 Clean 9-Question Schema) ───
// Architecture:
// 1. Initial Setup: Resume Upload + LinkedIn URL + Contact Coordinates
// 2. 9 Focused Questions with auto-detected 90-Day Funnel Diagnostics & Root Cause Analysis.

export const CHAPTERS = [
  { id: 1, number: '00', title: 'Setup & Digital Coordinates', icon: '🎒', subtitle: 'Resume, LinkedIn & Phone', range: [1, 3] },
  { id: 2, number: '01', title: 'Work Authorization Status', icon: '🎯', subtitle: 'Visa & Location Status', range: [4, 4] },
  { id: 3, number: '02', title: 'Search Engine, Sourcing & Support', icon: '⚡', subtitle: 'Volume, Channels & Consultancy', range: [5, 9] },
  { id: 4, number: '03', title: 'Inside the Hiring Funnel', icon: '🏟️', subtitle: '90-Day Conversion & Rates', range: [10, 10] },
  { id: 5, number: '04', title: 'Remediation & Root Cause', icon: '🚀', subtitle: 'Past Attempts & Core Problem', range: [11, 12] },
]

export const EXPERIENCE = {
  // Setup 1
  1: {
    scene: 'career-suitcase',
    sceneTitle: 'Resume Inspection',
    chapter: 'Setup & Digital Coordinates',
    kicker: 'INITIAL SETUP',
    title: "First things first — upload your current resume.",
    helper: 'We review your work history, skills, and contact info in seconds.',
    visual: 'resume-scanner',
    icon: '📄',
    reaction: {
      default: 'Resume uploaded · Ready to inspect 📄',
    },
  },
  // Setup 2
  2: {
    scene: 'linkedin-signal',
    sceneTitle: 'LinkedIn Profile',
    chapter: 'Setup & Digital Coordinates',
    kicker: 'INITIAL SETUP',
    title: 'Where do recruiters find you? Enter your LinkedIn profile link.',
    helper: 'Auto-detected from your resume if present — or paste your linkedin.com/in/username.',
    visual: 'linkedin-signal',
    icon: '🔗',
    reaction: {
      default: 'LinkedIn profile linked · Ready for review 🔗',
    },
  },
  // Setup 3
  3: {
    scene: 'phone-screen',
    sceneTitle: 'Contact Coordinates',
    chapter: 'Setup & Digital Coordinates',
    kicker: 'INITIAL SETUP',
    title: 'What is your primary contact or WhatsApp number?',
    helper: 'Auto-detected from your resume — adjust if your WhatsApp number is different.',
    visual: 'phone-screen',
    icon: '📱',
    reaction: {
      default: 'Contact coordinates verified 📱',
    },
  },
  // Question 1
  4: {
    questionNumber: 1,
    scene: 'border-checkpoint',
    sceneTitle: 'Work Authorization',
    chapter: 'Work Authorization Status',
    kicker: 'QUESTION 1 OF 9',
    title: 'What is your work authorization status?',
    helper: 'Used strictly to check recruiter visa filters — never lowers your score.',
    visual: 'us-border',
    icon: '🛂',
  },
  // Question 2
  5: {
    questionNumber: 2,
    scene: 'apps',
    sceneTitle: '30-Day Application Pace',
    chapter: 'Search Engine, Sourcing & Support',
    kicker: 'QUESTION 2 OF 9',
    title: 'How many job applications have you submitted in the last 30 days?',
    helper: 'Pick a preset or enter your estimated count to check your application pace.',
    visual: 'apps',
    icon: '🚀',
    presets: ['0–5', '10–25', '30–60', '60–120', '150+'],
  },
  // Question 3
  6: {
    questionNumber: 3,
    scene: 'target-scope',
    sceneTitle: 'Targeting Precision',
    chapter: 'Search Engine, Sourcing & Support',
    kicker: 'QUESTION 3 OF 9',
    title: 'Approximately what percentage of those applications closely match your target role and experience?',
    helper: 'High-volume applying to mismatched roles triggers automated ATS filters and skews your conversion signal.',
    visual: 'split-road',
    icon: '🎯',
    reaction: {
      '80%–100% (Highly Targeted 🎯)': 'Precision sniper targeting · Highest ATS pass probability 🎯',
      '50%–79% (Moderately Targeted ⚖️)': 'Balanced targeting with moderate market breadth ⚖️',
      '20%–49% (Broad / Mixed 🌧️)': 'Mixed targeting · Risk of automated ATS keyword drop-off 🌧️',
      'Under 20% (Applying Everywhere 🎲)': 'Spray & pray pattern detected · High automated rejection risk 🎲',
    },
  },
  // Question 4
  7: {
    questionNumber: 4,
    scene: 'search-methods',
    sceneTitle: 'Sourcing Channels',
    chapter: 'Search Engine, Sourcing & Support',
    kicker: 'QUESTION 4 OF 9',
    title: 'Which methods are you currently using to find opportunities? (Select all that apply)',
    helper: 'Select all channels currently in your job hunt pipeline.',
    visual: 'split-road',
    icon: '🔍',
  },
  // Question 5
  8: {
    questionNumber: 5,
    scene: 'support-team',
    sceneTitle: 'External Help & Recruiters',
    chapter: 'Search Engine, Sourcing & Support',
    kicker: 'QUESTION 5 OF 9',
    title: 'Are you currently using any staffing agency, recruiter, or outside help in your job search?',
    helper: 'Tells us if you are applying on your own, working with recruiters, or using coaching.',
    visual: 'support-team',
    icon: '🏢',
    reaction: {
      'No — 100% Solo (Applying & networking on my own) 🚶': '100% Solo job search · You manage your applications and pay directly 🚶',
      'Yes — Freelancing / Independent Contractor / Direct Client Gigs 💻': 'Direct client & freelance work active 💻',
      'Yes — C2C Consultancy / Bench Marketing (% cut from pay) 🏢': 'C2C agency and bench marketing pipeline enabled 🏢',
      'Yes — W2 Staffing / Placement Agency 💼': 'W2 staffing agency track active 💼',
      'Yes — Resume Writer / Career Coach / Interview Prep Service 🎯': 'Outside coaching and interview prep active 🎯',
    },
  },
  // Question 6
  9: {
    questionNumber: 6,
    scene: 'outreach',
    sceneTitle: 'Networking & Referral Pace',
    chapter: 'Search Engine, Sourcing & Support',
    kicker: 'QUESTION 6 OF 9',
    title: 'How many personalized messages and referral requests do you send?',
    helper: 'Weekly direct outreach to recruiters/managers + monthly internal employee referral asks.',
    visual: 'outreach',
    icon: '🤝',
  },
  // Question 7
  10: {
    questionNumber: 7,
    scene: 'phone-screen',
    sceneTitle: '90-Day 8-Stage Funnel',
    chapter: 'Inside the Hiring Funnel',
    kicker: 'QUESTION 7 OF 9',
    title: 'In the last 90 days, approximately how many times did you reach each stage?',
    helper: 'Tap presets or type counts across all 8 stages from screens to offers and onboarding.',
    visual: 'phone-screen',
    icon: '📊',
  },
  // Question 8
  11: {
    questionNumber: 8,
    scene: 'time-bank',
    sceneTitle: 'Past Optimization Attempts',
    chapter: 'Remediation & Root Cause',
    kicker: 'QUESTION 8 OF 9',
    title: 'What have you already tried to improve your career/job search?',
    helper: 'Select everything you have tested so we avoid recommending tactics you have already exhausted.',
    visual: 'time-bank',
    icon: '🛠️',
  },
  // Question 9 (Final Merged Question)
  12: {
    questionNumber: 9,
    scene: 'phone-compass',
    sceneTitle: 'Core Problem to Solve',
    chapter: 'Remediation & Root Cause',
    kicker: 'QUESTION 9 OF 9',
    title: 'What is your biggest problem in your job search right now?',
    helper: 'Pick the one that hurts most right now — we already calculate your exact stage from your 90-day numbers.',
    visual: 'phone-compass',
    icon: '🧭',
    reaction: {
      default: 'Assessment complete! Generating your personalized Career GPS 🚀',
    },
  },
}

export const RAW_STEPS = [
  // Setup 1: Resume
  {
    id: 1,
    name: 'resume',
    type: 'file',
    isSetup: true,
    label: EXPERIENCE[1].title,
    sublabel: EXPERIENCE[1].helper,
    maxSizeMB: 5,
    required: true,
    chapter: EXPERIENCE[1].chapter,
    scene: EXPERIENCE[1].scene,
    sceneTitle: EXPERIENCE[1].sceneTitle,
    kicker: EXPERIENCE[1].kicker,
    visual: EXPERIENCE[1].visual,
    icon: EXPERIENCE[1].icon,
    reaction: EXPERIENCE[1].reaction,
  },
  // Setup 2: LinkedIn
  {
    id: 2,
    name: 'linkedin',
    type: 'input',
    inputType: 'url',
    isSetup: true,
    label: EXPERIENCE[2].title,
    sublabel: EXPERIENCE[2].helper,
    placeholder: 'https://www.linkedin.com/in/username',
    required: false,
    chapter: EXPERIENCE[2].chapter,
    scene: EXPERIENCE[2].scene,
    sceneTitle: EXPERIENCE[2].sceneTitle,
    kicker: EXPERIENCE[2].kicker,
    visual: EXPERIENCE[2].visual,
    icon: EXPERIENCE[2].icon,
    reaction: EXPERIENCE[2].reaction,
  },
  // Setup 3: Phone / WhatsApp (Auto-detected from resume)
  {
    id: 3,
    name: 'phone',
    type: 'phone',
    isSetup: true,
    label: EXPERIENCE[3].title,
    sublabel: EXPERIENCE[3].helper,
    required: false,
    chapter: EXPERIENCE[3].chapter,
    scene: EXPERIENCE[3].scene,
    sceneTitle: EXPERIENCE[3].sceneTitle,
    kicker: EXPERIENCE[3].kicker,
    visual: EXPERIENCE[3].visual,
    icon: EXPERIENCE[3].icon,
    reaction: EXPERIENCE[3].reaction,
  },
  // Q1: visa & location
  {
    id: 4,
    questionNumber: 1,
    name: 'visa',
    type: 'visa-location',
    label: EXPERIENCE[4].title,
    sublabel: EXPERIENCE[4].helper,
    required: true,
    chapter: EXPERIENCE[4].chapter,
    scene: EXPERIENCE[4].scene,
    sceneTitle: EXPERIENCE[4].sceneTitle,
    kicker: EXPERIENCE[4].kicker,
    visual: EXPERIENCE[4].visual,
    icon: EXPERIENCE[4].icon,
  },
  // Q3: apps30d
  {
    id: 5,
    questionNumber: 2,
    name: 'apps30d',
    type: 'preset-or-number',
    label: EXPERIENCE[5].title,
    sublabel: EXPERIENCE[5].helper,
    presets: EXPERIENCE[5].presets,
    required: true,
    chapter: EXPERIENCE[5].chapter,
    scene: EXPERIENCE[5].scene,
    sceneTitle: EXPERIENCE[5].sceneTitle,
    kicker: EXPERIENCE[5].kicker,
    visual: EXPERIENCE[5].visual,
    icon: EXPERIENCE[5].icon,
  },
  // Q4: targetedMatchPct
  {
    id: 6,
    questionNumber: 3,
    name: 'targetedMatchPct',
    type: 'checkbox',
    label: EXPERIENCE[6].title,
    sublabel: EXPERIENCE[6].helper,
    options: [
      '80%–100% (Highly Targeted 🎯)',
      '50%–79% (Moderately Targeted ⚖️)',
      '20%–49% (Broad / Mixed 🌧️)',
      'Under 20% (Applying Everywhere 🎲)',
    ],
    optionIcons: {
      '80%–100% (Highly Targeted 🎯)': '🎯',
      '50%–79% (Moderately Targeted ⚖️)': '⚖️',
      '20%–49% (Broad / Mixed 🌧️)': '🌧️',
      'Under 20% (Applying Everywhere 🎲)': '🎲',
    },
    required: true,
    autoAdvance: false,
    chapter: EXPERIENCE[6].chapter,
    scene: EXPERIENCE[6].scene,
    sceneTitle: EXPERIENCE[6].sceneTitle,
    kicker: EXPERIENCE[6].kicker,
    visual: EXPERIENCE[6].visual,
    icon: EXPERIENCE[6].icon,
    reaction: EXPERIENCE[6].reaction,
  },
  // Q5: searchMethods
  {
    id: 7,
    questionNumber: 4,
    name: 'searchMethods',
    type: 'checkbox',
    label: EXPERIENCE[7].title,
    sublabel: EXPERIENCE[7].helper,
    options: [
      'LinkedIn Easy Apply',
      'Company Career Portals (Direct ATS)',
      'Job Boards (Dice, Monster, Indeed, CareerBuilder)',
      'Direct Recruiter / Hiring Manager Outreach',
      'Employee Referrals & Warm Introductions',
      'Vendors / Staffing Agencies',
    ],
    optionIcons: {
      'LinkedIn Easy Apply': '⚡',
      'Company Career Portals (Direct ATS)': '🏢',
      'Job Boards (Dice, Monster, Indeed, CareerBuilder)': '📋',
      'Direct Recruiter / Hiring Manager Outreach': '📬',
      'Employee Referrals & Warm Introductions': '🤝',
      'Vendors / Staffing Agencies': '💼',
    },
    required: true,
    chapter: EXPERIENCE[7].chapter,
    scene: EXPERIENCE[7].scene,
    sceneTitle: EXPERIENCE[7].sceneTitle,
    kicker: EXPERIENCE[7].kicker,
    visual: EXPERIENCE[7].visual,
    icon: EXPERIENCE[7].icon,
  },
  // Q5: externalHelp (Consultancies & External Support)
  {
    id: 8,
    questionNumber: 5,
    name: 'externalHelp',
    type: 'radio',
    label: EXPERIENCE[8].title,
    sublabel: EXPERIENCE[8].helper,
    options: [
      'No — 100% Solo (Applying & networking on my own) 🚶',
      'Yes — Freelancing / Independent Contractor / Direct Client Gigs 💻',
      'Yes — C2C Consultancy / Bench Marketing (% cut from pay) 🏢',
      'Yes — W2 Staffing / Placement Agency 💼',
      'Yes — Resume Writer / Career Coach / Interview Prep Service 🎯',
    ],
    optionIcons: {
      'No — 100% Solo (Applying & networking on my own) 🚶': '🚶',
      'Yes — Freelancing / Independent Contractor / Direct Client Gigs 💻': '💻',
      'Yes — C2C Consultancy / Bench Marketing (% cut from pay) 🏢': '🏢',
      'Yes — W2 Staffing / Placement Agency 💼': '💼',
      'Yes — Resume Writer / Career Coach / Interview Prep Service 🎯': '🎯',
    },
    reaction: EXPERIENCE[8].reaction,
    required: true,
    autoAdvance: true,
    chapter: EXPERIENCE[8].chapter,
    scene: EXPERIENCE[8].scene,
    sceneTitle: EXPERIENCE[8].sceneTitle,
    kicker: EXPERIENCE[8].kicker,
    visual: EXPERIENCE[8].visual,
    icon: EXPERIENCE[8].icon,
  },
  // Q6: outreach & referralsMonth
  {
    id: 9,
    questionNumber: 6,
    name: 'outreach',
    type: 'outreach-referral',
    label: EXPERIENCE[9].title,
    sublabel: EXPERIENCE[9].helper,
    required: true,
    chapter: EXPERIENCE[9].chapter,
    scene: EXPERIENCE[9].scene,
    sceneTitle: EXPERIENCE[9].sceneTitle,
    kicker: EXPERIENCE[9].kicker,
    visual: EXPERIENCE[9].visual,
    icon: EXPERIENCE[9].icon,
  },
  // Q7: funnel90d (8-Stage Funnel Grid)
  {
    id: 10,
    questionNumber: 7,
    name: 'funnel90d',
    type: 'funnel-grid',
    label: EXPERIENCE[10].title,
    sublabel: EXPERIENCE[10].helper,
    required: true,
    chapter: EXPERIENCE[10].chapter,
    scene: EXPERIENCE[10].scene,
    sceneTitle: EXPERIENCE[10].sceneTitle,
    kicker: EXPERIENCE[10].kicker,
    visual: EXPERIENCE[10].visual,
    icon: EXPERIENCE[10].icon,
  },
  // Q8: alreadyTried (Past Optimization Attempts)
  {
    id: 11,
    questionNumber: 8,
    name: 'alreadyTried',
    type: 'checkbox',
    label: EXPERIENCE[11].title,
    sublabel: EXPERIENCE[11].helper,
    options: [
      'Rewrote resume for ATS',
      'Optimized LinkedIn profile',
      'Increased application volume',
      'Reached out to recruiters/vendors',
      'Practiced mock technical/HR interviews',
      'Nothing structured yet',
    ],
    optionIcons: {
      'Rewrote resume for ATS': '📄',
      'Optimized LinkedIn profile': '🔗',
      'Increased application volume': '📈',
      'Reached out to recruiters/vendors': '💬',
      'Practiced mock technical/HR interviews': '💻',
      'Nothing structured yet': '🌱',
    },
    required: true,
    chapter: EXPERIENCE[11].chapter,
    scene: EXPERIENCE[11].scene,
    sceneTitle: EXPERIENCE[11].sceneTitle,
    kicker: EXPERIENCE[11].kicker,
    visual: EXPERIENCE[11].visual,
    icon: EXPERIENCE[11].icon,
  },
  // Q9: frustration / biggestProblem (Merged Final Step)
  {
    id: 12,
    questionNumber: 9,
    name: 'frustration',
    type: 'frustration-custom',
    isSubmitStep: true,
    label: EXPERIENCE[12].title,
    sublabel: EXPERIENCE[12].helper,
    options: [
      'I apply to lots of jobs, but almost nobody calls me back',
      "Recruiters call me, but I don't reach technical interviews",
      'I get stuck in coding tests, SQL, or technical rounds',
      'I reach final rounds, but struggle with salary, visa, or behavioral questions',
      "I rely on a consultancy or don't have a clear daily plan",
    ],
    optionIcons: {
      'I apply to lots of jobs, but almost nobody calls me back': '📭',
      "Recruiters call me, but I don't reach technical interviews": '📞',
      'I get stuck in coding tests, SQL, or technical rounds': '💻',
      'I reach final rounds, but struggle with salary, visa, or behavioral questions': '🤝',
      "I rely on a consultancy or don't have a clear daily plan": '🧭',
    },
    required: true,
    chapter: EXPERIENCE[12].chapter,
    scene: EXPERIENCE[12].scene,
    sceneTitle: EXPERIENCE[12].sceneTitle,
    kicker: EXPERIENCE[12].kicker,
    visual: EXPERIENCE[12].visual,
    icon: EXPERIENCE[12].icon,
    reaction: EXPERIENCE[12].reaction,
  },
]

export const STEPS = RAW_STEPS.map((step) => ({
  ...step,
  questionNumber: step.questionNumber || null,
}))

export const SEMANTIC_REGISTRY = {
  resume: { field: 'resume', semanticKey: 'candidate_resume_document', answerType: 'document_file' },
  linkedin: { field: 'linkedin', semanticKey: 'linkedin_profile_url', answerType: 'url' },
  visa: { field: 'visa', semanticKey: 'work_authorization_status', answerType: 'category' },
  location: { field: 'location', semanticKey: 'search_parameter_location', answerType: 'category' },
  targetRole: { field: 'targetRole', semanticKey: 'target_job_title', answerType: 'text' },
  experience: { field: 'experience', semanticKey: 'candidate_experience_tier', answerType: 'category' },
  apps30d: { field: 'apps30d', semanticKey: 'applications_submitted_30_days', answerType: 'count' },
  targetedMatchPct: { field: 'targetedMatchPct', semanticKey: 'targeted_application_percentage', answerType: 'category' },
  searchMethods: { field: 'searchMethods', semanticKey: 'job_search_channels', answerType: 'multi_select' },
  externalHelp: { field: 'externalHelp', semanticKey: 'external_consultancy_support', answerType: 'category' },
  outreach: { field: 'outreach', semanticKey: 'personalized_messages_per_week', answerType: 'frequency' },
  referralsMonth: { field: 'referralsMonth', semanticKey: 'referral_requests_per_month', answerType: 'frequency' },
  funnel90d: { field: 'funnel90d', semanticKey: 'funnel_stages_reached_90_days', answerType: 'object' },
  alreadyTried: { field: 'alreadyTried', semanticKey: 'past_remediation_actions', answerType: 'multi_select' },
  frustration: { field: 'frustration', semanticKey: 'biggest_perceived_problem', answerType: 'text' },
}

export function buildSemanticAssessmentPayload(formData = {}) {
  const profile = {}
  STEPS.forEach((step) => {
    const rawVal = formData[step.name]
    const semantics = SEMANTIC_REGISTRY[step.name] || {}

    if (rawVal instanceof File) {
      profile[step.name] = {
        field: step.name,
        semanticKey: semantics.semanticKey || step.name,
        answerType: 'document_file',
        rawAnswer: rawVal.name,
        fileMetadata: {
          name: rawVal.name,
          sizeBytes: rawVal.size,
          mimeType: rawVal.type,
        },
      }
    } else {
      profile[step.name] = {
        field: step.name,
        semanticKey: semantics.semanticKey || step.name,
        answerType: semantics.answerType || 'text',
        rawAnswer: rawVal !== undefined ? rawVal : null,
      }
    }
  })
  return profile
}

export default {
  CHAPTERS,
  EXPERIENCE,
  RAW_STEPS,
  STEPS,
  SEMANTIC_REGISTRY,
  buildSemanticAssessmentPayload,
}