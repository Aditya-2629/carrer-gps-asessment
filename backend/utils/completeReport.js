/**
 * Report poori bane — core guarantee (Aditya, 27 Dec 2026 raat).
 *
 * Priority ek hi hai: report poori bane. Quality gate / ship gate
 * candidate report kabhi nahi rokega, sirf admin flag banega. Jo
 * pointers rewrite mein nahi bane woh original se bharenge — pointer
 * retention poora 100% (referent: original pointers). Critic rollback
 * report aadhi nahi chhodega: rollback matlab purani poori state,
 * khaali list kabhi nahi.
 */

// Round58: array/true/object bullet/company/summary String() se asal
// pointer/summary fake + text-array par crash tha — string-only.
import { dedupeCategorizedSkills, dedupeSkillList } from '../services/skillCasing.js'
import { stampShippedSummary } from '../agents/resume/synthesis/summaryCritic27Dec.js'
import {
  ensureNonEmptyRewrites, syncShippedRewriteAliases,
} from './emptyRewriteGuard.js'
const str58 = (v) => (typeof v === 'string' ? v : '')
const norm = (s) => str58(s).trim().toLowerCase().replace(/\s+/g, ' ')
const textOf = (b) => (typeof b === 'string' ? b : (str58(b?.text) || str58(b?.bullet) || str58(b?.original)))

/** Canonical resume ke saare original pointers, section ke saath. */
export function extractOriginalPointers(canonicalResume = {}) {
  if (!canonicalResume || typeof canonicalResume !== 'object' || Array.isArray(canonicalResume)) canonicalResume = {}
  const pointers = []
  const pushSection = (items, section) => {
    ;(Array.isArray(items) ? items : []).forEach((item, itemIdx) => {
      const bullets = Array.isArray(item?.bullets) ? item.bullets
        : (Array.isArray(item?.bulletPoints) ? item.bulletPoints : [])
      bullets.forEach((b, bulletIdx) => {
        const text = textOf(b)
        if (!text.trim()) return
        pointers.push({
          bulletId: (typeof b === 'object' && (typeof b?.id === 'string' || typeof b?.id === 'number') && b.id) || `${section}_${itemIdx}_b${bulletIdx + 1}`,
          section,
          company: str58(item?.company) || str58(item?.employer) || str58(item?.name) || str58(item?.title),
          roleTitle: str58(item?.role) || str58(item?.title),
          original: text,
          originalText: text,
        })
      })
    })
  }
  pushSection(canonicalResume.experiences || canonicalResume.experience, 'experience')
  pushSection(canonicalResume.projects, 'projects')
  return pointers
}

function skillsWallOf(report, canonicalResume) {
  const categorized = report?.resume_agent?.categorizedSkills
    || report?.categorizedSkills || null
  const cleanWall = (w) => {
    if (!w || typeof w !== 'object' || Array.isArray(w)) return null
    const out = {}
    for (const [cat, list] of Object.entries(w)) {
      if (!Array.isArray(list)) continue
      const names = list.map((s) => (typeof s === 'string' ? s : str58(s?.name))).filter(Boolean)
      if (names.length) out[cat] = names // dedupe neeche ek saath
    }
    return Object.keys(out).length ? out : null
  }
  const cleanCategorized = cleanWall(categorized)
  if (cleanCategorized) return dedupeCategorizedSkills(cleanCategorized) // 28 Dec duplicate wall
  const raw = canonicalResume?.skills
  if (Array.isArray(raw) && raw.length) {
    const names = raw.map((s) => (typeof s === 'string' ? s : str58(s?.name))).filter(Boolean)
    if (names.length) return { Skills: dedupeSkillList(names) }
  }
  const cleanedRaw = cleanWall(raw)
  return cleanedRaw ? dedupeCategorizedSkills(cleanedRaw) : {}
}

/**
 * Report completeness guarantee. Full list mein jo pointer missing hai
 * woh original text se bharta hai; summary/skills wall khaali hon to
 * original se; completeness proof report par stamp hota hai.
 * Gate/flag yahan sirf admin flag banta hai, report rukti nahi.
 */
