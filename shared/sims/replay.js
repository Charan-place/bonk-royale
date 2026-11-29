// Re-plays a recorded run of a tick-based game. The server trusts only what this returns.
import * as survival from './survival.js';
import * as snake from './snake.js';

export const TICK_GAMES = { survival, snake };
export const MAX_LOG = 4000;

/** `log` is [[tick, code], ...]: the player's input changed to `code` at that tick. */
export function validLog(log, ticks) {
  if (!Array.isArray(log) || log.length > MAX_LOG) return false;
  let last = -1;
  for (const e of log) {
    if (!Array.isArray(e) || e.length !== 2) return false;
    const [tick, code] = e;
    if (!Number.isInteger(tick) || !Number.isInteger(code)) return false;
    if (tick <= last || tick >= ticks || code < 0 || code > 255) return false;
    last = tick;
  }
  return true;
}

/** Returns { score, won, state } for a finished run, or null if the record does not add up. */
export function replay(game, seed, log, ticks) {
  const sim = Object.prototype.hasOwnProperty.call(TICK_GAMES, game) ? TICK_GAMES[game] : null;
  if (!sim || !Number.isInteger(ticks) || ticks < 1 || ticks > sim.HZ * sim.SECONDS || !validLog(log, ticks)) return null;
  const s = sim.create(seed);
  let code = 64;
  let next = 0;
  while (!s.over && s.t < ticks) {
    if (next < log.length && log[next][0] === s.t) code = log[next++][1];
    sim.step(s, code);
  }
  if (!s.over || s.t !== ticks) return null;
  return { score: sim.score(s), won: s.won, state: s };
}
