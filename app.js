// fidle — a pocket fidget notebook
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

const app = $('#app');
let pipWin = null; // the floating Picture-in-Picture window, when open
const hostWin = () => pipWin || window;
const hostDoc = () => app.ownerDocument;

// "#mini" is the fallback popup window; if someone opens that link directly, show the normal page
if (location.hash === '#mini') {
  if (window.opener) document.body.classList.add('mini');
  else history.replaceState(null, '', location.pathname);
}

/* ---------------- storage ---------------- */
const store = {
  get(k, d) {
    try { const v = localStorage.getItem('fidle:' + k); return v == null ? d : JSON.parse(v); }
    catch { return d; }
  },
  set(k, v) { try { localStorage.setItem('fidle:' + k, JSON.stringify(v)); } catch {} },
};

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
};
const soundBtn = $('#soundBtn');
const paintSound = () => { soundBtn.textContent = soundOn ? '🔊' : '🔇'; soundBtn.title = soundOn ? 'Sound on' : 'Sound off'; };
soundBtn.addEventListener('click', () => { soundOn = !soundOn; store.set('sound', soundOn); paintSound(); sfx.boop(); });
paintSound();

/* ---------------- tabs ---------------- */
const tabBtns = $$('.tabs button');
const panels = $$('.panel');
function setTab(t) {
  tabBtns.forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
  panels.forEach((p) => p.classList.toggle('active', p.dataset.panel === t));
  store.set('tab', t);
}
tabBtns.forEach((b) => b.addEventListener('click', () => { setTab(b.dataset.tab); sfx.tick(); }));
setTab(store.get('tab', 'draw'));

/* ================= DOODLE ================= */
const canvas = $('#canvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
const W = canvas.width, H = canvas.height;
const PAPER = '#ffffff';
const COLORS = ['#2d2a32', '#ff5d8f', '#ff9f1c', '#ffd93d', '#6bcb77', '#4d96ff', '#9b5de5', '#a0673f'];

let tool = 'pen';
let color = store.get('color', COLORS[1]);
let size = +$('#size').value;

// swatches
const swatchBox = $('#swatches');
function paintSwatches() {
  swatchBox.querySelectorAll('.swatch').forEach((s) => s.classList.toggle('active', s.dataset.color === color));
}
COLORS.forEach((c) => {
  const b = document.createElement('button');
  b.className = 'swatch'; b.style.background = c; b.dataset.color = c;
  b.addEventListener('click', () => pickColor(c));
  swatchBox.append(b);
});
const custom = document.createElement('label');
custom.className = 'swatch swatch-custom'; custom.title = 'Any colour';
custom.innerHTML = '<input type="color">';
custom.querySelector('input').addEventListener('input', (e) => pickColor(e.target.value));
swatchBox.append(custom);
function pickColor(c) {
  color = c; store.set('color', c);
  if (tool === 'eraser') setTool('pen');
  paintSwatches(); sfx.tick();
}
paintSwatches();

// tools
const toolBtns = $$('[data-tool]');
function setTool(t) { tool = t; toolBtns.forEach((b) => b.classList.toggle('active', b.dataset.tool === t)); }
toolBtns.forEach((b) => b.addEventListener('click', () => { setTool(b.dataset.tool); sfx.tick(); }));
$('#size').addEventListener('input', (e) => { size = +e.target.value; });

// undo
const undoStack = [];
function pushUndo() {
  undoStack.push(ctx.getImageData(0, 0, W, H));
  if (undoStack.length > 15) undoStack.shift();
}
$('#undoBtn').addEventListener('click', () => {
  const img = undoStack.pop();
  if (img) { ctx.putImageData(img, 0, 0); save(); sfx.unpop(); }
});

// save / load (localStorage)
let saveTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem('fidle:drawing', canvas.toDataURL('image/png')); } catch {}
  }, 300);
}
function blank() { ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H); }
blank();
const saved = localStorage.getItem('fidle:drawing');
if (saved) {
  const img = new Image();
  img.onload = () => ctx.drawImage(img, 0, 0);
  img.src = saved;
} else {
  drawMandala();
}

