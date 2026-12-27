// Writer rules from 26 Dec 2026 Claude rounds — wired into the actual
// writer prompt (fullResumeRewrite) + code helpers the brief carries.
// USP intact: skills wall stays, suggested metrics stay (size only),
// no one-page cut, no invented intern/part-time labels, no invented
// events/facts/links. Local only.
import { parseDateRange } from '../validation/checklistAudit.js'
import { PRECISION } from '../../../ai/promptPrecision.js'
import { checkSummaryVoiceOutput } from './summaryVoice27Dec.js'

export const WRITER_RULES_26DEC = `
12. 26 Dec checklist rules (gate-enforced on the final exported PDF; a code FAIL blocks delivery and your output is sent back with the fail reasons):
- Summary: lead with ONE strongest result, then domain. Never stitch three results together. Name the current employer at most once in the summary. Summary years must equal code-computed claimable years, and any domain-specific years claim ("6 years in healthcare claims") must not exceed code-computed tenure in roles that actually show that domain (brief.domainYears) — total years is not domain years.
- Suggested-metric allocation: weakest role first (lowest numbered-bullet share), current role second, cap 6 added per resume and 4 per role. State allocation in prep. Density target 40-50% of experience bullets numbered, 50-60% in the current role, cap-aware: if the cap makes the target unreachable, say so in prep instead of padding. Where the candidate already has numbers, add 0-1; where empty, add up to the cap.
- Size only, never events: a suggested metric gives size to an improvement/scope the original bullet already claims. Never invent a new outcome, ownership, client, link, location, issuer, or measure name. Place suggested metrics only on live/production-claim bullets, never on proof-of-concept/proposed/design-only bullets.
- Percent metrics: name the object moved and the scope in the bullet ("cut duplicate records 24% in monthly claims extracts"); baseline/before-after goes in prep, never invented in the bullet. No repeated added percent, no plus-form added numbers beyond 2, no unsure forms ("about half", "~85%") in added text.
- Function-word frequency: no templating word ("across", "within", "through") more than 6 times resume-wide; vary sentence shape, semicolon result;duties shape under 25% of bullets, no opener repeated more than 3 times.
- No vague result endings ("improving reporting", "freeing analyst time", "manual effort dropped") — end with a purpose clause or a scoped number already earned; do not add a number just to fix wording.
- Reverse wall check: every tool/skill named in a bullet must also be in the skills wall; wall-only skills stay in the wall (ATS/recruiter search) with prep-verify, never trimmed to please a reviewer.
- Summary-experience alignment: every employer/domain/tool claim in the summary must appear in that employer's bullets; no unbacked summary claim.
- Remove only obvious duplicate skill expansions (Excel + Advanced Excel); never trim the wall, never cut bullets to force one page, never add intern/part-time labels the candidate did not state.
- Tense: current role present, ended roles/projects past, including mid-bullet and secondary verbs.
- Detail/depth restore (26 Dec evening, response test: new 0% forced-choice, thin laga): har original pointer/detail rakho — tool, scope, audience, method, constraint, outcome. Bullet ki lambai original bullet ke 90-115% rakho; kaatna sirf dohraav/filler hai, baat nahi. Resume total words original ke 95% se kam nahi (summary/wall alag). Chhota saaf resume goal nahi hai; detail hi depth hai.
- JD keyword weaving: brief.jdKeywords mein se jo keyword candidate ke wall/original bullet mein proof rakhta hai, use usi bullet mein natural jagah ghusao jahan woh kaam hua (exact keyword phrase, ek bullet mein max 2 naye keyword). Jiska proof nahi, woh wall-only rahega, bullet mein invent nahi hoga. Target: JD keyword coverage original se kam kabhi nahi, bullet coverage badhe sirf wall nahi.` + PRECISION.writer

const yearsBetween = (a, b) => Math.max(0, (b - a) / (365.25 * 24 * 3600 * 1000))

