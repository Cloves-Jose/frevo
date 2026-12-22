[English](guide.md) · Português · [Español](guia.es.md)

# Guia do frevo

Neste guia, `frevo` é o comando instalado. Sem instalar, use `npx frevo-proxy` no lugar dele; a partir do repositório, `npm start --`.

- [Encaminhar para um backend](#encaminhar-para-um-backend)
- [Várias instâncias](#várias-instâncias)
- [Prazos e limites](#prazos-e-limites)
- [Simular problemas](#simular-problemas)
- [Saber de onde veio um erro](#saber-de-onde-veio-um-erro)
- [O painel](#o-painel)
- [O log](#o-log)
- [O idioma](#o-idioma)
- [O arquivo de configuração](#o-arquivo-de-configuração)
- [Docker](#docker)
- [Streams e WebSocket](#streams-e-websocket)
- [O que ele não faz](#o-que-ele-não-faz)

## Encaminhar para um backend

```bash
frevo --target localhost:3000
curl http://localhost:8080/qualquer/rota   # chega ao backend como /qualquer/rota
```

O `--target` aceita `3000`, `localhost:3000` ou `http://localhost:3000`. O frevo atende na 8080 e o painel, na 8081; com uma delas ocupada, escolha outras: `--port 9000 --dashboard-port 9001`.

O backend recebe também `X-Forwarded-For`, `X-Forwarded-Proto` e `X-Forwarded-Host`, com o endereço do cliente, o protocolo e o host que ele pediu, e um `X-Request-Id`, que volta na resposta. Com ele, a requisição vista no DevTools é encontrada no log do backend. Se o cliente já enviar um aceitável (sem espaços nem vírgulas, até 200 caracteres), o frevo o mantém.

Se o front chama `/api/...` e o backend não conhece esse prefixo, o `--strip-prefix` o remove antes de encaminhar, e conta ao backend o que removeu em `X-Forwarded-Prefix`:

```bash
frevo --target localhost:3000 --strip-prefix /api
curl http://localhost:8080/api/users   # chega ao backend como /users
```

Ele só muda a requisição: um redirecionamento do backend sem o prefixo quebra aqui como quebraria em produção, atrás de um proxy que não o corrige. Para o frevo corrigir também a resposta, use o [`rewriteTo`](#caminho-diferente-no-backend) de uma rota.

No Git Bash do Windows, um argumento que começa com `/` é convertido em caminho do Windows antes de chegar ao frevo. Escreva `//api` ou use `MSYS_NO_PATHCONV=1`.

Com Ctrl+C, o frevo para de aceitar conexões, termina as requisições em andamento em até 5 s e sai. Um segundo Ctrl+C encerra na hora.

## Várias instâncias

Repita o `--target`, e o frevo distribui as requisições. É o jeito de descobrir, na própria máquina, um estado guardado na memória de uma instância (sessão, cache) que as outras não veem:

```bash
frevo --target localhost:3000 --target localhost:3001
frevo --target localhost:3000 --target localhost:3001 --balance least-connections
```

O padrão é o rodízio (`round-robin`). Com `least-connections`, cada requisição vai para a instância com menos requisições em andamento, e uma instância lenta recebe menos tráfego.

**Uma instância fora do ar sai do rodízio sozinha.** O frevo sonda cada backend a cada 2 s, abrindo uma conexão TCP. Se uma requisição encontra a instância fora antes da sonda, ela é repetida na próxima de pé, só quando a conexão nem abriu, o que é seguro até para um `POST`. Com todas fora, a resposta é um `503` com o motivo de cada uma.

**Ensaie um deploy:** com requisições passando, reinicie uma instância e depois a outra, e acompanhe no painel. Uma instância que encerra em ordem não deixa nenhum erro. Se ela morre no meio do trabalho, as requisições que estavam nela viram `502`: é o sinal de que o seu backend ainda não trata o `SIGTERM`. No Windows, encerre a instância com Ctrl+C no terminal dela; fechar o processo de outra forma o mata sem aviso.

## Prazos e limites

| O que | Padrão | Como mudar | Além do limite |
|---|---|---|---|
| Resposta do backend | 30 s | `--timeout 5m` (`ms`, `s` ou `m`) | `504` |
| Conexão com o backend | 5 s | `connectTimeout`, só no arquivo | tratado como fora do ar |
| Corpo da requisição | 1 MiB | `maxBody`, só no arquivo, até `50mb` | `413` |
| Cabeçalhos da requisição | 16 KiB | fixo | `431` |
| Requisições por cliente | sem limite | `--rate-limit 10/s` ou `600/m` | `429` com `Retry-After` |

O prazo de resposta vale até os cabeçalhos dela chegarem. Para depurar o backend parado num *breakpoint* sem levar um `504`, use `--timeout 5m`.

As conexões com o backend são reaproveitadas, como em muitos proxies de produção, e uma conexão sem uso fecha em até 4 s. Se o backend fechar uma delas no instante em que uma requisição sai, o frevo a repete por uma conexão nova, e o painel avisa, porque ela pode aparecer duas vezes no log do backend. `POST` e `PATCH` não são repetidos: saem sempre por uma conexão nova. Se o seu backend só atende uma conexão por vez, uma conexão sem uso pode deixar as outras requisições esperando: com `reuseConnections: false` no arquivo, cada requisição abre a sua.

No limite de requisições, cada cliente, pelo endereço da conexão, ganha um *token bucket*: com `10/s`, cabem 10 requisições de uma vez, e as fichas voltam ao longo de 1 s. A requisição recusada não chega ao backend.

## Simular problemas

O `--chaos` provoca o que um backend local quase nunca tem. O cenário pronto deixa o backend lento, de 100 a 500 ms a mais, e faz 20% das respostas falharem:

```bash
frevo --target localhost:3000 --chaos unstable-backend
frevo --target localhost:3000 --chaos latency=200ms,jitter=50ms       # cada requisição espera de 150 a 250 ms
frevo --target localhost:3000 --chaos error=10%,drop=5%,cut=5%        # a chance de cada falha
```

| Falha | O que o cliente recebe |
|---|---|
| `error` | um `500` no lugar da resposta do backend |
| `drop` | um `502`, como se o backend tivesse derrubado a conexão |
| `cut` | o status de sucesso e só uma parte do corpo, com a conexão derrubada no meio |

A falha acontece **depois** de o backend atender a requisição: um `POST` que falhou aqui pode ter sido gravado, como em produção. É o jeito de descobrir se uma nova tentativa do cliente grava duas vezes.

O chaos nunca se disfarça: a resposta leva `X-Frevo-Chaos: latency=187ms, fault=drop`, e o log e o painel dizem o que foi simulado. Num WebSocket ou num stream, só a abertura atrasa, e um WebSocket não sofre falhas. Para limitar a banda ou simular uma rede ruim em detalhe, use o DevTools do navegador ou o [Toxiproxy](https://github.com/Shopify/toxiproxy).

## Saber de onde veio um erro

Toda resposta encaminhada leva o cabeçalho `Proxy-Status` ([RFC 9209](https://www.rfc-editor.org/rfc/rfc9209)):

```
Proxy-Status: frevo; error=connection_refused; next-hop="localhost:3000"    ← o frevo gerou: o backend recusou a conexão
Proxy-Status: frevo; error=http_response_timeout; next-hop="localhost:3000" ← o frevo desistiu de esperar
Proxy-Status: frevo; received-status=502; next-hop="localhost:3000"         ← o 502 veio do backend; o frevo só repassou
Proxy-Status: frevo; error=destination_not_found                            ← nenhuma rota do arquivo atende o caminho
Proxy-Status: frevo; error=http_request_error                               ← o frevo recusou a requisição antes de encaminhá-la
```

| Status gerado pelo frevo | Quando |
|---|---|
| `400`, `408`, `413`, `431`, `501`, `505` | a requisição chegou malformada, devagar demais, grande demais, ou pede algo que o frevo não atende |
| `404` | nenhuma rota do `frevo.config.ts` atende o caminho |
| `429` | o cliente passou do `--rate-limit` |
| `500` | o sistema ficou sem portas ou arquivos para abrir mais uma conexão, em geral num teste de carga |
| `502` | o backend derrubou a conexão ou mandou uma resposta inválida |
| `503` | nenhum backend de pé |
| `504` | o backend não respondeu no prazo |

O corpo dessas respostas explica em texto o que aconteceu e o que conferir.

## O painel

Abra http://localhost:8081.

- **Visão geral:** o último minuto (requisições por segundo, tempo até o primeiro byte, erros por quem os gerou), o estado de cada backend e a última falha, com a explicação.
- **Tráfego ao vivo:** cada requisição no momento em que passa, as mais novas em cima, com filtros que ficam na URL. Dá para pausar, limpar e exportar. Uma resposta que o navegador bloqueia por CORS aparece marcada.
- **Detalhe de uma troca:** clique num caminho. Mostra o que aconteceu e o que fazer, quanto cada passo levou, o que mudou em cada cabeçalho e por quê, e a resposta do backend ao lado da que o cliente recebeu. "Copiar como curl" copia a requisição como um comando curl, e "Repetir requisição" a envia de novo, com o mesmo corpo e os mesmos cabeçalhos: ela passa pelo limite e pelo chaos como qualquer outra e sai como se viesse do mesmo cliente, que tem a cota dele gasta no limite e o mesmo `X-Forwarded-For` no backend. No tráfego, ela aparece como a repetição da original.

Ele abre no idioma do navegador ou, se não fala o seu, em inglês. O seletor no canto superior muda o idioma, e a escolha fica guardada naquele navegador.

O painel mostra cabeçalhos reais. Por isso, ele só escuta na própria máquina (`127.0.0.1`), e os que levam credenciais (`Authorization`, `Proxy-Authorization`, `Cookie` e `Set-Cookie`) ficam mascarados até você pedir para ver. O painel não mostra os corpos, só o tamanho deles; o frevo guarda os de até 64 KiB, para repetir a requisição, e não guarda um pedido de WebSocket. Tudo fica na memória, nas últimas 500 trocas, e some quando o frevo encerra.

Os mesmos dados estão numa API, para outras ferramentas. **Nela, as credenciais não são mascaradas:** cuidado ao compartilhar um arquivo exportado.

```bash
curl http://127.0.0.1:8081/api/snapshot             # configuração, backends, métricas e as últimas trocas, em JSON
curl -N "http://127.0.0.1:8081/api/events?since=0"  # o mesmo, ao vivo, em Server-Sent Events
curl -O http://127.0.0.1:8081/api/traffic.jsonl     # as últimas trocas, uma por linha
curl -X POST http://127.0.0.1:8081/api/exchanges/12/replay  # repete a troca 12; a resposta traz o id da nova
```

## O log

Uma linha por requisição, com o `X-Request-Id`, e a explicação de cada erro do proxy logo antes:

```
14:03:12.481 INFO  GET /api/users → 200 em 12 ms, 4213 B, por localhost:3000  req=3f2a9c1e-…
14:03:13.020 WARN  Resposta 429 do proxy: O frevo recusou a requisição antes de encaminhá-la: …  req=8b10e4d2-…
14:03:13.020 WARN  GET /pedido → 429 http_request_denied (frevo) em 0 ms, 132 B  req=8b10e4d2-…
```

Para uma ferramenta (`jq`, Loki, Datadog), `--log-format json` escreve um objeto por linha:

```bash
frevo --target localhost:3000 --log-format json | jq 'select(.status >= 500)'
```

Com `--log-level debug`, aparece o detalhe de cada conexão; com `warn`, só os avisos e os erros. O log não leva cabeçalhos nem corpos.

## O idioma

O frevo fala português do Brasil (`pt-BR`), inglês (`en`) e espanhol (`es`), e inglês para qualquer outro idioma.

- **O terminal e as respostas de erro** seguem o idioma do sistema. O `--lang en`, ou `lang: "en"` no arquivo de configuração, escolhe outro.
- **O painel** segue o idioma do navegador, com um seletor para trocar. O `--lang` não muda o painel.
- **Num contêiner**, sem um idioma configurado, o frevo escreve em inglês.

O que outras ferramentas leem é igual em todos os idiomas: os cabeçalhos, os campos do log em JSON (só muda o texto de `msg`, `error` e `stack`) e os tipos de erro, como `connection_refused`, que são os nomes padrão da RFC 9209.

## O arquivo de configuração

Nada disso exige um arquivo. Quando o comando fica longo, ou o time quer versionar as opções junto com o projeto, crie um `frevo.config.ts` na pasta em que você roda o frevo:

```ts
import type { FrevoConfig } from "frevo-proxy";

export default {
  targets: ["localhost:3000"],
  stripPrefix: "/api",
  profiles: {
    instavel: { chaos: "unstable-backend" },
    producao: { targets: ["localhost:3000", "localhost:3001"], rateLimit: "10/s", maxBody: "10mb" },
  },
} satisfies FrevoConfig;
```

| Opção | Na linha de comando | Exemplo |
|---|---|---|
| `targets` | `--target`, repetido | `["localhost:3000"]` |
| `routes` | — | veja [Rotas](#rotas-mais-de-um-serviço-na-mesma-porta) |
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
| `lang` | `--lang` | `"pt-BR"` |
| `profiles` | `--profile` escolhe um | `{ instavel: { … } }` |

- Um perfil muda só o que declara. Em caso de conflito, vale a linha de comando, depois o perfil, depois as opções gerais.
- `--config outro.ts` lê outro arquivo.
- O `import type` é opcional: serve para o editor completar e conferir as opções, com o pacote `frevo-proxy` instalado no projeto.
- Num projeto com `"type": "commonjs"`, use o nome `frevo.config.mts`.
- O arquivo é código e roda na partida, como um `vite.config.ts`. O frevo só o procura na pasta atual e diz no log qual leu.

### Rotas: mais de um serviço na mesma porta

Para o front falar com vários serviços pela mesma origem, troque o `targets` por `routes`:

```ts
export default {
  routes: {
    "/api": { targets: ["localhost:3000", "localhost:3001"], balance: "least-connections" },
    "/auth": { targets: ["localhost:4000"] },
    "/": { targets: ["localhost:5173"] },
  },
};
```

- Vence o prefixo mais longo, em qualquer ordem. `/apis` não é `/api`.
- A rota `"/"` recebe o resto. Sem ela, um caminho que nenhuma rota atende recebe um `404` do frevo, com a lista das que existem.
- O `balance` de uma rota vale sobre o geral. O limite de requisições, o chaos e os prazos valem para todas.
- Um `--target` na linha de comando substitui todas as rotas do arquivo.

### Caminho diferente no backend

O `rewriteTo` diz o que o backend recebe no lugar do prefixo:

```ts
export default {
  routes: {
    "/api": { targets: ["localhost:3000"], rewriteTo: "/v1" }, // /api/users chega como /v1/users
    "/auth": { targets: ["localhost:4000"], rewriteTo: "/" },  // /auth/login chega como /login
  },
};
```

Na resposta, o frevo desfaz a troca:

- **`Location`:** um redirecionamento para `/v1/login` chega ao navegador como `/api/login`. Os que vão para outro site não mudam.
- **`Path` dos cookies:** `Path=/v1` vira `Path=/api`. `Path=/` não muda, porque já vale para todas as rotas.
- **Corpo:** não é reescrito. Um link absoluto no HTML ou no JSON continua com o caminho do backend.

## Docker

A imagem é publicada para amd64 e arm64:

```bash
docker run --rm -p 8080:8080 -p 127.0.0.1:8081:8081 ghcr.io/cloves-jose/frevo --target host.docker.internal:3000
```

- **O backend:** dentro do contêiner, `localhost` é o próprio contêiner. Para um backend que roda na sua máquina, use `host.docker.internal` (no Linux, acrescente `--add-host host.docker.internal:host-gateway`, e o backend precisa ouvir em `0.0.0.0`). Para outro contêiner, use o nome do serviço.
- **O painel:** já vai na imagem, em http://localhost:8081. Publique a porta dele com `127.0.0.1:` na frente, como acima: `-p 8081:8081` deixaria os cabeçalhos, com as credenciais, ao alcance da rede.
- **O `frevo.config.ts`:** monte a pasta dele em `/config`: `-v "${PWD}:/config:ro"`.
- **O encerramento:** se o seu Docker mata o contêiner antes de as requisições terminarem, use `docker stop -t 10`.

O [docker-compose.yml de exemplo](../examples/docker-compose.yml) põe o frevo na frente de duas instâncias de uma API: `docker compose up` na pasta `examples`, e `docker compose stop api-2` mostra uma queda no painel.

Fora da imagem, com dois ou mais backends cujos nomes demoram a ser resolvidos, um backend saudável pode sair do rodízio. Definir `UV_THREADPOOL_SIZE=32` antes de iniciar o frevo resolve; a imagem já define.

## Streams e WebSocket

Funcionam sem configuração.

- **A resposta passa conforme o backend a envia.** Cada evento de um Server-Sent Events chega na hora, e um download de centenas de MB não ocupa a memória do frevo. Depois dos cabeçalhos, o corpo não tem prazo.
- **Uma conexão que cai no meio** derruba a do cliente, que percebe que a resposta veio incompleta. Se o cliente for embora, o frevo encerra a conexão com o backend.
- **O corpo da requisição** é lido inteiro antes de ser encaminhado, dentro do `maxBody`.
- **WebSocket:** depois do `101`, o frevo copia os bytes nos dois sentidos, sem prazo de ociosidade.

## O que ele não faz

- **TLS.** O frevo só fala HTTP/1.1, e o `X-Forwarded-Proto` é sempre `http`.
- **HTTP/2 e HTTP/3.**
- **Cache e compressão** de respostas.
- **Gerenciar os processos** do seu backend: use o Docker Compose ou o PM2.

A [comparação com o proxy do Vite](proxy-do-vite.md) diz quais bugs de produção continuam escondidos por causa disso.
