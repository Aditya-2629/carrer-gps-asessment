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

const ING_ADJECTIVE_OR_NOUN_SKIP = new Set([
  'recurring', 'existing', 'incoming', 'ongoing', 'remaining', 'missing',
  'leading', 'training', 'marketing', 'engineering', 'accounting',
  'consulting', 'pricing', 'billing', 'reporting',
])

const ING_TO_PAST_VERB_MAP = {
  managing: 'Managed',
  building: 'Built',
  leading: 'Led',
  developing: 'Developed',
  creating: 'Created',
  designing: 'Designed',
  analyzing: 'Analyzed',
  automating: 'Automated',
  running: 'Ran',
  driving: 'Drove',
  supporting: 'Supported',
  coordinating: 'Coordinated',
  writing: 'Wrote',
  testing: 'Tested',
  implementing: 'Implemented',
  maintaining: 'Maintained',
  optimizing: 'Optimized',
  deploying: 'Deployed',
  integrating: 'Integrated',
  architecting: 'Architected',
  streamlining: 'Streamlined',
  improving: 'Improved',
  reducing: 'Reduced',
  scaling: 'Scaled',
  delivering: 'Delivered',
  monitoring: 'Monitored',
  migrating: 'Migrated',
  configuring: 'Configured',
}

const STAR_METRIC_REGEX = /(?:\d+(?:\.\d+)?%|\$\s?\d[\d,.]*[KMBkmb]?|\b\d+(?:\.\d+)?\s?(?:x|X|times|ms|sec|secs|seconds|mins|minutes|hours|hrs|days|users|clients|customers|requests|req\/s|rps|qps|rows|records|GB|TB|MB|K|M|B)\b|\b\d{1,3}(?:,\d{3})+\b)/i
const STAR_OUTCOME_REGEX = /\b(?:reducing|reduced|resulting in|which improved|improving|improved|cutting|cut\b.*\bby|boosted|boosting|saved|saving|increasing|increased|eliminating|eliminated|accelerating|accelerated|achieving|achieved|lowering|lowered|doubling|tripling|zero downtime|on-time|ahead of schedule)\b/i
const STAR_CONTEXT_REGEX = /\b(?:for|across|during|within|to\s+(?:solve|support|automate|enable|improve|scale|handle|streamline|power|build|migrate|deliver|reduce|track)|for\s+(?:users|customers|clients|teams|enterprise|production|internal)|team|platform|system|application|service|pipeline|workflow)\b/i

function computeClientStarMethodAudit(bullets = []) {
  const validBullets = bullets
    .map((b) => {
      if (typeof b === 'string') return { text: b, section: 'Experience' }
      return {
        text: b?.text || b?.originalText || b?.bullet || '',
        section: b?.section || (/^proj/i.test(String(b?.bulletId || b?.id || '')) ? 'Projects' : 'Experience'),
      }
    })
    .filter((b) => b.text.trim().length >= 8)

  const flaggedBullets = []
  for (const b of validBullets) {
    const clean = b.text
      .trim()
      .replace(/^[•\-*▪–—\s]+/, '')
      .replace(/^(?:Action|Challenge|Result|Context|Task|Situation|Impact)\s*[:\-–—]\s*/i, '')
    const lower = clean.toLowerCase()
    const firstWord = clean.match(/^([A-Za-z]+)/)?.[1] || ''

    const hasWeakOpener = Object.keys(WEAK_OPENERS).some((w) => lower.startsWith(w))
    const isGerund = /^[A-Za-z]+ing$/i.test(firstWord)
    const hasAction = Boolean(firstWord) && !hasWeakOpener && !isGerund

    const hasResult = STAR_METRIC_REGEX.test(clean) || STAR_OUTCOME_REGEX.test(clean)
    const wordCount = clean.split(/\s+/).filter(Boolean).length
    const hasContext = STAR_CONTEXT_REGEX.test(clean) || wordCount >= 12

    if (!hasAction || !hasResult) {
      const missing = []
      if (!hasAction) missing.push('Action')
      if (!hasContext && !hasResult && hasAction) {
        missing.push('Context & Result')
      } else if (!hasResult) {
        missing.push('Result')
      }
      flaggedBullets.push({
        text: clean,
        section: b.section,
        missing,
      })
    }
  }

  const totalBullets = validBullets.length
  const nonStarCount = flaggedBullets.length
  const compliantCount = Math.max(0, totalBullets - nonStarCount)
  const complianceRate = totalBullets > 0 ? Math.round((compliantCount / totalBullets) * 100) : 100

  return {
    totalBullets,
    compliantCount,
    nonStarCount,
    complianceRate,
    flaggedBullets,
  }
}

