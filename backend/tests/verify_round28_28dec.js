// Round28 tod-phod: LinkedIn extraction substring bypass band.
// Pehle 'javascript:alert(1)//linkedin.com/in/x' pass hokar
// user.linkedinUrl mein store hota tha (admin href click-XSS class).
// Ab strict normalizeLinkedInUrl / extractLinkedInUrl hi chalega.
import assert from 'node:assert'
import fs from 'node:fs'
import { normalizeLinkedInUrl, extractLinkedInUrl } from '../utils/linkedinUrlUtils.js'

let pass = 0
const check = (name, fn) => { fn(); pass++; console.log('ok', name) }
const src = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')

check('explicit field: evil scheme/host band, asal URL canonical', () => {
  assert.equal(normalizeLinkedInUrl('javascript:alert(1)//linkedin.com/in/x'), '')
  assert.equal(normalizeLinkedInUrl('https://evil.example/linkedin.com/in/x'), '')
  assert.equal(normalizeLinkedInUrl('https://linkedin.com.evil.example/in/x'), '')
  assert.equal(normalizeLinkedInUrl('https://evil-linkedin.com/in/x'), '')
  assert.equal(normalizeLinkedInUrl('data:text/html,linkedin.com/in/x'), '')
  assert.equal(normalizeLinkedInUrl('https://www.linkedin.com/in/some-one'), 'https://www.linkedin.com/in/some-one')
  assert.equal(normalizeLinkedInUrl('linkedin.com/in/some-one'), 'https://www.linkedin.com/in/some-one')
  assert.equal(normalizeLinkedInUrl('in.linkedin.com/in/some-one?trk=public'), 'https://www.linkedin.com/in/some-one')
  assert.equal(normalizeLinkedInUrl('https://www.linkedin.com/in/some-one/'), 'https://www.linkedin.com/in/some-one')
})

check('baaki answers scan: token-boundary extraction, sentence wala asal URL mile', () => {
  assert.equal(extractLinkedInUrl('my profile is linkedin.com/in/some-one please'), 'https://www.linkedin.com/in/some-one')
  assert.equal(extractLinkedInUrl('see https://evil.example/linkedin.com/in/x'), '')
  assert.equal(extractLinkedInUrl('javascript:alert(1)//linkedin.com/in/x'), '')
  assert.equal(extractLinkedInUrl('no link here'), '')
})

check('assessmentController substring check gaya, strict normalizer wired', () => {
  const s = src('../controllers/assessmentController.js')
  assert.ok(!s.includes("includes('linkedin.com/in/')"), 'substring bypass ab bhi hai')
  assert.ok(s.includes('normalizeLinkedInUrl(candidate)'))
  assert.ok(s.includes('extractLinkedInUrl(val)'))
  assert.ok(s.includes('user.linkedinUrl = extractedLinkedinUrl'))
})

console.log(`\nRound28 backend: ${pass}/${pass} = 100% (referent: Round28 backend checks)`)
