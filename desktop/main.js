'use strict';
const { powerMonitor } = require('electron');
const { app, BrowserWindow, WebContentsView, screen, ipcMain, shell, Tray, Menu, nativeImage, powerSaveBlocker, globalShortcut, session, safeStorage, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn, execFile } = require('child_process');
const W = require('./lib/win');
const { createServer } = require('./lib/server');
const { fetchCalendar } = require('./lib/calendar');
const FW = require('./lib/firewall');
const { createUpdater } = require('./lib/updater');
const claude = require('./lib/claude');
const news = require('./lib/news');
const { pathToFileURL } = require('url');
const QRCode = require('qrcode');
const dgram = require('dgram');
const os = require('os');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling');
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

/* ---------- settings ---------- */
const DEFAULTS = { display: 'Auto', autostart: true, ytLayout: 'TV', drmBrowser: 'Edge', spotifyMode: 'App', screenOffAtSleep: false, adblock: true, port: 8080, retroPath: '', calendarUrl: '', claudeKeyEnc: '', phoneTokens: [], firstRun: true, firewallAsked: false };
const store = {
  data: {}, file: '', t: null,
  load() { this.file = path.join(app.getPath('userData'), 'settings.json'); try { this.data = Object.assign({}, DEFAULTS, JSON.parse(fs.readFileSync(this.file, 'utf8'))); } catch (e) { this.data = Object.assign({}, DEFAULTS); } },
  get(k) { return k in this.data ? this.data[k] : DEFAULTS[k]; },
  set(k, v) { this.data[k] = v; clearTimeout(this.t); this.t = setTimeout(() => { try { fs.writeFileSync(this.file, JSON.stringify(this.data, null, 1)); } catch (e) {} }, 200); }
};
const secret = {
  get() { const e = store.get('claudeKeyEnc'); if (!e) return ''; try { return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(e, 'base64')) : Buffer.from(e, 'base64').toString(); } catch (x) { return ''; } },
  set(v) { const b = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(v) : Buffer.from(v); store.set('claudeKeyEnc', v ? b.toString('base64') : ''); }
};

/* ---------- state ---------- */
let main = null, overlay = null, tray = null, server = null, view = null, viewApp = null, ext = null, ctx = 'ui';
let overlayBusy = false, cursor = { on: false, x: 0, y: 0 }, blocker = null, phones = 0, calendar = { ok: false, events: [], error: 'No calendar connected' }, lastState = {}, claudeHistory = [];
const blockers = { awake: null, screen: null };
const ASSETS = path.join(__dirname, 'assets');
const TV_UA = 'Mozilla/5.0 (SMART-TV; LINUX; Tizen 6.5) AppleWebKit/537.36 (KHTML, like Gecko) 85.0.4183.93/6.5 TV Safari/537.36';
const log = (...a) => { try { console.log('[overhead]', ...a); } catch (e) {} };

/* ---------- displays ---------- */
function displays() { return screen.getAllDisplays(); }
function targetDisplay() {
  const all = displays(), pref = store.get('display'), primary = screen.getPrimaryDisplay();
  if (pref && pref.startsWith('Screen ')) { const i = parseInt(pref.slice(7), 10) - 1; if (all[i]) return all[i]; }
  return all.find(d => d.id !== primary.id) || primary;
}
function place() {
  const d = targetDisplay();
  if (main) { const fs_ = main.isFullScreen(); if (fs_) main.setFullScreen(false); main.setBounds(d.bounds); main.setFullScreen(true); }
  if (overlay) overlay.setBounds(d.bounds);
  fitView();
}

/* ---------- windows ---------- */
function icon() { const p = path.join(ASSETS, 'icon.png'); return fs.existsSync(p) ? nativeImage.createFromPath(p) : undefined; }
function createMain() {
  const d = targetDisplay();
  main = new BrowserWindow({
    x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height,
    show: false, frame: false, backgroundColor: '#050507', autoHideMenuBar: true, icon: icon(), title: 'Overhead',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: false, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' }
  });
  main.setMenu(null);
  main.loadFile(path.join(__dirname, 'ui', 'index.html'));
  main.once('ready-to-show', () => { main.setFullScreen(true); main.show(); main.focus(); });
  main.on('resize', fitView);
  main.on('focus', () => { if (ctx === 'external') setCtx('ui'); });
  main.on('closed', () => { main = null; app.quit(); });
  if (process.env.OH_DEBUG) main.webContents.on('console-message', (e, ...rest) => { const m = e && e.message != null ? e : { level: rest[0], message: rest[1], lineNumber: rest[2] }; log('ui:', m.level, m.message, m.lineNumber || ''); });
  main.webContents.on('render-process-gone', () => setTimeout(() => main && main.reload(), 800));
  main.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) openApp({ id: 'wb', name: 'Web', url, mode: 'web' }); return { action: 'deny' }; });
  main.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); openApp({ id: 'wb', name: 'Web', url, mode: 'web' }); } });
}
function createOverlay() {
  const d = targetDisplay();
  overlay = new BrowserWindow({
    x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height,
    show: false, frame: false, transparent: true, resizable: false, movable: false, focusable: false, skipTaskbar: true, hasShadow: false, alwaysOnTop: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: false, backgroundThrottling: false }
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setIgnoreMouseEvents(true);
  overlay.loadFile(path.join(__dirname, 'ui', 'overlay.html'));
}
function overlayShow() { if (overlay && !overlay.isVisible()) { overlay.setBounds(targetDisplay().bounds); overlay.showInactive(); overlay.setAlwaysOnTop(true, 'screen-saver'); } }
function overlayMaybeHide() { if (overlay && overlay.isVisible() && !overlayBusy && !cursor.on) overlay.hide(); }
function toOverlay(kind, data) { if (!overlay) return; overlayShow(); overlayBusy = true; overlay.webContents.send('ov', { kind, data }); }
function sendUI(ch, data) { if (main && !main.isDestroyed()) main.webContents.send(ch, data); }
function setCtx(c) { ctx = c; sendUI('ctx', c); if (c === 'ui') { cursorOff(); } pushState(); }

function focusMain() {
  if (!main) return;
  if (main.isMinimized()) main.restore();
  main.setAlwaysOnTop(true, 'screen-saver'); main.show();
  W.key(W.VK.MENU, false); W.key(W.VK.MENU, true);
  main.focus(); main.webContents.focus();
  setTimeout(() => { if (main) main.setAlwaysOnTop(false); }, 400);
}

/* ---------- apps inside Overhead ---------- */
function appsSession() { return session.fromPartition('persist:apps'); }
function fitView() { if (view && main) { const [w, h] = main.getContentSize(); view.setBounds({ x: 0, y: 0, width: w, height: h }); } }
function ytId(u) {
  try { const x = new URL(u); if (/youtu\.be$/.test(x.hostname)) return x.pathname.slice(1, 12) || ''; if (/youtube\.com$/.test(x.hostname)) { if (x.searchParams.get('v')) return x.searchParams.get('v'); const m = x.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]{6,})/); if (m) return m[1]; } } catch (e) {}
  return '';
}
function spotifyUri(u, q) {
  if (q) return 'spotify:search:' + encodeURIComponent(q);
  try { const x = new URL(u); if (/spotify\.com$/.test(x.hostname)) { const m = x.pathname.match(/\/(track|album|playlist|artist|episode|show)\/(\w+)/); if (m) return `spotify:${m[1]}:${m[2]}`; } } catch (e) {}
  return 'spotify:';
}
/* ---------- apps that open inside Overhead ----------
   Up to three stay alive in the background, paused, so going back to one puts you exactly where you were.
   The page each app was on is also saved, so it comes back after a restart too. */
