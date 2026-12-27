// Tod-phod 27 Dec: widget feedback proxy, mock vault, zero-paid
import express from 'express'
import rateLimit from 'express-rate-limit'

let vaultMode = 'ok', vaultGotKey = false, vaultCalls = 0
const vault = express()
vault.use(express.json({ limit: '8mb' }))
vault.post('/api/feedback', (req, res) => {
  vaultCalls++
  vaultGotKey = Boolean(req.headers['x-api-key'])
  if (vaultMode === 'down') return res.status(500).json({})
  res.json({ ok: true })
})
const vs = vault.listen(0)
process.env.FEEDBACK_VAULT_ENDPOINT = `http://127.0.0.1:${vs.address().port}/api/feedback`
process.env.FEEDBACK_API_KEY = 'test-key-not-real'

const { default: feedbackRoutes } = await import('../routes/feedbackRoutes.js')
const app = express()
app.use('/api/feedback/widget', express.json({ limit: '8mb' }))
app.use(express.json({ limit: '2mb' }))
app.use('/api/feedback', rateLimit({ windowMs: 15*60*1000, max: 10, standardHeaders: true, legacyHeaders: false }))
app.use('/api/feedback', feedbackRoutes)
const srv = app.listen(0)
const base = `http://127.0.0.1:${srv.address().port}/api/feedback/widget`
const post = (body) => fetch(base, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(body) })
let pass=0, fail=0
const check=(name,cond)=>{ cond?pass++:fail++; console.log(cond?'PASS':'FAIL',name) }

// 1 normal success
let r = await post({app:'career-gps',type:'bug',message:'button toota'})
check('normal feedback 200', r.status===200)
check('vault ko key header gaya', vaultGotKey===true)
// 2 env missing graceful
delete process.env.FEEDBACK_API_KEY
r = await post({message:'hello'})
check('env missing 503 graceful', r.status===503)
process.env.FEEDBACK_API_KEY='test-key-not-real'
// 3 vault down
vaultMode='down'
r = await post({message:'hello'})
check('vault down 502 graceful', r.status===502)
vaultMode='ok'
// 4 badi image
r = await post({message:'x', images:['data:image/png;base64,'+'A'.repeat(2_100_000)]})
check('badi image 400', r.status===400)
// 5 zyada images
r = await post({message:'x', images:['a','b','c','d','e']})
check('5 images 400', r.status===400)
// 6 khaali message
r = await post({message:'  '})
check('khaali message 400', r.status===400)
// 7 spam rate limit (10/15min; ab tak 6 calls)
let last=0
for(let i=0;i<6;i++){ r=await post({message:'spam'+i}); last=r.status }
check('spam rate-limit 429', last===429)
console.log(`RESULT ${pass}/${pass+fail}`)
srv.close(); vs.close(); process.exit(fail?1:0)
