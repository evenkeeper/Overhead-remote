/* Arcade: puzzle and board games */
(() => {
  'use strict';
  const D = ARC.def;
  const DIRV = {up: {x: 0, y: -1}, down: {x: 0, y: 1}, left: {x: -1, y: 0}, right: {x: 1, y: 0}};
  const cursorMove = (A, c, cols, rows) => { const d = A.dir(); if (!d) return false; const nx = A.clamp(c.x + DIRV[d].x, 0, cols - 1), ny = A.clamp(c.y + DIRV[d].y, 0, rows - 1); if (nx === c.x && ny === c.y) return false; c.x = nx; c.y = ny; A.sfx('move'); return true; };
  const ring = (A, x, y, w, h, r = 12) => { A.glow('#fff', 14); A.rr(x - 3, y - 3, w + 6, h + 6, r, null, '#ffffff', 3); A.noglow(); };

  /* 20. 2048 */
  D({id: 'n2048', name: '2048', kind: 'Numbers', color: ['#f59e0b', '#b45309'], ico: 'M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M15 15h3v3h-3z',
    goal: L => `Make a ${2 ** Math.min(12, 7 + Math.floor((L - 1) / 3))} tile`, how: 'Arrows slide every tile. Equal tiles join.',
    make(A) {
      const N = 4, goal = 2 ** Math.min(12, 7 + Math.floor((A.lvl - 1) / 3)), b = Array(16).fill(0), pop = Array(16).fill(0);
      const add = () => { const e = b.map((v, i) => v ? -1 : i).filter(i => i >= 0); if (e.length) { const i = A.pick(e); b[i] = Math.random() < .9 ? 2 : 4; pop[i] = .18; } };
      const lines = {left: r => [0, 1, 2, 3].map(c => r * N + c), right: r => [3, 2, 1, 0].map(c => r * N + c), up: c => [0, 1, 2, 3].map(r => r * N + c), down: c => [3, 2, 1, 0].map(r => r * N + c)};
      const move = d => { let moved = false; for (let i = 0; i < N; i++) { const ids = lines[d](i), v = ids.map(k => b[k]).filter(Boolean), out = []; for (let j = 0; j < v.length; j++) { if (v[j] === v[j + 1]) { out.push(v[j] * 2); A.score += v[j] * 2; j++; } else out.push(v[j]); } while (out.length < N) out.push(0); ids.forEach((k, j) => { if (b[k] !== out[j]) { moved = true; if (out[j] && out[j] !== b[k]) pop[k] = .12; } b[k] = out[j]; }); } return moved; };
      const canMove = () => b.some((v, i) => !v || (i % N < N - 1 && v === b[i + 1]) || (i < 12 && v === b[i + N]));
      add(); add();
      const COL = {2: '#fde68a', 4: '#fcd34d', 8: '#fb923c', 16: '#f97316', 32: '#fb7185', 64: '#f43f5e', 128: '#c084fc', 256: '#a78bfa', 512: '#818cf8', 1024: '#60a5fa', 2048: '#34d399', 4096: '#2dd4bf'};
      return {
        update(dt) {
          pop.forEach((v, i) => pop[i] = Math.max(0, v - dt));
          const d = ['up', 'down', 'left', 'right'].find(A.pressed);
          if (d && move(d)) { add(); A.sfx('move'); if (b.some(v => v >= goal)) return A.win(); if (!canMove()) return A.lose('No moves left'); }
          A.status = `Goal ${goal} · best tile ${Math.max(...b)}`;
        },
        draw() {
          const C = 140, gap = 14, size = N * C + (N + 1) * gap, ox = (A.W - size) / 2, oy = 80;
          A.rr(ox, oy, size, size, 26, 'rgba(255,255,255,.06)');
          b.forEach((v, i) => { const x = ox + gap + (i % N) * (C + gap), y = oy + gap + Math.floor(i / N) * (C + gap), s = 1 + pop[i] * 1.2; A.g.save(); A.g.translate(x + C / 2, y + C / 2); A.g.scale(s, s); A.rr(-C / 2, -C / 2, C, C, 20, v ? COL[v] || '#e2e8f0' : 'rgba(255,255,255,.05)'); if (v) A.txt(v, 0, 2, v >= 1024 ? 40 : 52, v <= 4 ? '#78350f' : '#fff', 'center', 700); A.g.restore(); });
        }
      };
    }});

  /* 21. Falling blocks */
  D({id: 'blocks', name: 'Blocks', kind: 'Falling blocks', color: ['#818cf8', '#be185d'], ico: 'M4 14h4v4H4z M8 14h4v4H8z M8 10h4v4H8z M14 6h4v4h-4z M14 10h4v4h-4z M14 14h4v4h-4z',
    goal: L => `Clear ${4 + L} lines`, how: 'Left and right move, Up or A turns, Down drops faster, X drops at once.',
    make(A) {
      const L = A.lvl, need = 4 + L, W = 10, H = 20, C = 31, ox = (A.W - W * C) / 2, oy = 58, grid = Array.from({length: H}, () => Array(W).fill(0));
      const SH = [[[1, 1, 1, 1]], [[1, 1], [1, 1]], [[0, 1, 0], [1, 1, 1]], [[1, 0, 0], [1, 1, 1]], [[0, 0, 1], [1, 1, 1]], [[1, 1, 0], [0, 1, 1]], [[0, 1, 1], [1, 1, 0]]];
      const COL = ['#67e8f9', '#fde047', '#c084fc', '#60a5fa', '#fb923c', '#4ade80', '#fb7185'];
      const rot = m => m[0].map((_, i) => m.map(r => r[i]).reverse());
      let bag = [], cur, nxt, fall = 0, lock = 0, lines = 0; const rate = Math.max(.07, .8 - L * .036);
      const draw7 = () => { if (!bag.length) bag = A.shuffle([0, 1, 2, 3, 4, 5, 6]); const k = bag.pop(); return {k, m: SH[k], x: 0, y: 0}; };
      const fits = (m, x, y) => m.every((r, i) => r.every((v, j) => !v || (x + j >= 0 && x + j < W && y + i < H && (y + i < 0 || !grid[y + i][x + j]))));
      const spawn = () => { cur = nxt || draw7(); nxt = draw7(); cur.x = Math.floor((W - cur.m[0].length) / 2); cur.y = -1; if (!fits(cur.m, cur.x, cur.y + 1)) return false; return true; };
      const place = () => {
        cur.m.forEach((r, i) => r.forEach((v, j) => { if (v && cur.y + i >= 0) grid[cur.y + i][cur.x + j] = cur.k + 1; }));
        if (cur.y < 0 && cur.m.some((r, i) => r.some(v => v) && cur.y + i < 0)) return A.lose('The stack reached the top');
        let n = 0; for (let y = H - 1; y >= 0; y--) if (grid[y].every(Boolean)) { grid.splice(y, 1); grid.unshift(Array(W).fill(0)); n++; y++; }
        if (n) { lines += n; A.score += [0, 100, 300, 500, 800][n]; A.sfx('coin'); } else A.sfx('blip');
        if (lines >= need) return A.win();
        if (!spawn()) return A.lose('The stack reached the top');
      };
      spawn();
      return {
        update(dt) {
          if (A.nav('left') && fits(cur.m, cur.x - 1, cur.y)) { cur.x--; lock = 0; }
          if (A.nav('right') && fits(cur.m, cur.x + 1, cur.y)) { cur.x++; lock = 0; }
          if (A.pressed('up') || A.pressed('a') || A.pressed('b')) { const m = A.pressed('b') ? rot(rot(rot(cur.m))) : rot(cur.m); for (const k of [0, -1, 1, -2, 2]) if (fits(m, cur.x + k, cur.y)) { cur.m = m; cur.x += k; lock = 0; A.sfx('move'); break; } }
          if (A.pressed('x') || A.pressed('y')) { while (fits(cur.m, cur.x, cur.y + 1)) { cur.y++; A.score += 2; } return place(); }
          fall += dt * (A.held('down') ? 12 : 1);
          if (fall >= rate) { fall = 0; if (fits(cur.m, cur.x, cur.y + 1)) { cur.y++; lock = 0; } }
          if (!fits(cur.m, cur.x, cur.y + 1)) { lock += dt; if (lock > .45) { lock = 0; place(); } }
          A.status = `${lines} / ${need} lines`;
        },
        draw() {
          A.rr(ox - 8, oy - 8, W * C + 16, H * C + 16, 16, 'rgba(255,255,255,.05)', 'rgba(255,255,255,.18)', 1.5);
          grid.forEach((r, y) => r.forEach((v, x) => { if (v) A.rr(ox + x * C + 1, oy + y * C + 1, C - 2, C - 2, 6, COL[v - 1]); }));
          let gy = cur.y; while (fits(cur.m, cur.x, gy + 1)) gy++;
          cur.m.forEach((r, i) => r.forEach((v, j) => { if (!v) return; if (gy + i >= 0) A.rr(ox + (cur.x + j) * C + 2, oy + (gy + i) * C + 2, C - 4, C - 4, 6, null, 'rgba(255,255,255,.3)', 2); if (cur.y + i >= 0) A.rr(ox + (cur.x + j) * C + 1, oy + (cur.y + i) * C + 1, C - 2, C - 2, 6, COL[cur.k]); }));
          A.txt('Next', ox + W * C + 90, oy + 20, 18, 'rgba(255,255,255,.6)');
          nxt.m.forEach((r, i) => r.forEach((v, j) => { if (v) A.rr(ox + W * C + 50 + j * 26, oy + 50 + i * 26, 24, 24, 5, COL[nxt.k]); }));
        }
      };
    }});

  /* 22. Mines */
  D({id: 'mines', name: 'Mines', kind: 'Logic', color: ['#94a3b8', '#334155'], ico: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z M12 3v3 M12 18v3 M3 12h3 M18 12h3',
    goal: L => { const c = Math.min(18, 8 + Math.floor(L / 2)), r = Math.min(11, 7 + Math.floor(L / 3)); return `${c} by ${r} field, ${Math.round(c * r * (.12 + L * .004))} mines`; }, how: 'Arrows move, A opens a square, B places a flag.',
    make(A) {
      const L = A.lvl, cols = Math.min(18, 8 + Math.floor(L / 2)), rows = Math.min(11, 7 + Math.floor(L / 3)), n = Math.round(cols * rows * (.12 + L * .004));
      const C = Math.min(60, Math.floor(1100 / cols), Math.floor(600 / rows)), ox = (A.W - cols * C) / 2, oy = 70 + (600 - rows * C) / 2;
      const mine = new Uint8Array(cols * rows), open = new Uint8Array(cols * rows), flag = new Uint8Array(cols * rows), cur = {x: Math.floor(cols / 2), y: Math.floor(rows / 2)};
      let placed = false, boom = -1;
      const nb = i => { const x = i % cols, y = Math.floor(i / cols), out = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < cols && ny < rows) out.push(ny * cols + nx); } return out; };
      const cnt = i => nb(i).reduce((s, k) => s + mine[k], 0);
      const reveal = i => { const q = [i]; while (q.length) { const k = q.pop(); if (open[k] || flag[k]) continue; open[k] = 1; if (!mine[k] && !cnt(k)) nb(k).forEach(j => { if (!open[j]) q.push(j); }); } };
      const check = () => { if (open.reduce((s, v) => s + v, 0) === cols * rows - n) { A.score = n * 20; A.win(); } };
      return {
        update() {
          cursorMove(A, cur, cols, rows);
          const i = cur.y * cols + cur.x;
          if (A.pressed('b') || A.pressed('x')) { if (!open[i]) { flag[i] ^= 1; A.sfx('blip'); } }
          if (A.pressed('a')) {
            if (!placed) { placed = true; const safe = new Set([i, ...nb(i)]); const cand = A.shuffle([...Array(cols * rows).keys()].filter(k => !safe.has(k))); cand.slice(0, n).forEach(k => mine[k] = 1); }
            if (flag[i]) return;
            if (open[i]) { const ks = nb(i); if (ks.reduce((s, k) => s + flag[k], 0) === cnt(i)) { for (const k of ks) if (!flag[k] && !open[k]) { if (mine[k]) { boom = k; A.sfx('boom'); open.fill(0); mine.forEach((m, j) => { if (m) open[j] = 1; }); return A.lose('You opened a mine'); } reveal(k); } A.sfx('move'); return check(); } return; }
            if (mine[i]) { boom = i; A.sfx('boom'); mine.forEach((m, j) => { if (m) open[j] = 1; }); return A.lose('You opened a mine'); }
            reveal(i); A.sfx('move'); check();
          }
          A.status = `${n - flag.reduce((s, v) => s + v, 0)} mines left`;
        },
        draw() {
          const NC = ['', '#60a5fa', '#4ade80', '#fb7185', '#a78bfa', '#fb923c', '#2dd4bf', '#f472b6', '#e2e8f0'];
          for (let i = 0; i < cols * rows; i++) {
            const x = ox + (i % cols) * C, y = oy + Math.floor(i / cols) * C;
            if (open[i]) { A.rr(x + 2, y + 2, C - 4, C - 4, 8, mine[i] ? (i === boom ? '#ef4444' : '#7f1d1d') : 'rgba(255,255,255,.06)'); if (mine[i]) A.circ(x + C / 2, y + C / 2, C * .22, '#fff'); else { const c = cnt(i); if (c) A.txt(c, x + C / 2, y + C / 2 + 1, C * .5, NC[c], 'center', 800); } }
            else { A.rr(x + 2, y + 2, C - 4, C - 4, 8, 'rgba(148,163,184,.35)'); if (flag[i]) A.poly([[x + C * .38, y + C * .25], [x + C * .72, y + C * .4], [x + C * .38, y + C * .55]], '#fb7185'); }
          }
          ring(A, ox + cur.x * C + 2, oy + cur.y * C + 2, C - 4, C - 4, 8);
        }
      };
    }});

  /* 23. Sudoku */
  D({id: 'sudoku', name: 'Sudoku', kind: 'Logic', color: ['#38bdf8', '#1e40af'], ico: 'M4 4h16v16H4z M9.3 4v16 M14.7 4v16 M4 9.3h16 M4 14.7h16',
    goal: L => `${Math.min(56, 26 + L * 2)} empty squares`, how: 'Arrows move. A counts up, B counts down. Every row, column and box needs 1 to 9.',
    make(A) {
      const sh = a => A.shuffle(a), base = [0, 1, 2];
      const rows = [].concat(...sh(base.slice()).map(b => sh(base.slice()).map(r => b * 3 + r))), cols = [].concat(...sh(base.slice()).map(b => sh(base.slice()).map(c => b * 3 + c))), nums = sh([1, 2, 3, 4, 5, 6, 7, 8, 9]);
      const sol = rows.map(r => cols.map(c => nums[(3 * (r % 3) + Math.floor(r / 3) + c) % 9]));
      const fixed = Array.from({length: 9}, () => Array(9).fill(true)), cell = sol.map(r => r.slice());
      sh([...Array(81).keys()]).slice(0, Math.min(56, 26 + A.lvl * 2)).forEach(k => { const r = Math.floor(k / 9), c = k % 9; fixed[r][c] = false; cell[r][c] = 0; });
      const cur = {x: 4, y: 4};
      const bad = (r, c) => { const v = cell[r][c]; if (!v) return false; for (let i = 0; i < 9; i++) { if (i !== c && cell[r][i] === v) return true; if (i !== r && cell[i][c] === v) return true; } const br = r - r % 3, bc = c - c % 3; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if ((br + i !== r || bc + j !== c) && cell[br + i][bc + j] === v) return true; return false; };
      const t0 = performance.now();
      return {
        update() {
          cursorMove(A, cur, 9, 9);
          if (!fixed[cur.y][cur.x]) {
            if (A.nav('a')) { cell[cur.y][cur.x] = (cell[cur.y][cur.x] + 1) % 10; A.sfx('blip'); }
            if (A.nav('b')) { cell[cur.y][cur.x] = (cell[cur.y][cur.x] + 9) % 10; A.sfx('blip'); }
            if (A.pressed('y') || A.pressed('x')) cell[cur.y][cur.x] = 0;
          }
          const empty = cell.flat().filter(v => !v).length; A.status = `${empty} to fill`;
          if (!empty && !cell.some((r, i) => r.some((_, j) => bad(i, j)))) { A.score = Math.max(100, 3000 - Math.floor((performance.now() - t0) / 1000) * 5); A.win(); }
        },
        draw() {
          const C = 66, ox = (A.W - 9 * C) / 2, oy = 62;
          for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
            const x = ox + c * C, y = oy + r * C, v = cell[r][c], same = v && v === cell[cur.y][cur.x];
            A.rr(x + 2, y + 2, C - 4, C - 4, 8, r === cur.y || c === cur.x || (Math.floor(r / 3) === Math.floor(cur.y / 3) && Math.floor(c / 3) === Math.floor(cur.x / 3)) ? 'rgba(96,165,250,.14)' : 'rgba(255,255,255,.05)');
            if (same) A.rr(x + 2, y + 2, C - 4, C - 4, 8, 'rgba(96,165,250,.25)');
            if (v) A.txt(v, x + C / 2, y + C / 2 + 1, 34, bad(r, c) ? '#fb7185' : fixed[r][c] ? '#f8fafc' : '#93c5fd', 'center', fixed[r][c] ? 700 : 500);
          }
          for (let i = 1; i < 3; i++) { A.line(ox + i * 3 * C, oy, ox + i * 3 * C, oy + 9 * C, 'rgba(255,255,255,.45)', 3); A.line(ox, oy + i * 3 * C, ox + 9 * C, oy + i * 3 * C, 'rgba(255,255,255,.45)', 3); }
          ring(A, ox + cur.x * C + 2, oy + cur.y * C + 2, C - 4, C - 4, 8);
        }
      };
    }});

  /* 24. Sliding puzzle */
  D({id: 'slide', name: 'Slide', kind: 'Puzzle', color: ['#e879f9', '#6d28d9'], ico: 'M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M14 17h5',
    goal: L => { const n = L <= 4 ? 3 : L <= 12 ? 4 : 5; return `Put ${n * n - 1} tiles in order`; }, how: 'Arrows slide a tile into the gap.',
    make(A) {
      const n = A.lvl <= 4 ? 3 : A.lvl <= 12 ? 4 : 5, b = [...Array(n * n).keys()].map(i => (i + 1) % (n * n));
      let gap = n * n - 1, last = null, moves = 0;
      const slide = d => { const v = DIRV[d], gx = gap % n, gy = Math.floor(gap / n), sx = gx - v.x, sy = gy - v.y; if (sx < 0 || sy < 0 || sx >= n || sy >= n) return false; const s = sy * n + sx; b[gap] = b[s]; b[s] = 0; gap = s; return true; };
      const OPP = {up: 'down', down: 'up', left: 'right', right: 'left'};
      for (let i = 0; i < 20 + A.lvl * 14; i++) { const ds = ['up', 'down', 'left', 'right'].filter(d => d !== OPP[last]); A.shuffle(ds); for (const d of ds) if (slide(d)) { last = d; break; } }
      if (b.every((v, i) => v === (i + 1) % (n * n))) { slide('right') || slide('left'); }
      return {
        update() {
          const d = A.dir(); if (d && slide(d)) { moves++; A.sfx('move'); if (b.every((v, i) => v === (i + 1) % (n * n))) { A.score = Math.max(50, 1000 - moves * 5); A.win(`${moves} moves`); } }
          A.status = `${moves} moves`;
        },
        draw() {
          const C = Math.floor(560 / n), ox = (A.W - n * C) / 2, oy = 90;
          A.rr(ox - 10, oy - 10, n * C + 20, n * C + 20, 24, 'rgba(255,255,255,.05)');
          b.forEach((v, i) => { if (!v) return; const x = ox + (i % n) * C, y = oy + Math.floor(i / n) * C, ok = v === i + 1; A.rr(x + 5, y + 5, C - 10, C - 10, 18, ok ? '#e9d5ff' : '#c084fc'); A.txt(v, x + C / 2, y + C / 2 + 1, C * .38, ok ? '#581c87' : '#fff', 'center', 700); });
        }
      };
    }});

  /* 25. Lights out */
  D({id: 'lights', name: 'Lights Out', kind: 'Logic', color: ['#fde047', '#4d7c0f'], ico: 'M9 18h6 M10 21h4 M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z',
    goal: L => 'Turn every light off', how: 'Arrows move, A flips a light and its neighbours.',
    make(A) {
      const N = 5, b = new Uint8Array(N * N), cur = {x: 2, y: 2}; let moves = 0;
      const flip = i => { const x = i % N, y = Math.floor(i / N); [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < N && ny < N) b[ny * N + nx] ^= 1; }); };
      A.shuffle([...Array(N * N).keys()]).slice(0, Math.min(20, 3 + A.lvl)).forEach(flip);
      if (!b.some(Boolean)) flip(12);
      return {
        update() {
          cursorMove(A, cur, N, N);
          if (A.pressed('a')) { flip(cur.y * N + cur.x); moves++; A.sfx('blip'); if (!b.some(Boolean)) { A.score = Math.max(50, 600 - moves * 10); A.win(`${moves} moves`); } }
          A.status = `${b.reduce((s, v) => s + v, 0)} lights on · ${moves} moves`;
        },
        draw() {
          const C = 112, ox = (A.W - N * C) / 2, oy = 88;
          for (let i = 0; i < N * N; i++) { const x = ox + (i % N) * C, y = oy + Math.floor(i / N) * C; if (b[i]) { A.glow('#fde047', 26); A.rr(x + 8, y + 8, C - 16, C - 16, 22, '#fef08a'); A.noglow(); } else A.rr(x + 8, y + 8, C - 16, C - 16, 22, 'rgba(255,255,255,.07)'); }
          ring(A, ox + cur.x * C + 8, oy + cur.y * C + 8, C - 16, C - 16, 22);
        }
      };
    }});

  /* 26. Crates */
  const CRATES = [
    ['########', '#      #', '# @ $ .#', '#      #', '########'],
    ['########', '#      #', '# @$ . #', '#  $ . #', '#      #', '########'],
    ['  ####', '###  #', '#  $ #', '# #.@#', '# $. #', '##  ##', ' #### '],
    ['#######', '#. # .#', '# $ $ #', '#  @  #', '# $ $ #', '#. # .#', '#######'],
    ['#######', '#.    #', '# $## #', '# @ $.#', '#     #', '#######'],
    ['########', '#  .   #', '# $$#  #', '#  @ $ #', '#.  # .#', '########'],
    ['########', '#. #   #', '#  $   #', '#. $#@ #', '## $   #', ' #.  ###', ' #####  '],
    ['  #####', '###   #', '# $ # ##', '# #  . #', '#    # #', '## #   #', ' #@ ###', ' #####'],
    ['#########', '#   #   #', '# $ . $ #', '## # # ##', '#  .@.  #', '# $ # $ #', '#   .   #', '#########'],
    [' #######', ' #  .  #', '## $#$ ##', '#  @ .  #', '#  $##  #', '##.    ##', ' #######']
  ];
  D({id: 'crates', name: 'Crates', kind: 'Puzzle', color: ['#d97706', '#78350f'], ico: 'M4 7l8-4 8 4v10l-8 4-8-4z M4 7l8 4 8-4 M12 11v10', levels: CRATES.length,
    goal: L => `Push every crate onto a mark`, how: 'Arrows walk and push. B undoes a move.',
    make(A) {
      const rows = CRATES[A.lvl - 1], H = rows.length, W = Math.max(...rows.map(r => r.length)), wall = new Set(), goals = new Set(); let boxes = new Set(), me = 0;
      rows.forEach((r, y) => [...r.padEnd(W)].forEach((ch, x) => { const k = y * W + x; if (ch === '#') wall.add(k); if ('.*+'.includes(ch)) goals.add(k); if ('$*'.includes(ch)) boxes.add(k); if ('@+'.includes(ch)) me = k; }));
      const hist = []; let moves = 0;
      return {
        update() {
          if (A.pressed('b') && hist.length) { const h = hist.pop(); me = h.me; boxes = h.boxes; moves--; A.sfx('back'); }
          const d = A.dir(); if (!d) { A.status = `${moves} moves`; return; }
          const step = DIRV[d].x + DIRV[d].y * W, to = me + step;
          if (wall.has(to)) return;
          if (boxes.has(to)) { const b2 = to + step; if (wall.has(b2) || boxes.has(b2)) return; hist.push({me, boxes: new Set(boxes)}); boxes.delete(to); boxes.add(b2); A.sfx('blip'); }
          else hist.push({me, boxes: new Set(boxes)});
          me = to; moves++;
          if ([...boxes].every(b => goals.has(b))) { A.score = Math.max(50, 1000 - moves * 5); A.win(`${moves} moves`); }
        },
        draw() {
          const C = Math.min(72, Math.floor(1100 / W), Math.floor(600 / H)), ox = (A.W - W * C) / 2, oy = 70 + (600 - H * C) / 2;
          for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            const k = y * W + x, X = ox + x * C, Y = oy + y * C;
            if (wall.has(k)) A.rr(X + 1, Y + 1, C - 2, C - 2, 8, '#57534e');
            if (goals.has(k)) A.circ(X + C / 2, Y + C / 2, C * .18, null, '#fbbf24', 3);
            if (boxes.has(k)) { const on = goals.has(k); A.rr(X + 6, Y + 6, C - 12, C - 12, 10, on ? '#fbbf24' : '#b45309'); A.rr(X + 14, Y + 14, C - 28, C - 28, 6, null, on ? '#78350f' : '#fcd34d', 2); }
            if (k === me) { A.glow('#fde68a', 14); A.circ(X + C / 2, Y + C / 2, C * .3, '#fef3c7'); A.noglow(); }
          }
        }
      };
    }});

  /* 27. Memory */
  D({id: 'memory', name: 'Pairs', kind: 'Memory', color: ['#f472b6', '#9d174d'], ico: 'M4 5h7v14H4z M13 5h7v14h-7z M7.5 12h.01 M16.5 12h.01',
    goal: L => { const p = [6, 8, 10, 12, 15, 18][Math.min(5, Math.floor((L - 1) / 3))]; return `Find ${p} pairs`; }, how: 'Arrows move, A turns a card over.',
    make(A) {
      const pairs = [6, 8, 10, 12, 15, 18][Math.min(5, Math.floor((A.lvl - 1) / 3))], cols = {6: 4, 8: 4, 10: 5, 12: 6, 15: 6, 18: 6}[pairs], rows = pairs * 2 / cols, limit = Math.max(pairs, pairs * 3 - A.lvl);
      const cards = A.shuffle([...Array(pairs).keys(), ...Array(pairs).keys()]).map(v => ({v, up: false, done: false})), cur = {x: 0, y: 0};
      let open = [], wait = 0, wrong = 0;
      const SH = ['circle', 'square', 'tri', 'diamond', 'star', 'ring'], CO = ['#fb7185', '#60a5fa', '#fde047'];
      return {
        update(dt) {
          cursorMove(A, cur, cols, rows);
          if (wait > 0) { wait -= dt; if (wait <= 0) { open.forEach(c => c.up = false); open = []; } return; }
          if (A.pressed('a')) {
            const c = cards[cur.y * cols + cur.x]; if (c.up || c.done) return; c.up = true; open.push(c); A.sfx('blip');
            if (open.length === 2) { if (open[0].v === open[1].v) { open.forEach(o => o.done = true); open = []; A.score += 50; A.sfx('coin'); if (cards.every(o => o.done)) return A.win(); } else { wrong++; wait = .8; A.sfx('bad'); if (wrong > limit) return A.lose('Too many misses'); } }
          }
          A.status = `${cards.filter(c => c.done).length / 2} / ${pairs} pairs · misses ${wrong}/${limit}`;
        },
        draw() {
          const C = Math.min(150, Math.floor(600 / rows)), CW = C * .78, ox = (A.W - cols * (CW + 14)) / 2, oy = 70 + (600 - rows * C) / 2;
          cards.forEach((c, i) => {
            const x = ox + (i % cols) * (CW + 14), y = oy + Math.floor(i / cols) * C + 6, w = CW, h = C - 12;
            if (c.up || c.done) {
              A.rr(x, y, w, h, 16, c.done ? 'rgba(255,255,255,.18)' : '#fdf2f8'); const s = SH[c.v % 6], col = CO[Math.floor(c.v / 6)], cx = x + w / 2, cy = y + h / 2, r = Math.min(w, h) * .26;
              if (s === 'circle') A.circ(cx, cy, r, col); else if (s === 'square') A.rr(cx - r, cy - r, r * 2, r * 2, 6, col); else if (s === 'tri') A.poly([[cx, cy - r], [cx + r, cy + r * .8], [cx - r, cy + r * .8]], col); else if (s === 'diamond') A.poly([[cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]], col); else if (s === 'ring') A.circ(cx, cy, r * .8, null, col, r * .4); else A.poly(Array.from({length: 10}, (_, k) => { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? r * .45 : r; return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]; }), col);
            } else A.rr(x, y, w, h, 16, '#be185d', 'rgba(255,255,255,.25)', 1.5);
            if (i === cur.y * cols + cur.x) ring(A, x, y, w, h, 16);
          });
        }
      };
    }});

  /* 28. Simon */
  D({id: 'simon', name: 'Echo', kind: 'Memory', color: ['#22c55e', '#2563eb'], ico: 'M12 3a9 9 0 0 1 9 9h-9z M12 21a9 9 0 0 1-9-9h9z',
    goal: L => `Repeat a pattern of ${3 + L}`, how: 'Watch, then repeat with the arrows (or Y, B, A, X).',
    make(A) {
      const goal = 3 + A.lvl, seq = []; let len = Math.min(goal, 1 + Math.floor(A.lvl / 2)), phase = 'show', i = 0, t = .8, lit = -1, litT = 0, pos = 0;
      const PADS = [{d: 'up', b: 'y', c: '#4ade80', f: 330}, {d: 'right', b: 'b', c: '#f87171', f: 392}, {d: 'down', b: 'a', c: '#60a5fa', f: 494}, {d: 'left', b: 'x', c: '#fde047', f: 587}];
      while (seq.length < goal) seq.push(A.irnd(0, 3));
      return {
        update(dt) {
          litT -= dt; if (litT <= 0) lit = -1;
          const sp = Math.max(.28, .6 - A.lvl * .015);
          if (phase === 'show') { t -= dt; if (t <= 0) { if (i < len) { lit = seq[i]; litT = sp * .7; A.sfx(PADS[seq[i]].f); i++; t = sp; } else { phase = 'play'; pos = 0; } } }
          else {
            const k = PADS.findIndex(p => A.pressed(p.d) || A.pressed(p.b));
            if (k >= 0) { lit = k; litT = .2; A.sfx(PADS[k].f); if (k !== seq[pos]) return A.lose(`You reached ${len - 1}`); pos++; if (pos >= len) { A.score = len * 10; if (len >= goal) return A.win(); len++; phase = 'show'; i = 0; t = .9; } }
          }
          A.status = phase === 'show' ? `Watch · ${len} / ${goal}` : `Your turn · ${pos} / ${len}`;
        },
        draw() {
          const cx = A.W / 2, cy = 390;
          PADS.forEach((p, k) => { const v = DIRV[p.d], x = cx + v.x * 170, y = cy + v.y * 170; if (lit === k) { A.glow(p.c, 40); A.circ(x, y, 110, p.c); A.noglow(); } else A.circ(x, y, 110, p.c + '44', p.c, 3); });
          A.circ(cx, cy, 60, '#0b0b12', 'rgba(255,255,255,.2)', 2); A.txt(len, cx, cy + 2, 40, '#fff', 'center', 300);
        }
      };
    }});

  /* 29. Flood */
  D({id: 'flood', name: 'Flood', kind: 'Puzzle', color: ['#06b6d4', '#7e22ce'], ico: 'M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z',
    goal: L => { const n = Math.min(14, 7 + Math.floor(L / 2)); return `Fill a ${n} by ${n} board with one colour`; }, how: 'Left and right pick a colour, A pours it.',
    make(A) {
      const n = Math.min(14, 7 + Math.floor(A.lvl / 2)), COL = ['#fb7185', '#fbbf24', '#4ade80', '#38bdf8', '#a78bfa', '#f472b6'], b = Array.from({length: n * n}, () => A.irnd(0, 5));
      const region = bb => { const seen = new Uint8Array(n * n), q = [0], c = bb[0]; seen[0] = 1; while (q.length) { const k = q.pop(), x = k % n, y = Math.floor(k / n); [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => { const nx = x + dx, ny = y + dy, j = ny * n + nx; if (nx >= 0 && ny >= 0 && nx < n && ny < n && !seen[j] && bb[j] === c) { seen[j] = 1; q.push(j); } }); } return seen; };
      const pour = (bb, c) => { const r = region(bb); r.forEach((v, k) => { if (v) bb[k] = c; }); };
      const sim = b.slice(); let greedy = 0; while (region(sim).some(v => !v) && greedy < 200) { let best = -1, bc = 0; for (let c = 0; c < 6; c++) { if (c === sim[0]) continue; const t = sim.slice(); pour(t, c); const s = region(t).reduce((a, v) => a + v, 0); if (s > best) { best = s; bc = c; } } pour(sim, bc); greedy++; }
      const limit = greedy + Math.max(1, 5 - Math.floor(A.lvl / 4)); let moves = 0, pick = 0;
      return {
        update() {
          if (A.nav('left')) { pick = (pick + 5) % 6; A.sfx('move'); } if (A.nav('right')) { pick = (pick + 1) % 6; A.sfx('move'); }
          if (A.pressed('a') && pick !== b[0]) { pour(b, pick); moves++; A.sfx('blip'); if (region(b).every(Boolean)) { A.score = (limit - moves + 1) * 50; return A.win(`${moves} moves`); } if (moves >= limit) return A.lose('Out of moves'); }
          A.status = `${moves} / ${limit} moves`;
        },
        draw() {
          const C = Math.floor(520 / n), ox = (A.W - n * C) / 2, oy = 70;
          b.forEach((v, k) => { A.g.fillStyle = COL[v]; A.g.fillRect(ox + (k % n) * C, oy + Math.floor(k / n) * C, C + .5, C + .5); });
          A.rr(ox, oy, n * C, n * C, 6, null, 'rgba(255,255,255,.3)', 2);
          COL.forEach((c, i) => { const x = A.W / 2 + (i - 2.5) * 90, y = 650; A.circ(x, y, 30, c); if (i === pick) { A.glow('#fff', 16); A.circ(x, y, 38, null, '#fff', 4); A.noglow(); } });
        }
      };
    }});

  /* 30. Gems (match three) */
  D({id: 'gems', name: 'Gems', kind: 'Match three', color: ['#a855f7', '#0891b2'], ico: 'M6 4h12l3 5-9 11L3 9z M3 9h18 M9 4l3 5 3-5',
    goal: L => `Score ${600 + L * 150} in 20 moves`, how: 'Arrows move, A picks a gem, then an arrow swaps it.',
    make(A) {
      const N = 8, K = 6, COL = ['#fb7185', '#fbbf24', '#4ade80', '#38bdf8', '#c084fc', '#f8fafc'], target = 600 + A.lvl * 150;
      let b = [], cur = {x: 3, y: 3}, held = false, moves = 20, busy = 0, mark = null;
      const at = (x, y) => b[y * N + x];
      const matches = () => { const m = new Set(); for (let y = 0; y < N; y++) for (let x = 0; x < N - 2; x++) { const v = at(x, y); if (v >= 0 && v === at(x + 1, y) && v === at(x + 2, y)) [0, 1, 2].forEach(i => m.add(y * N + x + i)); } for (let x = 0; x < N; x++) for (let y = 0; y < N - 2; y++) { const v = at(x, y); if (v >= 0 && v === at(x, y + 1) && v === at(x, y + 2)) [0, 1, 2].forEach(i => m.add((y + i) * N + x)); } return m; };
      const swap = (i, j) => { [b[i], b[j]] = [b[j], b[i]]; };
      const anyMove = () => { for (let i = 0; i < N * N; i++) for (const j of [i + 1, i + N]) { if ((j === i + 1 && i % N === N - 1) || j >= N * N) continue; swap(i, j); const ok = matches().size > 0; swap(i, j); if (ok) return true; } return false; };
      const fill = () => { do { b = Array.from({length: N * N}, () => A.irnd(0, K - 1)); } while (matches().size || !anyMove()); };
      const settle = () => { const m = matches(); if (!m.size) { if (!anyMove()) fill(); return false; } A.score += m.size * 10; mark = m; return true; };
      const collapse = () => { mark.forEach(k => b[k] = -1); for (let x = 0; x < N; x++) { const col = []; for (let y = N - 1; y >= 0; y--) if (at(x, y) >= 0) col.push(at(x, y)); for (let y = N - 1, i = 0; y >= 0; y--, i++) b[y * N + x] = i < col.length ? col[i] : A.irnd(0, K - 1); } mark = null; };
      fill();
      return {
        update(dt) {
          A.status = `${A.score} / ${target} · ${moves} moves`;
          if (busy > 0) { busy -= dt; if (busy <= 0) { collapse(); if (settle()) { busy = .28; A.sfx('coin'); } else { if (A.score >= target) return A.win(); if (moves <= 0) return A.lose(`${A.score} points`); } } return; }
          if (!held) { cursorMove(A, cur, N, N); if (A.pressed('a')) { held = true; A.sfx('select'); } return; }
          if (A.pressed('a') || A.pressed('b')) { held = false; return; }
          const d = A.dir(); if (!d) return; const nx = cur.x + DIRV[d].x, ny = cur.y + DIRV[d].y; if (nx < 0 || ny < 0 || nx >= N || ny >= N) return;
          const i = cur.y * N + cur.x, j = ny * N + nx; swap(i, j); held = false;
          if (settle()) { moves--; cur = {x: nx, y: ny}; busy = .28; A.sfx('coin'); } else { swap(i, j); A.sfx('bad'); }
        },
        draw() {
          const C = 74, ox = (A.W - N * C) / 2, oy = 64;
          A.rr(ox - 8, oy - 8, N * C + 16, N * C + 16, 20, 'rgba(255,255,255,.05)');
          b.forEach((v, k) => { if (v < 0) return; const x = ox + (k % N) * C + C / 2, y = oy + Math.floor(k / N) * C + C / 2, r = C * .34, fl = mark && mark.has(k); if (fl) A.glow('#fff', 24); A.poly([[x, y - r], [x + r, y - r * .2], [x + r * .6, y + r], [x - r * .6, y + r], [x - r, y - r * .2]], COL[v]); A.noglow(); if (fl) A.circ(x, y, r * .5, '#fff'); });
          ring(A, ox + cur.x * C + 4, oy + cur.y * C + 4, C - 8, C - 8, 14);
          if (held) A.txt('Now press an arrow to swap', A.W / 2, A.H - 22, 18, '#fde68a', 'center', 600);
        }
      };
    }});
})();
