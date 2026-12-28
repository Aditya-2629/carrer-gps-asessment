import React, { useState, useMemo } from 'react'
import { getApiBaseUrl } from '../../lib/apiBase.js'
import { safeHref } from '../../lib/safeHref.js'
import { isPublicHttpsImageUrl } from '../../lib/publicHttpsImageUrl.js' // Round29 avatar img intranet guard
import TeaserLockBlock from '../TeaserLockBlock'
import { buildFallbackHeadlines } from '../../lib/roleAwareHeadlines'
import { SpotlightCard, ShinyText, MagnetButton } from '../motion'
import {
  LinkedinLogo,
  WarningCircle,
  ShieldWarning,
  ArrowRight,
  Copy,
  Check,
  Tag,
  Briefcase,
  CalendarBlank,
  Plus,
  TextT,
  PushPin,
  CheckCircle,
  Certificate,
  FolderSimple,
  Globe,
  Star,
  Users,
  MapPin,
  ArrowSquareOut,
  CaretDown,
  CaretUp,
  Article,
  ChatCircleText,
  SlidersHorizontal,
  ImageSquare,
  Camera,
  EnvelopeSimple,
  WhatsappLogo,
  Lightning,
} from '@phosphor-icons/react'
import ResumeScoreCard from './ResumeScoreCard.jsx'
import { ensureOpenToWork as repairHeadline, dedupeSkillChips } from '../../lib/reportMetrics.js'
import FeedbackThumbs from './FeedbackThumbs.jsx'
import useAppStore from '../../store/useAppStore'
import CrafturePoseMascot from '../common/CrafturePoseMascot'
import { getHiringManagerSearches, buildHiringManagerBooleanQuery, linkedInPeopleSearchUrl, deriveOpenToWorkTitlesByYoe } from '../../lib/hiringManagerQuery'
import { resolveLinkedInIdentity } from '../../lib/linkedinIdentity.js'

const severityChip = {
  high: 'bg-red-500/10 text-red-600 border border-red-500/20',
  medium: 'bg-amber-500/10 text-amber-600 border border-amber-500/20',
  low: 'bg-sky-500/10 text-sky-600 border border-sky-500/20',
}

const HEADLINE_FORMULA_LABELS = {
  0: 'Best Overall • Recommended',
  1: 'Specialized Focus',
  2: 'Broad Opportunities',
}

export function cleanTargetRoleTitle(prefix, baseRole) {
  if (!baseRole && !prefix) return 'Software Engineer'
  if (!baseRole) return String(prefix).trim()
  if (!prefix) {
    return String(baseRole)
      .replace(/^((?:senior|lead|principal|staff|junior|mid-level)\s+)(?:\1)+/i, '$1')
      .trim()
  }
  const clean = String(baseRole).replace(/^((?:senior|lead|principal|staff|junior|mid-level)\s+)+/i, '').trim()
  return `${String(prefix).trim()} ${clean}`.trim()
}

// Defensive helper to prevent React runtime crash from rendering raw objects
const safeText = (val) => {
  if (!val) return ''
  if (typeof val === 'string') return val
  if (typeof val === 'number') return String(val)
  if (typeof val === 'object') {
    return (
      val.text ||
      val.content ||
      val.fullText ||
      val.paragraph ||
      val.diagnosis ||
      val.message ||
      val.title ||
      val.name ||
      val.skill ||
      ''
    )
  }
  return String(val)
}

// Locked rule (Aditya, 24 Dec 2026): every rewritten LinkedIn headline must
// have "Open to Work" (Boolean search). Code-enforced, <=220 chars:
// if the phrase is missing, add it at the end; to make room, cut the other
// segments from the back, leaving the first title segment. Replace variants
// (#OpenToWork, open-to-work, Open for Work) with the exact phrase.
export function ensureOpenToWork(headline, maxChars = 220) {
  // 28 Dec: ek hi headline guard (reportMetrics mirror of backend
  // repairHeadlineText) — complete segment, dangling tail nahi,
  // word-boundary cut, "Open to Work" exact.
  return repairHeadline(headline)
}

function isConcreteTechSkill(skill) {
  if (!skill || typeof skill !== 'string') return false
  const trimmed = skill.trim()
  if (trimmed.length === 0 || trimmed.length > 26) return false
  if (/\s+and\s+/i.test(trimmed)) return false

  const words = trimmed.split(/\s+/)
  // 28 Dec hard/soft: soft skills hard nahi, 3-shabd tools hard hain
  if (/^(communication|leadership|teamwork|collaboration|problem solving|critical thinking|time management|stakeholder management|people management|conflict resolution|negotiation|presentation skills|interpersonal skills|adaptability|creativity|attention to detail|decision making|emotional intelligence|mentoring|coaching|public speaking|active listening|empathy|team leadership|team collaboration|verbal communication|written communication)$/i.test(trimmed)) return false
  if (words.length > 3 && !/\b(sql|python|tableau|excel|salesforce|sap|oracle|microsoft|aws|azure|kafka|spark|airflow|snowflake|databricks|looker|dbt|power bi|google cloud|amazon web|apache)\b/i.test(trimmed)) return false
  if (words.length > 5) return false

  const KNOWN_TOOLS = new Set([
    'sql', 'python', 'r', 'power bi', 'tableau', 'snowflake', 'bigquery', 'looker', 'looker studio',
    'dbt', 'databricks', 'excel', 'postgresql', 'postgres', 'mysql', 'oracle', 'aws', 'azure', 'gcp',
    'docker', 'kubernetes', 'git', 'java', 'c++', 'c#', 'go', 'golang', 'typescript', 'javascript',
    'react', 'node.js', 'nodejs', 'kafka', 'spark', 'pyspark', 'hadoop', 'airflow', 'pandas', 'numpy',
    'scikit-learn', 'tensorflow', 'pytorch', 'redshift', 'mongodb', 'redis', 'graphql', 'rest apis',
    'fastapi', 'spring boot', 'langchain', 'langgraph', 'rag', 'chromadb', 'jira', 'confluence', 'linux',
    'salesforce', 'alteryx', 'ssis', 'ssrs', 'ssas', 'sap', 'teradata', 'spark sql', 'etl', 'elt'
  ])

  const lower = trimmed.toLowerCase()
  if (KNOWN_TOOLS.has(lower)) return true
  if (/\b(sql|python|tableau|excel|salesforce|sap|oracle|microsoft|aws|azure|gcp|kafka|spark|airflow|snowflake|databricks|looker|dbt|power bi|google|amazon|apache|kubernetes|docker|react|angular|mongodb|postgresql|mysql|redis|terraform|jenkins|linux|hadoop|bigquery|redshift|alteryx|ssis|ssrs|vba|dax|jira|confluence|git|graphql|pandas|numpy|tensorflow|pytorch)\b/i.test(trimmed)) return true

  if (/^(sql|python|power\s+bi|tableau|snowflake|bigquery|looker|dbt|databricks|aws|azure|gcp|react|node|docker|kubernetes|kafka|spark|airflow|excel)/i.test(trimmed)) {
    return true
  }

  if (/analysis|investigation|reporting|management|strategy|methodology|definition|modelling|modeling|gathering/i.test(lower)) {
    return false
  }

  return words.length <= 2
}

function formatSkillName(skill) {
  if (!skill || typeof skill !== 'string') return ''
  const trimmed = skill.trim()
  const CANONICAL_CASING = {
    langgraph: 'LangGraph',
    langchain: 'LangChain',
    fastapi: 'FastAPI',
    chromadb: 'ChromaDB',
    'spring ai': 'Spring AI',
    'spring boot': 'Spring Boot',
    'next.js': 'Next.js',
    'power bi': 'Power BI',
    bigquery: 'BigQuery',
    'looker studio': 'Looker Studio',
    postgresql: 'PostgreSQL',
    mongodb: 'MongoDB',
    graphql: 'GraphQL',
    'rest apis': 'REST APIs',
    typescript: 'TypeScript',
    javascript: 'JavaScript',
    sql: 'SQL',
    kpi: 'KPI',
    kpis: 'KPIs',
    bi: 'BI',
    aws: 'AWS',
    gcp: 'GCP',
    etl: 'ETL',
    elt: 'ELT',
    ai: 'AI',
    ml: 'ML',
    api: 'API',
    apis: 'APIs',
    rag: 'RAG',
    llm: 'LLM',
    llms: 'LLMs',
    db: 'DB',
    r: 'R',
    ui: 'UI',
    ux: 'UX',
    dbt: 'dbt',
  }

  const exactCanon = CANONICAL_CASING[trimmed.toLowerCase()]
  if (exactCanon) return exactCanon

  if (/[a-z][A-Z]/.test(trimmed)) {
    return trimmed
  }

  const ACRONYMS = {
    sql: 'SQL',
    kpi: 'KPI',
    kpis: 'KPIs',
    bi: 'BI',
    aws: 'AWS',
    gcp: 'GCP',
    etl: 'ETL',
    elt: 'ELT',
    ai: 'AI',
    ml: 'ML',
    api: 'API',
    apis: 'APIs',
    rag: 'RAG',
    llm: 'LLM',
    llms: 'LLMs',
    db: 'DB',
    r: 'R',
    ui: 'UI',
    ux: 'UX',
    dbt: 'dbt',
  }

  return trimmed
    .split(/\s+/)
    .map((word) => {
      const lower = word.toLowerCase()
      if (ACRONYMS[lower]) return ACRONYMS[lower]
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
    })
    .join(' ')
}

function isValidSkill(skill) {
  if (!skill || typeof skill !== 'string') return false
  const trimmed = skill.trim()
  if (trimmed.length === 0 || trimmed.length > 35) return false
  const words = trimmed.split(/\s+/)
  if (words.length >= 4 && /\s+and\s+/i.test(trimmed)) return false
  return true
}

