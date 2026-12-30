import assert from 'node:assert/strict'
import {
  CHEAP_APIFY_JOB_ACTOR,
  cheapChargeCapUsd,
  cheapTitleExclude,
  buildCheapActorInput,
  normalizeScrapedJd,
} from '../integrations/apify/cheapActorInput.js'
import { buildActorQueries, capApifyInputForBudget } from '../integrations/apify/harvestActorInput.js'
import {
  DEFAULT_APIFY_JOB_ACTOR,
  buildActorInputFor,
  createRetryBudget,
  reserveRetryBudget,
  collectPartialAndAbort,
} from '../integrations/apify/apifyJdScraper.js'

console.log('=== Phase 6Z-9 Cheap Apify Proof Suite (Rs 0, 0 network calls) ===')

// 1. Default actor & total maxItems + saveOnlyUniqueItems + $0.02 start fee charge cap
assert.equal(DEFAULT_APIFY_JOB_ACTOR, 'cheap_scraper/linkedin-job-scraper')
assert.equal(DEFAULT_APIFY_JOB_ACTOR, CHEAP_APIFY_JOB_ACTOR)
const cheap35 = buildCheapActorInput({
  role: 'Supply Chain Analyst',
  specialization: 'sap',
  locations: ['United States', 'Remote'],
  maxItems: 35,
  experienceBucket: '3-5',
})
assert.equal(cheap35.maxItems, 35, 'maxItems must be total (35), not multiplied by locations')
assert.equal(cheap35.saveOnlyUniqueItems, true, 'saveOnlyUniqueItems must be true')
assert.ok(cheap35.maxTotalChargeUsd >= 0.02 + 35 * 0.002, 'maxTotalChargeUsd must cover $0.02 start fee + 35 items')
assert.equal(cheap35.maxTotalChargeUsd, cheapChargeCapUsd(35))
console.log(`PASS (1): default actor=cheap_scraper, maxItems=35 total, maxTotalChargeUsd=$${cheap35.maxTotalChargeUsd}`)

// 2. Band-aware cheapTitleExclude + Infinity/empty/invalid guards
const ex02 = cheapTitleExclude('0-2')
assert.ok(ex02.includes('senior') && !ex02.includes('junior'), '0-2 must exclude senior without self-conflicting junior')
const ex35 = cheapTitleExclude('3-5')
for (const tok of ['senior', 'sr', 'lead', 'staff', 'associate', 'assoc', 'stf']) {
  assert.ok(ex35.includes(tok), `3-5 must exclude ${tok}`)
}
const ex68 = cheapTitleExclude('6-8')
assert.ok(ex68.includes('principal'), '6-8 must exclude principal')
assert.deepEqual(cheapTitleExclude('invalid-band'), [], 'invalid band must return [] safely')

const guarded = buildCheapActorInput({ role: '', maxItems: Infinity, experienceBucket: 'invalid' })
assert.ok(typeof guarded.keyword === 'string' && guarded.keyword.length > 0, 'empty role must fall back safely')
assert.ok(Number.isFinite(guarded.maxItems) && guarded.maxItems === 35, 'Infinity maxItems must guard safely to default 35')
assert.deepEqual(guarded.jobTitleExclude, [])
console.log('PASS (2): band-aware excludes (0-2, 3-5, 6-8) and Infinity/empty/invalid guards verified')

// 3. Null-safe normalizeScrapedJd + yearsOfExperience extraction
const normNull = normalizeScrapedJd(null, 'Data Analyst')
assert.equal(normNull.title, 'Data Analyst')
assert.equal(normNull.description, '')
assert.equal(normNull.yearsOfExperience, null)
const normOk = normalizeScrapedJd({
  title: 'ERP Consultant',
  company: { name: 'Acme Corp' },
  location: { city: 'Austin, TX' },
  descriptionText: 'Seeking an ERP consultant with 5+ years of relevant experience in SAP.',
  linkedinUrl: 'https://linkedin.com/jobs/123',
})
assert.equal(normOk.company, 'Acme Corp')
assert.equal(normOk.location, 'Austin, TX')
assert.equal(normOk.yearsOfExperience, 5)
console.log('PASS (3): normalizeScrapedJd null-safe + extracts yearsOfExperience=5')

// 4. buildActorInputFor & harvestActorInput shared helpers
const cheapShape = buildActorInputFor(DEFAULT_APIFY_JOB_ACTOR, { role: 'Data Analyst', maxItems: 35, experienceBucket: '3-5' })
assert.equal(cheapShape.saveOnlyUniqueItems, true)
assert.equal(cheapShape.maxItems, 35)
const indeedShape = buildActorInputFor('misceres/indeed-scraper', { role: 'Data Analyst', maxItems: 20 })
assert.equal(indeedShape.position, 'Data Analyst')
assert.equal(indeedShape.maxItems, 20)
const queries = buildActorQueries({ role: 'Data Analyst', specialization: 'supply chain' })
assert.ok(queries.length >= 1)
assert.equal(capApifyInputForBudget({ maxItems: 100 }, 35, { isCheap: true }).maxItems, 35)
console.log('PASS (4): buildActorInputFor & harvestActorInput helpers compatible with cheap total maxItems')

// 5. Retry budget reservation BEFORE call + collectPartialAndAbort returns null on read-fail / no-dataset
const budget = createRetryBudget(35)
assert.equal(reserveRetryBudget(budget, 35), true, 'initial reservation must succeed')
assert.equal(budget.reserved, 35, 'budget must be reserved before call')
assert.equal(reserveRetryBudget(budget, 1), false, 'must block re-spend once budget reserved (even after empty dataset)')
const noDataset = await collectPartialAndAbort({}, null)
assert.equal(noDataset, null, 'collectPartialAndAbort must return null when run/dataset missing')
const readFail = await collectPartialAndAbort(
  { dataset: () => ({ listItems: async () => { throw new Error('timeout') } }) },
  { defaultDatasetId: 'ds_123' },
)
assert.equal(readFail, null, 'collectPartialAndAbort must return null on listItems failure (not [])')
console.log('PASS (5): retry reservation & collectPartialAndAbort null-on-failure verified')

console.log('=== ALL PHASE 6Z-9 CHECKS PASSED (Rs 0, 0 scrapes) ===')
