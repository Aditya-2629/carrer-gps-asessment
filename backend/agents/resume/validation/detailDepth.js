// Round68: array/object garbage asal text nahi — string-only guard.
const s68=(v)=>typeof v==='string'?v:''
// Detail/depth + JD keyword weaving checks (26 Dec evening).
// Response test: new resumes thin lage, forced choice 0%.
// Code certain: pointer retention, bullet length ratio, keyword coverage.
// Critic specific: exact bullet + exact dropped pointer / exact keyword.
const words = (t) => s68(t).toLowerCase().match(/[a-z][a-z0-9+#.-]{2,}/g) || []
const STOP = new Set('the and for with from that this were was are has have had using used use via per into across within through their they them then than over under more most other also each both'.split(' '))
export const contentWords = (t) => [...new Set(words(t).filter((w) => !STOP.has(w)))]
export function pointerRetention(originalBullets = [], newText = '') {
  const hay = new Set(contentWords(newText))
  let total = 0, kept = 0; const dropped = []
  ;(Array.isArray(originalBullets)?originalBullets:[]).forEach((b, i) => {
    const cw = contentWords(b); if (!cw.length) return
    const hit = cw.filter((w) => hay.has(w)).length
    total += cw.length; kept += hit
    if (hit / cw.length < 0.6) dropped.push({ bulletIndex: i, retentionPct: Math.round(hit / cw.length * 1000) / 10, missing: cw.filter((w) => !hay.has(w)).slice(0, 8) })
  })
  return { retentionPct: total ? Math.round(kept / total * 1000) / 10 : null, dropped }
}
export function bulletLengthRatio(originalBullets = [], newBullets = []) {
  const avg = (a) => Array.isArray(a)&&a.length ? a.reduce((n, b) => n + words(b).length, 0) / a.length : 0
  const o = avg(originalBullets), n = avg(newBullets)
  return { originalAvgWords: +o.toFixed(1), newAvgWords: +n.toFixed(1), ratioPct: o ? Math.round(n / o * 1000) / 10 : null, pass: o ? n / o >= 0.9 : null }
}
export function keywordCoverage(keywords = [], text = '') {
  const hay = s68(text).toLowerCase()
  const kws=(Array.isArray(keywords)?keywords:[]).filter((k)=>typeof k==='string'&&k)
  const hit = kws.filter((k) => hay.includes(k.toLowerCase()))
  return { coveragePct: kws.length ? Math.round(hit.length / kws.length * 1000) / 10 : null, hit, missing: kws.filter((k) => !hit.includes(k)) }
}
// Weaving plan: a keyword only where there is proof (wall or original bullet).
export function weavingPlan(keywords = [], wall = [], originalBullets = [], newBullets = []) {
  const wallHay = (Array.isArray(wall)?wall:[]).filter((w)=>typeof w==='string').join(' ').toLowerCase()
  return (Array.isArray(keywords)?keywords:[]).filter((k)=>typeof k==='string'&&k).map((k) => {
    const kl = k.toLowerCase()
    const inNew = (Array.isArray(newBullets)?newBullets:[]).some((b) => s68(b).toLowerCase().includes(kl))
    const proofBullet = (Array.isArray(originalBullets)?originalBullets:[]).findIndex((b) => s68(b).toLowerCase().includes(kl))
    const inWall = wallHay.includes(kl)
    return { keyword: k, inNew, proof: proofBullet >= 0 ? `bullet_${proofBullet}` : inWall ? 'wall-only' : 'none',
      action: inNew ? 'already' : proofBullet >= 0 ? `weave into bullet_${proofBullet} exact phrase, touch nothing else` : inWall ? 'wall-only, prep verify, do not invent it in a bullet' : 'skip, no proof' }
  })
}
export function detailDepthGate({ originalBullets, newBullets, newText, keywords }) {
  const ret = pointerRetention(originalBullets, newText)
  const len = bulletLengthRatio(originalBullets, newBullets)
  const kw = keywordCoverage(keywords, newText)
  const fails = []
  // Real drop check: fail when any bullet genuinely drops pointers
  // (ret.dropped.length > 0) OR global retention suffers severe loss (<70%).
  // Clean synonym rewrites that keep >=60% of every bullet (dropped: [])
  // must not trigger pointless paid retries.
  const hasRealDrop = ret.dropped.length > 0
  const severeGlobalLoss = ret.retentionPct !== null && ret.retentionPct < 70
  if (ret.retentionPct !== null && (hasRealDrop || severeGlobalLoss)) {
    fails.push({ code: 'pointer-retention', pct: ret.retentionPct, fix: 'critic specific: put the exact dropped pointer back in the exact bullet, touch nothing else', dropped: ret.dropped.slice(0, 5) })
  }
  if (len.pass === false) fails.push({ code: 'bullet-thin', ratioPct: len.ratioPct, fix: 'critic specific: restore the original detail clause, length 90-115%' })
  return { pass: !fails.length, fails, retention: ret, length: len, keyword: kw }
}
