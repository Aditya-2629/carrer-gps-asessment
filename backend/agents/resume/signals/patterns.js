 /**
 * Deterministic Signal Patterns & Keyword Dictionaries — V2.5 Phase 1
 *
 * Centralized configuration for regex patterns and keyword matchers
 * used in deterministic pre-processing signals (BulletSignals, ContactMergeSignal, QuantificationRollup).
 */
// Round69: array/object String() coercion se asal fake/crash nahi
const s69=(v)=>typeof v==='string'?v:(typeof v==='number'&&Number.isFinite(v)?String(v):'')

// Version/year numbers are not quantified impact (Lane B, 28 Dec):
// the standalone \d{2,} quantifier below counted "Angular 10/12" as
// a metric. Mirror of metricDensity.stripNonMetricNumbers (importing
// it here would cycle); keep the two in sync. Strip before matching.
export function stripVersionNumbersForQuantifier(s) {
  return s69(s)
    .replace(/\b(?:exp|proj|edu|cert)_\d+_b\d+\b/gi, ' ')
    .replace(/\b(?:bootstrap|angular(?:js)?|react(?:\s*native)?|vue(?:\.?js)?|node(?:\.?js)?|java(?:script)?|typescript|python|spring(?:\s*boot)?|html|css|oauth|wcag|webpack|jest|kubernetes|docker|postgresql|postgres|mysql|mongodb|redis|kafka|elasticsearch|next(?:\.?js)?|express|django|flask|laravel|rails|php|\.?net|go|rust|swift|kotlin|android|ios|sql\s*server|section|iso|soc|pci(?:\s*dss)?|edi|icd|cpt|hcpcs|hl7|fhir|hipaa)\s*(?:\.js)?\s*-?\s*v?\s*\(?\s*\d+(?:\.\d+)*(?:\.x)?(?:\s*\/\s*\d+(?:\.\d+)*(?:\.x)?)*\s*\)?/gi, ' ')
    .replace(/\b(?![pP]9[59]\b)[A-Za-z]{1,4}\d+(?:\.\d+)?(?:\.js)?\b/g, ' ')
    .replace(/\bv\d+(?:\.\d+)*\b/gi, ' ')
    .replace(/\b\d+(?:\.\d+)?\.x\b/gi, ' ')
    .replace(/\b24\s*\/\s*7\b/g, ' ')
    .replace(/\b(?:19|20)\d{2}\b/g, ' ')
    .replace(/\b\d+(?:\.\d+)?\+?\s*(?:years?|yrs?|months?)\b/gi, ' ')
}

