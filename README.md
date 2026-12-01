# frevo

> HTTP server and reverse proxy built from raw TCP sockets in TypeScript, with no frameworks.

**frevo** é um servidor HTTP e reverse proxy escrito do zero em TypeScript, partindo diretamente de sockets TCP — sem Express, sem o módulo `http` do Node e sem frameworks.

O projeto nasceu com um objetivo de aprendizado: entender, na prática, o que acontece entre o momento em que uma requisição chega como bytes crus e o momento em que ela é entregue ao backend certo. Cada parte — parsing do protocolo HTTP/1.1, conexões keep-alive, balanceamento de carga, health checks e rate limiting — é implementada manualmente, com base na [RFC 9112](https://www.rfc-editor.org/rfc/rfc9112).

O nome vem do frevo, ritmo de Recife conhecido pela velocidade e pelo movimento constante — assim como o tráfego que o proxy distribui.

## Como rodar

Requisitos: Node.js 22 ou superior.

```bash
npm install
npm run dev        # servidor em http://localhost:8080 com recarregamento automático
npm test           # testes unitários e de integração (Vitest)
npm run build      # compila para dist/
npm start          # roda a versão compilada
```

Teste com requisições reais:

```bash
curl -v http://localhost:8080/
curl -X POST -d "olá, frevo" http://localhost:8080/echo
```

Ou fale HTTP "na mão", direto pelo TCP:

```bash
printf 'GET /health HTTP/1.1\r\nHost: localhost\r\n\r\n' | nc localhost 8080
```

## Roadmap

**Fase 1 — Servidor HTTP**
- [ ] Parser de requisições e serializer de respostas
- [ ] Keep-alive, pipelining e timeouts
- [ ] `Transfer-Encoding: chunked`
- [ ] Roteador com parâmetros de rota
- [ ] Arquivos estáticos com MIME types

**Fase 2 — Reverse proxy**
- [ ] Encaminhamento de requisições para backends
- [ ] Load balancing (round-robin e least-connections)
- [ ] Health checks
- [ ] Rate limiting por IP (token bucket)

**Fase 3 — Dashboard em tempo real**
- [ ] Métricas: conexões ativas, req/s, latência, estado dos backends
- [ ] Painel web com atualização via WebSocket/SSE

**Fase 4 — Além do básico**
- [ ] Benchmarks comparando com o Nginx
- [ ] Cache de respostas e compressão gzip
- [ ] TLS (HTTPS)

**Fase 5 — Laboratório de segurança**

Segurança integrada ao desenvolvimento local: a aplicação roda atrás do frevo e recebe alertas e explicações enquanto é desenvolvida.

- [ ] Análise passiva: cabeçalhos de segurança (CSP, HSTS, `X-Content-Type-Options`), flags de cookies (`HttpOnly`, `Secure`, `SameSite`), CORS permissivo, vazamento de dados sensíveis e inspeção de JWT
- [ ] Testes ativos disparados manualmente: IDOR (troca de IDs), payloads de injeção (SQL, XSS), rate limiting e autenticação
- [ ] Modo laboratório: aplicação vulnerável de exemplo com desafios guiados e a correção de cada falha no código
- [ ] Escopo restrito: testes ativos apenas contra alvos declarados explicitamente pelo usuário (ex.: `localhost`)

## Licença

MIT — veja [LICENSE](LICENSE).
