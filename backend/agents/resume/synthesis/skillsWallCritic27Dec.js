// Skills wall critic piggyback (Aditya 27 Dec 2026 IST, audit Point 8):
// the LLM critic on the wall was 0% — categorizedSkills was never
// sent in the critic call at all. The completeness gate is strong (the wall never
// falls), the quality gate was empty: is the category right or not,
// proven-first order, dump category, everything stuffed into one category.
// Piggyback rule: NO separate LLM call. Code measures here, the packet goes in the same
// rewrite-critic call (buildCriticMessages), the fix in the same fix round.
// USP-VETO HARDCORE: never cut the wall — the critic can only
// change category/order; code will veto a trim/cut fix,
// and a fix applies only when every skill is exact once, names verbatim,
// count the same (manifest verify). Otherwise old wall rollback + flag.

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

// Code measure: dump category, breaking proven-first order, 60%+ of the wall
// in one category (dump-like), duplicate skill. Proven = it is in a bullet.
export function measureSkillsWall({ categorizedSkills = {}, bullets = [] } = {}) {
  const entries = wallEntries(categorizedSkills)
  const total = entries.reduce((n, e) => n + e.names.length, 0)
  const bulletText = (bullets || []) // Round75: array bullet text proven-skill fake tha
    .map((b) => (typeof b === 'string' ? b : [b?.rewritten, b?.original, b?.text].find((v) => typeof v === 'string') || ''))
    .join('\n').toLowerCase()
  // Round81: boundary-aware proven check — substring made "Java"
  // proven by "JavaScript", "Go" by "going", "SQL" by "MySQL", and
  // single-letter R/C could never be proven. Symbol skills (C++,
  // C#) match literally with non-word edges.
  const escRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const mentions = (phrase) => phrase.length >= 1 &&
    new RegExp(`(?<![a-z0-9+#])${escRe(phrase)}(?![a-z0-9+#])`, 'i').test(bulletText)
  const isProven = (name) => {
    const core = norm(name).replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim()
    if (mentions(core)) return true
    // Verify11 Lane B: a versioned wall label is proven by its
    // unversioned name in a bullet — "Bootstrap 4.x/5.x (Migration
    // Experience)" with "migration from Bootstrap 4.x to 5.x" in
    // the bullet read unproven, so proven "Responsive Design"
    // after it raised a false skills_wall_order review. Strip
    // version tokens (4.x/5.x, 7.x, 19, ES6+) only; the remaining
    // phrase must still match whole ("Microsoft Azure" and
    // "React Router" stay unproven without that exact phrase).
    const unversioned = core.split(' ')
      .filter((w) => !/^(?:\d+(?:\.(?:\d+|x))*x?(?:\/\d+(?:\.(?:\d+|x))*x?)?|es\d+\+?|v\d+)$/i.test(w))
      .join(' ').trim()
    return unversioned.length >= 1 && unversioned !== core
      && mentions(unversioned)
  }
  const issues = []
  const seen = new Map()
  for (const e of entries) {
    if (DUMP_RE.test(e.category) && !/core (skills|competencies)/i.test(e.category))
      issues.push({ type: 'skills_wall_dump_category', severity: 'review', bulletId: null,
        detail: `Skills wall category "${e.category}" is a dump label (${e.names.length} skills) — the recruiter sees a list, not expertise.`,
        fix: `Put the skills of "${e.category}" into named domain/tool groups (such as Healthcare Domain, Data Platforms & Pipelines). Do not cut even one skill, only change the category.` })
    if (total >= 8 && e.names.length / total > 0.6 && entries.length > 1)
      issues.push({ type: 'skills_wall_imbalance', severity: 'review', bulletId: null,
        detail: `${Math.round((100 * e.names.length) / total)}% of the skills wall is in a single category "${e.category}" (${e.names.length}/${total}).`,
        fix: `Split "${e.category}" into 2-3 named groups so scan-ability improves. The wall count will stay the same; not even one skill will be reduced.` })
    // Proven-first: if a proven skill comes after an unproven one, the order is broken.
    let seenUnproven = null
    for (const name of e.names) {
      if (!isProven(name)) { if (!seenUnproven) seenUnproven = name }
      else if (seenUnproven) {
        issues.push({ type: 'skills_wall_order', severity: 'review', bulletId: null,
          detail: `In category "${e.category}", bullet-proven "${name}" is after unproven "${seenUnproven}" — proven should come first.`,
          fix: `In "${e.category}", put proven skills first ("${name}" before "${seenUnproven}"). Change only the order, do not cut any skill.` })
        break
      }
    }
    for (const name of e.names) {
      const k = norm(name)
      if (seen.has(k)) issues.push({ type: 'skills_wall_duplicate', severity: 'review', bulletId: null,
        detail: `Skill "${name}" appears twice in the wall ("${seen.get(k)}" and "${e.category}").`,
        fix: `Keep "${name}" in only one category; remove the duplicate, not the actual skill.` })
      else seen.set(k, e.category)
    }
  }
  return { entries, total, categoryCount: entries.length,
    provenCount: entries.flatMap((e) => e.names).filter(isProven).length,
    issues }
}

// Compact packet for the critic call — this is the piggyback.
export function skillsWallCriticPacket(measure) {
  if (!measure || !measure.total) return null
  return {
    totalSkills: measure.total,
    provenSkills: measure.provenCount,
    categories: measure.entries.map((e) => ({ category: e.category, skills: e.names })),
    codeIssues: measure.issues.map((i) => i.type),
  }
}

// USP-veto: if a critic fix says trim/cut/shorten the wall, veto the issue
// itself — the wall will never be cut, whatever the critic says.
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

// Fix apply + manifest verify: the fixed wall applies only when the skill set
// is exactly the same (every name verbatim once, count the same). Otherwise
// rollback: old wall + flag. Only changing category/order is allowed.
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
      reason: `wall set changed (lost: ${[...new Set(lost)].join(', ') || '0'}; added: ${[...new Set(added)].join(', ') || '0'}; count ${before.length}->${after.length}) — USP veto, old wall rollback` }
  const wall = Object.fromEntries(afterEntries.map((e) => [e.category, e.names]))
  return { applied: true, wall, reason: 'category/order fix, wall set exactly the same' }
}
