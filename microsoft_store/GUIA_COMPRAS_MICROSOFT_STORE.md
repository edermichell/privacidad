# Compras en la edición PC (Microsoft Store) · paso a paso

Desde la **edición PC 18.8**, la app de Microsoft Store tiene **tienda opcional**, con los mismos paquetes y precios que en Android. Se paga con la cuenta de Microsoft del jugador (Microsoft se queda ~12 % en juegos de PC).

| Paquete | ID de producto (cópialo **exacto**) | Tipo en Partner Center | Precio | Qué da |
|---|---|---|---|---|
| Pack Fundador | `vip` | **Durable** (para siempre) | 79 MXN | todos los trajes + traje dorado Fundador, 3 cajas ahora y 2 cajas diarias en vez de 1 |
| Trajes premium | `skins` | **Durable** (para siempre) | 39 MXN | 5 trajes premium (solo estética) |
| 5 cajas de suministros | `crates5` | **Consumible administrado por el desarrollador** | 19 MXN | 5 cajas (comida, medicina, munición…) |

- La tienda **solo aparece en la app instalada desde Microsoft Store**.
- **En el navegador** (`edermichell.github.io/ultimo-refugio`) todo sigue igual: sin compras y con los trajes incluidos.
- **Quien ya tenía los trajes en PC los conserva.**
- **Hasta que crees los complementos**, la tienda de la app no muestra paquetes: se ve como la de hoy, con cajas gratis y trajes incluidos. Por eso es seguro publicar la 18.8 antes de terminar estos pasos.

---

## Paso 1 · Perfil de pagos e impuestos (una vez, 10 min)
Sin esto Microsoft no puede pagarte.
1. Partner Center → ⚙️ **Configuración de la cuenta** → **Perfil de pago**: elige cómo cobrar (cuenta bancaria) y rellena los datos.
2. **Perfil fiscal**: completa el formulario de impuestos (México).

## Paso 2 · Crear los 3 complementos (15 min)
Para **cada** paquete de la tabla:
1. Partner Center → **Aplicaciones y juegos** → **Ultimo Refugio** (el juego) → menú izquierdo **Complementos** → **Crear un nuevo complemento**.
2. **Tipo de producto:** el de la tabla (*Durable* o *Consumible administrado por el desarrollador*).
3. **ID de producto:** exactamente `vip`, `skins` o `crates5`, en minúsculas y sin espacios. El juego busca esos ID.
4. **Crear** y, en el envío del complemento, rellena:
   - **Propiedades:**
     - en los durables, *Duración del producto*: **Para siempre**;
     - *Tipo de contenido*: «Contenido digital» / «Contenido en el juego».
   - **Precios y disponibilidad:**
     - *Precio base*: el nivel más cercano en dólares (unos **3,99 USD** el Fundador, **1,99 USD** los Trajes y **0,99 USD** las cajas);
     - en **México**, cambia el precio de mercado a **79 / 39 / 19 MXN**.
   - **Fichas de Store (Español):**
     - *Título*: «Pack Fundador», «Trajes premium» o «5 cajas de suministros».
     - *Descripción*: la de la columna «Qué da». El icono es opcional; si lo pide, usa `web/icons/icon-512.png`.
5. **Enviar a la Store.** Cada complemento pasa su propia certificación, normalmente en horas o pocos días.

## Paso 3 · Actualizar la ficha del juego (nuevo envío del juego)
Partner Center → el juego → **Iniciar envío** (se copia el anterior). Cambia solo esto:
1. **Clasificación por edades** → *Editar* el cuestionario IARC → en **compras digitales / compras dentro del juego**, responde **Sí**.
2. **Fichas de Store → Español:** quita «y sin compras» de la descripción y de las características. En `TEXTOS_FICHA_MICROSOFT.md` tienes los textos ya cambiados: «Gratis, sin anuncios y con compras opcionales».
3. **Paquetes:** no hace falta subir otro paquete. Las compras funcionan con el que ya tienes, porque el juego se carga desde la web.
4. **Enviar a la Store.**

## Paso 4 · Comprobarlo (cuando los complementos estén publicados)
1. En tu PC, abre **Último Refugio** desde el menú Inicio (la app de la Store, no el navegador).
2. **Pausa → Tienda** debe mostrar «TIENDA · MICROSOFT STORE» con los tres paquetes y sus precios.
3. Compra **5 cajas** (19 MXN): se abre la ventana de pago de Microsoft y, al terminar, tienes +5 cajas.
4. Si quieres, pide el reembolso en *account.microsoft.com → Pagos y facturación → Historial de pedidos*.
5. **Restaurar compras** (abajo en la tienda) recupera el Fundador y los Trajes en otro PC con la misma cuenta.

Si los precios no aparecen o sale «No se pudo completar la compra», mándame una captura.

---

### Cómo funciona por dentro (por si te lo preguntan)
- Usa la **Digital Goods API** y **Payment Request** de Microsoft Edge con el método de pago `https://store.microsoft.com/billing`. Es el sistema oficial de Microsoft para cobrar en juegos web de su tienda.
- Las **cajas** se entregan y se marcan como usadas («consumir»). Si la app se cierra justo después de pagar, al volver a abrirla se entregan **una sola vez**, porque el juego recuerda qué compras ya entregó.
- Las compras de **Android y PC son independientes**: el juego no tiene cuentas de usuario que las unan.
