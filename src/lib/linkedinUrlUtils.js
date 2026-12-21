/**
 * Shared LinkedIn URL Normalizer
 * Normalizes full URLs, bare URLs without protocol, PDF /URI annotations,
 * and handles trailing punctuation or quotes.
 */
export function normalizeLinkedInUrl(raw) {
  if (!raw || typeof raw !== 'string') return ''
  const trimmed = raw.trim()

  // 1. Direct match for linkedin.com/in/<username>
  const match = trimmed.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/([a-zA-Z0-9_%-]+)\/?/i)
  if (match && match[1]) {
    const username = match[1].replace(/[.,;)>\]"']+$/, '').trim()
    if (username) {
      return `https://www.linkedin.com/in/${username}`
    }
  }

  // 2. Direct match for bare in/<username> or /in/<username>
  const bareInMatch = trimmed.match(/(?:^|[\s/])in\/([a-zA-Z0-9_%-]+)\/?/i)
  if (bareInMatch && bareInMatch[1]) {
    const username = bareInMatch[1].replace(/[.,;)>\]"']+$/, '').trim()
    if (username) {
      return `https://www.linkedin.com/in/${username}`
    }
  }

  return ''
}

export function getLinkedinSlug(raw) {
  const normalized = normalizeLinkedInUrl(raw)
  if (!normalized) return ''
  const match = normalized.match(/linkedin\.com\/in\/([^/?#]+)/i)
  if (!match || !match[1]) return ''
  try {
    return decodeURIComponent(match[1]).toLowerCase().replace(/\/+$/, '').trim()
  } catch {
    return match[1].toLowerCase().replace(/\/+$/, '').trim()
  }
}

export function isLinkedinProfileMatchingUrl(profile, expectedUrl) {
  if (!profile || typeof profile !== 'object') return false
  const expectedSlug = getLinkedinSlug(expectedUrl)
  if (!expectedSlug) return false
  const profileUrl = profile.url || profile.profileUrl || profile.linkedinUrl || ''
  const profileSlug =
    getLinkedinSlug(profileUrl) ||
    String(profile.publicIdentifier || '').toLowerCase().trim()
  if (!profileSlug) return false
  return profileSlug === expectedSlug
}

export function getResumeFileKey(file) {
  if (!file || typeof file !== 'object') return ''
  const name = String(file.name || '').trim()
  const size = Number(file.size)
  if (!name || !Number.isFinite(size) || size <= 0) return ''
  const lastModified = Number.isFinite(Number(file.lastModified)) ? Number(file.lastModified) : 0
  return `${name}:${size}:${lastModified}`
}

export function clearCachedLinkedinScrape() {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem('craftureLinkedinScrape')
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('craftureLinkedinScrape')
    }
    if (typeof window !== 'undefined') {
      window.__linkedinScrapeInProgress = null
      window.__linkedinScrapePromise = null
    }
  } catch (_e) {}
}

export function writeCachedLinkedinScrape(submittedUrl, profile) {
  const normalizedUrl = normalizeLinkedInUrl(submittedUrl)
  const expectedSlug = getLinkedinSlug(normalizedUrl)
  if (!normalizedUrl || !expectedSlug || !isLinkedinProfileMatchingUrl(profile, normalizedUrl)) {
    clearCachedLinkedinScrape()
    return false
  }
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(
        'craftureLinkedinScrape',
        JSON.stringify({
          linkedinUrl: normalizedUrl,
          slug: expectedSlug,
          profile: {
            ...profile,
            url: profile.url || profile.profileUrl || profile.linkedinUrl || normalizedUrl,
          },
          cachedAt: Date.now(),
        })
      )
    }
    return true
  } catch (_e) {
    return false
  }
}

export function readCachedLinkedinScrape(expectedUrl) {
  const normalizedUrl = normalizeLinkedInUrl(expectedUrl)
  const expectedSlug = getLinkedinSlug(normalizedUrl)
  if (!normalizedUrl || !expectedSlug) {
    clearCachedLinkedinScrape()
    return null
  }
  if (typeof sessionStorage === 'undefined') return null
  try {
    const raw = sessionStorage.getItem('craftureLinkedinScrape')
    if (!raw) return null
    const parsed = JSON.parse(raw)
    // Require exact envelope with normalized linkedinUrl AND matching profile slug
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !parsed.linkedinUrl ||
      !parsed.profile ||
      normalizeLinkedInUrl(parsed.linkedinUrl).toLowerCase() !== normalizedUrl.toLowerCase() ||
      (parsed.slug && parsed.slug !== expectedSlug) ||
      !isLinkedinProfileMatchingUrl(parsed.profile, normalizedUrl)
    ) {
      clearCachedLinkedinScrape()
      return null
    }
    return parsed.profile
  } catch (_e) {
    clearCachedLinkedinScrape()
    return null
  }
}

export function clearCachedResumeReport() {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem('craftureResumeReport')
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('craftureResumeReport')
    }
  } catch (_e) {}
}

export function writeCachedResumeReport(file, payload) {
  const fileKey = getResumeFileKey(file)
  if (!fileKey || !payload || typeof payload !== 'object') {
    clearCachedResumeReport()
    return false
  }
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(
        'craftureResumeReport',
        JSON.stringify({
          ...payload,
          meta: {
            ...(payload.meta || {}),
            fileKey,
            filename: file.name,
            size: file.size,
            lastModified: Number.isFinite(Number(file.lastModified)) ? Number(file.lastModified) : 0,
            analyzedAt: payload.meta?.analyzedAt || new Date().toISOString(),
          },
        })
      )
    }
    return true
  } catch (_e) {
    return false
  }
}

export function readCachedResumeReport(currentFile) {
  const expectedFileKey = getResumeFileKey(currentFile)
  if (!expectedFileKey) {
    clearCachedResumeReport()
    return null
  }
  if (typeof sessionStorage === 'undefined') return null
  try {
    const raw = sessionStorage.getItem('craftureResumeReport')
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || parsed.meta?.fileKey !== expectedFileKey) {
      clearCachedResumeReport()
      return null
    }
    return parsed
  } catch (_e) {
    clearCachedResumeReport()
    return null
  }
}

export default {
  normalizeLinkedInUrl,
  getLinkedinSlug,
  isLinkedinProfileMatchingUrl,
  getResumeFileKey,
  clearCachedLinkedinScrape,
  writeCachedLinkedinScrape,
  readCachedLinkedinScrape,
  clearCachedResumeReport,
  writeCachedResumeReport,
  readCachedResumeReport,
}
