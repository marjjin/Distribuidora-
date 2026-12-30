import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bearing, buildRoute, instruction, locate, metersText, pointAt, slice } from '../web/src/navigate.js';

const P = (lat, lng) => ({ lat, lng });
const step = (type, modifier, name, coords, exit) => ({ maneuver: { type, modifier, exit }, name, geometry: { coordinates: coords } });
// 1 cuadra al este, dobla al norte, llega; después vuelve por la misma calle.
const answer = { legs: [
  { duration: 60, steps: [step('depart', '', 'Mitre', [[-60.2, -33.3], [-60.19, -33.3]]), step('new name', 'straight', 'X', [[-60.19, -33.3], [-60.185, -33.3]]), step('turn', 'left', 'Nación', [[-60.185, -33.3], [-60.185, -33.29]]), step('arrive', '', '', [[-60.185, -33.29], [-60.185, -33.29]])] },
  { duration: 50, steps: [step('depart', '', 'Nación', [[-60.185, -33.29], [-60.185, -33.3]]), step('arrive', '', '', [[-60.185, -33.3]])] }] };
const route = buildRoute([P(-33.3, -60.2), P(-33.29, -60.185), P(-33.3, -60.185)], answer);

test('la ruta guarda solo maniobras útiles y en qué metro van', () => {
  assert.equal(route.legs[0].steps.length, 1);
  assert.ok(Math.abs(route.legs[0].steps[0].at - 1394) < 10, String(route.legs[0].steps[0].at));
  assert.ok(Math.abs(route.legs[0].end - 2506) < 15); assert.equal(route.legs[1].from, route.legs[0].end);
});
test('ubica sobre la ruta, mide el desvío y no salta a la vuelta', () => {
  const a = locate(route, P(-33.3002, -60.195), 400);
  assert.ok(Math.abs(a.off - 22) < 3); assert.ok(Math.abs(a.along - 465) < 10); assert.ok(Math.abs(a.bearing - 90) < 1);
  assert.ok(locate(route, P(-33.295, -60.185), 1900).along < route.legs[0].end);
  assert.ok(locate(route, P(-33.31, -60.195), 400).off > 1000);
});
test('puntos y recortes', () => {
  assert.ok(Math.abs(pointAt(route, 0).lng + 60.2) < 1e-9); assert.ok(Math.abs(pointAt(route, 1e9).lat + 33.3) < 1e-9); assert.ok(Math.abs(bearing(P(0, 0), P(1, 0))) < 1e-6);
  assert.equal(slice(route, 0, route.legs[0].end).at(-1)[1], -33.29); assert.deepEqual(slice(route, 10, 10), []);
});
test('sin servicio de calles va en línea recta', () => {
  const r = buildRoute([P(-33.3, -60.2), P(-33.29, -60.2)]);
  assert.equal(r.streets, false); assert.deepEqual(r.legs[0].steps, []); assert.ok(r.legs[0].duration > 0);
  assert.equal(locate(buildRoute([P(1, 1), P(1, 1)]), P(1, 1)).off, 0, 'ya está en el destino');
});
test('indicaciones en castellano', () => {
  assert.equal(instruction({ type: 'turn', modifier: 'left', name: 'Mitre' }), 'Doblá a la izquierda en Mitre');
  assert.equal(instruction({ type: 'roundabout', modifier: 'right', exit: 2, name: '' }), 'En la rotonda, tomá la segunda salida');
  assert.equal(instruction({ type: 'end of road', modifier: 'right', name: '' }), 'Doblá a la derecha');
  assert.equal(instruction({ type: 'continue', modifier: 'uturn', name: 'Savio' }), 'Pegá la vuelta en Savio');
  assert.equal(metersText(1240), '1,2 km'); assert.equal(metersText(233), '250 m'); assert.equal(metersText(4), '10 m');
});
