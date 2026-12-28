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
- Detail/depth restore (26 Dec evening, response test: new 0% forced-choice, felt thin): keep every original pointer/detail — tool, scope, audience, method, constraint, outcome. Keep bullet length at 90-115% of the original bullet; cut only repetition/filler, not substance. Resume total words not less than 95% of the original (summary/wall separate). A short clean resume is not the goal; detail itself is depth.
- JD keyword weaving: from brief.jdKeywords, a keyword that has proof in the candidate's wall/original bullet should be woven at a natural place in that same bullet where that work happened (exact keyword phrase, max 2 new keywords in one bullet). One with no proof will stay wall-only and will not be invented into a bullet. Target: JD keyword coverage never less than the original; bullet coverage should rise, not only the wall.` + PRECISION.writer

const yearsBetween = (a, b) => Math.max(0, (b - a) / (365.25 * 24 * 3600 * 1000))

// Domain tenure: only roles whose title/company/bullets show the domain
// keywords count. Overlaps merged so double-counting cannot inflate.
const str51 = (v) => (typeof v === 'string' ? v : '')
const plain51 = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null)
const bulletText51 = (b) => (typeof b === 'string' ? b
  : plain51(b) ? str51(b.text) || str51(b.rewritten) || str51(b.rewrittenText) : '')

