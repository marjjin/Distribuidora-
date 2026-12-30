import { ChevronRight, Plus } from 'lucide-react';
import { useData, Page, money } from '../ui.jsx';
import { Goal } from './Sales.jsx';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export default function SellerHome({ user, go }) {
  const { data, error } = useData('/seller');
  const p = user.permissions;
  const d = data;
  const all = d ? d.done + d.route : 0;
  const todo = d ? [
    [d.late, plural(d.late, 'entrega atrasada', 'entregas atrasadas'), 'Conviene empezar por ahí', 'reparto'],
    [d.ready, plural(d.ready, 'pedido listo para cargar', 'pedidos listos para cargar'), 'En el depósito', 'reparto'],
    [d.pending, plural(d.pending, 'pedido espera aprobación', 'pedidos esperan aprobación'), 'Lo revisa administración', 'pedidos/pendiente'],
    [d.visits, plural(d.visits, 'cliente para visitar', 'clientes para visitar'), 'Hace tiempo que no compran', 'ventas/visitar'],
    [p.clientes && d.debtors, plural(d.debtors, 'cliente con deuda', 'clientes con deuda'), `En total ${money(d.debt)}`, 'clientes/deuda'],
  ].filter(([n]) => n > 0) : [];
  const date = new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
  const month = new Date().toLocaleDateString('es-AR', { month: 'long' });
  return (
    <Page title={`Hola, ${user.name.split(' ')[0]}`} data={data} error={error} action={<span className="muted">{date[0].toUpperCase() + date.slice(1)}</span>}>
      {d && <>
        {p.pedidos === 2 && <button className="cta" onClick={() => go('pedidos/nuevo')}><Plus size={18} />Nuevo pedido</button>}
        <section className="panel route">
          <button onClick={() => go(d.route ? 'ruta' : 'reparto')}>
            <span><b>Reparto de hoy</b><span className="muted">{all ? `${d.done} de ${all} ${all === 1 ? 'entrega hecha' : 'entregas hechas'}` : 'No tenés entregas para hoy'}</span></span><ChevronRight size={18} />
          </button>
          {all > 0 && <div className="bar" aria-hidden="true"><i style={{ width: `${(d.done / all) * 100}%` }} /></div>}
        </section>
        <Goal month={d.month} goal={d.goal} />
        <section className="panel day three">
          <div>Vendido en {month}<b>{money(d.month)}</b></div>
          <div>Pedidos del mes<b>{d.orders}</b></div>
          {p.caja > 0 && <div>Efectivo para rendir<b>{money(d.cash)}</b></div>}
        </section>
        <section><h2>Para resolver</h2>
          {todo.length ? <div className="panel todo">{todo.map(([, text, sub, to]) => (
            <button key={text} onClick={() => go(to)}><span><b>{text}</b><span className="muted">{sub}</span></span><ChevronRight size={18} /></button>))}</div>
            : <div className="panel empty">No hay nada pendiente por ahora.</div>}
        </section>
      </>}
    </Page>
  );
}
