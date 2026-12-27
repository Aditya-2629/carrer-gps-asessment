// Claude polish stage (v14/J + v15/K + v16/L + v17/M + v18/N, 23 Dec 2026 IST).
// v18/N: M prompt test still 6.5 — 'Drive process improvement by
// automating...' keyword front-load laga, 'Automate weekly...' zyada
// strong tha. Weave niyam sudhara: abstract skill phrase bullet ke
// aage zabardasti nahi ghusegi; weave sirf natural jagah par
// (concrete tool parenthetical, DAX -> Power BI dashboards (DAX)).
// Process Improvement JD-demanded hai, skills list mein rahega
// (USP guard: coverage/keyword nahi girna chahiye), bullet natural.
// v17/M: skills-dump tod (K new-chat 6.5 review) — JD-demanded skill
// bina bullet-proof ke nahi: candidate ke apne claimed skill ko usi
// kaam wale bullet mein weave karo. Generative
// AI ka proof project bullet mein pehle se hai ('generative AI Q&A
// pipeline'), dump nahi. Jo skill claimed hi nahi, weave nahi hota.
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
// NOT done: one-page zabardasti (Alekya 2pp benchmark, page
// tight rakho), intern/part-time placeholder (Aditya banned).
import { buildCandidateProfile, bulletBudgetForRole, DOMAIN_EVIDENCE }
  from '../agents/resume/candidateProfile.js'

export const BASIC_SKILLS = ['XLOOKUP', 'Pivot Tables', 'Matplotlib', 'Seaborn', 'Lookups']
const SUMMARY_VERBS = new Set(('builds models forecasts designs develops creates leads manages delivers automates analyzes analyses reports tracks supports drives owns runs maintains validates coordinates translates identifies reduces improves increases cuts saves provides ensures partners works uses applies performs conducts prepares presents reviews monitors implements integrates migrates optimizes streamlines consolidates generates produces handles processes').split(' '))
// Skill -> bullet proof pattern chahiye, warna skill hatao.
export const PROOF_REQUIRED_SKILLS = {
  'Inventory Management': /safety stock|reorder|replenishment|inventory management/i,
}

const normSpaces = (v) => String(v || '').replace(/[\u00a0\u2000-\u200b\u202f]/g, ' ')
const txt = (b) => normSpaces(typeof b === 'string' ? b : (b?.text || ''))
const setTxt = (b, text) => (typeof b === 'string' ? text : { ...b, text })
const isCurrent = (exp) => /present|current/i.test(`${exp?.duration || exp?.dates || ''}`)

// Domain label bullet evidence se (audit #4): pehle sirf supply-chain
// pehchana jaata tha, baaki sab "data analytics" ban jaata tha. Ab
// jis domain ka saboot is role ke bullet mein hai wahi label hai;
// do domain hon to dono ka evidence gin kar pehla chuna jaata hai.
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
  // Enterprise reporting wala role supply-chain mein nahi gina
  // jaayega jab uske bullet mein supply saboot hi nahi hai.
  if (/enterprise reporting|downstream reporting/i.test(t) &&
      !ranked.some((d) => d.name === 'supply-chain')) return 'enterprise reporting'
  return top ? (DOMAIN_LABEL[top.name] || top.name) : 'data analytics'
}

// Summary sach-check (Sanjana retest 6.5/10, 23 Dec 2026):
// summary mein tool "skilled in use" tabhi jab bullet saboot ho
// (badge-only Snowflake summary se bahar, skills wall +
// certifications mein barkarar — USP guard). 'Proven track
// record' tabhi jab 2+ supporting bullet hon. Vague 'with
// experience' (saal nahi, timeline overlap/gap mein YOE unsafe —
// invent nahi karna) ki jagah current-role bullet se concrete
// domain focus (claims/eligibility/EHR).
// Missing-'and' list repair (Sahil Claude without-prompt 8/10,
// 23 Dec 2026): summary "...prior authorization, utilization
// management." — noun-list ke aakhri item se pehle 'and' gayab.
// Purana check sirf verb-list shape dekhta tha ('; models X,
// builds Y'), noun list miss ho gayi. Root cause bhi yahi tha:
// bina-proof claimed skill hatate waqt ", provider/network data
// and utilization..." se 'and' skill ke saath gir gaya. Ab dono
// jagah fix: hatate waqt 'and' bachta hai (neeche), aur ye
// general noun-list repair safety net hai. Guard: dono segment
// 2-4 shabd, aakhri segment lowercase se shuru (location/date
// list "Chicago, IL, USA" nahi chhuega), digit/verb nahi.
export function fixMissingAndList(s, changes = []) {
  const out = String(s).replace(/,\s*([a-z][^,.;]{2,40}?),\s*([a-z][^,.;]{2,40}?)([.;])/g,
    (m, a, b, end) => {
      const aw = a.trim().split(/\s+/), bw = b.trim().split(/\s+/)
      if (aw.length < 2 || aw.length > 4 || bw.length < 2 || bw.length > 4) return m
      if (/\d/.test(a + b)) return m
      if (/^(and|or|with|using|including|while|for|in|on|to|through|via)\b/i.test(b.trim())) return m
      if (/^(and|or|with|using|including|while|through|via)\b/i.test(a.trim())) return m
      if (SUMMARY_VERBS.has(aw[0].toLowerCase()) || SUMMARY_VERBS.has(bw[0].toLowerCase())) return m
      if (/(ing|ed)$/i.test(aw[0]) || /(ing|ed)$/i.test(bw[0])) return m
      changes.push(`summary grammar: noun-list mein missing and joda ("${a.trim()}, and ${b.trim()}")`)
      return `, ${a.trim()}, and ${b.trim()}${end}`
    })
  return out
}

// Overpacked summary sentence guard (Sahil 8/10: doosra sentence
// "Translates business needs into BRD/FRD documentation, user
// stories and acceptance criteria, and coordinates UAT through
// sign-off in Agile delivery." — 19 shabd lekin do verb-clause +
// list ek saans mein). Lambai akeli trigger nahi; clause density
// hai: 16+ shabd, 2+ comma, aur ", and <verb>" doosra clause ho
// to wahi se sentence todo. Sirf punctuation badalta hai, koi
// keyword nahi girta (USP guard).
export function splitOverpackedSummary(s, changes = []) {
  // Decimal ($1.5M) sentence boundary nahi hai — ". " ke baad
  // capital aaye tabhi todo.
  const sentences = String(s).match(/.*?(?:\.\s+(?=[A-Z])|\.$|$)/g)
    .filter((x) => x.trim())
  return sentences.map((sent) => {
    const body = sent.trim().replace(/\.$/, '')
    const words = body.split(/\s+/).filter(Boolean).length
    const commas = (body.match(/,/g) || []).length
    if (words < 16 || commas < 2) return sent
    const m = body.match(/^(.*),\s+and\s+([a-z]+)\s+(.+)$/)
    if (!m || !SUMMARY_VERBS.has(m[2].toLowerCase())) return sent
    if (m[1].split(/\s+/).length < 6 || m[3].split(/\s+/).length < 3) return sent
    changes.push(`summary: overpacked sentence toda (${words} shabd, ${commas} comma, do verb-clause) — keyword ek bhi nahi gira`)
    return `${m[1]}. ${m[2].charAt(0).toUpperCase() + m[2].slice(1)} ${m[3]}. `
  }).join('').replace(/\s{2,}/g, ' ').trim()
}

