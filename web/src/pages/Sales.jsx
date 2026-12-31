import { useState } from 'react';
import { MapPin } from 'lucide-react';
import { api, useData, useForm, Page, Tabs, Modal, Field, money, day, Skeleton } from '../ui.jsx';
import { startOrder } from './NewOrder.jsx';
import { mapUrl } from './Delivery.jsx';

const label = (d, opts) => new Date(d + 'T12:00').toLocaleDateString('es-AR', opts);

// Barras por día: al tocar o pasar por una se ve su valor.
function Days({ rows }) {
  const [at, setAt] = useState(null);
  const top = Math.max(1, ...rows.map((r) => r.total));
  const best = rows.findIndex((r) => r.total === top);
  const shown = rows[at ?? (best < 0 ? rows.length - 1 : best)];
  const step = rows.length > 7 ? 5 : 1;
  return (
    <div className="panel days">
      <div className="readout"><span className="muted">{at === null ? 'Mejor día: ' : ''}{label(shown.day, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
        <b>{money(shown.total)}</b><span className="muted">{shown.orders} {shown.orders === 1 ? 'pedido' : 'pedidos'}</span></div>
      <div className="columns" onMouseLeave={() => setAt(null)}>{rows.map((r, i) => (
        <button key={r.day} type="button" className={rows[at ?? best] === r ? 'on' : ''} aria-label={`${label(r.day, { day: 'numeric', month: 'long' })}: ${money(r.total)}, ${r.orders} pedidos`}
          onMouseEnter={() => setAt(i)} onFocus={() => setAt(i)} onClick={() => setAt(i)}>
          <i style={{ height: r.total ? `${Math.max(3, (r.total / top) * 100)}%` : 0 }} />
        </button>))}</div>
      <div className="ticks" aria-hidden="true">{rows.map((r, i) => <span key={r.day}>{(rows.length - 1 - i) % step === 0 ? (step === 1 ? label(r.day, { weekday: 'short' }) : label(r.day, { day: 'numeric' })) : ''}</span>)}</div>
    </div>
  );
}

export function Goal({ month, goal }) {
  if (!goal) return null;
  const pct = Math.round((month / goal) * 100);
  const now = new Date(), left = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1;
  return (
    <section className="panel goal">
      <div className="stop"><div><b>Meta de {now.toLocaleDateString('es-AR', { month: 'long' })}</b><span className="muted">{money(month)} de {money(goal)}</span></div><b className="big">{pct}%</b></div>
      <div className="bar" role="img" aria-label={`${pct}% de la meta`}><i style={{ width: `${Math.min(100, pct)}%` }} /></div>
      <p className="muted">{month >= goal ? 'Meta cumplida.' : `Faltan ${money(goal - month)}: ${money(Math.ceil((goal - month) / left / 100) * 100)} por día hasta fin de mes.`}</p>
    </section>
  );
}

export function NoSale({ client, onClose }) {
  const [f, bind] = useForm({ reason: 'Todavía tiene mercadería', other: '' });
  return (
    <Modal title={`Visita a ${client.name}`} submit="Guardar visita" done="Visita registrada" onClose={onClose}
      onSubmit={() => api('/visits', { client_id: client.id, reason: f.reason === 'Otro' ? f.other : f.reason })}>
      <Field label="¿Por qué no compró?" {...bind('reason')} options={['Todavía tiene mercadería', 'Local cerrado', 'No estaba el encargado', 'Le pareció caro', 'Compró en otro lado', 'Otro'].map((x) => [x, x])} />
      {f.reason === 'Otro' && <Field label="Motivo" required {...bind('other')} />}
      <p className="muted">Sale de la lista y vuelve a aparecer en unos días.</p>
    </Modal>
  );
}

function Visits({ user, go }) {
  const { data, error, load } = useData('/visits');
  const [visit, setVisit] = useState(null);
  if (!data) return error ? <p className="error" role="alert">{error}</p> : <Skeleton kind="rows" />;
  return (<>
    <p className="muted">Clientes que ya deberían volver a comprar, según cada cuánto lo hacen.</p>
    {data.length ? <ul className="panel stops">{data.map((c) => {
      const place = [c.address, c.zone].filter(Boolean).join(', ');
      return (
        <li key={c.id}>
          <div className="stop"><div><b>{c.name}</b><span className="muted">{place}</span></div>{c.days === null && <span className="tag">Nuevo</span>}</div>
          <p>{c.days === null ? 'Todavía no hizo su primer pedido.' : <>Hace <b>{c.days} días</b> que no compra{c.every ? `, suele hacerlo cada ${c.every}` : ''}.</>}</p>
          <div className="stop-actions">
            {place && <a className="btn" aria-label={`Mapa de ${c.name}`} href={mapUrl(place, c)} target="_blank" rel="noreferrer"><MapPin size={16} /></a>}
            {user.permissions.clientes === 2 && <button className="alt" onClick={() => setVisit(c)}>No compró</button>}
            {user.permissions.pedidos === 2 && <button onClick={() => { startOrder(user, c.id); go('pedidos/nuevo'); }}>Tomar pedido</button>}
          </div>
        </li>
      );
    })}</ul> : <div className="panel empty">Estás al día: ningún cliente está atrasado con sus compras.</div>}
    {visit && <NoSale client={visit} onClose={() => { setVisit(null); load(); }} />}
  </>);
}

function Summary() {
  const [days, setDays] = useState(7);
  const { data: d, error, busy } = useData(`/sales?days=${days}`);
  if (!d) return error ? <p className="error" role="alert">{error}</p> : <Skeleton kind="rows" />;
  const change = d.previous ? Math.round((d.total / d.previous - 1) * 100) : null;
  return (<>
    <Goal month={d.month} goal={d.goal} />
    <div className="choice period">{[[7, 'Últimos 7 días'], [30, 'Últimos 30 días']].map(([k, t]) => <button key={k} type="button" aria-pressed={days === k} onClick={() => setDays(k)}>{t}</button>)}</div>
    <div className={`panel grid4 ${busy ? 'busy' : ''}`}>
      <div>Vendido<b>{money(d.total)}</b>{change !== null && <span className={change < 0 ? 'late' : 'up'}>{change > 0 ? '+' : ''}{change}% contra el período anterior</span>}</div>
      <div>Pedidos<b>{d.orders}</b><span>{d.clients} {d.clients === 1 ? 'cliente' : 'clientes'}</span></div>
      <div>Promedio por pedido<b>{money(d.orders ? Math.round(d.total / d.orders / 100) * 100 : 0)}</b></div>
      {d.commission > 0 && <div>Comisión del mes<b>{money(d.earned)}</b><span>Estimada, {d.commission.toLocaleString('es-AR')}% de lo entregado</span></div>}
    </div>
    <section><h2>Ventas por día</h2><Days key={days} rows={d.days} /></section>
    <section><h2>Lo que más vendiste</h2>
      {d.products.length ? <ul className="panel stops">{d.products.map((p) => <li key={p.name}><div className="stop"><div><b>{p.name}</b><span className="muted">{p.units} unidades</span></div><span className="amount">{money(p.total)}</span></div></li>)}</ul>
        : <div className="panel empty">No tomaste pedidos en este período.</div>}
    </section>
  </>);
}

export default function Sales({ user, start, go }) {
  const [view, setView] = useState(start || 'resumen');
  return (
    <Page title="Mis ventas" data={true}>
      <Tabs value={view} onChange={setView} items={[['resumen', 'Resumen'], ...(user.permissions.clientes ? [['visitar', 'A quién visitar']] : [])]} />
      {view === 'visitar' ? <Visits user={user} go={go} /> : <Summary />}
    </Page>
  );
}
