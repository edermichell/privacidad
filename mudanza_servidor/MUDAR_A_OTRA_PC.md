# Pasar el servidor de la laptop a la PC de escritorio

**Lo más importante:** la app busca el servidor en **`https://server.tail12bbaa.ts.net`**, y esa dirección va escrita dentro del juego. La PC nueva tiene que llamarse **`server`** en Tailscale. Así los jugadores entran como siempre, sin actualizar nada.

**Qué pasas de la laptop a la PC:** solo dos cosas.
- **`config.json`**: tus salas y ajustes.
- **La carpeta `datos`**: los mundos, las copias de seguridad, las licencias «Buen anfitrión», los nombres de los jugadores, los dueños de salas y los baneos.

Todo lo demás se instala nuevo desde el zip.

**Tiempo:** unos 30 minutos.

---

## Paso 1 · En la LAPTOP vieja: sacar los datos (5 min)
> Si ya no tienes la laptop, sáltate este paso. El servidor arrancará con mundos nuevos y sin licencias; mira «Si ya no tienes la laptop» al final.

1. Copia **`PREPARAR_MUDANZA.bat`** dentro de la carpeta del servidor de la laptop, junto a `servidor.js` (por ejemplo `C:\UltimoRefugioServidor`).
2. En la ventana negra del servidor pulsa **Ctrl+C** y espera a que se cierre. Así guarda los mundos.
3. Doble clic en **`PREPARAR_MUDANZA.bat`**. Crea la carpeta **`MUDANZA_SERVIDOR`**, con `config.json` y `datos` dentro.
4. Copia **`MUDANZA_SERVIDOR`** entera a una memoria USB, o a Google Drive / OneDrive.
5. Para que la laptop deje de hacer de servidor:
   - doble clic en **`QUITAR_FUNNEL.bat`**;
   - doble clic en **`QUITAR_AUTOARRANQUE.bat`**, si lo habías activado.

## Paso 2 · En la PC nueva: instalar Tailscale (5 min)
1. Descarga Tailscale de **https://tailscale.com/download** (Windows) e instálalo.
2. Inicia sesión con **la misma cuenta** que en la laptop.

## Paso 3 · Ponerle a la PC nueva el nombre `server` (3 min)
Se hace en el panel web de Tailscale: **https://login.tailscale.com/admin/machines**
1. Busca la **laptop vieja** (sale como **`server`**, equipo `HPDERUBI`). Pulsa **⋯ → Edit machine name**, desmarca *Auto-generate from OS hostname* y ponle **`laptop-vieja`**.
   *(O directamente **⋯ → Remove** si ya no la vas a usar con Tailscale.)*
2. Busca la **PC nueva**. Pulsa **⋯ → Edit machine name**, desmarca *Auto-generate from OS hostname* y ponle **`server`**.
3. En la PC nueva, pulsa **⋯ → Disable key expiry**. Así no se desconecta sola a los 6 meses.
4. Comprueba que la PC nueva ahora sale como **`server.tail12bbaa.ts.net`**.
5. *(Opcional)* La app también prueba la IP antigua **`100.70.104.87`**. Esto solo importa a quien juega con Tailscale en el móvil. Si quieres conservarla:
   - quita la laptop (**Remove**);
   - en la PC nueva, pulsa **⋯ → Edit machine IPv4** y escribe `100.70.104.87`.

## Paso 4 · En la PC nueva: instalar el servidor (10 min)
1. Descomprime **`UltimoRefugio_Servidor_Tailscale.zip`** en **`C:\UltimoRefugioServidor`**. Ábrelo desde la carpeta, no desde dentro del zip.
2. Doble clic en **`INSTALAR_WINDOWS.bat`**. Instala Node.js y los componentes del servidor. Necesita internet y Microsoft Edge, que ya viene con Windows. Si al final pide cerrar la ventana y repetirlo, hazlo.
3. Clic derecho en **`ABRIR_FIREWALL_TAILSCALE.bat`** → **Ejecutar como administrador**.

