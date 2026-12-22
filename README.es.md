# frevo

[English](README.md) · [Português](README.pt-BR.md) · Español

**Un reverse proxy para desarrollo local que se comporta como el de producción y te muestra qué pasó con cada petición.**

En desarrollo, tu front-end habla directamente con la API. En producción, siempre hay alguien en medio: un proxy que aplica plazos y límites de tamaño, reparte la carga y devuelve errores que tu código nunca generó. frevo pone a ese alguien en tu máquina, para que esos bugs aparezcan antes del deploy.

![El panel de frevo: el tráfico en vivo, un 504, la explicación de dónde falló la petición, su repetición respondida con un 200 y la misma pantalla en portugués y español](docs/images/dashboard-languages.gif)

## Empieza con un comando

Con una API en el puerto 3000 y Node.js 22.18 o más reciente:

```bash
npx frevo-proxy --target localhost:3000
```

- Envía tus peticiones a **http://localhost:8080**, en lugar del puerto 3000.
- Síguelas en el panel, en **http://localhost:8081**.

Sin archivo de configuración y sin dependencias. `--help` explica todas las opciones.

frevo habla español, inglés y portugués de Brasil: el panel sigue el idioma del navegador, y la terminal y las respuestas de error siguen el del sistema. `--lang en` elige otro idioma para estas dos últimas.

## Instalación

Con `npx` no hace falta instalar nada. Para mantener frevo en tu proyecto y tener los tipos de `frevo.config.ts`:

```bash
npm install --save-dev frevo-proxy
```

El comando instalado se llama `frevo`. Úsalo en los scripts de tu `package.json`:

```json
"scripts": {
  "proxy": "frevo --target localhost:3000"
}
```

Para tener el comando `frevo` en cualquier carpeta, instálalo con `npm install --global frevo-proxy`.

> El paquete es `frevo-proxy`. El paquete `frevo` de npm es de otro proyecto.

## Qué hace

| | |
|---|---|
| **Dice quién falló** | Cada error dice si vino del proxy o de tu código, en qué tramo del camino, y qué hacer |
| **Aplica límites** | Plazo de respuesta (`504`), tamaño del cuerpo (`413`) y límite de peticiones (`429`), como un proxy de producción |
| **Reparte la carga** | Repite `--target` para round-robin o least-connections, con health checks. Un estado guardado en la memoria de una instancia se nota enseguida |
| **Rompe cosas a propósito** | `--chaos unstable-backend` vuelve el backend lento e inestable, para que veas cómo reacciona tu cliente |
| **Muestra cada cabecera** | Qué envió el cliente, qué recibió el backend y por qué cambió cada una, con las credenciales enmascaradas |
| **Repite una petición** | Desde el panel, con el mismo cuerpo y las mismas cabeceras, para comprobar un arreglo sin rehacer el camino en el front |
| **Explica los bloqueos de CORS** | Qué cabecera falta, algo que solo el navegador sabe y el backend nunca ve |
| **Deja pasar los streams** | Server-Sent Events, WebSocket y descargas grandes, sin acumular nada |

```bash
frevo --target localhost:3000 --chaos unstable-backend
frevo --target localhost:3000 --target localhost:3001 --balance least-connections
frevo --target localhost:3000 --strip-prefix /api --timeout 10s --rate-limit 10/s
```

Para atender más de un servicio en el mismo origen, o guardar las opciones junto con el proyecto, crea un `frevo.config.ts`:

```ts
import type { FrevoConfig } from "frevo-proxy";

export default {
  routes: {
    "/api": { targets: ["localhost:3000"] },
    "/": { targets: ["localhost:5173"] },
  },
  profiles: {
    inestable: { chaos: "unstable-backend" }, // frevo --profile inestable
  },
} satisfies FrevoConfig;
```

## Documentación

- [Guía](docs/guia.es.md): todas las funciones, el archivo de configuración, Docker, los logs y la API del panel
- [¿Por qué no usar solo el proxy de Vite?](docs/proxy-de-vite.md): qué bugs de producción reproduce cada uno, y cuáles no reproduce frevo
- [Benchmarks](benchmarks/README.md) (en portugués): el método, los resultados y sus límites
- [Changelog](CHANGELOG.md) (en inglés), [cómo contribuir](CONTRIBUTING.md#español) y [seguridad](SECURITY.md#español)

## No es para producción

frevo es una herramienta de desarrollo. No tiene TLS, y Nginx es unas 5 veces más rápido: con una CPU para cada uno, frevo atiende unas 1.300 peticiones por segundo, y Nginx, 6.600. En tu máquina, añade menos de 1 ms a una petición típica.

## Hecho desde cero

Aquí no hay Express, ni tampoco `node:http`: frevo lee y escribe HTTP/1.1 sobre sockets TCP crudos (`node:net`), siguiendo la [RFC 9112](https://www.rfc-editor.org/rfc/rfc9112). El parser, el keep-alive, el chunked, el backpressure, el balanceo y el túnel de WebSocket están todos en este repositorio, y el paquete publicado no tiene dependencias de runtime. El proyecto nació para entender qué pasa entre los bytes que llegan a un socket y la respuesta que sale de él.

Se desarrolló con la ayuda de Claude Code, con las decisiones finales y la aprobación del autor.

El nombre viene del [frevo](https://es.wikipedia.org/wiki/Frevo), el ritmo de Recife, en Brasil, conocido por su velocidad y su movimiento constante.

## Licencia

[MIT](LICENSE)
