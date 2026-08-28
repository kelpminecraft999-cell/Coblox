// Server detail view: console, files, plugins/mods, players, store, access, settings.
import { api } from './api.js';
import { $, $$, esc, motd, bytes, ago, uptime, money, toast, modal, confirmDialog, statusBadge, copy, skin } from './ui.js';

const TABS = [
  ['console', '🖥️', 'Console'],
  ['files', '📁', 'Files'],
  ['addons', '🧩', 'Plugins & Mods'],
  ['players', '👥', 'Players'],
  ['store', '🛒', 'Marketplace'],
  ['access', '🤝', 'Access'],
  ['settings', '⚙️', 'Settings']
];

let ctx = null; // { srv, permissions, ws, tab, catalog }

export function teardown() {
  if (ctx?.ws) { try { ctx.ws.close(); } catch {} }
  if (ctx?.poll) clearInterval(ctx.poll);
  ctx = null;
}

export async function renderServer(root, id, tab, navigate) {
  teardown();
  root.innerHTML = `<div class="container page"><div class="loader"></div></div>`;
  let data;
  try { data = await api.get(`/api/servers/${id}`); }
  catch (e) { root.innerHTML = `<div class="container page"><div class="card err">${esc(e.message)}</div></div>`; return; }

  const catalog = await api.catalog();
  ctx = { srv: data.server, permissions: data.permissions, tab: tab || 'console', catalog, navigate, id };

  root.innerHTML = `
    <div class="container page">
      <a class="small muted" href="/dashboard" data-link>← All servers</a>
      <div class="srv-head" style="margin-top:14px">
        <div>
          <div class="row" style="gap:10px">
            <h1>${esc(ctx.srv.name)}</h1>
            <span id="srv-status">${statusBadge(ctx.srv.status)}</span>
            ${ctx.srv.role !== 'owner' ? `<span class="badge purple">shared · ${esc(ctx.srv.role)}</span>` : ''}
          </div>
          <div class="row wrap" style="margin-top:10px">
            <span class="badge gold">${esc(ctx.catalog.software.find(s => s.id === ctx.srv.software)?.name || ctx.srv.software)} ${esc(ctx.srv.version)}</span>
            ${ctx.srv.cracked ? '<span class="badge green">Cracked allowed</span>' : '<span class="badge blue">Premium only</span>'}
            ${ctx.srv.alwaysOn ? '<span class="badge green">24/7 keep-alive</span>' : '<span class="badge">Manual</span>'}
            <span class="badge">${esc(ctx.srv.region)}</span>
          </div>
        </div>
        <div class="stack" style="gap:10px;align-items:flex-end">
          <div class="addr" style="min-width:260px" id="addr-box">
            <span class="mono">${esc(ctx.srv.address)}</span>
            <button class="btn sm ghost" id="copy-addr">Copy</button>
          </div>
          <div class="power" id="power"></div>
        </div>
      </div>

      <div class="metrics" id="metrics"></div>
      <div class="tabs" id="tabs">
        ${TABS.map(([k, i, l]) => `<button data-tab="${k}" class="${k === ctx.tab ? 'active' : ''}">${i} ${l}</button>`).join('')}
      </div>
      <div id="tabview"></div>
    </div>`;

  $('#copy-addr').addEventListener('click', () => copy(ctx.srv.address));
  $('#tabs').addEventListener('click', e => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    navigate(`/server/${id}/${b.dataset.tab}`);
  });

  drawPower();
  drawMetrics(ctx.srv);
  connectSocket();
  await drawTab();
}

/* ------------------------------------------------------------------ header */

function drawPower() {
  const running = ctx.srv.status === 'running' || ctx.srv.status === 'starting';
  const can = ctx.permissions.power;
  $('#power').innerHTML = `
    <button class="btn green sm" data-power="start" ${running || !can ? 'disabled' : ''}>▶ Start</button>
    <button class="btn sm" data-power="restart" ${!running || !can ? 'disabled' : ''}>⟳ Restart</button>
    <button class="btn red sm" data-power="stop" ${!running || !can ? 'disabled' : ''}>■ Stop</button>
    <button class="btn sm ghost" data-power="kill" ${!running || !can ? 'disabled' : ''}>✖ Kill</button>`;
  $$('#power [data-power]').forEach(b => b.addEventListener('click', async () => {
    try {
      await api.post(`/api/servers/${ctx.id}/power`, { action: b.dataset.power });
      toast(`${b.dataset.power} sent`, 'good');
    } catch (e) { toast(e.message, 'bad'); }
  }));
}

function drawMetrics(s) {
  $('#metrics').innerHTML = `
    <div class="metric"><div class="k">Players</div><div class="v" id="m-players">${s.players?.length || 0} / ${s.slots}</div></div>
    <div class="metric"><div class="k">TPS</div><div class="v" id="m-tps">${s.status === 'running' ? (s.tps || 20).toFixed(2) : '—'}</div></div>
    <div class="metric"><div class="k">Memory</div><div class="v" id="m-ram">${s.ram ? bytes((s.ramUsed ?? 0) * 1024 * 1024) : '0 MB'} / ${s.ram} MB</div></div>
    <div class="metric"><div class="k">CPU</div><div class="v" id="m-cpu">${Math.round(s.cpu || 0)}%</div></div>
    <div class="metric"><div class="k">Uptime</div><div class="v" id="m-up">${uptime(s.uptime)}</div></div>`;
}