// Domain tenure: only roles whose title/company/bullets show the domain
// keywords count. Overlaps merged so double-counting cannot inflate.
export function computeDomainYears(roles = [], domainKeywords = []) {
  const kws = domainKeywords.map((k) => String(k).toLowerCase()).filter(Boolean)
  const spans = []
  const perRole = []
  for (const r of roles) {
    const hay = `${r.title || ''} ${r.company || ''} ${(r.bullets || []).join(' ')}`.toLowerCase()
    const inDomain = kws.length === 0 || kws.some((k) => hay.includes(k))
    const { start, end } = parseDateRange(r.dates || '')
    const yrs = start && end ? yearsBetween(start, end) : 0
    perRole.push({ company: r.company || '', dates: r.dates || '', inDomain, years: +yrs.toFixed(2) })
    if (inDomain && start && end) spans.push([start.getTime(), end.getTime()])
  }
  spans.sort((a, b) => a[0] - b[0])
  let totalMs = 0, cur = null
  for (const s of spans) {
    if (!cur) cur = [...s]
    else if (s[0] <= cur[1]) cur[1] = Math.max(cur[1], s[1])
    else { totalMs += cur[1] - cur[0]; cur = [...s] }
  }
  if (cur) totalMs += cur[1] - cur[0]
  const domainYears = totalMs / (365.25 * 24 * 3600 * 1000)
  return { domainYears: +domainYears.toFixed(2), claimableDomainYears: Math.floor(domainYears), perRole }
}

// Weakest-role-first allocation of the suggested-metric cap.
export function allocateSuggestedMetrics(roles = [], { capTotal = 6, capPerRole = 4, hasNumber } = {}) {
  const num = hasNumber || ((t) => /\d/.test(String(t).replace(/\b(?:19|20)\d{2}\b/g, '')))
  const stats = roles.map((r, i) => {
    const bullets = r.bullets || []
    const numbered = bullets.filter((b) => num(typeof b === 'string' ? b : b.text || b.rewritten || '')).length
    return { roleIndex: i, company: r.company || '', total: bullets.length, numbered,
      share: bullets.length ? numbered / bullets.length : 1,
      isCurrent: /present|current/i.test(r.dates || '') || Boolean(r.isCurrent) }
  })
  // weakest first; current role wins ties (second priority overall)
  const order = [...stats].sort((a, b) => a.share - b.share || (b.isCurrent - a.isCurrent))
  let left = capTotal
  const allocation = stats.map((s) => ({ ...s, allocated: 0 }))
  for (const s of order) {
    if (left <= 0) break
    // bullets needed to reach ~50% numbered in that role, capped
    const want = Math.max(0, Math.ceil(s.total * 0.5) - s.numbered)
    const give = Math.min(want, capPerRole, left)
    allocation[s.roleIndex].allocated = give
    left -= give
  }
  return { capTotal, capPerRole, allocatedTotal: capTotal - left, allocation }
}

const OBVIOUS_DUP = [
  [/^advanced excel$/i, 'excel'], [/^ms excel$/i, 'excel'], [/^microsoft excel$/i, 'excel'],
  [/^advanced sql$/i, 'sql'], [/^core java$/i, 'java'],
]
// Remove only obvious expansions when the base skill is also present.
export function dedupeObviousSkillDuplicates(names = []) {
  const lower = new Set(names.map((n) => String(n).trim().toLowerCase()))
  const removed = []
  const kept = names.filter((n) => {
    for (const [re, base] of OBVIOUS_DUP) {
      if (re.test(String(n).trim()) && lower.has(base)) { removed.push(n); return false }
    }
    return true
  })
  return { kept, removed }
}

