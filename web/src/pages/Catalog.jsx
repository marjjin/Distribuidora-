import { useState } from 'react';
import { api, useData, useForm, Page, Table, Modal, Field, Check, SearchBox, Add, Tabs, money, toCents, fromCents, when } from '../ui.jsx';

function ClientForm({ client, lists, user, onClose }) {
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
    </Modal>
  );
}

export function Clients({ user }) {
  const { data, error, load } = useData('/clients');
  const [edit, setEdit] = useState(null);
  const [q, setQ] = useState('');
  const can = user.permissions.clientes === 2;
  const rows = (data?.clients || []).filter((c) => `${c.name} ${c.zone}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Page title="Clientes" data={data} error={error} action={can && <Add onClick={() => setEdit({})}>Nuevo cliente</Add>}>
      <div className="filters"><SearchBox label="Buscar por nombre o zona" value={q} onChange={setQ} /></div>
      <Table rows={rows} empty="No hay clientes para mostrar." card={(c) => ({ title: c.name, open: can ? () => setEdit(c) : null, sub: [c.address, c.zone].filter(Boolean).join(', '),
        right: <span className="amount">{c.balance > 0 ? money(c.balance) : 'Al día'}</span>, note: c.approved ? (c.balance > 0 && <span className="muted">Debe</span>) : <span className="tag warn">Por aprobar</span> })} cols={[
        { label: 'Cliente', render: (c) => <><b>{c.name}</b> {!c.approved && <span className="tag warn">Por aprobar</span>}<div className="muted">{c.address}</div></> },
        { label: 'Zona', render: (c) => c.zone }, { label: 'Teléfono', render: (c) => c.phone }, { label: 'Vendedor', render: (c) => c.seller },
        { label: 'Lista', render: (c) => c.price_list },
        { label: 'Debe', num: true, render: (c) => money(c.balance) },
        { label: '', render: (c) => can && <button className="link" onClick={() => setEdit(c)}>Editar</button> }]} />
      {edit && <ClientForm client={edit} lists={data.lists} user={user} onClose={() => { setEdit(null); load(); }} />}
    </Page>
  );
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
      <Check label="Disponible para la venta" checked={f.active} onChange={(v) => setF({ ...f, active: v })} />
      {!product.id && <p className="muted">El stock inicial se carga en la sección Stock.</p>}
    </Modal>
  );
}

export function Products({ user, start }) {
  const { data, error, load } = useData('/products');
  const [edit, setEdit] = useState(null);
  const [q, setQ] = useState('');
  const can = user.permissions.productos === 2;
  const [view, setView] = useState(start || 'todos');
  const low = (p) => p.active && p.stock - p.reserved <= p.min_stock;
  const rows = (data || []).filter((p) => (view === 'todos' || low(p)) && `${p.name} ${p.category} ${p.sku}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Page title="Productos" data={data} error={error} action={can && <Add onClick={() => setEdit({})}>Nuevo producto</Add>}>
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

function MoveForm({ onClose }) {
  const { data } = useData('/products');
  const [f, bind] = useForm({ product_id: '', reason: 'Compra a proveedor' });
  return (
    <Modal title="Registrar movimiento" submit="Registrar movimiento" onClose={onClose} onSubmit={() => api('/stock/moves', f)}>
      <Field label="Producto" required {...bind('product_id')} options={[['', 'Elegí un producto'], ...(data || []).map((p) => [p.id, `${p.name} (hay ${p.stock})`])]} />
      <Field label="Cantidad (negativa para descontar)" type="number" required {...bind('qty')} />
      <Field label="Motivo" required {...bind('reason')} />
    </Modal>
  );
}

export function Stock({ user }) {
  const { data, error, load } = useData('/stock/moves');
  const [open, setOpen] = useState(false);
  return (
    <Page title="Stock" data={data} error={error} action={user.permissions.stock === 2 && user.permissions.productos > 0 && <button onClick={() => setOpen(true)}>Registrar movimiento</button>}>
      <Table rows={data || []} empty="Todavía no hay movimientos. Registrá el primer ingreso." card={(m) => ({ title: m.product, sub: `${m.reason}, ${m.user}`,
        right: <span className={`amount ${m.qty < 0 ? 'late' : ''}`}>{m.qty > 0 ? '+' : ''}{m.qty}</span>, note: <span className="muted">{when(m.at)}</span> })} cols={[
        { label: 'Fecha', render: (m) => when(m.at) }, { label: 'Producto', render: (m) => m.product },
        { label: 'Cantidad', num: true, render: (m) => <span className={m.qty < 0 ? 'tag bad' : 'tag'}>{m.qty > 0 ? '+' : ''}{m.qty}</span> },
        { label: 'Motivo', render: (m) => m.reason }, { label: 'Usuario', render: (m) => m.user }]} />
      {open && <MoveForm onClose={() => { setOpen(false); load(); }} />}
    </Page>
  );
}
