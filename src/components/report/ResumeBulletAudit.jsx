import { useState, useMemo, useEffect, useRef } from 'react'
import {
  Copy,
  Check,
  CaretDown,
  CaretUp,
  CheckCircle,
  WarningCircle,
  ArrowsClockwise,
  LockKey,
} from '@phosphor-icons/react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { useReportGuideStore, GUIDE_EMOTIONS } from '../../store/useReportGuideStore'
import { DiffReview } from '../diff-review'
import { CopyButton } from '../copy-button'
import TeaserLockBlock from '../TeaserLockBlock'
import { safeHref } from '../../lib/safeHref'

export function cleanRewriteText(text) {
  if (!text || typeof text !== 'string') return text
  return text
    .replace(/(\s+(?:by|to|of|across|for|with|at|in|from))?\s*\[ADD:[^\]]*\]/gi, '')
    .replace(/\[ADD:[^\]]*\]/gi, '')
    .replace(/\b(by|with|to|in|of|for|and|on|at|from)\s+\1\b/gi, '$1')
    .replace(/\](?=[A-Za-z0-9])/g, '] ')
    .replace(/\s+\b(?:by|to|of|across|for|with|at|in|from)\s*([.,;])/gi, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

const FIVE_PARTS = [
  {
    key: 'actionVerb',
    label: 'Action',
    whatItMeans: 'Starts with a strong action verb like Built, Cut, or Led.',
    whyItMatters: 'Shows you drove the work instead of just watching.',
  },
  {
    key: 'hardSkill',
    label: 'Hard Skill',
    whatItMeans: 'Names a real tool, coding language, or technical skill.',
    whyItMatters: 'Helps ATS bots and recruiters match you to the job.',
  },
  {
    key: 'collaboration',
    label: 'Collab',
    whatItMeans: 'Shows you worked with a team, clients, or other departments.',
    whyItMatters: 'Proves you can ship work with other people, not just solo.',
  },
  {
    key: 'metric',
    label: 'Metric',
    whatItMeans: 'Includes a real number like %, $, time saved, or scale.',
    whyItMatters: 'Numbers prove how big your work was in 2 seconds.',
  },
  {
    key: 'outcome',
    label: 'Outcome',
    whatItMeans: 'Explains the final result or win for the company or users.',
    whyItMatters: 'Shows why your work mattered, not just what tasks you did.',
  },
]

export default function ResumeBulletAudit({
  bulletData,
  bulletAudit,
  canonicalResume: passedCanonicalResume = null,
  resumeAgent = null,
  reportData = null,
  issues = [],
  variant = 'light',
  isTeaserLocked = false,
  bookingUrl = '',
  onOpenUnlockModal,
}) {
  const { triggerGuide, setBulletFilter } = useReportGuideStore()
  const [copiedIdx, setCopiedIdx] = useState(null)
  const [filterVerdict, setFilterVerdict] = useState('ALL') // 'ALL' | 'HURTING' | 'HELPING'
  const [userHasToggled, setUserHasToggled] = useState(false)
  const [bulletOverrides, setBulletOverrides] = useState({})
  const hoverTimeoutRef = useRef(null)
  const reduceMotion = useReducedMotion()
  const [lockedId, setLockedId] = useState(null)

  useEffect(() => {
    setBulletFilter(filterVerdict)
  }, [filterVerdict, setBulletFilter])

  useEffect(() => {
    return () => {
      setBulletFilter('ALL')
      if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current)
    }
  }, [setBulletFilter])

  // Bullets triage data: prefer canonical shipped bullets / full list before showcase subset
  const rawBullets =
    (Array.isArray(bulletAudit) && bulletAudit.length > 0 ? bulletAudit : null) ||
    (Array.isArray(bulletData) && bulletData.length > 0 ? bulletData : null) ||
    (Array.isArray(bulletData?.shippedReport?.bullets) && bulletData.shippedReport.bullets.length > 0 ? bulletData.shippedReport.bullets : null) ||
    (Array.isArray(bulletData?.allBulletRewrites) && bulletData.allBulletRewrites.length > 0 ? bulletData.allBulletRewrites : null) ||
    bulletData?.bulletRewrites ||
    bulletData?.bullet_rewrites ||
    null

  const [expandedId, setExpandedId] = useState(() => {
    if (!rawBullets || rawBullets.length === 0) return 'b_01'
    const firstHurting = rawBullets.find(
      (b) =>
        b?.verdict === 'hurting' ||
        b?.status === 'fail' ||
        b?.status === 'critical' ||
        b?.status === 'warn' ||
        (typeof b?.impactScore === 'number' && b.impactScore < 75)
    )
    return firstHurting?.bulletId || firstHurting?.id || rawBullets[0]?.bulletId || rawBullets[0]?.id || 'b_0'
  })

  const resolvedCanonical = passedCanonicalResume || bulletData?.resume_agent?.canonicalResume || bulletData?.canonicalResume || null

  const resolveCompanyLabel = (item, bId) => {
    const direct = item?.company || item?.employer || item?.projectName || item?.projectTitle
    if (direct && String(direct).trim()) return String(direct).trim()
    if (!resolvedCanonical || !bId) return ''
    const exps = Array.isArray(resolvedCanonical.experiences)
      ? resolvedCanonical.experiences
      : (Array.isArray(resolvedCanonical.experience) ? resolvedCanonical.experience : [])
    const projs = Array.isArray(resolvedCanonical.projects) ? resolvedCanonical.projects : []
    const expMatch = String(bId).match(/^(?:experience|exp)_(\d+)_b/i)
    if (expMatch) {
      const idx = expMatch[1].length >= 3 ? Number(expMatch[1]) - 1 : Number(expMatch[1])
      const exp = exps[idx]
      if (exp) return String(exp.company || exp.employer || '').trim()
    }
    const projMatch = String(bId).match(/^(?:projects|proj)_(\d+)_b/i)
    if (projMatch) {
      const idx = projMatch[1].length >= 3 ? Number(projMatch[1]) - 1 : Number(projMatch[1])
      const proj = projs[idx]
      if (proj) return String(proj.title || proj.name || '').trim()
    }
    return ''
  }

  const bullets = useMemo(() => {
    if (!rawBullets || rawBullets.length === 0) {
      return [
        {
          bulletId: 'b_01',
          original: 'Responsible for writing code for web applications using JavaScript and React.',
          rewritten: 'Architected and deployed 4 high-throughput React & TypeScript web applications, reducing page load latency by 42% for 250k MAUs.',
          critique: 'Passive "Responsible for" opener with zero measurable scale, latency impact, or user metrics.',
          severity: 'CRITICAL',
          verdict: 'hurting',
          fivePartFlags: { actionVerb: false, hardSkill: true, collaboration: false, metric: false, outcome: false },
          isResponsibilityOnly: true,
          recruiterAttention: 'DROPPED (0.4s scan)',
          score: 32,
          metricOpportunities: [
            { label: 'Page Load Latency', question: 'How much did page load latency drop after optimization?', unitHint: 'ms' },
            { label: 'User Base Scale', question: 'How many daily or monthly active users used these web applications?', unitHint: 'MAUs' },
            { label: 'Lighthouse Performance Score', question: 'What was the before and after Lighthouse Core Web Vitals score?', unitHint: 'pts' },
          ],
        },
        {
          bulletId: 'b_02',
          original: 'Assisted senior developers with backend bug fixing and routine database maintenance tasks.',
          rewritten: 'Automated database query optimization across PostgreSQL cluster, resolving 85+ production bug tickets and cutting p99 latency by 28%.',
          critique: 'Weak supportive verb ("Assisted"). Fails to demonstrate technical ownership or system-level impact.',
          severity: 'WARN',
          verdict: 'hurting',
          fivePartFlags: { actionVerb: false, hardSkill: true, collaboration: false, metric: false, outcome: false },
          isResponsibilityOnly: true,
          recruiterAttention: 'SKIPPED (0.8s scan)',
          score: 55,
          metricOpportunities: [
            { label: 'p99 Query Latency', question: 'What was the database query latency before vs after optimization?', unitHint: 'ms' },
            { label: 'Bug Ticket Resolution', question: 'How many production tickets or maintenance tasks were resolved or automated?', unitHint: 'tickets' },
            { label: 'Server CPU / Cost Drop', question: 'By what percentage did database resource utilization drop?', unitHint: '%' },
          ],
        },
        {
          bulletId: 'b_03',
          original: 'Designed and shipped an event-driven telemetry ingestion engine in Go and Kafka, scaling throughput from 5,000 to 45,000 events/second.',
          rewritten: 'Designed and shipped an event-driven telemetry ingestion engine in Go and Kafka, scaling throughput from 5,000 to 45,000 events/second.',
          critique: 'Strong structure: active verb ("Designed & shipped") + exact tech stack (Go, Kafka) + a quantified throughput result.',
          severity: 'PASS',
          verdict: 'helping',
          fivePartFlags: { actionVerb: true, hardSkill: true, collaboration: false, metric: true, outcome: true },
          isResponsibilityOnly: false,
          recruiterAttention: 'HOOKED (3.2s scan)',
          score: 96,
        },
        {
          bulletId: 'b_04',
          original: 'Handled customer support tickets and investigated client issues in production.',
          rewritten: 'Engineered automated root-cause diagnostics pipeline, slashing Mean Time to Resolution (MTTR) by 38% across 1,200+ enterprise client tickets.',
          critique: 'Customer support phrasing in an engineering resume. Reframe as root-cause engineering diagnostics.',
          severity: 'CRITICAL',
          verdict: 'hurting',
          fivePartFlags: { actionVerb: false, hardSkill: false, collaboration: false, metric: false, outcome: false },
          isResponsibilityOnly: true,
          recruiterAttention: 'DROPPED (0.3s scan)',
          score: 28,
        },
      ]
    }

    const mapped = rawBullets.map((item, index) => {
      if (isTeaserLocked && item?.locked) {
        return {
          locked: true,
          bulletId: item.bulletId || item.id || `locked_${index}`,
          verdict: 'hurting',
          severity: 'CRITICAL',
          fivePartFlags: {},
        }
      }
      const isPass =
        item.status === 'pass' ||
        item.severity === 'PASS' ||
        (typeof item.impactScore === 'number' && item.impactScore >= 75)
      const isWarn =
        item.status === 'warn' ||
        item.severity === 'WARN' ||
        (typeof item.impactScore === 'number' && item.impactScore >= 50 && item.impactScore < 75)

      const bId = item.bulletId || item.id || `b_${index}`
      const override = bulletOverrides[bId]

      // Merge linked issue if present
      const linkedIssue = issues.find(
        (iss) =>
          Array.isArray(iss.evidence) &&
          iss.evidence.some(
            (ev) =>
              ev.bulletId === bId ||
              ev.itemId === bId ||
              ev.bulletId === item.id ||
              ev.itemId === item.id
          )
      )

      const origText = String(item.original || item.originalText || item.text || item.bullet || '').trim()
      const rawRewritten =
        override?.rewritten ||
        linkedIssue?.correctedText ||
        item.correctedText ||
        item.rewrittenText ||
        item.rewritten ||
        item.rewrite ||
        item.improved ||
        item.upgrade ||
        item.readyToUseRewrite ||
        item.proposedRewrite ||
        origText
      let cleanedRewritten = cleanRewriteText(rawRewritten)

      const hasRephrase = Boolean(cleanedRewritten && origText && cleanedRewritten.toLowerCase() !== origText.toLowerCase())
      const hasBulletIssues =
        (Array.isArray(item.issues) && item.issues.length > 0) ||
        (Array.isArray(item.missingParts) && item.missingParts.length > 0)

      const rawFivePart = item.fivePartFlags && typeof item.fivePartFlags === 'object' ? item.fivePartFlags : null
      const hasAllFourCore = Boolean(rawFivePart?.actionVerb && rawFivePart?.hardSkill && rawFivePart?.metric && rawFivePart?.outcome)

      // If bullet already has strong Action Verb + Hard Skill + Real Metric + Clear Outcome and no explicit issues, classify as HELPING
      const rawVerdictHelping = (item.verdict ? String(item.verdict).toLowerCase() === 'helping' : isPass) || (hasAllFourCore && !hasBulletIssues)
      const verdict = (rawVerdictHelping && !hasRephrase && !hasBulletIssues) || (hasAllFourCore && !hasBulletIssues && !hasRephrase) ? 'helping' : 'hurting'
      const severity = verdict === 'helping' ? 'PASS' : isWarn ? 'WARN' : 'CRITICAL'

      // Never leave a HURTING bullet without an active verb upgrade
      if (verdict === 'hurting' && (!cleanedRewritten || cleanedRewritten.toLowerCase() === origText.toLowerCase())) {
        const fallbackText = origText
          .replace(/^(?:worked with|working with)\s+/i, 'Partnered with ')
          .replace(/^(?:worked on|working on)\s+/i, 'Engineered ')
          .replace(/^(?:responsible for|was responsible for|tasked with)\s+/i, 'Led ')
          .replace(/^(?:helped with|helped to|assisted in|assisted with)\s+/i, 'Supported ')
          .trim()
        cleanedRewritten = cleanRewriteText(fallbackText)
      }

      const fivePartFlags =
        item.fivePartFlags && typeof item.fivePartFlags === 'object'
          ? item.fivePartFlags
          : {
              actionVerb: item.hasActionVerb ?? (verdict === 'helping'),
              hardSkill: (item.technologyCount ?? 0) > 0 || (Array.isArray(item.technologies) && item.technologies.length > 0), // 28 Dec: hardSkill hamesha true galat tha
              collaboration: false,
              metric: item.hasQuantifier ?? (verdict === 'helping'),
              outcome: item.hasOutcomeVerb ?? (verdict === 'helping'),
            }
      const isResponsibilityOnly = item.isResponsibilityOnly === true // Round78: array fake nahi

      let rawCritique =
        linkedIssue?.diagnosis ||
        item.critique ||
        item.diagnosis ||
        item.reason ||
        (Array.isArray(item.issues) && item.issues.length > 0 ? item.issues.join(' ') : '') ||
        (verdict === 'helping'
          ? 'High impact technical achievement bullet with clear operational outcome.'
          : 'Lacks quantified metrics or active ownership.')

      if (verdict === 'hurting' && /no defects found|clear,\s*specific/i.test(rawCritique)) {
        rawCritique = 'Lacks quantified business outcome and measurable impact — reads as a routine task rather than a distinctive achievement.'
      }

      const companyLabel = resolveCompanyLabel(item, bId)

      if (item.original && item.severity && item.recruiterAttention) {
        return {
          ...item,
          bulletId: bId,
          companyLabel,
          original: origText,
          rewritten: cleanedRewritten,
          critique: rawCritique,
          evidenceStatus: override?.evidenceStatus || item.evidenceStatus || null,
          confirmedMetric: override?.confirmedMetric || item.confirmedMetric || null,
          whyItWorks: override?.whyItWorks || item.whyItWorks || '',
          addedMetrics: Array.isArray(item.addedMetrics) ? item.addedMetrics : [],
          addedKeywords: Array.isArray(item.addedKeywords) ? item.addedKeywords : [],
          isNewAdded: item.isNewAdded === true, // Round78
          focusNote: item.focusNote || override?.whyItWorks || item.whyItWorks || '',
          severity,
          verdict,
          fivePartFlags,
          isResponsibilityOnly,
        }
      }

      return {
        bulletId: bId,
        companyLabel,
        original: origText,
        rewritten: cleanedRewritten,
        critique: rawCritique,
        severity,
        verdict,
        fivePartFlags,
        isResponsibilityOnly,
        impactScore: item.impactScore,
        whyItWorks: override?.whyItWorks || item.whyItWorks || item.why || linkedIssue?.whyItMatters || '',
        addedMetrics: Array.isArray(item.addedMetrics) ? item.addedMetrics : [],
        addedKeywords: Array.isArray(item.addedKeywords) ? item.addedKeywords : [],
        isNewAdded: item.isNewAdded === true, // Round78
        focusNote: item.focusNote || override?.whyItWorks || item.whyItWorks || item.why || '',
        evidenceStatus: override?.evidenceStatus || item.evidenceStatus || linkedIssue?.evidenceStatus || null,
        confirmedMetric: override?.confirmedMetric || item.confirmedMetric || linkedIssue?.confirmedMetric || null,
        metricOpportunities:
          Array.isArray(item.metricOpportunities) && item.metricOpportunities.length > 0
            ? item.metricOpportunities
            : Array.isArray(linkedIssue?.metricOpportunities)
            ? linkedIssue.metricOpportunities
            : [],
        recruiterAttention: verdict === 'helping'
          ? 'HOOKED (3.0s scan)'
          : isWarn
          ? 'SKIPPED (0.7s scan)'
          : 'DROPPED (0.3s scan)',
        score:
          typeof item.impactScore === 'number'
            ? item.impactScore
            : verdict === 'helping'
            ? 94
            : isWarn
            ? 65
            : 30,
      }
    })

    // Enforce 40% visible / 60% locked split on Hurting bullets if teaser is locked and server didn't already redact
    const alreadyHasServerLocks = mapped.some((b) => b.locked)
    if (isTeaserLocked && !alreadyHasServerLocks) {
      const hurtingIndices = []
      mapped.forEach((b, i) => {
        if (b.verdict === 'hurting') hurtingIndices.push(i)
      })
      const visibleCount = hurtingIndices.length > 0 ? Math.max(1, Math.ceil(hurtingIndices.length * 0.4)) : 0
      const visibleSet = new Set(hurtingIndices.slice(0, visibleCount))
      return mapped.map((b, i) => {
        if (b.verdict === 'helping' || visibleSet.has(i)) return b
        return {
          locked: true,
          bulletId: b.bulletId || `locked_${i}`,
          verdict: 'hurting',
          severity: 'CRITICAL',
          fivePartFlags: {},
        }
      })
    }

    return mapped
  }, [rawBullets, issues, bulletOverrides, isTeaserLocked])

  // Ensure first hurting bullet is expanded when bullets change or on initial load
  useEffect(() => {
    if (!userHasToggled && expandedId === null && bullets.length > 0) {
      const firstHurting = bullets.find((b) => b.verdict === 'hurting')
      setExpandedId(firstHurting ? firstHurting.bulletId : bullets[0]?.bulletId || null)
    }
  }, [bullets, userHasToggled, expandedId])

  const totalBulletsCount = bullets.length
  const scoredPassCount = bullets.filter(
    (b) =>
      b.status === 'pass' ||
      b.verdict === 'helping' ||
      (typeof b.score === 'number' && b.score >= 75) ||
      (typeof b.impactScore === 'number' && b.impactScore >= 75)
  ).length
  const backendSummary = resumeAgent?.dashboard?.helpingSummary || reportData?.resume_agent?.dashboard?.helpingSummary || bulletData?.resume_agent?.dashboard?.helpingSummary || bulletData?.dashboard?.helpingSummary || null
  const isVerifiedNewAdded = (b) => {
    if (b?.isNewAdded === true) return true
    if (!Array.isArray(b?.addedKeywords) || b.addedKeywords.length === 0) return false
    const shippedText = String(b.proposedRewrite || b.rewritten || b.text || '').toLowerCase()
    if (!shippedText) return false
    return b.addedKeywords.some((kw) => {
      const label = String(typeof kw === 'string' ? kw : (kw?.keyword || kw?.name || '')).trim().toLowerCase()
      return Boolean(label && shippedText.includes(label))
    })
  }
  const canonicalMetrics = useMemo(() => {
    let helping = 0
    let hurting = 0
    let newAdded = 0
    let wordSum = 0
    let wordCounted = 0
    for (const b of bullets) {
      if (b.verdict === 'helping') helping += 1
      else hurting += 1
      if (isVerifiedNewAdded(b)) newAdded += 1
      const txt = String(b.proposedRewrite || b.rewritten || b.original || '').trim()
      if (txt) {
        wordSum += txt.split(/\s+/).filter(Boolean).length
        wordCounted += 1
      }
    }
    const localAvg = wordCounted > 0 ? Math.round((wordSum / wordCounted) * 10) / 10 : null
    // Single source of truth: prefer backend dashboard.helpingSummary when present
    if (backendSummary && typeof backendSummary.helpingCount === 'number' && typeof backendSummary.hurtingCount === 'number') {
      return {
        total: backendSummary.totalBullets ?? bullets.length,
        helpingCount: backendSummary.helpingCount,
        hurtingCount: backendSummary.hurtingCount,
        newAddedCount: newAdded,
        avgWordCount: typeof backendSummary.avgWordCount === 'number' && backendSummary.avgWordCount > 0
          ? backendSummary.avgWordCount
          : localAvg,
      }
    }
    return {
      total: bullets.length,
      helpingCount: helping,
      hurtingCount: hurting,
      newAddedCount: newAdded,
      avgWordCount: localAvg,
    }
  }, [bullets, backendSummary])
  const helpingCount = canonicalMetrics.helpingCount
  const hurtingCount = canonicalMetrics.hurtingCount
  const newAddedCount = canonicalMetrics.newAddedCount

  const filteredBullets = useMemo(() => {
    if (filterVerdict === 'HURTING') return bullets.filter((b) => b.verdict === 'hurting')
    if (filterVerdict === 'HELPING') return bullets.filter((b) => b.verdict === 'helping')
    if (filterVerdict === 'NEW_ADDED') return bullets.filter((b) => isVerifiedNewAdded(b))
    return bullets
  }, [bullets, filterVerdict])

  const handleCopy = (text, idx) => {
    navigator.clipboard.writeText(text)
    setCopiedIdx(idx)
    setTimeout(() => setCopiedIdx(null), 2000)
  }

  const handleToggleExpand = (item, idx) => {
    setUserHasToggled(true)
    const itemId = item.bulletId || idx
    if (expandedId === itemId) {
      setExpandedId(null)
      setLockedId(null)
    } else {
      setExpandedId(itemId)
      setLockedId(itemId)
      triggerGuide({
        nodeId: item.bulletId || `line_${idx}`,
        emotion: item.verdict === 'helping' ? GUIDE_EMOTIONS.VICTORY : GUIDE_EMOTIONS.ALERT,
        headline: item.verdict === 'helping'
          ? `Helping line: Strong technical action and verified scale.`
          : `Hurting line: ${item.critique || 'Lacks quantified metric or STAR Method outcome structure.'}`,
        metricChip: item.verdict === 'helping' ? '🟢 Helping Bullet' : '🔴 Hurting Bullet',
      })
    }
  }

  const handleMouseEnter = (item, idx) => {
    if (typeof window === 'undefined') return
    const isHoverSupported = window.matchMedia('(hover: hover)').matches
    if (!isHoverSupported) return
    const itemId = item.bulletId || idx
    if (lockedId !== null && lockedId !== itemId) return
    if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current)
    hoverTimeoutRef.current = setTimeout(() => {
      setExpandedId(itemId)
      triggerGuide({
        nodeId: item.bulletId || `line_${idx}`,
        emotion: item.verdict === 'helping' ? GUIDE_EMOTIONS.VICTORY : GUIDE_EMOTIONS.ALERT,
        headline: item.verdict === 'helping'
          ? `Helping line: Strong technical action and verified scale.`
          : `Hurting line: ${item.critique || 'Lacks quantified metric or STAR Method outcome structure.'}`,
        metricChip: item.verdict === 'helping' ? '🟢 Helping Bullet' : '🔴 Hurting Bullet',
      })
    }, 180)
  }

  const handleMouseLeave = () => {
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current)
      hoverTimeoutRef.current = null
    }
  }

  return (
    <div id="resume-bullets" className="space-y-6">
      {/* ── Paper X-Ray Header & Telemetry ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border-default)] pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#15803D] dark:bg-emerald-400" />
            <h3 className="text-base sm:text-lg font-semibold text-[var(--text-primary)] tracking-tight">
              Interactive Resume Paper X-Ray
            </h3>
          </div>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            1-Page diagnostic scan: inspect 5-part anatomy, recruiter eye-tracking attention, and verified inline rewrites.
          </p>
        </div>

        {/* Telemetry Pills & Filter Toggles */}
        <div className="flex flex-wrap items-center gap-2">
          {/* ATS & Recruiter Eye-Tracking Badge */}
          <span className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50 tabular-nums font-semibold flex items-center gap-1.5 shadow-2xs">
            <span className="w-1.5 h-1.5 rounded-full bg-[#15803D] dark:bg-emerald-400" />
            <span>ATS &amp; Recruiter Eye-Tracking:</span>
            <span className="font-bold">{scoredPassCount}/{totalBulletsCount} bullets scored</span>
          </span>

          <div className="inline-flex items-center p-1 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border-default)] relative">
            {[
              { id: 'ALL', label: `All Lines (${bullets.length})` },
              {
                id: 'HURTING',
                label: `Hurting Lines (${hurtingCount})`,
                dot: 'bg-rose-500',
              },
              {
                id: 'HELPING',
                label: `Helping Lines (${helpingCount})`,
                dot: 'bg-emerald-500',
              },
              {
                id: 'NEW_ADDED',
                label: `New Added (${newAddedCount})`,
                dot: 'bg-sky-500',
              },
            ].map((tab) => {
              const isActive = filterVerdict === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterVerdict(tab.id)}
                  className={`relative text-xs font-medium px-3 py-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 select-none z-10 ${
                    isActive
                      ? 'text-[var(--text-primary)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tab.dot && <span className={`w-1.5 h-1.5 rounded-full ${tab.dot}`} />}
                  <span>{tab.label}</span>
                  {isActive && (
                    <motion.div
                      layoutId="bulletFilterPill"
                      className="absolute inset-0 rounded-lg bg-[var(--surface-card)] border border-[var(--border-strong)] shadow-xs -z-10"
                      transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    />
                  )}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* ── Realistic Laser-Clean Resume Paper Sheet ── */}
      <div className="bg-[var(--surface-card)] rounded-xl border border-[var(--border-default)] shadow-xs p-5 sm:p-7 relative font-sans divide-y divide-[var(--border-default)]">
        <div className="pb-3 mb-2 flex items-center justify-between text-[11px] font-mono tracking-normal text-[var(--text-muted)] border-b border-[var(--border-default)]">
          <span>Experience bullets &amp; statement x-ray</span>
          <span>Click any line to inspect diff</span>
        </div>

        {filteredBullets
          .filter((item) => !item.locked)
          .map((item, idx) => {
          const isExpanded = expandedId === (item.bulletId || idx)
          const isHelping = item.verdict === 'helping'

          return (
            <div
              key={item.bulletId || idx}
              onClick={() => handleToggleExpand(item, idx)}
              onMouseEnter={() => handleMouseEnter(item, idx)}
              onMouseLeave={handleMouseLeave}
              className={`py-3.5 px-3 -mx-3 rounded-lg transition-colors cursor-pointer group border-l-4 ${
                isHelping
                  ? 'border-l-emerald-500 hover:bg-emerald-50/20 dark:hover:bg-emerald-950/20'
                  : 'border-l-rose-500 bg-rose-50/25 dark:bg-rose-950/20 hover:bg-rose-50/50 dark:hover:bg-rose-950/30'
              }`}
              {...(!isHelping ? {
                'data-mascot-cue': `Hurting resume line: "${item.critique || 'Lacks quantified metrics or active outcome structure.'}"`,
                'data-mascot-chip': 'Weak Bullet Audit',
                'data-mascot-emotion': 'alert',
              } : {})}
            >
              {/* Row 1: Status Pill, Attention Scan, and 5-Part Formula */}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2">
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded tracking-normal flex items-center gap-1.5 font-medium ${
                      isHelping
                        ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60'
                        : 'bg-rose-100 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60'
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${isHelping ? 'bg-emerald-600' : 'bg-rose-600'}`} />
                    <span>{isHelping ? 'Helping' : 'Hurting'}</span>
                  </span>
                  {isVerifiedNewAdded(item) && (
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30">
                      NEW ADDED
                    </span>
                  )}
                  {item.companyLabel && (
                    <span
                      className="text-[10px] font-medium px-2 py-0.5 rounded bg-[var(--surface-sunken)] text-[var(--text-secondary)] border border-[var(--border-default)] truncate max-w-[200px]"
                      title={item.companyLabel}
                    >
                      {item.companyLabel}
                    </span>
                  )}

                  <span className="text-xs font-mono text-[var(--text-muted)] font-medium">
                    {item.recruiterAttention}
                  </span>
                </div>

                {/* 5-Part Compact Anatomy Indicators */}
                <div className="flex flex-wrap items-center gap-1 overflow-visible">
                  {FIVE_PARTS.map(({ key, label, whatItMeans, whyItMatters }) => {
                    const active = item.fivePartFlags?.[key] === true // Round78
                    return (
                      <div key={key} className="relative group/pill inline-flex">
                        <span
                          tabIndex={0}
                          className={`text-[10px] sm:text-xs font-semibold px-1.5 sm:px-2 py-0.5 rounded border transition-colors cursor-help focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                            active
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/50 font-mono'
                              : 'bg-[var(--surface-sunken)] text-[var(--text-muted)] border-[var(--border-default)] font-mono'
                          }`}
                        >
                          {active ? '✓' : '✕'} {label}
                        </span>

                        {/* Instant Custom Hover & Focus Tooltip */}
                        <div
                          role="tooltip"
                          className="opacity-0 invisible group-hover/pill:opacity-100 group-hover/pill:visible group-focus-within/pill:opacity-100 group-focus-within/pill:visible transition-opacity duration-100 absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-50 w-60 pointer-events-none"
                        >
                          <div className="bg-slate-900 text-white text-[11px] rounded-xl p-2.5 shadow-xl border border-slate-700/70 space-y-1.5 text-left">
                            <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-700/60">
                              <span className="font-bold text-white">{label}</span>
                              <span
                                className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded ${
                                  active
                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                    : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                }`}
                              >
                                {active ? '✓ Found' : '✕ Missing'}
                              </span>
                            </div>
                            <p className="text-slate-200 leading-snug">
                              {whatItMeans}
                            </p>
                            <p className="text-slate-300 leading-snug">
                              <span className="text-emerald-400 font-semibold">Why it matters: </span>
                              {whyItMatters}
                            </p>
                          </div>
                        </div>
                      </div>
                    )
                  })}

                  <div className="text-[var(--text-muted)] ml-1">
                    {isExpanded ? <CaretUp size={14} /> : <CaretDown size={14} />}
                  </div>
                </div>
              </div>

              {/* Row 2: Resume Bullet Line */}
              <div className="text-xs text-[var(--text-primary)] leading-relaxed font-sans pl-2">
                <span className="font-bold text-[var(--text-muted)] mr-2">•</span>
                <span className={!isHelping ? 'text-[var(--text-primary)] font-medium' : 'text-[var(--text-primary)]'}>
                  {item.original}
                </span>
              </div>

              {/* Row 3: Expanded Inline Before -> After Diff */}
              <AnimatePresence initial={false}>
                {isExpanded && (
                  <motion.div
                    className="overflow-hidden"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={reduceMotion ? { duration: 0 } : { duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="mt-3.5 pt-3 border-t border-[var(--border-default)] space-y-3">
                      {/* Recruiter Critique (What was weak in original) */}
                      {item.critique && (
                        <div className="p-2.5 rounded-lg bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-900/50 text-xs text-rose-900 dark:text-rose-200 space-y-0.5">
                          <span className="text-[11px] font-mono text-rose-700 dark:text-rose-400 flex items-center gap-1 font-semibold">
                            <WarningCircle size={13} weight="bold" /> Recruiter Critique:
                          </span>
                          <p className="leading-relaxed font-medium">
                            {item.critique}
                          </p>
                        </div>
                      )}

                      {/* Why This Rewrite Works & Strategic Recruiter Diff (Locked from Bullet #3 onwards when teaser is active) */}
                      <TeaserLockBlock
                        variant="inline-pill"
                        isLocked={isTeaserLocked && idx >= 2 && Boolean(item.rewritten && item.original !== item.rewritten)}
                        label="Unlock rewrite"
                        bookingUrl={bookingUrl}
                        onUnlock={onOpenUnlockModal}
                        contextLabel="Bullet Rewrite"
                      >
                        {/* Why This Rewrite Works (What was upgraded) */}
                        {(item.whyItWorks || item.why) && (
                          <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/50 text-xs text-emerald-900 dark:text-emerald-200 space-y-0.5 mb-3">
                            <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 flex items-center gap-1 font-semibold">
                              <CheckCircle size={13} weight="bold" /> Why This Rewrite Works:
                            </span>
                            <p className="leading-relaxed font-medium">
                              {item.whyItWorks || item.why}
                            </p>
                          </div>
                        )}

                        {/* Strategic Recruiter Rewrite with Clean Red-Cut -> Green-New Diff & CopyButton */}
                        {isHelping && (!item.rewritten || item.original === item.rewritten || item.keepAsIs) ? (
                          <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/50 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2 font-semibold">
                            <CheckCircle size={15} weight="fill" className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>✓ Strong bullet — keep as-is</span>
                          </div>
                        ) : item.rewritten && item.original !== item.rewritten ? (
                          <div className="p-3.5 bg-[var(--surface-sunken)] border border-[var(--border-default)] rounded-xl space-y-3">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-mono text-[#15803D] dark:text-emerald-400 flex items-center gap-1 font-semibold">
                                  <CheckCircle size={13} weight="bold" /> Strategic Recruiter Diff:
                                </span>
                                {item.evidenceStatus === 'CANDIDATE_CONFIRMED' && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 flex items-center gap-1">
                                    <CheckCircle size={10} weight="fill" /> Candidate Confirmed: {item.confirmedMetric}
                                  </span>
                                )}
                                {item.evidenceStatus === 'CALCULATED' && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 flex items-center gap-1">
                                    <CheckCircle size={10} weight="fill" /> Calculated Improvement: {item.confirmedMetric}
                                  </span>
                                )}
                                {item.metricSource === 'ai_calibrated' && item.evidenceStatus !== 'CANDIDATE_CONFIRMED' && item.evidenceStatus !== 'CALCULATED' && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20" title="Verify this calibrated benchmark before your interview">
                                    Suggested benchmark — verify before interview
                                  </span>
                                )}
                              </div>
                              <CopyButton
                                text={cleanRewriteText(item.rewritten)}
                                label="Copy Rewrite"
                                copiedLabel="Copied"
                                showLabel={true}
                                variant="secondary"
                                size="sm"
                              />
                            </div>
                            <DiffReview
                              changes={[
                                {
                                  id: item.bulletId || String(idx),
                                  label: 'Bullet Rewrite',
                                  before: item.original,
                                  after: item.rewritten,
                                },
                              ]}
                              mode="words"
                              readOnly={true}
                              title="Before → After Word Diff"
                            />

                            {/* Highlighted AFTER Bullet + What We Added Callout */}
                            {(() => {
                              const metrics = Array.isArray(item.addedMetrics) ? item.addedMetrics.filter((x) => typeof x === 'string' && x.trim()) : []
                              const keywords = Array.isArray(item.addedKeywords) ? item.addedKeywords.filter((x) => typeof x === 'string' && x.trim()) : []
                              const focus = typeof item.focusNote === 'string' ? item.focusNote : (typeof item.whyItWorks === 'string' ? item.whyItWorks : '')
                              if (metrics.length === 0 && keywords.length === 0 && !focus) return null

                              const tokens = [
                                ...metrics.map((m) => ({ text: m, kind: 'metric' })),
                                ...keywords.map((k) => ({ text: k, kind: 'keyword' })),
                              ].sort((a, b) => b.text.length - a.text.length)

                              let segments = [{ str: item.rewritten, kind: null }]
                              for (const tok of tokens) {
                                const nextSegments = []
                                const escaped = tok.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
                                const re = new RegExp(`(${escaped})`, 'gi')
                                for (const seg of segments) {
                                  if (seg.kind) {
                                    nextSegments.push(seg)
                                    continue
                                  }
                                  const parts = seg.str.split(re)
                                  for (const p of parts) {
                                    if (!p) continue
                                    if (p.toLowerCase() === tok.text.toLowerCase()) {
                                      nextSegments.push({ str: p, kind: tok.kind })
                                    } else {
                                      nextSegments.push({ str: p, kind: null })
                                    }
                                  }
                                }
                                segments = nextSegments
                              }

                              return (
                                <div className="space-y-2.5 pt-2 border-t border-[var(--border-subtle)]">
                                  {(metrics.length > 0 || keywords.length > 0) && (
                                    <div className="p-2.5 rounded-lg bg-emerald-500/5 border border-emerald-500/20 text-xs text-[var(--text-primary)] leading-relaxed">
                                      <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-400 block mb-1 font-semibold">
                                        Highlighted Rewritten Bullet (Ready to Copy):
                                      </span>
                                      {segments.map((seg, sIdx) =>
                                        seg.kind === 'metric' ? (
                                          <mark key={sIdx} className="bg-amber-500/20 text-amber-800 dark:text-amber-300 px-1 rounded font-semibold">
                                            {seg.str}
                                          </mark>
                                        ) : seg.kind === 'keyword' ? (
                                          <mark key={sIdx} className="bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 underline decoration-emerald-500/70 underline-offset-2 px-1 rounded font-semibold">
                                            {seg.str}
                                          </mark>
                                        ) : (
                                          <span key={sIdx}>{seg.str}</span>
                                        )
                                      )}
                                    </div>
                                  )}

                                  <div className="p-2.5 rounded-lg bg-[var(--surface-base)] border border-[var(--border-default)] text-xs space-y-1.5">
                                    <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)] font-semibold block">
                                      What We Added (Verify Before Sending)
                                    </span>
                                    {metrics.length > 0 && (
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="font-semibold text-amber-700 dark:text-amber-400">Added Metrics:</span>
                                        {metrics.map((m, mIdx) => (
                                          <span key={mIdx} className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30">
                                            {m}
                                          </span>
                                        ))}
                                        <span className="text-[11px] text-[var(--text-muted)]">Confirm or adjust with your exact number</span>
                                      </div>
                                    )}
                                    {keywords.length > 0 && (
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">Added Keywords:</span>
                                        {keywords.map((k, kIdx) => (
                                          <span key={kIdx} className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30">
                                            {k}
                                          </span>
                                        ))}
                                        <span className="text-[11px] text-[var(--text-muted)]">Keep only if you used this here</span>
                                      </div>
                                    )}
                                    {focus && (
                                      <p className="text-[11px] text-[var(--text-secondary)]">
                                        <span className="font-semibold text-[var(--text-primary)]">Focus: </span>
                                        {focus}
                                      </p>
                                    )}
                                  </div>
                                </div>
                              )
                            })()}
                          </div>
                        ) : !isHelping ? (
                          <div className="p-3 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border-default)] text-xs text-[var(--text-secondary)] flex items-center justify-between">
                            <span className="font-mono text-xs text-[var(--text-muted)]">
                              Formula recommendation: Lead with an active ownership verb and quantified scale.
                            </span>
                            <CopyButton
                              text={item.original}
                              label="Copy Original"
                              copiedLabel="Copied"
                              showLabel={true}
                              variant="secondary"
                              size="sm"
                            />
                          </div>
                        ) : null}
                      </TeaserLockBlock>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )
        })}

        {(() => {
          if (!isTeaserLocked) return null
          const lockedHurting = filteredBullets.filter((b) => b.locked)
          if (lockedHurting.length === 0) return null
          return (
            <div className="pt-4 mt-2 relative">
              <div className="space-y-3 pointer-events-none select-none" aria-hidden="true">
                {lockedHurting.slice(0, 3).map((_, sIdx) => (
                  <div
                    key={sIdx}
                    className="p-3.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-sunken)]/60 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="h-5 w-24 bg-slate-200/80 dark:bg-[#102118] animate-none rounded" />
                      <div className="flex gap-1.5">
                        <div className="h-5 w-14 bg-slate-200/80 dark:bg-[#102118] animate-none rounded" />
                        <div className="h-5 w-14 bg-slate-200/80 dark:bg-[#102118] animate-none rounded" />
                      </div>
                    </div>
                    <div className="h-4 w-11/12 bg-slate-200/80 dark:bg-[#102118] animate-none rounded" />
                    <div className="h-4 w-3/4 bg-slate-200/80 dark:bg-[#102118] animate-none rounded" />
                  </div>
                ))}
              </div>
              <div className="mt-3 flex justify-center">
                <button
                  type="button"
                  onClick={() => {
                    if (typeof onOpenUnlockModal === 'function') {
                      onOpenUnlockModal(`${lockedHurting.length} Hurting Bullet Audits & Rewrites`)
                      return
                    }
                    const el = document.getElementById('next-action')
                    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
                    else if (bookingUrl && safeHref(bookingUrl) !== '#') window.open(safeHref(bookingUrl), '_blank', 'noopener,noreferrer')
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[var(--surface-card)] border border-[var(--border-default)] hover:border-[var(--primary)] text-[var(--text-primary)] text-xs font-semibold shadow-sm transition-colors duration-150 cursor-pointer"
                >
                  <LockKey size={13} weight="bold" className="text-[var(--primary)]" />
                  <span>
                    Unlock remaining {lockedHurting.length} hurting bullet audit{lockedHurting.length === 1 ? '' : 's'} &amp; rewrites →
                  </span>
                </button>
              </div>
            </div>
          )
        })()}
      </div>
    </div>
  )
}
