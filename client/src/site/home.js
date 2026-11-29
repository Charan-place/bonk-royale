// Homepage: hero, recently played, trending (from real play counts), all games, daily challenges
// and champions.
import { $, el, art, gameCard, boardRow, boot, toast } from './site.js';
import { startHero } from './hero.js';
import { api, store } from '../platform/run.js';
import { CATALOG, byId, liveCategories, inCategory } from '../platform/catalog.js';
import { recentGames } from '../platform/recent.js';
import { dailyChallenges, CHALLENGE_COINS } from '../../../shared/challenges.js';
import { isoDay } from '../../../shared/dates.js';

// invite and save links used to live on "/"
const query = new URLSearchParams(location.search);
if (query.has('join') || query.has('save') || query.has('ads')) location.replace('/games/last-bonk-standing/' + location.search);

startHero($('hero'));

function renderGames(category) {
  const list = category ? inCategory(category) : CATALOG;
  $('games').replaceChildren(...list.map((g) => gameCard(g.id)));
  for (const b of $('cats').children) b.setAttribute('aria-pressed', String(b.dataset.cat === category));
}
function renderCategories() {
  const chips = [{ id: '', title: 'All' }, ...liveCategories()].map((cat) => {
    const b = el('button', 'chip', cat.title);
    b.type = 'button';
    b.dataset.cat = cat.id;
    b.addEventListener('click', () => renderGames(cat.id));
    return b;
  });
  $('cats').replaceChildren(...chips);
  renderGames('');
}

function renderRecent() {
  const list = recentGames().filter(byId);
  if (!list.length) return;
  $('recent').hidden = false;
  $('recentList').replaceChildren(...list.map(gameCard));
}

function renderTrending(ids) {
  const list = ids.filter(byId);
  if (!list.length) return; // no data yet: show nothing rather than a made-up ranking
  $('trending').hidden = false;
  $('trendList').replaceChildren(
    ...list.map((id, i) => {
      const g = byId(id);
      const li = el('li');
      const a = el('a');
      a.href = g.path;
      a.style.setProperty('--c', g.color);
      const text = el('span');
      text.append(el('b', '', g.title), el('small', '', g.tag));
      a.append(el('span', 'no', String(i + 1)), art(id), text);
      li.append(a);
      return li;
    })
  );
  $('hot').hidden = !list.slice(0, 3).includes('royale');
}

let champions = null;
let period = 'today';
function renderChampions() {
  for (const b of $('periods').children) b.setAttribute('aria-pressed', String(b.dataset.p === period));
  if (!champions) return;
  const rows = champions[period];
  if (!rows.length) {
    const li = el('li', 'empty', period === 'today' ? 'No champion yet today. Play a game and take the crown.' : 'No champions yet. Be the first.');
    return $('champions').replaceChildren(li);
  }
  $('champions').replaceChildren(...rows.map((r) => boardRow(r, '♛', byId(r.game).title)));
}
for (const b of $('periods').children) {
  b.addEventListener('click', () => {
    period = b.dataset.p;
    renderChampions();
  });
}

function questCard(c, signedIn) {
  const card = el('div', 'quest');
  const progress = c.progress || 0;
  const bar = el('div', 'bar');
  const fill = el('i');
  fill.style.width = `${(progress / c.target) * 100}%`;
  bar.append(fill);
  const row = el('div', 'row');
  row.append(el('span', '', `${progress.toLocaleString()} of ${c.target.toLocaleString()}`));
  if (c.claimed) row.append(el('span', 'done', 'Claimed'));
  else if (c.done) {
    const b = el('button', 'btn', `Claim ${CHALLENGE_COINS} coins`);
    b.type = 'button';
    b.addEventListener('click', async () => {
      b.disabled = true;
      try {
        const r = await api.req('/api/challenges/claim', { id: c.id });
        store.adopt(r.profile, store.giftOk);
        toast(`+${r.coins} coins${r.capsule ? ' and a capsule for clearing all three' : ''}`);
      } catch (e) {
        toast(e.message);
      }
      renderQuests(signedIn);
    });
    row.append(b);
  } else {
    const a = el('a', 'btn ghost', 'Play');
    a.href = c.game ? byId(c.game).path : '#all';
    row.append(a);
  }
  card.append(el('b', '', c.text), bar, row);
  return card;
}

async function renderQuests(signedIn) {
  let list = dailyChallenges(isoDay());
  if (signedIn) {
    try {
      list = (await api.req('/api/challenges')).challenges;
    } catch {
      /* show today's list without progress */
    }
  }
  $('quests').replaceChildren(...list.map((c) => questCard(c, signedIn)));
}

function countdown() {
  const now = new Date();
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  const minutes = Math.max(0, Math.floor((next - now) / 60000));
  $('resets').textContent = `New challenges in ${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

renderCategories();
renderRecent();
countdown();
setInterval(countdown, 60000);
renderQuests(false);
boot('home').then((signedIn) => signedIn && renderQuests(true));
api
  .req('/api/home')
  .then((r) => {
    renderTrending(r.trending);
    champions = r.champions;
    renderChampions();
  })
  .catch(() => $('champions').replaceChildren(el('li', 'empty', 'Champions could not load. Check your connection and refresh.')));
