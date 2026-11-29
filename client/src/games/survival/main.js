// 60-Second Survival: dodge everything for one minute. The rules live in shared/sims/survival.js so
// the server can replay your run; this file only draws it and reads your controls.
import { createShell } from '../../platform/shell.js';
import { GameCanvas, Particles, roundRect } from '../../platform/canvas.js';
import { createRunner } from '../../platform/runner.js';
import { createSteer, drawStick } from '../../platform/steer.js';
import { drawCreature, INK } from '../../platform/creature.js';
import { drawHeart } from '../../platform/draw.js';
import { store } from '../../platform/run.js';
import { sfx } from '../../audio.js';
import * as sim from '../../../../shared/sims/survival.js';
import { dirOf } from '../../../../shared/sims/det.js';

const shell = await createShell({
  game: 'survival',
  help: {
    text: 'Stay alive for 60 seconds. Dodge balls, red circles, laser lines and hunters. Dash to slip through danger. Everyone gets the same run today, so learn it and climb the board!',
    controls: [['tap', 'Drag to move, Dash button'], ['mouse', 'Follow cursor, click to dash'], ['keys', 'WASD move, Space dash']],
  },
});

const gc = new GameCanvas(shell.play);
const fx = new Particles();
const dashBtn = document.createElement('button');
dashBtn.type = 'button';
dashBtn.className = 'action-btn';
dashBtn.textContent = 'Dash';
dashBtn.hidden = true;
shell.play.append(dashBtn);

let view = { s: 1, ox: 0, oy: 0 };
function layout() {
  const top = 58;
  const bottom = window.matchMedia('(pointer: coarse)').matches ? 96 : 10;
  const s = Math.max(0.2, Math.min((gc.w - 12) / sim.SIZE, (gc.h - top - bottom) / sim.SIZE));
  view = { s, ox: (gc.w - sim.SIZE * s) / 2, oy: top + (gc.h - top - bottom - sim.SIZE * s) / 2 };
}
gc.onResize = layout;
layout();

let runner = null;
let phase = 'ready'; // ready | play | over
let shake = 0;
let banner = '';
let bannerT = 0;
let best = 0;
try {
  best = Number(localStorage.getItem('bonk_best_survival')) || 0;
} catch {
  /* ignore */
}

const screenX = (x) => view.ox + x * view.s;
const screenY = (y) => view.oy + y * view.s;
const steer = createSteer(gc, {
  origin: () => (runner ? [screenX(runner.state.player.x), screenY(runner.state.player.y)] : [gc.w / 2, gc.h / 2]),
  button: dashBtn,
});

function readCode() {
  const v = steer.vector();
  return (v ? dirOf(v[0], v[1]) : sim.IDLE) + (steer.action() ? sim.DASH_BIT : 0);
}

function onStep(s) {
  for (const e of s.events) {
    if (e.type === 'wave') {
      banner = sim.WAVES[e.wave];
      bannerT = 1.8;
      if (e.wave) sfx.warn();
    } else if (e.type === 'hurt') {
      shake = 0.35;
      sfx.hit(0.8);
      fx.burst(screenX(s.player.x), screenY(s.player.y), 22, { colors: ['#ff4d6d', '#ffd23f'], speed: 260 });
    } else if (e.type === 'block') {
      sfx.bounce();
      fx.burst(screenX(s.player.x), screenY(s.player.y), 18, { colors: ['#36e2ff', '#fff'], speed: 220 });
    } else if (e.type === 'dash') sfx.flick(0.8);
    else if (e.type === 'pickup') {
      e.kind === 'star' ? sfx.gem() : sfx.orb();
      fx.burst(screenX(e.x), screenY(e.y), 12, { colors: ['#ffd23f', '#fff'], speed: 160, life: 0.5 });
    } else if (e.type === 'graze') {
      sfx.tick();
      fx.burst(screenX(e.x), screenY(e.y), 5, { colors: ['#fff'], speed: 120, life: 0.3, size: 4 });
    }
  }
}

async function start() {
  shell.hide();
  phase = 'loading';
  const run = await shell.begin();
  runner = createRunner(sim, run.seed, readCode, onStep);
  steer.release();
  banner = '';
  phase = 'play';
  dashBtn.hidden = !window.matchMedia('(pointer: coarse)').matches;
}

async function end() {
  phase = 'over';
  dashBtn.hidden = true;
  const s = runner.state;
  const points = sim.score(s);
  const wasBest = points > best;
  best = Math.max(best, points);
  if (!s.won) sfx.lose();
  await shell.finish({
    score: points,
    proof: { log: runner.log, ticks: s.t },
    title: s.won ? 'You survived!' : wasBest ? 'New record!' : 'Wiped out',
    big: [points.toLocaleString(), 'points'],
    lines: [`${sim.seconds(s)} of ${sim.SECONDS} seconds`, `${s.stars} star${s.stars === 1 ? '' : 's'} · ${s.grazes} close call${s.grazes === 1 ? '' : 's'}`],
    againLabel: 'Try again',
    onAgain: start,
  });
}

