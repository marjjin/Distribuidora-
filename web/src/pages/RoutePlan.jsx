import { lazy, Suspense, useEffect, useState } from 'react';
import { LocateFixed, MapPin, Navigation } from 'lucide-react';
import { api, useData, Page, Modal, Check, money, today } from '../ui.jsx';
import { DeliveryForm } from './Delivery.jsx';
import { planRoute } from '../route.js';

const MapView = lazy(() => import('../Map.jsx'));
const Map = (props) => <Suspense fallback={<div className="map" />}><MapView {...props} /></Suspense>;
const localDay = (s) => new Intl.DateTimeFormat('en-CA').format(new Date(s));
export const parsePoint = (s) => { const [lat, lng] = String(s || '').split(',').map(Number); return s && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null; };
const navigateTo = (p) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=driving`;
const km = (m) => `${(m / 1000).toLocaleString('es-AR', { maximumFractionDigits: 1 })} km`;
const time = (s) => { const t = Math.max(1, Math.round(s / 60)); return t < 60 ? `${t} min` : `${Math.floor(t / 60)} h ${t % 60 ? `${t % 60} min` : ''}`.trim(); };

export const whereAmI = () => new Promise((ok, no) => {
  if (!navigator.geolocation) return no(new Error('Este dispositivo no permite usar la ubicación.'));
  navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude }),
    (e) => no(new Error(e.code === 1 ? 'Para usar tu ubicación, dale permiso al navegador.' : 'No se pudo obtener tu ubicación. Probá de nuevo al aire libre.')),
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
});

export function LocationPicker({ title, value, near, onSave, onClose }) {
  const [point, setPoint] = useState(value);
  const [msg, setMsg] = useState('');
  return (
    <Modal title={title} submit="Guardar ubicación" done="Ubicación guardada" onClose={onClose}
      onSubmit={() => { if (!point) throw new Error('Tocá el mapa para marcar el lugar.'); return onSave(point); }}>
      <p className="muted">Tocá el mapa para marcar el lugar, o usá tu ubicación si estás ahí.</p>
      <Map center={point ? [point.lat, point.lng] : near && [near.lat, near.lng]} onPick={setPoint} markers={point ? [{ ...point, text: '', kind: 'next' }] : []} />
      <button type="button" className="alt" onClick={() => { setMsg('Buscando tu ubicación…'); whereAmI().then((p) => { setPoint(p); setMsg(''); }, (e) => setMsg(e.message)); }}><LocateFixed size={16} />Usar mi ubicación</button>
      {msg && <p className="muted" role="status">{msg}</p>}
    </Modal>
  );
}

export default function RoutePlan({ user, settings, go }) {
  const { data, error, load } = useData('/orders');
  const [who, setWho] = useState(user.id);
  const [here, setHere] = useState(null);
  const [msg, setMsg] = useState('');
  const [back, setBack] = useState(true);
  const [plan, setPlan] = useState(null);
  const [order, setOrder] = useState(null);
  const [locate, setLocate] = useState(null);
  const depot = parsePoint(settings.depot);

  const out = (data || []).filter((o) => o.status === 'en_reparto');
  const people = [...new globalThis.Map(out.map((o) => [o.deliverer_id, o.deliverer]))];
  const person = user.own_only || people.some(([id]) => id === who) ? who : people[0]?.[0];
  const mine = (data || []).filter((o) => o.deliverer_id === person);
  // Varios pedidos del mismo cliente son una sola parada.
  const groups = new globalThis.Map();
  mine.filter((o) => o.status === 'en_reparto').forEach((o) => {
    if (!groups.has(o.client_id)) groups.set(o.client_id, { id: o.client_id, client: o.client, place: [o.address, o.zone].filter(Boolean).join(', '), lat: o.lat, lng: o.lng, orders: [] });
    groups.get(o.client_id).orders.push(o);
  });
  const all = [...groups.values()];
  const stops = all.filter((s) => s.lat != null), lost = all.filter((s) => s.lat == null);
  // Se sale de la ubicación actual, de la última entrega de hoy o del depósito.
  const last = mine.filter((o) => o.delivered_at && o.lat != null && localDay(o.delivered_at) === today()).sort((a, b) => b.delivered_at.localeCompare(a.delivered_at))[0];
  const start = here || (last ? { lat: last.lat, lng: last.lng } : depot);
  const from = here ? 'tu ubicación' : last ? `la última entrega, ${last.client}` : depot ? 'el depósito' : 'la primera parada';
  const key = JSON.stringify([start, stops.map((s) => [s.id, s.lat, s.lng]), back, depot]);
  useEffect(() => {
    setPlan(null);
    if (!stops.length) return;
    const stop = new AbortController();
    planRoute({ start, end: back ? depot : null, stops, router: settings.router, signal: stop.signal }).then((p) => setPlan({ ...p, stops: p.order.map((i) => stops[i]) }), () => {});
    return () => stop.abort();
  }, [key]);

  const near = depot || stops[0];
  const can = user.permissions.pedidos === 2;
  const Actions = ({ s, first }) => (
    <div className="stop-actions">
      <a className="btn" href={navigateTo(s)} target="_blank" rel="noreferrer"><Navigation size={16} />Cómo llegar</a>
      {can && s.orders.map((o) => <button key={o.id} className={first ? '' : 'soft'} onClick={() => setOrder(o)}>{s.orders.length > 1 ? `Entregar #${o.id}` : 'Registrar entrega'}</button>)}
    </div>
  );
  return (
    <Page title="Ruta" data={data} error={error} action={!user.own_only && people.length > 1 && (
      <select aria-label="Quién reparte" style={{ width: 'auto' }} value={person} onChange={(e) => setWho(Number(e.target.value))}>{people.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>)}>
      {all.length === 0 ? <div className="panel empty">No hay pedidos en reparto.{user.own_only && <> <button className="link" onClick={() => go('reparto')}>Ir a Reparto</button></>}</div> : <div className="planner">
        {stops.length > 0 && <div className="chart">
          <Map line={plan?.line} streets={plan?.streets} markers={[...(start ? [{ ...start, text: here ? 'Yo' : 'S', kind: 'start', title: 'Salida' }] : []),
            ...(back && depot && (here || last) ? [{ ...depot, text: 'D', kind: 'start', title: 'Depósito' }] : []),
            ...(plan?.stops || stops).map((s, i) => ({ lat: s.lat, lng: s.lng, text: plan ? String(i + 1) : '', kind: plan && i === 0 ? 'next' : '', title: s.client }))]} />
          <div className="panel day three">
            <div>Paradas<b>{stops.length}</b></div><div>Manejo<b>{plan ? time(plan.duration) : '…'}</b></div><div>Recorrido<b>{plan ? km(plan.distance) : '…'}</b></div>
          </div>
        </div>}
        <div className="route-list">
          {stops.length > 0 && <>
            <p className="muted">{plan ? `Mejor orden saliendo desde ${from}. ${plan.streets ? 'Calculado por calles, sin contar el tránsito.' : 'Distancias y tiempos aproximados.'}` : 'Calculando la mejor ruta…'}</p>
            <div className="route-options">
              <button className="alt" onClick={() => { if (here) { setHere(null); return; } setMsg('Buscando tu ubicación…'); whereAmI().then((p) => { setHere(p); setMsg(''); }, (e) => setMsg(e.message)); }}>
                <LocateFixed size={16} />{here ? 'No usar mi ubicación' : 'Salir desde donde estoy'}</button>
              {depot && <Check label="Volver al depósito" checked={back} onChange={setBack} />}
            </div>
            {msg && <p className="muted" role="status">{msg}</p>}
          </>}
          {plan && <ol className="panel stops steps">{plan.stops.map((s, i) => (
            <li key={s.id} className={i ? '' : 'next'}>
              <span className="pin">{i + 1}</span>
              <div>
                <div className="stop"><div><b>{s.client}</b><span className="muted">{s.place}</span></div><span className="amount">{money(s.orders.reduce((t, o) => t + o.total, 0))}</span></div>
                {plan.legs[i] && <p className="muted">{time(plan.legs[i].duration)}, {km(plan.legs[i].distance)}{i ? ' desde la anterior' : ''}</p>}
                <Actions s={s} first={i === 0} />
              </div>
            </li>))}</ol>}
          {lost.length > 0 && <section><h2>Sin ubicación en el mapa</h2>
            <ul className="panel stops">{lost.map((s) => <li key={s.id}><div className="stop"><div><b>{s.client}</b><span className="muted">{s.place || 'Sin dirección'}</span></div></div>
              {can && <div className="stop-actions"><button className="soft" onClick={() => setLocate(s)}><MapPin size={16} />Marcar en el mapa</button></div>}</li>)}</ul>
          </section>}
        </div>
      </div>}
      {order && <DeliveryForm order={order} user={user} settings={settings} onClose={() => { setOrder(null); setHere(null); load(); }} />}
      {locate && <LocationPicker title={`Ubicación de ${locate.client}`} near={near} onSave={(p) => api(`/clients/${locate.id}/location`, p)} onClose={() => { setLocate(null); load(); }} />}
    </Page>
  );
}
