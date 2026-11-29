// JSON API: accounts, profile actions, friends, invites. Auth is a bearer token (no cookies, so no CSRF).
import { createUser, loadByToken, loadByCode, loadUser, saveUser, card, ownProfile, loadByGoogle, linkGoogle, addDevice, removeDevice, savePrefs, touchSeen, deleteUser, exportUser, isFresh } from './db.js';
import { verifyGoogleToken } from './auth.js';
import { touchDay, giftReady, claimGift, equip, openCapsule } from '../shared/progress.js';
import { GAMES, isGame, isRunnable } from '../shared/games.js';
import { randomName } from '../shared/cosmetics.js';
import { checkName } from '../shared/names.js';
import { allow, push, presence } from './hub.js';
import { startRun, finishRun, RunError } from './runs.js';
import { leaderboard, champions, trending, challengeState, claimChallenge, playerStats } from './stats.js';
import { cleanEvent, countEvent } from './metrics.js';

const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const fail = (message, status = 400) => json({ error: message }, status);

export async function authedUser(request, env) {
  const h = request.headers.get('Authorization') || '';
  const m = /^Bearer ([A-Za-z0-9_-]{20,80})$/.exec(h);
  return m ? loadByToken(env, m[1]) : null;
}

async function readBody(request, max = 2048) {
  const text = await request.text();
  if (text.length > max) throw new Error('too large');
  return text ? JSON.parse(text) : {};
}

const clientIp = (request) => request.headers.get('CF-Connecting-IP') || 'local';

/** Serves a public, anonymous answer from the edge cache so popular pages do not hit the database each time. */
async function cached(request, ctx, seconds, build) {
  const cache = globalThis.caches?.default;
  const key = new Request(request.url);
  const hit = cache && (await cache.match(key));
  if (hit) return hit;
  const res = Response.json(await build(), { headers: { 'Cache-Control': `public, max-age=${seconds}` } });
  if (cache) ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}

