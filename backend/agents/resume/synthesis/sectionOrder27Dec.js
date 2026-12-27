// Section order variant (27 Dec 2026, unseen test): Darshan par ek
// judge ko original ki Core Competencies upar wali hierarchy zyada
// scan-friendly lagi, skills neeche hona naya wala kamzor point tha;
// doosra judge metric-led summary/headline par naya chuna (split).
// Alekya layout (proof-first) se takraav judge se hi suljhega, isliye
// dono order code support karega par DEFAULT abhi nahi badlega —
// bina evidence default badalna mana hai. Variant sirf config/flag se:
// explicit opt > resume.sectionOrderVariant > env
// RESUME_SECTION_ORDER_VARIANT > default proof-first.
// USP dono mein barkaraar: skills wall poora, koi section gayab nahi,
// suggested metric/prep par order ka koi asar nahi. Zero paid, local.

export const SECTION_ORDER_VARIANTS = Object.freeze({
  'proof-first': Object.freeze({
    label: 'Proof-first (Alekya/r7 default)',
    order: Object.freeze(['summary', 'experience', 'projects', 'skills',
      'education', 'certifications']),
    skillsHeading: 'Technical Skills',
    evidence: 'Alekya benchmark + r7 order; default hai, evidence bina nahi badlega',
  }),
  'competencies-first': Object.freeze({
    label: 'Competencies-first (Darshan original hierarchy, judge pending)',
    order: Object.freeze(['summary', 'skills', 'experience', 'projects',
      'education', 'certifications']),
    skillsHeading: 'Core Competencies',
    evidence: 'Darshan unseen split: ek judge ko competencies-upar scan-friendly laga; faisla judge A/B se hoga',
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

export function normalizeSectionOrderVariant(value) {
  if (!value) return null
  return ALIASES[String(value).trim().toLowerCase()] || null
}

// Resolver: kaun sa order chalega aur kahan se aaya, dono labelled.
// Galat value par default chalega aur valid=false dikhega — chupchaap
// doosra order kabhi nahi lagega.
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
      note: `galat sectionOrderVariant "${value}" — default proof-first chalega` }
  }
  return { variant: DEFAULT_SECTION_ORDER_VARIANT, source: 'default',
    requested: null, valid: true,
    ...SECTION_ORDER_VARIANTS[DEFAULT_SECTION_ORDER_VARIANT] }
}

export function buildSectionOrderInstruction(resolved) {
  const r = resolved || resolveSectionOrderVariant()
  return `SECTION ORDER (config/flag se, brief.sectionOrder): variant=${r.variant} (${r.source}), order=${r.order.join(' > ')}, skills heading="${r.skillsHeading}". ` +
    (r.variant === 'competencies-first'
      ? 'Skills/competencies section summary ke turant baad aayega, phir experience/projects — wall poora rakho, koi skill ghatao mat, bullet proof aur suggested metric waisa hi rahega. Ye judge A/B variant hai, content nahi badlega sirf hierarchy badlegi.'
      : 'Proof-first default hai: experience/projects pehle, skills wall uske baad — wall poora rakho, koi section gayab nahi.')
}
