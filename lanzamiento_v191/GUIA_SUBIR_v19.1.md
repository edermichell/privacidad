# Lanzar la v19.1 «Fabricar en serie» · paso a paso

**Qué subes:** la app **19.1** (versionCode **181**) a Google Play. **Sube la 19.1 en lugar de la 19.0 o anteriores:** las incluye. Los AAB anteriores ya no hacen falta.

> Firma: la de siempre, tu llave **`ultimo_refugio_subida.jks`** (alias `upload`).

**Tiempo:** ~30 min de trabajo tuyo + la revisión de Google.

## Archivos de esta carpeta
| Archivo | Para qué |
|---|---|
| `UltimoRefugio_19.1_181_SIN_FIRMA.aab` | La app ya compilada: solo falta firmarla (paso 1) |
| `UltimoRefugio_AndroidStudio_v19.1.zip` | El proyecto, por si prefieres compilar en Android Studio |
| `NOVEDADES_PLAY_v19.1.txt` | Texto de «Novedades» (español e inglés, menos de 500 caracteres) |
| `UltimoRefugio_Servidor_Tailscale.zip` | Kit del servidor con el juego 19.1 (paso 5) |
| `correo_testers_v191/` | Correo para testers |
| `CAMBIOS_v19.0_a_v19.1.md` · `RESULTADO_PRUEBAS_v19.1.txt` | Qué cambió y cómo se probó |

---

## Paso 1 · Firmar el AAB (2 min)
1. Pon en la misma carpeta `UltimoRefugio_19.1_181_SIN_FIRMA.aab` y `ultimo_refugio_subida.jks`.
2. En esa carpeta: clic derecho → **Abrir en Terminal** y pega (una sola línea):
   ```
   & "C:\Program Files\Android\Android Studio\jbr\bin\jarsigner.exe" -sigalg SHA256withRSA -digestalg SHA-256 -keystore ultimo_refugio_subida.jks -signedjar UltimoRefugio_19.1_181.aab UltimoRefugio_19.1_181_SIN_FIRMA.aab upload
   ```
3. Escribe la contraseña de la llave. No se ve mientras escribes.
4. Se crea **`UltimoRefugio_19.1_181.aab`**: ese es el que subes.

*(Con Android Studio, como siempre: Build ▸ Generate Signed Bundle / APK ▸ Android App Bundle ▸ `ultimo_refugio_subida.jks` ▸ release.)*

## Paso 2 · Probar en tu teléfono (10 min)
1. El juego abre; en **NOVEDADES**, la primera entrada es la **19.1 «Fabricar en serie»**.
2. **Fabricar:** consigue varios trapos (o rasga una sábana) y abre Fabricar → Vendaje casero.
   - Junto a «Fabricar» salen **«×5»** y **«Todos (N)»**. Pulsa uno: la barra cuenta «Fabricando… 1/5, 2/5…».
   - Prueba a moverte a mitad o a pulsar **«Parar»**: se detiene.
3. **Fogata:** con agua sucia o carne cruda en la mochila, pulsa USAR **una vez** junto a una fogata encendida. Hierve y asa todo seguido; la barra dice cuántos quedan. Con varias botellas vacías junto a un estanque o un barril con agua, también se llenan todas de una vez.
4. **Muere a propósito** al principio de una partida: la pantalla debe decir, por ejemplo, «Sobreviviste 3 horas · 1 zombi eliminado» (sin «0 días» y en singular).

## Paso 3 · Subir a Play Console (10 min)
1. Play Console → **Crear versión** (en **producción** o en **prueba cerrada**, la que uses).
2. Sube **`UltimoRefugio_19.1_181.aab`**. Nombre: **19.1 (181)**.
3. Pega los dos bloques de `NOVEDADES_PLAY_v19.1.txt`.
4. **Siguiente → Guardar → Enviar a revisión.** Si sale algún aviso rojo, mándame captura.

## Paso 4 · Edición PC (Microsoft Store)
No tienes que hacer nada: yo subo la 19.1 al repo `ultimo-refugio` y los PC la reciben solos al abrir el juego.

## Paso 5 · Actualizar el servidor de tu PC (5 min)
> El código del servidor **no cambia**; solo el juego que usan las salas (`juego\index.html`).
1. Cierra el servidor (ventana de `INICIAR_SERVIDOR.bat` → Ctrl+C).
2. Del zip `UltimoRefugio_Servidor_Tailscale.zip`, copia **encima** solo `juego\index.html`. **No pises tu `config.json`** ni la carpeta `datos`.
   - Si no actualizaste a la 18.9, copia también `servidor.js`, `srv_layer.js` y `LEEME_SERVIDOR.md`.
3. Arranca el servidor.
4. Opcional, para avisar a todos: en `config.json`, `"appUltima": { "codigo": 181, "version": "19.1", "notas": ["Fabrica varias cosas seguidas con ×5 y Todos", "En la fogata cocinas todo de una vez", "Tu arma avisa antes de romperse y sacas la de repuesto", "Las personas ya no cambian de ropa al cargar"] }`.

## Paso 6 · Pendientes tuyos (si aún no los hiciste)
- **Unity:** Play Console → **Configuración de la ficha → Información de contacto → Sitio web**: `https://edermichell.github.io/`. Así Unity encuentra tu `app-ads.txt`.
- **Compras en PC:** sigue `microsoft_store/GUIA_COMPRAS_MICROSOFT_STORE.md` (perfil de pagos y crear los 3 complementos).