// pointer → canvas coords (canvas uses object-fit: contain)
function toCanvas(e) {
  const r = canvas.getBoundingClientRect();
  const s = Math.min(r.width / W, r.height / H);
  const ox = (r.width - W * s) / 2, oy = (r.height - H * s) / 2;
  return [(e.clientX - r.left - ox) / s, (e.clientY - r.top - oy) / s];
}
function brush() {
  ctx.strokeStyle = ctx.fillStyle = tool === 'eraser' ? PAPER : color;
  ctx.lineWidth = tool === 'eraser' ? size * 2.5 : size;
  ctx.lineCap = ctx.lineJoin = 'round';
}
let drawing = false, last = null;
canvas.addEventListener('pointerdown', (e) => {
  const [x, y] = toCanvas(e);
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  pushUndo();
  if (tool === 'fill') { floodFill(x | 0, y | 0, color); save(); sfx.boop(); return; }
  drawing = true; last = [x, y];
  canvas.setPointerCapture(e.pointerId);
  brush(); ctx.beginPath(); ctx.arc(x, y, ctx.lineWidth / 2, 0, Math.PI * 2); ctx.fill();
});
canvas.addEventListener('pointermove', (e) => {
  if (!drawing) return;
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  brush(); ctx.beginPath(); ctx.moveTo(...last);
  for (const ev of evs.length ? evs : [e]) { last = toCanvas(ev); ctx.lineTo(...last); }
  ctx.stroke();
});
const endStroke = () => { if (drawing) { drawing = false; save(); } };
canvas.addEventListener('pointerup', endStroke);
canvas.addEventListener('pointercancel', endStroke);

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
$('#pageBtn').addEventListener('click', () => { pushUndo(); drawMandala(); setTool('fill'); save(); sfx.boop(); });
$('#clearBtn').addEventListener('click', () => { pushUndo(); blank(); setTool('pen'); save(); sfx.unpop(); });

/* ================= POP ================= */
const grid = $('#popGrid');
const HUES = [350, 22, 48, 135, 205, 268];
const bubbles = [];
let popTotal = store.get('popTotal', 0), sheets = store.get('sheets', 0);
HUES.forEach((h) => {
  for (let c = 0; c < 5; c++) {
    const b = document.createElement('button');
    b.className = 'bubble';
    b.style.setProperty('--c', `hsl(${h} 85% 70%)`);
    grid.append(b); bubbles.push(b);
  }
});
const paintPop = () => { $('#popCount').textContent = popTotal; $('#sheetCount').textContent = sheets; };
paintPop();

let dragPop = true, flipping = false;
function setBubble(b, toPopped) {
  if (flipping || b.classList.contains('popped') === toPopped) return;
  b.classList.toggle('popped', toPopped);
  if (toPopped) { popTotal++; sfx.pop(); } else sfx.unpop();
  paintPop(); store.set('popTotal', popTotal);
  if (bubbles.every((x) => x.classList.contains('popped'))) {
    flipping = true; sheets++; store.set('sheets', sheets); paintPop();
    grid.classList.add('flip');
    setTimeout(() => bubbles.forEach((x) => x.classList.remove('popped')), 220);
    setTimeout(() => { grid.classList.remove('flip'); flipping = false; }, 460);
  }
}
grid.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('.bubble');
  if (!b) return;
  dragPop = !b.classList.contains('popped');
  grid.setPointerCapture(e.pointerId);
  setBubble(b, dragPop);
});
grid.addEventListener('pointermove', (e) => {
  if (!grid.hasPointerCapture(e.pointerId)) return;
  const el = hostDoc().elementFromPoint(e.clientX, e.clientY);
  const b = el && el.closest && el.closest('.bubble');
  if (b) setBubble(b, dragPop);
});

/* ================= SPIN ================= */
const spinner = $('#spinner'), rotor = $('#rotor');
const SPIN_COLORS = ['#4d96ff', '#ff5d8f', '#6bcb77', '#ff9f1c', '#9b5de5', '#2d2a32', '#ffd93d'];
let spinColor = store.get('spinColor', 0);
const paintSpinColor = () => spinner.style.setProperty('--spin', SPIN_COLORS[spinColor % SPIN_COLORS.length]);
paintSpinColor();
$('#spinColor').addEventListener('click', () => { spinColor++; store.set('spinColor', spinColor); paintSpinColor(); sfx.tick(); });
$('#spinFlick').addEventListener('click', () => { spinVel += (spinVel >= 0 ? 1 : -1) * 900; sfx.click(); });

let spinAngle = 0, spinVel = 0, grab = null, best = store.get('best', 0);
const angleOf = (el, e) => {
  const r = el.getBoundingClientRect();
  return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI;
};
const wrap = (d) => ((d + 540) % 360) - 180;

spinner.addEventListener('pointerdown', (e) => {
  spinner.setPointerCapture(e.pointerId);
  grab = { a: angleOf(spinner, e), t: performance.now(), v: 0 };
  spinVel = 0;
});
spinner.addEventListener('pointermove', (e) => {
  if (!grab) return;
  const a = angleOf(spinner, e), now = performance.now();
  const da = wrap(a - grab.a), dt = (now - grab.t) / 1000;
  spinAngle += da;
  if (dt > 0) grab.v = grab.v * 0.5 + (da / dt) * 0.5;
  grab.a = a; grab.t = now;
});
const release = () => {
  if (!grab) return;
  if (performance.now() - grab.t < 90) spinVel = Math.max(-6000, Math.min(6000, grab.v));
  grab = null;
};
spinner.addEventListener('pointerup', release);
spinner.addEventListener('pointercancel', release);

