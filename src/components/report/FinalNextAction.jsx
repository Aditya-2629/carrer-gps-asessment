import React from 'react'
import { motion } from 'framer-motion'
import {
  CalendarBlank,
  ArrowRight,
  ArrowUpRight,
  ShieldCheck,
  Briefcase,
  CheckCircle,
  WhatsappLogo,
  Globe,
  UsersThree,
  LinkedinLogo,
  InstagramLogo,
  YoutubeLogo,
} from '@phosphor-icons/react'
import { trackEvent } from '../../lib/posthog'
import { safeHref } from '../../lib/safeHref.js'
import { resolveCanonicalIdentity, resolveReportPhase, resolveTopPriorities } from '../../lib/reportMetrics.js'
import { isPublicHttpsImageUrl } from '../../lib/publicHttpsImageUrl.js' // Round29 logo img intranet guard
import strategySessionImg from '../../assets/images/career-gps-strategy-session.webp'
import { decodeHtmlEntities } from '../../../backend/agents/assessment/assessmentAgent'
import CrafturePoseMascot from '../common/CrafturePoseMascot'
import { SpotlightCard, MagnetButton, ShimmerButton, BorderBeam, ShinyText } from '../motion'

function safeText(val, fallback = '') {
  if (!val) return fallback
  if (typeof val === 'string') return val
  if (typeof val === 'number') return String(val)
  if (typeof val === 'object') return val.text || val.statement || val.value || val.cta || fallback
  return fallback
}

