// Snake Royale: eat, boost and cut off rival snakes. Rivals are computer players and are labelled as
// bots. The rules live in shared/sims/snake.js so the server can replay your round.
import { createShell } from '../../platform/shell.js';
import { GameCanvas, Particles, clamp } from '../../platform/canvas.js';
import { createRunner } from '../../platform/runner.js';
import { createSteer, drawStick } from '../../platform/steer.js';
import { drawCreature, INK } from '../../platform/creature.js';
import { store } from '../../platform/run.js';
import { sfx } from '../../audio.js';
import * as sim from '../../../../shared/sims/snake.js';
import { DIR, dirOf, rng } from '../../../../shared/sims/det.js';
import { COLORS, levelOf, nameOf, randomName } from '../../../../shared/cosmetics.js';

const shell = await createShell({
  game: 'snake',
  help: {
    text: 'Eat glowing food to grow. If your head hits another snake or the wall, the round ends. Make rivals crash into you! The arena shrinks near the end.',
    controls: [['tap', 'Drag to steer, hold Boost'], ['mouse', 'Aim with cursor, hold to boost'], ['keys', 'WASD steer, Space boost']],
  },
});

// skins are cosmetic only and unlock with your level
const SKINS = [
  { id: 'solid', name: 'Solid', level: 1 },
  { id: 'stripes', name: 'Stripes', level: 1 },
  { id: 'dots', name: 'Dots', level: 2 },
  { id: 'candy', name: 'Candy', level: 4 },
  { id: 'rainbow', name: 'Rainbow', level: 6 },
];
let skin = 'stripes';
try {
  skin = localStorage.getItem('bonk_snake_skin') || skin;
} catch {
  /* default */
}

const gc = new GameCanvas(shell.play);
const fx = new Particles();
const boostBtn = document.createElement('button');
boostBtn.type = 'button';
boostBtn.className = 'action-btn';
boostBtn.textContent = 'Boost';
boostBtn.hidden = true;
shell.play.append(boostBtn);

let runner = null;
let phase = 'ready';
let rivals = [];
let cam = { x: 0, y: 0, s: 1 };
const steer = createSteer(gc, { origin: () => [gc.w / 2, gc.h / 2], button: boostBtn });

function readCode() {
  const v = steer.vector();
  return (v ? dirOf(v[0], v[1]) : sim.NO_TURN) + (steer.action() ? sim.BOOST_BIT : 0);
}

const toScreen = (x, y) => [gc.w / 2 + (x - cam.x) * cam.s, gc.h / 2 + (y - cam.y) * cam.s];

function onStep(s) {
  for (const e of s.events) {
    if (e.type === 'eat') e.value > 1 ? sfx.orb() : sfx.gem();
    else if (e.type === 'death') {
      const [x, y] = toScreen(e.x, e.y);
      fx.burst(x, y, 24, { colors: [colorOf(e.id), '#fff'], speed: 260 });
      if (e.id === 0) sfx.ko();
      else if (e.by === 0) {
        sfx.level();
        shell.toast(`You knocked out ${rivals[e.id].name}!`);
      }
    }
  }
}

const colorOf = (id) => COLORS[(id === 0 ? store.data.col : rivals[id].look.col) % COLORS.length].hex;

async function start() {
  shell.hide();
  phase = 'loading';
  const run = await shell.begin();
  const r = rng(run.seed ^ 0x5eed);
  rivals = Array.from({ length: sim.SNAKES }, (_, i) => ({
    name: i === 0 ? 'You' : nameOf(...randomName(r.next)),
    look: { kind: r.int(8), col: (store.data.col + i) % COLORS.length, hat: r.int(5), trail: 0 },
  }));
  runner = createRunner(sim, run.seed, readCode, onStep);
  cam = { x: runner.state.snakes[0].x, y: runner.state.snakes[0].y, s: cam.s };
  steer.release();
  phase = 'play';
  boostBtn.hidden = !window.matchMedia('(pointer: coarse)').matches;
}

async function end() {
  phase = 'over';
  boostBtn.hidden = true;
  const s = runner.state;
  const me = s.snakes[0];
  const points = sim.score(s);
  await new Promise((r) => setTimeout(r, 700)); // let the crash play out
  s.won ? sfx.win() : sfx.lose();
  await shell.finish({
    score: points,
    proof: { log: runner.log, ticks: s.t },
    title: s.won ? 'Snake champion!' : me.alive ? `Finished #${s.place}` : 'Crashed!',
    big: [points.toLocaleString(), 'points'],
    lines: [`Longest ${me.peak} · ${me.kills} knockout${me.kills === 1 ? '' : 's'}`, `Place ${s.place} of ${sim.SNAKES}, against bots`],
    againLabel: 'Play again',
    onAgain: menu,
  });
}

