import { useState } from 'react';
import { Link2, MapPin, MessageCircle, Percent, Phone } from 'lucide-react';
import Prices from './Prices.jsx';
import { Payment } from './Cash.jsx';
import ClientLink from './ClientLink.jsx';
import { startOrder } from './NewOrder.jsx';
import { whatsapp } from '../share.js';
import { mapUrl } from './Delivery.jsx';
import { LocationPicker, parsePoint } from './RoutePlan.jsx';
import { api, useData, useForm, Page, Table, Modal, Field, Check, SearchBox, Add, Tabs, Sheet, money, toCents, fromCents, when, day, Skeleton } from '../ui.jsx';

function ClientSheet({ client: c, user, business, onOrder, onPay, onEdit, onLocate, onLink, onClose }) {
  const place = [c.address, c.zone].filter(Boolean).join(', ');
  const p = user.permissions;
  const { data: account } = useData(`/clients/${c.id}/account`);
  return (
    <Sheet title={c.name} onClose={onClose}>
      <div className="who"><div className="muted">{place || 'Sin dirección'}</div>{!c.approved && <span className="tag warn">Por aprobar</span>}</div>
      {<div className="stop-actions">
        {(c.address || c.lat != null) && <a className="btn" href={mapUrl(place, c)} target="_blank" rel="noreferrer"><MapPin size={16} />Mapa</a>}
        {c.phone && <a className="btn" href={`tel:${c.phone.replace(/[^\d+]/g, '')}`}><Phone size={16} />{c.phone}</a>}
        {p.pedidos === 2 && <button className="alt" onClick={onLocate}>{c.lat != null ? 'Corregir ubicación' : 'Marcar ubicación'}</button>}
      </div>}
      {onLink && <button className="alt" onClick={onLink}><Link2 size={16} />{c.linked ? 'Link para pedir' : 'Crear link para pedir'}</button>}
      <div className="grand"><span>{c.balance < 0 ? 'Saldo a favor' : 'Debe'}</span><b>{money(Math.abs(c.balance))}</b></div>
      {c.balance > 0 && <a className="btn" href={whatsapp(c.phone, `Hola, te escribo de ${business}. Tu saldo pendiente es de ${money(c.balance)}. Cualquier consulta avisame.`)} target="_blank" rel="noreferrer"><MessageCircle size={16} />Enviar saldo por WhatsApp</a>}
      {account && (account.moves.length > 0 || account.visit) && <div><h2>Últimos movimientos</h2>
        <ul className="items moves">{account.moves.map((m) => <li key={m.kind + m.id}><span>{m.amount > 0 ? `Entrega del pedido #${m.id}` : `Pago, ${m.kind.toLowerCase()}`}<span className="muted">{day(m.at)}</span></span><span className={m.amount < 0 ? 'up' : ''}>{m.amount < 0 ? '−' : ''}{money(Math.abs(m.amount))}</span></li>)}</ul>
        {account.visit && <p className="muted">Última visita sin venta: {day(account.visit.at)}, {account.visit.reason.toLowerCase()}.</p>}
      </div>}
      {!c.approved && user.own_only && <p className="muted">Vas a poder venderle cuando administración lo apruebe.</p>}
      <div className="actions">
        {p.clientes === 2 && <button className="alt" onClick={onEdit}>Editar</button>}
        {p.caja > 0 && <button className="alt" onClick={onPay}>Cobrar</button>}
        {p.pedidos === 2 && !!c.approved && <button onClick={onOrder}>Nuevo pedido</button>}
      </div>
    </Sheet>
  );
}

function ClientForm({ client, lists, user, settings, onClose }) {
  const [f, bind, setF] = useForm(client.id ? { ...client, credit: fromCents(client.credit_limit) } : { price_list_id: lists[0]?.id, approved: 1 });
  return (
    <Modal title={client.id ? 'Editar cliente' : 'Nuevo cliente'} submit="Guardar cliente" onClose={onClose}
      onSubmit={() => api(client.id ? `/clients/${client.id}` : '/clients', { ...f, credit_limit: toCents(f.credit || 0) }, client.id ? 'PUT' : 'POST')}>
      <Field label="Nombre o razón social" required {...bind('name')} />
      <div className="row"><Field label="Teléfono" {...bind('phone')} /><Field label="Zona" {...bind('zone')} /></div>
      <Field label="Dirección" {...bind('address')} />
      {!user.own_only && <>
        <div className="row">
          <Field label="Lista de precios" {...bind('price_list_id')} options={lists.map((l) => [l.id, `${l.name} (${l.percent > 0 ? '+' : ''}${l.percent}%)`])} />
          <Field label="Límite de crédito (vacío: sin límite)" inputMode="decimal" {...bind('credit')} />
        </div>
        <Check label="Aprobado para comprar" checked={f.approved} onChange={(v) => setF({ ...f, approved: v })} />
      </>}
      {!client.id && user.own_only && settings.new_client_approval === '1' && <p className="muted">Administración lo tiene que aprobar antes del primer pedido.</p>}
    </Modal>
  );
}

