import { lazy, Suspense, useEffect, useState } from 'react';
import { Check as Tick, ChevronLeft, ChevronRight, LocateFixed, MapPin, Maximize2, MessageCircle, Navigation, Play } from 'lucide-react';
import { api, useData, Page, Modal, Check, Tabs, money, today } from '../ui.jsx';
import { whatsapp } from '../share.js';
import { DeliveryForm } from './Delivery.jsx';
import Navigator, { speak } from './Navigator.jsx';
import { meters, planRoute, reorder, syncVisits, visitNumbers } from '../route.js';

const MapView = lazy(() => import('../Map.jsx'));
const Map = (props) => <Suspense fallback={<div className="map skel-map"><i /></div>}><MapView {...props} /></Suspense>;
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

export function LocationPicker({ title, submit = 'Guardar ubicación', done = 'Ubicación guardada', value, near, onSave, onClose }) {
  const [point, setPoint] = useState(value);
  const [msg, setMsg] = useState('');
  return (
    <Modal title={title} submit={submit} done={done} onClose={onClose}
      onSubmit={() => { if (!point) throw new Error('Tocá el mapa para marcar el lugar.'); return onSave(point); }}>
      <p className="muted">Tocá el mapa para marcar el lugar, o usá tu ubicación si estás ahí.</p>
      <Map center={point ? [point.lat, point.lng] : near && [near.lat, near.lng]} onPick={setPoint} markers={point ? [{ ...point, text: '', kind: 'next' }] : []} />
      <button type="button" className="alt" onClick={() => { setMsg('Buscando tu ubicación…'); whereAmI().then((p) => { setPoint(p); setMsg(''); }, (e) => setMsg(e.message)); }}><LocateFixed size={16} />Usar mi ubicación</button>
      {msg && <p className="muted" role="status">{msg}</p>}
    </Modal>
  );
}

const clock = (ms) => new Date(ms).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
// Preferencias del día: se guardan en esta pestaña y no afectan a otros.
function useDaily(name, initial) {
  const key = `${name}-${today()}`;
  const [value, set] = useState(() => { try { return JSON.parse(sessionStorage.getItem(key)) ?? initial; } catch { return initial; } });
  useEffect(() => { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* sin almacenamiento */ } }, [key, value]);
  return [value, set];
}

// Orden del día de cada repartidor: sobrevive a cerrar el navegador.
function useTrips() {
  const [value, set] = useState(() => { try { return JSON.parse(localStorage.getItem('recorrido')) || {}; } catch { return {}; } });
  useEffect(() => { try { localStorage.setItem('recorrido', JSON.stringify(value)); } catch { /* sin almacenamiento */ } }, [value]);
  const trips = value.day === today() ? value : {};
  return [trips, (id, change) => set((v) => { const base = v.day === today() ? v : { day: today() }; return { ...base, [id]: { visits: [], rev: 0, ...base[id], ...change(base[id] || { visits: [], rev: 0 }) } }; })];
}

function Load({ orders, name }) {
  const [ready, setReady] = useDaily(`carga-${name}`, []);
  const goods = new globalThis.Map();
  orders.forEach((o) => o.items.forEach((i) => goods.set(i.name, (goods.get(i.name) || 0) + i.qty)));
  const rows = [...goods].sort((a, b) => a[0].localeCompare(b[0], 'es'));
  const count = rows.filter(([n]) => ready.includes(n)).length;
  return (<>
    <p className="muted">Todo lo que tiene que estar en el vehículo. {count === rows.length ? 'Carga completa.' : `Controlaste ${count} de ${rows.length}.`}</p>
    <ul className="panel load">{rows.map(([n, qty]) => (
      <li key={n}><label className={`check ${ready.includes(n) ? 'ok' : ''}`}><input type="checkbox" checked={ready.includes(n)} onChange={(e) => setReady(e.target.checked ? [...ready, n] : ready.filter((x) => x !== n))} /><span>{n}</span><b>{qty}</b></label></li>))}</ul>
  </>);
}

