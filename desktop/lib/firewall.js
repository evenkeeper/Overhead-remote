// Lets phones on the Wi-Fi reach Overhead through the Windows firewall.
// Windows blocks incoming connections on networks marked Public, and if its first
// "allow access" prompt was dismissed it adds block rules for the app. This checks for
// that and, with one Windows permission prompt, replaces them with allow rules.
const { execFile, spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');

const RULE = 'Overhead phone remote';
const q = s => String(s).replace(/'/g, "''");

function ps(cmd, timeout = 20000) {
  return new Promise(res => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', cmd], { windowsHide: true, timeout }, (err, out) => res(err ? null : String(out).trim()));
  });
}

async function status(exe) {
  if (process.platform !== 'win32') return { ok: true, known: false };
  const out = await ps(`$ErrorActionPreference='SilentlyContinue'
$a = @(Get-NetFirewallRule -DisplayName '${RULE}*' | Where-Object { $_.Enabled -eq 'True' -and $_.Action -eq 'Allow' }).Count
$b = @(Get-NetFirewallApplicationFilter -Program '${q(exe)}' | Get-NetFirewallRule | Where-Object { $_.Enabled -eq 'True' -and $_.Action -eq 'Block' }).Count
$c = (Get-NetConnectionProfile | Select-Object -First 1).NetworkCategory
Write-Output "$a|$b|$c"`);
  if (!out) return { ok: true, known: false };
  const [a, b, c] = out.split(/\r?\n/).pop().split('|');
  return { ok: +a >= 2 && +b === 0, known: true, allow: +a, block: +b, category: c || '' };
}

function fix(exe) {
  if (process.platform !== 'win32') return Promise.resolve(true);
  return new Promise(res => {
    const file = path.join(os.tmpdir(), 'overhead-firewall.ps1');
    fs.writeFileSync(file, `$ErrorActionPreference = 'SilentlyContinue'
$exe = '${q(exe)}'
Get-NetFirewallRule -DisplayName '${RULE}*' | Remove-NetFirewallRule
Get-NetFirewallApplicationFilter -Program $exe | Get-NetFirewallRule | Where-Object { $_.Action -eq 'Block' } | Remove-NetFirewallRule
New-NetFirewallRule -DisplayName '${RULE} (TCP)' -Direction Inbound -Program $exe -Protocol TCP -Action Allow -Profile Any | Out-Null
New-NetFirewallRule -DisplayName '${RULE} (UDP)' -Direction Inbound -Program $exe -Protocol UDP -Action Allow -Profile Any | Out-Null
`);
    const cmd = `try { Start-Process powershell.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','"${file}"' -ErrorAction Stop; exit 0 } catch { exit 1 }`;
    const p = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', cmd], { windowsHide: true });
    p.on('exit', code => res(code === 0));
    p.on('error', () => res(false));
  });
}

module.exports = { status, fix };
