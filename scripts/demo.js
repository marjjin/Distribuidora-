// Carga datos de ejemplo en una base vacía. Uso: DEMO_PASSWORD=... npm run demo
import { db, get, run, now, localDay } from '../server/db.js';
import { checkPassword } from '../server/auth.js';

if (get('SELECT 1 FROM users')) { console.error('La base ya tiene datos: no se carga la demo.'); process.exit(1); }
const hash = checkPassword(process.env.DEMO_PASSWORD);
run("UPDATE settings SET value='Distribuidora del Centro' WHERE key='business'");
for (const [n, u, r] of [['Administración', 'admin', 1], ['Lucía Ferreyra', 'lucia', 2], ['Diego Sosa', 'diego', 2]])
  run('INSERT INTO users(name,username,pass_hash,role_id,must_change) VALUES(?,?,?,?,0)', n, u, hash, r);
const products = [['Yerba 1 kg x10', 'Almacén', 'caja', 28000, 36500, 42, 10], ['Aceite girasol 900 ml x12', 'Almacén', 'caja', 19500, 24800, 8, 12],
  ['Gaseosa cola 2,25 l x8', 'Bebidas', 'pack', 9800, 13200, 60, 20], ['Agua mineral 1,5 l x6', 'Bebidas', 'pack', 3100, 4600, 75, 20],
  ['Galletitas surtidas x24', 'Almacén', 'caja', 15200, 19900, 25, 6], ['Lavandina 1 l x12', 'Limpieza', 'caja', 7400, 10500, 30, 5]];
for (const [n, c, u, cost, price, st, min] of products)
  run('INSERT INTO products(name,category,unit,cost,price,stock,min_stock) VALUES(?,?,?,?,?,?,?)', n, c, u, cost * 100, price * 100, st, min);
const clients = [['Kiosco La Esquina', 'Centro', 'San Martín 450', 2], ['Autoservicio Don Raúl', 'Norte', 'Belgrano 1220', 3],
  ['Almacén Las Lilas', 'Sur', 'Mitre 87', 2], ['Despensa El Sol', 'Centro', 'Urquiza 310', 3]];
for (const [n, z, a, s] of clients) run('INSERT INTO clients(name,zone,address,price_list_id,seller_id) VALUES(?,?,?,1,?)', n, z, a, s);
const ago = (d) => new Date(Date.now() - d * 864e5);
const orders = [[1, 2, 'entregado', 12, [[1, 4], [3, 10]]], [2, 3, 'entregado', 8, [[1, 6], [5, 3]]], [3, 2, 'entregado', 3, [[4, 15], [6, 4]]],
  [4, 3, 'entregado', 0, [[3, 12], [2, 2]]], [1, 2, 'en_reparto', 1, [[2, 3]]], [2, 3, 'preparado', 0, [[4, 8]]],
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
db.close();
console.log('Demo cargada. Usuarios: admin, lucia, diego (contraseña: la de DEMO_PASSWORD).');
