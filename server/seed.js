// Datos inventados para pruebas y para la demo publicada.
import { get, run, now, localDay } from './db.js';
import { checkPassword } from './auth.js';

export function seed(password) {
  const hash = checkPassword(password);
  run("UPDATE settings SET value='Distribuidora del Centro' WHERE key='business'");
  for (const [n, u, r] of [['Administración', 'admin', 1], ['Lucía Ferreyra', 'lucia', 2], ['Diego Sosa', 'diego', 2]])
    run('INSERT INTO users(name,username,pass_hash,role_id,must_change) VALUES(?,?,?,?,0)', n, u, hash, r);
  const products = [['Yerba 1 kg x10', 'Almacén', 'caja', 28000, 36500, 42, 10], ['Aceite girasol 900 ml x12', 'Almacén', 'caja', 19500, 24800, 8, 12],
    ['Gaseosa cola 2,25 l x8', 'Bebidas', 'pack', 9800, 13200, 60, 20], ['Agua mineral 1,5 l x6', 'Bebidas', 'pack', 3100, 4600, 75, 20],
    ['Galletitas surtidas x24', 'Almacén', 'caja', 15200, 19900, 25, 6], ['Lavandina 1 l x12', 'Limpieza', 'caja', 7400, 10500, 30, 5],
  ['Arroz largo fino 1 kg x10', 'Almacén', 'caja', 11200, 14900, 34, 8], ['Fideos tirabuzón 500 g x15', 'Almacén', 'caja', 10400, 13800, 40, 8],
  ['Puré de tomate 520 g x12', 'Almacén', 'caja', 7900, 10600, 28, 6], ['Azúcar 1 kg x10', 'Almacén', 'caja', 8600, 11300, 22, 8],
  ['Jugo de naranja 1 l x8', 'Bebidas', 'pack', 9200, 12400, 26, 6], ['Soda 1,5 l x6', 'Bebidas', 'pack', 3400, 4900, 48, 12],
  ['Detergente 750 ml x12', 'Limpieza', 'caja', 12800, 17200, 18, 5], ['Papel higiénico 30 m x48', 'Limpieza', 'pack', 13500, 18300, 21, 6],
  ['Alfajor simple x40', 'Golosinas', 'caja', 14800, 20500, 19, 5], ['Caramelos masticables 800 g x6', 'Golosinas', 'caja', 11900, 16400, 0, 0]];
  for (const [n, c, u, cost, price, st, min] of products)
    run('INSERT INTO products(name,category,unit,cost,price,stock,min_stock) VALUES(?,?,?,?,?,?,?)', n, c, u, cost * 100, price * 100, st, min);
  run("INSERT INTO stock_moves(product_id,qty,reason,user_id,at) SELECT id,stock,'Stock inicial',1,? FROM products", now());
  // Negocios y numeración inventados, sobre calles reales de San Nicolás de los Arroyos.
  const clients = [['Kiosco La Esquina', 'Centro', 'Rivadavia 450', 2], ['Autoservicio Don Raúl', 'Urquiza', 'Maipú 820', 3],
    ['Almacén Las Lilas', '21 de Septiembre', 'La Rioja 187', 2], ['Despensa El Sol', 'Urquiza', 'San Lorenzo 310', 3],
    ['Maxikiosco Avenida', 'Centro', 'Belgrano 105', 2], ['Almacén Doña Rosa', 'Las Flores', 'Roca 1340', 2],
    ['Súper Los Hermanos', 'Villa María', 'Av. Falcón 850', 2], ['Kiosco El Paso', 'Oeste', 'Pte. Perón 720', 2], ['Despensa Anita', 'Don Bosco', 'Cavalli 210', 2],
    ['Kiosco Pipo', 'Centro', 'Italia 540', 2], ['Autoservicio Las Palmas', 'Santuario', 'San Martín 95', 2], ['Almacén El Progreso', '14 de Abril', 'Olleros 630', 2]];
  for (const [n, z, a, s] of clients) run('INSERT INTO clients(name,zone,address,price_list_id,seller_id) VALUES(?,?,?,1,?)', n, z, a, s);
  const places = [[-33.329848, -60.214844], [-33.340051, -60.212053], [-33.352929, -60.219923], [-33.339841, -60.206232], [-33.329869, -60.220197],
    [-33.345918, -60.21092], [-33.353183, -60.227764], [-33.34597, -60.232044], [-33.345863, -60.204182],
    [-33.33491, -60.209907], [-33.329625, -60.224632], [-33.334854, -60.221862]];
  places.forEach(([lat, lng], i) => run('UPDATE clients SET lat=?,lng=? WHERE id=?', lat, lng, i + 1));
  run("UPDATE settings SET value='-33.335307,-60.227565' WHERE key='depot'");
  const ago = (d) => new Date(Date.now() - d * 864e5);
  const orders = [[10, 2, 'entregado', 28, [[13, 2], [15, 2]]], [10, 2, 'entregado', 19, [[13, 1], [15, 3]]], [10, 2, 'entregado', 11, [[3, 4], [15, 2]]],
    [11, 2, 'entregado', 37, [[1, 4], [7, 3]]], [11, 2, 'entregado', 23, [[1, 5], [9, 2]]],
    [1, 2, 'entregado', 26, [[1, 3], [3, 8], [2, 1]]], [3, 2, 'entregado', 17, [[4, 12], [6, 3], [7, 2]]], [2, 3, 'entregado', 15, [[1, 5], [8, 4]]],
    [1, 2, 'entregado', 12, [[1, 4], [3, 10]]], [2, 3, 'entregado', 8, [[1, 6], [5, 3]]], [3, 2, 'entregado', 3, [[4, 15], [6, 4]]],
    [4, 3, 'entregado', 0, [[3, 12], [2, 2]]], [5, 2, 'entregado', 6, [[3, 6], [15, 2]]], [6, 2, 'entregado', 4, [[7, 3], [13, 1]]],
    [1, 2, 'en_reparto', 1, [[2, 3]]], [5, 2, 'en_reparto', 0, [[3, 5], [11, 3]]], [6, 2, 'preparado', 0, [[7, 2], [10, 2]]],
    [7, 2, 'en_reparto', 0, [[8, 4], [9, 3]]], [8, 2, 'en_reparto', 0, [[4, 6], [15, 1]]], [9, 2, 'en_reparto', 0, [[12, 5], [13, 1]]], [2, 3, 'preparado', 0, [[4, 8]]],
    [3, 2, 'aprobado', 0, [[5, 2]]], [4, 3, 'pendiente', 0, [[1, 5], [6, 2]]]];
  for (const [c, s, status, d, items] of orders) {
    const total = items.reduce((t, [p, q]) => t + q * get('SELECT price FROM products WHERE id=?', p).price, 0);
    const id = run('INSERT INTO orders(client_id,seller_id,deliverer_id,status,created_at,delivery_date,total,delivered_at) VALUES(?,?,?,?,?,?,?,?)',
      c, s, s, status, ago(d).toISOString(), localDay(ago(d)), total, status === 'entregado' ? ago(d).toISOString() : null).lastInsertRowid;
    for (const [p, q] of items) {
      const x = get('SELECT * FROM products WHERE id=?', p);
      run('INSERT INTO order_items(order_id,product_id,qty,price,cost,delivered_qty) VALUES(?,?,?,?,?,?)', id, p, q, x.price, x.cost, status === 'entregado' ? q : 0);
    }
  }
  for (const [c, u, a] of [[1, 2, 27800000], [3, 2, 11100000]])
    run("INSERT INTO payments(client_id,user_id,amount,method,at) VALUES(?,?,?,'Efectivo',?)", c, u, a, now());
  for (const c of [10, 11]) run("INSERT INTO payments(client_id,user_id,amount,method,at) SELECT client_id,2,SUM(total),'Transferencia',MAX(delivered_at) FROM orders WHERE client_id=? GROUP BY client_id", c);
  run('UPDATE users SET goal=250000000, commission=3 WHERE id IN (2,3)');
  for (const [n, note] of [['Molinos del Litoral', 'Entrega martes y viernes'], ['Bebidas Paraná', 'Pedir antes de las 10'], ['Limpieza Norte', 'Pago a 15 días'], ['Golosinas Díaz', '']]) run('INSERT INTO suppliers(name,note) VALUES(?,?)', n, note);
  run("UPDATE products SET supplier_id=CASE category WHEN 'Almacén' THEN 1 WHEN 'Bebidas' THEN 2 WHEN 'Limpieza' THEN 3 ELSE 4 END");
  for (const [s, d, number, items, paid] of [[1, 16, 'A 0003-00018422', [[1, 20], [7, 15]], 1], [2, 9, 'A 0001-00005310', [[3, 40], [11, 20]], 0.5], [3, 4, 'Remito 2207', [[6, 20], [13, 10]], 0]]) {
    const lines = items.map(([p, q]) => ({ ...get('SELECT id,cost FROM products WHERE id=?', p), q }));
    const total = lines.reduce((x, l) => x + l.cost * l.q, 0), at = ago(d).toISOString();
    const id = run('INSERT INTO purchases(supplier_id,user_id,date,number,total,at) VALUES(?,1,?,?,?,?)', s, localDay(ago(d)), number, total, at).lastInsertRowid;
    for (const l of lines) run('INSERT INTO purchase_items(purchase_id,product_id,qty,cost) VALUES(?,?,?,?)', id, l.id, l.q, l.cost);
    if (paid) run("INSERT INTO supplier_payments(supplier_id,user_id,amount,method,at) VALUES(?,1,?,'Transferencia',?)", s, Math.round(total * paid), at);
  }
  run("UPDATE settings SET value='1' WHERE key='shop'");
  run("UPDATE clients SET token='demo-'||id");
  run("UPDATE orders SET source='cliente' WHERE id IN (SELECT MAX(id) FROM orders WHERE client_id IN (1,4) GROUP BY client_id)");
}
