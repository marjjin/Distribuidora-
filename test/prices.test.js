import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start } from './helper.js';

test('actualización masiva de precios', async () => {
  const { client, ok, pass, close } = await start();
  const admin = client();
  await ok(admin('/setup', { name: 'Admin', username: 'admin', password: pass() }));
  for (const [name, category, cost, price] of [['Yerba', 'Almacén', 60000, 100000], ['Azúcar', 'Almacén', 0, 33333], ['Soda', 'Bebidas', 20000, 30000]])
    await ok(admin('/products', { name, category, unit: 'caja', cost, price, min_stock: 0 }));
  const prices = async () => Object.fromEntries((await ok(admin('/products'))).map((p) => [p.name, [p.price, p.cost]]));
  const before = await prices();
  const up = { mode: 'precio', category: 'Almacén', percent: '8', round: 10000 };
  const preview = await ok(admin('/prices/preview', up));
  assert.deepEqual(preview.changes.map((c) => [c.name, c.price]), [['Azúcar', 40000], ['Yerba', 110000]]);
  assert.deepEqual(await prices(), before, 'la vista previa no modifica nada');
  const expected = Object.fromEntries(preview.changes.map((c) => [c.id, [c.price, c.old_price]]));
  assert.equal((await admin('/prices/apply', { ...up, percent: '9', expected: { 1: [1, 100000] } })).status, 409, 'tiene que coincidir con lo que se vio');
  assert.equal((await ok(admin('/prices/apply', { ...up, expected: { 1: expected[1] } }))).count, 1);
  assert.deepEqual(await prices(), { ...before, Yerba: [110000, 60000] }, 'solo lo elegido');
  for (const bad of ['', '0', 'abc', '-95', '5000']) assert.equal((await admin('/prices/preview', { ...up, percent: bad })).status, 400, `porcentaje ${bad}`);
  const margin = await ok(admin('/prices/preview', { mode: 'margen', percent: '50', round: 1 }));
  assert.deepEqual(margin.skipped, ['Azúcar']); assert.equal(margin.changes.find((c) => c.name === 'Yerba').price, 90000);
  // deshacer respeta lo que se modificó después
  const all = { mode: 'ambos', category: '', percent: '10', round: 1 };
  const p2 = await ok(admin('/prices/preview', all));
  const { id } = await ok(admin('/prices/apply', { ...all, expected: Object.fromEntries(p2.changes.map((c) => [c.id, [c.price, c.old_price]])) }));
  assert.deepEqual((await prices()).Soda, [33000, 22000]);
  await ok(admin('/products/3', { name: 'Soda', category: 'Bebidas', unit: 'caja', cost: 22000, price: 35000, min_stock: 0 }, 'PUT'));
  assert.deepEqual(await ok(admin(`/prices/${id}/undo`, {})), { count: 2, kept: 1 });
  assert.deepEqual(await prices(), { ...before, Yerba: [110000, 60000], Soda: [35000, 22000] });
  assert.equal((await admin(`/prices/${id}/undo`, {})).status, 409);
  // permisos: quien no ve costos no los recibe ni los cambia
  await ok(admin('/roles', { name: 'Precios', permissions: { productos: 2 } }));
  const first = pass(), other = client();
  await ok(admin('/users', { name: 'Eva', username: 'eva', password: first, role_id: 5 }));
  await ok(other('/login', { username: 'eva', password: first })); await ok(other('/password', { password: pass() }));
  assert.equal((await other('/prices/preview', all)).status, 403); assert.equal((await other('/prices/preview', { ...all, mode: 'margen' })).status, 403);
  assert.equal((await ok(other('/prices/preview', up))).changes[0].old_cost, undefined);
  const seller = client(), sp = pass();
  await ok(admin('/users', { name: 'Ana', username: 'ana', password: sp, role_id: 2 }));
  await ok(seller('/login', { username: 'ana', password: sp })); await ok(seller('/password', { password: pass() }));
  assert.equal((await seller('/prices/preview', up)).status, 403);
  close();
});
