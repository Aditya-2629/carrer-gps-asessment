// Keyword-padding + claim-quality guard (v8 / D, 23 Dec 2026;
// generalized after the critic break-test, same day).
//
// Blind review of C (v7) caught the woven labels sitting in the bullet
// as visible padding instead of work: "applying statistics to improve
// ...", "using data modeling plus reconciliation ...", "Build Power BI
// data visualization dashboards ...". The first guard only caught
// C's exact constructions; the critic leaked synonyms straight past
// it ("harnessing statistics to", "drawing on statistics to",
// "through process improvement", "data visualization dashboards"
// with no tool prefix, "statistics-driven models", "machine learning
// solutions") and landed one in a final bullet through the weaver.
// This guard is therefore construction-based, not phrase-based:
// gerund-staple, preposition-staple, label+noun stack and buzzword
// adjective are detected for any known label, any staple verb /
// preposition / connector in the sets below. A rewrite carrying a
// padding construction is rejected (weaver reverts + coverage retry
// asks for a natural rewrite; DOCX gate holds the bullet back),
// never regex-patched into a sentence code wrote.
//
// Natural label use stays legal: label as the object/subject of the
// work ("Own data modeling for a Snowflake star schema ...") and
// idiomatic adjective use ("machine learning models", "generative
// AI pipeline", "forecasting models") — those are how practitioners
// actually write.
//
// v10 / F (23 Dec 2026): E testing review still read three
// constructions as keyword stuffing even though v9 legalised them:
// appositive label (", a process improvement freeing ..."), tool +
// abstract label ("Power BI data visualization around ...") and
// apply + label ("Apply statistics (regression, ARIMA) to ...").
// All three are now banned in any tense. The label lives in the
// Technical Skills row (ATS reads it there); the bullet names the
// work itself ("Automated weekly reporting ..., freeing ...",
// "Built Power BI dashboards ...", "Forecast demand for 1,500+
// SKUs with regression/ARIMA ...").
//
// v9 / E (23 Dec 2026): blind review of D (7/10) caught three more
// constructions the v8 guard had explicitly legalised — they read
// as keyword staples, not work: evidence-gerund ("grounding the
// statistics in regression ..."), leadership-verb + abstract label
// + "for" ("Lead process improvement for weekly reporting,
// automating it ..."), and creation-verb + abstract label + "from"
// ("Build data visualization from planning-stakeholder requirements
// ..."). All three are now detected in any tense; the work-first
// rewrites above stay legal.
//
// Also flags the sibling claim-quality failures from the same review:
// absolute claims ("bad data stopped reaching reports", "eliminated
// reporting errors entirely", "error-free reports") and awkward
// absorber phrasing in any tense ("absorbing / absorbed the routine
// ad hoc requests").

export const KNOWN_WOVEN_LABELS = [
  'Process Improvement', 'Statistics', 'Data Modeling',
  'Data Visualization', 'Machine Learning', 'Generative AI',
  'Root Cause Analysis', 'Requirements Gathering', 'Data Quality',
  'Data Governance', 'Forecasting', 'Demand Planning',
  'Inventory Management', 'Supply Chain Analytics',
]

const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const labelPattern = (label) => String(label).trim().split(/\s+/)
  .map(escapeRe).join('[\\s-]')

// Staple gerunds: the label is the object of a vague "use" verb and
// does no grammatical work of its own. The evidence gerund
// ("grounding the statistics in regression") is handled separately
// below — v9/E review found it reads as a staple too.
const STAPLE_GERUNDS =
  '(?:applying|using|leveraging|utilizing|utilising|employing|incorporating|' +
  'harnessing|drawing\\s+(?:on|upon)|leaning\\s+(?:on|into)|tapping\\s+into|tapping|' +
  'relying\\s+on|capitalizing\\s+on|delivering|providing)'
const CONNECTOR =
  '(?:to|plus|and|for|in|into|across|throughout|when|while|as|by)'
// Label + generic deliverable noun = stacked adjective, with or
// without a tool prefix ("data visualization dashboards",
// "process improvement initiatives/efforts", "data modeling work",
// "machine learning solutions"). Idiomatic model/pipeline nouns are
// exempt for the labels practitioners actually compound that way.
const STACK_NOUNS =
  '(?:dashboards?|reports?|solutions?|initiatives?|efforts?|work|approaches?|' +
  'techniques?|methods?|tools?|platforms?)'
