import React, { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Sparkle,
  ArrowsClockwise,
  Lightning,
  CheckCircle,
  Check,
  Copy,
  WarningCircle,
  ArrowRight,
  ChatText,
  ShieldCheck,
} from '@phosphor-icons/react'

// Client-side fallback dictionaries matching backend
const AI_BUZZWORDS_MAP = {
  spearheaded: 'led',
  spearhead: 'lead',
  leveraged: 'used',
  leverage: 'use',
  utilized: 'used',
  utilize: 'use',
  synergistic: 'collaborative',
  holistic: 'complete',
  paradigm: 'approach',
  'cutting-edge': 'modern',
  'results-driven': 'proven',
  orchestrated: 'managed',
  robust: 'reliable',
  delved: 'researched',
  delve: 'research',
  fostered: 'built',
  elevated: 'improved',
  seamlessly: 'smoothly',
  'mission-critical': 'essential',
  'best-in-class': 'top-tier',
  'world-class': 'high-standard',
  tapestry: 'blend',
}

const STAR_VERB_MAP = {
  developed: ['Built', 'Engineered', 'Architected', 'Deployed'],
  managed: ['Directed', 'Oversaw', 'Guided', 'Led'],
  created: ['Designed', 'Established', 'Launched', 'Built'],
  built: ['Engineered', 'Architected', 'Constructed', 'Delivered'],
  implemented: ['Executed', 'Deployed', 'Configured', 'Rolled out'],
  worked: ['Engineered', 'Collaborated', 'Delivered', 'Resolved'],
  led: ['Directed', 'Guided', 'Mentored', 'Oversaw'],
  analyzed: ['Evaluated', 'Investigated', 'Modeled', 'Audited'],
  maintained: ['Sustained', 'Supported', 'Upgraded', 'Monitored'],
}

const WEAK_OPENERS = {
  'responsible for': 'Architected / Led / Managed',
  'duties included': 'Engineered / Executed / Delivered',
  'worked on': 'Built / Deployed / Engineered',
  'helped with': 'Co-engineered / Implemented / Accelerated',
  'helped to': 'Co-engineered / Built / Accelerated',
  'assisted with': 'Collaborated on / Built / Delivered',
  'assisted in': 'Partnered to / Executed / Shipped',
  'participated in': 'Contributed to / Delivered / Engineered',
  'tasked with': 'Spearheaded (Built) / Executed / Delivered',
  'involved in': 'Engineered / Spearheaded / Rolled out',
}

function computeClientWritingQuality(bullets = []) {
  const allTexts = bullets
    .map((b) => (typeof b === 'string' ? b : b?.text || b?.originalText || b?.bullet || ''))
    .filter(Boolean)

  // 1. AI Buzzwords
  const buzzwordMatches = []
  let totalBuzzwords = 0
  for (const [buzz, replacement] of Object.entries(AI_BUZZWORDS_MAP)) {
    const regex = new RegExp(`\\b${buzz}\\b`, 'gi')
    let count = 0
    let snippet = ''
    for (const text of allTexts) {
      const m = text.match(regex)
      if (m) {
        count += m.length
        if (!snippet) {
          const matchSnippet = text.match(new RegExp(`(?:\\S+\\s+){0,3}${buzz}(?:\\s+\\S+){0,4}`, 'i'))
          if (matchSnippet) snippet = `"...${matchSnippet[0].trim()}..."`
        }
      }
    }
    if (count > 0) {
      totalBuzzwords += count
      buzzwordMatches.push({ word: buzz, replacement, count, snippet })
    }
  }

  // 2. Repetitive Openers
  const openerCounts = {}
  for (const text of allTexts) {
    const clean = text.replace(/^[•\-*▪–—\s]+/, '').trim()
    const firstWord = clean.match(/^([A-Za-z]+)/)?.[1]
    if (firstWord && firstWord.length > 2) {
      const stem = firstWord.toLowerCase()
      openerCounts[stem] = (openerCounts[stem] || 0) + 1
    }
  }
  const repeats = []
  for (const [stem, count] of Object.entries(openerCounts)) {
    if (count >= 3) {
      const wordCapitalized = stem.charAt(0).toUpperCase() + stem.slice(1)
      const alternatives = STAR_VERB_MAP[stem] || ['Built', 'Engineered', 'Architected', 'Delivered']
      repeats.push({
        phrase: `${wordCapitalized} (${count}x)`,
        rawPhrase: wordCapitalized,
        count,
        alternatives: alternatives.slice(0, 4),
      })
    }
  }

  // 3. Power Verb & Tense Check
  const mismatches = []
  for (const text of allTexts) {
    const clean = text.replace(/^[•\-*▪–—\s]+/, '').trim()
    if (clean.length < 10) continue
    const lower = clean.toLowerCase()
    const snippet = clean.length > 60 ? clean.slice(0, 57) + '...' : clean

    let foundWeak = null
    for (const [weak, fix] of Object.entries(WEAK_OPENERS)) {
      if (lower.startsWith(weak)) {
        foundWeak = { opener: weak, fix }
        break
      }
    }
    if (foundWeak) {
      mismatches.push({
        type: 'weak_opener',
        issue: `Weak opener: "${foundWeak.opener}"`,
        snippet,
        suggestedFix: `Replace with strong action verb: ${foundWeak.fix}`,
      })
      continue
    }

    const firstWord = clean.match(/^([A-Za-z]+)/)?.[1] || ''
    if (/^[A-Za-z]+ing$/i.test(firstWord)) {
      mismatches.push({
        type: 'gerund_opener',
        issue: `Starts with "-ing" gerund: "${firstWord}"`,
        snippet,
        suggestedFix: 'Change to past-tense STAR verb (e.g., "Engineered", "Built")',
      })
    }
  }

  const totalIssues = totalBuzzwords + repeats.length + mismatches.length
  return {
    aiBuzzwords: { count: totalBuzzwords, matches: buzzwordMatches },
    repetitivePhrases: { count: repeats.length, repeats },
    powerPhraseMismatches: { count: mismatches.length, items: mismatches },
    totalIssues,
    isClean: totalIssues === 0,
  }
}

