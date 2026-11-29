// Brain Battle: builds a round of questions from a seed and scores the answers. The browser and the
// server run the same code, so the server never has to trust a score sent by a player.
import { rng, clamp } from './det.js';
import { KNOWLEDGE, WORDS, FAMILIES } from './brain-bank.js';

export const MODES = {
  daily: 'Daily Battle',
  math: 'Maths',
  memory: 'Memory',
  logic: 'Logic',
  words: 'Words',
  visual: 'Visual',
  knowledge: 'General knowledge',
  reaction: 'Reaction',
};
export const LEVELS = { easy: 0, medium: 1, hard: 2 };
export const MULT = [1, 1.25, 1.5];
export const ROUND = 10;
const DAILY_MIX = ['math', 'visual', 'memory', 'words', 'logic', 'knowledge', 'reaction', 'math', 'logic', 'visual'];
export const SYMBOLS = 8;

export const isMode = (m) => typeof m === 'string' && Object.prototype.hasOwnProperty.call(MODES, m);
export const levelOfKey = (k) => (Object.prototype.hasOwnProperty.call(LEVELS, k) ? LEVELS[k] : 1);

function shuffle(r, list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = r.int(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Four distinct choices with the right one in a random place. */
function choose(r, right, wrongs) {
  const options = shuffle(r, [right, ...wrongs.slice(0, 3)]);
  return { choices: options, answer: options.indexOf(right) };
}

function near(r, right, spread) {
  const set = new Set();
  while (set.size < 3) {
    const v = right + (r.next() < 0.5 ? -1 : 1) * (1 + r.int(spread));
    if (v !== right) set.add(v);
  }
  return choose(r, String(right), [...set].map(String));
}

function math(r, lv) {
  const kind = r.int(lv === 0 ? 2 : 4);
  let text;
  let value;
  if (kind === 0) {
    const a = r.int([20, 80, 400][lv]) + 2;
    const b = r.int([20, 80, 400][lv]) + 2;
    text = `${a} + ${b}`;
    value = a + b;
  } else if (kind === 1) {
    const a = r.int([20, 90, 500][lv]) + 10;
    const b = r.int(a - 1) + 1;
    text = `${a} − ${b}`;
    value = a - b;
  } else if (kind === 2) {
    const a = r.int([0, 9, 18][lv]) + 3;
    const b = r.int([0, 9, 14][lv]) + 3;
    text = `${a} × ${b}`;
    value = a * b;
  } else {
    const a = r.int([0, 8, 12][lv]) + 2;
    const b = r.int([0, 8, 12][lv]) + 2;
    const c = r.int([0, 20, 60][lv]) + 1;
    text = `${a} × ${b} + ${c}`;
    value = a * b + c;
  }
  return { type: 'math', prompt: `What is ${text}?`, ...near(r, value, 10), limit: 12000 };
}

function memory(r, lv) {
  const count = [3, 4, 6][lv];
  const symbols = shuffle(r, [...Array(SYMBOLS).keys()]).slice(0, count);
  const at = r.int(count);
  const wrong = shuffle(r, [...Array(SYMBOLS).keys()].filter((v) => v !== symbols[at]));
  const places = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
  return { type: 'memory', show: symbols, showMs: [2600, 2800, 3200][lv], prompt: `Which creature was ${places[at]}?`, ...choose(r, symbols[at], wrong), limit: 9000 };
}

function logic(r, lv) {
  if (r.next() < 0.35) {
    const [a, b] = shuffle(r, FAMILIES);
    const group = shuffle(r, a).slice(0, 3);
    const odd = shuffle(r, b.filter((w) => !a.includes(w)))[0];
    return { type: 'logic', prompt: 'Which one does not belong?', ...choose(r, odd, group), limit: 12000 };
  }
  const kind = r.int(lv + 2);
  const seq = [];
  if (kind === 0) {
    const start = r.int(20) + 1;
    const d = r.int([5, 9, 15][lv]) + 2;
    for (let i = 0; i < 5; i++) seq.push(start + d * i);
  } else if (kind === 1) {
    const start = r.int(60) + 60;
    const d = r.int([4, 8, 12][lv]) + 2;
    for (let i = 0; i < 5; i++) seq.push(start - d * i);
  } else if (kind === 2) {
    const start = r.int(4) + 1;
    const m = r.int(2) + 2;
    for (let i = 0, v = start; i < 5; i++, v *= m) seq.push(v);
  } else {
    let a = r.int(5) + 1;
    let b = a + r.int(5) + 1;
    for (let i = 0; i < 5; i++) {
      seq.push(a);
      [a, b] = [b, a + b];
    }
  }
  const value = seq.pop();
  return { type: 'logic', prompt: `What comes next? ${seq.join(', ')}, …`, ...near(r, value, 8), limit: 15000 };
}

const sorted = (w) => [...w].sort().join('');

function words(r, lv) {
  const list = WORDS[lv];
  const word = list[r.int(list.length)];
  const others = shuffle(r, list.filter((w) => w !== word && sorted(w) !== sorted(word)));
  let mixed = word;
  for (let i = 0; i < 12 && mixed === word; i++) mixed = shuffle(r, [...word]).join('');
  if (mixed === word) mixed = [...word].reverse().join('');
  return { type: 'words', prompt: `Unscramble: ${mixed.toUpperCase()}`, ...choose(r, word, others), limit: 14000 };
}

function visual(r, lv) {
  const n = [3, 4, 5][lv];
  const answer = r.int(n * n);
  // shape and rotation differences work for colour-blind players too
  const style = r.next() < 0.5 ? 'turn' : 'shade';
  return { type: 'visual', prompt: 'Tap the odd one out', style, n, hue: r.int(360), delta: [22, 16, 11][lv], base: r.int(4), answer, choices: null, limit: 10000 };
}

function knowledge(r, lv, used) {
  const pool = KNOWLEDGE.filter((q) => q[0] === lv && !used.has(q[1]));
  const q = pool[r.int(pool.length)];
  used.add(q[1]);
  return { type: 'knowledge', prompt: q[1], ...choose(r, q[2], q.slice(3)), limit: 15000 };
}

function reaction(r) {
  return { type: 'reaction', prompt: 'Wait for green, then tap!', waitMs: 1200 + r.int(2600), answer: 0, choices: null, limit: 2000 };
}

const MAKERS = { math, memory, logic, words, visual, knowledge, reaction };

export function questions(seed, mode, level) {
  const r = rng(seed);
  const used = new Set();
  const seen = new Set();
  return Array.from({ length: ROUND }, (_, i) => {
    const kind = mode === 'daily' ? DAILY_MIX[i] : mode;
    let q;
    // avoid showing the same prompt twice in a round
    for (let tries = 0; tries < 8; tries++) {
      q = MAKERS[kind](r, level, used);
      if (!['math', 'logic', 'words'].includes(kind) || !seen.has(q.prompt) || q.prompt.startsWith('Which one')) break;
    }
    seen.add(q.prompt);
    return q;
  });
}

/** Points for one answer: `choice` is the picked index (-1 = none), `ms` the time taken. */
export function points(q, level, choice, ms) {
  if (choice !== q.answer) return 0;
  const t = clamp(ms, 0, q.limit);
  if (q.type === 'reaction') {
    if (ms < 100 || ms > q.limit) return 0; // faster than 100 ms is a guess, not a reaction
    return Math.round(clamp(220 - (ms - 220) * 0.4, 40, 220) * MULT[level]);
  }
  if (ms > q.limit) return 0;
  return Math.round((100 + 100 * (1 - t / q.limit)) * MULT[level]);
}

export function validAnswers(a) {
  return Array.isArray(a) && a.length === ROUND && a.every((x) => Array.isArray(x) && x.length === 2 && Number.isInteger(x[0]) && x[0] >= -1 && x[0] < 64 && Number.isInteger(x[1]) && x[1] >= 0 && x[1] <= 60000);
}

/** Scores a whole round. Returns { score, correct, won, ms } or null if the answers are malformed. */
export function grade(seed, mode, level, answers) {
  if (!validAnswers(answers)) return null;
  const qs = questions(seed, mode, level);
  let score = 0;
  let correct = 0;
  let ms = 0;
  qs.forEach((q, i) => {
    const [choice, t] = answers[i];
    const p = points(q, level, choice, t);
    score += p;
    if (p > 0) correct++;
    ms += t + (q.showMs || q.waitMs || 0);
  });
  return { score, correct, won: correct === ROUND, ms };
}
