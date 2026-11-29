/**
 * Situational Solutions Playbook Engine (V2.5)
 * Encodes 29 Situations (SIT-01 to SIT-30), 7-Day Sprints by Phase (Phases 1-4),
 * and 30-60-90 Day Roadmap from Career_GPS_Situational_Solutions_Playbook.xlsx.
 *
 * Provides deterministic candidate diagnosis, concrete actionable scripts,
 * dynamic token interpolation, and automated plan building.
 */

const PLAYBOOK_SITUATIONS = [
  {
    "id": "SIT-01",
    "area": "Q1: Work Auth",
    "trigger": "F1 OPT / STEM OPT applying blindly to all jobs",
    "phase": "Phase 1",
    "diagnosis": "You apply to 4,000+ roles and get auto-rejected in 24 hours even when your tech stack matches 90%.",
    "rootCause": "Workday/Greenhouse auto-disqualifies 'Requires Sponsorship = Yes' on non-E-Verify or defense/cleared roles before a human sees your resume.",
    "actionableFix": "Filter 100% of applications to verified H1B/E-Verify sponsors (MyVisaJobs + H1BGrader top 500) and target W2 contract/vendor-friendly mid-market firms.",
    "exampleScript": "Search Boolean: site:greenhouse.io OR site:lever.co ('Data Engineer' OR 'Backend') AND ('sponsor' OR 'STEM OPT') -clearance -citizen; pitch 29-month OPT runway.",
    "exitKpi": "Cut instant auto-rejects by 50%; >= 36 calls / 90d"
  },
  {
    "id": "SIT-02",
    "area": "Q1: Work Auth",
    "trigger": "H1B candidate getting dropped at final HR screen",
    "phase": "Phase 2",
    "diagnosis": "Recruiters sound excited for 10 minutes, then ask about visa transfer and ghost you.",
    "rootCause": "Hiring managers fear 6-week H1B transfer delays or high legal fees when not briefed upfront with a clean timeline.",
    "actionableFix": "State 'Active H1B, transfer-ready in 10-15 business days via premium processing, zero Cap-Subject wait' in your first 60 seconds.",
    "exampleScript": "Script: 'I am on an active H1B with I-140 approved; transfer takes ~2 weeks under premium processing, and I can start on receipt notice.'",
    "exitKpi": "Screen-to-Tech >= 45% (16+ Tech / 90d)"
  },
  {
    "id": "SIT-03",
    "area": "Q1: Work Auth",
    "trigger": "H4 EAD / J2 EAD / Green Card missing 'No Sponsorship' clarity",
    "phase": "Phase 1",
    "diagnosis": "You do not need sponsorship, yet recruiters skip your profile because your recent jobs are overseas or Indian consultancies.",
    "rootCause": "Recruiters assume visa risk in 3 seconds if US work status is hidden and experience looks offshore.",
    "actionableFix": "Put 'US Work Authorized (No Sponsorship Required)' right next to your US phone/city in the resume header and LinkedIn About CTA.",
    "exampleScript": "Header line: 'Dallas, TX (Open to Relocate) | US Work Authorized - No Sponsorship Needed | linkedin.com/in/name'",
    "exitKpi": "Recruiter callback rate >= 1.5%"
  },
  {
    "id": "SIT-04",
    "area": "Q1: Work Auth",
    "trigger": "US Citizen / Green Card with low callback despite no visa barrier",
    "phase": "Phase 1",
    "diagnosis": "You have full US work auth, yet fresh grads or OPT candidates get more calls than you.",
    "rootCause": "Your resume reads like a 2018 duty list ('Responsible for maintaining...') without modern cloud/AI keywords or numbers.",
    "actionableFix": "Mirror the top 15 market JD keywords in your last 2 roles and convert every passive duty bullet into Action + Stack + Number.",
    "exampleScript": "Before: 'Responsible for SQL reporting.' -> After: 'Built 14 Power BI + Snowflake KPI dashboards (DAX), cutting weekly finance close by 11 hrs/wk.'",
    "exitKpi": "ATS Score >= 82; Calls >= 55 / 90d"
  },
  {
    "id": "SIT-05",
    "area": "Q2: Target Role",
    "trigger": "Hybrid / confused role title ('Software / Data / AI')",
    "phase": "Phase 1",
    "diagnosis": "You target 3 different roles with 1 general resume, so none of them rank in the top 10% of ATS matches.",
    "rootCause": "ATS ranks exact title + top-20 keyword density per requisition; a jack-of-all-trades resume loses to specialist resumes every time.",
    "actionableFix": "Lock 1 primary title per resume version and match the exact target title in Headline, Summary first line, and most recent role.",
    "exampleScript": "If targeting AI Analyst: Title = 'AI & Data Analyst', top skills = SQL, Python, Power BI, LLM/RAG, A/B Testing (drop unrelated Java/Spring noise).",
    "exitKpi": "Top-20 keyword match >= 70%"
  },
  {
    "id": "SIT-06",
    "area": "Q2: Target Role",
    "trigger": "Skills listed ONLY in bottom Skills bank (Not in bullets)",
    "phase": "Phase 1",
    "diagnosis": "You listed 30+ skills at the bottom, yet ATS scores you low and recruiters doubt hands-on depth.",
    "rootCause": "Modern ATS (Greenhouse/Lever/iCIMS) and tech screeners weight skills 3x higher when evidenced inside dated Work Experience bullets.",
    "actionableFix": "Take your top 10 Skills-Only keywords (e.g., Snowflake, dbt, Docker, CI/CD) and weave each into a specific work bullet with a metric.",
    "exampleScript": "Weave 'Snowflake + dbt': 'Migrated 42 legacy ETL jobs to Snowflake + dbt models, cutting pipeline runtime from 3.5 hrs to 28 mins (-87%).'",
    "exitKpi": "Demonstrated skills >= 65% of total"
  },
  {
    "id": "SIT-07",
    "area": "Q2: Target Role",
    "trigger": "Senior 6-8+ Yrs candidate getting junior/mid screens",
    "phase": "Phase 2",
    "diagnosis": "Recruiters keep pitching you $95k-$110k mid-level roles below your experience.",
    "rootCause": "Your bullets describe individual task execution ('wrote scripts', 'fixed bugs') instead of architecture, scale, cost, or mentoring.",
    "actionableFix": "Lead top 3 bullets of your latest role with system scale, cross-team ownership, SLA targets, and dollar/latency impact.",
    "exampleScript": "Rewrite: 'Architected multi-region Kafka + Kubernetes event pipeline handling 18M events/day at 99.98% SLA, cutting AWS compute by $14k/mo.'",
    "exitKpi": "Target comp alignment >= 80% of screens"
  },
  {
    "id": "SIT-09",
    "area": "Q3-Q4: Volume",
    "trigger": "Low volume (< 1,500 apps / 90d) waiting on 'perfect' jobs",
    "phase": "Phase 1",
    "diagnosis": "You spend 45 minutes customizing each resume and only send 10 apps/day, then wonder why pipeline is dry.",
    "rootCause": "At a 1.2%-1.8% US market screen rate, < 1,500 apps mathematically yields only 15-22 calls in 90 days (< 36 Phase 1 gate).",
    "actionableFix": "Pre-build 2 locked role-specific master resumes and push to 45-60 targeted applications/day (4,000+ / 90d) using batch portal workflows.",
    "exampleScript": "Daily split: 30 Direct ATS company portals (fresh < 24h postings) + 15 Niche/LinkedIn Long Apply + 5 warm referrals = 50/day (4,500/90d).",
    "exitKpi": "Total Apps >= 4,200 / 90d"
  },
  {
    "id": "SIT-10",
    "area": "Q3-Q4: Match %",
    "trigger": "Spray-and-pray (< 40% role match) across 4,000+ apps",
    "phase": "Phase 1",
    "diagnosis": "You hit 4,500+ applications in 90 days, yet got under 20 recruiter calls.",
    "rootCause": "Applying to 30% match roles (e.g., Senior Java roles as a Python Data Analyst) burns your daily quota on zero-probability requisitions.",
    "actionableFix": "Use strict search filters ('Past 24 hours', exact role cluster, YOE <= yours + 2) so 75%+ of your 4,000+ apps match your core stack.",
    "exampleScript": "LinkedIn filter: 'Data Analyst' OR 'BI Analyst' NOT ('Senior Manager' OR 'Principal' OR 'Director'), Posted: Past 24 hours.",
    "exitKpi": "Role Match >= 75%; Call Rate >= 1.2%"
  },
  {
    "id": "SIT-11",
    "area": "Q5: Easy Apply Trap",
    "trigger": "65%+ LinkedIn Easy Apply reliance (Low callback)",
    "phase": "Phase 1",
    "diagnosis": "You click Easy Apply 50 times a day because it is fast, and barely get 1-2 calls a week.",
    "rootCause": "Easy Apply posts get 800-2,000+ clicks in 4 hours; recruiters stop reviewing after the first 50-80 applicants.",
    "actionableFix": "Cap Easy Apply at <= 35% of total apps; shift 65%+ to Company Career Portals (Greenhouse, Lever, Ashby, Workday) posted < 24h ago.",
    "exampleScript": "Morning rule (8-10 AM EST): Apply ONLY to Greenhouse/Lever/Ashby jobs posted < 12h ago via Google search, then Easy Apply only if < 50 applicants.",
    "exitKpi": "Long/Direct Share >= 65%; Calls >= 50/90d"
  },
  {
    "id": "SIT-12",
    "area": "Q5: Job Boards",
    "trigger": "Only using Dice / Monster / Indeed (Getting spammed by fake vendors)",
    "phase": "Phase 1",
    "diagnosis": "Your phone rings with irrelevant 3-month C2C vendor calls that go nowhere.",
    "rootCause": "Open job boards are heavily scraped by third-party staffing layers; direct hiring managers rarely post there first.",
    "actionableFix": "Use BuiltIn, Wellfound, HiringCafe, and direct company ATS boards for 70% of your pipeline; keep Dice/Indeed strictly for verified W2.",
    "exampleScript": "Direct ATS query: site:jobs.ashbyhq.com OR site:boards.greenhouse.io 'Analytics Engineer' 'Remote' (captures startups before LinkedIn saturation).",
    "exitKpi": "Direct client interviews >= 70% of calls"
  },
  {
    "id": "SIT-13",
    "area": "Q6: Consultancy",
    "trigger": "C2C Bench Marketing consultancy taking % cut with fake/bloated resume",
    "phase": "Phase 2",
    "diagnosis": "Vendor submits your resume, you get calls, but hiring managers reject you in 5 minutes for mismatched depth.",
    "rootCause": "Consultancy padded your resume with 8 years of tools you cannot defend live, destroying technical screen credibility.",
    "actionableFix": "Audit every bullet on the vendor resume; keep ONLY stacks you can explain in 90 seconds of architecture + trade-offs, and run parallel solo W2.",
    "exampleScript": "Before screen: Write 3 bullet-proof 60-sec stories for the top 3 projects on the submitted resume so zero surprises happen on the call.",
    "exitKpi": "Screen-to-Tech >= 40%"
  },
  {
    "id": "SIT-14",
    "area": "Q6: Consultancy",
    "trigger": "100% Solo search without structured pipeline tracking",
    "phase": "Phase 1",
    "diagnosis": "You apply randomly across 5 sites and forget which resume version or recruiter you spoke to.",
    "rootCause": "No follow-up cadence means 30% of warm recruiter threads die after 1 missed email or unreturned assessment.",
    "actionableFix": "Track every Direct/Long application and send a 3-line follow-up to the hiring manager/recruiter within 2 hours of applying.",
    "exampleScript": "Follow-up note: 'Hi [Name], just applied for [Role] on [Company] careers. Built [X metric] using [Top 2 Skills] \u2014 happy to share a quick walkthrough.'",
    "exitKpi": "2x screen conversion on followed-up apps"
  },
  {
    "id": "SIT-15",
    "area": "Q6: Consultancy",
    "trigger": "Relying only on W2 Staffing Agencies without direct portal apps",
    "phase": "Phase 1",
    "diagnosis": "You wait for staffing recruiters to call you instead of attacking direct company requisitions.",
    "rootCause": "Staffing agencies only hold ~20% of US tech requisitions and prioritize lowest-rate candidates on MSP portals.",
    "actionableFix": "Keep W2 agencies as 25% bonus channel, but drive 75% of your 4,000+ 90-day volume directly into corporate ATS + referrals.",
    "exampleScript": "Weekly split: 250 Direct Corporate ATS + 80 LinkedIn/Wellfound + 40 Agency W2 submissions = 370/wk (~4,440/90d).",
    "exitKpi": "Direct FTE/W2 calls >= 36 / 90d"
  },
  {
    "id": "SIT-16",
    "area": "Q7: Outreach",
    "trigger": "0-5 outreach messages/week (Zero referrals)",
    "phase": "Phase 1",
    "diagnosis": "You submit 4,000+ apps silently into the ATS black hole and never message a single human.",
    "rootCause": "ATS-only applicants convert at ~0.7%-1.0%; referred or recruiter-messaged candidates convert at 4%-8%.",
    "actionableFix": "Send 15 tailored 50-word DMs/emails per week to Hiring Managers + Senior Engineers at target companies right after applying.",
    "exampleScript": "DM template: 'Hi [Name], applied for [Role] (#ID). Shipped [1 specific metric/stack] at [Prev Co]. Would love 10 mins or a quick referral if aligned!'",
    "exitKpi": "15 DMs/wk -> 4+ warm referrals/mo"
  },
  {
    "id": "SIT-17",
    "area": "Q7: Outreach",
    "trigger": "Sending generic 'Hi, please refer me, resume attached' DMs",
    "phase": "Phase 1",
    "diagnosis": "You message 30 people a week and get left on Seen with 0 replies.",
    "rootCause": "Generic asks force busy engineers to open your PDF and guess why you fit\u201495% ignore it.",
    "actionableFix": "Put the exact Job ID + 1 line of proof (your best matching metric + 2 core skills) in the very first sentence.",
    "exampleScript": "Bad: 'Looking for roles, pls refer.' -> Good: 'Applying for Req #4821 (Backend Go/K8s). Cut API p99 latency 42% at 50k RPS\u2014open to referring?'",
    "exitKpi": "DM reply rate >= 20%"
  },
  {
    "id": "SIT-18",
    "area": "Q8-Q9: Phase 1",
    "trigger": "Phase 1 Stuck: 4,000+ Apps but Calls < 36 in 90 days",
    "phase": "Phase 1",
    "diagnosis": "Your applications go in every day, yet your phone barely rings (under 3 calls/week).",
    "rootCause": "Combination of high Easy Apply (>55%), ATS keyword gaps (<75 score), or weak LinkedIn headline visibility.",
    "actionableFix": "Execute 7-Day Phase 1 Reset: fix top 10 missing market keywords in bullets, update LinkedIn Headline with 3 Boolean titles, cut Easy Apply < 35%.",
    "exampleScript": "LinkedIn Headline: 'Data Analyst | SQL, Power BI (DAX), Snowflake, Python | Built Executive BI Saving 15+ Hrs/Wk'",
    "exitKpi": "Calls cross >= 36 / 90d (Phase 2)"
  },
  {
    "id": "SIT-19",
    "area": "Q8-Q9: Phase 2",
    "trigger": "Phase 2 Stuck: Calls >= 36, but Tech Rounds < 16 in 90 days",
    "phase": "Phase 2",
    "diagnosis": "Recruiters call you often, ask 4 questions, say 'we will get back to you', and ghost.",
    "rootCause": "Your 60-second intro is rambling, salary/visa answer sounds uncertain, or you fail to connect your project to their JD.",
    "actionableFix": "Script a tight 4-part 60-second pitch (Role+YOE -> Core Stack -> #1 Metric Win -> Why This Role) and state comp/visa cleanly.",
    "exampleScript": "Pitch formula: 'I am a [Role] with [X] yrs in [3 tools]. Recently [1 metric win]. Looking for [Target Role] where I can own [JD priority].'",
    "exitKpi": "Tech Rounds >= 16 / 90d (Phase 3)"
  },
  {
    "id": "SIT-20",
    "area": "Q8-Q9: Phase 3",
    "trigger": "Phase 3 Stuck: Tech Rounds >= 16, but Final Rounds < 6 in 90 days",
    "phase": "Phase 3",
    "diagnosis": "You pass recruiter calls and OAs, then fail live coding, SQL, or system design panels.",
    "rootCause": "You explain textbook theory instead of walking through production trade-offs, edge cases, and failure handling from real projects.",
    "actionableFix": "Drill 2 timed mocks/week on your exact weak spot (live SQL/Python, system design trade-offs, or debugging) using structured thinking out loud.",
    "exampleScript": "System Design frame: Clarify scale (QPS/GB) -> API/Schema -> Bottleneck -> Trade-off (e.g. Redis cache vs DB read replica + eviction policy).",
    "exitKpi": "Final Rounds >= 6 / 90d (Phase 4)"
  },
  {
    "id": "SIT-21",
    "area": "Q8-Q9: Phase 4",
    "trigger": "Phase 4 Stuck: Final Rounds >= 6 in 90 days, but 0 Offers",
    "phase": "Phase 4",
    "diagnosis": "You reach final VP/Director rounds repeatedly and lose at the very last step to 'another candidate'.",
    "rootCause": "At the final gate, technical skill is assumed\u2014you lose on executive ownership, business ROI framing, or late salary/visa friction.",
    "actionableFix": "Prepare 5 leadership/conflict STAR stories tied to revenue/cost, ask 3 strategic questions to the VP, and anchor comp range cleanly.",
    "exampleScript": "VP Question: 'Looking at the first 90 days in this role, what is the #1 bottleneck or metric you need this hire to move first?'",
    "exitKpi": "Convert >= 1-2 Offers"
  },
  {
    "id": "SIT-22",
    "area": "Q10: Interview",
    "trigger": "Rambling or freezing on 'Tell me about yourself'",
    "phase": "Phase 2",
    "diagnosis": "You talk for 4 minutes covering college and old jobs, and lose the recruiter's attention in minute 1.",
    "rootCause": "Recruiters check 3 boxes in 60 seconds: relevant title, right tools, and communication clarity.",
    "actionableFix": "Use the 3-step 45-second rule: Present (current role + top win) -> Past (relevant stack) -> Future (why this exact team).",
    "exampleScript": "Timer rule: Record yourself on phone\u2014if your intro crosses 65 seconds, cut everything older than 3 years.",
    "exitKpi": "Pass 60%+ of recruiter screens"
  },
  {
    "id": "SIT-23",
    "area": "Q10: Interview",
    "trigger": "Stalling on live coding / SQL / technical whiteboard",
    "phase": "Phase 3",
    "diagnosis": "You know the syntax in your IDE, but freeze when an interviewer watches you code live.",
    "rootCause": "Coding silently without clarifying inputs/edge cases makes interviewers think you are stuck.",
    "actionableFix": "Follow 4-step live protocol: Restate problem + 2 edge cases -> Brute force in 2 mins -> Optimize -> Dry run with sample input.",
    "exampleScript": "SQL drill: Practice 3 window-function + CTE problems daily (ROW_NUMBER, LAG/LEAD, retention cohorts) under a 15-min timer.",
    "exitKpi": "Clear 50%+ of live tech panels"
  },
  {
    "id": "SIT-24",
    "area": "Q10: Interview",
    "trigger": "Weak STAR / Behavioral stories (sounding like 'we did' not 'I did')",
    "phase": "Phase 3",
    "diagnosis": "Behavioral rounds feel easy to you, yet interviewers reject you for 'lack of senior ownership'.",
    "rootCause": "Saying 'our team built' hides what YOU personally designed, decided, or fixed when things broke.",
    "actionableFix": "Build a 5-story STAR bank (Conflict, Failure, Tight Deadline, Architecture Trade-off, Cross-Team Impact) using strict 'I' ownership.",
    "exampleScript": "Result format: 'I owned the Redis migration, chose Lua scripting over client locks, cutting checkout errors by 94% ($180k/mo saved).'",
    "exitKpi": "Pass behavioral/bar-raiser rounds"
  },
  {
    "id": "SIT-25",
    "area": "Q10: Interview",
    "trigger": "Dropping out on Salary Expectations question",
    "phase": "Phase 2",
    "diagnosis": "You either quote too high and get screened out, or quote too low and look junior.",
    "rootCause": "Giving a single rigid number before knowing total comp/level triggers immediate mismatch.",
    "actionableFix": "Research Levels.fyi / Glassdoor P50-P75 for the metro + role and give a researched market range anchored on total scope.",
    "exampleScript": "Script: 'Based on market benchmarks for [Role] in [Location], I am targeting $X-$Y base depending on total comp and scope. Does that align?'",
    "exitKpi": "Zero early comp disqualifications"
  },
  {
    "id": "SIT-26",
    "area": "Q11-Q12: Past Fix",
    "trigger": "Paid for generic resume template / AI writer, still 0 calls",
    "phase": "Phase 1",
    "diagnosis": "Your resume looks super pretty (2-column Canva PDF), yet ATS rejects it everywhere.",
    "rootCause": "Multi-column tables, icons, and progress bars scramble Taleo/Workday text extraction AND pretty templates still lack role JD keywords.",
    "actionableFix": "Switch to single-column linear DOCX/PDF and inject the exact missing keywords from 50 real JDs in your role x YOE bucket.",
    "exampleScript": "Test by copying all text from your PDF into Notepad\u2014if columns mix or headers scramble, rebuild in 1-column linear layout immediately.",
    "exitKpi": "100% clean ATS parse + >= 78 score"
  },
  {
    "id": "SIT-27",
    "area": "Q11-Q12: Past Fix",
    "trigger": "LinkedIn profile is invisible in recruiter searches",
    "phase": "Phase 1",
    "diagnosis": "You get < 5 profile views/week and zero inbound recruiter InMails.",
    "rootCause": "Headline has only 1 job title ('Software Engineer at XYZ'), About section is 2 lines, and Top 3 skills don't match Boolean searches.",
    "actionableFix": "Put 2-3 Boolean titles in Headline, write a 3-para metric-backed About with CTA, pin top 3 market skills, and set custom URL.",
    "exampleScript": "Headline: 'Full Stack Engineer | React, TypeScript, Node.js, AWS | Built Microservices Serving 1M+ Users'",
    "exitKpi": "Profile views 3x+ in 14 days"
  },
  {
    "id": "SIT-28",
    "area": "Q11-Q12: Past Fix",
    "trigger": "Cleared OA / HackerRank (100% test cases), still rejected",
    "phase": "Phase 2",
    "diagnosis": "You pass every automated coding test, yet never get invited to the live human interview.",
    "rootCause": "Companies send automated OAs to 500 applicants, then filter the 100% scorers by resume relevance, location, and visa.",
    "actionableFix": "Right after submitting an OA with 100%, message the recruiter on LinkedIn with your submission confirmation + 1-line stack match.",
    "exampleScript": "Note: 'Hi [Recruiter], just completed the [Company] OA (all test cases passed). Excited for [Role]\u2014bringing 4 yrs in [Stack].'",
    "exitKpi": "Convert 40%+ of passed OAs to live calls"
  },
  {
    "id": "SIT-29",
    "area": "Q11-Q12: Past Fix",
    "trigger": "Career gap (> 6 months) causing recruiter hesitation",
    "phase": "Phase 2",
    "diagnosis": "Recruiters keep asking 'what have you been doing since last year?' and move on.",
    "rootCause": "Unexplained gaps trigger assumptions of skill rust or visa trouble.",
    "actionableFix": "Add a 2-line 'Independent Engineering / Consulting' or 'AI Upskilling & Open-Source' block with shipped deliverables + live GitHub.",
    "exampleScript": "Example: 'Independent AI Builder (2025-Present): Shipped 2 production RAG pipelines (FastAPI + LangGraph) with automated evals on GitHub.'",
    "exitKpi": "Eliminate gap-based screen drops"
  },
  {
    "id": "SIT-30",
    "area": "Q11-Q12: Past Fix",
    "trigger": "Applying to stale jobs (> 7 days old) with 500+ applicants",
    "phase": "Phase 1",
    "diagnosis": "You spend hours applying to big-brand LinkedIn jobs posted 2 weeks ago and never hear back.",
    "rootCause": "By day 3, recruiters already have 15-20 qualified candidates in screen\u2014late applicants are rarely opened.",
    "actionableFix": "Enforce the '< 24 Hours Freshness Rule' using LinkedIn `f_TPR=r86400` and Google `past 24h` ATS queries.",
    "exampleScript": "Bookmark URL with `&f_TPR=r86400` (last 24h) or `&f_TPR=r43200` (last 12h) and apply before 11 AM local company time.",
    "exitKpi": "3x higher callback per 100 apps"
  }
];

