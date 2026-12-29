import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Sun,
  Moon,
  Compass,
  ArrowRight,
  SpinnerGap,
  Ticket,
} from '@phosphor-icons/react'
import TeaserLockBlock from '../TeaserLockBlock'
import UnlockModal, { CouponModal } from '../UnlockModal'
import useAppStore, { PHASES, showToast } from '../../store/useAppStore'
import { api, getApiBaseUrl, normalizeReportData } from '../../lib/api'
import { trackAnalytics, trackFunnelEvent } from '../../lib/analytics'
import { navigateTo, isLoadingPath } from '../../lib/navigation'
import { getFriendlyErrorMessage } from '../../lib/errorMessages'
import AnalysisLoader from '../loading/AnalysisLoader'

// Redesigned Modern Report Components
import ReportHero from './ReportHero'
import CraftureLivingCopilot from './CraftureLivingCopilot'
import StickyReportNav from './StickyReportNav'
import PrimaryBottleneck, { CommentResponseBlock } from './PrimaryBottleneck'
import FunnelAndConversionSection from './FunnelAndConversionSection'
import RiskHeatMap from './RiskHeatMap'
import MissionBoard from './MissionBoard'
import ResumeDeepDiagnosis from './ResumeDeepDiagnosis'
import LinkedInDeepDiagnosis from './LinkedInDeepDiagnosis'
import RoadmapTimeline from './RoadmapTimeline'
import FinalNextAction from './FinalNextAction'
import ReportChatbot from './ReportChatbot'
import ReportBottomNav from './ReportBottomNav'
import { evaluateAssessmentPersona } from '../../../backend/agents/assessment/assessmentAgent'
import { useReportGuideStore } from '../../store/useReportGuideStore'

export const COCKPIT_TABS = [
  { id: 'overview', label: 'Your plan', icon: '01' },
  { id: 'resume', label: 'Your resume', icon: '02' },
  { id: 'linkedin', label: 'Your LinkedIn', icon: '03' },
]

import brandLogo from '../../assets/images/crafture-logo.jpg'
import { resolveTopPriorities, resolveOverallDisplay } from '../../lib/reportMetrics'

