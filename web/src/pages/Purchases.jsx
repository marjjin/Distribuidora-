import { useEffect, useState } from 'react';
import { MessageCircle, Plus, Wand2, X } from 'lucide-react';
import { api, useData, useForm, Page, Tabs, Table, Modal, Sheet, Field, SearchBox, Add, toast, money, toCents, fromCents, day, today, Skeleton } from '../ui.jsx';
import { whatsapp } from '../share.js';
import { Back } from './Prices.jsx';

const methodsOf = (settings) => settings.payment_methods.split(',').map((m) => m.trim());
const suggested = (price, old, cost) => (old > 0 ? Math.max(10000, Math.round((price * cost) / old / 10000) * 10000) : price);

export function SupplierForm({ supplier = {}, onClose, onSaved }) {
  const [f, bind] = useForm({ name: '', phone: '', note: '', ...supplier });
  return (
    <Modal title={supplier.id ? 'Editar proveedor' : 'Nuevo proveedor'} submit="Guardar proveedor" onClose={onClose}
      onSubmit={async () => { const r = await api(supplier.id ? `/suppliers/${supplier.id}` : '/suppliers', f, supplier.id ? 'PUT' : 'POST'); await onSaved?.(r.id); }}>
      <Field label="Nombre" required {...bind('name')} /><Field label="Teléfono" inputMode="tel" {...bind('phone')} /><Field label="Notas" placeholder="Días de entrega, contacto, condiciones" {...bind('note')} />
    </Modal>
  );
}
function Pay({ supplier, settings, onClose }) {
  const [f, bind] = useForm({ amount: supplier.balance > 0 ? fromCents(supplier.balance) : '', method: methodsOf(settings)[0] });
  return (
    <Modal title={`Pago a ${supplier.name}`} submit="Registrar pago" done="Pago registrado" onClose={onClose} onSubmit={() => api(`/suppliers/${supplier.id}/payments`, { amount: toCents(f.amount), method: f.method })}>
      <div className="row"><Field label="Importe" required inputMode="decimal" {...bind('amount')} /><Field label="Medio de pago" {...bind('method')} options={methodsOf(settings).map((m) => [m, m])} /></div>
    </Modal>
  );
}
function SupplierSheet({ supplier: s, can, onPay, onEdit, onBuy, onClose, reload }) {
  const { data, load } = useData(`/suppliers/${s.id}/account`);
  const [undo, setUndo] = useState(null);
  return (<>
    <Sheet title={s.name} onClose={onClose}>
      {s.note && <p className="muted">{s.note}</p>}
      <div className="grand"><span>{s.balance < 0 ? 'A tu favor' : 'Le debés'}</span><b>{money(Math.abs(s.balance))}</b></div>
      {s.phone && <div className="stop-actions"><a className="btn" href={whatsapp(s.phone, 'Hola, ')} target="_blank" rel="noreferrer"><MessageCircle size={16} />WhatsApp</a></div>}
      {data?.length > 0 && <div><h2>Movimientos</h2><ul className="items moves">{data.map((m) => (
        <li key={m.kind + m.id} className={m.voided_at ? 'void' : ''}><span>{m.kind === 'compra' ? `Compra #${m.id}` : `Pago, ${m.method.toLowerCase()}`}<span className="muted">{day(m.date || m.at)}{m.number && `, ${m.number}`}{m.voided_at && ', anulado'}</span></span>
          <span className="amount">{m.amount < 0 ? '−' : ''}{money(Math.abs(m.amount))}{can && m.kind === 'pago' && !m.voided_at && <button className="link" onClick={() => setUndo(m)}>Anular</button>}</span></li>))}</ul></div>}
      {can && <div className="actions"><button className="alt" onClick={onEdit}>Editar</button><button className="alt" onClick={onPay}>Pagar</button><button onClick={onBuy}>Cargar compra</button></div>}
    </Sheet>
    {undo && <Modal title="Anular pago" submit="Anular pago" done="Pago anulado" onClose={() => { setUndo(null); load(); reload(); }} onSubmit={() => api(`/supplier-payments/${undo.id}/void`, {})}><p>{money(-undo.amount)} a {s.name}. La deuda vuelve a aumentar.</p></Modal>}
  </>);
}

