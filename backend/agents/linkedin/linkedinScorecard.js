/**
 * LinkedIn Scorecard Engine — one final score (Aditya design)
 *
 * The candidate sees only ONE final LinkedIn score + a one-line reason (scoreReason).
 * Inside, search-visibility (60%, full credit for polish) and
 * proof/trust (40%, generic/template here) are built — the parts are only
 * in scoreBasis (admin/debug). The cap is only on falsehood/mismatch.
 * The category rubric (branding/visibility/completeness/alignment) is kept for issues
 * and grades.
 */

import { featuredMediaSummary, isGenericAboutText, outcomeMetricCount } from './linkedinSections.js'

const GRADE_BANDS = [
  { min: 85, grade: 'A', label: 'Excellent' },
  { min: 70, grade: 'B', label: 'Good' },
  { min: 55, grade: 'C', label: 'Needs Work' },
  { min: 40, grade: 'D', label: 'Weak' },
  { min: 0, grade: 'F', label: 'Critical' },
]

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
// Round61: ['25']/true Number()/String() se asal skills/featured/connections/substance score fake
const n61=(v)=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&/^-?\d+(?:\.\d+)?$/.test(v.trim())?Number(v.trim()):null
const s61=(v)=>typeof v==='string'?v:''
const o72=(v,fb={})=>(v&&typeof v==='object'&&!Array.isArray(v))?v:(Array.isArray(v)?fb:{}) // Round72 array section score fake nahi
const gradeFor = (score) => GRADE_BANDS.find((b) => score >= b.min) || GRADE_BANDS[GRADE_BANDS.length - 1]
const round = (v) => Math.round(v)

