const CLIP_MEDIA = {
  'wave-hello': { webm: '/mascot/web/wave-hello-transparent.webm', poster: '/mascot/posters/wave-hello.webp' },
  thinking: { webm: '/mascot/web/thinking-transparent.webm', poster: '/mascot/posters/thinking.webp' },
  'laptop-working': { webm: '/mascot/web/laptop-working-transparent.webm', poster: '/mascot/posters/laptop-working.webp' },
  'chart-point': { webm: '/mascot/web/chart-point-transparent.webm', poster: '/mascot/posters/chart-point.webp' },
  'roadmap-point': { webm: '/mascot/web/roadmap-point-transparent.webm', poster: '/mascot/posters/roadmap-point.webp' },
  thumbsup: { webm: '/mascot/web/thumbsup-transparent.webm', poster: '/mascot/posters/thumbsup.webp' },
  shocked: { webm: '/mascot/web/shocked-transparent.webm', poster: '/mascot/posters/shocked.webp' },
  facepalm: { webm: '/mascot/web/facepalm-transparent.webm', poster: '/mascot/posters/facepalm.webp' },
  angry: { webm: '/mascot/web/angry-transparent.webm', poster: '/mascot/posters/angry.webp' },
  'happy-dance': { webm: '/mascot/web/happy-dance-transparent.webm', poster: '/mascot/posters/happy-dance.webp' },
  'trophy-lift': { webm: '/mascot/web/trophy-lift-transparent.webm', poster: '/mascot/posters/trophy-lift.webp' },
  'ronaldo-suuu': { webm: '/mascot/web/ronaldo-suuu-transparent.webm', poster: '/mascot/posters/ronaldo-suuu.webp' },
}

export const MASCOT_REACTIONS = {
  ...CLIP_MEDIA,

  // wave-hello aliases
  wave: CLIP_MEDIA['wave-hello'],
  welcome: CLIP_MEDIA['wave-hello'],
  guide: CLIP_MEDIA['wave-hello'],
  intro: CLIP_MEDIA['wave-hello'],
  linkedin: CLIP_MEDIA['wave-hello'],
  point: CLIP_MEDIA['wave-hello'],

  // thinking aliases
  ask: CLIP_MEDIA.thinking,
  explore: CLIP_MEDIA.thinking,
  question: CLIP_MEDIA.thinking,
  quiz: CLIP_MEDIA.thinking,
  idea: CLIP_MEDIA.thinking,

  // laptop-working aliases
  laptop: CLIP_MEDIA['laptop-working'],
  working: CLIP_MEDIA['laptop-working'],
  reading: CLIP_MEDIA['laptop-working'],
  resume: CLIP_MEDIA['laptop-working'],
  ats: CLIP_MEDIA['laptop-working'],
  uploading: CLIP_MEDIA['laptop-working'],
  clipboard: CLIP_MEDIA['laptop-working'],
  audit: CLIP_MEDIA['laptop-working'],
  checklist: CLIP_MEDIA['laptop-working'],
  notes: CLIP_MEDIA['laptop-working'],
  idle: CLIP_MEDIA['laptop-working'],
  apply: CLIP_MEDIA['laptop-working'],
  tech: CLIP_MEDIA['laptop-working'],

  // chart-point aliases
  chart: CLIP_MEDIA['chart-point'],
  progress: CLIP_MEDIA['chart-point'],
  healthscore: CLIP_MEDIA['chart-point'],
  funnel: CLIP_MEDIA['chart-point'],
  metrics: CLIP_MEDIA['chart-point'],
  analytics: CLIP_MEDIA['chart-point'],
  analyse: CLIP_MEDIA['chart-point'],
  analysis: CLIP_MEDIA['chart-point'],

  // roadmap-point aliases
  roadmap: CLIP_MEDIA['roadmap-point'],
  sprint: CLIP_MEDIA['roadmap-point'],
  journey: CLIP_MEDIA['roadmap-point'],
  milestones: CLIP_MEDIA['roadmap-point'],
  plan: CLIP_MEDIA['roadmap-point'],

  // thumbsup aliases
  success: CLIP_MEDIA.thumbsup,

  // shocked aliases
  error: CLIP_MEDIA.shocked,
  rejected: CLIP_MEDIA.shocked,

  // facepalm aliases
  sad: CLIP_MEDIA.facepalm,
  low_score: CLIP_MEDIA.facepalm,

  // angry aliases
  alert: CLIP_MEDIA.angry,
  warning: CLIP_MEDIA.angry,

  // happy-dance aliases
  happy: CLIP_MEDIA['happy-dance'],
  celebrate: CLIP_MEDIA['happy-dance'],

  // trophy-lift aliases
  trophy: CLIP_MEDIA['trophy-lift'],
  offer: CLIP_MEDIA['trophy-lift'],
  victory: CLIP_MEDIA['trophy-lift'],

  // ronaldo-suuu aliases
  siuuu: CLIP_MEDIA['ronaldo-suuu'],
}

export const MASCOT_POSES = Object.fromEntries(
  Object.entries(MASCOT_REACTIONS).map(([k, v]) => [k, v.poster])
)

export const MASCOT_ASSETS = MASCOT_POSES

export function getMascotMedia(poseName) {
  if (!poseName) return CLIP_MEDIA['wave-hello']
  const raw = String(poseName).trim()
  if (MASCOT_REACTIONS[raw]) return MASCOT_REACTIONS[raw]
  const key = raw.toLowerCase().replace(/[^a-z0-9_]/g, '')
  if (MASCOT_REACTIONS[key]) return MASCOT_REACTIONS[key]
  const hyphenKey = raw.toLowerCase().replace(/[^a-z0-9-]/g, '')
  if (MASCOT_REACTIONS[hyphenKey]) return MASCOT_REACTIONS[hyphenKey]
  return CLIP_MEDIA['wave-hello']
}

export function getMascotPose(poseName) {
  return getMascotMedia(poseName).poster
}

export function moodForScore(score) {
  if (score == null || Number.isNaN(score)) return 'wave'
  if (score < 40) return 'facepalm'
  if (score < 60) return 'thinking'
  if (score < 80) return 'chart'
  return 'trophy'
}

let hasPreloaded = false
export function preloadMascotAssets() {
  if (typeof window === 'undefined' || hasPreloaded) return
  hasPreloaded = true
  // Lightweight preload: only cache poster WebPs (never 3.7MB of .webm videos up front)
  const uniquePosters = Array.from(new Set(Object.values(CLIP_MEDIA).map((m) => m.poster)))
  uniquePosters.forEach((src) => {
    if (src && typeof src === 'string') {
      const img = new Image()
      img.src = src
    }
  })
}
