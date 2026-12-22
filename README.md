# frevo

English · [Português](https://github.com/Cloves-Jose/frevo/blob/main/README.pt-BR.md) · [Español](https://github.com/Cloves-Jose/frevo/blob/main/README.es.md)

**A reverse proxy for local development that behaves like the one in production, and shows you what happened to every request.**

In development, your front end talks straight to your API. In production, there is always something in between: a proxy that enforces timeouts and size limits, balances load and returns errors your code never generated. frevo puts that something on your machine, so those bugs show up before the deploy.

![The frevo dashboard: live traffic, a 504, the explanation of where the request failed, its replay answered with a 200, and the same screen in Portuguese and Spanish](https://raw.githubusercontent.com/Cloves-Jose/frevo/main/docs/images/dashboard-languages.gif)

## Quick start

With an API running on port 3000 and Node.js 22.18 or newer:

```bash
npx frevo-proxy --target localhost:3000
```

- Send your requests to **http://localhost:8080** instead of port 3000.
- Watch them in the dashboard at **http://localhost:8081**.

No configuration file, no dependencies. `--help` explains every option.

frevo speaks English, Spanish and Brazilian Portuguese: the dashboard follows your browser, and the terminal and the error responses follow your system. `--lang es` picks another language for the last two.

## Install

`npx` needs no installation. To keep frevo in your project, and to get the types for `frevo.config.ts`:

```bash
npm install --save-dev frevo-proxy
```

The installed command is called `frevo`. Use it in the scripts of your `package.json`:

```json
"scripts": {
  "proxy": "frevo --target localhost:3000"
}
```

To have the `frevo` command in any folder, install it with `npm install --global frevo-proxy`.

> The package is `frevo-proxy`. The npm package named `frevo` is another project.

## What it does

| | |
|---|---|
| **Says who failed** | Each error says whether it came from the proxy or from your code, at which hop, and what to do about it |
| **Enforces limits** | Response timeout (`504`), body size (`413`) and rate limiting (`429`), like a production proxy |
| **Balances load** | Repeat `--target` for round-robin or least-connections, with health checks. State kept in one instance's memory shows up right away |
| **Breaks things on purpose** | `--chaos unstable-backend` makes the backend slow and unreliable, so you can see how your client copes |
| **Shows every header** | What the client sent, what the backend received and why each header changed, with credentials masked |
| **Replays a request** | From the dashboard, with the same body and headers, to check a fix without clicking through the front end again |
| **Explains CORS blocks** | Which header is missing, something only the browser knows and the backend never sees |
| **Passes streams through** | Server-Sent Events, WebSocket and large downloads, without buffering |

```bash
frevo --target localhost:3000 --chaos unstable-backend
frevo --target localhost:3000 --target localhost:3001 --balance least-connections
frevo --target localhost:3000 --strip-prefix /api --timeout 10s --rate-limit 10/s
```

To serve more than one service from the same origin, or to keep your options next to the project, create a `frevo.config.ts`:

```ts
import type { FrevoConfig } from "frevo-proxy";

export default {
  routes: {
    "/api": { targets: ["localhost:3000"] },
    "/": { targets: ["localhost:5173"] },
  },
  profiles: {
    unstable: { chaos: "unstable-backend" }, // frevo --profile unstable
  },
} satisfies FrevoConfig;
```

## Documentation

- [Guide](https://github.com/Cloves-Jose/frevo/blob/main/docs/guide.md): every feature, the configuration file, Docker, logs and the dashboard API
- [Why not just the Vite proxy?](https://github.com/Cloves-Jose/frevo/blob/main/docs/vite-proxy.md): which production bugs each one reproduces, and which ones frevo does not
- [Benchmarks](https://github.com/Cloves-Jose/frevo/blob/main/benchmarks/README.md) (in Portuguese): method, results and their limits
- [Changelog](https://github.com/Cloves-Jose/frevo/blob/main/CHANGELOG.md), [contributing](https://github.com/Cloves-Jose/frevo/blob/main/CONTRIBUTING.md) and [security](https://github.com/Cloves-Jose/frevo/blob/main/SECURITY.md)

## Not for production

frevo is a development tool. It has no TLS, and Nginx is about 5 times faster: with one CPU each, frevo handles about 1,300 requests per second, and Nginx, 6,600. On your machine, what it adds is under 1 ms to a typical request.

## Built from scratch

There is no Express here, and no `node:http` either: frevo parses and writes HTTP/1.1 on top of raw TCP sockets (`node:net`), following [RFC 9112](https://www.rfc-editor.org/rfc/rfc9112). Parsing, keep-alive, chunked encoding, backpressure, load balancing and the WebSocket tunnel are all in this repository, and the published package has no runtime dependencies. It started as a way to learn what happens between the bytes that reach a socket and the response that leaves it.

It was developed with the help of Claude Code, with the final decisions and approval made by the author.

The name comes from [frevo](https://en.wikipedia.org/wiki/Frevo), the fast, restless dance music of Recife, Brazil.

## License

[MIT](https://github.com/Cloves-Jose/frevo/blob/main/LICENSE)
