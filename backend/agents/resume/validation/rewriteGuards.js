/**
 * Rewrite Guards — deterministic checks for the resume rewrite pass.
 *
 * Division of labour (agreed design):
 *   code  = supplies information (buildRewriteBrief) + catches mistakes
 *           (checkRewrite). Code never writes resume text.
 *   model = thinks and writes (fullResumeRewrite prompt, kept light).
 *   critic= final LLM check (rewriteCritic.js); issues go back to the
 *           model in one specific-feedback retry round.
 *
 * Every issue is { type, severity: 'error'|'review', bulletId, detail, fix }.
 * 'error'  = objectively wrong (wrong tense, dropped section/number,
 *            invented experience/YOE, unflagged metric) -> retry the model.
 * 'review' = code cannot be sure (skill may or may not make sense here,
 *            generic phrasing) -> handed to the critic to adjudicate and
 *            surfaced to admin; never silently "fixed" by regex.
 *
 * Pure module: no LLM, no I/O. Safe to unit-test offline.
 */

// ---------------------------------------------------------------- verbs --
// present base -> past. Irregulars first (went/did/has/built/led/...),
// then common regular resume verbs. Gerunds are derived, with explicit
// overrides where derivation is wrong.
const IRREGULAR_VERBS = {
  be: 'was', have: 'had', do: 'did', go: 'went', run: 'ran', write: 'wrote',
  build: 'built', lead: 'led', drive: 'drove', meet: 'met', catch: 'caught',
  teach: 'taught', bring: 'brought', take: 'took', make: 'made', give: 'gave',
  find: 'found', keep: 'kept', hold: 'held', set: 'set', cut: 'cut',
  put: 'put', read: 'read', send: 'sent', spend: 'spent', grow: 'grew',
  know: 'knew', show: 'showed', choose: 'chose', speak: 'spoke',
  break: 'broke', win: 'won', lose: 'lost', pay: 'paid', sell: 'sold',
  tell: 'told', think: 'thought', buy: 'bought', seek: 'sought',
  deal: 'dealt', mean: 'meant', leave: 'left', feel: 'felt', stand: 'stood',
  understand: 'understood', become: 'became', begin: 'began', rise: 'rose',
  fall: 'fell', draw: 'drew', throw: 'threw', oversee: 'oversaw',
  undertake: 'undertook', rewrite: 'rewrote', troubleshoot: 'troubleshot',
  forecast: 'forecast', spread: 'spread', shut: 'shut', split: 'split',
  hit: 'hit', let: 'let', cost: 'cost', arise: 'arose', bear: 'bore',
  bind: 'bound', feed: 'fed', fight: 'fought', flee: 'fled', forbid: 'forbade',
  forget: 'forgot', freeze: 'froze', hang: 'hung', hear: 'heard',
  hide: 'hid', lay: 'laid', lend: 'lent', light: 'lit', ride: 'rode',
  ring: 'rang', shake: 'shook', shine: 'shone', shoot: 'shot',
  sing: 'sang', sink: 'sank', sit: 'sat', sleep: 'slept', slide: 'slid',
  steal: 'stole', stick: 'stuck', strike: 'struck', swear: 'swore',
  sweep: 'swept', swim: 'swam', swing: 'swung', tear: 'tore',
  wake: 'woke', wear: 'wore', withdraw: 'withdrew', withhold: 'withheld',
  get: 'got', come: 'came', see: 'saw', say: 'said', sell_: 'sold',
}

