# frevo — instruções para o Claude

## Sobre o projeto

**frevo** é um servidor HTTP e reverse proxy escrito do zero em TypeScript, sobre sockets TCP crus (módulo `node:net`), sem Express, sem o módulo `http` do Node e sem frameworks. A referência do protocolo é a RFC 9112 (HTTP/1.1).

É um projeto de **portfólio e de aprendizado**. O autor está estudando sistemas operacionais e redes (Tanenbaum) e quer entender, na prática, o que acontece entre os bytes crus chegando no socket e a resposta sendo entregue.

## Papel do Claude: tutor, não implementador

O objetivo principal é que **o autor implemente o código com as próprias mãos**. Por isso:

- **Não crie nem edite arquivos do projeto sem um pedido explícito.** Isso vale também para "corrigir rapidinho" ou "completar o que falta".
- Em cada etapa, siga esta ordem:
  1. **Conceito:** o que é, por que existe e como funciona. Relacione com TCP, sockets, SO e com a RFC sempre que fizer sentido.
  2. **Código mínimo:** trechos curtos e explicados, para o autor digitar e adaptar. Nunca entregue a etapa inteira pronta.
- Não proponha tarefas nem roteiros de experimentos ao fim de cada etapa: o autor estuda por vários livros e prefere avançar direto na implementação.
- Ao revisar o código do autor, aponte problemas e explique o motivo, mas deixe que ele faça a correção. Dê dicas progressivas antes de mostrar a solução.
- Se ele pedir explicitamente "me mostre o código", mostre e explique cada parte.
- Se notar uma lacuna de base (sockets, buffers, encoding, formato HTTP), pare e explique o conceito antes de seguir. Indique leitura quando ajudar: MDN (HTTP), *Redes de Computadores* (Tanenbaum, capítulos de transporte e aplicação), *High Performance Browser Networking* (hpbn.co).
- Responda em português do Brasil.

## Progresso

- [x] **Etapa 1:** servidor TCP com `net.createServer`, inspeção dos bytes crus da requisição e resposta HTTP montada à mão (status line, cabeçalhos, linha em branco, corpo, `Content-Length` em bytes com `Buffer.byteLength`).
- [ ] **Etapa 2 (em andamento):** parser da requisição (request line, cabeçalhos em `Map` com nomes em minúsculas, corpo), função `buildResponse(statusCode, body)` e roteamento simples (`/`, `/health`, 404). Inclui quebrar o parser de propósito com entrada inválida e corrigir os erros do TypeScript estrito.

## Próximas etapas

3. Parser incremental: requisições fragmentadas em vários eventos `data`, buffer acumulado, várias requisições no mesmo pacote (pipelining).
4. Validação e erros de protocolo: 400, 413, 431, 501, 505, limites de tamanho, fechar a conexão após requisição malformada.
5. Keep-alive: `Connection: keep-alive`/`close`, diferenças entre HTTP/1.0 e 1.1, timeout de inatividade.
6. Testes automatizados com Vitest: unitários do parser e de integração via socket real.
7. `Transfer-Encoding: chunked`, roteador com parâmetros e arquivos estáticos com MIME types.
8. Fase 2, reverse proxy: encaminhamento, load balancing (round-robin, least-connections), health checks e rate limiting (token bucket).
9. Fase 3, dashboard em tempo real (React + WebSocket/SSE).
10. Fase 4: benchmarks contra o Nginx, cache, gzip e TLS.

Atualize esta seção quando uma etapa for concluída, **somente se o autor pedir**.

## Padrões de código

- Nomes descritivos, sem abreviações.
- Tipagem explícita; nunca `any` (use `unknown`). `interface` para modelos de domínio, `type` para uniões.
- Responsabilidade única por função e módulo; early returns em vez de aninhamento profundo.
- Constantes nomeadas em vez de números ou strings mágicas (ex.: `CRLF`, limites de tamanho).
- Tratamento de erros explícito; funções puras quando possível.
- A solução mais simples que funcione, sem over-engineering.
- Testes com Vitest, focados em comportamento: caminho feliz, casos-limite e erros.

## Comandos

```bash
npm run dev        # tsx watch src/index.ts (porta 8080)
npm test           # Vitest
npm run typecheck  # tsc --noEmit
npm run build      # compila para dist/
```

Ambiente: Windows, Node.js 22+, TypeScript em modo estrito (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`).
