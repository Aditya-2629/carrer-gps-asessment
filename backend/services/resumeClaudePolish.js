// Claude polish stage (v14/J + v15/K + v16/L + v17/M + v18/N, 23 Dec 2026 IST).
// v18/N: M prompt test still 6.5 — 'Drive process improvement by
// automating...' felt like a keyword front-load; 'Automate weekly...' was
// stronger. Weave rule fixed: an abstract skill phrase will not be forced
// to the front of a bullet; weave only at a natural place
// (concrete tool parenthetical, DAX -> Power BI dashboards (DAX)).
// Process Improvement is JD-demanded and will stay in the skills list
// (USP guard: coverage/keyword must not fall); the bullet stays natural.
// v17/M: break the skills dump (K new-chat 6.5 review) — a JD-demanded skill
// not without bullet proof: weave the candidate's own claimed skill into that same
// work bullet. Generative
// AI proof is already in a project bullet ('generative AI Q&A
// pipeline'), not a dump. A skill that is not claimed at all is not woven.
// Deterministic pipeline transforms, no LLM call:
//  1. Summary: tight (~3 lines), narrative with results+scale,
//     no "Core stack:" dump. Domain framing per company only
//     where that company's bullets support it (KPIT enterprise
//     reporting is NOT counted as supply-chain experience).
//  2. Skills: basics trimmed unless JD-demanded; watchlist
//     skills (Inventory Management) dropped unless bullet proof
//     (safety stock / reorder / replenishment) exists.
//  3. Metrics named precisely; delivery wording non-causal.
//  4. AWS bullet purpose+output; PySpark w/o output dropped.
//  5. Derived monthly-hours brackets removed (padding).
//  6. Tense ONE rule per role: current role = present tense
//     (ongoing AND completed results), past roles = past tense.
//     No mixed Forecasted/Own/Build in one role.
//  7. Generic bullets (recommendations / project) made specific
//     only from candidate's own data in same role/project.
// NOT done: forcing one page (Alekya 2pp benchmark; keep the page
// tight), intern/part-time placeholder (Aditya banned).
import { cleanStripGarble } from '../utils/stripGarble.js'
import { buildCandidateProfile, bulletBudgetForRole, DOMAIN_EVIDENCE }
  from '../agents/resume/candidateProfile.js'

export const BASIC_SKILLS = ['XLOOKUP', 'Pivot Tables', 'Matplotlib', 'Seaborn', 'Lookups']
const SUMMARY_VERBS = new Set(('builds models forecasts designs develops creates leads manages delivers automates analyzes analyses reports tracks supports drives owns runs maintains validates coordinates translates identifies reduces improves increases cuts saves provides ensures partners works uses applies performs conducts prepares presents reviews monitors implements integrates migrates optimizes streamlines consolidates generates produces handles processes').split(' '))
// Skill -> bullet proof pattern needed, otherwise remove the skill.
export const PROOF_REQUIRED_SKILLS = {
  'Inventory Management': /safety stock|reorder|replenishment|inventory management/i,
}

const normSpaces = (v) => String(v || '').replace(/[\u00a0\u2000-\u200b\u202f]/g, ' ')
const txt = (b) => normSpaces(typeof b === 'string' ? b : (b?.text || ''))
const setTxt = (b, text) => (typeof b === 'string' ? text : { ...b, text })
const isCurrent = (exp) => /present|current/i.test(`${exp?.duration || exp?.dates || ''}`)

// Domain label from bullet evidence (audit #4): before, only supply-chain
// was recognised; everything else became "data analytics". Now
// whichever domain has proof in this role's bullets is the label;
// if there are two domains, count both domains' evidence and pick the first.
const DOMAIN_LABEL = {
  healthcare: 'healthcare analytics', 'supply-chain': 'supply-chain analytics',
  banking: 'banking analytics', insurance: 'insurance analytics',
  'software-engineering': 'software engineering',
  'data-analytics': 'data analytics', retail: 'retail analytics',
  finance: 'finance analytics', marketing: 'marketing analytics',
  operations: 'operations analytics',
}
function domainEvidenceIn(text) {
  const low = ` ${String(text).toLowerCase()} `
  return Object.entries(DOMAIN_EVIDENCE).map(([name, terms]) => ({
    name,
    hits: terms.map((term) => ({
      term, count: (low.match(new RegExp(
        `(?<![A-Za-z])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`, 'gi')) || []).length,
    })).filter((h) => h.count > 0),
  })).map((d) => ({ ...d, evidence: d.hits.reduce((a, h) => a + h.count, 0) }))
    .filter((d) => d.evidence > 0).sort((a, b) => b.evidence - a.evidence)
}
function companyDomain(exp) {
  const t = (exp.bullets || []).map(txt).join(' ')
  const ranked = domainEvidenceIn(t)
  const top = ranked[0]
  // A role with enterprise reporting will not be counted in supply-chain
  // when its bullets have no supply proof at all.
  if (/enterprise reporting|downstream reporting/i.test(t) &&
      !ranked.some((d) => d.name === 'supply-chain')) return 'enterprise reporting'
  return top ? (DOMAIN_LABEL[top.name] || top.name) : 'data analytics'
}

// Summary truth-check (Sanjana retest 6.5/10, 23 Dec 2026):
// a tool is "skilled in use" in the summary only when there is bullet proof
// (badge-only Snowflake out of the summary, kept in the skills wall +
// certifications — USP guard). 'Proven track
// record' only when there are 2+ supporting bullets. Vague 'with
// experience' (no years; YOE unsafe in timeline overlap/gap —
// do not invent) is replaced by a concrete domain focus from current-role bullets
// (claims/eligibility/EHR).
// Missing-'and' list repair (Sahil Claude without-prompt 8/10,
// 23 Dec 2026): summary "...prior authorization, utilization
// management." — 'and' missing before the noun-list's last item.
// The old check saw only the verb-list shape ('; models X,
// builds Y'); the noun list was missed. The root cause was also this:
// while removing an unproven claimed skill, from ", provider/network data
// and utilization..." the 'and' fell along with the skill. Now fixed in both
// places: 'and' is saved while removing (below), and this
// general noun-list repair is the safety net. Guard: both segments
// 2-4 words, last segment starts lowercase (a location/date
// list "Chicago, IL, USA" will not be touched), no digit/verb.
export function fixMissingAndList(s, changes = []) {
  const out = (typeof s === 'string' ? s : '').replace( // Round56: array text asal summary fake
    /,\s*([a-z][^,.;]{2,40}?),\s*([a-z][^,.;]{2,40}?)([.;])/g,
    (m, a, b, end) => {
      const aw = a.trim().split(/\s+/), bw = b.trim().split(/\s+/)
      if (aw.length < 2 || aw.length > 4 || bw.length < 2 || bw.length > 4) return m
      if (/\d/.test(a + b)) return m
      if (/^(and|or|with|using|including|while|for|in|on|to|through|via)\b/i.test(b.trim())) return m
      if (/^(and|or|with|using|including|while|through|via)\b/i.test(a.trim())) return m
      if (SUMMARY_VERBS.has(aw[0].toLowerCase()) || SUMMARY_VERBS.has(bw[0].toLowerCase())) return m
      if (/(ing|ed)$/i.test(aw[0]) || /(ing|ed)$/i.test(bw[0])) return m
      changes.push(`summary grammar: added the missing and in the noun-list ("${a.trim()}, and ${b.trim()}")`)
      return `, ${a.trim()}, and ${b.trim()}${end}`
    })
  return out
}

// Overpacked summary sentence guard (Sahil 8/10: the second sentence
// "Translates business needs into BRD/FRD documentation, user
// stories and acceptance criteria, and coordinates UAT through
// sign-off in Agile delivery." — 19 words but two verb-clauses +
// a list in one breath). Length alone is not the trigger; clause density
// is: 16+ words, 2+ commas, and if ", and <verb>" is a second clause,
// split the sentence from there. Only punctuation changes; no
// keyword falls (USP guard).
export function splitOverpackedSummary(s, changes = []) {
  // A decimal ($1.5M) is not a sentence boundary — split only when a
  // capital comes after ". ".
  const sentences = (typeof s === 'string' ? s : '').match(/.*?(?:\.\s+(?=[A-Z])|\.$|$)/g)
    .filter((x) => x.trim())
  return sentences.map((sent) => {
    const body = sent.trim().replace(/\.$/, '')
    const words = body.split(/\s+/).filter(Boolean).length
    const commas = (body.match(/,/g) || []).length
    if (words < 16 || commas < 2) return sent
    const m = body.match(/^(.*),\s+and\s+([a-z]+)\s+(.+)$/)
    if (!m || !SUMMARY_VERBS.has(m[2].toLowerCase())) return sent
    if (m[1].split(/\s+/).length < 6 || m[3].split(/\s+/).length < 3) return sent
    changes.push(`summary: split the overpacked sentence (${words} words, ${commas} commas, two verb-clauses) — not even one keyword fell`)
    return `${m[1]}. ${m[2].charAt(0).toUpperCase() + m[2].slice(1)} ${m[3]}. `
  }).join('').replace(/\s{2,}/g, ' ').trim()
}

export function summaryBulletProof(resumeIn) {
  // Round56: experiences 'abc'/null item par crash — summary proof gate band.
  const resume = resumeIn && typeof resumeIn === 'object' && !Array.isArray(resumeIn) ? resumeIn : {}
  const rows56 = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object' && !Array.isArray(x)) : [])
  const bl = (e) => (Array.isArray(e.bullets) ? e.bullets : []).map(txt)
  return [
    ...rows56(resume.experiences).flatMap(bl),
    ...rows56(resume.projects).flatMap(bl),
  ].join(' ')
}
export function fixSummaryClaims(summary, resume, changes = []) {
  let s = String(summary || '')
  const bulletText = summaryBulletProof(resume)
  // Only actual tools are removed from the summary without bullet proof.
  // A domain phrase (Provider/Network Data, Utilization
  // Management) is a claimed skill, not a tool — removing it from the summary list
  // dropped a keyword and also the list's 'and'
  // (Sahil 8/10). A claimed skill is in the tool-universe only when
  // its category is a tool/tech/data one.
  const claimedTools = (resume.skills || [])
    .filter((sk) => typeof sk === 'string' ||
      /tool|tech|data|programming|cloud|database|reporting/i.test(sk.category || ''))
    .map((sk) => (typeof sk === 'string' ? sk : sk.name)).filter(Boolean)
  const toolUniverse = [...new Set([...TOOL_LEXICON, ...claimedTools])]
  const bulletLow = bulletText.toLowerCase()
  const normTextEarly = (t) => ` ${String(t).toLowerCase().replace(/[/-]/g, ' ').replace(/\s+/g, ' ')} `
  const bulletNormEarly = normTextEarly(bulletText)
  // 1) Skilled-in list: remove tools without bullet proof.
  s = s.replace(/\bSkilled in ([^.]*?)( across [^.]*?| through [^.]*?| within [^.]*?)?(?= to |\.|;)/i, (m, list, tail) => {
    const items = list.split(/,\s*(?:and\s+)?|\s+and\s+/).map((x) => x.trim()).filter(Boolean)
    const kept = items.filter((item) => {
      const bare = item.replace(/\*\*/g, '').trim()
      const isTool = toolUniverse.some((t) => t.toLowerCase() === bare.toLowerCase())
      const isClaimed = (resume.skills || []).some((sk) =>
        (typeof sk === 'string' ? sk : sk.name || '').toLowerCase() === bare.toLowerCase())
      // A capitalized multiword phrase is also a claim (JD-demanded
      // Process Improvement was not in the claimed list and had escaped the check)
      // — proof is needed; it will stay in the wall.
      const isPhraseClaim = bare.split(/\s+/).length >= 2 &&
        bare.split(/\s+/).every((w) => /^[A-Z]/.test(w))
      if (!isTool && !isClaimed && !isPhraseClaim) return true
      // A claimed domain skill too: the 'Skilled in' claim only when the exact phrase or all significant
      // words are in the bullets (Groq live2:
      // Inventory Management/Process Improvement were without proof;
      // they will stay in the wall).
      if (new RegExp(`(?<![A-Za-z])${bare.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`, 'i').test(bulletText)) return true
      const sig = bare.toLowerCase().split(/\s+/).filter((w) => w.length > 3)
      return sig.length > 0 && sig.every((w) => bulletNormEarly.includes(` ${w} `) || bulletNormEarly.includes(` ${w}s `))
    })
    if (kept.length === items.length) return m
    changes.push(`summary: removed a tool without bullet proof from the skilled-list (${items.filter((x) => !kept.includes(x)).join(', ')}; kept in the skills wall/certifications)`)
    if (!kept.length) return ''
    const joined = kept.length === 1 ? kept[0]
      : kept.slice(0, -1).join(', ') + (kept.length > 2 ? ',' : '') + ' and ' + kept[kept.length - 1]
    return `Skilled in ${joined}${tail || ''}`
  })
  s = s.replace(/\s+\./g, '.').replace(/\.\s*\./g, '.').replace(/^\s+/, '')
  // 1b) A summary claim outside the skilled-list too: the recruiter-eye
  // fresh read caught it in Alekya — summary 'CI/CD on AWS and
  // Azure'; Azure is in a bullet, AWS nowhere. The checklist
  // saw only the skilled-list. A tool without bullet proof goes out of the summary,
  // kept in the skills wall (USP guard).
  // Bullet proof is counted in all three forms, slash/hyphen/space:
  // the proof of claimed "Provider/Network Data" was written in the bullet as
  // "provider-network"; the verbatim match missed and
  // along with the skill, the list's 'and' also fell from the summary
  // (Sahil 8/10). On a normalised match the skill stays in the summary.
  const normText = (t) => ` ${String(t).toLowerCase().replace(/[/-]/g, ' ').replace(/\s+/g, ' ')} `
  const bulletNorm = normText(bulletText)
  for (const tool of toolUniverse) {
    // Regex-audit 28 Dec: claimed tools are literal text, never a
    // pattern — raw interpolation crashed on C++ ("Nothing to
    // repeat") and Node.js matched NodeXjs. Reuse the escaped form
    // in EVERY replace below; boundary is a lookaround, not \b,
    // because \b never fires after C# / C++ (non-word + space) and
    // (?![A-Za-z0-9+#]) stops C matching inside C++/C#.
    const escTool = String(tool).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(`(?<![A-Za-z0-9+#])${escTool}(?![A-Za-z0-9+#])`, 'i')
    if (!re.test(s) || re.test(bulletText) ||
        bulletNorm.includes(normText(tool))) continue
    const before = s
    s = s
      // Sentence-initial "Expert in <unproven tool> ..." is a whole claim
      // sentence — removing only the tool left a "Snowflake data
      // warehousing." fragment claim (break-test
      // 23 Dec 2026). Claimed kept in the wall (USP).
      // Sentence end is dot+space+capital (or end), NOT any dot:
      // [^.;]* stopped at the dot inside a later "Node.js" and
      // left a "js." fragment ("Expert in C++ and Node.js.").
      .replace(new RegExp(`\\bExpert in ${escTool}(?![A-Za-z0-9+#])[^;]*?\\.(?=\\s+[A-Z]|\\s*$)\\s*`, 'i'), '')
      // Removing "tool and <verb>" broke grammar: "for demand
      // planning and builds" -> "for builds" (Haswanth, break-test
      // 23 Dec 2026; the i-flag ran the capital-lookahead on lowercase too).
      // If the next word is a verb, keep the phrase;
      // if it is a noun/capital, remove the unproven claim.
      .replace(new RegExp(`\\b(on|with|using|in) ${escTool} and ([A-Za-z]+)`, 'gi'),
        (m, prep, next) => (SUMMARY_VERBS.has(next.toLowerCase()) ? m : `${prep} ${next}`))
      .replace(new RegExp(`, ${escTool},`, 'i'), ',')
      .replace(new RegExp(`, and ${escTool}(?![A-Za-z0-9+#])`, 'i'), '')
      // If a list item is being removed (", X and Y"), 'and' will stay with Y;
      // otherwise a missing-and list like "...authorization, utilization..." forms
      // (Sahil 8/10 root cause).
      .replace(new RegExp(`(,\\s*)?(?<![A-Za-z0-9+#])${escTool} and ([A-Za-z]+)`, 'gi'),
        (m, comma, next) => (SUMMARY_VERBS.has(next.toLowerCase())
          ? m : (comma ? `, and ${next}` : next)))
      .replace(new RegExp(`\\b(?:strong in|skilled in|experience with|expertise in) ${escTool}(?![A-Za-z0-9+#])\\s*`, 'i'), '')
      .replace(/\s{2,}/g, ' ').replace(/\s+([.;,])/g, '$1')
    s = cleanStripGarble(s)
    if (s !== before) {
      changes.push(`summary: removed a claim without bullet proof (${tool}; kept in the skills wall)`)
    }
  }
  // 1c) 'Proven expertise in X, Y' — if X/Y have no bullet proof,
  // the claim goes out of the summary, the skill stays in the wall (Groq live:
  // Inventory Management/Process Improvement without bullet proof
  // had become 'proven expertise'; the tool-check did not touch domain phrases
  // at all). A proved item will stay.
  // The tail clause is also part of the claim (pre-final break-test B):
  // in 'Proven expertise in X, Y, with 10+ years of payer operations
  // leadership.' only X/Y fell; the tail survived by becoming 'Experience with 10+
  // years of payer operations leadership' —
  // an unproven domain-years claim printed on all four. If an unproved
  // item falls, the years/leadership tail stuck to it will fall too.
  s = s.replace(/\bProven expertise in ([^.]*?)(,?\s+with\s+\d+(?:\.\d+)?\s*\+?\s*(?:years?|yrs?)\b[^.;]*)?(?= using |\.|;|$)/i, (m, list, tail) => {
    const items = list.split(/,\s*(?:and\s+)?|\s+and\s+/).map((x) => x.trim()).filter(Boolean)
    const proved = items.filter((item) => {
      const bare = item.replace(/\*\*/g, '').replace(/\([^)]*\)/g, '').trim()
      // Exact phrase, or all significant words in the bullets —
      // 'Inventory Management' is not proved just by 'inventory' being there
      // (Groq live summary claim).
      const sig = bare.toLowerCase().split(/\s+/).filter((w) => w.length > 3)
      return bulletNorm.includes(normText(bare)) ||
        (sig.length > 0 && sig.every((w) => bulletNorm.includes(` ${w} `) ||
          bulletNorm.includes(` ${w}s `)))
    })
    if (proved.length === items.length) return m
    changes.push(`summary: removed a 'proven expertise' claim without bullet proof (${items.filter((x) => !proved.includes(x)).join(', ')}${tail ? ` + attached years tail "${tail.trim()}"` : ''}; kept in the skills wall, USP)`)
    if (!proved.length) return tail ? '' : 'Experience'
    const joined = proved.length === 1 ? proved[0]
      : proved.slice(0, -1).join(', ') + (proved.length > 2 ? ',' : '') + ' and ' + proved[proved.length - 1]
    return `Proven expertise in ${joined}`
  })
  s = s.replace(/\s+\./g, '.').replace(/\.\s*\./g, '.')
    .replace(/^\.\s*/, '').replace(/^\s+/, '')
  // 1d) A domain-leadership years claim in a separate shape too:
  // 'Experience with 9+ years of warehouse operations leadership.'
  // or 'with 8+ years of payer operations leadership' — if the phrase's
  // significant words are not in the bullets, the whole clause is out.
  // 'N years of experience in/across ...' is separate from this (the phrase
  // is empty); do not touch it — total years stay the same.
  s = s.replace(/\b(?:Experience\s+with|with)\s+\d+(?:\.\d+)?\s*\+?\s*(?:years?|yrs?)\s+of\s+([A-Za-z][A-Za-z\s&-]*?)\s+(leadership|experience)\b\.?/gi,
    (m, phrase) => {
      const sig = phrase.toLowerCase().split(/\s+/)
        .filter((w) => w.length > 3 && !['years'].includes(w))
      // 'with 6 years of BA experience' — the phrase is only a function
      // label, not a domain claim at all; if there is no significant word,
      // keep the clause (this same mistake dropped the years themselves in the Sahil baseline,
      // pre-final break-test B retest).
      if (!sig.length) return m
      const proved = sig.every((w) =>
        bulletNorm.includes(` ${w} `) || bulletNorm.includes(` ${w}s `))
      if (proved) return m
      changes.push(`summary: removed a domain-years claim without bullet proof ("${m.trim()}"; the correct total-years claim kept in the summary, keyword in the wall)`)
      return ''
    })
  s = s.replace(/\s+\./g, '.').replace(/\.\s*\./g, '.')
    .replace(/^\.\s*/, '').replace(/\s{2,}/g, ' ').replace(/^\s+/, '')
  // 2) Proven track record: 2+ supporting bullets needed.
  const ptr = s.match(/\bProven track record (\w+ing)\b([^.,;]*)/i)
  if (ptr) {
    const stem = ptr[1].toLowerCase().replace(/ing$/, '').replace(/at$/, 'at')
    const stemRe = new RegExp(stem.slice(0, Math.max(4, stem.length - 1)), 'i')
    const nounWords = ptr[2].toLowerCase().split(/\W+/).filter((w) => w.length > 4)
    const support = (resume.experiences || [])
      .flatMap((e) => (e.bullets || []).map(txt))
      .filter((b) => stemRe.test(b) &&
        (!nounWords.length || nounWords.some((w) => b.toLowerCase().includes(w.slice(0, 6)))))
    if (support.length < 2) {
      s = s.replace(/\bProven track record\b/i, 'Experience')
      changes.push(`summary: removed 'proven track record'; only ${support.length} supporting bullets (2+ were needed)`)
    }
  }
  // 3) Vague 'with experience' -> concrete domain focus.
  if (/\bwith experience\b/i.test(s) && !/\bwith \d/i.test(s)) {
    const cur = (resume.experiences || []).find(isCurrent) || (resume.experiences || [])[0]
    const curText = (cur?.bullets || []).map(txt).join(' ')
    // Domain focus words from current-role bullet evidence (audit #5):
    // instead of a fixed claims/EHR/supply list, the specific words of whichever domain has proof.
    // Generic domain names and repeated words
    // (claims, when medical claims is already there) do not come in.
    const LABEL_CASE = { ehr: 'EHR', emr: 'EMR', hipaa: 'HIPAA', hedis: 'HEDIS', pmpm: 'PMPM', sku: 'SKU', skus: 'SKUs', 'icd-10': 'ICD-10', 'ci/cd': 'CI/CD', wcag: 'WCAG', sql: 'SQL', kpi: 'KPI', kpis: 'KPIs', etl: 'ETL', sla: 'SLA', seo: 'SEO', aml: 'AML', kyc: 'KYC' }
    // Order: the domain with the most evidence first, its defining
    // words in list order (medical claims -> eligibility -> EHR);
    // generic words (utilization, reporting) do not become the focus when
    // the domain's own words are present.
    const domainTerms = []
    for (const d of domainEvidenceIn(curText).slice(0, 2)) {
      for (const h of d.hits) {
        if (h.term === d.name || h.term === d.name.replace('-', ' ')) continue
        if (domainTerms.some((t) => t.toLowerCase().includes(h.term) ||
            h.term.includes(t.toLowerCase()))) continue
        domainTerms.push(LABEL_CASE[h.term] || h.term)
        if (domainTerms.length >= 3) break
      }
      if (domainTerms.length >= 3) break
    }
    if (domainTerms.length >= 2) {
      const focus = domainTerms.slice(0, 3)
      const joined = focus.slice(0, -1).join(', ') + ' and ' + focus[focus.length - 1]
      // Make the whole lead; a repeated 'analytics/medical claims' should not come in.
      // (the whole lead, no repeated 'analytics/medical claims').
      const lead = s.match(/\bwith experience delivering analytics for ([^.]+)\./i)
      if (lead) {
        const rest = lead[1].split(/,\s*(?:and\s+)?|\s+and\s+/)
          .map((x) => x.trim()).filter(Boolean)
          .filter((x) => !domainTerms.some((d) => x.toLowerCase().includes(d.toLowerCase().replace('medical ', ''))))
        s = s.replace(lead[0], `focused on ${joined} analytics` +
          (rest.length ? ` across ${rest.join(' and ')}.` : '.'))
      } else {
        s = s.replace(/\bwith experience\b/i, `focused on ${joined} analytics`)
      }
      changes.push(`summary: concrete domain focus instead of vague 'with experience' (${joined}; YOE not invented)`)
    } else {
      s = s.replace(/\bwith experience\s+/i, '')
      changes.push("summary: removed vague 'with experience' (YOE not invented)")
    }
  }
  return s.replace(/\s{2,}/g, ' ')
}

