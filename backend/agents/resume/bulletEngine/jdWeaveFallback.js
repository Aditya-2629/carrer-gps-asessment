/**
 * JD missing-skill weave CODE FALLBACK (24 Dec 2026, USP up).
 *
 * Problem (RERATE2): the writer model (in stand-in, and sometimes live too)
 * simply did not weave missing JD skills into bullets —
 * wovenAfter 0% for every user, even when an anchor bullet existed. JD
 * coverage is the USP; the whole USP should not fall on a writer omission.
 *
 * This fallback runs AFTER the writer and weaves only the skill
 * that the bullet-engine weave plan already gave the `weave_anchor`
 * lane (anchorScore >= 2 on the original bullet, domain gate
 * pass, max 1 new skill per bullet, prep-doc-only / secondary-note
 * never). Named-tool skills (Snowflake, dbt, Tableau...) stay blocked by the strict
 * anchor — if the tool name/mechanism is not in the bullet,
 * code does NOT invent tool usage. A weave always
 * goes with suggested_unverified + needsConfirmation + prep disclosure
 * (proofReport defaultAllowedWoven); proven coverage
 * (`after`) does not rise from this — only the wovenAfter lane rises.
 *
 * The clause is a natural work-clause for mapped generic labels;
 * an unmapped label is woven only when a clause can be built from the anchor token,
 * otherwise it stays in the prep-doc lane (not padding staple).
 */
import { skillSense } from './anchorScore.js'
import { applyInventedOutcomeGuard } from './bulletGuards.js'
import { extractClaimAtoms } from '../../../utils/traceabilityGuard.js'
import { WEAVE_TARGET } from './weavePlanner.js'
import {
  shippedRewriteAliasesOf, resolveShippedRewriteText,
  syncShippedRewriteAliases,
} from '../../../utils/emptyRewriteGuard.js'

// Lane B six-verify: the old SKILLS_ROW_LABELS block (process
// improvement / data visualization / statistics) skipped anchored
// assignments the planner had already anchor-checked — Deepanjan
// Data Visualization and Sahil Process improvement stayed unwoven
// although their anchor bullets carry dashboard/streamlining work.
// Wall presence is not bullet proof (USP); an anchored label weaves
// like any other, an unanchored one never reaches here.

// Natural clause per generic label family (universal, not candidate-
// specific). The clause names the bullet's own work;
// the skill comes as part of that work, not as a separate claim.
const CLAUSE_BY_SKILL = new Map(Object.entries({
  'hedis': ', covering HEDIS quality measures in the payer reporting',
  'icd-10': ', with ICD-10 denial patterns in the claims reporting',
  'a/b testing': ', applying A/B testing readouts for the funnel work',
  'system design': ', drawing on system design decisions behind the APIs',
  'uat': ', bringing UAT checks against the workflow requirements',
  'brd': ', using BRD documentation for the workflow requirements',
  'acceptance criteria': ', covering acceptance criteria for the workflow requirements',
  'territory planning': ', with territory planning in the pipeline reporting',
  'forecasting': ', applying forecasting in this reporting cycle',
  'crm': ', drawing on CRM pipeline hygiene in this reporting',
  'hris': ', bringing HRIS reporting for hiring and onboarding',
  'benefits administration': ', using benefits administration in the onboarding operations',
  'financial modeling': ', covering financial modeling in the variance and budget work',
  'budgeting': ', with budgeting in the monthly variance tracking',
  'demand planning': ', applying demand planning in the inventory reporting',
  'inventory management': ', drawing on inventory management in the replenishment reporting',
  'variance analysis': ', bringing variance analysis into the budget tracking',
  'data modeling': ', using data modeling for the reporting tables',
  'data quality': ', covering data quality checks before reporting',
  'root cause analysis': ', with root cause analysis of the exceptions found',
  'requirements gathering': ', applying requirements gathering with the stakeholders',
  'stakeholder management': ', drawing on stakeholder management across the reporting cycle',
  // 28 Dec 2026 (Alekya run): these anchored generic labels were
  // skipped as no_natural_clause, so wovenTotal stayed at 2 even
  // though the plan had assigned them anchor bullets.
  'troubleshooting': ', troubleshooting the production issues that came up',
  'debugging': ', debugging the defects found along the way',
  'test automation': ', covering test automation for the regression checks in this work',
  'ci/cd': ', with CI/CD pipelines for the deployment work',
  'json': ', applying JSON payloads in the REST API work',
  'etl': ', drawing on ETL processing in the data pipeline work',
  'data pipelines': ', bringing data pipelines into the ingestion work',
  'automation': ', using automation of the manual steps in this workflow',
  'agile': ', covering Agile delivery across the sprint work',
  'scrum': ', with Scrum ceremonies across the sprint work',
  // Alekya verify run 2 (28 Dec 2026): both were anchored assignments
  // the writer skipped / only declared, then fallback skipped them
  // for lack of a clause — wovenTotal stayed far below target.
  'code reviews': ', applying code reviews before release',
  'code review': ', applying code reviews before release',
  'technical documentation': ', documenting the work for the team in technical documentation',
  // Proper-name skills keep their casing mid-clause (28 Dec 2026
  // verify3: generic clause shipped ", including spring Framework").
  'spring framework': ', using Spring Framework in the service layer',
  'spring boot': ', covering Spring Boot in the service layer',
}))

// Clause-append length cap (28 Dec 2026): an appended clause ships
// WHOLE or not at all. Past ~340 chars (~3 lines) the bullet is
// already in bullet_too_long review territory and preview/DOCX
// truncation can cut the clause mid-word (", including spring
// Framewo...") — garble must never ship. Over-cap appends are
// skipped: the skill stays wall-only + prep-verify with an honest
// flag, never a truncated half-clause.
export const WEAVE_APPEND_MAX_CHARS = 340

// Proper-name skill words whose casing is never sentence-cased away.
const PROPER_SKILL_WORDS = new Set([
  'spring', 'react', 'angular', 'vue', 'java', 'python', 'kubernetes',
  'docker', 'aws', 'azure', 'gcp', 'node.js', 'typescript', 'javascript',
  'postgresql', 'mysql', 'mongodb', 'redis', 'kafka', 'jenkins', 'git',
  'github', 'gitlab', 'terraform', 'snowflake', 'tableau', 'salesforce',
  'hibernate', 'maven', 'gradle', 'selenium', 'jest', 'webpack', 'redux',
  'express', 'django', 'flask', 'fastapi', 'laravel', 'rails', 'php',
  'kotlin', 'swift', 'golang', 'rust', 'scala', 'spark', 'airflow', 'dbt',
  'graphql', 'elasticsearch', 'linux', 'windows', 'bash', 'jpa', 'html',
  'css', 'sql', 'nosql', 'json', 'xml', 'rest', 'api', 'apis',
])

/**
 * Clause for an anchored assignment. Mapped labels use their natural
 * work-clause; any other label that already passed the anchor check
 * (sense >= 2 on the ORIGINAL bullet, strict tool anchor included —
 * a named tool the bullet does not name never reaches here) gets a
 * contextual clause naming the skill inside the bullet's own work.
 * Lane B six-verify: the old generic ", including X as part of this
 * work" shipped on 11 bullets across five resumes — one machine
 * template everywhere. The clause now varies by template (rotated
 * deterministically per skill+bullet, never repeating a template
 * already used in the same fallback run when avoidable) and names
 * the bullet's actual work context (reporting / dashboard / API /
 * claims / inventory / deployment ...), so it reads candidate-
 * written, not stapled. Writer omission must not silently drop an
 * anchored assignment just because nobody hand-wrote its clause.
 * Wall-only / prep_doc_only skills never reach this function.
 */
