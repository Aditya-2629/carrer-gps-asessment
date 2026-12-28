/**
 * Shared post-strip garble cleanup/gate (verify13, 28 Dec 2026).
 * Every removal site (skill, acronym, metric, khaali phrase) can
 * tear a hyphen compound: "AWS-hosted" -> "-hosted", "cloud-AWS"
 * -> "cloud-", "AWS's" -> "'s", "40%-faster" -> "-faster",
 * "an AWS stack" -> "an stack". One cleanup + one gate, applied
 * everywhere instead of expanding suffix lists site by site.
 */
const AN_INITIALISMS = new Set(['api','aws','sql','ml','ai','hr','html','css','xml','etl','uat','sla','sso','oauth'])
const A_INITIALISMS = new Set(['mern','mean','rest','ui','ux','saas','json','yaml','seo','crm','erp','hipaa','wcag'])

export function agreeArticle(text) {
  return String(text || '').replace(/\b(a|an)\s+([A-Za-z][A-Za-z0-9]*)/gi,
    (m, art, word) => {
      const w = word.toLowerCase()
      let want
      if (AN_INITIALISMS.has(w)) want = 'an'
      else if (A_INITIALISMS.has(w)) want = 'a'
      else if (/^(hour|honest|honour|honor|heir)/.test(w)) want = 'an'
      else if (/^(uni|use|user|eu|one|once)/.test(w)) want = 'a'
      else want = /^[aeiou]/.test(w) ? 'an' : 'a'
      if (art.toLowerCase() === want) return m
      return (art[0] === 'A' ? want[0].toUpperCase() + want.slice(1) : want)
        + ' ' + word
    })
}

export function hasStripGarble(text) {
  const t = String(text || '')
  return /(^|\s)[-–—+][A-Za-z]/.test(t)
    || /\b[A-Za-z]+[-–—](?=\s|[.;,]|$)/.test(t)
    || /(^|\s)['’]s\b/.test(t)
    || /\s[-–—]\s/.test(t)
    || /\ban\s+[bcdfgjklmnpqrstvwxyz]/i.test(t)
    || /\ba\s+[aeiou]/i.test(t)
}

/** Deterministic repair: drop torn fragments, re-agree article. */
export function cleanStripGarble(text) {
  let t = String(text || '')
  t = t.replace(/(^|\s)[-–—+][A-Za-z][A-Za-z]*\b/g, '$1') // -hosted, +-user
  t = t.replace(/\b([A-Za-z]+)[-–—](?=\s|[.;,]|$)/g, '$1') // cloud- platform
  t = t.replace(/(^|\s)['’]s\b/g, '$1') // orphan possessive
  t = t.replace(/\s+[-–—]\s+/g, ' ')
  t = t.replace(/\(\s*\)/g, ' ')
  t = t.replace(/\s+([,.;:])/g, '$1').replace(/,\s*,+/g, ',')
  t = agreeArticle(t)
  return t.replace(/\s{2,}/g, ' ').trim()
}
