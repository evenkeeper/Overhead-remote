/* Arcade: action games */
(() => {
  'use strict';
  const D = ARC.def, P = ARC.PAL;
  const DIRV = {up: {x: 0, y: -1}, down: {x: 0, y: 1}, left: {x: -1, y: 0}, right: {x: 1, y: 0}};

  /* 1. Snake */
  D({id: 'snake', name: 'Snake', kind: 'Classic', color: ['#22c55e', '#0f766e'], ico: 'M4 17h7a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h9 M19 5h.01',
    goal: L => `Eat ${5 + L} apples`, how: 'Arrows steer. Don’t hit the walls, rocks or yourself.',
    make(A) {
      const C = 34, cols = 35, rows = 18, ox = (A.W - cols * C) / 2, oy = 58, need = 5 + A.lvl, rate = Math.max(.055, .15 - A.lvl * .0045);
      let sn = [{x: 8, y: 9}, {x: 7, y: 9}, {x: 6, y: 9}], dir = {x: 1, y: 0}, q = [], t = 0, eaten = 0, food = null;
      const rocks = [], occ = (x, y) => sn.some(s => s.x === x && s.y === y) || rocks.some(r => r.x === x && r.y === y);
      for (let i = 0; i < (A.lvl - 1) * 2 && rocks.length < 40; i++) { const x = A.irnd(1, cols - 2), y = A.irnd(1, rows - 2); if (y === 9 && x < 16) continue; if (!occ(x, y)) rocks.push({x, y}); }
      const place = () => { let x, y, n = 0; do { x = A.irnd(0, cols - 1); y = A.irnd(0, rows - 1); } while (occ(x, y) && ++n < 800); food = {x, y}; };
      place(); A.status = `0 / ${need}`;
      return {
        update(dt) {
          const d = A.dir();
          if (d) { const v = DIRV[d], last = q.length ? q[q.length - 1] : dir; if (!(v.x === -last.x && v.y === -last.y) && !(v.x === last.x && v.y === last.y) && q.length < 3) q.push(v); }
          t += dt; if (t < rate) return; t -= rate;
          if (q.length) dir = q.shift();
          const h = {x: sn[0].x + dir.x, y: sn[0].y + dir.y};
          if (h.x < 0 || h.y < 0 || h.x >= cols || h.y >= rows || rocks.some(r => r.x === h.x && r.y === h.y) || sn.slice(0, -1).some(s => s.x === h.x && s.y === h.y)) { A.sfx('hit'); return A.lose('You crashed'); }
          sn.unshift(h);
          if (h.x === food.x && h.y === food.y) { eaten++; A.score = eaten * 10; A.sfx('coin'); A.status = `${eaten} / ${need}`; if (eaten >= need) return A.win(); place(); } else sn.pop();
        },
        draw() {
          A.rr(ox - 6, oy - 6, cols * C + 12, rows * C + 12, 20, 'rgba(255,255,255,.04)', 'rgba(255,255,255,.1)', 1.5);
          rocks.forEach(r => A.rr(ox + r.x * C + 3, oy + r.y * C + 3, C - 6, C - 6, 8, '#475569'));
          A.glow('#fb7185', 18); A.circ(ox + food.x * C + C / 2, oy + food.y * C + C / 2, C * .34, '#fb7185'); A.noglow();
          sn.forEach((s, i) => A.rr(ox + s.x * C + 2, oy + s.y * C + 2, C - 4, C - 4, 10, i === 0 ? '#bbf7d0' : `hsl(${150 - i * 1.5},70%,${55 - Math.min(20, i)}%)`));
        }
      };
    }});

  /* 2. Bricks */
  D({id: 'bricks', name: 'Bricks', kind: 'Breakout', color: ['#f97316', '#be123c'], ico: 'M3 5h5v3H3z M10 5h5v3h-5z M17 5h4v3h-4z M5 10h5v3H5z M12 10h5v3h-5z M9 20h6 M12 16h.01',
    goal: L => 'Break every brick', how: 'Left and right move. A launches the ball. Three balls.',
    make(A) {
      const L = A.lvl, cols = 12, rows = Math.min(8, 4 + Math.floor(L / 3)), bw = 92, bh = 26, gap = 6, ox = (A.W - (cols * bw + (cols - 1) * gap)) / 2, oy = 86, pat = (L - 1) % 5;
      const cols8 = ['#fb7185', '#fb923c', '#fbbf24', '#a3e635', '#4ade80', '#2dd4bf', '#60a5fa', '#a78bfa'], bricks = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const keep = pat === 0 || (pat === 1 && (r + c) % 2 === 0) || (pat === 2 && Math.abs(c - 5.5) <= r + .5) || (pat === 3 && c % 3 !== 1) || (pat === 4 && Math.abs(c - 5.5) + Math.abs(r - (rows - 1) / 2) <= 5.5);
        if (keep) bricks.push({x: ox + c * (bw + gap), y: oy + r * (bh + gap), w: bw, h: bh, hp: L >= 4 && r < Math.floor(L / 4) ? 2 : 1, c: cols8[r % 8]});
      }
      const pad = {w: Math.max(110, 180 - L * 3), x: A.W / 2, y: 662}, sp = 440 + L * 14;
      let ball = {x: 0, y: 0, vx: 0, vy: 0, r: 9}, stuck = true, lives = 3;
      const status = () => A.status = `${bricks.length} bricks · ${'● '.repeat(lives).trim()}`;
      status();
      return {
        update(dt) {
          const mv = (A.held('right') ? 1 : 0) - (A.held('left') ? 1 : 0);
          pad.x = A.clamp(pad.x + mv * 860 * dt, pad.w / 2 + 10, A.W - pad.w / 2 - 10);
          if (stuck) { ball.x = pad.x; ball.y = pad.y - 20; if (A.pressed('a') || A.pressed('up')) { stuck = false; const a = A.rnd(-.5, .5); ball.vx = sp * Math.sin(a); ball.vy = -sp * Math.cos(a); A.sfx('blip'); } return; }
          for (let s = 0; s < 4; s++) {
            const h = dt / 4; ball.x += ball.vx * h; ball.y += ball.vy * h;
            if (ball.x < ball.r) { ball.x = ball.r; ball.vx = Math.abs(ball.vx); }
            if (ball.x > A.W - ball.r) { ball.x = A.W - ball.r; ball.vx = -Math.abs(ball.vx); }
            if (ball.y < 60 + ball.r) { ball.y = 60 + ball.r; ball.vy = Math.abs(ball.vy); }
            if (ball.vy > 0 && ball.y + ball.r >= pad.y && ball.y < pad.y + 16 && Math.abs(ball.x - pad.x) < pad.w / 2 + ball.r) {
              const k = A.clamp((ball.x - pad.x) / (pad.w / 2), -1, 1), a = k * 1.05, v = Math.min(820, Math.hypot(ball.vx, ball.vy) * 1.01);
              ball.vx = v * Math.sin(a); ball.vy = -v * Math.cos(a); ball.y = pad.y - ball.r; A.sfx('blip');
            }
            for (let i = 0; i < bricks.length; i++) {
              const b = bricks[i], cx = A.clamp(ball.x, b.x, b.x + b.w), cy = A.clamp(ball.y, b.y, b.y + b.h);
              if ((ball.x - cx) ** 2 + (ball.y - cy) ** 2 > ball.r * ball.r) continue;
              const ox2 = Math.min(ball.x + ball.r - b.x, b.x + b.w - (ball.x - ball.r)), oy2 = Math.min(ball.y + ball.r - b.y, b.y + b.h - (ball.y - ball.r));
              if (ox2 < oy2) ball.vx = -ball.vx; else ball.vy = -ball.vy;
              if (--b.hp <= 0) { bricks.splice(i, 1); A.score += 10; } else A.score += 5;
              A.sfx('hit'); status(); break;
            }
          }
          if (!bricks.length) return A.win();
          if (ball.y > A.H + 30) { lives--; A.sfx('bad'); if (lives <= 0) return A.lose('Out of balls'); stuck = true; status(); }
        },
        draw() {
          bricks.forEach(b => { A.rr(b.x, b.y, b.w, b.h, 8, b.c); if (b.hp > 1) A.rr(b.x + 3, b.y + 3, b.w - 6, b.h - 6, 6, null, 'rgba(255,255,255,.8)', 2); });
          A.glow('#a99cff', 20); A.rr(pad.x - pad.w / 2, pad.y, pad.w, 14, 7, '#e9e5ff'); A.circ(ball.x, ball.y, ball.r, '#ffffff'); A.noglow();
        }
      };
    }});

  /* 3. Pong */
  D({id: 'pong', name: 'Paddle', kind: 'Versus', color: ['#38bdf8', '#4338ca'], ico: 'M4 6v8 M20 10v8 M12 12h.01 M12 3v2 M12 19v2',
    goal: L => 'First to 5 points', how: 'Up and down move your paddle on the left.',
    make(A) {
      const L = A.lvl, top = 70, bot = 700, ph = 120, cpuSp = 290 + L * 26;
      const me = {y: 385}, cpu = {y: 385}; let ball, ps = 0, cs = 0, wait = 1;
      const serve = dir => { const a = A.rnd(-.5, .5); const v = 430 + L * 12; ball = {x: A.W / 2, y: 385, vx: dir * v * Math.cos(a), vy: v * Math.sin(a)}; wait = .9; };
      serve(1); A.status = '0 : 0';
      return {
        update(dt) {
          me.y = A.clamp(me.y + ((A.held('down') ? 1 : 0) - (A.held('up') ? 1 : 0)) * 640 * dt, top + ph / 2, bot - ph / 2);
          const target = ball.vx > 0 ? ball.y + Math.sin(performance.now() / 300) * (60 - L * 2) : 385;
          cpu.y = A.clamp(cpu.y + A.clamp(target - cpu.y, -cpuSp * dt, cpuSp * dt), top + ph / 2, bot - ph / 2);
          if (wait > 0) { wait -= dt; return; }
          ball.x += ball.vx * dt; ball.y += ball.vy * dt;
          if (ball.y < top + 10) { ball.y = top + 10; ball.vy = Math.abs(ball.vy); A.sfx('blip'); }
          if (ball.y > bot - 10) { ball.y = bot - 10; ball.vy = -Math.abs(ball.vy); A.sfx('blip'); }
          const bounce = (p, x, dir) => { const k = A.clamp((ball.y - p.y) / (ph / 2), -1, 1), v = Math.min(1150, Math.hypot(ball.vx, ball.vy) * 1.05); ball.vx = dir * v * Math.cos(k * .9); ball.vy = v * Math.sin(k * .9); ball.x = x; A.sfx('hit'); };
          if (ball.vx < 0 && ball.x < 76 && ball.x > 40 && Math.abs(ball.y - me.y) < ph / 2 + 10) bounce(me, 76, 1);
          if (ball.vx > 0 && ball.x > A.W - 76 && ball.x < A.W - 40 && Math.abs(ball.y - cpu.y) < ph / 2 + 10) bounce(cpu, A.W - 76, -1);
          if (ball.x < -20) { cs++; A.sfx('bad'); if (cs >= 5) return A.lose(`${ps} : ${cs}`); serve(-1); }
          if (ball.x > A.W + 20) { ps++; A.score = ps * 100; A.sfx('coin'); if (ps >= 5) return A.win(`${ps} : ${cs}`); serve(1); }
          A.status = `${ps} : ${cs}`;
        },
        draw() {
          for (let y = top; y < bot; y += 28) A.rr(A.W / 2 - 2, y, 4, 14, 2, 'rgba(255,255,255,.14)');
          A.txt(ps, A.W / 2 - 80, 120, 64, 'rgba(255,255,255,.25)', 'center', 300); A.txt(cs, A.W / 2 + 80, 120, 64, 'rgba(255,255,255,.25)', 'center', 300);
          A.glow('#7dd3fc', 18); A.rr(48, me.y - ph / 2, 16, ph, 8, '#e0f2fe'); A.rr(A.W - 64, cpu.y - ph / 2, 16, ph, 8, '#c7d2fe'); A.circ(ball.x, ball.y, 10, '#fff'); A.noglow();
        }
      };
    }});

  /* 4. Glide */
  D({id: 'glide', name: 'Glide', kind: 'Flying', color: ['#fde047', '#f97316'], ico: 'M4 12c3-4 7-4 10 0 M14 12l6-3 M9 12v4 M20 9h.01',
    goal: L => `Fly through ${5 + L * 2} gates`, how: 'Tap A or Up to flap.',
    make(A) {
      const L = A.lvl, need = 5 + L * 2, gapH = Math.max(150, 230 - L * 4), sp = 230 + L * 8;
      const b = {x: 300, y: 360, vy: 0}; const pipes = []; let t = .6, passed = 0, started = false;
      A.status = `0 / ${need}`;
      return {
        update(dt) {
          if (A.pressed('a') || A.pressed('up')) { b.vy = -470; started = true; A.sfx('jump'); }
          if (!started) return;
          b.vy += 1450 * dt; b.y += b.vy * dt;
          t -= dt; if (t <= 0) { t = 1.55 - Math.min(.4, L * .015); pipes.push({x: A.W + 40, gy: A.rnd(140, 600 - gapH), done: false}); }
          pipes.forEach(p => { p.x -= sp * dt; if (!p.done && p.x + 40 < b.x) { p.done = true; passed++; A.score = passed * 10; A.sfx('coin'); } });
          while (pipes.length && pipes[0].x < -100) pipes.shift();
          A.status = `${passed} / ${need}`;
          if (passed >= need) return A.win();
          if (b.y < 60 || b.y > A.H - 20) { A.sfx('hit'); return A.lose('You hit the edge'); }
          for (const p of pipes) if (b.x + 16 > p.x && b.x - 16 < p.x + 80 && (b.y - 14 < p.gy || b.y + 14 > p.gy + gapH)) { A.sfx('hit'); return A.lose('You hit a gate'); }
        },
        draw() {
          pipes.forEach(p => { A.rr(p.x, 0, 80, p.gy, 14, 'rgba(94,234,212,.85)'); A.rr(p.x, p.gy + gapH, 80, A.H, 14, 'rgba(94,234,212,.85)'); });
          A.glow('#fde047', 20); A.circ(b.x, b.y, 17, '#fde047'); A.noglow();
          A.circ(b.x + 7, b.y - 5, 4, '#111'); A.poly([[b.x + 14, b.y], [b.x + 26, b.y + 3], [b.x + 14, b.y + 7]], '#fb923c');
          if (!started) A.txt('Press A to start', A.W / 2, 360, 30, '#fff', 'center', 600);
        }
      };
    }});

  /* 5. Dash */
  D({id: 'dash', name: 'Dash', kind: 'Runner', color: ['#a78bfa', '#db2777'], ico: 'M13 4a2 2 0 1 0 0 .01 M9 20l3-6 3 2v4 M6 12l3-3h5l3 3',
    goal: L => `Run ${300 + L * 120} metres`, how: 'A or Up jumps. Hold it to jump higher.',
    make(A) {
      const L = A.lvl, gy = 560, need = 300 + L * 120, p = {x: 220, y: gy - 56, vy: 0, on: true};
      const obs = []; let dist = 0, t = 1, sp = 420 + L * 16;
      return {
        update(dt) {
          sp += dt * 6; dist += sp * dt / 10; A.score = Math.floor(dist); A.status = `${Math.floor(dist)} / ${need} m`;
          if ((A.pressed('a') || A.pressed('up')) && p.on) { p.vy = -900; p.on = false; A.sfx('jump'); }
          p.vy += (A.held('a') || A.held('up')) && p.vy < 0 ? 1900 * dt : 3200 * dt; p.y += p.vy * dt;
          if (p.y >= gy - 56) { p.y = gy - 56; p.vy = 0; p.on = true; }
          t -= dt; if (t <= 0) { const fly = L >= 5 && Math.random() < .25; obs.push(fly ? {x: A.W + 20, y: gy - 150, w: 70, h: 26} : {x: A.W + 20, y: 0, w: A.irnd(28, 56), h: A.irnd(40, Math.min(100, 60 + L * 3))}); const last = obs[obs.length - 1]; if (!fly) last.y = gy - last.h; t = A.rnd(.75, 1.5) * 420 / sp + .25; }
          obs.forEach(o => o.x -= sp * dt); while (obs.length && obs[0].x < -100) obs.shift();
          const me = {x: p.x + 6, y: p.y + 4, w: 34, h: 50};
          if (obs.some(o => A.hit(me, o))) { A.sfx('hit'); return A.lose(`You ran ${Math.floor(dist)} m`); }
          if (dist >= need) return A.win(`${need} m`);
        },
        draw() {
          A.line(0, gy, A.W, gy, 'rgba(255,255,255,.3)', 2);
          for (let i = 0; i < 18; i++) { const x = ((i * 90 - dist * 10 * .6) % (A.W + 90) + A.W + 90) % (A.W + 90) - 45; A.rr(x, gy + 18, 40, 4, 2, 'rgba(255,255,255,.1)'); }
          obs.forEach(o => A.rr(o.x, o.y, o.w, o.h, 8, '#f472b6'));
          A.glow('#c4b5fd', 18); A.rr(p.x, p.y, 46, 56, 14, '#ede9fe'); A.noglow(); A.circ(p.x + 33, p.y + 18, 4, '#1e1b4b');
        }
      };
    }});

  /* 6. Drift (rocks in space) */
  D({id: 'drift', name: 'Drift', kind: 'Space shooter', color: ['#6366f1', '#0ea5e9'], ico: 'M12 3l5 16-5-3-5 3z M4 6h.01 M20 8h.01 M18 20h.01',
    goal: L => `Clear ${2 + Math.ceil(L / 2)} big rocks and every piece`, how: 'Left and right turn, Up thrusts, A fires.',
    make(A) {
      const L = A.lvl, ship = {x: A.W / 2, y: 390, a: -Math.PI / 2, vx: 0, vy: 0, inv: 2}, shots = [], rocks = []; let cd = 0, lives = 3;
      const addRock = (x, y, s) => { const a = A.rnd(0, 6.28), v = A.rnd(40, 70 + L * 6) * (4 - s) * .7; rocks.push({x, y, s, r: [0, 18, 32, 56][s], vx: Math.cos(a) * v, vy: Math.sin(a) * v, rot: A.rnd(0, 6), k: Array.from({length: 9}, () => A.rnd(.75, 1.1))}); };
      for (let i = 0; i < 2 + Math.ceil(L / 2); i++) { let x, y; do { x = A.rnd(0, A.W); y = A.rnd(60, A.H); } while (Math.hypot(x - ship.x, y - ship.y) < 240); addRock(x, y, 3); }
      const wrap = o => { if (o.x < -60) o.x += A.W + 120; if (o.x > A.W + 60) o.x -= A.W + 120; if (o.y < 0) o.y += A.H + 60; if (o.y > A.H + 60) o.y -= A.H + 60; };
      return {
        update(dt) {
          ship.a += ((A.held('right') ? 1 : 0) - (A.held('left') ? 1 : 0)) * 4.4 * dt;
          if (A.held('up')) { ship.vx += Math.cos(ship.a) * 380 * dt; ship.vy += Math.sin(ship.a) * 380 * dt; }
          const v = Math.hypot(ship.vx, ship.vy); if (v > 430) { ship.vx *= 430 / v; ship.vy *= 430 / v; }
          ship.vx *= .992; ship.vy *= .992; ship.x += ship.vx * dt; ship.y += ship.vy * dt; wrap(ship); ship.inv -= dt;
          cd -= dt; if (A.held('a') && cd <= 0) { cd = .2; shots.push({x: ship.x + Math.cos(ship.a) * 18, y: ship.y + Math.sin(ship.a) * 18, vx: Math.cos(ship.a) * 720 + ship.vx, vy: Math.sin(ship.a) * 720 + ship.vy, t: .85}); A.sfx('shoot'); }
          shots.forEach(s => { s.x += s.vx * dt; s.y += s.vy * dt; s.t -= dt; wrap(s); });
          rocks.forEach(r => { r.x += r.vx * dt; r.y += r.vy * dt; r.rot += dt * .5; wrap(r); });
          for (let i = shots.length - 1; i >= 0; i--) {
            const s = shots[i]; if (s.t <= 0) { shots.splice(i, 1); continue; }
            const j = rocks.findIndex(r => Math.hypot(r.x - s.x, r.y - s.y) < r.r);
            if (j >= 0) { const r = rocks[j]; rocks.splice(j, 1); shots.splice(i, 1); A.score += [0, 100, 50, 20][r.s]; A.sfx('boom'); if (r.s > 1) { addRock(r.x, r.y, r.s - 1); addRock(r.x, r.y, r.s - 1); } }
          }
          A.status = `${rocks.length} rocks · ${'▲ '.repeat(lives).trim()}`;
          if (!rocks.length) return A.win();
          if (ship.inv <= 0 && rocks.some(r => Math.hypot(r.x - ship.x, r.y - ship.y) < r.r + 12)) {
            lives--; A.sfx('boom'); if (lives <= 0) return A.lose('Your ship broke up');
            Object.assign(ship, {x: A.W / 2, y: 390, vx: 0, vy: 0, inv: 2.5});
          }
        },
        draw() {
          rocks.forEach(r => { A.g.save(); A.g.translate(r.x, r.y); A.g.rotate(r.rot); A.poly(r.k.map((k, i) => [Math.cos(i / 9 * 6.283) * r.r * k, Math.sin(i / 9 * 6.283) * r.r * k]), 'rgba(148,163,184,.18)', '#cbd5e1', 2); A.g.restore(); });
          A.glow('#fff', 10); shots.forEach(s => A.circ(s.x, s.y, 3, '#fff')); A.noglow();
          if (ship.inv > 0 && Math.floor(ship.inv * 8) % 2) return;
          A.g.save(); A.g.translate(ship.x, ship.y); A.g.rotate(ship.a); A.glow('#818cf8', 16);
          A.poly([[20, 0], [-14, -12], [-8, 0], [-14, 12]], 'rgba(129,140,248,.35)', '#e0e7ff', 2.5);
          if (A.held('up')) A.poly([[-10, -5], [-24 - Math.random() * 8, 0], [-10, 5]], '#fbbf24');
          A.noglow(); A.g.restore();
        }
      };
    }});

  /* 7. Swarm */
  D({id: 'swarm', name: 'Swarm', kind: 'Space shooter', color: ['#10b981', '#1e3a8a'], ico: 'M6 8h12v6H6z M4 12h2 M18 12h2 M8 17l-2 3 M16 17l2 3 M9 11h.01 M15 11h.01',
    goal: L => 'Stop the swarm before it lands', how: 'Left and right move, A fires. Three ships.',
    make(A) {
      const L = A.lvl, rows = 3 + Math.min(3, Math.floor(L / 4)), cols = 9, al = [], bombs = []; let dir = 1, lives = 3, shot = null, cd = 0, inv = 0;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) al.push({x: 240 + c * 86, y: 100 + r * 56, r});
      const me = {x: A.W / 2, y: 650};
      return {
        update(dt) {
          me.x = A.clamp(me.x + ((A.held('right') ? 1 : 0) - (A.held('left') ? 1 : 0)) * 560 * dt, 40, A.W - 40);
          cd -= dt; inv -= dt;
          if ((A.held('a') || A.held('up')) && !shot && cd <= 0) { shot = {x: me.x, y: me.y - 24}; cd = .25; A.sfx('shoot'); }
          if (shot) { shot.y -= 820 * dt; if (shot.y < 50) shot = null; }
          const sp = (40 + L * 6) * (1 + (1 - al.length / (rows * cols)) * 2.2);
          let edge = false; al.forEach(a => { a.x += dir * sp * dt; if (a.x < 40 || a.x > A.W - 40) edge = true; });
          if (edge) { dir = -dir; al.forEach(a => { a.x += dir * sp * dt * 2; a.y += 22; }); }
          if (shot) { const i = al.findIndex(a => Math.abs(a.x - shot.x) < 30 && Math.abs(a.y - shot.y) < 20); if (i >= 0) { A.score += 10 * (rows - al[i].r); al.splice(i, 1); shot = null; A.sfx('hit'); } }
          if (Math.random() < dt * (.7 + L * .1) && al.length) { const a = A.pick(al); bombs.push({x: a.x, y: a.y + 16}); }
          bombs.forEach(b => b.y += (250 + L * 10) * dt);
          for (let i = bombs.length - 1; i >= 0; i--) { const b = bombs[i]; if (b.y > A.H) bombs.splice(i, 1); else if (inv <= 0 && Math.abs(b.x - me.x) < 28 && Math.abs(b.y - me.y) < 18) { bombs.splice(i, 1); lives--; inv = 1.5; A.sfx('boom'); if (lives <= 0) return A.lose('Your ships are gone'); } }
          A.status = `${al.length} left · ${'▲ '.repeat(lives).trim()}`;
          if (!al.length) return A.win();
          if (al.some(a => a.y > 600)) return A.lose('The swarm landed');
        },
        draw() {
          const hue = ['#34d399', '#2dd4bf', '#38bdf8', '#818cf8', '#c084fc', '#f472b6'];
          al.forEach(a => { const f = Math.floor(performance.now() / 400) % 2; A.rr(a.x - 22, a.y - 14, 44, 26, 10, hue[a.r % 6]); A.circ(a.x - 9, a.y - 2, 4, '#0b1020'); A.circ(a.x + 9, a.y - 2, 4, '#0b1020'); A.line(a.x - 16, a.y + 12, a.x - 22 + f * 6, a.y + 20, hue[a.r % 6], 3); A.line(a.x + 16, a.y + 12, a.x + 22 - f * 6, a.y + 20, hue[a.r % 6], 3); });
          bombs.forEach(b => A.rr(b.x - 3, b.y - 10, 6, 20, 3, '#fb7185'));
          if (shot) { A.glow('#fff', 10); A.rr(shot.x - 3, shot.y - 12, 6, 24, 3, '#fff'); A.noglow(); }
          if (inv > 0 && Math.floor(inv * 8) % 2) return;
          A.glow('#a5f3fc', 14); A.poly([[me.x, me.y - 22], [me.x + 30, me.y + 14], [me.x - 30, me.y + 14]], '#cffafe'); A.noglow();
        }
      };
    }});

  /* 8. Crossing */
  D({id: 'cross', name: 'Crossing', kind: 'Arcade', color: ['#84cc16', '#0d9488'], ico: 'M4 8h16 M4 16h16 M7 12h3 M14 12h3 M12 3v2 M12 19v2',
    goal: L => `Cross the road ${2 + Math.floor(L / 5)} times`, how: 'Arrows hop one square. Three lives.',
    make(A) {
      const L = A.lvl, lanes = Math.min(10, 4 + Math.floor(L / 2)), C = 56, rows = lanes + 2, oy = A.H - 30 - rows * C, cols = 22, need = 2 + Math.floor(L / 5);
      const lane = []; for (let i = 0; i < lanes; i++) { const dir = i % 2 ? 1 : -1, sp = (70 + L * 9 + A.rnd(0, 60)) * dir, cars = [], len = A.irnd(1, 3) * C; let x = A.rnd(0, 200); while (x < A.W + 200) { cars.push({x, w: len}); x += len + A.rnd(170, 360); } lane.push({sp, cars, c: A.pick(['#fb7185', '#fbbf24', '#60a5fa', '#c084fc', '#f97316'])}); }
      const me = {c: 11, r: rows - 1}; let lives = 3, done = 0;
      return {
        update(dt) {
          const d = A.dir(); if (d) { const v = DIRV[d]; me.c = A.clamp(me.c + v.x, 0, cols - 1); me.r = A.clamp(me.r + v.y, 0, rows - 1); A.sfx('move'); }
          lane.forEach(l => l.cars.forEach(c => { c.x += l.sp * dt; if (l.sp > 0 && c.x > A.W + 200) c.x -= A.W + 400; if (l.sp < 0 && c.x + c.w < -200) c.x += A.W + 400; }));
          if (me.r === 0) { done++; A.score += 100; A.sfx('coin'); if (done >= need) return A.win(); me.r = rows - 1; }
          const li = me.r - 1;
          if (li >= 0 && li < lanes) { const px = (A.W - cols * C) / 2 + me.c * C; if (lane[li].cars.some(c => px + 10 < c.x + c.w && px + C - 10 > c.x)) { lives--; A.sfx('hit'); if (lives <= 0) return A.lose('Hit by traffic'); me.r = rows - 1; } }
          A.status = `${done} / ${need} crossed · ${'♥ '.repeat(lives).trim()}`;
        },
        draw() {
          const ox = (A.W - cols * C) / 2;
          A.rr(ox, oy, cols * C, C, 12, 'rgba(74,222,128,.22)'); A.rr(ox, oy + (rows - 1) * C, cols * C, C, 12, 'rgba(255,255,255,.07)');
          lane.forEach((l, i) => { const y = oy + (i + 1) * C; A.rr(ox, y, cols * C, C, 0, i % 2 ? 'rgba(255,255,255,.03)' : 'rgba(255,255,255,.05)'); l.cars.forEach(c => { A.rr(c.x, y + 8, c.w, C - 16, 12, l.c); A.rr(c.x + (l.sp > 0 ? c.w - 14 : 6), y + 14, 8, C - 28, 3, 'rgba(255,255,255,.75)'); }); });
          A.glow('#bef264', 18); A.rr(ox + me.c * C + 8, oy + me.r * C + 8, C - 16, C - 16, 14, '#d9f99d'); A.noglow();
        }
      };
    }});

  /* 9. Chase (maze with chasers) */
  D({id: 'chase', name: 'Chase', kind: 'Maze', color: ['#facc15', '#c2410c'], ico: 'M12 12L20 7a9 9 0 1 0 0 10z M17 12h.01',
    goal: L => `Eat every dot, ${1 + Math.min(3, Math.floor(L / 3))} chasers`, how: 'Arrows move. Three lives.',
    make(A) {
      const L = A.lvl, cw = 19, chh = 11, C = 56, ox = (A.W - cw * C) / 2, oy = 72;
      const open = Array.from({length: chh}, () => Array(cw).fill(0)), seen = Array.from({length: chh}, () => Array(cw).fill(false));
      const B = {up: 1, right: 2, down: 4, left: 8}, OPP = {1: 4, 2: 8, 4: 1, 8: 2}, MV = [[0, -1, 1], [1, 0, 2], [0, 1, 4], [-1, 0, 8]];
      const stack = [[0, 0]]; seen[0][0] = true;
      while (stack.length) { const [x, y] = stack[stack.length - 1], n = A.shuffle(MV.slice()).find(([dx, dy]) => x + dx >= 0 && y + dy >= 0 && x + dx < cw && y + dy < chh && !seen[y + dy][x + dx]); if (!n) { stack.pop(); continue; } const [dx, dy, b] = n; open[y][x] |= b; open[y + dy][x + dx] |= OPP[b]; seen[y + dy][x + dx] = true; stack.push([x + dx, y + dy]); }
      for (let i = 0; i < 45; i++) { const x = A.irnd(0, cw - 2), y = A.irnd(0, chh - 2), [dx, dy, b] = A.pick([[1, 0, 2], [0, 1, 4]]); open[y][x] |= b; open[y + dy][x + dx] |= OPP[b]; }
      const dots = new Set(); for (let y = 0; y < chh; y++) for (let x = 0; x < cw; x++) dots.add(y * cw + x);
      const me = {x: 0, y: 0, d: null, want: null, t: 0}, nG = 1 + Math.min(3, Math.floor(L / 3)), gs = [], gRate = Math.max(.15, .3 - L * .007), smart = Math.min(.85, .55 + L * .015);
      const home = [[cw - 1, chh - 1], [cw - 1, 0], [0, chh - 1], [9, 5]];
      for (let i = 0; i < nG; i++) gs.push({x: home[i][0], y: home[i][1], t: i * .1, c: ['#fb7185', '#60a5fa', '#f472b6', '#fb923c'][i]});
      let lives = 3, inv = 1.5; dots.delete(0);
      const can = (x, y, d) => !!(open[y][x] & B[d]);
      const bfs = (sx, sy, tx, ty) => { const prev = new Map([[sy * cw + sx, -1]]), q = [[sx, sy]]; while (q.length) { const [x, y] = q.shift(); if (x === tx && y === ty) break; for (const [dx, dy, b] of MV) { if (!(open[y][x] & b)) continue; const k = (y + dy) * cw + x + dx; if (!prev.has(k)) { prev.set(k, y * cw + x); q.push([x + dx, y + dy]); } } } let k = ty * cw + tx, p = prev.get(k); if (p === undefined) return null; while (p !== sy * cw + sx && p !== -1) { k = p; p = prev.get(k); } return k; };
      return {
        update(dt) {
          ['up', 'down', 'left', 'right'].forEach(d => { if (A.pressed(d)) me.want = d; });
          me.t -= dt; inv -= dt;
          if (me.t <= 0) {
            if (me.want && can(me.x, me.y, me.want)) me.d = me.want;
            if (me.d && can(me.x, me.y, me.d)) { me.x += DIRV[me.d].x; me.y += DIRV[me.d].y; me.t = .14; if (dots.delete(me.y * cw + me.x)) { A.score += 10; A.sfx('move'); } }
          }
          gs.forEach(gh => { gh.t -= dt; if (gh.t > 0) return; gh.t = gRate; let k = null; if (Math.random() < smart) k = bfs(gh.x, gh.y, me.x, me.y); if (k == null) { const o = MV.filter(([, , b]) => open[gh.y][gh.x] & b); const [dx, dy] = A.pick(o); k = (gh.y + dy) * cw + gh.x + dx; } gh.x = k % cw; gh.y = Math.floor(k / cw); });
          A.status = `${dots.size} dots · ${'♥ '.repeat(lives).trim()}`;
          if (!dots.size) return A.win();
          if (inv <= 0 && gs.some(gh => gh.x === me.x && gh.y === me.y)) { lives--; A.sfx('bad'); if (lives <= 0) return A.lose('Caught'); me.x = 0; me.y = 0; me.d = null; inv = 2; gs.forEach((gh, i) => { gh.x = home[i][0]; gh.y = home[i][1]; }); }
        },
        draw() {
          A.g.strokeStyle = 'rgba(129,140,248,.75)'; A.g.lineWidth = 4; A.g.lineCap = 'round'; A.g.beginPath();
          for (let y = 0; y < chh; y++) for (let x = 0; x < cw; x++) { const X = ox + x * C, Y = oy + y * C; if (!(open[y][x] & 1)) { A.g.moveTo(X, Y); A.g.lineTo(X + C, Y); } if (!(open[y][x] & 8)) { A.g.moveTo(X, Y); A.g.lineTo(X, Y + C); } if (y === chh - 1) { A.g.moveTo(X, Y + C); A.g.lineTo(X + C, Y + C); } if (x === cw - 1) { A.g.moveTo(X + C, Y); A.g.lineTo(X + C, Y + C); } }
          A.g.stroke();
          dots.forEach(k => A.circ(ox + (k % cw) * C + C / 2, oy + Math.floor(k / cw) * C + C / 2, 5, '#fde68a'));
          gs.forEach(gh => { const X = ox + gh.x * C + C / 2, Y = oy + gh.y * C + C / 2; A.rr(X - 18, Y - 18, 36, 36, [18, 18, 6, 6], gh.c); A.circ(X - 7, Y - 4, 5, '#fff'); A.circ(X + 7, Y - 4, 5, '#fff'); });
          if (inv > 0 && Math.floor(inv * 8) % 2) return;
          const X = ox + me.x * C + C / 2, Y = oy + me.y * C + C / 2, m = Math.abs(Math.sin(performance.now() / 90)) * .7, ang = {right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2}[me.d || 'right'];
          A.g.beginPath(); A.g.moveTo(X, Y); A.g.arc(X, Y, 20, ang + m * .6, ang + 6.283 - m * .6); A.g.closePath(); A.g.fillStyle = '#facc15'; A.g.fill();
        }
      };
    }});

  /* 10. Stack */
  D({id: 'stack', name: 'Stack', kind: 'Timing', color: ['#f472b6', '#7c3aed'], ico: 'M6 18h12 M7 14h10 M8 10h8 M9 6h6',
    goal: L => `Stack ${8 + L} blocks`, how: 'Press A to drop the moving block.',
    make(A) {
      const L = A.lvl, need = 8 + L, bh = 34, base = 640; const tower = [{x: A.W / 2 - 210, w: 420}];
      let mv = {x: 0, w: 420, d: 1}, sp = 260 + L * 22, cam = 0;
      return {
        update(dt) {
          mv.x += mv.d * sp * dt; if (mv.x < 120) { mv.x = 120; mv.d = 1; } if (mv.x + mv.w > A.W - 120) { mv.x = A.W - 120 - mv.w; mv.d = -1; }
          const camT = Math.max(0, tower.length - 10) * bh; cam += (camT - cam) * Math.min(1, dt * 6);
          if (A.pressed('a') || A.pressed('down')) {
            const top = tower[tower.length - 1], l = Math.max(top.x, mv.x), r = Math.min(top.x + top.w, mv.x + mv.w);
            if (r - l <= 0) { A.sfx('bad'); return A.lose(`${tower.length - 1} blocks`); }
            const perfect = Math.abs(mv.x - top.x) < 6;
            tower.push(perfect ? {x: top.x, w: top.w} : {x: l, w: r - l}); A.score += perfect ? 30 : 10; A.sfx(perfect ? 'coin' : 'blip');
            if (tower.length - 1 >= need) return A.win();
            sp += 9; mv = {x: mv.d > 0 ? A.W - 120 - tower[tower.length - 1].w : 120, w: tower[tower.length - 1].w, d: -mv.d};
          }
          A.status = `${tower.length - 1} / ${need}`;
        },
        draw() {
          tower.forEach((b, i) => { const y = base - i * bh + cam; if (y < 40 || y > A.H) return; A.rr(b.x, y, b.w, bh - 4, 8, `hsl(${280 + i * 9},80%,${62 + (i % 2) * 6}%)`); });
          const y = base - tower.length * bh + cam; A.glow('#f9a8d4', 18); A.rr(mv.x, y, mv.w, bh - 4, 8, '#fce7f3'); A.noglow();
        }
      };
    }});

  /* 11. Catch */
  D({id: 'catch', name: 'Starfall', kind: 'Arcade', color: ['#60a5fa', '#312e81'], ico: 'M12 3l2.5 5 5.5.8-4 3.9 1 5.5-5-2.6-5 2.6 1-5.5-4-3.9 5.5-.8z',
    goal: L => `Catch ${15 + L * 2} stars`, how: 'Left and right move. Catch stars, dodge the red bombs.',
    make(A) {
      const L = A.lvl, need = 15 + L * 2, items = []; let x = A.W / 2, t = 0, got = 0, lives = 3, miss = 0;
      return {
        update(dt) {
          x = A.clamp(x + ((A.held('right') ? 1 : 0) - (A.held('left') ? 1 : 0)) * 780 * dt, 80, A.W - 80);
          t -= dt; if (t <= 0) { t = 1 / (1.1 + L * .09); items.push({x: A.rnd(60, A.W - 60), y: 40, bomb: L >= 2 && Math.random() < .26, v: A.rnd(.85, 1.2) * (220 + L * 14)}); }
          for (let i = items.length - 1; i >= 0; i--) {
            const it = items[i]; it.y += it.v * dt;
            if (it.y > 620 && it.y < 660 && Math.abs(it.x - x) < 80) { items.splice(i, 1); if (it.bomb) { lives--; A.sfx('boom'); if (lives <= 0) return A.lose('Too many bombs'); } else { got++; A.score += 10; A.sfx('coin'); } continue; }
            if (it.y > A.H + 20) { items.splice(i, 1); if (!it.bomb && ++miss >= 8) return A.lose('Too many stars fell'); }
          }
          A.status = `${got} / ${need} · ${'♥ '.repeat(lives).trim()} · missed ${miss}/8`;
          if (got >= need) return A.win();
        },
        draw() {
          items.forEach(it => { if (it.bomb) { A.glow('#f87171', 16); A.circ(it.x, it.y, 16, '#f87171'); A.noglow(); A.line(it.x + 8, it.y - 12, it.x + 14, it.y - 20, '#fde68a', 3); } else { A.glow('#fde68a', 18); const s = 18; A.poly(Array.from({length: 10}, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? s * .45 : s; return [it.x + Math.cos(a) * r, it.y + Math.sin(a) * r]; }), '#fde68a'); A.noglow(); } });
          A.glow('#93c5fd', 16); A.rr(x - 80, 628, 160, 26, 13, '#dbeafe'); A.noglow();
        }
      };
    }});

  /* 12. Light cycles */
  D({id: 'cycles', name: 'Trails', kind: 'Versus', color: ['#22d3ee', '#9333ea'], ico: 'M4 18V8h8v6h8V4 M20 4h.01',
    goal: L => `Outlast ${Math.min(3, 1 + Math.floor((L - 1) / 5))} rival${L > 5 ? 's' : ''}`, how: 'Arrows turn. Don’t hit any trail or the wall.',
    make(A) {
      const L = A.lvl, C = 14, cols = 82, rows = 44, ox = (A.W - cols * C) / 2, oy = 62, grid = new Uint8Array(cols * rows), rate = Math.max(.032, .06 - L * .0013);
      const bikes = [{x: 10, y: 22, d: 'right', c: '#67e8f9', id: 1, alive: true, me: true}];
      const spots = [{x: 71, y: 22, d: 'left'}, {x: 41, y: 4, d: 'down'}, {x: 41, y: 39, d: 'up'}];
      for (let i = 0; i < Math.min(3, 1 + Math.floor((L - 1) / 5)); i++) bikes.push({...spots[i], c: ['#f0abfc', '#fda4af', '#fde68a'][i], id: i + 2, alive: true});
      bikes.forEach(b => grid[b.y * cols + b.x] = b.id);
      const free = (x, y) => x >= 0 && y >= 0 && x < cols && y < rows && !grid[y * cols + x];
      const room = (x, y, d) => { let n = 0; const v = DIRV[d]; for (let i = 1; i < 12; i++) { if (!free(x + v.x * i, y + v.y * i)) break; n++; } return n; };
      const TURN = {up: ['left', 'right'], down: ['left', 'right'], left: ['up', 'down'], right: ['up', 'down']};
      let t = 0, want = null;
      return {
        update(dt) {
          const d = ['up', 'down', 'left', 'right'].find(A.pressed); if (d && TURN[bikes[0].d].includes(d)) want = d;
          t += dt; if (t < rate) return; t -= rate;
          if (want) { bikes[0].d = want; want = null; }
          bikes.forEach(b => {
            if (!b.alive || b.me) return;
            const v = DIRV[b.d], aheadOk = free(b.x + v.x, b.y + v.y);
            if (!aheadOk || Math.random() < .04 + L * .002 || room(b.x, b.y, b.d) < 3) { const opts = TURN[b.d].map(o => [o, room(b.x, b.y, o)]).sort((p, q) => q[1] - p[1]); if (opts[0][1] > (aheadOk ? room(b.x, b.y, b.d) : -1)) b.d = opts[0][0]; }
          });
          const moves = bikes.filter(b => b.alive).map(b => ({b, x: b.x + DIRV[b.d].x, y: b.y + DIRV[b.d].y}));
          moves.forEach(m => { if (!free(m.x, m.y) || moves.some(o => o !== m && o.x === m.x && o.y === m.y)) m.b.alive = false; });
          moves.forEach(m => { if (m.b.alive) { m.b.x = m.x; m.b.y = m.y; grid[m.y * cols + m.x] = m.b.id; } });
          if (!bikes[0].alive) { A.sfx('boom'); return A.lose('You crashed'); }
          const left = bikes.filter(b => !b.me && b.alive).length; A.status = `${left} rival${left === 1 ? '' : 's'} left`;
          if (!left) return A.win(); A.score += 1;
        },
        draw() {
          A.rr(ox - 4, oy - 4, cols * C + 8, rows * C + 8, 10, null, 'rgba(255,255,255,.25)', 2);
          for (let i = 0; i < grid.length; i++) if (grid[i]) { const b = bikes[grid[i] - 1]; A.g.fillStyle = b.c + (b.alive ? 'cc' : '55'); A.g.fillRect(ox + (i % cols) * C + 1, oy + Math.floor(i / cols) * C + 1, C - 2, C - 2); }
          bikes.forEach(b => { if (b.alive) { A.glow(b.c, 16); A.rr(ox + b.x * C - 2, oy + b.y * C - 2, C + 4, C + 4, 4, '#fff'); A.noglow(); } });
        }
      };
    }});

  /* 13. Air hockey */
  D({id: 'hockey', name: 'Air Hockey', kind: 'Versus', color: ['#f43f5e', '#1d4ed8'], ico: 'M3 6h18v12H3z M12 6v12 M8 12a1 1 0 1 0 0 .01 M16 12a1 1 0 1 0 0 .01',
    goal: L => 'First to 5 goals', how: 'Arrows move your striker on the left.',
    make(A) {
      const L = A.lvl, R = {x: 60, y: 80, w: 1160, h: 600}, gh = 220, cpuSp = 280 + L * 24;
      const me = {x: 240, y: 380, vx: 0, vy: 0}, cpu = {x: 1040, y: 380, vx: 0, vy: 0}; let pk, ps = 0, cs = 0, wait = 0;
      const reset = side => { pk = {x: A.W / 2 + side * 120, y: 380, vx: 0, vy: 0}; wait = .6; };
      reset(-1);
      const knock = m => { const dx = pk.x - m.x, dy = pk.y - m.y, d = Math.hypot(dx, dy); if (d < 54 && d > 0) { const nx = dx / d, ny = dy / d; pk.x = m.x + nx * 54; pk.y = m.y + ny * 54; const rel = (pk.vx - m.vx) * nx + (pk.vy - m.vy) * ny; if (rel < 0) { pk.vx -= 1.9 * rel * nx; pk.vy -= 1.9 * rel * ny; } pk.vx += m.vx * .35; pk.vy += m.vy * .35; const s = Math.hypot(pk.vx, pk.vy); if (s > 1300) { pk.vx *= 1300 / s; pk.vy *= 1300 / s; } A.sfx('hit'); } };
      return {
        update(dt) {
          const ax = (A.held('right') ? 1 : 0) - (A.held('left') ? 1 : 0), ay = (A.held('down') ? 1 : 0) - (A.held('up') ? 1 : 0);
          me.vx = ax * 620; me.vy = ay * 620; me.x = A.clamp(me.x + me.vx * dt, R.x + 34, A.W / 2 - 34); me.y = A.clamp(me.y + me.vy * dt, R.y + 34, R.y + R.h - 34);
          let tx = 1060, ty = 380; if (pk.x > A.W / 2 - 40) { tx = Math.max(A.W / 2 + 40, pk.x + 30); ty = pk.y; }
          const dx = tx - cpu.x, dy = ty - cpu.y, dd = Math.hypot(dx, dy) || 1, s = Math.min(cpuSp, dd / dt);
          cpu.vx = dx / dd * s; cpu.vy = dy / dd * s; cpu.x = A.clamp(cpu.x + cpu.vx * dt, A.W / 2 + 34, R.x + R.w - 34); cpu.y = A.clamp(cpu.y + cpu.vy * dt, R.y + 34, R.y + R.h - 34);
          if (wait > 0) { wait -= dt; return; }
          for (let i = 0; i < 3; i++) {
            pk.x += pk.vx * dt / 3; pk.y += pk.vy * dt / 3;
            if (pk.y < R.y + 20) { pk.y = R.y + 20; pk.vy = Math.abs(pk.vy); }
            if (pk.y > R.y + R.h - 20) { pk.y = R.y + R.h - 20; pk.vy = -Math.abs(pk.vy); }
            const inGoal = Math.abs(pk.y - 380) < gh / 2;
            if (pk.x < R.x + 20) { if (inGoal) { cs++; A.sfx('bad'); if (cs >= 5) return A.lose(`${ps} : ${cs}`); reset(-1); return; } pk.x = R.x + 20; pk.vx = Math.abs(pk.vx); }
            if (pk.x > R.x + R.w - 20) { if (inGoal) { ps++; A.score = ps * 100; A.sfx('coin'); if (ps >= 5) return A.win(`${ps} : ${cs}`); reset(1); return; } pk.x = R.x + R.w - 20; pk.vx = -Math.abs(pk.vx); }
            knock(me); knock(cpu);
          }
          pk.vx *= 1 - .25 * dt; pk.vy *= 1 - .25 * dt; A.status = `${ps} : ${cs}`;
        },
        draw() {
          A.rr(R.x, R.y, R.w, R.h, 40, 'rgba(255,255,255,.05)', 'rgba(255,255,255,.3)', 3);
          A.line(A.W / 2, R.y, A.W / 2, R.y + R.h, 'rgba(255,255,255,.2)', 3); A.circ(A.W / 2, 380, 80, null, 'rgba(255,255,255,.2)', 3);
          A.line(R.x, 380 - gh / 2, R.x, 380 + gh / 2, '#fb7185', 8); A.line(R.x + R.w, 380 - gh / 2, R.x + R.w, 380 + gh / 2, '#60a5fa', 8);
          A.glow('#fff', 14); A.circ(pk.x, pk.y, 20, '#f8fafc'); A.noglow();
          A.circ(me.x, me.y, 34, '#fb7185'); A.circ(me.x, me.y, 16, '#fecdd3'); A.circ(cpu.x, cpu.y, 34, '#60a5fa'); A.circ(cpu.x, cpu.y, 16, '#bfdbfe');
        }
      };
    }});

  /* 14. Cave */
  D({id: 'cave', name: 'Cave', kind: 'Flying', color: ['#14b8a6', '#422006'], ico: 'M3 6c3 2 5-1 9 1s6-1 9 0 M3 18c3-2 6 1 9-1s6 1 9 0 M8 12h4',
    goal: L => `Fly ${400 + L * 120} metres`, how: 'Hold A or Up to rise. Let go to sink.',
    make(A) {
      const L = A.lvl, need = 400 + L * 120, seg = 20, n = Math.ceil(A.W / seg) + 2; const top = [], bot = [], blocks = [];
      let center = 380, gap = 440, dist = 0, sp = 300 + L * 10, y = 380, vy = 0, acc = 0, started = false;
      const push = () => { center = A.clamp(center + A.rnd(-22, 22), 70 + gap / 2, A.H - 20 - gap / 2); top.push(center - gap / 2); bot.push(center + gap / 2); };
      for (let i = 0; i < n; i++) push();
      return {
        update(dt) {
          const up = A.held('a') || A.held('up'); if (up) started = true; if (!started) return;
          vy += (up ? -1700 : 1250) * dt; vy = A.clamp(vy, -480, 520); y += vy * dt;
          acc += sp * dt; dist += sp * dt / 10; sp += dt * 4; A.score = Math.floor(dist);
          gap = Math.max(210 - Math.min(60, L * 3), 440 - dist * .35);
          while (acc >= seg) { acc -= seg; top.shift(); bot.shift(); push(); blocks.forEach(b => b.i--); if (Math.random() < .012 + L * .001 && dist > 40) blocks.push({i: n - 1, y: A.rnd(top[n - 1] + 40, bot[n - 1] - 120), h: 80}); }
          while (blocks.length && blocks[0].i < -3) blocks.shift();
          const i = Math.floor((240 + acc) / seg);
          if (y - 12 < top[i] || y + 12 > bot[i] || blocks.some(b => Math.abs(b.i * seg - acc - 240) < 26 && y > b.y - 12 && y < b.y + b.h + 12)) { A.sfx('boom'); return A.lose(`${Math.floor(dist)} m`); }
          A.status = `${Math.floor(dist)} / ${need} m`;
          if (dist >= need) return A.win();
        },
        draw() {
          A.g.fillStyle = 'rgba(45,212,191,.28)'; A.g.beginPath(); A.g.moveTo(-seg, 0); top.forEach((t, i) => A.g.lineTo(i * seg - acc, t)); A.g.lineTo(A.W + seg, 0); A.g.fill();
          A.g.beginPath(); A.g.moveTo(-seg, A.H); bot.forEach((b, i) => A.g.lineTo(i * seg - acc, b)); A.g.lineTo(A.W + seg, A.H); A.g.fill();
          blocks.forEach(b => A.rr(b.i * seg - acc - 14, b.y, 28, b.h, 8, '#fb923c'));
          A.glow('#99f6e4', 16); A.rr(222, y - 12, 44, 24, 12, '#ccfbf1'); A.noglow(); A.line(236, y - 16, 252, y - 16, '#ccfbf1', 3);
          if (!started) A.txt('Hold A to fly', A.W / 2, 380, 30, '#fff', 'center', 600);
        }
      };
    }});

  /* 15. Shield (missile defence) */
  D({id: 'shield', name: 'Shield', kind: 'Defence', color: ['#ef4444', '#1e293b'], ico: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z M12 9v4',
    goal: L => `Survive ${8 + L * 2} missiles`, how: 'Arrows move the target, A fires. Keep a city standing.',
    make(A) {
      const L = A.lvl, total = 8 + L * 2, cities = [160, 330, 500, 780, 950, 1120].map(x => ({x, up: true})), ms = [], ex = [], ints = [];
      const cr = {x: A.W / 2, y: 340}; let spawned = 0, t = 1;
      return {
        update(dt) {
          cr.x = A.clamp(cr.x + ((A.held('right') ? 1 : 0) - (A.held('left') ? 1 : 0)) * 760 * dt, 20, A.W - 20);
          cr.y = A.clamp(cr.y + ((A.held('down') ? 1 : 0) - (A.held('up') ? 1 : 0)) * 760 * dt, 70, 600);
          if (A.pressed('a') && ints.length < 3) { ints.push({x: A.W / 2, y: 650, tx: cr.x, ty: cr.y}); A.sfx('shoot'); }
          t -= dt; if (t <= 0 && spawned < total) { spawned++; t = A.rnd(.6, 1.6) * Math.max(.45, 1.2 - L * .04); const tg = A.pick(cities.filter(c => c.up).concat(cities)); const sx = A.rnd(40, A.W - 40); ms.push({sx, sy: 50, x: sx, y: 50, tx: tg.x, ty: 660, v: 55 + L * 6 + A.rnd(0, 25)}); }
          ints.forEach(i => { const dx = i.tx - i.x, dy = i.ty - i.y, d = Math.hypot(dx, dy), s = 900 * dt; if (d <= s) { i.done = true; ex.push({x: i.tx, y: i.ty, r: 0, t: 0}); A.sfx('boom'); } else { i.x += dx / d * s; i.y += dy / d * s; } });
          for (let i = ints.length - 1; i >= 0; i--) if (ints[i].done) ints.splice(i, 1);
          ex.forEach(e => { e.t += dt; e.r = e.t < .4 ? e.t / .4 * 64 : Math.max(0, 64 * (1 - (e.t - .4) / .5)); });
          for (let i = ex.length - 1; i >= 0; i--) if (ex[i].t > .9) ex.splice(i, 1);
          for (let i = ms.length - 1; i >= 0; i--) {
            const m = ms[i], dx = m.tx - m.sx, dy = m.ty - m.sy, d = Math.hypot(dx, dy); m.x += dx / d * m.v * dt; m.y += dy / d * m.v * dt;
            if (ex.some(e => Math.hypot(e.x - m.x, e.y - m.y) < e.r)) { ms.splice(i, 1); A.score += 25; A.sfx('hit'); continue; }
            if (m.y >= 650) { ms.splice(i, 1); const c = cities.find(c => Math.abs(c.x - m.tx) < 5); if (c && c.up) { c.up = false; A.sfx('bad'); } ex.push({x: m.x, y: 650, r: 0, t: 0}); }
          }
          const alive = cities.filter(c => c.up).length; A.status = `${total - spawned + ms.length} incoming · ${alive} cities`;
          if (!alive) return A.lose('Every city fell');
          if (spawned >= total && !ms.length && !ex.length) { A.score += alive * 100; return A.win(`${alive} cities saved`); }
        },
        draw() {
          A.rr(0, 672, A.W, 48, 0, 'rgba(255,255,255,.05)');
          cities.forEach(c => { if (c.up) { [[-36, 30], [-14, 46], [8, 36], [26, 24]].forEach(([dx, h]) => A.rr(c.x + dx, 672 - h, 18, h, 3, '#93c5fd')); } else A.rr(c.x - 36, 664, 72, 8, 4, 'rgba(255,255,255,.2)'); });
          A.poly([[A.W / 2 - 34, 690], [A.W / 2, 650], [A.W / 2 + 34, 690]], '#e2e8f0');
          ms.forEach(m => { A.line(m.sx, m.sy, m.x, m.y, 'rgba(248,113,113,.55)', 2); A.circ(m.x, m.y, 4, '#fecaca'); });
          ints.forEach(i => { A.line(A.W / 2, 650, i.x, i.y, 'rgba(255,255,255,.4)', 2); A.circ(i.x, i.y, 3, '#fff'); });
          ex.forEach(e => { A.glow('#fde68a', 20); A.circ(e.x, e.y, e.r, 'rgba(253,230,138,.55)'); A.noglow(); });
          A.circ(cr.x, cr.y, 16, null, '#fff', 2); A.line(cr.x - 24, cr.y, cr.x - 8, cr.y, '#fff'); A.line(cr.x + 8, cr.y, cr.x + 24, cr.y, '#fff'); A.line(cr.x, cr.y - 24, cr.x, cr.y - 8, '#fff'); A.line(cr.x, cr.y + 8, cr.x, cr.y + 24, '#fff');
        }
      };
    }});

  /* 16. Leap (platformer) */
  D({id: 'leap', name: 'Leap', kind: 'Platformer', color: ['#34d399', '#0369a1'], ico: 'M4 20h6 M14 14h6 M8 10a2 2 0 1 0 0 .01 M6 16l2-4 3 2 M18 10V4l3 2-3 2',
    goal: L => 'Reach the flag', how: 'Left and right run, A jumps. Grab the coins. Three lives.',
    make(A) {
      const L = A.lvl, plats = [{x: -200, y: 600, w: 620}], coins = [], spikes = [];
      let x = 420, y = 600; const end = 2400 + L * 380;
      while (x < end) { x += A.irnd(80, Math.min(210, 110 + L * 6)); const w = A.irnd(150, 340); y = A.clamp(y + A.irnd(-100, 100), 330, 640); plats.push({x, y, w}); if (Math.random() < .7) coins.push({x: x + w / 2, y: y - 60, got: false}); if (L >= 3 && w > 230 && Math.random() < .35 + L * .015) spikes.push({x: x + w / 2 - 22, y: y - 18, w: 44, h: 18}); x += w; }
      const goal = plats[plats.length - 1], flag = {x: goal.x + goal.w - 60, y: goal.y};
      const p = {x: 100, y: 540, vx: 0, vy: 0, on: false, coy: 0, cp: {x: 100, y: 540}}; let lives = 3, cam = 0, got = 0;
      return {
        update(dt) {
          const ax = (A.held('right') ? 1 : 0) - (A.held('left') ? 1 : 0);
          p.vx += ax * 2600 * dt; if (!ax) p.vx *= Math.pow(.0005, dt); p.vx = A.clamp(p.vx, -360, 360);
          p.coy -= dt; if (p.on) p.coy = .1;
          if ((A.pressed('a') || A.pressed('up')) && p.coy > 0) { p.vy = -820; p.coy = 0; p.on = false; A.sfx('jump'); }
          if (!(A.held('a') || A.held('up')) && p.vy < -300) p.vy = -300;
          p.vy = Math.min(1100, p.vy + 2200 * dt);
          const oy = p.y; p.x += p.vx * dt; p.y += p.vy * dt; p.on = false;
          for (const q of plats) if (p.vy >= 0 && p.x + 16 > q.x && p.x - 16 < q.x + q.w && oy <= q.y && p.y >= q.y) { p.y = q.y; p.vy = 0; p.on = true; p.cp = {x: Math.max(q.x + 30, Math.min(p.x, q.x + q.w - 30)), y: q.y - 2}; }
          coins.forEach(c => { if (!c.got && Math.abs(c.x - p.x) < 30 && Math.abs(c.y - (p.y - 24)) < 34) { c.got = true; got++; A.score += 50; A.sfx('coin'); } });
          const box = {x: p.x - 14, y: p.y - 44, w: 28, h: 44};
          if (p.y > A.H + 80 || spikes.some(s => A.hit(box, s))) { lives--; A.sfx('bad'); if (lives <= 0) return A.lose('Out of lives'); p.x = p.cp.x; p.y = p.cp.y; p.vx = p.vy = 0; }
          if (p.x > flag.x && Math.abs(p.y - flag.y) < 10) { A.score += 200; return A.win(`${got} coins`); }
          cam += (A.clamp(p.x - 420, 0, end) - cam) * Math.min(1, dt * 5);
          A.status = `${got} coins · ${'♥ '.repeat(lives).trim()}`;
        },
        draw() {
          A.g.save(); A.g.translate(-cam, 0);
          plats.forEach(q => { if (q.x + q.w < cam - 50 || q.x > cam + A.W + 50) return; A.rr(q.x, q.y, q.w, 22, 11, '#34d399'); A.rr(q.x + 6, q.y + 22, q.w - 12, 60, 8, 'rgba(52,211,153,.18)'); });
          spikes.forEach(s => A.poly([[s.x, s.y + s.h], [s.x + s.w / 4, s.y], [s.x + s.w / 2, s.y + s.h], [s.x + s.w * .75, s.y], [s.x + s.w, s.y + s.h]], '#f87171'));
          coins.forEach(c => { if (!c.got) { A.glow('#fde047', 14); A.circ(c.x, c.y, 11, '#fde047'); A.noglow(); } });
          A.line(flag.x, flag.y, flag.x, flag.y - 110, '#fff', 4); A.poly([[flag.x, flag.y - 110], [flag.x + 54, flag.y - 92], [flag.x, flag.y - 74]], '#f472b6');
          A.glow('#a7f3d0', 14); A.rr(p.x - 16, p.y - 46, 32, 46, 12, '#ecfdf5'); A.noglow(); A.circ(p.x + (p.vx >= 0 ? 6 : -6), p.y - 32, 4, '#064e3b');
          A.g.restore();
        }
      };
    }});

  /* 17. Racer */
  D({id: 'racer', name: 'Highway', kind: 'Racing', color: ['#fb7185', '#7c2d12'], ico: 'M7 4h10l1 6v8H6v-8z M6 14h12 M9 7h6',
    goal: L => `Drive ${1500 + L * 400} metres`, how: 'Left and right steer. Up speeds up. Three dents and you’re out.',
    make(A) {
      const L = A.lvl, need = 1500 + L * 400, lanes = 4, rw = 560, rx = (A.W - rw) / 2, lw = rw / lanes, cars = [];
      let x = A.W / 2, sp = 500, dist = 0, t = .8, lives = 3, inv = 0, off = 0;
      return {
        update(dt) {
          x = A.clamp(x + ((A.held('right') ? 1 : 0) - (A.held('left') ? 1 : 0)) * 520 * dt, rx + 34, rx + rw - 34);
          sp = A.clamp(sp + ((A.held('up') ? 260 : -40) + 30) * dt, 420, 760 + L * 20); dist += sp * dt / 6; off = (off + sp * dt) % 80; inv -= dt;
          t -= dt; if (t <= 0) { t = A.rnd(.35, .9) * Math.max(.5, 1 - L * .025); const ln = A.irnd(0, lanes - 1); if (!cars.some(c => c.ln === ln && c.y < 120)) cars.push({ln, y: -120, v: A.rnd(.25, .55), c: A.pick(['#60a5fa', '#fbbf24', '#a78bfa', '#4ade80', '#f472b6'])}); }
          cars.forEach(c => c.y += sp * (1 - c.v) * dt); while (cars.length && cars[0].y > A.H + 140) cars.shift();
          if (inv <= 0) for (const c of cars) { const cx = rx + c.ln * lw + lw / 2; if (Math.abs(cx - x) < 54 && Math.abs(c.y - 600) < 96) { lives--; inv = 1.4; sp = 420; A.sfx('hit'); if (lives <= 0) return A.lose(`${Math.floor(dist)} m`); break; } }
          A.score = Math.floor(dist); A.status = `${Math.floor(dist)} / ${need} m · ${'♥ '.repeat(lives).trim()}`;
          if (dist >= need) return A.win();
        },
        draw() {
          A.rr(rx - 10, 0, rw + 20, A.H, 0, 'rgba(255,255,255,.05)'); A.line(rx, 0, rx, A.H, 'rgba(255,255,255,.5)', 4); A.line(rx + rw, 0, rx + rw, A.H, 'rgba(255,255,255,.5)', 4);
          for (let l = 1; l < lanes; l++) for (let y = -80 + off; y < A.H; y += 80) A.rr(rx + l * lw - 3, y, 6, 40, 3, 'rgba(255,255,255,.25)');
          const car = (cx, cy, c) => { A.rr(cx - 30, cy - 50, 60, 100, 16, c); A.rr(cx - 22, cy - 28, 44, 26, 8, 'rgba(10,10,20,.55)'); A.rr(cx - 22, cy + 18, 44, 16, 6, 'rgba(10,10,20,.4)'); };
          cars.forEach(c => car(rx + c.ln * lw + lw / 2, c.y, c.c));
          if (!(inv > 0 && Math.floor(inv * 8) % 2)) { A.glow('#fda4af', 18); car(x, 600, '#fecdd3'); A.noglow(); }
        }
      };
    }});

  /* 18. Whack */
  D({id: 'whack', name: 'Pop-up', kind: 'Reflexes', color: ['#a3e635', '#854d0e'], ico: 'M4 18h16 M7 18a5 5 0 0 1 10 0 M10 12h.01 M14 12h.01',
    goal: L => `Tap ${12 + L} pop-ups, miss fewer than 5`, how: 'Arrows pick a hole, A taps.',
    make(A) {
      const L = A.lvl, need = 12 + L, up = Math.max(.5, 1.25 - L * .035), every = Math.max(.38, 1 - L * .03), holes = Array.from({length: 9}, () => ({t: 0, hit: 0}));
      let cur = 4, t = .8, got = 0, miss = 0;
      return {
        update(dt) {
          const d = A.dir(); if (d) { const c = cur % 3, r = Math.floor(cur / 3); const nc = A.clamp(c + DIRV[d].x, 0, 2), nr = A.clamp(r + DIRV[d].y, 0, 2); cur = nr * 3 + nc; A.sfx('move'); }
          t -= dt; if (t <= 0) { t = every * A.rnd(.7, 1.2); const free = holes.map((h, i) => i).filter(i => holes[i].t <= 0); if (free.length) holes[A.pick(free)].t = up; }
          holes.forEach(h => { h.hit = Math.max(0, h.hit - dt); if (h.t > 0) { h.t -= dt; if (h.t <= 0) { miss++; A.sfx('bad'); } } });
          if (A.pressed('a')) { const h = holes[cur]; if (h.t > 0) { h.t = 0; h.hit = .25; got++; A.score += 10; A.sfx('coin'); } else A.sfx('blip'); }
          A.status = `${got} / ${need} · missed ${miss}/5`;
          if (miss >= 5) return A.lose('Too many got away'); if (got >= need) return A.win();
        },
        draw() {
          holes.forEach((h, i) => {
            const x = A.W / 2 + (i % 3 - 1) * 260, y = 210 + Math.floor(i / 3) * 190;
            if (i === cur) A.rr(x - 110, y - 80, 220, 170, 30, null, '#fff', 3);
            A.g.save(); A.g.beginPath(); A.g.rect(x - 100, y - 80, 200, 120); A.g.clip();
            const k = h.t > 0 ? Math.min(1, (up - h.t) / .12, h.t / .12) : 0; const yy = y + 40 - k * 80;
            A.rr(x - 50, yy, 100, 110, 50, '#d9f99d'); A.circ(x - 18, yy + 32, 6, '#1a2e05'); A.circ(x + 18, yy + 32, 6, '#1a2e05'); A.rr(x - 12, yy + 50, 24, 10, 5, '#fb7185');
            A.g.restore();
            A.rr(x - 90, y + 30, 180, 34, 17, 'rgba(0,0,0,.55)');
            if (h.hit > 0) A.txt('Pop!', x, y - 50, 28, '#fde047', 'center', 800);
          });
        }
      };
    }});

  /* 19. Mini golf */
  D({id: 'golf', name: 'Putt', kind: 'Sports', color: ['#4ade80', '#166534'], ico: 'M12 21V5l7 3-7 3 M6 21h12',
    goal: L => `Sink it in ${5 + Math.floor(L / 4)} shots or fewer`, how: 'Left and right aim. Hold A to set power, let go to putt.',
    make(A) {
      const L = A.lvl, R = {x: 90, y: 90, w: 1100, h: 590}, max = 5 + Math.floor(L / 4), walls = [];
      const ball = {x: 190, y: A.rnd(200, 570), vx: 0, vy: 0}, hole = {x: 1080, y: A.rnd(180, 590)};
      for (let i = 0, n = Math.min(7, 2 + Math.floor(L / 2)); i < n * 6 && walls.length < n; i++) {
        const vert = Math.random() < .65, w = vert ? 30 : A.rnd(140, 280), h = vert ? A.rnd(150, 330) : 30, r = {x: A.rnd(300, 940), y: A.rnd(R.y, R.y + R.h - h), w, h};
        if (walls.some(o => A.hit({x: r.x - 60, y: r.y - 60, w: r.w + 120, h: r.h + 120}, o))) continue; walls.push(r);
      }
      let ang = Math.atan2(hole.y - ball.y, hole.x - ball.x), pow = 0, pdir = 1, charging = false, shots = 0, sunk = 0;
      const moving = () => Math.hypot(ball.vx, ball.vy) > 4;
      return {
        update(dt) {
          A.status = `Shot ${shots} of ${max}`;
          if (sunk > 0) { sunk -= dt; if (sunk <= 0) { A.score = (max - shots + 1) * 100; A.win(`${shots} shot${shots === 1 ? '' : 's'}`); } return; }
          if (!moving()) {
            ball.vx = ball.vy = 0;
            if (shots >= max) return A.lose('Out of shots');
            ang += ((A.held('right') || A.held('down') ? 1 : 0) - (A.held('left') || A.held('up') ? 1 : 0)) * 1.7 * dt;
            if (A.held('a')) { charging = true; pow += pdir * dt * 1.1; if (pow > 1) { pow = 1; pdir = -1; } if (pow < 0) { pow = 0; pdir = 1; } }
            else if (charging) { charging = false; shots++; const v = 120 + pow * 1050; ball.vx = Math.cos(ang) * v; ball.vy = Math.sin(ang) * v; pow = 0; pdir = 1; A.sfx('hit'); }
            return;
          }
          for (let i = 0; i < 4; i++) {
            ball.x += ball.vx * dt / 4; ball.y += ball.vy * dt / 4;
            if (ball.x < R.x + 10) { ball.x = R.x + 10; ball.vx = Math.abs(ball.vx) * .85; } if (ball.x > R.x + R.w - 10) { ball.x = R.x + R.w - 10; ball.vx = -Math.abs(ball.vx) * .85; }
            if (ball.y < R.y + 10) { ball.y = R.y + 10; ball.vy = Math.abs(ball.vy) * .85; } if (ball.y > R.y + R.h - 10) { ball.y = R.y + R.h - 10; ball.vy = -Math.abs(ball.vy) * .85; }
            for (const w of walls) { const cx = A.clamp(ball.x, w.x, w.x + w.w), cy = A.clamp(ball.y, w.y, w.y + w.h), dx = ball.x - cx, dy = ball.y - cy, d = Math.hypot(dx, dy); if (d < 10 && d > 0) { const nx = dx / d, ny = dy / d, dot = ball.vx * nx + ball.vy * ny; if (dot < 0) { ball.vx -= 1.85 * dot * nx; ball.vy -= 1.85 * dot * ny; } ball.x = cx + nx * 10; ball.y = cy + ny * 10; A.sfx('blip'); } else if (d === 0) { ball.vx = -ball.vx; ball.vy = -ball.vy; } }
          }
          const s = Math.hypot(ball.vx, ball.vy), ns = Math.max(0, s - (90 + s * .9) * dt); ball.vx *= s ? ns / s : 0; ball.vy *= s ? ns / s : 0;
          if (Math.hypot(ball.x - hole.x, ball.y - hole.y) < 15 && s < 650) { ball.vx = ball.vy = 0; ball.x = hole.x; ball.y = hole.y; sunk = .6; A.sfx('coin'); }
        },
        draw() {
          A.rr(R.x, R.y, R.w, R.h, 30, 'rgba(74,222,128,.16)', 'rgba(187,247,208,.5)', 3);
          walls.forEach(w => A.rr(w.x, w.y, w.w, w.h, 10, '#a16207'));
          A.circ(hole.x, hole.y, 17, '#052e16'); A.line(hole.x, hole.y, hole.x, hole.y - 70, '#fff', 3); A.poly([[hole.x, hole.y - 70], [hole.x + 34, hole.y - 60], [hole.x, hole.y - 50]], '#f87171');
          if (!moving() && sunk <= 0) { for (let i = 1; i <= 8; i++) A.circ(ball.x + Math.cos(ang) * i * 16, ball.y + Math.sin(ang) * i * 16, 3, `rgba(255,255,255,${.7 - i * .07})`); A.rr(ball.x - 40, ball.y + 24, 80, 10, 5, 'rgba(0,0,0,.4)'); A.rr(ball.x - 40, ball.y + 24, 80 * pow, 10, 5, pow > .75 ? '#f87171' : '#fde047'); }
          A.glow('#fff', 10); A.circ(ball.x, ball.y, 10, '#fff'); A.noglow();
        }
      };
    }});
})();