function collectFallbackBullets(reportData, resumeAgent) {
  const collected = []
  const rj = reportData?.resume_json || reportData?.canonicalResume || reportData?.resumeData || {}
  const exps = rj?.experience || rj?.experiences || rj?.work_experience || []
  if (Array.isArray(exps)) {
    for (const exp of exps) {
      for (const b of (exp?.bullets || exp?.bulletPoints || [])) {
        const text = typeof b === 'string' ? b : b?.text || ''
        if (text) collected.push({ text, section: 'Experience' })
      }
    }
  }
  const projs = rj?.projects || []
  if (Array.isArray(projs)) {
    for (const proj of projs) {
      for (const b of (proj?.bullets || proj?.bulletPoints || [])) {
        const text = typeof b === 'string' ? b : b?.text || ''
        if (text) collected.push({ text, section: 'Projects' })
      }
    }
  }
  if (collected.length > 0) return collected

  return (
    resumeAgent?.dashboard?.bulletAudit ||
    reportData?.resume_agent?.dashboard?.bulletAudit ||
    reportData?.bulletRewrites ||
    reportData?.bullet_rewrites ||
    []
  )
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
      const lowerFirst = firstWord.toLowerCase()
      if (!ING_ADJECTIVE_OR_NOUN_SKIP.has(lowerFirst)) {
        const mappedPast = ING_TO_PAST_VERB_MAP[lowerFirst]
        mismatches.push({
          type: 'gerund_opener',
          issue: `Starts with "-ing" word: "${firstWord}"`,
          snippet,
          suggestedFix: mappedPast
            ? `Change to past-tense verb: "${mappedPast}"`
            : 'Start with a strong past-tense verb (e.g., "Built", "Led", "Managed")',
        })
      }
    }
  }

  const starMethodAudit = computeClientStarMethodAudit(bullets)
  const totalIssues = totalBuzzwords + repeats.length + mismatches.length
  return {
    aiBuzzwords: { count: totalBuzzwords, matches: buzzwordMatches },
    repetitivePhrases: { count: repeats.length, repeats },
    powerPhraseMismatches: { count: mismatches.length, items: mismatches },
    starMethodAudit,
    totalIssues,
    isClean: totalIssues === 0 && starMethodAudit.nonStarCount === 0,
  }
}

