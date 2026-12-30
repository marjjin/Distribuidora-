import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

export async function start() {
  process.env.DB_FILE = ':memory:';
  const { app } = await import('../server/app.js');
  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}/api`;
  const client = (headers = {}) => {
    let cookie = '';
    return async (path, body, method) => {
      const res = await fetch(base + path, { method: body ? method || 'POST' : 'GET',
        headers: { cookie, ...headers, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) });
      cookie = res.headers.get('set-cookie')?.split(';')[0] || cookie;
      return { status: res.status, data: await res.json() };
    };
  };
  const ok = async (p) => { const r = await p; assert.equal(r.status, 200, r.data.error); return r.data; };
  return { client, ok, pass: () => randomBytes(9).toString('hex'), close: () => server.close() };
}
