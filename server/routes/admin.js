import { Router } from 'express';
import { all, get, run, tx, MODULES } from '../db.js';
import { need, fail, checkPassword, log } from '../auth.js';
import { int, text, point } from '../util.js';

const r = Router();
const roleRow = (id) => get('SELECT * FROM roles WHERE id=?', Number(id)) || fail('Rol inexistente.', 404);
// Nadie puede otorgar más permisos de los que tiene.
function within(user, permissions, ownOnly) {
  if (user.own_only && !ownOnly) return false;
  return MODULES.every((m) => (permissions[m] || 0) <= (user.permissions[m] || 0));
}
const canGrant = (req, role) => within(req.user, JSON.parse(role.permissions), role.own_only) || fail('No podés asignar un rol con más permisos que el tuyo.', 403);

r.get('/users', need('usuarios'), (_req, res) => res.json({
  users: all('SELECT u.id,u.name,u.username,u.active,u.role_id,u.goal,u.commission,r.name role FROM users u JOIN roles r ON r.id=u.role_id ORDER BY u.active DESC,u.name'),
  roles: all('SELECT * FROM roles ORDER BY id').map((x) => ({ ...x, permissions: JSON.parse(x.permissions) })),
  modules: MODULES,
  activity: all('SELECT a.id,a.action,a.at,u.name FROM activity a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 50'),
}));
const target = (b) => {
  const commission = Number(b.commission || 0);
  if (!(commission >= 0 && commission <= 100)) fail('La comisión va de 0 a 100.');
  return [int(b.goal || 0, 'Meta mensual'), commission];
};
r.post('/users', need('usuarios', 2), (req, res) => {
  const role = roleRow(req.body.role_id); canGrant(req, role);
  const username = text(req.body.username, 'Usuario');
  run('INSERT INTO users(name,username,pass_hash,role_id,goal,commission) VALUES(?,?,?,?,?,?)', text(req.body.name, 'Nombre'), username, checkPassword(req.body.password), role.id, ...target(req.body));
  log(req.user.id, `Creó el usuario ${username}`);
  res.json({ ok: true });
});
r.put('/users/:id', need('usuarios', 2), (req, res) => {
  const u = get('SELECT * FROM users WHERE id=?', Number(req.params.id)) || fail('Usuario inexistente.', 404);
  canGrant(req, roleRow(u.role_id));
  const role = roleRow(req.body.role_id); canGrant(req, role);
  const active = req.body.active ? 1 : 0;
  if (u.role_id === 1 && u.active && (!active || role.id !== 1) && get('SELECT COUNT(*) n FROM users WHERE role_id=1 AND active=1').n === 1)
    fail('Tiene que quedar al menos un administrador activo.');
  const aims = target(req.body);
  const hash = req.body.password ? checkPassword(req.body.password) : null;
  tx(() => {
    run('UPDATE users SET name=?,role_id=?,active=?,goal=?,commission=? WHERE id=?', text(req.body.name, 'Nombre'), role.id, active, ...aims, u.id);
    if (hash) run('UPDATE users SET pass_hash=?,must_change=1 WHERE id=?', hash, u.id);
    if (hash || !active) run('DELETE FROM sessions WHERE user_id=?', u.id);
  });
  log(req.user.id, `Modificó el usuario ${u.username}`);
  res.json({ ok: true });
});
function roleBody(req) {
  const permissions = Object.fromEntries(MODULES.map((m) => [m, Math.min(2, Math.max(0, Number(req.body.permissions?.[m]) || 0))]));
  const own = req.body.own_only ? 1 : 0;
  if (!within(req.user, permissions, own)) fail('No podés dar permisos que no tenés.', 403);
  return [text(req.body.name, 'Nombre del rol'), JSON.stringify(permissions), own];
}
r.post('/roles', need('usuarios', 2), (req, res) => {
  const b = roleBody(req);
  run('INSERT INTO roles(name,permissions,own_only) VALUES(?,?,?)', ...b);
  log(req.user.id, `Creó el rol ${b[0]}`);
  res.json({ ok: true });
});
r.put('/roles/:id', need('usuarios', 2), (req, res) => {
  const role = roleRow(req.params.id);
  if (role.system) fail('Los roles de base no se modifican. Creá uno nuevo.');
  canGrant(req, role);
  const b = roleBody(req);
  run('UPDATE roles SET name=?,permissions=?,own_only=? WHERE id=?', ...b, role.id);
  log(req.user.id, `Modificó el rol ${b[0]}`);
  res.json({ ok: true });
});
r.post('/settings/depot', need('configuracion', 2), (req, res) => {
  run("UPDATE settings SET value=? WHERE key='depot'", point(req.body).join(','));
  log(req.user.id, 'Cambió la ubicación del depósito');
  res.json({ ok: true });
});
r.put('/settings', need('configuracion', 2), (req, res) => {
  const b = req.body;
  const max = Number(b.max_discount || 0);
  if (!(max >= 0 && max <= 90)) fail('El descuento máximo va de 0 a 90.');
  const values = {
    max_discount: String(max),
    shop: b.shop === '1' ? '1' : '0',
    business: text(b.business, 'Nombre del negocio'),
    require_approval: b.require_approval === '1' ? '1' : '0',
    allow_no_stock: b.allow_no_stock === '1' ? '1' : '0',
    new_client_approval: b.new_client_approval === '1' ? '1' : '0',
    payment_methods: text(b.payment_methods, 'Medios de pago'),
  };
  tx(() => Object.entries(values).forEach(([k, v]) => run('UPDATE settings SET value=? WHERE key=?', v, k)));
  log(req.user.id, 'Cambió la configuración');
  res.json({ ok: true });
});
export default r;
