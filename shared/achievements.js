// Badges earned from recorded play. They are worked out on demand, so nothing can drift out of sync.
// `s`: { matches, wins, kos, streak, plays, totalWins, games: { id: { best, plays, wins } } }
const best = (s, g) => s.games[g]?.best || 0;
const won = (s, g) => s.games[g]?.wins || 0;
const distinct = (s) => Object.values(s.games).filter((g) => g.plays > 0).length;

export const ACHIEVEMENTS = [
  { id: 'first-win', title: 'First Victory', text: 'Win any game', target: 1, value: (s) => s.totalWins },
  { id: 'ten-games', title: 'Warming Up', text: 'Finish 10 games', target: 10, value: (s) => s.plays },
  { id: 'hundred-games', title: 'Regular', text: 'Finish 100 games', target: 100, value: (s) => s.plays },
  { id: 'survivor', title: 'Survival Master', text: 'Survive 60 seconds', target: 1, value: (s) => won(s, 'survival') },
  { id: 'snake-champ', title: 'Snake Champion', text: 'Win a Snake Royale round', target: 1, value: (s) => won(s, 'snake') },
  { id: 'big-brain', title: 'Big Brain', text: 'Score 1,500 in Brain Battle', target: 1500, value: (s) => best(s, 'brain') },
  { id: 'speed-demon', title: 'Speed Demon', text: 'Score 1,500 in Bonk Rush', target: 1500, value: (s) => best(s, 'rush') },
  { id: 'golfer', title: 'Sharp Shooter', text: 'Collect 30 golf stars', target: 30, value: (s) => best(s, 'golf') },
  { id: 'bonker', title: 'Heavy Bonker', text: 'Knock out 50 rivals', target: 50, value: (s) => s.kos },
  { id: 'explorer', title: 'Explorer', text: 'Try 6 different games', target: 6, value: distinct },
  { id: 'streak-3', title: 'On a Roll', text: 'Play 3 days in a row', target: 3, value: (s) => s.streak },
  { id: 'streak-7', title: 'Unstoppable', text: 'Play 7 days in a row', target: 7, value: (s) => s.streak },
];

export function achievementsFor(stats) {
  return ACHIEVEMENTS.map(({ value, ...a }) => {
    const v = Math.min(a.target, value(stats));
    return { ...a, progress: v, done: v >= a.target };
  });
}
