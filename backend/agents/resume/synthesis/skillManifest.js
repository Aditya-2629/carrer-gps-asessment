/**
 * Claimed-skills manifest (23 Dec 2026, Aditya: guard-saved is not a
 * final state — the writer itself must return the complete wall).
 *
 * Root causes this fixes at source:
 *  - claimed list reached the writer in mixed shapes (categorized
 *    objects + bare strings appended at the end); bare strings were
 *    read as "missing skills" and dropped under the bullet-only rule.
 *  - no count anywhere, so neither writer nor code could verify
 *    completeness before the merge-back guard.
 *  - alias/parenthetical duplicates (SQL vs "SQL (CTEs, ...)",
 *    Agile vs Agile/Scrum, Power Query inside "Power BI (DAX, Power
 *    Query)") made an exact-count demand impossible; the writer
 *    deduped them and looked like it dropped skills.
 *
 * Code now canonicalizes first: one numbered manifest, uniform
 * {n, name, category}, aliases recorded (search text survives inside
 * the richer form), count + checksum for verification. The writer
 * echoes names verbatim; validation compares sets BEFORE the guard
 * and triggers a targeted repair listing only the missing names.
 */

// Round77: comment ne NBSP/space .replace chain nigal liya tha — chain wapas, asal wall salamat.
const clean = (s) => (typeof s === 'string' ? s : '').replace(/[\u00A0\u202F\u2007]/g, ' ').replace(/\s{2,}/g, ' ').trim()
// Round81 (parser/wall audit): +/# are part of the skill identity —
// C, C++ and C# (F vs F#) collapsed to one key and the wall silently
// lost two claimed languages. Dot kept too (.NET vs NET, Node.js).
const normKey = (s) => clean(s).toLowerCase().replace(/[^a-z0-9+#.]+/g, ' ').replace(/\s+/g, ' ').trim()
const baseName = (s) => clean(s).replace(/\s*\([^)]*\)\s*/g, '').trim()

// Named groups only (overnight round 3, route 5): a dump label
// ("Additional Skills") announces unproven; the same wall terms
// under a named domain/tool group read as organised expertise.
// Count is invariant — this only names the group. Order matters:
// domain groups before generic tool groups.
const CATEGORY_HINTS = [
  [/hipaa|medicaid|medicare|hedis|payer|claims|clinical|ehr|emr|prior authoriz|eligibility/i, 'Healthcare Domain'],
  [/recruiting|onboarding|headcount|attrition|payroll|benefits administration|hris|workday|\bats\b/i, 'HR Operations'],
  [/variance analysis|budget|financial|fp&a|general ledger|month-end/i, 'Finance & Analysis'],
  [/inventory|supply chain|demand planning|manufacturing|\berp\b|warehouse|replenishment|procurement|supplier|\bmrp\b|s&op|\bsap\b|s\/4hana|oracle scm|\botif\b|3pl|\bewm\b/i, 'Supply Chain & Operations'],
  [/power bi|tableau|excel|looker|qlik/i, 'BI & Reporting'],
  [/pipedrive|hubspot|salesforce|\bcrm\b|pipeline hygiene|territory/i, 'CRM & Sales Tools'],
  [/requirements gathering|stakeholder|\bbrd\b|\bfrd\b|user stor|use cases?|acceptance criteria|process mapping|workflow analysis|visio/i, 'Business Analysis & Process'],
  [/snowflake|airflow|dbt|databricks|bigquery|redshift|\betl\b|\belt\b|data pipeline/i, 'Data Platforms & Pipelines'],
  [/react|angular|vue|node\.?js|typescript|javascript|\bjava\b|spring|rest api|\bapis?\b|full[-\s]?stack|frontend|backend/i, 'Software Development'],
  [/process improvement|workflow|root[-\s]?cause|requirements|stakeholder|agile|scrum|uat/i, 'Tools & Practices'],
  [/statistics|machine learning|data visualization|data modeling|forecasting|regression|\beda\b|cohort/i, 'Analytics'],
  [/generative ai|\bllm\b|\brag\b|prompt/i, 'AI (Project)'],
  [/\bsql\b|python|database|mysql|postgres|mongodb/i, 'Programming & Databases'],
]
/**
 * Named category for a skill, or null when no taxonomy hint fits.
 * Never returns a dump label; callers fall back to
 * 'Tools & Practices', never 'Additional Skills' and never the
 * first existing category (that dumped unmatched skills into an
 * unrelated group).
 */
export function inferSkillCategory(name, existingCats = []) {
  for (const [re, cat] of CATEGORY_HINTS) {
    if (clean(name) && re.test(clean(name))) { // Round66
      const match = (Array.isArray(existingCats) ? existingCats : []).find((c) => typeof c === 'string' && c.toLowerCase() === cat.toLowerCase())
      return match || cat
    }
  }
  return null
}
const inferCategory = (name, existingCats) =>
  inferSkillCategory(name, existingCats) || 'Tools & Practices'

/** Is `a` already contained in richer entry `b` (alias/duplicate)? */
function containedIn(a, b) {
  const ka = normKey(a); const kb = normKey(b)
  if (!ka || ka === kb) return true
  // Parenthetical detail: "Power Query" inside "Power BI (DAX, Power Query)",
  // bare base: "SQL" vs "SQL (CTEs, ...)".
  const paren = String(b).match(/\(([^)]*)\)/)?.[1] || ''
  // Exact parenthetical-part containment only: "Power" is not covered
  // by "Excel (Power Query)" — token/substring match dropped it.
  if (paren && paren.split(/[,/]/).some((part) => normKey(part) === ka)) return true
  if (normKey(baseName(b)) === ka) return true
  // Slash compound: "Agile" inside "Agile/Scrum".
  if (String(b).includes('/') && ` ${normKey(b)} `.includes(` ${ka} `)) return true
  // Qualified form: "Excel" inside "Advanced Excel".
  if (kb.endsWith(` ${ka}`) && /^(advanced|expert|proficient)\b/i.test(b)) return true
  return false
}