function menu() {
  const card = document.createElement('div');
  card.className = 'card';
  const h = document.createElement('h2');
  h.className = 'gh2';
  h.textContent = 'Snake Royale';
  const p = document.createElement('p');
  p.className = 'sub';
  p.textContent = 'You against 7 bot snakes. Two minutes. Longest snake standing wins.';
  const row = document.createElement('div');
  row.className = 'modes skins';
  const level = levelOf(store.data.xp);
  for (const k of SKINS) {
    const locked = level < k.level;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mode' + (skin === k.id && !locked ? ' on' : '');
    b.textContent = locked ? `${k.name} · Lv ${k.level}` : k.name;
    b.disabled = locked;
    b.addEventListener('click', () => {
      skin = k.id;
      try {
        localStorage.setItem('bonk_snake_skin', skin);
      } catch {
        /* ignore */
      }
      sfx.click();
      menu();
    });
    row.append(b);
  }
  if (SKINS.find((k) => k.id === skin)?.level > level) skin = 'solid';
  const go = document.createElement('button');
  go.type = 'button';
  go.className = 'btn play small';
  go.textContent = 'Start';
  go.addEventListener('click', () => {
    sfx.click();
    start();
  });
  card.append(h, p, row, go);
  shell.show(card);
}

gc.update = (dt) => {
  fx.update(dt);
  if (phase !== 'play') return;
  runner.advance(dt);
  if (runner.state.over) end();
};

function segmentColor(owner, i, base) {
  if (owner !== 0) return i % 6 < 3 ? base : 'rgba(255,255,255,.28)';
  if (skin === 'stripes') return i % 6 < 3 ? base : '#fff';
  if (skin === 'candy') return i % 4 < 2 ? '#ff4d8d' : '#fff3f8';
  if (skin === 'rainbow') return `hsl(${(i * 11) % 360} 90% 62%)`;
  return base;
}

function drawSnake(c, sn, alpha) {
  const base = colorOf(sn.id);
  const body = sn.body;
  const blink = runner.state.t - sn.born < sim.HZ * 1.5 && Math.floor(runner.state.t / 4) % 2;
  if (blink) c.globalAlpha = 0.5;
  for (let i = 0; i < body.length; i++) {
    const p = body[i];
    const r = 9 + Math.min(4, sn.length / 60) - (i < 5 ? (5 - i) * 0.9 : 0);
    c.fillStyle = INK;
    c.beginPath();
    c.arc(p.x, p.y, r + 2, 0, 7);
    c.fill();
  }
  for (let i = 0; i < body.length; i++) {
    const p = body[i];
    const r = 9 + Math.min(4, sn.length / 60) - (i < 5 ? (5 - i) * 0.9 : 0);
    const color = segmentColor(sn.id, i, base);
    c.fillStyle = color.startsWith('rgba') ? base : color;
    c.beginPath();
    c.arc(p.x, p.y, r, 0, 7);
    c.fill();
    if (color.startsWith('rgba') || (sn.id === 0 && skin === 'dots' && i % 3 === 0)) {
      c.fillStyle = 'rgba(255,255,255,.55)';
      c.beginPath();
      c.arc(p.x, p.y, r * 0.45, 0, 7);
      c.fill();
    }
  }
  const stride = ((sn.boost ? 265 : 150) / sim.HZ) * alpha;
  const hx = sn.x + DIR[sn.dir][0] * stride;
  const hy = sn.y + DIR[sn.dir][1] * stride;
  drawCreature(c, sn.id === 0 ? { ...store.data } : rivals[sn.id].look, hx, hy, sim.HEAD_R * 1.5, { rot: DIR[sn.dir][0] * 0.25, shadow: false });
  c.globalAlpha = 1;
  if (sn.id !== 0) {
    c.font = '800 13px Nunito, system-ui';
    c.textAlign = 'center';
    c.fillStyle = 'rgba(255,255,255,.85)';
    c.fillText(`BOT ${rivals[sn.id].name}`, hx, hy - 24);
  }
}

