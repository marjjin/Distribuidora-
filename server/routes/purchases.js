import { Router } from 'express';
import { all, get, run, tx, now, settings, localDay } from '../db.js';
import { need, fail, log } from '../auth.js';
import { int, text } from '../util.js';
import { RESERVED } from './catalog.js';
import { applyPrices } from './prices.js';

const r = Router();
const OWED = `(COALESCE((SELECT SUM(total) FROM purchases WHERE supplier_id=s.id AND voided_at IS NULL),0)
  -COALESCE((SELECT SUM(amount) FROM supplier_payments WHERE supplier_id=s.id AND voided_at IS NULL),0))`;
const supplier = (id) => get('SELECT * FROM suppliers WHERE id=?', Number(id)) || fail('Elegí un proveedor.');
const method = (m) => (settings().payment_methods.split(',').map((x) => x.trim()).includes(m) ? m : fail('Ese medio de pago no está habilitado.'));
const optional = (v) => String(v || '').trim().slice(0, 200);

r.get('/suppliers', need('compras'), (_req, res) => res.json(all(`SELECT s.*,${OWED} balance,(SELECT COUNT(*) FROM products WHERE supplier_id=s.id AND active=1) products FROM suppliers s ORDER BY s.name`)));
const body = (b) => [text(b.name, 'Nombre'), optional(b.phone), optional(b.note)];
r.post('/suppliers', need('compras', 2), (req, res) => {
  const b = body(req.body);
  const id = Number(run('INSERT INTO suppliers(name,phone,note) VALUES(?,?,?)', ...b).lastInsertRowid);
  log(req.user.id, `Cargó el proveedor ${b[0]}`);
  res.json({ id });
});
r.put('/suppliers/:id', need('compras', 2), (req, res) => {
  const s = supplier(req.params.id), b = body(req.body);
  run('UPDATE suppliers SET name=?,phone=?,note=? WHERE id=?', ...b, s.id);
  log(req.user.id, `Modificó el proveedor ${b[0]}`);
  res.json({ ok: true });
});
r.get('/suppliers/:id/account', need('compras'), (req, res) => {
  const s = supplier(req.params.id);
  res.json([
    ...all("SELECT id,total amount,at,date,number,'compra' kind,voided_at FROM purchases WHERE supplier_id=? ORDER BY id DESC LIMIT 20", s.id),
    ...all("SELECT id,-amount amount,at,method,'pago' kind,voided_at FROM supplier_payments WHERE supplier_id=? ORDER BY id DESC LIMIT 20", s.id),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20));
});
const pay = (user, s, amount, m) => {
  run('INSERT INTO supplier_payments(supplier_id,user_id,amount,method,at) VALUES(?,?,?,?,?)', s.id, user, amount, method(m), now());
  log(user, `Registró un pago a ${s.name}`);
};
r.post('/suppliers/:id/payments', need('compras', 2), (req, res) => {
  tx(() => pay(req.user.id, supplier(req.params.id), int(req.body.amount, 'Importe', 1), req.body.method));
  res.json({ ok: true });
});
r.post('/supplier-payments/:id/void', need('compras', 2), (req, res) => {
  if (!run('UPDATE supplier_payments SET voided_at=? WHERE id=? AND voided_at IS NULL', now(), Number(req.params.id)).changes) fail('Ese pago ya fue anulado.', 409);
  log(req.user.id, `Anuló el pago a proveedor #${Number(req.params.id)}`);
  res.json({ ok: true });
});

r.get('/purchases', need('compras'), (_req, res) => {
  const items = all('SELECT i.*,p.name FROM purchase_items i JOIN products p ON p.id=i.product_id WHERE i.purchase_id IN (SELECT id FROM purchases ORDER BY id DESC LIMIT 200)');
  res.json(all(`SELECT c.*,s.name supplier,u.name user FROM purchases c JOIN suppliers s ON s.id=c.supplier_id JOIN users u ON u.id=c.user_id ORDER BY c.id DESC LIMIT 200`)
    .map((c) => ({ ...c, items: items.filter((i) => i.purchase_id === c.id) })));
});
r.get('/purchases/options', need('compras', 2), (_req, res) => res.json({
  suppliers: all('SELECT id,name FROM suppliers ORDER BY name'),
  products: all(`SELECT p.id,p.name,p.unit,p.cost,p.price,p.stock,p.min_stock,p.supplier_id,p.stock-${RESERVED} available,
    COALESCE((SELECT SUM(i.delivered_qty) FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.product_id=p.id AND o.delivered_at>=?),0) sold
    FROM products p WHERE p.active=1 ORDER BY p.name`, new Date(Date.now() - 30 * 864e5).toISOString()),
}));
// Precio que conserva la misma ganancia porcentual con el costo nuevo, redondeado a $ 100.
export const suggested = (price, oldCost, cost) => (oldCost > 0 ? Math.max(10000, Math.round((price * cost) / oldCost / 10000) * 10000) : price);

