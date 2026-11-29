// Shared parts of the website pages: header profile chip, search, game cards and small helpers.
import '@fontsource/lilita-one/400.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import './site.css';
import '../platform/pwa.js';
import { api, store, bootAccount } from '../platform/run.js';
import { byId } from '../platform/catalog.js';
import { paintCover } from '../platform/art.js';
import { creatureIcon } from '../platform/creature.js';
import { track } from '../platform/metrics.js';
import { initAds } from '../ads.js';
import { displayName, levelOf } from '../../../shared/cosmetics.js';

export const $ = (id) => document.getElementById(id);
export const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

export function toast(text, ms = 2800) {
  const t = el('div', 'toast', text);
  t.setAttribute('role', 'status');
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
}

export function art(game, cls) {
  const cv = el('canvas', cls);
  cv.setAttribute('aria-hidden', 'true');
  paintCover(cv, game);
  return cv;
}

export function gameCard(id) {
  const g = byId(id);
  const a = el('a', 'game');
  a.href = g.path;
  a.dataset.game = g.id;
  a.style.setProperty('--c', g.color);
  const info = el('span', 'info');
  info.append(el('b', '', g.title), el('small', '', g.tag), el('span', '', g.blurb));
  a.append(art(g.id), info);
  return a;
}

export function boardRow(row, rank, sub) {
  const li = el('li', row.me ? 'me' : '');
  const img = el('img');
  img.src = creatureIcon(row, 40);
  img.alt = '';
  const name = el('span', 'nm', displayName(row));
  if (sub) name.append(el('small', '', sub));
  li.append(el('span', 'rk', rank), img, name, el('b', 'sc', row.score.toLocaleString()));
  return li;
}

function showMe() {
  const d = store.data;
  const img = el('img');
  img.src = creatureIcon(d, 34);
  img.alt = '';
  const who = el('span', '', displayName(d));
  who.append(el('small', '', `Level ${levelOf(d.xp)} · ${d.streak || 0} day streak`));
  $('me').replaceChildren(img, who);
}

/**
 * Starts a website page. Visitors who have played before get their profile; new visitors are not
 * given an account until they actually play. Returns true when signed in to the server.
 */
export async function boot(page) {
  track('page_view');
  initAds();
  for (const a of document.querySelectorAll(`[data-nav="${page}"]`)) a.setAttribute('aria-current', 'page');
  if (!api.token) return false;
  store.onChange(showMe);
  const ok = await bootAccount();
  if (ok) showMe();
  return ok;
}
