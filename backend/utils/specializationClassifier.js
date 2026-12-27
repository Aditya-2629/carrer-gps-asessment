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
export function classifySpecialization({ paidCorpus = '', targetRole = '', claimedSpec = '' } = {}) {
  const corpus = String(paidCorpus || '').toLowerCase()
  const role = String(targetRole || '').toLowerCase()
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

  const claimed = String(claimedSpec || '').trim().toLowerCase()
  let claimedSpecAccepted = true
  if (claimed) {
    const claimedDomain = DOMAINS.find((d) =>
      claimed.includes(d.key.replace(/_/g, ' ')) ||
      d.label.toLowerCase().split('/').some((part) => part.trim() && claimed.includes(part.trim())) ||
      (d.key === 'healthcare_payer' && /health|payer|medicaid|claims/.test(claimed)) ||
      (d.key === 'supply_chain' && /supply|procurement|logistics/.test(claimed)) ||
      (d.key === 'fintech' && /fintech|payment|banking/.test(claimed)))
    if (claimedDomain) {
      // Claimed niche domain tabhi accept jab wahi domain gate pass kare.
      claimedSpecAccepted = Boolean(qualifies && top.key === claimedDomain.key)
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
