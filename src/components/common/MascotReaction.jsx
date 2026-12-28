import { useEffect, useRef, useState } from 'react'

/**
 * Crafture mascot reaction videos (transparent alpha WebM, green fringe removed).
 * Performance-first: poster first, clip loads only near viewport, pauses
 * off-screen, tap-to-play on data-saver / 2G, poster-only for reduced-motion
 * and browsers without WebM alpha (iPhone Safari — no black box).
 * Clips are lazy-imported data-URI modules (connector cannot push binary);
 * each mood downloads only when its screen/section is near.
 *
 * iPhone black box (28 Dec): modern iOS Safari now answers canPlayType
 * 'video/webm; codecs="vp9"' with a non-empty string (VP9 playback exists),
 * but WebKit still does not composite the WebM alpha channel — the
 * transparent area renders as a solid black box and the poster is hidden
 * once the video plays. canPlayType alone is therefore NOT proof of alpha
 * support. Apple WebKit (every iOS browser + macOS Safari) always takes
 * the poster path: the fallback pose is an animated transparent WebP, so
 * the mascot still moves on iPhone, just without the black box. A runtime
 * corner-pixel check on the first playing frame is the safety net for any
 * other browser that claims VP9 but drops alpha.
 */
export function webmAlphaSupported() {
  if (typeof document === 'undefined' || typeof navigator === 'undefined') return false
  const probe = document.createElement('video')
  if (probe.canPlayType('video/webm; codecs="vp9"') === '') return false
  const ua = navigator.userAgent || ''
  // iPhone/iPad/iPod (any browser there is WebKit) + iPadOS desktop-UA.
  const isIOS =
    /iP(hone|ad|od)/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  // macOS Safari (and every iOS browser) reports an Apple vendor;
  // Chrome/Edge report Google, Firefox reports empty — both composite
  // WebM alpha correctly and keep the video.
  const isAppleWebKit = (navigator.vendor || '').startsWith('Apple')
  return !isIOS && !isAppleWebKit
}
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

// Blazer colour (27 Dec): in the frames of the 6 clips with a navy/black blazer
// (chart, facepalm, laptop, roadmap, thumbsup, trophy), Crafture green is baked
// in with a selective recolor — a CSS hue filter was not enough (the blazer stayed
// dark, the prop colours got spoiled). Now only a light lift on everything, the
// same on poster + video — never a mismatch.
const blazerFilter = () => 'brightness(1.08) saturate(1.18)'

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
    alphaCheckedRef.current = false
  }, [file])
  const hasLoadedRef = useRef(false)
  const alphaCheckedRef = useRef(false)

  // Safety net: if a browser plays the VP9 clip but drops its alpha, the
  // transparent corners arrive as opaque black. The mascot never touches
  // the frame corners (verified on every clip/poster), so four opaque
  // near-black corners = black box — fall back to the transparent poster.
  const checkVideoAlpha = () => {
    const v = videoRef.current
    if (!v || alphaCheckedRef.current || v.videoWidth === 0) return
    alphaCheckedRef.current = true
    try {
      const canvas = document.createElement('canvas')
      canvas.width = 48
      canvas.height = 48
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) return
      ctx.drawImage(v, 0, 0, 48, 48)
      const corners = [[1, 1], [46, 1], [1, 46], [46, 46]]
      const blackBox = corners.every(([x, y]) => {
        const d = ctx.getImageData(x, y, 1, 1).data
        return d[3] === 255 && d[0] < 16 && d[1] < 16 && d[2] < 16
      })
      if (blackBox) {
        setVideoPlaying(false)
        setVideoFailed(true)
      }
    } catch {
      // Canvas read blocked — keep the video rather than guess.
    }
  }

  const scheduleAlphaCheck = () => {
    const v = videoRef.current
    if (!v || alphaCheckedRef.current) return
    if ('requestVideoFrameCallback' in v) v.requestVideoFrameCallback(() => checkVideoAlpha())
    else window.setTimeout(checkVideoAlpha, 150)
  }

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const conn = navigator.connection
    const slow = conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || ''))
    if (reduced || !webmAlphaSupported()) setPosterOnly(true)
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
          onPlaying={() => { setVideoPlaying(true); scheduleAlphaCheck() }}
          onError={() => { setVideoPlaying(false); setVideoFailed(true) }}
          aria-hidden="true"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', background: 'transparent', filter: blazerFilter(mood) }}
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
