// Game rules, kept free of any drawing code so they can be tested on their own.
(function (root) {
  'use strict';
  const N = 8;

  // [rows, weight]. Each row is a string; '#' is a filled cell.
  const SHAPES = [
    [['#'], 1],
    [['##'], 3], [['#', '#'], 3],
    [['###'], 5], [['#', '#', '#'], 5],
    [['####'], 6], [['#', '#', '#', '#'], 6],
    [['#####'], 5], [['#', '#', '#', '#', '#'], 5],
    [['##', '##'], 9],
    [['###', '###'], 6], [['##', '##', '##'], 6],
    [['###', '###', '###'], 6],
    // small corners
    [['##', '#.'], 2.5], [['##', '.#'], 2.5], [['#.', '##'], 2.5], [['.#', '##'], 2.5],
    // big corners
    [['###', '#..', '#..'], 2.5], [['###', '..#', '..#'], 2.5],
    [['#..', '#..', '###'], 2.5], [['..#', '..#', '###'], 2.5],
    // L and J
    [['#.', '#.', '##'], 2], [['##', '.#', '.#'], 2], [['###', '#..'], 2], [['..#', '###'], 2],
    [['.#', '.#', '##'], 2], [['##', '#.', '#.'], 2], [['###', '..#'], 2], [['#..', '###'], 2],
    // T
    [['###', '.#.'], 2], [['.#.', '###'], 2], [['#.', '##', '#.'], 2], [['.#', '##', '.#'], 2],
    // S and Z
    [['##.', '.##'], 1.8], [['.##', '##.'], 1.8], [['#.', '##', '.#'], 1.8], [['.#', '##', '#.'], 1.8],
    // diagonals
    [['#.', '.#'], 1], [['.#', '#.'], 1],
    [['#..', '.#.', '..#'], 0.8], [['..#', '.#.', '#..'], 0.8]
  ].map(([rows, weight], id) => {
    const cells = [];
    rows.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === '#') cells.push([r, c]); }));
    return { id, weight, cells, h: rows.length, w: rows[0].length };
  });

  // 0 = empty. Otherwise color (1..7) + 8 * gem (0 = none, 1..3 = gem type).
  const emptyBoard = () => new Array(N * N).fill(0);

  function fits(board, shape, r, c) {
    if (r < 0 || c < 0 || r + shape.h > N || c + shape.w > N) return false;
    return shape.cells.every(([dr, dc]) => !board[(r + dr) * N + c + dc]);
  }

  function spots(board, shape) {
    const out = [];
    for (let r = 0; r + shape.h <= N; r++)
      for (let c = 0; c + shape.w <= N; c++)
        if (fits(board, shape, r, c)) out.push([r, c]);
    return out;
  }

  function canFit(board, shape) {
    for (let r = 0; r + shape.h <= N; r++)
      for (let c = 0; c + shape.w <= N; c++)
        if (fits(board, shape, r, c)) return true;
    return false;
  }

  // Places a shape and clears full lines. Returns the new board and what was cleared.
  // `value` is one number for every cell, or an array with one number per cell.
  function place(board, shape, r, c, value) {
    const full = board.slice();
    shape.cells.forEach(([dr, dc], i) => { full[(r + dr) * N + c + dc] = Array.isArray(value) ? value[i] : value; });
    const rows = [], cols = [];
    for (let i = 0; i < N; i++) {
      let row = true, col = true;
      for (let j = 0; j < N; j++) {
        if (!full[i * N + j]) row = false;
        if (!full[j * N + i]) col = false;
      }
      if (row) rows.push(i);
      if (col) cols.push(i);
    }
    const next = full.slice();
    const cleared = new Set();
    for (const i of rows) for (let j = 0; j < N; j++) cleared.add(i * N + j);
    for (const i of cols) for (let j = 0; j < N; j++) cleared.add(j * N + i);
    cleared.forEach(k => { next[k] = 0; });
    return { board: next, full, rows, cols, lines: rows.length + cols.length, cleared: [...cleared] };
  }

  // How snugly a board is packed: fewer exposed edges is better.
  function roughness(board) {
    let n = 0;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const a = !!board[r * N + c];
      if (c + 1 < N && a !== !!board[r * N + c + 1]) n++;
      if (r + 1 < N && a !== !!board[(r + 1) * N + c]) n++;
    }
    return n;
  }

  function bestMove(board, shape) {
    let best = null;
    for (const [r, c] of spots(board, shape)) {
      const res = place(board, shape, r, c, 1);
      const value = res.lines * 100 - roughness(res.board);
      if (!best || value > best.value) best = { r, c, value, lines: res.lines, board: res.board };
    }
    return best;
  }

  function pickShape(rand, used) {
    const w = s => (used.includes(s.id) ? s.weight * 0.2 : s.weight);
    let x = rand() * SHAPES.reduce((t, s) => t + w(s), 0);
    for (const s of SHAPES) { x -= w(s); if (x < 0) return s; }
    return SHAPES[0];
  }

  // Deals three pieces. Each is chosen on a simulated board after the ones before
  // it, so at least one order of placing all three always exists.
  function deal(board, rand) {
    rand = rand || Math.random;
    for (let attempt = 0; attempt < 30; attempt++) {
      let sim = board;
      const ids = [];
      for (let i = 0; i < 3; i++) {
        const options = [];
        for (let t = 0; t < 12 && options.length < 4; t++) {
          const s = pickShape(rand, ids);
          const m = bestMove(sim, s);
          if (m) options.push({ s, m });
        }
        if (!options.length) break;
        let pick = options[0];
        if (rand() < 0.6) for (const o of options) if (o.m.lines > pick.m.lines) pick = o;
        ids.push(pick.s.id);
        sim = pick.m.board;
      }
      if (ids.length === 3) {
        for (let i = 2; i > 0; i--) {
          const j = Math.floor(rand() * (i + 1));
          [ids[i], ids[j]] = [ids[j], ids[i]];
        }
        return ids;
      }
    }
    return [0, 0, 0]; // single squares always fit
  }

  const LINE_POINTS = [0, 10, 30, 60, 100, 150, 210];
  const linePoints = (lines, combo) => LINE_POINTS[Math.min(lines, 6)] * combo;

  // A combo grows with every clearing move and ends after three moves without one.
  function nextCombo(combo, misses, lines) {
    if (lines) return { combo: combo + 1, misses: 0 };
    misses += 1;
    return misses >= 3 ? { combo: 0, misses: 0 } : { combo, misses };
  }

  const api = { N, SHAPES, emptyBoard, fits, spots, canFit, place, bestMove, deal, linePoints, nextCombo };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Logic = api;
})(typeof self !== 'undefined' ? self : this);
