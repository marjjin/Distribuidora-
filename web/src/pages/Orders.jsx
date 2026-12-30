import { useEffect, useState } from 'react';
import { api, useData, useForm, Page, Modal, Field, Tabs, SearchBox, Add, Sheet, toast, money, dueDay, today } from '../ui.jsx';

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

const OPEN = ['pendiente', 'aprobado', 'preparado', 'en_reparto'];
const isOpen = (o) => OPEN.includes(o.status);
const isLate = (o) => isOpen(o) && o.delivery_date < today();
const State = ({ o }) => <span className={`tag ${['rechazado', 'anulado'].includes(o.status) ? 'bad' : ['pendiente', 'parcial'].includes(o.status) ? 'warn' : o.status === 'entregado' ? 'done' : ''}`}>{LABEL[o.status]}</span>;
const Due = ({ o }) => <span className={isLate(o) ? 'late' : ''}>{isOpen(o) ? 'entrega' : 'para'} {dueDay(o.delivery_date)}</span>;

function Detail({ order: o, users, office, can, next, onNext, onAssign, onResult, onClose }) {
  const closed = ['entregado', 'parcial', 'rechazado'].includes(o.status);
  return (
    <Sheet title={`Pedido #${o.id}`} onClose={onClose}>
      <div className="who"><div><b>{o.client}</b><div className="muted">{[o.address, o.zone].filter(Boolean).join(', ')}</div></div><State o={o} /></div>
      <ul className="items">
        {o.items.map((i) => <li key={i.id}><span>{i.name}<span className="muted">{i.qty} × {money(i.price)}{closed && i.delivered_qty < i.qty && `, entregado ${i.delivered_qty}`}</span></span><span>{money((closed ? i.delivered_qty : i.qty) * i.price)}</span></li>)}
        <li className="sum"><span>Total</span><span>{money(o.total)}</span></li>
      </ul>
      <dl>
        <dt>Fecha</dt><dd className={isLate(o) ? 'late' : ''}>{o.delivery_date.split('-').reverse().join('/')}{isLate(o) && ', atrasado'}</dd>
        <dt>Vendió</dt><dd>{o.seller}</dd>
        <dt>Entrega</dt><dd>{office && isOpen(o) && users.length
          ? <select aria-label="Quién entrega" value={o.deliverer_id} onChange={(e) => onAssign(e.target.value)}>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
          : o.deliverer}</dd>
        {o.note && <><dt>Motivo</dt><dd>{o.note}</dd></>}
      </dl>
      {can && isOpen(o) && <div className="actions wide">
        {o.status === 'en_reparto' ? <>
          <button className="alt" onClick={() => onResult('rechazado')}>Rechazado</button>
          <button className="alt" onClick={() => onResult('parcial')}>Parcial</button>
          <button onClick={() => onResult('entregado')}>Entregado</button>
        </> : <>
          {office && <button className="alt danger" onClick={() => onResult('anulado')}>Anular</button>}
          {next && <button onClick={onNext}>{next[1]}</button>}
        </>}
      </div>}
    </Sheet>
  );
}

export default function Orders({ user, start }) {
  const { data, error, load } = useData('/orders');
  const [modal, setModal] = useState(null);
  const [filter, setFilter] = useState(start || 'abiertos');
  const [seller, setSeller] = useState('');
  const [q, setQ] = useState('');
  const [failure, setFailure] = useState('');
  const [users, setUsers] = useState([]);
  const can = user.permissions.pedidos === 2;
  const office = can && !user.own_only;
  useEffect(() => { if (office) api('/orders/options').then((o) => setUsers(o.deliverers), () => {}); }, [office]);
  const act = async (path, body) => {
    setFailure('');
    try { await api(path, body); toast('Pedido actualizado'); } catch (e) { setFailure(e.message); setModal(null); }
    load();
  };
  const nextOf = (o) => (can && !(user.own_only && o.status === 'pendiente') ? NEXT[o.status] : null);
  const advance = (o) => { setModal(null); act(`/orders/${o.id}/status`, { status: NEXT[o.status][0] }); };
  const match = (o, k) => k === 'todos' || (k === 'abiertos' ? isOpen(o) : k === 'atrasados' ? isLate(o) : o.status === k);
  const base = (data || []).filter((o) => (!seller || o.seller === seller) && `${o.id} ${o.client} ${o.zone}`.toLowerCase().includes(q.toLowerCase()));
  const rows = base.filter((o) => match(o, filter));
  const tab = (k, label) => [k, label, ['todos', 'entregado'].includes(k) ? 0 : base.filter((o) => match(o, k)).length];
  const late = tab('atrasados', 'Atrasados');
  const sellers = [...new Set((data || []).map((o) => o.seller))];
  const close = () => { setModal(null); load(); };
  const shown = modal?.type === 'detail' && data?.find((o) => o.id === modal.id);
  return (
    <Page title="Pedidos" data={data} error={error || failure} action={can && <Add onClick={() => setModal({ type: 'new' })}>Nuevo pedido</Add>}>
      <Tabs value={filter} onChange={setFilter} items={[tab('abiertos', 'Abiertos'), ...(late[2] || filter === 'atrasados' ? [late] : []), tab('pendiente', 'Por aprobar'),
        tab('aprobado', 'Por preparar'), tab('preparado', 'Listos'), tab('en_reparto', 'En reparto'), tab('entregado', 'Entregados'), tab('todos', 'Todos')]} />
      <div className="filters">
        <SearchBox label="Buscar pedido" value={q} onChange={setQ} />
        {sellers.length > 1 && <select aria-label="Vendedor" value={seller} onChange={(e) => setSeller(e.target.value)}>
          <option value="">Vendedores</option>{sellers.map((s) => <option key={s}>{s}</option>)}
        </select>}
      </div>
      {rows.length === 0 ? <div className="panel empty">No hay pedidos con este filtro.</div> : (
        <ul className="panel orders">{rows.map((o) => (
          <li key={o.id}>
            <button className="open" onClick={() => setModal({ type: 'detail', id: o.id })}>{o.client}</button>
            <span className="total">{money(o.total)}</span>
            <span className="meta muted">#{o.id}, <Due o={o} /></span>
            <span className="state"><State o={o} /></span>
            <span className="what muted">{o.items.map((i) => `${i.qty} × ${i.name}`).join(', ')}</span>
            <span className="by muted">{o.deliverer}</span>
            <span className="go">{o.status === 'en_reparto' && can
              ? <button className="soft" onClick={() => setModal({ type: 'detail', id: o.id })}>Registrar entrega</button>
              : nextOf(o) && <button className="soft" onClick={() => advance(o)}>{nextOf(o)[1]}</button>}</span>
          </li>
        ))}</ul>
      )}
      {modal?.type === 'new' && <NewOrder onClose={close} />}
      {shown && <Detail order={shown} users={users} office={office} can={can} next={nextOf(shown)} onNext={() => advance(shown)}
        onAssign={(id) => act(`/orders/${shown.id}/assign`, { deliverer_id: id })}
        onResult={(type) => setModal({ type, order: shown })} onClose={() => setModal((m) => (m?.type === 'detail' ? null : m))} />}
      {modal?.order && <Delivery order={modal.order} result={modal.type} onClose={close} />}
    </Page>
  );
}
