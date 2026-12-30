import { Router } from 'express';
import { all, get, run, tx, now, settings, localDay } from '../db.js';
import { need, fail, log } from '../auth.js';
import { int, text } from '../util.js';
import { BALANCE, RESERVED } from './catalog.js';
import { visitList } from './sales.js';

const r = Router();
const PENDING = `user_id=? AND method='Efectivo' AND voided_by IS NULL AND settlement_id IS NULL`;

r.get('/cash', need('caja'), (req, res) => {
  const own = req.user.own_only, p = own ? [req.user.id] : [];
  res.json({
    payments: all(`SELECT p.*,c.name client,u.name user FROM payments p JOIN clients c ON c.id=p.client_id JOIN users u ON u.id=p.user_id
      ${own ? 'WHERE p.user_id=?' : ''} ORDER BY p.id DESC LIMIT 200`, ...p),
    pending: all(`SELECT u.id,u.name,SUM(p.amount) amount FROM payments p JOIN users u ON u.id=p.user_id
      WHERE p.method='Efectivo' AND p.voided_by IS NULL AND p.settlement_id IS NULL ${own ? 'AND u.id=?' : ''} GROUP BY u.id`, ...p),
    settlements: all(`SELECT s.*,u.name user FROM settlements s JOIN users u ON u.id=s.user_id ${own ? 'WHERE u.id=?' : ''} ORDER BY s.id DESC LIMIT 50`, ...p),
    clients: all(`SELECT c.id,c.name,${BALANCE} balance FROM clients c ${own ? 'WHERE c.seller_id=?' : ''} ORDER BY c.name`, ...p),
  });
});
r.post('/payments', need('caja', 1), (req, res) => {
  const amount = int(req.body.amount, 'Importe', 1);
  const method = text(req.body.method, 'Medio de pago');
  if (!settings().payment_methods.split(',').map((s) => s.trim()).includes(method)) fail('Ese medio de pago no está habilitado.');
  const c = get('SELECT * FROM clients WHERE id=?', Number(req.body.client_id));
  if (!c || (req.user.own_only && c.seller_id !== req.user.id)) fail('Elegí un cliente.');
  run('INSERT INTO payments(client_id,user_id,amount,method,at) VALUES(?,?,?,?,?)', c.id, req.user.id, amount, method, now());
  log(req.user.id, `Registró un cobro a ${c.name}`);
  res.json({ ok: true });
});
r.post('/payments/:id/void', need('caja', 2), (req, res) => {
  const reason = text(req.body.reason, 'Motivo');
  const ch = run('UPDATE payments SET voided_by=?,void_reason=? WHERE id=? AND voided_by IS NULL AND settlement_id IS NULL', req.user.id, reason, Number(req.params.id));
  if (!ch.changes) fail('Ese cobro ya fue anulado o rendido.', 409);
  log(req.user.id, `Anuló el cobro #${Number(req.params.id)}`);
  res.json({ ok: true });
});
r.post('/settlements', need('caja', 2), (req, res) => {
  const received = int(req.body.received, 'Efectivo recibido');
  const userId = Number(req.body.user_id);
  tx(() => {
    const { expected } = get(`SELECT SUM(amount) expected FROM payments WHERE ${PENDING}`, userId);
    if (!expected) fail('No hay efectivo pendiente de rendir.', 409);
    const id = run('INSERT INTO settlements(user_id,expected,received,by_id,at) VALUES(?,?,?,?,?)', userId, expected, received, req.user.id, now()).lastInsertRowid;
    run(`UPDATE payments SET settlement_id=? WHERE ${PENDING}`, id, userId);
    log(req.user.id, `Recibió la rendición #${id}`);
  });
  res.json({ ok: true });
});

r.get('/dashboard', (req, res) => {
  if (req.user.own_only || !req.user.permissions.pedidos) return res.json(null);
  const today = localDay(), p = req.user.permissions;
  const isToday = (rows) => rows.filter((x) => localDay(new Date(x.at)) === today).reduce((s, x) => s + x.v, 0);
  const since = new Date(Date.now() - 2 * 864e5).toISOString();
  res.json({
    flow: all("SELECT status, COUNT(*) n, SUM(total) total FROM orders WHERE status IN ('pendiente','aprobado','preparado','en_reparto') GROUP BY status"),
    sold: isToday(all("SELECT delivered_at at, total v FROM orders WHERE delivered_at>=?", since)),
    collected: p.caja ? isToday(all('SELECT at, amount v FROM payments WHERE at>=? AND voided_by IS NULL', since)) : null,
    late: all(`SELECT o.id,c.name client,o.delivery_date,u.name deliverer FROM orders o JOIN clients c ON c.id=o.client_id JOIN users u ON u.id=o.deliverer_id
      WHERE o.status IN ('pendiente','aprobado','preparado','en_reparto') AND o.delivery_date<? ORDER BY o.delivery_date`, today),
    low: all(`SELECT * FROM (SELECT p.id,p.name,p.min_stock,p.stock-${RESERVED} available FROM products p WHERE p.active=1) WHERE available<=min_stock ORDER BY available`),
    newClients: all('SELECT id,name FROM clients WHERE approved=0'),
  });
});

