# Sistema para distribuidoras

Panel de administración: pedidos, clientes, productos, stock, caja, estadísticas, usuarios y roles.

## Cómo probarlo

Requiere Node.js 22.13 o superior.

```bash
npm install
npm run build
npm start        # http://localhost:3000
```

La primera vez, el sistema pide crear la cuenta de administrador.

Para probar con datos de ejemplo, en una base vacía y antes de iniciar:

```bash
DEMO_PASSWORD='elegí-una-clave' npm run demo
```

Desarrollo: `npm run dev` (abre en http://localhost:5173). Pruebas: `npm test`.

## Demo en Vercel

El despliegue en Vercel (`api/index.js`) es solo una demostración: usa una base en memoria con datos inventados, se entra sin contraseña como administrador o como vendedor y los cambios se pierden. No cargues datos reales. Para producción falta pasar la base a Supabase.

## Publicarlo

| Variable | Para qué |
|---|---|
| `NODE_ENV=production` | Cookie segura (requiere HTTPS) |
| `SETUP_CODE` | Obligatoria en producción: código para crear el primer administrador |
| `TRUST_PROXY=1` | Si hay un proxy delante (Railway, Render, Nginx) |
| `DB_FILE` | Ruta de la base SQLite. Tiene que estar en un disco persistente |
| `PORT` | Puerto, por defecto 3000 |

Hacé copias de seguridad de la base. SQLite no sirve en hostings sin disco persistente, como Vercel.

## Todavía no incluye

- Recorrido de reparto optimizado en un mapa propio (hoy abre cada dirección en Google Maps)
- Trabajo sin conexión
- Stock por vehículo (autoventa)
- Reprogramar automáticamente lo que quedó sin entregar (hoy vuelve al stock)
- Facturación ARCA
- Varias empresas en una misma instalación (hoy es una instalación por distribuidora)
