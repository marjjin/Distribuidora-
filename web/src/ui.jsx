import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Search, X, Check as CheckIcon, Plus } from 'lucide-react';

export const toast = (text) => window.dispatchEvent(new CustomEvent('toast', { detail: text }));
export function Toasts() {
  const [text, setText] = useState('');
  useEffect(() => {
    let timer;
    const show = (e) => { setText(e.detail); clearTimeout(timer); timer = setTimeout(() => setText(''), 3500); };
    window.addEventListener('toast', show);
    return () => { window.removeEventListener('toast', show); clearTimeout(timer); };
  }, []);
  return <div role="status" aria-live="polite">{text && <div className="toast"><CheckIcon size={16} />{text}</div>}</div>;
}
export const SearchBox = ({ value, onChange, label }) => (
  <div className="search"><Search size={16} /><input type="search" aria-label={label} placeholder={label} value={value} onChange={(e) => onChange(e.target.value)} /></div>
);
export const Add = ({ children, ...props }) => <button {...props}><Plus size={16} />{children}</button>;
export function Tabs({ value, onChange, items }) {
  return <div className="tabs">{items.map(([k, label, count]) => (
    <button key={k} type="button" aria-pressed={k === value} onClick={() => onChange(k)}>{label}{count > 0 && <span>{count}</span>}</button>))}</div>;
}

export async function api(path, body, method) {
  if (body !== undefined) forget();
  const res = await fetch('/api' + path, body === undefined ? {} : {
    method: method || 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && path !== '/login') location.reload();
    throw new Error(data.error || 'No se pudo conectar con el servidor.');
  }
  if (body !== undefined) forget();
  return data;
}
// Lo último que se vio de cada pantalla queda en memoria: al volver se muestra al instante y se actualiza por detrás.
const cache = new Map(), flying = new Map();
let epoch = 0;
function forget() { epoch += 1; cache.clear(); flying.clear(); }
export function get(path) {
  if (flying.has(path)) return flying.get(path);
  const at = epoch;
  const p = api(path).then((d) => { if (at === epoch) cache.set(path, d); return d; }).finally(() => { if (flying.get(path) === p) flying.delete(path); });
  flying.set(path, p);
  return p;
}
export const prefetch = (path) => { if (!cache.has(path)) get(path).catch(() => {}); };
export function useData(path) {
  const [state, setState] = useState(() => ({ path, data: cache.get(path), error: '' }));
  const turn = useRef(0);
  // Solo vale la última respuesta pedida: una vieja que llega tarde se descarta.
  const load = useCallback(() => {
    const n = ++turn.current;
    return get(path).then((data) => { if (n === turn.current) setState({ path, data, error: '' }); },
      (e) => { if (n === turn.current) setState((s) => ({ path, data: s.data, error: e.message })); });
  }, [path]);
  useEffect(() => { load(); return () => { turn.current += 1; }; }, [load]);
  const same = state.path === path, ready = same || cache.has(path);
  // Al cambiar un filtro queda lo anterior a la vista, atenuado, hasta que llega lo nuevo.
  return { data: same ? state.data : cache.get(path) ?? state.data, error: same ? state.error : '', load, busy: !ready };
}
export const money = (cents) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 }).format((cents || 0) / 100);
// Acepta 1500, 1.500 y 1.500,50.
export function toCents(v) {
  let s = String(v).trim();
  if (s.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replaceAll('.', '').replace(',', '.');
  return Math.round(Number(s) * 100);
}
export const fromCents = (c) => (c ? String(c / 100).replace('.', ',') : '');
export const day = (s) => (s ? (s.length === 10 ? s.split('-').reverse().join('/') : new Date(s).toLocaleDateString('es-AR')) : '');
export const when = (s) => new Date(s).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short', hour12: false });
export const today = () => new Intl.DateTimeFormat('en-CA').format(new Date());

export function dueDay(s) {
  const diff = Math.round((new Date(s + 'T12:00') - new Date(today() + 'T12:00')) / 864e5);
  if (diff === 0) return 'hoy';
  if (diff === 1) return 'mañana';
  if (diff === -1) return 'ayer';
  return new Date(s + 'T12:00').toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });
}

