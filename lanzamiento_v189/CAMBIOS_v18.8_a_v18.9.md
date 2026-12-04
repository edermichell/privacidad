# v18.9 «Menos memoria y vuelta a tu sitio» · qué cambió y cómo se probó

## 1. Error real encontrado y arreglado (servidor): volver lejos de tu sitio
**Cómo lo encontré:** una prueba de la sala PvP fallaba de vez en cuando desde hacía varias versiones. Al volver a entrar, el jugador aparecía en un punto cualquiera del mapa. La repetí 5 veces preguntando al servidor por qué elegía ese punto. En los fallos, el servidor había elegido el **punto de inicio** en vez de la **última posición**, aunque el personaje estaba bien guardado.

**La causa:**
- El jugador puede pegarse al tronco de un **árbol** y pisar el borde de su casilla: el juego le deja, porque el árbol choca con un círculo y no con la casilla entera.
- El servidor, en cambio, considera **toda** la casilla del árbol como ocupada. Eso provocaba dos fallos:
  1. Al salir, **no guardaba la posición más reciente**.
  2. Al volver, como «ese sitio no está libre», **te mandaba al inicio** (sala cooperativa) **o a un punto al azar** (sala PvP).
- Pasaba en parques, campo y bosques, y también en un umbral de puerta que luego se cierra. Afectaba a **cualquier jugador**, no solo a los tramposos.

**El arreglo** (`servidor_tailscale/srv_layer.js`): si el sitio guardado no está libre, el jugador aparece en la **casilla libre más cercana** (hasta 3 casillas). Al salir pegado a un árbol, se guarda esa casilla libre.

**Prueba nueva `prueba_arbol_servidor_v189.js`** (sala PvP y cooperativa):
- Aparecer con la posición guardada junto a un árbol.
- Guardar al salir pegado al árbol.
- De punta a punta: el jugador se pega a un árbol, se va y vuelve.

| Servidor | Resultado |
|---|---|
| Anterior | **falla**: reaparecía a ~190 casillas, por «inicio» |
| Nuevo | **pasa**, en las dos salas |

## 2. Optimización: dibujos de personajes recortados (memoria)
- Cada persona o zombi se guardaba en un cuadro de 56×56 (×resolución), pero la figura solo ocupa ~12 %. Ahora se recorta a la figura y se corrige su punto de apoyo.
  - **Se dibuja exactamente igual:** comparé la escena píxel a píxel, con y sin recorte, y sale idéntica.
  - **La caché ocupa unas 7 veces menos memoria:** 0,24 MB frente a 1,63 MB en la escena de prueba. En una partida con hordas, de ~44 MB a ~6–7 MB.
- Las tres vistas de interfaz que usan el cuadro completo reciben una copia completa y se ven igual (comprobado píxel a píxel): retrato de diálogo, vista previa del menú y retrato de la mochila.
- **Fluidez:** la primera versión del recorte leía los píxeles de cada dibujo nuevo y **iba más lenta**: 18 ms por imagen frente a 11–15 ms con 45 zombis. Lo detecté midiendo y lo rehice: ahora los bordes se anotan durante el sombreado, que ya recorría esos píxeles. En 3 mediciones alternas, la diferencia queda **dentro del ruido**. Es decir: **mismo coste de dibujo y mucha menos memoria**. En un teléfono con poca memoria, eso es lo que evita que Android cierre el juego.

## 3. Jugar en busca de errores
- El bot explorador jugó más de 2 días de juego en dos mundos (~3.200 acciones: pelear, construir, conducir, dormir, guardar…): **0 errores internos y 0 errores de página**.

## Pruebas
- **`prueba_v189.js`:** 6 de 6 (escena idéntica píxel a píxel, caché recortada, retratos iguales, sin errores).
- **`prueba_arbol_servidor_v189.js`:** 3 de 3 en las dos salas.
- **Regresión completa:** en `RESULTADO_PRUEBAS_v18.9.txt`.
