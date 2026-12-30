import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import './styles.css';
import { TrendingUp, Route as RouteIcon, Truck, House, ClipboardList, Store, Package, Boxes, Wallet, ChartColumn, Users as UsersIcon, Settings as Gear, Menu, X, KeyRound, LogOut } from 'lucide-react';
import { api, useData, useForm, Field, Modal, Toasts } from './ui.jsx';
import Home from './pages/Home.jsx';
import SellerHome from './pages/SellerHome.jsx';
import Route from './pages/Delivery.jsx';
import Sales from './pages/Sales.jsx';
import RoutePlan from './pages/RoutePlan.jsx';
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
  const enter = async (as) => {
    try { await api('/demo', { as }); location.hash = ''; await reload(); }
    catch (err) { setError(err.message); }
  };
  return (
    <div className="login">
      <div className="side">
        <h1>Del pedido a la caja, en un solo lugar</h1>
        <ol><li>Se toma el pedido</li><li>Se prepara en depósito</li><li>Se entrega</li><li>Se cobra y se rinde</li></ol>
      </div>
      {session.demo ? (
      <form onSubmit={(e) => { e.preventDefault(); enter('admin'); }}>
        <h1>Demostración</h1>
        <p className="muted">Los datos son inventados y lo que cargues se borra cada tanto.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button>Entrar como administrador</button>
        <button type="button" className="alt" onClick={() => enter('vendedor')}>Entrar como vendedor</button>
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
  ['inicio', 'Inicio', 'pedidos', (p) => (p.user.own_only ? <SellerHome {...p} /> : <Home {...p} />), House, ''],
  ['reparto', 'Reparto', 'pedidos', Route, Truck, ''], ['ruta', 'Ruta', 'pedidos', RoutePlan, RouteIcon, ''],
  ['ventas', 'Mis ventas', 'pedidos', Sales, TrendingUp, ''], ['pedidos', 'Pedidos', 'pedidos', Orders, ClipboardList, ''],
  ['clientes', 'Clientes', 'clientes', Clients, Store, ''], ['caja', 'Caja', 'caja', Cash, Wallet, ''],
  ['productos', 'Productos', 'productos', Products, Package, 'Mercadería'], ['stock', 'Stock', 'stock', Stock, Boxes, 'Mercadería'],
  ['estadisticas', 'Estadísticas', 'estadisticas', Stats, ChartColumn, 'Gestión'], ['usuarios', 'Usuarios', 'usuarios', Users, UsersIcon, 'Gestión'],
  ['configuracion', 'Configuración', 'configuracion', Settings, Gear, 'Gestión'],
];

function App() {
  const { data: session, error, load } = useData('/session');
  const [route, setRoute] = useState(location.hash.slice(1));
  const [password, setPassword] = useState(false);
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    if (!menu) return;
    const esc = (e) => { if (e.key === 'Escape') setMenu(false); };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', esc);
    document.querySelector('.nav .close')?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', esc);
      document.querySelector('.burger')?.focus({ preventScroll: true });
    };
  }, [menu]);
  const [section, detail] = route.split('/');
  window.onhashchange = () => { setRoute(location.hash.slice(1)); window.scrollTo(0, 0); };
  if (!session) return <p style={{ padding: 24 }}>{error || 'Cargando…'}</p>;
  const { user, settings } = session;
  if (!user) return <Access session={session} reload={load} />;
  if (user.must_change) return <NewPassword forced reload={load} onClose={async () => { await load(); }} />;
  const pages = PAGES.filter(([k, , m]) => user.permissions[m] && (!['reparto', 'ventas'].includes(k) || user.own_only));
  const current = pages.find(([k]) => k === section) || pages[0];
  const View = current?.[3];
  const go = (k) => { location.hash = k; };
  const link = ([k, name, , , Icon]) => { const label = k === 'caja' && user.own_only ? 'Cobros' : name; return (
    <button key={k} aria-current={k === current[0] ? 'page' : undefined} onClick={() => { go(k); setMenu(false); }}><Icon size={18} />{label}</button>
  ); };
  return (
    <div className="shell">
      <header className="top">
        <button className="burger" aria-label="Abrir menú" aria-expanded={menu} onClick={() => setMenu(true)}><Menu size={22} /></button>
        <div className="mark"><i>{settings.business[0]}</i><strong>{settings.business}</strong></div>
        {user.demo && <span className="tag">Demo</span>}
      </header>
      <aside className={`nav ${menu ? 'open' : ''}`}>
        <div className="brand"><div className="mark"><i>{settings.business[0]}</i><strong>{settings.business}</strong></div>
          <button className="close" aria-label="Cerrar menú" onClick={() => setMenu(false)}><X size={18} /></button></div>
        <nav>
          {['', 'Mercadería', 'Gestión'].map((group) => {
            const items = pages.filter((p) => p[5] === group);
            return items.length > 0 && <div key={group}>{group && <p>{group}</p>}{items.map(link)}</div>;
          })}
        </nav>
        <div className="me">
          <div>{user.name}<small>{user.role}</small></div>
          {!user.demo && <button onClick={() => setPassword(true)}><KeyRound size={16} />Contraseña</button>}
          <button onClick={async () => { await api('/logout', {}); location.hash = ''; location.reload(); }}><LogOut size={16} />Salir</button>
        </div>
      </aside>
      {menu && <div className="shade" onClick={() => setMenu(false)} />}
      <main>{View ? <View key={route} start={detail} user={user} settings={settings} reload={load} go={go} /> : <p>Tu rol todavía no tiene secciones habilitadas.</p>}</main>
      {password && <NewPassword reload={load} onClose={() => setPassword(false)} />}
      <Toasts />
    </div>
  );
}
createRoot(document.getElementById('root')).render(<App />);
