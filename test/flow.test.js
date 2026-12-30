import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

process.env.DB_FILE = ':memory:';
const { app } = await import('../server/app.js');
const server = app.listen(0);
const base = `http://localhost:${server.address().port}/api`;
const pass = () => randomBytes(9).toString('hex');
const client = () => {
  let cookie = '';
  return async (path, body, method) => {
    const res = await fetch(base + path, { method: body ? method || 'POST' : 'GET',
      headers: { cookie, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) });
    cookie = res.headers.get('set-cookie')?.split(';')[0] || cookie;
    return { status: res.status, data: await res.json() };
  };
};
const ok = async (p) => { const r = await p; assert.equal(r.status, 200, r.data.error); return r.data; };
test.after(() => server.close());

test('circuito completo y permisos', async () => {
  const admin = client(), seller = client();
  assert.equal((await admin('/users')).status, 401);
  await ok(admin('/setup', { business: 'Demo', name: 'Admin', username: 'admin', password: pass() }));
  assert.equal((await client()('/setup', { name: 'x', username: 'x', password: pass() })).status, 403);
  await ok(admin('/products', { name: 'Yerba', unit: 'caja', cost: 600, price: 1000, min_stock: 2 }));
  await ok(admin('/stock/moves', { product_id: 1, qty: 10, reason: 'Compra' }));

  const first = pass(), second = pass();
  await ok(admin('/users', { name: 'Ana', username: 'ana', password: first, role_id: 2 }));
  await ok(seller('/login', { username: 'ana', password: first }));
  assert.equal((await seller('/products')).status, 403, 'debe cambiar la contraseña antes');
  await ok(seller('/password', { password: second }));
  assert.equal((await seller('/users')).status, 403);
  assert.equal((await ok(seller('/products')))[0].cost, undefined, 'el vendedor no ve costos');

  await ok(seller('/clients', { name: 'Kiosco', approved: true, credit_limit: 999999 }));
  assert.equal((await ok(seller('/clients', undefined))).clients[0].approved, 0);
  const order = { client_id: 1, items: [{ product_id: 1, qty: 4 }] };
  assert.equal((await seller('/orders', order)).status, 400, 'cliente sin aprobar');
  await ok(admin('/clients/1', { name: 'Kiosco', approved: true, price_list_id: 1 }, 'PUT'));
  await ok(seller('/orders', order));
  assert.deepEqual((await ok(seller('/orders/usual/1'))).last, [{ product_id: 1, qty: 4 }]);
  await ok(admin('/clients', { name: 'Otro kiosco', approved: true }));
  assert.equal((await seller('/orders/usual/2')).status, 404, 'cliente de otro');
  assert.deepEqual((await ok(admin('/orders/usual/2'))), { usual: [], last: [] });
  assert.equal((await seller('/orders', { ...order, items: [{ product_id: 1, qty: 7 }] })).status, 400, 'respeta la reserva');
  assert.equal((await seller('/orders/1/status', { status: 'aprobado' })).status, 403);
  const [line] = await ok(admin('/stock'));
  assert.deepEqual([line.stock, line.reserved, line.cost], [10, 4, 600]);
  assert.equal((await seller('/stock')).status, 403);
  assert.equal((await seller('/orders/1', { ...order, discount: 25 }, 'PUT')).status, 400, 'supera el descuento máximo');
  assert.equal((await ok(seller('/orders')))[0].items.length, 1, 'si falla la edición no cambia nada');
  await ok(seller('/orders/1', { ...order, items: [{ product_id: 1, qty: 10 }], discount: 10, comment: 'Por la tarde' }, 'PUT'));
  const [edited] = await ok(seller('/orders'));
  assert.deepEqual([edited.total, edited.discount, edited.comment], [9000, 10, 'Por la tarde']);
  await ok(seller('/orders/1', order, 'PUT'));
  await ok(admin('/users/2', { name: 'Ana', role_id: 2, active: true, goal: 8000, commission: 5 }, 'PUT'));
  await ok(admin('/orders/1/status', { status: 'aprobado' }));
  assert.equal((await seller('/orders/1', order, 'PUT')).status, 409, 'aprobado ya no se edita');
  await ok(seller('/orders/1/status', { status: 'preparado' }));
  await ok(seller('/orders/1/status', { status: 'en_reparto' }));
  const [o] = await ok(seller('/orders'));
  const partial = { status: 'parcial', delivered: { [o.items[0].id]: 3 }, note: 'Faltó lugar' };
  assert.equal((await ok(seller('/seller'))).route, 1);
  await ok(seller('/clients/1/location', { lat: -32.95, lng: -60.65 }));
  assert.equal((await seller('/clients/2/location', { lat: -32.95, lng: -60.65 })).status, 404, 'cliente de otro');
  assert.equal((await seller('/clients/1/location', { lat: null, lng: 'x' })).status, 400);
  assert.equal((await ok(seller('/orders')))[0].lat, -32.95);
  assert.equal((await seller('/orders/1/status', { ...partial, payment: { amount: 2000, method: 'Trueque' } })).status, 400);
  assert.equal((await ok(seller('/orders')))[0].status, 'en_reparto', 'si falla el cobro no se registra la entrega');
  await ok(seller('/orders/1/status', { ...partial, payment: { amount: 2000, method: 'Efectivo' } }));
  assert.equal((await ok(admin('/products')))[0].stock, 7);

  assert.equal((await ok(seller('/seller'))).cash, 2000);
  assert.equal((await seller('/payments', { client_id: 2, amount: 10, method: 'Efectivo' })).status, 400, 'cliente de otro');
  assert.equal((await ok(admin('/cash'))).clients[0].balance, 1000);
  await ok(admin('/settlements', { user_id: 2, received: 1900 }));
  assert.equal((await admin('/payments/1/void', { reason: 'x' })).status, 409);
  const sales = await ok(seller('/sales?days=7'));
  assert.deepEqual([sales.total, sales.orders, sales.goal, sales.earned, sales.days.length], [3000, 1, 8000, 150, 7]);
  assert.equal((await ok(seller('/clients/1/account'))).moves.length, 2);
  assert.equal((await seller('/clients/2/account')).status, 404);
  await ok(seller('/clients', { name: 'Nuevo' }));
  await ok(admin('/clients/3', { name: 'Nuevo', approved: true, price_list_id: 1 }, 'PUT'));
  assert.deepEqual((await ok(seller('/visits'))).map((v) => v.name), ['Nuevo']);
  await ok(seller('/visits', { client_id: 3, reason: 'Local cerrado' }));
  assert.equal((await ok(seller('/visits'))).length, 0);
  const stats = await ok(admin('/stats?days=30'));
  assert.equal(stats.products[0].profit, 1200);
  await ok(admin('/dashboard'));

  assert.equal((await admin('/users/1', { name: 'Admin', role_id: 2, active: true }, 'PUT')).status, 400, 'último administrador');
  await ok(admin('/users/2', { name: 'Ana', role_id: 2, active: false }, 'PUT'));
  assert.equal((await seller('/orders')).status, 401);
});

test('frena intentos de contraseña', async () => {
  const c = client(), wrong = pass();
  for (let i = 0; i < 5; i++) assert.equal((await c('/login', { username: 'nadie', password: wrong })).status, 401);
  assert.equal((await c('/login', { username: 'nadie', password: wrong })).status, 429);
});
