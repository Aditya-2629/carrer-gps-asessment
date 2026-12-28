// ─── Career GPS Experience & Assessment Steps (V2 Clean 8-Question Schema) ───
// Architecture:
// 1. Initial Setup: Resume Upload + LinkedIn URL + Contact Coordinates (Steps 1–3)
// 2. 8 Focused Questions with auto-detected 90-Day Funnel Diagnostics & Root Cause Analysis (Steps 4–11).

export const CHAPTERS = [
  { id: 1, number: '00', title: 'Basic Setup', icon: '🎒', subtitle: 'Resume, LinkedIn & Phone', range: [1, 3] },
  { id: 2, number: '01', title: 'Work Visa Status', icon: '🎯', subtitle: 'Visa & Location Status', range: [4, 4] },
  { id: 3, number: '02', title: 'How You Search for Jobs', icon: '⚡', subtitle: 'Channels, Strategy & Help', range: [5, 8] },
  { id: 4, number: '03', title: 'Your Job Search Numbers', icon: '🏟️', subtitle: '90-Day Conversion & Rates', range: [9, 9] },
  { id: 5, number: '04', title: 'What Is Slowing You Down', icon: '🚀', subtitle: 'Past Attempts & Core Problem', range: [10, 11] },
]

export const EXPERIENCE = {
  // Setup 1
  1: {
    scene: 'career-suitcase',
    sceneTitle: 'Resume Inspection',
    chapter: 'Basic Setup',
    kicker: 'INITIAL SETUP',
    title: 'Upload your resume',
    helper: 'We will read your resume. We will check your work, your skills, and your contact details.',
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
    chapter: 'Basic Setup',
    kicker: 'INITIAL SETUP',
    title: 'Your LinkedIn link',
    helper: 'Recruiters search LinkedIn to find people. We will check your profile too.',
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
    chapter: 'Basic Setup',
    kicker: 'INITIAL SETUP',
    title: 'Your WhatsApp number',
    helper: 'We use this only to send your report and talk to you. We do not sell your number.',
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
    chapter: 'Work Visa Status',
    kicker: 'QUESTION 1 OF 8',
    title: 'Can you work in the US?',
    helper: 'Companies ask this first. Your answer helps us give you the right advice. Your answer will not lower your score.',
    visual: 'us-border',
    icon: '🛂',
  },
  // Question 2
  5: {
    questionNumber: 2,
    scene: 'target-scope',
    sceneTitle: 'Targeting Precision',
    chapter: 'How You Search for Jobs',
    kicker: 'QUESTION 2 OF 8',
    title: 'Think of the jobs you applied to in the last 90 days. How many of those jobs fit you well?',
    helper: 'A job fits you well if the job name and years of work match yours. Example: you applied to 100 jobs. 60 jobs fit you well. Pick 50% to 79%. A rough guess is fine.',
    visual: 'split-road',
    icon: '🎯',
    reaction: {
      '80%–100% (Highly Targeted 🎯)': 'Precision sniper targeting · Highest ATS pass probability 🎯',
      '50%–79% (Moderately Targeted ⚖️)': 'Balanced targeting with moderate market breadth ⚖️',
      '20%–49% (Broad / Mixed 🌧️)': 'Mixed targeting · Risk of automated ATS keyword drop-off 🌧️',
      'Under 20% (Applying Everywhere 🎲)': 'Spray & pray pattern detected · High automated rejection risk 🎲',
    },
  },
  // Question 3
  6: {
    questionNumber: 3,
    scene: 'search-methods',
    sceneTitle: 'Sourcing Channels',
    chapter: 'How You Search for Jobs',
    kicker: 'QUESTION 3 OF 8',
    title: 'How do you look for jobs?',
    helper: 'Pick every way you use now. You can pick more than one.',
    visual: 'split-road',
    icon: '🔍',
  },
  // Question 4
  7: {
    questionNumber: 4,
    scene: 'support-team',
    sceneTitle: 'External Help & Recruiters',
    chapter: 'How You Search for Jobs',
    kicker: 'QUESTION 4 OF 8',
    title: 'Is anyone helping you find a job?',
    helper: 'Pick the answer that is true for you.',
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
  // Question 5
  8: {
    questionNumber: 5,
    scene: 'outreach',
    sceneTitle: 'Networking & Referral Pace',
    chapter: 'How You Search for Jobs',
    kicker: 'QUESTION 5 OF 8',
    title: 'How many people do you write to?',
    helper: 'A rough guess is fine. Pick 0 if you do not write to anyone. There is no wrong answer.',
    visual: 'outreach',
    icon: '🤝',
  },
  // Question 6
  9: {
    questionNumber: 6,
    scene: 'phone-screen',
    sceneTitle: '90-Day 8-Stage Funnel',
    chapter: 'Your Job Search Numbers',
    kicker: 'QUESTION 6 OF 8',
    title: 'Your last 90 days, in numbers',
    helper: 'For each row, pick a number close to the truth. A rough guess is fine. If you do not know, tap I do not know. Do not worry if a number is 0.',
    visual: 'phone-screen',
    icon: '📊',
  },
  // Question 7
  10: {
    questionNumber: 7,
    scene: 'time-bank',
    sceneTitle: 'Past Optimization Attempts',
    chapter: 'What Is Slowing You Down',
    kicker: 'QUESTION 7 OF 8',
    title: 'What have you already tried?',
    helper: 'Tell us what you tried. Then we will not tell you to do the same thing again.',
    visual: 'time-bank',
    icon: '🛠️',
  },
  // Question 8 (Final Merged Question)
  11: {
    questionNumber: 8,
    scene: 'phone-compass',
    sceneTitle: 'Core Problem to Solve',
    chapter: 'What Is Slowing You Down',
    kicker: 'QUESTION 8 OF 8',
    title: 'What is your biggest problem right now?',
    helper: 'Pick the one problem that stops you the most. Then write your problem in your own words below. Your report will answer your words.',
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
  // Q2: targetedMatchPct
  {
    id: 5,
    questionNumber: 2,
    name: 'targetedMatchPct',
    type: 'radio',
    label: EXPERIENCE[5].title,
    sublabel: EXPERIENCE[5].helper,
    options: [
      { label: 'Almost all jobs fit me well (80% to 100%)', value: '80%–100% (Highly Targeted 🎯)' },
      { label: 'More than half the jobs fit me well (50% to 79%)', value: '50%–79% (Moderately Targeted ⚖️)' },
      { label: 'Some jobs fit me well (20% to 49%)', value: '20%–49% (Broad / Mixed 🌧️)' },
      { label: 'Very few jobs fit me well (less than 20%)', value: 'Under 20% (Applying Everywhere 🎲)' },
      { label: 'I do not know', value: 'Not sure' },
    ],
    optionIcons: {
      '80%–100% (Highly Targeted 🎯)': '🎯',
      '50%–79% (Moderately Targeted ⚖️)': '⚖️',
      '20%–49% (Broad / Mixed 🌧️)': '🌧️',
      'Under 20% (Applying Everywhere 🎲)': '🎲',
    },
    required: true,
    autoAdvance: false,
    chapter: EXPERIENCE[5].chapter,
    scene: EXPERIENCE[5].scene,
    sceneTitle: EXPERIENCE[5].sceneTitle,
    kicker: EXPERIENCE[5].kicker,
    visual: EXPERIENCE[5].visual,
    icon: EXPERIENCE[5].icon,
    reaction: EXPERIENCE[5].reaction,
  },
  // Q3: searchMethods
  {
    id: 6,
    questionNumber: 3,
    name: 'searchMethods',
    type: 'checkbox',
    label: EXPERIENCE[6].title,
    sublabel: EXPERIENCE[6].helper,
    hasOther: true,
    options: [
      { label: 'LinkedIn Easy Apply button', value: 'LinkedIn Easy Apply' },
      { label: 'Company websites (their own job pages)', value: 'Company Career Portals (Direct ATS)' },
      { label: 'Job websites like Indeed, Dice, or Monster', value: 'Job Boards (Dice, Monster, Indeed, CareerBuilder)' },
      { label: 'I write to recruiters and hiring managers myself', value: 'Direct Recruiter / Hiring Manager Outreach' },
      { label: 'People who work in the company refer me', value: 'Employee Referrals & Warm Introductions' },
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
    chapter: EXPERIENCE[6].chapter,
    scene: EXPERIENCE[6].scene,
    sceneTitle: EXPERIENCE[6].sceneTitle,
    kicker: EXPERIENCE[6].kicker,
    visual: EXPERIENCE[6].visual,
    icon: EXPERIENCE[6].icon,
  },
  // Q4: externalHelp (Consultancies & External Support)
  {
    id: 7,
    questionNumber: 4,
    name: 'externalHelp',
    type: 'radio',
    label: EXPERIENCE[7].title,
    sublabel: EXPERIENCE[7].helper,
    hasOther: true,
    options: [
      { label: 'No. I am doing everything myself.', value: 'No — 100% Solo (Applying & networking on my own) 🚶' },
      { label: 'Yes. A consultancy sends my resume to companies.', value: 'Yes — C2C Consultancy / Bench Marketing (% cut from pay) 🏢' },
      { label: 'Yes. A staffing company sends my resume to companies.', value: 'Yes — W2 Staffing / Placement Agency 💼' },
      { label: 'Yes. A coach or resume writer helps me.', value: 'Yes — Resume Writer / Career Coach / Interview Prep Service 🎯' },
    ],
    optionIcons: {
      'No — 100% Solo (Applying & networking on my own) 🚶': '🚶',
      'Yes — Freelancing / Independent Contractor / Direct Client Gigs 💻': '💻',
      'Yes — C2C Consultancy / Bench Marketing (% cut from pay) 🏢': '🏢',
      'Yes — W2 Staffing / Placement Agency 💼': '💼',
      'Yes — Resume Writer / Career Coach / Interview Prep Service 🎯': '🎯',
    },
    reaction: EXPERIENCE[7].reaction,
    required: true,
    autoAdvance: false,
    chapter: EXPERIENCE[7].chapter,
    scene: EXPERIENCE[7].scene,
    sceneTitle: EXPERIENCE[7].sceneTitle,
    kicker: EXPERIENCE[7].kicker,
    visual: EXPERIENCE[7].visual,
    icon: EXPERIENCE[7].icon,
  },
  // Q5: outreach & referralsMonth
  {
    id: 8,
    questionNumber: 5,
    name: 'outreach',
    type: 'outreach-referral',
    label: EXPERIENCE[8].title,
    sublabel: EXPERIENCE[8].helper,
    required: true,
    chapter: EXPERIENCE[8].chapter,
    scene: EXPERIENCE[8].scene,
    sceneTitle: EXPERIENCE[8].sceneTitle,
    kicker: EXPERIENCE[8].kicker,
    visual: EXPERIENCE[8].visual,
    icon: EXPERIENCE[8].icon,
  },
  // Q6: funnel90d (8-Stage Funnel Grid)
  {
    id: 9,
    questionNumber: 6,
    name: 'funnel90d',
    type: 'funnel-grid',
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
  // Q7: alreadyTried (Past Optimization Attempts)
  {
    id: 10,
    questionNumber: 7,
    name: 'alreadyTried',
    type: 'checkbox',
    label: EXPERIENCE[10].title,
    sublabel: EXPERIENCE[10].helper,
    hasOther: true,
    exclusiveValues: ['Nothing structured yet'],
    options: [
      { label: 'I changed my resume for the resume software (ATS)', value: 'Rewrote resume for ATS' },
      { label: 'I fixed my LinkedIn profile', value: 'Optimized LinkedIn profile' },
      { label: 'I applied to many more jobs', value: 'Increased application volume' },
      { label: 'I wrote to recruiters myself', value: 'Reached out to recruiters/vendors' },
      { label: 'I practiced interviews with a friend or coach', value: 'Practiced mock technical/HR interviews' },
      { label: 'I took a course or got a certificate', value: 'Course or certificate' },
      { label: 'I have not tried anything yet', value: 'Nothing structured yet' },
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
    chapter: EXPERIENCE[10].chapter,
    scene: EXPERIENCE[10].scene,
    sceneTitle: EXPERIENCE[10].sceneTitle,
    kicker: EXPERIENCE[10].kicker,
    visual: EXPERIENCE[10].visual,
    icon: EXPERIENCE[10].icon,
  },
  // Q8: frustration / biggestProblem (Merged Final Step)
  {
    id: 11,
    questionNumber: 8,
    name: 'frustration',
    type: 'frustration-custom',
    isSubmitStep: true,
    label: EXPERIENCE[11].title,
    sublabel: EXPERIENCE[11].helper,
    options: [
      { label: 'I apply to many jobs, but nobody calls me', value: 'I apply to lots of jobs, but almost nobody calls me back' },
      { label: 'Recruiters call me, but I do not reach the next interview', value: "Recruiters call me, but I don't reach technical interviews" },
      { label: 'I fail online tests or work interviews', value: 'I get stuck in coding tests, SQL, or technical rounds' },
      { label: 'I reach the last interview, but I do not get the job', value: 'I reach final rounds, but struggle with salary, visa, or behavioral questions' },
      { label: 'Companies stop because of my visa or sponsorship', value: 'Visa or sponsorship problem' },
      { label: 'I depend on a consultancy. I have no plan of my own.', value: "I rely on a consultancy or don't have a clear daily plan" },
      { label: 'Something else (write it below)', value: 'Other' },
    ],
    optionIcons: {
      'I apply to lots of jobs, but almost nobody calls me back': '📭',
      "Recruiters call me, but I don't reach technical interviews": '📞',
      'I get stuck in coding tests, SQL, or technical rounds': '💻',
      'I reach final rounds, but struggle with salary, visa, or behavioral questions': '🤝',
      "I rely on a consultancy or don't have a clear daily plan": '🧭',
    },
    required: true,
    chapter: EXPERIENCE[11].chapter,
    scene: EXPERIENCE[11].scene,
    sceneTitle: EXPERIENCE[11].sceneTitle,
    kicker: EXPERIENCE[11].kicker,
    visual: EXPERIENCE[11].visual,
    icon: EXPERIENCE[11].icon,
    reaction: EXPERIENCE[11].reaction,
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
  targetedMatchPct: { field: 'targetedMatchPct', semanticKey: 'targeted_application_percentage', answerType: 'category' },
  searchMethods: { field: 'searchMethods', semanticKey: 'job_search_channels', answerType: 'multi_select' },
  externalHelp: { field: 'externalHelp', semanticKey: 'external_consultancy_support', answerType: 'category' },
  outreach: { field: 'outreach', semanticKey: 'personalized_messages_per_week', answerType: 'frequency' },
  referralsMonth: { field: 'referralsMonth', semanticKey: 'referral_requests_per_month', answerType: 'frequency' },
  funnel90d: { field: 'funnel90d', semanticKey: 'funnel_stages_reached_90_days', answerType: 'object' },
  alreadyTried: { field: 'alreadyTried', semanticKey: 'past_remediation_actions', answerType: 'multi_select' },
  frustration: { field: 'frustration', semanticKey: 'biggest_perceived_problem', answerType: 'text' },
  conflictFollowUp: { field: 'conflictFollowUp', semanticKey: 'conflict_clarification', answerType: 'category' },
}

export function buildSemanticAssessmentPayload(formData = {}) {
  // Round51: formData null crash; visa/phone object, linkedin true
  // rawAnswer mein passthrough backend tak — sirf asal answer shape.
  const fd = formData && typeof formData === 'object' && !Array.isArray(formData) ? formData : {}
  const cleanAnswer51 = (v, stepName) => {
    if (typeof v === 'string') return v
    if (typeof v === 'number' && Number.isFinite(v)) return v
    if (Array.isArray(v)) {
      // Multi-select hi array hai; scalar field par array fake answer hai.
      if (!['searchMethods', 'alreadyTried'].includes(stepName)) return null
      const items = v.filter((x) => typeof x === 'string')
      return items.length ? items : null
    }
    if (v && typeof v === 'object') {
      // Composite field hi object hai (visa/outreach/funnel/resume);
      // phone/linkedin par object garbage hai.
      if (!['visa', 'outreach', 'funnel90d', 'resume', 'location', 'experience'].includes(stepName)) return null
      const out = {}
      for (const [k, val] of Object.entries(v)) {
        if (typeof val === 'string' || (typeof val === 'number' && Number.isFinite(val))) out[k] = val
      }
      return Object.keys(out).length ? out : null
    }
    return null
  }
  const profile = {}
  STEPS.forEach((step) => {
    const rawVal = fd[step.name]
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
        rawAnswer: rawVal !== undefined ? cleanAnswer51(rawVal, step.name) : null,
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