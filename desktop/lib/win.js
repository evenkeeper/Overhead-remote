// Windows-only helpers: keyboard, mouse, media keys, screen power, controller (XInput),
// and a persistent PowerShell for volume and brightness. Every call is safe on other systems.
'use strict';
const { spawn } = require('child_process');

const isWin = process.platform === 'win32';
let u32 = null, xin = null, koffi = null;

if (isWin) {
  try {
    koffi = require('koffi');
    const user32 = koffi.load('user32.dll');
    const POINT = koffi.struct('OH_POINT', { x: 'long', y: 'long' });
    u32 = {
      keybd_event: user32.func('keybd_event', 'void', ['uint8_t', 'uint8_t', 'uint32_t', 'uintptr_t']),
      mouse_event: user32.func('mouse_event', 'void', ['uint32_t', 'int32_t', 'int32_t', 'int32_t', 'uintptr_t']),
      SetCursorPos: user32.func('SetCursorPos', 'bool', ['int', 'int']),
      GetCursorPos: user32.func('GetCursorPos', 'bool', [koffi.out(koffi.pointer(POINT))]),
      PostMessageW: user32.func('PostMessageW', 'bool', ['intptr_t', 'uint32_t', 'uintptr_t', 'intptr_t']),
      GetForegroundWindow: user32.func('GetForegroundWindow', 'intptr_t', [])
    };
  } catch (e) { u32 = null; console.warn('[win] user32 unavailable', e.message); }
  try {
    const PAD = koffi.struct('OH_XINPUT_GAMEPAD', { wButtons: 'uint16', bLeftTrigger: 'uint8', bRightTrigger: 'uint8', sThumbLX: 'int16', sThumbLY: 'int16', sThumbRX: 'int16', sThumbRY: 'int16' });
    const STATE = koffi.struct('OH_XINPUT_STATE', { dwPacketNumber: 'uint32', Gamepad: PAD });
    let lib = null;
    for (const n of ['xinput1_4.dll', 'xinput1_3.dll', 'xinput9_1_0.dll']) { try { lib = koffi.load(n); break; } catch (e) {} }
    if (lib) {
      xin = { get: lib.func('XInputGetState', 'uint32', ['uint32', koffi.out(koffi.pointer(STATE))]) };
      try { xin.getEx = lib.func(100, 'uint32', ['uint32', koffi.out(koffi.pointer(STATE))]); } catch (e) { xin.getEx = null; }
    }
  } catch (e) { xin = null; console.warn('[win] xinput unavailable', e.message); }
}

const VK = { BACK: 0x08, TAB: 0x09, RETURN: 0x0D, SHIFT: 0x10, CONTROL: 0x11, MENU: 0x12, ESCAPE: 0x1B, SPACE: 0x20, LEFT: 0x25, UP: 0x26, RIGHT: 0x27, DOWN: 0x28, F: 0x46, V: 0x56, F11: 0x7A,
  VOLUME_MUTE: 0xAD, VOLUME_DOWN: 0xAE, VOLUME_UP: 0xAF, MEDIA_NEXT: 0xB0, MEDIA_PREV: 0xB1, MEDIA_STOP: 0xB2, MEDIA_PLAY_PAUSE: 0xB3 };
const EXT = new Set([0x25, 0x26, 0x27, 0x28, 0xAD, 0xAE, 0xAF, 0xB0, 0xB1, 0xB2, 0xB3]);

function key(vk, up) { if (!u32) return false; try { u32.keybd_event(vk, 0, (up ? 2 : 0) | (EXT.has(vk) ? 1 : 0), 0); return true; } catch (e) { return false; } }
function tap(vk) { return key(vk, false) && key(vk, true); }
function combo(mods, vk) { if (!u32) return false; mods.forEach(m => key(m, false)); tap(vk); mods.slice().reverse().forEach(m => key(m, true)); return true; }
function media(name) { const vk = VK['MEDIA_' + name] || VK[name]; return vk ? tap(vk) : false; }

