// Tod-phod 27 Dec 2026: (1) first-person variant option mazboot
// specific summary par, kamzor/khaali par no-I; (2) skills hierarchy
// variant config/flag, default proof-first barkaraar; (3) machine
// tell gate opener/lambai/khaali/candidate-shabd; (4) header contact
// fixed order location>mobile>email>LinkedIn>GitHub>portfolio, lamba
// header font chhota ek line, missing skip, link clickable, invented
// 0%. Zero paid, local, scrape/Mongo/push 0%.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { summaryVoiceDecision, buildSummaryVoiceInstruction,
  checkSummaryVoiceOutput, measureMachineTell, buildMachineTellInstruction,
  FIRST_PERSON_VARIANT_THRESHOLDS, MACHINE_TELL_THRESHOLDS }
  from '../agents/resume/synthesis/summaryVoice27Dec.js'
import { resolveSectionOrderVariant, SECTION_ORDER_VARIANTS }
  from '../agents/resume/synthesis/sectionOrder27Dec.js'
import { buildContactHeaderItems, contactHeaderFontSize,
  checkContactHeader, CONTACT_HEADER_ORDER }
  from '../agents/resume/synthesis/contactHeader27Dec.js'
import { decideSectionOrder } from '../agents/resume/bulletEngine/metricDensity.js'
import { buildFullResumeRewritePrompt }
  from '../agents/resume/synthesis/fullResumeRewrite.js'
import { checkRewrite } from '../agents/resume/validation/rewriteGuards.js'
import { buildAtsTailoredDocx } from '../services/docxResumeService.js'

let pass = 0, total = 0
const t = (n, c) => { total++; if (c) pass++; else console.log('FAIL', n) }

const bulletsVaried = [
  'Cut report run time 40% by rewriting SQL joins across claims extracts for the monthly close pack',
  'Built Power BI dashboards',
  'Reconciled eligibility files from three source systems and documented every mismatch rule for auditors',
  'Automated weekly extracts with Python, saving 6 hours',
]
// Deepanjan-pattern mazboot specific (unseen strength 84%, spec 75%)
const strongSummary = 'Healthcare data analyst working on medical claims and eligibility data. Automating recurring reporting cut manual effort by 20% while keeping data accuracy at 95%, with SQL, Python, Snowflake and Power BI dashboards for utilization reporting.'
const khaaliSummary = 'I am a results-driven professional with a proven track record. I am passionate about leveraging my skills in a fast-paced environment and I am seeking to apply my strong communication skills to drive success.'
const weakSummary = 'Data analyst with experience in reporting and dashboards for business teams and stakeholders in different departments over the years.'

// --- 1. First-person variant ---
t('threshold exact labelled', FIRST_PERSON_VARIANT_THRESHOLDS.minSpecificityPct === 50
  && FIRST_PERSON_VARIANT_THRESHOLDS.minVoiceStrengthPct === 55
  && FIRST_PERSON_VARIANT_THRESHOLDS.maxKhaaliPct === 34)
const dDefault = summaryVoiceDecision({ summary: strongSummary, bullets: bulletsVaried })
t('default mazboot par bhi no-I barkaraar', dDefault.voice === 'no-i'
  && dDefault.mode === 'keep-no-i-preserve-words' && dDefault.variant === null)
t('variant eligibility brief mein', dDefault.firstPersonVariant.eligible === true)
const dVar = summaryVoiceDecision({ summary: strongSummary, bullets: bulletsVaried, variant: 'first-person' })
t('variant mode first-person', dVar.voice === 'first-person'
  && dVar.mode === 'variant-first-person-strong-specific' && dVar.variant.applied)
const insVar = buildSummaryVoiceInstruction(dVar)
t('variant instruction exact', /VARIANT/.test(insVar) && /1-3 times/.test(insVar)
  && /specificity \d+% >= 50%/.test(insVar) && /empty phrases still 0/.test(insVar))
const fpOut = 'Healthcare data analyst working across medical claims and eligibility data. In my current role I cut manual reporting effort by 20% with SQL and Python automation, and the Power BI dashboards I maintain track utilization and total cost of care for two health plans.'
t('gate variant first-person allow', checkSummaryVoiceOutput(fpOut, dVar).ok)
const fpTooMany = fpOut.replace('Healthcare data analyst', 'I am a healthcare data analyst')
  .replace('working across', 'and I work across')
