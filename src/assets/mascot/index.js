// Canonical poster URLs backed by the real tracked assets in public/mascot/posters/.
// Eliminates the 14 missing local ./mascot_*.webp Vite import errors without adding
// any duplicate mascot system (animated webms live alongside in public/mascot/web/).
const mascotWave = '/mascot/posters/wave-hello.webp'
const mascotThinking = '/mascot/posters/thinking.webp'
const mascotReading = '/mascot/posters/thinking.webp'
const mascotLaptop = '/mascot/posters/laptop-working.webp'
const mascotChart = '/mascot/posters/chart-point.webp'
const mascotClipboard = '/mascot/posters/chart-point.webp'
const mascotRoadmap = '/mascot/posters/roadmap-point.webp'
const mascotThumbsup = '/mascot/posters/thumbsup.webp'
const mascotAngry = '/mascot/posters/angry.webp'
const mascotHappy = '/mascot/posters/happy-dance.webp'
const mascotSad = '/mascot/posters/facepalm.webp'
const mascotShocked = '/mascot/posters/shocked.webp'
const mascotIdle = '/mascot/posters/wave-hello.webp'
const mascotWorking = '/mascot/posters/laptop-working.webp'
const mascotTrophy = '/mascot/posters/trophy-lift.webp'
const mascotSiuuu = '/mascot/posters/ronaldo-suuu.webp'

export {
  mascotWave,
  mascotThinking,
  mascotReading,
  mascotLaptop,
  mascotChart,
  mascotClipboard,
  mascotRoadmap,
  mascotThumbsup,
  mascotAngry,
  mascotHappy,
  mascotSad,
  mascotShocked,
  mascotIdle,
  mascotWorking,
  mascotTrophy,
  mascotSiuuu,
}

export const MASCOT_POSES = {
  wave: mascotWave,
  thinking: mascotThinking,
  reading: mascotReading,
  laptop: mascotLaptop,
  chart: mascotChart,
  clipboard: mascotClipboard,
  roadmap: mascotRoadmap,
  thumbsup: mascotThumbsup,
  angry: mascotAngry,
  happy: mascotHappy,
  sad: mascotSad,
  shocked: mascotShocked,
  idle: mascotIdle,
  working: mascotWorking,
  trophy: mascotTrophy,
  siuuu: mascotSiuuu,
}

export const MASCOT_ASSETS = {
  ...MASCOT_POSES,

  // Semantic aliases for seamless backwards/forwards compatibility:
  welcome: mascotWave,
  guide: mascotWave,
  intro: mascotWave,
  linkedin: mascotWave,
  point: mascotWave,

  ask: mascotThinking,
  explore: mascotThinking,
  question: mascotThinking,
  quiz: mascotThinking,
  idea: mascotThinking,

  resume: mascotReading,
  ats: mascotReading,
  uploading: mascotReading,

  apply: mascotLaptop,
  tech: mascotLaptop,

  progress: mascotChart,
  healthscore: mascotChart,
  funnel: mascotChart,
  metrics: mascotChart,
  analytics: mascotChart,
  analyse: mascotChart,
  analysis: mascotChart,

  audit: mascotClipboard,
  checklist: mascotClipboard,
  notes: mascotClipboard,

  sprint: mascotRoadmap,
  journey: mascotRoadmap,
  milestones: mascotRoadmap,
  plan: mascotRoadmap,

  success: mascotThumbsup,
  celebrate: mascotTrophy,
  victory: mascotHappy,
  offer: mascotTrophy,
  siuuu: mascotSiuuu,

  error: mascotShocked,
  alert: mascotAngry,
  warning: mascotAngry,
  rejected: mascotShocked,
  low_score: mascotSad,
}

export function getMascotPose(poseName) {
  if (!poseName) return mascotWave
  const key = String(poseName).toLowerCase().replace(/[^a-z0-9_]/g, '')
  if (MASCOT_ASSETS[key]) return MASCOT_ASSETS[key]
  if (MASCOT_ASSETS[poseName]) return MASCOT_ASSETS[poseName]
  return mascotWave
}

let hasPreloaded = false
export function preloadMascotAssets() {
  if (typeof window === 'undefined' || hasPreloaded) return
  hasPreloaded = true
  const conn = navigator.connection
  if (conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || ''))) return
  const warm = () => {
    const uniqueUrls = Array.from(new Set(Object.values(MASCOT_ASSETS)))
    uniqueUrls.forEach((src) => {
      if (src && typeof src === 'string') {
        const img = new Image()
        img.src = src
      }
    })
  }
  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(warm, { timeout: 4000 })
  } else {
    window.setTimeout(warm, 1500)
  }
}

export default MASCOT_ASSETS