export function computeLinkedInScorecard(signals = {}, crossAnalysis = null, targetRole = '', activitySignals = null) {
  const headline = o72(signals?.headline,{isMissing:true})
  const about = o72(signals?.about,{isMissing:true})
  const visibility = o72(signals?.visibility)
  const completeness = o72(signals?.completeness)
  targetRole = s61(targetRole)

  const penalties = { branding: 0, visibility: 0, completeness: 0, consistency: 0, activity: 0 }
  const issues = []
  const addIssue = (severity, category, title, diagnosis, recommendation, customId = null) => {
    issues.push({
      id: customId || `li_${String(issues.length + 1).padStart(3, '0')}`,
      severity,
      category,
      title,
      diagnosis,
      recommendation,
    })
  }

  // ── 1. Branding & Story (30%) ───────────────────────────────────────────
  let branding = 100
  if (headline.isMissing) {
    branding -= 40
    penalties.branding += 40
    addIssue(
      'high',
      'branding',
      'Your headline is missing',
      'Recruiters search LinkedIn by headline words. An empty headline makes you invisible.',
      'Write a headline with: Target Job Title | Core Tools | Top Result.'
    )
  } else if (headline.isTooShort) {
    branding -= 20
    penalties.branding += 20
    addIssue(
      'medium',
      'branding',
      'Your headline is too short',
      `"${headline.text}" has very few keywords. Recruiters search for specific job titles and skills.`,
      'Add your main skills and tools: "Job Title | Key Tools & Cloud | Top Result".'
    )
  } else if (headline.isTooLong) {
    branding -= 10
    penalties.branding += 10
    addIssue(
      'low',
      'branding',
      'Your headline is too long',
      `At ${headline.length} characters, your headline gets cut off on phones.`,
      'Put your most important job title and skills in the first 120 characters.'
    )
  }

  if (about.isMissing) {
    branding -= 35
    penalties.branding += 35
    addIssue(
      'high',
      'branding',
      'Your About section is empty',
      'The About section helps recruiters find you on LinkedIn. Leaving it empty hurts your search ranking.',
      'Write 3 short paragraphs: Your background, your biggest wins with numbers, and how to reach you.'
    )
  } else if (about.isThin && outcomeMetricCount(about.text) >= 2 && about.length >= 180) {
    // Concise but proof-dense: only a small length penalty is enough
    branding -= 5
    penalties.branding += 5
    addIssue(
      'low',
      'branding',
      'Your About section is concise',
      `~${about.length} characters with quantified proof. Adding one more project story will make it deeper.`,
      'Keep the proof; if you like, add one more project story.'
    )
  } else if (about.isThin) {
    branding -= 15
    penalties.branding += 15
    addIssue(
      'medium',
      'branding',
      'Your About section is too short',
      `Only ~${about.length} characters. Recruiters want to read about your real projects.`,
      'Write a few short paragraphs showing 2-3 projects and the tools you used.'
    )
  } else if (isGenericAboutText(about.text)) {
    branding -= 15
    penalties.branding += 15
    addIssue(
      'medium',
      'branding',
      'Your About section is generic',
      'The About section has too much buzzword/filler and too little specific proof — longer does not mean real.',
      'Write a specific project, tool and quantified result; remove generic claims.'
    )
  } else if (!about.hasMetrics) {
    branding -= 10
    penalties.branding += 10
    addIssue(
      'low',
      'branding',
      'Your About section has no numbers',
      'Words without numbers are hard to trust. Adding numbers and results builds quick credibility.',
      'Add 2-3 real numbers (like percent improvements or project scale) to your About story.'
    )
  }

  // ── 2. Search Visibility & SEO (25%) ─────────────────────────────────────
  let visScore = 100
  if (visibility.connectionBracket === '<200') {
    visScore -= 20
    penalties.visibility += 20
    addIssue(
      'medium',
      'visibility',
      'You have fewer than 200 connections',
      `${visibility.connectionsCount ?? 0} connections is low. LinkedIn shows your profile more often when you have over 200 connections.`,
      'Connect with coworkers, school alumni, and recruiters to reach 200+ connections.'
    )
  } else if (visibility.connectionBracket === '200-500' || visibility.connectionBracket === '200-499') {
    visScore -= 5
    penalties.visibility += 5
    addIssue(
      'low',
      'visibility',
      'Almost at 500+ connections',
      `You have ${visibility.connectionsCount} connections. Profiles with 500+ connections look more established to recruiters.`,
      'Send a few connection requests each week to reach the 500+ mark.'
    )
  }

  if (visibility.recommendationsKnown !== false && visibility.recommendationsCount === 0) {
    visScore -= 15
    penalties.visibility += 15
    addIssue(
      'medium',
      'visibility',
      'No recommendations on your profile',
      'Recommendations give proof from real people who worked with you.',
      'Ask 1 or 2 past coworkers or managers to write a short note about your work.'
    )
  }

  if (!visibility.hasCustomUrl) {
    visScore -= 10
    penalties.visibility += 10
    addIssue(
      'low',
      'visibility',
      'Your LinkedIn link has random numbers',
      'A link with random numbers looks messy on your resume.',
      'Change your custom link in LinkedIn settings to your name (like linkedin.com/in/yourname).'
    )
  }

  if (targetRole && !headline.isMissing && !headline.targetRoleMatches) {
    visScore -= 15
    penalties.visibility += 15
    addIssue(
      'medium',
      'visibility',
      'Your headline does not match your target job',
      `You want "${targetRole}" jobs, but your headline does not say "${targetRole}". Recruiters will skip your profile.`,
      `Add "${targetRole}" directly to the start of your headline.`
    )
  }

  // ── 3. Profile Completeness (20%) ────────────────────────────────────────
  let compScore = 100
  if (!completeness.hasExperiences) {
    compScore -= 40
    penalties.completeness += 40
    addIssue(
      'high',
      'completeness',
      'No jobs listed on your profile',
      'An empty work history means recruiters cannot see what you have done.',
      'Add your past jobs with short bullet points explaining your work.'
    )
  } else if (completeness.expWithDescription < Math.min(2, completeness.experienceCount)) {
    compScore -= 20
    penalties.completeness += 20
    addIssue(
      'medium',
      'completeness',
      'Job descriptions are too short',
      'Your jobs have empty or very short notes without mentioning your tools.',
      'Add 2-3 bullets with numbers and tools to each job.'
    )
  }

  if (!completeness.hasEducation) {
    compScore -= 10
    penalties.completeness += 10
    addIssue(
      'low',
      'completeness',
      'Your education section is empty',
      'Many recruiters filter candidates by degree or school.',
      'Add your school, degree, and graduation year.'
    )
  }

  if (completeness.skillsCount < 10) {
    compScore -= 20
    penalties.completeness += 20
    addIssue(
      'medium',
      'completeness',
      'You have fewer than 10 proven skills listed',
      `Only ${completeness.skillsCount} skills listed. Recruiters search for candidates by matching skills.`,
      'Add proven tools/skills (20-25 total). Learn JD keywords first, then list them.'
    )
  } else if (completeness.skillsCount < 20) {
    compScore -= 5
    penalties.completeness += 5
    addIssue(
      'low',
      'completeness',
      'You have fewer than 20 proven skills listed',
      `${completeness.skillsCount} skills listed. Strong profiles list 20-25 proven relevant skills.`,
      'Add proven skills you actually use, up to 20-25 total.'
    )
  }

  // ── 4. Resume-LinkedIn Alignment & Consistency (25%) ─────────────────────
  let consistency = 100
  if (crossAnalysis?.hasResumeContext) {
    const penalizedTypes = new Set()
    // Already penalized above: headline defects, zero recommendations, low skills.
    if (headline.isMissing || headline.isTooShort || headline.isTooLong || (targetRole && !headline.targetRoleMatches)) penalizedTypes.add('headline_wasted_opener')
    if (visibility.recommendationsCount === 0) penalizedTypes.add('zero_recommendations')
    if (completeness.skillsCount < 20) penalizedTypes.add('skill_gap')
    for (const disc of crossAnalysis.discrepancies || []) {
      const type = disc.type
      if (penalizedTypes.has(type)) continue
      penalizedTypes.add(type)
      const severity = disc.severity || (['title_drift', 'timeline_drift', 'education_mismatch', 'company_typo_unlinked_logo'].includes(type) ? 'high' : 'medium')
      
      if (type === 'company_typo_unlinked_logo') {
        consistency -= 20
        penalties.consistency += 20
        addIssue(severity, 'consistency', disc.title, disc.diagnosis, disc.recommendation)
      } else if (type === 'title_drift') {
        consistency -= 20
        penalties.consistency += 20
        addIssue(severity, 'consistency', disc.title, disc.diagnosis, disc.recommendation)
      } else if (type === 'timeline_drift' || type === 'date_mismatch') {
        consistency -= 20
        penalties.consistency += 20
        addIssue(severity, 'consistency', disc.title, disc.diagnosis, disc.recommendation)
      } else if (type === 'education_mismatch') {
        consistency -= 15
        penalties.consistency += 15
        addIssue(severity, 'consistency', disc.title, disc.diagnosis, disc.recommendation)
      } else if (type === 'incomplete_education_major') {
        compScore -= 10
        penalties.completeness += 10
        addIssue(severity, 'completeness', disc.title, disc.diagnosis, disc.recommendation)
      } else if (type === 'missing_modern_projects') {
        consistency -= 15
        penalties.consistency += 15
        addIssue(severity, 'consistency', disc.title, disc.diagnosis, disc.recommendation)
      } else if (type === 'headline_wasted_opener') {
        branding -= 15
        penalties.branding += 15
        addIssue(severity, 'branding', disc.title, disc.diagnosis, disc.recommendation)
      } else if (type === 'zero_recommendations') {
        // Only when truly 0 are known; if the visibility penalty above has already
        // applied, the dedupe set will stop this (one defect, one penalty).
        if (visibility.recommendationsKnown !== false && visibility.recommendationsCount === 0) {
          visScore -= 15
          penalties.visibility += 15
          addIssue(severity, 'visibility', disc.title, disc.diagnosis, disc.recommendation)
        }
      } else if (type === 'role_omission') {
        consistency -= 15
        penalties.consistency += 15
        addIssue(severity, 'consistency', disc.title, disc.diagnosis, disc.recommendation)
      } else if (type === 'skill_gap') {
        consistency -= 15
        penalties.consistency += 15
        addIssue(severity, 'consistency', disc.title, disc.diagnosis, disc.recommendation)
      } else {
        consistency -= 10
        penalties.consistency += 10
        addIssue(severity, 'consistency', disc.title, disc.diagnosis, disc.recommendation)
      }
    }

    if (crossAnalysis.droppedImpact?.length > 0) {
      consistency -= 10
      penalties.consistency += 10
      const drop = crossAnalysis.droppedImpact[0]
      addIssue('medium', 'consistency', `Dropped Impact: Missing quantified proof at ${drop.company}`, drop.diagnosis, drop.recommendation)
    }
  }

  // ── 5. Activity & Engagement (15% rebalanced if activitySignals provided) ──
  const effectiveActivity =
    activitySignals ||
    signals?.activitySignals ||
    signals?.activity ||
    (signals?.isGhostProfile !== undefined || signals?.postsAnalyzedCount !== undefined ? signals : null)

  const hasActivitySignals = Boolean(
    effectiveActivity &&
    typeof effectiveActivity === 'object' &&
    effectiveActivity.postsDataAvailable === true &&
    effectiveActivity.status !== 'not_assessed' &&
    effectiveActivity.status !== 'unscraped'
  )

  let activityScore = 100
  if (hasActivitySignals) {
    if (effectiveActivity.isGhostProfile || effectiveActivity.postsAnalyzedCount === 0 || effectiveActivity.recencyTier === 'Dormant') {
      activityScore = 40
      penalties.activity += 60
      addIssue(
        'high',
        'activity',
        'Dormant LinkedIn Activity (Ghost Profile)',
        'Your profile has 0 recent posts in the last 30 days. Inactive feeds limit feed visibility and passive recruiter discovery in technical candidate searches.',
        'Share 1-2 focused technical insights, architectural decisions, or lessons learned per month to signal active domain expertise.',
        'li_act_001'
      )
    } else {
      // Active or semi-active profile evaluation
      const recencyPts =
        effectiveActivity.recencyTier === 'Highly Active' ? 35 :
        effectiveActivity.recencyTier === 'Regular' ? 25 :
        effectiveActivity.recencyTier === 'Occasional' ? 15 : 5

      const substanceScore = n61(effectiveActivity.substance?.substanceScore) ?? 50
      const substancePts = Math.round(substanceScore * 0.35)

      const domainScore = n61(effectiveActivity.domainAlignment?.domainKeywordOverlapScore) ?? 50
      const domainPts = Math.round(domainScore * 0.20)

      const hasNetworking = Boolean(
        effectiveActivity.networking?.hasActiveDiscussions ||
        (n61(effectiveActivity.networking?.outboundCommentsCount) || 0) > 0
      )
      const networkingPts = hasNetworking ? 10 : 0

      activityScore = clamp(recencyPts + substancePts + domainPts + networkingPts, 5, 100)

      if (effectiveActivity.weeklyPostingCadence < 0.3 && effectiveActivity.recencyTier !== 'Highly Active') {
        activityScore = Math.max(25, activityScore - 10)
        penalties.activity += 10
        addIssue(
          'low',
          'activity',
          'Low or Inconsistent Posting Cadence',
          'Your activity cadence is sporadic (less than 1 post per month). Consistent visibility requires a predictable publishing rhythm.',
          'Establish a regular cadence of sharing 1 engineering reflection or project update every 1-2 weeks.',
          'li_act_002'
        )
      }

      if ((n61(effectiveActivity.substance?.fluffIndicatorCount) || 0) >= 2) {
        activityScore = Math.max(25, activityScore - 25)
        penalties.activity += 25
        addIssue(
          'medium',
          'activity',
          'Generic / Low-Substance Content Detected',
          'Multiple posts contain generic platitudes or engagement hooks ("Thoughts?", "Agree?") without engineering substance or concrete project takeaways.',
          'Replace generic motivational quotes with technical breakdowns: explain an architecture bottleneck, a migration trade-off, or a debugging war story.',
          'li_act_003'
        )
      }

      const domainOverlap = n61(effectiveActivity.domainAlignment?.domainKeywordOverlapScore) ?? 100
      if (domainOverlap < 30) {
        activityScore = Math.max(20, activityScore - 25)
        penalties.activity += 25
        addIssue(
          'medium',
          'activity',
          'Posts Lack Target Domain Keywords',
          'Your public posts and comments do not mention your core technical skills or target role technologies. Recruiters scouring your activity feed find no evidence of relevant domain depth.',
          'Anchor future posts in your core stack and target role domains to boost profile relevance in technical recruiter searches.',
          'li_act_004'
        )
      }
    }
  }

  const scores = {
    branding: clamp(branding, 0, 100),
    visibility: clamp(visScore, 0, 100),
    completeness: clamp(compScore, 0, 100),
    alignment: clamp(consistency, 0, 100),
    consistency: clamp(consistency, 0, 100),
    ...(hasActivitySignals ? { activity: clamp(activityScore, 0, 100) } : {}),
  }

  const CATEGORY_META = hasActivitySignals
    ? [
        { key: 'branding', label: 'Branding & Story', weight: 0.25 },
        { key: 'visibility', label: 'Search Visibility & SEO', weight: 0.20 },
        { key: 'completeness', label: 'Profile Completeness', weight: 0.20 },
        { key: 'alignment', label: 'Resume Alignment', weight: 0.20 },
        { key: 'activity', label: 'Activity & Engagement', weight: 0.15 },
      ]
    : [
        { key: 'branding', label: 'Branding & Story', weight: 0.30 },
        { key: 'visibility', label: 'Search Visibility & SEO', weight: 0.25 },
        { key: 'completeness', label: 'Profile Completeness', weight: 0.20 },
        { key: 'alignment', label: 'Resume Alignment', weight: 0.25 },
      ]

  let overall = 0
  for (const m of CATEGORY_META) overall += scores[m.key] * m.weight

  // Cap: worst category + 50. No floor — a floor pushed the score up
  // and hid the defect (cap-floor contradiction).
  const worst = Math.min(...CATEGORY_META.map((m) => scores[m.key]))
  overall = Math.min(overall, worst + 50)

  const categoryScore = round(clamp(overall, 0, 100))
  // The final score/grade is built after sectionAudit (below) — the category
  // score alone showed a weak profile as B when SEO was SEARCH_INVISIBLE
  // and headline/about/featured/skills had failed.

  const grades = {}
  for (const m of CATEGORY_META) {
    const g = gradeFor(scores[m.key])
    grades[m.key] = {
      label: m.label,
      score: scores[m.key],
      grade: g.grade,
      gradeLabel: g.label,
      facts: [
        m.key === 'branding'
          ? (headline.isMissing ? 'Headline missing' : `${headline.wordCount} word headline`)
          : m.key === 'visibility'
          ? `${visibility.connectionsCount ?? 'Unknown'} connections`
          : m.key === 'completeness'
          ? `${completeness.experienceCount} experiences, ${completeness.skillsCount} skills`
          : m.key === 'activity'
          ? (effectiveActivity.isGhostProfile
              ? 'No public posts or comments in last 60-90 days'
              : `${effectiveActivity.postsAnalyzedCount} posts (${effectiveActivity.weeklyPostingCadence} posts/wk, ${effectiveActivity.recencyTier})`)
          : crossAnalysis?.hasResumeContext
          ? `${crossAnalysis.discrepancies?.length || 0} cross-channel discrepancies`
          : 'Resume not provided for cross-comparison',
      ],
    }
  }
  grades.consistency = grades.alignment

  const checks = [
    {
      id: 'li_headline',
      label: 'Search-Optimized Headline',
      status: !headline.isMissing && !headline.isTooShort ? 'pass' : headline.isTooShort ? 'warn' : 'fail',
      detail: headline.text ? `"${headline.text.slice(0, 50)}${headline.text.length > 50 ? '…' : ''}"` : 'Missing headline',
      category: 'branding',
    },
    {
      id: 'li_about',
      label: 'Story-Driven About Section',
      status: !about.isMissing && !about.isThin && about.hasMetrics ? 'pass' : !about.isMissing ? 'warn' : 'fail',
      detail: about.text ? `${about.length} chars${about.hasMetrics ? ', includes numbers' : ', no numbers'}` : 'Missing About section',
      category: 'branding',
    },
    {
      id: 'li_connections',
      label: '500+ Connection Network',
      status: visibility.connectionBracket === '500+' ? 'pass' : visibility.connectionBracket === '200-499' ? 'warn' : 'fail',
      detail: visibility.connectionsCount !== null ? `${visibility.connectionsCount} connections` : 'Connection count unavailable',
      category: 'visibility',
    },
    {
      id: 'li_recommendations',
      label: 'Peer Recommendations',
      status: visibility.recommendationsKnown === false ? 'warn' : visibility.hasRecommendations ? 'pass' : 'fail',
      detail: visibility.recommendationsCount !== null && visibility.recommendationsCount !== undefined ? `${visibility.recommendationsCount} recommendation(s)` : 'Recommendations data unavailable — not assessed',
      category: 'visibility',
    },
    {
      id: 'li_custom_url',
      label: 'Clean Custom Profile URL',
      status: visibility.hasCustomUrl ? 'pass' : 'warn',
      detail: visibility.profileUrl || 'Standard auto-generated URL',
      category: 'visibility',
    },
    {
      id: 'li_experience',
      label: 'Detailed Experience Descriptions',
      status: (n61(completeness.expWithDescription) ?? 0) >= 2 ? 'pass' : (n61(completeness.expWithDescription) ?? 0) >= 1 ? 'warn' : 'fail',
      detail: `${completeness.expWithDescription} of ${completeness.experienceCount} roles have detailed descriptions`,
      category: 'completeness',
    },
    {
      id: 'li_skills',
      label: 'Skills Bank Coverage',
      status: (n61(completeness.skillsCount) ?? 0) >= 20 ? 'pass' : (n61(completeness.skillsCount) ?? 0) >= 10 ? 'warn' : 'fail',
      detail: `${completeness.skillsCount} skills listed on LinkedIn`,
      category: 'completeness',
    },
    {
      id: 'li_title_align',
      label: 'Job Title & Company Alignment',
      status: (crossAnalysis?.discrepancies || []).some((d) => d.type === 'title_drift') ? 'fail' : 'pass',
      detail: crossAnalysis?.hasResumeContext ? 'Cross-checked against resume roles' : 'Resume context unavailable',
      category: 'consistency',
    },
    {
      id: 'li_timeline_align',
      label: 'Employment Timeline Consistency',
      status: (crossAnalysis?.discrepancies || []).some((d) => d.type === 'timeline_drift' || d.type === 'date_mismatch') ? 'fail' : 'pass',
      detail: crossAnalysis?.hasResumeContext ? 'Dates cross-checked against background check criteria' : 'Resume context unavailable',
      category: 'consistency',
    },
    {
      id: 'li_skills_align',
      label: 'Resume Skills Coverage on LinkedIn',
      status: (crossAnalysis?.missingSkills || []).length > 3 ? 'warn' : 'pass',
      detail: `${crossAnalysis?.missingSkills?.length || 0} verified resume skills missing on LinkedIn`,
      category: 'consistency',
    },
    ...(hasActivitySignals
      ? [
          {
            id: 'li_activity',
            label: 'Recent Professional Activity',
            status: scores.activity >= 70 ? 'pass' : scores.activity >= 50 ? 'warn' : 'fail',
            detail: effectiveActivity.isGhostProfile
              ? 'No public posts or comments detected'
              : `${effectiveActivity.postsAnalyzedCount} posts analyzed (${effectiveActivity.recencyTier})`,
            category: 'activity',
          },
        ]
      : []),
  ]

  // ── 6. Shraddha Playbook Section-by-Section /10 Audit ────────────────────
  const hlText = s61(headline.text).trim()
  const hlLength = hlText.length
  const hlWords = hlText ? hlText.split(/\s+/).filter(Boolean) : []
  const hlWordCount = hlWords.length
  const isStudentOrFresher = /(student|intern|aspiring|fresher|graduate|looking for|seeking opportunities)/i.test(hlText)
  const isTitleOnly = hlWordCount <= 3
  const isBuzzwordHeavy = /(passionate|enthusiastic|hard-working|detail-oriented|dynamic|synergy|guru|ninja|motivated)/i.test(hlText)
  const hlHasMetrics = headline.hasMetrics === true || /\d/.test(hlText) // Round80

  let headlineScore10 = 7
  let headlineStatus = 'warn'
  let headlineHurting = null

  if (headline.isMissing || (isTitleOnly && !hlHasMetrics) || isStudentOrFresher || (!headline.targetRoleMatches && hlWordCount <= 4)) {
    headlineScore10 = 1
    headlineStatus = 'fail'
    headlineHurting = 'Your headline only states a generic title, student status, or lacks your target role and proof metrics, causing recruiter search filters to miss you.'
  } else if (hlLength > 220 || (isBuzzwordHeavy && !hlHasMetrics)) {
    headlineScore10 = 6
    headlineStatus = 'warn'
    headlineHurting = `Headline exceeds LinkedIn's 220-character limit (${hlLength} chars) or relies on generic buzzwords. One rule: max 220, target title + proven skills in the first 120 chars.`
  } else if (hlLength >= 35 && hlLength <= 220 && /[|•·/]/.test(hlText) && (headline.targetRoleMatches || headline.hasProfessionalRoleTitle)) {
    headlineScore10 = 10
    headlineStatus = 'pass'
    headlineHurting = null
  } else {
    headlineScore10 = 7
    headlineStatus = 'warn'
    headlineHurting = 'Keep the target title + proven skills within the first 120 characters of the headline (max 220). Add a metric only when you have proof.'
  }

  // About Section /10
  const abText = s61(about.text).trim()
  const abLength = abText.length
  const emojiMatches = abText.match(/(?:[\u2700-\u27bf]|(?:\ud83c[\udde6-\uddff]){2}|[\ud800-\udbff][\udc00-\udfff]|[\u0023-\u0039]\ufe0f?\u20e3|\u3299|\u3297|\u303d|\u3030|\u24c2|\ud83c[\udd70-\udd71]|\ud83c[\udd7e-\udd7f]|\ud83c\udd8e|\ud83c[\udd91-\udd9a]|\ud83c[\udde6-\uddff]|[\ud83d\ud83e][\ud000-\udfff])/g) || []
  const emojiCount = emojiMatches.length
  const abParagraphCount = about.paragraphCount || (abText ? abText.split(/\n\s*\n/).filter((p) => p.trim().length > 0).length : 0)
  const hasLineBreaks = abText.includes('\n')
  const abHasMetrics = about.hasMetrics === true || /\d/.test(abText)
  const hasCta = /(connect|reach out|email|message|expand|collaborate|in touch)/i.test(abText)

  let aboutScore10 = 7
  let aboutStatus = 'warn'
  let aboutHurting = null

  if (about.isMissing || abLength < 150) {
    aboutScore10 = 2
    aboutStatus = 'fail'
    aboutHurting = `About section is ${about.isMissing ? 'empty' : 'too brief (< 150 characters)'} to pass recruiter semantic indexing, leaving your career narrative unranked.`
  } else if (emojiCount > 2 || !abHasMetrics) {
    aboutScore10 = 4
    aboutStatus = 'fail'
    aboutHurting = emojiCount > 2
      ? `About section contains excessive emoji usage (${emojiCount} emojis), which reads as informal or amateur to corporate and executive recruiters.`
      : 'About section lacks quantified outcomes, scale metrics, or measurable proof of impact.'
  } else if (abLength >= 300 && (() => {
    const w = abText.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean)
    return w.length >= 60 && new Set(w).size / w.length < 0.35
  })()) {
    aboutScore10 = 4
    aboutStatus = 'fail'
    aboutHurting = 'The About section repeats keywords too much — it has length but no proof or story. Write real results and work; do not repeat keywords.'
  } else if (isGenericAboutText(abText)) {
    aboutScore10 = 5
    aboutStatus = 'fail'
    aboutHurting = 'The About section is generic filler — too many buzzwords, too little specific proof. One metric claim does not make a generic About real; write project/tool/result.'
  } else if (abLength >= 180 && outcomeMetricCount(abText) >= 2 && abLength < 600) {
    // A concise proof-dense About will not fall only on length
    aboutScore10 = 9
    aboutStatus = 'pass'
    aboutHurting = 'The About section is concise and proof-dense. Add one project story to deepen it if you like.'
  } else if (abParagraphCount <= 1 || !hasLineBreaks) {
    aboutScore10 = 6
    aboutStatus = 'warn'
    aboutHurting = 'About section is formatted as an unbroken dense wall of text lacking skimmable paragraph breaks.'
  } else if (abLength >= 300 && (() => {
    const w = abText.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean)
    return w.length >= 60 && new Set(w).size / w.length < 0.35
  })()) {
    aboutScore10 = 4
    aboutStatus = 'fail'
    aboutHurting = 'The About section repeats keywords too much — it has length but no proof or story. Write real results and work; do not repeat keywords.'
  } else if (abLength >= 1400 && abLength <= 1800 && abHasMetrics && emojiCount <= 2) {
    aboutScore10 = 10
    aboutStatus = 'pass'
    aboutHurting = null
  } else {
    aboutScore10 = 8
    aboutStatus = 'pass'
    aboutHurting = 'Keep the About section proof-first: 1400-1800 characters target, 2600 hard cap. Strongest proven result in the first line.'
  }

  // Featured Section /10 — whether an item has a real file/link/media or only a
  // title also counts. Title-only featured is not proof.
  const featuredItems = Array.isArray(signals?.featured?.items) ? signals.featured.items : []
  const featuredMedia = featuredMediaSummary({
    url: signals?.featured?.profileUrl || visibility.profileUrl || '',
    featured: featuredItems,
    featuredCount: n61(signals?.featured?.count) ?? n61(signals?.completeness?.featuredCount) ?? n61(completeness?.featuredCount) ?? (Array.isArray(featuredItems) ? featuredItems.length : 0),
  })
  const featuredCount = featuredMedia.count

  let featuredScore10 = 0
  let featuredStatus = 'fail'
  let featuredHurting = null

  if (completeness.featuredKnown === false && featuredCount === 0) {
    // Unknown != known empty (RERATE2 rule, in the section audit too):
    // if the featured field did not come in the scrape at all, counting a 0/10 fail
    // dropped an excellent profile without proof. Not assessed,
    // outside sectionScore (null, like activity).
    featuredScore10 = null
    featuredStatus = 'not_assessed'
    featuredHurting = 'Featured data did not come through in the scrape — it was not assessed, and not treated as empty.'
  } else if (featuredCount === 0) {
    featuredScore10 = 0
    featuredStatus = 'fail'
    featuredHurting = 'Your Featured section is empty. Recruiters cannot see visual social proof, project case studies, or architectural demos of your work.'
  } else if (!featuredMedia.mediaAssessed) {
    featuredScore10 = 6
    featuredStatus = 'warn'
    featuredHurting = `Featured has ${featuredCount} item(s), but file/link/media data is not available — whether there is media or only a title was not assessed.`
  } else if (featuredMedia.withMedia === 0 && featuredMedia.titleOnly > 0) {
    // A title-only item: media may simply not have come in the scrape — this is
    // not proof of proof-absent. Warn + partial credit, not fail.
    featuredScore10 = featuredCount >= 2 ? 6 : 5
    featuredStatus = 'warn'
    featuredHurting = 'Featured item(s) exist but no file/link/media data came through. Pin a real case study, live demo or document link so the proof shows.'
  } else if (featuredMedia.withMedia === 0) {
    featuredScore10 = featuredCount >= 2 ? 4 : 3
    featuredStatus = 'fail'
    featuredHurting = 'Featured item(s) only have a profile/homepage link, no real file/link/media. Pin a case study, live demo or document — a profile link is not proof.'
  } else if (featuredMedia.withMedia === 1) {
    featuredScore10 = 8
    featuredStatus = 'warn'
    featuredHurting = 'Only 1 Featured item has a file/link/media. Pin one more real case study/demo link.'
  } else {
    featuredScore10 = 10
    featuredStatus = 'pass'
    featuredHurting = null
  }

  // Skills Bank /10
  const skillsCount = n61(completeness.skillsCount) ?? n61(signals?.completeness?.skillsCount) ?? 0
  let skillsScore10 = 6
  let skillsStatus = 'warn'
  let skillsHurting = null

  if (skillsCount < 10) {
    skillsScore10 = skillsCount < 5 ? 2 : 4
    skillsStatus = 'fail'
    skillsHurting = `Only ${skillsCount} proven skills listed. 20-25 proven skills is the right range for recruiter search.`
  } else if (skillsCount < 20) {
    skillsScore10 = 8
    skillsStatus = 'pass'
    skillsHurting = `${skillsCount} skills listed. Take proven skills to 20-25; first learn the JD missing keywords, then write them.`
  } else {
    skillsScore10 = 10
    skillsStatus = 'pass'
    skillsHurting = null
  }

  // Activity & Networking /10
  const connCount = typeof visibility.connectionsCount === 'string' && /\d/.test(visibility.connectionsCount)
    ? parseInt(visibility.connectionsCount.replace(/\D/g, '') || '0', 10)
    : n61(visibility.connectionsCount)
  const isConnUnder500 = visibility.connectionBracket === '<200' || visibility.connectionBracket === '200-500' || visibility.connectionBracket === '200-499' || (connCount !== null && connCount < 500)
  const isGhost = effectiveActivity?.isGhostProfile === true || (effectiveActivity?.postsAnalyzedCount === 0 && hasActivitySignals)
  const isDormant = isGhost || (effectiveActivity?.recencyTier === 'Dormant')
  const cadence = n61(effectiveActivity?.weeklyPostingCadence) ?? 0
  const commentCount = n61(effectiveActivity?.networking?.outboundCommentsCount) ?? 0
  const hasGenericComments = Boolean((n61(effectiveActivity?.networking?.genericCommentsCount) ?? 0) > 0)

  let activityScore10 = 7
  let activityStatus = 'warn'
  let activityHurting = null

  if (!hasActivitySignals) {
    activityScore10 = null
    activityStatus = 'not_assessed'
    activityHurting = 'Posts data is not available — activity was not assessed. No ghost/dormant claim is made without posts data.'
  } else if (isDormant) {
    activityScore10 = 2
    activityStatus = 'fail'
    activityHurting = 'No recent posts were found in the scraped posts data — feed visibility is limited.'
  } else if (isConnUnder500) {
    activityScore10 = 4
    activityStatus = 'fail'
    activityHurting = `Connection network is below the 500+ recruiter benchmark (${connCount ? `${connCount} connections` : 'under 500'}). This severely limits 2nd and 3rd-degree search reach.`
  } else if (cadence < 0.3 || (hasActivitySignals && commentCount === 0)) {
    activityScore10 = 6
    activityStatus = 'warn'
    activityHurting = 'Posting cadence is sporadic (< 1 post per month) or lacking substantive technical discussions in your industry.'
  } else if (hasGenericComments) {
    activityScore10 = 6
    activityStatus = 'warn'
    activityHurting = 'Comments lack substantive technical discussion (generic congratulations/interest), failing to build algorithmic domain authority.'
  } else {
    activityScore10 = 10
    activityStatus = 'pass'
    activityHurting = null
  }

  const sectionAudit = {
    headline: {
      score10: headlineScore10,
      status: headlineStatus,
      label: 'Headline',
      hurtingReason: headlineHurting,
    },
    about: {
      score10: aboutScore10,
      status: aboutStatus,
      label: 'About Section',
      hurtingReason: aboutHurting,
    },
    featured: {
      score10: featuredScore10,
      status: featuredStatus,
      label: 'Featured Section',
      hurtingReason: featuredHurting,
    },
    skills: {
      score10: skillsScore10,
      status: skillsStatus,
      label: 'Skills Bank',
      hurtingReason: skillsHurting,
    },
    activityAndNetworking: {
      score10: activityScore10,
      status: activityStatus,
      label: 'Activity & Networking',
      hurtingReason: activityHurting,
    },
  }

  // ── Final one score (Aditya design): search-visibility is the first gate,
  // polish is right, the fault is only falsehood. Inside, two parts are built —
  // searchScore (60%, full credit for polish) and trustScore (40%,
  // proof/truth) — but the candidate sees only ONE final score + a one-line reason
  // (scoreReason); the parts are only in scoreBasis (admin/debug).
  // Being generic/template does not cap an A; it is counted in the trust part.
  // The cap is only on falsehood (invented title, date
  // mismatch, current-job claim, inflated skills without proof), so that
  // a polished false profile does not go ahead of one with real proof, and
  // an honest polished profile gets the full benefit of polish.
  const assessedSections = Object.values(sectionAudit)
    .filter((x) => typeof x.score10 === 'number')
  const sectionScore = assessedSections.length
    ? round((assessedSections.reduce((a, x) => a + x.score10, 0) / assessedSections.length) * 10)
    : null
  const seoRaw = signals?.recruiterSeo?.seoScore ?? signals?.seoScore ?? null
  const seoScore = typeof seoRaw === 'number' && Number.isFinite(seoRaw)
    ? clamp(Math.round(seoRaw * 10) / 10, 0, 100) : null
  const failedSections = assessedSections.filter((x) => x.status === 'fail').length
  const searchScore = seoScore !== null ? seoScore
    : round(clamp(0.5 * scores.visibility + 0.3 * scores.branding +
        0.2 * (sectionScore ?? categoryScore), 0, 100))

  const coreGaps = []
  // Featured title-only (media data did not come) is not a core gap;
  // an empty featured or only a profile/homepage link is a core gap.
  if (completeness.featuredKnown !== false && (featuredMedia.count === 0 ||
      (featuredMedia.withMedia === 0 && featuredMedia.titleOnly === 0))) {
    coreGaps.push('no featured proof')
  }
  if (skillsCount < 6) coreGaps.push('thin skills bank')
  if (visibility.recommendationsKnown !== false && visibility.recommendationsCount === 0) coreGaps.push('recommendations 0')
  if (connCount !== null && connCount < 200) coreGaps.push('connections under 200')
  if (!completeness.hasEducation && !((n61(completeness.educationCount) ?? 0) > 0)) coreGaps.push('education empty')
  if (completeness.projectsKnown !== false && completeness.projectsCount === 0) coreGaps.push('projects empty')
  if (!completeness.hasExperiences) coreGaps.push('experience empty')
  // RERATE2: timeline_drift from role omission is completeness, not a
  // lie. Only an explicit date_mismatch discrepancy is a date fault.
  const datesMismatch = (crossAnalysis?.discrepancies || [])
    .some((d) => d.type === 'date_mismatch')
  if (datesMismatch) coreGaps.push('dates mismatch')
  const minorGaps = []
  if (completeness.certificationsKnown !== false && completeness.certificationsCount === 0) minorGaps.push('certifications empty')
  if (completeness.hasContactEmail === false) minorGaps.push('contact email not visible')
  if (completeness.hasBanner === false) minorGaps.push('banner empty')
  const qualityGaps = Array.isArray(signals?.qualityGaps) ? signals.qualityGaps : []

  // Trust part: proof/truth deduction. Generic/template quality gaps,
  // core proof shortage, section fails and resume-alignment differences are here —
  // the search part has already got full credit for polish.
  const trustDeductions = []
  let trust = 100
  const deduct = (points, reason) => {
    if (points <= 0) return
    trust -= points
    trustDeductions.push(`${reason}: -${points}`)
  }
  // Quality gaps: the first gap is the heaviest, the rest diminishing (11+8+8…)
  // — a flat 11 on every gap made a template number.
  deduct(qualityGaps.length ? Math.min(40, 11 + (qualityGaps.length - 1) * 8) : 0,
    qualityGaps.length ? `generic/template substance (${qualityGaps.join(', ')})` : '')
  // Anti-double-count calibration (critic: excellent-thin honest
  // profile avg 64 C-band): the shortage in featured/skills/recommendations/
  // connections/projects has already been cut in the search part
  // (SEO points were not given) — cutting the same shortage again in full in trust
  // pushed an honest complete profile into C.
  // Trust is now about proof/truth: a small deduction on completeness gaps,
  // full on dates/experience (tied to truth). The skills deduction is
  // proportional to the shortfall.
  const CORE_DEDUCT = {
    'no featured proof': 2.5,
    'thin skills bank': Math.min(4, Math.max(0.5, (6 - skillsCount) * 0.7)),
    'recommendations 0': 1.5,
    'connections under 200': 1, 'education empty': 3, 'projects empty': 2,
    'experience empty': 8, 'dates mismatch': 12,
  }
  for (const gap of coreGaps) deduct(CORE_DEDUCT[gap] || 4, gap)
  deduct(minorGaps.length, minorGaps.length ? `small gaps (${minorGaps.join(', ')})` : '')
  deduct(Math.min(8, failedSections * 2),
    failedSections ? `${failedSections} section(s) fail (headline/about/featured/skills)` : '')
  // The alignment deduction is only on a real mismatch (title/date/company/
  // omission), not on advisory discrepancies (skill gap, dropped impact,
  // vendor/client framing, headline opener) — that is polish/
  // guidance, not a trust falsehood.
  const SERIOUS_ALIGN = new Set(['title_drift', 'date_mismatch',
    'company_typo_unlinked_logo', 'education_mismatch'])
  const seriousAlign = (crossAnalysis?.discrepancies || [])
    .filter((d) => SERIOUS_ALIGN.has(d.type)).length
  deduct(Math.min(10, seriousAlign * 3),
    seriousAlign ? 'resume-LinkedIn alignment difference' : '')
  const trustScore = Math.round(clamp(trust, 0, 100) * 10) / 10

  let blended = Math.round((0.6 * searchScore + 0.4 * trustScore) * 10) / 10
  const capsApplied = []
  // Falsehood calibration: the cap alone was not enough — a polished liar at cap 69
  // came equal to/above an honest strong profile. Now every
  // falsehood type also cuts points by severity, so that
  // a false profile always stays below its own honest form (same polish, without the falsehood).
  // The cap is a ceiling, not a floor — a heavily
  // flawed score changes with the raw profile; it does not become a fixed template
  // number.
  const truthIssues = Array.isArray(signals?.truthIssues) ? signals.truthIssues : []
  // Falsehood only from real truthIssues. A dates mismatch without a truth issue is
  // alignment guidance, not "fix the falsehood" (slight 5/30 bug).
  const lieTypes = [...new Set(truthIssues.map((x) => x?.type).filter(Boolean))]
  const LIE_PENALTY = { fake_employer: 14, current_job_claim: 12,
    invented_title: 10, invented_certification: 8, date_mismatch: 8,
    title_mismatch: 6, inflated_skills: 6 }
  let liePenalty = 0
  const seenLie = new Set()
  for (const issue of truthIssues) {
    const t = issue?.type
    if (!t || !(t in LIE_PENALTY)) continue
    if (seenLie.has(t)) {
      // A repeat falsehood also counts (a second invented title/cert is a separate
      // claim) — earlier, with dedupe, two different bad profiles stopped at the same
      // template number.
      liePenalty += t === 'invented_certification' ? 3 : 2
      continue
    }
    seenLie.add(t)
    const base = LIE_PENALTY[t]
    liePenalty += issue.severity === 'medium' ? Math.ceil(base / 2) : base
  }
  liePenalty = Math.min(40, liePenalty)
  // On a low raw score the penalty scales (no double-count), but
  // it always stays >0 — certainly below the honest equivalent.
  const scaledPenalty = liePenalty
    ? Math.max(3, round(liePenalty * clamp(blended / 75, 0.55, 1))) : 0
  const severeTypes = truthIssues.filter((x) =>
    ['fake_employer', 'current_job_claim'].includes(x?.type) ||
    (x?.type === 'invented_title' && x?.severity !== 'medium'))
    .map((x) => x.type)
  const severeCount = new Set(severeTypes).size
  // RERATE2: heavy liars scored same as honest slight (45.7 vs 45.8).
  const lieCap = severeCount >= 2 || lieTypes.length >= 3 ? 44
    : severeCount === 1 || lieTypes.length >= 2 ? 54
    : lieTypes.length === 1 ? 64 : null
  if (lieTypes.length) {
    const before = blended
    blended = Math.min(lieCap, blended - scaledPenalty)
    capsApplied.push(`The profile has falsehood/mismatch (${lieTypes.join(', ')}) — the benefit of polish will come only when this is fixed. Cutting ${scaledPenalty} points from score ${before}, it was not kept above ${gradeFor(lieCap).grade} (${gradeFor(lieCap).label}).`)
  }
  // Top-end compression (critic: EXC 94-97 perhaps too high): above 90,
  // every point counts 0.6 — excellent stays in the A-band
  // but an inflated number like 97 is not made; the 85-90 band is untouched
  // so the A calibration of concise-proof excellent does not break.
  if (blended > 90) blended = 90 + (blended - 90) * 0.6
  const score = round(clamp(blended, 0, 100))
  const { grade, label } = gradeFor(score)
  // Distinct, specific reason (was 2 texts across 90 users): score +
  // the real lie types or top known gaps, by name.
  // Internal gap keys are simple English (scoreBasis/admin); candidate-facing
  // scoreReason renders clean English labels only. A polished profile
  // is good — only false claims are a fault, never the polish itself.
  const GAP_LABEL = {
    'no featured proof': 'no featured proof of work',
    'thin skills bank': 'a thin skills bank',
    'recommendations 0': 'no recommendations',
    'connections under 200': 'fewer than 200 connections',
    'education empty': 'an empty education section',
    'projects empty': 'an empty projects section',
    'experience empty': 'an empty experience section',
    'dates mismatch': 'dates that do not match the resume',
    'certifications empty': 'no certifications listed',
    'contact email not visible': 'no visible contact email',
    'banner empty': 'no banner image',
  }
  const topGaps = [...coreGaps, ...minorGaps].slice(0, 2)
    .map((g) => GAP_LABEL[g] || g)
  const scoreReason = truthIssues.length
    ? `Score ${score}: a polished profile is good and helps recruiters find you, but ${truthIssues.length} claim(s) (${lieTypes.join(', ')}) do not match your resume — fix those false or mismatched claims, and keep the polish.`
    : score >= 85
      ? `Score ${score}: your profile shows up well in recruiter search and the proof behind it is strong${topGaps.length ? `; only small fixes remain: ${topGaps.join(' and ')}` : ''}.`
      : searchScore < 60
        ? `Score ${score}: your profile is hard to find in recruiter search${topGaps.length ? ` — fix ${topGaps.join(' and ')} first` : ' — add your target title to the headline and strengthen the skills bank'}.`
        : trustScore < 70
          ? `Score ${score}: your profile will be found, and a polished profile is a good thing — what is missing is specific proof${qualityGaps.length ? ` (${qualityGaps[0]})` : ''}. Add real results and evidence.`
          : `Score ${score}: your profile looks good${topGaps.length ? `; fixing ${topGaps.join(' and ')} would raise the score further` : '; deeper proof would raise the score further'}.`
  const scoreBasis = {
    // Admin/debug only — never used in the candidate render.
    // The candidate sees only one final score + scoreReason + truthIssues.
    visibility: 'admin_debug', candidateRender: false,
    searchScore, trustScore, categoryScore, seoScore, sectionScore, failedSections,
    coreGaps, minorGaps, qualityGaps, trustDeductions, lieTypes,
    liePenalty: scaledPenalty, lieCap,
    weights: { search: 0.6, trust: 0.4 },
    capsApplied,
    note: 'Inner parts (admin/debug): final score = search-visibility 60% (full credit for polish) + proof/trust 40% (generic/template is counted here); the cap is only on falsehood/mismatch. The candidate sees only one final score + scoreReason.',
  }

  return {
    score,
    grade,
    gradeLabel: label,
    scoreBasis,
    scoreReason,
    grades,
    sectionAudit,
    checks,
    issues,
    categoryWeights: Object.fromEntries(CATEGORY_META.map((m) => [m.key, m.weight])),
    weights: Object.fromEntries(CATEGORY_META.map((m) => [m.key, m.weight])),
    summary: {
      fix: issues.filter((i) => i.severity === 'high' || i.severity === 'medium').length,
      warn: issues.filter((i) => i.severity === 'low').length,
      pass: checks.filter((c) => c.status === 'pass').length,
      checksTotal: checks.length,
    },
  }
}

export default { computeLinkedInScorecard }
