import React from 'react'
import { safeHref } from '../../lib/safeHref' // Round26 PDF link scheme guard
import {
  Document,
  Page,
  View,
  Text,
  Link,
  StyleSheet,
  Font,
} from '@react-pdf/renderer'

// Prevent awkward mid-word hyphenation across PDF text runs
Font.registerHyphenationCallback((word) => [word])

function sanitizeAscii(str) {
  if (str === null || str === undefined) return ''
  return String(str)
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
    .trim()
}

const COLORS = {
  ink: '#0F172A',
  body: '#1E293B',
  muted: '#475569',
  subtle: '#64748B',
  hairline: '#E2E8F0',
  pageBg: '#FFFFFF',
  cardBg: '#F8FAFC',
  quoteAccent: '#1D4ED8',
  quoteGreen: '#15803D',
  highBg: '#FEE2E2',
  highText: '#991B1B',
  medBg: '#FEF3C7',
  medText: '#92400E',
  lowBg: '#E0F2FE',
  lowText: '#075985',
  addedBg: '#DCFCE7',
  addedText: '#166534',
}

const styles = StyleSheet.create({
  page: {
    backgroundColor: COLORS.pageBg,
    color: COLORS.ink,
    fontFamily: 'Helvetica',
    fontSize: 9.5,
    lineHeight: 1.45,
    paddingTop: 54,
    paddingBottom: 50,
    paddingHorizontal: 42,
  },
  runningHeader: {
    position: 'absolute',
    top: 22,
    left: 42,
    right: 42,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.hairline,
    paddingBottom: 6,
  },
  runningHeaderText: {
    fontFamily: 'Helvetica-Bold',
    fontSize: 7.5,
    color: COLORS.subtle,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  runningFooter: {
    position: 'absolute',
    bottom: 22,
    left: 42,
    right: 42,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: COLORS.hairline,
    paddingTop: 6,
  },
  runningFooterText: {
    fontSize: 7.5,
    color: COLORS.subtle,
  },
  titleEyebrow: {
    fontFamily: 'Helvetica-Bold',
    fontSize: 8,
    color: COLORS.quoteAccent,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  docTitle: {
    fontFamily: 'Times-Bold',
    fontSize: 22,
    color: COLORS.ink,
    lineHeight: 1.2,
    marginBottom: 4,
  },
  docSubtitle: {
    fontSize: 10,
    color: COLORS.muted,
    marginBottom: 12,
  },
  divider: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.hairline,
    marginVertical: 10,
  },
  sectionHeading: {
    fontFamily: 'Times-Bold',
    fontSize: 14,
    color: COLORS.ink,
    marginTop: 14,
    marginBottom: 6,
    paddingBottom: 3,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.hairline,
  },
  subHeading: {
    fontFamily: 'Helvetica-Bold',
    fontSize: 9.5,
    color: COLORS.ink,
    marginTop: 6,
    marginBottom: 4,
  },
  bodyText: {
    fontSize: 9.5,
    color: COLORS.body,
    lineHeight: 1.45,
  },
  mutedText: {
    fontSize: 8.5,
    color: COLORS.muted,
    lineHeight: 1.4,
  },
  statsStrip: {
    flexDirection: 'row',
    gap: 8,
    marginVertical: 10,
  },
  statBox: {
    flex: 1,
    backgroundColor: COLORS.cardBg,
    borderWidth: 1,
    borderColor: COLORS.hairline,
    borderRadius: 6,
    padding: 8,
  },
  statLabel: {
    fontSize: 7.5,
    fontFamily: 'Helvetica-Bold',
    color: COLORS.subtle,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  statValue: {
    fontFamily: 'Times-Bold',
    fontSize: 15,
    color: COLORS.ink,
    marginTop: 2,
  },
  signalList: {
    backgroundColor: COLORS.cardBg,
    borderWidth: 1,
    borderColor: COLORS.hairline,
    borderRadius: 6,
    padding: 10,
    marginBottom: 10,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 3,
  },
  bulletDot: {
    width: 10,
    fontSize: 9,
    color: COLORS.quoteAccent,
    fontFamily: 'Helvetica-Bold',
  },
  bulletBody: {
    flex: 1,
    fontSize: 9,
    color: COLORS.body,
    lineHeight: 1.4,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    alignItems: 'center',
  },
  pill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    fontSize: 7,
    fontFamily: 'Helvetica-Bold',
    letterSpacing: 0.4,
  },
  cheatRow: {
    borderWidth: 1,
    borderColor: COLORS.hairline,
    borderRadius: 5,
    padding: 8,
    marginBottom: 6,
    backgroundColor: COLORS.pageBg,
  },
  top5Card: {
    borderWidth: 1,
    borderColor: COLORS.hairline,
    borderRadius: 6,
    padding: 9,
    marginBottom: 7,
    backgroundColor: COLORS.cardBg,
  },
  claimHeaderCard: {
    marginTop: 10,
    marginBottom: 6,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.hairline,
    borderRadius: 6,
    backgroundColor: COLORS.cardBg,
  },
  claimTitle: {
    fontFamily: 'Times-Bold',
    fontSize: 12,
    color: COLORS.ink,
    marginBottom: 4,
  },
  quoteBlock: {
    borderLeftWidth: 2,
    borderLeftColor: COLORS.quoteAccent,
    backgroundColor: COLORS.pageBg,
    paddingVertical: 5,
    paddingHorizontal: 9,
    marginTop: 5,
  },
  quoteText: {
    fontFamily: 'Times-Italic',
    fontSize: 9,
    color: COLORS.body,
    lineHeight: 1.4,
  },
  probeBox: {
    borderLeftWidth: 2,
    borderLeftColor: '#DC2626',
    paddingLeft: 8,
    marginBottom: 6,
  },
  questionCard: {
    borderWidth: 1,
    borderColor: COLORS.hairline,
    borderRadius: 6,
    padding: 9,
    marginBottom: 7,
    backgroundColor: COLORS.pageBg,
  },
  questionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  questionTitle: {
    fontFamily: 'Helvetica-Bold',
    fontSize: 9.5,
    color: COLORS.ink,
    flex: 1,
    paddingRight: 8,
  },
  difficultyBadge: {
    fontSize: 7.5,
    fontFamily: 'Helvetica-Bold',
    color: COLORS.muted,
    backgroundColor: COLORS.cardBg,
    borderWidth: 1,
    borderColor: COLORS.hairline,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 4,
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: COLORS.cardBg,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: COLORS.hairline,
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  tableRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderColor: COLORS.hairline,
    paddingVertical: 6,
    paddingHorizontal: 8,
    alignItems: 'flex-start',
  },
  resourceCard: {
    borderWidth: 1,
    borderColor: COLORS.hairline,
    borderRadius: 5,
    padding: 8,
    marginBottom: 6,
    backgroundColor: COLORS.pageBg,
  },
  linkText: {
    fontSize: 8.5,
    color: COLORS.quoteAccent,
    textDecoration: 'underline',
    marginTop: 2,
  },
})

function RiskPill({ level }) {
  const norm = String(level || 'MEDIUM').toUpperCase()
  const bg = norm === 'HIGH' ? COLORS.highBg : norm === 'LOW' ? COLORS.lowBg : COLORS.medBg
  const color = norm === 'HIGH' ? COLORS.highText : norm === 'LOW' ? COLORS.lowText : COLORS.medText
  return (
    <Text style={[styles.pill, { backgroundColor: bg, color }]}>
      {norm} RISK
    </Text>
  )
}

export default function InterviewPrepDocPdf({ prepDoc = {} }) {
  const candidateName = sanitizeAscii(prepDoc?.candidateName || 'Candidate')
  const targetRole = sanitizeAscii(prepDoc?.targetRole || 'Target Role')
  const generatedDate = prepDoc?.generatedAt
    ? new Date(prepDoc.generatedAt).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

  const exec = prepDoc?.executiveBrief || {}
  const riskCounts = exec?.riskCounts || { high: 0, medium: 0, low: 0 }
  const strongestSignals = Array.isArray(exec?.strongestSignals) ? exec.strongestSignals : []
  const addedInRewrite = Array.isArray(prepDoc?.addedInRewrite) ? prepDoc.addedInRewrite : []
  const top5Questions = Array.isArray(prepDoc?.top5Questions) ? prepDoc.top5Questions : []
  const claims = Array.isArray(prepDoc?.claims) ? prepDoc.claims : []
  const prepPlan = Array.isArray(prepDoc?.prepPlan) ? prepDoc.prepPlan : []
  const resources = Array.isArray(prepDoc?.resources) ? prepDoc.resources : []

  return (
    <Document
      title={`Interview Defense & Prep Brief - ${candidateName}`}
      author="Crafture Career GPS"
      subject={`Interview Defense Brief for ${targetRole}`}
    >
      <Page size="A4" style={styles.page} wrap>
        {/* Running Header */}
        <View style={styles.runningHeader} fixed>
          <Text style={styles.runningHeaderText}>
            INTERVIEW DEFENSE & PREP BRIEF
          </Text>
          <Text style={styles.runningHeaderText}>
            {candidateName} | {targetRole}
          </Text>
        </View>

        {/* Running Footer */}
        <View style={styles.runningFooter} fixed>
          <Text style={styles.runningFooterText}>
            Crafture Career GPS - Confidential Candidate Defense Brief
          </Text>
          <Text
            style={styles.runningFooterText}
            render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`}
          />
        </View>

        {/* Page 1: Editorial Title & Executive Brief */}
        <Text style={styles.titleEyebrow}>CRAFTURE CAREER GPS - INTERVIEW DEFENSE BRIEF</Text>
        <Text style={styles.docTitle}>{candidateName}</Text>
        <Text style={styles.docSubtitle}>
          Target Role: {targetRole}  |  Prepared: {generatedDate}
        </Text>

        <Text style={styles.bodyText}>
          {sanitizeAscii(exec.summary || 'Focused interview defense brief covering your highest-risk resume claims, newly calibrated metrics, and technical talking points.')}
        </Text>

        {/* Risk & Prep Hours Strip */}
        <View style={styles.statsStrip} wrap={false}>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>High Risk Claims</Text>
            <Text style={[styles.statValue, { color: COLORS.highText }]}>{Number(riskCounts.high || 0)}</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>Medium Risk</Text>
            <Text style={[styles.statValue, { color: COLORS.medText }]}>{Number(riskCounts.medium || 0)}</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>Verify Items</Text>
            <Text style={[styles.statValue, { color: COLORS.addedText }]}>{addedInRewrite.length}</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>Est. Prep Time</Text>
            <Text style={styles.statValue}>{exec.totalPrepHours || 4} hrs</Text>
          </View>
        </View>

        {/* Strongest Signals */}
        {strongestSignals.length > 0 && (
          <View style={styles.signalList} wrap={false}>
            <Text style={styles.subHeading}>Strongest Interview Signals to Anchor On</Text>
            {strongestSignals.map((sig, idx) => (
              <View key={idx} style={styles.bulletRow}>
                <Text style={styles.bulletDot}>*</Text>
                <Text style={styles.bulletBody}>{sanitizeAscii(sig)}</Text>
              </View>
            ))}
          </View>
        )}

        {/* Newly Added Keywords & Metrics Cheat Sheet */}
        {addedInRewrite.length > 0 && (
          <View>
            <Text style={styles.sectionHeading} minPresenceAhead={80}>
              Newly Added Keywords & Metrics Cheat Sheet
            </Text>
            <Text style={[styles.mutedText, { marginBottom: 6 }]}>
              Items below were woven or calibrated during resume optimization. Verify exact baselines and prepare a concise, honest explanation before your interview.
            </Text>
            {addedInRewrite.map((entry, idx) => (
              <View key={idx} style={styles.cheatRow} wrap={false}>
                <View style={[styles.pillRow, { marginBottom: 4 }]}>
                  <Text style={[styles.pill, { backgroundColor: COLORS.addedBg, color: COLORS.addedText }]}>
                    ADDED IN REWRITE
                  </Text>
                  <Text style={[styles.pill, { backgroundColor: COLORS.medBg, color: COLORS.medText }]}>
                    VERIFY BEFORE INTERVIEW
                  </Text>
                  <Text style={[styles.subHeading, { marginTop: 0, marginBottom: 0 }]}>
                    {sanitizeAscii(entry.item)}
                  </Text>
                </View>
                <Text style={styles.bodyText}>{sanitizeAscii(entry.defenseTip)}</Text>
                {entry.basis ? (
                  <Text style={styles.bodyText}>{sanitizeAscii(`Basis: ${entry.basis}`)}</Text>
                ) : null}
                {entry.swapInstruction ? (
                  <Text style={styles.bodyText}>{sanitizeAscii(`Swap: ${entry.swapInstruction}`)}</Text>
                ) : null}
                {entry.verifyInstruction ? (
                  <Text style={styles.bodyText}>{sanitizeAscii(`Verify: ${entry.verifyInstruction}`)}</Text>
                ) : null}
              </View>
            ))}
          </View>
        )}

        {/* Short on Time? Start with These 5 */}
        {top5Questions.length > 0 && (
          <View>
            <Text style={styles.sectionHeading} minPresenceAhead={80}>
              Short on Time? Start with These 5
            </Text>
            {top5Questions.map((q, idx) => (
              <View key={idx} style={styles.top5Card} wrap={false}>
                <View style={[styles.pillRow, { marginBottom: 3 }]}>
                  <Text style={[styles.pill, { backgroundColor: COLORS.highBg, color: COLORS.highText }]}>
                    Q{q.rank || idx + 1}
                  </Text>
                  <Text style={[styles.mutedText, { fontFamily: 'Helvetica-Bold' }]}>
                    {sanitizeAscii(q.claimTitle)}
                  </Text>
                </View>
                <Text style={[styles.subHeading, { marginTop: 2, marginBottom: 3 }]}>
                  {sanitizeAscii(q.question)}
                </Text>
                {q.whyAsked ? (
                  <Text style={[styles.mutedText, { marginBottom: 2 }]}>
                    Why asked: {sanitizeAscii(q.whyAsked)}
                  </Text>
                ) : null}
                {q.quickTip ? (
                  <Text style={styles.bodyText}>
                    Defense angle: {sanitizeAscii(q.quickTip)}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        )}

        {/* Claim-by-Claim Defense Cards */}
        {claims.length > 0 && (
          <View>
            <Text style={styles.sectionHeading} minPresenceAhead={80}>
              Claim-by-Claim Interview Defense
            </Text>
            {claims.map((claim, cIdx) => (
              <View key={claim.id || cIdx} style={{ marginBottom: 10 }}>
                {/* Claim Header + Quote + Where Interviewers Probe kept together */}
                <View wrap={false}>
                  <View style={styles.claimHeaderCard}>
                    <View style={[styles.pillRow, { marginBottom: 4 }]}>
                      <RiskPill level={claim.riskLevel} />
                      <Text style={[styles.pill, { backgroundColor: COLORS.lowBg, color: COLORS.lowText }]}>
                        {sanitizeAscii(claim.domainTag || 'Core Claim').toUpperCase()}
                      </Text>
                    </View>
                    <Text style={styles.claimTitle}>
                      {cIdx + 1}. {sanitizeAscii(claim.title)}
                    </Text>
                    {claim.resumeQuote ? (
                      <View style={styles.quoteBlock}>
                        <Text style={styles.quoteText}>"{sanitizeAscii(claim.resumeQuote)}"</Text>
                      </View>
                    ) : null}
                  </View>

                  {/* Where Interviewers Probe */}
                  {Array.isArray(claim.whereInterviewersProbe) && claim.whereInterviewersProbe.length > 0 && (
                    <View style={{ marginBottom: 4 }}>
                      <Text style={styles.subHeading}>Where Interviewers Probe</Text>
                      {claim.whereInterviewersProbe.map((gap, gIdx) => (
                        <View key={gIdx} style={styles.probeBox}>
                          <Text style={[styles.bodyText, { fontFamily: 'Helvetica-Bold' }]}>
                            {sanitizeAscii(gap.gapTitle)} ({sanitizeAscii(gap.risk || 'MEDIUM')})
                          </Text>
                          <Text style={styles.mutedText}>{sanitizeAscii(gap.explanation)}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>

                {/* Probing Questions */}
                {(Array.isArray(claim.questions) ? claim.questions : []).map((q, qIdx) => (
                  <View key={qIdx} style={styles.questionCard} wrap={false}>
                    <View style={styles.questionHeader}>
                      <Text style={styles.questionTitle}>
                        Q{cIdx + 1}.{qIdx + 1}: {sanitizeAscii(q.question)}
                      </Text>
                      <Text style={styles.difficultyBadge}>
                        Diff {q.difficulty || 3}/5
                      </Text>
                    </View>
                    {q.whyAsked ? (
                      <Text style={[styles.mutedText, { marginBottom: 4 }]}>
                        Interviewer signal: {sanitizeAscii(q.whyAsked)}
                      </Text>
                    ) : null}
                    <Text style={[styles.subHeading, { marginTop: 2, marginBottom: 2, fontSize: 8.5 }]}>
                      What a Good Answer Covers:
                    </Text>
                    {(Array.isArray(q.goodAnswerCovers) ? q.goodAnswerCovers : []).map((pt, pIdx) => (
                      <View key={pIdx} style={styles.bulletRow}>
                        <Text style={styles.bulletDot}>-</Text>
                        <Text style={styles.bulletBody}>{sanitizeAscii(pt)}</Text>
                      </View>
                    ))}
                  </View>
                ))}
              </View>
            ))}
          </View>
        )}

        {/* Prioritized Prep Plan Table */}
        {prepPlan.length > 0 && (
          <View>
            <Text style={styles.sectionHeading} minPresenceAhead={180}>
              Prioritized Prep Plan
            </Text>
            <View style={styles.tableHeader} wrap={false}>
              <Text style={[styles.statLabel, { width: '28%' }]}>Focus Area</Text>
              <Text style={[styles.statLabel, { width: '14%' }]}>Priority</Text>
              <Text style={[styles.statLabel, { width: '12%' }]}>Time</Text>
              <Text style={[styles.statLabel, { width: '46%' }]}>Action Plan</Text>
            </View>
            {prepPlan.map((row, rIdx) => (
              <View key={rIdx} style={styles.tableRow} wrap={false}>
                <Text style={[styles.bodyText, { width: '28%', fontFamily: 'Helvetica-Bold', paddingRight: 6 }]}>
                  {sanitizeAscii(row.area)}
                </Text>
                <View style={{ width: '14%', paddingRight: 4 }}>
                  <RiskPill level={row.priority} />
                </View>
                <Text style={[styles.mutedText, { width: '12%' }]}>
                  {row.estMinutes || 45}m
                </Text>
                <Text style={[styles.bodyText, { width: '46%' }]}>
                  {sanitizeAscii(row.summary)}
                </Text>
              </View>
            ))}
          </View>
        )}

        {/* Stack-Matched Official Resources */}
        {resources.length > 0 && (
          <View>
            <Text style={styles.sectionHeading} minPresenceAhead={140}>
              Stack-Matched Official Documentation
            </Text>
            <Text style={[styles.mutedText, { marginBottom: 6 }]}>
              Matched deterministically against tools verified in your resume and rewritten bullets.
            </Text>
            {resources.map((resItem, idx) => (
              <View key={idx} style={styles.resourceCard} wrap={false}>
                <Text style={[styles.subHeading, { marginTop: 0, marginBottom: 2 }]}>
                  {sanitizeAscii(resItem.tool)} - {sanitizeAscii(resItem.title)}
                </Text>
                <Text style={styles.mutedText}>{sanitizeAscii(resItem.description)}</Text>
                <Link src={safeHref(resItem.url)} style={styles.linkText}>
                  {resItem.url}
                </Link>
              </View>
            ))}
          </View>
        )}
      </Page>
    </Document>
  )
}
