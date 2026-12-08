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

Cuentas de demo (contraseña `coleccion-2026`): comprador `demo`, vendedor `cartas_del_norte`, administrador `moderador`. Requiere Node ≥ 22.13.

Sin `STRIPE_SECRET_KEY` la app usa **pagos simulados** (solo desarrollo; en producción el servidor se niega a arrancar así).

| Variable | Default | Uso |
|---|---|---|
| `PUBLIC_URL` | — | URL pública (https en producción). Stripe la usa para regresar al usuario |
| `STRIPE_SECRET_KEY` | — | Clave secreta `sk_…` (o restringida `rk_…`). Activa Stripe |
| `STRIPE_PUBLISHABLE_KEY` | — | Clave publicable `pk_…` para el formulario de pago |
| `STRIPE_WEBHOOK_SECRET` | — | `whsec_…` del endpoint de la plataforma |
| `STRIPE_CONNECT_WEBHOOK_SECRET` | — | `whsec_…` del endpoint de Connect |
| `STRIPE_COUNTRY` | `MX` | País de las cuentas de los vendedores |
| `REQUIRE_SELLER_PAYOUTS` | `1` con Stripe | Exige alta en Stripe antes de transmitir o vender |
| `COMMISSION_RATE` | `0.05` | Comisión de la plataforma (0.05 = 5 %) |
| `TRUST_PROXY` | — | `1` si estás detrás de tu propio proxy (para la IP real) |
| `PORT`, `DATA_DIR` | `3000`, `./data` | Puerto y carpeta de datos |

Copia `.env.example` a `.env` (no se sube al repo). `npm test` ejecuta las 22 pruebas.

## Pagos con Stripe

**Modelo:** Stripe Connect con *cargos y transferencias separados*.

1. El comprador paga con el **formulario integrado de Stripe Checkout** (`ui_mode: "form"`), sin salir de la app: tarjeta, Link y OXXO. Los datos de pago viajan en un iframe de Stripe; la app nunca los ve. Ver [STRIPE_INTEGRATION_TODO.md](STRIPE_INTEGRATION_TODO.md).
2. El dinero queda en la cuenta de la plataforma mientras el pedido viaja (protección al comprador).
3. Al confirmarse la entrega (o 7 días después del envío) se **transfiere al vendedor** su neto (precio − comisión + envío) con `source_transaction`, así no hace falta saldo previo.
4. Stripe **deposita** a la cuenta bancaria del vendedor según su calendario. El vendedor ve todo en su panel Express.

Además: un solo cargo puede incluir pedidos de varios vendedores; **reembolsos** reales al cancelar un pedido pagado; los pagos con **OXXO** quedan “en proceso” hasta que Stripe los confirma; las **disputas** retienen el depósito de esos pedidos; un cobro con monto que no coincide se manda a **revisión manual** en vez de entregar pedidos; todo con *idempotency keys* para que un reintento nunca cobre ni transfiera dos veces.

### Configuración (una vez)

1. En el panel de Stripe:
   - **Connect** → activa la plataforma con cuentas **Express** (Stripe pide un perfil de plataforma).
   - **Desarrolladores → Claves de API** → crea una **clave restringida** con escritura en Checkout Sessions, PaymentIntents, Refunds, Transfers, Accounts, Account Links y Webhook Endpoints.
   - **Configuración → Detalles de la empresa** → que la descripción del negocio mencione el marketplace (ver abajo si compartes la cuenta con otro negocio).
2. En tu servidor, con `.env` lleno (`STRIPE_SECRET_KEY`, `PUBLIC_URL` con https):
   ```bash
   npm run stripe:setup
   ```
   Revisa la cuenta, comprueba Connect, crea los **dos webhooks** (plataforma y Connect) sin duplicarlos y guarda sus secretos en `.env`. Reinicia el servidor.

### Si la cuenta de Stripe se comparte con otro negocio

Remate Live puede usar la misma cuenta que otra app (por ejemplo, una suscripción SaaS). Para no mezclarlas:
- El formulario de pago vive dentro de Remate Live, así que el comprador ve la marca de la app; el estado de cuenta dice `<PREFIJO>* REMATE`.
- Cada objeto que crea Remate Live en Stripe lleva `metadata.app = "remate_live"`: sesiones de pago, PaymentIntents, transferencias, reembolsos y cuentas de vendedores.
- Los webhooks de la **otra app** también recibirán `checkout.session.completed` y las disputas de Remate Live: su código debe **ignorar los eventos con `metadata.app = "remate_live"`**. `npm run stripe:setup` te avisa qué endpoints están en esa situación. Remate Live, por su parte, ignora cualquier sesión que no haya creado.
- Actualiza la descripción del negocio en Stripe para que incluya ambas actividades. Si Stripe detecta que vendes algo no declarado, puede retener fondos de **toda** la cuenta.

