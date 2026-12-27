// 27 Dec 2026 Claude v2 tod-phod: clickable link annotation 0% tha,
// heading orphan (Darshan Projects), job title stand out nahi.
// Score v2: Alekya 7, Darshan 7, Deepanjan 7, Haswanth 8, Sahil 7,
// Sanjana 6 — average 7.0 (toote layout wale 6.5 se upar).
import { renderCandidateResumePdf } from '../utils/renderCandidateResumePdf.js'
import { buildContactHeaderItems } from '../agents/resume/synthesis/contactHeader27Dec.js'

let pass = 0, total = 0
const t = (name, cond) => { total++; if (cond) pass++; else console.log('FAIL', name) }

// GitHub/portfolio display mein asal URL, sirf label nahi
const items = buildContactHeaderItems({
  location: 'Chicago, IL', phone: '+1 872-262-6228',
  email: 'deepanjanrane6@gmail.com', linkedin: 'linkedin.com/in/deepanjanrane',
  github: 'github.com/DeepanjanRane',
})
t('github display asal URL', items.find((i) => i.kind === 'github')?.display === 'github.com/DeepanjanRane')
t('github href asal URL', items.find((i) => i.kind === 'github')?.href === 'https://github.com/DeepanjanRane')
t('email mailto', items.find((i) => i.kind === 'email')?.href === 'mailto:deepanjanrane6@gmail.com')
t('order fixed', items.map((i) => i.kind).join(',') === 'location,phone,email,linkedin,github')
// Sirf label hai, URL nahi — item skip, invent nahi
const labelOnly = buildContactHeaderItems({ email: 'a@b.com', github: 'GitHub' })
t('label-only github skip', !labelOnly.some((i) => i.kind === 'github'))

const { buffer, audit } = await renderCandidateResumePdf({
  name: 'Test Candidate', headline: 'Data Analyst | Open to Work',
  contact: { location: 'Chicago, IL', phone: '+1 555-010-1234', email: 'test@example.com', linkedin: 'linkedin.com/in/test', github: 'github.com/testuser', portfolio: 'example.com/me' },
  summary: 'Healthcare data analyst working with claims data in SQL and Python every day, cutting manual reporting for operations teams.',
  roles: [{ title: 'Data Analyst', company: 'Acme Health', dates: 'Jan 2024 – Present', bullets: ['Analyze claims data in SQL, cutting manual reporting time by 30%.'] }],
  projects: [{ title: 'Claims Dashboard (Personal Project)', bullets: ['Built a Power BI dashboard tracking claim turnaround.'] }],
  skillsLines: [{ category: 'Tools', names: ['SQL', 'Python'] }],
  education: [{ degree: 'B.S.', school: 'State University', dates: '2018 – 2022' }],
  certifications: ['Snowflake Badge'],
})
const raw = buffer.toString('latin1')
const uris = [...raw.matchAll(/\/URI\s*\(([^)]*)\)/g)].map((m) => m[1])
t('annot mailto present', uris.includes('mailto:test@example.com'))
t('annot linkedin present', uris.includes('https://linkedin.com/in/test'))
t('annot github present', uris.includes('https://github.com/testuser'))
t('annot portfolio present', uris.includes('https://example.com/me'))
t('audit links = annots', audit.links === uris.length && audit.links === 4)
t('link rects alag-alag (overlap nahi)', new Set([...raw.matchAll(/\/Rect\s*\[([^\]]*)\]/g)].map((m) => m[1])).size >= 4)
t('pages sane', audit.pages >= 1 && audit.pages <= 2)

console.log(`link-heading tod-phod: ${pass}/${total} = ${Math.round((pass / total) * 100)}%`)
if (pass !== total) process.exit(1)
