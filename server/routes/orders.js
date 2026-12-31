import { Router } from 'express';
import { all, get, run, tx, now, settings, localDay } from '../db.js';
import { need, fail, log } from '../auth.js';
import { int } from '../util.js';
import { RESERVED, BALANCE } from './catalog.js';

const r = Router();
const mine = (u) => (u.own_only ? `AND (o.seller_id=${Number(u.id)} OR o.deliverer_id=${Number(u.id)})` : '');

r.get('/orders', need('pedidos'), (req, res) => {
  // Ruta y Reparto solo necesitan lo que está en la calle o por salir, y lo entregado hace poco.
  const street = req.query.calle ? `AND (o.status IN ('aprobado','preparado','en_reparto') OR o.delivered_at>='${new Date(Date.now() - 2 * 864e5).toISOString()}')` : '';
  const orders = all(`SELECT o.*, c.name client, c.zone, c.address, c.phone, c.lat, c.lng, ${req.user.permissions.caja ? BALANCE : 'NULL'} balance, s.name seller, d.name deliverer FROM orders o
    JOIN clients c ON c.id=o.client_id JOIN users s ON s.id=o.seller_id JOIN users d ON d.id=o.deliverer_id
    WHERE 1=1 ${mine(req.user)} ${street} ORDER BY o.id DESC LIMIT 500`);
  const items = all(`SELECT i.order_id,i.product_id,i.id,i.qty,i.price,i.delivered_qty,p.name FROM order_items i JOIN products p ON p.id=i.product_id
    WHERE i.order_id IN (SELECT value FROM json_each(?)) ORDER BY i.id`, JSON.stringify(orders.map((o) => o.id)));
  const by = new Map(orders.map((o) => [o.id, o]));
  for (const o of orders) o.items = [];
  for (const i of items) by.get(i.order_id).items.push(i);
  res.json(orders);
});
// Datos mínimos para armar un pedido, sin exponer costos.
r.get('/orders/options', need('pedidos', 2), (req, res) => {
  const editing = (req.query.edit && canEdit(req, req.query.edit)?.id) || 0;
  const own = req.user.own_only;
  res.json({
    clients: all(`SELECT c.id,c.name,c.phone,l.percent FROM clients c LEFT JOIN price_lists l ON l.id=c.price_list_id
      WHERE c.approved=1 AND c.active=1 ${own ? 'AND c.seller_id=?' : ''} ORDER BY c.name`, ...(own ? [req.user.id] : [])),
    products: all(`SELECT p.id,p.name,p.category,p.unit,p.price,p.stock-${RESERVED}
      +COALESCE((SELECT SUM(qty) FROM order_items WHERE order_id=? AND product_id=p.id),0) available FROM products p WHERE p.active=1 ORDER BY p.name`, editing),
    deliverers: own ? [] : all('SELECT id,name FROM users WHERE active=1 ORDER BY name'),
  });
});
// Lo que el cliente suele llevar, según sus últimos 10 pedidos.
r.get('/orders/usual/:client', need('pedidos', 2), (req, res) => {
  const c = get('SELECT id,seller_id FROM clients WHERE id=?', Number(req.params.client));
  if (!c || (req.user.own_only && c.seller_id !== req.user.id)) fail('Cliente inexistente.', 404);
  const rows = all(`SELECT i.order_id,i.product_id,i.qty FROM order_items i WHERE i.order_id IN
    (SELECT id FROM orders WHERE client_id=? AND status NOT IN ('anulado','rechazado') ORDER BY id DESC LIMIT 10)
    ORDER BY i.order_id DESC, i.id`, c.id);
  const usual = new Map();
  for (const x of rows) {
    const u = usual.get(x.product_id) || { product_id: x.product_id, qty: x.qty, times: 0 };
    u.times += 1; usual.set(x.product_id, u);
  }
  res.json({
    usual: [...usual.values()].sort((a, b) => b.times - a.times),
    last: rows.filter((x) => x.order_id === rows[0].order_id).map(({ product_id, qty }) => ({ product_id, qty })),
  });
});
const canEdit = (req, id) => get(`SELECT * FROM orders o WHERE o.id=? AND o.status='pendiente' ${mine(req.user)}`, Number(id));
// `req` aporta usuario y datos. `source: 'cliente'` es un pedido hecho desde el link público.
export function saveOrder(req, old) {
  const cfg = settings(), b = req.body;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(b.delivery_date) ? b.delivery_date : localDay();
  const items = Array.isArray(b.items) ? b.items : [];
  if (!items.length) fail('Agregá al menos un producto.');
  if (new Set(items.map((i) => Number(i.product_id))).size !== items.length) fail('Hay un producto repetido.');
  const discount = Number(b.discount || 0), limit = req.user.own_only ? Number(cfg.max_discount) : 90;
  if (!(discount >= 0 && discount <= limit)) fail(`El descuento puede ser de hasta ${limit}%.`);
  const comment = String(b.comment || '').trim().slice(0, 300);
  const c = get(`SELECT c.*, l.percent, ${BALANCE} balance FROM clients c LEFT JOIN price_lists l ON l.id=c.price_list_id WHERE c.id=?`, Number(b.client_id));
  if (!c || !c.approved || (req.user.own_only && c.seller_id !== req.user.id)) fail('Elegí un cliente aprobado.');
  // Al editar se libera primero lo que el propio pedido tenía reservado.
  if (old) run('DELETE FROM order_items WHERE order_id=?', old.id);
  const lines = items.map((i) => {
    const qty = int(i.qty, 'Cantidad', 1);
    const p = get(`SELECT p.*, p.stock-${RESERVED} available FROM products p WHERE p.id=? AND p.active=1`, Number(i.product_id)) || fail('Elegí un producto.');
    if (qty > p.available && cfg.allow_no_stock !== '1') fail(`No alcanza el stock de ${p.name}: quedan ${p.available}.`);
    return { p, qty, price: Math.round(Math.round(p.price * (1 + (c.percent || 0) / 100)) * (1 - discount / 100)) };
  });
  const total = lines.reduce((s, l) => s + l.qty * l.price, 0);
  if (c.credit_limit && c.balance + total > c.credit_limit) fail('El pedido supera el límite de crédito del cliente.');
  let id = old?.id;
  if (old) run('UPDATE orders SET client_id=?,delivery_date=?,total=?,discount=?,comment=? WHERE id=?', c.id, date, total, discount, comment, id);
  else id = Number(run('INSERT INTO orders(client_id,seller_id,deliverer_id,status,created_at,delivery_date,total,discount,comment,source) VALUES(?,?,?,?,?,?,?,?,?,?)',
    c.id, req.user.id, req.user.id, cfg.require_approval === '1' || req.source ? 'pendiente' : 'aprobado', now(), date, total, discount, comment, req.source || 'vendedor').lastInsertRowid);
  for (const l of lines) run('INSERT INTO order_items(order_id,product_id,qty,price,cost) VALUES(?,?,?,?,?)', id, l.p.id, l.qty, l.price, l.p.cost);
  if (req.source) log(null, `${c.name} hizo el pedido #${id} desde su link`);
  else log(req.user.id, `${old ? 'Modificó' : 'Cargó'} el pedido #${id}`);
  return id;
}
r.post('/orders', need('pedidos', 2), (req, res) => res.json({ id: tx(() => saveOrder(req)) }));
r.put('/orders/:id', need('pedidos', 2), (req, res) => res.json({
  id: tx(() => saveOrder(req, canEdit(req, req.params.id) || fail('Solo se pueden modificar pedidos pendientes.', 409))),
}));

