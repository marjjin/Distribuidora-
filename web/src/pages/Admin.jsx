import { useState } from 'react';
import { MapPin } from 'lucide-react';
import { LocationPicker, parsePoint } from './RoutePlan.jsx';
import { api, useData, useForm, Page, Table, Modal, Field, Check, when, toCents, fromCents } from '../ui.jsx';

const NAMES = { pedidos: 'Pedidos', clientes: 'Clientes', productos: 'Productos', stock: 'Stock', caja: 'Caja', estadisticas: 'Estadísticas', usuarios: 'Usuarios', configuracion: 'Configuración', costos: 'Costos y ganancia', compras: 'Compras y proveedores' };

function UserForm({ target, roles, onClose }) {
  const [f, bind, setF] = useForm(target.id ? { ...target, password: '', goal: fromCents(target.goal), commission: target.commission || '' } : { role_id: roles[1]?.id, active: 1 });
  return (
    <Modal title={target.id ? `Editar a ${target.username}` : 'Nuevo usuario'} submit="Guardar usuario" onClose={onClose}
      onSubmit={() => api(target.id ? `/users/${target.id}` : '/users', { ...f, goal: toCents(f.goal || 0), commission: String(f.commission || 0).replace(',', '.') }, target.id ? 'PUT' : 'POST')}>
      <Field label="Nombre" required {...bind('name')} />
      {!target.id && <Field label="Usuario" required autoCapitalize="none" autoComplete="off" {...bind('username')} />}
      <Field label="Rol" {...bind('role_id')} options={roles.map((r) => [r.id, r.name])} />
      <div className="row"><Field label="Meta de venta mensual" inputMode="decimal" placeholder="Sin meta" {...bind('goal')} />
        <Field label="Comisión (%)" inputMode="decimal" placeholder="0" {...bind('commission')} /></div>
      <Field label={target.id ? 'Nueva contraseña temporal (opcional)' : 'Contraseña temporal'} type="password" autoComplete="new-password" minLength={8} required={!target.id} {...bind('password')} />
      <p className="muted">La cambia la persona en su primer ingreso.</p>
      {target.id && <Check label="Cuenta activa" checked={f.active} onChange={(v) => setF({ ...f, active: v })} />}
    </Modal>
  );
}
function RoleForm({ role, modules, onClose }) {
  const [f, bind, setF] = useForm(role.id ? role : { name: '', permissions: {}, own_only: 0 });
  return (
    <Modal title={role.id ? 'Editar rol' : 'Nuevo rol'} submit="Guardar rol" onClose={onClose}
      onSubmit={() => api(role.id ? `/roles/${role.id}` : '/roles', f, role.id ? 'PUT' : 'POST')}>
      <Field label="Nombre del rol" required {...bind('name')} />
      {modules.map((m) => (
        <Field key={m} label={NAMES[m]} value={f.permissions[m] || 0} onChange={(v) => setF({ ...f, permissions: { ...f.permissions, [m]: Number(v) } })}
          options={[[0, 'Sin acceso'], [1, 'Solo ver'], [2, 'Ver y modificar']]} />
      ))}
      <Check label="Solo ve sus propios clientes, pedidos y cobros" checked={f.own_only} onChange={(v) => setF({ ...f, own_only: v })} />
    </Modal>
  );
}

export function Users({ user }) {
  const { data, error, load } = useData('/users');
  const [edit, setEdit] = useState(null);
  const [role, setRole] = useState(null);
  const can = user.permissions.usuarios === 2;
  const close = () => { setEdit(null); setRole(null); load(); };
  return (
    <Page title="Usuarios" data={data} error={error} action={can && <button onClick={() => setEdit({})}>Nuevo usuario</button>}>
      {data && <>
        <section>
          <Table rows={data.users} empty="No hay usuarios." card={(u) => ({ title: u.name, open: can ? () => setEdit(u) : null, sub: `${u.username}, ${u.role.toLowerCase()}`,
            right: <span className={u.active ? 'tag done' : 'tag bad'}>{u.active ? 'Activo' : 'Desactivado'}</span> })} cols={[
            { label: 'Nombre', render: (u) => u.name }, { label: 'Usuario', render: (u) => u.username }, { label: 'Rol', render: (u) => u.role },
            { label: 'Estado', render: (u) => <span className={u.active ? 'tag' : 'tag bad'}>{u.active ? 'Activo' : 'Desactivado'}</span> },
            { label: '', render: (u) => can && <button className="link" onClick={() => setEdit(u)}>Editar</button> }]} />
        </section>
        <section>
          <div className="head"><h2>Roles</h2>{can && <button className="alt" onClick={() => setRole({})}>Nuevo rol</button>}</div>
          <Table rows={data.roles} empty="No hay roles." card={(r) => ({ title: r.name, open: can && !r.system ? () => setRole(r) : null, sub: data.modules.filter((m) => r.permissions[m]).map((m) => NAMES[m]).join(', ') })} cols={[
            { label: 'Rol', render: (r) => r.name },
            { label: 'Puede usar', render: (r) => data.modules.filter((m) => r.permissions[m]).map((m) => NAMES[m]).join(', ') },
            { label: '', render: (r) => can && !r.system && <button className="link" onClick={() => setRole(r)}>Editar</button> }]} />
        </section>
        <section><h2>Actividad reciente</h2>
          <Table rows={data.activity} empty="Sin actividad." card={(a) => ({ title: a.action, sub: a.name, right: <span className="muted">{when(a.at)}</span> })} cols={[
            { label: 'Fecha', render: (a) => when(a.at) }, { label: 'Usuario', render: (a) => a.name }, { label: 'Acción', render: (a) => a.action }]} />
        </section>
      </>}
      {edit && <UserForm target={edit} roles={data.roles} onClose={close} />}
      {role && <RoleForm role={role} modules={data.modules} onClose={close} />}
    </Page>
  );
}

