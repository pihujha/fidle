// fidle — a pocket fidget desk: pick toys up from the shelf, play with them, put them back
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const app = $('#app'), desk = $('#desk'), shelf = $('#shelf'), shelfItems = $('#shelfItems');
let pipWin = null; // the floating Picture-in-Picture window, when open
const hostWin = () => pipWin || window;
const hostDoc = () => app.ownerDocument;

// "#mini" is the fallback popup window; if someone opens that link directly, show the normal page
if (location.hash === '#mini') {
  if (window.opener) document.body.classList.add('mini');
  else history.replaceState(null, '', location.pathname);
}

/* ---------------- helpers ---------------- */
const store = {
  get(k, d) {
    try { const v = localStorage.getItem('fidle:' + k); return v == null ? d : JSON.parse(v); }
    catch { return d; }
  },
  set(k, v) { try { localStorage.setItem('fidle:' + k, JSON.stringify(v)); } catch {} },
};
const html = (s) => { const t = document.createElement('template'); t.innerHTML = s.trim(); return t.content.firstElementChild; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const angleOf = (el, e) => {
  const r = el.getBoundingClientRect();
  return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI;
};
const wrapDeg = (d) => ((d + 540) % 360) - 180;

// track one pointer from pointerdown until it lifts
function follow(src, e, onMove, onUp) {
  const id = e.pointerId;
  src.setPointerCapture(id);
  const mv = (ev) => { if (ev.pointerId === id) onMove(ev); };
  const up = (ev) => {
    if (ev.pointerId !== id) return;
    src.removeEventListener('pointermove', mv);
    src.removeEventListener('pointerup', up);
    src.removeEventListener('pointercancel', up);
    onUp && onUp(ev);
  };
  src.addEventListener('pointermove', mv);
  src.addEventListener('pointerup', up);
  src.addEventListener('pointercancel', up);
}

/* ---------------- sound (off by default: you're in class) ---------------- */
let soundOn = store.get('sound', false);
let actx;
function tone({ f = 600, f2 = f, dur = 0.06, type = 'sine', vol = 0.15 } = {}) {
  if (!soundOn) return;
  actx ||= new (window.AudioContext || window.webkitAudioContext)();
  if (actx.state === 'suspended') actx.resume();
  const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(actx.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
const sfx = {
  pop: () => tone({ f: 900, f2: 160, dur: 0.08, vol: 0.2 }),
  unpop: () => tone({ f: 250, f2: 420, dur: 0.07, type: 'triangle', vol: 0.12 }),
  click: () => tone({ f: 2200, f2: 1400, dur: 0.025, type: 'square', vol: 0.05 }),
  tick: () => tone({ f: 3200, dur: 0.012, type: 'square', vol: 0.03 }),
  boop: () => tone({ f: 300, f2: 520, dur: 0.12, type: 'triangle', vol: 0.15 }),
  squish: () => tone({ f: 180, f2: 85, dur: 0.18, vol: 0.18 }),
  squelch: () => tone({ f: 110, f2: 260, dur: 0.12, type: 'triangle', vol: 0.12 }),
};
const soundBtn = $('#soundBtn');
const paintSound = () => { soundBtn.textContent = soundOn ? '🔊' : '🔇'; soundBtn.title = soundOn ? 'Sound on' : 'Sound off'; };
soundBtn.addEventListener('click', () => { soundOn = !soundOn; store.set('sound', soundOn); paintSound(); sfx.boop(); });
paintSound();

/* ================= toy definitions ================= */
const GRIP = '<div class="grip" data-move title="drag to move · drop on the shelf to put away"></div>';
const toys = {};
const order = [];
const tickers = [];
function defineToy(id, name, icon, build) {
  const el = build();
  el.classList.add('toy');
  el.dataset.toy = id;
  toys[id] = { id, name, icon, el, out: false, x: 0, y: 0, z: 0, w: null };
  order.push(id);
}

/* ---------- fidget spinner ---------- */
defineToy('spinner', 'spinner', '🌀', () => {
  const el = html(`<div class="spin-toy">${GRIP}
    <svg class="spinner" viewBox="-150 -150 300 300">
      <g class="rotor">
        <g class="arms"><line x1="0" y1="0" x2="0" y2="-88"/><line x1="0" y1="0" x2="76.2" y2="44"/><line x1="0" y1="0" x2="-76.2" y2="44"/></g>
        <g class="lobes"><circle cx="0" cy="-88" r="50"/><circle cx="76.2" cy="44" r="50"/><circle cx="-76.2" cy="44" r="50"/></g>
        <g class="bearings"><circle cx="0" cy="-88" r="26"/><circle cx="76.2" cy="44" r="26"/><circle cx="-76.2" cy="44" r="26"/></g>
        <circle class="hub" r="44"/><circle class="shine" cx="-10" cy="-100" r="8"/>
      </g>
      <circle class="cap" r="28"/>
    </svg>
    <div class="toy-foot"><span><b class="rpm">0</b> rpm</span><button class="mini-btn" title="Change colour">🎨</button></div>
  </div>`);
  const svg = $('svg', el), rotor = $('.rotor', el), rpmEl = $('.rpm', el);
  const COLORS = ['#4d96ff', '#ff5d8f', '#6bcb77', '#ff9f1c', '#9b5de5', '#2d2a32', '#ffd93d'];
  let ci = store.get('spinColor', 0);
  const paint = () => el.style.setProperty('--spin', COLORS[ci % COLORS.length]);
  paint();
  $('.mini-btn', el).addEventListener('click', () => { ci++; store.set('spinColor', ci); paint(); sfx.tick(); });

  let angle = 0, vel = 0, grab = null, lastRpm = -1;
  svg.addEventListener('pointerdown', (e) => {
    if (grab) return; // one finger at a time
    grab = { a: angleOf(svg, e), t: performance.now(), v: 0 };
    vel = 0;
    follow(svg, e, (ev) => {
      if (!grab) return;
      const a = angleOf(svg, ev), now = performance.now();
      const da = wrapDeg(a - grab.a), dt = (now - grab.t) / 1000;
      angle += da;
      if (dt > 0) grab.v = grab.v * 0.5 + (da / dt) * 0.5;
      grab.a = a; grab.t = now;
    }, () => {
      if (!grab) return;
      if (performance.now() - grab.t < 90) vel = clamp(grab.v, -6000, 6000);
      grab = null;
    });
  });
  tickers.push((dt) => {
    if (!grab && vel) {
      angle += vel * dt;
      vel *= Math.pow(0.88, dt);                           // air drag
      vel -= Math.sign(vel) * Math.min(Math.abs(vel), 12 * dt); // bearing friction
    }
    rotor.setAttribute('transform', `rotate(${angle % 360})`);
    const rpm = Math.round(Math.abs(grab ? grab.v : vel) / 6);
    if (rpm !== lastRpm) { lastRpm = rpm; rpmEl.textContent = rpm; }
  });
  return el;
});

/* ---------- pop-it ---------- */
defineToy('popit', 'pop-it', '🫧', () => {
  const el = html(`<div class="card popit">${GRIP}<div class="pop-grid"></div></div>`);
  const grid = $('.pop-grid', el);
  const bubbles = [];
  [350, 40, 135, 220].forEach((h) => {
    for (let c = 0; c < 4; c++) {
      const b = document.createElement('button');
      b.className = 'bubble';
      b.style.setProperty('--c', `hsl(${h} 85% 70%)`);
      grid.append(b); bubbles.push(b);
    }
  });
  let flipping = false;
  function setBubble(b, toPopped) {
    if (flipping || b.classList.contains('popped') === toPopped) return;
    b.classList.toggle('popped', toPopped);
    toPopped ? sfx.pop() : sfx.unpop();
    if (bubbles.every((x) => x.classList.contains('popped'))) {
      flipping = true;
      grid.classList.add('flip');
      setTimeout(() => bubbles.forEach((x) => x.classList.remove('popped')), 220);
      setTimeout(() => { grid.classList.remove('flip'); flipping = false; }, 460);
    }
  }
  grid.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.bubble');
    if (!b) return;
    const toPopped = !b.classList.contains('popped'); // drag pops (or un-pops) everything you sweep over
    setBubble(b, toPopped);
    follow(grid, e, (ev) => {
      const hit = hostDoc().elementFromPoint(ev.clientX, ev.clientY);
      const nb = hit && hit.closest && hit.closest('.bubble');
      if (nb && grid.contains(nb)) setBubble(nb, toPopped);
    });
  });
  return el;
});

/* ---------- tally counter ---------- */
defineToy('counter', 'counter', '🔢', () => {
  const el = html(`<div class="card tally">${GRIP}
    <div class="tally-display">0000</div>
    <button class="tally-btn" title="Click!"></button>
    <button class="mini-btn tally-reset" title="Reset">↺</button>
  </div>`);
  const disp = $('.tally-display', el), btn = $('.tally-btn', el);
  let n = store.get('clicks', 0);
  const paint = () => { disp.textContent = String(n % 10000).padStart(4, '0'); };
  paint();
  btn.addEventListener('pointerdown', () => { btn.classList.add('down'); n++; store.set('clicks', n); paint(); sfx.click(); });
  const up = () => { if (btn.classList.contains('down')) { btn.classList.remove('down'); sfx.tick(); } };
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointerleave', up);
  $('.tally-reset', el).addEventListener('click', () => { n = 0; store.set('clicks', 0); paint(); sfx.unpop(); });
  return el;
});

/* ---------- switches ---------- */
defineToy('switches', 'switches', '🎛️', () => {
  const el = html(`<div class="card">${GRIP}<div class="switch-box"></div></div>`);
  ['#ff5d8f', '#ffd93d', '#6bcb77', '#4d96ff'].forEach((c) => {
    const s = html(`<label class="switch" style="--c:${c}"><input type="checkbox"><i></i></label>`);
    $('input', s).addEventListener('change', sfx.click);
    $('.switch-box', el).append(s);
  });
  return el;
});

/* ---------- dial with detents ---------- */
defineToy('dial', 'dial', '🔘', () => {
  const el = html(`<div class="card dial-toy">${GRIP}
    <div class="dial"><div class="dial-knob"><i></i></div></div>
    <div class="muted center"><b class="dial-val">0</b></div>
  </div>`);
  const dial = $('.dial', el), knob = $('.dial-knob', el), val = $('.dial-val', el);
  let steps = store.get('dial', 0), angle = steps * 20;
  const paint = () => { knob.style.transform = `rotate(${steps * 20}deg)`; val.textContent = steps; };
  paint();
  dial.addEventListener('pointerdown', (e) => {
    let last = angleOf(dial, e);
    follow(dial, e, (ev) => {
      const a = angleOf(dial, ev);
      angle += wrapDeg(a - last); last = a;
      const s = Math.round(angle / 20);
      if (s !== steps) { steps = s; paint(); store.set('dial', s); sfx.tick(); }
    });
  });
  return el;
});

/* ---------- squishy slime ball (soft body) ---------- */
// A ring of points, each pulled toward its place on a circle by a soft spring.
// Press and hold to flatten it, drag to stretch it, let go and it oozes back.
defineToy('blob', 'squish', '🫠', () => {
  const BOX = 150, PAD = 55, SIZE = BOX + PAD * 2, C = SIZE / 2, R = 56, N = 36, TAU = Math.PI * 2;
  const el = html(`<div class="goo-toy">${GRIP}
    <div class="goo-pad"><canvas></canvas></div>
    <div class="toy-foot"><button class="mini-btn" title="Change colour">🎨</button></div>
  </div>`);
  const pad = $('.goo-pad', el), canvas = $('canvas', el), g = canvas.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = canvas.height = SIZE * dpr;
  g.scale(dpr, dpr);

  const COLORS = [
    ['#ffd6ec', '#ff8fc8', '#d9559a'], // bubblegum
    ['#e6dcff', '#b49cff', '#7e5ce0'], // lilac
    ['#d4f7e7', '#7fe0b5', '#3fae80'], // mint
    ['#d6ecff', '#7cc4ff', '#3d8fd6'], // sky
    ['#ffe2d1', '#ffb38a', '#e07a45'], // peach
  ];
  let ci = store.get('gooColor', 0);
  $('.mini-btn', el).addEventListener('click', () => { ci++; store.set('gooColor', ci); awake = true; sfx.tick(); });

  const pts = Array.from({ length: N }, (_, i) => {
    const a = (i / N) * TAU;
    return { a, x: C + R * Math.cos(a), y: C + R * Math.sin(a), vx: 0, vy: 0, tx: 0, ty: 0 };
  });
  const glitter = Array.from({ length: 14 }, () => {
    const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * R * 0.85;
    return [Math.cos(a) * r, Math.sin(a) * r, 0.8 + Math.random() * 1.2];
  });
  let held = null;  // the finger: where it started, how far it's moved, where it is now
  let press = 0;    // 0..1, how squished-down it is
  let awake = true; // skip the physics when it's sitting still

  pad.addEventListener('pointerdown', (e) => {
    if (held) return;
    const r = pad.getBoundingClientRect();
    const x = e.clientX - r.left + PAD, y = e.clientY - r.top + PAD;
    if (Math.hypot(x - C, y - C) > R * 1.3) return; // only grab the goo, not the empty corners
    held = { sx: e.clientX, sy: e.clientY, dx: 0, dy: 0, x, y };
    awake = true; sfx.squish();
    follow(pad, e, (ev) => {
      if (!held) return;
      const r2 = pad.getBoundingClientRect();
      held.dx = ev.clientX - held.sx; held.dy = ev.clientY - held.sy;
      held.x = ev.clientX - r2.left + PAD; held.y = ev.clientY - r2.top + PAD;
    }, () => { held = null; sfx.squelch(); });
  });

  function step(h) {
    let D = [0, 0], dir = 0, mag = 0;
    if (held && (held.dx || held.dy)) {
      const raw = Math.hypot(held.dx, held.dy);
      mag = 55 * Math.tanh(raw / 55); // stretches easily at first, then resists
      D = [(held.dx / raw) * mag, (held.dy / raw) * mag];
      dir = Math.atan2(held.dy, held.dx);
    }
    const spread = 1 + 0.14 * press;
    const k = held ? 70 : 20, damp = held ? 9 : 3, kn = 90;
    for (const p of pts) {
      // the side facing the drag stretches out, the far side lags behind
      const w = mag ? Math.max(0, Math.cos(p.a - dir)) ** 2 : 0;
      let rr = R * spread;
      if (held) { // a little bulge around the finger as it presses in
        const near = Math.cos(p.a - Math.atan2(held.y - C, held.x - C));
        rr += 6 * press * Math.max(0, near) ** 4;
      }
      p.tx = C + rr * Math.cos(p.a) + D[0] * (0.15 + 0.95 * w);
      p.ty = C + rr * Math.sin(p.a) + D[1] * (0.15 + 0.95 * w);
    }
    for (let i = 0; i < N; i++) {
      const p = pts[i], a = pts[(i + N - 1) % N], b = pts[(i + 1) % N];
      // spring to its target + smoothing so neighbours deform together
      const ax = k * (p.tx - p.x) + kn * ((a.x - a.tx) + (b.x - b.tx) - 2 * (p.x - p.tx));
      const ay = k * (p.ty - p.y) + kn * ((a.y - a.ty) + (b.y - b.ty) - 2 * (p.y - p.ty));
      p.vx = (p.vx + ax * h) * Math.exp(-damp * h);
      p.vy = (p.vy + ay * h) * Math.exp(-damp * h);
    }
    for (const p of pts) { p.x += p.vx * h; p.y += p.vy * h; }
  }

  function draw() {
    const [light, base, dark] = COLORS[ci % COLORS.length];
    g.clearRect(0, 0, SIZE, SIZE);
    const mid = (i) => { const p = pts[i % N], q = pts[(i + 1) % N]; return [(p.x + q.x) / 2, (p.y + q.y) / 2]; };
    const path = new Path2D();
    path.moveTo(...mid(N - 1));
    for (let i = 0; i < N; i++) path.quadraticCurveTo(pts[i].x, pts[i].y, ...mid(i));
    path.closePath();
    let cx = 0, cy = 0;
    for (const p of pts) { cx += p.x / N; cy += p.y / N; }

    // soft shadow underneath
    g.save();
    g.shadowColor = 'rgba(60, 40, 20, .22)'; g.shadowBlur = 16; g.shadowOffsetY = 8 - 4 * press;
    g.fillStyle = base; g.fill(path);
    g.restore();

    // jelly body
    const body = g.createRadialGradient(cx - R * 0.35, cy - R * 0.4, 4, cx, cy, R * 1.35);
    body.addColorStop(0, light); body.addColorStop(0.5, base); body.addColorStop(1, dark);
    g.fillStyle = body; g.fill(path);

    g.save();
    g.clip(path);
    // dimple where the finger presses in
    if (held && press > 0.02) {
      const dim = g.createRadialGradient(held.x, held.y, 0, held.x, held.y, 30);
      dim.addColorStop(0, `rgba(0, 0, 0, ${0.2 * press})`);
      dim.addColorStop(0.7, `rgba(0, 0, 0, ${0.06 * press})`);
      dim.addColorStop(1, 'rgba(0, 0, 0, 0)');
      g.fillStyle = dim; g.fillRect(0, 0, SIZE, SIZE);
    }
    // glitter
    g.fillStyle = 'rgba(255, 255, 255, .75)';
    for (const [ox, oy, r] of glitter) { g.beginPath(); g.arc(cx + ox * (1 + 0.14 * press), cy + oy * (1 + 0.14 * press), r, 0, TAU); g.fill(); }
    // shine
    g.fillStyle = `rgba(255, 255, 255, ${0.55 - 0.25 * press})`;
    g.beginPath(); g.ellipse(cx - R * 0.38, cy - R * 0.45, 15, 8, -0.6, 0, TAU); g.fill();
    g.restore();

    g.strokeStyle = dark + '55'; g.lineWidth = 1.5; g.stroke(path);
  }

  tickers.push((dt) => {
    if (!el.isConnected || !awake) return;
    press += ((held ? 1 : 0) - press) * Math.min(1, dt * (held ? 4 : 2.5));
    for (let s = 0; s < 3; s++) step(dt / 3);
    draw();
    // fall asleep once it's settled
    if (!held && press < 0.005 && pts.every((p) => Math.abs(p.vx) + Math.abs(p.vy) < 0.4 && Math.abs(p.x - p.tx) + Math.abs(p.y - p.ty) < 0.2)) awake = false;
  });
  el._wake = () => { awake = true; };
  return el;
});

/* ---------- slider ---------- */
defineToy('slider', 'slider', '🎚️', () => {
  const el = html(`<div class="card slider-toy">${GRIP}<input type="range" min="0" max="20" value="10"></div>`);
  let last = 10;
  $('input', el).addEventListener('input', (e) => { if (+e.target.value !== last) { last = +e.target.value; sfx.tick(); } });
  return el;
});

/* ---------- notebook: doodle + colouring pages ---------- */
defineToy('notebook', 'notebook', '📓', () => {
  const el = html(`<div class="card notebook">${GRIP}
    <div class="swatches"></div>
    <div class="tool-row">
      <button class="tool active" data-tool="pen" title="Pen">✏️</button>
      <button class="tool" data-tool="fill" title="Paint bucket">🪣</button>
      <button class="tool" data-tool="eraser" title="Eraser">🧽</button>
      <input type="range" class="size" min="3" max="60" value="10" title="Brush size">
      <button class="tool" data-act="undo" title="Undo">↶</button>
      <button class="tool" data-act="page" title="New colouring page">🌸</button>
      <button class="tool" data-act="clear" title="Blank page">🗑</button>
    </div>
    <div class="nb-paper"><canvas width="800" height="800"></canvas></div>
    <div class="resize" title="Resize"></div>
  </div>`);
  const canvas = $('canvas', el);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const W = canvas.width, H = canvas.height, PAPER = '#ffffff';
  const COLORS = ['#2d2a32', '#ff5d8f', '#ff9f1c', '#ffd93d', '#6bcb77', '#4d96ff', '#9b5de5', '#a0673f'];
  let tool = 'pen', color = store.get('color', COLORS[1]), size = 10;

  // colours
  const sw = $('.swatches', el);
  const paintSwatches = () => sw.querySelectorAll('.swatch').forEach((s) => s.classList.toggle('active', s.dataset.color === color));
  const pickColor = (c) => { color = c; store.set('color', c); if (tool === 'eraser') setTool('pen'); paintSwatches(); sfx.tick(); };
  COLORS.forEach((c) => {
    const b = html(`<button class="swatch" style="background:${c}" data-color="${c}"></button>`);
    b.addEventListener('click', () => pickColor(c));
    sw.append(b);
  });
  const custom = html('<label class="swatch swatch-custom" title="Any colour"><input type="color"></label>');
  $('input', custom).addEventListener('input', (e) => pickColor(e.target.value));
  sw.append(custom);
  paintSwatches();

  // tools
  const toolBtns = $$('[data-tool]', el);
  function setTool(t) { tool = t; toolBtns.forEach((b) => b.classList.toggle('active', b.dataset.tool === t)); }
  toolBtns.forEach((b) => b.addEventListener('click', () => { setTool(b.dataset.tool); sfx.tick(); }));
  $('.size', el).addEventListener('input', (e) => { size = +e.target.value; });

  // undo + save
  const undoStack = [];
  const pushUndo = () => { undoStack.push(ctx.getImageData(0, 0, W, H)); if (undoStack.length > 15) undoStack.shift(); };
  let saveTimer;
  const save = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { try { localStorage.setItem('fidle:drawing', canvas.toDataURL('image/png')); } catch {} }, 300);
  };
  const blank = () => { ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H); };

  // drawing (canvas is square, so CSS size maps straight to canvas pixels)
  const toCanvas = (e) => {
    const r = canvas.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
  };
  const brush = () => {
    ctx.strokeStyle = ctx.fillStyle = tool === 'eraser' ? PAPER : color;
    ctx.lineWidth = tool === 'eraser' ? size * 2.5 : size;
    ctx.lineCap = ctx.lineJoin = 'round';
  };
  canvas.addEventListener('pointerdown', (e) => {
    let [x, y] = toCanvas(e);
    pushUndo();
    if (tool === 'fill') { floodFill(clamp(x | 0, 0, W - 1), clamp(y | 0, 0, H - 1), color); save(); sfx.boop(); return; }
    brush(); ctx.beginPath(); ctx.arc(x, y, ctx.lineWidth / 2, 0, Math.PI * 2); ctx.fill();
    let last = [x, y];
    follow(canvas, e, (ev) => {
      const evs = ev.getCoalescedEvents ? ev.getCoalescedEvents() : [];
      brush(); ctx.beginPath(); ctx.moveTo(...last);
      for (const p of evs.length ? evs : [ev]) { last = toCanvas(p); ctx.lineTo(...last); }
      ctx.stroke();
    }, save);
  });

  // paint bucket (scanline flood fill, tolerant of anti-aliased edges)
  function floodFill(sx, sy, hex) {
    const img = ctx.getImageData(0, 0, W, H), d = img.data;
    const n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const i0 = (sy * W + sx) * 4, tr = d[i0], tg = d[i0 + 1], tb = d[i0 + 2];
    if (Math.abs(tr - r) + Math.abs(tg - g) + Math.abs(tb - b) < 6) return;
    const TOL = 120;
    const match = (p) => { const i = p * 4; return Math.abs(d[i] - tr) + Math.abs(d[i + 1] - tg) + Math.abs(d[i + 2] - tb) <= TOL; };
    const seen = new Uint8Array(W * H);
    const stack = [[sx, sy]];
    while (stack.length) {
      let [x, y] = stack.pop();
      let p = y * W + x;
      if (seen[p]) continue;
      while (x > 0 && !seen[p - 1] && match(p - 1)) { x--; p--; }
      let up = false, down = false;
      for (; x < W && !seen[p] && match(p); x++, p++) {
        seen[p] = 1;
        const i = p * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
        if (y > 0) {
          const ok = !seen[p - W] && match(p - W);
          if (ok && !up) { stack.push([x, y - 1]); up = true; } else if (!ok) up = false;
        }
        if (y < H - 1) {
          const ok = !seen[p + W] && match(p + W);
          if (ok && !down) { stack.push([x, y + 1]); down = true; } else if (!ok) down = false;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  // colouring page: a random mandala every time
  function drawMandala() {
    blank();
    const cx = W / 2, cy = H / 2, rnd = (a, b) => a + Math.random() * (b - a), TAU = Math.PI * 2;
    const pt = (r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    ctx.strokeStyle = '#2d2a32'; ctx.lineWidth = 4; ctx.lineJoin = ctx.lineCap = 'round';
    const ring = (r) => { ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke(); };
    const radii = [rnd(35, 55)];
    while (radii.at(-1) < 330) radii.push(radii.at(-1) + rnd(55, 95));
    radii[radii.length - 1] = Math.min(radii.at(-1), 380);
    radii.forEach(ring);
    for (let i = 0; i < radii.length - 1; i++) {
      const r1 = radii[i], r2 = radii[i + 1];
      const n = [6, 8, 10, 12, 16][Math.floor(rnd(0, 5))] * (i > 2 ? 2 : 1);
      const off = Math.random() < 0.5 ? 0 : Math.PI / n;
      const kind = ['petal', 'petal', 'spike', 'dots', 'scallop'][Math.floor(rnd(0, 5))];
      for (let k = 0; k < n; k++) {
        const a = (k / n) * TAU + off, w = (Math.PI / n) * 0.95;
        ctx.beginPath();
        if (kind === 'petal') {
          ctx.moveTo(...pt(r1, a - w));
          ctx.quadraticCurveTo(...pt(r2 * 0.98, a - w), ...pt(r2, a));
          ctx.quadraticCurveTo(...pt(r2 * 0.98, a + w), ...pt(r1, a + w));
        } else if (kind === 'spike') {
          ctx.moveTo(...pt(r1, a - w)); ctx.lineTo(...pt(r2, a)); ctx.lineTo(...pt(r1, a + w));
        } else if (kind === 'dots') {
          const [x, y] = pt((r1 + r2) / 2, a);
          ctx.arc(x, y, Math.min((r2 - r1) * 0.3, ((r1 + r2) / 2) * Math.sin(w) * 0.7), 0, TAU);
        } else {
          const [x, y] = pt(r1, a);
          ctx.arc(x, y, Math.min(r2 - r1, r1 * Math.sin(w)) * 0.9, a - Math.PI / 2, a + Math.PI / 2);
        }
        ctx.stroke();
      }
    }
  }

  $('[data-act=undo]', el).addEventListener('click', () => {
    const img = undoStack.pop();
    if (img) { ctx.putImageData(img, 0, 0); save(); sfx.unpop(); }
  });
  $('[data-act=page]', el).addEventListener('click', () => { pushUndo(); drawMandala(); setTool('fill'); save(); sfx.boop(); });
  $('[data-act=clear]', el).addEventListener('click', () => { pushUndo(); blank(); setTool('pen'); save(); sfx.unpop(); });

  // load saved drawing, or start with a colouring page
  blank();
  const saved = localStorage.getItem('fidle:drawing');
  if (saved) { const img = new Image(); img.onload = () => ctx.drawImage(img, 0, 0); img.src = saved; }
  else drawMandala();

  // resize corner
  const rz = $('.resize', el);
  rz.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    const t = toys.notebook, sx = e.clientX, sw0 = el.offsetWidth;
    follow(rz, e, (ev) => {
      t.w = clamp(sw0 + ev.clientX - sx, 250, Math.max(250, desk.clientWidth - t.x));
      applyPos(t);
    }, () => { keepInside(t); applyPos(t); saveLayout(); });
  });

  // keep the drawing safe when the app moves into the floating window
  el._snapshot = () => ctx.getImageData(0, 0, W, H);
  el._restore = (img) => ctx.putImageData(img, 0, 0);
  return el;
});

/* ================= desk + shelf ================= */
const GRIP_H = 14;
let zTop = 10;

function applyPos(t) {
  t.el.style.translate = `${Math.round(t.x)}px ${Math.round(t.y)}px`;
  t.el.style.zIndex = t.z;
  t.el.style.width = t.w ? t.w + 'px' : '';
}
function keepInside(t) {
  const dw = desk.clientWidth, dh = desk.clientHeight;
  t.x = clamp(t.x, 0, Math.max(0, dw - t.el.offsetWidth));
  t.y = clamp(t.y, GRIP_H, Math.max(GRIP_H, dh - t.el.offsetHeight));
}
function front(t) { if (t.z === zTop) return; t.z = ++zTop; t.el.style.zIndex = t.z; saveLayout(); }
function paintShelf() {
  for (const id of order) $(`[data-shelf="${id}"]`, shelf).classList.toggle('out', toys[id].out);
  desk.classList.toggle('empty', !order.some((id) => toys[id].out));
}
function saveLayout() {
  const L = {};
  for (const id of order) { const t = toys[id]; if (t.out) L[id] = { x: Math.round(t.x), y: Math.round(t.y), z: t.z, w: t.w }; }
  store.set('layout', L);
}
const overShelf = (e) => {
  const r = shelf.getBoundingClientRect();
  return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
};

function takeOut(t) {
  t.out = true;
  desk.append(t.el);
  front(t);
  paintShelf();
}
function putBack(t) {
  t.out = false;
  t.el.remove();
  t.el.classList.remove('dragging');
  paintShelf(); saveLayout(); sfx.unpop();
  const slot = $(`[data-shelf="${t.id}"]`, shelf);
  slot.classList.remove('back'); void slot.offsetWidth; slot.classList.add('back');
  slot.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
}
function dropAt(t, e) {
  t.el.classList.remove('dragging');
  shelf.classList.remove('drop');
  if (overShelf(e)) { putBack(t); return; }
  keepInside(t); applyPos(t); saveLayout(); sfx.boop();
}
// drag a toy that's already in your hand; (gx, gy) is where you're holding it
function carry(t, src, e, gx, gy) {
  t.el.classList.add('dragging');
  front(t);
  follow(src, e, (ev) => {
    const d = desk.getBoundingClientRect();
    t.x = ev.clientX - d.left - gx;
    t.y = ev.clientY - d.top - gy;
    applyPos(t);
    shelf.classList.toggle('drop', overShelf(ev));
  }, (ev) => dropAt(t, ev));
}

// build the shelf
for (const id of order) {
  const t = toys[id];
  const item = html(`<button class="shelf-item" data-shelf="${id}" title="${t.name}"><span class="ic">${t.icon}</span><span class="nm">${t.name}</span></button>`);
  item.addEventListener('pointerdown', (e) => {
    if (t.out) { // already on the desk: wave hello
      front(t);
      t.el.classList.remove('hello'); void t.el.offsetWidth; t.el.classList.add('hello');
      return;
    }
    e.preventDefault();
    const sx = e.clientX, sy = e.clientY;
    let picked = false;
    follow(item, e, (ev) => {
      if (!picked && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
      if (!picked) { picked = true; takeOut(t); t.el.classList.add('dragging'); sfx.tick(); }
      const d = desk.getBoundingClientRect();
      t.x = ev.clientX - d.left - t.el.offsetWidth / 2;
      t.y = ev.clientY - d.top - t.el.offsetHeight / 2;
      applyPos(t);
      shelf.classList.toggle('drop', overShelf(ev));
    }, (ev) => {
      if (picked) { dropAt(t, ev); return; }
      // a tap: put it somewhere free-ish in the middle
      takeOut(t);
      t.x = (desk.clientWidth - t.el.offsetWidth) / 2 + (Math.random() - 0.5) * 60;
      t.y = (desk.clientHeight - t.el.offsetHeight) / 2 + (Math.random() - 0.5) * 60;
      keepInside(t); applyPos(t); saveLayout(); sfx.boop();
    });
  });
  shelfItems.append(item);
}

// move toys around the desk by their handle (or a card's border)
desk.addEventListener('pointerdown', (e) => {
  const el = e.target.closest('.toy');
  if (!el) return;
  const t = toys[el.dataset.toy];
  front(t);
  const handle = e.target.closest('[data-move]') || (e.target === el && el.classList.contains('card'));
  if (!handle) return;
  e.preventDefault();
  const d = desk.getBoundingClientRect();
  carry(t, desk, e, e.clientX - d.left - t.x, e.clientY - d.top - t.y);
});

$('#tidyBtn').addEventListener('click', () => order.forEach((id) => toys[id].out && putBack(toys[id])));

// restore the desk (or set up a first one)
const saved = store.get('layout', null);
if (saved) {
  for (const [id, p] of Object.entries(saved)) {
    const t = toys[id];
    if (!t) continue;
    Object.assign(t, { x: p.x, y: p.y, w: p.w ? Math.max(250, p.w) : null });
    takeOut(t);
    t.z = p.z || t.z; zTop = Math.max(zTop, t.z);
  }
} else {
  const dw = desk.clientWidth;
  takeOut(toys.spinner); Object.assign(toys.spinner, { x: dw / 2 - 80, y: 40 });
  takeOut(toys.counter); Object.assign(toys.counter, { x: 24, y: 270 });
  takeOut(toys.blob); Object.assign(toys.blob, { x: dw - 120, y: 300 });
}
for (const id of order) if (toys[id].out) { keepInside(toys[id]); applyPos(toys[id]); }
paintShelf();
saveLayout();

/* ================= pencil + eraser on the desk ================= */
// Strokes are kept as points (not pixels), so the drawing redraws crisply at any window size.
const deskCanvas = $('#deskCanvas'), dctx = deskCanvas.getContext('2d');
const deskTools = $('.desk-tools'), pencilBtn = $('#pencilBtn'), eraserBtn = $('#eraserBtn');
const PEN_COLORS = ['#4a4652', '#ff5d8f', '#4d96ff', '#6bcb77', '#ff9f1c'];
const PENCIL_W = 3, ERASER_W = 24;
let holding = null;               // null | 'pencil' | 'eraser'
let penColor = store.get('penColor', PEN_COLORS[0]);
let strokes = store.get('deskStrokes', []); // [{c: colour, w: width, e: isEraser, p: [x, y, x, y, ...]}]
let cleared = null;               // the strokes from just before "clear", so undo can bring them back

function sizeDeskCanvas() {
  const dpr = Math.min(2, hostWin().devicePixelRatio || 1);
  const w = desk.clientWidth, h = desk.clientHeight;
  deskCanvas.width = Math.round(w * dpr); deskCanvas.height = Math.round(h * dpr);
  deskCanvas.style.width = w + 'px'; deskCanvas.style.height = h + 'px';
  dctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  dctx.clearRect(0, 0, w, h);
  strokes.forEach(drawStroke);
}
function strokeStyle(s) {
  dctx.globalCompositeOperation = s.e ? 'destination-out' : 'source-over';
  dctx.strokeStyle = dctx.fillStyle = s.e ? '#000' : s.c;
  dctx.lineWidth = s.w;
  dctx.lineCap = dctx.lineJoin = 'round';
}
function drawStroke(s) {
  strokeStyle(s);
  const p = s.p;
  dctx.beginPath();
  if (p.length === 2) { dctx.arc(p[0], p[1], s.w / 2, 0, Math.PI * 2); dctx.fill(); return; }
  dctx.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) dctx.lineTo(p[i], p[i + 1]);
  dctx.stroke();
}
let strokeSaveTimer;
const saveStrokes = () => {
  clearTimeout(strokeSaveTimer);
  strokeSaveTimer = setTimeout(() => store.set('deskStrokes', strokes), 300);
};

deskCanvas.addEventListener('pointerdown', (e) => {
  if (!holding) return;
  const r = deskCanvas.getBoundingClientRect();
  const pt = (ev) => [Math.round(ev.clientX - r.left), Math.round(ev.clientY - r.top)];
  const s = holding === 'eraser' ? { w: ERASER_W, e: 1, p: pt(e) } : { c: penColor, w: PENCIL_W, p: pt(e) };
  drawStroke(s);
  follow(deskCanvas, e, (ev) => {
    const evs = ev.getCoalescedEvents ? ev.getCoalescedEvents() : [];
    strokeStyle(s);
    dctx.beginPath();
    dctx.moveTo(s.p.at(-2), s.p.at(-1));
    for (const q of evs.length ? evs : [ev]) {
      const [x, y] = pt(q);
      if (x === s.p.at(-2) && y === s.p.at(-1)) continue;
      s.p.push(x, y); dctx.lineTo(x, y);
    }
    dctx.stroke();
  }, () => { strokes.push(s); cleared = null; saveStrokes(); });
});

function hold(tool) {
  holding = holding === tool ? null : tool;
  desk.classList.toggle('drawing', !!holding);
  desk.classList.toggle('erasing', holding === 'eraser');
  pencilBtn.classList.toggle('active', holding === 'pencil');
  eraserBtn.classList.toggle('active', holding === 'eraser');
  deskTools.hidden = !holding;
  deskTools.classList.toggle('erase', holding === 'eraser');
  sfx.tick();
}
pencilBtn.addEventListener('click', () => hold('pencil'));
eraserBtn.addEventListener('click', () => hold('eraser'));

const penBox = $('.pen-colors', deskTools);
const paintPens = () => penBox.querySelectorAll('.swatch').forEach((b) => b.classList.toggle('active', b.dataset.color === penColor));
PEN_COLORS.forEach((c) => {
  const b = html(`<button class="swatch" style="background:${c}" data-color="${c}"></button>`);
  b.addEventListener('click', () => { penColor = c; store.set('penColor', c); paintPens(); sfx.tick(); });
  penBox.append(b);
});
paintPens();

$('[data-dt=undo]', deskTools).addEventListener('click', () => {
  if (strokes.length) strokes.pop();
  else if (cleared) { strokes = cleared; cleared = null; }
  else return;
  sizeDeskCanvas(); saveStrokes(); sfx.unpop();
});
$('[data-dt=clear]', deskTools).addEventListener('click', () => {
  if (!strokes.length) return;
  cleared = strokes; strokes = [];
  sizeDeskCanvas(); saveStrokes(); sfx.unpop();
});
$('[data-dt=done]', deskTools).addEventListener('click', () => holding && hold(holding));

// keyboard: P = pencil, E = eraser, Esc = put it down
function onKey(e) {
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.matches('input')) return;
  const k = e.key.toLowerCase();
  if (k === 'escape' && holding) hold(holding);
  else if (k === 'p') hold('pencil');
  else if (k === 'e') hold('eraser');
}
document.addEventListener('keydown', onKey);

