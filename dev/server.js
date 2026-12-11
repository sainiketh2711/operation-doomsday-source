'use strict';
/*
 * Local development server: serves the site and runs the real API logic against a JSON file.
 * Sign-in is a fake "dev login" (no Cognito); it never ships to AWS.
 *
 *   node dev/server.js            -> http://localhost:5500
 *   DEV_ADMIN_PASSWORD=something node dev/server.js
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { createApi, hashPassword } = require('../backend/app');
const { fileStore } = require('../backend/store-file');

const root = path.join(__dirname, '..');
const port = Number(process.env.PORT) || 5500;
const adminUser = process.env.DEV_ADMIN_USER || 'Doomsday';
const adminPass = process.env.DEV_ADMIN_PASSWORD || 'dev-password';   // local only; AWS uses the password given to deploy.sh
const api = createApi(fileStore(path.join(__dirname, 'data.json')), { adminUser, adminPasswordHash: hashPassword(adminPass), mailer: require('../backend/mailer').consoleMailer(path.join(__dirname, 'outbox')) });

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.mp4': 'video/mp4',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon' };

function devUser(header) {
  const m = /^Bearer dev\.(.+)$/.exec(header || '');
  if (!m) return null;
  try {
    const u = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
    const email = String(u.email || '').toLowerCase();
    return { sub: 'dev-' + email.replace(/[^a-z0-9]/g, '-'), email, name: u.name || '', isAdmin: false, emailVerified: true };
  } catch { return null; }
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    let raw = '';
    for await (const c of req) raw += c;
    let body = {}; try { body = raw ? JSON.parse(raw) : {}; } catch {}
    const out = await api.handle({
      method: req.method, path: url.pathname.replace(/\/+$/, ''),
      query: Object.fromEntries(url.searchParams), body, user: devUser(req.headers.authorization),
      ip: req.socket.remoteAddress, origin: req.headers.origin || 'http://localhost:' + port,
      bearer: String(req.headers.authorization || '').replace(/^Bearer\s+/i, '')
    });
    res.writeHead(out.status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(JSON.stringify(out.body));
  }
  let file = path.normalize(path.join(root, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)));
  const rel = path.relative(root, file);
  const blocked = rel.startsWith('..') || /^(seed|backend|infra|dev|\.git|build)(\/|$)/.test(rel);
  if (blocked || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(port, () => console.log(`Doomsday dev server on http://localhost:${port}  (organiser login: ${adminUser} / ${process.env.DEV_ADMIN_PASSWORD ? '(your DEV_ADMIN_PASSWORD)' : 'dev-password'})`));