export function summaryBulletProof(resume) {
  return [
    ...(resume.experiences || []).flatMap((e) => (e.bullets || []).map(txt)),
    ...(resume.projects || []).flatMap((pr) => (pr.bullets || []).map(txt)),
  ].join(' ')
}
export function fixSummaryClaims(summary, resume, changes = []) {
  let s = String(summary || '')
  const bulletText = summaryBulletProof(resume)
  // Sirf asal tool summary se hat-te hain bina bullet-saboot ke.
  // Domain phrase (Provider/Network Data, Utilization
  // Management) claimed skill hai, tool nahi — use summary list
  // se hatana keyword bhi girata tha aur list ka 'and' bhi
  // (Sahil 8/10). Claimed skill tabhi tool-universe mein jab
  // uski category tool/tech/data wali ho.
  const claimedTools = (resume.skills || [])
    .filter((sk) => typeof sk === 'string' ||
      /tool|tech|data|programming|cloud|database|reporting/i.test(sk.category || ''))
    .map((sk) => (typeof sk === 'string' ? sk : sk.name)).filter(Boolean)
  const toolUniverse = [...new Set([...TOOL_LEXICON, ...claimedTools])]
  const bulletLow = bulletText.toLowerCase()
  const normTextEarly = (t) => ` ${String(t).toLowerCase().replace(/[/-]/g, ' ').replace(/\s+/g, ' ')} `
  const bulletNormEarly = normTextEarly(bulletText)
  // 1) Skilled-in list: bina bullet-saboot tool hatao.
  s = s.replace(/\bSkilled in ([^.]*?)( across [^.]*?| through [^.]*?| within [^.]*?)?(?= to |\.|;)/i, (m, list, tail) => {
    const items = list.split(/,\s*(?:and\s+)?|\s+and\s+/).map((x) => x.trim()).filter(Boolean)
    const kept = items.filter((item) => {
      const bare = item.replace(/\*\*/g, '').trim()
      const isTool = toolUniverse.some((t) => t.toLowerCase() === bare.toLowerCase())
      const isClaimed = (resume.skills || []).some((sk) =>
        (typeof sk === 'string' ? sk : sk.name || '').toLowerCase() === bare.toLowerCase())
      // Capitalized multiword phrase bhi daava hai (JD-demanded
      // Process Improvement claimed list mein nahi tha, check se
      // bach gaya tha) — proof chahiye, wall mein barkarar rahega.
      const isPhraseClaim = bare.split(/\s+/).length >= 2 &&
        bare.split(/\s+/).every((w) => /^[A-Z]/.test(w))
      if (!isTool && !isClaimed && !isPhraseClaim) return true
      // Claimed domain skill bhi: exact phrase ya saare significant
      // shabd bullet mein hon tabhi 'Skilled in' daava (Groq live2:
      // Inventory Management/Process Improvement bina proof ke the,
      // wall mein barkarar rahenge).
      if (new RegExp(`(?<![A-Za-z])${bare.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`, 'i').test(bulletText)) return true
      const sig = bare.toLowerCase().split(/\s+/).filter((w) => w.length > 3)
      return sig.length > 0 && sig.every((w) => bulletNormEarly.includes(` ${w} `) || bulletNormEarly.includes(` ${w}s `))
    })
    if (kept.length === items.length) return m
    changes.push(`summary: bina bullet-saboot tool skilled-list se hataya (${items.filter((x) => !kept.includes(x)).join(', ')}; skills wall/certifications mein barkarar)`)
    if (!kept.length) return ''
    const joined = kept.length === 1 ? kept[0]
      : kept.slice(0, -1).join(', ') + (kept.length > 2 ? ',' : '') + ' and ' + kept[kept.length - 1]
    return `Skilled in ${joined}${tail || ''}`
  })
  s = s.replace(/\s+\./g, '.').replace(/\.\s*\./g, '.').replace(/^\s+/, '')
  // 1b) Skilled-list ke bahar ka summary daava bhi: recruiter-eye
  // fresh read ne Alekya mein pakda — summary 'CI/CD on AWS and
  // Azure', bullet mein Azure hai, AWS kahin nahi. Checklist
  // sirf skilled-list dekhta tha. Bina bullet-saboot tool summary
  // se bahar, skills wall mein barkarar (USP guard).
  // Bullet saboot slash/hyphen/space teeno roop mein gina jaata
  // hai: claimed "Provider/Network Data" ka saboot bullet mein
  // "provider-network" likha tha, verbatim match miss hua aur
  // summary se skill ke saath list ka 'and' bhi gir gaya
  // (Sahil 8/10). Normalised match par skill summary mein rehti hai.
  const normText = (t) => ` ${String(t).toLowerCase().replace(/[/-]/g, ' ').replace(/\s+/g, ' ')} `
  const bulletNorm = normText(bulletText)
  for (const tool of toolUniverse) {
    const re = new RegExp(`(?<![A-Za-z])${tool.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`, 'i')
    if (!re.test(s) || re.test(bulletText) ||
        bulletNorm.includes(normText(tool))) continue
    const before = s
    s = s
      // Sentence-initial "Expert in <unproven tool> ..." poori claim
      // sentence hai — sirf tool hatane se "Snowflake data
      // warehousing." fragment claim reh jaata tha (tod-phod
      // 23 Dec 2026). Wall mein claimed barkarar (USP).
      .replace(new RegExp(`\\bExpert in ${tool}\\b[^.;]*\\.\\s*`, 'i'), '')
      // "tool and <verb>" hatane se grammar tootta tha: "for demand
      // planning and builds" -> "for builds" (Haswanth, tod-phod
      // 23 Dec 2026; i-flag capital-lookahead ko lowercase par bhi
      // chala deta tha). Agla shabd verb ho to phrase barkarar,
      // noun/capital ho to bina-saboot daava hatao.
      .replace(new RegExp(`\\b(on|with|using|in) ${tool} and ([A-Za-z]+)`, 'gi'),
        (m, prep, next) => (SUMMARY_VERBS.has(next.toLowerCase()) ? m : `${prep} ${next}`))
      .replace(new RegExp(`, ${tool},`, 'i'), ',')
      .replace(new RegExp(`, and ${tool}\\b`, 'i'), '')
      // List item hat raha ho (", X and Y") to 'and' Y ke saath
      // bachega, warna "...authorization, utilization..." jaisi
      // missing-and list banti hai (Sahil 8/10 root cause).
      .replace(new RegExp(`(,\\s*)?\\b${tool} and ([A-Za-z]+)`, 'gi'),
        (m, comma, next) => (SUMMARY_VERBS.has(next.toLowerCase())
          ? m : (comma ? `, and ${next}` : next)))
      .replace(new RegExp(`\\b(?:strong in|skilled in|experience with|expertise in) ${tool}\\b\\s*`, 'i'), '')
      .replace(/\s{2,}/g, ' ').replace(/\s+([.;,])/g, '$1')
    if (s !== before) {
      changes.push(`summary: bina bullet-saboot daava hataya (${tool}; skills wall mein barkarar)`)
    }
  }
  // 1c) 'Proven expertise in X, Y' — X/Y bullet-saboot bina ho to
  // daava summary se bahar, skill wall mein barkarar (Groq live:
  // Inventory Management/Process Improvement bina bullet proof ke
  // 'proven expertise' ban gaye the; tool-check domain phrase ko
  // chhoota hi nahi tha). Proved item bacha rahega.
  // Tail clause bhi daave ka hissa hai (pre-final tod-phod B):
  // 'Proven expertise in X, Y, with 10+ years of payer operations
  // leadership.' mein sirf X/Y gira, tail 'Experience with 10+
  // years of payer operations leadership' ban kar bach gaya —
  // bina-saboot domain-years daava chaaron par chhap gaya. Unproved
  // item gire to usse chipka years/leadership tail bhi girega.
  s = s.replace(/\bProven expertise in ([^.]*?)(,?\s+with\s+\d+(?:\.\d+)?\s*\+?\s*(?:years?|yrs?)\b[^.;]*)?(?= using |\.|;|$)/i, (m, list, tail) => {
    const items = list.split(/,\s*(?:and\s+)?|\s+and\s+/).map((x) => x.trim()).filter(Boolean)
    const proved = items.filter((item) => {
      const bare = item.replace(/\*\*/g, '').replace(/\([^)]*\)/g, '').trim()
      // Exact phrase, ya saare significant shabd bullet mein —
      // sirf 'inventory' hone se 'Inventory Management' proved
      // nahi hota (Groq live summary daava).
      const sig = bare.toLowerCase().split(/\s+/).filter((w) => w.length > 3)
      return bulletNorm.includes(normText(bare)) ||
        (sig.length > 0 && sig.every((w) => bulletNorm.includes(` ${w} `) ||
          bulletNorm.includes(` ${w}s `)))
    })
    if (proved.length === items.length) return m
    changes.push(`summary: bina bullet-saboot 'proven expertise' daava hataya (${items.filter((x) => !proved.includes(x)).join(', ')}${tail ? ` + chipka years tail "${tail.trim()}"` : ''}; skills wall mein barkarar, USP)`)
    if (!proved.length) return tail ? '' : 'Experience'
    const joined = proved.length === 1 ? proved[0]
      : proved.slice(0, -1).join(', ') + (proved.length > 2 ? ',' : '') + ' and ' + proved[proved.length - 1]
    return `Proven expertise in ${joined}`
  })
  s = s.replace(/\s+\./g, '.').replace(/\.\s*\./g, '.')
    .replace(/^\.\s*/, '').replace(/^\s+/, '')
  // 1d) Domain-leadership years daava alag shape mein bhi:
  // 'Experience with 9+ years of warehouse operations leadership.'
  // ya 'with 8+ years of payer operations leadership' — phrase ke
  // significant shabd bullet mein na hon to poora clause bahar.
  // 'N years of experience in/across ...' isse alag hai (phrase
  // khaali), use nahi chhoote — total years wahi rehte hain.
  s = s.replace(/\b(?:Experience\s+with|with)\s+\d+(?:\.\d+)?\s*\+?\s*(?:years?|yrs?)\s+of\s+([A-Za-z][A-Za-z\s&-]*?)\s+(leadership|experience)\b\.?/gi,
    (m, phrase) => {
      const sig = phrase.toLowerCase().split(/\s+/)
        .filter((w) => w.length > 3 && !['years'].includes(w))
      // 'with 6 years of BA experience' — phrase sirf function
      // label hai, domain daava hi nahi; significant shabd na ho
      // to clause barkarar (yehi galti Sahil baseline mein years
      // hi gira gayi thi, pre-final tod-phod B retest).
      if (!sig.length) return m
      const proved = sig.every((w) =>
        bulletNorm.includes(` ${w} `) || bulletNorm.includes(` ${w}s `))
      if (proved) return m
      changes.push(`summary: bina bullet-saboot domain-years daava hataya ("${m.trim()}"; total years ka sahi daava summary mein barkarar, keyword wall mein)`)
      return ''
    })
  s = s.replace(/\s+\./g, '.').replace(/\.\s*\./g, '.')
    .replace(/^\.\s*/, '').replace(/\s{2,}/g, ' ').replace(/^\s+/, '')
  // 2) Proven track record: 2+ supporting bullet chahiye.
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
      changes.push(`summary: 'proven track record' hataya, sirf ${support.length} supporting bullet (2+ chahiye tha)`)
    }
  }
  // 3) Vague 'with experience' -> concrete domain focus.
  if (/\bwith experience\b/i.test(s) && !/\bwith \d/i.test(s)) {
    const cur = (resume.experiences || []).find(isCurrent) || (resume.experiences || [])[0]
    const curText = (cur?.bullets || []).map(txt).join(' ')
    // Domain focus shabd current-role bullet evidence se (audit #5):
    // fixed claims/EHR/supply list ki jagah jis domain ka saboot hai
    // usi ke specific shabd. Generic domain-naam aur dohre shabd
    // (claims, jab medical claims pehle se hai) nahi aate.
    const LABEL_CASE = { ehr: 'EHR', emr: 'EMR', hipaa: 'HIPAA', hedis: 'HEDIS', pmpm: 'PMPM', sku: 'SKU', skus: 'SKUs', 'icd-10': 'ICD-10', 'ci/cd': 'CI/CD', wcag: 'WCAG', sql: 'SQL', kpi: 'KPI', kpis: 'KPIs', etl: 'ETL', sla: 'SLA', seo: 'SEO', aml: 'AML', kyc: 'KYC' }
    // Kram: sabse zyada evidence wala domain pehle, uske defining
    // shabd list-kram mein (medical claims -> eligibility -> EHR);
    // generic shabd (utilization, reporting) focus nahi bante jab
    // domain ke apne shabd maujood hon.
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
      // 'with experience delivering analytics for A, B, and C'
      // poora lead bano, dohra 'analytics/medical claims' na aaye.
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
      changes.push(`summary: vague 'with experience' ki jagah concrete domain focus (${joined}; YOE invent nahi kiya)`)
    } else {
      s = s.replace(/\bwith experience\s+/i, '')
      changes.push("summary: vague 'with experience' hataya (YOE invent nahi kiya)")
    }
  }
  return s.replace(/\s{2,}/g, ' ')
}

