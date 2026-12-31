import { createRoot } from 'react-dom/client';
import { lazy, Suspense, useEffect, useState } from 'react';
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import './styles.css';
import { ShoppingCart, TrendingUp, Route as RouteIcon, Truck, House, ClipboardList, Store, Package, Boxes, Wallet, ChartColumn, Users as UsersIcon, Settings as Gear, Menu, X, KeyRound, LogOut } from 'lucide-react';
import { api, prefetch, useData, useForm, Field, Modal, Page, Shape, Toasts } from './ui.jsx';
import Access from './pages/Access.jsx';

// Cada sección se baja aparte: la primera entrada trae solo lo que se ve.
// Si ya está bajada se dibuja directo: `lazy` siempre pasa por la silueta y React la sostiene 300 ms.
function page(from, name = 'default') {
  let ready;
  const load = () => from().then((m) => { ready = m[name]; return { default: ready }; });
  const Later = lazy(load);
  function Screen(props) { const [View] = useState(() => ready || Later); return <View {...props} />; }
  return Object.assign(Screen, { load });
}
const catalog = () => import('./pages/Catalog.jsx'), admin = () => import('./pages/Admin.jsx');
const Home = page(() => import('./pages/Home.jsx')), SellerHome = page(() => import('./pages/SellerHome.jsx'));
const Shop = page(() => import('./pages/Shop.jsx'));
// Si se publicó una versión nueva, los archivos viejos ya no están: se recarga una vez.
window.addEventListener('vite:preloadError', (e) => {
  try { if (Date.now() - Number(sessionStorage.getItem('recarga')) < 20000) return; sessionStorage.setItem('recarga', Date.now()); } catch { return; }
  e.preventDefault(); location.reload();
});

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

// clave, nombre, permiso, pantalla, ícono, grupo, silueta de carga, datos que pide al abrir
const PAGES = [
  ['inicio', 'Inicio', 'pedidos', Home, House, '', 'home', '/dashboard'],
  ['reparto', 'Reparto', 'pedidos', page(() => import('./pages/Delivery.jsx')), Truck, '', 'rows', '/orders?calle=1'],
  ['ruta', 'Ruta', 'pedidos', page(() => import('./pages/RoutePlan.jsx')), RouteIcon, '', 'map', '/orders?calle=1'],
  ['ventas', 'Mis ventas', 'pedidos', page(() => import('./pages/Sales.jsx')), TrendingUp, '', 'home'],
  ['pedidos', 'Pedidos', 'pedidos', page(() => import('./pages/Orders.jsx')), ClipboardList, '', 'list', '/orders'],
  ['clientes', 'Clientes', 'clientes', page(catalog, 'Clients'), Store, '', 'list', '/clients'],
  ['caja', 'Caja', 'caja', page(() => import('./pages/Cash.jsx')), Wallet, '', 'rows', '/cash'],
  ['productos', 'Productos', 'productos', page(catalog, 'Products'), Package, 'Mercadería', 'list', '/products'],
  ['stock', 'Stock', 'stock', page(catalog, 'Stock'), Boxes, 'Mercadería', 'list', '/stock'],
  ['compras', 'Compras', 'compras', page(() => import('./pages/Purchases.jsx')), ShoppingCart, 'Mercadería', 'list', '/purchases'],
  ['estadisticas', 'Estadísticas', 'estadisticas', page(() => import('./pages/Stats.jsx')), ChartColumn, 'Gestión', 'stats', '/stats?days=91'],
  ['usuarios', 'Usuarios', 'usuarios', page(admin, 'Users'), UsersIcon, 'Gestión', 'rows', '/users'],
  ['configuracion', 'Configuración', 'configuracion', page(admin, 'Settings'), Gear, 'Gestión', 'form'],
];
const wasIn = () => { try { return localStorage.getItem('panel') === '1'; } catch { return false; } };
// La pantalla pedida se empieza a bajar junto con la sesión, no después.
const first = location.hash.slice(1).split('/')[0];
if (first === 'tienda') Shop.load(); else if (wasIn()) { (PAGES.find(([k]) => k === first) || PAGES[0])[3].load().catch(() => {}); }

