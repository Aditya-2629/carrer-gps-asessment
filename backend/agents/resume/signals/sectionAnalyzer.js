/**
 * Section Structure Analyzer
 * Returns objective structural facts about resume sections: existence, item counts,
 * bullet counts, character counts, and contact data presence.
 * Does NOT classify or score section quality.
 */

const s72=(v)=>typeof v==='string'?v:'' // Round72 array text asal fake/crash nahi
export function analyzeSections(canonicalResume) {
  if (!canonicalResume || typeof canonicalResume !== 'object') {
    return {
      summary: { exists: false, characterCount: 0, wordCount: 0 },
      experience: { exists: false, items: 0, bullets: 0 },
      projects: { exists: false, items: 0, bullets: 0 },
      education: { exists: false, items: 0 },
      skills: { exists: false, items: 0 },
      certifications: { exists: false, items: 0 },
      achievements: { exists: false, items: 0 },
      languages: { exists: false, items: 0 },
      links: { exists: false, items: 0 },
      contact: { hasEmail: false, hasPhone: false, hasLocation: false },
    }
  }

  // 1. Summary
  const summaryText = s72(canonicalResume.summary) || s72(canonicalResume.summary?.text) || s72(canonicalResume.candidate?.summary) // Round72 array summary crash nahi
  const summaryClean = summaryText.trim()
  const summaryExists = summaryClean.length > 0
  const summaryWords = summaryExists ? summaryClean.split(/\s+/).filter(Boolean).length : 0

  // 2. Experience
  let expItems = 0
  let expBullets = 0
  const expList = Array.isArray(canonicalResume.experience) ? canonicalResume.experience : canonicalResume.experiences
  if (Array.isArray(expList)) {
    expItems = expList.length
    for (const exp of expList) {
      if (exp && Array.isArray(exp.bullets)) {
        expBullets += exp.bullets.filter(Boolean).length
      }
    }
  }

  // 3. Projects
  let projItems = 0
  let projBullets = 0
  if (Array.isArray(canonicalResume.projects)) {
    projItems = canonicalResume.projects.length
    for (const proj of canonicalResume.projects) {
      if (proj && Array.isArray(proj.bullets)) {
        projBullets += proj.bullets.filter(Boolean).length
      }
    }
  }

  // 4. Education
  const eduItems = Array.isArray(canonicalResume.education) ? canonicalResume.education.length : 0

  // 5. Skills
  let skillItems = 0
  if (Array.isArray(canonicalResume.skills)) {
    skillItems = canonicalResume.skills.filter((x)=>s72(x)||s72(x?.name)).length // Round72 nested array skill count fake nahi
  } else if (canonicalResume.skills?.items && Array.isArray(canonicalResume.skills.items)) {
    skillItems = canonicalResume.skills.items.filter((x)=>s72(x)||s72(x?.name)).length
  } else if (typeof canonicalResume.skills?.text === 'string') {
    skillItems = canonicalResume.skills.text.split(/[,|•▪]/).filter(Boolean).length
  }

  // 6. Certifications
  const certItems = Array.isArray(canonicalResume.certifications) ? canonicalResume.certifications.length : 0

  const achItems = Array.isArray(canonicalResume.achievements) ? canonicalResume.achievements.length : 0
  const langItems = Array.isArray(canonicalResume.languages) ? canonicalResume.languages.length : 0
  const linkItems = Array.isArray(canonicalResume.links) ? canonicalResume.links.length : 0

  // 7. Contact info
  const contact = canonicalResume.candidate?.contact || {}
  const hasEmail = Boolean(s72(contact.email) && s72(contact.email) !== 'N/A' && s72(contact.email).includes('@')) // Round72 array contact fake nahi
  const hasPhone = Boolean(s72(contact.phone) && s72(contact.phone) !== 'N/A' && /\d{3}/.test(s72(contact.phone)))
  const hasLocation = Boolean(s72(contact.location) && s72(contact.location) !== 'N/A' && s72(contact.location).length > 2)

  return {
    summary: {
      exists: summaryExists,
      characterCount: summaryClean.length,
      wordCount: summaryWords,
    },
    experience: {
      exists: expItems > 0,
      items: expItems,
      bullets: expBullets,
    },
    projects: {
      exists: projItems > 0,
      items: projItems,
      bullets: projBullets,
    },
    education: {
      exists: eduItems > 0,
      items: eduItems,
    },
    skills: {
      exists: skillItems > 0,
      items: skillItems,
    },
    certifications: {
      exists: certItems > 0,
      items: certItems,
    },
    achievements: { exists: achItems > 0, items: achItems },
    languages: { exists: langItems > 0, items: langItems },
    links: { exists: linkItems > 0, items: linkItems },
    contact: {
      hasEmail,
      hasPhone,
      hasLocation,
    },
  }
}

export default analyzeSections
