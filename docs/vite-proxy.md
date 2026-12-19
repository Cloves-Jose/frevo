English · [Português](proxy-do-vite.md) · [Español](proxy-de-vite.md)

# Why not just the Vite proxy?

The Vite proxy (`server.proxy`) and frevo sit in the same place, between the front end and the back end, but they solve different problems. The Vite proxy is a convenience: it lets the front end on `localhost:5173` talk to the API without running into CORS, and it tries to interfere as little as possible. frevo does the opposite: it enforces timeouts and limits, like a production proxy, and shows what happened. By being so transparent, the Vite proxy hides bugs that only appear after the deploy. The last column says which ones frevo reproduces:

| Behavior | Vite proxy (default) | Production (nginx, load balancer) | The hidden bug | With frevo |
| --- | --- | --- | --- | --- |
| Timeouts | No time limit | Cut at around 60 s | A long request works locally and becomes a 504 in production | **Reproduces it:** 504 after 30 s (`--timeout 60s` to mimic production) |
| Connection reuse | A new connection per request | Keep-alive connections are reused | If the back end closes the idle connection before the proxy does (Node's default `keepAliveTimeout` is 5 s), you get intermittent 502s | **Does not:** it reuses connections, but gives them up before the back end does (after 4 s) and sends the request again when one drops |
| Buffering | Streams through | nginx buffers the response by default | An SSE that arrives event by event locally arrives in one block, or never, in production | **Does not:** it also streams through |
| Body size | No limit | 1 MB by default in nginx (`client_max_body_size`) | An upload works locally and becomes a 413 | **Reproduces it:** 413 above 1 MB (configurable with `maxBody`) |
| Header size | Node's limit (16 KB) | Smaller per-field limits in nginx | Large cookies or JWTs become a 400 | **Does not:** its limit is also 16 KB, with a 431 above it |
| `Host` and `X-Forwarded-*` | The browser's `Host` goes through untouched (`changeOrigin` replaces it with the back end's), and `X-Forwarded-*` is only sent with `xfwd` | Sent by the proxy, where TLS ends | The back end thinks it is on `http`: wrong redirects, `Secure` cookies not sent and broken OAuth `redirect_uri` | **Partly:** it keeps `Host` and sends `X-Forwarded-*`, but has no TLS: `X-Forwarded-Proto` is always `http` |
| Back end down | An error in the terminal and a generic response | 502 or 504 with an HTML page | A front end that calls `response.json()` breaks on the error page | **Partly:** a 503 explained in plain text, which also breaks `response.json()` |
| Several instances | One back end only | Load balancing | Sessions kept in memory and WebSockets tied to one instance stop working | **Reproduces it:** repeat `--target` |
| Idle WebSocket | Stays open forever | Dropped by the idle timeout | Without a periodic ping, the socket dies and the front end does not notice | **Does not:** it also stays open |

For problems that a local back end almost never has, there is `--chaos`: latency, `500` responses, dropped connections and responses cut in half. Whatever is marked "does not" stays hidden with frevo too: test it in an environment with the same proxy as production.

## What about the back end?

Back-end developers usually do not use the Vite proxy at all: they call the API directly, with curl, Postman, integration tests or a front end pointed at `localhost:3000`. For the back end, "too transparent" means having no proxy whatsoever. In development it talks straight to the client; in production there is always someone in between, who changes what the back end sees and what happens to its responses:

| Situation | No proxy (development) | Behind a proxy (production) | The hidden bug | With frevo |
| --- | --- | --- | --- | --- |
| Client IP | `remoteAddress` is the real IP | `remoteAddress` is always the proxy's IP | Rate limiting blocks everyone together and the logs show a single IP; or, if you trust any `X-Forwarded-For`, clients forge their own IP | **Reproduces it:** the IP that connected goes at the end of `X-Forwarded-For` |
| HTTPS | The back end sees the protocol the client used | TLS ends at the proxy and the back end receives `http` | Redirect loops in middleware that forces HTTPS, absolute URLs with `http://` and trouble with `Secure` cookies | **Does not:** without TLS, `X-Forwarded-Proto` is always `http` |
| Path prefix | The path arrives as requested | The proxy receives `/api/users` and delivers `/users` | Redirects and `Location` headers leave without the prefix and break | **Reproduces it:** `--strip-prefix /api`, with the prefix in `X-Forwarded-Prefix` |
| Keep-alive | Each client opens its own connections | The proxy reuses connections for longer than the back end keeps them (Node's default `keepAliveTimeout` is 5 s) | Intermittent 502s that never show up in the application logs | **Does not:** it reuses connections, but gives them up before the back end does (after 4 s) and sends the request again when one drops |
| Timeouts | The client waits as long as it takes | The proxy cuts the request, but the back end keeps working | Work done for nobody and, if the client retries, a POST executed twice | **Reproduces it:** a 504 at the deadline (`--timeout`) |
| Errors from the middleman | Every error goes through the back end | 413, 400 and 502/504 are generated by the proxy | The front end sees the error and the back end's log has nothing | **Reproduces it:** and `Proxy-Status`, the log and the dashboard say who generated it |
| Several instances | A single process | Load balancing across instances | In-memory sessions, caches, counters, WebSocket rooms and scheduled jobs diverge or run twice | **Reproduces it:** repeat `--target` |
| Deploys and health checks | Restarting the process affects nobody | The balancer keeps sending traffic to the instance that is leaving | Without a graceful shutdown, every deploy drops requests in flight; a health check that always answers 200 keeps a broken instance receiving traffic | **Partly:** with two `--target`s, restarting one shows what is lost; the probe only opens a TCP connection, without reading an HTTP response |
| Streaming | SSE arrives event by event | The proxy may buffer the response and drop idle connections | Without disabling buffering (`X-Accel-Buffering: no` in nginx) and without a heartbeat, SSE stalls or drops | **Does not:** it streams through and does not drop a silent stream |

In the dashboard, each exchange shows the request line and headers as frevo received them and as it sent them to the back end, with credentials masked. For bodies, only the size is recorded.
