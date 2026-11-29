// 60-Second Survival: rules shared by the browser (to play) and the server (to replay and score).
import { rng, DIR, clamp, len } from './det.js';

export const HZ = 60;
export const SECONDS = 60;
export const SIZE = 600;
export const PLAYER_R = 14;
export const IDLE = 64;
export const DASH_BIT = 128;
export const BEAM_HALF = 24;
export const WAVE_SECONDS = 10;
export const WAVES = ['Warm up', 'Meteor shower', 'Laser lines', 'Hunters', 'Chaos', 'Final stand'];

const SPEED = 235;
const DASH_SPEED = 640;
const DASH_TICKS = 10;
const DASH_COOLDOWN = HZ * 2.5;
const HURT_TICKS = HZ;

export function create(seed) {
  return {
    rnd: rng(seed),
    t: 0,
    over: false,
    won: false,
    wave: 0,
    player: { x: SIZE / 2, y: SIZE / 2, hp: 3, inv: HZ, dash: 0, cooldown: 0, shield: false, dx: 0, dy: -1 },
    dashHeld: false,
    hazards: [],
    items: [],
    slow: 0,
    stars: 0,
    grazes: 0,
    nextId: 1,
    events: [],
  };
}

export const seconds = (s) => Math.floor(s.t / HZ);

export function score(s) {
  const base = Math.floor((s.t * 10) / HZ) + s.stars * 25 + s.grazes * 5;
  return base + (s.won ? 500 + s.player.hp * 100 : 0);
}

function add(s, h) {
  h.id = s.nextId++;
  s.hazards.push(h);
}

/** Puts a ball just inside a random edge, aimed roughly at the middle. */
function spawnBall(s, speed) {
  const side = s.rnd.int(4);
  const along = s.rnd.range(40, SIZE - 40);
  const r = s.rnd.range(11, 19);
  const x = side === 0 ? r : side === 1 ? SIZE - r : along;
  const y = side === 2 ? r : side === 3 ? SIZE - r : along;
  const tx = s.rnd.range(150, 450) - x;
  const ty = s.rnd.range(150, 450) - y;
  const d = len(tx, ty) || 1;
  add(s, { kind: 'ball', x, y, vx: (tx / d) * speed, vy: (ty / d) * speed, r, warn: HZ * 0.7, life: HZ * 16 });
}

function spawnMeteor(s) {
  // half of them aim near the player so standing still never works
  const aim = s.rnd.next() < 0.5;
  const x = clamp(aim ? s.player.x + s.rnd.range(-60, 60) : s.rnd.range(40, SIZE - 40), 30, SIZE - 30);
  const y = clamp(aim ? s.player.y + s.rnd.range(-60, 60) : s.rnd.range(40, SIZE - 40), 30, SIZE - 30);
  add(s, { kind: 'meteor', x, y, r: s.rnd.range(36, 60), warn: HZ * 0.85, life: 12 });
}

function spawnBeam(s) {
  const vertical = s.rnd.next() < 0.5;
  const aimed = s.rnd.next() < 0.5;
  const at = clamp(aimed ? (vertical ? s.player.x : s.player.y) : s.rnd.range(40, SIZE - 40), 30, SIZE - 30);
  add(s, { kind: 'beam', vertical, at, warn: HZ * 0.95, life: HZ * 0.35 });
}

function spawnSeeker(s) {
  const x = s.rnd.next() < 0.5 ? 20 : SIZE - 20;
  const y = s.rnd.range(30, SIZE - 30);
  add(s, { kind: 'seeker', x, y, vx: 0, vy: 0, r: 13, warn: HZ * 0.8, life: HZ * 6 });
}

const every = (s, sec) => s.t % Math.max(1, Math.round(sec * HZ)) === 0;

function spawn(s) {
  if (s.t % (HZ * WAVE_SECONDS) === 0) {
    s.wave = Math.min(WAVES.length - 1, s.t / (HZ * WAVE_SECONDS));
    s.events.push({ type: 'wave', wave: s.wave });
  }
  const w = s.wave;
  const ballEvery = [1.7, 2, 1.7, 1.7, 1.2, 0.9][w];
  if (every(s, ballEvery)) spawnBall(s, 125 + w * 24);
  if (w >= 1 && every(s, [0, 0.9, 1.2, 1.2, 0.7, 0.5][w])) spawnMeteor(s);
  if (w >= 2 && every(s, [0, 0, 1.6, 2.1, 1.4, 1.05][w])) spawnBeam(s);
  if (w >= 3 && every(s, [0, 0, 0, 2.9, 2.7, 2.1][w])) spawnSeeker(s);
  if (s.t > 0 && every(s, 2.5)) {
    const roll = s.rnd.next();
    const kind = roll < 0.14 ? 'shield' : roll < 0.24 ? 'slow' : roll < 0.3 ? 'heart' : 'star';
    s.items.push({ id: s.nextId++, kind, x: s.rnd.range(50, SIZE - 50), y: s.rnd.range(50, SIZE - 50), life: HZ * 6 });
  }
}