const MODEL_NOUN_EXEMPT = new Set([
  'machine learning', 'generative ai', 'forecasting', 'demand planning',
])
const PIPELINE_NOUN_EXEMPT = new Set(['machine learning', 'generative ai'])

/**
 * Padding constructions in a bullet. labels = the woven/target labels
 * for this bullet; known labels are always checked so a padded phrase
 * cannot hide by omitting the label from wovenSkills.
 * Returns [{ phrase, pattern, label }].
 */
export function detectPaddingPhrases(text = '', labels = []) {
  const t = String(text || '')
  if (!t) return []
  const allLabels = [...new Set([
    ...(Array.isArray(labels) ? labels : []),
    ...KNOWN_WOVEN_LABELS,
  ].map((l) => String(l || '').trim()).filter(Boolean))]
  const hits = []
  const seen = new Set()
  const push = (phrase, pattern, label) => {
    const key = `${pattern}|${phrase.toLowerCase()}`
    if (seen.has(key)) return
    seen.add(key)
    hits.push({ phrase: phrase.trim(), pattern, label })
  }
  for (const label of allLabels) {
    const lp = labelPattern(label)
    const labelKey = label.toLowerCase()
    // Gerund staple: "applying statistics to", "harnessing statistics
    // to", "drawing on statistics to", "applying the statistics to",
    // "incorporating statistics into", "using a data modeling
    // approach plus", "delivering data visualization for". The label
    // (optional article, optional approach/method tail) must be
    // followed by a connector or clause end.
    const gerund = new RegExp(
      `\\b${STAPLE_GERUNDS}\\s+(?:the\\s+|a\\s+|an\\s+|our\\s+)?${lp}` +
      `(?:\\s+(?:approach|method|technique|framework))?` +
      `(?:\\s+${CONNECTOR}\\b|\\s*[,.;:]|\\s*$)`, 'i')
    const gm = t.match(gerund)
    if (gm) push(gm[0], 'gerund_label_connector', label)
    // Preposition staple: "through/via process improvement",
    // "with data visualization for", "with data modeling and
    // reconciliation". A following content noun ("with data quality
    // checks", "through requirements gathering sessions") is real
    // work description and passes.
    const prep = new RegExp(
      `\\b(?:through|via|with)\\s+(?:the\\s+|a\\s+|an\\s+)?${lp}` +
      `(?:\\s+${CONNECTOR}\\b|\\s*[,.;:]|\\s*$)`, 'i')
    const prm = t.match(prep)
    if (prm) push(prm[0], 'preposition_label_staple', label)
    // "data modeling plus reconciliation": label glued with "plus".
    const plus = new RegExp(`\\b${lp}\\s+plus\\b`, 'i')
    const pm = t.match(plus)
    if (pm) push(pm[0], 'label_plus', label)
    // Label + noun stack, tool prefix or not: "Power BI data
    // visualization dashboards", "Build data visualization
    // dashboards in Power BI", "process improvement initiatives",
    // "data modeling work", "generative AI solutions".
    const stack = new RegExp(`\\b${lp}\\s+${STACK_NOUNS}\\b`, 'i')
    const sm = t.match(stack)
    if (sm) push(sm[0], 'label_noun_stack', label)
    if (!MODEL_NOUN_EXEMPT.has(labelKey)) {
      const modelStack = new RegExp(`\\b${lp}\\s+models?\\b`, 'i')
      const mm = t.match(modelStack)
      if (mm) push(mm[0], 'label_noun_stack', label)
    }
    if (!PIPELINE_NOUN_EXEMPT.has(labelKey)) {
      const pipeStack = new RegExp(`\\b${lp}\\s+pipelines?\\b`, 'i')
      const ppm = t.match(pipeStack)
      if (ppm) push(ppm[0], 'label_noun_stack', label)
    }
    // Buzzword adjective: "statistics-driven models",
    // "statistics-based approach", "machine-learning-powered tool".
    const buzz = new RegExp(
      `\\b${lp}[\\s-](?:driven|based|led|focused|centric|powered|enabled)\\b`, 'i')
    const bm = t.match(buzz)
    if (bm) push(bm[0], 'buzzword_adjective', label)
    // v9/E awkward constructions (D blind review) + critic synonym
    // leaks (same day). Evidence gerund in any synonym: "grounding
    // the statistics in regression", "Anchoring the statistics in
    // regression", "Rooting process improvement in data", "Basing
    // data visualization on stakeholder requirements". Grounding
    // ANSWERS in retrieved text / basing FORECASTS on history is
    // real work and passes — only anchoring the abstract LABEL
    // (label-as-object) is the staple. Natural: "Forecast demand
    // for 1,500+ SKUs with regression, ARIMA ...".
    const grounding = new RegExp(
      `\\b(?:ground(?:ing|ed|s)?|anchor(?:ing|ed|s)?|root(?:ing|ed|s)?|bas(?:ing|ed|es)|base)\\s+(?:the\\s+|our\\s+)?${lp}\\s+(?:in|on)\\b`, 'i')
    const grm = t.match(grounding)
    if (grm) push(grm[0], 'grounding_label_in', label)
    // Leadership verb + abstract label + "for": "Lead process
    // improvement for weekly reporting, automating it ...", "Led
    // data visualization for planners", "Own/Head/Spearhead
    // process improvement for ...", "Oversee data visualization
    // for planners". The label is an outcome noun being "led for"
    // a process; practitioners name the work and its result
    // ("Automated weekly reporting ..., freeing about 15 analyst
    // hours a week"); the label sits in the skills row.
    // The ONE legal carve-out is own + an ACTIVITY label + "for" a
    // concrete artefact: "Own data modeling for a Snowflake star
    // schema", "Own forecasting for 1,500+ SKUs" — modeling /
    // forecasting is the activity owned, not an outcome noun
    // stapled with "for". Own + outcome label (process
    // improvement, data visualization, statistics, machine
    // learning, generative AI) + "for" is the same staple as Lead.
    const ACTIVITY_LABELS = new Set([
      'data modeling', 'forecasting', 'demand planning',
      'requirements gathering', 'inventory management',
      'data quality', 'data governance', 'root cause analysis',
      'supply chain analytics',
    ])
    const leadFor = new RegExp(
      `\\b(?:lead|led|leading|leads|drive|drove|driving|champion(?:ed|ing|s)?|head(?:ed|ing|s)?|spearhead(?:ed|ing|s)?|oversee|overseeing|oversaw)` +
      `\\s+(?:the\\s+|a\\s+|an\\s+)?${lp}\\s+for\\b`, 'i')
    const lfm = t.match(leadFor)
    if (lfm) push(lfm[0], 'lead_label_for', label)
    if (!ACTIVITY_LABELS.has(labelKey)) {
      const ownFor = new RegExp(
        `\\bown(?:ed|ing|s)?\\s+(?:the\\s+|a\\s+|an\\s+)?${lp}\\s+for\\b`, 'i')
      const ofm = t.match(ownFor)
      if (ofm) push(ofm[0], 'lead_label_for', label)
    }
    // Creation verb + abstract label + "from": "Build data
    // visualization from planning-stakeholder requirements",
    // "Design/Produce data visualization from stakeholder
    // requirements", "Built process improvement from stakeholder
    // feedback". You build/design dashboards/reports FROM
    // requirements ("Built Power BI dashboards around
    // planning-stakeholder requirements: ..." is the natural form;
    // tool + abstract label is banned separately below).
    const buildFrom = new RegExp(
      `\\b(?:build|built|building|builds|create|created|creating|develop|developed|developing|deliver|delivered|delivering|design|designed|designing|produce|produced|producing|craft|crafted|crafting|construct|constructed|constructing)` +
      `\\s+(?:the\\s+|a\\s+|an\\s+)?${lp}\\s+from\\b`, 'i')
    const bfm = t.match(buildFrom)
    if (bfm) push(bfm[0], 'build_label_from', label)
    // v10/F forced-label constructions (E testing review), scoped
    // to the skills-row trio — "Applied machine learning to ..." /
    // ", a machine learning model" stay natural and legal.
    if (['process improvement', 'data visualization', 'statistics']
      .includes(labelKey)) {
    // apply + label in any tense ("Apply/Applied statistics (...) to
    // forecast ...") — name the method/work instead ("Forecast
    // demand ... with regression, ARIMA ..."); the Statistics label
    // sits in the skills row.
    const applyLabel = new RegExp(
      `\\b(?:apply|applies|applied)\\s+(?:the\\s+)?${lp}\\b`, 'i')
    const alm = t.match(applyLabel)
    if (alm) push(alm[0], 'apply_label', label)
    // Appositive label (", a process improvement freeing ...",
    // "— a data visualization for ..."): the label is stapled on as
    // a noun phrase after the real work; delete it and the sentence
    // improves. Skills row carries the label.
    const appositive = new RegExp(
      `(?:,|—|--|–)\\s*(?:a|an)\\s+${lp}\\b`, 'i')
    const apm = t.match(appositive)
    if (apm) push(apm[0], 'appositive_label', label)
    // Tool + abstract label ("Power BI data visualization around
    // ...", "Tableau data visualization for ..."): practitioners
    // build dashboards/reports in the tool, not "tool + label".
    const toolLabel = new RegExp(
      `\\b(?:power\\s?bi|tableau|excel|looker|qlik|spotfire)\\s+${lp}\\b`, 'i')
    const tlm = t.match(toolLabel)
    if (tlm) push(tlm[0], 'tool_label_stack', label)
    }
  }
  return hits
}

