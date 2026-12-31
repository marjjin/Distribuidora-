import { test } from 'node:test';
import assert from 'node:assert/strict';
import { insights } from '../web/src/insights.js';

process.env.DB_FILE = ':memory:';
const { seed } = await import('../server/seed.js');
const { all, get, run, localDay } = await import('../server/db.js');
const { app } = await import('../server/app.js');
seed('clave-de-prueba-9');
const server = app.listen(0), base = `http://localhost:${server.address().port}/api`;
const login = async (username) => (await fetch(`${base}/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'clave-de-prueba-9' }) })).headers.get('set-cookie').split(';')[0];
const admin = await login('admin');
const stats = async (q = '', cookie = admin) => { const r = await fetch(`${base}/stats${q}`, { headers: { cookie } }); return { status: r.status, d: await r.json() }; };
test.after(() => server.close());
const near = (a, b, m) => assert.ok(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), `${m}: ${a} y ${b}`);
const shift = (n) => localDay(new Date(Date.now() - n * 864e5));
const total = (rows, k) => rows.reduce((s, x) => s + x[k], 0);

test('los totales coinciden con los pedidos y todos los desgloses suman lo mismo', async () => {
  for (const days of [7, 30, 91, 182, 364]) {
    const { d } = await stats(`?days=${days}`), from = shift(days - 1);
    const orders = all("SELECT * FROM orders WHERE status IN ('entregado','parcial')").filter((o) => localDay(new Date(o.delivered_at)) >= from);
    const t = d.totals.now;
    assert.equal(t.sales, total(orders, 'total'), `vendido ${days}`); assert.equal(t.orders, orders.length);
    assert.equal(t.clients, new Set(orders.map((o) => o.client_id)).size); assert.equal(t.ticket, Math.round(t.sales / t.orders));
    const paid = all('SELECT * FROM payments WHERE voided_by IS NULL').filter((p) => localDay(new Date(p.at)) >= from);
    assert.equal(t.collected, total(paid, 'amount'), `cobrado ${days}`);
    for (const k of ['series', 'products', 'categories', 'sellers', 'zones', 'clients']) { assert.equal(total(d[k], 'sales'), t.sales, `${k} ${days}`); assert.equal(total(d[k], 'profit'), t.profit, `ganancia ${k} ${days}`); }
    near(t.margin, t.profit / t.sales, 'margen');
    if (d.totals.before) { assert.equal(total(d.clients, 'before'), d.totals.before.sales); assert.equal(total(d.series, 'before'), d.totals.before.sales); }
    const count = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((w) => [w, 0]));
    for (let i = 0; i < days; i++) count[new Date(`${shift(i)}T12:00Z`).getUTCDay()]++;
    assert.ok(Math.abs(d.weekday.reduce((s, w) => s + w.sales * count[w.day], 0) - t.sales) <= days * 7, `día de semana ${days}`);
  }
  assert.equal((await stats('?days=182')).d.totals.before, null, 'sin historia suficiente no compara');
  assert.ok((await stats('?days=91')).d.totals.before);
  assert.equal((await stats('?days=cualquiera')).d.days, 30);
});
test('deuda, entregas y stock', async () => {
  const { d } = await stats('?days=91');
  const owed = all('SELECT id FROM clients').map(({ id }) => get("SELECT COALESCE((SELECT SUM(total) FROM orders WHERE client_id=? AND status IN ('entregado','parcial')),0)-COALESCE((SELECT SUM(amount) FROM payments WHERE client_id=? AND voided_by IS NULL),0) b", id, id).b).filter((b) => b > 0);
  assert.equal(d.debt.total, owed.reduce((a, b) => a + b, 0)); assert.equal(total(d.debt.buckets, 'amount'), d.debt.total, 'los tramos suman la deuda');
  assert.equal(total(d.delivery.reasons, 'count'), d.delivery.partial + d.delivery.rejected);
  assert.equal(total(d.stock, 'value'), get('SELECT SUM(MAX(stock,0)*cost) v FROM products WHERE active=1').v);
});
test('cada uno ve lo que le corresponde', async () => {
  assert.equal((await stats('', await login('lucia'))).status, 403, 'el vendedor no entra a estadísticas');
  const { d } = await stats('?days=91&seller=2'), whole = (await stats('?days=91')).d;
  assert.equal(d.sellers.length, 1); assert.equal(d.totals.now.sales, whole.sellers.find((s) => s.name === 'Lucía Ferreyra').sales); assert.equal(d.stock[0].sold, whole.stock[0].sold);
  // rol propio: ve estadísticas solo de lo suyo, sin costos ni caja
  const role = Number(run("INSERT INTO roles(name,permissions,own_only) VALUES('Analista','{\"estadisticas\":1}',1)").lastInsertRowid);
  run('UPDATE users SET role_id=? WHERE id=2', role);
  const own = (await stats('?days=91&seller=3', await login('lucia'))).d;
  assert.equal(own.totals.now.sales, d.totals.now.sales, 'no puede pedir los datos de otro'); assert.equal(own.debt, null);
  assert.ok(!/"(profit|margin|value|collected)"/.test(JSON.stringify(own)), 'sin ganancias ni cobros');
});
test('las conclusiones dicen lo que muestran los números', async () => {
  const money = (c) => `$${c / 100}`, name = (n, sales, before, x = {}) => ({ name: n, sales, before, ...x });
  const d = { days: 91, costs: true, totals: { now: { sales: 80000, orders: 8, ticket: 10000, profit: 16000, margin: 0.2 }, before: { sales: 100000, orders: 10, ticket: 10000, margin: 0.25 } },
    clients: [name('A', 70000, 50000), name('B', 10000, 50000)], products: [], stock: [{ name: 'Yerba', days: 3, stock: 5, sold: 9 }, { name: 'Sal', days: null, stock: 2, sold: 0, value: 5000 }],
    debt: { total: 0, buckets: [], clients: [] }, delivery: { total: 0, late: 0 }, weekday: [] };
  const text = insights(d, money).map((x) => x.text).join(' | ');
  for (const part of ['bajaron 20%, porque hubo menos pedidos, no porque cada uno fuera más chico', 'te quedan $ 20; antes eran $ 25. Con el margen anterior habrías ganado $40 más', 'B compró mucho menos que antes: $400', 'menos de una semana: Yerba', '$50 parados en un producto']) assert.ok(text.includes(part), `${part} en ${text}`);
  assert.deepEqual(insights({ totals: { now: { orders: 0 } } }, money), []);
  const real = insights((await stats('?days=91')).d, money); assert.ok(real.length >= 3 && real.length <= 6); console.log(real.map((x) => `${x.tone}: ${x.text}`).join('\n'));
});