**Probar en local:** usa claves `sk_test_…`, la [Stripe CLI](https://docs.stripe.com/stripe-cli) (`stripe listen --forward-to localhost:3000/api/stripe/webhook --forward-connect-to localhost:3000/api/stripe/webhook`) y la tarjeta `4242 4242 4242 4242`. Si el webhook no llega, la app igualmente confirma el pago consultando a Stripe cuando el comprador regresa de Checkout.

## Seguridad

- **Cuentas:** contraseñas con scrypt; se rechazan contraseñas comunes o que contienen el usuario; **bloqueo progresivo** tras 5 intentos fallidos (15 min, 30, 60… hasta 24 h) que **solo frena a equipos desconocidos**: el dueño sigue entrando desde las IPs donde ya inició sesión, así nadie puede dejarlo fuera a propósito; los códigos 2FA fallidos también cuentan; respuesta en tiempo constante para no revelar qué usuarios existen; cambio de contraseña cierra las demás sesiones; lista de sesiones activas.
- **Verificación en dos pasos (TOTP):** compatible con Google/Microsoft Authenticator y Authy, con 8 códigos de respaldo de un solo uso y protección contra repetición. Se exige al iniciar sesión y para transferir saldo, abrir el panel de Stripe, cambiar la contraseña, desactivarla o eliminar la cuenta.
- **Llaves de acceso (passkeys):** entrar con la **huella, Face ID o el PIN** del celular o la computadora, sin contraseña (botón *Entrar con huella o Face ID*). Tras entrar con contraseña se ofrece activarla una vez por dispositivo; se gestionan en **Cuenta → Seguridad → Llaves de acceso**. Verificación WebAuthn propia (ES256, EdDSA, RS256) con reto de un solo uso, verificación del usuario obligatoria, origen y dominio exactos y contador anti-clonación. Agregar una llave **pide la contraseña** (una cookie robada no basta) y se avisa por notificación. Las llaves quedan ligadas al dominio de `PUBLIC_URL`: si cambia el dominio, se entra con contraseña y se crea una llave nueva.
- **Sesiones y actividad:** en **Cuenta → Seguridad** se ve cada sesión con su dispositivo ("Chrome en Android", "Safari en iPhone"…) y se puede **cerrar una en concreto** sin tocar las demás; **Actividad de seguridad** muestra las últimas entradas, intentos fallidos, bloqueos y cambios (contraseña, 2FA, cuenta de depósito) para detectar accesos raros.
- **Cerrar sesión limpia el aparato:** se quitan del celular las notificaciones push de esa cuenta y lo personal guardado en él (búsquedas recientes, vistos), así quien lo use después no ve nada tuyo. Cada suscripción push queda ligada a su sesión: al cerrarla, revocarla, vencer o usar "Cerrar las demás sesiones", ese aparato deja de recibir avisos.
- **Tiendas suspendidas fuera del catálogo:** sus publicaciones y shows desaparecen de la tienda, búsqueda, sugerencias y "vistos recientemente", y no aceptan compras ni ofertas.
- **Aviso de acceso nuevo:** notificación cuando alguien inicia sesión desde una IP que la cuenta no había usado, con atajo para cerrar todas las sesiones.
- **Privacidad (LFPDPPP):** "Descargar mis datos" (JSON) y "Eliminar mi cuenta" (anonimiza y conserva los pedidos por obligaciones fiscales). Páginas de Términos y Aviso de privacidad en `#/legal/…` — **revísalas con un abogado** antes de depender de ellas.
- **Respaldos:** copia diaria de la base (`DATA_DIR/backups`, 14 días) y copia completa antes de cada actualización en Windows.
- **Sesiones:** cookie `HttpOnly`, `SameSite=Lax`, `Secure` y prefijo `__Host-` con HTTPS; en la base solo se guarda el **hash SHA-256** del token; expiran a los 30 días o tras **14 días sin usarse** (las vencidas se borran cada 15 min).
- **CSRF / secuestro de WebSocket:** las peticiones que modifican datos exigen JSON **y** que el `Origin` sea el propio sitio; el WebSocket rechaza conexiones de otros orígenes.
- **Cabeceras:** Content-Security-Policy estricta (sin scripts externos ni en línea), `X-Frame-Options: DENY`, HSTS, `Permissions-Policy`, `nosniff`, COOP/CORP.
- **Límites de tasa** por IP y por usuario (login, pagos, pujas, subidas, mensajes, acciones sensibles) con `Retry-After`.
- **Imágenes:** se verifica el tipo real por *magic bytes* (no el declarado), máximo 4 MB, nombre aleatorio, y se **elimina el EXIF de los JPEG** (incluida la ubicación GPS de la casa del vendedor).
- **Pagos:** firma de webhooks verificada, eventos idempotentes, verificación de monto y moneda, redirección solo a dominios de Stripe. **Antifraude:** si Stripe Radar marca un cargo con riesgo elevado, sus pedidos se retienen (no se deposita al vendedor) hasta que un administrador los revise. **Cuentas nuevas** sin compras pagadas pueden comprometer como máximo $5,000 MXN entre pujas y pedidos sin pagar (evita pujas "trol").
- **Compradores morosos:** pedidos sin pagar a las 48 h bloquean nuevas pujas/compras; a las 72 h se cancelan, se repone el inventario y se suma una falta; con 3 faltas la cuenta no puede comprar.
- **Moderación:** el vendedor puede bloquear usuarios de sus shows (chat, pujas, compras, sorteos); cualquiera puede reportar usuarios y transmisiones; los administradores revisan reportes y suspenden cuentas (se cierran sus sesiones y sus shows en vivo).
- **Modo lento del chat** (botón 🐢 en las herramientas del live): 5 s, 10 s, 30 s o 1 min entre mensajes de cada espectador; el vendedor y el personal escriben sin límite.
- **Bitácora de auditoría** de inicios de sesión, intentos fallidos, cambios de contraseña, reembolsos, transferencias, disputas y acciones de administración.
- **Canal en vivo (WebSocket):** máximo 20 conexiones por IP, corte automático a quien envía más de 25 mensajes por segundo y limpieza de conexiones muertas.
- **Centro de seguridad** (Administración → Seguridad): cuentas bloqueadas con botón para desbloquear, IPs con más intentos fallidos, pagos riesgosos, administradores sin 2FA y cambios sensibles recientes (cuenta de depósito, contraseña, 2FA).
- **Configuración segura:** en producción el servidor no arranca sin HTTPS, sin Stripe o sin el secreto del webhook.
- **Verificación en dos pasos para dinero y administración**: si la cuenta tiene 2FA, reembolsar, liberar pagos, cambiar roles, suspender cuentas y enviar avisos piden el código.
- **Rendimiento**: la interfaz se envía comprimida (brotli/gzip; `app.js` pasa de ~270 KB a ~60 KB), con ETag (respuesta 304 si no cambió) y versión en la URL para que el celular la guarde un año y solo la vuelva a bajar al actualizar.
- **Pruebas de intrusión:** `npm run pentest` levanta una copia temporal de la app y ejecuta 39 ataques (fuerza bruta, bloqueo malicioso, 2FA, CSRF, IDOR, inyección SQL, archivos maliciosos, carreras de compra, manipulación de montos, inundación de WebSocket…). Nunca toca tu servidor real ni tu base de datos.

Los administradores se nombran desde el servidor (nunca desde la app): `npm run admin -- <usuario>`.

## Funciones

**Compradores**
- Feed **En vivo** con pestañas Siguiendo / Próximamente / categorías, contador de espectadores y sorteo activo en cada tarjeta.
- Sala en vivo: video del vendedor, chat, **pujas con un toque** o monto personalizado, aviso “te superaron”, compra directa desde la tienda del show, participación en sorteos.
- **Pedidos**: por pagar → pagado → enviado (paquetería + guía) → entregado; cancelar antes de pagar; confirmar recepción; reseñas de 1–5 ★.
- **Búsqueda mejorada**: encuentra sin importar acentos ni mayúsculas ("pokemon" encuentra "Pokémon"), por palabras en cualquier orden, y trata `%` o `_` como texto. Mientras escribes aparecen **sugerencias** (categorías, tiendas y artículos, con lo escrito resaltado; se navega con flechas) y, al tocar el buscador vacío, tus **búsquedas recientes** (solo en tu dispositivo). En los resultados: **ordenar** por relevancia, menor o mayor precio y más nuevos, filtrar por **condición** y **precio máximo** con un deslizador. Las cuentas suspendidas o borradas ya no aparecen.
- **Notificaciones agrupadas** por Hoy / Ayer / Esta semana / Antes, con ícono por tipo y filtros (Pedidos, Lives y pujas, Cuenta).
- **Mis pujas** (Pedidos → 🔨 Mis pujas o Cuenta): subastas abiertas con "Vas ganando" / "Te superaron", cuenta regresiva y botón para volver a pujar; ganadas (con enlace al pedido y aviso si falta pagar) y no ganadas de los últimos 30 días. Solo tú ves tus pujas y tu máximo automático.
- **Vistos recientemente** (Explorar): los últimos artículos que abriste en este dispositivo, con botón para borrar la lista (se guarda solo en el navegador).
- **📅 A mi calendario**: en un show programado, además de "Recordarme", descarga el evento (.ics) para Google Calendar, iPhone u Outlook, con aviso 15 min antes.
- **Envío combinado**: se cobra un solo envío por vendedor y transmisión, aunque ganes varias subastas.
- **Tarjeta para pujar** (con Stripe): para pujar hay que guardar una tarjeta y una dirección. La tarjeta la guarda Stripe (SetupIntent, nunca pasa por el servidor) y **solo se cobra si ganas**: al cerrar la subasta se cobra automáticamente el precio más el envío. Elimina las pujas falsas. También permite **pagar con un toque** en compras directas.
- **Cobro rechazado**: el comprador recibe el motivo en español (fondos insuficientes, tarjeta vencida, 3-D Secure…) y puede actualizar su tarjeta (se reintenta solo) o pagar con otro método. El vendedor puede **reintentar el cobro** (máx. 5 intentos, 1 por minuto) o dar una **segunda oportunidad**: elige a otro postor de la subasta y se le cobra automáticamente su puja más alta; el pedido original se cancela y cuenta como falta.
- **Puja automática** (como eBay): pones tu máximo y el sistema puja por ti con el mínimo necesario cada vez que alguien te supera, sin pasar de él. Entre dos automáticas gana el máximo más alto pagando un incremento sobre el otro; en empate, quien la puso primero. Aviso cuando tu máximo es superado. Nadie ve tu máximo.
- **Subastas por tiempo** (sin transmitir): el vendedor pone un artículo en subasta de 1 hora a 7 días desde su página ("⏳ Subastar por tiempo"). Termina sola, se cobra al ganador igual que en un show y, si alguien puja en los últimos 2 minutos, se alarga 2 minutos. Aparecen en Explorar ("Terminan pronto"), en la categoría y en el perfil del vendedor, con cuenta regresiva y pujas en tiempo real. Se avisa a quien tenía el artículo en favoritos y a quien lo superan. Opcional: **precio de reserva** (oculto; solo se muestra si ya se alcanzó, y la puja automática sube hasta él) y **Cómpralo ya** (cierra la subasta al instante mientras no haya pujas).
- **Contraseñas filtradas**: al registrarse o cambiar la contraseña se rechazan las que aparecen en filtraciones públicas (Have I Been Pwned, con k-anonimato: solo viajan 5 caracteres del hash). Si el servicio no responde, no bloquea. `BREACH_CHECK=0` lo apaga.
- **Captcha anti-bots propio** ("No soy un robot"): prueba de trabajo resuelta en el navegador (≈1 s), firmada, de un solo uso y con caducidad; sin servicios externos, claves ni rastreo. Obligatorio al crear cuenta y al iniciar sesión después de un intento fallido (o si una IP ya falló con varios usuarios). Campo trampa invisible para bots. `CAPTCHA=0` lo apaga.
- **3 intentos fallidos**: al tercer fallo se bloquea 15 min ese usuario desde esa IP (el tiempo se duplica si insiste) y la cuenta queda bloqueada para equipos desconocidos; el dueño sigue entrando desde sus dispositivos de siempre y recibe un aviso. Los mensajes dicen cuántos intentos quedan, igual exista o no la cuenta.
- **Diseño**: pantalla de entrada ilustrada y animada, arte por categoría para artículos sin foto, estados vacíos ilustrados, onda al tocar botones, brillo en el botón principal y aparición suave de tarjetas.
- **Carga instantánea**: el service worker sirve los archivos versionados desde la copia local y borra las versiones viejas.
- **Guía de bienvenida** de 3 pasos para quien entra por primera vez.
- **Antifraude en chat y mensajes**: se ocultan teléfonos, correos, enlaces y cuentas (CLABE/tarjetas) para que nadie saque la venta de la plataforma y el comprador no pierda la compra protegida. En mensajes directos se permiten una vez que hay una compra pagada entre ambos (para coordinar la entrega). Límite de 20 mensajes por minuto.
- **Rendimiento**: respuestas JSON grandes comprimidas con gzip e índices nuevos para reportes, ventas y subastas. Cada foto se sube con una **miniatura de 480 px** que usan tarjetas, listas y avatares (≈10 veces menos datos en el inicio; las fotos antiguas sin miniatura se sirven completas). Al abrir la app, configuración, sesión y transmisiones en vivo se piden en paralelo (en un celular lento el inicio está listo en ~1.4 s en vez de ~1.8 s).
- **Acciones en lote** (Mi tienda → Listados → ☑︎): toca varias publicaciones (o "todas") y archívalas, restáuralas o cambia su precio en % con vista previa; se redondea al peso y, si baja, se avisa a quien las tiene en favoritos. Lo que está en subasta no se toca. Las archivadas ahora se pueden **restaurar** (↩︎).
- **Estado de cuenta para Excel**: además de imprimir/PDF, se descarga en CSV (con acentos correctos y protegido contra fórmulas).
- **Accesibilidad**: auditoría automática (axe-core) sin hallazgos en tema oscuro y claro: contraste AA del rojo "en vivo" y de las insignias en tema claro, un encabezado principal en cada pantalla y el título de la pestaña cambia según la pantalla ("Listados · Remate Live").
- **Pintura más ligera (celulares de gama baja)**: las animaciones que se repiten (brillos, bordes en vivo, esqueletos de carga) ahora solo usan transform/opacidad/filtro, que resuelve la GPU, y el fondo con luces es una capa fija propia. En reposo el navegador pasó de ~930 ms de rasterizado cada 3 s a ~26 ms, y al hacer scroll la pintura bajó de ~720 ms a ~135 ms (CPU 4× más lenta). Las listas largas no dibujan lo que está fuera de pantalla.
- **Pedidos y ventas por páginas**: Mis pedidos y Mis ventas traen 30 a la vez y cargan más solos al llegar al final (con botón "Cargar más" de respaldo); los conteos de cada pestaña vienen del servidor. "Por pagar" y "Por preparar" llegan completos porque se agrupan para el envío combinado y las hojas de empaque.
- **Esqueletos en vez de spinner**: al cambiar de pantalla se dibuja la forma de lo que viene (lista, cuadrícula o ficha de artículo), así la página no "salta".
- **Prefetch**: al tocar un artículo se piden sus datos en ese instante, antes de soltar el dedo; la ficha abre ~100–200 ms antes.
- **Encabezado del live en celulares**: el nombre del vendedor ya no se corta; en pantallas angostas "Siguiendo" se vuelve ✓ y "EN VIVO · 3" pasa a "● 👁 3".
- **Gráficas nuevas** (Estadísticas y Administración): barras con degradado que crecen al abrir (7 y 30 días) o curva suave con área y trazo animado (90 días), línea de promedio diario, pico resaltado y **toque o pasa el dedo** para ver ventas y pedidos de cada día. "¿Cómo vendes?" ahora es una **dona animada** con porcentajes. Los totales **cuentan desde cero** al aparecer.
- **La foto vuela**: al tocar un artículo, su foto se expande hasta la página del artículo (View Transitions, en Chrome/Edge/Safari recientes; en los demás se abre normal).
- **Desliza hacia abajo para actualizar** en Inicio, Explorar, Pedidos, Mis pujas, Notificaciones, Favoritos y Mi tienda (ideal en la app instalada).
- **¡ES TUYO!**: al ganar una subasta en vivo, el ganador ve trofeo, rayos dorados giratorios y doble confeti (los demás ven "¡VENDIDO!").
- **Micro-animaciones**: corazones que estallan al guardar en favoritos, rebote del ícono al cambiar de pestaña, brillo al pasar sobre las tarjetas y presión al tocarlas.
- **Transiciones** suaves al cambiar de pantalla (respetan "reducir movimiento" del sistema).
- **Efectos en subastas**: el precio rueda al subir, cuenta regresiva gigante en los últimos 3 segundos y sonidos opcionales (puja, te superaron, ganaste, tic final), generados en el navegador y apagados por defecto.
- **Estadísticas del vendedor** (Mi tienda → Estadísticas): ventas, neto, pedidos, ticket promedio, compradores que repiten, nuevos seguidores y vistas, en 7/30/90 días contra el periodo anterior; ventas por día, de dónde vienen (subasta, compra directa, ofertas), artículos estrella y cada transmisión con su pico de espectadores.
- **Importar inventario desde CSV** (Listados → Importar): plantilla descargable, vista previa con errores por fila y alta de hasta 300 artículos a la vez (acepta coma o punto y coma, acentos y comillas). **Duplicar** cualquier publicación con un toque.
- **Enlaces con vista previa**: compartir un show, artículo o tienda usa `/s/<id>`, `/a/<id>` o `/t/<usuario>`, que en WhatsApp, Facebook o X se ven con foto, título y precio (Open Graph) y abren la app. Sin foto se usa `og-default.jpg`.
- **Ofertas**: en cualquier artículo de compra directa el comprador puede "Hacer una oferta" (mínimo 40% del precio, una activa por artículo, vence en 48 h). El vendedor acepta, rechaza o contraoferta; al cerrar el trato se crea el pedido (y se cobra a la tarjeta guardada si la hay). Si el artículo se agota, las demás ofertas se cierran solas.
- **Búsquedas guardadas**: "Guardar búsqueda" en los resultados; cuando alguien publica algo que coincide (palabras, categoría y precio máximo) llega un aviso. Máx. 10 por usuario.
- **Envío gratis desde $X**: el vendedor fija un mínimo en su cuenta; si lo que se paga de su tienda (por show) llega a ese monto, el envío es gratis.
- **Insignias** calculadas con actividad real: ✅ Vendedor verificado (Stripe), ⚡ Envío rápido (<48 h promedio), 🏆 Top vendedor (20+ ventas, ★4.7+), 💎 Comprador confiable (5+ compras sin faltas).
- **Código de entrega en persona**: al pagar, el comprador recibe un código de 4 dígitos que solo él ve; el vendedor lo captura al entregar (máx. 5 intentos). Protege a ambos: el vendedor demuestra que entregó y el comprador solo lo da con el artículo en mano.
- **Foto de la guía** al marcar un envío: queda como comprobante para el vendedor si hay un reclamo.
- **Evidencias en soporte**: hasta 3 fotos por mensaje (paquete, artículo, guía).
- **Facturas (CFDI)**: el comprador guarda sus datos fiscales (RFC, razón social, régimen, C.P., uso) y pide factura de un pedido pagado (hasta 30 días). El vendedor ve los datos, emite el CFDI en su sistema o en el portal del SAT y registra el folio fiscal (UUID); el comprador recibe el aviso. Cualquier pedido pagado tiene **comprobante de compra** imprimible. *El timbrado automático requiere un proveedor (PAC) como Facturapi.*
- **Estado de cuenta mensual** del vendedor (ventas, envíos, comisión y neto por pedido), imprimible o en PDF.
- **Dinámicas en vivo**: ruleta animada al sortear (los nombres giran y se detienen en el ganador), **Top del show** con medallas y **medidor de emoción** que se enciende con pujas, compras, reacciones y chat.
- **Antifraude de pujas**: si alguien puja desde una IP que usa el vendedor, la subasta se marca y administración recibe el aviso (no se bloquea, porque las redes móviles comparten IP).
- **Notas del show**: el vendedor fija reglas, días de envío o el programa del show; se ven arriba del chat y se actualizan al instante para todos.
- Envío a domicilio o entrega en persona (si el vendedor la ofrece).
- Búsqueda, categorías, perfiles de tienda, seguir, recordatorios de shows, notificaciones y mensajes directos en tiempo real.

**Experiencia en vivo**
- Reacciones flotantes (❤️🔥😮👏💰😂) visibles para toda la sala, anillo de cuenta regresiva, precio que salta con cada puja y pantalla de "¡VENDIDO!" con confeti.
- **Ofertas relámpago:** el vendedor lanza un precio especial con cuenta regresiva y unidades limitadas; se cierra sola al agotarse o al terminar el tiempo.
- Banner rotativo "Destacado ahora" en el inicio con las transmisiones más vistas.

**Herramientas del vendedor en vivo**
- **Cola de subastas + botón Siguiente**: el vendedor ordena sus artículos (antes del show desde Mi tienda → 📋, o en vivo desde *Más → Cola*) y con **Siguiente** arranca la subasta del próximo con un toque, con su puja inicial y la duración elegida (15/30/60/90 s, muerte súbita opcional). Si nadie puja, el artículo pasa al final; si se vendió y quedan piezas, sigue primero; si se agotó, sale de la cola. Se guarda en el servidor (sirve desde cualquier dispositivo).
- **Voltear cámara y linterna** sobre el video: cambia entre la cámara trasera y la frontal sin cortar a los espectadores (solo se reemplaza la pista de video) y enciende la linterna del celular para mostrar cartas (si la cámara lo permite). La vista propia con la frontal se ve en espejo, como en cualquier app.
- **Panel del show**: barra con lo vendido (sube con animación en cada venta), pedidos, pujas, espectadores pico y seguidores nuevos; al tocarla, el detalle con el neto después de comisión, compradores, subastas vendidas y sin pujas. Al terminar el show aparece el resumen.
- **Mensajes rápidos (⚡)** junto al chat: frases listas ("¡Último llamado!", "Gracias por su compra"…) que se envían con un toque; se editan en *Más → Mensajes rápidos* (hasta 8, guardadas en el dispositivo).
- Fila de herramientas más limpia: Cámara · Siguiente/Subastar · Oferta · Sorteo · **Más** (cola, panel, mensajes rápidos, modo lento, promocionar y terminar).
- **Video adaptativo**: cada 4 s el celular del vendedor mide la subida disponible y reparte la calidad entre los espectadores (menos resolución y cuadros por segundo cuando son muchos o la red baja; sube de nuevo cuando hay margen). El vendedor ve "calidad alta/media/ahorro" junto a cuántas personas ven su video.
- **Pantalla siempre encendida** mientras se está en un show (vendedor y comprador); se libera al salir.
- **Moderadores del chat (🛡️)**: el vendedor nombra hasta 5 personas de confianza (*Más → Moderadores* o tocando a alguien en el chat). Ellos y el vendedor tocan un mensaje para **borrarlo** (desaparece para todos), **silenciar 5 min** o **silenciar 15 min y borrar sus mensajes**. El silenciado solo pierde el chat: puede seguir pujando y comprando. Un moderador no puede actuar contra el vendedor ni contra otro moderador, ni bloquear, subastar o ver ventas. Sus mensajes llevan la etiqueta 🛡️ Mod y todo queda en la bitácora.
- **Aviso de ausencia**: si el vendedor cambia de app, los compradores ven "El vendedor volverá en un momento…"; al volver, si el sistema cerró la cámara, se reabre sola y el video sigue.

**Para el comprador en el live**
- **📋 Próximos**: lo que viene en la cola del vendedor (foto, precio inicial, estado). Con **Me interesa** se guarda en favoritos y llega un aviso "🔨 ¡Ya se subasta…!" cuando ese artículo sale a subasta (una vez por show). El vendedor ve cuántos ❤️ tiene cada artículo de su cola para ordenarla.
- **🛍️ Tu bolsa**: aparece en cuanto ganas o compras algo en el show (con un pequeño salto). Muestra lo que llevas, el estado de cada pedido, el **envío combinado** (uno solo por show), cuánto te falta para el **envío gratis** del vendedor con una barra de progreso y el botón **Pagar** con el total.
- **⧉ Flotante**: el video sigue en una ventana pequeña mientras se usa otra app o pestaña (en navegadores que lo permiten).

**Catálogo**
- Galería de hasta 6 fotos por artículo (carrusel, vista ampliada con zoom), favoritos y portada de tienda en el perfil.
- **Invita a tus compradores:** 0 % de comisión en las ventas a quienes se registran con el enlace del vendedor (`referralZeroFee`).

**Cuentas: comprador primero, vendedor con alta**
- Toda cuenta nueva es de **comprador**: puede pujar, comprar, seguir y chatear. En la barra inferior ve **Vender** en lugar de "Mi tienda".
- **Conviértete en vendedor** (Cuenta, Explorar o `/vender`): asistente de 3 pasos. Primero el nombre de la tienda y la ciudad de envío, luego qué vende (hasta 5 categorías) y su experiencia, y al final acepta los compromisos del vendedor. Al terminar se desbloquean Mi tienda, publicar, importar CSV, programar shows, subastas por tiempo y Stripe. Una lista guía sus primeros pasos y administración recibe un aviso.
- Sin el alta, el servidor rechaza publicar, programar, importar o conectar Stripe (`403 seller_required`).
- Al actualizar, quien ya tenía artículos, shows o Stripe queda como vendedor automáticamente.
- `SELLER_SIGNUP=0` en `.env` desactiva el alta: cualquier cuenta puede vender, como antes.

**Personal (Administración → Personal)**
- **Crear cuentas de soporte o finanzas** con nombre, usuario y rol. La contraseña puede ser **temporal generada** (formato `xxxx-xxxx-xxxx`, sin caracteres confusos) o escrita por ti. Las credenciales se muestran **una sola vez**, con un botón para copiar el acceso completo.
- **Contraseña temporal obligatoria**: al primer inicio, la persona solo puede crear su propia contraseña (el servidor bloquea todo lo demás con `password_change_required`).
- **Gestionar** a cada persona: cambiar nombre o rol, **restablecer contraseña** (cierra sus sesiones y pide cambiarla otra vez), suspender o reactivar, y quitar del equipo.
- La lista muestra el rol, si tiene clave temporal, 2FA, suspensión, último acceso, quién creó la cuenta y su carga de trabajo. Incluye una tabla de **permisos por rol**.
- **2FA obligatoria para el personal**: soporte y finanzas no ven solicitudes, pedidos ni datos de clientes hasta activar la verificación en dos pasos. La app les muestra cómo hacerlo, y la lista del equipo marca "sin 2FA · sin acceso". El administrador no queda bloqueado. `STAFF_2FA=0` lo apaga.
- Las cuentas con contraseña temporal no reciben datos por WebSocket hasta cambiarla.
- Todo pide la verificación en dos pasos del administrador y queda en la bitácora. Las contraseñas filtradas se rechazan. *Administrador* solo se asigna desde el servidor (`npm run admin`).

**Atraer vendedores**
- Página pública **Vende en Remate Live** (`/vender`, también en Explorar, Cuenta y Mi tienda): beneficios, comparación con los lives de Facebook, calculadora de ganancias y pasos para empezar. Al compartirla se ve con vista previa.
- **Invitaciones de vendedor fundador** (Administración → Vendedores): creas un enlace `/vender/<código>` con una comisión especial (p. ej. 0%) por N días, número de usos y vigencia. Quien la canjea queda con esa comisión hasta la fecha y con la insignia 🌟 **Vendedor fundador** para siempre. Una invitación por cuenta; se pueden revocar. Pide la verificación en dos pasos del administrador.

**Vendedores (Mi tienda)**
- Tablero: ventas por preparar, listados disponibles, saldo disponible, eventos próximos, historial de transmisiones con ingresos.
- **Programa un evento** (portada, fecha, envío, punto de entrega) o **Transmitir ahora**. Se avisa a seguidores.
- **🎯 Meta del mes** (Mi tienda): el vendedor fija cuánto quiere vender en el mes; ve un anillo de progreso animado, lo vendido contra la meta, cuánto le falta **por día** y una mini gráfica de los últimos 7 días. Al cumplirla hay confeti (una vez por mes).
- **🔁 Repetir show** (Mi tienda → Historial de transmisiones): abre el formulario con el título, categoría, portada, descripción, envío y notas del show anterior, en el mismo día y hora de la próxima semana.
- **Borrar un evento programado** (🗑 en Mi tienda, en el formulario del evento o en la vista del show): se quita de la agenda y se avisa a quien pidió recordatorio. Si ya tuvo ventas o subastas, se cancela y queda en el historial. No se puede borrar uno en vivo o terminado.
- **Kit de promoción** (📣 en cada evento próximo): imagen vertical 1080×1350 lista para historias (portada, título, fecha, tu usuario y el enlace), textos para WhatsApp, Facebook e Instagram con botón de copiar y botones para compartir.
- **Audio del show**: el micrófono usa cancelación de eco y supresión de ruido; el vendedor ve un **medidor de micrófono** y un botón para silenciarlo, y recibe un aviso si su transmisión va sin audio. El espectador escucha automáticamente si el navegador lo permite; si no (iPhone y Chrome bloquean el sonido hasta que tocas la pantalla), aparece un botón grande **"Toca para escuchar"**.
- En vivo: cámara del teléfono, **subastas** desde inventario o “subasta rápida”, duración 15–90 s, **anti-francotirador** (una puja en los últimos 5 s extiende el reloj) o **muerte súbita**, cerrar antes de tiempo, **sorteos** con elección aleatoria del ganador.
- Publicaciones con foto, condición, precio “comprar ahora”, puja inicial y cantidad; se muestra lo que recibes después de comisión.
- **Mis ventas** agrupadas por paquete (mismo comprador + mismo show) con dirección, marcar enviado con guía, entregas en persona y reembolsos (el inventario se repone).
- **Ganancias con Stripe Connect**: alta guiada en Stripe, ventas brutas, comisión, saldo por liberar, depósitos automáticos al entregar y acceso al panel de Stripe.

## Soporte con equipo y asistente IA

- **Roles del equipo** (Administración → Equipo): **Soporte** atiende solicitudes y deja notas internas; **Finanzas** además reembolsa y libera pagos retenidos; **Administrador** se asigna solo desde el servidor (`npm run admin -- <usuario>`).
- **Centro de soporte** (`#/equipo`): colas *Mis casos*, *Sin asignar*, *💰 Dinero*, *🤖 Con la IA*, abiertos y cerrados; tomar/liberar casos; notas internas que el usuario no ve; respuestas rápidas.
- **Asistente IA (Claude)**: con `ANTHROPIC_API_KEY` en `.env` (script `scripts\set-ai-key.ps1`), las dudas generales las responde el modelo `claude-opus-5-5` al momento con las políticas de Remate Live y **solo los datos de quien pregunta**. No tiene herramientas: no puede reembolsar ni prometer dinero. Pasa el caso a una persona si el tema es de dinero, si la persona lo pide, si no está seguro, si la API falla o tras 4 respuestas. Los temas de dinero van directo al equipo (notificando a finanzas). Si el modelo rechaza una consulta, el caso también pasa a una persona (por eso no se usa un modelo de respaldo).
- **Informe completo del caso** (botón 📋 Informe): resumen de la IA con hechos, riesgos y sugerencia (no se ejecuta sola), datos de la cuenta, pedidos con referencias de pago de Stripe, riesgo y disputas, solicitudes previas y actividad reciente. Imprimible / PDF.
- **Métricas**: % resuelto por la IA, primera respuesta promedio, casos por persona.

## Como app (pantalla completa)

Remate Live se instala como una app y se abre **sin barras del navegador**:

- **Android (Chrome, Edge, Samsung)**: tarjeta **"Instala la app"** en el inicio (se oculta 7 días con ✕) y **Cuenta → Aplicación → Instalar Remate Live**. Abre el diálogo nativo de instalación; si el navegador no lo ofrece, muestra los pasos (menú ⋮ → Instalar app).
- **iPhone**: Safari no permite pantalla completa en páginas, así que la misma tarjeta muestra los pasos: Compartir → **Agregar a pantalla de inicio**. Ya instalada abre a pantalla completa, con la barra de estado translúcida.
- **Desde Facebook o Instagram** (los anuncios en grupos abren su navegador interno, donde no se puede instalar): botón **Abrir en Chrome** en Android (conserva la página en la que estaba) y pasos para "Abrir en el navegador" en iPhone, más **Copiar enlace**.
- **Tema Oscuro / Claro / Auto**: en **Cuenta → Aplicación → Tema** (se guarda en cada dispositivo; "Auto" sigue al sistema). El live siempre se ve en oscuro para que el video luzca.
- **Pantalla completa sin instalar** (Android y computadora): interruptor en **Cuenta → Aplicación → Pantalla completa** (oculta la barra de direcciones y la del sistema; el navegador solo deja entrar tras un toque, así que se reactiva al tocar la pantalla si se sale con "atrás") y botón **⛶** en cada show en vivo (al salir del show se quita, salvo que el interruptor esté activo).
- Íconos PNG (192, 512, "maskable" para Android, `apple-touch-icon` para iPhone, silueta blanca para la barra de notificaciones), accesos directos al mantener presionado el ícono (En vivo, Pedidos, Mi tienda) y `launch_handler` para no abrir la app dos veces.

## Notificaciones push

Cada notificación de la app también llega al celular aunque la app esté cerrada (Web Push con claves VAPID que se generan solas en `DATA_DIR/vapid.json`). Se activan en **Cuenta → Notificaciones en este celular**. En iPhone hay que instalar la app primero (Compartir → Agregar a pantalla de inicio). Solo se aceptan servicios de push conocidos (Google, Mozilla, Apple, Microsoft) para que nadie use el servidor para llamar a direcciones internas.

## Pruebas de seguridad

`npm run pentest` levanta una copia temporal y local de la app (nunca la real) y la ataca con 82 pruebas:
- Fuerza bruta (incluida la distribuida), captcha, 2FA, CSRF, IDOR (pedidos, tickets, mensajes, publicaciones, shows), escalada a admin y asignación masiva.
- Inyección SQL, XSS en las páginas para compartir, subida de archivos maliciosos, lectura de archivos, carreras (sobreventa, invitaciones de un solo uso) y WebSockets.
- Funciones de vendedor sin alta, creación de personal y cambio de contraseñas por usuarios sin permiso, uso con contraseña temporal, personal sin 2FA viendo datos de clientes, el admin restableciendo la contraseña de un cliente y fuerza bruta de códigos de invitación.
- Show en vivo bajo ataque: cambiar o saltarse el modo lento, valores maliciosos, inundar de reacciones, datos privados en una puja rechazada, mensajes WebSocket gigantes y señal WebRTC falsa. Herramientas del vendedor: ver o cambiar la cola o el panel de ventas de otro, meter artículos ajenos o valores maliciosos en la cola, y miniaturas con HTML/SVG o gigantes. Moderación: borrar o silenciar en el chat de otro, hacerse moderador de otro vendedor, un moderador contra el vendedor, duraciones de silencio maliciosas y ver la bolsa sin sesión.
- Relevo TURN: secreto expuesto, credenciales con vigencia alterada o de otro usuario, uso como proxy abierto (hacia la app, la red local, los metadatos de la nube e internet), acaparar asignaciones, pedir o falsificar el cupo de anfitrión, HTTP por el puerto TURN y visitantes anónimos compartiendo identidad.

Debe terminar con `0 hallazgos`.

## Simulación de carga

`npm run simulate` levanta otra copia temporal (en su propio proceso) y simula un live: compradores conectados por WebSocket que pujan, chatean y reaccionan a la vez. Al final imprime la latencia de cada ruta (p50/p95/máx), pujas aceptadas y rechazadas (y por qué), cuánto tarda una puja en llegar a todos los espectadores, el retardo del servidor y la memoria.

```bash
npm run simulate                                         # 60 compradores, 4 subastas de 12 s
npm run simulate -- --buyers 250 --auctions 3 --duration 15
```

Resultado de referencia con 250 espectadores: pujas p95 ≈ 12 ms, difusión a todos p95 ≈ 4 ms, retardo del servidor p99 ≈ 14 ms, ~110 MB de memoria, 0 errores. Lo que se mejoró gracias a la simulación:
- **Chat por lotes**: si el chat se acelera, los mensajes se juntan cada 150 ms (de 97 a 13 mensajes por segundo por celular con 250 personas).
- **Reacciones agrupadas** cada 250 ms y **conteo de espectadores** como máximo una vez por segundo.
- **Puja que llega tarde**: el servidor responde con la subasta vigente; la app se pone al día y avisa "Te ganaron por un instante · ahora $X" para volver a pujar con un toque.
- **El botón Pujar ya no se reemplaza** con cada puja ajena (antes un toque podía perderse en un live movido).

## Panel de sistema

**Administración → Sistema** muestra en vivo (cada 5 s): estado general (🟢/🟡/🔴), personas conectadas, lives con público, retardo del servidor, memoria, tiempo encendido, errores internos recientes, tamaño de la base de datos y fecha del último respaldo. Si sale 🔴, cierra programas pesados en la PC o reinicia la tarea RemateLive.

## Arquitectura

```
server.js            HTTP: API REST, archivos estáticos, subida de imágenes, WebSocket /ws
src/market.js        Lógica de negocio (subastas, pedidos, comisiones, ganancias…)
src/realtime.js      Salas por transmisión, avisos por usuario, señalización WebRTC
src/turn.js          Servidor TURN integrado (relevo de video para redes difíciles)
src/db.js            Esquema SQLite (node:sqlite) y transacciones
src/money.js         Centavos, incrementos de puja, comisión
src/payments.js      Proveedor Stripe (Checkout, Connect, transferencias, reembolsos, webhooks) y simulado
src/security.js      Límites de tasa, cabeceras, origen, detección de imágenes
scripts/make-admin.js  Otorga el rol de administrador
public/              Cliente móvil (HTML/CSS/JS sin framework) + manifest PWA
scripts/seed.js      Datos e ilustraciones de demostración
```

- Montos en **centavos** (enteros). La comisión se calcula sobre el precio del artículo, no sobre el envío.
- Las subastas se cierran en el servidor con temporizadores que se reanudan si el proceso reinicia.

## Tu PC como servidor (Windows + Tailscale)

- Instalar: `powershell -ExecutionPolicy Bypass -File scripts\install-windows.ps1 -PublicUrl https://…`
- Activar pagos: `powershell -ExecutionPolicy Bypass -File scripts\set-stripe-keys.ps1`
- **Actualizar** a la última versión: `powershell -ExecutionPolicy Bypass -File scripts\update-windows.ps1` (respalda la base, actualiza, reinicia y, si la versión nueva no arranca, regresa sola a la anterior).

### Cambiar de PC (mudanza)

1. **PC vieja**, en la carpeta `marketplace`: `powershell -ExecutionPolicy Bypass -File scripts\mudanza-exportar.ps1`. Detiene la app ahí (para que no queden dos copias) y deja en el Escritorio `remate-mudanza-<fecha>.zip` con `.env` y `data` (base de datos, fotos, secreto del TURN). No toca Tailscale ni Mostrador. *Si la PC vieja no tiene este script, detén la tarea RemateLive y copia a mano `.env` y la carpeta `data` en un .zip con esa misma estructura.*
2. **PC nueva**: instala Git y Tailscale (misma cuenta), y en Tailscale ponle a la PC el nombre que quieras en el link (p. ej. `remate`). Luego:
   ```powershell
   git clone -b claude/zen-thompson-ry4t3m https://github.com/edermichell/privacidad.git $HOME\Documents\privacidad
   cd $HOME\Documents\privacidad\marketplace
   powershell -ExecutionPolicy Bypass -File scripts\pc-nueva.ps1    # busca solo el remate-mudanza-*.zip en Escritorio, Descargas o Documentos
   ```
   Restaura los datos, instala Node y el arranque automático, publica la app en `https://<pc>.<red>.ts.net:8443` (si el 8443 está ocupado no cambia nada), activa el TURN y la actualización automática, y si la dirección cambió **mueve los webhooks de Stripe de Remate Live** a la nueva (`npm run stripe:setup` solo toca los marcados `app=remate_live`; el de Mostrador no). Al final comprueba la app por internet.
**Mudanza automática (sin tocar las PCs):** con `mudanza.json` en el repositorio (`{"origen": "server", "destino": "servidor"}`, nombres de Tailscale), la actualización automática de cada PC ejecuta `scripts\mudanza-auto.ps1`. Cuando la PC vieja está encendida y la nueva en línea, la vieja empaqueta sus datos, se los envía por Taildrop (cifrado, dentro de tu red) y se apaga (sin tocar Mostrador). La nueva los restaura **solo si su base no tiene ninguna cuenta**, conserva su dirección y su TURN, regresa todo si la app no arranca, mueve los webhooks de Stripe de Remate Live, borra el .zip y avisa a los administradores. Todo queda en `data\auto-update.log` con la marca `[mudanza]`.
3. Si el link cambió: compártelo de nuevo; quien tenga la app instalada la abre con el link nuevo y vuelve a iniciar sesión (cuentas y datos son los mismos). Borra el .zip: contiene tus claves.

### Relevo de video (TURN)

El video va directo del celular del vendedor al de cada espectador. En algunas redes (datos móviles con NAT estricto, Wi-Fi de oficina u hotel) esa conexión directa no pasa y el espectador no ve la cámara. Para esos casos la app trae **su propio servidor TURN**: el video se reenvía por tu PC solo cuando la conexión directa falla (la mayoría sigue yendo directo).

Activarlo (una sola vez, en la PC, desde la carpeta `marketplace`):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup-turn.ps1
```

El script publica `turns:<tu-pc>.ts.net:10000` con Tailscale Funnel (TLS en el puerto 10000 → `127.0.0.1:3478`). **No toca el 443 de Mostrador ni el 8443 de la app**: si el 10000 ya está ocupado, se detiene sin cambiar nada. Después agrega `TURN_URL` al `.env`, reinicia la app y corre el diagnóstico. Para revisarlo cuando quieras: `npm run turn:check`. El uso se ve en **Administración → Sistema**.

Cómo está protegido:
- **Relevo cerrado:** solo reenvía entre conexiones de la propia app (vendedor ↔ espectador). Nunca envía paquetes a otras direcciones (ni a tu red local ni a internet), así que no sirve como proxy abierto y no hay que abrir puertos ni tocar el firewall de Windows.
- **Credenciales temporales** (6 h) firmadas con un secreto que se genera solo en `data\turn-secret`; nunca salen del servidor.
- Máximo 4 conexiones de relevo por persona, 300 en total, 6 Mbps por conexión; los paquetes que no caben se descartan para que un espectador lento no sature la PC. **El vendedor que transmite** (con un show en vivo o programado) recibe una credencial de anfitrión con hasta **40** conexiones, porque abre una por espectador; el servidor la firma, así que nadie puede convertir la suya en una de anfitrión.
- Con `--proxy-protocol=2`, Tailscale le pasa a la app la IP real de cada espectador.

Ancho de banda: cada espectador que use el relevo consume en tu PC lo mismo que el video de ese espectador (≈1 a 2.5 Mbps de subida). El vendedor ve en sus herramientas cuántas personas ven su video y cuántas van por relevo. Para probar forzando el relevo en un navegador: en la consola, `localStorage.setItem('rl-relay','1')` y recarga (`removeItem` para quitarlo).

Variables opcionales: `TURN_LISTEN` (por defecto `127.0.0.1:3478`; `off` para usar un coturn externo con `use-auth-secret` y el mismo `TURN_SECRET`), `TURN_SECRET`, `TURN_MAX_KBPS`, `TURN_RELAY_IP`.

### Dominio propio (Cloudflare Tunnel)

Tailscale Funnel solo sirve direcciones `*.ts.net`. Para usar tu dominio (ej. `remate.tudominio.org`):

1. Agrega el dominio en Cloudflare (plan gratis) y cambia los *nameservers* donde lo compraste. Espera a que diga **Activo**.
2. En Cloudflare **Zero Trust → Redes → Túneles → Crear túnel → Cloudflared**, ponle nombre y elige Windows. Copia el comando `cloudflared.exe service install eyJ…` (**no lo pegues en ningún chat**: es una llave).
3. En el túnel, agrega la ruta pública: subdominio y dominio → servicio `HTTP` `localhost:3100`.
4. En PowerShell como administrador: `powershell -ExecutionPolicy Bypass -File scripts\set-domain.ps1 -Domain remate.tudominio.org` y pega el comando cuando lo pida (no se muestra).

El script instala `cloudflared` como servicio, cambia `PUBLIC_URL` y deja funcionando el link anterior con `EXTRA_ORIGINS`.

### Actualización automática (para trabajar desde el celular)

```powershell
powershell -ExecutionPolicy Bypass -File scripts\auto-update-windows.ps1 -Install    # activar
powershell -ExecutionPolicy Bypass -File scripts\auto-update-windows.ps1 -Status     # ver estado
powershell -ExecutionPolicy Bypass -File scripts\auto-update-windows.ps1 -Uninstall  # desactivar
```

Cada 10 minutos (y al iniciar sesión en Windows) revisa si hay cambios en la rama. Si los hay, ejecuta `update-windows.ps1` (respaldo, reinicio y regreso automático si la versión nueva no arranca) y avisa a los administradores con una notificación en la app. Una versión que falló no se reintenta hasta que llegue otra. Si la app está caída, la vuelve a iniciar. Registro: `data\auto-update.log`. La versión instalada se ve en Administración → Resumen y en `/api/health`.

## Antes de producción

1. **Video a escala.** El video usa WebRTC directo del vendedor a cada espectador (con relevo TURN integrado para redes difíciles): bien para decenas de personas. Para cientos o miles usa un servicio de video (LiveKit, Mux, Amazon IVS) que reparta la transmisión desde la nube.
2. **Un solo proceso.** SQLite y los límites de tasa viven en el proceso: para varias instancias migra a PostgreSQL y Redis.
3. **Stripe en México:** revisa con Stripe que tu plataforma quede aprobada para Connect con cargos y transferencias separados, y considera que su comisión por cobro sale de tu 5 %.
4. Respaldos de `data/`, guías de paquetería automáticas, términos y aviso de privacidad del marketplace, y verificación de correo/teléfono.