export function Clients({ user, settings, start, go }) {
  const { data, error, load } = useData('/clients');
  const [edit, setEdit] = useState(null);
  const [view, setView] = useState(start || 'todos');
  const [sheet, setSheet] = useState(null);
  const [pay, setPay] = useState(null);
  const [locate, setLocate] = useState(null);
  const [link, setLink] = useState(null);
  const [q, setQ] = useState('');
  const can = user.permissions.clientes === 2;
  const rows = (data?.clients || []).filter((c) => (view === 'todos' || c.balance > 0) && `${c.name} ${c.zone}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Page title="Clientes" data={data} error={error} action={can && <Add onClick={() => setEdit({})}>Nuevo cliente</Add>}>
      <Tabs value={view} onChange={setView} items={[['todos', 'Todos'], ['deuda', 'Con deuda', (data?.clients || []).filter((c) => c.balance > 0).length]]} />
      <div className="filters"><SearchBox label="Buscar por nombre o zona" value={q} onChange={setQ} /></div>
      <Table rows={rows} empty="No hay clientes para mostrar." card={(c) => ({ title: c.name, open: () => setSheet(c), sub: [c.address, c.zone].filter(Boolean).join(', '),
        right: <span className="amount">{c.balance > 0 ? money(c.balance) : 'Al día'}</span>, note: c.approved ? (c.balance > 0 && <span className="muted">Debe</span>) : <span className="tag warn">Por aprobar</span> })} cols={[
        { label: 'Cliente', render: (c) => <><b>{c.name}</b> {!c.approved && <span className="tag warn">Por aprobar</span>}<div className="muted">{c.address}</div></> },
        { label: 'Zona', render: (c) => c.zone }, { label: 'Teléfono', render: (c) => c.phone }, { label: 'Vendedor', render: (c) => c.seller },
        { label: 'Lista', render: (c) => c.price_list },
        { label: 'Debe', num: true, render: (c) => money(c.balance) },
        { label: '', render: (c) => <button className="link" onClick={() => setSheet(c)}>Ver</button> }]} />
      {sheet && <ClientSheet client={sheet} user={user} business={settings.business} onClose={() => setSheet(null)} onOrder={() => { startOrder(user, sheet.id); go('pedidos/nuevo'); }}
        onPay={() => { setPay(sheet); setSheet(null); }} onLink={settings.shop === '1' && can && sheet.approved ? () => { setLink(sheet); setSheet(null); } : null} onEdit={() => { setEdit(sheet); setSheet(null); }} onLocate={() => { setLocate(sheet); setSheet(null); }} />}
      {locate && <LocationPicker title={`Ubicación de ${locate.name}`} value={locate.lat != null ? { lat: locate.lat, lng: locate.lng } : null} near={parsePoint(settings.depot)}
        onSave={(pt) => api(`/clients/${locate.id}/location`, pt)} onClose={() => { setLocate(null); load(); }} />}
      {link && <ClientLink client={link} business={settings.business} onClose={() => { setLink(null); load(); }} />}
      {pay && <Payment client={pay} clients={data.clients} methods={settings.payment_methods.split(',').map((s) => s.trim())} onClose={() => { setPay(null); load(); }} />}
      {edit && <ClientForm client={edit} lists={data.lists} user={user} settings={settings} onClose={() => { setEdit(null); load(); }} />}
    </Page>
  );
}

function SupplierField(props) {
  const { data } = useData('/suppliers');
  return <Field label="Proveedor" {...props} options={[['', 'Sin asignar'], ...(data || []).map((s) => [s.id, s.name])]} />;
}

function ProductForm({ product, user, onClose }) {
  const [f, bind, setF] = useForm(product.id
    ? { ...product, price: fromCents(product.price), cost: fromCents(product.cost) }
    : { unit: 'unidad', min_stock: 0, active: 1 });
  return (
    <Modal title={product.id ? 'Editar producto' : 'Nuevo producto'} submit="Guardar producto" onClose={onClose}
      onSubmit={() => api(product.id ? `/products/${product.id}` : '/products',
        { ...f, price: toCents(f.price), cost: toCents(f.cost || 0), active: !!f.active }, product.id ? 'PUT' : 'POST')}>
      <Field label="Nombre" required {...bind('name')} />
      <div className="row"><Field label="Categoría" {...bind('category')} /><Field label="Código" {...bind('sku')} />
        <Field label="Unidad" {...bind('unit')} options={['unidad', 'pack', 'caja', 'kilo', 'litro'].map((u) => [u, u])} /></div>
      <div className="row">
        {user.permissions.costos === 2 && <Field label="Precio de costo" required inputMode="decimal" {...bind('cost')} />}
        <Field label="Precio de venta" required inputMode="decimal" {...bind('price')} />
        <Field label="Stock mínimo" type="number" min="0" {...bind('min_stock')} />
      </div>
      {user.permissions.compras === 2 && <SupplierField {...bind('supplier_id')} />}
      <Check label="Disponible para la venta" checked={f.active} onChange={(v) => setF({ ...f, active: v })} />
      {!product.id && <p className="muted">El stock inicial se carga en la sección Stock.</p>}
    </Modal>
  );
}

export function Products(props) {
  return props.start === 'precios' && props.user.permissions.productos === 2 ? <Prices {...props} /> : <ProductList {...props} />;
}

function ProductList({ user, start, go }) {
  const { data, error, load } = useData('/products');
  const [edit, setEdit] = useState(null);
  const [q, setQ] = useState('');
  const can = user.permissions.productos === 2;
  const [view, setView] = useState(start || 'todos');
  const low = (p) => p.active && p.stock - p.reserved <= p.min_stock;
  const rows = (data || []).filter((p) => (view === 'todos' || low(p)) && `${p.name} ${p.category} ${p.sku}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Page title="Productos" data={data} error={error} action={can && <div className="head-actions"><button className="alt" onClick={() => go('productos/precios')}><Percent size={16} />Precios</button><Add onClick={() => setEdit({})}>Nuevo</Add></div>}>
      <Tabs value={view} onChange={setView} items={[['todos', 'Todos'], ['reponer', 'Para reponer', (data || []).filter(low).length]]} />
      <div className="filters"><SearchBox label="Buscar producto o categoría" value={q} onChange={setQ} /></div>
      <Table rows={rows} empty="No hay productos para mostrar." card={(p) => ({ title: p.name, open: can ? () => setEdit(p) : null, sub: [p.category, p.unit].filter(Boolean).join(', '),
        right: <span className="amount">{money(p.price)}</span>, note: !p.active ? <span className="tag bad">Pausado</span> : <span className={low(p) ? 'late' : 'muted'}>{p.stock - p.reserved} disponibles</span> })} cols={[
        { label: 'Producto', render: (p) => <><b>{p.name}</b> {!p.active && <span className="tag bad">Pausado</span>}<div className="muted">{p.sku}</div></> },
        { label: 'Categoría', render: (p) => p.category }, { label: 'Unidad', render: (p) => p.unit },
        ...(user.permissions.costos ? [{ label: 'Costo', num: true, render: (p) => money(p.cost) }] : []),
        { label: 'Precio', num: true, render: (p) => money(p.price) },
        { label: 'En depósito', num: true, render: (p) => p.stock },
        { label: 'Reservado', num: true, render: (p) => p.reserved },
        { label: '', render: (p) => can && <button className="link" onClick={() => setEdit(p)}>Editar</button> }]} />
      {edit && <ProductForm product={edit} user={user} onClose={() => { setEdit(null); load(); }} />}
    </Page>
  );
}

