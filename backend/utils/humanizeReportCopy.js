/**
 * humanizeReportCopy.js
 *
 * Dynamic Sanitizer & Copy Humanizer for Career GPS Reports.
 * 1. Resolves internal IDs (exp_001_b01, proj_002_b01, iss_001) to natural human references
 *    using the candidate's canonical resume context (e.g. "your CloudScale Networks bullet").
 * 2. Cleans AI buzzwords and corporate filler (leveraging, powerhouse, cutting-edge, etc.)
 *    without modifying technical terms.
 * 3. Deep-traverses report JSON objects to clean all user-facing strings.
 * 4. Synthesizes a crisp, accurate "Why it works" explanation from before/after bullet diffs.
 */

const AI_BUZZWORD_REPLACEMENTS = [
  { regex: /\bconversion velocity\b/gi, replace: 'how fast you get calls' },
  { regex: /\bpipeline velocity\b/gi, replace: 'how fast you move forward' },
  { regex: /\bcallback velocity\b/gi, replace: 'callback speed' },
  { regex: /\bprimary bottleneck\b/gi, replace: 'main problem' },
  { regex: /\bbottlenecks\b/gi, replace: 'problems' },
  { regex: /\bbottleneck\b/gi, replace: 'problem' },
  { regex: /\bfriction points?\b/gi, replace: 'stuck points' },
  { regex: /\bfriction\b/gi, replace: 'problem' },
  { regex: /\bremediation\b/gi, replace: 'fix' },
  { regex: /\bremediating\b/gi, replace: 'fixing' },
  { regex: /\bremediate\b/gi, replace: 'fix' },
  { regex: /\bcalibrations?\b/gi, replace: 'updates' },
  { regex: /\bcalibrating\b/gi, replace: 'updating' },
  { regex: /\bcalibrate\b/gi, replace: 'update' },
  { regex: /\bquantification\b/gi, replace: 'numbers & results' },
  { regex: /\bquantified impact\b/gi, replace: 'numbers and results' },
  { regex: /\bquantified\b/gi, replace: 'backed by numbers' },
  { regex: /\bquantify\b/gi, replace: 'add numbers to' },
  { regex: /\balignment\b/gi, replace: 'match' },
  { regex: /\baligning\b/gi, replace: 'matching' },
  { regex: /\balign\b/gi, replace: 'match' },
  { regex: /\bdeliverables\b/gi, replace: 'completed work' },
  { regex: /\bdeliverable\b/gi, replace: 'completed work' },
  { regex: /\bexecutive dossier\b/gi, replace: 'candidate profile' },
  { regex: /\bdossier\b/gi, replace: 'profile summary' },
  { regex: /\bdiagnostic synthesis\b/gi, replace: 'report summary' },
  { regex: /\bdiagnostics?\b/gi, replace: 'review' },
  { regex: /\becosystems?\b/gi, replace: 'tools' },
  { regex: /\bpowerhouse\s+/gi, replace: '' },
  { regex: /\bcutting-edge\s+/gi, replace: 'modern ' },
  { regex: /\bcutting edge\s+/gi, replace: 'modern ' },
  { regex: /\bgame-changing\s+/gi, replace: 'high-impact ' },
  { regex: /\bgame changing\s+/gi, replace: 'high-impact ' },
  { regex: /\bsynergistic\s+/gi, replace: 'collaborative ' },
  { regex: /\bsynergies\b/gi, replace: 'results' },
  { regex: /\bsynergy\b/gi, replace: 'teamwork' },
  { regex: /\brevolutionize\b/gi, replace: 'transform' },
  { regex: /\brevolutionizing\b/gi, replace: 'transforming' },
  { regex: /\brevolutionized\b/gi, replace: 'transformed' },
  { regex: /\bdelve into\b/gi, replace: 'examine' },
  { regex: /\bdelving into\b/gi, replace: 'examining' },
  { regex: /\bdelve\b/gi, replace: 'explore' },
  { regex: /\btapestry of\b/gi, replace: 'range of' },
  { regex: /\bseamlessly\b/gi, replace: 'smoothly' },
  { regex: /\bseamless\b/gi, replace: 'smooth' },
  { regex: /\bmagic of\b/gi, replace: 'efficiency of' },
  { regex: /\bmagic\b/gi, replace: 'efficiency' },
  { regex: /\bleveraging\b/gi, replace: 'using' },
  { regex: /\bleveraged\b/gi, replace: 'used' },
  { regex: /\bleverage\b/gi, replace: 'use' },
  { regex: /\butilizing\b/gi, replace: 'using' },
  { regex: /\butilized\b/gi, replace: 'used' },
  { regex: /\butilize\b/gi, replace: 'use' },
  { regex: /\butilization\b/gi, replace: 'use' },
  { regex: /\bspearheaded\b/gi, replace: 'led' },
  { regex: /\bspearheading\b/gi, replace: 'leading' },
  { regex: /\bspearhead\b/gi, replace: 'lead' },
  { regex: /\bholistic\b/gi, replace: 'complete' },
  { regex: /\bparadigms\b/gi, replace: 'methods' },
  { regex: /\bparadigm\b/gi, replace: 'approach' },
  { regex: /\btrajectories\b/gi, replace: 'paths' },
  { regex: /\btrajectory\b/gi, replace: 'path' },
  { regex: /\bactionable insights\b/gi, replace: 'practical steps' },
  { regex: /\bactionable insight\b/gi, replace: 'practical step' },
  { regex: /\bunveiling\b/gi, replace: 'revealing' },
  { regex: /\bunveiled\b/gi, replace: 'revealed' },
  { regex: /\bunveil\b/gi, replace: 'reveal' },
  { regex: /\bfostering\b/gi, replace: 'building' },
  { regex: /\bfostered\b/gi, replace: 'built' },
  { regex: /\bfoster\b/gi, replace: 'build' },
  { regex: /\brobust\b/gi, replace: 'strong' },
  { regex: /\belevating\b/gi, replace: 'improving' },
  { regex: /\belevated\b/gi, replace: 'improved' },
  { regex: /\belevate\b/gi, replace: 'improve' },
  { regex: /\btestament to\b/gi, replace: 'proof of' },
  { regex: /\bit is crucial that\b/gi, replace: 'you should' },
  { regex: /\bpivotal\b/gi, replace: 'key' },
]