// ── Quantifier Patterns ────────────────────────────────────────────────────────
// Matches %, multipliers, currencies, time metrics, counts with units, and scale descriptors
export const QUANTIFIER_PATTERNS = [
  // Percentage matches (e.g., "35%", "94%")
  /\b\d+(?:\.\d+)?%/g,
  // Multipliers (e.g., "3x", "10X", "3.5x")
  /\b\d+(?:\.\d+)?[xX]\b/g,
  // Currency values (e.g., "$100k", "$50", "$", ₹, INR, €, £)
  /(?:(?:[\$€£₹]|\b(?:Rs\.?|INR|CAD|AUD)\s*)\s*\d[\d,]*(?:\.\d+)?\s*(?:k|m|b|million|billion|lakhs?|crores?|cr|l)?\b|\b[\d,]+(?:\.\d+)?\s*(?:lakhs?|crores?)\s*(?:INR|Rs\.?)?\b)/gi,
  // Time savings, durations & turnarounds (e.g., "40+ manual hours", "8 hours to 4 hours", "90 minutes", "6+ hours", "ms", "seconds")
  /\b\d+(?:\.\d+)?\+?\s*(?:(?:manual|working|analytical|engineering|operational|labor)\s+)?(?:hours?|hrs?|minutes?|mins?|seconds?|sec|ms|milliseconds?|days?|weeks?|months?)\b/gi,
  /\b(?:from\s+)?\d+\s*(?:hours?|hrs?|days?|weeks?|mins?|minutes?|seconds?|ms)?\s*(?:to|–|-|down to)\s*(?:under\s+)?\d+\s*(?:hours?|hrs?|days?|weeks?|mins?|minutes?|seconds?|ms)\b/gi,
  // Scale, volume, counts & team size (e.g., "50,000+ transactions", "15-person team", "100K+ users", "15+ reports", "30+ queries")
  /\b\d+(?:,\d{3})*\+?(?:-(?:person|query|model|tool|node|cluster|pipeline|member|engineer|developer|seat))?\s*(?:[a-z]+-)?(?:financial|operational|clinical|concurrent|active|daily|monthly|annual|historical|enterprise|production|unique|cross-functional|internal)?\s*(?:tools?|queries|releases?|users?|members?|faculty|engineers?|sessions?|requests?|events\/second|events|records?|transactions?|tables?|deployments?|services?|reports?|dashboards?|features?|tickets?|bugs?|defects?|vulnerabilities?|cves?|test cases?|builds?|pipelines?|nodes?|clusters?|servers?|containers?|pods?|patients?|beds?|clients?|customers?|accounts?|leads?|team)\b/gi,
  /\b\d+(?:,\d{3})*(?:\.\d+)?\s*(?:[kKmMbB]|million|billion)\+?(?:\s*(?:users?|customers?|clients?|transactions?|records?|requests?|events?|queries?))?\b/gi,
  /\b(?:\d+\s*-?\s*person(?:\s+(?:team|squad|pod|group|department|org|organization|engineers|staff|members))?|team\s+of\s+\d+|led\s+\d+\s*(?:engineers|developers|people|analysts|members|designers))\b/gi,
  // Standalone numbers or numbers with common metric units (e.g., "850ms", "120ms", "50ms", "170", "50", "20+", "12k")
  /\b\d{2,}(?:,\d{3})*(?:\.\d+)?(?:\+)?(?:ms|s|sec|min|k|K|m|M|B)?\b/g,
]

// ── Outcome Verbs ──────────────────────────────────────────────────────────────
// Matches reduc*, increas*, improv*, cut, eliminat*, achiev*, sav*, enabl*, cutting, and -ing forms
export const OUTCOME_VERBS_REGEX = /\b(reduc(?:e|ed|es|ing|tion|tions)?|increas(?:e|ed|es|ing)?|improv(?:e|ed|es|ing|ement|ements)?|cut(?:s|ting)?|eliminat(?:e|ed|es|ing|ion|ions)?|achiev(?:e|ed|es|ing|ement|ements)?|sav(?:e|ed|es|ing|ings)?|enabl(?:e|ed|es|ing)?)\b/i

