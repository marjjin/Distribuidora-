import { Router } from 'express';
import { all, get, run, now, localDay } from '../db.js';
import { need, fail, log } from '../auth.js';
import { text } from '../util.js';

const r = Router();
const DAY = 864e5;
const daysSince = (iso) => Math.floor((Date.now() - new Date(iso)) / DAY);

// Clientes propios que ya deberían haber vuelto a comprar, según su frecuencia.
export function visitList(userId) {
  const orders = all(`SELECT client_id,status,created_at FROM orders WHERE status NOT IN ('anulado','rechazado')
    AND client_id IN (SELECT id FROM clients WHERE seller_id=?) ORDER BY created_at`, userId);
  const visits = new Map(all('SELECT client_id,MAX(at) at FROM visits GROUP BY client_id').map((v) => [v.client_id, v.at]));
  const rows = [];
  for (const c of all('SELECT id,name,address,zone,phone,lat,lng FROM clients WHERE seller_id=? AND approved=1 AND active=1', userId)) {
    const mine = orders.filter((o) => o.client_id === c.id);
    if (mine.some((o) => ['pendiente', 'aprobado', 'preparado', 'en_reparto'].includes(o.status))) continue;
    if (visits.has(c.id) && daysSince(visits.get(c.id)) < 5) continue;
    const last = mine.at(-1)?.created_at;
    const every = mine.length > 1 ? Math.max(1, Math.round((new Date(last) - new Date(mine[0].created_at)) / DAY / (mine.length - 1))) : null;
    const days = last ? daysSince(last) : null;
    if (last && days < Math.max(7, every ?? 14)) continue;
    rows.push({ ...c, days, every, late: last ? days - (every ?? 14) : 0 });
  }
  return rows.sort((a, b) => b.late - a.late);
}
r.get('/visits', need('clientes'), (req, res) => res.json(visitList(req.user.id)));
r.post('/visits', need('clientes', 2), (req, res) => {
  const c = get('SELECT * FROM clients WHERE id=?', Number(req.body.client_id));
  if (!c || (req.user.own_only && c.seller_id !== req.user.id)) fail('Cliente inexistente.', 404);
  run('INSERT INTO visits(client_id,user_id,reason,at) VALUES(?,?,?,?)', c.id, req.user.id, text(req.body.reason, 'Motivo'), now());
  log(req.user.id, `Visitó a ${c.name} sin venta`);
  res.json({ ok: true });
});

// Ventas de quien está conectado. Vendido = pedidos tomados; comisión = lo efectivamente entregado en el mes.
r.get('/sales', need('pedidos'), (req, res) => {
  const id = req.user.id, days = Number(req.query.days) === 30 ? 30 : 7;
  const month = localDay().slice(0, 7);
  const rows = all(`SELECT id,total,client_id,created_at FROM orders WHERE seller_id=? AND status NOT IN ('anulado','rechazado') AND created_at>=?`,
    id, new Date(Date.now() - 62 * DAY).toISOString()).map((o) => ({ ...o, day: localDay(new Date(o.created_at)) }));
  const list = Array.from({ length: days }, (_, i) => localDay(new Date(Date.now() - (days - 1 - i) * DAY)));
  const before = localDay(new Date(Date.now() - (2 * days - 1) * DAY));
  const now_ = rows.filter((o) => o.day >= list[0]);
  const sum = (x) => x.reduce((s, o) => s + o.total, 0);
  const delivered = all("SELECT total,delivered_at FROM orders WHERE seller_id=? AND status IN ('entregado','parcial') AND delivered_at>=?", id, new Date(Date.now() - 32 * DAY).toISOString())
    .filter((o) => localDay(new Date(o.delivered_at)).startsWith(month));
  const u = get('SELECT goal,commission FROM users WHERE id=?', id);
  const ids = now_.map((o) => o.id);
  res.json({
    days: list.map((day) => ({ day, total: sum(now_.filter((o) => o.day === day)), orders: now_.filter((o) => o.day === day).length })),
    total: sum(now_), orders: now_.length, clients: new Set(now_.map((o) => o.client_id)).size,
    previous: sum(rows.filter((o) => o.day >= before && o.day < list[0])),
    month: sum(rows.filter((o) => o.day.startsWith(month))), goal: u.goal,
    commission: u.commission, earned: Math.round(sum(delivered) * u.commission / 100),
    products: ids.length ? all(`SELECT p.name,SUM(i.qty) units,SUM(i.qty*i.price) total FROM order_items i JOIN products p ON p.id=i.product_id
      WHERE i.order_id IN (${ids.map(Number).join(',')}) GROUP BY p.id ORDER BY total DESC LIMIT 5`) : [],
  });
});

r.get('/clients/:id/account', need('clientes'), (req, res) => {
  const c = get('SELECT * FROM clients WHERE id=?', Number(req.params.id));
  if (!c || (req.user.own_only && c.seller_id !== req.user.id)) fail('Cliente inexistente.', 404);
  const moves = [
    ...all("SELECT id,total amount,delivered_at at,'entrega' kind FROM orders WHERE client_id=? AND status IN ('entregado','parcial') ORDER BY delivered_at DESC LIMIT 12", c.id),
    ...(req.user.permissions.caja ? all("SELECT id,-amount amount,at,method kind FROM payments WHERE client_id=? AND voided_by IS NULL ORDER BY at DESC LIMIT 12", c.id) : []),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12);
  res.json({ moves, visit: get('SELECT reason,at FROM visits WHERE client_id=? ORDER BY id DESC LIMIT 1', c.id) || null });
});
export default r;
