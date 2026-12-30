# dont-scroll

[English](README.md)

Una extensión de Chrome que cuenta los posts que pasas, cierra la pestaña cuando llegas a tu límite y no te deja volver a abrir la web durante un rato.

Funciona con X, LinkedIn, Instagram, Facebook, TikTok, YouTube, Reddit y Threads. X y LinkedIn vienen activadas.

## Cómo funciona

- Un contador pequeño muestra `7/15 posts` mientras haces scroll. El límite lo eliges tú, de 1 a 50. Todas las pestañas abiertas de una misma red comparten contador. En Reddit y Facebook, abrir un post para leerlo no suma.
- Al llegar, un popup te explica por qué ha salido, cuántos posts y minutos llevas y cuándo podrás volver. La pestaña se cierra 20 segundos después.
- Cada red tiene su propia espera (30 minutos por defecto), que cuenta desde que la abres. Si vuelves antes, la pestaña se cierra.
- Recargar, o abrir un post en otra pestaña mientras sigues dentro, no cuenta como volver a abrir.
- Los mensajes y las notificaciones siguen abiertos, igual que los vídeos sueltos de YouTube.
- `Alt+S` marca un post como útil y pone el contador a cero; `Alt+N`, como no útil. Con cinco de cada, un pequeño clasificador local empieza a reconocer posts parecidos.

Es un empujón, no un candado: siempre puedes desactivar la extensión. No afecta a las apps del móvil.

## Instalación

1. Descarga este repositorio (Code → Download ZIP) y descomprímelo.
2. Abre `chrome://extensions` y activa el modo de desarrollador.
3. Pulsa "Cargar descomprimida" y elige la carpeta `extension`.
4. Lee y acepta el aviso de privacidad en la pestaña que se abre.

Necesita Chrome 123 o posterior, u otro navegador Chromium de la misma versión.

## Privacidad

Sin servidores, sin analítica y sin peticiones de red. Todo se queda en tu navegador, y la extensión no hace nada hasta que aceptas su aviso de privacidad. Más detalles en la [política de privacidad](PRIVACY.md).

## Desarrollo

Las instrucciones están en el [README en inglés](README.md#development). Si el contador de una red deja de moverse, lo que hay que arreglar son sus selectores en [`extension/sites.js`](extension/sites.js).

## Licencia

[MIT](LICENSE)