sizeDeskCanvas();

/* ================= animation loop ================= */
// runs on whichever window holds the app (a hidden tab pauses its own loop)
let loopToken = 0, lastDW = 0, lastDH = 0;
function startLoop() {
  const token = ++loopToken, w = hostWin();
  let prev = performance.now();
  const frame = (now) => {
    if (token !== loopToken) return;
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    for (const tick of tickers) tick(dt);
    // window resized (e.g. the floating window): keep every toy on the desk
    if (desk.clientWidth !== lastDW || desk.clientHeight !== lastDH) {
      lastDW = desk.clientWidth; lastDH = desk.clientHeight;
      for (const id of order) if (toys[id].out) { keepInside(toys[id]); applyPos(toys[id]); }
      sizeDeskCanvas();
    }
    w.requestAnimationFrame(frame);
  };
  w.requestAnimationFrame(frame);
}
startLoop();

/* ================= pop out ================= */
const away = $('#away');
function moveApp(targetDoc, before = null) {
  const nb = toys.notebook.el, snap = nb._snapshot();
  targetDoc.body.insertBefore(app, before);
  nb._restore(snap);
  sizeDeskCanvas();
  toys.blob.el._wake();
}
async function popOut() {
  if (pipWin) { pipWin.close(); return; }
  if (!('documentPictureInPicture' in window)) {
    // fallback: a small regular popup window (not always-on-top)
    window.open(location.href.split('#')[0] + '#mini', 'fidle-mini', 'popup,width=380,height=620');
    return;
  }
  const w = await documentPictureInPicture.requestWindow({ width: 380, height: 620 });
  for (const sheet of document.styleSheets) {
    try {
      const st = w.document.createElement('style');
      st.textContent = [...sheet.cssRules].map((r) => r.cssText).join('\n');
      w.document.head.append(st);
    } catch {
      const link = w.document.createElement('link');
      link.rel = 'stylesheet'; link.href = sheet.href;
      w.document.head.append(link);
    }
  }
  w.document.title = 'fidle';
  w.document.body.className = 'pip';
  w.document.addEventListener('keydown', onKey);
  pipWin = w;
  moveApp(w.document);
  away.hidden = false;
  startLoop();
  w.addEventListener('pagehide', () => {
    pipWin = null;
    moveApp(document, away);
    away.hidden = true;
    startLoop();
  });
}
$('#popBtn').addEventListener('click', popOut);
$('#bringBack').addEventListener('click', () => pipWin && pipWin.close());
