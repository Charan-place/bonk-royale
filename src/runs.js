// A run is a ticket: the server issues it when a game starts (choosing the random seed) and accepts
// exactly one result for it. Results are verified here before any score or reward is saved.
import { GAMES, isRunnable, scoreCeiling, gameReward } from '../shared/games.js';
import { grantXp } from '../shared/progress.js';
import { hashSeed } from '../shared/sims/det.js';
import { TICK_GAMES } from '../shared/sims/replay.js';
import { grade, isMode, levelOfKey } from '../shared/sims/brain.js';
import { isoDay } from '../shared/dates.js';
import { saveUser, randomToken, ownProfile } from './db.js';
import { recordScore } from './records.js';
import { allow } from './hub.js';

const RUN_LIFE_MS = 12 * 60 * 60 * 1000;
const OPEN_RUNS = 6;
const SLACK_MS = 1500;

export class RunError extends Error {}
const reject = (message) => {
  throw new RunError(message);
};

/** The seed for a new run. "Daily" games give every player the same challenge on the same day. */
export function seedFor(game, mode, level, day = isoDay()) {
  if (game === 'survival') return hashSeed(`survival-${day}`);
  if (game === 'brain' && mode === 'daily') return hashSeed(`brain-${day}-${level}`);
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

export async function startRun(env, me, body) {
  const game = body.game;
  if (!isRunnable(game)) reject('Unknown game');
  const mode = game === 'brain' ? (isMode(body.mode) ? body.mode : 'daily') : '';
  // the daily battle is the ranked one, so everyone plays it at the same level
  const level = game === 'brain' ? (mode === 'daily' ? 1 : levelOfKey(body.level)) : 0;
  const seed = seedFor(game, mode, level);
  const id = randomToken();
  const now = Date.now();
  const ranked = game === 'brain' ? mode === 'daily' && !(await playedDaily(env, me.id)) : true;
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM runs WHERE user_id = ? AND (started_at < ? OR id NOT IN (SELECT id FROM runs WHERE user_id = ? ORDER BY started_at DESC LIMIT ${OPEN_RUNS - 1}))`).bind(me.id, now - RUN_LIFE_MS, me.id),
    env.DB.prepare('INSERT INTO runs (id, user_id, game, seed, mode, level, started_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, me.id, game, seed, mode, level, now),
  ]);
  return { run: id, seed, mode, level, ranked };
}

/** Has this player already had their ranked Daily Brain Battle today? */
async function playedDaily(env, userId) {
  return !!(await env.DB.prepare("SELECT 1 FROM claims WHERE user_id = ? AND day = ? AND challenge = '@brain-daily'").bind(userId, isoDay()).first());
}

/** Replays a tick game inside a Durable Object, which has the CPU budget for it. */
async function verifyReplay(env, userId, payload) {
  const stub = env.VERIFIER.get(env.VERIFIER.idFromName(String(userId)));
  const res = await stub.fetch('https://verify/replay', { method: 'POST', body: JSON.stringify(payload) });
  return res.ok ? res.json() : null;
}

async function judge(env, me, run, body, elapsed) {
  const rules = GAMES[run.game];
  if (rules.verify === 'replay') {
    const sim = TICK_GAMES[run.game];
    const ticks = body.ticks;
    if (!Number.isInteger(ticks) || ticks < 1 || ticks > sim.HZ * sim.SECONDS) reject('That run does not add up.');
    // a game cannot run faster than real time
    if (elapsed + SLACK_MS < (ticks / sim.HZ) * 1000) reject('That run was too quick to count.');
    const out = await verifyReplay(env, me.id, { game: run.game, seed: run.seed, log: body.log, ticks });
    if (!out) reject('That run does not add up.');
    return { score: out.score, won: out.won, ranked: true };
  }
  if (rules.verify === 'answers') {
    const out = grade(run.seed, run.mode, run.level, body.answers);
    if (!out) reject('That round does not add up.');
    if (elapsed + SLACK_MS < out.ms * 0.9) reject('That round was too quick to count.');
    let ranked = false;
    if (run.mode === 'daily') {
      const first = await env.DB.prepare("INSERT OR IGNORE INTO claims (user_id, day, challenge) VALUES (?, ?, '@brain-daily')").bind(me.id, isoDay()).run();
      // only counts if the round was also started today (yesterday's puzzle cannot set today's score)
      ranked = first.meta.changes === 1 && isoDay(new Date(run.started_at)) === isoDay();
    }
    return { score: out.score, won: out.won, ranked, correct: out.correct };
  }
  const score = Math.floor(Number(body.score));
  if (!Number.isFinite(score) || score < 0 || score > rules.maxScore) reject('That score does not look right.');
  if (elapsed + SLACK_MS < rules.minMs) reject('That run was too quick to count.');
  if (score > scoreCeiling(run.game, elapsed + SLACK_MS)) reject('That score does not look right.');
  return { score, won: false, ranked: true };
}

export async function finishRun(env, me, before, body) {
  if (typeof body.run !== 'string' || body.run.length > 80) reject('Missing run');
  if (!(await allow(env, 'gfin:' + me.id, 120, 3600))) reject('Take a little break, then play again!');
  // deleting and returning in one statement means a ticket can only ever be used once
  const run = await env.DB.prepare('DELETE FROM runs WHERE id = ? AND user_id = ? RETURNING *').bind(body.run, me.id).first();
  if (!run || Date.now() - run.started_at > RUN_LIFE_MS) reject('This run has expired. Play again!');
  if (run.game === 'daily') {
    const done = await env.DB.prepare("SELECT 1 FROM daily_scores WHERE day = ? AND game = 'daily' AND user_id = ?").bind(isoDay(), me.id).first();
    if (done) return { reward: null, profile: ownProfile(me), already: true };
  }
  const result = await judge(env, me, run, body, Date.now() - run.started_at);
  // golf: the leaderboard score is total stars, the reward depends on the stars of this course
  const rewardBase = run.game === 'golf' ? Math.max(0, Math.min(3, Math.floor(Number(body.stars) || 0))) : result.score;
  const r = gameReward(run.game, rewardBase);
  const reward = grantXp(me, r.xp, r.coins);
  await saveUser(env, before, me);
  const ranked = result.ranked ? result.score : 0; // practice rounds count as plays, not on the board
  await recordScore(env, me.id, run.game, ranked, result.won);
  const row = await env.DB.prepare('SELECT best FROM scores WHERE game = ? AND user_id = ?').bind(run.game, me.id).first();
  return {
    reward,
    profile: ownProfile(me),
    score: result.score,
    correct: result.correct,
    ranked: result.ranked,
    best: row.best,
    newBest: result.ranked && result.score > 0 && result.score >= row.best,
  };
}
