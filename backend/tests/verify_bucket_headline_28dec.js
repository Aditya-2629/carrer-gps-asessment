/**
 * Fix 3 + 5 tod-phod — 28 Dec 2026 IST. Zero paid: mock/deterministic only,
 * koi OpenRouter/Apify/Mongo call nahi (generateFn mock seam).
 * (3) Explicit target specialization (Senior Full Stack) employer domain
 *     (healthcare) ko haraaye; generic role par domain primary rahe.
 * (5) Headline metric% employer se match kare (40% Abbott ka hai,
 *     Bank of America ke saath reject), Open to Work hamesha.
 * Run: node tests/verify_bucket_headline_28dec.js
 */
import { resolveMarketBucket } from '../agents/resume/market/marketBucketResolver.js'
import {
  headlineMetricEmployerMismatch,
  applyHeadlineFactCheck,
  buildDeterministicOptimizations,
  runLinkedInSynthesis,
} from '../agents/linkedin/linkedinSynthesis.js'

let pass = 0, fail = 0
const check = (name, cond) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}`) }
const NOW = new Date('2026-12-28T00:00:00+05:30')

// Alekya fixture (report.json shape): banking current, healthcare past.
const alekyaExperiences = [
  { role: 'Senior Full Stack Software Developer', company: 'Collabera / Bank of America',
    startDate: 'Apr 2025', endDate: 'Present',
    bullets: ['Remediated HR Connect applications serving 100,000+ bank employees to WCAG 2.1 AA compliance',
      'Built React/TypeScript proof-of-concepts backed by Spring Boot microservices'] },
  { role: 'Software Developer', company: 'It America / Abbott Laboratories',
    startDate: 'Feb 2023', endDate: 'Feb 2025',
    bullets: ['Built HIPAA-compliant healthcare management system with FHIR and HL7 payer claims workflows',
      'Reduced latency by 40% and cut appointment booking errors by 20%'] },
  { role: 'Software Developer', company: 'Capgemini',
    startDate: 'Jan 2020', endDate: 'Jan 2023',
    bullets: ['Built React and Java applications for enterprise clients'] },
]
const alekyaResume = { experiences: alekyaExperiences,
  skills: ['React', 'TypeScript', 'Java', 'Spring Boot', 'Azure', 'GraphQL'] }

// --- Fix 3: bucket resolver ---
{
  const r = resolveMarketBucket({ targetRole: 'Senior Full Stack Software Developer',
    canonicalResume: alekyaResume, now: NOW })
  check('Alekya: full-stack bucket primary (healthcare nahi)',
    r.bucketKey === 'software-engineer::full-stack::6-8')
  check('Alekya: domain healthcare detect hua par secondary fallback',
    r.domainSlug === 'healthcare' && r.fallbackBucketKeys[0] === 'software-engineer::healthcare::6-8')
  check('Alekya: priority labelled explicit_target_specialization_over_domain',
    r.bucketPriority === 'explicit_target_specialization_over_domain' &&
    r.specializationSource === 'target_title_evidence')
}
{
  // Generic role: domain ab bhi primary (data analyst healthcare regression nahi)
  const r = resolveMarketBucket({ targetRole: 'Data Analyst', now: NOW,
    canonicalResume: { experiences: [{ role: 'Data Analyst', company: 'Co',
      startDate: 'Jan 2017', endDate: 'Dec 2025',
      bullets: ['HIPAA Medicaid claims dashboards in Tableau',
        'Power BI reporting for payer clinical teams'] }] } })
  check('generic Data Analyst: healthcare domain bucket primary raha',
    r.bucketKey === 'data-analyst::healthcare::8+')
}
{
  // Generic software role, koi specialization title mein nahi: domain usable
  const r = resolveMarketBucket({ targetRole: 'Software Engineer', now: NOW,
    canonicalResume: { experiences: [{ role: 'Software Engineer', company: 'Co',
      startDate: 'Jan 2022', endDate: 'Dec 2025',
      bullets: ['HIPAA FHIR HL7 payer claims platform for clinical teams'] }] } })
  check('generic Software Engineer: domain bucket usable raha',
    r.bucketKey === 'software-engineer::healthcare::3-5')
}
{
  // Domain title mein hi hai (Sahil shape): healthcare bucket primary
  const r = resolveMarketBucket({ targetRole: 'Healthcare Business Analyst', now: NOW,
    canonicalResume: { experiences: [{ role: 'Business Analyst', company: 'Co',
      startDate: 'Jan 2020', endDate: 'Dec 2025',
      bullets: ['Medicaid medicare claims adjudication HIPAA EDI 837 payer workflows'] }] } })
  check('Healthcare Business Analyst: healthcare domain bucket primary',
    r.bucketKey === 'data-analyst::healthcare::6-8')
}
{
  // Explicit Backend target bhi domain ko haraaye (full-stack akela case nahi)
  const r = resolveMarketBucket({ targetRole: 'Senior Backend Engineer', now: NOW,
    canonicalResume: { experiences: [{ role: 'Backend Engineer', company: 'Co',
      startDate: 'Jan 2020', endDate: 'Dec 2025',
      bullets: ['HIPAA FHIR payer claims microservices platform'] }] } })
  check('explicit Backend target: backend-engineer bucket domain se upar',
    r.bucketKey === 'backend-engineer::6-8' &&
    r.fallbackBucketKeys[0] === 'software-engineer::healthcare::6-8')
}
{
  // Past Backend job title explicit Full Stack target ko nahi hara sakta
  const r = resolveMarketBucket({ targetRole: 'Senior Full Stack Developer', now: NOW,
    canonicalResume: { experiences: [
      { role: 'Backend Engineer', company: 'OldCo', startDate: 'Jan 2019', endDate: 'Dec 2022',
        bullets: ['Built microservices'] },
      { role: 'Software Developer', company: 'Abbott Laboratories', startDate: 'Jan 2023', endDate: 'Dec 2025',
        bullets: ['HIPAA FHIR HL7 payer claims healthcare platform'] },
    ] } })
  check('past Backend title vs explicit Full Stack target: full-stack jeeta',
    r.specializationSlug === 'full-stack' && r.bucketKey.startsWith('software-engineer::full-stack::'))
}
{
  // User ne khud specialization di: generic target par bhi domain se upar
  const r = resolveMarketBucket({ targetRole: 'Software Engineer', specialization: 'Full Stack',
    canonicalResume: alekyaResume, now: NOW })
  check('user-input specialization domain se upar',
    r.bucketKey === 'software-engineer::full-stack::6-8' &&
    r.bucketPriority === 'explicit_target_specialization_over_domain')
}

// --- Fix 5: headline metric-employer fact-check ---
const ctx = { canonicalResume: alekyaResume, targetRole: 'Senior Full Stack Software Developer' }
const BAD = 'Senior Full Stack Software Developer | React, Spring Boot, 40% latency reduction at Bank of America | Open to Work'
const GOOD = 'Senior Full Stack Software Developer | React, Spring Boot, 40% latency reduction at Abbott Laboratories | Open to Work'
const GOOD_SHORT = 'Senior Full Stack Software Developer | React, Spring Boot, 40% latency reduction at Abbott | Open to Work'
const NO_EMPLOYER = 'Senior Full Stack Software Developer | React, TypeScript, Java, Spring Boot | Cut data latency 40% | Open to Work'

{
  const m = headlineMetricEmployerMismatch(BAD, ctx)
  check('40% + Bank of America reject (metric Abbott ka hai)',
    Boolean(m) && m.metric === '40%' && /Bank of America/.test(m.claimedEmployer) &&
    m.actualEmployers.some((c) => /Abbott/.test(c)) && m.adminFlag === true)
  check('40% + Abbott Laboratories accept', headlineMetricEmployerMismatch(GOOD, ctx) === null)
  check('40% + Abbott (short naam) accept', headlineMetricEmployerMismatch(GOOD_SHORT, ctx) === null)
  check('40% bina employer accept (attribution nahi)', headlineMetricEmployerMismatch(NO_EMPLOYER, ctx) === null)
  check('20% + Abbott accept (usi role ka dusra metric)',
    headlineMetricEmployerMismatch('Senior Full Stack Software Developer | Cut booking errors 20% at Abbott | Open to Work', ctx) === null)
  check('20% + Bank of America reject',
    Boolean(headlineMetricEmployerMismatch('Senior Full Stack Software Developer | Cut booking errors 20% at Bank of America | Open to Work', ctx)))
  check('40% + unknown employer (Google) reject',
    Boolean(headlineMetricEmployerMismatch('Senior Full Stack Software Developer | 40% latency reduction at Google | Open to Work', ctx)))
  check('metric-free headline employer ke saath accept',
    headlineMetricEmployerMismatch('Senior Full Stack Software Developer | React, Spring Boot | Bank of America | Open to Work', ctx) === null)
}
{
  // Rejected variant metric-free bane, skills bachein, Open to Work lage, flag aaye
  const out = applyHeadlineFactCheck(
    [{ formula: 'Recommended', headline: NO_EMPLOYER },
     { formula: 'Alternative', headline: BAD }],
    [], ctx)
  const texts = out.headlines.map((h) => h.headline)
  check('apply: 2 headline ship, bad variant gaya',
    texts.length === 2 && !texts.some((t) => /Bank of America/.test(t) && /40%/.test(t)))
  check('apply: metric-free variant mein React/Spring Boot bache, 40% gaya',
    /React, Spring Boot/.test(texts[1]) && !/40%/.test(texts[1]))
  check('apply: har headline mein exact Open to Work, <=220 chars',
    texts.every((t) => /\bOpen to Work\b/.test(t) && t.length <= 220))
  check('apply: admin flag + rejected record',
    out.adminFlags.length === 1 && out.adminFlags[0].type === 'headline_metric_employer_mismatch' &&
    out.rejected.length === 1)
}
{
  // Correct-employer fallback strip se pehle prefer ho
  const out = applyHeadlineFactCheck(
    [{ formula: 'Alternative', headline: BAD }],
    [{ formula: 'Alternative', headline: GOOD }], ctx)
  check('apply: correct-employer (Abbott) fallback prefer hua',
    out.headlines.length === 1 && /40% latency reduction at Abbott Laboratories/.test(out.headlines[0].headline))
}
{
  // Open to Work missing ho to code lagaye (grammatically complete segments)
  const out = applyHeadlineFactCheck(
    [{ formula: 'Recommended', headline: 'Senior Full Stack Software Developer | React, TypeScript, Spring Boot' }],
    [], ctx)
  check('Open to Work enforced jab missing tha',
    /\| Open to Work$/.test(out.headlines[0].headline))
}
{
  // Deterministic path bhi fact-check se guzre
  const det = buildDeterministicOptimizations(
    { headline: 'Software Developer', experiences: [] },
    { canonicalResume: alekyaResume, targetRole: 'Senior Full Stack Software Developer' },
    [], [], [])
  const texts = (det.headlines || []).map((h) => h.headline)
  check('deterministic headlines: Open to Work + koi metric-employer mismatch nahi',
    texts.length > 0 && texts.every((t) => /\bOpen to Work\b/.test(t) &&
      headlineMetricEmployerMismatch(t, ctx) === null))
}
{
  // LLM path (mock generateFn, zero paid): LLM bad headline de, ship na ho
  let mockCalls = 0
  const generateFn = async (req) => {
    mockCalls++
    if (req.task === 'linkedin_headline_about_critic') {
      return { text: JSON.stringify({ headlineFixes: [], aboutFix: '' }), provider: 'mock' }
    }
    return { provider: 'mock', text: JSON.stringify({
      headlines: [
        { formula: 'Recommended', headline: NO_EMPLOYER, whyItWorks: 'Target title first.' },
        { formula: 'Alternative', headline: BAD, whyItWorks: 'Metric proof.' },
      ],
      aboutRewrite: {
        professionalJourney: 'I have experience as a Senior Full Stack Software Developer working with React, TypeScript, Java and Spring Boot on enterprise platforms.',
        specializationAndProof: 'At Abbott Laboratories I reduced latency by 40% with React and Spring Boot services for healthcare workflows.',
        directionAndNetworking: 'I am focused on Senior Full Stack Software Developer roles where React and Spring Boot proof matters. Let us connect.',
        fullText: 'I have experience as a Senior Full Stack Software Developer working with React, TypeScript, Java and Spring Boot on enterprise platforms.\n\nAt Abbott Laboratories I reduced latency by 40% with React and Spring Boot services for healthcare workflows.\n\nI am focused on Senior Full Stack Software Developer roles where React and Spring Boot proof matters. Let us connect.',
      },
    }) }
  }
  const res = await runLinkedInSynthesis(
    { headline: 'Software Developer', about: 'Short about.', experiences: [], skills: [] },
    { canonicalResume: alekyaResume, targetRole: 'Senior Full Stack Software Developer' },
    [], [], null, { generateFn })
  const texts = (res.headlines || []).map((h) => h.headline)
  check(`LLM mock path (${mockCalls} mock calls, 0 paid): bad headline ship nahi hua`,
    texts.length === 2 && !texts.some((t) => /40%/.test(t) && /Bank of America/.test(t)))
  check('LLM mock path: har headline Open to Work + mismatch-free',
    texts.every((t) => /\bOpen to Work\b/.test(t) &&
      headlineMetricEmployerMismatch(t, ctx) === null))
  check('LLM mock path: admin flag mein mismatch record',
    (res.adminFlags || []).some((f) => f.type === 'headline_metric_employer_mismatch'))
}

console.log(`\n${pass}/${pass + fail} pass = ${Math.round(pass / (pass + fail) * 100)}% (referent: ${pass + fail} checks), zero paid`)
process.exit(fail ? 1 : 0)
