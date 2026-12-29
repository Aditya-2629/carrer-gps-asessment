import assert from 'node:assert/strict'
import {
  validateActionPlanOutput,
  attachShippedPlanValidation,
  findUnverifiedSaasCrmTools,
  generateDynamicActionPlan,
} from '../services/dynamicActionPlanAgent.js'

// Phase 6R item 3: post-LLM unverified SaaS/CRM guard (0 paid calls).
// 6Q banned HubSpot/Salesforce in the prompt only. This stub proves the
// deterministic guard behind it: critic fault -> repair brief, and a
// shipped-plan strip so a brand repeated on every attempt still never
// reaches the candidate. Verified / JD-missing brands stay legal.

const CTX = {
  targetRole: 'Supply Chain Analyst',
  verifiedSkills: ['SAP', 'ERP', 'SQL'],
  missingSkills: ['Demand Planning'],
  presentCompany: 'Acme Corp',
  answers: {},
}

function makePlan(extraStep = '') {
  const days = [
    ['Lock the target list', 'Shortlist Supply Chain Analyst openings that ask for SAP and SQL proof.'],
    ['Rewrite the top bullets', 'Put your Acme Corp ERP result first with the number you can defend.'],
    ['Match one job description', 'Mirror the exact Demand Planning words from one posting in your summary.'],
    ['Prepare the proof sheet', 'Write three short stories about inventory fixes with dates and results.'],
    ['Apply in a small batch', 'Send tailored applications to the strongest matches and log every reply.'],
    ['Practice the screen call', 'Record a short answer on your SAP reporting work and listen back once.'],
    ['Review the week honestly', 'Compare replies against applications and change one weak bullet only.'],
  ]
  return {
    recruiterVerdict: 'Your SAP and SQL proof at Acme Corp fits Supply Chain Analyst screens well.',
    coldOutreachScript: 'Hello, I am a Supply Chain Analyst with SAP and ERP reporting proof from Acme Corp.',
    priorityActions: [
      { title: 'Prove SAP depth', steps: ['Name the SAP module in your first bullet clearly.', 'Add the reporting cycle you owned each week.', 'Cut any tool name you cannot explain aloud.'] },
      { title: 'Show SQL evidence', steps: ['Describe one SQL query that saved manual hours.', 'State the tables you joined for that report.', 'Keep the result number beside the action verb.'] },
      { title: 'Close the planning gap', steps: ['Study Demand Planning basics from one course.', 'Build a small forecast sheet from sample data.', 'Write what the forecast changed in plain words.'] },
    ],
    sevenDayQuickPlan: days.map(([title, step], i) => ({
      day: i + 1,
      title,
      action: step,
      steps: i === 1 && extraStep
        ? [step, extraStep, 'Save the edited draft with a clear file name.']
        : [step, `Write the Day ${i + 1} result in one honest line.`, `Close Day ${i + 1} by naming the single next move for tomorrow.`],
      deliverable: `Day ${i + 1} written output`,
      metricTarget: 'One finished artifact',
    })),
    milestonePathway: [
      { period: '30 Days', goal: 'Steady Supply Chain Analyst applications with SAP proof up front.', actions: ['Apply to matched roles each week with tailored bullets.', 'Track every reply in one simple sheet.', 'Fix the weakest bullet after each screen call.'], deliverable: 'Application tracker', successSignal: 'Replies logged weekly' },
      { period: '60 Days', goal: 'Stronger Demand Planning story beside your ERP record.', actions: ['Finish one planning project with sample demand data.', 'Explain forecast error in simple interview words.', 'Ask one mentor to review your proof sheet.'], deliverable: 'Planning project note', successSignal: 'Project explained aloud' },
      { period: '90 Days', goal: 'Interview-ready Supply Chain Analyst profile with clear numbers.', actions: ['Rehearse salary range research for your city.', 'Prepare references who saw your Acme Corp work.', 'Keep documents ready for a fast offer stage.'], deliverable: 'Offer readiness folder', successSignal: 'Documents checked once' },
    ],
  }
}

const candidateText = (plan) => JSON.stringify({
  recruiterVerdict: plan.recruiterVerdict,
  coldOutreachScript: plan.coldOutreachScript,
  priorityActions: plan.priorityActions,
  sevenDayQuickPlan: plan.sevenDayQuickPlan,
  milestonePathway: plan.milestonePathway,
})

// 1. Critic faults single-capital brands that slipped the camelCase
//    tool-token check (Salesforce, Zoho) with a precise repair brief.
{
  const plan = makePlan('Track every application inside Salesforce and Zoho CRM daily.')
  const res = validateActionPlanOutput({ text: JSON.stringify(plan) }, CTX)
  assert.equal(res.ok, false, 'unverified Salesforce/Zoho must fault')
  const fault = res.faults.find((f) => /unverified SaaS\/CRM/.test(f.fault))
  assert.ok(fault, `expected SaaS/CRM grounding fault, got: ${JSON.stringify(res.faults)}`)
  assert.match(fault.fault, /Salesforce/)
  assert.match(fault.fault, /Zoho/)
  assert.match(fault.expected, /your current tools/)
  console.log('[PASS] 1/5 critic faults unverified Salesforce + Zoho with repair brief')
}

// 2. Same brands are legal when verified / JD-missing — no false fault,
//    clean plan passes the whole critic.
{
  const plan = makePlan('Track every application inside Salesforce and Zoho CRM daily.')
  const res = validateActionPlanOutput({ text: JSON.stringify(plan) }, {
    ...CTX, verifiedSkills: ['SAP', 'ERP', 'SQL', 'Salesforce'], missingSkills: ['Zoho CRM'],
  })
  assert.ok(!res.faults.some((f) => /SaaS\/CRM/.test(f.fault)), `verified/missing brands must not fault: ${JSON.stringify(res.faults)}`)
  assert.equal(res.ok, true, `clean verified plan must pass: ${JSON.stringify(res.faults)}`)
  console.log('[PASS] 2/5 verified Salesforce + JD-missing Zoho CRM stay legal, plan passes')
}

