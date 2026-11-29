# PlayBonkRoyale: audit, research and plan

Date: 29 November 2026

## A. Architecture and status before this release

| Part | Technology |
|---|---|
| Client | Vite multi-page site, plain JavaScript, HTML canvas; Three.js only for the island battle |
| Server | One Cloudflare Worker serving the API, WebSockets and static files |
| Real time | Durable Objects: match rooms, parties, presence, rate limiting |
| Data | Cloudflare D1 (SQLite) with numbered migrations |
| Accounts | Anonymous device token (stored hashed); optional Google sign-in for 13+ |
| Hosting | playbonkroyale.com; deploys by hand with Wrangler (the GitHub Actions workflow is not working) |

Live games: Last Bonk Standing (then called Bonk Royale), Bonk Golf, Bonk Merge, Hot Potato Bonk, Bonk Rush, Daily Bonk. 27 tests passed and `npm audit` reported no vulnerabilities in runtime dependencies.

## B. Kept and reused

All six games, accounts and Google sign-in, online matches, parties, friends and invites, cosmetics and capsules, the shared game shell, creature artwork, sound, share cards, service worker. Nothing was rewritten and no framework was changed: moving to Next.js or React would have replaced working code without adding anything a player would notice.

## C. Problems found, and what happened to them

| Problem | Effect | Status |
|---|---|---|
| `.grid` style collided between two stylesheets | The games page showed only 3 of 6 games | Fixed (page rebuilt) |
| Deleting an account left scores and saved progress behind | Privacy policy promise broken; ghost leaderboard rows | Fixed, old rows removed by migration |
| Data download omitted scores, saves and email | Incomplete export | Fixed |
| Leaderboard accepted any score the browser sent | Easy cheating | Fixed for new games (server replay); older games now need a one-use run ticket and have time limits |
| Daily puzzle limit was a rolling 24 hours | Could refuse the next day's score | Fixed (calendar day) |
| Unknown addresses returned the homepage with status 200 | Bad for search engines | Fixed (real 404 page) |
| Leaderboard made about 40 database queries per view | Slow and costly | Fixed (one joined query) |
| No HSTS header; page could be framed; socket allow-list included every `*.workers.dev` | Weaker security | Fixed |
| Homepage loaded the 3D engine (about 170 KB compressed) | Slow first visit | Fixed: the 3D engine loads only on its game page |
| Royale header buttons fell off narrow phones; game titles cut off | Mobile usability | Fixed |

## Research

Sources are public pages found by web search. Sponsored and self-reported figures are marked.

- Poki's State of Web Gaming report (June 2026, commissioned by Poki; 2,000 US and UK web gamers): 37% play several times a day and about 58% say they play because games are free. <https://poki.com/blog/state-of-web-gaming-report-2026>
- CrazyGames US analysis (May 2026, its own traffic): about 79% of web games are hypercasual. <https://www.gamespress.com/Browser-game-platform-CrazyGames-releases-extensive-analysis-of-US-bro>
- CrazyGames developer documentation: strong games often reach 10 to 15% day-one retention. <https://docs.crazygames.com/resources/basic-launch-metrics/>
- India: free, casual, no-download play is reported as a growth area, and cricket titles lead downloads. <https://www.onmanorama.com/news/business/2026/07/07/after-india-s-real-money-gaming-ban-free-casual-play-is-where-the-growth-is-now.html>
- Daily puzzles with shareable results suit browsers well (secondary blog sources, treat as directional). <https://dinogame.gg/blog/browser-game-renaissance-2026/>

Not established: reliable current player numbers per game, replay rates per genre, or browser-specific Gen Z preferences. The other sites named in the brief (Miniclip, Y8, itch.io, Newgrounds, Roblox, the .io titles) were not studied one by one.

### Where PlayBonkRoyale can differ (judgement, not data)

1. **Fair daily runs.** Everyone gets the same Survival run and Brain Battle each day, and the server checks the result. Scores are worth comparing.
2. **One character across original games.** Level, looks, streak and badges carry everywhere.
3. **Safe for all ages.** No chat, filtered names, no purchases.
4. **Indian originals** (Auto Raja, Gully Cricket, Shaadi Mayhem, Traffic King) as a later category.

## D. Website design

Deep violet arena at night; gold for the crown and main action; pink, cyan and lime to tell games apart; Lilita One headings, Nunito text. The homepage leads with a live animation of the flagship game, then recently played, trending (real starts over 7 days, hidden until there is data), all games with category filters, three daily challenges, champions and questions. Phones get a bottom tab bar.

Only categories with a playable game are shown. No player counts are displayed.

## E. Game architecture

- `shared/catalog.js` is the single list of games.
- Survival and Snake are **deterministic simulations** (`shared/sims/`). The browser records input changes; a Durable Object replays them and computes the score.
- Brain Battle questions come from a seed; the server scores the answers.
- Last Bonk Standing is simulated on the server.
- Golf, Merge, Rush, Hot Potato and Daily report a score, limited by run tickets, time and rate limits.
- `platform/shell.js` gives every solo game the top bar, help, pause, results, rewards, leaderboard and sharing.

Limits of the anti-cheat: a skilled bot can still play legitimately by the rules, and Brain Battle answers can be computed from the seed. Replay checking stops invented scores, not automated play.

## F. Roadmap

| Stage | Content | State |
|---|---|---|
| 1 Foundation | Homepage, navigation, categories, profiles, leaderboards, challenges, achievements, analytics, SEO | Done |
| 2 First release | 60-Second Survival, Snake Royale, Brain Battle | Done |
| 3 Social | Draw & Guess Royale (private rooms, English, Hindi, Telugu words); Last Bonk Standing character and arena choice, more arenas, spectating | Next |
| 4 Expansion | Obby Rush, Ragdoll Knockout, Auto Raja, Gully Cricket Royale, Shaadi Mayhem, Traffic King, online Snake | Later |

Before stage 3: free-text guessing and free drawing between strangers is unsafe for children. Recommended design: private rooms only, guesses shown only when correct, no open chat.

Smaller gaps in this release: Brain Battle has no multiplayer rooms and no Hindi or Telugu categories; share previews use one site-wide image; there is no analytics dashboard (see `docs/ANALYTICS.md`).

## G. Running costs

Cloudflare free plan limits (check current values before relying on them):

| Service | Free allowance per day | Source |
|---|---|---|
| Workers requests | 100,000 (static files do not count) | <https://developers.cloudflare.com/workers/platform/limits/> |
| D1 rows read / written | 5,000,000 / 100,000 | <https://developers.cloudflare.com/d1/platform/pricing/> |
| Durable Objects requests / duration | 100,000 / 13,000 GB-s | <https://developers.cloudflare.com/durable-objects/platform/pricing/> |

- **Today: $0 per month** apart from the domain renewal charged by your registrar.
- **First limit reached (estimate, not measured):** database writes. A finished game writes roughly 15 rows, so about 5,000 to 7,000 games per day.
- **Beyond that:** Workers Paid starts at $5 per month and raises the limits; usage above its allowances is billed. <https://developers.cloudflare.com/workers/platform/pricing/>
- When a free limit is hit, requests fail until 00:00 UTC. Set a usage notification in the Cloudflare dashboard.
- To check after deploy: the Workers free plan allows 10 ms of CPU per request, which is why replays run in a Durable Object (documented default 30 s). Cloudflare's pages do not clearly say the free plan gets that budget. Play one full Snake round on the live site; if the score is not saved, the paid plan is needed.