export async function handleApi(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  try {
    if (path === '/api/health') return json({ ok: true });
    if (path === '/api/config') return json({ googleClientId: env.GOOGLE_CLIENT_ID || '' });

    if (path === '/api/register' && method === 'POST') {
      if (!(await allow(env, 'reg:' + clientIp(request), 12, 3600))) return fail('Too many new accounts from this network. Try again later.', 429);
      const { token, profile } = await createUser(env);
      return json({ token, profile: ownProfile(profile), giftReady: giftReady(profile) });
    }

    // ---- public ------------------------------------------------------------
    if (path === '/api/home' && method === 'GET') {
      if (!(await allow(env, 'pub:' + clientIp(request), 240, 60))) return fail('Slow down a little!', 429);
      return cached(new Request(url.origin + path), ctx, 60, async () => ({ trending: await trending(env), champions: await champions(env) }));
    }
    if (path === '/api/event' && method === 'POST') {
      const event = cleanEvent(await readBody(request, 300));
      if (!event) return fail('Unknown event');
      if (!(await allow(env, 'ev:' + clientIp(request), 60, 60))) return fail('Slow down a little!', 429);
      await countEvent(env, event);
      return json({ ok: true });
    }

    const me = await authedUser(request, env);
    // anyone can read a leaderboard; signed-in players also get their own rank
    if (path === '/api/leaderboard' && method === 'GET') {
      if (!(await allow(env, 'pub:' + clientIp(request), 240, 60))) return fail('Slow down a little!', 429);
      const board = await leaderboard(env, url.searchParams.get('game'), url.searchParams.get('period') || 'all', me?.id);
      return board ? json(board) : fail('Unknown leaderboard');
    }
    if (!me) return fail('Sign-in required', 401);
    if (!(await allow(env, 'u:' + me.id, 240, 60))) return fail('Slow down a little!', 429);

    if (path === '/api/me' && method === 'GET') {
      const before = structuredClone(me);
      const changed = touchDay(me);
      if (changed) await saveUser(env, before, me);
      await touchSeen(env, me.id);
      return json({ profile: ownProfile(me), giftReady: giftReady(me) });
    }

    if (method !== 'POST' && method !== 'GET') return fail('Method not allowed', 405);
    const body = method === 'POST' ? await readBody(request, path === '/api/run/finish' ? 64 * 1024 : path === '/api/auth/google' || path === '/api/game/save' ? 4096 : 2048) : {};
    const before = structuredClone(me);

    if (path === '/api/equip') {
      if (!equip(me, String(body.type), Number(body.idx))) return fail('You do not own that yet');
      await saveUser(env, before, me);
      return json({ profile: ownProfile(me) });
    }
    if (path === '/api/capsule/open') {
      const r = openCapsule(me);
      if (!r) return fail('No capsules left');
      if (!r.duplicate) equip(me, r.item.type, r.item.idx);
      await saveUser(env, before, me);
      return json({ result: r, profile: ownProfile(me) });
    }
    if (path === '/api/gift/claim') {
      const g = claimGift(me);
      if (!g) return fail('Already claimed today');
      await saveUser(env, before, me);
      return json({ gift: g, profile: ownProfile(me) });
    }
    if (path === '/api/ad-bonus') {
      // Rewarded-ad coins: small, capped per day. (The ad network can't be verified server-side, so the cap is the control.)
      if (!(await allow(env, 'adb:' + me.id, 5, 86400))) return fail('That is all the ad bonuses for today!', 429);
      me.coins += 30;
      await saveUser(env, before, me);
      return json({ profile: ownProfile(me) });
    }
    if (path === '/api/run/start' && method === 'POST') {
      if (!(await allow(env, 'gstart:' + me.id, 240, 3600))) return fail('Take a little break, then play again!', 429);
      const run = await startRun(env, me, body);
      ctx.waitUntil(countEvent(env, { name: 'game_start', game: body.game, device: body.device === 'mobile' ? 'mobile' : 'desktop', ms: 0 }));
      return json(run);
    }
    if (path === '/api/run/finish' && method === 'POST') return json(await finishRun(env, me, before, body));
    if (path.startsWith('/api/game/')) return gameRoutes(env, me, path, method, body, url);
    if (path === '/api/challenges' && method === 'GET') return json(await challengeState(env, me));
    if (path === '/api/challenges/claim' && method === 'POST') {
      const out = await claimChallenge(env, me, before, String(body.id));
      return out.error ? fail(out.error) : json(out);
    }
    if (path === '/api/stats' && method === 'GET') return json(await playerStats(env, me));
    if (path === '/api/prefs') {
      await savePrefs(env, me.id, body);
      return json({ ok: true });
    }
    if (path === '/api/auth/google') return googleSignIn(request, env, me, body);
    if (path === '/api/auth/signout') {
      const token = (request.headers.get('Authorization') || '').slice(7);
      await removeDevice(env, token);
      return json({ ok: true });
    }
    if (path === '/api/account/export' && method === 'GET') return json(await exportUser(env, me));
    if (path === '/api/account/delete') {
      if (body.confirm !== 'DELETE') return fail('Confirmation missing');
      await deleteUser(env, me.id);
      return json({ ok: true });
    }
    if (path === '/api/name/reroll') {
      me.name = randomName();
      me.alias = '';
      await saveUser(env, before, me);
      return json({ profile: ownProfile(me) });
    }

    if (path === '/api/name/set') {
      if (!(await allow(env, 'rename:' + me.id, 8, 3600))) return fail('You changed your name a lot! Try again later.', 429);
      const r = checkName(body.name);
      if (!r.ok) return fail(r.error);
      me.alias = r.name;
      await saveUser(env, before, me);
      return json({ profile: ownProfile(me) });
    }

    // ---- friends ----------------------------------------------------------
    if (path === '/api/friends' && method === 'GET') return json(await friendsOverview(env, me));

    if (path === '/api/friends/add') {
      if (!(await allow(env, 'fadd:' + me.id, 30, 3600))) return fail('Too many requests. Try again later.', 429);
      let other = null;
      if (typeof body.code === 'string') other = await loadByCode(env, body.code.trim().toUpperCase());
      else if (Number.isInteger(body.metId)) {
        const seen = await env.DB.prepare('SELECT 1 FROM met WHERE user_id = ? AND other_id = ?').bind(me.id, body.metId).first();
        if (seen) other = await loadUser(env, body.metId);
      }
      if (!other) return fail("We couldn't find that player. Check the code!", 404);
      if (other.id === me.id) return fail("That's your own code!");
      const out = await addFriend(env, me, other);
      return json(out);
    }
    if (path === '/api/friends/accept' || path === '/api/friends/decline' || path === '/api/friends/remove') {
      const id = Number(body.id);
      if (!Number.isInteger(id)) return fail('Bad request');
      const state = (await env.DB.prepare('SELECT state FROM friends WHERE user_id = ? AND friend_id = ?').bind(me.id, id).first())?.state;
      if (path.endsWith('accept')) {
        if (state !== 'in') return fail('No request from that player');
        await env.DB.batch([
          env.DB.prepare("UPDATE friends SET state='friend', at=? WHERE user_id=? AND friend_id=?").bind(Date.now(), me.id, id),
          env.DB.prepare("UPDATE friends SET state='friend', at=? WHERE user_id=? AND friend_id=?").bind(Date.now(), id, me.id),
        ]);
        await push(env, id, { t: 'friendok', from: card(me) });
      } else {
        await env.DB.batch([
          env.DB.prepare('DELETE FROM friends WHERE user_id=? AND friend_id=?').bind(me.id, id),
          env.DB.prepare('DELETE FROM friends WHERE user_id=? AND friend_id=?').bind(id, me.id),
        ]);
      }
      return json(await friendsOverview(env, me));
    }
    if (path === '/api/met' && method === 'GET') {
      const rows = await env.DB.prepare(
        `SELECT m.other_id FROM met m
         WHERE m.user_id = ? AND NOT EXISTS (SELECT 1 FROM friends f WHERE f.user_id = m.user_id AND f.friend_id = m.other_id)
         ORDER BY m.at DESC LIMIT 12`
      ).bind(me.id).all();
      const people = [];
      for (const r of rows.results) {
        const u = await loadUser(env, r.other_id);
        if (u) people.push(card(u));
      }
      return json({ people });
    }
    if (path === '/api/invite') {
      if (!(await allow(env, 'inv:' + me.id, 30, 60))) return fail('Too many invites. Wait a moment.', 429);
      const friendId = Number(body.friendId);
      const party = String(body.party || '');
      const mode = ['ffa', 'duel', 'team'].includes(body.mode) ? body.mode : 'ffa';
      if (!/^[A-Z2-9]{5}$/.test(party)) return fail('Bad party');
      const ok = await env.DB.prepare("SELECT 1 FROM friends WHERE user_id = ? AND friend_id = ? AND state = 'friend'").bind(me.id, friendId).first();
      if (!ok) return fail('You can only invite friends');
      await push(env, friendId, { t: 'invite', from: card(me), party, mode });
      return json({ ok: true });
    }
    return fail('Not found', 404);
  } catch (e) {
    if (e && e.message === 'too large') return fail('That is too much data.', 413);
    if (e instanceof SyntaxError) return fail('Bad request');
    if (e instanceof RunError) return fail(e.message);
    console.error('api error', path, String(e));
    return fail('Something went wrong. Please try again.', 500);
  }
}

