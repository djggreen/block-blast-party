(function () {
  'use strict';
  const L = window.Logic, V = window.Levels, N = L.N;
  const $ = id => document.getElementById(id);
  const canvas = $('c'), ctx = canvas.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const KEY = 'block-blast-party', META = KEY + '-meta';
  const SLOT = { classic: KEY, daily: KEY + '-daily', adventure: KEY + '-adventure' };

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
  const PAINT = {
    r: COLORS[1], o: COLORS[2], y: COLORS[3], g: COLORS[4], c: COLORS[5], b: COLORS[6], p: COLORS[7],
    w: ['#eef2ff', '#ffffff', '#d3daf0', '#aeb8d8'], k: ['#222736', '#3d4459', '#1a1e2b', '#10131c'], n: ['#8a5a33', '#b5814f', '#774b28', '#55341a']
  };
  // Gems: star, diamond, heart, drawn in a 24 x 24 box.
  const GEMS = [
    { name: 'stars', d: 'M12 1.500l3.200 6.800 7.300.9-5.400 5.100 1.400 7.300L12 18l-6.500 3.600 1.400-7.300L1.500 9.200l7.300-.9z', fill: '#ffe14d', edge: '#8a5a00' },
    { name: 'diamonds', d: 'M6 3h12l4.500 6.500L12 22 1.500 9.500z', fill: '#7ff0ff', edge: '#0b5568' },
    { name: 'hearts', d: 'M12 21.500C4 15.500 1.500 12 1.500 8A5.500 5.500 0 0112 5.500 5.500 5.500 0 0122.500 8c0 4-2.500 7.500-10.500 13.500z', fill: '#ff86b8', edge: '#8c1048' }
  ];
  GEMS.forEach(g => { g.path = new Path2D(g.d); });

  // ---------- state ----------
  // meta holds everything that outlives one game. adv = levels beaten, days = {date: 2 on the day, 1 caught up later}.
  // advWeek = the Monday (YYYY-MM-DD) that the current Adventure levels belong to.
  let meta = { best: 0, sound: true, adv: 0, advWeek: '', days: {} };
  let mode = 'classic', tag = null;   // tag = date (daily) or level index (adventure)
  let board = null, tray = [], score = 0, combo = 0, misses = 0, over = false, won = false;
  let left = null, target = 0, deals = 0, beatBest = false, startBest = 0;

  const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const write = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } };
  const saveMeta = () => write(META, meta);
  function save() {
    write(SLOT[mode], mode !== 'classic' && over ? null
      : { board, tray, score, combo, misses, over, left, target, deals, tag, startBest, beatBest, week: meta.advWeek });
  }
  function loadMeta() {
    const m = read(META), old = read(KEY);
    if (m) meta = Object.assign(meta, m);
    else if (old) { meta.best = old.best || 0; meta.sound = old.sound !== false; } // from the first version
    if (!meta.days || typeof meta.days !== 'object') meta.days = {};
    saveMeta();
  }
  function saved(m, wantTag) {
    const s = read(SLOT[m]);
    const ok = s && Array.isArray(s.board) && s.board.length === N * N && Array.isArray(s.tray) && s.tray.length === 3 &&
      s.tray.every(p => p === null || (L.SHAPES[p.id] && COLORS[p.color])) && (m === 'classic' || s.tag === wantTag) && (m !== 'adventure' || s.week === meta.advWeek);
    return ok ? s : null;
  }

  const pad = n => String(n).padStart(2, '0');
  const dateKey = (y, m, d) => y + '-' + pad(m + 1) + '-' + pad(d);
  const today = () => { const d = new Date(); return dateKey(d.getFullYear(), d.getMonth(), d.getDate()); };
  const niceDate = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
  function streak() {
    const d = new Date(); let n = 0;
    d.setHours(12, 0, 0, 0);
    if (meta.days[today()] !== 2) d.setDate(d.getDate() - 1);
    while (meta.days[dateKey(d.getFullYear(), d.getMonth(), d.getDate())] === 2) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }

  // Adventure starts over with new levels at midnight every Monday.
  function weekOf() {
    const d = new Date();
    d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7);
    return dateKey(d.getFullYear(), d.getMonth(), d.getDate());
  }
  const resetNote = () => { const n = 7 - (new Date().getDay() + 6) % 7; return n === 1 ? 'New levels tomorrow' : 'New levels in ' + n + ' days'; };
  function rollWeek() {
    const w = weekOf();
    if (meta.advWeek === w) return false;
    meta.advWeek = w; meta.adv = 0; saveMeta(); write(SLOT.adventure, null);
    return true;
  }
  const chapterOf = i => V.chapter(i, meta.advWeek);

  function newTray() {
    // Daily deals are seeded so everyone gets the same luck for the same moves.
    const rand = mode === 'daily' ? V.rng(tag + ':' + deals) : Math.random;
    deals++;
    const colors = V.shuffle([1, 2, 3, 4, 5, 6, 7], rand);
    tray = L.deal(board, rand).map((id, i) => ({ id, color: colors[i] }));
    if (left) V.addGems(tray, left, board, rand);
    trayIn = now();
  }
  const cellValues = p => L.SHAPES[p.id].cells.map((_, i) => p.color + 8 * ((p.gems && p.gems[i]) || 0));

  function resetEffects() {
    clearTimeout(overTimer);
    drag = null; back = null; fx = []; parts = []; texts = []; flies = []; shakeAt = 0; overAt = 0;
  }
  function start(m, t, fresh) {
    resetEffects();
    mode = m; tag = t;
    const s = fresh ? null : saved(m, t);
    if (s) {
      ({ board, tray, score, combo, misses, over } = s);
      left = s.left || null; target = s.target || 0; deals = s.deals || 0;
      startBest = s.startBest || 0; beatBest = !!s.beatBest;
    } else {
      const lv = m === 'daily' ? V.daily(t) : m === 'adventure' ? V.adventure(t, meta.advWeek) : { board: L.emptyBoard(), gems: null, target: 0 };
      board = lv.board.slice(); left = lv.gems; target = lv.target;
      score = 0; combo = 0; misses = 0; over = false; deals = 0;
      startBest = meta.best; beatBest = false;
      newTray();
    }
    won = false; shown = score;
    save(); show('game'); hud(); resize();
    if (over) showOver();
  }

  // ---------- sound ----------
  let ac = null, out = null;
  // 'playback' lets an iPhone play sound with the silent switch on; 'auto' is the normal behavior.
  function session(type) {
    try { if (navigator.audioSession) navigator.audioSession.type = type; } catch (e) { /* older iOS */ }
  }
  function unlock() {
    if (!meta.sound) return;
    try {
      session('playback');
      if (!ac || ac.state === 'closed') {
        ac = new (window.AudioContext || window.webkitAudioContext)();
        out = ac.createGain(); out.gain.value = 2.2;
        const limit = ac.createDynamicsCompressor(); // keeps stacked notes from crackling
        out.connect(limit); limit.connect(ac.destination);
      }
      // iOS can also report 'interrupted' after a call or app switch.
      if (ac.state !== 'running') { const p = ac.resume(); if (p) p.catch(() => {}); }
    } catch (e) { ac = null; }
  }
  function hush() { if (ac && ac.state === 'running') ac.suspend().catch(() => {}); }
  // iPhones only allow sound to start when a touch ends, not when it begins.
  ['touchend', 'pointerup', 'click'].forEach(n => document.addEventListener(n, unlock, true));

  // Notes made while the sound is still waking up play as soon as it does.
  function tone(freq, at, len, type, vol, slide) {
    if (!meta.sound || !ac) return;
    const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + len + 0.02);
  }
  const sfx = {
    pick: () => tone(420, 0, 0.07, 'sine', 0.12, 560),
    drop: () => { tone(440, 0, 0.1, 'triangle', 0.3, 260); tone(900, 0, 0.04, 'sine', 0.1); },
    nope: () => tone(360, 0, 0.14, 'triangle', 0.16, 250),
    clear: (lines, c) => {
      const root = 440 * Math.pow(2, Math.min(c - 1, 12) / 12);
      [1, 1.25, 1.5, 2, 2.5, 3].slice(0, 2 + Math.min(lines, 4)).forEach((m, i) => tone(root * m, i * 0.06, 0.28, 'triangle', 0.2));
    },
    gem: () => [1319, 1760].forEach((f, i) => tone(f, 0.25 + i * 0.07, 0.15, 'sine', 0.1)),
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
  let shown = 0, fx = [], parts = [], texts = [], flies = [], trayIn = 0, overAt = 0, overTimer = 0, shakeAt = 0, shakeBy = 0;
  let drag = null, back = null, running = false, last = 0;
  const now = () => performance.now();
  const ease = t => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

  function say(text, y, size, color, delay) {
    texts.push({ text, x: W / 2, y, size, color, t: now() + (delay || 0) });
  }
  const gemSvg = g => '<svg viewBox="-1 -1 26 26" width="30" height="30" role="img" aria-label="' + GEMS[g].name + ' left"><path d="' + GEMS[g].d + '" fill="' + GEMS[g].fill + '" stroke="' + GEMS[g].edge + '" stroke-width="2"/></svg>';
  function hud() {
    const classic = mode === 'classic';
    $('score').textContent = Math.round(shown);
    $('crown').style.display = classic ? '' : 'none';
    $('label').textContent = classic ? meta.best : mode === 'daily' ? niceDate(tag) : 'Level ' + (tag + 1);
    $('combo').textContent = combo > 1 ? 'Combo x' + combo : '';
    $('sound').textContent = 'Sound: ' + (meta.sound ? 'On' : 'Off');
    $('restart').textContent = classic ? 'New game' : 'Start over';
    $('app').classList.toggle('goal', !classic);
    $('goals').hidden = classic;
    if (left) {
      const all = (mode === 'daily' ? V.daily(tag) : V.adventure(tag, meta.advWeek)).gems;
      $('goals').innerHTML = left.map((n, g) => all[g] ? '<span class="' + (n ? '' : 'done') + '">' + gemSvg(g) + (n || '&#10003;') + '</span>' : '').join('');
    } else if (target) {
      $('goals').innerHTML = '<div id="track"><i style="width:' + Math.min(100, score / target * 100) + '%"></i></div><span>' + target + '</span>';
    }
  }

  // ---------- moves ----------
  function aim() {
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
    const res = L.place(board, s, r, c, cellValues(p));
    const midY = by + (r + s.h / 2) * cell;
    board = res.board; tray[i] = null;
    score += s.cells.length;
    ({ combo, misses } = L.nextCombo(combo, misses, res.lines));
    if (res.lines) {
      const gain = L.linePoints(res.lines, combo);
      let got = 0;
      score += gain;
      for (const k of res.cleared) {
        const kr = Math.floor(k / N), kc = k % N, gem = res.full[k] >> 3;
        const delay = Math.hypot(kr - r, kc - c) * 28;
        fx.push({ k, color: p.color, t: t + delay });
        if (gem && left) {
          left[gem - 1] = Math.max(0, left[gem - 1] - 1); got++;
          flies.push({ g: gem - 1, x: bx + (kc + 0.5) * cell, y: by + (kr + 0.5) * cell, t: t + delay });
        }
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
      if (got) sfx.gem();
      if (board.every(v => !v)) { score += 300; say('All clear! +300', by + cell * 4, cell * 0.95, '#8dffb0', 500); }
    } else sfx.drop();

    if (mode === 'classic' && score > meta.best) {
      meta.best = score; saveMeta();
      if (startBest > 0 && !beatBest) { beatBest = true; say('New best!', by + cell * 1.2, cell * 0.95, '#ffd45e', 350); sfx.best(); }
    }
    if (mode !== 'classic' && (left ? left.every(n => !n) : score >= target)) {
      won = true; over = true;
      if (mode === 'adventure') { if (!rollWeek()) meta.adv = Math.max(meta.adv, tag + 1); } // a win from last week's levels doesn't count
      else meta.days[tag] = Math.max(meta.days[tag] || 0, tag === today() ? 2 : 1);
      saveMeta(); sfx.best();
      overTimer = setTimeout(showOver, 1300);
    } else {
      if (tray.every(q => !q)) newTray();
      if (!tray.some(q => q && L.canFit(board, L.SHAPES[q.id]))) {
        over = true; overAt = t + 500;
        overTimer = setTimeout(showOver, 1900);
        sfx.over();
      }
    }
    save(); hud(); wake();
  }

  function showOver() {
    const last = mode === 'adventure' && tag === V.COUNT - 1;
    $('overTitle').textContent = won ? (mode === 'daily' ? 'Daily complete!' : (tag + 1) % V.PER === 0 ? 'Picture complete!' : 'Level ' + (tag + 1) + ' complete!')
      : mode === 'classic' && startBest > 0 && score > startBest ? 'New best score!' : 'No more room!';
    $('overScore').textContent = score;
    const n = streak();
    $('overNote').textContent = mode === 'classic' ? 'Best ' + meta.best
      : mode === 'daily' ? (won ? (n ? 'Streak: ' + n + (n === 1 ? ' day' : ' days') : niceDate(tag)) : 'Give it another go')
        : won ? (tag + 1) % V.PER + (((tag + 1) % V.PER) ? ' of ' + V.PER + ' pieces found' : '') : 'Give it another go';
    if (won && mode === 'adventure' && (tag + 1) % V.PER === 0) $('overNote').textContent = 'All ' + V.PER + ' pieces found';
    $('again').textContent = !won ? (mode === 'classic' ? 'Play again' : 'Try again')
      : mode === 'daily' ? 'See calendar' : last || (tag + 1) % V.PER === 0 ? 'See picture' : 'Next level';
    $('settings').hidden = true; $('over').hidden = false;
  }

  // ---------- screens ----------
  let page = 0;
  function show(name) {
    ['home', 'daily', 'map'].forEach(s => { $(s).hidden = s !== name; });
    $('over').hidden = true; $('settings').hidden = true;
    $('app').style.visibility = name === 'game' ? '' : 'hidden';
    const bg = name === 'map' ? chapterOf(page).bg
      : name === 'daily' || (name === 'game' && mode === 'daily') ? '#6a44b0'
        : name === 'game' && mode === 'adventure' ? chapterOf(Math.floor(tag / V.PER)).bg : '#4159b5';
    document.documentElement.style.setProperty('--bg', bg);
    document.querySelector('meta[name=theme-color]').content = bg;
  }
  function goHome() {
    rollWeek(); resetEffects(); show('home');
    const c = saved('classic');
    $('goClassic').lastChild.textContent = c && !c.over && c.score ? 'Continue at ' + c.score : 'Best ' + meta.best;
    const n = streak();
    $('goDaily').lastChild.textContent = meta.days[today()] ? 'Done for today. Streak: ' + n : n ? 'Keep your ' + n + '-day streak' : niceDate(today());
    $('goAdventure').lastChild.textContent = (meta.adv >= V.COUNT ? 'All ' + V.COUNT + ' done' : 'Level ' + (meta.adv + 1)) + '. ' + resetNote();
  }
  function goDaily() {
    resetEffects(); show('daily');
    const d = new Date(), y = d.getFullYear(), m = d.getMonth(), t = today(), n = streak();
    $('month').textContent = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    $('streak').textContent = 'Streak: ' + n + (n === 1 ? ' day' : ' days');
    const box = $('days'); box.textContent = '';
    'SMTWTFS'.split('').forEach(ch => { const b = document.createElement('b'); b.textContent = ch; box.append(b); });
    const skip = new Date(y, m, 1).getDay(), count = new Date(y, m + 1, 0).getDate();
    for (let i = 1; i <= count; i++) {
      const b = document.createElement('button'), k = dateKey(y, m, i);
      b.textContent = meta.days[k] ? '★' : i;
      b.setAttribute('aria-label', niceDate(k) + (meta.days[k] ? ', complete' : ''));
      if (i === 1) b.style.gridColumnStart = skip + 1;
      if (meta.days[k]) b.classList.add('won');
      if (k === t) b.classList.add('today');
      b.disabled = k > t;
      b.onclick = () => { unlock(); start('daily', k); };
      box.append(b);
    }
    $('playDaily').textContent = meta.days[t] ? 'Play today again' : saved('daily', t) ? 'Continue today' : 'Play today';
  }
  function goMap(p) {
    rollWeek();
    const next = Math.min(meta.adv, V.COUNT - 1);
    page = p === undefined ? Math.floor(next / V.PER) : p;
    resetEffects(); show('map');
    const ch = chapterOf(page), found = Math.max(0, Math.min(V.PER, meta.adv - page * V.PER));
    $('chapter').textContent = ch.name;
    $('progress').textContent = found === V.PER ? 'Picture complete!' : found + ' of ' + V.PER + ' pieces found';
    $('page').textContent = (page + 1) + ' of ' + V.COUNT / V.PER;
    $('prev').disabled = page === 0; $('next').disabled = page === V.COUNT / V.PER - 1;
    $('resets').textContent = resetNote() + ' (every Monday)';
    const a = $('art'), g = a.getContext('2d'), u = 48;
    a.width = 16 * u; a.height = 12 * u;
    g.fillStyle = ch.sky; g.fillRect(0, 0, a.width, a.height);
    ch.art.forEach((row, r) => [...row].forEach((k, c) => { if (PAINT[k]) block(c * u, r * u, u, PAINT[k], g); }));
    const box = $('levels'); box.textContent = '';
    for (let i = 0; i < V.PER; i++) {
      const b = document.createElement('button'), n = page * V.PER + i;
      b.textContent = n + 1;
      b.setAttribute('aria-label', 'Level ' + (n + 1) + (n < meta.adv ? ', complete' : n > meta.adv ? ', locked' : ''));
      b.className = n < meta.adv ? 'won' : n === meta.adv ? 'now' : '';
      b.style.gridColumn = 'span ' + (i >= 4 && i < 7 ? 4 : 3); // rows of 4, 3 and 4 pieces
      b.disabled = n > meta.adv;
      b.onclick = () => { unlock(); start('adventure', n); };
      box.append(b);
    }
    $('playLevel').hidden = meta.adv >= V.COUNT;
    $('playLevel').textContent = (saved('adventure', next) ? 'Continue level ' : 'Play level ') + (next + 1);
  }
  const goBack = () => { if (mode === 'daily') goDaily(); else if (mode === 'adventure') goMap(Math.floor(tag / V.PER)); else goHome(); };

  const LINK = location.origin + location.pathname.replace(/index\.html$/, '');
  async function share() {
    const what = mode === 'classic' ? 'I scored ' + score + ' in Block Blast Party!'
      : mode === 'daily' ? (won ? 'I beat the ' + niceDate(tag) + ' daily in Block Blast Party with ' + score + ' points!' : 'Can you beat the ' + niceDate(tag) + ' daily in Block Blast Party?')
        : won ? 'I beat level ' + (tag + 1) + ' of Block Blast Party!' : 'Level ' + (tag + 1) + ' of Block Blast Party is tough!';
    try {
      if (navigator.share) await navigator.share({ text: what, url: LINK });
      else { await navigator.clipboard.writeText(what + ' ' + LINK); $('share').textContent = 'Copied!'; setTimeout(() => { $('share').textContent = 'Share'; }, 1500); }
    } catch (e) { /* share sheet closed */ }
  }

  $('goClassic').onclick = () => { unlock(); start('classic', null); };
  $('goDaily').onclick = () => { unlock(); goDaily(); };
  $('goAdventure').onclick = () => { unlock(); goMap(); };
  $('playDaily').onclick = () => { unlock(); start('daily', today()); };
  $('playLevel').onclick = () => { unlock(); start('adventure', Math.min(meta.adv, V.COUNT - 1)); };
  $('prev').onclick = () => goMap(page - 1);
  $('next').onclick = () => goMap(page + 1);
  document.querySelectorAll('.toHome').forEach(b => { b.onclick = goHome; });
  $('back').onclick = goBack;
  $('gear').onclick = () => { unlock(); if (!over) { hud(); $('settings').hidden = false; } };
  $('close').onclick = () => { $('settings').hidden = true; };
  $('sound').onclick = () => { meta.sound = !meta.sound; hud(); saveMeta(); if (meta.sound) { unlock(); sfx.clear(1, 1); } else { hush(); session('auto'); } };
  $('restart').onclick = () => start(mode, tag, true);
  $('again').onclick = () => {
    unlock();
    if (!won) start(mode, tag, true);
    else if (mode === 'daily' || (tag + 1) % V.PER === 0) goBack();
    else start('adventure', tag + 1);
  };
  $('share').onclick = share;
  $('leave').onclick = goBack;

  // ---------- dragging ----------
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
    const i = drag.i, hit = cancelled ? null : aim();
    if (hit) { drag = null; commit(i, hit.r, hit.c); }
    else { back = { i, x: drag.px, y: drag.py, t: now() }; drag = null; sfx.nope(); wake(); }
  }
  canvas.addEventListener('pointerup', e => drop(e, false));
  canvas.addEventListener('pointercancel', e => drop(e, true));
  document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
  document.addEventListener('gesturestart', e => e.preventDefault());
  document.addEventListener('dblclick', e => e.preventDefault());
  document.addEventListener('contextmenu', e => e.preventDefault());

  // ---------- drawing ----------
  function poly(g, color, pts) {
    g.fillStyle = color; g.beginPath();
    for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.fill();
  }
  function block(x, y, s, col, g) {
    g = g || ctx;
    const b = s * 0.15, m = s * 0.02;
    x += m; y += m; s -= m * 2;
    g.fillStyle = col[0]; g.fillRect(x, y, s, s);
    poly(g, col[1], [x, y, x + s, y, x + s - b, y + b, x + b, y + b]);
    poly(g, col[2], [x, y, x + b, y + b, x + b, y + s - b, x, y + s]);
    poly(g, col[2], [x + s, y, x + s, y + s, x + s - b, y + s - b, x + s - b, y + b]);
    poly(g, col[3], [x, y + s, x + b, y + s - b, x + s - b, y + s - b, x + s, y + s]);
  }
  function gem(type, cx, cy, size) {
    const g = GEMS[type], k = size / 24;
    ctx.save(); ctx.translate(cx - size / 2, cy - size / 2); ctx.scale(k, k);
    ctx.lineJoin = 'round'; ctx.lineWidth = 3.5; ctx.strokeStyle = g.edge; ctx.stroke(g.path);
    ctx.fillStyle = g.fill; ctx.fill(g.path);
    ctx.restore();
  }
  function piece(p, cx, cy, size, col) {
    const s = L.SHAPES[p.id];
    s.cells.forEach(([r, c], i) => {
      const x = cx + (c - s.w / 2) * size, y = cy + (r - s.h / 2) * size;
      block(x, y, size, col || COLORS[p.color]);
      if (p.gems && p.gems[i]) gem(p.gems[i] - 1, x + size / 2, y + size / 2, size * 0.66);
    });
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
    const hit = aim(), held = drag && tray[drag.i];
    const glow = hit ? new Set(L.place(board, L.SHAPES[held.id], hit.r, hit.c, held.color).cleared) : null;
    for (let k = 0; k < N * N; k++) {
      if (!board[k]) continue;
      const x = bx + (k % N) * cell, y = by + Math.floor(k / N) * cell, lit = glow && glow.has(k);
      let col = COLORS[lit ? held.color : board[k] & 7];
      if (over && !won && t > overAt + (N - 1 - Math.floor(k / N)) * 90) col = GREY;
      block(x, y, cell, col);
      if (lit) { ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fillRect(x, y, cell, cell); }
      if (board[k] >> 3) gem((board[k] >> 3) - 1, x + cell / 2, y + cell / 2, cell * 0.62);
    }
    if (hit) {
      const s = L.SHAPES[held.id];
      ctx.globalAlpha = 0.5;
      piece(held, bx + (hit.c + s.w / 2) * cell, by + (hit.r + s.h / 2) * cell, cell);
      ctx.globalAlpha = 1;
    }
    if (over && !won && t < overAt + 900) busy = true;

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
      piece(held, drag.x + (drag.px - drag.x) * q, drag.y + (drag.py - drag.y) * q, mini + (cell * 0.97 - mini) * q);
    }

    // particles, collected gems and words
    parts = parts.filter(p => t < p.t + 700);
    for (const p of parts) {
      if (t < p.t) continue;
      p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      ctx.globalAlpha = 1 - (t - p.t) / 700;
      ctx.fillStyle = COLORS[p.color][0]; ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
    }
    ctx.globalAlpha = 1;
    flies = flies.filter(f => t < f.t + 750);
    for (const f of flies) {
      const q = Math.max(0, (t - f.t) / 750), m = q * q;
      gem(f.g, f.x + (W / 2 - f.x) * m, f.y + (-cell - f.y) * m, cell * (0.62 + 0.4 * Math.sin(q * Math.PI)));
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
    return busy || fx.length || parts.length || texts.length || flies.length;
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
  loadMeta(); goHome();
  new ResizeObserver(resize).observe($('stage'));
  let openedOn = today();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hush(); return; } // the next touch wakes the sound again
    running = false; wake();
    if (openedOn !== today()) { // a new day started while the app was in the background
      openedOn = today();
      if (!$('home').hidden) goHome(); else if (!$('daily').hidden) goDaily();
      else if (!$('map').hidden || (mode === 'adventure' && $('app').style.visibility !== 'hidden' && weekOf() !== meta.advWeek)) goMap();
    }
  });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    const updating = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').catch(() => {});
    // Load a new version right away if nobody is in the middle of a game.
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating && !$('home').hidden) location.reload(); });
  }
})();
