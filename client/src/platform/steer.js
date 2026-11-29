// One control scheme for steering games.
// Touch: drag anywhere (a floating joystick); a second finger or the on-screen button is the action.
// Mouse: steer toward the cursor; hold the button for the action.
// Keys:  WASD / arrows steer; Space is the action.
const KEYS = { arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0], arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1] };
const DEAD = 8;

/** `origin()` gives the screen point the mouse steers away from (the player's position). */
export function createSteer(gc, { origin, button }) {
  const held = new Set();
  let stick = null; // { id, ax, ay, x, y }
  let mouse = null; // { x, y }
  let mouseDown = false;
  const extra = new Set(); // other fingers, or the action button
  let spaceDown = false;
  let source = '';

  gc.on('down', (p) => {
    if (p.type === 'mouse') {
      mouse = { x: p.x, y: p.y };
      mouseDown = true;
      source = 'mouse';
    } else if (!stick) {
      stick = { id: p.id, ax: p.x, ay: p.y, x: p.x, y: p.y };
      source = 'touch';
    } else extra.add(p.id);
  });
  gc.on('move', (p) => {
    if (p.type === 'mouse') {
      mouse = { x: p.x, y: p.y };
      source = 'mouse';
    } else if (stick && stick.id === p.id) {
      stick.x = p.x;
      stick.y = p.y;
      // let the joystick follow a thumb that travels far
      const dx = stick.x - stick.ax;
      const dy = stick.y - stick.ay;
      const d = Math.hypot(dx, dy);
      if (d > 60) {
        stick.ax = stick.x - (dx / d) * 60;
        stick.ay = stick.y - (dy / d) * 60;
      }
    }
  });
  gc.on('up', (p) => {
    if (p.type === 'mouse') mouseDown = false;
    else if (stick && stick.id === p.id) stick = null;
    extra.delete(p.id);
  });

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (KEYS[k]) {
      e.preventDefault();
      held.add(k);
      source = 'keys';
    } else if (k === ' ') {
      e.preventDefault();
      spaceDown = true;
    }
  });
  window.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    held.delete(k);
    if (k === ' ') spaceDown = false;
  });
  const release = () => {
    held.clear();
    extra.clear();
    stick = null;
    mouseDown = false;
    spaceDown = false;
  };
  window.addEventListener('blur', release);

  if (button) {
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      extra.add('button');
    });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(type, () => extra.delete('button'));
  }

  return {
    release,
    stick: () => stick,
    action: () => spaceDown || mouseDown || extra.size > 0,
    /** Steering vector [dx, dy], or null when the player is not steering. */
    vector() {
      if (source === 'keys') {
        let x = 0;
        let y = 0;
        for (const k of held) {
          x += KEYS[k][0];
          y += KEYS[k][1];
        }
        return x || y ? [x, y] : null;
      }
      if (source === 'touch') {
        if (!stick) return null;
        const x = stick.x - stick.ax;
        const y = stick.y - stick.ay;
        return Math.hypot(x, y) > DEAD ? [x, y] : null;
      }
      if (source === 'mouse' && mouse) {
        const [ox, oy] = origin();
        const x = mouse.x - ox;
        const y = mouse.y - oy;
        return Math.hypot(x, y) > DEAD ? [x, y] : null;
      }
      return null;
    },
  };
}

/** Draws the floating joystick under the player's thumb. */
export function drawStick(c, stick) {
  if (!stick) return;
  c.save();
  c.globalAlpha = 0.45;
  c.strokeStyle = '#fff';
  c.lineWidth = 3;
  c.beginPath();
  c.arc(stick.ax, stick.ay, 46, 0, 7);
  c.stroke();
  c.fillStyle = '#fff';
  c.beginPath();
  c.arc(stick.x, stick.y, 20, 0, 7);
  c.fill();
  c.restore();
}
