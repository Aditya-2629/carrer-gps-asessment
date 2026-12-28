// Round68: array/object garbage asal text nahi — string-only guard.
const s68=(v)=>typeof v==='string'?v:''
// Dictionary-first, specific-elsewhere repair — Aditya, 26 Dec 2026
// evening. Pattern: (a) defect fix certain in a dictionary/table ->
// code fixes directly; (b) not certain -> SPECIFIC instruction to
// writer (exact bullet key, exact word, exact replacement/constraint,
// touch nothing else, return only that bullet); (c) unknown/uncertain
// or fact question -> gate blocks, admin decides. Never blind rules:
// code must never invent a word form (build -> built, never builded;
// unknown verb untouched + blocked). Gate re-checks after every repair.

// ---- Verb dictionary: base -> [past, present3, ing] ----------------
// Only verbs listed here are ever rewritten by code. Irregulars are
// explicit; regulars are listed too (no blind +ed/+ing derivation).
const V = (past, p3, ing) => [past, p3, ing]
export const VERB_DICTIONARY = {
  // irregular / invariant
  build: V('built','builds','building'), run: V('ran','runs','running'),
  lead: V('led','leads','leading'), cut: V('cut','cuts','cutting'),
  set: V('set','sets','setting'), write: V('wrote','writes','writing'),
  drive: V('drove','drives','driving'), make: V('made','makes','making'),
  take: V('took','takes','taking'), give: V('gave','gives','giving'),
  bring: V('brought','brings','bringing'), teach: V('taught','teaches','teaching'),
  buy: V('bought','buys','buying'), think: V('thought','thinks','thinking'),
  speak: V('spoke','speaks','speaking'), break: V('broke','breaks','breaking'),
  choose: V('chose','chooses','choosing'), send: V('sent','sends','sending'),
  spend: V('spent','spends','spending'), keep: V('kept','keeps','keeping'),
  hold: V('held','holds','holding'), meet: V('met','meets','meeting'),
  grow: V('grew','grows','growing'), show: V('showed','shows','showing'),
  find: V('found','finds','finding'), leave: V('left','leaves','leaving'),
  sell: V('sold','sells','selling'), win: V('won','wins','winning'),
  lose: V('lost','loses','losing'), pay: V('paid','pays','paying'),
  read: V('read','reads','reading'), put: V('put','puts','putting'),
  hit: V('hit','hits','hitting'), shut: V('shut','shuts','shutting'),
  split: V('split','splits','splitting'), spread: V('spread','spreads','spreading'),
  cost: V('cost','costs','costing'), oversee: V('oversaw','oversees','overseeing'),
  undertake: V('undertook','undertakes','undertaking'),
  become: V('became','becomes','becoming'), begin: V('began','begins','beginning'),
  draw: V('drew','draws','drawing'), know: V('knew','knows','knowing'),
  see: V('saw','sees','seeing'), get: V('got','gets','getting'),
  go: V('went','goes','going'), do: V('did','does','doing'),
  have: V('had','has','having'), say: V('said','says','saying'),
  tell: V('told','tells','telling'), feel: V('felt','feels','feeling'),
  fall: V('fell','falls','falling'), rise: V('rose','rises','rising'),
  stand: V('stood','stands','standing'), understand: V('understood','understands','understanding'),
  seek: V('sought','seeks','seeking'), catch: V('caught','catches','catching'),
  deal: V('dealt','deals','dealing'), mean: V('meant','means','meaning'),
  // regular resume verbs (explicit forms, still dictionary-only)
  analyze: V('analyzed','analyzes','analyzing'), analyse: V('analysed','analyses','analysing'),
  audit: V('audited','audits','auditing'), automate: V('automated','automates','automating'),
  clean: V('cleaned','cleans','cleaning'), collaborate: V('collaborated','collaborates','collaborating'),
  combine: V('combined','combines','combining'), compare: V('compared','compares','comparing'),
  complete: V('completed','completes','completing'), configure: V('configured','configures','configuring'),
  connect: V('connected','connects','connecting'), consolidate: V('consolidated','consolidates','consolidating'),
  coordinate: V('coordinated','coordinates','coordinating'), create: V('created','creates','creating'),
  define: V('defined','defines','defining'), deliver: V('delivered','delivers','delivering'),
  deploy: V('deployed','deploys','deploying'), design: V('designed','designs','designing'),
  develop: V('developed','develops','developing'), document: V('documented','documents','documenting'),
  draft: V('drafted','drafts','drafting'), employ: V('employed','employs','employing'),
  examine: V('examined','examines','examining'), explore: V('explored','explores','exploring'),
  extract: V('extracted','extracts','extracting'), flag: V('flagged','flags','flagging'),
  gather: V('gathered','gathers','gathering'), handle: V('handled','handles','handling'),
  highlight: V('highlighted','highlights','highlighting'), identify: V('identified','identifies','identifying'),
  implement: V('implemented','implements','implementing'), improve: V('improved','improves','improving'),
  increase: V('increased','increases','increasing'), integrate: V('integrated','integrates','integrating'),
  investigate: V('investigated','investigates','investigating'), launch: V('launched','launches','launching'),
  log: V('logged','logs','logging'), maintain: V('maintained','maintains','maintaining'),
  manage: V('managed','manages','managing'), map: V('mapped','maps','mapping'),
  migrate: V('migrated','migrates','migrating'), monitor: V('monitored','monitors','monitoring'),
  move: V('moved','moves','moving'), optimize: V('optimized','optimizes','optimizing'),
  optimise: V('optimised','optimises','optimising'), own: V('owned','owns','owning'),
  partner: V('partnered','partners','partnering'), perform: V('performed','performs','performing'),
  prepare: V('prepared','prepares','preparing'), present: V('presented','presents','presenting'),
  profile: V('profiled','profiles','profiling'), provide: V('provided','provides','providing'),
  publish: V('published','publishes','publishing'), query: V('queried','queries','querying'),
  reconcile: V('reconciled','reconciles','reconciling'), reduce: V('reduced','reduces','reducing'),
  refine: V('refined','refines','refining'), remediate: V('remediated','remediates','remediating'),
  replace: V('replaced','replaces','replacing'), report: V('reported','reports','reporting'),
  resolve: V('resolved','resolves','resolving'), review: V('reviewed','reviews','reviewing'),
  save: V('saved','saves','saving'), script: V('scripted','scripts','scripting'),
  secure: V('secured','secures','securing'), standardize: V('standardized','standardizes','standardizing'),
  streamline: V('streamlined','streamlines','streamlining'), support: V('supported','supports','supporting'),
  surface: V('surfaced','surfaces','surfacing'), test: V('tested','tests','testing'),
  track: V('tracked','tracks','tracking'), train: V('trained','trains','training'),
  translate: V('translated','translates','translating'), use: V('used','uses','using'),
  validate: V('validated','validates','validating'), add: V('added','adds','adding'),
  capture: V('captured','captures','capturing'), decompose: V('decomposed','decomposes','decomposing'),
  include: V('included','includes','including'), cover: V('covered','covers','covering'),
  lower: V('lowered','lowers','lowering'), raise: V('raised','raises','raising'),
  ship: V('shipped','ships','shipping'), head: V('headed','heads','heading'),
  shape: V('shaped','shapes','shaping'), partner_: V('partnered','partners','partnering'),
  forecast: V('forecast','forecasts','forecasting'), model: V('modeled','models','modeling'),
  negotiate: V('negotiated','negotiates','negotiating'), onboard: V('onboarded','onboards','onboarding'),
  prioritize: V('prioritized','prioritizes','prioritizing'), prototype: V('prototyped','prototypes','prototyping'),
  refactor: V('refactored','refactors','refactoring'), scale: V('scaled','scales','scaling'),
  troubleshoot: V('troubleshot','troubleshoots','troubleshooting'),
  mentor: V('mentored','mentors','mentoring'), coach: V('coached','coaches','coaching'),
  follow: V('followed','follows','following'), segment: V('segmented','segments','segmenting'),
  extract_: V('extracted','extracts','extracting'),
  present_: V('presented','presents','presenting'),
}
// malformed writer forms -> base (then dictionary gives correct form)
export const MALFORMED_VERBS = { builded:'build', writed:'write', leaded:'lead',
  cutted:'cut', runned:'run', maked:'make', taked:'take', gived:'give',
  bringed:'bring', teached:'teach', buyed:'buy', thinked:'think',
  speaked:'speak', breaked:'break', choosed:'choose', drived:'drive',
  sended:'send', buyed_: 'buy', growed:'grow', knowed:'know', seed:'see',
  catched:'catch', dealed:'deal', feeled:'feel', falled:'fall', rised:'rise',
  standed:'stand', seeked:'seek', payed:'pay', selled:'sell', losed:'lose',
  winned:'win', holded:'hold', keeped:'keep', spendted:'spend', setted:'set',
  putted:'put', hitted:'hit', splitted:'split' }