function MoveForm({ products, product, onClose }) {
  const [f, bind] = useForm({ product_id: product?.id || '', kind: 'in', qty: '', reason: 'Compra a proveedor' });
  const chosen = products.find((p) => String(p.id) === String(f.product_id));
  const qty = (f.kind === 'in' ? 1 : -1) * Math.abs(Number(f.qty) || 0);
  return (
    <Modal title="Registrar movimiento" submit="Registrar movimiento" done="Stock actualizado" onClose={onClose}
      onSubmit={() => api('/stock/moves', { product_id: f.product_id, qty, reason: f.reason })}>
      <Field label="Producto" required {...bind('product_id')} options={[['', 'Elegí un producto'], ...products.map((p) => [p.id, p.name])]} />
      <div className="row">
        <Field label="Movimiento" {...bind('kind')} options={[['in', 'Ingreso'], ['out', 'Salida']]} />
        <Field label="Cantidad" type="number" min="1" step="1" inputMode="numeric" required {...bind('qty')} />
      </div>
      <Field label="Motivo" required {...bind('reason')} />
      {chosen && <p>En depósito hay <b>{chosen.stock}</b>{qty !== 0 && <>, van a quedar <b>{chosen.stock + qty}</b></>}.</p>}
    </Modal>
  );
}

