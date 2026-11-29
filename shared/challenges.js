// Three daily challenges, the same for everyone, picked from the date. Progress is measured from the
// runs the server recorded today, so it cannot be faked from the browser.
import { rng, hashSeed } from './sims/det.js';

export const CHALLENGE_COINS = 40;

// metric: best = highest score today, plays = finished runs, wins = runs won, games = different games
const POOL = [
  { id: 'survive-60', game: 'survival', metric: 'wins', target: 1, text: 'Survive the full 60 seconds' },
  { id: 'survive-500', game: 'survival', metric: 'best', target: 500, text: 'Score 500 in 60-Second Survival' },
  { id: 'snake-500', game: 'snake', metric: 'best', target: 500, text: 'Score 500 in Snake Royale' },
  { id: 'snake-3', game: 'snake', metric: 'plays', target: 3, text: 'Play 3 rounds of Snake Royale' },
  { id: 'brain-900', game: 'brain', metric: 'best', target: 900, text: 'Score 900 in the Daily Brain Battle' },
  { id: 'brain-2', game: 'brain', metric: 'plays', target: 2, text: 'Finish 2 Brain Battle rounds' },
  { id: 'rush-400', game: 'rush', metric: 'best', target: 400, text: 'Score 400 in Bonk Rush' },
  { id: 'merge-1500', game: 'merge', metric: 'best', target: 1500, text: 'Score 1,500 in Bonk Merge' },
  { id: 'golf-3', game: 'golf', metric: 'plays', target: 3, text: 'Finish 3 golf courses' },
  { id: 'royale-win', game: 'royale', metric: 'wins', target: 1, text: 'Win a Last Bonk Standing match' },
  { id: 'royale-3', game: 'royale', metric: 'plays', target: 3, text: 'Play 3 online Bonk matches' },
];
const ANY = [
  { id: 'any-3', game: null, metric: 'plays', target: 3, text: 'Finish 3 games' },
  { id: 'any-5', game: null, metric: 'plays', target: 5, text: 'Finish 5 games' },
  { id: 'mix-2', game: null, metric: 'games', target: 2, text: 'Play 2 different games' },
  { id: 'mix-3', game: null, metric: 'games', target: 3, text: 'Play 3 different games' },
];

export function dailyChallenges(day) {
  const r = rng(hashSeed('challenges-' + day));
  const picks = [ANY[r.int(ANY.length)]];
  const pool = [...POOL];
  while (picks.length < 3) {
    const [c] = pool.splice(r.int(pool.length), 1);
    if (!picks.some((p) => p.game === c.game)) picks.push(c);
  }
  return picks;
}

/** `rows` are today's per-game stats: [{ game, best, plays, wins }]. */
export function progressOf(challenge, rows) {
  const mine = challenge.game ? rows.filter((r) => r.game === challenge.game) : rows;
  if (challenge.metric === 'games') return mine.filter((r) => r.plays > 0).length;
  if (challenge.metric === 'best') return mine.reduce((m, r) => Math.max(m, r.best), 0);
  return mine.reduce((n, r) => n + r[challenge.metric], 0);
}
