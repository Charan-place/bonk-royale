// Privacy-friendly analytics: daily counters per event, game and device type. Nothing identifies a player.
import { isGame } from '../shared/games.js';
import { isoDay } from '../shared/dates.js';

export const EVENTS = ['page_view', 'game_start', 'game_end', 'share', 'invite', 'room_create'];
const DEVICES = ['mobile', 'desktop'];
const MAX_MS = 30 * 60 * 1000;

export function cleanEvent(body) {
  if (!body || !EVENTS.includes(body.name)) return null;
  const ms = Number(body.ms);
  return {
    name: body.name,
    game: isGame(body.game) ? body.game : '',
    device: DEVICES.includes(body.device) ? body.device : '',
    ms: Number.isFinite(ms) ? Math.max(0, Math.min(MAX_MS, Math.floor(ms))) : 0,
  };
}

export async function countEvent(env, e) {
  await env.DB.prepare(
    `INSERT INTO metrics (day, name, game, device, count, total_ms) VALUES (?, ?, ?, ?, 1, ?)
     ON CONFLICT(day, name, game, device) DO UPDATE SET count = count + 1, total_ms = total_ms + excluded.total_ms`
  ).bind(isoDay(), e.name, e.game, e.device, e.ms).run();
}