export default function ResumeWritingQuality({ reportData, resumeAgent }) {
  const [copiedWord, setCopiedWord] = useState(null)
  const [showAllStarBullets, setShowAllStarBullets] = useState(false)

  const audit = useMemo(() => {
    const fallbackBullets = collectFallbackBullets(reportData, resumeAgent)

    // 1. Check existing audit from reportData or resumeAgent
    const backendAudit =
      reportData?.writingQualityAudit ||
      reportData?.resume_agent?.writingQualityAudit ||
      resumeAgent?.writingQualityAudit ||
      resumeAgent?.dashboard?.writingQualityAudit ||
      reportData?.dashboard?.writingQualityAudit

    if (backendAudit && typeof backendAudit === 'object') {
      // Canonical STAR counts pehle (28 Dec: locked 23/28 vs unlocked
      // 21/28 — client recompute alag regex se badal jaata tha).
      const cn = reportData?.canonicalNumbers?.bullets
      const resolvedStar = (cn && typeof cn.starNeedsWork === 'number')
        ? {
            ...(backendAudit.starMethodAudit || {}),
            totalBullets: cn.starTotal ?? cn.total ?? 0,
            compliantCount: cn.starCompliant ?? 0,
            nonStarCount: cn.starNeedsWork,
            complianceRate: cn.starTotal ? Math.round(((cn.starCompliant || 0) / cn.starTotal) * 100) : 100,
            flaggedBullets: backendAudit.starMethodAudit?.flaggedBullets || [],
          }
        : backendAudit.starMethodAudit ||
          reportData?.resumeAnalysis?.wordsAndStyleCheck?.starMethodAudit ||
          computeClientStarMethodAudit(fallbackBullets)
      return {
        ...backendAudit,
        starMethodAudit: resolvedStar,
      }
    }

    // 2. Client-side fallback extraction from bullets
    return computeClientWritingQuality(fallbackBullets)
  }, [reportData, resumeAgent])

  const {
    aiBuzzwords = { count: 0, matches: [] },
    repetitivePhrases = { count: 0, repeats: [] },
    powerPhraseMismatches = { count: 0, items: [] },
    starMethodAudit = { totalBullets: 0, compliantCount: 0, nonStarCount: 0, complianceRate: 100, flaggedBullets: [] },
    totalIssues = 0,
  } = audit
  const nonStarCount = Number(starMethodAudit?.nonStarCount || 0)
  const totalBulletsCount = Number(starMethodAudit?.totalBullets || 0)
  const compliantCount = Number(starMethodAudit?.compliantCount || 0)
  const flaggedStarBullets = Array.isArray(starMethodAudit?.flaggedBullets) ? starMethodAudit.flaggedBullets : []
  const isAllClean = totalIssues === 0 && nonStarCount === 0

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
              {isAllClean ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 rounded-full">
                  <CheckCircle size={14} weight="fill" className="text-emerald-600 dark:text-emerald-400" />
                  Clean — Looks Natural
                </span>
              ) : (
                <>
                  {totalIssues > 0 && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 rounded-full tabular-nums">
                      <WarningCircle size={14} weight="bold" />
                      {totalIssues} {totalIssues === 1 ? 'Style Note' : 'Style Notes'} Flagged
                    </span>
                  )}
                  {nonStarCount > 0 && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 rounded-full tabular-nums">
                      <WarningCircle size={14} weight="bold" />
                      {nonStarCount} {nonStarCount === 1 ? 'Bullet Needs' : 'Bullets Need'} STAR
                    </span>
                  )}
                </>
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

      {/* 4-Column Diagnostic Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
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
                      {typeof repeat?.phrase === 'string' ? repeat.phrase : ''}
                    </span>
                    <span className="text-[10px] text-[var(--text-muted)] font-mono">
                      Used {typeof repeat?.count === 'number' ? repeat.count : 0} times
                    </span>
                  </div>
                  <div className="space-y-1 pt-0.5">
                    <span className="text-[10px] text-[var(--text-muted)] block">
                      Rotate with strong action alternatives:
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {(() => {
                        const rawAlts = Array.isArray(repeat?.alternatives) ? repeat.alternatives : []
                        const strAlts = rawAlts.filter((a) => typeof a === 'string' && a.trim())
                        const lockedCount = rawAlts.filter((a) => a && typeof a === 'object' && a.locked).length
                        return (
                          <>
                            {strAlts.map((alt, aIdx) => (
                              <span
                                key={aIdx}
                                className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 font-medium"
                              >
                                {alt}
                              </span>
                            ))}
                            {lockedCount > 0 && (
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800/60 text-[var(--text-muted)] border border-[var(--border-subtle)] font-medium">
                                +{lockedCount} locked
                              </span>
                            )}
                          </>
                        )
                      })()}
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
              className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-md border tabular-nums whitespace-nowrap shrink-0 ${
                powerPhraseMismatches.count > 0
                  ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                  : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
              }`}
            >
              {powerPhraseMismatches.count} {powerPhraseMismatches.count === 1 ? 'Notice' : 'Notices'}
            </span>
          </div>
          <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
            Passive openers like "Responsible for" or "-ing" words make your work sound passive.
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
                      {String(mismatch.issue || '').replace(/Starts with "-ing" gerund:/i, 'Starts with "-ing" word:')}
                    </span>
                    <span className="text-[9px] uppercase font-mono px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] border border-[var(--border-default)] text-[var(--text-muted)] whitespace-nowrap shrink-0">
                      {mismatch.type === 'weak_opener' ? 'Passive' : mismatch.type === 'gerund_opener' ? '-ING OPENER' : 'Tense'}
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

        {/* Column 4: STAR Method Check */}
        <div className="flex flex-col rounded-xl border border-[var(--border-default)] bg-[var(--surface-subtle)]/50 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full ${nonStarCount > 0 ? 'bg-amber-500' : 'bg-emerald-500'}`} />
              <h4 className="text-xs sm:text-sm font-bold text-[var(--text-primary)]">
                STAR Method Check
              </h4>
            </div>
            <span
              className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-md border tabular-nums shrink-0 ${
                nonStarCount > 0
                  ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                  : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
              }`}
            >
              {nonStarCount > 0 ? `${nonStarCount} of ${totalBulletsCount} Missing` : '0 Missing'}
            </span>
          </div>
          <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
            Bullets without a clear Action and Result sound like basic job duties instead of real wins.
          </p>

          {/* Summary Mini-Bar */}
          {totalBulletsCount > 0 && (
            <div className="space-y-1.5 pt-0.5">
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  {compliantCount} Follow STAR
                </span>
                <span className={nonStarCount > 0 ? 'text-amber-600 dark:text-amber-400 font-semibold' : 'text-[var(--text-muted)]'}>
                  {nonStarCount} Need STAR
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-amber-500/20 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${totalBulletsCount > 0 ? Math.round((compliantCount / totalBulletsCount) * 100) : 100}%` }}
                />
              </div>
            </div>
          )}

          <div className="space-y-2.5 flex-1 pt-1">
            {nonStarCount === 0 || flaggedStarBullets.length === 0 ? (
              <div className="flex items-center gap-2.5 p-3 rounded-lg border border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                <CheckCircle size={18} weight="fill" className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="text-xs font-semibold">✓ Clean — All bullets follow the STAR method</span>
              </div>
            ) : (
              <>
                {(showAllStarBullets ? flaggedStarBullets : flaggedStarBullets.slice(0, 3)).map((item, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-lg border border-amber-500/20 bg-amber-500/5 dark:bg-amber-950/20 space-y-1.5"
                  >
                    <p className="text-[11px] text-[var(--text-primary)] leading-snug line-clamp-2">
                      "{item.text}"
                    </p>
                    <div className="flex items-center justify-between gap-1.5 flex-wrap pt-0.5">
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25 font-semibold">
                        Missing: {(item.missing || ['Result']).join(' & ')}
                      </span>
                      {item.section && (
                        <span className="text-[9px] font-mono text-[var(--text-muted)] uppercase">
                          {item.section}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
                {flaggedStarBullets.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setShowAllStarBullets((prev) => !prev)}
                    className="w-full py-1.5 px-2.5 rounded-lg text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/20 transition-colors cursor-pointer"
                  >
                    {showAllStarBullets ? 'Show less' : `Show all ${nonStarCount} bullets`}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
