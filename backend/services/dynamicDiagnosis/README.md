# Dynamic Diagnosis Phase 1 (Shadow) + Data-Leak Fixes + Scoring Audit

Branch: `feature/dynamic-diagnosis-shadow`. Nothing here merges to main
automatically.

**Flag-off scope (read this before merging):** with
`DYNAMIC_DIAGNOSIS_SHADOW` off (default), the shadow diagnosis code is
never imported and the candidate gets the old report — BUT the data-leak,
auth and score-honesty fixes in this branch DO change candidate-facing
behaviour even with the flag off. That is deliberate: they are safety /
honesty fixes, not experiments. Concretely, flag-off changes include:
report-by-email IDOR closed, share links require a token, candidate
tokens can never verify as admin, missing LinkedIn/resume/outbound/
interview data renders "Not provided" instead of invented default
scores, and overall scores renormalize over available pillars with a
partial-score label. Everything else (dynamic diagnosis, evidence
score) runs only in shadow behind the flag.

## How to turn shadow mode on

```bash
DYNAMIC_DIAGNOSIS_SHADOW=true   # backend env, then restart backend
```

- Flag OFF (default): the report path does not import any of this code
  (dynamic import inside the flag check in `generateReportBundle`), so the
  candidate report is exactly the old report.
- Flag ON: after the normal report is built and saved, a background run
  builds a redacted Cause Dossier, calls GPT-OSS 120B via the existing LLM
  gateway (`preferredProvider: 'openrouter'`, model
  `openai/gpt-oss-120b`, fallback disabled so comparison data comes from
  one known model), judges the output, allows one rewrite, and stores the
  result in the existing `AgentRun` collection
  (`agent: 'dynamic_diagnosis_shadow'`, 30-day TTL from the existing index).
  The candidate always sees the old report. Shadow failures are stored as
  `ERROR` / `JUDGE_REJECTED` rows and never break report generation.
- Cost guards (shadow must never starve production quota): per-user
  dedupe on identical evidence (default 24h,
  `DYNAMIC_DIAGNOSIS_SHADOW_DEDUPE_HOURS`), daily cap across candidates
  (default 50, `DYNAMIC_DIAGNOSIS_SHADOW_DAILY_CAP`), concurrency limit
  (default 2, `DYNAMIC_DIAGNOSIS_SHADOW_CONCURRENCY`, bounded queue,
  excess dropped). Deduped/capped runs make zero LLM calls.
- Comparison (admin UI is a separate repo, so this repo exposes data):
  - `GET /api/admin/dynamic-diagnosis/shadow?limit=25&status=SUCCESS`
  - `GET /api/admin/dynamic-diagnosis/shadow/:id` — full old vs new
    side-by-side + judge verdict + the exact redacted dossier used.
  Both sit behind the existing `adminGuard`.

## 1. Data-leak audit — what was checked, what was found, what was fixed

Checked: LinkedIn empty state (backend + frontend), default scores/content,
AgentRun 7-day cache keys, LLM gateway cache key, report fetch authorization
(IDOR), report-jobs ownership, chatbot dossier loading, sample/mock data in
report components, frontend storage, resume/LinkedIn agent routes.

### Found and FIXED (not behind the flag — safety fixes, should go to main)

1. **Email IDOR in report fetch.** `userSessionGuard` rejects a mismatched
   `userId`, but `GET /api/assessment/report?email=<victim>` skipped that
   check and returned the victim's report to any logged-in candidate.
   Same hole in ATS docx download. Fix: non-admin callers resolve strictly
   by their verified session `userId`; params/query/email are ignored.
   (`controllers/assessmentController.js` — `getReport`,
   `downloadAtsResumeDocx`)
