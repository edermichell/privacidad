# Lanzar la v18.7 «Mando completo» · paso a paso

**Qué subes:** la app **18.7** (versionCode **177**) a Google Play. **Sube la 18.7 en lugar de la 18.6 o la 18.5:** las incluye. Los AAB anteriores ya no hacen falta.

> **Esta versión cambia el código Java** (para leer el mando en Android). Si compilas en Android Studio, usa el proyecto nuevo `UltimoRefugio_AndroidStudio_v18.7.zip`.

> **Firma (importante):** Google acepta tu llave nueva **`ultimo_refugio_subida.jks`** (alias `upload`) a partir del **30 de noviembre de 2026 a las 3:28 p. m.** Antes de esa hora, Play rechaza el AAB con el error de «certificado diferente», aunque esté bien firmado. Espera a esa hora.

**Tiempo:** ~30 min de trabajo tuyo + la revisión de Google.

## Archivos de esta carpeta
| Archivo | Para qué |
|---|---|
| `UltimoRefugio_18.7_177_SIN_FIRMA.aab` | La app ya compilada: solo falta firmarla (paso 1) |
| `UltimoRefugio_AndroidStudio_v18.7.zip` | El proyecto, por si prefieres compilar en Android Studio |
| `NOVEDADES_PLAY_v18.7.txt` | Texto de «Novedades» (español e inglés, menos de 500 caracteres) |
| `UltimoRefugio_Servidor_Tailscale.zip` | Kit del servidor con el juego 18.7 (paso 5) |
| `correo_testers_v187/` | Correo para testers |
| `CAMBIOS_v18.6_a_v18.7.md` · `RESULTADO_PRUEBAS_v18.7.txt` | Qué cambió y cómo se probó |

---

## Paso 1 · Firmar el AAB (2 min)
1. Pon en la misma carpeta `UltimoRefugio_18.7_177_SIN_FIRMA.aab` y `ultimo_refugio_subida.jks`.
2. En esa carpeta: clic derecho → **Abrir en Terminal** y pega (una sola línea):
   ```
   & "C:\Program Files\Android\Android Studio\jbr\bin\jarsigner.exe" -sigalg SHA256withRSA -digestalg SHA-256 -keystore ultimo_refugio_subida.jks -signedjar UltimoRefugio_18.7_177.aab UltimoRefugio_18.7_177_SIN_FIRMA.aab upload
   ```
3. Escribe la contraseña de la llave. No se ve mientras escribes.
4. Se crea **`UltimoRefugio_18.7_177.aab`**: ese es el que subes.

*(Con Android Studio, como siempre: Build ▸ Generate Signed Bundle / APK ▸ Android App Bundle ▸ `ultimo_refugio_subida.jks` ▸ release.)*

## Paso 2 · Probar en tu teléfono (15 min, recomendable)
1. El juego abre; en **NOVEDADES**, la primera entrada es la **18.7 «Mando completo»**.
2. **Sin mando:** todo igual que antes (pantalla táctil, agarrones, consejos, historia).
3. **Con un mando** (Xbox, PlayStation o genérico, por Bluetooth o USB), conéctalo al teléfono y comprueba:
   - **En el menú:** con la cruceta o el stick se mueve un **recuadro naranja**; **A** acepta (prueba «Nueva partida»).
   - **Jugando:** stick izq. mueve, **RT** ataca, **A** usa, **B** rueda y **Start** pausa. Al usar el mando **se ocultan los botones táctiles**, y vuelven al tocar la pantalla.
   - **B no cierra el juego** (antes, en algunos mandos, B hacía de «Atrás»).
   - **Cruceta arriba** abre la mochila: el recuadro se mueve por los objetos, **A** elige y **B** cierra.
   - **Construir:** **A** coloca, **X** gira y **B** sale.
   - Deja que te **agarre un zombi**: te sueltas pulsando botones del mando.
4. Si algún botón no responde o hace otra cosa, dime el **modelo de mando** y qué botón.

## Paso 3 · Subir a Play Console (10 min)
1. Play Console → **Crear versión** (en **producción** o en **prueba cerrada**, la que uses).
2. Sube **`UltimoRefugio_18.7_177.aab`**. Nombre: **18.7 (177)**.
3. Pega los dos bloques de `NOVEDADES_PLAY_v18.7.txt`.
4. **Siguiente → Guardar → Enviar a revisión.** Si sale algún aviso rojo, mándame captura.

## Paso 4 · Edición PC (Microsoft Store)
No tienes que hacer nada: yo subo la 18.7 al repo `ultimo-refugio` y los PC la reciben solos al abrir el juego.

## Paso 5 · Actualizar el servidor de tu PC (10 min)
1. Cierra el servidor (ventana de `INICIAR_SERVIDOR.bat` → Ctrl+C) y haz una copia de la carpeta.
2. Del zip `UltimoRefugio_Servidor_Tailscale.zip`, copia **encima** solo `servidor.js`, `srv_layer.js`, `LEEME_SERVIDOR.md` y `juego\index.html`. **No pises tu `config.json`** ni la carpeta `datos`.
3. Arranca el servidor.
4. Opcional, para avisar a todos: en `config.json`, `"appUltima": { "codigo": 177, "version": "18.7", "notas": ["Juega con mando (Xbox o genérico): menús, mochila y construir", "Mando: suéltate de un agarrón con cualquier botón; B rueda, LT corre, stick derecho apunta", "Ratón: la rueda cambia de arma", "Consejos de uno en uno", "La historia avanza poco a poco: el helicóptero vuela desde el día 7"] }`.

## Paso 6 · Pendiente de Unity
En Play Console → **Configuración de la ficha → Información de contacto → Sitio web**, pon `https://edermichell.github.io/` (si aún no lo hiciste). Así Unity encuentra tu `app-ads.txt`.
