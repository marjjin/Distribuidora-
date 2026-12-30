import { useEffect, useRef, useState } from 'react';
import { ArrowUpFromLine, ChevronRight, CircleAlert, Eye, EyeOff, LoaderCircle, LockKeyhole, ShieldCheck, Store, Truck, UserRound } from 'lucide-react';
import { api, useForm, Field } from '../ui.jsx';

const REMEMBER = 'usuario-recordado';
const recall = () => { try { return localStorage.getItem(REMEMBER) || ''; } catch { return ''; } };
const remember = (name) => { try { name ? localStorage.setItem(REMEMBER, name) : localStorage.removeItem(REMEMBER); } catch { /* sin almacenamiento */ } };

const ACCOUNTS = [
  ['admin', 'Administrador', 'Pedidos, stock, caja y estadísticas', ShieldCheck],
  ['vendedor', 'Vendedor', 'Ventas, clientes, ruta y cobros', Truck],
];
const STOPS = [[60, 40, 'Pedido', 0, -24], [220, 140, 'Depósito', 0, 38], [380, 240, 'Entrega', 0, 38], [520, 330, 'Cobro', 0, 38]];

function Password({ value, onChange, inputRef, isNew, ...props }) {
  const [visible, setVisible] = useState(false);
  const [caps, setCaps] = useState(false);
  const check = (e) => setCaps(!!e.getModifierState?.('CapsLock'));
  return (
    <div className="field">
      <label htmlFor="password">Contraseña</label>
      <div className="control"><LockKeyhole size={18} />
        <input id="password" ref={inputRef} type={visible ? 'text' : 'password'} required value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={check} onKeyUp={check} onBlur={() => setCaps(false)}
          autoComplete={isNew ? 'new-password' : 'current-password'} minLength={isNew ? 8 : undefined} {...props} />
        <button type="button" className="reveal" aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button>
      </div>
      {caps && <p className="caps"><ArrowUpFromLine size={14} />Bloq Mayús está activado</p>}
    </div>
  );
}

export default function Access({ session, reload }) {
  const { setup, demo, business } = session;
  const [saved] = useState(recall);
  const [f, bind, setF] = useForm({ username: saved, password: '' });
  const [keep, setKeep] = useState(!!saved);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState(false);
  const user = useRef(null), pass = useRef(null), submit = useRef(null);
  // En pantallas táctiles no se abre el teclado sin que lo pidan.
  useEffect(() => { if (!setup && matchMedia('(pointer: fine)').matches) (saved ? pass : user).current?.focus(); }, []);

  async function send(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      await api(setup ? '/setup' : '/login', f);
      if (!setup) remember(keep ? f.username.trim() : '');
      location.hash = '';
      await reload();
    } catch (err) {
      setError(err.message); setBusy(false);
      if (!setup) { setF((x) => ({ ...x, password: '' })); pass.current?.focus(); }
    }
  }
  const change = (k) => (v) => { setError(''); bind(k).onChange(v); };

  return (
    <div className="access">
      <div className="scene">
        <div className="mark light"><i>{business[0]}</i><strong>{business}</strong></div>
        <div className="pitch">
          <h1>Del pedido a la caja, en un solo lugar</h1>
          <svg viewBox="0 0 590 385" aria-hidden="true">
            <path d="M60 40H220V140H380V240H520V330" />
            {STOPS.map(([x, y, name, dx, dy], i) => <g key={name}><circle cx={x} cy={y} r="13" /><text className="n" x={x} y={y + 5}>{i + 1}</text><text x={x + dx} y={y + dy}>{name}</text></g>)}
          </svg>
        </div>
      </div>
      <main className="entry">
        <form onSubmit={send} aria-busy={busy}>
          <div>
            <h1>{setup ? 'Crear el administrador' : 'Ingresá a tu cuenta'}</h1>
            <p className="muted">{setup ? 'Se hace una sola vez, al instalar el sistema.' : 'Usá el usuario que te dio administración.'}</p>
          </div>
          {setup && <><Field label="Nombre del negocio" {...bind('business')} /><Field label="Tu nombre" required {...bind('name')} /></>}
          <div className="field">
            <label htmlFor="username">Usuario</label>
            <div className="control"><UserRound size={18} />
              <input id="username" ref={user} required autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={f.username} onChange={(e) => change('username')(e.target.value)} /></div>
          </div>
          <Password inputRef={pass} isNew={setup} value={f.password} onChange={change('password')} aria-invalid={!!error} aria-describedby={error ? 'access-error' : undefined} />
          {setup && session.needsCode && <Field label="Código de instalación" required type="password" {...bind('code')} />}
          {!setup && <div className="extras">
            <label className="check"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />Recordar usuario</label>
            <button type="button" className="link" aria-expanded={help} onClick={() => setHelp(!help)}>Olvidé mi contraseña</button>
          </div>}
          {help && <p className="note">{demo ? 'En la demostración, elegí una de las cuentas de prueba de abajo.' : 'Pedile a un administrador que te asigne una nueva desde Usuarios. La vas a poder cambiar al ingresar.'}</p>}
          {error && <p className="error" id="access-error" role="alert"><CircleAlert size={18} />{error}</p>}
          <button ref={submit} className="submit" disabled={busy}>{busy ? <><LoaderCircle size={18} className="spin" />Ingresando…</> : setup ? 'Crear cuenta' : 'Ingresar'}</button>
        </form>
        {demo && <section className="accounts" aria-labelledby="accounts-title">
          <h2 id="accounts-title">Cuentas de prueba</h2>
          <p className="muted">Tocá una para completar los datos. Lo que cargues es ficticio y se borra cada tanto.</p>
          {ACCOUNTS.map(([name, role, text, Icon]) => (
            <button key={name} type="button" aria-pressed={f.username === name && f.password === demo} onClick={() => { setError(''); setHelp(false); setF({ username: name, password: demo }); setTimeout(() => submit.current?.focus({ preventScroll: true })); }}>
              <Icon size={20} /><span><b>{role}</b><span className="muted">{text}</span></span><ChevronRight size={18} /></button>))}
          <a href="#tienda/demo-1" className="as-client"><Store size={20} /><span><b>Ver como cliente</b><span className="muted">Así pide un kiosco desde su link</span></span><ChevronRight size={18} /></a>
        </section>}
      </main>
    </div>
  );
}