export default function ResumeWritingQuality({ reportData, resumeAgent }) {
  const [copiedWord, setCopiedWord] = useState(null)

  const audit = useMemo(() => {
    // 1. Check existing audit from reportData or resumeAgent
    const backendAudit =
      reportData?.writingQualityAudit ||
      reportData?.resume_agent?.writingQualityAudit ||
      resumeAgent?.writingQualityAudit ||
      resumeAgent?.dashboard?.writingQualityAudit ||
      reportData?.dashboard?.writingQualityAudit

    if (backendAudit && typeof backendAudit === 'object') {
      return backendAudit
    }

    // 2. Client-side fallback extraction from bullets
    const bullets =
      resumeAgent?.dashboard?.bulletAudit ||
      reportData?.resume_agent?.dashboard?.bulletAudit ||
      reportData?.bulletRewrites ||
      reportData?.bullet_rewrites ||
      []

    return computeClientWritingQuality(bullets)
  }, [reportData, resumeAgent])

  const {
    aiBuzzwords = { count: 0, matches: [] },
    repetitivePhrases = { count: 0, repeats: [] },
    powerPhraseMismatches = { count: 0, items: [] },
    totalIssues = 0,
    isClean = false,
  } = audit

  const handleCopy = (word, textToCopy) => {
    if (navigator?.clipboard) {
      navigator.clipboard.writeText(textToCopy)
      setCopiedWord(word)
      setTimeout(() => setCopiedWord(null), 1800)
    }
  }

  return (
    <div className="bg-[var(--surface-card)] border border-[var(--border-default)] rounded-2xl p-5 sm:p-6 space-y-5 shadow-xs">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border-default)] pb-4">
        <div className="flex items-center gap-3">
          <span className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
            <Sparkle size={22} weight="duotone" />
          </span>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h3 className="text-base sm:text-lg font-bold text-[var(--text-primary)]">
                Words &amp; Style Check
              </h3>
              {isClean ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 rounded-full">
                  <CheckCircle size={14} weight="fill" className="text-emerald-600 dark:text-emerald-400" />
                  Clean — Looks Natural
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 rounded-full tabular-nums">
                  <WarningCircle size={14} weight="bold" />
                  {totalIssues} {totalIssues === 1 ? 'Style Note' : 'Style Notes'} Flagged
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Identifies AI buzzwords, repeated opener verbs, and weak tenses so your resume sounds like a real senior engineer.
            </p>
          </div>
        </div>

        {/* Quick summary badge */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <span className="text-[11px] font-mono text-[var(--text-muted)] px-2.5 py-1 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-default)]">
            STAR Method Voice
          </span>
        </div>
      </div>

      {/* 3-Column Diagnostic Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        {/* Column 1: AI Buzzwords Found */}
        <div className="flex flex-col rounded-xl border border-[var(--border-default)] bg-[var(--surface-subtle)]/50 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-rose-500" />
              <h4 className="text-xs sm:text-sm font-bold text-[var(--text-primary)]">
                AI Buzzwords Found
              </h4>
            </div>
            <span
              className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-md border tabular-nums ${
                aiBuzzwords.count > 0
                  ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
                  : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
              }`}
            >
              {aiBuzzwords.count} {aiBuzzwords.count === 1 ? 'Word' : 'Words'}
            </span>
          </div>
          <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
            Corporate jargon that triggers AI-suspicion and weakens technical credibility.
          </p>

          <div className="space-y-2.5 flex-1 pt-1">
            {aiBuzzwords.count === 0 || !aiBuzzwords.matches || aiBuzzwords.matches.length === 0 ? (
              <div className="flex items-center gap-2.5 p-3 rounded-lg border border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                <CheckCircle size={18} weight="fill" className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="text-xs font-semibold">✓ Clean — No AI buzzwords found</span>
              </div>
            ) : (
              aiBuzzwords.matches.map((item, idx) => (
                <div
                  key={idx}
                  className="p-2.5 rounded-lg border border-rose-500/20 bg-rose-500/5 dark:bg-rose-950/20 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-semibold text-rose-600 dark:text-rose-400 line-through decoration-rose-500/60">
                      "{item.word}"
                    </span>
                    <span className="text-[10px] text-[var(--text-muted)] font-mono">
                      {item.count}x used
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
                      <ArrowRight size={11} className="text-emerald-500" />
                      Swap to:
                      <strong className="text-emerald-600 dark:text-emerald-400 font-semibold font-mono">
                        "{item.replacement}"
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(item.word, item.replacement)}
                      className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 border border-emerald-500/20 transition-colors flex items-center gap-1 shrink-0"
                      title="Copy replacement word"
                    >
                      {copiedWord === item.word ? (
                        <>
                          <Check size={10} weight="bold" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy size={10} /> Copy
                        </>
                      )}
                    </button>
                  </div>
                  {item.snippets && item.snippets[0] && (
                    <p className="text-[10px] text-[var(--text-muted)] italic pt-0.5 border-t border-[var(--border-default)]/40 line-clamp-2">
                      {item.snippets[0]}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Column 2: Repeated Words & Phrases */}
        <div className="flex flex-col rounded-xl border border-[var(--border-default)] bg-[var(--surface-subtle)]/50 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              <h4 className="text-xs sm:text-sm font-bold text-[var(--text-primary)]">
                Repeated Words &amp; Phrases
              </h4>
            </div>
            <span
              className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-md border tabular-nums ${
                repetitivePhrases.count > 0
                  ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                  : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
              }`}
            >
              {repetitivePhrases.count} {repetitivePhrases.count === 1 ? 'Verb' : 'Verbs'}
            </span>
          </div>
          <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
            Opening 3 or more bullets with the same verb makes achievements feel repetitive.
          </p>

          <div className="space-y-2.5 flex-1 pt-1">
            {repetitivePhrases.count === 0 || !repetitivePhrases.repeats || repetitivePhrases.repeats.length === 0 ? (
              <div className="flex items-center gap-2.5 p-3 rounded-lg border border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                <CheckCircle size={18} weight="fill" className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="text-xs font-semibold">✓ Clean — High verb variety</span>
              </div>
            ) : (
              repetitivePhrases.repeats.map((repeat, idx) => (
                <div
                  key={idx}
                  className="p-2.5 rounded-lg border border-amber-500/20 bg-amber-500/5 dark:bg-amber-950/20 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-bold text-amber-700 dark:text-amber-400">
                      {repeat.phrase}
                    </span>
                    <span className="text-[10px] text-[var(--text-muted)] font-mono">
                      Used {repeat.count} times
                    </span>
                  </div>
                  <div className="space-y-1 pt-0.5">
                    <span className="text-[10px] text-[var(--text-muted)] block">
                      Rotate with STAR alternatives:
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {(repeat.alternatives || []).map((alt, aIdx) => (
                        <span
                          key={aIdx}
                          className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 font-medium"
                        >
                          {alt}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Column 3: Power Verbs & Tense Check */}
        <div className="flex flex-col rounded-xl border border-[var(--border-default)] bg-[var(--surface-subtle)]/50 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <h4 className="text-xs sm:text-sm font-bold text-[var(--text-primary)]">
                Power Verbs &amp; Tense Check
              </h4>
            </div>
            <span
              className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-md border tabular-nums ${
                powerPhraseMismatches.count > 0
                  ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                  : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
              }`}
            >
              {powerPhraseMismatches.count} {powerPhraseMismatches.count === 1 ? 'Notice' : 'Notices'}
            </span>
          </div>
          <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
            Passive openers like "Responsible for" or "-ing" verbs weaken your engineering impact.
          </p>

          <div className="space-y-2.5 flex-1 pt-1">
            {powerPhraseMismatches.count === 0 || !powerPhraseMismatches.items || powerPhraseMismatches.items.length === 0 ? (
              <div className="flex items-center gap-2.5 p-3 rounded-lg border border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                <CheckCircle size={18} weight="fill" className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="text-xs font-semibold">✓ Clean — Strong active tenses</span>
              </div>
            ) : (
              powerPhraseMismatches.items.map((mismatch, idx) => (
                <div
                  key={idx}
                  className="p-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-card)] space-y-1.5 shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                      {mismatch.issue}
                    </span>
                    <span className="text-[9px] uppercase font-mono px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] border border-[var(--border-default)] text-[var(--text-muted)]">
                      {mismatch.type === 'weak_opener' ? 'Passive' : mismatch.type === 'gerund_opener' ? 'Gerund' : 'Tense'}
                    </span>
                  </div>
                  {mismatch.snippet && (
                    <p className="text-[10px] text-[var(--text-muted)] italic line-clamp-2">
                      "{mismatch.snippet}"
                    </p>
                  )}
                  <div className="pt-1 border-t border-[var(--border-default)]/40 flex items-start gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
                    <Lightning size={12} weight="fill" className="shrink-0 mt-0.5" />
                    <span className="leading-tight font-medium">
                      {mismatch.suggestedFix}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
