import { createContext, useContext, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, ChartColumn, ChevronRight, CircleAlert, CircleCheck, Download, Info, Table2 } from 'lucide-react';
import { useData, Page, Tabs, Table, money, day } from '../ui.jsx';
import { Bars, Columns, Heat, Lines, Scatter, Spark, Split, compact, percent } from '../charts.jsx';
import { insights } from '../insights.js';
import { workbook } from '../excel.js';

const MAIN = '#00897b', SECOND = '#c8641b', PAST = '#a7b4b5';
const PERIOD = { 7: '7 días', 30: '30 días', 91: '3 meses', 182: '6 meses', 364: '12 meses' };
const DAYS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'], FULL = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const short = (d) => new Date(`${d}T12:00`).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' }).replace('.', '');
const number = (n) => n.toLocaleString('es-AR', { maximumFractionDigits: 1 });
const change = (a, b) => (b ? a / b - 1 : null);
const signed = (x) => (x == null ? '–' : Math.abs(x) < 0.005 ? '0%' : `${x > 0 ? '+' : ''}${percent(x)}`);

const About = createContext('');
function download(title, about, { cols, rows }) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([workbook({ title, about, cols, rows })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = `${title}.xlsx`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
const FORMAT = { money, percent: (v) => percent(v, 1), change: signed, date: day, number: (v) => (v == null ? '–' : number(v)) };

// Todo gráfico tiene su tabla con los mismos datos, y se puede bajar a Excel.
function Card({ title, hint, table, about, wide, children }) {
  const base = useContext(About);
  const [raw, setRaw] = useState(false);
  const show = (c, r) => (FORMAT[c.type] ? FORMAT[c.type](r[c.key]) : r[c.key]);
  const [first, ...rest] = table?.cols || [];
  return (
    <section className={`panel chart-card ${wide ? 'wide' : ''}`}>
      <header><div><h2>{title}</h2>{hint && <p className="muted">{hint}</p>}</div>
        {table?.rows.length > 0 && <div className="chart-tools">
          <button type="button" className="icon" aria-pressed={raw} aria-label={raw ? `Ver el gráfico de ${title}` : `Ver la tabla de ${title}`} title={raw ? 'Ver gráfico' : 'Ver tabla'} onClick={() => setRaw(!raw)}>{raw ? <ChartColumn size={18} /> : <Table2 size={18} />}</button>
          <button type="button" className="icon" aria-label={`Bajar ${title} a Excel`} title="Bajar a Excel" onClick={() => download(title, about || base, table)}><Download size={18} /></button></div>}</header>
      {raw ? <div className="raw"><Table rows={table.rows} empty="Sin datos." cols={table.cols.map((c) => ({ label: c.label, num: !!c.type && c.type !== 'date', render: (r) => show(c, r) }))}
        card={(r) => ({ title: show(first, r), sub: rest.slice(1).map((c) => <div key={c.key}>{c.label}: {show(c, r)}</div>), right: rest[0] && <span className="amount">{show(rest[0], r)}</span> })} /></div> : children}
    </section>
  );
}
function Kpi({ label, value, delta, points, spark, note }) {
  const Icon = delta > 0 ? ArrowUpRight : ArrowDownRight, flat = delta == null || Math.abs(delta) < 0.005;
  return (
    <div><span>{label}</span><b>{value}</b>
      {delta != null ? <small className={flat ? '' : delta > 0 ? 'up' : 'late'}>{!flat && <Icon size={14} />}{flat ? 'Sin cambios' : points ? `${number(Math.abs(delta) * 100)} ${Math.abs(delta) * 100 === 1 ? 'punto' : 'puntos'}` : percent(Math.abs(delta))}</small> : <small>{note || ''}</small>}
      {spark && <Spark values={spark} color={MAIN} />}</div>
  );
}
const TONE = { good: CircleCheck, bad: CircleAlert, flat: Info };

export default function Stats({ user, settings }) {
  const [days, setDays] = useState(91);
  const [seller, setSeller] = useState('');
  const [view, setView] = useState('resumen');
  const [by, setBy] = useState('sales');
  const { data: d, error, busy } = useData(`/stats?days=${days}${seller ? `&seller=${seller}` : ''}`);
  const now = d?.totals.now, old = d?.totals.before;
  const rows = (d?.series || []).map((s) => ({ ...s, label: short(s.from), full: d.size === 1 ? `${FULL[new Date(`${s.from}T12:00`).getDay()]} ${short(s.from)}` : `${short(s.from)} al ${short(s.to)}` }));
  const unit = d && (d.size === 1 ? 'por día' : d.size === 7 ? 'por semana' : 'cada 4 semanas');
  const costs = d?.costs, cash = d?.cash;
  const group = (list) => list.filter((x) => x.sales).map((x) => ({ ...x, change: change(x.sales, x.before) }));
  // Un pedido puede llevar varios productos: sumar esa columna contaría pedidos repetidos.
  const groupCols = (name) => [{ key: 'name', label: name }, { key: 'sales', label: 'Vendido', type: 'money', total: 'sum' }, { key: 'units', label: 'Unidades', type: 'number', total: 'sum' }, { key: 'orders', label: 'Pedidos', type: 'number', total: ['Producto', 'Categoría'].includes(name) ? null : 'sum' },
    ...(costs ? [{ key: 'profit', label: 'Ganancia', type: 'money', total: 'sum' }, { key: 'margin', label: 'Margen', type: 'percent', total: ['profit', 'sales'] }] : []), ...(old ? [{ key: 'change', label: 'Cambio', type: 'change' }] : [])];
  const ranking = (title, hint, list, name) => <Card title={title} hint={hint} table={{ cols: groupCols(name), rows: group(list) }}><Bars limit={6} format={compact} rows={group(list).map((x) => ({ name: x.name, value: x.sales, note: [`${percent(x.sales / now.sales)} del total`, old && x.change != null && `${signed(x.change)} contra antes`].filter(Boolean).join(', ') }))} /></Card>;
  const moved = (list) => list.map((x) => ({ name: x.name, value: x.sales - x.before })).filter((x) => x.value).sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, 6).sort((a, b) => b.value - a.value);
  const metric = { sales: ['Plata', compact], units: ['Unidades', number], profit: ['Ganancia', compact] };
  // Segunda línea de cada Excel: de quién es, de cuándo y qué filtro tenía.
  const who = d && (d.people.find((p) => String(p.id) === seller)?.name || (user.own_only ? user.name : 'todos los vendedores'));
  const about = d ? `${settings.business}. Entregas del ${day(d.from)} al ${day(d.to)}, ${who}.` : '';
  const said = d ? insights(d, compact) : [];

  return (
    <About.Provider value={about}><Page title="Estadísticas" data={d} error={error}>
      <div className="stat-filters">
        <div className="choice" role="group" aria-label="Período">{Object.entries(PERIOD).map(([k, t]) => <button key={k} type="button" aria-pressed={String(days) === k} onClick={() => setDays(Number(k))}>{t}</button>)}</div>
        {d?.people.length > 1 && <select aria-label="Vendedor" value={seller} onChange={(e) => setSeller(e.target.value)}><option value="">Todos los vendedores</option>{d.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
      </div>
      {d && (now.orders === 0 ? <div className="panel empty">No hubo entregas en este período. Probá con uno más largo.</div> : <>
        <p className="muted range">Del {short(d.from)} al {short(d.to)}, sobre pedidos entregados. {old ? `Los cambios comparan con los ${PERIOD[days]} anteriores.` : 'Todavía no hay historia suficiente para comparar con el período anterior.'}</p>
        <div className={busy ? 'busy' : ''} aria-busy={busy}><div className="panel kpis">
          <Kpi label="Vendido" value={compact(now.sales)} delta={old && change(now.sales, old.sales)} spark={d.series.map((s) => s.sales)} />
          {costs && <Kpi label="Ganancia" value={compact(now.profit)} delta={old && change(now.profit, old.profit)} spark={d.series.map((s) => s.profit)} />}
          {costs && <Kpi label="Margen" value={percent(now.margin, 1)} points delta={old && old.margin != null ? now.margin - old.margin : null} spark={d.series.map((s) => s.margin ?? now.margin)} />}
          <Kpi label="Pedidos" value={number(now.orders)} delta={old && change(now.orders, old.orders)} spark={d.series.map((s) => s.orders)} />
          <Kpi label="Promedio por pedido" value={compact(now.ticket)} delta={old && change(now.ticket, old.ticket)} spark={d.series.map((s) => s.ticket ?? now.ticket)} />
          {cash && <Kpi label="Cobrado" value={compact(now.collected)} delta={old && change(now.collected, old.collected)} spark={d.series.map((s) => s.collected)} />}
        </div>
        <Tabs value={view} onChange={setView} items={[['resumen', 'Resumen'], ['productos', 'Productos'], ['clientes', 'Clientes'], ['operacion', 'Operación']]} />

        {view === 'resumen' && <div className="board">
          {said.length > 0 && <section className="panel chart-card wide"><header><h2>Qué dicen los números</h2></header><ul className="findings">{said.map((s) => { const Icon = TONE[s.tone]; return <li key={s.text} className={s.tone}><Icon size={18} />{s.tab === 'resumen' ? <span>{s.text}</span> : <button type="button" onClick={() => { setView(s.tab); }}>{s.text}<ChevronRight size={16} /></button>}</li>; })}</ul></section>}
          <Card wide title="Cómo vienen las ventas" hint={`Vendido ${unit}`} table={{ cols: [{ key: 'full', label: 'Período' }, { key: 'sales', label: 'Vendido', type: 'money', total: 'sum' }, ...(old ? [{ key: 'before', label: 'Período anterior', type: 'money', total: 'sum' }] : []), { key: 'orders', label: 'Pedidos', type: 'number', total: 'sum' }], rows }}>
            <Lines label="Ventas en el tiempo" rows={rows} format={compact} series={[{ key: 'sales', name: 'Este período', color: MAIN, wash: true, format: money }, { key: 'before', name: 'Período anterior', color: PAST, format: money }]} /></Card>
          {old && <Card title="De dónde viene el cambio" hint="Clientes que más sumaron o restaron contra el período anterior" table={{ cols: [{ key: 'name', label: 'Cliente' }, { key: 'value', label: 'Diferencia', type: 'money' }], rows: moved(d.clients) }}><Bars diverging format={compact} rows={moved(d.clients)} /></Card>}
          {days >= 30 && <Card title="Qué días se vende más" hint="Promedio entregado por cada día de la semana" table={{ cols: [{ key: 'full', label: 'Día' }, { key: 'sales', label: 'Promedio vendido', type: 'money' }, { key: 'orders', label: 'Pedidos por día', type: 'number' }], rows: d.weekday.map((x) => ({ ...x, full: FULL[x.day] })) }}>
            <Columns label="Promedio por día de la semana" format={compact} rows={d.weekday.map((x) => ({ name: DAYS[x.day], full: FULL[x.day], value: x.sales, note: `${number(x.orders)} pedidos por día` }))} /></Card>}
          {!user.own_only && !seller && ranking('Vendedores', 'Cuánto aportó cada uno', d.sellers, 'Vendedor')}
          {ranking('Zonas', 'Dónde se vende más', d.zones, 'Zona')}
        </div>}

        {view === 'productos' && <div className="board">
          {costs && d.products.filter((p) => p.units).length > 2 && <Card wide title="Qué conviene empujar" hint="Cada punto es un producto: más arriba deja más margen, más a la derecha vende más. Las líneas cortadas son el promedio." table={{ cols: groupCols('Producto'), rows: group(d.products) }}>
            <Scatter xName="Vendido" yName="Margen" xFormat={compact} yFormat={(v) => percent(v)} corners={['Para empujar', 'Las estrellas', 'Para revisar', 'Vende, pero deja poco']}
              points={d.products.filter((p) => p.units).map((p) => ({ name: p.name, short: p.name.split(/ (?=\d)| surtidas| simple| masticables| largo| girasol| tirab| mineral| de naranja| de tomate| higi/)[0], x: p.sales, y: p.margin, extra: [{ name: 'de ganancia', value: compact(p.profit) }] }))} /></Card>}
          <Card title="Ranking de productos" hint="Ordenados por lo que elijas" table={{ cols: groupCols('Producto'), rows: group(d.products).sort((a, b) => b[by] - a[by]) }}>
            <div className="choice metric" role="group" aria-label="Ordenar por">{Object.entries(metric).filter(([k]) => k !== 'profit' || costs).map(([k, [t]]) => <button key={k} type="button" aria-pressed={by === k} onClick={() => setBy(k)}>{t}</button>)}</div>
            <Bars limit={6} format={metric[by][1]} rows={d.products.filter((p) => p.units).sort((a, b) => b[by] - a[by]).map((p) => ({ name: p.name, value: p[by], note: old && p.before ? `${signed(change(p.sales, p.before))} en ventas contra antes` : undefined }))} /></Card>
          {ranking('Categorías', 'Qué parte de la venta hace cada una', d.categories, 'Categoría')}
          {costs && <Card wide title="Cuánto te queda de cada venta" hint={`Margen ${unit}: ganancia dividida por lo vendido`} table={{ cols: [{ key: 'full', label: 'Período' }, { key: 'margin', label: 'Margen', type: 'percent', total: ['profit', 'sales'] }, { key: 'profit', label: 'Ganancia', type: 'money', total: 'sum' }, { key: 'sales', label: 'Vendido', type: 'money', total: 'sum' }], rows }}>
            <Lines label="Margen en el tiempo" zero={false} rows={rows} format={(v) => percent(v, 1)} series={[{ key: 'margin', name: 'Margen', color: MAIN }]} note="El eje no empieza en cero, para que se vean cambios chicos." /></Card>}
        </div>}

        {view === 'clientes' && <div className="board">
          {d.rhythm.rows.length > 0 && <Card wide title="Quién compra seguido y quién se está enfriando" about={`${settings.business}. Entregas de 12 semanas desde el ${day(d.rhythm.from)}, ${who}.`} hint="Compras por semana de los clientes más importantes, últimas 12 semanas" table={{ cols: [{ key: 'name', label: 'Cliente' }, { key: 'total', label: 'Total', type: 'money', total: 'sum' }, { key: 'active', label: 'Semanas con compra', type: 'number' }], rows: d.rhythm.rows.map((r) => ({ ...r, active: r.weeks.filter(Boolean).length })) }}>
            <Heat rows={d.rhythm.rows} format={money} columns={Array.from({ length: 12 }, (_, i) => short(new Date(new Date(`${d.rhythm.from}T12:00`).getTime() + i * 7 * 864e5).toLocaleDateString('en-CA')))} /></Card>}
          {ranking('Mejores clientes', 'Quiénes sostienen la venta', d.clients, 'Cliente')}
          {d.debt && <Card title="Cuánto te deben y hace cuánto" about={`${settings.business}. Deuda al ${day(d.to)}, ${who}.`} hint={d.debt.total ? `${money(d.debt.total)} en total, al día de hoy` : 'Al día de hoy'} table={{ cols: [{ key: 'name', label: 'Cliente' }, { key: 'balance', label: 'Debe', type: 'money', total: 'sum' }, { key: 'days', label: 'Días de la entrega más vieja', type: 'number' }], rows: d.debt.clients }}>
            {d.debt.total ? <><Split format={compact} parts={d.debt.buckets.map((b, i) => ({ name: b.name, value: b.amount, color: ['#a9cfcd', '#6caeab', '#2f8583', '#0c5654'][i], ink: i < 2 ? '#172124' : '#fff' }))} />
              <h3>A quién cobrarle primero</h3><Bars limit={5} format={compact} rows={d.debt.clients.map((c) => ({ name: c.name, value: c.balance, note: c.days ? `La entrega más vieja es de hace ${c.days} ${c.days === 1 ? 'día' : 'días'}` : 'Entregado hoy' }))} /></> : <p className="muted">Nadie debe dinero.</p>}</Card>}
          {cash && <Card wide title="Lo que vendés contra lo que cobrás" hint={`Entregado y cobrado ${unit}`} table={{ cols: [{ key: 'full', label: 'Período' }, { key: 'sales', label: 'Vendido', type: 'money', total: 'sum' }, { key: 'collected', label: 'Cobrado', type: 'money', total: 'sum' }], rows }}>
            <Lines label="Vendido y cobrado" rows={rows} format={compact} series={[{ key: 'sales', name: 'Vendido', color: MAIN, format: money }, { key: 'collected', name: 'Cobrado', color: SECOND, format: money }]} /></Card>}
          <section className="panel chart-card wide"><header><div><h2>Clientes que no compran hace más de 30 días</h2></div></header>
            {d.lost.length ? <ul className="plain">{d.lost.map((c) => <li key={c.name}><span>{c.name}</span><span className="muted">Último pedido {day(c.last)}</span></li>)}</ul> : <p className="muted">Todos compraron en el último mes.</p>}</section>
        </div>}

        {view === 'operacion' && <div className="board">
          <Card title="Cómo salen las entregas" hint={`${number(d.delivery.total)} entregas en el período`} table={{ cols: [{ key: 'id', label: 'Pedido' }, { key: 'client', label: 'Cliente' }, { key: 'status', label: 'Resultado' }, { key: 'note', label: 'Motivo' }, { key: 'date', label: 'Fecha', type: 'date' }], rows: d.delivery.problems.map((x) => ({ ...x, status: x.status[0].toUpperCase() + x.status.slice(1) })) }}>
            <Split format={number} parts={[{ name: 'Completas', value: d.delivery.total - d.delivery.partial - d.delivery.rejected, color: '#00897b' }, { name: 'Parciales', value: d.delivery.partial, color: '#e3b15c', ink: '#172124' }, { name: 'Rechazadas', value: d.delivery.rejected, color: '#a3302a' }]} />
            <p className="figure"><b>{percent(1 - d.delivery.late / Math.max(1, d.delivery.total - d.delivery.rejected))}</b> llegó en la fecha acordada{d.delivery.late > 0 && ` (${d.delivery.late} ${d.delivery.late === 1 ? 'tarde' : 'tardes'})`.replace('tardes', 'tarde')}</p></Card>
          <Card title="Por qué fallan" hint="Motivos de entregas parciales o rechazadas" table={{ cols: [{ key: 'name', label: 'Motivo' }, { key: 'count', label: 'Veces', type: 'number', total: 'sum' }], rows: d.delivery.reasons }}><Bars format={number} empty="No hubo entregas con problemas." rows={d.delivery.reasons.map((x) => ({ name: x.name, value: x.count }))} /></Card>
          <Card title="Para cuántos días alcanza el stock" about={`${settings.business}. Stock al ${day(d.to)}; lo vendido es del ${day(d.from)} al ${day(d.to)}.`} hint="Al ritmo de venta de este período" table={{ cols: [{ key: 'name', label: 'Producto' }, { key: 'days', label: 'Días', type: 'number' }, { key: 'available', label: 'Disponible', type: 'number' }, { key: 'sold', label: 'Vendido', type: 'number' }], rows: d.stock.filter((p) => p.days !== null) }}>
            <Bars limit={10} format={(v) => `${number(v)} ${v === 1 ? 'día' : 'días'}`} target={{ value: 7, name: 'Una semana' }} rows={d.stock.filter((p) => p.days !== null).map((p) => ({ name: p.name, value: p.days, alert: p.days < 7 }))} /></Card>
          {costs ? <Card title="Dónde está la plata del depósito" about={`${settings.business}. Stock al ${day(d.to)}; lo vendido es del ${day(d.from)} al ${day(d.to)}.`} hint={`${money(d.stock.reduce((s, p) => s + p.value, 0))} en mercadería, al costo`} table={{ cols: [{ key: 'name', label: 'Producto' }, { key: 'value', label: 'Valor al costo', type: 'money', total: 'sum' }, { key: 'stock', label: 'En depósito', type: 'number' }, { key: 'sold', label: 'Vendido', type: 'number' }], rows: d.stock.filter((p) => p.value).sort((a, b) => b.value - a.value) }}>
            <Bars limit={10} format={compact} rows={d.stock.filter((p) => p.value).sort((a, b) => b.value - a.value).map((p) => ({ name: p.name, value: p.value, alert: !p.sold, note: p.sold ? undefined : 'No se vendió en el período' }))} /></Card>
            : <Card title="Productos sin movimiento" hint="Tienen stock y no se vendieron en el período"><Bars format={number} empty="Todo lo que tiene stock se vendió." rows={d.stock.filter((p) => p.stock > 0 && !p.sold).map((p) => ({ name: p.name, value: p.stock }))} /></Card>}
        </div>}
      </div></>)}
    </Page></About.Provider>
  );
}
