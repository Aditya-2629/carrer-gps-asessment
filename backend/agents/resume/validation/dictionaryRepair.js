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
  // 28 Dec final-ship verbs (Alekya run: showcased/collaborated opener
  // shipped past in current role; showcase was missing entirely).
  showcase: V('showcased','showcases','showcasing'), trigger: V('triggered','triggers','triggering'),
  modernize: V('modernized','modernizes','modernizing'), revamp: V('revamped','revamps','revamping'),
  overhaul: V('overhauled','overhauls','overhauling'), strengthen: V('strengthened','strengthens','strengthening'),
  harden: V('hardened','hardens','hardening'), adopt: V('adopted','adopts','adopting'),
  introduce: V('introduced','introduces','introducing'), establish: V('established','establishes','establishing'),
  architect: V('architected','architects','architecting'), engineer: V('engineered','engineers','engineering'),
  debug: V('debugged','debugs','debugging'), escalate: V('escalated','escalates','escalating'),
  quantify: V('quantified','quantifies','quantifying'), visualize: V('visualized','visualizes','visualizing'),
  containerize: V('containerized','containerizes','containerizing'), centralize: V('centralized','centralizes','centralizing'),
  customize: V('customized','customizes','customizing'), digitize: V('digitized','digitizes','digitizing'),
  automate_: V('automated','automates','automating'), accelerate: V('accelerated','accelerates','accelerating'),
  consolidate_: V('consolidated','consolidates','consolidating'), facilitate: V('facilitated','facilitates','facilitating'),
  formulate: V('formulated','formulates','formulating'), generate: V('generated','generates','generating'),
  initiate: V('initiated','initiates','initiating'), inspect: V('inspected','inspects','inspecting'),
  install: V('installed','installs','installing'), instrument: V('instrumented','instruments','instrumenting'),
  iterate: V('iterated','iterates','iterating'), negotiate_: V('negotiated','negotiates','negotiating'),
  operate: V('operated','operates','operating'), participate: V('participated','participates','participating'),
  reconcile_: V('reconciled','reconciles','reconciling'), remediate_: V('remediated','remediates','remediating'),
  replicate: V('replicated','replicates','replicating'), simulate: V('simulated','simulates','simulating'),
  standardise: V('standardised','standardises','standardising'), transform: V('transformed','transforms','transforming'),
  upgrade: V('upgraded','upgrades','upgrading'), utilize: V('utilized','utilizes','utilizing'),
  verify: V('verified','verifies','verifying'), write_: V('wrote','writes','writing'),
  rewrite: V('rewrote','rewrites','rewriting'), rebuild: V('rebuilt','rebuilds','rebuilding'),
  redo: V('redid','redoes','redoing'), overtake: V('overtook','overtakes','overtaking'),
  withdraw: V('withdrew','withdraws','withdrawing'), overcome: V('overcame','overcomes','overcoming'),
  uphold: V('upheld','upholds','upholding'), outgrow: V('outgrew','outgrows','outgrowing'),
  // 28 Dec lane-2 (Alekya verify run 2): boost/apply/author/serve/
  // underpin were missing, so "Reduces ... and boost ...; apply ..."
  // shipped unrepaired — unknown verbs are untouched by design, so
  // the dictionary must actually contain common resume verbs.
  boost: V('boosted','boosts','boosting'), apply: V('applied','applies','applying'),
  // 28 Dec verify7: lift was missing, so "Cut ... and lifting ..."
  // was an unknown gerund and shipped unrepaired.
  lift: V('lifted','lifts','lifting'),
  // 28 Dec verify10: speed was missing, so "and speeding up
  // delivery" was an unknown gerund and shipped unrepaired.
  speed: V('sped','speeds','speeding'),
  author: V('authored','authors','authoring'), serve: V('served','serves','serving'),
  underpin: V('underpinned','underpins','underpinning'),
  enable: V('enabled','enables','enabling'), ensure: V('ensured','ensures','ensuring'),
  allow: V('allowed','allows','allowing'), help: V('helped','helps','helping'),
  work: V('worked','works','working'), focus: V('focused','focuses','focusing'),
  convert: V('converted','converts','converting'),
  specialize: V('specialized','specializes','specializing'),
  specialise: V('specialised','specialises','specialising'),
  achieve: V('achieved','achieves','achieving'),
  simplify: V('simplified','simplifies','simplifying'),
  align: V('aligned','aligns','aligning'), craft: V('crafted','crafts','crafting'),
  diagnose: V('diagnosed','diagnoses','diagnosing'),
  eliminate: V('eliminated','eliminates','eliminating'),
  minimize: V('minimized','minimizes','minimizing'),
  minimise: V('minimised','minimises','minimising'),
  maximize: V('maximized','maximizes','maximizing'),
  leverage: V('leveraged','leverages','leveraging'),
  unlock: V('unlocked','unlocks','unlocking'),
  empower: V('empowered','empowers','empowering'),
  interview: V('interviewed','interviews','interviewing'),
  hire: V('hired','hires','hiring'), engage: V('engaged','engages','engaging'),
  influence: V('influenced','influences','influencing'),
  edit: V('edited','edits','editing'),
  localize: V('localized','localizes','localizing'),
  authenticate: V('authenticated','authenticates','authenticating'),
  authorize: V('authorized','authorizes','authorizing'),
  authorise: V('authorised','authorises','authorising'),
  encrypt: V('encrypted','encrypts','encrypting'),
  decrypt: V('decrypted','decrypts','decrypting'),
  patch: V('patched','patches','patching'),
  archive: V('archived','archives','archiving'),
  ingest: V('ingested','ingests','ingesting'), parse: V('parsed','parses','parsing'),
  scrape: V('scraped','scrapes','scraping'), index: V('indexed','indexes','indexing'),
  cache: V('cached','caches','caching'), queue: V('queued','queues','queuing'),
  stream: V('streamed','streams','streaming'),
  schedule: V('scheduled','schedules','scheduling'),
  alert: V('alerted','alerts','alerting'), notify: V('notified','notifies','notifying'),
  measure: V('measured','measures','measuring'),
  benchmark: V('benchmarked','benchmarks','benchmarking'),
  tune: V('tuned','tunes','tuning'),
  calibrate: V('calibrated','calibrates','calibrating'),
  certify: V('certified','certifies','certifying'),
  comply: V('complied','complies','complying'),
  adhere: V('adhered','adheres','adhering'),
  enforce: V('enforced','enforces','enforcing'),
  assess: V('assessed','assesses','assessing'),
  evaluate: V('evaluated','evaluates','evaluating'),
  approve: V('approved','approves','approving'),
  reject: V('rejected','rejects','rejecting'),
  accept: V('accepted','accepts','accepting'),
  decline: V('declined','declines','declining'),
  submit: V('submitted','submits','submitting'),
  register: V('registered','registers','registering'),
  enroll: V('enrolled','enrolls','enrolling'),
  arrange: V('arranged','arranges','arranging'),
  organize: V('organized','organizes','organizing'),
  organise: V('organised','organises','organising'),
  plan: V('planned','plans','planning'),
  strategize: V('strategized','strategizes','strategizing'),
  sequence: V('sequenced','sequences','sequencing'),
  phase: V('phased','phases','phasing'), pilot: V('piloted','pilots','piloting'),
  release: V('released','releases','releasing'),
  execute: V('executed','executes','executing'),
  finish: V('finished','finishes','finishing'),
  close: V('closed','closes','closing'),
  double: V('doubled','doubles','doubling'), halve: V('halved','halves','halving'),
  slash: V('slashed','slashes','slashing'), trim: V('trimmed','trims','trimming'),
  shrink: V('shrank','shrinks','shrinking'),
  exceed: V('exceeded','exceeds','exceeding'),
  surpass: V('surpassed','surpasses','surpassing'),
  unify: V('unified','unifies','unifying'),
  tailor: V('tailored','tailors','tailoring'),
  curate: V('curated','curates','curating'), triage: V('triaged','triages','triaging'),
  uncover: V('uncovered','uncovers','uncovering'),
  restore: V('restored','restores','restoring'),
  recover: V('recovered','recovers','recovering'),
  prevent: V('prevented','prevents','preventing'),
  harness: V('harnessed','harnesses','harnessing'),
  equip: V('equipped','equips','equipping'),
  retain: V('retained','retains','retaining'),
  recruit: V('recruited','recruits','recruiting'),
  pitch: V('pitched','pitches','pitching'),
  provision: V('provisioned','provisions','provisioning'),
  purge: V('purged','purges','purging'), crawl: V('crawled','crawls','crawling'),
  batch: V('batched','batches','batching'),
  observe: V('observed','observes','observing'),
  govern: V('governed','governs','governing'),
  champion: V('championed','champions','championing'),
  spearhead: V('spearheaded','spearheads','spearheading'),
  orchestrate: V('orchestrated','orchestrates','orchestrating'),
  expand: V('expanded','expands','expanding'),
  extend: V('extended','extends','extending'),
  broaden: V('broadened','broadens','broadening'),
  deepen: V('deepened','deepens','deepening'),
  shorten: V('shortened','shortens','shortening'),
  widen: V('widened','widens','widening'),
  narrow: V('narrowed','narrows','narrowing'),
  tighten: V('tightened','tightens','tightening'),
  stabilize: V('stabilized','stabilizes','stabilizing'),
  normalize: V('normalized','normalizes','normalizing'),
  prioritise: V('prioritised','prioritises','prioritising'),
  centralise: V('centralised','centralises','centralising'),
  digitise: V('digitised','digitises','digitising'),
  modernise: V('modernised','modernises','modernising'),
  containerise: V('containerised','containerises','containerising'),
  customise: V('customised','customises','customising'),
  visualise: V('visualised','visualises','visualising'),
  summarize: V('summarized','summarizes','summarizing'),
  summarise: V('summarised','summarises','summarising'),
  categorize: V('categorized','categorizes','categorizing'),
  classify: V('classified','classifies','classifying'),
  label: V('labeled','labels','labeling'), tag: V('tagged','tags','tagging'),
  sort: V('sorted','sorts','sorting'), filter: V('filtered','filters','filtering'),
  rank: V('ranked','ranks','ranking'), score: V('scored','scores','scoring'),
  grade: V('graded','grades','grading'), rate: V('rated','rates','rating'),
  price: V('priced','prices','pricing'), quote: V('quoted','quotes','quoting'),
  invoice: V('invoiced','invoices','invoicing'),
  bill: V('billed','bills','billing'), charge: V('charged','charges','charging'),
  refund: V('refunded','refunds','refunding'),
  dispatch: V('dispatched','dispatches','dispatching'),
  receive: V('received','receives','receiving'),
  return: V('returned','returns','returning'),
  exchange: V('exchanged','exchanges','exchanging'),
  downgrade: V('downgraded','downgrades','downgrading'),
  sync: V('synced','syncs','syncing'), merge: V('merged','merges','merging'),
  branch: V('branched','branches','branching'),
  commit: V('committed','commits','committing'),
  revert: V('reverted','reverts','reverting'),
  compile: V('compiled','compiles','compiling'),
  lint: V('linted','lints','linting'), format: V('formatted','formats','formatting'),
  render: V('rendered','renders','rendering'),
  mock: V('mocked','mocks','mocking'), stub: V('stubbed','stubs','stubbing'),
  emulate: V('emulated','emulates','emulating'),
  clone: V('cloned','clones','cloning'), fork: V('forked','forks','forking'),
  port: V('ported','ports','porting'),
  redesign: V('redesigned','redesigns','redesigning'),
  file: V('filed','files','filing'), book: V('booked','books','booking'),
  // 28 Dec lane-3 (Alekya verify3): workflow-step verbs in the
  // "(retrieve, check relevance, generated, fallback)" list were
  // unknown, so the mixed-form list shipped unrepaired.
  check: V('checked','checks','checking'),
  retrieve: V('retrieved','retrieves','retrieving'),
  // 28 Dec verify4 completeness guard: common finite openers that
  // were missing (Contributed ...) read as "no main verb" and
  // false-flagged valid participle tails. Explicit forms only.
  contribute: V('contributed','contributes','contributing'),
  assist: V('assisted','assists','assisting'),
  pioneer: V('pioneered','pioneers','pioneering'),
  administer: V('administered','administers','administering'),
  allocate: V('allocated','allocates','allocating'),
  attest: V('attested','attests','attesting'),
  brief: V('briefed','briefs','briefing'),
  catalog: V('cataloged','catalogs','cataloging'),
  catalogue: V('catalogued','catalogues','cataloguing'),
  code: V('coded','codes','coding'),
  compose: V('composed','composes','composing'),
  compute: V('computed','computes','computing'),
  conduct: V('conducted','conducts','conducting'),
  consult: V('consulted','consults','consulting'),
  demonstrate: V('demonstrated','demonstrates','demonstrating'),
  detect: V('detected','detects','detecting'),
  determine: V('determined','determines','determining'),
  devise: V('devised','devises','devising'),
  direct: V('directed','directs','directing'),
  distribute: V('distributed','distributes','distributing'),
  embed: V('embedded','embeds','embedding'),
  enhance: V('enhanced','enhances','enhancing'),
  expedite: V('expedited','expedites','expediting'),
  guide: V('guided','guides','guiding'),
  incorporate: V('incorporated','incorporates','incorporating'),
  mitigate: V('mitigated','mitigates','mitigating'),
  modify: V('modified','modifies','modifying'),
  obtain: V('obtained','obtains','obtaining'),
  process: V('processed','processes','processing'),
  produce: V('produced','produces','producing'),
  program: V('programmed','programs','programming'),
  promote: V('promoted','promotes','promoting'),
  recommend: V('recommended','recommends','recommending'),
  record: V('recorded','records','recording'),
  regulate: V('regulated','regulates','regulating'),
  reinforce: V('reinforced','reinforces','reinforcing'),
  relocate: V('relocated','relocates','relocating'),
  represent: V('represented','represents','representing'),
  research: V('researched','researches','researching'),
  respond: V('responded','responds','responding'),
  restructure: V('restructured','restructures','restructuring'),
  revise: V('revised','revises','revising'),
  safeguard: V('safeguarded','safeguards','safeguarding'),
  select: V('selected','selects','selecting'),
  solve: V('solved','solves','solving'),
  structure: V('structured','structures','structuring'),
  supervise: V('supervised','supervises','supervising'),
  survey: V('surveyed','surveys','surveying'),
  synthesize: V('synthesized','synthesizes','synthesizing'),
  systematize: V('systematized','systematizes','systematizing'),
  update: V('updated','updates','updating'),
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
// Parenthesised step/noun lists ("(retrieve, check relevance,
// generate, fall back ...)") are owned by the comma-list lane below;
// main-clause tense passes must not re-inflect words inside them.
const insideParens = (text, idx) => {
  let depth = 0
  for (let i = 0; i < idx && i < text.length; i++) {
    if (text[i] === '(') depth++
    else if (text[i] === ')') depth = Math.max(0, depth - 1)
  }
  return depth > 0
}