delete MALFORMED_VERBS.seed; delete MALFORMED_VERBS.buyed_

const PAST_TO_BASE = {}
const P3_TO_BASE = {}
const ING_TO_BASE = {}
for (const [base, [past, p3, ing]] of Object.entries(VERB_DICTIONARY)) {
  const b = base.replace(/_$/, '')
  if (!(past in PAST_TO_BASE)) PAST_TO_BASE[past] = b
  P3_TO_BASE[p3] = b; ING_TO_BASE[ing] = b
}
export const verbForm = (base, form) => {
  if (typeof base!=='string') return null
  const e = VERB_DICTIONARY[base] || VERB_DICTIONARY[`${base}_`]
  if (!e) return null
  return form === 'past' ? e[0] : form === 'present3' ? e[1] : form === 'ing' ? e[2] : base
}
const capLike = (orig, rep) => /^[A-Z]/.test(orig) ? rep[0].toUpperCase() + rep.slice(1) : rep

// Repair tense in ONE bullet. current=true -> present; else past.
// Only dictionary verbs change. Unknown verb candidates are returned
// untouched in `unknown` so caller can send a specific instruction /
// block — code never guesses a form.
export function repairTenseBullet(bullet, { current = false } = {}) {
  const fixes = []; const unknown = []
  let b = s68(bullet)
  // 1. malformed forms anywhere (builded -> built / builds)
  b = b.replace(/\b([A-Za-z]+)\b/g, (w) => {
    const base = MALFORMED_VERBS[w.toLowerCase()]
    if (!base) return w
    const rep = verbForm(base, current ? 'present3' : 'past')
    if (!rep) { unknown.push(w); return w }
    fixes.push({ word: w, replacement: capLike(w, rep), via: 'malformed-dictionary' })
    return capLike(w, rep)
  })
  const want = current ? 'present3' : 'past'
  const convert = (word) => {
    const lw = word.toLowerCase()
    const base = VERB_DICTIONARY[lw] ? lw : P3_TO_BASE[lw] || PAST_TO_BASE[lw] || ING_TO_BASE[lw]
    if (!base) return null
    // invariant verbs (cut/set/read/put...) need no change in past
    const rep = verbForm(base, want)
    return rep && rep !== lw ? capLike(word, rep) : (rep ? word : null)
  }
  // 2. opening verb
  const open = b.match(/^([A-Z][a-z]+)\b/)
  if (open) {
    const rep = convert(open[1])
    if (rep && rep !== open[1]) { fixes.push({ word: open[1], replacement: rep, via: 'dictionary-opener' })
      b = rep + b.slice(open[1].length) }
    else if (!rep && !current && (/(?:(?<!s)s|ing)$/.test(open[1].toLowerCase())
      && !/(?:ss|us|is)$/.test(open[1].toLowerCase())))
      unknown.push(open[1])
    else if (!rep && current && /ed$/.test(open[1].toLowerCase()))
      unknown.push(open[1])
  }
  // 3. mid-bullet chains: and/then + verb, ;/, clause + verb,
  //    that + verb. Infinitive chains ("to extract, clean") stay.
  const mid = (re) => {
    b = b.replace(re, (all, conj, verb, offset, whole) => {
      const before = whole.slice(Math.max(0, offset - 80), offset)
      if (/\bto\s+(?:[a-z]+(?:\s*,\s*(?:and\s+)?[a-z]+)*\s*,?\s*)$/.test(before)) return all
      const rep = convert(verb)
      if (!rep) {
        // Critic fallback (Aditya 26 Dec 17:31): flag ONLY a form that
        // mismatches the required tense. Gerund participles
        // (", shortening..."), past forms in ended roles ("and
        // stored"), adjectives ("expired JWT") and plural nouns in a
        // list ("and claims, ...") are NOT tense defects — sending
        // them to the critic would block good resumes.
        const lw = verb.toLowerCase()
        const after = whole.slice(offset + all.length, offset + all.length + 24)
        const listNoun = /^\s*[,.;)]/.test(after)
          || /^\s+(and|rather|than|relevant|before|after|to|for|with|across|in|on)\b/.test(after)
          || (current && /ed$/.test(lw) && /^\s+[A-Z]{2,}\b/.test(after)) // adjective: expired JWT
        const mismatch = current ? /ed$/.test(lw)
          : (/(?<!s)s$/.test(lw) && !/(?:ss|us|is|ous)$/.test(lw))
        if (mismatch && !listNoun) unknown.push(verb)
        return all }
      if (rep === verb) return all
      fixes.push({ word: verb, replacement: rep, via: 'dictionary-mid' })
      return `${conj}${rep}`
    })
  }
  mid(/\b(and |then )([a-z]+)\b/g)
  mid(/([;,] )([a-z]+)\b/g)
  mid(/\b(that )([a-z]+)\b/g)
  // 4. ended role: audit flags a dictionary base-form verb anywhere
  //    (not only chains). Replace token-wise with context guards:
  //    never after to/help/modal, never noun-context compounds.
  if (!current) {
    const NOUN_PREV = new Set(['weekly','monthly','daily','annual','operational','senior',
      'executive','hospital','business','clinical','quality','performance','reporting',
      'management','prepared','test','audit','data','power','stakeholder','helping',
      'reducing','additional','further','manual','excel','partner','operations','in','to',
      'helped','help','let','lets','made','make','can','will','would','should','may',
      'might','must','teams','team','users','the','a','an','this','that','each','per'])
    const NOUNY = new Set(['review','report','track','monitor','design','support','test',
      'prepare','reduce','partner','lead','run','use','present','track'])
    const toks = b.split(/(\s+)/)
    let prev = ''
    const wordsOnly = toks.filter((t) => t.trim()).map((t) => t.replace(/[^A-Za-z]/g, '').toLowerCase())
    let wi = -1
    b = toks.map((tok) => {
      if (tok.trim()) wi++
      // infinitive scope: "to extract, clean and reconcile" stays present
      const inInfinitive = (() => { for (let j = wi - 1; j >= Math.max(0, wi - 6); j--) {
        if (wordsOnly[j] === 'to') return true
        if (!VERB_DICTIONARY[wordsOnly[j]] && wordsOnly[j] !== 'and') return false } return false })()
      const m = tok.match(/^([A-Za-z]+)([.,;:)]*)$/)
      if (!m) { if (tok.trim()) prev = tok.toLowerCase(); return tok }
      const lw = m[1].toLowerCase()
      const isBase = !!VERB_DICTIONARY[lw] && lw !== 'cut' && lw !== 'set' && lw !== 'read'
      const guard = NOUN_PREV.has(prev) || /ed$/.test(prev) || /ing$/.test(prev)
        || /^\d/.test(prev) || (NOUNY.has(lw) && NOUN_PREV.has(prev))
      prev = lw
      if (!isBase || guard || inInfinitive) return tok
      const rep = verbForm(lw, 'past')
      if (!rep || rep === lw) return tok
      fixes.push({ word: m[1], replacement: capLike(m[1], rep), via: 'dictionary-token' })
      return capLike(m[1], rep) + m[2]
    }).join('')
  }
  // 5. current mixed bullet: past verbs in semicolon tail -> present3
  if (current && /;/.test(b)) {
    const [head, ...rest] = b.split(';')
    let tail = rest.join(';')
    tail = tail.replace(/\b([A-Za-z]+)\b/g, (w, _g, offset, whole) => {
      // Passive/participle stays: "is reviewed", "has delivered" —
      // converting to present3 ("is reviews") is a wrong-fix.
      const prev = (whole.slice(0, offset).trim().split(/\s+/).pop() || '')
        .replace(/[^A-Za-z]/g, '').toLowerCase()
      if (['is','are','was','were','be','been','has','have','had'].includes(prev)) return w
      const base = PAST_TO_BASE[w.toLowerCase()]
      if (!base || base === 'cut') return w
      const rep = verbForm(base, 'present3')
      if (!rep || rep === w.toLowerCase()) return w
      fixes.push({ word: w, replacement: capLike(w, rep), via: 'dictionary-current-tail' })
      return capLike(w, rep)
    })
    b = `${head};${tail}`
  }
  return { text: b, fixes, unknown: [...new Set(unknown)] }
}