2. **Public report by id had no authorization.** `GET /api/report/:id` and
   `/api/report/:id/pdf` returned a full report (teaser redaction only when
   teaser mode was on and the report was locked) to anyone holding another
   candidate's user id. The share link is a real delivery flow, so it is
   now a capability link: `/report/<id>?t=<192-bit random token>`
   (`utils/reportShareToken.js`, `User.reportShareToken`, generated at
   report save and at admin delivery; email/WhatsApp link builders and the
   frontend fetch updated). Owner session and admin tokens also work.
   **Consequence: old token-less links stop working** — candidates need the
   new link from email/admin. That is the point of the fix; flag it at
   merge time.
3. **Fake LinkedIn pillar.** With no LinkedIn URL, the LinkedIn section
   itself already showed an honest empty state, but
   `computeCareerGpsScore` invented a LinkedIn score of 65 with
   proportional sub-checks and a "Strong Match" consistency badge
   (18/25), and the snapshot card displayed it. Resume agent failure
   similarly invented 68. Fix: unavailable pillar = 0 earned, no checks,
   `score: null`, `dataAvailable: false`, consistency
   `Unverified (Unlinked)`; snapshot shows "Not provided" with an honest
   explanation. This aligns with `reportGeneration`, which already gave
   LinkedIn 0/25 when missing. Visible effect: no-LinkedIn candidates'
   frontend GPS total drops by the invented points — that is the honesty
   fix working, not a regression.
4. **Sample-person fallback.** Unused `ResumeAIBreakdown` fell back to a
   mock person ("Alex Mercer") when resume data was missing. Removed;
   honest empty state instead. (`MOCK_REPORT` in `ReportDashboard` is
   gated behind explicit `mock=true` / `/report-preview` and was left, but
   it has no visible "sample" banner — worth adding.)

### Checked, no cross-candidate leak found (evidence)

- **LinkedIn agent fail/empty:** `makeUnavailableLinkedinAgent` returns
  `dataAvailable:false, score:null, issues:[], optimizations:null`;
  `generateReportBundle` and `saveAnswers` clear stored LinkedIn fields on
  missing/mismatched URL and only accept profile data whose slug matches
  the submitted URL; frontend `LinkedInDeepDiagnosis` early-returns the
  unavailable card and slug-checks profile data; `AgentScoreboard` omits
  the LinkedIn card when unavailable.
- **7-day AgentRun cache:** resume key = hash(resume + JD + role + bucket +
  version + scorecard); LinkedIn key = profile id + resume fingerprint +
  role + posts fingerprint. Note: `runCareerAgents` (orchestrator) has no
  caller in the current production path — report generation runs through
  `services/reportGeneration.js`. The LinkedIn cache key can fall back to
  name/role fingerprints in the orchestrator; if the orchestrator is ever
  wired back in, tighten that key first.
- **LLM gateway cache:** only active when a caller passes `contentHash`;
  the resume synthesis hash covers the full compact resume + dossier, so
  identical input is required for a hit.
- **Report jobs:** poll/SSE endpoints verify `job.userId === req.userId`
  (or admin). Minor note: poll fallback returns the user's previous
  `aiReport` as "done" while a new job runs — same candidate, but stale.
- **Chatbot dossier:** loaded by verified session userId; guard blocks
  body/query userId mismatch. No "latest user" fallback.
- **Frontend storage:** report/form data in tab-isolated `sessionStorage`,
  legacy localStorage keys actively removed on reset/upload.
- **Unauthenticated LinkedIn `/scrape`:** scrapes any public profile URL
  given to it (cost/abuse concern, not a candidate-data leak). Consider
  putting it behind `userSessionGuard`.
- **Teaser config** returns another user's `reportUnlocked` boolean by id —
  minor information disclosure, left as-is.

## 2. Why the diagnosis felt templated (audit)

- Production bottleneck: Atlas LLM synthesis produces a bottleneck, then
  `normalizeAtlasShapes` **overwrites** `report.primary_bottleneck` with
  the deterministic funnel-phase title from `diagnoseFunnelPhase90d`.
  Thresholds are extreme (Phase 2 needs ≥36 screens+assessments/90d,
  Phase 4 needs ≥5 finals), so most candidates land in Phase 1 with the
  identical title — the OPT fresher and the career switcher fixtures get
  the same bottleneck text for completely different causes.
