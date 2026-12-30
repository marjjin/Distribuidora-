import { ChevronRight } from 'lucide-react';
import { useData, Page, Table, money, day } from '../ui.jsx';

const STEPS = [['pendiente', 'Por aprobar'], ['aprobado', 'Por preparar'], ['preparado', 'Listos para salir'], ['en_reparto', 'En reparto']];

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export default function Home({ go }) {
  const { data, error } = useData('/dashboard');
  const pending = data?.flow.find((x) => x.status === 'pendiente')?.n || 0;
  const todo = data ? [
    [pending, plural(pending, 'pedido espera aprobación', 'pedidos esperan aprobación'), 'pedidos'],
    [data.late.length, plural(data.late.length, 'entrega atrasada', 'entregas atrasadas'), 'pedidos'],
    [data.newClients.length, plural(data.newClients.length, 'cliente nuevo por aprobar', 'clientes nuevos por aprobar'), 'clientes'],
    [data.low.length, plural(data.low.length, 'producto para reponer', 'productos para reponer'), 'stock'],
  ].filter(([n]) => n > 0) : [];
  return (
    <Page title="Inicio" data={data} error={error}>
      {data && <>
        {todo.length > 0 && <section><h2>Para resolver</h2>
          <div className="todo">{todo.map(([, text, to]) => <button key={text} onClick={() => go(to)}>{text}<ChevronRight size={16} /></button>)}</div>
        </section>}
        <h2>Pedidos en curso</h2>
        <div className="circuit">
          {STEPS.map(([k, label]) => {
            const s = data.flow.find((x) => x.status === k);
            return <button key={k} onClick={() => go('pedidos')}><b>{s?.n || 0}</b>{label}<div className="muted">{money(s?.total)}</div></button>;
          })}
        </div>
        <div className="totals">
          <div>Entregado hoy<b>{money(data.sold)}</b></div>
          {data.collected !== null && <div>Cobrado hoy<b>{money(data.collected)}</b></div>}
        </div>
        <div className="cols">
          <section><h2>Entregas atrasadas</h2>
            <Table rows={data.late} empty="No hay entregas atrasadas." cols={[
              { label: 'Pedido', render: (r) => `#${r.id}` }, { label: 'Cliente', render: (r) => r.client },
              { label: 'Para el', render: (r) => <span className="tag bad">{day(r.delivery_date)}</span> }, { label: 'Entrega', render: (r) => r.deliverer }]} />
          </section>
          <section><h2>Stock para reponer</h2>
            <Table rows={data.low} empty="Ningún producto está por debajo del mínimo." cols={[
              { label: 'Producto', render: (r) => r.name }, { label: 'Disponible', num: true, render: (r) => r.available },
              { label: 'Mínimo', num: true, render: (r) => r.min_stock }]} />
          </section>
        </div>
      </>}
    </Page>
  );
}