// Summary vague-phrase + number-stacking guard (Sahil with-prompt
// 7/10, 23 Dec 2026 IST): "technology environments" is vague —
// keep the concrete domain (payer, health insurance), remove the vague list
// item; no keyword falls. And do not stack two dollar
// numbers in the summary ($1.5M current + $120K internship-era) —
// only the strongest number in the summary; the smaller one stays kept
// in its own bullet.
export function fixSummaryVagueAndStacking(s, changes) {
  let out = s.replace(/,?\s*(?:and\s+)?(?:technology|various|multiple|diverse|dynamic|fast-paced|different|business)\s+environments?\b/gi,
    (m) => { changes.push(`summary: removed vague phrase "${m.trim()}"; concrete domain kept`); return '' })
  out = out.replace(/\bacross ([^,.;]+), ([^,.;]+), covering\b/i, 'across $1 and $2, covering')
  const dollars = [...out.matchAll(/\$\s*([\d,]+(?:\.\d+)?)\s*([mk])?\+?/gi)]
    .map((m) => ({ raw: m[0], value: Number(m[1].replace(/,/g, '')) *
      (m[2]?.toLowerCase() === 'm' ? 1e6 : m[2]?.toLowerCase() === 'k' ? 1e3 : 1) }))
  if (dollars.length >= 2) {
    const keep = dollars.reduce((a, b) => (b.value > a.value ? b : a))
    for (const d of dollars) {
      if (d === keep) continue
      const esc = d.raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const before = out
      out = out.replace(new RegExp(
        `\\s+and\\s+(?:contributed to|helped|supported|delivered|generated|saved|avoided|identified)[^,.;]*?${esc}[^,.;]*?(?=,|\\.|;)`, 'i'), '')
      if (out !== before) {
        changes.push(`summary: number stacking stopped — removed the ${d.raw} clause; only the strong ${keep.raw} in the summary (${d.raw} kept in its own bullet)`)
      }
    }
  }
  return out.replace(/\s{2,}/g, ' ').replace(/\s+,/g, ',')
}

// Summary structure (Sahil baseline-ignore 7.5/10, 23 Dec 2026 IST):
// a tool list stuck behind the result sentence ("Identified $1.5M+
// opportunities, using SQL, Python, Power BI and Tableau with EDI
// X12 and HL7/FHIR interface knowledge") looks like all the tools
// made the result, while only SQL has credit in the bullets. Rule:
// result in a separate sentence, tool list in a separate sentence — no tool will take
// credit for a result that is not in its bullet. Not even one tool
// falls (USP guard); only the sentence is separated.
export function splitSummaryToolPileup(s, changes = []) {
  return String(s).replace(
    /([^.;]*?(?:\$[\d,.]+[MK]?\+?|\d+(?:\.\d+)?%)[^.;]*?),\s+using\s+([^.;]+?)(?=\.|;|$)/gi,
    (m, result, tools) => {
      const toolCount = tools.split(/,\s*(?:and\s+)?|\s+and\s+|\s+with\s+/)
        .map((x) => x.trim()).filter(Boolean).length
      if (toolCount < 3) return m
      changes.push(`summary: separated the tool pile-up from the result sentence ("using ${tools.trim()}" now in its own sentence; result credit only to bullet-proved tools; not even one keyword fell)`)
      // Save the leading space, otherwise "delivery.Identified" joins together.
      return `${/^\s/.test(result) ? ' ' : ''}${result.trim()}. Skilled in ${tools.trim()}`
    })
}

// Domain-years claim (Sahil baseline-ignore 7.5/10): "6 years of
// experience across payer and health insurance" — total 6 years is right,
// but there is no health proof in the MetLife role bullets
// (policyholder churn/renewal), so all 6 years look like health years.
// Rule: keep total years separate; do not state them reduced;
// a one-domain phrase stays stuck to the years only when that domain's
// bullet proof is in almost all role-months. A multi-domain
// aggregate claim ("banking and healthcare", Alekya) is true —
// both domains are proved somewhere or other — do not touch it.
const DOMAIN_PHRASE = [
  { domain: 'healthcare', re: /\b(payer|health\s*insurance|healthcare|health\s*plan)\b/i },
  { domain: 'banking', re: /\bbanking\b/i },
  { domain: 'supply-chain', re: /\bsupply[-\s]chain\b/i },
  { domain: 'insurance', re: /\binsurance\b/i },
  { domain: 'retail', re: /\bretail\b/i },
  { domain: 'finance', re: /\bfinance\b/i },
  { domain: 'marketing', re: /\bmarketing\b/i },
]
export function fixSummaryDomainYears(s, resume, changes = []) {
  const m = String(s).match(
    /(\b\d+(?:\.\d+)?\s*\+?\s*(?:years?|yrs?)\s+of\s+experience)\s+(?:across|in)\s+([^,.;]+?)(?=,|;|\.|$)/i)
  if (!m) return s
  const phrase = m[2].trim()
  const domains = [...new Set(DOMAIN_PHRASE
    .filter((d) => d.re.test(phrase)).map((d) => d.domain))]
  // "payer and health insurance" is one domain (healthcare);
  // "banking and healthcare" is an aggregate of two domains.
  const single = domains.length === 1 ||
    (domains.length === 2 && domains.includes('healthcare') &&
     domains.includes('insurance') && /health\s*insurance/i.test(phrase))
  if (!single) return s
  const domain = domains.includes('healthcare') ? 'healthcare' : domains[0]
  let totalMonths = 0, provedMonths = 0
  for (const exp of resume.experiences || []) {
    const months = roleMonths(exp) || 0
    totalMonths += months
    const text = (exp.bullets || []).map(txt).join(' ')
    if (domainEvidenceIn(text).some((d) => d.name === domain && d.evidence >= 2)) {
      provedMonths += months
    }
  }
  if (!totalMonths || provedMonths / totalMonths >= 0.85) return s
  changes.push(`summary: removed the domain-years stretch ("${m[1]} across/in ${phrase}" — ${domain} proof is in only ${provedMonths}/${totalMonths} role-months; total years kept the same, not stated reduced; domain focus kept in the covering clause; line-of-business in prep verify)`)
  return String(s).replace(m[0], m[1])
}

// Summary opening shape (Sahil baseline-ignore retest, still
// 7.5/10, 23 Dec 2026 IST): what remained after the fix above,
// "6 years of experience, covering Medicaid and Medicare claims
// ..." read as if the 6 years were Medicaid/Medicare years,
// while the bullet proof is in HCSC (~16 months). The rule is general:
// total years stick to role/function ("6 years of BA
// experience"); the domain program goes in a separate clause with those employers
// whose bullets prove it ("including work at
// HCSC and Optum across ..."). "N years, covering <domain>"
// shape never. Every sub-item of the covering list is checked against bullet proof:
// in "claims processing and adjudication",
// adjudication has bullet proof nowhere, so out of the summary,
// kept in the skills wall (USP) and in prep verify. An employer
// comes by name only when its bullets prove the covering items
// (at least 2 items); if no employer proves it,
// the covering clause itself falls; the years stay with the function.
// Keyword coverage does not fall: proved items all stay;
// an unproved one stays in the wall.
const FUNCTION_LABEL = [
  [/business analyst/i, 'BA'],
  [/data analyst/i, 'data analysis'],
  [/data scientist/i, 'data science'],
  [/software (engineer|developer)/i, 'software engineering'],
  [/product manager/i, 'product management'],
  [/project manager/i, 'project management'],
  [/business intelligence/i, 'business intelligence'],
  [/full[- ]stack/i, 'full-stack development'],
]
const OPENING_STOP = new Set(['and', 'of', 'the', 'data', 'management',
  'processing', 'operations', 'systems', 'system', 'work', 'related'])
const normWords = (t) => String(t).toLowerCase().replace(/[/-]/g, ' ')
  .split(/[^a-z0-9+]+/).filter(Boolean)
function employerShortName(company) {
  const c = String(company || '').trim()
  const acronym = c.match(/\(([A-Z]{2,})\)/)
  if (acronym) return acronym[1]
  return c.replace(/\s+(India|Incorporated|Technologies|Inc\.?|Ltd\.?|LLC|Corp\.?)$/i, '').trim()
}
export function fixSummaryOpening(s, resume, changes = []) {
  const m = String(s).match(
    /^(.+?)\s+with\s+(\d+(?:\.\d+)?\s*\+?\s*(?:years?|yrs?))\s+of\s+experience,\s+covering\s+([^.]+)\./i)
  if (!m) return s
  const [, title, years, covering] = m
  const bulletText = summaryBulletProof(resume)
  const bulletWords = new Set(normWords(bulletText))
  const provedSub = (sub) => {
    const words = normWords(sub).filter((w) => !OPENING_STOP.has(w))
    if (!words.length) return true
    const hit = words.filter((w) => bulletWords.has(w) ||
      bulletWords.has(w.replace(/s$/, ''))).length
    return hit >= Math.ceil(words.length / 2)
  }
  const dropped = []
  const items = covering.split(/,\s*/).map((item) => {
    const subs = item.split(/\s+and\s+/).map((x) => x.trim()).filter(Boolean)
    const kept = subs.filter((sub) => {
      if (provedSub(sub)) return true
      dropped.push(sub)
      return false
    })
    return kept.join(' and ')
  }).filter(Boolean)
  if (dropped.length) {
    changes.push(`summary: removed a claim without bullet proof from the opening (${dropped.join(', ')}; kept in the skills wall, in prep verify)`)
  }
  if (!items.length) {
    changes.push('summary opening: no item of the covering clause is bullet-proved; removed the clause (years kept)')
    return String(s).replace(m[0],
      `${title} with ${years} of ${functionLabel(title)} experience.`)
  }
  // Only an employer whose bullets prove at least 2 covering items;
  // a one-item one (MetLife: only claims) does not come by name,
  // otherwise the domain sticks to that role too.
  const itemWords = items.map((item) =>
    normWords(item).filter((w) => !OPENING_STOP.has(w)))
  const seenCompany = new Set()
  const employers = []
  for (const exp of resume.experiences || []) {
    const name = employerShortName(exp.company)
    if (!name || seenCompany.has(name.toLowerCase())) continue
    const roleWords = new Set(normWords((exp.bullets || []).map(txt).join(' ')))
    const hits = itemWords.filter((words) =>
      words.some((w) => roleWords.has(w))).length
    if (hits >= 2) { employers.push(name); seenCompany.add(name.toLowerCase()) }
    if (employers.length >= 3) break
  }
  // If the last item itself has "and" ("provider/network data and
  // utilization management"), comma-join; otherwise a repeated "and".
  const list = items.length === 1 ? items[0]
    : /\s+and\s+/i.test(items[items.length - 1])
      ? items.join(', ')
      : items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1]
  const opening = employers.length
    ? `${title} with ${years} of ${functionLabel(title)} experience, including work at ${employers.join(' and ')} across ${list}.`
    : `${title} with ${years} of ${functionLabel(title)} experience across ${list}.`
  changes.push(`summary opening: years stuck to the function ("${years} of ${functionLabel(title)} experience"), domain program in the employer clause (${employers.join(', ') || 'no employer proved'}); "years, covering domain" stretch shape gone; proved keywords all kept`)
  return String(s).replace(m[0], opening)
}
function functionLabel(title) {
  for (const [re, label] of FUNCTION_LABEL) if (re.test(title)) return label
  const words = String(title).replace(/^(senior|lead|principal|healthcare|health care)\s+/i, '')
    .trim().split(/\s+/)
  return words.slice(-2).join(' ').toLowerCase()
}

// As-Is/To-Be standard casing (Sahil baseline-ignore 7.5/10:
// "As-Is/to-Be" came into the skills wall — title-case's minor-word
// 'to' became small even after the slash). The pair is always
// As-Is/To-Be; a lone as-is adjective mid-sentence is not touched.
export function fixAsIsToBe(text) {
  return (typeof text === 'string' ? text : '').replace(/\bas-is\s*\/\s*to-be\b/gi, 'As-Is/To-Be')
}

// Guard isolation (regex-audit 28 Dec): a summary-claim guard crash
// must degrade — skip this guard, keep the summary as-is, log +
// flag in changes — never kill the writer/report. Callers use this
// wrapper, not fixSummaryClaims directly.
export function safeFixSummaryClaims(summary, resume, changes = []) {
  try {
    return fixSummaryClaims(summary, resume, changes)
  } catch (e) {
    const flag = `summary-claim guard degraded: skipped (${e?.message || e}); summary kept as-is, skill wall untouched`
    if (Array.isArray(changes)) changes.push(flag)
    console.warn(`[polish] ${flag}`)
    return typeof summary === 'string' ? summary : String(summary || '')
  }
}

