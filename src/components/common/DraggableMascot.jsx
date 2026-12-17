import { useState, useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import CraftureAnimatedMascot from './CraftureAnimatedMascot'

const STORAGE_KEY = 'cgps_mascot_pos'

/**
 * DraggableMascot
 *
 * Reusable floating draggable wrapper around CraftureAnimatedMascot.
 * Persists { x, y } offset in localStorage ('cgps_mascot_pos') shared with
 * CraftureLivingCopilot, clamps to viewport bounds, and prevents click events
 * when dragged > 5px.
 */
export default function DraggableMascot({
  pose = 'wave',
  size = 140,
  onClick,
  className = '',
  alt = 'Crafture Executive Mascot',
}) {
  const [mascotPos, setMascotPos] = useState(() => {
    if (typeof window === 'undefined') return { x: 0, y: 0 }
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved) {
        const parsed = JSON.parse(saved)
        if (typeof parsed?.x === 'number' && typeof parsed?.y === 'number') {
          return parsed
        }
      }
    } catch (_e) {}
    return { x: 0, y: 0 }
  })

  const [dragConstraints, setDragConstraints] = useState({ top: -500, bottom: 10, left: -800, right: 10 })
  const isDraggingRef = useRef(false)
  const dragDistanceRef = useRef(0)

  useEffect(() => {
    const updateConstraints = () => {
      if (typeof window === 'undefined') return
      const w = window.innerWidth || 360
      const h = window.innerHeight || 640
      const mascotW = size + 16
      const mascotH = size + 16
      const bottomOffset = 72
      const rightOffset = 24

      setDragConstraints({
        top: Math.min(-40, -(h - bottomOffset - mascotH)),
        bottom: 10,
        left: Math.min(-40, -(w - rightOffset - mascotW)),
        right: 10,
      })
    }

    updateConstraints()
    window.addEventListener('resize', updateConstraints)
    return () => window.removeEventListener('resize', updateConstraints)
  }, [size])

  const handleClick = (e) => {
    if (isDraggingRef.current || dragDistanceRef.current > 5) return
    if (onClick) onClick(e)
  }

  return (
    <div
      className={`fixed bottom-[72px] right-6 z-40 pointer-events-none select-none hidden sm:flex flex-col items-end bg-transparent ${className}`}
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
            localStorage.setItem(STORAGE_KEY, JSON.stringify(clamped))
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
          size={size}
          showShadow={false}
          interactive={false}
          alt={alt}
          className="bg-transparent"
        />
      </motion.div>
    </div>
  )
}
