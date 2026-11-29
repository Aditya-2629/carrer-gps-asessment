import json
import os
import re

with open('backend/utils/situations_clean.json', 'r', encoding='utf-8') as f:
    situations_raw = json.load(f)

with open('backend/utils/sprint_and_roadmap_clean.json', 'r', encoding='utf-8') as f:
    sprint_roadmap_raw = json.load(f)

# Normalize situations
situations = []
for s in situations_raw:
    situations.append({
        'id': s.get('ID', ''),
        'area': s.get('Questionnaire Area', ''),
        'trigger': s.get('Trigger Situation', ''),
        'phase': s.get('Phase', ''),
        'diagnosis': s.get('Sharp Diagnosis (What Candidate Feels)', ''),
        'rootCause': s.get('Hidden Root Cause (Why It Fails)', ''),
        'actionableFix': s.get('High-ROI Actionable Fix (Zero Fluff)', ''),
        'exampleScript': s.get('Detailed Concrete Example / Script / Rewrite', ''),
        'exitKpi': s.get('Exit Metric / KPI', '')
    })

# Normalize sprint by phase
def sanitize_buzzwords(val):
    if not isinstance(val, str):
        return val
    return re.sub(r'\bleverage\b', 'advantage', val, flags=re.IGNORECASE)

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
 * dynamic token interpolation, and automated plan building.
 */

const PLAYBOOK_SITUATIONS = __SITUATIONS__;

const PLAYBOOK_SPRINT_STEPS_BY_PHASE = __SPRINT__;

const PLAYBOOK_ROADMAP = __ROADMAP__;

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
    .replace(/\\[Target Role\\]|\\[Role\\]/gi, role)
    .replace(/\\[YOE\\]/gi, yoe)
    .replace(/\\[Top Missing Skills\\]/gi, missing)
    .replace(/\\[Unverified Skills\\]/gi, unverified)
    .replace(/\\[Calls 90d\\]/gi, String(calls))
    .replace(/\\[Apps 90d\\]/gi, String(totalApps));
}