function polishSummary(resume, changes) {
  const s = String(resume.summary || '')
  // Length alone is not a summary rewrite trigger (four-real test:
  // a Haswanth-specific rewrite tried to run on Alekya/Sanjana/Sahil's actual long summaries).
  // Only an actual dump/templatized shape.
  // The dump trigger is general (audit #26): a list like "Core stack:"
  // is a dump in any domain; the supply-chain phrase is no longer a trigger
  // — that was one candidate's summary identity.
  const needs = /\b(?:core stack|key skills|technical stack|core skills)\s*:/i.test(s) ||
    /\bexperience across [A-Z]/.test(s)
  // Remove the self-label (Sanjana: 'mid-level experience' shows oneself as small;
  // the recruiter understands experience from the dates).
  let sClean = s.replace(/\bwith (?:mid|junior|entry|senior)[- ]level experience\b/i, 'with experience')
    .replace(/\b(?:mid|junior|entry)[- ]level\s+(?=[A-Z])/g, '')
  if (sClean !== s) changes.push('summary: removed the self-label (mid-level)')
  // Separate the pile-up first so the skilled-in truth-check runs on that same list;
  // domain-years after the vague phrase is removed (the phrase
  // shows in full only then).
  sClean = splitSummaryToolPileup(sClean, changes)
  sClean = safeFixSummaryClaims(sClean, resume, changes)
  sClean = fixSummaryVagueAndStacking(sClean, changes)
  sClean = fixSummaryDomainYears(sClean, resume, changes)
  sClean = fixSummaryOpening(sClean, resume, changes)
  sClean = fixAsIsToBe(sClean)
  // Do not join metrics from two separate bullets in the summary into one achievement
  // (Sanjana: Optum 20% + 95% were separate bullets and joined together
  // in the summary). Remove the joined metric clause; the metric
  // stays kept separately in its own bullet.
  const summaryPercents = [...sClean.matchAll(/\d+(?:\.\d+)?%/g)].map((m) => m[0])
  if (summaryPercents.length >= 2) {
    const bulletTexts = (resume.experiences || []).flatMap((e) => (e.bullets || []).map(txt))
    const homeOf = (pct) => bulletTexts.findIndex((b) => b.includes(pct))
    const joined = sClean.split(/(?<=[.;])\s+/).some((sent) => {
      const pcts = sent.match(/\d+(?:\.\d+)?%/g) || []
      return new Set(pcts.map(homeOf).filter((h) => h >= 0)).size >= 2
    })
    if (joined) {
      const beforeJoin = sClean
      sClean = sClean
        .replace(/,\s*(?:reducing|cutting|improving|increasing|lowering)[^,.;]*?\d+(?:\.\d+)?%[^,.;]*?(?:while|and)\s+[^,.;]*?\d+(?:\.\d+)?%[^,.;]*?(?=,\s*and\s|\.|;)/i, '')
        .replace(/\s+while\s+[^,.;]*?\d+(?:\.\d+)?%[^,.;]*?(?=,|\.|;)/i, '')
      if (sClean === beforeJoin) {
        sClean = sClean.replace(/\s+by\s+\d+(?:\.\d+)?%/g, '')
      }
      sClean = sClean.replace(/\s{2,}/g, ' ').replace(/\s+,/g, ',')
      changes.push('summary: stopped joining metrics from two separate bullets; removed the joined clause (metrics kept separately in their bullets)')
    }
  }
  if (!needs) {
    const s = sClean
    // Summary grammar: in '; models ... planning, builds ...'
    // 'and' missing (M without-prompt 8.5 review) — if a third third-person verb
    // comes after the comma, add 'and'.
    let fixed = s.replace(/;\s([^.;]*?),\s(builds|models|forecasts|designs|develops)\b/i,
      '; $1 and $2')
    if (fixed !== s) changes.push('summary grammar: added the missing and (verb list)')
    fixed = fixMissingAndList(fixed, changes)
    fixed = splitOverpackedSummary(fixed, changes)
    return fixed
  }
  // The rewrite builds from the profile (audit #27): before, this was a hardcoded
  // supply-chain template (SKU/Snowflake/UIC) — if another candidate
  // got stuck in it, their summary would become supply-chain. Now band
  // shape, domain evidence, the candidate's own proved tools/numbers.
  const profile = buildCandidateProfile(resume)
  const exps = resume.experiences || []
  const cur = exps.find(isCurrent) || exps[0]
  const title = (resume.headline || '').split('|')[0].trim() ||
    resume.candidate?.targetRole || cur?.role || 'Professional'
  // Specific domain first, generic (data-analytics/operations) later;
  // no repeated "analytics and analytics".
  const GENERIC = new Set(['data-analytics', 'operations'])
  const domainPhrase = [...profile.domains]
    .sort((a, b) => (GENERIC.has(a.name) ? 1 : 0) - (GENERIC.has(b.name) ? 1 : 0) ||
      b.evidence - a.evidence).slice(0, 2)
    .map((d) => (DOMAIN_LABEL[d.name] || d.name).replace(/ analytics$/, ''))
    .join(' and ') + (profile.domains.length ? ' analytics' : '')
  const provedTools = profile.skills.proved.slice(0, 5)
  const earlier = exps.filter((e) => e !== cur && e.company)
    .map((e) => `${companyDomain(e)} at ${e.company.replace(/\s+(Incorporated|Technologies|Inc\.?|Ltd\.?)$/i, '')}`)
  const parts = []
  if (profile.band === 'fresher') {
    // Fresher: no years claim; projects+skills ahead (the proof is there).
    const projTitles = (resume.projects || []).map((pr) =>
      (pr.title || '').replace(/\s*\((Personal|Academic) Project\)/i, '')).filter(Boolean)
    parts.push(`${title}${domainPhrase ? ` focused on ${domainPhrase}` : ''}` +
      (provedTools.length ? `, working with ${provedTools.join(', ')}.` : '.'))
    if (projTitles.length) parts.push(`Project work includes ${projTitles.slice(0, 3).join(', ')}.`)
  } else {
    const years = profile.yearsClaim && !profile.yearsClaimMismatch
      ? `${profile.yearsClaim.years}+ years of experience`
      : profile.totalMonths >= 12
        ? `${Math.floor(profile.totalMonths / 12)}+ years of experience` : 'experience'
    parts.push(`${title} with ${years}` +
      (domainPhrase ? ` in ${domainPhrase}` : '') +
      (cur?.company ? `, currently at ${cur.company}` : '') +
      (earlier.length ? `, with earlier ${earlier.join(' and ')}.` : '.'))
    // The strongest current-role result back in its own words —
    // the number is the candidate's own; invent nothing. No stack list
    // (that is another name for a Core-stack dump); tools come
    // in the result clause itself. A bracket placeholder never in the summary.
    // never.
    const resultClauses = (cur?.bullets || []).map(txt)
      .filter((b) => /\d/.test(b)).slice(0, 2)
      .map((b) => b.replace(/\[[^\]]*\]/g, '')
        .replace(/accuracy improved by (\d+(?:\.\d+)?%)/i, 'accuracy up $1')
        .replace(/\bincluding and\b/gi, 'including')
        .replace(/\s{2,}/g, ' ').replace(/\s+([.;,])/g, '$1')
        .replace(/\.$/, '').trim())
      .filter(Boolean)
    // Keep it tight: a second clause only when the summary stays in band shape.
    const degreeLen = ((resume.education || [])[0]?.degree || '').length + 2
    while (resultClauses.length > 1 &&
           [...parts, resultClauses.join('; ')].join(' ').length + degreeLen > 400) {
      resultClauses.pop()
    }
    if (resultClauses.length) {
      const joined = resultClauses.join('; ')
      parts.push(joined.charAt(0).toUpperCase() + joined.slice(1) + '.')
    }
  }
  const degree = (resume.education || [])[0]?.degree
  if (degree && !parts.join(' ').includes(degree)) parts.push(`${degree}.`)
  changes.push(`summary: dump removed; rewrite from the profile in band (${profile.band}) shape — domain ${profile.domains.map((d) => d.name).join('+') || 'no evidence'}, proved tools only; invent nothing`)
  // Domain-years guard on the rewrite too: otherwise a second polish
  // (critic re-polish) removed the phrase and the summary
  // did not stay idempotent (verify_claude_polish_j).
  return splitOverpackedSummary(fixMissingAndList(
    fixSummaryDomainYears(parts.join(' '), resume, changes), changes), changes)
}

// One tense rule per role.
const VERB_PAIRS = [
  ['Forecast', 'Forecasted'], ['Own', 'Owned'], ['Build', 'Built'],
  ['Automate', 'Automated'], ['Query', 'Queried'], ['Compare', 'Compared'],
  ['Run', 'Ran'], ['Model', 'Modeled'], ['Write', 'Wrote'],
  ['Analyze', 'Analyzed'], ['Combine', 'Combined'], ['Version', 'Versioned'],
  ['Replace', 'Replaced'], ['Flag', 'Flagged'], ['Explore', 'Explored'],
  ['Train', 'Trained'], ['Design', 'Designed'], ['Gather', 'Gathered'],
  ['Consolidate', 'Consolidated'], ['Develop', 'Developed'],
  ['Document', 'Documented'], ['Test', 'Tested'], ['Trace', 'Traced'],
  // Other-candidate test (23 Dec 2026): BA/healthcare + senior verbs
  // were missing, past roles stayed present tense (Sahil x6 faults).
  ['Examine', 'Examined'], ['Translate', 'Translated'], ['Connect', 'Connected'],
  ['Standardize', 'Standardized'], ['Map', 'Mapped'], ['Capture', 'Captured'],
  ['Coordinate', 'Coordinated'], ['Lead', 'Led'], ['Streamline', 'Streamlined'],
  ['Investigate', 'Investigated'], ['Review', 'Reviewed'], ['Prepare', 'Prepared'],
  ['Define', 'Defined'], ['Identify', 'Identified'], ['Support', 'Supported'],
  ['Work', 'Worked'], ['Help', 'Helped'], ['Create', 'Created'],
  ['Implement', 'Implemented'], ['Manage', 'Managed'], ['Deliver', 'Delivered'],
  ['Partner', 'Partnered'], ['Present', 'Presented'], ['Mentor', 'Mentored'],
  ['Clean', 'Cleaned'], ['Check', 'Checked'], ['Validate', 'Validated'],
  ['Track', 'Tracked'], ['Monitor', 'Monitored'], ['Improve', 'Improved'],
  ['Reduce', 'Reduced'], ['Increase', 'Increased'], ['Launch', 'Launched'],
  ['Partner', 'Partnered'], ['Own', 'Owned'], ['Drive', 'Drove'],
  ['Collaborate', 'Collaborated'], ['Use', 'Used'], ['Maintain', 'Maintained'],
  ['Perform', 'Performed'], ['Follow', 'Followed'], ['Refine', 'Refined'],
  ['Secure', 'Secured'], ['Optimize', 'Optimized'], ['Remediate', 'Remediated'],
  ['Integrate', 'Integrated'], ['Ship', 'Shipped'], ['Redesign', 'Redesigned'],
  ['Gather', 'Gathered'], ['Employ', 'Employed'], ['Apply', 'Applied'],
  ['Resolve', 'Resolved'], ['Extract', 'Extracted'], ['Reconcile', 'Reconciled'],
  ['Transform', 'Transformed'], ['Monitor', 'Monitored'], ['Track', 'Tracked'],
  ['Automate', 'Automated'], ['Analyze', 'Analyzed'], ['Build', 'Built'],
  // Blind panel fresh read (23 Dec 2026): "Connected ... and add",
  // "Led ..., prepare ... and catch" — these two verb pairs were missing.
  ['Add', 'Added'], ['Catch', 'Caught'], ['Decompose', 'Decomposed'],
  ['Containerize', 'Containerized'],
  // Direct-result rule verbs (Sahil 8/10): in a past role
  // "and shorten" remained; there was no pair at all.
  ['Shorten', 'Shortened'], ['Lower', 'Lowered'], ['Raise', 'Raised'],
  ['Boost', 'Boosted'], ['Cut', 'Cut'],
  // Groq live writer (23 Dec 2026): the current role came all in past tense;
  // these pairs were missing, so 'Executed UAT' survived.
  ['Execute', 'Executed'], ['Script', 'Scripted'], ['Integrate', 'Integrated'],
  ['Segment', 'Segmented'], ['Migrate', 'Migrated'], ['Forecast', 'Forecasted'],
  ['Query', 'Queried'], ['Own', 'Owned'], ['Run', 'Ran'], ['Write', 'Wrote'],
  ['Combine', 'Combined'], ['Version', 'Versioned'], ['Replace', 'Replaced'],
  ['Flag', 'Flagged'], ['Explore', 'Explored'], ['Train', 'Trained'],
  ['Gather', 'Gathered'], ['Document', 'Documented'], ['Test', 'Tested'],
  ['Trace', 'Traced'], ['Examine', 'Examined'], ['Translate', 'Translated'],
  ['Connect', 'Connected'], ['Standardize', 'Standardized'], ['Map', 'Mapped'],
  ['Capture', 'Captured'], ['Coordinate', 'Coordinated'], ['Lead', 'Led'],
  ['Investigate', 'Investigated'], ['Review', 'Reviewed'], ['Prepare', 'Prepared'],
  ['Define', 'Defined'], ['Identify', 'Identified'], ['Support', 'Supported'],
  ['Work', 'Worked'], ['Help', 'Helped'], ['Create', 'Created'],
  ['Manage', 'Managed'], ['Deliver', 'Delivered'], ['Present', 'Presented'],
  ['Mentor', 'Mentored'], ['Clean', 'Cleaned'], ['Check', 'Checked'],
  ['Validate', 'Validated'], ['Track', 'Tracked'], ['Monitor', 'Monitored'],
  ['Improve', 'Improved'], ['Reduce', 'Reduced'], ['Increase', 'Increased'],
  ['Launch', 'Launched'], ['Drive', 'Drove'], ['Collaborate', 'Collaborated'],
  ['Use', 'Used'], ['Maintain', 'Maintained'], ['Perform', 'Performed'],
  ['Follow', 'Followed'], ['Refine', 'Refined'], ['Secure', 'Secured'],
  ['Remediate', 'Remediated'], ['Ship', 'Shipped'], ['Redesign', 'Redesigned'],
  ['Employ', 'Employed'], ['Apply', 'Applied'], ['Resolve', 'Resolved'],
  ['Extract', 'Extracted'], ['Reconcile', 'Reconciled'],
  ['Transform', 'Transformed'], ['Add', 'Added'], ['Catch', 'Caught'],
  ['Decompose', 'Decomposed'], ['Containerize', 'Containerized'],
  ['Shorten', 'Shortened'], ['Lower', 'Lowered'], ['Raise', 'Raised'],
  ['Automate', 'Automated'], ['Analyze', 'Analyzed'], ['Build', 'Built'],
  ['Design', 'Designed'], ['Develop', 'Developed'], ['Consolidate', 'Consolidated'],
  ['Streamline', 'Streamlined'], ['Implement', 'Implemented'],
  ['Optimize', 'Optimized'], ['Partner', 'Partnered'],
  // Pre-final break-test B (23 Dec 2026 IST): the writer gave 'Spearheaded' in the current role,
  // 'Orchestrates' in a past role — there was no pair at all;
  // wrong tense printed on all four candidates. A full row of common
  // resume verbs, not for any one candidate.
  ['Spearhead', 'Spearheaded'], ['Orchestrate', 'Orchestrated'],
  ['Champion', 'Championed'], ['Pioneer', 'Pioneered'],
  ['Oversee', 'Oversaw'], ['Supervise', 'Supervised'],
  ['Direct', 'Directed'], ['Architect', 'Architected'],
  ['Engineer', 'Engineered'], ['Author', 'Authored'],
  ['Establish', 'Established'], ['Introduce', 'Introduced'],
  ['Scale', 'Scaled'], ['Grow', 'Grew'], ['Expand', 'Expanded'],
  ['Accelerate', 'Accelerated'], ['Enable', 'Enabled'],
  ['Facilitate', 'Facilitated'], ['Negotiate', 'Negotiated'],
  ['Publish', 'Published'], ['Conduct', 'Conducted'],
  ['Administer', 'Administered'], ['Operate', 'Operated'],
  ['Handle', 'Handled'], ['Audit', 'Audited'], ['Assess', 'Assessed'],
  ['Evaluate', 'Evaluated'], ['Measure', 'Measured'],
  ['Prioritize', 'Prioritized'], ['Troubleshoot', 'Troubleshot'],
  ['Debug', 'Debugged'], ['Refactor', 'Refactored'],
  ['Deploy', 'Deployed'], ['Configure', 'Configured'],
  ['Provision', 'Provisioned'], ['Govern', 'Governed'],
  ['Coach', 'Coached'], ['Hire', 'Hired'], ['Recruit', 'Recruited'],
  ['Onboard', 'Onboarded'], ['Escalate', 'Escalated'],
  ['Triage', 'Triaged'], ['Diagnose', 'Diagnosed'],
  ['Mitigate', 'Mitigated'], ['Prevent', 'Prevented'],
  ['Ensure', 'Ensured'], ['Schedule', 'Scheduled'],
  ['Organize', 'Organized'], ['Produce', 'Produced'],
  ['Generate', 'Generated'], ['Draft', 'Drafted'],
  ['Sell', 'Sold'], ['Promote', 'Promoted'],
  ['Prototype', 'Prototyped'], ['Verify', 'Verified'],
  ['Inspect', 'Inspected'], ['Approve', 'Approved'],
  ['Certify', 'Certified'], ['Repair', 'Repaired'],
  ['Install', 'Installed'], ['Upgrade', 'Upgraded'],
  ['Convert', 'Converted'], ['Ingest', 'Ingested'],
  ['Enrich', 'Enriched'], ['Classify', 'Classified'],
  ['Predict', 'Predicted'], ['Visualize', 'Visualized'],
  ['Normalize', 'Normalized'], ['Encrypt', 'Encrypted'],
  ['Advise', 'Advised'], ['Consult', 'Consulted'],
  ['Represent', 'Represented'], ['Serve', 'Served'],
  ['Achieve', 'Achieved'], ['Earn', 'Earned'], ['Win', 'Won'],
  ['Secure', 'Secured'], ['Remediate', 'Remediated'],
]
function applyTense(text, current) {
  let t = text
  for (const [pres, past] of VERB_PAIRS) {
    if (current) t = t.replace(new RegExp(`^${past}\\b`), pres)
    else t = t.replace(new RegExp(`^${pres}\\b`), past)
  }
  // Third-person present lead (pre-final break-test B): the writer gave
  // 'Builds/Analyzes/Examines/Orchestrates' in a past role;
  // ^Build\b did not touch 'Builds' at all. In a past role
  // third-person -> past; in the current role third-person -> base.
  // The same rule on a secondary parallel verb too.
  const thirdOf = (v) => /[^aeiou]y$/i.test(v) ? v.slice(0, -1) + 'ies'
    : /(s|x|z|ch|sh)$/i.test(v) ? v + 'es' : v + 's'
  for (const [pres, past] of VERB_PAIRS) {
    const third = thirdOf(pres)
    if (third === pres) continue
    if (current) {
      t = t.replace(new RegExp(`^${third}\\b`), pres)
      const lowThird = third[0].toLowerCase() + third.slice(1)
      const lowPres = pres[0].toLowerCase() + pres.slice(1)
      t = t.replace(new RegExp(`(; |, and | and )${lowThird}\\b`, 'g'), `$1${lowPres}`)
    } else {
      t = t.replace(new RegExp(`^${third}\\b`), past)
      const lowThird = third[0].toLowerCase() + third.slice(1)
      const lowPast = past[0].toLowerCase() + past.slice(1)
      t = t.replace(new RegExp(`(; |, and | and |, )${lowThird}\\b`, 'g'), `$1${lowPast}`)
    }
  }
  // Secondary-verb tense, general rule (Sanjana Claude 6/10, four
  // grammar breaks): in an infinitive chain "to extract, clean, reconcile,
  // and prepare" / "to prepare and analyze", ALL verbs in base
  // form; in a parallel chain "Reviewed ... and resolve", the secondary
  // is past too. Before, the secondary was blindly made past.
  const baseOf = {}, pastOf = {}
  for (const [pres, past] of VERB_PAIRS) {
    baseOf[past.toLowerCase()] = pres[0].toLowerCase() + pres.slice(1)
    pastOf[pres.toLowerCase()] = past[0].toLowerCase() + past.slice(1)
  }
  const verbAlt = [...new Set(VERB_PAIRS.flatMap(([a, b]) =>
    [a.toLowerCase(), b.toLowerCase()]))].sort((a, b) => b.length - a.length).join('|')
  // First lock infinitive chains in base form, then protect.
  const protectedSpans = []
  t = t.replace(new RegExp(`\\bto ((?:${verbAlt})(?:, (?:${verbAlt}))*(?:,? and (?:${verbAlt}))?)\\b(\\s+\\*{0,2}[A-Z])?`, 'gi'),
    (m, chain, capNext) => {
      // "Migrated teams to automated Power BI reports": automated
      // here it is an adjective, not an infinitive verb — changing it to base form
      // broke grammar (five-critic break-test).
      if (capNext && /^[A-Z]/.test(capNext.trim().replace(/\*/g, '')) && !chain.includes(',')) return m
      const fixed = chain.replace(new RegExp(`\\b(${verbAlt})\\b`, 'gi'),
        (v) => baseOf[v.toLowerCase()] || v.toLowerCase())
      protectedSpans.push(`to ${fixed}${capNext || ''}`)
      return `\u0001${protectedSpans.length - 1}\u0002`
    })
  // A process verb-chain after a colon stays in base form only
  // ('Implemented a RAG chatbot: ingest PDFs, split..., generate
  // embeddings, and store...') — secondary conversion akeli
  // 'generate' into 'generated' and broke the chain
  // (pre-final break-test B baseline regression). If the colon-tail starts with a base
  // verb, protect it from secondary tense.
  let colonTail = ''
  const colonIdx = t.indexOf(': ')
  if (colonIdx > 0) {
    const tail = t.slice(colonIdx + 2)
    const tailLead = (tail.match(/^([a-z]+)\b/) || [])[1] || ''
    const baseVerbs = new Set(VERB_PAIRS.map(([pres]) =>
      pres[0].toLowerCase() + pres.slice(1)))
    if (baseVerbs.has(tailLead)) {
      colonTail = t.slice(colonIdx)
      t = t.slice(0, colonIdx)
    }
  }
  if (!current) {
    for (const [pres, past] of VERB_PAIRS) {
      const low = pres[0].toLowerCase() + pres.slice(1)
      const lowPast = past[0].toLowerCase() + past.slice(1)
      t = t.replace(new RegExp(`(; |, and | and |, )${low}\\b`, 'g'), `$1${lowPast}`)
    }
  } else {
    // Current role parallel secondary also base form.
    for (const [pres, past] of VERB_PAIRS) {
      const low = pres[0].toLowerCase() + pres.slice(1)
      const lowPast = past[0].toLowerCase() + past.slice(1)
      t = t.replace(new RegExp(`(; |, and | and )${lowPast}\\b`, 'g'), `$1${low}`)
    }
  }
  t = t.replace(/\u0001(\d+)\u0002/g, (m, i) => protectedSpans[Number(i)])
  if (colonTail) t += colonTail
  if (current) {
    t = t.replace(/\btuned slow SQL\b/i, 'tune slow SQL')
      .replace(/\btunes slow SQL\b/i, 'tune slow SQL')
      .replace(/\bdocuments definitions\b/i, 'document definitions')
    if (/^Compare\b/.test(t) && /\bwas [\d.]+% higher\b/.test(t)) {
      t = t.replace(/^Compare\b/, 'Compared')
    }
  }
  return t
}

