import { Router } from 'express';
import { all, get, run, tx, now } from '../db.js';
import { need, fail, log } from '../auth.js';

const r = Router();
export const ROUNDS = [1, 1000, 5000, 10000, 50000, 100000]; // en centavos; 1 = sin redondeo

// Aplica cambios ya calculados y guarda lo necesario para deshacerlos.
export function applyPrices(userId, label, changes) {
  for (const c of changes) run('UPDATE products SET price=?,cost=? WHERE id=?', c.price, c.cost, c.id);
  const id = Number(run('INSERT INTO price_updates(user_id,at,label,items) VALUES(?,?,?,?)', userId, now(), label, JSON.stringify(changes)).lastInsertRowid);
  log(userId, `Actualizó precios: ${label}`);
  return id;
}

function plan(req) {
  const b = req.body, p = req.user.permissions, percent = Number(b.percent), round = Number(b.round || 1);
  if (!['precio', 'costo', 'ambos', 'margen'].includes(b.mode)) fail('Elegí qué actualizar.');
  if (['costo', 'ambos'].includes(b.mode) && p.costos !== 2) fail('Tu rol no puede modificar costos.', 403);
  if (b.mode === 'margen' && !p.costos) fail('Tu rol no puede ver costos.', 403);
  if (b.percent === '' || b.percent == null || !Number.isFinite(percent) || percent <= -90 || percent > 1000 || (percent === 0 && b.mode !== 'margen')) fail('Ingresá un porcentaje válido, entre -90 y 1000.');
  if (b.mode === 'margen' && percent < 0) fail('El margen no puede ser negativo.');
  if (!ROUNDS.includes(round)) fail('Elegí un redondeo de la lista.');
  const rows = all('SELECT id,name,category,cost,price FROM products WHERE active=1 ORDER BY category,name')
    .filter((x) => !b.category || (x.category || 'Sin categoría') === b.category);
  // Se redondea al múltiplo más cercano, sin llegar nunca a cero.
  const near = (v) => Math.max(round === 1 ? 0 : round, Math.round(v / round) * round);
  const up = (v) => v * (1 + percent / 100);
  const changes = [], skipped = [];
  for (const x of rows) {
    if (b.mode === 'margen' && !x.cost) { skipped.push(x.name); continue; }
    const cost = ['costo', 'ambos'].includes(b.mode) ? Math.round(up(x.cost)) : x.cost;
    const price = b.mode === 'costo' ? x.price : near(b.mode === 'margen' ? up(x.cost) : up(x.price));
    if (cost !== x.cost || price !== x.price) changes.push({ id: x.id, name: x.name, category: x.category, old_price: x.price, price, old_cost: x.cost, cost });
  }
  const what = { precio: 'Precios', costo: 'Costos', ambos: 'Costos y precios', margen: 'Margen sobre costo' }[b.mode];
  const pct = percent.toLocaleString('es-AR', { maximumFractionDigits: 2 });
  return { changes, skipped, label: `${what} ${b.mode === 'margen' ? `del ${pct}` : `${percent > 0 ? '+' : ''}${pct}`}%, ${b.category || 'todos los productos'}` };
}
const visible = (req, rows) => (req.user.permissions.costos ? rows : rows.map(({ old_cost, cost, ...x }) => x));

r.post('/prices/preview', need('productos', 2), (req, res) => {
  const { changes, skipped } = plan(req);
  res.json({ changes: visible(req, changes), skipped });
});
r.post('/prices/apply', need('productos', 2), (req, res) => {
  const expected = req.body.expected || {};
  res.json(tx(() => {
    const { changes, label } = plan(req);
    const chosen = changes.filter((c) => c.id in expected);
    if (!chosen.length) fail('No quedó ningún producto elegido.');
    // Lo que se guarda tiene que ser exactamente lo que se vio en la vista previa.
    if (chosen.length !== Object.keys(expected).length || chosen.some((c) => c.price !== expected[c.id][0] || c.old_price !== expected[c.id][1]))
      fail('Los productos cambiaron mientras revisabas. Volvé a ver los cambios.', 409);
    return { id: applyPrices(req.user.id, label, chosen), count: chosen.length };
  }));
});
r.get('/prices/history', need('productos', 2), (_req, res) => res.json(all(`SELECT h.id,h.at,h.label,h.undone_at,json_array_length(h.items) count,u.name user
  FROM price_updates h JOIN users u ON u.id=h.user_id ORDER BY h.id DESC LIMIT 20`)));
r.post('/prices/:id/undo', need('productos', 2), (req, res) => {
  res.json(tx(() => {
    const h = get('SELECT * FROM price_updates WHERE id=? AND undone_at IS NULL', Number(req.params.id)) || fail('Esa actualización ya se deshizo.', 409);
    const items = JSON.parse(h.items);
    if (req.user.permissions.costos !== 2 && items.some((i) => i.cost !== i.old_cost)) fail('Tu rol no puede modificar costos.', 403);
    let count = 0;
    // Lo que se tocó después no se pisa.
    for (const i of items) count += Number(run('UPDATE products SET price=?,cost=? WHERE id=? AND price=? AND cost=?', i.old_price, i.old_cost, i.id, i.price, i.cost).changes);
    if (!count) fail('Todos esos productos se modificaron después: no hay nada para deshacer.', 409);
    run('UPDATE price_updates SET undone_at=? WHERE id=?', now(), h.id);
    log(req.user.id, `Deshizo la actualización de precios: ${h.label}`);
    return { count, kept: items.length - count };
  }));
});
export default r;
