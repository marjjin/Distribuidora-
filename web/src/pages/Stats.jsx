import { useState } from 'react';
import { Download } from 'lucide-react';
import { useData, Page, Table, Tabs, money, day } from '../ui.jsx';

// CSV con ; y coma decimal para que Excel en español lo abra bien. Las fórmulas se neutralizan.
function download(name, rows) {
  const cell = (v) => {
    let s = typeof v === 'number' ? String(v).replace('.', ',') : String(v ?? '');
    if (typeof v !== 'number' && /^[=+\-@]/.test(s)) s = "'" + s;
    return `"${s.replaceAll('"', '""')}"`;
  };
  const csv = rows.map((r) => r.map(cell).join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }));
  a.download = name; a.click(); URL.revokeObjectURL(a.href);
}

function Ranking({ title, rows, costs, measure = 'sales' }) {
  const top = Math.max(1, ...rows.map((r) => r[measure] || 0));
  const [all, setAll] = useState(false);
  const cols = [
    { label: 'Nombre', render: (r) => <>{r.name}<div className="bar"><i style={{ width: `${Math.max(3, ((r[measure] || 0) / top) * 100)}%` }} /></div></> }, { label: 'Unidades', num: true, render: (r) => r.units },
    { label: 'Vendido', num: true, render: (r) => money(r.sales) },
    ...(costs ? [{ label: 'Ganancia', num: true, render: (r) => money(r.profit) }] : []),
  ];
  return (
    <section>
      <h2>{title}</h2>
      <Table rows={all ? rows : rows.slice(0, 8)} empty="Sin entregas en este período." cols={cols} card={(r) => ({ title: r.name,
        sub: [measure !== 'units' && `${r.units} unidades`, measure !== 'sales' && `vendido ${money(r.sales)}`, costs && measure !== 'profit' && `ganancia ${money(r.profit)}`].filter(Boolean).join(', '),
        right: <span className="amount">{measure === 'units' ? `${r.units} unidades` : money(r[measure])}</span>,
        extra: <div className="bar"><i style={{ width: `${Math.max(3, ((r[measure] || 0) / top) * 100)}%` }} /></div> })} />
      {rows.length > 8 && <button className="link" onClick={() => setAll(!all)}>{all ? 'Ver menos' : `Ver los ${rows.length}`}</button>}
      {rows.length > 0 && <button className="link" onClick={() => download(`${title}.csv`,
        [['Nombre', 'Unidades', 'Vendido', ...(costs ? ['Ganancia'] : [])], ...rows.map((r) => [r.name, r.units, r.sales / 100, ...(costs ? [r.profit / 100] : [])])])}><Download size={14} />Exportar a Excel</button>}
    </section>
  );
}

export default function Stats({ user }) {
  const [days, setDays] = useState(30);
  const [view, setView] = useState('ventas');
  const { data, error } = useData(`/stats?days=${days}`);
  const costs = !!user.permissions.costos;
  const t = data?.totals;
  const change = t?.previous ? Math.round((t.sales / t.previous - 1) * 100) : null;
  const simple = (title, rows, cols, empty) => <section><h2>{title}</h2><Table rows={rows} cols={cols} empty={empty}
    card={(r) => ({ title: cols[0].render(r), sub: cols.length > 2 ? cols.slice(1, -1).map((c) => <div key={c.label}>{c.label}: {c.render(r)}</div>) : cols[1].label, right: <span className="amount">{cols.at(-1).render(r)}</span> })} /></section>;
  const name = { label: 'Nombre', render: (r) => r.name };
  return (
    <Page title="Estadísticas" data={data} error={error} action={
      <select aria-label="Período" style={{ width: 'auto' }} value={days} onChange={(e) => setDays(Number(e.target.value))}>
        <option value={7}>Últimos 7 días</option><option value={30}>Últimos 30 días</option><option value={90}>Últimos 90 días</option><option value={365}>Último año</option>
      </select>}>
      {data && <>
        <div className="panel day three">
          <div>Vendido y entregado<b>{money(t.sales)}</b></div>
          <div>Pedidos entregados<b>{t.orders}</b></div>
          <div>Contra el período anterior<b>{change === null ? 'Sin datos' : `${change > 0 ? '+' : ''}${change}%`}</b></div>
        </div>
        <Tabs value={view} onChange={setView} items={[['ventas', 'Ventas'], ['stock', 'Stock'], ['clientes', 'Clientes']]} />
        {view === 'ventas' && <div className="cols">
          <Ranking measure="units" title="Productos más vendidos" rows={[...data.products].sort((a, b) => b.units - a.units)} costs={costs} />
          {costs && <Ranking measure="profit" title="Productos que más ganancia dejan" rows={[...data.products].sort((a, b) => b.profit - a.profit)} costs />}
          <Ranking title="Categorías" rows={data.categories} costs={costs} />
          <Ranking title="Vendedores" rows={data.sellers} costs={costs} />
          <Ranking title="Zonas" rows={data.zones} costs={costs} />
        </div>}
        {view === 'stock' && <div className="cols">
          {simple('Días de stock que quedan', data.runout.slice(0, 10), [name, { label: 'Disponible', num: true, render: (r) => r.available },
            { label: 'Alcanza para', num: true, render: (r) => <span className={r.days < 7 ? 'tag bad' : ''}>{r.days} días</span> }], 'Se calcula cuando haya entregas.')}
          {simple('Productos sin movimiento', data.idle, [name, { label: 'En stock', num: true, render: (r) => r.available }], 'Todo lo que tiene stock se vendió.')}
        </div>}
        {view === 'clientes' && <div className="cols">
          <Ranking title="Mejores clientes" rows={data.clients} costs={costs} />
          {simple('Deudas', data.debts, [name, { label: 'Compra desde', render: (r) => day(r.since) }, { label: 'Debe', num: true, render: (r) => money(r.balance) }], 'Nadie debe dinero.')}
          {simple('Clientes que no compran hace 30 días', data.lostClients, [name, { label: 'Último pedido', render: (r) => day(r.last) }], 'Todos compraron este mes.')}
          {simple('Entregas con problemas', data.rejected, [{ label: 'Pedido', render: (r) => `#${r.id}` }, { label: 'Cliente', render: (r) => r.client },
            { label: 'Resultado', render: (r) => r.status }, { label: 'Motivo', render: (r) => r.note }], 'No hubo rechazos ni parciales.')}
        </div>}
      </>}
    </Page>
  );
}
