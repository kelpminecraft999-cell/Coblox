// Tiny JSON document store with atomic writes. Good enough for a panel of this size,
// and keeps the project dependency-free of native modules.
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

const EMPTY = {
  users: [],
  servers: [],
  shares: [],      // { id, serverId, username, role, note, createdAt }
  products: [],    // marketplace ranks/items sold by a server owner
  orders: [],      // purchases
  meta: { version: 1 }
};

function ensure() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) fs.writeFileSync(DB_FILE, JSON.stringify(EMPTY, null, 2));
}
ensure();

let cache = null;
function load() {
  if (cache) return cache;
  try {
    cache = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch {
    cache = JSON.parse(JSON.stringify(EMPTY));
  }
  for (const k of Object.keys(EMPTY)) if (cache[k] === undefined) cache[k] = EMPTY[k];
  return cache;
}

let writeTimer = null;
function save() {
  if (writeTimer) return;
  writeTimer = setTimeout(() => {
    writeTimer = null;
    const tmp = DB_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(load(), null, 2));
    fs.renameSync(tmp, DB_FILE);
  }, 40);
}

function saveNow() {
  if (writeTimer) { clearTimeout(writeTimer); writeTimer = null; }
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(load(), null, 2));
  fs.renameSync(tmp, DB_FILE);
}

module.exports = { db: load, save, saveNow, DATA_DIR };
