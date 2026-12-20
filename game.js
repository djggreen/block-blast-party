(function () {
  'use strict';
  const L = window.Logic, N = L.N;
  const $ = id => document.getElementById(id);
  const canvas = $('c'), ctx = canvas.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const KEY = 'block-blast-party';

  // [base, top, sides, bottom]
  const COLORS = [null,
    ['#e5484d', '#ff8a84', '#cf3a40', '#a3262c'],
    ['#f2842c', '#ffb676', '#db711c', '#ab5110'],
    ['#f5c02e', '#ffe487', '#dfa91c', '#b0800c'],
    ['#46b84e', '#8be28a', '#37a03f', '#257a2d'],
    ['#38b9dd', '#8fe4f7', '#28a1c5', '#187a98'],
    ['#4373ea', '#8eb0ff', '#335fd0', '#2146a3'],
    ['#9a5be0', '#c99cff', '#8447c9', '#62309c']];
  const GREY = ['#7b84a8', '#9aa3c4', '#6c7598', '#545c7d'];

  // ---------- state ----------
  let board, tray, score, combo, misses, over;
  let best = 0, sound = true, beatBest = false, startBest = 0;

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({ board, tray, score, combo, misses, over, best, sound, startBest, beatBest })); } catch (e) { /* storage unavailable */ }
  }
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (!s) return false;
      best = s.best || 0; sound = s.sound !== false;
      const ok = Array.isArray(s.board) && s.board.length === N * N && Array.isArray(s.tray) && s.tray.length === 3 &&
        s.tray.every(p => p === null || (L.SHAPES[p.id] && COLORS[p.color]));
      if (!ok) return false;
      ({ board, tray, score, combo, misses, over } = s);
      startBest = s.startBest || 0; beatBest = !!s.beatBest;
      return true;
    } catch (e) { return false; }
  }

  function newTray() {
    const colors = [1, 2, 3, 4, 5, 6, 7].sort(() => Math.random() - 0.5);
    tray = L.deal(board).map((id, i) => ({ id, color: colors[i] }));
    trayIn = now();
  }
  function newGame() {
    clearTimeout(overTimer);
    board = L.emptyBoard();
    score = 0; shown = 0; combo = 0; misses = 0; over = false; overAt = 0;
    startBest = best; beatBest = false;
    drag = null; back = null; fx = []; parts = []; texts = [];
    newTray(); save(); hud(); wake();
    $('over').hidden = true;
  }

  // ---------- sound ----------
  let ac = null;
  function unlock() {
    if (!sound) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state !== 'running') ac.resume();
    } catch (e) { ac = null; }
  }
  function tone(freq, at, len, type, vol, slide) {
    if (!sound || !ac || ac.state !== 'running') return;
    const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(ac.destination);
    o.start(t); o.stop(t + len + 0.02);
  }
  const sfx = {
    pick: () => tone(420, 0, 0.07, 'sine', 0.12, 560),
    drop: () => { tone(190, 0, 0.1, 'triangle', 0.3, 110); tone(700, 0, 0.04, 'sine', 0.06); },
    nope: () => tone(220, 0, 0.12, 'sine', 0.12, 150),
    clear: (lines, c) => {
      const root = 440 * Math.pow(2, Math.min(c - 1, 12) / 12);
      [1, 1.25, 1.5, 2, 2.5, 3].slice(0, 2 + Math.min(lines, 4)).forEach((m, i) => tone(root * m, i * 0.06, 0.28, 'triangle', 0.2));
    },
    over: () => [392, 330, 262, 196].forEach((f, i) => tone(f, i * 0.16, 0.3, 'triangle', 0.2)),
    best: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3 + i * 0.09, 0.25, 'triangle', 0.2))
  };

  // ---------- layout ----------
  let W = 0, H = 0, cell = 40, bx = 0, by = 0, trayY = 0, trayH = 0, mini = 20;
  function resize() {
    const r = $('stage').getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 3);
    W = r.width; H = r.height;
    canvas.width = Math.round(W * d); canvas.height = Math.round(H * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    cell = Math.max(8, Math.floor(Math.min((W - 28) / N, (H - 34) / (N + 2.9))));
    mini = cell * 0.52;
    const size = cell * N;
    trayH = cell * 2.9;
    const spare = Math.max(0, H - size - trayH - 16);
    bx = (W - size) / 2; by = 8 + spare * 0.35;
    trayY = by + size + 8 + spare * 0.3;
    wake();
  }
  const slotX = i => W / 2 + (i - 1) * Math.min(W / 3, cell * 2.9);

  // ---------- effects ----------
  let shown = 0, fx = [], parts = [], texts = [], trayIn = 0, overAt = 0, overTimer = 0, shakeAt = 0, shakeBy = 0;
  let drag = null, back = null, running = false, last = 0;
  const now = () => performance.now();
  const ease = t => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

  function say(text, y, size, color, delay) {
    texts.push({ text, x: W / 2, y, size, color, t: now() + (delay || 0) });
  }
  function hud() {
    $('score').textContent = Math.round(shown);
    $('bestNum').textContent = best;
    $('combo').textContent = combo > 1 ? 'Combo x' + combo : '';
    $('sound').textContent = 'Sound: ' + (sound ? 'On' : 'Off');
  }

  // ---------- moves ----------
  function target() {
    if (!drag) return null;
    const s = L.SHAPES[tray[drag.i].id];
    const fx0 = (drag.px - s.w * cell / 2 - bx) / cell, fy0 = (drag.py - s.h * cell / 2 - by) / cell;
    let hit = null, dist = 0.8;
    for (let r = Math.floor(fy0); r <= Math.floor(fy0) + 1; r++)
      for (let c = Math.floor(fx0); c <= Math.floor(fx0) + 1; c++) {
        const d = Math.hypot(r - fy0, c - fx0);
        if (d < dist && L.fits(board, s, r, c)) { dist = d; hit = { r, c }; }
      }
    return hit;
  }

  function commit(i, r, c) {
    const p = tray[i], s = L.SHAPES[p.id], t = now();
    const res = L.place(board, s, r, c, p.color);
    const midY = by + (r + s.h / 2) * cell;
    board = res.board; tray[i] = null;
    score += s.cells.length;
    ({ combo, misses } = L.nextCombo(combo, misses, res.lines));
    if (res.lines) {
      const gain = L.linePoints(res.lines, combo);
      score += gain;
      for (const k of res.cleared) {
        const kr = Math.floor(k / N), kc = k % N;
        const delay = Math.hypot(kr - r, kc - c) * 28;
        fx.push({ k, color: p.color, t: t + delay });
        if (!calm) for (let n = 0; n < 3; n++) parts.push({
          x: bx + (kc + 0.5) * cell, y: by + (kr + 0.5) * cell, vx: (Math.random() - 0.5) * 330, vy: -Math.random() * 260 - 40,
          s: cell * (0.1 + Math.random() * 0.14), color: p.color, t: t + delay
        });
      }
      const y = Math.min(by + cell * 6.5, Math.max(by + cell * 2, midY));
      const word = ['', '', 'Good!', 'Great!', 'Excellent!', 'Amazing!'][Math.min(res.lines, 5)];
      if (word) say(word, y - cell * 0.9, cell * 1.05, '#ffffff');
      if (combo > 1) say('Combo x' + combo, y, cell * 0.8, '#ffd45e');
      say('+' + gain, y + cell * 0.8, cell * 0.7, '#ffffff');
      if (res.lines > 1 || combo > 2) { shakeAt = t; shakeBy = Math.min(8, 2 + res.lines * 1.5); }
      sfx.clear(res.lines, combo);
      if (board.every(v => !v)) { score += 300; say('All clear! +300', by + cell * 4, cell * 0.95, '#8dffb0', 500); }
    } else sfx.drop();
    if (score > best) {
      best = score;
      if (startBest > 0 && !beatBest) { beatBest = true; say('New best!', by + cell * 1.2, cell * 0.95, '#ffd45e', 350); sfx.best(); }
    }
    if (tray.every(q => !q)) newTray();
    if (!tray.some(q => q && L.canFit(board, L.SHAPES[q.id]))) {
      over = true; overAt = t + 500;
      overTimer = setTimeout(showOver, 1900);
      sfx.over();
    }
    save(); hud(); wake();
  }
  function showOver() {
    $('overTitle').textContent = score > startBest && startBest > 0 ? 'New best score!' : 'No more room!';
    $('overScore').textContent = score; $('overBest').textContent = best;
    $('settings').hidden = true; $('over').hidden = false;
  }

  // ---------- input ----------
  function follow(e) {
    const r = canvas.getBoundingClientRect(), s = L.SHAPES[tray[drag.i].id];
    drag.px = e.clientX - r.left;
    // Float the piece above the finger so it stays visible.
    drag.py = e.clientY - r.top - (e.pointerType === 'mouse' ? 0 : cell * 1.4 + s.h * cell / 2);
  }
  canvas.addEventListener('pointerdown', e => {
    unlock();
    if (over || drag || (e.pointerType === 'mouse' && e.button)) return;
    const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (y < trayY - 4) return;
    const i = [0, 1, 2].reduce((a, b) => Math.abs(slotX(b) - x) < Math.abs(slotX(a) - x) ? b : a);
    if (!tray[i]) return;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ }
    back = null;
    drag = { i, id: e.pointerId, t: now(), x: slotX(i), y: trayY + trayH / 2 };
    follow(e); sfx.pick(); wake();
  });
  canvas.addEventListener('pointermove', e => {
    if (drag && e.pointerId === drag.id) { follow(e); wake(); }
  });
  function drop(e, cancelled) {
    if (!drag || e.pointerId !== drag.id) return;
    if (!cancelled) follow(e);
    const i = drag.i, hit = cancelled ? null : target();
    if (hit) { drag = null; commit(i, hit.r, hit.c); }
    else { back = { i, x: drag.px, y: drag.py, t: now() }; drag = null; sfx.nope(); wake(); }
  }
  canvas.addEventListener('pointerup', e => drop(e, false));
  canvas.addEventListener('pointercancel', e => drop(e, true));
  document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
  document.addEventListener('gesturestart', e => e.preventDefault());
  document.addEventListener('dblclick', e => e.preventDefault());
  document.addEventListener('contextmenu', e => e.preventDefault());

  $('gear').onclick = () => { unlock(); if (!over) $('settings').hidden = false; };
  $('close').onclick = () => { $('settings').hidden = true; };
  $('sound').onclick = () => { sound = !sound; unlock(); hud(); save(); sfx.pick(); };
  $('restart').onclick = () => { $('settings').hidden = true; newGame(); };
  $('again').onclick = () => { unlock(); newGame(); };

  // ---------- drawing ----------
  function poly(color, pts) {
    ctx.fillStyle = color; ctx.beginPath();
    for (let i = 0; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.fill();
  }
  function block(x, y, s, col) {
    const b = s * 0.15, g = s * 0.02;
    x += g; y += g; s -= g * 2;
    ctx.fillStyle = col[0]; ctx.fillRect(x, y, s, s);
    poly(col[1], [x, y, x + s, y, x + s - b, y + b, x + b, y + b]);
    poly(col[2], [x, y, x + b, y + b, x + b, y + s - b, x, y + s]);
    poly(col[2], [x + s, y, x + s, y + s, x + s - b, y + s - b, x + s - b, y + b]);
    poly(col[3], [x, y + s, x + b, y + s - b, x + s - b, y + s - b, x + s, y + s]);
  }
  function piece(p, cx, cy, size, col) {
    const s = L.SHAPES[p.id];
    for (const [r, c] of s.cells) block(cx + (c - s.w / 2) * size, cy + (r - s.h / 2) * size, size, col || COLORS[p.color]);
  }

  function draw(t, dt) {
    let busy = false;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    const sh = (t - shakeAt) / 280;
    if (!calm && shakeAt && sh < 1) { ctx.translate(Math.sin(t / 14) * shakeBy * (1 - sh), Math.cos(t / 17) * shakeBy * (1 - sh)); busy = true; }

    // board
    const size = cell * N;
    ctx.fillStyle = '#17204c'; ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(bx - 5, by - 5, size + 10, size + 10, 8); else ctx.rect(bx - 5, by - 5, size + 10, size + 10);
    ctx.fill();
    ctx.fillStyle = '#222d63';
    for (let k = 0; k < N * N; k++) ctx.fillRect(bx + (k % N) * cell + 1, by + Math.floor(k / N) * cell + 1, cell - 2, cell - 2);

    // what the dragged piece would do
    const hit = target();
    let glow = null, res = null;
    if (hit) {
      const p = tray[drag.i];
      res = L.place(board, L.SHAPES[p.id], hit.r, hit.c, p.color);
      glow = new Set(res.cleared);
    }
    for (let k = 0; k < N * N; k++) {
      if (!board[k]) continue;
      let col = COLORS[board[k]];
      if (glow && glow.has(k)) col = COLORS[tray[drag.i].color];
      if (over && t > overAt + (N - 1 - Math.floor(k / N)) * 90) col = GREY;
      block(bx + (k % N) * cell, by + Math.floor(k / N) * cell, cell, col);
    }
    if (glow && glow.size) {
      ctx.fillStyle = 'rgba(255,255,255,.22)';
      glow.forEach(k => { if (board[k]) ctx.fillRect(bx + (k % N) * cell, by + Math.floor(k / N) * cell, cell, cell); });
    }
    if (hit) {
      const p = tray[drag.i];
      ctx.globalAlpha = 0.5;
      for (const [r, c] of L.SHAPES[p.id].cells) block(bx + (hit.c + c) * cell, by + (hit.r + r) * cell, cell, COLORS[p.color]);
      ctx.globalAlpha = 1;
    }
    if (over && t < overAt + 900) busy = true;

    // clearing cells
    fx = fx.filter(f => t < f.t + 260);
    for (const f of fx) {
      const q = Math.max(0, (t - f.t) / 260), s = cell * (1 - q * q);
      const x = bx + (f.k % N + 0.5) * cell, y = by + (Math.floor(f.k / N) + 0.5) * cell;
      block(x - s / 2, y - s / 2, s, COLORS[f.color]);
      ctx.fillStyle = 'rgba(255,255,255,' + (0.65 * (1 - q)) + ')'; ctx.fillRect(x - s / 2, y - s / 2, s, s);
    }
    ctx.restore();

    // tray
    const grow = ease((t - trayIn) / 260);
    if (grow < 1) busy = true;
    for (let i = 0; i < 3; i++) {
      const p = tray[i];
      if (!p || (drag && drag.i === i)) continue;
      let x = slotX(i), y = trayY + trayH / 2, s = mini * grow;
      if (back && back.i === i) {
        const q = ease((t - back.t) / 180);
        x = back.x + (x - back.x) * q; y = back.y + (y - back.y) * q; s = cell + (mini - cell) * q;
        if (q >= 1) back = null; else busy = true;
      }
      const stuck = !L.canFit(board, L.SHAPES[p.id]);
      ctx.globalAlpha = stuck ? 0.45 : 1;
      piece(p, x, y, s, stuck ? GREY : null);
      ctx.globalAlpha = 1;
    }
    if (drag) {
      const q = ease((t - drag.t) / 110);
      if (q < 1) busy = true;
      piece(tray[drag.i], drag.x + (drag.px - drag.x) * q, drag.y + (drag.py - drag.y) * q, mini + (cell * 0.97 - mini) * q);
    }

    // particles and words
    parts = parts.filter(p => t < p.t + 700);
    for (const p of parts) {
      if (t < p.t) continue;
      p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      ctx.globalAlpha = 1 - (t - p.t) / 700;
      ctx.fillStyle = COLORS[p.color][0]; ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
    }
    texts = texts.filter(w => t < w.t + 1100);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    for (const w of texts) {
      if (t < w.t) continue;
      const q = (t - w.t) / 1100, z = ease(q * 6);
      ctx.globalAlpha = q > 0.7 ? (1 - q) / 0.3 : 1;
      ctx.font = '800 ' + w.size * (0.5 + 0.5 * z) + 'px ui-rounded, "SF Pro Rounded", -apple-system, "Segoe UI", sans-serif';
      ctx.lineWidth = w.size * 0.2; ctx.strokeStyle = '#1b2660';
      ctx.strokeText(w.text, w.x, w.y - q * cell * 0.4);
      ctx.fillStyle = w.color; ctx.fillText(w.text, w.x, w.y - q * cell * 0.4);
    }
    ctx.globalAlpha = 1;

    if (shown !== score) {
      const step = Math.max(1, (score - shown) * Math.min(1, dt * 9));
      shown = Math.min(score, shown + step);
      $('score').textContent = Math.round(shown);
      busy = true;
    }
    return busy || fx.length || parts.length || texts.length;
  }

  // Only runs while something is moving, to save battery.
  function frame(t) {
    const dt = Math.min(0.05, Math.max(0, (t - last) / 1000)); last = t;
    if (draw(now(), dt)) requestAnimationFrame(frame); else running = false;
  }
  function wake() {
    if (running || !board) return;
    running = true; last = now(); requestAnimationFrame(frame);
  }

  // ---------- start ----------
  if (load()) { shown = score; hud(); if (over) showOver(); } else newGame();
  resize(); hud();
  new ResizeObserver(resize).observe($('stage'));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { running = false; wake(); } });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
