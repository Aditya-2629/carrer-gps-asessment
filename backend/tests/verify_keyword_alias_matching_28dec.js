/**
 * Keyword alias / false-missing regression suite (28 Dec 2026 IST).
 * No network, no paid calls. SAMPLE market counts only.
 * Run: node backend/tests/verify_keyword_alias_matching_28dec.js
 *
 * Root case: Alekya harness fixture preflight — marketProfile held only
 * the 22 verify3 missing skills, engine selected 20 target keywords and
 * reported matchedCount 0 / missing 20 despite 106 resume skills.
 * Several "missing" skills were false-missing aliases: HTML vs HTML5,
 * NoSQL/NoSQL databases vs MongoDB, Spring Framework vs Spring
 * Boot/MVC/Security, EC2 inside "AWS (EC2, S3, Lambda)" (dropped by a
 * paren-blind comma split), Agile methods vs Agile/Scrum, RESTful API
 * design vs REST APIs, JPA vs Hibernate, AI-assisted development tools
 * vs Microsoft Copilot.
 *
 * Alias proofs are one-directional (child proves parent, never the
 * reverse) and siblings never prove each other: Java != C++,
 * Spring Framework != Spring Boot, JPA != Hibernate, AWS/S3 != EC2,
 * GitHub != GitLab, Azure != GCP, MongoDB != SQL.
 */
import assert from 'node:assert/strict'

import {
  computeKeywordAlignment,
  canonicalizeSkillName,
  keywordMatchesText,
  isSatisfiedBySemanticEquivalence,
} from '../agents/resume/market/keywordAlignment.js'

let passed = 0
let failed = 0
const failures = []
function check(name, fn) {
  try {
    fn()
    passed += 1
    console.log(`  PASS ${name}`)
  } catch (err) {
    failed += 1
    failures.push(`${name}: ${err.message}`)
    console.log(`  FAIL ${name}: ${err.message}`)
  }
}

// Minimal real-shaped market profile: counts >= 3 and pct >= 5 so a
// genuinely missing skill is actionable, held skills count >= 2 so
// they stay in the benchmark denominator.
const market = (names) => ({
  bucketKey: 'software-engineer::full-stack::6-8',
  sampleSize: 92,
  totalJds: 92,
  skills: names.map((name) => ({
    name, skill: name, count: 10, frequency: 10, percentage: 10.9, category: 'Supporting',
  })),
})

const align = ({ skills = [], marketSkills = [], bullets = [] }) => computeKeywordAlignment({
  canonicalResume: {
    candidate: { targetRole: 'Software Engineer' },
    summary: '',
    skills,
    experiences: bullets.length ? [{ role: 'Software Engineer', company: 'Sample Co', bullets }] : [],
    projects: [],
  },
  targetRole: 'Software Engineer',
  marketProfile: market(marketSkills),
})

const held = (ka) => [...(ka.benchmarkMatched || []), ...(ka.benchmarkSkillsOnly || [])]
const missing = (ka) => ka.missingFromResume || []

// --- Canonical names -------------------------------------------------------
check('canonicalize: HTML5 -> HTML (same rule as CSS3 -> CSS)', () => {
  assert.equal(canonicalizeSkillName('HTML5'), 'HTML')
  assert.equal(canonicalizeSkillName('HTML'), 'HTML')
})
check('canonicalize: NoSQL databases -> NoSQL (one gap, not two)', () => {
  assert.equal(canonicalizeSkillName('NoSQL databases'), 'NoSQL')
  assert.equal(canonicalizeSkillName('NoSQL'), 'NoSQL')
})
check('canonicalize: Agile methods -> Agile / Scrum', () => {
  assert.equal(canonicalizeSkillName('Agile methods'), 'Agile / Scrum')
  assert.equal(canonicalizeSkillName('Agile'), 'Agile / Scrum')
  assert.equal(canonicalizeSkillName('Scrum'), 'Agile / Scrum')
})
check('canonicalize: RESTful API design -> REST APIs', () => {
  assert.equal(canonicalizeSkillName('RESTful API design'), 'REST APIs')
  assert.equal(canonicalizeSkillName('REST APIs'), 'REST APIs')
})
check('canonicalize: AI-assisted tools -> AI-assisted development tools', () => {
  assert.equal(canonicalizeSkillName('AI-assisted tools'), 'AI-assisted development tools')
})
check('canonicalize: Spring Boot stays distinct from Spring Framework', () => {
  assert.equal(canonicalizeSkillName('Spring Boot'), 'Spring Boot')
  assert.equal(canonicalizeSkillName('Spring Framework'), 'Spring Framework')
})

