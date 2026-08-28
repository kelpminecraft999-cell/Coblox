const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('path');
const http = require('http');
const { WebSocketServer } = require('ws');
const { db, save, saveNow } = require('./db');
const auth = require('./auth');
const engine = require('./engine');
const routes = require('./routes');

const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use('/api', routes);
app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));

// SPA fallback (store pages, deep links).
app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

const server = http.createServer(app);

/* --------------------------- live console / metrics socket --------------------------- */
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws, req) => {
  const fake = { cookies: {}, headers: req.headers };
  for (const part of (req.headers.cookie || '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k) fake.cookies[k] = decodeURIComponent(v.join('='));
  }
  const user = auth.currentUser(fake);
  if (!user) { ws.send(JSON.stringify({ type: 'error', error: 'unauthorised' })); return ws.close(); }

  const url = new URL(req.url, 'http://x');
  const serverId = url.searchParams.get('server');
  const srv = db().servers.find(s => s.id === serverId);
  if (!srv) { ws.send(JSON.stringify({ type: 'error', error: 'server not found' })); return ws.close(); }
  const allowed = srv.ownerId === user.id || db().shares.some(s => s.serverId === srv.id && s.userId === user.id);
  if (!allowed) { ws.send(JSON.stringify({ type: 'error', error: 'no access' })); return ws.close(); }

  ws.send(JSON.stringify({ type: 'hello', state: engine.stateOf(srv.id), lines: engine.getLog(srv.id).slice(-400) }));
  const off = engine.subscribe(srv.id, msg => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
  });

  ws.on('message', buf => {
    try {
      const m = JSON.parse(String(buf));
      if (m.type === 'command') engine.command(srv, String(m.command || ''), user.username);
    } catch {}
  });
  ws.on('close', off);
});

/* ------------------------------ 24/7 keep-alive supervisor ------------------------------ */
// Anything marked "always on" is brought back up on boot and watched every 15s.
function supervise() {
  for (const srv of db().servers) {
    if (!srv.alwaysOn) continue;
    const st = engine.stateOf(srv.id);
    if (st.status === 'offline') {
      engine.log(srv.id, '24/7 keep-alive: bringing server back online', 'INFO', 'WxYzWhosts');
      engine.start(srv);
    }
  }
}
setInterval(supervise, 15000);
setTimeout(supervise, 1500);

process.on('SIGTERM', () => { saveNow(); process.exit(0); });
process.on('SIGINT', () => { saveNow(); process.exit(0); });

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`WxYzWhosts panel listening on http://0.0.0.0:${PORT}  (java runtime: ${engine.JAVA || 'simulated'})`);
});
