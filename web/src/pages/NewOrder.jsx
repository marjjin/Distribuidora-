import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, MessageCircle, ChevronRight, Minus, Plus, RotateCcw, Store, X } from 'lucide-react';
import { orderText, whatsapp } from '../share.js';
import { api, useData, SearchBox, Tabs, Sheet, Field, toast, money, today, Skeleton } from '../ui.jsx';

const LOW = 10; // a partir de acá se avisa cuánto queda
const USUAL = '*habituales';
const read = (key) => { try { return JSON.parse(sessionStorage.getItem(key)) || {}; } catch { return {}; } };
const write = (key, value) => { try { value ? sessionStorage.setItem(key, JSON.stringify(value)) : sessionStorage.removeItem(key); } catch { /* sin almacenamiento */ } };

export function startOrder(user, client) {
  const key = `pedido-${user.id}`, draft = read(key);
  write(key, draft.client === client ? draft : { date: today(), cart: {}, client });
}

export function startEdit(user, o) {
  write(`edicion-${user.id}`, { edit: o.id, client: o.client_id, date: o.delivery_date, discount: o.discount, comment: o.comment, cart: Object.fromEntries(o.items.map((i) => [i.product_id, i.qty])) });
}

export function Stepper({ product, qty, max, onChange }) {
  const set = (v) => onChange(product.id, Math.min(max, Math.max(0, Math.floor(Number(v)) || 0)));
  if (!qty) return <button type="button" className="soft" disabled={max < 1} aria-label={`Agregar ${product.name}`} onClick={() => set(1)}><Plus size={16} />Agregar</button>;
  return (
    <div className="stepper" role="group" aria-label={`Cantidad de ${product.name}`}>
      <button type="button" aria-label="Quitar uno" onClick={() => set(qty - 1)}><Minus size={16} /></button>
      <input aria-label="Cantidad" inputMode="numeric" value={qty} onFocus={(e) => e.target.select()} onChange={(e) => set(e.target.value.replace(/\D/g, ''))} />
      <button type="button" aria-label="Sumar uno" disabled={qty >= max} onClick={() => set(qty + 1)}><Plus size={16} /></button>
    </div>
  );
}

function ClientPicker({ clients, onPick, onClose }) {
  const [q, setQ] = useState('');
  const rows = clients.filter((c) => c.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <Sheet title="Elegir cliente" onClose={onClose}>
      <SearchBox label="Buscar cliente" value={q} onChange={setQ} />
      <div className="picker">
        {rows.map((c) => <button key={c.id} type="button" onClick={() => onPick(c.id)}>{c.name}<ChevronRight size={18} /></button>)}
        {!rows.length && <p className="muted">{clients.length ? 'Ningún cliente coincide.' : 'No hay clientes aprobados. Cargalos en la sección Clientes.'}</p>}
      </div>
    </Sheet>
  );
}