const ABSOLUTE_CLAIMS = [
  /\bstopped reaching\b/i,
  /\bnever (?:reaches|reached|fails|failed|happens)\b/i,
  /\beliminated all\b/i,
  // "eliminated reporting errors entirely" / "entirely eliminated":
  // total-elimination absolutes in either word order.
  /\beliminat\w*\b[^.]{0,48}\b(?:entirely|completely|fully)\b/i,
  /\b(?:entirely|completely|fully)\s+eliminat\w*\b/i,
  /\b(?:error|defect)[-\s]free\b/i,
  /\bzero[-\s](?:errors?|defects?|downtime|incidents?)\b/i,
  /\b100%\s+(?:accurate|accuracy|reliable|error[- ]free)\b/i,
  /\bno (?:bad data|errors?) (?:ever )?(?:reaches|reached)\b/i,
]
const AWKWARD_PHRASES = [
  // Absorber phrasing in any tense: "absorbing routine ad hoc
  // requests", "dashboards absorbed the routine ad hoc requests".
  /\babsorb(?:s|ed|ing)?\b[^.]{0,36}\b(?:ad hoc|adhoc)\b/i,
  // Vague passive causality (v9/E): "one policy change was followed
  // by an 8% improvement in on-time delivery" — the reader cannot
  // tell sequence from cause, and the number floats. Say the
  // sequence plainly with the outcome as subject ("after one policy
  // change, on-time delivery improved by 8%") without upgrading it
  // to a sole-cause, relative or percentage-point claim the
  // candidate never made.
  /\bwas followed by\b[^.]{0,48}(?:\d+(?:\.\d+)?\s*%|improvement|increase|decrease|reduction|drop|gain)/i,
  /\bfollowed by an?\s+\d+(?:\.\d+)?\s*%\s+(?:improvement|increase|decrease|reduction|drop|gain)\b/i,
]

/**
 * Absolute / awkward claim phrasing a blind reviewer flags as
 * overbroad or unnatural. Returns [{ phrase, pattern }].
 */
export function detectClaimQualityIssues(text = '') {
  const t = String(text || '')
  const hits = []
  for (const re of ABSOLUTE_CLAIMS) {
    const m = t.match(re)
    if (m) hits.push({ phrase: m[0], pattern: 'absolute_claim' })
  }
  for (const re of AWKWARD_PHRASES) {
    const m = t.match(re)
    if (m) hits.push({ phrase: m[0], pattern: 'awkward_phrasing' })
  }
  return hits
}

export function paddingIssuesFor(text = '', labels = []) {
  return [
    ...detectPaddingPhrases(text, labels),
    ...detectClaimQualityIssues(text),
  ]
}

export default { detectPaddingPhrases, detectClaimQualityIssues, paddingIssuesFor }
