# Five Recruiter Panel — DEV / TESTING ONLY

Aditya design (23 Dec 2026 IST): five specialized experienced-recruiter
seats; the goal is not to reject — it is to make the response-driven resume fit to forward.
**This panel is only in the development/testing pipeline.
In production there will never be five API calls through OpenRouter** —
in production there is at most one small critic call
(`backend/services/resumeCriticSeat.js`, one call, five lenses).
The panel's learning goes to production as code rules; the panel itself does not.

Hard guard: if `NODE_ENV=production` or `RECRUITER_PANEL_PRODUCTION=1`,
the module/runner will throw and stop.

## Seats
1. Six-second scan + headline + summary claim-vs-proof
2. Bullets achievement/metric/tense/repetition/balance
3. Response/ATS skills wall + coverage — **veto seat**: skills trim /
   one-page / keyword-removing fix rejected (USP guard)
4. Timeline/truth/red-flag — **override seat**: a falsehood = overall
   not-yet; candidate fact to prep verify, no inventing, no intern label
5. Layout/bolding accomplishment/links/sections

Every seat verdict: `forward` / `forward-with-questions` / `not-yet`,
every finding an exact line (quote) + fix + why.

## Run it (in dev)
```bash
cd ~/workspace/resume-foolproof-work/repo
node backend/dev/run-recruiter-panel.mjs --four-real
node backend/dev/run-recruiter-panel.mjs --input resume.json --jd-labels "SQL,Python" --out panel.json
node backend/dev/run-recruiter-panel.mjs --input resume.txt
# To record outside (Muse stand-in) seat answers:
node backend/dev/run-recruiter-panel.mjs --input resume.json --seat-answers answers.json
node backend/tests/verify_recruiter_panel_harness.js
```
`answers.json` shape: `[{"seat":1,"source":"recorded-stand-in","findings":[{"type":"...","quote":"exact line","fixed":"...","why":"...","fixable":true}]}]`
A finding without an exact line will be rejected.

There is no live API call in this harness at all — cost zero.
Seat answers come from the deterministic stand-in (`recruiterPanel`) or recorded JSON.
