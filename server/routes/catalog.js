import { Router } from 'express';
import { all, get, run, tx, now, settings } from '../db.js';
import { need, fail, log } from '../auth.js';
import { int, text, point } from '../util.js';

const r = Router();
export const RESERVED = `COALESCE((SELECT SUM(i.qty) FROM order_items i JOIN orders o ON o.id=i.order_id
  WHERE i.product_id=p.id AND o.status IN ('pendiente','aprobado')),0)`;

r.get('/products', need('productos'), (req, res) => {
  const rows = all(`SELECT p.*, ${RESERVED} reserved, s.name supplier FROM products p LEFT JOIN suppliers s ON s.id=p.supplier_id ORDER BY p.active DESC, p.name`);
  if (!req.user.permissions.costos) rows.forEach((p) => delete p.cost);
  if (!req.user.permissions.compras) rows.forEach((p) => { delete p.supplier_id; delete p.supplier; });
  res.json(rows);
});
function productBody(req, old) {
  const b = req.body;
  return [text(b.name, 'Nombre'), String(b.sku || '').trim(), String(b.category || '').trim(), text(b.unit, 'Unidad'),
    req.user.permissions.costos === 2 ? int(b.cost, 'Costo') : old?.cost ?? 0,
    int(b.price, 'Precio'), int(b.min_stock, 'Stock mínimo'), b.active === false ? 0 : 1,
    req.user.permissions.compras === 2 && 'supplier_id' in b ? get('SELECT id FROM suppliers WHERE id=?', Number(b.supplier_id))?.id ?? null : old?.supplier_id ?? null];
}
r.post('/products', need('productos', 2), (req, res) => {
  const b = productBody(req);
  run('INSERT INTO products(name,sku,category,unit,cost,price,min_stock,active,supplier_id) VALUES(?,?,?,?,?,?,?,?,?)', ...b);
  log(req.user.id, `Cargó el producto ${b[0]}`);
  res.json({ ok: true });
});
r.put('/products/:id', need('productos', 2), (req, res) => {
  const old = get('SELECT * FROM products WHERE id=?', Number(req.params.id)) || fail('Producto inexistente.', 404);
  const b = productBody(req, old);
  run('UPDATE products SET name=?,sku=?,category=?,unit=?,cost=?,price=?,min_stock=?,active=?,supplier_id=? WHERE id=?', ...b, old.id);
  log(req.user.id, `Modificó el producto ${b[0]}`);
  res.json({ ok: true });
});

// Stock físico del depósito: lo preparado ya se descontó; lo reservado todavía está.
r.get('/stock', need('stock'), (req, res) => res.json(all(`SELECT p.id,p.name,p.sku,p.category,p.unit,p.active,p.stock,p.min_stock,${RESERVED} reserved
  ${req.user.permissions.costos ? ',p.cost' : ''} FROM products p WHERE p.active=1 OR p.stock!=0 ORDER BY p.name`)));
r.get('/stock/moves', need('stock'), (_req, res) => res.json(all(`SELECT m.*,p.name product,u.name user FROM stock_moves m
  JOIN products p ON p.id=m.product_id JOIN users u ON u.id=m.user_id ORDER BY m.id DESC LIMIT 100`)));
r.post('/stock/moves', need('stock', 2), (req, res) => {
  const qty = Number(req.body.qty);
  if (!Number.isSafeInteger(qty) || !qty) fail('Ingresá una cantidad distinta de cero.');
  const reason = text(req.body.reason, 'Motivo');
  tx(() => {
    const p = get('SELECT * FROM products WHERE id=?', Number(req.body.product_id)) || fail('Elegí un producto.');
    if (p.stock + qty < 0 && settings().allow_no_stock !== '1') fail('El stock no puede quedar en negativo.');
    run('UPDATE products SET stock=stock+? WHERE id=?', qty, p.id);
    run('INSERT INTO stock_moves(product_id,qty,reason,user_id,at) VALUES(?,?,?,?,?)', p.id, qty, reason, req.user.id, now());
  });
  res.json({ ok: true });
});