const live = new Map(); const LIVE_MAX = 3;
let lastUrls = null, lastSaveT = null;
function urls() { if (!lastUrls) lastUrls = store.get('lastUrls') || {}; return lastUrls; }
function remember(id, url) {
  if (!id || !/^https?:/.test(url || '') || /accounts\.google|\/signin|\/login/i.test(url)) return;
  urls()[id] = { url, at: Date.now() };
  clearTimeout(lastSaveT); lastSaveT = setTimeout(() => store.set('lastUrls', lastUrls), 1500);
}
function forget(id) { if (urls()[id]) { delete lastUrls[id]; store.set('lastUrls', lastUrls); } }
function savedUrl(id) { const u = urls()[id]; return u && Date.now() - u.at < 14 * 864e5 ? u.url : ''; }
function running() {
  const out = [...live.values()].sort((a, b) => b.used - a.used).map(r => ({ id: r.a.id, name: r.a.name, title: r.view.webContents.getTitle() || '', kind: 'view', front: r.view === view }));
  if (ext && ext.app) out.unshift({ id: ext.app.id, name: ext.app.name, title: '', kind: ext.kind, front: ctx === 'external' });
  return out;
}
function sendRunning() { const l = running(); sendUI('running', l); if (server) server.broadcast({ t: 'running', list: l }); pushState(); }
function startUrl(a, tv) {
  let url = a.url;
  if (a.mode === 'tv') {
    const vid = ytId(a.url);
    if (vid) url = tv ? 'https://www.youtube.com/tv#/watch?v=' + vid : 'https://www.youtube.com/watch?v=' + vid;
    else if (a.q) url = tv ? 'https://www.youtube.com/tv#/search?q=' + encodeURIComponent(a.q) : 'https://www.youtube.com/results?search_query=' + encodeURIComponent(a.q);
    else url = tv ? 'https://www.youtube.com/tv' : 'https://www.youtube.com';
  }
  if (!a.explicit) { const saved = savedUrl(a.id); if (saved) url = saved; }
  return url;
}
function makeView(a) {
  const v = new WebContentsView({ webPreferences: { session: appsSession(), contextIsolation: true, sandbox: true, autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false } });
  v.setBackgroundColor('#000000');
  const tv = a.mode === 'tv' && store.get('ytLayout') === 'TV';
  if (tv) v.webContents.setUserAgent(TV_UA);
  const wc = v.webContents;
  wc.setWindowOpenHandler(({ url: u }) => { if (/^https?:/.test(u)) wc.loadURL(u); return { action: 'deny' }; });
  wc.on('did-fail-load', (_e, code, desc, u, isMain) => { if (isMain && code !== -3 && view === v) toOverlay('toast', 'Could not load ' + (a.name || 'the page') + '. Check the internet.'); });
  wc.on('did-navigate', (_e, u) => remember(a.id, u));
  wc.on('did-navigate-in-page', (_e, u, isMain) => { if (isMain) remember(a.id, u); });
  wc.on('page-title-updated', () => sendRunning());
  wc.on('render-process-gone', () => closeApp(a.id, false));
  wc.on('before-input-event', (e, input) => { if (input.type === 'keyDown' && (input.key === 'F12' || (input.key === 'Escape' && input.shift))) { e.preventDefault(); goHome(); } });
  const rec = { view: v, a, used: Date.now(), tv, wasPlaying: false };
  live.set(a.id, rec);
  wc.loadURL(startUrl(a, tv)).catch(() => {});
  return rec;
}
function showView(rec) {
  if (view && view !== rec.view) hideView();
  main.contentView.addChildView(rec.view); view = rec.view; viewApp = rec.a; rec.used = Date.now(); fitView();
  if (!main.isFocused()) focusMain();
  rec.view.webContents.focus();
  if (rec.wasPlaying) { rec.wasPlaying = false; rec.view.webContents.executeJavaScript('document.querySelectorAll("video,audio").forEach(m=>{try{m.play()}catch(e){}})').catch(() => {}); }
  cursorOff();
  if (rec.a.mode === 'web') { const [w, h] = main.getContentSize(); cursor = { on: true, x: w / 2, y: h / 2 }; sendCursor(); }
  setCtx('view'); sendRunning();
  toOverlay('hint', { mode: rec.a.mode, name: rec.a.name });
}
function hideView() {
  if (!view) return;
  const v = view, rec = [...live.values()].find(r => r.view === v);
  v.webContents.executeJavaScript('(()=>{let p=false;document.querySelectorAll("video,audio").forEach(m=>{if(!m.paused&&!m.ended){p=true}try{m.pause()}catch(e){}});return p})()').then(p => { if (rec) rec.wasPlaying = !!p; }).catch(() => {});
  try { main.contentView.removeChildView(v); } catch (e) {}
  view = null; viewApp = null; cursorOff();
}
function closeApp(id, fresh) {
  const r = live.get(id);
  if (r) { if (view === r.view) hideView(); try { r.view.webContents.close(); } catch (e) {} live.delete(id); }
  if (ext && ext.app && ext.app.id === id) closeExternal();
  if (fresh) forget(id);
  sendRunning();
}
function openView(a) {
  if (ext) closeExternal();
  let rec = live.get(a.id);
  if (rec && a.explicit) rec.view.webContents.loadURL(startUrl(a, rec.tv)).catch(() => {});
  if (!rec) {
    rec = makeView(a);
    const extra = [...live.values()].filter(r => r !== rec).sort((x, y) => x.used - y.used);
    while (live.size > LIVE_MAX && extra.length) { const old = extra.shift(); closeApp(old.a.id, false); }
  }
  showView(rec);
}
function closeView(notify = true) {
  hideView();
  if (notify) { setCtx('ui'); main.webContents.focus(); sendUI('app-closed'); }
}
function sendCursor() { if (!overlay) return; if (cursor.on) overlayShow(); overlay.webContents.send('ov', { kind: 'cursor', data: { on: cursor.on, x: cursor.x, y: cursor.y } }); }
function cursorOff() { if (cursor.on) { cursor.on = false; sendCursor(); setTimeout(overlayMaybeHide, 300); } }