/* ------------------------------------------------------------ live socket */

function connectSocket() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = new WebSocket(`${proto}://${location.host}/ws?server=${ctx.id}`);
  ctx.ws = ws;
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.type === 'hello') { m.lines.forEach(pushLine); applyState(m.state); }
    if (m.type === 'console') pushLine(m.line);
    if (m.type === 'status') { ctx.srv.status = m.status; $('#srv-status').innerHTML = statusBadge(m.status); drawPower(); if (m.status === 'offline') resetMetrics(); }
    if (m.type === 'metrics') applyMetrics(m);
    if (m.type === 'players') {
      ctx.srv.players = m.players;
      const el = $('#m-players'); if (el) el.textContent = `${m.players.length} / ${ctx.srv.slots}`;
      if (ctx.tab === 'players') drawTab();
    }
  };
  ws.onclose = () => { if (ctx) setTimeout(() => { if (ctx && !ctx.ws?.OPEN) connectSocket(); }, 3000); };

  ctx.poll = setInterval(() => {
    const el = $('#m-up');
    if (el && ctx.srv.startedAt) el.textContent = uptime(Date.now() - ctx.srv.startedAt);
  }, 1000);
}

function applyState(st) {
  Object.assign(ctx.srv, st);
  $('#srv-status').innerHTML = statusBadge(st.status);
  drawPower();
  applyMetrics({ tps: st.tps, cpu: st.cpu, ram: st.ram, players: st.players });
}

function applyMetrics(m) {
  const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
  const on = ctx.srv.status === 'running';
  set('#m-tps', on ? Number(m.tps || 20).toFixed(2) : '—');
  set('#m-cpu', `${Math.round(m.cpu || 0)}%`);
  set('#m-ram', `${m.ram || 0} / ${ctx.srv.ram} MB`);
  if (m.players) set('#m-players', `${m.players.length} / ${ctx.srv.slots}`);
}

function resetMetrics() {
  ctx.srv.startedAt = null;
  applyMetrics({ tps: 0, cpu: 0, ram: 0, players: [] });
  const el = $('#m-up'); if (el) el.textContent = '—';
}

function lineClass(l) {
  if (/WxYzWhosts/.test(l.text)) return 'brand';
  if (l.level === 'WARN') return 'warn';
  if (l.level === 'ERROR') return 'error';
  if (/^<.+>/.test(l.raw)) return 'chat';
  if (/(joined|left) the game/.test(l.raw)) return 'join';
  return '';
}

function pushLine(l) {
  const box = $('#console');
  if (!box) return;
  const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
  const div = document.createElement('div');
  div.className = `l ${lineClass(l)}`;
  div.textContent = l.text;
  box.appendChild(div);
  while (box.children.length > 1200) box.removeChild(box.firstChild);
  if (stick) box.scrollTop = box.scrollHeight;
}

/* -------------------------------------------------------------- tab router */

async function drawTab() {
  const view = $('#tabview');
  if (!view) return;
  const fn = { console: tabConsole, files: tabFiles, addons: tabAddons, players: tabPlayers, store: tabStore, access: tabAccess, settings: tabSettings }[ctx.tab] || tabConsole;
  await fn(view);
}

/* ------------------------------------------------------------------ console */

async function tabConsole(view) {
  view.innerHTML = `
    <div class="card">
      <div class="spread" style="margin-bottom:12px">
        <div class="sec-title" style="margin:0"><span class="ico">🖥️</span> Live console</div>
        <div class="row">
          <button class="btn sm ghost" id="c-clear">Clear view</button>
          <button class="btn sm ghost" id="c-dl">Download log</button>
        </div>
      </div>
      <div class="console" id="console"></div>
      <div class="cmdbar">
        <input id="cmd" placeholder="${ctx.permissions.console ? 'Type a command (help, list, say hi, op Steve, tps) and press Enter' : 'Your role cannot send commands'}" ${ctx.permissions.console ? '' : 'disabled'} autocomplete="off" />
        <button class="btn primary" id="cmd-send" ${ctx.permissions.console ? '' : 'disabled'}>Send</button>
      </div>
      <div class="row wrap" style="margin-top:10px">
        ${['list', 'tps', 'plugins', 'say Hello from WxYzWhosts', 'save-all'].map(c => `<button class="chip" data-quick="${esc(c)}">${esc(c)}</button>`).join('')}
      </div>
    </div>`;

  const { lines } = await api.get(`/api/servers/${ctx.id}/console`);
  lines.slice(-500).forEach(pushLine);
  const box = $('#console'); box.scrollTop = box.scrollHeight;

  const send = () => {
    const input = $('#cmd');
    const v = input.value.trim();
    if (!v) return;
    if (ctx.ws?.readyState === 1) ctx.ws.send(JSON.stringify({ type: 'command', command: v }));
    else api.post(`/api/servers/${ctx.id}/command`, { command: v }).catch(e => toast(e.message, 'bad'));
    input.value = '';
  };
  $('#cmd-send').addEventListener('click', send);
  $('#cmd').addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
  $('#c-clear').addEventListener('click', () => { $('#console').innerHTML = ''; });
  $('#c-dl').addEventListener('click', () => {
    const text = [...$('#console').children].map(c => c.textContent).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = `${ctx.srv.slug}-console.log`; a.click();
  });
  $$('[data-quick]').forEach(b => b.addEventListener('click', () => { $('#cmd').value = b.dataset.quick; send(); }));
}

