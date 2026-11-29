import json
import os
import re

with open('backend/utils/situations_clean.json', 'r', encoding='utf-8') as f:
    situations_raw = json.load(f)

with open('backend/utils/sprint_and_roadmap_clean.json', 'r', encoding='utf-8') as f:
    sprint_roadmap_raw = json.load(f)

def sanitize_buzzwords(val):
    if not isinstance(val, str):
        return val
    subs = [
        (r'\bleverage\b', 'advantage'),
        (r'\bleveraging\b', 'using'),
        (r'\butilize\b', 'use'),
        (r'\butilizing\b', 'using'),
        (r'\bspearhead\b', 'lead'),
        (r'\bspearheaded\b', 'led'),
        (r'\bholistic\b', 'complete'),
        (r'\bsynergy\b', 'collaboration'),
        (r'\bparadigm\b', 'model'),
        (r'\btrajectory\b', 'path'),
        (r'\bdelve\b', 'look into'),
        (r'\bfoster\b', 'build'),
        (r'\brobust\b', 'reliable'),
        (r'\belevate\b', 'raise'),
        (r'\becosystem\b', 'environment')
    ]
    res = val
    for pattern, repl in subs:
        res = re.sub(pattern, repl, res, flags=re.IGNORECASE)
    return res

# Normalize situations
situations = []
for s in situations_raw:
    situations.append({
        'id': s.get('ID', ''),
        'area': s.get('Questionnaire Area', ''),
        'trigger': s.get('Trigger Situation', ''),
        'phase': s.get('Phase', ''),
        'diagnosis': sanitize_buzzwords(s.get('Sharp Diagnosis (What Candidate Feels)', '')),
        'rootCause': sanitize_buzzwords(s.get('Hidden Root Cause (Why It Fails)', '')),
        'actionableFix': sanitize_buzzwords(s.get('High-ROI Actionable Fix (Zero Fluff)', '')),
        'exampleScript': sanitize_buzzwords(s.get('Detailed Concrete Example / Script / Rewrite', '')),
        'exitKpi': sanitize_buzzwords(s.get('Exit Metric / KPI', ''))
    })

# Normalize sprint by phase
sprint_by_phase = {
    'Phase 1': [],
    'Phase 2': [],
    'Phase 3': [],
    'Phase 4': []
}
for sp in sprint_roadmap_raw.get('sprint', []):
    phase = sp.get('Track / Phase', 'Phase 1')
    if phase in sprint_by_phase:
        sprint_by_phase[phase].append({
            'day': sp.get('Day', ''),
            'focus': sanitize_buzzwords(sp.get('Sprint Focus', '')),
            'tasks': sanitize_buzzwords(sp.get('Exact Non-Generic Tasks (What To Do)', '')),
            'deliverable': sanitize_buzzwords(sp.get('Concrete Output / Example Deliverable', '')),
            'target': sanitize_buzzwords(sp.get('Daily Quota / Target', ''))
        })

# Normalize roadmap
roadmap = []
for rm in sprint_roadmap_raw.get('roadmap', []):
    roadmap.append({
        'horizon': rm.get('Horizon', ''),
        'phaseFocus': rm.get('Target Phase Focus', ''),
        'objective': sanitize_buzzwords(rm.get('Strategic Objective', '')),
        'executionPlan': sanitize_buzzwords(rm.get('Weekly / Monthly Execution Plan (Non-Generic)', '')),
        'volumeMix': sanitize_buzzwords(rm.get('Channel & Volume Mix', '')),
        'milestoneGate': sanitize_buzzwords(rm.get('Concrete Milestone / Gate', ''))
    })