const move = (p, qty, reason, user, order) => {
  run('UPDATE products SET stock=stock+? WHERE id=?', qty, p);
  run('INSERT INTO stock_moves(product_id,qty,reason,user_id,order_id,at) VALUES(?,?,?,?,?,?)', p, qty, reason, user, order, now());
};
// pendiente → aprobado → preparado → en_reparto → entregado | parcial | rechazado
const FLOW = { aprobado: ['pendiente'], preparado: ['aprobado'], en_reparto: ['preparado'],
  entregado: ['en_reparto'], parcial: ['en_reparto'], rechazado: ['en_reparto'], anulado: ['pendiente', 'aprobado', 'preparado'] };

r.post('/orders/:id/status', need('pedidos', 2), (req, res) => {
  const to = req.body.status;
  tx(() => {
    const o = get(`SELECT * FROM orders o WHERE o.id=? ${mine(req.user)}`, Number(req.params.id)) || fail('Pedido inexistente.', 404);
    if (!FLOW[to]?.includes(o.status)) fail('El pedido ya no está en ese estado. Actualizá la lista.', 409);
    if (req.user.own_only && ['aprobado', 'anulado'].includes(to)) fail('Aprobar o anular lo hace administración.', 403);
    const items = all('SELECT i.*,p.name,p.stock FROM order_items i JOIN products p ON p.id=i.product_id WHERE order_id=?', o.id);
    if (to === 'preparado') for (const i of items) {
      if (i.stock < i.qty && settings().allow_no_stock !== '1') fail(`No hay stock suficiente de ${i.name}.`);
      move(i.product_id, -i.qty, `Preparación del pedido #${o.id}`, req.user.id, o.id);
    }
    if (to === 'anulado' && o.status === 'preparado')
      for (const i of items) move(i.product_id, i.qty, `Anulación del pedido #${o.id}`, req.user.id, o.id);
    if (['entregado', 'parcial', 'rechazado'].includes(to)) {
      let total = 0, delivered = 0, ordered = 0;
      for (const i of items) {
        const d = to === 'entregado' ? i.qty : to === 'rechazado' ? 0 : int(req.body.delivered?.[i.id] ?? 0, 'Entregado');
        if (d > i.qty) fail('No se puede entregar más de lo pedido.');
        delivered += d; ordered += i.qty; total += d * i.price;
        run('UPDATE order_items SET delivered_qty=? WHERE id=?', d, i.id);
        if (d < i.qty) move(i.product_id, i.qty - d, `Devuelto del pedido #${o.id}`, req.user.id, o.id);
      }
      if (to === 'parcial' && (!delivered || delivered === ordered)) fail('En una entrega parcial tiene que quedar algo sin entregar.');
      run('UPDATE orders SET total=?, delivered_at=? WHERE id=?', total, now(), o.id);
    }
    const pay = req.body.payment;
    if (pay && ['entregado', 'parcial'].includes(to)) {
      if (!req.user.permissions.caja) fail('Tu rol no puede registrar cobros.', 403);
      const amount = int(pay.amount, 'Importe', 1);
      if (!settings().payment_methods.split(',').map((s) => s.trim()).includes(pay.method)) fail('Ese medio de pago no está habilitado.');
      run('INSERT INTO payments(client_id,order_id,user_id,amount,method,at) VALUES(?,?,?,?,?,?)', o.client_id, o.id, req.user.id, amount, pay.method, now());
    }
    run('UPDATE orders SET status=?, note=? WHERE id=?', to, String(req.body.note || o.note || '').slice(0, 200), o.id);
    log(req.user.id, `Pasó el pedido #${o.id} a ${to.replace('_', ' ')}`);
  });
  res.json({ ok: true });
});
r.post('/orders/:id/assign', need('pedidos', 2), (req, res) => {
  if (req.user.own_only) fail('Reasignar lo hace administración.', 403);
  const d = get('SELECT * FROM users WHERE id=? AND active=1', Number(req.body.deliverer_id)) || fail('Elegí un usuario activo.');
  const ch = run("UPDATE orders SET deliverer_id=? WHERE id=? AND status IN ('pendiente','aprobado','preparado','en_reparto')", d.id, Number(req.params.id));
  if (!ch.changes) fail('Ese pedido ya está cerrado.', 409);
  log(req.user.id, `Reasignó el pedido #${Number(req.params.id)} a ${d.name}`);
  res.json({ ok: true });
});
export default r;
