import { useState, useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import CraftureAnimatedMascot from './CraftureAnimatedMascot'

const STORAGE_KEY = 'cgps_mascot_pos'

function getViewportConstraints(isMobile, sizePx) {
  if (typeof window === 'undefined') {
    return { top: -400, bottom: 10, left: -600, right: 10 }
  }
  const w = window.innerWidth || 360
  const h = window.innerHeight || 640
  const box = sizePx + 8

  if (isMobile) {
    // Anchored at bottom: 14px, left: 12px
    return {
      top: Math.min(-20, -(h - 14 - box)),
      bottom: 8,
      left: -8,
      right: Math.max(20, w - 12 - box),
    }
  }

  // Desktop anchored at bottom: 76px, right: 24px
  return {
    top: Math.min(-40, -(h - 76 - box)),
    bottom: 10,
    left: Math.min(-40, -(w - 24 - box)),
    right: 10,
  }
}

/**
 * DraggableMascot
 *
 * Reusable floating draggable wrapper around CraftureAnimatedMascot.
 * - Mobile (< 640px): bottom: 14px, left: 12px, size: 76px
 * - Desktop (>= 640px): bottom: 76px, right: 24px, size: 140px
 * Persists { x, y, mode } in localStorage ('cgps_mascot_pos'), clamps on
 * drag/resize/orientationchange, and prevents click when dragged > 5px.
 */
export default function DraggableMascot({
  pose = 'wave',
  size = 140,
  mobileSize = 76,
  onClick,
  className = '',
  alt = 'Crafture Executive Mascot',
}) {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  )
  const activeSize = isMobile ? mobileSize : size

  const [dragConstraints, setDragConstraints] = useState(() =>
    getViewportConstraints(isMobile, activeSize)
  )

  const [mascotPos, setMascotPos] = useState(() => {
    if (typeof window === 'undefined') return { x: 0, y: 0 }
    const mobile = window.innerWidth < 640
    const bounds = getViewportConstraints(mobile, mobile ? mobileSize : size)
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved) {
        const parsed = JSON.parse(saved)
        if (typeof parsed?.x === 'number' && typeof parsed?.y === 'number') {
          const modeMatches = !parsed.mode || parsed.mode === (mobile ? 'mobile' : 'desktop')
          const inBounds =
            parsed.x >= bounds.left &&
            parsed.x <= bounds.right &&
            parsed.y >= bounds.top &&
            parsed.y <= bounds.bottom
          if (modeMatches && inBounds) {
            return { x: parsed.x, y: parsed.y }
          }
        }
      }
    } catch (_e) {}
    return { x: 0, y: 0 }
  })

  const isDraggingRef = useRef(false)
  const dragDistanceRef = useRef(0)

  useEffect(() => {
    const syncViewport = () => {
      if (typeof window === 'undefined') return
      const mobile = window.innerWidth < 640
      const sz = mobile ? mobileSize : size
      const bounds = getViewportConstraints(mobile, sz)
      setIsMobile(mobile)
      setDragConstraints(bounds)
      setMascotPos((prev) => {
        const outOfBounds =
          prev.x < bounds.left ||
          prev.x > bounds.right ||
          prev.y < bounds.top ||
          prev.y > bounds.bottom
        if (outOfBounds) {
          return {
            x: Math.max(bounds.left, Math.min(bounds.right, prev.x)),
            y: Math.max(bounds.top, Math.min(bounds.bottom, prev.y)),
          }
        }
        return prev
      })
    }

    syncViewport()
    window.addEventListener('resize', syncViewport)
    window.addEventListener('orientationchange', syncViewport)
    return () => {
      window.removeEventListener('resize', syncViewport)
      window.removeEventListener('orientationchange', syncViewport)
    }
  }, [size, mobileSize])

  const handleClick = (e) => {
    if (isDraggingRef.current || dragDistanceRef.current > 5) return
    if (onClick) onClick(e)
  }

  return (
    <div
      className={`fixed bottom-[14px] left-3 right-auto sm:bottom-[76px] sm:right-6 sm:left-auto z-40 pointer-events-none select-none flex flex-col items-start sm:items-end bg-transparent ${className}`}
    >
      <motion.div
        drag
        dragMomentum={false}
        dragElastic={0.08}
        dragConstraints={dragConstraints}
        whileDrag={{ scale: 1.06 }}
        onDragStart={() => {
          isDraggingRef.current = true
          dragDistanceRef.current = 0
        }}
        onDrag={(_e, info) => {
          dragDistanceRef.current = Math.hypot(info.offset.x, info.offset.y)
        }}
        onDragEnd={(_e, info) => {
          dragDistanceRef.current = Math.hypot(info.offset.x, info.offset.y)
          const newX = (mascotPos?.x || 0) + info.offset.x
          const newY = (mascotPos?.y || 0) + info.offset.y
          const clamped = {
            x: Math.max(dragConstraints.left, Math.min(dragConstraints.right, newX)),
            y: Math.max(dragConstraints.top, Math.min(dragConstraints.bottom, newY)),
          }
          setMascotPos(clamped)
          try {
            localStorage.setItem(
              STORAGE_KEY,
              JSON.stringify({ ...clamped, mode: isMobile ? 'mobile' : 'desktop' })
            )
          } catch (_e) {}
          setTimeout(() => {
            isDraggingRef.current = false
            dragDistanceRef.current = 0
          }, 120)
        }}
        animate={{ x: mascotPos?.x || 0, y: mascotPos?.y || 0 }}
        onClick={handleClick}
        className="pointer-events-auto cursor-grab active:cursor-grabbing touch-none bg-transparent"
      >
        <CraftureAnimatedMascot
          pose={pose}
          size={activeSize}
          showShadow={false}
          interactive={false}
          alt={alt}
          className="bg-transparent"
        />
      </motion.div>
    </div>
  )
}