// Summary vague-phrase + number-stacking guard (Sahil with-prompt
// 7/10, 23 Dec 2026 IST): "technology environments" vague hai —
// concrete domain (payer, health insurance) barkarar, vague list
// item hatao, keyword nahi girta. Aur summary mein do dollar
// number stack mat karo ($1.5M current + $120K internship-era) —
// sirf sabse majboot number summary mein, chhota apne bullet mein
// barkarar rehta hai.
export function fixSummaryVagueAndStacking(s, changes) {
  let out = s.replace(/,?\s*(?:and\s+)?(?:technology|various|multiple|diverse|dynamic|fast-paced|different|business)\s+environments?\b/gi,
    (m) => { changes.push(`summary: vague phrase "${m.trim()}" hataya, concrete domain barkarar`); return '' })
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
        changes.push(`summary: number stacking band — ${d.raw} clause hataya, sirf majboot ${keep.raw} summary mein (${d.raw} apne bullet mein barkarar)`)
      }
    }
  }
  return out.replace(/\s{2,}/g, ' ').replace(/\s+,/g, ',')
}

// Summary structure (Sahil baseline-ignore 7.5/10, 23 Dec 2026 IST):
// result sentence ke peeche chipki tool list ("Identified $1.5M+
// opportunities, using SQL, Python, Power BI and Tableau with EDI
// X12 and HL7/FHIR interface knowledge") aisa lagta hai saare tool
// ne result banaya, jabki bullet mein sirf SQL credit hai. Niyam:
// result alag sentence, tool list alag sentence — koi tool result
// ka credit nahi lega jo uske bullet mein nahi hai. Tool ek bhi
// nahi girta (USP guard), sirf sentence alag hota hai.
export function splitSummaryToolPileup(s, changes = []) {
  return String(s).replace(
    /([^.;]*?(?:\$[\d,.]+[MK]?\+?|\d+(?:\.\d+)?%)[^.;]*?),\s+using\s+([^.;]+?)(?=\.|;|$)/gi,
    (m, result, tools) => {
      const toolCount = tools.split(/,\s*(?:and\s+)?|\s+and\s+|\s+with\s+/)
        .map((x) => x.trim()).filter(Boolean).length
      if (toolCount < 3) return m
      changes.push(`summary: result sentence se tool pile-up alag kiya ("using ${tools.trim()}" ab apni sentence mein; result ka credit sirf bullet-proved tool ko, keyword ek bhi nahi gira)`)
      // Leading space bachao, warna "delivery.Identified" jud jaata hai.
      return `${/^\s/.test(result) ? ' ' : ''}${result.trim()}. Skilled in ${tools.trim()}`
    })
}

// Domain-years claim (Sahil baseline-ignore 7.5/10): "6 years of
// experience across payer and health insurance" — total 6 saal sahi
// hai, lekin MetLife role ke bullet mein health saboot nahi
// (policyholder churn/renewal), isliye poore 6 saal health ke
// lagte hain. Niyam: total years alag rakho, ghata kar mat bolo;
// ek-domain phrase years se tabhi chipka rahe jab us domain ka
// bullet-saboot lagbhag saare role-months mein ho. Multi-domain
// aggregate claim ("banking and healthcare", Alekya) sach hai —
// dono domain kahin-na-kahin proved hain — use nahi chhoote.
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
  // "payer and health insurance" ek hi domain (healthcare) hai;
  // "banking and healthcare" do domain ka aggregate hai.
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
  changes.push(`summary: domain-years stretch hataya ("${m[1]} across/in ${phrase}" — ${domain} saboot ${provedMonths}/${totalMonths} role-months mein hi hai; total years wahi rakhe, ghata kar nahi bole, domain focus covering clause mein barkarar; line-of-business prep verify mein)`)
  return String(s).replace(m[0], m[1])
}

// Summary opening shape (Sahil baseline-ignore retest, ab bhi
// 7.5/10, 23 Dec 2026 IST): upar wale fix ke baad bacha
// "6 years of experience, covering Medicaid and Medicare claims
// ..." aisa padha gaya jaise 6 saal Medicaid/Medicare ke hon,
// jabki bullet-saboot HCSC (~16 month) mein hai. Niyam general
// hai: total years role/function se chipke ("6 years of BA
// experience"), domain program alag clause mein un employer ke
// saath jinke bullet use prove karte hain ("including work at
// HCSC and Optum across ..."). "N years, covering <domain>"
// shape kabhi nahi. Covering list ka har sub-item bullet-saboot
// se check hota hai: "claims processing and adjudication" mein
// adjudication ka bullet-saboot kahin nahi, to summary se bahar,
// skills wall mein barkarar (USP) aur prep verify mein. Employer
// tabhi naam se aata hai jab uske bullet covering item prove
// karein (kam se kam 2 item); koi employer prove na kare to
// covering clause hi girta hai, years function ke saath rehte
// hain. Keyword coverage nahi girta: proved item saare rehte
// hain, unproved wall mein rehta hai.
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
    changes.push(`summary: bina bullet-saboot daava opening se hataya (${dropped.join(', ')}; skills wall mein barkarar, prep verify mein)`)
  }
  if (!items.length) {
    changes.push('summary opening: covering clause ka koi item bullet-proved nahi, clause hataya (years barkarar)')
    return String(s).replace(m[0],
      `${title} with ${years} of ${functionLabel(title)} experience.`)
  }
  // Employer wahi jiske bullet kam se kam 2 covering item prove
  // karein; ek item wala (MetLife: sirf claims) naam se nahi
  // aata, warna domain us role par bhi chipak jaata hai.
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
  // Aakhri item mein khud "and" ho ("provider/network data and
  // utilization management") to comma-join, warna dohra "and".
  const list = items.length === 1 ? items[0]
    : /\s+and\s+/i.test(items[items.length - 1])
      ? items.join(', ')
      : items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1]
  const opening = employers.length
    ? `${title} with ${years} of ${functionLabel(title)} experience, including work at ${employers.join(' and ')} across ${list}.`
    : `${title} with ${years} of ${functionLabel(title)} experience across ${list}.`
  changes.push(`summary opening: years function se chipke ("${years} of ${functionLabel(title)} experience"), domain program employer clause mein (${employers.join(', ') || 'koi employer proved nahi'}); "years, covering domain" stretch shape gaya, proved keyword saare barkarar`)
  return String(s).replace(m[0], opening)
}
function functionLabel(title) {
  for (const [re, label] of FUNCTION_LABEL) if (re.test(title)) return label
  const words = String(title).replace(/^(senior|lead|principal|healthcare|health care)\s+/i, '')
    .trim().split(/\s+/)
  return words.slice(-2).join(' ').toLowerCase()
}

// As-Is/To-Be standard casing (Sahil baseline-ignore 7.5/10:
// skills wall mein "As-Is/to-Be" aaya — title-case ka minor-word
// 'to' slash ke baad bhi chhota ho gaya tha). Pair hamesha
// As-Is/To-Be; akela as-is adjective mid-sentence nahi chhoota.
export function fixAsIsToBe(text) {
  return String(text).replace(/\bas-is\s*\/\s*to-be\b/gi, 'As-Is/To-Be')
}

function polishSummary(resume, changes) {
  const s = String(resume.summary || '')
  // Length alone summary rewrite trigger nahi (four-real test:
  // Alekya/Sanjana/Sahil ki asli lambi summary par Haswanth-specific
  // rewrite chalne ki koshish hui). Sirf asli dump/templatized shape.
  // Dump trigger general hai (audit #26): "Core stack:" jaisi list
  // kisi bhi domain mein dump hai; supply-chain phrase ab trigger
  // nahi — wo ek candidate ke summary ki pehchan thi.
  const needs = /\b(?:core stack|key skills|technical stack|core skills)\s*:/i.test(s) ||
    /\bexperience across [A-Z]/.test(s)
  // Self-label hatao (Sanjana: 'mid-level experience' khud ko chhota
  // dikhata hai, recruiter ko experience dates se samajh aata hai).
  let sClean = s.replace(/\bwith (?:mid|junior|entry|senior)[- ]level experience\b/i, 'with experience')
    .replace(/\b(?:mid|junior|entry)[- ]level\s+(?=[A-Z])/g, '')
  if (sClean !== s) changes.push('summary: self-label (mid-level) hataya')
  // Pile-up pehle alag karo taaki skilled-in sach-check usi list
  // par chale; domain-years vague-phrase hatne ke baad (phrase
  // tabhi poora dikhta hai).
  sClean = splitSummaryToolPileup(sClean, changes)
  sClean = fixSummaryClaims(sClean, resume, changes)
  sClean = fixSummaryVagueAndStacking(sClean, changes)
  sClean = fixSummaryDomainYears(sClean, resume, changes)
  sClean = fixSummaryOpening(sClean, resume, changes)
  sClean = fixAsIsToBe(sClean)
  // Do alag bullet ke metric summary mein jod kar ek achievement
  // mat banao (Sanjana: Optum 20% + 95% alag bullet the, summary
  // mein ek saath jud gaye). Joined metric clause hatao, metric
  // apne bullet mein alag barkarar rehta hai.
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
      changes.push('summary: do alag bullet ke metric jodna band, joined clause hataya (metric bullet mein alag barkarar)')
    }
  }
  if (!needs) {
    const s = sClean
    // Summary grammar: '; models ... planning, builds ...' mein
    // 'and' missing (M without-prompt 8.5 review) — comma ke baad
    // teesra third-person verb aaye to 'and' jodo.
    let fixed = s.replace(/;\s([^.;]*?),\s(builds|models|forecasts|designs|develops)\b/i,
      '; $1 and $2')
    if (fixed !== s) changes.push('summary grammar: missing and joda (verb list)')
    fixed = fixMissingAndList(fixed, changes)
    fixed = splitOverpackedSummary(fixed, changes)
    return fixed
  }
  // Rewrite profile se banta hai (audit #27): pehle ye hardcoded
  // supply-chain template tha (SKU/Snowflake/UIC) — doosra candidate
  // ismein phansta to uska summary supply-chain ban jaata. Ab band
  // shape, domain evidence, candidate ke apne proved tool/number.
  const profile = buildCandidateProfile(resume)
  const exps = resume.experiences || []
  const cur = exps.find(isCurrent) || exps[0]
  const title = (resume.headline || '').split('|')[0].trim() ||
    resume.candidate?.targetRole || cur?.role || 'Professional'
  // Specific domain pehle, generic (data-analytics/operations) baad
  // mein; dohra "analytics and analytics" nahi.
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
    // Fresher: years daava nahi, projects+skills aage (proof wahi hai).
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
    // Sabse mazboot current-role result apne shabd mein wapas —
    // number candidate ka apna hai, invent kuch nahi. Stack list
    // nahi (wo Core-stack dump ka doosra naam hai); tool result
    // clause mein hi aate hain. Bracket placeholder summary mein
    // kabhi nahi.
    const resultClauses = (cur?.bullets || []).map(txt)
      .filter((b) => /\d/.test(b)).slice(0, 2)
      .map((b) => b.replace(/\[[^\]]*\]/g, '')
        .replace(/accuracy improved by (\d+(?:\.\d+)?%)/i, 'accuracy up $1')
        .replace(/\bincluding and\b/gi, 'including')
        .replace(/\s{2,}/g, ' ').replace(/\s+([.;,])/g, '$1')
        .replace(/\.$/, '').trim())
      .filter(Boolean)
    // Tight rakho: doosra clause tabhi jab summary band shape mein rahe.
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
  changes.push(`summary: dump hata, band (${profile.band}) shape mein profile se rewrite — domain ${profile.domains.map((d) => d.name).join('+') || 'evidence nahi'}, proved tool hi, kuch invent nahi`)
  // Rewrite par bhi domain-years guard: warna doosri polish
  // (critic re-polish) phrase hata deti thi aur summary
  // idempotent nahi rehta tha (verify_claude_polish_j).
  return splitOverpackedSummary(fixMissingAndList(
    fixSummaryDomainYears(parts.join(' '), resume, changes), changes), changes)
}

