import { useEffect, useRef, useState } from 'react'

/**
 * Crafture mascot reaction videos (transparent alpha WebM, green fringe removed).
 * Performance-first: poster first, clip loads only near viewport, pauses
 * off-screen, tap-to-play on data-saver / 2G, poster-only for reduced-motion
 * and browsers without WebM alpha (iPhone Safari — no black box).
 * Clips are lazy-imported data-URI modules (connector cannot push binary);
 * each mood downloads only when its screen/section is near.
 */
export const POSE_TO_MOOD = {
  wave: 'wave',
  happy: 'happy',
  suuu: 'suuu',
  shocked: 'shocked',
  angry: 'angry',
  thinking: 'thinking',
  thumbsup: 'thumbsup',
  facepalm: 'facepalm',
  laptop: 'laptop',
  working: 'laptop',
  chart: 'chart',
  roadmap: 'roadmap',
  trophy: 'trophy',
  reading: 'thinking',
  clipboard: 'chart',
  sad: 'facepalm',
  idle: 'wave',
}

const FILES = {
  wave: 'wave-hello',
  happy: 'happy-dance',
  suuu: 'ronaldo-suuu',
  shocked: 'shocked',
  angry: 'angry',
  thinking: 'thinking',
  thumbsup: 'thumbsup',
  facepalm: 'facepalm',
  laptop: 'laptop-working',
  chart: 'chart-point',
  roadmap: 'roadmap-point',
  trophy: 'trophy-lift',
}

// Blazer colour correction (27 Dec): kuch clips mein blazer navy/black dikhta
// hai, kuch mein Crafture green. Navy wale moods par hue-shift se blazer
// green range mein aata hai; green walon par sirf halka lift taaki rang
// bigde nahi. Poster + video dono par same filter — kabhi mismatch nahi.
const NAVY_BLAZER_MOODS = new Set(['chart', 'facepalm', 'laptop', 'roadmap', 'thumbsup', 'trophy'])
const blazerFilter = (mood) =>
  NAVY_BLAZER_MOODS.has(mood)
    ? 'hue-rotate(-38deg) brightness(1.32) saturate(1.65)'
    : 'brightness(1.12) saturate(1.28)'

const LOADERS = {
  'wave-hello': () => import('./mascot-data/wave-hello'),
  'happy-dance': () => import('./mascot-data/happy-dance'),
  'ronaldo-suuu': () => import('./mascot-data/ronaldo-suuu'),
  shocked: () => import('./mascot-data/shocked'),
  angry: () => import('./mascot-data/angry'),
  thinking: () => import('./mascot-data/thinking'),
  thumbsup: () => import('./mascot-data/thumbsup'),
  facepalm: () => import('./mascot-data/facepalm'),
  'laptop-working': () => import('./mascot-data/laptop-working'),
  'chart-point': () => import('./mascot-data/chart-point'),
  'roadmap-point': () => import('./mascot-data/roadmap-point'),
  'trophy-lift': () => import('./mascot-data/trophy-lift'),
}

