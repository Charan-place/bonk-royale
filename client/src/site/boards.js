// Leaderboards for every game: today, this week, this month and all time.
import { $, el, boardRow, boot } from './site.js';
import { api } from '../platform/run.js';
import { CATALOG, byId } from '../platform/catalog.js';

const query = new URLSearchParams(location.search);
let game = byId(query.get('game')) ? query.get('game') : 'survival';
let period = ['today', 'week', 'month', 'all'].includes(query.get('period')) ? query.get('period') : 'today';
let turn = 0;

async function render() {
  const mine = ++turn;
  for (const b of $('pick').children) b.setAttribute('aria-pressed', String(b.dataset.game === game));
  for (const b of $('periods').children) b.setAttribute('aria-pressed', String(b.dataset.p === period));
  history.replaceState(null, '', `?game=${game}&period=${period}`);
  $('play').href = byId(game).path;
  $('play').textContent = `Play ${byId(game).title}`;
  $('board').replaceChildren(el('li', 'empty', 'Loading scores…'));
  $('mine').textContent = '';
  try {
    const r = await api.req(`/api/leaderboard?game=${game}&period=${period}`);
    if (mine !== turn) return;
    if (!r.top.length) return $('board').replaceChildren(el('li', 'empty', 'No scores here yet. The top spot is open.'));
    $('board').replaceChildren(...r.top.map((row, i) => boardRow(row, String(i + 1))));
    if (r.mine.rank) $('mine').textContent = `Your rank: #${r.mine.rank} with ${r.mine.score.toLocaleString()}`;
  } catch (e) {
    if (mine === turn) $('board').replaceChildren(el('li', 'empty', e.status === 429 ? e.message : 'Scores could not load. Check your connection and try again.'));
  }
}

$('pick').replaceChildren(
  ...CATALOG.map((g) => {
    const b = el('button', 'chip', g.title);
    b.type = 'button';
    b.dataset.game = g.id;
    b.addEventListener('click', () => {
      game = g.id;
      render();
    });
    return b;
  })
);
for (const b of $('periods').children) {
  b.addEventListener('click', () => {
    period = b.dataset.p;
    render();
  });
}
boot('boards').then(render);