const CLAUSE_CONTEXTS = [
  [/\bdashboard|\bkpi\b|\bchart/i, 'dashboard'],
  [/\breport/i, 'reporting'],
  [/\bclaims?\b|\bpayer\b|\bmedicaid\b|\bmedicare\b/i, 'claims'],
  [/\binventory|\bwarehouse|\bsupply chain|\bprocurement/i, 'inventory'],
  [/\bfrontend|\breact\b|\bangular\b|\bui\b/i, 'frontend'],
  [/\bapi|\bmicroservice|\bbackend/i, 'API'],
  [/\bsecurity|\bauthentication|\bcompliance|\baudit|\bgovernance/i, 'compliance'],
  [/\btest|\buat\b|\bdefect|\bqa\b|\blogging|\bwinston/i, 'testing'],
  [/\bdeploy|\bci\/cd\b|\bkubernetes|\bdocker/i, 'deployment'],
  [/\bmigrat|\bgo-live\b|\bimplementation/i, 'implementation'],
  [/\bforecast|\bbudget|\bvariance|\bfinanc/i, 'planning'],
  [/\bstakeholder|\brequirement/i, 'stakeholder'],
  [/\bdata\b|\bsql\b|\bdatabase|\bmongodb/i, 'data'],
  [/\bpipeline|\betl\b|\bingest/i, 'data pipeline'],
]
const CLAUSE_TEMPLATES = [
  (label, ctx) => `, applying ${label} in the ${ctx} work`,
  (label, ctx) => `, with ${label} built into the ${ctx} workflow`,
  (label, ctx) => `, covering ${label} across the ${ctx} work`,
  (label, ctx) => `, drawing on ${label} in the ${ctx} work`,
  (label, ctx) => `, bringing ${label} into the ${ctx} work`,
  (label, ctx) => `, using ${label} for the ${ctx} side of the work`,
]
export function weaveClauseForSkill(skill, { bulletText = '', bulletId = '', avoidTemplates = null } = {}) {
  const mapped = CLAUSE_BY_SKILL.get(String(skill).toLowerCase())
  if (mapped) return { clause: mapped, templateId: `mapped:${String(skill).toLowerCase()}` }
  // Proper-name / acronym / CamelCase skills keep their exact casing
  // ("Spring Framework", never "spring Framework"); purely generic
  // Title-Case labels read naturally lower-cased mid-clause
  // ("Data Governance" -> "data governance").
  const words = String(skill).split(/\s+/)
  const hasProper = words.some((w) =>
    PROPER_SKILL_WORDS.has(w.toLowerCase()) || /[A-Z]{2,}/.test(w) ||
    /[a-z][A-Z]|[+#.]/.test(w))
  const label = hasProper
    ? skill
    : words.map((w) => (/^[A-Z]{2,}$/.test(w) ? w : w.toLowerCase())).join(' ')
  const ctx = (CLAUSE_CONTEXTS.find(([re]) => re.test(bulletText)) || [null, 'core'])[1]
  const seed = [...`${skill}|${bulletId}`].reduce((h, c) => ((h * 31) + c.charCodeAt(0)) >>> 0, 7)
  let idx = seed % CLAUSE_TEMPLATES.length
  if (avoidTemplates && avoidTemplates.size < CLAUSE_TEMPLATES.length) {
    for (let k = 0; k < CLAUSE_TEMPLATES.length; k += 1) {
      const cand = (idx + k) % CLAUSE_TEMPLATES.length
      if (!avoidTemplates.has(cand)) { idx = cand; break }
    }
  }
  return { clause: CLAUSE_TEMPLATES[idx](label, ctx), templateId: idx }
}
function clauseForSkill(skill, opts) {
  return weaveClauseForSkill(skill, opts).clause
}

const s73 = (v) => (typeof v === 'string' ? v : '') // Round73 array skill/bullet coercion se asal JD weave nahi
const presentIn = (skill, text) => {
  if (!s73(skill) || !s73(text)) return false
  // CSS family: CSS3 in the text already carries CSS (and vice versa);
  // appending the other spelling would be a duplicate claim.
  if (/^css3?$/i.test(skill.trim())) return /(?<![A-Za-z0-9])css3?(?![A-Za-z0-9])/i.test(text)
  const esc = String(skill).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\s+/g, '[\\s\\-_/]+')
  return new RegExp(`(?<![A-Za-z0-9])${esc}(?![A-Za-z0-9])`, 'i')
    .test(String(text || ''))
}

const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  .replace(/\s+/g, '[\\s\\-_/]+')

/**
 * Shipped-text truth for one skill on one bullet (verify6): the
 * skill counts only when present in EVERY canonical shipped alias
 * consumers read (proposedRewrite / rewrittenText /
 * readyToUseRewrite / rewritten / rewrite / improved) and in any
 * other non-empty shipped alias present. An empty/null canonical
 * alias (scorecard-suppressed rewrite=null beside a clause in
 * proposedRewrite) is missing shipped text: a rewrite-only
 * consumer ships the original, so the gate counts 0 until assembly
 * sync stamps every alias. `text`/`original` are the before-text
 * on audit entries, never proof.
 */
const CANONICAL_SHIPPED_FIELDS = [
  'proposedRewrite', 'rewrittenText', 'readyToUseRewrite',
  'rewritten', 'rewrite', 'improved',
]
export function skillInShippedText(skill, bullet) {
  const aliases = shippedRewriteAliasesOf(bullet)
  const byField = new Map(aliases.map((a) => [a.field, a.text]))
  const fieldsPresent = []
  const fieldsMissing = []
  for (const field of CANONICAL_SHIPPED_FIELDS) {
    const text = byField.get(field)
    ;(text && presentIn(skill, text) ? fieldsPresent : fieldsMissing).push(field)
  }
  for (const { field, text } of aliases) {
    if (CANONICAL_SHIPPED_FIELDS.includes(field)) continue
    ;(presentIn(skill, text) ? fieldsPresent : fieldsMissing).push(field)
  }
  return {
    present: fieldsMissing.length === 0,
    presentInSomeAlias: fieldsPresent.length > 0,
    fieldsPresent,
    fieldsMissing,
  }
}

/** Grammar cleanup after a skill mention is cut out of a bullet. */
function cleanAfterStrip(text) {
  let t = String(text || '')
  // Verify13: bare strip of "AWS" from "AWS-hosted" shipped
  // "on an -hosted MERN stack". A dangling hyphen fragment is
  // never a word: drop "-hosted" / trailing "word-" remnants.
  t = t.replace(/(^|\s)[-–—][A-Za-z][A-Za-z]*\b/g, '$1')
  t = t.replace(/\b([A-Za-z]+)-(?=\s|[.;,]|$)/g, '$1')
  t = t.replace(/\s+-\s+/g, ' ')
  t = t.replace(/\(\s*\)/g, ' ') // empty parens left behind
  t = t.replace(/\s+([,.;:])/g, '$1')
  t = t.replace(/,\s*,+/g, ',')
  t = t.replace(/,\s*(?:and|or)\s*,/gi, ',')
  // Two-item list left with an Oxford comma: "React, and Node".
  t = t.replace(/^([^,.;]*),\s+(and|or)\s+/i, '$1 $2 ')
  t = t.replace(/\b(?:and|or)\s*([.;])/gi, '$1')
  t = t.replace(/,\s*([.;])/g, '$1')
  t = t.replace(/\b(?:with|using|via|through|on|in|for|by|to)\s*([.;])/gi, '$1')
  t = t.replace(/^\s*(?:and|or|,\s*)+/i, '')
  // Article agreement after a compound cut: "an AWS-hosted MERN"
  // -> "a MERN", "a Azure-hosted API" -> "an API". Initialisms
  // pronounced with a vowel sound take "an" (API, SQL, AWS, ML);
  // pronounceable ones take "a" (MERN, REST, UI, SaaS).
  const AN_INITIALISMS = new Set(['api','aws','sql','ml','ai','hr','html','css','xml','etl','uat','sla','sso','oauth'])
  const A_INITIALISMS = new Set(['mern','mean','rest','ui','ux','saas','json','yaml','seo','crm','erp','hipaa','wcag'])
  t = t.replace(/\b(a|an)\s+([A-Za-z][A-Za-z0-9]*)/gi, (m, art, word) => {
    const w = word.toLowerCase()
    let want
    if (AN_INITIALISMS.has(w)) want = 'an'
    else if (A_INITIALISMS.has(w)) want = 'a'
    else if (/^(hour|honest|honour|honor|heir)/.test(w)) want = 'an'
    else if (/^(uni|use|user|eu|one|once)/.test(w)) want = 'a'
    else want = /^[aeiou]/.test(w) ? 'an' : 'a'
    if (art.toLowerCase() === want) return m
    return (art[0] === 'A' ? want[0].toUpperCase() + want.slice(1) : want) + ' ' + word
  })
  t = t.replace(/\s{2,}/g, ' ').trim()
  if (t && /^[a-z]/.test(t)) t = t.charAt(0).toUpperCase() + t.slice(1)
  return t
}

function stripLooksClean(text, skill) {
  if (!text || presentIn(skill, text)) return false
  if (text.split(/\s+/).filter(Boolean).length < 3) return false
  return !/,\s*,|,\s*[.;]|\s[,.;]|\b(?:and|or|with|using|via|through)\s*[.;]|\(\s*\)|\s{2,}|(^|\s)-[A-Za-z]|\b[A-Za-z]+-(?=\s|[.;,]|$)|\s-\s|-\s*[.;,]/.test(text)
}

/**
 * Remove one woven skill mention/clause from bullet text, grammar
 * clean. Clause-append form first (", including AWS as part of this
 * work."), then verb/prep form ("used AWS,", "using AWS"), list
 * forms ("React, AWS, and Node" / "React and AWS"), hyphenated
 * ("AWS-based"), then the bare mention. Returns the cleaned text,
 * or null when no clean cut exists (caller reverts to the original
 * bullet — a false claim never ships either way).
 */
export function stripSkillMention(text, skill) {
  const src = s73(text)
  if (!src || !s73(skill) || !presentIn(skill, src)) return null
  const sk = escapeRe(skill.trim())
  // Sentence-subject weave ("; REST APIs enable seamless
  // integration", 28 Dec 2026 Lane A): cutting the subject leaves
  // a verb-initial fragment ("; enable seamless integration") —
  // no clean cut, caller reverts to the original bullet instead
  // of shipping garble. A list subject ("; SQL, Python and Excel
  // were used") still cuts cleanly via the list patterns below.
  // Verb-object weave ("embed Data Visualization for stakeholder
  // insight", 28 Dec 2026 Lane A): cutting the object leaves
  // "embed for stakeholder insight" garble — no clean cut, caller
  // reverts to the original bullet.
  // Natural weave clause (Lane B): ", applying X in the reporting
  // work." / ", with X built into the dashboard workflow." — cut the
  // whole clause, nothing after it, before the object-use guard
  // below would force a revert-to-original.
  const clauseCut = src.replace(new RegExp(
    `\\s*,\\s*(?:applying|covering|drawing on|bringing|using|with)\\s+${sk}(?![A-Za-z0-9])\\b[^.;]*?(?=\\s*[,;]\\s*(?:applying|covering|drawing on|bringing|using|including|with)\\b|[.;]|$)`,
    'gi'), ' ')
  if (clauseCut !== src && !presentIn(skill, clauseCut)) {
    let cut = cleanAfterStrip(clauseCut).replace(/,\s*$/, '.')
    if (/[.;]$/.test(src.trim()) && cut && !/[.;]$/.test(cut)) cut += '.'
    if (stripLooksClean(cut, skill)) return cut
  }
  const objectUse = new RegExp(
    `\\b(?:embed|embedding|apply|applying|leverage|leveraging|utilize|utilizing|incorporate|incorporating|integrate|integrating|showcase|showcasing|demonstrate|demonstrating|highlight|highlighting)\\s+${sk}(?![A-Za-z0-9])\\s+(?:for|to|in|on|with|across|through)\\b`,
    'i')
  if (objectUse.test(src)) return null
  const subjectUse = new RegExp(
    `(?:^|[.;]\\s*)${sk}(?![A-Za-z0-9])\\s+([a-z][a-z-]*)`, 'i').exec(src)
  if (subjectUse && !/^(and|or|as|for|with|using|via|through|in|on|at|to|from|by)$/i
    .test(subjectUse[1])) return null
  // Two-skill compound ("React-Redux"): cutting React would eat
  // Redux too — no clean cut, caller reverts to original.
  if (new RegExp(`(?<![A-Za-z0-9])${sk}-[A-Z]`, 'i').test(src)
    && new RegExp(`(?<![A-Za-z0-9])${sk}-[A-Z][a-z]`).test(src)) return null
  let t = src
  const patterns = [
    // Exact tacked clause first (28 Dec domain-hijack lane): the
    // generic clause form ", including <skill> as part of this
    // work" can sit mid-sentence before a metric clause
    // (", across 15 data feeds"); cutting to the sentence end ate
    // that metric. Cut exactly the tacked clause, nothing after it.
    new RegExp(`\\s*[,;]\\s*including\\s+${sk}\\s+as part of this work(?=\\s*[,.;]|$)`, 'gi'),
    // appended clause: ", including <skill> ... ." — stop at the
    // NEXT ", including X" clause too: stripping false AWS must not
    // eat a following anchored JPA clause (Lane A probe 28 Dec).
    new RegExp(`\\s*,\\s*including\\s+${sk}\\b[^.;]*?(?=\\s*[,;]\\s*including\\b|[.;]|$)`, 'gi'),
    new RegExp(`\\s*;\\s*including\\s+${sk}\\b[^.;]*?(?=\\s*[,;]\\s*including\\b|[.;]|$)`, 'gi'),
    // prep/verb + skill + and/or + real tool: "using AWS and
    // Docker" -> "using Docker" (cut skill+conjunction only, keep
    // the prep; cutting prep+skill left "services and Docker").
    new RegExp(`(?<=\\b(?:used|using|use|uses|leveraged|leveraging|with|via|through|on|in|for|by)\\s+)${sk}(?![A-Za-z0-9])\\s+(?:and|or)\\s+`, 'gi'),
    // hyphenated adjective: "AWS-based services" -> "services",
    // "an AWS-hosted MERN stack" -> "a MERN stack" (verify13:
    // hosted was missing, bare strip left "-hosted"). Any
    // skill-<word> compound adjective goes whole; the article
    // is re-agreed in cleanAfterStrip.
    new RegExp(`(?<![A-Za-z0-9])${sk}[-–—][a-z]{3,}\\s+`, 'gi'),
    new RegExp(`(?<![A-Za-z0-9])${sk}[-–—][a-z]{3,}(?=[.;,])`, 'gi'),
    // space form: "AWS hosted stack" / "AWS based services"
    new RegExp(`(?<![A-Za-z0-9])${sk}\\s+(?:based|powered|driven|hosted|native|enabled|ready|managed|backed)\\s+`, 'gi'),
    // possessive: "AWS's services" -> "services" handled by bare
    // strip + dangling cleanup only if clean; cut whole phrase
    new RegExp(`(?<![A-Za-z0-9])${sk}['’]s\\s+`, 'gi'),
    // verb/prep + skill, keeping following punctuation flow:
    // "on MERN stack, used AWS, enabled" -> "on MERN stack, enabled"
    new RegExp(`\\b(?:used|using|use|uses|leveraged|leveraging|with|via|through|on|in|for|by)\\s+${sk}(?![A-Za-z0-9])\\s*,\\s*`, 'gi'),
    new RegExp(`\\b(?:used|using|use|uses|leveraged|leveraging|with|via|through|on|in|for|by)\\s+${sk}(?![A-Za-z0-9])`, 'gi'),
    // list forms
    new RegExp(`\\s*,\\s*${sk}(?![A-Za-z0-9])\\s*,`, 'gi'),
    new RegExp(`\\s+and\\s+${sk}(?![A-Za-z0-9])`, 'gi'),
    new RegExp(`(?<![A-Za-z0-9])${sk}(?![A-Za-z0-9])\\s+and\\s+`, 'gi'),
    new RegExp(`\\s*,\\s*${sk}(?![A-Za-z0-9])`, 'gi'),
    // bare mention
    new RegExp(`(?<![A-Za-z0-9])${sk}(?![A-Za-z0-9])`, 'gi'),
  ]
  for (const re of patterns) {
    t = t.replace(re, (m) => (m.includes(',') && /\s*,\s*$/.test(m) ? ', ' : ' '))
    if (!presentIn(skill, t)) break
  }
  t = cleanAfterStrip(t)
  // A trailing comma where the sentence used to continue is dangling.
  t = t.replace(/,\s*$/, '.')
  if (/[.;]$/.test(src.trim()) && t && !/[.;]$/.test(t)) t += '.'
  return stripLooksClean(t, skill) ? t : null
}

/**
 * skill_no_sense strip (28 Dec 2026 verify3): a declared woven skill
 * the code anchor check finds NO sense for in the bullet's original
 * work (false AWS in a HIPAA MERN bullet) is STRIPPED before ship,
 * not merely flagged. Anchored weaves, skills already in the
 * original bullet, and new-added bullets (no original to anchor
 * against) are untouched. The skill leaves addedKeywords /
 * wovenMissingSkills; an admin flag records the strip. If no clean
 * cut exists the bullet reverts to its original text.
 * Returns { bullets, stripped: [{skill, bulletId, reasons, method,
 * before, after, disclosure}] }. Input is not mutated.
 */
export function stripNoSenseWeaves(bullets = []) {
  const list = (Array.isArray(bullets) ? bullets : [])
    .filter((b) => b && typeof b === 'object' && !Array.isArray(b))
    .map((b) => ({ ...b }))
  const stripped = []
  for (const b of list) {
    if (b.isNewAdded) continue
    const original = s73(b.original) || s73(b.originalText)
    if (!original || !shippedRewriteAliasesOf(b).length) continue
    const declared = [...new Set([
      ...(Array.isArray(b.addedKeywords) ? b.addedKeywords : []),
      ...(Array.isArray(b.wovenMissingSkills) ? b.wovenMissingSkills : []),
    ].filter((k) => s73(k).trim()))]
    for (const kw of declared) {
      const skill = kw.trim()
      // Verify6 alias truth: a false weave living only in
      // proposedRewrite/improved (rewritten clean) still ships to
      // consumers reading that alias — strip from the alias that
      // carries it, then sync every alias to the stripped text.
      const carrying = shippedRewriteAliasesOf(b)
        .find(({ text }) => presentIn(skill, text))
      if (!carrying) continue
      if (presentIn(skill, original)) continue // candidate's own skill
      const sense = skillSense(skill, original)
      if (sense.sense) continue // anchored weave: untouched
      const before = carrying.text
      const cut = stripSkillMention(before, skill)
      const after = cut || original
      syncShippedRewriteAliases(b, after)
      const drop = (arr) => (Array.isArray(arr) ? arr : [])
        .filter((k) => s73(k).trim().toLowerCase() !== skill.toLowerCase())
      b.addedKeywords = drop(b.addedKeywords)
      if (Array.isArray(b.wovenMissingSkills)) {
        b.wovenMissingSkills = drop(b.wovenMissingSkills)
        if (!b.wovenMissingSkills.length && b.keywordStatus === 'suggested_unverified') {
          delete b.keywordStatus
          b.needsConfirmation = false
        }
      }
      stripped.push({
        skill, bulletId: b.bulletId || null,
        reasons: sense.reasons, anchorScore: sense.score,
        method: cut ? 'mention_stripped' : 'reverted_to_original',
        before, after,
        disclosure: `"${skill}" was woven into this bullet but the code anchor check found no sense for it in the original work (${(sense.reasons || []).join('; ') || 'no anchor'}); it was stripped before shipping and removed from addedKeywords. Keep it wall-only + prep-verify; do not put it back in a bullet without candidate proof.`,
      })
    }
    // Undeclared tacked-on clause (28 Dec 2026 Lane A): a staple
    // clause (", including X as part of this work." / ", using X."
    // at bullet end) whose skill was never declared bypassed the
    // declared-only strip above and shipped (", using Inventory
    // Management." on a KPI-dashboard bullet). The clause form is
    // the tell, not a skill list: extract X, anchor-check it
    // against the original, strip the clause when sense fails.
    // Anchored or candidate-own skills are left for claim
    // calibration; a clean cut or revert-to-original, never garble.
    for (let guard = 0; guard < 4; guard += 1) {
      // Scan every shipped alias: a tacked clause living only in
      // proposedRewrite ships to consumers reading that alias.
      let carrying = null
      let tacked = null
      for (const alias of shippedRewriteAliasesOf(b)) {
        tacked = [
          /,\s*including\s+(.+?)\s+as part of this work(?=\s*[.;]|$)/i,
          /,\s*(?:using|including)\s+([A-Z][A-Za-z0-9+#./&-]*(?:\s+(?:[A-Z][A-Za-z0-9+#./&-]*|[A-Z]{2,}|\([^)]+\))){0,4})(?=\s*[.;]\s*$|\s*$)/,
          /,\s*(?:applying|covering|drawing on|bringing)\s+(.+?)\s+(?:in|across|into|for)\s+the\s+[a-z ]+?(?:work|workflow)(?=\s*[.;]|$)/i,
          /,\s*with\s+(.+?)\s+built into\s+the\s+[a-z ]+?workflow(?=\s*[.;]|$)/i,
        ].map((re) => re.exec(alias.text)).find(Boolean)
        if (tacked) { carrying = alias; break }
      }
      if (!tacked || !carrying) break
      const skill = tacked[1].trim().replace(/[.;]+$/, '')
      if (!skill || skill.length > 60) break
      if (presentIn(skill, original)) break // candidate's own skill
      const sense = skillSense(skill, original)
      if (sense.sense) break // anchored: calibration lane owns it
      const before = carrying.text
      const cut = stripSkillMention(before, skill)
      const after = cut || original
      syncShippedRewriteAliases(b, after)
      stripped.push({
        skill, bulletId: b.bulletId || null, undeclared: true,
        reasons: sense.reasons, anchorScore: sense.score,
        method: cut ? 'undeclared_clause_stripped' : 'reverted_to_original',
        before, after,
        disclosure: `"${skill}" was tacked onto this bullet in an undeclared clause but the code anchor check found no sense for it in the original work (${(sense.reasons || []).join('; ') || 'no anchor'}); the clause was stripped before shipping. Keep it wall-only + prep-verify; do not put it back in a bullet without candidate proof.`,
      })
      if (!cut) break
    }
  }
  return { bullets: list, stripped }
}

/**
 * Domain-hijack weave strip (28 Dec 2026, hostile-stub hold).
 *
 * SIMPLE DYNAMIC RULE (any candidate / skill / domain, no patches):
 * the weave plan's lane decides where a skill may live.
 * `secondary_note` = the skill's domain is not the main-role domain:
 * wall-only + prep-verify, NEVER a bullet weave — even when a
 * generic anchor word (etl / audit / compliance) makes the sense
 * check pass; sense is not domain proof. If such a skill
 * nevertheless appears in a shipped bullet (declared or
 * undeclared, any shipped alias) and was NOT in the candidate's
 * original bullet, strip the clause/mention cleanly before ship;
 * no clean cut -> revert that bullet to the original. Declarations
 * are removed, the strip is admin-flagged, disposition stays
 * `wall_only_prep_verify`, and a removable weave never holds
 * resume/prep. A true anchored weave (`weave_anchor`) and a
 * candidate-own skill already in the original are untouched.
 * Duplicate plans for one skill: the strongest lane wins
 * (weave_anchor > secondary_note), same as bulletGuards.
 * Returns { bullets, stripped }. Input is not mutated.
 */
export function stripDomainHijackWeaves(bullets = [], weavePlan = {}) {
  const laneRank = { weave_anchor: 3, secondary_note: 2, prep_doc_only: 1, already_proven: 0 }
  const bestPlanBySkill = new Map()
  for (const p of Array.isArray(weavePlan?.plans) ? weavePlan.plans : []) {
    const skill = s73(p?.skill).trim()
    if (!skill) continue
    const key = skill.toLowerCase()
    const prev = bestPlanBySkill.get(key)
    if (!prev || (laneRank[p.lane] ?? 0) > (laneRank[prev.lane] ?? 0)) {
      bestPlanBySkill.set(key, { ...p, skill })
    }
  }
  const hijackPlans = [...bestPlanBySkill.values()]
    .filter((p) => p.lane === 'secondary_note')
  const list = (Array.isArray(bullets) ? bullets : [])
    .filter((b) => b && typeof b === 'object' && !Array.isArray(b))
    .map((b) => ({ ...b }))
  const stripped = []
  if (!hijackPlans.length) return { bullets: list, stripped }
  for (const b of list) {
    if (b.isNewAdded) continue
    const original = s73(b.original) || s73(b.originalText)
    if (!original || !shippedRewriteAliasesOf(b).length) continue
    for (const plan of hijackPlans) {
      const skill = plan.skill
      if (presentIn(skill, original)) continue // candidate's own skill
      const carrying = shippedRewriteAliasesOf(b)
        .find(({ text }) => presentIn(skill, text))
      const declared = [...(Array.isArray(b.addedKeywords) ? b.addedKeywords : []),
        ...(Array.isArray(b.wovenMissingSkills) ? b.wovenMissingSkills : [])]
        .some((k) => s73(k).trim().toLowerCase() === skill.toLowerCase())
      if (!carrying && !declared) continue
      const before = carrying ? carrying.text : resolveShippedRewriteText(b)
      const cut = carrying ? stripSkillMention(before, skill) : before
      const after = cut || original
      if (carrying) syncShippedRewriteAliases(b, after)
      const drop = (arr) => (Array.isArray(arr) ? arr : [])
        .filter((k) => s73(k).trim().toLowerCase() !== skill.toLowerCase())
      b.addedKeywords = drop(b.addedKeywords)
      if (Array.isArray(b.wovenMissingSkills)) {
        b.wovenMissingSkills = drop(b.wovenMissingSkills)
        if (!b.wovenMissingSkills.length && b.keywordStatus === 'suggested_unverified') {
          delete b.keywordStatus
          b.needsConfirmation = false
        }
      }
      stripped.push({
        skill, bulletId: b.bulletId || null,
        kind: 'domain_hijack_weave_stripped',
        lane: 'secondary_note',
        skillDomain: plan.skillDomain || null,
        primaryDomain: weavePlan?.primaryDomain || null,
        disposition: 'wall_only_prep_verify',
        declared,
        method: !carrying ? 'declaration_removed'
          : cut ? 'mention_stripped' : 'reverted_to_original',
        before, after,
        disclosure: `"${skill}" is a secondary-domain note (${plan.skillDomain || 'secondary'} vs primary ${weavePlan?.primaryDomain || 'main role'}), so it was stripped from this bullet before shipping and removed from addedKeywords; it stays skills-wall only + prep-verify. Do not put it back in a main-role bullet without candidate proof of that domain work.`,
      })
    }
  }
  return { bullets: list, stripped }
}

/**
 * bullets: final writer bullets [{bulletId, original, rewritten,
 *   addedKeywords, isNewAdded, ...}]
 * weavePlan: bulletEnginePlan.weavePlan ({plans:[{skill,lane,
 *   anchorBulletId,anchorScore,anchorReasons}]})
 * Returns { bullets, woven: [{skill,bulletId,anchorScore,reasons,
 *   source}], skipped: [{skill,reason}] }
 * Input bullets are not mutated; a copy of the woven bullet is made.
 */
/**
 * Naturalize the machine tacked clause wherever it already sits in
 * shipped text (writer imitation or an older fallback pass):
 * ", including X as part of this work" -> a contextual clause for
 * the same skill, template-rotated across bullets so no two bullets
 * in one resume read stamped. Skill, declaration and anchor truth
 * are unchanged — wording only. Returns { bullets, naturalized }.
 */
export function naturalizeTackedWeaveClauses(bullets = []) {
  const list = (Array.isArray(bullets) ? bullets : [])
    .filter((b) => b && typeof b === 'object' && !Array.isArray(b))
    .map((b) => ({ ...b }))
  const naturalized = []
  const usedTemplates = new Set()
  for (const b of list) {
    for (let guard = 0; guard < 4; guard += 1) {
      const carrying = shippedRewriteAliasesOf(b)
        .find(({ text }) => /,\s*including\s+.+?\s+as part of this work(?=\s*[,.;]|$)/i.test(text))
      if (!carrying) break
      const m = /,\s*including\s+(.+?)\s+as part of this work(?=\s*[,.;]|$)/i.exec(carrying.text)
      const skill = m[1].trim()
      const { clause, templateId } = weaveClauseForSkill(skill, {
        bulletText: s73(b.original) || s73(b.originalText) || carrying.text,
        bulletId: s73(b.bulletId), avoidTemplates: usedTemplates })
      usedTemplates.add(templateId)
      const after = carrying.text.replace(m[0], clause)
      syncShippedRewriteAliases(b, after)
      naturalized.push({ skill, bulletId: b.bulletId || null, before: carrying.text, after })
    }
  }
  return { bullets: list, naturalized }
}

export function applyJdWeaveFallback(bullets = [], weavePlan = {}, { maxWeaves = WEAVE_TARGET } = {}) {
  // Fix 6 first (28 Dec 2026): a writer bullet claiming a new outcome
  // absent from its original/metric plan rolls back to the original
  // before any weave, so the invented phrase never ships and an
  // anchored skill can still be woven onto the safe text below.
  const guard = applyInventedOutcomeGuard(
    (Array.isArray(bullets) ? bullets : []).filter((b) => b && typeof b === 'object' && !Array.isArray(b)),
    { weavePlan })
  // skill_no_sense strip before counting/shipping: a false weave
  // (AWS with no anchor) leaves the bullet text + declarations here,
  // so it can neither ship nor consume weave budget. Anchored
  // weaves are untouched.
  const stripPass = stripNoSenseWeaves(guard.bullets)
  const strippedNoSense = stripPass.stripped
  // Domain-hijack strip (28 Dec): a secondary_note skill the writer
  // wove anyway (sense may pass on a generic word) leaves the bullet
  // + declarations here, before weave counting; wall + prep-verify.
  const hijackPass = stripDomainHijackWeaves(stripPass.bullets, weavePlan)
  const strippedHijack = hijackPass.stripped
  const naturalizePass = naturalizeTackedWeaveClauses(hijackPass.bullets)
  const list = naturalizePass.bullets
  const byId = new Map(list.filter((b) => s73(b.bulletId)).map((b) => [b.bulletId, b]))
  const woven = []
  const skipped = []
  // Enforce assignments whichever shape the caller carries: full
  // plans, or the skillAssignments + wallOnlyPrepVerify summary.
  const plans = (Array.isArray(weavePlan?.plans) && weavePlan.plans.length)
    ? weavePlan.plans
    : [
      ...(Array.isArray(weavePlan?.skillAssignments) ? weavePlan.skillAssignments : [])
        .map((a) => ({ skill: a?.skill, lane: 'weave_anchor', anchorBulletId: a?.bulletId })),
      ...(Array.isArray(weavePlan?.wallOnlyPrepVerify) ? weavePlan.wallOnlyPrepVerify : [])
        .map((w) => ({ skill: w?.skill, lane: w?.lane || 'prep_doc_only' })),
    ]
  const planSkillKeys = new Set(plans
    .map((pl) => s73(pl?.skill).trim().toLowerCase()).filter(Boolean))
  // Writer weaves count toward the target ONLY when anchored: the
  // skill is a planned missing/prove skill, present in the rewrite,
  // and anchorScore on the ORIGINAL bullet passes (sense >= 2, not
  // blocked). An unanchored writer weave (AWS with no anchor) counts
  // for nothing here and is reported, never topped up by force.
  const anchoredWriterWeaves = []
  const unanchoredWriterWeaves = []
  const alreadyWovenMissing = new Set()
  for (const b of list) {
    const declared = [...new Set([
      ...(Array.isArray(b.wovenMissingSkills) ? b.wovenMissingSkills : []),
      ...(Array.isArray(b.addedKeywords) ? b.addedKeywords : []),
    ].filter((k) => s73(k)))]
    for (const kw of declared) {
      if (!planSkillKeys.has(kw.trim().toLowerCase())) continue
      // Verify6: writer weave may live in only one alias
      // (proposedRewrite) while rewritten/text ship without it.
      // Repair the divergence first — stamp the carrying alias into
      // every shipped alias — then count only shipped-text truth.
      const shipped = skillInShippedText(kw, b)
      if (!shipped.presentInSomeAlias) continue
      if (!shipped.present) {
        const carrying = shippedRewriteAliasesOf(b)
          .find(({ text }) => presentIn(kw, text))
        if (carrying) syncShippedRewriteAliases(b, carrying.text)
      }
      if (!skillInShippedText(kw, b).present) continue
      // Already in the ORIGINAL bullet = candidate-proven, not a
      // weave: counting it inflates wovenTotal and starves real
      // weaves of budget (Lane A probe 28 Dec). Mark woven so the
      // plan does not re-weave it elsewhere, count nothing.
      if (presentIn(kw, s73(b.original) || s73(b.originalText))) {
        alreadyWovenMissing.add(kw.toLowerCase())
        continue
      }
      const sense = skillSense(kw, s73(b.original) || s73(b.originalText))
      if (sense.sense) {
        anchoredWriterWeaves.push({
          skill: kw, bulletId: b.bulletId, anchorScore: sense.score,
          reasons: sense.reasons, source: 'writer_anchored',
        })
        alreadyWovenMissing.add(kw.toLowerCase())
      } else {
        unanchoredWriterWeaves.push({
          skill: kw, bulletId: b.bulletId, anchorScore: sense.score,
          reasons: sense.reasons, source: 'writer_unanchored_not_counted',
        })
      }
    }
  }
  // Fill only the remaining space to the target (default 6 anchored
  // weaves); anchored candidates beyond that are not stuffed in.
  // Budget counts distinct skills: the same skill woven by the
  // writer into two bullets is one wovenTotal count, so it must
  // consume one slot — otherwise an anchored candidate is skipped
  // weave_budget_reached at total 5 (Lane A probe 28 Dec).
  let budget = Math.max(0, maxWeaves - new Set(
    anchoredWriterWeaves.map((w) => s73(w.skill).trim().toLowerCase())).size)
  const wovenSkillKeys = new Set(alreadyWovenMissing)
  const usedBullets = new Set(anchoredWriterWeaves.map((w) => s73(w.bulletId)))
  const usedClauseTemplates = new Set()

  // Decision #2 (Sprint 1): clause stapling is DISABLED. Unwoven JD skills
  // go ONLY to Skills Wall + Prep Doc (honest gap note), never stapled into bullets.
  const appendAnchoredWeave = (_bullet, skill) => ({
    ok: false,
    reason: 'clause_stapling_disabled_wall_only',
    bulletChars: 0,
    cap: WEAVE_APPEND_MAX_CHARS,
    skill,
  })
  const recordAppendSkip = (skill, bullet, res) => {
    skipped.push({
      skill, bulletId: bullet?.bulletId || null, reason: res.reason,
      disposition: 'wall_only_prep_verify',
      bulletChars: res.bulletChars, cap: res.cap,
      disclosure: `"${skill}" was NOT stapled into a bullet (Decision #2: no clause stapling). It remains in the Skills Wall + Prep Doc as an honest gap note until confirmed in a real work example.`,
    })
  }

  for (const plan of plans) {
    const skill = s73(plan?.skill).trim()
    if (!skill) continue
    if (plan.lane !== 'weave_anchor' || !s73(plan.anchorBulletId)) {
      if (plan.lane === 'prep_doc_only' || plan.lane === 'secondary_note') {
        skipped.push({ skill, reason: plan.lane, disposition: 'wall_only_prep_verify' })
      }
      continue
    }
    if (wovenSkillKeys.has(skill.toLowerCase())) {
      skipped.push({ skill, reason: 'skill_already_woven' }); continue }
    if (budget <= 0) { skipped.push({ skill, reason: 'weave_budget_reached' }); continue }
    const bullet = byId.get(plan.anchorBulletId)
    if (!bullet || bullet.isNewAdded) {
      skipped.push({ skill, reason: 'anchor_bullet_missing_or_new' }); continue
    }
    // Code fallback only on a paid-experience bullet: a missing-skill claim on a project bullet
    // is the weakest proof; if the writer does it that is a different matter,
    // code itself does not push a claim into a project.
    if (/^projects?$/i.test(s73(bullet.section))) {
      skipped.push({ skill, reason: 'project_anchor_code_fallback_skips' }); continue
    }
    if (usedBullets.has(s73(bullet.bulletId))) {
      skipped.push({ skill, reason: 'anchor_bullet_already_carries_new_skill' }); continue
    }
    const original = s73(bullet.original) || s73(bullet.originalText)
    const rewritten = resolveShippedRewriteText(bullet)
    if (!rewritten || skillInShippedText(skill, bullet).presentInSomeAlias ||
        presentIn(skill, original)) {
      skipped.push({ skill, reason: 'already_present' }); continue
    }
    // Sense check again on the original (the plan may be old;
    // the strict tool anchor stops invention here too).
    const sense = skillSense(skill, original)
    if (!sense.sense) {
      skipped.push({ skill, reason: 'anchor_sense_failed', reasons: sense.reasons }); continue
    }
    const res = appendAnchoredWeave(bullet, skill, sense, 'code_fallback_anchored')
    if (!res.ok) recordAppendSkip(skill, bullet, res)
  }

  // Pass 2 (wovenTotal gate): still below target and an anchored
  // assignment was blocked only because its assigned bullet was
  // unavailable (writer already put a new skill there / project /
  // missing) — reassign deterministically to the best other bullet
  // whose ORIGINAL passes the same anchor check. Never a wall-only
  // skill, never an unanchored bullet: if none passes, the shortfall
  // stays and is reported as such below.
  if (budget > 0) {
    for (const plan of plans) {
      if (budget <= 0) break
      const skill = s73(plan?.skill).trim()
      if (!skill || plan.lane !== 'weave_anchor') continue
      if (wovenSkillKeys.has(skill.toLowerCase())) continue
      // Lane B: a project anchor is last resort, not a hard skip —
      // pass 1 still prefers paid experience, but when no experience
      // bullet anchors and budget remains, an anchored project
      // bullet (same sense check) beats an honest-shortfall label
      // that is not honest. Experience candidates sort first.
      const candidates = list
        .filter((b) => !b.isNewAdded && !usedBullets.has(s73(b.bulletId)) &&
          resolveShippedRewriteText(b) &&
          !skillInShippedText(skill, b).presentInSomeAlias &&
          !presentIn(skill, s73(b.original) || s73(b.originalText)))
        .map((b) => ({ b, sense: skillSense(skill, s73(b.original) || s73(b.originalText)) }))
        .filter((x) => x.sense.sense)
        .sort((a, b2) =>
          (/^projects?$/i.test(s73(a.b.section)) ? 1 : 0) -
            (/^projects?$/i.test(s73(b2.b.section)) ? 1 : 0) ||
          b2.sense.score - a.sense.score)
      if (!candidates.length) continue
      // Try anchored candidates in score order: an over-cap bullet
      // skips the append, a shorter anchored bullet may still fit
      // the whole clause.
      let appended = false
      let lastSkip = null
      for (const { b: bullet, sense } of candidates) {
        const res = appendAnchoredWeave(
          bullet, skill, sense, 'code_fallback_anchored_reassigned')
        if (res.ok) { appended = true; break }
        lastSkip = { bullet, res }
      }
      if (appended) {
        for (let i = skipped.length - 1; i >= 0; i -= 1) {
          if (skipped[i].skill === skill) skipped.splice(i, 1)
        }
      } else if (lastSkip &&
          !skipped.some((x) => x.skill === skill &&
            x.reason === lastSkip.res.reason)) {
        recordAppendSkip(skill, lastSkip.bullet, lastSkip.res)
      }
    }
  }
  // One skill counts once, even if the writer declared it in two
  // bullets — duplicates must not inflate wovenTotal to the floor.
  const anchoredWoven = [...new Map(
    [...anchoredWriterWeaves, ...woven]
      .map((w) => [s73(w.skill).trim().toLowerCase(), w])).values()]
  const wovenTotal = anchoredWoven.length
  const shortfall = Math.max(0, WEAVE_TARGET - wovenTotal)
  const anchoredCandidates = plans.filter((pl) => pl?.lane === 'weave_anchor').length
  // Anchored assignments still unwoven for a real blocker (not
  // already-woven / already-present / budget): their existence means
  // the shortfall is NOT "no anchor exists" and must not be labelled
  // honest-shortfall-no-anchor.
  const remainingAnchoredUnwoven = skipped.filter((x) =>
    plans.some((pl) => pl?.lane === 'weave_anchor' && s73(pl.skill).trim() === x.skill) &&
    !['skill_already_woven', 'already_present', 'weave_budget_reached'].includes(x.reason))
  const honestShortfall = shortfall > 0 && remainingAnchoredUnwoven.length === 0
  return {
    bullets: list,
    woven,
    skipped,
    stripped: [...strippedNoSense, ...strippedHijack],
    naturalizedClauses: naturalizePass.naturalized,
    strippedDomainHijackWeaves: strippedHijack,
    rolledBack: guard.rolledBack,
    inventedOutcomeFlags: guard.flags,
    weaveGate: {
      target: WEAVE_TARGET,
      wovenTotal,
      anchoredWoven,
      strippedNoSenseWeaves: strippedNoSense,
      strippedDomainHijackWeaves: strippedHijack,
      unanchoredWriterWeaves: [
        ...unanchoredWriterWeaves,
        ...strippedNoSense.map((s) => ({
          skill: s.skill, bulletId: s.bulletId, anchorScore: s.anchorScore,
          reasons: s.reasons, source: 'writer_unanchored_stripped',
        })),
      ],
      shortfall,
      anchoredCandidates,
      forcedAppends: woven.length,
      remainingAnchoredUnwoven,
      honestShortfall,
      status: shortfall === 0
        ? 'anchored_weave_target_met'
        : honestShortfall
          ? 'honest_shortfall_no_anchor'
          : 'shortfall_anchored_unwoven',
      wallOnlyPrepVerify: skipped
        .filter((x) => x.disposition === 'wall_only_prep_verify')
        .map((x) => ({ skill: x.skill, reason: x.reason, disposition: x.disposition })),
      note: shortfall === 0
        ? `wovenTotal ${wovenTotal} anchored weave(s) meets the target of ${WEAVE_TARGET}; every counted weave passed its anchor check.`
        : honestShortfall
          ? `wovenTotal ${wovenTotal} anchored weave(s) against a target of ${WEAVE_TARGET}; shortfall ${shortfall} is honest — no anchored candidates remain, unanchored skills stay wall-only + prep-verify and are never force-woven.`
          : `wovenTotal ${wovenTotal} anchored weave(s) against a target of ${WEAVE_TARGET}; ${remainingAnchoredUnwoven.length} anchored assignment(s) could not be woven (${remainingAnchoredUnwoven.map((x) => `${x.skill}: ${x.reason}`).join('; ')}) — reported, not faked.`,
    },
  }
}

/**
 * Lane C (28 Dec): wovenTotal recomputed from the FINAL shipped
 * bullets. The fallback gate is computed mid-pipeline; later passes
 * (final skill_no_sense strip, ship-gate rollback, claim calibration,
 * critic fix rounds) can remove a woven skill — floor exactly 6,
 * strip one, report still said 6. This recounts only declared +
 * literally-present + anchor-passing weaves of planned skills,
 * deduped by skill, and rebuilds shortfall/status/note truthfully.
 * Verify6 shipped-text truth: "literally present" means present in
 * EVERY non-empty shipped rewrite alias consumers read — declared
 * in addedKeywords alone, or present only in `rewritten` while
 * proposedRewrite/rewrite/improved ship without it (or vice versa),
 * counts 0 for that skill and is flagged in
 * declaredNotInShippedText with an honest shortfall.
 * priorGate fields that describe history (stripped, skipped-derived
 * wall-only list, forcedAppends) are preserved; every count that
 * describes the shipped bullets is recomputed.
 */
export function recomputeWeaveGate(bullets = [], weavePlan = {}, priorGate = null) {
  const plans = (Array.isArray(weavePlan?.plans) && weavePlan.plans.length)
    ? weavePlan.plans
    : [
      ...(Array.isArray(weavePlan?.skillAssignments) ? weavePlan.skillAssignments : [])
        .map((a) => ({ skill: a?.skill, lane: 'weave_anchor', anchorBulletId: a?.bulletId })),
      ...(Array.isArray(weavePlan?.wallOnlyPrepVerify) ? weavePlan.wallOnlyPrepVerify : [])
        .map((w) => ({ skill: w?.skill, lane: w?.lane || 'prep_doc_only' })),
    ]
  const planSkillKeys = new Set(plans
    .map((pl) => s73(pl?.skill).trim().toLowerCase()).filter(Boolean))
  const anchoredWoven = []
  const unanchoredWoven = []
  const declaredNotInShippedText = []
  const alreadyPresentInOriginal = []
  const countedSkills = new Set()
  for (const b of Array.isArray(bullets) ? bullets : []) {
    if (!b || typeof b !== 'object' || Array.isArray(b) || b.locked) continue
    const declared = [...new Set([
      ...(Array.isArray(b.wovenMissingSkills) ? b.wovenMissingSkills : []),
      ...(Array.isArray(b.addedKeywords) ? b.addedKeywords : []),
    ].filter((k) => s73(k).trim()))]
    for (const kw of declared) {
      const skill = kw.trim()
      const key = skill.toLowerCase()
      if (planSkillKeys.size && !planSkillKeys.has(key)) continue
      const shipped = skillInShippedText(skill, b)
      if (!shipped.present) {
        // Declared but not in the final shipped text (missing from
        // every alias, or divergent aliases): count 0, flag it —
        // never let addedKeywords alone inflate wovenTotal.
        if (!countedSkills.has(key) &&
            !declaredNotInShippedText.some((x) =>
              x.skill.toLowerCase() === key && x.bulletId === (b.bulletId || null))) {
          declaredNotInShippedText.push({
            skill, bulletId: b.bulletId || null,
            reason: shipped.presentInSomeAlias
              ? 'declared_skill_missing_from_some_shipped_aliases'
              : 'declared_skill_not_in_final_shipped_text',
            fieldsPresent: shipped.fieldsPresent,
            fieldsMissing: shipped.fieldsMissing,
            disposition: 'wall_only_prep_verify',
          })
        }
        continue
      }
      // Sprint 4 honest counter invariant: a skill counts as WOVEN only if
      // rewrittenText !== originalText, skill phrase is literally in
      // rewrittenText, AND bullet has zero tacked/meta weave clauses (Sprint 5).
      const origRaw = s73(b.original || b.originalText).trim()
      const origNorm = origRaw.replace(/\s+/g, ' ').toLowerCase()
      const rwRaw = s73(resolveShippedRewriteText(b)).trim()
      const rwNorm = rwRaw.replace(/\s+/g, ' ').toLowerCase()
      if (!rwNorm || rwNorm === origNorm || !presentIn(skill, rwNorm) || hasTackedWeaveClause(rwRaw, origRaw)) {
        if (!alreadyPresentInOriginal.some((x) => x.skill.toLowerCase() === key)) {
          alreadyPresentInOriginal.push({
            skill,
            bulletId: b.bulletId || null,
            reason: hasTackedWeaveClause(rwRaw, origRaw)
              ? 'rejected_tacked_or_meta_clause'
              : (!rwNorm || rwNorm === origNorm ? 'unchanged_bullet_not_woven' : 'absent_in_rewritten_text'),
          })
        }
        continue
      }
      // In the original bullet already = proven, not woven; never
      // counts toward wovenTotal (Lane A probe 28 Dec), and is not
      // "remaining unwoven" either — it needs no weave.
      if (presentIn(skill, s73(b.original) || s73(b.originalText))) {
        if (!alreadyPresentInOriginal.some((x) =>
          x.skill.toLowerCase() === key)) {
          alreadyPresentInOriginal.push(
            { skill, bulletId: b.bulletId || null })
        }
        continue
      }
      const sense = skillSense(skill, s73(b.original) || s73(b.originalText))
      // Domain-hijack defense (28 Dec): a secondary_note skill still
      // present in final text (strip degraded / re-added late) is
      // never an anchored USP weave, sense pass or not.
      const laneRank = { weave_anchor: 3, secondary_note: 2, prep_doc_only: 1, already_proven: 0 }
      const bestPlan = plans
        .filter((pl) => s73(pl?.skill).trim().toLowerCase() === key)
        .sort((a, b2) => (laneRank[b2.lane] ?? 0) - (laneRank[a.lane] ?? 0))[0]
      const domainHijack = bestPlan?.lane === 'secondary_note'
      const entry = {
        skill, bulletId: b.bulletId || null,
        anchorScore: sense.score, reasons: sense.reasons,
        source: 'final_shipped_bullets',
        shippedFields: shipped.fieldsPresent,
        ...(domainHijack ? { lane: 'secondary_note',
          disposition: 'wall_only_prep_verify' } : {}),
      }
      if (sense.sense && !domainHijack) {
        if (countedSkills.has(key)) continue // one skill, one count
        countedSkills.add(key)
        anchoredWoven.push(entry)
      } else {
        unanchoredWoven.push(entry)
      }
    }
  }
  // A skill counted on one bullet is not "missing" because another
  // bullet declared it without shipping it.
  const declaredMissing = declaredNotInShippedText
    .filter((x) => !countedSkills.has(x.skill.toLowerCase()))
  const wovenTotal = anchoredWoven.length
  const shortfall = Math.max(0, WEAVE_TARGET - wovenTotal)
  const anchoredCandidates = plans.filter((pl) => pl?.lane === 'weave_anchor').length
  const remainingAnchoredUnwoven = plans
    .filter((pl) => pl?.lane === 'weave_anchor' &&
      !countedSkills.has(s73(pl.skill).trim().toLowerCase()) &&
      !alreadyPresentInOriginal.some((x) =>
        x.skill.toLowerCase() === s73(pl.skill).trim().toLowerCase()))
    .map((pl) => {
      const missing = declaredMissing.find((x) =>
        x.skill.toLowerCase() === s73(pl.skill).trim().toLowerCase())
      if (missing) {
        return {
          skill: s73(pl.skill).trim(),
          bulletId: missing.bulletId || pl.anchorBulletId || null,
          reason: missing.reason,
          fieldsPresent: missing.fieldsPresent,
          fieldsMissing: missing.fieldsMissing,
          disposition: 'wall_only_prep_verify',
        }
      }
      const prior = (priorGate?.remainingAnchoredUnwoven || [])
        .find((x) => s73(x.skill).trim().toLowerCase() ===
          s73(pl.skill).trim().toLowerCase())
      return prior || {
        skill: s73(pl.skill).trim(), bulletId: pl.anchorBulletId || null,
        reason: 'not_woven_in_final_bullets',
        disposition: 'wall_only_prep_verify',
      }
    })
  // Shortfall is "honest, no anchor" only when no anchored assignment
  // remains unwoven; a stripped/rolled-back weave leaves one behind
  // and must be reported as such, never as target-met.
  const honestShortfall = shortfall > 0 && remainingAnchoredUnwoven.length === 0
  const priorWovenTotal = typeof priorGate?.wovenTotal === 'number'
    ? priorGate.wovenTotal : null
  return {
    ...(priorGate && typeof priorGate === 'object' ? priorGate : {}),
    target: WEAVE_TARGET,
    wovenTotal,
    anchoredWoven,
    unanchoredWoven,
    alreadyPresentInOriginal,
    declaredNotInShippedText: declaredMissing,
    shippedTextVerified: true,
    shortfall,
    anchoredCandidates: anchoredCandidates ||
      (typeof priorGate?.anchoredCandidates === 'number'
        ? priorGate.anchoredCandidates : 0),
    remainingAnchoredUnwoven,
    honestShortfall,
    status: shortfall === 0
      ? 'anchored_weave_target_met'
      : honestShortfall
        ? 'honest_shortfall_no_anchor'
        : 'shortfall_anchored_unwoven',
    recomputedFromFinalBullets: true,
    ...(priorWovenTotal != null && priorWovenTotal !== wovenTotal
      ? { wovenTotalBeforeFinalPass: priorWovenTotal } : {}),
    note: shortfall === 0
      ? `wovenTotal ${wovenTotal} anchored weave(s) in the final shipped bullets meets the target of ${WEAVE_TARGET}; every counted weave passed its anchor check.`
      : honestShortfall
        ? `wovenTotal ${wovenTotal} anchored weave(s) in the final shipped bullets against a target of ${WEAVE_TARGET}; shortfall ${shortfall} is honest — no anchored candidates remain, unanchored skills stay wall-only + prep-verify and are never force-woven.`
        : `wovenTotal ${wovenTotal} anchored weave(s) in the final shipped bullets against a target of ${WEAVE_TARGET}; ${remainingAnchoredUnwoven.length} anchored assignment(s) are not woven in the shipped text (${remainingAnchoredUnwoven.map((x) => `${x.skill}: ${x.reason}`).join('; ')}) — reported, not faked.`,
  }
}

/**
 * Verify10 Lane B weave top-up after rollback: the critic-fix
 * partial rollback reverted exp_002_b02 for lost_woven_skill:AJAX,
 * but the post-rollback top-up only replanned suggested METRICS —
 * nothing restored the woven count. AJAX was declared on the
 * reverted bullet yet never in its shipped text, and the second
 * transform pass had skipped it weave_budget_reached because a
 * declared-not-in-text Frameworks weave still occupied the budget
 * count there; final shipped wovenTotal was 5 against target 6
 * with an anchored AJAX assignment available.
 *
 * This recounts woven from the shipped text (recomputeWeaveGate:
 * declared-not-in-text counts 0), and when below target re-runs
 * the anchored code fallback with the rollback-lost skills first,
 * so the lost assignment is restored before any other anchored
 * candidate fills the slot. Same guards as the normal fallback:
 * anchored (sense >= 2) assignments only, max 1 new skill per
 * bullet, clause cap, suggested-unverified + prep disclosure,
 * never a wall-only/unanchored skill force-woven. At/above target
 * or with no anchored candidate the bullets return unchanged and
 * the shortfall stays honestly reported in weaveGate.
 */
export function applyWeaveTopUpAfterRollback(bullets = [], weavePlan = {},
  { lostSkills = [] } = {}) {
  const list = Array.isArray(bullets) ? bullets : []
  const gateBefore = recomputeWeaveGate(list, weavePlan, null)
  if (gateBefore.shortfall === 0) {
    return { bullets: list, woven: [], skipped: [], stripped: [],
      weaveGate: gateBefore, wovenBefore: gateBefore.wovenTotal,
      wovenAfter: gateBefore.wovenTotal, target: WEAVE_TARGET,
      toppedUp: false, restoredSkills: [] }
  }
  const plans = (Array.isArray(weavePlan?.plans) && weavePlan.plans.length)
    ? weavePlan.plans
    : [
      ...(Array.isArray(weavePlan?.skillAssignments) ? weavePlan.skillAssignments : [])
        .map((a) => ({ skill: a?.skill, lane: 'weave_anchor', anchorBulletId: a?.bulletId })),
      ...(Array.isArray(weavePlan?.wallOnlyPrepVerify) ? weavePlan.wallOnlyPrepVerify : [])
        .map((w) => ({ skill: w?.skill, lane: w?.lane || 'prep_doc_only' })),
    ]
  const lostKeys = [...new Set((Array.isArray(lostSkills) ? lostSkills : [])
    .map((s) => s73(s).trim().toLowerCase()).filter(Boolean))]
  const reordered = [
    ...lostKeys.flatMap((key) => plans.filter((pl) =>
      s73(pl?.skill).trim().toLowerCase() === key)),
    ...plans.filter((pl) =>
      !lostKeys.includes(s73(pl?.skill).trim().toLowerCase())),
  ]
  const result = applyJdWeaveFallback(list, { ...weavePlan, plans: reordered })
  const gateAfter = recomputeWeaveGate(result.bullets, weavePlan,
    result.weaveGate)
  return {
    bullets: result.bullets,
    woven: result.woven,
    skipped: result.skipped,
    stripped: result.stripped,
    weaveGate: gateAfter,
    wovenBefore: gateBefore.wovenTotal,
    wovenAfter: gateAfter.wovenTotal,
    target: WEAVE_TARGET,
    toppedUp: gateAfter.wovenTotal > gateBefore.wovenTotal,
    restoredSkills: result.woven.map((w) => w.skill),
  }
}

/**
 * Sprint 4B Task 1B — Targeted Natural Re-Weave (within globalRetryBudget).
 *
 * When a proof-backed `weave_anchor` skill is absent from its assigned bullet
 * (skipped by writer or lost in a phrasing/rollback pass), try ONE targeted
 * natural LLM re-weave on that exact bullet BEFORE giving up to Skills Wall
 * + Prep Doc. Enforces Decision #2 strict evidence gate:
 *  - No-proof / unanchored skills are NEVER sent to the LLM (0 false weaves).
 *  - Tacked machine clauses ("including X as part of this work") are rejected.
 *  - Returned bullet must differ from original, literally contain the skill,
 *    and stay non-empty.
 */
const SEMI_APPEND_PATTERN = /;\s*[A-Z][^.;]{1,60}\s+(?:add(?:s|ed|ing)?|refin(?:es?|ed|ing)|ensur(?:es?|ed|ing)|support(?:s|ed|ing)?|enhanc(?:es?|ed|ing)|driv(?:es?|en|ing)|provid(?:es?|ed|ing)|enabl(?:es?|ed|ing)|strengthen(?:s|ed|ing)?|deliver(?:s|ed|ing)?|integrat(?:es?|ed|ing))\b/
const SEMI_PASSIVE_FILLER_RE = /\b(?:(?:were|was|are|is|been)\s+(?:documented|embedded|added|integrated|applied|used|leveraged|utilized|incorporated|introduced|included|aligned|adopted)|guides?\s+stakeholder\b|to\s+(?:guide|ensure|support|enhance|drive|align|enable|improve|strengthen)\s+(?:implementation|alignment|stakeholder|decisions|collaboration|outcomes)\b)/i
const TACKED_CLAUSE_PATTERNS = [
  /\bincluding\s+[^.;,]{1,80}\s+as\s+part\s+of\s+this\s+work\b/i,
  /\badd(s|ed|ing)?\s+as\s+(an?\s+)?(skill\s+anchor|anchor(\s+skill)?|target(\s+skill)?|core(\s+skill)?|key(\s+skill)?|skill)\b/i,
  SEMI_APPEND_PATTERN,
  /\bshowcasing\s+[^.;]{1,50}\s+expertise\b/i,
  /\bdemonstrating\s+[^.;]{1,50}\s+(skill|expertise|proficiency)\b/i,
  /\bhighlighting\s+[^.;]{1,50}\s+(skill|expertise)\b/i,
]
const DANGLING_TAIL_RE = /,\s*(using|leveraging|via|with)\s+([A-Z](?:(?!,\s*(?:using|leveraging|via|with)\s+[A-Z])[^.;]){1,120})(?:\.{1,3})?\s*$/
const TERMINAL_GERUND_TAIL_RE = /,\s*(delivering|embedding|applying|incorporating|leveraging|using|via|with|enabling|ensuring|supporting)\s+([A-Za-z][^.;]{1,80})(?:\.{1,3})?\s*$/i
const TERMINAL_AND_GERUND_RE = /\s+\band\s+(embedding|incorporating|applying|leveraging|using)\s+([A-Za-z][^.;]{1,80})(?:\.{1,3})?\s*$/i
const TAIL_OUTCOME_CLAUSE_RE = /,\s*(?:improving|reducing|increasing|enabling|ensuring|driving|delivering|achieving|cutting|saving|boosting|supporting|resulting|leading|accelerating|streamlining|eliminating|lowering|raising|expanding|scaling|generating)\b/i
function matchLastDanglingTail(s = '') {
  const str = String(s || '')
  const m = str.match(DANGLING_TAIL_RE)
  if (m && !TAIL_OUTCOME_CLAUSE_RE.test(m[2])) return m
  // Sprint 5S: catch lowercase/gerund terminal tacked clauses (", delivering X.", "and embedding X.")
  const g = str.match(TERMINAL_GERUND_TAIL_RE)
  if (g && !TAIL_OUTCOME_CLAUSE_RE.test(g[2])) return g
  const ag = str.match(TERMINAL_AND_GERUND_RE)
  if (ag) return ag
  return null
}
function matchTrailingSemicolonClause(s = '', original = '', assignedSkills = []) {
  const text = String(s || '')
  const semiIdx = text.lastIndexOf(';')
  if (semiIdx < 0) return null
  const clause = text.slice(semiIdx)
  const body = clause.slice(1).trim()
  if (!body || !/^[A-Z]/.test(body)) return null
  // Option A: preserve verbatim if originalText already ended with this exact semicolon clause
  if (original && originalEndsWithTail(original, [clause])) return null
  const matchesKnown = SEMI_APPEND_PATTERN.test(clause) || SEMI_PASSIVE_FILLER_RE.test(body)
  const bodyLow = body.toLowerCase()
  const matchesAssignedSkill = Array.isArray(assignedSkills) && assignedSkills.some((sk) => {
    const k = String(sk || '').trim().toLowerCase()
    return k.length >= 2 && bodyLow.includes(k)
  })
  if (matchesKnown || matchesAssignedSkill) {
    return { index: semiIdx, clause }
  }
  return null
}
function normalizeTailCompare(s = '') {
  return String(s || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[.;,\s]+$/, '')
    .trim()
}
function originalEndsWithTail(original = '', tailMatch = null) {
  if (!original || !tailMatch) return false
  const normOrig = normalizeTailCompare(original)
  const normTail = normalizeTailCompare(tailMatch[0])
  if (!normOrig || !normTail) return false
  return normOrig.endsWith(normTail)
}
export function hasTackedWeaveClause(text = '', original = '', assignedSkills = []) {
  const s = String(text || '')
  if (TACKED_CLAUSE_PATTERNS.some((re) => re.test(s))) {
    // Allow if the only match is a verbatim preserved semicolon ending from original
    const semiOnly = TACKED_CLAUSE_PATTERNS.every((re) => re === SEMI_APPEND_PATTERN || !re.test(s))
    if (semiOnly && original) {
      const semiIdx = s.lastIndexOf(';')
      if (semiIdx >= 0 && originalEndsWithTail(original, [s.slice(semiIdx)])) return false
    }
    return true
  }
  if (matchTrailingSemicolonClause(s, original, assignedSkills)) return true
  const tailMatch = matchLastDanglingTail(s)
  if (tailMatch && !originalEndsWithTail(original, tailMatch)) return true
  return false
}
/**
 * Sprint 5D/5G/5H/5I (Option A): deterministically strip structural
 * semicolon-append (incl. passive/filler & assigned-skill variants) and ANY
 * newly appended dangling tail including comma-separated lists (strip unless
 * originalText already ended with that exact tail, normalized).
 * Loops up to 3 passes.
 */
export function stripTackedWeaveClause(text = '', original = '', assignedSkills = []) {
  let out = String(text || '')
  let stripped = false
  for (let pass = 0; pass < 3; pass++) {
    let changed = false
    const semiHit = matchTrailingSemicolonClause(out, original, assignedSkills)
    if (semiHit) {
      out = out.slice(0, semiHit.index)
      stripped = true
      changed = true
    }
    const tailMatch = matchLastDanglingTail(out)
    if (tailMatch && !originalEndsWithTail(original, tailMatch)) {
      out = out.slice(0, tailMatch.index)
      stripped = true
      changed = true
    }
    if (!changed) break
  }
  if (stripped) {
    out = out.replace(/[;,\s]+$/, '').trim()
    if (out && !/[.!?]$/.test(out)) out += '.'
  }
  return { text: out, stripped }
}
export const TACKED_CLAUSE_BAN_RE = new RegExp(
  TACKED_CLAUSE_PATTERNS.map((r) => r.source).join('|'),
  'i'
)

/**
 * Sprint 5J (P1) — Deterministic mid-sentence weave validator.
 * Verifies:
 *  - skill is literally present in candidateText
 *  - NOT terminal: >= 2 original words follow the skill
 *  - passes Option A sanitizer (!hasTackedWeaveClause)
 *  - introduces zero new claim atoms (numbers, titles, ownership upgrade)
 */
function buildNormalizedSkillRegex(skill = '') {
  const tokens = String(skill || '')
    .trim()
    .split(/[\s/\-_]+/)
    .map((t) => t.replace(/[^A-Za-z0-9+#.]/g, ''))
    .filter(Boolean)
  if (!tokens.length) return null
  const pattern = tokens.map((t, i) => {
    const esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    // Allow optional plural 's' on the final word token (e.g. "dashboard" / "dashboards")
    const isLastWord = i === tokens.length - 1 && /^[A-Za-z]{4,}$/.test(t) && !/s$/i.test(t)
    return isLastWord ? `${esc}s?` : esc
  }).join('[\\s/\\-_,]+')
  return new RegExp(`(?<![A-Za-z0-9])${pattern}(?![A-Za-z0-9])`, 'i')
}
export function checkWeave(originalText = '', candidateText = '', skill = '') {
  const orig = String(originalText || '').trim()
  const cand = String(candidateText || '').trim()
  const sk = String(skill || '').trim()
  if (!orig || !cand || !sk) {
    return { ok: false, reason: 'missing_input', trailingOriginalWords: 0, skill: sk }
  }
  if (orig.toLowerCase().replace(/\s+/g, ' ') === cand.toLowerCase().replace(/\s+/g, ' ')) {
    return { ok: false, reason: 'unchanged_bullet', trailingOriginalWords: 0, skill: sk }
  }
  const skillRe = buildNormalizedSkillRegex(sk)
  if (!skillRe) {
    return { ok: false, reason: 'missing_input', trailingOriginalWords: 0, skill: sk }
  }
  if (skillRe.test(orig)) {
    return { ok: false, reason: 'skill_already_in_original', trailingOriginalWords: 0, skill: sk }
  }
  const match = cand.match(skillRe)
  if (!match) {
    return { ok: false, reason: 'skill_absent_in_candidate', trailingOriginalWords: 0, skill: sk }
  }
  if (hasTackedWeaveClause(cand, orig, [sk])) {
    return { ok: false, reason: 'failed_option_a_tacked_check', trailingOriginalWords: 0, skill: sk }
  }
  const afterSkill = cand.slice(match.index + match[0].length)
  const origWordSet = new Set(
    orig.toLowerCase().split(/\s+/).map((w) => w.replace(/[^a-z0-9]/g, '')).filter((w) => w.length >= 2)
  )
  const trailingOriginalWords = afterSkill
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z0-9]/g, ''))
    .filter((w) => w.length >= 2 && origWordSet.has(w)).length
  if (trailingOriginalWords < 2) {
    return { ok: false, reason: 'terminal_placement_under_2_trailing_original_words', trailingOriginalWords, skill: sk }
  }
  const origAtoms = extractClaimAtoms(orig)
  const candAtoms = extractClaimAtoms(cand)
  const extraNums = [...candAtoms.numbers].filter((n) => !origAtoms.numbers.has(n))
  const extraTitles = [...candAtoms.titles].filter((t) => !origAtoms.titles.has(t))
  const ownershipUpgrade = origAtoms.ownership.isAssistOnly && candAtoms.ownership.isStrong
  if (extraNums.length || extraTitles.length || ownershipUpgrade) {
    return {
      ok: false,
      reason: `new_claim_atom:${extraNums.length ? 'number' : extraTitles.length ? 'title' : 'ownership'}`,
      trailingOriginalWords,
      skill: sk,
    }
  }
  return { ok: true, reason: 'mid_sentence_valid', trailingOriginalWords, skill: sk }
}

/**
 * Sprint 5J (P1) — Piggyback-first reweave gate.
 * Fire at most 1 batched reweave call ONLY if okCount < min(2, eligibleCount)
 * AND pipelineRetryBudget still has remaining capacity.
 */
export function shouldTriggerBatchedReweave({ okCount = 0, eligibleCount = 0, pipelineRetryBudget = null } = {}) {
  const target = Math.min(2, Math.max(0, Number(eligibleCount) || 0))
  if (target === 0 || Number(okCount) >= target) return false
  if (pipelineRetryBudget) {
    if (typeof pipelineRetryBudget.remainingFor === 'function') {
      return pipelineRetryBudget.remainingFor('weave') > 0
    }
    if (typeof pipelineRetryBudget.canRetry === 'function') {
      return pipelineRetryBudget.canRetry('weave')
    }
  }
  return true
}
export async function attemptTargetedNaturalReweave({
  bullets = [],
  weavePlan = {},
  rewriteFn = null,
  remainingBudget = 0,
} = {}) {
  const list = Array.isArray(bullets) ? bullets.map((b) => ({ ...b })) : []
  const rewoven = []
  const skipped = []
  let attempts = 0
  if (typeof rewriteFn !== 'function' || remainingBudget <= 0) {
    return { bullets: list, rewoven, skipped, attempts }
  }
  const plans = (Array.isArray(weavePlan?.plans) && weavePlan.plans.length)
    ? weavePlan.plans
    : (Array.isArray(weavePlan?.skillAssignments) ? weavePlan.skillAssignments : [])
        .map((a) => ({ skill: a?.skill, lane: 'weave_anchor', anchorBulletId: a?.bulletId, priority: a?.priority || 'core' }))
  // Core missing skills first, then supporting/bonus
  const ordered = [...plans]
    .filter((p) => p?.lane === 'weave_anchor' && s73(p?.skill) && s73(p?.anchorBulletId))
    .sort((a, b) => (a.priority === 'core' ? 0 : 1) - (b.priority === 'core' ? 0 : 1))

  const byId = new Map(list.filter((b) => s73(b?.bulletId)).map((b) => [String(b.bulletId), b]))
  const usedSkills = new Set()

  for (const pl of ordered) {
    if (attempts >= remainingBudget) break
    const skill = s73(pl.skill).trim()
    const key = skill.toLowerCase()
    if (usedSkills.has(key)) continue
    const b = byId.get(String(pl.anchorBulletId))
    if (!b || b.isNewAdded) continue
    const original = s73(b.original || b.originalText).trim()
    const current = resolveShippedRewriteText(b).trim()
    if (!original) continue
    // Already present in original = candidate-proven, no weave needed
    if (presentIn(skill, original)) {
      skipped.push({ skill, bulletId: b.bulletId, reason: 'already_present_in_original' })
      continue
    }
    // Already cleanly woven in rewritten text
    if (current && current !== original && presentIn(skill, current)) {
      usedSkills.add(key)
      continue
    }
    // Strict Decision #2 evidence gate: refuse no-proof skills before spending a call
    const sense = skillSense(skill, original)
    if (!sense.sense) {
      skipped.push({ skill, bulletId: b.bulletId, reason: 'anchor_sense_failed', reasons: sense.reasons })
      continue
    }
    attempts += 1
    let candidate = null
    try {
      const res = await rewriteFn({ bullet: b, skill, original, current, sense, attempt: attempts })
      candidate = typeof res === 'string' ? res.trim() : s73(res?.rewritten).trim()
    } catch (err) {
      skipped.push({ skill, bulletId: b.bulletId, reason: `reweave_error:${err?.message || err}` })
      continue
    }
    if (!candidate || candidate === original || !presentIn(skill, candidate)) {
      skipped.push({ skill, bulletId: b.bulletId, reason: 'reweave_missing_skill_or_unchanged' })
      continue
    }
    if (hasTackedWeaveClause(candidate, original)) {
      skipped.push({ skill, bulletId: b.bulletId, reason: 'reweave_rejected_tacked_clause' })
      continue
    }
    syncShippedRewriteAliases(b, candidate)
    b.addedKeywords = [...new Set([...(Array.isArray(b.addedKeywords) ? b.addedKeywords : []), skill])]
    b.wovenMissingSkills = [...new Set([...(Array.isArray(b.wovenMissingSkills) ? b.wovenMissingSkills : []), skill])]
    usedSkills.add(key)
    rewoven.push({ skill, bulletId: b.bulletId, anchorScore: sense.score, rewritten: candidate })
  }
  return { bullets: list, rewoven, skipped, attempts }
}

export default { applyJdWeaveFallback, stripNoSenseWeaves, stripDomainHijackWeaves, stripSkillMention, recomputeWeaveGate, skillInShippedText, applyWeaveTopUpAfterRollback, attemptTargetedNaturalReweave, hasTackedWeaveClause, stripTackedWeaveClause, TACKED_CLAUSE_BAN_RE, WEAVE_APPEND_MAX_CHARS }