const PLAYBOOK_SPRINT_STEPS_BY_PHASE = {
  "Phase 1": [
    {
      "day": "Day 1",
      "focus": "ATS Parse & Keyword Repair",
      "tasks": "Convert resume to 1-column linear DOCX/PDF; inject top 12 missing market JD skills into dated Work Experience bullets with metrics.",
      "deliverable": "Updated master resume with ATS >= 80 and 0 Skills-Only orphans for core stack.",
      "target": "1 Master Resume + 12 bullets upgraded"
    },
    {
      "day": "Day 2",
      "focus": "LinkedIn Boolean SEO Overhaul",
      "tasks": "Rewrite Headline with 3 Boolean titles + top 4 tools; add 3-para About with email CTA; pin Top 3 market skills; set custom URL.",
      "deliverable": "Headline: 'Role A | Role B | Core Stack | Top Metric' + clean /in/name URL.",
      "target": "Headline + About + Top 3 Skills live"
    },
    {
      "day": "Day 3",
      "focus": "Kill Easy Apply Trap & Setup Freshness",
      "tasks": "Bookmark 24h-fresh Direct ATS queries (Greenhouse/Lever/Ashby) + E-Verify sponsor filter if on OPT/H1B.",
      "deliverable": "3 saved search links (< 24h posted) replacing stale job-board scrolling.",
      "target": "50 Direct ATS apps (< 24h old)"
    },
    {
      "day": "Day 4",
      "focus": "High-Volume Direct Portal Push",
      "tasks": "Submit 55 applications: max 15 Easy Apply, min 40 Long/Direct Company ATS portals; log every submission.",
      "deliverable": "Zero 2-week-old reposts; 70%+ Long/Direct ratio maintained.",
      "target": "55 Apps (70%+ Long/Direct)"
    },
    {
      "day": "Day 5",
      "focus": "Hiring Manager & Alumni DM Blitz",
      "tasks": "Send 15 tailored 50-word DMs referencing exact Req #ID + 1 metric win to Hiring Managers & team engineers.",
      "deliverable": "DM: 'Applied Req #123. Cut API latency 40% in Go/K8s\u2014happy to connect!'",
      "target": "15 Targeted DMs sent"
    },
    {
      "day": "Day 6",
      "focus": "OA & Assessment Follow-Up",
      "tasks": "Audit pending OAs/assessments from last 14 days; complete any open tests and message recruiters immediately upon 100% pass.",
      "deliverable": "Recruiter ping within 1 hr of finishing OA with score & stack match.",
      "target": "All open OAs cleared + 10 follow-ups"
    },
    {
      "day": "Day 7",
      "focus": "Funnel Audit & Week 2 Calibration",
      "tasks": "Review 7-day callback rate: if Direct ATS > Easy Apply, double down on top-converting portal & role title.",
      "deliverable": "Target >= 50-60 apps/day pace (~4,000+ / 90d) to break 36-call Phase 1 gate.",
      "target": "380+ Weekly Apps; >= 5 Calls"
    }
  ],
  "Phase 2": [
    {
      "day": "Day 1",
      "focus": "Script 60-Second Recruiter Pitch",
      "tasks": "Write & record a 45-60 sec intro: Current Role + YOE -> Top 3 Stack -> #1 Metric Win -> Why This Company.",
      "deliverable": "Audio recording under 60s with zero rambling about college/old jobs.",
      "target": "1 Scripted Pitch (<= 60s)"
    },
    {
      "day": "Day 2",
      "focus": "Lock Visa & Salary Scripts",
      "tasks": "Prepare word-for-word answers for work auth ('H1B 15-day transfer' / 'No sponsorship needed') and P50-P75 salary band.",
      "deliverable": "Written 2-line scripts tested aloud so zero hesitation happens on live calls.",
      "target": "2 Objection Scripts memorized"
    },
    {
      "day": "Day 3",
      "focus": "Deep-Dive Top 2 Resume Projects",
      "tasks": "Write 3-bullet 'How I Built It' cheat-sheets (Problem -> Architecture -> Scale/Metric) for your latest 2 projects.",
      "deliverable": "1-page cheat-sheet open on second monitor during every recruiter screen.",
      "target": "2 Project Cheat-Sheets"
    },
    {
      "day": "Day 4",
      "focus": "Mock 15-Min Recruiter Screen",
      "tasks": "Run 2 timed 15-minute mock recruiter screens (recording audio) and cut any filler words or defensive phrasing.",
      "deliverable": "Identify & fix top 2 hesitations before your next live recruiter call.",
      "target": "2 Timed Mock Screens"
    },
    {
      "day": "Day 5",
      "focus": "Speed-Follow-Up & Warm Pings",
      "tasks": "Send post-screen thank-you + 2-bullet summary within 2 hours of every call; follow up on ghosted screens from Day -5.",
      "deliverable": "Email: 'Thanks for chatting\u2014attached quick summary of my [X] experience for HM.'",
      "target": "100% calls followed up in 2h"
    },
    {
      "day": "Day 6",
      "focus": "OA Speed & Edge-Case Prep",
      "tasks": "Practice 3 timed 30-min HackerRank/SQL/domain screening tests to ensure 90%+ OA pass rate.",
      "deliverable": "No silly edge-case timeouts on automated pre-screens.",
      "target": "3 Timed Screening Drills"
    },
    {
      "day": "Day 7",
      "focus": "Screen-to-Tech Conversion Review",
      "tasks": "Check how many calls converted to live Tech Panels; refine pitch on the exact question where calls stalled.",
      "deliverable": "Target >= 40% screen-to-tech conversion (>= 16 Tech / 90d).",
      "target": "Audit 100% of week's screens"
    }
  ],
  "Phase 3": [
    {
      "day": "Day 1",
      "focus": "Diagnose Exact Tech Panel Drop",
      "tasks": "List last 3 failed technical rounds and pinpoint exact failure: Live Coding, SQL, System Design, or Domain Case.",
      "deliverable": "Focus 80% of prep time on the #1 recurring failure mode only.",
      "target": "1 Failure Audit Sheet"
    },
    {
      "day": "Day 2",
      "focus": "Live Coding / SQL Think-Aloud Drill",
      "tasks": "Solve 3 medium role-specific problems speaking every step aloud (Clarify -> Brute -> Optimize -> Test).",
      "deliverable": "Record screen + voice to catch silent pauses > 15 seconds.",
      "target": "3 Timed Think-Aloud Problems"
    },
    {
      "day": "Day 3",
      "focus": "Production Architecture Deep-Dive",
      "tasks": "Map 1 real system you built: Data flow, DB choice, caching, failure mode, and what you would redesign at 10x scale.",
      "deliverable": "Whiteboard/Excalidraw diagram ready to explain in 5 minutes.",
      "target": "1 Architecture Diagram + Defense"
    },
    {
      "day": "Day 4",
      "focus": "Build 5-Story 'I-Owned' STAR Bank",
      "tasks": "Write 5 crisp STAR stories (Conflict, Outage, Deadline, Trade-off, Mentorship) using 'I' instead of 'we'.",
      "deliverable": "Every story ends with a concrete number (% latency, $ saved, SLA).",
      "target": "5 Written STAR Stories"
    },
    {
      "day": "Day 5",
      "focus": "Full 45-Min Live Mock Panel",
      "tasks": "Do a realistic 45-minute live technical mock with a senior peer/mentor under real interview pressure.",
      "deliverable": "Written scorecard on code cleanliness, trade-offs, and communication.",
      "target": "1 Full 45-Min Mock Panel"
    },
    {
      "day": "Day 6",
      "focus": "Domain & Debugging Edge Cases",
      "tasks": "Review top 10 production failure scenarios in your stack (e.g., K8s CrashLoop, Spark OOM, LLM hallucination evals).",
      "deliverable": "Ready-to-cite real troubleshooting examples for senior panels.",
      "target": "10 Production Scenarios"
    },
    {
      "day": "Day 7",
      "focus": "Panel Follow-Up & Final Prep",
      "tasks": "Send sharp technical follow-up notes after panels; lock readiness for Final Onsite loop (>= 6 Finals / 90d).",
      "deliverable": "Zero unanswered technical questions left hanging post-interview.",
      "target": "Ready for Final Loop"
    }
  ],
  "Phase 4": [
    {
      "day": "Day 1",
      "focus": "Executive ROI & Business Alignment",
      "tasks": "Translate your top 3 technical wins into business outcomes (revenue, retention, cost, compliance) for VP/Director rounds.",
      "deliverable": "3 executive 90-second stories with zero low-level jargon.",
      "target": "3 Executive Stories"
    },
    {
      "day": "Day 2",
      "focus": "Strategic VP Question Bank",
      "tasks": "Prepare 5 high-signal questions for Hiring Managers & VPs about 90-day goals, team bottlenecks, and success metrics.",
      "deliverable": "Shows senior ownership rather than passive candidate energy.",
      "target": "5 Strategic Questions"
    },
    {
      "day": "Day 3",
      "focus": "Comp Research & Anchor Range",
      "tasks": "Pull P50-P75 base + bonus + equity data (Levels.fyi / H1BGrader) for your target role, level, and metro.",
      "deliverable": "Written Walk-Away, Target, and Anchor numbers before any offer call.",
      "target": "Comp Sheet Locked"
    },
    {
      "day": "Day 4",
      "focus": "Reference & BGV Readiness",
      "tasks": "Line up 2 former managers/leads with pre-briefed talking points and verify employment dates match LinkedIn/resume 100%.",
      "deliverable": "Zero BGV discrepancies or last-minute reference delays.",
      "target": "2 References Confirmed"
    },
    {
      "day": "Day 5",
      "focus": "Mock Offer Negotiation Drill",
      "tasks": "Role-play 3 counter-offer scenarios (sign-on bonus, base bump, equity refresh, remote flexibility) without sounding adversarial.",
      "deliverable": "Exact script: 'Excited to join\u2014if we can get base to $X or add $Y sign-on, I sign today.'",
      "target": "3 Counter Scripts"
    },
    {
      "day": "Day 6",
      "focus": "Competing Pipeline Acceleration",
      "tasks": "Ping active Phase 3/4 recruiters with 'Final stage elsewhere\u2014can we schedule final loop this week?' to create offer advantage.",
      "deliverable": "Parallel final rounds create real negotiation advantage.",
      "target": "All active loops accelerated"
    },
    {
      "day": "Day 7",
      "focus": "Final Offer Audit & Close",
      "tasks": "Compare total comp (base + bonus + RSU + benefits + visa/relocation) and close cleanly in writing.",
      "deliverable": "Signed written offer at or above Target Comp.",
      "target": "Offer Closed"
    }
  ]
};

