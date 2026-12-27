// Tod-phod: CRM/admin perf (27 Dec 2026)
// 1) adminCache TTL + prefix invalidation + bound
// 2) listLeads cache key/invalidate wiring present, parallel enrichment
import assert from 'assert'
import fs from 'fs'
import { adminCacheGet, adminCacheSet, adminCacheInvalidate, adminCacheClear } from '../utils/adminCache.js'

adminCacheClear()
adminCacheSet('leads:1:100::::newest', { total: 65 })
assert.equal(adminCacheGet('leads:1:100::::newest', 15000).total, 65)
assert.equal(adminCacheGet('leads:1:100::::newest', -1), null, 'expired ttl = miss')
adminCacheSet('leads:1:100::::newest', { total: 66 })
adminCacheSet('leads-stats', { totalLeads: 66 })
adminCacheSet('analytics-overview', { x: 1 })
adminCacheInvalidate('leads:')
assert.equal(adminCacheGet('leads:1:100::::newest'), null, 'leads invalidated')
assert.ok(adminCacheGet('leads-stats'), 'leads-stats not hit by leads: prefix')
adminCacheInvalidate('leads-stats')
assert.equal(adminCacheGet('leads-stats'), null)
assert.ok(adminCacheGet('analytics-overview'), 'unrelated entry survives')
for (let i = 0; i < 250; i++) adminCacheSet(`k${i}`, i)
assert.equal(adminCacheGet('k0'), null, 'store bounded, oldest evicted')
assert.equal(adminCacheGet('k249'), 249)
adminCacheClear()

const lead = fs.readFileSync(new URL('../controllers/adminLeadController.js', import.meta.url), 'utf8')
assert.match(lead, /leadsCacheKey/)
assert.ok((lead.match(/adminCacheInvalidate\('leads:'\)/g) || []).length >= 4, 'mutations invalidate')
assert.match(lead, /aggregateCostByUserIds\(leadIds, \{ logs, runs \}\)/)
assert.match(lead, /\{ jobs, runs \}/)
const tel = fs.readFileSync(new URL('../controllers/adminTelemetryController.js', import.meta.url), 'utf8')
assert.match(tel, /adminCacheGet\('openrouter-balance', 30 \* 1000\)/)
console.log('CRM perf tod-phod: ALL PASS')