// --- Positive alias proofs (skills section) --------------------------------
const POSITIVE = [
  ['HTML', ['HTML5']],
  ['NoSQL', ['MongoDB']],
  ['NoSQL databases', ['MongoDB']],
  ['Spring Framework', ['Spring Boot']],
  ['Spring Framework', ['Spring MVC']],
  ['Spring Framework', ['Spring Security']],
  ['EC2', ['AWS (EC2, S3, Lambda)']],
  ['AWS', ['AWS (EC2, S3, Lambda)']],
  ['Agile methods', ['Agile', 'Scrum']],
  ['RESTful API design', ['REST APIs']],
  ['JPA', ['Hibernate']],
  ['AI-assisted development tools', ['Microsoft Copilot']],
]
for (const [target, candidateSkills] of POSITIVE) {
  check(`held: market "${target}" satisfied by skills [${candidateSkills.join(', ')}]`, () => {
    const ka = align({ skills: candidateSkills, marketSkills: [target] })
    assert.equal(missing(ka).length, 0, `expected no missing, got ${JSON.stringify(missing(ka))}`)
    // Agile / Scrum is soft-filtered out of the claimed denominator
    // (pre-existing), so held-in-denominator is asserted for the rest.
    if (canonicalizeSkillName(target) !== 'Agile / Scrum') {
      assert.ok(
        held(ka).some((s) => s.toLowerCase() === canonicalizeSkillName(target).toLowerCase()),
        `expected "${canonicalizeSkillName(target)}" in held ${JSON.stringify(held(ka))}`
      )
    }
    assert.equal(isSatisfiedBySemanticEquivalence(target, candidateSkills), true)
  })
}

check('parenthetical sub-skills survive declared-skills parsing (EC2/S3/Lambda + AWS)', () => {
  const ka = align({
    skills: ['AWS (EC2, S3, Lambda)'],
    marketSkills: ['EC2', 'S3', 'Lambda', 'AWS'],
  })
  assert.deepEqual(missing(ka), [])
  assert.equal(held(ka).length, 4)
})

check('NoSQL + NoSQL databases in one bucket merge to a single target keyword', () => {
  const ka = align({ skills: ['MongoDB'], marketSkills: ['NoSQL', 'NoSQL databases'] })
  assert.deepEqual(ka.targetKeywords, ['NoSQL'])
  assert.deepEqual(missing(ka), [])
})

check('bullet proof: MongoDB bullet proves NoSQL in experience (matchedCount > 0)', () => {
  const ka = align({
    skills: ['MongoDB'],
    marketSkills: ['NoSQL'],
    bullets: ['Built MongoDB aggregation pipelines for reporting'],
  })
  assert.ok(ka.benchmarkMatched.includes('NoSQL'), JSON.stringify(ka.benchmarkMatched))
  assert.ok(ka.matchedCount > 0)
})

check('skills-only probe: matchedCount stays 0, held comes from benchmarkSkillsOnly', () => {
  // This is the preflight shape: no bullets, so matchedCount (proven
  // only) is 0 by construction; held = matched + skillsOnly must be > 0.
  const ka = align({ skills: ['HTML5', 'MongoDB'], marketSkills: ['HTML', 'NoSQL', 'Kafka'] })
  assert.equal(ka.matchedCount, 0)
  assert.equal(held(ka).length, 2)
  assert.deepEqual(missing(ka), ['Kafka'])
})

// --- No false equivalence ----------------------------------------------------
const NEGATIVE = [
  ['C++', ['Java']],
  ['Java', ['C++']],
  ['Spring Boot', ['Spring Framework']],
  ['Hibernate', ['JPA']],
  ['EC2', ['AWS']],
  ['EC2', ['S3', 'Lambda']],
  ['GitLab', ['GitHub', 'Git']],
  ['GCP', ['Microsoft Azure']],
  ['SQL', ['MongoDB']],
  ['MongoDB', ['NoSQL']],
  ['NoSQL', ['Redis']],
  ['Kafka', ['Redis']],
  ['Terraform', ['Docker', 'Kubernetes']],
]
for (const [target, candidateSkills] of NEGATIVE) {
  check(`missing: market "${target}" NOT satisfied by skills [${candidateSkills.join(', ')}]`, () => {
    const ka = align({ skills: candidateSkills, marketSkills: [target] })
    assert.ok(
      missing(ka).some((s) => s.toLowerCase() === canonicalizeSkillName(target).toLowerCase()),
      `expected "${target}" missing, got missing=${JSON.stringify(missing(ka))} held=${JSON.stringify(held(ka))}`
    )
    assert.equal(isSatisfiedBySemanticEquivalence(target, candidateSkills), false)
    assert.equal(keywordMatchesText(target, candidateSkills.join(', ')), false)
  })
}

console.log(`\nKEYWORD ALIAS MATCHING: ${passed} passed, ${failed} failed`)
if (failures.length) {
  console.log(failures.join('\n'))
  process.exit(1)
}
