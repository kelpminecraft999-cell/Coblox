const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { db, save } = require('./db');
const auth = require('./auth');
const engine = require('./engine');
const { SOFTWARE, CATALOG, softwareById } = require('./catalog');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });

const BRAND = 'WxYzWhosts';
const uid = () => crypto.randomUUID();

/* ------------------------------------------------------------------ helpers */

function accessFor(user, srv) {
  if (!user || !srv) return null;
  if (srv.ownerId === user.id) return 'owner';
  const share = db().shares.find(s => s.serverId === srv.id && s.userId === user.id);
  return share ? share.role : null;
}
const CAN = {
  owner:     { console: true, power: true, files: true, addons: true, settings: true, share: true, market: true, delete: true },
  assistant: { console: true, power: true, files: true, addons: true, settings: true, share: false, market: true, delete: false },
  friend:    { console: true, power: true, files: true, addons: false, settings: false, share: false, market: false, delete: false },
  viewer:    { console: false, power: false, files: false, addons: false, settings: false, share: false, market: false, delete: false }
};

function loadServer(req, res, next) {
  const srv = db().servers.find(s => s.id === req.params.id);
  if (!srv) return res.status(404).json({ error: 'Server not found' });
  const role = accessFor(req.user, srv);
  if (!role) return res.status(403).json({ error: 'You do not have access to this server' });
  req.srv = srv; req.role = role; req.can = CAN[role] || CAN.viewer;
  next();
}
const need = perm => (req, res, next) =>
  req.can[perm] ? next() : res.status(403).json({ error: `Your role (${req.role}) cannot ${perm}` });

function shape(srv, role) {
  const st = engine.stateOf(srv.id);
  const owner = db().users.find(u => u.id === srv.ownerId);
  return {
    ...srv, ...st, role,
    ownerName: owner?.username || 'unknown',
    shareCount: db().shares.filter(s => s.serverId === srv.id).length,
    softwareMeta: softwareById(srv.software)
  };
}

function nextPort() {
  const used = new Set(db().servers.map(s => s.port));
  let p = 25565;
  while (used.has(p)) p++;
  return p;
}

const DEFAULT_PROPERTIES = srv => `#Minecraft server properties — managed by ${BRAND}
#${new Date().toUTCString()}
motd=${srv.motd}
server-port=${srv.port}
max-players=${srv.slots}
online-mode=${srv.cracked ? 'false' : 'true'}
enforce-secure-profile=${srv.cracked ? 'false' : 'true'}
gamemode=${srv.gamemode}
difficulty=${srv.difficulty}
level-name=${srv.levelName}
level-seed=${srv.seed || ''}
pvp=true
spawn-protection=16
view-distance=10
simulation-distance=8
allow-flight=false
white-list=false
enable-command-block=true
allow-nether=true
generate-structures=true
`;

function seedFiles(srv) {
  const dir = engine.dirFor(srv.id);
  fs.mkdirSync(path.join(dir, 'plugins'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'mods'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'logs'), { recursive: true });
  fs.mkdirSync(path.join(dir, srv.levelName), { recursive: true });
  fs.writeFileSync(path.join(dir, 'server.properties'), DEFAULT_PROPERTIES(srv));
  fs.writeFileSync(path.join(dir, 'eula.txt'), `#By changing the setting below to TRUE you agree to the Minecraft EULA\neula=true\n`);
  fs.writeFileSync(path.join(dir, 'ops.json'), '[]\n');
  fs.writeFileSync(path.join(dir, 'whitelist.json'), '[]\n');
  fs.writeFileSync(path.join(dir, 'banned-players.json'), '[]\n');
  fs.writeFileSync(path.join(dir, 'logs', 'latest.log'), `[${new Date().toISOString()}] Server created on ${BRAND} free 24/7 node.\n`);
  fs.writeFileSync(path.join(dir, srv.levelName, 'level.dat.info'), `World "${srv.levelName}" — seed ${srv.seed || 'random'}\n`);
}

/* -------------------------------------------------------------------- auth */

