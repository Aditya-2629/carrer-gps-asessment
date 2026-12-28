// Critic tense fallback — Aditya, 26 Dec 2026 17:31 + 17:33 IST.
// Order is fixed: (1) dictionary test first — a verb in
// VERB_DICTIONARY is fixed by code, critic is never called for it;
// (2) not in the dictionary -> tell the critic LLM: the correct past /
// present word according to the resume, whether the experience is present or past,
// change exactly ONE word accordingly; (3) also check the neighbouring words
// carefully — auxiliaries (has/have, is/are), agreement,
// preposition / infinitive "to", -ing form, phrasal-verb particle —
// after the replacement the whole bullet must be grammatically correct,
// if needed the critic also gives the exact neighbouring-word correction,
// only those words are touched, the rest of the bullet not at all; (4) code
// applies exactly those words, then gate + grammar re-check;
// critic unsure / wrong form / grammar still broken -> block/admin,
// never guess, never ship.
import { repairTenseBullet, VERB_DICTIONARY, MALFORMED_VERBS,
  neighbourGrammarIssues, repairFinalTenseBullet }
  from './dictionaryRepair.js'

// Deterministic non-verb filter (verify9): the dictionary scan
// flagged clear non-verbs and burned paid critic calls on them —
// "faithful to approved designs" (-ed adjective before a noun,
// after a preposition), "Contributed to decomposing..." (gerund
// after prepositional "to"; an infinitive is never -ing),
// "analysis to defects" (plural noun after "to"), "testing and
// deployments while..." (noun-suffix list item). These shapes are
// certainly not tense faults, so code resolves them and the
// critic is never called. Anything ambiguous stays a task.
// Words after which "to" is a preposition taking a gerund, never an
// infinitive ("contributed to decomposing", "dedicated to building").
// Shared by isDeterministicNonVerb and the aux scan below: a broad
// "-ed/-ing before to" rule also exempted real infinitive errors
// ("started to decomposing"), which must stay critic tasks (verify9
// Lane A vs Lane C conflict, audit 28 Dec).
const PREP_TO_GERUND_PREV = new Set([
  'contributed', 'contributing', 'contribution', 'committed',
  'commitment', 'dedicated', 'dedication', 'devoted', 'accustomed',
  'opposed', 'limited', 'related', 'attached', 'prone', 'subject',
  'prior', 'subsequent', 'thanks', 'due', 'owing', 'according',
  'forward', 'approach', 'key', 'path', 'resistance', 'alternative',
])
export function isDeterministicNonVerb(bullet, word) {
  const toks = s69(bullet).split(/\s+/)
  const clean = toks.map((t) => t.replace(/[^A-Za-z'-]/g, ''))
  const idx = clean.findIndex((t) =>
    t.toLowerCase() === s69(word).toLowerCase())
  if (idx < 0) return false
  const lw = clean[idx].toLowerCase()
  const prev = (clean[idx - 1] || '').toLowerCase()
  const prev2 = (clean[idx - 2] || '').toLowerCase()
  const next = (clean[idx + 1] || '').toLowerCase()
  // Noun-suffix word is never a verb form: deployments, readiness.
  if (/(ments?|ness)$/.test(lw)) return true
  // Gerund after prepositional "to" ("contributed to decomposing",
  // "dedicated to building"): infinitive form would be base.
  if (/ing$/.test(lw) && prev === 'to' && PREP_TO_GERUND_PREV.has(prev2))
    return true
  // "to" + plural noun ("analysis to defects"): a verb after
  // infinitive "to" would be base form, never present3 plural.
  if (prev === 'to' && /s$/.test(lw) && !/(ss|us|is)$/.test(lw)
    && !VERB_DICTIONARY[lw]) return true
  // -ed adjective before a noun after a preposition/determiner
  // ("to approved designs", "the approved design").
  if (/ed$/.test(lw) && next && !VERB_DICTIONARY[lw]
    && ['to', 'the', 'a', 'an', 'for', 'with', 'in', 'on', 'of']
      .includes(prev)) return true
  return false
}

const clone = (x) => JSON.parse(JSON.stringify(x))
// Round69: array/object String() coercion se asal fake/crash nahi
const s69=(v)=>typeof v==='string'?v:(typeof v==='number'&&Number.isFinite(v)?String(v):'')
const isCurrent = (role) => /present|current/i.test(s69(role?.dates))

// Tasks = unknown verbs whose form mismatches the required tense,
// AFTER dictionary repair has had first chance. Current role without
// a semicolon: finished-achievement past is allowed (warn class), so
// only malformed forms are tasks there — same rule as gate loop.
export function collectCriticTenseTasks(resume = {}) {
  const tasks = []
  const scan = (bullets, { section, ri, company, dates, current }) => {
    ;(Array.isArray(bullets)?bullets:[]).forEach((rawText, bi) => { const text=s69(rawText); if(!text) return
      const { unknown: rawUnknown } = repairTenseBullet(text, { current })
      // Current role, no semicolon: finished-achievement past stays
      // warn-class EXCEPT the opener — the ship gate errors on a past
      // opener in a current role (Alekya 28 Dec: Showcased/Collaborated
      // shipped flagged), so an unknown past opener is a critic task.
      const openerWord = text.match(/^\s*(?:[-•·*–—>»]\s+)?([A-Za-z][A-Za-z'-]*)/)?.[1] || ''
      const unknown = ((current && !/;/.test(text))
        ? rawUnknown.filter((w) => w === openerWord)
        : rawUnknown)
        .filter((w) => !isDeterministicNonVerb(text, w))
      // Auxiliary/infinitive + unknown inflected verb ("has
      // orchestrates", "is spearheads", "to galvanizes", "they
      // champions"): neighbouring word decides the form, critic
      // must check both — dictionary repair does not scan these.
      const rawToks = text.split(/\s+/)
      const toks = rawToks.map((t) => t.replace(/[^A-Za-z'-]/g, ''))
      // Verify9 Lane A: prepositional "to" + gerund is correct
      // grammar ("contributed to decomposing the monolith" — the
      // candidate's own original wording); sending it to the critic
      // bought an "unsure" that blocked the ship gate. Only
      // infinitive/modal "to" demands the base form.
      toks.forEach((tok, i) => {
        const prev = (toks[i - 1] || '').toLowerCase()
        if (prev === 'to' && /ing$/i.test(tok)
            && PREP_TO_GERUND_PREV.has((toks[i - 2] || '').toLowerCase())) return
        if (!['has','have','had','is','are','was','were','to','can','will',
          'would','should','may','might','must','they','we','you'].includes(prev)) return
        const lw = tok.toLowerCase()
        // Proper nouns / coded names are not verbs: Node.js/Express.js
        if (!tok || /[./]/.test(rawToks[i]) || /^[A-Z]/.test(tok)
          || VERB_DICTIONARY[lw] || unknown.includes(tok)) return
        const form = formOf(lw)
        const wrong = ['has','have','had','is','are','was','were'].includes(prev)
          ? form === 'present3'
          : ['to','can','will','would','should','may','might','must'].includes(prev)
            ? ['past-or-participle','present3','ing'].includes(form)
            : form === 'present3' // they/we/you + present3
        if (wrong && !isDeterministicNonVerb(text, tok)) unknown.push(tok)
      })
      for (const word of [...new Set(unknown)])
        tasks.push({ key: section === 'projects' ? `p${ri}_${bi}` : `${ri}_${bi}`,
          section, roleIndex: ri, bulletIndex: bi, company, dates,
          current, requiredTense: current ? 'present' : 'past',
          word, bullet: text, neighbours: neighboursOf(text, word) })
    })
  }
  ;(resume.roles || []).forEach((role, ri) => scan(role.bullets,
    { section: 'roles', ri, company: role.company || '', dates: role.dates || '',
      current: isCurrent(role) }))
  ;(resume.projects || []).forEach((p, ri) => scan(p.bullets,
    { section: 'projects', ri, company: p.title || 'project', dates: '',
      current: false }))
  return tasks
}

export function neighboursOf(bullet, word) {
  const toks = s69(bullet).split(/\s+/)
  const clean = (t) => t.replace(/[^A-Za-z'-]/g, '')
  const idx = toks.findIndex((t) => clean(t).toLowerCase() === s69(word).toLowerCase())
  if (idx < 0) return { before: [], after: [] }
  return { index: idx,
    before: toks.slice(Math.max(0, idx - 3), idx).map(clean),
    after: toks.slice(idx + 1, idx + 4).map(clean) }
}

export function buildCriticTenseInstruction(task) {
  const n = task.neighbours || neighboursOf(task.bullet, task.word)
  return [
    'CRITIC TENSE FALLBACK. Dictionary test already failed for this verb; you are the fallback.',
    `Bullet [${task.key}] (${task.company}${task.dates ? `, ${task.dates}` : ''}): "${task.bullet}"`,
    `Experience is ${task.current ? 'CURRENT (present)' : 'ENDED (past)'}; required tense: ${task.requiredTense.toUpperCase()}.`,
    `Exact word to fix: "${task.word}". Neighbouring words — before: [${n.before.join(', ') || 'none'}], after: [${n.after.join(', ') || 'none'}].`,
    'Check the neighbouring words carefully before answering: auxiliaries (has/have/had, is/are/was/were), subject-verb agreement, infinitive "to" / modal before the verb, -ing participle form, preposition after the verb, and phrasal-verb particle (up/out/off/over). The whole bullet must be grammatically correct AFTER your replacement, not just the one word.',
    `Return ONLY this JSON: {"key":"${task.key}","word":"${task.word}","replacement":"<exact one word>","neighbourFixes":[{"word":"<exact neighbouring word>","replacement":"<exact one word>"}]}`,
    'neighbourFixes: include ONLY if a neighbouring word must also change for correct grammar (max 2, each an exact word next to the verb). Otherwise return "neighbourFixes": []. Code applies exactly these words and nothing else, then re-checks the gate and the bullet grammar.',
    `If "${task.word}" is not a verb or its tense is already correct, return {"key":"${task.key}","word":"${task.word}","notVerb":true}.`,
    'If you are unsure of the correct form, return {"unsure":true} — it will block for admin. Never guess a form, never rewrite the bullet, never change any number, tool or fact.',
  ].join('\n')
}

const AUX = { has: 'participle', have: 'participle', had: 'participle',
  is: 'ing-or-passive', are: 'ing-or-passive', was: 'ing-or-passive',
  were: 'ing-or-passive', to: 'base', can: 'base', will: 'base',
  would: 'base', should: 'base', may: 'base', might: 'base', must: 'base' }
const formOf = (w) => {
  const lw = w.toLowerCase()
  if (MALFORMED_VERBS[lw]) return 'malformed'
  if (/ing$/.test(lw)) return 'ing'
  if (/(ed|en)$/.test(lw)) return 'past-or-participle'
  if (/(?<!s)s$/.test(lw) && !/(ss|us|is)$/.test(lw)) return 'present3'
  return 'base-or-irregular'
}
const stemShare = (a, b) => {
  let i = 0
  while (i < Math.min(a.length, b.length) && a[i] === b[i]) i++
  return i
}

// Validate critic answer. Returns {ok, replacement, neighbourFixes}
// or {ok:false, reason} — unsure/wrong form blocks, never guesses.
export function validateCriticTenseAnswer(task, answer) {
  let a = answer
  if (typeof a === 'string') {
    try { a = JSON.parse(a.match(/\{[\s\S]*\}/)?.[0] || a) }
    catch { a = { replacement: a.trim() } }
  }
  if (!a || typeof a !== 'object') return { ok: false, reason: 'critic-empty-answer' }
  if (a.unsure) return { ok: false, reason: 'critic-unsure' }
  if (a.notVerb) return { ok: true, notVerb: true, neighbourFixes: [] }
  const rep = String(a.replacement || '').trim()
  if (!/^[A-Za-z][A-Za-z'-]*$/.test(rep))
    return { ok: false, reason: `critic-replacement-not-one-word:${rep || 'empty'}` }
  if (rep.toLowerCase() === task.word.toLowerCase())
    return { ok: false, reason: 'critic-replacement-same-word' }
  if (MALFORMED_VERBS[rep.toLowerCase()] || /(eed|eded|inged)$/.test(rep.toLowerCase()))
    return { ok: false, reason: `critic-replacement-malformed:${rep}` }
  // Same verb, not a different verb: shared stem, or dictionary pair.
  const knownBase = Object.entries(VERB_DICTIONARY)
    .find(([base, forms]) => forms.includes(rep.toLowerCase())
      && (base === task.word.toLowerCase()
        || forms.includes(task.word.toLowerCase())))?.[0]
  if (!knownBase && stemShare(task.word.toLowerCase(), rep.toLowerCase()) < 4)
    return { ok: false, reason: `critic-replacement-different-verb:${rep}` }
  // Neighbour context decides the required FORM: "has ___" participle,
  // "is ___" -ing/passive, "to/modal ___" base — even in a past role.
  const before = (task.neighbours?.before || []).map((w) => w.toLowerCase())
  const prev = before[before.length - 1] || ''
  const auxNeed = AUX[prev]
  const form = formOf(rep)
  if (auxNeed === 'participle' && form !== 'past-or-participle')
    return { ok: false, reason: `critic-form-after-${prev}-must-be-participle:${rep}` }
  if (auxNeed === 'ing-or-passive' && !['ing', 'past-or-participle'].includes(form))
    return { ok: false, reason: `critic-form-after-${prev}-must-be-ing-or-passive:${rep}` }
  if (auxNeed === 'base' && form !== 'base-or-irregular')
    return { ok: false, reason: `critic-form-after-${prev}-must-be-base:${rep}` }
  if (!auxNeed && task.requiredTense === 'past'
      && !['past-or-participle', 'base-or-irregular'].includes(form))
    return { ok: false, reason: `critic-form-not-past:${rep}` }
  if (!auxNeed && task.requiredTense === 'past' && form === 'base-or-irregular'
      && !/(t|d|e)$/.test(rep.toLowerCase()))
    return { ok: false, reason: `critic-form-not-past:${rep}` }
  if (!auxNeed && task.requiredTense === 'present' && form === 'past-or-participle')
    return { ok: false, reason: `critic-form-not-present:${rep}` }
  // Neighbour fixes: exact adjacent words only, one word each, max 2.
  const fixes = a.neighbourFixes || []
  if (!Array.isArray(fixes) || fixes.length > 2)
    return { ok: false, reason: 'critic-neighbour-fixes-over-cap' }
  const adjacent = [...(task.neighbours?.before || []),
    ...(task.neighbours?.after || [])].map((w) => w.toLowerCase())
  for (const f of fixes) {
    if (!adjacent.includes(String(f.word || '').toLowerCase()))
      return { ok: false, reason: `critic-neighbour-not-adjacent:${f.word}` }
    if (!/^[A-Za-z][A-Za-z'-]*$/.test(String(f.replacement || '').trim()))
      return { ok: false, reason: `critic-neighbour-not-one-word:${f.replacement}` }
    if (String(f.word).toLowerCase() === task.word.toLowerCase())
      return { ok: false, reason: 'critic-neighbour-is-target-word' }
  }
  return { ok: true, replacement: rep, neighbourFixes: fixes }
}

// Grammar re-check of the WHOLE bullet after replacement: auxiliary
// agreement anywhere, infinitive/modal + wrong form, and any unknown
// tense mismatch left. Broken grammar = block, not ship.
export function bulletGrammarIssues(bullet, { current = false } = {}) {
  const issues = []
  const toks = s69(bullet).split(/\s+/).map((t) => t.replace(/[^A-Za-z'-]/g, ''))
    .filter(Boolean)
  toks.forEach((tok, i) => {
    const lw = tok.toLowerCase(); const next = (toks[i + 1] || '').toLowerCase()
    if (!next) return
    const nf = formOf(next)
    if (['has', 'have', 'had'].includes(lw) && nf === 'present3')
      issues.push(`${lw} ${next} (auxiliary + present form)`)
    if (['is', 'are', 'was', 'were'].includes(lw) && nf === 'present3')
      issues.push(`${lw} ${next} (auxiliary + present form)`)
    if (['to', 'can', 'will', 'would', 'should', 'may', 'might', 'must'].includes(lw)
        && ['past-or-participle', 'present3'].includes(nf)
        && VERB_DICTIONARY[next.replace(/(ed|en|s)$/, '')] !== undefined)
      issues.push(`${lw} ${next} (infinitive/modal + inflected form)`)
    if (['they', 'we', 'you'].includes(lw) && nf === 'present3'
        && !VERB_DICTIONARY[next])
      issues.push(`${lw} ${next} (plural subject + present3)`)
  })
  const { unknown } = repairTenseBullet(bullet, { current })
  for (const w of unknown)
    if (!isDeterministicNonVerb(bullet, w))
      issues.push(`unknown tense mismatch left: ${w}`)
  // Neighbour-word grammar (28 Dec): infinitive+past ("to triggered"),
  // modal+inflected, auxiliary+wrong form, conjunction tense mismatch
  // ("Build ... and triggered"). Dictionary-known verbs only.
  for (const i of neighbourGrammarIssues(bullet, { current }))
    issues.push(`${i.detail} Fix: ${i.fix}`)
  return [...new Set(issues)]
}

const replaceWordOnce = (text, word, replacement) => {
  const re = new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`)
  if (!re.test(text)) return null
  const cap = /^[A-Z]/.test(word)
    ? replacement[0].toUpperCase() + replacement.slice(1) : replacement
  return text.replace(re, cap)
}

// Apply exactly the critic's words to exactly that bullet. Verifies
// nothing else in the resume changed (token-diff guard).
export function applyCriticTenseFix(resume, task, validated) {
  const r = clone(resume)
  const list = task.section === 'projects'
    ? r.projects?.[task.roleIndex]?.bullets : r.roles?.[task.roleIndex]?.bullets
  if (!list || list[task.bulletIndex] === undefined)
    return { ok: false, reason: 'bullet-not-found' }
  let text = list[task.bulletIndex]
  if (validated.notVerb) return { ok: true, resume: r, text, applied: [] }
  const applied = []
  const next = replaceWordOnce(text, task.word, validated.replacement)
  if (next === null) return { ok: false, reason: 'target-word-not-in-bullet' }
  text = next; applied.push(`${task.word}->${validated.replacement}`)
  for (const f of validated.neighbourFixes || []) {
    const n2 = replaceWordOnce(text, f.word, f.replacement)
    if (n2 === null) return { ok: false, reason: `neighbour-word-not-in-bullet:${f.word}` }
    text = n2; applied.push(`neighbour:${f.word}->${f.replacement}`)
  }
  // Dictionary-certain coordinated/neighbour forms the critic was not
  // asked about ("and published" in a current role) repair here, so
  // the grammar re-check judges the text that would actually ship.
  const finalRepair = repairFinalTenseBullet(text, { current: task.current })
  if (finalRepair.text !== text) {
    text = finalRepair.text
    applied.push(...finalRepair.fixes.map((f) => `final:${f.word}->${f.replacement}`))
  }
  const issues = bulletGrammarIssues(text, { current: task.current })
  if (issues.length) return { ok: false, reason: `grammar-recheck-failed:${issues.join('; ')}` }
  list[task.bulletIndex] = text
  return { ok: true, resume: r, text, applied }
}

// Full fallback: dictionary already ran (caller), collect unknown
// tasks, ask critic per task (sync or async fn), apply exact words.
// Returns unresolved[] — caller must BLOCK on those, never ship.
export async function runCriticTenseFallback(resume, criticFn, { maxCalls = 12 } = {}) {
  let current = resume
  const tasks = collectCriticTenseTasks(current)
  const applied = []; const unresolved = []; let calls = 0
  if (!tasks.length) return { resume: current, tasks, applied, unresolved, calls }
  if (!criticFn) return { resume: current, tasks, applied, calls,
    unresolved: tasks.map((t) => ({ key: t.key, word: t.word,
      reason: 'no-critic-fn-wired' })) }
  for (const task of tasks) {
    if (calls >= maxCalls) { unresolved.push({ key: task.key, word: task.word,
      reason: 'critic-call-cap' }); continue }
    calls++
    let answer
    try {
      answer = await criticFn({ task,
        instruction: buildCriticTenseInstruction(task), resume: current })
    } catch (e) {
      unresolved.push({ key: task.key, word: task.word,
        reason: `critic-error:${e.message}` }); continue
    }
    const v = validateCriticTenseAnswer(task, answer)
    if (!v.ok) { unresolved.push({ key: task.key, word: task.word,
      reason: v.reason }); continue }
    const out = applyCriticTenseFix(current, task, v)
    if (!out.ok) { unresolved.push({ key: task.key, word: task.word,
      reason: out.reason }); continue }
    current = out.resume
    applied.push({ key: task.key, word: task.word,
      replacement: v.replacement || null, notVerb: !!v.notVerb,
      neighbourFixes: v.neighbourFixes || [], applied: out.applied })
  }
  return { resume: current, tasks, applied, unresolved, calls }
}

export function runCriticTenseFallbackSync(resume, criticFn, opts = {}) {
  // Sync twin for the sync gate loop; criticFn must return directly.
  let current = resume
  const tasks = collectCriticTenseTasks(current)
  const applied = []; const unresolved = []; let calls = 0
  const maxCalls = opts.maxCalls ?? 12
  if (!tasks.length) return { resume: current, tasks, applied, unresolved, calls }
  if (!criticFn) return { resume: current, tasks, applied, calls,
    unresolved: tasks.map((t) => ({ key: t.key, word: t.word,
      reason: 'no-critic-fn-wired' })) }
  for (const task of tasks) {
    if (calls >= maxCalls) { unresolved.push({ key: task.key, word: task.word,
      reason: 'critic-call-cap' }); continue }
    calls++
    let answer
    try {
      answer = criticFn({ task,
        instruction: buildCriticTenseInstruction(task), resume: current })
    } catch (e) {
      unresolved.push({ key: task.key, word: task.word,
        reason: `critic-error:${e.message}` }); continue
    }
    if (answer && typeof answer.then === 'function') {
      unresolved.push({ key: task.key, word: task.word,
        reason: 'critic-fn-async-in-sync-loop' }); continue
    }
    const v = validateCriticTenseAnswer(task, answer)
    if (!v.ok) { unresolved.push({ key: task.key, word: task.word,
      reason: v.reason }); continue }
    const out = applyCriticTenseFix(current, task, v)
    if (!out.ok) { unresolved.push({ key: task.key, word: task.word,
      reason: out.reason }); continue }
    current = out.resume
    applied.push({ key: task.key, word: task.word,
      replacement: v.replacement || null, notVerb: !!v.notVerb,
      neighbourFixes: v.neighbourFixes || [], applied: out.applied })
  }
  return { resume: current, tasks, applied, unresolved, calls }
}
