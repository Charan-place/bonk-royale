import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { CATALOG, liveCategories } from '../shared/catalog.js';
import { GAMES, isRunnable, scoreCeiling } from '../shared/games.js';
import { dailyChallenges, progressOf } from '../shared/challenges.js';
import { achievementsFor, ACHIEVEMENTS } from '../shared/achievements.js';
import { isoDay, periodStart } from '../shared/dates.js';
import { cleanEvent } from '../src/metrics.js';
import { seedFor } from '../src/runs.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('every catalog game has rules, a page and a sitemap entry', () => {
  const sitemap = read('public/sitemap.xml');
  for (const g of CATALOG) {
    assert.ok(GAMES[g.id], g.id);
    const page = `client/games/${g.slug}/index.html`;
    assert.ok(existsSync(new URL('../' + page, import.meta.url)), page);
    assert.ok(sitemap.includes(`https://playbonkroyale.com${g.path}`), g.path);
    assert.ok(read(page).includes(`<link rel="canonical" href="https://playbonkroyale.com${g.path}">`), `canonical of ${g.id}`);
  }
  assert.equal(new Set(CATALOG.map((g) => g.slug)).size, CATALOG.length);
  assert.ok(liveCategories().every((c) => CATALOG.some((g) => g.categories.includes(c.id))));
});

test('structured data on every page is valid JSON', () => {
  for (const p of ['client/index.html', 'client/games/index.html', ...CATALOG.map((g) => `client/games/${g.slug}/index.html`)]) {
    for (const [, json] of read(p).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => JSON.parse(json), p);
  }
});

test('browsers cannot start server-run matches', () => {
  assert.ok(!isRunnable('royale'));
  assert.ok(isRunnable('survival'));
  assert.ok(!isRunnable('toString'));
});

test('score ceiling grows with run time', () => {
  assert.ok(scoreCeiling('rush', 5000) < scoreCeiling('rush', 60000));
  assert.equal(scoreCeiling('rush', 1e9), GAMES.rush.maxScore);
});

test('daily challenges: three, distinct, stable for a day and winnable', () => {
  for (let i = 0; i < 400; i++) {
    const day = isoDay(new Date(Date.UTC(2026, 0, 1 + i)));
    const list = dailyChallenges(day);
    assert.equal(list.length, 3);
    assert.equal(new Set(list.map((c) => c.game)).size, 3);
    assert.deepEqual(list, dailyChallenges(day));
    for (const c of list) assert.ok(c.target > 0 && (!c.game || GAMES[c.game]));
  }
});

test('challenge progress is read from today’s rows', () => {
  const rows = [{ game: 'snake', best: 700, plays: 2, wins: 1 }, { game: 'rush', best: 100, plays: 1, wins: 0 }];
  assert.equal(progressOf({ game: 'snake', metric: 'best' }, rows), 700);
  assert.equal(progressOf({ game: null, metric: 'plays' }, rows), 3);
  assert.equal(progressOf({ game: null, metric: 'games' }, rows), 2);
  assert.equal(progressOf({ game: 'brain', metric: 'wins' }, rows), 0);
});

test('periods start on the right day', () => {
  const sunday = new Date(Date.UTC(2026, 10, 29, 23, 0));
  assert.equal(periodStart('today', sunday), '2026-11-29');
  assert.equal(periodStart('week', sunday), '2026-11-23');
  assert.equal(periodStart('month', sunday), '2026-11-01');
});

test('achievements start locked and unlock from stats', () => {
  const empty = { matches: 0, wins: 0, kos: 0, streak: 0, plays: 0, totalWins: 0, games: {} };
  assert.ok(achievementsFor(empty).every((a) => !a.done));
  const done = achievementsFor({ ...empty, totalWins: 3, games: { survival: { best: 900, plays: 1, wins: 1 } } });
  assert.ok(done.find((a) => a.id === 'survivor').done);
  assert.ok(done.find((a) => a.id === 'first-win').done);
  assert.equal(done.length, ACHIEVEMENTS.length);
});

test('analytics events are allow-listed and carry nothing personal', () => {
  assert.equal(cleanEvent({ name: 'hack' }), null);
  assert.equal(cleanEvent(null), null);
  const e = cleanEvent({ name: 'game_end', game: 'x', device: 'toaster', ms: 1e12, userId: 5, ip: '1.2.3.4' });
  assert.deepEqual(Object.keys(e).sort(), ['device', 'game', 'ms', 'name']);
  assert.equal(e.game, '');
  assert.equal(e.device, '');
  assert.ok(e.ms <= 1800000);
});

test('daily runs share a seed, others do not', () => {
  assert.equal(seedFor('survival', '', 0, '2026-11-29'), seedFor('survival', '', 0, '2026-11-29'));
  assert.notEqual(seedFor('survival', '', 0, '2026-11-29'), seedFor('survival', '', 0, '2026-11-30'));
  assert.notEqual(seedFor('snake', '', 0), seedFor('snake', '', 0));
});
