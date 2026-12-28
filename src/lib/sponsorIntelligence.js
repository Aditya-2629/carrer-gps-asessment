// Top verified USCIS enterprise tech sponsors & consulting firms
export const VERIFIED_SPONSOR_REGISTRY = new Map([
  ['pwc', { name: 'PricewaterhouseCoopers (PwC)', tier: 'Tier-1 Sponsor', approvals: '1,200+' }],
  ['deloitte', { name: 'Deloitte', tier: 'Tier-1 Sponsor', approvals: '2,500+' }],
  ['ey', { name: 'Ernst & Young (EY)', tier: 'Tier-1 Sponsor', approvals: '1,800+' }],
  ['kpmg', { name: 'KPMG', tier: 'Tier-1 Sponsor', approvals: '950+' }],
  ['amazon', { name: 'Amazon / AWS', tier: 'Tier-1 Sponsor', approvals: '8,000+' }],
  ['google', { name: 'Google / Alphabet', tier: 'Tier-1 Sponsor', approvals: '4,500+' }],
  ['microsoft', { name: 'Microsoft', tier: 'Tier-1 Sponsor', approvals: '3,800+' }],
  ['meta', { name: 'Meta', tier: 'Tier-1 Sponsor', approvals: '1,500+' }],
  ['apple', { name: 'Apple', tier: 'Tier-1 Sponsor', approvals: '2,100+' }],
  ['capital one', { name: 'Capital One', tier: 'Tier-1 Sponsor', approvals: '1,100+' }],
  ['jpmorgan', { name: 'JPMorgan Chase', tier: 'Tier-1 Sponsor', approvals: '1,400+' }],
  ['goldman sachs', { name: 'Goldman Sachs', tier: 'Tier-1 Sponsor', approvals: '850+' }],
  ['shure', { name: 'Shure Incorporated', tier: 'Verified Corporate Sponsor', approvals: '50+' }],
  ['kpit', { name: 'KPIT Technologies', tier: 'Verified Corporate Sponsor', approvals: '450+' }],
  ['walmart', { name: 'Walmart Global Tech', tier: 'Tier-1 Sponsor', approvals: '900+' }],
  ['salesforce', { name: 'Salesforce', tier: 'Tier-1 Sponsor', approvals: '750+' }],
  ['oracle', { name: 'Oracle', tier: 'Tier-1 Sponsor', approvals: '1,100+' }],
  ['cisco', { name: 'Cisco Systems', tier: 'Tier-1 Sponsor', approvals: '900+' }],
  ['intel', { name: 'Intel Corporation', tier: 'Tier-1 Sponsor', approvals: '1,300+' }],
  ['qualcomm', { name: 'Qualcomm', tier: 'Tier-1 Sponsor', approvals: '1,200+' }],
  ['uber', { name: 'Uber Technologies', tier: 'Tier-1 Sponsor', approvals: '600+' }],
])

// Round41: substring matching jhootha "verified sponsor" bana raha tha —
// MoneyGram/Honeywell -> EY (mon-ey/hon-ey), Metallurgy -> Meta,
// Applebee's -> Apple, "!!!" / "A" -> PwC (empty/single-letter reverse
// includes), "Go" -> Google, "Micro" -> Microsoft, non-string crash.
// Ab sirf poora token / token-sequence match: alias company ke tokens
// mein contiguous hona chahiye. Reverse-prefix kabhi nahi.
const LEGAL_SUFFIXES = new Set(['inc','llc','llp','ltd','corp','corporation','company','co','plc','gmbh','pvt','private','limited','lp','sarl','bv','nv'])
const EXTRA_ALIASES = {
  pwc: [['pricewaterhouse'], ['pricewaterhousecoopers']],
  ey: [['ernst', 'young'], ['ernst', 'and', 'young']],
  jpmorgan: [['jp', 'morgan'], ['jpmorgan', 'chase']],
  amazon: [['aws']],
}
function companyTokens(value) {
  if (typeof value !== 'string') return []
  return value.toLowerCase().replace(/&/g, ' and ').split(/[^a-z0-9]+/).filter(Boolean)
    .filter((t, i, arr) => !(LEGAL_SUFFIXES.has(t) && i === arr.length - 1))
}
function containsSequence(tokens, seq) {
  if (!seq.length || seq.length > tokens.length) return false
  return tokens.some((_, i) => seq.every((t, j) => tokens[i + j] === t))
}
export function getCompanySponsorStatus(companyName = '') {
  const tokens = companyTokens(companyName)
  if (!tokens.length) return { isVerified: false, tier: 'Unverified / Direct Inquiry Needed', approvals: '0' }
  for (const [key, data] of VERIFIED_SPONSOR_REGISTRY.entries()) {
    const aliases = [companyTokens(key), ...(EXTRA_ALIASES[key] || [])]
    // Display name ke hisse bhi alias: "Amazon / AWS" -> amazon, aws;
    // "Ernst & Young (EY)" -> ernst and young, ey. Slash/paren alag alias.
    for (const part of String(data.name || '').split(/[/()]/)) {
      const t = companyTokens(part)
      if (t.length) aliases.push(t)
    }
    if (aliases.some((seq) => containsSequence(tokens, seq))) {
      return { isVerified: true, ...data }
    }
  }
  return { isVerified: false, tier: 'Unverified / Direct Inquiry Needed', approvals: '0' }
}
