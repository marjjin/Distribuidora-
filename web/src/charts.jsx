import { useEffect, useRef, useState } from 'react';

export const compact = (cents) => {
  const a = Math.abs(cents || 0) / 100, s = cents < 0 ? '-' : '', f = (x, d) => x.toLocaleString('es-AR', { maximumFractionDigits: d });
  return a >= 999500 ? `${s}$ ${f(a / 1e6, a >= 1e7 ? 1 : 2)} M` : a >= 1e4 ? `${s}$ ${f(a / 1e3, 0)} mil` : `${s}$ ${f(a, 0)}`;
};
export const percent = (x, d = 0) => (x == null ? '–' : `${(x * 100).toLocaleString('es-AR', { maximumFractionDigits: d })}%`);

function useWidth() {
  const ref = useRef(null), [width, set] = useState(0);
  useEffect(() => { const o = new ResizeObserver(([e]) => set(Math.round(e.contentRect.width))); o.observe(ref.current); return () => o.disconnect(); }, []);
  return [ref, width];
}
// Marcas redondas para el eje.
function ticks(min, max, n = 4) {
  if (min === max) max = min + 1;
  const raw = (max - min) / n, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw);
  const out = [];
  for (let v = Math.floor(min / step) * step; v < max + step * 0.999; v += step) out.push(+v.toPrecision(12));
  return out;
}
export const Tip = ({ x, y, width, title, rows }) => (
  <div className="tip" style={{ left: Math.min(Math.max(x, 92), Math.max(92, width - 92)), top: y }} role="status"><span>{title}</span>
    {rows.map((r) => <div key={r.name}>{r.color && <i style={{ background: r.color }} />}<b>{r.value}</b> {r.name}</div>)}</div>
);
export const Legend = ({ items }) => <ul className="legend">{items.map((s) => <li key={s.name}><i className={s.shape || 'line'} style={{ background: s.color }} />{s.name}</li>)}</ul>;