// Round70: array copy passthrough se asal report copy fake + array company/
// title se asal id-lookup + array rewritten se asal whyItWorks banta tha.
// Sirf asal string; non-string khaali honest, asal copy salamat.
const s70 = (v) => (typeof v === 'string' ? v : '')
export function cleanAiBuzzwords(text) {
  if (!text || typeof text !== 'string') return ''
  let result = text
  for (const { regex, replace } of AI_BUZZWORD_REPLACEMENTS) {
    result = result.replace(regex, (match) => {
      if (match[0] === match[0].toUpperCase() && replace.length > 0) {
        return replace[0].toUpperCase() + replace.slice(1)
      }
      return replace
    })
  }
  return result
}

export function buildIdLookupMap(canonicalResume = {}) {
  const map = new Map()
  const experiences =
    canonicalResume?.experience ||
    canonicalResume?.experiences ||
    canonicalResume?.workExperience ||
    []
  if (Array.isArray(experiences)) {
    experiences.forEach((exp, idx) => {
      const company = s70(exp.company) || s70(exp.employer) || s70(exp.companyName) || s70(exp.role) || s70(exp.title) || 'experience'
      const cleanCompany = company.split('|')[0].trim() || 'experience'
      const expKeys = [...(idx === 0 ? ['exp_0'] : []), `exp_${String(idx + 1).padStart(3, '0')}`, `exp_${idx + 1}`] // Round38: plain form is 1-based (exp_1 = first, like exp_1_b1); exp_${idx} collided and exp_1 resolved to the SECOND company
      expKeys.forEach((k) => map.set(k.toLowerCase(), cleanCompany))

      const bullets = exp.bullets || exp.bulletPoints || []
      if (Array.isArray(bullets)) {
        bullets.forEach((_, bIdx) => {
          const bulletKeys = [
            ...(idx === 0 && bIdx === 0 ? ['exp_0_b0'] : []),
            `exp_${String(idx + 1).padStart(3, '0')}_b${String(bIdx + 1).padStart(2, '0')}`,
            `exp_${idx + 1}_b${bIdx + 1}`,
          ]
          bulletKeys.forEach((bk) => map.set(bk.toLowerCase(), `your ${cleanCompany} bullet`))
        })
      }
    })
  }

  const projects = canonicalResume?.projects || []
  if (Array.isArray(projects)) {
    projects.forEach((proj, idx) => {
      const title = s70(proj.title) || s70(proj.name) || 'project'
      const cleanTitle = title.split('|')[0].trim() || 'project'
      const projKeys = [...(idx === 0 ? ['proj_0'] : []), `proj_${String(idx + 1).padStart(3, '0')}`, `proj_${idx + 1}`]
      projKeys.forEach((k) => map.set(k.toLowerCase(), cleanTitle))

      const bullets = proj.bullets || []
      if (Array.isArray(bullets)) {
        bullets.forEach((_, bIdx) => {
          const bulletKeys = [
            ...(idx === 0 && bIdx === 0 ? ['proj_0_b0'] : []),
            `proj_${String(idx + 1).padStart(3, '0')}_b${String(bIdx + 1).padStart(2, '0')}`,
            `proj_${idx + 1}_b${bIdx + 1}`,
          ]
          bulletKeys.forEach((bk) => map.set(bk.toLowerCase(), `your ${cleanTitle} project bullet`))
        })
      }
    })
  }

  return map
}