// Ek hi tense niyam per role.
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
  // "Led ..., prepare ... and catch" — ye do verb pair missing the.
  ['Add', 'Added'], ['Catch', 'Caught'], ['Decompose', 'Decomposed'],
  ['Containerize', 'Containerized'],
  // Direct-result rule ke verb (Sahil 8/10): past role mein
  // "and shorten" reh gaya tha, pair hi nahi tha.
  ['Shorten', 'Shortened'], ['Lower', 'Lowered'], ['Raise', 'Raised'],
  ['Boost', 'Boosted'], ['Cut', 'Cut'],
  // Groq live writer (23 Dec 2026): current role saara past tense
  // mein aaya, ye pair missing the isliye 'Executed UAT' bach gaya.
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
  // Pre-final tod-phod B (23 Dec 2026 IST): writer current role mein
  // 'Spearheaded', past role mein 'Orchestrates' de gaya — pair hi
  // nahi tha, tense galat chhap gaya chaaron candidate par. Aam
  // resume verb ki poori katar, kisi ek candidate ke liye nahi.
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
  // Third-person present lead (pre-final tod-phod B): writer past
  // role mein 'Builds/Analyzes/Examines/Orchestrates' de gaya,
  // ^Build\b 'Builds' ko chhoota hi nahi tha. Past role mein
  // third-person -> past, current role mein third-person -> base.
  // Secondary parallel verb par bhi wahi niyam.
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
  // Secondary-verb tense, general rule (Sanjana Claude 6/10, chaar
  // grammar tod): infinitive chain "to extract, clean, reconcile,
  // and prepare" / "to prepare and analyze" mein SAARI verbs base
  // form; parallel chain "Reviewed ... and resolve" mein secondary
  // bhi past. Pehle secondary ko andha past kar diya jaata tha.
  const baseOf = {}, pastOf = {}
  for (const [pres, past] of VERB_PAIRS) {
    baseOf[past.toLowerCase()] = pres[0].toLowerCase() + pres.slice(1)
    pastOf[pres.toLowerCase()] = past[0].toLowerCase() + past.slice(1)
  }
  const verbAlt = [...new Set(VERB_PAIRS.flatMap(([a, b]) =>
    [a.toLowerCase(), b.toLowerCase()]))].sort((a, b) => b.length - a.length).join('|')
  // Infinitive chains pehle base form mein band karo, phir protect.
  const protectedSpans = []
  t = t.replace(new RegExp(`\\bto ((?:${verbAlt})(?:, (?:${verbAlt}))*(?:,? and (?:${verbAlt}))?)\\b(\\s+\\*{0,2}[A-Z])?`, 'gi'),
    (m, chain, capNext) => {
      // "Migrated teams to automated Power BI reports": automated
      // yahan adjective hai, infinitive verb nahi — base form mein
      // badalna grammar todta tha (five-critic tod-phod).
      if (capNext && /^[A-Z]/.test(capNext.trim().replace(/\*/g, '')) && !chain.includes(',')) return m
      const fixed = chain.replace(new RegExp(`\\b(${verbAlt})\\b`, 'gi'),
        (v) => baseOf[v.toLowerCase()] || v.toLowerCase())
      protectedSpans.push(`to ${fixed}${capNext || ''}`)
      return `\u0001${protectedSpans.length - 1}\u0002`
    })
  // Colon ke baad process verb-chain base form mein hi rehti hai
  // ('Implemented a RAG chatbot: ingest PDFs, split..., generate
  // embeddings, and store...') — secondary conversion akeli
  // 'generate' ko 'generated' bana kar chain tod deta tha
  // (pre-final tod-phod B baseline regression). Colon-tail base
  // verb se shuru ho to secondary tense se protect karo.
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
    // Current role parallel secondary bhi base form.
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
  // Basic-skill removal dangling conjunction chhodta tha (Groq live:
  // "with Pandas, SQL window functions, and, identifying..." —
  // Matplotlib/Seaborn hate, ", and," reh gaya). General cleanup.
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
  // Pehle se laga repetition suffix hatao agar phrase doosre bullet mein hai
  if (/recommendations for downstream reporting workflows used by \d+\+? users\.?$/i.test(t) &&
      /downstream reporting/i.test(ctx.otherText || '')) {
    t = t.replace(/ for downstream reporting workflows used by \d+\+? users\.?$/i, '.')
    changes.push('KPIT recommendations: downstream/25+ repetition kata')
  }
  // Generic recommendations: candidate ke apne role data se specific
  if (/recommendations\.?$/i.test(t) && ctx.roleText) {
    // Repetition guard (K review): jo phrase/number doosre bullet mein
    // pehle se hai wo yahan dobara mat thoko (downstream/25+ users).
    const others = ctx.otherText || ''
    const usersM = ctx.roleText.match(/(\d+\+?\s*users)/i)?.[1]
    const users = usersM && !others.includes(usersM) ? usersM : null
    const downstream = /downstream reporting/i.test(ctx.roleText) &&
      !/downstream reporting/i.test(others)
    if (users || downstream) {
      t = t.replace(/\.?$/, '') +
        ` for ${downstream ? 'downstream reporting workflows' : 'reporting'}` +
        (users ? ` used by ${users}.` : '.')
      changes.push('generic recommendations bullet: role ke apne data se specific')
    }
  }
  // Generic project bullet: title/techStack ke apne shabd se specific
  if (/rank demand scenarios by predicted impact/i.test(t)) {
    t = t.replace(/rank demand scenarios/i, 'rank scenarios')
    changes.push('project bullet: rank scenarios (demand dohra kata, K review)')
  }
  // Ghumavdar phrasing -> seedha result verb (Sahil 8/10:
  // "validate corrective actions that improved average
  // resolution time by approximately 35%" -> "reduce average
  // resolution time by approximately 35%"). General rule:
  // <halka verb> <noun phrase> that <result verb> <object+metric>
  // ho to result verb hi bullet ka verb banta hai. Object/metric
  // poora barkarar (coverage nahi girta); noun phrase mein JD
  // keyword ho to haath nahi lagta. Attribution wale roop
  // ("supporting corrections that contributed to $120K") nahi
  // chhoote — wahan halka verb sachhai hai.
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
      // "improved resolution time/cost/errors" asal mein ghata hai.
      if (verb === 'improve' && /\b(time|cost|errors?|turnaround|delays?|backlog)\b/i.test(object)) verb = 'reduce'
      changes.push(`bullet: ghumavdar "${light} ${noun.trim()} that ${result}" -> seedha "${verb}" (object/metric barkarar)`)
      return `${verb} ${object.trim()}`
    })
  // Kamzor verb -> apna role saaf (Sahil with-prompt 7/10):
  // "supported HL7/FHIR reviews" mein candidate ka kaam chhupa
  // hai; "reviewed HL7/FHIR ... payload" wahi kaam hai, jhootha
  // ownership (led/owned) nahi. Keyword poora barkarar.
  t = t.replace(/\b(support|supports|supported|supporting)\s+([^.;,]{3,60}?)\s+reviews\b/gi,
    (m, verb, noun) => {
      changes.push(`bullet: kamzor "${verb} ... reviews" -> "${ctx.current ? 'review' : 'reviewed'} ${noun.trim()}" (apna role saaf, keyword barkarar)`)
      return `${ctx.current ? 'review' : 'reviewed'} ${noun.trim()}`
    })
  // "...and support cost-containment recommendations" -> kaam
  // kis ke liye hai saaf: "for cost-containment recommendations".
  t = t.replace(/\band support(?:s|ed)?\s+([^.;,]*?recommendations)\b/gi,
    (m, noun) => {
      changes.push(`bullet: kamzor "and support ${noun.trim()}" -> "for ${noun.trim()}"`)
      return `for ${noun.trim()}`
    })
  // AI-assistant bullet tool-use lagta hai (Copilot): apna verb
  // aage, tool parenthetical mein. "Streamline X by reviewing Y
  // with Microsoft Copilot, reducing Z" -> "Review Y (Microsoft
  // Copilot) to streamline X, reducing Z". Fact wahi, role saaf.
  t = t.replace(/^(\w+)\s+(.+?)\s+by\s+(\w+ing)\s+(.+?)\s+with\s+(Microsoft Copilot|Copilot|ChatGPT),\s+(.+)$/i,
    (m, verb, object, gerund, rest, tool, tail) => {
      const stem = gerund.toLowerCase().slice(0, -3)
      const base = { review: 'Review', summariz: 'Summarize', draft: 'Draft',
        analyz: 'Analyze', us: 'Use', prepar: 'Prepare', writ: 'Write' }[stem]
      if (!base) return m
      changes.push(`bullet: AI-assistant tool-use -> apna verb aage ("${base} ... (${tool})"), tool keyword barkarar`)
      return `${base} ${rest} (${tool}) to ${verb.toLowerCase()} ${object}, ${tail}`
    })
  // Routine-input bullet shrink (Sahil retest 7.5/10: "Review
  // lengthy issue histories and policy documents (Microsoft
  // Copilot) to streamline..." routine kaam lagta hai). Sachha
  // majboot roop candidate ke apne purpose+tool+metric mein hai:
  // purpose aage, routine input-material clause bahar, tool aur
  // metric barkarar, outcome invent nahi. Bullet order mein ye
  // AI-assistant tier se sabse neeche hi rehta hai (cut reject).
  t = t.replace(/^Review\s+(?:lengthy|routine|long|large volumes of)\s+[^.;]+?\s+\((Microsoft Copilot|Copilot|ChatGPT)\)\s+to\s+(\w+)\s+([^.;]+?),\s+(.+)$/i,
    (m, tool, verb, object, tail) => {
      changes.push(`bullet: routine input clause shrink ("Review lengthy ... (${tool}) to ${verb} ..." -> "${verb.charAt(0).toUpperCase() + verb.slice(1)} ... (${tool})"; purpose/tool/metric barkarar, outcome invent nahi)`)
      return `${verb.charAt(0).toUpperCase() + verb.slice(1)} ${object} (${tool}), ${tail}`
    })
  // Grammar: singular countable noun + "including" bina comma
  // ungrammatical/vague lagta hai (Sahil baseline-ignore 7.5/10:
  // "reviewed HL7/FHIR interface and REST API payload including
  // JSON field checks"). Plural + comma: "payloads, including
  // JSON field checks" — keyword saare barkarar, fact wahi.
  t = t.replace(/\b(payload|interface|specification|document|report|file|record|message)(?<!s)\s+including\b/gi,
    (m, noun) => {
      changes.push(`bullet grammar: "${noun} including" -> "${noun}s, including" (plural + comma, keyword barkarar)`)
      return `${noun}s, including`
    })
  // Vague outcome tail shrink (five-critic tod-phod): bina number
  // wala gerund tail ("decreasing ad-hoc report requests",
  // "keeping post-release defects low", "lowering rework") bullet
  // ka aakhri scan point kharab karta hai. Number/keyword wala
  // tail barkarar; sirf unverifiable tail girta hai.
  t = t.replace(/(?:,|\s+and)\s+(decreasing|keeping|lowering|accelerating|improving|enhancing|ensuring)\s+[^.;]*\.?$/i,
    (m, verb) => {
      if (/\d|%|\$/.test(m)) return m
      if ((ctx.skillNames || []).some((sk) => m.toLowerCase().includes(String(sk).toLowerCase()))) return m
      changes.push(`bullet: vague tail shrink ("${m.trim().slice(0, 60)}" hataya, quantified hissa barkarar)`)
      return ''
    })
  t = fixAsIsToBe(t)
  t = applyTense(t, ctx.current)
  return t.trim()
}