export const BALANCE = `(COALESCE((SELECT SUM(total) FROM orders WHERE client_id=c.id AND status IN ('entregado','parcial')),0)
  - COALESCE((SELECT SUM(amount) FROM payments WHERE client_id=c.id AND voided_by IS NULL),0))`;

r.get('/clients', need('clientes'), (req, res) => {
  const own = req.user.own_only;
  res.json({
    clients: all(`SELECT c.*, ${BALANCE} balance, l.name price_list, u.name seller FROM clients c
      LEFT JOIN price_lists l ON l.id=c.price_list_id LEFT JOIN users u ON u.id=c.seller_id
      ${own ? 'WHERE c.seller_id=?' : ''} ORDER BY c.approved, c.name`, ...(own ? [req.user.id] : [])).map(({ token, ...c }) => ({ ...c, linked: !!token })),
    lists: all('SELECT * FROM price_lists ORDER BY id'),
  });
});
const canApprove = (u) => !u.own_only;
function clientBody(req, old) {
  const b = req.body;
  const list = get('SELECT id FROM price_lists WHERE id=?', Number(b.price_list_id) || 1) || fail('Elegí una lista de precios.');
  return {
    base: [text(b.name, 'Nombre'), String(b.phone || ''), String(b.address || ''), String(b.zone || '').trim()],
    // Lista de precios, crédito y aprobación son decisiones de administración.
    managed: canApprove(req.user)
      ? [list.id, int(b.credit_limit || 0, 'Límite de crédito'), b.approved ? 1 : 0]
      : [old?.price_list_id ?? 1, old?.credit_limit ?? 0, old?.approved ?? (settings().new_client_approval === '1' ? 0 : 1)],
  };
}
r.post('/clients', need('clientes', 2), (req, res) => {
  const b = clientBody(req);
  run('INSERT INTO clients(name,phone,address,zone,price_list_id,credit_limit,approved,seller_id) VALUES(?,?,?,?,?,?,?,?)', ...b.base, ...b.managed, req.user.id);
  log(req.user.id, `Cargó el cliente ${b.base[0]}`);
  res.json({ ok: true });
});
r.put('/clients/:id', need('clientes', 2), (req, res) => {
  const old = get('SELECT * FROM clients WHERE id=?', Number(req.params.id));
  if (!old || (req.user.own_only && old.seller_id !== req.user.id)) fail('Cliente inexistente.', 404);
  const b = clientBody(req, old);
  run('UPDATE clients SET name=?,phone=?,address=?,zone=?,price_list_id=?,credit_limit=?,approved=? WHERE id=?', ...b.base, ...b.managed, old.id);
  log(req.user.id, `Modificó el cliente ${b.base[0]}`);
  res.json({ ok: true });
});
// Puede marcarla quien atiende al cliente o quien le lleva un pedido.
r.post('/clients/:id/location', need('pedidos', 2), (req, res) => {
  const c = get('SELECT * FROM clients WHERE id=?', Number(req.params.id));
  const allowed = c && (!req.user.own_only || c.seller_id === req.user.id
    || get("SELECT 1 FROM orders WHERE client_id=? AND deliverer_id=? AND status IN ('aprobado','preparado','en_reparto')", c.id, req.user.id));
  if (!allowed) fail('Cliente inexistente.', 404);
  run('UPDATE clients SET lat=?,lng=? WHERE id=?', ...point(req.body), c.id);
  log(req.user.id, `Marcó la ubicación de ${c.name}`);
  res.json({ ok: true });
});
r.post('/price-lists', need('configuracion', 2), (req, res) => {
  const percent = Number(req.body.percent);
  if (!Number.isFinite(percent) || percent <= -100) fail('Revisá el porcentaje.');
  run('INSERT INTO price_lists(name,percent) VALUES(?,?)', text(req.body.name, 'Nombre de la lista'), percent);
  res.json({ ok: true });
});
export default r;
