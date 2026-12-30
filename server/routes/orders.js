import { Router } from 'express';
import { all, get, run, tx, now, settings, localDay } from '../db.js';
import { need, fail, log } from '../auth.js';
import { int } from '../util.js';
import { RESERVED, BALANCE } from './catalog.js';

const r = Router();
const mine = (u) => (u.own_only ? `AND (o.seller_id=${Number(u.id)} OR o.deliverer_id=${Number(u.id)})` : '');

r.get('/orders', need('pedidos'), (req, res) => {
  const orders = all(`SELECT o.*, c.name client, c.zone, c.address, s.name seller, d.name deliverer FROM orders o
    JOIN clients c ON c.id=o.client_id JOIN users s ON s.id=o.seller_id JOIN users d ON d.id=o.deliverer_id
    WHERE 1=1 ${mine(req.user)} ORDER BY o.id DESC LIMIT 500`);
  const items = all(`SELECT i.order_id,i.id,i.qty,i.price,i.delivered_qty,p.name FROM order_items i JOIN products p ON p.id=i.product_id`);
  for (const o of orders) o.items = items.filter((i) => i.order_id === o.id);
  res.json(orders);
});
// Datos mínimos para armar un pedido, sin exponer costos.
r.get('/orders/options', need('pedidos', 2), (req, res) => {
  const own = req.user.own_only;
  res.json({
    clients: all(`SELECT c.id,c.name,l.percent FROM clients c LEFT JOIN price_lists l ON l.id=c.price_list_id
      WHERE c.approved=1 AND c.active=1 ${own ? 'AND c.seller_id=?' : ''} ORDER BY c.name`, ...(own ? [req.user.id] : [])),
    products: all(`SELECT p.id,p.name,p.category,p.unit,p.price,p.stock-${RESERVED} available FROM products p WHERE p.active=1 ORDER BY p.name`),
    deliverers: own ? [] : all('SELECT id,name FROM users WHERE active=1 ORDER BY name'),
  });
});
r.post('/orders', need('pedidos', 2), (req, res) => {
  const cfg = settings();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.body.delivery_date) ? req.body.delivery_date : localDay();
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (!items.length) fail('Agregá al menos un producto.');
  if (new Set(items.map((i) => Number(i.product_id))).size !== items.length) fail('Hay un producto repetido.');
  tx(() => {
    const c = get(`SELECT c.*, l.percent, ${BALANCE} balance FROM clients c LEFT JOIN price_lists l ON l.id=c.price_list_id WHERE c.id=?`, Number(req.body.client_id));
    if (!c || !c.approved || (req.user.own_only && c.seller_id !== req.user.id)) fail('Elegí un cliente aprobado.');
    const lines = items.map((i) => {
      const qty = int(i.qty, 'Cantidad', 1);
      const p = get(`SELECT p.*, p.stock-${RESERVED} available FROM products p WHERE p.id=? AND p.active=1`, Number(i.product_id)) || fail('Elegí un producto.');
      if (qty > p.available && cfg.allow_no_stock !== '1') fail(`No alcanza el stock de ${p.name}: quedan ${p.available}.`);
      return { p, qty, price: Math.round(p.price * (1 + (c.percent || 0) / 100)) };
    });
    const total = lines.reduce((s, l) => s + l.qty * l.price, 0);
    if (c.credit_limit && c.balance + total > c.credit_limit) fail('El pedido supera el límite de crédito del cliente.');
    const status = cfg.require_approval === '1' ? 'pendiente' : 'aprobado';
    const id = run('INSERT INTO orders(client_id,seller_id,deliverer_id,status,created_at,delivery_date,total) VALUES(?,?,?,?,?,?,?)',
      c.id, req.user.id, req.user.id, status, now(), date, total).lastInsertRowid;
    for (const l of lines)
      run('INSERT INTO order_items(order_id,product_id,qty,price,cost) VALUES(?,?,?,?,?)', id, l.p.id, l.qty, l.price, l.p.cost);
    log(req.user.id, `Cargó el pedido #${id}`);
  });
  res.json({ ok: true });
});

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