/* ---------- external apps ---------- */
const exists = p => { try { return !!p && fs.existsSync(p); } catch (e) { return false; } };
const env = k => process.env[k] || '';
function findEdge() { return [path.join(env('ProgramFiles(x86)'), 'Microsoft\\Edge\\Application\\msedge.exe'), path.join(env('ProgramFiles'), 'Microsoft\\Edge\\Application\\msedge.exe')].find(exists) || ''; }
function findChrome() { return [path.join(env('ProgramFiles'), 'Google\\Chrome\\Application\\chrome.exe'), path.join(env('ProgramFiles(x86)'), 'Google\\Chrome\\Application\\chrome.exe'), path.join(env('LOCALAPPDATA'), 'Google\\Chrome\\Application\\chrome.exe')].find(exists) || ''; }
function findRetro() {
  const custom = store.get('retroPath'); if (exists(custom)) return custom;
  return [path.join(env('LOCALAPPDATA'), 'Programs\\ES-DE\\ES-DE.exe'), 'C:\\ES-DE\\ES-DE.exe', path.join(env('USERPROFILE'), 'ES-DE\\ES-DE.exe'), 'C:\\RetroArch-Win64\\retroarch.exe', path.join(env('APPDATA'), 'RetroArch\\retroarch.exe'), path.join(env('ProgramFiles'), 'RetroArch\\retroarch.exe'), path.join(env('ProgramFiles(x86)'), 'Steam\\steamapps\\common\\RetroArch\\retroarch.exe')].find(exists) || '';
}
function hasSpotify() {
  return new Promise(res => { if (!W.isWin) return res(false); if (exists(path.join(env('APPDATA'), 'Spotify\\Spotify.exe'))) return res(true); execFile('reg', ['query', 'HKCR\\spotify'], { windowsHide: true }, err => res(!err)); });
}
function killTree(pid) { if (!pid) return; if (W.isWin) execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => {}); else try { process.kill(pid); } catch (e) {} }
const CDP_PORT = 9333;
// Asks the TV browser which page it's on, so Netflix and the rest reopen exactly there.
async function browserUrl() {
  try { const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json`, { signal: AbortSignal.timeout(800) }); const list = await r.json(); const p = list.find(t => t.type === 'page' && /^https?:/.test(t.url)); return p ? p.url : ''; } catch (e) { return ''; }
}
function openBrowser(a, url) {
  if (!a.explicit) url = savedUrl(a.id) || url;
  const exe = (store.get('drmBrowser') === 'Chrome' && findChrome()) || findEdge() || findChrome();
  if (!exe) { shell.openExternal(url); ext = { kind: 'shell', app: a }; setCtx('external'); return; }
  const b = targetDisplay().bounds, isEdge = /msedge/i.test(exe);
  const args = ['--user-data-dir=' + path.join(app.getPath('userData'), 'tv-browser'), '--no-first-run', '--no-default-browser-check', '--disable-session-crashed-bubble', '--autoplay-policy=no-user-gesture-required',
    `--window-position=${b.x},${b.y}`, `--window-size=${b.width},${b.height}`, '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=' + CDP_PORT, '--kiosk', url];
  if (isEdge) args.splice(args.length - 1, 0, '--edge-kiosk-type=fullscreen');
  const proc = spawn(exe, args, { detached: false, windowsHide: false });
  ext = { kind: 'browser', app: a, proc };
  const poll = setInterval(async () => { if (!ext || ext.proc !== proc) return clearInterval(poll); const u = await browserUrl(); if (u) remember(a.id, u); }, 5000);
  proc.on('exit', () => { clearInterval(poll); if (ext && ext.proc === proc) { ext = null; backToUI(); sendRunning(); } });
  proc.on('error', () => { if (ext && ext.proc === proc) { ext = null; sendUI('app-error', 'The browser could not start.'); backToUI(); } });
  setCtx('external');
  setTimeout(() => toOverlay('hint', { mode: 'external', name: a.name }), 2500);
}
async function openApp(a) {
  if (view && !((a.mode === 'tv' || a.mode === 'web'))) hideView();
  if (ext) closeExternal();
  const mode = a.mode || 'web';
  if (mode === 'tv' || mode === 'web') return openView(a);
  if (mode === 'edge') return openBrowser(a, a.url);
  if (mode === 'spotify') {
    if (store.get('spotifyMode') === 'App' && await hasSpotify()) {
      await shell.openExternal(spotifyUri(a.url, a.q)).catch(() => {});
      ext = { kind: 'spotify', app: a }; setCtx('external');
      setTimeout(() => toOverlay('hint', { mode: 'external', name: 'Spotify' }), 2500);
      return;
    }
    return openBrowser(a, a.url);
  }
  if (mode === 'retro') {
    const exe = findRetro();
    if (!exe) { sendUI('app-error', 'RetroArch or ES-DE isn\u2019t installed yet. Install one, or set its location from your phone: More, then Games folder.'); return; }
    const proc = spawn(exe, [], { cwd: path.dirname(exe), detached: false });
    ext = { kind: 'retro', app: a, proc };
    proc.on('exit', () => { if (ext && ext.proc === proc) { ext = null; backToUI(); } });
    proc.on('error', () => { if (ext && ext.proc === proc) { ext = null; sendUI('app-error', 'RetroArch could not start.'); } });
    setCtx('external');
    return;
  }
  shell.openExternal(a.url);
}
function closeExternal() {
  if (!ext) return; const e = ext; ext = null;
  if (e.kind === 'browser' && e.proc) browserUrl().then(u => { if (u) remember(e.app.id, u); killTree(e.proc.pid); });
  setTimeout(sendRunning, 50);
}
function backToUI(home = false) { setCtx('ui'); focusMain(); sendUI('app-closed', { home }); setTimeout(overlayMaybeHide, 400); }
function goHome(home = true) { hideView(); closeExternal(); backToUI(home); sendRunning(); }

/* ---------- send input into apps ---------- */
const KEYMAP = { up: 'Up', down: 'Down', left: 'Left', right: 'Right', ok: 'Return', back: 'Escape', space: 'Space', bksp: 'Backspace', tab: 'Tab' };
function viewKey(k) {
  if (!view) return; const code = KEYMAP[k] || k, wc = view.webContents;
  wc.sendInputEvent({ type: 'keyDown', keyCode: code });
  if (code === 'Return') wc.sendInputEvent({ type: 'char', keyCode: '\r' });
  if (code === 'Space') wc.sendInputEvent({ type: 'char', keyCode: ' ' });
  wc.sendInputEvent({ type: 'keyUp', keyCode: code });
}
function viewClick(button = 'left') {
  if (!view) return; const wc = view.webContents, x = Math.round(cursor.x), y = Math.round(cursor.y);
  wc.sendInputEvent({ type: 'mouseMove', x, y });
  wc.sendInputEvent({ type: 'mouseDown', x, y, button, clickCount: 1 });
  wc.sendInputEvent({ type: 'mouseUp', x, y, button, clickCount: 1 });
  if (overlay) overlay.webContents.send('ov', { kind: 'click', data: { x, y } });
}
function moveCursor(dx, dy) {
  if (ctx === 'external') { W.moveBy(dx, dy); return; }
  if (!view || !main) return;
  const [w, h] = main.getContentSize();
  cursor.x = Math.max(0, Math.min(w - 1, cursor.x + dx)); cursor.y = Math.max(0, Math.min(h - 1, cursor.y + dy)); cursor.on = true;
  view.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(cursor.x), y: Math.round(cursor.y) });
  sendCursor();
}
function scroll(dy) {
  if (ctx === 'external') { W.wheel(dy * 3); return; }
  if (view) view.webContents.sendInputEvent({ type: 'mouseWheel', x: Math.round(cursor.x), y: Math.round(cursor.y), deltaX: 0, deltaY: -dy });
}
function viewBack() { if (!view) return; const h = view.webContents.navigationHistory; if (h && h.canGoBack()) h.goBack(); else goHome(false); }
function typeText(s) {
  if (ctx === 'view' && view) { view.webContents.insertText(s); return; }
  if (ctx === 'external') { clipboard.writeText(s); setTimeout(() => W.paste(), 60); return; }
  sendUI('remote', { t: 'text', s });
}
function pauseAll() {
  for (const r of live.values()) r.view.webContents.executeJavaScript('document.querySelectorAll("video,audio").forEach(m=>{try{m.pause()}catch(e){}})').catch(() => {});
  if (ext && ext.kind !== 'retro') W.media('STOP');
}

/* ---------- one handler for controller and phone ---------- */
function action(k, src) {
  if (k === 'home') return ctx === 'ui' ? sendUI(src === 'pad' ? 'pad-action' : 'remote', src === 'pad' ? 'home' : { t: 'key', k: 'home' }) : goHome();
  if (ctx === 'ui') return src === 'pad' ? sendUI('pad-action', k) : sendUI('remote', { t: 'key', k });
  if (k === 'music' || k === 'search' || k === 'menu') { if (k === 'music') return sendUI('remote', { t: 'key', k: 'music' }); goHome(); return sendUI('remote', { t: 'key', k }); }
  if (ctx === 'view' && viewApp) {
    if (viewApp.mode === 'tv') { if (['up', 'down', 'left', 'right', 'ok', 'back'].includes(k)) viewKey(k); if (k === 'space') viewKey('space'); return; }
    if (k === 'ok') return viewClick();
    if (k === 'back') return viewBack();
    if (['up', 'down', 'left', 'right'].includes(k)) return viewKey(k);
    if (k === 'space') return viewKey('space');
    return;
  }
  if (ctx === 'external' && ext) {
    if (ext.kind === 'retro') return;
    if (k === 'ok') return W.click();
    if (k === 'back') return ext.kind === 'browser' ? W.combo([W.VK.MENU], W.VK.LEFT) : W.tap(W.VK.ESCAPE);
    if (k === 'space') return W.tap(W.VK.SPACE);
    if (['up', 'down', 'left', 'right'].includes(k)) return W.tap(W.VK[k.toUpperCase()]);
  }
}

/* RetroArch's own keyboard keys, for the phone gamepad */
const RETRO_KEYS = { up: 0x26, down: 0x28, left: 0x25, right: 0x27, a: 0x58, b: 0x5A, x: 0x53, y: 0x41, start: 0x0D, select: 0xA1 };

/* ---------- controller (XInput) ---------- */
const pad = { idx: 0, connected: false, held: {}, next: {}, homeAt: 0 };
function padTick() {
  let s = null;
  if (pad.connected) s = W.readPad(pad.idx);
  if (!s) {
    const now = Date.now(); if (!pad.connected && now - (pad.scanAt || 0) < 1500) return; pad.scanAt = now;
    for (const i of [0, 1, 2, 3]) { s = W.readPad(i); if (s) { pad.idx = i; break; } }
  }
  if (!s) { if (pad.connected) { pad.connected = false; sendUI('pad', { connected: false }); } return; }
  if (!pad.connected) { pad.connected = true; sendUI('pad', { connected: true }); }
  const now = Date.now();
  const edge = (on, name, fn, rep) => {
    if (on) { if (!pad.held[name]) { pad.held[name] = true; pad.next[name] = now + 300; fn(); } else if (rep && now >= pad.next[name]) { pad.next[name] = now + 85; fn(); } }
    else pad.held[name] = false;
  };
  const homeChord = s.guide || (s.back && s.start);
  edge(homeChord, 'home', () => action('home', 'pad'));
  if (homeChord) return;
  if (ctx === 'ui' && pad.game) {
    const g = {up: s.up || s.ly < -.5, down: s.down || s.ly > .5, left: s.left || s.lx < -.5, right: s.right || s.lx > .5, a: s.a, b: s.b, x: s.x, y: s.y, start: s.start};
    const k = JSON.stringify(g); if (k !== pad.last) { pad.last = k; sendUI('pad-state', g); }
    return;
  }
  if (ctx === 'external' && ext && ext.kind === 'retro') return;
  const webMode = (ctx === 'view' && viewApp && viewApp.mode === 'web') || (ctx === 'external' && ext && ext.kind !== 'retro');
  if (webMode) {
    const sp = 22 * (1 + s.rt * 1.5);
    if (s.lx || s.ly) moveCursor(Math.sign(s.lx) * s.lx * s.lx * sp, Math.sign(s.ly) * s.ly * s.ly * sp);
    if (s.ry) scroll(s.ry * 40);
    edge(s.up, 'up', () => action('up', 'pad'), true); edge(s.down, 'down', () => action('down', 'pad'), true);
    edge(s.left, 'left', () => action('left', 'pad'), true); edge(s.right, 'right', () => action('right', 'pad'), true);
    edge(s.a, 'a', () => action('ok', 'pad')); edge(s.b, 'b', () => action('back', 'pad'));
    edge(s.x, 'x', () => action('space', 'pad')); edge(s.y, 'y', () => action('music', 'pad'));
    edge(s.rb, 'rb', () => { if (view) view.webContents.setZoomFactor(Math.min(2.5, view.webContents.getZoomFactor() + .15)); else W.combo([W.VK.CONTROL], 0xBB); });
    edge(s.lb, 'lb', () => { if (view) view.webContents.setZoomFactor(Math.max(.6, view.webContents.getZoomFactor() - .15)); else W.combo([W.VK.CONTROL], 0xBD); });
    edge(s.start, 'start', () => { if (ctx === 'external' && ext && ext.kind === 'browser') W.tap(W.VK.F); });
    return;
  }
  edge(s.up || s.ly < -.55, 'up', () => action('up', 'pad'), true);
  edge(s.down || s.ly > .55, 'down', () => action('down', 'pad'), true);
  edge(s.left || s.lx < -.55, 'left', () => action('left', 'pad'), true);
  edge(s.right || s.lx > .55, 'right', () => action('right', 'pad'), true);
  if (ctx === 'ui') {
    if (s.a && !pad.aAt) { pad.aAt = now; pad.aHeld = false; }
    else if (s.a && !pad.aHeld && now - pad.aAt > 520) { pad.aHeld = true; action('hold', 'pad'); }
    else if (!s.a && pad.aAt) { if (!pad.aHeld) action('ok', 'pad'); pad.aAt = 0; }
  } else { pad.aAt = 0; edge(s.a, 'a', () => action('ok', 'pad')); }
  edge(s.b, 'b', () => action('back', 'pad'));
  edge(s.x, 'x', () => action(ctx === 'ui' ? 'search' : 'space', 'pad'));
  edge(s.y, 'y', () => action('music', 'pad'));
  edge(s.start, 'start', () => action('menu', 'pad'));
}

/* ---------- phone remote ---------- */
let stateT = null;
function pushState() {
  clearTimeout(stateT);
  stateT = setTimeout(() => { if (server) server.broadcast({ t: 'state', ...lastState, ctx, app: viewApp ? viewApp.name : ext && ext.app ? ext.app.name : '', cursor: ctx !== 'ui' && !(ext && ext.kind === 'retro') }); }, 60);
}
async function onPhone(m, ws) {
  switch (m.t) {
    case 'connected': sendUI('remote', { t: 'connected', fresh: !!m.fresh }); pushState(); W.getVolume().then(v => v != null && server.send(ws, { t: 'levels', vol: v })); break;
    case 'key': action(m.k, 'phone'); break;
    case 'mouse': moveCursor(m.dx * 1.6, m.dy * 1.6); break;
    case 'click': if (ctx === 'view') viewClick(m.b === 'right' ? 'right' : 'left'); else if (ctx === 'external') W.click(m.b); else sendUI('remote', { t: 'key', k: 'ok' }); break;
    case 'scroll': scroll(m.dy); break;
    case 'text': if (typeof m.s === 'string') typeText(m.s.slice(0, 500)); break;
    case 'enter': if (ctx === 'ui') sendUI('remote', { t: 'enter' }); else if (ctx === 'view') viewKey('ok'); else W.tap(W.VK.RETURN); break;
    case 'bksp': if (ctx === 'ui') sendUI('remote', { t: 'key', k: 'bksp' }); else if (ctx === 'view') viewKey('bksp'); else W.tap(W.VK.BACK); break;
    case 'vol': { const v = Math.max(0, Math.min(100, +m.v || 0)); W.setVolume(v); hudBoth('vol', 'Laptop volume', v); break; }
    case 'bright': { const v = Math.max(5, Math.min(100, +m.v || 0)); W.setBrightness(v); hudBoth('sun', 'Laptop brightness', v); break; }
    case 'media': if (['PLAY_PAUSE', 'NEXT', 'PREV', 'STOP'].includes(m.a)) { if (ctx === 'ui' && m.a === 'PLAY_PAUSE') sendUI('remote', { t: 'key', k: 'music' }); else W.media(m.a); } break;
    case 'screenoff': W.screenOff(); break;
    case 'shot': if (process.env.OH_DEBUG && m.name) { const win = m.win === 'overlay' ? overlay : main; win.webContents.capturePage().then(img => { fs.writeFileSync(path.join(process.env.OH_DEBUG, m.name + '.png'), img.toPNG()); server.send(ws, { t: 'shot', name: m.name }); }); } break;
    case 'eval': if (process.env.OH_DEBUG && m.js) { (m.win === 'overlay' ? overlay : main).webContents.executeJavaScript(m.js).then(r => server.send(ws, { t: 'eval', r: JSON.stringify(r) }), err => server.send(ws, { t: 'eval', r: 'ERR ' + err.message })); } break;
    case 'levels?': Promise.all([W.getVolume(), W.getBrightness()]).then(([vol, bright]) => server.send(ws, { t: 'levels', vol, bright })); break;
    case 'open': if (typeof m.id === 'string') { if (ctx !== 'ui') goHome(false); sendUI('remote', { t: 'open', id: m.id, q: typeof m.q === 'string' ? m.q.slice(0, 200) : '' }); } break;
    case 'running?': server.send(ws, { t: 'running', list: running() }); break;
    case 'close': if (typeof m.id === 'string') closeApp(m.id, !!m.fresh); break;
    case 'news?': news.load(!!m.force).then(d => server.send(ws, { t: 'news', ...d })); break;
    case 'np?': pollNow().then(() => server.send(ws, { t: 'np', np: nowP })); break;
    case 'name': case 'briefing': case 'photos': case 'slideshow': case 'player': case 'ramadan': sendUI('remote', m); break;
    case 'link': if (typeof m.url === 'string') { if (ctx !== 'ui') goHome(); sendUI('remote', { t: 'link', url: m.url }); } break;
    case 'pad': {
      const b = String(m.b || ''), d = !!m.d;
      if (ctx === 'external' && ext && ext.kind === 'retro') { const vk = RETRO_KEYS[b]; if (vk) W.key(vk, !d); break; }
      if (ctx === 'ui') { sendUI('remote', { t: 'pad', b, d }); break; }
      if (d) { const k = { a: 'ok', b: 'back', x: 'space', y: 'music', start: 'space', up: 'up', down: 'down', left: 'left', right: 'right' }[b]; if (k) action(k, 'phone'); }
      break;
    }
    case 'ask': case 'mood': case 'sleep': case 'dnd': case 'music': case 'alarm': case 'window':
      if ((m.t === 'mood' || m.t === 'window') && ctx !== 'ui') goHome();
      sendUI('remote', m); break;
    case 'cfg': {
      if (m.k === 'calendarUrl') { store.set('calendarUrl', String(m.v || '').trim()); await refreshCalendar(); server.send(ws, { t: 'cfgok', k: m.k, ok: calendar.ok, msg: calendar.ok ? `Calendar connected: ${calendar.events.length} upcoming events` : calendar.error }); }
      if (m.k === 'claudeKey') { secret.set(String(m.v || '').trim()); server.send(ws, { t: 'cfgok', k: m.k, ok: true, msg: m.v ? 'Claude is connected. Try asking something.' : 'Claude disconnected' }); sendUI('cfg', await cfgInfo()); }
      if (m.k === 'retroPath') { const p = String(m.v || '').trim().replace(/^"|"$/g, ''); store.set('retroPath', p); server.send(ws, { t: 'cfgok', k: m.k, ok: exists(p), msg: exists(p) ? 'Games will open with ' + path.basename(p) : 'Saved, but that file wasn\u2019t found on this laptop' }); }
      break;
    }
  }
}
/* ---------- phone notifications and shared photos ---------- */
const PHOTOS = () => path.join(app.getPath('userData'), 'photos');
function photoList() {
  try { return fs.readdirSync(PHOTOS()).filter(f => /\.(jpe?g|png|webp|gif|heic|mp4|webm|mov)$/i.test(f)).sort().reverse().map(f => ({ url: pathToFileURL(path.join(PHOTOS(), f)).href, video: /\.(mp4|webm|mov)$/i.test(f), name: f })); } catch (e) { return []; }
}
function onApi(kind, d) {
  if (kind === 'notify') { sendUI('phone-notify', d); return; }
  if (kind === 'photo') {
    const ext = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' })[d.type];
    if (!ext) return;
    try {
      fs.mkdirSync(PHOTOS(), { recursive: true });
      const file = path.join(PHOTOS(), `${new Date().toISOString().replace(/[:.]/g, '-')}-${Math.random().toString(36).slice(2, 6)}.${ext}`);
      fs.writeFileSync(file, d.buf);
      const all = photoList(); all.slice(300).forEach(p => { try { fs.unlinkSync(path.join(PHOTOS(), p.name)); } catch (e) {} });
      if (d.show && ctx !== 'ui') goHome(false);
      sendUI('photo', { url: pathToFileURL(file).href, video: ext === 'mp4' || ext === 'webm' || ext === 'mov', show: d.show });
    } catch (e) { log('photo save failed', e.message); }
  }
}
ipcMain.handle('photos', () => photoList());
ipcMain.on('photo-delete', (_e, name) => { if (typeof name === 'string' && !/[\\/]/.test(name)) try { fs.unlinkSync(path.join(PHOTOS(), name)); } catch (e) {} });

/* ---------- now playing, from Windows media controls ---------- */
let nowP = null, nowBusy = null;
function pollNow() {
  if (nowBusy) return nowBusy;
  nowBusy = W.nowPlaying().then(np => {
    const k = JSON.stringify(np), was = JSON.stringify(nowP);
    nowP = np; if (k !== was) { sendUI('np', np); if (server) server.broadcast({ t: 'np', np }); }
  }).catch(() => {}).finally(() => { nowBusy = null; });
  return nowBusy;
}
setInterval(() => { if (W.isWin && (phones > 0 || ctx === 'ui')) pollNow(); }, 4000);
ipcMain.handle('now-playing', () => pollNow().then(() => nowP));
ipcMain.on('media-key', (_e, k) => { if (['PLAY_PAUSE', 'NEXT', 'PREV', 'STOP'].includes(k)) { W.media(k); setTimeout(pollNow, 600); } });
ipcMain.handle('news', (_e, force) => news.load(!!force));

function hudBoth(icon, label, v) { if (ctx === 'ui') sendUI('hud', { icon, label, v }); else toOverlay('hud', { icon, label, v }); }

/* ---------- calendar ---------- */
async function refreshCalendar() { calendar = await fetchCalendar(store.get('calendarUrl'), (u, o) => fetch(u, o)); sendUI('cal', calendar); return calendar; }

/* ---------- Windows firewall: let phones in ---------- */
let firewall = { ok: true, known: false };
async function checkFirewall(auto) {
  if (!W.isWin) return firewall;
  firewall = await FW.status(process.execPath); sendUI('firewall', firewall);
  log('firewall', JSON.stringify(firewall));
  if (auto && firewall.known && !firewall.ok && !store.get('firewallAsked')) {
    store.set('firewallAsked', true); sendUI('firewall-ask');
    setTimeout(() => fixFirewall(), 4000);
  }
  return firewall;
}
async function fixFirewall() {
  const ok = await FW.fix(process.execPath);
  await checkFirewall(false);
  sendUI('firewall-done', { ok: ok && firewall.ok });
  return cfgInfo();
}
ipcMain.handle('fix-firewall', () => fixFirewall());

/* ---------- updates ---------- */
let updater = null;
ipcMain.handle('update-check', async () => { if (updater) await updater.check(true); return cfgInfo(); });
ipcMain.on('update-install', () => { if (updater) updater.install(); });
async function maybeInstall() {
  if (!updater || updater.state.status !== 'ready' || ctx !== 'ui') return;
  if (powerMonitor.getSystemIdleTime() < 300) return;
  let ok = false; try { ok = await main.webContents.executeJavaScript('window.__ohCanRestart ? window.__ohCanRestart() : false'); } catch (e) {}
  if (ok) { log('installing update while idle'); updater.install(); }
}

/* ---------- info for the UI ---------- */
async function cfgInfo() {
  const info = server ? server.info() : { url: '', code: '', ip: '' };
  let qr = ''; try { if (info.url) qr = await QRCode.toDataURL(info.url + '/#pair=' + info.code, { margin: 1, width: 300, color: { dark: '#0b0b10', light: '#ffffff' } }); } catch (e) {}
  return {
    display: store.get('display'), displays: ['Auto', ...displays().map((d, i) => 'Screen ' + (i + 1))], autostart: store.get('autostart'), ytLayout: store.get('ytLayout'), drmBrowser: store.get('drmBrowser'), spotifyMode: store.get('spotifyMode'),
    screenOffAtSleep: store.get('screenOffAtSleep'), adblock: store.get('adblock'), url: info.url, code: info.code, qr, phones,
    edge: !!findEdge(), chrome: !!findChrome(), retro: findRetro() ? path.basename(findRetro()) : '', pad: W.hasPad(), input: W.hasInput(), claude: !!secret.get(), calendar: { ok: calendar.ok, n: calendar.events.length, error: calendar.error },
    version: app.getVersion(), isWin: W.isWin, firewall, update: updater ? updater.state : null
  };
}

/* ---------- ad blocking ---------- */
async function setupAdblock() {
  if (!store.get('adblock')) return;
  try {
    const { ElectronBlocker } = require('@ghostery/adblocker-electron');
    const cache = path.join(app.getPath('userData'), 'adblock.bin');
    blocker = await ElectronBlocker.fromPrebuiltAdsAndTracking(fetch, { path: cache, read: fs.promises.readFile, write: fs.promises.writeFile });
    blocker.enableBlockingInSession(appsSession());
    log('ad blocking on');
  } catch (e) { log('ad blocking unavailable', e.message); }
}
function setAdblock(on) { try { if (on && !blocker) setupAdblock(); else if (!on && blocker) { blocker.disableBlockingInSession(appsSession()); blocker = null; } } catch (e) {} }

/* ---------- let the Android remote find this laptop ---------- */
let beacon = null;
function broadcastAddrs() {
  const out = new Set(['255.255.255.255']);
  for (const list of Object.values(os.networkInterfaces())) for (const n of list || []) {
    if (n.family !== 'IPv4' && n.family !== 4) continue; if (n.internal || !n.netmask) continue;
    const a = n.address.split('.').map(Number), m = n.netmask.split('.').map(Number);
    out.add(a.map((x, i) => (x & m[i]) | (~m[i] & 255)).join('.'));
  }
  return [...out];
}
function startBeacon(port) {
  try {
    beacon = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    beacon.on('error', e => log('beacon', e.message));
    beacon.bind(0, () => {
      try { beacon.setBroadcast(true); } catch (e) {}
      const send = () => { const msg = Buffer.from(JSON.stringify({ app: 'overhead', port, name: os.hostname(), v: 1 })); for (const a of broadcastAddrs()) beacon.send(msg, 41234, a, () => {}); };
      send(); setInterval(send, 1500);
    });
  } catch (e) { log('beacon failed', e.message); }
}

/* ---------- tray ---------- */
function buildTray() {
  try {
    const img = icon(); if (!img) return;
    tray = new Tray(img.resize({ width: 16, height: 16 })); tray.setToolTip('Overhead');
    const menu = () => Menu.buildFromTemplate([
      { label: 'Show Overhead', click: () => { goHome(); } },
      { label: 'Phone remote: ' + (server ? server.info().url : ''), enabled: false },
      { label: 'Move to the next screen', click: () => { const all = displays(); const cur = targetDisplay(); const i = all.findIndex(d => d.id === cur.id); store.set('display', 'Screen ' + ((i + 1) % all.length + 1)); place(); } },
      { label: 'Start with Windows', type: 'checkbox', checked: !!store.get('autostart'), click: m => { store.set('autostart', m.checked); applyAutostart(); } },
      { type: 'separator' },
      { label: 'Restart Overhead', click: () => { app.relaunch(); app.exit(0); } },
      { label: 'Quit Overhead', click: () => app.quit() }
    ]);
    tray.setContextMenu(menu()); tray.on('click', () => goHome()); tray.on('right-click', () => tray.setContextMenu(menu()));
  } catch (e) { log('tray failed', e.message); }
}
function applyAutostart() { if (process.platform === 'win32' || process.platform === 'darwin') { try { app.setLoginItemSettings({ openAtLogin: !!store.get('autostart'), path: process.execPath }); } catch (e) {} } }

/* ---------- IPC ---------- */
ipcMain.on('open-app', (_e, a) => { if (a && typeof a === 'object') openApp(a); });
ipcMain.handle('running', () => running());
ipcMain.on('close-app', (_e, id, fresh) => { if (typeof id === 'string') closeApp(id, !!fresh); });
ipcMain.on('forget-place', (_e, id) => { if (typeof id === 'string') forget(id); });
ipcMain.handle('saved-places', () => Object.keys(urls()));
ipcMain.on('go-home', () => goHome());
ipcMain.on('game-mode', (_e, on) => { pad.game = !!on; pad.last = ''; });
ipcMain.on('state', (_e, s) => { lastState = s || {}; pushState(); });
ipcMain.on('overlay', (_e, m) => { if (m && m.kind) toOverlay(m.kind, m.data); });
ipcMain.on('overlay-busy', (_e, busy) => { overlayBusy = !!busy; if (!busy) setTimeout(overlayMaybeHide, 200); });
ipcMain.on('set-volume', (_e, v) => W.setVolume(+v));
ipcMain.on('set-brightness', (_e, v) => W.setBrightness(+v));
ipcMain.handle('levels', async () => ({ vol: await W.getVolume(), bright: await W.getBrightness() }));
ipcMain.on('screen-off', () => W.screenOff());
ipcMain.on('wake', () => { W.wakeDisplay(); goHome(); });
ipcMain.on('media', (_e, n) => W.media(n));
ipcMain.on('pause-all', () => pauseAll());
ipcMain.on('toggle-full', () => { if (main) main.setFullScreen(!main.isFullScreen()); });
ipcMain.on('quit', () => app.quit());
ipcMain.on('keep-awake', (_e, o) => {
  const want = !!(o && o.alarms);
  if (want && blockers.awake === null) blockers.awake = powerSaveBlocker.start('prevent-app-suspension');
  if (!want && blockers.awake !== null) { powerSaveBlocker.stop(blockers.awake); blockers.awake = null; }
  const scr = !!(o && o.screen);
  if (scr && blockers.screen === null) blockers.screen = powerSaveBlocker.start('prevent-display-sleep');
  if (!scr && blockers.screen !== null) { powerSaveBlocker.stop(blockers.screen); blockers.screen = null; }
});
ipcMain.handle('cfg-get', () => cfgInfo());
ipcMain.handle('cfg-set', async (_e, { k, v }) => {
  if (!(k in DEFAULTS) || ['phoneTokens', 'claudeKeyEnc', 'firstRun', 'firewallAsked'].includes(k)) return cfgInfo();
  store.set(k, v);
  if (k === 'display') place();
  if (k === 'autostart') applyAutostart();
  if (k === 'adblock') setAdblock(!!v);
  return cfgInfo();
});
ipcMain.handle('ask', async (_e, { q, context }) => {
  const r = await claude.ask({ key: secret.get(), question: String(q || '').slice(0, 800), context: String(context || '').slice(0, 1500), history: claudeHistory, fetchImpl: (u, o) => fetch(u, o) });
  if (r.ok && r.turn) claudeHistory = [...claudeHistory, ...r.turn].slice(-8);
  if (server) server.broadcast({ t: 'answer', q, say: r.say });
  return r;
});
ipcMain.handle('calendar', () => refreshCalendar());
ipcMain.handle('iss', async () => {
  const file = path.join(app.getPath('userData'), 'iss.tle');
  let cached = null; try { cached = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {}
  if (cached && Date.now() - cached.at < 12 * 3600e3) return { ok: true, l1: cached.l1, l2: cached.l2 };
  try {
    const r = await fetch('https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE', { signal: AbortSignal.timeout(15000) });
    const lines = (await r.text()).split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    const l1 = lines.find(x => x.startsWith('1 ')), l2 = lines.find(x => x.startsWith('2 '));
    if (l1 && l2) { try { fs.writeFileSync(file, JSON.stringify({ at: Date.now(), l1, l2 })); } catch (e) {} return { ok: true, l1, l2 }; }
  } catch (e) {}
  return cached ? { ok: true, l1: cached.l1, l2: cached.l2 } : { ok: false };
});
ipcMain.handle('new-code', async () => { if (server) server.newCode(); return cfgInfo(); });
ipcMain.handle('forget-phones', async () => { if (server) server.forgetPhones(); return cfgInfo(); });

/* ---------- start ---------- */
app.on('second-instance', () => goHome());
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => { globalShortcut.unregisterAll(); if (server) server.stop(); W.stop(); closeExternal(); });

app.whenReady().then(async () => {
  store.load();
  app.userAgentFallback = app.userAgentFallback.replace(/ Electron\/\S+/, '').replace(/ overhead\/\S+/i, '');
  if (store.get('firstRun')) { store.set('firstRun', false); applyAutostart(); }
  createMain(); createOverlay(); buildTray();
  server = createServer({ root: path.join(__dirname, 'remote') + path.sep, store, onMessage: onPhone, onApi, onClients: n => { phones = n; sendUI('phones', n); if (n) pollNow(); } });
  const port = await server.start(store.get('port'));
  log('phone remote on', server.info().url, 'code', server.info().code, 'port', port);
  if (port) startBeacon(port);
  setTimeout(() => checkFirewall(true), 2500);
  updater = createUpdater({ app, log, onState: s => sendUI('update', s) });
  updater.cleanup();
  setTimeout(() => updater.check(false), 45000); setInterval(() => updater.check(false), 4 * 3600e3);
  setInterval(maybeInstall, 60000);
  globalShortcut.register('Control+Alt+H', () => goHome());
  globalShortcut.register('Control+Alt+Q', () => app.quit());
  screen.on('display-added', () => setTimeout(place, 800));
  screen.on('display-removed', () => setTimeout(place, 800));
  setupAdblock();
  if (W.hasPad()) setInterval(padTick, 16);
  W.psStart();
  refreshCalendar(); setInterval(refreshCalendar, 15 * 60000);
  main.webContents.on('did-finish-load', async () => {
    if (process.argv.includes('--updated')) setTimeout(() => sendUI('updated', app.getVersion()), 2500); sendUI('cfg', await cfgInfo()); sendUI('cal', calendar); sendUI('ctx', ctx); sendUI('phones', phones); });
});
