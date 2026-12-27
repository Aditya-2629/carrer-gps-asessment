// Dynamic fault list for report UI (dev/local preview, 23 Dec 2026).
// Claude brings a different problem on every resume because it reads fresh.
// Our UI looked templatized because the report showed fixed sections
// and the fault detector was unwired. This module turns the detector + critic-style checks into
// a ranked, candidate-specific fault list:
// the exact line, why the impact on the result, a fix or a question for the candidate.
// What is not a fault will not come into the list at all. There is no production wiring.
import { detectResumeFaults, normalizeResumeForFaults, parseDateRange }
  from '../agents/resume/faultDetector.js'

const SEV_SCORE = { high: 90, medium: 60, low: 30 }
// Impact weight: what stops a shortlist goes on top.
const TYPE_BOOST = {
  current_role_no_results: 25, timeline_gap: 18, yoe_claim_mismatch: 20,
  percent_without_baseline: 15, degree_overlap_unlabelled: 12,
  summary_claim_unanchored: 12, generic_system_unnamed: 10,
  domain_vocab_depth_missing: 10, attribution_mismatch: 8,
  causality_unclear: 8, claimed_skills_unproven: 6,
  weak_project_no_result: 6, off_target_project: 6,
}
const IMPACT_WHY = {
  current_role_no_results: 'A recruiter looks at the current role first. If there is no number there, the resume looks like a list of duties, not proof of impact — this is what stops the shortlist.',
  timeline_gap: 'A gap without a reason is filled in by the recruiter themselves, with the worst reason. A one-line explanation ends this question.',
  percent_without_baseline: 'A % without a baseline looks invented, even if it is true. The reviewer discounts that number.',
  degree_overlap_unlabelled: 'Reading a full-time role along with a degree, the reviewer doubts the whole timeline.',
  summary_claim_unanchored: 'If a summary claim finds no proof in a bullet, trust falls in the first 6 seconds.',
  generic_system_unnamed: 'A hiring manager looks for their own system name. A generic name also misses the keyword filter.',
  claimed_skills_unproven: 'The skills wall is necessary for search, but questions will come on these in the interview — preparation is needed.',
  weak_project_no_result: 'A project without a result looks like a tutorial exercise, even if the work is real.',
}
const clip = (s, n = 200) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t }
const hasNumber = (s) => /\d/.test(s)

