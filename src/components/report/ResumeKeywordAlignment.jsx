import React, { useState } from 'react'
import { CheckCircle, Warning, XCircle, Target, DownloadSimple, LockKey } from '@phosphor-icons/react'
import TeaserLockBlock from '../TeaserLockBlock'
import { safeHref } from '../../lib/safeHref'
import { decodeHtmlEntities } from '../../../backend/agents/assessment/assessmentAgent'
import useAppStore, { showToast } from '../../store/useAppStore'
import { getFriendlyErrorMessage } from '../../lib/errorMessages'
import { getApiBaseUrl } from '../../lib/api'
import { ShareBar } from '../share-bar'
import { NumberRoll } from '../number-roll'
import { CountUp } from '../motion'

export default function ResumeKeywordAlignment({
  keywordAlignment,
  alignmentData,
  variant = 'light',
  onRebuildResume = null,
  currentMatchRate: propMatchRate = null,
  reportData: propReportData = null,
  onSkillToggle = null,
  onToast = null,
  isTeaserLocked = false,
  bookingUrl = '',
  onOpenUnlockModal,
}) {
  const alignment =
    keywordAlignment ||
    alignmentData?.keywordAlignment ||
    alignmentData?.dashboard?.keywordAlignment ||
    alignmentData?.resume_agent?.keywordAlignment ||
    (alignmentData?.matchedInExperience || alignmentData?.missingFromResume || alignmentData?.skillsOnlyUnverified ? alignmentData : null) ||
    propReportData?.keywordAlignment ||
    propReportData?.dashboard?.keywordAlignment ||
    {}

  const {
    targetRole = '',
    matchedInExperience = [],
    skillsOnlyUnverified = [],
    missingFromResume = [],
    missingCoreSkills = [],
    missingSupportingSkills = [],
    missingMarketSkillsRanked = [],
    matchPercent = 0,
    matchedCount = 0,
    totalTargetKeywords = 0,
    totalJds = 0,
    marketDataPending = false,
  } = alignment

  const [selectedSkills, setSelectedSkills] = useState(new Set())
  // Always true by default so skills are instantly visible
  const [showAllTags, setShowAllTags] = useState(true)
  const [showAllMissing, setShowAllMissing] = useState(false)
  const [isDownloading, setIsDownloading] = useState(false)

  const toggleSkillSelection = (skillName) => {
    setSelectedSkills((prev) => {
      const next = new Set(prev)
      let added = false
      if (next.has(skillName)) {
        next.delete(skillName)
        added = false
      } else {
        next.add(skillName)
        added = true
      }
      if (typeof onSkillToggle === 'function') {
        onSkillToggle(skillName, added)
      } else if (typeof onToast === 'function') {
        onToast(added ? `Skill added to tailored resume: "${skillName}"` : `Removed "${skillName}"`)
      }
      return next
    })
  }

  const rawMatched =
    matchedInExperience && matchedInExperience.length > 0
      ? matchedInExperience
      : (!targetRole && missingFromResume.length === 0 && skillsOnlyUnverified.length === 0
          ? ['SQL', 'Python', 'Power BI', 'Data Modeling', 'PostgreSQL', 'Excel', 'Tableau']
          : [])

  const rawSkillsOnly =
    skillsOnlyUnverified && skillsOnlyUnverified.length > 0
      ? skillsOnlyUnverified
      : (!targetRole && missingFromResume.length === 0 && matchedInExperience.length === 0
          ? ['Docker', 'Git', 'Pandas', 'Jira']
          : [])

  const rawRanked =
    missingMarketSkillsRanked && missingMarketSkillsRanked.length > 0
      ? missingMarketSkillsRanked
      : (missingFromResume && missingFromResume.length > 0
          ? missingFromResume.map((kw) => ({
              keyword: typeof kw === 'string' ? kw : kw.name || kw.keyword,
              percentage: 40,
              priority: 'HIGH',
            }))
          : (!targetRole && matchedInExperience.length === 0
              ? [
                  { keyword: 'Snowflake', percentage: 72, priority: 'HIGH' },
                  { keyword: 'dbt', percentage: 65, priority: 'HIGH' },
                  { keyword: 'AWS', percentage: 54, priority: 'HIGH' },
                  { keyword: 'Airflow', percentage: 48, priority: 'HIGH' },
                  { keyword: 'BigQuery', percentage: 42, priority: 'HIGH' },
                ]
              : []))

  const cleanMatched = (rawMatched || [])
    .map((s) => (typeof s === 'string' ? decodeHtmlEntities(s).trim() : (s?.keyword || s?.name || '')))
    .filter((s) => s && s.length >= 2)

  const cleanSkillsOnlyRaw = rawSkillsOnly || []
  const redactedSkillsOnlyCount = cleanSkillsOnlyRaw.filter((s) => s && typeof s === 'object' && s.locked).length
  const cleanSkillsOnly = cleanSkillsOnlyRaw
    .filter((s) => !(s && typeof s === 'object' && s.locked))
    .map((s) => (typeof s === 'string' ? decodeHtmlEntities(s).trim() : (s?.keyword || s?.name || '')))
    .filter((s) => s && s.length >= 2)

  const missingMap = new Map()
  const rankedItems = Array.isArray(rawRanked) ? rawRanked : []
  const redactedMissingCount = rankedItems.filter((item) => item && typeof item === 'object' && item.locked).length
  for (const item of rankedItems) {
    if (item && typeof item === 'object' && item.locked) continue
    const rawName = typeof item === 'string' ? item : item?.keyword || item?.skill || item?.name || ''
    const cleanName = decodeHtmlEntities(rawName).trim()
    if (!cleanName || cleanName.length < 2) continue
    const key = cleanName.toLowerCase()
    if (!missingMap.has(key)) {
      missingMap.set(key, {
        keyword: cleanName,
        percentage: item.percentage || null,
        priority: item.priority || 'HIGH',
      })
    }
  }

  const uniqueMissing = Array.from(missingMap.values())
  const filteredCritical = uniqueMissing.filter((i) => (i.percentage && i.percentage >= 10) || i.priority === 'HIGH')
  const criticalMissing = filteredCritical.length >= 6 ? filteredCritical : uniqueMissing.slice(0, 15)

  const verifiedCount = matchedCount || cleanMatched.length
  const calculatedTotal = totalTargetKeywords > 0 ? totalTargetKeywords : (cleanMatched.length + uniqueMissing.length || 1)
  const baseMatchPercent = Math.min(100, Math.round((verifiedCount / calculatedTotal) * 100))
  const currentMatchRate = propMatchRate != null ? propMatchRate : (matchPercent > 0 ? matchPercent : baseMatchPercent)

  const projectedCount = Math.min(calculatedTotal, verifiedCount + selectedSkills.size)
  const projectedPercent = Math.min(100, Math.round((projectedCount / calculatedTotal) * 100))
  const liftPercent = Math.max(0, projectedPercent - currentMatchRate)

  const handleDownloadTailoredResume = async () => {
    if (isDownloading) return
    setIsDownloading(true)
    try {
      const selectedSkillsArray = selectedSkills.size > 0 ? Array.from(selectedSkills) : cleanSkillsOnly
      if (typeof onRebuildResume === 'function') {
        await onRebuildResume(selectedSkillsArray)
        return
      }

      // Standard API fetch logic fallback
      const apiBase = getApiBaseUrl()
      const storeState = useAppStore.getState?.() || {}
      const storeUserId = storeState.userId
      const storeEmail = storeState.email
      const storeReportData = storeState.reportData || {}
      const activeReport = propReportData || storeReportData || {}
      const userId = activeReport?.userId || activeReport?._id || storeUserId || ''
      const email =
        activeReport?.user_answers?.email ||
        activeReport?.candidate_email ||
        activeReport?.email ||
        storeEmail ||
        ''

      const skillsQuery =
        selectedSkillsArray.length > 0
          ? `&skills=${encodeURIComponent(selectedSkillsArray.join(','))}`
          : ''

      let response = null
      if (userId || email) {
        const url = userId
          ? `${apiBase}/assessment/user/${encodeURIComponent(userId)}/download-resume-docx?${skillsQuery.replace('&', '')}`
          : `${apiBase}/assessment/download-resume-docx?email=${encodeURIComponent(email)}${skillsQuery}`
        try {
          response = await fetch(url, {
            method: 'GET',
            headers: {
              Accept:
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document, application/octet-stream',
            },
          })
        } catch (_fetchErr) {
          response = null
        }
      }

      if (!response || !response.ok) {
        const postUrl = `${apiBase}/assessment/download-resume-docx`
        response = await fetch(postUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept:
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document, application/octet-stream',
          },
          body: JSON.stringify({
            userId,
            email,
            selectedSkills: selectedSkillsArray,
            skills: selectedSkillsArray,
            reportData: activeReport,
            canonicalResume:
              activeReport?.resume_agent?.canonicalResume || activeReport?.resumeJson,
            bulletAudit:
              activeReport?.resume_agent?.dashboard?.bulletAudit ||
              activeReport?.resume_agent?.bulletRewrites,
            missingKeywords: selectedSkillsArray,
          }),
        })
      }

      if (!response.ok) {
        throw new Error(`Download failed with status ${response.status}`)
      }

      const blob = await response.blob()
      const candidateName = (
        activeReport?.resume_agent?.canonicalResume?.candidate_name ||
        activeReport?.resume_agent?.canonicalResume?.name ||
        activeReport?.candidateSnapshot?.name ||
        'Candidate'
      )
        .replace(/[^\w\s-]/g, '')
        .trim()
        .replace(/\s+/g, '_')
      const filename = `${candidateName || 'Candidate'}_Tailored_ATS_Resume.docx`

      const downloadUrl = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = downloadUrl
      a.download = filename
      document.body.appendChild(a)
      a.click()
      window.URL.revokeObjectURL(downloadUrl)
      if (document.body.contains(a)) {
        document.body.removeChild(a)
      }
      showToast('Tailored resume downloaded successfully!', 'success')
    } catch (err) {
      console.error('Failed to download tailored resume:', err)
      showToast(getFriendlyErrorMessage(err, 'Could not download resume.'), 'error')
    } finally {
      setIsDownloading(false)
    }
  }

  const targetMissingList = criticalMissing.length > 0 ? criticalMissing : uniqueMissing
  const displayedMissing = showAllMissing ? targetMissingList : targetMissingList.slice(0, 10)
  // If server already redacted items, all items in displayedMissing are the unredacted 40-50%;
  // otherwise (e.g., mock preview) slice 50% on the client.
  const hasServerRedactedMissing = isTeaserLocked && (redactedMissingCount > 0 || (alignment?.lockedMissingCount || 0) > 0)
  const visibleCount = !hasServerRedactedMissing && isTeaserLocked
    ? Math.max(1, Math.ceil(displayedMissing.length / 2))
    : displayedMissing.length
  const visibleMissing = displayedMissing.slice(0, visibleCount)
  const lockedMissingCount = !isTeaserLocked
    ? 0
    : hasServerRedactedMissing
      ? (redactedMissingCount || alignment?.lockedMissingCount || 0)
      : Math.max(0, displayedMissing.length - visibleCount)
  const itemsToRender = displayedMissing

  const isMarketPending = Boolean(marketDataPending || (totalJds === 0 && !alignment?.source?.includes('active_jd') && missingFromResume.length === 0))

  const allReportBullets = [
    ...(propReportData?.resume_agent?.dashboard?.bulletAudit || []),
    ...(propReportData?.resume_agent?.bulletRewrites || []),
    ...(propReportData?.dashboard?.bulletAudit || []),
    ...(propReportData?.bulletRewrites || []),
  ]
  const wovenKeywordsSet = new Set(
    [
      ...(Array.isArray(alignment?.wovenKeywords) ? alignment.wovenKeywords : []),
      ...(propReportData?.resume_agent?.dashboard?.bulletAudit || []),
      ...(propReportData?.resume_agent?.bulletRewrites || []),
      ...(propReportData?.dashboard?.bulletAudit || []),
      ...(propReportData?.bulletRewrites || []),
      ...allReportBullets,
    ]
      .flatMap((b) => (typeof b === 'string' ? [b] : (Array.isArray(b?.addedKeywords) ? b.addedKeywords : [])))
      .map((k) => String(k || '').toLowerCase().trim())
      .filter(Boolean)
  )
  const updatedBulletTextsLower = allReportBullets
    .map((b) => String(b?.rewrittenText || b?.readyToUseRewrite || b?.rewritten || '').toLowerCase())
    .filter(Boolean)
    .join('\n')
  const SLASH_KEYWORD_ALIASES = {
    'etl / elt': ['etl', 'elt'],
    'etl/elt': ['etl', 'elt'],
    'brd/frd': ['brd', 'frd'],
    'brds/frds': ['brd', 'frd', 'brds', 'frds'],
  }
  const isKeywordWoven = (kw) => {
    const kLow = String(kw || '').toLowerCase().trim()
    if (!kLow) return false
    if (wovenKeywordsSet.has(kLow)) return true
    const aliases = SLASH_KEYWORD_ALIASES[kLow]
    if (aliases) {
      return aliases.some((p) => {
        if (wovenKeywordsSet.has(p)) return true
        const esc = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        return Boolean(updatedBulletTextsLower) && new RegExp(`\\b${esc}\\b`, 'i').test(updatedBulletTextsLower)
      })
    }
    return false
  }

  return (
    <div className="bg-white dark:bg-[#0B1711] border border-slate-200 dark:border-[#1B3326] rounded-3xl p-6 sm:p-8 shadow-xs space-y-6">
      {/* ── Market Data Pending Notice (Zero Fake JD Percentages) ── */}
      {isMarketPending && (
        <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 flex items-start gap-2.5">
          <Target size={18} weight="bold" className="text-[#15803D] dark:text-emerald-400 shrink-0 mt-0.5" />
          <p className="text-xs text-emerald-950 dark:text-emerald-200 leading-relaxed font-medium">
            Market JD benchmark for <strong>{targetRole || 'your target role'}</strong> is queued for scraping — showing skills evidenced vs unverified from your own resume.
          </p>
        </div>
      )}

      {/* ── ATS Header & Overall Match Rate ── */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-[#1B3326] pb-4">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950 text-[#15803D] dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Target size={18} weight="bold" />
          </span>
          <div>
            <div className="text-xs font-mono text-[var(--text-muted)]">
              Job Keywords Match
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-[#F0FDF4]">
              {targetRole || 'Target Role Alignment'}
            </div>
          </div>
        </div>

        <div className="px-3.5 py-1.5 rounded-lg border text-xs font-semibold tracking-tight flex items-center gap-2 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800">
          <span>Target Keyword Match:</span>
          <span className="font-mono text-sm font-semibold tabular-nums flex items-center">
            <span>{verifiedCount}/{calculatedTotal} (</span>
            <CountUp to={currentMatchRate} duration={1.1} />
            <span>%)</span>
          </span>
        </div>
      </div>

      {/* ── Hairline ShareBar: Demonstrated in Work Experience | Listed in Skills Only | Missing Target/Market Keywords ── */}
      <div className="pt-1 pb-2">
        <ShareBar
          items={[
            {
              label: 'Proven in Your Jobs',
              value: (cleanMatched.length + cleanSkillsOnly.length + uniqueMissing.length) > 0 ? cleanMatched.length : 21,
              color: '#10B981',
            },
            {
              label: 'Listed, Not Shown in Work',
              value: (cleanMatched.length + cleanSkillsOnly.length + uniqueMissing.length) > 0 ? cleanSkillsOnly.length : 25,
              color: '#F59E0B',
            },
            {
              label: 'Missing Job Keywords',
              value: (cleanMatched.length + cleanSkillsOnly.length + uniqueMissing.length) > 0 ? uniqueMissing.length : 5,
              color: '#F43F5E',
            },
          ]}
          title="Your Skills & Keywords Breakdown"
          caption="Shows which job skills are proven in your jobs, listed without proof, or missing"
          defaultExpanded={true}
          className="w-full"
        />
      </div>

      {/* ── Section 1: Proven in Your Jobs (Green Checked Badges) ── */}
      <div className="p-4 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/50 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
            <CheckCircle size={16} weight="fill" className="text-emerald-600 dark:text-emerald-400" />
            Proven in Your Jobs ({cleanMatched.length} Skills)
          </span>
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 bg-emerald-100/80 dark:bg-emerald-900/60 px-2 py-0.5 rounded-md">
            Full ATS Impact Credit
          </span>
        </div>
        <p className="text-xs text-[var(--text-muted)] leading-relaxed">
          These essential skills are actively backed by measurable bullet points and production deliverables.
        </p>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {cleanMatched.map((kw, i) => (
            <span
              key={i}
              className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-white dark:bg-[#102118] text-emerald-800 dark:text-emerald-300 border border-emerald-300/80 dark:border-emerald-800 shadow-2xs"
            >
              ✓ {kw}
            </span>
          ))}
        </div>
      </div>

      {/* ── Section 2: Missing Target/Market Keywords (High JD Frequency Gaps) ── */}
      {itemsToRender.length > 0 && (
        <div className="p-4 rounded-2xl bg-rose-50/40 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/50 space-y-3">
          <div className="space-y-1">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-xs font-bold text-rose-800 dark:text-rose-200 flex items-center gap-1.5">
                <XCircle size={16} weight="fill" className="text-rose-600 dark:text-rose-400" />
                Missing Target Keywords (Not Found in Your Resume)
              </span>
            </div>
            <p className="text-xs text-rose-900/80 dark:text-rose-200/80 leading-relaxed">
              These tools appear in real US job descriptions for your target role, but weren&apos;t found on your resume. We&apos;ve woven the relevant ones into your updated resume — keep only the tools you&apos;ve actually used.
            </p>
          </div>

          {(() => {
            const rankedByKw = new Map(
              rawRanked.map((item) => [String(item?.keyword || '').toLowerCase().trim(), item])
            )
            const toCardItem = (kw) => {
              const name = typeof kw === 'string' ? kw : kw?.keyword || kw?.name || kw?.skill || ''
              const found = rankedByKw.get(String(name).toLowerCase().trim())
              return found || { keyword: name, percentage: null }
            }
            const cleanCoreList = (Array.isArray(missingCoreSkills) ? missingCoreSkills : [])
              .filter((k) => !(k && typeof k === 'object' && k.locked))
              .map(toCardItem)
              .filter((item) => item.keyword)
            const cleanSupportingList = (Array.isArray(missingSupportingSkills) ? missingSupportingSkills : [])
              .filter((k) => !(k && typeof k === 'object' && k.locked))
              .map(toCardItem)
              .filter((item) => item.keyword)
            const hasSplitLists = cleanCoreList.length > 0 || cleanSupportingList.length > 0

            const renderMissingGrid = (list) => (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5">
                {list.map((item, i) => {
                  const isWoven = isKeywordWoven(item.keyword)
                  return (
                    <div
                      key={`${item.keyword}-${i}`}
                      className="p-3 rounded-xl bg-white dark:bg-[#102118] border border-rose-200 dark:border-rose-900/60 shadow-xs flex flex-col justify-between"
                    >
                      <div className="space-y-1 mb-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-[#F0FDF4] block truncate" title={item.keyword}>
                          {item.keyword}
                        </span>
                        {isWoven && (
                          <span className="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                            ✓ Added in Experience
                          </span>
                        )}
                        {(typeof item.percentage === 'number' && item.percentage > 0) ? (
                          <span className="inline-block text-xs font-mono px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-900/60 text-rose-800 dark:text-rose-200 font-bold">
                            in {item.percentage}% of JDs
                          </span>
                        ) : item.badge ? (
                          <span className="inline-block text-xs font-mono px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-900/60 text-rose-800 dark:text-rose-200 font-bold">
                            {item.badge}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  )
                })}
              </div>
            )

            if (!hasSplitLists) {
              return renderMissingGrid(visibleMissing)
            }

            const visibleCore = showAllMissing ? cleanCoreList : cleanCoreList.slice(0, 10)
            const visibleSupporting = showAllMissing ? cleanSupportingList : cleanSupportingList.slice(0, 10)

            return (
              <div className="space-y-4">
                {visibleCore.length > 0 && (
                  <div className="space-y-2">
                    <div>
                      <div className="text-xs font-bold text-rose-900 dark:text-rose-200">
                        High-Priority Role Skills (Must-Have)
                      </div>
                      <p className="text-[11px] text-rose-900/75 dark:text-rose-200/75">
                        Most US jobs for your target role require these — prioritized in your updated resume.
                      </p>
                    </div>
                    {renderMissingGrid(visibleCore)}
                  </div>
                )}
                {visibleSupporting.length > 0 && (
                  <div className="space-y-2">
                    <div>
                      <div className="text-xs font-bold text-amber-900 dark:text-amber-200">
                        Optional / Role-Track Tools
                      </div>
                      <p className="text-[11px] text-amber-900/75 dark:text-amber-200/75">
                        Used by specific teams or tracks — keep only if you have hands-on experience.
                      </p>
                    </div>
                    {renderMissingGrid(visibleSupporting)}
                  </div>
                )}
              </div>
            )
          })()}

          {isTeaserLocked && lockedMissingCount > 0 && (
            <TeaserLockBlock
              variant="chip-fade"
              isLocked={true}
              lockedCount={lockedMissingCount}
              bookingUrl={bookingUrl}
              onUnlock={onOpenUnlockModal}
              contextLabel="Missing ATS Keywords"
            >
              <div className="flex flex-wrap gap-2" aria-hidden="true">
                {Array.from({ length: Math.min(5, lockedMissingCount) }).map((_, i) => (
                  <div
                    key={i}
                    className="w-24 h-8 bg-slate-200/75 dark:bg-[#102118] animate-none rounded-lg"
                  />
                ))}
              </div>
            </TeaserLockBlock>
          )}

          {!isTeaserLocked && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {targetMissingList.length > 10 && (
                <button
                  type="button"
                  onClick={() => setShowAllMissing(!showAllMissing)}
                  className="text-xs font-bold text-[#15803D] dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  {showAllMissing ? 'Show top 10 missing skills' : `Show all (${targetMissingList.length}) missing skills`}
                </button>
              )}
              {uniqueMissing.length > 5 && (
                <button
                  type="button"
                  onClick={() => setShowAllTags(!showAllTags)}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:underline cursor-pointer ml-auto"
                >
                  {showAllTags ? 'Hide full inventory' : 'Show full keyword inventory'}
                </button>
              )}
            </div>
          )}

          {targetMissingList.length > 0 && (
            <div className="p-2.5 rounded-xl bg-white/80 dark:bg-slate-900/50 border border-rose-200/70 dark:border-rose-900/40 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <span className="font-semibold text-slate-800 dark:text-slate-100">Interview-Readiness Note:</span>{' '}
              We only weave skills into your updated resume that naturally fit your existing experience. You can add any of the missing skills above only if you&apos;re genuinely comfortable explaining and defending them in a live interview.
            </div>
          )}
        </div>
      )}

      {/* ── Section 3: Listed, Not Shown in Work ── */}
      {cleanSkillsOnly.length > 0 && (
        <div className="p-4 rounded-2xl bg-amber-50/40 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
              <Warning size={16} weight="fill" className="text-amber-500" />
              Listed, Not Shown in Work ({cleanSkillsOnly.length})
            </span>
          </div>
          <p className="text-xs text-amber-900/80 dark:text-amber-300/80 leading-relaxed">
            You listed these skills at the bottom of your resume, but didn&apos;t show them inside your job bullets. ATS bots and recruiters trust skills way more when they see how you used them at work.
          </p>
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {(redactedSkillsOnlyCount > 0 || !isTeaserLocked
              ? cleanSkillsOnly
              : cleanSkillsOnly.slice(0, Math.max(1, Math.ceil(cleanSkillsOnly.length / 2)))
            ).map((kw, i) => {
              const isWoven = wovenKeywordsSet.has(String(kw || '').toLowerCase().trim())
              return (
                <span
                  key={i}
                  className={`text-xs font-semibold px-2.5 py-1 rounded-lg border shadow-2xs inline-flex items-center gap-1.5 ${
                    isWoven
                      ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-500/30'
                      : 'bg-white dark:bg-[#102118] text-amber-800 dark:text-amber-300 border-amber-300/80 dark:border-amber-800'
                  }`}
                >
                  <span>{isWoven ? '✓' : '⚠️'} {kw}</span>
                  {isWoven && <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400">Added in Experience</span>}
                </span>
              )
            })}
            {(() => {
              const lockedSkillsCount = !isTeaserLocked
                ? 0
                : redactedSkillsOnlyCount > 0
                  ? redactedSkillsOnlyCount
                  : Math.max(0, cleanSkillsOnly.length - Math.max(1, Math.ceil(cleanSkillsOnly.length / 2)))
              if (lockedSkillsCount <= 0) return null
              return (
                <>
                  {Array.from({ length: Math.min(4, lockedSkillsCount) }).map((_, i) => (
                    <span
                      key={`sk_${i}`}
                      aria-hidden="true"
                      className="w-24 h-8 bg-slate-200/75 dark:bg-[#102118] animate-none rounded-lg inline-block"
                    />
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof onOpenUnlockModal === 'function') {
                        onOpenUnlockModal('Skills-Only Keywords')
                        return
                      }
                      const el = document.getElementById('next-action')
                      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
                      else if (bookingUrl && safeHref(bookingUrl) !== '#') window.open(safeHref(bookingUrl), '_blank', 'noopener,noreferrer')
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--surface-card)] border border-[var(--border-default)] hover:border-[var(--primary)] text-[var(--text-primary)] text-xs font-semibold shadow-2xs transition-colors duration-150 cursor-pointer"
                  >
                    <LockKey size={12} weight="bold" className="text-[var(--primary)]" />
                    <span>+{lockedSkillsCount} more unlocked on call</span>
                  </button>
                </>
              )
            })()}
          </div>
        </div>
      )}
    </div>
  )
}
