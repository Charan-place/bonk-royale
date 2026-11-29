// Deterministic building blocks. A run is played in the browser and replayed on the server, so both
// must compute identical numbers: only + - * / and Math.sqrt are used (no sin, cos, atan2, hypot,
// whose last digits may differ between JavaScript engines).

/** Seeded random numbers (mulberry32). */
export function rng(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, range: (a, b) => a + next() * (b - a), int: (n) => Math.floor(next() * n) };
}

/** Stable 32-bit hash of a string (FNV-1a), used for "same seed for everyone today". */
export function hashSeed(text) {
  let h = 2166136261;
  for (const ch of String(text)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

export const DIRS = 64;
const COS_STEP = 0.9951847266721969; // cos(2π / 64)
const SIN_STEP = 0.0980171403295606; // sin(2π / 64)

/** 64 unit vectors, built by repeated rotation so every engine gets the same table. */
export const DIR = (() => {
  const out = [];
  let x = 1;
  let y = 0;
  for (let i = 0; i < DIRS; i++) {
    out.push([x, y]);
    const nx = x * COS_STEP - y * SIN_STEP;
    y = x * SIN_STEP + y * COS_STEP;
    x = nx;
  }
  return out;
})();

/** Index of the table direction closest to (dx, dy). */
export function dirOf(dx, dy) {
  let best = 0;
  let top = -Infinity;
  for (let i = 0; i < DIRS; i++) {
    const d = dx * DIR[i][0] + dy * DIR[i][1];
    if (d > top) {
      top = d;
      best = i;
    }
  }
  return best;
}

export const len = (x, y) => Math.sqrt(x * x + y * y);
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
