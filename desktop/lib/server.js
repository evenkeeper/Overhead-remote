// Phone remote: serves the remote web app on the local network and talks to it over WebSocket.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };

function lanAddress() {
  const nets = os.networkInterfaces(); const found = [];
  for (const [name, list] of Object.entries(nets)) for (const n of list || []) {
    if (n.family !== 'IPv4' || n.internal) continue;
    const bad = /vEthernet|VirtualBox|VMware|Hyper-V|WSL|Loopback|Bluetooth|Tailscale|ZeroTier|Radmin|Hamachi|TAP|VPN/i.test(name) || /^169\.254\./.test(n.address);
    found.push({ name, ip: n.address, score: (bad ? 0 : 10) + (/^192\.168\./.test(n.address) ? 3 : /^10\./.test(n.address) ? 2 : 1) + (/wi-?fi|wlan|wireless/i.test(name) ? 5 : 0) });
  }
  found.sort((a, b) => b.score - a.score);
  return found.length ? found[0].ip : '127.0.0.1';
}

function createServer({ root, store, onMessage, onClients, onApi }) {
  const clients = new Set();
  let port = 0, code = String(Math.floor(1000 + Math.random() * 9000));
  let wrong = 0;
  const tokens = () => store.get('phoneTokens') || [];

  const okToken = t => typeof t === 'string' && t.length > 8 && tokens().includes(t);
  const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
  // The phone app posts here: notifications it sees, and photos or videos shared to the wall.
  function api(req, res, p) {
    const q = new URL(req.url, 'http://x').searchParams;
    const limit = p === '/api/photo' ? 60 * 1024 * 1024 : 32 * 1024;
    const chunks = []; let size = 0, dead = false;
    req.on('data', c => { size += c.length; if (size > limit) { dead = true; json(res, 413, { ok: false }); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (dead) return;
      const buf = Buffer.concat(chunks);
      if (p === '/api/notify') {
        let m; try { m = JSON.parse(buf.toString()); } catch (e) { return json(res, 400, { ok: false }); }
        if (!okToken(m.token)) return json(res, 401, { ok: false });
        const clip = (v, n) => String(v || '').slice(0, n);
        onApi && onApi('notify', { pkg: clip(m.pkg, 80), app: clip(m.app, 40), title: clip(m.title, 120), text: clip(m.text, 400) });
        return json(res, 200, { ok: true });
      }
      if (p === '/api/photo') {
        if (!okToken(q.get('token'))) return json(res, 401, { ok: false });
        const type = String(req.headers['content-type'] || '').split(';')[0];
        if (!/^(image|video)\//.test(type) || !buf.length) return json(res, 415, { ok: false });
        onApi && onApi('photo', { buf, type, name: String(q.get('name') || '').slice(0, 80), show: q.get('show') !== '0' });
        return json(res, 200, { ok: true });
      }
      json(res, 404, { ok: false });
    });
  }

  const server = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0]);
    if (p.startsWith('/api/')) { if (req.method !== 'POST') { res.writeHead(405); return res.end(); } return api(req, res, p); }
    if (p === '/') p = '/index.html';
    const file = path.normalize(path.join(root, p));
    if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end('Not found'); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(data);
    });
  });

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });
  wss.on('connection', (ws, req) => {
    ws.ok = false;
    try { req.socket.setNoDelay(true); } catch (e) {}
    ws.on('message', raw => {
      let m; try { m = JSON.parse(raw.toString()); } catch (e) { return; }
      if (!ws.ok) {
        if (m.t === 'hello' && m.token && tokens().includes(m.token)) { ws.ok = true; clients.add(ws); ws.send(JSON.stringify({ t: 'paired', token: m.token })); onClients(clients.size); onMessage({ t: 'connected' }, ws); return; }
        if (m.t === 'pair' && String(m.code) === code) { wrong = 0;
          const token = crypto.randomBytes(16).toString('hex');
          store.set('phoneTokens', [...tokens().slice(-7), token]);
          ws.ok = true; clients.add(ws); ws.send(JSON.stringify({ t: 'paired', token })); onClients(clients.size); onMessage({ t: 'connected', fresh: true }, ws); return;
        }
        if (m.t === 'pair') { wrong++; if (wrong >= 12) { wrong = 0; code = String(Math.floor(1000 + Math.random() * 9000)); } }
        ws.send(JSON.stringify({ t: 'needcode', wrong: m.t === 'pair' }));
        return;
      }
      onMessage(m, ws);
    });
    ws.on('close', () => { if (clients.delete(ws)) onClients(clients.size); });
    ws.on('error', () => {});
  });

  const tryListen = (p, left) => new Promise(resolve => {
    server.once('error', () => { if (left > 0) resolve(tryListen(p + 1, left - 1)); else resolve(0); });
    server.listen(p, '0.0.0.0', () => resolve(p));
  });

  return {
    async start(preferred = 8080) { port = await tryListen(preferred, 10); return port; },
    info() { const ip = lanAddress(); return { ip, port, url: port ? `http://${ip}:${port}` : '', code, clients: clients.size }; },
    newCode() { code = String(Math.floor(1000 + Math.random() * 9000)); return code; },
    forgetPhones() { store.set('phoneTokens', []); clients.forEach(c => { try { c.close(); } catch (e) {} }); clients.clear(); onClients(0); },
    broadcast(obj) { const s = JSON.stringify(obj); clients.forEach(c => { try { c.send(s); } catch (e) {} }); },
    send(ws, obj) { try { ws.send(JSON.stringify(obj)); } catch (e) {} },
    stop() { try { wss.close(); server.close(); } catch (e) {} }
  };
}

module.exports = { createServer, lanAddress };
