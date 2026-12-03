# v18.8 «Pantalla despejada» · qué cambió y cómo se probó

Pediste jugarlo y buscar mejoras de gráficos, rendimiento e interfaz. Jugué como un jugador nuevo, en el tamaño de un teléfono (915×412) y en el de un PC (1366×768): menú, partida nueva, explorar, saquear, cada panel, pelea, noche con lluvia, pausa, ajustes y muerte. Revisé las capturas una a una y perfilé la CPU en la escena más dura.

## Qué encontré
1. **El problema más visible (teléfono): en plena pelea, el texto tapaba la acción.** Con el personaje rodeado de zombis se juntaban:
   - el tutorial, arriba en el centro, encima del personaje;
   - 2 o 3 avisos a la izquierda;
   - el cartel de **logro**, justo debajo del personaje.
   
   Medio centro de la pantalla quedaba tapado (ver `antes_despues_combate.jpg`).
2. **Fabricar (teléfono):** los nombres de las mesas de trabajo se cortaban («Banco de ca…», «Cocina de l…»), y no se notaba que las pestañas se pueden deslizar («Material 3…»).
3. **Rendimiento** (45 zombis, noche con lluvia, CPU frenada 4×):
   - Más de la mitad del tiempo es el navegador pintando. En un teléfono con tarjeta gráfica pesa menos y no se reduce sin bajar la calidad.
   - Del código del juego, lo más caro es crear dibujos de personajes nuevos (~5 %). La caché acierta el 98 % de las veces y no está llena: lo que se crea son poses nuevas al herir a los zombis.
   - Al crear cada dibujo, el juego leía la memoria del navegador, una lectura lenta. Eso sí se puede evitar.
4. **PC (1366×768):** los paneles se ven bien y no encontré fallos.

## Cambios
1. **Pantalla despejada en combate.** Si un zombi te persigue cerca (menos de 7 casillas) o te agarra:
   - el tutorial se reduce a su título;
   - los avisos se atenúan, salvo los de peligro (rojos);
   - los **logros esperan** a que termine la pelea (como mucho 25 s).
   
   Al estar 2,5 s a salvo, todo vuelve a la normalidad.
2. **Como mucho 2 avisos a la vez en pantallas bajas** (teléfono en horizontal); antes, 4.
3. **Fabricar:** los nombres de las mesas se leen completos, y las pestañas que no caben se marcan con un degradado a la derecha.
4. **Rendimiento:** el tamaño máximo de la caché de dibujos se calcula cada 2 s, no cada vez que se crea un dibujo.

## Descartado a propósito
- **Recortar los dibujos de personajes a su contenido.** Solo ocupan el 12,5 % de su cuadro, así que se ahorraría mucha memoria: ~44 → ~6 MB. Pero el retrato de los diálogos, la vista previa y varios efectos dependen del tamaño exacto del cuadro. Es un cambio delicado que no mejora la fluidez; lo dejo para una versión dedicada si hay cierres por memoria en teléfonos modestos.

## Pruebas
**`prueba_v188.js`:** 13 de 13.
- Sin peligro, el tutorial se ve completo.
- Con un zombi persiguiendo, se reduce a su título; los avisos normales se atenúan y los de peligro no.
- Un logro en plena pelea espera, y sale al terminar; el tutorial vuelve completo.
- Un agarrón también despeja la pantalla.
- Con el teléfono en horizontal, como mucho 2 avisos.
- Fabricar: nombres sin cortar y pestañas marcadas.
- La caché ya no lee la memoria en cada dibujo.
- `UI188.off` deja todo como antes. Sin errores.

**Regresión completa:** en `RESULTADO_PRUEBAS_v18.8.txt`.

## Regresión: dos fallos, ninguno de la 18.8
- **Fase 6 · B5** (pistola del uniforme de un policía muerto): ya fallaba de forma intermitente en versiones anteriores. Repetida dos veces: pasa.
- **17.8 · trampa de teletransporte en la sala PvP:** si alguien se teletransporta con una trampa y sale, al volver a veces aparece en un punto al azar, en vez de en su última posición válida. El teletransporte nunca se conserva, que es lo importante.
  - Solo afecta a quien hace la trampa; el caso normal («tras un corte vuelve donde estaba») pasa siempre.
  - Ese código del servidor es de la 17.8 y no lo toca ni la 18.7 ni la 18.8.
  - Ha fallado 1 de cada 3 o 4 veces en las últimas pasadas, y lo dejo apuntado para estudiarlo aparte.
