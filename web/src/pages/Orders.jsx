import { useEffect, useState } from 'react';
import { api, useData, useForm, Page, Table, Modal, Field, Tabs, SearchBox, Add, toast, money, day, today } from '../ui.jsx';

const LABEL = { pendiente: 'Pendiente', aprobado: 'Aprobado', preparado: 'Preparado', en_reparto: 'En reparto', entregado: 'Entregado', parcial: 'Parcial', rechazado: 'Rechazado', anulado: 'Anulado' };
const NEXT = { pendiente: ['aprobado', 'Aprobar'], aprobado: ['preparado', 'Marcar preparado'], preparado: ['en_reparto', 'Enviar a reparto'] };

function NewOrder({ onClose }) {
  const [opts, setOpts] = useState(null);
  const [f, bind] = useForm({ client_id: '', delivery_date: today() });
  const [lines, setLines] = useState([{ product_id: '', qty: 1 }]);
  useEffect(() => { api('/orders/options').then(setOpts); }, []);
  if (!opts) return null;
  const client = opts.clients.find((c) => String(c.id) === f.client_id);
  const price = (l) => Math.round((opts.products.find((p) => String(p.id) === l.product_id)?.price || 0) * (1 + (client?.percent || 0) / 100));
  const set = (i, k, v) => setLines(lines.map((l, n) => (n === i ? { ...l, [k]: v } : l)));
  return (
    <Modal title="Nuevo pedido" submit="Cargar pedido" done="Pedido cargado" onClose={onClose} onSubmit={() => api('/orders', { ...f, items: lines })}>
      <Field label="Cliente" required {...bind('client_id')} options={[['', 'Elegí un cliente'], ...opts.clients.map((c) => [c.id, c.name])]} />
      <Field label="Fecha de entrega" type="date" required {...bind('delivery_date')} />
      {lines.map((l, i) => (
        <div className="row" key={i}>
          <div style={{ flex: 3 }}><Field label="Producto" required value={l.product_id} onChange={(v) => set(i, 'product_id', v)}
            options={[['', 'Elegí un producto'], ...opts.products.map((p) => [p.id, `${p.name} (hay ${p.available})`])]} /></div>
          <div style={{ minWidth: 80 }}><Field label="Cantidad" type="number" min="1" required value={l.qty} onChange={(v) => set(i, 'qty', v)} /></div>
          {lines.length > 1 && <button type="button" className="link" style={{ flex: 0, minWidth: 0 }} onClick={() => setLines(lines.filter((_, n) => n !== i))}>Quitar</button>}
        </div>
      ))}
      <button type="button" className="alt" onClick={() => setLines([...lines, { product_id: '', qty: 1 }])}>Agregar producto</button>
      <p>Total: <b>{money(lines.reduce((s, l) => s + price(l) * (Number(l.qty) || 0), 0))}</b></p>
    </Modal>
  );
}

function Delivery({ order, result, onClose }) {
  const [qty, setQty] = useState(Object.fromEntries(order.items.map((i) => [i.id, i.qty])));
  const [f, bind] = useForm({ note: '' });
  const title = { entregado: 'Confirmar entrega', parcial: 'Entrega parcial', rechazado: 'Entrega rechazada', anulado: 'Anular pedido' }[result];
  return (
    <Modal title={`${title}, pedido #${order.id}`} submit={title} done="Pedido actualizado" onClose={onClose}
      onSubmit={() => api(`/orders/${order.id}/status`, { status: result, delivered: qty, note: f.note })}>
      {result === 'parcial' && order.items.map((i) => (
        <Field key={i.id} label={`${i.name} (pidió ${i.qty})`} type="number" min="0" max={i.qty} value={qty[i.id]} onChange={(v) => setQty({ ...qty, [i.id]: v })} />
      ))}
      {result === 'entregado' ? <p>Se entrega el pedido completo a {order.client}.</p>
        : <Field label="Motivo" required {...bind('note')} />}
    </Modal>
  );
}