const PRESET = 'compra-proveedor';
function NewPurchase({ user, settings, go }) {
  const { data, error: loadError, load } = useData('/purchases/options');
  const [f, bind, setF] = useForm({ supplier_id: (() => { try { return sessionStorage.getItem(PRESET) || ''; } catch { return ''; } })(), date: today(), number: '', payment: 'nada', paid: '', method: methodsOf(settings)[0] });
  const [lines, setLines] = useState([]);
  const [keep, setKeep] = useState([]);   // productos que no ajustan su precio
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { try { sessionStorage.removeItem(PRESET); } catch { /* sin almacenamiento */ } }, []);
  if (!data) return loadError ? <p className="error" role="alert">{loadError}</p> : <Skeleton kind="form" />;
  const by = (id) => data.products.find((p) => p.id === id);
  const add = (list) => { setError(''); setLines((x) => [...x, ...list.filter((l) => !x.some((y) => y.id === l.id))]); };
  const set = (id, k, v) => { setError(''); setLines(lines.map((l) => (l.id === id ? { ...l, [k]: v } : l))); };
  const line = (p, qty = 1) => ({ id: p.id, qty: String(qty), cost: fromCents(p.cost) });
  const mine = data.products.filter((p) => !f.supplier_id || String(p.supplier_id) === String(f.supplier_id));
  const missing = f.supplier_id ? mine.filter((p) => p.available <= p.min_stock && !lines.some((l) => l.id === p.id)) : [];
  const found = q ? data.products.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()) && !lines.some((l) => l.id === p.id)).slice(0, 6) : [];
  const cents = (l) => toCents(l.cost || 0) || 0;
  const total = lines.reduce((s, l) => s + (Number(l.qty) || 0) * cents(l), 0);
  const canPrice = user.permissions.productos === 2;
  const moved = lines.map((l) => ({ p: by(l.id), cost: cents(l) })).filter(({ p, cost }) => cost > 0 && p.cost > 0 && cost !== p.cost).map((x) => ({ ...x, next: suggested(x.p.price, x.p.cost, x.cost) })).filter((x) => x.next !== x.p.price);
  async function save(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const paid = f.payment === 'todo' ? total : f.payment === 'parte' ? toCents(f.paid) : 0;
      if (f.payment === 'parte' && !(paid > 0)) throw new Error('Ingresá cuánto pagaste.');
      const r = await api('/purchases', { supplier_id: f.supplier_id, date: f.date, number: f.number, paid: paid || undefined, method: f.method, reprice: canPrice ? moved.filter((m) => !keep.includes(m.p.id)).map((m) => m.p.id) : [],
        items: lines.map((l) => ({ product_id: l.id, qty: l.qty, cost: cents(l) })) });
      toast(`Compra cargada${r.repriced ? `, ${r.repriced} ${r.repriced === 1 ? 'precio ajustado' : 'precios ajustados'}` : ''}`); go('compras');
    } catch (err) { setError(err.message); setBusy(false); }
  }
  return (
    <Page title={<Back title="Cargar compra" label="Volver a compras" onClick={() => go('compras')} />} data={data}>
      <form className="purchase" onSubmit={save}>
        <div className="panel tool">
          <div className="row"><Field label="Proveedor" required {...bind('supplier_id')} options={[['', 'Elegí un proveedor'], ...data.suppliers.map((s) => [s.id, s.name])]} />
            <button type="button" className="alt fixed" onClick={() => setAdding(true)}><Plus size={16} />Nuevo</button></div>
          <div className="row"><Field label="Fecha" type="date" max={today()} required {...bind('date')} /><Field label="Factura o remito (opcional)" {...bind('number')} /></div>
        </div>
        <section><h2>Productos</h2>
          {missing.length > 0 && <button type="button" className="soft suggest" onClick={() => add(missing.map((p) => line(p, Math.max(1, Math.max(p.min_stock * 2, p.sold) - p.available))))}><Wand2 size={16} />Agregar lo que falta reponer ({missing.length})</button>}
          <SearchBox label="Buscar un producto para agregar" value={q} onChange={setQ} />
          {q && <ul className="panel results">{found.map((p) => <li key={p.id}><button type="button" onClick={() => { add([line(p)]); setQ(''); }}><span>{p.name}<small>{p.stock} en depósito</small></span><Plus size={18} /></button></li>)}{!found.length && <li className="empty">No hay productos para agregar con ese nombre.</li>}</ul>}
          {lines.length > 0 ? <ul className="panel buy">{lines.map((l) => { const p = by(l.id); return (
            <li key={l.id}><div className="stop"><div><b>{p.name}</b><span className="muted">Último costo {money(p.cost)}, hay {p.stock}</span></div><button type="button" className="icon" aria-label={`Quitar ${p.name}`} onClick={() => setLines(lines.filter((x) => x.id !== l.id))}><X size={16} /></button></div>
              <div className="row"><Field label="Cantidad" type="number" min="1" step="1" inputMode="numeric" required value={l.qty} onChange={(v) => set(l.id, 'qty', v)} /><Field label={`Costo por ${p.unit}`} inputMode="decimal" required value={l.cost} onChange={(v) => set(l.id, 'cost', v)} /><div className="sub"><small>Subtotal</small><b>{money((Number(l.qty) || 0) * cents(l))}</b></div></div></li>); })}</ul>
            : !q && <div className="panel empty">Buscá los productos que compraste para cargarlos.</div>}
        </section>
        {canPrice && moved.length > 0 && <section><h2>Cambió el costo: ¿ajustar el precio?</h2><p className="muted">Con el precio sugerido mantenés la misma ganancia.</p>
          <ul className="panel load prices">{moved.map(({ p, cost, next }) => <li key={p.id}><label className="check"><input type="checkbox" checked={!keep.includes(p.id)} onChange={(e) => setKeep(e.target.checked ? keep.filter((x) => x !== p.id) : [...keep, p.id])} />
            <span><b>{p.name}</b><small>Costo {money(p.cost)} a {money(cost)}</small></span><span className="after"><b>{money(next)}</b><small><s>{money(p.price)}</s></small></span></label></li>)}</ul></section>}
        <div className="panel tool">
          <div className="grand"><span>Total de la compra</span><b>{money(total)}</b></div>
          <div role="group" aria-label="Pago"><b>¿La pagaste?</b><div className="choice">{[['nada', 'Queda a pagar'], ['parte', 'Una parte'], ['todo', 'Todo']].map(([k, t]) => <button key={k} type="button" aria-pressed={f.payment === k} onClick={() => setF({ ...f, payment: k })}>{t}</button>)}</div></div>
          {f.payment !== 'nada' && <div className="row">{f.payment === 'parte' && <Field label="Importe pagado" required inputMode="decimal" {...bind('paid')} />}<Field label="Medio de pago" {...bind('method')} options={methodsOf(settings).map((m) => [m, m])} /></div>}
          {error && <p className="error" role="alert">{error}</p>}
          <button disabled={busy || !lines.length}>Guardar compra</button>
        </div>
      </form>
      {adding && <SupplierForm onClose={() => setAdding(false)} onSaved={async (id) => { await load(); setF((x) => ({ ...x, supplier_id: String(id) })); }} />}
    </Page>
  );
}

