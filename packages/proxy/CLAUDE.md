# Pacote do proxy (`frevo-proxy`)

Os caminhos são relativos a esta pasta. As regras gerais estão no `CLAUDE.md` da raiz.

## Pastas de `src/`

| Pasta | O que tem | Pode importar de |
|---|---|---|
| `shared/` | utilitários sem conhecimento de HTTP nem da aplicação | nenhuma |
| `http/` | o protocolo HTTP/1.1, comum ao servidor e ao proxy | `shared` |
| `static/` | arquivos do disco, com proteção contra *path traversal* | `http`, `shared` |
| `traffic/` | o registro de cada troca e o `X-Request-Id`, para qualquer handler | `http`, `shared` |
| `proxy/` | encaminhamento, balanceamento, saúde, limite, pool e túnel | `http`, `shared`, `traffic` (só para descrever os campos do evento) |
| `chaos/` | problemas provocados, por fora do proxy, que não sabe deles | `proxy`, `traffic`, `http`, `shared` |
| `config/` | as opções, da linha de comando ou do `frevo.config.ts` | `chaos`, `proxy`, `http`, `shared`, `dashboard` (só a porta padrão) |
| `dashboard/` | o servidor da 8081: a API e o painel compilado | `traffic`, `http`, `shared`, `static`, `server.ts` |

- O lint confere essas fronteiras (`.oxlintrc.json`); ao mudar uma, mude os dois.
- As dependências apontam para dentro: `index.ts` → `server.ts` → `connection.ts` → `http/` → `shared/`. A `connection.ts` não sabe qual handler recebeu.
- O `dashboard/` recebe os backends por uma interface dele (`BackendSource`), e não importa o `proxy/`.
- Comportamento novo em volta de uma requisição entra como **decorador do `RequestHandler`** (como o limite, o chaos e o registro do tráfego), sem mexer no `proxy-handler.ts`.

## Cuidados

- O corpo da requisição é lido inteiro na memória antes de ser encaminhado (1 MiB por padrão, até 50 MB com `maxBody`); o da resposta passa em stream, com *backpressure*.
- `POST` e `PATCH` vão sempre por uma conexão nova, e nunca são repetidos depois que a conexão abre. Leia [as decisões do pool](../../docs/decisoes/pool-de-conexoes.md) antes de mexer nisso.
- Uma falha do próprio frevo (falta de portas ou de arquivos do sistema) não tira um backend do rodízio (`blamesBackend`).
- O log nunca leva cabeçalhos nem corpo. O registro do tráfego nunca faz uma requisição falhar.
- Os códigos de erro são os da RFC 9209 e não se traduzem; o painel depende deles.
- Uma opção nova entra em `config/options.ts` e vale nas duas fontes, a menos que a decisão diga o contrário; o `--help` exige uma explicação em cada idioma.
- O `package.json` declara o que vai no npm (`files`): um arquivo novo fora dessas pastas não é publicado.

## Testes

- `test/support/` já tem backend falso sobre TCP real, cliente TCP, relógio manual, `LogBook` e eventos prontos.
- Os testes de integração sobem o servidor em porta livre e conversam por socket.
- `test-package/` testa o pacote instalado, e `test-image/`, a imagem; ficam fora do `npm test`.