// --- Confidence rules 26 Dec 2026 night (judge confidence 59.5-65.5%,
// target >75%): margin summary/headline/keyword exact-phrase se aata hai,
// detail barabar rehne par bhi. GPT-OSS ko specific instruction:
export const CONFIDENCE_RULES_26DEC = `
13. Confidence rules (26 Dec night critic loop; gate/critic check karega):
- Headline: target title + bullet-proven top tools + "Open to Work" exact phrase hamesha. Headline mein wall-only unproven skill kabhi nahi.
- Summary pehla sentence: sabse bada proven result/scale pehle, phir domain. Teen result ek sentence mein mat jodo. Summary ki har claim bullet mein proof rakhe.
- JD keyword exact phrase: brief.jdKeywords ka exact phrase (jaise "Data Visualization", "Statistical Analysis", "REST APIs") sirf wahan likho jahan candidate ka kaam proof deta hai — synonym ko exact phrase mein badalna proof hai, naya skill jodna invention hai. Proof nahi to phrase bilkul nahi, wall-only bhi nahi agar candidate ne claim hi nahi kiya.
- Skills wall: exact duplicate skill do category mein dobara mat likho (Java teen baar = dump smell); har category mein bullet-proven skill pehle, wall-only baad mein. Wall trim kabhi nahi.
- Kamzor bullet (koi result/scope nahi): result ya scope pehle clause mein lao, number invent kiye bina; filler tail ("improving efficiency") kaato, pointer nahi.
- Number format ek jaisa: scale par comma (100,000+), percent par %; plus-form added number max 2.`

// Headline mein "Open to Work" code-certain jodo (dictionary pattern:
// chhoti galti, code fix, LLM call nahi).
export function ensureOpenToWorkHeadline(headline = '') {
  const h = String(headline || '').trim()
  if (!h) return 'Open to Work'
  if (/open to work/i.test(h)) return h
  return `${h} | Open to Work`
}

// Wall exact-duplicate dedupe across categories: pehli jagah rakho,
// baad wali exact repeat hatao. Coverage nahi girta, dump smell girta hai.
export function dedupeExactWallSkills(categorized = {}) {
  const seen = new Set(); const removed = []; const out = {}
  for (const [cat, skills] of Object.entries(categorized || {})) {
    out[cat] = []
    for (const sk of skills || []) {
      const key = String(sk).trim().toLowerCase()
      if (!key) continue
      if (seen.has(key)) { removed.push(sk); continue }
      seen.add(key); out[cat].push(sk)
    }
  }
  return { categorized: out, removed }
}

// Human-voice rule (Aditya 26 Dec 2026 IST 23:29): rewrite machine-generated
// bilkul nahi lagna chahiye.
export const HUMAN_VOICE_RULE_26DEC = `
14. Human voice (Aditya hard rule): resume candidate ke apne likhe jaisa lage, machine-generated bilkul nahi.
- Candidate ke apne shabd/phrase jahan sahi hain wahan barkaraar rakho; sirf galti, tense, ya kamzor jagah badlo. Har bullet ko ek hi template (verb + tool + result) mein mat dhaalo — bullet ki lambai aur shape natural vary kare, kuch chhote kuch lambe jaise insaan likhta hai.
- Summary machine-jaisi nahi: "results-driven professional with X years of experience in leveraging..." type opener banned. Candidate ki awaaz mein seedhi baat, uske domain ke shabd.
- Ek hi opener/verb 3 se zyada bullet mein nahi; ek hi tail clause do bullet mein nahi; har bullet mein number ghusana bhi machine tell hai — density rule ke andar raho. Code gate naapega (27 Dec): opener max 3, lambai CV kam se kam 15% (6+ bullet), template naap max 40%, khaali phrase summary+bullet dono mein 0, candidate ke asal shabd 50% se kam bache to flag. Lambai variance original ke 90-115% ke andar, pointer kaat kar nahi.
- Judge test: padhne wale ko lage candidate ne khud likha hai, bas achhe se edit hua hai.`