export function buildDynamicFaultList(resume, options = {}) {
  const r = normalizeResumeForFaults(resume)
  // Present means today — the system date, never hardcoded.
  const now = options.now ? new Date(options.now) : new Date()
  const nowIdx = now.getFullYear() * 12 + now.getMonth()
  const base = detectResumeFaults(resume, { ...options, now })
  const faults = base.faults.map((f) => ({ ...f }))

  // --- critic-style dynamic checks that were not in the detector ---
  // 1. Not even one number in the current role (the Sanjana case)
  const current = r.roles[0]
  if (current && current.bullets.length >= 4 &&
      !current.bullets.some(hasNumber)) {
    faults.push({
      type: 'current_role_no_results', severity: 'high', section: 'experience',
      owner: 'candidate',
      evidence: `${current.role} at ${current.company} (${current.dates}) — ${current.bullets.length} bullets, not a number in even one. First bullet: "${clip(current.bullets[0], 160)}"`,
      explanation: 'The current role only states duties, not a result. An older role % does not make up for this.',
      confirmQuestion: `In the current role, how many dashboards/reports were made, how many people use them, and how much time was saved? Only 3-4 real numbers will change this.`,
    })
  }
  // 2. Timeline gap (4+ months between roles)
  const ivs = r.roles.map((role) => ({ role, iv: parseDateRange(role.dates, nowIdx) }))
    .filter((x) => x.iv).sort((a, b) => a.iv.start - b.iv.start)
  const degIvs = r.education.map((e) => parseDateRange(e.dates, nowIdx)).filter(Boolean)
  for (let i = 1; i < ivs.length; i++) {
    const gap = ivs[i].iv.start - ivs[i - 1].iv.end - 1
    // A gap during studies is not a fault — if the degree covers most of the gap,
    // no fault is made at all.
    const gapStart = ivs[i - 1].iv.end + 1, gapEnd = ivs[i].iv.start - 1
    const covered = degIvs.reduce((a, d) =>
      a + Math.max(0, Math.min(d.end, gapEnd) - Math.max(d.start, gapStart) + 1), 0)
    if (gap >= 4 && covered < gap * 0.6) {
      faults.push({
        type: 'timeline_gap', severity: gap >= 10 ? 'high' : 'medium',
        section: 'experience', owner: 'candidate',
        evidence: `After ${ivs[i - 1].role.company} (${ivs[i - 1].role.dates}), ${ivs[i].role.company} (${ivs[i].role.dates}) — a gap of about ${gap} months in between, with no reason in the resume.`,
        explanation: 'A gap by itself is not a fault; a gap without a reason becomes a question.',
        confirmQuestion: 'What was there at that time — studies, job search, family, something else? One true line is enough.',
      })
    }
  }
  // 3. A summary claim whose proof is only in an older role (automation)
  const autoSummary = /automat/i.test(r.summary)
  if (autoSummary && current && !current.bullets.some((b) => /automat/i.test(b))) {
    faults.push({
      type: 'summary_claim_unanchored', severity: 'medium', section: 'summary',
      owner: 'pipeline',
      evidence: `Summary: "${clip(r.summary, 180)}" — but automation is not seen in any bullet of the current role (${current.company}).`,
      explanation: 'The claim can be true from an older role, but reading the summary it looks like current work. Anchor it or add current proof.',
      confirmQuestion: 'Have you automated something in the current role? If yes, what and how much time was saved? If not, we will write the summary tied to the older role.',
    })
  }
  // 4. Claimed skills with no bullet proof (grouped, top names)
  const bulletText = r.roles.flatMap((x) => x.bullets).join(' ').toLowerCase()
  const projText = r.projects.flatMap((x) => x.bullets).join(' ').toLowerCase()
  const skillNames = [...new Set(r.skills.flatMap((s) =>
    s.split(/[:|,]/).map((x) => x.trim()).filter((x) => x.length > 2 && x.length < 40)))]
  const unproven = skillNames.filter((s) =>
    !bulletText.includes(s.toLowerCase()) && !projText.includes(s.toLowerCase()) &&
    !r.summary.toLowerCase().includes(s.toLowerCase()))
  if (unproven.length >= 5) {
    faults.push({
      type: 'claimed_skills_unproven', severity: 'low', section: 'skills',
      owner: 'candidate',
      evidence: `${unproven.length} claimed skills have no bullet proof, such as: ${unproven.slice(0, 8).join(', ')}.`,
      explanation: 'These skills will stay in the wall for search (response USP); they will not be removed. But questions on them in the interview are certain.',
      confirmQuestion: 'Which of these were actually used in work? Keep one example ready for each; the list is given in the prep document.',
    })
  }

  // Rank by impact, dedupe same type+evidence start
  const seen = new Set()
  const ranked = faults.filter((f) => {
    const k = f.type + '|' + String(f.evidence).slice(0, 60)
    if (seen.has(k)) return false; seen.add(k); return true
  }).map((f, i) => ({
    rank: 0,
    type: f.type, severity: f.severity, section: f.section, owner: f.owner,
    impactScore: (SEV_SCORE[f.severity] || 30) + (TYPE_BOOST[f.type] || 0),
    evidence: f.evidence,
    whyItMatters: IMPACT_WHY[f.type] || f.explanation,
    explanation: f.explanation,
    fixOrQuestion: f.confirmQuestion,
    _i: i,
  })).sort((a, b) => b.impactScore - a.impactScore || a._i - b._i)
  ranked.forEach((f, i) => { f.rank = i + 1; delete f._i })

  return {
    schema: 'dynamic-fault-list/v1',
    generatedFrom: 'faultDetector + critic-style checks (local dev, not wired)',
    summary: {
      total: ranked.length,
      high: ranked.filter((f) => f.severity === 'high').length,
      medium: ranked.filter((f) => f.severity === 'medium').length,
      low: ranked.filter((f) => f.severity === 'low').length,
      candidateOwned: ranked.filter((f) => f.owner === 'candidate').length,
      pipelineOwned: ranked.filter((f) => f.owner !== 'candidate').length,
    },
    faults: ranked,
  }
}
export default buildDynamicFaultList