export function computeDomainYears(roles = [], domainKeywords = []) {
  // Round51: null role / bullets string / keywords string par crash,
  // object company/dates perRole mein passthrough — sirf asal shape.
  const kws = (Array.isArray(domainKeywords) ? domainKeywords : [])
    .filter((k) => typeof k === 'string').map((k) => k.toLowerCase()).filter(Boolean)
  const spans = []
  const perRole = []
  for (const raw of Array.isArray(roles) ? roles : []) {
    const r = plain51(raw) || {}
    const bullets = Array.isArray(r.bullets) ? r.bullets.map(bulletText51) : []
    const hay = `${str51(r.title)} ${str51(r.company)} ${bullets.join(' ')}`.toLowerCase()
    const inDomain = kws.length === 0 || kws.some((k) => hay.includes(k))
    const { start, end } = parseDateRange(str51(r.dates))
    const yrs = start && end ? yearsBetween(start, end) : 0
    perRole.push({ company: str51(r.company), dates: str51(r.dates), inDomain, years: +yrs.toFixed(2) })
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
export function allocateSuggestedMetrics(roles = [], opts = {}) {
  // Round51: cap [6]/true/'6'/-1 par allocated -1/fake cap, null role /
  // bullets string crash — cap sirf band-wala integer, baaki default.
  const o = plain51(opts) || {}
  const capBand = (v, dflt) => (Number.isInteger(v) && v >= 0 && v <= 20 ? v : dflt)
  const capTotal = capBand(o.capTotal, 6)
  const capPerRole = capBand(o.capPerRole, 4)
  const num = typeof o.hasNumber === 'function' ? o.hasNumber
    : ((t) => /\d/.test(str51(t).replace(/\b(?:19|20)\d{2}\b/g, '')))
  const stats = (Array.isArray(roles) ? roles : []).map((raw, i) => {
    const r = plain51(raw) || {}
    const bullets = Array.isArray(r.bullets) ? r.bullets : []
    const numbered = bullets.filter((b) => num(bulletText51(b))).length
    return { roleIndex: i, company: str51(r.company), total: bullets.length, numbered,
      share: bullets.length ? numbered / bullets.length : 1,
      isCurrent: /present|current/i.test(str51(r.dates)) || r.isCurrent === true }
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
  // Round51: string names crash, object/true/array skill wall mein kept.
  const list = (Array.isArray(names) ? names : []).filter((n) => typeof n === 'string' && n.trim())
  const lower = new Set(list.map((n) => n.trim().toLowerCase()))
  const removed = []
  const kept = list.filter((n) => {
    for (const [re, base] of OBVIOUS_DUP) {
      if (re.test(n.trim()) && lower.has(base)) { removed.push(n); return false }
    }
    return true
  })
  return { kept, removed }
}

// --- Confidence rules 26 Dec 2026 night (judge confidence 59.5-65.5%,
// target >75%): the margin comes from summary/headline/keyword exact-phrase,
// even when detail stays equal. Specific instruction to GPT-OSS:
export const CONFIDENCE_RULES_26DEC = `
13. Confidence rules (26 Dec night critic loop; gate/critic will check):
- Headline: target title + bullet-proven top tools + "Open to Work" exact phrase always. Never a wall-only unproven skill in the headline.
- Summary first sentence: biggest proven result/scale first, then domain. Do not join three results in one sentence. Every summary claim must have proof in a bullet.
- JD keyword exact phrase: write the exact phrase from brief.jdKeywords (such as "Data Visualization", "Statistical Analysis", "REST APIs") only where the candidate's work gives proof — changing a synonym into the exact phrase is proof; adding a new skill is invention. No proof means no phrase at all, not even wall-only if the candidate never claimed it.
- Skills wall: do not write an exact duplicate skill again in two categories (Java three times = dump smell); in every category bullet-proven skills first, wall-only later. Never trim the wall.
- Weak bullet (no result/scope): bring result or scope into the first clause, without inventing a number; cut the filler tail ("improving efficiency"), not the pointer.
- Number format uniform: comma on scale (100,000+), % on percent; plus-form added numbers max 2.`

// Add "Open to Work" to the headline code-certain (dictionary pattern:
// small fault, code fix, no LLM call).
export function ensureOpenToWorkHeadline(headline = '') {
  // Round46: "Not Open to Work" / "Open to Workshops" locked phrase
  // jaisa pass ho jaata tha — negation hatao, word-boundary check karo.
  const h = (typeof headline === 'string' ? headline : '').trim() // Round50 object/true/array fake nahi
    .replace(/\b(?:not|never|no longer)\s+#?open[\s-]*to[\s-]*work\b/gi, '')
    .replace(/\b(?:not|never|no longer)\s+open for work\b/gi, '')
    .replace(/\s*\|\s*(?=\|)/g, '').replace(/^[\s|]+|[\s|]+$/g, '').trim()
  if (!h) return 'Open to Work'
  if (/\bopen to work\b/i.test(h)) return h
  return `${h} | Open to Work`
}

// Wall exact-duplicate dedupe across categories: keep the first place,
// remove later exact repeats. Coverage does not fall; dump smell falls.
export function dedupeExactWallSkills(categorized = {}) {
  const seen = new Set(); const removed = []; const out = {}
  // Round50: category string ho to char-char skills (S/Q/L wall mein),
  // object/true/array skill wall mein passthrough + asal SQL duplicate kha jaata tha.
  const cats = categorized && typeof categorized === 'object' && !Array.isArray(categorized) ? categorized : {}
  for (const [cat, skills] of Object.entries(cats)) {
    out[cat] = []
    for (const sk of Array.isArray(skills) ? skills : []) {
      if (typeof sk !== 'string') continue
      const key = sk.trim().toLowerCase()
      if (!key) continue
      if (seen.has(key)) { removed.push(sk); continue }
      seen.add(key); out[cat].push(sk)
    }
  }
  return { categorized: out, removed }
}

// Human-voice rule (Aditya 26 Dec 2026 IST 23:29): the rewrite must not
// look machine-generated at all.
export const HUMAN_VOICE_RULE_26DEC = `
14. Human voice (Aditya hard rule): the resume should look like the candidate wrote it themselves, not machine-generated at all.
- Keep the candidate's own words/phrases where they are right; change only mistakes, tense, or weak places. Do not cast every bullet into one template (verb + tool + result) — bullet length and shape should vary naturally, some short, some long, the way a person writes.
- Summary not machine-like: "results-driven professional with X years of experience in leveraging..." type opener banned. Straight talk in the candidate's voice, in their domain's words.
- The same opener/verb in no more than 3 bullets; the same tail clause in no two bullets; pushing a number into every bullet is also a machine tell — stay inside the density rule. Code gate will measure (27 Dec): opener max 3, length CV at least 15% (6+ bullets), template measure max 40%, empty phrases 0 in both summary+bullets, flag if less than 50% of the candidate's actual words remain. Length variance within 90-115% of the original, not by cutting pointers.
- Judge test: the reader should feel the candidate wrote it themselves, just well edited.`

// --- Claude rules 26 Dec 2026 night (Aditya: whatever can be done, implement it well).
// USP kept: suggested metrics in the clean version with prep
// defence, skills wall large, JD coverage never falls.
// One-tap confirm is NOT implemented yet (Aditya's decision pending) — only
// the claim tag design note is below.
export const CLAUDE_RULES_26DEC = `
15. Claude rules (26 Dec night; less machine feel, USP complete):
- Skills wall presentation: 4-5 categories, every category in ONE line, bullet-proven skills first, wall-only later. Exact duplicate only once. A top-10 JD skill the candidate has should also appear in some bullet (a bullet with proof, not invented). Never reduce skills from the wall just for size — in a tool-heavy role (DevOps/data) 25-30 genuine skills are fine; do not cut. Do NOT break a category into 7-7 continuation lines — in the 26 Dec r5-vs-r6 same-judge blind test the wall split took machine feel +7 points and r5 won 75% forced-choice; the split has been taken back.
- Metric density: numbered bullets max 50% of the total, more in the latest role, less in older roles. No more than 2 metric bullets in a row — keep a no-number scope/story bullet in between. Never remove actual (source) numbers to look human; the density cap is only on adding suggested numbers. In sales/performance-marketing roles 60-70% density is normal; the cap there is 70%.
- Summary voice is DYNAMIC (Aditya 27 Dec 2026): the brief.summaryVoice decision comes from code measurement — if "I" in the original is natural + the content is specific, keep first-person and only weave in JD words; if "I" is there but the content is empty, change to no-I and make it specific; if there is no "I" at all, keep no-I, never force "I". Length 40-60 words. The exact SUMMARY VOICE DECISION instruction below is final; do not decide the voice from seniority/role-type.
- First-person VARIANT option (27 Dec unseen test): a writer-made first-person variant is allowed only on a strong+specific summary (specificity 50%+, strength 55%+, empty max one phrase) when the brief has variant mode — "I" exactly 1-3 times, the candidate's actual numbers/words kept. Never a variant on a weak/empty/no-summary case; no-I only. The default decision does not change because of the variant.
- Section order variant (27 Dec): the default is proof-first (summary, experience, projects, skills, education, certifications) only; competencies-first (skills/Core Competencies right after the summary) is only on the brief.sectionOrder flag for judge A/B. In both, the wall is complete, no section missing; content will not change, only hierarchy.
- Bullet order: JD-relevant and strongest bullets on top ONLY when the candidate's story flow does not break; do not do the same uniform reorder in every role (uniform rhythm is a machine tell, r6 test). Shrink a weak bullet (no result/scope) or cut its filler tail — pointer retention kept above 85%, original detail not missing. Current role bullets in present tense; passive fragment openers ("Manual reporting replaced with...", "Trends compared to...") banned — start with the exact verb (Replaces/Compares), dictionary-first repair.
- Claim tag (design note, one-tap confirm Aditya's decision pending): keep a tag for every number/skill claim in prep — source (it was in the original), derived (arithmetic from source), suggested (we gave the size; it will stay in the clean version with prep defence, for the USP), confirmed (the candidate confirmed it). The tag is only for accounting; removing suggested from the clean version is not a rule yet.`

const TOOL_HEAVY = /devops|data engineer|platform|cloud|site reliability|sre/i
const SALES_ROLE = /sales|performance marketing|growth marketing|media buy/i
const FIRST_PERSON_OK = /startup|design|content|copywrit|brand/i

// Wall presentation: proof first, category in ONE line (never reduce skills).
// The 7-7 continuation split increased machine feel in the 26 Dec r5-vs-r6 same-judge blind test
// (r6 machine 73.5% vs r5 66.5%), so the split
// was taken back. Cap 30 in tool-heavy.
export function organizeSkillsWall(categorized = {}, opts = {}) {
  // Round51: proven string/array par .has crash, opts null crash,
  // role array par tool-heavy cap fake — sirf asal Set/string.
  const o = plain51(opts) || {}
  const proven = o.proven instanceof Set ? o.proven : new Set()
  const { categorized: deduped, removed } = dedupeExactWallSkills(categorized)
  const cap = TOOL_HEAVY.test(str51(o.role)) ? 30 : 35
  const out = {}; let total = 0
  for (const [cat, skills] of Object.entries(deduped)) {
    const sorted = [...skills].sort((a, b) =>
      (proven.has(String(b).toLowerCase()) ? 1 : 0) - (proven.has(String(a).toLowerCase()) ? 1 : 0))
    out[cat] = sorted; total += sorted.length
  }
  return { categorized: out, removed, total, cap, overCap: total > cap,
    note: total > cap ? 'wall is above the cap but do not reduce skills — presentation is the only remedy (USP)' : 'wall within the cap' }
}

// Density check: cap only on adding suggested; source numbers are never removed.
export function checkMetricDensity(roles = [], opts = {}) {
  // Round51: null role/bullet crash, roles string crash, role array
  // par sales cap 70 fake — density gate asal shape par hi.
  const capPct = SALES_ROLE.test(str51(plain51(opts)?.role)) ? 70 : 50
  const hasNum = (t) => /\d/.test(str51(t).replace(/\b(?:19|20)\d{2}\b/g, ''))
  let tot = 0, num = 0, maxConsec = 0
  const perRole = (Array.isArray(roles) ? roles : []).map((raw, i) => {
    const r = plain51(raw) || {}
    const bs = Array.isArray(r.bullets) ? r.bullets : []; let n = 0, cur = 0, mx = 0
    for (const b of bs) { const t = bulletText51(b)
      if (hasNum(t)) { n++; cur++; mx = Math.max(mx, cur) } else cur = 0 }
    tot += bs.length; num += n; maxConsec = Math.max(maxConsec, mx)
    return { roleIndex: i, total: bs.length, numbered: n,
      densityPct: bs.length ? Math.round(100 * n / bs.length) : 0, maxConsecutive: mx }
  })
  const densityPct = tot ? Math.round(100 * num / tot) : 0
  return { densityPct, capPct, overCap: densityPct > capPct, maxConsecutive: maxConsec,
    consecutiveOk: maxConsec <= 2, perRole,
    note: 'cap only on suggested numbers; never remove source numbers' }
}

// Summary check: 40-60 words. If there is a decision (brief.summaryVoice), the gate
// will match it (27 Dec dynamic); if there is no decision, the old default
// without "I" (startup/design/content variant) is kept.
export function checkSummaryStyle(summary = '', opts = {}) {
  // Round51: summary object "[object Object]" 2 words, array summary
  // asal words gin ke gate pass lane — sirf asal string summary.
  const o = plain51(opts) || {}
  const role = str51(o.role)
  const decision = plain51(o.decision)
  summary = str51(summary)
  const words = summary.trim().split(/\s+/).filter(Boolean).length
  const firstPerson = /\bI\b|\bmy\b/i.test(summary)
  if (typeof decision?.voice === 'string' && decision.voice) {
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

// Bullet order: JD-relevant + numbered strong bullets on top; weak below
// (do not remove — pointer retention kept, only change the order).
export function orderBulletsByRelevance(bullets = [], jdKeywords = []) {
  // Round51: bullets string crash, garbage bullet/keyword passthrough
  // order mein — sirf asal bullet (string/plain object), asal keyword.
  const kws = (Array.isArray(jdKeywords) ? jdKeywords : [])
    .filter((k) => typeof k === 'string' && k.trim()).map((k) => k.toLowerCase())
  const list = (Array.isArray(bullets) ? bullets : [])
    .filter((b) => typeof b === 'string' || plain51(b))
  const score = (b) => { const t = bulletText51(b).toLowerCase()
    return kws.filter((k) => t.includes(k)).length * 2 + (/\d/.test(t) ? 1 : 0) }
  return list.map((b, i) => ({ b, i, s: score(b) }))
    .sort((a, c) => c.s - a.s || a.i - c.i).map((x) => x.b)
}

// Claim tag design note (one-tap confirm pending Aditya decision):
// source | derived | suggested | confirmed. Suggested will stay in the clean version
// (USP) until Aditya gives a decision on one-tap.
export function tagClaim(input = {}) {
  // Round51: 'yes'/[1] truthy par confirmed/source provenance jhooth,
  // null par crash — tag sirf asal boolean true par (USP accounting).
  const o = plain51(input) || {}
  if (o.candidateConfirmed === true) return 'confirmed'
  if (o.inOriginal === true) return 'source'
  if (o.arithmeticFromSource === true) return 'derived'
  return 'suggested'
}