function LiveScrapedProfileSnapshot({ profileData, activitySignals, score = null }) {
  const [isBioExpanded, setIsBioExpanded] = useState(false)
  if (!profileData || typeof profileData !== 'object') return null

  const fullName =
    profileData.fullName ||
    profileData.name ||
    [profileData.firstName, profileData.lastName].filter(Boolean).join(' ') ||
    'Your LinkedIn profile'
  const rawHeadline = (profileData.headline || profileData.currentHeadline || profileData.title || '').trim()
  const headline = /^(not specified|not_specified|n\/a)$/i.test(rawHeadline) ? '' : rawHeadline
  const pictureUrl =
    profileData.photoUrl ||
    profileData.profilePicture ||
    profileData.avatar ||
    profileData.image ||
    profileData.pictureUrl ||
    profileData.profilePic ||
    profileData.profilePicHighQuality ||
    profileData.displayPictureUrl ||
    profileData.img ||
    ''
  // Round29: scraped/candidate-controlled pictureUrl seedha img src tha —
  // http/private-host candidate browser se fetch hota tha. Public https
  // (licdn) ya data raster hi; baaki initials fallback (flow nahi rukta).
  const safePictureUrl = isPublicHttpsImageUrl(pictureUrl)
    || /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(String(pictureUrl || ''))
    ? pictureUrl : ''
  const url = profileData.url || profileData.linkedinUrl || ''
  // No invented defaults: teaser identity may be partial (photo/name/
  // headline/score only) — a fake "500+" / "Not Specified" tile would
  // break the trust this card exists to build. Real values only.
  const connections = profileData.connectionsCount || profileData.connections || null
  const followers = profileData.followersCount || profileData.followers || null
  const location = typeof profileData.location === 'string'
    ? profileData.location
    : (profileData.location?.name || profileData.location?.text || '')
  // Teaser identity carries experiencesCount, not the experiences array.
  const experiencesCount = profileData.experiencesCount
    ?? (profileData.experiences || profileData.positions || []).length
  const about = (profileData.about || profileData.summary || '').trim()
  // Absent value = '—', never a fake '500+' / 'Not Specified'.
  const metaTiles = [
    { label: 'Connections', value: connections || '—', icon: Users },
    { label: 'Location', value: location || '—', icon: MapPin },
    { label: 'Roles Scraped', value: experiencesCount > 0 ? `${experiencesCount} Experience${experiencesCount === 1 ? '' : 's'}` : '—', icon: Briefcase },
    { label: 'Followers', value: followers || '—', icon: Users },
  ]

  const initials = fullName
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase() || 'LI'

  return (
    <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-card)] p-5 sm:p-6 space-y-4 shadow-xs">
      {/* Top row: Avatar + Name + Live Badge + Verified URL */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-14 h-14 rounded-full border-2 border-[#0a66c2]/30 overflow-hidden bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
            {safePictureUrl ? (
              <img
                src={safePictureUrl}
                alt={fullName}
                referrerPolicy="no-referrer"
                crossOrigin="anonymous"
                className="w-full h-full object-cover"
                onError={(e) => {
                  const currentSrc = e.currentTarget.getAttribute('src') || ''
                  const apiBase = getApiBaseUrl()
                  const targetProxy = `${apiBase}/linkedin-agent/avatar-proxy?url=${encodeURIComponent(safePictureUrl)}`
                  if (!currentSrc.includes('/api/linkedin-agent/avatar-proxy') && !currentSrc.includes('avatar-proxy?url=')) {
                    e.currentTarget.src = targetProxy
                  } else {
                    e.currentTarget.style.display = 'none'
                    if (e.currentTarget.parentElement) {
                      e.currentTarget.parentElement.innerText = initials
                    }
                  }
                }}
              />
            ) : (
              <span className="font-bold text-[#0a66c2] text-lg">{initials}</span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base sm:text-lg font-bold text-[var(--text-primary)]">{fullName}</h3>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                ✓ Verified Profile Signal
              </span>
              {typeof score === 'number' && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#0a66c2]/10 text-[#0a66c2] border border-[#0a66c2]/25 tabular-nums">
                  LinkedIn score {score}/100
                </span>
              )}
            </div>
            {url && (
              <a
                href={safeHref(url)}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-[#0a66c2] hover:underline inline-flex items-center gap-1 mt-0.5 break-all"
              >
                {url}
                <ArrowSquareOut size={13} />
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Sunken Headline Container */}
      {headline && (
        <div className="rounded-xl bg-slate-50 dark:bg-[#102118] border border-[var(--border-default)] p-3.5 space-y-1">
          <div className="text-[11px] uppercase tracking-wider font-semibold text-[var(--text-tertiary)]">
            Current Live Headline
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] italic leading-relaxed">
            "{headline}"
          </p>
        </div>
      )}

      {/* Metadata grid — real scraped values, '—' when absent */}
      {metaTiles.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          {metaTiles.map((tile) => {
            const TileIcon = tile.icon
            return (
              <div key={tile.label} className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-muted,#f8fafc)] dark:bg-[#102118] p-3">
                <div className="text-[11px] text-[var(--text-tertiary)] flex items-center gap-1.5 font-medium">
                  <TileIcon size={14} className="text-[#0a66c2]" />
                  {tile.label}
                </div>
                <div className="text-sm font-bold text-[var(--text-primary)] mt-1 truncate" title={String(tile.value)}>
                  {tile.value}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Collapsible About Bio */}
      {about && about !== 'Not Specified' && (
        <div className="rounded-xl border border-[var(--border-default)] p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Current Live About Section
            </span>
            <button
              type="button"
              onClick={() => setIsBioExpanded(!isBioExpanded)}
              className="text-xs text-[#0a66c2] hover:underline inline-flex items-center gap-1 font-medium cursor-pointer"
            >
              {isBioExpanded ? 'Hide Scraped Bio' : 'View Scraped Bio'}
              {isBioExpanded ? <CaretUp size={12} /> : <CaretDown size={12} />}
            </button>
          </div>
          {isBioExpanded && (
            <p className="text-xs text-[var(--text-secondary)] whitespace-pre-line leading-relaxed pt-2 border-t border-[var(--border-default)]">
              {about}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

export default function LinkedInDeepDiagnosis({ linkedinAgent: linkedinAgentProp, reportData: propReportData, isTeaserLocked = false, teaserLockProps = {} }) {
  const theme = useAppStore((s) => s.theme)
  const resumeAnalysis = useAppStore((s) => s.resumeAnalysis)
  const storeReportData = useAppStore((s) => s.reportData)
  const reportData = propReportData || storeReportData
  const variant = theme === 'dark' ? 'dark' : 'light'
  const [copiedId, setCopiedId] = useState(null)

  // Any agent shape counts (prop / linkedin_agent / linkedinAgent camel
  // copy) — a missing prop must not blank a real assessed profile.
  const linkedinAgent = linkedinAgentProp || reportData?.linkedin_agent || reportData?.linkedinAgent || null

  const activitySignals = linkedinAgent?.activitySignals || reportData?.linkedin_agent?.activitySignals || reportData?.linkedin_activity_signals || null

  // Identity merged field-by-field from every preserved shape
  // (linkedin_json / scrapedProfile / flat teaser fields). An empty
  // redacted stub no longer shadows the real profile, and identity
  // (photo/name/headline) or a score proves scrape+analysis happened:
  // teaser shows the identity card + score, never Blank/could-not-access.
  // Those states remain only when there is genuinely no data.
  const identity = useMemo(
    () => resolveLinkedInIdentity(reportData, linkedinAgentProp),
    [reportData, linkedinAgentProp]
  )
  const profileData = identity.profile
  const linkedInScore = identity.score
  const isBlankProfile = identity.isBlankProfile

  // Backend contract: if there is no LinkedIn data, score null + dataAvailable false
  // (not_provided / insufficient / inferred rejected). A score only when the
  // backend assessed the real profile — a score_breakdown or any default is
  // never proof of a score. No data = could-not-access, no score.
  const liAgent = identity.agent || linkedinAgent || null
  const hasLinkedInData = identity.hasLinkedInData
  const couldNotAccessLinkedIn = identity.couldNotAccess
  const linkedInAccessReason = liAgent?.reason || liAgent?.status || null
  // Falsehood list (USP: never hide) — duplicate type+claim only once.
  const truthIssues = (() => {
    const raw = liAgent?.truthIssues || reportData?.linkedin_agent?.truthIssues || []
    const seen = new Set()
    return (Array.isArray(raw) ? raw : []).filter((item) => {
      if (!item) return false
      const key = `${item.type || ''}|${item.linkedinClaim || item.claim || item.title || ''}`.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  })()
  const linkedInScoreReason = liAgent?.scoreReason || null

  // Extract actual candidate skills from canonical resume or resume_agent first
  const candidateSkillsPool = (
    reportData?.resume_agent?.canonicalResume?.skills ||
    reportData?.resume_agent?.candidateSnapshot?.coreSkills ||
    resumeAnalysis?.data?.canonicalResume?.skills ||
    resumeAnalysis?.data?.analysis?.candidateSnapshot?.coreSkills ||
    reportData?.resume_json?.skills ||
    reportData?.resume_json?.top_skills ||
    reportData?.skills ||
    []
  ).map((s) => (typeof s === 'string' ? s.trim() : (s?.name || ''))).filter(Boolean)

  const poolStr = candidateSkillsPool.join(' ').toLowerCase()
  const hasStrongDataSkills = /\b(?:sql|statistical analysis|hypothesis|a\/b testing|ab testing|tableau|power bi|pandas|bigquery|snowflake|dbt|bi|kpi|analytics|data modeling)\b/i.test(poolStr)
  const hasBackendFrameworks = /\b(?:react|angular|vue|django|flask|spring boot|express|kubernetes|docker|microservices)\b/i.test(poolStr)

  const GENERIC_ROLE_TITLES = new Set([
    'software professional',
    'technical professional',
    'professional',
    'candidate',
    'senior professional',
    'engineering professional',
  ])

  const isConcreteRole = (r) => {
    if (!r) return false
    // Round51: title object/array par .trim crash; sirf asal string role.
    const raw = typeof r === 'string' ? r
      : (typeof r === 'object' && !Array.isArray(r)
        ? [r.title, r.name, r.targetRole, r.rawAnswer, r.value].find((v) => typeof v === 'string') || ''
        : '')
    const s = raw.trim()
    return s.length >= 3 && !GENERIC_ROLE_TITLES.has(s.toLowerCase())
  }

  const roleCandidates = [
    reportData?.resume_agent?.candidateSnapshot?.targetRole,
    resumeAnalysis?.data?.analysis?.candidateSnapshot?.targetRole,
    resumeAnalysis?.data?.canonicalResume?.candidate?.targetRole,
    reportData?.user_answers?.targetRole,
    linkedinAgent?.targetRole,
    reportData?.assessment_agent?.candidateProfile?.targetRole,
    reportData?.target_role,
    reportData?.resume_json?.target_role,
  ]

  // Round51: target_role true/array String() se 'true'/'Data Analyst'
  // fake role, rawAnswer object crash lane — sirf asal string, warna
  // honest Professional (invented Software Engineer nahi).
  const concreteTarget = roleCandidates.find(isConcreteRole)
  const resolvedRaw = typeof concreteTarget === 'string' ? concreteTarget
    : concreteTarget && typeof concreteTarget === 'object'
      ? [concreteTarget.rawAnswer, concreteTarget.value, concreteTarget.title]
        .find((v) => typeof v === 'string') || ''
      : typeof reportData?.target_role === 'string' ? reportData.target_role : ''
  let targetRole = resolvedRaw.trim() || 'Professional'

  let isSoftwareRole = /software|developer|engineer|backend|frontend|fullstack|sde|web|cloud|devops/i.test(targetRole)
  let isDataRole = /data|analytics|bi|machine learning|ml|ai|scientist/i.test(targetRole)

  // Domain Override: If candidate has strong data skills and lacks backend web frameworks,
  // ensure isDataRole is true, isSoftwareRole is false, and generic/mismatched roles become 'Data Analyst'
  if (hasStrongDataSkills && !hasBackendFrameworks) {
    isDataRole = true
    isSoftwareRole = false
    if (!/data|analytics|bi|analyst/i.test(targetRole)) {
      targetRole = 'Data Analyst'
    }
  }

  const candidateSnap = reportData?.resume_agent?.candidateSnapshot || {}
  // Prioritize verified resume_json totalExperienceYears / years_of_experience first so parsed 8+ year timeline is never overridden by quiz buckets (e.g. "3–5" / "5+")
  const rawYoe = reportData?.resume_json?.totalExperienceYears ||
                 reportData?.resume_json?.years_of_experience ||
                 candidateSnap.yearsOfExperience ||
                 candidateSnap.experienceLevel ||
                 candidateSnap.experienceYears ||
                 candidateSnap.yearsExperience ||
                 reportData?.user_answers?.experience ||
                 ''

  let yoeNum = '3'
  if (typeof rawYoe === 'number' && rawYoe > 0) {
    yoeNum = String(Math.floor(rawYoe))
  } else {
    const yoeStr = String(rawYoe).trim()
    const rangeMatch = yoeStr.match(/(\d+)\s*[–—-]\s*(\d+)/)
    if (rangeMatch) {
      yoeNum = rangeMatch[2] // Take upper number of the range (e.g. "1–3" -> 3)
    } else {
      const singleMatch = yoeStr.match(/(\d+)/)
      if (singleMatch) {
        yoeNum = singleMatch[1]
      }
    }
  }
  const yoe = String(yoeNum).replace(/\++$/, '') || '3'

  const cleanCandidateSkills = candidateSkillsPool.slice(0, 8).map(formatSkillName).filter(Boolean)

  // Role-aware fallbacks if candidate skills are empty
  const defaultSkills = isSoftwareRole
    ? ['Python', 'JavaScript', 'React', 'Node.js', 'AWS', 'Docker']
    : isDataRole
      ? ['SQL', 'Python', 'Power BI', 'Tableau', 'Excel']
      : ['Strategy', 'Project Management', 'Stakeholder Management', 'Process Optimization']

  const effectiveSkills = cleanCandidateSkills.length >= 3 ? cleanCandidateSkills : defaultSkills
  const coreSkillList = effectiveSkills.slice(0, 3)
  const skillsStr = coreSkillList.join(', ')

  const fallbackHeadline = isSoftwareRole
    ? `${targetRole} | ${skillsStr} | Scalable Systems & Cloud Architecture`
    : isDataRole
      ? `${targetRole} | ${skillsStr} | Enterprise Analytics & Data Strategy`
      : `${targetRole} | ${skillsStr} | Driving Operational Excellence`

  // 3-Paragraph Storytelling Framework for LinkedIn About (~1,000 chars / ~900–1,150 chars)
  const richFallbackJourney = isSoftwareRole
    ? `Over the past ${yoe}+ years, I have focused my engineering career on architecting resilient cloud backends, modernizing distributed microservices, and solving intricate scalability bottlenecks. As a ${targetRole}, I translate complex architectural challenges into high-velocity production solutions while driving measurable delivery impact.`
    : isDataRole
    ? `Over the past ${yoe}+ years, I have dedicated my career to transforming fragmented datasets into trusted analytical architectures, automated pipelines, and actionable executive intelligence. As a ${targetRole}, I specialize in optimizing query performance and building scalable data models that eliminate reporting bottlenecks.`
    : `Over the past ${yoe}+ years, I have orchestrated cross-functional initiatives, modernizing legacy operational workflows and driving measurable efficiency. As a ${targetRole}, I bridge technical execution with business strategy to accelerate organizational delivery.`

  const richFallbackSpecialization = isSoftwareRole
    ? `My technical specialization centers on ${skillsStr || 'React, TypeScript, Node.js, and AWS'}, engineering modular systems designed for low-latency performance and high reliability. By coupling domain-driven design with automated test coverage and containerized CI/CD delivery, I eliminate system bottlenecks and ensure platform stability under production demand.`
    : isDataRole
    ? `My methodology pairs dimensional data modeling with automated query optimization and rigorous validation using ${skillsStr || 'SQL, Power BI, Python, and Snowflake'}. I focus on building dependable ingestion workflows and self-service analytics that empower leadership to make high-confidence decisions with zero reporting delay.`
    : `My leadership methodology centers on transparency, agile frameworks, and data-informed decision making. I use ${skillsStr || 'strategic roadmapping and cross-team alignment'} to build collaborative teams and steady delivery across key goals.`

  const richFallbackNetworking = isSoftwareRole
    ? `Grounding my work in modern cloud infrastructure and clean design principles, I remain focused on exploring emerging architectures and high-impact distributed systems. If you are scaling high-reliability platforms or looking for proven ${targetRole} expertise, let's connect and discuss how we can build together.`
    : isDataRole
    ? `I remain focused on advancing modern data stack practices and delivering clean data products that drive measurable business outcomes. If your organization is modernizing its analytics infrastructure or looking for dedicated ${targetRole} expertise, let's connect.`
    : `I remain dedicated to elevating organizational operational standards and driving scalable business impact. If you are expanding your leadership team or tackling operational transformation, let's connect.`

  const richFallbackAbout = `${richFallbackJourney}\n\n${richFallbackSpecialization}\n\n${richFallbackNetworking}`
  const fallbackAbout = richFallbackAbout

  const headline = ensureOpenToWork(linkedinAgent?.optimizations?.headlines?.[0]?.headline || fallbackHeadline)
  const aboutText = linkedinAgent?.optimizations?.aboutRewrite?.fullText ||
                    linkedinAgent?.optimizations?.aboutRewrite ||
                    fallbackAbout
  const pinnedSkills = linkedinAgent?.optimizations?.top3PinnedSkills?.length
    ? linkedinAgent.optimizations.top3PinnedSkills
    : coreSkillList

  const recruiterSeo = useMemo(() => {
    if (linkedinAgent?.recruiterSeo) return linkedinAgent.recruiterSeo
    if (reportData?.linkedin_agent?.recruiterSeo) return reportData.linkedin_agent.recruiterSeo
    if (reportData?.recruiterSeo) return reportData.recruiterSeo

    // Client-side deterministic evaluation fallback
    const liveHeadline = (profileData?.headline || headline || '').trim()
    const liveAbout = (profileData?.about || profileData?.summary || '').trim()
    const headlineLower = liveHeadline.toLowerCase()

    let score = 100
    const penalties = []

    if (/\b(aspiring|seeking|looking for|fresher|entry[\s-]level|actively looking)\b/i.test(headlineLower)) {
      score -= 21
      penalties.push({
        rule: 'WEAK_INTENT_KEYWORD',
        impact: '-21 pts',
        critique: 'Recruiter search algorithms prioritize active practitioners, not "aspiring" titles.',
      })
    }

    if (targetRole && !headlineLower.includes(targetRole.toLowerCase())) {
      score -= 22
      penalties.push({
        rule: 'MISSING_EXACT_ROLE_TITLE',
        impact: '-22 pts',
        critique: `Your headline does not contain exact keyword "${targetRole}", burying you in recruiter boolean queries.`,
      })
    }

    if (!liveHeadline.includes('|') && !liveHeadline.includes('•') && !liveHeadline.includes('–')) {
      score -= 15
      penalties.push({
        rule: 'UNSTRUCTURED_HEADLINE',
        impact: '-15 pts',
        critique: 'Headline lacks structured separator syntax (Role | Core Stack | Impact Metric).',
      })
    }

    if (!liveAbout || liveAbout.length < 100) {
      score -= 15
      penalties.push({
        rule: 'INSUFFICIENT_ABOUT_LENGTH',
        impact: '-15 pts',
        critique: 'About section is too brief (<150 characters) to pass recruiter semantic search filters.',
      })
    }

    const finalScore = Math.max(25, Math.min(score, 100))
    return {
      seoScore: finalScore,
      status: finalScore >= 80 ? 'RECRUITER_MAGNET' : finalScore >= 60 ? 'AVERAGE_VISIBILITY' : 'SEARCH_INVISIBLE',
      penalties,
    }
  }, [linkedinAgent, reportData, profileData, headline, targetRole])

  const isVisualItem = (item) => {
    if (!item) return false
    const str = [item.id, item.type, item.section, item.title, item.name, item.diagnosis].filter(Boolean).join(' ').toLowerCase()
    return /visual_photo|visual_banner|profile photo|cover banner|headshot|avatar zone/i.test(str)
  }

  const missingSections = (linkedinAgent?.missingSections || []).filter(Boolean).filter((s) => !isVisualItem(s))
  
  // Track keys from missingSections to avoid duplicating in discrepancies
  const missingSectionKeys = new Set(
    missingSections.flatMap((s) => [s.title?.toLowerCase().trim(), s.id?.toLowerCase().trim()]).filter(Boolean)
  )

  const discrepancies = (linkedinAgent?.discrepancies || [])
    .filter(Boolean)
    .filter((d) => !isVisualItem(d))
    .filter((d) => !/^(?:degree|degrees)\s+from\s+university$/i.test(String(d.resumeClaim || '').trim()))
    .filter((d) => {
      if (d.type === 'company_typo_unlinked_logo' || /company name typo/i.test(d.title || '')) {
        const rComp = String(d.resumeClaim || d.company || '')
          .replace(/\(.*?\)/g, '')
          .replace(/[^a-zA-Z0-9]/g, '')
          .toLowerCase()
        const lComp = String(d.linkedinClaim || '')
          .replace(/\(.*?\)/g, '')
          .replace(/[^a-zA-Z0-9]/g, '')
          .toLowerCase()
        if (!rComp || !lComp || rComp === lComp || lComp.includes(rComp) || rComp.includes(lComp)) return false
      }
      const titleKey = d.title?.toLowerCase().trim()
      const idKey = d.id?.toLowerCase().trim()
      if (titleKey && missingSectionKeys.has(titleKey)) return false
      if (idKey && missingSectionKeys.has(idKey)) return false
      return true
    })

  const droppedImpact = (linkedinAgent?.droppedImpact || []).filter(Boolean)
  const missingSkills = (linkedinAgent?.missingSkills || []).filter(Boolean)
  // Backend joined lane ships headlines as optimizedHeadlines (and, on the
  // synthesis path, optimizations.headlines). Reading only optimizations
  // silently replaced real backend headlines with frontend fallbacks.
  const backendHeadlines = [
    ...(Array.isArray(linkedinAgent?.optimizedHeadlines) ? linkedinAgent.optimizedHeadlines : []),
    ...(Array.isArray(reportData?.optimizedHeadlines) ? reportData.optimizedHeadlines : []),
  ]
  const rawOptimizations = (() => {
    const base = linkedinAgent?.optimizations || linkedinAgent?.aiOptimizations || null
    if (base && Array.isArray(base.headlines) && base.headlines.length > 0) return base
    if (backendHeadlines.length > 0) return { ...(base || {}), headlines: backendHeadlines }
    return base
  })()

  // Role-aware fallback: domain from candidate's own target role, skills
  // only from candidate data (no invented software/cloud segment).
  const fallbackHeadlinesList = buildFallbackHeadlines({
    targetRole,
    skills: cleanCandidateSkills,
  }).map((h) => ({ ...h, headline: ensureOpenToWork(h.headline) }))

  const fallbackRecommendedSkills = cleanCandidateSkills.length > 0
    ? cleanCandidateSkills
    : missingSkills.length > 0
    ? missingSkills.map((m) => (typeof m === 'string' ? m : m.skill || m.name)).filter(Boolean)
    : coreSkillList.length > 0
    ? coreSkillList
    : defaultSkills

  const optimizations = rawOptimizations || {
    headlines: fallbackHeadlinesList,
    aboutRewrite: {
      professionalJourney: richFallbackJourney,
      specializationAndProof: richFallbackSpecialization,
      directionAndNetworking: richFallbackNetworking,
      fullText: richFallbackAbout,
      keywordsUsed: coreSkillList,
      hook: richFallbackJourney,
      approachAndSkills: richFallbackSpecialization,
      closingCta: richFallbackNetworking,
      callToAction: richFallbackNetworking,
    },
    top3PinnedSkills: pinnedSkills,
    recommendedSkillsToAdd: fallbackRecommendedSkills,
  }

  const experienceUpgrades = (optimizations?.experienceUpgrades || []).filter(Boolean)
  const [showAllLinkedInRoles, setShowAllLinkedInRoles] = useState(false)
  const sectionsToAdd = optimizations?.sectionsToAddFromResume || null
  const visibilityTricks = (optimizations?.visibilityTricks || []).filter(Boolean)
  const featuredWork = (optimizations?.featuredSectionRecommendations || []).filter(Boolean)

  const top3PinnedSkills = (
    optimizations?.top3PinnedSkills?.length
      ? optimizations.top3PinnedSkills
      : pinnedSkills
  )
    .filter(Boolean)
    .filter(isValidSkill)
    .map(formatSkillName)
    .sort((a, b) => (isConcreteTechSkill(b) ? 1 : 0) - (isConcreteTechSkill(a) ? 1 : 0))

  const finalTop3PinnedSkills = top3PinnedSkills.length >= 3 ? top3PinnedSkills : pinnedSkills

  const pinnedLowerSet = new Set((finalTop3PinnedSkills || []).map((s) => s.toLowerCase().trim()))
  const rawRec = optimizations?.recommendedSkillsToAdd?.length
    ? optimizations.recommendedSkillsToAdd
    : (cleanCandidateSkills.length > 0 ? cleanCandidateSkills : missingSkills)

  const deduplicatedRecommended = (rawRec || [])
    .filter(Boolean)
    .filter(isValidSkill)
    .map(formatSkillName)
    .filter((s) => !pinnedLowerSet.has(s.toLowerCase().trim()))

  // If deduplication leaves fewer than 3 skills, backfill strictly from coreSkillList and missingSkills:
  const roleBackfill = [
    ...coreSkillList,
    ...(missingSkills || []).map((m) => (typeof m === 'string' ? m : m.skill || m.name)).filter(Boolean),
  ]

  for (const skill of roleBackfill) {
    if (deduplicatedRecommended.length >= 5) break
    const formatted = formatSkillName(skill)
    if (formatted && isValidSkill(formatted) && !pinnedLowerSet.has(formatted.toLowerCase()) && !deduplicatedRecommended.some((s) => s.toLowerCase() === formatted.toLowerCase())) {
      deduplicatedRecommended.push(formatted)
    }
  }

  const recommendedSkills = deduplicatedRecommended.sort((a, b) => (isConcreteTechSkill(b) ? 1 : 0) - (isConcreteTechSkill(a) ? 1 : 0))

  const sectionAudit = linkedinAgent?.sectionAudit || linkedinAgent?.dashboard?.sectionAudit || reportData?.linkedin_agent?.sectionAudit || null
  const visualPrompts = optimizations?.visualPrompts || linkedinAgent?.visualPrompts || null
  const networkingRecommendation =
    optimizations?.networkingRecommendation ||
    linkedinAgent?.networkingRecommendation ||
    linkedinAgent?.activitySignals?.networkingRecommendation ||
    null
  const categorizedSkills =
    optimizations?.categorizedSkills ||
    linkedinAgent?.categorizedSkills ||
    linkedinAgent?.optimizations?.categorizedSkills ||
    null

  const effectiveSectionAudit = useMemo(() => {
    if (sectionAudit && typeof sectionAudit === 'object' && sectionAudit.headline) {
      return sectionAudit
    }
    const hlLen = (linkedinAgent?.signals?.headline?.text || '').length
    const abLen = (linkedinAgent?.signals?.about?.text || '').length
    const skCount = linkedinAgent?.signals?.completeness?.skillsCount || 0
    const ftCount = linkedinAgent?.signals?.featured?.count || 0
    const connCount = linkedinAgent?.signals?.visibility?.connectionsCount || 0

    return {
      headline: {
        status: hlLen > 20 && hlLen <= 120 ? 'pass' : (hlLen > 120 ? 'warn' : 'fail'),
        label: 'Headline',
        hurtingReason: hlLen > 120 ? 'Headline exceeds 120 chars causing mobile truncation.' : (hlLen <= 20 ? 'Headline is too short or missing target role.' : null),
      },
      about: {
        status: abLen >= 600 ? 'pass' : (abLen >= 150 ? 'warn' : 'fail'),
        label: 'About Section',
        hurtingReason: abLen < 150 ? 'About section is too brief (< 150 chars).' : (abLen < 600 ? 'About section lacks quantified depth and clear CTA.' : null),
      },
      featured: {
        status: ftCount >= 2 ? 'pass' : (ftCount === 1 ? 'warn' : 'fail'),
        label: 'Featured Section',
        hurtingReason: ftCount === 0 ? 'Featured section is empty without visual case studies.' : null,
      },
      skills: {
        status: skCount >= 50 ? 'pass' : (skCount >= 15 ? 'warn' : 'fail'),
        label: 'Skills Bank',
        hurtingReason: skCount < 15 ? `Only ${skCount} skills listed (severely throttles recruiter filter matching).` : (skCount < 50 ? `Only filled ${skCount}/50 skill slots.` : null),
      },
      activityAndNetworking: {
        status: connCount >= 500 ? 'pass' : (connCount >= 200 ? 'warn' : 'fail'),
        label: 'Activity & Networking',
        hurtingReason: connCount < 500 ? 'Under 500 connections limits your 2nd and 3rd-degree recruiter reach.' : null,
      },
    }
  }, [sectionAudit, linkedinAgent])

  const effectiveVisualPrompts = useMemo(() => {
    if (visualPrompts && visualPrompts.profilePicturePrompt && visualPrompts.coverBannerPrompt) {
      return visualPrompts
    }
    const role = targetRole || 'Target Role'
    const skillsList = coreSkillList.slice(0, 4).join(', ') || 'Domain Specialization'
    return {
      profilePicturePrompt: `Professional studio headshot of a candidate targeting ${role}. Maintain candidate's authentic facial features, natural hairstyle, and confident approachable expression. Upgrade styling to a modern tailored blazer / smart professional business attire in neutral tones (navy, charcoal, or dark graphite). Soft studio butterfly lighting with gentle fill, crisp focus on the eyes, head-and-shoulders composition. Clean, minimalist defocused architectural or neutral matte gradient background with zero clutter. 8k resolution, cinematic commercial photography style.`,
      coverBannerPrompt: `Design a high-converting, professional LinkedIn Cover Banner (1584x396 px) for a ${role} with 6 core visual elements:
1. Main Authority Headline: "${role} | ${skillsList}"
2. Proof / Primary Metric Hook: "Proven delivery and measurable outcomes in enterprise systems"
3. 3-4 Core Value Pillars: ${coreSkillList.slice(0, 4).map((s) => `• ${s}`).join(' ')}
4. Target Audience / Specialty: Solving complex domain challenges for engineering and enterprise teams
5. Soft CTA: "Let's Connect & Collaborate"
6. Layout & Color Direction: Clean executive layout, high-contrast dark slate / deep navy base with subtle Electric Indigo accents. Keep the lower-left 30% area completely clear to prevent overlap with the mobile/desktop circular profile photo.`,
      bannerShowcaseOptions: [
        {
          style: 'Minimalist Dark Slate',
          colorPalette: 'Deep Pine (#0B1A13), Forest Green (#15803D), Crisp White typography',
          layout: 'Headline on the top-right, 3 value pill badges horizontally centered, clean negative space on the left for avatar.',
        },
        {
          style: 'Executive Clean Studio',
          colorPalette: 'Soft Matte Gray (#F8FAFC), Navy (#0F172A), Slate Blue accent',
          layout: 'Structured split layout: Bold role title and metric callout on the right, subtle architectural grid background.',
        },
        {
          style: 'Modern Technical Dossier',
          colorPalette: 'Deep Onyx (#090D16), Cyber Emerald / Forest Green gradient hairline border, mono-spaced pill badges',
          layout: 'Terminal-inspired crisp typography highlighting core skills and scale outcomes, optimized for maximum recruiter glance value.',
        },
      ],
    }
  }, [visualPrompts, targetRole, coreSkillList])


  const handleCopy = (text, id) => {
    if (!text) return
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text)
    }
    setCopiedId(id)
    setTimeout(() => {
      setCopiedId((curr) => (curr === id ? null : curr))
    }, 2000)
  }

  // ── Combine & Cap Cross-Platform Discrepancies to Top 4 ────────────────
  const allDiscrepancyCandidates = [
    ...missingSections.map((sec) => ({
      id: sec.id || `ms_${sec.title}`,
      title: sec.title,
      type: sec.type || 'missing_section',
      badge: 'Missing Section',
      severity: 'high',
      resumeClaim: sec.resumeClaim || 'Present on verified resume',
      linkedinClaim: sec.linkedinClaim || 'Not Listed on LinkedIn',
      diagnosis: sec.diagnosis,
      recommendation: sec.recommendation,
    })),
    ...discrepancies.map((disc) => ({
      id: disc.id || `disc_${disc.title}`,
      title: disc.title,
      type: disc.type || 'discrepancy',
      badge: disc.type === 'timeline_drift' ? 'Timeline Drift' : disc.type === 'title_drift' ? 'Title Drift' : 'Discrepancy',
      severity: disc.severity || 'medium',
      resumeClaim: disc.resumeClaim || 'Resume Record',
      linkedinClaim: disc.linkedinClaim || 'LinkedIn Record',
      diagnosis: disc.diagnosis,
      recommendation: disc.recommendation,
    })),
    ...droppedImpact.map((drop, idx) => ({
      id: drop.id || `drop_${idx}`,
      title: `Omitted Achievement: ${drop.company || 'Experience'}`,
      type: 'dropped_impact',
      badge: 'Omitted Achievement',
      severity: 'medium',
      resumeClaim: drop.sampleResumeProof,
      linkedinClaim: 'Omitted from profile',
      diagnosis: drop.diagnosis,
      recommendation: drop.recommendation,
    })),
  ]

  const seenDiscTitles = new Set()
  const topDiscrepancies = []
  for (const item of allDiscrepancyCandidates) {
    if (/^(?:degree|degrees)\s+from\s+university$/i.test(String(item.resumeClaim || '').trim())) continue
    const key = (item.title || item.id || '').toLowerCase().trim()
    if (!key || seenDiscTitles.has(key)) continue

    // Filter out false positive discrepancies where resume and linkedin claims are virtually identical (e.g. "Tempus" vs "Tempus", "Tempus Labs" vs "Tempus")
    const normResume = String(item.resumeClaim || '').toLowerCase().replace(/[^a-z0-9]/g, '')
    const normLi = String(item.linkedinClaim || '').toLowerCase().replace(/[^a-z0-9]/g, '')
    if (normResume && normLi && normResume.length > 2 && normLi.length > 2) {
      if (normResume === normLi) continue
      if ((item.type?.includes('company') || item.title?.toLowerCase().includes('company')) &&
          (normResume.includes(normLi) || normLi.includes(normResume))) {
        continue
      }
    }

    seenDiscTitles.add(key)
    topDiscrepancies.push(item)
    if (topDiscrepancies.length === 4) break
  }

  // ── Consolidated Featured & Projects Showcase (Single Source of Truth) ─
  const projectShowcaseMap = new Map()

  const parseProjectItem = (proj, defaultAction) => {
    const rawTitle = safeText(proj.title || proj.name || 'Core Project')
    const titleParts = rawTitle.split('|')
    const cleanTitle = titleParts[0].trim()
    const techFromTitle = titleParts.length > 1
      ? titleParts[1].split(/[,/]+/).map((t) => t.trim()).filter(Boolean)
      : []

    const existingTech = Array.isArray(proj.technologies)
      ? proj.technologies
      : Array.isArray(proj.skills)
      ? proj.skills
      : []
    const mergedTech = Array.from(new Set([...existingTech, ...techFromTitle]))

    let description = safeText(proj.description || proj.rewrittenPitch || proj.summary || proj.details || '')
    if ((!description || description.includes('Showcases end-to-end technical implementation')) && proj.reason && !proj.reason.includes('Showcases end-to-end technical implementation')) {
      description = safeText(proj.reason)
    }
    if ((!description || description.includes('Showcases end-to-end technical implementation')) && Array.isArray(proj.bullets) && proj.bullets.length > 0) {
      description = proj.bullets.map((b) => (typeof b === 'string' ? b : b.text || '')).filter(Boolean).join(' ')
    }
    if (!description || description.includes('Showcases end-to-end technical implementation')) {
      const canonicalProjs =
        reportData?.resume_agent?.canonicalResume?.projects ||
        resumeAnalysis?.data?.canonicalResume?.projects ||
        reportData?.resume_agent?.projects ||
        []
      const match = canonicalProjs.find((cp) => (cp.title || cp.name || '').toLowerCase().includes(cleanTitle.toLowerCase().slice(0, 6)))
      if (match?.bullets?.length) {
        description = match.bullets.map((b) => (typeof b === 'string' ? b : b.text || '')).filter(Boolean).join(' ')
      } else if (match?.description) {
        description = match.description
      } else {
        const bulletAudit = reportData?.resume_agent?.dashboard?.bulletAudit || reportData?.resume_agent?.bulletAudit || []
        const projBullets = bulletAudit.filter((b) => b.section === 'Projects' && (b.company || b.project || b.title || '').toLowerCase().includes(cleanTitle.toLowerCase().slice(0, 6)))
        if (projBullets.length > 0) {
          description = projBullets.map((b) => b.rewrite || b.text).filter(Boolean).join(' ')
        }
      }
    }
    // Clean any broken legacy templates
    description = description
      .replace(/platform leveraging .*? to solve core distributed workflow bottlenecks/gi, 'engineered with high-reliability distributed architecture.')
      .trim()

    // 3. Synthesize a clean 1-sentence description if still empty
    if (!description) {
      const techStr = mergedTech.length > 0 ? ` leveraging ${mergedTech.slice(0, 4).join(', ')}` : ''
      description = `Engineered ${cleanTitle}${techStr} to drive high-impact operational efficiency and verifiable workflow outcomes.`
    }

    return {
      title: cleanTitle,
      description,
      technologies: mergedTech,
      actionNote: proj.replaceNote || proj.actionAdvice || proj.callToAction || defaultAction,
    }
  }

  // 1. Fuzzy Project Deduplication
  const getProjectFuzzyKey = (title = '') => {
    return String(title)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .replace(/data/g, '')
      .slice(0, 24)
  }

  if (Array.isArray(sectionsToAdd?.projects)) {
    sectionsToAdd.projects.forEach((proj) => {
      const parsed = parseProjectItem(proj, 'Pin to Featured section & add under LinkedIn Projects')
      const fKey = getProjectFuzzyKey(parsed.title)
      if (!fKey) return
      projectShowcaseMap.set(fKey, parsed)
    })
  }

  if (Array.isArray(featuredWork)) {
    featuredWork.forEach((fw) => {
      const parsed = parseProjectItem(fw, 'Pin to Featured section on LinkedIn')
      const fKey = getProjectFuzzyKey(parsed.title)
      if (!fKey) return
      if (projectShowcaseMap.has(fKey)) {
        const existing = projectShowcaseMap.get(fKey)
        if (!existing.description && parsed.description) existing.description = parsed.description
        if (parsed.actionNote && !existing.actionNote) existing.actionNote = parsed.actionNote
        if (parsed.technologies.length > 0) {
          existing.technologies = Array.from(new Set([...existing.technologies, ...parsed.technologies]))
        }
      } else {
        projectShowcaseMap.set(fKey, parsed)
      }
    })
  }

  const consolidatedProjects = Array.from(projectShowcaseMap.values()).map((p) => {
    if (!p.description || !p.description.trim()) {
      const techStr = p.technologies.length > 0 ? ` leveraging ${p.technologies.slice(0, 4).join(', ')}` : ''
      return {
        ...p,
        description: `Engineered ${p.title}${techStr} to drive high-impact operational efficiency and verifiable workflow outcomes.`,
      }
    }
    return p
  })

  // 2. Filter False Certifications (Drop tool dumps, comma-separated stacks, and projects)
  const rawCertList = Array.isArray(sectionsToAdd?.certifications) ? sectionsToAdd.certifications : []
  const filteredCertifications = rawCertList.filter((cert) => {
    const certName = safeText(cert.name || cert.title || '').trim()
    const certIssuer = safeText(cert.issuer || cert.authority || '').trim()
    if (!certName || certName.length < 3) return false
    if (certName.includes(',') || certName.includes('/') || certName.includes('|')) return false
    if (Array.from(projectShowcaseMap.values()).some((p) => p.title.toLowerCase().includes(certName.toLowerCase().slice(0, 15)))) return false
    if (/self-certified/i.test(certIssuer) && /pipeline|engineering|methodology|gathering|cloud/i.test(certName)) return false
    return true
  })
  const hasCertifications = filteredCertifications.length > 0

  // ── Deterministic Role-Accurate Visibility Tricks (Guarantees Page 24 & Page 25 consistency)
  const resolvedTargetRole = targetRole || 'Data Analyst'
  const isDataAnalystRole = /data\s+analyst|business\s+intelligence|bi\s+analyst|analytics/i.test(resolvedTargetRole)
  const otwTitles = deriveOpenToWorkTitlesByYoe(resolvedTargetRole, Number(yoe))

  const cleanConcreteCandidateSkills = (
    Array.isArray(top3PinnedSkills) && top3PinnedSkills.length >= 3
      ? top3PinnedSkills
      : Array.isArray(pinnedSkills) && pinnedSkills.length >= 3
      ? pinnedSkills
      : Array.isArray(coreSkillList) && coreSkillList.length >= 3
      ? coreSkillList
      : []
  ).filter(isConcreteTechSkill)

  const top3SkillsForTricks = cleanConcreteCandidateSkills.length >= 3
    ? cleanConcreteCandidateSkills.slice(0, 3)
    : top3PinnedSkills.length >= 3
    ? top3PinnedSkills.slice(0, 3)
    : isDataAnalystRole
    ? ['SQL', 'Power BI', 'Python']
    : ['React', 'Node.js', 'TypeScript']

  const hardCandidateSkills = Array.from(new Set([
    ...top3SkillsForTricks,
    ...recommendedSkills.filter(isConcreteTechSkill),
  ])).filter(isConcreteTechSkill).slice(0, 4)

  const candidateHiringManagerSearches =
    Array.isArray(reportData?.hiringManagerSearches) && reportData.hiringManagerSearches.length > 0
      ? reportData.hiringManagerSearches.slice(0, 3)
      : getHiringManagerSearches(resolvedTargetRole || targetRole)
  // Full Boolean string the candidate sees, copies, and searches with.
  // Prefer a backend-supplied full Boolean query; otherwise build one from
  // the role's hiring-manager title variants + recruiter terms.
  const backendBooleanQuery = String(
    reportData?.booleanSearchString || reportData?.hiringManagerSearchQuery || ''
  ).trim()
  const hiringManagerBooleanQuery =
    /\bOR\b/.test(backendBooleanQuery) && /\bAND\b/.test(backendBooleanQuery)
      ? backendBooleanQuery
      : buildHiringManagerBooleanQuery(
          resolvedTargetRole || targetRole,
          candidateHiringManagerSearches
        )

  const enforcedVisibilityTricks = [
    {
      category: 'Open to Work Titles',
      trick: '1. Set 5 Exact Job Titles in "Open to Work"',
      advice: 'LinkedIn Recruiter search filters match candidate "Job Titles" strictly. Add these 5 exact titles to your private Open to Work preferences:',
      items: otwTitles,
    },
    {
      category: 'Top 3 Pinned Skills',
      trick: '2. Pin Your Top 3 Skills to the Top of Skills Section',
      advice: 'Recruiters see the first 3 pinned skills immediately on mobile and search cards. Pin these 3 core skills to maximize recruiter match score:',
      items: top3SkillsForTricks,
    },
    {
      category: 'HIRING MANAGER SEARCH',
      trick: '3. Find Hiring Managers on LinkedIn',
      advice: 'Copy this Boolean search, or tap Search to open it on LinkedIn. Then add your target Company filter to see real hiring managers and recruiters.',
      items: [hiringManagerBooleanQuery],
      isHiringManagerSearch: true,
    },
    {
      category: 'Featured Media Architecture',
      trick: '4. Showcase High-Scale Technical Artifacts',
      advice: 'Recruiters and hiring managers spend 80% of their review time on evidence of real system delivery. Pin high-impact technical artifacts directly to your profile top.',
      items: [`${top3SkillsForTricks.join(' + ')} Portfolio & Case Study`, 'Live Demo URL'],
    },
  ]


  // Calculate About section statistics safely & apply Auto-Enrichment Guard (3-Paragraph Framework)
  const rawAbout = optimizations?.aboutRewrite || null
  const aboutIsString = typeof rawAbout === 'string'

  const journeyText = safeText(rawAbout?.professionalJourney || rawAbout?.hook)
  const specializationText = safeText(rawAbout?.specializationAndProof || rawAbout?.approachAndSkills)
  const legacyAudienceText = safeText(rawAbout?.audienceAndProblem)
  const networkingText = safeText(rawAbout?.directionAndNetworking || rawAbout?.closingCta || rawAbout?.callToAction)
  const keywordsUsed = Array.isArray(rawAbout?.keywordsUsed) ? rawAbout.keywordsUsed.filter(Boolean) : []
  let fallbackFullText = safeText(rawAbout?.fullText)

  const initialCombined = aboutIsString
    ? rawAbout
    : (fallbackFullText || [journeyText, legacyAudienceText, specializationText, networkingText].filter(Boolean).join('\n\n'))
  const initialWords = initialCombined.trim() ? initialCombined.trim().split(/\s+/).filter(Boolean).length : 0

  if (!aboutIsString) {
    if (!fallbackFullText) {
      fallbackFullText = [
        journeyText || richFallbackJourney,
        legacyAudienceText,
        specializationText || richFallbackSpecialization,
        networkingText || richFallbackNetworking,
      ].filter(Boolean).join('\n\n')
    }
  } else if (aboutIsString && initialWords < 40) {
    fallbackFullText = richFallbackAbout
  }

  const fullAboutText = (aboutIsString && initialWords >= 40)
    ? rawAbout
    : (fallbackFullText || [
        journeyText || richFallbackJourney,
        legacyAudienceText,
        specializationText || richFallbackSpecialization,
        networkingText || richFallbackNetworking,
      ].filter(Boolean).join('\n\n'))

  const aboutWordCount = fullAboutText.trim()
    ? fullAboutText.trim().split(/\s+/).filter(Boolean).length
    : 0
  const aboutCharCount = fullAboutText.length

  // Score from the identity resolver: teaser-preserved score (any field
  // name/shape) shows the same scorecard as unlocked.
  const rawScorecard = linkedInScore != null
    ? (liAgent?.dashboard && typeof liAgent.dashboard === 'object' ? liAgent.dashboard : (liAgent || {}))
    : null

  const topSkillStr = (top3SkillsForTricks && top3SkillsForTricks.length > 0)
    ? top3SkillsForTricks.join(', ')
    : (isDataAnalystRole ? 'SQL, Power BI, and Python' : 'React, TypeScript, and Node.js')

  // Only one final LinkedIn score. If there is no data, the scorecard is null and
  // the could-not-access state shows — never an invented score/grade/sub-grade.
  // Grades are kept empty so sub-score chips do not make a duplicate score;
  // section status/hurting-reason is in the audit card below.
  const effectiveScorecard = rawScorecard
    ? {
        ...rawScorecard,
        score: linkedInScore,
        grade: liAgent?.grade || rawScorecard.grade || null,
        gradeLabel: liAgent?.gradeLabel || rawScorecard.gradeLabel || '',
        grades: {},
        checks: Array.isArray(rawScorecard.checks)
          ? rawScorecard.checks.map((c, i) => ({
              id: c.id || `li_chk_${i}`,
              label: c.label || c.name || c.title || 'Profile Check',
              detail: c.detail || c.description || c.reason || '',
              status: c.status || 'pass',
            }))
          : [],
      }
    : null

  // Headlines: Open to Work code-enforced on every rewritten headline,
  // duplicate headline cards only once.
  const displayHeadlines = (() => {
    const seen = new Set()
    const out = []
    for (const item of optimizations?.headlines || []) {
      const text = ensureOpenToWork(typeof item === 'string' ? item : safeText(item?.headline || item?.text))
      const key = text.toLowerCase()
      if (!text || seen.has(key)) continue
      seen.add(key)
      out.push(typeof item === 'string' ? text : { ...item, headline: text })
    }
    return out
  })()

  return (
    <section id="linkedin-ai" className="space-y-8 scroll-mt-28">
      {/* ── Section Header ─────────────────────────────────────────────────── */}
      <div className="flex items-center gap-3.5 mb-1">
        <CrafturePoseMascot
          pose="laptop"
          size={68}
          animation="float"
          showShadow={false}
          className="shrink-0 hidden sm:inline-flex"
          alt="LinkedIn Optimization Mascot"
        />
        <div className="flex items-center gap-3 flex-1">
          <span className="text-[#0a66c2] flex items-center">
            <LinkedinLogo size={26} weight="fill" />
          </span>
          <h2 className="text-lg font-bold text-[var(--text-primary)] tracking-tight">
            Executive LinkedIn Diagnostic & Optimization Studio
          </h2>
          <span className="flex-1 h-px bg-[var(--border-default)]" />
        </div>
      </div>

      {/* Amber alert if blank/unlinked profile */}
      {isBlankProfile && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-900 dark:text-amber-200 text-xs space-y-1 mb-6">
          <div className="font-bold text-sm flex items-center gap-2 text-amber-700 dark:text-amber-400">
            ⚠️ Blank / Unlinked LinkedIn Profile Detected (Primary Bottleneck)
          </div>
          <p>
            Your profile is currently missing or unlinked, which directly causes your Phase 1 recruiter screening drop-off.
            Copy and paste the pre-engineered headline, story-driven about section, and pinned skills below to activate your All-Star profile today.
          </p>
        </div>
      )}

      {/* ── 0. Live Scraped Profile Snapshot — teaser mein bhi: photo,
          naam, headline, score dikhe to candidate ko trust ho ki
          scrape + analysis sach mein hua. ────── */}
      <LiveScrapedProfileSnapshot profileData={profileData} activitySignals={activitySignals} score={linkedInScore} />

      {/* ── 1. One final score, or could-not-access (never invent a score) ── */}
      {couldNotAccessLinkedIn ? (
        <div
          id="linkedin-could-not-access"
          className="bg-[var(--surface-card)] border border-[var(--border-default)] rounded-2xl p-5 sm:p-6 space-y-2 shadow-xs"
        >
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            We could not access your LinkedIn profile
          </h3>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            {linkedInAccessReason === 'insufficient_profile_evidence'
              ? 'Your LinkedIn profile could not be read well enough to assess it, so no LinkedIn score is shown. We will not guess a score from missing data.'
              : 'No LinkedIn profile data was available to assess, so no LinkedIn score is shown. We will not guess a score from missing data. Add your LinkedIn URL and we will assess the real profile.'}
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            The headline and About suggestions below are built from your resume only.
          </p>
        </div>
      ) : linkedInScore == null ? (
        // Profile was read (identity card above) but no score was
        // assessed — say that plainly, never "could not access".
        <div
          id="linkedin-profile-read-no-score"
          className="bg-[var(--surface-card)] border border-[var(--border-default)] rounded-2xl p-5 sm:p-6 space-y-2 shadow-xs"
        >
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            We read your LinkedIn profile
          </h3>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Your profile above is the one we assessed. A LinkedIn score is not shown because the profile did not have enough evidence to score it fairly — we will not guess a score.
          </p>
        </div>
      ) : (
        <>
          <ResumeScoreCard
            id="linkedin-scorecard"
            data-mascot-cue="LinkedIn profile score: inspect recruiter SEO and visibility metrics."
            data-mascot-chip="LinkedIn Scorecard"
            data-mascot-emotion="thinking"
            dashboard={effectiveScorecard}
            variant={variant}
            title="LinkedIn Profile Score"
            scoreWord="LinkedIn profile"
            hideChecklist={true}
          />
          {linkedInScoreReason && (
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{safeText(linkedInScoreReason)}</p>
          )}
        </>
      )}

      {/* ── 1A. Falsehood / mismatch list — USP, never hide ─────────────────── */}
      {truthIssues.length > 0 && (
        <div
          id="linkedin-truth-issues"
          className="rounded-2xl border border-red-500/25 bg-[var(--surface-card)] p-5 sm:p-6 space-y-4 shadow-xs"
        >
          <div className="space-y-1 border-b border-[var(--border-default)] pb-3">
            <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
              <ShieldWarning size={18} weight="duotone" className="text-red-500" />
              Claims on LinkedIn that do not match your resume
            </h3>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              A polished profile is good. A claim that is not true is the problem. Fix each item below so your profile and resume tell the same story.
            </p>
          </div>
          <div className="space-y-3">
            {truthIssues.map((item, idx) => (
              <div key={`${item.type || 'truth'}-${idx}`} className="rounded-xl bg-[var(--surface-sunken)] border border-[var(--border-default)] p-4 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-bold text-[var(--text-primary)] leading-snug">{safeText(item.title) || 'Profile claim mismatch'}</span>
                  <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-md shrink-0 border ${severityChip[item.severity] || severityChip.high}`}>
                    {safeText(item.severity) || 'high'}
                  </span>
                </div>
                {(item.linkedinClaim || item.claim || item.evidence) && (
                  <p className="text-[var(--text-secondary)] leading-relaxed">
                    <span className="font-bold text-rose-600 dark:text-rose-400">On LinkedIn: </span>
                    {safeText(item.linkedinClaim || item.claim || item.evidence)}
                  </p>
                )}
                {(item.resumeFact || item.resumeClaim) && (
                  <p className="text-[var(--text-secondary)] leading-relaxed">
                    <span className="font-bold text-[var(--text-primary)]">On your resume: </span>
                    {safeText(item.resumeFact || item.resumeClaim)}
                  </p>
                )}
                {(item.fix || item.recommendation) && (
                  <p className="text-[var(--text-primary)] font-medium leading-relaxed">
                    <ArrowRight size={12} className="inline mr-1 text-[var(--primary)]" />
                    {safeText(item.fix || item.recommendation)}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── 1B. Section-by-Section Audit (status only, one final score above) ── */}
      {hasLinkedInData && (
      <div
        id="linkedin-audit"
        data-mascot-cue="5 core LinkedIn sections audited: scorecards and actionable fixes."
        data-mascot-chip="Profile Audit"
        data-mascot-emotion="thinking"
        className="bg-[var(--surface-card)] border border-[var(--border-default)] rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] pb-3">
          <div className="space-y-0.5">
            <span className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider flex items-center gap-1.5">
              <SlidersHorizontal size={15} weight="bold" className="text-[var(--primary)]" />
              Section-by-Section LinkedIn Audit
            </span>
            <p className="text-xs text-[var(--text-secondary)]">
              Each profile section checked for what is strong and what is hurting. Your one final LinkedIn score is above.
            </p>
          </div>
          <span className="text-[11px] font-semibold text-[var(--text-muted)] bg-[var(--surface-sunken)] border border-[var(--border-default)] px-2.5 py-0.5 rounded-full">
            5 Core Sections Audited
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {Object.entries(effectiveSectionAudit).map(([key, item]) => {
            const isPassing = item.status === 'pass'
            const isWarning = item.status === 'warn'
            const badgeClass = isPassing
              ? 'text-emerald-700 bg-emerald-500/10 border-emerald-500/20'
              : isWarning
              ? 'text-amber-700 bg-amber-500/10 border-amber-500/20'
              : 'text-rose-700 bg-rose-500/10 border-rose-500/20'

            const barColor = isPassing
              ? 'bg-emerald-500'
              : isWarning
              ? 'bg-amber-500'
              : 'bg-rose-500'

            return (
              <div
                key={key}
                className="p-3.5 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border-default)] flex flex-col justify-between space-y-2.5"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                      {item.label}
                    </span>
                    <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${badgeClass}`}>
                      {isPassing ? 'Strong' : isWarning ? 'Needs work' : 'Fix first'}
                    </span>
                  </div>

                  {/* Micro Progress Bar */}
                  <div className="w-full h-1.5 bg-[var(--surface-card)] rounded-full overflow-hidden border border-[var(--border-default)]">
                    <div
                      className={`h-full transition-all duration-500 rounded-full ${barColor}`}
                      style={{ width: isPassing ? '100%' : isWarning ? '60%' : '25%' }}
                    />
                  </div>
                </div>

                {/* What's Hurting note */}
                <div className="pt-2 border-t border-[var(--border-default)] text-[11px] leading-relaxed">
                  {item.hurtingReason ? (
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1">
                        <WarningCircle size={12} weight="bold" /> What's Hurting
                      </span>
                      <p className="text-[var(--text-secondary)] text-[11px] leading-snug">
                        {item.hurtingReason}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                        <CheckCircle size={12} weight="bold" /> Looking Strong
                      </span>
                      <p className="text-[var(--text-muted)] text-[11px] leading-snug">
                        Well-calibrated for recruiter search indexing and candidate ranking.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
      )}

      {/* ── Recruiter search guidance (no second score) ───────────────────── */}
      {hasLinkedInData && recruiterSeo?.penalties?.length > 0 && (
      <div className="bg-white dark:bg-[#0B1711] border border-slate-200 dark:border-[#1B3326] rounded-xl p-5 shadow-xs space-y-4">
        <div className="border-b border-slate-100 dark:border-[#1B3326] pb-3">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950 text-[#15803D] dark:text-emerald-400 flex items-center justify-center font-bold text-xs">
              in
            </span>
            <h4 className="text-sm font-semibold text-slate-900 dark:text-[#F0FDF4]">
              How recruiters find you in search
            </h4>
          </div>
          <p className="text-xs text-slate-400 dark:text-[#94B4A2] mt-0.5">
            Fix these so hiring managers searching your target title can find your profile. Your one final LinkedIn score is above.
          </p>
        </div>
        <div className="space-y-1.5">
          {recruiterSeo.penalties.map((pen, pIdx) => (
            <div
              key={pIdx}
              className="p-2.5 rounded-lg bg-rose-500/5 border border-rose-500/20 text-xs"
            >
              <span className="font-bold text-rose-700 dark:text-rose-400 font-mono text-[10px]">
                {pen.rule}
              </span>
              <p className="text-[var(--text-secondary)] text-[11px]">{pen.critique}</p>
            </div>
          ))}
        </div>
      </div>
      )}

      {/* ── 2. Resume-vs-LinkedIn Missing Sections & Discrepancies (Top 4 Compact Grid) ── */}
      {topDiscrepancies.length > 0 && (
        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-card)] p-5 sm:p-6 space-y-4 shadow-xs">
          <div className="flex items-start gap-3.5 border-b border-[var(--border-default)] pb-4">
            <span className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600 border border-amber-500/20 shrink-0 mt-0.5">
              <ShieldWarning size={24} weight="duotone" />
            </span>
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  Missing Sections & Cross-Platform Discrepancies
                </h3>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-red-500/10 text-red-600 border border-red-500/20">
                  Top Recruiter Screening Flags
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Differences between your verified resume and LinkedIn profile (e.g. omitted sections, title drift, timeline drift, or missing skills) are immediate friction points that recruiters notice in candidate screenings.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
            {topDiscrepancies.map((item, idx) => (
              <div
                key={item.id || idx}
                className="bg-[var(--surface-sunken)] border border-[var(--border-default)] rounded-xl p-4 space-y-3 text-xs shadow-2xs flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-bold text-[var(--text-primary)] flex items-start gap-1.5 leading-snug">
                      {item.type === 'timeline_drift' ? (
                        <CalendarBlank size={15} className="text-[#0a66c2] shrink-0 mt-0.5" />
                      ) : item.type === 'title_drift' ? (
                        <Briefcase size={15} className="text-[#0a66c2] shrink-0 mt-0.5" />
                      ) : item.type === 'missing_section' ? (
                        <FolderSimple size={15} className="text-amber-500 shrink-0 mt-0.5" />
                      ) : (
                        <WarningCircle size={15} className="text-amber-500 shrink-0 mt-0.5" />
                      )}
                      <span className="break-words">{safeText(item.title)}</span>
                    </span>
                    <span
                      className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-md shrink-0 border ${
                        item.severity === 'high'
                          ? 'bg-red-500/10 text-red-600 border-red-500/20'
                          : 'bg-amber-500/10 text-amber-600 border-amber-500/20'
                      }`}
                    >
                      {item.badge}
                    </span>
                  </div>

                  {/* Clean 2-Column Comparison Box (Zero Truncation, Natural Word-Wrapping) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 rounded-xl bg-[var(--surface-card)] border border-[var(--border-default)] text-xs leading-relaxed">
                    <div className="min-w-0">
                      <span className="font-bold text-slate-700 dark:text-slate-300 block mb-0.5 text-[11px] uppercase tracking-wider">Resume:</span>
                      <span className="text-[var(--text-secondary)] break-words">{safeText(item.resumeClaim)}</span>
                    </div>
                    <div className="min-w-0 pt-1.5 sm:pt-0 sm:pl-2.5 sm:border-l border-[var(--border-default)]">
                      <span className="font-bold text-rose-600 dark:text-rose-400 block mb-0.5 text-[11px] uppercase tracking-wider">LinkedIn:</span>
                      <span className="text-rose-600 dark:text-rose-400 font-medium break-words">{safeText(item.linkedinClaim)}</span>
                    </div>
                  </div>

                  {item.diagnosis && (
                    <p className="text-[var(--text-secondary)] leading-relaxed pt-0.5">{safeText(item.diagnosis)}</p>
                  )}
                </div>

                {item.recommendation && (
                  <p className="text-xs text-[var(--text-primary)] font-medium pt-2 border-t border-[var(--border-default)]">
                    <ArrowRight size={12} className="inline mr-1 text-[var(--primary)]" />
                    {safeText(item.recommendation)}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── 3. AI Optimization Suite ───────────────────────────────────────── */}
      {optimizations && (
        <div className="space-y-6">
          <div className="flex items-center gap-2">
            <span className="p-1 rounded-md bg-[var(--primary-light)] text-[var(--primary)]">
              <CheckCircle size={16} weight="bold" />
            </span>
            <h3 className="text-sm font-semibold text-[var(--text-primary)] tracking-tight">
              Action-Oriented All-Star Optimization Suite
            </h3>
          </div>

          {/* 3 Interactive Headline Options (One-Click Copy) */}
          {displayHeadlines.length > 0 && (
            <div
              id="linkedin-headlines"
              className="space-y-3"
              data-mascot-cue="Deploy a recruiter-SEO optimized headline with proven keywords to maximize search ranking and inbound discovery."
              data-mascot-chip="Headline Optimization"
              data-mascot-emotion="coach"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider flex items-center gap-1.5">
                  <TextT size={14} className="text-[var(--primary)]" />
                  Recruiter-Searchable Headlines
                </span>
                <span className="text-[11px] text-[var(--text-muted)]">
                  Grounded in verified resume + target role (Recruiter-SEO Optimized)
                </span>
              </div>

              {/* Render headline cards: when unlocked show 3-col grid; when locked show Headline #1 cleanly here and put #2-#3 inside the single fade block below */}
              {(() => {
                const renderHeadlineCard = (item, idx) => {
                  const copyKey = `headline_${idx}`
                  const isCopied = copiedId === copyKey
                  const headlineText = typeof item === 'string' ? item : safeText(item?.headline || item?.text)
                  const whyItWorks = safeText(item?.whyItWorks)
                  const label = HEADLINE_FORMULA_LABELS[idx] || safeText(item?.formula) || `Option ${idx + 1}`
                  return (
                    <SpotlightCard
                      key={idx}
                      className="flex flex-col justify-between bg-[var(--surface-card)] border border-[var(--border-default)] rounded-2xl p-5 space-y-4 shadow-xs hover:border-[var(--primary)]/40 hover:shadow-sm transition-colors duration-150 relative overflow-hidden"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[var(--primary-light)] text-[var(--primary)] border border-[var(--primary)]/20">
                            {idx === 0 ? <ShinyText>{label}</ShinyText> : label}
                          </span>
                          <span className="font-mono text-xs px-2 py-0.5 rounded-md bg-[var(--surface-sunken)] text-[var(--text-muted)] border border-[var(--border-default)]">{headlineText.length}/220 chars</span>
                        </div>
                        <p className="text-sm font-semibold text-[var(--text-primary)] leading-snug">{headlineText}</p>
                        {whyItWorks && (
                          <p className="text-xs text-[var(--text-secondary)] leading-relaxed pt-1 border-t border-[var(--border-default)]">
                            <span className="font-medium text-[var(--text-primary)]">Why recruiters click: </span>{whyItWorks}
                          </p>
                        )}
                      </div>
                      <MagnetButton
                        type="button"
                        onClick={() => handleCopy(headlineText, copyKey)}
                        className={`w-full py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer ${isCopied ? 'bg-emerald-600 text-white shadow-xs' : 'bg-[var(--surface-sunken)] hover:bg-[var(--surface-card)] text-[var(--text-primary)] border border-[var(--border-default)]'}`}
                      >
                        {isCopied ? <><Check size={14} weight="bold" /> Copied</> : <><Copy size={14} /> Copy Headline</>}
                      </MagnetButton>
                    </SpotlightCard>
                  )
                }

                if (!isTeaserLocked) {
                  return (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {displayHeadlines.map((item, idx) => renderHeadlineCard(item, idx))}
                    </div>
                  )
                }

                const firstHeadline = displayHeadlines[0]
                return (
                  <div className="grid grid-cols-1 gap-4">
                    {firstHeadline && renderHeadlineCard(firstHeadline, 0)}
                  </div>
                )
              })()}
            </div>
          )}

          {/* Story-Driven About Section Card (Top 50% visible when locked) */}
          {rawAbout && (
            <div
              id="linkedin-about"
              data-mascot-cue="Story-driven 3-paragraph About section: hook decision-makers in ~1,000 characters."
              data-mascot-chip="Story Narrative"
              data-mascot-emotion="speaking"
              className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)] text-[var(--text-primary)] p-5 sm:p-6 space-y-4 shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-default)] pb-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
                      Story-Driven About Section Rewrite
                    </h4>
                    <span className="text-xs font-mono px-2 py-0.5 rounded-md bg-[var(--surface-sunken)] text-[var(--text-secondary)] border border-[var(--border-default)] font-medium tabular-nums">
                      {aboutWordCount} words · {aboutCharCount} chars (target: ~1,000)
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Structured using the 3-paragraph storytelling framework: Professional Journey → Specialization &amp; Proof → Education, Direction &amp; CTA
                  </p>
                </div>

                {!isTeaserLocked && (
                  <button
                    type="button"
                    onClick={() => handleCopy(fullAboutText, 'about_rewrite')}
                    className={`py-2 px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs ${
                      copiedId === 'about_rewrite'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[#0a66c2] hover:bg-[#004182] text-white'
                    }`}
                  >
                    {copiedId === 'about_rewrite' ? (
                      <>
                        <Check size={14} weight="bold" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy size={14} /> Copy Full About Section
                      </>
                    )}
                  </button>
                )}
              </div>

              <div className="space-y-4 bg-[var(--surface-sunken)] border border-[var(--border-default)] rounded-xl p-5 text-xs text-[var(--text-secondary)] leading-relaxed">
                {aboutIsString ? (
                  <p className="text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">
                    {isTeaserLocked ? rawAbout.slice(0, Math.ceil(rawAbout.length / 2)) : rawAbout}
                  </p>
                ) : (
                  <>
                    {(journeyText || richFallbackJourney) && (
                      <div className="space-y-1">
                        <span className="text-xs uppercase font-bold tracking-wider text-[var(--primary)]">
                          1. Professional Journey &amp; Credibility Hook
                        </span>
                        <p className="text-[var(--text-primary)] font-medium whitespace-pre-wrap leading-relaxed">
                          {journeyText || richFallbackJourney}
                        </p>
                      </div>
                    )}
                    {!isTeaserLocked && legacyAudienceText && (
                      <div className="space-y-1 pt-2.5 border-t border-[var(--border-default)]">
                        <span className="text-xs uppercase font-bold tracking-wider text-[#15803D] dark:text-emerald-400">
                          Target Audience &amp; Core Problem Solved
                        </span>
                        <p className="text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">
                          {legacyAudienceText}
                        </p>
                      </div>
                    )}
                    {!isTeaserLocked && (specializationText || richFallbackSpecialization) && (
                      <div className="space-y-1 pt-2.5 border-t border-[var(--border-default)]">
                        <span className="text-xs uppercase font-bold tracking-wider text-emerald-600 dark:text-emerald-400">
                          2. Specialization &amp; Concrete Proof
                        </span>
                        <p className="text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed">
                          {specializationText || richFallbackSpecialization}
                        </p>
                      </div>
                    )}
                    {!isTeaserLocked && (networkingText || richFallbackNetworking) && (
                      <div className="space-y-1 pt-2.5 border-t border-[var(--border-default)]">
                        <span className="text-xs uppercase font-bold tracking-wider text-sky-600 dark:text-sky-400">
                          3. Education, Direction &amp; Networking CTA
                        </span>
                        <p className="text-[var(--text-primary)] italic whitespace-pre-wrap leading-relaxed">
                          {networkingText || richFallbackNetworking}
                        </p>
                      </div>
                    )}
                    {!isTeaserLocked && keywordsUsed.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-[var(--border-default)]">
                        <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] mr-1">
                          Keywords Weaved:
                        </span>
                        {keywordsUsed.map((kw, i) => (
                          <span
                            key={i}
                            className="text-xs px-2 py-0.5 rounded-md bg-[var(--surface-card)] text-[var(--text-secondary)] border border-[var(--border-default)] font-medium"
                          >
                            {kw}
                          </span>
                        ))}
                      </div>
                    )}
                    {!isTeaserLocked && !journeyText && !specializationText && !networkingText && fallbackFullText && (
                      <p className="text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">
                        {fallbackFullText}
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {/* ── Single Editorial Fade Lock for Remaining Headlines (#2-#3) + Bottom Half of About + Experience Upgrades ── */}
          {isTeaserLocked && (
            <TeaserLockBlock
              variant="fade"
              isLocked={true}
              bookingUrl={teaserLockProps?.bookingUrl}
              onUnlock={teaserLockProps?.onUnlock}
              contextLabel="LinkedIn Headlines, About & Experience Upgrades"
              label="Unlock Headlines #2–#3, full About rewrite & Experience upgrades in your free 15-min call →"
              heightClass="max-h-[340px]"
            >
              <div className="space-y-6" aria-hidden="true">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[0, 1].map((i) => (
                    <div key={i} className="bg-[var(--surface-card)] border border-[var(--border-default)] rounded-2xl p-5 space-y-3">
                      <div className="h-5 w-32 bg-slate-200/80 dark:bg-[#102118] animate-none rounded" />
                      <div className="h-4 w-full bg-slate-200/80 dark:bg-[#102118] animate-none rounded" />
                      <div className="h-4 w-4/5 bg-slate-200/80 dark:bg-[#102118] animate-none rounded" />
                    </div>
                  ))}
                </div>

                <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)] p-5 space-y-3">
                  <div className="h-4 w-48 bg-slate-200/80 dark:bg-[#102118] animate-none rounded" />
                  <div className="h-3.5 w-full bg-slate-200/80 dark:bg-[#102118] animate-none rounded" />
                  <div className="h-3.5 w-11/12 bg-slate-200/80 dark:bg-[#102118] animate-none rounded" />
                  <div className="h-3.5 w-3/4 bg-slate-200/80 dark:bg-[#102118] animate-none rounded" />
                </div>

                {experienceUpgrades.length > 0 && (
                  <div className="bg-[var(--surface-card)] border border-[var(--border-default)] rounded-2xl p-5 space-y-3">
                    <div className="h-4 w-64 bg-slate-200/80 dark:bg-[#102118] animate-none rounded" />
                    <div className="h-3.5 w-full bg-slate-200/80 dark:bg-[#102118] animate-none rounded" />
                    <div className="h-3.5 w-5/6 bg-slate-200/80 dark:bg-[#102118] animate-none rounded" />
                  </div>
                )}
              </div>
            </TeaserLockBlock>
          )}

          {/* ── Experience Bullet Upgrades (Unlocked view) ──────────── */}
          {!isTeaserLocked && experienceUpgrades.length > 0 && (
            <div className="bg-[var(--surface-card)] border border-[var(--border-default)] rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] pb-3">
                <div className="space-y-0.5">
                  <span className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider flex items-center gap-1.5">
                    <Briefcase size={15} className="text-[var(--primary)]" />
                    High-Impact Experience Bullet Rewrites ({experienceUpgrades.length} Roles)
                  </span>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Pre-engineered with hard metrics, action verbs, and verified technical scope from your resume.
                  </p>
                </div>
                <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-0.5 rounded-full">
                  Ready to Paste
                </span>
              </div>

              <div className="space-y-4">
                {(() => {
                  const renderRole = (item, idx) => {
                    const bullets = (item.bullets || []).filter(Boolean)
                    const allBulletsText = bullets.map((b) => (typeof b === 'string' ? `• ${b}` : `• ${safeText(b)}`)).join('\n')
                    const copyRoleKey = `role_exp_${idx}`
                    const isRoleCopied = copiedId === copyRoleKey

                    return (
                      <div
                        key={idx}
                        className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-sunken)] p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="p-1 rounded-md bg-[var(--primary-light)] text-[var(--primary)]">
                              <Briefcase size={14} />
                            </span>
                            <span className="text-sm font-bold text-[var(--text-primary)]">
                              {safeText(item.role)} <span className="font-normal text-[var(--text-muted)]">at</span> {safeText(item.company)}
                            </span>
                          </div>

                          {bullets.length > 0 && (
                            <button
                              type="button"
                              onClick={() => handleCopy(allBulletsText, copyRoleKey)}
                              className={`py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                                isRoleCopied
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-[var(--surface-card)] hover:bg-[var(--surface-card)]/80 text-[var(--text-primary)] border border-[var(--border-default)]'
                              }`}
                            >
                              {isRoleCopied ? (
                                <>
                                  <Check size={13} weight="bold" /> Copied
                                </>
                              ) : (
                                <>
                                  <Copy size={13} /> Copy All Bullets
                                </>
                              )}
                            </button>
                          )}
                        </div>

                        {item.linkedinGap && (
                          <div className="flex items-start gap-2 p-2.5 rounded-lg bg-[var(--surface-card)] border border-amber-500/30 text-xs text-[var(--text-primary)]">
                            <WarningCircle size={15} className="text-amber-500 shrink-0 mt-0.5" weight="fill" />
                            <div>
                              <span className="font-semibold text-amber-600 dark:text-amber-400">LinkedIn Gap / Alignment: </span>
                              <span className="text-[var(--text-secondary)]">
                                {safeText(item.linkedinGap).includes('is missing or unlinked on your LinkedIn profile')
                                  ? `LinkedIn Optimization Focus: Align vendor/client naming ('${safeText(item.company)}') with your LinkedIn experience entry and replace task-heavy descriptions with the quantified executive bullets below.`
                                  : safeText(item.linkedinGap)}
                              </span>
                            </div>
                          </div>
                        )}

                        <div className="space-y-2">
                          {bullets.map((b, bIdx) => {
                            const rawText = typeof b === 'string' ? b : safeText(b)
                            const cleanText = rawText.replace(/\*\*/g, '')
                            const isMandate = /^Role Mandate:\s*/i.test(cleanText)
                            const mandateRemainder = isMandate ? cleanText.replace(/^Role Mandate:\s*/i, '') : cleanText
                            const copyBulletKey = `bullet_${idx}_${bIdx}`
                            const isBulletCopied = copiedId === copyBulletKey

                            return (
                              <div
                                key={bIdx}
                                className="flex items-start justify-between gap-3 p-2.5 rounded-lg bg-[var(--surface-card)] border border-[var(--border-default)] text-xs text-[var(--text-primary)] leading-relaxed group"
                              >
                                <div className="flex items-start gap-2">
                                  <CheckCircle size={14} className="text-emerald-500 shrink-0 mt-0.5" weight="fill" />
                                  <span>
                                    {isMandate ? (
                                      <>
                                        <strong className="font-bold text-[var(--text-primary)]">Role Mandate: </strong>
                                        {mandateRemainder}
                                      </>
                                    ) : (
                                      cleanText
                                    )}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleCopy(cleanText, copyBulletKey)}
                                  className={`shrink-0 p-1 rounded-md transition-colors ${
                                    isBulletCopied
                                      ? 'text-emerald-600 bg-emerald-500/10'
                                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-sunken)]'
                                  }`}
                                  title="Copy bullet"
                                >
                                  {isBulletCopied ? <Check size={13} weight="bold" /> : <Copy size={13} />}
                                </button>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )
                  }

                  const primaryRole = experienceUpgrades[0]
                  const remainingRoles = experienceUpgrades.slice(1)

                  return (
                    <>
                      {primaryRole && renderRole(primaryRole, 0)}

                      {remainingRoles.length > 0 && (
                        <div className="pt-2">
                          <button
                            type="button"
                            onClick={() => setShowAllLinkedInRoles(!showAllLinkedInRoles)}
                            className="w-full py-2.5 px-4 rounded-xl border border-[var(--border-default)] bg-[var(--surface-sunken)] hover:bg-[var(--surface-card)] text-xs font-semibold text-[var(--primary)] flex items-center justify-center gap-2 transition-all cursor-pointer print:hidden"
                          >
                            {showAllLinkedInRoles ? (
                              <>Show Less (Display Latest Role Only)</>
                            ) : (
                              <>+ View LinkedIn Rewrites for {remainingRoles.length} Previous Role{remainingRoles.length > 1 ? 's' : ''}</>
                            )}
                          </button>
                          <div className={showAllLinkedInRoles ? 'space-y-4 pt-4' : 'hidden print:hidden'}>
                            {remainingRoles.map((item, relIdx) => renderRole(item, relIdx + 1))}
                          </div>
                        </div>
                      )}
                    </>
                  )
                })()}
              </div>
            </div>
          )}

          {/* ── Unified: Skills & Recruiter SEO Bank (50+ Target) ── */}
          <div
            id="linkedin-skills"
            data-mascot-cue="Skills & SEO bank: pin your top 3 core skills to anchor your profile on recruiter search cards."
            data-mascot-chip="Skills Bank"
            data-mascot-emotion="thinking"
            className="bg-[var(--surface-card)] border border-[var(--border-default)] rounded-2xl p-5 sm:p-6 space-y-5 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] pb-4">
              <div className="space-y-0.5">
                <span className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider flex items-center gap-1.5">
                  <Tag size={16} weight="fill" className="text-[var(--primary)]" />
                  Skills &amp; Recruiter SEO Bank (50+ Target)
                </span>
                <p className="text-xs text-[var(--text-secondary)]">
                  Recruiter search algorithms index candidates by exact skill-slot matches. Pin your top 3 anchors, add missing verified skills, and fill all 50 slots.
                </p>
              </div>
              <span className="text-[11px] font-semibold text-[var(--text-muted)] bg-[var(--surface-sunken)] border border-[var(--border-default)] px-2.5 py-0.5 rounded-full">
                50-Skill Maximum Capacity
              </span>
            </div>

            {/* A. Top 3 Pinned Skills (Profile Anchors) */}
            {finalTop3PinnedSkills.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                    <PushPin size={14} weight="fill" className="text-[var(--primary)]" />
                    Top 3 Pinned Skills (Profile Anchors)
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Pin these 3 to the top of your LinkedIn Skills section
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {finalTop3PinnedSkills.map((skill, idx) => {
                    const copyKey = `pinned_${idx}`
                    const isCopied = copiedId === copyKey
                    const skillName = safeText(skill)
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleCopy(skillName, copyKey)}
                        className={`print-keep p-3.5 rounded-xl border flex items-center justify-between gap-2 transition-all cursor-pointer text-left ${
                          isCopied
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                            : 'border-[var(--primary)]/20 bg-[var(--primary-light)] hover:bg-[var(--primary-light)]/80 text-[var(--text-primary)]'
                        }`}
                        title="Click to copy pinned skill"
                      >
                        <div className="flex items-center gap-2">
                          <PushPin size={14} weight="fill" className={isCopied ? 'text-white' : 'text-[var(--primary)]'} />
                          <span className="text-xs font-bold">{skillName}</span>
                        </div>
                        {isCopied ? <Check size={14} weight="bold" /> : <Copy size={13} className="opacity-60" />}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {/* B. Recommended Skills to Add (Verified from Resume) */}
            {recommendedSkills.length > 0 && (
              <div className="space-y-2.5 pt-3 border-t border-[var(--border-default)]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                    <Plus size={14} weight="bold" className="text-[var(--primary)]" />
                    Recommended Priority Additions ({recommendedSkills.length} Verified Resume Skills)
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Click any chip to copy into LinkedIn skills bank
                  </span>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  {recommendedSkills.map((skill, idx) => {
                    const copyKey = `skill_${idx}`
                    const isCopied = copiedId === copyKey
                    const skillName = safeText(skill)
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleCopy(skillName, copyKey)}
                        className={`print-keep px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                          isCopied
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'bg-[var(--surface-sunken)] hover:bg-[var(--surface-card)] text-[var(--text-primary)] border border-[var(--border-default)]'
                        }`}
                        title="Click to copy skill name"
                      >
                        {isCopied ? (
                          <Check size={13} weight="bold" />
                        ) : (
                          <Plus size={13} weight="bold" className="text-[var(--primary)]" />
                        )}
                        <span>{skillName}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {/* C. 50+ Categorized Skills Bank (Core, Tools, Industry, Transferable) */}
            {categorizedSkills && (
              <div className="space-y-3 pt-3 border-t border-[var(--border-default)]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                    <Tag size={14} className="text-[#15803D] dark:text-emerald-400" />
                    Categorized 50-Skill Recruiter Bank
                  </span>
                  <span className="text-[11px] font-mono text-[var(--text-muted)]">
                    {categorizedSkills.totalCount || 40}+ curated skills across 4 buckets
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {(() => {
                    // 28 Dec: buckets ke paar case-insensitive dedupe
                    const seenKeys = new Set()
                    const dedupeBucket = (items) => dedupeSkillChips(items || []).filter((sk) => {
                      const k = String(typeof sk === 'string' ? sk : sk?.name || '').toLowerCase().replace(/[^a-z0-9+#]/g, '')
                      if (!k || seenKeys.has(k)) return false
                      seenKeys.add(k)
                      return true
                    })
                    return [
                      { label: 'Tools & Platforms', items: dedupeBucket(categorizedSkills.toolsAndPlatforms) },
                      { label: 'Core Functional', items: dedupeBucket(categorizedSkills.coreFunctional) },
                      { label: 'Industry & Standards', items: dedupeBucket(categorizedSkills.industrySpecific) },
                      { label: 'Transferable & Leadership', items: dedupeBucket(categorizedSkills.transferable) },
                    ]
                  })().filter((b) => b.items.length > 0).map((bucket, bIdx) => (
                    <div key={bIdx} className="p-3.5 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border-default)] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                          {bucket.label}
                        </span>
                        <span className="text-[10px] font-mono text-[var(--text-secondary)]">
                          {bucket.items.length} skills
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {bucket.items.map((sk, skIdx) => {
                          const copyKey = `cat_sk_${bIdx}_${skIdx}`
                          const isCopied = copiedId === copyKey
                          const skText = safeText(sk)
                          return (
                            <button
                              key={skIdx}
                              type="button"
                              onClick={() => handleCopy(skText, copyKey)}
                              className={`px-2 py-0.5 rounded text-[11px] font-medium transition-all cursor-pointer border ${
                                isCopied
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-[var(--surface-card)] hover:bg-[var(--surface-card)]/80 text-[var(--text-primary)] border-[var(--border-default)]'
                              }`}
                              title="Click to copy skill"
                            >
                              {skText}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* ── Single Consolidated: Featured & Projects Showcase (Add to LinkedIn) ── */}
          {(consolidatedProjects.length > 0 || hasCertifications) && (
            <div className="bg-[var(--surface-card)] border border-[var(--border-default)] rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] pb-3">
                <div className="space-y-0.5">
                  <span className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider flex items-center gap-1.5">
                    <Star size={16} weight="fill" className="text-amber-500" />
                    Featured & Projects Showcase (Add to LinkedIn)
                  </span>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Verified projects from your resume to pin to the top of your profile and add to your LinkedIn Projects section for recruiter visibility.
                  </p>
                </div>
              </div>

              {consolidatedProjects.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {consolidatedProjects.map((proj, pIdx) => {
                    const copyProjKey = `showcase_proj_${pIdx}`
                    const isCopied = copiedId === copyProjKey
                    const projCopyText = `${safeText(proj.title)}\n${safeText(proj.description)}${proj.technologies?.length ? `\nSkills: ${proj.technologies.join(', ')}` : ''}`

                    return (
                      <div
                        key={pIdx}
                        className="p-4 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border-default)] space-y-3 text-xs flex flex-col justify-between break-inside-avoid print-card"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-1.5">
                              <FolderSimple size={15} className="text-[#0a66c2] shrink-0" />
                              {safeText(proj.title)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopy(projCopyText, copyProjKey)}
                              className={`print-keep text-[11px] font-semibold flex items-center gap-1 px-2.5 py-1 rounded-lg transition-colors ${
                                isCopied
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-[var(--surface-card)] hover:bg-[var(--surface-card)]/80 text-[var(--text-primary)] border border-[var(--border-default)]'
                              }`}
                            >
                              {isCopied ? <Check size={11} weight="bold" /> : <Copy size={11} />}
                              {isCopied ? 'Copied' : 'Copy'}
                            </button>
                          </div>

                          <p className="text-[var(--text-secondary)] leading-relaxed">{safeText(proj.description)}</p>

                          {proj.actionNote && (
                            <div className="flex items-start gap-1.5 p-2 rounded-lg bg-[var(--primary-light)] border border-[var(--primary)]/20 text-[11px] text-[var(--text-primary)] break-inside-avoid">
                              <ArrowRight size={13} className="text-[var(--primary)] shrink-0 mt-0.5" />
                              <span>
                                <strong className="font-semibold text-[var(--primary)]">Action: </strong>
                                {safeText(proj.actionNote)}
                              </span>
                            </div>
                          )}
                        </div>

                        {Array.isArray(proj.technologies) && proj.technologies.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1 border-t border-[var(--border-default)]">
                            {proj.technologies.map((t, tIdx) => (
                              <span
                                key={tIdx}
                                className="text-[10px] px-2 py-0.5 rounded-md bg-[var(--surface-card)] text-[var(--text-secondary)] border border-[var(--border-default)]"
                              >
                                {safeText(t)}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}

              {/* Verified Licenses & Certifications (if present) */}
              {hasCertifications && (
                <div className="pt-4 border-t border-[var(--border-default)] space-y-3">
                  <span className="text-xs font-bold text-[var(--text-primary)] uppercase tracking-wider flex items-center gap-1.5">
                    <Certificate size={15} className="text-amber-500" />
                    Verified Licenses & Certifications to Add ({filteredCertifications.length})
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {filteredCertifications.map((cert, cIdx) => {
                      const copyCertKey = `add_cert_${cIdx}`
                      const isCopied = copiedId === copyCertKey
                      const certText = `${safeText(cert.name)} - ${safeText(cert.issuer || cert.authority)}${cert.date ? ` (${safeText(cert.date)})` : ''}`

                      return (
                        <div
                          key={cIdx}
                          className="p-3 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border-default)] text-xs flex items-center justify-between gap-3"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <span className="font-bold text-[var(--text-primary)] truncate block">{safeText(cert.name)}</span>
                            <p className="text-[var(--text-secondary)] text-[11px] truncate">
                              {safeText(cert.issuer || cert.authority)} {cert.date ? `· ${safeText(cert.date)}` : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopy(certText, copyCertKey)}
                            className={`print-keep shrink-0 text-[11px] font-semibold flex items-center gap-1 px-2.5 py-1 rounded-lg transition-colors ${
                              isCopied
                                ? 'bg-emerald-600 text-white'
                                : 'bg-[var(--surface-card)] hover:bg-[var(--surface-card)]/80 text-[var(--text-primary)] border border-[var(--border-default)]'
                            }`}
                          >
                            {isCopied ? <Check size={11} weight="bold" /> : <Copy size={11} />}
                            {isCopied ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── Recruiter Visibility & Search Ranking Playbook (2x2 Grid) ────── */}
          <div className="bg-[var(--surface-card)] border border-[var(--border-default)] rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] pb-3">
              <div className="space-y-0.5">
                <span className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider flex items-center gap-1.5">
                  <Globe size={15} className="text-[var(--primary)]" />
                  Recruiter Visibility & Search Ranking Playbook
                </span>
                <p className="text-xs text-[var(--text-secondary)]">
                  Targeted configuration so recruiters searching your target title and skills can find your profile.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {enforcedVisibilityTricks.map((trick, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border-default)] space-y-2.5 text-xs flex flex-col justify-between"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[var(--text-primary)]">{safeText(trick.trick || trick.category)}</span>
                      {trick.category && (
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[var(--primary-light)] text-[var(--primary)] border border-[var(--primary)]/20">
                          {safeText(trick.category)}
                        </span>
                      )}
                    </div>
                    <p className="text-[var(--text-secondary)] leading-relaxed">{safeText(trick.advice)}</p>
                  </div>

                  {Array.isArray(trick.items) && trick.items.length > 0 && (
                    <div className="pt-2 border-t border-[var(--border-default)]">
                      {trick.isHiringManagerSearch || trick.category === 'HIRING MANAGER SEARCH' ? (
                        <div className="space-y-2">
                          <p className="break-words rounded-lg bg-[var(--surface-card)] border border-[var(--border-default)] px-3 py-2 font-mono text-[11px] leading-relaxed text-[var(--text-primary)]">
                            {hiringManagerBooleanQuery}
                          </p>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleCopy(hiringManagerBooleanQuery, `trick_${idx}_boolean`)}
                              className={`print-keep px-2.5 py-1.5 rounded-md text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                                copiedId === `trick_${idx}_boolean`
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-[var(--surface-card)] hover:bg-black/10 dark:hover:bg-white/10 text-[var(--text-primary)] border border-[var(--border-default)]'
                              }`}
                              title="Copy the full Boolean search"
                            >
                              {copiedId === `trick_${idx}_boolean` ? <Check size={11} weight="bold" /> : <Copy size={11} className="opacity-70" />}
                              {copiedId === `trick_${idx}_boolean` ? 'Copied' : 'Copy'}
                            </button>
                            <a
                              href={linkedInPeopleSearchUrl(hiringManagerBooleanQuery)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-semibold bg-[#0a66c2]/10 hover:bg-[#0a66c2]/20 text-[#0a66c2] dark:text-[#70b5f9] border border-[#0a66c2]/30 transition-all cursor-pointer"
                              title="Search this Boolean query on LinkedIn People Search"
                            >
                              <span>Search on LinkedIn →</span>
                            </a>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {trick.items.map((it, itIdx) => {
                            const itemText = safeText(it)
                            const copyTrickKey = `trick_${idx}_${itIdx}`
                            const isCopied = copiedId === copyTrickKey

                            return (
                              <button
                                key={itIdx}
                                type="button"
                                onClick={() => handleCopy(itemText, copyTrickKey)}
                                className={`print-keep px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-all cursor-pointer ${
                                  isCopied
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-[var(--surface-card)] hover:bg-[var(--surface-card)]/80 text-[var(--text-primary)] border border-[var(--border-default)]'
                                }`}
                                title="Click to copy"
                              >
                                {isCopied ? <Check size={11} weight="bold" /> : <Copy size={11} className="opacity-60" />}
                                <span>{itemText}</span>
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

    </section>
  )
}
