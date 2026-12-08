/* Arcade: board, word and brain games */
(() => {
  'use strict';
  const D = ARC.def;
  const DIRV = {up: {x: 0, y: -1}, down: {x: 0, y: 1}, left: {x: -1, y: 0}, right: {x: 1, y: 0}};
  const cursorMove = (A, c, cols, rows) => { const d = A.dir(); if (!d) return false; const nx = A.clamp(c.x + DIRV[d].x, 0, cols - 1), ny = A.clamp(c.y + DIRV[d].y, 0, rows - 1); if (nx === c.x && ny === c.y) return false; c.x = nx; c.y = ny; A.sfx('move'); return true; };
  const ring = (A, x, y, w, h, r = 12) => { A.glow('#fff', 14); A.rr(x - 3, y - 3, w + 6, h + 6, r, null, '#ffffff', 3); A.noglow(); };

  /* 31. Four in a row */
  D({id: 'four', name: 'Four in a Row', kind: 'Versus', color: ['#ef4444', '#ca8a04'], ico: 'M4 4h16v16H4z M8 8h.01 M12 8h.01 M16 8h.01 M8 12h.01 M12 12h.01 M12 16h.01',
    goal: L => `Beat the computer (thinks ${Math.min(6, 1 + Math.floor(L / 3))} moves ahead)`, how: 'Left and right pick a column, A drops your piece.',
    make(A) {
      const C = 7, R = 6, b = Array(C * R).fill(0), depth = Math.min(6, 1 + Math.floor(A.lvl / 3)), sloppy = Math.max(0, .45 - A.lvl * .05);
      let col = 3, turn = 1, wait = 0, drop = null, winLine = null;
      const top = (bb, c) => { for (let r = R - 1; r >= 0; r--) if (!bb[r * C + c]) return r; return -1; };
      const lines = []; for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) { const l = [0, 1, 2, 3].map(i => [r + dr * i, c + dc * i]); if (l.every(([y, x]) => y >= 0 && y < R && x >= 0 && x < C)) lines.push(l.map(([y, x]) => y * C + x)); }
      const winner = bb => { for (const l of lines) { const v = bb[l[0]]; if (v && l.every(k => bb[k] === v)) return {v, l}; } return null; };
      const score = bb => { let s = 0; for (const l of lines) { let a = 0, h = 0; l.forEach(k => { if (bb[k] === 2) a++; else if (bb[k] === 1) h++; }); if (a && h) continue; s += [0, 1, 6, 40, 10000][a] - [0, 1, 7, 50, 10000][h]; } return s; };
      const ORDER = [3, 2, 4, 1, 5, 0, 6];
      const mm = (bb, d, al, be, max) => { const w = winner(bb); if (w) return w.v === 2 ? 100000 + d : -100000 - d; if (!d || bb.every(Boolean)) return score(bb); let best = max ? -Infinity : Infinity; for (const c of ORDER) { const r = top(bb, c); if (r < 0) continue; bb[r * C + c] = max ? 2 : 1; const v = mm(bb, d - 1, al, be, !max); bb[r * C + c] = 0; if (max) { best = Math.max(best, v); al = Math.max(al, v); } else { best = Math.min(best, v); be = Math.min(be, v); } if (be <= al) break; } return best; };
      const cpuMove = () => { const ok = ORDER.filter(c => top(b, c) >= 0); if (Math.random() < sloppy) return A.pick(ok); let best = -Infinity, pick = ok[0]; for (const c of ok) { const r = top(b, c); b[r * C + c] = 2; const v = mm(b, depth - 1, -Infinity, Infinity, false); b[r * C + c] = 0; if (v > best) { best = v; pick = c; } } return pick; };
      const play = (c, who) => { const r = top(b, c); if (r < 0) return false; b[r * C + c] = who; drop = {k: r * C + c, t: .25}; A.sfx(who === 1 ? 'blip' : 'hit'); return true; };
      const after = () => { const w = winner(b); if (w) { winLine = w.l; return w.v === 1 ? A.win() : A.lose('The computer connected four'); } if (b.every(Boolean)) return A.lose('A draw'); return null; };
      return {
        update(dt) {
          if (drop) { drop.t -= dt; if (drop.t <= 0) drop = null; }
          if (turn === 1) { if (A.nav('left') && col > 0) { col--; A.sfx('move'); } if (A.nav('right') && col < C - 1) { col++; A.sfx('move'); } if ((A.pressed('a') || A.pressed('down')) && play(col, 1)) { turn = 2; wait = .45; after(); } }
          else { wait -= dt; if (wait <= 0) { play(cpuMove(), 2); turn = 1; after(); } }
          A.status = turn === 1 ? 'Your move' : 'Thinking…';
        },
        draw() {
          const S = 84, ox = (A.W - C * S) / 2, oy = 150;
          if (turn === 1) A.circ(ox + col * S + S / 2, oy - 50, 32, '#fb7185');
          A.rr(ox - 14, oy - 14, C * S + 28, R * S + 28, 26, '#1e3a8a');
          for (let k = 0; k < C * R; k++) { const x = ox + (k % C) * S + S / 2, yy = oy + Math.floor(k / C) * S + S / 2, v = b[k]; let y = yy; if (drop && drop.k === k) y = yy - drop.t / .25 * (yy - oy + 40); A.circ(x, yy, 32, '#0b1430'); if (v) { if (winLine && winLine.includes(k)) A.glow('#fff', 22); A.circ(x, y, 32, v === 1 ? '#fb7185' : '#fbbf24'); A.noglow(); } }
        }
      };
    }});

  /* 32. Reversi */
  D({id: 'reversi', name: 'Flip', kind: 'Versus', color: ['#16a34a', '#14532d'], ico: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 3a9 9 0 0 1 0 18z',
    goal: L => `Have more discs than the computer`, how: 'Arrows move, A places a disc. Trap the other colour to flip it.',
    make(A) {
      const N = 8, b = Array(64).fill(0), L = A.lvl; b[27] = b[36] = 2; b[28] = b[35] = 1;
      const WT = [100, -20, 10, 5, 5, 10, -20, 100, -20, -50, -2, -2, -2, -2, -50, -20, 10, -2, 1, 1, 1, 1, -2, 10, 5, -2, 1, 0, 0, 1, -2, 5, 5, -2, 1, 0, 0, 1, -2, 5, 10, -2, 1, 1, 1, 1, -2, 10, -20, -50, -2, -2, -2, -2, -50, -20, 100, -20, 10, 5, 5, 10, -20, 100];
      const flips = (bb, k, p) => { if (bb[k]) return []; const out = [], x = k % N, y = Math.floor(k / N); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const run = []; let nx = x + dx, ny = y + dy; while (nx >= 0 && ny >= 0 && nx < N && ny < N && bb[ny * N + nx] === 3 - p) { run.push(ny * N + nx); nx += dx; ny += dy; } if (run.length && nx >= 0 && ny >= 0 && nx < N && ny < N && bb[ny * N + nx] === p) out.push(...run); } return out; };
      const legal = (bb, p) => { const m = []; for (let k = 0; k < 64; k++) { const f = flips(bb, k, p); if (f.length) m.push({k, f}); } return m; };
      const apply = (bb, mv, p) => { bb[mv.k] = p; mv.f.forEach(i => bb[i] = p); };
      const evalB = bb => bb.reduce((s, v, i) => s + (v === 2 ? WT[i] : v === 1 ? -WT[i] : 0), 0) + (legal(bb, 2).length - legal(bb, 1).length) * 3;
      const search = (bb, d, p) => { const ms = legal(bb, p); if (!d || !ms.length) return evalB(bb); let best = p === 2 ? -Infinity : Infinity; for (const mv of ms) { const t = bb.slice(); apply(t, mv, p); const v = search(t, d - 1, 3 - p); best = p === 2 ? Math.max(best, v) : Math.min(best, v); } return best; };
      const cpu = () => { const ms = legal(b, 2); if (!ms.length) return null; if (L <= 2) return A.pick(ms); if (L <= 6) return ms.reduce((a, m) => (WT[m.k] + m.f.length > WT[a.k] + a.f.length ? m : a)); const d = L <= 12 ? 1 : L <= 17 ? 2 : 3; let best = -Infinity, pick = ms[0]; for (const mv of ms) { const t = b.slice(); apply(t, mv, 2); const v = search(t, d, 1); if (v > best) { best = v; pick = mv; } } return pick; };
      const cur = {x: 2, y: 3}; let turn = 1, wait = 0, note = '';
      const finish = () => { const me = b.filter(v => v === 1).length, it = b.filter(v => v === 2).length; A.score = me * 10; return me > it ? A.win(`${me} to ${it}`) : A.lose(me === it ? 'A draw' : `${me} to ${it}`); };
      return {
        update(dt) {
          const mine = legal(b, 1), theirs = legal(b, 2);
          if (!mine.length && !theirs.length) return finish();
          if (turn === 1) {
            if (!mine.length) { turn = 2; wait = .6; note = 'You have no move, so you pass'; return; }
            cursorMove(A, cur, N, N);
            if (A.pressed('a')) { const mv = mine.find(m => m.k === cur.y * N + cur.x); if (mv) { apply(b, mv, 1); A.sfx('blip'); turn = 2; wait = .5; note = ''; } else A.sfx('bad'); }
          } else { wait -= dt; if (wait <= 0) { const mv = cpu(); if (mv) { apply(b, mv, 2); A.sfx('hit'); } else note = 'The computer passes'; turn = 1; } }
          A.status = `You ${b.filter(v => v === 1).length} · Computer ${b.filter(v => v === 2).length}`;
        },
        draw() {
          const S = 72, ox = (A.W - N * S) / 2, oy = 66, mine = turn === 1 ? legal(b, 1) : [];
          A.rr(ox - 10, oy - 10, N * S + 20, N * S + 20, 20, '#14532d');
          for (let k = 0; k < 64; k++) { const x = ox + (k % N) * S, y = oy + Math.floor(k / N) * S; A.rr(x + 2, y + 2, S - 4, S - 4, 8, '#166534'); if (b[k]) A.circ(x + S / 2, y + S / 2, S * .38, b[k] === 1 ? '#111827' : '#f8fafc', b[k] === 1 ? '#475569' : null, 2); else if (mine.some(m => m.k === k)) A.circ(x + S / 2, y + S / 2, 6, 'rgba(255,255,255,.35)'); }
          if (turn === 1) ring(A, ox + cur.x * S + 2, oy + cur.y * S + 2, S - 4, S - 4, 8);
          A.txt('You play dark', ox - 120, 200, 18, 'rgba(255,255,255,.7)'); if (note) A.txt(note, A.W / 2, A.H - 22, 18, '#fde68a');
        }
      };
    }});

  /* 33. Pixels (nonogram) */
  D({id: 'pixels', name: 'Pixels', kind: 'Picture logic', color: ['#f97316', '#0f766e'], ico: 'M4 4h16v16H4z M4 9h16 M9 4v16 M11 11h3v3h-3z M16 6h2',
    goal: L => { const n = L <= 4 ? 5 : L <= 10 ? 7 : L <= 16 ? 9 : 11; return `${n} by ${n} picture`; }, how: 'Numbers say how many squares are filled in a row. A fills, B marks a cross.',
    make(A) {
      const n = A.lvl <= 4 ? 5 : A.lvl <= 10 ? 7 : A.lvl <= 16 ? 9 : 11, sol = Array.from({length: n * n}, () => Math.random() < .58 ? 1 : 0), st = new Uint8Array(n * n), cur = {x: 0, y: 0};
      const runs = a => { const r = []; let c = 0; a.forEach(v => { if (v) c++; else if (c) { r.push(c); c = 0; } }); if (c) r.push(c); return r.length ? r : [0]; };
      const row = (src, y) => [...Array(n).keys()].map(x => src[y * n + x] === 1 ? 1 : 0), col = (src, x) => [...Array(n).keys()].map(y => src[y * n + x] === 1 ? 1 : 0);
      const RC = [...Array(n).keys()].map(y => runs(row(sol, y))), CC = [...Array(n).keys()].map(x => runs(col(sol, x)));
      const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
      return {
        update() {
          cursorMove(A, cur, n, n); const i = cur.y * n + cur.x;
          if (A.pressed('a')) { st[i] = st[i] === 1 ? 0 : 1; A.sfx('blip'); }
          if (A.pressed('b') || A.pressed('x')) { st[i] = st[i] === 2 ? 0 : 2; A.sfx('move'); }
          const ok = [...Array(n).keys()].every(k => same(runs(row(st, k)), RC[k]) && same(runs(col(st, k)), CC[k]));
          A.status = `${st.filter(v => v === 1).length} filled`;
          if (ok) { A.score = n * 40; A.win(); }
        },
        draw() {
          const top = 170, left = 230, S = Math.min(48, Math.floor((A.H - top - 30) / n)), ox = left + (A.W - left - n * S) / 2 - 40, oy = top;
          for (let y = 0; y < n; y++) { const done = same(runs(row(st, y)), RC[y]); A.txt(RC[y].join('  '), ox - 16, oy + y * S + S / 2, 19, done ? 'rgba(255,255,255,.35)' : '#fff', 'right', 700); }
          for (let x = 0; x < n; x++) { const done = same(runs(col(st, x)), CC[x]); CC[x].forEach((v, k) => A.txt(v, ox + x * S + S / 2, oy - 18 - (CC[x].length - 1 - k) * 22, 19, done ? 'rgba(255,255,255,.35)' : '#fff', 'center', 700)); }
          for (let k = 0; k < n * n; k++) { const x = ox + (k % n) * S, y = oy + Math.floor(k / n) * S; A.rr(x + 2, y + 2, S - 4, S - 4, 6, st[k] === 1 ? '#fdba74' : 'rgba(255,255,255,.07)'); if (st[k] === 2) { A.line(x + S * .3, y + S * .3, x + S * .7, y + S * .7, 'rgba(255,255,255,.5)', 2); A.line(x + S * .7, y + S * .3, x + S * .3, y + S * .7, 'rgba(255,255,255,.5)', 2); } }
          for (let i = 5; i < n; i += 5) { A.line(ox + i * S, oy, ox + i * S, oy + n * S, 'rgba(255,255,255,.35)', 2); A.line(ox, oy + i * S, ox + n * S, oy + i * S, 'rgba(255,255,255,.35)', 2); }
          ring(A, ox + cur.x * S + 2, oy + cur.y * S + 2, S - 4, S - 4, 6);
        }
      };
    }});

  /* 34. Maze */
  D({id: 'maze', name: 'Maze', kind: 'Puzzle', color: ['#6366f1', '#0f172a'], ico: 'M4 4h16v16H4z M8 4v8h4 M16 8v12 M8 16h4',
    goal: L => `Find the exit in ${Math.round((11 + L * 2) * (7 + L) * .45)} seconds`, how: 'Arrows walk. Reach the glowing square.',
    make(A) {
      const cw = Math.min(41, 11 + A.lvl * 2), ch = Math.min(21, 7 + A.lvl), open = Array.from({length: ch}, () => new Uint8Array(cw)), seen = Array.from({length: ch}, () => new Uint8Array(cw));
      const MV = [[0, -1, 1, 4], [1, 0, 2, 8], [0, 1, 4, 1], [-1, 0, 8, 2]], st = [[0, 0]]; seen[0][0] = 1;
      while (st.length) { const [x, y] = st[st.length - 1], n = A.shuffle(MV.slice()).find(([dx, dy]) => x + dx >= 0 && y + dy >= 0 && x + dx < cw && y + dy < ch && !seen[y + dy][x + dx]); if (!n) { st.pop(); continue; } const [dx, dy, b, o] = n; open[y][x] |= b; open[y + dy][x + dx] |= o; seen[y + dy][x + dx] = 1; st.push([x + dx, y + dy]); }
      const me = {x: 0, y: 0}, trail = new Set(['0,0']), limit = Math.round(cw * ch * .45); let left = limit;
      const BIT = {up: 1, right: 2, down: 4, left: 8};
      return {
        update(dt) {
          left -= dt; if (left <= 0) return A.lose('Out of time');
          const d = A.dir(); if (d && open[me.y][me.x] & BIT[d]) { me.x += DIRV[d].x; me.y += DIRV[d].y; trail.add(me.x + ',' + me.y); A.sfx('move'); }
          if (me.x === cw - 1 && me.y === ch - 1) { A.score = Math.round(left * 10); return A.win(`${Math.round(limit - left)} seconds`); }
          A.status = `${Math.ceil(left)} s left`;
        },
        draw() {
          const C = Math.min(56, Math.floor(1180 / cw), Math.floor(620 / ch)), ox = (A.W - cw * C) / 2, oy = 64 + (620 - ch * C) / 2;
          trail.forEach(k => { const [x, y] = k.split(',').map(Number); A.rr(ox + x * C + C * .3, oy + y * C + C * .3, C * .4, C * .4, 4, 'rgba(129,140,248,.35)'); });
          A.glow('#a5b4fc', 24); A.rr(ox + (cw - 1) * C + 4, oy + (ch - 1) * C + 4, C - 8, C - 8, 6, '#a5b4fc'); A.noglow();
          A.g.strokeStyle = 'rgba(226,232,240,.8)'; A.g.lineWidth = 3; A.g.lineCap = 'round'; A.g.beginPath();
          for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const X = ox + x * C, Y = oy + y * C; if (!(open[y][x] & 1)) { A.g.moveTo(X, Y); A.g.lineTo(X + C, Y); } if (!(open[y][x] & 8)) { A.g.moveTo(X, Y); A.g.lineTo(X, Y + C); } if (y === ch - 1) { A.g.moveTo(X, Y + C); A.g.lineTo(X + C, Y + C); } if (x === cw - 1) { A.g.moveTo(X + C, Y); A.g.lineTo(X + C, Y + C); } }
          A.g.stroke();
          A.glow('#fde68a', 16); A.circ(ox + me.x * C + C / 2, oy + me.y * C + C / 2, C * .3, '#fde68a'); A.noglow();
        }
      };
    }});

  /* 35. Pipes */
  D({id: 'pipes', name: 'Pipes', kind: 'Puzzle', color: ['#0ea5e9', '#155e75'], ico: 'M4 8h8v8h8 M4 6v4 M20 14v4',
    goal: L => { const n = L <= 3 ? 4 : L <= 8 ? 5 : L <= 13 ? 6 : L <= 17 ? 7 : 8; return `Connect every pipe on a ${n} by ${n} grid`; }, how: 'Arrows move, A turns a piece, B turns it back.',
    make(A) {
      const n = A.lvl <= 3 ? 4 : A.lvl <= 8 ? 5 : A.lvl <= 13 ? 6 : A.lvl <= 17 ? 7 : 8, m = new Uint8Array(n * n), src = Math.floor(n / 2) * n + Math.floor(n / 2);
      const MV = [[0, -1, 1, 4], [1, 0, 2, 8], [0, 1, 4, 1], [-1, 0, 8, 2]], seen = new Uint8Array(n * n), fr = [src]; seen[src] = 1;
      while (fr.length) { const i = A.irnd(0, fr.length - 1), k = fr[i], x = k % n, y = Math.floor(k / n); const opts = MV.filter(([dx, dy]) => x + dx >= 0 && y + dy >= 0 && x + dx < n && y + dy < n && !seen[(y + dy) * n + x + dx]); if (!opts.length) { fr.splice(i, 1); continue; } const [dx, dy, b, o] = A.pick(opts), j = (y + dy) * n + x + dx; m[k] |= b; m[j] |= o; seen[j] = 1; fr.push(j); }
      const rot = v => ((v << 1) | (v >> 3)) & 15, rotBack = v => ((v >> 1) | ((v & 1) << 3)) & 15;
      for (let k = 0; k < n * n; k++) for (let r = A.irnd(0, 3); r > 0; r--) m[k] = rot(m[k]);
      const cur = {x: 0, y: 0}; let moves = 0;
      const lit = () => { const on = new Uint8Array(n * n), q = [src]; on[src] = 1; let clean = true; while (q.length) { const k = q.pop(), x = k % n, y = Math.floor(k / n); for (const [dx, dy, b, o] of MV) { if (!(m[k] & b)) continue; const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= n || ny >= n) { clean = false; continue; } const j = ny * n + nx; if (!(m[j] & o)) { clean = false; continue; } if (!on[j]) { on[j] = 1; q.push(j); } } } return {on, clean}; };
      return {
        update() {
          cursorMove(A, cur, n, n); const k = cur.y * n + cur.x;
          if (A.pressed('a')) { m[k] = rot(m[k]); moves++; A.sfx('blip'); } if (A.pressed('b')) { m[k] = rotBack(m[k]); moves++; A.sfx('blip'); }
          const {on, clean} = lit(), cnt = on.reduce((s, v) => s + v, 0); A.status = `${cnt} / ${n * n} connected`;
          if (cnt === n * n && clean) { A.score = Math.max(50, n * 100 - moves * 3); A.win(`${moves} turns`); }
        },
        draw() {
          const S = Math.floor(600 / n), ox = (A.W - n * S) / 2, oy = 70, {on} = lit();
          for (let k = 0; k < n * n; k++) {
            const x = ox + (k % n) * S, y = oy + Math.floor(k / n) * S, c = x + S / 2, d = y + S / 2, col = on[k] ? '#67e8f9' : 'rgba(226,232,240,.5)';
            A.rr(x + 3, y + 3, S - 6, S - 6, 10, 'rgba(255,255,255,.05)');
            if (on[k]) A.glow('#22d3ee', 14);
            if (m[k] & 1) A.line(c, d, c, y + 3, col, S * .16); if (m[k] & 2) A.line(c, d, x + S - 3, d, col, S * .16); if (m[k] & 4) A.line(c, d, c, y + S - 3, col, S * .16); if (m[k] & 8) A.line(c, d, x + 3, d, col, S * .16);
            A.noglow(); A.circ(c, d, S * (k === src ? .2 : .1), k === src ? '#0891b2' : col);
          }
          ring(A, ox + cur.x * S + 3, oy + cur.y * S + 3, S - 6, S - 6, 10);
        }
      };
    }});

  /* 36. Quick maths */
  D({id: 'sprint', name: 'Quick Maths', kind: 'Brain', color: ['#eab308', '#9a3412'], ico: 'M5 7h6 M8 4v6 M14 7h5 M5 17h6 M14 15l4 4 M18 15l-4 4',
    goal: L => `Get 8 of 10 right`, how: 'Pick the answer with the arrow that points at it (or Y, B, A, X).',
    make(A) {
      const L = A.lvl, per = Math.max(3, 8 - L * .25); let q = null, n = 0, right = 0, t = per, flash = 0, flashOk = false;
      const make = () => {
        let a, b, op, ans;
        const r = (x, y) => A.irnd(x, y);
        if (L <= 4) { op = A.pick(['+', '−']); a = r(2, 10 + L * 3); b = r(1, 10 + L * 2); if (op === '−' && b > a) [a, b] = [b, a]; }
        else if (L <= 9) { op = A.pick(['+', '−', '×']); if (op === '×') { a = r(2, 9); b = r(2, 9); } else { a = r(10, 60 + L * 4); b = r(5, 40); if (op === '−' && b > a) [a, b] = [b, a]; } }
        else if (L <= 15) { op = A.pick(['×', '÷', '+', '−']); if (op === '×') { a = r(3, 12); b = r(6, 15); } else if (op === '÷') { b = r(2, 12); a = b * r(2, 12); } else { a = r(40, 300); b = r(20, 200); if (op === '−' && b > a) [a, b] = [b, a]; } }
        else { op = A.pick(['×', '÷', '%']); if (op === '×') { a = r(11, 25); b = r(11, 25); } else if (op === '÷') { b = r(6, 19); a = b * r(6, 19); } else { b = A.pick([10, 20, 25, 50, 75]); a = A.pick([40, 80, 120, 200, 360, 400, 600]); } }
        ans = op === '+' ? a + b : op === '−' ? a - b : op === '×' ? a * b : op === '÷' ? a / b : a * b / 100;
        const text = op === '%' ? `${b}% of ${a}` : `${a} ${op} ${b}`;
        const opts = new Set([ans]); while (opts.size < 4) { const d = A.pick([1, 2, 3, 5, 10, b, -1, -2, -10, -b]); const v = ans + d * (Math.random() < .5 ? 1 : -1); if (v >= 0 && Number.isInteger(v)) opts.add(v); }
        q = {text, ans, opts: A.shuffle([...opts])}; t = per;
      };
      make();
      const KEYS = [['up', 'y'], ['right', 'b'], ['down', 'a'], ['left', 'x']];
      const answer = k => { const ok = k >= 0 && q.opts[k] === q.ans; if (ok) { right++; A.score += Math.ceil(t * 10); A.sfx('coin'); } else A.sfx('bad'); flash = .5; flashOk = ok; n++; if (n >= 10) return right >= 8 ? A.win(`${right} of 10`) : A.lose(`${right} of 10`); make(); };
      return {
        update(dt) {
          flash -= dt; t -= dt; if (t <= 0) return answer(-1);
          const k = KEYS.findIndex(([d, b]) => A.pressed(d) || A.pressed(b)); if (k >= 0) answer(k);
          A.status = `Question ${Math.min(10, n + 1)} of 10 · ${right} right`;
        },
        draw() {
          const cx = A.W / 2, cy = 400;
          A.txt(q.text, cx, 140, 64, '#fff', 'center', 300);
          A.rr(cx - 200, 200, 400, 8, 4, 'rgba(255,255,255,.1)'); A.rr(cx - 200, 200, 400 * Math.max(0, t / per), 8, 4, t < 2 ? '#fb7185' : '#fde047');
          [[0, -150], [230, 0], [0, 150], [-230, 0]].forEach(([dx, dy], k) => { A.rr(cx + dx - 100, cy + dy - 46, 200, 92, 26, 'rgba(255,255,255,.08)', 'rgba(255,255,255,.2)', 1.5); A.txt(q.opts[k], cx + dx, cy + dy + 2, 38, '#fff', 'center', 600); A.txt(['▲ Y', '▶ B', '▼ A', '◀ X'][k], cx + dx, cy + dy + 62, 14, 'rgba(255,255,255,.45)', 'center', 600); });
          if (flash > 0) A.txt(flashOk ? 'Right' : 'Wrong', cx, cy, 34, flashOk ? '#4ade80' : '#fb7185', 'center', 800);
        }
      };
    }});

  /* 37. Words */
  const WORDS = 'moon star rain wind fire snow tree lake gold milk song ship bird leaf rose wolf city road door page time mind book note hope clue team gate wall coin cake game face hand view card film home blue lamp desk ' +
    'river cloud bread storm light horse plant sugar apple music dream ocean brain stone night beach magic smile tiger train phone heart space earth spice honey pilot movie bread ' +
    'planet bridge castle garden winter summer friend market rocket silver forest orange coffee island nature camera pencil window sunset museum player doctor ' +
    'library diamond kitchen weather balloon morning journey picture concert holiday chicken science blanket captain rainbow pyramid volcano lantern ' +
    'mountain elephant sandwich hospital computer starship treasure football airplane dinosaur festival notebook umbrella universe calendar keyboard ' +
    'adventure astronaut chocolate furniture telescope breakfast butterfly waterfall newspaper president sunflower crocodile';
  const BYLEN = {}; WORDS.split(/\s+/).filter(Boolean).forEach(w => (BYLEN[w.length] = BYLEN[w.length] || []).push(w));
  D({id: 'words', name: 'Words', kind: 'Word guess', color: ['#fb7185', '#4c1d95'], ico: 'M4 18h3 M9 18h3 M14 18h3 M19 18h1 M7 6l3 8 3-8',
    goal: L => `Guess a ${Math.min(9, 4 + Math.floor((L - 1) / 3))}-letter word`, how: 'Arrows pick a letter, A guesses it. Six wrong letters and the flower loses every petal.',
    make(A) {
      const len = Math.min(9, 4 + Math.floor((A.lvl - 1) / 3)), word = A.pick(BYLEN[len] || BYLEN[5]).toUpperCase(), ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''), used = new Set(), cols = 9, cur = {x: 0, y: 0};
      let wrong = 0;
      return {
        update() {
          cursorMove(A, cur, cols, 3); if (cur.y * cols + cur.x >= 26) cur.x = 26 - cur.y * cols - 1;
          if (A.pressed('a')) { const ch = ABC[cur.y * cols + cur.x]; if (!ch || used.has(ch)) return; used.add(ch); if (word.includes(ch)) A.sfx('coin'); else { wrong++; A.sfx('bad'); } if ([...word].every(c => used.has(c))) { A.score = (6 - wrong) * 50 + len * 10; return A.win(`The word was ${word}`); } if (wrong >= 6) return A.lose(`The word was ${word}`); }
          A.status = `${6 - wrong} petals left`;
        },
        draw() {
          const fx = 240, fy = 280; A.line(fx, fy, fx, fy + 220, '#4ade80', 6);
          for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; if (i >= wrong) A.circ(fx + Math.cos(a) * 46, fy + Math.sin(a) * 46, 34, '#f9a8d4'); }
          A.circ(fx, fy, 30, '#fde047');
          [...word].forEach((c, i) => { const x = 700 + (i - (len - 1) / 2) * 70, y = 230; A.line(x - 26, y + 34, x + 26, y + 34, 'rgba(255,255,255,.7)', 4); if (used.has(c)) A.txt(c, x, y, 50, '#fff', 'center', 700); });
          ABC.forEach((c, i) => { const x = 700 + (i % cols - 4) * 70, y = 430 + Math.floor(i / cols) * 76, u = used.has(c); A.rr(x - 28, y - 30, 56, 60, 14, u ? (word.includes(c) ? 'rgba(74,222,128,.35)' : 'rgba(255,255,255,.04)') : 'rgba(255,255,255,.1)'); A.txt(c, x, y + 1, 28, u && !word.includes(c) ? 'rgba(255,255,255,.25)' : '#fff', 'center', 700); if (i === cur.y * cols + cur.x) ring(A, x - 28, y - 30, 56, 60, 14); });
        }
      };
    }});
})();