/* -------------------------------------------------------------------- files */

async function tabFiles(view, dir = '/') {
  if (!ctx.permissions.files) return view.innerHTML = `<div class="card err">Your role cannot access files.</div>`;
  let data;
  try { data = await api.get(`/api/servers/${ctx.id}/files?path=${encodeURIComponent(dir)}`); }
  catch (e) { return view.innerHTML = `<div class="card err">${esc(e.message)}</div>`; }

  const parts = data.path.split('/').filter(Boolean);
  view.innerHTML = `
    <div class="card">
      <div class="spread" style="margin-bottom:14px">
        <div class="sec-title" style="margin:0"><span class="ico">📁</span> File manager</div>
        <div class="row">
          <button class="btn sm" id="f-newfile">＋ File</button>
          <button class="btn sm" id="f-newdir">＋ Folder</button>
          <label class="btn sm primary" style="cursor:pointer">⬆ Upload<input type="file" id="f-up" multiple hidden></label>
        </div>
      </div>
      <div class="crumbs">
        <a data-go="/">📦 ${esc(ctx.srv.slug)}</a>
        ${parts.map((p, i) => `<span class="dim">/</span><a data-go="/${parts.slice(0, i + 1).join('/')}">${esc(p)}</a>`).join('')}
      </div>
      <div class="filelist">
        <div class="fr head"><div>Name</div><div class="sz">Size</div><div class="md">Modified</div><div style="text-align:right">Actions</div></div>
        ${dir !== '/' ? `<div class="fr"><div class="nm" data-go="${esc(dir.split('/').slice(0, -1).join('/') || '/')}">↩ <span class="muted">..</span></div><div class="sz"></div><div class="md"></div><div></div></div>` : ''}
        ${data.entries.map(e => {
          const full = (data.path === '/' ? '' : data.path) + '/' + e.name;
          return `<div class="fr">
            <div class="nm" ${e.dir ? `data-go="${esc(full)}"` : (e.editable ? `data-edit="${esc(full)}"` : '')}>
              ${e.dir ? '📂' : icoFor(e.name)} <span>${esc(e.name)}</span>
            </div>
            <div class="sz muted tiny">${e.dir ? '—' : bytes(e.size)}</div>
            <div class="md muted tiny">${ago(e.modified)}</div>
            <div class="acts">
              ${e.editable ? `<button class="btn sm ghost" data-edit="${esc(full)}">Edit</button>` : ''}
              ${!e.dir ? `<a class="btn sm ghost" href="/api/servers/${ctx.id}/files/download?path=${encodeURIComponent(full)}">↓</a>` : ''}
              <button class="btn sm ghost" data-ren="${esc(full)}">✎</button>
              <button class="btn sm ghost" data-del="${esc(full)}">🗑</button>
            </div>
          </div>`;
        }).join('') || `<div class="fr"><div class="muted">Empty folder</div></div>`}
      </div>
      <p class="tiny dim" style="margin-top:12px">Tip: edit <span class="mono">server.properties</span> to tune the world, or drop plugin jars straight into <span class="mono">/plugins</span>.</p>
    </div>`;

  const go = p => tabFiles(view, p);
  view.addEventListener('click', async e => {
    const goEl = e.target.closest('[data-go]');
    if (goEl) return go(goEl.dataset.go);
    const ed = e.target.closest('[data-edit]');
    if (ed) return openEditor(view, ed.dataset.edit, dir);
    const del = e.target.closest('[data-del]');
    if (del) {
      if (!await confirmDialog('Delete file', `Delete ${del.dataset.del}? This cannot be undone.`)) return;
      try { await api.del(`/api/servers/${ctx.id}/files?path=${encodeURIComponent(del.dataset.del)}`); toast('Deleted', 'good'); go(dir); }
      catch (err) { toast(err.message, 'bad'); }
    }
    const ren = e.target.closest('[data-ren]');
    if (ren) {
      const from = ren.dataset.ren;
      const name = prompt('New name', from.split('/').pop());
      if (!name) return;
      const to = from.split('/').slice(0, -1).concat(name).join('/');
      try { await api.post(`/api/servers/${ctx.id}/files/rename`, { from, to }); go(dir); } catch (err) { toast(err.message, 'bad'); }
    }
  });

  const mk = async isDir => {
    const name = prompt(isDir ? 'Folder name' : 'File name');
    if (!name) return;
    try { await api.post(`/api/servers/${ctx.id}/files/new`, { path: dir, name, dir: isDir }); go(dir); }
    catch (e) { toast(e.message, 'bad'); }
  };
  $('#f-newfile').addEventListener('click', () => mk(false));
  $('#f-newdir').addEventListener('click', () => mk(true));
  $('#f-up').addEventListener('change', async ev => {
    const fd = new FormData();
    fd.append('path', dir);
    [...ev.target.files].forEach(f => fd.append('files', f));
    try { const r = await api.form(`/api/servers/${ctx.id}/files/upload`, fd); toast(`Uploaded ${r.count} file(s)`, 'good'); go(dir); }
    catch (e) { toast(e.message, 'bad'); }
  });
}

