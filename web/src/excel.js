// Arma un .xlsx de una hoja sin librerías: título, encabezado fijo con filtros, formatos y totales.
const esc = (s) => String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const letter = (i) => (i > 25 ? letter(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));
const NUMERIC = ['money', 'percent', 'change', 'number'];
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PACK = 'http://schemas.openxmlformats.org/package/2006';

// Formatos de número (la plata se ve sin centavos, pero la celda los conserva); Excel pone punto y coma según el idioma de cada computadora.
const FORMATS = { text: 'General', money: '"$ "#,##0;-"$ "#,##0', percent: '0.0%', change: '+0.0%;-0.0%;0.0%', number: '#,##0', decimal: '#,##0.0', date: 'dd/mm/yyyy' };
const KINDS = Object.keys(FORMATS);
// Estilos: 0 normal, 1 título, 2 detalle, 3 y 4 encabezado (izquierda y derecha), después una fila común y un total por formato.
const style = (kind, total) => 5 + KINDS.indexOf(kind) + (total ? KINDS.length : 0);
const styles = () => {
  const align = (k) => `<alignment horizontal="${k === 'text' ? 'left' : k === 'date' ? 'center' : 'right'}" vertical="center"${k === 'date' ? '' : ' indent="1"'}/>`;
  const xf = (font, fill, border, num, inner) => `<xf numFmtId="${num}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${inner}</xf>`;
  const rows = (font, fill, border) => KINDS.map((k, i) => xf(font, fill, border, i ? 164 + i : 0, align(k))).join('');
  const font = (size, color, bold) => `<font>${bold ? '<b/>' : ''}<sz val="${size}"/><color rgb="FF${color}"/><name val="Calibri"/><family val="2"/></font>`;
  const fill = (color) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${color}"/><bgColor indexed="64"/></patternFill></fill>`;
  // La sangría deja lugar a la flecha del filtro, que Excel dibuja a la derecha.
  const head = (h, indent) => xf(3, 2, 0, 0, `<alignment horizontal="${h}" vertical="center" indent="${indent}"/>`);
  return `${HEAD}<styleSheet xmlns="${MAIN}"><numFmts count="${KINDS.length - 1}">${KINDS.slice(1).map((k, i) => `<numFmt numFmtId="${165 + i}" formatCode="${esc(FORMATS[k])}"/>`).join('')}</numFmts>`
    + `<fonts count="5">${font(11, '172124')}${font(16, '172124', true)}${font(10, '5F6C71')}${font(11, 'FFFFFF', true)}${font(11, '172124', true)}</fonts>`
    + `<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fill('0C5654')}${fill('E7F0EF')}</fills>`
    + '<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFE1E6E7"/></bottom><diagonal/></border><border><left/><right/><top style="thin"><color rgb="FF0C5654"/></top><bottom/><diagonal/></border></borders>'
    + `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${5 + KINDS.length * 2}">${xf(0, 0, 0, 0, '')}${xf(1, 0, 0, 0, '<alignment vertical="center"/>')}${xf(2, 0, 0, 0, '<alignment vertical="center"/>')}${head('left', 1)}${head('right', 2)}${rows(0, 0, 1)}${rows(4, 3, 2)}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
};

const serial = (d) => Math.round(Date.UTC(...String(d).slice(0, 10).split('-').map((x, i) => Number(x) - (i === 1 ? 1 : 0))) / 864e5) + 25569;
const plain = (v, type) => (v == null || v === '' ? null : type === 'money' ? v / 100 : type === 'date' ? serial(v) : v);

/** cols: { key, label, type, total: 'sum' | [numerador, denominador] }. La plata llega en centavos. */
export function workbook({ title, about, cols, rows }) {
  const kind = cols.map((c) => { const whole = rows.every((r) => Number.isInteger(plain(r[c.key], c.type) ?? 0)); return c.type === 'number' ? (whole ? 'number' : 'decimal') : c.type || 'text'; });
  const top = 4, first = top + 1, last = top + rows.length, end = letter(cols.length - 1);
  const text = (ref, s, v) => `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  const cell = (ref, s, v, numeric) => (v == null ? (numeric ? text(ref, s, '–') : `<c r="${ref}" s="${s}"/>`) : typeof v === 'number' ? `<c r="${ref}" s="${s}"><v>${v}</v></c>` : text(ref, s, v));
  const sum = (key) => rows.reduce((s, r) => s + (r[key] || 0), 0);
  const range = (key) => { const l = letter(cols.findIndex((c) => c.key === key)); return `SUBTOTAL(109,${l}${first}:${l}${last})`; };
  const totals = rows.length > 1 && cols.some((c) => c.total);
  // SUBTOTAL: si filtran la tabla, el total acompaña lo que quedó a la vista.
  const total = (c, i) => {
    const ref = letter(i) + (last + 1), s = style(kind[i], true);
    if (!i) return text(ref, s, 'Total');
    if (!c.total) return `<c r="${ref}" s="${s}"/>`;
    if (c.total === 'sum') return `<c r="${ref}" s="${s}"><f>${range(c.key)}</f><v>${plain(sum(c.key), c.type)}</v></c>`;
    const [a, b] = c.total;
    return `<c r="${ref}" s="${s}"><f>IF(${range(b)}=0,0,${range(a)}/${range(b)})</f><v>${sum(b) ? sum(a) / sum(b) : 0}</v></c>`;
  };
  const shown = (v, c) => (v == null ? 1 : c.type === 'money' ? Math.round(Math.abs(v)).toLocaleString('es-AR').length + 3 : c.type === 'percent' || c.type === 'change' ? 8 : c.type === 'date' ? 10 : typeof v === 'number' ? 7 : String(v).length);
  const width = cols.map((c, i) => Math.min(48, Math.max(i ? 13 : 24, c.label.length + 8, 4 + Math.max(0, ...rows.map((r) => shown(plain(r[c.key], c.type), c)), c.total === 'sum' ? shown(plain(sum(c.key), c.type), c) : 0))));
  const wide = width.reduce((a, b) => a + b, 0) > 90;
  const sheet = `${HEAD}<worksheet xmlns="${MAIN}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${end}${last + (totals ? 1 : 0)}"/><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="${top}" topLeftCell="A${first}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${first}" sqref="A${first}"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="19" customHeight="1"/>`
    + `<cols>${width.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>`
    + `<row r="1" ht="28" customHeight="1">${text('A1', 1, title)}</row><row r="2" ht="18" customHeight="1">${text('A2', 2, about)}</row>`
    + `<row r="${top}" ht="26" customHeight="1">${cols.map((c, i) => text(letter(i) + top, NUMERIC.includes(c.type) ? 4 : 3, c.label)).join('')}</row>`
    + rows.map((r, n) => `<row r="${first + n}" ht="19" customHeight="1">${cols.map((c, i) => cell(letter(i) + (first + n), style(kind[i]), plain(r[c.key], c.type), NUMERIC.includes(c.type))).join('')}</row>`).join('')
    + (totals ? `<row r="${last + 1}" ht="22" customHeight="1">${cols.map(total).join('')}</row>` : '')
    + `</sheetData><autoFilter ref="A${top}:${end}${last}"/><pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${wide ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;RPágina &amp;P de &amp;N</oddFooter></headerFooter></worksheet>`;
  const name = esc(title.replace(/[[\]:*?/\\]/g, '').slice(0, 31).trim().replace(/^'+|'+$/g, ''));
  const quoted = name.replaceAll("'", "''");
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  return zip({
    '[Content_Types].xml': `${HEAD}<Types xmlns="${PACK}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${type}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/></Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="${PACK}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${quoted}'!$A$${top}:$${end}$${last}</definedName><definedName name="_xlnm.Print_Titles" localSheetId="0">'${quoted}'!$${top}:$${top}</definedName></definedNames></workbook>`,
    'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="${PACK}/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': styles(),
    'xl/worksheets/sheet1.xml': sheet,
  });
}

