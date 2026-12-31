import { Router } from 'express';
import { all, get, localDay } from '../db.js';
import { need } from '../auth.js';
import { BALANCE, RESERVED } from './catalog.js';

const r = Router();
const DAY = 864e5;
// Períodos en días completos y tramos parejos: así cada tramo se compara contra otro igual.
const PERIODS = { 7: 1, 30: 1, 91: 7, 182: 7, 364: 28 };
const dayNumber = (d) => Math.round(Date.parse(`${d}T00:00:00Z`) / DAY);
const dayText = (n) => new Date(n * DAY).toISOString().slice(0, 10);
const sum = (rows, k) => rows.reduce((s, x) => s + x[k], 0);
const ratio = (a, b) => (b ? a / b : null);

function groupBy(rows, key) {
  const g = new Map();
  for (const x of rows) { const k = key(x); if (!g.has(k)) g.set(k, []); g.get(k).push(x); }
  return g;
}

r.get('/stats', need('estadisticas'), (req, res) => {
  const days = PERIODS[req.query.days] ? Number(req.query.days) : 30, size = PERIODS[days];
  const costs = !!req.user.permissions.costos, cash = !!req.user.permissions.caja;
  const only = req.user.own_only ? req.user.id : Number(req.query.seller) || 0;
  const today = dayNumber(localDay()), first = today - days + 1, before = first - days;
  const since = new Date((before - 1) * DAY).toISOString();
  const inNow = (x) => x.day >= first, inPrev = (x) => x.day >= before && x.day < first;
  const mine = (x) => !only || x.seller_id === only;

  // Un renglón por producto entregado; todo lo demás se arma a partir de esto.
  const every = all(`SELECT o.id order_id,o.seller_id,o.client_id,o.delivered_at,i.product_id,i.qty,i.delivered_qty units,i.delivered_qty*i.price sales,i.delivered_qty*(i.price-i.cost) profit,
    p.name product,COALESCE(NULLIF(p.category,''),'Sin categoría') category,c.name client,COALESCE(NULLIF(c.zone,''),'Sin zona') zone,u.name seller
    FROM order_items i JOIN orders o ON o.id=i.order_id JOIN products p ON p.id=i.product_id JOIN clients c ON c.id=o.client_id JOIN users u ON u.id=o.seller_id
    WHERE o.status IN ('entregado','parcial') AND o.delivered_at>=?`, since).map((x) => ({ ...x, day: dayNumber(localDay(new Date(x.delivered_at))) }));
  // Solo se compara si el período anterior tiene historia completa: contra unas pocas ventas sueltas el cambio engaña.
  const born = get("SELECT MIN(delivered_at) d FROM orders WHERE status IN ('entregado','parcial')").d;
  const oldest = born ? dayNumber(localDay(new Date(born))) : today, comparable = oldest <= before + Math.max(2, days / 10);
  const lines = every.filter(mine), now = lines.filter(inNow), prev = lines.filter(inPrev);
  const pays = cash ? all('SELECT user_id seller_id,amount,at FROM payments WHERE voided_by IS NULL AND at>=?', since).filter(mine).map((x) => ({ ...x, day: dayNumber(localDay(new Date(x.at))) })) : [];
  const orders = (rows) => new Set(rows.map((x) => x.order_id)).size;
  const totals = (rows, paid) => {
    const n = orders(rows), sales = sum(rows, 'sales');
    return { sales, orders: n, ticket: n ? Math.round(sales / n) : null, clients: new Set(rows.map((x) => x.client_id)).size,
      ...(costs && { profit: sum(rows, 'profit'), margin: ratio(sum(rows, 'profit'), sales) }), ...(cash && { collected: sum(paid, 'amount') }) };
  };

  const series = Array.from({ length: days / size }, (_, i) => {
    const a = first + i * size, b = a + size - 1;
    const cut = (rows, shift = 0) => rows.filter((x) => x.day >= a - shift && x.day <= b - shift);
    return { from: dayText(a), to: dayText(b), ...totals(cut(lines), cut(pays)), before: comparable ? sum(cut(lines, days), 'sales') : null };
  }).filter((x) => dayNumber(x.to) >= Math.min(oldest, today - 6));
  const group = (key) => {
    const old = groupBy(prev, (x) => x[key]);
    const rows = [...groupBy(now, (x) => x[key])].map(([name, g]) => ({ name, units: sum(g, 'units'), sales: sum(g, 'sales'), orders: orders(g), before: sum(old.get(name) || [], 'sales'),
      ...(costs && { profit: sum(g, 'profit'), margin: ratio(sum(g, 'profit'), sum(g, 'sales')) }) }));
    if (!comparable) return rows.map((x) => ({ ...x, before: null })).sort((a, b) => b.sales - a.sales);
    // Lo que dejó de venderse también explica el cambio.
    for (const [name, g] of old) if (!rows.some((x) => x.name === name)) rows.push({ name, units: 0, sales: 0, orders: 0, before: sum(g, 'sales'), ...(costs && { profit: 0, margin: null }) });
    return rows.sort((a, b) => b.sales - a.sales);
  };

  // Promedio por día de la semana: cuántas veces cayó cada día en el período importa.
  const weekday = [1, 2, 3, 4, 5, 6, 0].map((d) => {
    const count = Array.from({ length: days }, (_, i) => (first + i + 4) % 7).filter((x) => x === d).length;
    const g = now.filter((x) => (x.day + 4) % 7 === d);
    return { day: d, sales: count ? Math.round(sum(g, 'sales') / count) : 0, orders: count ? orders(g) / count : 0 };
  });

  const clients = all(`SELECT c.id,c.name,c.seller_id,${cash ? BALANCE : '0'} balance,(SELECT MAX(created_at) FROM orders WHERE client_id=c.id AND status!='anulado') last FROM clients c WHERE c.active=1`).filter(mine);
  // Compras por semana de los clientes más importantes: muestra quién se está enfriando.
  const weeks = 12, start = today - weeks * 7 + 1;
  const recent = groupBy(all(`SELECT client_id,total,delivered_at FROM orders WHERE status IN ('entregado','parcial') AND delivered_at>=?`, new Date((start - 1) * DAY).toISOString())
    .map((x) => ({ ...x, week: Math.floor((dayNumber(localDay(new Date(x.delivered_at))) - start) / 7) })).filter((x) => x.week >= 0), (x) => x.client_id);
  const rhythm = clients.map((c) => ({ name: c.name, weeks: Array.from({ length: weeks }, (_, w) => sum((recent.get(c.id) || []).filter((x) => x.week === w), 'total')) }))
    .map((c) => ({ ...c, total: c.weeks.reduce((a, b) => a + b, 0) })).filter((c) => c.total).sort((a, b) => b.total - a.total).slice(0, 12);

  // Antigüedad de la deuda: los pagos cancelan primero lo más viejo, así que se debe lo más nuevo.
  let debt = null;
  if (cash) {
    const buckets = [[7, '0 a 7 días'], [15, '8 a 15 días'], [30, '16 a 30 días'], [Infinity, 'Más de 30 días']].map(([max, name]) => ({ max, name, amount: 0 }));
    const debtors = clients.filter((c) => c.balance > 0).map((c) => {
      let left = c.balance, oldest = 0;
      for (const o of all("SELECT total,delivered_at FROM orders WHERE client_id=? AND status IN ('entregado','parcial') ORDER BY delivered_at DESC", c.id)) {
        if (left <= 0) break;
        const part = Math.min(left, o.total), age = today - dayNumber(localDay(new Date(o.delivered_at)));
        buckets.find((x) => age <= x.max).amount += part; left -= part; if (part) oldest = age;
      }
      return { name: c.name, balance: c.balance, days: oldest };
    }).sort((a, b) => b.balance - a.balance);
    debt = { total: sum(debtors, 'balance'), buckets: buckets.map(({ name, amount }) => ({ name, amount })), clients: debtors };
  }

  const closed = all(`SELECT o.id,o.seller_id,o.status,o.note,o.delivery_date,o.delivered_at,c.name client FROM orders o JOIN clients c ON c.id=o.client_id
    WHERE o.status IN ('entregado','parcial','rechazado') AND o.delivered_at>=?`, new Date((first - 1) * DAY).toISOString()).filter(mine)
    .map((o) => ({ ...o, day: dayNumber(localDay(new Date(o.delivered_at))) })).filter(inNow);
  const problems = closed.filter((o) => o.status !== 'entregado');
  const delivery = {
    total: closed.length, late: closed.filter((o) => o.status !== 'rechazado' && o.day > dayNumber(o.delivery_date)).length,
    partial: closed.filter((o) => o.status === 'parcial').length, rejected: closed.filter((o) => o.status === 'rechazado').length,
    reasons: [...groupBy(problems, (o) => o.note || 'Sin motivo')].map(([name, g]) => ({ name, count: g.length })).sort((a, b) => b.count - a.count),
    problems: problems.sort((a, b) => b.day - a.day).slice(0, 30).map(({ id, client, status, note, day }) => ({ id, client, status, note, date: dayText(day) })),
  };

  // El stock es de todo el negocio, aunque se mire a un solo vendedor.
  const sold = new Map([...groupBy(every.filter(inNow), (x) => x.product_id)].map(([id, g]) => [id, sum(g, 'units')]));
  const stock = all(`SELECT p.id,p.name,p.stock,p.cost,p.stock-${RESERVED} available FROM products p WHERE p.active=1`).map((p) => ({
    name: p.name, available: p.available, stock: p.stock, ...(costs && { value: Math.max(0, p.stock) * p.cost }), sold: sold.get(p.id) || 0,
    days: sold.get(p.id) ? Math.max(0, Math.floor(p.available / (sold.get(p.id) / days))) : null })).sort((a, b) => (a.days ?? 1e9) - (b.days ?? 1e9));

  res.json({
    days, size, from: dayText(first), to: dayText(today), costs, cash,
    totals: { now: totals(now, pays.filter(inNow)), before: comparable && prev.length ? totals(prev, pays.filter(inPrev)) : null },
    series, weekday, products: group('product').map((p) => ({ ...p, category: every.find((x) => x.product === p.name).category })), categories: group('category'), sellers: group('seller'), zones: group('zone'), clients: group('client'),
    rhythm: { from: dayText(start), rows: rhythm }, debt, delivery, stock,
    lost: clients.filter((c) => c.last && today - dayNumber(localDay(new Date(c.last))) > 30).map((c) => ({ name: c.name, last: c.last })).sort((a, b) => a.last.localeCompare(b.last)),
    people: req.user.own_only ? [] : all('SELECT DISTINCT u.id,u.name FROM users u JOIN orders o ON o.seller_id=u.id ORDER BY u.name'),
  });
});
export default r;
