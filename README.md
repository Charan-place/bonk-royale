# PlayBonkRoyale

Free browser games for all ages at [playbonkroyale.com](https://playbonkroyale.com): online battles, daily runs, leaderboards, daily challenges and one character across every game. Vite on the client; Cloudflare Workers, Durable Objects and D1 on the server.

Games: Last Bonk Standing (online multiplayer), 60-Second Survival, Snake Royale, Brain Battle, Bonk Rush, Hot Potato Bonk, Bonk Merge, Bonk Golf, Daily Bonk.

More: [audit, design, roadmap and costs](docs/AUDIT.md) · [testing report](docs/TESTING.md) · [analytics](docs/ANALYTICS.md) · [branching](docs/BRANCHING.md)

## What's inside
| Part | Where |
|---|---|
| Game list | `shared/catalog.js` |
| Rules shared by browser and server | `shared/` (`sims/` holds the replayable games) |
| Website pages | `client/index.html`, `client/games/`, `client/leaderboards/`, `client/src/site/` |
| Games | `client/src/games/`, shared shell in `client/src/platform/` |
| API and run checking | `src/api.js`, `src/runs.js`, `src/stats.js`, `src/verifier.js` |
| Multiplayer | `src/match.js`, `src/party.js`, `src/hub.js` |
| Database | `migrations/` |

There is no chat. Display names are limited to letters, numbers and spaces with a profanity filter. Rewards and unlocks are computed on the server, and nothing is sold.

## Run locally
```bash
npm install
npm run db:local        # create or update the local database
npm run build           # build the site into dist/
npm run dev             # http://localhost:8787
npm test                # unit tests
BASE=http://localhost:8787 node tests/integration.mjs   # end to end, with the dev server running
```
No secrets are needed. `.dev.vars.example` lists the two optional settings.

## Add a game
1. Add it to `shared/catalog.js` and its rules and rewards to `shared/games.js`.
2. Add `client/games/<slug>/index.html` and `client/src/games/<id>/main.js` using `createShell`; call `shell.begin()` when a run starts and `shell.finish()` when it ends.
3. Add a cover in `client/src/platform/art.js`, and the address to `public/sitemap.xml`.

`npm test` fails if a catalog game is missing its page, rules or sitemap entry.

## Deploy by hand (existing site)
Database changes go first, then the code.
```bash
npx wrangler d1 export bonk-db --remote --output ~/bonk-backup.sql   # backup
npm run db:remote                                                    # apply new migrations
npm run deploy                                                       # build and publish
curl -fsS https://playbonkroyale.com/api/health
```
To undo a bad release: `npx wrangler rollback`. Migrations only add tables and columns, so the previous code keeps working.

## Releases
Changes go through pull requests: feature branch to `develop`, then `main`, then `release/1.1`. See [docs/BRANCHING.md](docs/BRANCHING.md). The GitHub workflow is meant to ship `release/1.1` automatically but is not working yet, so deploy by hand (above).

## First-time setup (new Cloudflare account)
`npx wrangler login`, then `npx wrangler d1 create bonk-db` and paste the printed id into `wrangler.jsonc`. Set your domain under `routes` and `ALLOWED_HOSTS`, then follow the deploy steps above.

## Cost notes
Durable Objects are billed by active time. A match room only runs while a match is active, and an idle player holds one small socket. The free plan covers early traffic; at real scale use the Workers Paid plan ($5/month). Cloudflare shows usage under Workers & Pages > Observability.

## Ads and revenue
Ads stay off until `client/src/config.js` has your ids (empty = no ads, no broken boxes). Preview the layout at `/games/last-bonk-standing/?ads=preview`.
1. Apply for **AdSense for Games / H5 Games Ads** with your domain (needs the privacy page, which is included).
2. Put the publisher id and slot ids in `client/src/config.js`, set `h5Ads: true`, add your line to `public/ads.txt`, rebuild and deploy.
3. Layout: on game pages 160x600 rails on desktop (never over the game) and a 320x50 banner on phones outside matches; one banner at the foot of website pages; in Last Bonk Standing an interstitial every 3rd match (90s cooldown) and an opt-in "watch an ad for +30 coins" button (max 5/day).
4. **Children:** this game is for mixed audiences including kids. In AdSense, enable the child-directed / under-age-of-consent treatment for the site (non-personalised ads) and turn on Google's consent message (Privacy & messaging). This is a policy choice only you can make for your account; the safest setting is non-personalised ads everywhere.
5. Also list the game on Poki, CrazyGames and GameDistribution for distribution (they handle ads and take a revenue share).

## Security notes
- Tokens are random 256-bit values, stored hashed in D1, and sent in the `Sec-WebSocket-Protocol` header and `Authorization` header, never in URLs.
- WebSockets are origin-checked, rate limited, and size limited. Private match rooms only accept the players the party put on the list.
- Friend requests need acceptance. "Players you met" can only be added if you actually played them.
- Every solo result needs a one-use run ticket from the server. Survival and Snake are replayed and Brain Battle is re-scored on the server; the other solo games have time and rate limits.
- No secrets live in the client or the repo. Ad ids are public by design.

## Known limits
See the roadmap in [docs/AUDIT.md](docs/AUDIT.md).
