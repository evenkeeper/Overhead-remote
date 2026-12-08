/* Overhead Arcade: a small game console inside Overhead.
   Games register with ARC.def(...). Everything is drawn on one 1280x720 canvas. */
window.ARC = (() => {
  'use strict';
  const W = 1280, H = 720, K = 1.5;
  const PAL = {bg: '#07070d', ink: '#f4f5fb', mute: 'rgba(232,235,248,.58)', dim: 'rgba(255,255,255,.08)', line: 'rgba(255,255,255,.14)',
    violet: '#a99cff', teal: '#5eead4', amber: '#fbbf24', rose: '#fb7185', sky: '#60a5fa', lime: '#a3e635', green: '#4ade80', orange: '#fb923c', pink: '#f472b6', red: '#f87171'};
  const BTNS = ['up', 'down', 'left', 'right', 'a', 'b', 'x', 'y', 'start'];
  const defs = [];
  let cv = null, g = null, on = false, raf = 0, lastT = 0, mode = 'menu', sel = 0, scroll = 0, cur = null, inst = null, api = null;
  let lvl = 1, pick = 1, menuI = 0, result = null, hooks = {}, fade = 0, t0 = 0;
  const src = {kb: {}, k2: {}, x: {}, r: {}, ph: {}}, taps = new Set();
  /* Two players: player one is the keyboard arrows, the controller or the remote; player two is the phone or W A S D. */
  const P = [{now: {}, prev: {}}, {now: {}, prev: {}}];
  let prev = {}, now = {}; const rep = {};

  /* ---------- saves ---------- */
  let save = {};
  try { save = JSON.parse(localStorage.getItem('overhead-arcade') || '{}') || {}; } catch (e) { save = {}; }
  const persist = () => { try { localStorage.setItem('overhead-arcade', JSON.stringify(save)); } catch (e) {} };
  const rec = id => save[id] || (save[id] = {u: 1, best: 0});

  /* ---------- input ---------- */
  function readInput(dt) {
    prev = now; now = {};
    for (const b of BTNS) now[b] = taps.has(b) || !!(src.kb[b] || src.k2[b] || src.x[b] || src.r[b] || src.ph[b]);
    for (const [i, list] of [[0, ['kb', 'x', 'r']], [1, ['ph', 'k2']]]) { P[i].prev = P[i].now; P[i].now = {}; for (const b of BTNS) P[i].now[b] = list.some(k => src[k][b]); }
    taps.clear();
    for (const b of BTNS) { if (now[b] && !prev[b]) rep[b] = .3; else if (now[b]) rep[b] -= dt; }
  }
  const held = b => !!now[b];
  const pressed = b => !!now[b] && !prev[b];
  const nav = b => { if (pressed(b)) return true; if (now[b] && rep[b] <= 0) { rep[b] = .085; return true; } return false; };
  const dirPressed = () => ['up', 'down', 'left', 'right'].find(nav) || null;

  /* ---------- sound ---------- */
  let AC = null, master = null;
  function tone(f1, f2, dur, vol, type, delay = 0) {
    const t = AC.currentTime + .01 + delay, o = AC.createOscillator(), v = AC.createGain();
    o.type = type; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    v.gain.setValueAtTime(.0001, t); v.gain.linearRampToValueAtTime(vol, t + .008); v.gain.exponentialRampToValueAtTime(.0001, t + dur + .05);
    o.connect(v); v.connect(master); o.start(t); o.stop(t + dur + .08);
  }
  function sfx(name) {
    try {
      if (!AC) { AC = new (window.AudioContext || window.webkitAudioContext)(); master = AC.createGain(); master.gain.value = .5; master.connect(AC.destination); }
      if (AC.state === 'suspended') AC.resume();
      if (typeof name === 'number') return tone(name, name, .28, .07, 'triangle');
      switch (name) {
        case 'move': return tone(1500, 1250, .03, .03, 'sine');
        case 'blip': return tone(660, 880, .05, .05, 'square');
        case 'hit': return tone(240, 140, .07, .07, 'square');
        case 'coin': tone(988, 988, .06, .05, 'square'); return tone(1319, 1319, .12, .05, 'square', .06);
        case 'jump': return tone(280, 620, .13, .05, 'triangle');
        case 'shoot': return tone(900, 300, .08, .04, 'square');
        case 'boom': return tone(140, 35, .4, .12, 'sawtooth');
        case 'select': return tone(720, 1080, .08, .05, 'sine');
        case 'back': return tone(700, 420, .09, .05, 'sine');
        case 'bad': return tone(180, 120, .18, .07, 'square');
        case 'win': [523, 659, 784, 1046].forEach((f, i) => tone(f, f, .16, .06, 'triangle', i * .09)); return;
        case 'lose': [392, 330, 262, 196].forEach((f, i) => tone(f, f * .98, .18, .06, 'triangle', i * .12)); return;
      }
    } catch (e) {}
  }

  /* ---------- drawing helpers ---------- */
  function rr(x, y, w, h, r, fill, stroke, lw) { g.beginPath(); g.roundRect(x, y, w, h, r); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 2; g.stroke(); } }
  function circ(x, y, r, fill, stroke, lw) { g.beginPath(); g.arc(x, y, Math.max(0, r), 0, Math.PI * 2); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 2; g.stroke(); } }
  function line(x1, y1, x2, y2, c, lw = 2) { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.strokeStyle = c; g.lineWidth = lw; g.lineCap = 'round'; g.stroke(); }
  function poly(pts, fill, stroke, lw) { g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 2; g.stroke(); } }
  function txt(s, x, y, size = 24, color = PAL.ink, align = 'center', weight = 600) { g.font = `${weight} ${size}px Manrope, system-ui, sans-serif`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(String(s), x, y); }
  function glow(c, b) { g.shadowColor = c; g.shadowBlur = b; }
  function noglow() { g.shadowBlur = 0; g.shadowColor = 'transparent'; }
  const rnd = (a, b) => a + Math.random() * (b - a), irnd = (a, b) => Math.floor(rnd(a, b + 1)), pickOne = a => a[Math.floor(Math.random() * a.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const hit = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

  /* ---------- registry ---------- */
  function def(d) { d.levels = d.levels || 20; defs.push(d); }

  /* ---------- flow ---------- */
  function startLevel(n) {
    lvl = n; mode = 'play'; result = null; t0 = performance.now();
    api = {W, H, PAL, lvl, held, pressed, nav, dir: dirPressed, sfx, rr, circ, line, poly, txt, glow, noglow, rnd, irnd, pick: pickOne, clamp, shuffle, hit,
      score: 0, status: '', get g() { return g; },
      p1: {held: b => !!P[0].now[b], pressed: b => !!P[0].now[b] && !P[0].prev[b]},
      p2: {held: b => !!P[1].now[b], pressed: b => !!P[1].now[b] && !P[1].prev[b]},
      win(msg) { if (mode === 'play') end(true, msg); }, lose(msg) { if (mode === 'play') end(false, msg); }};
    inst = cur.make(api);
    fade = 1;
  }
  function end(won, msg) {
    const r = rec(cur.id);
    if (won) r.u = Math.max(r.u, Math.min(cur.levels, lvl + 1));
    if (api.score > r.best) r.best = api.score;
    persist();
    result = {won, msg: msg || (won ? 'Level cleared' : 'Not this time'), score: api.score, last: won && lvl >= cur.levels};
    mode = 'done'; menuI = 0; sfx(won ? 'win' : 'lose');
  }
  function doneOptions() { return result.won ? (result.last ? ['Play again', 'All games'] : ['Next level', 'Play again', 'All games']) : ['Try again', 'All games']; }

  function step(dt) {
    if (fade > 0) fade = Math.max(0, fade - dt * 3);
    if (mode === 'menu') {
      const n = defs.length, c = 6;
      const d = dirPressed();
      if (d) {
        let i = sel;
        if (d === 'left' && i % c > 0) i--; else if (d === 'right' && i % c < c - 1 && i < n - 1) i++;
        else if (d === 'up' && i >= c) i -= c; else if (d === 'down' && i + c < n) i += c; else if (d === 'down' && Math.floor(i / c) < Math.floor((n - 1) / c)) i = n - 1;
        if (i !== sel) { sel = i; sfx('move'); }
      }
      const row = Math.floor(sel / c); if (row < scroll) scroll = row; if (row > scroll + 3) scroll = row - 3;
      if (pressed('a') || pressed('start')) { cur = defs[sel]; pick = rec(cur.id).u; mode = 'intro'; sfx('select'); }
      else if (pressed('b')) { sfx('back'); if (hooks.exit) hooks.exit(); }
      return;
    }
    if (mode === 'intro') {
      const u = rec(cur.id).u;
      if (nav('left') && pick > 1) { pick--; sfx('move'); }
      if (nav('right') && pick < u) { pick++; sfx('move'); }
      if (pressed('a') || pressed('start')) { sfx('select'); startLevel(pick); }
      else if (pressed('b')) { mode = 'menu'; sfx('back'); }
      return;
    }
    if (mode === 'play') {
      if (pressed('start')) { mode = 'pause'; menuI = 0; sfx('select'); return; }
      inst.update(Math.min(dt, 1 / 30));
      return;
    }
    if (mode === 'pause' || mode === 'done') {
      const opts = mode === 'pause' ? ['Resume', 'Restart level', 'All games'] : doneOptions();
      if (nav('up') || nav('left')) { menuI = (menuI + opts.length - 1) % opts.length; sfx('move'); }
      if (nav('down') || nav('right')) { menuI = (menuI + 1) % opts.length; sfx('move'); }
      if (mode === 'pause' && (pressed('start') || pressed('b'))) { mode = 'play'; sfx('back'); return; }
      if (mode === 'done' && pressed('b')) { mode = 'intro'; pick = rec(cur.id).u; sfx('back'); return; }
      if (pressed('a')) {
        const o = opts[menuI]; sfx('select');
        if (o === 'Resume') mode = 'play';
        else if (o === 'Restart level' || o === 'Try again' || o === 'Play again') startLevel(lvl);
        else if (o === 'Next level') startLevel(lvl + 1);
        else { mode = 'menu'; }
      }
    }
  }

  /* ---------- screens ---------- */
  function background(c1, c2) {
    g.fillStyle = PAL.bg; g.fillRect(0, 0, W, H);
    const gr = g.createRadialGradient(W * .25, -80, 40, W * .25, -80, 900); gr.addColorStop(0, (c1 || '#3b2f8f') + '55'); gr.addColorStop(1, '#00000000');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    const gr2 = g.createRadialGradient(W * .9, H + 60, 40, W * .9, H + 60, 800); gr2.addColorStop(0, (c2 || '#0e4f6b') + '44'); gr2.addColorStop(1, '#00000000');
    g.fillStyle = gr2; g.fillRect(0, 0, W, H);
  }
  const paths = {};
  function icon(d, x, y, s, color = '#fff', lw = 1.8) {
    const p = paths[d] || (paths[d] = new Path2D(d));
    g.save(); g.translate(x - 12 * s, y - 12 * s); g.scale(s, s); g.strokeStyle = color; g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(p); g.restore();
  }
  function grad(x, y, w, h, c) { const gr = g.createLinearGradient(x, y, x + w, y + h); gr.addColorStop(0, c[0]); gr.addColorStop(1, c[1]); return gr; }

  function drawMenu() {
    background('#4c3fb0', '#0e5f6b');
    txt('Arcade', 55, 62, 52, PAL.ink, 'left', 300);
    txt(`${defs.length} games with levels. Pick one with the arrows, press A to play.`, 57, 106, 19, PAL.mute, 'left', 500);
    const d = defs[sel], r = rec(d.id);
    txt(d.name, W - 55, 58, 30, PAL.ink, 'right', 600);
    txt(`${d.kind} · Level ${r.u} of ${d.levels}${r.best ? ' · Best ' + r.best : ''}`, W - 55, 96, 17, PAL.mute, 'right', 500);
    const c = 6, cw = 180, ch = 112, gap = 18, x0 = (W - (c * cw + (c - 1) * gap)) / 2, y0 = 150;
    g.save(); g.beginPath(); g.rect(0, 132, W, 540); g.clip();
    defs.forEach((dd, i) => {
      const row = Math.floor(i / c) - scroll; if (row < -1 || row > 4) return;
      const x = x0 + (i % c) * (cw + gap), y = y0 + row * (ch + gap), f = i === sel, s = f ? 1.06 : 1;
      g.save(); g.translate(x + cw / 2, y + ch / 2); g.scale(s, s); g.translate(-cw / 2, -ch / 2);
      if (f) glow(dd.color[0], 30);
      rr(0, 0, cw, ch, 22, grad(0, 0, cw, ch, dd.color));
      noglow();
      rr(0, 0, cw, ch, 22, null, f ? '#ffffff' : 'rgba(255,255,255,.22)', f ? 3 : 1.2);
      icon(dd.ico, cw / 2, 44, 1.45, '#fff', 1.8);
      txt(dd.name, 14, ch - 20, 16, '#fff', 'left', 700);
      const u = rec(dd.id).u; txt(`${u}/${dd.levels}`, cw - 14, ch - 20, 13, 'rgba(255,255,255,.75)', 'right', 600);
      g.restore();
    });
    g.restore();
    const fadeG = g.createLinearGradient(0, 640, 0, 672); fadeG.addColorStop(0, 'rgba(7,7,13,0)'); fadeG.addColorStop(1, 'rgba(7,7,13,1)'); g.fillStyle = fadeG; g.fillRect(0, 640, W, 32); g.fillStyle = PAL.bg; g.fillRect(0, 672, W, 48);
    const rowsN = Math.ceil(defs.length / c); if (rowsN > 4) txt(`Rows ${scroll + 1} to ${Math.min(rowsN, scroll + 4)} of ${rowsN}`, W - 55, H - 22, 14, 'rgba(232,235,248,.4)', 'right', 500);
    hint('Arrows choose  ·  A play  ·  B back to Overhead');
  }
  function hint(s) { txt(s, W / 2, H - 22, 16, 'rgba(232,235,248,.5)', 'center', 500); }
  function card(title, sub, colors) {
    g.fillStyle = 'rgba(4,4,10,.6)'; g.fillRect(0, 0, W, H);
    const w = 720, h = 420, x = (W - w) / 2, y = (H - h) / 2;
    glow('rgba(0,0,0,.7)', 50); rr(x, y, w, h, 36, 'rgba(22,22,36,.94)'); noglow();
    rr(x, y, w, h, 36, null, 'rgba(255,255,255,.14)', 1.5);
    g.save(); g.beginPath(); g.roundRect(x, y, w, 8, [36, 36, 0, 0]); g.restore();
    rr(x + 40, y + 34, 64, 64, 18, grad(x + 40, y + 34, 64, 64, colors));
    icon(cur.ico, x + 72, y + 66, 1.4);
    txt(title, x + 124, y + 56, 34, PAL.ink, 'left', 700);
    txt(sub, x + 124, y + 88, 17, PAL.mute, 'left', 500);
    return {x, y, w, h};
  }
  function drawIntro() {
    background(cur.color[0], cur.color[1]);
    const r = rec(cur.id), b = card(cur.name, cur.kind, cur.color);
    txt('Level', b.x + b.w / 2, b.y + 150, 20, PAL.mute, 'center', 600);
    txt(pick, b.x + b.w / 2, b.y + 200, 64, PAL.ink, 'center', 300);
    txt('‹', b.x + b.w / 2 - 110, b.y + 200, 54, pick > 1 ? PAL.ink : 'rgba(255,255,255,.15)', 'center', 300);
    txt('›', b.x + b.w / 2 + 110, b.y + 200, 54, pick < r.u ? PAL.ink : 'rgba(255,255,255,.15)', 'center', 300);
    txt(cur.goal(pick), b.x + b.w / 2, b.y + 268, 21, PAL.ink, 'center', 500);
    txt(cur.how, b.x + b.w / 2, b.y + 306, 17, PAL.mute, 'center', 500);
    txt(`${r.u} of ${cur.levels} levels open${r.best ? ' · best score ' + r.best : ''}`, b.x + b.w / 2, b.y + 346, 15, 'rgba(232,235,248,.45)', 'center', 500);
    rr(b.x + b.w / 2 - 90, b.y + b.h - 58, 180, 44, 22, '#ffffff'); txt('Play', b.x + b.w / 2, b.y + b.h - 36, 18, '#0b0b12', 'center', 700);
    hint('◀ ▶ choose a level  ·  A play  ·  B all games');
  }
  function drawPlay() {
    background(cur.color[0], cur.color[1]);
    g.save(); inst.draw(); g.restore(); noglow(); g.globalAlpha = 1;
    txt(`${cur.name} · Level ${lvl}`, 24, 24, 18, 'rgba(244,245,251,.82)', 'left', 600);
    txt(api.status || '', W - 24, 24, 18, 'rgba(244,245,251,.82)', 'right', 600);
    if (performance.now() - t0 < 2600) { const a = 1 - Math.max(0, (performance.now() - t0 - 1800) / 800); g.globalAlpha = a; g.font = '500 16px Manrope, system-ui, sans-serif'; const hw = Math.min(W - 80, g.measureText(cur.how).width + 48); rr(W / 2 - hw / 2, 44, hw, 40, 20, 'rgba(10,10,18,.8)'); txt(cur.how, W / 2, 64, 16, PAL.ink, 'center', 500); g.globalAlpha = 1; }
  }
  function drawMenuCard(title, sub, opts) {
    const b = card(title, sub, cur.color);
    opts.forEach((o, i) => { const y = b.y + 150 + i * 70, f = i === menuI; rr(b.x + 160, y, b.w - 320, 54, 27, f ? '#ffffff' : 'rgba(255,255,255,.07)'); txt(o, b.x + b.w / 2, y + 27, 20, f ? '#0b0b12' : PAL.ink, 'center', 700); });
  }
  function draw() {
    g.setTransform(K, 0, 0, K, 0, 0); g.globalAlpha = 1; noglow();
    if (mode === 'menu') drawMenu();
    else if (mode === 'intro') drawIntro();
    else if (mode === 'play') drawPlay();
    else if (mode === 'pause') { drawPlay(); drawMenuCard('Paused', `${cur.name} · Level ${lvl}`, ['Resume', 'Restart level', 'All games']); }
    else if (mode === 'done') { drawPlay(); drawMenuCard(result.won ? (result.last ? 'You finished every level' : 'Level cleared') : 'Not this time', result.msg + (result.score ? ` · score ${result.score}` : ''), doneOptions()); }
    if (fade > 0) { g.fillStyle = `rgba(7,7,13,${fade})`; g.fillRect(0, 0, W, H); }
  }
  function loop(t) {
    if (!on) return;
    raf = requestAnimationFrame(loop);
    const dt = Math.min(.05, Math.max(0, (t - (lastT || t)) / 1000)); lastT = t;
    readInput(dt);
    try { step(dt); draw(); }
    catch (e) { console.error('[arcade]', e); if (mode === 'play' && cur) { result = {won: false, msg: 'This level hit a problem', score: 0}; mode = 'done'; menuI = 0; } else mode = 'menu'; }
  }

  /* ---------- outside world ---------- */
  const KEY2 = {w: 'up', W: 'up', a: 'left', A: 'left', s: 'down', S: 'down', d: 'right', D: 'right', f: 'a', F: 'a', g: 'b', G: 'b'};
  const KEYMAP = {ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'a', ' ': 'a', z: 'a', Z: 'a', x: 'b', X: 'b', Backspace: 'b', c: 'x', C: 'x', v: 'y', V: 'y', Escape: 'start', p: 'start', P: 'start'};
  return {
    def, defs, PAL,
    mount(canvas, h) { cv = canvas; g = cv.getContext('2d'); hooks = h || {}; },
    open() { if (!g) return; on = true; mode = 'menu'; lastT = 0; for (const k in src) src[k] = {}; prev = {}; now = {}; cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); if (hooks.gameMode) hooks.gameMode(true); },
    close() { on = false; cancelAnimationFrame(raf); for (const k in src) src[k] = {}; if (hooks.gameMode) hooks.gameMode(false); if (AC && AC.state === 'running') AC.suspend().catch(() => {}); },
    get active() { return on; },
    key(e, down) { const k2 = KEY2[e.key]; if (k2) { src.k2[k2] = down; return true; } const b = KEYMAP[e.key]; if (!b) return false; src.kb[b] = down; return true; },
    set(source, b, down) { if (BTNS.includes(b) && src[source]) src[source][b] = !!down; },
    setAll(source, state) { const s = {}; for (const b of BTNS) s[b] = !!(state && state[b]); src[source] = s; },
    tap(b) { if (BTNS.includes(b)) taps.add(b); },
    stats() { return {games: defs.length, levels: defs.reduce((n, d) => n + d.levels, 0)}; },
    _test: {startLevel: (i, n) => { cur = defs[i]; on = true; startLevel(n); }, step: dt => { readInput(dt); step(dt); draw(); }, mode: () => mode, src}
  };
})();
