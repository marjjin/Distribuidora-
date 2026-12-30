import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, Minus, Plus, Store, X } from 'lucide-react';
import { api, useData, SearchBox, Tabs, Sheet, Field, toast, money, today } from '../ui.jsx';

const LOW = 10; // a partir de acá se avisa cuánto queda
const read = (key) => { try { return JSON.parse(sessionStorage.getItem(key)) || {}; } catch { return {}; } };
const write = (key, value) => { try { value ? sessionStorage.setItem(key, JSON.stringify(value)) : sessionStorage.removeItem(key); } catch { /* sin almacenamiento */ } };

function Stepper({ product, qty, max, onChange }) {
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

export default function NewOrder({ user, settings, go }) {
  const key = `pedido-${user.id}`;
  const { data, error: loadError } = useData('/orders/options');
  const [draft, setDraft] = useState(() => ({ client: null, date: today(), cart: {}, ...read(key) }));
  const [category, setCategory] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { write(key, draft); }, [key, draft]);

  const products = data?.products || [];
  const client = data?.clients.find((c) => c.id === draft.client);
  const free = settings.allow_no_stock === '1';
  const max = (p) => (free ? 9999 : Math.max(0, p.available));
  const price = (p) => Math.round(p.price * (1 + (client?.percent || 0) / 100));
  const setQty = (id, n) => { setError(''); setDraft((d) => { const cart = { ...d.cart }; if (n) cart[id] = n; else delete cart[id]; return { ...d, cart }; }); };
  const lines = products.filter((p) => draft.cart[p.id]).map((p) => ({ p, qty: draft.cart[p.id], total: draft.cart[p.id] * price(p) }));
  const total = lines.reduce((s, l) => s + l.total, 0);

  const categories = useMemo(() => [...new Set(products.map((p) => p.category || 'Otros'))].sort((a, b) => a.localeCompare(b, 'es')), [data]);
  const clean = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const visible = products.filter((p) => (!category || q || (p.category || 'Otros') === category) && clean(`${p.name} ${p.category}`).includes(clean(q)));
  const groups = categories.map((c) => [c, visible.filter((p) => (p.category || 'Otros') === c)]).filter(([, rows]) => rows.length);

  async function confirm() {
    if (!client) { setOpen('client'); return; }
    setBusy(true); setError('');
    try {
      await api('/orders', { client_id: client.id, delivery_date: draft.date, items: lines.map((l) => ({ product_id: l.p.id, qty: l.qty })) });
      write(key, null);
      toast(settings.require_approval === '1' ? 'Pedido cargado, espera aprobación' : 'Pedido cargado');
      go('pedidos');
    } catch (e) { setError(e.message); setBusy(false); }
  }

  if (!data) return <p className="muted">{loadError || 'Cargando…'}</p>;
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
      <div className="grand"><span>Total</span><b>{money(total)}</b></div>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" disabled={busy || !lines.length} onClick={confirm}>{client || !lines.length ? 'Confirmar pedido' : 'Elegir cliente'}</button>
      {lines.length > 0 && <button type="button" className="link" onClick={() => { setDraft({ ...draft, cart: {} }); setOpen(''); }}>Vaciar pedido</button>}
    </div>
  );

  return (
    <div className="builder">
      <div className="catalog">
        <div className="head"><div className="back">
          <button type="button" className="icon" aria-label="Volver a pedidos" onClick={() => go('pedidos')}><ArrowLeft size={20} /></button><h1>Nuevo pedido</h1>
        </div></div>
        {clientButton}
        <div className="pinned">
          <SearchBox label="Buscar en el catálogo" value={q} onChange={setQ} />
          <Tabs value={q ? '' : category} onChange={(c) => { setCategory(c); setQ(''); window.scrollTo(0, Math.min(window.scrollY, 120)); }} items={[['', 'Todo'], ...categories.map((c) => [c, c])]} />
        </div>
        {groups.map(([name, rows]) => (
          <section key={name}><h2>{name}</h2>
            <ul className="goods">{rows.map((p) => {
              const qty = draft.cart[p.id] || 0;
              return (
                <li key={p.id} className={qty ? 'on' : ''}>
                  <div className="name"><b>{p.name}</b><span className="muted">Por {p.unit}
                    {!free && p.available < 1 ? <em>, sin stock</em> : !free && p.available <= LOW ? <em>, quedan {p.available}</em> : ''}</span></div>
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
        onPick={(id) => { setDraft({ ...draft, client: id }); setError(''); setOpen(''); }} />}
    </div>
  );
}
