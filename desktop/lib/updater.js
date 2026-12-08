// Keeps Overhead up to date by itself.
// GitHub builds every change into a small update package (just the app's own files, not Electron).
// Overhead checks for it, downloads it in the background, checks its fingerprint, unpacks it next to
// the running copy, and swaps it in on the next restart, which it does by itself when you're not using it.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { spawn } = require('child_process');

const BASE = 'https://github.com/evenkeeper/Overhead-remote/releases/download/desktop-latest/';

function newer(a, b) {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((pa[i] || 0) > (pb[i] || 0)) return true; if ((pa[i] || 0) < (pb[i] || 0)) return false; }
  return false;
}

function createUpdater({ app, log, onState }) {
  const isWin = process.platform === 'win32';
  const appDir = app.getAppPath();                 // ...\resources\app
  const resDir = path.dirname(appDir);             // ...\resources
  const work = path.join(app.getPath('userData'), 'update');
  let state = { status: 'idle', version: app.getVersion(), latest: null, notes: '', error: '', checkedAt: 0 };
  const set = s => { state = { ...state, ...s }; onState && onState(state); };

  async function check(manual) {
    if (!app.isPackaged) { set({ status: 'dev', error: '' }); return state; }
    if (state.status === 'downloading' || state.status === 'ready') return state;
    set({ status: 'checking', error: '' });
    try {
      const r = await fetch(BASE + 'latest.json?t=' + Date.now(), { signal: AbortSignal.timeout(20000), cache: 'no-store' });
      if (!r.ok) throw new Error('Update server answered ' + r.status);
      const info = await r.json();
      set({ latest: info.version, notes: info.notes || '', checkedAt: Date.now() });
      if (!newer(info.version, app.getVersion())) { set({ status: 'current' }); return state; }
      await download(info);
    } catch (e) {
      log('update check failed', e.message);
      set({ status: manual ? 'error' : 'idle', error: 'Couldn’t check for updates. Is the internet on?' });
    }
    return state;
  }

  async function download(info) {
    set({ status: 'downloading' });
    fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(work, { recursive: true });
    const r = await fetch(BASE + (info.file || 'overhead-update.zip'), { signal: AbortSignal.timeout(10 * 60000) });
    if (!r.ok) throw new Error('Download failed ' + r.status);
    const buf = Buffer.from(await r.arrayBuffer());
    const sum = crypto.createHash('sha256').update(buf).digest('hex');
    if (info.sha256 && sum !== info.sha256) throw new Error('The download was damaged');
    const zip = path.join(work, 'update.zip'); fs.writeFileSync(zip, buf);
    const out = path.join(resDir, 'app-new');
    fs.rmSync(out, { recursive: true, force: true });
    await unzip(zip, out);
    if (!fs.existsSync(path.join(out, 'package.json'))) throw new Error('The update package was empty');
    set({ status: 'ready', latest: info.version });
    log('update ready', info.version);
  }

  function unzip(zip, out) {
    return new Promise((res, rej) => {
      if (!isWin) return rej(new Error('Updates install on Windows only'));
      const p = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', `Expand-Archive -LiteralPath '${zip.replace(/'/g, "''")}' -DestinationPath '${out.replace(/'/g, "''")}' -Force`], { windowsHide: true });
      p.on('exit', c => c === 0 ? res() : rej(new Error('Couldn’t unpack the update')));
      p.on('error', rej);
    });
  }

  // Swap the folders after Overhead has closed, then start it again.
  function install() {
    if (state.status !== 'ready' || !isWin) return false;
    const exe = process.execPath, q = s => s.replace(/'/g, "''");
    const script = path.join(work, 'swap.ps1');
    fs.writeFileSync(script, `$ErrorActionPreference = 'SilentlyContinue'
Wait-Process -Id ${process.pid} -Timeout 30
Start-Sleep -Milliseconds 600
$res = '${q(resDir)}'
Remove-Item -LiteralPath "$res\\app-old" -Recurse -Force
Rename-Item -LiteralPath "$res\\app" -NewName 'app-old'
if (Test-Path -LiteralPath "$res\\app") { exit 1 }
Rename-Item -LiteralPath "$res\\app-new" -NewName 'app'
if (-not (Test-Path -LiteralPath "$res\\app\\package.json")) { Rename-Item -LiteralPath "$res\\app-old" -NewName 'app' }
Start-Process -FilePath '${q(exe)}' -ArgumentList '--updated'
`);
    spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', script], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    setTimeout(() => app.exit(0), 300);
    return true;
  }

  function cleanup() { try { fs.rmSync(path.join(resDir, 'app-old'), { recursive: true, force: true }); } catch (e) {} }

  return { check, install, cleanup, get state() { return state; } };
}

module.exports = { createUpdater, newer };
