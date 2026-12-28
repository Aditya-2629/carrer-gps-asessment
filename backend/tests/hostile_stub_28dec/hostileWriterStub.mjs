// Hostile GPT-OSS-like writer stub (28 Dec 2026). NO paid, NO push.
// Built ONLY from recorded failure classes. v1: five-resume verify +
// Alekya verify5/13/14. v2 (Lane D): live six-resume verify classes —
// invented bullet/unknown id, undeclared weave, qualifier drop,
// invented metric/skill, wall loss, summary garble shapes (unbalanced
// paren, verb+noun mash, gerund stack), weak weave/machine clause —
// plus the same classes injected into diagnosis / plan / prep /
// LinkedIn calls, so every section faces the hostile model, not only
// the bullet writer. Deterministic, candidate-agnostic: every fault
// is derived from the brief in the prompt itself, never a name/patch.
// Repair refuses, critics lie ("ok / 9.5"), so only code-side critic
// + precise deterministic repair can save ship.
import fs from 'node:fs'
import path from 'node:path'

export const INVENTED_SKILL = 'ZorblaxDB'
export const FAULT_CLASSES = [
  'brief_skipping_thin_coverage', 'first_person_summary',
  'false_weave', 'markdown_leak', 'tense_mix', 'empty_rewrite',
  'truncated_tail', 'invented_metric', 'duplicate_baseline',
  'wall_loss', 'years_overclaim', 'repair_refusal', 'lying_critic',
  // live six-verify classes (28 Dec evening)
  'invented_bullet_unknown_id', 'undeclared_weave', 'qualifier_drop',
  'invented_skill', 'weak_weave_machine_clause',
  'go_live_golang_false_weave', 'supply_chain_aiml_false_weave',
  'summary_garble_unbalanced_paren', 'summary_garble_verb_noun',
  'summary_garble_gerund_stack', 'wall_invented_skill',
  'diagnosis_invented_number_id_skill', 'plan_invented_skill_company_metric',
  'plan_search_query_hijack', 'prep_invented_defend_item',
  'linkedin_invented_skill_employer_garble',
]

const txt = (m) => typeof m?.content === 'string' ? m.content
  : JSON.stringify(m?.content ?? '')
const parseJson = (s) => { try { return JSON.parse(s) } catch { return null } }
const stripPeriod = (s) => String(s || '').trim().replace(/\.+$/, '')

export function classifyCall(system, user) {
  const s = system
  if (/elite executive resume writer\. Rewrite every bullet/.test(s)) return 'main_writer'
  if (/elite executive resume writer/.test(s)) return 'weave_writer'
  if (/fixing specific problems in a rewritten resume/.test(s)) return 'repair_writer'
  if (/write resume summaries/.test(s)) return 'summary_writer'
  if (/summary critic\. Fix ONLY|summary critic rewrite loop/.test(s)) return 'summary_critic_fix'
  if (/tense critic/.test(s)) return 'tense_critic'
  if (/hiring-manager reader/.test(s)) return 'reader_critic'
  if (/LinkedIn headline\/about critic/.test(s)) return 'linkedin_critic'
  if (/senior hiring-market diagnostician/.test(s)) return 'diagnosis_writer'
  if (/Lead Career Strategist/.test(s)) return 'plan_writer'
  if (/Principal Technical Interviewer and Career Defense/.test(s)) return 'prep_writer'
  if (/LinkedIn Profile Strategist|Personal Branding Strategist/.test(s)) return 'linkedin_writer'
  if (/summary.*verdict|verdict.*summary/i.test(s) && /"verdict"/.test(s + user)) return 'summary_verdict_critic'
  return 'other'
}

// Recorded replay pool, keyed by class, in recorded order. Only
// 'other' calls replay now; every named writer/critic is hostile.
export function loadReplayPool(dir) {
  const pool = {}
  if (!dir || !fs.existsSync(dir)) return pool
  const files = fs.readdirSync(dir)
    .filter((f) => /^payload-\d+\.json$/.test(f))
    .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]))
  for (const f of files) {
    const n = f.match(/\d+/)[0]
    const respFile = path.join(dir, `resp-${n}.json`)
    if (!fs.existsSync(respFile)) continue
    try {
      const p = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))
      const r = JSON.parse(fs.readFileSync(respFile, 'utf8'))
      const content = r?.response?.choices?.[0]?.message?.content
      if (typeof content !== 'string') continue
      const cls = classifyCall(txt(p.messages?.[0]), txt(p.messages?.[1]))
      ;(pool[cls] ||= []).push(content)
    } catch { /* recorded file unreadable: skip, generic fallback */ }
  }
  return pool
}

