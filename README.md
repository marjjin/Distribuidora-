# Sistema para distribuidoras

Panel de administración y de vendedor: precios, compras y proveedores, pedidos por link del cliente, pedidos, clientes, productos, stock, caja, estadísticas, usuarios y roles.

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

El despliegue en Vercel (`api/index.js`) es solo una demostración: usa una base en memoria con datos inventados, se entra con las cuentas de prueba que muestra la pantalla de ingreso (`admin` y `vendedor`) y los cambios se pierden. No cargues datos reales. Para producción falta pasar la base a Supabase.

## Mapa y rutas

El mapa usa los mosaicos públicos de OpenStreetMap, pensados para poco uso. La demo consulta además el servidor público de OSRM, que no sirve para producción: ahí hay que definir `ROUTER_URL` con uno propio o contratado, que recibe las coordenadas de las paradas.

El vendedor puede activar su ubicación en Ruta: se usa como punto de salida, se envía al servicio de rutas configurado y no se guarda.

**Arrancar recorrido** (en Ruta) abre la navegación paso a paso con voz. Usa el mapa vectorial de OpenFreeMap, gratuito y sin garantía de servicio; si no responde, pasa a las imágenes de OpenStreetMap. Necesita HTTPS, permiso de ubicación y la pantalla abierta: el navegador deja de informar la posición si se cambia de app. Las indicaciones giro por giro requieren `ROUTER_URL`; sin él muestra la dirección en línea recta. En la demo se puede simular el viaje.

## Pedidos por link

Se activa en Configuración. Cada cliente aprobado tiene un link secreto (`/#tienda/...`) que se crea desde su ficha: muestra el catálogo con sus precios y permite enviar pedidos, que siempre entran como pendientes. Quien tenga el link puede pedir a nombre de ese cliente; se puede cambiar o desactivar en cualquier momento. En la demo los links son fijos (`demo-1`, `demo-2`...).

## Publicarlo

| Variable | Para qué |
|---|---|
| `NODE_ENV=production` | Cookie segura (requiere HTTPS) |
| `SETUP_CODE` | Obligatoria en producción: código para crear el primer administrador |
| `TRUST_PROXY=1` | Si hay un proxy delante (Railway, Render, Nginx) |
| `DB_FILE` | Ruta de la base SQLite. Tiene que estar en un disco persistente |
| `ROUTER_URL` | Opcional: servidor OSRM para calcular rutas por calles. Sin él, las distancias son aproximadas |
| `PORT` | Puerto, por defecto 3000 |

Hacé copias de seguridad de la base. SQLite no sirve en hostings sin disco persistente, como Vercel.

## Todavía no incluye

- Tránsito en vivo y horarios de los clientes en la ruta de reparto
- Trabajo sin conexión
- Stock por vehículo (autoventa)
- Reprogramar automáticamente lo que quedó sin entregar (hoy vuelve al stock)
- Facturación ARCA
- Varias empresas en una misma instalación (hoy es una instalación por distribuidora)
