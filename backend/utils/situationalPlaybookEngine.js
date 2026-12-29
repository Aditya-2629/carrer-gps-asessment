/**
 * Situational Solutions Playbook Engine (V2.5)
 * Encodes 29 Situations (SIT-01 to SIT-30), 7-Day Sprints by Phase (Phases 1-4),
 * and 30-60-90 Day Roadmap from Career_GPS_Situational_Solutions_Playbook.xlsx.
 *
 * Provides deterministic candidate diagnosis, concrete actionable scripts,
 * dynamic token interpolation, domain archetype resolution, and automated plan building
 * with 3 distinct, tailored bullet points per card across Top 3 Actions, 7-Day Sprint, and Roadmap.
 */

import { computeBulletDensity, computeDensityFromTexts } from '../agents/resume/bulletEngine/metricNumber.js'
// Round59: Number(['10'])/String(['Acme']) se senior situation/company/role fake tha.
const s59=(v)=>typeof v==='string'?v:''
const n59=(v)=>typeof v==='number'&&Number.isFinite(v)?v:(typeof v==='string'&&/^-?\d+(\.\d+)?$/.test(v.trim())?Number(v.trim()):0)
const PLAYBOOK_SITUATIONS = [
  {
    "id": "SIT-01",
    "area": "Q1: Work Auth",
    "trigger": "F1 OPT / STEM OPT applying blindly to all jobs",
    "phase": "Phase 1",
    "diagnosis": "You apply to 4,000+ roles and get auto-rejected immediately even when your tech stack matches 90%.",
    "rootCause": "Enterprise ATS systems auto-disqualify 'Requires Sponsorship = Yes' on non-E-Verify or cleared roles before a human sees your resume.",
    "actionableFix": "Filter 100% of applications to verified H1B/E-Verify sponsors (MyVisaJobs + H1BGrader) and target W2 contract/vendor-friendly mid-market firms across company portals and Dice.",
    "exampleScript": "Multi-portal search: Check E-Verify employers on Company Career Portals, Dice, and LinkedIn with JDC keyword matching; pitch 29-month OPT runway.",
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
    "rootCause": "Modern ATS parsers and technical screeners weight skills 3x higher when evidenced inside dated Work Experience bullets.",
    "actionableFix": "Use the JDC (Job Description Copying) method: take top missing market skills (e.g., Snowflake, dbt, Docker, CI/CD) and weave each directly into dated work bullets with paired acronyms like 'Continuous Integration and Continuous Delivery (CI/CD)'.",
    "exampleScript": "JDC acronym pairing: 'Engineered Continuous Integration and Continuous Delivery (CI/CD) pipelines in Docker and GitHub Actions, cutting release cycles from 4 hours to 18 minutes (-92%).'",
    "exitKpi": "Demonstrated skills >= 65% of total"
  },
  {
    "id": "SIT-07",
    "area": "Q2: Target Role",
    "trigger": "Senior 6-8+ Yrs candidate getting junior/mid screens",
    "phase": "Phase 2",
    "diagnosis": "Senior experience can read junior when bullets list tasks instead of scope and ownership.",
    "rootCause": "Bullets that describe individual tasks hide the scale, ownership, and results a senior hire is judged on.",
    "actionableFix": "Lead the top bullets of your latest role with scope, ownership, and a real result number from your own work.",
    "exampleScript": "Rewrite one bullet as: scope you owned, action you took, and the real result number from your work.",
    "exitKpi": "Target comp alignment >= 80% of screens"
  },
  {
    "id": "SIT-09",
    "area": "Q3-Q4: Volume",
    "trigger": "Low volume (< 1,500 apps / 90d) waiting on 'perfect' jobs",
    "phase": "Phase 1",
    "diagnosis": "You spend 45 minutes customizing each resume and only send 10 apps/day, then wonder why pipeline is dry.",
    "rootCause": "At a 1.2%-1.8% US market screen rate, < 1,500 apps mathematically yields only 15-22 calls in 90 days (< 36 Phase 1 gate).",
    "actionableFix": "Pre-build 2 locked role-specific master resumes and push to 45-60 targeted applications/day (4,000+ / 90d) using multi-portal workflows across company portals, Dice, and Monster.",
    "exampleScript": "Daily multi-portal split: 25 Company Career Portals + 15 LinkedIn/Dice Long Apply + 5 warm referrals + 5 follow-ups = 50/day (4,500/90d).",
    "exitKpi": "Total Apps >= 4,200 / 90d"
  },
  {
    "id": "SIT-10",
    "area": "Q3-Q4: Match %",
    "trigger": "Spray-and-pray (< 40% role match) across high application volume",
    "phase": "Phase 1",
    "diagnosis": "You hit 4,500+ applications in 90 days, yet got under 20 recruiter calls.",
    "rootCause": "Applying to 30% match roles (e.g., Senior Java roles as a Python Data Analyst) burns your daily quota on zero-probability requisitions.",
    "actionableFix": "Use strict role cluster filters (exact title, YOE <= yours + 2) and apply JDC tailoring across company portals so 75%+ of your applications match your core stack.",
    "exampleScript": "Search filter: 'Data Analyst' OR 'BI Analyst' NOT ('Senior Manager' OR 'Principal' OR 'Director') across company career portals, Dice, and LinkedIn.",
    "exitKpi": "Role Match >= 75%; Call Rate >= 1.2%"
  },
  {
    "id": "SIT-11",
    "area": "Q5: Easy Apply Trap",
    "trigger": "65%+ LinkedIn Easy Apply reliance (Low callback)",
    "phase": "Phase 1",
    "diagnosis": "You click Easy Apply 50 times a day because it is fast, and barely get 1-2 calls a week.",
    "rootCause": "Easy Apply posts get 800-2,000+ clicks in 4 hours; recruiters stop reviewing after the first 50-80 applicants.",
    "actionableFix": "Cap Easy Apply at <= 25% of total apps; shift 75%+ to Company Career Portals, Dice, Monster, and direct referral channels using JDC tailoring.",
    "exampleScript": "Morning multi-portal rule (8-10 AM EST): Submit JDC-tailored applications on 5 company career portals, then search Dice and LinkedIn for direct manager postings.",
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
    "exampleScript": "Multi-portal sourcing: Target company career portals directly alongside BuiltIn, Wellfound, Dice, and warm referral outreach.",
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
    "diagnosis": "Submitting applications silently into the ATS without messaging a human leaves conversion purely to automated filters.",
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
    "trigger": "Low recruiter call conversion (< 36 calls in 90 days)",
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
    "diagnosis": "Recruiters call you often, ask screening questions, say 'we will get back to you', and ghost.",
    "rootCause": "Slow response to recruiter calls, rambling project explanations, or spoken dates and titles contradicting the resume.",
    "actionableFix": "Answer/return recruiter calls within 15-30 minutes, keep an on-screen Resume-to-Voice verification sheet, and explain projects using the 5-Part formula (Overview -> Problem -> Tech Stack -> Your Contribution -> Results).",
    "exampleScript": "5-Part formula: 'We built [Project] because [Business Problem]. I used [Tech Stack] and personally designed [My Contribution], improving [Metric] by [X%].'",
    "exitKpi": "Tech Rounds >= 16 / 90d (Phase 3)"
  },
  {
    "id": "SIT-20",
    "area": "Q8-Q9: Phase 3",
    "trigger": "Phase 3 Stuck: Tech Rounds >= 16, but Final Rounds < 6 in 90 days",
    "phase": "Phase 3",
    "diagnosis": "You pass recruiter calls and OAs, then fail live coding, SQL, or system design panels.",
    "rootCause": "Lack of zero-proxy independent coding fluency, explaining textbook theory instead of real production trade-offs, or confusing personal code with team work.",
    "actionableFix": "Commit to 100% zero-proxy independent coding, complete the 10-Area Company Research Checklist before panels, and map individual ownership in a Contribution Matrix.",
    "exampleScript": "Contribution Matrix: 'The overall platform handled payments, but I personally authored the distributed idempotent ledger in Go and Postgres, cutting duplicate charges to zero.'",
    "exitKpi": "Final Rounds >= 6 / 90d (Phase 4)"
  },
  {
    "id": "SIT-21",
    "area": "Q8-Q9: Phase 4",
    "trigger": "Phase 4 Stuck: Reaching final rounds with 0 offers",
    "phase": "Phase 4",
    "diagnosis": "You reach final VP/Director rounds repeatedly and lose at the very last step to 'another candidate'.",
    "rootCause": "At the final gate, technical skill is assumed—you lose on executive ownership, business ROI framing, or late salary/visa friction.",
    "actionableFix": "Prepare 5 leadership/conflict STAR stories tied to revenue/cost, ask 3 strategic questions to the VP, and anchor comp range cleanly.",
    "exampleScript": "VP Question: 'Looking at the first 90 days in this role, what is the #1 bottleneck or metric you need this hire to move first?'",
    "exitKpi": "Convert >= 1-2 Offers"
  },
  {
    "id": "SIT-22",
    "area": "Q10: Interview",
    "trigger": "Rambling or freezing on 'Tell me about yourself'",
    "phase": "Phase 2",
    "diagnosis": "You talk for 4 minutes covering college and old jobs, losing the recruiter's attention in minute 1.",
    "rootCause": "Recruiters evaluate role match, technical scope, and communication clarity in the first 60 seconds.",
    "actionableFix": "Use the PREP method (Point -> Reason -> Example -> Point) and keep the 60-second pitch strictly under 85 words: Current Role + YOE -> Core Stack -> Top Metric -> Why This Team.",
    "exampleScript": "Pitch: 'I am a [Target Role] with [X] yrs specializing in [Core Tools]. Most recently at [Company], I [1 metric win]. I want to bring this hands-on experience to your [Team/Problem].'",
    "exitKpi": "Pass 60%+ of recruiter screens"
  },
  {
    "id": "SIT-23",
    "area": "Q10: Interview",
    "trigger": "Stalling on live coding / SQL / technical whiteboard",
    "phase": "Phase 3",
    "diagnosis": "You know syntax in your local editor, but freeze or hesitate when an interviewer watches you code live.",
    "rootCause": "Coding silently without clarifying inputs, or relying on external assistance rather than independent problem decomposition.",
    "actionableFix": "Follow the 4-step think-aloud protocol: 1. Restate & clarify 2 edge cases -> 2. State brute force approach -> 3. Optimize Big-O -> 4. Implement cleanly and trace test cases.",
    "exampleScript": "Think-aloud starter: 'Before typing code, let me clarify inputs and constraints. If the input array is empty or negative, should we return 0 or throw? Great, here is how I will approach this...'",
    "exitKpi": "Clear 50%+ of live tech panels"
  },
  {
    "id": "SIT-24",
    "area": "Q10: Interview",
    "trigger": "Weak STAR / Behavioral stories (sounding like 'we did' not 'I did')",
    "phase": "Phase 3",
    "diagnosis": "Behavioral rounds feel easy to you, yet interviewers reject you for 'lack of senior ownership'.",
    "rootCause": "Saying 'we built' hides what YOU personally designed, decided, or fixed when production broke.",
    "actionableFix": "Build a Contribution Matrix separating team scope from your exact code, and practice explaining complex technical systems using simple 5th-grade plain English (Feynman technique).",
    "exampleScript": "Ownership statement: 'While the team owned the frontend app, I was solely responsible for designing the database indexing strategy and query caching in Redis, which dropped latency by 65%.'",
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
    "rootCause": "Multi-column tables, icons, headers, footers, and text boxes scramble ATS parsers, while the text still lacks exact JD keywords.",
    "actionableFix": "Switch to single-column linear plain-text format (Arial/Calibri, 10-12pt, standard margins), maintain 1 consistent master resume, and pair acronyms (e.g. 'Search Engine Optimization (SEO)', 'Continuous Integration and Continuous Delivery (CI/CD)').",
    "exampleScript": "Hygiene test: Copy all resume text into plain Notepad. If section headers scramble or text merges into one paragraph, reformat to strict single-column layout immediately.",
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
    "diagnosis": "You pass automated coding tests or assessment emails, yet never get invited to the live human interview.",
    "rootCause": "Delaying assessment links or submitting without direct recruiter follow-up lets your score sit unreviewed in an automated applicant tracking queue.",
    "actionableFix": "Never skip or delay email assessments (complete within 24-48 hours), then immediately send a concise 2-sentence note to the recruiter confirming 100% test cases passed.",
    "exampleScript": "Note: 'Hi [Recruiter], just completed the assessment link for [Role] (100% test cases passed). Looking forward to discussing how my experience in [Core Stack] aligns with the team!'",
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
    "trigger": "Applying only to single job boards or stale listings with 500+ applicants",
    "phase": "Phase 1",
    "diagnosis": "You spend hours applying to big-brand LinkedIn jobs posted days ago and never hear back.",
    "rootCause": "Over-relying on a single job board drowns your resume in huge applicant pools where recruiters stop reviewing after the first batch.",
    "actionableFix": "Diversify across Company Career Portals, Dice, Monster, CareerBuilder, and LinkedIn, tailoring keywords directly from the JD using JDC method.",
    "exampleScript": "Maintain a multi-portal pipeline: 50% Company ATS portals, 25% Dice & niche boards, 25% LinkedIn/referrals with exact JD keyword match.",
    "exitKpi": "3x higher callback per 100 apps"
  },
  {
    "id": "SIT-31",
    "area": "Phase 4: Behavioral & Human Connection",
    "trigger": "Phase 4: Weak 'Why this job / company' answers, robotic replies, or no 24-hour follow-up",
    "phase": "Phase 4",
    "diagnosis": "You reach final rounds, but answers sound robotic and you miss building a real human connection with the hiring manager.",
    "rootCause": "In final rounds, leaders hire people they trust to work with every day. Generic answers and zero follow-up lose to warmer candidates.",
    "actionableFix": "Prepare short STAR stories, research the team's real projects, listen actively, send a thank-you note within 24 hours, and ask the 5 Closing Questions: (1) \"What would success look like for someone in this position during the first 90 days?\" (2) \"What are the most important challenges the person joining this role will need to solve?\" (3) \"How does this team collaborate with other departments?\" (4) \"What qualities have made people successful in this position?\" (5) \"Is there anything about my experience or qualifications that you would like me to clarify before we conclude?\"",
    "exampleScript": "Closing Question: \"What would success look like for someone in this position during the first 90 days?\" + \"Is there anything about my experience or qualifications that you would like me to clarify before we conclude?\"",
    "exitKpi": "Strong hiring manager trust and 24-hour thank-you sent"
  },
  {
    "id": "SIT-32",
    "area": "Phase 4: Salary & Expectations",
    "trigger": "Phase 4: Salary, location, or sponsorship expectations causing late-stage friction",
    "phase": "Phase 4",
    "diagnosis": "Final rounds go well, then talks stall when pay, work location, or visa terms come up.",
    "rootCause": "Rigid demands, asking far above budget without market proof, or emotional negotiation makes teams worry about offer acceptance.",
    "actionableFix": "Research the real market pay range and set three numbers: target, acceptable, and minimum. Focus on total pay (base, bonus, stock, benefits). Share must-haves honestly while staying flexible where you can.",
    "exampleScript": "Script: \"Based on market data for this role, I am targeting $X-$Y in total pay. I am excited about this team and open to looking at the full package together.\"",
    "exitKpi": "Clean pay alignment with zero late surprises"
  },
  {
    "id": "SIT-33",
    "area": "Phase 4: Decision & Document Readiness",
    "trigger": "Phase 4: Offer delay, decision paralysis, or missing HR/reference documents",
    "phase": "Phase 4",
    "diagnosis": "Offers get delayed or pulled because decisions drag on, references are surprised, or HR forms miss deadlines.",
    "rootCause": "Waiting for an imaginary better offer or leaving ID proofs, visa papers, NDAs, and references unprepared slows down HR.",
    "actionableFix": "Set your decision rules before the offer arrives. Keep ID, visa, and degree papers ready, complete e-signatures on time, and brief 2-3 references in advance.",
    "exampleScript": "Reference prep: \"Hi [Name], I am in final rounds for [Role] at [Company]. Could I list you as a reference? Here are the 2 projects we worked on that I highlighted.\"",
    "exitKpi": "All HR forms and references ready within 24 hours"
  },
  {
    "id": "SIT-34",
    "area": "Phase 4: Career Gap or Job Hopping",
    "trigger": "Phase 4: Employment gaps or frequent job switches raising final-round concern",
    "phase": "Phase 4",
    "diagnosis": "Final interviewers hesitate because of gaps on your timeline or short stays at past jobs.",
    "rootCause": "Defensive answers or blaming past managers make leaders worry you might leave quickly again.",
    "actionableFix": "Explain transitions around skill growth, lessons learned, and your 2-3 year plan with this team. Never criticize past employers.",
    "exampleScript": "Script: \"I took time to build [Skill/Project] and am now looking for a 2-3 year home where I can grow and solve [Team Problem].\"",
    "exitKpi": "Clear, positive transition story in every final round"
  },
  {
    "id": "SIT-35",
    "area": "Phase 5: Offer Delayed / BGC / Joining Blocked",
    "trigger": "Offer received but delayed, blocked by background check, notice period, or visa/relocation",
    "phase": "Phase 4",
    "diagnosis": "You have an offer, but background checks, notice period, visa paperwork, or relocation is slowing down your start date.",
    "rootCause": "Mismatched dates on forms, unbriefed past HR/references, slow portal replies, or verbal promises not yet in writing.",
    "actionableFix": "Cross-check all job dates, titles, and degrees using only genuine history (never fabricate documents). Brief past HR and references, finish BGC/e-sign forms before deadlines, keep one fast reply channel with HR, and confirm visa/location terms in writing before resigning.",
    "exampleScript": "HR check-in: \"Hi [HR Name], I submitted all background check forms and alerted my references today. Please let me know right away if anything else is needed to keep our start date on track.\"",
    "exitKpi": "Clean background check and confirmed written start date"
  },
  {
    "id": "SIT-36",
    "area": "Phase 5: Offer Acceptance & Day-1 Readiness",
    "trigger": "Offer received — evaluating terms and preparing for Day 1 onboarding",
    "phase": "Phase 4",
    "diagnosis": "You have a job offer and need to review terms carefully, decide cleanly, and get ready for Day 1.",
    "rootCause": "Relying on verbal promises, overthinking decisions, or waiting until the last day to check laptop, login, and transition logistics.",
    "actionableFix": "Read the full written offer (pay, benefits, conditions) before accepting or resigning. Use a simple 4-part decision matrix (pay, growth, visa, team culture), plan a transition budget, and complete Day-1 equipment and onboarding checks early.",
    "exampleScript": "Checklist: 1. Written offer reviewed -> 2. Resignation timed cleanly -> 3. Transition budget set -> 4. Day-1 laptop/login tested early.",
    "exitKpi": "Smooth offer sign-off and zero Day-1 surprises"
  }
];

