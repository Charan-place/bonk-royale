// Server-side rules for every game: which runs can be verified, plausibility limits and rewards.
// The server uses this to accept a finished run; the client uses it for offline play.

/**
 * verify: 'replay'  the server re-plays the recorded inputs (survival, snake)
 *         'answers' the server re-scores the recorded answers (brain)
 *         'limits'  score is checked against the time the server saw the run take
 *         'server'  the whole match runs on the server (royale)
 */
export const GAMES = {
  royale: { verify: 'server', maxScore: 5000 },
  survival: { verify: 'replay', maxScore: 20000, saveMax: 600 },
  snake: { verify: 'replay', maxScore: 60000, saveMax: 600 },
  brain: { verify: 'answers', maxScore: 4000, saveMax: 600 },
  golf: { verify: 'limits', maxScore: 300, minMs: 1500, saveMax: 600 },
  merge: { verify: 'limits', maxScore: 400000, minMs: 8000, perSec: 1500, saveMax: 600 },
  rush: { verify: 'limits', maxScore: 6000, minMs: 3000, perSec: 90, saveMax: 600 },
  potato: { verify: 'limits', maxScore: 150, minMs: 8000, saveMax: 600 },
  daily: { verify: 'limits', maxScore: 1000, minMs: 4000, saveMax: 600 },
};

export const isGame = (g) => typeof g === 'string' && Object.prototype.hasOwnProperty.call(GAMES, g);
/** Games a browser may start and report itself (royale results come from the match server). */
export const isRunnable = (g) => isGame(g) && GAMES[g].verify !== 'server';

/** Highest score a limits-checked run could reach in `ms`. */
export function scoreCeiling(game, ms) {
  const g = GAMES[game];
  if (!g.perSec) return g.maxScore;
  return Math.min(g.maxScore, g.perSec * (Math.max(0, ms) / 1000 + 5));
}

const cap = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(v)));

/** XP and coins for one finished run. Every number is bounded, so a forged score cannot farm rewards. */
export function gameReward(game, score) {
  const s = Math.max(0, Math.min(GAMES[game].maxScore, Math.floor(Number(score) || 0)));
  switch (game) {
    case 'survival':
      return { xp: cap(5 + s / 30, 5, 80), coins: cap(2 + s / 60, 2, 50) };
    case 'snake':
      return { xp: cap(5 + s / 60, 5, 80), coins: cap(2 + s / 120, 2, 50) };
    case 'brain':
      return { xp: cap(5 + s / 30, 5, 80), coins: cap(2 + s / 60, 2, 50) };
    case 'golf': // score = stars earned on the course (1..3)
      return { xp: cap(10 + s * 8, 0, 34), coins: cap(4 + s * 4, 0, 16) };
    case 'merge':
      return { xp: cap(5 + s / 120, 5, 80), coins: cap(2 + s / 250, 2, 50) };
    case 'rush':
      return { xp: cap(4 + s / 25, 4, 80), coins: cap(2 + s / 40, 2, 50) };
    case 'potato': // score = 10 per round survived + 30 for winning + 1 per pass
      return { xp: cap(10 + s * 0.5, 10, 70), coins: cap(4 + s * 0.3, 4, 40) };
    case 'daily': // score = points
      return { xp: cap(20 + s / 50, 20, 40), coins: cap(15 + s / 100, 15, 25) };
    default:
      return { xp: 0, coins: 0 };
  }
}
