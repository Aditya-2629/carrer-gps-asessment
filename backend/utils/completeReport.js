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

const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ')
const textOf = (b) => (typeof b === 'string' ? b : (b?.text || b?.bullet || b?.original || ''))

/** Canonical resume ke saare original pointers, section ke saath. */
export function extractOriginalPointers(canonicalResume = {}) {
  const pointers = []
  const pushSection = (items, section) => {
    ;(Array.isArray(items) ? items : []).forEach((item, itemIdx) => {
      const bullets = Array.isArray(item?.bullets) ? item.bullets
        : (Array.isArray(item?.bulletPoints) ? item.bulletPoints : [])
      bullets.forEach((b, bulletIdx) => {
        const text = textOf(b)
        if (!text.trim()) return
        pointers.push({
          bulletId: (typeof b === 'object' && b?.id) || `${section}_${itemIdx}_b${bulletIdx + 1}`,
          section,
          company: item?.company || item?.employer || item?.name || item?.title || '',
          roleTitle: item?.role || item?.title || '',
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
  if (categorized && typeof categorized === 'object'
    && Object.values(categorized).flat().filter(Boolean).length) return categorized
  const raw = canonicalResume?.skills
  if (Array.isArray(raw) && raw.length) {
    return { Skills: raw.map((s) => (typeof s === 'string' ? s : s?.name)).filter(Boolean) }
  }
  if (raw && typeof raw === 'object' && Object.values(raw).flat().filter(Boolean).length) return raw
  return categorized || {}
}

/**
 * Report completeness guarantee. Full list mein jo pointer missing hai
 * woh original text se bharta hai; summary/skills wall khaali hon to
 * original se; completeness proof report par stamp hota hai.
 * Gate/flag yahan sirf admin flag banta hai, report rukti nahi.
 */
export function ensureCompleteReport(report, canonicalResume = {}) {
  if (!report || typeof report !== 'object') return report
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
    ? canonicalResume.summary : (canonicalResume?.summary?.text || '')
  const ra = (report.resume_agent && typeof report.resume_agent === 'object')
    ? report.resume_agent : (report.resume_agent = {})
  // summaryOptimization kabhi null/non-object nahi (27 Dec live crash:
  // frontend resume section null par gira). Hamesha object, summary
  // original se bhari hui.
  if (!ra.summaryOptimization || typeof ra.summaryOptimization !== 'object') {
    ra.summaryOptimization = (report.summaryOptimization && typeof report.summaryOptimization === 'object')
      ? { ...report.summaryOptimization } : {}
  }
  if (!String(ra.summaryOptimization.rewrittenSummary || '').trim() && originalSummary) {
    ra.summaryOptimization.rewrittenSummary = originalSummary
    ra.summaryOptimization.summarySource = 'original_fallback'
    flags.push({ kind: 'summary_filled_from_original', action: 'Rewritten summary khaali thi, original summary rakhi gayi taaki report poori rahe.' })
  }
  if (!String(ra.summaryOptimization.originalSummary || '').trim() && originalSummary) {
    ra.summaryOptimization.originalSummary = originalSummary
  }

  // Skills wall: khaali ho to canonical skills se (USP wall kabhi gayab nahi).
  const wall = skillsWallOf(report, canonicalResume)
  const wallCount = Object.values(wall || {}).flat().filter(Boolean).length
  if (wallCount > 0 && !ra.categorizedSkills) ra.categorizedSkills = wall
  if (wallCount === 0) {
    flags.push({ kind: 'skills_wall_empty', action: 'Skills wall khaali hai — canonical resume mein bhi skills nahi mile. Admin check kare.' })
  }

  // Sections maujoodgi proof.
  const sections = {
    summary: Boolean(String(ra.summaryOptimization.rewrittenSummary || originalSummary || '').trim()),
    experience: originals.some((p) => p.section === 'experience')
      || Boolean((canonicalResume.experiences || canonicalResume.experience || []).length),
    projects: originals.some((p) => p.section === 'projects')
      || Boolean((canonicalResume.projects || []).length),
    skills: wallCount > 0,
    education: Boolean((canonicalResume.education || []).length),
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
