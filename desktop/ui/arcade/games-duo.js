/* Arcade: two-player games. Player one: controller, keyboard arrows or the remote.
   Player two: the phone gamepad, or W A S D with F and G on the keyboard.
   If nobody touches player two's controls for a few seconds, the computer plays that side. */
(() => {
  'use strict';
  const D = ARC.def;
  const P1C = '#60a5fa', P2C = '#fb7185';
  const HOW2 = 'Player two plays on the phone gamepad or W A S D. Alone? The computer takes player two after 3 seconds.';

  // Who is playing player two: a person once they press anything, otherwise the computer.
  const second = A => {
    let human = false, idle = 0;
    return {
      tick(dt) { if (!human) { if (['up', 'down', 'left', 'right', 'a', 'b'].some(b => A.p2.held(b))) human = true; else idle += dt; } },
      get cpu() { return !human && idle > 3; },
      get human() { return human; }
    };
  };
  const scoreboard = (A, a, b, need, labels) => {
    A.txt(String(a), A.W / 2 - 70, 46, 44, P1C, 'center', 800);
    A.txt(String(b), A.W / 2 + 70, 46, 44, P2C, 'center', 800);
    A.txt(`first to ${need}`, A.W / 2, 46, 16, A.PAL.mute, 'center', 600);
    A.txt(labels[0], 40, 46, 18, P1C, 'left', 700);
    A.txt(labels[1], A.W - 40, 46, 18, P2C, 'right', 700);
  };
  const names = p2 => ['Player one', p2.cpu ? 'Computer' : p2.human ? 'Player two' : 'Player two…'];

  /* Hockey for two (the solo Air Hockey is in games-action) */
  D({id: 'duohockey', name: 'Hockey for Two', kind: 'Two players', levels: 8, color: ['#0ea5e9', '#e11d48'], ico: 'M3 6h18v12H3z M12 6v12 M7 12h.01 M17 12h.01',
    goal: L => `First to ${3 + Math.floor(L / 2)} goals`, how: 'Move your mallet with the arrows and hit the puck into the far goal. ' + HOW2,
    make(A) {
      const need = 3 + Math.floor(A.lvl / 2), top = 90, bot = A.H - 30, left = 40, right = A.W - 40, goalH = 230 - A.lvl * 6, cy = (top + bot) / 2;
      const p = [{x: left + 140, y: cy, vx: 0, vy: 0}, {x: right - 140, y: cy, vx: 0, vy: 0}];
      const puck = {x: A.W / 2, y: cy, vx: 0, vy: 0};
      const p2 = second(A); let sc = [0, 0], serve = 1.2, flash = 0, last = 0;
      const R = 40, PR = 24, MAX = 900 + A.lvl * 60;
      const reset = toward => { puck.x = A.W / 2; puck.y = cy; puck.vx = 0; puck.vy = 0; serve = 1; last = toward; };
      const drive = (m, inp, i, dt) => {
        const acc = 3600, ax = (inp.held('right') ? 1 : 0) - (inp.held('left') ? 1 : 0), ay = (inp.held('down') ? 1 : 0) - (inp.held('up') ? 1 : 0);
        m.vx = (m.vx + ax * acc * dt) * Math.pow(.0009, dt); m.vy = (m.vy + ay * acc * dt) * Math.pow(.0009, dt);
        move(m, i, dt);
      };
      const move = (m, i, dt) => {
        m.x += m.vx * dt; m.y += m.vy * dt;
        const lo = i ? A.W / 2 + R : left + R, hi = i ? right - R : A.W / 2 - R;
        if (m.x < lo) { m.x = lo; m.vx = 0; } if (m.x > hi) { m.x = hi; m.vx = 0; }
        if (m.y < top + R) { m.y = top + R; m.vy = 0; } if (m.y > bot - R) { m.y = bot - R; m.vy = 0; }
      };
      const cpu = (m, dt) => {
        const home = puck.x < A.W / 2;
        const tx = home ? right - 150 : Math.min(puck.x + 30, right - R), ty = home ? A.clamp(puck.y, cy - 120, cy + 120) : puck.y;
        const sp = 420 + A.lvl * 55;
        const dx = tx - m.x, dy = ty - m.y, d = Math.hypot(dx, dy) || 1;
        m.vx = dx / d * Math.min(sp, d * 8); m.vy = dy / d * Math.min(sp, d * 8);
        move(m, 1, dt);
      };
      return {
        update(dt) {
          p2.tick(dt);
          drive(p[0], A.p1, 0, dt);
          if (p2.cpu) cpu(p[1], dt); else drive(p[1], A.p2, 1, dt);
          flash = Math.max(0, flash - dt);
          if (serve > 0) { serve -= dt; if (serve <= 0) { puck.vx = (last ? 1 : -1) * 260; puck.vy = A.rnd(-120, 120); } }
          puck.x += puck.vx * dt; puck.y += puck.vy * dt;
          puck.vx *= Math.pow(.7, dt); puck.vy *= Math.pow(.7, dt);
          if (puck.y < top + PR) { puck.y = top + PR; puck.vy = Math.abs(puck.vy); A.sfx('blip'); }
          if (puck.y > bot - PR) { puck.y = bot - PR; puck.vy = -Math.abs(puck.vy); A.sfx('blip'); }
          const inGoal = Math.abs(puck.y - cy) < goalH / 2;
          if (puck.x < left + PR) { if (inGoal) { sc[1]++; flash = .8; A.sfx('boom'); reset(0); } else { puck.x = left + PR; puck.vx = Math.abs(puck.vx); A.sfx('blip'); } }
          if (puck.x > right - PR) { if (inGoal) { sc[0]++; flash = .8; A.sfx('coin'); reset(1); } else { puck.x = right - PR; puck.vx = -Math.abs(puck.vx); A.sfx('blip'); } }
          for (const m of p) {
            const dx = puck.x - m.x, dy = puck.y - m.y, d = Math.hypot(dx, dy);
            if (d < R + PR && d > 0) {
              const nx = dx / d, ny = dy / d; puck.x = m.x + nx * (R + PR); puck.y = m.y + ny * (R + PR);
              const rel = (puck.vx - m.vx) * nx + (puck.vy - m.vy) * ny;
              if (rel < 0) { puck.vx -= 1.9 * rel * nx; puck.vy -= 1.9 * rel * ny; A.sfx('hit'); }
              const s = Math.hypot(puck.vx, puck.vy); if (s > MAX) { puck.vx *= MAX / s; puck.vy *= MAX / s; }
            }
          }
          A.score = sc[0];
          if (sc[0] >= need) A.win('Player one wins ' + sc[0] + ' to ' + sc[1]);
          else if (sc[1] >= need) A.win((p2.cpu ? 'The computer' : 'Player two') + ' wins ' + sc[1] + ' to ' + sc[0]);
          A.status = serve > 0 ? 'Get ready' : '';
        },
        draw() {
          const g = A.g;
          A.rr(left, top, right - left, bot - top, 40, '#0b1324', 'rgba(255,255,255,.16)', 3);
          A.line(A.W / 2, top + 6, A.W / 2, bot - 6, 'rgba(255,255,255,.12)', 3);
          A.circ(A.W / 2, cy, 90, null, 'rgba(255,255,255,.12)', 3);
          A.rr(left - 8, cy - goalH / 2, 12, goalH, 6, P2C);
          A.rr(right - 4, cy - goalH / 2, 12, goalH, 6, P1C);
          if (flash) { g.globalAlpha = flash * .4; A.rr(left, top, right - left, bot - top, 40, '#fff'); g.globalAlpha = 1; }
          [[p[0], P1C], [p[1], P2C]].forEach(([m, c]) => { A.glow(c, 24); A.circ(m.x, m.y, R, c); A.noglow(); A.circ(m.x, m.y, R * .45, 'rgba(255,255,255,.35)'); });
          A.glow('#fff', 18); A.circ(puck.x, puck.y, PR, '#f4f5fb'); A.noglow();
          scoreboard(A, sc[0], sc[1], need, names(p2));
        }
      };
    }});

  /* Paddle: the original video game, for two */
  D({id: 'paddle', name: 'Paddle', kind: 'Two players', levels: 8, color: ['#22c55e', '#0f766e'], ico: 'M4 6v12 M20 6v12 M12 11h1v1h-1z',
    goal: L => `First to ${5 + Math.floor(L / 3)} points`, how: 'Up and down move your paddle. Hit the ball with the edge of the paddle to send it at an angle. ' + HOW2,
    make(A) {
      const need = 5 + Math.floor(A.lvl / 3), top = 90, bot = A.H - 30, PH = 130 - A.lvl * 4, PW = 18;
      const pad = [{x: 70, y: (top + bot) / 2}, {x: A.W - 70, y: (top + bot) / 2}];
      const ball = {x: A.W / 2, y: (top + bot) / 2, vx: 0, vy: 0};
      const p2 = second(A); let sc = [0, 0], serve = 1.2, dir = 1, trail = [];
      const base = 520 + A.lvl * 45;
      const reset = d => { ball.x = A.W / 2; ball.y = (top + bot) / 2; ball.vx = 0; ball.vy = 0; serve = 1; dir = d; trail = []; };
      return {
        update(dt) {
          p2.tick(dt);
          const sp = 760;
          [[pad[0], A.p1], [pad[1], A.p2]].forEach(([p, inp], i) => {
            if (i === 1 && p2.cpu) { const target = ball.vx > 0 ? ball.y : (top + bot) / 2; const d = target - p.y; p.y += Math.sign(d) * Math.min(Math.abs(d), (330 + A.lvl * 45) * dt); }
            else p.y += ((inp.held('down') ? 1 : 0) - (inp.held('up') ? 1 : 0)) * sp * dt;
            p.y = A.clamp(p.y, top + PH / 2, bot - PH / 2);
          });
          if (serve > 0) { serve -= dt; if (serve <= 0) { const a = A.rnd(-.5, .5); ball.vx = Math.cos(a) * base * dir; ball.vy = Math.sin(a) * base; } }
          ball.x += ball.vx * dt; ball.y += ball.vy * dt;
          trail.push({x: ball.x, y: ball.y}); if (trail.length > 10) trail.shift();
          if (ball.y < top + 12) { ball.y = top + 12; ball.vy = Math.abs(ball.vy); A.sfx('blip'); }
          if (ball.y > bot - 12) { ball.y = bot - 12; ball.vy = -Math.abs(ball.vy); A.sfx('blip'); }
          pad.forEach((p, i) => {
            const side = i ? -1 : 1;
            if (Math.abs(ball.x - p.x) < PW / 2 + 12 && Math.abs(ball.y - p.y) < PH / 2 + 12 && Math.sign(ball.vx) === -side) {
              const off = (ball.y - p.y) / (PH / 2), s = Math.min(Math.hypot(ball.vx, ball.vy) * 1.05, 1500), a = off * 1.0;
              ball.vx = Math.cos(a) * s * side; ball.vy = Math.sin(a) * s; ball.x = p.x + side * (PW / 2 + 12); A.sfx('hit');
            }
          });
          if (ball.x < 20) { sc[1]++; A.sfx('boom'); reset(-1); }
          if (ball.x > A.W - 20) { sc[0]++; A.sfx('coin'); reset(1); }
          A.score = sc[0];
          if (sc[0] >= need) A.win('Player one wins ' + sc[0] + ' to ' + sc[1]);
          else if (sc[1] >= need) A.win((p2.cpu ? 'The computer' : 'Player two') + ' wins ' + sc[1] + ' to ' + sc[0]);
          A.status = serve > 0 ? 'Get ready' : '';
        },
        draw() {
          const g = A.g;
          A.rr(30, top, A.W - 60, bot - top, 24, '#08120e', 'rgba(255,255,255,.12)', 2);
          for (let y = top + 16; y < bot - 10; y += 34) A.rr(A.W / 2 - 3, y, 6, 18, 3, 'rgba(255,255,255,.14)');
          trail.forEach((t, i) => { g.globalAlpha = i / trail.length * .35; A.circ(t.x, t.y, 12, '#a7f3d0'); }); g.globalAlpha = 1;
          [[pad[0], P1C], [pad[1], P2C]].forEach(([p, c]) => { A.glow(c, 20); A.rr(p.x - PW / 2, p.y - PH / 2, PW, PH, 9, c); A.noglow(); });
          A.glow('#fff', 16); A.circ(ball.x, ball.y, 12, '#f4f5fb'); A.noglow();
          scoreboard(A, sc[0], sc[1], need, names(p2));
        }
      };
    }});

  /* Trails: light cycles. Don't hit a wall or any trail. */
  D({id: 'trails', name: 'Trails', kind: 'Two players', levels: 8, color: ['#06b6d4', '#f43f5e'], ico: 'M4 18V8h6v6h6V4 M20 20v-6h-4',
    goal: L => `Win ${2 + Math.floor(L / 4)} rounds`, how: 'You never stop moving. Turn with the arrows and make the other side crash into a wall or a trail. ' + HOW2,
    make(A) {
      const need = 2 + Math.floor(A.lvl / 4), CS = 16, top = 90, COLS = Math.floor((A.W - 80) / CS), ROWS = Math.floor((A.H - top - 30) / CS), ox = (A.W - COLS * CS) / 2;
      const p2 = second(A); let sc = [0, 0], grid, bikes, acc = 0, pause = 1.2, msg = '';
      const step = Math.max(.045, .085 - A.lvl * .005);
      const D4 = {up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0]};
      const round = () => {
        grid = new Uint8Array(COLS * ROWS);
        const my = Math.floor(ROWS / 2);
        bikes = [{x: 8, y: my, d: 'right', next: 'right', dead: false}, {x: COLS - 9, y: my, d: 'left', next: 'left', dead: false}];
        bikes.forEach((b, i) => { grid[b.y * COLS + b.x] = i + 1; });
        pause = 1.2; acc = 0;
      };
      const free = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS && !grid[y * COLS + x];
      const room = (x, y, d) => { let n = 0; const [dx, dy] = D4[d]; for (let i = 1; i < 12 && free(x + dx * i, y + dy * i); i++) n++; return n; };
      const opposite = {up: 'down', down: 'up', left: 'right', right: 'left'};
      const cpu = b => {
        const opts = Object.keys(D4).filter(d => d !== opposite[b.d]);
        let best = b.d, bs = -1;
        for (const d of opts) { const [dx, dy] = D4[d]; if (!free(b.x + dx, b.y + dy)) continue; const s = room(b.x, b.y, d) + (d === b.d ? 1.5 : 0) + Math.random() * (A.lvl < 3 ? 4 : 1); if (s > bs) { bs = s; best = d; } }
        b.next = best;
      };
      round();
      return {
        update(dt) {
          p2.tick(dt);
          if (pause > 0) { pause -= dt; return; }
          [[bikes[0], A.p1], [bikes[1], A.p2]].forEach(([b, inp], i) => {
            if (i === 1 && p2.cpu) return;
            for (const d of Object.keys(D4)) if (inp.pressed(d) && d !== opposite[b.d]) b.next = d;
          });
          acc += dt;
          while (acc >= step) {
            acc -= step;
            if (p2.cpu) cpu(bikes[1]);
            const targets = bikes.map(b => { b.d = b.next; const [dx, dy] = D4[b.d]; return {x: b.x + dx, y: b.y + dy}; });
            bikes.forEach((b, i) => { const t = targets[i]; if (!free(t.x, t.y)) b.dead = true; });
            if (targets[0].x === targets[1].x && targets[0].y === targets[1].y) bikes.forEach(b => { b.dead = true; });
            bikes.forEach((b, i) => { if (!b.dead) { b.x = targets[i].x; b.y = targets[i].y; grid[b.y * COLS + b.x] = i + 1; } });
            if (bikes[0].dead || bikes[1].dead) {
              A.sfx('boom');
              if (bikes[0].dead && !bikes[1].dead) { sc[1]++; msg = (p2.cpu ? 'The computer' : 'Player two') + ' takes the round'; }
              else if (bikes[1].dead && !bikes[0].dead) { sc[0]++; msg = 'Player one takes the round'; }
              else msg = 'Both crashed. Again.';
              A.score = sc[0];
              if (sc[0] >= need) return A.win('Player one wins ' + sc[0] + ' to ' + sc[1]);
              if (sc[1] >= need) return A.win((p2.cpu ? 'The computer' : 'Player two') + ' wins ' + sc[1] + ' to ' + sc[0]);
              round(); return;
            }
          }
          msg = '';
        },
        draw() {
          A.rr(ox - 6, top - 6, COLS * CS + 12, ROWS * CS + 12, 14, '#050a14', 'rgba(255,255,255,.14)', 2);
          const g = A.g;
          for (let k = 0; k < grid.length; k++) if (grid[k]) { g.fillStyle = grid[k] === 1 ? 'rgba(96,165,250,.75)' : 'rgba(251,113,133,.75)'; g.fillRect(ox + (k % COLS) * CS + 1, top + Math.floor(k / COLS) * CS + 1, CS - 2, CS - 2); }
          bikes.forEach((b, i) => { const c = i ? P2C : P1C; A.glow(c, 22); A.rr(ox + b.x * CS - 2, top + b.y * CS - 2, CS + 4, CS + 4, 5, '#fff'); A.noglow(); });
          scoreboard(A, sc[0], sc[1], need, names(p2));
          if (pause > 0) A.txt(msg || 'Ready', A.W / 2, A.H / 2, 34, '#fff', 'center', 800);
        }
      };
    }});

  /* Four in a row, for two people on one wall */
  D({id: 'four2', name: 'Four Together', kind: 'Two players', levels: 5, color: ['#3b82f6', '#e11d48'], ico: 'M4 4h16v16H4z M8 8h.01 M16 8h.01 M8 16h.01 M16 16h.01',
    goal: L => `Win ${1 + Math.floor(L / 2)} games`, how: 'Take turns. Left and right pick a column, A drops your piece. Player two can also share player one’s controller.',
    make(A) {
      const need = 1 + Math.floor(A.lvl / 2), C = 7, R = 6;
      let b, col, turn, drop, winLine, wait, sc = [0, 0], starter = 1, msg = '';
      const lines = []; for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) { const l = [0, 1, 2, 3].map(i => [r + dr * i, c + dc * i]); if (l.every(([y, x]) => y >= 0 && y < R && x >= 0 && x < C)) lines.push(l.map(([y, x]) => y * C + x)); }
      const top = c => { for (let r = R - 1; r >= 0; r--) if (!b[r * C + c]) return r; return -1; };
      const fresh = () => { b = Array(C * R).fill(0); col = 3; turn = starter; drop = null; winLine = null; wait = 0; };
      fresh();
      return {
        update(dt) {
          if (drop) { drop.t -= dt; if (drop.t <= 0) drop = null; }
          if (wait > 0) { wait -= dt; if (wait <= 0) { starter = 3 - starter; fresh(); } return; }
          const inp = turn === 1 ? A.p1 : A.p2, any = {nav: d => inp.pressed(d) || A.nav(d), go: () => inp.pressed('a') || inp.pressed('down') || A.pressed('a')};
          if (any.nav('left') && col > 0) { col--; A.sfx('move'); }
          if (any.nav('right') && col < C - 1) { col++; A.sfx('move'); }
          if (any.go()) {
            const r = top(col);
            if (r >= 0) {
              b[r * C + col] = turn; drop = {k: r * C + col, t: .25}; A.sfx(turn === 1 ? 'blip' : 'hit');
              const w = lines.find(l => b[l[0]] && l.every(k => b[k] === b[l[0]]));
              if (w) { winLine = w; sc[turn - 1]++; msg = (turn === 1 ? 'Player one' : 'Player two') + ' connects four'; A.sfx('win'); wait = 2.2; A.score = sc[0];
                if (sc[turn - 1] >= need) return A.win(msg + ' and wins ' + sc[turn - 1] + ' to ' + sc[2 - turn]); }
              else if (b.every(Boolean)) { msg = 'A draw'; wait = 2; }
              else turn = 3 - turn;
            } else A.sfx('bad');
          }
          A.status = wait > 0 ? msg : (turn === 1 ? 'Player one' : 'Player two') + '’s move';
        },
        draw() {
          const S = 82, ox = (A.W - C * S) / 2, oy = 150, colr = turn === 1 ? P1C : P2C;
          if (wait <= 0) A.circ(ox + col * S + S / 2, oy - 46, 30, colr);
          A.rr(ox - 14, oy - 14, C * S + 28, R * S + 28, 26, '#151b2e');
          for (let k = 0; k < C * R; k++) {
            const x = ox + (k % C) * S + S / 2, yy = oy + Math.floor(k / C) * S + S / 2, v = b[k]; let y = yy;
            if (drop && drop.k === k) y = yy - drop.t / .25 * (yy - oy + 40);
            A.circ(x, yy, 31, '#070a14');
            if (v) { const c = v === 1 ? P1C : P2C; if (winLine && winLine.includes(k)) A.glow(c, 26); A.circ(x, y, 30, c); A.noglow(); }
          }
          scoreboard(A, sc[0], sc[1], need, ['Player one', 'Player two']);
        }
      };
    }});
})();
