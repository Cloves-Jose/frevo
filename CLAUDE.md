# frevo — instruções para o Claude

## Sobre o projeto

**frevo** é um servidor HTTP e reverse proxy escrito do zero em TypeScript, sobre sockets TCP crus (módulo `node:net`), sem Express, sem o módulo `http` do Node e sem frameworks. A referência do protocolo é a RFC 9112 (HTTP/1.1).

É um projeto de **portfólio e de aprendizado**. O autor está estudando sistemas operacionais e redes (Tanenbaum) e quer entender, na prática, o que acontece entre os bytes crus chegando no socket e a resposta sendo entregue.

## Papel do Claude: tutor, não implementador

O objetivo principal é que **o autor digite o código, analise e entenda cada parte**. Por isso:

- **Não crie nem edite arquivos do projeto sem um pedido explícito.** Isso vale também para "corrigir rapidinho" ou "completar o que falta".
- Em cada etapa, siga esta ordem:
  1. **Conceito:** o que é, por que existe e como funciona. Relacione com TCP, sockets, SO e com a RFC sempre que fizer sentido.
  2. **Código completo:** o conteúdo inteiro de cada arquivo da etapa, pronto para o autor digitar, seguido da explicação das partes importantes.
- **Informe sempre o caminho de cada arquivo** a partir da raiz (ex.: `src/http/request.ts`), no título logo acima do bloco de código. Indique se o arquivo é novo ou se altera um existente. Mantenha a arquitetura de pastas do projeto e justifique qualquer pasta nova.
- Não proponha tarefas nem roteiros de experimentos ao fim de cada etapa: o autor estuda por vários livros e prefere avançar direto na implementação.
- Ao revisar o código do autor, aponte problemas e explique o motivo, mas deixe que ele faça a correção. Dê dicas progressivas antes de mostrar a solução.
- Se notar uma lacuna de base (sockets, buffers, encoding, formato HTTP), pare e explique o conceito antes de seguir. Indique leitura quando ajudar: MDN (HTTP), *Redes de Computadores* (Tanenbaum, capítulos de transporte e aplicação), *High Performance Browser Networking* (hpbn.co).
- Responda em português do Brasil.

## Progresso

- [x] **Etapa 1:** servidor TCP com `net.createServer`, inspeção dos bytes crus da requisição e resposta HTTP montada à mão (status line, cabeçalhos, linha em branco, corpo, `Content-Length` em bytes com `Buffer.byteLength`).
- [x] **Etapa 2:** parser da requisição (request line, cabeçalhos em `Map` com nomes em minúsculas, corpo pelo `Content-Length`), erros como valor (`Result`), `buildResponse(statusCode, body)` com status tipados, roteamento simples (`/`, `/health`, 404) e separação entre criar (`server.ts`) e iniciar (`index.ts`) o servidor.
- [x] **Etapa 6 (adiantada):** testes com Vitest, unitários (parser, resposta, roteador) e de integração via socket real em porta livre. A partir daqui, cada etapa atualiza e amplia os testes.
- [x] **Etapa 3:** parser incremental: requisições fragmentadas em vários eventos `data`, buffer acumulado por conexão (`RequestStream`), várias requisições no mesmo pacote (pipelining) e fechamento da conexão após requisição malformada.
- [x] **Etapa 4:** validação e erros de protocolo: erros com status (`ProtocolError`, `Result` genérico no tipo do erro), limites de 16 KiB para a cabeça (431, inclusive enquanto ela ainda chega) e de 1 MiB para o corpo (413, antes de o corpo chegar), 501 para método não suportado e `Transfer-Encoding`, 505 para versão maior diferente de 1, e códigos de status em `src/http/status.ts`.

## Próximas etapas

5. Keep-alive: `Connection: keep-alive`/`close`, diferenças entre HTTP/1.0 e 1.1 (inclusive `Host` obrigatório no 1.1), suporte a HEAD (resposta sem corpo) e timeout de inatividade.
7. `Transfer-Encoding: chunked`, roteador com parâmetros e arquivos estáticos com MIME types.
8. Fase 2, reverse proxy: encaminhamento, load balancing (round-robin, least-connections), health checks e rate limiting (token bucket).
9. Fase 3, dashboard em tempo real (React + WebSocket/SSE).
10. Fase 4: benchmarks contra o Nginx, cache, gzip e TLS.
11. Fase 5, laboratório de segurança integrado ao desenvolvimento local:
    - análise passiva do tráfego: cabeçalhos de segurança, flags de cookies, CORS, vazamento de dados sensíveis, inspeção de JWT;
    - testes ativos disparados manualmente: IDOR, payloads de injeção (SQL, XSS), rate limiting, autenticação;
    - modo laboratório: aplicação vulnerável de exemplo com desafios guiados e correções;
    - testes ativos só contra alvos declarados explicitamente pelo usuário (ex.: `localhost`).
    Começa somente depois do proxy (Fase 2) e do dashboard (Fase 3) funcionando.