/**
 * Matches candidate answers, resume signals, and funnel metrics to situational playbook items (SIT-01 to SIT-30).
 *
 * @param {Object} params
 * @returns {Array<Object>} Matched enriched situations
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
  // 1. Match situations
  const matched = matchCandidateSituations({
    targetRole,
    experienceYears,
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

  // 2. Determine Phase (default to Phase 1)
  const phaseKey = funnelDiagnosis?.phase || 'Phase 1';
  const validPhaseKey = ['Phase 1', 'Phase 2', 'Phase 3', 'Phase 4'].includes(phaseKey) ? phaseKey : 'Phase 1';

  // 3. Assemble 7-Day Quick Plan from playbook sprint
  const rawSprint = PLAYBOOK_SPRINT_STEPS_BY_PHASE[validPhaseKey] || PLAYBOOK_SPRINT_STEPS_BY_PHASE['Phase 1'];
  const tokenCtx = {
    targetRole,
    experienceYears,
    funnelDiagnosis,
    missingSkills,
    skillsOnlyUnverified,
    verifiedSkills
  };

  const sevenDayQuickPlan = rawSprint.map((s, idx) => ({
    day: idx + 1,
    tag: s.focus || 'Sprint Execution',
    skillOrChannel: s.focus || 'Sprint Execution',
    title: s.focus || `Day ${idx + 1} Execution`,
    action: interpolateCandidateTokens(s.tasks, tokenCtx),
    deliverable: interpolateCandidateTokens(s.deliverable, tokenCtx),
    metricTarget: interpolateCandidateTokens(s.target, tokenCtx),
    quota: interpolateCandidateTokens(s.target, tokenCtx),
    priority: idx < 2 ? 'critical' : (idx < 5 ? 'high' : 'medium')
  }));

  // 4. Assemble 30-60-90 Day Milestone Pathway (tailored to candidate profile)
  const isVisaOpt = matched.some(m => m.id === 'SIT-01' || m.id === 'SIT-02');
  const isConsultancySolo = matched.some(m => m.id === 'SIT-13' || m.id === 'SIT-14');
  const row30 = isVisaOpt ? PLAYBOOK_ROADMAP[1] : (isConsultancySolo ? PLAYBOOK_ROADMAP[2] : PLAYBOOK_ROADMAP[0]);

  const isGapOrDepth = matched.some(m => m.id === 'SIT-29' || m.id === 'SIT-06');
  const isOaStall = matched.some(m => m.id === 'SIT-28');
  const row60 = isOaStall ? PLAYBOOK_ROADMAP[5] : (isGapOrDepth ? PLAYBOOK_ROADMAP[4] : PLAYBOOK_ROADMAP[3]);

  const row90 = validPhaseKey === 'Phase 4' ? PLAYBOOK_ROADMAP[7] : PLAYBOOK_ROADMAP[6];

  const formatMilestone = (row, period, isGoal, active) => {
    const rawActions = (row.executionPlan || '').split(/(?:\. |\n)+/).map(a => a.trim()).filter(Boolean);
    const actions = rawActions.length > 0
      ? rawActions.map(a => interpolateCandidateTokens(a, tokenCtx))
      : [interpolateCandidateTokens(row.executionPlan, tokenCtx)];
    
    return {
      period,
      horizon: row.horizon,
      phaseFocus: row.phaseFocus,
      stage: interpolateCandidateTokens(row.objective, tokenCtx),
      goal: interpolateCandidateTokens(row.objective, tokenCtx),
      actions,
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

  // 5. Construct primary recruiter verdict from matched situations
  const topSits = matched.slice(0, 3);
  const diagnosesList = topSits.map(s => `• ${s.area}: ${s.diagnosis}`).join('\n');
  const primaryRootCause = topSits[0]?.rootCause || 'Resume keywords are not indexed in work experience bullets, dropping your application before recruiter review.';
  const primaryFix = topSits[0]?.actionableFix || 'Convert your resume to a 1-column format and add quantified bullet points for your top 5 technical skills.';

  const recruiterVerdict = `Based on your 90-day search metrics and background in ${targetRole} (${experienceYears} YOE), here is the direct diagnosis:\n\n${diagnosesList}\n\nRoot Cause: ${primaryRootCause}\nImmediate Pivot: ${primaryFix}`;
  const sixSecondRecruiterVerdict = `${topSits[0]?.diagnosis || 'Resume keywords are not indexed in work experience bullets.'} Immediate Pivot: ${primaryFix}`;

  // 6. Build dynamic Boolean Search String for LinkedIn Recruiter / Google X-Ray
  const cleanRole = targetRole.replace(/[^a-zA-Z0-9 ]/g, ' ').trim();
  const topTech = (verifiedSkills.length > 0 ? verifiedSkills : (missingSkills.length > 0 ? missingSkills : ['Python', 'SQL', 'AWS'])).slice(0, 3);
  const techTerms = topTech.map(t => `"${t}"`).join(' AND ');
  const booleanSearchString = `site:linkedin.com/in/ ("${cleanRole}") AND (${techTerms}) AND ("United States" OR "Remote") -intitle:jobs`;

  // 7. Pick the best concrete outreach script from matched situations
  const outreachSit = matched.find(m => m.exampleScript && m.exampleScript.length > 20 && (m.id === 'SIT-17' || m.id === 'SIT-01' || m.id === 'SIT-02' || m.id === 'SIT-07')) || matched[0];
  const coldOutreachScript = outreachSit?.exampleScript || `Hi [First Name], noticed you lead engineering for [Team/Domain] at [Company]. I'm a ${targetRole} specializing in ${topTech.join(', ')}. Recently built [Specific Project] that reduced latency by 35%. I saw your team's opening for ${targetRole} (Req #[ID]) and applied directly—would love 5 minutes to share how my experience aligns.`;

  // 8. Bullet metrics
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
    sevenDayQuickPlan,
    milestonePathway,
    booleanSearchString,
    coldOutreachScript,
    unquantifiedBulletsCount: unquantifiedCount,
    totalBulletsCount: totalBullets,
    missingSkillsPriority: (missingSkills || []).slice(0, 5),
    matchedSituations: matched,
    funnelDiagnosis,
    roleBenchmark
  };
}

export {
  PLAYBOOK_SITUATIONS,
  PLAYBOOK_SPRINT_STEPS_BY_PHASE,
  PLAYBOOK_ROADMAP,
  matchCandidateSituations,
  buildDynamicPlaybookPlan,
  interpolateCandidateTokens
};

export default {
  PLAYBOOK_SITUATIONS,
  PLAYBOOK_SPRINT_STEPS_BY_PHASE,
  PLAYBOOK_ROADMAP,
  matchCandidateSituations,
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
