import { ask, guess, meters, path } from './route.js';

const rad = Math.PI / 180;
export function bearing(a, b) {
  const y = Math.sin((b.lng - a.lng) * rad) * Math.cos(b.lat * rad);
  const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lng - a.lng) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
}
// Pasos que no piden ninguna acción a quien maneja.
const quiet = (m) => ['depart', 'arrive', 'notification', 'exit roundabout', 'exit rotary'].includes(m.type)
  || (['new name', 'continue'].includes(m.type) && (!m.modifier || /straight|slight/.test(m.modifier)));

// Une la respuesta en una sola línea con distancias acumuladas; cada maniobra guarda en qué metro ocurre.
export function buildRoute(sequence, answer) {
  const line = [], cum = [];
  const push = (p) => {
    const last = line.at(-1);
    if (last && last.lat === p.lat && last.lng === p.lng) return;
    cum.push(last ? cum.at(-1) + meters(last, p) : 0); line.push(p);
  };
  const legs = sequence.slice(1).map((to, i) => {
    const from = cum.at(-1) || 0, steps = [];
    const source = answer?.legs[i];
    if (source) for (const s of source.steps) {
      if (!quiet(s.maneuver)) steps.push({ at: cum.at(-1) || 0, type: s.maneuver.type, modifier: s.maneuver.modifier || '', exit: s.maneuver.exit, name: s.name || '' });
      s.geometry.coordinates.forEach(([lng, lat]) => push({ lat, lng }));
    } else { push(sequence[i]); push(to); }
    return { from, end: cum.at(-1) || 0, steps, duration: source ? source.duration : guess(sequence[i], to).duration };
  });
  return { line, cum, legs, streets: !!answer };
}
export async function navRoute(sequence, router, signal) {
  if (router) {
    try { return buildRoute(sequence, (await ask(`${router}/route/v1/driving/${path(sequence)}?overview=false&steps=true&geometries=geojson`, signal)).routes[0]); }
    catch (e) { if (signal.aborted) throw e; }
  }
  return buildRoute(sequence);
}
// Lugar más cercano sobre el tramo actual. Ante la duda (calles paralelas, ida y vuelta) prefiere seguir donde iba.
export function locate(route, p, along = 0) {
  const k = Math.cos(p.lat * rad), end = route.legs[0].end;
  let best = null;
  for (let i = 1; i < route.line.length && route.cum[i - 1] < Math.max(end, 1); i++) {
    const a = route.line[i - 1], b = route.line[i];
    const bx = (b.lng - a.lng) * k, by = b.lat - a.lat, px = (p.lng - a.lng) * k, py = p.lat - a.lat;
    const t = Math.min(1, Math.max(0, (px * bx + py * by) / (bx * bx + by * by || 1)));
    const at = { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
    const s = route.cum[i - 1] + (route.cum[i] - route.cum[i - 1]) * t, off = meters(p, at);
    const cost = off + Math.max(0, along - 30 - s) * 0.3 + Math.max(0, s - along - 300) * 0.1;
    if (!best || cost < best.cost) best = { cost, off, along: s, at, bearing: bearing(a, b) };
  }
  return best || { off: 0, along: 0, at: p, bearing: 0 };
}
export function pointAt(route, s) {
  let i = route.cum.findIndex((c) => c > s);
  if (i < 1) i = i < 0 ? route.line.length - 1 : 1;
  const a = route.line[i - 1] || route.line[0], b = route.line[i] || a, len = route.cum[i] - route.cum[i - 1] || 1;
  const t = Math.min(1, Math.max(0, (s - route.cum[i - 1]) / len)) || 0;
  return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t, heading: bearing(a, b) };
}
export function slice(route, from, to) {
  if (to <= from) return [];
  return [pointAt(route, from), ...route.line.filter((_, i) => route.cum[i] > from && route.cum[i] < to), pointAt(route, to)].map((p) => [p.lng, p.lat]);
}

const SIDE = { left: 'a la izquierda', right: 'a la derecha', 'slight left': 'levemente a la izquierda', 'slight right': 'levemente a la derecha', 'sharp left': 'cerrado a la izquierda', 'sharp right': 'cerrado a la derecha' };
const ORDINAL = ['', 'primera', 'segunda', 'tercera', 'cuarta', 'quinta', 'sexta'];
export function instruction({ type, modifier, exit, name }) {
  const on = name ? ` en ${name}` : '', by = name ? ` por ${name}` : '';
  if (/roundabout|rotary/.test(type) && type !== 'roundabout turn') return exit ? `En la rotonda, tomá la ${ORDINAL[exit] || `${exit}ª`} salida${by}` : `Entrá en la rotonda${by}`;
  if (modifier === 'uturn') return `Pegá la vuelta${on}`;
  if (type === 'fork' || type === 'off ramp') return `${type === 'fork' ? 'Mantenete' : 'Tomá la salida'} ${/left/.test(modifier) ? 'a la izquierda' : /right/.test(modifier) ? 'a la derecha' : 'derecho'}${by}`;
  if (type === 'merge' || type === 'on ramp') return `Incorporate${name ? ` a ${name}` : ''}`;
  return SIDE[modifier] ? `Doblá ${SIDE[modifier]}${on}` : `Seguí derecho${by}`;
}
export const turnAngle = ({ modifier }) => ({ left: -90, right: 90, 'slight left': -45, 'slight right': 45, 'sharp left': -135, 'sharp right': 135, uturn: 180 }[modifier] ?? 0);
export const metersText = (m) => (m >= 1000 ? `${(m / 1000).toLocaleString('es-AR', { maximumFractionDigits: 1 })} km` : `${m > 100 ? Math.round(m / 50) * 50 : Math.max(10, Math.round(m / 10) * 10)} m`);
export const metersVoice = (m) => metersText(m).replace(/ km$/, ' kilómetros').replace(/ m$/, ' metros').replace(/^1 kilómetros/, 'un kilómetro');