function polishBullet(text, changes, ctx = {}) {
  let t = text
  t = t.replace(/\s*\(about [\d–-]+ hours a month\)/gi, '')
  t = t.replace(/,?\s*(?:and\s+)?\*{0,2}(?:Pivot Tables|XLOOKUP|Matplotlib|Seaborn)\*{0,2}\b/g, '')
  t = t.replace(/\(\s*,/g, '(').replace(/,\s*\)/g, ')').replace(/\(\s*\)/g, '')
  // Basic-skill removal left a dangling conjunction (Groq live:
  // "with Pandas, SQL window functions, and, identifying..." —
  // Matplotlib/Seaborn removed, ", and," remained). General cleanup.
  t = t.replace(/,\s*and\s*,/g, ',').replace(/\band,\s+(?=[a-z]+ing\b)/g, '')
    .replace(/\*\*\s*,\s*\*\*/g, ',').replace(/\*{3,}/g, '**')
    .replace(/\*\*(?=,)/g, '')
    .replace(/,\s*,/g, ',').replace(/\s+and\s*\./g, '.')
  t = t.replace(/\s{2,}/g, ' ').replace(/\s+\./g, '.')
  t = t.replace(/(?<!forecast )\baccuracy improved by (\d+(?:\.\d+)?%)/i, 'forecast accuracy improved by $1')
  t = t.replace(/after one change, delivery improved by (\d+(?:\.\d+)?%)/i,
    'on-time delivery was $1 higher after the change than before it')
  if (/Athena/i.test(t) && /PySpark/i.test(t)) {
    const rows = t.match(/([\d.]+M\+?\s*row)/i)?.[1] || 'large'
    t = `Query ${rows} transaction tables in Athena (S3) and Redshift to support supply-chain reporting; tune slow SQL with CTEs and window functions.`
    changes.push('AWS bullet: purpose added, PySpark sentence dropped (no output stated)')
  }
  // Remove an already-applied repetition suffix if the phrase is in another bullet
  if (/recommendations for downstream reporting workflows used by \d+\+? users\.?$/i.test(t) &&
      /downstream reporting/i.test(ctx.otherText || '')) {
    t = t.replace(/ for downstream reporting workflows used by \d+\+? users\.?$/i, '.')
    changes.push('KPIT recommendations: downstream/25+ repetition cut')
  }
  // Generic recommendations: make specific from the candidate's own role data
  if (/recommendations\.?$/i.test(t) && ctx.roleText) {
    // Repetition guard (K review): do not hammer again here a phrase/number that is
    // already in another bullet (downstream/25+ users).
    const others = ctx.otherText || ''
    const usersM = ctx.roleText.match(/(\d+\+?\s*users)/i)?.[1]
    const users = usersM && !others.includes(usersM) ? usersM : null
    const downstream = /downstream reporting/i.test(ctx.roleText) &&
      !/downstream reporting/i.test(others)
    if (users || downstream) {
      t = t.replace(/\.?$/, '') +
        ` for ${downstream ? 'downstream reporting workflows' : 'reporting'}` +
        (users ? ` used by ${users}.` : '.')
      changes.push("generic recommendations bullet: made specific from the role's own data")
    }
  }
  // Generic project bullet: make specific from the title/techStack's own words
  if (/rank demand scenarios by predicted impact/i.test(t)) {
    t = t.replace(/rank demand scenarios/i, 'rank scenarios')
    changes.push('project bullet: rank scenarios (repeated demand cut, K review)')
  }
  // Roundabout phrasing -> straight result verb (Sahil 8/10:
  // "validate corrective actions that improved average
  // resolution time by approximately 35%" -> "reduce average
  // resolution time by approximately 35%"). General rule:
  // <light verb> <noun phrase> that <result verb> <object+metric>
  // then the result verb itself becomes the bullet's verb. Object/metric
  // fully kept (coverage does not fall); if there is a JD
  // keyword in the noun phrase, do not touch it. Attribution forms
  // ("supporting corrections that contributed to $120K")
  // are not touched — there the light verb is the truth.
  t = t.replace(/\b(validate|validates|support|supports|help|helps|coordinate|coordinates|drive|drives)\s+([^.;,]{3,50}?)\s+that\s+(improved|reduced|increased|lowered|shortened|cut|raised|boosted)\s+([^.;]+)/gi,
    (m, light, noun, result, object) => {
      if (noun.trim().split(/\s+/).length > 6) return m
      if (!/\d|%|\$/.test(object)) return m
      const kw = (ctx.skillNames || []).some((sk) =>
        noun.toLowerCase().includes(String(sk).toLowerCase()))
      if (kw) return m
      let verb = { improved: 'improve', reduced: 'reduce', increased: 'increase',
        lowered: 'lower', shortened: 'shorten', cut: 'cut',
        raised: 'raise', boosted: 'boost' }[result.toLowerCase()]
      // "improved resolution time/cost/errors" actually decreases.
      if (verb === 'improve' && /\b(time|cost|errors?|turnaround|delays?|backlog)\b/i.test(object)) verb = 'reduce'
      changes.push(`bullet: roundabout "${light} ${noun.trim()} that ${result}" -> straight "${verb}" (object/metric kept)`)
      return `${verb} ${object.trim()}`
    })
  // Weak verb -> own role clear (Sahil with-prompt 7/10):
  // in "supported HL7/FHIR reviews" the candidate's work is hidden;
  // "reviewed HL7/FHIR ... payload" is that same work, not false
  // ownership (led/owned). Keyword fully kept.
  t = t.replace(/\b(support|supports|supported|supporting)\s+([^.;,]{3,60}?)\s+reviews\b/gi,
    (m, verb, noun) => {
      changes.push(`bullet: weak "${verb} ... reviews" -> "${ctx.current ? 'review' : 'reviewed'} ${noun.trim()}" (own role clear, keyword kept)`)
      return `${ctx.current ? 'review' : 'reviewed'} ${noun.trim()}`
    })
  // "...and support cost-containment recommendations" -> make clear what the work
  // is for: "for cost-containment recommendations".
  t = t.replace(/\band support(?:s|ed)?\s+([^.;,]*?recommendations)\b/gi,
    (m, noun) => {
      changes.push(`bullet: weak "and support ${noun.trim()}" -> "for ${noun.trim()}"`)
      return `for ${noun.trim()}`
    })
  // An AI-assistant bullet looks like tool-use (Copilot): own verb
  // ahead, tool in a parenthetical. "Streamline X by reviewing Y
  // with Microsoft Copilot, reducing Z" -> "Review Y (Microsoft
  // Copilot) to streamline X, reducing Z". Same fact, role clear.
  t = t.replace(/^(\w+)\s+(.+?)\s+by\s+(\w+ing)\s+(.+?)\s+with\s+(Microsoft Copilot|Copilot|ChatGPT),\s+(.+)$/i,
    (m, verb, object, gerund, rest, tool, tail) => {
      const stem = gerund.toLowerCase().slice(0, -3)
      const base = { review: 'Review', summariz: 'Summarize', draft: 'Draft',
        analyz: 'Analyze', us: 'Use', prepar: 'Prepare', writ: 'Write' }[stem]
      if (!base) return m
      changes.push(`bullet: AI-assistant tool-use -> own verb ahead ("${base} ... (${tool})"), tool keyword kept`)
      return `${base} ${rest} (${tool}) to ${verb.toLowerCase()} ${object}, ${tail}`
    })
  // Routine-input bullet shrink (Sahil retest 7.5/10: "Review
  // lengthy issue histories and policy documents (Microsoft
  // Copilot) to streamline..." looks like routine work). The true
  // strong form is in the candidate's own purpose+tool+metric:
  // purpose ahead, routine input-material clause out, tool and
  // metric kept, outcome not invented. In bullet order this
  // stays lowest in the AI-assistant tier (cut rejected).
  t = t.replace(/^Review\s+(?:lengthy|routine|long|large volumes of)\s+[^.;]+?\s+\((Microsoft Copilot|Copilot|ChatGPT)\)\s+to\s+(\w+)\s+([^.;]+?),\s+(.+)$/i,
    (m, tool, verb, object, tail) => {
      changes.push(`bullet: routine input clause shrink ("Review lengthy ... (${tool}) to ${verb} ..." -> "${verb.charAt(0).toUpperCase() + verb.slice(1)} ... (${tool})"; purpose/tool/metric kept, outcome not invented)`)
      return `${verb.charAt(0).toUpperCase() + verb.slice(1)} ${object} (${tool}), ${tail}`
    })
  // Grammar: singular countable noun + "including" without a comma
  // looks ungrammatical/vague (Sahil baseline-ignore 7.5/10:
  // "reviewed HL7/FHIR interface and REST API payload including
  // JSON field checks"). Plural + comma: "payloads, including
  // JSON field checks" — all keywords kept, same fact.
  t = t.replace(/\b(payload|interface|specification|document|report|file|record|message)(?<!s)\s+including\b/gi,
    (m, noun) => {
      changes.push(`bullet grammar: "${noun} including" -> "${noun}s, including" (plural + comma, keyword kept)`)
      return `${noun}s, including`
    })
  // Vague outcome tail shrink (five-critic break-test): a gerund tail without a number
  // gerund tail ("decreasing ad-hoc report requests",
  // "keeping post-release defects low", "lowering rework") bullet
  // spoils the bullet's last scan point. A tail with a number/keyword
  // is kept; only the unverifiable tail falls.
  t = t.replace(/(?:,|\s+and)\s+(decreasing|keeping|lowering|accelerating|improving|enhancing|ensuring)\s+[^.;]*\.?$/i,
    (m, verb) => {
      if (/\d|%|\$/.test(m)) return m
      if ((ctx.skillNames || []).some((sk) => m.toLowerCase().includes(String(sk).toLowerCase()))) return m
      changes.push(`bullet: vague tail shrink ("${m.trim().slice(0, 60)}" removed; quantified part kept)`)
      return ''
    })
  t = fixAsIsToBe(t)
  t = applyTense(t, ctx.current)
  return t.trim()
}

// Thin-input density guard (23 Dec 2026, Aditya: fresher/senior PDFs
// came very short). Thin writer output made a half-page resume.
// Expansion ONLY from the candidate's own data: tools mentioned in bullets/techStack
// into the skills wall; in the summary, their own claimed skills +
// project titles. No new fact/metric is invented.
const TOOL_LEXICON = ['SQL','Python','Pandas','NumPy','Scikit-learn','Power BI','DAX','Tableau','Excel','dbt','Snowflake','BigQuery','Airflow','Spark','PySpark','AWS','Azure','GCP','Git','Docker','Kubernetes','Looker','R','SAS','Alteryx','Salesforce','JIRA','Confluence','A/B Testing','Statistics','Machine Learning','Data Modeling','Data Visualization','Forecasting','ETL','REST APIs','React','Node.js','Java','Spring Boot','TypeScript','JavaScript','Angular','Vue','MongoDB','PostgreSQL','MySQL','Redis','Kafka','GraphQL','Flask','FastAPI','Django','SAP','Oracle','Workday','Epic','Cerner','HL7','FHIR','HEDIS','HIPAA','Medicaid','Medicare']
export function resumeWordCount(resumeIn) {
  // Round56: section string/null item par crash, array summary word-count fake.
  const resume = resumeIn && typeof resumeIn === 'object' && !Array.isArray(resumeIn) ? resumeIn : {}
  const rows56 = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object' && !Array.isArray(x)) : [])
  const s56 = (v) => (typeof v === 'string' ? v : '')
  const parts = [s56(resume.summary),
    ...rows56(resume.experiences).flatMap((e) => [s56(e.role), s56(e.company), ...(Array.isArray(e.bullets) ? e.bullets : []).map(txt)]),
    ...rows56(resume.projects).flatMap((p) => [s56(p.title), s56(p.techStack), ...(Array.isArray(p.bullets) ? p.bullets : []).map(txt)]),
    ...(Array.isArray(resume.skills) ? resume.skills : []).map((s) => (typeof s === 'string' ? s : s56(s?.name))),
    ...rows56(resume.education).map((e) => `${s56(e.degree)} ${s56(e.school)}`),
    ...(Array.isArray(resume.certifications) ? resume.certifications.filter((x) => typeof x === 'string') : [])]
  return parts.join(' ').split(/\s+/).filter(Boolean).length
}
function enrichThinResume(resume, changes) {
  const words = resumeWordCount(resume)
  // Word target from band (audit #16): fresher 450, senior 700 —
  // a fixed 600 was wrong for everyone.
  const profile = buildCandidateProfile(resume)
  if (words >= profile.shape.wordTarget) return
  const bulletText = [
    ...(resume.experiences || []).flatMap((e) => (e.bullets || []).map(txt)),
    ...(resume.projects || []).flatMap((p) => [p.techStack || '', ...(p.bullets || []).map(txt)]),
  ].join(' ')
  const wall = new Set((resume.skills || []).map((s) =>
    (typeof s === 'string' ? s : s.name || '').toLowerCase()))
  let added = 0
  for (const tool of TOOL_LEXICON) {
    const re = new RegExp(`(?<![A-Za-z])${tool.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`, 'i')
    if (re.test(bulletText) && !wall.has(tool.toLowerCase())) {
      resume.skills = resume.skills || []
      resume.skills.push({ id: `sk_enrich_${added}`, name: tool, category: 'Tools & Technologies' })
      wall.add(tool.toLowerCase()); added++
    }
  }
  if (added) changes.push(`thin-input density guard: ${added} bullet-mentioned tools into the skills wall (candidate's own data, not invented)`)
  const summaryWords = (resume.summary || '').split(/\s+/).filter(Boolean).length
  if (summaryWords < Math.min(35, profile.shape.summaryWords[0])) {
    // The thin guard also obeys the summary truth-check: a tool without bullet proof
    // will not come back into 'core skills' (it will stay in the wall).
    // Only bullet-proved skills in the summary (truth-check): a claimed
    // but unproven skill will stay in the wall; it will not become a summary claim
    // — otherwise the prep-verify proof check is also deceived.
    // No generic core-skills/project-name tail: it reads like filler
    // and wastes the summary's strongest space. Only a truly thin
    // summary (<30 words, no result number) gets one proved-tools
    // sentence, capped at three bullet-proved tools.
    const summaryHasProof = /\d/.test(resume.summary || '')
    if (summaryWords < 30 && !summaryHasProof) {
      const topSkills = (resume.skills || [])
        .map((s) => (typeof s === 'string' ? s : s.name)).filter(Boolean)
        .filter((name) => !BASIC_SKILLS.includes(name) &&
          new RegExp(`(?<![A-Za-z])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`, 'i').test(bulletText))
        .slice(0, 3)
      if (topSkills.length) {
        resume.summary = `${(resume.summary || '').trim()} Recent work uses ${topSkills.join(', ')} in production reporting.`.trim()
        changes.push('thin-input density guard: only a bullet-proved tool sentence in the summary, no generic core-skills/project tail')
      }
    }
  }
  changes.push(`thin-input density guard: input was ${words} words (band ${profile.band} target ${profile.shape.wordTarget}+); expansion only from own data`)
}