// Antes de saber quién es: la silueta del panel si ya había entrado en este equipo, o solo la marca.
function Boot() {
  if (!wasIn()) return <div className="boot" role="status" aria-label="Cargando"><i /></div>;
  const kind = (PAGES.find(([k]) => k === first) || PAGES[0])[6];
  return <div className="shell"><header className="top" /><aside className="nav" /><main><Shape.Provider value={kind}><Page title={<span className="skel-title" />} data={undefined} /></Shape.Provider></main></div>;
}

function Root() {
  const [route, setRoute] = useState(location.hash.slice(1));
  useEffect(() => {
    const move = () => { setRoute(location.hash.slice(1)); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', move);
    return () => window.removeEventListener('hashchange', move);
  }, []);
  const [section, detail] = route.split('/');
  if (section === 'tienda') return <Suspense fallback={<div className="boot" role="status" aria-label="Cargando"><i /></div>}><Shop key={detail} token={detail || ''} /></Suspense>;
  return <App route={route} />;
}

function App({ route }) {
  const { data: session, error, load } = useData('/session');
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
  const signed = session && !!session.user;
  useEffect(() => {
    if (signed == null) return;
    try { if (signed) localStorage.setItem('panel', '1'); else localStorage.removeItem('panel'); } catch { /* sin almacenamiento */ }
    if (!signed || navigator.connection?.saveData) return;
    // Con la pantalla ya lista se bajan las demás, para que cambiar de sección sea inmediato.
    const { user } = session;
    const t = setTimeout(async () => { for (const p of PAGES) if (user.permissions[p[2]]) await (p[0] === 'inicio' && user.own_only ? SellerHome : p[3]).load().catch(() => {}); }, 1200);
    return () => clearTimeout(t);
  }, [signed]);
  const [section, detail] = route.split('/');
  if (!session) return error ? <p className="error" style={{ margin: 24 }} role="alert">{error}</p> : <Boot />;
  const { user, settings } = session;
  if (!user) return <Access session={session} reload={load} />;
  if (user.must_change) return <NewPassword forced reload={load} onClose={async () => { await load(); }} />;
  const pages = PAGES.filter(([k, , m]) => user.permissions[m] && (!['reparto', 'ventas'].includes(k) || user.own_only));
  const current = pages.find(([k]) => k === section) || pages[0];
  const View = current?.[0] === 'inicio' && user.own_only ? SellerHome : current?.[3];
  const go = (k) => { location.hash = k; };
  // Apenas se apoya el dedo o el mouse se empiezan a pedir los datos.
  const warm = (k) => { const p = pages.find((x) => x[0] === k), data = k === 'inicio' && user.own_only ? '/seller' : p[7]; p[3].load().catch(() => {}); if (data) prefetch(data); };
  const nameOf = ([k, name]) => (k === 'caja' && user.own_only ? 'Cobros' : name);
  const link = (p) => { const [k, , , , Icon] = p, label = nameOf(p); return (
    <button key={k} aria-current={k === current[0] ? 'page' : undefined} onPointerEnter={() => warm(k)} onPointerDown={() => warm(k)} onClick={() => { go(k); setMenu(false); }}><Icon size={18} />{label}</button>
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
      <main>{View ? <Shape.Provider value={current[6]}><Suspense fallback={<Page title={nameOf(current)} data={undefined} />}><View key={route} start={detail} user={user} settings={settings} reload={load} go={go} /></Suspense></Shape.Provider> : <p>Tu rol todavía no tiene secciones habilitadas.</p>}</main>
      {password && <NewPassword reload={load} onClose={() => setPassword(false)} />}
      <Toasts />
    </div>
  );
}
createRoot(document.getElementById('root')).render(<Root />);
