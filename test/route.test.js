import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestOrder, planRoute, reorder, syncVisits, visitNumbers } from '../web/src/route.js';

let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const matrix = (n) => Array.from({ length: n + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => (i === j ? 0 : 1 + rnd() * 100)));
const cost = (m, o, end) => o.reduce((s, x, i) => s + m[i ? o[i - 1] : 0][x], 0) + (end ? end[o.at(-1)] : 0);
const perms = (a) => (a.length < 2 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));

test('encuentra el mejor orden posible', () => {
  for (let k = 0; k < 20; k++) for (const back of [true, false]) {
    const n = 1 + (k % 6), m = matrix(n), end = back ? m.map(() => rnd() * 100) : null;
    const best = Math.min(...perms(Array.from({ length: n }, (_, i) => i + 1)).map((o) => cost(m, o, end)));
    assert.ok(Math.abs(cost(m, bestOrder(m, end), end) - best) < 1e-9);
  }
});
test('con muchas paradas pasa una vez por cada una', () => {
  const m = matrix(40);
  assert.deepEqual([...bestOrder(m)].sort((a, b) => a - b), Array.from({ length: 40 }, (_, i) => i + 1));
});
test('sin servicio de calles estima, con y sin salida', async () => {
  const at = (lng) => ({ lat: -32.9, lng });
  const signal = new AbortController().signal;
  const a = await planRoute({ start: at(-60), stops: [at(-60.3), at(-60.1), at(-60.2)], signal });
  assert.deepEqual(a.order, [1, 2, 0]); assert.equal(a.legs.length, 3); assert.equal(a.streets, false);
  const b = await planRoute({ stops: [at(-60.2), at(-60.1), at(-60.3)], end: at(-60), signal });
  assert.deepEqual(b.order, [2, 0, 1]); assert.equal(b.legs[0], null); assert.equal(b.legs.length, 4);
});
test('respeta ir primero y dejar para el final', async () => {
  const stops = [1, 2, 3, 4].map((id) => ({ id, lat: -32.9, lng: -60 - id / 10 }));
  const p = await planRoute({ start: { lat: -32.9, lng: -60 }, stops, first: 3, later: [1], signal: new AbortController().signal });
  assert.equal(p.order[0], 2); assert.equal(p.order.at(-1), 0);
});

test('al entregar, las demás paradas conservan su número y su orden', () => {
  const numbers = (v) => [...visitNumbers(v)];
  let v = reorder(syncVisits([], [10, 20, 30, 40], []), [30, 10, 40, 20]);
  assert.deepEqual(numbers(v), [[30, 1], [10, 2], [40, 3], [20, 4]]);
  v = syncVisits(v, [10, 20, 40], [30]);
  assert.deepEqual(numbers(v), [[30, 1], [10, 2], [40, 3], [20, 4]]);
  assert.deepEqual(v.map((x) => x.state), ['done', 'open', 'open', 'open']);
  // Entrega fuera de orden, una parada nueva y otra anulada: nadie cambia de número.
  v = syncVisits(v, [10, 50], [30, 40]);
  assert.deepEqual(numbers(v), [[30, 1], [10, 2], [40, 3], [20, 4], [50, 5]]);
  assert.deepEqual(v.filter((x) => x.state === 'open').map((x) => x.id), [10, 50]);
  // Orden nuevo pedido a mano: lo entregado queda adelante.
  assert.deepEqual(numbers(reorder(v, [50, 10])), [[30, 1], [40, 2], [50, 3], [10, 4]]);
  // Sin nada guardado, lo ya entregado hoy ocupa los primeros números.
  assert.deepEqual(numbers(syncVisits([], [10], [30])), [[30, 1], [10, 2]]);
  // Si los datos se reinician, no se arrastran entregas viejas.
  assert.deepEqual(syncVisits(v, [10, 20, 30, 40], []).map((x) => x.state), ['open', 'open', 'open', 'open']);
});
test('con orden fijo solo se calculan los tramos', async () => {
  const stops = [{ id: 1, lat: -33.36, lng: -60.2 }, { id: 2, lat: -33.33, lng: -60.2 }];
  const args = { start: { lat: -33.32, lng: -60.2 }, stops, signal: new AbortController().signal };
  assert.deepEqual((await planRoute(args)).order, [1, 0]);
  const plan = await planRoute({ ...args, fixed: true });
  assert.deepEqual(plan.order, [0, 1]);
  assert.equal(plan.legs.length, 2);
});
