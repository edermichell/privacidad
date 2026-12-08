# Lanzar la v19.2 «Lluvia con profundidad» · paso a paso

**Qué subes:** la app **19.2** (versionCode **182**) a Google Play.
- **Sube la 19.2 en lugar de la 19.1 o anteriores:** las incluye.
- Si aún no subiste la 19.1, sáltala y sube directamente esta.

> Firma: la de siempre, tu llave **`ultimo_refugio_subida.jks`** (alias `upload`).

**Tiempo:** ~30 min de trabajo tuyo + la revisión de Google.

## Archivos de esta carpeta
| Archivo | Para qué |
|---|---|
| `UltimoRefugio_19.2_182_SIN_FIRMA.aab` | La app ya compilada: solo falta firmarla (paso 1) |
| `UltimoRefugio_AndroidStudio_v19.2.zip` | El proyecto, por si prefieres compilar en Android Studio |
| `NOVEDADES_PLAY_v19.2.txt` | Texto de «Novedades» (español e inglés, menos de 500 caracteres) |
| `UltimoRefugio_Servidor_Tailscale.zip` | Kit del servidor con el juego 19.2 (paso 5) |
| `correo_testers_v192/` | Correo para testers |
| `CAMBIOS_v19.1_a_v19.2.md` · `RESULTADO_PRUEBAS_v19.2.txt` | Qué cambió y cómo se probó |

---

## Paso 1 · Firmar el AAB (2 min)
1. Pon en la misma carpeta `UltimoRefugio_19.2_182_SIN_FIRMA.aab` y `ultimo_refugio_subida.jks`.
2. En esa carpeta: clic derecho → **Abrir en Terminal** y pega (una sola línea):
   ```
   & "C:\Program Files\Android\Android Studio\jbr\bin\jarsigner.exe" -sigalg SHA256withRSA -digestalg SHA-256 -keystore ultimo_refugio_subida.jks -signedjar UltimoRefugio_19.2_182.aab UltimoRefugio_19.2_182_SIN_FIRMA.aab upload
   ```
3. Escribe la contraseña de la llave. No se ve mientras escribes.
4. Se crea **`UltimoRefugio_19.2_182.aab`**: ese es el que subes.

*(Con Android Studio, como siempre: Build ▸ Generate Signed Bundle / APK ▸ Android App Bundle ▸ `ultimo_refugio_subida.jks` ▸ release.)*

## Paso 2 · Probar en tu teléfono (10 min)
1. El juego abre. En **NOVEDADES**, la primera entrada es la **19.2 «Lluvia con profundidad»**.
2. **Lluvia:** juega hasta que llueva. Fíjate en tres cosas:
   - las gotas lejanas son finas y lentas;
   - las cercanas son largas, rápidas y más brillantes;
   - en el suelo salen salpicaduras pequeñas por toda la pantalla.
3. **Atardecer (de 17 a 20 h del juego):** el tono naranja y la neblina deben verse como siempre.
4. **Fabricar ×5 / Todos** (de la 19.1) sigue funcionando.

## Paso 3 · Subir a Play Console (10 min)
1. Play Console → **Crear versión** (en **producción** o en **prueba cerrada**, la que uses).
2. Sube **`UltimoRefugio_19.2_182.aab`**. Nombre: **19.2 (182)**.
3. Pega los dos bloques de `NOVEDADES_PLAY_v19.2.txt`.
4. **Siguiente → Guardar → Enviar a revisión.** Si sale algún aviso rojo, mándame captura.

## Paso 4 · Edición PC (Microsoft Store)
No tienes que hacer nada. Yo subo la 19.2 al repo `ultimo-refugio`, y los PC la reciben solos al abrir el juego.

## Paso 5 · Actualizar el servidor de tu PC (5 min)
> El código del servidor **no cambia**; solo el juego que usan las salas (`juego\index.html`).
1. Cierra el servidor: en la ventana de `INICIAR_SERVIDOR.bat`, pulsa Ctrl+C.
2. Del zip `UltimoRefugio_Servidor_Tailscale.zip`, copia **encima** solo `juego\index.html`. **No pises tu `config.json`** ni la carpeta `datos`.
3. Arranca el servidor.
4. *(Opcional, para avisar a todos)* En `config.json`, pon:
   ```
   "appUltima": { "codigo": 182, "version": "19.2", "notas": ["Lluvia con profundidad y salpicaduras por todo el suelo", "Fabrica varias cosas seguidas con ×5 y Todos", "En la fogata cocinas todo de una vez"] }
   ```
> Si vas a cambiar el servidor a la PC de escritorio, la guía sigue siendo `MUDAR_A_OTRA_PC.md`, dentro del zip. Haz la mudanza primero y después este paso en la PC nueva.

## Paso 6 · Pendientes tuyos (si aún no los hiciste)
- **Unity:** Play Console → **Configuración de la ficha → Información de contacto → Sitio web**: `https://edermichell.github.io/`. Así Unity encuentra tu `app-ads.txt`.
- **Compras en PC:** sigue `microsoft_store/GUIA_COMPRAS_MICROSOFT_STORE.md` (perfil de pagos y crear los 3 complementos).
