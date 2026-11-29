// Every game on PlayBonkRoyale, in one place. Used by the homepage, game pages, the sitemap
// generator and the server. Only games that actually work belong here.
export const CATEGORIES = [
  { id: 'battle', title: 'Battle Royale' },
  { id: 'multiplayer', title: 'Multiplayer' },
  { id: 'survival', title: 'Survival' },
  { id: 'arcade', title: 'Arcade' },
  { id: 'action', title: 'Action' },
  { id: 'brain', title: 'Brain Games' },
  { id: 'puzzle', title: 'Puzzle' },
  { id: 'sports', title: 'Sports' },
  { id: 'casual', title: 'Casual' },
];

export const CATALOG = [
  { id: 'royale', slug: 'last-bonk-standing', title: 'Last Bonk Standing', short: 'Royale', color: '#ff4d8d', categories: ['battle', 'multiplayer', 'action'], tag: 'Online multiplayer', blurb: 'Flick rivals off a crumbling island. Play online, with friends or against bots.' },
  { id: 'survival', slug: '60-second-survival', title: '60-Second Survival', short: 'Survival', color: '#36e2ff', categories: ['survival', 'arcade', 'action'], tag: 'New daily run', blurb: 'Dodge meteors, lasers and hunters for one minute. Everyone gets the same run today.' },
  { id: 'snake', slug: 'snake-royale', title: 'Snake Royale', short: 'Snake', color: '#8dff5c', categories: ['battle', 'arcade', 'action'], tag: 'Versus bots', blurb: 'Eat, boost and cut off rival snakes before the arena closes in.' },
  { id: 'brain', slug: 'brain-battle', title: 'Brain Battle', short: 'Brain', color: '#b28bff', categories: ['brain', 'puzzle'], tag: 'Quick rounds', blurb: 'Ten fast questions: maths, memory, logic, words, shapes and reflexes.' },
  { id: 'rush', slug: 'bonk-rush', title: 'Bonk Rush', short: 'Rush', color: '#4cc3ff', categories: ['arcade', 'casual'], tag: 'One thumb', blurb: 'Dash across icy platforms, grab gems and never stop.' },
  { id: 'potato', slug: 'hot-potato-bonk', title: 'Hot Potato Bonk', short: 'Potato', color: '#ffb020', categories: ['survival', 'action', 'casual'], tag: 'Versus bots', blurb: 'Bump rivals to pass the bomb. Do not be holding it when it pops.' },
  { id: 'merge', slug: 'bonk-merge', title: 'Bonk Merge', short: 'Merge', color: '#ff7a59', categories: ['puzzle', 'casual'], tag: 'Relaxing', blurb: 'Drop creatures. Two the same merge into a bigger one.' },
  { id: 'golf', slug: 'bonk-golf', title: 'Bonk Golf', short: 'Golf', color: '#86e05a', categories: ['sports', 'puzzle', 'casual'], tag: '40 courses', blurb: 'Flick your creature into the hole past bumpers, ice and portals.' },
  { id: 'daily', slug: 'daily-bonk', title: 'Daily Bonk', short: 'Daily', color: '#3ddbb0', categories: ['puzzle', 'brain'], tag: 'New every day', blurb: 'Crack today’s secret creature lineup. Same puzzle for everyone.' },
].map((g) => ({ ...g, path: `/games/${g.slug}/` }));

export const byId = (id) => CATALOG.find((g) => g.id === id);
export const inCategory = (cat) => CATALOG.filter((g) => g.categories.includes(cat));
/** Categories that have at least one playable game (we never show an empty shelf). */
export const liveCategories = () => CATEGORIES.filter((c) => inCategory(c.id).length);