export default function MascotReaction({
  mood = 'wave',
  size = 160,
  label = 'Crafture mascot',
  eager = false,
  fallbackSrc = null,
  className = '',
  style,
}) {
  const file = FILES[mood] || FILES.wave
  const wrapRef = useRef(null)
  const videoRef = useRef(null)
  const [visible, setVisible] = useState(eager)
  const [tapToPlay, setTapToPlay] = useState(false)
  const [posterOnly, setPosterOnly] = useState(false)
  const [started, setStarted] = useState(false)
  const [asset, setAsset] = useState(null)
  // Poster and video must NEVER show together: the WebM is transparent, so a
  // poster left underneath shows through as a second overlapping mascot.
  // Poster shows only until the video actually plays (or if it fails /
  // poster-only Safari + reduced-motion path).
  const [videoPlaying, setVideoPlaying] = useState(false)
  const [videoFailed, setVideoFailed] = useState(false)

  useEffect(() => {
    setVideoPlaying(false)
    setVideoFailed(false)
  }, [file])
  const hasLoadedRef = useRef(false)

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const conn = navigator.connection
    const slow = conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || ''))
    const probe = document.createElement('video')
    const webmOk = probe.canPlayType('video/webm; codecs="vp9"') !== ''
    if (reduced || !webmOk) setPosterOnly(true)
    else if (slow && !eager) setTapToPlay(true)
  }, [eager])

  useEffect(() => {
    if (!wrapRef.current) return
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => setVisible(e.isIntersecting)),
      { rootMargin: '240px' }
    )
    io.observe(wrapRef.current)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!visible && !eager) return
    if (tapToPlay && !started && !posterOnly) return
    // Poster-only (reduced-motion / no WebM alpha) with a static fallback
    // poster: never download the 150-1085 KB clip chunk just for its poster.
    if (posterOnly && fallbackSrc) return
    let live = true
    let idleId = null
    let timerId = null
    const load = () => {
      LOADERS[file]()
        .then((m) => { if (live) { hasLoadedRef.current = true; setAsset(m) } })
        .catch(() => {})
    }
    // Bundle (25 Dec, round 2): an eager hero clip (landing wave, ~228 KB)
    // must not compete with first paint — the static poster shows instantly
    // and the clip streams in on the first idle slot (1.5s ceiling).
    // Scroll-into-view (non-eager) clips still load immediately.
    if (eager && !started && !hasLoadedRef.current && 'requestIdleCallback' in window) {
      idleId = window.requestIdleCallback(load, { timeout: 1500 })
    } else if (eager && !started && !hasLoadedRef.current) {
      timerId = window.setTimeout(load, 0)
    } else {
      load()
    }
    return () => {
      live = false
      if (idleId !== null && 'cancelIdleCallback' in window) window.cancelIdleCallback(idleId)
      if (timerId !== null) window.clearTimeout(timerId)
    }
  }, [visible, eager, tapToPlay, started, posterOnly, fallbackSrc, file])

  useEffect(() => {
    const v = videoRef.current
    if (!v || posterOnly || !asset) return
    if (visible && (!tapToPlay || started)) v.play().catch(() => {})
    else v.pause()
  }, [visible, tapToPlay, started, posterOnly, asset])

  const poster = asset ? asset.poster : fallbackSrc
  const showPoster = poster && (posterOnly || videoFailed || !videoPlaying)

  return (
    <span
      ref={wrapRef}
      className={className}
      style={{ display: 'inline-block', width: size, height: size, position: 'relative', ...style }}
      role="img"
      aria-label={label}
    >
      {showPoster && (
        <img
          src={poster}
          alt=""
          width={size}
          height={size}
          loading={eager ? 'eager' : 'lazy'}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', filter: blazerFilter(mood) }}
        />
      )}
      {!posterOnly && asset && (
        <video
          ref={videoRef}
          muted
          loop
          playsInline
          preload="none"
          src={asset.video}
          onPlaying={() => setVideoPlaying(true)}
          onError={() => { setVideoPlaying(false); setVideoFailed(true) }}
          aria-hidden="true"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', filter: blazerFilter(mood) }}
        />
      )}
      {tapToPlay && !started && !posterOnly && (
        <button
          type="button"
          onClick={() => setStarted(true)}
          aria-label={`Play ${label} animation`}
          style={{
            position: 'absolute', inset: 0, margin: 'auto', width: 44, height: 44,
            borderRadius: '50%', border: 'none', cursor: 'pointer',
            background: '#15803D', color: '#fff', fontSize: 18, lineHeight: 1,
          }}
        >
          ▶
        </button>
      )}
    </span>
  )
}

/** Score-band mood for report reveal. Real user score, not a sample claim. */
export function moodForScore(score) {
  if (score == null || Number.isNaN(score)) return 'wave'
  if (score < 40) return 'facepalm'
  if (score < 60) return 'thinking'
  if (score < 80) return 'chart'
  return 'trophy'
}
