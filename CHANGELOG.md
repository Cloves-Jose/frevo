# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org). From 1.0.0 on, an incompatible change to the command line or to `frevo.config.ts` only comes in a new major version.

## [Unreleased]

## [1.3.0] - 2026-12-23

Any exchange can be replayed from the dashboard, and live traffic shows the newest exchanges first.

### Added

- **Replay request**, in the detail of an exchange: frevo sends the same request again, with the same body and headers, and the dashboard opens the new exchange when it arrives, marked as a replay of the original. The replay goes through the rate limit and chaos like any other request, as if it came from the same client: it counts against that client's rate limit, and the backend sees the same `X-Forwarded-For`. frevo keeps request bodies up to 64 KiB in memory for this, for the last 500 exchanges; the dashboard still shows only their size. A WebSocket request cannot be replayed.
- In the API, `POST /api/exchanges/:id/replay` replays an exchange and answers `202` with the id of the new one, or `404` when it is no longer kept. Every exchange event has `request.replayable`, and a replay has `replayOf`, the id of the original.

### Security

- The dashboard port refuses with `403` a request whose `Origin` is another site, so that a page open in your browser cannot replay your requests.

### Changed

- **Live traffic shows the newest exchanges first**, like the overview. While you are at the top, new exchanges appear there; when you scroll down to read, the rows on screen stay in place as others arrive, and "Go to the top" brings you back.

## [1.2.0] - 2026-12-21

Connections to the backend are reused, and responses on Linux and Docker no longer wait about 40 ms.

### Added

- `reuseConnections: false` in `frevo.config.ts`, for a backend that does not get along with reused connections, such as one that serves a single connection at a time.
- The detail of an exchange in the dashboard says when the connection to the backend was reused, and when the request had to be sent twice because the backend had closed it. In the API, every attempt has a `connection` field: `new`, `reused` or `replaced`.

### Changed

- **Connections to the backend are reused** instead of opened for every request. In a local load of `GET` requests, frevo handles about three times as many per second, and no longer runs out of system ports at that rate. A reused connection that the backend was already closing is replaced without the client noticing. `POST` and `PATCH` always go over a new connection, because they cannot be repeated safely.
- frevo no longer sends `Connection: close` to the backend, except with `reuseConnections: false`.

### Fixed

- **About 40 ms of delay per request on Linux, including the Docker image:** on a persistent connection, the body of a response waited for the client to acknowledge its headers (Nagle's algorithm with delayed acknowledgments). In a test with one request at a time, each one went from 44 ms to 0.5 ms. Windows was not affected on `localhost`.

## [1.1.1] - 2026-12-19

A security fix: update from any earlier version.

### Security

- A request or a response with a lone CR, a lone LF or a null character in its head is now refused, with `400` or `502`. frevo used to forward it, and a backend that reads a lone LF as the end of a line could see a header that frevo had not seen (request smuggling).

### Fixed

- **Provisional responses (1xx) from the backend:** a `103 Early Hints` got a `502`. It now reaches the client, and frevo waits for the final response.
- **`Expect: 100-continue`:** frevo never answered it, so clients such as curl waited about a second before sending a large body. It now answers `100 Continue`, and a body over the limit gets its `413` without being sent.
- **Large `chunked` uploads:** the body was decoded from the beginning with every packet. 49 MB took about 10 seconds, long enough to block the health checks and mark a healthy backend as down. The same upload now takes about 0.2 seconds.
- **Paths with percent-encoding that is not UTF-8**, such as `/caf%e9`: frevo answered `400` itself. The path now reaches the backend as it arrived, and the backend decides.

### Changed

- When the system runs out of ports or files to open another connection, usually in a load test, frevo answers `500` with `error=proxy_internal_error` and says so. It used to blame a healthy backend and take it out of rotation.
- A client that leaves in the middle of a response, such as a closed tab with Server-Sent Events, is no longer a warning in the log: it shows up only with `--log-level debug`.

## [1.1.0] - 2026-12-18

### Added

- **The dashboard in three languages:** English, Spanish and Brazilian Portuguese. It opens in the browser's language, and a selector in the top corner changes it.
- **The terminal and the error responses in the same three languages:** `--help`, the log, the configuration errors and the responses frevo generates follow the system language. `--lang`, or `lang` in `frevo.config.ts`, picks another one.
- **The documentation in Spanish:** the README, the guide, the comparison with the Vite proxy, how to contribute and the security policy.
- **Provenance on npm:** the package is now published by GitHub Actions, and its npm page links to the commit and the build it came from.

### Changed

- The dashboard opens in English when the browser asks for a language it does not speak. Until now it was always in Brazilian Portuguese.
- The terminal messages and the error responses are in English when the system language is not Portuguese or Spanish, and in a container with no language configured. Until now they were always in Brazilian Portuguese: use `--lang pt-BR` to keep them. Headers, error types and the field names of the JSON log are the same in every language.

### Fixed

- In the dashboard overview, a p95 of one second or more ran over the next column. Latencies now use at most three digits, in seconds from 1,000 ms on.

## [1.0.1] - 2026-12-16

### Documentation

- The README explains how to install frevo, and not only how to run it with `npx`.

Nothing changes in how frevo works. This is the first version with a Docker image.

## [1.0.0] - 2026-12-16

The first published version, on npm only.

### Added

- **Reverse proxy** over raw TCP sockets, with no runtime dependencies: HTTP/1.1 with persistent connections, pipelining and chunked encoding, responses streamed with backpressure, Server-Sent Events and WebSocket.
- **Load balancing** between several `--target`s, by round-robin or least-connections (`--balance`), with health checks and a retry on the next backend when the connection never opened.
- **Identifiable errors:** `Proxy-Status` (RFC 9209) on every forwarded response, and a text explaining each error.
- **Limits:** response and connection timeouts (`--timeout`, `connectTimeout`), body size (`maxBody`) and requests per client (`--rate-limit`).
- **Paths:** `--strip-prefix`, and `rewriteTo` per route, which also fixes `Location` and the `Path` of cookies.
- **Forwarding fields:** `X-Forwarded-For`, `-Proto`, `-Host` and `-Prefix`, and `X-Request-Id`.
- **Chaos:** latency, jitter, errors, dropped connections and truncated bodies (`--chaos`), with the ready-made `unstable-backend` scenario.
- **Dashboard** on port 8081, with an overview, live traffic with filters, and the detail of each exchange: the timeline, the headers on both hops and the explanation of failures and CORS blocks. Its data is also available as JSON, Server-Sent Events and JSON Lines.
- **`frevo.config.ts`** with routes and profiles.
- **Structured logs** correlated by `X-Request-Id`, as text or JSON Lines (`--log-format`, `--log-level`).
- **Graceful shutdown** on Ctrl+C and `SIGTERM`.
- **Docker image** for amd64 and arm64.

[Unreleased]: https://github.com/Cloves-Jose/frevo/compare/v1.3.0...main
[1.3.0]: https://github.com/Cloves-Jose/frevo/releases/tag/v1.3.0
[1.2.0]: https://github.com/Cloves-Jose/frevo/releases/tag/v1.2.0
[1.1.1]: https://github.com/Cloves-Jose/frevo/releases/tag/v1.1.1
[1.1.0]: https://github.com/Cloves-Jose/frevo/releases/tag/v1.1.0
[1.0.1]: https://github.com/Cloves-Jose/frevo/releases/tag/v1.0.1
[1.0.0]: https://www.npmjs.com/package/frevo-proxy/v/1.0.0
