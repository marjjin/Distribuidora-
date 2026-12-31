import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUp, ChevronDown, ChevronUp, CircleAlert, FastForward, Flag, LocateFixed, LoaderCircle, MessageCircle, RotateCw, Route as RouteIcon, Volume2, VolumeX, X } from 'lucide-react';
import { money } from '../ui.jsx';
import { whatsapp } from '../share.js';
import { meters, planRoute } from '../route.js';
import { instruction, locate, metersText, metersVoice, navRoute, pointAt, slice, turnAngle } from '../navigate.js';

const NavMap = lazy(() => import('../NavMap.jsx'));
const FlatMap = lazy(() => import('../Map.jsx'));
const clock = (ms) => new Date(ms).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
const mins = (s) => { const t = Math.max(1, Math.round(s / 60)); return t < 60 ? `${t} min` : `${Math.floor(t / 60)} h ${t % 60} min`; };
const NEAR = 40;

export function speak(text) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voices = speechSynthesis.getVoices();
  u.lang = 'es-AR';
  u.voice = voices.find((v) => /es[-_]AR/i.test(v.lang)) || voices.find((v) => /es[-_](419|US|MX)/i.test(v.lang)) || voices.find((v) => /^es/i.test(v.lang)) || null;
  speechSynthesis.speak(u);
}
const readVoice = () => { try { return localStorage.getItem('voz-ruta') !== 'no'; } catch { return true; } };