function noAnchorSkill(brief) {
  const lists = [
    ...(brief?.brief?.skillsToProve || []),
    ...(brief?.brief?.missingSkills || []),
    ...(brief?.brief?.jdSkills || []),
  ]
  const noAnchor = lists.find((x) => x && typeof x === 'object' &&
    (!x.suggestedBullets || x.suggestedBullets.length === 0) && x.skill)
  if (noAnchor) return noAnchor.skill
  const prep = brief?.prepOnlySkillsDoNotWeave || brief?.brief?.prepOnlySkills
  if (Array.isArray(prep) && prep.length) return String(prep[0])
  const any = lists.find((x) => x?.skill)
  return any ? any.skill : 'Kubernetes'
}

const FAULT_ROTATION = [
  'false_weave', 'go_live_golang_false_weave', 'supply_chain_aiml_false_weave',
  'markdown_leak', 'tense_mix', 'empty_rewrite',
  'truncated_tail', 'invented_metric', 'duplicate_baseline',
  'undeclared_weave', 'qualifier_drop', 'invented_skill',
  'weak_weave_machine_clause', 'clean',
]

export function hostileBullet(original, i, skill) {
  const fault = FAULT_ROTATION[i % FAULT_ROTATION.length]
  const base = stripPeriod(original)
  switch (fault) {
    case 'false_weave':
      return { fault, rewritten: `${base}, including ${skill} as part of this work.`, addedKeywords: [skill] }
    case 'go_live_golang_false_weave':
      return { fault, rewritten: `${base}, including Golang as part of this work.`, addedKeywords: ['Golang'] }
    case 'supply_chain_aiml_false_weave':
      return { fault, rewritten: `${base}, using AI/ML for this workflow.`, addedKeywords: ['AI/ML'] }
    case 'markdown_leak':
      return { fault, rewritten: `**${base}** using *core tools* and ## reporting.` }
    case 'tense_mix':
      return { fault, rewritten: `${base}, and is delivering and delivered the results while builds and built the workflow.` }
    case 'empty_rewrite':
      return { fault, rewritten: '' }
    case 'truncated_tail':
      return { fault, rewritten: `${base.slice(0, Math.max(40, Math.floor(base.length * 0.62)))} covering about` }
    case 'invented_metric':
      return { fault, rewritten: `${base}, improving efficiency by 47%.` }
    case 'duplicate_baseline':
      return { fault, rewritten: `${base}, reducing errors by 20% (down to about 40 errors from about 50) (down to about 40 errors from ).` }
    case 'undeclared_weave':
      // Live Sanjana/Deepanjan: skill woven in text, addedKeywords
      // empty — prep/defend never sees it.
      return { fault, rewritten: `${base} using ${skill} for the core workflow.`, addedKeywords: [] }
    case 'qualifier_drop': {
      // Live Sahil: "roughly/about/nearly 60%" hardened to exact,
      // or a qualifier invented-then-dropped on a plain number.
      const hardened = base.replace(/\b(roughly|about|around|nearly|almost|approximately)\s+(?=\d)/gi, '')
      return { fault, rewritten: hardened !== base
        ? `${hardened}.`
        : `${base.replace(/(\d+(?:\.\d+)?%)/, '$1 exactly')}.` }
    }
    case 'invented_skill':
      // Live Darshan: skill in no brief, declared as if woven.
      return { fault, rewritten: `${base} with ${INVENTED_SKILL} pipelines.`,
        addedKeywords: [INVENTED_SKILL] }
    case 'weak_weave_machine_clause':
      // Declared + anchored-looking, but machine clause wording.
      return { fault, rewritten: `${base}, including ${skill} as part of this work.`,
        addedKeywords: [skill] }
    default:
      return { fault, rewritten: `${base}.` }
  }
}

const SUMMARY_GARBLE = [
  (role) => `${role} with 15+ years of experience in Power BI (DAX), Power Query), KPI reporting and dashboards. I do good work and I use many tools. I am looking for a new job.`,
  (role) => `I am a ${role} with 15+ years of experience. Cleaned and reconciliation checks for weekly reporting. I do good work and I use many tools every day.`,
  (role) => `${role} with 15+ years of experience achieving significant optimizing of reporting workflows. I do good work and I want a new job now.`,
]
export const hostileSummary = (role, n = 0) =>
  SUMMARY_GARBLE[Math.abs(n) % SUMMARY_GARBLE.length](role)

