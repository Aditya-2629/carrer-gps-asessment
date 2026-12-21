import React from 'react'
import {
  Document,
  Page,
  View,
  Text,
  Svg,
  Defs,
  LinearGradient,
  Stop,
  Rect,
  Circle,
  Line,
  Polygon,
  Path,
  G,
  Image,
  Link,
  StyleSheet,
  Font,
} from '@react-pdf/renderer'

// Import Verified Brand & Scene Assets
import craftureLogo from '../../assets/images/crafture-logo.jpg'
import pdfHeroBanner from '../../assets/images/pdf-hero-banner.png'
import pdfCtaBanner from '../../assets/images/pdf-cta-banner.jpg'
import { getCareerHealthAxes, resolveFourPillars, resolveTopPriorities } from '../../lib/reportMetrics'

// Disable automatic hyphenation across the entire document to avoid awkward "En-gineer" splits
Font.registerHyphenationCallback((word) => [word])

/**
 * Sanitizes Unicode characters that break in standard Helvetica (PDF Type 1 fonts).
 * Replaces non-ASCII symbols with clean ASCII characters (e.g. >= instead of broken "e").
 */
function sanitizeAscii(str) {
  if (!str || typeof str !== 'string') return ''
  return str
    .replace(/[≥]/g, '>=')
    .replace(/[≤]/g, '<=')
    .replace(/[→]/g, '->')
    .replace(/[←]/g, '<-')
    .replace(/[↔]/g, '<->')
    .replace(/[—–]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[•▪·]/g, '*')
    .replace(/[…]/g, '...')
}

function safeStr(val, fallback = '') {
  if (val === null || val === undefined) return fallback
  let s = ''
  if (typeof val === 'string') s = val.trim() || fallback
  else if (typeof val === 'number') s = String(val)
  else if (Array.isArray(val)) s = val.map((v) => safeStr(v)).filter(Boolean).join(', ') || fallback
  else if (typeof val === 'object') {
    s = val.title || val.text || val.description || val.action || val.headline || val.name || fallback
  } else {
    s = fallback
  }
  return sanitizeAscii(s)
}

function formatNum(num) {
  const n = Number(num)
  if (isNaN(n)) return '0'
  return n.toLocaleString('en-US')
}

function toPdfPointers(candidates = [], fallbackText = '', extraFallbacks = []) {
  const out = []
  const pushClean = (val) => {
    const s = safeStr(val)
    if (s && s.length > 3 && !out.includes(s) && out.length < 3) out.push(s)
  }
  for (const cand of candidates) {
    if (Array.isArray(cand)) {
      for (const item of cand) pushClean(item)
    }
  }
  if (out.length < 3 && fallbackText) {
    const split = safeStr(fallbackText)
      .split(/(?<=[.!?])\s+|\s*;\s*|\n+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 4)
    for (const part of split) pushClean(part)
  }
  for (const fb of extraFallbacks) {
    pushClean(fb)
  }
  return out.filter(Boolean).slice(0, 3)
}

function isTrueQuantifiedPdf(text) {
  if (!text || typeof text !== 'string') return false
  const clean = text
    .replace(/\b(?:react|angular|vue|python|d3|node|es|oauth|jwt|html|css|java|ecma|c\+\+|c#|dot net|\.net)\.?\s*\d+(?:\.\d+)?\b/gi, '')
    .replace(/\bv\d+(?:\.\d+)?\b/gi, '')
    .replace(/\b(?:19|20)\d{2}\b/g, '')

  if (/\d+(?:\.\d+)?%/.test(clean)) return true
  if (/\b\d+(?:\.\d+)?[xX]\b/.test(clean)) return true
  if (/(?:(?:[\$€£₹]|(?:Rs\.?|INR|CAD|AUD)\s*)\s*[\d,]+(?:\.\d+)?(?:\s*[kmb]\b|\s*million|\s*billion|\s*lakhs?|\s*crores?)?|\b[\d,]+(?:\.\d+)?\s*(?:lakhs?|crores?)\s*(?:INR|Rs\.?)?\b)/i.test(clean)) return true
  if (/\b\d+(?:\.\d+)?\+?\s*(?:(?:manual|working|analytical|engineering|operational|labor)\s+)?(?:ms|milliseconds?|seconds?|sec|mins?|minutes?|hours?|hrs?|days?|weeks?|months?)\b/i.test(clean)) return true
  if (/\b\d+\s*(?:hours?|hrs?|days?|weeks?|mins?|minutes?)\s*(?:to|–|-)\s*(?:under\s+)?\d+\s*(?:hours?|hrs?|days?|weeks?|mins?|minutes?|seconds?|ms)\b/i.test(clean)) return true
  if (/\b\d+(?:,\d{3})*(?:\.\d+)?\s*(?:k|m|million|billion)\+?/i.test(clean)) return true
  if (/\b\d+(?:,\d{3})*\+?(?:-(?:person|member|engineer|developer|query|model|tool|node|cluster|pipeline|report|server|table))?\s*(?:users|qps|rps|tps|events|requests|records|rows|bank employees|employees|clients|customers|patients|queries|reports|dashboards|features|releases|deployments|transactions|microservices|services|endpoints|tables|models|cves|vulnerabilities|tickets|bugs|defects|test cases|builds|pipelines|nodes|clusters|servers|containers|pods|members|engineers|developers|analysts|people|beds|team|accounts|leads|subscribers)\b/i.test(clean)) return true
  if (/\b(?:\d+\s*-\s*person(?:\s+team)?|team\s+of\s+\d+|led\s+\d+\s+(?:engineers|developers|people|analysts|members))\b/i.test(clean)) return true
  if (/\b\d{2,}\+?\s+(?:production|enterprise|distributed|active|concurrent|client|bed)\b/i.test(clean)) return true
  if (/\bwcag\s*(?:2\.[012]|2\s*aa)\b/i.test(clean)) return true

  return false
}

/**
 * Computes polygon points for regular 6-axis radar charts.
 */
function getRadarCoords(cx, cy, R, scores) {
  return scores.map((s, i) => {
    const angle = -Math.PI / 2 + (i * Math.PI / 3)
    const clamped = Math.max(0, Math.min(100, Number(s) || 0))
    const r = R * (clamped / 100)
    const x = (cx + r * Math.cos(angle)).toFixed(2)
    const y = (cy + r * Math.sin(angle)).toFixed(2)
    return `${x},${y}`
  }).join(' ')
}

/**
 * Unified Editorial Banner with guaranteed non-overlapping 2-column flex row layout.
 * Left: Children copy/meta/pills (width: '50%')
 * Right: Crisp scene illustration (width: '48%', objectFit: 'contain')
 */
function EditorialBanner({
  imageSrc,
  children,
  style = {},
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 10,
        padding: 18,
        gap: 14,
        marginBottom: 8,
        ...style,
      }}
      wrap={false}
    >
      <View
        style={{
          width: '50%',
          flexDirection: 'column',
          gap: 6,
        }}
      >
        {children}
      </View>

      {imageSrc && (
        <View
          style={{
            width: '46%',
            alignItems: 'flex-end',
            justifyContent: 'center',
          }}
        >
          <Image
            src={imageSrc}
            style={{
              width: 210,
              height: 150,
              objectFit: 'contain',
            }}
          />
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  page: {
    paddingTop: 40,
    paddingBottom: 40,
    paddingHorizontal: 32,
    backgroundColor: '#FFFFFF',
    fontFamily: 'Helvetica',
    fontSize: 8.5,
    color: '#0F172A',
  },
  header: {
    position: 'absolute',
    top: 18,
    left: 32,
    right: 32,
    height: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  headerLeft: {
    fontSize: 7.5,
    fontFamily: 'Helvetica-Bold',
    color: '#15803D',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  headerRight: {
    fontSize: 7.5,
    color: '#64748B',
  },
  footer: {
    position: 'absolute',
    bottom: 18,
    left: 32,
    right: 32,
    height: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  footerLeft: {
    fontSize: 7.5,
    color: '#64748B',
  },
  footerRight: {
    fontSize: 7.5,
    fontFamily: 'Helvetica-Bold',
    color: '#64748B',
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    marginBottom: 5,
    paddingBottom: 3,
    borderBottomWidth: 1,
    borderBottomColor: '#CBD5E1',
  },
  sectionTitle: {
    fontSize: 10.5,
    fontFamily: 'Helvetica-Bold',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  sectionTag: {
    fontSize: 6.5,
    fontFamily: 'Helvetica-Bold',
    color: '#15803D',
    backgroundColor: '#F0FDF4',
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 3,
  },
  card: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 4,
    padding: 8,
    marginBottom: 5,
  },
  cardHighlighted: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 4,
    padding: 8,
    marginBottom: 5,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  grid2: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 5,
  },
  col2: {
    flex: 1,
  },
  grid3: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 5,
  },
  col3: {
    flex: 1,
  },
  grid4: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 5,
  },
  col4: {
    flex: 1,
  },
  kpiTile: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 4,
    paddingVertical: 8,
    paddingHorizontal: 7,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'column',
    gap: 4,
  },
  kpiTileLabel: {
    fontSize: 6.5,
    lineHeight: 1.2,
    fontFamily: 'Helvetica-Bold',
    color: '#64748B',
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  kpiTileVal: {
    fontSize: 11.5,
    lineHeight: 1.25,
    fontFamily: 'Helvetica-Bold',
    color: '#0F172A',
    marginVertical: 2,
  },
  kpiTileSub: {
    fontSize: 6.5,
    lineHeight: 1.2,
    color: '#94A3B8',
    marginTop: 1,
  },
  tagPass: {
    fontSize: 6.5,
    fontFamily: 'Helvetica-Bold',
    color: '#16A34A',
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 2,
  },
  tagWarn: {
    fontSize: 6.5,
    fontFamily: 'Helvetica-Bold',
    color: '#D97706',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 2,
  },
  tagCritical: {
    fontSize: 6.5,
    fontFamily: 'Helvetica-Bold',
    color: '#DC2626',
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 2,
  },
  tagNeutral: {
    fontSize: 6.5,
    fontFamily: 'Helvetica-Bold',
    color: '#475569',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 2,
  },
  barTrack: {
    height: 5,
    backgroundColor: '#E2E8F0',
    borderRadius: 2.5,
    overflow: 'hidden',
    marginTop: 2,
    marginBottom: 2,
    flexDirection: 'row',
  },
  dayCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 4,
    padding: 6,
    marginBottom: 4,
    flexDirection: 'column',
    gap: 2,
  },
  milestoneCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 4,
    padding: 7,
    flexDirection: 'column',
    gap: 3,
  },
  bulletBentoCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 4,
    padding: 7,
    marginBottom: 5,
  },
  diffOriginalCard: {
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
    borderLeftWidth: 3,
    borderLeftColor: '#F43F5E',
    padding: 6,
    borderRadius: 3,
  },
  diffRewrittenCard: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderLeftWidth: 3,
    borderLeftColor: '#22C55E',
    padding: 6,
    borderRadius: 3,
  },
  monoText: {
    fontFamily: 'Courier',
    fontSize: 7.2,
    color: '#1E293B',
    lineHeight: 1.3,
  },
  monoBold: {
    fontFamily: 'Courier-Bold',
    fontSize: 7.2,
    color: '#166534',
    lineHeight: 1.3,
  },
  chipVerified: {
    fontSize: 6.8,
    fontFamily: 'Helvetica-Bold',
    color: '#16A34A',
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 3,
  },
  chipSkillsOnly: {
    fontSize: 6.8,
    fontFamily: 'Helvetica-Bold',
    color: '#D97706',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 3,
  },
  chipMissing: {
    fontSize: 6.8,
    fontFamily: 'Helvetica-Bold',
    color: '#DC2626',
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 3,
  },
  aboutPillar: {
    backgroundColor: '#FFFFFF',
    padding: 6,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  aboutPillarLabel: {
    fontSize: 6.5,
    fontFamily: 'Helvetica-Bold',
    color: '#15803D',
    letterSpacing: 0.4,
  },
  aboutPillarText: {
    fontSize: 7.3,
    color: '#334155',
    marginTop: 1,
    lineHeight: 1.3,
  },
})