// Thin-input density guard (23 Dec 2026, Aditya: fresher/senior PDF
// bahut chhote aaye). Patla writer output aadha-page resume banata tha.
// Vistaar SIRF candidate ke apne data se: bullets/techStack mein
// mentioned tools skills wall mein, summary mein apne claimed skills +
// project titles. Koi naya fact/metric invent nahi hota.
const TOOL_LEXICON = ['SQL','Python','Pandas','NumPy','Scikit-learn','Power BI','DAX','Tableau','Excel','dbt','Snowflake','BigQuery','Airflow','Spark','PySpark','AWS','Azure','GCP','Git','Docker','Kubernetes','Looker','R','SAS','Alteryx','Salesforce','JIRA','Confluence','A/B Testing','Statistics','Machine Learning','Data Modeling','Data Visualization','Forecasting','ETL','REST APIs','React','Node.js','Java','Spring Boot','TypeScript','JavaScript','Angular','Vue','MongoDB','PostgreSQL','MySQL','Redis','Kafka','GraphQL','Flask','FastAPI','Django','SAP','Oracle','Workday','Epic','Cerner','HL7','FHIR','HEDIS','HIPAA','Medicaid','Medicare']
export function resumeWordCount(resume) {
  const parts = [resume.summary || '',
    ...(resume.experiences || []).flatMap((e) => [e.role || '', e.company || '', ...(e.bullets || []).map(txt)]),
    ...(resume.projects || []).flatMap((p) => [p.title || '', p.techStack || '', ...(p.bullets || []).map(txt)]),
    ...(resume.skills || []).map((s) => (typeof s === 'string' ? s : s.name || '')),
    ...(resume.education || []).map((e) => `${e.degree || ''} ${e.school || ''}`),
    ...(resume.certifications || [])]
  return parts.join(' ').split(/\s+/).filter(Boolean).length
}
function enrichThinResume(resume, changes) {
  const words = resumeWordCount(resume)
  // Word target band se (audit #16): fresher 450, senior 700 —
  // fixed 600 sabke liye galat tha.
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
  if (added) changes.push(`thin-input density guard: ${added} bullet-mentioned tools skills wall mein (candidate ka apna data, invent nahi)`)
  const summaryWords = (resume.summary || '').split(/\s+/).filter(Boolean).length
  if (summaryWords < Math.min(35, profile.shape.summaryWords[0])) {
    // Thin guard bhi summary sach-check maane: bina bullet-saboot
    // tool 'core skills' mein wapas nahi aayega (wall mein rahega).
    // Summary mein sirf bullet-proved skill (sach-check): claimed
    // lekin bina saboot skill wall mein rahegi, summary daava nahi
    // banegi — warna prep-verify proof check bhi dhokha khaata hai.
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
        changes.push('thin-input density guard: summary mein sirf bullet-proved tool sentence, generic core-skills/project tail nahi')
      }
    }
  }
  changes.push(`thin-input density guard: input ${words} words tha (band ${profile.band} target ${profile.shape.wordTarget}+), vistaar sirf apne data se`)
}


// Headline: sirf bullet-proved tool + lambai/tool-count cap band se
// (audit #28 — Sahil headline do line wrap hoti thi, cap tha hi
// nahi). Hataya segment bullet/skills wall mein barkarar rehta hai,
// isliye coverage nahi girta (USP guard). Positioning segment tabhi
// girta hai jab uske shabd kahin aur maujood hon.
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
    // Comma pile-up segment todho (Groq live: "SQL, Python, Power BI,
    // Snowflake, dbt, Airflow, DAX" ek segment tha, isToolSeg exact
    // match miss, length-cap ne poora segment gira diya — saare tool
    // ek saath gaye). Har tool apna segment, cap phir aakhri tool
    // hi kaatega, pehle proved tool bache rahenge.
    segs = segs.flatMap((seg, i) => {
      if (i === 0 || !seg.includes(',')) return [seg]
      const parts = seg.split(',').map((x) => x.trim().replace(/^and\s+/i, '')).filter(Boolean)
      // Domain segment ke saath tool pile-up (pre-final tod-phod B):
      // 'Supply Chain & Manufacturing Analytics, SQL, Power BI,
      // Python' aur 'Medicaid & Medicare, Claims, Prior
      // Authorization & UAT, SQL, Power BI' — pehla hissa lamba
      // domain phrase hai isliye purana every-part chhota/tool
      // niyam fail, poora pile-up ek segment ban kar wrap ho gaya
      // aur tool dohre bhi chhape. Niyam: kam se kam do hissa
      // tool/claimed hon, ya ek tool ke saath baaki hissa chhote
      // phrase hon, to har hissa apna segment; cap/proof filter
      // phir aakhri tool hi kaatega, domain positioning bachega.
      const toolParts = parts.filter((x) => isToolSeg(x)).length
      const split = parts.length > 1 && (
        parts.every((x) => isToolSeg(x) || x.split(/\s+/).length <= 3) ||
        toolParts >= 2 ||
        (toolParts >= 1 && parts.every((x) => x.split(/\s+/).length <= 5)))
      return split ? parts : [seg]
    })
    // Dohra segment ek hi baar (pile-up todne par SQL/PYTHON
    // headline mein do baar aa gaye the, trailing pipe ke saath).
    segs = segs.filter((seg, i) =>
      segs.findIndex((s) => s.toLowerCase() === seg.toLowerCase()) === i)
    // 1) Bina bullet-saboot tool bahar (wall mein claimed barkarar).
    segs = segs.filter((seg, i) => {
      if (i === 0 || !isToolSeg(seg)) return true
      if (bulletText.includes(seg.toLowerCase())) return true
      // Domain positioning segment ("Supply Chain Analytics"):
      // exact phrase bullet mein na ho, par domain shabd bullet
      // evidence mein hon to segment bachega — ye tool daava nahi,
      // positioning hai (Groq live2: polish ne gira diya tha).
      const words = seg.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3)
      return words.length >= 2 && !TOOL_LEXICON.some((t) => t.toLowerCase() === seg.toLowerCase()) &&
        words.slice(0, -1).every((w) => bulletText.includes(w))
    })
    // 2) Tool count band cap se zyada ho to aakhir ke proved tool
    //    hatao (JD-demanded tool pehle bachta hai).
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
    // 3) Lambai cap: wrap rokna hai. Sabse lamba positioning segment
    //    pehle girta hai (shabd elsewhere maujood hon tabhi), warna
    //    aakhri segment.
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
    // Tool-less headline rebuild (tod-phod mutated writer): cap/
    // proof filter ke baad koi tool segment na bache to bullet-
    // proved claimed tool headline mein wapas — JD-demanded pehle,
    // phir lexicon kram. Invent kuch nahi, sab bullet-proved hai.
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
    changes.push(`headline: proved tool + band (${profile.band}) cap ${profile.shape.headlineMaxChars} chars/${profile.shape.headlineToolCap} tool (${before} -> ${resume.headline}); hataye shabd bullet/wall mein barkarar, coverage nahi gira`)
  }
}

// Years claim date-maths se na mile to pipeline fix: claim
// date-proved saal tak lao (invent nahi, dates se ginna hai).
// Candidate se prep mein confirm hoga — scorer fault mein hai.
function fixYearsClaim(resume, changes) {
  const profile = buildCandidateProfile(resume)
  // Har years daava alag se date-maths se mile (pre-final tod-phod
  // B): pehla daava sahi (6+ years) aur doosra jhootha (10+ years
  // domain leadership) ho to profile sirf pehla padhta tha,
  // mismatch flag hi nahi banta tha, jhootha daava bach jaata tha.
  // Ab summary/headline ka har N-years daava jo dates se 6 mahine
  // tolerance se zyada bada hai, date-proved saal tak aata hai.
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
    changes.push(`years claim date-maths se theek kiya: "${profile.yearsClaim?.raw || 'summary/headline years daava'}" -> dates se ${profile.totalMonths} mahine, claim ${verified >= 1 ? `${verified}+ years` : 'hata diya'} (prep mein candidate confirm)`)
  }
}

