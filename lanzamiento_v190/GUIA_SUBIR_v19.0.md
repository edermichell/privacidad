# Lanzar la v19.0 «Armas que avisan» · paso a paso

**Qué subes:** la app **19.0** (versionCode **180**) a Google Play. **Sube la 19.0 en lugar de la 18.9 o anteriores:** las incluye. Los AAB anteriores ya no hacen falta.

> Firma: la de siempre, tu llave **`ultimo_refugio_subida.jks`** (alias `upload`).

**Tiempo:** ~30 min de trabajo tuyo + la revisión de Google.

## Archivos de esta carpeta
| Archivo | Para qué |
|---|---|
| `UltimoRefugio_19.0_180_SIN_FIRMA.aab` | La app ya compilada: solo falta firmarla (paso 1) |
| `UltimoRefugio_AndroidStudio_v19.0.zip` | El proyecto, por si prefieres compilar en Android Studio |
| `NOVEDADES_PLAY_v19.0.txt` | Texto de «Novedades» (español e inglés, menos de 500 caracteres) |
| `UltimoRefugio_Servidor_Tailscale.zip` | Kit del servidor con el juego 19.0 (paso 5) |
| `correo_testers_v190/` | Correo para testers |
| `CAMBIOS_v18.9_a_v19.0.md` · `RESULTADO_PRUEBAS_v19.0.txt` | Qué cambió y cómo se probó |

---

## Paso 1 · Firmar el AAB (2 min)
1. Pon en la misma carpeta `UltimoRefugio_19.0_180_SIN_FIRMA.aab` y `ultimo_refugio_subida.jks`.
2. En esa carpeta: clic derecho → **Abrir en Terminal** y pega (una sola línea):
   ```
   & "C:\Program Files\Android\Android Studio\jbr\bin\jarsigner.exe" -sigalg SHA256withRSA -digestalg SHA-256 -keystore ultimo_refugio_subida.jks -signedjar UltimoRefugio_19.0_180.aab UltimoRefugio_19.0_180_SIN_FIRMA.aab upload
   ```
3. Escribe la contraseña de la llave. No se ve mientras escribes.
4. Se crea **`UltimoRefugio_19.0_180.aab`**: ese es el que subes.

*(Con Android Studio, como siempre: Build ▸ Generate Signed Bundle / APK ▸ Android App Bundle ▸ `ultimo_refugio_subida.jks` ▸ release.)*

## Paso 2 · Probar en tu teléfono (10 min)
1. El juego abre; en **NOVEDADES**, la primera entrada es la **19.0 «Armas que avisan»**.
2. **Armas:** pelea con un arma gastada (el porcentaje aparece bajo las barras, junto a su nombre).
   - Al llegar al **20 %** sale un aviso y el nombre se pone **rojo**.
   - Si se rompe y llevas otra arma en la mochila, **la saca sola** («Sacas tu…»).
3. **Logros:** ya no salen encima de la mochila ni del menú de construir; aparecen al cerrarlos. En el teléfono son más pequeños.
4. **Construir:** los iconos de la valla, el saco de dormir y la cama se ven grandes, como los demás.
5. **Guarda, cierra el juego y vuelve a entrar:** las personas cercanas deben llevar la misma ropa que antes.

## Paso 3 · Subir a Play Console (10 min)
1. Play Console → **Crear versión** (en **producción** o en **prueba cerrada**, la que uses).
2. Sube **`UltimoRefugio_19.0_180.aab`**. Nombre: **19.0 (180)**.
3. Pega los dos bloques de `NOVEDADES_PLAY_v19.0.txt`.
4. **Siguiente → Guardar → Enviar a revisión.** Si sale algún aviso rojo, mándame captura.

## Paso 4 · Edición PC (Microsoft Store)
No tienes que hacer nada: yo subo la 19.0 al repo `ultimo-refugio` y los PC la reciben solos al abrir el juego.

## Paso 5 · Actualizar el servidor de tu PC (5 min)
> El código del servidor **no cambia** esta vez; solo el juego que usan las salas (`juego\index.html`). Actualízalo para que las salas también conserven la ropa de las personas al cargar.
1. Cierra el servidor (ventana de `INICIAR_SERVIDOR.bat` → Ctrl+C).
2. Del zip `UltimoRefugio_Servidor_Tailscale.zip`, copia **encima** solo `juego\index.html`. **No pises tu `config.json`** ni la carpeta `datos`.
   - Si no actualizaste a la 18.9, copia también `servidor.js`, `srv_layer.js` y `LEEME_SERVIDOR.md`.
3. Arranca el servidor.
4. Opcional, para avisar a todos: en `config.json`, `"appUltima": { "codigo": 180, "version": "19.0", "notas": ["Tu arma avisa antes de romperse y, si se rompe, sacas la de repuesto", "Las personas ya no cambian de ropa al cargar", "Los logros no tapan la mochila ni las peleas", "Vuelves a tu sitio aunque salgas junto a un árbol", "Juega con mando (Xbox o genérico)"] }`.

## Paso 6 · Pendientes tuyos (si aún no los hiciste)
- **Unity:** Play Console → **Configuración de la ficha → Información de contacto → Sitio web**: `https://edermichell.github.io/`. Así Unity encuentra tu `app-ads.txt`.
- **Compras en PC:** sigue `microsoft_store/GUIA_COMPRAS_MICROSOFT_STORE.md` (perfil de pagos y crear los 3 complementos).