r.post('/purchases', need('compras', 2), (req, res) => {
  const b = req.body, items = Array.isArray(b.items) ? b.items : [];
  if (!items.length) fail('Agregá al menos un producto.');
  if (new Set(items.map((i) => Number(i.product_id))).size !== items.length) fail('Hay un producto repetido.');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? b.date : localDay();
  if (date > localDay()) fail('La fecha de la compra no puede ser futura.');
  const reprice = Array.isArray(b.reprice) ? b.reprice.map(Number) : [];
  if (reprice.length && req.user.permissions.productos !== 2) fail('Tu rol no puede modificar precios.', 403);
  res.json(tx(() => {
    const s = supplier(b.supplier_id);
    const lines = items.map((i) => ({ p: get('SELECT * FROM products WHERE id=?', Number(i.product_id)) || fail('Elegí un producto.'), qty: int(i.qty, 'Cantidad', 1), cost: int(i.cost, 'Costo', 1) }));
    const total = lines.reduce((x, l) => x + l.qty * l.cost, 0);
    const paid = b.paid ? int(b.paid, 'Pago', 1) : 0;
    if (paid > total) fail('El pago no puede superar el total de la compra.');
    const id = Number(run('INSERT INTO purchases(supplier_id,user_id,date,number,total,at) VALUES(?,?,?,?,?,?)', s.id, req.user.id, date, optional(b.number), total, now()).lastInsertRowid);
    for (const { p, qty, cost } of lines) {
      run('INSERT INTO purchase_items(purchase_id,product_id,qty,cost) VALUES(?,?,?,?)', id, p.id, qty, cost);
      run('UPDATE products SET stock=stock+?,supplier_id=COALESCE(supplier_id,?) WHERE id=?', qty, s.id, p.id);
      run('INSERT INTO stock_moves(product_id,qty,reason,user_id,at) VALUES(?,?,?,?,?)', p.id, qty, `Compra #${id} a ${s.name}`, req.user.id, now());
    }
    const changes = lines.filter((l) => l.cost !== l.p.cost).map(({ p, cost }) => ({ id: p.id, name: p.name, category: p.category, old_cost: p.cost, cost, old_price: p.price, price: reprice.includes(p.id) ? suggested(p.price, p.cost, cost) : p.price }));
    if (changes.length) applyPrices(req.user.id, `Compra #${id} a ${s.name}`, changes);
    if (paid) pay(req.user.id, s, paid, b.method);
    log(req.user.id, `Cargó la compra #${id} a ${s.name}`);
    return { id, total, repriced: changes.filter((c) => c.price !== c.old_price).length };
  }));
});
r.post('/purchases/:id/void', need('compras', 2), (req, res) => {
  tx(() => {
    const c = get('SELECT * FROM purchases WHERE id=? AND voided_at IS NULL', Number(req.params.id)) || fail('Esa compra ya fue anulada.', 409);
    for (const i of all('SELECT i.*,p.name,p.stock FROM purchase_items i JOIN products p ON p.id=i.product_id WHERE purchase_id=?', c.id)) {
      if (i.stock < i.qty) fail(`No se puede anular: de ${i.name} ya quedan menos unidades que las compradas.`);
      run('UPDATE products SET stock=stock-? WHERE id=?', i.qty, i.product_id);
      run('INSERT INTO stock_moves(product_id,qty,reason,user_id,at) VALUES(?,?,?,?,?)', i.product_id, -i.qty, `Anulación de la compra #${c.id}`, req.user.id, now());
    }
    run('UPDATE purchases SET voided_at=? WHERE id=?', now(), c.id);
    log(req.user.id, `Anuló la compra #${c.id}`);
  });
  res.json({ ok: true });
});
export default r;