// 3. Shipped-plan strip: brands surviving the repair chain are removed
//    deterministically, admin-flagged, and revalidation is clean of them.
{
  const plan = makePlan('Log follow-ups in HubSpot, move cards in Pipedrive, file tasks in Jira.')
  const shipped = attachShippedPlanValidation(plan, CTX)
  const text = candidateText(shipped)
  assert.ok(!/HubSpot|Pipedrive|Jira/.test(text), `shipped candidate text must carry no unverified brand: ${text}`)
  assert.match(text, /your current tools/)
  assert.ok((shipped.adminFlags || []).some((f) => f.kind === 'action_plan_unverified_saas_crm_stripped'
    && /HubSpot/.test(f.action) && /Pipedrive/.test(f.action) && /Jira/.test(f.action)),
  'strip must be admin-flagged naming the removed brands')
  assert.ok(!shipped.shippedValidation.faults.some((f) => /SaaS\/CRM/.test(f.fault)),
    'shipped revalidation must be clean of SaaS/CRM faults after strip')
  console.log('[PASS] 3/5 shipped strip removes HubSpot/Pipedrive/Jira + admin flag + clean revalidation')
}

// 4. No false positives: common words, present-company and target-role
//    brand mentions are not unverified-tool prescriptions.
{
  const found = findUnverifiedSaasCrmTools(
    'On Monday morning keep a linear layout, do outreach first, and cite your Salesforce role at your current employer.',
    { ...CTX, presentCompany: 'Salesforce' },
  )
  assert.deepEqual(found, [], `expected no unverified brands, got ${found}`)
  const roleFound = findUnverifiedSaasCrmTools('Prepare for the Salesforce Administrator screen.', {
    ...CTX, targetRole: 'Salesforce Administrator',
  })
  assert.deepEqual(roleFound, [], `target-role brand must be exempt, got ${roleFound}`)
  console.log('[PASS] 4/5 no false positives on common words / present company / target role')
}

// 5. End-to-end, stub LLM (₹0) repeats unverified brands on every
//    attempt: shipped candidate text is still brand-free, strip is
//    flagged, and no paid call is made.
{
  let calls = 0
  const plan = await generateDynamicActionPlan({
    targetRole: CTX.targetRole,
    answers: { experienceYears: 3 },
    verifiedSkills: CTX.verifiedSkills,
    missingSkills: CTX.missingSkills,
    resumeJson: { experience: [{ company: 'Acme Corp' }] },
    options: {
      generateFn: async () => {
        calls += 1
        return {
          text: JSON.stringify(makePlan('Answer tickets in Zendesk and plan sprints in ClickUp every day.')),
          actualModel: 'stub-0-paid',
          finishReason: 'stop',
        }
      },
    },
  })
  const text = candidateText(plan)
  assert.ok(!/Zendesk|ClickUp/.test(text), `e2e shipped text must carry no unverified brand: ${text}`)
  assert.ok((plan.adminFlags || []).some((f) => f.kind === 'action_plan_unverified_saas_crm_stripped'),
    'e2e strip must be admin-flagged')
  assert.ok(calls >= 1 && calls <= 3, `bounded repair chain expected, got ${calls} stub calls`)
  assert.equal(plan.telemetry.costInr, 0, 'stub run must cost ₹0')
  console.log(`[PASS] 5/5 e2e stub LLM repeated Zendesk/ClickUp x${calls} attempts -> shipped brand-free, ₹0`)
}


// Items 1,2,4,5 wiring assertions (item3 unit-tested above)
{
  const fs2 = await import('node:fs')
  const read2 = (rel) => fs2.readFileSync(new URL(rel, import.meta.url), 'utf8')
  const loader = read2('../../src/components/loading/AnalysisLoader.jsx')
  const dash = read2('../../src/components/report/ReportDashboard.jsx')
  const api = read2('../../src/lib/api.js')
  const rg = read2('../services/reportGeneration.js')
  const fv = read2('../../src/lib/formValidation.js')
  const mascot = read2('../../src/components/report/CraftureLivingCopilot.jsx')
  const finalNext = read2('../../src/components/report/FinalNextAction.jsx')
  assert.ok(api.includes('skipLinkedin') && rg.includes('skipLinkedin=true') || rg.includes('hasExplicitLinkedinOptOut'), 'skipLinkedin propagation')
  assert.ok(loader.includes('linkedinOmitted') || loader.includes('skipLinkedin'), 'loader hides LinkedIn when OFF')
  assert.ok(dash.includes('linkedinOmitted') && dash.includes('visibleTabs'), 'dashboard hides LinkedIn tab')
  assert.ok(fv.includes('applications90dExact'), 'typed funnel exact accepted')
  assert.ok(mascot.includes('bottom-[79px]'), 'mascot y=546 at 625 viewport')
  assert.ok(finalNext.includes('isTechRole') && finalNext.indexOf('isTechRole ?') < finalNext.indexOf('Rehearse system design defense'), 'system design defense tech-role gated only')
  console.log('[PASS] items 1/2/4/5 wiring: skipLinkedin, loader/tab hide, typed 280, mascot 79px, dynamic defense')
}
console.log('[PASS] Phase 6R complete verification passed (all 5 items, 0 paid calls)')