export function humanizeInternalIds(text, canonicalResume = {}) {
  if (!text || typeof text !== 'string') return ''
  const lookup = buildIdLookupMap(canonicalResume)

  return text.replace(/\b(?:exp|proj|iss|edu|summary|skills)_\d+(?:_b\d+)?\b/gi, (matched) => {
    const key = matched.toLowerCase()
    if (lookup.has(key)) {
      return lookup.get(key)
    }
    if (/^exp_\d+_b\d+$/i.test(key)) return 'your experience bullet'
    if (/^proj_\d+_b\d+$/i.test(key)) return 'your project bullet'
    if (/^exp_\d+$/i.test(key)) return 'your experience role'
    if (/^proj_\d+$/i.test(key)) return 'your project'
    if (/^iss_\d+$/i.test(key)) return 'this priority issue'
    return 'your bullet point'
  })
}

export function humanizeCopy(text, canonicalResume = {}) {
  if (!text || typeof text !== 'string') return ''
  // Round38: buzzword rewriting mangled links/emails in report copy
  // (.../architecture-leveraging-guide -> .../system setup-using-guide,
  // leverage@x.com -> use@x.com). Park them, restore after.
  const parked = []
  const park = (m) => { parked.push(m); return `\uE000${parked.length - 1}\uE001` }
  let out = text
    .replace(/https?:\/\/[^\s<>"')\]]+/gi, park)
    .replace(/\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g, park)
  out = humanizeInternalIds(out, canonicalResume)
  out = cleanAiBuzzwords(out)
    .replace(/(\$\d+(?:\.\d+)?|\d+(?:\.\d+)?)\s*\/\s*(%|hours?|[KMB]\b|yrs?)/gi, (_m, num, unit) =>
      /^hours?$/i.test(unit) ? `${num} ${unit}` : `${num}${unit}`
    )
    .replace(/\$(\d+(?:\.\d+)?)\s*\/\s*([KMB])\b/gi, '$$$1$2')
    .replace(/(\d+(?:\.\d+)?)\s*\/\s*%/g, '$1%')
    .replace(/\bPower\s*\/\s*BI\b/gi, 'Power BI')
  return out.replace(/\uE000(\d+)\uE001/g, (_m, i) => parked[Number(i)] ?? _m)
}

export function sanitizeReportObject(obj, canonicalResume = {}, depth = 0, seen = new WeakMap()) {
  if (!obj) return obj
  if (typeof obj === 'string') return humanizeCopy(obj, canonicalResume)
  if (typeof obj !== 'object') return obj
  // Round38: Date/non-plain objects became {} and depth>8 leaked internal
  // IDs raw. Preserve non-plain, walk deep, cycle-safe via WeakMap.
  if (seen.has(obj)) return seen.get(obj)
  if (Array.isArray(obj)) {
    const arr = []
    seen.set(obj, arr)
    for (const item of obj) arr.push(sanitizeReportObject(item, canonicalResume, depth + 1, seen))
    return arr
  }
  const proto = Object.getPrototypeOf(obj)
  if (proto !== Object.prototype && proto !== null) return obj
  const res = {}
  seen.set(obj, res)
  for (const [key, val] of Object.entries(obj)) {
    if (key === 'id' || key === 'bulletId' || key === 'itemId') {
      res[key] = val
    } else {
      res[key] = sanitizeReportObject(val, canonicalResume, depth + 1, seen)
    }
  }
  return res
}

export function synthesizeWhyItWorks(original = '', rewritten = '', existingWhyItWorks = '') {
  if (existingWhyItWorks && typeof existingWhyItWorks === 'string' && existingWhyItWorks.trim().length >= 15) {
    return existingWhyItWorks.trim()
  }

  if (!s70(rewritten) || rewritten === original) {
    return 'Shows your core technical tools and main job results.'
  }

  const cleanOrig = s70(original).trim().replace(/^[•\-*▪–—·\s]+/, '')
  const cleanRw = s70(rewritten).trim().replace(/^[•\-*▪–—·\s]+/, '')

  const origFirstWord = cleanOrig.split(/\s+/)[0] || ''
  const rwFirstWord = cleanRw.split(/\s+/)[0] || ''

  const hadMetric = /\d+%?|\$\d+/i.test(cleanOrig)
  const hasMetric = /\d+%?|\$\d+/i.test(cleanRw)

  const verbChanged = origFirstWord.toLowerCase() !== rwFirstWord.toLowerCase()

  if (verbChanged && !hadMetric && hasMetric) {
    return `Uses a strong action word ('${rwFirstWord}') and adds numbers to show your real results.`
  }
  if (!hadMetric && hasMetric) {
    return `Adds clear numbers and results so recruiters see your impact right away.`
  }
  if (verbChanged) {
    return `Starts with a strong action word ('${rwFirstWord}') and shows exactly what you built.`
  }
  return `Shows exactly what you built and the tools you used.`
}

export default {
  cleanAiBuzzwords,
  buildIdLookupMap,
  humanizeInternalIds,
  humanizeCopy,
  sanitizeReportObject,
  synthesizeWhyItWorks,
}