export function Settings({ user, settings, reload }) {
  const [f, bind, setF] = useForm(settings);
  const [msg, setMsg] = useState({});
  const { data, load } = useData('/clients');
  const [list, bindList, setList] = useForm({ name: '', percent: '' });
  const can = user.permissions.configuracion === 2;
  const [depot, setDepot] = useState(false);
  const flag = (k, label) => <Check label={label} checked={f[k] === '1'} onChange={(v) => setF({ ...f, [k]: v ? '1' : '0' })} />;
  const run = (fn, ok) => async (e) => {
    e.preventDefault();
    try { await fn(); setMsg({ ok }); } catch (err) { setMsg({ error: err.message }); }
  };
  return (
    <Page title="Configuración" data={settings} error={msg.error}>
      {msg.ok && <p className="tag" role="status">{msg.ok}</p>}
      <section style={{ maxWidth: 460 }}>
        <form style={{ display: 'grid', gap: 12 }} onSubmit={run(async () => { await api('/settings', f, 'PUT'); await reload(); }, 'Cambios guardados')}>
          <Field label="Nombre del negocio" required {...bind('business')} />
          <Field label="Medios de pago, separados por coma" required {...bind('payment_methods')} />
          <Field label="Descuento máximo que puede dar un vendedor (%)" type="number" min="0" max="90" {...bind('max_discount')} />
          {flag('require_approval', 'Los pedidos necesitan aprobación')}
          {flag('new_client_approval', 'Los clientes que carga un vendedor necesitan aprobación')}
          {flag('shop', 'Los clientes pueden pedir desde un link propio')}
          {flag('allow_no_stock', 'Permitir vender sin stock')}
          {can && <div><button>Guardar cambios</button></div>}
        </form>
      </section>
      <section style={{ maxWidth: 460 }}>
        <h2>Depósito</h2>
        <p className="muted">{settings.depot ? 'Las rutas de reparto salen desde el punto marcado.' : 'Marcá dónde está para calcular las rutas de reparto.'}</p>
        {can && <button className="alt" onClick={() => setDepot(true)}><MapPin size={16} />{settings.depot ? 'Cambiar ubicación' : 'Marcar ubicación'}</button>}
        {depot && <LocationPicker title="Ubicación del depósito" value={parsePoint(settings.depot)} onSave={async (p) => { await api('/settings/depot', p); await reload(); }} onClose={() => setDepot(false)} />}
      </section>
      <section style={{ maxWidth: 460 }}>
        <h2>Listas de precios</h2>
        <Table rows={data?.lists || []} empty="Para ver las listas necesitás acceso a Clientes." card={(l) => ({ title: l.name, right: <span className="amount">{l.percent > 0 ? '+' : ''}{l.percent}%</span> })} cols={[
          { label: 'Lista', render: (l) => l.name }, { label: 'Ajuste sobre el precio', num: true, render: (l) => `${l.percent > 0 ? '+' : ''}${l.percent}%` }]} />
        {can && <form className="row" style={{ marginTop: 10 }} onSubmit={run(async () => { await api('/price-lists', list); setList({ name: '', percent: '' }); load(); }, 'Lista agregada')}>
          <Field label="Nombre" required {...bindList('name')} />
          <Field label="Ajuste (%)" type="number" step="any" required {...bindList('percent')} />
          <button style={{ flex: 0, whiteSpace: 'nowrap' }}>Agregar lista</button>
        </form>}
      </section>
    </Page>
  );
}