// Resumen personal de quien vende y reparte.
r.get('/seller', need('pedidos'), (req, res) => {
  const id = req.user.id, today = localDay();
  const mine = all("SELECT status,delivery_date,delivered_at FROM orders WHERE deliverer_id=? AND (status IN ('preparado','en_reparto') OR delivered_at>=?)", id, new Date(Date.now() - 2 * 864e5).toISOString());
  const open = mine.filter((o) => !o.delivered_at);
  const taken = all("SELECT status,total,created_at FROM orders WHERE seller_id=? AND status NOT IN ('anulado','rechazado') AND created_at>=?", id, new Date(Date.now() - 32 * 864e5).toISOString())
    .filter((o) => localDay(new Date(o.created_at)).slice(0, 7) === today.slice(0, 7));
  const debts = req.user.permissions.clientes ? all(`SELECT * FROM (SELECT ${BALANCE} balance FROM clients c WHERE c.seller_id=?) WHERE balance>0`, id) : [];
  res.json({
    route: open.filter((o) => o.delivery_date <= today).length,
    done: mine.filter((o) => o.delivered_at && localDay(new Date(o.delivered_at)) === today).length,
    late: open.filter((o) => o.delivery_date < today).length,
    ready: open.filter((o) => o.status === 'preparado').length,
    pending: get("SELECT COUNT(*) n FROM orders WHERE seller_id=? AND status='pendiente'", id).n,
    month: taken.reduce((s, o) => s + o.total, 0), orders: taken.length,
    cash: get(`SELECT COALESCE(SUM(amount),0) n FROM payments WHERE ${PENDING}`, id).n,
    goal: get('SELECT goal FROM users WHERE id=?', id).goal,
    visits: req.user.permissions.clientes ? visitList(id).length : 0,
    debtors: debts.length, debt: debts.reduce((s, x) => s + x.balance, 0),
  });
});

r.get('/stats', need('estadisticas'), (req, res) => {
  const days = [7, 30, 90, 365].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const from = new Date(Date.now() - days * 864e5).toISOString();
  const prevFrom = new Date(Date.now() - 2 * days * 864e5).toISOString();
  const own = req.user.own_only ? `AND o.seller_id=${Number(req.user.id)}` : '';
  const costs = !!req.user.permissions.costos;
  const base = `FROM order_items i JOIN orders o ON o.id=i.order_id JOIN products p ON p.id=i.product_id
    JOIN clients c ON c.id=o.client_id JOIN users u ON u.id=o.seller_id
    WHERE o.status IN ('entregado','parcial') AND o.delivered_at>=? ${own}`;
  const group = (col) => all(`SELECT ${col} name, SUM(i.delivered_qty) units, SUM(i.delivered_qty*i.price) sales
    ${costs ? ', SUM(i.delivered_qty*(i.price-i.cost)) profit' : ''} ${base} GROUP BY ${col} HAVING units>0 ORDER BY sales DESC`, from);
  const totals = get(`SELECT COALESCE(SUM(i.delivered_qty*i.price),0) sales, COUNT(DISTINCT o.id) orders ${base}`, from);
  const prev = get(`SELECT COALESCE(SUM(i.delivered_qty*i.price),0) sales ${base} AND o.delivered_at<?`, prevFrom, from);
  const sold = Object.fromEntries(all(`SELECT i.product_id id, SUM(i.delivered_qty) u ${base} GROUP BY i.product_id`, from).map((x) => [x.id, x.u]));
  const stock = all(`SELECT p.id,p.name,p.stock-${RESERVED} available FROM products p WHERE p.active=1`);
  res.json({
    totals: { ...totals, previous: prev.sales },
    products: group('p.name'), categories: group("COALESCE(NULLIF(p.category,''),'Sin categoría')"),
    sellers: group('u.name'), zones: group("COALESCE(NULLIF(c.zone,''),'Sin zona')"), clients: group('c.name'),
    idle: stock.filter((p) => !sold[p.id] && p.available > 0),
    runout: stock.filter((p) => sold[p.id]).map((p) => ({ ...p, days: Math.max(0, Math.floor(p.available / (sold[p.id] / days))) })).sort((a, b) => a.days - b.days),
    lostClients: all(`SELECT c.name, MAX(o.created_at) last FROM clients c JOIN orders o ON o.client_id=c.id
      WHERE o.status!='anulado' ${own} GROUP BY c.id HAVING last<? ORDER BY last`, new Date(Date.now() - 30 * 864e5).toISOString()),
    debts: all(`SELECT * FROM (SELECT c.name, ${BALANCE} balance,
      (SELECT MIN(delivered_at) FROM orders WHERE client_id=c.id AND status IN ('entregado','parcial')) since
      FROM clients c ${req.user.own_only ? `WHERE c.seller_id=${Number(req.user.id)}` : ''}) WHERE balance>0 ORDER BY balance DESC`),
    rejected: all(`SELECT o.id,c.name client,o.status,o.note FROM orders o JOIN clients c ON c.id=o.client_id
      WHERE o.status IN ('rechazado','parcial') AND o.delivered_at>=? ${own}`, from),
  });
});
export default r;