// ---- Defect-class registry: all 77 checks + live-observed ---------
// cls: a = dictionary/code-fix certain, b = specific instruction to
// writer, c = block/admin (fact question, never guess).
const C = (n, name, cls, fix) => ({ n, name, cls, fix })
export const DEFECT_CLASSES = [
  C(1,'density low','b','exact top-up: exact bullets + exact count (densityTopUpPlan)'),
  C(2,'current density','b','exact top-up current role first'),
  C(3,'tense opener','a','verb dictionary; unknown verb -> critic returns exact replacement word only, code applies one word, gate re-checks; unsure/wrong form -> block/admin'),
  C(4,'shape/opener variety','b','exact bullets + exact opener constraint'),
  C(5,'percent scope','b','exact bullet + name measured thing; baseline prep, never invent'),
  C(6,'repeated added percent','a','code reverts second added metric'),
  C(7,'plus-form added','a','code strips + in added metric text'),
  C(8,'unsure added (~, about)','a','code strips unsure marker in added text'),
  C(9,'hedged/helped','c','warn only; ownership fact, never auto-upgrade claim'),
  C(10,'summary words floor/length','a','code summary rebuild 50-80w'),
  C(11,'summary number not in bullets','a','code summary rebuild from bullet numbers'),
  C(12,'joined words','a','joined-word dictionary; unknown -> b exact word'),
  C(13,'wall-only skills','c','prep verify list, USP wall stays'),
  C(14,'summary sentences','a','code summary rebuild'),
  C(15,'headline presence','b','exact headline constraint (Open to Work + role + tools)'),
  C(16,'contact/link preservation','c','fact; restore exact original, block if missing'),
  C(17,'section presence/order','a','renderer fixed order; missing section -> c'),
  C(18,'bullet count retention','c','nothing-lost fact check, block'),
  C(19,'word count/pages','a','renderer/layout code'),
  C(20,'bolding why-rule','a','renderer cap 2/~18%, filler removed'),
  C(21,'links clickable/URI','a','renderer; invented URI -> c block'),
  C(22,'percent baseline (merged 5)','b','exact bullet, baseline prep only'),
  C(23,'nothing lost','c','restore exact original text or block'),
  C(24,'facts unchanged','c','original numbers exact or block'),
  C(25,'additions traceable','a','code prunes meta/prep to kept metrics'),
  C(26,'invented event','a','code reverts heuristic-flagged added metric; judge class c for borderline'),
  C(27,'metric rules cap/shape','a','code cap 6/4 + revert'),
  C(28,'numbers agree across sections','b','exact conflicting numbers named; writer picks original value'),
  C(29,'experience years claim','a','code-computed years replace claim'),
  C(30,'tool timeline','c','fact question, prep/admin'),
  C(31,'parse round-trip','c','renderer/parser bug, block delivery'),
  C(32,'leftovers X/TBD','b','exact bullet; candidate-only fact -> draft X/admin, never invent'),
  C(33,'keyword stuffing','b','exact bullet + exact repeated keyword'),
  C(34,'acronym unpaired','a','acronym dictionary expansion; unknown -> b'),
  C(35,'long bullets','a','code clause trim >35w; meaning cut -> b exact bullet'),
  C(36,'casing','a','casing dictionary (SQL, Power BI, jQuery...)'),
  C(37,'today date injected','a','code date facts every call'),
  C(38,'date facts computed','a','code years/gaps, never model arithmetic'),
  C(39,'mid-bullet tense','a','verb dictionary chains; unknown -> critic exact replacement word only (current=present, ended=past), code applies, gate re-checks; unsure/wrong -> block/admin'),
  C(40,'repeated term in bullet','b','natural single repeat (UI/HR acronyms, one bigram x2) = warn; stutter/trigram/bigram x3+/2+ distinct repeated bigrams/3+ repeated acronyms = fail, exact bullet + exact term'),
  C(41,'summary stray sentence','a','code summary rebuild'),
  C(42,'summary repeats first bullet/employer','a','code summary rebuild / employer-once repair'),
  C(43,'summary keyword dump','a','code summary rebuild'),
  C(44,'skills duplicates/orphan','a','code dedupe + orphan merge, unique preserved'),
  C(45,'word unsure forms','a','code strips in added text; original warn'),
  C(46,'education-job overlap','c','warn/prep explanation, dates never changed'),
  C(47,'percent measure named','b','exact bullet + name the measure'),
  C(48,'vague machine tails','a','vague-ending dictionary strip/rewrite'),
  C(49,'headline thin/wall-only','b','exact headline + proven tools list'),
  C(50,'technical phrase','a','known-wrong phrase dictionary'),
  C(51,'near-copy bullets','a','code differentiate scope/opener; facts untouched'),
  C(52,'suggested placement POC','a','code reverts metric on POC/proposed bullet'),
  C(53,'summary sentence repeat/unbacked','a','code summary rebuild'),
  C(54,'hyphen-loss joined word','a','hyphen dictionary; unknown -> b exact word'),
  C(55,'circular wording','a','code noun-repeat fix; else b exact bullet'),
  C(56,'template word frequency','a','code rotation beyond cap (across>6)'),
  C(57,'per-role density floor','b','exact top-up weakest role first'),
  C(58,'bullet skill not in wall','a','reverse-wall code adds to wall'),
  C(59,'stray miscategorised skill','a','code orphan merge; category fact -> b'),
  C(60,'vague result ending','a','vague dictionary strip/rewrite'),
  C(61,'density reconciliation','a','code counts, one source of truth'),
  C(62,'weak accuracy framing','b','exact bullet + measure/constraint, never invent precision'),
  C(63,'percent scope wording','b','exact bullet + scope wording constraint'),
  C(64,'summary alignment/lead result','a','code summary rebuild, best-result segment'),
  C(65,'duplicate skill expansion','a','code dedupe obvious expansions'),
  C(66,'summary years claimable','a','code years replace'),
  C(67,'certification completeness','c','warn/prep verify issuer/year, never invent'),
  C(68,'date sanity','c','fact, block/admin'),
  C(69,'duplicate roles','a','code drops exact duplicate role'),
  C(70,'title inflation','c','fact/evidence, block/admin'),
  C(71,'non-English/Hinglish','b','exact bullet translate, facts unchanged'),
  C(72,'empty skills wall','a','code seeds only bullet-named known tools; else b'),
  C(73,'overlapping roles','c','warn/prep, never relabel intern'),
  C(74,'long gap','c','warn/prep explanation ready'),
  C(75,'domain-years claim','a','code domain tenure replace/remove'),
  C(76,'markdown asterisk leak','a','code strip markdown'),
  C(77,'suggested metric cap','a','code cap 6/4 revert + prep prune'),
  // live-observed GPT-OSS defect classes (26 Dec, beyond checklist)
  C(101,'LIVE summary 21w broken phrase','a','code summary rebuild floor 50-80'),
  C(102,'LIVE wall shrink -10%','a','input-wall union, never shrink'),
  C(103,'LIVE density 33% writer 1 metric','b','exact top-up work list (proved live)'),
  C(104,'LIVE invented 65% recall / turnaround','a','code revert + specific resize instruction'),
  C(105,'LIVE repeated scale 600K+/700K+','b','exact bullets + differentiate scope, judge c borderline'),
  C(106,'LIVE code-summary grammar slip','a','dictionary verb forms in summary builder'),
  C(107,'LIVE tense retry repeat-fail','a','dictionary first; unknown verb -> critic exact replacement word only, code applies one word, gate re-checks; unsure/wrong form -> block/admin; generic retry banned'),
]
export const classShares = (list = DEFECT_CLASSES) => {
  const total = list.length
  const by = { a: 0, b: 0, c: 0 }
  for (const d of list) by[d.cls]++
  return { total, counts: by,
    pct: Object.fromEntries(Object.entries(by).map(([k, v]) =>
      [k, +(v / total * 100).toFixed(1)])) }
}

