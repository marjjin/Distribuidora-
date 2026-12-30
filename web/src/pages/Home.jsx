import { ChevronRight } from 'lucide-react';
import { useData, Page, money } from '../ui.jsx';

const STEPS = [['pendiente', 'Por aprobar'], ['aprobado', 'Por preparar'], ['preparado', 'Listos para salir'], ['en_reparto', 'En reparto']];
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const names = (rows, key) => rows.slice(0, 3).map((r) => r[key]).join(', ') + (rows.length > 3 ? ` y ${rows.length - 3} más` : '');

export default function Home({ go, user }) {
  const { data, error } = useData('/dashboard');
  const can = user.permissions;
  const todo = data ? [
    [data.late, plural(data.late.length, 'entrega atrasada', 'entregas atrasadas'), 'client', 'pedidos/atrasados', true],
    [data.newClients, plural(data.newClients.length, 'cliente por aprobar', 'clientes por aprobar'), 'name', 'clientes', can.clientes],
    [data.low, plural(data.low.length, 'producto para reponer', 'productos para reponer'), 'name', can.stock ? 'stock/reponer' : 'productos/reponer', can.stock || can.productos],
  ].filter(([rows, , , , allowed]) => rows.length && allowed) : [];
  const date = new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <Page title="Inicio" data={data} error={error} action={<span className="muted">{date[0].toUpperCase() + date.slice(1)}</span>}>
      {data && <>
        <section className="panel day">
          <div>Entregado hoy<b>{money(data.sold)}</b></div>
          {data.collected !== null && <div>Cobrado hoy<b>{money(data.collected)}</b></div>}
        </section>
        <section><h2>Pedidos en curso</h2>
          <div className="panel circuit">
            {STEPS.map(([k, label]) => {
              const s = data.flow.find((x) => x.status === k);
              return <button key={k} className={s ? '' : 'none'} onClick={() => go(`pedidos/${k}`)}><span>{label}</span><b>{s?.n || 0}</b><span className="muted">{s ? money(s.total) : 'Sin pedidos'}</span></button>;
            })}
          </div>
        </section>
        <section><h2>Para resolver</h2>
          {todo.length ? <div className="panel todo">{todo.map(([rows, text, key, to]) => (
            <button key={to} onClick={() => go(to)}><span><b>{text}</b><span className="muted">{names(rows, key)}</span></span><ChevronRight size={18} /></button>))}</div>
            : <div className="panel empty">No hay nada pendiente por ahora.</div>}
        </section>
      </>}
    </Page>
  );
}
