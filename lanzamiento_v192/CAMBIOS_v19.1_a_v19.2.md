# Cambios de la v19.1 a la v19.2 «Lluvia con profundidad»

## Qué medí antes de tocar nada
- **El JavaScript de cada cuadro ya era ligero.** Casi no se crean sprites nuevos con el juego en marcha: la caché funciona bien.
- **El coste está en cuánto se pinta.** Medí qué superficie pinta cada fase del dibujo, en «pantallas completas» por cuadro:

  | Escena | Total | Suelo | Luz y color |
  |---|---|---|---|
  | Día | 8,1 | 2,8 | 2,9 |
  | Noche con lluvia | 13,1 | 4,1 | 6,5 |
  | Atardecer | 12,9 | | 6,4 |

- Al amanecer y al atardecer se pintaban seguidos dos rellenos a pantalla completa: el tono naranja y la neblina.

## Rendimiento
- **Tono del atardecer y neblina en un solo relleno.** El juego calcula el color que resulta de mezclar los dos y lo pinta una sola vez. El naranja se ajusta a la gradación de color, así que el resultado es el mismo.
  - Atardecer: **de 12,9 a 11,9 pantallas por cuadro** (un 8 % menos).
  - Al mediodía y de noche no hay tono naranja, así que no cambia nada.
- **Comprobado en el mismo cuadro.** Dibujé el mismo cuadro con la fusión y sin ella. Diferencia máxima: **2 niveles de color** (de 255), por redondeo. A la vista es idéntico.
- **Un intento que descarté.** Primero metí también la viñeta (los bordes oscuros) en una imagen guardada. Así sí se pinta menos, pero cambiaba el aspecto:
  - la viñeta tiene que ir después de la niebla densa, la tormenta, la luna de sangre y los rótulos;
  - adelantada, esos efectos quedaban sin oscurecer en los bordes (hasta 25 niveles de diferencia con niebla densa).
  
  La viñeta sigue en su sitio.

## Gráficos y animación
- **Lluvia en tres capas.** Hay el mismo número de gotas que antes, repartidas así:

  | Capa | Gotas | Velocidad | Aspecto |
  |---|---|---|---|
  | Lejana | 40 % | más lenta | cortas y tenues |
  | Media | 40 % | como antes | como antes |
  | Cercana | 20 % | ~35 % más rápida | largas y brillantes; con viento se inclinan más |

  En conjunto, la lluvia ilumina la pantalla lo mismo que antes. Lo que cambia es que ahora se nota la distancia.
- **Salpicaduras por toda la pantalla.** Antes solo salían junto al personaje. Ahora aparecen salpicaduras pequeñas por todo el suelo: dos gotitas que se abren y se apagan, cada una en un sitio distinto en cada ciclo.
  - Cuestan muy poco: unos pocos puntos por cuadro.
  - Se apagan en calidad baja.
- **En invierno** sigue nevando como siempre.
- **En calidad baja** el ambiente usa el camino de siempre.

## Pruebas
- Nueva **`prueba_v192.js`**: **19/19** en 19.2, **7/19** en 19.1. En 19.1 solo pasan las que comprueban que no se rompe nada.
- La regresión completa del cliente y del servidor está en **`RESULTADO_PRUEBAS_v19.2.txt`**.
