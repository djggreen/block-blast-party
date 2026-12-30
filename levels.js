// Daily and Adventure content: seeded boards, goals, gems and the reveal pictures.
(function (root) {
  'use strict';
  const L = typeof module !== 'undefined' && module.exports ? require('./logic.js') : root.Logic;
  const N = L.N, PER = 11; // pieces per picture

  // The same text always gives the same sequence of numbers.
  function rng(text) {
    let a = 2166136261;
    for (const ch of text) a = Math.imul(a ^ ch.charCodeAt(0), 16777619);
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(a, rand) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Builds a mirrored starting board with no row or column close to full.
  function startBoard(rand, count) {
    const b = L.emptyBoard(), rows = new Array(N).fill(0), cols = new Array(N).fill(0);
    const colors = shuffle([1, 2, 3, 4, 5, 6, 7], rand).slice(0, 3);
    let filled = 0;
    for (let t = 0; t < 400 && filled < count; t++) {
      const r = Math.floor(rand() * N), c = Math.floor(rand() * N / 2), m = N - 1 - c;
      if (b[r * N + c] || rows[r] > 4 || cols[c] > 5) continue;
      const color = colors[Math.floor(rand() * 3)];
      b[r * N + c] = color; b[r * N + m] = color;
      rows[r] += 2; cols[c]++; cols[m]++; filled += 2;
    }
    return b;
  }

  // hard runs from 0 (gentle) to 1 (tough).
  function build(seed, hard, kind) {
    const rand = rng(seed), board = startBoard(rand, 8 + Math.round(hard * 16));
    if (kind === 'score') return { board, target: Math.round((150 + hard * 650) / 10) * 10, gems: null };
    const types = hard < 0.15 ? 1 : hard < 0.5 ? 2 : 3;
    const total = Math.round(6 + hard * 21), order = shuffle([0, 1, 2], rand), gems = [0, 0, 0];
    for (let i = 0; i < total; i++) gems[order[i % types]]++;
    const spots = shuffle(board.map((v, k) => (v ? k : -1)).filter(k => k >= 0), rand);
    const onBoard = Math.min(spots.length, Math.round(total * 0.4));
    for (let i = 0; i < onBoard; i++) board[spots[i]] += 8 * (order[i % types] + 1);
    return { board, target: 0, gems };
  }

  // A fresh set of levels every week; `week` is that week's Monday as YYYY-MM-DD.
  const COUNT = 9 * PER;
  const adventure = (n, week) => build('adventure-' + week + '-' + n, n / (COUNT - 1), n % 3 === 2 ? 'score' : 'gems');
  const daily = date => build('daily-' + date, 0.25 + 0.5 * rng('hard-' + date)(), 'gems');

  // Puts gems on newly dealt pieces while the goal still needs more than are in play.
  function addGems(pieces, left, board, rand) {
    const owed = left.slice();
    const take = v => { if (v >> 3) owed[(v >> 3) - 1]--; };
    board.forEach(take);
    let placed = 0;
    pieces.forEach((p, i) => {
      const size = L.SHAPES[p.id].cells.length;
      p.gems = new Array(size).fill(0);
      for (let n = 0; n < (size > 3 ? 2 : 1); n++) {
        const open = [0, 1, 2].filter(g => owed[g] > 0);
        if (!open.length) return;
        if (rand() > 0.6 && !(i === 2 && !placed)) continue;
        const g = open[Math.floor(rand() * open.length)], at = Math.floor(rand() * size);
        if (p.gems[at]) continue;
        p.gems[at] = g + 1; owed[g]--; placed++;
      }
    });
    return pieces;
  }

  // 16 x 12 pictures. Each of a chapter's 11 levels uncovers one piece of it.
  const CHAPTERS = [
    { name: 'Set Sail', bg: '#4159b5', sky: '#7fb2f0', art: [
      'yyy.....w.......', 'yyy.....ww......', 'yy.....rww......', '......rrwww.....',
      '.....rrrwwww....', '....rrrrwwwww...', '........n.......', '..nnnnnnnnnnnn..',
      '...nnnnnnnnnn...', 'cbbcccbbcccbbccc', 'bbbbcbbbbbcbbbbb', 'bbbbbbbbbbbbbbbb'] },
    { name: 'Desert Sun', bg: '#a0522d', sky: '#f3b48a', art: [
      '..........yyyy..', '..........yyyy..', '......gg..yyyy..', '......gg........',
      '..gg..gg........', '..gg..gg..gg....', '..gggggg..gg....', '......gggggg....',
      '......gg........', 'oo....gg....oooo', 'oooooooooooooooo', 'yooyooooyoooyooo'] },
    { name: 'Deep Blue', bg: '#1b7180', sky: '#2f8fc4', art: [
      '................', '......ooooo.....', 'o....ooyyyoo....', 'oo..ooyyyyyoo...',
      'ooooooyyyyywwo..', 'oooooyyyyyywko..', 'ooooooyyyyyyyo..', 'oo..ooyyyyyoo...',
      'o....ooyyyoo....', 'g.....ooooo....g', 'gg...........ggg', 'yyyyyyyyyyyyyyyy'] },
    { name: 'Lift Off', bg: '#46368c', sky: '#1c1a4a', art: [
      '.......rr.......', '......rrrr......', 'w.....wwww.....w', '......wccw......',
      '......wccw..w...', '..w...wwww......', '.....rwwwwr.....', '....rrwwwwrr....',
      '....r.wwww.r....', '......oyyo......', '.w....oyyo....w.', '.......yy.......'] },
    { name: 'In Bloom', bg: '#37703f', sky: '#a9dcf5', art: [
      '.....pp..pp.....', '....pppppppp....', '....ppyyyypp....', '.....pyyyyp.....',
      '....ppyyyypp....', '....pppppppp....', '.....ppggpp.....', '.......gg.......',
      '...gg..gg..gg...', '....gggggggg....', '.......gg.......', 'nnnnnnnnnnnnnnnn'] },
    { name: 'Peak View', bg: '#2d6a87', sky: '#ffd9a8', art: [
      '............yy..', '...........yyyy.', '......w.....yy..', '.....www........',
      '....wwbbw.......', '...wbbbbbw..w...', '..bbbbbbbbbwww..', '.bbbbbbbbbbbbbw.',
      'bbbbbbbbbbbbbbbb', 'gggggggggggggggg', 'ggnggggggggggngg', 'gggggggggggggggg'] },
    { name: 'Sweet Treat', bg: '#a8436a', sky: '#ffe3ef', art: [
      '.......r........', '......pppp......', '.....pppppp.....', '.....pwpppp.....',
      '....yyyyyyyy....', '....yyyyyyyy....', '.....oooooo.....', '.....oyoyoo.....',
      '......oooo......', '......oyoo......', '.......oo.......', '.......o........'] },
    { name: 'Home Sweet Home', bg: '#7a3b2e', sky: '#9fd3f5', art: [
      '...........nn...', '.......rr..nn...', '......rrrr.nn...', '.....rrrrrrnn...',
      '....rrrrrrrr....', '...rrrrrrrrrr...', '....wwwwwwww....', '....wccwwccw....',
      '....wccwwccw....', '....wwwnnwww....', 'gggggwwnnwwggggg', 'gggggggggggggggg'] },
    { name: 'Flutter', bg: '#7d3a91', sky: '#c8f0d0', art: [
      '......k..k......', '..ppp..kk..ppp..', '.ppppp.kk.ppppp.', '.ppypppkkpppypp.',
      '.ppppppkkpppppp.', '..pppppkkppppp..', '..ccccckkccccc..', '.ccyccckkcccycc.',
      '.cccccckkcccccc.', '..cccc.kk.cccc..', '...cc..kk..cc...', '................'] }
  ];
  // The pictures come in a different order each week.
  function chapter(i, week) {
    const [y, m, d] = week.split('-').map(Number), shift = Math.round(Date.UTC(y, m - 1, d) / 604800000);
    return CHAPTERS[(i + shift) % CHAPTERS.length];
  }

  const api = { rng, shuffle, adventure, daily, addGems, chapter, CHAPTERS, PER, COUNT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Levels = api;
})(typeof self !== 'undefined' ? self : this);