export default function Navigator({ stops, depot, back, wish, minutes, simulate, start, fixed, numbers, past, onOrder, user, settings, can, onDeliver, onClose }) {
  const [order, setOrder] = useState(() => (fixed ? stops.map((s) => s.id) : null));           // ids en el orden de visita
  const [route, setRoute] = useState(null);
  const [me, setMe] = useState(null);
  const [along, setAlong] = useState(0);
  const [arrivedAt, setArrivedAt] = useState(null);
  const [follow, setFollow] = useState(true);
  const [overview, setOverview] = useState(0);
  const [flat, setFlat] = useState(false);            // sin WebGL: mapa simple
  const [list, setList] = useState(false);
  const [voice, setVoice] = useState(readVoice);
  const [problem, setProblem] = useState('');
  const [status, setStatus] = useState('');
  const [fast, setFast] = useState(false);
  const [now, setNow] = useState(Date.now());
  const ref = useRef({ along: 0, bad: 0, asked: 0, planned: fixed });
  const said = useRef(new Set()), firstTalk = useRef(true);

  const last = back && depot ? { ...depot, id: 'depot', client: 'Depósito', place: 'Fin del recorrido', orders: [] } : null;
  // Lo entregado sale solo; lo que se cargue sobre la marcha va al final.
  const queue = useMemo(() => {
    const ids = order || [];
    return [...ids.map((id) => stops.find((s) => s.id === id)).filter(Boolean), ...stops.filter((s) => !ids.includes(s.id)), ...(last ? [last] : [])];
  }, [order, stops, last?.lat, last?.lng]);
  const target = queue[0];
  const key = queue.map((s) => `${s.id}:${s.lat},${s.lng}`).join('|');
  if (fixed) ref.current.key ??= key;
  ref.current.queue = queue; ref.current.route = route; ref.current.target = target; ref.current.voice = voice; ref.current.fast = fast;
  const say = (text) => { if (ref.current.voice) speak(text); };

  async function ask(from) {
    ref.current.abort?.abort();
    const stop = new AbortController();
    ref.current.abort = stop; ref.current.asked = Date.now(); ref.current.bad = 0;
    try {
      let list = ref.current.queue;
      if (!ref.current.planned && stops.length) {
        const plan = await planRoute({ start: from, end: last, stops, first: wish.first, later: wish.later, router: settings.router, signal: stop.signal });
        list = [...plan.order.map((i) => stops[i]), ...(last ? [last] : [])];
        ref.current.planned = true; ref.current.queue = list; ref.current.key = list.map((s) => `${s.id}:${s.lat},${s.lng}`).join('|');
        setOrder(plan.order.map((i) => stops[i].id)); onOrder(plan.order.map((i) => stops[i].id));
      }
      if (!list.length) return;
      const r = await navRoute([from, ...list], settings.router, stop.signal);
      if (stop.signal.aborted) return;
      ref.current.along = 0; ref.current.route = r; ref.current.heading = undefined; said.current = new Set();
      setRoute(r); setAlong(0); setStatus('');
      if (firstTalk.current) { firstTalk.current = false; say(`Arrancamos. Primera parada: ${list[0].client}, ${mins(r.legs[0].duration).replace('min', 'minutos')}.`); }
    } catch { /* se pidió otra ruta */ }
  }

  // Cada posición nueva, del GPS o de la simulación, pasa por acá.
  function handle(fix) {
    const x = ref.current;
    x.fix = fix;
    if (!x.route) { setMe({ ...fix, heading: fix.heading || 0 }); if (!x.asked) ask(fix); return; }
    const p = locate(x.route, fix, x.along), limit = Math.max(NEAR + 5, Math.min(fix.accuracy || 0, 80));
    const on = p.off < limit;
    if (on) { x.along = p.along; setAlong(p.along); x.bad = 0; }
    else if (++x.bad >= 3 && Date.now() - x.asked > 8000) { setStatus('Recalculando…'); ask(fix); }
    // Sobre la ruta, la calle da un rumbo más estable que el GPS.
    const heading = on ? p.bearing : fix.speed > 1.5 && Number.isFinite(fix.heading) ? fix.heading : x.heading ?? p.bearing;
    x.heading = heading;
    setMe({ ...(on && p.off < 25 ? p.at : { lat: fix.lat, lng: fix.lng }), heading, speed: fix.speed || 0, accuracy: fix.accuracy, ms: fix.ms });
    if (x.target && (meters(fix, x.target) < NEAR || (on && x.route.legs[0].end - p.along < 30))) setArrivedAt(x.target.id);
  }
  ref.current.handle = handle;

  useEffect(() => {
    if (simulate) { const s = start || depot || stops[0]; handle({ lat: s.lat, lng: s.lng, speed: 0, heading: 0, accuracy: 5 }); return; }
    if (!navigator.geolocation) { setProblem('Este dispositivo no permite usar la ubicación.'); return; }
    const id = navigator.geolocation.watchPosition(({ coords: c }) => {
      setProblem('');
      if (ref.current.route && c.accuracy > 150) { setStatus('Señal de GPS débil'); return; }
      setStatus((s) => (s === 'Señal de GPS débil' ? '' : s));
      ref.current.handle({ lat: c.latitude, lng: c.longitude, speed: c.speed || 0, heading: c.heading, accuracy: c.accuracy });
    }, (e) => {
      if (e.code === 1) setProblem('Para navegar hace falta tu ubicación. Permitila en el navegador y volvé a arrancar.');
      else if (!ref.current.fix) setProblem('Todavía no se encuentra tu ubicación. Fijate de tener el GPS prendido y salí a un lugar abierto.');
      else setStatus('Señal de GPS débil');
    }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
    return () => navigator.geolocation.clearWatch(id);
  }, []);
  useEffect(() => {
    if (!simulate) return;
    const t = setInterval(() => {
      const x = ref.current, r = x.route;
      if (!r || !x.target || x.arrived === x.target.id || document.querySelector('dialog[open]')) return;
      const s = Math.min(r.legs[0].end, (x.sim ?? 0) + 11 * 0.5 * (x.fast ? 5 : 1));
      if (x.simRoute !== r) { x.simRoute = r; x.sim = 0; return; }
      x.sim = s;
      x.handle({ ...pointAt(r, s), speed: 11, accuracy: 5, ms: 500 });
    }, 500);
    return () => clearInterval(t);
  }, []);
  ref.current.arrived = arrivedAt;

  // Al entregar, saltear o recargar cambia la lista: se calcula desde donde está.
  useEffect(() => {
    if (!ref.current.planned || ref.current.key === key) return;
    ref.current.key = key; setArrivedAt(null); setFollow(true);
    if (!queue.length) { onClose(); return; }
    ask(ref.current.fix);
    say(`Siguiente destino: ${queue[0].client}.`);
  }, [key]);

  // Pantalla encendida mientras se navega.
  useEffect(() => {
    let lock;
    const keep = async () => { try { if (document.visibilityState === 'visible') lock = await navigator.wakeLock?.request('screen'); } catch { /* no disponible */ } };
    keep(); document.addEventListener('visibilitychange', keep);
    document.body.style.overflow = 'hidden';
    const shell = document.querySelector('.shell'); shell?.setAttribute('inert', '');
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => { document.removeEventListener('visibilitychange', keep); lock?.release?.(); document.body.style.overflow = ''; shell?.removeAttribute('inert'); clearInterval(t); ref.current.abort?.abort(); window.speechSynthesis?.cancel(); };
  }, []);

  const leg = route?.legs[0];
  const arrived = target && arrivedAt === target.id;
  const next = leg?.steps.find((s) => s.at > along + 4);
  const after = next && leg.steps.find((s) => s.at > next.at + 1);
  const left = leg ? Math.max(0, leg.end - along) : 0;
  const toNext = next ? next.at - along : left;
  let t = now;
  const etas = queue.map((s, i) => {
    const l = route?.legs[i];
    if (!l) return null;
    t += (i ? l.duration + minutes * 60 : l.duration * (left / Math.max(1, l.end - l.from))) * 1000;
    return t;
  });
  // Avisos: uno con tiempo y otro al llegar a la esquina.
  useEffect(() => {
    if (!route || !target) return;
    const once = (id, text) => { if (!said.current.has(id)) { said.current.add(id); say(text); } };
    if (arrived) { once(`fin-${target.id}`, target.id === 'depot' ? 'Llegaste al depósito. Terminaste el recorrido.' : `Llegaste a ${target.client}.`); return; }
    if (!next) return;
    const close = Math.max(45, (me?.speed || 0) * 5);
    if (toNext < close) { said.current.add(`${next.at}-lejos`); once(`${next.at}-cerca`, instruction(next)); }
    else if (toNext < 280 && toNext > close + 60) once(`${next.at}-lejos`, `En ${metersVoice(toNext)}, ${instruction(next).replace(/^./, (c) => c.toLowerCase())}`);
  }, [route, along, arrived]);

  const active = useMemo(() => (route ? slice(route, along, route.legs[0].end) : []), [route, along]);
  const later = useMemo(() => (route ? slice(route, route.legs[0].end, route.cum.at(-1)) : []), [route]);
  const place = (s) => (s.id === 'depot' ? 'D' : String(numbers.get(s.id) ?? ''));
  const pins = [...past, ...queue.map((s, i) => ({ lat: s.lat, lng: s.lng, text: place(s), kind: s.id === 'depot' ? 'start' : i === 0 ? 'on' : '', title: s.client }))];
  const toggleVoice = () => { const v = !voice; setVoice(v); try { localStorage.setItem('voz-ruta', v ? 'si' : 'no'); } catch { /* sin almacenamiento */ } if (v) speak('Voz activada'); else window.speechSynthesis?.cancel(); };
  const message = target && `Hola, soy ${user.name.split(' ')[0]} de ${settings.business}. Estoy en camino con tu pedido, llego aproximadamente a las ${clock(etas[0] || now)}.`;
  const Turn = ({ step, size }) => (step ? /roundabout|rotary/.test(step.type) ? <RotateCw size={size} /> : <ArrowUp size={size} style={{ rotate: `${turnAngle(step)}deg` }} /> : <Flag size={size} />);

  return createPortal(
    <section className="nav-mode" aria-label="Navegación">
      <div className="nav-stage">
        {me && <Suspense fallback={null}>{flat
          ? <FlatMap line={active.map(([lng, lat]) => [lat, lng])} me={me} focus={follow ? me : null} fit={overview} markers={pins} onSelect={() => {}} />
          : <NavMap me={me} active={active} later={later} markers={pins} follow={follow} overview={overview} onMove={() => setFollow(false)} onFail={() => setFlat(true)} />}</Suspense>}
        <div className={`nav-banner ${arrived ? 'arrived' : ''}`} aria-live="polite">
          {problem ? <><CircleAlert size={34} /><div><b>{problem}</b></div></>
            : !route ? <><LoaderCircle size={34} className="spin" /><div><b>{me ? 'Calculando la mejor ruta…' : 'Buscando tu ubicación…'}</b></div></>
              : arrived ? <><Flag size={36} /><div><small>Llegaste</small><b>{target.client}</b></div></>
                : <><Turn step={next} size={44} /><div><span className="nav-far">{metersText(toNext)}</span><b>{next ? instruction(next) : route.streets ? `Seguí hasta ${target.client}` : `Andá hacia ${target.client}`}</b>
                  {status ? <small>{status}</small> : after && after.at - next.at < 150 && <small className="nav-then">Después <Turn step={after} size={16} /> {after.name || instruction(after)}</small>}</div></>}
        </div>
        <div className="nav-tools">
          <button type="button" aria-label={voice ? 'Silenciar la voz' : 'Activar la voz'} aria-pressed={voice} onClick={toggleVoice}>{voice ? <Volume2 size={21} /> : <VolumeX size={21} />}</button>
          <button type="button" aria-label="Ver todo el recorrido" onClick={() => { setFollow(false); setOverview(overview + 1); }}><RouteIcon size={21} /></button>
          {simulate && <button type="button" aria-label="Acelerar la simulación" aria-pressed={fast} onClick={() => setFast(!fast)}><FastForward size={21} /></button>}
        </div>
        {!follow && me && <button type="button" className="nav-center" onClick={() => setFollow(true)}><LocateFixed size={19} />Centrar</button>}
        {me && !arrived && <div className="nav-speed"><b>{Math.round((me.speed || 0) * 3.6)}</b>km/h</div>}
        {simulate && <span className="nav-sim">Simulación</span>}
      </div>
      <div className="nav-panel">
        {target && <>
          <div className="nav-row">
            <div className="nav-dest"><b>{target.client}</b><span className="muted">{target.id !== 'depot' && route && `Parada ${place(target)} de ${numbers.size}. `}{target.place}</span></div>
            {!arrived && route && <div className="nav-eta"><b>{clock(etas[0])}</b><span className="muted">{mins(leg.duration * (left / Math.max(1, leg.end)))}, {metersText(left)}</span></div>}
          </div>
          {arrived && target.orders.length > 0 && <p className="muted nav-items">{target.orders.flatMap((o) => o.items.map((i) => `${i.qty} × ${i.name}`)).join(', ')}. <b>{money(target.orders.reduce((s, o) => s + o.total, 0))}</b>{target.balance > 0 && ` y debe ${money(target.balance)} de antes`}</p>}
          {arrived && target.orders.filter((o) => o.comment).map((o) => <p key={o.id} className="hint">{o.comment}</p>)}
        </>}
        {list && <ol className="nav-list">{queue.slice(1).map((s, i) => <li key={s.id}><span className={`pin ${s.id === 'depot' ? 'start' : ''}`}>{place(s)}</span><div><b>{s.client}</b><span className="muted">{s.place}</span></div><b>{etas[i + 1] ? clock(etas[i + 1]) : ''}</b></li>)}
          {stops.length > 1 && target?.id !== 'depot' && <li><button type="button" className="link" onClick={() => { const ids = [...queue.slice(1), target].filter((s) => s.id !== 'depot').map((s) => s.id); setOrder(ids); onOrder(ids); setList(false); }}>Dejar {target.client} para el final</button></li>}</ol>}
        <div className="nav-actions">
          <button type="button" className="alt" aria-label="Terminar la navegación" onClick={onClose}><X size={20} /></button>
          {queue.length > 1 && <button type="button" className="alt nav-more" aria-expanded={list} onClick={() => setList(!list)}>{list ? <ChevronDown size={18} /> : <ChevronUp size={18} />}Próximos ({queue.length - 1})</button>}
          {target && target.id !== 'depot' && !arrived && route && <a className="btn" aria-label="Avisar por WhatsApp" href={whatsapp(target.phone, message)} target="_blank" rel="noreferrer"><MessageCircle size={20} /></a>}
          {target?.id === 'depot' ? <button type="button" className={arrived ? '' : 'alt'} onClick={onClose}>Terminar</button>
            : can && target?.orders.map((o) => <button key={o.id} type="button" className={arrived ? '' : 'soft'} onClick={() => onDeliver(o)}>{target.orders.length > 1 ? `Entregar #${o.id}` : 'Entregar'}</button>)}
        </div>
      </div>
    </section>, document.body);
}