const rpmEl = $('#rpm'), bestEl = $('#bestRpm');
bestEl.textContent = best;
let lastRpm = -1;
function spinTick(dt) {
  if (!grab && spinVel) {
    spinAngle += spinVel * dt;
    spinVel *= Math.pow(0.88, dt);                       // air drag
    spinVel -= Math.sign(spinVel) * Math.min(Math.abs(spinVel), 12 * dt); // bearing friction
  }
  rotor.setAttribute('transform', `rotate(${spinAngle % 360})`);
  const rpm = Math.round(Math.abs(grab ? grab.v : spinVel) / 6);
  if (rpm !== lastRpm) {
    lastRpm = rpm; rpmEl.textContent = rpm;
    if (rpm > best && !grab) { best = rpm; bestEl.textContent = best; store.set('best', best); }
  }
}

/* ================= CLICK ================= */
// big clicker
const clicker = $('#clicker');
let clicks = store.get('clicks', 0);
$('#clickCount').textContent = clicks;
clicker.addEventListener('pointerdown', () => {
  clicker.classList.add('down'); clicks++; store.set('clicks', clicks);
  $('#clickCount').textContent = clicks; sfx.click();
});
const up = () => { if (clicker.classList.contains('down')) { clicker.classList.remove('down'); sfx.tick(); } };
clicker.addEventListener('pointerup', up);
clicker.addEventListener('pointerleave', up);

// switches
['#ff5d8f', '#ff9f1c', '#ffd93d', '#6bcb77', '#4d96ff', '#9b5de5'].forEach((c) => {
  const s = document.createElement('label');
  s.className = 'switch'; s.style.setProperty('--c', c);
  s.innerHTML = '<input type="checkbox"><i></i>';
  s.querySelector('input').addEventListener('change', sfx.click);
  $('#switches').append(s);
});

// dial with detents
const dial = $('#dial'), knob = dial.querySelector('.dial-knob');
let dialAngle = 0, dialGrab = null, dialSteps = store.get('dial', 0);
$('#dialVal').textContent = dialSteps;
dial.addEventListener('pointerdown', (e) => { dial.setPointerCapture(e.pointerId); dialGrab = angleOf(dial, e); });
dial.addEventListener('pointermove', (e) => {
  if (dialGrab == null) return;
  const a = angleOf(dial, e);
  dialAngle += wrap(a - dialGrab); dialGrab = a;
  const steps = Math.round(dialAngle / 20);
  knob.style.transform = `rotate(${steps * 20}deg)`;
  if (steps !== dialSteps) { dialSteps = steps; $('#dialVal').textContent = steps; store.set('dial', steps); sfx.tick(); }
});
const dialUp = () => { dialGrab = null; };
dial.addEventListener('pointerup', dialUp);
dial.addEventListener('pointercancel', dialUp);
dialAngle = dialSteps * 20; knob.style.transform = `rotate(${dialAngle}deg)`;

// squishy blob
const blob = $('#blob');
blob.addEventListener('pointerdown', (e) => {
  blob.setPointerCapture(e.pointerId);
  blob.classList.remove('wobble'); blob.classList.add('squish'); sfx.unpop();
});
const unsquish = () => {
  if (!blob.classList.contains('squish')) return;
  blob.classList.remove('squish'); void blob.offsetWidth; blob.classList.add('wobble'); sfx.boop();
};
blob.addEventListener('pointerup', unsquish);
blob.addEventListener('pointercancel', unsquish);

// slider
let lastSlide = +$('#slider').value;
$('#slider').addEventListener('input', (e) => { if (+e.target.value !== lastSlide) { lastSlide = +e.target.value; sfx.tick(); } });

/* ================= animation loop ================= */
// runs on whichever window currently holds the app (a hidden tab pauses its own loop)
let loopToken = 0;
function startLoop() {
  const token = ++loopToken, w = hostWin();
  let prev = performance.now();
  const frame = (now) => {
    if (token !== loopToken) return;
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    spinTick(dt);
    w.requestAnimationFrame(frame);
  };
  w.requestAnimationFrame(frame);
}
startLoop();

/* ================= pop out ================= */
const away = $('#away');
function moveApp(targetDoc) {
  const snap = ctx.getImageData(0, 0, W, H); // keep the drawing safe while the canvas moves
  targetDoc.body.append(app);
  ctx.putImageData(snap, 0, 0);
}
async function popOut() {
  if (pipWin) { pipWin.close(); return; }
  if (!('documentPictureInPicture' in window)) {
    // fallback: a small regular popup window (not always-on-top)
    window.open(location.href.split('#')[0] + '#mini', 'fidle-mini', 'popup,width=360,height=600');
    return;
  }
  const w = await documentPictureInPicture.requestWindow({ width: 360, height: 600 });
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
  pipWin = w;
  moveApp(w.document);
  away.hidden = false;
  startLoop();
  w.addEventListener('pagehide', () => {
    pipWin = null;
    moveApp(document);
    document.body.insertBefore(app, away);
    away.hidden = true;
    startLoop();
  });
}
$('#popBtn').addEventListener('click', popOut);
$('#bringBack').addEventListener('click', () => pipWin && pipWin.close());