function Moves() {
  const { data, error } = useData('/stock/moves');
  if (!data) return error ? <p className="error" role="alert">{error}</p> : <Skeleton kind="rows" />;
  return <Table rows={data} empty="Todavía no hay movimientos. Registrá el primer ingreso." card={(m) => ({ title: m.product, sub: `${m.reason}, ${m.user}`,
    right: <span className={`amount ${m.qty < 0 ? 'late' : ''}`}>{m.qty > 0 ? '+' : ''}{m.qty}</span>, note: <span className="muted">{when(m.at)}</span> })} cols={[
    { label: 'Fecha', render: (m) => when(m.at) }, { label: 'Producto', render: (m) => m.product },
    { label: 'Cantidad', num: true, render: (m) => <span className={m.qty < 0 ? 'late' : ''}>{m.qty > 0 ? '+' : ''}{m.qty}</span> },
    { label: 'Motivo', render: (m) => m.reason }, { label: 'Usuario', render: (m) => m.user }]} />;
}

export function Stock({ user, start }) {
  const { data, error, load } = useData('/stock');
  const [view, setView] = useState(start || 'actual');
  const [q, setQ] = useState('');
  const [move, setMove] = useState(null);
  const [version, setVersion] = useState(0);
  const can = user.permissions.stock === 2;
  const costs = !!user.permissions.costos;
  const all = data || [];
  const free = (p) => p.stock - p.reserved;
  const low = (p) => p.active && free(p) <= p.min_stock;
  const rows = all.filter((p) => (view === 'actual' || low(p)) && `${p.name} ${p.category} ${p.sku}`.toLowerCase().includes(q.toLowerCase()));
  const edit = (p) => (can ? () => setMove({ product: p }) : null);
  return (
    <Page title="Stock" data={data} error={error} action={can && <Add onClick={() => setMove({})}>Movimiento</Add>}>
      <Tabs value={view} onChange={setView} items={[['actual', 'En depósito'], ['reponer', 'Para reponer', all.filter(low).length], ['movimientos', 'Movimientos']]} />
      {view === 'movimientos' ? <Moves key={version} /> : <>
        {view === 'actual' && <div className="panel day">
          <div>Productos con stock<b>{all.filter((p) => p.stock > 0).length}</b></div>
          {costs ? <div>Valor al costo<b>{money(all.reduce((s, p) => s + Math.max(0, p.stock) * p.cost, 0))}</b></div>
            : <div>Para reponer<b>{all.filter(low).length}</b></div>}
        </div>}
        <div className="filters"><SearchBox label="Buscar producto o categoría" value={q} onChange={setQ} /></div>
        <Table rows={rows} empty={q ? 'Ningún producto coincide con la búsqueda.' : view === 'reponer' ? 'No hay productos para reponer.' : 'Todavía no hay productos cargados.'}
          card={(p) => ({ title: p.name, open: edit(p), sub: p.reserved ? `${p.reserved} reservados, ${free(p)} disponibles` : 'Sin reservas',
            right: <span className="amount big">{p.stock}</span>, note: low(p) ? <span className="late">Mínimo {p.min_stock}</span> : <span className="muted">{p.unit}</span> })}
          cols={[
            { label: 'Producto', render: (p) => <><b>{p.name}</b> {!p.active && <span className="tag bad">Pausado</span>}<div className="muted">{p.category}</div></> },
            { label: 'Unidad', render: (p) => p.unit },
            { label: 'En depósito', num: true, render: (p) => <b>{p.stock}</b> },
            { label: 'Reservado', num: true, render: (p) => p.reserved },
            { label: 'Disponible', num: true, render: (p) => <span className={low(p) ? 'late' : ''}>{free(p)}</span> },
            { label: 'Mínimo', num: true, render: (p) => p.min_stock },
            ...(costs ? [{ label: 'Valor al costo', num: true, render: (p) => money(Math.max(0, p.stock) * p.cost) }] : []),
            { label: '', render: (p) => can && <button className="link" onClick={edit(p)}>Mover</button> }]} />
      </>}
      {move && <MoveForm products={all} product={move.product} onClose={() => { setMove(null); setVersion(version + 1); load(); }} />}
    </Page>
  );
}