// Silueta de lo que está por aparecer. El tipo lo define cada sección.
export const Shape = createContext('list');
const Bone = ({ w, h }) => <i style={{ width: w, height: h }} />;
const times = (n, f) => Array.from({ length: n }, (_, i) => f(i));
export function Skeleton({ kind, rows = 7 }) {
  const shape = useContext(Shape), k = kind || shape;
  const cards = (n) => <div className="skel-cards">{times(n, (i) => <div key={i} className="panel"><Bone w="55%" /><Bone w="75%" h={22} /></div>)}</div>;
  const list = <div className="panel skel-list">{times(rows, (i) => <div key={i}><span><Bone w={`${58 - (i * 13) % 27}%`} /><Bone w={`${38 - (i * 7) % 17}%`} h={11} /></span><Bone w={74} /></div>)}</div>;
  return (
    <div className="skel" role="status"><span className="sr">Cargando…</span><div aria-hidden="true">
      {k === 'home' ? <>{cards(4)}{list}</>
        : k === 'stats' ? <><div className="skel-bar"><Bone w={380} h={42} /></div>{cards(6)}<div className="panel skel-block"><Bone w="30%" h={17} /><Bone w="100%" h={230} /></div></>
          : k === 'map' ? <div className="planner"><div className="skel-map"><Bone w="100%" h={52} /><Bone w="100%" h="100%" /></div>{list}</div>
            : k === 'form' ? <div className="panel skel-block">{times(5, (i) => <span key={i}><Bone w={110} h={12} /><Bone w="100%" h={40} /></span>)}</div>
              : k === 'rows' ? list
                : <><div className="skel-bar"><Bone w={260} h={38} /><Bone w={130} h={38} /></div>{list}</>}
    </div></div>
  );
}
// Muestra de a tandas para que una lista larga no trabe el teléfono.
export function useMore(rows, reset, size = 50) {
  const [more, setMore] = useState({ reset, n: size });
  const n = more.reset === reset ? more.n : size, left = rows.length - n;
  return [rows.slice(0, n), left > 0 && <button type="button" className="alt more" onClick={() => setMore({ reset, n: n + size * 2 })}>Ver más ({left})</button>];
}
const narrow = matchMedia('(max-width:760px)');
function useNarrow() {
  const [is, set] = useState(narrow.matches);
  useEffect(() => { const on = () => set(narrow.matches); narrow.addEventListener('change', on); return () => narrow.removeEventListener('change', on); }, []);
  return is;
}
export function Page({ title, action, error, data, children }) {
  return (<>
    <div className="head"><h1>{title}</h1>{action}</div>
    {error && <p className="error" role="alert">{error}</p>}
    {data === undefined ? !error && <Skeleton /> : children}
  </>);
}
// En pantallas chicas cada fila se muestra como un renglón compacto definido por `card`.
export function Table({ cols, rows: all, empty, card }) {
  const small = useNarrow(), [rows, more] = useMore(all);
  if (!all.length) return <div className="panel empty">{empty}</div>;
  return (<>
    {!small && <div className="panel table"><table>
      <thead><tr>{cols.map((c, i) => <th key={i} className={c.num ? 'num' : ''}>{c.label}</th>)}</tr></thead>
      <tbody>{rows.map((row, n) => <tr key={row.id ?? n}>{cols.map((c, i) => <td key={i} className={c.num ? 'num' : c.label ? '' : 'act'}>{c.render(row)}</td>)}</tr>)}</tbody>
    </table></div>}
    {small && <ul className="panel list">{rows.map((row, n) => {
      const c = card(row);
      return (
        <li key={row.id ?? n}>
          <div className="main">{c.open ? <button className="open" onClick={c.open}>{c.title}</button> : <b>{c.title}</b>}{c.sub && <div className="muted">{c.sub}</div>}{c.extra}</div>
          <div className="side">{c.right}{c.note && <div>{c.note}</div>}</div>
        </li>
      );
    })}</ul>}
    {more}
  </>);
}
export function Sheet({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => { if (!ref.current.open) ref.current.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose}>
      <div className="sheet">
        <header><h2>{title}</h2><button type="button" className="icon" aria-label="Cerrar" onClick={onClose}><X size={18} /></button></header>
        {children}
      </div>
    </dialog>
  );
}
export function Modal({ title, submit, onSubmit, onClose, children, done }) {
  const ref = useRef(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!ref.current.open) ref.current.showModal(); }, []);
  async function send(e) {
    e.preventDefault(); setBusy(true); setError('');
    try { await onSubmit(); toast(done || 'Guardado'); onClose(); }
    catch (err) { setError(err.message); setBusy(false); }
  }
  return (
    <dialog ref={ref} onClose={onClose}>
      <form className="sheet" onSubmit={send}>
        <header><h2>{title}</h2><button type="button" className="icon" aria-label="Cerrar" onClick={onClose}><X size={18} /></button></header>
        {children}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          <button type="button" className="alt" onClick={onClose}>Cancelar</button>
          <button disabled={busy}>{submit}</button>
        </div>
      </form>
    </dialog>
  );
}
export function Field({ label, value, onChange, options, ...props }) {
  return (<label>{label}
    {options
      ? <select value={value} onChange={(e) => onChange(e.target.value)} {...props}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
      : <input value={value} onChange={(e) => onChange(e.target.value)} {...props} />}
  </label>);
}
export const Check = ({ label, checked, onChange }) => (
  <label className="check"><input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />{label}</label>
);
export function useForm(initial) {
  const [f, setF] = useState(initial);
  const bind = (k) => ({ value: f[k] ?? '', onChange: (v) => setF((x) => ({ ...x, [k]: v })) });
  return [f, bind, setF];
}
