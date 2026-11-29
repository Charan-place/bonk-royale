# Testing report: 29 November 2026

Run locally against `wrangler dev` with a local D1 database. Production was not changed or load tested.

## Automated

| Suite | Command | Result |
|---|---|---|
| Unit tests (simulations, replay tampering, quiz correctness, catalog, challenges, achievements, analytics, sign-in token) | `npm test` | 54 passed |
| End to end (accounts, run tickets, replay checks, leaderboards, challenges, export and delete, friends, parties, duel, rematch, quick play) | `BASE=http://localhost:8787 node tests/integration.mjs` | 82 passed |
| Build | `npm run build` | Succeeds |

## In the browser

| Check | How | Result |
|---|---|---|
| Homepage, games search and filters, leaderboards, profile badges, challenge claim | Desktop Chrome | Works, no console errors |
| 60-Second Survival: play, pause, resume, result checked by server, rewards | Desktop Chrome and emulated phone with touch | Works |
| Snake Royale: steer, crash, result checked by server | Desktop Chrome and emulated phone with touch | Works |
| Brain Battle: full daily round graded by server; memory, visual and maths questions | Desktop Chrome and emulated phone | Works |
| Rush and Hot Potato finish and save; pause on Rush, Potato, Merge | Emulated phone | Works |
| Last Bonk Standing: old `/?join=` link opens the party; online match starts | Desktop Chrome and emulated phone | Works |
| Old `/play/...` addresses redirect; unknown address gives 404; security headers present | curl | Works |
| No sideways scrolling at 360 and 320 px (home, games, leaderboards, profile) | Emulated phone | Passes |

## Survival difficulty

Automated players on 100 seeds, after tuning: a precise bot survives the full minute 97% of the time, an average one 64%, a slow one 13%. People will generally do worse than these. Adjust with real data.

## Not tested

- Real iPhone, Android and tablet hardware; Safari and Firefox.
- Live Google sign-in on the new build.
- The phone share sheet.
- A full two-minute Snake round or a 60-second Survival win through the browser (covered by simulation tests).
- Replay CPU time on Cloudflare's free plan (see the last point in `AUDIT.md`).
- Behaviour under heavy traffic.
- Golf and Merge were opened and paused or listed, not played to the end.