// ── Contact Merge Detection Patterns ───────────────────────────────────────────
// Detects email, phone number, and professional URLs in summary_001
export const CONTACT_PATTERNS = {
  // Email address pattern
  email: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/i,
  // Phone number pattern (various US/international phone formats)
  phone: /(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/,
  // Professional URL or bare domain pattern (linkedin.com/, github.com/, or bare domains)
  url: /(?:linkedin\.com\/|github\.com\/|[a-zA-Z0-9-]+\.(?:com|org|io|dev|net|me|ai)\b)/i,
}

// ── Qualitative STAR / CAR Outcomes ───────────────────────────────────────────
// Matches purpose/result clauses demonstrating problem-solving or business value
export const QUALITATIVE_OUTCOME_REGEX =
  /\b(?:to retire|replacing|enforcing|eliminating|preventing|enabling|giving|ensuring|validating|improving|reducing|cutting|shortening|speeding up|lifting|raising|strengthening|simplifying|streamlining|modernizing|automating|securing|sustaining|achieving|delivering)\b/i

// ── Weak / Passive Opening Verbs ───────────────────────────────────────────────
export const WEAK_OPENER_REGEX =
  /^(?:Using|Utilizing|Utilized|Used|Worked on|Working on|Responsible for|Helped|Assisted|Supported|Contributed to|Involved in|Tasked with|Handled|Participated in|Partnering with|Partnered with|Collaborated with|Collaborating with)\b/i

// ── AI Buzzwords & Robotic Clichés ────────────────────────────────────────────
export const AI_BUZZWORDS_REGEX =
  /\b(?:synergized|synergistic|spearheaded cutting-edge|paradigm|holistic|leverage|leveraging|utilized|utilizing|seamlessly|testament to|poised to|dynamic environment|fast-paced environment|go-getter|thought leader|best-in-class|world-class|mission-critical|delved|tapestry|orchestrated a myriad)\b/i

// ── Gerund Opener Regex ────────────────────────────────────────────────────────
export const GERUND_OPENER_REGEX = /^[•\-*▪–—\s]*([a-zA-Z]+ing)\b/i

// ── Common Irregular Past Tense Verbs ─────────────────────────────────────────
export const IRREGULAR_PAST_VERBS = new Set([
  'built', 'led', 'wrote', 'drove', 'oversaw', 'ran', 'held', 'made', 'cut', 'split',
  'set', 'sent', 'spent', 'spoke', 'chose', 'drew', 'grew', 'threw', 'flew', 'knew',
  'began', 'swam', 'sang', 'drank', 'found', 'wound', 'bound', 'ground', 'stood',
  'understood', 'struck', 'stuck', 'strung', 'hung', 'swung', 'dug', 'spun', 'won',
  'shot', 'met', 'fed', 'bled', 'bred', 'fled', 'sped', 'left', 'slept', 'swept',
  'wept', 'crept', 'lost', 'sold', 'bought', 'brought', 'caught', 'thought', 'taught',
])

// ── Common Present Tense Verbs for Engineering / Technical Resumes ────────────
export const COMMON_PRESENT_VERBS = new Set([
  'architect', 'automate', 'build', 'configure', 'coordinate', 'create', 'deliver',
  'deploy', 'design', 'develop', 'direct', 'drive', 'engineer', 'enforce', 'ensure',
  'establish', 'execute', 'guide', 'implement', 'integrate', 'lead', 'maintain',
  'manage', 'mentor', 'migrate', 'modernize', 'monitor', 'optimize', 'orchestrate',
  'oversee', 'perform', 'refactor', 'remediate', 'resolve', 'scale', 'secure',
  'spearhead', 'standardize', 'streamline', 'support', 'test', 'troubleshoot', 'write',
  'analyze', 'author', 'collaborate', 'conduct', 'construct', 'facilitate', 'partner'
])

/**
 * Normalizes an opening verb into a base stem for repetition tracking.
 */
export function getVerbStem(word = '') {
  if (!s69(word)) return ''
  const lower = s69(word).toLowerCase().trim()
  const irregularMap = {
    built: 'build', building: 'build', builds: 'build', build: 'build',
    led: 'lead', leading: 'lead', leads: 'lead', lead: 'lead',
    wrote: 'write', writing: 'write', writes: 'write', write: 'write',
    drove: 'drive', driving: 'drive', drives: 'drive', drive: 'drive',
    oversaw: 'oversee', overseeing: 'oversee', oversees: 'oversee', oversee: 'oversee',
    ran: 'run', running: 'run', runs: 'run', run: 'run',
    held: 'hold', holding: 'hold', holds: 'hold', hold: 'hold',
    made: 'make', making: 'make', makes: 'make', make: 'make',
    cut: 'cut', cutting: 'cut', cuts: 'cut',
    split: 'split', splitting: 'split', splits: 'split',
    set: 'set', setting: 'set', sets: 'set',
    sent: 'send', sending: 'send', sends: 'send', send: 'send',
    spent: 'spend', spending: 'spend', spends: 'spend', spend: 'spend',
  }
  if (irregularMap[lower]) return irregularMap[lower]
  if (lower.endsWith('ing')) {
    const base = lower.slice(0, -3)
    if (base.length > 2 && base[base.length - 1] === base[base.length - 2]) {
      return base.slice(0, -1)
    }
    return base
  }
  if (lower.endsWith('ed')) {
    const base = lower.slice(0, -2)
    if (base.length > 2 && base[base.length - 1] === base[base.length - 2]) {
      return base.slice(0, -1)
    }
    return base
  }
  if (lower.endsWith('es')) return lower.slice(0, -2)
  if (lower.endsWith('s') && !lower.endsWith('ss')) return lower.slice(0, -1)
  return lower
}

/**
 * Converts a gerund (-ing) verb into either present tense or past tense.
 */
export function normalizeGerundVerb(word = '', isPresent = true) {
  if (!s69(word)) return ''
  const lower = s69(word).toLowerCase().trim()
  const gerundToPresent = {
    remediating: 'Remediate',
    designing: 'Design',
    building: 'Build',
    leading: 'Lead',
    refactoring: 'Refactor',
    developing: 'Develop',
    implementing: 'Implement',
    creating: 'Create',
    architecting: 'Architect',
    automating: 'Automate',
    authoring: 'Author',
    prototyping: 'Prototype',
    partnering: 'Partner',
    collaborating: 'Collaborate',
    applying: 'Apply',
    using: 'Apply',
    securing: 'Secure',
    configuring: 'Configure',
    orchestrating: 'Orchestrate',
    optimizing: 'Optimize',
    hardening: 'Harden',
    driving: 'Drive',
    spearheading: 'Spearhead',
    migrating: 'Migrate',
    establishing: 'Establish',
    integrating: 'Integrate',
    deploying: 'Deploy',
    conducting: 'Conduct',
    analyzing: 'Analyze',
    directing: 'Direct',
    managing: 'Manage',
    scaling: 'Scale',
    testing: 'Test',
    monitoring: 'Monitor',
    maintaining: 'Maintain',
    installing: 'Install',
    using: 'Use',
    triaging: 'Triage',
    capturing: 'Capture',
    reviewing: 'Review',
    investigating: 'Investigate',
    utilizing: 'Utilize',
    leveraging: 'Leverage',
    examining: 'Examine',
    replacing: 'Replace',
    comparing: 'Compare',
  }
  const gerundToPast = {
    remediating: 'Remediated',
    designing: 'Designed',
    building: 'Built',
    leading: 'Led',
    refactoring: 'Refactored',
    developing: 'Developed',
    implementing: 'Implemented',
    creating: 'Created',
    architecting: 'Architected',
    automating: 'Automated',
    authoring: 'Authored',
    prototyping: 'Prototyped',
    partnering: 'Partnered',
    collaborating: 'Collaborated',
    applying: 'Applied',
    using: 'Used',
    installing: 'Installed',
    securing: 'Secured',
    configuring: 'Configured',
    orchestrating: 'Coordinated',
    optimizing: 'Optimized',
    hardening: 'Hardened',
    driving: 'Drove',
    spearheading: 'Spearheaded',
    migrating: 'Migrated',
    establishing: 'Established',
    integrating: 'Integrated',
    deploying: 'Deployed',
    conducting: 'Conducted',
    analyzing: 'Analyzed',
    directing: 'Directed',
    managing: 'Managed',
    scaling: 'Scaled',
    testing: 'Tested',
    monitoring: 'Monitored',
    maintaining: 'Maintained',
    triaging: 'Triaged',
    capturing: 'Captured',
    reviewing: 'Reviewed',
    investigating: 'Investigated',
    utilizing: 'Utilized',
    leveraging: 'Leveraged',
    examining: 'Examined',
    replacing: 'Replaced',
    comparing: 'Compared',
  }

  if (isPresent) {
    if (gerundToPresent[lower]) return gerundToPresent[lower]
  } else {
    if (gerundToPast[lower]) return gerundToPast[lower]
  }
  return word
}

/**
 * Maps irregular past verbs and -ed/-ing verbs into active present-tense action verbs.
 */
export function toPresentTense(word = '') {
  if (!word || typeof word !== 'string') return ''
  const trimmed = word.trim()
  const lower = trimmed.toLowerCase()

  const irregularPastToPresent = {
    built: 'Build',
    led: 'Lead',
    wrote: 'Write',
    drove: 'Drive',
    oversaw: 'Oversee',
    ran: 'Run',
    held: 'Hold',
    made: 'Make',
    cut: 'Cut',
    split: 'Split',
    set: 'Set',
    sent: 'Send',
    spent: 'Spend',
    spoke: 'Speak',
    chose: 'Choose',
    drew: 'Draw',
    grew: 'Grow',
    threw: 'Throw',
    flew: 'Fly',
    knew: 'Know',
    began: 'Begin',
    found: 'Find',
    stood: 'Stand',
    understood: 'Understand',
    won: 'Win',
    met: 'Meet',
    fed: 'Feed',
    fled: 'Flee',
    left: 'Leave',
    slept: 'Sleep',
    lost: 'Lose',
    sold: 'Sell',
    bought: 'Buy',
    brought: 'Bring',
    caught: 'Catch',
    thought: 'Think',
    taught: 'Teach',
  }

  if (irregularPastToPresent[lower]) {
    return irregularPastToPresent[lower]
  }

  // If already a gerund, convert
  if (lower.endsWith('ing')) {
    return normalizeGerundVerb(trimmed, true)
  }

  // Specific common past tense technical verbs mapping:
  const pastToPresent = {
    analyzed: 'Analyze',
    answered: 'Answer',
    applied: 'Apply',
    architected: 'Architect',
    authored: 'Author',
    automated: 'Automate',
    built: 'Build',
    cleaned: 'Clean',
    collaborated: 'Collaborate',
    compiled: 'Compile',
    conducted: 'Conduct',
    configured: 'Configure',
    constructed: 'Construct',
    containerized: 'Containerize',
    coordinated: 'Coordinate',
    created: 'Create',
    delivered: 'Deliver',
    deployed: 'Deploy',
    designed: 'Design',
    developed: 'Develop',
    directed: 'Direct',
    documented: 'Document',
    drafted: 'Draft',
    engineered: 'Engineer',
    enforced: 'Enforce',
    ensured: 'Ensure',
    established: 'Establish',
    evaluated: 'Evaluate',
    executed: 'Execute',
    extracted: 'Extract',
    facilitated: 'Facilitate',
    formulated: 'Formulate',
    gathered: 'Gather',
    generated: 'Generate',
    guided: 'Guide',
    implemented: 'Implement',
    instituted: 'Institute',
    integrated: 'Integrate',
    investigated: 'Investigate',
    launched: 'Launch',
    led: 'Lead',
    maintained: 'Maintain',
    managed: 'Manage',
    mentored: 'Mentor',
    migrated: 'Migrate',
    modeled: 'Model',
    modelled: 'Model',
    modernized: 'Modernize',
    monitored: 'Monitor',
    navigated: 'Navigate',
    operated: 'Operate',
    optimized: 'Optimize',
    orchestrated: 'Orchestrate',
    overhauled: 'Overhaul',
    parsed: 'Parse',
    partnered: 'Partner',
    performed: 'Perform',
    piloted: 'Pilot',
    prepared: 'Prepare',
    presented: 'Present',
    produced: 'Produce',
    programmed: 'Program',
    prototyped: 'Prototype',
    provided: 'Provide',
    queried: 'Query',
    reduced: 'Reduce',
    refactored: 'Refactor',
    remediated: 'Remediate',
    resolved: 'Resolve',
    reviewed: 'Review',
    scaled: 'Scale',
    secured: 'Secure',
    spearheaded: 'Spearhead',
    standardized: 'Standardize',
    streamlined: 'Streamline',
    supervised: 'Supervise',
    supported: 'Support',
    synthesized: 'Synthesize',
    tested: 'Test',
    trained: 'Train',
    transformed: 'Transform',
    translated: 'Translate',
    troubleshot: 'Troubleshoot',
    unified: 'Unify',
    upgraded: 'Upgrade',
    validated: 'Validate',
    verified: 'Verify',
    investigated: 'Investigate',
    examined: 'Examine',
    replaced: 'Replace',
    compared: 'Compare',
    evaluated: 'Evaluate',
    facilitated: 'Facilitate',
    reconciled: 'Reconcile',
    consolidated: 'Consolidate',
    generated: 'Generate',
    integrated: 'Integrate',
    eliminated: 'Eliminate',
    coordinated: 'Coordinate',
    captured: 'Capture',
    configured: 'Configure',
    documented: 'Document',
    executed: 'Execute',
    resolved: 'Resolve',
    updated: 'Update',
    created: 'Create',
    managed: 'Manage',
    improved: 'Improve',
    reduced: 'Reduce',
    achieved: 'Achieve',
    produced: 'Produce',
    defined: 'Define',
    ensured: 'Ensure',
    determined: 'Determine',
    utilized: 'Utilize',
    leveraged: 'Leverage',
    prepared: 'Prepare',
    scheduled: 'Schedule',
    secured: 'Secure',
    structured: 'Structure',
    completed: 'Complete',
    used: 'Use',
    installed: 'Install',
    utilized: 'Utilize',
    leveraged: 'Leverage',
    triaged: 'Triage',
    secured: 'Secure',
    captured: 'Capture',
    examined: 'Examine',
    replaced: 'Replace',
    compared: 'Compare',
    investigated: 'Investigate',
    reviewed: 'Review',
    pinpointed: 'Pinpoint',
    uncovered: 'Uncover',
    mitigated: 'Mitigate',
    shortened: 'Shorten',
    saved: 'Save',
    lowered: 'Lower',
    prioritized: 'Prioritize',
    processed: 'Process',
    forecasted: 'Forecast',
    modeled: 'Model',
    predicted: 'Predict',
    visualized: 'Visualize',
    queried: 'Query',
    ingested: 'Ingest',
    parsed: 'Parse',
    reported: 'Report',
    aligned: 'Align',
    audited: 'Audit',
    consolidated: 'Consolidate',
    converted: 'Convert',
    debugged: 'Debug',
    diagnosed: 'Diagnose',
    eliminated: 'Eliminate',
    enabled: 'Enable',
    enhanced: 'Enhance',
    escalated: 'Escalate',
    facilitated: 'Facilitate',
    gathered: 'Gather',
    generated: 'Generate',
    identified: 'Identify',
    improved: 'Improve',
    increased: 'Increase',
    integrated: 'Integrate',
    launched: 'Launch',
    maintained: 'Maintain',
    mapped: 'Map',
    mentored: 'Mentor',
    migrated: 'Migrate',
    modernized: 'Modernize',
    monitored: 'Monitor',
    optimized: 'Optimize',
    orchestrated: 'Coordinate',
    owned: 'Own',
    partnered: 'Partner',
    performed: 'Perform',
    prepared: 'Prepare',
    produced: 'Produce',
    provisioned: 'Provision',
    published: 'Publish',
    quantified: 'Quantify',
    reconciled: 'Reconcile',
    reduced: 'Reduce',
    refactored: 'Refactor',
    resolved: 'Resolve',
    scaled: 'Scale',
    shipped: 'Ship',
    spearheaded: 'Spearhead',
    standardized: 'Standardize',
    streamlined: 'Streamline',
    supported: 'Support',
    tested: 'Test',
    tracked: 'Track',
    trained: 'Train',
    transformed: 'Transform',
    translated: 'Translate',
    tuned: 'Tune',
    validated: 'Validate',
    verified: 'Verify',
    prototyped: 'Prototype',
  }

  if (pastToPresent[lower]) {
    return pastToPresent[lower]
  }

  // Dictionary-only: return unknown verbs unchanged (never blindly strip -ed/-ing)
  return trimmed
}

export default {
  QUANTIFIER_PATTERNS,
  OUTCOME_VERBS_REGEX,
  CONTACT_PATTERNS,
  QUALITATIVE_OUTCOME_REGEX,
  WEAK_OPENER_REGEX,
  AI_BUZZWORDS_REGEX,
  GERUND_OPENER_REGEX,
  IRREGULAR_PAST_VERBS,
  COMMON_PRESENT_VERBS,
  getVerbStem,
  normalizeGerundVerb,
  toPresentTense,
}