## Paso 5 · Traer tus datos (2 min)
1. Copia la carpeta **`MUDANZA_SERVIDOR`** (la de la USB) **dentro** de `C:\UltimoRefugioServidor`, junto a `servidor.js`.
2. Doble clic en **`TRAER_MUDANZA.bat`**. Pone tu `config.json` y tu carpeta `datos` en su sitio.

## Paso 6 · Publicar y encender (5 min)
1. Doble clic en **`PUBLICAR_FUNNEL.bat`**.
   - Si muestra un enlace (por ejemplo «Funnel is not enabled»), ábrelo, acepta y vuelve a ejecutarlo.
   - Al final debe mostrar **`https://server.tail12bbaa.ts.net`**.
   - Si sale otro nombre (por ejemplo `https://escritorio-xxx…`), el **Paso 3** no está bien hecho.
2. Abre `config.json` con el Bloc de notas. Comprueba que dice `"urlPublica": "https://server.tail12bbaa.ts.net"`.
3. Doble clic en **`INICIAR_SERVIDOR.bat`**. **No cierres la ventana negra.** Debe decir:
   - `Dirección pública configurada: https://server.tail12bbaa.ts.net`
   - `[http] escuchando en …:8080`
4. Doble clic en **`ABRIR_PANEL_ADMIN.bat`**: deben salir tus salas. Que aparezcan «dormida» es normal.
5. Para tenerlo encendido siempre:
   - **`EVITAR_SUSPENSION_WINDOWS.bat`**: el PC no se duerme;
   - **`AUTOARRANQUE_WINDOWS.bat`**: el servidor arranca solo al iniciar sesión.

## Paso 7 · Probar desde un móvil (2 min)
1. Apaga el Wi-Fi del móvil y usa datos móviles.
2. En el navegador del móvil, abre **https://server.tail12bbaa.ts.net/**. Debe verse la página «Último Refugio».
3. En la app: **MULTIJUGADOR** → salen tus salas → **UNIRSE**. Tus mundos deben estar como los dejaste en la laptop.
   - La primera vez la sala tarda de 5 a 30 s en despertar.

---

## Si algo falla
| Síntoma | Qué hacer |
|---|---|
| `PUBLICAR_FUNNEL.bat` muestra otra dirección, no `server.tail12bbaa.ts.net` | Repite el **Paso 3**: la laptop ya no debe llamarse `server` y la PC nueva sí. Después ejecuta `QUITAR_FUNNEL.bat` y `PUBLICAR_FUNNEL.bat` otra vez. |
| En el móvil no salen las salas | ¿Sigue abierta la ventana negra? ¿Abre `https://server.tail12bbaa.ts.net/` en el navegador del móvil? Recién cambiado el nombre, espera 5 minutos y prueba otra vez. |
| Salen las salas, pero con mundos nuevos | La carpeta `datos` no llegó. Apaga el servidor (Ctrl+C), repite el **Paso 5** y vuelve a encenderlo. |
| «FALTA EL NAVEGADOR» | Instala o actualiza Microsoft Edge. |
| La laptop y la PC encendidas a la vez | No pasa nada si la laptop ya no se llama `server` y le quitaste el Funnel (Paso 1.5). |

## Si ya no tienes la laptop
- El servidor funciona igual, pero **empieza de cero**: mundos nuevos y sin licencias ni dueños de salas.
- Las licencias «Buen anfitrión» que vendiste estaban guardadas en la laptop. Genera otras nuevas con **`GENERAR_LICENCIA.bat`** y dáselas a esos jugadores.
- Si la laptop enciende aunque esté rota, el disco sigue teniendo tus datos. Busca la carpeta del servidor (por ejemplo `C:\UltimoRefugioServidor`) y copia **`config.json`** y **`datos`**.