function icoFor(name) {
  if (/\.jar$/i.test(name)) return '☕';
  if (/\.(yml|yaml|toml|cfg|conf|ini|properties)$/i.test(name)) return '⚙️';
  if (/\.json$/i.test(name)) return '🧾';
  if (/\.log|\.txt$/i.test(name)) return '📄';
  if (/\.(zip|gz|tar)$/i.test(name)) return '🗜️';
  return '📄';
}

async function openEditor(view, filePath, backTo) {
  let content = '';
  try { ({ content } = await api.get(`/api/servers/${ctx.id}/files/content?path=${encodeURIComponent(filePath)}`)); }
  catch (e) { return toast(e.message, 'bad'); }
  view.innerHTML = `
    <div class="card">
      <div class="spread" style="margin-bottom:12px">
        <div class="sec-title" style="margin:0"><span class="ico">✎</span> <span class="mono small">${esc(filePath)}</span></div>
        <div class="row">
          <button class="btn sm ghost" id="e-back">← Back</button>
          <button class="btn sm primary" id="e-save">💾 Save</button>
        </div>
      </div>
      <textarea class="editor" id="e-body" spellcheck="false"></textarea>
    </div>`;
  $('#e-body').value = content;
  $('#e-back').addEventListener('click', () => tabFiles(view, backTo));
  $('#e-save').addEventListener('click', async () => {
    try {
      await api.put(`/api/servers/${ctx.id}/files/content`, { path: filePath, content: $('#e-body').value });
      toast('Saved — restart the server to apply', 'good');
    } catch (e) { toast(e.message, 'bad'); }
  });
}

/* ------------------------------------------------------------ plugins/mods */

async function tabAddons(view, filter = 'all') {
  const sw = ctx.catalog.software.find(s => s.id === ctx.srv.software);
  const installed = ctx.srv.addons || [];
  const accepts = sw.kind === 'both' ? ['plugins', 'mods'] : (sw.kind === 'none' ? [] : [sw.kind]);
  const list = ctx.catalog.addons.filter(a => accepts.includes(a.for));
  const cats = ['all', ...new Set(list.map(a => a.cat))];
  const shown = filter === 'all' ? list : list.filter(a => a.cat === filter);

  view.innerHTML = `
    ${sw.kind === 'none' ? `<div class="card" style="margin-bottom:16px"><b>${esc(sw.name)}</b> is the pure Mojang server — it cannot load plugins or mods. Switch the software in Settings to Paper (plugins) or Fabric (mods).</div>` : ''}
    <div class="card" style="margin-bottom:16px">
      <div class="sec-title"><span class="ico">✅</span> Installed (${installed.length})</div>
      ${installed.length ? `<div class="addon-grid">${installed.map(a => `
        <div class="card tight addon">
          <div class="top"><b>${esc(a.name)}</b><span class="badge ${a.kind === 'mods' ? 'purple' : 'gold'}">${a.kind === 'mods' ? 'mod' : 'plugin'}</span></div>
          <div class="tiny dim">v${esc(a.version)} · added ${ago(a.installedAt)} by ${esc(a.by || 'owner')}</div>
          <div class="row" style="margin-top:auto">
            <button class="btn sm ghost" data-cfg="${esc(a.name)}">Config</button>
            ${ctx.permissions.addons ? `<button class="btn sm red" data-rm="${esc(a.id)}">Remove</button>` : ''}
          </div>
        </div>`).join('')}</div>` : `<p class="muted small">Nothing installed yet — grab something from the catalog below.</p>`}
    </div>
    <div class="card">
      <div class="spread" style="margin-bottom:14px">
        <div class="sec-title" style="margin:0"><span class="ico">🧩</span> Catalog · ${accepts.join(' + ') || 'unavailable'}</div>
        <input id="a-search" placeholder="Search…" style="max-width:220px" />
      </div>
      <div class="filterbar">${cats.map(c => `<button class="chip ${c === filter ? 'active' : ''}" data-cat="${esc(c)}">${esc(c === 'all' ? 'All' : c)}</button>`).join('')}</div>
      <div class="addon-grid" id="a-grid">${shown.map(a => addonCard(a, installed)).join('')}</div>
    </div>`;

  $$('[data-cat]').forEach(b => b.addEventListener('click', () => tabAddons(view, b.dataset.cat)));
  $('#a-search')?.addEventListener('input', e => {
    const q = e.target.value.toLowerCase();
    $('#a-grid').innerHTML = shown.filter(a => (a.name + a.desc + a.cat).toLowerCase().includes(q)).map(a => addonCard(a, installed)).join('');
  });
  view.addEventListener('click', async e => {
    const inst = e.target.closest('[data-install]');
    if (inst) {
      inst.disabled = true; inst.textContent = 'Installing…';
      try {
        const r = await api.post(`/api/servers/${ctx.id}/addons`, { addonId: inst.dataset.install });
        ctx.srv.addons = r.server.addons;
        toast('Installed — restart to load', 'good');
        tabAddons(view, filter);
      } catch (err) { toast(err.message, 'bad'); inst.disabled = false; inst.textContent = 'Install'; }
    }
    const rm = e.target.closest('[data-rm]');
    if (rm) {
      try { const r = await api.del(`/api/servers/${ctx.id}/addons/${rm.dataset.rm}`); ctx.srv.addons = r.server.addons; toast('Removed', 'good'); tabAddons(view, filter); }
      catch (err) { toast(err.message, 'bad'); }
    }
    const cfg = e.target.closest('[data-cfg]');
    if (cfg) {
      const folder = (installed.find(a => a.name === cfg.dataset.cfg)?.kind === 'mods') ? 'mods' : 'plugins';
      ctx.tab = 'files';
      $$('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === 'files'));
      tabFiles($('#tabview'), `/${folder}/${cfg.dataset.cfg.replace(/[^\w]/g, '')}`);
    }
  });
}

function addonCard(a, installed) {
  const has = installed.some(i => i.id === a.id);
  return `<div class="card tight addon hover">
    <div class="top">
      <div><b>${esc(a.name)}</b><div class="tiny dim">${esc(a.author)} · ${esc(a.downloads)} downloads</div></div>
      <span class="badge ${a.for === 'mods' ? 'purple' : 'gold'}">${esc(a.cat)}</span>
    </div>
    <p>${esc(a.desc)}</p>
    ${a.cracked ? '<span class="badge green" style="align-self:flex-start">cracked friendly</span>' : ''}
    <button class="btn sm ${has ? 'ghost' : 'primary'}" ${has || !ctx.permissions.addons ? 'disabled' : ''} data-install="${esc(a.id)}">${has ? 'Installed' : 'Install'}</button>
  </div>`;
}

/* ------------------------------------------------------------------ players */

async function tabPlayers(view) {
  const { players, slots } = await api.get(`/api/servers/${ctx.id}/players`);
  view.innerHTML = `
    <div class="card">
      <div class="spread" style="margin-bottom:14px">
        <div class="sec-title" style="margin:0"><span class="ico">👥</span> Online players — ${players.length} / ${slots}</div>
        <button class="btn sm ghost" id="p-refresh">↻ Refresh</button>
      </div>
      <div class="bar" style="margin-bottom:16px"><span style="width:${Math.min(100, players.length / slots * 100)}%"></span></div>
      ${players.length ? `<div style="overflow-x:auto"><table class="ptable">
        <thead><tr><th>Player</th><th>Rank</th><th>Ping</th><th>Playing for</th><th>Spent</th><th style="text-align:right">Moderate</th></tr></thead>
        <tbody>${players.map(p => `<tr>
          <td><div class="row" style="gap:10px"><img class="head-img" src="${skin(p.name)}" alt=""><b>${esc(p.name)}</b></div></td>
          <td>${p.rank ? `<span class="badge gold">${esc(p.rank)}</span>` : '<span class="dim tiny">default</span>'}</td>
          <td class="mono tiny">${p.ping} ms</td>
          <td class="muted tiny">${uptime(Date.now() - p.joinedAt)}</td>
          <td class="tiny">${p.spent ? money(p.spent) : '—'}</td>
          <td class="acts" style="text-align:right">
            <button class="btn sm ghost" data-act="op" data-p="${esc(p.name)}">OP</button>
            <button class="btn sm ghost" data-act="kick" data-p="${esc(p.name)}">Kick</button>
            <button class="btn sm red" data-act="ban" data-p="${esc(p.name)}">Ban</button>
          </td></tr>`).join('')}</tbody></table></div>`
      : `<div class="empty"><div class="big">🌙</div><b>Nobody online right now</b><p class="muted small" style="margin-top:6px">${ctx.srv.status === 'running' ? 'Share ' + esc(ctx.srv.address) + ' with your friends.' : 'Start the server so players can join.'}</p></div>`}
    </div>`;
  $('#p-refresh').addEventListener('click', () => tabPlayers(view));
  view.addEventListener('click', async e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    try { await api.post(`/api/servers/${ctx.id}/players/${b.dataset.p}/${b.dataset.act}`); toast(`${b.dataset.act} ${b.dataset.p}`, 'good'); setTimeout(() => tabPlayers(view), 400); }
    catch (err) { toast(err.message, 'bad'); }
  });
}

