// Brain Battle: ten quick questions. The rules live in shared/sims/brain.js so the server can score
// your answers itself.
import { createShell } from '../../platform/shell.js';
import { creatureIcon, KIND_NAMES } from '../../platform/creature.js';
import { sfx } from '../../audio.js';
import { MODES, ROUND, questions, points } from '../../../../shared/sims/brain.js';

const shell = await createShell({
  game: 'brain',
  help: {
    text: 'Answer ten questions as fast as you can. Quicker right answers score more. The Daily Battle is the same for everyone and only your first try each day is ranked.',
    controls: [['tap', 'Tap an answer'], ['mouse', 'Click an answer'], ['keys', 'Keys 1-4']],
  },
});

const FACES = [0, 1, 2, 3, 4, 5, 6, 7].map((kind) => ({ kind, col: [0, 1, 2, 3, 4, 5, 6, 7][kind], hat: 0 }));
const face = (i, size) => {
  const img = document.createElement('img');
  img.src = creatureIcon(FACES[i], size);
  img.alt = KIND_NAMES[i];
  img.draggable = false;
  return img;
};
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const btn = (cls, text, fn) => {
  const b = el('button', cls, text);
  b.type = 'button';
  if (fn) b.addEventListener('click', fn);
  return b;
};

const root = el('div', 'quiz');
shell.play.append(root);

let level = 'medium';
try {
  level = localStorage.getItem('bonk_brain_level') || level;
} catch {
  /* default */
}

// timers that stop while the game is paused
let timers = [];
let frozen = false;
function after(ms, fn) {
  const t = { left: ms, fn };
  timers.push(t);
  return t;
}
let lastTick = performance.now();
function tick(now) {
  const dt = Math.min(250, now - lastTick);
  lastTick = now;
  if (!frozen) {
    if (round) round.elapsed += dt;
    for (const t of [...timers]) {
      t.left -= dt;
      if (t.left <= 0) {
        timers.splice(timers.indexOf(t), 1);
        t.fn();
      }
    }
    if (round && round.answering && round.bar) {
      const q = round.list[round.i];
      round.bar.style.transform = `scaleX(${Math.max(0, 1 - (round.elapsed - round.shownAt) / q.limit)})`;
    }
  }
  requestAnimationFrame(tick);
}
let round = null;
requestAnimationFrame(tick);

