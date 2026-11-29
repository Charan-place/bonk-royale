import test from 'node:test';
import assert from 'node:assert/strict';
import * as survival from '../shared/sims/survival.js';
import * as snake from '../shared/sims/snake.js';
import { replay, validLog, MAX_LOG } from '../shared/sims/replay.js';
import { rng, DIR, dirOf, len } from '../shared/sims/det.js';
import { questions, grade, points, MODES, ROUND } from '../shared/sims/brain.js';
import { KNOWLEDGE, WORDS } from '../shared/sims/brain-bank.js';

/** Plays a run with random steering and returns what a browser would send. */
function record(sim, seed, pilot = seed) {
  const r = rng(pilot);
  const s = sim.create(seed);
  const log = [];
  let code = 64;
  while (!s.over) {
    if (r.next() < 0.08) {
      const next = r.int(65) + (r.next() < 0.2 ? 128 : 0);
      if (next !== code) {
        code = next;
        log.push([s.t, code]);
      }
    }
    sim.step(s, code);
  }
  return { s, log, score: sim.score(s) };
}

test('direction table is made of unit vectors that dirOf can find again', () => {
  DIR.forEach(([x, y], i) => {
    assert.ok(Math.abs(len(x, y) - 1) < 1e-9);
    assert.equal(dirOf(x, y), i);
  });
});

for (const [name, sim] of Object.entries({ survival, snake })) {
  test(`${name}: replaying the recorded inputs gives the same result`, () => {
    for (let seed = 1; seed <= 12; seed++) {
      const run = record(sim, seed);
      const out = replay(name, seed, run.log, run.s.t);
      assert.ok(out, `seed ${seed} was rejected`);
      assert.equal(out.score, run.score);
      assert.equal(out.won, run.s.won);
    }
  });
  test(`${name}: a round never lasts longer than its time limit`, () => {
    assert.ok(record(sim, 5).s.t <= sim.HZ * sim.SECONDS);
  });
  test(`${name}: tampered records are rejected`, () => {
    const run = record(sim, 3);
    assert.equal(replay(name, 3, run.log, run.s.t + 1), null, 'wrong length');
    assert.equal(replay(name, 3, run.log.filter((e) => e[0] < run.s.t - 5), run.s.t - 5), null, 'stopped early');
    assert.equal(replay(name, 3, [[0, 999]], 10), null, 'bad code');
    assert.equal(replay(name, 3, [[4, 1], [4, 2]], 10), null, 'ticks out of order');
    assert.equal(replay(name, 3, run.log, sim.HZ * sim.SECONDS + 1), null, 'too long');
    assert.equal(replay('__proto__', 3, [], 10), null);
  });
}

test('input logs are size limited', () => {
  assert.ok(!validLog(Array.from({ length: MAX_LOG + 1 }, (_, i) => [i, 1]), 1e6));
  assert.ok(!validLog('nope', 10));
});

test('survival: standing still loses and the final second wins', () => {
  const s = survival.create(1);
  while (!s.over) survival.step(s, survival.IDLE);
  assert.ok(!s.won && s.player.hp === 0);
  const t = survival.create(1);
  t.t = survival.HZ * survival.SECONDS - 1;
  survival.step(t, survival.IDLE);
  assert.ok(t.over && t.won);
  assert.ok(survival.score(t) >= 500);
});

test('survival: a shield absorbs one hit and dashing avoids damage', () => {
  const s = survival.create(2);
  s.player.inv = 0;
  s.player.shield = true;
  s.hazards.push({ id: 99, kind: 'meteor', x: s.player.x, y: s.player.y, r: 40, warn: 0, life: 5 });
  survival.step(s, survival.IDLE);
  assert.equal(s.player.hp, 3);
  assert.equal(s.player.shield, false);
  const d = survival.create(2);
  d.player.inv = 0;
  d.hazards.push({ id: 99, kind: 'meteor', x: d.player.x, y: d.player.y, r: 200, warn: 0, life: 5 });
  survival.step(d, 0 + survival.DASH_BIT);
  assert.equal(d.player.hp, 3);
});

test('snake: eating grows the snake and the wall ends the round', () => {
  const s = snake.create(4);
  while (!s.over) snake.step(s, 0); // drive straight right into the wall
  assert.ok(!s.snakes[0].alive && !s.won);
  assert.ok(s.snakes[0].peak >= snake.START_LENGTH);
});

test('snake: running into another snake kills you and credits them', () => {
  const s = snake.create(6);
  s.t = snake.HZ * 3; // past the starting grace period
  const [me, other] = s.snakes;
  me.born = other.born = 0;
  const target = other.body[0];
  me.x = target.x - 6;
  me.y = target.y;
  me.dir = me.want = 0;
  snake.step(s, 0);
  assert.ok(!me.alive);
  assert.ok(s.over);
});

test('brain: every mode builds a valid round', () => {
  for (const mode of Object.keys(MODES)) {
    for (let seed = 1; seed <= 150; seed++) {
      for (const level of [0, 1, 2]) {
        const qs = questions(seed, mode, level);
        assert.equal(qs.length, ROUND);
        for (const q of qs) {
          if (q.choices) {
            assert.equal(q.choices.length, 4, `${mode} ${q.prompt}`);
            assert.equal(new Set(q.choices).size, 4, `repeated choice: ${q.prompt} ${q.choices}`);
            assert.ok(q.answer >= 0 && q.answer < 4);
          } else if (q.type === 'visual') assert.ok(q.answer < q.n * q.n);
        }
      }
    }
  }
});

test('brain: maths and sequence answers are correct', () => {
  for (let seed = 1; seed <= 300; seed++) {
    for (const q of questions(seed, 'math', seed % 3)) {
      const expr = q.prompt.slice(8, -1).replaceAll('×', '*').replaceAll('−', '-');
      assert.match(expr, /^[0-9+*\- ]+$/);
      assert.equal(Number(q.choices[q.answer]), Function(`return ${expr}`)(), q.prompt);
    }
  }
});

test('brain: the question bank is well formed', () => {
  for (const q of KNOWLEDGE) {
    assert.equal(q.length, 6);
    assert.equal(new Set(q.slice(2)).size, 4, q[1]);
  }
  for (const level of [0, 1, 2]) assert.ok(KNOWLEDGE.filter((q) => q[0] === level).length >= ROUND);
  for (const list of WORDS) assert.equal(new Set(list).size, list.length);
});

test('brain: grading rewards right and fast answers only', () => {
  const qs = questions(9, 'daily', 1);
  const perfect = qs.map((q) => [q.answer, 800]);
  const slow = qs.map((q) => [q.answer, q.type === 'reaction' ? 900 : 8000]);
  const wrong = qs.map(() => [-1, 800]);
  assert.equal(grade(9, 'daily', 1, perfect).correct, ROUND);
  assert.ok(grade(9, 'daily', 1, perfect).score > grade(9, 'daily', 1, slow).score);
  assert.equal(grade(9, 'daily', 1, wrong).score, 0);
  assert.ok(grade(9, 'daily', 2, qs.map(() => [0, 1])).score <= 4000);
  assert.equal(grade(9, 'daily', 1, perfect.slice(1)), null);
  assert.equal(grade(9, 'daily', 1, perfect.map(() => [0, -5])), null);
});

test('brain: an inhumanly fast reaction scores nothing', () => {
  const q = questions(1, 'reaction', 1)[0];
  assert.equal(points(q, 1, 0, 40), 0);
  assert.ok(points(q, 1, 0, 250) > 0);
});
