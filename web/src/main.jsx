import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import './styles.css';
import { api, useData, useForm, Field, Modal } from './ui.jsx';
import Home from './pages/Home.jsx';
import Orders from './pages/Orders.jsx';
import { Clients, Products, Stock } from './pages/Catalog.jsx';
import Cash from './pages/Cash.jsx';
import Stats from './pages/Stats.jsx';
import { Users, Settings } from './pages/Admin.jsx';

function Access({ session, reload }) {
  const setup = session.setup;
  const [f, bind] = useForm({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function send(e) {
    e.preventDefault(); setBusy(true); setError('');
    try { await api(setup ? '/setup' : '/login', f); await reload(); }
    catch (err) { setError(err.message); }
    setBusy(false);
  }
  const enter = async () => {
    try { await api('/demo', {}); await reload(); }
    catch (err) { setError(err.message); }
  };
  return (
    <div className="login">
      <div className="side">
        <h1>Del pedido a la caja, en un solo lugar</h1>
        <ol><li>Se toma el pedido</li><li>Se prepara en depósito</li><li>Se entrega</li><li>Se cobra y se rinde</li></ol>
      </div>
      {session.demo ? (
      <form onSubmit={(e) => { e.preventDefault(); enter(); }}>
        <h1>Demostración</h1>
        <p className="muted">Los datos son inventados y lo que cargues se borra cada tanto.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button>Entrar como administrador</button>
      </form>
      ) : (
      <form onSubmit={send}>
        <h1>{setup ? 'Crear el administrador' : 'Ingresar'}</h1>
        {setup && <>
          <p className="muted">Se hace una sola vez, al instalar el sistema.</p>
          <Field label="Nombre del negocio" {...bind('business')} />
          <Field label="Tu nombre" required {...bind('name')} />
        </>}
        <Field label="Usuario" required autoComplete="username" autoCapitalize="none" {...bind('username')} />
        <Field label="Contraseña" required type="password" minLength={setup ? 8 : undefined} autoComplete={setup ? 'new-password' : 'current-password'} {...bind('password')} />
        {setup && session.needsCode && <Field label="Código de instalación" required type="password" {...bind('code')} />}
        {error && <p className="error" role="alert">{error}</p>}
        <button disabled={busy}>{setup ? 'Crear cuenta' : 'Ingresar'}</button>
        {!setup && <p className="muted">¿Olvidaste tu contraseña? Pedile al administrador que te asigne una nueva.</p>}
      </form>
      )}
    </div>
  );
}

function NewPassword({ reload, onClose, forced }) {
  const [f, bind] = useForm({ password: '', repeat: '' });
  return (
    <Modal title={forced ? 'Elegí tu contraseña para continuar' : 'Cambiar contraseña'} submit="Guardar contraseña" onClose={onClose}
      onSubmit={async () => {
        if (f.password !== f.repeat) throw new Error('Las contraseñas no coinciden.');
        await api('/password', { password: f.password }); await reload();
      }}>
      <Field label="Contraseña nueva" type="password" minLength={8} required autoComplete="new-password" {...bind('password')} />
      <Field label="Repetila" type="password" required autoComplete="new-password" {...bind('repeat')} />
    </Modal>
  );
}

const PAGES = [
  ['inicio', 'Inicio', 'pedidos', Home], ['pedidos', 'Pedidos', 'pedidos', Orders], ['clientes', 'Clientes', 'clientes', Clients],
  ['productos', 'Productos', 'productos', Products], ['stock', 'Stock', 'stock', Stock], ['caja', 'Caja', 'caja', Cash],
  ['estadisticas', 'Estadísticas', 'estadisticas', Stats], ['usuarios', 'Usuarios', 'usuarios', Users],
  ['configuracion', 'Configuración', 'configuracion', Settings],
];

function App() {
  const { data: session, error, load } = useData('/session');
  const [route, setRoute] = useState(location.hash.slice(1));
  const [password, setPassword] = useState(false);
  window.onhashchange = () => setRoute(location.hash.slice(1));
  if (!session) return <p style={{ padding: 24 }}>{error || 'Cargando…'}</p>;
  const { user, settings } = session;
  if (!user) return <Access session={session} reload={load} />;
  if (user.must_change) return <NewPassword forced reload={load} onClose={async () => { await load(); }} />;
  const pages = PAGES.filter(([k, , m]) => user.permissions[m] && !(k === 'inicio' && user.own_only));
  const current = pages.find(([k]) => k === route) || pages[0];
  const View = current?.[3];
  const go = (k) => { location.hash = k; };
  return (
    <div className="shell">
      <aside>
        <strong>{settings.business}</strong>
        {pages.map(([k, label]) => <button key={k} aria-current={k === current[0] ? 'page' : undefined} onClick={() => go(k)}>{label}</button>)}
        <div className="me">
          <span>{user.demo ? 'Datos de ejemplo' : `${user.name}, ${user.role.toLowerCase()}`}</span><br />
          {!user.demo && <><button onClick={() => setPassword(true)}>Contraseña</button>{' '}</>}
          <button onClick={async () => { await api('/logout', {}); location.hash = ''; location.reload(); }}>Salir</button>
        </div>
      </aside>
      <main>{View ? <View key={current[0]} user={user} settings={settings} reload={load} go={go} /> : <p>Tu rol todavía no tiene secciones habilitadas.</p>}</main>
      {password && <NewPassword reload={load} onClose={() => setPassword(false)} />}
    </div>
  );
}
createRoot(document.getElementById('root')).render(<App />);
