import { useCallback, useEffect, useRef, useState } from 'react';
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
  const res = await fetch('/api' + path, body === undefined ? {} : {
    method: method || 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && path !== '/login') location.reload();
    throw new Error(data.error || 'No se pudo conectar con el servidor.');
  }
  return data;
}
export function useData(path) {
  const [data, setData] = useState(undefined);
  const [error, setError] = useState('');
  const load = useCallback(() => api(path).then((d) => { setData(d); setError(''); }, (e) => setError(e.message)), [path]);
  useEffect(() => { load(); }, [load]);
  return { data, error, load };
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

export function Page({ title, action, error, data, children }) {
  return (<>
    <div className="head"><h1>{title}</h1>{action}</div>
    {error && <p className="error" role="alert">{error}</p>}
    {data === undefined ? <p className="muted">{error ? '' : 'Cargando…'}</p> : children}
  </>);
}
// En pantallas chicas cada fila se muestra como un renglón compacto definido por `card`.
export function Table({ cols, rows, empty, card }) {
  if (!rows.length) return <div className="panel empty">{empty}</div>;
  return (<>
    <div className="panel table"><table>
      <thead><tr>{cols.map((c, i) => <th key={i} className={c.num ? 'num' : ''}>{c.label}</th>)}</tr></thead>
      <tbody>{rows.map((row, n) => <tr key={row.id ?? n}>{cols.map((c, i) => <td key={i} className={c.num ? 'num' : c.label ? '' : 'act'}>{c.render(row)}</td>)}</tr>)}</tbody>
    </table></div>
    <ul className="panel list">{rows.map((row, n) => {
      const c = card(row);
      return (
        <li key={row.id ?? n}>
          <div className="main">{c.open ? <button className="open" onClick={c.open}>{c.title}</button> : <b>{c.title}</b>}{c.sub && <div className="muted">{c.sub}</div>}{c.extra}</div>
          <div className="side">{c.right}{c.note && <div>{c.note}</div>}</div>
        </li>
      );
    })}</ul>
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
