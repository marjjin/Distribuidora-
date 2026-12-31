import { useEffect, useState } from 'react';
import { api, useData, useForm, Page, Modal, Field, Tabs, SearchBox, Add, Sheet, toast, money, dueDay, today, get, useMore } from '../ui.jsx';
import { MessageCircle } from 'lucide-react';
import NewOrder, { startEdit } from './NewOrder.jsx';
import { orderText, whatsapp } from '../share.js';
import { DeliveryForm } from './Delivery.jsx';

const LABEL = { pendiente: 'Pendiente', aprobado: 'Aprobado', preparado: 'Preparado', en_reparto: 'En reparto', entregado: 'Entregado', parcial: 'Parcial', rechazado: 'Rechazado', anulado: 'Anulado' };
const NEXT = { pendiente: ['aprobado', 'Aprobar'], aprobado: ['preparado', 'Marcar preparado'], preparado: ['en_reparto', 'Enviar a reparto'] };

function Cancel({ order, onClose }) {
  const [f, bind] = useForm({ note: '' });
  return (
    <Modal title={`Anular pedido #${order.id}`} submit="Anular pedido" done="Pedido anulado" onClose={onClose}
      onSubmit={() => api(`/orders/${order.id}/status`, { status: 'anulado', note: f.note })}>
      <Field label="Motivo" required {...bind('note')} />
    </Modal>
  );
}

const OPEN = ['pendiente', 'aprobado', 'preparado', 'en_reparto'];
const isOpen = (o) => OPEN.includes(o.status);
const isLate = (o) => isOpen(o) && o.delivery_date < today();
const State = ({ o }) => <span className={`tag ${['rechazado', 'anulado'].includes(o.status) ? 'bad' : ['pendiente', 'parcial'].includes(o.status) ? 'warn' : o.status === 'entregado' ? 'done' : ''}`}>{LABEL[o.status]}</span>;
const Due = ({ o }) => <span className={isLate(o) ? 'late' : ''}>{isOpen(o) ? 'entrega' : 'para'} {dueDay(o.delivery_date)}</span>;

function Detail({ order: o, business, onEdit, users, office, can, next, onNext, onAssign, onResult, onClose }) {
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
        <dt>Vendió</dt><dd>{o.seller}{o.source === 'cliente' && ', pedido por el cliente'}</dd>
        <dt>Entrega</dt><dd>{office && isOpen(o) && users.length
          ? <select aria-label="Quién entrega" value={o.deliverer_id} onChange={(e) => onAssign(e.target.value)}>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
          : o.deliverer}</dd>
        {o.discount > 0 && <><dt>Descuento</dt><dd>{o.discount}%, ya incluido</dd></>}
        {o.comment && <><dt>Nota</dt><dd>{o.comment}</dd></>}
        {o.note && <><dt>Motivo</dt><dd>{o.note}</dd></>}
      </dl>
      <div className="stop-actions">
        <a className="btn" href={whatsapp(o.phone, orderText(o, business))} target="_blank" rel="noreferrer"><MessageCircle size={16} />WhatsApp</a>
        {can && o.status === 'pendiente' && <button className="alt" onClick={onEdit}>Editar pedido</button>}
      </div>
      {can && isOpen(o) && <div className="actions wide">
        {o.status === 'en_reparto' ? <>
          <button onClick={() => onResult('entrega')}>Registrar entrega</button>
        </> : <>
          {office && <button className="alt danger" onClick={() => onResult('anulado')}>Anular</button>}
          {next && <button onClick={onNext}>{next[1]}</button>}
        </>}
      </div>}
    </Sheet>
  );
}

export default function Orders(props) {
  return ['nuevo', 'editar'].includes(props.start) && props.user.permissions.pedidos === 2 ? <NewOrder {...props} /> : <OrderList {...props} />;
}

function OrderList({ user, settings, start, go }) {
  const { data, error, load } = useData('/orders');
  const [modal, setModal] = useState(null);
  const [filter, setFilter] = useState(start || 'abiertos');
  const [seller, setSeller] = useState('');
  const [q, setQ] = useState('');
  const [failure, setFailure] = useState('');
  const [users, setUsers] = useState([]);
  const can = user.permissions.pedidos === 2;
  const office = can && !user.own_only;
  useEffect(() => { if (office) get('/orders/options').then((o) => setUsers(o.deliverers), () => {}); }, [office]);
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
  const [page, more] = useMore(rows, `${filter}|${seller}|${q}`);
  const tab = (k, label) => [k, label, ['todos', 'entregado'].includes(k) ? 0 : base.filter((o) => match(o, k)).length];
  const late = tab('atrasados', 'Atrasados');
  const sellers = [...new Set((data || []).map((o) => o.seller))];
  const close = () => { setModal(null); load(); };
  const shown = modal?.type === 'detail' && data?.find((o) => o.id === modal.id);
  return (
    <Page title="Pedidos" data={data} error={error || failure} action={can && <Add onClick={() => go('pedidos/nuevo')}>Nuevo pedido</Add>}>
      <Tabs value={filter} onChange={setFilter} items={[tab('abiertos', 'Abiertos'), ...(late[2] || filter === 'atrasados' ? [late] : []), tab('pendiente', 'Por aprobar'),
        tab('aprobado', 'Por preparar'), tab('preparado', 'Listos'), tab('en_reparto', 'En reparto'), tab('entregado', 'Entregados'), tab('todos', 'Todos')]} />
      <div className="filters">
        <SearchBox label="Buscar pedido" value={q} onChange={setQ} />
        {sellers.length > 1 && <select aria-label="Vendedor" value={seller} onChange={(e) => setSeller(e.target.value)}>
          <option value="">Vendedores</option>{sellers.map((s) => <option key={s}>{s}</option>)}
        </select>}
      </div>
      {rows.length === 0 ? <div className="panel empty">No hay pedidos con este filtro.</div> : (
        <><ul className="panel orders">{page.map((o) => (
          <li key={o.id}>
            <button className="open" onClick={() => setModal({ type: 'detail', id: o.id })}>{o.client}</button>
            <span className="total">{money(o.total)}</span>
            <span className="meta muted">#{o.id}, <Due o={o} />{o.source === 'cliente' && <span className="web">Lo pidió el cliente</span>}</span>
            <span className="state"><State o={o} /></span>
            <span className="what muted">{o.items.map((i) => `${i.qty} × ${i.name}`).join(', ')}</span>
            <span className="by muted">{o.deliverer}</span>
            <span className="go">{o.status === 'en_reparto' && can
              ? <button className="soft" onClick={() => setModal({ type: 'entrega', order: o })}>Registrar entrega</button>
              : nextOf(o) && <button className="soft" onClick={() => advance(o)}>{nextOf(o)[1]}</button>}</span>
          </li>
        ))}</ul>{more}</>
      )}
      {shown && <Detail order={shown} business={settings.business} onEdit={() => { startEdit(user, shown); go('pedidos/editar'); }} users={users} office={office} can={can} next={nextOf(shown)} onNext={() => advance(shown)}
        onAssign={(id) => act(`/orders/${shown.id}/assign`, { deliverer_id: id })}
        onResult={(type) => setModal({ type, order: shown })} onClose={() => setModal((m) => (m?.type === 'detail' ? null : m))} />}
      {modal?.type === 'anulado' && <Cancel order={modal.order} onClose={close} />}
      {modal?.type === 'entrega' && <DeliveryForm order={modal.order} user={user} settings={settings} onClose={close} />}
    </Page>
  );
}
