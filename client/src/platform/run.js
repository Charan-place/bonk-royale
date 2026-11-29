// Platform services for solo games: account boot, finishing a run (rewards + leaderboard), saves.
import { api } from '../net.js';
import { store } from '../store.js';
import { GAMES, gameReward } from '../../../shared/games.js';
import { grantXp } from '../../../shared/progress.js';
import { device } from './metrics.js';

export { api, store };

export async function bootAccount() {
  try {
    const me = await api.ensureAccount();
    store.adopt(me.profile, me.giftReady);
    return true;
  } catch {
    return false; // offline: local profile keeps working
  }
}

const saveKey = (g) => `bonk_save_${g}`;
const readLocal = (g) => {
  try {
    return localStorage.getItem(saveKey(g)) || '';
  } catch {
    return '';
  }
};

/** Saved progress string for a game: server copy when signed in to the server, else this device. */
export async function loadSave(game) {
  const local = readLocal(game);
  if (!api.remote) return local;
  try {
    const r = await api.req('/api/game/save?game=' + game);
    if (r.data) return r.data;
  } catch {
    /* fall back to local */
  }
  return local;
}

export function writeSave(game, data) {
  try {
    localStorage.setItem(saveKey(game), data);
  } catch {
    /* private mode */
  }
  if (api.remote) api.req('/api/game/save', { game, data }).catch(() => {});
}

/**
 * Asks the server for a run ticket when a game starts. The server picks the random seed, so everyone
 * gets the same daily run and results can be checked. Offline games still play, but do not rank.
 */
export async function startRun(game, options = {}) {
  if (api.remote) {
    try {
      return await api.req('/api/run/start', { game, device: device(), ...options });
    } catch {
      /* play offline */
    }
  }
  const seed = crypto.getRandomValues(new Uint32Array(1))[0];
  return { run: null, seed, mode: options.mode || 'daily', level: options.level === 'easy' ? 0 : options.level === 'hard' ? 2 : 1, ranked: false };
}

/**
 * Reports a finished run. `proof` is what the server needs to check it (score, recorded inputs or
 * answers). Returns { reward, best, newBest } or { error }.
 * Offline, the same reward rule runs against the local profile.
 */
export async function finishRun(game, run, score, proof = {}) {
  score = Math.max(0, Math.min(GAMES[game].maxScore, Math.floor(score)));
  if (run && run.run) {
    try {
      const r = await api.req('/api/run/finish', { run: run.run, score, ...proof }, { timeout: 15000 });
      store.adopt(r.profile, store.giftOk);
      return r;
    } catch (e) {
      return { error: e.message, reward: null };
    }
  }
  const r = gameReward(game, proof.stars != null ? Math.max(0, Math.min(3, Math.floor(proof.stars))) : score);
  const out = grantXp(store.data, r.xp, r.coins);
  store.saveLocal();
  store.emit();
  const k = `bonk_best_${game}`;
  let best = 0;
  try {
    best = Number(localStorage.getItem(k)) || 0;
    if (score > best) localStorage.setItem(k, String(score));
  } catch {
    /* ignore */
  }
  return { reward: out, best: Math.max(best, score), newBest: score > best };
}