export default function RoutePlan({ user, settings, go }) {
  const { data, error, load } = useData('/orders?calle=1');
  const [who, setWho] = useState(user.id);
  const [here, setHere] = useState(null);     // desde dónde se calculó
  const [me, setMe] = useState(null);         // posición en vivo
  const [origin, setOrigin] = useDaily('salida', 'auto'); // auto, gps o punto
  const [point, setPoint] = useDaily('punto', null);
  const [choosing, setChoosing] = useState(false);
  const tracking = origin === 'gps';
  const [msg, setMsg] = useState('');
  const [back, setBack] = useDaily('volver', true);
  const [minutes, setMinutes] = useDaily('minutos', 10);
  const [wish, setWish] = useDaily('orden', { first: null, later: [] });
  const [plan, setPlan] = useState(null);
  const [picked, setPicked] = useState(null);
  const [focus, setFocus] = useState(null);
  const [fit, setFit] = useState(0);
  const [view, setView] = useState('paradas');
  const [order, setOrder] = useState(null);
  const [locate, setLocate] = useState(null);
  const [trips, setTrip] = useTrips();
  const [driving, setDriving] = useState(null); // 'gps' o 'demo'
  const [now, setNow] = useState(Date.now());
  const depot = parsePoint(settings.depot);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);

  // Seguimiento en vivo: no se guarda en el servidor. El punto de salida sí se envía al servicio de rutas, si hay uno configurado.
  useEffect(() => {
    if (!tracking) { setMe(null); setHere(null); return; }
    if (!navigator.geolocation) { setMsg('Este dispositivo no permite usar la ubicación.'); setOrigin('auto'); return; }
    setMsg('Buscando tu ubicación…');
    let first = true;
    const id = navigator.geolocation.watchPosition((p) => {
      const at = { lat: p.coords.latitude, lng: p.coords.longitude };
      setMe(at); setMsg('');
      if (first) { first = false; setHere(at); }
    }, (e) => {
      if (e.code === 1) { setMsg('Para usar tu ubicación, dale permiso al navegador.'); setOrigin('auto'); } else if (first) setMsg('Todavía no se encuentra tu ubicación.');
    }, { enableHighAccuracy: true, maximumAge: 10000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [tracking]);

  const out = (data || []).filter((o) => o.status === 'en_reparto');
  const people = [...new globalThis.Map(out.map((o) => [o.deliverer_id, o.deliverer]))];
  const person = user.own_only || people.some(([id]) => id === who) ? who : people[0]?.[0] ?? who;
  const mine = (data || []).filter((o) => o.deliverer_id === person);
  // Varios pedidos del mismo cliente son una sola parada.
  const groups = new globalThis.Map();
  mine.filter((o) => o.status === 'en_reparto').forEach((o) => {
    if (!groups.has(o.client_id)) groups.set(o.client_id, { id: o.client_id, client: o.client, phone: o.phone, balance: o.balance, place: [o.address, o.zone].filter(Boolean).join(', '), lat: o.lat, lng: o.lng, orders: [] });
    groups.get(o.client_id).orders.push(o);
  });
  const all = [...groups.values()];
  const located = all.filter((s) => s.lat != null), lost = all.filter((s) => s.lat == null);
  const done = mine.filter((o) => o.delivered_at && localDay(o.delivered_at) === today()).sort((a, b) => b.delivered_at.localeCompare(a.delivered_at));
  const last = done.find((o) => o.lat != null);
  // Una vez que se empezó, el orden y los números quedan fijos hasta que alguien pida otro orden.
  const trip = trips[person] || { visits: [], rev: 0 };
  const visits = syncVisits(trip.visits, located.map((s) => s.id), [...new Set(done.filter((o) => o.lat != null).map((o) => o.client_id).reverse())]);
  const numbers = visitNumbers(visits);
  const started = visits.some((v) => v.state === 'done') || !!trip.going;
  const fixed = started && trip.visits.length > 0 && !trip.free;
  const stops = fixed ? visits.filter((v) => v.state === 'open').map((v) => groups.get(v.id)) : located;
  const rethink = () => { setPicked(null); setTrip(person, (x) => ({ free: true, rev: x.rev + 1 })); };
  const keepOrder = (ids) => setTrip(person, (x) => ({ visits: reorder(visits, ids), going: true, free: false, rev: x.rev + 1 }));
  // Se sale de la ubicación actual, de la última entrega de hoy o del depósito.
  const chosen = origin === 'punto' ? point : null;
  const start = here || chosen || (last ? { lat: last.lat, lng: last.lng } : depot);
  const from = here ? 'donde estás' : chosen ? 'el punto elegido' : last ? last.client : depot ? 'el depósito' : 'la primera parada';
  const key = JSON.stringify([start, located.map((s) => [s.id, s.lat, s.lng]), back, depot, wish, person, trip.rev]);
  useEffect(() => {
    setPlan(null);
    if (!stops.length) return;
    const stop = new AbortController();
    planRoute({ start, end: back ? depot : null, stops, first: wish.first, later: wish.later, fixed, router: settings.router, signal: stop.signal })
      .then((p) => {
        const sorted = p.order.map((i) => stops[i]);
        setPlan({ ...p, stops: sorted });
        // Mientras se busca el GPS el orden es provisorio.
        if (fixed) setTrip(person, () => ({ visits })); else if (!tracking || here) setTrip(person, () => ({ visits: reorder(visits, sorted.map((s) => s.id)), free: false }));
      }, () => {});
    return () => stop.abort();
  }, [key]);

  // Otra salida u otro final cambian el recorrido: se vuelve a la próxima parada.
  useEffect(() => { setPicked(null); }, [origin, point, back]);

  // Hora estimada: manejo acumulado más el tiempo que lleva cada entrega.
  let t = now;
  const route = (plan?.stops || []).map((s, i) => { t += (plan.legs[i]?.duration || 0) * 1000 + (i ? minutes * 60000 : 0); return { ...s, eta: t, leg: plan.legs[i], n: numbers.get(s.id) }; });
  const finish = route.length ? t + minutes * 60000 + (back && depot ? plan.legs.at(-1).duration * 1000 : 0) : null;
  const at = Math.max(0, route.findIndex((s) => s.id === picked));
  const current = route[at];
  const arrived = me && current && meters(me, current) < 120;
  const show = (i) => { setPicked(route[i].id); setFocus({ lat: route[i].lat, lng: route[i].lng }); };
  const total = (s) => s.orders.reduce((x, o) => x + o.total, 0);
  const can = user.permissions.pedidos === 2;
  const near = depot || stops[0];
  const custom = wish.first || wish.later.length > 0;
  const message = (s) => `Hola, soy ${user.name.split(' ')[0]} de ${settings.business}. Estoy en camino con tu pedido, llego aproximadamente a las ${clock(s.eta)}.`;
  const count = all.length + done.length;
  // La voz tiene que habilitarse con un toque: por eso habla apenas se arranca.
  const drive = (mode) => { try { if (localStorage.getItem('voz-ruta') !== 'no') speak('Calculando el recorrido'); } catch { /* sin almacenamiento */ } setWho(person); setDriving(mode); };

  return (
    <Page title="Ruta" data={data} error={error} action={!user.own_only && people.length > 1 && (
      <select aria-label="Quién reparte" style={{ width: 'auto' }} value={person} onChange={(e) => { setWho(Number(e.target.value)); setPicked(null); }}>{people.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>)}>
      {all.length === 0 ? <div className="panel finished">
        {done.length > 0 ? <><span className="ok"><Tick size={26} /></span><h2>Terminaste el reparto</h2><p className="muted">Hiciste {done.length} {done.length === 1 ? 'entrega' : 'entregas'} hoy.</p>
          {!!user.own_only && user.permissions.caja > 0 && <button onClick={() => go('caja')}>Ver efectivo para rendir</button>}</>
          : <><h2>No hay pedidos en reparto</h2><p className="muted">Cuando cargues pedidos al vehículo, acá aparece el recorrido.</p>{!!user.own_only && <button onClick={() => go('reparto')}>Ir a Reparto</button>}</>}
      </div> : <div className="planner">
        <div className="chart">
          <div className="progress"><div className="bar" aria-hidden="true"><i style={{ width: `${(done.length / count) * 100}%` }} /></div><span>{done.length} de {count} entregas</span></div>
          {stops.length > 0 && can && (person === user.id || user.demo) && <div className="launch">
            {person === user.id && <button className="go-drive" onClick={() => drive('gps')}><Play size={20} />Arrancar recorrido</button>}
            {user.demo && <button className="alt" onClick={() => drive('demo')}>{person === user.id ? 'Simular' : 'Simular recorrido'}</button>}
          </div>}
          {stops.length > 0 && <div className="departure">
            <div role="group" aria-label="Desde dónde salís"><b>Salir desde</b>
              <div className="choice">
                <button type="button" aria-pressed={origin === 'auto'} onClick={() => { setMsg(''); setOrigin('auto'); rethink(); }}>{last ? 'Última entrega' : depot ? 'Depósito' : 'Automático'}</button>
                <button type="button" aria-pressed={tracking} onClick={() => { setOrigin('gps'); rethink(); }}>Donde estoy</button>
                <button type="button" aria-pressed={origin === 'punto'} onClick={() => setChoosing(true)}>Elegir punto</button>
              </div>
            </div>
            {depot && <Check label="Volver al depósito al terminar" checked={back} onChange={(v) => { setBack(v); rethink(); }} />}
            {msg && <p className="muted" role="status">{msg}</p>}
          </div>}
          {stops.length > 0 && <div className="map-frame">
            <Map line={plan?.line} streets={plan?.streets} me={me} focus={focus} fit={fit} onSelect={(id) => { const i = route.findIndex((s) => s.id === id); if (i >= 0) show(i); }}
              markers={[...(depot ? [{ ...depot, text: 'D', kind: 'start', title: 'Depósito' }] : []),
                ...(chosen ? [{ ...chosen, text: 'S', kind: 'start', title: 'Salida' }] : []),
                ...done.filter((o) => o.lat != null && !groups.has(o.client_id)).map((o) => ({ lat: o.lat, lng: o.lng, text: numbers.get(o.client_id) || '', kind: 'past', title: `${o.client}, terminada` })),
                ...(route.length ? route : stops).map((s, i) => ({ id: s.id, lat: s.lat, lng: s.lng, text: started || route.length ? String(numbers.get(s.id)) : '', kind: route.length && i === at ? 'on' : '', title: s.client }))]} />
            <div className="map-tools">
              <button type="button" aria-pressed={tracking} aria-label={me ? 'Centrar en mi ubicación' : 'Usar mi ubicación'} title="Mi ubicación" onClick={() => { if (me) setFocus({ ...me }); else setOrigin('gps'); }}><LocateFixed size={19} /></button>
              <button type="button" aria-label="Ver todo el recorrido" title="Ver todo" onClick={() => setFit(fit + 1)}><Maximize2 size={18} /></button>
            </div>
          </div>}
          {current ? <div className={`current ${arrived ? 'arrived' : ''}`}>
            <div className="current-head">
              <span className="muted">{arrived ? 'Llegaste a la parada' : at === 0 ? `Próxima: parada ${current.n} de ${visits.length}` : `Parada ${current.n} de ${visits.length}`}</span>
              <span className="arrows"><button type="button" className="icon" aria-label="Parada anterior" disabled={at === 0} onClick={() => show(at - 1)}><ChevronLeft size={20} /></button>
                <button type="button" className="icon" aria-label="Parada siguiente" disabled={at === route.length - 1} onClick={() => show(at + 1)}><ChevronRight size={20} /></button></span>
            </div>
            <div className="stop"><div><b>{current.client}</b><span className="muted">{current.place}</span></div><div className="eta"><b>{clock(current.eta)}</b><span className="muted">{current.leg ? `${time(current.leg.duration)}, ${km(current.leg.distance)}` : 'Salida'}</span></div></div>
            <p className="muted">{current.orders.flatMap((o) => o.items.map((i) => `${i.qty} × ${i.name}`)).join(', ')}</p>
            {current.orders.filter((o) => o.comment).map((o) => <p key={o.id} className="hint">{o.comment}</p>)}
            <p><b>{money(total(current))}</b>{current.balance > 0 && <span className="muted"> y debe {money(current.balance)} de antes</span>}</p>
            <div className="current-actions">
              <a className="btn" href={navigateTo(current)} target="_blank" rel="noreferrer"><Navigation size={16} />Ir</a>
              <a className="btn" href={whatsapp(current.phone, message(current))} target="_blank" rel="noreferrer"><MessageCircle size={16} />Avisar</a>
              {can && current.orders.map((o) => <button key={o.id} onClick={() => setOrder(o)}>{current.orders.length > 1 ? `Entregar #${o.id}` : 'Entregar'}</button>)}
            </div>
          </div> : stops.length > 0 && <div className="current"><p className="muted">{fixed ? 'Actualizando el recorrido…' : 'Calculando la mejor ruta…'}</p></div>}
        </div>
        <div className="route-list">
          {finish && <div className="panel day three">
            <div>Terminás<b>{clock(finish)}</b></div><div>Recorrido<b>{km(plan.distance)}</b></div><div>Por entregar<b>{money(all.reduce((x, s) => x + total(s), 0))}</b></div>
          </div>}
          <Tabs value={view} onChange={setView} items={[['paradas', 'Paradas', all.length], ['carga', 'Carga'], ['ajustes', 'Ajustes']]} />
          {view === 'carga' && <Load key={person} name={person} orders={mine.filter((o) => o.status === 'en_reparto')} />}
          {view === 'ajustes' && <div className="panel settings">
            <label>Tiempo en cada parada<select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>{[5, 10, 15, 20, 30].map((x) => <option key={x} value={x}>{x} minutos</option>)}</select></label>
            {custom && <button className="alt" onClick={() => { setWish({ first: null, later: [] }); rethink(); }}>Volver al orden más rápido</button>}
            <p className="muted">{plan?.streets === false ? 'Distancias y tiempos aproximados.' : 'Calculado por calles, sin contar el tránsito.'} {settings.router ? 'Al activar tu ubicación, se envía junto con las paradas al servicio que calcula la ruta. No queda guardada en el sistema.' : 'Tu ubicación no se guarda en el sistema.'}</p>
          </div>}
          {view === 'paradas' && <>
            {route.length > 0 && <p className="muted">{fixed ? 'Recorrido en marcha: el orden y los números no cambian al entregar.' : `${custom ? 'Orden ajustado a mano' : 'El orden más rápido'}, saliendo desde ${from}.`}{custom ? <button className="link" onClick={() => { setWish({ first: null, later: [] }); rethink(); }}>Deshacer</button> : fixed && route.length > 1 && <button className="link" onClick={rethink}>Recalcular el orden</button>}</p>}
            {route.length > 0 && <ol className="panel steps">{route.map((s, i) => (
              <li key={s.id} className={i === at ? 'on' : ''}>
                <span className="pin">{s.n}</span>
                <div>
                  <div className="stop"><div><button className="open" onClick={() => { show(i); if (innerWidth < 1121) window.scrollTo({ top: 0, behavior: 'smooth' }); }}>{s.client}</button><span className="muted">{s.place}</span></div><div className="eta"><b>{clock(s.eta)}</b><span className="muted">{s.leg ? km(s.leg.distance) : ''}</span></div></div>
                  {route.length > 1 && <div className="order-by">
                    {i > 0 && <button className="link" onClick={() => { rethink(); setWish({ first: s.id, later: wish.later.filter((x) => x !== s.id) }); }}>Ir primero</button>}
                    {!wish.later.includes(s.id) ? i < route.length - 1 && <button className="link" onClick={() => { rethink(); setWish({ first: wish.first === s.id ? null : wish.first, later: [...wish.later, s.id] }); }}>Dejar para el final</button>
                      : <span className="tag">Al final</span>}
                    {wish.first === s.id && <span className="tag">Elegida primero</span>}
                  </div>}
                </div>
              </li>))}</ol>}
            {lost.length > 0 && <section><h2>Sin ubicación en el mapa</h2>
              <ul className="panel stops">{lost.map((s) => <li key={s.id}><div className="stop"><div><b>{s.client}</b><span className="muted">{s.place || 'Sin dirección'}</span></div></div>
                {can && <div className="stop-actions"><button className="soft" onClick={() => setLocate(s)}><MapPin size={16} />Marcar en el mapa</button></div>}</li>)}</ul>
            </section>}
            {done.length > 0 && <section><h2>Terminadas</h2>
              <ul className="panel stops">{done.map((o) => <li key={o.id}><div className="stop"><div><b>{o.client}</b><span className="muted">{numbers.has(o.client_id) && !groups.has(o.client_id) && `Parada ${numbers.get(o.client_id)}. `}{{ entregado: 'Entregado', parcial: 'Entrega parcial', rechazado: 'Rechazado' }[o.status]} a las {clock(new Date(o.delivered_at))}</span></div><span className="amount">{money(o.total)}</span></div></li>)}</ul>
            </section>}
          </>}
        </div>
      </div>}
      {driving && data && <Navigator stops={stops} fixed={fixed} numbers={numbers} onOrder={keepOrder}
        past={done.filter((o) => o.lat != null && !groups.has(o.client_id)).map((o) => ({ lat: o.lat, lng: o.lng, text: String(numbers.get(o.client_id)), kind: 'past', title: `${o.client}, terminada` }))} depot={depot} back={back} wish={wish} minutes={minutes} simulate={driving === 'demo'} start={start} user={user} settings={settings} can={can}
        onDeliver={setOrder} onClose={() => { setDriving(null); load(); }} />}
      {order && <DeliveryForm order={order} user={user} settings={settings} onClose={() => { setOrder(null); setPicked(null); if (me) setHere(me); else if (origin === 'punto') setOrigin('auto'); load(); }} />}
      {choosing && <LocationPicker title="Punto de salida" submit="Salir desde acá" done="Ruta actualizada" value={point} near={near} onSave={(p) => { setPoint(p); setOrigin('punto'); rethink(); }} onClose={() => setChoosing(false)} />}
      {locate && <LocationPicker title={`Ubicación de ${locate.client}`} near={near} onSave={(p) => api(`/clients/${locate.id}/location`, p)} onClose={() => { setLocate(null); load(); }} />}
    </Page>
  );
}
