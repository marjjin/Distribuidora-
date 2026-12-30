import { money, day } from './ui.jsx';

// Abre WhatsApp con el mensaje escrito; quien lo usa decide si lo envía. Sin teléfono, elige el contacto.
export function whatsapp(phone, text) {
  let n = String(phone || '').replace(/\D/g, '').replace(/^0+/, '');
  if (n && !n.startsWith('54')) n = `549${n}`;
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}
export function orderText(o, business) {
  return [`*${business}*`, `Pedido #${o.id} de ${o.client}`, '', ...o.items.map((i) => `${i.qty} x ${i.name}: ${money(i.qty * i.price)}`), '',
    ...(o.discount ? [`Descuento aplicado: ${o.discount}%`] : []), `*Total: ${money(o.items.reduce((s, i) => s + i.qty * i.price, 0))}*`,
    `Entrega: ${day(o.delivery_date)}`, ...(o.comment ? [`Nota: ${o.comment}`] : [])].join('\n');
}