t('gate variant I zyada fail', checkSummaryVoiceOutput(fpTooMany, dVar)
  .issues.some((i) => i.type === 'summary_variant_i_too_many' || i.type === 'summary_voice_mismatch'))
t('gate default no-I mein I fail barkaraar',
  !checkSummaryVoiceOutput(fpOut, dDefault).ok)
// Kamzor/khaali/bina summary par variant nahi, no-I hi
for (const [name, summary] of [['khaali', khaaliSummary], ['kamzor', weakSummary], ['bina summary', '']]) {
  const d = summaryVoiceDecision({ summary, bullets: bulletsVaried, variant: 'first-person' })
  t(`variant ${name} par band, no-I`, d.voice === 'no-i' && d.variant.applied === false
    && d.firstPersonVariant.eligible === false)
  t(`variant ${name} instruction zabardasti nahi`,
    /do not force first-person/.test(buildSummaryVoiceInstruction(d)))
}
// Sanjana pattern: specificity high par khaali bhara = variant band
const sanjanaLike = 'Healthcare Data Analyst with a proven track record automating reporting, reducing manual effort by 20% while maintaining 95% data accuracy in Power BI and Tableau. Aiming to apply data-driven insights to enhance operational efficiency.'
const dSanj = summaryVoiceDecision({ summary: sanjanaLike, bullets: bulletsVaried, variant: 'first-person' })
t('khaali bhara mazboot bhi variant band', dSanj.variant.applied === false && dSanj.voice === 'no-i')

// --- 2. Section hierarchy variant ---
t('default proof-first', resolveSectionOrderVariant({ env: '' }).variant === 'proof-first'
  && resolveSectionOrderVariant({ env: '' }).source === 'default')
t('proof-first order exact', SECTION_ORDER_VARIANTS['proof-first'].order.join(',')
  === 'summary,experience,projects,skills,education,certifications')
t('competencies-first order exact', SECTION_ORDER_VARIANTS['competencies-first'].order.join(',')
  === 'summary,skills,experience,projects,education,certifications')
t('flag se competencies-first', resolveSectionOrderVariant({ variant: 'competencies-first', env: '' }).variant === 'competencies-first')
t('resume field se variant', resolveSectionOrderVariant({ resume: { sectionOrderVariant: 'skills-first' }, env: '' }).variant === 'competencies-first')
t('env se variant', resolveSectionOrderVariant({ env: 'competencies-first' }).source === 'env_RESUME_SECTION_ORDER_VARIANT')
t('explicit opt env par jeete', resolveSectionOrderVariant({ variant: 'proof-first', env: 'competencies-first' }).variant === 'proof-first')
const badVar = resolveSectionOrderVariant({ variant: 'ultapulta', env: '' })
t('galat variant default + valid false', badVar.variant === 'proof-first' && badVar.valid === false)
const resumeFixture = { projects: [{ bullets: ['Built a dashboard'] }] }
t('decideSectionOrder default barkaraar',
  decideSectionOrder(resumeFixture).sectionOrder.join(',') === 'experience,projects,skills,education,certifications')
t('decideSectionOrder variant', decideSectionOrder(resumeFixture, { sectionOrderVariant: 'competencies-first' })
  .sectionOrder.join(',') === 'skills,experience,projects,education,certifications')

// --- 3. Machine tell ---
t('machine threshold labelled', MACHINE_TELL_THRESHOLDS.maxOpenerRepeat === 3
  && MACHINE_TELL_THRESHOLDS.minLengthCvPct === 15
  && MACHINE_TELL_THRESHOLDS.maxTemplatePct === 40)
const tplBullets = Array(8).fill(0).map((_, i) =>
  `Built dashboard number ${i} for weekly reporting pack today`)
const tellBad = measureMachineTell({ bullets: tplBullets, summary: khaaliSummary })
t('template bullet machine tell zyada', tellBad.machineTellPct > 40 && !tellBad.ok)
t('opener repeat pakda', tellBad.issues.some((i) => i.type === 'machine_opener_repeat' && /built/.test(i.detail)))
t('lambai uniform pakda', tellBad.issues.some((i) => i.type === 'machine_length_uniform'))
t('khaali phrase pakda', tellBad.issues.some((i) => i.type === 'machine_khaali_phrase'))
const humanBullets = [
  'Cut monthly claims extract run time 40% by rewriting SQL joins that duplicated eligibility rows',
  'Built Power BI dashboards',
  'Reconciled eligibility files from three source systems, documented every mismatch rule, and walked auditors through the exception log each quarter',
  'Automated weekly Python extracts, saving 6 hours',
  'Partnered with utilization reviewers on denial trend cuts for two health plans',
  'Maintained Snowflake tables feeding quality measures and total cost of care reporting for stakeholders',
]
const tellGood = measureMachineTell({ bullets: humanBullets, summary: strongSummary,
  originalBullets: humanBullets })
