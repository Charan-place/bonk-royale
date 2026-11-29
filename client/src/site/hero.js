// The live picture on the homepage: little creatures bonking each other off a crumbling island.
import { drawCreature, INK } from '../platform/creature.js';

const W = 480;
const H = 360;
const HEX = 30;
const TILE_COLORS = ['#ff4d8d', '#ffce2e', '#36e2ff'];
const R = 22;

export function startHero(canvas) {
  const c = canvas.getContext('2d');
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // the island is a flat circle of hex tiles, squashed to look tilted
  const tiles = [];
  for (let q = -6; q <= 6; q++) {
    for (let r = -6; r <= 6; r++) {
      const x = HEX * 1.5 * q;
      const y = HEX * Math.sqrt(3) * (r + q / 2);
      const d = Math.hypot(x, y);
      if (d < 190) tiles.push({ x, y, d, color: TILE_COLORS[(((q - r) % 3) + 3) % 3], gone: 0, shake: 0 });
    }
  }
  const spawn = (i) => {
    const a = Math.random() * Math.PI * 2;
    return { x: Math.cos(a) * 90, y: Math.sin(a) * 90, vx: 0, vy: 0, fall: 0, wait: Math.random() * 1.4, look: { kind: i % 8, col: (i * 3) % 12, hat: [6, 1, 0, 4, 2, 3][i % 6] } };
  };
  const pucks = Array.from({ length: 6 }, (_, i) => spawn(i));
  let crumble = 1.5;
  let flash = [];

  function update(dt) {
    crumble -= dt;
    if (crumble <= 0) {
      crumble = 0.55;
      const edge = tiles.filter((t) => t.d > 125 && !t.gone && !t.shake);
      if (edge.length > 12) edge[Math.floor(Math.random() * edge.length)].shake = 1;
    }
    for (const t of tiles) {
      if (t.shake > 0) {
        t.shake -= dt;
        if (t.shake <= 0) t.gone = 6;
      } else if (t.gone > 0) t.gone = Math.max(0, t.gone - dt);
    }
    pucks.forEach((p, i) => {
      if (p.fall > 0) {
        p.fall += dt;
        if (p.fall > 1.4) Object.assign(p, spawn(i));
        return;
      }
      p.wait -= dt;
      if (p.wait <= 0) {
        // flick toward a rival
        const others = pucks.filter((o) => o !== p && !o.fall);
        const o = others[Math.floor(Math.random() * others.length)];
        if (o) {
          const d = Math.hypot(o.x - p.x, o.y - p.y) || 1;
          const power = 180 + Math.random() * 170;
          p.vx = ((o.x - p.x) / d) * power;
          p.vy = ((o.y - p.y) / d) * power;
        }
        p.wait = 1 + Math.random() * 1.6;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const drag = Math.pow(0.22, dt);
      p.vx *= drag;
      p.vy *= drag;
      const standing = tiles.some((t) => !t.gone && Math.hypot(t.x - p.x, t.y - p.y) < HEX);
      if (!standing) p.fall = 0.01;
    });
    for (let i = 0; i < pucks.length; i++) {
      for (let j = i + 1; j < pucks.length; j++) {
        const a = pucks[i];
        const b = pucks[j];
        if (a.fall || b.fall) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d >= R * 2) continue;
        const nx = dx / d;
        const ny = dy / d;
        const push = (R * 2 - d) / 2;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (rel <= 0) continue;
        a.vx -= rel * nx;
        a.vy -= rel * ny;
        b.vx += rel * nx;
        b.vy += rel * ny;
        if (rel > 90) flash.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, t: 0.3 });
      }
    }
    for (const f of flash) f.t -= dt;
    flash = flash.filter((f) => f.t > 0);
  }

  const Y = 0.62; // tilt
  function hex(x, y, r) {
    c.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      c[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + Math.sin(a) * r * Y);
    }
    c.closePath();
  }
  function draw(t) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const box = canvas.getBoundingClientRect();
    if (canvas.width !== Math.round(box.width * dpr) || canvas.height !== Math.round(box.height * dpr)) {
      canvas.width = Math.round(box.width * dpr);
      canvas.height = Math.round(box.height * dpr);
    }
    const s = Math.min(canvas.width / W, canvas.height / (H * 0.86));
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.setTransform(s, 0, 0, s, canvas.width / 2, canvas.height / 2 + 14 * s);
    for (const tile of [...tiles].sort((a, b) => a.y - b.y)) {
      if (tile.gone > 0.5) continue;
      const rise = tile.gone > 0 ? tile.gone * 40 : 0;
      const jit = tile.shake > 0 ? Math.sin(t * 60) * 2 : 0;
      const x = tile.x + jit;
      const y = tile.y * Y + rise;
      c.fillStyle = 'rgba(10,4,34,.75)';
      hex(x, y + 14, HEX - 1.5);
      c.fill();
      c.fillStyle = tile.shake > 0 ? '#fff' : tile.color;
      c.strokeStyle = INK;
      c.lineWidth = 2.5;
      hex(x, y, HEX - 1.5);
      c.fill();
      c.stroke();
    }
    for (const p of [...pucks].sort((a, b) => a.y - b.y)) {
      c.save();
      if (p.fall) c.globalAlpha = Math.max(0, 1 - p.fall);
      drawCreature(c, p.look, p.x, p.y * Y - R * 0.7 + p.fall * p.fall * 150, R * (p.fall ? 1 - p.fall * 0.4 : 1), { rot: p.vx * 0.0012 + p.fall * 4, shadow: !p.fall, t });
      c.restore();
    }
    c.strokeStyle = '#fff';
    c.lineWidth = 4;
    c.lineCap = 'round';
    for (const f of flash) {
      const r = 14 + (0.3 - f.t) * 90;
      c.globalAlpha = f.t / 0.3;
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 + 0.3;
        c.beginPath();
        c.moveTo(f.x + Math.cos(a) * r * 0.5, f.y * Y - 18 + Math.sin(a) * r * 0.5);
        c.lineTo(f.x + Math.cos(a) * r, f.y * Y - 18 + Math.sin(a) * r);
        c.stroke();
      }
      c.globalAlpha = 1;
    }
  }

  let last = 0;
  let visible = true;
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(canvas);
  if (calm) {
    pucks.forEach((p) => (p.wait = 99));
    draw(0);
    window.addEventListener('resize', () => draw(0));
    return;
  }
  const loop = (now) => {
    requestAnimationFrame(loop);
    const dt = last ? Math.min(0.04, (now - last) / 1000) : 0;
    last = now;
    if (!visible) return;
    update(dt);
    draw(now / 1000);
  };
  requestAnimationFrame(loop);
}
