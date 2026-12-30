import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { all, get, run, tx, settings, localDay } from '../db.js';
import { need, fail, log, isDemo } from '../auth.js';
import { RESERVED } from './catalog.js';
import { saveOrder } from './orders.js';

// Parte pública: el cliente entra con su link, sin cuenta. Solo ve su catálogo, sus precios y los pedidos hechos por él mismo.
export const shop = Router();
const hits = new Map();
function limit(key, max, ms) {
  const now = Date.now(), h = hits.get(key);
  if (hits.size > 5000) for (const [k, v] of hits) if (v.until < now) hits.delete(k);
  if (!h || h.until < now) return void hits.set(key, { n: 1, until: now + ms });
  if (++h.n > max) fail('Demasiados intentos. Esperá unos minutos.', 429);
}
shop.use((req, _res, next) => {
  limit(`ip|${req.ip}`, 120, 60000);
  const token = String(req.get('X-Shop-Token') || '');
  const c = settings().shop === '1' && token.length >= 6 && get(`SELECT c.*,l.percent FROM clients c LEFT JOIN price_lists l ON l.id=c.price_list_id
    WHERE c.token=? AND c.approved=1 AND c.active=1`, token);
  if (!c) fail('Este link no está activo. Pedile uno nuevo a tu vendedor.', 404);
  req.client = c;
  next();
});
const orders = (id) => {
  const rows = all("SELECT id,status,created_at,delivery_date,total FROM orders WHERE client_id=? AND source='cliente' ORDER BY id DESC LIMIT 5", id);
  return rows.map((o) => ({ ...o, items: all('SELECT i.product_id,i.qty,i.price,p.name FROM order_items i JOIN products p ON p.id=i.product_id WHERE i.order_id=?', o.id) }));
};
const LOW = 10;
shop.get('/', (req, res) => {
  const c = req.client, free = settings().allow_no_stock === '1';
  const seller = get('SELECT name FROM users WHERE id=? AND active=1', c.seller_id);
  res.json({
    business: settings().business, client: c.name, seller: seller?.name || null, today: localDay(), demo: isDemo(),
    // El stock exacto no se publica: solo si hay, y cuánto queda cuando es poco.
    products: all(`SELECT p.id,p.name,p.category,p.unit,p.price,p.stock-${RESERVED} available FROM products p WHERE p.active=1 ORDER BY p.name`)
      .map(({ available, price, ...p }) => ({ ...p, price: Math.round(price * (1 + (c.percent || 0) / 100)), max: free ? 999 : Math.max(0, Math.min(available, 999)) <= LOW ? Math.max(0, available) : null })),
    orders: orders(c.id),
  });
});
shop.post('/orders', (req, res) => {
  const c = req.client, b = req.body;
  limit(`order|${c.id}`, 10, 3600000);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(b.delivery_date) ? b.delivery_date : localDay(new Date(Date.now() + 864e5));
  if (date < localDay()) fail('Elegí una fecha de entrega desde hoy.');
  if ((Array.isArray(b.items) ? b.items : []).some((i) => Number(i.qty) > 999)) fail('La cantidad máxima por producto es 999.');
  if (get("SELECT COUNT(*) n FROM orders WHERE client_id=? AND source='cliente' AND status='pendiente'", c.id).n >= 5) fail('Ya tenés 5 pedidos esperando confirmación. Hablá con tu vendedor para sumar otro.');
  const seller = get('SELECT id FROM users WHERE id=? AND active=1', c.seller_id) || get('SELECT id FROM users WHERE role_id=1 AND active=1 ORDER BY id');
  // Los datos sensibles (cliente, vendedor, descuento, estado) los fija el servidor.
  const id = tx(() => saveOrder({ source: 'cliente', user: { id: seller.id, own_only: 0 }, body: { client_id: c.id, items: b.items, delivery_date: date, comment: b.comment, discount: 0 } }));
  res.json({ id, orders: orders(c.id) });
});

// Parte interna: crear, cambiar o apagar el link de un cliente.
export const links = Router();
links.post('/clients/:id/link', need('clientes', 2), (req, res) => {
  const c = get('SELECT * FROM clients WHERE id=?', Number(req.params.id));
  if (!c || (req.user.own_only && c.seller_id !== req.user.id)) fail('Cliente inexistente.', 404);
  const action = req.body.action;
  if (action === 'off') {
    run('UPDATE clients SET token=NULL WHERE id=?', c.id);
    log(req.user.id, `Desactivó el link de pedidos de ${c.name}`);
    return res.json({ token: null });
  }
  if (settings().shop !== '1') fail('Los pedidos por link están desactivados en Configuración.');
  if (!c.approved) fail('Primero hay que aprobar al cliente.');
  if (!c.token || action === 'renew') {
    // En la demo cada instancia tiene su memoria: el link tiene que ser siempre el mismo.
    c.token = isDemo() ? `demo-${c.id}` : randomBytes(24).toString('base64url');
    run('UPDATE clients SET token=? WHERE id=?', c.token, c.id);
    log(req.user.id, `Creó un link de pedidos para ${c.name}`);
  }
  res.json({ token: c.token });
});