/**
 * Every claimed-skill shape the pipeline actually produces, expanded
 * to flat {name, category}: bare strings (paren-aware split, so
 * "Excel (Power Query, Power Pivot)" stays one claimed skill),
 * {name|skill, category}, {category, items[]}, {category, skills[]},
 * and the category->names object map. Before this, the items/skills
 * shapes read as nameless and the manifest count was 0 — the writer
 * was never told those claimed skills existed (wall loss at source).
 */
export function expandClaimedSkills(rawSkills = []) {
  const out = []
  const push = (name, category = '') => {
    const n = clean(name)
    if (n) out.push({ name: n, category: clean(category) })
  }
  const splitTop = (text) => {
    const parts = []
    let depth = 0; let buf = ''
    for (const ch of String(text || '')) {
      if (ch === '(') depth++
      if (ch === ')') depth = Math.max(0, depth - 1)
      if (depth === 0 && ',;|'.includes(ch)) { parts.push(buf); buf = '' } else buf += ch
    }
    parts.push(buf)
    return parts.map((p) => p.trim()).filter(Boolean)
  }
  const visit = (s, category = '') => {
    if (typeof s === 'string') { splitTop(s).forEach((n) => push(n, category)); return }
    if (!s || typeof s !== 'object') return
    const cat = clean(s.category || category)
    const list = Array.isArray(s.items) ? s.items : (Array.isArray(s.skills) ? s.skills : null)
    if (list) { list.forEach((item) => visit(item, cat)); return }
    push(s.name || s.skill || '', cat)
  }
  if (Array.isArray(rawSkills)) rawSkills.forEach((s) => visit(s))
  else if (rawSkills && typeof rawSkills === 'object')
    Object.entries(rawSkills).forEach(([cat, list]) =>
      (Array.isArray(list) ? list : [list]).forEach((s) => visit(s, cat)))
  return out
}