// Repair tense in ONE bullet. current=true -> present; else past.
// Only dictionary verbs change. Unknown verb candidates are returned
// untouched in `unknown` so caller can send a specific instruction /
// block — code never guesses a form.
export function repairTenseBullet(bullet, { current = false } = {}) {
  const fixes = []; const unknown = []
  let b = s68(bullet)
  // 0. Noun-list / comma-list neighbour faults first (28 Dec lane-3),
  //    before tense conversion can re-inflect them the wrong way
  //    ("migration and reported jobs" -> reporting, not reports;
  //    "(retrieve, check relevance, generated, fallback)" -> base
  //    step list). Index splice, descending, dictionary forms only.
  const listFaults = [...wordFormGarbleFaults(b), ...gerundListFaults(b),
    ...commaListFaults(b), ...gerundCoordinationFaults(b, { current }),
    ...idiomWordFormFaults(b), ...infinitiveCoordinationFaults(b),
    ...participialCommaAndFaults(b), ...participialCoordinationFaults(b)]
    .sort((x, y) => y.wordIndex - x.wordIndex)
  for (const f of listFaults) {
    if (b.slice(f.wordIndex, f.wordIndex + f.word.length) !== f.word) continue
    const rep = capLike(f.word, f.replacement)
    fixes.push({ word: f.word, replacement: rep, via: f.via })
    b = b.slice(0, f.wordIndex) + rep + b.slice(f.wordIndex + f.word.length)
  }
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
  // 2. opening verb (a noun-compound subject opener — "Code
  //    splitting reduced ..." — is not a verb, never re-inflected)
  const open = nounCompoundSubjectOpener(b) ? null : b.match(/^([A-Z][a-z]+)\b/)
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
      // Paren step/noun lists are comma-list lane territory.
      if (insideParens(whole, offset)) return all
      // A gerund after and/then/comma is usually a legal participle
      // or gerund chain (", reducing errors", "applying X and
      // strengthening Y"); convert only the dictionary-certain
      // coordination fault ("applied analysis ... and strengthening").
      if (verbFormOf(verb) === 'ing'
        && !gerundCoordinationFaults(whole, { current }).some(
          (f) => f.wordIndex === offset + all.length - verb.length))
        return all
      const before = whole.slice(Math.max(0, offset - 80), offset)
      if (/\bto\s+(?:[a-z]+(?:\s*,\s*(?:and\s+)?[a-z]+)*\s*,?\s*)$/.test(before)) return all
      // Verify10: base verb coordinating a purpose infinitive after
      // a gerund adjunct ("using Copilot to accelerate development
      // and surface bottlenecks") stays base in an ended role.
      if (verbFormOf(verb) === 'base'
        && /\b(?:using|leveraging|utilizing|employing)\b[^.;]*\bto\s+[a-z]+\b[^,.;]*$/.test(before))
        return all
      // Noun compound ("and release notes") is not a verb chain.
      if (VERB_DICTIONARY[verb.toLowerCase()]
        && nounCompoundAfter(verb, whole, offset + all.length)) return all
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
      'might','must','teams','team','users','the','a','an','this','that','each','per',
      // Noun-compound modifiers (verify5): the head after them is a
      // noun ("model rebuild", "peer code reviews"), never a verb.
      'peer','code','model','forecast','query','cache','index','design',
      'report','release','build','deploy','process','document','support',
      'focus','check','plan','schedule','upgrade','downgrade','launch',
      'review','monitor','lead','write','read','run'])
    const NOUNY = new Set(['review','report','track','monitor','design','support','test',
      'prepare','reduce','partner','lead','run','use','present','track'])
    const toks = b.split(/(\s+)/)
    let prev = ''
    let parenDepth = 0
    const wordsOnly = toks.filter((t) => t.trim()).map((t) => t.replace(/[^A-Za-z]/g, '').toLowerCase())
    let wi = -1
    b = toks.map((tok) => {
      if (tok.trim()) wi++
      // infinitive scope: "to extract, clean and reconcile" stays present
      const inInfinitive = (() => { for (let j = wi - 1; j >= Math.max(0, wi - 6); j--) {
        if (wordsOnly[j] === 'to') return true
        if (!VERB_DICTIONARY[wordsOnly[j]] && wordsOnly[j] !== 'and') return false } return false })()
        // Verify10: "using Copilot to accelerate development and
        // surface ..." — the coordinated base verb is inside the
        // infinitive scope even though its object intervenes.
        || (wordsOnly[wi - 1] === 'and'
          && (() => { const win = wordsOnly.slice(Math.max(0, wi - 12), wi)
            const toAt = win.lastIndexOf('to')
            return toAt > 0 && win.slice(0, toAt).some((w) =>
              ['using', 'leveraging', 'utilizing', 'employing'].includes(w))
              && VERB_DICTIONARY[win[toAt + 1]] })())
      const m = tok.match(/^([A-Za-z]+)([.,;:)]*)$/)
      if (!m) { if (tok.trim()) prev = tok.toLowerCase()
        parenDepth = Math.max(0, parenDepth
          + (tok.match(/\(/g) || []).length - (tok.match(/\)/g) || []).length)
        return tok }
      const lw = m[1].toLowerCase()
      const inParens = parenDepth > 0
      parenDepth = Math.max(0, parenDepth
        + (tok.match(/\(/g) || []).length - (tok.match(/\)/g) || []).length)
      const isBase = !!VERB_DICTIONARY[lw] && lw !== 'cut' && lw !== 'set' && lw !== 'read'
      const guard = inParens || NOUN_PREV.has(prev) || /ed$/.test(prev) || /ing$/.test(prev)
        // Noun compound after a nominal ("relevance check reports"):
        // a noun-modifier verb after a -tion/-ence noun is a noun.
        || (NOUN_MODIFIER_VERBS.has(lw)
          && /(?:tion|sion|ment|ness|ity|ance|ence)$/.test(prev))
        || /^\d/.test(prev) || (NOUNY.has(lw) && NOUN_PREV.has(prev))
        || (NOUN_MODIFIER_VERBS.has(lw)
          && NOUN_COMPOUND_TAILS.has(wordsOnly[wi + 1] || ''))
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
// Lane D: project bullets are repair targets too (key p<proj>_<bi>,
// past tense) — before, flatBullets was roles-only, so a project
// bullet fault could never reach the writer with its exact key.
// Order roles-then-projects matches the checklist audit bullet index.
const flatBullets = (resume) => [
  ...(resume.roles || []).flatMap((role, ri) =>
    (role.bullets || []).map((text, bi) => ({ key: `${ri}_${bi}`, ri, bi,
      company: role.company || '', current: /present|current/i.test(role.dates || ''), text }))),
  ...(resume.projects || []).flatMap((proj, pi) =>
    (proj.bullets || []).map((text, bi) => ({ key: `p${pi}_${bi}`, ri: pi, bi,
      company: proj.title || 'project', current: false, text }))),
]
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
      let anyShape = false
      for (const [o, bs] of Object.entries(openers).filter(([, x]) => x.length > 3))
        for (const b of bs.slice(3)) { anyShape = true
          out.push(line(b.key, b.text,
            `opener "${o}" is used ${bs.length} times (max 3) on ${bs.map((x) => x.key).join(', ')}. Change ONLY the opening verb "${o}" on this bullet to a different accurate verb; keep every number, tool and fact identical.`)) }
      // Semicolon-share half of the shape gate: name the exact
      // semicolon bullets beyond the 50% share, not a generic shape fix.
      const expBullets = bullets.filter((b) => !b.key.startsWith('p'))
      const semi = expBullets.filter((b) => b.text.includes(';'))
      const semiExcess = semi.length - Math.floor(expBullets.length / 2)
      if (semiExcess > 0) for (const b of semi.slice(-semiExcess)) {
        anyShape = true
        const span = b.text.slice(b.text.indexOf(';'), b.text.indexOf(';') + 40)
        out.push(line(b.key, b.text,
          `semicolon bullets are ${semi.length}/${expBullets.length} (max 50%). Replace only the semicolon at "${span}..." with a comma/conjunction join; keep every number, tool and fact identical.`))
      }
      if (!anyShape) blocked.push(`[${check}] BLOCK/ADMIN: shape fail detail "${f.detail || ''}" maps to no exact opener/semicolon bullet in the current text; no generic writer brief.`)
      continue
    }
    if (/percent scope|percent measure|weak accuracy/.test(check)) {
      // Lane D: recompute the audit's exact fault bullets (accuracy %
      // with no named measure / weak approx accuracy / efficiency or
      // cleanup % with no measured thing) and name the exact percent
      // span. Before, EVERY percent bullet got the generic brief.
      const MEASURE_RE = /\b(MAPE|WAPE|RMSE|MAE|precision|recall|F1|match rate|validation rate|against actuals?|forecast error)\b/i
      let anyPercent = false
      for (const b of bullets) {
        const pct = b.text.match(/\d+(?:\.\d+)?\s*%/)?.[0]
        if (!pct) continue
        const accuracyUnmeasured = /\baccuracy\b[^.]{0,40}\d+(?:\.\d+)?\s*%|\d+(?:\.\d+)?\s*%[^.]{0,40}\baccuracy\b/i.test(b.text)
          && !MEASURE_RE.test(b.text)
        const weakAccuracy = /(?:approximately|about|~|around)\s*\d+(?:\.\d+)?\s*%\s*accuracy|accuracy[^.]{0,30}(?:approximately|about|~)\s*\d/i.test(b.text)
          && !MEASURE_RE.test(b.text)
        // Check 5 (percent scope): percent with no scope words at all
        // (audit SCOPE_RE), uptime/accuracy >=90 exempt.
        const check5Unscoped = /^5\b/.test(check)
          && !/\b(?:per|each|every)\s+(?:day|week|month|quarter|year|sprint|release)\b|\b(?:across|within|among|over|during)\b|\bfrom\s+[\d$]|\bto\s+[\d$]|\bof\s+(?:the\s+)?\d|\bmonthly\b|\bweekly\b|\bannually\b|\bannual\b/i.test(b.text)
          && !(/\buptime\b|\baccuracy\b|\bavailability\b/i.test(b.text)
            && parseFloat(pct) >= 90)
        const scopeMissing = check5Unscoped
          || (/\b(efficiency|productivity)\b/i.test(b.text)
            && !/\b(time|hours?|days?|records?|reports?|refresh|review|cycle|turnaround)\b/i.test(b.text))
          || (/\bcleanup\b/i.test(b.text)
            && !/\b(records? per|rows? per|per extract|per month|record count)\b/i.test(b.text))
        if (!accuracyUnmeasured && !weakAccuracy && !scopeMissing) continue
        anyPercent = true
        out.push(line(b.key, b.text,
          `the percent "${pct}" ${accuracyUnmeasured || weakAccuracy ? 'claims accuracy with no named measure (MAPE/precision/recall/match rate...)' : 'has no measured thing/scope named'}. Name exactly what "${pct}" measures and its scope in this bullet using only work already claimed here (e.g. "of monthly claims"); if the bullet itself does not say, drop the percent claim to a qualitative outcome. Do NOT invent a baseline, before/after, measure or new number, and touch nothing else.`))
      }
      if (!anyPercent) blocked.push(`[${check}] BLOCK/ADMIN: percent fail detail "${f.detail || ''}" maps to no exact unmeasured/unscoped percent bullet in the current text; no generic writer brief.`)
      continue
    }
    if (/repeated term|circular|keyword stuffing|template/.test(check)) {
      // Lane D: parse the audit detail's exact {bullet, repeated/word}
      // entries. Before, the first 3+ letter word of the detail string
      // (often "flag") was named as the repeated term and an arbitrary
      // first bullet was targeted when nothing matched.
      const detail = String(f.detail || '')
      const entries = [...detail.matchAll(/"bullet":(\d+)[^}]*?"(?:repeated":\[([^\]]*)\]|"word":"([^"]+)")/g)]
        .map((m) => ({ bullet: bullets[+m[1]],
          terms: m[3] ? [m[3]] : [...(m[2] || '').matchAll(/"([^"]+)"/g)].map((x) => x[1]) }))
        .filter((e) => e.bullet && e.terms.length)
      const templateWords = [...detail.matchAll(/"word":"([^"]+)","count":(\d+),"cap":(\d+)/g)]
        .map((m) => ({ word: m[1], count: +m[2], cap: +m[3] }))
      let anyRepeat = false
      for (const e of entries) { anyRepeat = true
        out.push(line(e.bullet.key, e.bullet.text,
          `exact repeated term(s) in this bullet: ${e.terms.map((t) => `"${t}"`).join(', ')}. Keep the first occurrence of each; replace/delete only the later occurrence(s) with a precise synonym or clause cut; keep numbers/tools/facts identical.`)) }
      for (const tw of templateWords) {
        const hits = bullets.filter((b) =>
          new RegExp(`\\b${tw.word}\\b`, 'i').test(b.text))
        const summaryHits = (String(resume.summary || '')
          .match(new RegExp(`\\b${tw.word}\\b`, 'gi')) || []).length
        const excess = tw.count - tw.cap
        for (const b of hits.slice(-Math.max(0, excess - summaryHits))) {
          anyRepeat = true
          out.push(line(b.key, b.text,
            `template word "${tw.word}" is used ${tw.count} times resume-wide (cap ${tw.cap}). Replace only "${tw.word}" in this bullet with a precise alternative (for/covering/in as grammar needs); keep numbers/tools/facts identical.`))
        }
      }
      if (!anyRepeat) blocked.push(`[${check}] BLOCK/ADMIN: repeated/template fail detail "${detail.slice(0, 160)}" carries no exact bullet+term the writer can target; no generic writer brief.`)
      continue
    }
    if (/joined|hyphen/.test(check)) {
      const words = [...new Set((f.detail || '').split(/[^A-Za-z-]+/)
        .filter((w) => /^[A-Za-z]{6,}$/.test(w) && !/^(flag|detail)$/i.test(w)))]
      let anyJoined = false
      for (const w of words) {
        const b = bullets.find((x) => x.text.toLowerCase().includes(w.toLowerCase()))
        if (b) { anyJoined = true; out.push(line(b.key, b.text,
          `the joined word "${w}" must be written with its correct space/hyphen (e.g. cost-containment, state-level). Change only that word.`)) }
      }
      if (!anyJoined) blocked.push(`[${check}] BLOCK/ADMIN: joined/hyphen detail "${f.detail || ''}" maps to no exact word in a bullet; no generic writer brief.`)
      continue
    }
    if (/long bullets/.test(check)) {
      for (const b of bullets.filter((x) => x.text.split(/\s+/).length > 35))
        out.push(line(b.key, b.text,
          `this bullet is ${b.text.split(/\s+/).length} words; cut it to at most 35 words by deleting trailing clauses only. Keep the number, tool and result.`))
      continue
    }
    if (/leftovers/.test(check)) {
      let anyLeftover = false
      for (const b of bullets) {
        const tokens = [...new Set((b.text.match(/\bX\s*%|\bX\s+(?:stakeholders|users|records|reports|teams|clients|members|projects|dashboards)\b|\bTBD\b|\[verify\]|\{\{|\bXXX\b|\blorem\b|\bplaceholder\b/gi) || []))]
        if (!tokens.length) continue
        anyLeftover = true
        out.push(line(b.key, b.text,
          `remove only the exact placeholder token(s) ${tokens.map((t) => `"${t}"`).join(', ')} and finish that clause with work already claimed. Do NOT invent the missing fact; if the sentence needs it, return the bullet unchanged and flag it for admin.`))
      }
      if (!anyLeftover) blocked.push(`[${check}] BLOCK/ADMIN: leftover fail maps to no exact placeholder token in a bullet (summary placeholder is code/admin); no generic writer brief. Detail: ${f.detail || ''}`)
      continue
    }
    if (/headline/.test(check)) {
      // Lane E (28 Dec 2026): the old brief was generic — "<Role> |
      // <2-3 tools proven in bullets>" named neither the role, nor
      // the proven tools, nor which headline terms were wall-only,
      // and dropped the gate detail. Compute all of it here; if no
      // role or no bullet-proven tool exists, block/admin instead
      // of sending a brief the writer can only fill by inventing.
      const headline = typeof resume.headline === 'string' ? resume.headline.trim() : ''
      const role = (typeof resume.targetRole === 'string' && resume.targetRole.trim())
        || headline.split('|')[0]?.trim()
        || resume.roles?.[0]?.title || ''
      const bulletText = bullets.map((b) => b.text.toLowerCase())
      const mentionsOf = (term) => bulletText
        .filter((t) => t.includes(String(term).toLowerCase())).length
      const wallNames = [
        ...(resume.skillsLines || []).flatMap((l) => l?.names || []),
        ...(Array.isArray(resume.skills) ? resume.skills.map((x) => (typeof x === 'string' ? x : x?.name || x?.skill || '')) : []),
      ].map((x) => String(x).trim()).filter(Boolean)
      const provenTools = [...new Set(wallNames)]
        .map((name) => ({ name, mentions: mentionsOf(name) }))
        .filter((t) => t.mentions >= 1)
        .sort((a, b) => b.mentions - a.mentions || a.name.localeCompare(b.name))
        .slice(0, 8)
      const headlineTerms = headline.split('|').map((x) => x.trim()).filter(Boolean).slice(1)
        .filter((x) => !/^open to work$/i.test(x))
      const wallOnly = headlineTerms.filter((t) => mentionsOf(t) === 0)
      const thin = headlineTerms.filter((t) => mentionsOf(t) === 1)
      const faults = []
      if (!headline) faults.push('headline is missing/empty')
      if (headline && !/\bOpen to Work\b/.test(headline)) faults.push('exact "Open to Work" is missing')
      if (headline.length > 220) faults.push(`headline is ${headline.length} chars, ${headline.length - 220} over the 220 cap`)
      if (role && headline && !headline.toLowerCase().startsWith(role.toLowerCase())) {
        faults.push(`headline does not start with the role "${role}"`)
      }
      if (wallOnly.length) faults.push(`wall-only term(s) with 0 bullet mentions: ${wallOnly.join(', ')} (they stay in the skills wall, never the headline)`)
      if (thin.length) faults.push(`thin term(s) with only 1 bullet mention: ${thin.join(', ')}`)
      if (headlineTerms.filter((t) => mentionsOf(t) >= 2).length < 2) {
        faults.push('fewer than 2 headline tools are proven in 2+ bullets')
      }
      if (f.detail) faults.push(`gate detail: ${String(f.detail).slice(0, 220)}`)
      if (!role || provenTools.length < 2) {
        blocked.push(`[${check}] BLOCK/ADMIN: headline repair brief cannot be made precise (role: ${role || 'unknown'}; bullet-proven tools found: ${provenTools.map((t) => t.name).join(', ') || 'none'}); no generic writer brief sent. Detail: ${f.detail || ''}`)
        continue
      }
      out.push(`- [headline] "${headline}"\n  FAULT: ${faults.join('; ') || check}.\n  FIX EXACTLY: rewrite ONLY the headline as "${role} | <2-3 tools chosen ONLY from this bullet-proven list: ${provenTools.map((t) => `${t.name} (${t.mentions} bullet mention${t.mentions === 1 ? '' : 's'})`).join(', ')}> | Open to Work", at most 220 characters.${wallOnly.length ? ` Remove/replace the wall-only term(s) ${wallOnly.join(', ')} — they stay in the skills wall.` : ''} No tool that is not in the proven list above, no invented title or seniority.\n  Return only {"headline": "<fixed headline>"}.`)
      continue
    }
    if (/non-English|Hinglish/.test(check)) {
      // Lane D: only bullets actually containing the named Hinglish
      // words, with the exact words per bullet (before: every bullet
      // got a translate brief).
      const HINGLISH = /\b(mera|meri|mein|hai|hain|tha|thi|karke|kiya|kiye|kaam|wala|wali|bhi|aur|nahi|bahut|accha|theek|samajh|chahiye|hota|hoti|gaya|gayi|rakha|banaya|diya|liya)\b/gi
      let anyHinglish = false
      for (const b of bullets) {
        const words = [...new Set((b.text.match(HINGLISH) || [])
          .map((w) => w.toLowerCase()))]
        if (!words.length) continue
        anyHinglish = true
        out.push(line(b.key, b.text,
          `translate only this bullet to plain professional English; the exact non-English word(s) are ${words.map((w) => `"${w}"`).join(', ')}. Every number, tool, company and fact must stay identical.`))
      }
      if (!anyHinglish) blocked.push(`[${check}] BLOCK/ADMIN: non-English fail detail "${f.detail || ''}" maps to no bullet containing those words; no generic writer brief.`)
      continue
    }
    if (/numbers agree/.test(check)) {
      // Precise only when detail names an exact bullet key + both
      // conflicting values; otherwise block/admin, never guess which
      // number the writer should change.
      const key = String(f.detail || '').match(/\[(p?\d+_\d+)\]/)?.[1]
      const target = bullets.find((b) => b.key === key)
      if (target) out.push(line(target.key, target.text,
        `numbers disagree: ${f.detail}. Make the conflicting number in this bullet match the ORIGINAL candidate number named there exactly; do not average, round up, or invent; touch nothing else.`))
      else blocked.push(`[${check}] BLOCK/ADMIN: numbers-agree detail "${f.detail || ''}" names no exact bullet key; writer cannot target it, no generic brief.`)
      continue
    }
    if (/near-copy|repeated scale/.test(check)) {
      // Map the audit pair (roles + shared bigrams) to the exact later
      // bullet carrying a shared bigram; unmapped = block/admin.
      const detail = String(f.detail || '')
      const rolesPair = detail.match(/"roles":\["([^"]+)","([^"]+)"\]/)
      const bigrams = [...detail.matchAll(/"sharedBigrams":\[([^\]]*)\]/g)]
        .flatMap((m) => [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]))
      const later = rolesPair ? bullets.filter((b) => b.company === rolesPair[2]
        && bigrams.some((bg) => bg.split(' ').every((w) =>
          new RegExp(`\\b${w}`, 'i').test(b.text)))) : []
      if (later.length) for (const b of later)
        out.push(line(b.key, b.text,
          `near-copy of a ${rolesPair[1]} bullet; shared phrase stem(s): ${bigrams.map((x) => `"${x}"`).join(', ')}. Differentiate ONLY this later bullet (${b.company}) by its own scope/tool/result already claimed here; do not copy the earlier bullet's number or claim, keep this bullet's verified numbers.`))
      else blocked.push(`[${check}] BLOCK/ADMIN: near-copy detail "${detail.slice(0, 180)}" maps to no exact later bullet; no generic writer brief.`)
      continue
    }
    if (/^detail-pointer/.test(check)) {
      // Dropped original pointers: map each exact dropped phrase to
      // the original bullet that carried it, target the same slot.
      const dropped = String(f.detail || '').match(/dropped: (\[.*\])/)?.[1]
      let pointers = []
      try { pointers = JSON.parse(dropped || '[]') } catch { pointers = [] }
      const originals = Array.isArray(resume.originalBullets)
        ? resume.originalBullets : []
      let anyPointer = false
      for (const ptr of pointers.map(String).filter(Boolean)) {
        const idx = originals.findIndex((o) =>
          String(o).toLowerCase().includes(ptr.toLowerCase()))
        const target = idx >= 0 ? bullets[idx] : null
        if (!target) continue
        anyPointer = true
        out.push(line(target.key, target.text,
          `restore the exact dropped original pointer "${ptr}" into this bullet (original: "${originals[idx]}"); weave it into the existing clause, keep every number/tool, touch no other bullet.`))
      }
      if (!anyPointer) blocked.push(`[${check}] BLOCK/ADMIN: dropped pointers ${JSON.stringify(pointers).slice(0, 180)} map to no exact original bullet slot; no generic writer brief.`)
      continue
    }
    if (/^detail-thin/.test(check)) {
      const originals = Array.isArray(resume.originalBullets)
        ? resume.originalBullets : []
      const wc = (t) => String(t || '').split(/\s+/).filter(Boolean).length
      const thin = bullets.map((b, i) => ({ b, orig: originals[i] || '',
          ratio: wc(originals[i]) ? wc(b.text) / wc(originals[i]) : 1 }))
        .filter((x) => x.orig && x.ratio < 0.9)
        .sort((a, b2) => a.ratio - b2.ratio).slice(0, 6)
      if (thin.length) for (const { b, orig, ratio } of thin)
        out.push(line(b.key, b.text,
          `this bullet is ${Math.round(ratio * 100)}% of its original length (original: "${orig}"). Restore the original detail/pointers from that exact original into this bullet; keep verified numbers/tools, invent nothing, touch no other bullet.`))
      else blocked.push(`[${check}] BLOCK/ADMIN: detail-thin fail "${f.detail || ''}" maps to no exact thin bullet vs originals; no generic writer brief.`)
      continue
    }
    if (cls?.cls === 'a') { blocked.push(`[${check}] code/dictionary repair applies (${cls.fix}); no writer call needed.`); continue }
    blocked.push(`[${check}] BLOCK/ADMIN: unmapped defect, no generic retry. Detail: ${f.detail || ''}`)
  }
  return { instructions: out, blocked, addedKeys: [...addedKeys] }
}