router.post('/auth/register', (req, res) => {
  try {
    const user = auth.register(req.body);
    auth.setCookie(res, auth.sign(user));
    res.json({ user: auth.publicUser(user) });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.post('/auth/login', (req, res) => {
  try {
    const user = auth.login(req.body);
    auth.setCookie(res, auth.sign(user));
    res.json({ user: auth.publicUser(user) });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.post('/auth/logout', (req, res) => { res.clearCookie(auth.COOKIE); res.json({ ok: true }); });

router.get('/auth/me', (req, res) => {
  const u = auth.currentUser(req);
  res.json({ user: auth.publicUser(u) });
});

router.patch('/auth/me', auth.requireAuth, (req, res) => {
  const { displayName, avatar } = req.body;
  if (displayName) req.user.displayName = String(displayName).slice(0, 40);
  if (avatar) req.user.avatar = String(avatar).slice(0, 500);
  save();
  res.json({ user: auth.publicUser(req.user) });
});

/* ----------------------------------------------------------------- catalog */

router.get('/catalog', (req, res) => res.json({ software: SOFTWARE, addons: CATALOG, java: !!engine.JAVA }));

/* ----------------------------------------------------------------- servers */

router.get('/servers', auth.requireAuth, (req, res) => {
  const mine = db().servers.filter(s => s.ownerId === req.user.id);
  const sharedIds = db().shares.filter(s => s.userId === req.user.id).map(s => s.serverId);
  const shared = db().servers.filter(s => sharedIds.includes(s.id));
  res.json({
    owned: mine.map(s => shape(s, 'owner')),
    shared: shared.map(s => shape(s, accessFor(req.user, s)))
  });
});

router.post('/servers', auth.requireAuth, (req, res) => {
  const b = req.body || {};
  const sw = softwareById(b.software);
  if (!sw) return res.status(400).json({ error: 'Pick a server software' });
  if (!sw.versions.includes(b.version)) return res.status(400).json({ error: 'Unknown version for that software' });
  const name = String(b.name || '').trim();
  if (name.length < 3 || name.length > 32) return res.status(400).json({ error: 'Server name must be 3-32 characters' });
  if (db().servers.filter(s => s.ownerId === req.user.id).length >= 5)
    return res.status(400).json({ error: 'Free plan allows up to 5 servers per account' });

  const port = nextPort();
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'server';
  const srv = {
    id: uid(),
    ownerId: req.user.id,
    name,
    slug,
    software: sw.id,
    version: b.version,
    cracked: sw.supportsCracked ? b.cracked !== false : false,
    ram: Math.min(8192, Math.max(1024, Number(b.ram) || 2048)),
    slots: Math.min(200, Math.max(2, Number(b.slots) || 20)),
    motd: String(b.motd || `§6${name} §8» §apowered by ${BRAND}`).slice(0, 120),
    gamemode: b.gamemode || 'survival',
    difficulty: b.difficulty || 'normal',
    levelName: (b.levelName || 'world').replace(/[^\w-]/g, '') || 'world',
    seed: String(b.seed || '').slice(0, 40),
    region: b.region || 'EU-FREE-01',
    alwaysOn: b.alwaysOn !== false,
    port,
    address: `${slug}.${BRAND.toLowerCase()}.net${port === 25565 ? '' : ':' + port}`,
    addons: [],
    createdAt: Date.now(),
    storeEnabled: true,
    storeTagline: `Support ${name} and unlock perks`
  };
  db().servers.push(srv);
  save();
  seedFiles(srv);
  engine.log(srv.id, `Server "${name}" provisioned on ${BRAND} free node ${srv.region}`, 'INFO', BRAND);
  if (srv.alwaysOn) engine.start(srv);
  res.json({ server: shape(srv, 'owner') });
});

router.get('/servers/:id', auth.requireAuth, loadServer, (req, res) => {
  res.json({ server: shape(req.srv, req.role), permissions: req.can });
});

router.patch('/servers/:id', auth.requireAuth, loadServer, need('settings'), (req, res) => {
  const b = req.body || {};
  const editable = ['name', 'motd', 'gamemode', 'difficulty', 'slots', 'ram', 'cracked', 'alwaysOn', 'version', 'levelName', 'seed', 'storeEnabled', 'storeTagline'];
  for (const k of editable) if (b[k] !== undefined) req.srv[k] = b[k];
  req.srv.slots = Math.min(200, Math.max(2, Number(req.srv.slots) || 20));
  req.srv.ram = Math.min(8192, Math.max(1024, Number(req.srv.ram) || 2048));
  save();
  // keep server.properties in sync
  try {
    const f = path.join(engine.dirFor(req.srv.id), 'server.properties');
    fs.writeFileSync(f, DEFAULT_PROPERTIES(req.srv));
  } catch {}
  engine.log(req.srv.id, `Settings updated by ${req.user.username}`, 'INFO', BRAND);
  res.json({ server: shape(req.srv, req.role) });
});

router.delete('/servers/:id', auth.requireAuth, loadServer, need('delete'), (req, res) => {
  const d = db();
  d.servers = d.servers.filter(s => s.id !== req.srv.id);
  d.shares = d.shares.filter(s => s.serverId !== req.srv.id);
  d.products = d.products.filter(p => p.serverId !== req.srv.id);
  Object.assign(db(), d);
  save();
  engine.destroy(req.srv.id);
  res.json({ ok: true });
});

router.post('/servers/:id/power', auth.requireAuth, loadServer, need('power'), (req, res) => {
  const action = req.body?.action;
  const map = { start: engine.start, stop: engine.stop, restart: engine.restart, kill: engine.kill };
  if (!map[action]) return res.status(400).json({ error: 'Unknown power action' });
  const out = map[action](req.srv);
  res.json({ ...out, state: engine.stateOf(req.srv.id) });
});

router.get('/servers/:id/console', auth.requireAuth, loadServer, (req, res) => {
  res.json({ lines: engine.getLog(req.srv.id), state: engine.stateOf(req.srv.id) });
});

router.post('/servers/:id/command', auth.requireAuth, loadServer, need('console'), (req, res) => {
  const out = engine.command(req.srv, String(req.body?.command || ''), req.user.username);
  res.status(out.ok ? 200 : 400).json(out);
});

router.get('/servers/:id/players', auth.requireAuth, loadServer, (req, res) => {
  const st = engine.stateOf(req.srv.id);
  const orders = db().orders.filter(o => o.serverId === req.srv.id);
  res.json({
    players: st.players.map(p => {
      const bought = orders.filter(o => o.player.toLowerCase() === p.name.toLowerCase());
      return { ...p, rank: bought[bought.length - 1]?.productName || null, spent: bought.reduce((a, o) => a + o.price, 0) };
    }),
    slots: req.srv.slots
  });
});

router.post('/servers/:id/players/:name/:action', auth.requireAuth, loadServer, need('console'), (req, res) => {
  const { name, action } = req.params;
  const cmds = { kick: `kick ${name} Kicked by ${req.user.username}`, ban: `ban ${name}`, op: `op ${name}`, deop: `deop ${name}` };
  if (!cmds[action]) return res.status(400).json({ error: 'Unknown action' });
  const out = engine.command(req.srv, cmds[action], req.user.username);
  res.status(out.ok ? 200 : 400).json(out);
});

/* ------------------------------------------------------------ addons */

router.post('/servers/:id/addons', auth.requireAuth, loadServer, need('addons'), (req, res) => {
  const item = CATALOG.find(a => a.id === req.body?.addonId);
  if (!item) return res.status(404).json({ error: 'Not in the catalog' });
  const sw = softwareById(req.srv.software);
  if (sw.kind === 'none') return res.status(400).json({ error: `${sw.name} cannot load plugins or mods` });
  if (sw.kind !== 'both' && item.for !== sw.kind) return res.status(400).json({ error: `${item.name} is a ${item.for.slice(0, -1)}, ${sw.name} loads ${sw.kind}` });
  if ((req.srv.addons || []).some(a => a.id === item.id)) return res.status(400).json({ error: 'Already installed' });

  const version = `${1 + Math.floor(Math.random() * 4)}.${Math.floor(Math.random() * 20)}.${Math.floor(Math.random() * 9)}`;
  const entry = { id: item.id, name: item.name, kind: item.for, version, installedAt: Date.now(), enabled: true, by: req.user.username };
  req.srv.addons.push(entry);
  save();
  const folder = item.for === 'mods' ? 'mods' : 'plugins';
  const dir = path.join(engine.dirFor(req.srv.id), folder);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${item.name.replace(/[^\w.+-]/g, '')}-${version}.jar`), `${item.name} v${version} installed via ${BRAND}\n`);
  fs.mkdirSync(path.join(dir, item.name.replace(/[^\w]/g, '')), { recursive: true });
  fs.writeFileSync(path.join(dir, item.name.replace(/[^\w]/g, ''), 'config.yml'),
    `# ${item.name} configuration\nenabled: true\nversion: ${version}\nlanguage: en\n`);
  engine.log(req.srv.id, `[${item.name}] Installed v${version} by ${req.user.username} — restart to load`, 'INFO', BRAND);
  res.json({ server: shape(req.srv, req.role) });
});

router.delete('/servers/:id/addons/:addonId', auth.requireAuth, loadServer, need('addons'), (req, res) => {
  const before = req.srv.addons.length;
  const removed = req.srv.addons.find(a => a.id === req.params.addonId);
  req.srv.addons = req.srv.addons.filter(a => a.id !== req.params.addonId);
  if (req.srv.addons.length === before) return res.status(404).json({ error: 'Not installed' });
  save();
  if (removed) {
    const folder = removed.kind === 'mods' ? 'mods' : 'plugins';
    const f = path.join(engine.dirFor(req.srv.id), folder, `${removed.name.replace(/[^\w.+-]/g, '')}-${removed.version}.jar`);
    if (fs.existsSync(f)) fs.rmSync(f);
    engine.log(req.srv.id, `[${removed.name}] Removed by ${req.user.username}`, 'WARN', BRAND);
  }
  res.json({ server: shape(req.srv, req.role) });
});

/* -------------------------------------------------------------------- files */

function safePath(srv, rel) {
  const root = engine.dirFor(srv.id);
  const target = path.resolve(root, '.' + path.posix.normalize('/' + (rel || '')));
  if (!target.startsWith(root)) throw new Error('Path escapes the server directory');
  return target;
}
const TEXT_EXT = /\.(txt|properties|yml|yaml|json|json5|log|cfg|conf|toml|md|sh|bat|ini|csv|mcmeta|lang|xml|sk)$/i;

router.get('/servers/:id/files', auth.requireAuth, loadServer, need('files'), (req, res) => {
  try {
    const rel = req.query.path || '/';
    const target = safePath(req.srv, rel);
    if (!fs.existsSync(target)) return res.status(404).json({ error: 'Path not found' });
    const entries = fs.readdirSync(target, { withFileTypes: true }).map(e => {
      const full = path.join(target, e.name);
      const st = fs.statSync(full);
      return { name: e.name, dir: e.isDirectory(), size: st.size, modified: st.mtimeMs, editable: !e.isDirectory() && TEXT_EXT.test(e.name) };
    }).sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name));
    res.json({ path: path.posix.normalize('/' + rel), entries });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.get('/servers/:id/files/content', auth.requireAuth, loadServer, need('files'), (req, res) => {
  try {
    const target = safePath(req.srv, req.query.path);
    const st = fs.statSync(target);
    if (st.size > 2 * 1024 * 1024) return res.status(400).json({ error: 'File too large to edit in browser (2MB limit)' });
    res.json({ content: fs.readFileSync(target, 'utf8'), path: req.query.path });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.put('/servers/:id/files/content', auth.requireAuth, loadServer, need('files'), (req, res) => {
  try {
    const target = safePath(req.srv, req.body?.path);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, String(req.body?.content ?? ''));
    engine.log(req.srv.id, `File saved: ${req.body.path} (by ${req.user.username})`, 'INFO', BRAND);
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.post('/servers/:id/files/new', auth.requireAuth, loadServer, need('files'), (req, res) => {
  try {
    const target = safePath(req.srv, path.posix.join(req.body?.path || '/', req.body?.name || ''));
    if (fs.existsSync(target)) return res.status(400).json({ error: 'Already exists' });
    if (req.body?.dir) fs.mkdirSync(target, { recursive: true });
    else { fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, ''); }
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.post('/servers/:id/files/rename', auth.requireAuth, loadServer, need('files'), (req, res) => {
  try {
    fs.renameSync(safePath(req.srv, req.body?.from), safePath(req.srv, req.body?.to));
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.delete('/servers/:id/files', auth.requireAuth, loadServer, need('files'), (req, res) => {
  try {
    const target = safePath(req.srv, req.query.path);
    if (target === engine.dirFor(req.srv.id)) return res.status(400).json({ error: 'Cannot delete the root folder' });
    fs.rmSync(target, { recursive: true, force: true });
    engine.log(req.srv.id, `Deleted ${req.query.path} (by ${req.user.username})`, 'WARN', BRAND);
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.post('/servers/:id/files/upload', auth.requireAuth, loadServer, need('files'), upload.array('files', 20), (req, res) => {
  try {
    const dir = safePath(req.srv, req.body?.path || '/');
    fs.mkdirSync(dir, { recursive: true });
    for (const f of req.files || []) fs.writeFileSync(path.join(dir, path.basename(f.originalname)), f.buffer);
    engine.log(req.srv.id, `Uploaded ${(req.files || []).length} file(s) to ${req.body?.path || '/'} (by ${req.user.username})`, 'INFO', BRAND);
    res.json({ ok: true, count: (req.files || []).length });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.get('/servers/:id/files/download', auth.requireAuth, loadServer, need('files'), (req, res) => {
  try { res.download(safePath(req.srv, req.query.path)); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

/* ------------------------------------------------------------------- shares */

router.get('/servers/:id/shares', auth.requireAuth, loadServer, (req, res) => {
  const list = db().shares.filter(s => s.serverId === req.srv.id).map(s => {
    const u = db().users.find(x => x.id === s.userId);
    return { ...s, avatar: u?.avatar, displayName: u?.displayName };
  });
  res.json({ shares: list, roles: Object.keys(CAN) });
});

router.post('/servers/:id/shares', auth.requireAuth, loadServer, need('share'), (req, res) => {
  const target = auth.findUser(req.body?.username);
  if (!target) return res.status(404).json({ error: 'No account with that username or email. Ask them to register first.' });
  if (target.id === req.srv.ownerId) return res.status(400).json({ error: 'You already own this server' });
  const role = ['assistant', 'friend', 'viewer'].includes(req.body?.role) ? req.body.role : 'friend';
  if (db().shares.some(s => s.serverId === req.srv.id && s.userId === target.id))
    return res.status(400).json({ error: 'Already shared with that person' });
  const share = {
    id: uid(), serverId: req.srv.id, userId: target.id, username: target.username,
    role, note: String(req.body?.note || '').slice(0, 120), createdAt: Date.now(), invitedBy: req.user.username
  };
  db().shares.push(share);
  save();
  engine.log(req.srv.id, `Access shared with ${target.username} as ${role} (by ${req.user.username})`, 'INFO', BRAND);
  res.json({ share });
});

router.patch('/servers/:id/shares/:shareId', auth.requireAuth, loadServer, need('share'), (req, res) => {
  const share = db().shares.find(s => s.id === req.params.shareId && s.serverId === req.srv.id);
  if (!share) return res.status(404).json({ error: 'Share not found' });
  if (['assistant', 'friend', 'viewer'].includes(req.body?.role)) share.role = req.body.role;
  save();
  res.json({ share });
});

router.delete('/servers/:id/shares/:shareId', auth.requireAuth, loadServer, need('share'), (req, res) => {
  const d = db();
  d.shares = d.shares.filter(s => s.id !== req.params.shareId);
  save();
  res.json({ ok: true });
});

/* --------------------------------------------------------------- marketplace */

router.get('/servers/:id/products', auth.requireAuth, loadServer, (req, res) => {
  const products = db().products.filter(p => p.serverId === req.srv.id);
  const orders = db().orders.filter(o => o.serverId === req.srv.id).sort((a, b) => b.createdAt - a.createdAt);
  res.json({
    products, orders,
    revenue: orders.reduce((a, o) => a + o.price, 0),
    storeUrl: `/store/${req.srv.id}`
  });
});

router.post('/servers/:id/products', auth.requireAuth, loadServer, need('market'), (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Give the rank or item a name' });
  const p = {
    id: uid(), serverId: req.srv.id,
    name, type: b.type || 'rank',
    price: Math.max(0, Number(b.price) || 0),
    currency: b.currency || 'USD',
    color: b.color || '#f7c948',
    description: String(b.description || '').slice(0, 400),
    perks: Array.isArray(b.perks) ? b.perks.slice(0, 12) : String(b.perks || '').split('\n').filter(Boolean).slice(0, 12),
    commands: String(b.commands || '').split('\n').filter(Boolean).slice(0, 10),
    stock: b.stock === '' || b.stock == null ? null : Number(b.stock),
    active: b.active !== false,
    featured: !!b.featured,
    createdAt: Date.now()
  };
  db().products.push(p);
  save();
  res.json({ product: p });
});

router.patch('/servers/:id/products/:pid', auth.requireAuth, loadServer, need('market'), (req, res) => {
  const p = db().products.find(x => x.id === req.params.pid && x.serverId === req.srv.id);
  if (!p) return res.status(404).json({ error: 'Product not found' });
  for (const k of ['name', 'price', 'description', 'color', 'active', 'featured', 'stock', 'type', 'perks', 'commands'])
    if (req.body[k] !== undefined) p[k] = req.body[k];
  save();
  res.json({ product: p });
});

router.delete('/servers/:id/products/:pid', auth.requireAuth, loadServer, need('market'), (req, res) => {
  const d = db();
  d.products = d.products.filter(p => p.id !== req.params.pid);
  save();
  res.json({ ok: true });
});

// Public storefront — no login needed, this is what players see.
router.get('/store/:id', (req, res) => {
  const srv = db().servers.find(s => s.id === req.params.id);
  if (!srv || !srv.storeEnabled) return res.status(404).json({ error: 'Store not found' });
  const st = engine.stateOf(srv.id);
  res.json({
    server: {
      id: srv.id, name: srv.name, motd: srv.motd, address: srv.address, software: srv.software,
      version: srv.version, cracked: srv.cracked, tagline: srv.storeTagline,
      online: st.status === 'running', players: st.players.length, slots: srv.slots
    },
    products: db().products.filter(p => p.serverId === srv.id && p.active)
  });
});

router.post('/store/:id/buy', (req, res) => {
  const srv = db().servers.find(s => s.id === req.params.id);
  const product = db().products.find(p => p.id === req.body?.productId && p.serverId === req.params.id && p.active);
  if (!srv || !product) return res.status(404).json({ error: 'Item unavailable' });
  const player = String(req.body?.player || '').trim();
  if (!/^\w{3,16}$/.test(player)) return res.status(400).json({ error: 'Enter a valid Minecraft username' });
  if (product.stock != null && product.stock <= 0) return res.status(400).json({ error: 'Out of stock' });
  if (product.stock != null) product.stock -= 1;
  const order = {
    id: uid(), serverId: srv.id, productId: product.id, productName: product.name,
    price: product.price, currency: product.currency, player, createdAt: Date.now(), status: 'delivered'
  };
  db().orders.push(order);
  save();
  engine.log(srv.id, `[Store] ${player} purchased ${product.name} for ${product.currency} ${product.price.toFixed(2)}`, 'INFO', BRAND);
  for (const c of product.commands || []) engine.log(srv.id, `[Store] Executing: ${c.replace(/%player%/gi, player)}`, 'INFO', BRAND);
  res.json({ order });
});

/* ------------------------------------------------------------------ browse */

// Public server list: every online server on the network.
router.get('/browse', (req, res) => {
  const list = db().servers.map(s => {
    const st = engine.stateOf(s.id);
    return {
      id: s.id, name: s.name, motd: s.motd, address: s.address, software: s.software, version: s.version,
      cracked: s.cracked, status: st.status, players: st.players.length, slots: s.slots,
      store: db().products.filter(p => p.serverId === s.id && p.active).length
    };
  }).sort((a, b) => b.players - a.players);
  res.json({ servers: list });
});

module.exports = router;
