// LinkedIn identity resolution (28 Dec live fix).
//
// Teaser bug: the locked report said "Blank / Unlinked" + "could not
// access" even though the unlocked report showed the verified profile
// (photo, name, headline, 72/100). Causes on the frontend:
//  - profileData picked ONE source with `||`, so an empty/redacted
//    `linkedin_json` stub shadowed a real `scrapedProfile`.
//  - isBlankProfile / couldNotAccess only looked at
//    dataAvailable/score on one agent shape, ignoring identity fields
//    the backend preserves in the teaser (photo/name/headline).
//
// This resolver merges EVERY plausible shape field-by-field (first
// non-empty wins), so whichever field names the backend preserves —
// photoUrl/profilePicture/avatar/image, name/fullName,
// headline/title, score — the teaser identity card can render.
// Blank / could-not-access is then only true when there is genuinely
// no identity, no score, no dataAvailable flag and no URL.

const asObject = (v) => {
  if (!v) return null
  if (typeof v === 'string') {
    try {
      const parsed = JSON.parse(v)
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
    } catch {
      return null
    }
  }
  return typeof v === 'object' && !Array.isArray(v) ? v : null
}

const PLACEHOLDER = /^(not specified|not_specified|n\/a|na|none|null|undefined|-)$/i
const str = (v) => (typeof v === 'string' && v.trim() && !PLACEHOLDER.test(v.trim()) ? v.trim() : '')

const firstStr = (sources, keys) => {
  for (const src of sources) {
    if (!src) continue
    for (const key of keys) {
      const v = str(src[key])
      if (v) return v
    }
  }
  return ''
}

const firstCount = (sources, keys) => {
  for (const src of sources) {
    if (!src) continue
    for (const key of keys) {
      const v = src[key]
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v
      if (typeof v === 'string' && v.trim() && /\d/.test(v)) return v.trim()
    }
  }
  return null
}

const scoreOf = (v) => {
  const n = typeof v === 'number' ? v
    : typeof v === 'string' && v.trim() !== '' ? Number(v)
    : NaN
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n) : null
}

export function resolveLinkedInIdentity(reportData, linkedinAgentProp) {
  const rd = asObject(reportData) || {}
  const agents = [
    asObject(linkedinAgentProp),
    asObject(rd.linkedin_agent),
    asObject(rd.linkedinAgent),
  ].filter(Boolean)
  const agent = agents[0] || null

  // Profile-shaped objects, richest first. Field-level merge below means
  // an empty stub in one slot never shadows real data in another.
  const profileSources = [
    asObject(rd.linkedin_json),
    ...agents.map((a) => asObject(a.scrapedProfile)),
    ...agents.map((a) => asObject(a.profile)),
    ...agents.map((a) => asObject(a.identity)),
    ...agents.map((a) => asObject(a.verifiedProfile)),
    asObject(rd.linkedin_profile),
    asObject(rd.linkedinProfile),
    asObject(rd.linkedin_identity),
    asObject(rd.user_answers?.linkedinData),
    asObject(rd.user_answers?.linkedin_data),
    // Agent-level identity fields (teaser may preserve them flat on the
    // agent). Report level is NOT a generic source: reportData.name /
    // .title are not LinkedIn identity and must not fake a verified card.
    ...agents,
  ].filter(Boolean)

  const name = firstStr(profileSources, ['fullName', 'name', 'displayName', 'candidateName'])
    || (() => {
      for (const src of profileSources) {
        const joined = [str(src.firstName), str(src.lastName)].filter(Boolean).join(' ')
        if (joined) return joined
      }
      return ''
    })()
    || str(rd.linkedin_name) || str(rd.linkedinName)
  const headline = firstStr(profileSources, ['headline', 'currentHeadline', 'title', 'currentTitle', 'occupation', 'profileHeadline', 'linkedinHeadline'])
    || str(rd.linkedin_headline) || str(rd.linkedinHeadline)
  const photoUrl = firstStr(profileSources, [
    'photoUrl', 'profilePicture', 'avatar', 'image', 'pictureUrl', 'profilePic',
    'profilePicHighQuality', 'displayPictureUrl', 'img', 'profileImage', 'photo',
    'picture', 'avatarUrl', 'imageUrl', 'profilePhoto', 'profilePhotoUrl',
  ]) || str(rd.linkedin_photo_url) || str(rd.linkedinPhotoUrl) || str(rd.linkedin_avatar)
  const url = firstStr(profileSources, ['url', 'linkedinUrl', 'profileUrl', 'linkedin_url'])
    || str(rd.user_answers?.linkedin)
    || str(rd.user_answers?.linkedinUrl)
    || str(rd.user_answers?.['linkedin-url'])
  const connections = firstCount(profileSources, ['connectionsCount', 'connections', 'connectionCount'])
  const followers = firstCount(profileSources, ['followersCount', 'followers', 'followerCount'])
  const location = (() => {
    for (const src of profileSources) {
      const loc = src.location
      if (str(loc)) return str(loc)
      if (loc && typeof loc === 'object') {
        const v = str(loc.name) || str(loc.text)
        if (v) return v
      }
    }
    return ''
  })()
  const about = firstStr(profileSources, ['about', 'summary'])
  const experiences = (() => {
    for (const src of profileSources) {
      const list = src.experiences || src.positions || src.experience
      if (Array.isArray(list) && list.length > 0) return list
    }
    return []
  })()
  const experiencesCount = (() => {
    for (const src of profileSources) {
      const n = src.experiencesCount ?? src.experienceCount ?? src.positionsCount
      if (typeof n === 'number' && Number.isFinite(n) && n >= 0) return n
    }
    return experiences.length > 0 ? experiences.length : null
  })()

  const rawScore = (() => {
    for (const a of agents) {
      const s = scoreOf(a.score) ?? scoreOf(a.linkedinScore) ?? scoreOf(a.profileScore)
        ?? scoreOf(asObject(a.dashboard)?.score)
      if (s != null) return s
    }
    return scoreOf(rd.linkedin_score) ?? scoreOf(rd.linkedinScore)
  })()

  const dataAvailable = agents.some((a) => a.dataAvailable === true)
    || profileSources.some((src) => src.teaserIdentityOnly === true)
  const inferredFromResume = agents.some((a) => a.inferredFromResume === true)
  const hasIdentity = Boolean(name || headline || photoUrl || connections)
  // Sprint 2 honesty rule: a numeric score alone is NOT proof of
  // verified LinkedIn access or identity. Require dataAvailable or real
  // scraped identity fields.
  const hasLinkedInData = dataAvailable || hasIdentity
  const score = hasLinkedInData ? rawScore : null
  const hasUrl = Boolean(url)
  const isBlankProfile = !hasLinkedInData && !hasUrl && !inferredFromResume
  const couldNotAccess = !hasLinkedInData

  // Merged profile object for the identity card + downstream readers
  // (headline/about). Only real values — no invented defaults.
  const profile = hasIdentity || url || about || experiences.length || experiencesCount != null
    ? {
        fullName: name,
        name,
        headline,
        photoUrl,
        pictureUrl: photoUrl,
        url,
        linkedinUrl: url,
        connections,
        connectionsCount: connections,
        followers,
        followersCount: followers,
        location,
        about,
        experiences,
        experiencesCount,
      }
    : null

  return {
    agent,
    profile,
    name,
    headline,
    photoUrl,
    url,
    connections,
    followers,
    experiencesCount,
    location,
    score,
    dataAvailable,
    inferredFromResume,
    hasIdentity,
    hasLinkedInData,
    hasUrl,
    isBlankProfile,
    couldNotAccess,
  }
}

export default resolveLinkedInIdentity