// ---- Final-ship tense repair (28 Dec 2026, Alekya GPT-OSS run) ------
// The quality-lane / fix-round text that actually ships can reintroduce
// a past-tense opener in a current role ("Showcased...", "Collaborated
// ...") AFTER applyFinalGuards ran, and the ship gate then only flagged
// it. This reruns dictionary repair on the FINAL bullet: opener +
// coordinated verbs in bullet style (current = base form, matching
// sibling bullets "Build/Lead/Reduce"; ended = past), plus neighbour-
// word grammar (infinitive/modal + inflected verb, auxiliary + wrong
// form, conjunction tense mismatch). Dictionary verbs only — unknown
// verbs are returned untouched in `unknown`, never blind -ed/-ing.
export function verbBaseOf(word) {
  const lw = s68(word).toLowerCase()
  if (!lw) return null
  if (VERB_DICTIONARY[lw]) return lw
  return PAST_TO_BASE[lw] || P3_TO_BASE[lw] || ING_TO_BASE[lw]
    || MALFORMED_VERBS[lw] || null
}
export function verbFormOf(word) {
  const lw = s68(word).toLowerCase()
  const base = verbBaseOf(lw)
  if (!base) return 'unknown'
  if (MALFORMED_VERBS[lw]) return 'malformed'
  const [past, p3, ing] = VERB_DICTIONARY[base] || VERB_DICTIONARY[`${base}_`]
  if (lw === base && lw === past) return 'either'
  if (lw === base) return 'base'
  if (lw === past) return 'past'
  if (lw === p3) return 'present3'
  if (lw === ing) return 'ing'
  return 'unknown'
}

