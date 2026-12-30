import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestOrder, planRoute } from '../web/src/route.js';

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
