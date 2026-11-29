// All games, with search and category filters.
import { $, el, gameCard, boot } from './site.js';
import { CATALOG, liveCategories } from '../platform/catalog.js';

const query = new URLSearchParams(location.search);
let category = query.get('cat') || '';
const box = $('q');
box.value = query.get('q') || '';

function matches(g, text) {
  const words = [g.title, g.tag, g.blurb, ...g.categories].join(' ').toLowerCase();
  return text.toLowerCase().split(/\s+/).every((w) => words.includes(w));
}

function render() {
  const text = box.value.trim();
  const list = CATALOG.filter((g) => (!category || g.categories.includes(category)) && (!text || matches(g, text)));
  $('games').replaceChildren(...list.map((g) => gameCard(g.id)));
  $('none').hidden = list.length > 0;
  for (const b of $('cats').children) b.setAttribute('aria-pressed', String(b.dataset.cat === category));
  const next = new URLSearchParams();
  if (text) next.set('q', text);
  if (category) next.set('cat', category);
  history.replaceState(null, '', next.size ? `?${next}` : location.pathname);
}

$('cats').replaceChildren(
  ...[{ id: '', title: 'All' }, ...liveCategories()].map((cat) => {
    const b = el('button', 'chip', cat.title);
    b.type = 'button';
    b.dataset.cat = cat.id;
    b.addEventListener('click', () => {
      category = cat.id;
      render();
    });
    return b;
  })
);
box.addEventListener('input', render);
box.form.addEventListener('submit', (e) => e.preventDefault());
render();
boot(category === 'multiplayer' ? 'multiplayer' : 'games');