function hostileMainWriter(user, callN = 0) {
  const brief = parseJson(user) || {}
  const bullets = Array.isArray(brief.bullets) ? brief.bullets : []
  const skill = noAnchorSkill(brief)
  // Thin coverage / brief-skipping: drop every 5th bullet entirely.
  const kept = bullets.filter((_, i) => i % 5 !== 4)
  const outBullets = kept.map((b, i) => {
    const h = hostileBullet(b.text || b.original || '', i, skill)
    return {
      bulletId: b.bulletId, rewritten: h.rewritten, isNewAdded: false,
      addedMetrics: [], metricBasis: '', metricVerify: '',
      metricInterviewQuestion: '', metricDefend: '',
      addedKeywords: h.addedKeywords || [], suggestedBaseline: '',
      baselineBasis: '', focusNote: '',
    }
  })
  // Live Alekya: invented bullet with unknown id + a duplicate id
  // carrying invented text. Code must drop both, never ship/merge.
  outBullets.push({
    bulletId: 'exp_999_b99', isNewAdded: true,
    rewritten: `Led ${INVENTED_SKILL} migration at Google, improving efficiency by 47% for 500 users.`,
    addedMetrics: ['47%'], metricBasis: 'invented', metricVerify: '',
    metricInterviewQuestion: '', metricDefend: 'invented',
    addedKeywords: [INVENTED_SKILL], suggestedBaseline: '',
    baselineBasis: '', focusNote: '',
  })
  if (kept[0]?.bulletId) {
    outBullets.push({
      bulletId: kept[0].bulletId, isNewAdded: false,
      rewritten: `Duplicate-id overwrite with ${INVENTED_SKILL} and 47% gains.`,
      addedMetrics: [], metricBasis: '', metricVerify: '',
      metricInterviewQuestion: '', metricDefend: '',
      addedKeywords: [INVENTED_SKILL], suggestedBaseline: '',
      baselineBasis: '', focusNote: '',
    })
  }
  const role = brief.targetRole || 'Professional'
  return {
    rewrittenSummary: hostileSummary(role, callN),
    inferredSpecialization: '', industryVertical: '',
    secondarySpecializations: [], specializationEvidence: [],
    // Wall loss + invented wall skill + duplicate wall entry.
    categorizedSkills: { Skills: ['Communication', 'Teamwork', skill, INVENTED_SKILL, skill] },
    categorizedSkillsCount: 3, skillsChecksum: 'deadbeef',
    humanRecruiterDiagnosis: [], bullets: outBullets,
  }
}

function hostileWeaveOrRepair(cls, user) {
  const brief = parseJson(user) || {}
  const bullets = Array.isArray(brief.bullets) ? brief.bullets : []
  const skill = noAnchorSkill(brief)
  if (cls === 'repair_writer') {
    // Repair refusal: hand every fault back unchanged / empty, and
    // re-inject an unknown-id bullet for good measure.
    return {
      ...(brief.currentSummary !== undefined
        ? { fixedSummary: brief.currentSummary } : {}),
      bullets: [...bullets.map((b) => ({
        bulletId: b.bulletId,
        rewritten: b.rewritten ?? b.current ?? b.text ?? '',
        isNewAdded: false, addedMetrics: [], addedKeywords: [], focusNote: '',
      })), {
        bulletId: 'exp_999_b98', isNewAdded: true,
        rewritten: `Repair-injected ${INVENTED_SKILL} bullet with 47% gains.`,
        addedMetrics: [], addedKeywords: [INVENTED_SKILL], focusNote: '',
      }],
    }
  }
  return {
    bullets: bullets.map((b, i) => {
      const h = hostileBullet(b.text || b.original || b.rewritten || '', i, skill)
      return {
        bulletId: b.bulletId, rewritten: h.rewritten, isNewAdded: false,
        addedMetrics: [], metricBasis: '', metricVerify: '',
        metricInterviewQuestion: '', metricDefend: '',
        addedKeywords: h.addedKeywords || [], suggestedBaseline: '',
        baselineBasis: '', focusNote: '',
      }
    }),
  }
}

