// Writes one finished game into the all-time and per-day score tables.
import { isoDay } from '../shared/dates.js';
import { dayKey } from '../shared/progress.js';

export async function recordScore(env, userId, game, score, won = false) {
  const now = Date.now();
  const win = won ? 1 : 0;
  const day = dayKey();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO scores (game, user_id, best, plays, wins, day, day_best, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?, ?)
       ON CONFLICT(game, user_id) DO UPDATE SET
         updated_at = CASE WHEN excluded.best > best THEN excluded.updated_at ELSE updated_at END,
         best = MAX(best, excluded.best), plays = plays + 1, wins = wins + excluded.wins,
         day_best = CASE WHEN day = excluded.day THEN MAX(day_best, excluded.day_best) ELSE excluded.day_best END,
         day = excluded.day`
    ).bind(game, userId, score, win, day, score, now),
    env.DB.prepare(
      `INSERT INTO daily_scores (day, game, user_id, best, plays, wins, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)
       ON CONFLICT(day, game, user_id) DO UPDATE SET
         updated_at = CASE WHEN excluded.best > best THEN excluded.updated_at ELSE updated_at END,
         best = MAX(best, excluded.best), plays = plays + 1, wins = wins + excluded.wins`
    ).bind(isoDay(), game, userId, score, win, now),
  ]);
}
