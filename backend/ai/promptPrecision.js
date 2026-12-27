// Prompt precision contract (Aditya, 26 Dec 2026 IST): critic and every
// prompt must tell the LLM as specifically as possible. Exact counts,
// exact items, exact constraints, one worked example, strict output,
// touch-nothing-else bounds. Vague adjectives are not instructions.
// USP intact: wall stays, suggested metrics size-only, no invented facts.
export const PRECISION_CORE = `
PRECISION CONTRACT (exact, gate-checked):
- Use ONLY numbers/counts given in the provided code-computed facts. If a count is not provided, write no count; never estimate, average, or round up.
- Every instruction below with a number is a hard bound: at most/at least/exactly as written. Example: "at most 6" means 0-6 pass, 7 fails.
- Forbidden in output: invented events, clients, links, locations, issuers, baselines, intern/part-time labels not in input, markdown asterisks, placeholder tokens (X, TBD, [verify]).
- Touch nothing else: change only the items named, keep every other number, tool, company, date and fact identical.
- Return only the output format named below. No prose outside it, no markdown fences.`

export const PRECISION = {
  writer: `${PRECISION_CORE}
- Summary: 50-80 words (30-50 fresher), exactly 1 result lead, current employer named at most 1 time, years = brief claimable years exactly.
- Bullets: 12-35 words each, opener verb repeated at most 3 times, templating words (across/within/through) at most 6 times total.
- Suggested metrics: allocation in brief is exact per role, cap 6 total / 4 per role; density 40-50% bullets numbered, current role 50-60%; percent must name object+scope, e.g. "cut duplicate records 24% in monthly claims extracts".
- Skills wall: return every input skill plus bullet-named tools; remove 0 skills except exact duplicates.`,
  diagnosis: `${PRECISION_CORE}
- Name exactly 1 primary cause and at most 2 secondary causes, each tied to a provided count/fact by value, e.g. "density 33% (target 40-50%)".
- Actions: at most 3, each with exact count or deadline in days; no action without a number.
- Score claims: state numerator and denominator from provided facts; never a score without its scale.`,
  linkedin: `${PRECISION_CORE}
- Headline: at most 220 characters, must contain the exact words "Open to Work", 2-3 tools only if proven in bullets, e.g. "Data Analyst | SQL | Tableau | Open to Work".
- About: 80-120 words, years = code-computed claimable years exactly, 0 employers/dates that differ from resume input.
- Change only headline/about fields named; keep every date, title and company identical to input.`,
  prep: `${PRECISION_CORE}
- One prep card per added metric/skill named in input, at most 12 cards, each card: exact metric value, basis in 15-30 words, 1 likely question, 1 defence line of at most 25 words.
- Example basis: "24% = duplicate rows removed / total rows in monthly claims extract".
- Never invent a baseline, tool version, or project not in input.`,
  jd: `${PRECISION_CORE}
- Extract only skills literally present in the JD text; each skill once, exact JD spelling, e.g. "PostgreSQL" not "Postgres" unless JD writes Postgres.
- Counts: report exact occurrence count per skill as given/computed; 0 inferred skills, 0 seniority claims without an exact JD phrase quoted.
- Return only {"skills":[{"name":"<exact>","count":<int>,"evidence":"<exact JD phrase, at most 12 words>"}]}.`,
  critic: `${PRECISION_CORE}
- For every fail: name exact item key (role_bullet, e.g. 0_3), exact word/number wrong, exact replacement or bound, e.g. "[0_3] verb \\"build\\" -> \\"built\\" (ended role); touch nothing else".
- Score: 0-10 in 0.5 steps with exactly 1 reason per point deducted; a fail without an exact item key does not count.
- Never instruct "improve/strengthen/fix tense" generically; every instruction must be executable without guessing.`,
  parser: `${PRECISION_CORE}
- Copy names, dates, numbers, links character-for-character from input; 0 corrected spellings, 0 inferred end dates (use null).
- Example: input "Jan 2023 - Present" -> {"start":"2023-01","end":null,"current":true}.
- Return only the JSON schema keys; missing field = null or [], never a guessed value.`,
  synthesis: `${PRECISION_CORE}
- Issues: 3-7 only, each with exact bullet key (e.g. exp_001_b01), exact quoted words (at most 12), and 1 fix with a number/bound.
- Use precomputed counts exactly as provided; never recount or estimate.
- No issue solely for a missing metric.`,
}
PRECISION.classifier = `${PRECISION_CORE}
- Choose exactly 1 label from the enum given; if evidence is missing or mixed, choose the uncertain/null label, never guess.
- Cite the exact input phrase (at most 12 words) that decides the label, e.g. {"label":"PASS","evidence":"Built SQL reports for 40 stakeholders"}.
- Return only the JSON schema named; 0 extra keys.`
export default PRECISION