// Duplicate shrink + chhote role par bullet cap (Sanjana: teeno role
// mein ek jaisa dashboard bullet, chhe month role mein nine bullet).
// Keyword coverage giraye bina: jis bullet mein unique skill/label
// hai wo nahi girta; duplicate ka sirf unique hissa rehta hai.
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
        // Unique clauses rakho, dohra hissa katao.
        const clauses = t.replace(/\.$/, '').split(/,\s+(?:and\s+)?|\s+and\s+/)
        const unique = clauses.filter((c) => {
          const cw = c.toLowerCase().split(/\s+/).filter((w) => w.length > 3 && !STOP.has(w))
          return cw.some((w) => !dup.tokens.has(w))
        })
        if (unique.length && unique.join(' ').length < t.length * 0.85) {
          let shrunk = unique.join(' and ')
          shrunk = shrunk.charAt(0).toUpperCase() + shrunk.slice(1)
          if (!shrunk.endsWith('.')) shrunk += '.'
          changes.push(`duplicate dashboard bullet shrink (${exp.company || exp.role}): ${t.length} -> ${shrunk.length} chars, unique keyword barkarar`)
          seen.push({ tokens, text: t })
          return setTxt(b, shrunk)
        }
      }
      seen.push({ tokens, text: t })
      return b
    })
    // Chhota past role: bullet budget duration+recency se (audit
    // #13), unique-skill wale pehle bachte hain.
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
      changes.push(`chhota role (${exp.company || exp.role}, ${months} months): bullet ${cap + dropped.length} -> ${cap}, generic/dohra kata, unique-skill bullet barkarar`)
    }
  }
  // Bullet-count balance by recency (Sanjana retest: Optum
  // 2021-22 ke 9 bullet, current UnitedHealth ke 8 se zyada —
  // purana role current se bada dikhta tha). Niyam: purana role
  // current/most-recent se zyada bullet nahi rakhega; target
  // current se ek kam (6-7 wali balance, Claude ka 4/one-page
  // NAHI). Kamzor/dohra bullet merge-shrink hota hai; metric aur
  // unique-skill bullet bachte hain, keyword skills wall mein
  // barkarar rehta hai isliye coverage nahi girta (harness gin
  // kar verify karta hai).
  const exps = resume.experiences || []
  const recent = exps.find(isCurrent) || exps[0]
  if (recent && exps.length > 1) {
    const recentCount = (recent.bullets || []).length
    for (const exp of exps) {
      if (exp === recent) continue
      const count = (exp.bullets || []).length
      if (count <= recentCount) continue
      // Target budget se: purana role current se zyada kabhi nahi
      // (audit #14 — fixed floor 4 current 3 par niyam todta tha).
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
        // Dohra kaam (dashboard/report/analyze doosre role mein bhi)
        // aur generic kamzor bullet pehle merge-shrink hota hai.
        const dupWords = ['dashboard', 'recurring report', 'ad-hoc', 'exploratory', 'trends and patterns']
        if (dupWords.some((w) => low.includes(w) && otherText.includes(w))) score -= 5
        if (/^(prepare|maintain|document|review|support|analy[sz]e)\b/i.test(t) && !uniqueSkills.length) score -= 3
        return { b, i, score, uniqueSkills }
      })
      const keep = new Set([...scored].sort((a, b2) => b2.score - a.score || a.i - b2.i)
        .slice(0, target).map((x) => x.i))
      const dropped = scored.filter((x) => !keep.has(x.i))
      exp.bullets = exp.bullets.filter((_, i) => keep.has(i))
      changes.push(`bullet balance (${exp.company || exp.role}): purana role ${count} -> ${target} bullet (current ${recent.company || recent.role} ${recentCount}), kamzor/dohra merge-shrink, metric/unique-skill barkarar, keyword wall mein`)
    }
  }
}

// Bullet ordering by strength (Sahil with-prompt Claude 7.5,
// 23 Dec 2026 IST: "buried strengths — lead with the $1.5M
// finding, then UAT ownership; cut the Copilot bullet or tie it
// to a specific deliverable"). General rule, har role mein:
// dollar outcome pehle, phir scale outcome (users/records/
// releases/scenarios/defects jaisi ginati wala saboot), phir
// quantified result (%, ghante/din bache), phir scope-wali duty,
// phir bina-number duty. AI-assistant (Copilot/ChatGPT) bullet
// jismein koi concrete deliverable (dashboard/model/pipeline/
// agent/spec) ya scale nahi hai, sabse neeche jaata hai — kaata
// NAHI jaata, keyword coverage barkarar (USP guard). Sirf order
// badalta hai, text ek shabd nahi badalta, isliye coverage gir
// hi nahi sakta. Tie par purana order (stable).
// Scale noun ginati ke seedhe baad (ek adjective chalega:
// "150+ test scenarios", "60 critical defects", "100,000+ bank
// employees"). "12+ provider-network and claims changes" mein
// claims adjective hai, scale nahi — "and" beech mein aaye to
// match nahi.
const SCALE_NOUN = /\b\d[\d,]*(?:\.\d+)?\s*(?:\+|[km]\+?)?\s*(?:(?!\band\b)[\w-]+\s+)?(users?|employees?|customers?|members?|patients?|records?|pages?|releases?|scenarios?|defects?|skus?|stores?|warehouses?|tickets?|transactions?|accounts?|stakeholders?|analysts?|teams?|products?|orders?|shipments?)\b/i
const AI_ASSISTANT = /\b(microsoft copilot|copilot|chatgpt|ai assistant)\b/i
const CONCRETE_DELIVERABLE = /\b(dashboard|model|pipeline|agent|specification|prototype|application|platform|tool)\b/i
export function bulletStrength(text) {
  const t = String(text || '')
  const dollars = [...t.matchAll(/\$\s*([\d,]+(?:\.\d+)?)\s*([mk])?\b/gi)]
    .map((m) => Number(m[1].replace(/,/g, '')) *
      (m[2]?.toLowerCase() === 'm' ? 1e6 : m[2]?.toLowerCase() === 'k' ? 1e3 : 1))
  const percents = [...t.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map((m) => Number(m[1]))
  let scale = t.match(SCALE_NOUN)
  // EDI code scale nahi: "835 remittance transactions" mein 835
  // transaction-set code hai. Volume noun (transactions/records)
  // par chhoti bina-suffix ginati code ho sakti hai — scale tabhi
  // jab comma/+/K/M ya 1000+ ho ("100K+ claim records" scale hai).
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
  // Kamzor duty verb usi tier mein neeche.
  if (/^(translate|prepare|maintain|document|review|support|assist|participate)\b/i.test(t)) score -= 0.4
  // AI-assistant bina deliverable/scale ke sabse neeche.
  if (AI_ASSISTANT.test(t) && tier < 3 && !CONCRETE_DELIVERABLE.test(t)) {
    tier = -1; score = 0
  }
  return { tier, score }
}
// Outcome placement (Claude metric criteria, 23 Dec 2026): current
// role ke pehle four bullet mein two strongest outcome/metric
// bullet hone chahiye — recruiter wahi padhta hai. Strength sort
// aam taur par ye kar deta hai, lekin floor-metric + value-tail
// bullet tier-1 mein atak sakta tha duty bullet ke neeche. Ye
// guard sirf order badalta hai, text/coverage barkarar.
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
        // Doosra outcome bullet position 3 (fourth) par lao,
        // baaki order stable.
        const move = outcomeIdx[1].x
        ordered = ordered.filter((x) => x !== move)
        ordered.splice(3, 0, move)
        changes.push(`outcome placement (${exp.company || exp.role}): current role ke pehle four bullet mein two outcome/metric bullet rakhe (Claude criteria; sirf order, text barkarar)`)
      }
    }
    if (ordered.every((x, i) => x.i === i)) continue
    exp.bullets = ordered.map((x) => x.b)
    changes.push(`bullet order (${exp.company || exp.role}): strength order lagaya, pehla bullet ab "${txt(exp.bullets[0]).slice(0, 70)}..." (dollar/scale pehle, quantified phir, duty/AI-assistant neeche; text/coverage barkarar)`)
  }
}

