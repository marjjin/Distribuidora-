import { useEffect, useMemo, useState } from 'react';
import { Check, CircleAlert, ClipboardList, RotateCcw } from 'lucide-react';
import { Field, SearchBox, Sheet, Tabs, Toasts, toast, money, day, Skeleton } from '../ui.jsx';
import { Stepper } from './NewOrder.jsx';

const STATUS = { pendiente: 'Esperando confirmación', aprobado: 'Confirmado', preparado: 'Preparado', en_reparto: 'En camino', entregado: 'Entregado', parcial: 'Entregado en parte', rechazado: 'No entregado', anulado: 'Cancelado' };
const clean = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

async function call(token, path = '', body) {
  let res;
  try { res = await fetch(`/api/shop${path}`, { method: body ? 'POST' : 'GET', headers: { 'X-Shop-Token': token, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) }); }
  catch { throw new Error('No hay conexión. Revisá internet y probá de nuevo.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'No se pudo completar. Probá de nuevo.');
  return data;
}

export default function Shop({ token }) {
  const key = `tienda-${token}`;
  const [data, setData] = useState(null);
  const [gone, setGone] = useState('');
  const [cart, setCart] = useState(() => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } });
  const [f, setF] = useState({ date: '', comment: '' });
  const [q, setQ] = useState(''), [category, setCategory] = useState('');
  const [open, setOpen] = useState('');
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [sent, setSent] = useState(null);
  const load = () => call(token).then((d) => { setData(d); document.title = `Pedidos, ${d.business}`; }, (e) => setGone(e.message));
  useEffect(() => { load(); }, [token]);
  useEffect(() => { try { Object.keys(cart).length ? localStorage.setItem(key, JSON.stringify(cart)) : localStorage.removeItem(key); } catch { /* sin almacenamiento */ } }, [key, cart]);
  const categories = useMemo(() => [...new Set((data?.products || []).map((p) => p.category || 'Otros'))].sort((a, b) => a.localeCompare(b, 'es')), [data]);

  if (gone) return <div className="shop-off"><CircleAlert size={30} /><h1>No pudimos abrir el catálogo</h1><p className="muted">{gone}</p><button className="alt" onClick={() => location.reload()}>Probar de nuevo</button></div>;
  if (!data) return <div className="shop"><main><Skeleton kind="list" /></main></div>;
  const max = (p) => p.max ?? 999;
  const set = (id, n) => { setError(''); setCart((c) => { const x = { ...c }; if (n) x[id] = n; else delete x[id]; return x; }); };
  const lines = data.products.filter((p) => cart[p.id] && max(p) > 0).map((p) => ({ p, qty: Math.min(cart[p.id], max(p)) }));
  const total = lines.reduce((s, l) => s + l.qty * l.p.price, 0);
  const visible = data.products.filter((p) => (!category || q || (p.category || 'Otros') === category) && clean(`${p.name} ${p.category}`).includes(clean(q)));
  const groups = categories.map((c) => [c, visible.filter((p) => (p.category || 'Otros') === c)]).filter(([, r]) => r.length);
  const tomorrow = new Date(new Date(`${data.today}T12:00`).getTime() + 864e5).toLocaleDateString('en-CA');
  function repeat(o) {
    const next = { ...cart }; let missing = 0;
    for (const i of o.items) { const p = data.products.find((x) => x.id === i.product_id); const n = p ? Math.min(i.qty, max(p)) : 0; if (n < i.qty) missing++; if (n) next[i.product_id] = Math.max(n, next[i.product_id] || 0); }
    setCart(next); setOpen(''); toast(missing ? 'Agregamos lo que hay disponible' : 'Productos agregados');
  }
  async function send() {
    setBusy(true); setError('');
    try {
      const r = await call(token, '/orders', { items: lines.map((l) => ({ product_id: l.p.id, qty: l.qty })), delivery_date: f.date || tomorrow, comment: f.comment });
      setSent({ id: r.id, total, date: f.date || tomorrow }); setCart({}); setF({ date: '', comment: '' }); setOpen(''); setData({ ...data, orders: r.orders }); window.scrollTo(0, 0);
    } catch (e) { setError(e.message); load(); }
    setBusy(false);
  }
  const cartView = (
    <div className="cart">
      {lines.length ? <ul>{lines.map(({ p, qty }) => <li key={p.id}><div><b>{p.name}</b><span className="muted">{money(p.price)} por {p.unit}</span></div><span className="amount">{money(qty * p.price)}</span><Stepper product={p} qty={qty} max={max(p)} onChange={set} /></li>)}</ul> : <p className="muted">Todavía no elegiste productos.</p>}
      <Field label="¿Para cuándo lo querés?" type="date" min={data.today} value={f.date || tomorrow} onChange={(v) => setF({ ...f, date: v })} />
      <Field label="Aclaración (opcional)" maxLength={300} placeholder="Por ejemplo: entregar por la mañana" value={f.comment} onChange={(v) => setF({ ...f, comment: v })} />
      <div className="grand"><span>Total</span><b>{money(total)}</b></div>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" disabled={busy || !lines.length} onClick={send}>{busy ? 'Enviando…' : 'Enviar pedido'}</button>
      <p className="muted small">Te confirmamos la disponibilidad y la fecha antes de entregarlo.</p>
    </div>
  );
  return (
    <div className="shop">
      <header className="shop-top"><div className="mark"><i>{data.business[0]}</i><strong>{data.business}</strong></div>
        {data.orders.length > 0 && <button className="alt" onClick={() => setOpen('orders')}><ClipboardList size={16} />Mis pedidos</button>}</header>
      <main>
        {sent ? <div className="saved"><span className="ok"><Check size={26} /></span><h1>¡Pedido enviado!</h1><p>Pedido #{sent.id}, <b>{money(sent.total)}</b></p>
          <p className="muted">Lo pediste para el {day(sent.date)}. {data.seller ? `${data.seller} lo va a revisar` : 'Lo vamos a revisar'} y te confirma la entrega.</p>
          <button onClick={() => { setSent(null); load(); }}>Hacer otro pedido</button><button className="link" onClick={() => setOpen('orders')}>Ver mis pedidos</button></div>
          : <div className="builder"><div className="catalog">
            <h1>Hola, {data.client}</h1><p className="muted">Elegí lo que necesitás y envianos el pedido.{data.demo && ' Es una demostración con datos inventados.'}</p>
            {data.orders[0] && <button className="repeat" onClick={() => repeat(data.orders[0])}><RotateCcw size={18} /><span><b>Repetir tu último pedido</b><small>{data.orders[0].items.slice(0, 3).map((i) => `${i.qty} × ${i.name}`).join(', ')}{data.orders[0].items.length > 3 && ` y ${data.orders[0].items.length - 3} más`}</small></span></button>}
            <div className="pinned"><SearchBox label="Buscar productos" value={q} onChange={setQ} /><Tabs value={q ? '' : category} onChange={(c) => { setCategory(c); setQ(''); }} items={[['', 'Todo'], ...categories.map((c) => [c, c])]} /></div>
            {groups.map(([name, rows]) => <section key={name}><h2>{name}</h2><ul className="goods">{rows.map((p) => { const qty = Math.min(cart[p.id] || 0, max(p)); return (
              <li key={p.id} className={qty ? 'on' : ''}><div className="name"><b>{p.name}</b><span className="muted">Por {p.unit}{p.max === 0 ? <em>, sin stock</em> : p.max && p.max < 999 ? <em>, quedan {p.max}</em> : ''}</span></div><span className="price">{money(p.price)}</span><Stepper product={p} qty={qty} max={max(p)} onChange={set} /></li>); })}</ul></section>)}
            {!groups.length && <div className="panel empty">No encontramos productos con ese nombre.</div>}
          </div>
          <aside className="summary panel"><h2>Tu pedido</h2>{open !== 'cart' && cartView}</aside>
          {lines.length > 0 && <div className="checkout"><button onClick={() => setOpen('cart')}><span>Ver pedido ({lines.length} {lines.length === 1 ? 'producto' : 'productos'})</span><b>{money(total)}</b></button></div>}</div>}
      </main>
      {open === 'cart' && <Sheet title="Tu pedido" onClose={() => setOpen('')}>{cartView}</Sheet>}
      {open === 'orders' && <Sheet title="Mis pedidos" onClose={() => setOpen('')}><ul className="mine">{data.orders.map((o) => <li key={o.id}><div className="stop"><div><b>Pedido #{o.id}</b><span className="muted">{STATUS[o.status]}, para el {day(o.delivery_date)}</span></div><span className="amount">{money(o.total)}</span></div>
        <p className="muted">{o.items.map((i) => `${i.qty} × ${i.name}`).join(', ')}</p>{!sent && <button className="link" onClick={() => repeat(o)}><RotateCcw size={16} />Repetir</button>}</li>)}</ul></Sheet>}
      <Toasts />
    </div>
  );
}
