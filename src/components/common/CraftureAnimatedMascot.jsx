import React, { forwardRef, useImperativeHandle, useRef, useState, useEffect, useMemo } from 'react'
import { motion } from 'framer-motion'
import gsap from 'gsap'
import { getMascotMedia, preloadMascotAssets } from '../../assets/mascot'

function detectIosOrSafariWebKit() {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || ''
  const isIosUa = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const isSafariUa = /^((?!chrome|android).)*safari/i.test(ua)
  return isIosUa || isSafariUa
}

/**
 * CraftureAnimatedMascot
 *
 * Studio-grade transparent animated Mascot component powered by WebM VP9 alpha clips
 * with transparent WebP poster fallback for iOS Safari, data-saver, reduced-motion,
 * or video playback errors.
 */
const CraftureAnimatedMascot = forwardRef(function CraftureAnimatedMascot(
  {
    pose = 'wave',
    className = '',
    imgClassName = '',
    style = {},
    showShadow = true,
    interactive = true,
    scaleOnHover = true,
    isCelebrating = false,
    onClick,
    onDoubleClick,
    onMouseEnter,
    onMouseLeave,
    alt = 'Crafture Executive Mascot',
    size,
  },
  forwardedRef
) {
  const containerRef = useRef(null)
  const videoRef = useRef(null)
  const [isInternalHovered, setIsInternalHovered] = useState(false)
  const [isNearViewport, setIsNearViewport] = useState(true)
  const [videoFailed, setVideoFailed] = useState(false)
  const [manualPlayRequested, setManualPlayRequested] = useState(false)

  useImperativeHandle(forwardedRef, () => containerRef.current)

  useEffect(() => {
    preloadMascotAssets()
  }, [])

  const media = useMemo(() => getMascotMedia(pose), [pose])

  // Reset video error state when pose changes
  useEffect(() => {
    setVideoFailed(false)
    setManualPlayRequested(false)
  }, [media.webm])

  const isIosOrSafari = useMemo(() => detectIosOrSafariWebKit(), [])
  const prefersReducedOrSaveData = useMemo(() => {
    if (typeof window === 'undefined') return false
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    const saveData = Boolean(navigator?.connection?.saveData)
    return Boolean(reduced || saveData)
  }, [])

  // IntersectionObserver: only load src & play when near viewport; pause when off-screen
  useEffect(() => {
    const el = containerRef.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsNearViewport(true)
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (!entry) return
        setIsNearViewport(entry.isIntersecting)
      },
      { rootMargin: '200px', threshold: 0 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const shouldUseVideo = !isIosOrSafari && !videoFailed && (!prefersReducedOrSaveData || manualPlayRequested)

  // Play / pause video cleanly based on viewport visibility
  useEffect(() => {
    const vid = videoRef.current
    if (!vid || !shouldUseVideo) return
    if (isNearViewport) {
      const playPromise = vid.play?.()
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {})
      }
    } else {
      vid.pause?.()
    }
  }, [isNearViewport, shouldUseVideo, media.webm])

  // Desktop 3D cursor tilt tracking (700px perspective)
  useEffect(() => {
    if (!interactive || !containerRef.current) return
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    if (prefersReduced) return

    const rotYTo = gsap.quickTo(containerRef.current, 'rotationY', { duration: 0.45, ease: 'power3.out' })
    const rotXTo = gsap.quickTo(containerRef.current, 'rotationX', { duration: 0.45, ease: 'power3.out' })
    const xTo = gsap.quickTo(containerRef.current, 'x', { duration: 0.45, ease: 'power3.out' })
    const yTo = gsap.quickTo(containerRef.current, 'y', { duration: 0.45, ease: 'power3.out' })

    gsap.set(containerRef.current, { transformPerspective: 700 })

    const handleMouseMove = (e) => {
      if (window.innerWidth < 640 || !containerRef.current || isCelebrating) return
      const rect = containerRef.current.getBoundingClientRect()
      const centerX = rect.left + rect.width / 2
      const centerY = rect.top + rect.height / 2
      const dx = (e.clientX - centerX) / (window.innerWidth / 2)
      const dy = (e.clientY - centerY) / (window.innerHeight / 2)
      const clampedX = Math.max(-1, Math.min(1, dx))
      const clampedY = Math.max(-1, Math.min(1, dy))

      rotYTo(clampedX * 10)
      rotXTo(-clampedY * 8)
      xTo(clampedX * 4)
      yTo(clampedY * 4)
    }

    window.addEventListener('mousemove', handleMouseMove, { passive: true })
    return () => window.removeEventListener('mousemove', handleMouseMove)
  }, [interactive, isCelebrating])

  const stageDimensions = size
    ? { width: size, height: size }
    : {}

  const handleContainerClick = (e) => {
    if (prefersReducedOrSaveData && !manualPlayRequested && !isIosOrSafari && !videoFailed) {
      setManualPlayRequested(true)
    }
    if (onClick) onClick(e)
  }

  return (
    <div
      ref={containerRef}
      onClick={handleContainerClick}
      onDoubleClick={onDoubleClick}
      onMouseEnter={(e) => {
        setIsInternalHovered(true)
        if (onMouseEnter) onMouseEnter(e)
      }}
      onMouseLeave={(e) => {
        setIsInternalHovered(false)
        if (onMouseLeave) onMouseLeave(e)
      }}
      style={{ ...stageDimensions, ...style }}
      className={`relative flex items-center justify-center bg-transparent select-none ${
        size ? '' : 'w-[112px] h-[112px] sm:w-[148px] sm:h-[148px]'
      } ${className}`}
    >
      {showShadow && (
        <div
          className="absolute bottom-1 sm:bottom-1.5 left-1/2 -translate-x-1/2 w-16 sm:w-24 h-2.5 sm:h-3.5 rounded-full pointer-events-none transition-all duration-300"
          style={{
            transform: `translateX(-50%) scale(${
              isCelebrating ? 0.65 : isInternalHovered ? 1.08 : 1
            })`,
            opacity: isCelebrating ? 0.15 : isInternalHovered ? 0.45 : 0.35,
            background:
              'radial-gradient(ellipse at center, rgba(15, 23, 42, 0.32) 0%, rgba(15, 23, 42, 0.12) 48%, transparent 72%)',
          }}
        />
      )}

      <motion.div
        className="relative w-full h-full flex items-center justify-center bg-transparent will-change-transform"
        animate={{
          scale: scaleOnHover && isInternalHovered && !isCelebrating ? 1.06 : 1,
        }}
        transition={{
          type: 'spring',
          stiffness: 400,
          damping: 25,
        }}
      >
        <AnimatePresence mode="wait">
          {shouldUseVideo ? (
            <motion.video
              ref={videoRef}
              key={media.webm}
              src={media.webm}
              poster={media.poster}
              autoPlay
              muted
              loop
              playsInline
              preload="metadata"
              aria-label={alt}
              onCanPlay={(e) => {
                if (isNearViewport) {
                  const p = e.currentTarget.play?.()
                  if (p && typeof p.catch === 'function') p.catch(() => {})
                }
              }}
              onError={() => setVideoFailed(true)}
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className={`w-full h-full object-contain bg-transparent select-none pointer-events-none ${imgClassName}`}
            />
          ) : (
            <motion.img
              key={media.poster}
              src={media.poster}
              alt={alt}
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className={`w-full h-full object-contain bg-transparent filter drop-shadow-sm select-none pointer-events-none ${imgClassName}`}
              loading="eager"
              decoding="async"
            />
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  )
})

export default CraftureAnimatedMascot
