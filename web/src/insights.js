// Conclusiones escritas a partir de los números. Cada una sale solo si es relevante; primero lo que pide actuar.
const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`);
const pct = (x) => `${Math.round(x * 100)}%`;
const WEEK = ['domingos', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados'];

export function insights(d, money) {
  const out = [], now = d.totals.now, old = d.totals.before;
  const add = (tone, text, tab) => out.push({ tone, text, tab });
  if (!now.orders) return out;
  if (old?.sales) {
    const change = now.sales / old.sales - 1, orders = now.orders / old.orders - 1, ticket = now.ticket / old.ticket - 1;
    if (Math.abs(change) < 0.03) add('flat', `Las ventas se mantuvieron: ${money(now.sales)}, casi igual que en el período anterior.`, 'resumen');
    else {
      const up = change > 0, same = (x) => Math.sign(x) === Math.sign(change) && Math.abs(x) >= 0.02;
      const why = same(orders) && same(ticket) ? `por ${up ? 'más' : 'menos'} pedidos y ${up ? 'más' : 'menos'} plata en cada uno`
        : same(orders) ? `porque hubo ${up ? 'más' : 'menos'} pedidos, no porque cada uno fuera más ${up ? 'grande' : 'chico'}` : `porque cada pedido fue más ${up ? 'grande' : 'chico'}, no por la cantidad`;
      add(up ? 'good' : 'bad', `Las ventas ${up ? 'subieron' : 'bajaron'} ${pct(Math.abs(change))}, ${why}.`, 'resumen');
    }
    if (now.margin != null && old.margin != null && Math.abs(now.margin - old.margin) >= 0.01) {
      const diff = now.margin - old.margin;
      add(diff > 0 ? 'good' : 'bad', `De cada $ 100 vendidos te quedan $ ${Math.round(now.margin * 100)}; antes eran $ ${Math.round(old.margin * 100)}.${diff < 0 ? ` Con el margen anterior habrías ganado ${money(Math.round(-diff * now.sales))} más.` : ''}`, 'productos');
    }
    const falling = d.clients.filter((c) => c.before > old.sales * 0.05 && c.sales < c.before * 0.6);
    if (falling.length) add('bad', `${list(falling.slice(0, 3).map((c) => c.name))} ${falling.length === 1 ? 'compró' : 'compraron'} mucho menos que antes: ${money(falling.reduce((s, c) => s + c.before - c.sales, 0))} de diferencia.`, 'clientes');
  }
  const short = d.stock.filter((p) => p.days !== null && p.days < 7);
  if (short.length) add('bad', `${short.length === 1 ? 'Hay un producto' : `Hay ${short.length} productos`} con stock para menos de una semana: ${list(short.slice(0, 3).map((p) => p.name))}${short.length > 3 ? ' y otros' : ''}.`, 'operacion');
  if (d.debt?.total) {
    const old30 = d.debt.buckets.at(-1).amount, top = d.debt.clients[0], share = top.balance / d.debt.total;
    if (old30) add('bad', `${money(old30)} de la deuda tiene más de 30 días.`, 'clientes');
    if (share >= 0.4 && d.debt.clients.length > 2) add('bad', `${top.name} concentra el ${pct(share)} de lo que te deben: ${money(top.balance)}.`, 'clientes');
  }
  if (d.delivery.total >= 10 && d.delivery.late / d.delivery.total > 0.1) add('bad', `Una de cada ${Math.round(d.delivery.total / d.delivery.late)} entregas llegó tarde.`, 'operacion');
  const sellers = d.clients.filter((c) => c.sales);
  if (sellers.length >= 6) {
    const three = sellers.slice(0, 3), share = three.reduce((s, c) => s + c.sales, 0) / now.sales;
    if (share >= 0.4) add('flat', `El ${pct(share)} de las ventas depende de 3 clientes: ${list(three.map((c) => c.name))}.`, 'clientes');
  }
  if (now.profit > 0) {
    const rows = d.products.filter((p) => p.profit > 0).sort((a, b) => b.profit - a.profit);
    let left = rows.reduce((s, p) => s + p.profit, 0) * 0.8, n = 0;
    while (left > 0 && n < rows.length) left -= rows[n++].profit;
    if (rows.length >= 6 && n <= rows.length * 0.65) add('flat', `${n} de tus ${rows.length} productos dejan el 80% de la ganancia. El que más aporta es ${rows[0].name}.`, 'productos');
  }
  const idle = d.stock.filter((p) => p.stock > 0 && !p.sold);
  if (d.costs && idle.length) add('bad', `Hay ${money(idle.reduce((s, p) => s + p.value, 0))} parados en ${idle.length === 1 ? 'un producto que no se vendió' : `${idle.length} productos que no se vendieron`} en el período.`, 'operacion');
  if (d.days >= 30) {
    const best = [...d.weekday].sort((a, b) => b.sales - a.sales)[0], rest = d.weekday.filter((x) => x !== best && x.sales), avg = rest.reduce((s, x) => s + x.sales, 0) / (rest.length || 1);
    if (rest.length >= 3 && best.sales > avg * 1.25) add('flat', `Los ${WEEK[best.day]} son tu mejor día: entregás ${pct(best.sales / avg - 1)} más que en el resto de la semana.`, 'resumen');
  }
  const rank = { bad: 0, good: 1, flat: 2 };
  return [out[0], ...out.slice(1).sort((a, b) => rank[a.tone] - rank[b.tone])].filter(Boolean).slice(0, 6);
}
