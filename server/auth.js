import bcrypt from 'bcryptjs';
import { randomBytes, createHash } from 'node:crypto';
import { get, run, now } from './db.js';

export class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
export const fail = (msg, status = 400) => { throw new HttpError(status, msg); };
const sha = (s) => createHash('sha256').update(s).digest('hex');
const DUMMY = bcrypt.hashSync(randomBytes(16).toString('hex'), 12);
const COOKIE = 'sid';
const MAX_AGE = 12 * 3600 * 1000;

export function checkPassword(p) {
  if (typeof p !== 'string' || p.length < 8 || Buffer.byteLength(p) > 72) fail('La contraseña debe tener entre 8 y 72 caracteres.');
  return bcrypt.hashSync(p, 12);
}
export const log = (userId, action) => run('INSERT INTO activity(user_id,action,at) VALUES(?,?,?)', userId, action, now());

const attempts = new Map();
export function login(req, res) {
  const { username = '', password = '' } = req.body;
  const key = `${req.ip}|${String(username).toLowerCase()}`;
  const a = attempts.get(key);
  if (a && a.until > Date.now() && a.n >= 5) fail('Demasiados intentos. Esperá 15 minutos y volvé a probar.', 429);
  const u = get('SELECT * FROM users WHERE username=?', String(username));
  const ok = bcrypt.compareSync(String(password), u?.pass_hash ?? DUMMY);
  if (!u || !ok || !u.active) {
    attempts.set(key, { n: a && a.until > Date.now() ? a.n + 1 : 1, until: Date.now() + 15 * 60000 });
    fail('Usuario o contraseña incorrectos.', 401);
  }
  attempts.delete(key);
  startSession(res, u.id);
  log(u.id, 'Inició sesión');
}
export function startSession(res, userId) {
  const token = randomBytes(32).toString('hex');
  run('DELETE FROM sessions WHERE expires<?', Date.now());
  run('INSERT INTO sessions VALUES(?,?,?)', sha(token), userId, Date.now() + MAX_AGE);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', maxAge: MAX_AGE });
}
const readToken = (req) => /(?:^|;\s*)sid=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1];
export function logout(req, res) {
  const t = readToken(req);
  if (t) run('DELETE FROM sessions WHERE token_hash=?', sha(t));
  res.clearCookie(COOKIE);
  res.clearCookie('demo');
}
// En la demo no hay sesiones guardadas: cada instancia del hosting tiene su propia memoria.
export const isDemo = () => process.env.DEMO === '1';
// Cuentas públicas de prueba: solo existen en la demo y abren datos inventados.
export const DEMO_PASSWORD = 'reparto-2026';
export function demoLogin(req, res) {
  const name = String(req.body.username || '').trim().toLowerCase();
  if (!['admin', 'vendedor'].includes(name) || req.body.password !== DEMO_PASSWORD) fail('Usuario o contraseña incorrectos.', 401);
  demoEnter(res, name);
}
const demoEnter = (res, as) => res.cookie('demo', as, { httpOnly: true, sameSite: 'strict', secure: true, maxAge: MAX_AGE });
const USER = 'SELECT u.id,u.name,u.username,u.must_change,r.name role,r.permissions,r.own_only FROM users u JOIN roles r ON r.id=u.role_id';
export function currentUser(req) {
  if (isDemo()) {
    const as = /(?:^|;\s*)demo=(\w+)/.exec(req.headers.cookie || '')?.[1];
    if (!as) return null;
    const u = get(`${USER} WHERE u.id=?`, as === 'vendedor' ? 2 : 1);
    return { ...u, permissions: JSON.parse(u.permissions), demo: true };
  }
  const t = readToken(req);
  if (!t) return null;
  const u = get(`SELECT u.id,u.name,u.username,u.must_change,r.name role,r.permissions,r.own_only
    FROM sessions s JOIN users u ON u.id=s.user_id JOIN roles r ON r.id=u.role_id
    WHERE s.token_hash=? AND s.expires>? AND u.active=1`, sha(t), Date.now());
  return u ? { ...u, permissions: JSON.parse(u.permissions) } : null;
}
export const need = (mod, level = 1) => (req, _res, next) => {
  if ((req.user.permissions[mod] || 0) < level) fail('Tu rol no tiene permiso para hacer esto.', 403);
  next();
};
