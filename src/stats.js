// Leaderboards, trending games, daily challenges and player statistics.
import { CATALOG } from '../shared/catalog.js';
import { isGame } from '../shared/games.js';
import { periodStart, daysAgo, isoDay } from '../shared/dates.js';
import { dailyChallenges, progressOf, CHALLENGE_COINS } from '../shared/challenges.js';
import { achievementsFor } from '../shared/achievements.js';
import { saveUser, ownProfile } from './db.js';

export const PERIODS = ['today', 'week', 'month', 'all'];
const TOP = 20;
// only what other players may see: never friend codes, emails or internal ids
const FACE = 'u.name_a, u.name_b, u.name_n, u.alias, u.kind, u.col, u.hat';
const face = (r) => ({ name: [r.name_a, r.name_b, r.name_n], alias: r.alias || '', kind: r.kind, col: r.col, hat: r.hat });

/** Best score per player for a game in a period, highest first. */
function boardQuery(env, game, period, limit) {
  if (period === 'all') {
    return env.DB.prepare(`SELECT s.user_id, s.best AS score, ${FACE} FROM scores s JOIN users u ON u.id = s.user_id WHERE s.game = ? AND s.best > 0 ORDER BY s.best DESC, s.updated_at ASC LIMIT ?`).bind(game, limit);
  }
  return env.DB.prepare(
    `SELECT d.user_id, MAX(d.best) AS score, ${FACE} FROM daily_scores d JOIN users u ON u.id = d.user_id
     WHERE d.game = ? AND d.day >= ? AND d.best > 0 GROUP BY d.user_id ORDER BY score DESC, MIN(d.updated_at) ASC LIMIT ?`
  ).bind(game, periodStart(period), limit);
}

export async function leaderboard(env, game, period, meId = 0) {
  if (!isGame(game) || !PERIODS.includes(period)) return null;
  const rows = (await boardQuery(env, game, period, TOP).all()).results;
  const top = rows.map((r) => ({ ...face(r), score: r.score, me: r.user_id === meId }));
  const mine = { score: 0, rank: 0 };
  if (meId) {
    const all = period === 'all';
    const row = all
      ? await env.DB.prepare('SELECT best AS score FROM scores WHERE game = ? AND user_id = ?').bind(game, meId).first()
      : await env.DB.prepare('SELECT MAX(best) AS score FROM daily_scores WHERE game = ? AND user_id = ? AND day >= ?').bind(game, meId, periodStart(period)).first();
    mine.score = row?.score || 0;
    if (mine.score > 0) {
      const above = all
        ? await env.DB.prepare('SELECT COUNT(*) AS n FROM scores WHERE game = ? AND best > ?').bind(game, mine.score).first()
        : await env.DB.prepare('SELECT COUNT(DISTINCT user_id) AS n FROM daily_scores WHERE game = ? AND day >= ? AND best > ?').bind(game, periodStart(period), mine.score).first();
      mine.rank = above.n + 1;
    }
  }
  return { top, mine };
}

/** The number one player of every game for today, this week and all time. */
export async function champions(env) {
  const out = {};
  for (const period of ['today', 'week', 'all']) {
    const results = await env.DB.batch(CATALOG.map((g) => boardQuery(env, g.id, period, 1)));
    out[period] = results.flatMap((res, i) => (res.results[0] ? [{ game: CATALOG[i].id, score: res.results[0].score, ...face(res.results[0]) }] : []));
  }
  return out;
}

/** Game ids ordered by real starts in the last 7 days. Empty until there is data. */
export async function trending(env) {
  const rows = await env.DB.prepare("SELECT game, SUM(count) AS n FROM metrics WHERE name = 'game_start' AND game != '' AND day >= ? GROUP BY game ORDER BY n DESC LIMIT 6").bind(daysAgo(6)).all();
  return rows.results.map((r) => r.game);
}

async function todayRows(env, userId) {
  return (await env.DB.prepare('SELECT game, best, plays, wins FROM daily_scores WHERE user_id = ? AND day = ?').bind(userId, isoDay()).all()).results;
}
async function claimedToday(env, userId) {
  const rows = await env.DB.prepare('SELECT challenge FROM claims WHERE user_id = ? AND day = ?').bind(userId, isoDay()).all();
  return new Set(rows.results.map((r) => r.challenge));
}

export async function challengeState(env, me) {
  const [rows, claimed] = await Promise.all([todayRows(env, me.id), claimedToday(env, me.id)]);
  const list = dailyChallenges(isoDay()).map((c) => {
    const progress = Math.min(c.target, progressOf(c, rows));
    return { ...c, progress, done: progress >= c.target, claimed: claimed.has(c.id) };
  });
  return { challenges: list, coins: CHALLENGE_COINS };
}

/** Pays out one finished challenge, once. Clearing all three also earns a capsule. */
export async function claimChallenge(env, me, before, id) {
  const state = await challengeState(env, me);
  const c = state.challenges.find((x) => x.id === id);
  if (!c) return { error: 'That challenge has ended.' };
  if (!c.done) return { error: 'Not finished yet!' };
  const insert = await env.DB.prepare('INSERT OR IGNORE INTO claims (user_id, day, challenge) VALUES (?, ?, ?)').bind(me.id, isoDay(), c.id).run();
  if (insert.meta.changes !== 1) return { error: 'Already claimed today' };
  const capsule = state.challenges.every((x) => x.id === c.id || x.claimed);
  me.coins += CHALLENGE_COINS;
  if (capsule) me.capsules += 1;
  await saveUser(env, before, me);
  return { coins: CHALLENGE_COINS, capsule, profile: ownProfile(me) };
}

export async function playerStats(env, me) {
  const rows = (await env.DB.prepare('SELECT game, best, plays, wins FROM scores WHERE user_id = ?').bind(me.id).all()).results;
  const games = Object.fromEntries(rows.filter((r) => isGame(r.game)).map((r) => [r.game, { best: r.best, plays: r.plays, wins: r.wins }]));
  // matches and wins on the account cover every online Bonk match, including ones from before per-game records
  const solo = Object.entries(games).filter(([id]) => id !== 'royale').map(([, g]) => g);
  const stats = {
    matches: me.matches,
    wins: me.wins,
    kos: me.kos,
    streak: me.streak,
    plays: me.matches + solo.reduce((n, g) => n + g.plays, 0),
    totalWins: me.wins + solo.reduce((n, g) => n + g.wins, 0),
    games,
  };
  return { stats, achievements: achievementsFor(stats) };
}