export default function Orders({ user }) {
  const { data, error, load } = useData('/orders');
  const [modal, setModal] = useState(null);
  const [filter, setFilter] = useState('abiertos');
  const [seller, setSeller] = useState('');
  const [q, setQ] = useState('');
  const [failure, setFailure] = useState('');
  const [users, setUsers] = useState([]);
  const can = user.permissions.pedidos === 2;
  const office = can && !user.own_only;
  useEffect(() => { if (office) api('/orders/options').then((o) => setUsers(o.deliverers)); }, [office]);
  const act = async (path, body) => {
    setFailure('');
    try { await api(path, body); toast('Pedido actualizado'); } catch (e) { setFailure(e.message); }
    load();
  };
  const open = (s) => ['pendiente', 'aprobado', 'preparado', 'en_reparto'].includes(s);
  const match = (o, k) => k === 'todos' || (k === 'abiertos' ? open(o.status) : o.status === k);
  const base = (data || []).filter((o) => (!seller || o.seller === seller) && `${o.id} ${o.client} ${o.zone}`.toLowerCase().includes(q.toLowerCase()));
  const rows = base.filter((o) => match(o, filter));
  const tab = (k, label) => [k, label, k === 'todos' ? 0 : base.filter((o) => match(o, k)).length];
  const close = () => { setModal(null); load(); };
  return (
    <Page title="Pedidos" data={data} error={error || failure} action={can && <Add onClick={() => setModal({ type: 'new' })}>Nuevo pedido</Add>}>
      <Tabs value={filter} onChange={setFilter} items={[tab('abiertos', 'Abiertos'), tab('pendiente', 'Por aprobar'), tab('aprobado', 'Por preparar'),
        tab('preparado', 'Listos'), tab('en_reparto', 'En reparto'), tab('entregado', 'Entregados'), tab('todos', 'Todos')]} />
      <div className="filters">
        <SearchBox label="Buscar por cliente, zona o número" value={q} onChange={setQ} />
        {!user.own_only && <select aria-label="Vendedor" value={seller} onChange={(e) => setSeller(e.target.value)}>
          <option value="">Todos los vendedores</option>
          {[...new Set((data || []).map((o) => o.seller))].map((s) => <option key={s}>{s}</option>)}
        </select>}
      </div>
      <Table rows={rows} empty="No hay pedidos con este filtro." cols={[
        { label: 'Pedido', render: (o) => <>#{o.id}<div className="muted">{day(o.delivery_date)}</div></> },
        { label: 'Cliente', render: (o) => <><b>{o.client}</b><div className="muted">{o.items.map((i) => `${i.qty} × ${i.name}`).join(', ')}</div></> },
        { label: 'Vendió', render: (o) => o.seller },
        { label: 'Entrega', render: (o) => (office && open(o.status)
          ? <select aria-label={`Quién entrega el pedido ${o.id}`} value={o.deliverer_id} onChange={(e) => act(`/orders/${o.id}/assign`, { deliverer_id: e.target.value })}>
              {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select> : o.deliverer) },
        { label: 'Estado', render: (o) => <span className={`tag ${['rechazado', 'anulado'].includes(o.status) ? 'bad' : ['pendiente', 'parcial'].includes(o.status) ? 'warn' : ''}`}>{LABEL[o.status]}</span> },
        { label: 'Total', num: true, render: (o) => money(o.total) },
        { label: '', render: (o) => can && <>
          {NEXT[o.status] && !(user.own_only && o.status === 'pendiente') && <button className="alt" onClick={() => act(`/orders/${o.id}/status`, { status: NEXT[o.status][0] })}>{NEXT[o.status][1]}</button>}
          {o.status === 'en_reparto' && [['entregado', 'Entregado'], ['parcial', 'Parcial'], ['rechazado', 'Rechazado']].map(([k, v]) => <button key={k} className={k === 'entregado' ? '' : 'alt'} onClick={() => setModal({ type: k, order: o })}>{v}</button>)}
          {office && ['pendiente', 'aprobado', 'preparado'].includes(o.status) && <button className="link" onClick={() => setModal({ type: 'anulado', order: o })}>Anular</button>}
        </> },
      ]} />
      {modal?.type === 'new' && <NewOrder onClose={close} />}
      {modal?.order && <Delivery order={modal.order} result={modal.type} onClose={close} />}
    </Page>
  );
}