export default function FinalNextAction({
  coachData,
  reportData,
  onBookCall,
  isTeaserLocked = false,
  bookingUrl = '',
  whatsappNumber = '',
  socialLinksConfig = null,
  healthScore = null,
  healthScoreMax = 100,
}) {
  // Phase 6R item 2: canonical identity — user target wins, current
  // role shown separately, never swapped.
  const identity = resolveCanonicalIdentity(reportData)
  const targetRole = decodeHtmlEntities(identity.targetGoal || 'Target Role')
  const currentRole = identity.currentRole && identity.currentRole !== identity.targetGoal
    ? decodeHtmlEntities(identity.currentRole) : null

  const rawVisa =
    reportData?.user_answers?.visaStatus ||
    reportData?.user_answers?.workAuthorization ||
    reportData?.user_answers?.visa ||
    null
  const visaStatus = rawVisa ? decodeHtmlEntities(rawVisa) : null

  const candidateName = identity.name || 'Candidate'

  const bottleneckTitle = String(
    reportData?.primary_bottleneck?.title ||
    reportData?.primaryBottleneck?.title ||
    ''
  )
  const parsedBottleneckPhase = bottleneckTitle.match(/Phase\s*(\d+)/i)?.[1]
  const rawPhaseId = Number(
    reportData?.phase?.id ??
    reportData?.current_phase_id ??
    reportData?.funnel_stages?.bottleneckStageId ??
    NaN
  )
  const phaseId = (Number.isInteger(rawPhaseId) && rawPhaseId >= 1 && rawPhaseId <= 4)
    ? rawPhaseId : resolveReportPhase(reportData).id
  const currentPhase = reportData?.phase || reportData?.career_journey?.current_phase || {}
  const phaseShort =
    (phaseId === 3 ? 'Technical Rounds' :
     phaseId === 4 ? 'Final Loops' :
     phaseId === 2 ? 'Recruiter Screens' :
     phaseId === 1 ? 'Pre-Screen Applications' : null) ||
    reportData?.funnel_stages?.stateMachine?.shortName ||
    currentPhase.shortName ||
    currentPhase.name ||
    'Positioning'

  // Dynamic defense: copy follows THIS candidate's bottleneck and
  // priorities. Tech/system-design/sponsorship claims only with
  // evidence — a supply-chain candidate never sees them.
  const isTechRole = /\b(software|developer|engineer|data|devops|sre|qa|frontend|backend|full.?stack|machine learning|ai)\b/i
    .test(`${targetRole} ${currentRole || ''}`)
  const needsSponsorship = /opt|cpt|h-?1b|f-?1|sponsor/i.test(visaStatus || '')
  const bottleneckWhy = safeText(
    reportData?.primary_bottleneck?.whyItMatters || reportData?.primaryBottleneck?.whyItMatters, '')
  const summaryCopy = bottleneckWhy
    ? `Your main blocker: ${bottleneckWhy} Fix it live with a coach who has your full report in front of them.`
    : phaseId >= 3
      ? `Work directly with an experienced mentor to practice your ${targetRole} interview answers${isTechRole ? ', explain your system design choices,' : ''} and clear the next rounds.`
      : `Work directly with an experienced recruiter to fine-tune your ${targetRole} resume, rewrite your key bullets, and build your step-by-step game plan.`
  const dynamicPriorities = resolveTopPriorities(reportData)
    .map((p) => safeText(p.title)).filter(Boolean).slice(0, 3)
  const checklist = dynamicPriorities.length >= 2
    ? dynamicPriorities.map((t) => ({ title: 'Your priority:', body: t }))
    : [
        { title: 'Direct Referral Engine:', body: 'Write to hiring managers directly, so your resume does not get lost in the pile.' },
        { title: 'Recruiter Gatekeeper Defense:', body: `Eliminate screening friction around leveling and framing${needsSponsorship ? ' and sponsorship' : ''} before your calls.` },
        { title: 'Offer Conversion Mastery:', body: isTechRole
            ? 'Rehearse system design defense, behavioral STAR stories, and salary negotiation.'
            : 'Rehearse your strongest work stories and salary negotiation before the final round.' },
      ]

  return (
    <section id="next-action" className="pt-2 pb-0 print:pt-1 print:pb-0 break-inside-avoid page-break-inside-avoid">
      <SpotlightCard
        className="p-6 sm:p-8 rounded-2xl bg-[var(--surface-card)] border border-[var(--border-default)] relative overflow-hidden shadow-xs"
        data-mascot-cue="Ready to break through? Work live 1-on-1 with a career coach to upgrade your resume and interview prep."
        data-mascot-chip="Next Steps"
        data-mascot-emotion="coach"
      >
        <BorderBeam size={180} duration={8} colorFrom="#22C55E" colorTo="#15803D" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Left Column (lg:col-span-7, left-aligned) */}
          <div className="lg:col-span-7 space-y-4 text-left">
            {/* Header Tag */}
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--surface-sunken)] text-xs font-mono tracking-normal text-[var(--text-muted)] border border-[var(--border-default)]">
              <ShinyText>Next Step • Free 1-on-1 Strategy Session</ShinyText>
            </div>

            {/* Core Headline */}
            <div className="space-y-2">
              <h2
                className="text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] tracking-tight leading-tight"
                style={{ fontFamily: 'var(--font-head)' }}
              >
                Stuck at Phase {phaseId} ({phaseShort})?{' '}
                <span className="text-[var(--primary)]">Fix It Live in a 1-on-1 Strategy Session.</span>
              </h2>

              {/* Concise 2-line summary */}
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] font-medium leading-relaxed">
                {summaryCopy}
              </p>
            </div>

            {/* Contextual Blocker Tags */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
              <span className="px-2.5 py-1 rounded-lg bg-[var(--surface-sunken)] border border-[var(--border-default)] flex items-center gap-1.5">
                <Briefcase size={13} className="text-[var(--primary)]" />
                Target: {targetRole}
              </span>
              {currentRole && (
                <span className="px-2.5 py-1 rounded-lg bg-[var(--surface-sunken)] border border-[var(--border-default)] flex items-center gap-1.5">
                  <Briefcase size={13} className="text-[var(--primary)]" />
                  Current: {currentRole}
                </span>
              )}
              {visaStatus && (
                <span className="px-2.5 py-1 rounded-lg bg-[var(--surface-sunken)] border border-[var(--border-default)] flex items-center gap-1.5">
                  <ShieldCheck size={13} className="text-amber-500" />
                  Auth: {visaStatus}
                </span>
              )}
            </div>

            {/* Compact 3-Item Checklist — dynamic priorities first */}
            <div className="space-y-2 py-1">
              {checklist.map((item, i) => (
                <div key={i} className="flex items-start gap-2 text-xs text-[var(--text-secondary)]">
                  <CheckCircle size={15} weight="fill" className="text-emerald-500 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[var(--text-primary)] font-semibold">{item.title}</strong> {item.body}
                  </span>
                </div>
              ))}
            </div>

            {/* Action Buttons */}
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <MagnetButton
                as="div"
                className="w-full sm:w-auto"
              >
                <ShimmerButton
                  as="a"
                  href={safeHref(bookingUrl || 'https://superprofile.bio/bookings/crafture?sessionId=678f9349e36a40199ee74cbe')}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={onBookCall}
                  className="w-full sm:w-auto min-h-[44px] px-5 py-3 text-xs sm:text-sm no-underline"
                >
                  <CalendarBlank size={18} weight="bold" />
                  <span>Book Free 1-on-1 Strategy Call</span>
                  <ArrowRight size={14} weight="bold" />
                </ShimmerButton>
              </MagnetButton>

              {(() => {
                // Same overall score as header/hero (prop from
                // resolveOverallDisplay); no second source, no 72.
                const rawScore = typeof healthScore === 'number' ? healthScore : null
                const cleanWa = String(
                  whatsappNumber || reportData?.whatsappCtaNumber || ''
                ).replace(/\D/g, '')
                const waMessage = `Hi Crafture team, I'm ${candidateName} targeting ${targetRole}${rawScore != null ? ` (Career Health Score: ${rawScore}/${healthScoreMax})` : ''} and would like to unlock my complete Career GPS Report.`
                const waHref = cleanWa
                  ? `https://wa.me/${cleanWa}?text=${encodeURIComponent(waMessage)}`
                  : `https://wa.me/?text=${encodeURIComponent(waMessage)}`
                return (
                  <MagnetButton
                    as="a"
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackEvent('whatsapp_cta_clicked', { source: 'final_next_action', targetRole })}
                    className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold shadow-md transition-colors duration-150 no-underline cursor-pointer"
                  >
                    <WhatsappLogo size={18} weight="fill" />
                    <span>Connect on WhatsApp</span>
                  </MagnetButton>
                )
              })()}
            </div>

            {(() => {
              const cfg = socialLinksConfig || reportData?.socialLinksConfig
              if (cfg?.enabled !== true) return null // Round79 array enabled community fake nahi
              const showCommunity = cfg.communityEnabled === true && typeof cfg.communityUrl === 'string' && cfg.communityUrl.trim() !== ''
              const rawItems = Array.isArray(cfg.items)
                ? cfg.items
                : cfg.items && typeof cfg.items === 'object'
                  ? Object.values(cfg.items)
                  : []
              const activeItems = rawItems.filter((i) => i?.enabled === true && typeof i?.url === 'string' && i.url.trim() !== '') // Round79
              if (!showCommunity && activeItems.length === 0) return null
              return (
                <div className="pt-4 mt-2 border-t border-[var(--border-default)]/70 space-y-2.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Join Community &amp; Connect with Crafture
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {showCommunity && (
                      <motion.a
                        href={safeHref(cfg.communityUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        whileHover={{ y: -2 }}
                        transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                        className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold shadow-xs transition-colors no-underline cursor-pointer"
                      >
                        <UsersThree size={15} weight="fill" />
                        <span>{cfg.communityLabel || 'Join Our Community'}</span>
                        <ArrowRight size={13} weight="bold" />
                      </motion.a>
                    )}

                    {activeItems.map((item) => {
                      const lowerHint = `${item.iconType || ''} ${item.label || ''} ${item.url || ''}`.toLowerCase()
                      const resolvedType = lowerHint.includes('linkedin')
                        ? 'linkedin'
                        : lowerHint.includes('instagram')
                          ? 'instagram'
                          : lowerHint.includes('youtube') || lowerHint.includes('youtu.be')
                            ? 'youtube'
                            : 'website'
                      return (
                        <motion.a
                          key={item.key || item.label}
                          href={safeHref(item.url)}
                          target="_blank"
                          rel="noopener noreferrer"
                          whileHover={{ y: -2 }}
                          transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                          className="group min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[var(--surface-card)] border border-[var(--border-default)] hover:border-emerald-400/60 text-xs font-semibold text-[var(--text-primary)] shadow-2xs transition-colors no-underline cursor-pointer"
                        >
                          {isPublicHttpsImageUrl(item.customLogoUrl) || /^data:image\/(png|jpeg|jpg);base64,/i.test(String(item.customLogoUrl || '')) ? (
                            <img src={item.customLogoUrl} alt="" referrerPolicy="no-referrer" className="w-4 h-4 rounded-xs object-contain" />
                          ) : resolvedType === 'linkedin' ? (
                            <LinkedinLogo size={15} weight="fill" className="text-[#0A66C2]" />
                          ) : resolvedType === 'instagram' ? (
                            <InstagramLogo size={15} weight="fill" className="text-[#E1306C]" />
                          ) : resolvedType === 'youtube' ? (
                            <YoutubeLogo size={15} weight="fill" className="text-[#DC2626]" />
                          ) : (
                            <Globe size={14} weight="bold" className="text-emerald-600" />
                          )}
                          <span>{item.label}</span>
                          <ArrowUpRight size={13} weight="bold" className="text-[var(--text-muted)] group-hover:text-emerald-600 transition-colors" />
                        </motion.a>
                      )
                    })}
                  </div>
                </div>
              )
            })()}
          </div>

          {/* Right Column (lg:col-span-5) - Seamless illustration with Mascot Celebration */}
          <div className="lg:col-span-5 flex flex-col sm:flex-row items-center justify-end gap-4">
            <CrafturePoseMascot
              pose="thumbsup"
              size={120}
              animation="bounce"
              showShadow={true}
              className="shrink-0"
              alt="Celebration Mascot"
            />
            <div className="relative w-full max-w-xs dark:rounded-2xl dark:bg-[#102118] border border-emerald-500/10 dark:border-[#1B3326] dark:p-3 dark:shadow-sm">
              <img
                src={strategySessionImg}
                alt="1-on-1 Strategy Session"
                className="w-full h-auto object-contain mix-blend-multiply dark:mix-blend-normal [mask-image:linear-gradient(to_right,transparent_0%,black_18%,black_95%,transparent_100%)] dark:[mask-image:none]"
              />
            </div>
          </div>
        </div>
      </SpotlightCard>
    </section>
  )
}
