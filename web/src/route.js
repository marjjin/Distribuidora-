// Orden de paradas de menor costo. m[i][j] es el costo de ir de i a j; 0 es la salida.
// `end[i]` es el costo de volver desde i al punto final; sin él se termina en la última parada.
export function bestOrder(m, end) {
  const n = m.length - 1;
  if (n < 1) return [];
  const cost = (o) => o.reduce((s, x, i) => s + m[i ? o[i - 1] : 0][x], 0) + (end ? end[o[n - 1]] : 0);
  return n <= 11 ? exact(m, n, end) : improve(m, n, cost);
}
// Hasta 11 paradas: solución exacta (Held-Karp).
function exact(m, n, end) {
  const size = 1 << n;
  const best = Array.from({ length: size }, () => new Float64Array(n).fill(Infinity));
  const from = Array.from({ length: size }, () => new Int8Array(n).fill(-1));
  for (let i = 0; i < n; i++) best[1 << i][i] = m[0][i + 1];
  for (let set = 1; set < size; set++) for (let i = 0; i < n; i++) {
    const c = best[set][i];
    if (c === Infinity) continue;
    for (let j = 0; j < n; j++) {
      if (set & (1 << j)) continue;
      const next = set | (1 << j), t = c + m[i + 1][j + 1];
      if (t < best[next][j]) { best[next][j] = t; from[next][j] = i; }
    }
  }
  let set = size - 1, at = 0, min = Infinity;
  for (let i = 0; i < n; i++) { const c = best[set][i] + (end ? end[i + 1] : 0); if (c < min) { min = c; at = i; } }
  const order = [];
  while (at >= 0) { order.unshift(at + 1); const p = from[set][at]; set ^= 1 << at; at = p; }
  return order;
}
// Más paradas: vecino más cercano y mejoras sucesivas (muy bueno, no garantiza el óptimo).
function improve(m, n, cost) {
  const left = new Set(Array.from({ length: n }, (_, i) => i + 1));
  let order = [], at = 0;
  while (left.size) { at = [...left].reduce((a, b) => (m[at][b] < m[at][a] ? b : a)); left.delete(at); order.push(at); }
  let min = cost(order), better = true;
  while (better) {
    better = false;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const moved = [...order]; moved.splice(j, 0, ...moved.splice(i, 1));
      const options = [moved];
      if (i < j) options.push([...order.slice(0, i), ...order.slice(i, j + 1).reverse(), ...order.slice(j + 1)]);
      for (const o of options) { const c = cost(o); if (c < min - 1e-6) { order = o; min = c; better = true; } }
    }
  }
  return order;
}

const rad = (x) => (x * Math.PI) / 180;
export function meters(a, b) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}
// Sin servicio de calles: línea recta con 30% extra, a 25 km/h.
export const guess = (a, b) => { const d = meters(a, b) * 1.3; return { distance: d, duration: d / (25 / 3.6) }; };

export async function ask(url, signal) {
  const res = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(9000)]) });
  const data = await res.json();
  if (!res.ok || data.code !== 'Ok') throw new Error('Sin respuesta del servicio de rutas');
  return data;
}
export const path = (points) => points.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');

// Devuelve el orden, los tramos y el dibujo. Con `fixed` respeta el orden recibido. `router` es un servidor OSRM; sin él se estima.
export async function planRoute({ start, end, stops, first, later = [], fixed = false, router, signal }) {
  const points = [...(start ? [start] : []), ...stops, ...(end ? [end] : [])];
  let times = points.map((a) => points.map((b) => guess(a, b).duration));
  let streets = false;
  if (fixed) streets = !!router && points.length > 1;
  else if (router && points.length > 1) {
    try {
      const t = await ask(`${router}/table/v1/driving/${path(points)}?annotations=duration`, signal);
      if (t.durations.flat().every(Number.isFinite)) { times = t.durations; streets = true; }
    } catch (e) { if (signal.aborted) throw e; }
  }
  // Sin punto de salida conviene empezar en cualquiera: salida ficticia de costo cero.
  const full = start ? times : [Array(points.length + 1).fill(0), ...times.map((r) => [0, ...r])];
  const n = stops.length + 1;
  const m = full.slice(0, n).map((r) => r.slice(0, n));
  // Preferencias a mano: un tramo que no las respeta cuesta tanto que nunca conviene.
  const NO = 1e7, isLater = (i) => i > 0 && later.includes(stops[i - 1].id);
  const f = first == null ? 0 : stops.findIndex((s) => s.id === first) + 1;
  m.forEach((row, i) => row.forEach((_, j) => {
    if (j && ((f && i === 0 && j !== f) || (isLater(i) && !isLater(j)))) row[j] += NO;
  }));
  const order = fixed ? stops.map((_, i) => i) : bestOrder(m, end && full.slice(0, n).map((r) => r[n])).map((i) => i - 1);
  const sequence = [...(start ? [start] : []), ...order.map((i) => stops[i]), ...(end ? [end] : [])];
  let legs = sequence.slice(1).map((p, i) => guess(sequence[i], p));
  let line = sequence.map((p) => [p.lat, p.lng]);
  if (streets) {
    try {
      const r = (await ask(`${router}/route/v1/driving/${path(sequence)}?overview=full&geometries=geojson`, signal)).routes[0];
      legs = r.legs.map(({ distance, duration }) => ({ distance, duration }));
      line = r.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
    } catch (e) { if (signal.aborted) throw e; streets = false; }
  }
  const sum = (k) => legs.reduce((s, l) => s + l[k], 0);
  return { order, legs: start ? legs : [null, ...legs], line, streets, distance: sum('distance'), duration: sum('duration') };
}

// Recorrido del día: cada visita guarda su lugar, así el número no cambia al entregar.
// `saved` son visitas { id, state: 'open' | 'done' | 'off' }; `pending` y `done` son clientes según el servidor.
export function syncVisits(saved, pending, done) {
  const open = new Set(pending), closed = new Set(done), seen = new Set(), known = new Set();
  let list = saved.map(({ id, state }) => {
    known.add(id);
    // Si el servidor ya no tiene esa entrega, la parada vuelve a estar pendiente.
    if (state === 'done' && closed.has(id)) return { id, state };
    if (open.has(id) && !seen.has(id)) { seen.add(id); return { id, state: 'open' }; }
    return { id, state: closed.has(id) && !open.has(id) ? 'done' : 'off' };
  });
  // Una parada anulada deja su lugar vacío solo si ya se empezó a repartir.
  if (!list.some((v) => v.state === 'done')) list = list.filter((v) => v.state !== 'off');
  const extra = done.filter((id) => !known.has(id) && !open.has(id)).map((id) => ({ id, state: 'done' }));
  // Lo que se carga sobre la marcha va al final.
  return [...(saved.length ? list : []), ...extra, ...pending.filter((id) => !seen.has(id)).map((id) => ({ id, state: 'open' }))];
}
// Orden nuevo para lo que falta: lo entregado queda adelante.
export const reorder = (visits, ids) => [...visits.filter((v) => v.state === 'done'), ...ids.map((id) => ({ id, state: 'open' }))];
export const visitNumbers = (visits) => new Map(visits.map((v, i) => [v.id, i + 1]));