t('insaan jaisi bullet pass', tellGood.ok && tellGood.machineTellPct < tellBad.machineTellPct)
t('opener diversity zyada', tellGood.openerDiversityPct === 100)
t('candidate shabd retention 100%', tellGood.candidateWordRetentionPct === 100)
const tellLost = measureMachineTell({
  bullets: ['Delivered synergistic solutions leveraging robust platforms for stakeholders'],
  originalBullets: humanBullets })
t('candidate shabd gayab flag', tellLost.issues
  .some((i) => i.type === 'machine_candidate_words_lost'))
const insTell = buildMachineTellInstruction(tellBad)
t('machine instruction exact', /max 3 bullet/.test(insTell) && /CV at least 15%/.test(insTell)
  && /empty phrases are banned/i.test(insTell) && /90-115%/.test(insTell) && /"built" appears 8 times/.test(insTell))
// checkRewrite gate wiring: template bullet review issue exact fix ke saath
const rwTell = checkRewrite({
  bullets: tplBullets.map((b, i) => ({ bulletId: `b${i}`, original: humanBullets[i % humanBullets.length], rewritten: b })),
  summary: strongSummary, originalSummary: strongSummary,
  brief: { summaryVoice: dDefault } })
const rwIssues = rwTell.issues || rwTell
t('checkRewrite machine tell review', rwIssues.some((i) => i.type === 'machine_opener_repeat'
  && i.severity === 'review' && /Change the opener/.test(i.fix)))

// --- 4. Contact header fixed order ---
t('contact order fixed list', CONTACT_HEADER_ORDER.join(',')
  === 'location,phone,email,linkedin,github,portfolio')
// Ulta order input (object key order ulta) -> fixed order output
const ulta = { portfolio: 'https://darshan.dev/work', github: 'https://github.com/darshanp',
  linkedin: 'https://www.linkedin.com/in/darshan-patel', email: 'darshan@example.com',
  phone: '+1 555-010-2233', location: 'Chicago, IL' }
const items = buildContactHeaderItems(ulta)
t('ulta input fixed order output', items.map((i) => i.kind).join(',')
  === 'location,phone,email,linkedin,github,portfolio')
t('link clickable href preserved', items.find((i) => i.kind === 'email').href === 'mailto:darshan@example.com'
  && items.find((i) => i.kind === 'linkedin').href.includes('linkedin.com/in/darshan-patel')
  && items.find((i) => i.kind === 'github').href.includes('github.com/darshanp'))
t('gate sahi header pass', checkContactHeader(items, ulta).ok)
// Missing item skip, invent nahi
const missing = buildContactHeaderItems({ email: 'a@b.com', location: 'Dallas, TX' })
t('missing item skip', missing.map((i) => i.kind).join(',') === 'location,email')
t('missing gate pass invented 0%', checkContactHeader(missing, { email: 'a@b.com', location: 'Dallas, TX' }).ok)
const invented = checkContactHeader(
  [...missing, { kind: 'github', display: 'GitHub', href: 'https://github.com/koi-aur' }],
  { email: 'a@b.com', location: 'Dallas, TX' })
t('invented item gate fail', invented.issues.some((i) => i.type === 'contact_invented'))
const wrongOrder = checkContactHeader([...items].reverse(), ulta)
t('galat order gate fail', wrongOrder.issues.some((i) => i.type === 'contact_order_wrong'))
// Lamba header: font chhota, ek line, mobile neeche nahi
const lamba = { location: 'Greater Chicago Metropolitan Area, Illinois, United States',
  phone: '+1 (555) 010-2233', email: 'darshan.patel.supplychain@example.com',
  linkedin: 'https://www.linkedin.com/in/darshan-patel-supply-chain-consultant',
  github: 'https://github.com/darshan-patel', portfolio: 'https://darshanpatel.example.com/portfolio' }