const AUX_NEIGHBOUR = { has: 'past', have: 'past', had: 'past',
  is: 'ing', are: 'ing', was: 'ing', were: 'ing' }
const MODALS = ['can', 'will', 'would', 'should', 'may', 'might', 'must']

// Nominalizations (28 Dec lane-2): a base verb sitting in a NOUN list
// ("Contributed to automate, integration and TDD testing") takes its
// noun form. Dictionary-only — a verb not listed here is untouched,
// never blind -tion/-ing derivation.
export const NOMINALIZATIONS = {
  automate: 'automation', integrate: 'integration', migrate: 'migration',
  validate: 'validation', test: 'testing', monitor: 'monitoring',
  report: 'reporting', deploy: 'deployment', develop: 'development',
  implement: 'implementation', optimize: 'optimization',
  optimise: 'optimisation', analyze: 'analysis', analyse: 'analysis',
  manage: 'management', design: 'design', build: 'build',
  configure: 'configuration', consolidate: 'consolidation',
  coordinate: 'coordination', document: 'documentation',
  train: 'training', onboard: 'onboarding', review: 'review',
  audit: 'audit', support: 'support', plan: 'planning',
  release: 'release', launch: 'launch', deliver: 'delivery',
  transform: 'transformation', modernize: 'modernization',
  modernise: 'modernisation', streamline: 'streamlining',
  refactor: 'refactoring', scale: 'scaling', secure: 'security',
  remediate: 'remediation', extract: 'extraction', clean: 'cleaning',
  reconcile: 'reconciliation', forecast: 'forecasting',
  prioritize: 'prioritization', prioritise: 'prioritisation',
  standardize: 'standardization', standardise: 'standardisation',
  centralize: 'centralization', digitize: 'digitization',
  containerize: 'containerization', customize: 'customization',
  visualize: 'visualization', quantify: 'quantification',
  facilitate: 'facilitation', generate: 'generation',
  initiate: 'initiation', operate: 'operations', verify: 'verification',
  certify: 'certification', evaluate: 'evaluation', assess: 'assessment',
  approve: 'approval', recruit: 'recruitment', retain: 'retention',
  engage: 'engagement', localize: 'localization',
  authenticate: 'authentication', authorize: 'authorization',
  encrypt: 'encryption', ingest: 'ingestion', schedule: 'scheduling',
  measure: 'measurement', benchmark: 'benchmarking',
  calibrate: 'calibration', enforce: 'enforcement',
  govern: 'governance', comply: 'compliance', archive: 'archiving',
  patch: 'patching', upgrade: 'upgrade', downgrade: 'downgrade',
  provision: 'provisioning', orchestrate: 'orchestration',
  champion: 'championing', spearhead: 'spearheading',
}
// Noun-compound tails: "<base verb> <tail>" is a noun phrase, not a
// verb chain ("and release notes", "and focus areas", "and design
// reviews") — never tense-convert the first word. Verb use takes a
// determiner/object/adverb instead ("and release features weekly").
const NOUN_COMPOUND_TAILS = new Set(('notes note areas area groups group plans plan '
  + 'reports report reviews review process workflows workflow management strategy '
  + 'strategies framework frameworks system systems tool tools platform platforms '
  + 'program programs project projects initiative initiatives effort efforts work '
  + 'activities activity sessions session meetings meeting training documentation '
  + 'testing development engineering design analysis analytics data quality '
  + 'performance operations support service services delivery execution readiness '
  + 'maturity excellence transformation modernization migration integration '
  + 'automation roadmap roadmaps backlog backlogs pipeline pipelines dashboard '
  + 'dashboards model models accuracy forecast forecasts accuracy '
  // Word-form garble heads (28 Dec verify5): a clean noun compound
  // ("test coverage", "code reviews", "report generation") is never
  // re-inflected by coordinated/token tense passes.
  + 'coverage splitting generation execution invalidation optimization '
  + 'structure ownership freeze trail trails log logs drift replica '
  + 'replicas access time times failure failures script scripts case '
  + 'cases suite suites strategy environment environments template '
  + 'templates scheduling delivery pattern patterns document documents '
  + 'specification specifications decision decisions readiness cycle '
  + 'cycles checklist board boards hit hits miss misses layer scan '
  + 'scans rebuild training evaluation improvement mapping processing '
  + 'classification extraction retrieval serving inference warming '
  + 'eviction fragmentation maintenance latency builder logic horizon '
  + 'error mining adherence evidence finding findings gate gates path '
  + 'frequency workflow workflows queue ticket tickets result results '
  + 'configuration tool tools system systems framework frameworks '
  + 'checklist gate gates book books').split(' '))
// Only verbs commonly used as noun modifiers get the compound guard:
// "and design reviews" (noun phrase) vs "then lead reviews" (verb +
// object) — lead/run/build/manage are verb-first and always convert.
const NOUN_MODIFIER_VERBS = new Set(('design release focus test support work plan check '
  + 'partner interview dispatch audit review book file charge bill price quote '
  + 'rate grade score rank filter sort tag label cache index patch archive alert '
  + 'measure tune hire pitch batch stream queue merge branch commit format render '
  + 'mock stub clone fork port sync return exchange receive refund invoice '
  + 'schedule cost track report code query model forecast process document '
  + 'deploy upgrade downgrade launch monitor').split(' '))
const nounCompoundAfter = (verb, text, endIdx) => {
  if (!NOUN_MODIFIER_VERBS.has(s68(verb).toLowerCase())) return false
  const next = text.slice(endIdx).trim().match(/^([A-Za-z][A-Za-z-]*)/)?.[1]?.toLowerCase() || ''
  return NOUN_COMPOUND_TAILS.has(next)
}
// ---- Word-form garble (28 Dec verify5) ------------------------------
// "codes splitting" / "peer coded reviews" shipped: the writer
// inflected the NOUN MODIFIER of a compound as if it were the verb.
// Dictionary-first repair: only an explicit modifier->head compound
// in this table is ever touched, the replacement is the dictionary
// base (noun) form, and the neighbour context must prove a noun
// phrase — a subject pronoun/noun before it ("She codes splitting
// logic", "team codes ...") or a determiner before a past form
// ("the coded reviews", a participle adjective) stays untouched.
// Unknown compounds are untouched; no blind -s/-ed stripping, and a
// same-base nominalization ("automates automation") is ambiguous
// and deliberately not in the table.
const GARBLE_HEADS = (s) => new Set(s.split(' '))
export const NOUN_COMPOUND_GARBLE = {
  code: GARBLE_HEADS('splitting review reviews coverage quality generation refactoring formatting linting testing deployment documentation structure ownership freeze'),
  test: GARBLE_HEADS('coverage execution automation case cases plan plans report reports result results suite suites data strategy environment environments design framework frameworks'),
  report: GARBLE_HEADS('generation automation delivery scheduling template templates dashboard dashboards design logic builder'),
  design: GARBLE_HEADS('review reviews pattern patterns document documents system systems specification specifications decision decisions process framework frameworks'),
  release: GARBLE_HEADS('note notes management cycle cycles process plan plans readiness pipeline pipelines schedule schedules'),
  build: GARBLE_HEADS('pipeline pipelines automation process time times failure failures script scripts system systems configuration tool tools'),
  cache: GARBLE_HEADS('hit hits miss misses invalidation layer strategy warming eviction'),
  index: GARBLE_HEADS('scan scans rebuild design maintenance fragmentation'),
  query: GARBLE_HEADS('optimization performance plan plans execution tuning latency builder'),
  model: GARBLE_HEADS('training accuracy performance deployment evaluation drift serving registry monitoring inference'),
  forecast: GARBLE_HEADS('accuracy model models report reports error horizon'),
  process: GARBLE_HEADS('improvement automation mapping documentation design mining optimization'),
  document: GARBLE_HEADS('management generation processing classification extraction storage retrieval'),
  deploy: GARBLE_HEADS('pipeline pipelines process automation script scripts frequency strategy checklist'),
  support: GARBLE_HEADS('ticket tickets queue process team teams documentation workflow workflows operations'),
  audit: GARBLE_HEADS('trail trails log logs process report reports readiness evidence finding findings'),
  focus: GARBLE_HEADS('area areas group groups'),
  check: GARBLE_HEADS('list point points gate gates'),
  plan: GARBLE_HEADS('document documents review reviews'),
  schedule: GARBLE_HEADS('management optimization adherence'),
  upgrade: GARBLE_HEADS('process plan plans path strategy'),
  downgrade: GARBLE_HEADS('process plan plans path'),
  launch: GARBLE_HEADS('plan plans process readiness checklist strategy'),
  review: GARBLE_HEADS('process cycle cycles meeting meetings board boards checklist gate gates'),
  monitor: GARBLE_HEADS('dashboard dashboards alert alerts system systems'),
  lead: GARBLE_HEADS('time times'),
  write: GARBLE_HEADS('access'),
  read: GARBLE_HEADS('access replica replicas'),
  run: GARBLE_HEADS('book books'),
}
// Past-form modifier is a participle adjective in most compounds
// ("built pipelines", "automated tests", "designed systems" are
// clean); only these explicit compounds take the noun form, and
// only in a proven noun-phrase neighbour context.
export const PAST_COMPOUND_GARBLE = {
  code: GARBLE_HEADS('splitting review reviews coverage quality generation refactoring formatting linting testing'),
  test: GARBLE_HEADS('coverage execution automation case cases suite suites'),
  design: GARBLE_HEADS('review reviews pattern patterns document documents specification specifications'),
  report: GARBLE_HEADS('generation automation delivery scheduling template templates'),
}
const GARBLE_PREV_OK = new Set(('through via with for of in on by to from into '
  + 'over under per as the a an this that these those each every and then or '
  + 'peer manual weekly monthly daily annual regular ongoing continuous '
  + 'has have had is are was were be been can will would should may might '
  + 'must using').split(' '))
