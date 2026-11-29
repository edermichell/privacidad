# v18.7 «Mando completo» · qué cambió y cómo se probó

Pediste controles para mando de Xbox o genérico, en PC y Android. La 18.6 ya hacía que el mando funcionara **jugando**, pero quedaban tres huecos grandes:

1. **Los menús no se podían usar con el mando.** El menú principal, Ajustes, la pausa, la mochila, fabricar, el mapa, los diálogos, la pantalla de muerte… solo con ratón o tocando. Con solo un mando no se podía ni empezar una partida.
2. **En Android el mando no funcionaba en absoluto.** La app usa un navegador interno (WebView) que no trae la «API Gamepad» de los navegadores. Además, en algunos mandos el botón **B** hace de «Atrás» y cerraba el juego.
3. **En pausa, Start no quitaba la pausa** (fallo de la 18.6), porque el juego deja de leer el mando mientras está en pausa.

## Cambios
### Menús y ventanas con el mando (PC y Android)
- Un **recuadro naranja** marca la opción elegida. Con la **cruceta** o el **stick izquierdo** te mueves hacia la opción más cercana en esa dirección; al mantener pulsado, se repite.
- **A** acepta, **B** vuelve (como la tecla Esc) y el **stick derecho** desplaza textos largos (ayuda, novedades, listas).
- Funciona en **cualquier ventana**, sin programarla una a una: el juego busca los botones visibles que están delante (los que tapa una ventana superior no cuentan).
- Se activa solo si hay un menú o una ventana delante. **Jugando, el mando sigue moviendo al personaje.** Mientras hay una ventana abierta, el personaje no recibe el mando (no ataca ni anda por detrás).
- Al usar el ratón o tocar la pantalla, el recuadro desaparece.
- **Start** abre y cierra la pausa (arreglado).

### Construir con el mando
- **A** coloca (como antes), **X** gira y **B** sale. Antes, construyendo, B rodaba y X recargaba.

### Android: mando Bluetooth o USB (cambio en Java, `MainActivity.java`)
- La app lee los botones, sticks, gatillos y cruceta del mando (eventos de Android) y el juego los consulta en cada cuadro (`AndroidMonet.pad()`), como si fuera un mando de navegador. Así funciona todo lo anterior: jugar, forcejear, menús…
- Los botones del mando los gestiona la app: **B ya no actúa como «Atrás»**, así que no cierra el juego.
- Mientras usas el mando **se ocultan los botones táctiles**; vuelven al tocar la pantalla.
- Si desconectas el mando, el juego lo nota en menos de 2 s.

### Detalles
- El aviso de «usar» dice **«[A] · Abrir puerta»** cuando juegas con mando (antes «E ·» o «USAR ·»).
- **Vibración del mando** en golpes y agarrones, si el mando lo admite (Xbox en PC; en Android sigue vibrando el teléfono).
- **Ajustes → Controles:** nueva línea «Mando en menús» y «Construir».

## Qué no cambia
- **Pantalla táctil, teclado y ratón:** igual. **Servidor:** sin cambios (solo el juego que usa).
- **Permisos y política de privacidad:** sin cambios. Leer el mando no necesita permisos.

## Pruebas
**`prueba_v187.js`** (simula un mando estándar en PC y el puente de Android): **21 de 21** correctas.
- **Menú:** detecta el mando; aparece el recuadro; la cruceta cambia de opción; dentro de Ajustes el recuadro no se escapa a lo que hay detrás; B cierra Ajustes; con la cruceta se llega a NUEVA PARTIDA y **A empieza la partida**.
- **Jugando:**
  - sin ventanas no hay recuadro;
  - la cruceta arriba abre la mochila y el recuadro se mueve dentro; B la cierra;
  - **Start pausa y quita la pausa**;
  - **construyendo, B sale y no rueda**.
- **Muerte:** el recuadro va a la pantalla de muerte.
- **Vibración y ratón:** el mando vibra; al usar el ratón desaparece el recuadro.
- **Android (simulado):**
  - el juego ve el mando que lee la app y la cruceta mueve el recuadro en el menú;
  - **los botones táctiles se ocultan con el mando y vuelven al tocar**;
  - al desconectarlo, el juego lo nota.
- Sin errores de página.

**Compilación Android:** el código Java nuevo compila; el AAB se generó sin errores.

**No probado con un mando real:** aquí no hay mandos físicos ni teléfono. El código Java sigue la documentación de Android para mandos (eventos de teclas y de ejes). Algunos mandos genéricos ponen el stick derecho o los gatillos en ejes distintos; si alguno no responde, dime el modelo y lo ajusto.

**Regresión completa:** en `RESULTADO_PRUEBAS_v18.7.txt`.