/* -------------------------------------------------------------- marketplace */

async function tabStore(view) {
  const { products, orders, revenue, storeUrl } = await api.get(`/api/servers/${ctx.id}/products`);
  view.innerHTML = `
    <div class="rev">
      <div class="metric"><div class="k">Revenue</div><div class="v">${money(revenue)}</div></div>
      <div class="metric"><div class="k">Products</div><div class="v">${products.length}</div></div>
      <div class="metric"><div class="k">Orders</div><div class="v">${orders.length}</div></div>
      <div class="metric"><div class="k">Store page</div><div class="v"><a class="btn sm primary" href="${storeUrl}" data-link>Open ↗</a></div></div>
    </div>
    <div class="card" style="margin-bottom:16px">
      <div class="spread" style="margin-bottom:14px">
        <div class="sec-title" style="margin:0"><span class="ico">🛒</span> Ranks, keys & perks you sell</div>
        ${ctx.permissions.market ? `<button class="btn primary sm" id="p-new">＋ New product</button>` : ''}
      </div>
      ${products.length ? `<div class="prod-grid">${products.map(p => `
        <div class="card tight prod">
          <div class="glow" style="background:${esc(p.color)}"></div>
          <div class="spread"><b style="color:${esc(p.color)}">${esc(p.name)}</b><span class="badge">${esc(p.type)}</span></div>
          <div class="price">${money(p.price, p.currency)}</div>
          <p class="small muted">${esc(p.description || '')}</p>
          <ul>${(p.perks || []).slice(0, 5).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
          <div class="row tiny dim">${p.active ? '<span class="badge green">live</span>' : '<span class="badge red">hidden</span>'}${p.stock != null ? `<span class="badge">${p.stock} left</span>` : ''}</div>
          ${ctx.permissions.market ? `<div class="row" style="margin-top:auto">
            <button class="btn sm ghost" data-edit-p="${p.id}">Edit</button>
            <button class="btn sm ghost" data-toggle-p="${p.id}">${p.active ? 'Hide' : 'Publish'}</button>
            <button class="btn sm red" data-del-p="${p.id}">Delete</button></div>` : ''}
        </div>`).join('')}</div>`
      : `<div class="empty"><div class="big">💎</div><b>No products yet</b><p class="muted small" style="margin-top:6px">Create a VIP rank, a crate key or a cosmetic bundle and share your store link.</p></div>`}
    </div>
    <div class="card">
      <div class="sec-title"><span class="ico">🧾</span> Recent orders</div>
      ${orders.length ? `<table class="ptable"><thead><tr><th>Player</th><th>Item</th><th>Price</th><th>When</th><th>Status</th></tr></thead><tbody>
        ${orders.slice(0, 25).map(o => `<tr><td><b>${esc(o.player)}</b></td><td>${esc(o.productName)}</td><td>${money(o.price, o.currency)}</td><td class="muted tiny">${ago(o.createdAt)}</td><td><span class="badge green">${esc(o.status)}</span></td></tr>`).join('')}
      </tbody></table>` : `<p class="muted small">No purchases yet. Share <span class="mono">${location.origin}${storeUrl}</span> with your players.</p>`}
    </div>`;

  $('#p-new')?.addEventListener('click', () => productModal(null, () => tabStore(view)));
  view.addEventListener('click', async e => {
    const ed = e.target.closest('[data-edit-p]');
    if (ed) return productModal(products.find(p => p.id === ed.dataset.editP), () => tabStore(view));
    const tg = e.target.closest('[data-toggle-p]');
    if (tg) {
      const p = products.find(x => x.id === tg.dataset.toggleP);
      await api.patch(`/api/servers/${ctx.id}/products/${p.id}`, { active: !p.active });
      tabStore(view);
    }
    const dl = e.target.closest('[data-del-p]');
    if (dl) {
      if (!await confirmDialog('Delete product', 'Remove this product from your store?')) return;
      await api.del(`/api/servers/${ctx.id}/products/${dl.dataset.delP}`);
      tabStore(view);
    }
  });
}