const REGULAR_VERBS = [
  'analyze', 'assess', 'audit', 'automate', 'accelerate', 'achieve', 'adapt',
  'administer', 'advise', 'align', 'allocate', 'answer', 'apply', 'approve',
  'architect', 'arrange', 'assemble', 'assign', 'assist', 'author', 'benchmark',
  'calculate', 'capture', 'catalog', 'clarify', 'classify', 'clean', 'close',
  'coach', 'collaborate', 'collect', 'compile', 'complete', 'configure',
  'consolidate', 'consult', 'convert', 'coordinate', 'create', 'debug',
  'define', 'deliver', 'demonstrate', 'deploy', 'design', 'develop',
  'diagnose', 'document', 'draft', 'elicit', 'eliminate', 'enable',
  'engineer', 'enhance', 'ensure', 'establish', 'evaluate', 'examine',
  'execute', 'expand', 'extract', 'facilitate', 'finalize', 'formulate',
  'gather', 'generate', 'govern', 'handle', 'identify', 'implement',
  'improve', 'increase', 'influence', 'ingest', 'install', 'integrate',
  'introduce', 'investigate', 'launch', 'leverage', 'maintain', 'manage',
  'map', 'migrate', 'model', 'modernize', 'monitor', 'negotiate',
  'normalize', 'onboard', 'operate', 'optimize', 'orchestrate', 'organize',
  'own', 'parse', 'partner', 'perform', 'plan', 'prepare', 'present',
  'prioritize', 'process', 'produce', 'profile', 'program', 'prototype',
  'provide', 'publish', 'quantify', 'query', 'raise', 'recommend',
  'reconcile', 'redesign', 'reduce', 'refactor', 'release', 'replace',
  'report', 'research', 'resolve', 'review', 'save', 'scale', 'schedule',
  'secure', 'select', 'ship', 'simplify', 'spearhead', 'standardize',
  'streamline', 'strengthen', 'structure', 'study', 'support', 'test',
  'track', 'train', 'transform', 'translate', 'triage', 'tune', 'unify',
  'update', 'upgrade', 'use', 'utilize', 'validate', 'verify', 'visualize',
  'work', 'check', 'compare', 'complete', 'conduct', 'contribute',
  'decrease', 'decrease', 'define', 'derive', 'detail', 'determine',
  'direct', 'discover', 'discuss', 'distribute', 'edit', 'educate',
  'engage', 'estimate', 'exceed', 'explain', 'explore', 'extend',
  'follow', 'form', 'guide', 'help', 'hire', 'implement', 'initiate',
  'inspect', 'instruct', 'interview', 'introduce', 'invent', 'issue',
  'join', 'label', 'list', 'load', 'locate', 'log', 'mentor', 'merge',
  'modify', 'move', 'observe', 'obtain', 'offer', 'open', 'order',
  'organize', 'participate', 'pass', 'pick', 'place', 'play', 'predict',
  'prevent', 'print', 'propose', 'protect', 'prove', 'pull', 'push',
  'reach', 'receive', 'record', 'recruit', 'refer', 'register', 'remove',
  'repair', 'repeat', 'represent', 'request', 'require', 'respond',
  'restore', 'retain', 'retrieve', 'return', 'roll', 'route', 'search',
  'serve', 'share', 'sign', 'solve', 'sort', 'specify', 'start', 'state',
  'submit', 'succeed', 'suggest', 'summarize', 'supervise', 'supply',
  'survey', 'sustain', 'target', 'trace', 'transfer', 'treat', 'trigger',
  'troubleshoot', 'turn', 'type', 'upgrade', 'validate', 'visit', 'watch',
  'weave', 'wrap', 'yield',
]

function regularPast(base) {
  if (/[^aeiou]y$/.test(base)) return `${base.slice(0, -1)}ied`
  if (/e$/.test(base)) return `${base}d`
  if (/^(ship|stop|plan|map|drop|log|wrap|grab|scan|tag|trim|step|chat|plot|spot|set_)$/.test(base)) {
    return `${base}${base.slice(-1)}ed`
  }
  return `${base}ed`
}

function gerundOf(base) {
  if (/ie$/.test(base)) return `${base.slice(0, -2)}ying`
  if (/[^aeiou]e$/.test(base) && !/^(be|see)$/.test(base)) return `${base.slice(0, -1)}ing`
  if (/^(ship|stop|plan|map|drop|log|wrap|grab|scan|tag|trim|run|set|cut|put|hit|get|sit|swim|begin|forget)$/.test(base)) {
    return `${base}${base.slice(-1)}ing`
  }
  return `${base}ing`
}

const PRESENT_TO_PAST = new Map()
const PAST_TO_BASE = new Map()
const GERUND_TO_BASE = new Map()
for (const [base, past] of Object.entries(IRREGULAR_VERBS)) {
  const cleanBase = base.replace(/_$/, '')
  PRESENT_TO_PAST.set(cleanBase, past)
  if (!PAST_TO_BASE.has(past)) PAST_TO_BASE.set(past, cleanBase)
  GERUND_TO_BASE.set(gerundOf(cleanBase), cleanBase)
}
for (const base of REGULAR_VERBS) {
  if (PRESENT_TO_PAST.has(base)) continue
  const past = regularPast(base)
  PRESENT_TO_PAST.set(base, past)
  if (!PAST_TO_BASE.has(past)) PAST_TO_BASE.set(past, base)
  GERUND_TO_BASE.set(gerundOf(base), base)
}
// Auxiliaries / third person forms that can open a bullet.
const AUX_PRESENT = new Set(['has', 'have', 'is', 'are', 'does', 'goes'])
const AUX_PAST = new Set(['had', 'was', 'were', 'did', 'went'])
const SAME_FORM = new Set(['cut', 'set', 'put', 'read', 'hit', 'let', 'cost', 'spread', 'shut', 'split', 'forecast'])

