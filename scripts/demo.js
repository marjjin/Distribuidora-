// Carga datos de ejemplo en una base vacía. Uso: DEMO_PASSWORD=... npm run demo
import { db, get } from '../server/db.js';
import { seed } from '../server/seed.js';

if (get('SELECT 1 FROM users')) { console.error('La base ya tiene datos: no se carga la demo.'); process.exit(1); }
seed(process.env.DEMO_PASSWORD);
db.close();
console.log('Demo cargada. Usuarios: admin, lucia, diego (contraseña: la de DEMO_PASSWORD).');
