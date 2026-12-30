import { useState } from 'react';
import { api, useData, useForm, Page, Table, Modal, Field, money, toCents, fromCents, when } from '../ui.jsx';

export function Payment({ client, clients, methods, onClose }) {
  const [f, bind] = useForm({ client_id: client?.id || '', method: methods[0], amount: client?.balance > 0 ? fromCents(client.balance) : '' });
  return (
    <Modal title="Registrar cobro" submit="Registrar cobro" done="Cobro registrado" onClose={onClose} onSubmit={() => api('/payments', { ...f, amount: toCents(f.amount) })}>
      <Field label="Cliente" required {...bind('client_id')} options={[['', 'Elegí un cliente'], ...clients.map((c) => [c.id, `${c.name} (debe ${money(c.balance)})`])]} />
      <div className="row"><Field label="Importe" required inputMode="decimal" {...bind('amount')} />
        <Field label="Medio de pago" {...bind('method')} options={methods.map((m) => [m, m])} /></div>
    </Modal>
  );
}
function Settle({ row, onClose }) {
  const [f, bind] = useForm({ received: fromCents(row.amount) });
  const diff = toCents(f.received || 0) - row.amount;
  return (
    <Modal title={`Rendición de ${row.name}`} submit="Recibir rendición" onClose={onClose}
      onSubmit={() => api('/settlements', { user_id: row.id, received: toCents(f.received) })}>
      <p>Cobró en efectivo <b>{money(row.amount)}</b>.</p>
      <Field label="Efectivo que entrega" required inputMode="decimal" {...bind('received')} />
      {diff !== 0 && <p className="error">{diff < 0 ? 'Faltan' : 'Sobran'} {money(Math.abs(diff))}</p>}
    </Modal>
  );
}
function Void({ payment, onClose }) {
  const [f, bind] = useForm({ reason: '' });
  return (
    <Modal title={`Anular cobro a ${payment.client}`} submit="Anular cobro" onClose={onClose} onSubmit={() => api(`/payments/${payment.id}/void`, f)}>
      <p>{money(payment.amount)}. Queda registrado quién lo anuló.</p>
      <Field label="Motivo" required {...bind('reason')} />
    </Modal>
  );
}

export default function Cash({ user, settings }) {
  const { data, error, load } = useData('/cash');
  const [modal, setModal] = useState(null);
  const can = user.permissions.caja === 2;
  const close = () => { setModal(null); load(); };
  return (
    <Page title={user.own_only ? 'Cobros' : 'Caja'} data={data} error={error} action={<button onClick={() => setModal({ type: 'pay' })}>Registrar cobro</button>}>
      {data && <>
        <section><h2>{user.own_only ? 'Efectivo para rendir' : 'Efectivo sin rendir'}</h2>
          <Table rows={data.pending} empty="No hay efectivo pendiente de rendir." card={(r) => ({ title: r.name, sub: money(r.amount),
            right: can && <button className="soft" onClick={() => setModal({ type: 'settle', row: r })}>Recibir</button> })} cols={[
            { label: 'Usuario', render: (r) => r.name }, { label: 'Importe', num: true, render: (r) => money(r.amount) },
            { label: '', render: (r) => can && <button className="alt" onClick={() => setModal({ type: 'settle', row: r })}>Recibir rendición</button> }]} />
        </section>
        <section><h2>Cobros</h2>
          <Table rows={data.payments} empty="Todavía no hay cobros." card={(p) => ({ title: p.client, sub: `${p.method}, ${user.own_only ? when(p.at) : p.user}`, right: <span className="amount">{money(p.amount)}</span>,
            note: p.voided_by ? <span className="tag bad">Anulado</span> : p.settlement_id ? <span className="tag done">Rendido</span>
              : can ? <button className="link" onClick={() => setModal({ type: 'void', row: p })}>Anular</button> : null })} cols={[
            { label: 'Fecha', render: (p) => when(p.at) }, { label: 'Cliente', render: (p) => p.client }, { label: 'Cobró', render: (p) => p.user },
            { label: 'Medio', render: (p) => p.method }, { label: 'Importe', num: true, render: (p) => money(p.amount) },
            { label: '', render: (p) => p.voided_by ? <span className="tag bad" title={p.void_reason}>Anulado</span>
              : p.settlement_id ? <span className="tag">Rendido</span>
              : can && <button className="link" onClick={() => setModal({ type: 'void', row: p })}>Anular</button> }]} />
        </section>
        <section><h2>Rendiciones</h2>
          <Table rows={data.settlements} empty="Todavía no hay rendiciones." card={(s) => ({ title: s.user, sub: when(s.at), right: <span className="amount">{money(s.received)}</span>,
            note: s.received === s.expected ? <span className="muted">Sin diferencia</span> : <span className="late">Diferencia {money(s.received - s.expected)}</span> })} cols={[
            { label: 'Fecha', render: (s) => when(s.at) }, { label: 'Usuario', render: (s) => s.user },
            { label: 'Esperado', num: true, render: (s) => money(s.expected) }, { label: 'Recibido', num: true, render: (s) => money(s.received) },
            { label: 'Diferencia', num: true, render: (s) => <span className={s.received === s.expected ? '' : 'tag bad'}>{money(s.received - s.expected)}</span> }]} />
        </section>
      </>}
      {modal?.type === 'pay' && <Payment clients={data.clients} methods={settings.payment_methods.split(',').map((s) => s.trim())} onClose={close} />}
      {modal?.type === 'settle' && <Settle row={modal.row} onClose={close} />}
      {modal?.type === 'void' && <Void payment={modal.row} onClose={close} />}
    </Page>
  );
}