// --- Claude rules 26 Dec 2026 night (Aditya: jo ho sakta hai achhe se
// implement karo). USP barkaraar: suggested metrics clean mein prep
// defence ke saath, skills wall bada, JD coverage kabhi nahi girta.
// One-tap confirm abhi implement NAHI (Aditya ka faisla baki) — sirf
// claim tag design note neeche hai.
export const CLAUDE_RULES_26DEC = `
15. Claude rules (26 Dec night; machine feel kam, USP poora):
- Skills wall sajawat: 4-5 category, har category EK hi line mein, bullet-proven skill pehle, wall-only baad mein. Exact duplicate ek hi baar. Top-10 JD skill jo candidate ke paas hai woh kisi bullet mein bhi aaye (proof wala bullet, invent nahi). Wall se skill sirf size ke liye kabhi mat ghatao — tool-heavy role (DevOps/data) mein 25-30 genuine skill chalega, kaato mat. Category ko 7-7 ki continuation line mein MAT todo — 26 Dec r5-vs-r6 same-judge blind test mein wall split machine feel +7 points le gaya aur r5 75% forced-choice jeeta; split wapas liya gaya hai.
- Metric density: numbered bullet kul ka max 50%, latest role mein zyada, purane role mein kam. Lagataar 2 se zyada metric bullet nahi — beech mein bina-number wala scope/story bullet rakho. Asli (source) number insaani dikhne ke liye kabhi mat hatao; density cap sirf suggested number jodne par hai. Sales/performance-marketing role mein 60-70% density normal hai, wahan cap 70%.
- Summary voice DYNAMIC hai (Aditya 27 Dec 2026): brief.summaryVoice ka faisla code naap se aata hai — original mein "I" natural + baat specific ho to first-person rakho, sirf JD shabd ghusao; "I" hai par baat khaali ho to no-I mein badlo specific banao; "I" hai hi nahi to no-I rakho, zabardasti "I" kabhi nahi. Lambai 40-60 words. Neeche SUMMARY VOICE FAISLA wali exact instruction hi final hai, seniority/role-type se awaaz tay mat karo.
- First-person VARIANT option (27 Dec unseen test): mazboot+specific summary (specificity 50%+, strength 55%+, khaali max ek phrase) par hi writer-made first-person variant allowed hai jab brief mein variant mode ho — "I" exact 1-3 baar, candidate ke asal number/shabd barkaraar. Kamzor/khaali/bina-summary par variant kabhi nahi, no-I hi. Default faisla variant se nahi badalta.
- Section order variant (27 Dec): default proof-first (summary, experience, projects, skills, education, certifications) hi hai; competencies-first (summary ke turant baad skills/Core Competencies) sirf brief.sectionOrder flag par judge A/B ke liye hai. Dono mein wall poora, koi section gayab nahi, content nahi badlega sirf hierarchy.
- Bullet order: JD-relevant aur sabse mazboot bullet upar SIRF jab candidate ki story flow na toote; har role mein ek jaisa uniform reorder mat karo (uniform rhythm machine tell hai, r6 test). Weak bullet (koi result/scope nahi) shrink karo ya filler tail kaato — pointer retention 85% se upar barkaraar, original detail gayab nahi. Current role ke bullet present tense mein, passive fragment opener ("Manual reporting replaced with...", "Trends compared to...") banned — exact verb se shuru karo (Replaces/Compares), dictionary-first repair.
- Claim tag (design note, one-tap confirm Aditya ka faisla baki): har number/skill claim ka tag prep mein rakho — source (original mein tha), derived (source se arithmetic), suggested (size humne diya, prep defence ke saath clean mein rahega USP se), confirmed (candidate ne confirm kiya). Tag sirf hisaab ke liye hai, suggested ko clean se hatana abhi rule nahi hai.`

const TOOL_HEAVY = /devops|data engineer|platform|cloud|site reliability|sre/i
const SALES_ROLE = /sales|performance marketing|growth marketing|media buy/i
const FIRST_PERSON_OK = /startup|design|content|copywrit|brand/i

// Wall sajawat: proof pehle, category EK line mein (skill kabhi ghatao
// mat). 7-7 continuation split 26 Dec r5-vs-r6 same-judge blind test mein
// machine feel badha gaya (r6 machine 73.5% vs r5 66.5%), isliye split
// wapas liya gaya. Tool-heavy mein cap 30.
export function organizeSkillsWall(categorized = {}, { proven = new Set(), role = '' } = {}) {
  const { categorized: deduped, removed } = dedupeExactWallSkills(categorized)
  const cap = TOOL_HEAVY.test(role) ? 30 : 35
  const out = {}; let total = 0
  for (const [cat, skills] of Object.entries(deduped)) {
    const sorted = [...skills].sort((a, b) =>
      (proven.has(String(b).toLowerCase()) ? 1 : 0) - (proven.has(String(a).toLowerCase()) ? 1 : 0))
    out[cat] = sorted; total += sorted.length
  }
  return { categorized: out, removed, total, cap, overCap: total > cap,
    note: total > cap ? 'wall cap se upar hai par skill ghatao mat — sajawat hi ilaaj hai (USP)' : 'wall cap ke andar' }
}

