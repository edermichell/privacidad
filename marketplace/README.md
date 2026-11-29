# Remate Live

Marketplace de **ventas en vivo** para coleccionables (TCG, deportes, Funko, videojuegos…): transmisiones con video, subastas en tiempo real, sorteos, tienda de compra directa, carrito con envío combinado, gestión de pedidos y ganancias para vendedores con **comisión baja (5 % por defecto, configurable)**.

App web móvil (PWA instalable desde el navegador) + servidor Node.js. Solo depende de `ws`; la base de datos es SQLite integrada en Node.

## Arranque rápido

```bash
cd marketplace
npm install
npm run seed      # datos de demo (opcional)
npm start         # http://localhost:3000
```

Cuentas de demo (contraseña `demo1234`): comprador `demo`, vendedor `cartas_del_norte`. Requiere Node ≥ 22.13.

| Variable | Default | Uso |
|---|---|---|
| `PORT` | `3000` | Puerto HTTP |
| `COMMISSION_RATE` | `0.05` | Comisión de la plataforma (0.05 = 5 %) |
| `DATA_DIR` | `./data` | Base de datos e imágenes subidas |
| `SECURE_COOKIES` | — | `1` en producción con HTTPS |

`npm test` ejecuta las pruebas (lógica de negocio + API HTTP).

## Funciones

**Compradores**
- Feed **En vivo** con pestañas Siguiendo / Próximamente / categorías, contador de espectadores y sorteo activo en cada tarjeta.
- Sala en vivo: video del vendedor, chat, **pujas con un toque** o monto personalizado, aviso “te superaron”, compra directa desde la tienda del show, participación en sorteos.
- **Pedidos**: por pagar → pagado → enviado (paquetería + guía) → entregado; cancelar antes de pagar; confirmar recepción; reseñas de 1–5 ★.
- **Envío combinado**: se cobra un solo envío por vendedor y transmisión, aunque ganes varias subastas.
- Envío a domicilio o entrega en persona (si el vendedor la ofrece).
- Búsqueda, categorías, perfiles de tienda, seguir, recordatorios de shows, notificaciones y mensajes directos en tiempo real.

**Vendedores (Mi tienda)**
- Tablero: ventas por preparar, listados disponibles, saldo disponible, eventos próximos, historial de transmisiones con ingresos.
- **Programa un evento** (portada, fecha, envío, punto de entrega) o **Transmitir ahora**. Se avisa a seguidores.
- En vivo: cámara del teléfono, **subastas** desde inventario o “subasta rápida”, duración 15–90 s, **anti-francotirador** (una puja en los últimos 5 s extiende el reloj) o **muerte súbita**, cerrar antes de tiempo, **sorteos** con elección aleatoria del ganador.
- Publicaciones con foto, condición, precio “comprar ahora”, puja inicial y cantidad; se muestra lo que recibes después de comisión.
- **Mis ventas** agrupadas por paquete (mismo comprador + mismo show) con dirección, marcar enviado con guía, entregas en persona y reembolsos (el inventario se repone).
- **Ganancias**: ventas brutas, comisión pagada, saldo por liberar y disponible, retiros a CLABE. El saldo se libera al confirmar la entrega o 7 días después del envío.

## Arquitectura

```
server.js            HTTP: API REST, archivos estáticos, subida de imágenes, WebSocket /ws
src/market.js        Lógica de negocio (subastas, pedidos, comisiones, ganancias…)
src/realtime.js      Salas por transmisión, avisos por usuario, señalización WebRTC
src/db.js            Esquema SQLite (node:sqlite) y transacciones
src/money.js         Centavos, incrementos de puja, comisión
public/              Cliente móvil (HTML/CSS/JS sin framework) + manifest PWA
scripts/seed.js      Datos e ilustraciones de demostración
```

- Montos en **centavos** (enteros). La comisión se calcula sobre el precio del artículo, no sobre el envío.
- Las subastas se cierran en el servidor con temporizadores que se reanudan si el proceso reinicia.
- Seguridad: contraseñas con scrypt, cookie de sesión `HttpOnly` + `SameSite=Lax`, la API exige `Content-Type: application/json` (bloquea CSRF por formularios), imágenes validadas por tipo y tamaño (4 MB), rutas estáticas confinadas a `public/`.

## Antes de producción

Esto es una base funcional completa; para operar con dinero y audiencias reales faltan piezas que dependen de contratos con terceros:

1. **Pagos reales.** `payOrders` en `src/market.js` hoy aprueba un pago simulado (`SIM-…`). Conéctalo a Stripe, Mercado Pago o Conekta (cobro con tarjeta guardada al ganar, webhooks de confirmación) y a su API de dispersión para los retiros.
2. **Video a escala.** El video usa WebRTC directo del vendedor a cada espectador: funciona bien para decenas de personas. Para cientos o miles usa un SFU/servicio (LiveKit, Mux, Amazon IVS, Cloudflare Stream) y un servidor TURN para redes restrictivas.
3. **HTTPS** obligatorio para la cámara fuera de `localhost` (usa un proxy como Caddy o Nginx y `SECURE_COOKIES=1`).
4. Guías de paquetería automáticas (Skydropx, Envía.com), verificación de identidad de vendedores, moderación del chat, términos y aviso de privacidad, y respaldos de la base de datos.