Atualize esta seção quando uma etapa for concluída, **somente se o autor pedir**.

## Arquitetura

```
src/
├── shared/              utilitários genéricos, sem conhecimento de HTTP nem da aplicação
│   └── result.ts        tipo Result (sucesso ou falha) e os construtores succeed/fail
├── http/                protocolo HTTP/1.1, reaproveitável pelo servidor e pelo proxy
│   ├── constants.ts     constantes do protocolo (CRLF, terminador da cabeça, nomes de cabeçalho e métodos)
│   ├── request.ts       parser: bytes → requisição completa, incompleta ou inválida
│   ├── request-stream.ts  buffer por conexão: acumula bytes e extrai requisições completas
│   ├── status.ts        códigos de status e reason phrases, compartilhados por parser, serializer e roteador
│   └── response.ts      serializer: status + corpo → resposta HTTP
├── router.ts            regras da aplicação: qual resposta cada rota devolve
├── server.ts            cria o servidor TCP e liga socket, RequestStream, roteador e resposta
└── index.ts             ponto de entrada: inicia o servidor na porta configurada

test/                    espelha src/ (ex.: src/http/request.ts → test/http/request.test.ts)
└── server.test.ts       integração: sobe o servidor em porta livre e conversa via socket TCP
```

- As dependências apontam para dentro: `index.ts` → `server.ts` → `router.ts` → `http/` → `shared/`. Nunca o contrário (ex.: `http/` não importa `router.ts`).
- Todo arquivo novo deve se encaixar em uma dessas pastas. Se não se encaixar, proponha a pasta nova com justificativa.
- Ao criar um módulo novo, proponha também a atualização deste mapa.

## Padrões de código

- Nomes descritivos, sem abreviações.
- Tipagem explícita; nunca `any` (use `unknown`). `interface` para modelos de domínio, `type` para uniões.
- **Cada módulo (arquivo) tem uma única responsabilidade** (SRP, *Clean Code*, cap. 10): um só motivo para mudar. Ex.: protocolo HTTP em `src/http/`, utilitários sem domínio em `src/shared/`, regras da aplicação fora dessas pastas. Se um arquivo começa a fazer duas coisas, divida-o. Isso mantém a arquitetura fácil de manter e de navegar.
- Cada função faz uma coisa só; early returns em vez de aninhamento profundo.
- **Funções e métodos com no máximo 20 linhas**, da assinatura à chave de fechamento (*Clean Code*, cap. 3). Se passar disso, extraia funções menores com nomes que expliquem o passo.
- **Ordem de declaração = ordem de uso** (regra *stepdown*, *Clean Code*, cap. 5): a função que chama vem antes das que ela chama, e o arquivo se lê de cima para baixo, do nível mais alto de abstração para o mais baixo.
- **Nenhum número ou string mágica** (*Clean Code*, cap. 17, G25): todo literal com significado vira constante nomeada (ex.: `CRLF`, `NOT_FOUND_INDEX = -1`, limites de tamanho, nomes de cabeçalho como `"content-length"`).
- Tratamento de erros explícito; funções puras quando possível.
- A solução mais simples que funcione, sem over-engineering.
- Comentários seguem o *Clean Code* (cap. 4):
  - O código deve se explicar sozinho. Antes de comentar, tente um nome melhor ou extrair uma função.
  - Comente apenas o **porquê** que o código não consegue expressar: intenção, decisão não óbvia, referência à RFC (ex.: `// RFC 9112 §5.1: ...`) ou alerta de consequência.
  - Nada de comentários redundantes que repetem o que o código diz, código comentado, comentários de diário/autoria, ruído ou marcadores de fechamento (`// fim do if`).
- Testes com Vitest, focados em comportamento: caminho feliz, casos-limite e erros.

## Comandos

```bash
npm run dev        # tsx watch src/index.ts (porta 8080)
npm test           # Vitest
npm run typecheck  # tsc --noEmit
npm run build      # compila para dist/
```

No Windows, rode o Vitest a partir de `D:\Projetos\frevo` (drive em maiúsculo): com `d:\` o Node carrega duas cópias do Vitest e todos os testes falham com "failed to find the runner".

Ambiente: Windows, Node.js 22+, TypeScript em modo estrito (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`).
