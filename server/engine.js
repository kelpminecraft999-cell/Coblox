// Server runtime. If a real `java` binary and server jar are present the panel
// spawns the actual process; otherwise it runs a faithful simulation so the
// console, player list, TPS and logs all behave like a live Minecraft server.
const fs = require('fs');
const path = require('path');
const { spawn, execSync } = require('child_process');
const { db, save } = require('./db');
const { softwareById } = require('./catalog');

const ROOT = path.join(__dirname, '..', 'data', 'servers');
if (!fs.existsSync(ROOT)) fs.mkdirSync(ROOT, { recursive: true });

let JAVA = null;
try { JAVA = execSync('which java', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || null; } catch { JAVA = null; }

const runtimes = new Map();   // serverId -> runtime state
const listeners = new Map();  // serverId -> Set(fn)

const BOT_NAMES = ['Steve', 'Alex', 'Notch_Fan', 'CreeperKid', 'xX_Ender_Xx', 'PixelWitch', 'RedstoneRay',
  'DiamondDaisy', 'NetheriteNate', 'Blocky', 'Sk3ppy', 'AxolotlAce', 'MinerMo', 'TNT_Tim', 'Villager_Vee',
  'ObsidianOwl', 'GhastGus', 'CopperCleo', 'WardenWill', 'ShulkerSue'];

function dirFor(id) {
  const d = path.join(ROOT, id);
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
  return d;
}

function rt(id) {
  if (!runtimes.has(id)) {
    runtimes.set(id, {
      status: 'offline', log: [], players: [], startedAt: null, proc: null,
      timer: null, tps: 20, cpu: 0, ram: 0, seq: 0
    });
  }
  return runtimes.get(id);
}

function subscribe(id, fn) {
  if (!listeners.has(id)) listeners.set(id, new Set());
  listeners.get(id).add(fn);
  return () => listeners.get(id)?.delete(fn);
}

function emit(id, msg) {
  const set = listeners.get(id);
  if (!set) return;
  for (const fn of set) { try { fn(msg); } catch { /* dead socket */ } }
}

function stamp() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function log(id, text, level = 'INFO', thread = 'Server thread') {
  const r = rt(id);
  const line = { id: ++r.seq, t: stamp(), level, text: `[${stamp()}] [${thread}/${level}]: ${text}`, raw: text };
  r.log.push(line);
  if (r.log.length > 1500) r.log.splice(0, r.log.length - 1500);
  emit(id, { type: 'console', line });
  return line;
}

function setStatus(id, status) {
  const r = rt(id);
  r.status = status;
  emit(id, { type: 'status', status, players: r.players, startedAt: r.startedAt });
}

function stateOf(id) {
  const r = rt(id);
  return {
    status: r.status,
    players: r.players,
    startedAt: r.startedAt,
    uptime: r.startedAt ? Date.now() - r.startedAt : 0,
    tps: r.tps, cpu: r.cpu, ram: r.ram
  };
}

// ---------------------------------------------------------------- boot sequence

function bootLines(srv) {
  const sw = softwareById(srv.software) || { name: srv.software, kind: 'plugins' };
  const plugins = srv.addons || [];
  const lines = [
    `Starting minecraft server version ${srv.version}`,
    `Loading properties`,
    `Default game type: ${(srv.gamemode || 'survival').toUpperCase()}`,
    `This server is running ${sw.name} version git-${sw.name}-${srv.version} (MC: ${srv.version})`,
    srv.cracked
      ? `**** SERVER IS RUNNING IN OFFLINE/INSECURE MODE! Cracked clients may connect.`
      : `Online mode is enabled. Only premium accounts may connect.`,
    `Using ${Math.max(1, Math.round((srv.ram || 2048) / 1024))} thread(s) for Netty based IO`,
    `Preparing level "${srv.levelName || 'world'}"`,
    `Preparing start region for dimension minecraft:overworld`,
    `Preparing spawn area: 24%`,
    `Preparing spawn area: 71%`,
    `Time elapsed: ${900 + Math.floor(Math.random() * 2500)} ms`
  ];
  if (sw.kind !== 'none') {
    for (const a of plugins) lines.splice(4, 0, `[${a.name}] Loading ${a.name} v${a.version}`);
    lines.push(`Loaded ${plugins.length} ${sw.kind === 'mods' ? 'mods' : 'plugins'}`);
  }
  lines.push(`Done (${(2 + Math.random() * 4).toFixed(3)}s)! For help, type "help"`);
  return lines;
}

function start(srv) {
  const r = rt(srv.id);
  if (r.status === 'running' || r.status === 'starting') return { ok: false, error: 'Server already running' };
  dirFor(srv.id);
  r.status = 'starting';
  r.startedAt = Date.now();
  setStatus(srv.id, 'starting');
  log(srv.id, `WxYzWhosts node EU-FREE-01 allocated ${srv.ram}MB / ${srv.slots} slots`, 'INFO', 'WxYzWhosts');

  const jar = path.join(dirFor(srv.id), 'server.jar');
  if (JAVA && fs.existsSync(jar)) return startReal(srv, jar);
  return startSimulated(srv);
}

function startReal(srv, jar) {
  const r = rt(srv.id);
  const proc = spawn(JAVA, [`-Xms${Math.round(srv.ram / 2)}M`, `-Xmx${srv.ram}M`, '-jar', jar, 'nogui'], {
    cwd: dirFor(srv.id)
  });
  r.proc = proc;
  const feed = buf => String(buf).split('\n').filter(Boolean).forEach(l => {
    const r2 = rt(srv.id);
    const line = { id: ++r2.seq, t: stamp(), level: 'INFO', text: l, raw: l };
    r2.log.push(line);
    emit(srv.id, { type: 'console', line });
    if (/Done \(/.test(l)) setStatus(srv.id, 'running');
    const join = l.match(/(\w{3,16}) joined the game/);
    if (join) addPlayer(srv.id, join[1]);
    const left = l.match(/(\w{3,16}) left the game/);
    if (left) removePlayer(srv.id, left[1]);
  });
  proc.stdout.on('data', feed);
  proc.stderr.on('data', feed);
  proc.on('exit', code => {
    log(srv.id, `Process exited with code ${code}`, 'INFO', 'WxYzWhosts');
    stopped(srv.id);
  });
  startMetrics(srv);
  return { ok: true, mode: 'java' };
}

function startSimulated(srv) {
  const r = rt(srv.id);
  const lines = bootLines(srv);
  let i = 0;
  const step = () => {
    if (rt(srv.id).status === 'offline') return;
    if (i >= lines.length) {
      setStatus(srv.id, 'running');
      log(srv.id, `Server is now reachable at ${srv.address}`, 'INFO', 'WxYzWhosts');
      startTicking(srv);
      return;
    }
    log(srv.id, lines[i++]);
    r.timer = setTimeout(step, 180 + Math.random() * 380);
  };
  step();
  startMetrics(srv);
  return { ok: true, mode: 'simulated' };
}

function startMetrics(srv) {
  const r = rt(srv.id);
  if (r.metrics) clearInterval(r.metrics);
  r.metrics = setInterval(() => {
    const s = rt(srv.id);
    if (s.status !== 'running' && s.status !== 'starting') return;
    const load = s.players.length;
    s.tps = Math.max(14, Math.min(20, 20 - load * 0.12 - Math.random() * 0.4));
    s.cpu = Math.min(99, 8 + load * 4 + Math.random() * 12);
    s.ram = Math.min(srv.ram, Math.round(srv.ram * (0.28 + load * 0.03 + Math.random() * 0.08)));
    emit(srv.id, { type: 'metrics', tps: +s.tps.toFixed(2), cpu: Math.round(s.cpu), ram: s.ram, players: s.players });
  }, 3000);
}

// Simulated player traffic + world chatter.
function startTicking(srv) {
  const r = rt(srv.id);
  if (r.tick) clearInterval(r.tick);
  r.tick = setInterval(() => {
    const s = rt(srv.id);
    if (s.status !== 'running') return;
    const roll = Math.random();
    if (roll < 0.28 && s.players.length < Math.min(srv.slots, 12)) {
      const pool = BOT_NAMES.filter(n => !s.players.some(p => p.name === n));
      if (pool.length) addPlayer(srv.id, pool[Math.floor(Math.random() * pool.length)]);
    } else if (roll < 0.4 && s.players.length) {
      removePlayer(srv.id, s.players[Math.floor(Math.random() * s.players.length)].name);
    } else if (roll < 0.55 && s.players.length) {
      const p = s.players[Math.floor(Math.random() * s.players.length)];
      const chat = ['hey is the shop open?', 'anyone got diamonds', 'gg', 'how do i rank up?',
        'lag?', 'nice base', '/spawn pls', 'this server is fire', 'who blew up my house'];
      log(srv.id, `<${p.name}> ${chat[Math.floor(Math.random() * chat.length)]}`);
    } else if (roll < 0.6) {
      log(srv.id, `Saving chunks for level "${srv.levelName || 'world'}"/minecraft:overworld`);
    }
  }, 7000);
}

function addPlayer(id, name) {
  const r = rt(id);
  if (r.players.some(p => p.name === name)) return;
  r.players.push({ name, joinedAt: Date.now(), ip: `192.168.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`, ping: 20 + Math.floor(Math.random() * 90) });
  log(id, `${name} joined the game`);
  emit(id, { type: 'players', players: r.players });
}

function removePlayer(id, name) {
  const r = rt(id);
  const i = r.players.findIndex(p => p.name === name);
  if (i < 0) return;
  r.players.splice(i, 1);
  log(id, `${name} left the game`);
  emit(id, { type: 'players', players: r.players });
}

function stopped(id) {
  const r = rt(id);
  if (r.timer) clearTimeout(r.timer);
  if (r.tick) clearInterval(r.tick);
  if (r.metrics) clearInterval(r.metrics);
  r.timer = r.tick = r.metrics = null;
  r.proc = null;
  r.players = [];
  r.startedAt = null;
  r.tps = 20; r.cpu = 0; r.ram = 0;
  setStatus(id, 'offline');
  emit(id, { type: 'players', players: [] });
}

function stop(srv) {
  const r = rt(srv.id);
  if (r.status === 'offline') return { ok: false, error: 'Server is not running' };
  log(srv.id, 'Stopping the server', 'INFO', 'WxYzWhosts');
  if (r.proc) { try { r.proc.stdin.write('stop\n'); } catch {} setTimeout(() => r.proc?.kill('SIGTERM'), 4000); return { ok: true }; }
  setStatus(srv.id, 'stopping');
  setTimeout(() => { log(srv.id, 'Saving worlds'); log(srv.id, 'ThreadedAnvilChunkStorage: All chunks are saved'); stopped(srv.id); }, 1200);
  return { ok: true };
}

function restart(srv) {
  const r = rt(srv.id);
  if (r.status === 'offline') return start(srv);
  stop(srv);
  setTimeout(() => start(srv), 2200);
  return { ok: true };
}

function kill(srv) {
  const r = rt(srv.id);
  if (r.proc) r.proc.kill('SIGKILL');
  log(srv.id, 'Process killed by panel (SIGKILL)', 'WARN', 'WxYzWhosts');
  stopped(srv.id);
  return { ok: true };
}

// ---------------------------------------------------------------- console commands

function command(srv, raw, actor) {
  const r = rt(srv.id);
  if (r.status !== 'running') return { ok: false, error: 'Server must be running to send commands' };
  const text = raw.trim();
  if (!text) return { ok: false, error: 'Empty command' };
  log(srv.id, `${actor} issued server command: ${text.startsWith('/') ? text : '/' + text}`, 'INFO', 'WxYzWhosts');
  if (r.proc) { try { r.proc.stdin.write(text.replace(/^\//, '') + '\n'); } catch {} return { ok: true }; }

  const [cmd, ...args] = text.replace(/^\//, '').split(/\s+/);
  const reply = t => log(srv.id, t);
  switch (cmd.toLowerCase()) {
    case 'help': reply('--- Commands: help, list, say, kick, ban, op, deop, tp, give, time, weather, whitelist, gamemode, stop, save-all, tps, plugins ---'); break;
    case 'list': reply(`There are ${r.players.length} of a max of ${srv.slots} players online: ${r.players.map(p => p.name).join(', ')}`); break;
    case 'say': reply(`[Server] ${args.join(' ')}`); break;
    case 'tps': reply(`TPS from last 1m, 5m, 15m: ${r.tps.toFixed(2)}, ${(r.tps - 0.1).toFixed(2)}, ${(r.tps - 0.2).toFixed(2)}`); break;
    case 'plugins': case 'pl': reply(`Plugins (${(srv.addons || []).length}): ${(srv.addons || []).map(a => a.name).join(', ') || 'none'}`); break;
    case 'kick': { const n = args[0]; if (r.players.some(p => p.name === n)) { reply(`Kicked ${n}: ${args.slice(1).join(' ') || 'Kicked by an operator'}`); removePlayer(srv.id, n); } else reply(`No player was found`); break; }
    case 'ban': { const n = args[0]; reply(`Banned ${n}: ${args.slice(1).join(' ') || 'Banned by an operator'}`); removePlayer(srv.id, n); break; }
    case 'op': reply(`Made ${args[0]} a server operator`); break;
    case 'deop': reply(`Made ${args[0]} no longer a server operator`); break;
    case 'give': reply(`Gave ${args[2] || 1} [${args[1] || 'stone'}] to ${args[0]}`); break;
    case 'tp': reply(`Teleported ${args[0]} to ${args.slice(1).join(' ')}`); break;
    case 'time': reply(`Set the time to ${args[1] || 'day'}`); break;
    case 'weather': reply(`Changing to ${args[0] || 'clear'}`); break;
    case 'gamemode': reply(`Set own game mode to ${args[0] || 'survival'} Mode`); break;
    case 'whitelist': reply(`Whitelist is now ${args[0] || 'on'}`); break;
    case 'save-all': reply('Saved the game'); break;
    case 'stop': stop(srv); break;
    default: reply(`Unknown or incomplete command, see below for error\n${cmd}<--[HERE]`);
  }
  return { ok: true };
}

function getLog(id) { return rt(id).log; }

function destroy(id) {
  const r = rt(id);
  if (r.proc) r.proc.kill('SIGKILL');
  if (r.timer) clearTimeout(r.timer);
  if (r.tick) clearInterval(r.tick);
  if (r.metrics) clearInterval(r.metrics);
  runtimes.delete(id);
  listeners.delete(id);
  const d = path.join(ROOT, id);
  if (fs.existsSync(d)) fs.rmSync(d, { recursive: true, force: true });
}

module.exports = {
  ROOT, JAVA, dirFor, start, stop, restart, kill, command, stateOf, getLog,
  subscribe, log, destroy, addPlayer, removePlayer, emit
};
