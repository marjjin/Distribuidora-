import test from 'node:test';
import assert from 'node:assert/strict';
import { workbook } from '../web/src/excel.js';

test('el Excel lleva números de verdad, totales y texto que no se ejecuta', () => {
  const x = new TextDecoder().decode(workbook({
    title: 'Ranking de productos', about: 'Distribuidora & Cía.',
    cols: [{ key: 'name', label: 'Producto' }, { key: 'sales', label: 'Vendido', type: 'money', total: 'sum' }, { key: 'profit', label: 'Ganancia', type: 'money', total: 'sum' }, { key: 'margin', label: 'Margen', type: 'percent', total: ['profit', 'sales'] }, { key: 'change', label: 'Cambio', type: 'change' }],
    rows: [{ name: '=1+1 <b>', sales: 100000, profit: 25000, margin: 0.25, change: null }, { name: 'Soda', sales: 300000, profit: 90000, margin: 0.3, change: -0.5 }],
  }));
  assert.ok(x.startsWith('PK'));
  assert.match(x, /Distribuidora &amp; Cía\./);
  assert.match(x, /t="inlineStr"><is><t xml:space="preserve">=1\+1 &lt;b&gt;/);
  assert.match(x, /<v>1000<\/v>/);
  assert.match(x, /<f>SUBTOTAL\(109,B5:B6\)<\/f><v>4000<\/v>/);
  assert.match(x, /<v>0\.2875<\/v>/);
  assert.match(x, /<autoFilter ref="A4:E6"\/>/);
});