export function buildSkillManifest(rawSkills = []) {
  const items = expandClaimedSkills(rawSkills)
  const existingCats = [...new Set(items.map((i) => i.category).filter(Boolean))]
  const entries = []
  const aliases = []
  for (const item of items) {
    // Richer existing entry already covers this name -> alias, not a drop.
    const cover = entries.find((e) => containedIn(item.name, e.name))
    if (cover) { aliases.push({ alias: item.name, coveredBy: cover.name }); continue }
    // This entry is richer than an earlier bare one -> replace it.
    const bareIdx = entries.findIndex((e) => containedIn(e.name, item.name) && normKey(e.name) !== normKey(item.name))
    if (bareIdx >= 0) {
      aliases.push({ alias: entries[bareIdx].name, coveredBy: item.name })
      entries[bareIdx] = { name: item.name, category: item.category || entries[bareIdx].category }
      continue
    }
    entries.push({ name: item.name, category: item.category || inferCategory(item.name, existingCats) })
  }
  const numbered = entries.map((e, i) => ({ n: i + 1, name: e.name, category: e.category || inferCategory(e.name, existingCats) }))
  const checksum = numbered.reduce((h, e) => ((h * 31) + [...normKey(e.name)].reduce((a, c) => a + c.charCodeAt(0), 0)) >>> 0, 7).toString(16)
  return {
    count: numbered.length,
    checksum,
    entries: numbered,
    aliases,
    rawCount: items.length,
    instruction: `categorizedSkills must contain ALL ${numbered.length} manifest skills (brief.skillManifest.entries), each name echoed verbatim exactly once under its manifest category (categories may merge only if every name survives). Set categorizedSkillsCount=${numbered.length} and skillsChecksum="${checksum}". Count your entries before answering; a shortened wall is a failed answer. Aliases in brief.skillManifest.aliases are already covered by their richer form — do not add them separately.`,
  }
}

/** Compare writer categorizedSkills against manifest, BEFORE any guard. */
export function auditWriterSkills(categorizedSkills, manifest) {
  const flat = categorizedSkills && typeof categorizedSkills === 'object'
    ? Object.values(categorizedSkills).flat().map((s) => clean(s)).filter(Boolean)
    : []
  const writerKeys = new Map(flat.map((s) => [normKey(s), s]))
  const missing = manifest.entries.filter((e) => !writerKeys.has(normKey(e.name))).map((e) => e.name)
  const manifestKeys = new Set(manifest.entries.map((e) => normKey(e.name)))
  const extra = flat.filter((s) => !manifestKeys.has(normKey(s)))
  return {
    manifestCount: manifest.count,
    writerCount: flat.length,
    missing,
    extra,
    completeBeforeGuard: missing.length === 0,
  }
}

/**
 * Claimed-skills wall guarantee (Lane C, 28 Dec 2026): a claimed
 * skill never drops, whatever the writer/critic/dedupe did.
 * Presence is EXACT textual presence — the name itself, the name
 * inside a parenthetical expansion ("Power Query" inside
 * "Excel (Power Query, Power Pivot)"), a slash-compound part
 * ("UAT" in "SIT/UAT Support"), or base+all parenthetical parts
 * present separately. Synonym/parent equivalence is NOT presence:
 * wall "Power Query" does not keep claimed "Excel", wall
 * "BigQuery" does not keep claimed "GCP", wall "UAT" does not keep
 * claimed "Acceptance Criteria" — that false-present check is how
 * claimed skills disappeared while every guard reported success.
 * Missing claimed skills (including parenthetical sub-skills whose
 * richer form lost its parenthetical) are re-added under their
 * original/inferred category; nothing is ever removed here.
 */