template = r"""/**
 * Situational Solutions Playbook Engine (V2.5)
 * Encodes 29 Situations (SIT-01 to SIT-30), 7-Day Sprints by Phase (Phases 1-4),
 * and 30-60-90 Day Roadmap from Career_GPS_Situational_Solutions_Playbook.xlsx.
 *
 * Provides deterministic candidate diagnosis, concrete actionable scripts,
 * dynamic token interpolation, domain archetype resolution, and automated plan building
 * with 3 distinct, tailored bullet points per card across Top 3 Actions, 7-Day Sprint, and Roadmap.
 */

const PLAYBOOK_SITUATIONS = __SITUATIONS__;

const PLAYBOOK_SPRINT_STEPS_BY_PHASE = __SPRINT__;

const PLAYBOOK_ROADMAP = __ROADMAP__;

/**
 * Domain archetypes for tailoring actions, skills, metrics, and scripts.
 */
function resolveDomainStack(targetRole = '', verifiedSkills = [], missingSkills = []) {
  const roleLower = String(targetRole || '').toLowerCase();
  const allSkillsStr = [...(verifiedSkills || []), ...(missingSkills || [])].join(' ').toLowerCase();

  if (/data|analyst|analytics|bi\b|business intelligence|tableau|power bi|sql/i.test(roleLower)) {
    return {
      key: 'DATA_ANALYTICS',
      label: 'Data Analytics & Business Intelligence',
      coreTools: 'SQL, Snowflake, Power BI, Tableau, dbt, Python',
      primaryTools: ['SQL', 'Snowflake', 'Power BI', 'Tableau', 'dbt'],
      secondaryTools: 'Excel pivot modeling, Git version control, BigQuery, Star Schema design',
      projectExample: 'enterprise dimensional data model and executive KPI dashboard with automated reconciliation',
      metricExample: 'query runtime reduced by 45% and automated reconciliation across 850k+ daily records',
      interviewFocus: 'live SQL window functions, dimensional schema design, and analytical storytelling with stakeholders',
      dmFocus: 'sharing an interactive dashboard walkthrough and automated data reconciliation pipeline repo'
    };
  } else if (/ai\b|ml\b|machine learning|deep learning|nlp|computer vision|data scientist|data science|llm|rag/i.test(roleLower)) {
    return {
      key: 'AI_ML',
      label: 'AI & Machine Learning Engineering',
      coreTools: 'PyTorch, Hugging Face, LangChain, RAG, Vector DBs, MLflow, Python, Docker',
      primaryTools: ['PyTorch', 'LangChain', 'RAG Pipelines', 'Vector Databases', 'Python'],
      secondaryTools: 'ChromaDB, Pinecone, FastAPI, Docker, automated evaluation harnesses',
      projectExample: 'production RAG retrieval system with embedding reranking, vector search, and automated evals',
      metricExample: 'inference latency reduced by 38% and retrieval precision@k lifted from 68% to 91% on benchmarks',
      interviewFocus: 'retrieval architecture trade-offs, model latency vs accuracy calibration, and live problem solving',
      dmFocus: 'sharing production RAG pipeline architecture benchmarks and model latency optimization repos'
    };
  } else if (/product|pm\b|program manager|scrum/i.test(roleLower)) {
    return {
      key: 'PRODUCT_MGMT',
      label: 'Product Management',
      coreTools: 'Jira, Figma, Mixpanel, Amplitude, SQL, Product Analytics, PRDs, Roadmaps',
      primaryTools: ['Product Strategy', 'Mixpanel / Amplitude', 'SQL Analytics', 'PRDs & Roadmaps', 'A/B Testing'],
      secondaryTools: 'User journey mapping, sprint backlog prioritization, customer discovery interviews',
      projectExample: '0-to-1 feature discovery and cross-functional MVP launch with user retention telemetry',
      metricExample: 'lifted 30-day user retention by 22% and accelerated feature delivery velocity by 2.5 weeks per sprint',
      interviewFocus: 'product discovery frameworks, customer churn trade-offs, unit economics, and executive alignment',
      dmFocus: 'sharing 1-page product teardowns and customer retention frameworks tailored to target teams'
    };
  } else if (/devops|sre|cloud|infrastructure|platform|kubernetes|terraform/i.test(roleLower)) {
    return {
      key: 'DEVOPS_SRE',
      label: 'DevOps & Site Reliability Engineering',
      coreTools: 'Terraform, Kubernetes, AWS, GCP, Docker, GitHub Actions, Prometheus, Grafana',
      primaryTools: ['Terraform', 'Kubernetes', 'AWS / Cloud', 'Docker', 'CI/CD Pipelines'],
      secondaryTools: 'Helm charts, Terraform modules, Linux kernel tuning, Grafana alerting rules',
      projectExample: 'multi-region infrastructure as code with automated zero-downtime blue/green deployment pipelines',
      metricExample: 'deployment frequency lifted from bi-weekly to daily with 99.99% uptime and 35% cloud cost reduction',
      interviewFocus: 'distributed failure modes, disaster recovery scenarios, cluster autoscaling, and container security',
      dmFocus: 'sharing Terraform infrastructure-as-code modules and automated Kubernetes zero-downtime deployment repos'
    };
  } else {
    // Software Engineering default
    return {
      key: 'SOFTWARE_ENG',
      label: 'Software Engineering & Distributed Systems',
      coreTools: 'Java, TypeScript, Python, PostgreSQL, Redis, Docker, Kubernetes, AWS, Microservices',
      primaryTools: ['System Architecture', 'APIs & Microservices', 'PostgreSQL / SQL', 'Docker', 'Distributed Caching'],
      secondaryTools: 'Kafka messaging, Redis caching layers, Jest/PyTest suites, Git branching workflows',
      projectExample: 'high-throughput microservices architecture with distributed Redis caching and event message queuing',
      metricExample: 'API response latency reduced by 52% and system throughput scaled to 8,500 requests per second under peak load',
      interviewFocus: 'system design trade-offs, data consistency vs availability, concurrency, and live coding execution',
      dmFocus: 'sharing production microservices architecture repos and API latency optimization benchmarks'
    };
  }
}

/**
 * Interpolates candidate-specific context tokens into text.
 * Replaces generic placeholders with concrete candidate details.
 */
function interpolateCandidateTokens(text, ctx = {}) {
  if (!text || typeof text !== 'string') return '';
  const role = ctx.targetRole || 'Software Engineer';
  const yoe = ctx.experienceYears != null ? `${ctx.experienceYears} YOE` : '3-5 YOE';
  const missing = (ctx.missingSkills && ctx.missingSkills.length > 0)
    ? ctx.missingSkills.slice(0, 5).join(', ')
    : 'Docker, AWS, CI/CD, Kubernetes, TypeScript';
  const unverified = (ctx.skillsOnlyUnverified && ctx.skillsOnlyUnverified.length > 0)
    ? ctx.skillsOnlyUnverified.slice(0, 5).join(', ')
    : 'Redis, Kafka, GraphQL';
  const verified = (ctx.verifiedSkills && ctx.verifiedSkills.length > 0)
    ? ctx.verifiedSkills.slice(0, 5).join(', ')
    : 'Python, React, Node.js';
  const calls = ctx.funnelDiagnosis?.calls90d ?? 12;
  const tech = ctx.funnelDiagnosis?.techRounds90d ?? 4;
  const finalRounds = ctx.funnelDiagnosis?.finalRounds90d ?? 1;
  const offers = ctx.funnelDiagnosis?.offers90d ?? 0;
  const totalApps = ctx.funnelDiagnosis?.totalApps90d ?? 1800;

  return text
    .replace(/\[Target Role\]|\[Role\]/gi, role)
    .replace(/\[YOE\]/gi, yoe)
    .replace(/\[Top Missing Skills\]/gi, missing)
    .replace(/\[Unverified Skills\]/gi, unverified)
    .replace(/\[Calls 90d\]/gi, String(calls))
    .replace(/\[Apps 90d\]/gi, String(totalApps));
}

/**
 * Matches candidate answers, resume signals, and funnel metrics to situational playbook items (SIT-01 to SIT-30).
 */
function matchCandidateSituations({
  targetRole = '',
  experienceYears = 0,
  answers = {},
  funnelDiagnosis = {},
  roleBenchmark = {},
  keywordAlignment = {},
  missingSkills = [],
  skillsOnlyUnverified = [],
  verifiedSkills = [],
  linkedinSignals = {},
  signals = {},
  resumeJson = {}
} = {}) {
  const matched = [];
  const ans = answers || {};
  const fun = funnelDiagnosis || {};
  
  // Extract canonical normalized fields
  const workAuth = String(ans.workAuth || ans.visaStatus || ans.work_authorization || ans.visa || '').toLowerCase();
  const rawRole = String(targetRole || ans.targetRole || '').trim();
  const yoe = Number(experienceYears ?? ans.experienceYears ?? 0);
  
  const totalApps = Number(fun.totalApps90d ?? ans.totalApps90d ?? ans.applicationsSubmitted ?? ans.volume ?? 0);
  const calls = Number(fun.calls90d ?? ans.calls90d ?? ans.screeningCalls ?? ans.calls ?? 0);
  const tech = Number(fun.techRounds90d ?? ans.techRounds90d ?? ans.technicalInterviews ?? ans.tech ?? 0);
  const finalRounds = Number(fun.finalRounds90d ?? ans.finalRounds90d ?? ans.finalRounds ?? 0);
  const offers = Number(fun.offers90d ?? ans.offers90d ?? ans.offersReceived ?? ans.offers ?? 0);
  const easyApplyPct = Number(fun.easyApplyPct ?? ans.easyApplyPct ?? 0);
  
  const extHelp = String(ans.externalHelp || ans.external_help || ans.recruiter_type || '').toLowerCase();
  const outreachWk = Number(ans.outreachWeekly ?? ans.outreachCount ?? ans.dmsPerWeek ?? 0);
  const outreachType = String(ans.outreachType || ans.outreachStrategy || '').toLowerCase();
  const interviewIssue = String(ans.interviewFriction || ans.interviewStruggle || ans.interview_challenge || '').toLowerCase();
  const pastFixes = String(ans.pastFixes || ans.pastModifications || '').toLowerCase();
  const channels = String(ans.jobChannels || ans.jobBoards || '').toLowerCase();

  // Helper to add a matched situation with interpolation
  const addMatch = (sitId, customReason = '') => {
    const base = PLAYBOOK_SITUATIONS.find(s => s.id === sitId);
    if (!base) return;
    if (matched.some(m => m.id === sitId)) return; // no duplicates

    const ctx = {
      targetRole: rawRole,
      experienceYears: yoe,
      funnelDiagnosis: fun,
      missingSkills,
      skillsOnlyUnverified,
      verifiedSkills
    };

    matched.push({
      id: base.id,
      area: base.area,
      trigger: base.trigger,
      phase: base.phase,
      customReason: customReason || base.trigger,
      diagnosis: interpolateCandidateTokens(base.diagnosis, ctx),
      rootCause: interpolateCandidateTokens(base.rootCause, ctx),
      actionableFix: interpolateCandidateTokens(base.actionableFix, ctx),
      exampleScript: interpolateCandidateTokens(base.exampleScript, ctx),
      exitKpi: interpolateCandidateTokens(base.exitKpi, ctx)
    });
  };

  // -------------------------------------------------------------
  // Q1: Work Auth (SIT-01 to SIT-04) - Strictly NO L2 EAD
  // -------------------------------------------------------------
  if (workAuth.includes('opt') || workAuth.includes('f1') || workAuth.includes('stem')) {
    addMatch('SIT-01', 'F1 OPT / STEM OPT: High volume application without explicit STEM eligibility & e-Verify filters.');
  } else if (workAuth.includes('h1b') || workAuth.includes('h-1b')) {
    addMatch('SIT-02', 'H1B Visa: Subject to employer transfer scrutiny; needs upfront cap-exempt or transfer pitch.');
  } else if (workAuth.includes('h4') || workAuth.includes('j2') || (workAuth.includes('ead') && !workAuth.includes('opt'))) {
    addMatch('SIT-03', 'H4 EAD / J2 EAD: Work authorization without sponsorship requirement must be stated prominently.');
  } else if (workAuth.includes('citizen') || workAuth.includes('green card') || workAuth.includes('usc') || workAuth.includes('pr')) {
    addMatch('SIT-04', 'US Citizen / Green Card: Domestic candidate with no sponsorship friction but facing ATS or market hurdles.');
  }

  // -------------------------------------------------------------
  // Q2: Target Role & Experience (SIT-05 to SIT-07)
  // -------------------------------------------------------------
  if (rawRole.includes('/') || rawRole.includes(' and ') || rawRole.includes('&') || rawRole.length > 32) {
    addMatch('SIT-05', 'Hybrid or multi-hyphenate role title confusing recruiter ATS scoring.');
  }

  if (skillsOnlyUnverified.length >= 3 || (keywordAlignment?.skillsOnlyCount && keywordAlignment.skillsOnlyCount >= 3)) {
    addMatch('SIT-06', 'High-priority core tools listed only in the skills list without proof in work experience bullets.');
  }

  if (yoe >= 6 || roleBenchmark?.yoeBucket === '6-8' || roleBenchmark?.yoeBucket === '8+') {
    addMatch('SIT-07', 'Senior level experience (6+ YOE) requiring explicit architectural ownership and business ROI.');
  }

  // -------------------------------------------------------------
  // Q3-Q5: Volume, Match % & Channels (SIT-09 to SIT-12)
  // -------------------------------------------------------------
  if (totalApps > 0 && totalApps < 1500) {
    addMatch('SIT-09', `Application volume (${totalApps} apps) is below the 90-day threshold (1,500+) for statistical callback velocity.`);
  }

  if (ans.matchPreference === 'broad' || ans.sprayAndPray === true || (keywordAlignment?.matchRate && keywordAlignment.matchRate < 45)) {
    addMatch('SIT-10', 'Low keyword match (<45%) or generic blast across divergent sub-disciplines.');
  }

  if (easyApplyPct >= 50 || ans.applicationMethod === 'easy_apply' || channels.includes('easy apply')) {
    addMatch('SIT-11', `High Easy Apply reliance (${Math.round(easyApplyPct)}%): Easy Apply has an 8-12x lower callback rate than Direct ATS.`);
  }

  if (channels.includes('dice') || channels.includes('monster') || (channels.includes('indeed') && !channels.includes('direct') && !channels.includes('linkedin'))) {
    addMatch('SIT-12', 'Relying predominantly on scraped legacy job boards with high ghost listing rates.');
  }

  // -------------------------------------------------------------
  // Q6: External Help / Sourcing Model (SIT-13 to SIT-15)
  // -------------------------------------------------------------
  if (extHelp.includes('c2c') || extHelp.includes('bench') || extHelp.includes('marketing consultancy')) {
    addMatch('SIT-13', 'C2C bench marketing agency submitting generic templated profiles with third-party margins.');
  } else if (extHelp.includes('solo') || extHelp.includes('none') || extHelp.includes('myself') || extHelp.includes('on my own')) {
    addMatch('SIT-14', '100% solo search without referral automation or recruiter peer review.');
  } else if (extHelp.includes('staffing') || extHelp.includes('agency') || extHelp.includes('w2 staffing')) {
    addMatch('SIT-15', 'Relying passively on staffing agency recruiters rather than proactive hiring manager outreach.');
  }

  // -------------------------------------------------------------
  // Q7: Outreach (SIT-16, SIT-17)
  // -------------------------------------------------------------
  if (outreachWk < 6 || ans.outreachVolume === 'low' || ans.outreachActive === false) {
    addMatch('SIT-16', 'Minimal direct hiring manager / alumni outreach (< 6 messages/week).');
  }

  if (outreachType.includes('generic') || ans.outreachTemplated === true) {
    addMatch('SIT-17', "Sending generic 'Please refer me' messages without a specific 2-line value thesis.");
  }

  // -------------------------------------------------------------
  // Q8-Q9: 90-Day Funnel Phase Diagnosis (SIT-18 to SIT-21)
  // -------------------------------------------------------------
  const phase = fun.phase || '';
  if (phase === 'Phase 1' || (totalApps >= 1000 && calls < 36)) {
    addMatch('SIT-18', `Phase 1 Bottleneck: ${totalApps} applications generated only ${calls} calls (Target: 36 calls). ATS parse or keyword deficit.`);
  } else if (phase === 'Phase 2' || (calls >= 36 && tech < 16)) {
    addMatch('SIT-19', `Phase 2 Bottleneck: ${calls} screening calls converted to only ${tech} technical rounds (Target: 16 tech rounds). Screening story or pitch gap.`);
  } else if (phase === 'Phase 3' || (tech >= 16 && finalRounds < 6)) {
    addMatch('SIT-20', `Phase 3 Bottleneck: ${tech} technical rounds converted to only ${finalRounds} final rounds (Target: 6 final rounds). Live coding/architecture gap.`);
  } else if (phase === 'Phase 4' || (finalRounds >= 6 && offers === 0)) {
    addMatch('SIT-21', `Phase 4 Bottleneck: ${finalRounds} final loops reached with 0 offers. Executive presence, behavioral depth, or salary negotiation friction.`);
  }

  // -------------------------------------------------------------
  // Q10: Interview Friction (SIT-22 to SIT-25)
  // -------------------------------------------------------------
  if (interviewIssue.includes('intro') || interviewIssue.includes('tell me about') || interviewIssue.includes('pitch')) {
    addMatch('SIT-22', "Struggling to deliver a tight 60-90 second technical elevator pitch on 'Tell me about yourself'.");
  }
  if (interviewIssue.includes('coding') || interviewIssue.includes('sql') || interviewIssue.includes('technical') || interviewIssue.includes('leetcode')) {
    addMatch('SIT-23', 'Stalling on live algorithmic coding, schema design, or timed SQL whiteboard challenges.');
  }
  if (interviewIssue.includes('behavioral') || interviewIssue.includes('star') || interviewIssue.includes('leadership')) {
    addMatch('SIT-24', 'Behavioral answers rely too much on "we" instead of explicit individual ownership ("I architected / I resolved").');
  }
  if (interviewIssue.includes('salary') || interviewIssue.includes('comp') || interviewIssue.includes('rate')) {
    addMatch('SIT-25', 'Prematurely boxing in compensation range during early recruiter screening calls.');
  }

  // -------------------------------------------------------------
  // Q11-Q12: Past Fixes & Profile Signals (SIT-26 to SIT-30)
  // -------------------------------------------------------------
  if (pastFixes.includes('template') || pastFixes.includes('canva') || pastFixes.includes('ai writer')) {
    addMatch('SIT-26', 'Multi-column or visual template causing ATS parser text-scrambling or dropped sections.');
  }
  if (linkedinSignals?.score != null && linkedinSignals.score < 60) {
    addMatch('SIT-27', 'LinkedIn profile missing primary recruiter keyword indexing in Headline and About section.');
  }
  if (interviewIssue.includes('oa') || interviewIssue.includes('hackerrank') || ans.passedOaNoInterview === true) {
    addMatch('SIT-28', 'Cleared automated Online Assessment (100% test cases) but rejected prior to technical interview due to resume-gate.');
  }
  if (ans.hasCareerGap === true || ans.careerGapMonths >= 6 || resumeJson?.hasCareerGap === true) {
    addMatch('SIT-29', 'Employment gap (> 6 months) without an active technical positioning bridge (open source/freelance).');
  }
  if (ans.applicationTiming === 'anytime' || ans.appliesToOldJobs === true || channels.includes('stale')) {
    addMatch('SIT-30', 'Applying to job postings older than 7 days where recruiter queues already exceed 200 applicants.');
  }

  // Fallback guarantee: if fewer than 2 matched, attach relevant defaults
  if (matched.length === 0) {
    addMatch('SIT-06');
    addMatch('SIT-18');
  }

  return matched;
}

/**
 * Builds 3 concrete, non-generic steps (20-35 words each) for each day of the 7-day sprint.
 */
function buildThreeStepsForDay(phaseKey, dayIdx, domain, yoeTier, isVisa, highEasyApply, ctx = {}) {
  const role = ctx.targetRole || 'Software Engineer';
  const cleanRole = role.replace(/[^a-zA-Z0-9 ]/g, ' ').trim();
  const topTool = domain.primaryTools[0] || 'Core Stack';
  const secondTool = domain.primaryTools[1] || 'Cloud Architecture';
  const missingText = (ctx.missingSkills && ctx.missingSkills.length > 0)
    ? ctx.missingSkills.slice(0, 3).join(', ')
    : `${topTool}, ${secondTool}`;

  if (phaseKey === 'Phase 1') {
    switch (dayIdx) {
      case 0: // Day 1
        return [
          `Audit current resume against top 10 target ${cleanRole} job descriptions to isolate critical missing keywords like ${missingText} from work experience bullets.`,
          `Strip out all multi-column text tables, visual rating bars, and graphics, converting the document into a strict single-column ATS layout.`,
          `Run the updated document through automated plain-text parsers to confirm job titles, company names, and dates extract with 100% accuracy.`
        ];
      case 1: // Day 2
        return [
          `Rewrite top 5 achievement bullets using Google XYZ syntax (Accomplished [X], measured by [Y], by doing [Z]) with verified production numbers.`,
          `Embed concrete domain metrics like ${domain.metricExample} into your most recent role to prove quantifiable business impact and scale.`,
          `Replace passive task descriptions like "worked on" or "responsible for" with strong active engineering verbs like "architected", "deployed", or "automated".`
        ];
      case 2: // Day 3
        return [
          `Review the skills section and identify any tools listed without supporting evidence in work history, prioritizing ${missingText} for bullet inclusion.`,
          `Weave secondary technical competencies like ${domain.secondaryTools} directly into existing project bullets rather than leaving them isolated in keyword lists.`,
          `Ensure every primary technology keyword appears at least 2 to 3 times across summary, experience, and projects for ATS frequency weighting.`
        ];
      case 3: // Day 4
        return [
          `Update your LinkedIn headline to a searchable format (${cleanRole} | ${topTool} | ${secondTool}) to boost recruiter search rankings.`,
          `Write a 3-paragraph About summary highlighting your total years of experience, core technical stack, and measurable career outcomes.`,
          `Pin 2 featured case studies or architecture teardowns to your LinkedIn profile with public repository or dashboard walkthrough links.`
        ];
      case 4: // Day 5
        return [
          `Build a target company tracker of 30 actively hiring organizations in your domain using LinkedIn Search, Apollo, and ${isVisa ? 'USCIS E-Verify databases' : 'industry job trackers'}.`,
          `Identify 2 hiring managers, engineering directors, or lead recruiters per target company and record their verified profile URLs and open req IDs.`,
          `Filter out all third-party staffing agencies and dead job board postings to focus exclusively on direct corporate engineering teams.`
        ];
      case 5: // Day 6
        return [
          highEasyApply
            ? `Stop submitting quick one-click Easy Apply applications completely and redirect 70% of your weekly application volume to direct corporate ATS portals.`
            : `Submit 10 customized applications directly via company ATS portals within 24 hours of job postings going live.`,
          `Send 5 personalized 50-word direct messages to hiring managers referencing the specific job requisition ID and your core domain expertise.`,
          `Include a crisp 2-line value proposition demonstrating how your hands-on background in ${topTool} directly solves their open engineering challenges.`
        ];
      case 6: // Day 7
        return [
          `Calculate your weekly application conversion numbers to measure callback velocity from direct corporate ATS submissions versus general job boards.`,
          `Send polite 5-day follow-up messages to recruiters and engineering managers who reviewed your profile or opened your initial outreach.`,
          `Calibrate next week's application target by prioritizing top-performing industry sectors and refining custom outreach subject lines.`
        ];
      default:
        return [
          `Review ATS keyword alignment for ${cleanRole} to ensure all top job description skills appear in work history.`,
          `Submit 10 targeted applications directly through verified company career portals.`,
          `Send 5 personalized networking messages to relevant engineering managers.`
        ];
    }
  } else if (phaseKey === 'Phase 2') {
    switch (dayIdx) {
      case 0: // Day 1
        return [
          `Draft a structured 60-second verbal elevator pitch answering "tell me about yourself", focused on ${cleanRole} positioning and production scope.`,
          `Record yourself delivering the pitch out loud and trim all filler phrases, keeping the total spoken length strictly under 85 words.`,
          `Highlight your primary technical project (${domain.projectExample}) as the central proof point of your engineering capability.`
        ];
      case 1: // Day 2
        return [
          `Benchmark market compensation bands on Levels.fyi and Blind for ${cleanRole} at your experience level to establish firm salary guardrails.`,
          `Script a neutral compensation answer for initial recruiter screening calls: "I am targeting competitive market rates for senior roles, currently $X–$Y base."`,
          `Rehearse deflecting early compensation anchors so you maintain full bargaining room for later final round negotiations.`
        ];
      case 2: // Day 3
        return [
          `Write 5 structured STAR (Situation, Task, Action, Result) stories focusing on difficult production bugs, outages, and cross-functional trade-offs.`,
          `Shift all story narratives from team-level "we" statements to explicit individual actions ("I diagnosed the bottleneck", "I rewrote the query").`,
          `Ensure every STAR story concludes with a concrete business outcome, such as ${domain.metricExample}.`
        ];
      case 3: // Day 4
        return [
          `Map out the top 10 standard recruiter screening questions and draft bulleted answer talking points for each.`,
          `Practice crisp answers for "why are you looking to leave your current role" emphasizing growth and technical scope rather than frustration.`,
          `Conduct a recorded 15-minute mock screening session with a peer or mentor to calibrate pacing, tone, and technical clarity.`
        ];
      case 4: // Day 5
        return [
          `Prepare a 1-page technical architecture diagram of your flagship project showing data flow, component boundaries, and storage choices.`,
          `Prepare 3 specific trade-off justifications explaining why you chose ${topTool} over alternative frameworks or database engines.`,
          `Rehearse walking through the architectural diagram in 3 minutes without getting bogged down in low-level syntax.`
        ];
      case 5: // Day 6
        return [
          `Complete 2 practice screening calls or live mock interviews focusing on active listening and concise 90-second answers.`,
          `Prepare 3 insightful questions to ask the interviewer regarding team technical debt, release cadence, and engineering roadmap priorities.`,
          `Send a same-day follow-up email after every screening conversation reiterating your excitement and referencing a specific technical discussion point.`
        ];
      case 6: // Day 7
        return [
          `Review screen-to-technical round conversion rates from this week's calls to identify any specific drop-off questions or friction points.`,
          `Refine your verbal pitch and STAR story bank based on real feedback received during live recruiter conversations.`,
          `Set up next week's interview calendar and lock in dedicated preparation blocks for upcoming technical assessment rounds.`
        ];
      default:
        return [
          `Rehearse your 60-second technical elevator pitch highlighting key accomplishments in ${cleanRole}.`,
          `Practice answering 5 behavioral STAR questions focusing on individual ownership and business impact.`,
          `Review market compensation benchmarks to prepare for recruiter phone screen salary questions.`
        ];
    }
  } else if (phaseKey === 'Phase 3') {
    switch (dayIdx) {
      case 0: // Day 1
        return [
          `Practice thinking out loud while solving live problems: ${domain.interviewFocus}.`,
          `Set a strict 20-minute timer and solve a medium-difficulty problem without consulting documentation or autocomplete.`,
          `Write out test cases covering edge cases (null inputs, empty arrays, scale boundaries) before starting actual implementation.`
        ];
      case 1: // Day 2
        return [
          `Create a 1-page system architecture blueprint covering load balancing, caching layers, database indexing, and message queues.`,
          `Document trade-offs between SQL versus NoSQL storage for high-concurrency read-heavy versus write-heavy workloads.`,
          `Rehearse explaining distributed failure scenarios, such as network partitions, cache stampedes, and database failover.`
        ];
      case 2: // Day 3
        return [
          `Drill 3 timed problem-solving exercises focusing on clean modular structure, descriptive variable naming, and optimal time complexity.`,
          `Analyze the Big-O time and space complexity for each solution and explain potential optimization paths out loud.`,
          `Refactor the code into production-grade modular functions with clear input contracts and error handling.`
        ];
      case 3: // Day 4
        return [
          `Conduct a 45-minute live technical mock interview with a senior peer focusing on system trade-offs and code modularity.`,
          `Gather detailed feedback on communication pacing, edge-case coverage, and how well you handled ambiguous requirements.`,
          `Review recording to eliminate verbal crutches and improve structured step-by-step reasoning.`
        ];
      case 4: // Day 5
        return [
          `Deep-dive into domain-specific system patterns: distributed caching with Redis, event streaming with Kafka, or data pipelines with dbt.`,
          `Prepare talking points on how you monitored production services using Prometheus, Datadog, or CloudWatch metrics.`,
          `Draft a concise summary of a major production outage you resolved, detailing root cause analysis and permanent remediation.`
        ];
      case 5: // Day 6
        return [
          `Rehearse your flagship project walkthrough (${domain.projectExample}), focusing on engineering challenges and scale limits.`,
          `Prepare answers for deep technical probes regarding memory management, concurrency control, and API rate limiting.`,
          `Document 3 architectural mistakes made during early iterations and how you redesigned the system for better resilience.`
        ];
      case 6: // Day 7
        return [
          `Evaluate technical interview pass rates and isolate areas where code explanation or system design questions felt unpolished.`,
          `Update your personal technical interview cheat sheet with recurring algorithmic patterns and system design formulas.`,
          `Plan next week's study schedule targeting your weakest technical domain competencies.`
        ];
      default:
        return [
          `Solve 2 timed algorithmic or domain problem sets while verbalizing reasoning out loud.`,
          `Review distributed system design fundamentals including caching, sharding, and message queues.`,
          `Conduct a peer mock technical interview and address communication gaps.`
        ];
    }
  } else {
    // Phase 4
    switch (dayIdx) {
      case 0: // Day 1
        return [
          `Research executive interviewers (VPs, Directors, Chief Architects) on LinkedIn and read their recent publications or company blog posts.`,
          `Align your personal value thesis with the department's top business goals, such as revenue growth, cost reduction, or platform modernization.`,
          `Draft 5 high-level strategic questions tailored to senior leadership regarding business vision and product strategy.`
        ];
      case 1: // Day 2
        return [
          `Structure 5 advanced executive behavioral stories demonstrating cross-team conflict resolution, mentoring, and architectural leadership.`,
          `Frame all achievements around business return on investment, operational efficiency gains, and executive stakeholder buy-in.`,
          `Rehearse responding to difficult situational questions, such as managing scope creep or handling missed project deadlines.`
        ];
      case 2: // Day 3
        return [
          `Compile a detailed total compensation target sheet with base salary, signing bonus, equity grants, and vesting schedules.`,
          `Prepare counter-offer scripts using competing interview timelines and market compensation data from Levels.fyi.`,
          `Practice stating your compensation requirements confidently without premature concessions or nervous filler words.`
        ];
      case 3: // Day 4
        return [
          `Draft a comprehensive 30-60-90 day onboarding impact plan outlining quick wins, stakeholder mapping, and technical delivery goals.`,
          `Review the plan to ensure it addresses key team pain points identified during earlier technical interview rounds.`,
          `Format the onboarding document into a clean 1-page executive summary ready to share during final round interviews.`
        ];
      case 4: // Day 5
        return [
          `Conduct an executive presence rehearsal with an experienced leader focusing on posture, concise storytelling, and executive cadence.`,
          `Practice answering open-ended culture questions ("why our company?", "what is your leadership philosophy?") with authentic examples.`,
          `Prepare clear explanations for any career transitions, employment gaps, or short tenures on your resume.`
        ];
      case 5: // Day 6
        return [
          `Reach out to 3 professional references (former managers and lead engineers) to brief them on your target role and key talking points.`,
          `Provide each reference with a 1-page cheat sheet summarizing the projects and achievements you highlighted during interviews.`,
          `Confirm their contact details, preferred reach-out times, and availability for upcoming background checks.`
        ];
      case 6: // Day 7
        return [
          `Review final round feedback, evaluate formal offer letters against market baselines, and plan negotiation conversations.`,
          `Execute scripted negotiation points for base salary and equity adjustments with the lead recruiter.`,
          `Finalize employment agreement details, signing timelines, and formal onboarding start dates.`
        ];
      default:
        return [
          `Prepare executive STAR stories highlighting leadership, cross-functional collaboration, and business ROI.`,
          `Benchmark total compensation packages and prepare scripted negotiation talking points.`,
          `Brief 3 professional references on target role requirements and key achievements.`
        ];
    }
  }
}

/**
 * Builds Top 3 Prioritized Actions with 3 distinct, tailored bullet points per card.
 */
function buildDynamicPriorityActions({
  phaseKey = 'Phase 1',
  domain = {},
  yoeTier = '3-5',
  isVisa = false,
  highEasyApply = false,
  targetRole = 'Software Engineer',
  missingSkills = [],
  verifiedSkills = [],
  ctx = {}
}) {
  const cleanRole = targetRole.replace(/[^a-zA-Z0-9 ]/g, ' ').trim();
  const topTool = domain.primaryTools?.[0] || 'Core Stack';
  const secondTool = domain.primaryTools?.[1] || 'Cloud Services';
  const missingText = (missingSkills && missingSkills.length > 0)
    ? missingSkills.slice(0, 3).join(', ')
    : `${topTool}, ${secondTool}`;

  if (phaseKey === 'Phase 1') {
    return [
      {
        title: `Quantify Top 5 Resume Bullets with ${domain.label} Metric Proof`,
        category: 'Resume Achievement Calibration',
        whyItMatters: 'Recruiters scan applications in under 10 seconds. Achievement bullets lacking quantified scale and business ROI trigger immediate automated screening drops.',
        whatToDo: `Rewrite your top 5 work experience bullets using Google XYZ syntax (Accomplished [X], measured by [Y], by doing [Z]) with verified production numbers and ${topTool} proof.`,
        steps: [
          `Rewrite your 5 most recent work experience bullets using the Google XYZ formula: Accomplished [X], measured by [Y], by doing [Z].`,
          `Embed verifiable domain proof such as ${domain.metricExample} to substantiate your technical claims with concrete scale.`,
          `Remove passive phrases like "worked on" or "responsible for" and replace them with strong active engineering verbs like "architected", "deployed", or "automated".`
        ],
        resourceTool: 'Crafture XYZ Achievement Formatter',
        duration: '2–3 hours',
        successMetric: '100% of top role bullets contain verified hard numbers ($ or %)',
        roiScore: 95
      },
      {
        title: highEasyApply
          ? 'Halt Easy Apply Blasts & Switch to Direct ATS Portals'
          : 'Direct Company ATS Sourcing & Hiring Manager Outreach',
        category: 'Application Channel Optimization',
        whyItMatters: highEasyApply
          ? 'Easy Apply boards produce an 8-12x lower callback rate than direct portals, drowning your profile in queues of 400+ generic applicants.'
          : 'Applying within 24 hours directly through company career portals coupled with targeted hiring manager outreach yields 4x higher callback rates.',
        whatToDo: highEasyApply
          ? 'Shift at least 70% of outbound job search volume from one-click job boards to direct company ATS career portals and targeted manager DMs.'
          : 'Identify 30 target company career portals and submit tailored applications within 24 hours of job postings going live.',
        steps: [
          highEasyApply
            ? `Stop using 1-click Easy Apply completely and redirect 70% of outbound volume to direct corporate ATS portals.`
            : `Submit all applications directly through corporate ATS portals (Workday, Greenhouse, Lever) within 24 hours of posting.`,
          `Build a list of 25 engineering managers and recruiters at target firms using LinkedIn boolean searches and Apollo.`,
          `Send 5 concise, 50-word direct messages weekly to hiring leads referencing the specific job requisition ID and your core domain expertise.`
        ],
        resourceTool: 'Target Portal Tracker & InMail Framework',
        duration: '45 mins / day',
        successMetric: 'Direct portal submission rate >= 70% with 5+ manager DMs sent weekly',
        roiScore: 90
      },
      {
        title: `ATS Keyword Alignment & Single-Column Layout Overhaul`,
        category: 'ATS Parse & Indexing Safety',
        whyItMatters: 'Multi-column formatting, text boxes, and missing keywords cause automated ATS parsers to misread dates, job titles, and essential tools.',
        whatToDo: `Convert resume to a clean single-column format and integrate missing market skills (${missingText}) directly into work experience descriptions.`,
        steps: [
          `Strip all multi-column text tables, visual rating bars, and graphics, converting the document into a strict single-column ATS layout.`,
          `Weave high-frequency market keywords like ${missingText} directly into project descriptions rather than leaving them isolated in skills lists.`,
          `Validate your plain-text ATS parse to ensure all dates, job titles, and core technical competencies extract cleanly with zero errors.`
        ],
        resourceTool: 'Crafture Single-Column ATS Calibrator',
        duration: '1–2 hours',
        successMetric: 'ATS extraction rate 100% with target keyword match score >= 75%',
        roiScore: 85
      }
    ];
  } else if (phaseKey === 'Phase 2') {
    return [
      {
        title: `Master the 60-Second Technical Pitch for ${cleanRole}`,
        category: 'Phone Screen Mastery',
        whyItMatters: 'Initial recruiter phone screens decide whether you advance in the first 90 seconds. Rambling or vague answers cause silent disqualification.',
        whatToDo: `Craft and rehearse a tight 60-second verbal elevator pitch emphasizing your target role positioning, ${topTool} mastery, and production scale.`,
        steps: [
          `Draft a concise 60-second verbal pitch answering "tell me about yourself", focused on your ${cleanRole} specialization and technical scale.`,
          `Record and rehearse the pitch out loud to trim verbal filler phrases, keeping the total spoken length strictly under 85 words.`,
          `Anchor the story around a flagship accomplishment (${domain.projectExample}) to immediately establish credible technical depth.`
        ],
        resourceTool: '60-Second Verbal Pitch Simulator',
        duration: '1–2 hours',
        successMetric: 'Phone screen advance rate to technical round >= 75%',
        roiScore: 95
      },
      {
        title: 'Recruiter Phone Gate Rubric & Comp Band Guardrails',
        category: 'Screening Gate Strategy',
        whyItMatters: 'Prematurely disclosing compensation requirements or giving vague answers on work authorization or relocation causes early screening drop-offs.',
        whatToDo: 'Prepare standard scripted answers for compensation, relocation, and role expectations using Levels.fyi market data.',
        steps: [
          `Benchmark market compensation bands on Levels.fyi and Blind for ${cleanRole} at your experience level to establish firm salary guardrails.`,
          `Script a neutral compensation answer for initial recruiter screening calls: "I am targeting competitive market rates for senior roles, currently $X–$Y base."`,
          `Prepare clear, structured responses for transition reasons, target start dates, and specific company interest.`
        ],
        resourceTool: 'Levels.fyi Market Comp Matrix',
        duration: '1 hour',
        successMetric: 'Zero disqualifications due to premature compensation anchoring',
        roiScore: 90
      },
      {
        title: 'Behavioral STAR Story Bank with Individual Ownership',
        category: 'Interview Communication',
        whyItMatters: 'Recruiters and hiring managers drop candidates who speak in generic team-level "we" statements instead of explaining individual ownership.',
        whatToDo: 'Draft 5 structured STAR stories detailing personal architecture ownership, difficult production trade-offs, and measurable outcomes.',
        steps: [
          `Write 5 structured STAR (Situation, Task, Action, Result) stories focusing on difficult production bugs, outages, and cross-functional trade-offs.`,
          `Shift all story narratives from team-level "we" statements to explicit individual actions ("I diagnosed the bottleneck", "I rewrote the query").`,
          `Ensure every STAR story concludes with a concrete business outcome, such as ${domain.metricExample}.`
        ],
        resourceTool: 'STAR Story Architecture Matrix',
        duration: '2–3 hours',
        successMetric: '5 polished STAR stories ready with verifiable individual impact',
        roiScore: 85
      }
    ];
  } else if (phaseKey === 'Phase 3') {
    return [
      {
        title: `Live Technical Problem-Solving & Verbalization Mastery`,
        category: 'Live Technical Execution',
        whyItMatters: 'Technical interviewers evaluate thought process, modular code design, and trade-off verbalization more than memorized solutions.',
        whatToDo: `Practice solving live technical challenges out loud: ${domain.interviewFocus}.`,
        steps: [
          `Practice thinking out loud while solving live technical problems: ${domain.interviewFocus}.`,
          `Set a strict 20-minute timer and solve practical domain problem sets without consulting documentation or autocomplete.`,
          `Write out test cases covering edge cases (null inputs, empty collections, scale boundaries) before starting actual implementation.`
        ],
        resourceTool: 'Technical Problem-Solving Framework',
        duration: '1 hour / day',
        successMetric: 'Technical round pass rate >= 65%',
        roiScore: 95
      },
      {
        title: 'System Architecture Blueprint & Trade-Off Defense',
        category: 'System Design Deep Dive',
        whyItMatters: 'Senior technical rounds probe failure modes, scalability bottlenecks, caching strategies, and data consistency trade-offs.',
        whatToDo: `Create a 1-page system architecture diagram of your primary project (${domain.projectExample}) detailing distributed design decisions.`,
        steps: [
          `Create a 1-page system architecture blueprint covering load balancing, caching layers, database indexing, and message queues.`,
          `Document trade-offs between SQL versus NoSQL storage for high-concurrency read-heavy versus write-heavy workloads.`,
          `Rehearse explaining distributed failure scenarios, such as network partitions, cache stampedes, and database failover.`
        ],
        resourceTool: '1-Page System Architecture Canvas',
        duration: '3–4 hours',
        successMetric: 'Clear pass signal on system design and architectural defense rounds',
        roiScore: 90
      },
      {
        title: 'Timed Domain Coding Challenges & Clean Code Standards',
        category: 'Code Quality & Modularity',
        whyItMatters: 'Writing messy, monolithic code without modular functions or error handling raises red flags for engineering hiring panels.',
        whatToDo: 'Complete 10 timed coding assessments emphasizing clean architecture, modular helper functions, and Big-O efficiency analysis.',
        steps: [
          `Drill 3 timed problem-solving exercises focusing on clean modular structure, descriptive variable naming, and optimal time complexity.`,
          `Analyze the Big-O time and space complexity for each solution and explain potential optimization paths out loud.`,
          `Refactor code into production-grade modular functions with clear input contracts and exception handling.`
        ],
        resourceTool: 'Production Code Style & Algorithmic Rubric',
        duration: '45 mins / day',
        successMetric: 'Production-ready code delivered within timed interview windows',
        roiScore: 85
      }
    ];
  } else {
    // Phase 4
    return [
      {
        title: 'Executive Presence & VP Stakeholder Alignment',
        category: 'Executive Final Round',
        whyItMatters: 'Final rounds with engineering directors and VPs assess culture fit, strategic vision, technical leadership, and communication poise.',
        whatToDo: 'Prepare executive-level responses linking technical solutions to business ROI, team mentoring, and product roadmap priorities.',
        steps: [
          `Research executive interviewers on LinkedIn and understand department-level strategic priorities before your final round loop.`,
          `Frame all technical project explanations around business ROI, revenue enablement, and operational cost savings.`,
          `Prepare 5 insightful strategic questions to ask executive interviewers regarding engineering vision and organizational scale.`
        ],
        resourceTool: 'Executive Leadership Debrief Guide',
        duration: '2 hours',
        successMetric: 'Unanimous hire recommendation in final round debrief',
        roiScore: 95
      },
      {
        title: 'Multi-Offer Timing & Total Comp Negotiation Scripting',
        category: 'Offer Negotiation',
        whyItMatters: 'Accepting initial offer numbers without counter-offering leaves $15k–$40k in base salary and equity on the table.',
        whatToDo: 'Benchmark total compensation packages on Levels.fyi and rehearse scripted counter-offer negotiations with the lead recruiter.',
        steps: [
          `Compile a detailed total compensation target sheet with base salary, signing bonus, equity grants, and vesting schedules.`,
          `Prepare counter-offer scripts using competing interview timelines and market compensation data from Levels.fyi.`,
          `Practice stating your compensation requirements confidently without premature concessions or nervous filler words.`
        ],
        resourceTool: 'Levels.fyi Negotiation Playbook',
        duration: '1–2 hours',
        successMetric: 'Base salary or equity lift of 10%–20% above initial written offer',
        roiScore: 90
      },
      {
        title: 'Reference Advocate Priming & Day-1 Onboarding Blueprint',
        category: 'Closing & Onboarding',
        whyItMatters: 'Unprepared references or sluggish background check clearances can delay or derail offer confirmation.',
        whatToDo: 'Brief 3 senior references on key projects discussed during interviews and draft a 30-day onboarding impact plan.',
        steps: [
          `Reach out to 3 professional references (former managers and lead engineers) to brief them on your target role and key talking points.`,
          `Provide each reference with a 1-page cheat sheet summarizing the projects and achievements you highlighted during interviews.`,
          `Draft a 30-60-90 day onboarding impact plan outlining quick wins, stakeholder mapping, and technical delivery goals.`
        ],
        resourceTool: 'Reference Preparation & 30-Day Impact Plan',
        duration: '1–2 hours',
        successMetric: 'Rapid reference clearance with seamless Day-1 offer confirmation',
        roiScore: 85
      }
    ];
  }
}

/**
 * Builds 3 concrete, non-generic actions (20-35 words each) for each 30-60-90 milestone.
 */
function buildThreeMilestoneActions(period, phaseKey, domain, yoeTier, isVisa, ctx = {}) {
  const role = ctx.targetRole || 'Software Engineer';
  const cleanRole = role.replace(/[^a-zA-Z0-9 ]/g, ' ').trim();
  const topTool = domain.primaryTools[0] || 'Core Stack';
  const secondTool = domain.primaryTools[1] || 'Cloud Architecture';

  if (period === '30 Days') {
    return [
      `Rewrite experience achievements in Google XYZ format highlighting ${topTool}, ${secondTool}, and verified production outcomes.`,
      `Build a target list of 30 actively hiring companies using LinkedIn Search, Apollo, and ${isVisa ? 'USCIS E-Verify databases' : 'industry job trackers'}.`,
      `Submit 15 customized applications weekly directly through company ATS portals rather than generic Easy Apply job boards.`
    ];
  } else if (period === '60 Days') {
    return [
      `Engage 10 engineering managers and internal recruiters weekly using personalized 50-word LinkedIn InMail outreach messages.`,
      `Conduct 5 structured mock interviews focusing on verbalizing reasoning out loud: ${domain.interviewFocus}.`,
      `Prepare a 1-page architecture diagram for your primary project (${domain.projectExample}) detailing database trade-offs and scaling limits.`
    ];
  } else {
    // 90 Days
    return [
      `Execute comprehensive system architecture and behavioral STAR interviews with engineering directors and VPs.`,
      `Benchmark total compensation bands (Base, Bonus, Equity) on Levels.fyi and Blind for ${cleanRole} at your experience level.`,
      `Negotiate starting compensation terms using competing interview timelines and structured recruiter counter-offer scripts.`
    ];
  }
}

/**
 * Builds a deterministic, fully-interpolated action plan based on the 90-day Phase and matched situations.
 * Completely replaces legacy generic fallback action plans.
 *
 * @param {Object} params
 * @returns {Object} Deterministic dynamic action plan
 */
function buildDynamicPlaybookPlan({
  targetRole = 'Software Engineer',
  experienceYears = 0,
  answers = {},
  funnelDiagnosis = {},
  roleBenchmark = {},
  keywordAlignment = {},
  missingSkills = [],
  skillsOnlyUnverified = [],
  verifiedSkills = [],
  linkedinSignals = {},
  signals = {},
  resumeJson = {},
  presentCompany = '',
  bulletAudit = []
} = {}) {
  // 1. Resolve Domain Archetype Stack
  const domain = resolveDomainStack(targetRole, verifiedSkills, missingSkills);
  const yoe = Number(experienceYears ?? answers.experienceYears ?? 0);
  const yoeTier = yoe >= 8 ? '8+' : (yoe >= 6 ? '6-8' : (yoe >= 3 ? '3-5' : '0-2'));

  // 2. Match situations
  const matched = matchCandidateSituations({
    targetRole,
    experienceYears: yoe,
    answers,
    funnelDiagnosis,
    roleBenchmark,
    keywordAlignment,
    missingSkills,
    skillsOnlyUnverified,
    verifiedSkills,
    linkedinSignals,
    signals,
    resumeJson
  });

  // 3. Determine Phase (default to Phase 1)
  const phaseKey = funnelDiagnosis?.phase || 'Phase 1';
  const validPhaseKey = ['Phase 1', 'Phase 2', 'Phase 3', 'Phase 4'].includes(phaseKey) ? phaseKey : 'Phase 1';

  const isVisa = matched.some(m => m.id === 'SIT-01' || m.id === 'SIT-02' || m.id === 'SIT-03');
  const highEasyApply = Boolean(funnelDiagnosis?.easyApplyTrap || matched.some(m => m.id === 'SIT-11'));

  const tokenCtx = {
    targetRole,
    experienceYears: yoe,
    funnelDiagnosis,
    missingSkills,
    skillsOnlyUnverified,
    verifiedSkills
  };

  // 4. Assemble Top 3 Prioritized Actions (with 3 concrete bullet points per card)
  const priorityActions = buildDynamicPriorityActions({
    phaseKey: validPhaseKey,
    domain,
    yoeTier,
    isVisa,
    highEasyApply,
    targetRole,
    missingSkills,
    verifiedSkills,
    ctx: tokenCtx
  });

  // 5. Assemble 7-Day Quick Plan from playbook sprint (with 3 concrete bullet steps per day)
  const rawSprint = PLAYBOOK_SPRINT_STEPS_BY_PHASE[validPhaseKey] || PLAYBOOK_SPRINT_STEPS_BY_PHASE['Phase 1'];

  const sevenDayQuickPlan = rawSprint.map((s, idx) => {
    const steps = buildThreeStepsForDay(validPhaseKey, idx, domain, yoeTier, isVisa, highEasyApply, tokenCtx);
    const primaryAction = interpolateCandidateTokens(s.tasks, tokenCtx);
    const dayDeliverable = interpolateCandidateTokens(s.deliverable, tokenCtx);
    const dayTarget = interpolateCandidateTokens(s.target, tokenCtx);

    // Pick a concrete example script if available for this day/phase
    let exampleScript = '';
    if (validPhaseKey === 'Phase 1' && idx === 5) {
      exampleScript = `Hi [First Name], noticed you lead engineering for [Team] at [Company]. I am a ${targetRole} specializing in ${domain.primaryTools[0]}. Applied directly to Req #[ID]—would love to share how my experience with ${domain.primaryTools[1]} aligns.`;
    } else if (validPhaseKey === 'Phase 2' && idx === 0) {
      exampleScript = `I am a ${targetRole} with ${yoe} years of experience specializing in ${domain.primaryTools.slice(0, 3).join(', ')}. Most recently at [Company], I ${domain.metricExample}. Now targeting senior engineering roles focused on scalable backend systems.`;
    }

    return {
      day: idx + 1,
      tag: s.focus || 'Sprint Execution',
      skillOrChannel: s.focus || 'Sprint Execution',
      title: s.focus || `Day ${idx + 1} Execution`,
      action: primaryAction,
      steps,
      deliverable: dayDeliverable,
      metricTarget: dayTarget,
      quota: dayTarget,
      exampleScript,
      priority: idx < 2 ? 'critical' : (idx < 5 ? 'high' : 'medium')
    };
  });

  // 6. Assemble 30-60-90 Day Milestone Pathway (with at least 3 concrete bullet actions per card)
  const isVisaOpt = matched.some(m => m.id === 'SIT-01' || m.id === 'SIT-02');
  const isConsultancySolo = matched.some(m => m.id === 'SIT-13' || m.id === 'SIT-14');
  const row30 = isVisaOpt ? PLAYBOOK_ROADMAP[1] : (isConsultancySolo ? PLAYBOOK_ROADMAP[2] : PLAYBOOK_ROADMAP[0]);

  const isGapOrDepth = matched.some(m => m.id === 'SIT-29' || m.id === 'SIT-06');
  const isOaStall = matched.some(m => m.id === 'SIT-28');
  const row60 = isOaStall ? PLAYBOOK_ROADMAP[5] : (isGapOrDepth ? PLAYBOOK_ROADMAP[4] : PLAYBOOK_ROADMAP[3]);

  const row90 = validPhaseKey === 'Phase 4' ? PLAYBOOK_ROADMAP[7] : PLAYBOOK_ROADMAP[6];

  const formatMilestone = (row, period, isGoal, active) => {
    const tailoredActions = buildThreeMilestoneActions(period, validPhaseKey, domain, yoeTier, isVisa, tokenCtx);

    return {
      period,
      horizon: row.horizon,
      phaseFocus: row.phaseFocus,
      stage: interpolateCandidateTokens(row.objective, tokenCtx),
      goal: interpolateCandidateTokens(row.objective, tokenCtx),
      actions: tailoredActions,
      plan: interpolateCandidateTokens(row.executionPlan, tokenCtx),
      deliverable: interpolateCandidateTokens(row.volumeMix, tokenCtx),
      volumeMix: interpolateCandidateTokens(row.volumeMix, tokenCtx),
      successSignal: interpolateCandidateTokens(row.milestoneGate, tokenCtx),
      targetGate: interpolateCandidateTokens(row.milestoneGate, tokenCtx),
      active,
      isGoal
    };
  };

  const milestonePathway = [
    formatMilestone(row30, '30 Days', false, validPhaseKey === 'Phase 1' || validPhaseKey === 'Phase 2'),
    formatMilestone(row60, '60 Days', false, validPhaseKey === 'Phase 3'),
    formatMilestone(row90, '90 Days', true, false)
  ];

  // 7. Construct primary recruiter verdict from matched situations
  const topSits = matched.slice(0, 3);
  const diagnosesList = topSits.map(s => `• ${s.area}: ${s.diagnosis}`).join('\n');
  const primaryRootCause = topSits[0]?.rootCause || 'Resume keywords are not indexed in work experience bullets, dropping your application before recruiter review.';
  const primaryFix = topSits[0]?.actionableFix || 'Convert your resume to a 1-column format and add quantified bullet points for your top 5 technical skills.';

  const recruiterVerdict = `Based on your 90-day search metrics and background in ${targetRole} (${yoe} YOE), here is the direct diagnosis:\n\n${diagnosesList}\n\nRoot Cause: ${primaryRootCause}\nImmediate Pivot: ${primaryFix}`;
  const sixSecondRecruiterVerdict = `${topSits[0]?.diagnosis || 'Resume keywords are not indexed in work experience bullets.'} Immediate Pivot: ${primaryFix}`;

  // 8. Build dynamic Boolean Search String for LinkedIn Recruiter / Google X-Ray
  const cleanRole = targetRole.replace(/[^a-zA-Z0-9 ]/g, ' ').trim();
  const topTech = (verifiedSkills.length > 0 ? verifiedSkills : (missingSkills.length > 0 ? missingSkills : domain.primaryTools)).slice(0, 3);
  const techTerms = topTech.map(t => `"${t}"`).join(' AND ');
  const booleanSearchString = `site:linkedin.com/in/ ("${cleanRole}") AND (${techTerms}) AND ("United States" OR "Remote") -intitle:jobs`;

  // 9. Pick the best concrete outreach script from matched situations
  const outreachSit = matched.find(m => m.exampleScript && m.exampleScript.length > 20 && (m.id === 'SIT-17' || m.id === 'SIT-01' || m.id === 'SIT-02' || m.id === 'SIT-07')) || matched[0];
  const coldOutreachScript = outreachSit?.exampleScript || `Hi [First Name], noticed you lead engineering for [Team/Domain] at [Company]. I'm a ${targetRole} specializing in ${topTech.join(', ')}. Recently built [Specific Project] that reduced latency by 35%. I saw your team's opening for ${targetRole} (Req #[ID]) and applied directly—would love 5 minutes to share how my experience aligns.`;

  // 10. Bullet metrics
  let totalBullets = 0;
  let unquantifiedCount = 0;
  if (Array.isArray(bulletAudit) && bulletAudit.length > 0) {
    totalBullets = bulletAudit.length;
    unquantifiedCount = bulletAudit.filter(b => b.hasQuantifier === false || b.needsMetric === true).length;
  } else if (resumeJson) {
    const expList = Array.isArray(resumeJson.experience) ? resumeJson.experience : (Array.isArray(resumeJson.experiences) ? resumeJson.experiences : []);
    for (const exp of expList) {
      const bullets = Array.isArray(exp.bullets) ? exp.bullets : (Array.isArray(exp.bulletPoints) ? exp.bulletPoints : []);
      for (const b of bullets) {
        totalBullets++;
        const text = typeof b === 'string' ? b : (b?.text || b?.bullet || '');
        if (!/\d+%|\$\d+|\d+\+|\b\d+\b/.test(text)) {
          unquantifiedCount++;
        }
      }
    }
  }

  return {
    recruiterVerdict,
    sixSecondRecruiterVerdict,
    priorityActions,
    top_actions: priorityActions,
    sevenDayQuickPlan,
    milestonePathway,
    strategicRoadmap: milestonePathway,
    roadmap: milestonePathway,
    booleanSearchString,
    coldOutreachScript,
    unquantifiedBulletsCount: unquantifiedCount,
    totalBulletsCount: totalBullets,
    missingSkillsPriority: (missingSkills || []).slice(0, 5),
    matchedSituations: matched,
    funnelDiagnosis,
    roleBenchmark,
    domainStack: domain
  };
}

export {
  PLAYBOOK_SITUATIONS,
  PLAYBOOK_SPRINT_STEPS_BY_PHASE,
  PLAYBOOK_ROADMAP,
  resolveDomainStack,
  matchCandidateSituations,
  buildDynamicPriorityActions,
  buildDynamicPlaybookPlan,
  interpolateCandidateTokens
};

export default {
  PLAYBOOK_SITUATIONS,
  PLAYBOOK_SPRINT_STEPS_BY_PHASE,
  PLAYBOOK_ROADMAP,
  resolveDomainStack,
  matchCandidateSituations,
  buildDynamicPriorityActions,
  buildDynamicPlaybookPlan,
  interpolateCandidateTokens
};
"""

js_content = template.replace('__SITUATIONS__', json.dumps(situations, indent=2))
js_content = js_content.replace('__SPRINT__', json.dumps(sprint_by_phase, indent=2))
js_content = js_content.replace('__ROADMAP__', json.dumps(roadmap, indent=2))

with open('backend/utils/situationalPlaybookEngine.js', 'w', encoding='utf-8') as f:
    f.write(js_content)

print("Successfully regenerated backend/utils/situationalPlaybookEngine.js")
print(f"Total situations: {len(situations)}")
print(f"Total sprint phases: {len(sprint_by_phase)}")
print(f"Total roadmap horizons: {len(roadmap)}")