function cursor() { if (!u32) return null; const p = {}; try { u32.GetCursorPos(p); return p; } catch (e) { return null; } }
function moveBy(dx, dy) { if (!u32) return false; const p = cursor(); if (!p) return false; try { u32.SetCursorPos(Math.round(p.x + dx), Math.round(p.y + dy)); return true; } catch (e) { return false; } }
function moveTo(x, y) { if (!u32) return false; try { u32.SetCursorPos(Math.round(x), Math.round(y)); return true; } catch (e) { return false; } }
function click(btn = 'left') { if (!u32) return false; const [d, u] = btn === 'right' ? [0x08, 0x10] : [0x02, 0x04]; try { u32.mouse_event(d, 0, 0, 0, 0); u32.mouse_event(u, 0, 0, 0, 0); return true; } catch (e) { return false; } }
function wheel(dy) { if (!u32) return false; try { u32.mouse_event(0x0800, 0, 0, Math.round(-dy), 0); return true; } catch (e) { return false; } }
function wakeDisplay() { if (!u32) return false; try { u32.mouse_event(0x0001, 1, 0, 0, 0); u32.mouse_event(0x0001, -1, 0, 0, 0); return true; } catch (e) { return false; } }
function screenOff() { if (!u32) return false; try { return u32.PostMessageW(0xFFFF, 0x0112, 0xF170, 2); } catch (e) { return false; } }
function paste() { return combo([VK.CONTROL], VK.V); }

// XInput controller
const BTN = { up: 0x1, down: 0x2, left: 0x4, right: 0x8, start: 0x10, back: 0x20, ls: 0x40, rs: 0x80, lb: 0x100, rb: 0x200, guide: 0x400, a: 0x1000, b: 0x2000, x: 0x4000, y: 0x8000 };
function readPad(i) {
  if (!xin) return null;
  const s = {};
  try { const r = (xin.getEx || xin.get)(i, s); if (r !== 0) return null; } catch (e) { if (xin.getEx) { xin.getEx = null; return readPad(i); } return null; }
  const g = s.Gamepad, b = g.wButtons, n = v => Math.abs(v) < 7849 ? 0 : v / 32767;
  const o = { lx: n(g.sThumbLX), ly: -n(g.sThumbLY), rx: n(g.sThumbRX), ry: -n(g.sThumbRY), lt: g.bLeftTrigger / 255, rt: g.bRightTrigger / 255 };
  for (const k in BTN) o[k] = !!(b & BTN[k]);
  return o;
}