export default function NewOrder({ user, settings, start, go }) {
  const editing = start === 'editar';
  const key = `${editing ? 'edicion' : 'pedido'}-${user.id}`;
  const [draft, setDraft] = useState(() => ({ client: null, date: today(), cart: {}, discount: 0, comment: '', ...read(key) }));
  const { data, error: loadError } = useData(`/orders/options${editing ? `?edit=${draft.edit}` : ''}`);
  const [saved, setSaved] = useState(null);
  useEffect(() => { if (editing && !draft.edit) go('pedidos'); }, []);
  const [category, setCategory] = useState(USUAL);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState(null);
  useEffect(() => { if (!saved) write(key, draft); }, [key, draft, saved]);
  useEffect(() => {
    setHistory(null);
    if (!draft.client) return;
    let live = true;
    api(`/orders/usual/${draft.client}`).then((h) => { if (live) setHistory(h); }, () => {});
    return () => { live = false; };
  }, [draft.client]);

  const products = data?.products || [];
  const client = data?.clients.find((c) => c.id === draft.client);
  const free = settings.allow_no_stock === '1';
  const max = (p) => (free ? 9999 : Math.max(0, p.available));
  const price = (p) => Math.round(p.price * (1 + (client?.percent || 0) / 100));
  const setQty = (id, n) => { setError(''); setDraft((d) => { const cart = { ...d.cart }; if (n) cart[id] = n; else delete cart[id]; return { ...d, cart }; }); };
  const lines = products.filter((p) => draft.cart[p.id]).map((p) => ({ p, qty: draft.cart[p.id], total: draft.cart[p.id] * price(p) }));
  // El descuento se aplica al precio de cada producto, igual que en el servidor.
  const discount = Number(draft.discount) || 0, limit = user.own_only ? Number(settings.max_discount) : 90;
  const net = (p) => Math.round(price(p) * (1 - discount / 100));
  const gross = lines.reduce((s, l) => s + l.total, 0);
  const total = lines.reduce((s, l) => s + l.qty * net(l.p), 0);
  const steps = [0, 5, 10, 15, 20].filter((x) => x <= limit);
  if (!steps.includes(discount)) steps.push(discount);

  const categories = useMemo(() => [...new Set(products.map((p) => p.category || 'Otros'))].sort((a, b) => a.localeCompare(b, 'es')), [data]);
  const clean = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const usual = client && history ? history.usual.map((u) => ({ ...u, p: products.find((p) => p.id === u.product_id) })).filter((u) => u.p) : [];
  const usualQty = Object.fromEntries(usual.map((u) => [u.p.id, u.qty]));
  const tab = category === USUAL && !usual.length ? '' : category;
  const onUsual = tab === USUAL && !q;
  const visible = products.filter((p) => (!tab || q || (p.category || 'Otros') === tab) && clean(`${p.name} ${p.category}`).includes(clean(q)));
  const groups = onUsual ? [['Lo que suele llevar', usual.map((u) => u.p)]] : categories.map((c) => [c, visible.filter((p) => (p.category || 'Otros') === c)]).filter(([, rows]) => rows.length);

  function repeat() {
    const cart = { ...draft.cart };
    let missing = 0;
    for (const { product_id, qty } of history.last) {
      const p = products.find((x) => x.id === product_id);
      const n = p ? Math.min(qty, max(p)) : 0;
      if (n < qty) missing += 1;
      if (n) cart[product_id] = Math.max(n, cart[product_id] || 0);
    }
    setDraft({ ...draft, cart });
    toast(missing ? `Último pedido agregado, ${missing === 1 ? 'un producto no tiene' : `${missing} productos no tienen`} stock suficiente` : 'Último pedido agregado');
  }

  async function confirm() {
    if (!client) { setOpen('client'); return; }
    setBusy(true); setError('');
    try {
      const { id } = await api(editing ? `/orders/${draft.edit}` : '/orders', { client_id: client.id, delivery_date: draft.date, discount, comment: draft.comment,
        items: lines.map((l) => ({ product_id: l.p.id, qty: l.qty })) }, editing ? 'PUT' : 'POST');
      setSaved({ id, client: client.name, phone: client.phone, delivery_date: draft.date, discount, comment: draft.comment, total, items: lines.map((l) => ({ name: l.p.name, qty: l.qty, price: net(l.p) })) });
      write(key, null); setOpen(''); window.scrollTo(0, 0);
    } catch (e) { setError(e.message); setBusy(false); }
  }

  if (!data) return loadError ? <p className="error" role="alert">{loadError}</p> : <Skeleton kind="list" />;
  if (saved) return (
    <div className="saved">
      <span className="ok"><Check size={26} /></span>
      <h1>Pedido #{saved.id} {editing ? 'modificado' : 'cargado'}</h1>
      <p>{saved.client}, <b>{money(saved.total)}</b></p>
      {settings.require_approval === '1' && <p className="muted">Queda pendiente hasta que administración lo apruebe.</p>}
      <a className="btn main-btn" href={whatsapp(saved.phone, orderText(saved, settings.business))} target="_blank" rel="noreferrer"><MessageCircle size={18} />Enviar resumen por WhatsApp</a>
      {!editing && <button type="button" className="alt" onClick={() => { setSaved(null); setBusy(false); setDraft({ client: null, date: today(), cart: {}, discount: 0, comment: '' }); }}>Tomar otro pedido</button>}
      <button type="button" className="link" onClick={() => go('pedidos')}>Ver pedidos</button>
    </div>
  );
  const clientButton = (
    <button type="button" className={`client ${client ? '' : 'unset'}`} onClick={() => setOpen('client')}>
      <Store size={18} /><span>{client ? client.name : 'Elegir cliente'}</span><small>{client ? 'Cambiar' : ''}</small>
    </button>
  );
  const cart = (
    <div className="cart">
      {lines.length === 0 ? <p className="muted">Todavía no agregaste productos.</p> : (
        <ul>{lines.map(({ p, qty, total: t }) => (
          <li key={p.id}>
            <div><b>{p.name}</b><span className="muted">{money(price(p))} por {p.unit}</span></div>
            <button type="button" className="icon" aria-label={`Quitar ${p.name}`} onClick={() => setQty(p.id, 0)}><X size={16} /></button>
            <Stepper product={p} qty={qty} max={max(p)} onChange={setQty} />
            <span className="amount">{money(t)}</span>
          </li>
        ))}</ul>
      )}
      <Field label="Fecha de entrega" type="date" min={today()} value={draft.date} onChange={(v) => setDraft({ ...draft, date: v || today() })} />
      {limit > 0 && <Field label="Descuento" value={discount} onChange={(v) => setDraft({ ...draft, discount: Number(v) })} options={steps.map((x) => [x, x ? `${x}%` : 'Sin descuento'])} />}
      <Field label="Nota para la entrega (opcional)" maxLength={300} placeholder="Por ejemplo: entregar por la tarde" value={draft.comment} onChange={(v) => setDraft({ ...draft, comment: v })} />
      {total !== gross && <div className="grand small"><span>Descuento {discount}%</span><span>−{money(gross - total)}</span></div>}
      <div className="grand"><span>Total</span><b>{money(total)}</b></div>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" disabled={busy || !lines.length} onClick={confirm}>{client || !lines.length ? (editing ? 'Guardar cambios' : 'Confirmar pedido') : 'Elegir cliente'}</button>
      {lines.length > 0 && <button type="button" className="link" onClick={() => { setDraft({ ...draft, cart: {} }); setOpen(''); }}>Vaciar pedido</button>}
    </div>
  );

  return (
    <div className="builder">
      <div className="catalog">
        <div className="head"><div className="back">
          <button type="button" className="icon" aria-label="Volver a pedidos" onClick={() => go('pedidos')}><ArrowLeft size={20} /></button><h1>{editing ? `Editar pedido #${draft.edit}` : 'Nuevo pedido'}</h1>
        </div></div>
        {clientButton}
        <div className="pinned">
          <SearchBox label="Buscar en el catálogo" value={q} onChange={setQ} />
          <Tabs value={q ? '' : tab} onChange={(c) => { setCategory(c); setQ(''); window.scrollTo(0, Math.min(window.scrollY, 120)); }} items={[...(usual.length ? [[USUAL, 'Habituales']] : []), ['', 'Todo'], ...categories.map((c) => [c, c])]} />
        </div>
        {groups.map(([name, rows]) => (
          <section key={name}>
            <div className="group"><h2>{name}</h2>{onUsual && <button type="button" className="alt" onClick={repeat}><RotateCcw size={16} />Repetir último pedido</button>}</div>
            <ul className="goods">{rows.map((p) => {
              const qty = draft.cart[p.id] || 0;
              return (
                <li key={p.id} className={qty ? 'on' : ''}>
                  <div className="name"><b>{p.name}</b><span className="muted">Por {p.unit}
                    {!free && p.available < 1 ? <em>, sin stock</em> : !free && p.available <= LOW ? <em>, quedan {p.available}</em> : ''}{onUsual && `, la última vez ${usualQty[p.id]}`}</span></div>
                  <span className="price">{money(price(p))}</span>
                  <Stepper product={p} qty={qty} max={max(p)} onChange={setQty} />
                </li>
              );
            })}</ul>
          </section>
        ))}
        {!groups.length && <div className="panel empty">{products.length ? 'No hay productos que coincidan.' : 'Todavía no hay productos cargados.'}</div>}
      </div>
      <aside className="summary panel"><h2>Pedido</h2>{cart}</aside>
      {lines.length > 0 && <div className="checkout"><button type="button" onClick={() => setOpen('cart')}>
        <span>Ver pedido ({lines.length} {lines.length === 1 ? 'producto' : 'productos'})</span><b>{money(total)}</b></button></div>}
      {open === 'cart' && <Sheet title={client?.name || 'Pedido'} onClose={() => setOpen((o) => (o === 'cart' ? '' : o))}>{cart}</Sheet>}
      {open === 'client' && <ClientPicker clients={data.clients} onClose={() => setOpen((o) => (o === 'client' ? '' : o))}
        onPick={(id) => { setDraft({ ...draft, client: id }); setCategory(USUAL); setQ(''); setError(''); setOpen(''); }} />}
    </div>
  );
}
