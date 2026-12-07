# v19.1 «Fabricar en serie» · qué cambió y cómo se probó

Para esta versión jugué la 19.0 en el teléfono (pantalla de 915×412) y en el PC, buscando errores y cosas pesadas de hacer:
- **Partida completa con capturas:** menú, mochila, fabricar, construir, mapa, pelea, noche con lluvia, diálogo y muerte.
- **Todas las recetas, una por una (55):** a cada una le di justo los materiales y la herramienta. Comprobé que se puede fabricar, que salen los objetos y que se gastan los materiales. **Las 55 funcionan.**
- **De dónde sale cada objeto:** revisé que todo lo que piden las recetas y las construcciones se pueda encontrar, comprar o fabricar. No falta nada.
- **Comercio:** no hay forma de ganar tapones comprando y vendiendo lo mismo.

## Errores encontrados y arreglados
1. **El tutorial te volvía a pedir lo que ya habías hecho.** Los pasos van en orden. Si abrías la mochila antes de recoger tu primer objeto, al llegar a «Revisa tu mochila» te lo pedía otra vez. Pasaba igual con Fabricar y Construir.
   - Ahora el juego recuerda que ya lo hiciste y el paso se da por hecho al llegar.
2. **«Come o bebe» podía no completarse nunca.** Solo contaba si el hambre o la sed bajaban por debajo de las del principio de la partida. Como suben con el tiempo, si comías ya con hambre no contaba.
   - Ahora cuenta cualquier comida o bebida.
3. **Textos en plural mal puestos.** Al morir salía «Sobreviviste 0 días y 14 horas · 1 zombis eliminados».
   - Ahora dice «Sobreviviste 14 horas · 1 zombi eliminado».
   - Corregido también en el récord del menú, en el texto para compartir y en «zombis a la vista».

## Mejoras
4. **Fabricar en serie.** Antes cada pulsación hacía **una** unidad: para 10 vendas había que pulsar, esperar la barra y volver a pulsar diez veces.
   - Cuando tienes material para varias, junto a «Fabricar» salen **«×5»** y **«Todos (N)»**.
   - El personaje fabrica una tras otra y la barra cuenta **«Fabricando… 2/5»**. Al final sale un solo mensaje: «Fabricaste: Vendaje casero ×5».
   - Se para solo si **te mueves**, si **te golpean**, si te quedas **sin materiales** o si te **alejas de la mesa**. También con el botón **«Parar»**, que sustituye a los otros mientras fabricas.
5. **En la fogata, cocinas todo de una vez.** Antes cada pulsación de USAR hervía una botella o asaba un trozo de carne.
   - Ahora sigue sola con lo siguiente: primero el agua sucia, luego la carne y el pescado crudos.
   - La barra dice cuántos quedan, por ejemplo «Hirviendo agua… (quedan 4)». Si te mueves o te golpean, se para.

## Qué no cambia
- **Servidor:** su código no cambia; solo el juego que usa (`juego/index.html` 19.1).
- **Java, permisos y política de privacidad:** sin cambios.
- **Edición PC:** recibe la 19.1 sola.

## Pruebas
- `prueba_v191.js`, **20 comprobaciones**:
  - con 14 trapos salen «×5» y «Todos (7)»;
  - «×5» hace 5 vendajes y deja 4 trapos; «Todos» gasta todo;
  - la barra dice «Fabricando… 1/5» y el botón «Parar»;
  - se para al moverse, con «Parar» y cuando la barra se corta por un golpe;
  - con material para una sola unidad, solo está «Fabricar», que sigue igual;
  - un solo mensaje al terminar;
  - tutorial: la mochila abierta antes de tiempo cuenta al llegar al paso, y beber con sed completa «Come o bebe»;
  - fogata: una pulsación hierve 2 aguas y asa 2 carnes y 1 pescado; moverse la corta;
  - pantalla de muerte en singular y en plural;
  - sin errores de página.

  Con la 19.0 fallan 11 de las 20, así que la prueba detecta lo que se cambió.
- **Recetas:** las 55 se fabrican bien (`prueba_recetas.js`).
- **Regresión:** las pruebas de las versiones anteriores, de cliente y de servidor. Resultado en `RESULTADO_PRUEBAS_v19.1.txt`.