const GARBLE_PRONOUNS = new Set('she he they it we you i who'.split(' '))
const wordTokens = (text) => [...s68(text).matchAll(/\b([A-Za-z][A-Za-z'-]*)\b/g)]
  .map((m) => ({ word: m[1], lower: m[1].toLowerCase(), index: m.index }))
// Clean noun-compound subject at the opener ("Code splitting reduced
// bundle size", "Test coverage rose"): base modifier + table head +
// a finite verb after the head. Tense passes must not re-inflect it.
export function nounCompoundSubjectOpener(text) {
  const toks = wordTokens(text)
  if (toks.length < 3) return false
  const [first, head, next] = toks
  if (verbFormOf(first.word) !== 'base') return false
  if (!NOUN_COMPOUND_GARBLE[first.lower]?.has(head.lower)) return false
  return ['past', 'present3', 'either'].includes(verbFormOf(next.word))
    || ['is', 'are', 'was', 'were', 'has', 'have', 'had'].includes(next.lower)
}
export function wordFormGarbleFaults(text) {
  const t = s68(text)
  const toks = wordTokens(t)
  const faults = []
  for (let i = 0; i < toks.length - 1; i++) {
    const tok = toks[i]
    const head = toks[i + 1]
    const base = verbBaseOf(tok.word)
    if (!base || !NOUN_COMPOUND_GARBLE[base]?.has(head.lower)) continue
    const form = verbFormOf(tok.word)
    if (form !== 'present3' && form !== 'past') continue
    if (form === 'past' && !PAST_COMPOUND_GARBLE[base]?.has(head.lower)) continue
    // Modifier and head must be adjacent (space or hyphen compound).
    const between = t.slice(tok.index + tok.word.length, head.index)
    if (!/^(\s+|-)$/.test(between)) continue
    if (/^[A-Z]{2,}$/.test(head.word)) continue // acronym head, not a compound
    if (i === 0) {
      // Opener garble only when the compound is the subject: a
      // finite verb after the head ("Codes splitting reduced ...",
      // "Tests coverage rose ..."). A present3 verb opener with an
      // object ("Codes splitting logic to cut ...") stays.
      const next = toks[i + 2]
      const subjectShape = form === 'present3' && next
        && (['past', 'present3', 'either'].includes(verbFormOf(next.word))
          || ['is', 'are', 'was', 'were', 'has', 'have', 'had'].includes(next.lower))
      if (!subjectShape) continue
    } else {
      const prev = toks[i - 1]
      if (GARBLE_PRONOUNS.has(prev.lower)) continue
      const punctBefore = /[,;:(\/]\s*$/.test(t.slice(0, tok.index))
      if (form === 'past') {
        // Coordinated/participle past stays a verb: "and coded
        // reviews", ", coded reviews", "the coded reviews".
        if (punctBefore) continue
        if (['and', 'then', 'or', 'the', 'a', 'an', 'this', 'that',
          'these', 'those'].includes(prev.lower)) continue
      }
      const prevOk = punctBefore && form === 'present3'
        || GARBLE_PREV_OK.has(prev.lower)
        || verbFormOf(prev.word) !== 'unknown'
      // An unknown neighbour is a possible subject noun ("team
      // codes splitting logic") — ambiguous, untouched.
      if (!prevOk) continue
    }
    faults.push({ word: tok.word, neighbour: head.word, base,
      replacement: base, index: tok.index, wordIndex: tok.index,
      via: 'dictionary-neighbour-word-form-garble' })
  }
  return faults
}
export function repairWordFormGarble(text) {
  let b = s68(text)
  const fixes = []
  const faults = wordFormGarbleFaults(b)
    .sort((x, y) => y.wordIndex - x.wordIndex)
  for (const f of faults) {
    if (b.slice(f.wordIndex, f.wordIndex + f.word.length) !== f.word) continue
    const rep = capLike(f.word, f.replacement)
    fixes.push({ word: f.word, replacement: rep, via: f.via })
    b = b.slice(0, f.wordIndex) + rep + b.slice(f.wordIndex + f.word.length)
  }
  return { text: b, fixes: fixes.reverse() }
}
const NOUNY_SUFFIX = /(?:tion|sion|ing|ment|ness|ity|ance|ence)$/
// "<noun/gerund> and <past verb>" with no object after the verb
// ("for testing and monitored, used Copilot", "validation, migration
// and reported across stores"): the past verb is really the next
// noun-list item, so it takes the -ing form (monitoring/reporting).
// With an object ("migration and reported results to leadership")
// it is a real verb phrase and stays untouched.
export function gerundListFaults(text) {
  const t = s68(text)
  const noObject = [...t.matchAll(/\b([A-Za-z][A-Za-z-]*)\s*,?\s+and\s+([a-z][a-z'-]*)\b(?=\s*(?:[,.;)]|$|\b(?:across|for|in|on|to|with|through|via|using)\b))/gi)]
    .filter((m) => NOUNY_SUFFIX.test(m[1].toLowerCase())
      && verbFormOf(m[2]) === 'past'
      && verbForm(verbBaseOf(m[2]), 'ing'))
    .map((m) => ({ word: m[2], neighbour: m[1],
      replacement: verbForm(verbBaseOf(m[2]), 'ing'), index: m.index,
      wordIndex: m.index + m[0].length - m[2].length,
      via: 'dictionary-neighbour-gerund-list' }))
  // Lane-3 object variant (Alekya verify3): "Automated data
  // validation, migration and reported jobs across MongoDB stores"
  // — a comma list of nominals (validation, migration) makes the
  // past verb the next noun-list item, so it takes the gerund even
  // with an object ("reporting jobs"). The comma list is the guard:
  // without it ("Led data migration and reported results to
  // leadership") the past verb is a real verb phrase and stays;
  // an Oxford comma before "and" also signals a verb chain and
  // never matches. Object must be a plain lowercase noun, not a
  // determiner/preposition/capitalised name or another verb form
  // ("reported reports" is a verb phrase, untouched).
  const OBJECT_STOP = new Set(('the a an this that these those each every '
    + 'across for in on to with through via using and or but by from at '
    + 'into over under per as is are was were be been has have had').split(' '))
  const withObject = [...t.matchAll(/\b([A-Za-z][A-Za-z-]*)\s*,\s*([A-Za-z][A-Za-z-]*)\s+and\s+([a-z][a-z'-]*)\s+([a-z][a-z-]*)\b/g)]
    .filter((m) => NOUNY_SUFFIX.test(m[1].toLowerCase())
      && NOUNY_SUFFIX.test(m[2].toLowerCase())
      && verbFormOf(m[3]) === 'past'
      && verbForm(verbBaseOf(m[3]), 'ing')
      && !OBJECT_STOP.has(m[4].toLowerCase())
      && verbFormOf(m[4]) === 'unknown')
    .map((m) => ({ word: m[3], neighbour: m[2],
      replacement: verbForm(verbBaseOf(m[3]), 'ing'), index: m.index,
      wordIndex: m.index + m[0].indexOf(m[3], m[0].indexOf(' and ')),
      via: 'dictionary-neighbour-gerund-list' }))
  const seen = new Set()
  return [...noObject, ...withObject].filter((f) => {
    if (seen.has(f.wordIndex)) return false
    seen.add(f.wordIndex); return true })
}
// Lane-3 comma step list (Alekya verify3): a parenthesised workflow
// list mixing base step verbs with a past/present3 item or the noun
// "fallback" — "(retrieve, check relevance, generated, fallback)"
// -> "(retrieve, check relevance, generate, fall back)". Only
// dictionary-certain: at least two items must already start with a
// base-form dictionary verb (one of them not a noun-modifier verb,
// so "(design, build, ...)" noun lists stay), items are short step
// phrases, -ing items are never converted (gerund noun is legal),
// unknown items are untouched. "fallback" -> "fall back" is an
// explicit table entry for this list context only, never a suffix
// derivation; a noun list "(validation, migration, reporting)" and
// a participle list "(generated reports, validated data)" have no
// base-verb majority and stay clean.
export function commaListFaults(text) {
  const t = s68(text)
  const faults = []
  for (const group of t.matchAll(/\(([^()]*)\)/g)) {
    const inner = group[1]
    if (/[.;:]/.test(inner)) continue
    const items = []
    let cursor = group.index + 1
    for (const raw of inner.split(',')) {
      items.push({ raw, start: cursor })
      cursor += raw.length + 1
    }
    if (items.length < 3) continue
    const parsed = items.map(({ raw, start }) => {
      const lead = raw.match(/^\s*/)[0].length
      const word = raw.trim().match(/^([A-Za-z][A-Za-z'-]*)/)?.[1] || ''
      return { raw: raw.trim(), word, wordIndex: start + lead,
        words: raw.trim() ? raw.trim().split(/\s+/).length : 0,
        form: verbFormOf(word) }
    })
    if (parsed.some((p) => !p.word || p.words > 5)) continue
    const baseItems = parsed.filter((p) => p.form === 'base')
    const pastItems = parsed.filter((p) =>
      p.form === 'past' || p.form === 'present3' || p.form === 'malformed')
    if (baseItems.length < 2 || baseItems.length < pastItems.length) continue
    if (!baseItems.some((p) => !NOUN_MODIFIER_VERBS.has(p.word.toLowerCase())))
      continue
    for (const p of pastItems)
      faults.push({ word: p.word, neighbour: baseItems[0].word,
        replacement: verbBaseOf(p.word), index: p.wordIndex,
        wordIndex: p.wordIndex, via: 'dictionary-neighbour-comma-list' })
    for (const p of parsed)
      if (/^fall-?back$/i.test(p.raw))
        faults.push({ word: p.word, neighbour: baseItems[0].word,
          replacement: 'fall back', index: p.wordIndex,
          wordIndex: p.wordIndex, via: 'dictionary-neighbour-comma-list' })
  }
  return faults
}
// Lane-3 gerund coordination (Alekya verify3): "applied root-cause
// analysis to defects and strengthening QA coverage" — a clause
// segment that starts with a dictionary verb phrase (past/base/
// present3 + object) cannot coordinate with a gerund; the gerund
// takes the segment verb's form ("and strengthened"). Legal gerund
// chains stay: a gerund earlier in the segment governs ("applying
// analysis and strengthening coverage", ", reducing errors and
// improving speed"), a preposition-governed noun list stays
// ("Contributed to automation and strengthening ...", "Focus on
// testing and strengthening ..."), a single nominal object stays a
// noun list ("Lead migration and reporting jobs"), and an
// infinitive in the segment makes attachment ambiguous, so it is
// left alone. Unknown gerunds are untouched.
export function gerundCoordinationFaults(text, { current = null } = {}) {
  const t = s68(text)
  const faults = []
  for (const m of t.matchAll(/\b(and|then)\s+([a-z][a-z'-]*)\b/gi)) {
    const verb = m[2]
    if (verbFormOf(verb) !== 'ing') continue
    const wordIndex = m.index + m[0].length - verb.length
    if (insideParens(t, m.index)) continue
    // Sentence/clause boundary only: a decimal point in a baseline
    // ("down to about 1.5 seconds from about 2.5") or a thousands
    // comma is not a segment break (verify7 "Cut ... and lifting").
    let segStart = 0
    for (const b of t.slice(0, m.index).matchAll(/[.;,]\s+/g))
      segStart = b.index + b[0].length
    const segment = t.slice(segStart, m.index).trim()
    const words = segment.split(/\s+/).filter(Boolean)
      .map((w) => w.replace(/^[^A-Za-z]+|[^A-Za-z'-]+$/g, ''))
    if (words.length < 2) continue
    const headForm = verbFormOf(words[0])
    // Verify7: an either-form head ("Cut ... and lifting ...", cut =
    // base = past) is ambiguous without role context — only fault it
    // when the caller states current/ended, then match that tense.
    if (headForm === 'either' && current === null) continue
    if (!['past', 'base', 'present3', 'either'].includes(headForm)) continue
    if (/^(to|for|on|by|with|through|via)$/i.test(words[1])) continue
    if (words.length === 2 && NOUNY_SUFFIX.test(words[1].toLowerCase()))
      continue
    if (words.slice(1).some((w) => verbFormOf(w) === 'ing')) continue
    if (words.some((w, i) => w.toLowerCase() === 'to'
      && verbFormOf(words[i + 1] || '') === 'base')) continue
    const expectedForm = headForm === 'either'
      ? (current ? 'base' : 'past') : headForm
    const replacement = verbForm(verbBaseOf(verb), expectedForm)
    if (!replacement || replacement === verb.toLowerCase()) continue
    faults.push({ word: verb, neighbour: words[0], replacement, expectedForm,
      index: m.index, wordIndex,
      via: 'dictionary-neighbour-gerund-coordination' })
  }
  return faults
}
// Idiom word-form faults (28 Dec verify7): explicit neighbour
// constructions only, dictionary replacement, never suffix rules.
//  - "faithful to approve designs": approve is an attributive
//    participle adjective here (approved designs), not an infinitive;
//    a purpose infinitive ("asked to approve designs") has no
//    faithful/true neighbour and stays untouched.
//  - "deliver features on scheduled and reduced ...": the idiom is
//    the noun "on schedule"; "scheduled" is only garble when no noun
//    follows it ("on scheduled maintenance" is a legal adjective).
export function idiomWordFormFaults(text) {
  const t = s68(text)
  const faults = []
  for (const m of t.matchAll(/\b(faithful|true)\s+to\s+(approve)\s+(designs?|mockups?|wireframes?|specifications?|specs?|requirements?|plans?|prototypes?)\b/gi))
    faults.push({ word: m[2], neighbour: m[3], replacement: 'approved',
      index: m.index, wordIndex: m.index + m[0].toLowerCase().indexOf(m[2].toLowerCase()),
      via: 'dictionary-neighbour-idiom-word-form' })
  for (const m of t.matchAll(/\bon\s+(scheduled)(?=\s+(?:and|but)\b|\s*[,.;)]|\s*$)/gi))
    faults.push({ word: m[1], neighbour: 'on', replacement: 'schedule',
      index: m.index, wordIndex: m.index + m[0].toLowerCase().indexOf(m[1].toLowerCase()),
      via: 'dictionary-neighbour-idiom-word-form' })
  return faults
}
// Verify10 Lane B grammar (Alekya exp_002_b07): an instrumental
// gerund adjunct governing a purpose infinitive — "using Microsoft
// Copilot to accelerate development and surfaced performance
// bottlenecks" — coordinates the infinitive, so the second verb
// takes the base form parallel to "accelerate" ("and surface"),
// never the past/present3 form. Dictionary-certain only: the
// adjunct head is using/leveraging/utilizing/employing, the
// infinitive verb is a dictionary base form, the object between
// infinitive and "and" is short with no comma (a comma before
// "and" makes it main-clause coordination and stays untouched),
// and the coordinated verb is a dictionary past/present3/malformed
// form. A purpose infinitive after a finite main verb ("Built
// tooling to speed reviews and shipped it") has no gerund adjunct
// and is a real verb chain — untouched. Unknown verbs untouched.
export function infinitiveCoordinationFaults(text) {
  const t = s68(text)
  const faults = []
  for (const m of t.matchAll(/\b(using|leveraging|utilizing|employing)\b([^.;]*?)\bto\s+([a-z][a-z'-]*)\b([^,.;]*?)\s+and\s+([a-z][a-z'-]*)\b/gi)) {
    if (insideParens(t, m.index)) continue
    const adjunctWords = m[2].trim().split(/\s+/).filter(Boolean)
    if (adjunctWords.length > 8) continue
    if (verbFormOf(m[3]) !== 'base') continue
    const objectWords = m[4].trim().split(/\s+/).filter(Boolean)
    if (objectWords.length < 1 || objectWords.length > 6) continue
    if (objectWords.some((w) => /^(and|then|to)$/i.test(w))) continue
    const verb = m[5]
    if (!['past', 'present3', 'malformed'].includes(verbFormOf(verb))) continue
    const replacement = verbBaseOf(verb)
    if (!replacement || replacement === verb.toLowerCase()) continue
    faults.push({ word: verb, neighbour: m[3], replacement,
      index: m.index, wordIndex: m.index + m[0].length - verb.length,
      via: 'dictionary-neighbour-infinitive-coordination' })
  }
  return faults
}
// Verify10 Lane B grammar (Alekya exp_002_b03): a comma-set
// instrumental adjunct stranded before a result gerund —
// "...designers, using JavaScript, and speeding up delivery" —
// the comma before "and" breaks the participial chain; dropping
// it joins the participles ("using JavaScript and speeding up
// delivery"). Dictionary-certain only: adjunct head is
// using/leveraging/utilizing/employing with a short tool object
// (no verb, no inner comma), and the coordinated word is a
// dictionary gerund. A result-participle list ("reducing errors,
// and improving speed"), an Oxford noun list ("React, Redux, and
// Next.js"), and unknown gerunds stay untouched.
export function participialCommaAndFaults(text) {
  const t = s68(text)
  const faults = []
  for (const m of t.matchAll(/,\s+(using|leveraging|utilizing|employing)\s+([^,.;]+?)(,\s+and\s+)([a-z][a-z'-]*)\b/gi)) {
    if (insideParens(t, m.index)) continue
    const objectWords = m[2].trim().split(/\s+/).filter(Boolean)
    if (objectWords.length < 1 || objectWords.length > 4) continue
    if (objectWords.some((w) => verbFormOf(w.replace(/[^A-Za-z'-]/g, ''))
      !== 'unknown')) continue
    const gerund = m[4]
    if (verbFormOf(gerund) !== 'ing') continue
    const commaIndex = m.index + m[0].indexOf(m[3])
    faults.push({ word: t.slice(commaIndex,
        commaIndex + m[3].length + gerund.length), neighbour: m[1],
      replacement: ` and ${gerund}`, gerund,
      index: m.index, wordIndex: commaIndex,
      via: 'dictionary-neighbour-participial-comma-and' })
  }
  return faults
}
// Verify11 Lane B grammar (Alekya exp_002_b05): a comma-set
// participial result clause coordinating a finite verb —
// "optimized 30+ MongoDB queries ..., cutting query response
// times by 25% and boosted scalability" — shipped clean because
// "boosted" is past in an ended role, so every tense lane passed
// it. Inside the participial clause the coordinated verb must
// stay a gerund ("and boosting scalability"), whatever the role
// tense. Dictionary-certain only: the clause segment (after the
// last , ; . boundary, or a by/while/through gerund adjunct)
// OPENS with a dictionary gerund, no finite verb or infinitive
// intervenes, there is no comma before "and" (", cutting times,
// and boosted scalability" can coordinate the main clause and
// stays), and the coordinated word is a dictionary
// past/present3/base/malformed form with an object after it.
// Legal chains stay: ", cutting times and improving speed",
// finite chains ("Cut latency and boosted efficiency" — no
// gerund clause head), a new clause ("and it boosted ..."),
// hyphenated adjectives ("cutting-edge ... and boosted"), and
// unknown verbs are never guessed.
export function participialCoordinationFaults(text) {
  const t = s68(text)
  const faults = []
  for (const m of t.matchAll(/\b(and|then)\s+([a-z][a-z'-]*)\b/gi)) {
    const verb = m[2]
    if (!['past', 'present3', 'base', 'malformed']
      .includes(verbFormOf(verb))) continue
    const wordIndex = m.index + m[0].length - verb.length
    if (insideParens(t, m.index)) continue
    // Comma before "and" = main-clause coordination is available.
    if (/,\s*$/.test(t.slice(0, m.index))) continue
    // Object after the coordinated verb (a bare tail word can be
    // a noun-list item, not a verb phrase).
    const after = t.slice(m.index + m[0].length).trim()
      .match(/^([A-Za-z][A-Za-z'-]*)/)?.[1] || ''
    if (!after || /^(and|then|or|but|to|for|with|across|in|on|by)$/i
      .test(after)) continue
    if (verbFormOf(after) === 'ing') continue
    // Clause segment before "and": last , ; . boundary (a decimal
    // point in a baseline is not a boundary).
    let segStart = 0
    for (const b of t.slice(0, m.index).matchAll(/[,;]\s+|(?<!\d)\.\s+/g))
      segStart = b.index + b[0].length
    let segment = t.slice(segStart, m.index).trim()
    // Gerund adjunct without a comma: "by cutting X and boosted Y",
    // "while cutting X and boosted Y" — the adjunct head governs.
    const adjunct = segment.match(
      /\b(?:by|while|through|via)\s+([a-z][a-z'-]*)\b([^.;]*)$/i)
    let head = null
    let body = segment
    if (adjunct && verbFormOf(adjunct[1]) === 'ing'
      && !segment.slice(0, adjunct.index).includes(',')) {
      head = adjunct[1]; body = adjunct[2]
    } else {
      const words = segment.split(/\s+/).filter(Boolean)
        .map((w) => w.replace(/^[^A-Za-z]+|[^A-Za-z'-]+$/g, ''))
      // Segment must OPEN with the gerund: a finite head means the
      // "and" verb coordinates the main clause ("optimized queries
      // cutting times and boosted scalability" without the comma
      // is still the participial reading only when comma-set, so
      // the no-comma form stays untouched — ambiguous attachment).
      if (!words.length || verbFormOf(words[0]) !== 'ing') continue
      if (segStart === 0) continue // bullet opener: incomplete lane owns it
      head = words[0]; body = words.slice(1).join(' ')
    }
    // "helping deliver features on schedule and reduced defects":
    // helping/assisting govern a bare infinitive, so the finite
    // verb can coordinate the main clause — ambiguous, untouched
    // (verify7 lock).
    if (/^(helping|assisting)$/i.test(head)
      && verbFormOf(body.trim().split(/\s+/)[0] || '') === 'base') continue
    const bodyWords = body.split(/\s+/).filter(Boolean)
      .map((w) => w.replace(/^[^A-Za-z]+|[^A-Za-z'-]+$/g, ''))
    if (!bodyWords.length || bodyWords.length > 12) continue
    // A finite verb / infinitive / relative clause inside the
    // segment makes attachment ambiguous — leave it alone.
    // Past/malformed only: a present3-shaped noun in the object
    // ("cutting costs and boosted morale") is not a finite verb.
    if (bodyWords.some((w, i) => ['past', 'malformed']
        .includes(verbFormOf(w))
      || (w.toLowerCase() === 'to'
        && verbFormOf(bodyWords[i + 1] || '') === 'base')
      || /^(that|which|who)$/i.test(w))) continue
    const replacement = verbForm(verbBaseOf(verb), 'ing')
    if (!replacement || replacement === verb.toLowerCase()) continue
    faults.push({ word: verb, neighbour: head, replacement,
      expectedForm: 'ing', index: m.index, wordIndex,
      via: 'dictionary-neighbour-participial-coordination' })
  }
  return faults
}
export function repairIdiomWordForms(text) {
  let b = s68(text)
  const fixes = []
  for (const f of idiomWordFormFaults(b).sort((x, y) => y.wordIndex - x.wordIndex)) {
    if (b.slice(f.wordIndex, f.wordIndex + f.word.length) !== f.word) continue
    const rep = capLike(f.word, f.replacement)
    fixes.push({ word: f.word, replacement: rep, via: f.via })
    b = b.slice(0, f.wordIndex) + rep + b.slice(f.wordIndex + f.word.length)
  }
  return { text: b, fixes: fixes.reverse() }
}
// ---- Incomplete / truncated bullet guards (28 Dec verify4) --------
// "Securing the new CMS microservices with Spring Security, JWT-based
// authentication, and method-level authorization, replacing OpenText's
// legacy session-based model." shipped clean: a dangling -ing opener
// plus a ", replacing ..." participle tail and NO finite main verb.
// A valid participle AFTER a main verb ("Secure ... , replacing ...",
// "Built dashboards, reducing errors") is legal and stays untouched.
// Dictionary-first: a dictionary -ing opener converts to the base
// form (current) / past form (ended) and the participle tail stays;
// an unknown -ing opener or a noun head is never guessed — the caller
// rolls back to the original bullet and flags it. Truncated bullets
// (ellipsis / mid-word cut, dangling conjunction or preposition,
// unclosed parenthesis, trailing comma/colon, cut ", <verb-ing>"
// clause) are never completed by guessing: rollback + flag, or an
// honest remaining issue when no original is available.
const DANGLING_END_WORDS = new Set(('and or but nor with for to of in on at by '
  + 'from through via into over under per as than that which who whom whose '
  + 'the a an is are was were be been being has have had can will would '
  + 'should may might must including using').split(' '))
export function truncatedBulletIssue(text) {
  const t = s68(text).trim()
  if (!t) return null
  const mk = (word, why) => ({ type: 'truncated_bullet',
    subtype: 'truncated_bullet', word, expected: 'complete bullet',
    repairable: false, replacement: null,
    detail: `bullet is truncated (${why}): "${t}"`,
    fix: 'Restore the original bullet and flag for admin; never guess the missing ending.' })
  if (/(?:\.\.\.|…)\s*["')\]]*\s*$/.test(t))
    return mk(t.match(/([A-Za-z][A-Za-z'-]*)(?:\.\.\.|…)/)?.[1] || '...',
      'ends mid-word / with an ellipsis')
  const opens = (t.match(/\(/g) || []).length
  const closes = (t.match(/\)/g) || []).length
  if (opens > closes) return mk('(', 'unclosed parenthesis / clause')
  if ((t.match(/\[/g) || []).length > (t.match(/\]/g) || []).length)
    return mk('[', 'unclosed bracket / clause')
  if (/[,;:(\/]\s*$/.test(t) || /\s[-–—]\s*$/.test(t))
    return mk(t.slice(-1), 'ends on a comma/colon/dash with the clause cut off')
  const lastWord = t.match(/([A-Za-z][A-Za-z'-]*)\.?\s*$/)?.[1] || ''
  if (DANGLING_END_WORDS.has(lastWord.toLowerCase()))
    return mk(lastWord,
      `ends on the dangling word "${lastWord}" with no clause after it`)
  // Cut participle clause: ", reducing" / "; replacing." with no object.
  const cutParticiple = t.match(/[,;]\s+([A-Za-z][A-Za-z'-]*ing)\.?\s*$/i)
  if (cutParticiple)
    return mk(cutParticiple[1],
      `participle clause ", ${cutParticiple[1]}" is cut off with no object`)
  return null
}
// Finite main verb present? Conservative, resume-bullet shaped: a
// segment head (start / after , ; . :) in base/past/present3 form, an
// and/then-coordinated finite verb, an auxiliary/modal, a pronoun +
// finite verb, or a noun subject + past/present3 verb. Verbs inside a
// relative clause ("that reduce ...") do not count as the main verb.
export function hasFiniteMainVerb(text) {
  const t = s68(text).trim().replace(/^(?:[-•·*–—>»]\s+)?/, '')
  if (!t) return false
  const finite = (w) => ['base', 'past', 'present3', 'either']
    .includes(verbFormOf(w))
  const openerWord = t.match(/^([A-Za-z][A-Za-z'-]*)/)?.[1] || ''
  // Unknown past-shaped opener ("Zorped dashboards, replacing ...")
  // is a finite verb even though code must not guess its other
  // forms; the tense lane flags it separately where relevant.
  if (verbFormOf(openerWord) === 'unknown' && /ed$/i.test(openerWord)
    && openerWord.length > 4) return true
  for (const seg of t.split(/[,;.:]/)) {
    const head = seg.trim().match(/^(?:(?:and|then|but)\s+)?([A-Za-z][A-Za-z'-]*)/)?.[1]
    if (head && finite(head)) return true
  }
  for (const m of t.matchAll(/\b(and|then)\s+([a-z][a-z'-]*)\b/gi)) {
    if (!finite(m[2])) continue
    const segBefore = t.slice(0, m.index).split(/[,;.]/).pop() || ''
    if (/\b(?:that|which|who)\b/i.test(segBefore)) continue
    return true
  }
  const words = t.match(/[A-Za-z][A-Za-z'-]*/g) || []
  const SUBJECT_NOUNS = new Set(('team system platform service services tool '
    + 'application process workflow dashboard report solution approach '
    + 'framework pipeline model engine program project initiative effort '
    + 'work group department company business product feature module '
    + 'component architecture design implementation migration automation '
    + 'integration').split(' '))
  for (let i = 0; i < words.length; i++) {
    const lw = words[i].toLowerCase()
    const prev = (words[i - 1] || '').toLowerCase()
    if (['is', 'are', 'was', 'were', 'has', 'have', 'had', 'can', 'will',
      'would', 'should', 'may', 'might', 'must'].includes(lw)
      && !['that', 'which', 'who'].includes(prev)
      && words[i + 1]) return true
    if (['it', 'they', 'he', 'she', 'we', 'you', 'i'].includes(lw)
      && words[i + 1] && finite(words[i + 1])) return true
    // Noun subject + finite verb: "the team replaced ...",
    // "the system reduces ...". Subject noun must be a known
    // subject-shaped noun — a bare noun + inflected word is too
    // often an adjective/noun pair ("legacy reports", "automated
    // pipelines") and must stay non-finite.
    if (['past', 'present3'].includes(verbFormOf(words[i]))
      && SUBJECT_NOUNS.has(prev)) return true
  }
  return false
}
export function incompleteBulletIssue(text, { current = false } = {}) {
  const t = s68(text).trim()
  if (!t || hasFiniteMainVerb(t)) return null
  const opener = t.match(/^(?:[-•·*–—>»]\s+)?([A-Za-z][A-Za-z'-]*)/)?.[1] || ''
  const openerForm = verbFormOf(opener)
  const tail = t.match(/,\s+([A-Za-z][A-Za-z'-]*ing)\b/i)?.[1] || ''
  const dictIngOpener = openerForm === 'ing'
  const unknownIngOpener = openerForm === 'unknown' && /ing$/i.test(opener)
    && opener.length > 5
  // Trigger shapes only: dangling -ing opener, or a ", <verb-ing>"
  // participle tail with no main clause. Plain noun-phrase bullets
  // with neither shape are not flagged here.
  if (!dictIngOpener && !tail) return null
  if (unknownIngOpener && !tail) return null
  const replacement = dictIngOpener
    ? capLike(opener, current ? verbBaseOf(opener)
      : verbForm(verbBaseOf(opener), 'past'))
    : null
  return { type: 'incomplete_bullet', subtype: 'incomplete_bullet',
    word: dictIngOpener || unknownIngOpener ? opener : tail,
    expected: current ? 'base' : 'past',
    repairable: Boolean(replacement), replacement,
    detail: dictIngOpener
      ? `bullet opens with the dangling participle "${opener}"${tail ? ` and tails off with ", ${tail} ..."` : ''} and has no finite main verb; it is an incomplete phrase, not a bullet.`
      : `bullet has no finite main verb${tail ? ` and tails off with the participle ", ${tail} ..."` : ''}; it is an incomplete phrase, not a bullet.`,
    fix: replacement
      ? `Change "${opener}" to "${replacement}" so the bullet has a main verb; keep the participle tail and touch nothing else.`
      : 'Restore the original bullet and flag for admin; the opener is not in the verb dictionary, so code must not guess its form.' }
}
export function bulletCompletenessIssues(text, { current = false } = {}) {
  const truncated = truncatedBulletIssue(text)
  if (truncated) return [truncated]
  const incomplete = incompleteBulletIssue(text, { current })
  return incomplete ? [incomplete] : []
}

// "to <base verb>, <noun> and ..." noun list ("Contributed to
// automate, integration and TDD testing"): nominalize the verb.
// Infinitive verb lists ("to extract, clean and reconcile") have a
// verb, not a noun, after the comma and stay untouched.
export function nominalListFaults(text) {
  return [...s68(text).matchAll(/\bto\s+([a-z][a-z'-]*)\s*,\s*([A-Za-z][A-Za-z-]*)\b(?=[^.;]*\band\b)/gi)]
    .filter((m) => {
      const noun = NOMINALIZATIONS[m[1].toLowerCase()]
      return noun && noun !== m[1].toLowerCase()
        && (NOUNY_SUFFIX.test(m[2].toLowerCase()) || /^[A-Z]{2,6}$/.test(m[2]))
        && verbFormOf(m[2]) !== 'base'
    })
    .map((m) => ({ word: m[1], neighbour: m[2],
      replacement: NOMINALIZATIONS[m[1].toLowerCase()], index: m.index }))
}

// Neighbour-word grammar check (critic): the word next to the verb
// decides its form. Dictionary-known verbs only, so nouns that merely
// look inflected ("to reporting", "and reports in Tableau") stay clean.
export function neighbourGrammarIssues(bullet,
  { current = false, imperative = false, style = null } = {}) {
  const text = s68(bullet)
  // Lane-3 imperative style: current-role bullets in resume
  // imperative (base) style — "Uses ... and surfaces ...; reviews"
  // -> "Use ... and surface ...; review". Opt-in per bullet/role:
  // a consistent present3 bullet is grammatical and stays present3
  // by default (ship-gate/lane-2 locks); the caller that knows the
  // sibling bullets are base-style passes imperative/style:'base'.
  const imperativeStyle = current && (imperative || style === 'base')
  const issues = []
  const push = (word, expected, detail, replacement = null) => issues.push({
    type: 'neighbour_grammar', word, expected, detail,
    replacement: replacement
      || verbForm(verbBaseOf(word), expected === 'base' ? 'base' : expected) || expected,
    fix: `Change "${word}" to the ${expected} form "${replacement || verbForm(verbBaseOf(word), expected === 'base' ? 'base' : expected) || expected}"; touch nothing else.` })
  // Incomplete / truncated bullet first (28 Dec verify4): dangling
  // -ing opener + ", replacing ..." tail with no main verb, or a
  // bullet cut off mid-word / mid-clause. A valid participle after a
  // main verb produces no issue here.
  for (const c of bulletCompletenessIssues(text, { current }))
    issues.push({ ...c, type: 'neighbour_grammar' })
  // Dangling hyphen fragment (verify13): "on an -hosted MERN
  // stack" — a strip cut the skill out of a hyphen compound and
  // left "-hosted". Never grammatical; repair deletes fragment.
  for (const m of text.matchAll(/(^|\s)(-[A-Za-z][A-Za-z]*|[A-Za-z]+-)(?=\s|[.;,]|$)/g))
    issues.push({ type: 'neighbour_grammar', subtype: 'dangling_hyphen_garble',
      word: m[2], expected: 'noun', replacement: '',
      detail: `"${m[2]}" is a dangling hyphen fragment left by a strip; it is not a word and must be removed.`,
      fix: `Remove the dangling hyphen fragment "${m[2]}"; touch nothing else.` })
  // Word-form garble (verify5): inflected noun modifier in an
  // explicit compound ("codes splitting", "peer coded reviews").
  const garbleFaults = wordFormGarbleFaults(text)
  const garbleIdx = new Set(garbleFaults.map((f) => f.wordIndex))
  for (const f of garbleFaults)
    issues.push({ type: 'neighbour_grammar', subtype: 'word_form_garble',
      word: f.word, expected: 'noun', replacement: capLike(f.word, f.replacement),
      detail: `"${f.word} ${f.neighbour}" inflects the noun modifier of the compound "${f.base} ${f.neighbour}"; the noun form "${f.base}" is required.`,
      fix: `Change "${f.word}" to the noun form "${capLike(f.word, f.replacement)}"; touch nothing else.` })
  // Noun-list faults first (28 Dec lane-2): gerund list + nominal list.
  for (const f of gerundListFaults(text))
    push(f.word, 'ing',
      `"${f.neighbour} and ${f.word}" is a noun/gerund list item followed by a past-tense verb with no object; the -ing form is required.`,
      f.replacement)
  for (const f of nominalListFaults(text))
    push(f.word, 'noun',
      `"to ${f.word}, ${f.neighbour} and ..." puts a base verb in a noun list; the noun form is required.`,
      f.replacement)
  // Lane-3: comma step list + gerund coordination.
  for (const f of commaListFaults(text))
    push(f.word, 'base',
      `the parenthesised step list mixes base step verbs ("${f.neighbour} ...") with "${f.word}"; list items must share the base form.`,
      f.replacement)
  for (const f of idiomWordFormFaults(text))
    issues.push({ type: 'neighbour_grammar', subtype: 'idiom_word_form',
      word: f.word, expected: 'noun-participle', replacement: capLike(f.word, f.replacement),
      detail: `"${f.word}" next to "${f.neighbour}" is the wrong word form for this construction; "${f.replacement}" is required.`,
      fix: `Change "${f.word}" to "${capLike(f.word, f.replacement)}"; touch nothing else.` })
  for (const f of gerundCoordinationFaults(text, { current }))
    push(f.word, f.expectedForm || verbFormOf(f.neighbour),
      `"${f.neighbour} ... and ${f.word}" coordinates a ${verbFormOf(f.neighbour)} verb phrase with a gerund; the coordinated verb must match.`,
      f.replacement)
  // Verify10 Lane B: infinitive coordination + participial comma.
  const infinitiveFaults = infinitiveCoordinationFaults(text)
  for (const f of infinitiveFaults)
    push(f.word, 'base',
      `"to ${f.neighbour} ... and ${f.word}" coordinates the purpose infinitive after a gerund adjunct; the base form parallel to "${f.neighbour}" is required.`,
      f.replacement)
  // Verify11 Lane B: participial clause + finite coordinated verb
  // (", cutting ... and boosted ...") — gerund required.
  const participialFaults = participialCoordinationFaults(text)
  for (const f of participialFaults)
    issues.push({ type: 'neighbour_grammar',
      subtype: 'participial_coordination', word: f.word,
      expected: 'ing', replacement: f.replacement,
      detail: `"${f.neighbour} ... and ${f.word}" coordinates a finite verb inside a participial clause; the gerund "${f.replacement}" parallel to "${f.neighbour}" is required.`,
      fix: `Change "${f.word}" to "${f.replacement}"; touch nothing else.` })
  for (const f of participialCommaAndFaults(text))
    issues.push({ type: 'neighbour_grammar',
      subtype: 'participial_comma_and', word: f.word,
      expected: 'participial chain', replacement: f.replacement,
      detail: `"${f.neighbour} ..., and ${f.gerund}" strands the result gerund behind a comma after a short instrumental adjunct; dropping the comma joins the participial chain.`,
      fix: `Change "${f.word}" to "${f.replacement}"; touch nothing else.` })
  for (const m of text.matchAll(/\b(to|can|will|would|should|may|might|must)\s+([a-z][a-z'-]*)\b/gi)) {
    if (garbleIdx.has(m.index + m[0].length - m[2].length)) continue
    // "faithful to approved designs" is a participle adjective, not
    // an infinitive (verify7 idiom lane) — never demand base form.
    if (/\b(?:faithful|true)\s+$/i.test(text.slice(0, m.index))
      && m[2].toLowerCase() === 'approved') continue
    const form = verbFormOf(m[2])
    if (form === 'past' || form === 'present3' || form === 'malformed')
      push(m[2], 'base', `"${m[1].toLowerCase()} ${m[2]}" is ${m[1].toLowerCase() === 'to' ? 'infinitive' : 'modal'} + ${form} form; the base form is required.`)
  }
  for (const m of text.matchAll(/\b(has|have|had|is|are|was|were)\s+([a-z][a-z'-]*)\b/gi)) {
    if (garbleIdx.has(m.index + m[0].length - m[2].length)) continue
    const form = verbFormOf(m[2])
    if (form === 'present3' || form === 'base' || form === 'malformed')
      push(m[2], AUX_NEIGHBOUR[m[1].toLowerCase()],
        `"${m[1].toLowerCase()} ${m[2]}" is auxiliary + ${form} form; ${AUX_NEIGHBOUR[m[1].toLowerCase()] === 'past' ? 'participle' : '-ing/passive'} is required.`)
  }
  const opener = text.match(/^\s*(?:[-•·*–—>»]\s+)?([A-Za-z][A-Za-z'-]*)/)?.[1] || ''
  const openerForm = verbFormOf(opener)
  if (imperativeStyle && openerForm === 'present3'
    && !garbleFaults.some((f) => f.wordIndex <= 2))
    push(opener, 'base',
      `current-role bullet in resume imperative style opens with third-person present "${opener}"; the base form is required.`,
      capLike(opener, verbBaseOf(opener)))
  // Coordinated style follows the opener (28 Dec lane-2): a present3
  // opener ("Reduces ... and boost ...; apply ...") requires
  // present3 coordinated verbs, a base opener requires base, an
  // ended role requires past. Aligning only to base missed the
  // present3 mix entirely.
  const coordStyle = !current ? 'past'
    : imperativeStyle ? 'base'
    : openerForm === 'present3' ? 'present3' : 'base'
  const gerundFaultIdx = new Set(gerundListFaults(text).map((f) => f.wordIndex))
  for (const m of text.matchAll(/\b(and|then)\s+([a-z][a-z'-]*)\b|;\s+([a-z][a-z'-]*)\b/gi)) {
    const conj = m[1] ? m[1].toLowerCase() : ';'
    const verb = m[2] || m[3]
    const form = verbFormOf(verb)
    if (form === 'unknown' || form === 'either' || form === 'ing') continue
    // Already flagged as a noun-list gerund fault / paren step list;
    // do not also demand the coordinated-verb form for the same word.
    if (gerundFaultIdx.has(m.index + m[0].length - verb.length)) continue
    if (infinitiveFaults.some((f) =>
      f.wordIndex === m.index + m[0].length - verb.length)) continue
    // Participial-coordination fault owns this word (gerund, not
    // the opener-tense form the loop below would demand).
    if (participialFaults.some((f) =>
      f.wordIndex === m.index + m[0].length - verb.length)) continue
    if (garbleIdx.has(m.index + m[0].length - verb.length)) continue
    if (insideParens(text, m.index)) continue
    const after = text.slice(m.index + m[0].length).trim()
      .match(/^([A-Za-z]+)/)?.[1]?.toLowerCase() || ''
    // Noun use: "analyses and reports in Tableau" is not a verb chain,
    // and "and release notes" / "and focus areas" are noun compounds.
    if (form === 'present3' && /^(in|for|on|to|with|of)$/.test(after)) continue
    if (form === 'base' && nounCompoundAfter(verb, text, m.index + m[0].length)) continue
    const before = text.slice(0, m.index)
    const infinitiveScope = /\bto\s+[a-z]+\b[^.;]*$/.test(before)
      && !/\b(and|then)\s+[a-z]+(?:ed|ied)\b[^.;]*$/.test(before)
    const expected = infinitiveScope && form === 'base' && conj !== ';'
      ? 'base' : coordStyle
    const okForms = expected === 'past' ? ['past', 'ing'] : [expected, 'ing']
    if (!okForms.includes(form))
      push(verb, expected,
        `"${conj} ${verb}" is ${form} after a ${current ? 'current-role' : 'past-tense'} opener "${opener}" (${openerForm}); coordinated verbs must match the opener tense.`)
  }
  return issues
}

export function repairFinalTenseBullet(bullet,
  { current = false, imperative = false, style = null, original = null } = {}) {
  const fixes = []; const unknown = []; const flags = []
  const imperativeStyle = current && (imperative || style === 'base')
  let b = s68(bullet)
  if (!b.trim()) return { text: b, fixes, unknown, issues: [], flags,
    rolledBack: false }
  // 0. Completeness guard (28 Dec verify4): a truncated bullet or an
  //    incomplete phrase code cannot dictionary-repair (unknown -ing
  //    opener / noun head + participle tail) never ships as-is when
  //    the original bullet is known — roll back to the original and
  //    flag it. Without a usable original the text is left untouched
  //    and the completeness issue remains in `issues` for the gate /
  //    admin flag; the missing ending is never guessed. A dictionary
  //    -ing opener is repairable below (Securing -> Secure) and does
  //    not roll back.
  let rolledBack = false
  // 0a. Dangling hyphen fragment (verify13 "-hosted"): delete the
  //     fragment and re-agree the article ("an -hosted MERN" ->
  //     "a MERN"); deterministic, no guessing.
  {
    const beforeHyphen = b
    b = b.replace(/(^|\s)-[A-Za-z][A-Za-z]*\b/g, '$1')
      .replace(/\b([A-Za-z]+)-(?=\s|[.;,]|$)/g, '$1')
      .replace(/\s+-\s+/g, ' ').replace(/\s{2,}/g, ' ')
      .replace(/\ban\s+([bcdfgjklmnpqrstvwxyzBCDFGJKLMNPQRSTVWXYZ])/g,
        (m, c) => 'a ' + c)
    if (b !== beforeHyphen) fixes.push({ word: '-fragment',
      replacement: '', via: 'dictionary-dangling-hyphen-garble' })
  }
  const blocker = bulletCompletenessIssues(b, { current })
    .find((i) => i.subtype === 'truncated_bullet' || !i.repairable)
  if (blocker) {
    const orig = typeof original === 'string' ? original.trim() : ''
    const kind = blocker.subtype === 'truncated_bullet'
      ? 'truncated_bullet' : 'incomplete_bullet'
    if (orig && orig !== b.trim()) {
      fixes.push({ word: blocker.word, replacement: '<original bullet>',
        via: `grammar-rollback-${kind}` })
      flags.push({ kind: `${kind}_rolled_back`, word: blocker.word,
        detail: blocker.detail,
        action: `Rewritten bullet was ${kind === 'truncated_bullet' ? 'truncated' : 'an incomplete phrase with no main verb'} (${blocker.detail}) Rolled back to the original bullet; admin, check before sending — the missing/repaired wording was not guessed.` })
      b = orig
      rolledBack = true
    } else {
      flags.push({ kind: `${kind}_unresolved`, word: blocker.word,
        detail: blocker.detail,
        action: `Bullet is ${kind === 'truncated_bullet' ? 'truncated' : 'an incomplete phrase with no main verb'} and no clean original bullet is available to roll back to (${blocker.detail}) Admin must fix before sending; do not ship it as-is.` })
      if (blocker.subtype === 'incomplete_bullet') unknown.push(blocker.word)
    }
  }
  const apply = (word, replacement, via) => {
    if (!replacement || replacement === word) return word
    fixes.push({ word, replacement: capLike(word, replacement), via })
    return capLike(word, replacement)
  }
  // 0b. Word-form garble (verify5) before any tense pass can
  //     re-inflect the modifier the wrong way ("and tests coverage"
  //     -> test coverage, never tested coverage). Runs on the
  //     rolled-back original too when rollback fired above.
  {
    const garble = repairWordFormGarble(b)
    if (garble.fixes.length) { b = garble.text; fixes.push(...garble.fixes) }
  }
  // 1. Neighbour forms first: to/modal + inflected -> base;
  //    has/have/is/are + base/present3 -> participle/-ing.
  b = b.replace(/\b(to|can|will|would|should|may|might|must)(\s+)([a-z][a-z'-]*)\b/gi,
    (all, head, sp, verb, offset, whole) => {
      if (/\b(?:faithful|true)\s+$/i.test(whole.slice(0, offset))
        && verb.toLowerCase() === 'approved') return all
      const form = verbFormOf(verb)
      if (!['past', 'present3', 'malformed'].includes(form)) return all
      return `${head}${sp}${apply(verb, verbBaseOf(verb), 'dictionary-neighbour-infinitive')}`
    })
  b = b.replace(/\b(has|have|had|is|are|was|were)(\s+)([a-z][a-z'-]*)\b/gi,
    (all, head, sp, verb) => {
      const form = verbFormOf(verb)
      if (!['base', 'present3', 'malformed'].includes(form)) return all
      const want = AUX_NEIGHBOUR[head.toLowerCase()]
      return `${head}${sp}${apply(verb, verbForm(verbBaseOf(verb), want), 'dictionary-neighbour-auxiliary')}`
    })
  // 1b. Noun-list faults (28 Dec lane-2), before tense coordination
  //     so "migration and reported across" becomes "migration and
  //     reporting across", not a past-tense verb chain. Via names
  //     carry the dictionary-neighbour prefix so ship-gate callers
  //     apply them (they gate on neighbour fixes).
  // Lane-3 faults share the index splice: gerund noun-list (incl.
  // object variant), comma step list, gerund coordination. Via
  // names keep the dictionary-neighbour prefix ship-gate callers
  // gate on. Descending order so earlier indices stay valid.
  const lane3Faults = [...gerundListFaults(b), ...commaListFaults(b),
    ...gerundCoordinationFaults(b, { current }), ...idiomWordFormFaults(b),
    ...infinitiveCoordinationFaults(b), ...participialCommaAndFaults(b),
    ...participialCoordinationFaults(b)]
    .sort((x, y) => y.wordIndex - x.wordIndex)
  for (const f of lane3Faults) {
    if (b.slice(f.wordIndex, f.wordIndex + f.word.length) !== f.word) continue
    const rep = apply(f.word, f.replacement, f.via)
    b = b.slice(0, f.wordIndex) + rep + b.slice(f.wordIndex + f.word.length)
  }
  for (const f of nominalListFaults(b))
    b = b.replace(new RegExp(`\\b(to\\s+)${f.word}\\b`),
      (all, head) => `${head}${apply(f.word, f.replacement, 'dictionary-neighbour-nominal-list')}`)
  // 2. Opener: current past -> base; ended base/present3/ing -> past.
  //    A present3 opener in a current role STAYS present3 and the
  //    coordinated verbs align to it (28 Dec lane-2: "Reduces ...
  //    and boost ...; apply ..." -> boosts/applies, aligning to the
  //    opener tense, not rewriting the opener to base).
  const openerMatch = nounCompoundSubjectOpener(b) ? null
    : b.match(/^(\s*(?:[-•·*–—>»]\s+)?)([A-Za-z][A-Za-z'-]*)/)
  if (openerMatch) {
    const [, pre, opener] = openerMatch
    const form = verbFormOf(opener)
    const base = verbBaseOf(opener)
    let rep = null
    // Lane-3 imperative style: present3 opener -> base ("Uses" ->
    // "Use", "Cuts" -> "Cut") only when the caller knows the role's
    // bullets are base-style; default keeps consistent present3.
    if (base && imperativeStyle && form === 'present3') rep = base
    else if (base && current && (form === 'past' || form === 'malformed')) rep = base
    // Dangling -ing opener with no finite main verb (verify4:
    // "Securing ... , replacing ...") -> base form, participle tail
    // kept. An -ing opener WITH a main clause ("Using React, built
    // dashboards") is a legal participle phrase and stays.
    else if (base && current && form === 'ing'
      && incompleteBulletIssue(b, { current })?.repairable) rep = base
    else if (base && !current && ['base', 'present3', 'ing', 'malformed'].includes(form))
      rep = verbForm(base, 'past')
    if (rep && rep !== opener.toLowerCase())
      b = pre + apply(opener, rep, 'dictionary-final-opener')
        + b.slice(pre.length + opener.length)
    else if (!base && ((current && /ed$/i.test(opener))
      || (!current && /(?:(?<!s)s|ing)$/i.test(opener)
        && !/(?:ss|us|is)$/i.test(opener))))
      unknown.push(opener)
  }
  // Coordinated style follows the opener: a consistent present3
  // bullet ("Builds ... and runs") keeps present3; base style
  // ("Build ... and publish") keeps base. Mixing the two is the fault.
  const finalOpener = b.match(/^\s*(?:[-•·*–—>»]\s+)?([A-Za-z][A-Za-z'-]*)/)?.[1] || ''
  const currentStyle = imperativeStyle ? 'base'
    : verbFormOf(finalOpener) === 'present3' ? 'present3' : 'base'
  // 3. Coordinated verbs match the role tense (and/then/semicolon).
  //    Comma participle clauses (", reducing errors by 20%") are legal
  //    in both tenses and are never touched.
  b = b.replace(/\b(and|then)(\s+)([a-z][a-z'-]*)\b|(;+\s*)([a-z][a-z'-]*)\b/gi,
    (all, conj, sp, verb1, semi, verb2, offset, whole) => {
      const verb = verb1 || verb2
      const head = conj ? `${conj}${sp}` : semi
      // Paren step/noun lists belong to the comma-list lane.
      if (insideParens(whole, offset)) return all
      const form = verbFormOf(verb)
      if (form === 'unknown' || form === 'either' || form === 'ing') {
        if (form === 'unknown' && ((current && /ed$/.test(verb))
          || (!current && /(?<!s)s$/.test(verb) && !/(?:ss|us|is|ous)$/.test(verb))))
          unknown.push(verb)
        return all
      }
      const after = whole.slice(offset + all.length).trim()
        .match(/^([A-Za-z]+)/)?.[1]?.toLowerCase() || ''
      if (form === 'present3' && /^(in|for|on|to|with|of)$/.test(after)) return all
      // Noun compound ("and release notes", "and focus areas") stays.
      if (form === 'base' && nounCompoundAfter(verb, whole, offset + all.length)) return all
      const before = whole.slice(0, offset)
      const infinitiveScope = !current && form === 'base'
        && /\bto\s+[a-z]+\b[^.;]*$/.test(before)
      if (infinitiveScope) return all
      const base = verbBaseOf(verb)
      const rep = current
        ? (form === 'past' || form === 'malformed'
            ? verbForm(base, currentStyle)
            : form !== currentStyle && (form === 'base' || form === 'present3')
              ? verbForm(base, currentStyle) : null)
        : (form === 'base' || form === 'present3' || form === 'malformed'
          ? verbForm(base, 'past') : null)
      return rep ? `${head}${apply(verb, rep, 'dictionary-final-coordinated')}` : all
    })
  // 3b. Opener repair can CREATE a gerund-coordination fault the
  // lane-3 pass (step 1b, before opener) could not see: current-role
  // "Cutting latency and lifting efficiency" -> opener "Cut" +
  // "and lifting" shipped with the issue only flagged. One bounded
  // dictionary re-check after opener/coordinated repair; legal
  // participle chains (", cutting ... and lifting") return no fault.
  for (const f of [...gerundCoordinationFaults(b, { current }),
    ...participialCoordinationFaults(b)]
    .sort((x, y) => y.wordIndex - x.wordIndex)) {
    if (b.slice(f.wordIndex, f.wordIndex + f.word.length) !== f.word) continue
    const rep = apply(f.word, f.replacement, f.via)
    b = b.slice(0, f.wordIndex) + rep + b.slice(f.wordIndex + f.word.length)
  }
  return { text: b, fixes, unknown: [...new Set(unknown)],
    issues: neighbourGrammarIssues(b, { current, imperative, style }),
    flags, rolledBack }
}