function menu() {
  round = null;
  timers = [];
  root.replaceChildren();
  const intro = el('div', 'quiz-menu');
  const daily = btn('quiz-daily', null, () => start('daily'));
  daily.append(el('b', '', 'Daily Battle'), el('span', '', 'Mixed round, same for everyone, ranked'));
  const lv = el('div', 'modes');
  lv.setAttribute('role', 'radiogroup');
  lv.setAttribute('aria-label', 'Practice difficulty');
  for (const [key, label] of [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']]) {
    lv.append(
      btn('mode' + (key === level ? ' on' : ''), label, () => {
        level = key;
        try {
          localStorage.setItem('bonk_brain_level', key);
        } catch {
          /* ignore */
        }
        sfx.click();
        menu();
      })
    );
  }
  const grid = el('div', 'quiz-modes');
  for (const [id, title] of Object.entries(MODES)) if (id !== 'daily') grid.append(btn('quiz-mode', title, () => start(id)));
  intro.append(daily, el('h3', '', 'Practice'), lv, grid);
  root.append(intro);
}

async function start(mode) {
  sfx.click();
  shell.hide();
  root.replaceChildren(el('p', 'quiz-wait', 'Getting your questions…'));
  const run = await shell.begin({ mode, level });
  round = { mode: run.mode, level: run.level, ranked: run.ranked, list: questions(run.seed, run.mode, run.level), i: 0, score: 0, correct: 0, answers: [], elapsed: 0, shownAt: 0, answering: false, bar: null };
  if (mode === 'daily' && run.run && !run.ranked) shell.toast('You already played today’s ranked battle. This one is for practice.');
  show();
}

function frame(q) {
  root.replaceChildren();
  const head = el('div', 'quiz-head');
  head.append(el('span', '', `${round.i + 1} of ${ROUND}`), el('b', '', round.score.toLocaleString()));
  const timer = el('div', 'quiz-timer');
  const bar = el('i');
  timer.append(bar);
  const body = el('div', 'quiz-body');
  root.append(head, timer, el('h2', 'quiz-q', q.prompt), body);
  round.bar = bar;
  return body;
}

function show() {
  const q = round.list[round.i];
  round.answering = false;
  if (q.type === 'memory') {
    const body = frame({ prompt: 'Remember this line-up' });
    const row = el('div', 'quiz-lineup');
    for (const s of q.show) row.append(face(s, 96));
    body.append(row);
    return after(q.showMs, () => ask(q));
  }
  if (q.type === 'reaction') return react(q);
  ask(q);
}

function ask(q) {
  const body = frame(q);
  const options = [];
  if (q.type === 'visual') {
    const grid = el('div', 'quiz-grid');
    grid.style.gridTemplateColumns = `repeat(${q.n}, 1fr)`;
    for (let i = 0; i < q.n * q.n; i++) {
      const b = btn('quiz-cell', null, () => answer(i));
      b.setAttribute('aria-label', `Shape ${i + 1}`);
      const odd = i === q.answer;
      const shape = el('i');
      shape.style.transform = `rotate(${(q.base + (odd && q.style === 'turn' ? 1 : 0)) * 90}deg)`;
      shape.style.background = `hsl(${q.hue} 85% ${60 + (odd && q.style === 'shade' ? q.delta : 0)}%)`;
      b.append(shape);
      grid.append(b);
      options.push(b);
    }
    body.append(grid);
  } else {
    const list = el('div', 'quiz-choices' + (q.type === 'memory' ? ' faces' : ''));
    q.choices.forEach((c, i) => {
      const b = btn('quiz-choice', q.type === 'memory' ? null : c, () => answer(i));
      if (q.type === 'memory') b.append(face(c, 96));
      list.append(b);
      options.push(b);
    });
    body.append(list);
  }
  round.options = options;
  round.shownAt = round.elapsed;
  round.answering = true;
  round.deadline = after(q.limit, () => answer(-1));
}

function react(q) {
  const body = frame(q);
  let green = false;
  const pad = btn('quiz-pad', 'Wait…', () => answer(green ? 0 : -1));
  body.append(pad);
  round.options = [pad];
  round.shownAt = round.elapsed;
  round.answering = true;
  round.bar.parentElement.hidden = true;
  round.deadline = after(q.waitMs, () => {
    green = true;
    pad.textContent = 'TAP!';
    pad.classList.add('go');
    sfx.count(0);
    round.shownAt = round.elapsed;
    round.deadline = after(q.limit, () => answer(-1));
  });
}

function answer(choice) {
  if (!round || !round.answering || frozen) return;
  round.answering = false;
  timers = [];
  const q = round.list[round.i];
  const ms = Math.round(round.elapsed - round.shownAt);
  const got = points(q, round.level, choice, ms);
  round.answers.push([choice, ms]);
  round.score += got;
  if (got) round.correct++;
  got ? sfx.bank() : sfx.hit(0.4);
  if (q.type === 'reaction') {
    const pad = round.options[0];
    pad.classList.remove('go');
    pad.classList.add(got ? 'right' : 'wrong');
    pad.textContent = got ? `${ms} ms  +${got}` : choice === -1 && ms < q.limit ? 'Too soon!' : 'Too slow!';
  } else {
    round.options.forEach((b, i) => {
      b.disabled = true;
      if (i === q.answer) b.classList.add('right');
      else if (i === choice) b.classList.add('wrong');
    });
    root.querySelector('.quiz-head b').textContent = round.score.toLocaleString();
  }
  after(got ? 650 : 1300, () => {
    round.i++;
    if (round.i < ROUND) show();
    else end();
  });
}

async function end() {
  const done = round;
  round = null;
  root.replaceChildren();
  await shell.finish({
    score: done.score,
    proof: { answers: done.answers },
    title: done.correct === ROUND ? 'Perfect round!' : done.correct >= 7 ? 'Sharp mind!' : 'Good battle',
    big: [done.score.toLocaleString(), 'points'],
    lines: [`${done.correct} of ${ROUND} correct`, `${MODES[done.mode]}${done.mode === 'daily' ? '' : ` · ${['Easy', 'Medium', 'Hard'][done.level]}`}`],
    againLabel: 'New round',
    onAgain: menu,
  });
}

window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || !round || !round.answering) return;
  const n = Number(e.key);
  const q = round.list[round.i];
  if (q.choices && n >= 1 && n <= q.choices.length) answer(n - 1);
});

shell.pausable({
  set: (on) => {
    frozen = on;
    root.style.visibility = on ? 'hidden' : '';
  },
  active: () => !!round,
  restart: menu,
});
menu();
if (shell.needsHelp) shell.showHelp();