const PLAYBOOK_SPRINT_STEPS_BY_PHASE = {
  "Phase 1": [
    {
      "day": "Day 1",
      "focus": "Single-Column Plain Layout & JDC Acronym Repair",
      "tasks": "Convert resume to a strict 1-column linear plain-text layout (Arial/Calibri, 10-12pt, standard margins, no tables/columns/headers/footers). Keep 1 consistent master resume and pair all acronyms (e.g. 'Search Engine Optimization (SEO)', 'Continuous Integration and Continuous Delivery (CI/CD)').",
      "deliverable": "1 clean, consistent master resume with ATS score >= 80, 0 Skills-Only orphans, and verified acronym pairings.",
      "target": "1 Master Resume + 12 bullets upgraded"
    },
    {
      "day": "Day 2",
      "focus": "LinkedIn Boolean SEO & Recruiter Discovery",
      "tasks": "Rewrite Headline with 3 Boolean titles + top 4 tools; write a 3-paragraph About section with an email call-to-action; pin top 3 market skills; verify public custom URL.",
      "deliverable": "Headline: 'Role A | Role B | Core Stack | Top Metric' + clean /in/name URL.",
      "target": "Headline + About + Top 3 Skills live"
    },
    {
      "day": "Day 3",
      "focus": "Multi-Portal Setup & Job Channel Diversification",
      "tasks": "Setup direct application pipelines across Company Career Portals, LinkedIn, Dice, and CareerBuilder with target company lists. Diversify beyond single job boards.",
      "deliverable": "Multi-portal tracker with 30 target company career pages bookmarked (no relying on single job boards).",
      "target": "30 Target Company Portals Saved"
    },
    {
      "day": "Day 4",
      "focus": "High-Volume Multi-Portal Push & Autofill Audit",
      "tasks": "Submit 50+ applications across direct company portals and LinkedIn; audit every autofilled field in Workday, Greenhouse, and Lever to eliminate blank or automatic 'N/A' entries.",
      "deliverable": "Zero unverified autofill fields; 70%+ Direct Company Portal ratio logged in tracker.",
      "target": "50+ Multi-Portal Apps (70%+ Direct)"
    },
    {
      "day": "Day 5",
      "focus": "Hiring Manager & Team Engineer Direct Outreach",
      "tasks": "Send 15 tailored 50-word direct messages referencing the exact Job Req ID + 1 verified metric win to hiring managers and team leads.",
      "deliverable": "DM: 'Applied to Req #123. Improved [metric] by [X%] in [Tech Stack]—would love to connect.'",
      "target": "15 Targeted DMs sent"
    },
    {
      "day": "Day 6",
      "focus": "Rapid Email Assessment & OA Clearance",
      "tasks": "Audit and complete all pending email assessments and coding links immediately (within 24-48 hours); send prompt follow-up notes to recruiters with score confirmation.",
      "deliverable": "Zero neglected assessment emails; recruiter follow-up sent within 1 hour of completing test.",
      "target": "100% open OAs cleared + 10 follow-ups"
    },
    {
      "day": "Day 7",
      "focus": "Funnel Velocity & Callback Calibration",
      "tasks": "Review 7-day callback rates across company portals vs job boards; double down on highest-converting role titles and domain keywords.",
      "deliverable": "Weekly funnel dashboard: maintain 10-15 targeted apps/day pace (~70-100/wk) focused on role-aligned companies.",
      "target": "70-100 Targeted Apps; >= 5 Calls"
    }
  ],
  "Phase 2": [
    {
      "day": "Day 1",
      "focus": "Call Discipline & 15-30 Min Response SLA",
      "tasks": "Establish strict recruiter phone protocol: answer or return calls within 15-30 minutes; reply to emails within 1-2 hours; use quiet room and headset (never take calls while driving or distracted).",
      "deliverable": "Zero missed recruiter calls; fast response SLA so recruiters do not move to the next candidate.",
      "target": "15-30 Min Callback SLA Established"
    },
    {
      "day": "Day 2",
      "focus": "Resume-to-Voice Verification Sheet",
      "tasks": "Create a 1-page on-screen verification sheet containing exact employment dates, company names, job titles, 3 key metrics per role, and exact work authorization status.",
      "deliverable": "Verification sheet open on screen during every call so verbal answers match the resume 100% with zero hesitation.",
      "target": "1-Page Verification Sheet Ready"
    },
    {
      "day": "Day 3",
      "focus": "5-Part Project Explanation Framework",
      "tasks": "Structure your top 2 projects using the 5-Part formula: 1. Overview -> 2. Business Problem -> 3. Tech Stack -> 4. Your Exact Contribution -> 5. Business Results & Metrics.",
      "deliverable": "Rehearse walking through your flagship project in 2 minutes hitting all 5 parts without rambling.",
      "target": "2 Flagship Projects Structured in 5 Parts"
    },
    {
      "day": "Day 4",
      "focus": "PREP Method Behavioral & Phone Screen Drill",
      "tasks": "Practice answering behavioral and screening questions using PREP (Point -> Reason -> Example -> Point); eliminate filler words and defensive explanations.",
      "deliverable": "Record 2 timed mock screening rounds; verify every answer lands in 45-60 seconds.",
      "target": "2 Timed Mock Screens Recorded"
    },
    {
      "day": "Day 5",
      "focus": "Recruiter Follow-Up & Outreach Speed",
      "tasks": "Send professional thank-you follow-up email within 2-4 hours of screening calls; prepare 5-day polite follow-up email for pending status updates.",
      "deliverable": "Ready-to-use email templates: 2-4 hour post-call summary + 5-day polite status check.",
      "target": "100% calls followed up in 2-4h"
    },
    {
      "day": "Day 6",
      "focus": "Rapid Assessment & Screen Gate Prep",
      "tasks": "Take any technical assessment or quiz links immediately; practice 3 timed domain screening tests to guarantee 90%+ pass rate.",
      "deliverable": "No delayed assessment links; 100% test case pass on technical quizzes.",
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
      "focus": "Zero-Proxy & Independent Coding Fluency",
      "tasks": "Commit to 100% independent live coding (zero AI screen assistants or external proxies); practice structured verbal problem solving (Clarify -> Brute -> Optimize -> Test).",
      "deliverable": "Establish genuine confidence under live scrutiny without relying on shortcuts.",
      "target": "Zero-Proxy Live Coding Fluency"
    },
    {
      "day": "Day 2",
      "focus": "10-Area Company Research Checklist",
      "tasks": "Complete the 10-Area Research Checklist (Company, Product, Customers, Business Model, Tech Stack, JD Responsibilities, Team, Role Expectations, News, Industry Trends) before interviews.",
      "deliverable": "1-page company dossier + 60-second company overview pitch + LinkedIn outreach to 1-2 team engineers.",
      "target": "1 Full Company Dossier Completed"
    },
    {
      "day": "Day 3",
      "focus": "Contribution Matrix & Ownership Clarity",
      "tasks": "Map your technical achievements in a Contribution Matrix, cleanly separating what the team built from what code, schemas, and design decisions you personally owned.",
      "deliverable": "Eliminate all ambiguous 'we' phrasing; answer every technical panel question with confident 'I designed / I implemented' evidence.",
      "target": "Contribution Matrix for Top 2 Roles"
    },
    {
      "day": "Day 4",
      "focus": "Feynman Technique & Eliminating Fillers",
      "tasks": "Practice explaining complex distributed systems or data pipelines in simple, 5th-grade plain English; record and cut verbal fillers ('umm', 'actually', 'basically').",
      "deliverable": "Deliver clear 3-minute architectural explanations without confusing jargon or pauses.",
      "target": "3 Recorded Feynman Teardowns"
    },
    {
      "day": "Day 5",
      "focus": "Technical Interview Rig & Hardware Check",
      "tasks": "Audit your technical interview setup: eye-level HD webcam, directional microphone/headset, dual monitors, and phone 5G hotspot ready for instant failover.",
      "deliverable": "Zero technical glitches, echo, or connectivity drops during live coding rounds.",
      "target": "Interview Hardware Rig Certified"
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
    "executionPlan": "Week 1: Rebuild 1-column plain resume + top 15 market JD skills with acronym pairing + LinkedIn Boolean SEO. Weeks 2-4: Run multi-portal Direct ATS batching across company portals and job boards + 15 HM/alumni DMs/wk + rapid OA completion.",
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
    "objective": "Turn Recruiter Calls & Assessments into Technical Rounds",
    "executionPlan": "Audit Month 1 call conversion: double down on top-2 converting job titles/portals. Lock 60-sec pitch + comp script. Run 2 live coding/SQL/system mocks/wk + build 5 'I-owned' STAR stories.",
    "volumeMix": "Consistent direct applications + 60 DMs + 8 Tech Mocks",
    "milestoneGate": "Steady conversion from screens to technical rounds"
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
    "objective": "Clear Final Loops & Negotiate Multiple Offers",
    "executionPlan": "Keep baseline pipeline warm while shifting focus to System Design, VP Executive ROI, and Comp Negotiation. Accelerate parallel loops to stack competing offers.",
    "volumeMix": "Steady direct apps + Competing Final Loops",
    "milestoneGate": "Final Rounds converted into Written Offers"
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
 * Domain archetypes for tailoring actions, skills, metrics, and scripts.
 */
function resolveDomainStack(targetRole = '', verifiedSkills = [], missingSkills = []) {
  const roleLower = s59(targetRole).toLowerCase();
  const allSkillsStr = [...(Array.isArray(verifiedSkills)?verifiedSkills:[]), ...(Array.isArray(missingSkills)?missingSkills:[])].filter((s)=>typeof s==='string').join(' ').toLowerCase();

  const verifiedTools = (Array.isArray(verifiedSkills) ? verifiedSkills : [])
    .filter((x) => typeof x === 'string' && x.trim()).slice(0, 5);
  // Lane C grounding: domain from the role words themselves, in
  // specificity order. "Supply Chain Analyst" is not Data
  // Analytics (Snowflake/BigQuery leak), "Data Scientist" is not
  // generic data, and an unknown role is not Software Engineering.
  if (/\bsupply\s+chain\b|\berp\b|\bsap\b|\boracle\s+scm\b|\blogistics\b|\bprocurement\b|\binventory\b|\boperations\b/.test(roleLower)) {
    return {
      key: 'SUPPLY_CHAIN_OPS',
      label: 'Supply Chain & Operations',
      coreTools: verifiedTools.join(', ') || 'your proven operations tools',
      primaryTools: verifiedTools.length ? verifiedTools : ['your proven tools', 'your domain systems'],
      secondaryTools: 'the tools your target job posts name',
      projectExample: 'a process improvement from your own operations work, with the before and after numbers',
      metricExample: 'a real before-and-after number from your own work (time, cost, accuracy, or volume)',
      interviewFocus: 'walking through one operations problem end to end: situation, your part, result',
      dmFocus: 'sharing one concrete operations result from your recent work'
    };
  } else if (/\bai\b|\bml\b|machine learning|deep learning|\bnlp\b|computer vision|data scientist|data science|\bllm\b|\brag\b/i.test(roleLower)) {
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
  } else if (/\bdata\b|\banalyst\b|\banalytics\b|\bbi\b|business intelligence|tableau|power bi|\bsql\b/i.test(roleLower)) {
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
  } else if (/\bsoftware\b|\bdeveloper\b|\bengineer\b|\bfrontend\b|\bbackend\b|\bfull\s*stack\b/.test(roleLower)) {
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
  } else {
    // Unknown domain: tools come from the candidate, never invented.
    return {
      key: 'GENERAL',
      label: 'Your Target Role',
      coreTools: verifiedTools.join(', ') || 'your proven skills',
      primaryTools: verifiedTools.length ? verifiedTools : ['your proven skills', 'your domain tools'],
      secondaryTools: 'the skills your target job posts name',
      projectExample: 'one strong result from your recent work, told in plain words',
      metricExample: 'a real number from your own work (scope, time, cost, or result)',
      interviewFocus: 'telling your strongest work story clearly: problem, your part, result',
      dmFocus: 'sharing one concrete result from your recent work'
    };
  }
}

/**
 * Per-run randomized variant selector so even the same candidate
 * re-submitting the exact same resume gets naturally varied plain-English phrasing.
 */
function pickVariant(variants = [], seed = '') {
  if (!Array.isArray(variants) || variants.length === 0) return '';
  const runEntropy = `${seed || 'crafture'}|${Date.now()}|${Math.random()}`;
  let hash = 0;
  for (let i = 0; i < runEntropy.length; i++) {
    hash = (hash * 31 + runEntropy.charCodeAt(i)) >>> 0;
  }
  const randomOffset = Math.floor(Math.random() * variants.length);
  return variants[(hash + randomOffset) % variants.length];
}

function resolveCandidateAnchors(ctx = {}) {
  const rj = ctx.resumeJson || {};
  const exps = Array.isArray(rj.experience) ? rj.experience : (Array.isArray(rj.experiences) ? rj.experiences : []);
  const projs = Array.isArray(rj.projects) ? rj.projects : [];
  const latestCompany =
    (s59(ctx.presentCompany) || s59(exps[0]?.company) || s59(exps[0]?.employer) || s59(exps[0]?.companyName)).split('|')[0].trim() ||
    'your latest company';
  const topProject =
    (s59(projs[0]?.name) || s59(projs[0]?.title)).split('|')[0].trim() ||
    'your top project';
  const ans = ctx.answers || {};
  const fun = ctx.funnelDiagnosis || {};
  return {
    latestCompany,
    topProject,
    easyApplyPct: n59(fun.easyApplyPct ?? ans.easyApplyPct ?? 0),
    outreach: ans.outreach ?? ans.outreachWeekly ?? null,
    referralsMonth: ans.referralsMonth ?? null,
    targetedMatch: Array.isArray(ans.targetedMatchPct) ? ans.targetedMatchPct[0] : (ans.targetedMatchPct || ''),
    challenge: ans.frustration || ans.biggestChallenge || '',
  };
}

/**
 * Interpolates candidate-specific context tokens into text.
 * Replaces generic placeholders with concrete candidate details.
 */
function interpolateCandidateTokens(text, ctx = {}) {
  if (!text || typeof text !== 'string') return '';
  const role = s59(ctx.targetRole) || 'Software Engineer';
  // Lane C grounding: unknown stays unknown. Invented defaults
  // (Docker/AWS missing, Python/React verified, 12 calls, 1800
  // apps, 3-5 YOE) leaked into plans for candidates who never
  // said any of it.
  const yoe = (typeof ctx.experienceYears==='number' && ctx.experienceYears > 0)
    || (typeof ctx.experienceYears==='string' && ctx.experienceYears!=='' && ctx.experienceYears!=='0')
    ? `${ctx.experienceYears} YOE` : 'your experience level';
  const missing = (ctx.missingSkills && ctx.missingSkills.length > 0)
    ? ctx.missingSkills.slice(0, 5).join(', ')
    : 'the skills your target job posts ask for';
  const unverified = (ctx.skillsOnlyUnverified && ctx.skillsOnlyUnverified.length > 0)
    ? ctx.skillsOnlyUnverified.slice(0, 5).join(', ')
    : 'skills listed without work proof';
  const verified = (ctx.verifiedSkills && ctx.verifiedSkills.length > 0)
    ? ctx.verifiedSkills.slice(0, 5).join(', ')
    : 'your proven skills';
  const calls = n59(ctx.funnelDiagnosis?.calls90d) || 'your recent';
  const totalApps = n59(ctx.funnelDiagnosis?.totalApps90d) || 'your recent';
  const anchors = resolveCandidateAnchors(ctx);

  return text
    .replace(/\[Target Role\]|\[Role\]/gi, role)
    .replace(/\[YOE\]/gi, yoe)
    .replace(/\[Company\]/gi, anchors.latestCompany)
    .replace(/\[Project\]/gi, anchors.topProject)
    .replace(/\[Top Missing Skills\]/gi, missing)
    .replace(/\[Unverified Skills\]/gi, unverified)
    .replace(/\[Calls 90d\]/gi, String(calls))
    .replace(/\[Apps 90d\]/gi, String(totalApps))
    .replace(/\[EasyApplyPct\]/gi, `${anchors.easyApplyPct}%`)
    .replace(/\[Outreach\]/gi, anchors.outreach === null ? 'your outreach' : String(anchors.outreach))
    .replace(/\[Referrals\]/gi, anchors.referralsMonth === null ? 'your referrals' : String(anchors.referralsMonth));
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
  const workAuth = (s59(ans.workAuth) || s59(ans.visaStatus) || s59(ans.work_authorization) || s59(ans.visa)).toLowerCase();
  const rawRole = (s59(targetRole) || s59(ans.targetRole)).trim();
  const yoe = n59(experienceYears ?? ans.experienceYears ?? 0);
  
  const totalApps = n59(fun.totalApps90d ?? ans.totalApps90d ?? ans.applicationsSubmitted ?? ans.volume ?? 0);
  const calls = n59(fun.calls90d ?? ans.calls90d ?? ans.screeningCalls ?? ans.calls ?? 0);
  const tech = n59(fun.techRounds90d ?? ans.techRounds90d ?? ans.technicalInterviews ?? ans.tech ?? 0);
  const finalRounds = n59(fun.finalRounds90d ?? ans.finalRounds90d ?? ans.finalRounds ?? 0);
  const offers = n59(fun.offers90d ?? ans.offers90d ?? ans.offersReceived ?? ans.offers ?? 0);
  const easyApplyPct = n59(fun.easyApplyPct ?? ans.easyApplyPct ?? 0);
  
  const parseCountOrRange = (val) => {
    if (typeof val === 'number' && !isNaN(val)) return val;
    const str = (typeof val==='number'&&Number.isFinite(val)?String(val):s59(val)).trim();
    if (!str) return 0;
    const rangeMatch = str.match(/(\d+)\s*[–—-]\s*(\d+)/);
    if (rangeMatch) return Math.round((Number(rangeMatch[1]) + Number(rangeMatch[2])) / 2);
    const numMatch = str.match(/(\d+)/);
    return numMatch ? Number(numMatch[1]) : 0;
  };
  // Putting a {selected, note} object straight through String() made "[object object]"
  // and a situation match on the custom note never happened at all.
  const joinField = (val) => {
    const one = (v) => (v && typeof v === 'object'
      ? [v.selected, v.note, v.comment, v.value].filter((x) => typeof x === 'string').join(' ')
      : String(v || ''));
    return (Array.isArray(val) ? val.map(one).join(' ') : one(val)).toLowerCase();
  };

  const extHelp = joinField(ans.externalHelp || ans.external_help || ans.recruiter_type);
  const outreachAnswered = [ans.outreach, ans.outreachWeekly, ans.outreachCount, ans.dmsPerWeek]
    .some((v) => v !== undefined && v !== null && v !== '');
  const referralsAnswered = [ans.referralsMonth, ans.referrals, ans.referralsPerMonth]
    .some((v) => v !== undefined && v !== null && v !== '');
  const outreachWk = parseCountOrRange(ans.outreach ?? ans.outreachWeekly ?? ans.outreachCount ?? ans.dmsPerWeek ?? 0);
  const referralsMo = parseCountOrRange(ans.referralsMonth ?? ans.referrals ?? ans.referralsPerMonth ?? 0);
  const targetedMatchText = joinField(ans.targetedMatchPct || ans.matchPreference || '');
  const targetedMatchPctNum = parseCountOrRange(ans.targetedMatchPct);
  const outreachType = joinField(ans.outreachType || ans.outreachStrategy);
  const interviewIssue = joinField([ans.biggestChallenge, ans.frustration, ans.biggestProblem, ans.customFrustration, ans.interviewFriction, ans.interviewStruggle, ans.interview_challenge].filter(Boolean));
  const pastFixes = joinField(ans.alreadyTried || ans.pastFixes || ans.pastModifications);
  const channels = joinField(ans.searchMethods || ans.jobChannels || ans.jobBoards);

  // Helper to add a matched situation with interpolation
  const addMatch = (sitId, customReason = '') => {
    const base = PLAYBOOK_SITUATIONS.find(s => s.id === sitId);
    if (!base) return;
    if (matched.some(m => m.id === sitId)) return; // no duplicates

    const ctx = {
      targetRole: rawRole,
      experienceYears: yoe,
      answers: ans,
      resumeJson,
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

  if (
    ans.matchPreference === 'broad' ||
    ans.sprayAndPray === true ||
    targetedMatchText.includes('under 20') ||
    targetedMatchText.includes('20%–49%') ||
    targetedMatchText.includes('20-49') ||
    targetedMatchText.includes('broad') ||
    targetedMatchText.includes('everywhere') ||
    (targetedMatchPctNum > 0 && targetedMatchPctNum < 50) ||
    (keywordAlignment?.matchRate && keywordAlignment.matchRate < 45)
  ) {
    addMatch('SIT-10', 'Low JD tailoring (<50% match) or applying broadly without matching job keywords.');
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
  // Lane C: unanswered outreach/referrals are unknown, not zero.
  // The old default made SIT-16 fire for nearly every candidate.
  if ((outreachAnswered && outreachWk < 6) || (referralsAnswered && referralsMo <= 1)
    || ans.outreachVolume === 'low' || ans.outreachActive === false) {
    addMatch('SIT-16', `Low direct outreach (${outreachAnswered ? `${outreachWk}/wk` : 'not stated'}) and referral volume (${referralsAnswered ? `${referralsMo}/mo` : 'not stated'}).`);
  }

  if (outreachType.includes('generic') || ans.outreachTemplated === true) {
    addMatch('SIT-17', "Sending generic 'Please refer me' messages without a specific 2-line value thesis.");
  }

  // -------------------------------------------------------------
  // Q8-Q9: 90-Day Funnel Phase Diagnosis (SIT-18 to SIT-21 + Phase 4/5)
  // -------------------------------------------------------------
  const phase = fun.phase || '';
  const hasFunnelData = totalApps > 0 || calls > 0 || tech > 0 || finalRounds > 0 || offers > 0;
  const joiningStatus = (s59(ans.funnel90d?.joiningStatus) || s59(ans.joiningStatus)).toLowerCase();
  const screensAndAssessments = calls + n59(fun.assessments90d ?? ans.assessments ?? ans.funnel90d?.assessments ?? 0) + n59(fun.aiInterviews90d ?? ans.aiInterviews ?? ans.funnel90d?.aiInterviews ?? 0);
  if ((phase === 'Phase 4' && hasFunnelData) || finalRounds >= 5) {
    addMatch('SIT-21', `Phase 4 Focus: ${finalRounds} final loops reached with ${offers} offers. Executive presence, behavioral depth, or salary negotiation friction.`);
    addMatch('SIT-31', 'Phase 4 Behavioral & Human Connection: Prepare structured stories, 5 Closing Questions, and 24-hour thank-you follow-ups.');
    if (interviewIssue.includes('salary') || interviewIssue.includes('comp') || interviewIssue.includes('visa') || interviewIssue.includes('negotiate') || interviewIssue.includes('behavior')) {
      addMatch('SIT-32', 'Phase 4 Salary & Expectations: Align on target/acceptable/minimum total pay and non-negotiables calmly.');
    }
    if (pastFixes.includes('nothing') || interviewIssue.includes('offer') || interviewIssue.includes('delay') || finalRounds >= 5) {
      addMatch('SIT-33', 'Phase 4 Decision & Document Readiness: Pre-brief references and keep ID/visa/HR forms ready.');
    }
    if (ans.hasCareerGap === true || ans.careerGapMonths >= 6 || resumeJson?.hasCareerGap === true || interviewIssue.includes('gap') || interviewIssue.includes('switch')) {
      addMatch('SIT-34', 'Phase 4 Career Gap / Job-Hopping: Frame transitions around growth and 2-3 year direction without criticizing past employers.');
    }
  } else if ((phase === 'Phase 3' && hasFunnelData) || tech > 16 || (tech >= 16 && finalRounds >= 4)) {
    addMatch('SIT-20', `Phase 3 Focus: ${tech} technical rounds converted to ${finalRounds} final rounds. Live coding or architecture explanation gap.`);
  } else if ((phase === 'Phase 2' && hasFunnelData) || screensAndAssessments >= 36 || tech >= 13) {
    addMatch('SIT-19', `Phase 2 Focus: ${calls} screening calls and ${screensAndAssessments - calls} assessments converted to ${tech} technical rounds. Screening story or pitch gap.`);
  } else if (hasFunnelData && screensAndAssessments <= 35 && tech <= 12) {
    // Lane C: no funnel answers = no Phase 1 diagnosis invented.
    addMatch('SIT-18', `Phase 1 Focus: ${totalApps} applications generated ${calls} calls and ${screensAndAssessments - calls} assessments. ATS parse or keyword deficit.`);
  }

  // -------------------------------------------------------------
  // Phase 5 Offer-to-Joining Dynamic Trigger (without changing 4-Phase label)
  // -------------------------------------------------------------
  if (joiningStatus.includes('delayed') || joiningStatus.includes('blocked')) {
    addMatch('SIT-35', 'Offer Delayed / Joining Blocked: Resolve BGC date/title verification, notice period, visa/relocation terms, and HR communication.');
  } else if (offers > 0 || joiningStatus.includes('offer received') || joiningStatus.includes('onboarding')) {
    addMatch('SIT-36', 'Offer Received: Review written terms, use a 4-part decision matrix, set transition budget, and complete Day-1 readiness checks.');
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

  // Lane C: zero matched situations is an honest result; the old
  // fallback invented unproven-skills + Phase 1 diagnoses.

  return matched;
}

/**
 * Builds 3 concrete, non-generic steps (20-35 words each) for each day of the 7-day sprint.
 */
function buildThreeStepsForDay(phaseKey, dayIdx, domain, yoeTier, isVisa, highEasyApply, ctx = {}) {
  const role = s59(ctx.targetRole) || 'Software Engineer';
  const cleanRole = role.replace(/[^a-zA-Z0-9 ]/g, ' ').trim();
  const topTool = domain.primaryTools[0] || 'Core Stack';
  const secondTool = domain.primaryTools[1] || 'Cloud Architecture';
  const missingText = (ctx.missingSkills && ctx.missingSkills.length > 0)
    ? ctx.missingSkills.slice(0, 3).join(', ')
    : `${topTool}, ${secondTool}`;
  const anchors = resolveCandidateAnchors(ctx);
  const seed = `${role}|${anchors.latestCompany}|${ctx.funnelDiagnosis?.totalApps90d || 0}|${ctx.experienceYears || 3}|${ctx.variationSeed || Date.now()}|${Math.random()}`;

  if (phaseKey === 'Phase 1') {
    switch (dayIdx) {
      case 0: // Day 1
        return [
          pickVariant([
            `Convert your resume to a clean 1-column layout (Arial or Calibri, 10-12pt) with zero tables, text boxes, or columns.`,
            `Switch to a simple 1-column plain-text resume layout (no tables, icons, or sidebars) so ATS scanners read every line cleanly.`,
            `Rebuild your resume into a single-column format with standard headings so automated scanners never skip your ${anchors.latestCompany} work.`
          ], seed + 'd1a'),
          `Pair all acronyms with full spelled-out names (e.g. 'Search Engine Optimization (SEO)', 'Continuous Integration and Continuous Delivery (CI/CD)') so ATS parsers match both forms.`,
          `Missing market skills (${missingText}) do not go into your ${anchors.latestCompany} bullets as proof you do not have. Learn the basics first, build one honest proof, then add the line.`
        ];
      case 1: // Day 2
        return [
          `Rewrite top 5 achievement bullets using STAR Method (Situation, Task, Action, Result) with verified production numbers and metrics.`,
          `Embed concrete domain metrics like ${domain.metricExample} into your most recent role to prove quantifiable business impact and scale.`,
          `Remove passive phrases like "worked on" or "responsible for" and replace them with strong active engineering verbs like "architected", "deployed", or "automated".`
        ];
      case 2: // Day 3
        return [
          `Build a multi-portal tracking pipeline across Company Career Portals, LinkedIn, Dice, Monster, and CareerBuilder with 30 target company career pages.`,
          `Weave secondary technical competencies like ${domain.secondaryTools} directly into existing project bullets rather than leaving them isolated in keyword lists.`,
          `Ensure every primary technology keyword appears at least 2 to 3 times across summary, experience, and projects for ATS frequency weighting.`
        ];
      case 3: // Day 4
        return [
          `Update your LinkedIn headline to a searchable format (${cleanRole} | ${topTool} | ${secondTool} | Open to Work) so recruiter Boolean searches find you.`,
          `Write a 3-paragraph About summary highlighting your total years of experience, core technical stack, and measurable career outcomes with an email CTA.`,
          `Audit all autofilled fields in job applications (Workday, Greenhouse, Lever) to fix blank entries or automatic 'N/A' errors.`
        ];
      case 4: // Day 5
        return [
          `Build a target company tracker of 30 actively hiring organizations in your domain using LinkedIn Search, Apollo, and ${isVisa ? 'USCIS E-Verify databases' : 'industry job trackers'}.`,
          `Identify 2 hiring managers, engineering directors, or lead recruiters per target company and record their verified profile URLs and open req IDs.`,
          `Send 5 personalized 50-word direct messages to hiring managers referencing the specific job requisition ID and your core domain expertise.`
        ];
      case 5: // Day 6
        return [
          `Audit and complete all pending email assessments and coding links immediately (within 24-48 hours) rather than letting them linger in your inbox.`,
          `Send a prompt 2-sentence confirmation message to the recruiter confirming 100% test cases passed and reiterating fit for the role.`,
          highEasyApply
            ? `Stop submitting quick one-click Easy Apply applications completely and redirect 70% of your weekly application volume to direct corporate ATS portals.`
            : `Submit 10 customized applications directly via company career portals and major platforms using JDC keyword tailoring.`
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
          `Establish strict recruiter phone protocol: answer or return recruiter calls within 15-30 minutes and reply to recruiter emails within 1-2 hours.`,
          `Ensure all phone screens are taken in a quiet room with a dedicated headset (never take calls while driving, walking, or distracted).`,
          `Deliver a calm, confident tone and avoid sounding rushed, anxious, or defensive on initial screening questions.`
        ];
      case 1: // Day 2
        return [
          `Create a 1-page on-screen Resume-to-Voice verification sheet with exact employment dates, company names, job titles, and work authorization status.`,
          `List 3 verifiable metric achievements for each role on the cheat sheet so spoken answers match the written resume 100% with zero hesitation.`,
          `Keep the verification sheet open on your second monitor during every call to eliminate date mismatches or stumbling on basic timeline questions.`
        ];
      case 2: // Day 3
        return [
          `Structure your top 2 projects using the 5-Part formula: 1. Overview -> 2. Business Problem -> 3. Tech Stack -> 4. Your Contribution -> 5. Results & Metrics.`,
          `Practice walking through the flagship project (${domain.projectExample}) in 2 minutes hitting all 5 parts without rambling about irrelevant details.`,
          `Highlight ${topTool} and ${secondTool} as key architectural choices and explain why they solved the core business problem.`
        ];
      case 3: // Day 4
        return [
          `Practice answering behavioral and screening questions using PREP (Point -> Reason -> Example -> Point) to deliver structured 45-60 second answers.`,
          `Rehearse answers for "why are you looking to leave your current role" emphasizing growth and technical scope rather than compensation or frustration.`,
          `Record 2 solo 15-minute timed recruiter screen practices on your phone or laptop and play them back to catch filler words ('umm', 'like') and check your pacing.`
        ];
      case 4: // Day 5
        return [
          `Send a concise, professional thank-you follow-up email within 2-4 hours of every screening call summarizing your relevant fit in 2 bullets.`,
          `Prepare a polite 5-day follow-up email template to check status on stalled or ghosted recruiter conversations.`,
          `Benchmark market compensation bands on Levels.fyi for ${cleanRole} at your experience level to state salary expectations cleanly without hesitation.`
        ];
      case 5: // Day 6
        return [
          `Complete any technical screening quiz or assessment links immediately upon receipt with 100% test case coverage.`,
          `Practice 3 timed domain screening exercises focusing on core concepts in ${topTool} to guarantee rapid pass rates.`,
          `Prepare 3 insightful questions to ask recruiters regarding team technical challenges, release cadence, and engineering priorities.`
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
          `Commit to 100% zero-proxy independent coding fluency—never use AI screen assistants, secondary helpers, or external proxies during live rounds.`,
          `Follow the 4-step think-aloud protocol: 1. Clarify constraints -> 2. State brute force approach -> 3. Optimize Big-O -> 4. Implement cleanly and trace test cases.`,
          `Practice verbalizing your thought process out loud while solving live problems: ${domain.interviewFocus}.`
        ];
      case 1: // Day 2
        return [
          `Complete the 10-Area Company Research Checklist (Company, Product, Customers, Business Model, Tech Stack, JD Responsibilities, Team, Role Expectations, News, Trends).`,
          `Formulate a crisp 60-second company pitch showing deep understanding of their product architecture and market challenges.`,
          `Send a brief, polite networking message on LinkedIn to 1-2 senior engineers on the target team expressing genuine interest in their tech stack.`
        ];
      case 2: // Day 3
        return [
          `Map your technical achievements in a Contribution Matrix, cleanly separating what the team built from what code, schemas, and design decisions you personally owned.`,
          `Eliminate all ambiguous 'we' phrasing and practice answering technical panel questions with confident 'I designed / I implemented' evidence.`,
          `Create a 1-page architecture diagram for your primary project (${domain.projectExample}) detailing distributed design decisions and storage trade-offs.`
        ];
      case 3: // Day 4
        return [
          `Practice the Feynman Technique: explain complex distributed systems or data pipelines in simple, 5th-grade plain English without confusing jargon.`,
          `Record your architectural teardown and strictly eliminate verbal crutches and fillers ('umm', 'actually', 'basically').`,
          `Rehearse distributed failure scenarios such as cache stampedes, database read replica lag, and network partition handling.`
        ];
      case 4: // Day 5
        return [
          `Audit your technical interview setup: eye-level HD webcam, directional microphone/headset, dual monitors, and phone 5G hotspot ready for instant failover.`,
          `Test screen-sharing and coding environments in browser-based interview platforms (CoderPad, HackerRank, CodeSignal) to ensure zero friction.`,
          `Prepare talking points on how you monitored production services using Prometheus, Datadog, or CloudWatch metrics.`
        ];
      case 5: // Day 6
        return [
          `Drill 3 timed problem-solving exercises under a 30-minute timer, explicitly writing test cases for edge cases (null inputs, empty collections, scale boundaries).`,
          `Analyze the Big-O time and space complexity for each solution and explain potential optimization paths out loud.`,
          `Refactor the code into production-grade modular functions with clear input contracts and clean error handling.`
        ];
      case 6: // Day 7
        return [
          `Send high-signal technical follow-up notes after panels referencing specific architecture points discussed during the interview.`,
          `Evaluate technical interview pass rates and isolate areas where code explanation or system design questions felt unpolished.`,
          `Lock readiness for Final Onsite loops with zero unresolved technical questions.`
        ];
      default:
        return [
          `Solve 2 timed algorithmic or domain problem sets while verbalizing reasoning out loud.`,
          `Review distributed system design fundamentals including caching, sharding, and message queues.`,
          `Run a solo self-recorded 30-minute technical walkthrough and review where your explanation needs clearer structure.`
        ];
    }
  } else {
    // Phase 4
    switch (dayIdx) {
      case 0: // Day 1
        return [
          `Research the company, team, and recent projects, and write down clear answers to "Why this job?", "Why this company?", and "Why are you leaving?".`,
          `Prepare your 5 Closing Questions to ask final interviewers, starting with: "What would success look like for someone in this position during the first 90 days?".`,
          `Include: "Is there anything about my experience or qualifications that you would like me to clarify before we conclude?" so you catch doubts early.`
        ];
      case 1: // Day 2
        return [
          `Practice 5 short STAR stories showing how you solved hard problems, worked with teams, and handled disagreements without sounding scripted.`,
          `Frame each story around simple business results like money saved, faster delivery, or happier users.`,
          `Prepare a calm, honest 2-sentence explanation for any job switch or career gap focused on growth and your 2-3 year plan, without blaming past employers.`
        ];
      case 2: // Day 3
        return [
          `Look up real market pay for ${cleanRole} and write down three numbers: your target pay, acceptable pay, and walk-away minimum.`,
          `Look at the full pay package (base pay, bonus, stock, benefits, and remote/hybrid flexibility) instead of arguing over one number.`,
          `Share your must-haves (like visa sponsorship or location) calmly and honestly while staying flexible where you can.`
        ];
      case 3: // Day 4
        return [
          `Run a 30-minute solo self-recorded mock final interview practicing warm, active listening and natural answers.`,
          `Write a simple 1-page plan for your first 30, 60, and 90 days showing how you will learn fast and help the team.`,
          `Send a short, thoughtful thank-you email within 24 hours after every final interview mentioning one topic you discussed.`
        ];
      case 4: // Day 5
        return [
          `Write down your exact decision rules (pay, growth, visa, team culture) before an offer arrives so you do not delay or stall.`,
          `Gather your ID proofs, degree papers, and visa documents in one folder so you never miss HR form or e-signature deadlines.`,
          `Double-check that your resume job dates and titles match your real payroll records 100% (never guess or make up dates).`
        ];
      case 5: // Day 6
        return [
          `Contact 2-3 former managers or senior teammates and ask permission before listing them as references.`,
          `Send each reference a 1-page summary of the role and the 2 projects you talked about most in interviews.`,
          `Confirm their best email and phone number so background checks move fast with zero surprises.`
        ];
      case 6: // Day 7
        return [
          `Review every detail of any written offer (base pay, bonus, benefits, start date, contingencies) before you accept or resign.`,
          `If negotiating, make one polite, data-backed request focused on total pay and keep one clear communication channel with HR.`,
          `Once signed, plan your resignation timing, notice period, and Day-1 setup checks early.`
        ];
      default:
        return [
          `Practice warm behavioral stories, the 5 Closing Questions, and send thank-you notes within 24 hours.`,
          `Set your target, acceptable, and minimum pay numbers and share must-haves calmly.`,
          `Brief 2-3 references and prepare genuine ID, degree, and visa documents early.`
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
    : '';

  if (phaseKey === 'Phase 1') {
    return [
      {
        title: `Add Numbers and Results to Your Top 5 ${topTool} Bullets`,
        category: 'Resume Numbers & Results',
        whyItMatters: `Recruiters scan ${cleanRole} resumes in 7 seconds. ${topTool} bullets without numbers get skipped immediately.`,
        whatToDo: `Rewrite your top 5 work experience bullets using clear action verbs, real numbers, and ${topTool} proof.`,
        steps: [
          `Rewrite your 5 most recent work experience bullets using the STAR Method: Situation, Task, Action, and measurable Result.`,
          `Embed verifiable domain proof such as ${domain.metricExample} to substantiate your technical claims with concrete scale.`,
          `Remove passive phrases like "worked on" or "responsible for" and replace them with strong active engineering verbs like "architected", "deployed", or "automated".`
        ],
        resourceTool: 'Crafture STAR Achievement Formatter',
        duration: '2–3 hours',
        successMetric: '100% of top role bullets contain verified hard numbers ($ or %)',
        roiScore: 95
      },
      {
        title: highEasyApply
          ? 'Stop Easy Apply and Apply on Company Sites'
          : 'Apply on Company Sites and Message Hiring Managers',
        category: 'Application Method',
        whyItMatters: highEasyApply
          ? 'Easy Apply has hundreds of applicants per job. Applying directly gets 4x more calls.'
          : 'Applying on company career sites and messaging managers gets 4x more callbacks.',
        whatToDo: highEasyApply
          ? 'Shift at least 70% of outbound job search volume from one-click job boards to direct company ATS career portals and targeted manager DMs.'
          : 'Identify 30 target company career portals and submit tailored applications using JDC keyword tailoring.',
        steps: [
          highEasyApply
            ? `Stop using 1-click Easy Apply completely and redirect 70% of outbound volume to direct corporate ATS portals.`
            : `Submit all applications directly through corporate ATS portals (Workday, Greenhouse, Lever) and major platforms using JDC keyword tailoring.`,
          `Build a list of 25 engineering managers and recruiters at target firms using LinkedIn boolean searches and Apollo.`,
          `Send 5 concise, 50-word direct messages weekly to hiring leads referencing the specific job requisition ID and your core domain expertise.`
        ],
        resourceTool: 'Target Portal Tracker & InMail Framework',
        duration: '45 mins / day',
        successMetric: 'Direct portal submission rate >= 70% with 5+ manager DMs sent weekly',
        roiScore: 90
      },
      {
        title: missingText ? `Match ${missingText.split(',')[0].trim()} Keywords in a Clean 1-Column Layout` : `Use a Clean 1-Column Layout for ${cleanRole} Keywords`,
        category: 'Resume Layout & ATS Safety',
        whyItMatters: 'Tables, two columns, and text boxes confuse resume scanners and cause them to drop your application.',
        whatToDo: `Convert your resume to a clean 1-column layout and add missing job skills (${missingText}) into your job bullets.`,
        steps: [
          `Strip all multi-column text tables, visual rating bars, and graphics, converting the document into a strict single-column ATS layout.`,
          `Pair all acronyms with their full written names (e.g. 'Search Engine Optimization (SEO)', 'Continuous Integration and Continuous Delivery (CI/CD)') for maximum search safety.`,
          `Weave high-frequency market keywords like ${missingText} directly into project descriptions rather than leaving them isolated in skills lists.`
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
        title: `Practice Your 1-Minute Intro Pitch for ${cleanRole}`,
        category: 'Phone Call Intro',
        whyItMatters: 'Recruiters decide whether to move you forward in the first 90 seconds. Rambling answers get you rejected.',
        whatToDo: `Practice a 1-minute verbal intro highlighting your target role, ${topTool} skills, and top project win.`,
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
        title: 'Answer Calls Fast and Keep a 1-Page Fact Sheet Open',
        category: 'Phone Call Routine',
        whyItMatters: 'Slow replies or mixing up your job dates on the phone will get you disqualified right away.',
        whatToDo: 'Establish a 15-30 minute callback response protocol and keep an on-screen verification sheet during all recruiter conversations.',
        steps: [
          `Answer or return all recruiter calls within 15-30 minutes and reply to recruiter emails within 1-2 hours in a quiet room with a headset.`,
          `Keep a 1-page verification sheet on screen containing exact dates, company names, titles, 3 key metrics per role, and work authorization status.`,
          `Rehearse deflecting early compensation anchors cleanly: "I am targeting competitive market rates for senior roles, currently $X–$Y base."`
        ],
        resourceTool: 'Resume-to-Voice Verification Sheet',
        duration: '1 hour',
        successMetric: 'Zero disqualifications due to response delay or timeline hesitation',
        roiScore: 90
      },
      {
        title: 'Explain Projects in 5 Simple Steps',
        category: 'Storytelling',
        whyItMatters: 'Recruiters want to hear what YOU personally built, not just what your team did.',
        whatToDo: 'Structure projects into 5 clear parts (Overview, Problem, Stack, Contribution, Results) and use PREP for behavioral questions.',
        steps: [
          `Structure your top 2 projects using the 5-Part formula: Overview -> Business Problem -> Tech Stack -> Your Contribution -> Results.`,
          `Apply the PREP method (Point, Reason, Example, Point) to all behavioral questions to deliver crisp, focused 60-second answers.`,
          `Send a professional thank-you follow-up email within 2-4 hours of every screening call summarizing your relevant fit in 2 bullets.`
        ],
        resourceTool: '5-Part Project & PREP Framework',
        duration: '2–3 hours',
        successMetric: 'Screen-to-technical round conversion rate >= 40%',
        roiScore: 85
      }
    ];
  } else if (phaseKey === 'Phase 3') {
    return [
      {
        title: `Solve Live Problems Out Loud by Yourself`,
        category: 'Live Problem Solving',
        whyItMatters: 'Interviewers care most about how you think through problems and explain your choices out loud.',
        whatToDo: `Practice solving live technical challenges out loud without any external assistance: ${domain.interviewFocus}.`,
        steps: [
          `Commit to 100% zero-proxy independent live coding, verbalizing your thought process out loud: ${domain.interviewFocus}.`,
          `Follow the 4-step think-aloud protocol: clarify constraints and edge cases, explain brute force, optimize Big-O, and trace test inputs.`,
          `Set a strict 20-minute timer and solve practical domain problem sets without consulting documentation or autocomplete.`
        ],
        resourceTool: 'Technical Problem-Solving Framework',
        duration: '1 hour / day',
        successMetric: 'Technical round pass rate >= 65%',
        roiScore: 95
      },
      {
        title: 'Research the Company and Prepare a 1-Minute Pitch',
        category: 'Company Preparation',
        whyItMatters: 'Senior teams reject candidates who know nothing about their product or technical challenges.',
        whatToDo: `Complete the 10-Area Research Checklist and prepare a 60-second company pitch before every technical interview.`,
        steps: [
          `Complete the 10-Area Research Checklist (Company, Product, Customers, Business Model, Tech Stack, JD Responsibilities, Team, Role Expectations, News, Trends).`,
          `Formulate a 60-second company pitch demonstrating deep understanding of their product challenges and engineering architecture.`,
          `Send a brief, polite networking message on LinkedIn to 1-2 senior engineers on the target team expressing genuine interest in their tech stack.`
        ],
        resourceTool: '10-Area Company Research Checklist',
        duration: '2 hours',
        successMetric: 'Clear pass signal on company alignment and engineering culture fit',
        roiScore: 90
      },
      {
        title: 'Show What You Built and Explain Systems Simply',
        category: 'Simple Technical Explanations',
        whyItMatters: 'Using confusing jargon or saying "we" instead of "I" makes engineers doubt your skills.',
        whatToDo: 'Map your individual ownership in a Contribution Matrix and practice the Feynman Technique to explain complex systems simply.',
        steps: [
          `Map technical achievements in a Contribution Matrix, cleanly separating team scope from the code, schemas, and design decisions you personally owned.`,
          `Practice explaining complex distributed systems or data pipelines in simple, 5th-grade plain English, eliminating verbal fillers.`,
          `Certify your technical interview setup: eye-level HD webcam, directional microphone/headset, dual monitors, and phone 5G hotspot ready.`
        ],
        resourceTool: 'Contribution Matrix & Feynman Teardown',
        duration: '2–3 hours',
        successMetric: 'Unanimous senior engineering panel pass on individual ownership and architecture defense',
        roiScore: 85
      }
    ];
  } else {
    // Phase 4 (and Offer-to-Joining dynamic override when offer/delay is present)
    const cleanRole = (s59(targetRole) || 'Software Engineer').replace(/[^a-zA-Z0-9 ]/g, ' ').trim();
    const joinStatus = (s59(ctx.answers?.funnel90d?.joiningStatus) || s59(ctx.answers?.joiningStatus)).toLowerCase();
    const offerCount = n59(ctx.funnelDiagnosis?.offers90d ?? ctx.answers?.funnel90d?.offers ?? ctx.answers?.offers ?? 0);

    if (joinStatus.includes('delayed') || joinStatus.includes('blocked')) {
      return [
        {
          title: 'Clear Background Verification & HR Forms Fast',
          category: 'Background Check & Docs',
          whyItMatters: 'Date mismatches, missing e-signatures, or surprised past HR contacts are the #1 reason offers get delayed.',
          whatToDo: 'Verify all past job dates, titles, and degrees using genuine history, brief references, and finish BGC portal forms early.',
          steps: [
            `Cross-check every job date, title, and degree against your real records (provide only genuine history and never fabricate documents).`,
            `Alert your previous HR team and 2-3 references in advance so they respond quickly when the background check team calls.`,
            `Watch your background check portal daily and complete all e-signatures, ID uploads, and NDA forms before deadlines.`
          ],
          resourceTool: 'BGC & Document Readiness Checklist',
          duration: '1–2 hours',
          successMetric: 'Zero background check holds or missing HR forms',
          roiScore: 98
        },
        {
          title: 'Manage Notice Period, Visa & Location Terms in Writing',
          category: 'Joining & Logistics',
          whyItMatters: 'Verbal promises about start dates, sponsorship, or remote work often fall apart if not written down before you resign.',
          whatToDo: 'Confirm written sponsorship and work-location terms before resigning, and agree on your notice period and start date.',
          steps: [
            `Review your full written offer (pay, benefits, contingencies, visa sponsorship, and onsite/hybrid/remote terms) before giving notice.`,
            `Plan your resignation cleanly and negotiate an early release or revised start date transparently if needed.`,
            `Confirm relocation, housing, or travel logistics early so nothing blocks your first day.`
          ],
          resourceTool: 'Written Offer & Relocation Checklist',
          duration: '1 hour',
          successMetric: 'Written start date and work terms confirmed',
          roiScore: 94
        },
        {
          title: 'Keep One Clear Communication Channel with HR',
          category: 'HR Follow-Up',
          whyItMatters: 'Slow or scattered email replies make HR think you lost interest or are hiding a problem.',
          whatToDo: 'Reply quickly on one clean email thread with HR and the hiring manager, and flag any genuine delay right away.',
          steps: [
            `Use one responsive email thread with HR and the hiring manager so no questions or document requests get lost.`,
            `Notify HR immediately if a third-party transcript or past employer verification is taking extra days.`,
            `Prepare your Day-1 laptop, login, and onboarding checks ahead of your confirmed start date.`
          ],
          resourceTool: 'HR Check-In Template',
          duration: '30 mins / day',
          successMetric: 'Fast HR replies and smooth Day-1 start',
          roiScore: 88
        }
      ];
    }

    if (offerCount > 0 || joinStatus.includes('offer received') || joinStatus.includes('onboarding')) {
      return [
        {
          title: 'Review Full Written Offer & Use a Decision Matrix',
          category: 'Offer Evaluation',
          whyItMatters: 'Waiting too long for an imaginary better offer or trusting verbal promises can cost you a great role.',
          whatToDo: 'Read the full written offer and score it on pay, growth, visa support, and team culture to decide cleanly.',
          steps: [
            `Read the full written offer (base pay, bonus, benefits, and any contingencies) instead of relying on verbal promises.`,
            `Score the role on a simple 4-part decision matrix (pay, growth, visa stability, team culture) to avoid decision paralysis.`,
            `If negotiating, make one calm, data-backed ask on total pay and reply before the offer deadline.`
          ],
          resourceTool: '4-Part Offer Decision Matrix',
          duration: '1–2 hours',
          successMetric: 'Confident offer decision before deadline',
          roiScore: 96
        },
        {
          title: 'Timing Your Resignation & Background Check Prep',
          category: 'BGC & Resignation',
          whyItMatters: 'Resigning before reading contingencies or leaving references unbriefed can create unnecessary stress.',
          whatToDo: 'Check offer contingencies, brief references, verify real job dates, and give notice cleanly.',
          steps: [
            `Verify your past job dates, titles, and degrees using genuine records and finish all e-signatures and HR forms on time.`,
            `Brief 2-3 references and previous HR contacts so background verification finishes smoothly.`,
            `Give notice cleanly after confirming written terms and align on your exact start date.`
          ],
          resourceTool: 'Offer-to-Joining Checklist',
          duration: '1–2 hours',
          successMetric: 'Smooth resignation and fast BGC clearance',
          roiScore: 92
        },
        {
          title: 'Complete Transition Budget & Day-1 Readiness Checks',
          category: 'Day-1 Readiness',
          whyItMatters: 'Planning your budget and checking laptop/login details early lets you start Day 1 calm and focused.',
          whatToDo: 'Set a transition budget, confirm onsite/hybrid/remote logistics, and test Day-1 onboarding steps early.',
          steps: [
            `Set a simple transition budget covering any gap between paychecks, relocation, or commuting costs.`,
            `Confirm your work setup (onsite, hybrid, or remote) and shipping address for your work laptop.`,
            `Complete all pre-start HR portal tasks and test your login details before Day 1.`
          ],
          resourceTool: 'Day-1 Readiness Checklist',
          duration: '1 hour',
          successMetric: 'Zero Day-1 blockers',
          roiScore: 86
        }
      ];
    }

    return [
      {
        title: 'Build Real Human Connection & Ask the 5 Closing Questions',
        category: 'Final Interview Connection',
        whyItMatters: 'In final rounds, leaders hire people they trust and want to work with every day, not robotic answer machines.',
        whatToDo: 'Prepare honest stories for "Why this job?", ask the 5 Closing Questions, and send a 24-hour thank-you note.',
        steps: [
          `Research the company and team, and practice natural answers to "Why this job?", "Why this company?", and "Why are you leaving?".`,
          `Ask key Closing Questions like "What would success look like for someone in this position during the first 90 days?" and "Is there anything about my experience or qualifications that you would like me to clarify before we conclude?".`,
          `Send a short, personal thank-you note within 24 hours referencing one real topic from your conversation.`
        ],
        resourceTool: '5 Closing Questions & 24h Follow-Up Guide',
        duration: '2 hours',
        successMetric: 'Strong hiring manager trust and clear final feedback',
        roiScore: 95
      },
      {
        title: 'Set Your 3 Pay Numbers & Negotiate Calmly',
        category: 'Salary Negotiation',
        whyItMatters: 'Rigid demands or emotional reactions can stall an offer, while smart preparation protects your total pay.',
        whatToDo: 'Set your target, acceptable, and minimum pay numbers, focus on total pay, and share must-haves honestly.',
        steps: [
          `Research real market pay for ${cleanRole} and set three numbers: target, acceptable, and walk-away minimum.`,
          `Focus on total pay (base, bonus, stock, benefits, flexibility) instead of fighting emotionally over one number.`,
          `State non-negotiables like visa sponsorship or location calmly while staying flexible where you can.`
        ],
        resourceTool: 'Total Pay & Negotiation Script',
        duration: '1–2 hours',
        successMetric: 'Clean offer alignment without late-stage friction',
        roiScore: 90
      },
      {
        title: 'Prepare References, Documents & Transition Story',
        category: 'Offer & BGC Readiness',
        whyItMatters: 'Unprepared references, missing ID/visa papers, or weak gap answers can delay or lose an offer.',
        whatToDo: 'Brief 2-3 references, organize genuine ID/visa/degree papers, and frame any career gaps positively.',
        steps: [
          `Contact 2-3 references in advance with a 1-page summary of the projects you highlighted in interviews.`,
          `Keep ID proofs, degree papers, and visa documents ready so you never miss HR e-signature or form deadlines.`,
          `Explain any career gaps or short job stays around growth and your 2-3 year plan without criticizing past employers.`
        ],
        resourceTool: 'Reference & Document Prep Kit',
        duration: '1 hour',
        successMetric: 'Zero HR delays when the offer arrives',
        roiScore: 86
      }
    ];
  }
}

/**
 * Builds 3 concrete, non-generic actions (20-35 words each) for each 30-60-90 milestone.
 */
function buildThreeMilestoneActions(period, phaseKey, domain, yoeTier, isVisa, ctx = {}) {
  const role = s59(ctx.targetRole) || 'Software Engineer';
  const cleanRole = role.replace(/[^a-zA-Z0-9 ]/g, ' ').trim();
  const topTool = domain.primaryTools[0] || 'Core Stack';
  const secondTool = domain.primaryTools[1] || 'Cloud Architecture';

  if (phaseKey === 'Phase 1') {
    if (period === '30 Days') {
      return [
        `Rebuild your resume into a strict 1-column linear plain-text format (Arial/Calibri, 10-12pt) and pair all acronyms like Continuous Integration and Continuous Delivery (CI/CD) to pass ATS checks.`,
        `Audit all autofilled application fields in Workday, Greenhouse, and Lever to eliminate missing data and prevent automated 'N/A' parsing errors.`,
        `Build a multi-portal pipeline across Company Career Portals, LinkedIn, Dice, and CareerBuilder, targeting 50-60 applications daily (~1,400 monthly).`
      ];
    } else if (period === '60 Days') {
      return [
        `Scale your multi-portal application cadence to reach 2,800+ cumulative submissions, maintaining at least 70% direct company portal applications over Easy Apply.`,
        `Complete every email assessment or coding questionnaire immediately upon receipt (within 24-48 hours) and send a 2-sentence confirmation note to the recruiter.`,
        `Send 15 weekly tailored 50-word direct messages to engineering managers and alumni referencing specific requisition IDs to generate 4+ referral leads monthly.`
      ];
    } else {
      // 90 Days
      return [
        `Keep up steady direct applications across company portals to generate more recruiter calls and assessments.`,
        `Calibrate application keywords weekly using JDC method to match evolving market requirements across ${topTool} and ${secondTool} job postings.`,
        `Transition pipeline momentum from Phase 1 top-of-funnel sourcing into Phase 2 recruiter screens and technical assessment loops.`
      ];
    }
  } else if (phaseKey === 'Phase 2') {
    if (period === '30 Days') {
      return [
        `Establish strict phone discipline: return all recruiter calls within 15-30 minutes and reply to recruiter emails within 1-2 hours in a quiet room with a headset.`,
        `Keep a 1-page Resume-to-Voice verification sheet on screen listing exact employment dates, titles, and 3 verified metric wins per role so verbal answers match 100%.`,
        `Structure your top 2 projects using the 5-Part formula (Overview -> Business Problem -> Tech Stack -> Your Contribution -> Results) under 2 minutes.`
      ];
    } else if (period === '60 Days') {
      return [
        `Master the PREP method (Point -> Reason -> Example -> Point) for behavioral questions to deliver crisp, confident answers without rambling or filler words.`,
        `Send a structured thank-you follow-up email within 2-4 hours after every recruiter screen summarizing your relevant experience in 2 bullet points.`,
        `Follow up politely on any pending screens after 5 business days using a scripted status-check email template to revive stalled opportunities.`
      ];
    } else {
      // 90 Days
      return [
        `Turn your recruiter screening calls and assessments into consistent live technical interview panels.`,
        `Benchmark market compensation bands on Levels.fyi for ${cleanRole} to communicate salary expectations confidently without premature concessions.`,
        `Advance qualified technical round pipelines into final on-site loops with engineering managers, directors, and VPs.`
      ];
    }
  } else if (phaseKey === 'Phase 3') {
    if (period === '30 Days') {
      return [
        `Commit to 100% zero-proxy independent coding fluency during live technical rounds, speaking your thought process aloud before writing code.`,
        `Follow the 4-step live problem solving protocol: clarify requirements and edge cases, state brute-force approach, optimize Big-O complexity, and trace tests.`,
        `Complete the 10-Area Company Research Checklist before every panel to understand products, customers, tech stack, and recent company news.`
      ];
    } else if (period === '60 Days') {
      return [
        `Map all technical projects in a Contribution Matrix, cleanly separating what the team built from what code, schemas, and design decisions you personally owned.`,
        `Practice the Feynman Technique to explain complex distributed systems or data pipelines in simple, 5th-grade plain English without verbal fillers.`,
        `Certify your technical interview setup: eye-level HD webcam, directional microphone/headset, dual monitors, and phone 5G hotspot ready for instant failover.`
      ];
    } else {
      // 90 Days
      return [
        `Turn your technical interview rounds into consistent final loop onsite rounds with engineering directors and VPs.`,
        `Deliver flawless system architecture defenses detailing caching, database indexing, and fault tolerance for high-concurrency production workloads.`,
        `Transition successful technical debriefs into executive leadership interviews and multiple simultaneous written offer negotiations.`
      ];
    }
  } else {
    // Phase 4
    if (period === '30 Days') {
      return [
        `Practice warm, natural answers to "Why this job?", "Why this company?", and "Why are you leaving?", plus the 5 Closing Questions for final interviewers.`,
        `Send a short, personal thank-you note within 24 hours after every final interview referencing one specific topic you discussed.`,
        `Frame any career gaps or short job stays around skill growth and your 2-3 year plan without criticizing past employers.`
      ];
    } else if (period === '60 Days') {
      return [
        `Set your target, acceptable, and walk-away minimum pay numbers using real market data, and evaluate total pay (base, bonus, stock, benefits).`,
        `Share non-negotiables like visa sponsorship or location calmly while staying flexible where you can, and avoid delaying offers with decision paralysis.`,
        `Brief 2-3 former managers or teammates in advance with a 1-page summary of your highlighted projects so references are ready.`
      ];
    } else {
      // 90 Days
      return [
        `Review every written offer detail (pay, benefits, contingencies, visa/location terms) before resigning—never rely on verbal promises.`,
        `Cross-check past job dates, titles, and degrees using genuine records, finish BGC/e-signature forms before deadlines, and keep one fast HR thread.`,
        `Set your transition budget, confirm notice period and start date cleanly, and complete Day-1 equipment and login checks early.`
      ];
    }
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
  bulletAudit = [],
  variationSeed = Date.now(),
} = {}) {
  // 1. Resolve Domain Archetype Stack
  const domain = resolveDomainStack(targetRole, verifiedSkills, missingSkills);
  const yoe = n59(experienceYears ?? answers.experienceYears ?? 0);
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
    answers,
    resumeJson,
    presentCompany,
    funnelDiagnosis,
    missingSkills,
    skillsOnlyUnverified,
    verifiedSkills,
    variationSeed,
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
      exampleScript = `Hi [First Name], I am a ${targetRole} with proven work in ${domain.primaryTools[0]}. I applied for the ${targetRole} opening at [Company] and would value a short conversation on how my experience fits the role.`;
    } else if (validPhaseKey === 'Phase 2' && idx === 0) {
      exampleScript = `I am a ${targetRole}${yoe > 0 ? ` with ${yoe} years of experience` : ''} specializing in ${domain.primaryTools.slice(0, 3).join(', ')}. Most recently at [Company], my work included ${domain.projectExample}.`;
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
  const primaryRootCause = topSits[0]?.rootCause || 'No single blocker stood out from the answers and resume facts provided.';
  const primaryFix = topSits[0]?.actionableFix || 'Start with the priority actions below, built from your target role and proven skills.';

  const recruiterVerdict = `Based on your background in ${targetRole}${yoe > 0 ? ` (${yoe} YOE)` : ''}, here is the direct diagnosis:\n\n${diagnosesList || 'No matched blocker from the facts provided.'}\n\nRoot Cause: ${primaryRootCause}\nImmediate Pivot: ${primaryFix}`;
  const sixSecondRecruiterVerdict = `${topSits[0]?.diagnosis || primaryRootCause} Immediate Pivot: ${primaryFix}`;

  // 8. Build dynamic Hiring Manager Search Query for LinkedIn
  const hiringManagerSearches = getHiringManagerSearches(targetRole);
  const hiringManagerSearchQuery = hiringManagerSearches[0];
  const booleanSearchString = hiringManagerSearchQuery;

  // 9. Pick the best concrete outreach script from matched situations
  const outreachSit = matched.find(m => m.exampleScript && m.exampleScript.length > 20 && (m.id === 'SIT-17' || m.id === 'SIT-01' || m.id === 'SIT-02' || m.id === 'SIT-07')) || matched[0];
  const topTech = (Array.isArray(verifiedSkills) ? verifiedSkills : [])
    .map((x) => (typeof x === 'string' ? x : (x?.name || x?.skill || '')))
    .filter(Boolean).slice(0, 3);
  // Lane C: no invented project, metric, or engineering team.
  const coldOutreachScript = outreachSit?.exampleScript || `Hi [First Name], I am a ${targetRole}${topTech.length ? ` with proven work in ${topTech.join(', ')}` : ''}. I applied for the ${targetRole} opening at [Company] and would value a short conversation on how my experience fits the role.`;

  // 10. Bullet metrics — verify11 one-source: shipped bullet text,
  // one predicate, denominator = all bullets (exp + projects).
  // Stale hasQuantifier/needsMetric flags said "14 unquantified"
  // beside canonical 12/28 quantified. Final assembly restamps
  // these from canonicalNumbers (action plan runs parallel to the
  // writer, so its audit may still be pre-rewrite here).
  let bulletDensity;
  if (Array.isArray(bulletAudit) && bulletAudit.length > 0) {
    bulletDensity = computeBulletDensity(bulletAudit);
  } else if (resumeJson) {
    const texts = [];
    const sections = [
      ...(Array.isArray(resumeJson.experience) ? resumeJson.experience
        : (Array.isArray(resumeJson.experiences) ? resumeJson.experiences : [])),
      ...(Array.isArray(resumeJson.projects) ? resumeJson.projects : []),
    ];
    for (const exp of sections) {
      const bullets = Array.isArray(exp.bullets) ? exp.bullets : (Array.isArray(exp.bulletPoints) ? exp.bulletPoints : []);
      for (const b of bullets) {
        const text = typeof b === 'string' ? b : (b?.text || b?.bullet || '');
        if (text) texts.push(text);
      }
    }
    bulletDensity = computeDensityFromTexts(texts);
  } else {
    bulletDensity = computeDensityFromTexts([]);
  }
  const totalBullets = bulletDensity.total;
  const unquantifiedCount = bulletDensity.unquantified;

  return {
    recruiterVerdict,
    sixSecondRecruiterVerdict,
    priorityActions,
    top_actions: priorityActions,
    sevenDayQuickPlan,
    milestonePathway,
    strategicRoadmap: milestonePathway,
    roadmap: milestonePathway,
    hiringManagerSearches,
    hiringManagerSearchQuery,
    booleanSearchString,
    coldOutreachScript,
    unquantifiedBulletsCount: unquantifiedCount,
    totalBulletsCount: totalBullets,
    quantifiedBulletsCount: bulletDensity.quantified,
    quantifiedPct: bulletDensity.quantifiedPct,
    densityPct: bulletDensity.densityPct,
    bulletDensity,
    missingSkillsPriority: (missingSkills || []).slice(0, 5),
    matchedSituations: matched,
    funnelDiagnosis,
    roleBenchmark,
    domainStack: domain
  };
}

// Round40: word-boundary role matching. Substring checks sent HTML
// Developer -> Head of AI (ht**ml**), Latest -> QA (la**test**),
// Mobile -> BI (mo**bi**le), Retail/Email/Domain -> AI, Squad -> QA.
const hasWord = (lower, phrase) =>
  new RegExp(`(?<![a-z0-9])${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z0-9])`).test(lower)
const hasAny = (lower, phrases) => phrases.some((p) => hasWord(lower, p))

function getHiringManagerSearches(targetRole = '') {
  const role = typeof targetRole === 'string' ? targetRole.trim() : ''; // Round47 mirror: object/true role fake titles
  const lower = role.toLowerCase()

  if (hasAny(lower, ['supply chain', 'logistics', 'procurement', 'inventory'])) {
    return ['Supply Chain Manager', 'Head of Supply Chain', 'Director of Operations']
  }
  if (hasAny(lower, ['security', 'cyber', 'cybersecurity', 'infosec'])) {
    return ['Director of Security', 'Security Manager', 'Head of Information Security']
  }
  if (
    hasAny(lower, ['ai analyst', 'data analyst', 'bi analyst', 'bi developer', 'business intelligence']) ||
    (hasWord(lower, 'analytics') && !hasWord(lower, 'business systems')) ||
    (hasWord(lower, 'analyst') && !hasAny(lower, ['business', 'qa', 'test', 'testing', 'security']))
  ) {
    return ['Analytics Manager', 'Head of Data', 'Director of Analytics']
  }
  if (hasAny(lower, ['genai', 'generative ai', 'machine learning', 'ml', 'ai', 'deep learning', 'llm', 'nlp', 'computer vision'])) {
    return ['Head of AI', 'Machine Learning Manager', 'Director of AI']
  }
  if (hasAny(lower, ['data engineer', 'data platform', 'big data', 'etl developer'])) {
    return ['Data Engineering Manager', 'Head of Data Platform', 'Director of Data Engineering']
  }
  if (hasAny(lower, ['devops', 'cloud', 'sre', 'site reliability', 'infrastructure', 'platform engineer'])) {
    return ['DevOps Manager', 'Head of Cloud Infrastructure', 'Director of Engineering']
  }
  if (hasAny(lower, ['qa', 'sdet', 'quality assurance', 'test', 'testing', 'automation engineer'])) {
    return ['QA Manager', 'Director of Quality Engineering', 'Engineering Manager']
  }
  if (hasAny(lower, ['product manager', 'project manager', 'program manager', 'scrum', 'product owner', 'pmo'])) {
    return ['Director of Product', 'VP of Product', 'Head of Product']
  }
  if (hasAny(lower, ['business analyst', 'erp', 'business systems', 'sap', 'salesforce'])) {
    return ['Business Systems Manager', 'ERP Manager', 'IT Director']
  }
  if (hasAny(lower, ['software', 'full stack', 'fullstack', 'backend', 'back-end', 'frontend', 'front-end', 'web', 'developer', 'engineer', 'architect', 'mobile', 'ios', 'android', 'programmer', 'coder'])) {
    return ['Engineering Manager', 'Director of Engineering', 'VP of Engineering']
  }
  const cleanRoleName = role.replace(/[^a-zA-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim() || 'Role'
  // Round40: "Retail Manager Manager" nahi — manager ke upar head/director.
  if (/\bmanager$/i.test(cleanRoleName)) {
    const base = cleanRoleName.replace(/\s+manager$/i, '')
    return [`Senior ${cleanRoleName}`, `Head of ${base}`, `Director of ${base}`]
  }
  return [`${cleanRoleName} Manager`, `Head of ${cleanRoleName}`, `Director of ${cleanRoleName}`]
}

function getHiringManagerSearchQuery(targetRole = '') {
  return getHiringManagerSearches(targetRole)[0];
}

export {
  PLAYBOOK_SITUATIONS,
  PLAYBOOK_SPRINT_STEPS_BY_PHASE,
  PLAYBOOK_ROADMAP,
  resolveDomainStack,
  matchCandidateSituations,
  buildDynamicPriorityActions,
  buildDynamicPlaybookPlan,
  interpolateCandidateTokens,
  getHiringManagerSearches,
  getHiringManagerSearchQuery
};

export default {
  PLAYBOOK_SITUATIONS,
  PLAYBOOK_SPRINT_STEPS_BY_PHASE,
  PLAYBOOK_ROADMAP,
  resolveDomainStack,
  matchCandidateSituations,
  buildDynamicPriorityActions,
  buildDynamicPlaybookPlan,
  interpolateCandidateTokens,
  getHiringManagerSearches,
  getHiringManagerSearchQuery
};
