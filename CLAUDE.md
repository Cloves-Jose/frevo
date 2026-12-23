# frevo — instruções para o Claude

**frevo** é um reverse proxy para desenvolvimento local com paridade de produção, com um painel em tempo real. O HTTP/1.1 (RFC 9112) é implementado do zero em TypeScript sobre `node:net`. Está publicado: `frevo-proxy` no npm e `ghcr.io/cloves-jose/frevo` no Docker. É também um projeto de portfólio.

Responda em português do Brasil.

## Como trabalhar aqui

- O Claude implementa. Numa mudança que não seja trivial, apresente antes o plano: os arquivos, a abordagem e os riscos.
- Para um bug, escreva primeiro um teste que o reproduza e falhe; depois, a correção.
- Trabalhe num branch: a `main` só recebe PRs com o CI verde. Commits em português, no formato Conventional Commits (`feat:`, `fix:`, `docs:`).
- **Nunca publique nada** (npm, imagem, tag, *release*) sem um pedido explícito do autor. O roteiro está em `/publicar`. Um hook (`.claude/hooks/`) barra esses comandos e o push na `main`; outro roda o lint em cada arquivo editado.
- Uma ideia que não serve ao [escopo](docs/decisoes/escopo.md) é registrada lá, em vez de implementada.

## Pronto significa

1. `npm run check` passa (tipos, lint e todos os testes), com testes do comportamento novo.
2. Se mudou o empacotamento, o build ou o `package.json` do proxy, `npm run test:package` passa; se mudou a imagem, `npm run test:image` (precisa do Docker).
3. O que muda para quem usa o frevo está no `CHANGELOG.md` (em inglês) e, nos três idiomas, no README e no guia (`docs/`).
4. Se uma decisão mudou, o arquivo dela em `docs/decisoes/` também mudou.

Não registre aqui o progresso nem descreva arquivos: o que foi feito fica no Git e no `CHANGELOG.md`. Este arquivo só muda quando uma regra muda.

## Comandos

Rodam a partir da raiz; para um pacote só, `--workspace <nome>`.

```bash
npm run check          # tipos, lint e testes: rode antes de dar algo por pronto
npm run typecheck      # tsc em cada pacote, e o steiger (FSD) no painel
npm run lint           # oxlint: limites de tamanho e fronteiras entre pastas
npm test               # Vitest em todos os pacotes, nos benchmarks e na documentação
npm run dev -- --target localhost:3000  # o proxy na 8080 e a API do painel na 8081
npm run dev:dashboard  # o painel na 5173, junto com o npm run dev
npm run build          # a 8081 serve o último build do painel, que só muda com isto
npm run benchmark      # uns 13 minutos, precisa do Docker e de 8 CPUs
```

Ambiente: Windows, Node.js 22.18+, TypeScript estrito (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`). Rode o Vitest a partir de `D:\Projetos\frevo`, com o drive em maiúsculo: com `d:\`, o Node carrega duas cópias do Vitest, e tudo falha com "failed to find the runner".

## Arquitetura

| Pasta | O que é |
|---|---|
| `packages/proxy` | `frevo-proxy`: o servidor, o reverse proxy e a API do painel ([instruções](packages/proxy/CLAUDE.md)) |
| `packages/events` | `@frevo/events`: o formato dos eventos e os idiomas, sem Node nem DOM |
| `packages/dashboard` | `@frevo/dashboard`: o painel em React ([instruções](packages/dashboard/CLAUDE.md)) |
| `benchmarks`, `docs`, `examples` | o frevo contra o Nginx, a documentação e um `docker-compose.yml` |

- `proxy → events` e `dashboard → events`. O `events` não depende de ninguém, e o proxy nunca importa o painel: só serve a pasta do build.
- **O `proxy` e o `events` não têm dependências de runtime** nem usam o `node:http`: o protocolo do zero é a razão do projeto. Só o painel usa bibliotecas, pelos [critérios dele](docs/decisoes/dashboard.md).
- Entre pacotes, importe pelo nome (`@frevo/events`), nunca por caminho relativo.
- O que altera ou desvia a requisição fica no proxy; o que só a observa fica no futuro analisador ([por quê](docs/decisoes/proxy-e-analisador.md)).
- Um pacote ou uma pasta nova precisa de justificativa.

Antes de mexer numa área, leia a decisão dela em [docs/decisoes](docs/decisoes/README.md). O que foi feito em cada etapa, com os detalhes, está em [docs/historico.md](docs/historico.md): consulte só quando precisar do porquê de algo antigo.

## Padrões de código

O lint barra funções com mais de 20 linhas (30 nos `.tsx`), mais de 3 parâmetros, mais de 2 níveis de bloco, arquivos com mais de 500 linhas, `any`, condições negadas com `else`, ciclos e imports que furam as fronteiras. Não desligue uma regra para passar: divida o código. O que ele não vê:

- **Uma palavra por conceito:** `parse` interpreta texto do protocolo, `decode` desfaz uma codificação, `read` extrai bytes de um buffer, `serialize` produz texto do protocolo e `write` envia ao socket. Um efeito colateral aparece no nome (`appendAndProcess`).
- **Erro esperado é valor:** o que interpreta dados de fora devolve `Result` ou uma união com `kind`; exceção é só para a falha inesperada (disco, socket, bug). Nada de `null` ou `undefined` como sinal de erro.
- **Uma escolha, um lugar:** o mesmo `kind` ou tipo só é decidido uma vez, onde o objeto é criado. Na segunda vez, use um mapa ou polimorfismo.
- **Um nível de abstração por função**, e o arquivo se lê de cima para baixo: cada função é seguida pelas que ela chama.
- **Sem parâmetro booleano:** divida a função ou receba um objeto com o campo nomeado. Uma condição com significado vira uma função com nome afirmativo.
- **Nada de literais mágicos** nem de regras repetidas: a constante ou o helper fica num módulo só.
- **Comando ou consulta**, nunca os dois. A exceção é a leitura incremental, como `RequestStream.next()`.
- **Relógio, acaso e espera são injetados** (`Clock`, `Random`, `Wait`), para os testes os controlarem.
- **Mensagens para pessoas** ficam no `messages.ts` da pasta, em todos os idiomas; só a saída escolhe o idioma.
- **Comentários só com o porquê:** intenção, referência à RFC ou alerta de consequência.
- `interface` para modelos de domínio, `type` para uniões. Arquivos em `kebab-case`; componentes React com o nome do componente.
- A solução mais simples que funcione.

### Testes

Vitest, pelo comportamento e não pela implementação: caminho feliz, casos-limite e erros, um conceito por teste. `test/` espelha `src/`, e os helpers ficam em `test/support/`: procure lá antes de criar outro.