// SAMPLE REPORT (Alex Rivera) — mock preview only, never a real candidate
const MOCK_REPORT = {
  // V3.1 Resume Specialist Agent deep diagnosis (sample from real agent run)
  resume_agent: {
    "analysisVersion": "2.2",
    "candidateSnapshot": {
      "name": "Alex Rivera",
      "targetRole": "Junior Full Stack Developer",
      "experienceLevel": "Mid-Level (2-5 years)",
      "primaryProfile": "Full Stack Software Development"
    },
    "dashboard": {
      "version": "resume-scorecard-v1",
      "computedAt": "2026-10-05T11:13:00.180Z",
      "score": 93,
      "grade": "A",
      "gradeLabel": "Excellent",
      "grades": {
        "impact": {
          "label": "Impact",
          "score": 96,
          "grade": "A",
          "gradeLabel": "Excellent",
          "facts": [
            "0 of 9 bullets include a hard number",
            "Impact issues: yes"
          ]
        },
        "positioning": {
          "label": "Positioning",
          "score": 84,
          "grade": "B",
          "gradeLabel": "Good",
          "facts": [
            "Positioning/ownership issues: yes"
          ]
        },
        "ats_readability": {
          "label": "ATS Safety",
          "score": 88,
          "grade": "A",
          "gradeLabel": "Excellent",
          "facts": [
            "Contact details merged with summary text",
            "ATS issues: yes"
          ]
        },
        "credibility": {
          "label": "Credibility",
          "score": 92,
          "grade": "A",
          "gradeLabel": "Excellent",
          "facts": [
            "Fabrication/assumption warnings: 0",
            "Skill evidence issues: yes"
          ]
        },
        "brevity": {
          "label": "Brevity",
          "score": 100,
          "grade": "A",
          "gradeLabel": "Excellent",
          "facts": [
            "Average bullet length: 9.7 words",
            "All bullets within length"
          ]
        },
        "us_market_alignment": {
          "label": "US Alignment",
          "score": 100,
          "grade": "A",
          "gradeLabel": "Excellent",
          "facts": [
            "No non-US conventions detected",
            "No personal details"
          ]
        }
      },
      "checks": [
        {
          "id": "quantified_evidence",
          "label": "Quantified achievements",
          "status": "fail",
          "detail": "0 of 9 bullets include a hard number",
          "category": "impact"
        },
        {
          "id": "outcome_verbs",
          "label": "Bullets lead with outcome or action verbs",
          "status": "fail",
          "detail": "0 of 9 bullets show a clear action/outcome verb",
          "category": "impact"
        },
        {
          "id": "no_tool_dump",
          "label": "No tool-dump bullets",
          "status": "pass",
          "detail": "Every bullet explains the work, not just the stack",
          "category": "impact"
        },
        {
          "id": "contact_header",
          "label": "Contact details parse cleanly",
          "status": "warn",
          "detail": "Contact info sits alongside other text — check ATS parsing",
          "category": "ats_readability"
        },
        {
          "id": "no_personal_details",
          "label": "No personal details (US norm)",
          "status": "pass",
          "detail": "Nothing a US recruiter would expect removed",
          "category": "us_market_alignment"
        },
        {
          "id": "no_declaration",
          "label": "No declaration/signature block",
          "status": "pass",
          "detail": "None found",
          "category": "us_market_alignment"
        },
        {
          "id": "no_objective_section",
          "label": "Uses a summary, not an Objective",
          "status": "pass",
          "detail": "No Objective section found",
          "category": "us_market_alignment"
        },
        {
          "id": "skill_evidence",
          "label": "Skills backed by evidence",
          "status": "warn",
          "detail": "1 skill evidence gap(s) flagged",
          "category": "credibility"
        },
        {
          "id": "bullet_length",
          "label": "Bullet length (1-2 lines)",
          "status": "pass",
          "detail": "Average 9.7 words",
          "category": "brevity"
        },
        {
          "id": "page_count",
          "label": "1-2 page length",
          "status": "pass",
          "detail": "Parsed document is approximately 1 page(s)",
          "category": "brevity"
        },
        {
          "id": "certifications",
          "label": "Certifications / licenses included",
          "status": "warn",
          "detail": "No certifications listed — add any you hold",
          "category": "credibility"
        },
        {
          "id": "no_repetition",
          "label": "No repeated achievements",
          "status": "pass",
          "detail": "Each bullet carries distinct content",
          "category": "impact"
        }
      ],
      "bulletAudit": [
        {
          "bulletId": "exp_001_b01",
          "section": "experience",
          "itemName": "Software Developer | TechSolutions Inc. | Chicago, IL",
          "text": "Responsible for writing code for web applications using JavaScript and React.",
          "status": "fix",
          "reason": "Core development framed as a passive duty rather than active delivery",
          "rewrite": "Built web application features using JavaScript and React across [ADD: number of web applications deployed].",
          "issueId": "iss_002",
          "category": "clarity"
        },
        {
          "bulletId": "exp_001_b02",
          "section": "experience",
          "itemName": "Software Developer | TechSolutions Inc. | Chicago, IL",
          "text": "Assisted senior developers with backend bug fixing and routine database maintenance tasks.",
          "status": "warn",
          "reason": "Opens with weak/supporting phrasing ('Assisted') — start with a strong ownership action verb (e.g., Architected, Engineered, Automated, Spearheaded)",
          "rewrite": null,
          "issueId": null,
          "category": null
        },
        {
          "bulletId": "exp_001_b03",
          "section": "experience",
          "itemName": "Software Developer | TechSolutions Inc. | Chicago, IL",
          "text": "Worked with team members in daily agile standup meetings.",
          "status": "fix",
          "reason": "Routine meeting attendance listed as an achievement",
          "rewrite": null,
          "issueId": "iss_003",
          "category": "clarity"
        },
        {
          "bulletId": "exp_001_b04",
          "section": "experience",
          "itemName": "Software Developer | TechSolutions Inc. | Chicago, IL",
          "text": "Handled customer support tickets and investigated client issues in production.",
          "status": "fix",
          "reason": "Production troubleshooting lacks operational scope and volume",
          "rewrite": "Investigated and resolved production client issues and support tickets, resolving [ADD: average number of tickets resolved per week].",
          "issueId": "iss_004",
          "category": "outcome_visibility"
        },
        {
          "bulletId": "exp_001_b05",
          "section": "experience",
          "itemName": "Software Developer | TechSolutions Inc. | Chicago, IL",
          "text": "Built REST APIs and wrote documentation for team members.",
          "status": "warn",
          "reason": "Describes the task/tools but omits the result — add the CAR outcome (what problem this solved, what improved, or measurable scope)",
          "rewrite": null,
          "issueId": null,
          "category": null
        },
        {
          "bulletId": "exp_002_b01",
          "section": "experience",
          "itemName": "Experience",
          "text": "Created landing pages for clients using HTML, CSS, and basic JavaScript.",
          "status": "warn",
          "reason": "Describes the task/tools but omits the result — add the CAR outcome (what problem this solved, what improved, or measurable scope)",
          "rewrite": null,
          "issueId": null,
          "category": null
        },
        {
          "bulletId": "exp_002_b02",
          "section": "experience",
          "itemName": "Experience",
          "text": "Attended weekly project status meetings with project managers.",
          "status": "warn",
          "reason": "Describes the task/tools but omits the result — add the CAR outcome (what problem this solved, what improved, or measurable scope)",
          "rewrite": null,
          "issueId": null,
          "category": null
        },
        {
          "bulletId": "exp_002_b03",
          "section": "experience",
          "itemName": "Experience",
          "text": "Updated content and images on WordPress websites.",
          "status": "warn",
          "reason": "Describes the task/tools but omits the result — add the CAR outcome (what problem this solved, what improved, or measurable scope)",
          "rewrite": null,
          "issueId": null,
          "category": null
        },
        {
          "bulletId": "exp_002_b04",
          "section": "experience",
          "itemName": "Experience",
          "text": "Tested website links and browser compatibility across Chrome and Safari.",
          "status": "warn",
          "reason": "Describes the task/tools but omits the result — add the CAR outcome (what problem this solved, what improved, or measurable scope)",
          "rewrite": null,
          "issueId": null,
          "category": null
        }
      ],
      "summary": {
        "fix": 3,
        "warn": 6,
        "pass": 0,
        "checksPassed": 7,
        "checksTotal": 12,
        "strengths": 2,
        "issues": 5
      }
    },
    "overallReview": {
      "summary": "Alex, you have 3 years in web and REST API development, but your bullets read like a junior maintenance developer. Only 0 of 9 bullets contain numbers. Right now, your experience describes tasks and routine meetings rather than measurable results. Upgrading passive phrases like \"responsible for\" to active architectural verbs, cutting out meeting attendance bullets, and adding concrete ticket and project volumes will immediately make your technical contributions stand out to US engineering recruiters.",
      "tone": "conversational"
    },
    "issues": [
      {
        "id": "iss_001",
        "severity": "low",
        "category": "ats_readability",
        "title": "Extracted contact details merged into summary section",
        "diagnosis": "Your extracted resume text places contact details directly alongside your summary, which is worth checking for ATS-parsing safety.",
        "whyItMatters": "When applicant tracking systems parse a header merged into body text, contact fields like email and phone number can get misread or discarded, making it harder for recruiters to reach you directly.",
        "recommendation": "Ensure your name, email, phone number, and location sit cleanly in their own dedicated header block separate from the summary paragraph in your document source.",
        "correctedText": null,
        "metricDiscoveryQuestions": [],
        "evidence": [
          {
            "section": "summary",
            "itemId": "summary_001",
            "bulletId": "summary_001",
            "originalText": "Alex Rivera alex.rivera@example.com | (555) 789-0123 | Chicago, IL Hardworking software engineer looking to leverage my programming skills in a dynamic full stack development position. Responsible, detail-oriented team player with experience in multiple languages."
          }
        ],
        "correctionType": "none"
      },
      {
        "id": "iss_002",
        "severity": "medium",
        "category": "clarity",
        "title": "Core development framed as a passive duty rather than active delivery",
        "diagnosis": "The bullet begins with \"Responsible for writing code\", which reads like a job description duty rather than an active engineering contribution.",
        "whyItMatters": "Engineering recruiters scan quickly for what you personally built. Duty-oriented phrasing softens ownership and makes it harder to see what features or components you delivered.",
        "recommendation": "Lead with a power action verb such as \"Engineered\" or \"Built\" and define the scope of the web applications you contributed to.",
        "correctedText": "Built web application features using JavaScript and React across [ADD: number of web applications deployed].",
        "metricDiscoveryQuestions": [
          "How many web applications or distinct features did you build using JavaScript and React?",
          "What was the typical user base size or traffic volume for these web applications?"
        ],
        "evidence": [
          {
            "section": "experience",
            "itemId": "exp_001",
            "bulletId": "exp_001_b01",
            "originalText": "Responsible for writing code for web applications using JavaScript and React."
          }
        ],
        "correctionType": "rewrite"
      },
      {
        "id": "iss_003",
        "severity": "medium",
        "category": "clarity",
        "title": "Routine meeting attendance listed as an achievement",
        "diagnosis": "\"Worked with team members in daily agile standup meetings\" describes routine attendance rather than a technical deliverable or outcome.",
        "whyItMatters": "Attending standups is an expected baseline activity in software teams. Listing it as a standalone bullet uses up valuable resume space without highlighting technical skills.",
        "recommendation": "Replace this line with an engineering accomplishment, such as sprint deliverables completed, code reviews conducted, or cross-functional feature planning.",
        "correctedText": null,
        "metricDiscoveryQuestions": [
          "What specific features or sprint deliverables did you ship through your agile team cycles?",
          "Did you collaborate on peer code reviews or sprint planning that improved delivery turnaround?"
        ],
        "evidence": [
          {
            "section": "experience",
            "itemId": "exp_001",
            "bulletId": "exp_001_b03",
            "originalText": "Worked with team members in daily agile standup meetings."
          }
        ],
        "correctionType": "none"
      }
    ],
    "priorityActions": [
      {
        "priority": 1,
        "title": "Replace duty statements with active engineering verbs",
        "action": "Revise bullets starting with \"Responsible for\" and \"Assisted\" to power verbs like \"Built\", \"Engineered\", and \"Resolved\".",
        "reason": "Shifting from job descriptions to active contributions demonstrates ownership and makes your code contributions immediately visible."
      },
      {
        "priority": 2,
        "title": "Swap meeting attendance lines for technical contributions",
        "action": "Remove bullets that only mention attending agile standups or status meetings and replace them with sprint deliverables or feature releases.",
        "reason": "Recruiters already assume you attend meetings; dedicating bullets to attendance wastes space that could showcase technical output."
      },
      {
        "priority": 3,
        "title": "Quantify production troubleshooting volume",
        "action": "Add an estimate of weekly support tickets or client issues resolved to your production support bullet.",
        "reason": "Quantifying your debugging workload demonstrates operational reliability and capability in maintaining live web applications."
      }
    ]
  },
  // LinkedIn Agent deterministic sample
  linkedin_agent: {
    "agent": "linkedin",
    "version": "linkedin-agent-v1",
    "computedAt": "2026-10-05T18:37:22.595Z",
    "dataAvailable": true,
    "score": 71,
    "grade": "B",
    "gradeLabel": "Good",
    "grades": {
      "branding": {
        "label": "Branding & Story",
        "score": 65,
        "grade": "C",
        "gradeLabel": "Needs Work",
        "facts": [
          "Headline too short",
          "About section needs work"
        ]
      },
      "visibility": {
        "label": "Search Visibility",
        "score": 75,
        "grade": "B",
        "gradeLabel": "Good",
        "facts": [
          "340 connections",
          "0 recommendations"
        ]
      },
      "completeness": {
        "label": "Profile Completeness",
        "score": 70,
        "grade": "B",
        "gradeLabel": "Good",
        "facts": [
          "2 experiences (0 with descriptions)",
          "4 skills listed"
        ]
      },
      "consistency": {
        "label": "Resume Consistency",
        "score": 80,
        "grade": "B",
        "gradeLabel": "Good",
        "facts": [
          "Target role: Senior Full Stack Engineer"
        ]
      }
    },
    "checks": [
      {
        "id": "li_headline",
        "label": "Searchable headline",
        "status": "warn",
        "detail": "Too short for recruiter searches",
        "category": "branding"
      },
      {
        "id": "li_about",
        "label": "About section with proof",
        "status": "fail",
        "detail": "~110 characters, no numbers yet",
        "category": "branding"
      },
      {
        "id": "li_connections",
        "label": "500+ connections bracket",
        "status": "warn",
        "detail": "340 connections",
        "category": "visibility"
      },
      {
        "id": "li_recommendations",
        "label": "At least one recommendation",
        "status": "fail",
        "detail": "0 recommendation(s)",
        "category": "visibility"
      },
      {
        "id": "li_experience",
        "label": "Experiences with descriptions",
        "status": "fail",
        "detail": "0 of 2 roles have descriptions",
        "category": "completeness"
      },
      {
        "id": "li_skills",
        "label": "Skills coverage (10-15)",
        "status": "fail",
        "detail": "4 skills listed",
        "category": "completeness"
      },
      {
        "id": "li_role_match",
        "label": "Headline matches target role",
        "status": "warn",
        "detail": "Resume targets: Senior Full Stack Engineer",
        "category": "consistency"
      }
    ],
    "issues": [
      {
        "id": "li_001",
        "severity": "medium",
        "category": "branding",
        "title": "Headline is too short to be searchable",
        "diagnosis": "\"Software Developer at TechSolutions\" gives recruiters very little to match on. Most recruiter searches combine role + skills keywords.",
        "recommendation": "Expand to \"Target Role | Domain & Core Skills | Distinctive Win\" — around 8-15 words."
      },
      {
        "id": "li_002",
        "severity": "medium",
        "category": "branding",
        "title": "About section is thin",
        "diagnosis": "Only ~110 characters — recruiters and LinkedIn search both reward a fuller story with concrete outcomes.",
        "recommendation": "Aim for 1200-2000 characters: your positioning, 2-3 quantified wins, and a closing line about the role you want."
      },
      {
        "id": "li_003",
        "severity": "low",
        "category": "visibility",
        "title": "Below the 500-connections bracket",
        "diagnosis": "At 340 connections you sit just under the 500+ bracket that recruiters read as \"well-networked\".",
        "recommendation": "A few weeks of consistent 10/day personalized invitations gets you over the 500 mark."
      },
      {
        "id": "li_004",
        "severity": "medium",
        "category": "visibility",
        "title": "No recommendations on the profile",
        "diagnosis": "Zero recommendations removes the only third-party proof on the profile — recruiters notice an empty recommendations rail.",
        "recommendation": "Ask 2-3 former managers or senior colleagues for a short recommendation referencing a specific project."
      },
      {
        "id": "li_005",
        "severity": "medium",
        "category": "completeness",
        "title": "Experience entries lack descriptions",
        "diagnosis": "Most experience entries have no description — LinkedIn search only matches skills that appear in text, and recruiters skim for proof.",
        "recommendation": "Add 2-3 short, metric-led bullets to each role, consistent with the resume."
      },
      {
        "id": "li_006",
        "severity": "medium",
        "category": "completeness",
        "title": "Skills list is sparse",
        "diagnosis": "4 skills listed. LinkedIn ranks profiles in recruiter search partly by skills coverage — fewer than 10 sharply reduces discoverability.",
        "recommendation": "List up to 15 skills that match your target role, ordered by strength."
      },
      {
        "id": "li_007",
        "severity": "medium",
        "category": "consistency",
        "title": "Headline does not reflect the target role",
        "diagnosis": "The resume targets \"Senior Full Stack Engineer\" but the LinkedIn headline never mentions it — a recruiter cross-checking the two sees a mismatch.",
        "recommendation": "Align the headline (and About closing line) with the same target role as the resume."
      }
    ],
    "summary": {
      "fix": 6,
      "warn": 1,
      "pass": 0,
      "checksTotal": 7
    }
  },
  career_health_score: 78,
  score_label: 'Good',
  gps_score: 78,
  scores: {
    resume: { score: 34, diagnosis: 'Lacks quantitative metrics and ATS context keywords.' },
    linkedin: { score: 38, diagnosis: 'Decent profile completeness but low weekly networking activity.' },
    outreach: { score: 22, diagnosis: 'Outreach volume is critically low, relying mostly on Easy Apply.' },
    interview: { score: 42, diagnosis: 'Good mock interview performance, needs structure for behavioral stories.' },
  },
  resume_json: {
    candidate_name: 'Arjun Mehta',
    target_role: 'Senior Full Stack Engineer',
    years_of_experience: '4.5 Years',
    visa_status: 'F-1 OPT (STEM Extension)',
    contact: { email: 'arjun.mehta@example.com', phone: '+1 (555) 234-5678', location: 'San Francisco, CA' },
    top_skills: ['React.js', 'Node.js', 'TypeScript', 'GraphQL', 'AWS (EC2/S3)', 'MongoDB', 'Docker', 'PostgreSQL'],
    missing_ats_keywords: [],
    ats_score: 68,
    strengths: [
      'Strong modern JavaScript/TypeScript frameworks and full-stack API design',
      'Demonstrated high-throughput microservices and latency optimization in production',
      'Enterprise cloud deployments and automated multi-region infrastructure pipelines',
    ],
    red_flags: [
      'Achievement bullets lack quantifiable business metrics (%, $, latency, team size)',
      'Over-reliance on job board Easy Apply without proactive recruiter networking',
    ],
    experience_summary: [
      'Engineered web dashboards used by over 50,000 active monthly users.',
      'Restructured backend API endpoints, improving load performance by 40%.',
    ],
    executive_ai_critique:
      "Your resume displays solid technical depth, but in today's high-competition market, ATS algorithms auto-filter up to 75% of profiles. Your bullets emphasize routine duties rather than tangible business impact. Adding hard percentage figures, latency improvements, and missing ATS keywords will immediately double your recruiter screening callbacks.",
  },
  career_journey: {
    current_phase_id: 2,
    guide_message: "We're currently in the Positioning phase. Before we accelerate outbound visibility and interviews, we need to eliminate the resume conversion bottlenecks holding you back.",
  },
  funnel_stages: {
    applications_count: 100,
    recruiter_calls_count: 5,
    interviews_count: 1,
    final_rounds_count: 0,
    offers_count: 0,
    biggest_leak_stage: 'Recruiter Calls',
    diagnosis_message:
      'Most candidates drop off right between Applications and Recruiter Calls. Fix top-of-funnel keyword density and quantified metrics to double screening invitations.',
  },
  rejection_factors: [
    { name: 'Resume Impact & ATS Keywords', pct: 38, desc: 'ATS parser drop-offs & achievement bullets lacking quantifiable metrics.' },
    { name: 'Application Strategy & Timing', pct: 22, desc: 'Late submissions on public boards facing 300+ competing applicants.' },
    { name: 'LinkedIn Profile Optimization', pct: 17, desc: 'Incomplete headline keywords and low weekly outbound networking activity.' },
    { name: 'Interview Behavioral Stories', pct: 11, desc: 'Unstructured responses to leadership and scenario questions (STAR gap).' },
  ],
  rejection_insight: 'Resume formatting and missing ATS keywords cause 38% of your initial rejections. This is the single highest-impact friction point to fix.',
  risk_heatmap: {
    critical_risk: 'Visa Sponsorship Timeline',
    high_impact_low_likelihood: ['Recruiter Ghosting', 'Offer Rescinded'],
    low_impact_high_likelihood: ['ATS Parsing Errors', 'Initial Screen Fail'],
    mitigation_plan: 'Target employers with verified e-Verify certification and explicit H-1B sponsorship history to prevent late-stage interview dropouts.',
  },
  mission_board: {
    xp_level: 'Level 4: Career Explorer',
    xp_current: 410,
    missions: [
      { title: 'Rebuild Resume Bullets', xp: '+18 XP', impact: 'High Impact' },
      { title: 'Optimize LinkedIn Headline', xp: '+12 XP', impact: 'High Impact' },
      { title: 'Fix ATS Keyword Density', xp: '+15 XP', impact: 'High Impact' },
      { title: 'Add 2 Production Projects', xp: '+10 XP', impact: 'Medium Impact' },
      { title: '3 Mock Behavioral Interviews', xp: '+15 XP', impact: 'High Impact' },
    ],
  },
  critical_issues: [
    {
      id: 'ci1',
      title: 'Low Application-to-Interview Conversion',
      description: 'Your application volume is high but your response rate is low. Your resume lacks ATS keywords and metrics for specific roles.',
      severity: 'High',
      category: 'Resume Positioning',
      affectedSection: 'Experience Section',
      whyItMatters: 'Recruiters scan resumes in 6-8 seconds. Without immediate quantified outcomes in your top bullets, you get screened out automatically.',
      evidence: {
        section: 'experience',
        itemId: 'exp_001',
        bulletId: 'exp_001_b01',
        originalText: 'Responsible for maintaining backend services, database migrations, and collaborating with cross-functional teams on feature delivery.',
      },
      action_steps: ['Remove graphs and double columns from your resume.', 'Optimize layout for standard ATS parsing formats.'],
      recommendation: 'Rephrase your bullets using STAR Method (Situation, Task, Action, Result) with quantified revenue, latency, or scale figures.',
      correctedText: 'Architected and optimized Go backend microservices handling 45,000 req/sec, reducing p99 database query latency by 58% across $14M billing infrastructure.',
    },
    {
      id: 'ci2',
      title: 'Direct Outreach Strategy Gap',
      description: 'You are relying primarily on public job board Easy Apply. Over 80% of senior and mid-level roles are filled through warm or direct outreach.',
      severity: 'Medium',
      category: 'Outreach Strategy',
      affectedSection: 'Outreach Cadence',
      whyItMatters: 'Public postings receive 350+ applications in hours. Direct recruiter messages cut directly to the front of the hiring queue.',
      evidence: {
        section: 'networking',
        itemId: 'net_001',
        bulletId: 'net_001_b01',
        originalText: 'Applied to 100+ roles via LinkedIn Easy Apply with minimal outreach to hiring managers.',
      },
      action_steps: ['Identify 5 direct recruiters at target companies weekly.', 'Send brief personalized connection notes.'],
      recommendation: 'Send 5 personalized recruiter notes weekly with customized 3-sentence value propositions.',
      correctedText: 'Direct Recruiter Outreach Cadence: Identify hiring manager, pitch specific architecture alignment, and request a 10-minute briefing call.',
    },
    {
      id: 'ci3',
      title: 'Project Portfolio Lacks Enterprise Context',
      description: 'Bullet points without measurable metrics are overlooked by ATS and technical managers. Add concrete numbers: throughput, percentages, team sizes.',
      severity: 'Medium',
      category: 'Project Positioning',
      affectedSection: 'Projects Section',
      whyItMatters: 'Senior engineering hiring managers evaluate side projects to gauge technical depth and architectural decision-making.',
      evidence: {
        section: 'projects',
        itemId: 'proj_001',
        bulletId: 'proj_001_b01',
        originalText: 'Built a full-stack dashboard with React and Node.js for tracking user analytics.',
      },
      action_steps: ['Rephrase achievement bullets using the STAR Method.', 'Add explicit dollar values or percentage metrics.'],
      recommendation: 'State the engineering motivation, throughput benchmark, and fault-tolerance architecture implemented.',
      correctedText: 'Engineered real-time distributed analytics pipeline in React, TypeScript, and Go with Kafka event streaming, serving 250,000 MAU with zero downtime.',
    },
  ],
  roadmap: [
    {
      week: 'Week 1',
      title: 'Foundation Sprint',
      tasks: [
        'ATS-optimize your resume for top 3 target roles',
        'Complete LinkedIn profile to 100% (All-Star status)',
        'Build a list of 50 target companies with verified hiring',
      ],
    },
    {
      week: 'Week 2',
      title: 'Outreach Blitz',
      tasks: [
        'Send 5 personalized cold notes to recruiters weekly',
        'Connect with 10 alumni or peers at target companies',
        'Request 2 informational interviews',
      ],
    },
    {
      week: 'Week 3',
      title: 'Interview Mastery',
      tasks: [
        'Complete 3 mock interviews (behavioral + technical)',
        'Prepare STAR stories for top 10 leadership questions',
        'Research salary benchmarks with Levels.fyi',
      ],
    },
    {
      week: 'Week 4',
      title: 'Pipeline Acceleration',
      tasks: [
        'Follow up on all pending applications',
        'Schedule a mock negotiation session',
        'Lock in final interview rounds',
      ],
    },
  ],
  coach_intervention: {
    urgency_statement: 'Self-guided job search duration currently averages 6–9 months in this market climate.',
    value_prop: 'Consulting with a senior talent partner eliminates ATS blind spots and matches you to unlisted direct channels.',
    cta_text: 'Book Free 1-on-1 Strategy Call',
  },
  phase: {
    id: 2,
    name: 'Screening → Technical Round',
    shortName: 'Screening Stage',
    stuckDescription: 'Getting screening calls, but struggling to convert calls into technical rounds.',
    metricGoal: 'Convert >50% of recruiter screens into hiring manager/tech rounds.',
    confidence: 'High',
  },
  primary_bottleneck: {
    title: 'Recruiter Screening Pitch & Behavioral Story Framing',
    category: 'screening_delivery',
    whyItMatters: 'Recruiter screens verify communication, technical summary clarity, and compensation alignment. Live elevator pitch needs sharper business metrics.',
    evidence: 'Candidate reports getting calls but stalling before advancing to technical panel interviews.',
  },
  secondary_problem: {
    title: 'Resume Achievement Metrics & STAR Structure Gaps',
    description: 'Achievement bullets describe routine tasks rather than quantifiable business impact and scale.',
  },
  strongest_area: 'Resume / Documents (20/25)',
  next_best_action: 'Script and rehearse a crisp 90-second "Tell me about yourself" narrative focused on technical ownership.',
  top_actions: [
    {
      title: 'Script 90-Second Recruiter Pitch',
      category: 'Screening Pitch',
      whyItMatters: 'Recruiter screens verify communication and ownership within 15 minutes.',
      whatToDo: 'Script and practice a crisp 90-second "Tell me about yourself" narrative focused on technical ownership.',
      resourceTool: 'Recruiter Scripting Framework',
      duration: '2 hours',
      successMetric: 'Scheduled recruiter calls convert at >50%',
    },
    {
      title: 'Quantify Top 5 Resume Bullets',
      category: 'Resume Optimization',
      whyItMatters: 'Recruiters screen for business ROI and verifiable scale metrics within 6 seconds.',
      whatToDo: 'Rewrite top 5 resume bullets using STAR Method impact formula with hard numbers.',
      resourceTool: 'Crafture STAR Bullet Builder',
      duration: '3 hours',
      successMetric: '100% of top role bullets include verified metrics',
    },
    {
      title: 'Direct Hiring Manager Outreach',
      category: 'Networking & Strategy',
      whyItMatters: 'A direct message to the hiring manager can get your profile seen by a person, not only filtered by a portal.',
      whatToDo: 'Identify 5 verified hiring managers weekly at target firms; send personalized 50-word notes.',
      resourceTool: 'LinkedIn InMail Templates',
      duration: '45 mins / day',
      successMetric: 'At least 2 warm replies weekly',
    },
  ],
}