export default function CareerReportPdf({ reportData = {} }) {
  // Candidate & Target Role Identification
  const candidateName = safeStr(
    reportData?.resume_json?.candidate?.name ||
    reportData?.resume_agent?.candidateSnapshot?.name ||
    reportData?.resume_json?.candidate_name ||
    reportData?.user_answers?.name,
    'Candidate'
  )

  const targetRole = safeStr(
    reportData?.resume_agent?.candidateSnapshot?.targetRole ||
    reportData?.targetRole ||
    reportData?.target_role ||
    reportData?.resume_json?.target_role ||
    reportData?.user_answers?.targetRole,
    'Software Engineer'
  )

  const reportDate = new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })

  // 1. Overall & Pillar Scores via Canonical Metric Resolver
  const healthMetrics = getCareerHealthAxes(reportData)
  const { resume25, linkedin25, outbound25, interview25, overallScore, isPartialScore } = resolveFourPillars(reportData)
  const radarAxes = healthMetrics.axes
  // Null axis = not measured: geometry collapses to centre and the label
  // says "not provided" instead of inventing a percentage.
  const radarScores = radarAxes.map((a) => a.current ?? 0)
  const targetScores = radarAxes.map((a) => a.target ?? 0)
  const axisLabel = (a) => (a?.current == null ? `${a?.subject} — not provided` : `${a?.subject} ${a?.current}%`)

  const scoreLabel = overallScore == null ? 'Insufficient Data' : overallScore >= 75 ? 'Strong' : overallScore >= 50 ? 'Developing' : 'Emerging'

  const pResume = resume25
  const pLinkedin = linkedin25
  const pOutbound = outbound25
  const pInterview = interview25

  // 2. 90-Day Funnel Metrics
  const answers = reportData?.user_answers || reportData?.answers || {}
  const funnelStages = reportData?.funnel_stages || {}
  const f90 = answers.funnel90d || {}

  const apps30d = Number(answers.apps30d || answers.applications_count || 0)
  const totalApps90d = Number(
    funnelStages.applications90d ??
    f90.applications90d ??
    answers.applications90d ??
    (apps30d > 0 ? apps30d * 3 : Number(funnelStages.applications_count || 0))
  )

  const screens = Number(funnelStages.recruiterScreens ?? f90.recruiterScreens ?? answers.recruiterScreens ?? 0)
  const assessments = Number(funnelStages.assessments ?? f90.assessments ?? answers.assessments ?? 0)
  const aiInterviews = Number(funnelStages.aiInterviews ?? f90.aiInterviews ?? answers.aiInterviews ?? 0)
  const screensAndAssessments = screens + assessments + aiInterviews
  const techs = Number(funnelStages.technicalRounds ?? f90.technicalRounds ?? answers.technicalRounds ?? 0)
  const finals = Number(funnelStages.finalRounds ?? f90.finalRounds ?? answers.finalRounds ?? 0)
  const offers = Number(funnelStages.offers ?? f90.offers ?? answers.offers ?? 0)

  const screenRate = totalApps90d > 0 ? ((screens / totalApps90d) * 100).toFixed(1) : '0.0'
  const techPassRate = screens > 0 ? ((techs / screens) * 100).toFixed(1) : '0.0'
  const finalPassRate = techs > 0 ? ((finals / techs) * 100).toFixed(1) : '0.0'
  const offerRate = finals > 0 ? ((offers / finals) * 100).toFixed(1) : '0.0'

  const numScreenRate = Number(screenRate) || 0
  const numTechPassRate = Number(techPassRate) || 0
  const numTechFinalRate = Number(finalPassRate) || 0

  // Deterministic 4-Phase State Machine: always pick the earliest stage below its benchmark
  const screenBelowBenchmark = totalApps90d > 0 && numScreenRate < 5.0
  const techBelowBenchmark = screens > 0 && numTechPassRate < 40.0
  const finalBelowBenchmark = techs > 0 && numTechFinalRate < 35.0
  const earliestBelowBenchmarkPhaseId = screenBelowBenchmark
    ? 1
    : techBelowBenchmark
    ? 2
    : finalBelowBenchmark
    ? 3
    : null

  const fallbackPhaseId = Number(
    reportData?.phase?.id ??
    reportData?.bottleneckStageId ??
    reportData?.funnel_stages?.bottleneckStageId ??
    (finals >= 5
      ? 4
      : (techs > 16 || (techs >= 16 && finals >= 4))
      ? 3
      : (screensAndAssessments >= 36 || techs >= 13)
      ? 2
      : 1)
  )
  const resolvedPhaseId = earliestBelowBenchmarkPhaseId !== null ? earliestBelowBenchmarkPhaseId : fallbackPhaseId

  const currentPhaseId = Math.max(1, Math.min(4, resolvedPhaseId))
  const currentPhaseShort = currentPhaseId === 1
    ? 'Resume -> Screen'
    : currentPhaseId === 2
    ? 'Screen -> Tech'
    : currentPhaseId === 3
    ? 'Tech -> Final'
    : 'Final -> Offer'

  const currentPhaseName = `Phase ${currentPhaseId}: ${currentPhaseShort}`
  const isPhase2Healthy = currentPhaseId >= 2 && !screenBelowBenchmark

  // Dynamic targets calculated relative to candidate's actual numbers
  const targetCallbackRate = Math.min(25, Math.max(5, Math.ceil(numScreenRate * 1.35)))
  const targetScreenToTech = Math.min(85, Math.max(40, Math.ceil(numTechPassRate * 1.25)))

  // Primary Bottleneck & Phase Identification
  const phase = reportData?.phase || {
    shortName: currentPhaseShort,
    name: currentPhaseName,
    metricGoal: isPhase2Healthy ? `Target technical pass rate >= ${targetScreenToTech}%.` : `Achieve >= ${targetCallbackRate}% application-to-screen conversion.`,
  }
  const bottleneck = reportData?.primary_bottleneck || {
    title: reportData?.critical_issues?.[0]?.title || (isPhase2Healthy ? 'Recruiter Screen to Technical Handoff Friction' : 'Application Filtering & Low Screen Velocity'),
    whyItMatters: isPhase2Healthy
      ? 'Resume is clearing ATS filters, but conversation drops before live technical rounds.'
      : 'Recruiters scan resumes in under 10 seconds. Missing target keywords and unquantified achievements cause automated ATS drop-off.',
    evidence: isPhase2Healthy
      ? `Technical pass rate is ${techPassRate}% despite healthy ${screenRate}% screening callback rate.`
      : 'High application volume yielding below-benchmark recruiter callbacks.',
  }

  const bookingUrl =
    reportData?.callBookingUrl ||
    reportData?.teaserSettings?.bookingUrl ||
    reportData?.strategy_call_url ||
    reportData?.booking_url ||
    'https://superprofile.bio/bookings/crafture?sessionId=678f9349e36a40199ee74cbe'
  const rawWaStr = String(
    reportData?.whatsappCtaNumber || reportData?.teaserSettings?.whatsappNumber || ''
  ).trim()
  let cleanWaNum = rawWaStr.replace(/\D/g, '')
  if (rawWaStr.startsWith('00')) {
    cleanWaNum = cleanWaNum.slice(2)
  } else if (!rawWaStr.startsWith('+') && cleanWaNum.length === 10) {
    cleanWaNum = /^[6-9]/.test(cleanWaNum) ? `91${cleanWaNum}` : `1${cleanWaNum}`
  }
  const waMsg = `Hi Crafture team, I'm ${candidateName} targeting ${targetRole}${overallScore == null ? '' : ` (Career Health Score: ${overallScore == null ? '—' : overallScore}/100${isPartialScore ? ', partial — some data not provided' : ''})`} and would like to unlock my complete Career GPS Report.`
  const whatsappUrl = cleanWaNum
    ? `https://wa.me/${cleanWaNum}?text=${encodeURIComponent(waMsg)}`
    : `https://wa.me/?text=${encodeURIComponent(waMsg)}`

  const isReportUnlocked = Boolean(reportData?.reportUnlocked) && !Boolean(reportData?.__teaserRedacted)
  const socialLinksConfig = reportData?.socialLinksConfig || reportData?.teaserSettings?.socialLinksConfig || null
  const socialMasterEnabled = Boolean(socialLinksConfig?.enabled)
  const showCommunityCta =
    socialMasterEnabled &&
    Boolean(socialLinksConfig?.communityEnabled) &&
    Boolean(String(socialLinksConfig?.communityUrl || '').trim())
  const communityLabel = String(socialLinksConfig?.communityLabel || 'Join Our Community').trim() || 'Join Our Community'
  const communityUrl = String(socialLinksConfig?.communityUrl || '').trim()
  const rawSocialItems = Array.isArray(socialLinksConfig?.items)
    ? socialLinksConfig.items
    : socialLinksConfig?.items && typeof socialLinksConfig.items === 'object'
      ? Object.values(socialLinksConfig.items)
      : []
  const activeSocialItems = socialMasterEnabled
    ? rawSocialItems.filter((i) => i?.enabled && String(i?.url || '').trim())
    : []
  const rawPhotoCandidate =
    reportData?.resolvedLinkedinPhotoDataUri ||
    reportData?.linkedin_agent?.profilePic ||
    reportData?.linkedin_agent?.avatarUrl ||
    reportData?.linkedinActivityData?.profilePic ||
    reportData?.linkedinActivityData?.avatarUrl ||
    null
  const safeLinkedinPhoto =
    typeof rawPhotoCandidate === 'string' &&
    (/^data:image\/(png|jpeg|jpg);base64,/i.test(rawPhotoCandidate) ||
      /^https?:\/\/.+\.(png|jpe?g)(\?.*)?$/i.test(rawPhotoCandidate))
      ? rawPhotoCandidate
      : null
  const linkedinProfileUrl =
    reportData?.linkedin_agent?.profileUrl ||
    reportData?.user_answers?.linkedin ||
    reportData?.linkedinUrl ||
    ''
  const linkedinScoreVal =
    reportData?.linkedin_agent?.score ??
    reportData?.linkedin_score ??
    null
  const candidateInitials = String(candidateName || 'C')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'C'

  // Top 3 Prioritized Actions (shared with Web Report via resolveTopPriorities)
  const resolvedPriorities = resolveTopPriorities(reportData)
  const priorityActions = resolvedPriorities.length > 0
    ? resolvedPriorities
    : [
        { priority: 1, title: 'Quantify Experience Bullets', action: 'Restructure top achievement bullets using STAR Method with hard metrics.', reason: 'Increases recruiter scan velocity and interview conversion.' },
        { priority: 2, title: 'Align Technical Keywords to Market', action: 'Incorporate verified domain tools into both Experience and Skills clusters.', reason: 'Matches recruiter Boolean search strings and ATS filters.' },
        { priority: 3, title: 'Optimize LinkedIn Headline & About', action: 'Deploy proof-first headline and 4-part value narrative to boost inbound recruiter discovery.', reason: 'Improves semantic ranking on LinkedIn Recruiter searches.' },
      ]

  // Candidate canonical resume and top stack
  const canonicalResume = reportData?.resume_json || reportData?.resume_agent?.canonicalResume || {}
  const rawCandidateSkills = (Array.isArray(canonicalResume?.skills) ? canonicalResume.skills : (Array.isArray(canonicalResume?.top_skills) ? canonicalResume.top_skills : []))
    .map((s) => (typeof s === 'string' ? s : s?.name || s?.skill || ''))
    .filter(Boolean)
  const topCandidateStack = rawCandidateSkills.slice(0, 6).join(', ')

  // Dynamic Action Plan (7-Day & 30/60/90)
  const isRedacted = Boolean(reportData?.__teaserRedacted)
  const actionPlan = reportData?.dynamic_action_plan || reportData?.action_plan || {}
  const sevenDayTasks = (Array.isArray(actionPlan.sevenDayQuickPlan) && actionPlan.sevenDayQuickPlan.length > 0)
    ? actionPlan.sevenDayQuickPlan.slice(0, 7)
    : (Array.isArray(reportData?.sevenDayQuickPlan) && reportData.sevenDayQuickPlan.length > 0)
    ? reportData.sevenDayQuickPlan.slice(0, 7)
    : isRedacted
    ? [{ locked: true, lockedReason: 'Locked - Book Free 1:1 Call to Unlock' }]
    : [
        {
          day: 1,
          title: 'Target Keyword & Skills-Only Evidence Audit',
          action: topCandidateStack
            ? `Audit your experience bullets against target job descriptions for ${targetRole} to weave unevidenced skills (${topCandidateStack}) directly into bullet outcomes.`
            : `Audit your experience bullets against target job descriptions for ${targetRole} to ensure all declared skills are evidenced with concrete deliverables.`,
          deliverable: 'Keyword-Mapped Experience Matrix',
          metricTarget: 'Target skills evidenced in bullets',
        },
        {
          day: 2,
          title: 'STAR Method Bullet Overhaul (Phase 2 Recovery)',
          action: `Rewrite your weakest unquantified work bullets using Accomplished [X] as measured by [Y] by doing [Z] syntax. Anchor each deliverable with scope, throughput, or operational metrics.`,
          deliverable: 'Quantified Core Experience Bullets',
          metricTarget: '100% rewritten bullets with verified KPIs',
        },
        {
          day: 3,
          title: 'Executive Summary & Single-Column ATS Calibration',
          action: `Replace generic summary text with a role-aligned positioning pitch anchored on ${targetRole}. Strip multi-column grids or merged contact headers so ATS parsers index 100% cleanly.`,
          deliverable: 'ATS-Safe Single-Column Resume',
          metricTarget: '0 parser errors / 100% field extraction',
        },
        {
          day: 4,
          title: 'LinkedIn Headline SEO & About Hook Rewrite',
          action: `Deploy a recruiter-searchable headline leading with "${targetRole}" and core technical domain. Publish a story-driven About narrative with verified career milestones.`,
          deliverable: 'SEO-Indexed Headline & About Narrative',
          metricTarget: 'Recruiter search appearance lift',
        },
        {
          day: 5,
          title: 'LinkedIn Featured Section & Skills Bank Expansion',
          action: `Populate your LinkedIn Featured section with flagship architecture case studies, repositories, or project deliverables aligned with ${targetRole}.`,
          deliverable: 'Featured Case Studies + Aligned Skills Bank',
          metricTarget: 'Featured media & skills populated',
        },
        {
          day: 6,
          title: 'Targeted Hiring Manager Outbound Sprint',
          action: `Build a focused list of 25 engineering managers and recruiters hiring for ${targetRole}. Send concise, achievement-led connection notes referencing verified project wins.`,
          deliverable: '25-Lead Hiring Manager Tracker',
          metricTarget: '15+ direct manager outreach DMs sent',
        },
        {
          day: 7,
          title: 'Phase 2 Funnel Audit & Technical Defense Prep',
          action: isPhase2Healthy
            ? `Review technical round feedback for ${targetRole}. Document failure-mode recovery stories and operational benchmarks so live panel rounds convert consistently.`
            : `Audit your application conversion funnel across your first 20 tailored applications for ${targetRole}. Double down on direct referral channels and refine bullet hooks where screens lag.`,
          deliverable: '7-Day Funnel & Defense Calibration Log',
          metricTarget: isPhase2Healthy ? `Technical pass rate >= ${targetScreenToTech}%` : `Phase 2 callback >= ${targetCallbackRate}%`,
        },
      ]

  const rawMilestonePathway = (Array.isArray(actionPlan.milestonePathway) && actionPlan.milestonePathway.length > 0)
    ? actionPlan.milestonePathway.slice(0, 3)
    : (Array.isArray(reportData?.milestonePathway) && reportData.milestonePathway.length > 0)
    ? reportData.milestonePathway.slice(0, 3)
    : (Array.isArray(actionPlan.pathway30_60_90) && actionPlan.pathway30_60_90.length > 0)
    ? actionPlan.pathway30_60_90.slice(0, 3)
    : (Array.isArray(reportData?.strategicRoadmap) && reportData.strategicRoadmap.length > 0)
    ? reportData.strategicRoadmap.slice(0, 3)
    : [
        {
          period: '30 Days',
          stage: isPhase2Healthy ? 'Screening Retention & Technical Loop Launch' : 'Phase 2 Callback Recovery (0.1% -> 5%+)',
          goal: isPhase2Healthy
            ? `Sustain your ${screenRate}% screening callback while preparing technical architecture walkthroughs and direct manager outreach for ${targetRole}.`
            : `Eliminate Phase 2 ATS drop-offs by quantizing weak bullets, evidencing core ${targetRole} skills, populating LinkedIn Featured, and running direct manager outreach.`,
          deliverable: 'Quantified ATS Resume + Featured LinkedIn + 60 Manager DMs',
          successSignal: isPhase2Healthy ? `Screening maintained at ${screenRate}%+` : `Phase 2 callback >= 5.0%`,
        },
        {
          period: '60 Days',
          stage: 'Technical Panel Interviews & Pipeline Speed',
          goal: `Convert >= ${targetScreenToTech}% of recruiter screens into technical panels by rehearsing architecture trade-offs and 5 STAR ownership stories across active interview pipelines.`,
          deliverable: 'System Design Blueprints + 3+ Active Technical Loops',
          successSignal: `Screen-to-tech conversion >= ${targetScreenToTech}%`,
        },
        {
          period: '90 Days',
          stage: 'Final Onsite Closing & Pay Negotiation',
          goal: 'Advance through final rounds across active opportunities, benchmark total pay bands, and negotiate terms from a position of multiple offers.',
          deliverable: 'Written Competitive Offer & Total Comp Benchmark',
          successSignal: 'Accepted offer at target compensation band',
        },
      ]
  const milestonePathway = isRedacted
    ? rawMilestonePathway.map((m, idx) =>
        idx === 0 ? m : { locked: true, lockedReason: m?.lockedReason || 'Locked - Book Free 1:1 Call to Unlock' }
      )
    : rawMilestonePathway

  // 4. Resume Deep Diagnosis Data
  const resumeAgent = reportData?.resume_agent || {}
  const resumeDashboard = resumeAgent.dashboard || {}

  const rawAudit = resumeAgent.sectionAudit || resumeDashboard.sectionAudit || reportData?.resume_agent?.sectionAudit || null
  const bulletAuditList = (Array.isArray(resumeDashboard?.bulletAudit) && resumeDashboard.bulletAudit.length > 0)
    ? resumeDashboard.bulletAudit
    : (Array.isArray(reportData?.bullet_rewrites) ? reportData.bullet_rewrites : [])
  const totalExpCount = resumeDashboard?.quantification?.totalBullets ||
                        resumeDashboard?.bulletStats?.totalBullets ||
                        resumeAgent?.quantification?.totalBullets ||
                        bulletAuditList.length ||
                        (Array.isArray(canonicalResume?.experiences)
                          ? canonicalResume.experiences.reduce((sum, e) => sum + (e.bullets?.length || 0), 0)
                          : 0)
  const quantCount = resumeDashboard?.quantification?.quantifiedBullets ??
                     resumeDashboard?.bulletStats?.quantifiedBullets ??
                     resumeAgent?.quantification?.quantifiedBullets ??
                     bulletAuditList.filter((b) => b.hasQuantifier || b.status === 'pass' || isTrueQuantifiedPdf(b.text || b.originalText || b.original || '')).length

  let resumeSectionAudit = {}
  if (rawAudit && typeof rawAudit === 'object' && Object.keys(rawAudit).length > 0) {
    resumeSectionAudit = JSON.parse(JSON.stringify(rawAudit))
  } else {
    const expDensity = totalExpCount > 0 ? quantCount / totalExpCount : 0
    resumeSectionAudit = {
      headerAndContact: { name: 'Header & Contact Parsing', score10: 10, status: 'pass', hurtingReason: null, requiredImprovement: 'Format contact info as a clean single line at the top: Name | Location | Phone | Email | LinkedIn.' },
      summary: { name: 'Professional Summary', score10: 7, status: 'warn', hurtingReason: 'Generic summary lacking target role keyword anchoring and hard proof metrics.', requiredImprovement: 'Open with exact target title and core technical specializations.' },
      experience: {
        name: 'Work Experience & Bullets',
        score10: expDensity >= 0.5 ? 9 : expDensity > 0 ? 7 : 5,
        status: expDensity >= 0.5 ? 'pass' : 'warn',
        hurtingReason: expDensity >= 0.5
          ? null
          : expDensity === 0
          ? `0 of ${totalExpCount} bullets (0%) contain measurable metrics. Without quantified outcomes (% or $ scale), recruiters cannot verify your engineering impact.`
          : `Only ${quantCount} of ${totalExpCount} bullets (${Math.round(expDensity * 100)}%) contain measurable metrics, falling below the 50% recruiter benchmark.`,
        requiredImprovement: 'Quantify impact using Accomplished [X] measured by [Y] by doing [Z].'
      },
      skills: { name: 'Technical Skills Architecture', score10: 8, status: 'pass', hurtingReason: null, requiredImprovement: 'Group technical tools into categoric clusters.' },
      formatting: { name: 'Document Layout & ATS Formatting', score10: 9, status: 'pass', hurtingReason: null, requiredImprovement: 'Maintain clean single-column structure with standard ATS section headings.' },
    }
  }

  // Ensure experience numbers are dynamically synchronized with real counts:
  if (resumeSectionAudit?.experience && totalExpCount > 0) {
    const expDensity = quantCount / totalExpCount
    if (quantCount === 0) {
      resumeSectionAudit.experience.score10 = Math.min(resumeSectionAudit.experience.score10 || 5, 5)
      resumeSectionAudit.experience.status = 'warn'
      resumeSectionAudit.experience.hurtingReason = `0 of ${totalExpCount} bullets (0%) contain measurable metrics. Without quantified outcomes (% or $ scale), recruiters cannot verify your engineering impact.`
    } else if (expDensity < 0.5) {
      resumeSectionAudit.experience.score10 = Math.min(resumeSectionAudit.experience.score10 || 7, 7)
      resumeSectionAudit.experience.status = 'warn'
      if (!resumeSectionAudit.experience.hurtingReason || resumeSectionAudit.experience.hurtingReason.includes('0 of')) {
        resumeSectionAudit.experience.hurtingReason = `Only ${quantCount} of ${totalExpCount} bullets (${Math.round(expDensity * 100)}%) contain measurable metrics, falling below the 50% recruiter benchmark.`
      }
    } else {
      if ((resumeSectionAudit.experience.score10 || 0) < 8) resumeSectionAudit.experience.score10 = 9
      resumeSectionAudit.experience.status = 'pass'
      resumeSectionAudit.experience.hurtingReason = null
    }
  }

  // Professional Summary Rewrite (YOE Single Source of Truth: canonicalResume.totalExperienceYears first)
  const parsedYoeNum = Number(canonicalResume?.totalExperienceYears ?? canonicalResume?.candidate?.totalExperienceYears)
  const yoe = (Number.isFinite(parsedYoeNum) && parsedYoeNum > 0)
    ? String(Math.floor(parsedYoeNum))
    : (String(reportData?.experience || answers.experience || answers.yearsOfExperience || '3').replace(/[^\d.]/g, '') || '3')
  const summaryOpt = resumeAgent?.summaryOptimization || reportData?.summary_optimization || {}

  const rawRewrittenSummary = summaryOpt.rewrittenSummary || summaryOpt.executiveSummaryRewrite || reportData?.summary_rewrite || ''
  const isGenericSummary = !rawRewrittenSummary ||
    /specializing in scalable architecture,\s*technical execution,\s*and robust workflow automation/i.test(rawRewrittenSummary) ||
    /proven expertise in engineering scalable architectures/i.test(rawRewrittenSummary)

  const rewrittenSummary = isGenericSummary
    ? (topCandidateStack
        ? `Results-focused ${targetRole} with ${yoe}+ years of experience in ${topCandidateStack}, focused on delivering reliable solutions and measurable business outcomes.`
        : (summaryOpt.currentSummary
            ? safeStr(summaryOpt.currentSummary)
            : `Results-focused ${targetRole} with ${yoe}+ years of experience delivering high-impact solutions and collaborating across teams.`))
    : safeStr(rawRewrittenSummary)

  const rawCanonSummary = typeof canonicalResume?.summary === 'string'
    ? canonicalResume.summary
    : (canonicalResume?.summary?.text || '')
  const originalSummary = safeStr(
    (summaryOpt.currentSummary && !/no professional summary/i.test(summaryOpt.currentSummary) ? summaryOpt.currentSummary : '') ||
    (summaryOpt.originalSummary && !/no professional summary/i.test(summaryOpt.originalSummary) ? summaryOpt.originalSummary : '') ||
    rawCanonSummary,
    'Not provided in original resume.'
  )

  // ATS Keyword Alignment — Robust Dynamic Multi-Alias Mapping (Zero Hardcoded Mock Arrays)
  const kwData = resumeDashboard?.keywordAlignment || resumeAgent?.keywordAlignment || reportData?.keyword_alignment || {}

  const rawVerified = (
    (Array.isArray(kwData.matchedInExperience) && kwData.matchedInExperience.length > 0 && kwData.matchedInExperience) ||
    (Array.isArray(kwData.verifiedExperience) && kwData.verifiedExperience.length > 0 && kwData.verifiedExperience) ||
    (Array.isArray(kwData.matchedKeywords) && kwData.matchedKeywords.length > 0 && kwData.matchedKeywords) ||
    (Array.isArray(kwData.matchedSkills) && kwData.matchedSkills.length > 0 && kwData.matchedSkills) ||
    (Array.isArray(reportData?.verified_skills) && reportData.verified_skills.length > 0 && reportData.verified_skills) ||
    (Array.isArray(resumeAgent?.verifiedSkills) && resumeAgent.verifiedSkills.length > 0 && resumeAgent.verifiedSkills) ||
    []
  )
  const verifiedKeywords = rawVerified.slice(0, 24).map((k) => (typeof k === 'string' ? k : k?.keyword || k?.name || k?.skill)).filter(Boolean)

  const rawSkillsOnly = (
    (Array.isArray(kwData.skillsOnlyUnverified) && kwData.skillsOnlyUnverified.length > 0 && kwData.skillsOnlyUnverified) ||
    (Array.isArray(kwData.skillsOnly) && kwData.skillsOnly.length > 0 && kwData.skillsOnly) ||
    (Array.isArray(reportData?.skills_only) && reportData.skills_only.length > 0 && reportData.skills_only) ||
    []
  )
  const lockedSkillsOnlyCount =
    rawSkillsOnly.filter((k) => k && typeof k === 'object' && k.locked).length ||
    Number(kwData.lockedSkillsOnlyCount || 0)
  const skillsOnlyKeywords = rawSkillsOnly
    .filter((k) => !(k && typeof k === 'object' && k.locked))
    .slice(0, 20)
    .map((k) => (typeof k === 'string' ? k : k?.keyword || k?.name || k?.skill))
    .filter(Boolean)

  const rawMissing = (
    (Array.isArray(kwData.missingFromResume) && kwData.missingFromResume.length > 0 && kwData.missingFromResume) ||
    (Array.isArray(kwData.missingMarketSkillsRanked) && kwData.missingMarketSkillsRanked.length > 0 && kwData.missingMarketSkillsRanked) ||
    (Array.isArray(kwData.criticalMissing) && kwData.criticalMissing.length > 0 && kwData.criticalMissing) ||
    (Array.isArray(kwData.missingKeywords) && kwData.missingKeywords.length > 0 && kwData.missingKeywords) ||
    (Array.isArray(reportData?.missing_skills) && reportData.missing_skills.length > 0 && reportData.missing_skills) ||
    (Array.isArray(resumeAgent?.missingTargetKeywords) && resumeAgent.missingTargetKeywords.length > 0 && resumeAgent.missingTargetKeywords) ||
    []
  )
  const lockedMissingCount =
    rawMissing.filter((k) => k && typeof k === 'object' && k.locked).length ||
    Number(kwData.lockedMissingCount || 0)
  const missingKeywords = rawMissing
    .filter((k) => !(k && typeof k === 'object' && k.locked))
    .slice(0, 20)
    .map((k) => (typeof k === 'string' ? k : k?.keyword || k?.name || k?.skill))
    .filter(Boolean)

  const normalizeMissingTier = (arr) =>
    (Array.isArray(arr) ? arr : [])
      .filter((k) => !(k && typeof k === 'object' && k.locked))
      .slice(0, 15)
      .map((k) => (typeof k === 'string' ? k : k?.keyword || k?.name || k?.skill))
      .filter(Boolean)
  const missingCoreSkills = normalizeMissingTier(kwData.missingCoreSkills)
  const missingSupportingSkills = normalizeMissingTier(kwData.missingSupportingSkills)

  // Sync Technical Skills Architecture score10 with real proven vs missing ratio
  if (resumeSectionAudit?.skills && (verifiedKeywords.length + missingKeywords.length) > 0) {
    const skillRatio = verifiedKeywords.length / Math.max(1, verifiedKeywords.length + missingKeywords.length)
    const computedSkillScore10 = Math.max(4, Math.min(10, Math.round(skillRatio * 10)))
    resumeSectionAudit.skills.score10 = computedSkillScore10
    resumeSectionAudit.skills.status = computedSkillScore10 >= 7 ? 'pass' : 'warn'
  }

  const wovenKeywordsSet = new Set(
    [
      ...(Array.isArray(kwData.wovenKeywords) ? kwData.wovenKeywords : []),
      ...(Array.isArray(resumeAgent?.bulletRewrites) ? resumeAgent.bulletRewrites : []).flatMap((b) => Array.isArray(b?.addedKeywords) ? b.addedKeywords : []),
      ...(Array.isArray(reportData?.bulletRewrites) ? reportData.bulletRewrites : []).flatMap((b) => Array.isArray(b?.addedKeywords) ? b.addedKeywords : []),
    ]
      .map((k) => String(k || '').trim().toLowerCase())
      .filter(Boolean)
  )

  // Bullet Rewrites: Un-capped dynamic aggregation across all sources (Zero Hardcoded Dummy Arrays)
  const candidateBulletSources = [
    ...(Array.isArray(resumeAgent.bulletUpgrades) ? resumeAgent.bulletUpgrades : []),
    ...(Array.isArray(resumeAgent.bulletRewrites) ? resumeAgent.bulletRewrites : []),
    ...(Array.isArray(resumeAgent.bulletSuggestions) ? resumeAgent.bulletSuggestions : []),
    ...(Array.isArray(resumeDashboard.bulletAudit) ? resumeDashboard.bulletAudit : []),
    ...(Array.isArray(reportData?.bulletRewrites) ? reportData.bulletRewrites : []),
    ...(Array.isArray(reportData?.bullet_rewrites) ? reportData.bullet_rewrites : []),
  ]

  const hasNonCosmeticBullet = candidateBulletSources.some((b) => b && typeof b === 'object' && !b.isCosmeticOnly)
  const bulletMap = new Map()
  for (const b of candidateBulletSources) {
    if (!b || typeof b !== 'object') continue
    if (hasNonCosmeticBullet && b.isCosmeticOnly) continue
    const rewritten = b.rewritten || b.rewrittenText || b.suggestedRewrite || b.correctedText || b.improved
    if (!rewritten || typeof rewritten !== 'string' || !rewritten.trim()) continue

    const original = b.original || b.bullet || b.originalText || b.text || ''
    if (original && rewritten) {
      const cleanOrig = original.trim().replace(/^[•\-*▪–—·\s]+/, '').replace(/[.!?]+$/, '').toLowerCase()
      const cleanRw = rewritten.trim().replace(/^[•\-*▪–—·\s]+/, '').replace(/[.!?]+$/, '').toLowerCase()
      if (cleanOrig === cleanRw) continue
      const origWords = cleanOrig.split(/\s+/)
      const rwWords = cleanRw.split(/\s+/)
      if (origWords.length === rwWords.length && origWords.length > 3) {
        let sameCount = 0
        for (let i = 1; i < origWords.length; i++) {
          if (origWords[i] === rwWords[i]) sameCount++
        }
        if (sameCount / (origWords.length - 1) >= 0.85) continue
      }
    }
    const bulletId = b.bulletId || b.id || (original ? original.slice(0, 45).toLowerCase().replace(/\s+/g, ' ') : null)
    if (!bulletId) continue

    if (!bulletMap.has(bulletId)) {
      bulletMap.set(bulletId, {
        bulletId,
        original,
        rewritten: rewritten.trim(),
        whyItWorks: b.whyItWorks || b.why || b.reason || b.critique || 'Restructures bullet into verified STAR Method format: Situation/Task + Action + Measurable Result.',
        critique: b.critique || b.issue || b.reason || null,
        metricOpportunities: Array.isArray(b.metricOpportunities) ? b.metricOpportunities : [],
        metricNote: b.metricNote || null,
        addedMetrics: Array.isArray(b.addedMetrics) ? b.addedMetrics : [],
        addedKeywords: Array.isArray(b.addedKeywords) ? b.addedKeywords : [],
        isNewAdded: Boolean(b.isNewAdded),
        focusNote: b.focusNote || b.whyItWorks || b.why || null,
        evidenceStatus: b.evidenceStatus || null,
        confirmedMetric: b.confirmedMetric || null,
      })
    }
  }

  const effectiveLockedBulletsCount = Array.isArray(resumeDashboard?.bulletAudit)
    ? resumeDashboard.bulletAudit.filter((b) => b?.locked).length
    : candidateBulletSources.filter((b) => b?.locked).length

  const bulletRewrites = Array.from(bulletMap.values())

  // 5. LinkedIn Studio Data
  const linkedinAgent = reportData?.linkedin_agent || {}
  const linkedinAudit = linkedinAgent.sectionAudit || {
    headline: { name: 'Headline Positioning', score10: 6, status: 'warn', hurtingReason: 'Title-only headline without curiosity hook, business outcome, or proof metrics.', requiredImprovement: 'Deploy 15-20 word headline with proof hook + 3 recruiter keywords.' },
    about: { name: 'About Narrative Architecture', score10: 6, status: 'warn', hurtingReason: 'Reads like a dense resume repeat rather than an executive career story.', requiredImprovement: 'Structure into 4 parts: Hook, Audience & Problem, Approach & Skills, Call to Action.' },
    skills: { name: 'Pinned Skills Searchability', score10: 8, status: 'pass', hurtingReason: null, requiredImprovement: 'Pin top 3 core skills matching recruiter search algorithms.' },
    photoAndBanner: { name: 'Visual Studio & Brand Assets', score10: 5, status: 'warn', hurtingReason: 'Default banner misses high-value visual positioning real estate.', requiredImprovement: 'Deploy custom branded banner with value proposition and core tech stack.' },
    activity: { name: 'Network Engagement Velocity', score10: 5, status: 'warn', hurtingReason: 'Dormant post frequency limits profile reach to hiring managers.', requiredImprovement: 'Engage weekly on relevant industry case studies or activate automated networking.' },
  }

  const linkedinHeadlines = Array.isArray(linkedinAgent.optimizations?.headlines) && linkedinAgent.optimizations.headlines.length > 0
    ? linkedinAgent.optimizations.headlines.slice(0, 3)
    : [
        { headline: `${targetRole} | Full Stack Systems | React, Node.js, Python | Cloud & Distributed APIs | AWS`, formula: 'Best Overall • Recommended', whyItWorks: 'Role-first indexing optimized for recruiter Boolean searches and technical screening.' },
        { headline: `${targetRole} | Specialized in Distributed Systems, High-Concurrency APIs & Fault-Tolerant Cloud`, formula: 'Specialized Focus', whyItWorks: 'Highlights deep architectural specialization and high-demand domain keywords.' },
        { headline: `${targetRole} | Software Engineering & Cloud Solutions | Microservices, DevOps & CI/CD`, formula: 'Broad Opportunities', whyItWorks: 'Broadens recruiter reach across software engineering and cloud infrastructure queries.' },
      ]

  const aboutRewrite = linkedinAgent.optimizations?.aboutRewrite || {
    professionalJourney: `Over the past years as a ${targetRole}, I have focused on solving high-concurrency challenges, modernizing legacy systems, and delivering low-latency software.`,
    specializationAndProof: 'My core specialization pairs clean system design with automated test suites and continuous delivery, focusing on maintainable solutions that scale predictable engineering impact.',
    directionAndNetworking: `Holding verified engineering experience, I am focused on scaling high-impact initiatives. If you are looking for a ${targetRole}, let's connect!`,
    keywordsUsed: ['Distributed Systems', 'Cloud Architecture', 'APIs', 'CI/CD'],
  }

  const journeyText = safeStr(aboutRewrite?.professionalJourney || aboutRewrite?.hook)
  const specializationText = safeStr(aboutRewrite?.specializationAndProof || aboutRewrite?.approachAndSkills)
  const legacyAudienceText = safeStr(aboutRewrite?.audienceAndProblem)
  const networkingText = safeStr(aboutRewrite?.directionAndNetworking || aboutRewrite?.closingCta || aboutRewrite?.callToAction)
  const aboutKeywords = Array.isArray(aboutRewrite?.keywordsUsed)
    ? aboutRewrite.keywordsUsed.map(safeStr).filter(Boolean)
    : []

  // Top Pinned Skills & Skills Bank
  const pinnedSkills = Array.isArray(linkedinAgent.optimizations?.top3PinnedSkills) && linkedinAgent.optimizations.top3PinnedSkills.length > 0
    ? linkedinAgent.optimizations.top3PinnedSkills
    : verifiedKeywords.slice(0, 3)

  const recommendedSkills = Array.isArray(linkedinAgent.optimizations?.recommendedSkillsToAdd) && linkedinAgent.optimizations.recommendedSkillsToAdd.length > 0
    ? linkedinAgent.optimizations.recommendedSkillsToAdd.slice(0, 8)
    : [...missingKeywords, ...skillsOnlyKeywords].slice(0, 8)

  // Visual Identity Prompts
  const visualPrompts = linkedinAgent.visualPrompts || linkedinAgent.optimizations?.visualPrompts || {
    profilePicturePrompt: `Professional studio headshot of a candidate targeting ${targetRole}. Maintain authentic facial features, natural hairstyle, and confident approachable expression. Modern tailored blazer in dark charcoal or navy, soft butterfly studio lighting, clean minimalist defocused background. 8k resolution, cinematic commercial photography style.`,
    coverBannerPrompt: `Design a high-converting LinkedIn Cover Banner (1584x396 px) for a ${targetRole}. Features: 1) Authority Headline: "${targetRole} | Enterprise Systems & Scalable Impact", 2) Core Value Pillars: ${pinnedSkills.join(' * ')}, 3) High-contrast executive layout with dark navy/slate base, keeping lower-left 30% clear for circular avatar photo.`,
  }

  // Crafture Network Recommendation
  const networkingRec = linkedinAgent.networkingRecommendation ||
    linkedinAgent.optimizations?.networkingRecommendation ||
    linkedinAgent.activitySignals?.networkingRecommendation || {
      isRecommended: true,
      bottleneck: 'Low posting, commenting, and connection activity is limiting your inbound visibility to hiring managers.',
      recommendation: 'To maximize visibility without spending hours daily on manual outreach, connect with the Crafture team to activate Crafture Network -- our automated LinkedIn networking agent that manages daily connection requests and engagement limits safely.',
    }

  // Stepper 4 Phases
  const stepperPhases = [
    { id: 1, name: '1. Resume -> Screen', short: 'Resume -> Screen' },
    { id: 2, name: '2. Screen -> Tech', short: 'Screen -> Tech' },
    { id: 3, name: '3. Tech -> Final', short: 'Tech -> Final' },
    { id: 4, name: '4. Final -> Offer', short: 'Final -> Offer' },
  ]

  return (
    <Document
      title={`Career GPS Report - ${candidateName}`}
      author="Crafture Career GPS"
      subject="Career GPS Report"
      keywords="Career GPS, ATS Audit, Resume Analysis, LinkedIn Studio"
    >
      {/* ─────────────────────────────────────────────────────────────
          SINGLE CONTINUOUS FLOWING PAGE (wrap={true})
          Eliminates awkward 35-40% blank bottoms on Pages 1-3.
          Content packs naturally, cards keep wrap={false}, and
          section titles use minPresenceAhead={90} to prevent orphans.
          ───────────────────────────────────────────────────────────── */}
      <Page size="A4" style={styles.page} wrap>
        {/* Fixed Running Header on every page */}
        <View fixed style={styles.header}>
          <Text style={styles.headerLeft}>Crafture Career GPS • Career Report</Text>
          <Text style={styles.headerRight}>{candidateName} | {reportDate}</Text>
        </View>

        {/* Fixed Running Footer with dynamic Page X of Y on every page */}
        <View fixed style={styles.footer}>
          <Text style={styles.footerLeft}>Crafture Career GPS • Career Report</Text>
          <Text
            style={styles.footerRight}
            render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`}
          />
        </View>

        {/* ─────────────────────────────────────────────────────────────
            1. OVERVIEW & HIRING JOURNEY
            ───────────────────────────────────────────────────────────── */}
        {/* Unified Editorial Hero Banner */}
        <EditorialBanner imageSrc={pdfHeroBanner}>
          {/* Candidate Name */}
          <Text style={{ fontSize: 18, fontFamily: 'Helvetica-Bold', color: '#0F172A', letterSpacing: -0.3, lineHeight: 1.22, marginTop: 0, marginBottom: 6 }}>
            {candidateName}
          </Text>

          {/* Target Role & Meta */}
          <Text style={{ fontSize: 7.8, color: '#475569', lineHeight: 1.28, marginTop: 2, marginBottom: 6 }}>
            {targetRole} • Senior Engineering • {reportDate}
          </Text>

          {/* 1-Line Diagnostic Summary */}
          <Text style={{ fontSize: 7.2, color: '#334155', lineHeight: 1.32 }}>
            Clear report reviewing your resume keywords, job search numbers, and LinkedIn profile.
          </Text>

          {/* Fixed Non-Wrapping Health Index Pill */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 9,
              alignSelf: 'flex-start',
              backgroundColor: '#F8FAFC',
              borderWidth: 1,
              borderColor: '#E2E8F0',
              borderRadius: 7,
              paddingVertical: 5,
              paddingHorizontal: 10,
              marginTop: 4,
            }}
          >
            <Text
              style={{
                fontSize: 12.5,
                fontFamily: 'Helvetica-Bold',
                color: '#0F172A',
                flexShrink: 0,
              }}
            >
              {overallScore == null ? '—' : overallScore}/100
            </Text>
            <View style={{ width: 1, height: 13, backgroundColor: '#CBD5E1' }} />
            <View style={{ flexDirection: 'column' }}>
              <Text style={{ fontSize: 6.2, fontFamily: 'Helvetica-Bold', color: '#15803D', letterSpacing: 0.4 }}>
                HEALTH INDEX
              </Text>
              <Text style={{ fontSize: 6.5, fontFamily: 'Helvetica-Bold', color: overallScore == null ? '#64748B' : overallScore >= 75 ? '#16A34A' : overallScore >= 50 ? '#D97706' : '#DC2626' }}>
                {scoreLabel}{isPartialScore && overallScore != null ? ' · Partial Score' : ''}
              </Text>
            </View>
          </View>
        </EditorialBanner>

        {/* 4 Compact KPI Tiles */}
        <View style={styles.grid4} wrap={false}>
          <View style={styles.col4}>
            <View style={styles.kpiTile}>
              <Text style={styles.kpiTileLabel}>Resume</Text>
              {pResume == null ? (
                <Text style={styles.kpiTileVal}>Not provided</Text>
              ) : (
                <Text style={styles.kpiTileVal}>{pResume}<Text style={{ fontSize: 7.5, color: '#94A3B8' }}>/25</Text></Text>
              )}
              <Text style={styles.kpiTileSub}>{pResume == null ? 'Not scored — no data' : 'ATS & Impact'}</Text>
            </View>
          </View>
          <View style={styles.col4}>
            <View style={styles.kpiTile}>
              <Text style={styles.kpiTileLabel}>LinkedIn</Text>
              {pLinkedin == null ? (
                <Text style={styles.kpiTileVal}>Not provided</Text>
              ) : (
                <Text style={styles.kpiTileVal}>{pLinkedin}<Text style={{ fontSize: 7.5, color: '#94A3B8' }}>/25</Text></Text>
              )}
              <Text style={styles.kpiTileSub}>{pLinkedin == null ? 'Not scored — no data' : 'Recruiter SEO'}</Text>
            </View>
          </View>
          <View style={styles.col4}>
            <View style={styles.kpiTile}>
              <Text style={styles.kpiTileLabel}>Outbound</Text>
              {pOutbound == null ? (
                <Text style={styles.kpiTileVal}>Not provided</Text>
              ) : (
                <Text style={styles.kpiTileVal}>{pOutbound}<Text style={{ fontSize: 7.5, color: '#94A3B8' }}>/25</Text></Text>
              )}
              <Text style={styles.kpiTileSub}>{pOutbound == null ? 'Not scored — no data' : 'Hiring Funnel Speed'}</Text>
            </View>
          </View>
          <View style={styles.col4}>
            <View style={styles.kpiTile}>
              <Text style={styles.kpiTileLabel}>Interview</Text>
              {pInterview == null ? (
                <Text style={styles.kpiTileVal}>Not provided</Text>
              ) : (
                <Text style={styles.kpiTileVal}>{pInterview}<Text style={{ fontSize: 7.5, color: '#94A3B8' }}>/25</Text></Text>
              )}
              <Text style={styles.kpiTileSub}>{pInterview == null ? 'Not scored — no data' : 'Technical Loop'}</Text>
            </View>
          </View>
        </View>

        {/* 4-Phase Hiring Journey Stepper */}
        <View style={styles.sectionTitleRow} minPresenceAhead={90} wrap={false}>
          <Text style={styles.sectionTitle}>4-Phase Candidate Hiring Journey Stepper</Text>
          <Text style={styles.sectionTag}>ACTIVE PIPELINE TRACK</Text>
        </View>

        <View style={styles.card}>
          <View wrap={false}>
            <Svg width="480" height="44" viewBox="0 0 480 44">
            {[0, 1, 2].map((i) => {
              const x1 = 60 + i * 120 + 11
              const x2 = 60 + (i + 1) * 120 - 11
              const isPast = (i + 1) < currentPhaseId
              return (
                <Line
                  key={i}
                  x1={x1}
                  y1={14}
                  x2={x2}
                  y2={14}
                  stroke={isPast ? '#16A34A' : '#CBD5E1'}
                  strokeWidth={isPast ? 2 : 1.5}
                />
              )
            })}

            {stepperPhases.map((sp, idx) => {
              const x = 60 + idx * 120
              const isCompleted = sp.id < currentPhaseId
              const isCurrent = sp.id === currentPhaseId

              return (
                <G key={sp.id}>
                  {isCurrent ? (
                    <Circle cx={x} cy={14} r={11} fill="none" stroke="#BBF7D0" strokeWidth={1.5} />
                  ) : null}
                  <Circle
                    cx={x}
                    cy={14}
                    r={8.5}
                    fill={isCompleted ? '#DCFCE7' : isCurrent ? '#F0FDF4' : '#F8FAFC'}
                    stroke={isCompleted ? '#16A34A' : isCurrent ? '#15803D' : '#CBD5E1'}
                    strokeWidth={isCurrent ? 2 : 1.2}
                  />
                  <Text
                    x={x}
                    y={17}
                    fontSize={6.2}
                    textAnchor="middle"
                    fill={isCompleted ? '#16A34A' : isCurrent ? '#15803D' : '#94A3B8'}
                  >
                    {isCompleted ? 'OK' : String(sp.id)}
                  </Text>
                  <Text
                    x={x}
                    y={30}
                    fontSize={6.5}
                    textAnchor="middle"
                    fill={isCurrent ? '#0F172A' : isCompleted ? '#16A34A' : '#64748B'}
                  >
                    {sp.short}
                  </Text>
                  <Text
                    x={x}
                    y={39}
                    fontSize={5}
                    textAnchor="middle"
                    fill={isCurrent ? '#DC2626' : isCompleted ? '#16A34A' : '#94A3B8'}
                  >
                    {isCurrent ? 'STUCK HERE' : isCompleted ? 'DONE' : 'PENDING'}
                  </Text>
                </G>
              )
            })}
          </Svg>
          </View>

          {/* 3-Column Funnel Diagnosis Grid (tight wrap, 3 pointers each) */}
          {(() => {
            const funnelDiag = reportData?.funnel_diagnosis || reportData?.funnelDiagnosis || {}
            const toThreePointers = (raw, fallbacks = []) => {
              const items = Array.isArray(raw)
                ? raw.map((x) => safeStr(x)).filter(Boolean)
                : safeStr(raw)
                    .split(/(?<=[.!?])\s+|\s*;\s*|\n+/)
                    .map((s) => s.trim())
                    .filter((s) => s.length > 4)
              const out = []
              for (const it of items) {
                if (it && !out.includes(it) && out.length < 3) out.push(it)
              }
              for (const fb of fallbacks) {
                const cleanFb = safeStr(fb)
                if (cleanFb && !out.includes(cleanFb) && out.length < 3) out.push(cleanFb)
              }
              return out.filter(Boolean).slice(0, 3)
            }

            const stuckPointers = toThreePointers(
              funnelDiag?.stuckBullets,
              isPhase2Healthy
                ? [
                    techBelowBenchmark
                      ? `${currentPhaseName} (${techPassRate}% tech pass vs 40% target).`
                      : `${currentPhaseName} (${finalPassRate}% final-round conversion vs 35% target).`,
                    `Screening is healthy at ${screenRate}%, ${techBelowBenchmark ? 'but technical rounds are stalling.' : 'and technical rounds are clearing at ' + techPassRate + '%.'}`,
                    safeStr(bottleneck.title, 'Technical storytelling & system design depth.'),
                  ]
                : [
                    `${currentPhaseName} (${screenRate}% callback vs 5.0% target).`,
                    `${formatNum(totalApps90d)} apps sent in 90 days yielded ${formatNum(screens)} screens.`,
                    safeStr(bottleneck.title, 'Top-of-funnel ATS & positioning friction.'),
                  ]
            )

            const whyPointers = toThreePointers(
              funnelDiag?.whyItHappensBullets ||
                reportData?.recruiterVerdict ||
                reportData?.sixSecondRecruiterVerdict ||
                bottleneck.diagnosis,
              isPhase2Healthy
                ? [
                    'Onsite panels require sharper technical storytelling and architecture trade-offs.',
                    'Unstructured STAR answers obscure individual ownership and scale.',
                    'Hiring managers need clearer proof of production impact under load.',
                  ]
                : [
                    'ATS keyword filtering and unquantified bullets discard resumes before screening.',
                    'Listed skills lack proof inside dated work experience bullets.',
                    'Cold portal applications without warm referrals face heavy competition.',
                  ]
            )

            const fixPointers = toThreePointers(
              funnelDiag?.immediateFixBullets ||
                bottleneck.recoveryTarget ||
                bottleneck.recommendedPivot,
              isPhase2Healthy
                ? [
                    'Prepare 4-5 STAR stories highlighting system design trade-offs and metrics.',
                    'Practice 15-minute solo recorded technical explanations out loud.',
                    'Align resume and LinkedIn positioning directly to target panel expectations.',
                  ]
                : [
                    'Apply the rewritten STAR bullets with verified numbers and target keywords.',
                    'Move listed-only skills into dated work bullets with measurable outcomes.',
                    'Pair direct company-site applications with hiring-manager outreach.',
                  ]
            )

            return (
              <View style={[styles.grid3, { marginTop: 4, alignItems: 'flex-start' }]}>
                <View style={styles.col3}>
                  <View style={{ backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FECACA', borderRadius: 4, padding: 6 }}>
                    <Text style={{ fontSize: 6.2, fontFamily: 'Helvetica-Bold', color: '#DC2626', marginBottom: 3 }}>1. WHERE YOU&apos;RE STUCK</Text>
                    {stuckPointers.map((pt, i) => (
                      <Text key={i} style={{ fontSize: 6.5, color: '#991B1B', lineHeight: 1.3, marginBottom: i < 2 ? 2 : 0 }}>
                        - {pt}
                      </Text>
                    ))}
                  </View>
                </View>
                <View style={styles.col3}>
                  <View style={{ backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#FDE68A', borderRadius: 4, padding: 6 }}>
                    <Text style={{ fontSize: 6.2, fontFamily: 'Helvetica-Bold', color: '#B45309', marginBottom: 3 }}>2. WHY IT HAPPENS</Text>
                    {whyPointers.map((pt, i) => (
                      <Text key={i} style={{ fontSize: 6.5, color: '#78350F', lineHeight: 1.3, marginBottom: i < 2 ? 2 : 0 }}>
                        - {pt}
                      </Text>
                    ))}
                  </View>
                </View>
                <View style={styles.col3}>
                  <View style={{ backgroundColor: '#F0FDF4', borderWidth: 1, borderColor: '#BBF7D0', borderRadius: 4, padding: 6 }}>
                    <Text style={{ fontSize: 6.2, fontFamily: 'Helvetica-Bold', color: '#15803D', marginBottom: 3 }}>3. IMMEDIATE FIX</Text>
                    {fixPointers.map((pt, i) => (
                      <Text key={i} style={{ fontSize: 6.5, color: '#14532D', lineHeight: 1.3, marginBottom: i < 2 ? 2 : 0 }}>
                        - {pt}
                      </Text>
                    ))}
                  </View>
                </View>
              </View>
            )
          })()}
        </View>

        {/* Primary Bottleneck Callout Box */}
        <View style={styles.cardHighlighted} wrap={false}>
          <View style={[styles.rowBetween, { marginBottom: 2 }]}>
            <Text style={{ fontSize: 7.5, fontFamily: 'Helvetica-Bold', color: '#DC2626', textTransform: 'uppercase' }}>
              RECOVERY TARGET • {safeStr(currentPhaseShort, 'Screening')}
            </Text>
            <Text style={styles.tagCritical}>ACTION REQUIRED</Text>
          </View>
          <Text style={{ fontSize: 8.8, fontFamily: 'Helvetica-Bold', color: '#0F172A', marginBottom: 2 }}>
            {safeStr(bottleneck.title, 'Pipeline Conversion Optimization')}
          </Text>
          <Text style={{ fontSize: 7.2, color: '#475569', lineHeight: 1.3 }}>
            {safeStr(
              bottleneck.recoveryTarget || bottleneck.recommendedPivot,
              isPhase2Healthy
                ? `Maintain screening callback speed while improving technical interview conversion from ${techPassRate}% to >= ${targetScreenToTech}%.`
                : `Use single-column achievements with proven skills to raise callback speed from ${screenRate}% to >= ${targetCallbackRate}%.`
            )}
          </Text>
        </View>

        {/* Straight-Talk Recruiter Verdict (Top 2-3 Real-World Reasons) */}
        {Array.isArray(reportData?.straightTalkReasons) && reportData.straightTalkReasons.length > 0 && (
          <View style={[styles.card, { marginTop: 6, borderLeftWidth: 3, borderLeftColor: '#DC2626' }]} wrap={false}>
            <View style={[styles.rowBetween, { marginBottom: 4 }]}>
              <Text style={{ fontSize: 8, fontFamily: 'Helvetica-Bold', color: '#0F172A' }}>
                Why You&apos;re Really Not Getting Responses
              </Text>
              <Text style={{ fontSize: 6.5, fontFamily: 'Helvetica-Bold', color: '#DC2626', textTransform: 'uppercase' }}>
                STRAIGHT-TALK VERDICT
              </Text>
            </View>
            {reportData.straightTalkReasons.slice(0, 3).map((item, idx) => {
              const sevColor = item.severity === 'critical' ? '#DC2626' : item.severity === 'high' ? '#D97706' : '#0284C7'
              const sevBg = item.severity === 'critical' ? '#FEF2F2' : item.severity === 'high' ? '#FFFBEB' : '#F0F9FF'
              return (
                <View key={item.id || idx} style={{ paddingVertical: 3.5, borderTopWidth: idx > 0 ? 0.5 : 0, borderTopColor: '#E2E8F0' }}>
                  <View style={[styles.rowBetween, { marginBottom: 1.5 }]}>
                    <Text style={{ fontSize: 7.5, fontFamily: 'Helvetica-Bold', color: sevColor, flex: 1 }}>
                      {idx + 1}. {safeStr(item.title)}
                    </Text>
                    {item.proofPill ? (
                      <Text style={{ fontSize: 6.2, fontFamily: 'Helvetica-Bold', color: sevColor, backgroundColor: sevBg, paddingHorizontal: 4, paddingVertical: 1.5, borderRadius: 3 }}>
                        {safeStr(item.proofPill)}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={{ fontSize: 6.8, color: '#334155', lineHeight: 1.3 }}>
                    {safeStr(item.explanation)}
                  </Text>
                  {item.nextAction ? (
                    <Text style={{ fontSize: 6.6, fontFamily: 'Helvetica-Bold', color: '#0F172A', marginTop: 1.5 }}>
                      Next: {safeStr(item.nextAction)}
                    </Text>
                  ) : null}
                </View>
              )
            })}
          </View>
        )}

        {/* ─────────────────────────────────────────────────────────────
            2. CAREER HEALTH RADAR & MONTHLY FUNNEL
            ───────────────────────────────────────────────────────────── */}
        <View style={styles.sectionTitleRow} minPresenceAhead={90} wrap={false}>
          <Text style={styles.sectionTitle}>Career Health Telemetry & Funnel Economics</Text>
          <Text style={styles.sectionTag}>RADAR & CONVERSION</Text>
        </View>

        {/* 2-Column Telemetry: 6-Axis Radar + Progress Bars */}
        <View style={styles.grid2}>
          {/* Left: 6-Axis SVG Radar Chart */}
          <View style={{ width: 220 }}>
            <View style={[styles.card, { padding: 6, alignItems: 'center' }]}>
              <Text style={{ fontSize: 7.5, fontFamily: 'Helvetica-Bold', color: '#0F172A', marginBottom: 2 }}>
                6-Axis Career Health Radar
              </Text>
              <Svg width="210" height="150" viewBox="0 0 210 150">
                {[0.25, 0.5, 0.75, 1.0].map((frac, idx) => (
                  <Polygon
                    key={idx}
                    points={getRadarCoords(105, 75, 46 * frac, [100, 100, 100, 100, 100, 100])}
                    fill="none"
                    stroke="#E2E8F0"
                    strokeWidth={0.8}
                  />
                ))}

                {[0, 1, 2, 3, 4, 5].map((i) => {
                  const angle = -Math.PI / 2 + (i * Math.PI / 3)
                  return (
                    <Line
                      key={i}
                      x1={105}
                      y1={75}
                      x2={Number((105 + 46 * Math.cos(angle)).toFixed(2))}
                      y2={Number((75 + 46 * Math.sin(angle)).toFixed(2))}
                      stroke="#E2E8F0"
                      strokeWidth={0.8}
                    />
                  )
                })}

                <Polygon
                  points={getRadarCoords(105, 75, 46, targetScores)}
                  fill="none"
                  stroke="#10B981"
                  strokeWidth={1}
                  strokeDasharray="2,2"
                />

                <Polygon
                  points={getRadarCoords(105, 75, 46, radarScores)}
                  fill="rgba(21, 128, 61, 0.22)"
                  stroke="#15803D"
                  strokeWidth={1.8}
                />

                {radarScores.map((s, i) => {
                  const angle = -Math.PI / 2 + (i * Math.PI / 3)
                  const r = 46 * (Math.max(0, Math.min(100, Number(s) || 0)) / 100)
                  return (
                    <Circle
                      key={i}
                      cx={Number((105 + r * Math.cos(angle)).toFixed(2))}
                      cy={Number((75 + r * Math.sin(angle)).toFixed(2))}
                      r={2.2}
                      fill="#15803D"
                    />
                  )
                })}

                <Text x={105} y={19} fontSize={6.2} textAnchor="middle" fill="#0F172A" fontFamily="Helvetica-Bold">
                  {axisLabel(radarAxes[0])}
                </Text>
                <Text x={155} y={51} fontSize={6.2} textAnchor="start" fill="#0F172A" fontFamily="Helvetica-Bold">
                  {axisLabel(radarAxes[1])}
                </Text>
                <Text x={155} y={103} fontSize={6.2} textAnchor="start" fill="#0F172A" fontFamily="Helvetica-Bold">
                  {axisLabel(radarAxes[2])}
                </Text>
                <Text x={105} y={135} fontSize={6.2} textAnchor="middle" fill="#0F172A" fontFamily="Helvetica-Bold">
                  {axisLabel(radarAxes[3])}
                </Text>
                <Text x={55} y={103} fontSize={6.2} textAnchor="end" fill="#0F172A" fontFamily="Helvetica-Bold">
                  {axisLabel(radarAxes[4])}
                </Text>
                <Text x={55} y={51} fontSize={6.2} textAnchor="end" fill="#0F172A" fontFamily="Helvetica-Bold">
                  {axisLabel(radarAxes[5])}
                </Text>
              </Svg>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 2 }}>
                <Text style={{ fontSize: 6.2, color: '#15803D' }}>■ Current</Text>
                <Text style={{ fontSize: 6.2, color: '#10B981' }}>-- Post-Fix Target</Text>
              </View>
            </View>
          </View>

          {/* Right: Category Performance Horizontal Progress Bars */}
          <View style={styles.col2}>
            <View style={[styles.card, { padding: 8, gap: 4 }]}>
              <Text style={{ fontSize: 7.5, fontFamily: 'Helvetica-Bold', color: '#0F172A', marginBottom: 1 }}>
                Category Performance Benchmarks
              </Text>

              {radarAxes.map((row, idx) => {
                const isPass = row.current >= row.target
                const color = isPass ? '#16A34A' : row.current >= 60 ? '#D97706' : '#DC2626'
                return (
                  <View key={idx} style={{ marginBottom: 2 }}>
                    <View style={styles.rowBetween}>
                      <Text style={{ fontSize: 6.8, color: '#334155' }}>{row.label || row.subject}</Text>
                      <Text style={{ fontSize: 6.8, fontFamily: 'Courier-Bold', color }}>
                        {row.current}% <Text style={{ fontSize: 5.8, color: '#94A3B8' }}>(Tgt {row.target}%)</Text>
                      </Text>
                    </View>
                    <View style={styles.barTrack}>
                      <View style={{ width: `${Math.max(0, Math.min(100, Number(row.current) || 0)).toFixed(1)}%`, height: 5, backgroundColor: color, borderRadius: 2.5 }} />
                    </View>
                  </View>
                )
              })}
            </View>
          </View>
        </View>

        {/* 90-Day Job Search Funnel & Conversion Velocity */}
        <View style={styles.sectionTitleRow} minPresenceAhead={90} wrap={false}>
          <Text style={styles.sectionTitle}>90-Day Job Search Funnel &amp; Proportional Flow</Text>
          <Text style={styles.sectionTag}>STAGE METRICS</Text>
        </View>

        <View style={styles.card}>
          <View style={[styles.rowBetween, { marginBottom: 4 }]}>
            <Text style={{ fontSize: 8.5, fontFamily: 'Helvetica-Bold', color: '#0F172A' }}>
              90-Day Pipeline: {formatNum(totalApps90d)} Applications Sent
            </Text>
            <Text style={{ fontSize: 7.2, color: '#64748B' }}>
              Screen Callback: <Text style={{ fontFamily: 'Helvetica-Bold', color: Number(screenRate) < 5 ? '#DC2626' : '#16A34A' }}>{screenRate}%</Text>
            </Text>
          </View>

          {/* 4 Clean Stage Cards */}
          <View style={styles.grid4}>
            <View style={styles.col4}>
              <View style={styles.kpiTile}>
                <Text style={styles.kpiTileLabel}>Applications</Text>
                <Text style={styles.kpiTileVal}>{formatNum(totalApps90d)}</Text>
                <Text style={styles.kpiTileSub}>sent in 90 days</Text>
              </View>
            </View>
            <View style={styles.col4}>
              <View style={styles.kpiTile}>
                <Text style={styles.kpiTileLabel}>Screens</Text>
                <Text style={styles.kpiTileVal}>{formatNum(screens)}</Text>
                <Text style={styles.kpiTileSub}>{screenRate}% callback</Text>
              </View>
            </View>
            <View style={styles.col4}>
              <View style={styles.kpiTile}>
                <Text style={styles.kpiTileLabel}>Tech Rounds</Text>
                <Text style={styles.kpiTileVal}>{formatNum(techs)}</Text>
                <Text style={styles.kpiTileSub}>{techPassRate}% pass</Text>
              </View>
            </View>
            <View style={styles.col4}>
              <View style={styles.kpiTile}>
                <Text style={styles.kpiTileLabel}>Offers</Text>
                <Text style={styles.kpiTileVal}>{formatNum(offers)}</Text>
                <Text style={styles.kpiTileSub}>{offerRate}% final conv</Text>
              </View>
            </View>
          </View>

          {/* Clean Flexbox Proportional Funnel Flow Bars (No text collision) */}
          <View style={{ marginTop: 6, marginBottom: 4 }} wrap={false}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {/* Stage 1: Applications */}
              <View style={{ flex: 1, backgroundColor: '#F0FDF4', borderWidth: 1, borderColor: '#BBF7D0', borderRadius: 5, padding: 6, alignItems: 'center' }}>
                <Text style={{ fontSize: 6.5, fontFamily: 'Helvetica-Bold', color: '#15803D', textTransform: 'uppercase' }}>
                  100% Volume
                </Text>
                <Text style={{ fontSize: 8.5, fontFamily: 'Courier-Bold', color: '#0F172A', marginTop: 1 }}>
                  {formatNum(totalApps90d)}
                </Text>
                <Text style={{ fontSize: 5.8, color: '#64748B' }}>Applications</Text>
              </View>

              {/* Stage 2: Screens */}
              <View style={{ flex: 1, backgroundColor: Number(screenRate) < 5 ? '#FFF1F2' : '#F0FDF4', borderWidth: 1, borderColor: Number(screenRate) < 5 ? '#FECDD3' : '#BBF7D0', borderRadius: 5, padding: 6, alignItems: 'center' }}>
                <Text style={{ fontSize: 6.5, fontFamily: 'Helvetica-Bold', color: Number(screenRate) < 5 ? '#DC2626' : '#15803D', textTransform: 'uppercase' }}>
                  {screenRate}% Callback
                </Text>
                <Text style={{ fontSize: 8.5, fontFamily: 'Courier-Bold', color: Number(screenRate) < 5 ? '#DC2626' : '#0F172A', marginTop: 1 }}>
                  {formatNum(screens)}
                </Text>
                <Text style={{ fontSize: 5.8, color: '#64748B' }}>Recruiter Screens</Text>
              </View>

              {/* Stage 3: Tech Rounds */}
              <View style={{ flex: 1, backgroundColor: '#FEF3C7', borderWidth: 1, borderColor: '#FDE68A', borderRadius: 5, padding: 6, alignItems: 'center' }}>
                <Text style={{ fontSize: 6.5, fontFamily: 'Helvetica-Bold', color: '#D97706', textTransform: 'uppercase' }}>
                  {techPassRate}% Pass
                </Text>
                <Text style={{ fontSize: 8.5, fontFamily: 'Courier-Bold', color: '#0F172A', marginTop: 1 }}>
                  {formatNum(techs)}
                </Text>
                <Text style={{ fontSize: 5.8, color: '#64748B' }}>Tech Rounds</Text>
              </View>

              {/* Stage 4: Offers */}
              <View style={{ flex: 1, backgroundColor: '#F0FDF4', borderWidth: 1, borderColor: '#BBF7D0', borderRadius: 5, padding: 6, alignItems: 'center' }}>
                <Text style={{ fontSize: 6.5, fontFamily: 'Helvetica-Bold', color: '#16A34A', textTransform: 'uppercase' }}>
                  {offerRate}% Offer
                </Text>
                <Text style={{ fontSize: 8.5, fontFamily: 'Courier-Bold', color: '#0F172A', marginTop: 1 }}>
                  {formatNum(offers)}
                </Text>
                <Text style={{ fontSize: 5.8, color: '#64748B' }}>Job Offers</Text>
              </View>
            </View>
          </View>

          {/* Horizontal Callback Benchmark Bar */}
          <View style={{ marginTop: 4, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 4, padding: 7 }}>
            <View style={[styles.rowBetween, { marginBottom: 2 }]}>
              <Text style={{ fontSize: 7.2, fontFamily: 'Helvetica-Bold', color: '#0F172A' }}>
                How Fast You Get Recruiter Calls
              </Text>
              <Text style={{ fontSize: 7.2, fontFamily: 'Courier-Bold', color: Number(screenRate) < 5 ? '#DC2626' : '#16A34A' }}>
                {screenRate}% Actual vs 5.0% Industry Benchmark
              </Text>
            </View>
            <View style={styles.barTrack}>
              <View style={{ width: `${Math.max(0, Math.min(100, ((Number(screenRate) || 0) / 5) * 50)).toFixed(1)}%`, height: 5, backgroundColor: Number(screenRate) < 5 ? '#DC2626' : '#16A34A', borderRadius: 2.5 }} />
            </View>
            <Text style={{ fontSize: 6.8, color: Number(screenRate) < 5 ? '#DC2626' : '#16A34A', marginTop: 2 }}>
              {Number(screenRate) < 5
                ? `MAIN PROBLEM: Actual callback (${screenRate}%) is lagging behind the 5.0% competitive baseline. High application volume without interview conversion indicates automated ATS keyword drop-off.`
                : `HEALTHY PIPELINE: Callback rate (${screenRate}%) meets or exceeds the competitive 5.0% benchmark.`}
            </Text>
          </View>
        </View>

        {/* ─────────────────────────────────────────────────────────────
            3. PERSONALIZED ACTION ROADMAP
            ───────────────────────────────────────────────────────────── */}
        <View style={styles.sectionTitleRow} minPresenceAhead={90} wrap={false}>
          <Text style={styles.sectionTitle}>Top Strategic Priorities</Text>
          <Text style={styles.sectionTag}>QUICK WINS</Text>
        </View>

        {/* Top 3 Strategic Priorities */}
        <View style={[styles.grid3, { alignItems: 'flex-start' }]}>
          {priorityActions.filter(Boolean).map((pa, idx) => {
            const paPointers = toPdfPointers(
              [pa.steps, pa.actionSteps, pa.bullets, pa.actions],
              pa.whatToDo || pa.action || pa.description,
              [pa.whyItMatters, pa.successMetric ? `Target: ${pa.successMetric}` : '']
            )
            return (
              <View key={idx} style={styles.col3}>
                <View style={styles.card}>
                  <View style={[styles.rowBetween, { marginBottom: 2 }]}>
                    <Text style={{ fontSize: 7, fontFamily: 'Helvetica-Bold', color: '#15803D' }}>
                      PRIORITY 0{pa.priority || idx + 1}
                    </Text>
                    <Text style={styles.tagNeutral}>PHASE 1</Text>
                  </View>
                  {pa?.locked ? (
                    <Text style={{ fontSize: 7, color: '#64748B', fontStyle: 'italic' }}>
                      Locked - Book Free 1:1 Strategy Call to Unlock
                    </Text>
                  ) : (
                    <View>
                      <Text style={{ fontSize: 8, fontFamily: 'Helvetica-Bold', color: '#0F172A', marginBottom: 3 }}>
                        {safeStr(pa.title)}
                      </Text>
                      {paPointers.map((pt, pIdx) => (
                        <Text key={pIdx} style={{ fontSize: 6.6, color: '#334155', lineHeight: 1.28, marginBottom: pIdx < paPointers.length - 1 ? 2 : 0 }}>
                          • {pt}
                        </Text>
                      ))}
                    </View>
                  )}
                </View>
              </View>
            )
          })}
        </View>

        <View style={styles.sectionTitleRow} minPresenceAhead={90} wrap={false}>
          <Text style={styles.sectionTitle}>7-Day Rapid Triage Checklist</Text>
          <Text style={styles.sectionTag}>DAILY SPRINT</Text>
        </View>

        {/* 7-Day Quick-Win Plan */}
        <View style={{ marginBottom: 6 }}>
          {sevenDayTasks.some((t) => t?.locked) ? (
            <View style={[styles.card, { padding: 5 }]} wrap={false}>
              <Text style={{ fontSize: 7.2, color: '#64748B', fontStyle: 'italic' }}>
                Locked - Book Free 1:1 Call to Unlock
              </Text>
            </View>
          ) : (
            sevenDayTasks.filter(Boolean).map((t, idx) => {
              const dayPointers = toPdfPointers(
                [t.tasks, t.steps, t.actionItems, t.bullets, t.actions],
                t.action,
                [
                  t.deliverable ? `Deliverable: ${t.deliverable}` : '',
                  t.metricTarget ? `Target: ${t.metricTarget}` : '',
                ]
              )
              return (
                <View key={idx} style={styles.dayCard} wrap={false}>
                  <View style={styles.rowBetween}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flex: 1, paddingRight: 6 }}>
                      <Text style={{ fontSize: 6.8, fontFamily: 'Helvetica-Bold', color: '#15803D', backgroundColor: '#F0FDF4', paddingHorizontal: 4, paddingVertical: 1, borderRadius: 2 }}>
                        DAY {t.day || idx + 1}
                      </Text>
                      <Text style={{ fontSize: 8, fontFamily: 'Helvetica-Bold', color: '#0F172A' }}>
                        {safeStr(t.title)}
                      </Text>
                    </View>
                    {t.metricTarget ? (
                      <Text style={{ fontSize: 6.5, fontFamily: 'Helvetica-Bold', color: '#16A34A', backgroundColor: '#DCFCE7', paddingHorizontal: 4, paddingVertical: 1, borderRadius: 2 }}>
                        {safeStr(t.metricTarget)}
                      </Text>
                    ) : null}
                  </View>
                  <View style={{ marginTop: 2 }}>
                    {dayPointers.map((pt, pIdx) => (
                      <Text key={pIdx} style={{ fontSize: 6.9, color: '#334155', lineHeight: 1.28, marginBottom: pIdx < dayPointers.length - 1 ? 1.5 : 0 }}>
                        • {pt}
                      </Text>
                    ))}
                  </View>
                  {t.deliverable ? (
                    <Text style={{ fontSize: 6.6, color: '#64748B', marginTop: 2 }}>
                      <Text style={{ fontFamily: 'Helvetica-Bold', color: '#475569' }}>Deliverable: </Text>
                      {safeStr(t.deliverable)}
                    </Text>
                  ) : null}
                </View>
              )
            })
          )}
        </View>

        <View style={styles.sectionTitleRow} minPresenceAhead={90} wrap={false}>
          <Text style={styles.sectionTitle}>30 / 60 / 90-Day Connected Milestone Track</Text>
          <Text style={styles.sectionTag}>LONG-TERM PATHWAY</Text>
        </View>

        {/* 30/60/90 Connected Horizontal SVG Timeline */}
        <View style={styles.card}>
          <View wrap={false}>
            <Svg width="480" height="26" viewBox="0 0 480 26">
              <Line x1={116} y1={13} x2={204} y2={13} stroke="#BBF7D0" strokeWidth={2} />
              <Line x1={276} y1={13} x2={364} y2={13} stroke="#CBD5E1" strokeWidth={2} />

              <Rect x={44} y={2} width={72} height={20} rx={10} fill="#F0FDF4" stroke="#15803D" strokeWidth={1.5} />
              <Text x={80} y={15} fontSize={7.5} textAnchor="middle" fill="#15803D">30 DAYS</Text>

              <Rect x={204} y={2} width={72} height={20} rx={10} fill="#F8FAFC" stroke="#94A3B8" strokeWidth={1} />
              <Text x={240} y={15} fontSize={7.5} textAnchor="middle" fill="#0F172A">60 DAYS</Text>

              <Rect x={364} y={2} width={72} height={20} rx={10} fill="#F8FAFC" stroke="#94A3B8" strokeWidth={1} />
              <Text x={400} y={15} fontSize={7.5} textAnchor="middle" fill="#0F172A">90 DAYS</Text>
            </Svg>
          </View>

          {/* 3 Milestone Detail Cards */}
          <View style={[styles.grid3, { marginTop: 4, marginBottom: 0, alignItems: 'flex-start' }]}>
            {milestonePathway.filter(Boolean).map((p, idx) => {
              const mPointers = toPdfPointers(
                [p.deliverables, p.steps, p.actions, p.bullets],
                p.goal || p.plan,
                [
                  p.deliverable ? `Deliverable: ${p.deliverable}` : '',
                  p.successSignal ? `Target: ${p.successSignal}` : '',
                ]
              )
              return (
                <View key={idx} style={styles.col3}>
                  <View style={styles.milestoneCard}>
                    {p?.locked ? (
                      <Text style={{ fontSize: 7, color: '#64748B', fontStyle: 'italic' }}>
                        {safeStr(p.lockedReason, 'Locked - Book Free 1:1 Call to Unlock')}
                      </Text>
                    ) : (
                      <View>
                        <Text style={{ fontSize: 7.8, fontFamily: 'Helvetica-Bold', color: '#0F172A', marginBottom: 3 }}>
                          {safeStr(p.stage)}
                        </Text>
                        {mPointers.map((pt, pIdx) => (
                          <Text key={pIdx} style={{ fontSize: 6.5, color: '#475569', lineHeight: 1.25, marginBottom: pIdx < mPointers.length - 1 ? 2 : 0 }}>
                            • {pt}
                          </Text>
                        ))}
                        <View style={{ borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingTop: 2, marginTop: 3 }}>
                          <Text style={{ fontSize: 6.5, color: '#64748B' }}>
                            <Text style={{ fontFamily: 'Helvetica-Bold' }}>Target: </Text>
                            {safeStr(p.successSignal || p.deliverable)}
                          </Text>
                        </View>
                      </View>
                    )}
                  </View>
                </View>
              )
            })}
          </View>
        </View>

        {/* ─────────────────────────────────────────────────────────────
            4. RESUME AUDIT & SIDE-BY-SIDE SUMMARY REWRITE
            ───────────────────────────────────────────────────────────── */}
        <View style={styles.sectionTitleRow} minPresenceAhead={90} wrap={false}>
          <Text style={styles.sectionTitle}>Resume Deep Diagnosis & ATS Scoring</Text>
          <Text style={styles.sectionTag}>5-POINT RUBRIC</Text>
        </View>

        <View style={styles.card}>
          {Object.entries(resumeSectionAudit)
            .filter(([secKey]) => secKey !== 'header' || !resumeSectionAudit.headerAndContact)
            .map(([secKey, secVal]) => {
            const score = secVal?.score10 ?? 7
            const isCrit = score < 6
            const isWarn = score >= 6 && score < 8
            const title = secVal?.name || secKey.replace(/([A-Z])/g, ' $1')
            return (
              <View key={secKey} wrap={false} style={{ borderBottomWidth: 1, borderBottomColor: '#F1F5F9', paddingVertical: 2.5 }}>
                <View style={styles.rowBetween}>
                  <Text style={{ fontSize: 7.6, fontFamily: 'Helvetica-Bold', color: '#0F172A', textTransform: 'capitalize' }}>
                    {title}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <Text style={{ fontSize: 7.2, fontFamily: 'Helvetica-Bold', color: isCrit ? '#DC2626' : isWarn ? '#D97706' : '#16A34A' }}>
                      {score}/10
                    </Text>
                    <Text style={isCrit ? styles.tagCritical : isWarn ? styles.tagWarn : styles.tagPass}>
                      {isCrit ? 'FIX REQUIRED' : isWarn ? 'NEEDS POLISH' : 'PASS'}
                    </Text>
                  </View>
                </View>
                {secVal?.hurtingReason && (
                  <Text style={{ fontSize: 6.8, color: '#DC2626', marginTop: 1 }}>
                    <Text style={{ fontFamily: 'Helvetica-Bold' }}>Issue: </Text>
                    {safeStr(secVal.hurtingReason)}
                  </Text>
                )}
                {secVal?.requiredImprovement && (
                  <Text style={{ fontSize: 6.8, color: '#475569', marginTop: 1 }}>
                    <Text style={{ fontFamily: 'Helvetica-Bold', color: '#15803D' }}>Fix: </Text>
                    {safeStr(secVal.requiredImprovement)}
                  </Text>
                )}
              </View>
            )
          })}
        </View>

        {/* Side-by-Side Executive Summary Rewrite */}
        {(() => {
          const recruiterFindings =
            (Array.isArray(resumeAgent?.humanRecruiterDiagnosis) && resumeAgent.humanRecruiterDiagnosis.length > 0
              ? resumeAgent.humanRecruiterDiagnosis
              : null) ||
            (Array.isArray(resumeDashboard?.humanRecruiterDiagnosis) && resumeDashboard.humanRecruiterDiagnosis.length > 0
              ? resumeDashboard.humanRecruiterDiagnosis
              : null) ||
            (Array.isArray(reportData?.humanRecruiterDiagnosis) && reportData.humanRecruiterDiagnosis.length > 0
              ? reportData.humanRecruiterDiagnosis
              : [])
          if (!recruiterFindings.length) return null
          return (
            <View style={{ marginTop: 8 }}>
              <View style={styles.sectionTitleRow} minPresenceAhead={70} wrap={false}>
                <Text style={styles.sectionTitle}>6-Second Recruiter Reality Check</Text>
                <Text style={styles.sectionTag}>HUMAN SCREENING</Text>
              </View>
              <View style={styles.card}>
                {recruiterFindings.map((item, idx) => {
                  const sev = String(item?.severity || 'medium').toLowerCase()
                  const tagStyle = sev === 'high' ? styles.tagCritical : sev === 'polish' ? styles.tagPass : styles.tagWarn
                  return (
                    <View
                      key={idx}
                      wrap={false}
                      style={{
                        borderBottomWidth: idx < recruiterFindings.length - 1 ? 1 : 0,
                        borderBottomColor: '#F1F5F9',
                        paddingVertical: 3.5,
                      }}
                    >
                      <View style={styles.rowBetween}>
                        <Text style={{ fontSize: 7.4, fontFamily: 'Helvetica-Bold', color: '#0F172A' }}>
                          {safeStr(item.area, 'Recruiter Review')}
                        </Text>
                        <Text style={tagStyle}>{sev.toUpperCase()}</Text>
                      </View>
                      <Text style={{ fontSize: 7, fontFamily: 'Helvetica-Bold', color: '#1E293B', marginTop: 1.5 }}>
                        {safeStr(item.finding)}
                      </Text>
                      {item.whyRecruitersCare ? (
                        <Text style={{ fontSize: 6.6, color: '#64748B', marginTop: 1 }}>
                          <Text style={{ fontFamily: 'Helvetica-Bold' }}>Why recruiters care: </Text>
                          {safeStr(item.whyRecruitersCare)}
                        </Text>
                      ) : null}
                      <Text style={{ fontSize: 6.6, color: '#15803D', marginTop: 1 }}>
                        <Text style={{ fontFamily: 'Helvetica-Bold' }}>Exact fix: </Text>
                        {safeStr(item.exactFix)}
                      </Text>
                    </View>
                  )
                })}
              </View>
            </View>
          )
        })()}

        {/* Side-by-Side Executive Summary Rewrite */}
        <View style={styles.sectionTitleRow} minPresenceAhead={90} wrap={false}>
          <Text style={styles.sectionTitle}>Side-by-Side Executive Summary Rewrite</Text>
          <Text style={styles.sectionTag}>SIDE-BY-SIDE DIFF</Text>
        </View>

        <View style={styles.grid2}>
          <View style={styles.col2}>
            <View style={styles.diffOriginalCard}>
              <View style={[styles.rowBetween, { marginBottom: 2 }]}>
                <Text style={{ fontSize: 6.8, fontFamily: 'Helvetica-Bold', color: '#DC2626' }}>
                  BEFORE: GENERIC SUMMARY
                </Text>
                <Text style={styles.tagCritical}>WEAK</Text>
              </View>
              <Text style={styles.monoText}>
                {originalSummary}
              </Text>
            </View>
          </View>

          <View style={styles.col2}>
            <View style={styles.diffRewrittenCard}>
              <View style={[styles.rowBetween, { marginBottom: 2 }]}>
                <Text style={{ fontSize: 6.8, fontFamily: 'Helvetica-Bold', color: '#16A34A' }}>
                  AFTER: ROLE-ALIGNED EXECUTIVE REWRITE
                </Text>
                <Text style={summaryOpt?.summaryRewriteLocked || isRedacted ? styles.tagNeutral : styles.tagPass}>
                  {summaryOpt?.summaryRewriteLocked || isRedacted ? 'LOCKED' : 'OPTIMIZED'}
                </Text>
              </View>
              {summaryOpt?.summaryRewriteLocked || isRedacted ? (
                <Text style={{ fontSize: 7, color: '#64748B', fontStyle: 'italic' }}>
                  Locked - Book Free 1:1 Call to Unlock
                </Text>
              ) : (
                <Text style={styles.monoBold}>
                  {rewrittenSummary}
                </Text>
              )}
            </View>
          </View>
        </View>

        {/* Job Keywords Match Matrix */}
        <View style={styles.sectionTitleRow} minPresenceAhead={160} wrap={false}>
          <Text style={styles.sectionTitle}>Job Keywords Match</Text>
          <Text style={styles.sectionTag}>SKILLS MATCH</Text>
        </View>

        <View style={styles.grid3}>
          <View style={styles.col3}>
            <View style={styles.card}>
              <View style={[styles.rowBetween, { marginBottom: 3 }]}>
                <Text style={{ fontSize: 6.2, fontFamily: 'Helvetica-Bold', color: '#16A34A' }}>PROVEN IN YOUR JOBS</Text>
                <Text style={styles.tagPass}>{verifiedKeywords.length}</Text>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 3 }}>
                {verifiedKeywords.length > 0 ? (
                  verifiedKeywords.map((kw, idx) => (
                    <Text key={idx} style={styles.chipVerified}>{safeStr(kw)}</Text>
                  ))
                ) : (
                  <Text style={{ fontSize: 6.5, color: '#64748B', fontStyle: 'italic' }}>No verified skills identified in experience bullets.</Text>
                )}
              </View>
            </View>
          </View>

          <View style={styles.col3}>
            <View style={styles.card}>
              <View style={[styles.rowBetween, { marginBottom: 3, alignItems: 'flex-start' }]}>
                <Text style={{ fontSize: 6.2, fontFamily: 'Helvetica-Bold', color: '#D97706', flex: 1, paddingRight: 6 }}>
                  LISTED IN SKILLS ONLY (NOT DEMONSTRATED)
                </Text>
                <Text style={styles.tagWarn}>{skillsOnlyKeywords.length}</Text>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 3 }}>
                {skillsOnlyKeywords.length > 0 ? (
                  skillsOnlyKeywords.map((kw, idx) => {
                    const isWoven = wovenKeywordsSet.has(String(kw || '').toLowerCase().trim())
                    return (
                      <Text key={idx} style={isWoven ? styles.chipVerified : styles.chipSkillsOnly}>
                        {safeStr(kw)}{isWoven ? ' ✓ Added in Experience' : ''}
                      </Text>
                    )
                  })
                ) : (
                  <Text style={{ fontSize: 6.5, color: '#64748B', fontStyle: 'italic' }}>None listed exclusively in skills section.</Text>
                )}
                {lockedSkillsOnlyCount > 0 && (
                  <Text style={{ fontSize: 6.2, color: '#64748B', fontStyle: 'italic' }}>
                    +{lockedSkillsOnlyCount} more locked - Book Free 1:1 Strategy Call to Unlock
                  </Text>
                )}
              </View>
            </View>
          </View>

          <View style={styles.col3}>
            <View style={styles.card}>
              <View style={[styles.rowBetween, { marginBottom: 3, alignItems: 'flex-start' }]}>
                <Text style={{ fontSize: 6.2, fontFamily: 'Helvetica-Bold', color: '#DC2626', flex: 1, paddingRight: 6 }}>
                  MISSING TARGET KEYWORDS (UNPROVEN)
                </Text>
                <Text style={styles.tagCritical}>{missingKeywords.length + lockedMissingCount}</Text>
              </View>
              <View style={{ flexDirection: 'column', gap: 4 }}>
                {(missingCoreSkills.length > 0 || missingSupportingSkills.length > 0) ? (
                  <>
                    {missingCoreSkills.length > 0 && (
                      <View style={{ flexDirection: 'column', gap: 2 }}>
                        <Text style={{ fontSize: 5.5, fontFamily: 'Helvetica-Bold', color: '#991B1B' }}>
                          High-Priority (Must-Have)
                        </Text>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 3 }}>
                          {missingCoreSkills.map((kw, idx) => {
                            const isWoven = wovenKeywordsSet.has(String(kw || '').toLowerCase().trim())
                            return (
                              <Text key={`core-${idx}`} style={isWoven ? styles.chipVerified : styles.chipMissing}>
                                {safeStr(kw)}{isWoven ? ' ✓ Added in Experience' : ''}
                              </Text>
                            )
                          })}
                        </View>
                      </View>
                    )}
                    {missingSupportingSkills.length > 0 && (
                      <View style={{ flexDirection: 'column', gap: 2 }}>
                        <Text style={{ fontSize: 5.5, fontFamily: 'Helvetica-Bold', color: '#92400E' }}>
                          Optional Tools
                        </Text>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 3 }}>
                          {missingSupportingSkills.map((kw, idx) => {
                            const isWoven = wovenKeywordsSet.has(String(kw || '').toLowerCase().trim())
                            return (
                              <Text key={`supp-${idx}`} style={isWoven ? styles.chipVerified : styles.chipMissing}>
                                {safeStr(kw)}{isWoven ? ' ✓ Added in Experience' : ''}
                              </Text>
                            )
                          })}
                        </View>
                      </View>
                    )}
                  </>
                ) : missingKeywords.length > 0 ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 3 }}>
                    {missingKeywords.map((kw, idx) => {
                      const isWoven = wovenKeywordsSet.has(String(kw || '').toLowerCase().trim())
                      return (
                        <Text key={idx} style={isWoven ? styles.chipVerified : styles.chipMissing}>
                          {safeStr(kw)}{isWoven ? ' ✓ Added in Experience' : ''}
                        </Text>
                      )
                    })}
                  </View>
                ) : (
                  <Text style={{ fontSize: 6.5, color: '#64748B', fontStyle: 'italic' }}>No missing critical skills detected.</Text>
                )}
                {lockedMissingCount > 0 && (
                  <Text style={{ fontSize: 6.2, color: '#64748B', fontStyle: 'italic' }}>
                    +{lockedMissingCount} more locked - Book Free 1:1 Strategy Call to Unlock
                  </Text>
                )}
                {(missingKeywords.length > 0 || missingCoreSkills.length > 0 || missingSupportingSkills.length > 0) && (
                  <Text style={{ fontSize: 7.5, color: '#64748B', marginTop: 6, lineHeight: 1.35 }}>
                    Note: We only add skills that naturally fit your experience. Include the missing skills above only if you&apos;re comfortable discussing them in an interview.
                  </Text>
                )}
              </View>
            </View>
          </View>
        </View>

        {/* Words & Style + STAR Method Check Summary Card */}
        {(() => {
          const wq = reportData?.writingQualityAudit || resumeAgent?.writingQualityAudit || resumeAgent?.dashboard?.writingQualityAudit || reportData?.dashboard?.writingQualityAudit || {}
          const star = wq.starMethodAudit || {}
          const buzzCount = Number(wq.aiBuzzwords?.count ?? wq.buzzwordsCount ?? (Array.isArray(wq.buzzwords) ? wq.buzzwords.length : 0))
          const repCount = Number(wq.repetitivePhrases?.count ?? wq.repeatedVerbsCount ?? (Array.isArray(wq.repeatedVerbs) ? wq.repeatedVerbs.length : 0))
          const tenseCount = Number(wq.powerPhraseMismatches?.count ?? wq.gerundsCount ?? wq.tenseIssuesCount ?? (Array.isArray(wq.gerundOpeners) ? wq.gerundOpeners.length : 0))
          const totalBullets = Number(star.totalBullets ?? wq.totalBullets ?? (bulletRewrites.length || 0))
          const starNeedCount = Number(star.nonStarCount ?? wq.starNeedsWorkCount ?? bulletRewrites.length ?? 0)
          return (
            <View style={[styles.card, { marginTop: 4, marginBottom: 4 }]} wrap={false}>
              <View style={[styles.rowBetween, { marginBottom: 3 }]}>
                <Text style={{ fontSize: 7.8, fontFamily: 'Helvetica-Bold', color: '#0F172A' }}>
                  Words &amp; Style + STAR Method Check
                </Text>
                <Text style={starNeedCount > 0 ? styles.tagWarn : styles.tagPass}>
                  {starNeedCount} of {Math.max(starNeedCount, totalBullets)} bullets need STAR
                </Text>
              </View>
              <View style={styles.grid4}>
                <View style={styles.col4}>
                  <View style={styles.kpiTile}>
                    <Text style={styles.kpiTileLabel}>AI Buzzwords</Text>
                    <Text style={styles.kpiTileVal}>{buzzCount}</Text>
                    <Text style={styles.kpiTileSub}>{buzzCount === 0 ? 'Clean phrasing' : 'Replace clichés'}</Text>
                  </View>
                </View>
                <View style={styles.col4}>
                  <View style={styles.kpiTile}>
                    <Text style={styles.kpiTileLabel}>Repeated Verbs</Text>
                    <Text style={styles.kpiTileVal}>{repCount}</Text>
                    <Text style={styles.kpiTileSub}>{repCount === 0 ? 'Good variety' : 'Vary openers'}</Text>
                  </View>
                </View>
                <View style={styles.col4}>
                  <View style={styles.kpiTile}>
                    <Text style={styles.kpiTileLabel}>Power Verbs &amp; Tense</Text>
                    <Text style={styles.kpiTileVal}>{tenseCount}</Text>
                    <Text style={styles.kpiTileSub}>{tenseCount === 0 ? 'Active tense' : '-ing / tense fixes'}</Text>
                  </View>
                </View>
                <View style={styles.col4}>
                  <View style={styles.kpiTile}>
                    <Text style={styles.kpiTileLabel}>STAR Method</Text>
                    <Text style={styles.kpiTileVal}>{starNeedCount}</Text>
                    <Text style={styles.kpiTileSub}>Need Situation/Result</Text>
                  </View>
                </View>
              </View>
            </View>
          )
        })()}

        {/* ─────────────────────────────────────────────────────────────
            5. SIDE-BY-SIDE BULLET REWRITES
            ───────────────────────────────────────────────────────────── */}
        <View style={styles.sectionTitleRow} minPresenceAhead={90} wrap={false}>
          <Text style={styles.sectionTitle}>High-Impact Bullet Rewrites (STAR Method Framework)</Text>
          <Text style={styles.sectionTag}>FULL SUITE</Text>
        </View>

        <View style={[styles.card, { padding: 5, marginBottom: 5 }]} wrap={false}>
          <Text style={{ fontSize: 6.8, fontFamily: 'Helvetica-Bold', color: '#15803D', marginBottom: 1 }}>
            5-PART RESUME PLAYBOOK FORMULA:
          </Text>
          <Text style={{ fontSize: 6.8, color: '#334155' }}>
            Strong Action Verb + Hard Technical Tool/Scope + Scale/Collaboration + Natural Calibrated Metric + Business Outcome.
          </Text>
        </View>

        {bulletRewrites.length > 0 ? (
          <>
            {bulletRewrites.map((b, idx) => (
            <View key={idx} style={styles.bulletBentoCard} wrap={false}>
              <View style={[styles.rowBetween, { marginBottom: 2 }]}>
                <Text style={{ fontSize: 7.8, fontFamily: 'Helvetica-Bold', color: '#0F172A' }}>
                  Bullet Rewrite #{idx + 1}
                </Text>
                <View style={{ flexDirection: 'row', gap: 3 }}>
                  {b.evidenceStatus === 'CANDIDATE_CONFIRMED' && (
                    <Text style={[styles.tagPass, { backgroundColor: '#DCFCE7', color: '#15803D' }]}>
                      CONFIRMED METRIC
                    </Text>
                  )}
                  {b.evidenceStatus === 'CALCULATED' && (
                    <Text style={[styles.tagPass, { backgroundColor: '#F0FDF4', color: '#15803D' }]}>
                      CALCULATED IMPACT
                    </Text>
                  )}
                  {b.isNewAdded && (
                    <Text style={[styles.tagPass, { backgroundColor: '#E0F2FE', color: '#0369A1' }]}>
                      NEW ADDED
                    </Text>
                  )}
                  <Text style={styles.tagNeutral}>STAR METHOD SYNTAX</Text>
                </View>
              </View>

              <View style={styles.grid2}>
                <View style={styles.col2}>
                  <View style={styles.diffOriginalCard}>
                    <Text style={{ fontSize: 6.2, fontFamily: 'Helvetica-Bold', color: '#DC2626', marginBottom: 2 }}>
                      BEFORE (ORIGINAL WEAK / UNQUANTIFIED):
                    </Text>
                    <Text style={styles.monoText}>{safeStr(b.original || b.bullet || b.originalText)}</Text>
                  </View>
                </View>

                <View style={styles.col2}>
                  <View style={styles.diffRewrittenCard}>
                    <Text style={{ fontSize: 6.2, fontFamily: 'Helvetica-Bold', color: '#16A34A', marginBottom: 2 }}>
                      AFTER (MEASURABLE IMPACT & OUTCOME):
                    </Text>
                    <Text style={styles.monoBold}>{safeStr(b.rewritten || b.suggestedRewrite || b.correctedText || b.improved)}</Text>
                  </View>
                </View>
              </View>

              {(b.whyItWorks || b.why || b.critique) && (
                <View style={{ marginTop: 2, paddingTop: 2, borderTopWidth: 1, borderTopColor: '#F1F5F9' }}>
                  {b.critique && (
                    <Text style={{ fontSize: 6.5, color: '#DC2626', marginBottom: 1 }}>
                      <Text style={{ fontFamily: 'Helvetica-Bold', color: '#991B1B' }}>Issue: </Text>
                      {safeStr(b.critique)}
                    </Text>
                  )}
                  <Text style={{ fontSize: 6.8, color: '#166534' }}>
                    <Text style={{ fontFamily: 'Helvetica-Bold', color: '#14532D' }}>Focus: </Text>
                    {safeStr(b.focusNote || b.whyItWorks || b.why || 'Restructures task description into verified STAR Method format: Situation/Task + Action + Measurable Result.')}
                  </Text>
                  {Array.isArray(b.addedMetrics) && b.addedMetrics.length > 0 ? (
                    <Text style={{ fontSize: 6.3, color: '#B45309', marginTop: 1.5 }}>
                      <Text style={{ fontFamily: 'Helvetica-Bold' }}>Added Metrics (Verify): </Text>
                      {b.addedMetrics.map(safeStr).join(' • ')}
                    </Text>
                  ) : null}
                  {Array.isArray(b.addedKeywords) && b.addedKeywords.length > 0 ? (
                    <Text style={{ fontSize: 6.3, color: '#15803D', marginTop: 1 }}>
                      <Text style={{ fontFamily: 'Helvetica-Bold' }}>Added Keywords: </Text>
                      {b.addedKeywords.map(safeStr).join(' • ')}
                    </Text>
                  ) : null}
                  {b.metricNote ? (
                    <Text style={{ fontSize: 6.2, color: '#64748B', marginTop: 1 }}>
                      Note: {safeStr(b.metricNote)}
                    </Text>
                  ) : null}
                </View>
              )}
            </View>
            ))}
            {effectiveLockedBulletsCount > 0 &&
              Array.from({ length: effectiveLockedBulletsCount }).map((_, lIdx) => (
                <View key={`locked_b_${lIdx}`} style={[styles.card, { padding: 5, marginBottom: 4 }]} wrap={false}>
                  <View style={styles.rowBetween}>
                    <Text style={{ fontSize: 7.4, fontFamily: 'Helvetica-Bold', color: '#0F172A' }}>
                      Bullet Rewrite #{bulletRewrites.length + lIdx + 1}
                    </Text>
                    <Text style={{ fontSize: 7, color: '#64748B', fontStyle: 'italic' }}>
                      Locked - Book Free 1:1 Call to Unlock
                    </Text>
                  </View>
                </View>
              ))}
          </>
        ) : (
          <View style={[styles.card, { padding: 12, alignItems: 'center' }]} wrap={false}>
            <Text style={{ fontSize: 8.5, fontFamily: 'Helvetica-Bold', color: '#16A34A', marginBottom: 2 }}>
              PASS: All Experience Bullets Meet Recruiter Standards
            </Text>
            <Text style={{ fontSize: 7.2, color: '#475569', textAlign: 'center' }}>
              All experience bullets meet quantification and action-verb benchmarks.
            </Text>
          </View>
        )}

        {/* ─────────────────────────────────────────────────────────────
            6. LINKEDIN STUDIO, 2x2 BENTO ABOUT & STRATEGY CALL CTA
            ───────────────────────────────────────────────────────────── */}
        <View style={styles.sectionTitleRow} minPresenceAhead={90} wrap={false}>
          <Text style={styles.sectionTitle}>LinkedIn Studio & Recruiter Search SEO</Text>
          <Text style={styles.sectionTag}>PROFILE AUDIT</Text>
        </View>

        {/* Candidate LinkedIn Identity & Score Header */}
        <View style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 }]} wrap={false}>
          {safeLinkedinPhoto ? (
            <Image
              src={safeLinkedinPhoto}
              style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: '#E2E8F0', objectFit: 'cover' }}
            />
          ) : (
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: '#F0FDF4',
                borderWidth: 1,
                borderColor: '#BBF7D0',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ fontSize: 14, fontFamily: 'Helvetica-Bold', color: '#166534' }}>
                {candidateInitials}
              </Text>
            </View>
          )}
          <View style={{ flex: 1 }}>
            <View style={styles.rowBetween}>
              <Text style={{ fontSize: 9, fontFamily: 'Helvetica-Bold', color: '#0F172A' }}>
                {candidateName}
              </Text>
              {linkedinScoreVal != null && (
                <Text style={{ fontSize: 8, fontFamily: 'Helvetica-Bold', color: '#166534' }}>
                  LinkedIn Score: {Math.round(Number(linkedinScoreVal))}/100
                </Text>
              )}
            </View>
            {linkedinProfileUrl ? (
              <Link src={linkedinProfileUrl} style={{ textDecoration: 'none', marginTop: 2 }}>
                <Text style={{ fontSize: 7, color: '#15803D' }}>{safeStr(linkedinProfileUrl)}</Text>
              </Link>
            ) : (
              <Text style={{ fontSize: 7, color: '#64748B', marginTop: 2 }}>
                Target Positioning: {targetRole}
              </Text>
            )}
          </View>
        </View>

        <View style={styles.card}>
          {Object.entries(linkedinAudit).map(([secKey, secVal]) => {
            const score = secVal?.score10 ?? 7
            const isCrit = score < 6
            const isWarn = score >= 6 && score < 8
            const title = secVal?.name || secKey.replace(/([A-Z])/g, ' $1')
            return (
              <View key={secKey} wrap={false} style={{ borderBottomWidth: 1, borderBottomColor: '#F1F5F9', paddingVertical: 2 }}>
                <View style={styles.rowBetween}>
                  <Text style={{ fontSize: 7.5, fontFamily: 'Helvetica-Bold', color: '#0F172A', textTransform: 'capitalize' }}>
                    {title}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <Text style={{ fontSize: 7.2, fontFamily: 'Helvetica-Bold', color: isCrit ? '#DC2626' : isWarn ? '#D97706' : '#16A34A' }}>
                      {score}/10
                    </Text>
                    <Text style={isCrit ? styles.tagCritical : isWarn ? styles.tagWarn : styles.tagPass}>
                      {isCrit ? 'FIX' : isWarn ? 'POLISH' : 'PASS'}
                    </Text>
                  </View>
                </View>
                {secVal?.hurtingReason && (
                  <Text style={{ fontSize: 6.8, color: '#DC2626', marginTop: 1 }}>
                    {safeStr(secVal.hurtingReason)}
                  </Text>
                )}
              </View>
            )
          })}
        </View>

        {/* 3 AI Recruiter Headlines */}
        <View style={styles.sectionTitleRow} minPresenceAhead={90} wrap={false}>
          <Text style={styles.sectionTitle}>Recruiter-Searchable Headline Options (Recruiter-SEO Optimized)</Text>
          <Text style={styles.sectionTag}>SEARCH INDEXED</Text>
        </View>

        {linkedinHeadlines.map((h, idx) => {
          if (h?.locked) {
            return (
              <View key={idx} style={[styles.card, { padding: 5, marginBottom: 4 }]} wrap={false}>
                <View style={styles.rowBetween}>
                  <Text style={{ fontSize: 7.2, fontFamily: 'Helvetica-Bold', color: '#15803D' }}>
                    Option 0{idx + 1}
                  </Text>
                  <Text style={{ fontSize: 7, color: '#64748B', fontStyle: 'italic' }}>
                    {safeStr(h.lockedReason, 'Locked - Book Free 1:1 Call to Unlock')}
                  </Text>
                </View>
              </View>
            )
          }
          const headlineStr = safeStr(h.headline)
          return (
            <View key={idx} style={styles.card} wrap={false}>
              <View style={[styles.rowBetween, { marginBottom: 1 }]}>
                <Text style={{ fontSize: 7.2, fontFamily: 'Helvetica-Bold', color: '#15803D' }}>
                  Option 0{idx + 1} • {safeStr(h.formula || h.style || 'Best Overall • Recommended')}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Text style={{ fontSize: 6.2, fontFamily: 'Helvetica-Bold', color: '#64748B', backgroundColor: '#F1F5F9', paddingVertical: 1, paddingHorizontal: 3.5, borderRadius: 2 }}>
                    {headlineStr.length}/220 chars
                  </Text>
                  <Text style={styles.tagNeutral}>RECRUITER-SEO</Text>
                </View>
              </View>
              <Text style={{ fontSize: 7.6, fontFamily: 'Helvetica-Bold', color: '#0F172A', marginBottom: 1 }}>
                {headlineStr}
              </Text>
              {h.whyItWorks && (
                <Text style={{ fontSize: 6.8, color: '#64748B' }}>
                  <Text style={{ fontFamily: 'Helvetica-Bold' }}>Why it works: </Text>
                  {safeStr(h.whyItWorks)}
                </Text>
              )}
            </View>
          )
        })}

        {/* 3-Paragraph Storytelling About Narrative */}
        <View style={styles.sectionTitleRow} minPresenceAhead={90} wrap={false}>
          <Text style={styles.sectionTitle}>Story-Driven LinkedIn About Rewrite (3-Paragraph Architecture)</Text>
          <Text style={styles.sectionTag}>~1,000 CHARACTERS</Text>
        </View>

        <View style={styles.card} wrap={false}>
          {/* Paragraph 1 */}
          <View style={[styles.aboutPillar, { marginBottom: 3 }]}>
            <Text style={styles.aboutPillarLabel}>1. PROFESSIONAL JOURNEY & CREDIBILITY HOOK</Text>
            <Text style={styles.aboutPillarText}>{journeyText}</Text>
          </View>

          {(aboutRewrite?.locked || linkedinAgent.optimizations?.aboutRewriteLocked) ? (
            <View style={styles.aboutPillar}>
              <Text style={styles.aboutPillarLabel}>2 & 3. SPECIALIZATION, PROOF & CTA</Text>
              <Text style={{ fontSize: 7, color: '#64748B', fontStyle: 'italic' }}>
                Locked - Book Free 1:1 Strategy Call to Unlock the remaining About rewrite & Experience upgrades
              </Text>
            </View>
          ) : (
            <>
              {/* Legacy Audience block if present in older saved report */}
              {Boolean(legacyAudienceText) && (
                <View style={[styles.aboutPillar, { marginBottom: 3 }]}>
                  <Text style={styles.aboutPillarLabel}>TARGET AUDIENCE & PROBLEM</Text>
                  <Text style={styles.aboutPillarText}>{legacyAudienceText}</Text>
                </View>
              )}

              {/* Paragraph 2 */}
              <View style={[styles.aboutPillar, { marginBottom: 3 }]}>
                <Text style={styles.aboutPillarLabel}>2. SPECIALIZATION & CONCRETE PROOF</Text>
                <Text style={styles.aboutPillarText}>{specializationText}</Text>
              </View>

              {/* Paragraph 3 */}
              <View style={[styles.aboutPillar, { marginBottom: aboutKeywords.length > 0 ? 3 : 0 }]}>
                <Text style={styles.aboutPillarLabel}>3. EDUCATION, DIRECTION & NETWORKING CTA</Text>
                <Text style={styles.aboutPillarText}>{networkingText}</Text>
              </View>
            </>
          )}

          {/* Keywords Weaved Footer if present & unlocked */}
          {!aboutRewrite?.locked && !linkedinAgent.optimizations?.aboutRewriteLocked && aboutKeywords.length > 0 && (
            <View style={[styles.rowBetween, { marginTop: 2, paddingTop: 3, borderTopWidth: 0.5, borderTopColor: '#E2E8F0' }]}>
              <Text style={{ fontSize: 6.2, fontFamily: 'Helvetica-Bold', color: '#15803D' }}>
                INDEXED KEYWORDS WEAVED:
              </Text>
              <Text style={{ fontSize: 6.2, fontFamily: 'Helvetica', color: '#64748B' }}>
                {aboutKeywords.slice(0, 8).join(' • ')}
              </Text>
            </View>
          )}
        </View>

        {/* Top Pinned & Missing Skills Bank */}
        <View style={styles.grid2}>
          <View style={styles.col2}>
            <View style={styles.card}>
              <Text style={{ fontSize: 6.8, fontFamily: 'Helvetica-Bold', color: '#15803D', marginBottom: 2 }}>
                TOP 3 PINNED SKILLS (RECRUITER CARDS)
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 3 }}>
                {pinnedSkills.map((sk, idx) => (
                  <Text key={idx} style={styles.chipVerified}>{safeStr(sk)}</Text>
                ))}
              </View>
            </View>
          </View>
          <View style={styles.col2}>
            <View style={styles.card}>
              <Text style={{ fontSize: 6.8, fontFamily: 'Helvetica-Bold', color: '#475569', marginBottom: 2 }}>
                HIGH-DEMAND SKILLS TO ADD
              </Text>
              {(linkedinAgent?.optimizations?.recommendedSkillsLocked || recommendedSkills.some((sk) => sk?.locked)) ? (
                <Text style={{ fontSize: 6.8, color: '#64748B', fontStyle: 'italic' }}>
                  Locked - Book Free 1:1 Call to Unlock
                </Text>
              ) : (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 3 }}>
                  {recommendedSkills.map((sk, idx) => (
                    <Text key={idx} style={styles.chipSkillsOnly}>{safeStr(sk)}</Text>
                  ))}
                </View>
              )}
            </View>
          </View>
        </View>

        {/* YOE-Matched Open-to-Work Titles & 3 Hiring Manager Searches */}
        {(() => {
          const hmSearches = (
            Array.isArray(reportData?.hiringManagerSearches) && reportData.hiringManagerSearches.length > 0
              ? reportData.hiringManagerSearches
              : Array.isArray(linkedinAgent?.hiringManagerSearches) && linkedinAgent.hiringManagerSearches.length > 0
              ? linkedinAgent.hiringManagerSearches
              : [
                  `Hiring ${targetRole}`,
                  `${targetRole} Manager OR Lead`,
                  `Talent Acquisition ${targetRole}`,
                ]
          ).slice(0, 3)

          const rawTitles = Array.isArray(linkedinAgent?.optimizations?.openToWorkTitles) && linkedinAgent.optimizations.openToWorkTitles.length > 0
            ? linkedinAgent.optimizations.openToWorkTitles
            : [targetRole, `${targetRole} Specialist`, `Associate ${targetRole}`]

          return (
            <View style={styles.grid2} wrap={false}>
              <View style={styles.col2}>
                <View style={styles.card}>
                  <Text style={{ fontSize: 6.8, fontFamily: 'Helvetica-Bold', color: '#15803D', marginBottom: 2 }}>
                    YOE-MATCHED OPEN-TO-WORK TITLES
                  </Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 3 }}>
                    {rawTitles.slice(0, 5).map((t, idx) => (
                      <Text key={idx} style={styles.chipVerified}>{safeStr(t)}</Text>
                    ))}
                  </View>
                </View>
              </View>
              <View style={styles.col2}>
                <View style={styles.card}>
                  <Text style={{ fontSize: 6.8, fontFamily: 'Helvetica-Bold', color: '#0F172A', marginBottom: 2 }}>
                    HIRING MANAGER LINKEDIN SEARCHES
                  </Text>
                  {hmSearches.map((q, idx) => (
                    <Text key={idx} style={{ fontSize: 6.5, color: '#334155', marginBottom: 1.5 }}>
                      {idx + 1}. {safeStr(q)}
                    </Text>
                  ))}
                </View>
              </View>
            </View>
          )
        })()}

        {/* Visual Identity & Crafture Network Card */}
        <View style={styles.grid2}>
          <View style={styles.col2}>
            <View style={styles.card}>
              <Text style={{ fontSize: 6.8, fontFamily: 'Helvetica-Bold', color: '#0F172A', marginBottom: 2 }}>
                PROFILE PHOTO AI STUDIO PROMPT
              </Text>
              {(linkedinAgent?.optimizations?.visualPromptsLocked || visualPrompts?.locked) ? (
                <Text style={{ fontSize: 6.8, color: '#64748B', fontStyle: 'italic', lineHeight: 1.25 }}>
                  Locked - Book Free 1:1 Call to Unlock
                </Text>
              ) : (
                <Text style={{ fontSize: 6.8, color: '#475569', lineHeight: 1.25 }}>
                  {safeStr(visualPrompts.profilePicturePrompt || visualPrompts.profilePhotoPrompt)}
                </Text>
              )}
            </View>
          </View>
          <View style={styles.col2}>
            <View style={styles.cardHighlighted}>
              <View style={[styles.rowBetween, { marginBottom: 2 }]}>
                <Text style={{ fontSize: 6.8, fontFamily: 'Helvetica-Bold', color: '#15803D' }}>
                  CRAFTURE NETWORK
                </Text>
                <Text style={styles.tagPass}>RECOMMENDED</Text>
              </View>
              <Text style={{ fontSize: 6.8, color: '#334155', lineHeight: 1.25 }}>
                {safeStr(networkingRec.recommendation || networkingRec.bottleneck)}
              </Text>
              <Link
                src={
                  cleanWaNum
                    ? `https://wa.me/${cleanWaNum}?text=${encodeURIComponent(`Hi Crafture team, I'm ${candidateName} targeting ${targetRole} (Career Health Score: ${overallScore == null ? 'not scored' : overallScore}/100) and I'd like to request access to Crafture Network.`)}`
                    : `https://wa.me/?text=${encodeURIComponent(`Hi Crafture team, I'm ${candidateName} targeting ${targetRole} (Career Health Score: ${overallScore == null ? 'not scored' : overallScore}/100) and I'd like to request access to Crafture Network.`)}`
                }
                style={{ fontSize: 6.8, fontFamily: 'Helvetica-Bold', color: '#15803D', marginTop: 4, textDecoration: 'underline' }}
              >
                Request Crafture Network Access on WhatsApp
              </Link>
            </View>
          </View>
        </View>

        {/* 7. Final Conversion, Community & Socials Section (tightened vertical spacing to stay on Page 8) */}
        <View style={{ marginTop: 0 }}>
          <EditorialBanner imageSrc={pdfCtaBanner}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <Image src={craftureLogo} style={{ width: 13, height: 13, borderRadius: 3 }} />
              <Text style={{ fontSize: 6.8, fontFamily: 'Helvetica-Bold', color: '#15803D', letterSpacing: 0.6, textTransform: 'uppercase' }}>
                {isReportUnlocked ? 'FULL REPORT UNLOCKED • NEXT STEPS' : 'PREVIEW • UNLOCK FULL ROADMAP'}
              </Text>
            </View>

            <Text style={{ fontSize: 12, fontFamily: 'Helvetica-Bold', color: '#0F172A', letterSpacing: -0.2, lineHeight: 1.2, marginTop: 2.5 }}>
              {isReportUnlocked
                ? `Ready to Execute Your ${targetRole} Transition Live?`
                : `Unlock Your Complete Career GPS Report & Updated ATS Resume`}
            </Text>

            <Text style={{ fontSize: 7.4, color: '#334155', lineHeight: 1.32, marginTop: 2.5 }}>
              {isReportUnlocked
                ? `Your full Career GPS report is unlocked. Book your free 1:1 strategy session to put your 30/60/90 roadmap to work, access free career tools, and connect with our tech community.`
                : `This is a short preview. To unlock your complete problem breakdown, full 7-day & 30/60/90 roadmap, rewritten resume bullets, free career tools & personalized guidance — book your free 1:1 strategy call.`}
            </Text>

            {/* Primary Action Row */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 4.5 }}>
              <Link
                src={bookingUrl}
                style={{
                  backgroundColor: '#15803D',
                  borderRadius: 5,
                  paddingVertical: 4.5,
                  paddingHorizontal: 10,
                  textDecoration: 'none',
                }}
              >
                <Text style={{ fontSize: 7.2, fontFamily: 'Helvetica-Bold', color: '#FFFFFF' }}>
                  Book Free 1-on-1 Strategy Call {'->'}
                </Text>
              </Link>

              <Link
                src={whatsappUrl}
                style={{
                  backgroundColor: '#059669',
                  borderRadius: 5,
                  paddingVertical: 4.5,
                  paddingHorizontal: 10,
                  textDecoration: 'none',
                }}
              >
                <Text style={{ fontSize: 7.2, fontFamily: 'Helvetica-Bold', color: '#FFFFFF' }}>
                  Connect on WhatsApp
                </Text>
              </Link>

              {showCommunityCta && (
                <Link
                  src={communityUrl}
                  style={{
                    backgroundColor: '#0F172A',
                    borderRadius: 5,
                    paddingVertical: 4.5,
                    paddingHorizontal: 10,
                    textDecoration: 'none',
                  }}
                >
                  <Text style={{ fontSize: 7.2, fontFamily: 'Helvetica-Bold', color: '#FFFFFF' }}>
                    {communityLabel} {'->'}
                  </Text>
                </Link>
              )}
            </View>
          </EditorialBanner>

          {/* Free Career Resources & Community Card + Social Footer kept together */}
          <View wrap={false}>
            <View style={[styles.card, { marginTop: 3.5, padding: 5, marginBottom: 3 }]}>
              <Text style={{ fontSize: 8, fontFamily: 'Helvetica-Bold', color: '#0F172A', marginBottom: 1.5 }}>
                What You Get on Your Free 1:1 Strategy Session
              </Text>
              <Text style={{ fontSize: 7.1, color: '#475569', lineHeight: 1.24 }}>
                • Full line-by-line ATS bullet rewrites &amp; recruiter keyword calibration for {targetRole}{'\n'}
                • Complete 7-Day Rapid Triage &amp; 30/60/90-Day Milestone Execution Roadmap{'\n'}
                • Free career tools, interview prep frameworks &amp; personalized guidance
              </Text>
            </View>

            {/* Company Social Media Footer (Strictly gated by Admin socialLinksConfig.enabled) */}
            {socialMasterEnabled && activeSocialItems.length > 0 && (
              <View
                style={{
                  marginTop: 3,
                  paddingTop: 3.5,
                  borderTopWidth: 1,
                  borderTopColor: '#E2E8F0',
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Image src={craftureLogo} style={{ width: 14, height: 14, borderRadius: 3 }} />
                <Text style={{ fontSize: 7.2, fontFamily: 'Helvetica-Bold', color: '#334155' }}>
                  Crafture Career GPS
                </Text>
              </View>

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                {activeSocialItems.map((item) => {
                  const hasValidCustomLogo =
                    typeof item.customLogoUrl === 'string' &&
                    (/^data:image\/(png|jpeg|jpg);base64,/i.test(item.customLogoUrl) ||
                      /^https?:\/\/.+\.(png|jpe?g)(\?.*)?$/i.test(item.customLogoUrl))
                  const lowerHint = `${item.iconType || ''} ${item.label || ''} ${item.url || ''}`.toLowerCase()
                  const resolvedIconType =
                    item.iconType && item.iconType !== 'website'
                      ? item.iconType
                      : lowerHint.includes('linkedin')
                        ? 'linkedin'
                        : lowerHint.includes('instagram')
                          ? 'instagram'
                          : lowerHint.includes('youtube') || lowerHint.includes('youtu.be')
                            ? 'youtube'
                            : 'website'
                  const iconColor =
                    resolvedIconType === 'linkedin'
                      ? '#0A66C2'
                      : resolvedIconType === 'instagram'
                        ? '#E1306C'
                        : resolvedIconType === 'youtube'
                          ? '#DC2626'
                          : resolvedIconType === 'x'
                            ? '#0F172A'
                            : '#15803D'
                  return (
                    <Link key={item.key || item.label} src={item.url} style={{ textDecoration: 'none', flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      {hasValidCustomLogo ? (
                        <Image src={item.customLogoUrl} style={{ width: 11, height: 11, borderRadius: 2, objectFit: 'contain' }} />
                      ) : (
                        <Svg width={10} height={10} viewBox="0 0 24 24">
                          {resolvedIconType === 'linkedin' && (
                            <Path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" fill={iconColor} />
                          )}
                          {resolvedIconType === 'instagram' && (
                            <Path d="M7.8 2h8.4C19.4 2 22 4.6 22 7.8v8.4a5.8 5.8 0 0 1-5.8 5.8H7.8C4.6 22 2 19.4 2 16.2V7.8A5.8 5.8 0 0 1 7.8 2m-.2 2A3.6 3.6 0 0 0 4 7.6v8.8C4 18.39 5.61 20 7.6 20h8.8a3.6 3.6 0 0 0 3.6-3.6V7.6C20 5.61 18.39 4 16.4 4H7.6m9.65 1.5a1.25 1.25 0 0 1 1.25 1.25A1.25 1.25 0 0 1 17.25 8 1.25 1.25 0 0 1 16 6.75a1.25 1.25 0 0 1 1.25-1.25M12 7a5 5 0 0 1 5 5 5 5 0 0 1-5 5 5 5 0 0 1-5-5 5 5 0 0 1 5-5m0 2a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3z" fill={iconColor} />
                          )}
                          {resolvedIconType === 'youtube' && (
                            <Path d="M10 15l5.19-3L10 9v6m11.56-7.83c.13.47.22 1.1.28 1.9.07.8.1 1.49.1 2.09L22 12c0 2.19-.16 3.8-.44 4.83-.25.9-.83 1.48-1.73 1.73-.47.13-1.33.22-2.65.28-1.3.07-2.49.1-3.59.1L12 19c-4.19 0-6.8-.16-7.83-.44-.9-.25-1.48-.83-1.73-1.73-.13-.47-.22-1.1-.28-1.9-.07-.8-.1-1.49-.1-2.09L2 12c0-2.19.16-3.8.44-4.83.25-.9.83-1.48 1.73-1.73.47-.13 1.33-.22 2.65-.28 1.3-.07 2.49-.1 3.59-.1L12 5c4.19 0 6.8.16 7.83.44.9.25 1.48.83 1.73 1.73z" fill={iconColor} />
                          )}
                          {(resolvedIconType === 'website' || resolvedIconType === 'x' || resolvedIconType === 'custom') && (
                            <Path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2m6.93 6h-2.95a15.65 15.65 0 0 0-1.38-3.56A8.03 8.03 0 0 1 18.93 8M12 4.04c.83 1.2 1.48 2.53 1.91 3.96h-3.82c.43-1.43 1.08-2.76 1.91-3.96M4.26 14A8.1 8.1 0 0 1 4 12c0-.69.09-1.36.26-2h3.38a16.52 16.52 0 0 0-.14 2c0 .68.05 1.35.14 2H4.26m.81 2h2.95a15.65 15.65 0 0 0 1.38 3.56A8.03 8.03 0 0 1 5.07 16m2.95-8H5.07a8.03 8.03 0 0 1 4.33-3.56A15.65 15.65 0 0 0 8.02 8M12 19.96c-.83-1.2-1.48-2.53-1.91-3.96h3.82c-.43 1.43-1.08 2.76-1.91 3.96M14.34 14H9.66a14.7 14.7 0 0 1-.16-2c0-.68.06-1.35.16-2h4.68c.1.65.16 1.32.16 2 0 .68-.06 1.35-.16 2m.26 5.56c.6-1.11 1.06-2.31 1.38-3.56h2.95a8.03 8.03 0 0 1-4.33 3.56M16.36 14c.09-.65.14-1.32.14-2 0-.68-.05-1.35-.14-2h3.38c.17.64.26 1.31.26 2 0 .69-.09 1.36-.26 2h-3.38z" fill={iconColor} />
                          )}
                        </Svg>
                      )}
                      <Text style={{ fontSize: 7.2, fontFamily: 'Helvetica-Bold', color: iconColor }}>
                        {item.label}
                      </Text>
                    </Link>
                  )
                })}
              </View>
              </View>
            )}
          </View>
        </View>
      </Page>
    </Document>
  )
}
