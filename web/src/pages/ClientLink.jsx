import { useEffect, useState } from 'react';
import { Copy, ExternalLink, MessageCircle } from 'lucide-react';
import { api, Sheet, toast } from '../ui.jsx';
import { whatsapp } from '../share.js';

export default function ClientLink({ client, business, onClose }) {
  const [token, setToken] = useState(undefined);
  const [error, setError] = useState(''), [ask, setAsk] = useState('');
  const run = (action) => api(`/clients/${client.id}/link`, { action }).then((r) => { setToken(r.token); setError(''); setAsk(''); return r; }, (e) => setError(e.message));
  useEffect(() => { run('get'); }, []);
  const url = token && `${location.origin}/#tienda/${token}`;
  const text = `Hola, ahora podés hacer tus pedidos a ${business} cuando quieras desde este link: ${url}`;
  return (
    <Sheet title="Link para pedir" onClose={onClose}>
      <p>{client.name} entra sin usuario ni contraseña, ve el catálogo con sus precios y envía el pedido. Llega como <b>pendiente</b> para que lo aprueben.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {token === null && <><p className="muted">El link está desactivado: el anterior ya no funciona.</p><button onClick={() => run('get')}>Crear un link nuevo</button></>}
      {url && <>
        <div className="copy"><input readOnly aria-label="Link del cliente" value={url} onFocus={(e) => e.target.select()} />
          <button type="button" className="alt" onClick={() => navigator.clipboard.writeText(url).then(() => toast('Link copiado'), () => setError('No se pudo copiar. Seleccioná el texto y copialo a mano.'))}><Copy size={16} />Copiar</button></div>
        <a className="btn main-btn center" href={whatsapp(client.phone, text)} target="_blank" rel="noreferrer"><MessageCircle size={18} />Enviar por WhatsApp</a>
        <a className="btn center" href={url} target="_blank" rel="noreferrer"><ExternalLink size={16} />Ver como lo ve el cliente</a>
        <p className="muted">Quien tenga el link puede ver esos precios y pedir a nombre del cliente. Si se lo pasaron a otra persona, cambialo.</p>
        {ask ? <div className="ask"><p>{ask === 'off' ? '¿Desactivar el link? El cliente no va a poder pedir por ahí.' : '¿Cambiar el link? El actual deja de funcionar y hay que mandarle el nuevo.'}</p><div className="actions"><button className="alt" onClick={() => setAsk('')}>Cancelar</button><button onClick={() => run(ask).then((r) => r && toast(ask === 'off' ? 'Link desactivado' : 'Link cambiado'))}>{ask === 'off' ? 'Desactivar' : 'Cambiar link'}</button></div></div>
          : <div className="actions"><button className="link" onClick={() => setAsk('renew')}>Cambiar link</button><button className="link danger" onClick={() => setAsk('off')}>Desactivar</button></div>}
      </>}
    </Sheet>
  );
}