/**
 * Link this device's account to a Google account, or switch to the account already linked.
 * Never silently overwrites progress: real progress on both sides asks the player to choose.
 */
async function googleSignIn(request, env, me, body) {
  if (!(await allow(env, 'gauth:' + clientIp(request), 20, 600))) return fail('Too many sign-in tries. Wait a few minutes.', 429);
  const g = await verifyGoogleToken(body.credential, env.GOOGLE_CLIENT_ID);
  if (!g) return fail('Google sign-in did not check out. Please try again.', 401);
  const saved = await loadByGoogle(env, g.sub);
  if (!saved) {
    await linkGoogle(env, me.id, g);
    return json({ status: 'linked', profile: ownProfile(await loadUser(env, me.id)) });
  }
  if (saved.id === me.id) {
    await touchSeen(env, me.id);
    return json({ status: 'same', profile: ownProfile(saved) });
  }
  const choice = body.resolve;
  if (isFresh(me) || choice === 'account') {
    // switch this device to the saved account; the empty/unwanted guest row is removed
    const token = await addDevice(env, saved.id);
    await deleteUser(env, me.id);
    await touchSeen(env, saved.id);
    return json({ status: 'switched', token, profile: ownProfile(saved) });
  }
  if (choice === 'device') {
    // keep this device's progress: it replaces the saved account (the player confirmed this)
    await deleteUser(env, saved.id);
    await linkGoogle(env, me.id, g);
    return json({ status: 'linked', profile: ownProfile(await loadUser(env, me.id)) });
  }
  const sum = (p) => ({ xp: p.xp, coins: p.coins, matches: p.matches, wins: p.wins, name: p.alias || p.name, kind: p.kind, col: p.col });
  return json({ status: 'conflict', device: sum(me), account: sum(saved) });
}

