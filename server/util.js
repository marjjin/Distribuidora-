import { fail } from './auth.js';
export const int = (v, label, min = 0) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < min) fail(`Revisá el campo "${label}".`);
  return n;
};
export const text = (v, label) => {
  const s = String(v ?? '').trim();
  if (!s) fail(`Completá "${label}".`);
  return s.slice(0, 200);
};
