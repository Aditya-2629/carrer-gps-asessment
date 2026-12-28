// Section order variant (27 Dec 2026, unseen test): on Darshan, one
// judge found the original's Core Competencies-on-top hierarchy more
// scan-friendly, and skills lower down was the new version's weak point;
// the other judge picked the new one for its metric-led summary/headline (split).
// The clash with the Alekya layout (proof-first) will be settled by judges only, so
// code supports both orders but the DEFAULT does not change yet —
// changing the default without evidence is not allowed. Variant only via config/flag:
// explicit opt > resume.sectionOrderVariant > env
// RESUME_SECTION_ORDER_VARIANT > default proof-first.
// USP kept in both: skills wall complete, no section missing,
// order has no effect on suggested metrics/prep. Zero paid, local.

export const SECTION_ORDER_VARIANTS = Object.freeze({
  'proof-first': Object.freeze({
    label: 'Proof-first (Alekya/r7 default)',
    order: Object.freeze(['summary', 'experience', 'projects', 'skills',
      'education', 'certifications']),
    skillsHeading: 'Technical Skills',
    evidence: 'Alekya benchmark + r7 order; this is the default, will not change without evidence',
  }),
  'competencies-first': Object.freeze({
    label: 'Competencies-first (Darshan original hierarchy, judge pending)',
    order: Object.freeze(['summary', 'skills', 'experience', 'projects',
      'education', 'certifications']),
    skillsHeading: 'Core Competencies',
    evidence: 'Darshan unseen split: one judge found competencies-on-top scan-friendly; decision will come from judge A/B',
  }),
})

export const DEFAULT_SECTION_ORDER_VARIANT = 'proof-first'

const ALIASES = {
  'proof-first': 'proof-first', alekya: 'proof-first', r7: 'proof-first',
  'skills-below': 'proof-first',
  'competencies-first': 'competencies-first',
  'core-competencies-first': 'competencies-first',
  'skills-first': 'competencies-first', competencies: 'competencies-first',
  'skills-upar': 'competencies-first',
}

// Round70: array variant String() coercion se competencies-first asal
// variant + valid:true fake banta tha (Alekya layout lane). Sirf asal string.
export function normalizeSectionOrderVariant(value) {
  if (!value || typeof value !== 'string') return null
  return ALIASES[value.trim().toLowerCase()] || null
}

// Resolver: which order will run and where it came from, both labelled.
// On a wrong value the default runs and valid=false shows — another
// order will never be applied silently.
export function resolveSectionOrderVariant({ variant = null, resume = null, env = null } = {}) {
  const envValue = env === null
    ? (typeof process !== 'undefined' ? process.env?.RESUME_SECTION_ORDER_VARIANT : null)
    : env
  const candidates = [
    ['explicit_opt', variant],
    ['resume.sectionOrderVariant', resume?.sectionOrderVariant],
    ['env_RESUME_SECTION_ORDER_VARIANT', envValue],
  ]
  for (const [source, value] of candidates) {
    if (value === null || value === undefined || value === '') continue
    const normalized = normalizeSectionOrderVariant(value)
    if (normalized) {
      return { variant: normalized, source, requested: value, valid: true,
        ...SECTION_ORDER_VARIANTS[normalized] }
    }
    return { variant: DEFAULT_SECTION_ORDER_VARIANT, source,
      requested: value, valid: false,
      ...SECTION_ORDER_VARIANTS[DEFAULT_SECTION_ORDER_VARIANT],
      note: `wrong sectionOrderVariant "${value}" — default proof-first will run` }
  }
  return { variant: DEFAULT_SECTION_ORDER_VARIANT, source: 'default',
    requested: null, valid: true,
    ...SECTION_ORDER_VARIANTS[DEFAULT_SECTION_ORDER_VARIANT] }
}

export function buildSectionOrderInstruction(resolved) {
  // Round77: array/garbage resolved par r.order.join crash tha — default honest.
  const r = (resolved && typeof resolved === 'object' && !Array.isArray(resolved)
    && Array.isArray(resolved.order) && resolved.order.every((x) => typeof x === 'string')
    && typeof resolved.variant === 'string') ? resolved : resolveSectionOrderVariant()
  return `SECTION ORDER (via config/flag, brief.sectionOrder): variant=${r.variant} (${r.source}), order=${r.order.join(' > ')}, skills heading="${r.skillsHeading}". ` +
    (r.variant === 'competencies-first'
      ? 'Skills/competencies section comes right after the summary, then experience/projects — keep the wall complete, do not drop any skill, bullet proof and suggested metrics stay as they are. This is a judge A/B variant; content will not change, only the hierarchy will.'
      : 'Proof-first is the default: experience/projects first, skills wall after that — keep the wall complete, no section missing.')
}