- `synthesizeRootCauseAndActions` (assessmentAgent) is a 6-phase fixed
  text library; `dynamicActionPlanAgent` prompt mandates playbook
  grounding. The playbook itself (29 situations) contains real-market
  patterns worth keeping as a reference library — which is how the new
  path uses it.
- Frontend backfills `evaluateAssessmentPersona` when bottleneck/phase
  look missing, adding a third diagnosis source.

## 3. Scoring audit + new design (shadow)

Old scoring problems, with fixture evidence:

| Profile | Old report score (4×25) | Old frontend GPS | Problem shown |
|---|---|---|---|
| OPT fresher, no LinkedIn | 29 | 53 | Two totals for one candidate; GPS included invented LinkedIn 18/25 |
| H-1B senior, 6 finals, 0 offers | 84 | 84 | Interview pillar ignores final-round failure |
| QA→Data switcher | 52 | 66 | Two totals again; sub-checks are one ratio spread out |

- `computeCareerGpsScore`: every resume/LinkedIn sub-check is
  `max * overallRatio` — fake precision, nothing measured separately.
  Outreach/funnel checks award points for missing answers (defaults).
- `reportGeneration` second score: no applications ⇒ outbound invented
  48–72 from market match; no screens ⇒ interview invented 50–76 from
  resume score; defaults 72/70/62/88 exist (mostly unreachable today
  because triage always computes values, but they are landmines).
- Neither score explains the bottleneck; the number floats next to it.

New `evidenceScore.js` (shadow only, same flag): every check is measured
from dossier evidence or explicitly unavailable and excluded from the
denominator; conversion checks enforce minimum samples; overall score is
`null` ("insufficient data") below 50% coverage; confidence and coverage
travel with the score; weakest measured pillar/funnel stage is named as
the bottleneck link; honesty note states the score does not predict
hiring. Fixture results (mock run): OPT fresher 27 (coverage 0.6, low
confidence, LinkedIn unavailable), H-1B senior 79 (coverage 1.0),
switcher 55 (coverage 0.9).

Decision: implemented in shadow because it is a pure function of the
dossier and cannot affect candidates. Promoting it to candidate-facing
needs Aditya's call after comparing shadow rows, plus frontend work to
render unavailable checks honestly.

## 4. Dynamic diagnosis design (Phase 1 scope: bottleneck only)

- `causeDossier.js` — structured evidence with stable ids (E1…), PII
  redacted (name/email/phone/URLs), missing data explicit, phase included
  as a labelled signal.
- `diagnosisPrompt.js` — dossier-only facts, evidence citations required,
  playbook as reference library (use only on evidence fit, say when none
  fit), calibrated confidence, alternative cause, unknowns, falsifiable
  first test, no predictions.
- `diagnosisJudge.js` — deterministic gate: schema, evidence refs exist,
  primary cause ≥2 refs, numbers must exist in dossier, swap test
  (≥2 candidate-specific tokens), generic-phrase and slop rejection
  (reuses judgeAgent's banned pattern when loadable; the existing judge
  itself is report/bullet-shaped and cannot gate a diagnosis), playbook
  id discipline, no LinkedIn claim without LinkedIn data. One rewrite
  with judge feedback, then `JUDGE_REJECTED`.
- `dynamicDiagnosisShadow.js` — injectable core (mock-testable).
- `dynamicDiagnosisAdapter.js` — real gateway/AgentRun wiring, loaded
  only when the flag is on.
- Fixtures: `fixtures/sampleProfiles.json` (3 profiles; old values
  manually derived from code formulas, new diagnoses clearly labelled
  MOCK — no live LLM was available in the build environment).
- Tests: `backend/tests/verify_dynamic_diagnosis_shadow.js`
  (`node backend/tests/verify_dynamic_diagnosis_shadow.js`) — leak
  assertions, redaction, no-LinkedIn empty state, two-candidate isolation,
  judge rejection, mock shadow success/reject/error paths.