function List({ user, settings, start, go }) {
  const suppliers = useData('/suppliers'), purchases = useData('/purchases');
  const [view, setView] = useState(start || 'compras');
  const [q, setQ] = useState('');
  const [sheet, setSheet] = useState(null), [form, setForm] = useState(null), [paying, setPaying] = useState(null), [bill, setBill] = useState(null), [undo, setUndo] = useState(null);
  const can = user.permissions.compras === 2;
  const load = () => { suppliers.load(); purchases.load(); };
  const s = suppliers.data || [], c = purchases.data || [], month = today().slice(0, 7);
  const buy = (id) => { try { id ? sessionStorage.setItem(PRESET, id) : sessionStorage.removeItem(PRESET); } catch { /* sin almacenamiento */ } go('compras/nueva'); };
  const match = (x) => x.toLowerCase().includes(q.toLowerCase());
  const shown = sheet && s.find((x) => x.id === sheet);
  return (
    <Page title="Compras" data={suppliers.data && purchases.data} error={suppliers.error || purchases.error} action={can && (view === 'proveedores' ? <Add onClick={() => setForm({})}>Nuevo proveedor</Add> : <Add onClick={() => buy()}>Cargar compra</Add>)}>
      <Tabs value={view} onChange={(v) => { setView(v); setQ(''); }} items={[['compras', 'Compras'], ['proveedores', 'Proveedores']]} />
      <div className="panel day"><div>Comprado este mes<b>{money(c.filter((x) => !x.voided_at && x.date.startsWith(month)).reduce((a, x) => a + x.total, 0))}</b></div><div>Deuda a proveedores<b>{money(s.reduce((a, x) => a + Math.max(0, x.balance), 0))}</b></div></div>
      <div className="filters"><SearchBox label={view === 'compras' ? 'Buscar por proveedor o producto' : 'Buscar proveedor'} value={q} onChange={setQ} /></div>
      {view === 'compras' ? <Table rows={c.filter((x) => match(`${x.supplier} ${x.number} ${x.items.map((i) => i.name).join(' ')}`))} empty="No hay compras para mostrar."
        card={(x) => ({ title: x.supplier, open: () => setBill(x), sub: `#${x.id}, ${day(x.date)}${x.number ? `, ${x.number}` : ''}`, right: <span className="amount">{money(x.total)}</span>, note: x.voided_at ? <span className="tag bad">Anulada</span> : <span className="muted">{x.items.length} {x.items.length === 1 ? 'producto' : 'productos'}</span> })}
        cols={[{ label: 'Compra', render: (x) => `#${x.id}` }, { label: 'Proveedor', render: (x) => <b>{x.supplier}</b> }, { label: 'Fecha', render: (x) => day(x.date) }, { label: 'Comprobante', render: (x) => x.number }, { label: 'Cargó', render: (x) => x.user },
          { label: 'Total', num: true, render: (x) => money(x.total) }, { label: '', render: (x) => <>{x.voided_at && <span className="tag bad">Anulada</span>}<button className="link" onClick={() => setBill(x)}>Ver</button></> }]} />
        : <Table rows={s.filter((x) => match(x.name))} empty="Todavía no hay proveedores." card={(x) => ({ title: x.name, open: () => setSheet(x.id), sub: `${x.products} ${x.products === 1 ? 'producto' : 'productos'}`, right: <span className="amount">{x.balance > 0 ? money(x.balance) : 'Al día'}</span>, note: x.balance > 0 && <span className="muted">Le debés</span> })}
          cols={[{ label: 'Proveedor', render: (x) => <b>{x.name}</b> }, { label: 'Teléfono', render: (x) => x.phone }, { label: 'Productos', num: true, render: (x) => x.products }, { label: 'Le debés', num: true, render: (x) => money(x.balance) }, { label: '', render: (x) => <button className="link" onClick={() => setSheet(x.id)}>Ver</button> }]} />}
      {shown && <SupplierSheet supplier={shown} can={can} reload={load} onClose={() => setSheet(null)} onPay={() => { setPaying(shown); setSheet(null); }} onEdit={() => { setForm(shown); setSheet(null); }} onBuy={() => buy(shown.id)} />}
      {form && <SupplierForm supplier={form} onClose={() => { setForm(null); load(); }} />}
      {paying && <Pay supplier={paying} settings={settings} onClose={() => { setPaying(null); load(); }} />}
      {bill && <Sheet title={`Compra #${bill.id}`} onClose={() => setBill(null)}>
        <div className="who"><div><b>{bill.supplier}</b><div className="muted">{day(bill.date)}{bill.number && `, ${bill.number}`}</div></div>{bill.voided_at && <span className="tag bad">Anulada</span>}</div>
        <ul className="items">{bill.items.map((i) => <li key={i.id}><span>{i.name}<span className="muted">{i.qty} × {money(i.cost)}</span></span><span>{money(i.qty * i.cost)}</span></li>)}<li className="sum"><span>Total</span><span>{money(bill.total)}</span></li></ul>
        {can && !bill.voided_at && <div className="actions"><button className="alt danger" onClick={() => { setUndo(bill); setBill(null); }}>Anular compra</button></div>}
      </Sheet>}
      {undo && <Modal title={`Anular compra #${undo.id}`} submit="Anular compra" done="Compra anulada" onClose={() => { setUndo(null); load(); }} onSubmit={() => api(`/purchases/${undo.id}/void`, {})}>
        <p>Se descuenta la mercadería del stock y {money(undo.total)} de la deuda.</p><p className="muted">Los pagos registrados y los costos no cambian. Los costos se pueden volver atrás desde Productos, Precios, Historial.</p></Modal>}
    </Page>
  );
}
export default function Purchases(props) {
  return props.start === 'nueva' && props.user.permissions.compras === 2 ? <NewPurchase {...props} /> : <List {...props} />;
}
