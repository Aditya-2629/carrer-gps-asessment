import assert from 'node:assert/strict'
import zlib from 'node:zlib'
import {
  buildShippedResume,
  buildShippedReport,
  evaluateShippedHardGate,
  findStuffedKeywords,
  findBannedWords,
} from '../utils/canonicalShippedSchema.js'
import { computeShipGate } from '../agents/resume/validation/guardHardening.js'
import { sanitizeFinalCandidateReport } from '../services/reportGeneration.js'
import { getCareerHealthAxes } from '../../src/lib/reportMetrics.js'
import { redactReportAsync } from '../utils/redactReportAsync.js'
import { buildPreviewEmailContent } from '../utils/adminEmails.js'
import { generateAtsResumeDocx } from '../utils/resumeDocxGenerator.js'
import { renderCareerReportPdfBuffer } from '../utils/renderCareerReportPdf.js'
import { isFunnelUnknown } from '../utils/canonicalIdentity.js'

console.log('=== 4-ROLE SYNTHETIC GOLDEN BENCHMARK (100% SYNTHETIC, Rs 0, 0 SCRAPES, 0 EMAILS) ===\n')

function extractDocxText(buf) {
  let offset = 0
  while (offset + 30 <= buf.length) {
    if (buf.readUInt32LE(offset) !== 0x04034b50) break
    const method = buf.readUInt16LE(offset + 8)
    const compressedSize = buf.readUInt32LE(offset + 18)
    const nameLen = buf.readUInt16LE(offset + 26)
    const extraLen = buf.readUInt16LE(offset + 28)
    const name = buf.toString('utf8', offset + 30, offset + 30 + nameLen)
    const start = offset + 30 + nameLen + extraLen
    const end = start + compressedSize
    if (name === 'word/document.xml') {
      const raw = buf.subarray(start, end)
      const xml = method === 0 ? raw.toString('utf8') : zlib.inflateRawSync(raw).toString('utf8')
      return xml
        .replace(/<\/w:p>/g, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .trim()
    }
    offset = end
  }
  throw new Error('word/document.xml missing in .docx')
}

const VERBOSE_74W =
  'Led cross-functional platform engineering transformation initiative spanning API architecture, database indexing, release pipelines, telemetry dashboards, incident response playbooks, service migrations, security patching, capacity forecasting, and regional cloud optimization across 14 clusters to reduce latency by 22% and lower infrastructure costs while also coordinating weekly stakeholder alignment sessions, documenting standard operating procedures, mentoring junior engineers, managing ad hoc escalation requests, and supporting ongoing audit readiness reviews across multiple business units globally.'

const fixtures = [
  {
    key: 'SWE',
    name: 'Synthetic Dev',
    currentRole: 'Backend Engineer',
    targetRole: 'Senior Backend Engineer',
    yearsOfExp: '4 yrs',
    phone: '9000000001',
    phoneSkipped: false,
    skipLinkedin: false,
    linkedinUrl: 'https://linkedin.com/in/synthetic-dev',
    score: 64,
    funnelKnown: true,
    answers: {
      name: 'Synthetic Dev',
      currentRole: 'Backend Engineer',
      targetRole: 'Senior Backend Engineer',
      phone: '9000000001',
      phoneSkipped: false,
      skipLinkedin: false,
      linkedin: 'https://linkedin.com/in/synthetic-dev',
      funnel90d: { applications90d: 30, recruiterScreens: 5, assessments: 3, aiInterviews: 1, technicalRounds: 2, finalRounds: 1, offers: 0 },
    },
    bullets: [
      { bulletId: 'exp_0_b0', section: 'experience', roleTitle: 'Backend Engineer', company: 'SynthTech', dateRange: '2021 - 2023', isCurrentRole: false, original: VERBOSE_74W, rewritten: VERBOSE_74W },
      { bulletId: 'exp_0_b1', section: 'experience', roleTitle: 'Backend Engineer', company: 'SynthTech', dateRange: '2021 - 2023', isCurrentRole: false, original: 'Built REST APIs cutting response time by 18%.', rewritten: 'Build REST APIs cutting response time by 18%.' },
      { bulletId: 'exp_1_b0', section: 'experience', roleTitle: 'Backend Engineer', company: 'CloudLab', dateRange: '2023 - Present', isCurrentRole: true, original: 'Managed data pipelines for quality, reporting, and governance.', rewritten: 'Manage data pipelines for data quality, data reporting, and data governance.' },
      { bulletId: 'exp_1_b1', section: 'experience', roleTitle: 'Backend Engineer', company: 'CloudLab', dateRange: '2023 - Present', isCurrentRole: true, original: 'Spearheaded SQL workflows to create synergies and cut latency by 15%.', rewritten: 'Spearheaded seamless SQL workflows leveraging synergies to utilize indexing in order to cut latency by 15%.' },
    ],
    skillsWall: { Backend: ['Node.js', 'PostgreSQL'], Cloud: ['Docker'] },
    expectMetric: '22%',
  },
  {
    key: 'Ops',
    name: 'Synthetic Ops',
    currentRole: 'Logistics Coordinator',
    targetRole: 'Supply Chain Analyst',
    yearsOfExp: '5 yrs',
    phone: '9876543210',
    phoneSkipped: true,
    skipLinkedin: true,
    linkedinUrl: 'https://linkedin.com/in/stale-ops-should-not-leak',
    score: null,
    funnelKnown: false,
    answers: {
      name: 'Synthetic Ops',
      currentRole: 'Logistics Coordinator',
      targetRole: 'Supply Chain Analyst',
      phone: '9876543210',
      phoneSkipped: true,
      skipLinkedin: true,
      linkedin: 'https://linkedin.com/in/stale-ops-should-not-leak',
      applications90dBand: 'not_sure',
      funnel90d: { applications90d: null, recruiterScreens: null, assessments: null, aiInterviews: null, technicalRounds: null, finalRounds: null, offers: null },
    },
    bullets: [
      { bulletId: 'exp_0_b0', section: 'experience', roleTitle: 'Logistics Coordinator', company: 'FreightCo', dateRange: '2020 - 2024', isCurrentRole: false, original: 'Partnered to drive fill-rate improvement by 35% relative.', rewritten: 'Partner to drive fill-rate improvement by 35% relative (about 50 % before.' },
      { bulletId: 'exp_0_b1', section: 'experience', roleTitle: 'Logistics Coordinator', company: 'FreightCo', dateRange: '2020 - 2024', isCurrentRole: false, original: 'Reduced stockouts by 14% across 5 hubs.', rewritten: 'Reduced stockouts by 14% (E5) [object Object] undefined NaN across 5 hubs.' },
    ],
    skillsWall: { Operations: ['ERP', 'Inventory Planning'] },
    expectMetric: '35%',
  },
  {
    key: 'Marketing',
    name: 'Synthetic Growth',
    currentRole: 'Content Specialist',
    targetRole: 'Growth Marketing Manager',
    yearsOfExp: '2 yrs',
    phone: '9000000003',
    phoneSkipped: false,
    skipLinkedin: true,
    linkedinUrl: '',
    score: null,
    funnelKnown: false,
    answers: {
      name: 'Synthetic Growth',
      currentRole: 'Content Specialist',
      targetRole: 'Growth Marketing Manager',
      phone: '9000000003',
      phoneSkipped: false,
      skipLinkedin: true,
      applications90dBand: 'not_sure',
      funnel90d: { applications90d: null, recruiterScreens: null, assessments: null, aiInterviews: null, technicalRounds: null, finalRounds: null, offers: null },
    },
    bullets: [
      { bulletId: 'exp_0_b0', section: 'experience', roleTitle: 'Content Specialist', company: 'MediaCo', dateRange: '2023 - Present', isCurrentRole: true, original: 'Managed email nurture campaigns and editorial calendars for B2B readers.', rewritten: 'Manage email nurture campaigns and editorial calendars for B2B readers, leveraging SEO.' },
      { bulletId: 'exp_0_b1', section: 'experience', roleTitle: 'Content Specialist', company: 'MediaCo', dateRange: '2023 - Present', isCurrentRole: true, original: 'Coordinated social launch checklists with design partners.', rewritten: 'Coordinate social launch checklists with design partners.' },
    ],
    skillsWall: { Growth: ['Email Marketing', 'Content Strategy'] },
    expectMetric: null,
  },
  {
    key: 'Finance',
    name: 'Synthetic Analyst',
    currentRole: 'Senior Financial Analyst',
    targetRole: 'Finance Business Partner',
    yearsOfExp: '9 yrs',
    phone: '9000000004',
    phoneSkipped: false,
    skipLinkedin: false,
    linkedinUrl: 'https://linkedin.com/in/synthetic-finance',
    score: 71,
    funnelKnown: true,
    answers: {
      name: 'Synthetic Analyst',
      currentRole: 'Senior Financial Analyst',
      targetRole: 'Finance Business Partner',
      phone: '9000000004',
      phoneSkipped: false,
      skipLinkedin: false,
      linkedin: 'https://linkedin.com/in/synthetic-finance',
      funnel90d: { applications90d: 40, recruiterScreens: 8, assessments: 4, aiInterviews: 2, technicalRounds: 3, finalRounds: 2, offers: 1 },
    },
    bullets: [
      { bulletId: 'exp_0_b0', section: 'experience', roleTitle: 'Financial Analyst', company: 'CapGroup', dateRange: '2018 - 2022', isCurrentRole: false, original: 'Built quarterly variance forecasts reducing budget error by 12%.', rewritten: 'Built quarterly variance forecasts reducing budget error by 12%.' },
      { bulletId: 'exp_1_b0', section: 'experience', roleTitle: 'Senior Financial Analyst', company: 'FinEdge', dateRange: '2022 - Present', isCurrentRole: true, original: 'Lead monthly board reporting packs across 4 business units.', rewritten: 'Lead monthly board reporting packs across 4 business units.' },
    ],
    skillsWall: { Finance: ['FP&A', 'Financial Modeling', 'Forecasting'] },
    expectMetric: '12%',
  },
]

const summaryRows = []

for (const fx of fixtures) {
  const shipped = buildShippedResume({
    summary: `Results-driven ${fx.targetRole} with ${fx.yearsOfExp} experience. Delivered 22% faster execution across teams. Passionate about world-class excellence. Fourth extra sentence that must be trimmed.`,
    bullets: fx.bullets,
    categorizedSkills: fx.skillsWall,
    yearsOfExp: fx.yearsOfExp,
  })
  const hardGate = evaluateShippedHardGate(shipped.bullets, shipped.summary)
  assert.equal(hardGate.blocked, false, `[${fx.key}] hardGate blocked unexpectedly: ${JSON.stringify(hardGate.hardFails)}`)
  assert.equal(findBannedWords(shipped.summary).length, 0, `[${fx.key}] banned word leaked in summary: ${shipped.summary}`)
  const sumSents = shipped.summary.match(/[^.!?]+[.!?]*/g)?.map((x) => x.trim()).filter(Boolean) || []
  assert.ok(sumSents.length <= 3, `[${fx.key}] summary > 3 sentences (${sumSents.length}): ${shipped.summary}`)

  // Bullet invariants
  for (const b of shipped.bullets) {
    const wc = b.text.split(/\s+/).filter(Boolean).length
    assert.ok(wc <= 32, `[${fx.key}] bullet ${b.bulletId} > 32w (${wc}w)`)
    const open = (b.text.match(/\(/g) || []).length
    const close = (b.text.match(/\)/g) || []).length
    assert.equal(open, close, `[${fx.key}] unbalanced parens in ${b.bulletId}: ${b.text}`)
    assert.equal(findStuffedKeywords(b.text, 3).length, 0, `[${fx.key}] keyword stuffing in ${b.bulletId}: ${b.text}`)
    assert.equal(findBannedWords(b.text).length, 0, `[${fx.key}] banned word leaked in ${b.bulletId}: ${b.text}`)
    assert.ok(!/\(E[1-9]\)|\[object Object\]|\bundefined\b|\bNaN\b/i.test(b.text), `[${fx.key}] internal leak in ${b.bulletId}: ${b.text}`)
  }

  // Role-specific invariants
  if (fx.key === 'SWE') {
    const b1 = shipped.bullets.find((b) => b.bulletId === 'exp_0_b1')
    const b2 = shipped.bullets.find((b) => b.bulletId === 'exp_1_b0')
    assert.ok(b1.text.startsWith('Built '), `[SWE] past tense failed: ${b1.text}`)
    assert.ok(b2.text.startsWith('Manage '), `[SWE] current tense failed: ${b2.text}`)
  }
  if (fx.key === 'Marketing') {
    assert.ok(!/leveraging seo/i.test(shipped.bullets[0].text), `[Marketing] dangling tail leaked: ${shipped.bullets[0].text}`)
  }

  const canonicalNumbers = fx.score != null
    ? (fx.score === 64
        ? { overallScore: 64, pillars: { resume25: 16, linkedin25: 16, outbound25: 16, interview25: 16 } }
        : { overallScore: fx.score, pillars: { resume25: 18, linkedin25: 17, outbound25: 18, interview25: 18 } })
    : { overallScore: null, pillars: { resume25: 18, linkedin25: fx.skipLinkedin ? null : 15, outbound25: null, interview25: null } }

  const rawReport = {
    skipLinkedin: fx.skipLinkedin,
    linkedinSectionOmitted: fx.skipLinkedin,
    phoneSkipped: fx.phoneSkipped,
    candidateName: fx.name,
    targetRole: fx.targetRole,
    user_answers: fx.answers,
    resume_json: { candidate: { name: fx.name, phone: fx.phone }, target_role: fx.currentRole },
    canonicalNumbers,
    keywordAlignment: { pct: 55, matchPercent: 55, marketMatchPct: 55, matched: 11, total: 20, matchedInExperience: ['SkillA'], missingFromResume: ['SkillB'] },
    priorityActions: [
      { title: 'Tighten resume summary', tool: fx.skipLinkedin ? 'LinkedIn Messaging' : 'Company Portal', steps: ['Update top 3 lines'] },
      { title: 'Apply to targeted roles', tool: 'Company Portal', steps: ['Submit tailored applications'] },
      { title: 'Prepare case stories', tool: 'Prep Doc', steps: ['Draft 3 proof stories'] },
    ],
    sevenDayQuickPlan: Array.from({ length: 7 }, (_, i) => ({ day: i + 1, title: `Day ${i + 1} action` })),
    milestonePathway: [
      { period: '30 Days', horizon: 30, goal: 'Ship resume' },
      { period: '60 Days', horizon: 60, goal: 'Build pipeline' },
      { period: '90 Days', horizon: 90, goal: 'Convert offers' },
    ],
    resume_agent: { allBulletRewrites: fx.bullets, categorizedSkills: fx.skillsWall, dashboard: { score: 72 } },
    shippedReport: buildShippedReport({ user_answers: fx.answers, resume_agent: { allBulletRewrites: fx.bullets, categorizedSkills: fx.skillsWall }, canonicalNumbers }),
  }

  const sanitized = sanitizeFinalCandidateReport(rawReport)
  const axes = getCareerHealthAxes(sanitized)
  assert.equal(axes.axes.length, 6, `[${fx.key}] expected 6 radar axes`)
  assert.equal(isFunnelUnknown(fx.answers), !fx.funnelKnown, `[${fx.key}] isFunnelUnknown mismatch`)

  // Teaser redaction check
  const teaser = await redactReportAsync({ ...sanitized }, {
    cacheKey: { id: `bench-${fx.key}` },
    teaserModeEnabled: true,
    reportUnlocked: false,
  })
  const teaserJson = JSON.stringify(teaser)
  if (fx.phoneSkipped) assert.ok(!teaserJson.includes(fx.phone), `[${fx.key}] teaser leaked phone`)
  if (fx.skipLinkedin) assert.ok(!/linkedin messaging/i.test(teaserJson), `[${fx.key}] teaser leaked LinkedIn Messaging`)

  // Preview Email check (noPdf + withPdf)
  const emailNoPdf = buildPreviewEmailContent({ user: { _id: `u-${fx.key}`, email: `${fx.key}@example.com`, answers: fx.answers, resumeJson: rawReport.resume_json }, aiReport: sanitized, hasPdfAttachment: false })
  const emailWithPdf = buildPreviewEmailContent({ user: { _id: `u-${fx.key}`, email: `${fx.key}@example.com`, answers: fx.answers, resumeJson: rawReport.resume_json }, aiReport: sanitized, hasPdfAttachment: true })
  assert.ok(!/attached to this email/i.test(emailNoPdf.html), `[${fx.key}] email lied about PDF attachment`)
  assert.ok(/attached to this email/i.test(emailWithPdf.html), `[${fx.key}] email missing PDF attachment note`)
  assert.ok(emailNoPdf.subject.includes(fx.targetRole), `[${fx.key}] email subject missing targetRole`)
  if (fx.currentRole !== fx.targetRole && !fx.targetRole.includes(fx.currentRole)) {
    assert.ok(!emailNoPdf.subject.includes(fx.currentRole), `[${fx.key}] email subject used currentRole`)
  }
  assert.ok(emailNoPdf.subject.endsWith(`— ${fx.targetRole}`), `[${fx.key}] email subject must end with targetRole`)
  if (fx.score == null) {
    assert.ok(!/null\/100|undefined\/100|NaN\/100/i.test(emailNoPdf.subject + emailNoPdf.text), `[${fx.key}] email leaked null/100`)
  } else {
    assert.ok(emailNoPdf.subject.includes(`(${fx.score}/100)`), `[${fx.key}] email missing canonical score ${fx.score}/100`)
  }

  // Real binary DOCX XML check
  const docxBuf = await generateAtsResumeDocx({
    candidateName: fx.name,
    targetRole: fx.targetRole,
    contact: { phone: fx.phone, phoneSkipped: fx.phoneSkipped, email: `${fx.key}@example.com`, location: 'Remote', skipLinkedin: fx.skipLinkedin, linkedinUrl: fx.linkedinUrl },
    summaryText: sanitized.shippedReport.summary,
    experiences: sanitized.shippedReport.experience.map((e) => ({ role: e.roleTitle || fx.targetRole, company: e.company || 'Co', dates: e.dateRange || '', bullets: e.bullets })),
    skills: Object.entries(sanitized.shippedReport.skillsWall).map(([category, items]) => ({ category, items })),
  })
  const docxText = extractDocxText(docxBuf)
  if (fx.phoneSkipped) assert.ok(!docxText.includes(fx.phone), `[${fx.key}] DOCX leaked phone`)
  if (fx.skipLinkedin) assert.ok(!/linkedin\.com|linkedin messaging/i.test(docxText), `[${fx.key}] DOCX leaked LinkedIn`)
  assert.ok(!/\(E[1-9]\)|\[object Object\]|\bundefined\b|\bNaN\b/i.test(docxText), `[${fx.key}] DOCX leaked internal token`)
  if (fx.expectMetric) assert.ok(docxText.includes(fx.expectMetric), `[${fx.key}] DOCX lost metric ${fx.expectMetric}`)

  // Real binary PDF buffer check
  const pdfBuf = await renderCareerReportPdfBuffer({
    ...sanitized,
    candidateName: fx.name,
    targetRole: fx.targetRole,
    skipLinkedin: fx.skipLinkedin,
    linkedinSectionOmitted: fx.skipLinkedin,
    phoneSkipped: fx.phoneSkipped,
    reportUnlocked: false,
  })
  assert.ok(Buffer.isBuffer(pdfBuf) && pdfBuf.subarray(0, 5).toString('ascii') === '%PDF-', `[${fx.key}] invalid PDF buffer`)

  // Verify blocking computeShipGate stays honest on unresolved codeErrors
  const bg = computeShipGate({ codeErrors: [{ type: 'verbose_bullet', severity: 'error' }] })
  assert.equal(bg.blocked, true, `[${fx.key}] computeShipGate failed to block codeErrors`)

  summaryRows.push({
    role: fx.key,
    maxWords: Math.max(...shipped.bullets.map((b) => b.text.split(/\s+/).filter(Boolean).length)),
    docxBytes: docxBuf.length,
    pdfBytes: pdfBuf.length,
    status: 'PASS',
  })
}

console.log('\n--- 4-ROLE BENCHMARK SUMMARY ---')
for (const r of summaryRows) {
  console.log(`PASS [${r.role}]: maxBulletWords=${r.maxWords} (<=32) | docx=${r.docxBytes}B | pdf=${r.pdfBytes}B`)
}
console.log('\n=== ALL 4 SYNTHETIC ROLES PASSED ALL INVARIANTS (Rs 0) ===')
