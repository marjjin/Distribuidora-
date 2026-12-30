import { fail } from './auth.js';
export const int = (v, label, min = 0) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < min) fail(`Revisá el campo "${label}".`);
  return n;
};
export function point(b) {
  const lat = Number(b?.lat), lng = Number(b?.lng);
  if (b?.lat == null || b?.lng == null || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) fail('Marcá un punto válido en el mapa.');
  return [lat, lng];
}
export const text = (v, label) => {
  const s = String(v ?? '').trim();
  if (!s) fail(`Completá "${label}".`);
  return s.slice(0, 200);
};