// Headline: only bullet-proved tools + length/tool-count cap from band
// (audit #28 — Sahil's headline wrapped over two lines; there was no cap
// at all). A removed segment stays kept in the bullets/skills wall,
// so coverage does not fall (USP guard). A positioning segment falls only
// when its words are present somewhere else.
function polishHeadline(resume, changes, jdDemandedSkills = []) {
  const profile = buildCandidateProfile(resume)
  const bulletText = [
    ...(resume.experiences || []).flatMap((e) => (e.bullets || []).map(txt)),
    ...(resume.projects || []).flatMap((p) => (p.bullets || []).map(txt)),
  ].join(' ').toLowerCase()
  const claimed = (resume.skills || [])
    .map((sk) => (typeof sk === 'string' ? sk : sk.name)).filter(Boolean)
  const elsewhere = [bulletText, claimed.join(' ').toLowerCase(),
    (resume.summary || '').toLowerCase()].join(' ')
  const demanded = new Set(jdDemandedSkills.map((x) => x.toLowerCase()))
  const isToolSeg = (seg) =>
    TOOL_LEXICON.some((t) => t.toLowerCase() === seg.toLowerCase()) ||
    claimed.some((c) => c.toLowerCase() === seg.toLowerCase())
  const fix = (headline) => {
    if (!headline || !headline.includes('|')) return headline
    let segs = headline.split('|').map((x) => x.trim()).filter(Boolean)
    // Break a comma pile-up segment (Groq live: "SQL, Python, Power BI,
    // Snowflake, dbt, Airflow, DAX" was one segment; the isToolSeg exact
    // match missed and the length-cap dropped the whole segment — all the tools
    // went together). Every tool its own segment; the cap will then cut only the last tool;
    // the first proved tools will stay saved.
    segs = segs.flatMap((seg, i) => {
      if (i === 0 || !seg.includes(',')) return [seg]
      const parts = seg.split(',').map((x) => x.trim().replace(/^and\s+/i, '')).filter(Boolean)
      // Tool pile-up with a domain segment (pre-final break-test B):
      // 'Supply Chain & Manufacturing Analytics, SQL, Power BI,
      // Python' and 'Medicaid & Medicare, Claims, Prior
      // Authorization & UAT, SQL, Power BI' — the first part is a long
      // domain phrase, so the old every-part small/tool
      // rule failed; the whole pile-up became one segment and wrapped,
      // and tools also printed repeated. Rule: at least two parts
      // are tool/claimed, or with one tool the other parts are small
      // phrases, then every part is its own segment; the cap/proof filter
      // will then cut only the last tool; domain positioning will survive.
      const toolParts = parts.filter((x) => isToolSeg(x)).length
      const split = parts.length > 1 && (
        parts.every((x) => isToolSeg(x) || x.split(/\s+/).length <= 3) ||
        toolParts >= 2 ||
        (toolParts >= 1 && parts.every((x) => x.split(/\s+/).length <= 5)))
      return split ? parts : [seg]
    })
    // A repeated segment only once (on breaking the pile-up, SQL/PYTHON
    // had come twice in the headline, with a trailing pipe).
    segs = segs.filter((seg, i) =>
      segs.findIndex((s) => s.toLowerCase() === seg.toLowerCase()) === i)
    // 1) A tool without bullet proof is out (claimed kept in the wall).
    segs = segs.filter((seg, i) => {
      if (i === 0 || !isToolSeg(seg)) return true
      if (bulletText.includes(seg.toLowerCase())) return true
      // Domain positioning segment ("Supply Chain Analytics"):
      // if the exact phrase is not in a bullet but the domain words are in bullet
      // evidence, the segment will survive — this is not a tool claim,
      // it is positioning (Groq live2: polish had dropped it).
      const words = seg.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3)
      return words.length >= 2 && !TOOL_LEXICON.some((t) => t.toLowerCase() === seg.toLowerCase()) &&
        words.slice(0, -1).every((w) => bulletText.includes(w))
    })
    // 2) If the tool count is more than the band cap, remove the last proved tools
    //    (a JD-demanded tool survives first).
    const toolIdx = segs.map((seg, i) => ({ seg, i }))
      .filter((x) => x.i > 0 && isToolSeg(x.seg))
    if (toolIdx.length > profile.shape.headlineToolCap) {
      const ranked = [...toolIdx].sort((a, b) =>
        (demanded.has(b.seg.toLowerCase()) ? 1 : 0) -
        (demanded.has(a.seg.toLowerCase()) ? 1 : 0) || a.i - b.i)
      const drop = new Set(ranked.slice(profile.shape.headlineToolCap)
        .map((x) => x.i))
      segs = segs.filter((_, i) => !drop.has(i))
    }
    // 3) Length cap: wrapping must be stopped. The longest positioning segment
    //    falls first (only when its words are present elsewhere), otherwise
    //    the last segment.
    while (segs.join(' | ').length > profile.shape.headlineMaxChars &&
           segs.length > 2) {
      // First compress a long positioning segment ("Supply Chain &
      // Manufacturing Analytics" -> "Supply Chain Analytics")
      // instead of dropping a proved JD-demanded tool (Power BI).
      const longPos = segs.findIndex((seg, i) => i > 0 && !isToolSeg(seg) && seg.length > 24 && seg.includes('&'))
      if (longPos > 0) {
        const compressed = segs[longPos].replace(/\s*&\s*[^|]+?(Analytics|Engineering|Operations|Management)$/i, ' $1').trim()
        if (compressed !== segs[longPos]) { segs[longPos] = compressed; continue }
      }
      const positioning = segs.map((seg, i) => ({ seg, i }))
        .filter((x) => x.i > 0 && !isToolSeg(x.seg) &&
          x.seg.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3)
            .every((w) => elsewhere.includes(w)))
        .sort((a, b) => b.seg.length - a.seg.length)
      if (positioning.length) {
        segs = segs.filter((_, i) => i !== positioning[0].i)
        continue
      }
      // Drop a non-demanded tool before a proved JD-demanded one.
      const nonDemandedTool = segs.map((seg, i) => ({ seg, i }))
        .filter((x) => x.i > 0 && isToolSeg(x.seg) && !demanded.has(x.seg.toLowerCase()))
        .pop()
      if (nonDemandedTool) {
        segs = segs.filter((_, i) => i !== nonDemandedTool.i)
        continue
      }
      // Only title + positioning + demanded proved tools remain:
      // a slightly long headline beats losing the search tool.
      break
    }
    // Tool-less headline rebuild (break-test mutated writer): if after the cap/
    // proof filter no tool segment remains, a bullet-
    // proved claimed tool comes back into the headline — JD-demanded first,
    // then lexicon order. Invent nothing; all of it is bullet-proved.
    if (!segs.slice(1).some((seg) => TOOL_LEXICON.some((t) => t.toLowerCase() === seg.toLowerCase()))) {
      const proved = claimed.filter((c) =>
        bulletText.includes(c.toLowerCase()) &&
        TOOL_LEXICON.some((t) => t.toLowerCase() === c.toLowerCase()))
        .sort((a, b) => (demanded.has(b.toLowerCase()) ? 1 : 0) -
          (demanded.has(a.toLowerCase()) ? 1 : 0) ||
          TOOL_LEXICON.findIndex((t) => t.toLowerCase() === a.toLowerCase()) -
          TOOL_LEXICON.findIndex((t) => t.toLowerCase() === b.toLowerCase()))
      const existing = segs.slice(1).filter((seg) => isToolSeg(seg)).length
      for (const tool of proved.slice(0, Math.max(0, profile.shape.headlineToolCap - existing))) {
        if ([...segs, tool].join(' | ').length > profile.shape.headlineMaxChars) break
        segs.push(tool)
      }
    }
    return segs.join(' | ')
  }
  const before = resume.headline
  resume.headline = fix(resume.headline)
  if (resume.candidate) resume.candidate.headline = fix(resume.candidate.headline)
  if (Array.isArray(resume.header)) {
    resume.header = resume.header.map((line) =>
      (typeof line === 'string' && line.includes('|') && !line.includes('@')) ? fix(line) : line)
  }
  if (before && resume.headline !== before) {
    changes.push(`headline: proved tool + band (${profile.band}) cap ${profile.shape.headlineMaxChars} chars/${profile.shape.headlineToolCap} tool (${before} -> ${resume.headline}); removed words kept in bullets/wall; coverage did not fall`)
  }
}

// If a years claim does not match date-maths, pipeline fix: bring the claim
// to date-proved years (not invented; it is counted from dates).
// The candidate will confirm in prep — the scorer is at fault.
function fixYearsClaim(resume, changes) {
  const profile = buildCandidateProfile(resume)
  // Every years claim separately matched against date-maths (pre-final break-test
  // B): if the first claim is right (6+ years) and the second false (10+ years
  // domain leadership), the profile read only the first;
  // no mismatch flag formed at all and the false claim survived.
  // Now every N-years claim in summary/headline that is bigger than the dates by more than 6 months
  // tolerance comes down to date-proved years.
  const verified = Math.floor(profile.totalMonths / 12)
  const fixText = (t) => String(t || '').replace(
    /\b(\d+(?:\.\d+)?)\s*\+?\s*(years?|yrs?)\b/gi,
    (m, n, unit) => {
      if (Math.round(Number(n) * 12) <= profile.totalMonths + 6) return m
      return verified >= 1 ? `${verified}+ ${unit}` : 'experience'
    })
  if (!profile.yearsClaimMismatch &&
      fixText(resume.summary) === (resume.summary || '') &&
      fixText(resume.headline) === (resume.headline || '')) return
  const before = resume.summary
  resume.summary = fixText(resume.summary)
  if (resume.headline) resume.headline = fixText(resume.headline)
  if (resume.candidate?.headline) {
    resume.candidate.headline = fixText(resume.candidate.headline)
  }
  if (before !== resume.summary) {
    changes.push(`fixed the years claim from date-maths: "${profile.yearsClaim?.raw || 'summary/headline years claim'}" -> from dates ${profile.totalMonths} months, claim ${verified >= 1 ? `${verified}+ years` : 'removed'} (candidate to confirm in prep)`)
  }
}

// Duplicate shrink + bullet cap on a small role (Sanjana: the same dashboard bullet in all three roles,
// nine bullets in a six-month role).
// Without dropping keyword coverage: a bullet with a unique skill/label
// does not fall; only the unique part of a duplicate stays.
function roleMonths(exp) {
  const m = String(exp.dates || exp.duration || '').match(/([A-Za-z]{3,9})\s+(\d{4})\s*-\s*([A-Za-z]{3,9}|Present)\s*(\d{4})?/i)
  if (!m) return null
  const months = { jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11 }
  const start = Number(m[2]) * 12 + (months[m[1].slice(0,3).toLowerCase()] ?? 0)
  const now = new Date()
  const end = /present|current/i.test(m[3])
    ? now.getFullYear() * 12 + now.getMonth()
    : Number(m[4]) * 12 + (months[m[3].slice(0,3).toLowerCase()] ?? 0)
  return end - start + 1
}
const STOP = new Set('the and for with using used use data reporting reports report dashboards dashboard kpis kpi performance trends operational healthcare health'.split(' '))
function shrinkDuplicates(resume, changes, skillNamesList) {
  const seen = []  // {tokens, text}
  for (const exp of resume.experiences || []) {
    exp.bullets = (exp.bullets || []).map((b) => {
      const t = txt(b)
      const tokens = new Set(t.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/)
        .filter((w) => w.length > 3 && !STOP.has(w)))
      const dup = seen.find((s0) => {
        const inter = [...tokens].filter((w) => s0.tokens.has(w)).length
        return inter / Math.max(1, Math.min(tokens.size, s0.tokens.size)) > 0.45
      })
      if (dup && /dashboard/i.test(t) && /dashboard/i.test(dup.text)) {
        // Keep unique clauses; cut the repeated part.
        const clauses = t.replace(/\.$/, '').split(/,\s+(?:and\s+)?|\s+and\s+/)
        const unique = clauses.filter((c) => {
          const cw = c.toLowerCase().split(/\s+/).filter((w) => w.length > 3 && !STOP.has(w))
          return cw.some((w) => !dup.tokens.has(w))
        })
        if (unique.length && unique.join(' ').length < t.length * 0.85) {
          let shrunk = unique.join(' and ')
          shrunk = shrunk.charAt(0).toUpperCase() + shrunk.slice(1)
          if (!shrunk.endsWith('.')) shrunk += '.'
          changes.push(`duplicate dashboard bullet shrink (${exp.company || exp.role}): ${t.length} -> ${shrunk.length} chars, unique keyword kept`)
          seen.push({ tokens, text: t })
          return setTxt(b, shrunk)
        }
      }
      seen.push({ tokens, text: t })
      return b
    })
    // Small past role: bullet budget from duration+recency (audit
    // #13); unique-skill ones survive first.
    const months = roleMonths(exp)
    const recentExp = (resume.experiences || []).find(isCurrent) ||
      (resume.experiences || [])[0]
    const cap = months !== null && months <= 7 && !isCurrent(exp)
      ? bulletBudgetForRole({ months, isRecent: false,
          recentBulletCount: (recentExp?.bullets || []).length })
      : null
    if (cap && (exp.bullets || []).length > cap) {
      const otherText = (resume.experiences || []).filter((e) => e !== exp)
        .flatMap((e) => (e.bullets || []).map(txt)).join(' ').toLowerCase()
      const scored = exp.bullets.map((b, i) => {
        const t = txt(b), low = t.toLowerCase()
        const uniqueSkills = skillNamesList.filter((sk) =>
          low.includes(sk.toLowerCase()) && !otherText.includes(sk.toLowerCase()) &&
          (exp.bullets || []).filter((x) => txt(x).toLowerCase().includes(sk.toLowerCase())).length === 1)
        let score = uniqueSkills.length * 10
        if (/\d+%|\$\d/.test(t)) score += 5
        if (/^(prepare|maintain|document|review|support)\b/i.test(t) && !uniqueSkills.length) score -= 4
        return { b, i, score, uniqueSkills }
      })
      const keep = new Set([...scored].sort((a, b2) => b2.score - a.score || a.i - b2.i)
        .slice(0, cap).map((x) => x.i))
      const dropped = scored.filter((x) => !keep.has(x.i))
      exp.bullets = exp.bullets.filter((_, i) => keep.has(i))
      changes.push(`small role (${exp.company || exp.role}, ${months} months): bullets ${cap + dropped.length} -> ${cap}; generic/repeated cut; unique-skill bullets kept`)
    }
  }
  // Bullet-count balance by recency (Sanjana retest: Optum
  // 2021-22's 9 bullets, more than current UnitedHealth's 8 —
  // the older role looked bigger than the current one). Rule: an older role
  // will not keep more bullets than the current/most-recent; target
  // one less than current (the 6-7 balance, NOT Claude's 4/one-page).
  // Weak/repeated bullets merge-shrink; metric and
  // unique-skill bullets survive; keywords stay kept in the skills wall,
  // so coverage does not fall (the harness counts
  // and verifies).
  const exps = resume.experiences || []
  const recent = exps.find(isCurrent) || exps[0]
  if (recent && exps.length > 1) {
    const recentCount = (recent.bullets || []).length
    for (const exp of exps) {
      if (exp === recent) continue
      const count = (exp.bullets || []).length
      if (count <= recentCount) continue
      // From the target budget: an older role never more than the current one
      // (audit #14 — a fixed floor of 4 broke the rule at a current 3).
      const target = bulletBudgetForRole({ months: roleMonths(exp),
        isRecent: false, recentBulletCount: recentCount })
      const otherText = exps.filter((e) => e !== exp)
        .flatMap((e) => (e.bullets || []).map(txt)).join(' ').toLowerCase()
      const scored = exp.bullets.map((b, i) => {
        const t = txt(b), low = t.toLowerCase()
        const uniqueSkills = skillNamesList.filter((sk) =>
          low.includes(sk.toLowerCase()) && !otherText.includes(sk.toLowerCase()) &&
          (exp.bullets || []).filter((x) => txt(x).toLowerCase().includes(sk.toLowerCase())).length === 1)
        let score = uniqueSkills.length * 10
        if (/\d+%|\$\d/.test(t)) score += 8
        // Repeated work (dashboard/report/analyze in another role too)
        // and generic weak bullets merge-shrink first.
        const dupWords = ['dashboard', 'recurring report', 'ad-hoc', 'exploratory', 'trends and patterns']
        if (dupWords.some((w) => low.includes(w) && otherText.includes(w))) score -= 5
        if (/^(prepare|maintain|document|review|support|analy[sz]e)\b/i.test(t) && !uniqueSkills.length) score -= 3
        return { b, i, score, uniqueSkills }
      })
      const keep = new Set([...scored].sort((a, b2) => b2.score - a.score || a.i - b2.i)
        .slice(0, target).map((x) => x.i))
      const dropped = scored.filter((x) => !keep.has(x.i))
      exp.bullets = exp.bullets.filter((_, i) => keep.has(i))
      changes.push(`bullet balance (${exp.company || exp.role}): older role ${count} -> ${target} bullets (current ${recent.company || recent.role} ${recentCount}); weak/repeated merge-shrink; metric/unique-skill kept; keywords in the wall`)
    }
  }
}

