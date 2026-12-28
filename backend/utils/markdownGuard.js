/**
 * Markdown leak guard (28 Dec 2026, five-resume verify Lane A).
 *
 * Writer markdown shipped in final bullets ("* Power BI* (DAX)",
 * "* T-SQL* stored procedures"): the old stripMarkdown only ran on
 * the synthesis/enforceAll shape, never on the final shipped bullet
 * aliases, and the checklist leak check only saw **bold**. A small
 * formatting fault must never block the report and must never ship
 * either — deterministic strip on the exact shipped text, every
 * alias synced, admin flag records the repair.
 *
 * Dynamic/rule-based only: paired emphasis, code spans/fences,
 * links/images, headings, blockquotes, list markers, strikethrough
 * and simple HTML emphasis tags are unwrapped to their text.
 * Legitimate asterisks survive: multiplication ("5 * 3"), a lone
 * variable product ("a*b"), footnote-style single markers and
 * snake_case identifiers are not markdown emphasis.
 */
import {
  shippedRewriteAliasesOf, syncShippedRewriteAliases,
} from './emptyRewriteGuard.js'

const s = (v) => (typeof v === 'string' ? v : '')

// Paired-emphasis content must carry a letter/digit and must not be
// pure punctuation/space — that is what separates "* Power BI*"
// (leak) from "5 * 3 = 15" (arithmetic, no closing pair anyway).
const hasWord = (t) => /[A-Za-z0-9]/.test(t)

export function stripMarkdownLeak(input) {
  let t = s(input)
  if (!t) return t
  // Code fences first: ```lang\ncode\n``` -> code text.
  t = t.replace(/```[A-Za-z0-9_-]*\n?([\s\S]*?)```/g, '$1')
  // Images/links: keep the label; keep the URL too when the label
  // is not itself the URL, so a real link is never silently lost.
  t = t.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,
    (m, alt) => alt || '')
  t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)(?:\s+"[^"]*")?\)/g,
    (m, label, url) =>
      label.trim().toLowerCase().includes(url.replace(/^https?:\/\//, '').split('/')[0].toLowerCase())
        ? label.trim()
        : `${label.trim()} (${url})`)
  t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '$1')
  // Headings / blockquotes / list markers at line start.
  t = t.replace(/^\s{0,3}#{1,6}\s+/gm, '')
  // Hostile stub 28 Dec: heading marker stranded mid-sentence
  // ("... and ## reporting.") is leak too; "C#" / "#1" survive
  // because a space must follow the marker run.
  t = t.replace(/\s+#{1,6}\s+(?=[A-Za-z])/g, ' ')
  t = t.replace(/^\s{0,3}>\s?/gm, '')
  t = t.replace(/^(\s*)[-*+]\s+(?=[A-Z0-9])/gm, '$1')
  // Simple HTML emphasis/line-break leak.
  t = t.replace(/<\/?(?:b|strong|i|em|u|span|p|div)>/gi, '')
  t = t.replace(/<br\s*\/?>/gi, ' ')
  // Bold/italic pairs, longest markers first. Writer style pads
  // the inside ("* Power BI*"), so inner spaces are allowed and
  // trimmed; content needs a word character.
  const unwrap = (re) => {
    t = t.replace(re, (m, inner) => (hasWord(inner) ? inner.trim() : m))
  }
  unwrap(/\*\*\*([^*\n]+)\*\*\*/g)
  unwrap(/\*\*([^*\n]+)\*\*/g)
  unwrap(/__([^_\n]+)__/g)
  unwrap(/~~([^~\n]+)~~/g)
  // Single-asterisk italic: opening marker hugs a word/number/currency
  // (catches live leaks like "*25 hours per month*" and "*40% relative*"
  // as well as "* Power BI*"). Requires at least one letter inside and
  // no adjacent word/digit/asterisk outside, so arithmetic ("5 * 3 = 15",
  // "a*b") stays completely untouched.
  t = t.replace(/(?<![A-Za-z0-9*])\*\s*([A-Za-z0-9$][^*\n]*?[A-Za-z][^*\n]*?)\s*\*(?![A-Za-z0-9*])/g,
    (m, inner) => (hasWord(inner) ? inner.trim() : m))
  // Single-asterisk emphasis wrapping a single token ("*SQL*", "*40%*")
  t = t.replace(/(?<![A-Za-z0-9*])\*\s*([A-Za-z][A-Za-z0-9+#.%-]*|\d[\d,.]*%)\s*\*(?![A-Za-z0-9*])/g,
    (m, inner) => (hasWord(inner) ? inner.trim() : m))
  // Single-underscore italic only at word boundaries, so
  // snake_case identifiers (added_keywords) survive untouched.
  t = t.replace(/(?<![A-Za-z0-9_])_([A-Za-z][^_\n]*?)_(?![A-Za-z0-9_])/g,
    (m, inner) => (hasWord(inner) ? inner.trim() : m))
  // Inline code spans.
  unwrap(/`([^`\n]+)`/g)
  // Leftover unpaired bold markers are leak, never content.
  t = t.replace(/\*\*/g, '')
  // Unpaired padded opener ("* Power BI dashboards" with the
  // closing marker eaten upstream): strip the stray marker only
  // when it precedes a capitalised word and no pair remains.
  if (!/\*[^*\n]+\*/.test(t)) {
    t = t.replace(/(^|\s)\*\s+(?=[A-Z])/g, '$1')
  }
  return t.replace(/[ \t]{2,}/g, ' ').replace(/\s+([,.;:])/g, '$1').trim()
}

/** True when shipped text still carries a markdown leak. */
export function hasMarkdownLeak(input) {
  const t = s(input)
  if (!t) return false
  return stripMarkdownLeak(t) !== t.replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([,.;:])/g, '$1').trim()
}

/**
 * Strip markdown from every shipped rewrite alias of every bullet
 * and sync all aliases to the one cleaned text. Originals are
 * never touched (before-text truth). Returns
 * { bullets, stripped: [{bulletId, before, after}] }; input is
 * not mutated. A bullet whose cleaned text would empty out keeps
 * its text (empty-rewrite guard owns that fault, not this one).
 */
export function stripMarkdownFromBullets(bullets = []) {
  const stripped = []
  const list = (Array.isArray(bullets) ? bullets : []).map((b) => {
    if (!b || typeof b !== 'object' || Array.isArray(b) || b.locked) return b
    const aliases = shippedRewriteAliasesOf(b)
    if (!aliases.length) return b
    const before = aliases[0].text
    const after = stripMarkdownLeak(before)
    // Aliases may diverge; clean each and, if any carried a leak,
    // stamp the cleaned canonical text into every alias so no
    // consumer reads a leaked stale alias.
    const anyLeak = aliases.some(({ text }) => stripMarkdownLeak(text) !== text)
    if (!anyLeak || !after) return { ...b }
    stripped.push({ bulletId: b.bulletId || null, before, after })
    return syncShippedRewriteAliases({ ...b }, after)
  })
  return { bullets: list, stripped }
}

export default { stripMarkdownLeak, hasMarkdownLeak, stripMarkdownFromBullets }