## 5. What is NOT done / next steps

- Live LLM verification needs an environment with OpenRouter/Groq keys:
  set the flag, generate one report, check
  `GET /api/admin/dynamic-diagnosis/shadow`.
- Existing backend test scripts were not run in the build environment
  (cloned repo was flagged by an execution-risk check; existing code was
  read and syntax-checked, new pure modules were executed). Run the
  repo's `backend/tests/verify_*.js` suite before merging.
- Frontend build was not run for the same reason; JSX edits are small and
  need a build check.
- Share-token lifecycle (implemented in critic round): only the SHA-256
  hash is stored, 90-day expiry, rotation on every delivery/preview
  (newest link works, older links stop). **Old token-less report links
  stop working after merge** — candidates with an old link need a fresh
  link: admin re-delivery or a new preview email issues one
  automatically. Plan a resend for recently delivered candidates before
  or right after merging.
- `USER_SESSION_SECRET` should be set explicitly in production. If it is
  missing, candidate tokens are now signed with a key DERIVED from
  `ADMIN_SESSION_SECRET` (never the admin secret itself) and admin
  verification requires `role: 'admin'` + the admin email, so a candidate
  token cannot become an admin token either way. Candidate tokens issued
  under the old shared-secret fallback stop verifying (24h TTL; OTP
  re-login).
- LinkedIn `/scrape` remains unauthenticated by design for now: it runs
  during assessment, before the candidate necessarily has a session, so
  gating it could break the prefetch flow. It is rate-limited
  (aiLimiter) and only scrapes a public profile URL the caller supplies.
  Revisit if abuse appears.
- Phase 2 candidates: dynamic 7-day / 30-60-90 plans driven by the
  diagnosed cause, candidate-facing evidence score, admin UI page in the
  admin repo, orchestrator cache-key tightening if it returns.

## 6. v2-dev branch + coupon (access code) flow interaction

Checked 2026-12-21: `v2-dev` head == `main` head == this branch's base
(`67c9232`, the single-use access-code unlock commit). There is currently
**zero divergence**, so no merge conflict exists today. Future conflict
risk is in files both lines of work touch: `ReportDashboard.jsx`,
`UnlockModal.jsx`, `src/lib/api.js`, `backend/server.js`,
`backend/routes/adminRoutes.js`, `backend/models/User.js`,
`assessmentController.js` (teaser/public report). Decide merge order
before v2-dev diverges further in those files.

Coupon flow as implemented on main: `POST /api/report/redeem-code`
(userSessionGuard + OTP-verified) atomically redeems a 6-char single-use
code, sets `reportUnlocked=true` + `accessGrant{source:'coupon'}`, and
returns the full report in the same response. The full report is
generated up front and teaser-redacted; there is no separate
unlock-time generation step. Coupon entry shows the modal's redeeming
spinner, then the dashboard swaps in the full report. Normal unlock
(WhatsApp/call -> manual admin unlock) takes effect on next
teaser-config/refetch.

Interaction with this branch:
- Share-token/report-auth changes do not lock out coupon candidates:
  redeem uses the candidate's own session token; teaser-config reveals
  `reportUnlocked` to the authorized owner session (dashboard now sends
  the Authorization header); the redeem response itself sets unlocked
  state locally. Only pre-merge session tokens signed under the old
  shared secret stop verifying (OTP re-login, 24h TTL).
- Share-token rotation happens on report generation and on
  delivery/preview email, not on coupon redeem. A coupon candidate who
  later opens an older emailed link after a newer delivery email was
  sent must use the newest link; the logged-in path is unaffected.
- Shadow diagnosis runs at report generation for every candidate,
  including coupon/feedback candidates (unlock source is decided after
  generation, so the shadow row does not tag coupon vs normal; join
  `userId` -> `accessGrant` in admin analysis if cohort splits are
  needed). Feedback candidates are therefore covered by shadow
  comparison exactly like normal candidates, subject to the same
  dedupe/daily-cap guards.