// ---- Specific-instruction builder -----------------------------------
// For every class-(b) fail: exact bullet key, exact word/problem,
// exact replacement or constraint, touch nothing else, return only
// that bullet as JSON. No generic instruction is ever emitted;
// unmapped fails become block/admin lines, not writer guesswork.
const flatBullets = (resume) => (resume.roles || []).flatMap((role, ri) =>
  (role.bullets || []).map((text, bi) => ({ key: `${ri}_${bi}`, ri, bi,
    company: role.company || '', current: /present|current/i.test(role.dates || ''), text })))
const line = (key, text, instruction) =>
  `- [${key}] "${text}"\n  FIX EXACTLY: ${instruction}\n  Code-computed facts above are exact; use only those counts, e.g. allocation cap 6 total / 4 per role. Touch nothing else in this bullet. Return only this bullet as {"${key}": "<fixed bullet>"}.`

export function buildSpecificInstructions(fails = [], resume = {}) {
  const bullets = flatBullets(resume)
  const out = []; const blocked = []
  const addedKeys = new Set((resume.addedMetricMeta || []).map((m) => `${m.roleIndex}_${m.bulletIndex}`))
  for (const f of fails) {
    const check = f.check || ''
    const num = +(check.match(/^(\d+)/)?.[1] || 0)
    const cls = DEFECT_CLASSES.find((d) => d.n === num)
    if (cls?.cls === 'c') { blocked.push(`[${check}] BLOCK/ADMIN: ${cls.fix}. Detail: ${f.detail || ''}`); continue }
    if (/tense/.test(check)) {
      let any = false
      for (const b of bullets) {
        const { unknown } = repairTenseBullet(b.text, { current: b.current })
        // also flag dictionary-known mismatch code already fixes: only
        // unknown verbs reach writer, with exact word named.
        for (const w of unknown) { any = true
          out.push(`- [${b.key}] "${b.text}"\n  CRITIC TENSE FALLBACK: the verb "${w}" is not in the code dictionary. This is a ${b.current ? 'CURRENT' : 'ENDED'} role, so the required tense is ${b.current ? 'PRESENT' : 'PAST'}. Return ONLY the exact replacement word for "${w}" as {"${b.key}": {"word": "${w}", "replacement": "<one word>"}}. Code applies that one word and re-checks the gate; do not return or rewrite the bullet. If "${w}" is not a verb or its tense is already correct, return {"${b.key}": {"word": "${w}", "notVerb": true}}. If unsure of the correct form, return {"${b.key}": {"word": "${w}", "unsure": true}} and it will block for admin — never guess a form.`) }
      }
      if (!any) blocked.push(`[${check}] code dictionary repair applies; no writer call needed.`)
      continue
    }
    if (/density|per-role/.test(check)) continue // exact top-up appended by caller
    if (/shape/.test(check)) {
      const openers = {}
      for (const b of bullets) { const o = b.text.split(/\s+/)[0]
        ;(openers[o] = openers[o] || []).push(b) }
      for (const [o, bs] of Object.entries(openers).filter(([, x]) => x.length > 3))
        for (const b of bs.slice(3))
          out.push(line(b.key, b.text,
            `opener "${o}" is used ${bs.length} times (max 3). Change ONLY the opening verb to a different accurate verb; keep every number, tool and fact identical.`))
      continue
    }
    if (/percent scope|percent measure|weak accuracy/.test(check)) {
      for (const b of bullets.filter((x) => /\d+(?:\.\d+)?\s*%/.test(x.text)))
        out.push(line(b.key, b.text,
          'name exactly what this percent measures and its scope in the same bullet (e.g. "of monthly claims"). Do NOT invent a baseline, before/after, or a new number.'))
      continue
    }
    if (/repeated term|circular|keyword stuffing|template/.test(check)) {
      const word = (f.detail || '').match(/[A-Za-z]{3,}/)?.[0]
      const hits = bullets.filter((b) => word && new RegExp(`\\b${word}\\b`, 'i').test(b.text))
      for (const b of (hits.length ? hits : bullets.slice(0, 1)))
        out.push(line(b.key, b.text,
          `the word "${word || 'repeated term'}" repeats. Replace the SECOND occurrence with a precise synonym or delete that clause; keep numbers/facts identical.`))
      continue
    }
    if (/joined|hyphen/.test(check)) {
      const words = (f.detail || '').split(/[,\s]+/).filter((w) => /^[A-Za-z]{6,}$/.test(w))
      for (const w of words) {
        const b = bullets.find((x) => x.text.toLowerCase().includes(w.toLowerCase()))
        if (b) out.push(line(b.key, b.text,
          `the joined word "${w}" must be written with its correct space/hyphen (e.g. cost-containment, state-level). Change only that word.`))
      }
      if (!words.length) blocked.push(`[${check}] no exact joined word in detail; block/admin.`)
      continue
    }
    if (/long bullets/.test(check)) {
      for (const b of bullets.filter((x) => x.text.split(/\s+/).length > 35))
        out.push(line(b.key, b.text,
          `this bullet is ${b.text.split(/\s+/).length} words; cut it to at most 35 words by deleting trailing clauses only. Keep the number, tool and result.`))
      continue
    }
    if (/leftovers/.test(check)) {
      for (const b of bullets.filter((x) => /\bX\b|TBD|\[verify\]/i.test(x.text)))
        out.push(line(b.key, b.text,
          'remove the placeholder token only. Do NOT invent the missing fact; if the sentence needs it, return the bullet unchanged and flag it for admin.'))
      continue
    }
    if (/headline/.test(check)) {
      out.push(`- [headline] "${resume.headline || ''}"\n  FIX EXACTLY: rewrite ONLY the headline as "<Role> | <2-3 tools proven in bullets> | Open to Work", at most 220 characters, no tool that is not in a bullet.\n  Return only {"headline": "<fixed headline>"}.`)
      continue
    }
    if (/non-English|Hinglish/.test(check)) {
      for (const b of bullets)
        out.push(line(b.key, b.text,
          'translate this bullet to plain professional English; every number, tool, company and fact must stay identical.'))
      continue
    }
    if (/numbers agree/.test(check)) {
      out.push(`- [numbers-agree] ${f.detail || ''}\n  FIX EXACTLY: make the conflicting number match the ORIGINAL candidate number named above; do not average, round up, or invent. Return only the changed bullet(s) by [role_bullet] key.`)
      continue
    }
    if (/near-copy|repeated scale/.test(check)) {
      out.push(`- [near-copy] ${f.detail || ''}\n  FIX EXACTLY: differentiate ONLY the later bullet named above by its own company scope/tool/result already in that role; do not copy the earlier bullet's number or claim. Return only that bullet by [role_bullet] key.`)
      continue
    }
    if (cls?.cls === 'a') { blocked.push(`[${check}] code/dictionary repair applies (${cls.fix}); no writer call needed.`); continue }
    blocked.push(`[${check}] BLOCK/ADMIN: unmapped defect, no generic retry. Detail: ${f.detail || ''}`)
  }
  return { instructions: out, blocked, addedKeys: [...addedKeys] }
}