const lambaItems = buildContactHeaderItems(lamba)
const lambaFont = contactHeaderFontSize(lambaItems)
t('lamba header font chhota', lambaFont.shrunk && lambaFont.sizePt < 9.5 && lambaFont.sizePt >= 7)
t('lamba header ek line gate pass', lambaFont.fitsOneLine && checkContactHeader(lambaItems, lamba).ok)
t('chhota header font barkaraar', contactHeaderFontSize(missing).sizePt === 9.5)
const bahutLamba = { ...lamba, location: 'X'.repeat(220), email: `${'a'.repeat(60)}@example.com` }
t('bahut lamba gate flag', checkContactHeader(buildContactHeaderItems(bahutLamba), bahutLamba)
  .issues.some((i) => i.type === 'contact_header_wraps'))

// --- Prompt wiring: variant + hierarchy + machine + contact rules ---
const builtVar = buildFullResumeRewritePrompt({
  canonicalResume: { summary: strongSummary, skills: ['SQL', 'Python'],
    experiences: [{ company: 'PwC', role: 'Data Analyst', dates: 'Aug 2025 - Present', bullets: bulletsVaried }] },
  targetRole: 'Data Analyst', summaryVariant: 'first-person',
  sectionOrderVariant: 'competencies-first' })
t('brief variant+hierarchy wired', builtVar.brief.summaryVoice.variant.applied === true
  && builtVar.brief.sectionOrder.variant === 'competencies-first'
  && builtVar.brief.machineTellOriginal !== undefined)
t('prompt mein teeno instruction', /VARIANT mode/.test(builtVar.messages[0].content)
  && /SECTION ORDER/.test(builtVar.messages[0].content)
  && /MACHINE TELL GATE/.test(builtVar.messages[0].content)
  && /summary > skills > experience/.test(builtVar.messages[0].content))
const builtDefault = buildFullResumeRewritePrompt({
  canonicalResume: { summary: strongSummary, skills: ['SQL'],
    experiences: [{ company: 'PwC', role: 'Data Analyst', dates: 'Aug 2025 - Present', bullets: bulletsVaried }] },
  targetRole: 'Data Analyst' })
t('prompt default proof-first + no-I', builtDefault.brief.sectionOrder.variant === 'proof-first'
  && builtDefault.brief.summaryVoice.voice === 'no-i')

// --- Docx dono order + contact header (JS renderer) ---
const docxResume = {
  candidate_name: 'Darshan Patel', target_role: 'ERP Supply Chain Consultant',
  headline: 'ERP Supply Chain Consultant | SAP | Open to Work',
  // contact ulta order mein diya hai jaanbujh kar
  contact: { portfolio: lamba.portfolio, github: lamba.github, linkedin: lamba.linkedin,
    email: lamba.email, phone: lamba.phone, location: lamba.location },
  summary: strongSummary,
  experiences: [{ role: 'ERP Consultant', company: 'Acme', duration: 'Jan 2020 - Present',
    bullets: humanBullets }],
  projects: [{ title: 'S&OP Dashboard', techStack: 'SQL, Power BI', bullets: ['Built S&OP dashboard for planners'] }],
  skills: [{ name: 'SQL', category: 'Data' }, { name: 'SAP', category: 'ERP' },
    { name: 'Power BI', category: 'Data' }],
  education: [{ school: 'State University', degree: 'MS Supply Chain', dates: '2018 - 2020' }],
  certifications: ['APICS CSCP'],
}
const docxText = async (opts) => {
  const built = await buildAtsTailoredDocx(structuredClone(docxResume), [], [], opts)
  const tmp = path.join(os.tmpdir(), `variant-test-${Date.now()}-${Math.random()}.docx`)
  fs.writeFileSync(tmp, built.buffer)
  const xml = execFileSync('python3', ['-c',
    'import zipfile,sys; print(zipfile.ZipFile(sys.argv[1]).read("word/document.xml").decode())', tmp],
    { encoding: 'utf8' })
  const rels = execFileSync('python3', ['-c',
    'import zipfile,sys; print(zipfile.ZipFile(sys.argv[1]).read("word/_rels/document.xml.rels").decode())', tmp],
    { encoding: 'utf8' })
  fs.unlinkSync(tmp)
  const text = xml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
  return { built, xml, rels, text }
}
const dflt = await docxText({})
t('docx default proof-first order', dflt.built.sectionOrderVariant === 'proof-first'
  && dflt.text.indexOf('WORK EXPERIENCE') < dflt.text.indexOf('TECHNICAL SKILLS')
  && dflt.text.indexOf('TECHNICAL SKILLS') < dflt.text.indexOf('EDUCATION'))
