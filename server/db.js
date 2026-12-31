import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const file = process.env.DB_FILE || 'data/app.db';
if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
export const db = new DatabaseSync(file);

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS roles(id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, permissions TEXT NOT NULL,
  own_only INTEGER NOT NULL DEFAULT 0, system INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, username TEXT UNIQUE NOT NULL COLLATE NOCASE,
  pass_hash TEXT NOT NULL, role_id INTEGER NOT NULL REFERENCES roles(id), active INTEGER NOT NULL DEFAULT 1,
  must_change INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS price_lists(id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, percent REAL NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY, name TEXT NOT NULL, sku TEXT, category TEXT NOT NULL DEFAULT '',
  unit TEXT NOT NULL DEFAULT 'unidad', cost INTEGER NOT NULL DEFAULT 0, price INTEGER NOT NULL DEFAULT 0,
  stock INTEGER NOT NULL DEFAULT 0, min_stock INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS clients(id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT DEFAULT '', address TEXT DEFAULT '',
  zone TEXT DEFAULT '', price_list_id INTEGER REFERENCES price_lists(id), credit_limit INTEGER NOT NULL DEFAULT 0,
  approved INTEGER NOT NULL DEFAULT 1, seller_id INTEGER REFERENCES users(id), active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id),
  seller_id INTEGER NOT NULL REFERENCES users(id), deliverer_id INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL, created_at TEXT NOT NULL, delivery_date TEXT NOT NULL, total INTEGER NOT NULL,
  delivered_at TEXT, note TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS order_items(id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id),
  product_id INTEGER NOT NULL REFERENCES products(id), qty INTEGER NOT NULL, price INTEGER NOT NULL, cost INTEGER NOT NULL,
  delivered_qty INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS stock_moves(id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id),
  qty INTEGER NOT NULL, reason TEXT NOT NULL, user_id INTEGER NOT NULL, order_id INTEGER, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settlements(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  expected INTEGER NOT NULL, received INTEGER NOT NULL, by_id INTEGER NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS payments(id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id),
  order_id INTEGER, user_id INTEGER NOT NULL REFERENCES users(id), amount INTEGER NOT NULL, method TEXT NOT NULL,
  at TEXT NOT NULL, voided_by INTEGER, void_reason TEXT, settlement_id INTEGER);
CREATE TABLE IF NOT EXISTS activity(id INTEGER PRIMARY KEY, user_id INTEGER, action TEXT NOT NULL, at TEXT NOT NULL);
`);

// Columnas agregadas después de la primera versión.
const addColumn = (table, name, type) => {
  if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
};
addColumn('clients', 'lat', 'REAL');
addColumn('clients', 'lng', 'REAL');
addColumn('users', 'goal', 'INTEGER NOT NULL DEFAULT 0');
addColumn('users', 'commission', 'REAL NOT NULL DEFAULT 0');
addColumn('orders', 'discount', 'REAL NOT NULL DEFAULT 0');
addColumn('orders', 'comment', "TEXT NOT NULL DEFAULT ''");
db.exec('CREATE TABLE IF NOT EXISTS price_updates(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), at TEXT NOT NULL, label TEXT NOT NULL, items TEXT NOT NULL, undone_at TEXT)');
db.exec(`CREATE TABLE IF NOT EXISTS suppliers(id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL COLLATE NOCASE, phone TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS purchases(id INTEGER PRIMARY KEY, supplier_id INTEGER NOT NULL REFERENCES suppliers(id), user_id INTEGER NOT NULL REFERENCES users(id),
  date TEXT NOT NULL, number TEXT NOT NULL DEFAULT '', total INTEGER NOT NULL, at TEXT NOT NULL, voided_at TEXT);
CREATE TABLE IF NOT EXISTS purchase_items(id INTEGER PRIMARY KEY, purchase_id INTEGER NOT NULL REFERENCES purchases(id), product_id INTEGER NOT NULL REFERENCES products(id), qty INTEGER NOT NULL, cost INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS supplier_payments(id INTEGER PRIMARY KEY, supplier_id INTEGER NOT NULL REFERENCES suppliers(id), user_id INTEGER NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL, method TEXT NOT NULL, at TEXT NOT NULL, voided_at TEXT);`);
addColumn('orders', 'source', "TEXT NOT NULL DEFAULT 'vendedor'");
addColumn('clients', 'token', 'TEXT');
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS client_token ON clients(token)');
for (const [t, c] of [['order_items', 'order_id'], ['order_items', 'product_id'], ['orders', 'client_id'], ['orders', 'status'], ['payments', 'client_id']]) db.exec(`CREATE INDEX IF NOT EXISTS ${t}_${c} ON ${t}(${c})`);
addColumn('products', 'supplier_id', 'INTEGER REFERENCES suppliers(id)');
db.exec('CREATE TABLE IF NOT EXISTS visits(id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id), user_id INTEGER NOT NULL REFERENCES users(id), reason TEXT NOT NULL, at TEXT NOT NULL)');

export const all = (sql, ...p) => db.prepare(sql).all(...p);
export const get = (sql, ...p) => db.prepare(sql).get(...p);
export const run = (sql, ...p) => db.prepare(sql).run(...p);
export function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}
export const now = () => new Date().toISOString();
export const TZ = process.env.APP_TZ || 'America/Argentina/Buenos_Aires';
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: TZ });
export const localDay = (d = new Date()) => dayFormat.format(d);

export const MODULES = ['pedidos', 'clientes', 'productos', 'stock', 'caja', 'estadisticas', 'usuarios', 'configuracion', 'costos', 'compras'];
const perms = (o) => JSON.stringify(Object.fromEntries(MODULES.map((m) => [m, o[m] ?? 0])));
if (!get('SELECT 1 FROM roles')) {
  const add = (n, p, own = 0) => run('INSERT INTO roles(name,permissions,own_only,system) VALUES(?,?,?,1)', n, perms(p), own);
  add('Administrador', Object.fromEntries(MODULES.map((m) => [m, 2])));
  add('Vendedor', { pedidos: 2, clientes: 2, productos: 1, caja: 1 }, 1);
  add('Depósito', { pedidos: 2, productos: 1, stock: 2 });
  add('Cobranzas', { pedidos: 1, clientes: 1, caja: 2 });
  run('INSERT INTO price_lists(name,percent) VALUES(?,0)', 'General');
}
// Los módulos nuevos quedan habilitados para el administrador.
run('UPDATE roles SET permissions=? WHERE id=1', perms(Object.fromEntries(MODULES.map((m) => [m, 2]))));
const defaults = { business: 'Distribuidora', require_approval: '1', allow_no_stock: '0', new_client_approval: '1',
  payment_methods: 'Efectivo,Transferencia,Cheque', depot: '', max_discount: '10', shop: '0' };
for (const [k, v] of Object.entries(defaults)) run('INSERT OR IGNORE INTO settings VALUES(?,?)', k, v);
export const settings = () => Object.fromEntries(all('SELECT * FROM settings').map((r) => [r.key, r.value]));