const parenParts = (name) => {
  const m = String(name || '').match(/\(([^)]*)\)/)
  return m ? m[1].split(/[,/]/).map((p) => clean(p)).filter(Boolean) : []
}
export function skillPresentInWall(name, wallNames = []) {
  const target = normKey(name)
  if (!target) return true
  const names = (Array.isArray(wallNames) ? wallNames : []).filter((n) => typeof n === 'string')
  for (const w of names) {
    if (normKey(w) === target) return true
    if (parenParts(w).some((p) => normKey(p) === target)) return true
    if (w.includes('/') && ` ${normKey(w)} `.includes(` ${target} `)) return true
    if (normKey(baseName(w)) === target && !parenParts(name).length) return true
  }
  // Richer claimed form kept as base + every parenthetical part.
  const parts = parenParts(name)
  if (parts.length && skillPresentInWall(baseName(name), names)
    && parts.every((p) => skillPresentInWall(p, names))) return true
  return false
}

/**
 * Standalone wall presence (Lane B six-verify 28 Dec): a claimed
 * skill buried only inside a parenthetical/slash compound
 * ("Power Query" in "Power BI (DAX, Power Query)", "BigQuery" in
 * "Google Cloud Platform (BigQuery, Cloud SQL)", "UAT" in
 * "Salesforce (UAT)") read as skills_wall_loss to the deterministic
 * critic and held Haswanth/Sahil/Deepanjan, and recruiter search
 * sees no exact wall term. The final wall lock therefore requires
 * a standalone entry (or base + every parenthetical part present
 * separately); sub-part-only presence re-adds the claimed skill as
 * its own wall entry. Nothing is removed; the richer compound
 * stays too.
 */
export function skillStandaloneInWall(name, wallNames = []) {
  const target = normKey(name)
  if (!target) return true
  const names = (Array.isArray(wallNames) ? wallNames : []).filter((n) => typeof n === 'string')
  if (names.some((w) => normKey(w) === target)) return true
  const parts = parenParts(name)
  if (parts.length && skillStandaloneInWall(baseName(name), names)
    && parts.every((p) => skillStandaloneInWall(p, names))) return true
  return false
}

export function ensureClaimedSkillsInWall(categorizedSkills, rawClaimed = []) {
  const claimed = expandClaimedSkills(rawClaimed)
  const wall = {}
  if (categorizedSkills && typeof categorizedSkills === 'object' && !Array.isArray(categorizedSkills)) {
    for (const [cat, list] of Object.entries(categorizedSkills)) {
      const names = (Array.isArray(list) ? list : [])
        .map((n) => clean(typeof n === 'string' ? n : (n?.name || ''))).filter(Boolean)
      if (names.length) {
        const key = /^(general|additional( skills)?|other( skills)?|miscellaneous|misc|various)$/i.test(clean(cat))
          ? 'Tools & Practices' : (clean(cat) || 'Tools & Practices')
        wall[key] = [...(wall[key] || []), ...names]
      }
    }
  }
  const added = []
  let checked = 0
  const addUnit = (unit) => {
    // A dump label (General/Additional/Other) is never re-added as-is:
    // same skills, named group (wall-critic rule), count invariant.
    const declared = /^(general|additional( skills)?|other( skills)?|miscellaneous|misc|various)$/i.test(unit.category || '')
      ? '' : unit.category
    const cat = declared
      || inferSkillCategory(unit.name, Object.keys(wall))
      || 'Tools & Practices'
    wall[cat] = wall[cat] || []
    wall[cat].push(unit.name)
    added.push(unit.name)
  }
  for (const c of claimed) {
    checked++
    const wallNames = () => Object.values(wall).flat()
    if (skillStandaloneInWall(c.name, wallNames())) continue
    const parts = parenParts(c.name)
    if (parts.length && skillStandaloneInWall(baseName(c.name), wallNames())) {
      // Base survived, parenthetical was stripped: re-add only the
      // missing sub-skills standalone (no duplicate richer pair).
      for (const sub of parts) {
        checked++
        if (!skillStandaloneInWall(sub, wallNames())) addUnit({ name: sub, category: c.category })
      }
    } else addUnit(c)
  }
  return { categorizedSkills: wall, added, checked }
}
