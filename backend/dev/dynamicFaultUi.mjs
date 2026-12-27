// Dynamic fault list for report UI (dev/local preview, 23 Dec 2026).
// Claude har resume par alag problem laata hai kyunki wo fresh padhta hai.
// Hamara UI templatized isliye lagta tha kyunki report fixed sections dikhata
// tha, fault detector unwired tha. Ye module detector + critic-style checks ko
// ek ranked, candidate-specific fault list mein badalta hai:
// exact line, result par impact kyun, fix ya candidate se sawaal.
// Jo galti nahi hai wo list mein aayegi hi nahi. Production wiring nahi hai.
import { detectResumeFaults, normalizeResumeForFaults, parseDateRange }
  from '../agents/resume/faultDetector.js'

const SEV_SCORE = { high: 90, medium: 60, low: 30 }
// Impact weight: jo cheez shortlist rok ti hai wo upar.
const TYPE_BOOST = {
  current_role_no_results: 25, timeline_gap: 18, yoe_claim_mismatch: 20,
  percent_without_baseline: 15, degree_overlap_unlabelled: 12,
  summary_claim_unanchored: 12, generic_system_unnamed: 10,
  domain_vocab_depth_missing: 10, attribution_mismatch: 8,
  causality_unclear: 8, claimed_skills_unproven: 6,
  weak_project_no_result: 6, off_target_project: 6,
}
const IMPACT_WHY = {
  current_role_no_results: 'Recruiter sabse pehle current role dekhta hai. Wahan number nahi to resume duties ki list lagta hai, proof of impact nahi — yahi shortlist rokta hai.',
  timeline_gap: 'Bina wajah ka gap recruiter khud bhar leta hai, sabse buri wajah se. Ek line ki safai is sawaal ko khatm kar deti hai.',
  percent_without_baseline: 'Baseline bina % invented lagta hai, chahe sach ho. Reviewer us number ko discount kar deta hai.',
  degree_overlap_unlabelled: 'Degree ke saath full-time role padh kar reviewer poori timeline par shaq karta hai.',
  summary_claim_unanchored: 'Summary ka daava bullet mein saboot na mile to pehle 6 second mein bharosa girta hai.',
  generic_system_unnamed: 'Hiring manager apne system ka naam dhoondta hai. Generic naam keyword filter se bhi miss hota hai.',
  claimed_skills_unproven: 'Skills wall search ke liye zaroori hai, lekin interview mein in par sawaal aayega — taiyaari chahiye.',
  weak_project_no_result: 'Result bina project tutorial exercise lagta hai, chahe kaam asli ho.',
}
const clip = (s, n = 200) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t }
const hasNumber = (s) => /\d/.test(s)

export function buildDynamicFaultList(resume, options = {}) {
  const r = normalizeResumeForFaults(resume)
  // Present matlab aaj — system date, kabhi hardcode nahi.
  const now = options.now ? new Date(options.now) : new Date()
  const nowIdx = now.getFullYear() * 12 + now.getMonth()
  const base = detectResumeFaults(resume, { ...options, now })
  const faults = base.faults.map((f) => ({ ...f }))

  // --- critic-style dynamic checks jo detector mein nahi the ---
  // 1. Current role mein ek bhi number nahi (Sanjana wala case)
  const current = r.roles[0]
  if (current && current.bullets.length >= 4 &&
      !current.bullets.some(hasNumber)) {
    faults.push({
      type: 'current_role_no_results', severity: 'high', section: 'experience',
      owner: 'candidate',
      evidence: `${current.role} at ${current.company} (${current.dates}) — ${current.bullets.length} bullets, ek mein bhi number nahi. Pehla bullet: "${clip(current.bullets[0], 160)}"`,
      explanation: 'Current role sirf duties batata hai, result nahi. Purane role ke % iski bharpai nahi karte.',
      confirmQuestion: `Current role mein kitne dashboard/report bane, kitne log use karte hain, kitna time bacha? 3-4 asli number hi isko badal denge.`,
    })
  }
  // 2. Timeline gap (roles ke beech 4+ mahine)
  const ivs = r.roles.map((role) => ({ role, iv: parseDateRange(role.dates, nowIdx) }))
    .filter((x) => x.iv).sort((a, b) => a.iv.start - b.iv.start)
  const degIvs = r.education.map((e) => parseDateRange(e.dates, nowIdx)).filter(Boolean)
  for (let i = 1; i < ivs.length; i++) {
    const gap = ivs[i].iv.start - ivs[i - 1].iv.end - 1
    // Padhai ke dauraan wala gap galti nahi hai — degree gap ka
    // zyada hissa cover kare to fault hi nahi banta.
    const gapStart = ivs[i - 1].iv.end + 1, gapEnd = ivs[i].iv.start - 1
    const covered = degIvs.reduce((a, d) =>
      a + Math.max(0, Math.min(d.end, gapEnd) - Math.max(d.start, gapStart) + 1), 0)
    if (gap >= 4 && covered < gap * 0.6) {
      faults.push({
        type: 'timeline_gap', severity: gap >= 10 ? 'high' : 'medium',
        section: 'experience', owner: 'candidate',
        evidence: `${ivs[i - 1].role.company} (${ivs[i - 1].role.dates}) ke baad ${ivs[i].role.company} (${ivs[i].role.dates}) — beech mein lagbhag ${gap} mahine ka gap, resume mein koi wajah nahi.`,
        explanation: 'Gap apne aap mein galti nahi hai, bina wajah ka gap sawaal ban jata hai.',
        confirmQuestion: 'Us samay kya tha — padhai, job search, family, kuch aur? Ek sachhi line kaafi hai.',
      })
    }
  }
  // 3. Summary daava jiska saboot sirf purane role mein hai (automation)
  const autoSummary = /automat/i.test(r.summary)
  if (autoSummary && current && !current.bullets.some((b) => /automat/i.test(b))) {
    faults.push({
      type: 'summary_claim_unanchored', severity: 'medium', section: 'summary',
      owner: 'pipeline',
      evidence: `Summary: "${clip(r.summary, 180)}" — lekin current role (${current.company}) ke kisi bullet mein automation nahi dikhta.`,
      explanation: 'Daava sach ho sakta hai purane role se, lekin summary padh kar lagta hai current kaam hai. Anchor karo ya current saboot jodo.',
      confirmQuestion: 'Current role mein kuch automate kiya hai? Agar haan, kya aur kitna time bacha? Nahi to summary ko purane role se jod kar likhenge.',
    })
  }
  // 4. Claimed skills jinka bullet saboot nahi (grouped, top naam)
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
      evidence: `${unproven.length} claimed skills ka bullet saboot nahi, jaise: ${unproven.slice(0, 8).join(', ')}.`,
      explanation: 'Ye skills search ke liye wall mein rahenge (response USP), hataye nahi jayenge. Lekin interview mein in par sawaal pakka hai.',
      confirmQuestion: 'Inmein se kaunsi asal mein kaam mein use hui hain? Ek-ek example taiyaar rakho, prep document mein list di hai.',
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
