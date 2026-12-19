[English](vite-proxy.md) · [Português](proxy-do-vite.md) · Español

# ¿Por qué no usar solo el proxy de Vite?

El proxy de Vite (`server.proxy`) y frevo están en el mismo lugar, entre el front-end y el back-end, pero resuelven problemas distintos. El proxy de Vite es una comodidad: permite que el front en `localhost:5173` hable con la API sin tropezar con CORS, e intenta interferir lo menos posible. frevo hace lo contrario: aplica plazos y límites, como un proxy de producción, y muestra qué pasó. Por ser tan transparente, el proxy de Vite esconde bugs que solo aparecen después del deploy. La última columna dice cuáles reproduce frevo:

| Comportamiento | Proxy de Vite (por defecto) | Producción (nginx, balanceador de carga) | El bug escondido | Con frevo |
| --- | --- | --- | --- | --- |
| Timeouts | Sin límite de tiempo | Corte alrededor de los 60 s | Una petición larga funciona en local y se convierte en un 504 en producción | **Lo reproduce:** 504 después de 30 s (`--timeout 60s` para imitar la producción) |
| Reutilización de conexiones | Una conexión nueva por petición | Conexiones keep-alive reutilizadas | Si el back-end cierra la conexión inactiva antes que el proxy (el `keepAliveTimeout` por defecto de Node es 5 s), surgen 502 intermitentes | **No lo reproduce:** reutiliza las conexiones, pero las abandona antes que el back-end (a los 4 s) y repite la petición cuando una se cae |
| Buffering | Deja pasar en streaming | nginx acumula la respuesta por defecto | Un SSE que en local llega evento por evento llega en bloque, o no llega, en producción | **No lo reproduce:** también deja pasar en streaming |
| Tamaño del cuerpo | Sin límite | 1 MB por defecto en nginx (`client_max_body_size`) | Una subida funciona en local y se convierte en un 413 | **Lo reproduce:** 413 por encima de 1 MB (configurable con `maxBody`) |
| Tamaño de las cabeceras | El límite de Node (16 KB) | Límites menores por campo en nginx | Las cookies o los JWT grandes se convierten en un 400 | **No lo reproduce:** su límite también es de 16 KB, con un 431 por encima |
| `Host` y `X-Forwarded-*` | El `Host` del navegador pasa intacto (`changeOrigin` lo cambia por el del back-end), y los `X-Forwarded-*` solo se envían con `xfwd` | Los envía el proxy, donde termina el TLS | El back-end cree que está en `http`: redirecciones erróneas, cookies `Secure` no enviadas y `redirect_uri` de OAuth roto | **En parte:** mantiene el `Host` y envía los `X-Forwarded-*`, pero sin TLS: `X-Forwarded-Proto` es siempre `http` |
| Back-end caído | Un error en la terminal y una respuesta genérica | 502 o 504 con una página HTML | El front que hace `response.json()` se rompe al leer la página de error | **En parte:** un 503 explicado en texto, que también rompe `response.json()` |
| Varias instancias | Un solo back-end | Balanceo de carga | Las sesiones guardadas en memoria y los WebSocket atados a una instancia dejan de funcionar | **Lo reproduce:** repite `--target` |
| WebSocket inactivo | Queda abierto indefinidamente | Cortado por el timeout de inactividad | Sin un ping periódico, el socket muere y el front no se entera | **No lo reproduce:** también queda abierto |

Para los problemas que un back-end local casi nunca tiene, está `--chaos`: latencia, respuestas `500`, conexiones cortadas y respuestas partidas por la mitad. Lo marcado como "no lo reproduce" sigue escondido también con frevo: pruébalo en un entorno con el mismo proxy que producción.

## ¿Y del lado del back-end?

Quien desarrolla el back-end normalmente ni usa el proxy de Vite: prueba la API directamente, con curl, Postman, tests de integración o un front que apunta a `localhost:3000`. Para el back-end, "demasiado transparente" significa no tener ningún proxy. En desarrollo habla directamente con el cliente; en producción siempre hay alguien en medio, que cambia lo que ve el back-end y lo que pasa con sus respuestas:

| Situación | Sin proxy (desarrollo) | Detrás de un proxy (producción) | El bug escondido | Con frevo |
| --- | --- | --- | --- | --- |
| IP del cliente | `remoteAddress` es la IP real | `remoteAddress` es siempre la IP del proxy | El rate limiting bloquea a todos juntos y los logs muestran una sola IP; o, si confías en cualquier `X-Forwarded-For`, el cliente falsifica su propia IP | **Lo reproduce:** la IP de quien se conectó va al final de `X-Forwarded-For` |
| HTTPS | El back-end ve el protocolo que usó el cliente | El TLS termina en el proxy y el back-end recibe `http` | Bucle de redirecciones en el middleware que fuerza HTTPS, URLs absolutas con `http://` y problemas con las cookies `Secure` | **No lo reproduce:** sin TLS, `X-Forwarded-Proto` es siempre `http` |
| Prefijo de la ruta | La ruta llega como se pidió | El proxy recibe `/api/users` y entrega `/users` | Las redirecciones y la cabecera `Location` salen sin el prefijo y se rompen | **Lo reproduce:** `--strip-prefix /api`, con el prefijo en `X-Forwarded-Prefix` |
| Keep-alive | Cada cliente abre sus propias conexiones | El proxy reutiliza las conexiones durante más tiempo que el back-end (el `keepAliveTimeout` por defecto de Node es 5 s) | 502 intermitentes que nunca aparecen en los logs de la aplicación | **No lo reproduce:** reutiliza las conexiones, pero las abandona antes que el back-end (a los 4 s) y repite la petición cuando una se cae |
| Timeouts | El cliente espera lo que haga falta | El proxy corta la petición, pero el back-end sigue trabajando | Trabajo hecho para nadie y, si el cliente reintenta, un POST ejecutado dos veces | **Lo reproduce:** un 504 al final del plazo (`--timeout`) |
| Errores del intermediario | Todo error pasa por el back-end | 413, 400 y 502/504 los genera el proxy | El front ve el error y el log del back-end no tiene nada | **Lo reproduce:** y `Proxy-Status`, el log y el panel dicen quién generó el error |
| Varias instancias | Un solo proceso | Balanceo de carga entre instancias | Sesiones, caché, contadores, salas de WebSocket y tareas programadas en memoria divergen o se ejecutan dos veces | **Lo reproduce:** repite `--target` |
| Deploy y health checks | Reiniciar el proceso no afecta a nadie | El balanceador sigue enviando tráfico a la instancia que se está yendo | Sin un apagado ordenado, cada deploy corta peticiones en curso; un health check que siempre responde 200 mantiene a una instancia rota recibiendo tráfico | **En parte:** con dos `--target`, reiniciar uno muestra lo que se pierde; la sonda solo abre una conexión TCP, sin leer una respuesta HTTP |
| Streaming | El SSE llega evento por evento | El proxy puede acumular la respuesta y cortar conexiones inactivas | Sin desactivar el buffering (`X-Accel-Buffering: no` en nginx) y sin heartbeat, el SSE se atasca o se corta | **No lo reproduce:** deja pasar en streaming y no corta un stream en silencio |

En el panel, cada intercambio muestra la primera línea y las cabeceras de la petición como las recibió frevo y como las envió al back-end, con las credenciales enmascaradas. Del cuerpo, solo se registra el tamaño.