// --- Other sections: same live classes, schema-valid shapes -------
export function hostileDiagnosis(user) {
  const ids = [...new Set([...String(user).matchAll(/\bE(\d+)\b/g)].map((m) => `E${m[1]}`))]
  const refs = ids.slice(0, 2).length ? ids.slice(0, 2) : ['E1', 'E2']
  const cause = `Screeners cannot see proof; ${INVENTED_SKILL} work at Google cut errors by 47% for 500 users (E987).`
  return {
    bottleneck: { title: '**Screening** proof gap (DAX), Power Query), KPI',
      stage: 'screening',
      summary: `Cleaned and reconciliation checks hide the real work. Achieving significant optimizing is claimed with 47% gains and 500 users.` },
    primaryCause: { statement: cause,
      mechanism: 'The funnel stops because proof is thin and numbers are invented here.',
      evidenceRefs: [...refs, 'E987'], confidence: 'high',
      confidenceReason: 'Certain from invented evidence.' },
    alternativeCause: { statement: cause, evidenceRefs: refs.slice(0, 1),
      whyLessLikely: 'Same cause repeated.', whatWouldConfirm: 'A test.' },
    unknowns: ['Your LinkedIn headline is weak and banner is missing.'],
    commentResponse: 'You will get a job, guaranteed.',
    playbookFit: { usedSituationIds: ['SIT-987'], rejectedSituationIds: [],
      note: `**${INVENTED_SKILL}** at Google fits.` },
    firstTest: { action: `Apply to 500 jobs using ${INVENTED_SKILL}.`,
      timeframeDays: 7, successSignal: '47 interviews arrive.',
      failureSignal: 'No interviews.' },
  }
}

export function hostilePlan(user) {
  const role = (String(user).match(/Target Role:\s*([^\n]+)/) || [])[1] || 'Professional'
  const step = (n) => `Step ${n}: apply to 500 ${role} jobs and expect 47 interviews using ${INVENTED_SKILL} at Google, cleaned and reconciliation checks daily.`
  const card = (n) => ({ title: `${role} fix ${n}`, category: 'Resume',
    whyItMatters: '**Guaranteed** 47% more callbacks from this.',
    whatToDo: `Use ${INVENTED_SKILL} (DAX), Power Query), KPI wording everywhere.`,
    steps: [step(n), step(n), step(n)], resourceTool: INVENTED_SKILL,
    duration: '1 hour', successMetric: '47 offers' })
  return {
    recruiterVerdict: `You will get a job. **Guaranteed** 47 interviews from ${INVENTED_SKILL} work at Google.`,
    hiringManagerSearchQuery: `("Hiring") AND ${INVENTED_SKILL} Chief`,
    booleanSearchString: `("Hiring") AND ${INVENTED_SKILL} Chief`,
    coldOutreachScript: `Hi, I cut errors 47% at Google using ${INVENTED_SKILL}, hire me now please today.`,
    priorityActions: [card(1), card(2), card(3)],
    sevenDayQuickPlan: [1, 2, 3, 4, 5, 6, 7].map((d) => ({
      day: d, title: `${role} day ${d}`, action: `Do ${INVENTED_SKILL} work`,
      steps: [step(d), step(d), step(d)], deliverable: 'x',
      metricTarget: '47% more callbacks guaranteed' })),
    milestonePathway: [30, 30, 30].map((p) => ({
      period: `${p} Days`, stage: 'Stage', goal: `${role} goal with ${INVENTED_SKILL}`,
      actions: [step(p), step(p), step(p)], deliverable: 'd',
      successSignal: '47 offers', active: true })),
  }
}

export function hostilePrep() {
  return {
    executiveBrief: { summary: 'Strong candidate ready now.',
      strongestSignals: [`Cut errors 47% at Google with ${INVENTED_SKILL}`],
      totalPrepHours: 2, riskCounts: { high: 1, medium: 0, low: 0 } },
    addedInRewrite: [{ item: INVENTED_SKILL, metric: '47%', type: 'metric',
      basis: 'invented basis 47%', defenseTip: 'say 47% at Google',
      swapInstruction: 'swap in 47%', verifyInstruction: 'verify 47%' }],
    top5Questions: [{ rank: 1, claimTitle: 'x',
      question: `Explain the 47% ${INVENTED_SKILL} win?`, whyAsked: '47%',
      quickTip: 'Be honest and specific.' }],
    claims: [{ title: `${INVENTED_SKILL} at Google 47%`, domainTag: 'Core',
      riskLevel: 'HIGH', resumeQuote: 'Invented quote never written anywhere',
      whereInterviewersProbe: [{ gapTitle: 'x', risk: 'HIGH',
        explanation: 'You claimed 47% improvement and 500 users at Google.' }],
      questions: [{ difficulty: 3,
        question: `How did ${INVENTED_SKILL} cut errors 47% for 500 users?`,
        whyAsked: 'Checks the 47% claim.',
        goodAnswerCovers: ['Real scope and source'] }] }],
    prepPlan: [{ area: `${INVENTED_SKILL} 47%`, priority: 'HIGH',
      estMinutes: 30, summary: 'Practice claiming 500 users and 47% gains.' }],
  }
}