function productModal(p, done) {
  const close = modal(`
    <div class="spread" style="margin-bottom:18px"><h3>${p ? 'Edit product' : 'New product'}</h3><button class="x" data-close>×</button></div>
    <div class="stack">
      <div class="grid" style="grid-template-columns:2fr 1fr">
        <div class="field"><label>Name</label><input id="pf-name" value="${esc(p?.name || '')}" placeholder="VIP Rank"/></div>
        <div class="field"><label>Type</label><select id="pf-type">${['rank', 'key', 'kit', 'cosmetic', 'currency', 'unban'].map(t => `<option ${p?.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      </div>
      <div class="grid" style="grid-template-columns:1fr 1fr 1fr">
        <div class="field"><label>Price</label><input type="number" step="0.01" id="pf-price" value="${p?.price ?? 4.99}"/></div>
        <div class="field"><label>Currency</label><select id="pf-cur">${['USD', 'EUR', 'GBP'].map(c => `<option ${p?.currency === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
        <div class="field"><label>Stock (blank = ∞)</label><input id="pf-stock" value="${p?.stock ?? ''}"/></div>
      </div>
      <div class="field"><label>Description</label><input id="pf-desc" value="${esc(p?.description || '')}" placeholder="Fly in lobby, /nick, coloured chat"/></div>
      <div class="field"><label>Perks (one per line)</label><textarea id="pf-perks" placeholder="Coloured chat&#10;/fly in spawn&#10;2 extra homes">${esc((p?.perks || []).join('\n'))}</textarea></div>
      <div class="field"><label>Commands run on purchase (%player%)</label><textarea id="pf-cmds" placeholder="lp user %player% parent set vip&#10;give %player% diamond 5">${esc((p?.commands || []).join('\n'))}</textarea></div>
      <div class="row">
        <div class="field grow"><label>Accent colour</label><input id="pf-color" value="${esc(p?.color || '#f7c948')}"/></div>
        <label class="switch" style="margin-top:20px"><input type="checkbox" id="pf-active" ${p?.active !== false ? 'checked' : ''}><span class="track"></span> Live in store</label>
      </div>
      <div class="row" style="justify-content:flex-end;margin-top:6px">
        <button class="btn ghost" data-close>Cancel</button>
        <button class="btn primary" id="pf-save">${p ? 'Save changes' : 'Create product'}</button>
      </div>
    </div>`, el => {
    $('#pf-save', el).addEventListener('click', async () => {
      const body = {
        name: $('#pf-name').value, type: $('#pf-type').value,
        price: Number($('#pf-price').value), currency: $('#pf-cur').value,
        stock: $('#pf-stock').value === '' ? null : Number($('#pf-stock').value),
        description: $('#pf-desc').value,
        perks: $('#pf-perks').value.split('\n').filter(Boolean),
        commands: $('#pf-cmds').value.split('\n').filter(Boolean),
        color: $('#pf-color').value, active: $('#pf-active').checked
      };
      try {
        if (p) await api.patch(`/api/servers/${ctx.id}/products/${p.id}`, body);
        else await api.post(`/api/servers/${ctx.id}/products`, body);
        toast('Store updated', 'good'); close(); done();
      } catch (e) { toast(e.message, 'bad'); }
    });
  });
}

/* ------------------------------------------------------------------- access */

async function tabAccess(view) {
  const { shares } = await api.get(`/api/servers/${ctx.id}/shares`);
  const ROLE_HELP = {
    assistant: 'Trusted co-admin: console, power, files, plugins and settings.',
    friend: 'Can play admin: console, power and files — no plugin or setting changes.',
    viewer: 'Read-only: sees status and players, cannot touch anything.'
  };
  view.innerHTML = `
    <div class="card" style="margin-bottom:16px">
      <div class="sec-title"><span class="ico">🤝</span> Share this server</div>
      <p class="muted small" style="margin-bottom:16px">Invite a friend or an assistant by their ${esc('WxYzWhosts')} username. They will see the server on their own dashboard.</p>
      ${ctx.permissions.share ? `<div class="row wrap" style="align-items:flex-end">
        <div class="field grow" style="min-width:200px"><label>Username or email</label><input id="s-user" placeholder="Steve" /></div>
        <div class="field" style="min-width:170px"><label>Role</label><select id="s-role">
          <option value="assistant">Assistant — co-admin</option>
          <option value="friend" selected>Friend — helper</option>
          <option value="viewer">Viewer — read only</option>
        </select></div>
        <div class="field grow" style="min-width:180px"><label>Note (optional)</label><input id="s-note" placeholder="Builds the spawn" /></div>
        <button class="btn primary" id="s-add">Send access</button>
      </div>
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr));margin-top:16px">
        ${Object.entries(ROLE_HELP).map(([r, t]) => `<div class="card tight"><b class="small">${r}</b><p class="tiny muted" style="margin-top:6px;line-height:1.5">${t}</p></div>`).join('')}
      </div>` : `<div class="err">Only the owner can manage access.</div>`}
    </div>
    <div class="card">
      <div class="sec-title"><span class="ico">👤</span> People with access (${shares.length + 1})</div>
      <table class="ptable"><tbody>
        <tr><td><div class="row"><img class="head-img" src="${skin(ctx.srv.ownerName)}"><b>${esc(ctx.srv.ownerName)}</b></div></td>
            <td><span class="badge gold">owner</span></td><td class="tiny muted">Full control</td><td></td></tr>
        ${shares.map(s => `<tr>
          <td><div class="row"><img class="head-img" src="${esc(s.avatar || skin(s.username))}"><div><b>${esc(s.username)}</b><div class="tiny dim">${esc(s.note || 'invited ' + ago(s.createdAt))}</div></div></div></td>
          <td>${ctx.permissions.share ? `<select data-role="${s.id}" style="padding:6px 10px;font-size:.8rem">
              ${['assistant', 'friend', 'viewer'].map(r => `<option ${s.role === r ? 'selected' : ''}>${r}</option>`).join('')}
            </select>` : `<span class="badge purple">${esc(s.role)}</span>`}</td>
          <td class="tiny muted">by ${esc(s.invitedBy || 'owner')}</td>
          <td style="text-align:right">${ctx.permissions.share ? `<button class="btn sm red" data-revoke="${s.id}">Revoke</button>` : ''}</td>
        </tr>`).join('')}
      </tbody></table>
    </div>`;

  $('#s-add')?.addEventListener('click', async () => {
    try {
      await api.post(`/api/servers/${ctx.id}/shares`, { username: $('#s-user').value, role: $('#s-role').value, note: $('#s-note').value });
      toast('Access shared', 'good'); tabAccess(view);
    } catch (e) { toast(e.message, 'bad'); }
  });
  $$('[data-revoke]').forEach(b => b.addEventListener('click', async () => {
    await api.del(`/api/servers/${ctx.id}/shares/${b.dataset.revoke}`); toast('Access revoked', 'good'); tabAccess(view);
  }));
  $$('[data-role]').forEach(sel => sel.addEventListener('change', async () => {
    await api.patch(`/api/servers/${ctx.id}/shares/${sel.dataset.role}`, { role: sel.value }); toast('Role updated', 'good');
  }));
}

/* ----------------------------------------------------------------- settings */

async function tabSettings(view) {
  const s = ctx.srv;
  const sw = ctx.catalog.software.find(x => x.id === s.software);
  const can = ctx.permissions.settings;
  view.innerHTML = `
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr))">
      <div class="card">
        <div class="sec-title"><span class="ico">⚙️</span> Server settings</div>
        <div class="stack">
          <div class="field"><label>Display name</label><input id="st-name" value="${esc(s.name)}" ${can ? '' : 'disabled'}/></div>
          <div class="field"><label>MOTD (§ colour codes work)</label><input id="st-motd" value="${esc(s.motd)}" ${can ? '' : 'disabled'}/>
            <div class="tiny mono" style="background:#05080f;padding:8px 10px;border-radius:8px" id="st-preview">${motd(s.motd)}</div></div>
          <div class="grid" style="grid-template-columns:1fr 1fr">
            <div class="field"><label>Version</label><select id="st-ver" ${can ? '' : 'disabled'}>${sw.versions.map(v => `<option ${v === s.version ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
            <div class="field"><label>World name</label><input id="st-level" value="${esc(s.levelName)}" ${can ? '' : 'disabled'}/></div>
          </div>
          <div class="grid" style="grid-template-columns:1fr 1fr">
            <div class="field"><label>Gamemode</label><select id="st-gm" ${can ? '' : 'disabled'}>${['survival', 'creative', 'adventure', 'spectator'].map(g => `<option ${g === s.gamemode ? 'selected' : ''}>${g}</option>`).join('')}</select></div>
            <div class="field"><label>Difficulty</label><select id="st-diff" ${can ? '' : 'disabled'}>${['peaceful', 'easy', 'normal', 'hard'].map(g => `<option ${g === s.difficulty ? 'selected' : ''}>${g}</option>`).join('')}</select></div>
          </div>
          <div class="grid" style="grid-template-columns:1fr 1fr">
            <div class="field"><label>Player slots</label><input type="number" id="st-slots" value="${s.slots}" ${can ? '' : 'disabled'}/></div>
            <div class="field"><label>RAM (MB)</label><input type="number" step="512" id="st-ram" value="${s.ram}" ${can ? '' : 'disabled'}/></div>
          </div>
          <label class="switch"><input type="checkbox" id="st-cracked" ${s.cracked ? 'checked' : ''} ${can && sw.supportsCracked ? '' : 'disabled'}><span class="track"></span>
            <span>Cracked / offline mode <span class="dim tiny">(non-premium clients can join)</span></span></label>
          <label class="switch"><input type="checkbox" id="st-always" ${s.alwaysOn ? 'checked' : ''} ${can ? '' : 'disabled'}><span class="track"></span>
            <span>24/7 keep-alive <span class="dim tiny">(auto restarts if it ever goes down)</span></span></label>
          <label class="switch"><input type="checkbox" id="st-store" ${s.storeEnabled ? 'checked' : ''} ${can ? '' : 'disabled'}><span class="track"></span>
            <span>Public store page</span></label>
          <button class="btn primary" id="st-save" ${can ? '' : 'disabled'}>Save settings</button>
        </div>
      </div>
      <div class="stack">
        <div class="card">
          <div class="sec-title"><span class="ico">🔌</span> Connection</div>
          <div class="stack">
            <div class="addr"><span class="mono">${esc(s.address)}</span><button class="btn sm ghost" id="st-copy">Copy</button></div>
            <div class="row wrap tiny muted"><span class="badge">Port ${s.port}</span><span class="badge">${esc(s.region)}</span><span class="badge">${esc(sw.name)} ${esc(s.version)}</span></div>
            <p class="tiny dim">Java Edition → Multiplayer → Add server → paste the address above. Cracked launchers work while offline mode is on.</p>
          </div>
        </div>
        <div class="card">
          <div class="sec-title"><span class="ico">💾</span> Backups & maintenance</div>
          <div class="row wrap">
            <button class="btn sm" id="st-backup">Create backup</button>
            <button class="btn sm" id="st-props">Edit server.properties</button>
          </div>
        </div>
        ${ctx.permissions.delete ? `<div class="card" style="border-color:rgba(255,92,92,.35)">
          <div class="sec-title"><span class="ico">⚠️</span> Danger zone</div>
          <p class="muted small" style="margin-bottom:14px">Deleting removes the world, files, plugins, store products and every share. There is no undo.</p>
          <button class="btn red" id="st-del">Delete this server</button>
        </div>` : ''}
      </div>
    </div>`;

  $('#st-motd')?.addEventListener('input', e => { $('#st-preview').innerHTML = motd(e.target.value); });
  $('#st-copy').addEventListener('click', () => copy(s.address));
  $('#st-props').addEventListener('click', () => { ctx.tab = 'files'; $$('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === 'files')); openEditor($('#tabview'), '/server.properties', '/'); });
  $('#st-backup').addEventListener('click', async () => {
    const name = `backup-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '')}.txt`;
    try {
      await api.put(`/api/servers/${ctx.id}/files/content`, { path: `/backups/${name}`, content: `Backup of ${s.name} taken ${new Date().toUTCString()}\nWorld: ${s.levelName}\nAddons: ${(s.addons || []).map(a => a.name).join(', ')}\n` });
      toast('Backup created in /backups', 'good');
    } catch (e) { toast(e.message, 'bad'); }
  });
  $('#st-save')?.addEventListener('click', async () => {
    try {
      const r = await api.patch(`/api/servers/${ctx.id}`, {
        name: $('#st-name').value, motd: $('#st-motd').value, version: $('#st-ver').value,
        levelName: $('#st-level').value, gamemode: $('#st-gm').value, difficulty: $('#st-diff').value,
        slots: Number($('#st-slots').value), ram: Number($('#st-ram').value),
        cracked: $('#st-cracked').checked, alwaysOn: $('#st-always').checked, storeEnabled: $('#st-store').checked
      });
      ctx.srv = { ...ctx.srv, ...r.server };
      toast('Settings saved — restart to apply', 'good');
    } catch (e) { toast(e.message, 'bad'); }
  });
  $('#st-del')?.addEventListener('click', async () => {
    if (!await confirmDialog('Delete server', `Type-safe check: this permanently deletes "${s.name}" and all of its data.`)) return;
    await api.del(`/api/servers/${ctx.id}`);
    toast('Server deleted', 'good');
    ctx.navigate('/dashboard');
  });
}
