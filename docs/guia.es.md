[English](guide.md) · [Português](guia.md) · Español

# Guía de frevo

En esta guía, `frevo` es el comando instalado. Sin instalarlo, usa `npx frevo-proxy` en su lugar; desde un clon del repositorio, `npm start --`.

- [Reenviar a un backend](#reenviar-a-un-backend)
- [Varias instancias](#varias-instancias)
- [Plazos y límites](#plazos-y-límites)
- [Simular problemas](#simular-problemas)
- [Saber de dónde vino un error](#saber-de-dónde-vino-un-error)
- [El panel](#el-panel)
- [El log](#el-log)
- [El idioma](#el-idioma)
- [El archivo de configuración](#el-archivo-de-configuración)
- [Docker](#docker)
- [Streams y WebSocket](#streams-y-websocket)
- [Qué no hace](#qué-no-hace)

## Reenviar a un backend

```bash
frevo --target localhost:3000
curl http://localhost:8080/cualquier/ruta   # llega al backend como /cualquier/ruta
```

`--target` acepta `3000`, `localhost:3000` o `http://localhost:3000`. frevo escucha en el 8080 y el panel, en el 8081; si uno de los dos está ocupado, elige otros: `--port 9000 --dashboard-port 9001`.

El backend también recibe `X-Forwarded-For`, `X-Forwarded-Proto` y `X-Forwarded-Host`, con la dirección del cliente, el protocolo y el host que pidió, además de un `X-Request-Id`, que vuelve en la respuesta. Con él encuentras en el log del backend la petición que ves en DevTools. Si el cliente ya envía uno aceptable (sin espacios ni comas, de hasta 200 caracteres), frevo lo mantiene.

Si tu front llama a `/api/...` y el backend no conoce ese prefijo, `--strip-prefix` lo quita antes de reenviar, y le dice al backend qué quitó en `X-Forwarded-Prefix`:

```bash
frevo --target localhost:3000 --strip-prefix /api
curl http://localhost:8080/api/users   # llega al backend como /users
```

Solo cambia la petición: una redirección del backend sin el prefijo se rompe aquí igual que en producción, detrás de un proxy que no la corrige. Para que frevo corrija también la respuesta, usa el [`rewriteTo`](#otra-ruta-en-el-backend) de una ruta.

En Git Bash de Windows, un argumento que empieza por `/` se convierte en una ruta de Windows antes de llegar a frevo. Escribe `//api` o usa `MSYS_NO_PATHCONV=1`.

Con Ctrl+C, frevo deja de aceptar conexiones, termina las peticiones en curso en un máximo de 5 s y sale. Un segundo Ctrl+C lo cierra al instante.

## Varias instancias

Repite `--target`, y frevo reparte las peticiones. Así descubres, en tu propia máquina, un estado guardado en la memoria de una instancia (sesiones, caché) que las demás no ven:

```bash
frevo --target localhost:3000 --target localhost:3001
frevo --target localhost:3000 --target localhost:3001 --balance least-connections
```

El valor por defecto es `round-robin`, por turnos. Con `least-connections`, cada petición va a la instancia con menos peticiones en curso, y una instancia lenta recibe menos tráfico.

**Una instancia caída sale sola de la rotación.** frevo sondea cada backend cada 2 s, abriendo una conexión TCP. Si una petición encuentra la instancia caída antes que la sonda, se repite en la siguiente que esté disponible, solo cuando la conexión ni siquiera se abrió, lo que es seguro incluso para un `POST`. Con todas caídas, la respuesta es un `503` con el motivo de cada una.

**Ensaya un deploy:** con peticiones pasando, reinicia una instancia y después la otra, y mira el panel. Una instancia que se cierra en orden no deja ningún error. Si muere a mitad del trabajo, las peticiones que estaba atendiendo se convierten en `502`: es la señal de que tu backend todavía no trata el `SIGTERM`. En Windows, cierra la instancia con Ctrl+C en su propia terminal; cualquier otra forma la mata sin aviso.

## Plazos y límites

| Qué | Por defecto | Cómo cambiarlo | Más allá del límite |
|---|---|---|---|
| Respuesta del backend | 30 s | `--timeout 5m` (`ms`, `s` o `m`) | `504` |
| Conexión con el backend | 5 s | `connectTimeout`, solo en el archivo | se trata como caído |
| Cuerpo de la petición | 1 MiB | `maxBody`, solo en el archivo, hasta `50mb` | `413` |
| Cabeceras de la petición | 16 KiB | fijo | `431` |
| Peticiones por cliente | sin límite | `--rate-limit 10/s` o `600/m` | `429` con `Retry-After` |

El plazo de respuesta solo cuenta hasta que llegan sus cabeceras. Para depurar un backend parado en un *breakpoint* sin recibir un `504`, usa `--timeout 5m`.

Las conexiones con el backend se reutilizan, como en muchos proxies de producción, y una conexión sin uso se cierra en un máximo de 4 s. Si el backend cierra una de ellas justo cuando sale una petición, frevo la repite por una conexión nueva, y el panel lo avisa, porque puede aparecer dos veces en el log del backend. `POST` y `PATCH` no se repiten: salen siempre por una conexión nueva. Si tu backend solo atiende una conexión a la vez, una conexión sin uso puede dejar esperando a las demás peticiones: con `reuseConnections: false` en el archivo, cada petición abre la suya.

Con un límite de peticiones, cada cliente, según la dirección de la conexión, tiene un *token bucket*: con `10/s` caben 10 peticiones a la vez, y las fichas vuelven a lo largo de 1 s. Una petición rechazada no llega al backend.

## Simular problemas

`--chaos` provoca lo que un backend local casi nunca tiene. El escenario listo para usar vuelve el backend más lento, entre 100 y 500 ms, y hace fallar el 20% de las respuestas:

```bash
frevo --target localhost:3000 --chaos unstable-backend
frevo --target localhost:3000 --chaos latency=200ms,jitter=50ms       # cada petición espera de 150 a 250 ms
frevo --target localhost:3000 --chaos error=10%,drop=5%,cut=5%        # la probabilidad de cada fallo
```

| Fallo | Qué recibe el cliente |
|---|---|
| `error` | un `500` en lugar de la respuesta del backend |
| `drop` | un `502`, como si el backend hubiera cortado la conexión |
| `cut` | el estado de éxito y solo una parte del cuerpo, con la conexión cortada a la mitad |

El fallo ocurre **después** de que el backend atendió la petición: un `POST` que falló aquí puede haberse guardado, como en producción. Así descubres si un reintento del cliente guarda dos veces.

El chaos nunca se disfraza: la respuesta lleva `X-Frevo-Chaos: latency=187ms, fault=drop`, y el log y el panel dicen qué se simuló. En un WebSocket o un stream, solo se retrasa la apertura, y un WebSocket no sufre fallos. Para limitar el ancho de banda o simular en detalle una red mala, usa las DevTools del navegador o [Toxiproxy](https://github.com/Shopify/toxiproxy).

## Saber de dónde vino un error

Toda respuesta reenviada lleva la cabecera `Proxy-Status` ([RFC 9209](https://www.rfc-editor.org/rfc/rfc9209)):

```
Proxy-Status: frevo; error=connection_refused; next-hop="localhost:3000"    ← lo generó frevo: el backend rechazó la conexión
Proxy-Status: frevo; error=http_response_timeout; next-hop="localhost:3000" ← frevo dejó de esperar
Proxy-Status: frevo; received-status=502; next-hop="localhost:3000"         ← el 502 vino del backend; frevo solo lo dejó pasar
Proxy-Status: frevo; error=destination_not_found                            ← ninguna ruta del archivo atiende esa dirección
Proxy-Status: frevo; error=http_request_error                               ← frevo rechazó la petición antes de reenviarla
```

| Estado generado por frevo | Cuándo |
|---|---|
| `400`, `408`, `413`, `431`, `501`, `505` | la petición llegó mal formada, demasiado despacio, demasiado grande, o pide algo que frevo no admite |
| `404` | ninguna ruta de `frevo.config.ts` atiende esa dirección |
| `429` | el cliente superó el `--rate-limit` |
| `500` | el sistema se quedó sin puertos o archivos para abrir otra conexión, en general en una prueba de carga |
| `502` | el backend cortó la conexión o envió una respuesta no válida |
| `503` | no hay ningún backend disponible |
| `504` | el backend no respondió a tiempo |

El cuerpo de estas respuestas explica en texto qué pasó y qué revisar.

## El panel

Abre http://localhost:8081.

- **Vista general:** el último minuto (peticiones por segundo, tiempo hasta el primer byte, errores según quién los generó), el estado de cada backend y el último fallo, con su explicación.
- **Tráfico en vivo:** cada petición en el momento en que pasa, las más nuevas arriba, con filtros que quedan en la URL. Puedes pausar, limpiar y exportar. Una respuesta que el navegador bloquea por CORS aparece marcada.
- **Detalle de un intercambio:** haz clic en una ruta. Muestra qué pasó y qué hacer, cuánto tardó cada paso, qué cambió en cada cabecera y por qué, y la respuesta del backend junto a la que recibió el cliente. "Copiar como curl" copia la petición como un comando curl, y "Repetir petición" la envía de nuevo, con el mismo cuerpo y las mismas cabeceras: pasa por el límite y por el chaos como cualquier otra y sale como si viniera del mismo cliente, que gasta su cuota en el límite y muestra el mismo `X-Forwarded-For` al backend. En el tráfico, aparece como la repetición de la original.

Se abre en el idioma del navegador o, si no habla el tuyo, en inglés. El selector de la esquina superior elige otro idioma, y la elección se guarda en ese navegador.

El panel muestra cabeceras reales. Por eso solo escucha en tu propia máquina (`127.0.0.1`), y las que llevan credenciales (`Authorization`, `Proxy-Authorization`, `Cookie` y `Set-Cookie`) quedan enmascaradas hasta que pidas verlas. El panel no muestra los cuerpos, solo su tamaño; frevo guarda los de hasta 64 KiB, para repetir la petición, y no guarda una petición de WebSocket. Todo queda en memoria, con los últimos 500 intercambios, y desaparece cuando frevo se cierra.

Los mismos datos están en una API, para otras herramientas. **Allí, las credenciales no están enmascaradas:** ten cuidado al compartir un archivo exportado.

```bash
curl http://127.0.0.1:8081/api/snapshot             # configuración, backends, métricas y los últimos intercambios, en JSON
curl -N "http://127.0.0.1:8081/api/events?since=0"  # lo mismo, en vivo, como Server-Sent Events
curl -O http://127.0.0.1:8081/api/traffic.jsonl     # los últimos intercambios, uno por línea
curl -X POST http://127.0.0.1:8081/api/exchanges/12/replay  # repite el intercambio 12; la respuesta trae el id del nuevo
```

## El log

Una línea por petición, con el `X-Request-Id`, y la explicación de cada error del proxy justo antes:

```
14:03:12.481 INFO  GET /api/users → 200 en 12 ms, 4213 B, de localhost:3000  req=3f2a9c1e-…
14:03:13.020 WARN  Respuesta 429 del proxy: frevo rechazó la petición antes de reenviarla: …  req=8b10e4d2-…
14:03:13.020 WARN  GET /pedido → 429 http_request_denied (frevo) en 0 ms, 132 B  req=8b10e4d2-…
```

Para una herramienta (`jq`, Loki, Datadog), `--log-format json` escribe un objeto por línea:

```bash
frevo --target localhost:3000 --log-format json | jq 'select(.status >= 500)'
```

`--log-level debug` añade el detalle de cada conexión; `warn` deja solo los avisos y los errores. El log no lleva cabeceras ni cuerpos.

## El idioma

frevo habla español (`es`), inglés (`en`) y portugués de Brasil (`pt-BR`), e inglés para cualquier otro idioma.

- **La terminal y las respuestas de error** siguen el idioma del sistema. `--lang en`, o `lang: "en"` en el archivo de configuración, elige otro.
- **El panel** sigue el idioma del navegador, con un selector para cambiarlo. `--lang` no lo afecta.
- **En un contenedor**, sin un idioma configurado, frevo escribe en inglés.

Lo que leen otras herramientas es igual en todos los idiomas: las cabeceras, los campos del log en JSON (solo cambia el texto de `msg`, `error` y `stack`) y los tipos de error, como `connection_refused`, que son los nombres estándar de la RFC 9209.

## El archivo de configuración

Nada de esto exige un archivo. Cuando el comando se alarga, o el equipo quiere versionar las opciones junto con el proyecto, crea un `frevo.config.ts` en la carpeta donde ejecutas frevo:

```ts
import type { FrevoConfig } from "frevo-proxy";

export default {
  targets: ["localhost:3000"],
  stripPrefix: "/api",
  profiles: {
    inestable: { chaos: "unstable-backend" },
    produccion: { targets: ["localhost:3000", "localhost:3001"], rateLimit: "10/s", maxBody: "10mb" },
  },
} satisfies FrevoConfig;
```

| Opción | En la línea de comandos | Ejemplo |
|---|---|---|
| `targets` | `--target`, repetido | `["localhost:3000"]` |
| `routes` | — | mira [Rutas](#rutas-más-de-un-servicio-en-el-mismo-puerto) |
| `stripPrefix` | `--strip-prefix` | `"/api"` |
| `balance` | `--balance` | `"least-connections"` |
| `rateLimit` | `--rate-limit` | `"10/s"` |
| `timeout` | `--timeout` | `"30s"` |
| `connectTimeout` | — | `"5s"` |
| `reuseConnections` | — | `false` |
| `maxBody` | — | `"10mb"` |
| `chaos` | `--chaos` | `"unstable-backend"` |
| `port`, `dashboardPort` | `--port`, `--dashboard-port` | `9000` |
| `dashboardHost` | `--dashboard-host` | `"0.0.0.0"` |
| `logFormat`, `logLevel` | `--log-format`, `--log-level` | `"json"`, `"debug"` |
| `lang` | `--lang` | `"es"` |
| `profiles` | `--profile` elige uno | `{ inestable: { … } }` |

- Un perfil solo cambia lo que declara. En caso de conflicto, vale la línea de comandos, después el perfil y después las opciones generales.
- `--config otro.ts` lee otro archivo.
- El `import type` es opcional: sirve para que el editor complete y revise las opciones, con el paquete `frevo-proxy` instalado en el proyecto.
- En un proyecto con `"type": "commonjs"`, usa el nombre `frevo.config.mts`.
- El archivo es código y se ejecuta al arrancar, como un `vite.config.ts`. frevo solo lo busca en la carpeta actual y dice en el log cuál leyó.

### Rutas: más de un servicio en el mismo puerto

Para que el front hable con varios servicios desde el mismo origen, usa `routes` en lugar de `targets`:

```ts
export default {
  routes: {
    "/api": { targets: ["localhost:3000", "localhost:3001"], balance: "least-connections" },
    "/auth": { targets: ["localhost:4000"] },
    "/": { targets: ["localhost:5173"] },
  },
};
```

- Gana el prefijo más largo, en cualquier orden. `/apis` no es `/api`.
- La ruta `"/"` recibe el resto. Sin ella, una petición que ninguna ruta atiende recibe un `404` de frevo, con la lista de las que existen.
- El `balance` de una ruta vale sobre el general. El límite de peticiones, el chaos y los plazos valen para todas.
- Un `--target` en la línea de comandos sustituye todas las rutas del archivo.

### Otra ruta en el backend

`rewriteTo` dice qué recibe el backend en lugar del prefijo:

```ts
export default {
  routes: {
    "/api": { targets: ["localhost:3000"], rewriteTo: "/v1" }, // /api/users llega como /v1/users
    "/auth": { targets: ["localhost:4000"], rewriteTo: "/" },  // /auth/login llega como /login
  },
};
```

En la respuesta, frevo deshace el cambio:

- **`Location`:** una redirección a `/v1/login` llega al navegador como `/api/login`. Las que van a otro sitio no cambian.
- **`Path` de las cookies:** `Path=/v1` se convierte en `Path=/api`. `Path=/` no cambia, porque ya vale para todas las rutas.
- **Cuerpo:** no se reescribe. Un enlace absoluto en el HTML o en el JSON sigue con la ruta del backend.

## Docker

La imagen se publica para amd64 y arm64:

```bash
docker run --rm -p 8080:8080 -p 127.0.0.1:8081:8081 ghcr.io/cloves-jose/frevo --target host.docker.internal:3000
```

- **El backend:** dentro del contenedor, `localhost` es el propio contenedor. Para un backend que se ejecuta en tu máquina, usa `host.docker.internal` (en Linux, añade `--add-host host.docker.internal:host-gateway`, y el backend debe escuchar en `0.0.0.0`). Para otro contenedor, usa el nombre del servicio.
- **El panel:** ya va en la imagen, en http://localhost:8081. Publica su puerto con `127.0.0.1:` delante, como arriba: `-p 8081:8081` dejaría las cabeceras, con las credenciales, al alcance de la red.
- **`frevo.config.ts`:** monta su carpeta en `/config`: `-v "${PWD}:/config:ro"`.
- **El cierre:** si tu Docker mata el contenedor antes de que terminen las peticiones, usa `docker stop -t 10`.

El [docker-compose.yml de ejemplo](../examples/docker-compose.yml) pone frevo delante de dos instancias de una API: ejecuta `docker compose up` en la carpeta `examples`, y `docker compose stop api-2` muestra una caída en el panel.

Fuera de la imagen, con dos o más backends cuyos nombres tardan en resolverse, un backend sano puede salir de la rotación. Definir `UV_THREADPOOL_SIZE=32` antes de iniciar frevo lo resuelve; la imagen ya lo define.

## Streams y WebSocket

Funcionan sin configuración.

- **La respuesta pasa a medida que el backend la envía.** Cada evento de un Server-Sent Events llega al instante, y una descarga de cientos de MB no ocupa la memoria de frevo. Después de las cabeceras, el cuerpo no tiene plazo.
- **Una conexión que se corta a la mitad** corta también la del cliente, que así sabe que la respuesta está incompleta. Si el cliente se va, frevo cierra la conexión con el backend.
- **El cuerpo de la petición** se lee entero antes de reenviarse, dentro de `maxBody`.
- **WebSocket:** después del `101`, frevo copia los bytes en los dos sentidos, sin plazo de inactividad.

## Qué no hace

- **TLS.** frevo solo habla HTTP/1.1, y `X-Forwarded-Proto` es siempre `http`.
- **HTTP/2 y HTTP/3.**
- **Caché y compresión** de respuestas.
- **Gestionar los procesos** de tu backend: usa Docker Compose o PM2.

La [comparación con el proxy de Vite](proxy-de-vite.md) dice qué bugs de producción siguen escondidos por esto.