const comp = await docxText({ sectionOrderVariant: 'competencies-first' })
t('docx competencies summary ke turant baad', comp.built.sectionOrderVariant === 'competencies-first'
  && comp.text.indexOf('PROFESSIONAL SUMMARY') < comp.text.indexOf('CORE COMPETENCIES')
  && comp.text.indexOf('CORE COMPETENCIES') < comp.text.indexOf('WORK EXPERIENCE')
  && comp.text.indexOf('WORK EXPERIENCE') < comp.text.indexOf('PROJECTS'))
t('docx dono mein wall+cert barkaraar', /SQL/.test(comp.text) && /APICS CSCP/.test(comp.text)
  && /APICS CSCP/.test(dflt.text))
// Contact header docx mein: location pehle, mobile doosra, font chhota
const headText = dflt.text.slice(0, dflt.text.indexOf('PROFESSIONAL SUMMARY'))
t('docx contact fixed order', headText.indexOf('Greater Chicago') < headText.indexOf('+1 (555)')
  && headText.indexOf('+1 (555)') < headText.indexOf('darshan.patel.supplychain@example.com')
  && dflt.built.contactHeader.items.map((i) => i.kind).join(',')
    === 'location,phone,email,linkedin,github,portfolio')
t('docx contact font chhota ek line', dflt.built.contactHeader.font.shrunk
  && dflt.built.contactHeader.font.fitsOneLine
  && dflt.built.contactHeader.gate.ok)
t('docx link clickable rels mein', /linkedin\.com\/in\/darshan-patel/.test(dflt.rels)
  && /mailto:darshan\.patel\.supplychain@example\.com/.test(dflt.rels))

// --- Python renderer: wahi order/contact (fallback bhi pakka) ---
const pyRun = (resumeData) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'variant-py-'))
  const inPath = path.join(dir, 'in.json'); const outPath = path.join(dir, 'out.docx')
  fs.writeFileSync(inPath, JSON.stringify(resumeData))
  const out = execFileSync('python3',
    [path.resolve('services/pythonDocxGenerator.py'), inPath, outPath],
    { encoding: 'utf8', cwd: process.cwd() })
  const xml = execFileSync('python3', ['-c',
    'import zipfile,sys; print(zipfile.ZipFile(sys.argv[1]).read("word/document.xml").decode())', outPath],
    { encoding: 'utf8' })
  fs.rmSync(dir, { recursive: true, force: true })
  return { report: JSON.parse(out.trim().split('\n').pop().replace(/^RENDER_REPORT /, '')),
    text: xml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') }
}
const pyResume = { ...structuredClone(docxResume),
  experiences: docxResume.experiences.map((e) => ({ ...e, dates: e.duration })) }
const pyDefault = pyRun(pyResume)
t('python default proof-first', pyDefault.report.sectionOrderVariant === 'proof-first'
  && pyDefault.text.indexOf('WORK EXPERIENCE') < pyDefault.text.indexOf('TECHNICAL SKILLS'))
t('python contact fixed order', pyDefault.report.contactOrder.join(',')
  === 'location,phone,email,linkedin,github,portfolio'
  && pyDefault.report.contactGate.ok && pyDefault.report.contactOneLine)
t('python lamba header font chhota', pyDefault.report.contactFontSizePt < 9.5)
const pyComp = pyRun({ ...pyResume, sectionOrderVariant: 'competencies-first' })
t('python competencies-first', pyComp.report.sectionOrderVariant === 'competencies-first'
  && pyComp.text.indexOf('CORE COMPETENCIES') < pyComp.text.indexOf('WORK EXPERIENCE')
  && pyComp.text.indexOf('PROFESSIONAL SUMMARY') < pyComp.text.indexOf('CORE COMPETENCIES'))
const pyMissing = pyRun({ ...pyResume, contact: { email: 'a@b.com', location: 'Dallas, TX' } })
t('python missing contact skip', pyMissing.report.contactOrder.join(',') === 'location,email')

console.log(`variant-hierarchy-machine-contact tod-phod ${pass}/${total} = ${Math.round(100 * pass / total)}%`)
if (pass !== total) process.exit(1)