// Density check: sirf suggested jodne ka cap; source number kabhi nahi hat-ta.
export function checkMetricDensity(roles = [], { role = '' } = {}) {
  const capPct = SALES_ROLE.test(role) ? 70 : 50
  const hasNum = (t) => /\d/.test(String(t).replace(/\b(?:19|20)\d{2}\b/g, ''))
  let tot = 0, num = 0, maxConsec = 0
  const perRole = roles.map((r, i) => {
    const bs = r.bullets || []; let n = 0, cur = 0, mx = 0
    for (const b of bs) { const t = typeof b === 'string' ? b : b.text || ''
      if (hasNum(t)) { n++; cur++; mx = Math.max(mx, cur) } else cur = 0 }
    tot += bs.length; num += n; maxConsec = Math.max(maxConsec, mx)
    return { roleIndex: i, total: bs.length, numbered: n,
      densityPct: bs.length ? Math.round(100 * n / bs.length) : 0, maxConsecutive: mx }
  })
  const densityPct = tot ? Math.round(100 * num / tot) : 0
  return { densityPct, capPct, overCap: densityPct > capPct, maxConsecutive: maxConsec,
    consecutiveOk: maxConsec <= 2, perRole,
    note: 'cap sirf suggested number par; source number kabhi mat hatao' }
}

// Summary check: 40-60 words. Faisla (brief.summaryVoice) ho to gate
// usi se milega (27 Dec dynamic); faisla na ho to purana default
// bina-"I" (startup/design/content variant) barkaraar hai.
export function checkSummaryStyle(summary = '', { role = '', decision = null } = {}) {
  const words = String(summary).trim().split(/\s+/).filter(Boolean).length
  const firstPerson = /\bI\b|\bmy\b/i.test(summary)
  if (decision?.voice) {
    const gate = checkSummaryVoiceOutput(summary, decision)
    return { words, wordsOk: gate.wordsOk, firstPerson,
      firstPersonAllowed: decision.voice === 'first-person',
      voice: decision.voice, mode: decision.mode, issues: gate.issues,
      ok: gate.ok }
  }
  const firstPersonAllowed = FIRST_PERSON_OK.test(role)
  return { words, wordsOk: words >= 40 && words <= 60, firstPerson, firstPersonAllowed,
    ok: words >= 40 && words <= 60 && (!firstPerson || firstPersonAllowed) }
}

// Bullet order: JD-relevant + numbered mazboot bullet upar; weak neeche
// (hatao nahi — pointer retention barkaraar, sirf order badlo).
export function orderBulletsByRelevance(bullets = [], jdKeywords = []) {
  const kws = jdKeywords.map((k) => String(k).toLowerCase())
  const score = (b) => { const t = (typeof b === 'string' ? b : b.text || '').toLowerCase()
    return kws.filter((k) => t.includes(k)).length * 2 + (/\d/.test(t) ? 1 : 0) }
  return bullets.map((b, i) => ({ b, i, s: score(b) }))
    .sort((a, c) => c.s - a.s || a.i - c.i).map((x) => x.b)
}

// Claim tag design note (one-tap confirm pending Aditya decision):
// source | derived | suggested | confirmed. Suggested clean mein
// rahega (USP) jab tak Aditya one-tap par faisla nahi deta.
export function tagClaim({ inOriginal = false, arithmeticFromSource = false,
  candidateConfirmed = false } = {}) {
  if (candidateConfirmed) return 'confirmed'
  if (inOriginal) return 'source'
  if (arithmeticFromSource) return 'derived'
  return 'suggested'
}
