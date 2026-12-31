import express from 'express';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { all, get, run, tx, settings } from './db.js';
import { HttpError, fail, login, logout, currentUser, startSession, checkPassword, log, isDemo, demoLogin, DEMO_PASSWORD } from './auth.js';
import admin from './routes/admin.js';
import catalog from './routes/catalog.js';
import orders from './routes/orders.js';
import money from './routes/money.js';
import prices from './routes/prices.js';
import purchases from './routes/purchases.js';
import { shop, links } from './routes/shop.js';
import stats from './routes/stats.js';
import sales from './routes/sales.js';

export const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY) app.set('trust proxy', 1);
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
  // Las escrituras exigen JSON: un formulario de otro sitio no puede enviarlo sin CORS.
  if (req.path.startsWith('/api/') && req.method !== 'GET' && !req.is('application/json'))
    return res.status(415).json({ error: 'Formato no admitido.' });
  next();
});
app.use(express.json({ limit: '200kb' }));

const hasUsers = () => !!get('SELECT 1 FROM users');
// Servidor OSRM para calcular por calles. El público es solo para la demo; en producción va uno propio o contratado.
const ROUTER = process.env.ROUTER_URL || (isDemo() ? 'https://router.project-osrm.org' : '');
const session = (user) => ({ user, settings: { ...settings(), router: ROUTER } });

app.get('/api/session', (req, res) => {
  const user = currentUser(req);
  if (user) return res.json(session(user));
  res.json({ user: null, business: settings().business, demo: isDemo() && DEMO_PASSWORD, setup: !hasUsers(), needsCode: !!process.env.SETUP_CODE });
});
app.post('/api/setup', (req, res) => {
  if (hasUsers()) fail('El sistema ya está configurado.', 403);
  if (process.env.NODE_ENV === 'production' && !process.env.SETUP_CODE) fail('Falta definir SETUP_CODE en el servidor.', 403);
  if (process.env.SETUP_CODE && req.body.code !== process.env.SETUP_CODE) fail('El código de instalación no es correcto.', 403);
  const { business, name, username, password } = req.body;
  if (!name?.trim() || !username?.trim()) fail('Completá tu nombre y un usuario.');
  const hash = checkPassword(password);
  const id = tx(() => {
    if (business?.trim()) run("UPDATE settings SET value=? WHERE key='business'", business.trim());
    return Number(run('INSERT INTO users(name,username,pass_hash,role_id,must_change) VALUES(?,?,?,1,0)', name.trim(), username.trim(), hash).lastInsertRowid);
  });
  startSession(res, id);
  log(id, 'Creó la cuenta de administrador');
  res.json({ ok: true });
});
app.post('/api/login', (req, res) => { (isDemo() ? demoLogin : login)(req, res); res.json({ ok: true }); });
app.post('/api/logout', (req, res) => { logout(req, res); res.json({ ok: true }); });

app.use('/api/shop', shop);
app.use('/api', (req, _res, next) => {
  req.user = currentUser(req);
  if (!req.user) fail('Tu sesión venció. Volvé a ingresar.', 401);
  if (req.user.must_change && req.path !== '/password') fail('Primero cambiá tu contraseña.', 403);
  next();
});
app.post('/api/password', (req, res) => {
  const hash = checkPassword(req.body.password);
  run('UPDATE users SET pass_hash=?, must_change=0 WHERE id=?', hash, req.user.id);
  run('DELETE FROM sessions WHERE user_id=?', req.user.id);
  startSession(res, req.user.id);
  log(req.user.id, 'Cambió su contraseña');
  res.json({ ok: true });
});
app.use('/api', admin, catalog, orders, money, sales, prices, purchases, links, stats);
app.use('/api', (_req, res) => res.status(404).json({ error: 'No existe.' }));

const dist = resolve('web/dist');
if (existsSync(dist)) {
  // Los archivos de assets llevan una huella en el nombre: si cambian, cambia el nombre.
  app.use('/assets', express.static(resolve(dist, 'assets'), { maxAge: '1y', immutable: true }));
  app.use(express.static(dist));
  app.get('/{*path}', (_req, res) => res.sendFile(resolve(dist, 'index.html')));
}
app.use((err, _req, res, _next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (/UNIQUE/.test(err.message)) return res.status(409).json({ error: 'Ya existe un registro con ese nombre.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Datos mal formados.' });
  console.error(err);
  res.status(500).json({ error: 'No se pudo completar. Probá de nuevo.' });
});