function hit(s) {
  const p = s.player;
  if (p.inv > 0 || p.dash > 0) return;
  p.inv = HURT_TICKS;
  if (p.shield) {
    p.shield = false;
    s.events.push({ type: 'block' });
    return;
  }
  p.hp -= 1;
  s.events.push({ type: 'hurt' });
  if (p.hp <= 0) s.over = true;
}

/** Distance from the player's edge to the hazard's edge (negative means touching). */
function gap(p, h) {
  if (h.kind === 'beam') return Math.abs((h.vertical ? p.x : p.y) - h.at) - BEAM_HALF - PLAYER_R;
  return len(p.x - h.x, p.y - h.y) - h.r - PLAYER_R;
}

function movePlayer(s, code) {
  const p = s.player;
  const dir = code & 127;
  const wantsDash = (code & DASH_BIT) !== 0;
  if (dir < IDLE) [p.dx, p.dy] = DIR[dir];
  if (wantsDash && !s.dashHeld && p.cooldown <= 0) {
    p.dash = DASH_TICKS;
    p.cooldown = DASH_COOLDOWN;
    s.events.push({ type: 'dash' });
  }
  s.dashHeld = wantsDash;
  const speed = p.dash > 0 ? DASH_SPEED : dir < IDLE ? SPEED : 0;
  p.x = clamp(p.x + (p.dx * speed) / HZ, PLAYER_R, SIZE - PLAYER_R);
  p.y = clamp(p.y + (p.dy * speed) / HZ, PLAYER_R, SIZE - PLAYER_R);
  if (p.dash > 0) p.dash -= 1;
  if (p.cooldown > 0) p.cooldown -= 1;
  if (p.inv > 0) p.inv -= 1;
}

function moveHazards(s) {
  const p = s.player;
  const pace = s.slow > 0 ? 0.45 : 1;
  for (const h of s.hazards) {
    if (h.warn > 0) {
      h.warn -= pace;
      continue;
    }
    h.life -= pace;
    if (h.kind === 'ball') {
      h.x += (h.vx * pace) / HZ;
      h.y += (h.vy * pace) / HZ;
      if (h.x < h.r || h.x > SIZE - h.r) {
        h.vx = -h.vx;
        h.x = clamp(h.x, h.r, SIZE - h.r);
      }
      if (h.y < h.r || h.y > SIZE - h.r) {
        h.vy = -h.vy;
        h.y = clamp(h.y, h.r, SIZE - h.r);
      }
    } else if (h.kind === 'seeker') {
      const d = len(p.x - h.x, p.y - h.y) || 1;
      h.vx += (((p.x - h.x) / d) * 420) / HZ;
      h.vy += (((p.y - h.y) / d) * 420) / HZ;
      const v = len(h.vx, h.vy);
      const max = 175;
      if (v > max) {
        h.vx = (h.vx / v) * max;
        h.vy = (h.vy / v) * max;
      }
      h.x += (h.vx * pace) / HZ;
      h.y += (h.vy * pace) / HZ;
    }
    const g = gap(p, h);
    if (g < 0) {
      hit(s);
      h.touched = true;
    } else if (g < 12 && !h.grazed && !h.touched && p.inv <= 0) {
      h.grazed = true;
      s.grazes += 1;
      s.events.push({ type: 'graze', x: p.x, y: p.y });
    }
  }
  s.hazards = s.hazards.filter((h) => h.warn > 0 || h.life > 0);
}

function collect(s) {
  const p = s.player;
  for (const it of s.items) {
    it.life -= 1;
    if (len(p.x - it.x, p.y - it.y) > PLAYER_R + 14) continue;
    it.life = 0;
    if (it.kind === 'star') s.stars += 1;
    else if (it.kind === 'shield') p.shield = true;
    else if (it.kind === 'slow') s.slow = HZ * 4;
    else p.hp = Math.min(3, p.hp + 1);
    s.events.push({ type: 'pickup', kind: it.kind, x: it.x, y: it.y });
  }
  s.items = s.items.filter((it) => it.life > 0);
}

/** Advances one tick. `code` is a direction (0..63) or IDLE, plus DASH_BIT while dash is held. */
export function step(s, code) {
  if (s.over) return;
  s.events.length = 0;
  spawn(s);
  movePlayer(s, code);
  moveHazards(s);
  if (!s.over) collect(s);
  if (s.slow > 0) s.slow -= 1;
  s.t += 1;
  if (!s.over && s.t >= HZ * SECONDS) {
    s.over = true;
    s.won = true;
  }
}
