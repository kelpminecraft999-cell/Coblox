// Thin fetch wrapper: every call returns parsed JSON or throws with the API message.
async function req(method, url, body, isForm) {
  const opts = { method, credentials: 'same-origin', headers: {} };
  if (body !== undefined) {
    if (isForm) opts.body = body;
    else { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  }
  const res = await fetch(url, opts);
  const text = await res.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export const api = {
  get: u => req('GET', u),
  post: (u, b) => req('POST', u, b),
  patch: (u, b) => req('PATCH', u, b),
  put: (u, b) => req('PUT', u, b),
  del: u => req('DELETE', u),
  form: (u, fd) => req('POST', u, fd, true),

  me: () => req('GET', '/api/auth/me'),
  login: b => req('POST', '/api/auth/login', b),
  register: b => req('POST', '/api/auth/register', b),
  logout: () => req('POST', '/api/auth/logout'),
  catalog: () => req('GET', '/api/catalog'),
  servers: () => req('GET', '/api/servers'),
  browse: () => req('GET', '/api/browse')
};
