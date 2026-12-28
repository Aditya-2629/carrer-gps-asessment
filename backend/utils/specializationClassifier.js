/**
 * Specialization classifier — TeamF 28 Dec 2026 (Darshan bug).
 *
 * Bug: ek akela weak shabd ("healthcare engagements" summary/bullet mein)
 * supply-chain candidate ko "Healthcare Payer / Medicaid / Claims"
 * classify kar raha tha; phir metric suggestions bhi galat domain ke aaye.
 *
 * Rule: niche domain tabhi jab PAID-work corpus mein kam se kam 2 alag
 * STRONG anchors hon, aur us domain ka score dominant domain se jeete.
 * Generic shabd (healthcare, finance, retail...) akela kabhi kaafi nahi.
 * Explicit candidate specialization is classifier ke bahar hai — caller
 * use pehle rakhta hai, ye sirf inferred/claimed spec ko ground karta hai.
 */

const DOMAINS = [
  {
    key: 'healthcare_payer',
    label: 'Healthcare Payer / Medicaid / Claims',
    strong: [
      /\bmedicaid\b/, /\bmedicare\b/, /\bpayer\b/, /\bclaims?\s+(?:adjudication|processing|denials?|operations)\b/,
      /\bhipaa\b/, /\bedi\s*83[57]\b/, /\bicd-?10\b/, /\bhedis\b/, /\bstar ratings\b/,
      /\brisk adjustment\b/, /\bprior authorization\b/, /\bhealth plan\b/,
    ],
    weak: [/\bhealthcare\b/, /\bclinical\b/, /\behr\b/, /\bclaims?\b/],
  },
  {
    key: 'supply_chain',
    label: 'Supply Chain & Operations',
    strong: [
      /\bsupply chain\b/, /\bprocurement\b/, /\binventory\b/, /\bwarehouse\b/,
      /\bs&op\b/, /\bmrp\b/, /\botif\b/, /\bfill rate\b/, /\bsupplier\b/,
      /\blogistics\b/, /\bpurchase order\b/, /\bsap mm\b/, /\boracle scm\b/,
    ],
    weak: [/\boperations\b/, /\bplanning\b/],
  },
  {
    key: 'fintech',
    label: 'FinTech / Payments',
    strong: [
      /\bfintech\b/, /\bpayments?\b/, /\bkyc\b/, /\baml\b/, /\bcredit risk\b/,
      /\bunderwriting\b/, /\bchargebacks?\b/, /\btrading\b/, /\bbanking\b/,
    ],
    weak: [/\bfinance\b/, /\bfinancial\b/],
  },
]

function scoreDomain(corpus, domain) {
  const strongHits = domain.strong.filter((re) => re.test(corpus)).length
  const weakHits = domain.weak.filter((re) => re.test(corpus)).length
  return { key: domain.key, label: domain.label, strongHits, weakHits, score: strongHits * 2 + weakHits }
}

/**
 * @param {object} input
 * @param {string} input.paidCorpus paid experiences text (lowercase ok)
 * @param {string} [input.targetRole]
 * @param {string} [input.claimedSpec] LLM-inferred specialization to ground
 * @returns {{specialization: string|null, claimedSpecAccepted: boolean,
 *   scores: Array, reason: string}}
 */
export function classifySpecialization(input = {}) {
  // Round51: corpus array ['medicaid','hipaa'] String() join se fake
  // niche specialization, role array bonus, null input crash.
  const o = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const corpus = (typeof o.paidCorpus === 'string' ? o.paidCorpus : '').toLowerCase()
  const role = (typeof o.targetRole === 'string' ? o.targetRole : '').toLowerCase()
  const scores = DOMAINS.map((d) => {
    const s = scoreDomain(corpus, d)
    // Target role khud us domain ka hai to halka bonus — tie par role jeete,
    // par role akela niche domain invent nahi karta (strongHits gate alag hai).
    if (scoreDomain(role, d).strongHits > 0) s.score += 2
    return s
  }).sort((a, b) => b.score - a.score)

  const top = scores[0]
  const runnerUp = scores[1]
  // Niche domain gate: >=2 alag strong anchors PAID work mein + dominant jeet.
  const qualifies = top && top.strongHits >= 2 && top.score > (runnerUp?.score || 0)
  const specialization = qualifies ? top.label : null

  const claimed = (typeof o.claimedSpec === 'string' ? o.claimedSpec : '').trim().toLowerCase()
  // Round51: claimed true/array/object accepted=true jhooth tha.
  let claimedSpecAccepted = o.claimedSpec === undefined || o.claimedSpec === null
    || typeof o.claimedSpec === 'string'
  if (claimed) {
    // Round44: bare 'health' payer claim nahi hai — 'Health and Wellness
    // Analytics' / 'Healthcare Analytics' (hospital/clinical) niche payer
    // gate mein phans ke reject ho jaata tha, spec generic gir jaata tha.
    // Payer claim sirf payer/medicaid/medicare/claims/hipaa/health-plan par.
    // Multi-domain claimed ('Not healthcare - Supply Chain') mein pehla
    // DOMAINS-order match jeet-ta tha; ab qualifying top domain claimed
    // set mein ho to accept.
    const claimedDomains = DOMAINS.filter((d) =>
      claimed.includes(d.key.replace(/_/g, ' ')) ||
      d.label.toLowerCase().split('/').some((part) => part.trim() && claimed.includes(part.trim())) ||
      (d.key === 'healthcare_payer' && /\bpayer\b|medicaid|medicare|\bclaims?\b|hipaa|health plan/.test(claimed)) ||
      (d.key === 'supply_chain' && /supply chain|procurement|logistics/.test(claimed)) ||
      (d.key === 'fintech' && /fintech|payment|banking/.test(claimed)))
    if (claimedDomains.length) {
      // Claimed niche domain tabhi accept jab wahi domain gate pass kare.
      claimedSpecAccepted = Boolean(qualifies && claimedDomains.some((d) => d.key === top.key))
    }
    // Non-niche claimed spec (e.g. "Full-Stack", "Data Analytics") is
    // classifier ke scope ke bahar — caller ki evidence grounding chalegi.
  }

  return {
    specialization,
    claimedSpecAccepted,
    scores,
    reason: qualifies
      ? `${top.key}: ${top.strongHits} strong anchors, score ${top.score} > runner-up ${runnerUp?.score || 0}`
      : `no niche domain qualified (top=${top?.key || 'none'} strong=${top?.strongHits || 0} score=${top?.score || 0}); weak single-word mentions never classify`,
  }
}

export default { classifySpecialization }