/** Classify one word's verb tense. Unknown words stay unknown — code does not guess. */
export function detectVerbTense(rawWord = '') {
  const word = String(rawWord || '').toLowerCase().replace(/[^a-z'-]/g, '')
  if (!word) return { tense: 'unknown', base: null, word }
  if (AUX_PRESENT.has(word)) return { tense: 'present', base: word === 'has' || word === 'have' ? 'have' : word, word }
  if (AUX_PAST.has(word)) return { tense: 'past', base: PAST_TO_BASE.get(word) || word, word }
  if (SAME_FORM.has(word)) return { tense: 'either', base: word, word }
  if (PRESENT_TO_PAST.has(word)) return { tense: 'present', base: word, word }
  if (PAST_TO_BASE.has(word)) return { tense: 'past', base: PAST_TO_BASE.get(word), word }
  if (GERUND_TO_BASE.has(word)) return { tense: 'gerund', base: GERUND_TO_BASE.get(word), word }
  // Third-person singular present of a known verb: builds, leads, manages.
  if (/s$/.test(word)) {
    const candidates = [word.slice(0, -1), word.replace(/ies$/, 'y'), word.replace(/es$/, '')]
    for (const c of candidates) {
      if (PRESENT_TO_PAST.has(c)) return { tense: 'present', base: c, word }
    }
  }
  // Regular -ed / -ing of an unlisted verb: morphology is still evidence.
  if (/[^aeiou]ied$/.test(word) && word.length > 4) return { tense: 'past', base: `${word.slice(0, -3)}y`, word }
  if (/ed$/.test(word) && word.length > 4 && !/^(red|bed|seed|speed|indeed)$/.test(word)) {
    return { tense: 'past', base: word.slice(0, -2), word }
  }
  if (/ing$/.test(word) && word.length > 5 && !/^(king|ring|string|thing|during|morning|evening|training|reporting|testing|engineering|marketing|modeling|modelling|learning|planning|staffing|onboarding)$/.test(word)) {
    return { tense: 'gerund', base: word.slice(0, -3), word }
  }
  return { tense: 'unknown', base: null, word }
}

function firstWord(text) {
  return String(text || '').trim().match(/^([A-Za-z][A-Za-z'-]*)/)?.[1] || ''
}

/**
 * Tense issues for one bullet. expected: 'present' (current role) or
 * 'past' (ended role / project). Checks the opener plus coordinated
 * secondary verbs ("Built X and reviewed Y", "Build X, validating Y").
 * Infinitives ("to build") and "by <gerund>" mechanism clauses are legal
 * in both tenses and are not flagged.
 */
export function checkBulletTense(text, expected, bulletId = null) {
  const issues = []
  const clean = String(text || '').trim()
  if (!clean || (expected !== 'present' && expected !== 'past')) return issues
  const opener = firstWord(clean)
  const openerInfo = detectVerbTense(opener)
  const push = (detail) => issues.push({
    type: 'tense', severity: 'error', bulletId,
    detail, fix: `Rewrite this bullet in ${expected} tense throughout (role is ${expected === 'present' ? 'current' : 'ended'}).`,
  })
  if (openerInfo.tense !== 'unknown' && openerInfo.tense !== 'either' && openerInfo.tense !== expected) {
    push(`Opener "${opener}" is ${openerInfo.tense} tense but this role needs ${expected} tense.`)
  }
  // Coordinated secondary verbs.
  const secondaryRe = /(?:,\s*(?:and|then)\s+|\b(?:and|then)\s+|;\s*)([a-z][a-z'-]*)\b/gi
  let m
  while ((m = secondaryRe.exec(clean)) !== null) {
    const before = clean.slice(Math.max(0, m.index - 40), m.index)
    if (/\bto\s+(?:[a-z]+\s+){0,3}$/i.test(before)) continue // infinitive chain
    const info = detectVerbTense(m[1])
    if (info.tense === 'unknown' || info.tense === 'either') continue
    // A gerund after "and" is only wrong when the opener is a finite verb
    // in the other style ("Build X and validating Y" / "Built X, validating Y"
    // is actually fine as a participle clause, so only flag present-role mix).
    if (info.tense === 'gerund') {
      if (expected === 'present' && openerInfo.tense === 'present') {
        push(`Secondary verb "${m[1]}" is a gerund mixed with present-tense opener "${opener}".`)
      }
      continue
    }
    if (info.tense !== expected) {
      push(`Secondary verb "${m[1]}" is ${info.tense} tense but this role needs ${expected} tense.`)
    }
  }
  return issues
}

// ------------------------------------------------------------- text utils --
const STOPWORDS = new Set(('the a an and or of to in for with on by from at as is are was were be been being ' +
  'that this these those it its into across through over under per via using used use within ' +
  'their they them our your his her he she we i you my me him us all any each other more most ' +
  'than then so such when while where which who whom what how also both').split(' '))

export function contentTokens(text = '') {
  const tokens = String(text || '').toLowerCase().match(/[a-z][a-z0-9+#.-]{1,}/g) || []
  const out = new Set()
  for (const raw of tokens) {
    let t = raw.replace(/[.-]+$/, '')
    if (STOPWORDS.has(t) || t.length < 3) continue
    // Light stemming so built/building/builds trace to each other.
    const info = detectVerbTense(t)
    if (info.base) t = info.base
    else t = t.replace(/(ing|edly|ed|es|s)$/, '')
    if (t.length >= 3 && !STOPWORDS.has(t)) out.add(t)
  }
  return out
}

function overlapRatio(aTokens, bTokens) {
  if (aTokens.size === 0 || bTokens.size === 0) return 0
  let shared = 0
  for (const t of aTokens) if (bTokens.has(t)) shared += 1
  return shared / Math.min(aTokens.size, bTokens.size)
}

export function extractNumbers(text = '') {
  return (String(text || '').match(/\$?\d[\d,.]*\s*(?:%|[kmb]\b|\+|x\b)?/gi) || [])
    .map((n) => n.replace(/[\s,]/g, '').toLowerCase())
    .filter(Boolean)
}

function normText(s) {
  return String(s ?? '').toLowerCase().replace(/[^a-z0-9+#. ]+/g, ' ').replace(/\s+/g, ' ').trim()
}

function itemText(item) {
  if (typeof item === 'string') return item
  if (!item || typeof item !== 'object') return ''
  return [item.name, item.title, item.label, item.text, item.url, item.degree, item.school, item.institution]
    .filter(Boolean).join(' ')
}

// ------------------------------------------------------- skill sense map --
// Anchor groups: a skill "makes sense" in a bullet when the bullet's own
// work touches the same group. This is information for the brief and a
// review flag when absent — the critic/model make the final call.
const ANCHOR_GROUPS = [
  ['dashboard', 'report', 'reporting', 'visualization', 'visualisation', 'bi', 'tableau', 'power bi', 'looker', 'kpi', 'chart', 'excel'],
  ['sql', 'database', 'query', 'queries', 'postgres', 'mysql', 'oracle', 'snowflake', 'bigquery', 'data model', 'schema', 'table'],
  ['etl', 'elt', 'pipeline', 'ingest', 'ingestion', 'airflow', 'dbt', 'spark', 'data warehouse', 'integration'],
  ['automation', 'automate', 'automated', 'workflow', 'power automate', 'script', 'scripting', 'manual'],
  ['test', 'testing', 'qa', 'uat', 'defect', 'regression', 'validation', 'quality assurance', 'selenium', 'cypress'],
  ['governance', 'data quality', 'audit', 'compliance', 'policy', 'lineage', 'standard', 'hipaa', 'security'],
  ['aws', 'azure', 'gcp', 'cloud', 'docker', 'kubernetes', 'devops', 'ci/cd', 'deployment', 'infrastructure'],
  ['python', 'pandas', 'numpy', 'script', 'notebook', 'machine learning', 'model', 'ml', 'ai', 'llm', 'rag'],
  ['stakeholder', 'requirement', 'requirements', 'brd', 'frd', 'srs', 'user story', 'acceptance criteria', 'business'],
  ['api', 'rest', 'json', 'integration', 'interface', 'microservice', 'backend', 'frontend', 'react', 'node'],
  ['agile', 'scrum', 'kanban', 'sprint', 'backlog', 'jira', 'servicenow', 'ticket', 'incident'],
  ['forecast', 'forecasting', 'budget', 'finance', 'financial', 'revenue', 'cost', 'variance'],
  ['campaign', 'marketing', 'seo', 'content', 'conversion', 'audience', 'social'],
  ['sales', 'crm', 'salesforce', 'pipeline', 'lead', 'quota', 'account'],
  ['patient', 'clinical', 'healthcare', 'claims', 'payer', 'ehr', 'emr', 'medicaid', 'medicare'],
]

function anchorScore(skill, bulletText) {
  const skillLow = normText(skill)
  const bulletLow = ` ${normText(bulletText)} `
  if (!skillLow) return { score: 0, reasons: [] }
  if (bulletLow.includes(` ${skillLow} `) || bulletLow.includes(skillLow)) {
    return { score: 3, reasons: ['skill already named in bullet'] }
  }
  const reasons = []
  let score = 0
  for (const group of ANCHOR_GROUPS) {
    const skillInGroup = group.some((g) => skillLow === g || skillLow.includes(g) || g.includes(skillLow))
    if (!skillInGroup) continue
    const hit = group.find((g) => g !== skillLow && bulletLow.includes(g))
    if (hit) { score += 2; reasons.push(`bullet work touches "${hit}"`) }
  }
  const skillTokens = contentTokens(skill)
  const bulletTokens = contentTokens(bulletText)
  for (const t of skillTokens) {
    if (bulletTokens.has(t)) { score += 1; reasons.push(`shared term "${t}"`) }
  }
  return { score, reasons: [...new Set(reasons)].slice(0, 3) }
}

// ------------------------------------------------------------------ brief --
/**
 * Information code hands to the model so the prompt itself can stay light:
 * per-role tense, per-skill JD evidence (real counts) + which bullets the
 * skill could naturally sit in, per-bullet metric fit, sections to preserve.
 * missingSkillsEvidence: [{ skill|keyword|name, count|jdCount, totalJds, percentage }]
 */
export function buildRewriteBrief({
  canonicalResume = {},
  bulletItems = [],
  skillsToProve = [],
  missingSkillsEvidence = [],
  jdSampleSize = 0,
  verifiedYoe = '',
} = {}) {
  const roles = []
  const seenRole = new Set()
  for (const b of bulletItems) {
    const key = `${b.section}::${b.company}::${b.roleTitle}`
    if (seenRole.has(key)) continue
    seenRole.add(key)
    roles.push({
      section: b.section, company: b.company, roleTitle: b.roleTitle, dates: b.dates || '',
      tense: b.isCurrentRole ? 'present' : 'past',
      tenseReason: b.isCurrentRole ? 'current role (dates end Present/Current)' : 'ended role or project',
    })
  }

  const skillBrief = (skill, source, evidence = {}) => {
    const scored = bulletItems
      .map((b) => ({ bulletId: b.bulletId, ...anchorScore(skill, b.text) }))
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
    return {
      skill, source, ...evidence,
      suggestedBullets: scored,
      guidance: scored.length > 0
        ? 'Weave into a suggested bullet only if it fits that bullet\'s actual work; substitute a generic phrase, do not append a tool list.'
        : 'No natural anchor in existing bullets. Do not force it into a bullet; leave it for the missing-skills / preparation document.',
    }
  }

  const missing = (Array.isArray(missingSkillsEvidence) ? missingSkillsEvidence : [])
    .map((entry) => {
      const skill = typeof entry === 'string' ? entry : (entry?.skill || entry?.keyword || entry?.name || '')
      if (!skill) return null
      const jdCount = typeof entry === 'object' ? Number(entry.count ?? entry.jdCount ?? entry.frequency ?? 0) : 0
      const total = typeof entry === 'object'
        ? Number(entry.totalJds ?? entry.jdSampleSize ?? jdSampleSize ?? 0)
        : Number(jdSampleSize || 0)
      return skillBrief(skill, 'missing_from_resume', {
        jdEvidence: jdCount > 0 && total > 0
          ? { jdCount, jdSampleSize: total, label: `in ${jdCount} of ${total} JDs` }
          : { jdCount: null, jdSampleSize: total || null, label: 'JD frequency not available for this skill' },
      })
    })
    .filter(Boolean)

  const prove = (Array.isArray(skillsToProve) ? skillsToProve : [])
    .map((entry) => {
      const skill = typeof entry === 'string' ? entry : (entry?.skill || entry?.keyword || entry?.name || '')
      return skill ? skillBrief(skill, 'in_skills_section_not_proven_in_bullets') : null
    })
    .filter(Boolean)

  const metricFit = bulletItems.map((b) => {
    const text = String(b.text || '')
    const numbers = extractNumbers(text)
    let fit = 'qualitative_only'
    let hint = 'No number naturally fits; use a qualitative outcome. Do not force a metric.'
    if (numbers.length > 0) {
      fit = 'preserve_existing'
      hint = `Already quantified (${numbers.join(', ')}). Preserve every number and qualifier exactly; add no new number.`
    } else if (/\b(partner|collaborat\w*|stakeholder|mentor|coach|governance|architecture|strategy)\b/i.test(text) &&
      !/\b(report|dashboard|ticket|defect|record|pipeline)s?\b/i.test(text)) {
      fit = 'qualitative_only'
      hint = 'Collaboration/governance work: use a qualitative outcome. Do not force a metric.'
    } else if (/\b(report|dashboard|ticket|defect|record|row|quer|pipeline|workflow|release|test case|scenario|user|client|team|document)s?\b/i.test(text)) {
      fit = 'volume_or_count'
      hint = 'A count of artifacts/volume handled could naturally fit (suggested, flagged unverified).'
    } else if (/\b(manual|turnaround|process|automat|streamlin|efficiency|faster|time|delay|backlog)\b/i.test(text)) {
      fit = 'time_or_speed'
      hint = 'A time-saved / turnaround improvement could naturally fit (suggested, flagged unverified).'
    } else if (/\b(improv|reduc|increas|cut|lower|raise|boost|accuracy|error|quality)\b/i.test(text)) {
      fit = 'percentage_outcome'
      hint = 'A percentage outcome could naturally fit (suggested, flagged unverified).'
    }
    return { bulletId: b.bulletId, fit, hint, existingNumbers: numbers }
  })

  const sectionsToPreserve = {}
  for (const field of ['certifications', 'achievements', 'languages', 'links', 'education', 'projects']) {
    const list = Array.isArray(canonicalResume?.[field]) ? canonicalResume[field] : []
    if (list.length > 0) sectionsToPreserve[field] = list.map(itemText).filter(Boolean)
  }

  return {
    verifiedYoe: verifiedYoe || null,
    yoeGuidance: verifiedYoe
      ? `Use exactly "${verifiedYoe}" if years of experience are mentioned. Never state a different number.`
      : 'Years of experience are NOT verified. Do not state any years-of-experience number that is not already in the original summary.',
    jdSampleSize: Number(jdSampleSize || 0) || null,
    roles,
    skillsToProve: prove,
    missingSkills: missing,
    metricFit,
    sectionsToPreserve,
  }
}

// ----------------------------------------------------------------- checks --
const GENERIC_PHRASES = [
  'responsible for', 'various tasks', 'day-to-day', 'as needed', 'team player',
  'hard worker', 'detail-oriented professional', 'results-driven professional',
  'synergistic', 'leveraging', 'utilizing', 'spearheaded', 'game-changing',
  'cutting-edge', 'world-class', 'best-in-class', 'think outside the box',
]

/**
 * Catch mistakes in a rewrite. Does not modify text.
 * bullets: [{ bulletId, section, company, roleTitle, dates, isCurrentRole,
 *             original, rewritten, isNewAdded, addedMetrics, addedKeywords,
 *             metricStatus, needsConfirmation }]
 * outputSections: { certifications, achievements, languages, links,
 *                   education, projects, categorizedSkills } as returned.
 */
export function checkRewrite({
  canonicalResume = {},
  bullets = [],
  summary = '',
  originalSummary = '',
  verifiedYoe = '',
  brief = null,
  outputSections = null,
  existingSkills = [],
} = {}) {
  const issues = []
  const push = (type, severity, bulletId, detail, fix) =>
    issues.push({ type, severity, bulletId: bulletId || null, detail, fix })

  const suggestedBySkill = new Map()
  for (const entry of [...(brief?.skillsToProve || []), ...(brief?.missingSkills || [])]) {
    suggestedBySkill.set(normText(entry.skill), new Set((entry.suggestedBullets || []).map((s) => s.bulletId)))
  }
  const existingSkillSet = new Set((existingSkills || []).map(normText).filter(Boolean))
  const proveSet = new Set((brief?.skillsToProve || []).map((e) => normText(e.skill)))
  const knownCompanies = new Set()
  for (const b of bullets) if (!b.isNewAdded && b.company) knownCompanies.add(normText(b.company))
  for (const exp of canonicalResume?.experiences || canonicalResume?.experience || []) {
    if (exp?.company) knownCompanies.add(normText(exp.company))
  }
  for (const proj of canonicalResume?.projects || []) {
    const name = proj?.name || proj?.title
    if (name) knownCompanies.add(normText(name))
  }

  const openerCounts = new Map()
  const seenRewritten = new Map()

  for (const b of Array.isArray(bullets) ? bullets : []) {
    const id = b.bulletId || null
    const rewritten = String(b.rewritten || b.rewrittenText || '').trim()
    const original = String(b.original || '').trim()
    if (!rewritten) {
      push('empty_bullet', 'error', id, 'Rewritten bullet is empty.', 'Return the full rewritten bullet text.')
      continue
    }
    if (/\[(?:add|insert|metric|x%|todo)[^\]]*\]/i.test(rewritten)) {
      push('placeholder', 'error', id, 'Bullet contains a bracket placeholder.', 'Remove the placeholder; write the finished bullet.')
    }

    // Tense (current role present, ended role/project past).
    const expectedTense = b.isCurrentRole ? 'present' : 'past'
    issues.push(...checkBulletTense(rewritten, expectedTense, id))

    const opener = firstWord(rewritten).toLowerCase()
    if (opener) openerCounts.set(opener, (openerCounts.get(opener) || 0) + 1)
    const rwNorm = normText(rewritten)
    if (seenRewritten.has(rwNorm)) {
      push('duplicate_bullet', 'review', id, `Bullet duplicates ${seenRewritten.get(rwNorm)}.`, 'Differentiate it with this role\'s specific work or remove the duplicate.')
    } else seenRewritten.set(rwNorm, id)

    const wordCount = rewritten.split(/\s+/).length
    if (wordCount > 45) push('verbose_bullet', 'review', id, `Bullet is ${wordCount} words.`, 'Tighten to roughly 18-30 words without dropping verified numbers.')
    for (const phrase of GENERIC_PHRASES) {
      if (rwNorm.includes(phrase) && !normText(original).includes(phrase)) {
        push('generic_bullet', 'review', id, `Generic phrase "${phrase}" added.`, 'Replace with the candidate\'s specific work and outcome.')
        break
      }
    }

    if (b.isNewAdded) {
      // A new bullet is invented experience unless it only proves a skill
      // the candidate already lists, sits in a real role/project, and is
      // flagged for admin confirmation before anything is sent.
      const provesExisting = [...existingSkillSet, ...proveSet].some(
        (sk) => sk && rwNorm.includes(sk)
      ) || (b.addedKeywords || []).some((k) => existingSkillSet.has(normText(k)) || proveSet.has(normText(k)))
      if (!provesExisting) {
        push('invented_experience', 'error', id,
          'New bullet does not prove any skill already in the candidate\'s Skills section.',
          'Remove this bullet, or rewrite it only around an existing listed skill.')
      }
      if (b.company && knownCompanies.size > 0 && !knownCompanies.has(normText(b.company))) {
        push('invented_experience', 'error', id,
          `New bullet is placed at "${b.company}", which is not a role/project on the resume.`,
          'Place it in an existing role/project or remove it.')
      }
      if (!b.needsConfirmation) {
        push('unflagged_new_bullet', 'error', id,
          'New bullet is not flagged needsConfirmation.',
          'Flag it so admin verifies it with the candidate before sending.')
      }
    } else if (original) {
      // Traceability: a rewrite must still be about the original work.
      const ratio = overlapRatio(contentTokens(original), contentTokens(rewritten))
      if (contentTokens(original).size >= 4 && ratio < 0.15) {
        push('invented_experience', 'error', id,
          `Rewritten bullet barely traces to the original (overlap ${Math.round(ratio * 100)}%).`,
          'Rewrite the original work itself; do not replace it with different experience.')
      } else if (contentTokens(original).size >= 4 && ratio < 0.3) {
        push('weak_traceability', 'review', id,
          `Rewritten bullet weakly traces to the original (overlap ${Math.round(ratio * 100)}%).`,
          'Confirm every claim in it comes from the original bullet.')
      }
      // Dropped verified numbers.
      const rwNumbers = new Set(extractNumbers(rewritten).map((n) => n.replace(/[%+x]$/, '')))
      const dropped = extractNumbers(original).filter((n) => {
        const bare = n.replace(/^\$/, '').replace(/[%+x]$/, '').replace(/[kmb]$/, '')
        return bare && !rwNumbers.has(bare) && ![...rwNumbers].some((r) => r.startsWith(bare))
      })
      if (dropped.length > 0) {
        push('dropped_number', 'error', id,
          `Original number(s) dropped: ${[...new Set(dropped)].join(', ')}.`,
          'Restore the exact original number(s) and qualifiers.')
      }
    }

    // Metrics: suggested numbers must be listed + flagged; scale must fit.
    const origNumbers = new Set(extractNumbers(original).map((n) => n.replace(/[%+x]$/, '')))
    const newNumbers = extractNumbers(rewritten).filter(
      (n) => !origNumbers.has(n.replace(/[%+x]$/, ''))
    )
    const listedMetrics = Array.isArray(b.addedMetrics) ? b.addedMetrics : []
    if (newNumbers.length > 0 && listedMetrics.length === 0) {
      push('metric_unflagged', 'error', id,
        `New number(s) ${[...new Set(newNumbers)].join(', ')} appear but addedMetrics is empty.`,
        'List every suggested metric in addedMetrics so it stays flagged suggested_unverified for admin.')
    }
    if (listedMetrics.length > 0 && b.metricStatus !== 'suggested_unverified') {
      push('metric_unflagged', 'error', id,
        `addedMetrics present but metricStatus is "${b.metricStatus || 'missing'}", not "suggested_unverified".`,
        'Set metricStatus to suggested_unverified; suggested metrics are never verified facts.')
    }
    if (newNumbers.length > 2) {
      push('metric_overstacking', 'review', id,
        `${newNumbers.length} new numbers stacked in one bullet.`,
        'Keep at most 1-2 suggested metrics that naturally fit this work.')
    }
    const pctOver = rewritten.match(/\b(?:reduc\w*|cut|lower\w*|decreas\w*|drop\w*)\b[^.]{0,40}?\b(1\d\d|[2-9]\d\d)%/i)
    if (pctOver) {
      push('metric_no_sense', 'error', id,
        `Impossible reduction of ${pctOver[1]}%.`, 'Use a plausible suggested metric or a qualitative outcome.')
    }
    if (b.section === 'projects' && !/\$/.test(original) && /\$\s*\d+(?:\.\d+)?\s*[mb]\b|\b\d+(?:\.\d+)?\s*tb\b|\bmillion\s+users?\b/i.test(rewritten)) {
      push('metric_no_sense', 'error', id,
        'Project bullet gained enterprise-scale money/data/users not in the original.',
        'Use project-scale metrics (dataset size, accuracy, latency, hours) or none.')
    }

    // Skill sense: woven skill must connect to this bullet's work.
    for (const kw of Array.isArray(b.addedKeywords) ? b.addedKeywords : []) {
      const kwNorm = normText(kw)
      if (!kwNorm || normText(original).includes(kwNorm)) continue
      const suggested = suggestedBySkill.get(kwNorm)
      if (suggested && suggested.has(id)) continue
      if (anchorScore(kw, original).score > 0) continue
      push('skill_no_sense', 'review', id,
        `Skill "${kw}" was woven in but code found no anchor in this bullet's original work.`,
        `Keep "${kw}" only if it genuinely fits this bullet's work; otherwise move it to a bullet where it makes sense or leave it out.`)
    }
  }

  for (const [opener, count] of openerCounts) {
    if (count >= 3) {
      push('generic_bullet', 'review', null,
        `Opener "${opener}" repeats ${count} times.`,
        'Vary openers with verbs that match each bullet\'s actual work.')
    }
  }

  // YOE invention (summary + bullets).
  const yoeClaims = []
  const claimRe = /\b(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)\b/gi
  let cm
  const summaryText = String(summary || '')
  while ((cm = claimRe.exec(summaryText)) !== null) yoeClaims.push({ years: parseFloat(cm[1]), where: 'summary' })
  const verifiedNum = parseFloat(String(verifiedYoe || '').match(/\d+(?:\.\d+)?/)?.[0] || '')
  const originalYoeNums = new Set(
    [...String(originalSummary || '').matchAll(/\b(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)\b/gi)].map((x) => parseFloat(x[1]))
  )
  for (const claim of yoeClaims) {
    if (Number.isFinite(verifiedNum) && verifiedNum > 0) {
      if (Math.abs(claim.years - verifiedNum) > 0.01) {
        push('yoe_invented', 'error', null,
          `Summary claims ${claim.years} years but verified YOE is "${verifiedYoe}".`,
          `Use exactly "${verifiedYoe}" or mention no years.`)
      }
    } else if (!originalYoeNums.has(claim.years)) {
      push('yoe_invented', 'error', null,
        `Summary claims ${claim.years} years but YOE is unverified and the original summary did not state it.`,
        'Remove the years claim; do not invent experience length.')
    }
  }
  if (Number.isFinite(verifiedNum) && verifiedNum > 0 && verifiedNum < 5 && /\bexpert in\b|\bmastery of\b/i.test(summaryText)) {
    push('generic_bullet', 'review', null,
      `Summary says Expert/Mastery with ${verifiedYoe} verified experience.`,
      'Calibrate to Skilled in / Hands-on with.')
  }

  // Section preservation: nothing present in canonical may vanish in output.
  if (outputSections && typeof outputSections === 'object') {
    for (const field of ['certifications', 'achievements', 'languages', 'links', 'education', 'projects']) {
      const input = Array.isArray(canonicalResume?.[field]) ? canonicalResume[field] : []
      if (input.length === 0) continue
      const output = Array.isArray(outputSections[field]) ? outputSections[field] : []
      const outputNorm = output.map((o) => normText(itemText(o))).join(' | ')
      for (const item of input) {
        const text = itemText(item)
        const keyTokens = [...contentTokens(text)].slice(0, 4)
        const url = typeof item === 'object' ? (item.url || '') : ''
        const preserved = (url && outputNorm.includes(normText(url))) ||
          (keyTokens.length > 0 && keyTokens.every((t) => outputNorm.includes(t))) ||
          (text && outputNorm.includes(normText(text)))
        if (!preserved) {
          push('section_loss', 'error', null,
            `${field} item dropped: "${text.slice(0, 80)}".`,
            `Copy every ${field} item verbatim into the output; never drop or invent section items.`)
        }
      }
      // Project dates specifically.
      if (field === 'projects') {
        for (const proj of input) {
          const dates = String(proj?.dates || '').trim()
          if (dates && !output.some((o) => String(o?.dates || '').trim() === dates)) {
            push('section_loss', 'error', null,
              `Project "${proj?.name || proj?.title || ''}" lost its dates "${dates}".`,
              'Preserve project dates exactly.')
          }
        }
      }
    }
    if (outputSections.categorizedSkills && typeof outputSections.categorizedSkills === 'object') {
      const categorized = Object.values(outputSections.categorizedSkills).flat().map(normText)
      const bulletCorpus = normText(bullets.map((b) => b.rewritten || '').join(' '))
      for (const skill of existingSkills || []) {
        const sk = normText(skill)
        if (sk && !categorized.some((c) => c.includes(sk) || sk.includes(c)) && !bulletCorpus.includes(sk)) {
          push('section_loss', 'review', null,
            `Existing skill "${skill}" vanished from categorizedSkills and bullets.`,
            'Preserve every existing skill in categorizedSkills.')
        }
      }
    }
  }

  return {
    issues,
    errors: issues.filter((i) => i.severity === 'error'),
    reviews: issues.filter((i) => i.severity === 'review'),
    passed: issues.every((i) => i.severity !== 'error'),
  }
}

/** Admin-facing flags: everything Aditya must verify on the call before sending. */
export function buildAdminFlags(bullets = []) {
  const flags = []
  for (const b of Array.isArray(bullets) ? bullets : []) {
    if (Array.isArray(b.addedMetrics) && b.addedMetrics.length > 0) {
      flags.push({
        bulletId: b.bulletId || null, kind: 'suggested_metric',
        metricStatus: 'suggested_unverified', addedMetrics: b.addedMetrics,
        rewritten: b.rewritten || b.rewrittenText || '', original: b.original || '',
        action: 'Verify or adjust this suggested metric with the candidate on the call before sending.',
      })
    }
    if (b.isNewAdded) {
      flags.push({
        bulletId: b.bulletId || null, kind: 'new_added_bullet',
        rewritten: b.rewritten || b.rewrittenText || '', original: '',
        action: 'Confirm this suggested bullet is true work before sending; excluded from DOCX until confirmed.',
      })
    }
  }
  return flags
}

export default { detectVerbTense, checkBulletTense, buildRewriteBrief, checkRewrite, buildAdminFlags }