export function ensureCompleteReport(report, canonicalResume = {}) {
  if (!report || typeof report !== 'object' || Array.isArray(report)) return report
  if (!canonicalResume || typeof canonicalResume !== 'object' || Array.isArray(canonicalResume)) canonicalResume = {}
  const flags = []
  const originals = extractOriginalPointers(canonicalResume)
  const full = Array.isArray(report.allBulletRewrites) ? [...report.allBulletRewrites] : []
  const byId = new Map(full.filter((b) => b?.bulletId).map((b) => [String(b.bulletId), b]))
  const byOriginal = new Map(full.map((b) => [norm(b?.original || b?.originalText || b?.text), b]))

  let filledFromOriginal = 0
  for (const orig of originals) {
    const existing = byId.get(String(orig.bulletId)) || byOriginal.get(norm(orig.original))
    if (!existing) {
      full.push({
        ...orig,
        rewrite: orig.original,
        proposedRewrite: orig.original,
        rewrittenText: orig.original,
        rewriteSource: 'original_fallback',
        addedMetrics: [], addedKeywords: [], isNewAdded: false,
      })
      filledFromOriginal += 1
    } else if (!existing.proposedRewrite && !existing.rewrittenText && !existing.rewrite) {
      existing.proposedRewrite = orig.original
      existing.rewrittenText = orig.original
      existing.rewriteSource = 'original_fallback'
      filledFromOriginal += 1
    }
  }
  if (filledFromOriginal > 0) {
    flags.push({
      kind: 'pointers_filled_from_original',
      count: filledFromOriginal,
      action: `${filledFromOriginal} pointer rewrite mein nahi bane, original text se bhare gaye taaki report poori rahe. Admin check kare.`,
    })
  }

  // Summary: rewritten khaali ho to original summary, report aadhi nahi.
  const originalSummary = typeof canonicalResume?.summary === 'string'
    ? canonicalResume.summary : str58(canonicalResume?.summary?.text)
  const ra = (report.resume_agent && typeof report.resume_agent === 'object')
    ? report.resume_agent : (report.resume_agent = {})
  // Verify5: EVERY shipped bullet list (full, showcase, bulletRewrites
  // aliases, audit, upgrades — report + resume_agent mirrors) is
  // cleaned, not only the full list: an empty rewrite fills from the
  // original, removal only when the original is empty too, each
  // list's fill/removal count flagged. Locked teaser entries are
  // deliberate redaction and stay untouched.
  // Verify6 shipped-text truth: sync every shipped entry's aliases
  // to the one declared-aware shipped text before it leaves
  // assembly — a weave clause in proposedRewrite beside a stale
  // rewrite/improved (or vice versa) shipped without the skill to
  // whichever consumer read the stale alias, while weaveGate
  // counted it. Locked teaser entries are never touched.
  const syncList = (list) => (Array.isArray(list) ? list : []).map((b) =>
    (b && typeof b === 'object' && !Array.isArray(b) && !b.locked)
      ? syncShippedRewriteAliases({ ...b })
      : b)
  const cleanShippedList = (owner, key, source) => {
    if (!owner || !Array.isArray(owner[key])) return null
    const cleaned = ensureNonEmptyRewrites(owner[key], { source })
    owner[key] = syncList(cleaned.bullets)
    if (cleaned.flag) flags.push(cleaned.flag)
    return owner[key]
  }
  const cleanedFull = ensureNonEmptyRewrites(full, { source: 'allBulletRewrites' })
  cleanedFull.bullets = syncList(cleanedFull.bullets)
  if (cleanedFull.flag) flags.push(cleanedFull.flag)
  full.length = 0
  full.push(...cleanedFull.bullets)
  for (const [owner, prefix] of [[report, 'report'], [ra, 'resume_agent']]) {
    for (const key of ['showcaseBulletRewrites', 'bulletRewrites',
      'bullet_rewrites', 'bulletUpgrades', 'bulletSuggestions',
      'bulletAudit', 'tailoredBullets']) {
      cleanShippedList(owner, key, `${prefix}.${key}`)
    }
    if (owner.dashboard && typeof owner.dashboard === 'object') {
      cleanShippedList(owner.dashboard, 'bulletAudit',
        `${prefix}.dashboard.bulletAudit`)
    }
  }
  // summaryOptimization kabhi null/non-object nahi (27 Dec live crash:
  // frontend resume section null par gira). Hamesha object, summary
  // original se bhari hui.
  if (!ra.summaryOptimization || typeof ra.summaryOptimization !== 'object') {
    ra.summaryOptimization = (report.summaryOptimization && typeof report.summaryOptimization === 'object')
      ? { ...report.summaryOptimization } : {}
  }
  if (!str58(ra.summaryOptimization.rewrittenSummary).trim() && originalSummary) {
    ra.summaryOptimization.rewrittenSummary = originalSummary
    ra.summaryOptimization.summarySource = 'original_fallback'
    flags.push({ kind: 'summary_filled_from_original', action: 'Rewritten summary khaali thi, original summary rakhi gayi taaki report poori rahe.' })
  }
  if (!str58(ra.summaryOptimization.originalSummary).trim() && originalSummary) {
    ra.summaryOptimization.originalSummary = originalSummary
  }
  // Final shipped-summary stamp: whatever path built the report,
  // shippedSummary/shippedSummarySource/status agree on one version.
  stampShippedSummary(ra.summaryOptimization,
    { originalSummary: originalSummary || undefined })

  // Skills wall: khaali ho to canonical skills se (USP wall kabhi gayab nahi).
  const wall = skillsWallOf(report, canonicalResume)
  const wallCount = Object.values(wall || {}).flat().filter(Boolean).length
  if (wallCount > 0 && !ra.categorizedSkills) ra.categorizedSkills = wall
  if (wallCount === 0) {
    flags.push({ kind: 'skills_wall_empty', action: 'Skills wall khaali hai — canonical resume mein bhi skills nahi mile. Admin check kare.' })
  }

  // Sections maujoodgi proof.
  const sections = {
    summary: Boolean((str58(ra.summaryOptimization.shippedSummary) || originalSummary).trim()),
    experience: originals.some((p) => p.section === 'experience')
      || Boolean((Array.isArray(canonicalResume.experiences) ? canonicalResume.experiences : Array.isArray(canonicalResume.experience) ? canonicalResume.experience : []).length),
    projects: originals.some((p) => p.section === 'projects')
      || Boolean((Array.isArray(canonicalResume.projects) ? canonicalResume.projects : []).length),
    skills: wallCount > 0,
    education: Boolean((Array.isArray(canonicalResume.education) ? canonicalResume.education : []).length),
  }
  const present = originals.filter((o) => full.some((b) =>
    String(b.bulletId) === String(o.bulletId) || norm(b.original || b.originalText) === norm(o.original)
  ) && full.find((b) => String(b.bulletId) === String(o.bulletId)
    || norm(b.original || b.originalText) === norm(o.original))?.proposedRewrite).length

  report.allBulletRewrites = full
  report.fullBulletRewrites = full
  ra.allBulletRewrites = full
  ra.fullBulletRewrites = full
  if (!Array.isArray(report.showcaseBulletRewrites) || !report.showcaseBulletRewrites.length) {
    report.showcaseBulletRewrites = full
    ra.showcaseBulletRewrites = full
  }
  if (!Array.isArray(report.bulletRewrites) || !report.bulletRewrites.length) {
    report.bulletRewrites = report.showcaseBulletRewrites
    report.bullet_rewrites = report.showcaseBulletRewrites
    ra.bulletRewrites = report.showcaseBulletRewrites
    ra.bullet_rewrites = report.showcaseBulletRewrites
  }
  // Top-level mirror: poll/teaser payload mein resume_agent slim ho to
  // bhi frontend ko summary + full pointers milen.
  report.summaryOptimization = ra.summaryOptimization
  if (!report.categorizedSkills && ra.categorizedSkills) report.categorizedSkills = ra.categorizedSkills
  report.completeness = {
    pointersTotal: originals.length,
    pointersPresent: present,
    pointerRetentionPercent: originals.length ? Math.round((present / originals.length) * 100) : 100,
    filledFromOriginal,
    sections,
    skillsWallCount: wallCount,
    complete: present === originals.length && sections.summary && sections.skills,
  }
  if (flags.length) {
    report.completenessAdminFlags = flags
    ra.completenessAdminFlags = flags
    console.log(`[CompleteReport] pointers ${present}/${originals.length} filledFromOriginal=${filledFromOriginal} sections=${JSON.stringify(sections)} skills=${wallCount}`)
  }
  return report
}