/** Saved progress for solo games (for example which golf courses are unlocked). */
async function gameRoutes(env, me, path, method, body, url) {
  if (path !== '/api/game/save') return fail('Not found', 404);
  if (method === 'GET') {
    const game = url.searchParams.get('game');
    if (!isGame(game)) return fail('Unknown game');
    const row = await env.DB.prepare('SELECT data FROM game_saves WHERE user_id = ? AND game = ?').bind(me.id, game).first();
    return json({ data: row ? row.data : '' });
  }
  if (!isRunnable(body.game) || typeof body.data !== 'string' || body.data.length > GAMES[body.game].saveMax) return fail('Bad save');
  if (!(await allow(env, 'gsave:' + me.id, 120, 3600))) return fail('Saving too fast', 429);
  await env.DB.prepare('INSERT INTO game_saves (user_id, game, data, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, game) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at').bind(me.id, body.game, body.data, Date.now()).run();
  return json({ ok: true });
}

async function addFriend(env, me, other) {
  const rel = (await env.DB.prepare('SELECT state FROM friends WHERE user_id = ? AND friend_id = ?').bind(me.id, other.id).first())?.state;
  if (rel === 'friend') return { status: 'friend', card: card(other) };
  if (rel === 'out') return { status: 'pending', card: card(other) };
  const now = Date.now();
  if (rel === 'in') {
    // they already asked me: adding them back makes us friends
    await env.DB.batch([
      env.DB.prepare("UPDATE friends SET state='friend', at=? WHERE user_id=? AND friend_id=?").bind(now, me.id, other.id),
      env.DB.prepare("UPDATE friends SET state='friend', at=? WHERE user_id=? AND friend_id=?").bind(now, other.id, me.id),
    ]);
    await push(env, other.id, { t: 'friendok', from: card(me) });
    return { status: 'friend', card: card(other) };
  }
  const pending = await env.DB.prepare("SELECT COUNT(*) AS n FROM friends WHERE user_id = ? AND state = 'out'").bind(me.id).first();
  if (pending.n >= 30) throw new Error('too many pending');
  await env.DB.batch([
    env.DB.prepare("INSERT INTO friends (user_id, friend_id, state, at) VALUES (?, ?, 'out', ?)").bind(me.id, other.id, now),
    env.DB.prepare("INSERT INTO friends (user_id, friend_id, state, at) VALUES (?, ?, 'in', ?)").bind(other.id, me.id, now),
  ]);
  await push(env, other.id, { t: 'friendreq', from: card(me) });
  return { status: 'pending', card: card(other) };
}

async function friendsOverview(env, me) {
  const rows = await env.DB.prepare('SELECT friend_id, state FROM friends WHERE user_id = ? ORDER BY at DESC LIMIT 80').bind(me.id).all();
  const friends = [];
  const incoming = [];
  const outgoing = [];
  for (const r of rows.results) {
    const u = await loadUser(env, r.friend_id);
    if (!u) continue;
    if (r.state === 'friend') {
      const pr = friends.length < 50 ? await presence(env, u.id) : { online: false, status: 'offline' };
      friends.push({ ...card(u), online: pr.online, status: pr.status });
    } else if (r.state === 'in') incoming.push(card(u));
    else outgoing.push(card(u));
  }
  friends.sort((a, b) => Number(b.online) - Number(a.online));
  return { friends, incoming, outgoing };
}
