import { useState } from 'react';
import { ArrowLeft, Undo2 } from 'lucide-react';
import { api, useData, useForm, Page, Tabs, Field, Modal, toast, money, when, Skeleton } from '../ui.jsx';

const percent = (a, b) => { const x = (b / a - 1) * 100; return `${x > 0 ? '+' : ''}${x.toLocaleString('es-AR', { maximumFractionDigits: 1 })}%`; };
export const Back = ({ title, label, onClick }) => <span className="back"><button type="button" className="icon" aria-label={label} onClick={onClick}><ArrowLeft size={20} /></button>{title}</span>;

function Update({ user, products, reload }) {
  const costs = user.permissions.costos;
  const [f, bind, setF] = useForm({ mode: 'precio', category: '', percent: '', round: 10000 });
  const [plan, setPlan] = useState(null);
  const [off, setOff] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const categories = [...new Set(products.filter((p) => p.active).map((p) => p.category || 'Sin categoría'))].sort((a, b) => a.localeCompare(b, 'es'));
  const body = { ...f, percent: String(f.percent).replace(',', '.') };
  const on = (k) => { const b = bind(k); return { ...b, onChange: (v) => { b.onChange(v); setPlan(null); setError(''); } }; };
  async function preview(e) {
    e.preventDefault(); setBusy(true); setError('');
    try { setPlan(await api('/prices/preview', body)); setOff([]); } catch (err) { setError(err.message); }
    setBusy(false);
  }
  const chosen = plan?.changes.filter((c) => !off.includes(c.id)) || [];
  async function apply() {
    setBusy(true); setError('');
    try {
      const { count } = await api('/prices/apply', { ...body, expected: Object.fromEntries(chosen.map((c) => [c.id, [c.price, c.old_price]])) });
      toast(count === 1 ? 'Un producto actualizado' : `${count} productos actualizados`); setPlan(null); setF({ ...f, percent: '' }); reload();
    } catch (err) { setError(err.message); if (/Volvé/.test(err.message)) setPlan(null); }
    setBusy(false);
  }
  const showCost = plan?.changes.some((c) => c.cost !== c.old_cost);
  return (<>
    <form className="panel tool" onSubmit={preview}>
      <div className="row">
        <Field label="Qué cambiar" {...on('mode')} options={[['precio', 'Subir o bajar precios'], ...(costs === 2 ? [['costo', 'Subir o bajar costos'], ['ambos', 'Costos y precios por igual']] : []), ...(costs ? [['margen', 'Calcular el precio desde el costo']] : [])]} />
        <Field label="Productos" {...on('category')} options={[['', 'Todos'], ...categories.map((c) => [c, c])]} />
      </div>
      <div className="row">
        <Field label={f.mode === 'margen' ? 'Ganancia sobre el costo (%)' : 'Porcentaje (%)'} required inputMode={f.mode === 'margen' ? 'decimal' : 'text'} placeholder={f.mode === 'margen' ? '30' : '8, o -5 para bajar'} {...on('percent')} />
        {f.mode !== 'costo' && <Field label="Redondear a" {...on('round')} options={[[1, 'Sin redondeo'], [1000, '$ 10'], [5000, '$ 50'], [10000, '$ 100'], [50000, '$ 500'], [100000, '$ 1.000']]} />}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {!plan && <button disabled={busy}>Ver cómo quedan</button>}
    </form>
    {plan && <section>
      <div className="group"><h2>{chosen.length} de {plan.changes.length} {plan.changes.length === 1 ? 'producto' : 'productos'}</h2><button className="link" onClick={() => setOff(off.length ? [] : plan.changes.map((c) => c.id))}>{off.length ? 'Elegir todos' : 'Quitar todos'}</button></div>
      {plan.skipped.length > 0 && <p className="hint">Sin costo cargado, no se calculan: {plan.skipped.join(', ')}.</p>}
      {plan.changes.length ? <ul className="panel load prices">{plan.changes.map((c) => {
        const key = showCost && c.price === c.old_price ? 'cost' : 'price';
        return (
          <li key={c.id}><label className="check"><input type="checkbox" checked={!off.includes(c.id)} onChange={(e) => setOff(e.target.checked ? off.filter((x) => x !== c.id) : [...off, c.id])} />
            <span><b>{c.name}</b><small>{key === 'cost' ? 'Costo: ' : ''}<s>{money(c[`old_${key}`])}</s>{showCost && key === 'price' && `, costo ${money(c.old_cost)} a ${money(c.cost)}`}</small></span>
            <span className="after"><b>{money(c[key])}</b><small className={c[key] < c[`old_${key}`] ? 'late' : 'up'}>{c[`old_${key}`] ? percent(c[`old_${key}`], c[key]) : 'Nuevo'}</small></span></label></li>);
      })}</ul> : <div className="panel empty">Con esos datos no cambia ningún precio.</div>}
      <p className="muted spaced">Los pedidos ya cargados conservan su precio.</p>
      <div className="sticky-actions"><button className="alt" onClick={() => setPlan(null)}>Cancelar</button><button disabled={busy || !chosen.length} onClick={apply}>Actualizar {chosen.length} {chosen.length === 1 ? 'producto' : 'productos'}</button></div>
    </section>}
  </>);
}

function History({ reload }) {
  const { data, error, load } = useData('/prices/history');
  const [undo, setUndo] = useState(null);
  if (!data) return error ? <p className="error" role="alert">{error}</p> : <Skeleton kind="rows" />;
  if (!data.length) return <div className="panel empty">Todavía no hiciste actualizaciones de precios.</div>;
  return (<>
    <ul className="panel stops">{data.map((h) => (
      <li key={h.id}><div className="stop"><div><b>{h.label}</b><span className="muted">{when(h.at)}, {h.user}, {h.count} {h.count === 1 ? 'producto' : 'productos'}</span></div>
        {h.undone_at ? <span className="tag">Deshecha</span> : <button className="link" onClick={() => setUndo(h)}><Undo2 size={16} />Deshacer</button>}</div></li>))}</ul>
    {undo && <Modal title="Deshacer actualización" submit="Volver a los precios anteriores" done="Precios anteriores restaurados" onClose={() => { setUndo(null); load(); reload(); }} onSubmit={() => api(`/prices/${undo.id}/undo`, {})}>
      <p>{undo.label}, del {when(undo.at)}.</p><p className="muted">Los productos que modificaste después no se tocan.</p></Modal>}
  </>);
}

export default function Prices({ user, go }) {
  const { data, error, load } = useData('/products');
  const [view, setView] = useState('cambiar');
  return (
    <Page title={<Back title="Actualizar precios" label="Volver a productos" onClick={() => go('productos')} />} data={data} error={error}>
      <Tabs value={view} onChange={setView} items={[['cambiar', 'Cambiar'], ['historial', 'Historial']]} />
      {data && (view === 'cambiar' ? <Update user={user} products={data} reload={load} /> : <History reload={load} />)}
    </Page>
  );
}
