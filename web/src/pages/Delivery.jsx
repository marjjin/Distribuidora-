import { useState } from 'react';
import { MapPin, Phone, Route as RouteIcon, Truck } from 'lucide-react';
import { api, useData, useForm, Page, Modal, Field, toast, money, toCents, fromCents, dueDay, today } from '../ui.jsx';

export const mapUrl = (address, c) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c?.lat != null ? `${c.lat},${c.lng}` : address)}`;

// Registra el resultado de la entrega y, si corresponde, el cobro en el mismo paso.
export function DeliveryForm({ order, user, settings, onClose }) {
  const methods = settings.payment_methods.split(',').map((s) => s.trim());
  const [result, setResult] = useState('entregado');
  const [qty, setQty] = useState(Object.fromEntries(order.items.map((i) => [i.id, i.qty])));
  const [f, bind] = useForm({ note: '', pay: 'todo', amount: '', method: methods[0] });
  const due = result === 'rechazado' ? 0 : order.items.reduce((s, i) => s + i.price * (result === 'parcial' ? Number(qty[i.id]) || 0 : i.qty), 0);
  const canCharge = user.permissions.caja > 0 && result !== 'rechazado';
  const paid = !canCharge || f.pay === 'nada' ? 0 : f.pay === 'todo' ? due : toCents(f.amount || 0) || 0;
  const rest = (order.balance || 0) + due - paid;
  return (
    <Modal title={`Entrega a ${order.client}`} submit="Guardar entrega" done="Entrega registrada" onClose={onClose}
      onSubmit={() => {
        if (canCharge && f.pay === 'parte' && !(paid > 0)) throw new Error('Ingresá el importe que cobraste.');
        return api(`/orders/${order.id}/status`, { status: result, delivered: qty, note: f.note, payment: paid > 0 ? { amount: paid, method: f.method } : undefined });
      }}>
      <Choice label="Resultado" value={result} onChange={setResult} items={[['entregado', 'Entregado'], ['parcial', 'Parcial'], ['rechazado', 'Rechazado']]} />
      {result === 'parcial' && order.items.map((i) => (
        <Field key={i.id} label={`${i.name} (pidió ${i.qty})`} type="number" min="0" max={i.qty} inputMode="numeric" required value={qty[i.id]} onChange={(v) => setQty({ ...qty, [i.id]: v })} />
      ))}
      {result !== 'entregado' && <Field label="Motivo" required placeholder="Por ejemplo: local cerrado" {...bind('note')} />}
      {result !== 'rechazado' && <div className="grand"><span>Total de la entrega</span><b>{money(due)}</b></div>}
      {canCharge && <>
        <Choice label="Cobro" value={f.pay} onChange={bind('pay').onChange} items={[['todo', 'Paga todo'], ['parte', 'Otro importe'], ['nada', 'No paga']]} />
        {f.pay !== 'nada' && <div className="row">
          {f.pay === 'parte' && <Field label="Importe" required inputMode="decimal" {...bind('amount')} />}
          <Field label="Medio de pago" {...bind('method')} options={methods.map((m) => [m, m])} />
        </div>}
        <p className="muted">{order.balance > 0 && `Debía ${money(order.balance)}. `}{rest > 0 ? `Queda debiendo ${money(rest)}.` : rest < 0 ? `Queda con ${money(-rest)} a favor.` : 'Queda al día.'}</p>
      </>}
    </Modal>
  );
}
const Choice = ({ label, value, onChange, items }) => (
  <div role="group" aria-label={label}><b>{label}</b>
    <div className="choice">{items.map(([k, t]) => <button key={k} type="button" aria-pressed={k === value} onClick={() => onChange(k)}>{t}</button>)}</div>
  </div>
);

export default function Route({ user, settings, go }) {
  const { data, error, load } = useData('/orders?calle=1');
  const [order, setOrder] = useState(null);
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const mine = (data || []).filter((o) => o.deliverer_id === user.id);
  const by = (status) => mine.filter((o) => o.status === status).sort((a, b) => a.delivery_date.localeCompare(b.delivery_date) || a.zone.localeCompare(b.zone));
  const out = by('en_reparto'), ready = by('preparado'), waiting = by('aprobado');
  const done = mine.filter((o) => o.delivered_at && new Intl.DateTimeFormat('en-CA').format(new Date(o.delivered_at)) === today());
  async function start(list) {
    setBusy(true); setFailure('');
    try { for (const o of list) await api(`/orders/${o.id}/status`, { status: 'en_reparto' }); toast(list.length === 1 ? 'Pedido cargado al reparto' : 'Pedidos cargados al reparto'); }
    catch (e) { setFailure(e.message); }
    await load(); setBusy(false);
  }
  const Stop = ({ o, children }) => {
    const place = [o.address, o.zone].filter(Boolean).join(', ');
    const late = o.delivery_date < today();
    return (
      <li>
        <div className="stop"><div><b>{o.client}</b><span className="muted">{place || 'Sin dirección'}</span></div><span className="amount">{money(o.total)}</span></div>
        <p className="muted">{o.items.map((i) => `${i.qty} × ${i.name}`).join(', ')}</p>
        {(late || o.delivery_date > today() || o.balance > 0) && <p>
          {late && <span className="tag bad">Atrasada, era para {dueDay(o.delivery_date)}</span>}{o.delivery_date > today() && <span className="tag">Para {dueDay(o.delivery_date)}</span>}{' '}
          {o.balance > 0 && <span className="tag warn">Debe {money(o.balance)}</span>}</p>}
        {children && <div className="stop-actions">
          {o.address && <a className="btn" href={mapUrl(place, o)} target="_blank" rel="noreferrer"><MapPin size={16} />Mapa</a>}
          {o.phone && <a className="btn" href={`tel:${o.phone.replace(/[^\d+]/g, '')}`}><Phone size={16} />Llamar</a>}
          {children}
        </div>}
      </li>
    );
  };
  return (
    <Page title="Reparto" data={data} error={error || failure} action={out.length > 0 && <button className="alt" onClick={() => go('ruta')}><RouteIcon size={16} />Ver ruta</button>}>
      {data && <>
        <section><h2>Para entregar</h2>
          {out.length ? <ul className="panel stops">{out.map((o) => <Stop key={o.id} o={o}><button onClick={() => setOrder(o)}>Registrar entrega</button></Stop>)}</ul>
            : <div className="panel empty">No tenés pedidos en la calle.{ready.length > 0 && ' Cargá los que ya están listos.'}</div>}
        </section>
        {ready.length > 0 && <section>
          <div className="group"><h2>Listos en depósito</h2>{ready.length > 1 && <button className="alt" disabled={busy} onClick={() => start(ready)}><Truck size={16} />Cargar todos</button>}</div>
          <ul className="panel stops">{ready.map((o) => <Stop key={o.id} o={o}><button className="soft" disabled={busy} onClick={() => start([o])}>Cargar al reparto</button></Stop>)}</ul>
        </section>}
        {waiting.length > 0 && <section><h2>En preparación</h2><ul className="panel stops">{waiting.map((o) => <Stop key={o.id} o={o} />)}</ul></section>}
        {done.length > 0 && <section><h2>Terminadas hoy</h2>
          <ul className="panel stops">{done.map((o) => <li key={o.id}><div className="stop"><div><b>{o.client}</b><span className="muted">{{ entregado: 'Entregado', parcial: 'Entrega parcial', rechazado: 'Rechazado' }[o.status]}{o.note && `, ${o.note}`}</span></div><span className="amount">{money(o.total)}</span></div></li>)}</ul>
        </section>}
        {!mine.length && <button onClick={() => go('pedidos/nuevo')}>Tomar un pedido</button>}
      </>}
      {order && <DeliveryForm order={order} user={user} settings={settings} onClose={() => { setOrder(null); load(); }} />}
    </Page>
  );
}