// Persistent PowerShell for volume and brightness
let ps = null, psBuf = '', psWait = [];
const AUDIO_CS = `
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume { int f(); int g(); int h(); int i(); int SetMasterVolumeLevelScalar(float fLevel, Guid ctx); int j(); int GetMasterVolumeLevelScalar(out float pfLevel); int k(); int l(); int m(); int n(); int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid ctx); int GetMute(out bool pbMute); }
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice { int Activate(ref Guid id, int clsCtx, int activationParams, out IAudioEndpointVolume aev); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator { int f(); int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorComObject { }
public class OHAudio {
  static IAudioEndpointVolume Vol() { var e = new MMDeviceEnumeratorComObject() as IMMDeviceEnumerator; IMMDevice d = null; Marshal.ThrowExceptionForHR(e.GetDefaultAudioEndpoint(0, 1, out d)); IAudioEndpointVolume v = null; var id = typeof(IAudioEndpointVolume).GUID; Marshal.ThrowExceptionForHR(d.Activate(ref id, 23, 0, out v)); return v; }
  public static float Get() { float v = -1; Vol().GetMasterVolumeLevelScalar(out v); return v; }
  public static void Set(float v) { var a = Vol(); a.SetMute(false, Guid.Empty); a.SetMasterVolumeLevelScalar(v, Guid.Empty); }
}
'@
`;
// What Windows says is playing right now (Spotify, YouTube in Edge, anything with media controls).
const NOW_PS = `
$global:OHMgr = $null
function OHAwait($op, $t) {
  $m = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0].MakeGenericMethod($t)
  $task = $m.Invoke($null, @($op)); $null = $task.Wait(3000); $task.Result
}
function OHNow {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
  if (-not $global:OHMgr) { $global:OHMgr = OHAwait ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]) }
  $s = $global:OHMgr.GetCurrentSession()
  if (-not $s) { return '{}' }
  $p = OHAwait ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
  $i = $s.GetPlaybackInfo()
  $o = [ordered]@{ title = [string]$p.Title; artist = [string]$p.Artist; album = [string]$p.AlbumTitle; app = [string]$s.SourceAppUserModelId; status = [string]$i.PlaybackStatus }
  ($o | ConvertTo-Json -Compress) -replace "[\\r\\n]", ' '
}
`;
function psStart() {
  if (!isWin || ps) return;
  try {
    const fs = require('fs'), path = require('path'), os = require('os');
    const file = path.join(os.tmpdir(), 'overhead-helper.ps1');
    const loop = `
$ErrorActionPreference = 'Stop'
while ($true) {
  $l = [Console]::In.ReadLine()
  if ($l -eq $null) { break }
  try { $r = Invoke-Expression $l; [Console]::Out.WriteLine("OH|" + $r) } catch { [Console]::Out.WriteLine("OH|ERR") }
  [Console]::Out.Flush()
}`;
    fs.writeFileSync(file, AUDIO_CS + NOW_PS + loop, 'utf8');
    ps = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], { windowsHide: true });
    ps.stdout.on('data', d => { psBuf += d.toString(); let i; while ((i = psBuf.indexOf('\n')) >= 0) { const line = psBuf.slice(0, i).trim(); psBuf = psBuf.slice(i + 1); if (line.startsWith('OH|')) { const w = psWait.shift(); if (w) w(line.slice(3)); } } });
    ps.on('exit', () => { ps = null; psWait.splice(0).forEach(w => w(null)); });
    ps.on('error', () => { ps = null; });
  } catch (e) { ps = null; }
}
function psRun(cmd) {
  return new Promise(res => {
    psStart(); if (!ps) return res(null);
    let done = false; const fin = v => { if (done) return; done = true; res(v); };
    psWait.push(fin); setTimeout(() => { const i = psWait.indexOf(fin); if (i >= 0) psWait.splice(i, 1); fin(null); }, 8000);
    try { ps.stdin.write(cmd.replace(/\r?\n/g, ' ') + '\r\n'); } catch (e) { fin(null); }
  });
}
async function getVolume() { const r = await psRun('[math]::Round([OHAudio]::Get() * 100)'); const v = parseInt(r, 10); return Number.isFinite(v) ? v : null; }
async function setVolume(p) { return psRun(`[OHAudio]::Set(${(Math.max(0, Math.min(100, p)) / 100).toFixed(2)}); 1`); }
async function setBrightness(p) { return psRun(`(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop | Invoke-CimMethod -MethodName WmiSetBrightness -Arguments @{Timeout=1; Brightness=${Math.max(0, Math.min(100, Math.round(p)))}} | Out-Null); 1`); }
async function getBrightness() { const r = await psRun('(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction Stop | Select-Object -First 1).CurrentBrightness'); const v = parseInt(r, 10); return Number.isFinite(v) ? v : null; }
async function nowPlaying() { const r = await psRun('OHNow'); if (!r || r === 'ERR') return null; try { const o = JSON.parse(r); return o && o.title ? o : null; } catch (e) { return null; } }
function stop() { try { if (ps) ps.stdin.end(); } catch (e) {} }

module.exports = { isWin, hasInput: () => !!u32, hasPad: () => !!xin, VK, key, tap, combo, media, moveBy, moveTo, cursor, click, wheel, wakeDisplay, screenOff, paste, readPad, getVolume, setVolume, getBrightness, setBrightness, nowPlaying, psStart, stop };
