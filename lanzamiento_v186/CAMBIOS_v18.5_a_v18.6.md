# v18.6 «Mando y ratón» · qué cambió y cómo se probó

Con la edición PC en Microsoft Store, revisé cómo se juega con mando y con ratón. Había un fallo serio: **con mando no había forma de soltarse de un agarrón**. El forcejeo solo escuchaba la pantalla táctil, el teclado y el ratón, y los botones del mando no generan esos eventos. A los ~2 s, el zombi siempre te mordía.

## Cambios
### Mando (PC y Android con mando Bluetooth)
1. **Agarrón:** cualquier botón del mando cuenta como forcejeo, salvo Start, que pausa. Con «Forcejeo fácil», basta con **mantener** un botón pulsado. Mientras te agarran, los botones no hacen nada más (no abren la mochila, no atacan).
2. **B = rodar.** Antes el mando no tenía rodar, una de las mecánicas clave para esquivar. B sigue cerrando paneles cuando hay uno abierto.
3. **LT = correr.** Antes LT atacaba, igual que RT y RB. Ahora RT/RB atacan y LT o R3 corren.
4. **Stick derecho = apuntar,** igual que el ratón: el personaje mira hacia donde empujas. Al soltarlo, vuelve a mirar hacia donde camina.
5. **Ajustes → Controles** explica el mando, y al conectarlo sale un consejo con los botones (una vez).

### Ratón y teclado
6. **Rueda = cambiar de arma** durante la partida: abajo la siguiente, arriba la anterior. Sobre el mapa sigue haciendo zoom.
7. **Textos según lo último que usaste:**
   - El aviso del agarrón dice «Pulsa botones del mando», «Pulsa teclas o haz clic» o «Toca la pantalla».
   - Con ratón y teclado, el mapa, las marcas, la mochila y dormir dicen «haz clic» o «pulsa una tecla» en vez de «toca».

### Edición PC
- La 18.6 también va a la edición PC (`microsoft_store/web`, repo `ultimo-refugio`). Al abrir el juego, los PC la reciben solos.

## Qué no cambia
- **Pantalla táctil:** todo igual.
- **Teclado:** las teclas son las mismas; se añade la rueda.
- **Servidor:** sin cambios, salvo el juego que usa (`juego/index.html` 18.6).
- **Java, permisos y política de privacidad:** sin cambios.

## Pruebas
**`prueba_v186.js`** simula un mando estándar (botones y sticks), la rueda y un PC sin pantalla táctil. Resultado: **15 de 15**:
- el juego detecta el mando;
- un zombi agarra y **con botones del mando te sueltas**;
- el aviso pasa a decir «botones del mando»;
- con Forcejeo fácil, **mantener un botón** suelta;
- **B rueda**; **LT corre y no ataca**; **RT ataca**;
- el **stick derecho** orienta al personaje, y al soltarlo vuelve a mirar hacia donde camina;
- la **rueda** pasa a la siguiente arma y vuelve a la anterior (hasta «puños»);
- sin pantalla táctil, dormir y el mapa no dicen «toca»;
- Ajustes explica el mando;
- con `PC186.off` todo funciona como antes;
- sin errores de página.

**Edición PC (`testpc.js`):** se repite la prueba de la edición sin anuncios ni compras, con la versión 18.6.

**Regresión completa:** todas las pruebas de versiones anteriores (cliente y servidor). Resultado en `RESULTADO_PRUEBAS_v18.6.txt`.