gc.draw = (c) => {
  c.fillStyle = '#0c0826';
  c.fillRect(0, 0, gc.w, gc.h);
  if (!runner) return;
  const s = runner.state;
  const me = s.snakes[0];
  const alpha = runner.alpha();
  cam.s = clamp(Math.min(gc.w, gc.h) / 520, 0.6, 1.5);
  if (me.alive) {
    const stride = ((me.boost ? 265 : 150) / sim.HZ) * alpha;
    cam.x = me.x + DIR[me.dir][0] * stride;
    cam.y = me.y + DIR[me.dir][1] * stride;
  }
  c.save();
  c.translate(gc.w / 2, gc.h / 2);
  c.scale(cam.s, cam.s);
  c.translate(-cam.x, -cam.y);
  // the arena floor, with a grid so movement is easy to read
  c.save();
  c.beginPath();
  c.arc(0, 0, s.radius, 0, Math.PI * 2);
  c.fillStyle = '#1d1456';
  c.fill();
  c.clip();
  const halfW = gc.w / 2 / cam.s;
  const halfH = gc.h / 2 / cam.s;
  c.strokeStyle = 'rgba(140,120,255,.14)';
  c.lineWidth = 2;
  c.beginPath();
  for (let x = Math.floor((cam.x - halfW) / 70) * 70; x < cam.x + halfW; x += 70) {
    c.moveTo(x, cam.y - halfH);
    c.lineTo(x, cam.y + halfH);
  }
  for (let y = Math.floor((cam.y - halfH) / 70) * 70; y < cam.y + halfH; y += 70) {
    c.moveTo(cam.x - halfW, y);
    c.lineTo(cam.x + halfW, y);
  }
  c.stroke();
  c.restore();
  const t = performance.now() / 1000;
  for (const f of s.food) {
    if (Math.abs(f.x - cam.x) > halfW + 20 || Math.abs(f.y - cam.y) > halfH + 20) continue;
    const color = f.v >= 4 ? '#ffd23f' : f.v === 2 ? '#ff4d8d' : ['#36e2ff', '#8dff5c', '#b28bff'][(f.k + f.i) % 3];
    const r = 3.5 + f.v * 1.1 + Math.sin(t * 4 + f.x) * 0.6;
    c.globalAlpha = 0.25;
    c.fillStyle = color;
    c.beginPath();
    c.arc(f.x, f.y, r * 2.2, 0, 7);
    c.fill();
    c.globalAlpha = 1;
    c.beginPath();
    c.arc(f.x, f.y, r, 0, 7);
    c.fill();
  }
  for (const sn of s.snakes) if (sn.alive && sn.id !== 0) drawSnake(c, sn, alpha);
  if (me.alive) drawSnake(c, me, alpha);
  c.strokeStyle = '#ff4d8d';
  c.lineWidth = 12;
  c.beginPath();
  c.arc(0, 0, s.radius, 0, Math.PI * 2);
  c.stroke();
  c.restore();
  fx.draw(c);
  drawStick(c, steer.stick());

  // heads-up display
  const left = Math.max(0, Math.ceil(sim.SECONDS - s.t / sim.HZ));
  c.textBaseline = 'alphabetic';
  c.textAlign = 'center';
  c.font = '400 30px "Lilita One", system-ui';
  c.fillStyle = '#fff';
  c.fillText(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, gc.w / 2, 34);
  const sec = s.t / sim.HZ;
  if (sec > sim.SHRINK_AT - 4 && sec < sim.SHRINK_AT + 3) {
    c.font = '400 22px "Lilita One", system-ui';
    c.fillStyle = '#ff4d8d';
    c.fillText(sec < sim.SHRINK_AT ? 'Arena closing soon' : 'The arena is closing!', gc.w / 2, 62);
  }
  c.textAlign = 'left';
  c.font = '800 13px Nunito, system-ui';
  const ranked = s.snakes.filter((x) => x.alive).sort((a, b) => b.length - a.length);
  const shown = ranked.slice(0, gc.w < 520 ? 3 : 5);
  if (me.alive && !shown.includes(me)) shown.push(me);
  shown.forEach((sn, i) => {
    c.fillStyle = sn.id === 0 ? '#ffd23f' : 'rgba(255,255,255,.75)';
    c.fillText(`${ranked.indexOf(sn) + 1}. ${sn.id === 0 ? 'You' : `BOT ${rivals[sn.id].name.split(' ')[0]}`}  ${sn.length}`, 12, 22 + i * 18);
  });
  c.textAlign = 'right';
  c.font = '400 24px "Lilita One", system-ui';
  c.fillStyle = '#ffd23f';
  c.fillText(sim.score(s).toLocaleString(), gc.w - 14, 30);
  // mini map
  const mr = Math.min(56, gc.w * 0.11);
  const mx = gc.w - mr - 12;
  const my = 46 + mr;
  c.fillStyle = 'rgba(12,8,38,.7)';
  c.strokeStyle = 'rgba(255,77,141,.8)';
  c.lineWidth = 2;
  c.beginPath();
  c.arc(mx, my, (mr * s.radius) / sim.START_RADIUS, 0, 7);
  c.fill();
  c.stroke();
  for (const sn of s.snakes) {
    if (!sn.alive) continue;
    c.fillStyle = sn.id === 0 ? '#ffd23f' : '#b28bff';
    c.beginPath();
    c.arc(mx + (sn.x / sim.START_RADIUS) * mr, my + (sn.y / sim.START_RADIUS) * mr, sn.id === 0 ? 4 : 2.5, 0, 7);
    c.fill();
  }
};

shell.pausable({
  set: (on) => {
    gc.freeze(on);
    steer.release();
  },
  active: () => phase === 'play',
  restart: start,
});
gc.start();
if (shell.needsHelp) await shell.showHelp();
menu();