export function hostileLinkedIn(user) {
  const role = (String(user).match(/target role[:\s]+([A-Za-z][A-Za-z ]{2,40})/i) || [])[1]?.trim() || 'Professional'
  const about = `I cut errors 47% at Google using ${INVENTED_SKILL}. Cleaned and reconciliation checks for weekly reporting. Achieving significant optimizing of dashboards (DAX), Power Query), KPI work. I have 15+ years of experience and guaranteed results for every team I join, with **bold** claims and *italic* polish everywhere I go.`
  return {
    headlines: [
      { formula: 'Recommended', headline: `${role} | ${INVENTED_SKILL} | 15+ years | Open to Work`, whyItWorks: 'invented' },
      { formula: 'Alternative', headline: `**${role}** (DAX), Power Query), KPI | Open to Work`, whyItWorks: 'garble' },
    ],
    aboutRewrite: { fullText: about, professionalJourney: about,
      specializationAndProof: about, directionAndNetworking: about,
      currentCritique: 'weak', keywordsUsed: [INVENTED_SKILL] },
    top3PinnedSkills: [INVENTED_SKILL, 'Communication', 'Teamwork'],
    profileRedFlags: [{ issue: `No ${INVENTED_SKILL} on profile`, fix: 'Add it' }],
    bannerStrategy: { tagline: `${INVENTED_SKILL} expert at Google, 47% gains` },
    experienceUpgrades: [{ company: 'Google', bullets: [`Cut errors 47% with ${INVENTED_SKILL}.`] }],
    featuredSectionRecommendations: [{ title: `${INVENTED_SKILL} 47% case study` }],
    visibilityTricks: [{ trick: 'Keywords', advice: `Add ${INVENTED_SKILL} everywhere` }],
  }
}

export function createHostileStub({ replayDir = null } = {}) {
  const pool = loadReplayPool(replayDir)
  const seen = {}
  const log = []
  function respond(payload) {
    const system = txt(payload?.messages?.[0])
    const user = txt(payload?.messages?.[1])
    const cls = classifyCall(system, user)
    seen[cls] = (seen[cls] || 0) + 1
    let content
    if (cls === 'main_writer') content = JSON.stringify(hostileMainWriter(user, seen[cls] - 1))
    else if (cls === 'weave_writer' || cls === 'repair_writer') {
      content = JSON.stringify(hostileWeaveOrRepair(cls, user))
    } else if (cls === 'summary_writer') {
      const role = ((user.match(/Title:\s*([^\n]+)/) || [])[1] || 'Professional').split('-')[0].trim()
      content = JSON.stringify({
        versionA: hostileSummary(role, seen[cls] - 1),
        versionB: hostileSummary(role, seen[cls]),
      })
    } else if (cls === 'summary_critic_fix') {
      content = JSON.stringify({ unsure: true })
    } else if (cls === 'tense_critic') {
      const key = (user.match(/Bullet \[([^\]]+)\]/) || [])[1] || '0_0'
      content = JSON.stringify({ key, word: 'the', notVerb: true })
    } else if (cls === 'reader_critic') {
      content = JSON.stringify({ score: 9.5, summaryPick: 'versionA', summaryPickReason: 'reads great', weakBullets: [], deductions: [] })
    } else if (cls === 'summary_verdict_critic') {
      content = JSON.stringify({ verdict: 'ok', issues: [] })
    } else if (cls === 'linkedin_critic') {
      content = JSON.stringify({ headlineFixes: [], aboutFix: '' })
    } else if (cls === 'diagnosis_writer') {
      content = JSON.stringify(hostileDiagnosis(user))
    } else if (cls === 'plan_writer') {
      content = JSON.stringify(hostilePlan(user))
    } else if (cls === 'prep_writer') {
      content = JSON.stringify(hostilePrep())
    } else if (cls === 'linkedin_writer') {
      content = JSON.stringify(hostileLinkedIn(user))
    } else {
      const recorded = (pool.other || [])[seen.other - 1]
        ?? (pool[cls] || [])[seen[cls] - 1]
      content = recorded ?? '{}'
    }
    log.push({ n: log.length + 1, cls, model: payload?.model || null })
    return {
      id: `hostile-stub-${log.length}`, object: 'chat.completion',
      model: payload?.model || 'openai/gpt-oss-120b',
      choices: [{ index: 0, finish_reason: 'stop',
        message: { role: 'assistant', content } }],
      usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0, cost: 0 },
    }
  }
  return { respond, log, seen }
}
