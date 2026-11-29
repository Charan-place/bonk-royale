// Snake Royale: rules shared by the browser (to play) and the server (to replay and score).
// The player (index 0) fights computer snakes in a round arena that shrinks near the end.
import { rng, DIR, DIRS, dirOf, len } from './det.js';

export const HZ = 30;
export const SECONDS = 120;
export const SHRINK_AT = 75;
export const START_RADIUS = 900;
export const END_RADIUS = 420;
export const SNAKES = 8;
export const BOOST_BIT = 128;
export const NO_TURN = 64;
export const HEAD_R = 11;
export const START_LENGTH = 14;

const SPEED = 150;
const BOOST = 265;
const SPACING = 7;
const TURN = 3;
const FOOD_TARGET = 340;
const CELL = 24;
const FOOD_CELL = 80;
const GRACE = HZ * 1.5;

const key = (x, y, size) => (Math.floor(x / size) + 512) * 1024 + (Math.floor(y / size) + 512);

function put(map, k, v) {
  const list = map.get(k);
  if (list) list.push(v);
  else map.set(k, [v]);
}
function take(map, k, v) {
  const list = map.get(k);
  if (!list) return;
  const i = list.indexOf(v);
  if (i >= 0) list.splice(i, 1);
  if (!list.length) map.delete(k);
}

function addFood(s, x, y, value) {
  const f = { x, y, v: value, k: key(x, y, FOOD_CELL), i: s.food.length };
  s.food.push(f);
  put(s.foodMap, f.k, f);
}
function removeFood(s, f) {
  const last = s.food.pop();
  if (last !== f) {
    s.food[f.i] = last;
    last.i = f.i;
  }
  take(s.foodMap, f.k, f);
}

function randomPoint(s, margin) {
  const r = s.radius - margin;
  for (;;) {
    const x = s.rnd.range(-r, r);
    const y = s.rnd.range(-r, r);
    if (x * x + y * y <= r * r) return [x, y];
  }
}

function addPoint(s, sn, x, y) {
  const p = { x, y, o: sn.id, k: key(x, y, CELL) };
  sn.body.push(p);
  put(s.bodyMap, p.k, p);
}

function spawnSnake(s, sn, x, y, dir) {
  sn.alive = true;
  sn.x = x;
  sn.y = y;
  sn.dir = dir;
  sn.want = dir;
  sn.length = START_LENGTH;
  sn.boost = false;
  sn.travel = 0;
  sn.born = s.t;
  sn.deadAt = 0;
  sn.body = [];
  addPoint(s, sn, x, y);
}

export function create(seed) {
  const s = { rnd: rng(seed), t: 0, over: false, won: false, radius: START_RADIUS, snakes: [], food: [], foodMap: new Map(), bodyMap: new Map(), events: [], place: SNAKES };
  for (let i = 0; i < SNAKES; i++) {
    const at = (i * DIRS) / SNAKES;
    const sn = { id: i, bot: i > 0, kills: 0, peak: START_LENGTH, skill: i === 0 ? 1 : s.rnd.range(0.35, 0.95) };
    s.snakes.push(sn);
    // everyone starts on a ring, heading around it
    spawnSnake(s, sn, DIR[at][0] * 560, DIR[at][1] * 560, (at + DIRS / 4) % DIRS);
  }
  for (let i = 0; i < FOOD_TARGET; i++) addFood(s, ...randomPoint(s, 30), i % 25 === 0 ? 4 : 1);
  return s;
}

export function score(s) {
  const me = s.snakes[0];
  const survived = me.alive && s.over ? 400 : 0;
  return me.peak * 10 + me.kills * 120 + survived + (s.won ? 600 : 0);
}

/** Is another snake's body within reach of this point? Returns its owner id, or -1. */
function blocker(s, selfId, x, y, reach) {
  const cx = Math.floor(x / CELL) + 512;
  const cy = Math.floor(y / CELL) + 512;
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      const list = s.bodyMap.get((cx + i) * 1024 + (cy + j));
      if (!list) continue;
      for (const p of list) {
        if (p.o === selfId) continue;
        const dx = p.x - x;
        const dy = p.y - y;
        if (dx * dx + dy * dy < reach * reach) return p.o;
      }
    }
  }
  return -1;
}

function nearestFood(s, x, y) {
  const cx = Math.floor(x / FOOD_CELL) + 512;
  const cy = Math.floor(y / FOOD_CELL) + 512;
  let best = null;
  let top = Infinity;
  for (let i = -3; i <= 3; i++) {
    for (let j = -3; j <= 3; j++) {
      const list = s.foodMap.get((cx + i) * 1024 + (cy + j));
      if (!list) continue;
      for (const f of list) {
        const d = ((f.x - x) * (f.x - x) + (f.y - y) * (f.y - y)) / (f.v * f.v);
        if (d < top) {
          top = d;
          best = f;
        }
      }
    }
  }
  return best;
}

const TRIES = [0, 4, -4, 9, -9, 16, -16];

