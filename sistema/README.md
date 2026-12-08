# Sistema de gestión — IMPULSO CAPITAL CIUDADANO S.A.S.

Programa para administrar la empresa desde el navegador: contabilidad, facturación y cobros, nómina, empleados, contratos, documentos, marketing, juegos, tareas y seguridad.
Adaptado a **México** desde la versión 3.0: pesos mexicanos (MXN), RFC, CURP y NSS, IVA 16 %, ISR con la tarifa 2026 y subsidio para el empleo, cuotas IMSS e INFONAVIT, impuesto sobre nómina estatal y prestaciones de la Ley Federal del Trabajo.
No necesita internet ni instalar librerías: todo se guarda en su propia computadora.

## Requisitos

- **Node.js 22.13 o superior** (descárguelo gratis en https://nodejs.org, versión "LTS").

## Cómo iniciarlo

| Sistema | Qué hacer |
|---|---|
| Windows | Doble clic en `iniciar-windows.bat` |
| Mac / Linux | En la terminal, dentro de esta carpeta: `./iniciar.sh` (o `npm start`) |

Luego abra **http://localhost:3000** en el navegador.

### Que se encienda solo con Windows (recomendado)
Doble clic en **`activar-inicio-automatico.bat`**. El sistema queda funcionando en segundo plano, **sin ventana negra**, y se enciende solo cada vez que prende el computador. Solo tiene que abrir http://localhost:3000 (guárdelo en favoritos).
- Apagarlo: `detener.bat` · Quitar el inicio automático: `desactivar-inicio-automatico.bat`.
- En este modo, el registro del servidor queda en `data/servidor.log` y el código de instalación (solo la primera vez) en `data/CODIGO-INSTALACION.txt`.

### Primera vez
1. La ventana negra del servidor muestra un **código de instalación** de 6 dígitos.
2. En el navegador escriba la razón social, el **número de empresa (RFC de la sociedad)**, una **contraseña** (mínimo 10 caracteres, letras y números) y el código.
3. Desde ese momento se ingresa siempre con **número de empresa + contraseña**.

> El código de instalación evita que otra persona de su red configure el sistema antes que usted.

## Módulos

| Módulo | Qué hace |
|---|---|
| **Panel principal** | Ingresos, gastos y utilidad del mes y del año, gráfico de 12 meses, cuentas por cobrar, alertas de vencimientos y cumpleaños. |
| **Contabilidad** | Libro de ingresos y gastos con un catálogo de cuentas para un estudio de videojuegos, relacionado con el **código agrupador del SAT**, con **soportes adjuntos** (foto o PDF). **Cuentas por pagar** a proveedores. **Banco**: importa el extracto CSV, concilia lo que ya está y crea lo que falta con categoría sugerida. **Presupuesto** mensual frente a lo real. Estado de resultados, **IVA mensual** (trasladado, acreditable y a cargo) y retenciones. **Exportación del libro diario a doble partida** (pólizas con código agrupador y RFC del tercero) para el programa de su contador. |
| **Facturación y cobros** | Notas de cobro (prefacturas) numeradas con IVA 16 %, 8 % o 0 %, retenciones y los datos del CFDI 4.0 (RFC y régimen fiscal del receptor, código postal, uso del CFDI, método y forma de pago, folio fiscal). Al marcarlas como pagadas el ingreso pasa solo a Contabilidad. El CFDI se timbra con su PAC o en el portal del SAT. |
| **Clientes y proveedores** | Directorio de terceros con RFC, régimen fiscal y código postal (clientes, proveedores, publishers, plataformas). |
| **Empleados** | Expediente: CURP, RFC, NSS, puesto, área, salario, AFORE y CLABE. **Constancia laboral** lista para imprimir. **Vacaciones** según la reforma de 2023 (12 días el primer año y los incrementos de ley), solicitudes y aprobación; cuenta los días sin domingos ni días de descanso obligatorio (art. 74 LFT). Al aprobarlas se calcula la prima vacacional. |
| **Nómina** | Nómina mensual con **ISR** (tarifa del art. 96 LISR 2026 y subsidio para el empleo), **cuotas IMSS** por ramo sobre el salario base de cotización (con factor de integración y tope de 25 UMA), **INFONAVIT** 5 %, **impuesto sobre nómina** estatal, horas extra dobles y triples, prima dominical, comisiones, bonos, crédito INFONAVIT y otros descuentos, y provisiones de aguinaldo y prima vacacional. Incluye asimilados a salarios. **Aguinaldo**, **PTU** (10 % de la renta gravable con sus topes) y **finiquito / liquidación** (prima de antigüedad, 3 meses y 20 días por año) imprimibles. Recibos, resumen y exportación. Cada pago se registra en Contabilidad. |
| **Mi portal** | Cada empleado ve solo lo suyo: recibos de nómina, constancia laboral, saldo y solicitud de vacaciones, sus tareas y sus datos. El cambio de cuenta bancaria se pide a RR. HH. (no es inmediato, para evitar desvíos de salario). |
| **Contratos** | Control de contratos con alertas de vencimiento y **borradores automáticos** conforme a la ley mexicana: contrato individual de trabajo (tiempo indeterminado, determinado, obra, prueba, capacitación inicial o temporada, art. 25 LFT), prestación de servicios profesionales (Código Civil), convenio de confidencialidad y genéricos, con cláusulas de propiedad intelectual para videojuegos (arts. 83, 84 y 103 de la Ley Federal del Derecho de Autor). |
| **Documentos** | Archivo digital (acta constitutiva y poderes, constancia de situación fiscal, e.firma, contratos firmados, marcas…) con categorías, fechas de vencimiento y descarga. Máx. 15 MB por archivo. |
| **Juegos y proyectos** | Portafolio (Último Refugio ya viene registrado). **Jugadores** (Google Analytics/Firebase: activos, nuevos, retención día 1 y 7; servidor multijugador: jugadores en línea). **Google Play** (instalaciones, calificación, ventas y reseñas, con respuesta desde el sistema). **Unity Ads** (ingresos por anuncios). |
| **Marketing** | Campañas con presupuesto, gasto, CTR, CPI y ROAS; calendario de contenido para redes sociales. |
| **Tareas y obligaciones** | Pendientes con fecha límite (SAT, IMSS, INFONAVIT, asambleas…), responsables y prioridad. |
| **Configuración** | Datos de la empresa, parámetros de nómina del año (salario mínimo, UMA, prima de riesgo, impuesto sobre nómina, subsidio…), respaldo. |
| **Usuarios y permisos** | Un usuario por empleado, con rol y permisos por módulo. |
| **Mi cuenta y seguridad** | Cambio de contraseña, sesiones abiertas y bitácora de accesos y cambios (con el usuario que los hizo). |

## Usuarios y permisos

- **Administrador principal:** entra con el número de empresa y la contraseña maestra, dejando vacío el campo «Usuario» (o escribiendo `admin`).
- **Cada empleado** entra con **número de empresa + su usuario + su contraseña**. Se crean en *Sistema → Usuarios y permisos* o desde *Empleados* con el botón «👤 Usuario».
- Al crear o restablecer un usuario, el sistema genera una **contraseña temporal**; la persona debe cambiarla la primera vez que entra.
- Roles listos: **Administrador**, **Contador**, **Recursos humanos**, **Marketing**, **Desarrollo**, **Consulta** y **Personalizado** (eligiendo módulo por módulo *Sin acceso / Ver / Editar*).
- Lo que un usuario no tiene permitido no aparece en su menú, y el servidor lo rechaza aunque intente entrar directo.
- Desactivar un usuario cierra sus sesiones de inmediato. La bitácora registra **quién** hizo cada cosa.
- Solo los administradores gestionan usuarios, ven la bitácora completa y descargan respaldos; solo el principal puede cambiar el número de empresa.

## Datos en tiempo real: Unity Ads

El sistema puede descargar **cada hora** los ingresos por anuncios de tus juegos desde Unity Ads.

1. En Unity Cloud Dashboard → **Monetization → Configuración → Gestión de API**, en **«Acceso a la API de Monetization Stats»**, pulsa **Crear** y copia la clave.
2. En el sistema, como administrador: **Configuración → 🔌 Integraciones**. Pega la clave, escribe el **Organization core ID** y el **tipo de cambio** (pesos por dólar) y pulsa **Guardar**. El sistema prueba la conexión al instante.
3. Opcional: en **Juegos → Portafolio**, escribe el **Game ID de Unity** de cada juego para verlo por nombre.

Resultado: el **Panel** muestra los ingresos de hoy, ayer, los últimos 7 días y el mes, y se refresca solo cada minuto. **Juegos → Ingresos Unity Ads** tiene el gráfico diario, las vistas, el eCPM y la tasa de relleno por juego y plataforma. Si lo dejas activado, cada mes se registra en Contabilidad el **ingreso estimado** (USD × tipo de cambio).

> La clave se guarda solo en tu computadora (en `data/`), nunca se muestra de nuevo, no llega al navegador de los demás usuarios y no se incluye en los respaldos. No la compartas por chat ni por correo.

## Datos de Google Play

El sistema lee los informes de **Play Console** (instalaciones, desinstalaciones, dispositivos activos, calificación y compras dentro de la app), las **reseñas** de la última semana y las **ganancias** mensuales. Revisa cada 3 horas; Google publica los informes con 1 a 3 días de retraso.

Configuración (una sola vez), en **Configuración → 🔌 Integraciones → Google Play**:
1. En **console.cloud.google.com**: crea una **cuenta de servicio** y descarga su **clave JSON**. Activa la **Google Play Android Developer API** (para las reseñas).
2. En **Play Console → Usuarios y permisos**: invita el correo de la cuenta de servicio con «Ver información de la app y descargar informes masivos», «Ver datos financieros…» y «Responder a reseñas».
3. En **Play Console → Descargar informes → Estadísticas**: copia el **URI de Cloud Storage** (`gs://pubsite_prod…`).
4. En el sistema: pega el URI, sube el archivo JSON y pulsa **Guardar**. En **Juegos → Portafolio**, escribe el **ID del paquete** de cada juego.

Google puede tardar hasta 24 horas en activar los permisos de una cuenta nueva. El resultado se ve en el **Panel** y en **Juegos → 📱 Google Play**. Las ganancias de cada mes y la comisión de Google se registran solas en Contabilidad, y el portafolio de juegos actualiza sus descargas, usuarios activos y calificación.

> El archivo JSON se guarda solo en tu computadora, no se vuelve a mostrar, no llega al navegador de los usuarios y no se incluye en los respaldos.

## Más datos en tiempo real

- **Responder reseñas**: en Juegos → Google Play, botón «Responder» (máx. 350 caracteres, con plantillas). Requiere el permiso «Responder a reseñas» de la cuenta de servicio.
- **Google Analytics / Firebase** (Configuración → Integraciones → Jugadores): escriba el ID de la propiedad, agregue el correo de la cuenta de servicio como **Lector** en Analytics y active la **Google Analytics Data API**.
- **Servidor multijugador**: escriba la dirección de estado de su servidor; debe responder un JSON con números (por ejemplo `{"jugadores_en_linea": 37, "salas_activas": 6}`). Se consulta cada 5 minutos y avisa si deja de responder. En la misma pantalla hay un ejemplo de código.

## Ventas en línea: Stripe y la tienda del juego

En **Configuración → 🔌 Integraciones → Ventas en línea**:
- **Stripe**: cree en dashboard.stripe.com → Desarrolladores → Claves de API una **clave restringida** (`rk_live_…`) con permiso de **Lectura** solo en *Balance* y *Balance transactions*. No use la clave secreta `sk_`. El sistema lee cada 30 minutos los pagos, reembolsos, comisiones y transferencias, muestra el saldo disponible (**Contabilidad → 💳 Stripe**) y registra cada mes en Contabilidad las ventas netas de reembolsos y las comisiones (MXN directo, USD con el tipo de cambio). Las transferencias de Stripe a su banco no se cuentan como ingreso.
- **Tienda del servidor** (moneda virtual, skins, pases): su servidor publica una dirección que responde `{ "moneda_virtual": "...", "ventas": [...], "consumos": [...] }` (en la misma pantalla hay un ejemplo completo). Se consulta cada 15 minutos y **Juegos → 🛒 Tienda** muestra ingresos por día, productos más vendidos, compradores, ARPPU, ticket promedio, reembolsos, ventas por plataforma y la economía de la moneda virtual (vendida, gastada y saldo sin gastar, que es un ingreso diferido). El identificador del jugador se guarda cifrado.
- La tienda es para analizar; el dinero que entra a Contabilidad se toma de Stripe y de Google Play, para no contarlo dos veces.

## Novedades 2.2

- **Rentabilidad por juego** (Juegos → 💰 Rentabilidad): ingresos de anuncios, Google Play, tienda y otros, frente al costo del personal (la nómina repartida según las **horas** que cada persona registra en su portal), marketing y otros costos. Muestra resultado, margen y costo por hora, sin contar dos veces lo que ya entra por otras vías.
- **Flujo de caja proyectado** (Contabilidad → 💧 Flujo de caja): escriba el saldo de hoy en bancos y verá, semana a semana, cobros, pagos, nómina, cuotas IMSS e INFONAVIT, ISR retenido, impuesto sobre nómina y prestaciones, más estimados por promedio. Avisa si la caja quedaría en negativo.
- **Calendario de obligaciones** (Tareas → 📅 Calendario): vista mensual y generador del año (ver «Obligaciones en México»). Las tareas pueden **repetirse** (mensual, bimestral… anual): al marcarlas hechas se crea la siguiente.
- **Verificación en dos pasos** (Mi cuenta y seguridad): código de Google o Microsoft Authenticator además de la contraseña, con códigos de respaldo de un solo uso. Puede hacerse obligatoria para administradores. Si alguien pierde el celular, un administrador se la quita (📵); el administrador principal la quita con `npm run restablecer-clave`. Los respaldos no guardan estas semillas: tras restaurar hay que volver a activarla.
- **Otras tiendas** (Juegos → 🏪 Otras tiendas): importe el CSV de Microsoft Store (Partner Center), Steam u otras; el sistema reconoce las columnas y compara con Google Play.
- **Búsqueda global**: botón 🔍 o **Ctrl + K** para encontrar empleados, RFC, cobros, contratos o documentos en los módulos que cada persona puede ver.

## Versión 3.0: operación en México

- **Moneda y fiscal:** todo en pesos mexicanos. El número de empresa es el RFC de la sociedad. IVA 16 % (también 8 % frontera y 0 %), régimen fiscal con la clave del SAT y código postal fiscal.
- **Obligaciones en México** (Tareas → 📅 Calendario → Generar obligaciones): declaración mensual de ISR, IVA y retenciones (día 17), DIOT, balanza de la contabilidad electrónica, cuotas IMSS (mensuales) y RCV e INFONAVIT (bimestrales), impuesto sobre nómina, declaración anual (31 de marzo), PTU (30 de mayo), aguinaldo (20 de diciembre) y prima de riesgo (febrero). Si una fecha cae en fin de semana o día inhábil se recorre al siguiente día hábil (art. 12 CFF).
- **Parámetros 2026** (Configuración → Parámetros de nómina): salario mínimo $315.04 diarios ($440.87 en la Zona Libre de la Frontera Norte), UMA $117.31, subsidio para el empleo $535.65 mensuales hasta $11,492.66, prima de riesgo 0.54355 % (clase I) e impuesto sobre nómina 3 %. **Actualícelos cada año** y ajuste la prima de riesgo y la tasa de su estado.
- **Bases anteriores:** al iniciar, el sistema convierte las categorías, tipos de contrato, prestaciones y catálogos guardados con la versión anterior a sus equivalentes en México. Las nóminas ya pagadas conservan sus valores originales.
- **CFDI:** el sistema prepara los datos (notas de cobro y recibos de nómina) pero no timbra; el timbrado se hace con su Proveedor Autorizado de Certificación (PAC) o en el portal del SAT.

## Novedades 3.1

- **Nómina quincenal** (Configuración → Parámetros de nómina → Periodicidad): calcula la 1.ª quincena (días 1 a 15) y la 2.ª (del 16 al fin de mes) con la tarifa de ISR proporcional (15 / 30.4) y el subsidio proporcional. El IMSS se calcula por días naturales, así que las dos quincenas suman lo mismo que el mes. Un mes se paga completo o por quincenas, no de las dos formas.
- **Validación de identificadores de México:** RFC y CURP con su dígito verificador, NSS (11 dígitos), CLABE (18 dígitos con dígito verificador) o tarjeta de débito (16), código postal y registro patronal. Se guardan en mayúsculas y sin espacios, el banco se llena solo a partir de la CLABE y la fecha del RFC debe coincidir con la de la CURP. Los registros antiguos se pueden seguir editando aunque no pasen la validación; solo se revisa lo que cambia.
- **🧮 Impuestos del mes** (Contabilidad): lo que se paga a más tardar el día 17, con la fecha límite recorrida por días inhábiles. Incluye el pago provisional de ISR de la persona moral (art. 14 LISR: ingresos acumulados × coeficiente de utilidad − PTU − pérdidas × 30 % − pagos anteriores), el IVA del mes, el ISR retenido por salarios, las retenciones a terceros, las cuotas del IMSS, RCV e INFONAVIT (en meses pares) y el impuesto sobre nómina. Capture el coeficiente de utilidad, las pérdidas por amortizar y la PTU pagada en Configuración → Datos de la empresa (en el primer año de la empresa no hay pagos provisionales de ISR).
- **Revisión de deducibilidad:** el mismo reporte señala los gastos sin folio fiscal (CFDI) y los pagados en efectivo por más de $2,000 (art. 27 fr. III LISR), que no son deducibles ni acreditan IVA, con un botón para corregirlos. Los movimientos, cuentas por pagar, activos y reembolsos tienen ahora el campo «Folio fiscal (UUID)».
- **🖥️ Activos fijos** (Contabilidad): inventario de equipo con su tasa de depreciación fiscal (cómputo 30 %, mobiliario 10 %, automóviles 25 % con tope de $175,000, software 15 %…), deducción del año, valor fiscal pendiente, trabajador a cargo y **carta responsiva** lista para imprimir y firmar.
- **🧾 Reembolsos de gastos:** cada trabajador los pide desde **Mi portal** con foto o PDF del comprobante; Contabilidad los aprueba, rechaza (con motivo) o marca como pagados, y al pagarlos el gasto se registra en el Libro. En el portal también aparece el equipo que la persona tiene a su cargo.
- **Cambio de cuenta desde el portal:** pide la CLABE o tarjeta, verifica el dígito y deduce el banco.

## Componentes de terceros

- `public/vendor/qrcode.js`: QR Code Generator for JavaScript 1.4.4, © Kazuhiko Arase, licencia MIT.

## Alertas al celular y al correo

En **Configuración → 🔔 Alertas**:
- **Telegram** (recomendado): cree un bot con @BotFather, pegue el token, escríbale «hola» al bot y pulse «Detectar mi chat».
- **Correo**: servidor SMTP (Gmail: `smtp.gmail.com`, puerto 465, con una *contraseña de aplicación*).

Avisos disponibles: bloqueos de acceso, vencimientos (contratos, documentos, cuentas por pagar, cobros, prestaciones, tareas), reseñas de 1–2 estrellas, caída de ingresos de Unity, solicitudes de vacaciones y de cambio de cuenta, errores de respaldo e integraciones, servidor caído y un resumen diario. Cada aviso llega una sola vez.

## Usarlo desde el celular

1. Instale **Tailscale** en el computador del sistema y en su celular, con la misma cuenta.
2. En el computador, active HTTPS en su red de Tailscale (panel de Tailscale → DNS → *HTTPS Certificates*) y ejecute una vez:
   ```
   tailscale serve --bg 3000
   ```
3. Tailscale le da una dirección como `https://nombre-del-pc.su-red.ts.net`. Ábrala en el celular e inicie sesión.
4. En el menú del navegador elija **«Instalar app»** o **«Agregar a la pantalla de inicio»**: queda como una app con ícono propio.

Solo los dispositivos de su cuenta de Tailscale pueden entrar; no queda publicado en internet. El sistema detecta el HTTPS de Tailscale y protege la sesión automáticamente.

## Actualizar a una versión nueva

Arrastre el ZIP de la versión nueva **encima de `actualizar.bat`** (o ejecute `npm run actualizar -- ruta\del\archivo.zip`). El actualizador:
1. detiene el sistema si está encendido,
2. hace un respaldo de los datos,
3. guarda una copia del programa anterior en `respaldos/`,
4. reemplaza solo los archivos del programa (**nunca toca `data/`**), y
5. lo vuelve a encender.

## Seguridad incluida

- Contraseña guardada con **scrypt + sal aleatoria** (no se puede leer ni recuperar).
- **Bloqueo de 15 minutos** tras 5 intentos fallidos (por equipo y por usuario).
- Cierre de sesión automático por inactividad (30 min por defecto) y máximo 12 h por sesión.
- Cookies `HttpOnly` + `SameSite=Strict`, protección CSRF y política de seguridad de contenido (CSP) contra XSS.
- **Bitácora** de inicios de sesión, intentos fallidos y cada creación, edición o eliminación.
- El servidor solo escucha en **esta computadora** (`127.0.0.1`) por defecto.

### ¿Olvidó la contraseña?
En la computadora donde está instalado, con el servidor apagado:
```
npm run restablecer-clave
```

### Usarlo desde otros equipos de la oficina (opcional)
```
HOST=0.0.0.0 npm start          (Mac/Linux)
set HOST=0.0.0.0 && npm start   (Windows)
```
Para acceso por internet, publíquelo **solo detrás de HTTPS** (por ejemplo Tailscale o un proxy con certificado) y agregue `COOKIE_SECURE=1`.

## Respaldo

**Automático (recomendado):** en *Configuración → Respaldo de datos* elija una carpeta en una USB, disco externo o en la carpeta de Google Drive / OneDrive del computador. Cada día se guarda una copia de la base de datos y de los documentos, conservando las últimas 30. Las copias **no incluyen** las claves de Unity, Google ni de alertas.
**Restaurar:** con el sistema apagado, ejecute `restaurar.bat` (o `npm run restaurar`) y elija la copia. Los datos actuales se guardan aparte antes de restaurar.

Toda la información está en la carpeta `data/` (base de datos `empresa.db` y carpeta `archivos/`).
**Copie esa carpeta con regularidad** a un disco externo o nube privada. También puede descargar un respaldo JSON en Configuración → Respaldo.
La carpeta `data/` está excluida de git para que sus datos nunca se publiquen en GitHub.

## Importante

- Nómina e impuestos son herramientas de apoyo: **valide con su contador** antes de pagar al IMSS o declarar ante el SAT. Actualice cada año el salario mínimo (enero), la UMA (febrero) y la prima de riesgo (marzo) en Configuración.
- Las notas de cobro y los recibos impresos no sustituyen el **CFDI** timbrado.
- Los borradores de contratos deben ser revisados por un abogado antes de firmarse.

## Para desarrolladores

- `server.js`: servidor HTTP y API (sin dependencias, usa `node:sqlite`).
- `schema.js`: definición de módulos; agregar un campo aquí lo agrega a la base de datos y a los formularios.
- `nomina.js` y `laboral.js`: nómina (ISR, IMSS, INFONAVIT, ISN), días de descanso obligatorio, vacaciones, aguinaldo, PTU, finiquito y liquidación.
- `mod-*.js`: módulos (respaldo, laboral, contable, portal, alertas, analítica); `unity.js`, `googleplay.js`, `notificar.js`: integraciones; `mod-ventas.js`: Stripe y tienda del juego.
- `scripts/`: restablecer clave, restaurar respaldo y actualizar.
- `public/`: interfaz (HTML, CSS y JS sin frameworks).
- Pruebas: `npm test`.
