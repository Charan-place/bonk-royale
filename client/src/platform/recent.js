// "Recently played", kept only on this device.
const KEY = 'bonk_recent';

export function recentGames() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(list) ? list.filter((x) => typeof x === 'string').slice(0, 4) : [];
  } catch {
    return [];
  }
}

export function markPlayed(id) {
  try {
    localStorage.setItem(KEY, JSON.stringify([id, ...recentGames().filter((x) => x !== id)].slice(0, 4)));
  } catch {
    /* private mode */
  }
}