// Repeated content word in one bullet (Claude Sanjana retest:
// 'recurring' twice in first bullet — value tail ne doosra
// 'recurring' joda, pehla clause mein pehle se tha). General
// dedupe: lowercase content word (5+ letters) ek bullet mein
// doosri baar aaye aur beech mein clause break na ho to doosra
// hatao. Capitalized/tool/skill naam kabhi nahi chhoote —
// 'Power BI ... Power BI' proof hai, repetition nahi.
// Sirf modifier repeat girta hai — noun repeat ('business reviews
// ... business reviews', 'issues ... issues') hatane se grammar
// toot-ta hai, wo repetition nahi, structure hai.
const DEDUPE_MODIFIERS = new Set(['recurring', 'monthly', 'weekly', 'daily', 'regular', 'ongoing', 'periodic', 'routine', 'repeated', 'various', 'multiple', 'several', 'different', 'key', 'core', 'critical', 'complex', 'detailed', 'comprehensive'])
export function dedupeRepeatedWords(text, changes = []) {
  let out = String(text || '')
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
  changes.push(`repeated word dedupe: "${String(text).slice(0, 70)}..." -> dohra content word hataya (keyword/tool naam barkarar)`)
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
// 'mid-level' hatne aur joined-metric clause girne se dono gayab
// ho gaye the). Years reality-counting se (union months, overlap
// double-count nahi, degree-overlap role poora count). Standout =
// candidate ka apna sabse mazboot existing outcome, employer
// attribution ke saath (purana result recent bana kar nahi),
// summary mein metric pehle se ho to kuch nahi jodta. Keyword
// density barkarar — append hota hai, replace nahi. Accuracy%
// standout nahi banta (measure bina risky, prep verify mein hai).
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
      // earlier...' shape: pehle clause ke baad years ghusao.
      withYears = summary.replace(/^([^.;]{3,70}?)(,|\.)\s/,
        `$1 with ${years}+ years of experience$2 `)
    }
    if (withYears !== summary) {
      changes.push(`summary years: date-maths se ${years}+ years joda (${profile.totalMonths} union months, overlap double-count nahi; summary mein saal gayab tha)`)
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
        if (/\d+\+/.test(t) && !pct && !dollar) continue // suggested floor, standout nahi
        const score = (dollar ? 100 : 0) + (pct ? Math.min(Number(pct[1]), 60) : 0) +
          (isCurrent(exp) ? 10 : 0)
        if (!best || score > best.score) best = { exp, t, score }
      }
    }
    if (best) {
      const employer = employerShortName(best.exp.company)
      let clause = best.t.replace(/[.;]\s*$/, '')
      // Employer attribution: result jis role ka hai wahi naam,
      // summary mein recent-proof bana kar nahi chipkaya.
      if (employer && !new RegExp(employer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(clause)) {
        // 'Automated recurring Excel reports ... at Optum,
        // reducing...' — employer object ke baad, result clause
        // se pehle. Verb ke turant baad awkward padta hai.
        clause = clause.includes(',')
          ? clause.replace(',', ` at ${employer},`)
          : `${clause} at ${employer}`
      }
      const sentence = clause.charAt(0).toUpperCase() + clause.slice(1) + '.'
      const tail = summary.match(/\s+(Currently (?:learning|exploring|studying)\b[^.]*\.)\s*$/i)
      summary = tail
        ? `${summary.slice(0, tail.index).trim()} ${sentence} ${tail[1].trim()}`
        : `${summary.replace(/\s+$/, '')} ${sentence}`
      changes.push(`summary standout result: candidate ka apna existing outcome employer attribution ke saath joda ("${sentence.slice(0, 90)}..."; keyword density barkarar, kuch invent nahi)`)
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
  let out = String(s || '')
  const demanded = jdDemandedSkills.map((x) => String(x).toLowerCase())
  // Dangling conjunction (pre-final tod-phod B): writer summary mein
  // 'Skilled in SQL, and, Python.' de gaya, bullet cleanup summary
  // par chalta hi nahi tha — chaaron par waisa hi chhap gaya.
  const danglingBefore = out
  out = out.replace(/,\s*\*{0,2}and\*{0,2}\s*,/gi, ' and')
    .replace(/\band\s+,/gi, 'and').replace(/,\s*,/g, ',')
    .replace(/\s{2,}/g, ' ')
  if (out !== danglingBefore) {
    changes.push('summary grammar gate: dangling and-comma saaf kiya (writer grammar, keyword barkarar)')
  }
  out = out.replace(/\b([a-z]+ing)\s+([a-z]+ing)\b/gi, (m, g1, g2) => {
    const a = g1.toLowerCase(), b = g2.toLowerCase()
    if (!GERUND_VERBS.has(a) || !GERUND_VERBS.has(b)) return m
    if (GERUND_KEEP_FIRST.has(a)) return m
    const stem = a.replace(/ing$/, '')
    if (demanded.some((d) => d.includes(stem) || d.includes(a) ||
        stem.startsWith(d.replace(/(ion|ing|e)$/, '')))) {
      changes.push(`summary grammar gate: double gerund "${m}" -> "${g1} and ${g2}" (JD-demanded shabd barkarar)`)
      return `${g1} and ${g2}`
    }
    if (GENERIC_GERUNDS.has(a)) {
      changes.push(`summary grammar gate: double gerund "${m}" -> "${g2}" (generic process gerund hata, concrete kaam barkarar)`)
      return g2
    }
    changes.push(`summary grammar gate: double gerund "${m}" -> "${g1} and ${g2}"`)
    return `${g1} and ${g2}`
  })
  // ", and X, and Y" -> ", X, and Y"
  out = out.replace(/,\s+and\s+([^,.;]{2,40}?),\s+and\s+/gi, (m, x) => {
    changes.push(`summary grammar gate: repeated conjunction chain saaf ("${m.trim()}")`)
    return `, ${x.trim()}, and `
  })
  // "A and B and C" noun list -> "A, B, and C". Segments 1-3
  // shabd, verb/digit/preposition andar nahi, taaki verb clause
  // ya "reporting analytics across health insurance" jaisi lambi
  // phrase galti se list na bane.
  const segOk = (seg) => {
    const words = seg.trim().split(/\s+/)
    if (words.length < 1 || words.length > 3) return false
    if (/\d/.test(seg)) return false
    if (words.some((w) => SUMMARY_VERBS.has(w.toLowerCase()) ||
      /(ing|ed)$/i.test(w) ||
      /^(across|in|for|with|through|via|using|including|covering|to|of|on|at|by)$/i.test(w))) return false
    return true
  }
  // Anchored pass: list preposition/comma/colon ke baad shuru
  // hoti hai ("across health insurance and medical claims and
  // clinical operations", "in SQL and Python and Power BI").
  // Anchor bina regex lamba pehla segment pakad leta tha
  // ("KPIs across health insurance") aur asli list miss hoti thi.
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

// (3) Headline canonical exact term: proved fuller tool ka exact
// naam headline mein ("Spring" -> "Spring Boot" jab bullet/wall
// mein Spring Boot proved hai; Spring MVC/Security alag tool
// hain, nahi chhoote). Canonical casing bhi exact. Kuch invent
// nahi: full term proved na ho to segment waisa hi rehta hai.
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
  // proved tools: headline segment partial ho aur fuller term
  // proved ho to issue; summary/bullet/wall mein canonical term
  // ka galat case ho to issue. Distinct sub-tool (Spring MVC)
  // issue nahi hai.
  const issues = []
  const bulletText = summaryBulletProof(resume)
  const wall = (resume.skills || []).map((sk) =>
    typeof sk === 'string' ? sk : sk.name).filter(Boolean).join(' | ')
  const proved = `${bulletText} | ${wall} | ${resume.summary || ''}`
  for (const seg of (resume.headline || '').split('|').map((x) => x.trim()).slice(1)) {
    const canon = canonicalHeadlineSegment(seg, proved)
    if (canon !== seg) issues.push(`headline "${seg}" canonical exact term "${canon}" nahi hai`)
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
    changes.push(`headline canonical exact term: "${before}" -> "${resume.headline}" (proved fuller term, coverage barkarar)`)
  }
}

// (4) Alias expansion in skills wall, first occurrence only:
// claimed acronym ke saath full form jodo — match surface badhta
// hai, kuch girta nahi. Expansion pehle se resume mein ho to
// dohra nahi. Page overflow guard: zyada se zyada 6 expansion,
// kul jode gaye chars cap ke andar; headline/summary wala
// acronym pehle (recruiter wahi pehle padhta hai).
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
      if (name.includes('(')) return false // pehle se expansion/detail hai
      // Bare acronym ya slash pair (ETL/ELT) first occurrence.
      return name === acro || name.split('/').map((x) => x.trim()).includes(acro)
    })
    if (idx < 0) continue
    const name = nameOf(skills[idx]).trim()
    let expanded
    if (name === acro) {
      expanded = `${acro} (${full})`
    } else {
      // Slash pair: dono hisse ek saath expand karo, ek hi baar.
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
    changes.push(`skills wall alias expansion (first occurrence): "${name}" -> "${expanded}" (match surface joda, kuch hataya nahi)`)
  }
  resume.skills = skills
}

// (5) Contact/date normalization: ek phone format, lowercase
// email, ek date separator. Renderer bhi enforce karta hai
// (pythonDocxGenerator), ye JSON-level saafai hai taaki har
// surface (header/contact/candidate) ek jaisa dikhe.
const MONTH_ABBR = { january: 'Jan', february: 'Feb', march: 'Mar',
  april: 'Apr', may: 'May', june: 'Jun', july: 'Jul', august: 'Aug',
  september: 'Sep', sept: 'Sep', october: 'Oct', november: 'Nov',
  december: 'Dec', jan: 'Jan', feb: 'Feb', mar: 'Mar', apr: 'Apr',
  jun: 'Jun', jul: 'Jul', aug: 'Aug', sep: 'Sep', oct: 'Oct',
  nov: 'Nov', dec: 'Dec' }
export function normalizeDateRange(value) {
  let s = String(value || '').trim()
  if (!s) return s
  // MM/YYYY -> Mon YYYY
  s = s.replace(/\b(0?[1-9]|1[0-2])\/(\d{4})\b/g, (m, mm, yyyy) =>
    `${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Number(mm) - 1]} ${yyyy}`)
  // Full month -> Mon
  s = s.replace(/\b(January|February|March|April|June|July|August|September|Sept|October|November|December)\.?\s+(\d{4})\b/gi,
    (m, mon, yyyy) => `${MONTH_ABBR[mon.toLowerCase()]} ${yyyy}`)
  s = s.replace(/\b(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\.?\s+(\d{4})\b/g,
    (m, mon, yyyy) => `${MONTH_ABBR[mon.toLowerCase()]} ${yyyy}`)
  // Ek separator: " - " (en/em dash, "to", bina-space hyphen)
  s = s.replace(/\s*(?:–|—)\s*/g, ' - ')
  s = s.replace(/(\d{4}|Present|Current)\s+to\s+(?=[A-Za-z]{3,9}\s+\d{4}|Present|Current|\d{4})/gi, '$1 - ')
  s = s.replace(/(\d{4})-([A-Za-z]{3,9}\s+\d{4}|Present)/g, '$1 - $2')
  s = s.replace(/\bpresent\b/gi, 'Present').replace(/\bcurrent\b/gi, 'Present')
  return s.replace(/\s{2,}/g, ' ').trim()
}
export function formatPhone(raw, location = '') {
  const s = String(raw || '').trim()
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
  return s // samajh na aaye to jaisa hai waisa, invent nahi
}
export function asciiNormalizeUri(value) {
  return String(value || '')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\s+/g, '')
    .trim()
}
export function normalizeContactAndDates(resume, changes = []) {
  const contactOf = (obj) => (obj && typeof obj === 'object' ? obj : null)
  const contacts = [contactOf(resume.candidate?.contact), contactOf(resume.contact)].filter(Boolean)
  // Contact vs header takraav (pre-final tod-phod B): writer ne
  // contact.linkedin 'wrong-person-xyz' aur email domain 'gmial.com'
  // kar diya, header line mein sahi slug/email tha — phir bhi galat
  // URI chhap gaya kyunki renderer contact ko jeet deta hai. Niyam
  // general hai: do source alag hon to candidate ke naam se milta
  // slug/email jeetega; email mein jaana-maana domain typo
  // (gmial/gamil/hotmial jaisa) haarega; barabar hon to contact
  // waisa hi (naya link ho sakta hai). Ek hi source ho to kuch
  // invent nahi hota — woh named limit hai, prep verify ka kaam.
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
          const msg = `contact reconciliation: writer ${field} "${cur}" header ke sahi "${headerValue}" se badla (naam/domain saboot header ke paksh mein; galat URI chhapne se bacha)`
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
      const msg = `contact normalization: phone ek format ("${c.phone}" -> "${formatPhone(c.phone, c.location || location)}")`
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
          changes.push(`date normalization (${sec}): "${item[k]}" -> "${normalizeDateRange(item[k])}" (ek separator/format)`)
          item[k] = normalizeDateRange(item[k])
        }
      }
    }
  }
  return resume
}

