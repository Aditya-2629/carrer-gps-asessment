# Paanch Recruiter Panel — DEV / TESTING ONLY

Aditya design (23 Dec 2026 IST): paanch specialized experienced-recruiter
seat, goal reject karna nahi — response-driven resume ko forward karne
layak banana. **Ye panel sirf development/testing pipeline mein hai.
Production mein OpenRouter se paanch API call kabhi nahi hongi** —
production mein zyada se zyada ek chhota critic call hai
(`backend/services/resumeCriticSeat.js`, ek call paanch lens).
Panel ki seekh code niyam ban kar production jaati hai, panel khud nahi.

Hard guard: `NODE_ENV=production` ya `RECRUITER_PANEL_PRODUCTION=1`
ho to module/runner throw karke ruk jayega.

## Seats
1. Six-second scan + headline + summary daava-vs-saboot
2. Bullets achievement/metric/tense/repetition/balance
3. Response/ATS skills wall + coverage — **veto seat**: skills trim /
   one-page / keyword hatane wala fix reject (USP guard)
4. Timeline/truth/red-flag — **override seat**: jhooth = overall
   not-yet; candidate fact prep verify, invent nahi, intern label nahi
5. Layout/bolding accomplishment/links/sections

Har seat verdict: `forward` / `forward-with-questions` / `not-yet`,
har finding exact line (quote) + fix + why.

## Chalao (dev mein)
```bash
cd ~/workspace/resume-foolproof-work/repo
node backend/dev/run-recruiter-panel.mjs --four-real
node backend/dev/run-recruiter-panel.mjs --input resume.json --jd-labels "SQL,Python" --out panel.json
node backend/dev/run-recruiter-panel.mjs --input resume.txt
# Bahar ke (Muse stand-in) seat jawab record karne ke liye:
node backend/dev/run-recruiter-panel.mjs --input resume.json --seat-answers answers.json
node backend/tests/verify_recruiter_panel_harness.js
```
`answers.json` shape: `[{"seat":1,"source":"recorded-stand-in","findings":[{"type":"...","quote":"exact line","fixed":"...","why":"...","fixable":true}]}]`
Bina exact line ke finding reject ho jayegi.

Koi live API call is harness mein hai hi nahi — kharcha zero.
Seat jawab deterministic stand-in (`recruiterPanel`) ya recorded JSON se aate hain.
