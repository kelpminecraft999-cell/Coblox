// Small DOM + formatting helpers shared by every view.

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Renders Minecraft §-colour codes (MOTDs) as HTML.
const MC_COLORS = { 0:'#000',1:'#00A',2:'#0A0',3:'#0AA',4:'#A00',5:'#A0A',6:'#FA0',7:'#AAA',8:'#555',9:'#55F',a:'#5F5',b:'#5FF',c:'#F55',d:'#F5F',e:'#FF5',f:'#FFF' };
export function motd(text) {
  let out = '', open = 0;
  const parts = String(text ?? '').split(/(§.)/);
  for (const p of parts) {
    if (/^§./.test(p)) {
      const c = p[1].toLowerCase();
      if (MC_COLORS[c]) { out += `<span style="color:${MC_COLORS[c]}">`; open++; }
      else if (c === 'l') { out += '<b>'; open++; }
      else if (c === 'o') { out += '<i>'; open++; }
      else if (c === 'r') { out += '</span>'.repeat(open); open = 0; }
    } else out += esc(p);
  }
  return out + '</span>'.repeat(open);
}

export function bytes(n) {
  if (n == null) return '—';
  const u = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n < 10 && i ? n.toFixed(1) : Math.round(n)} ${u[i]}`;
}

export function ago(ts) {
  if (!ts) return '—';
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function uptime(ms) {
  if (!ms) return '—';
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  return `${m}m ${s % 60}s`;
}

export function money(n, cur = 'USD') {
  const sym = { USD: '$', EUR: '€', GBP: '£' }[cur] || '';
  return `${sym}${Number(n || 0).toFixed(2)}`;
}

export function toast(msg, kind = '') {
  const root = $('#toasts');
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.innerHTML = esc(msg);
  root.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateX(20px)'; el.style.transition = '.3s'; }, 3200);
  setTimeout(() => el.remove(), 3600);
}

export function modal(html, onMount) {
  const root = $('#modal-root');
  root.innerHTML = `<div class="modal-bg"><div class="modal card">${html}</div></div>`;
  const bg = $('.modal-bg', root);
  bg.addEventListener('mousedown', e => { if (e.target === bg) close(); });
  const close = () => { root.innerHTML = ''; document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  $$('[data-close]', root).forEach(b => b.addEventListener('click', close));
  onMount?.($('.modal', root), close);
  return close;
}

export function confirmDialog(title, body, danger = 'Delete') {
  return new Promise(resolve => {
    const close = modal(`
      <div class="spread"><h3>${esc(title)}</h3><button class="x" data-close>×</button></div>
      <p class="muted small" style="margin:12px 0 20px;line-height:1.6">${esc(body)}</p>
      <div class="row" style="justify-content:flex-end">
        <button class="btn ghost" data-close>Cancel</button>
        <button class="btn red" id="mc-yes">${esc(danger)}</button>
      </div>`, (el) => {
      $('#mc-yes', el).addEventListener('click', () => { resolve(true); close(); });
    });
    $('#modal-root').addEventListener('click', e => { if (e.target.matches('[data-close]')) resolve(false); }, { once: true });
  });
}

export function statusBadge(status) {
  const map = {
    running: ['green', 'on', 'Online'],
    starting: ['gold', 'starting', 'Starting'],
    stopping: ['gold', 'starting', 'Stopping'],
    offline: ['', 'off', 'Offline']
  };
  const [cls, dot, label] = map[status] || map.offline;
  return `<span class="badge ${cls}"><i class="dot ${dot}"></i>${label}</span>`;
}

export function copy(text) {
  navigator.clipboard?.writeText(text).then(() => toast('Copied to clipboard', 'good'), () => toast('Could not copy', 'bad'));
}

export function skin(name) {
  return `https://api.dicebear.com/7.x/pixel-art/svg?seed=${encodeURIComponent(name)}`;
}
