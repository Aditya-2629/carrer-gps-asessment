// Skills wall critic piggyback (Aditya 27 Dec 2026 IST, audit Point 8):
// wall par LLM critic 0% tha — categorizedSkills critic call mein
// bheja hi nahi jata tha. Completeness gate mazboot hai (wall kabhi
// girti nahi), quality gate khaali tha: category sahi hai ya nahi,
// proven-first order, dump category, ek category mein sab ghusa hua.
// Piggyback rule: alag LLM call NAHI. Code naap yahan, packet usi
// rewrite-critic call mein (buildCriticMessages), fix usi fix round
// mein. USP-VETO HARDCORE: wall kabhi mat kaato — critic sirf
// category/order badal sakta hai; trim/cut wala fix code veto karega,
// aur fix apply tabhi hoga jab har skill exact ek baar, naam verbatim,
// count wahi ho (manifest verify). Warna purani wall rollback + flag.

const norm = (s) => String(s || '').toLowerCase().replace(/\*\*/g, '').trim()
const DUMP_RE = /^(additional|other|miscellaneous|misc|general|various|core)?\s*(skills?|competencies|tools?|technologies)?$/i

export function wallEntries(categorizedSkills = {}) {
  if (!categorizedSkills || typeof categorizedSkills !== 'object') return []
  return Object.entries(categorizedSkills).map(([category, names]) => ({
    category: String(category || '').trim(),
    names: (Array.isArray(names) ? names : [])
      .map((n) => String(typeof n === 'string' ? n : n?.name || '').replace(/\*\*/g, '').trim())
      .filter(Boolean),
  })).filter((e) => e.category && e.names.length)
}

// Code naap: dump category, proven-first order todna, ek category mein
// 60%+ wall (dump jaisa), duplicate skill. Proven = bullet mein hai.
export function measureSkillsWall({ categorizedSkills = {}, bullets = [] } = {}) {
  const entries = wallEntries(categorizedSkills)
  const total = entries.reduce((n, e) => n + e.names.length, 0)
  const bulletText = (bullets || [])
    .map((b) => (typeof b === 'string' ? b : b?.rewritten || b?.original || b?.text || ''))
    .join('\n').toLowerCase()
  const isProven = (name) => {
    const core = norm(name).replace(/\s*\([^)]*\)\s*/g, ' ').trim()
    return core.length >= 2 && bulletText.includes(core)
  }
  const issues = []
  const seen = new Map()
  for (const e of entries) {
    if (DUMP_RE.test(e.category) && !/core (skills|competencies)/i.test(e.category))
      issues.push({ type: 'skills_wall_dump_category', severity: 'review', bulletId: null,
        detail: `Skills wall category "${e.category}" dump label hai (${e.names.length} skill) — recruiter ko expertise nahi, list dikhti hai.`,
        fix: `"${e.category}" ke skill named domain/tool groups mein rakho (jaise Healthcare Domain, Data Platforms & Pipelines). Ek bhi skill mat kaato, sirf category badlo.` })
    if (total >= 8 && e.names.length / total > 0.6 && entries.length > 1)
      issues.push({ type: 'skills_wall_imbalance', severity: 'review', bulletId: null,
        detail: `Skills wall ka ${Math.round((100 * e.names.length) / total)}% ek hi category "${e.category}" mein hai (${e.names.length}/${total}).`,
        fix: `"${e.category}" ko 2-3 named groups mein baanto taaki scan-ability bade. Wall count wahi rahega, skill ek bhi kam nahi hoga.` })
    // Proven-first: unproven ke baad proven aaye to order toda.
    let seenUnproven = null
    for (const name of e.names) {
      if (!isProven(name)) { if (!seenUnproven) seenUnproven = name }
      else if (seenUnproven) {
        issues.push({ type: 'skills_wall_order', severity: 'review', bulletId: null,
          detail: `Category "${e.category}" mein bullet-proven "${name}" bina-proof "${seenUnproven}" ke baad hai — proven pehle hona chahiye.`,
          fix: `"${e.category}" mein proven skill pehle rakho ("${name}" ko "${seenUnproven}" se pehle). Order hi badlo, skill mat kaato.` })
        break
      }
    }
    for (const name of e.names) {
      const k = norm(name)
      if (seen.has(k)) issues.push({ type: 'skills_wall_duplicate', severity: 'review', bulletId: null,
        detail: `Skill "${name}" wall mein do baar hai ("${seen.get(k)}" aur "${e.category}").`,
        fix: `"${name}" ek hi category mein rakho; duplicate hatao, asal skill nahi.` })
      else seen.set(k, e.category)
    }
  }
  return { entries, total, categoryCount: entries.length,
    provenCount: entries.flatMap((e) => e.names).filter(isProven).length,
    issues }
}

// Critic call ke liye compact packet — yahi piggyback hai.
export function skillsWallCriticPacket(measure) {
  if (!measure || !measure.total) return null
  return {
    totalSkills: measure.total,
    provenSkills: measure.provenCount,
    categories: measure.entries.map((e) => ({ category: e.category, skills: e.names })),
    codeIssues: measure.issues.map((i) => i.type),
  }
}

// USP-veto: critic fix wall trim/cut/shorten keh raha ho to issue hi
// veto — wall kabhi nahi kategi, chahe critic kahe.
const WALL_CUT_RE = /\b(remove|cut|trim|delete|drop|shorten|reduce|limit)\b[^.]{0,60}\b(skills? wall|skills? section|wall|skills? list|categor)/i
export function vetoWallCutIssues(issues = []) {
  const kept = []
  const vetoed = []
  for (const issue of issues || []) {
    const text = `${issue?.type || ''} ${issue?.detail || ''} ${issue?.fix || ''}`
    if (WALL_CUT_RE.test(text) && !/duplicate/i.test(text)) vetoed.push(issue)
    else kept.push(issue)
  }
  return { kept, vetoed }
}

// Fix apply + manifest verify: fixed wall tabhi lagegi jab skill set
// exact wahi ho (har naam verbatim ek baar, count wahi). Warna
// rollback: purani wall + flag. Category/order badalna hi allowed hai.
export function applySkillsWallFix(currentWall = {}, fixedWall = null) {
  if (!fixedWall || typeof fixedWall !== 'object' || Array.isArray(fixedWall))
    return { applied: false, wall: currentWall, reason: 'no_fixed_wall' }
  const before = wallEntries(currentWall).flatMap((e) => e.names)
  const afterEntries = wallEntries(fixedWall)
  const after = afterEntries.flatMap((e) => e.names)
  const countOf = (arr) => arr.reduce((m, n) => m.set(norm(n), (m.get(norm(n)) || 0) + 1), new Map())
  const bMap = countOf(before)
  const aMap = countOf(after)
  const lost = before.filter((n) => (aMap.get(norm(n)) || 0) < (bMap.get(norm(n)) || 0))
  const added = after.filter((n) => (bMap.get(norm(n)) || 0) < (aMap.get(norm(n)) || 0))
  if (lost.length || added.length || after.length !== before.length)
    return { applied: false, wall: currentWall, rolledBack: true,
      reason: `wall set badla (lost: ${[...new Set(lost)].join(', ') || '0'}; added: ${[...new Set(added)].join(', ') || '0'}; count ${before.length}->${after.length}) — USP veto, purani wall rollback` }
  const wall = Object.fromEntries(afterEntries.map((e) => [e.category, e.names]))
  return { applied: true, wall, reason: 'category/order fix, wall set exact wahi' }
}