function menu() {
  const card = document.createElement('div');
  card.className = 'card';
  const h = document.createElement('h2');
  h.className = 'gh2';
  h.textContent = 'Today’s run';
  const p = document.createElement('p');
  p.className = 'sub';
  p.textContent = 'Same dangers for every player until midnight UTC. How long can you last?';
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn play small';
  b.textContent = 'Start';
  b.addEventListener('click', () => {
    sfx.click();
    start();
  });
  card.append(h, p, b);
  shell.show(card);
}

gc.update = (dt) => {
  fx.update(dt);
  shake = Math.max(0, shake - dt);
  bannerT = Math.max(0, bannerT - dt);
  if (phase !== 'play') return;
  runner.advance(dt);
  if (runner.state.over) end();
};

function spikes(c, x, y, r, t) {
  c.beginPath();
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2 + t;
    const q = i % 2 ? r * 0.82 : r * 1.22;
    c[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  c.closePath();
}

function drawHazard(c, h, t) {
  const warning = h.warn > 0;
  const blink = 0.35 + Math.abs(Math.sin(t * 12)) * 0.4;
  if (h.kind === 'beam') {
    const w = sim.BEAM_HALF * 2;
    const rect = h.vertical ? [h.at - sim.BEAM_HALF, 0, w, sim.SIZE] : [0, h.at - sim.BEAM_HALF, sim.SIZE, w];
    if (warning) {
      c.fillStyle = `rgba(255,77,109,${blink * 0.25})`;
      c.fillRect(...rect);
      c.setLineDash([10, 8]);
      c.strokeStyle = '#ff4d6d';
      c.lineWidth = 2;
      c.strokeRect(...rect);
      c.setLineDash([]);
    } else {
      c.fillStyle = '#ff4d6d';
      c.fillRect(...rect);
      c.fillStyle = '#fff';
      if (h.vertical) c.fillRect(h.at - 7, 0, 14, sim.SIZE);
      else c.fillRect(0, h.at - 7, sim.SIZE, 14);
    }
  } else if (h.kind === 'meteor') {
    if (warning) {
      c.strokeStyle = `rgba(255,140,60,${0.5 + blink * 0.5})`;
      c.lineWidth = 3;
      c.beginPath();
      c.arc(h.x, h.y, h.r, 0, 7);
      c.stroke();
      c.fillStyle = 'rgba(255,140,60,.28)';
      c.beginPath();
      c.arc(h.x, h.y, h.r * Math.max(0, 1 - h.warn / sim.HZ), 0, 7);
      c.fill();
    } else {
      c.fillStyle = '#ff8a3d';
      spikes(c, h.x, h.y, h.r * 0.92, 0);
      c.fill();
      c.fillStyle = '#fff3b0';
      c.beginPath();
      c.arc(h.x, h.y, h.r * 0.5, 0, 7);
      c.fill();
    }
  } else {
    c.globalAlpha = warning ? blink : 1;
    c.fillStyle = h.kind === 'seeker' ? '#b86bff' : '#ff4d6d';
    c.strokeStyle = INK;
    c.lineWidth = 3;
    spikes(c, h.x, h.y, h.r, h.kind === 'seeker' ? t * 5 : t * 2 + h.id);
    c.fill();
    c.stroke();
    if (h.kind === 'seeker') {
      c.fillStyle = '#fff';
      c.beginPath();
      c.arc(h.x, h.y, 6, 0, 7);
      c.fill();
      c.fillStyle = INK;
      c.beginPath();
      c.arc(h.x, h.y, 2.8, 0, 7);
      c.fill();
    }
    c.globalAlpha = 1;
  }
}

const ITEM_COLOR = { star: '#ffd23f', shield: '#36e2ff', slow: '#b28bff', heart: '#ff4d8d' };
function drawItem(c, it, t) {
  const y = it.y + Math.sin(t * 4 + it.id) * 3;
  if (it.life < sim.HZ * 1.5 && Math.floor(t * 8) % 2) return;
  c.fillStyle = ITEM_COLOR[it.kind];
  c.strokeStyle = INK;
  c.lineWidth = 2.5;
  if (it.kind === 'heart') return drawHeart(c, it.x, y, 11, true);
  c.beginPath();
  if (it.kind === 'star') {
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 ? 6 : 13;
      c[i ? 'lineTo' : 'moveTo'](it.x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    c.closePath();
  } else c.arc(it.x, y, 12, 0, 7);
  c.fill();
  c.stroke();
  if (it.kind === 'shield' || it.kind === 'slow') {
    c.fillStyle = INK;
    c.font = '400 15px "Lilita One", system-ui';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(it.kind === 'shield' ? 'S' : '½', it.x, y + 1);
  }
}

gc.draw = (c) => {
  const t = performance.now() / 1000;
  const bg = c.createLinearGradient(0, 0, 0, gc.h);
  bg.addColorStop(0, '#1b1350');
  bg.addColorStop(1, '#0c0826');
  c.fillStyle = bg;
  c.fillRect(0, 0, gc.w, gc.h);
  c.save();
  if (shake > 0) c.translate((Math.random() - 0.5) * shake * 16, (Math.random() - 0.5) * shake * 16);
  c.translate(view.ox, view.oy);
  c.scale(view.s, view.s);
  const s = runner?.state;
  c.fillStyle = s?.slow > 0 ? '#1c2f66' : '#241a62';
  roundRect(c, 0, 0, sim.SIZE, sim.SIZE, 18);
  c.fill();
  c.save();
  c.clip();
  c.strokeStyle = 'rgba(140,120,255,.16)';
  c.lineWidth = 2;
  for (let i = 60; i < sim.SIZE; i += 60) {
    c.beginPath();
    c.moveTo(i, 0);
    c.lineTo(i, sim.SIZE);
    c.moveTo(0, i);
    c.lineTo(sim.SIZE, i);
    c.stroke();
  }
  if (s) {
    for (const h of s.hazards) if (h.kind === 'meteor' || h.kind === 'beam') drawHazard(c, h, t);
    for (const it of s.items) drawItem(c, it, t);
    for (const h of s.hazards) if (h.kind === 'ball' || h.kind === 'seeker') drawHazard(c, h, t);
    const p = s.player;
    if (!(p.inv > 0 && Math.floor(t * 14) % 2)) {
      if (p.dash > 0) {
        c.globalAlpha = 0.35;
        drawCreature(c, store.data, p.x - p.dx * 26, p.y - p.dy * 26, sim.PLAYER_R * 1.2, { shadow: false });
        c.globalAlpha = 1;
      }
      drawCreature(c, store.data, p.x, p.y, sim.PLAYER_R * 1.45, { rot: p.dx * 0.18 });
    }
    if (p.shield) {
      c.strokeStyle = '#36e2ff';
      c.lineWidth = 3.5;
      c.beginPath();
      c.arc(p.x, p.y, sim.PLAYER_R + 11, 0, 7);
      c.stroke();
    }
  }
  c.restore();
  c.strokeStyle = '#7a5cff';
  c.lineWidth = 5;
  roundRect(c, 0, 0, sim.SIZE, sim.SIZE, 18);
  c.stroke();
  c.restore();
  fx.draw(c);
  drawStick(c, steer.stick());
  if (!s) return;

  // heads-up display
  const left = Math.max(0, sim.SECONDS - s.t / sim.HZ);
  c.textBaseline = 'alphabetic';
  c.textAlign = 'center';
  c.font = '400 34px "Lilita One", system-ui';
  c.fillStyle = left <= 10 ? '#ff8a3d' : '#fff';
  c.fillText(left.toFixed(1), gc.w / 2, 38);
  c.fillStyle = 'rgba(255,255,255,.14)';
  c.fillRect(0, 48, gc.w, 4);
  c.fillStyle = '#36e2ff';
  c.fillRect(0, 48, gc.w * (1 - left / sim.SECONDS), 4);
  for (let i = 0; i < 3; i++) drawHeart(c, 24 + i * 28, 25, 11, i < s.player.hp);
  c.textAlign = 'right';
  c.font = '400 24px "Lilita One", system-ui';
  c.fillStyle = '#ffd23f';
  c.fillText(sim.score(s).toLocaleString(), gc.w - 14, 33);
  // dash meter ring around the player
  if (s.player.cooldown > 0) {
    c.strokeStyle = 'rgba(255,255,255,.55)';
    c.lineWidth = 3;
    c.beginPath();
    c.arc(screenX(s.player.x), screenY(s.player.y), (sim.PLAYER_R + 8) * view.s, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - s.player.cooldown / (sim.HZ * 2.5)));
    c.stroke();
  }
  dashBtn.classList.toggle('ready', s.player.cooldown <= 0);
  if (bannerT > 0) {
    c.globalAlpha = Math.min(1, bannerT);
    c.textAlign = 'center';
    c.font = '400 30px "Lilita One", system-ui';
    c.lineWidth = 6;
    c.strokeStyle = INK;
    c.strokeText(banner, gc.w / 2, screenY(70));
    c.fillStyle = '#fff';
    c.fillText(banner, gc.w / 2, screenY(70));
    c.globalAlpha = 1;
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
