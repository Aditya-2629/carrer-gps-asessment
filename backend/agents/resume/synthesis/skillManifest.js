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
const normKey = (s) => clean(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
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
  if (paren && normKey(paren).split(' ').join(' ').includes(ka)) return true
  if (normKey(baseName(b)) === ka) return true
  // Slash compound: "Agile" inside "Agile/Scrum".
  if (String(b).includes('/') && normKey(b).split(' ').includes(ka)) return true
  // Qualified form: "Excel" inside "Advanced Excel".
  if (kb.endsWith(` ${ka}`) && /^(advanced|expert|proficient)\b/i.test(b)) return true
  return false
}

export function buildSkillManifest(rawSkills = []) {
  const items = []
  for (const s of Array.isArray(rawSkills) ? rawSkills : []) {
    const name = clean(typeof s === 'string' ? s : (s?.name || s?.skill || ''))
    if (!name) continue
    const category = clean(typeof s === 'string' ? '' : (s?.category || ''))
    items.push({ name, category })
  }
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
