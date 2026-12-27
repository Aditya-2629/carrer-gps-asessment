import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Check } from '@phosphor-icons/react'

export default function CheckboxGroup({ value = [], onChange, error, step }) {
  const [showOther, setShowOther] = useState(false)
  const [otherText, setOtherText] = useState('')

  const selected = Array.isArray(value) ? value : []

  const norm = (o) => (typeof o === 'string' ? { label: o, value: o } : o)
  const mainOptions = (step.hasOther
    ? step.options.filter((o) => norm(o).value !== 'Other')
    : step.options).map(norm)

  const toggleOption = (option) => {
    const exclusive = step.exclusiveValues || []
    if (selected.includes(option)) {
      onChange(selected.filter((s) => s !== option))
    } else if (exclusive.includes(option)) {
      onChange([option])
    } else {
      onChange([...selected.filter((s) => !exclusive.includes(s)), option])
    }
  }

  const handleOtherToggle = () => {
    setShowOther((prev) => !prev)
    if (showOther) {
      setOtherText('')
      onChange(selected.filter((s) => s !== otherText && s !== 'Other' && !s.startsWith('Other:')))
    }
  }

  const handleOtherText = (e) => {
    const text = e.target.value
    setOtherText(text)
    const withoutOther = selected.filter((s) => !s.startsWith('Other:'))
    if (text) {
      onChange([...withoutOther, `Other: ${text}`])
    } else {
      onChange(withoutOther)
    }
  }

  // Creative Interactivity: Number Key Shortcuts (1, 2, 3...)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return
      const num = parseInt(e.key, 10)
      if (!isNaN(num) && num >= 1 && num <= mainOptions.length) {
        e.preventDefault()
        toggleOption(mainOptions[num - 1].value)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [mainOptions, selected])

  const isScrollable = step.options.length > 6

  const content = (
    <div className="flex flex-col gap-2.5" role="group" aria-label={step.label}>
      {mainOptions.map(({ label, value: option }, idx) => {
        const isSelected = selected.includes(option)
        const icon = step.optionIcons?.[option]
        return (
          <motion.button
            key={option}
            id={`checkbox-${step.name}-${option.slice(0, 20).replace(/\s+/g, '-')}`}
            type="button"
            role="checkbox"
            aria-checked={isSelected}
            onClick={() => toggleOption(option)}
            whileTap={{ scale: 0.97 }}
            whileHover={{ scale: 1.01 }}
            transition={{ type: 'spring', stiffness: 450, damping: 25 }}
            className={`checkbox-option group ${isSelected ? 'selected' : ''}`}
          >
            <div className="flex items-center gap-3 w-full">
              <div className="checkbox-box shrink-0" aria-hidden="true">
                <AnimatePresence>
                  {isSelected && (
                    <motion.div
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      exit={{ scale: 0 }}
                      transition={{ type: 'spring', stiffness: 500, damping: 25 }}
                      style={{ color: '#FFFFFF' }}
                    >
                      <Check size={12} weight="bold" />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
              {icon && (
                <span className="text-xl sm:text-2xl select-none shrink-0" aria-hidden="true">
                  {icon}
                </span>
              )}
              <span
                className="text-sm sm:text-base leading-snug text-left font-semibold text-[var(--text-primary)] flex-1"
              >
                {label}
              </span>
              {idx < 9 && (
                <span className="key-hint" aria-hidden="true">
                  {idx + 1}
                </span>
              )}
            </div>
          </motion.button>
        )
      })}

      {/* Other toggle */}
      {step.hasOther && (
        <motion.button
          key="Other"
          id={`checkbox-${step.name}-Other`}
          type="button"
          role="checkbox"
          aria-checked={showOther}
          onClick={handleOtherToggle}
          whileTap={{ scale: 0.97 }}
          whileHover={{ scale: 1.01 }}
          transition={{ type: 'spring', stiffness: 450, damping: 25 }}
          className={`checkbox-option ${showOther ? 'selected' : ''}`}
        >
          <div className="flex items-center gap-3 w-full">
            <div className="checkbox-box shrink-0" aria-hidden="true">
              <AnimatePresence>
                {showOther && (
                  <motion.div
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    exit={{ scale: 0 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 25 }}
                    style={{ color: '#FFFFFF' }}
                  >
                    <Check size={12} weight="bold" />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <span className="text-xl sm:text-2xl select-none shrink-0" aria-hidden="true">
              🌐
            </span>
            <span className="text-sm sm:text-base font-semibold text-[var(--text-primary)] flex-1">
              Something else
            </span>
          </div>
        </motion.button>
      )}
    </div>
  )

  return (
    <div>
      {isScrollable ? (
        <div className="overflow-y-auto pr-1" style={{ maxHeight: '55vh' }}>
          {content}
        </div>
      ) : (
        content
      )}

      {/* Conditional Other input */}
      <AnimatePresence>
        {showOther && (
          <motion.div
            layout
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.25 }}
            className="mt-3 overflow-hidden"
          >
            <input
              id={`other-text-${step.name}`}
              type="text"
              value={otherText}
              onChange={handleOtherText}
              placeholder="Write your answer here"
              className={`premium-input ${error ? 'error' : ''}`}
              autoFocus
              aria-label="Specify other option text"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

