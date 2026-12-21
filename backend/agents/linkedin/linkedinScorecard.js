/**
 * LinkedIn Scorecard Engine — 100-Point Recruiter Rubric
 *
 * Evaluates LinkedIn profile across 4 weighted categories:
 * 1. Branding & Story (30%)
 * 2. Search Visibility & SEO (25%)
 * 3. Profile Completeness (20%)
 * 4. Resume-LinkedIn Alignment & Consistency (25%)
 *
 * Contract shape is 100% backward-compatible with ResumeScoreCard & LinkedInDeepDiagnosis.
 */

const GRADE_BANDS = [
  { min: 85, grade: 'A', label: 'Excellent' },
  { min: 70, grade: 'B', label: 'Good' },
  { min: 55, grade: 'C', label: 'Needs Work' },
  { min: 40, grade: 'D', label: 'Weak' },
  { min: 0, grade: 'F', label: 'Critical' },
]

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const gradeFor = (score) => GRADE_BANDS.find((b) => score >= b.min) || GRADE_BANDS[GRADE_BANDS.length - 1]
const round = (v) => Math.round(v)

export function computeLinkedInScorecard(signals = {}, crossAnalysis = null, targetRole = '', activitySignals = null) {
  const headline = signals?.headline || {}
  const about = signals?.about || {}
  const visibility = signals?.visibility || {}
  const completeness = signals?.completeness || {}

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
      'Add proven tools/skills (20-25 total). JD keywords pehle seekho, phir likho.'
    )
  } else if (completeness.skillsCount < 20) {
    compScore -= 10
    penalties.completeness += 10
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
      } else if (type === 'timeline_drift') {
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
        // Sirf tab jab sach mein 0 known hon; visibility penalty upar already
        // lag chuka ho to dedupe set ise rok dega (ek defect, ek penalty).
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

      const substanceScore = Number(effectiveActivity.substance?.substanceScore ?? 50)
      const substancePts = Math.round(substanceScore * 0.35)

      const domainScore = Number(effectiveActivity.domainAlignment?.domainKeywordOverlapScore ?? 50)
      const domainPts = Math.round(domainScore * 0.20)

      const hasNetworking = Boolean(
        effectiveActivity.networking?.hasActiveDiscussions ||
        (effectiveActivity.networking?.outboundCommentsCount || 0) > 0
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

      if ((effectiveActivity.substance?.fluffIndicatorCount || 0) >= 2) {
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

      const domainOverlap = effectiveActivity.domainAlignment?.domainKeywordOverlapScore ?? 100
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

  // Cap: worst category + 50. Koi floor nahi — floor score ko upar
  // dhakel kar defect chhupa deta tha (cap-floor contradiction).
  const worst = Math.min(...CATEGORY_META.map((m) => scores[m.key]))
  overall = Math.min(overall, worst + 50)

  const score = round(clamp(overall, 0, 100))
  const { grade, label } = gradeFor(score)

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
      status: completeness.expWithDescription >= 2 ? 'pass' : completeness.expWithDescription >= 1 ? 'warn' : 'fail',
      detail: `${completeness.expWithDescription} of ${completeness.experienceCount} roles have detailed descriptions`,
      category: 'completeness',
    },
    {
      id: 'li_skills',
      label: 'Skills Bank Coverage',
      status: completeness.skillsCount >= 20 ? 'pass' : completeness.skillsCount >= 10 ? 'warn' : 'fail',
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
      status: (crossAnalysis?.discrepancies || []).some((d) => d.type === 'timeline_drift') ? 'fail' : 'pass',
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
  const hlText = String(headline.text || '').trim()
  const hlLength = hlText.length
  const hlWords = hlText ? hlText.split(/\s+/).filter(Boolean) : []
  const hlWordCount = hlWords.length
  const isStudentOrFresher = /(student|intern|aspiring|fresher|graduate|looking for|seeking opportunities)/i.test(hlText)
  const isTitleOnly = hlWordCount <= 3
  const isBuzzwordHeavy = /(passionate|enthusiastic|hard-working|detail-oriented|dynamic|synergy|guru|ninja|motivated)/i.test(hlText)
  const hlHasMetrics = Boolean(headline.hasMetrics || /\d/.test(hlText))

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
    headlineHurting = `Headline exceeds LinkedIn's 220-character limit (${hlLength} chars) or relies on generic buzzwords. Ek rule: max 220, pehle 120 chars mein target title + proven skills.`
  } else if (hlLength >= 60 && hlLength <= 220 && (headline.targetRoleMatches || headline.hasProfessionalRoleTitle)) {
    headlineScore10 = 10
    headlineStatus = 'pass'
    headlineHurting = null
  } else {
    headlineScore10 = 7
    headlineStatus = 'warn'
    headlineHurting = 'Headline mein pehle 120 chars ke andar target title + proven skills rakho (max 220). Metric sirf tab jab proof ho.'
  }

  // About Section /10
  const abText = String(about.text || '').trim()
  const abLength = abText.length
  const emojiMatches = abText.match(/(?:[\u2700-\u27bf]|(?:\ud83c[\udde6-\uddff]){2}|[\ud800-\udbff][\udc00-\udfff]|[\u0023-\u0039]\ufe0f?\u20e3|\u3299|\u3297|\u303d|\u3030|\u24c2|\ud83c[\udd70-\udd71]|\ud83c[\udd7e-\udd7f]|\ud83c\udd8e|\ud83c[\udd91-\udd9a]|\ud83c[\udde6-\uddff]|[\ud83d\ud83e][\ud000-\udfff])/g) || []
  const emojiCount = emojiMatches.length
  const abParagraphCount = about.paragraphCount || (abText ? abText.split(/\n\s*\n/).filter((p) => p.trim().length > 0).length : 0)
  const hasLineBreaks = abText.includes('\n')
  const abHasMetrics = Boolean(about.hasMetrics || /\d/.test(abText))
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
  } else if (abParagraphCount <= 1 || !hasLineBreaks) {
    aboutScore10 = 6
    aboutStatus = 'warn'
    aboutHurting = 'About section is formatted as an unbroken dense wall of text lacking skimmable paragraph breaks.'
  } else if (abLength >= 1400 && abLength <= 1800 && abHasMetrics && emojiCount <= 2) {
    aboutScore10 = 10
    aboutStatus = 'pass'
    aboutHurting = null
  } else {
    aboutScore10 = 8
    aboutStatus = 'pass'
    aboutHurting = 'About proof-first rakho: 1400-1800 chars target, 2600 hard cap. Pehli line mein strongest proven result.'
  }

  // Featured Section /10
  const featuredCount = Number(
    signals?.featured?.count ??
    signals?.completeness?.featuredCount ??
    completeness?.featuredCount ??
    (signals?.featured?.items?.length || 0)
  )

  let featuredScore10 = 0
  let featuredStatus = 'fail'
  let featuredHurting = null

  if (featuredCount === 0) {
    featuredScore10 = 0
    featuredStatus = 'fail'
    featuredHurting = 'Your Featured section is empty. Recruiters cannot see visual social proof, project case studies, or architectural demos of your work.'
  } else if (featuredCount === 1) {
    featuredScore10 = 6
    featuredStatus = 'warn'
    featuredHurting = 'Featured section has only 1 item or lacks rich visual thumbnails, project case studies, or live interactive demonstrations.'
  } else {
    featuredScore10 = 10
    featuredStatus = 'pass'
    featuredHurting = null
  }

  // Skills Bank /10
  const skillsCount = Number(completeness.skillsCount || signals?.completeness?.skillsCount || 0)
  let skillsScore10 = 6
  let skillsStatus = 'warn'
  let skillsHurting = null

  if (skillsCount < 10) {
    skillsScore10 = skillsCount < 5 ? 2 : 4
    skillsStatus = 'fail'
    skillsHurting = `Only ${skillsCount} proven skills listed. 20-25 proven skills recruiter search ke liye sahi range hai.`
  } else if (skillsCount < 20) {
    skillsScore10 = 7
    skillsStatus = 'warn'
    skillsHurting = `${skillsCount} skills listed. Proven skills 20-25 tak le jao; JD missing keywords pehle seekho, phir likho.`
  } else {
    skillsScore10 = 10
    skillsStatus = 'pass'
    skillsHurting = null
  }

  // Activity & Networking /10
  const connCount = visibility.connectionsCount !== null && visibility.connectionsCount !== undefined
    ? (typeof visibility.connectionsCount === 'number' ? visibility.connectionsCount : parseInt(String(visibility.connectionsCount).replace(/\D/g, '') || '0', 10))
    : null
  const isConnUnder500 = visibility.connectionBracket === '<200' || visibility.connectionBracket === '200-500' || visibility.connectionBracket === '200-499' || (connCount !== null && connCount < 500)
  const isGhost = Boolean(effectiveActivity?.isGhostProfile || (effectiveActivity?.postsAnalyzedCount === 0 && hasActivitySignals))
  const isDormant = isGhost || (effectiveActivity?.recencyTier === 'Dormant')
  const cadence = Number(effectiveActivity?.weeklyPostingCadence ?? 0)
  const commentCount = Number(effectiveActivity?.networking?.outboundCommentsCount ?? 0)
  const hasGenericComments = Boolean(effectiveActivity?.networking?.genericCommentsCount > 0)

  let activityScore10 = 7
  let activityStatus = 'warn'
  let activityHurting = null

  if (!hasActivitySignals) {
    activityScore10 = null
    activityStatus = 'not_assessed'
    activityHurting = 'Posts data available nahi — activity assess nahi ki gayi. Ghost/dormant claim bina posts data ke nahi banaya jata.'
  } else if (isDormant) {
    activityScore10 = 2
    activityStatus = 'fail'
    activityHurting = 'Scraped posts data ke hisaab se recent posts nahi mile — feed visibility limited hai.'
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

  return {
    score,
    grade,
    gradeLabel: label,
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
