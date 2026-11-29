// End-to-end check of accounts, friends, parties, invites, private duel, rewards, rematch and quick play.
// Needs a running worker with the local DB migrated:  npm run db:local && npm run build && npm run dev
// Run:  BASE=http://localhost:8787 node tests/integration.mjs
import * as survival from '../shared/sims/survival.js';
import * as snake from '../shared/sims/snake.js';
import { questions } from '../shared/sims/brain.js';

const BASE = process.env.BASE || 'http://localhost:8788';
const WSBASE = BASE.replace(/^http/, 'ws');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const call = async (token, path, body) => {
  const r = await fetch(BASE + path, { method: body ? 'POST' : 'GET', headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: await r.json().catch(() => ({})) };
};
const sock = (path, token, origin = BASE) => new Promise((res, rej) => {
  const ws = new WebSocket(WSBASE + path, { protocols: ['bonk', token], headers: { Origin: origin } });
  const msgs = [];
  ws.onmessage = (e) => msgs.push(JSON.parse(e.data));
  ws.onopen = () => res({ ws, msgs });
  ws.onerror = () => rej(new Error('ws error ' + path));
  setTimeout(() => rej(new Error('ws timeout ' + path)), 6000);
});
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };

// 1) accounts
const A = await call(null, '/api/register', {}); const B = await call(null, '/api/register', {});
ok(A.status === 200 && A.data.token && /^BONK-/.test(A.data.profile.code), 'register A ' + A.data.profile?.code);
ok(B.status === 200, 'register B ' + B.data.profile?.code);
const ta = A.data.token, tb = B.data.token, pa = A.data.profile, pb = B.data.profile;
ok((await call('nope-nope-nope-nope-nope-nope', '/api/me')).status === 401, 'bad token rejected');
// 2) cosmetics rules
ok((await call(ta, '/api/equip', { type: 'kind', idx: 7 })).status === 400, 'cannot equip unowned item');
ok((await call(ta, '/api/equip', { type: 'col', idx: 3 })).status === 200, 'equip owned colour');
ok((await call(ta, '/api/capsule/open', {})).status === 400, 'no capsule yet');
const gift = await call(ta, '/api/gift/claim', {}); ok(gift.status === 200 && gift.data.gift.coins >= 55, 'daily gift +' + gift.data.gift?.coins);
ok((await call(ta, '/api/gift/claim', {})).status === 400, 'gift only once a day');
// 2b) prefs, Google sign-in guard, export, delete
ok((await call(ta, '/api/prefs', { diff: 'hard', sound: false, evil: 'x' })).status === 200, 'prefs saved');
{
  const me = await call(ta, '/api/me'); ok(me.data.profile.prefs.diff === 'hard' && me.data.profile.prefs.sound === false && !('evil' in me.data.profile.prefs), 'prefs round-trip, unknown keys dropped');
  ok(me.data.profile.linked === false, 'new account is not linked');
}
ok((await call(ta, '/api/auth/google', { credential: 'a.b.c' })).status === 401, 'bad Google token rejected');
ok((await call(null, '/api/auth/google', { credential: 'a.b.c' })).status === 401, 'Google sign-in needs a device account');
{
  const t = (await call(null, '/api/register', {})).data.token;
  const ex = await call(t, '/api/account/export'); ok(ex.status === 200 && ex.data.profile.code, 'export my data');
  ok((await call(t, '/api/account/delete', {})).status === 400, 'delete needs confirmation');
  ok((await call(t, '/api/account/delete', { confirm: 'DELETE' })).status === 200, 'account deleted');
  ok((await call(t, '/api/me')).status === 401, 'deleted account token is dead');
}
// 2c) verified runs, saves, leaderboards, challenges, analytics, deletion
{
  const t = (await call(null, '/api/register', {})).data.token;
  const start = (game, extra = {}) => call(t, '/api/run/start', { game, ...extra });
  const finish = (body) => call(t, '/api/run/finish', body);
  ok((await start('nope')).status === 400, 'unknown game cannot start');
  ok((await start('royale')).status === 400, 'browser cannot start a server-run match');
  let r = await start('merge');
  ok(r.status === 200 && r.data.run, 'run ticket issued');
  ok((await finish({ run: r.data.run, score: 1e9 })).status === 400, 'impossible score rejected');
  ok((await finish({ run: r.data.run, score: 10 })).status === 400, 'a ticket cannot be used twice');
  r = await start('merge');
  ok((await finish({ run: r.data.run, score: 50 })).status === 400, 'too-quick run rejected');
  r = await start('merge'); await sleep(7000);
  ok((await finish({ run: r.data.run, score: 300000 })).status === 400, 'score beyond the time ceiling rejected');
  r = await start('merge'); await sleep(7000);
  const f = await finish({ run: r.data.run, score: 2400 });
  ok(f.status === 200 && f.data.reward.xp > 0 && f.data.newBest === true, 'merge finish rewards +' + f.data.reward?.xp + ' xp');
  ok((await finish({ score: 5 })).status === 400, 'finishing without a ticket rejected');

  // survival: played here exactly as a browser would, then replayed by the server
  const a1 = await start('survival'); const a2 = await start('survival');
  ok(a1.data.seed === a2.data.seed, 'everyone gets the same survival seed today');
  const run = survival.create(a1.data.seed);
  while (!run.over) survival.step(run, survival.IDLE);
  const wait = (run.t / survival.HZ) * 1000;
  const fast = await finish({ run: a2.data.run, log: [], ticks: run.t });
  ok(fast.status === 400, 'replay faster than real time rejected');
  await sleep(wait);
  const sv = await finish({ run: a1.data.run, log: [], ticks: run.t, score: 999999 });
  ok(sv.status === 200 && sv.data.score === survival.score(run), `server computed survival score ${sv.data.score}, ignoring the claimed one`);
  const a3 = await start('survival'); await sleep(wait);
  ok((await finish({ run: a3.data.run, log: [[0, 3]], ticks: run.t + 7 })).status === 400, 'edited replay rejected');

  const sn = await start('snake');
  const ring = snake.create(sn.data.seed);
  while (!ring.over) snake.step(ring, 0);
  await sleep((ring.t / snake.HZ) * 1000);
  const so = await finish({ run: sn.data.run, log: [[0, 0]], ticks: ring.t });
  ok(so.status === 200 && so.data.score === snake.score(ring), `server computed snake score ${so.data.score}`);

  const b1 = await start('brain', { mode: 'daily', level: 'easy' });
  ok(b1.data.ranked === true && b1.data.level === 1, 'daily battle is ranked at one fixed level');
  const qs = questions(b1.data.seed, 'daily', 1);
  const answers = qs.map((q) => [q.answer, 150]);
  await sleep(answers.length * 150 + qs.reduce((n, q) => n + (q.showMs || q.waitMs || 0), 0));
  const bf = await finish({ run: b1.data.run, answers });
  ok(bf.status === 200 && bf.data.correct === 10 && bf.data.ranked, `brain graded by server: ${bf.data.score}`);
  const b2 = await start('brain', { mode: 'daily' });
  ok(b2.data.ranked === false, 'second daily battle is practice');

  ok((await call(t, '/api/game/save', { game: 'golf', data: '3210' })).status === 200, 'save progress');
  ok((await call(t, '/api/game/save?game=golf')).data.data === '3210', 'load progress back');
  ok((await call(t, '/api/game/save', { game: 'golf', data: 'x'.repeat(5000) })).status === 413, 'oversized save rejected');
  for (const period of ['today', 'week', 'month', 'all']) {
    const lb = await call(t, `/api/leaderboard?game=merge&period=${period}`);
    ok(lb.status === 200 && lb.data.top.some((x) => x.me && x.score === 2400) && lb.data.mine.rank >= 1, `${period} leaderboard shows me`);
  }
  const open = await call(null, '/api/leaderboard?game=merge&period=all');
  ok(open.status === 200 && !open.data.top.some((x) => 'code' in x || 'id' in x || 'email' in x), 'public leaderboard hides private fields');
  ok((await call(null, '/api/leaderboard?game=merge&period=decade')).status === 400, 'bad period rejected');

  const ch = await call(t, '/api/challenges');
  ok(ch.status === 200 && ch.data.challenges.length === 3, 'three daily challenges');
  const unfinished = ch.data.challenges.find((c) => !c.done);
  if (unfinished) ok((await call(t, '/api/challenges/claim', { id: unfinished.id })).status === 400, 'cannot claim early');
  const ready = ch.data.challenges.find((c) => c.done);
  if (ready) {
    ok((await call(t, '/api/challenges/claim', { id: ready.id })).status === 200, 'challenge claimed ' + ready.id);
    ok((await call(t, '/api/challenges/claim', { id: ready.id })).status === 400, 'claimed only once');
  }
  const stats = await call(t, '/api/stats');
  ok(stats.status === 200 && stats.data.stats.plays >= 4 && stats.data.achievements.length > 5, 'profile stats and achievements');
  ok((await call(null, '/api/event', { name: 'game_start', game: 'merge', device: 'mobile' })).status === 200, 'analytics event counted');
  ok((await call(null, '/api/event', { name: 'drop_tables' })).status === 400, 'unknown event rejected');
  const home = await call(null, '/api/home');
  ok(home.status === 200 && Array.isArray(home.data.trending) && home.data.champions.today, 'home data');

  const ex = await call(t, '/api/account/export');
  ok(ex.data.scores.length >= 3 && ex.data.savedProgress.length === 1, 'export includes scores and saves');
  const nameBefore = JSON.stringify((await call(null, '/api/leaderboard?game=merge&period=all')).data.top);
  ok((await call(t, '/api/account/delete', { confirm: 'DELETE' })).status === 200, 'delete account with scores');
  const after = await call(null, '/api/leaderboard?game=merge&period=all');
  ok(after.data.top.length < JSON.parse(nameBefore).length, 'deleted player leaves the leaderboard');
}
// 3) friends
ok((await call(ta, '/api/friends/add', { code: 'BONK-ZZZZZ' })).status === 404, 'unknown code 404');
ok((await call(ta, '/api/friends/add', { code: pa.code })).status === 400, 'cannot add yourself');
const hubB = await sock('/ws/user', tb); await sleep(200);
const add = await call(ta, '/api/friends/add', { code: pb.code }); ok(add.data.status === 'pending', 'friend request sent');
await sleep(200); ok(hubB.msgs.some((m) => m.t === 'friendreq' && m.from.code === pa.code), 'B got live friend request push');
let fb = await call(tb, '/api/friends'); ok(fb.data.incoming.length === 1, 'B sees incoming request');
await call(tb, '/api/friends/accept', { id: pa.id });
const hubA = await sock('/ws/user', ta); await sleep(200);
fb = await call(ta, '/api/friends'); ok(fb.data.friends.length === 1 && fb.data.friends[0].online === true, 'A sees B as online friend');
// 4) bad origin rejected
let rejected = false; try { await sock('/ws/user', ta, 'https://evil.example'); } catch { rejected = true; } ok(rejected, 'evil origin blocked');
// 5) party + invite
const partyA = await sock('/ws/party?code=NEW', ta); await sleep(300);
const st = partyA.msgs.find((m) => m.t === 'party'); ok(st && st.members.length === 1 && st.leader === pa.id, 'party created ' + st?.code);
const inv = await call(ta, '/api/invite', { friendId: pb.id, party: st.code, mode: 'duel' }); await sleep(200);
ok(inv.status === 200 && hubB.msgs.some((m) => m.t === 'invite' && m.party === st.code), 'B got party invite push');
const partyB = await sock('/ws/party?code=' + st.code, tb); await sleep(300);
ok(partyA.msgs.at(-1).members?.length === 2, 'party has 2 members');
partyA.ws.send(JSON.stringify({ t: 'mode', v: 'duel' })); partyB.ws.send(JSON.stringify({ t: 'ready', v: true })); await sleep(300);
partyA.ws.send(JSON.stringify({ t: 'start' }));
for (let i = 0; i < 40 && !partyA.msgs.some((m) => m.t === 'go'); i++) await sleep(250);
const go = partyA.msgs.find((m) => m.t === 'go'); ok(go && /^p-/.test(go.room), 'party go -> ' + go?.room);
// 6) private duel match
const ma = await sock('/ws/match?room=' + go.room + '&mode=duel', ta); const mb = await sock('/ws/match?room=' + go.room + '&mode=duel', tb);
let strangerBlocked = false; const C2 = await call(null, '/api/register', {});
try { await sock('/ws/match?room=' + go.room + '&mode=duel', C2.data.token); } catch { strangerBlocked = true; } ok(strangerBlocked, 'uninvited player cannot join private room');
// wait for lobby -> start
for (let i = 0; i < 40 && !ma.msgs.some((m) => m.t === 'start'); i++) await sleep(250);
const start = ma.msgs.find((m) => m.t === 'start'); ok(start && start.players.length === 2 && start.mode === 'duel', 'duel started with 2 players');
await sleep(4500); // countdown
const snaps = ma.msgs.filter((m) => m.t === 's'); ok(snaps.length > 20, `snapshots flowing (${snaps.length})`);
ok(snaps.at(-1).T.length === 61, 'duel arena has 61 tiles'); ok(snaps.at(-1).ph === 1, 'phase is play');
// flick a few times, both players
let flicks = 0; for (let i = 0; i < 12; i++) { ma.ws.send(JSON.stringify({ t: 'flick', a: Math.random() * 6.28, p: 0.9 })); mb.ws.send(JSON.stringify({ t: 'flick', a: Math.random() * 6.28, p: 0.9 })); flicks++; await sleep(1150); }
const evs = ma.msgs.filter((m) => m.t === 's').flatMap((m) => m.ev); ok(evs.some((e) => e.type === 'flick'), 'flick events broadcast (' + evs.filter((e) => e.type === 'flick').length + ')');
// bad input shouldn't crash
ma.ws.send('not json'); ma.ws.send(JSON.stringify({ t: 'flick', a: 'x', p: {} })); await sleep(300);
// wait for the match to end (duel: 3 hearts each; collapse forces an end)
const gotResults = () => [ma, mb].every((p) => p.msgs.some((m) => m.t === 'results'));
for (let i = 0; i < 400 && !gotResults(); i++) await sleep(250);
const resA = ma.msgs.find((m) => m.t === 'results'); const resB = mb.msgs.find((m) => m.t === 'results');
ok(resA && resB, 'both players received results');
if (resA) {
  ok(resA.reward && resA.reward.xp > 0, `A reward xp=${resA.reward?.xp} coins=${resA.reward?.coins}`);
  ok([resA.mine.place, resB.mine.place].sort().join() === '1,2', `places ${resA.mine.place}/${resB.mine.place}`);
  ok(resA.met.length === 1 && resA.met[0].code === pb.code, 'A sees B in "players you met"');
  ok(resA.profile.matches === 1 && resA.profile.xp > 0, 'server profile updated');
  const me = await call(ta, '/api/me'); ok(me.data.profile.xp === resA.profile.xp, 'profile persisted in D1');
  await sleep(400);
  const board = await call(tb, '/api/leaderboard?game=royale&period=today'); ok(board.status === 200 && board.data.top.length >= 1, 'online match reaches the Royale leaderboard');
  ok(me.data.profile.capsules >= 1, 'first match granted a capsule');
  const cap = await call(ta, '/api/capsule/open', {}); ok(cap.status === 200 && cap.data.result.item.id, 'capsule opened -> ' + cap.data.result?.item?.id + ' (' + cap.data.result?.rarity + ')');
}
// 7) rematch
ma.ws.send(JSON.stringify({ t: 'rematch' })); mb.ws.send(JSON.stringify({ t: 'rematch' })); await sleep(1500);
ok(ma.msgs.filter((m) => m.t === 'start').length === 2, 'rematch started a second match');
// 8) quick play fills with bots
const qa = await sock('/ws/match?mode=ffa', ta); for (let i = 0; i < 60 && !qa.msgs.some((m) => m.t === 'start'); i++) await sleep(250);
const qs = qa.msgs.find((m) => m.t === 'start'); ok(qs && qs.players.length === 8 && qs.players.filter((p) => p.bot).length === 7, 'quick play: 1 human + 7 bots');
for (const s of [ma, mb, qa, hubA, hubB, partyA, partyB]) s.ws.close();
process.exit(process.exitCode || 0);