// Bullet ordering by strength (Sahil with-prompt Claude 7.5,
// 23 Dec 2026 IST: "buried strengths — lead with the $1.5M
// finding, then UAT ownership; cut the Copilot bullet or tie it
// to a specific deliverable"). General rule, in every role:
// dollar outcome first, then scale outcome (countable proof like users/records/
// releases/scenarios/defects), then
// quantified result (%, hours/days saved), then scope duty,
// then no-number duty. An AI-assistant (Copilot/ChatGPT) bullet
// with no concrete deliverable (dashboard/model/pipeline/
// agent/spec) or scale goes to the very bottom — it is NOT cut;
// keyword coverage kept (USP guard). Only the order
// changes; not one word of text changes, so coverage simply cannot
// fall. On a tie, the old order (stable).
// A scale noun right after the count (one adjective is fine:
// "150+ test scenarios", "60 critical defects", "100,000+ bank
// employees"). In "12+ provider-network and claims changes",
// claims is an adjective, not scale — if "and" comes in between,
// no match.
const SCALE_NOUN = /\b\d[\d,]*(?:\.\d+)?\s*(?:\+|[km]\+?)?\s*(?:(?!\band\b)[\w-]+\s+)?(users?|employees?|customers?|members?|patients?|records?|pages?|releases?|scenarios?|defects?|skus?|stores?|warehouses?|tickets?|transactions?|accounts?|stakeholders?|analysts?|teams?|products?|orders?|shipments?)\b/i
const AI_ASSISTANT = /\b(microsoft copilot|copilot|chatgpt|ai assistant)\b/i
const CONCRETE_DELIVERABLE = /\b(dashboard|model|pipeline|agent|specification|prototype|application|platform|tool)\b/i
export function bulletStrength(text) {
  const t = typeof text === 'string' ? text : '' // Round56: array bullet strong fake
  const dollars = [...t.matchAll(/\$\s*([\d,]+(?:\.\d+)?)\s*([mk])?\b/gi)]
    .map((m) => Number(m[1].replace(/,/g, '')) *
      (m[2]?.toLowerCase() === 'm' ? 1e6 : m[2]?.toLowerCase() === 'k' ? 1e3 : 1))
  const percents = [...t.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map((m) => Number(m[1]))
  let scale = t.match(SCALE_NOUN)
  // An EDI code is not scale: in "835 remittance transactions", 835
  // is a transaction-set code. On a volume noun (transactions/records),
  // a small count without a suffix can be a code — scale only
  // when there is a comma/+/K/M or 1000+ ("100K+ claim records" is scale).
  if (scale && /\b(transactions?|records?)\b/i.test(scale[0]) &&
      !/[,+km]/i.test(scale[0].match(/^[\d,]+(?:\.\d+)?\s*(?:\+|[km]\+?)?/i)[0]) &&
      Number(scale[0].match(/\d[\d,]*/)[0].replace(/,/g, '')) < 1000) {
    scale = null
  }
  const timeResult = /\b\d+(?:\.\d+)?\s*(?:\+)?\s*(hours?|days?|weeks?)\b/i.test(t) &&
    /\b(sav\w+|reduc\w+|cut\w*|shorten\w+|earlier|faster|freeing|eliminat\w+)\b/i.test(t)
  let tier, score
  if (dollars.length) {
    tier = 4; score = Math.log10(Math.max(...dollars) + 1)
  } else if (scale) {
    tier = 3
    const n = Number((scale[0].match(/[\d,]+/) || ['0'])[0].replace(/,/g, ''))
    score = Math.log10(n + 1) + (percents.length ? 0.5 : 0)
  } else if (percents.length || timeResult) {
    tier = 2; score = Math.min(Math.max(...percents, 0), 60) / 10
  } else if (/\d/.test(t)) {
    tier = 1; score = 0
  } else {
    tier = 0; score = 0
  }
  // A weak duty verb goes lower in the same tier.
  if (/^(translate|prepare|maintain|document|review|support|assist|participate)\b/i.test(t)) score -= 0.4
  // AI-assistant without deliverable/scale at the very bottom.
  if (AI_ASSISTANT.test(t) && tier < 3 && !CONCRETE_DELIVERABLE.test(t)) {
    tier = -1; score = 0
  }
  return { tier, score }
}
// Outcome placement (Claude metric criteria, 23 Dec 2026): in the current
// role's first four bullets there should be two strongest outcome/metric
// bullets — that is what the recruiter reads. The strength sort
// usually does this, but a floor-metric + value-tail
// bullet could get stuck in tier-1 below a duty bullet. This
// guard changes only the order; text/coverage kept.
const OUTCOME_BULLET_RE = /\b(?:reduc\w*|improv\w*|increas\w*|cut\w*|sav\w*|faster|earlier|catch\w*|flag\w*|prevent\w*|used in .*reviews?|supporting .*decisions?|before they reach|before release)\b/i
export function isOutcomeMetricBullet(text) {
  const t = String(text || '')
  return /\d/.test(t) && OUTCOME_BULLET_RE.test(t)
}
function orderBulletsByStrength(resume, changes) {
  for (const exp of resume.experiences || []) {
    const bullets = exp.bullets || []
    if (bullets.length < 2) continue
    const scored = bullets.map((b, i) => ({ b, i, ...bulletStrength(txt(b)) }))
    let ordered = [...scored].sort((a, b2) =>
      b2.tier - a.tier || b2.score - a.score || a.i - b2.i)
    if (isCurrent(exp) && bullets.length >= 4) {
      const outcomeIdx = ordered
        .map((x, pos) => ({ x, pos }))
        .filter(({ x }) => isOutcomeMetricBullet(txt(x.b)))
      const inFirstFour = outcomeIdx.filter(({ pos }) => pos < 4).length
      if (outcomeIdx.length >= 2 && inFirstFour < 2) {
        // Bring the second outcome bullet to position 3 (fourth);
        // the rest of the order stable.
        const move = outcomeIdx[1].x
        ordered = ordered.filter((x) => x !== move)
        ordered.splice(3, 0, move)
        changes.push(`outcome placement (${exp.company || exp.role}): kept two outcome/metric bullets in the current role's first four bullets (Claude criteria; order only, text kept)`)
      }
    }
    if (ordered.every((x, i) => x.i === i)) continue
    exp.bullets = ordered.map((x) => x.b)
    changes.push(`bullet order (${exp.company || exp.role}): applied strength order; first bullet now "${txt(exp.bullets[0]).slice(0, 70)}..." (dollar/scale first, quantified next, duty/AI-assistant below; text/coverage kept)`)
  }
}

// Repeated content word in one bullet (Claude Sanjana retest:
// 'recurring' twice in first bullet — the value tail added the second
// 'recurring'; the first was already in the clause). General
// dedupe: if a lowercase content word (5+ letters) comes a second time in one bullet
// and there is no clause break in between, remove the second.
// Capitalized/tool/skill names are never touched —
// 'Power BI ... Power BI' is proof, not repetition.
// Only a modifier repeat falls — removing a noun repeat ('business reviews
// ... business reviews', 'issues ... issues') breaks grammar;
// that is not repetition, it is structure.
const DEDUPE_MODIFIERS = new Set(['recurring', 'monthly', 'weekly', 'daily', 'regular', 'ongoing', 'periodic', 'routine', 'repeated', 'various', 'multiple', 'several', 'different', 'key', 'core', 'critical', 'complex', 'detailed', 'comprehensive'])
export function dedupeRepeatedWords(text, changes = []) {
  let out = typeof text === 'string' ? text : ''
  // Adjacent duplicate ('the the', 'recurring recurring').
  out = out.replace(/\b([A-Za-z]{3,})\s+\1\b/gi, '$1')
  const seen = new Map()
  const words = [...out.matchAll(/\b[a-z][a-z-]{4,}\b/g)]
  const dropSpans = []
  for (const m of words) {
    const w = m[0].toLowerCase()
    if (!DEDUPE_MODIFIERS.has(w)) continue
    if (seen.has(w)) {
      const between = out.slice(seen.get(w), m.index)
      if (!/[.;]/.test(between)) dropSpans.push([m.index, m.index + m[0].length])
    } else seen.set(w, m.index)
  }
  if (!dropSpans.length) return out
  for (const [a, b] of dropSpans.reverse()) {
    out = `${out.slice(0, a)}${out.slice(b)}`.replace(/\s{2,}/g, ' ')
      .replace(/\s+([,.;])/g, '$1')
  }
  changes.push(`repeated word dedupe: "${String(text).slice(0, 70)}..." -> removed a repeated content word (keyword/tool names kept)`)
  return out
}
export function dedupeResumeRepeatedWords(resume, changes = []) {
  for (const holder of [...(resume.experiences || []), ...(resume.projects || [])]) {
    holder.bullets = (holder.bullets || []).map((b) =>
      setTxt(b, dedupeRepeatedWords(txt(b), changes)))
  }
}

// Summary years + standout result (Claude Sanjana retest 7/10,
// summary 6: keyword-heavy, no years, no standout result —
// 'mid-level' being removed and the joined-metric clause falling made both disappear).
// Years from reality-counting (union months, overlap
// not double-counted; a degree-overlap role counted in full). Standout =
// the candidate's own strongest existing outcome, with employer
// attribution (not making an older result look recent);
// if a metric is already in the summary, add nothing. Keyword
// density kept — it is appended, not replaced. Accuracy%
// does not become a standout (risky without a measure; it is in prep verify).
export function ensureSummaryYearsAndStandout(resume, changes = []) {
  let summary = String(resume.summary || '').trim()
  if (!summary) return summary
  const profile = buildCandidateProfile(resume)
  if (!/\b\d+(?:\.\d+)?\s*\+?\s*(?:years?|yrs?)\b/i.test(summary) &&
      profile.totalMonths >= 12) {
    const years = Math.floor(profile.totalMonths / 12)
    let withYears = summary.replace(
      /^([^.;]{3,60}?)\s+(focused on|delivering|with experience|specializing|building)\b/i,
      `$1 with ${years}+ years of experience $2`)
    if (withYears === summary) {
      // 'Data Analyst in supply-chain analytics at PwC, with
      // earlier...' shape: insert the years after the first clause.
      withYears = summary.replace(/^([^.;]{3,70}?)(,|\.)\s/,
        `$1 with ${years}+ years of experience$2 `)
    }
    if (withYears !== summary) {
      changes.push(`summary years: added ${years}+ years from date-maths (${profile.totalMonths} union months, overlap not double-counted; years were missing in the summary)`)
      summary = withYears.replace(/years of experience, with earlier/i,
        'years of experience; earlier')
    }
  }
  if (!SUMMARY_METRIC_RE.test(summary)) {
    let best = null
    for (const exp of resume.experiences || []) {
      for (const b of exp.bullets || []) {
        const t = txt(b)
        const pct = t.match(/(\d+(?:\.\d+)?)%/)
        const dollar = t.match(/\$[\d,.]+[MK]?\+?/i)
        const time = t.match(/\b\d+\+?\s*(?:hours?|days?)\b/i)
        if (!pct && !dollar && !time) continue
        if (pct && /accuracy/i.test(t) && !dollar) continue
        if (/\d+\+/.test(t) && !pct && !dollar) continue // suggested floor, not a standout
        const score = (dollar ? 100 : 0) + (pct ? Math.min(Number(pct[1]), 60) : 0) +
          (isCurrent(exp) ? 10 : 0)
        if (!best || score > best.score) best = { exp, t, score }
      }
    }
    if (best) {
      const employer = employerShortName(best.exp.company)
      let clause = best.t.replace(/[.;]\s*$/, '')
      // Employer attribution: whichever role the result belongs to, that name;
      // not stuck into the summary as recent proof.
      if (employer && !new RegExp(employer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(clause)) {
        // 'Automated recurring Excel reports ... at Optum,
        // reducing...' — employer after the object, before the result clause.
        // Right after the verb it reads awkward.
        clause = clause.includes(',')
          ? clause.replace(',', ` at ${employer},`)
          : `${clause} at ${employer}`
      }
      const sentence = clause.charAt(0).toUpperCase() + clause.slice(1) + '.'
      const tail = summary.match(/\s+(Currently (?:learning|exploring|studying)\b[^.]*\.)\s*$/i)
      summary = tail
        ? `${summary.slice(0, tail.index).trim()} ${sentence} ${tail[1].trim()}`
        : `${summary.replace(/\s+$/, '')} ${sentence}`
      changes.push(`summary standout result: added the candidate's own existing outcome with employer attribution ("${sentence.slice(0, 90)}..."; keyword density kept, invent nothing)`)
    }
  }
  return summary
}


// ---- Five-critic pipeline improvements (23 Dec 2026 IST) ----
// Accepted general rules only. Rejected and NOT implemented:
// core-skills strip under summary (density/section risk, defer),
// summary 40-55 word cap (USP density), diluter ban removing an
// honest learning tail, Sahil years floor (74 months incl.
// intern/degree overlap = 6.2y, "6 years" is correct), page-fill
// spacing. Bolding WHY untouched; no skills-trim / one-page /
// intern-label / metric-cut anywhere in this block.

// (2) Summary grammar gate: double gerund + repeated conjunction
// chains. "Experience automating building Power BI dashboards"
// (Sanjana) and "across health insurance and medical claims and
// clinical operations" are blocked/fixed generally. Coverage
// guard: a JD-demanded gerund is kept with "and", never dropped.
const GERUND_VERBS = new Set(('automating building developing creating designing delivering driving improving enhancing streamlining optimizing leveraging utilizing supporting helping working managing leading coordinating translating analyzing analysing reporting tracking monitoring validating preparing documenting implementing integrating migrating consolidating generating producing handling processing forecasting modeling modelling testing reviewing maintaining ensuring providing reducing increasing cutting saving identifying defining capturing mapping examining investigating streamlining').split(' '))
const GENERIC_GERUNDS = new Set(('automating streamlining optimizing improving enhancing leveraging utilizing driving delivering supporting helping working').split(' '))
const GERUND_KEEP_FIRST = new Set(['including', 'following', 'regarding', 'concerning'])
export function fixSummaryGrammar(s, changes = [], jdDemandedSkills = []) {
  // Round77: array summary String() coercion se asal summary fake tha.
  let out = typeof s === 'string' ? s : ''
  const demanded = (Array.isArray(jdDemandedSkills) ? jdDemandedSkills : []).filter((x) => typeof x === 'string').map((x) => x.toLowerCase())
  // Dangling conjunction (pre-final break-test B): the writer gave
  // 'Skilled in SQL, and, Python.' in the summary; bullet cleanup did not run on the summary
  // at all — it printed as it was on all four.
  const danglingBefore = out
  out = out.replace(/,\s*\*{0,2}and\*{0,2}\s*,/gi, ' and')
    .replace(/\band\s+,/gi, 'and').replace(/,\s*,/g, ',')
    .replace(/\s{2,}/g, ' ')
  if (out !== danglingBefore) {
    changes.push('summary grammar gate: cleaned the dangling and-comma (writer grammar, keyword kept)')
  }
  out = out.replace(/\b([a-z]+ing)\s+([a-z]+ing)\b/gi, (m, g1, g2) => {
    const a = g1.toLowerCase(), b = g2.toLowerCase()
    if (!GERUND_VERBS.has(a) || !GERUND_VERBS.has(b)) return m
    if (GERUND_KEEP_FIRST.has(a)) return m
    const stem = a.replace(/ing$/, '')
    if (demanded.some((d) => d.includes(stem) || d.includes(a) ||
        stem.startsWith(d.replace(/(ion|ing|e)$/, '')))) {
      changes.push(`summary grammar gate: double gerund "${m}" -> "${g1} and ${g2}" (JD-demanded word kept)`)
      return `${g1} and ${g2}`
    }
    if (GENERIC_GERUNDS.has(a)) {
      changes.push(`summary grammar gate: double gerund "${m}" -> "${g2}" (generic process gerund removed, concrete work kept)`)
      return g2
    }
    changes.push(`summary grammar gate: double gerund "${m}" -> "${g1} and ${g2}"`)
    return `${g1} and ${g2}`
  })
  // ", and X, and Y" -> ", X, and Y"
  out = out.replace(/,\s+and\s+([^,.;]{2,40}?),\s+and\s+/gi, (m, x) => {
    changes.push(`summary grammar gate: repeated conjunction chain cleaned ("${m.trim()}")`)
    return `, ${x.trim()}, and `
  })
  // "A and B and C" noun list -> "A, B, and C". Segments 1-3
  // words, no verb/digit/preposition inside, so that a verb clause
  // or a long phrase like "reporting analytics across health insurance"
  // does not become a list by mistake.
  const segOk = (seg) => {
    const words = seg.trim().split(/\s+/)
    if (words.length < 1 || words.length > 3) return false
    if (/\d/.test(seg)) return false
    if (words.some((w) => SUMMARY_VERBS.has(w.toLowerCase()) ||
      /(ing|ed)$/i.test(w) ||
      /^(across|in|for|with|through|via|using|including|covering|to|of|on|at|by)$/i.test(w))) return false
    return true
  }
  // Anchored pass: the list starts after a preposition/comma/colon
  // starts ("across health insurance and medical claims and
  // clinical operations", "in SQL and Python and Power BI").
  // Without an anchor, the regex caught a long first segment
  // ("KPIs across health insurance") and the actual list was missed.
  const segPat = '[A-Za-z][A-Za-z/-]*(?: [A-Za-z][A-Za-z/-]*){0,2}'
  out = out.replace(
    new RegExp(`(?<=\\b(?:across|in|for|with|covering|including|on|at)\\s|,\\s|:\\s)(${segPat}) and (${segPat}) and (${segPat})(?=[.;]|,)`, 'g'),
    (m, a, b, c) => {
      if (!segOk(a) || !segOk(b) || !segOk(c)) return m
      changes.push(`summary grammar gate: repeated conjunction chain "${m}" -> "${a}, ${b}, and ${c}"`)
      return `${a}, ${b}, and ${c}`
    })
  out = out.replace(/\band\s+and\b/gi, 'and')
  return out.replace(/\s{2,}/g, ' ').replace(/\s+([.;,])/g, '$1')
}

// (3) Headline canonical exact term: the exact name of a proved fuller tool
// in the headline ("Spring" -> "Spring Boot" when Spring Boot is proved in a bullet/wall;
// Spring MVC/Security are separate tools;
// do not touch them). Canonical casing also exact. Invent nothing:
// if the full term is not proved, the segment stays as it was.
const CANONICAL_PARTIAL = {
  spring: 'Spring Boot', node: 'Node.js', next: 'Next.js',
  express: 'Express.js', power: 'Power BI', rest: 'REST APIs',
  ci: 'CI/CD', nest: 'Nest.js', vue: 'Vue.js', angular: 'Angular',
}
const CANONICAL_CASE = {
  'spring boot': 'Spring Boot', 'spring mvc': 'Spring MVC',
  'spring security': 'Spring Security', 'node.js': 'Node.js',
  'next.js': 'Next.js', 'express.js': 'Express.js',
  'react.js': 'React.js', 'power bi': 'Power BI', sql: 'SQL',
  aws: 'AWS', gcp: 'GCP', etl: 'ETL', elt: 'ELT', uat: 'UAT',
  brd: 'BRD', frd: 'FRD', hipaa: 'HIPAA', hedis: 'HEDIS',
  dbt: 'dbt', snowflake: 'Snowflake', tableau: 'Tableau',
  python: 'Python', java: 'Java', typescript: 'TypeScript',
  javascript: 'JavaScript', kubernetes: 'Kubernetes',
  docker: 'Docker', azure: 'Azure', jira: 'JIRA',
  confluence: 'Confluence', salesforce: 'Salesforce',
  excel: 'Excel', dax: 'DAX', hl7: 'HL7', fhir: 'FHIR',
  medicaid: 'Medicaid', medicare: 'Medicare', react: 'React',
  angular: 'Angular', mongodb: 'MongoDB', postgresql: 'PostgreSQL',
  mysql: 'MySQL', redis: 'Redis', kafka: 'Kafka', graphql: 'GraphQL',
  'rest apis': 'REST APIs', 'ci/cd': 'CI/CD', rag: 'RAG',
  'machine learning': 'Machine Learning',
}
export function canonicalHeadlineSegment(seg, provedText) {
  const low = String(seg || '').trim().toLowerCase()
  const proved = String(provedText || '').toLowerCase()
  const has = (term) => new RegExp(
    `(?<![A-Za-z])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`, 'i').test(proved)
  if (CANONICAL_PARTIAL[low] && low !== CANONICAL_PARTIAL[low].toLowerCase() &&
      has(CANONICAL_PARTIAL[low])) return CANONICAL_PARTIAL[low]
  if (CANONICAL_CASE[low]) return CANONICAL_CASE[low]
  return seg
}
export function canonicalConsistency(resume) {
  // headline/summary/bullet/wall exact-string consistency for
  // proved tools: if a headline segment is partial and a fuller term
  // is proved, an issue; if the canonical term has the wrong case in summary/bullet/wall,
  // an issue. A distinct sub-tool (Spring MVC)
  // is not an issue.
  const issues = []
  const bulletText = summaryBulletProof(resume)
  const wall = (resume.skills || []).map((sk) =>
    typeof sk === 'string' ? sk : sk.name).filter(Boolean).join(' | ')
  const proved = `${bulletText} | ${wall} | ${resume.summary || ''}`
  for (const seg of (resume.headline || '').split('|').map((x) => x.trim()).slice(1)) {
    const canon = canonicalHeadlineSegment(seg, proved)
    if (canon !== seg) issues.push(`headline "${seg}" is not the canonical exact term "${canon}"`)
  }
  return issues
}
function canonicalizeHeadline(resume, changes) {
  const bulletText = summaryBulletProof(resume)
  const wall = (resume.skills || []).map((sk) =>
    typeof sk === 'string' ? sk : sk.name).filter(Boolean).join(' | ')
  const proved = `${bulletText} | ${wall} | ${resume.summary || ''}`
  const fix = (headline) => {
    if (!headline || !headline.includes('|')) return headline
    return headline.split('|').map((seg, i) =>
      i === 0 ? seg.trim() : canonicalHeadlineSegment(seg.trim(), proved)).join(' | ')
  }
  const before = resume.headline
  resume.headline = fix(resume.headline)
  if (resume.candidate) resume.candidate.headline = fix(resume.candidate.headline)
  if (Array.isArray(resume.header)) {
    resume.header = resume.header.map((line) =>
      (typeof line === 'string' && line.includes('|') && !line.includes('@'))
        ? fix(line) : line)
  }
  if (before && resume.headline !== before) {
    changes.push(`headline canonical exact term: "${before}" -> "${resume.headline}" (proved fuller term, coverage kept)`)
  }
}

// (4) Alias expansion in skills wall, first occurrence only:
// add the full form with a claimed acronym — the match surface grows;
// nothing falls. If the expansion is already in the resume,
// do not repeat it. Page overflow guard: at most 6 expansions,
// total added chars within the cap; a headline/summary
// acronym first (that is what the recruiter reads first).
export const SKILL_ALIAS_EXPANSIONS = [
  ['UAT', 'User Acceptance Testing'],
  ['BRD', 'Business Requirements Document'],
  ['FRD', 'Functional Requirements Document'],
  ['RTM', 'Requirements Traceability Matrix'],
  ['SRS', 'Software Requirements Specification'],
  ['HIPAA', 'Health Insurance Portability and Accountability Act'],
  ['HEDIS', 'Healthcare Effectiveness Data and Information Set'],
  ['PMPM', 'Per Member Per Month'],
  ['PHI', 'Protected Health Information'],
  ['DRG', 'Diagnosis-Related Groups'],
  ['RAG', 'Retrieval-Augmented Generation'],
  ['RBAC', 'Role-Based Access Control'],
  ['JWT', 'JSON Web Tokens'],
  ['TDD', 'Test-Driven Development'],
  ['SDLC', 'Software Development Life Cycle'],
  ['CI/CD', 'Continuous Integration and Continuous Delivery'],
  ['ETL', 'Extract Transform Load'],
  ['ELT', 'Extract Load Transform'],
  ['EDA', 'Exploratory Data Analysis'],
  ['ERP', 'Enterprise Resource Planning'],
  ['CRM', 'Customer Relationship Management'],
  ['SLA', 'Service Level Agreement'],
  ['KPI', 'Key Performance Indicator'],
  ['AWS', 'Amazon Web Services'],
  ['GCP', 'Google Cloud Platform'],
]
const ALIAS_MAX_EXPANSIONS = 6
const ALIAS_MAX_ADDED_CHARS = 280
function expandSkillAliases(resume, changes) {
  const skills = resume.skills || []
  if (!skills.length) return
  const nameOf = (sk) => (typeof sk === 'string' ? sk : sk?.name || '')
  const resumeText = [
    resume.summary || '', resume.headline || '',
    summaryBulletProof(resume),
    skills.map(nameOf).join(' | '),
  ].join(' ').toLowerCase()
  const headlineSummary = `${resume.headline || ''} ${resume.summary || ''}`
  const ranked = [...SKILL_ALIAS_EXPANSIONS].sort((a, b) => {
    const pa = new RegExp(`(?<![A-Za-z])${a[0].replace('/', '\\/')}(?![A-Za-z])`).test(headlineSummary) ? 0 : 1
    const pb = new RegExp(`(?<![A-Za-z])${b[0].replace('/', '\\/')}(?![A-Za-z])`).test(headlineSummary) ? 0 : 1
    return pa - pb
  })
  let expansions = 0, addedChars = 0
  const done = new Set()
  for (const [acro, full] of ranked) {
    if (expansions >= ALIAS_MAX_EXPANSIONS || addedChars >= ALIAS_MAX_ADDED_CHARS) break
    if (resumeText.includes(full.toLowerCase())) continue
    const idx = skills.findIndex((sk) => {
      const name = nameOf(sk).trim()
      if (done.has(name.toLowerCase())) return false
      if (name.includes('(')) return false // already has an expansion/detail
      // Bare acronym or slash pair (ETL/ELT) first occurrence.
      return name === acro || name.split('/').map((x) => x.trim()).includes(acro)
    })
    if (idx < 0) continue
    const name = nameOf(skills[idx]).trim()
    let expanded
    if (name === acro) {
      expanded = `${acro} (${full})`
    } else {
      // Slash pair: expand both parts together, only once.
      const parts = name.split('/').map((x) => x.trim())
      const fulls = parts.map((p) => {
        const hit = SKILL_ALIAS_EXPANSIONS.find(([a]) => a === p)
        return hit ? hit[1] : null
      })
      if (fulls.some((f) => !f)) continue
      expanded = `${name} (${fulls.join(' / ')})`
      parts.forEach((p) => done.add(p.toLowerCase()))
    }
    if (addedChars + (expanded.length - name.length) > ALIAS_MAX_ADDED_CHARS) continue
    skills[idx] = typeof skills[idx] === 'string'
      ? expanded : { ...skills[idx], name: expanded }
    done.add(name.toLowerCase())
    expansions++; addedChars += expanded.length - name.length
    changes.push(`skills wall alias expansion (first occurrence): "${name}" -> "${expanded}" (match surface added, nothing removed)`)
  }
  resume.skills = skills
}

// (5) Contact/date normalization: one phone format, lowercase
// email, one date separator. The renderer also enforces it
// (pythonDocxGenerator); this is JSON-level cleanup so every
// surface (header/contact/candidate) looks the same.
const MONTH_ABBR = { january: 'Jan', february: 'Feb', march: 'Mar',
  april: 'Apr', may: 'May', june: 'Jun', july: 'Jul', august: 'Aug',
  september: 'Sep', sept: 'Sep', october: 'Oct', november: 'Nov',
  december: 'Dec', jan: 'Jan', feb: 'Feb', mar: 'Mar', apr: 'Apr',
  jun: 'Jun', jul: 'Jul', aug: 'Aug', sep: 'Sep', oct: 'Oct',
  nov: 'Nov', dec: 'Dec' }
export function normalizeDateRange(value) {
  let s = (typeof value === 'string' ? value : '').trim() // Round56: array date asal fake
  if (!s) return s
  // MM/YYYY -> Mon YYYY
  s = s.replace(/\b(0?[1-9]|1[0-2])\/(\d{4})\b/g, (m, mm, yyyy) =>
    `${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Number(mm) - 1]} ${yyyy}`)
  // Full month -> Mon
  s = s.replace(/\b(January|February|March|April|June|July|August|September|Sept|October|November|December)\.?\s+(\d{4})\b/gi,
    (m, mon, yyyy) => `${MONTH_ABBR[mon.toLowerCase()]} ${yyyy}`)
  s = s.replace(/\b(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\.?\s+(\d{4})\b/g,
    (m, mon, yyyy) => `${MONTH_ABBR[mon.toLowerCase()]} ${yyyy}`)
  // One separator: " - " (en/em dash, "to", no-space hyphen)
  s = s.replace(/\s*(?:–|—)\s*/g, ' - ')
  s = s.replace(/(\d{4}|Present|Current)\s+to\s+(?=[A-Za-z]{3,9}\s+\d{4}|Present|Current|\d{4})/gi, '$1 - ')
  s = s.replace(/(\d{4})-([A-Za-z]{3,9}\s+\d{4}|Present)/g, '$1 - $2')
  s = s.replace(/\bpresent\b/gi, 'Present').replace(/\bcurrent\b/gi, 'Present')
  return s.replace(/\s{2,}/g, ' ').trim()
}
export function formatPhone(raw, location = '') {
  const s = (typeof raw === 'string' ? raw : '').trim() // Round56: array phone asal fake
  if (!s) return s
  const ext = s.match(/(?:ext\.?|x)\s*(\d{1,6})\s*$/i)
  const extSuffix = ext ? ` x${ext[1]}` : ''
  const digits = (ext ? s.slice(0, ext.index) : s).replace(/\D/g, '')
  const usLocation = /\b(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|USA|United States)\b/.test(String(location || ''))
  if (digits.length === 11 && digits.startsWith('1')) {
    return `+1 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}${extSuffix}`
  }
  if (digits.length === 10 && (s.startsWith('+1') || usLocation || /^\(/.test(s))) {
    return `+1 (${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}${extSuffix}`
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}${extSuffix}`
  }
  if (digits.length === 10) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}${extSuffix}`
  return s // if not understood, as it is; do not invent
}
export function asciiNormalizeUri(value) {
  return (typeof value === 'string' ? value : '') // Round56: array URI asal link fake
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\s+/g, '')
    .trim()
}
export function normalizeContactAndDates(resume, changes = []) {
  const contactOf = (obj) => (obj && typeof obj === 'object' ? obj : null)
  const contacts = [contactOf(resume.candidate?.contact), contactOf(resume.contact)].filter(Boolean)
  // Contact vs header clash (pre-final break-test B): the writer made
  // contact.linkedin 'wrong-person-xyz' and the email domain 'gmial.com',
  // while the header line had the correct slug/email — still the wrong
  // URI printed because the renderer lets contact win. The rule
  // is general: if two sources differ, the slug/email matching the candidate's name
  // will win; in email, a well-known domain typo
  // (like gmial/gamil/hotmial) will lose; if equal, contact
  // stays as it was (it could be a new link). If there is only one source, nothing
  // is invented — that is a named limit, prep verify work.
  {
    const headerText = Array.isArray(resume.header)
      ? resume.header.filter((l) => typeof l === 'string').join(' | ') : ''
    const headerEmail = (headerText.match(/[\w.+-]+@[\w-]+\.[\w.]+/) || [])[0] || ''
    const headerLinkedin = (headerText.match(/linkedin\.com\/in\/[^\s|]+/i) || [])[0] || ''
    const nameTokens = String(resume.candidate?.name || resume.name || '')
      .toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 3)
    const nameScore = (v) => {
      const low = String(v || '').toLowerCase().replace(/[^a-z]/g, '')
      return nameTokens.some((t) => low.includes(t)) ? 2 : 0
    }
    const TYPO_DOMAIN = /@(gmial|gamil|gmai|gmail\.co|hotmial|hotmal|yahooo|outlok|iclod)\./i
    const emailScore = (v) => nameScore(String(v).split('@')[0]) +
      (TYPO_DOMAIN.test(String(v)) ? 0 : 1)
    const reconcile = (field, headerValue, scoreFn) => {
      if (!headerValue) return
      for (const c of contacts) {
        const cur = c[field]
        if (!cur || String(cur).toLowerCase().replace(/\/$/, '') ===
            headerValue.toLowerCase().replace(/\/$/, '')) continue
        if (scoreFn(headerValue) > scoreFn(cur)) {
          const msg = `contact reconciliation: writer ${field} "${cur}" changed to the header's correct "${headerValue}" (name/domain proof in the header's favour; saved from printing a wrong URI)`
          if (!changes.includes(msg)) changes.push(msg)
          c[field] = headerValue
        }
      }
      for (const holder of [resume.candidate, resume]) {
        if (holder && typeof holder === 'object' && holder[field] &&
            String(holder[field]).toLowerCase().replace(/\/$/, '') !==
              headerValue.toLowerCase().replace(/\/$/, '') &&
            scoreFn(headerValue) > scoreFn(holder[field])) {
          holder[field] = headerValue
        }
      }
    }
    reconcile('linkedin', headerLinkedin, nameScore)
    reconcile('email', headerEmail, emailScore)
  }
  const location = contacts.map((c) => c.location).find(Boolean) ||
    resume.candidate?.location || resume.location || ''
  const normEmail = (v) => String(v || '').trim().toLowerCase()
  const normLink = (v) => asciiNormalizeUri(v)
    .replace(/^https?:\/\/(?:www\.)?/i, '').replace(/\/$/, '')
  for (const c of contacts) {
    if (c.email && normEmail(c.email) !== c.email) {
      const msg = `contact normalization: email lowercase ("${c.email}" -> "${normEmail(c.email)}")`
      if (!changes.includes(msg)) changes.push(msg)
      c.email = normEmail(c.email)
    }
    if (c.phone && formatPhone(c.phone, c.location || location) !== c.phone) {
      const msg = `contact normalization: phone in one format ("${c.phone}" -> "${formatPhone(c.phone, c.location || location)}")`
      if (!changes.includes(msg)) changes.push(msg)
      c.phone = formatPhone(c.phone, c.location || location)
    }
    for (const k of ['linkedin', 'github', 'portfolio', 'website']) {
      if (c[k] && normLink(c[k]) !== c[k]) c[k] = normLink(c[k])
    }
  }
  for (const holder of [resume.candidate, resume]) {
    if (!holder || typeof holder !== 'object') continue
    if (holder.email) holder.email = normEmail(holder.email)
    if (holder.phone) holder.phone = formatPhone(holder.phone, location)
    if (holder.linkedin) holder.linkedin = normLink(holder.linkedin)
  }
  if (Array.isArray(resume.header)) {
    resume.header = resume.header.map((line) => {
      if (typeof line !== 'string') return line
      let out = line.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, (m) => m.toLowerCase())
      out = out.replace(/\+?1?[\s.-]?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g,
        (m) => formatPhone(m, location))
      out = out.replace(/(linkedin\.com\/in\/[^\s|]+|github\.com\/[^\s|]+)/gi,
        (m) => normLink(m))
      return out
    })
  }
  for (const sec of ['experiences', 'education', 'projects']) {
    for (const item of resume[sec] || []) {
      for (const k of ['dates', 'duration', 'startDate', 'endDate']) {
        if (item[k] && normalizeDateRange(item[k]) !== item[k]) {
          changes.push(`date normalization (${sec}): "${item[k]}" -> "${normalizeDateRange(item[k])}" (one separator/format)`)
          item[k] = normalizeDateRange(item[k])
        }
      }
    }
  }
  return resume
}

// (1) Link-annotation gate (JSON level; the renderer also applies a gate at PDF annotation
// level): every contact email/LinkedIn
// should be clickable, URI ASCII-normalized, URI slug ==
// display slug. A bare "LinkedIn" label without a URL is flagged
// — a URL is not invented.
export function validateContactLinks(resumeIn) {
  const issues = []
  // Round56: email/linkedin array par toLowerCase crash, array link asal fake.
  const resume = resumeIn && typeof resumeIn === 'object' && !Array.isArray(resumeIn) ? resumeIn : {}
  const plain56 = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
  const c = plain56(resume.candidate?.contact || resume.contact)
  const cand = plain56(resume.candidate)
  const s56 = (v) => (typeof v === 'string' ? v : '')
  const email = s56(c.email) || s56(cand.email) || s56(resume.email)
  const linkedin = s56(c.linkedin) || s56(cand.linkedin) || s56(resume.linkedin)
  if (email) {
    if (email !== email.toLowerCase()) issues.push(`email not lowercase: ${email}`)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) issues.push(`email shape wrong: ${email}`)
  }
  if (linkedin) {
    const uri = asciiNormalizeUri(linkedin)
    if (/[^\x00-\x7F]/.test(linkedin)) issues.push(`LinkedIn URI not ASCII (a character like a non-breaking hyphen): ${linkedin}`)
    const slug = uri.match(/linkedin\.com\/in\/([^/?#]+)/i)?.[1]
    if (/^linkedin$/i.test(uri.trim())) {
      issues.push('LinkedIn is only a bare label, no URL — a clickable annotation simply cannot be made (a URL will not be invented; ask the candidate)')
    } else if (!slug) {
      issues.push(`LinkedIn slug not found: ${linkedin}`)
    } else {
      const display = uri.replace(/^https?:\/\/(?:www\.)?/i, '').replace(/\/$/, '')
      const displaySlug = display.match(/linkedin\.com\/in\/([^/?#]+)/i)?.[1]
      if (displaySlug !== slug) issues.push(`URI slug "${slug}" != display slug "${displaySlug}"`)
    }
  }
  return { ok: issues.length === 0, issues }
}

// (6) Summary quantified-proof slot: if there is no metric/scope
// proof in the summary and the strongest recent (current role) bullet has a
// metric/scope, one proof sentence into the summary — the hedge
// (estimated/contributing/helping/approximately) exactly as it was,
// never upgraded. If there is no metric in the current role,
// verified scope only (current bullet acronyms/standards that
// are not in the summary); an older role's metric is not stuck in as recent proof,
// nothing is invented.
const SUMMARY_METRIC_RE = /\$[\d,.]+[MK]?\+?|\d+(?:\.\d+)?\s*%|\b\d[\d,]*\+?\s+(?:users|employees|customers|members|patients|records|rows|pages|SKUs|orders|claims|reports|dashboards|hours|teams|clients|releases|scenarios|defects|warehouses|stores)\b/i
const SCOPE_TERMS = ['PMPM', 'HEDIS', 'HIPAA', 'PHI', 'ICD-10', 'CPT/HCPCS',
  'DRG', 'WCAG 2.1 AA', 'Section 508', 'EDI X12 837/835', 'HL7', 'FHIR',
  'Medicaid', 'Medicare', 'Star Ratings', 'Risk Adjustment']
function proofSentenceFromBullet(text) {
  const clean = String(text || '').replace(/\[[^\]]*\]/g, '').trim().replace(/\.$/, '')
  const segments = clean.split(/;\s+|,\s+/)
  const kept = segments.filter((seg, i) =>
    i === 0 || SUMMARY_METRIC_RE.test(seg) ||
    /\b(estimated|contributing|helping|approximately|about)\b[^,;]*\d/i.test(seg))
  let sentence = kept.join(', ')
  // If the first segment is long after the scale noun, cut it there
  // ("50+ legacy JSP pages in HR Connect and Flagscape with...")
  // — the named system/tool stays kept in the bullet.
  sentence = sentence.replace(
    /^(.{20,}?\b\d[\d,]*\+?\s+(?:[\w-]+\s+){0,2}?(?:pages|users|employees|records|SKUs|orders|claims|reports|dashboards|hours|clients|releases|scenarios|defects))\s+(?:in|with|using|for|across)\s+[^,;]+?(?=,|$)/i,
    '$1')
  // Leading base verb -> third person (summary voice).
  sentence = sentence.replace(/^([A-Z][a-z]+)\b/, (m, verb) => {
    const known = VERB_PAIRS.some(([pres]) => pres === verb) ||
      SUMMARY_VERBS.has(verb.toLowerCase() + 's') ||
      /^(remediate|coordinate|translate|investigate|examine|standardize|streamline|consolidate|automate|validate|reconcile|document|prepare|maintain|support|review|analyze|develop|design|build|create|implement|integrate|optimize|secure|lead|manage|deliver|drive|reduce|improve|increase|cut|save|identify|define|capture|map|query|compare|forecast|model|write|test|trace|gather|partner|collaborate|use|perform|follow|refine|ship|redesign|employ|apply|resolve|extract|transform|monitor|track|clean|check|launch|present|mentor|help|work|add|catch|decompose|containerize|shorten|lower|raise|boost|own|run|flag|explore|train)$/i.test(verb)
    if (!known) return m
    if (/[^aeiou]y$/i.test(verb)) return verb.slice(0, -1) + 'ies'
    if (/(s|x|z|ch|sh)$/i.test(verb)) return verb + 'es'
    return verb + 's'
  })
  // Secondary parallel verb also in summary voice (third person):
  // "Improves forecast accuracy by 22% and cut excess inventory"
  // -> "and cuts" (Groq live proof-slot tense mismatch).
  sentence = sentence.replace(/\band (cut|reduce|improve|increase|lower|raise|boost|shorten|save|drive|deliver|support|maintain|automate|build|create|design|develop|lead|manage|own|run|track|validate|identify|define|capture|map|query|compare|forecast|model|write|test|trace|gather|partner|collaborate|use|perform|follow|refine|ship|redesign|employ|apply|resolve|extract|transform|monitor|clean|check|launch|present|mentor|help|work|add|catch|decompose|containerize|train|explore|flag|replace|version|combine|analyze|document|gather|consolidate|streamline|implement|optimize|secure|remediate|integrate|coordinate|translate|investigate|examine|standardize|prepare|review|execute|script|segment|migrate)\b/gi,
    (m, v) => {
      const low = v.toLowerCase()
      const third = /[^aeiou]y$/i.test(low) ? low.slice(0, -1) + 'ies'
        : /(s|x|z|ch|sh)$/i.test(low) ? low + 'es' : low + 's'
      return `and ${third}`
    })
  return sentence.charAt(0).toUpperCase() + sentence.slice(1) + '.'
}
export function addSummaryProofSlot(resume, changes = []) {
  const summary = String(resume.summary || '').trim()
  if (!summary) return summary
  if (SUMMARY_METRIC_RE.test(summary)) return summary
  if (/current scope includes/i.test(summary)) {
    return summary.replace(/\.?\s*Current scope includes\s+([^.]+)\.\s*$/i, ', covering $1.')
  }
  const exps = resume.experiences || []
  const cur = exps.find(isCurrent) || exps[0]
  if (!cur) return summary
  const bullets = (cur.bullets || []).map(txt).filter(Boolean)
  if (!bullets.length) return summary
  // Strongest recent bullet (after ordering, the first itself is the strongest;
  // choose again by strength here so the gate
  // does not depend on order).
  const ranked = bullets.map((b, i) => ({ b, i, ...bulletStrength(b) }))
    .sort((a, b2) => b2.tier - a.tier || b2.score - a.score || a.i - b2.i)
  const strongest = ranked[0]
  let proof = null
  if (strongest && strongest.tier >= 2 && SUMMARY_METRIC_RE.test(strongest.b)) {
    proof = proofSentenceFromBullet(strongest.b)
    changes.push(`summary quantified-proof slot: there was no metric in the summary; added the strongest recent bullet's proof ("${proof.slice(0, 90)}..."; hedge as it was; an older metric was not made recent)`)
  } else {
    const curText = bullets.join(' ')
    const scopeTerms = SCOPE_TERMS.filter((term) =>
      new RegExp(`(?<![A-Za-z])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`, 'i').test(curText) &&
      !new RegExp(`(?<![A-Za-z])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`, 'i').test(summary))
      .slice(0, 3)
    if (!scopeTerms.length) return summary
    const labelled = scopeTerms.map((term) =>
      term === 'HEDIS' && /HEDIS quality measures/i.test(curText)
        ? 'HEDIS quality measures' : term)
    const joined = labelled.length === 1 ? labelled[0]
      : labelled.length === 2 ? labelled.join(' and ')
      : labelled.slice(0, -1).join(', ') + ', and ' + labelled[labelled.length - 1]
    proof = `covering ${joined}`
    changes.push(`summary quantified-proof slot: no metric in the current role; added verified scope ("${proof}"; an older role's metric was not made recent proof; invent nothing)`)
  }
  // Scope proof enters as a clause in the summary's last sentence
  // ('Current scope includes...HIPAA' as a separate tail was awkward —
  // Claude catch). Metric proof keeps its own sentence.
  if (proof.startsWith('covering ')) {
    const tailM = summary.match(/\s+(Currently (?:learning|exploring|studying)\b[^.]*\.)\s*$/i)
    const core = tailM ? summary.slice(0, tailM.index).trim() : summary.trim()
    const merged = `${core.replace(/\.?\s*$/, '')}, ${proof}.`
    return tailM ? `${merged} ${tailM[1].trim()}` : merged
  }
  // An honest learning tail stays at the very end (the diluter ban
  // is rejected) — proof applies before it.
  const tail = summary.match(/\s+(Currently (?:learning|exploring|studying)\b[^.]*\.)\s*$/i)
  if (tail) {
    return `${summary.slice(0, tail.index).trim()} ${proof} ${tail[1].trim()}`
  }
  return `${summary.replace(/\s+$/, '')} ${proof}`
}

// Claimed-skills merge-back (Groq live break-test, 23 Dec 2026):
// the writer returned only 17 of 59 claimed skills; polish got only
// those 17 — the 'claimed kept' guard saved only what it received;
// the original claimed list never reached polish at all.
// Now the source input's claimed list merges back into the wall in code;
// even if the writer gives thin output, the wall will not be thin,
// for any candidate. Only duplicates and basic
// filler (if not JD-demanded) fall. Proof gap to prep verify.
export function mergeClaimedSkills(resume, claimedSkills, changes = [], jdDemandedSkills = []) {
  if (!Array.isArray(claimedSkills) || !claimedSkills.length) return 0
  const demanded = new Set(jdDemandedSkills.map((x) => String(x).toLowerCase()))
  resume.skills = resume.skills || []
  const bareName = (n) => String(n || '').toLowerCase().replace(/\s*\(.*\)$/, '').trim()
  const wall = new Set(resume.skills.map((sk) =>
    bareName(typeof sk === 'string' ? sk : sk.name)))
  let added = 0
  for (const entry of claimedSkills) {
    const name = (typeof entry === 'string' ? entry : entry?.name || '').trim()
    if (!name || wall.has(bareName(name))) continue
    if (BASIC_SKILLS.includes(name) && !demanded.has(name.toLowerCase())) continue
    resume.skills.push({ id: `sk_claimed_${added}`,
      name, category: (typeof entry === 'object' && entry.category) || 'Tools & Technologies' })
    wall.add(bareName(name)); added++
  }
  if (added) changes.push(`claimed-skills merge-back: ${added} candidate-claimed skills missing from writer output back into the wall (USP guard, proof gap in prep verify)`)
  return added
}

// JD-demanded merge (Groq live2 coverage 8/10): a demanded skill
// can be missing from both writer/claimed (Process Improvement,
// Statistics were not in the claimed list at all; in N they came from the harness input).
// If there is bullet evidence, back into the wall — without evidence
// it will not be invented; it will go into prep verify.
const JD_EVIDENCE = {
  'process improvement': /automat|streamlin|manual effort|manual reporting|reduc\w+ .*effort/i,
  'statistics': /statistical|regression|t-test|hypothesis/i,
  'inventory management': /inventory/i,
  'demand planning': /demand forecast|forecasting models/i,
}
export function mergeJdDemandedSkills(resume, jdDemandedSkills, changes = [], opts = {}) {
  // UNCONFIRMED JD SKILL GUARD (Team2, 24 Dec 2026): if a JD label
  // came only from the JD, it will not go into the wall — in 66/100
  // candidates an unconfirmed JD skill was entering the wall
  // (the word being found in a bullet was enough). Only
  // QA-confirmed or candidate-claimed skills in the wall; the rest in the prep-verify
  // list (if the candidate confirms, wall + coverage).
  // The candidate's own wall will never be cut — this only
  // stops system-added unconfirmed ones (USP wall up).
  const confirmed = new Set((opts.confirmedSkills || []).map((x) =>
    String(typeof x === 'string' ? x : x?.name || '').toLowerCase()).filter(Boolean))
  const claimed = new Set((opts.claimedSkills || []).map((x) =>
    String(typeof x === 'string' ? x : x?.name || '').toLowerCase()).filter(Boolean))
  const prepVerify = []
  if (!jdDemandedSkills?.length) return { added: 0, prepVerify }
  const bulletText = [
    ...(resume.experiences || []).flatMap((e) => (e.bullets || []).map(txt)),
    ...(resume.projects || []).flatMap((pr) => (pr.bullets || []).map(txt)),
  ].join(' ')
  const bareName = (n) => String(n || '').toLowerCase().replace(/\s*\(.*\)$/, '').trim()
  const wall = new Set((resume.skills || []).map((sk) =>
    bareName(typeof sk === 'string' ? sk : sk.name)))
  let added = 0
  for (const name of jdDemandedSkills) {
    if (wall.has(bareName(name))) continue
    const evidence = JD_EVIDENCE[name.toLowerCase()] ||
      new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
    const backed = confirmed.has(name.toLowerCase()) || claimed.has(name.toLowerCase())
    if (!backed) {
      // JD-only: not the wall, prep-verify. If there is bullet evidence,
      // confirming is easy — ask that in the question.
      prepVerify.push({ kind: 'jd_skill_unconfirmed', skill: name,
        bulletEvidence: evidence.test(bulletText),
        candidateAction: 'confirm-skill-or-leave-out',
        question: evidence.test(bulletText)
          ? `Your bullets mention work related to ${name} and the target JDs ask for it. Confirm you have used ${name} and it will be added to your skills wall with that proof.`
          : `Target JDs ask for ${name}, but your resume does not claim it. Add it only if you have actually used it; otherwise leave it out and prepare the gap for interview.` })
      continue
    }
    if (!evidence.test(bulletText) && !confirmed.has(name.toLowerCase())) continue
    resume.skills = resume.skills || []
    resume.skills.push({ id: `sk_jd_${added}`, name, category: 'Domain & Analytics' })
    wall.add(bareName(name)); added++
  }
  if (added) changes.push(`JD-demanded merge: QA-confirmed/claimed ${added} demanded skills back into the wall (coverage guard, not invented)`)
  if (prepVerify.length) changes.push(`JD-demanded unconfirmed ${prepVerify.length} skills did NOT go into the wall; into prep-verify (wall if confirmed)`)
  return { added, prepVerify }
}


// Duplicate validation/reconciliation bullets in one role (Claude
// catch): two bullets doing the same validation work read padded.
// Merge = keep the stronger (more tools/keywords), drop the weaker
// ONLY if every skill/tool word in it survives elsewhere in the
// resume (coverage guard — USP). Never merge across roles.
export function mergeDuplicateValidationBullets(resume, changes = []) {
  const ACTION = /\b(?:validat\w*|reconcil\w*|profil\w*|data quality)/i
  const OBJECTS = ['records', 'data', 'datasets', 'reporting', 'duplicate', 'inconsistent', 'missing', 'discrepancies', 'validation', 'reconciliation', 'quality', 'definitions']
  const words = (t) => new Set(String(t).toLowerCase().match(/[a-z][a-z0-9+#.-]{2,}/g) || [])
  for (const exp of resume.experiences || []) {
    const bullets = exp.bullets || []
    let best = null
    for (let i = 0; i < bullets.length; i++) {
      for (let j = i + 1; j < bullets.length; j++) {
        const a = txt(bullets[i]); const b = txt(bullets[j])
        if (!ACTION.test(a) || !ACTION.test(b)) continue
        const wa = words(a); const wb = words(b)
        const shared = [...wa].filter((w) => wb.has(w)).length
        const jaccard = shared / Math.max(1, new Set([...wa, ...wb]).size)
        const sharedObject = OBJECTS.filter((w) => wa.has(w) && wb.has(w)).length
        if (jaccard < 0.10 || sharedObject < 2) continue
        if (!best || jaccard > best.jaccard) best = { i, j, jaccard }
      }
    }
    if (!best) continue
    // Textual merge, nothing dropped: stronger bullet first, second
    // clause after a semicolon. Coverage cannot fall by construction.
    const a = txt(bullets[best.i]); const b = txt(bullets[best.j])
    const [first, second] = a.length >= b.length ? [a, b] : [b, a]
    const merged = `${first.replace(/[.;]\s*$/, '')}; ${second.charAt(0).toLowerCase()}${second.slice(1)}`
    exp.bullets = bullets.filter((_, k) => k !== best.j)
      .map((bl, k) => (k === best.i ? setTxt(bl, merged) : bl))
    changes.push(`duplicate validation bullets merged (${exp.company || 'role'}): two validation/reconciliation bullets folded into one, all clauses/keywords kept`)
  }
}

// Country-only role location ('United States' / 'India') says
// nothing and invites the city/Remote question. Never invent a city
// or Remote: drop the country-only label; candidate city/Remote is
// a prep-verify fact. City/state locations stay untouched.
export function dropCountryOnlyLocations(resume, changes = []) {
  for (const exp of resume.experiences || []) {
    if (/^\s*(?:United States|USA|U\.S\.A\.?|India)\s*$/i.test(String(exp.location || ''))) {
      changes.push(`country-only location dropped (${exp.company || 'role'}: "${exp.location}") — city/Remote is candidate fact, prep verify, not invented`)
      exp.location = ''
    }
  }
}


// Pre-existing suggested metrics in writer output can still carry
// the guess-look range form ('roughly 2-3 hours', 'roughly 6-8 bad
// extracts'). Floor form defends better (Claude metric review).
export function floorGuessRanges(resume, changes = []) {
  const fix = (t) => String(t).replace(/\broughly\s+(\d+)\s*-\s*\d+\s+/gi, '$1+ ')
    .replace(/\b(\d+)\s*-\s*\d+\s+(hours?|cases|extracts|patterns|views|reports|checks|workflows|stakeholders|scenarios|questions)\b/gi, '$1+ $2')
  for (const exp of resume.experiences || []) {
    exp.bullets = (exp.bullets || []).map((b) => {
      const t = txt(b); const f = fix(t)
      if (f !== t) changes.push(`guess-range metric floored: "${t.slice(0, 60)}..." -> floor form`)
      return setTxt(b, f)
    })
  }
}

function polishResumeInner(input, { jdDemandedSkills = [], claimedSkills = null, confirmedSkills = null } = {}) {
  const resume = JSON.parse(JSON.stringify(input))
  const changes = []
  resume.skills = (resume.skills || []).filter((sk) => String(typeof sk === 'string' ? sk : sk?.name || '').trim())
  resume.summary = normSpaces(resume.summary || '')
  if (resume.headline) resume.headline = normSpaces(resume.headline)
  mergeClaimedSkills(resume, claimedSkills || input.claimedSkills || null,
    changes, jdDemandedSkills)
  const jdMerge = mergeJdDemandedSkills(resume, jdDemandedSkills, changes, {
    confirmedSkills: confirmedSkills || input.confirmedSkills || [],
    claimedSkills: claimedSkills || input.claimedSkills || resume.skills || [] })
  normalizeContactAndDates(resume, changes)
  resume.summary = polishSummary(resume, changes)
  for (const exp of resume.experiences || []) {
    const roleText = (exp.bullets || []).map(txt).join(' ')
    exp.bullets = (exp.bullets || []).map((b, i) =>
      setTxt(b, polishBullet(txt(b), changes, { current: isCurrent(exp), roleText,
        skillNames: (resume.skills || []).map((sk) => typeof sk === 'string' ? sk : sk.name).filter(Boolean),
        otherText: (exp.bullets || []).filter((_, j) => j !== i).map(txt).join(' ') })))
  }
  floorGuessRanges(resume, changes)
  dedupeResumeRepeatedWords(resume, changes)
  mergeDuplicateValidationBullets(resume, changes)
  dropCountryOnlyLocations(resume, changes)
  for (const proj of resume.projects || []) {
    if (proj.techStack) proj.techStack = proj.techStack
      .split('•').map((x) => x.trim())
      .filter((x) => !BASIC_SKILLS.includes(x)).join(' • ')
    proj.bullets = (proj.bullets || []).map((b) =>
      setTxt(b, polishBullet(txt(b), changes, { current: false })))
  }
  // v17/M skill-proof weave: only a candidate-claimed skill, only that
  // bullet whose work supports it, idempotent.
  const skillNames = (resume.skills || []).map((sk) =>
    typeof sk === 'string' ? sk : sk.name).join(' | ')
  const weave = (re, fn, label) => {
    for (const exp of resume.experiences || []) {
      const idx = (exp.bullets || []).findIndex((b) => re.test(txt(b)))
      if (idx >= 0) {
        exp.bullets[idx] = setTxt(exp.bullets[idx], fn(txt(exp.bullets[idx])))
        changes.push(label)
        return
      }
    }
  }
  if (/\bDAX\b/.test(skillNames)) {
    weave(/^Build Power BI dashboards\b(?! \(DAX\))/,
      (t) => t.replace(/^Build Power BI dashboards\b/, 'Build Power BI dashboards (DAX)'),
      'DAX proof: weave into the Power BI dashboard bullet (candidate-claimed skill)')
  }
  // v18/N: abstract skill phrase NOT front-loaded. An already-applied
  // 'Drive process improvement by automating X' back into natural form
  // ('Automate X'); the skill stays in the skills list.
  weave(/^Drive process improvement by (\w+)ing\b/i,
    (t) => t.replace(/^Drive process improvement by (\w+)ing\b/i,
      (m, stem) => stem.charAt(0).toUpperCase() + stem.slice(1) + 'e'),
    'Process Improvement front-load removed: bullet natural (kept in the skill list)')
  const demanded = new Set(jdDemandedSkills.map((x) => x.toLowerCase()))
  const allBullets = [
    ...(resume.experiences || []).flatMap((e) => (e.bullets || []).map(txt)),
    ...(resume.projects || []).flatMap((p) => (p.bullets || []).map(txt)),
  ].join(' ')
  const before = (resume.skills || []).length
  resume.skills = (resume.skills || []).map((sk) =>
    typeof sk === 'string' ? fixAsIsToBe(sk)
      : (sk?.name ? { ...sk, name: fixAsIsToBe(sk.name) } : sk))
  resume.skills = resume.skills.filter((sk) => {
    const name = typeof sk === 'string' ? sk : sk.name
    if (BASIC_SKILLS.includes(name) && !demanded.has(name.toLowerCase())) return false
    // Guard change (Aditya, 23 Dec 2026 IST): even if a candidate-claimed
    // skill has no bullet proof, it will stay in the wall — the search
    // gate is the USP. The lack of proof goes into prep-doc verify
    // (resumePlaceholders claimed_skill_proof). Only basic filler
    // (BASIC_SKILLS above) falls, and not even that if JD-demanded.
    return true
  })
  changes.push(`skills trimmed ${before} -> ${resume.skills.length} (basic filler out unless JD-demanded; claimed skills kept, proof gap in prep verify)`)
  fixYearsClaim(resume, changes)
  polishHeadline(resume, changes, jdDemandedSkills)
  canonicalizeHeadline(resume, changes)
  shrinkDuplicates(resume, changes,
    (resume.skills || []).map((sk) => typeof sk === 'string' ? sk : sk.name).filter(Boolean))
  orderBulletsByStrength(resume, changes)
  // Five-critic gates on the summary at the very end: grammar
  // gate, then the quantified-proof slot (the proof sentence does not pass through the grammar
  // gate again; it comes straight from the bullet).
  resume.summary = fixSummaryGrammar(resume.summary, changes, jdDemandedSkills)
  resume.summary = addSummaryProofSlot(resume, changes)
  resume.summary = ensureSummaryYearsAndStandout(resume, changes)
  enrichThinResume(resume, changes)
  expandSkillAliases(resume, changes)
  normalizeContactAndDates(resume, changes)
  // Pre-final five-critic read (23 Dec 2026 IST): one bullet rendered without a
  // terminal period ('...with UX designers') while
  // the other ~100 bullets end on a period — it looks
  // unfinished to the recruiter. Close every experience/project bullet
  // on a period; bullets with a placeholder bracket / quote / existing terminal
  // punctuation untouched (draft X detection safe).
  for (const holder of [...(resume.experiences || []),
    ...(resume.projects || [])]) {
    holder.bullets = (holder.bullets || []).map((b) => {
      const t = txt(b).trimEnd()
      if (!t || /[.!?)\]"'’”]$/.test(t)) return b
      changes.push(`bullet terminal period add: ...${t.slice(-40)}`)
      return setTxt(b, `${t}.`)
    })
  }
  return { resume, changes, prepVerify: jdMerge.prepVerify || [] }
}
// Guard isolation (regex-audit 28 Dec): ANY polish guard crash
// degrades to the unpolished resume + flag/log — polish is a
// quality layer, it must never kill the writer/report.
export function polishResume(input, opts = {}) {
  try {
    return polishResumeInner(input, opts)
  } catch (e) {
    const flag = `polish guard degraded: skipped polish (${e?.message || e}); resume shipped unpolished`
    console.warn(`[polish] ${flag}`)
    let resume
    try { resume = JSON.parse(JSON.stringify(input)) }
    catch { resume = (input && typeof input === 'object') ? input : {} }
    return { resume, changes: [flag], prepVerify: [] }
  }
}
export default polishResume