const PLAYBOOK_ROADMAP = [
  {
    "horizon": "Days 1-30",
    "phaseFocus": "Phase 1 -> Phase 2",
    "objective": "Fix ATS & Break the 12-Call/Month Floor",
    "executionPlan": "Week 1: Rebuild 1-column resume + top 15 market JD skills in bullets + LinkedIn Boolean SEO. Weeks 2-4: Run daily <24h Direct ATS batching + 15 HM/alumni DMs/wk + OA immediate follow-ups.",
    "volumeMix": "1,400+ apps (65% Long/Direct ATS, <=35% Easy Apply) + 60 DMs",
    "milestoneGate": "ATS >= 80; >= 15 Recruiter Calls in Month 1"
  },
  {
    "horizon": "Days 1-30",
    "phaseFocus": "Visa / OPT Track",
    "objective": "Eliminate Auto-Rejects via Sponsor Filtering",
    "executionPlan": "Build a 150-company target list from H1BGrader/MyVisaJobs verified sponsors; pitch 29-mo STEM OPT or 15-day H1B transfer upfront on every screen.",
    "volumeMix": "100% of Long/Direct apps sent to verified sponsors",
    "milestoneGate": "Screen callback rate >= 1.2% on sponsor list"
  },
  {
    "horizon": "Days 1-30",
    "phaseFocus": "Consultancy / Solo",
    "objective": "Clean Up Bloated Vendor Resume & Own Pipeline",
    "executionPlan": "Strip un-defendable tools from vendor resume; write 60-sec defense for every remaining project; launch parallel solo corporate ATS tracker.",
    "volumeMix": "75% Solo Direct Corporate ATS + 25% Verified W2",
    "milestoneGate": "Zero early technical credibility drops"
  },
  {
    "horizon": "Days 31-60",
    "phaseFocus": "Phase 2 -> Phase 3",
    "objective": "Scale Calls to 36+ & Convert Screens to 16+ Tech",
    "executionPlan": "Audit Month 1 call conversion: double down on top-2 converting job titles/portals. Lock 60-sec pitch + comp script. Run 2 live coding/SQL/system mocks/wk + build 5 'I-owned' STAR stories.",
    "volumeMix": "1,400+ apps (70% Long/Direct) + 60 DMs + 8 Tech Mocks",
    "milestoneGate": "Cumulative Calls >= 36; Tech Rounds >= 16"
  },
  {
    "horizon": "Days 31-60",
    "phaseFocus": "Portfolio & Depth",
    "objective": "Ship 1 Production-Grade Proof Project (If Gap/Junior)",
    "executionPlan": "Deploy 1 live repo/dashboard solving a real role problem (e.g., RAG eval pipeline, dbt+Snowflake warehouse, K8s Terraform) and pin in LinkedIn Featured.",
    "volumeMix": "1 Live GitHub/Portfolio Asset + 3 LinkedIn Posts",
    "milestoneGate": "Pin in Featured -> Lift DM/screen pass rate"
  },
  {
    "horizon": "Days 31-60",
    "phaseFocus": "OA & Screen Fix",
    "objective": "Convert 100% OA Passes into Human Interviews",
    "executionPlan": "Pair every passed CodeSignal/HackerRank with an immediate recruiter LinkedIn DM + 2-bullet stack match so auto-tests don't sit unreviewed.",
    "volumeMix": "100% OA follow-up within 2 hours of completion",
    "milestoneGate": "Screen-to-Tech conversion >= 42%"
  },
  {
    "horizon": "Days 61-90",
    "phaseFocus": "Phase 3 -> Phase 4",
    "objective": "Clear 6+ Final Loops & Negotiate Multiple Offers",
    "executionPlan": "Keep baseline pipeline warm (1,300+ apps) while shifting 60% of energy to System Design / VP Executive ROI / Comp Negotiation. Accelerate parallel loops to stack competing offers.",
    "volumeMix": "1,300+ apps (4,100+ total 90d) + Competing Final Loops",
    "milestoneGate": "Final Rounds >= 6; 1-3 Written Offers Closed"
  },
  {
    "horizon": "Days 61-90",
    "phaseFocus": "Offer Closing",
    "objective": "Maximize Total Comp & Clear BGV Smoothly",
    "executionPlan": "Use Levels.fyi P75 anchor + competing final loops to negotiate base, sign-on bonus, and RSU refreshers; pre-verify all dates & references before signing.",
    "volumeMix": "Written Counter-Offer + 2 Pre-Briefed Manager Refs",
    "milestoneGate": "Signed Offer >= Target Comp + Clean BGV"
  }
];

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