import ReportErrorBoundary from './ReportErrorBoundary'

export default function ReportDashboard({ sharedReportId = null }) {
  return (
    <ReportErrorBoundary>
      <ReportDashboardContent sharedReportId={sharedReportId} />
    </ReportErrorBoundary>
  )
}

function ReportDashboardContent({ sharedReportId = null }) {
  const storeReportData = useAppStore((s) => s.reportData)
  const userId = useAppStore((s) => s.userId)
  const email = useAppStore((s) => s.email)
  const formData = useAppStore((s) => s.formData)
  const setReportData = useAppStore((s) => s.setReportData)
  const reset = useAppStore((s) => s.reset)
  const setPhase = useAppStore((s) => s.setPhase)
  const theme = useAppStore((s) => s.theme)
  const toggleTheme = useAppStore((s) => s.toggleTheme)
  const hydrateDynamicInsights = useReportGuideStore((s) => s.hydrateDynamicInsights)

  const isMockPreview = typeof window !== 'undefined' && (
    window.location.search.includes('mock=true') ||
    window.location.pathname.toLowerCase() === '/report-preview'
  )
  // Admin preview link (/report?userId=...): READ-ONLY. Report store
  // mein na mile to bhi AnalysisLoader kabhi nahi khulega — loader
  // auto start/resume job karta hai, matlab preview dekhne par paid
  // regeneration ka risk (28 Dec check). Sirf GET recovery chalegi;
  // na mile to Case 3 (No Assessment), generation kabhi nahi.
  const previewUserId = (() => {
    try {
      const v = new URLSearchParams(window.location.search).get('userId') || ''
      return /^[A-Za-z0-9_-]{8,64}$/.test(v) ? v : null
    } catch (_e) { return null }
  })()
  const previewToken = (() => {
    try {
      const v = new URLSearchParams(window.location.search).get('previewToken') || ''
      return /^[A-Za-z0-9_.-]{20,512}$/.test(v) ? v : null
    } catch (_e) { return null }
  })()
  // Preview URL hi sach hai: stale cached report (purana candidate /
  // unlock se pehle wala locked copy) preview ko kabhi nahi rokega.
  const storeMatchesPreview = !previewUserId || String(storeReportData?.userId || storeReportData?._id || '') === String(previewUserId)

  // Recovery race fix: report store mein nahi hai aur userId/email hai
  // to pehle frame se recovering — warna Case 2 loader recovery ke
  // beech mein POST karke duplicate generation trigger kar deta tha.
  const [isRecovering, setIsRecovering] = useState(
    Boolean(sharedReportId) || Boolean(previewUserId) || (!storeReportData && Boolean(userId || email))
  )
  const [sharedReportError, setSharedReportError] = useState(false)
  const [previewFailed, setPreviewFailed] = useState(false)
  const [recoveryError, setRecoveryError] = useState(false)
  const [recoveryRetryKey, setRecoveryRetryKey] = useState(0)
  // Pehla render report data se deterministic: async teaser-config
  // fetch ke baad lock flip hota tha to 7-day block pehle dikh ke
  // phir gayab/clip ho jata tha (back/forward par alag-alag).
  const [teaserConfig, setTeaserConfig] = useState(() => ({
    teaserModeEnabled: storeReportData?.teaserModeEnabled === true,
    teaserVisiblePercent: 50,
    reportUnlocked: storeReportData?.reportUnlocked === true,
    callBookingUrl: 'https://superprofile.bio/bookings/crafture?sessionId=678f9349e36a40199ee74cbe',
    whatsappCtaNumber: '',
    ctaHeadline: '50% Preview — Unlock Your Complete Career GPS Report & Updated ATS Resume',
    ctaSubtext: 'Book your free 15-min strategy call or message us on WhatsApp to unlock all bullet rewrites, missing keywords, LinkedIn positioning & your updated ATS resume.',
    ctaButtonLabel: 'Book Free 1:1 Strategy Call',
    socialLinksConfig: null,
  }))
  const [unlockModalState, setUnlockModalState] = useState({ open: false, contextLabel: '' })
  const [couponModalOpen, setCouponModalOpen] = useState(false)
  const openUnlockModal = (contextLabel = '') => {
    trackFunnelEvent('teaser_unlock_modal_opened', { contextLabel })
    setUnlockModalState({ open: true, contextLabel })
  }
  const hasAttemptedRecovery = useRef(false)
  const isMountedRef = useRef(true)
  const recoveryTimerRef = useRef(null)
  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      if (recoveryTimerRef.current) {
        clearTimeout(recoveryTimerRef.current)
        recoveryTimerRef.current = null
      }
    }
  }, [])

  // Public Shareable Report Hydration (/report/:id)
  useEffect(() => {
    if (!sharedReportId) return
    let isMounted = true
    const apiBase = getApiBaseUrl()

    setIsRecovering(true)
    setSharedReportError(false)
    const abortCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null
    const timer = setTimeout(() => { try { abortCtrl?.abort() } catch (_e) {} }, 15000)

    fetch(`${apiBase}/report/${encodeURIComponent(sharedReportId)}`, abortCtrl ? { signal: abortCtrl.signal } : undefined)
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json()
      })
      .then((data) => {
        if (!isMounted) return
        if (data?.assessment) {
          setReportData(data.assessment)
          const ts = data.teaserSettings || {}
          setTeaserConfig((prev) => ({
            teaserModeEnabled: (ts.teaserModeEnabled ?? prev.teaserModeEnabled) === true, // Round78: array unlock/teaser fake nahi
            teaserVisiblePercent: Number(ts.teaserVisiblePercent ?? prev.teaserVisiblePercent ?? 50),
            reportUnlocked: data.reportUnlocked === true, // Round78
            callBookingUrl: ts.bookingUrl || prev.callBookingUrl,
            whatsappCtaNumber: ts.whatsappNumber || prev.whatsappCtaNumber,
            ctaHeadline: ts.ctaHeadline || prev.ctaHeadline,
            ctaSubtext: ts.ctaSubtext || prev.ctaSubtext,
            ctaButtonLabel: ts.ctaButtonLabel || prev.ctaButtonLabel,
            socialLinksConfig: ts.socialLinksConfig || prev.socialLinksConfig || null,
          }))
        } else {
          setSharedReportError(true)
        }
      })
      .catch((err) => {
        console.warn('[ReportDashboard] Failed to load shared report:', err)
        if (isMounted) setSharedReportError(true)
      })
      .finally(() => {
        clearTimeout(timer)
        if (isMounted) setIsRecovering(false)
      })

    trackAnalytics({
      currentPhase: 'report',
      currentStep: 'report',
      userId: sharedReportId,
    })

    return () => {
      isMounted = false
    }
  }, [sharedReportId, setReportData])

  useEffect(() => {
    if (sharedReportId) return
    const targetUserId = previewUserId || userId || storeReportData?.userId || storeReportData?._id
    const apiBase = getApiBaseUrl()

    Promise.allSettled([
      fetch(`${apiBase}/settings/public`).then((r) => (r.ok ? r.json() : null)),
      // Round12: reportUnlocked ab sirf token-match par milta hai.
      fetch(`${apiBase}/assessment/teaser-config${targetUserId ? `?userId=${encodeURIComponent(targetUserId)}` : ''}`, {
        headers: (() => {
          try {
            const t = localStorage.getItem('crafture_session_token')
            return { ...(t ? { Authorization: `Bearer ${t}` } : {}), ...(previewToken ? { 'x-preview-token': previewToken } : {}) }
          } catch (_e) { return {} }
        })(),
      }).then((r) => (r.ok ? r.json() : null)),
    ]).then(([pubRes, userRes]) => {
      const pub = pubRes.status === 'fulfilled' ? pubRes.value : null
      const usr = userRes.status === 'fulfilled' ? userRes.value : null
      if (pub || usr) {
        setTeaserConfig((prev) => ({
          teaserModeEnabled: (pub?.teaserModeEnabled ?? usr?.teaserModeEnabled ?? prev.teaserModeEnabled) === true, // Round78
          teaserVisiblePercent: Number(pub?.teaserVisiblePercent ?? prev.teaserVisiblePercent ?? 50),
          // 28 Dec coupon temporary-lock fault: teaser-config ka
          // false token-mismatch/oracle-guard bhi ho sakta hai, lock
          // ka proof nahi. Unlock kabhi downgrade nahi hoga is fetch
          // se — sirf upgrade. Asli lock server report se aayega.
          reportUnlocked: prev.reportUnlocked === true || usr?.reportUnlocked === true,
          callBookingUrl: pub?.bookingUrl || usr?.callBookingUrl || prev.callBookingUrl,
          whatsappCtaNumber: pub?.whatsappNumber || usr?.whatsappCtaNumber || prev.whatsappCtaNumber,
          ctaHeadline: pub?.ctaHeadline || prev.ctaHeadline,
          ctaSubtext: pub?.ctaSubtext || prev.ctaSubtext,
          ctaButtonLabel: pub?.ctaButtonLabel || prev.ctaButtonLabel,
          socialLinksConfig: pub?.socialLinksConfig || usr?.socialLinksConfig || prev.socialLinksConfig || null,
        }))
      }
    })

    trackAnalytics({
      currentPhase: 'report',
      currentStep: 'report',
      userId: targetUserId,
    })
  }, [sharedReportId, userId, storeReportData?.userId, storeReportData?._id])

  useEffect(() => {
    if (sharedReportId || isMockPreview || (storeReportData && !previewUserId)) { setIsRecovering(false); return }
    if (hasAttemptedRecovery.current) return
    if (!previewUserId && !userId && !email) { setIsRecovering(false); return }

    hasAttemptedRecovery.current = true
    setIsRecovering(true)
    setRecoveryError(false)

    // Phase 6B fix: use component-level isMountedRef & recoveryTimerRef so React
    // StrictMode / dependency re-runs NEVER flip isMounted=false or cancel the
    // 15s timeout while an in-flight api.getReport() is still pending.
    if (recoveryTimerRef.current) clearTimeout(recoveryTimerRef.current)
    const timeoutPromise = new Promise((_, reject) => {
      recoveryTimerRef.current = setTimeout(() => {
        recoveryTimerRef.current = null
        reject(new Error('RECOVERY_TIMEOUT_15S'))
      }, 15000)
    })

    Promise.race([
      api.getReport(previewUserId ? { userId: previewUserId, previewToken } : { userId, email }),
      timeoutPromise,
    ])
      .then((report) => {
        if (!isMountedRef.current) return
        if (!report && previewUserId) setPreviewFailed(true)
        if (report) {
          setReportData(report)
          // Server report hi unlock sach hai (admin fully-unlocked =
          // reportUnlocked true) — stale teaserConfig lock nahi rakhega.
          setTeaserConfig((prev) => ({ ...prev, teaserModeEnabled: report.teaserModeEnabled === true, reportUnlocked: report.reportUnlocked === true }))
        }
      })
      .catch((err) => {
        console.warn('[ReportDashboard] Failed to fetch persisted report:', err)
        if (isMountedRef.current) {
          setRecoveryError(true)
          if (previewUserId) setPreviewFailed(true)
        }
      })
      .finally(() => {
        if (recoveryTimerRef.current) {
          clearTimeout(recoveryTimerRef.current)
          recoveryTimerRef.current = null
        }
        if (isMountedRef.current) setIsRecovering(false)
      })
  }, [storeReportData, userId, email, previewUserId, isMockPreview, setReportData, recoveryRetryKey])

  // Auto-refetch full unredacted report when unlocked but cached storeReportData still contains teaser redactions
  const hasRefetchedUnlockedRef = useRef(false)
  useEffect(() => {
    const isUnlocked = teaserConfig.reportUnlocked === true || storeReportData?.reportUnlocked === true // Round78
    if (!isUnlocked || isMockPreview || sharedReportId || !storeReportData) return
    if (hasRefetchedUnlockedRef.current) return

    const hasRedactedArrayItem = (arr) => Array.isArray(arr) && arr.some((x) => x && typeof x === 'object' && x.locked)
    const ka = storeReportData?.resume_agent?.keywordAlignment || storeReportData?.resume_agent?.dashboard?.keywordAlignment || storeReportData?.keywordAlignment || {}
    const hasStaleRedaction = Boolean(
      storeReportData.__teaserRedacted ||
      (ka.lockedMissingCount || 0) > 0 ||
      (ka.lockedSkillsOnlyCount || 0) > 0 ||
      storeReportData?.linkedin_agent?.aboutRewriteLocked ||
      hasRedactedArrayItem(ka.missingMarketSkillsRanked) ||
      hasRedactedArrayItem(ka.skillsOnlyUnverified) ||
      hasRedactedArrayItem(storeReportData?.priority_actions) ||
      hasRedactedArrayItem(storeReportData?.sevenDayQuickPlan) ||
      hasRedactedArrayItem(storeReportData?.resume_agent?.dashboard?.bulletAudit) ||
      hasRedactedArrayItem(storeReportData?.resume_agent?.bulletRewrites)
    )

    if (!hasStaleRedaction) return
    const targetUid = userId || storeReportData?.userId || storeReportData?._id
    const targetEmail = email || storeReportData?.email
    if (!targetUid && !targetEmail) return

    hasRefetchedUnlockedRef.current = true
    let isMounted = true
    api.getReport({ userId: targetUid, email: targetEmail })
      .then((freshReport) => {
        if (isMounted && freshReport && !freshReport.__teaserRedacted) {
          setReportData(freshReport)
        }
      })
      .catch((err) => {
        console.warn('[ReportDashboard] Failed to refetch unlocked report:', err)
      })

    return () => { isMounted = false }
  }, [teaserConfig.reportUnlocked, storeReportData, userId, email, sharedReportId, isMockPreview, setReportData])

  const storeResumeAnalysis = useAppStore((s) => s.resumeAnalysis)

  // Active tab resolution with URL hash synchronization
  const getInitialTab = () => {
    if (typeof window !== 'undefined' && window.location.hash) {
      const hash = window.location.hash.replace('#', '').toLowerCase()
      if (['overview', 'resume', 'linkedin'].includes(hash)) {
        return hash
      }
      if (
        hash === 'funnel' ||
        hash === 'roadmap' ||
        hash === 'action-sprint' ||
        hash === 'sprint-roadmap' ||
        hash === 'roadmap-section' ||
        hash === 'next-actions' ||
        hash === 'funnel-risks' ||
        hash === 'funnel-leak' ||
        hash === 'funnel-sankey' ||
        hash === 'risk-matrix' ||
        hash === 'risks' ||
        hash === 'missions' ||
        hash === 'bottleneck' ||
        hash === 'action-plan' ||
        hash === 'action'
      ) {
        return 'overview'
      }
      if (hash === 'resume-ai' || hash === 'resume-scorecard') return 'resume'
      if (hash === 'linkedin-ai' || hash === 'linkedin-studio') return 'linkedin'
    }
    return 'overview'
  }

  const [activeTab, setActiveTab] = useState(getInitialTab)

  const handleTabChange = (tabId) => {
    setActiveTab(tabId)
    if (typeof window !== 'undefined') {
      // Never preserve a /loading pathname in the report URL (28 Dec:
      // tab replace kept /loading#linkedin, Back showed report there).
      const base = isLoadingPath(window.location.pathname) ? '/report' : window.location.pathname
      window.history.replaceState(null, '', `${base}${window.location.search}#${tabId}`)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  useEffect(() => {
    const handleHashChange = () => {
      const initial = getInitialTab()
      setActiveTab(initial)
    }
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  const effectiveReportData = storeReportData || (isMockPreview ? MOCK_REPORT : null)

  useEffect(() => {
    if (effectiveReportData && hydrateDynamicInsights) {
      hydrateDynamicInsights(effectiveReportData)
    }
  }, [effectiveReportData, hydrateDynamicInsights])

  // Case 1: Fetching persisted report from backend for verified user
  if (isRecovering) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 bg-[var(--surface-base)] text-[var(--text-primary)]">
        <div className="relative mb-6 w-16 h-16 flex items-center justify-center">
          <SpinnerGap size={40} className="animate-spin text-[var(--primary)]" />
        </div>
        <h2 className="text-xl font-bold mb-2 font-['Poppins']">Recovering Your Career GPS Report...</h2>
        <p className="text-sm text-[var(--text-tertiary)] max-w-sm text-center">
          Retrieving your verified assessment diagnosis and customized roadmap.
        </p>
      </div>
    )
  }

  // Phase 6A: Bounded recovery error with Retry (never spin forever or trigger duplicate regeneration)
  if (recoveryError && !storeReportData && !isMockPreview) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 bg-[var(--surface-base)] text-[var(--text-primary)]">
        <div className="max-w-md w-full p-8 rounded-2xl bg-[var(--surface-card)] border border-[var(--border-default)] shadow-xl text-center space-y-4">
          <h2 className="text-xl font-bold font-['Poppins']">We couldn't load your report just now</h2>
          <p className="text-sm text-[var(--text-tertiary)]">
            The request took longer than expected. Please retry — your saved assessment is safe.
          </p>
          <button
            type="button"
            onClick={() => { hasAttemptedRecovery.current = false; setRecoveryError(false); setRecoveryRetryKey((k) => k + 1) }}
            className="px-5 py-2.5 rounded-xl bg-[var(--primary)] text-white font-semibold text-sm hover:opacity-90 transition cursor-pointer"
          >
            Retry Loading Report
          </button>
        </div>
      </div>
    )
  }

  // Case 2: Assessment completed + verified, but report generation pending
  const hasResumeData = Boolean(storeResumeAnalysis?.data || storeResumeAnalysis?.status === 'completed')
  const hasAssessmentData = Boolean(formData && Object.keys(formData).length > 0)
  // Shared route / shared error par loader kabhi nahi: galat /report/:id
  // logged-in candidate ko regeneration path par dhakel deta tha.
  if (!sharedReportId && !sharedReportError && !recoveryError && !storeReportData && !isMockPreview && !previewUserId && userId && (hasAssessmentData || hasResumeData || email)) {
    return <AnalysisLoader />
  }

  // Case 3: No report, and no active user session (cold visit to /report or invalid/expired /report/:id)
  if ((!storeReportData && !isMockPreview) || sharedReportError || previewFailed) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 bg-[var(--surface-base)] text-[var(--text-primary)]">
        <div className="max-w-md w-full p-8 rounded-2xl bg-[var(--surface-card)] border border-[var(--border-default)] shadow-xl text-center space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-[var(--primary-subtle)] text-[var(--primary)] flex items-center justify-center mx-auto border border-[var(--border-default)]">
            <Compass size={36} weight="duotone" />
          </div>
          <h2 className="text-2xl font-bold font-['Poppins'] text-[var(--text-primary)]">
            {sharedReportError ? 'Report Not Found or Expired' : 'No Assessment Found'}
          </h2>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            {sharedReportError
              ? 'This shared Career GPS report link is invalid or has expired. Start a fresh 3-minute assessment to generate your personalized career diagnosis.'
              : "You haven't completed a Career GPS assessment yet, or your previous session has expired. Complete our 3-minute assessment to unlock your personalized career diagnosis."}
          </p>
          <button
            onClick={() => {
              reset()
              setPhase(PHASES.ASSESSMENT)
              navigateTo('/')
            }}
            className="w-full py-3.5 px-6 rounded-xl font-semibold text-white bg-[var(--primary)] hover:bg-[var(--primary-hover)] transition-colors shadow-md flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>Start Assessment</span>
            <ArrowRight size={18} weight="bold" />
          </button>
        </div>
      </div>
    )
  }

  const reportData = storeReportData || (isMockPreview ? MOCK_REPORT : null)
  if (!reportData) return null

  // Gracefully merge background resume and linkedin agent analyses if not already attached on reportData
  if (!reportData.resume_agent) {
    if (reportData.resumeAgent) reportData.resume_agent = reportData.resumeAgent
    else if (storeResumeAnalysis?.data?.analysis) reportData.resume_agent = storeResumeAnalysis.data.analysis
    else if (isMockPreview) reportData.resume_agent = MOCK_REPORT.resume_agent
  }
  if (!reportData.resume_json) {
    if (reportData.resumeJson) reportData.resume_json = reportData.resumeJson
    else if (storeResumeAnalysis?.data?.canonicalResume) reportData.resume_json = storeResumeAnalysis.data.canonicalResume
    else if (isMockPreview) reportData.resume_json = MOCK_REPORT.resume_json
  }
  if (!reportData.linkedin_agent) {
    if (reportData.linkedinAgent) reportData.linkedin_agent = reportData.linkedinAgent
    else if (isMockPreview) reportData.linkedin_agent = MOCK_REPORT.linkedin_agent
  }

  // Phase 6R item 1: LinkedIn OFF = no LinkedIn tab (sticky + bottom),
  // no LinkedIn section (even via #linkedin hash), denominator /75.
  const linkedinOmitted = Boolean(
    reportData.linkedinSectionOmitted === true ||
    reportData.linkedin_agent?.linkedinSectionOmitted === true ||
    reportData.skipLinkedin === true ||
    reportData.user_answers?.skipLinkedin === true ||
    reportData.user_answers?.skipLinkedin === 'true' ||
    (reportData.linkedin_agent?.dataAvailable === false &&
      reportData.linkedin_agent?.unavailableReason === 'not_provided')
  )
  const visibleTabs = linkedinOmitted ? COCKPIT_TABS.filter((t) => t.id !== 'linkedin') : COCKPIT_TABS
  const effectiveActiveTab = linkedinOmitted && activeTab === 'linkedin' ? 'overview' : activeTab

  // Dynamic client-side backfill if assessment metrics or bottlenecks are missing or stuck on Phase 1 fallback
  if (!reportData.primary_bottleneck || !reportData.phase?.shortName || reportData.phase?.name === 'Resume → Screening Call') {
    try {
      const liveEval = evaluateAssessmentPersona({
        answers: reportData.user_answers || formData || {},
        resumeAgent: reportData.resume_agent,
        linkedinAgent: reportData.linkedin_agent,
      })
      if (liveEval) {
        reportData.phase = liveEval.phase
        reportData.primary_bottleneck = liveEval.primary_bottleneck
        reportData.secondary_problem = liveEval.secondary_problem
        reportData.strongest_area = liveEval.strongest_area
        reportData.next_best_action = liveEval.next_best_action
        reportData.top_actions = liveEval.top_actions
        reportData.gps_scores = liveEval.scores
        reportData.external_context = liveEval.external_context
        reportData.assessment_agent = liveEval
        reportData.gps_score = liveEval.gpsScore
      }
    } catch (evalErr) {
      console.warn('[ReportDashboard] Failed to backfill live assessment persona:', evalErr)
    }
  }

  // Resolve Candidate Name dynamically from all possible resume & assessment sources
  const rawName =
    reportData.resume_agent?.candidateSnapshot?.name ||
    reportData.resume_json?.candidate?.name ||
    reportData.resume_json?.candidate_name ||
    reportData.resume_json?.name ||
    reportData.candidate_name ||
    formData?.name ||
    formData?.fullName ||
    storeResumeAnalysis?.data?.analysis?.candidateSnapshot?.name ||
    storeResumeAnalysis?.data?.canonicalResume?.candidate?.name ||
    (email ? email.split('@')[0] : '')

  const candidateName = typeof rawName === 'string' ? rawName.trim() : (rawName?.name || '')

  // Resolve Target Role dynamically from all possible resume & assessment sources
  const rawRole =
    reportData.resume_agent?.candidateSnapshot?.targetRole ||
    reportData.resume_json?.candidate?.targetRole ||
    reportData.resume_json?.target_role ||
    reportData.target_role ||
    formData?.targetRole ||
    formData?.target_role ||
    formData?.desiredRole ||
    formData?.role ||
    storeResumeAnalysis?.data?.analysis?.candidateSnapshot?.targetRole ||
    storeResumeAnalysis?.data?.canonicalResume?.candidate?.targetRole ||
    ''

  const targetRole = typeof rawRole === 'string' ? rawRole.trim() : ''


  const handleBookCall = async () => {
    trackFunnelEvent('call_booking_clicked') // Round19 PII hata
    if (email) {
      try {
        await api.bookCall({ email })
        showToast('Strategy call requested! Our team will reach out shortly.', 'success')
      } catch (err) {
        console.error('Failed to register book call lead:', err)
        showToast(getFriendlyErrorMessage(err, 'Could not register strategy call request.'), 'error')
      }
    }
  }

  // Cross-component smooth navigation
  const handleNavigateSection = (sectionId, tabId = null) => {
    let targetId = sectionId
    if (targetId === 'opportunities' || targetId === 'priorities' || targetId === 'diagnosis' || targetId === 'strengths') {
      if (tabId === 'linkedin' || targetId === 'linkedin') targetId = 'linkedin-ai'
      else if (tabId === 'interview' || targetId === 'funnel') targetId = 'funnel-risks'
      else targetId = 'resume-ai'
    } else if (targetId === 'missions' || targetId === 'risk-matrix' || targetId === 'risks') {
      targetId = 'risk-matrix'
    }

    if (targetId === 'resume-ai' || targetId === 'resume') {
      handleTabChange('resume')
    } else if ((targetId === 'linkedin-ai' || targetId === 'linkedin') && !linkedinOmitted) {
      handleTabChange('linkedin')
    } else {
      handleTabChange('overview')
    }

    setTimeout(() => {
      const element = document.getElementById(targetId)
      if (element) {
        const navOffset = 90
        const elementPosition = element.getBoundingClientRect().top + window.scrollY
        window.scrollTo({
          top: elementPosition - navOffset,
          behavior: 'smooth',
        })
      }
    }, 100)
  }

  // ONE overall score source (28 Dec mismatch: header raw pillar sum
  // 75 vs hero 69). Header pill, hero dial and PDF all read
  // resolveOverallDisplay -> resolveFourPillars. No gps_score /
  // career_health_score / invented 72 fallback. Resume score (68) is a
  // separate labelled metric in the Resume tab, not the overall.
  const overallDisplay = resolveOverallDisplay(reportData)
  const healthScore = overallDisplay?.score ?? null
  const healthScoreMax = overallDisplay?.max ?? 100

  const forceTeaserPreview = typeof window !== 'undefined' && window.location.search.includes('teaser=true')
  const forceUnlockPreview = typeof window !== 'undefined' && window.location.search.includes('teaser=false')
  const effectiveTeaserEnabled = teaserConfig.teaserModeEnabled === true || reportData?.teaserModeEnabled === true // Round78
  const effectiveReportUnlocked = teaserConfig.reportUnlocked === true || reportData?.reportUnlocked === true // Round78
  const isTeaserLocked = Boolean(
    ((effectiveTeaserEnabled && !effectiveReportUnlocked) || forceTeaserPreview) && !forceUnlockPreview
  )

  const bookingUrl = teaserConfig.callBookingUrl || reportData?.callBookingUrl || 'https://superprofile.bio/bookings/crafture?sessionId=678f9349e36a40199ee74cbe'
  const rawWhatsappNum = typeof teaserConfig.whatsappCtaNumber === 'string' ? teaserConfig.whatsappCtaNumber : (typeof reportData?.whatsappCtaNumber === 'string' ? reportData.whatsappCtaNumber : '') // Round78: array number fake nahi
  const cleanWhatsappNum = rawWhatsappNum.replace(/\D/g, '')
  const waText = `Hi Crafture team, I'm ${candidateName || 'a candidate'} targeting ${targetRole || 'my next role'} and would like to unlock my complete Career GPS Report & Updated ATS Resume.`
  const whatsappUnlockUrl = cleanWhatsappNum
    ? `https://wa.me/${cleanWhatsappNum}?text=${encodeURIComponent(waText)}`
    : `https://wa.me/?text=${encodeURIComponent(waText)}`

  // TeaserLockBlock is imported from ../TeaserLockBlock — shared teaser props below
  const teaserLockProps = {
    bookingUrl,
    whatsappUrl: whatsappUnlockUrl,
    ctaHeadline: teaserConfig.ctaHeadline || '50% Preview — Unlock Your Complete Career GPS Report & Updated ATS Resume',
    ctaButtonLabel: teaserConfig.ctaButtonLabel || 'Book Free 1:1 Strategy Call',
    onUnlock: openUnlockModal,
  }

  const handleCouponUnlocked = async (data) => {
          // Coupon auto-unlock (27 Dec): full report right away, without a reload.
          // Keep the old report display fields (name/role/CTA config);
          // if the server report does not come, refetch fallback — teaser
          // placeholders will not stay stuck in the unlocked UI.
          setUnlockModalState({ open: false, contextLabel: '' })
          setCouponModalOpen(false)
          setTeaserConfig((prev) => ({ ...prev, reportUnlocked: true }))
          let fullReport = data?.report || null
          if (!fullReport) {
            try { fullReport = await api.getReport({ userId, email }) } catch (_e) { fullReport = null }
          }
          if (fullReport) {
            setReportData(normalizeReportData({
              ...reportData,
              ...fullReport,
              candidateName: fullReport.candidateName || reportData?.candidateName,
              targetRole: fullReport.targetRole || reportData?.targetRole,
              socialLinksConfig: fullReport.socialLinksConfig || reportData?.socialLinksConfig,
              callBookingUrl: fullReport.callBookingUrl || reportData?.callBookingUrl,
              whatsappCtaNumber: fullReport.whatsappCtaNumber || reportData?.whatsappCtaNumber,
              reportUnlocked: true,
              __teaserRedacted: false,
            }))
          }
          showToast('Coupon applied — your full report is unlocked!', 'success')
  }

  return (
    <div className="bg-[var(--surface-base)] text-[var(--text-primary)] transition-colors duration-150 overflow-x-clip">
      {/* ─── Top Brand Header ─── */}
      <header
        role="banner"
        className="px-4 py-3 bg-[var(--surface-card)] border-b border-[var(--border-default)]"
      >
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src={brandLogo}
              alt="Career GPS"
              className="w-8 h-8 rounded-lg shadow-xs object-cover border border-[var(--border-default)]"
            />
            <div>
              <span
                style={{ fontFamily: 'var(--font-head)', fontWeight: 800, letterSpacing: '-0.02em' }}
                className="text-base sm:text-lg text-[var(--text-primary)] block leading-tight"
              >
                CAREER <span className="text-[var(--primary)]">GPS</span>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={toggleTheme}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg border border-[var(--border-default)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-sunken)] transition-colors cursor-pointer"
              title={theme === 'dark' ? 'Switch to Light mode' : 'Switch to Dark mode'}
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun size={16} weight="bold" /> : <Moon size={16} weight="bold" />}
            </button>
          </div>
        </div>
      </header>

      {/* ─── Sticky Story Navigation Bar ─── */}
      <StickyReportNav
        activeTab={effectiveActiveTab}
        tabs={visibleTabs}
        onTabChange={handleTabChange}
        candidateName={candidateName}
        targetRole={targetRole}
        healthScore={healthScore}
        healthScoreMax={healthScoreMax}
        reportData={reportData}
        isTeaserLocked={isTeaserLocked}
        shareReportId={sharedReportId || userId || storeReportData?.userId || storeReportData?._id || ''}
        pdfExtras={{
          whatsappCtaNumber: teaserConfig.whatsappCtaNumber || reportData?.whatsappCtaNumber || '',
          callBookingUrl: bookingUrl || reportData?.callBookingUrl || '',
          socialLinksConfig: teaserConfig.socialLinksConfig || reportData?.socialLinksConfig || null,
        }}
      />

      {/* ─── Main Story-Driven Content Container (Max Width 1280px) ─── */}
      <main className="max-w-7xl mx-auto px-3 sm:px-4 pt-4 sm:pt-6 pb-[calc(9rem+env(safe-area-inset-bottom))] sm:pb-32 space-y-10 print:px-0 print:py-0 print:pb-0 print:space-y-3">
        {/* Top-Level Diagnostic Error Gate */}
        {(reportData.partialFailure || (Array.isArray(reportData.failedAgents) && reportData.failedAgents.length > 0)) && (
          <div className="rounded-2xl border-2 border-red-500 bg-red-500/10 p-5 mb-6 text-red-900 dark:text-red-200">
            <div className="flex items-center gap-2 font-bold text-base text-red-700 dark:text-red-400">
              ⚠️ Agent Execution Error: {reportData.failedAgents?.join(', ')} failed to complete
            </div>
            <p className="text-xs mt-1 text-red-800 dark:text-red-300">
              To protect data accuracy, Career GPS does not use generic fallback data. Please re-run the assessment or check your input file.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="mt-3 px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xl shadow-sm cursor-pointer"
            >
              Retry Diagnosis
            </button>
          </div>
        )}

        {/* Screen View (100% Full-Width Editorial Layout) */}
        <div className="print:hidden space-y-10 w-full">
          <AnimatePresence mode="wait">
            {effectiveActiveTab === 'overview' && (
              <motion.div
                key="overview"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-10"
              >
                {/* Candidate comment + answer FIRST, above the score hero */}
                <CommentResponseBlock reportData={reportData} />
                <div id="overview-pulse">
                  <ReportHero reportData={reportData} />
                </div>
                <div id="overview-bottleneck">
                  <PrimaryBottleneck
                    reportData={reportData}
                    onNavigateSection={handleNavigateSection}
                    isTeaserLocked={isTeaserLocked}
                    bookingUrl={bookingUrl}
                    onOpenUnlockModal={openUnlockModal}
                  />
                </div>
                <div id="funnel-leak">
                  <FunnelAndConversionSection
                    funnelData={reportData.funnel_stages}
                    rejectionData={{
                      factors: reportData.rejection_factors,
                      insight: reportData.rejection_insight,
                    }}
                    riskData={reportData.risk_heatmap}
                    reportData={reportData}
                  />
                </div>
                <div id="risk-matrix" className="space-y-6 mt-10">
                  {reportData.risk_heatmap && (
                    <RiskHeatMap data={reportData.risk_heatmap} />
                  )}
                  {reportData.mission_board && (
                    <MissionBoard
                      data={reportData.mission_board}
                      excludeTitles={resolveTopPriorities(reportData).map((p) => p.title)}
                    />
                  )}
                </div>
                <TeaserLockBlock
                  variant="fade"
                  isLocked={isTeaserLocked}
                  bookingUrl={bookingUrl}
                  onUnlock={openUnlockModal}
                  contextLabel="30-Day Execution Roadmap"
                  label="Unlock full 30-day execution roadmap in your free 15-min call →"
                  heightClass="max-h-[360px]"
                >
                  <div id="sprint-roadmap" className="space-y-10 mt-10">
                    <RoadmapTimeline
                      roadmapData={reportData.roadmap}
                      currentPhaseId={reportData?.phase?.id ?? reportData?.current_phase_id ?? reportData?.career_journey?.current_phase_id ?? 1}
                      reportData={reportData}
                      isTeaserLocked={isTeaserLocked}
                    />
                  </div>
                </TeaserLockBlock>
              </motion.div>
            )}

            {effectiveActiveTab === 'resume' && (
              <motion.div
                key="resume"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-10"
                id="resume-scorecard"
              >
                <ResumeDeepDiagnosis
                  resumeAgent={reportData.resume_agent}
                  reportData={reportData}
                  isTeaserLocked={isTeaserLocked}
                  teaserLockProps={teaserLockProps}
                />
              </motion.div>
            )}

            {effectiveActiveTab === 'linkedin' && !linkedinOmitted && (
              <motion.div
                key="linkedin"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-10"
                id="linkedin-studio"
              >
                <LinkedInDeepDiagnosis
                  linkedinAgent={reportData.linkedin_agent}
                  reportData={reportData}
                  isTeaserLocked={isTeaserLocked}
                  teaserLockProps={teaserLockProps}
                />
              </motion.div>
            )}
          </AnimatePresence>

          {/* Execution Bridge CTA Session & PDF Download (Across All 3 Tabs) */}
          <FinalNextAction
            coachData={reportData.coach_intervention}
            reportData={reportData}
            onBookCall={handleBookCall}
            isTeaserLocked={isTeaserLocked}
            bookingUrl={bookingUrl}
            whatsappNumber={teaserConfig.whatsappCtaNumber}
            socialLinksConfig={teaserConfig.socialLinksConfig || reportData?.socialLinksConfig}
            healthScore={healthScore}
            healthScoreMax={healthScoreMax}
          />

          {/* Interactive Bottom Section Navigation Controls */}
          <ReportBottomNav
            activeTab={effectiveActiveTab}
            onTabChange={handleTabChange}
            tabs={visibleTabs}
            onBookCall={handleBookCall}
          />
        </div>

        {/* ─── Footer ─── */}
        <footer className="border-t border-[var(--border-default)] mt-8 pt-4 pb-12 sm:pb-16 text-center text-xs text-[var(--text-muted)] space-y-1 break-inside-avoid page-break-inside-avoid print:mt-2 print:pt-2 print:pb-0">
          <p className="font-medium">
            Crafture Career GPS • Confidential Candidate Career Intelligence
          </p>
          <p className="text-[11px]">
            Personalized career scoring and ATS review. &copy; {new Date().getFullYear()} Crafture Inc. All rights reserved.
          </p>
        </footer>
      </main>

      {/* ─── Living Copilot 1+3 Combo: Transparent Floating 3D Mascot + Scroll-Along Thinking Cloud ─── */}
      <CraftureLivingCopilot
        activeTab={effectiveActiveTab}
        isUnlockModalOpen={unlockModalState.open}
        isReportUnlocked={!isTeaserLocked}
      />

      {/* Atlas Expandable Chat Drawer (Static pill launcher hidden in favor of living copilot) */}
      <ReportChatbot hideLauncher={true} />

      {/* Small floating coupon entry: stays visible across every locked
          report section/tab instead of a large card at the top. */}
      {isTeaserLocked && !couponModalOpen && !unlockModalState.open && (
        <button
          type="button"
          onClick={() => {
            trackFunnelEvent('coupon_modal_opened', { source: 'floating_coupon_button' })
            setCouponModalOpen(true)
          }}
          aria-haspopup="dialog"
          className="print:hidden fixed left-3 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] sm:left-6 sm:bottom-6 z-40 inline-flex min-h-[36px] sm:min-h-[44px] items-center gap-1.5 rounded-full border border-emerald-600/40 bg-[var(--surface-raised)] px-3 py-2 sm:px-3.5 text-xs sm:text-sm font-semibold text-emerald-700 dark:text-emerald-400 shadow-lg hover:bg-emerald-50 dark:hover:bg-emerald-950 transition-colors cursor-pointer"
        >
          <Ticket size={16} weight="bold" />
          {/* Round 4 phone: pill chhota — report text kam dhake */}
          <span className="sm:hidden">Coupon</span>
          <span className="hidden sm:inline">Have a coupon?</span>
        </button>
      )}
      <CouponModal
        isOpen={couponModalOpen}
        onClose={() => setCouponModalOpen(false)}
        onCouponUnlocked={handleCouponUnlocked}
      />

      {/* Interactive Teaser Unlock Modal */}
      <UnlockModal
        isOpen={unlockModalState.open}
        onClose={() => setUnlockModalState({ open: false, contextLabel: '' })}
        contextLabel={unlockModalState.contextLabel}
        teaserSettings={teaserConfig}
        candidateName={candidateName}
        targetRole={targetRole}
        healthScore={healthScore}
        healthScoreMax={healthScoreMax}
        onBookCall={handleBookCall}
        onCouponUnlocked={handleCouponUnlocked}
      />
    </div>
  )
}
