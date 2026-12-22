English · [Português](guia.md) · [Español](guia.es.md)

# The frevo guide

In this guide, `frevo` is the installed command. Without installing it, use `npx frevo-proxy` instead; from a clone of the repository, `npm start --`.

- [Forwarding to a backend](#forwarding-to-a-backend)
- [Several instances](#several-instances)
- [Timeouts and limits](#timeouts-and-limits)
- [Simulating problems](#simulating-problems)
- [Finding out where an error came from](#finding-out-where-an-error-came-from)
- [The dashboard](#the-dashboard)
- [The log](#the-log)
- [The language](#the-language)
- [The configuration file](#the-configuration-file)
- [Docker](#docker)
- [Streams and WebSocket](#streams-and-websocket)
- [What it does not do](#what-it-does-not-do)

## Forwarding to a backend

```bash
frevo --target localhost:3000
curl http://localhost:8080/any/path   # reaches the backend as /any/path
```

`--target` accepts `3000`, `localhost:3000` or `http://localhost:3000`. frevo listens on 8080 and the dashboard on 8081; if one of them is taken, pick others: `--port 9000 --dashboard-port 9001`.

The backend also receives `X-Forwarded-For`, `X-Forwarded-Proto` and `X-Forwarded-Host`, with the client's address, the protocol and the host it asked for, plus an `X-Request-Id`, which is returned in the response. Use it to find in the backend log the request you see in DevTools. If the client already sends an acceptable one (no spaces or commas, up to 200 characters), frevo keeps it.

If your front end calls `/api/...` and the backend does not know that prefix, `--strip-prefix` removes it before forwarding, and tells the backend what was removed in `X-Forwarded-Prefix`:

```bash
frevo --target localhost:3000 --strip-prefix /api
curl http://localhost:8080/api/users   # reaches the backend as /users
```

It only changes the request: a backend redirect without the prefix breaks here just as it would in production, behind a proxy that does not fix it. To have frevo fix the response too, use the [`rewriteTo`](#a-different-path-on-the-backend) of a route.

In Git Bash on Windows, an argument that starts with `/` is converted to a Windows path before it reaches frevo. Write `//api` or use `MSYS_NO_PATHCONV=1`.

On Ctrl+C, frevo stops accepting connections, finishes the requests in flight within 5 s and exits. A second Ctrl+C exits immediately.

## Several instances

Repeat `--target`, and frevo spreads the requests. It is how you find out, on your own machine, about state kept in the memory of one instance (sessions, caches) that the others cannot see:

```bash
frevo --target localhost:3000 --target localhost:3001
frevo --target localhost:3000 --target localhost:3001 --balance least-connections
```

The default is `round-robin`. With `least-connections`, each request goes to the instance with the fewest requests in flight, so a slow instance gets less traffic.

**An instance that is down leaves the rotation by itself.** frevo probes each backend every 2 s by opening a TCP connection. If a request finds the instance down before the probe does, it is retried on the next one that is up, only when the connection never opened, which is safe even for a `POST`. With all of them down, the response is a `503` with the reason for each one.

**Rehearse a deploy:** with requests flowing, restart one instance and then the other, and watch the dashboard. An instance that shuts down gracefully causes no errors. If it dies mid-work, the requests it was handling become `502`s: the sign that your backend does not handle `SIGTERM` yet. On Windows, stop the instance with Ctrl+C in its own terminal; any other way kills it without warning.

## Timeouts and limits

| What | Default | How to change it | Beyond the limit |
|---|---|---|---|
| Backend response | 30 s | `--timeout 5m` (`ms`, `s` or `m`) | `504` |
| Connection to the backend | 5 s | `connectTimeout`, file only | treated as down |
| Request body | 1 MiB | `maxBody`, file only, up to `50mb` | `413` |
| Request headers | 16 KiB | fixed | `431` |
| Requests per client | no limit | `--rate-limit 10/s` or `600/m` | `429` with `Retry-After` |

The response timeout only runs until the response headers arrive. To debug a backend stopped at a breakpoint without getting a `504`, use `--timeout 5m`.

Connections to the backend are reused, as in many production proxies, and an unused one closes within 4 s. If the backend closes one just as a request goes out, frevo sends the request again over a new connection, and the dashboard says so, because it may appear twice in the backend's log. `POST` and `PATCH` are not repeated: they always go over a new connection. If your backend serves only one connection at a time, an unused one can keep the other requests waiting: with `reuseConnections: false` in the file, every request opens its own.

With a rate limit, each client, by connection address, gets a token bucket: with `10/s`, 10 requests fit at once, and the tokens come back over 1 s. A refused request never reaches the backend.

## Simulating problems

`--chaos` causes what a local backend almost never has. The ready-made scenario makes the backend slow, by 100 to 500 ms, and makes 20% of the responses fail:

```bash
frevo --target localhost:3000 --chaos unstable-backend
frevo --target localhost:3000 --chaos latency=200ms,jitter=50ms       # each request waits 150 to 250 ms
frevo --target localhost:3000 --chaos error=10%,drop=5%,cut=5%        # the chance of each failure
```

| Failure | What the client gets |
|---|---|
| `error` | a `500` instead of the backend response |
| `drop` | a `502`, as if the backend had dropped the connection |
| `cut` | the success status and only part of the body, with the connection dropped midway |

The failure happens **after** the backend has handled the request: a `POST` that failed here may have been saved, as in production. It is how you find out whether a client retry writes twice.

Chaos never hides: the response carries `X-Frevo-Chaos: latency=187ms, fault=drop`, and the log and the dashboard say what was simulated. On a WebSocket or a stream, only the opening is delayed, and a WebSocket never fails on purpose. To limit bandwidth or simulate a bad network in detail, use the browser's DevTools or [Toxiproxy](https://github.com/Shopify/toxiproxy).

## Finding out where an error came from

Every forwarded response carries the `Proxy-Status` header ([RFC 9209](https://www.rfc-editor.org/rfc/rfc9209)):

```
Proxy-Status: frevo; error=connection_refused; next-hop="localhost:3000"    ← from frevo: the backend refused the connection
Proxy-Status: frevo; error=http_response_timeout; next-hop="localhost:3000" ← frevo gave up waiting
Proxy-Status: frevo; received-status=502; next-hop="localhost:3000"         ← the 502 came from the backend; frevo just passed it on
Proxy-Status: frevo; error=destination_not_found                            ← no route in the file serves the path
Proxy-Status: frevo; error=http_request_error                               ← frevo refused the request before forwarding it
```

| Status generated by frevo | When |
|---|---|
| `400`, `408`, `413`, `431`, `501`, `505` | the request arrived malformed, too slowly, too large, or asks for something frevo does not support |
| `404` | no route in `frevo.config.ts` serves the path |
| `429` | the client went over `--rate-limit` |
| `500` | the system ran out of ports or files to open another connection, usually in a load test |
| `502` | the backend dropped the connection or sent an invalid response |
| `503` | no backend is up |
| `504` | the backend did not respond in time |

The body of these responses explains in plain text what happened and what to check.

## The dashboard

Open http://localhost:8081.

- **Overview**: the last minute (requests per second, time to first byte, errors by who generated them), the state of each backend and the last failure, explained.
- **Live traffic**: each request as it goes through, newest first, with filters kept in the URL. You can pause, clear and export. A response the browser blocks because of CORS is flagged.
- **Exchange detail:** click a path. It shows what happened and what to do, how long each step took, what changed in each header and why, and the backend response next to the one the client got. "Copy as curl" copies the request as a curl command, and "Replay request" sends it again, with the same body and headers: it goes through the rate limit and chaos like any other and is sent as if it came from the same client, which spends its own quota in the rate limit and shows the same `X-Forwarded-For` to the backend. In the traffic, it shows up as a replay of the original.

It opens in your browser's language, or in English when it does not speak yours. The selector in the top corner changes it, and the choice is kept in that browser.

The dashboard shows real headers. That is why it only listens on your own machine (`127.0.0.1`), and the ones that carry credentials (`Authorization`, `Proxy-Authorization`, `Cookie` and `Set-Cookie`) stay masked until you ask to see them. The dashboard does not show bodies, only their size; frevo keeps those up to 64 KiB, to replay the request, and does not keep a WebSocket request. Everything lives in memory, for the last 500 exchanges, and is gone when frevo exits.

The same data is available from an API, for other tools. **There, credentials are not masked:** be careful when sharing an exported file.

```bash
curl http://127.0.0.1:8081/api/snapshot             # configuration, backends, metrics and the last exchanges, as JSON
curl -N "http://127.0.0.1:8081/api/events?since=0"  # the same, live, as Server-Sent Events
curl -O http://127.0.0.1:8081/api/traffic.jsonl     # the last exchanges, one per line
curl -X POST http://127.0.0.1:8081/api/exchanges/12/replay  # replays exchange 12; the answer has the id of the new one
```

## The log

One line per request, with the `X-Request-Id`, and the explanation of each proxy error right before it:

```
14:03:12.481 INFO  GET /api/users → 200 in 12 ms, 4213 B, from localhost:3000  req=3f2a9c1e-…
14:03:13.020 WARN  429 response from the proxy: frevo refused the request before forwarding it: …  req=8b10e4d2-…
14:03:13.020 WARN  GET /order → 429 http_request_denied (frevo) in 0 ms, 132 B  req=8b10e4d2-…
```

For a tool (`jq`, Loki, Datadog), `--log-format json` writes one object per line:

```bash
frevo --target localhost:3000 --log-format json | jq 'select(.status >= 500)'
```

`--log-level debug` adds the details of each connection; `warn` keeps only warnings and errors. The log has no headers and no bodies.

## The language

frevo speaks English (`en`), Spanish (`es`) and Brazilian Portuguese (`pt-BR`), and English for any other language.

- **The terminal and the error responses** follow your system's language. `--lang es`, or `lang: "es"` in the configuration file, picks another one.
- **The dashboard** follows your browser's language, with a selector to change it. `--lang` does not affect it.
- **In a container**, with no language configured, frevo writes in English.

What other tools read is the same in every language: headers, the fields of the JSON log (only the text of `msg`, `error` and `stack` changes) and the error types, such as `connection_refused`, which are the standard names from RFC 9209.

## The configuration file

None of this needs a file. When the command gets long, or the team wants to version the options with the project, create a `frevo.config.ts` in the folder where you run frevo:

```ts
import type { FrevoConfig } from "frevo-proxy";

export default {
  targets: ["localhost:3000"],
  stripPrefix: "/api",
  profiles: {
    unstable: { chaos: "unstable-backend" },
    production: { targets: ["localhost:3000", "localhost:3001"], rateLimit: "10/s", maxBody: "10mb" },
  },
} satisfies FrevoConfig;
```

| Option | Command line | Example |
|---|---|---|
| `targets` | `--target`, repeated | `["localhost:3000"]` |
| `routes` | — | see [Routes](#routes-more-than-one-service-on-the-same-port) |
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
| `lang` | `--lang` | `"en"` |
| `profiles` | `--profile` picks one | `{ unstable: { … } }` |

- A profile only changes what it declares. On conflict, the command line wins, then the profile, then the general options.
- `--config other.ts` reads another file.
- The `import type` is optional: it lets the editor complete and check the options, with the `frevo-proxy` package installed in the project.
- In a project with `"type": "commonjs"`, name the file `frevo.config.mts`.
- The file is code and runs at startup, like a `vite.config.ts`. frevo only looks for it in the current folder and logs which one it read.

### Routes: more than one service on the same port

For the front end to reach several services through the same origin, use `routes` instead of `targets`:

```ts
export default {
  routes: {
    "/api": { targets: ["localhost:3000", "localhost:3001"], balance: "least-connections" },
    "/auth": { targets: ["localhost:4000"] },
    "/": { targets: ["localhost:5173"] },
  },
};
```

- The longest prefix wins, in any order. `/apis` is not `/api`.
- The `"/"` route gets the rest. Without it, a path no route serves gets a `404` from frevo, listing the ones that exist.
- The `balance` of a route overrides the general one. The rate limit, chaos and timeouts apply to all routes.
- A `--target` on the command line replaces every route in the file.

### A different path on the backend

`rewriteTo` says what the backend receives in place of the prefix:

```ts
export default {
  routes: {
    "/api": { targets: ["localhost:3000"], rewriteTo: "/v1" }, // /api/users arrives as /v1/users
    "/auth": { targets: ["localhost:4000"], rewriteTo: "/" },  // /auth/login arrives as /login
  },
};
```

In the response, frevo undoes the change:

- **`Location`:** a redirect to `/v1/login` reaches the browser as `/api/login`. Redirects to other sites are left alone.
- **Cookie `Path`:** `Path=/v1` becomes `Path=/api`. `Path=/` is left alone, because it already covers every route.
- **Body:** not rewritten. An absolute link in the HTML or JSON keeps the backend path.

## Docker

The image is published for amd64 and arm64:

```bash
docker run --rm -p 8080:8080 -p 127.0.0.1:8081:8081 ghcr.io/cloves-jose/frevo --target host.docker.internal:3000
```

- **The backend:** inside the container, `localhost` is the container itself. For a backend running on your machine, use `host.docker.internal` (on Linux, add `--add-host host.docker.internal:host-gateway`, and the backend must listen on `0.0.0.0`). For another container, use the service name.
- **The dashboard:** it is in the image, at http://localhost:8081. Publish its port with `127.0.0.1:` in front, as above: `-p 8081:8081` would expose the headers, credentials included, to the network.
- **`frevo.config.ts`:** mount its folder at `/config`: `-v "${PWD}:/config:ro"`.
- **Shutdown:** if your Docker kills the container before the requests finish, use `docker stop -t 10`.

The [sample docker-compose.yml](../examples/docker-compose.yml) puts frevo in front of two instances of an API: run `docker compose up` in the `examples` folder, and `docker compose stop api-2` shows an outage on the dashboard.

Outside the image, with two or more backends whose names are slow to resolve, a healthy backend may leave the rotation. Setting `UV_THREADPOOL_SIZE=32` before starting frevo solves it; the image already does.

## Streams and WebSocket

They work with no configuration.

- **The response flows as the backend sends it.** Each Server-Sent Event arrives right away, and a download of hundreds of MB does not fill frevo's memory. After the headers, the body has no timeout.
- **A connection that drops midway** drops the client's too, so it knows the response is incomplete. If the client leaves, frevo closes the connection to the backend.
- **The request body** is read in full before being forwarded, within `maxBody`.
- **WebSocket:** after the `101`, frevo copies the bytes both ways, with no idle timeout.

## What it does not do

- **TLS.** frevo only speaks HTTP/1.1, and `X-Forwarded-Proto` is always `http`.
- **HTTP/2 and HTTP/3.**
- **Caching and compressing** responses.
- **Managing the processes** of your backend: use Docker Compose or PM2.

The [comparison with the Vite proxy](vite-proxy.md) says which production bugs stay hidden because of this.
