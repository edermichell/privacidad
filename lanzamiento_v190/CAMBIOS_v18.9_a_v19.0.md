# v19.0 «Armas que avisan» · qué cambió y cómo se probó

Para esta versión jugué la 18.9 de varias formas para buscar errores:
- **Partida normal con capturas** en teléfono y PC: menú, mochila, fabricar, construir, mapa, pelea, noche con lluvia, diálogo y muerte.
- **Un bot** jugó unos 3 días de juego en cada uno de tres mundos. Comprobaba en cada paso que nadie atravesara paredes, que no hubiera valores inválidos y que los objetos de la mochila estuvieran bien.
- **Ida y vuelta del guardado:** juego, guardo, cargo en otra página, vuelvo a guardar y comparo las dos partidas guardadas, sistema por sistema. Probé construcciones, cultivos, perro, coche, muebles con objetos y compañeros.
- **Capturas** de las cuatro estaciones, amanecer, atardecer, tormenta y noche dentro de una casa.
- **Perfil de rendimiento** en un móvil lento simulado (CPU ×4) con horda, noche y lluvia.

## Errores encontrados y arreglados
1. **Las personas cambiaban de ropa al cargar la partida.** Al guardar no se apunta lo que una persona *no* lleva, por ejemplo «sin gorra». Al cargar, el juego la recrea y le pone ropa al azar. Así, alguien sin gorra ni chaqueta podía aparecer con ellas después de cargar. A una superviviente (Paty) le apareció una gorra roja; a «El Mudo», chaqueta y botas.
   - Ahora, al recrear a una persona, se quita lo que no traía.
   - Pasaba lo mismo con los **compañeros que vuelven de buscar suministros**. También está arreglado.

## Mejoras
2. **Armas que avisan.** Antes el arma solo avisaba al romperse («Tu machete se rompió») y te quedabas a puñetazos en plena pelea.
   - **Al 20 %** sale un aviso, una sola vez. Te recuerda que puedes repararla con cinta si la llevas, y el nombre del arma en el panel se pone **rojo**. Si la reparas por encima del 35 % y vuelve a gastarse, avisa de nuevo.
   - **Si se rompe**, el personaje saca solo **la mejor arma de repuesto** que lleve:
     - si era cuerpo a cuerpo, la de más daño cuerpo a cuerpo;
     - si era de fuego, otra de fuego **con munición**; si no hay ninguna, una cuerpo a cuerpo.
   - Si **sueltas o guardas el arma a propósito**, no se equipa otra sola.
3. **Logros que no estorban.** Antes se quedaban 3,6 s en el centro, encima de la mochila, del menú de construir o de la pelea.
   - Ahora **esperan a que cierres la ventana abierta** (como mucho 60 s).
   - En pantallas bajas (teléfono) son **más pequeños** y están un poco más abajo.
   - Si empieza una pelea mientras se ven, **se atenúan**.
4. **Iconos de Construir.** La valla, el saco de dormir y la cama salían diminutos porque su dibujo tenía mucho espacio vacío. Ahora se recortan al dibujo y todos llenan la tarjeta igual.

## Lo que salió bien (sin cambios)
- **Bot, 3 mundos × ~3 días de juego:** 0 errores; nadie atraviesa paredes y no hay valores inválidos.
- **Guardado:** el perro (nombre y vínculo), el coche (daño y gasolina), los cultivos, las construcciones, el inventario y los compañeros se guardan bien.
- **Que se guarden solo las personas cercanas** está hecho así a propósito: las lejanas se vuelven a generar.
- **Tutorial, estaciones, tormentas y noche:** sin fallos visuales.
- **Rendimiento:** en las peleas grandes, casi todo el tiempo se va en pintar la pantalla. Lo que se podía optimizar del lado del juego ya se hizo en versiones anteriores, así que esta versión no toca el rendimiento.

## Qué no cambia
- **Servidor:** no cambia su código, solo el juego que usa (`juego/index.html` 19.0). Conviene actualizarlo para que las salas también conserven la ropa de las personas.
- **Java, permisos y política de privacidad:** sin cambios.
- **Edición PC:** recibe la 19.0 sola.

## Pruebas
- `prueba_v190.js`, **14 comprobaciones**:
  - ropa de las personas en 6 cargas seguidas;
  - compañero que vuelve (20 veces);
  - aviso al 21 % (no avisa) y al 20 % (avisa una vez y el nombre se pone rojo), y nuevo aviso tras reparar;
  - el machete se rompe en pelea real y saca el bate (no la pistola);
  - la pistola se rompe y saca el revólver, que tiene balas;
  - soltar o guardar el arma no equipa otra;
  - el logro espera con la mochila abierta, sale al cerrarla y es más pequeño en el teléfono;
  - iconos de Construir (valla, saco, banca, pared, cama);
  - sin errores de página.

  Con la 18.9 fallan 9 de las 14, así que la prueba detecta lo que se arregló.
- **Regresión:** las pruebas de las versiones anteriores, de cliente y de servidor. Resultado en `RESULTADO_PRUEBAS_v19.0.txt`.