// Líneas en el tiempo. El cursor busca el punto más cercano; con el teclado se recorre con las flechas.
export function Lines({ rows, series, format, zero = true, height = 230, label, note }) {
  const [ref, w] = useWidth(), [at, setAt] = useState(null);
  const shown = series.filter((s) => rows.some((r) => r[s.key] != null));
  const values = rows.flatMap((r) => shown.map((s) => r[s.key])).filter((v) => v != null);
  const min = Math.min(...values), max = Math.max(...values), pad = (max - min) * 0.15 || Math.abs(max) * 0.1 || 1;
  const marks = ticks(zero ? Math.min(0, min) : Math.max(0, min - pad), max || 1), lo = marks[0], hi = marks.at(-1);
  const L = Math.max(...marks.map((m) => format(m).length)) * 7.4 + 14, R = 14, T = 12, B = 24;
  const x = (i) => L + (rows.length < 2 ? (w - L - R) / 2 : (i * (w - L - R)) / (rows.length - 1)), y = (v) => T + (1 - (v - lo) / (hi - lo)) * (height - T - B);
  const path = (k) => { let pen = false; return rows.map((r, i) => { if (r[k] == null) { pen = false; return ''; } const c = `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(r[k]).toFixed(1)}`; pen = true; return c; }).join(''); };
  const every = Math.max(1, Math.ceil(rows.length / Math.max(2, Math.floor((w - L) / 62)))), main = shown[0];
  const find = (e) => { const b = ref.current.getBoundingClientRect(); setAt(Math.min(rows.length - 1, Math.max(0, Math.round(((e.clientX - b.left - L) / (w - L - R)) * (rows.length - 1))))); };
  const key = (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); setAt((i) => Math.min(rows.length - 1, Math.max(0, (i ?? rows.length) + d))); } if (e.key === 'Escape') setAt(null); };
  return (
    <div className="plot">
      {shown.length > 1 && <Legend items={shown} />}
      <div ref={ref} className="canvas" style={{ height }} tabIndex={0} role="group" aria-label={`${label}. Usá las flechas para recorrer los valores.`} onPointerMove={find} onPointerDown={find} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)} onKeyDown={key}>
        {w > 0 && <svg width={w} height={height} aria-hidden="true">
          {marks.map((m) => <g key={m}><line x1={L} x2={w - R} y1={y(m)} y2={y(m)} className={m === 0 ? 'base' : 'grid'} /><text x={L - 8} y={y(m) + 4} textAnchor="end">{format(m)}</text></g>)}
          {rows.map((r, i) => (rows.length - 1 - i) % every === 0 && <text key={i} x={x(i)} y={height - 5} textAnchor={i === rows.length - 1 && rows.length > 1 ? 'end' : i === 0 ? 'start' : 'middle'}>{r.label}</text>)}
          {main.wash && rows.length > 1 && <path d={`${path(main.key)}L${x(rows.length - 1)},${y(Math.max(lo, 0))}L${x(0)},${y(Math.max(lo, 0))}Z`} fill={main.color} opacity=".1" />}
          {at !== null && <line x1={x(at)} x2={x(at)} y1={T} y2={height - B} className="cross" />}
          {[...shown].reverse().map((s) => <path key={s.key} d={path(s.key)} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />)}
          {shown.map((s) => { const i = at ?? rows.length - 1; return rows[i][s.key] != null && <circle key={s.key} cx={x(i)} cy={y(rows[i][s.key])} r="4.5" fill={s.color} stroke="#fff" strokeWidth="2" />; })}
        </svg>}
        {at !== null && <Tip x={x(at)} y={0} width={w} title={rows[at].full} rows={shown.filter((s) => rows[at][s.key] != null).map((s) => ({ name: s.name, color: s.color, value: (s.format || format)(rows[at][s.key]) }))} />}
      </div>
      {note && <p className="muted foot">{note}</p>}
    </div>
  );
}
export function Spark({ values, color = '#00897b' }) {
  const v = values.map((x) => x ?? 0), max = Math.max(...v), min = Math.min(...v, max * 0.6), p = (x, i) => [2 + (i * 92) / Math.max(1, v.length - 1), 24 - ((x - min) / (max - min || 1)) * 20];
  if (v.length < 3) return null;
  const last = p(v.at(-1), v.length - 1);
  return <svg className="spark" viewBox="0 0 98 28" aria-hidden="true"><polyline points={v.map((x, i) => p(x, i).join()).join(' ')} fill="none" stroke="#a7b8b8" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" /><circle cx={last[0]} cy={last[1]} r="3" fill={color} /></svg>;
}
export function Columns({ rows, format, label }) {
  const [at, setAt] = useState(null), top = Math.max(1, ...rows.map((r) => r.value)), best = rows.findIndex((r) => r.value === top);
  return (
    <div className="cols-chart" role="group" aria-label={label} onPointerLeave={() => setAt(null)}>{rows.map((r, i) => (
      <button key={r.name} type="button" aria-label={`${r.full || r.name}: ${format(r.value)}${r.note ? `, ${r.note}` : ''}`} className={i === (at ?? best) ? 'on' : ''} onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)}>
        <span className="cap">{i === (at ?? best) ? format(r.value) : ''}</span><i style={{ height: `${(r.value / top) * 100}%` }} /><small>{r.name}</small></button>))}</div>
  );
}
// Barras horizontales; con `diverging`, subas a la derecha y bajas a la izquierda del cero.
export function Bars({ rows, format, diverging, target, limit = 8, empty = 'Sin datos en este período.' }) {
  const [all, setAll] = useState(false), shown = all ? rows : rows.slice(0, limit);
  if (!rows.length) return <p className="muted">{empty}</p>;
  const max = Math.max(...rows.map((r) => Math.abs(r.value)), target?.value || 0, 1);
  return (<>
    <ul className={`hbars ${diverging ? 'diverging' : ''}`}>{shown.map((r) => { const size = `${(Math.abs(r.value) / max) * 100}%`; return (
      <li key={r.name} title={r.note}><span className="who-name">{r.name}</span><b>{diverging && r.value > 0 ? '+' : ''}{format(r.value)}</b>
        <div className="track">{diverging ? <><span>{r.value < 0 && <i className="down" style={{ width: size }} />}</span><span>{r.value > 0 && <i style={{ width: size }} />}</span></>
          : <><i className={r.alert ? 'down' : ''} style={{ width: size }} />{target && <em style={{ left: `${(target.value / max) * 100}%` }} />}</>}</div>
        {r.note && <small>{r.note}</small>}</li>); })}</ul>
    {target && <p className="muted foot"><span className="dash" />{target.name}</p>}
    {rows.length > limit && <button type="button" className="link" onClick={() => setAll(!all)}>{all ? 'Ver menos' : `Ver los ${rows.length}`}</button>}
  </>);
}
export function Split({ parts, format }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  return (<>
    <div className="split" role="img" aria-label={parts.map((p) => `${p.name}: ${format(p.value)}, ${percent(p.value / total)}`).join('. ')}>
      {parts.filter((p) => p.value > 0).map((p) => <i key={p.name} title={`${p.name}: ${format(p.value)}`} style={{ flexGrow: p.value, background: p.color, color: p.ink || '#fff' }}>{p.value / total > 0.13 ? percent(p.value / total) : ''}</i>)}</div>
    <ul className="split-key">{parts.map((p) => <li key={p.name}><i style={{ background: p.color }} /><span>{p.name}</span><b>{format(p.value)}</b></li>)}</ul>
  </>);
}
// Cada punto es un producto. Las guías marcan el promedio y separan cuatro situaciones.
export function Scatter({ points, xName, yName, xFormat, yFormat, corners, height = 330 }) {
  const [ref, w] = useWidth(), [at, setAt] = useState(null);
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y), xm = ticks(0, Math.max(...xs), w < 480 ? 3 : 5), ym = ticks(Math.min(...ys) - 0.01, Math.max(...ys) + 0.01);
  const L = 46, R = 12, T = 26, B = 44, x = (v) => L + ((v - xm[0]) / (xm.at(-1) - xm[0])) * (w - L - R), y = (v) => T + (1 - (v - ym[0]) / (ym.at(-1) - ym[0])) * (height - T - B);
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length, mx = x(mean(xs)), my = y(mean(ys));
  // Nombres solo donde entran sin pisarse, empezando por los que más venden.
  const boxes = points.map((p) => [x(p.x) - 7, y(p.y) - 7, 14, 14]), names = [];
  if (w) [...points.keys()].sort((a, b) => points[b].x - points[a].x).forEach((i) => {
    const p = points[i], text = p.short, len = text.length * 6.6, cx = x(p.x), cy = y(p.y);
    for (const [bx, by, anchor] of [[cx + 9, cy - 7, 'start'], [cx - 9 - len, cy - 7, 'end'], [cx - len / 2, cy - 24, 'middle'], [cx - len / 2, cy + 9, 'middle']]) {
      if (bx < L || bx + len > w - R || by < T || by + 14 > height - B) continue;
      if ([...boxes].some((b, k) => k !== i && bx < b[0] + b[2] && bx + len > b[0] && by < b[1] + b[3] && by + 14 > b[1])) continue;
      boxes.push([bx, by, len, 14]); names.push({ i, text, x: anchor === 'start' ? bx : anchor === 'end' ? bx + len : cx, y: by + 11, anchor }); break;
    }
  });
  const find = (e) => { const b = ref.current.getBoundingClientRect(); let best = null, d = 44; points.forEach((p, i) => { const k = Math.hypot(e.clientX - b.left - x(p.x), e.clientY - b.top - y(p.y)); if (k < d) { d = k; best = i; } }); setAt(best); };
  const key = (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); setAt((i) => ((i ?? (d > 0 ? -1 : 0)) + d + points.length) % points.length); } if (e.key === 'Escape') setAt(null); };
  return (
    <div className="plot"><div ref={ref} className="canvas" style={{ height }} tabIndex={0} role="group" aria-label={`${yName} según ${xName}. Usá las flechas para recorrer los productos.`} onPointerMove={find} onPointerDown={find} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)} onKeyDown={key}>
      {w > 0 && <svg width={w} height={height} aria-hidden="true">
        {ym.map((m) => <g key={m}><line x1={L} x2={w - R} y1={y(m)} y2={y(m)} className="grid" /><text x={L - 8} y={y(m) + 4} textAnchor="end">{yFormat(m)}</text></g>)}
        {xm.map((m, i) => <text key={m} x={x(m)} y={height - B + 17} textAnchor={i === xm.length - 1 ? 'end' : 'middle'}>{xFormat(m)}</text>)}
        <text x={(L + w - R) / 2} y={height - 5} textAnchor="middle">{xName}</text>
        <line x1={mx} x2={mx} y1={T} y2={height - B} className="ref" /><line x1={L} x2={w - R} y1={my} y2={my} className="ref" />
        <text x={L + 2} y={12} className="corner">{corners[0]}</text><text x={w - R} y={12} textAnchor="end" className="corner">{corners[1]}</text>
        <text x={L + 4} y={height - B - 7} className="corner">{corners[2]}</text><text x={w - R - 2} y={height - B - 7} textAnchor="end" className="corner">{corners[3]}</text>
        {points.map((p, i) => <circle key={p.name} cx={x(p.x)} cy={y(p.y)} r={at === i ? 7 : 5} fill="#00897b" stroke="#fff" strokeWidth="2" opacity={at === null || at === i ? 1 : 0.35} />)}
        {names.map((n) => <text key={n.i} x={n.x} y={n.y} textAnchor={n.anchor} className="tagname" opacity={at === null || at === n.i ? 1 : 0.35}>{n.text}</text>)}
      </svg>}
      {at !== null && <Tip x={x(points[at].x)} y={Math.max(0, y(points[at].y) - 92)} width={w} title={points[at].name} rows={[{ name: xName.toLowerCase(), value: xFormat(points[at].x) }, { name: yName.toLowerCase(), value: yFormat(points[at].y) }, ...(points[at].extra || [])]} />}
    </div></div>
  );
}
const RAMP = ['#d9e9e8', '#a9cfcd', '#6caeab', '#2f8583', '#0c5654'];
export function Heat({ rows, columns, format }) {
  const [at, setAt] = useState(null), max = Math.max(...rows.flatMap((r) => r.weeks)), color = (v) => (v ? RAMP[Math.min(4, Math.floor((v / max) ** 0.6 * 5))] : null);
  return (
    <div className="heat"><p className="readline" aria-live="polite">{at ? <><b>{format(rows[at[0]].weeks[at[1]])}</b> {rows[at[0]].name}, semana del {columns[at[1]]}</> : 'Pasá o tocá una semana para ver cuánto compró.'}</p>
      <table onPointerLeave={() => setAt(null)}><thead><tr><th scope="col">Cliente</th>{columns.map((c, i) => <th key={c} scope="col">{(columns.length - 1 - i) % 4 === 3 || i === columns.length - 1 ? <bdi dir="ltr">{c}</bdi> : <span className="sr">{c}</span>}</th>)}</tr></thead>
        <tbody>{rows.map((r, a) => <tr key={r.name}><th scope="row">{r.name}</th>{r.weeks.map((v, b) => <td key={b} onPointerEnter={() => setAt([a, b])} onClick={() => setAt([a, b])}><i className={at?.[0] === a && at[1] === b ? 'on' : ''} style={{ background: color(v) || undefined }}><span className="sr">{v ? format(v) : 'Sin compras'}</span></i></td>)}</tr>)}</tbody></table>
      <p className="ramp muted">Sin compras<i />{RAMP.map((c) => <i key={c} style={{ background: c }} />)}Compró más</p></div>
  );
}