// (1) Link-annotation gate (JSON level; renderer PDF annotation
// level par bhi gate lagata hai): har contact email/LinkedIn
// clickable hona chahiye, URI ASCII-normalized, URI slug ==
// display slug. Bare "LinkedIn" label bina URL ke flag hota
// hai — URL invent nahi hota.
export function validateContactLinks(resume) {
  const issues = []
  const c = resume.candidate?.contact || resume.contact || {}
  const email = c.email || resume.candidate?.email || resume.email || ''
  const linkedin = c.linkedin || resume.candidate?.linkedin || resume.linkedin || ''
  if (email) {
    if (email !== email.toLowerCase()) issues.push(`email lowercase nahi: ${email}`)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) issues.push(`email shape galat: ${email}`)
  }
  if (linkedin) {
    const uri = asciiNormalizeUri(linkedin)
    if (/[^\x00-\x7F]/.test(linkedin)) issues.push(`LinkedIn URI ASCII nahi (non-breaking hyphen jaisa character): ${linkedin}`)
    const slug = uri.match(/linkedin\.com\/in\/([^/?#]+)/i)?.[1]
    if (/^linkedin$/i.test(uri.trim())) {
      issues.push('LinkedIn sirf bare label hai, URL nahi — clickable annotation ban hi nahi sakta (URL invent nahi hoga, candidate se maango)')
    } else if (!slug) {
      issues.push(`LinkedIn slug nahi mila: ${linkedin}`)
    } else {
      const display = uri.replace(/^https?:\/\/(?:www\.)?/i, '').replace(/\/$/, '')
      const displaySlug = display.match(/linkedin\.com\/in\/([^/?#]+)/i)?.[1]
      if (displaySlug !== slug) issues.push(`URI slug "${slug}" != display slug "${displaySlug}"`)
    }
  }
  return { ok: issues.length === 0, issues }
}

// (6) Summary quantified-proof slot: summary mein metric/scope
// proof na ho aur strongest recent (current role) bullet mein
// metric/scope ho to ek proof sentence summary mein — hedge
// (estimated/contributing/helping/approximately) bilkul waisa
// hi, kabhi upgrade nahi. Current role mein metric na ho to
// verified scope only (current bullet ke acronym/standard jo
// summary mein nahi hain); purane role ka metric recent proof
// bana kar nahi chipkaya jaata, kuch invent nahi hota.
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
  // Pehla segment scale noun ke baad lamba ho to wahi kaato
  // ("50+ legacy JSP pages in HR Connect and Flagscape with...")
  // — named system/tool bullet mein barkarar rehta hai.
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
  // Secondary parallel verb bhi summary voice (third person):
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
  // Strongest recent bullet (ordering ke baad pehla hi sabse
  // majboot hai; yahan dobara strength se chuno taaki gate
  // order par nirbhar na rahe).
  const ranked = bullets.map((b, i) => ({ b, i, ...bulletStrength(b) }))
    .sort((a, b2) => b2.tier - a.tier || b2.score - a.score || a.i - b2.i)
  const strongest = ranked[0]
  let proof = null
  if (strongest && strongest.tier >= 2 && SUMMARY_METRIC_RE.test(strongest.b)) {
    proof = proofSentenceFromBullet(strongest.b)
    changes.push(`summary quantified-proof slot: summary mein metric nahi tha, strongest recent bullet ka proof joda ("${proof.slice(0, 90)}..."; hedge jaisa tha waisa, purana metric recent nahi banaya)`)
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
    changes.push(`summary quantified-proof slot: current role mein metric nahi, verified scope joda ("${proof}"; purane role ka metric recent proof nahi banaya, kuch invent nahi)`)
  }
  // Scope proof summary ke aakhri sentence mein clause banke ghusta
  // hai ('Current scope includes...HIPAA' alag tail awkward tha —
  // Claude catch). Metric proof apna sentence rakhta hai.
  if (proof.startsWith('covering ')) {
    const tailM = summary.match(/\s+(Currently (?:learning|exploring|studying)\b[^.]*\.)\s*$/i)
    const core = tailM ? summary.slice(0, tailM.index).trim() : summary.trim()
    const merged = `${core.replace(/\.?\s*$/, '')}, ${proof}.`
    return tailM ? `${merged} ${tailM[1].trim()}` : merged
  }
  // Honest learning tail aakhir mein hi rehta hai (diluter ban
  // rejected hai) — proof usse pehle lagta hai.
  const tail = summary.match(/\s+(Currently (?:learning|exploring|studying)\b[^.]*\.)\s*$/i)
  if (tail) {
    return `${summary.slice(0, tail.index).trim()} ${proof} ${tail[1].trim()}`
  }
  return `${summary.replace(/\s+$/, '')} ${proof}`
}

// Claimed-skills merge-back (Groq live tod-phod, 23 Dec 2026):
// writer 59 claimed skills mein se sirf 17 lauta, polish ko sirf
// wahi 17 mile — 'claimed kept' guard sirf jo mila use bachata
// tha, original claimed list polish tak pahunchi hi nahi thi.
// Ab source input ki claimed list code mein wall mein wapas
// merge hoti hai; writer patla output de to bhi wall patla nahi
// hoga, kisi bhi candidate ke liye. Sirf duplicate aur basic
// filler (JD-demanded na ho to) girta hai. Proof gap prep verify.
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
  if (added) changes.push(`claimed-skills merge-back: writer output se gayab ${added} candidate-claimed skill wall mein wapas (USP guard, proof gap prep verify mein)`)
  return added
}

// JD-demanded merge (Groq live2 coverage 8/10): demanded skill
// writer/claimed dono se gayab ho sakta hai (Process Improvement,
// Statistics claimed list mein the hi nahi, N mein harness input
// se aaye the). Bullet evidence ho to wall mein wapas — evidence
// bina invent nahi hoga, prep verify mein jayega.
const JD_EVIDENCE = {
  'process improvement': /automat|streamlin|manual effort|manual reporting|reduc\w+ .*effort/i,
  'statistics': /statistical|regression|t-test|hypothesis/i,
  'inventory management': /inventory/i,
  'demand planning': /demand forecast|forecasting models/i,
}
export function mergeJdDemandedSkills(resume, jdDemandedSkills, changes = [], opts = {}) {
  // UNCONFIRMED JD SKILL GUARD (Team2, 24 Dec 2026): JD label
  // sirf JD se aaya hai to wall mein nahi jayega — 66/100
  // candidates mein unconfirmed JD skill wall mein ghus raha tha
  // (bullet mein shabd milna hi kaafi tha). Wall mein sirf
  // QA-confirmed ya candidate-claimed skill; baaki prep-verify
  // list mein (candidate confirm kare to wall + coverage).
  // Candidate ki apni wall kabhi nahi kategi — ye sirf
  // system-added unconfirmed ko rokta hai (USP wall up).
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
      // JD-only: wall nahi, prep-verify. Bullet evidence hai to
      // confirm karna aasan hai — question mein wohi poochho.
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
  if (added) changes.push(`JD-demanded merge: QA-confirmed/claimed ${added} demanded skill wall mein wapas (coverage guard, invent nahi)`)
  if (prepVerify.length) changes.push(`JD-demanded unconfirmed ${prepVerify.length} skill wall mein NAHI gaye, prep-verify mein (confirm ho to wall)`)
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

export function polishResume(input, { jdDemandedSkills = [], claimedSkills = null, confirmedSkills = null } = {}) {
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
  // v17/M skill-proof weave: sirf candidate-claimed skill, sirf wahi
  // bullet jiska kaam use support karta hai, idempotent.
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
      'DAX proof: Power BI dashboard bullet mein weave (candidate-claimed skill)')
  }
  // v18/N: abstract skill phrase front-load NAHI. Pehle se laga
  // 'Drive process improvement by automating X' natural roop mein
  // wapas ('Automate X'); skill skills-list mein rehti hai.
  weave(/^Drive process improvement by (\w+)ing\b/i,
    (t) => t.replace(/^Drive process improvement by (\w+)ing\b/i,
      (m, stem) => stem.charAt(0).toUpperCase() + stem.slice(1) + 'e'),
    'Process Improvement front-load hata: bullet natural (skill list mein barkarar)')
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
    // Guard change (Aditya, 23 Dec 2026 IST): candidate-claimed
    // skill bullet saboot na ho to bhi wall mein rahegi — search
    // gate USP hai. Saboot ki kami prep-doc verify mein jaati hai
    // (resumePlaceholders claimed_skill_proof). Sirf basic filler
    // (upar BASIC_SKILLS) girta hai, woh bhi JD-demanded ho to nahi.
    return true
  })
  changes.push(`skills trimmed ${before} -> ${resume.skills.length} (basic filler out unless JD-demanded; claimed skills kept, proof gap prep verify mein)`)
  fixYearsClaim(resume, changes)
  polishHeadline(resume, changes, jdDemandedSkills)
  canonicalizeHeadline(resume, changes)
  shrinkDuplicates(resume, changes,
    (resume.skills || []).map((sk) => typeof sk === 'string' ? sk : sk.name).filter(Boolean))
  orderBulletsByStrength(resume, changes)
  // Five-critic gates summary par sabse aakhir mein: grammar
  // gate phir quantified-proof slot (proof sentence grammar
  // gate se dobara nahi guzarta, bullet se seedha aata hai).
  resume.summary = fixSummaryGrammar(resume.summary, changes, jdDemandedSkills)
  resume.summary = addSummaryProofSlot(resume, changes)
  resume.summary = ensureSummaryYearsAndStandout(resume, changes)
  enrichThinResume(resume, changes)
  expandSkillAliases(resume, changes)
  normalizeContactAndDates(resume, changes)
  // Pre-final five-critic read (23 Dec 2026 IST): ek bullet bina
  // terminal period ke render hua ('...with UX designers') jabki
  // baaki ~100 bullets period par khatm hote hain — recruiter ko
  // unfinished lagta hai. Har experience/project bullet ko period
  // par band karo; placeholder bracket / quote / existing terminal
  // punctuation wale bullets untouched (draft X detection safe).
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
export default polishResume