function think(s, sn) {
  const food = nearestFood(s, sn.x, sn.y);
  const wanted = food ? dirOf(food.x - sn.x, food.y - sn.y) : dirOf(-sn.x, -sn.y);
  let best = sn.dir;
  let top = -Infinity;
  const look = 40 + sn.skill * 90;
  for (const turn of TRIES) {
    const d = (sn.dir + turn + DIRS) % DIRS;
    let points = s.rnd.next() * (1 - sn.skill) * 1.5;
    for (let n = 1; n <= 3; n++) {
      const x = sn.x + DIR[d][0] * ((look * n) / 3);
      const y = sn.y + DIR[d][1] * ((look * n) / 3);
      if (len(x, y) > s.radius - 25) points -= 12 / n;
      else if (blocker(s, sn.id, x, y, 24) >= 0) points -= 10 / n;
    }
    points += DIR[d][0] * DIR[wanted][0] + DIR[d][1] * DIR[wanted][1];
    if (points > top) {
      top = points;
      best = d;
    }
  }
  sn.want = best;
  sn.boost = top > 0.6 && sn.length > START_LENGTH + 12 && s.rnd.next() < sn.skill * 0.08;
}

function turnToward(sn) {
  const diff = ((sn.want - sn.dir + DIRS + DIRS / 2) % DIRS) - DIRS / 2;
  sn.dir = (sn.dir + Math.max(-TURN, Math.min(TURN, diff)) + DIRS) % DIRS;
}

function move(s, sn) {
  turnToward(sn);
  const boosting = sn.boost && sn.length > START_LENGTH;
  const stride = (boosting ? BOOST : SPEED) / HZ;
  sn.x += DIR[sn.dir][0] * stride;
  sn.y += DIR[sn.dir][1] * stride;
  sn.travel += stride;
  while (sn.travel >= SPACING) {
    sn.travel -= SPACING;
    addPoint(s, sn, sn.x - DIR[sn.dir][0] * sn.travel, sn.y - DIR[sn.dir][1] * sn.travel);
  }
  if (boosting && s.t % 6 === 0) {
    sn.length -= 1;
    const tail = sn.body[0];
    addFood(s, tail.x, tail.y, 1);
  }
  while (sn.body.length > sn.length) {
    const p = sn.body.shift();
    take(s.bodyMap, p.k, p);
  }
}

function eat(s, sn) {
  const cx = Math.floor(sn.x / FOOD_CELL) + 512;
  const cy = Math.floor(sn.y / FOOD_CELL) + 512;
  const eaten = [];
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      const list = s.foodMap.get((cx + i) * 1024 + (cy + j));
      if (!list) continue;
      for (const f of list) {
        if ((f.x - sn.x) * (f.x - sn.x) + (f.y - sn.y) * (f.y - sn.y) < 22 * 22) eaten.push(f);
      }
    }
  }
  for (const f of eaten) {
    removeFood(s, f);
    sn.length += f.v;
    if (sn.length > sn.peak) sn.peak = sn.length;
    if (!sn.bot) s.events.push({ type: 'eat', value: f.v });
  }
}

function kill(s, sn, by) {
  sn.alive = false;
  sn.deadAt = s.t;
  for (let i = 0; i < sn.body.length; i++) {
    const p = sn.body[i];
    take(s.bodyMap, p.k, p);
    if (i % 3 === 0) addFood(s, p.x, p.y, 2);
  }
  s.events.push({ type: 'death', id: sn.id, by, x: sn.x, y: sn.y });
  sn.body = [];
  if (by >= 0) s.snakes[by].kills += 1;
}

/** Advances one tick. `code` is a heading (0..63) or NO_TURN, plus BOOST_BIT while boosting. */
export function step(s, code) {
  if (s.over) return;
  s.events.length = 0;
  const sec = s.t / HZ;
  if (sec > SHRINK_AT) s.radius = START_RADIUS - ((START_RADIUS - END_RADIUS) * (sec - SHRINK_AT)) / (SECONDS - SHRINK_AT);
  const me = s.snakes[0];
  const dir = code & 127;
  if (dir < NO_TURN) me.want = dir;
  me.boost = (code & BOOST_BIT) !== 0;

  for (const sn of s.snakes) {
    if (!sn.alive) {
      // computer snakes come back until the arena starts to shrink
      if (sn.bot && sec < SHRINK_AT && s.t - sn.deadAt > HZ * 4) {
        const [x, y] = randomPoint(s, 200);
        if (len(x - me.x, y - me.y) > 320 && blocker(s, sn.id, x, y, 24) < 0) spawnSnake(s, sn, x, y, dirOf(-x, -y));
      }
      continue;
    }
    if (sn.bot && (s.t + sn.id) % 4 === 0) think(s, sn);
    move(s, sn);
    eat(s, sn);
  }

  const dying = [];
  for (const sn of s.snakes) {
    if (!sn.alive) continue;
    if (len(sn.x, sn.y) > s.radius - HEAD_R * 0.5) dying.push([sn, -1]);
    else if (s.t - sn.born > GRACE) {
      const by = blocker(s, sn.id, sn.x, sn.y, HEAD_R + 5);
      if (by >= 0) dying.push([sn, by]);
    }
  }
  for (const [sn, by] of dying) kill(s, sn, by);

  if (sec < SHRINK_AT) {
    for (let i = 0; i < 2 && s.food.length < FOOD_TARGET; i++) addFood(s, ...randomPoint(s, 30), s.rnd.int(25) === 0 ? 4 : 1);
  }
  s.t += 1;

  const rivals = s.snakes.filter((sn) => sn.bot && sn.alive);
  s.place = 1 + rivals.filter((sn) => sn.length > me.length).length;
  if (!me.alive) {
    s.over = true;
    s.place = rivals.length + 1;
  } else if (s.t >= HZ * SECONDS) {
    s.over = true;
    s.won = s.place === 1;
  } else if (sec >= SHRINK_AT && rivals.length === 0) {
    s.over = true;
    s.won = true;
    s.place = 1;
  }
}