// Un .xlsx es un ZIP; sin comprimir alcanza, porque son pocas filas.
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function zip(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let at = 0;
  for (const [path, body] of Object.entries(files)) {
    const name = enc.encode(path), data = enc.encode(body);
    let crc = 0xffffffff; for (const b of data) crc = CRC[(crc ^ b) & 255] ^ (crc >>> 8); crc = (crc ^ 0xffffffff) >>> 0;
    const common = [[20, 2], [0x0800, 2], [0, 2], [0, 2], [0x21, 2], [crc, 4], [data.length, 4], [data.length, 4], [name.length, 2], [0, 2]];
    const local = bytes([[0x04034b50, 4], ...common]);
    parts.push(local, name, data);
    central.push(bytes([[0x02014b50, 4], [20, 2], ...common, [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]]), name);
    at += local.length + name.length + data.length;
  }
  const size = central.reduce((s, p) => s + p.length, 0), count = Object.keys(files).length;
  const all = [...parts, ...central, bytes([[0x06054b50, 4], [0, 2], [0, 2], [count, 2], [count, 2], [size, 4], [at, 4], [0, 2]])];
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let i = 0; for (const p of all) { out.set(p, i); i += p.length; }
  return out;
}
function bytes(fields) {
  const out = new Uint8Array(fields.reduce((s, [, n]) => s + n, 0)), view = new DataView(out.buffer);
  let i = 0; for (const [v, n] of fields) { n === 2 ? view.setUint16(i, v, true) : view.setUint32(i, v, true); i += n; }
  return out;
}
