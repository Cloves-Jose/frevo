# frevo

> HTTP server and reverse proxy built from raw TCP sockets in TypeScript, with no frameworks.

**frevo** é um servidor HTTP e reverse proxy escrito do zero em TypeScript, partindo diretamente de sockets TCP — sem Express, sem o módulo `http` do Node e sem frameworks.

O projeto nasceu com um objetivo de aprendizado: entender, na prática, o que acontece entre o momento em que uma requisição chega como bytes crus e o momento em que ela é entregue ao backend certo. Cada parte — parsing do protocolo HTTP/1.1, conexões keep-alive, balanceamento de carga, health checks e rate limiting — é implementada manualmente, com base na [RFC 9112](https://www.rfc-editor.org/rfc/rfc9112).

O nome vem do frevo, ritmo de Recife conhecido pela velocidade e pelo movimento constante — assim como o tráfego que o proxy distribui.

## Por que não usar só o proxy do Vite?

O proxy do Vite (`server.proxy`) e o frevo ficam no mesmo lugar, entre o front-end e o back-end, mas resolvem problemas diferentes. O proxy do Vite é uma conveniência: faz o front em `localhost:5173` conversar com a API sem esbarrar em CORS e tenta interferir o mínimo possível. O frevo faz o contrário: aplica prazos e limites, como um proxy de produção, e mostra o que aconteceu. Por ser transparente demais, o proxy do Vite esconde bugs que só aparecem depois do deploy. A última coluna diz quais deles o frevo reproduz:

| Comportamento | Proxy do Vite (padrão) | Produção (nginx, load balancer) | O bug escondido | No frevo |
| --- | --- | --- | --- | --- |
| Timeouts | Sem limite de tempo | Corte por volta de 60 s | Uma requisição longa funciona localmente e vira 504 em produção | **Reproduz:** 504 depois de 30 s (`--timeout 60s` para imitar a produção) |
| Reaproveitamento de conexão | Uma conexão nova por requisição | Conexões keep-alive reaproveitadas | Se o back-end fecha a conexão ociosa antes do proxy (o `keepAliveTimeout` padrão do Node é 5 s), surgem 502 intermitentes | **Não reproduz:** também abre uma conexão nova por requisição |
| Buffering | Repassa em streaming | O nginx acumula a resposta por padrão | Um SSE que chega evento por evento localmente chega em bloco, ou não chega, em produção | **Não reproduz:** também repassa em streaming |
| Tamanho do corpo | Sem limite | 1 MB por padrão no nginx (`client_max_body_size`) | Um upload funciona localmente e vira 413 | **Reproduz:** 413 acima de 1 MB (configurável com `maxBody`) |
| Tamanho dos cabeçalhos | Limite do Node (16 KB) | Limites menores por campo no nginx | Cookies ou JWT grandes viram 400 | **Não reproduz:** o limite também é de 16 KB, com 431 acima dele |
| `Host` e `X-Forwarded-*` | O `Host` do navegador passa intacto (o `changeOrigin` o troca pelo do back-end), e os `X-Forwarded-*` só vão com `xfwd` | Enviados pelo proxy, com o TLS terminando nele | O back-end acha que está em `http`: redirects errados, cookies `Secure` não enviados e `redirect_uri` de OAuth quebrado | **Em parte:** mantém o `Host` e envia os `X-Forwarded-*`, mas sem TLS: o `X-Forwarded-Proto` é sempre `http` |
| Back-end fora do ar | Erro no terminal e resposta genérica | 502 ou 504 com uma página HTML | O front que faz `response.json()` quebra ao ler a página de erro | **Em parte:** 503 com uma explicação em texto, que também quebra o `response.json()` |
| Várias instâncias | Um back-end só | Balanceamento de carga | Sessão guardada em memória e WebSocket preso a uma instância deixam de funcionar | **Reproduz:** repita o `--target` |
| WebSocket ocioso | Fica aberto indefinidamente | Derrubado pelo timeout de ociosidade | Sem ping periódico, o socket morre e o front não percebe | **Não reproduz:** também fica aberto |

Para provocar problemas que um back-end local quase nunca tem, o frevo tem o `--chaos`: latência, respostas `500`, conexões derrubadas e respostas cortadas no meio. O que está como "não reproduz" continua escondido também com o frevo: teste num ambiente com o mesmo proxy da produção.

### E do lado do back-end?

Quem desenvolve o back-end normalmente nem usa o proxy do Vite: testa a API direto, com curl, Postman, testes de integração ou o front apontado para `localhost:3000`. Para o back-end, o "transparente demais" é a ausência total de proxy. Em desenvolvimento, ele conversa direto com o cliente; em produção, sempre existe alguém no meio, e esse intermediário muda o que o back-end vê e o que acontece com as respostas dele:

| Situação | Sem proxy (desenvolvimento) | Atrás de um proxy (produção) | O bug escondido | No frevo |
| --- | --- | --- | --- | --- |
| IP do cliente | `remoteAddress` é o IP real | `remoteAddress` é sempre o IP do proxy | O rate limiting bloqueia todo mundo junto e os logs mostram um único IP; ou, confiando em qualquer `X-Forwarded-For`, o cliente falsifica o próprio IP | **Reproduz:** o IP de quem conectou vai ao fim do `X-Forwarded-For` |
| HTTPS | O back-end recebe o protocolo que o cliente usou | O TLS termina no proxy e o back-end recebe `http` | Loop de redirect no middleware que força HTTPS, URLs absolutas com `http://` e problemas com cookies `Secure` | **Não reproduz:** sem TLS, o `X-Forwarded-Proto` é sempre `http` |
| Prefixo de caminho | O caminho chega como foi pedido | O proxy recebe `/api/users` e entrega `/users` | Redirects e o cabeçalho `Location` saem sem o prefixo e quebram | **Reproduz:** `--strip-prefix /api`, com o prefixo no `X-Forwarded-Prefix` |
| Keep-alive | Cada cliente abre as próprias conexões | O proxy reaproveita conexões por mais tempo que o back-end (o `keepAliveTimeout` padrão do Node é 5 s) | 502 intermitentes que nunca aparecem nos logs da aplicação | **Não reproduz:** abre uma conexão nova por requisição |
| Timeouts | O cliente espera o tempo que for preciso | O proxy corta a requisição, mas o back-end continua processando | Trabalho feito para ninguém e, se o cliente tentar de novo, um POST executado duas vezes | **Reproduz:** 504 no fim do prazo (`--timeout`) |
| Erros do intermediário | Todo erro passa pelo back-end | 413, 400 e 502/504 são gerados pelo proxy | O front vê o erro e o log do back-end não tem nada | **Reproduz:** e o `Proxy-Status`, o log e o painel dizem quem gerou o erro |
| Várias instâncias | Um processo só | Balanceamento de carga entre instâncias | Sessões, cache, contadores, salas de WebSocket e tarefas agendadas em memória divergem ou rodam duas vezes | **Reproduz:** repita o `--target` |
| Deploy e health checks | Reiniciar o processo não afeta ninguém | O balanceador continua mandando tráfego para a instância que está saindo | Sem desligamento gracioso, cada deploy derruba requisições em andamento; um health check que sempre responde 200 mantém uma instância quebrada recebendo tráfego | **Em parte:** com dois `--target`, reiniciar um deles mostra o que se perde; a sonda só abre uma conexão TCP, sem ler uma resposta HTTP |
| Streaming | O SSE chega evento por evento | O proxy pode acumular a resposta e derrubar conexões ociosas | Sem desligar o buffering (`X-Accel-Buffering: no` no nginx) e sem heartbeat, o SSE trava ou cai | **Não reproduz:** repassa em streaming e não derruba um stream em silêncio |

No painel, cada troca mostra a linha e os cabeçalhos da requisição como o frevo os recebeu e como os enviou ao back-end, com as credenciais mascaradas. Do corpo, só o tamanho é registrado.

## Como rodar

Requisitos: Node.js 22.18 ou superior, a primeira versão 22 que lê o `frevo.config.ts` sem opção extra.

```bash
npm install
npm test           # testes unitários e de integração (Vitest)
npm run test:package   # compila, empacota, instala numa pasta vazia e testa o frevo instalado
npm run test:image     # constrói a imagem Docker e a testa
```

Há três jeitos de rodar, conforme o que você vai fazer:

**Para usar o frevo**, um processo só, com o proxy na 8080 e a API e o painel na 8081:

```bash
npm run build      # compila o formato dos eventos, o painel e o proxy (de novo só quando o código muda)
npm start          # servidor em http://localhost:8080, painel em http://localhost:8081
npm start -- --target localhost:3000   # reverse proxy: encaminha tudo para o backend em localhost:3000
```

**Para desenvolver o proxy**, pela fonte, reiniciando a cada mudança no código:

```bash
npm run dev        # servidor em http://localhost:8080
npm run dev -- --target localhost:3000
```

A 8081 serve o painel do último `npm run build`; sem build, só a API responde, e a página explica como compilar.

**Para desenvolver o painel**, em dois terminais:

```bash
npm run dev            # terminal 1: o frevo, com a API na 8081
npm run dev:dashboard  # terminal 2: o painel em http://localhost:5173, recarregado a cada mudança
```

Abra a **5173**: ela repassa `/api` à 8081 e mostra o código que você está editando. A 8081 continua com o último build.

O repositório é um monorepo com npm workspaces: o proxy fica em `packages/proxy` (o pacote `frevo-proxy`), o painel em `packages/dashboard` (React, Vite, Tailwind e react-router, organizado pelo Feature-Sliced Design; as bibliotecas ficam só no painel, e o proxy continua sem dependências de runtime) e o formato dos eventos de tráfego, compartilhado pelos dois, em `packages/events` (`@frevo/events`). Os comandos acima rodam a partir da raiz.

Teste com requisições reais:

```bash
curl -v http://localhost:8080/
curl -X POST -d "olá, frevo" http://localhost:8080/echo
```

Ou fale HTTP "na mão", direto pelo TCP:

```bash
printf 'GET /health HTTP/1.1\r\nHost: localhost\r\n\r\n' | nc localhost 8080
```

Como reverse proxy, na frente de um backend que já roda em `localhost:3000`:

```bash
npm run dev -- --target localhost:3000
curl -v http://localhost:8080/qualquer/rota   # chega ao backend como /qualquer/rota
```

O backend recebe também os cabeçalhos `X-Forwarded-For`, `X-Forwarded-Proto` e `X-Forwarded-Host`, com o endereço do cliente, o protocolo e o host que ele pediu, como num proxy de produção.

Se o front chama `/api/...` e o backend não conhece esse prefixo, o `--strip-prefix` o remove antes de encaminhar (e conta ao backend o que removeu, em `X-Forwarded-Prefix`):

```bash
npm run dev -- --target localhost:3000 --strip-prefix /api
curl http://localhost:8080/api/users   # chega ao backend como /users
```

Com mais de uma instância do backend, repita o `--target`: o frevo distribui as requisições entre elas, em rodízio. É o jeito de descobrir, na própria máquina, um estado guardado na memória de uma instância (sessão, cache) que as outras não veem:

```bash
npm run dev -- --target localhost:3000 --target localhost:3001
npm run dev -- --target localhost:3000 --target localhost:3001 --balance least-connections
```

Com `--balance least-connections`, cada requisição vai para a instância com menos requisições em andamento, e uma instância lenta deixa de receber tráfego enquanto não responde. No empate, vale o rodízio.

Uma instância fora do ar sai do rodízio sozinha, sem configuração: o frevo sonda cada backend a cada 2 s, abrindo uma conexão TCP, e quem não aceita a conexão deixa de receber requisições até voltar a ouvir na porta. Se uma requisição encontra a instância fora antes da sonda, ela é repetida na próxima de pé (só quando a conexão nem abriu, o que é seguro até para um `POST`). Com todas fora, o frevo responde `503` com o motivo de cada uma:

```
Nenhum backend está disponível para atender a requisição:
- O backend em localhost:3000 recusou a conexão. Confira se ele está rodando e ouvindo nessa porta
```

Com duas instâncias, dá para ensaiar um deploy sem parar o serviço: com o frevo no ar e requisições passando, reinicie uma instância e depois a outra, e acompanhe no painel. Uma instância que encerra em ordem (para de aceitar conexões e termina o que já começou) não deixa nenhum erro: as requisições novas vão para a outra, e ela volta ao rodízio em até 2 s. Se ela morre no meio do trabalho, as requisições que estavam nela viram `502`, e é esse o sinal de que o seu backend ainda não trata o `SIGTERM`. No Windows, encerre a instância com Ctrl+C no terminal dela: fechar o processo de outra forma o mata sem aviso.

Para ver como o front se comporta diante do limite de requisições de produção, ligue o `--rate-limit`. Cada cliente (pelo endereço da conexão) ganha um *token bucket*: com `10/s`, cabem 10 requisições de uma vez, e as fichas voltam ao longo de 1 s. Além do limite, o frevo responde `429 Too Many Requests` com `Retry-After`, sem encaminhar a requisição ao backend. Sem a opção, nada é limitado.

```bash
npm run dev -- --target localhost:3000 --rate-limit 10/s    # ou 600/m, por minuto
```

Para ver como o seu cliente reage a uma resposta lenta (se tem timeout, se mostra que está carregando), ligue o `--chaos`. Com o exemplo abaixo, cada requisição espera de 150 a 250 ms antes de seguir para o backend, seja qual for o cliente: navegador, app móvel, outro serviço ou teste automatizado.

```bash
npm run dev -- --target localhost:3000 --chaos latency=200ms,jitter=50ms
```

Para ver como ele reage a falhas (se tenta de novo, se mostra um erro claro), use o cenário pronto ou escolha a chance de cada uma:

```bash
npm run dev -- --target localhost:3000 --chaos unstable-backend     # de 100 a 500 ms de espera, e 20% das respostas falham
npm run dev -- --target localhost:3000 --chaos error=10%,drop=5%,cut=5%
```

| Falha | O que o cliente recebe |
|---|---|
| `error` | um `500` no lugar da resposta do backend |
| `drop` | um `502`, como se o backend tivesse derrubado a conexão |
| `cut` | o status de sucesso e só uma parte do corpo, com a conexão derrubada no meio |

A falha acontece **depois** de o backend atender a requisição: um `POST` que falhou aqui pode ter sido gravado, como em produção. É o jeito de descobrir se uma nova tentativa do cliente grava duas vezes.

O chaos nunca se disfarça: a resposta leva `X-Frevo-Chaos: latency=187ms, fault=drop`, e o log e o painel dizem o que foi simulado e separam a latência do tempo do backend. Num WebSocket ou num stream, só a abertura atrasa, e um WebSocket não sofre falhas. Para limitar a banda ou simular uma rede ruim em detalhe, use o DevTools do navegador ou o [Toxiproxy](https://github.com/Shopify/toxiproxy).

O próprio frevo também encerra em ordem, com Ctrl+C ou `docker stop`: para de aceitar conexões, termina as requisições em andamento e sai. Um stream de eventos ou um WebSocket não terminam sozinhos, e são cortados depois de 5 s. Para não esperar, aperte Ctrl+C de novo.

Com a porta 8080 ou a 8081 ocupada, escolha outras: `--port 9000 --dashboard-port 9001`.

### Com o Docker

A imagem ainda não foi publicada; por enquanto, construa a sua na raiz do repositório:

```bash
docker build -t ghcr.io/cloves-jose/frevo .
docker run --rm -p 8080:8080 -p 127.0.0.1:8081:8081 ghcr.io/cloves-jose/frevo --target host.docker.internal:3000
```

- **O backend:** dentro do contêiner, `localhost` é o próprio contêiner. Para um backend que roda na sua máquina, use `host.docker.internal` (no Linux, acrescente `--add-host host.docker.internal:host-gateway`, e o backend precisa ouvir em `0.0.0.0`). Para outro contêiner, use o nome do serviço.
- **O painel:** já vai na imagem, em http://localhost:8081; a 8080 mostra a resposta do backend. Publique a porta dele com `127.0.0.1:` na frente, como acima. Ele mostra cabeçalhos com credenciais, e `-p 8081:8081` o deixaria alcançável pela rede. Fora do Docker, ele só escuta em `127.0.0.1`; o `--dashboard-host` muda isso, e a imagem já o usa.
- **O `frevo.config.ts`:** monte a pasta dele em `/config`: `-v "${PWD}:/config:ro"`.
- **O encerramento:** o frevo termina as requisições em andamento em até 5 s. Se o seu Docker mata o contêiner antes disso, use `docker stop -t 10`.

O [docker-compose.yml de exemplo](examples/docker-compose.yml) põe o frevo na frente de duas instâncias de uma API: `cd examples && docker compose up`, e `docker compose stop api-2` mostra uma queda no painel.

### Configuração em arquivo

Nada disso exige um arquivo. Quando o comando fica longo, ou quando o time quer versionar as opções junto com o projeto, crie um `frevo.config.ts` na pasta em que você roda o frevo:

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

Os valores são os mesmos textos da linha de comando. Um perfil muda só o que declara, e `--profile instavel` o escolhe. Em caso de conflito, vale a linha de comando, depois o perfil, depois as opções gerais. `--config outro.ts` lê outro arquivo.

Duas opções existem só no arquivo: `maxBody`, o maior corpo de requisição aceito (`1mb` por padrão, até `50mb`), e `connectTimeout`, quanto esperar a conexão com o backend abrir (`5s`).

#### Rotas: mais de um serviço na mesma porta

Para o front falar com vários serviços pela mesma origem, troque o `targets` por `routes`, com um grupo de backends por começo de caminho:

```ts
export default {
  routes: {
    "/api": { targets: ["localhost:3000", "localhost:3001"], balance: "least-connections" },
    "/auth": { targets: ["localhost:4000"] },
    "/": { targets: ["localhost:5173"] },
  },
} satisfies FrevoConfig;
```

- Vence o prefixo mais longo, em qualquer ordem: com `/api` e `/api/admin`, `/api/admin/users` vai para a segunda. `/apis` não é `/api`.
- A rota `"/"` recebe o resto. Sem ela, um caminho que nenhuma rota atende recebe `404` do frevo, com a lista das que existem.
- O caminho segue inteiro para o backend. Para trocá-lo, use o `rewriteTo` da rota, descrito abaixo. O `stripPrefix` geral vale para as rotas sem `rewriteTo`.
- O `balance` de uma rota vale sobre o geral. O limite de requisições, o chaos e os prazos valem para todas.
- Um `--target` na linha de comando substitui todas as rotas do arquivo.

#### Caminho diferente no backend

Quando o backend não conhece o prefixo da rota, o `rewriteTo` diz o que ele recebe no lugar:

```ts
routes: {
  "/api": { targets: ["localhost:3000"], rewriteTo: "/v1" }, // /api/users chega como /v1/users
  "/auth": { targets: ["localhost:4000"], rewriteTo: "/" },  // /auth/login chega como /login
},
```

Na resposta, o frevo desfaz a troca, para o navegador continuar na rota:

- **`Location`:** um redirecionamento para `/v1/login` chega ao navegador como `/api/login`, e o que aponta para o endereço do próprio backend vira só o caminho. Os que vão para outro site não mudam.
- **`Path` dos cookies:** `Path=/v1` vira `Path=/api`. `Path=/` não muda, porque já vale para todas as rotas.
- **Corpo:** não é reescrito. Um link absoluto no HTML ou no JSON continua com o caminho do backend.

O `--strip-prefix` só muda a requisição: a resposta segue como o backend a enviou, e um redirecionamento sem o prefixo quebra aqui como quebraria em produção, atrás de um proxy que não o corrige.

#### Detalhes do arquivo

- O `import type` é opcional: serve para o editor completar e conferir as opções, e só funciona com o pacote `frevo-proxy` instalado no projeto.
- Num projeto com `"type": "commonjs"` no `package.json`, use o nome `frevo.config.mts`.
- O arquivo é código e roda na partida, como um `vite.config.ts`. O frevo só o procura na pasta atual e diz no log qual leu.
- Neste repositório, o `npm start` e o `npm run dev` rodam em `packages/proxy`: é lá que o arquivo fica (fora do Git).

No Git Bash do Windows, um argumento que começa com `/` é convertido em caminho do Windows antes de chegar ao frevo; use `MSYS_NO_PATHCONV=1 npm run dev -- ...` ou escreva `//api`.

O `--target` aceita `3000`, `localhost:3000` ou `http://localhost:3000`; um erro de digitação, como esquecer o `--target`, mostra a forma certa de usar o comando, e `--help` explica todas as opções. Se o backend estiver fora do ar, o frevo responde `503` dizendo o que conferir; se ele derrubar a conexão ou mandar uma resposta inválida, `502`; se ficar 30 s sem responder, `504`. Para depurar o backend parado num *breakpoint* sem levar um `504`, aumente o prazo com `--timeout 5m` (aceita `ms`, `s` e `m`); a conexão que não abre em 5 s é tratada como backend fora do ar.

Para saber se um erro veio do frevo ou do backend, olhe o cabeçalho `Proxy-Status` ([RFC 9209](https://www.rfc-editor.org/rfc/rfc9209)), presente em toda resposta do modo proxy:

```
Proxy-Status: frevo; error=connection_refused; next-hop="localhost:3000"    ← o frevo gerou: o backend recusou a conexão
Proxy-Status: frevo; error=http_response_timeout; next-hop="localhost:3000" ← o frevo desistiu de esperar
Proxy-Status: frevo; received-status=502; next-hop="localhost:3000"         ← o 502 veio do backend; o frevo só repassou
Proxy-Status: frevo; error=destination_not_found                            ← nenhuma rota do frevo.config.ts atende o caminho
Proxy-Status: frevo; error=http_request_error                               ← o frevo recusou a requisição antes de encaminhá-la
```

O `http_request_error` acompanha as recusas que acontecem antes de escolher um backend: `400` (malformada), `408` (lenta demais), `413` (corpo grande demais), `431` (cabeça grande demais), `501` (método ou codificação que o frevo não atende) e `505` (versão do HTTP). O status diz qual foi o caso.

O corpo da resposta passa pelo frevo conforme o backend o envia, sem ser guardado: cada evento de um *Server-Sent Events* (`text/event-stream`) chega ao front na hora, e um download de centenas de MB não ocupa a memória do proxy. O `--timeout` vale até a cabeça da resposta chegar; depois dela, o corpo não tem prazo, porque um stream de eventos pode passar minutos em silêncio. Se o backend cair no meio do corpo, o frevo derruba a conexão com o cliente, que percebe que a resposta veio incompleta; se o cliente for embora, o frevo encerra a conexão com o backend.

O corpo da *requisição* ainda é lido inteiro antes de ser encaminhado, com limite de 1 MiB por padrão: um upload maior recebe `413`. O `maxBody`, no `frevo.config.ts`, aumenta o limite até 50 MiB.

Cada requisição recebe um `X-Request-Id`, que segue para o backend e volta na resposta: com ele, a requisição vista no DevTools do navegador é encontrada nos logs do backend. Se o cliente já enviar um identificador aceitável (sem espaços nem vírgulas, até 200 caracteres), o frevo o mantém; senão, gera um UUID. Uma requisição recusada também recebe o seu, sempre novo.

O terminal mostra uma linha por requisição, com o mesmo identificador, e a explicação de cada erro do proxy logo antes:

```
14:03:12.481 INFO  GET /api/users → 200 em 12 ms, 4213 B, por localhost:3000  req=3f2a9c1e-…
14:03:13.020 WARN  Resposta 429 do proxy: O frevo recusou a requisição antes de encaminhá-la: …  req=8b10e4d2-…
14:03:13.020 WARN  GET /pedido → 429 http_request_denied (frevo) em 0 ms, 132 B  req=8b10e4d2-…
```

Para ler o log com uma ferramenta (`jq`, Loki, Datadog), use `--log-format json`: cada linha vira um objeto com `time`, `level`, `msg` e os dados da requisição em campos (`requestId`, `method`, `target`, `status`, `durationMs`, `bytes`, `backend`, `error`). Com `--log-level debug`, aparece também o detalhe de cada conexão; com `warn`, só os avisos e os erros. O log não leva cabeçalhos nem corpos.

```bash
npm run dev --silent -- --target localhost:3000 --log-format json | jq 'select(.requestId == "3f2a9c1e-…")'
```

O tráfego fica visível na porta 8081, só pela própria máquina (`127.0.0.1`), porque os eventos levam os cabeçalhos como chegaram. Depois do `npm run build`, o próprio frevo entrega o painel em http://localhost:8081, num processo só; ele já se conecta à API (carrega o snapshot, segue o stream e se recupera quando o frevo reinicia), e já tem a sidebar, as rotas no navegador e a identidade visual do frevo (tema escuro por padrão e claro pelo botão no canto, com as fontes IBM Plex servidas pelo próprio build), e a visão geral mostra o resumo do último minuto, atualizado a cada segundo (requisições por segundo, tempo até o primeiro byte, erros 4xx e 5xx por quem os gerou e o que está aberto agora, cada um com uma explicação ao lado) o estado de cada backend, desde quando ele está assim, e a última falha que o frevo detectou, com o trecho do caminho em que ela aconteceu, quem a gerou (o proxy ou o seu código) e o que fazer, e as últimas trocas numa tabela, das mais recentes para as mais antigas, com o status, o backend, a duração e os bytes. A tela de tráfego ao vivo mostra cada troca no momento em que passa, com as novas embaixo, e acompanha o fim da lista enquanto você não sobe para ler; o status vem com o ícone da classe, a marca "proxy" ou "conexão" quando foi o frevo que respondeu e "interrompida" quando o corpo não chegou inteiro. Dá para pausar a lista (o painel continua recebendo), limpá-la e exportar as trocas em JSON Lines. A lista continua fluida com tráfego intenso: só as linhas à vista existem na página, e a tela redesenha no máximo uma vez por quadro. Os filtros por status, origem, método, backend e caminho ficam na URL, então um recarregamento ou um link levam a mesma visão. O detalhe de uma troca abre a partir das listas e do último erro: o que aconteceu e o que fazer, quando algo falhou; quanto cada passo levou; o que o frevo mudou em cada cabeçalho, e por quê; e a resposta do backend ao lado da que o cliente recebeu. Quando o navegador bloqueia uma resposta por CORS, o que o backend não percebe, a troca aparece marcada na lista, e o detalhe diz qual cabeçalho falta. Os cabeçalhos com credenciais (`Authorization`, `Cookie`, `Set-Cookie`) ficam mascarados até você pedir para ver, e "Copiar como curl" leva só os que estiverem revelados. O painel usa esta API:

```bash
curl http://127.0.0.1:8081/api/snapshot             # configuração, backends, métricas, as últimas 500 trocas e a última falha, em JSON
curl -N "http://127.0.0.1:8081/api/events?since=0"  # trocas, quedas e voltas de backends e métricas ao vivo, em Server-Sent Events
curl -O http://127.0.0.1:8081/api/traffic.jsonl     # as trocas recentes em JSON Lines, para outras ferramentas
```

Cada troca gera dois eventos: um quando a cabeça da resposta fica pronta e outro quando ela termina, com a duração, os bytes e, se algo falhou, o tipo do erro e o salto em que ele aconteceu. O evento traz a requisição como chegou e, no proxy, como foi enviada ao backend; a resposta como foi ao cliente, com os campos de enquadramento e de conexão, e a cabeça que o backend respondeu, antes de o frevo tirar e acrescentar os seus; o endereço e a porta do cliente; e os tempos de cada passo: quanto a requisição levou para chegar, a conexão com o backend, o envio, a espera pela resposta e o corpo. Uma requisição recusada (malformada, lenta ou grande demais) também vira uma troca: como ela não chegou a ser entendida, o evento traz a primeira linha recebida e quantos bytes chegaram, e a duração conta desde o primeiro byte. Um backend que cai ou volta gera um evento com o tipo da falha e desde quando ele está assim. Cada falha nova também vira um evento próprio, com a troca que falhou: o frevo guarda a última, mesmo depois que ela sai das 500 trocas recentes. A cada segundo, chegam as métricas do último minuto: requisições por segundo, latência p50 e p95 até o primeiro byte, erros 4xx e 5xx separados por quem os produziu (backend, aplicação, proxy ou a conexão, nas recusas), conexões, streams e WebSockets abertos e as requisições em andamento em cada backend. Se a porta 8081 estiver ocupada, o frevo avisa e continua funcionando, só sem o dashboard.

WebSocket funciona sem configuração: o pedido de troca (`Upgrade: websocket`) chega ao backend com os campos `Sec-WebSocket-*` do cliente, e o `101 Switching Protocols` do backend volta ao cliente com o `Proxy-Status`. Daí em diante, o frevo não interpreta mais o que passa: copia os bytes entre as duas conexões, nos dois sentidos, sem prazo de ociosidade (um WebSocket pode ficar horas quieto). Quando um lado fecha, o outro é encerrado; quando um lado cai, o outro cai junto. Se o backend recusar a troca, a recusa chega ao cliente como uma resposta comum.

## Desempenho

O frevo acrescenta cerca de 1 ms a uma requisição típica. Com uma CPU para cada proxy:

| | Requisições por segundo | p50 | Corpo de 10 MB |
|---|---:|---:|---:|
| **frevo** | **979** | **1,4 ms** | **307 MB/s** |
| Proxy mínimo com node:http | 1.341 | 1,2 ms | 293 MB/s |
| Nginx, uma conexão por requisição, como o frevo | 4.042 | 0,5 ms | 422 MB/s |
| Nginx, conexões reaproveitadas | 7.578 | 0,4 ms | 450 MB/s |

O Nginx é de 4 a 8 vezes mais rápido, e é ele que você deve usar em produção. Para desenvolver, o frevo tem folga: o que ele troca por velocidade é mostrar o que aconteceu com cada requisição. O método, o p99, a memória e os limites destes números estão em [benchmarks](benchmarks/README.md).

## Roadmap — v1

O escopo da v1 é um **reverse proxy para desenvolvimento local com paridade de produção**: tudo feito sobre sockets TCP, com foco em entender o protocolo e reproduzir na máquina do desenvolvedor os problemas que normalmente só aparecem em produção.

### Público e princípios de produto

O frevo atende desenvolvedores back-end de todos os níveis: para quem é sênior, é uma ferramenta de diagnóstico; para quem é júnior ou pleno, torna visível o que acontece entre o front-end, o proxy e o back-end. Por isso, três princípios orientam a v1:

1. **Zero configuração para começar:** `npx frevo-proxy --target localhost:3000` vai funcionar sem ler documentação, quando o pacote for publicado no npm (Fase 5). O `frevo.config.ts` continua existindo como opção para quem quer controle total: rotas, backends, limites, timeouts e chaos. Quando presente, ele sobrescreve os padrões.
2. **Mensagens educativas:** cada erro exibido no dashboard vem com uma explicação curta (ex.: "o backend não respondeu em 30 s; este é um timeout do proxy, não do seu código") e um link para aprofundar.
3. **Chaos com um cenário pronto:** `--chaos unstable-backend` mostra como o seu cliente reage a um backend lento e instável, sem exigir que você conheça os parâmetros.

**Fase 1 — Servidor HTTP**
- [x] Parser de requisições e serializer de respostas
- [x] Keep-alive, pipelining e timeouts
- [x] `Transfer-Encoding: chunked`
- [x] Roteador com parâmetros de rota
- [x] Arquivos estáticos com MIME types

**Fase 2 — Reverse proxy**
- [x] Encaminhamento de requisições para backends
  - [x] Leitura da resposta do backend: status line, cabeçalhos e corpo por `Content-Length`, `chunked` ou fechamento da conexão, com `502` para resposta truncada
  - [x] Envio da requisição ao backend, sem cabeçalhos *hop-by-hop*, com `--target localhost:3000` e erros `502`/`504` que explicam o que conferir
- [x] Cabeçalhos `X-Forwarded-For`, `-Proto` e `-Host` e reescrita de caminho (`--strip-prefix`)
- [x] Load balancing (round-robin e least-connections), com `--target` repetido e `--balance`
- [x] Health checks: sonda TCP a cada 2 s, saída do rodízio ao recusar a conexão, com a requisição repetida no próximo backend, e `503` quando nenhum está de pé
- [x] Rate limiting por IP (token bucket), com `--rate-limit` e `429` com `Retry-After`
- [x] Erros do proxy distinguidos dos do backend com `Proxy-Status` (RFC 9209) e prazos de conexão (5 s) e de resposta (`--timeout`) separados
- [x] Resposta em stream: SSE e downloads grandes passam sem ser guardados, com *backpressure* até o backend
- [x] Proxy de WebSocket: o `101` repassado e um túnel de bytes nos dois sentidos, com o fechamento e as quedas propagados

**Fase 3 — Dashboard em tempo real**
- [x] Fluxo de eventos de tráfego em formato aberto (JSON Lines), com snapshot e SSE na porta 8081
- [x] `X-Request-Id` propagado ao backend e devolvido na resposta, inclusive nas recusas
- [x] Recusas da conexão (`400`, `408`, `413`, `431`, `501`, `505`) registradas como trocas, com `Proxy-Status` no modo proxy
- [x] Logs estruturados correlacionados pelo `X-Request-Id`, em texto ou JSON Lines, com níveis
- [x] Métricas: conexões ativas, req/s, latência, estado dos backends, servidas pela API do dashboard
- [x] Projeto do painel (React, Vite e Feature-Sliced Design) conectado à API: snapshot, stream de eventos e reconexão
- [x] Painel compilado servido pelo próprio frevo na porta 8081, com uma política de segurança de conteúdo (CSP)
- [x] Casca do painel: sidebar recolhível com o estado da conexão, rotas no navegador e a visão geral em branco
- [x] Identidade visual no painel: cores do design system (escuro e claro, WCAG AA, com o botão de troca de tema), IBM Plex Sans e Mono
- [x] Resumo das métricas do último minuto na visão geral, com a explicação de cada uma
- [x] Estado de cada backend na visão geral, atualizado quando ele cai ou volta
- [x] Último erro na visão geral: onde falhou, quem gerou e uma explicação curta com link para aprofundar
- [x] Últimas trocas na visão geral, das mais recentes para as mais antigas
- [x] Tráfego ao vivo no painel: a lista das trocas, seguindo o fim, com pausar, limpar, exportar e filtros na URL
- [x] Tela de detalhe de uma troca: explicação da falha, linha do tempo, cabeçalhos nos dois saltos e "Copiar como curl"
- [x] Mensagens educativas: explicação curta e link para aprofundar em cada erro do frevo (`502`, `504`, `413` e outros)
- [x] Explicação dos bloqueios de CORS, deduzidos dos cabeçalhos: o que falta na resposta e o que configurar no backend

**Fase 4 — Paridade com produção**
- [x] Chaos, latência e jitter com `--chaos`, identificados na resposta, no log e no painel
- [x] Chaos, falhas do backend: `500` intermitente, conexão derrubada e resposta cortada no meio, com o cenário pronto `unstable-backend`
- [x] Encerramento ordenado do frevo (Ctrl+C e `docker stop`), sem interromper as requisições em andamento
- [x] Configuração como código (opcional): `frevo.config.ts` com perfis, portas, limite do corpo e prazo de conexão
- [x] Rotas no `frevo.config.ts`: um grupo de backends para cada prefixo (ex.: `/api` na 3000 e `/` na 5173)
  - [x] Reescrita de caminho por rota: remover e acrescentar prefixo (ex.: `/api` → `/v1`), reescrevendo também o `Location` dos redirecionamentos e o `Path` dos cookies na resposta

**Fase 5 — Entrega da v1**
- [x] Benchmarks comparando com o Nginx, publicados neste README
- [x] Pacote do npm pronto para publicar: `npx frevo-proxy --target localhost:3000`, sem arquivo de configuração e sem dependências, com `--help` e `--version`
- [x] Integração contínua: testes em Linux, macOS e Windows, e o pacote instalado numa pasta vazia
- [ ] Publicação no npm
- [x] Imagem Docker multiarquitetura (amd64 e arm64), com um `docker-compose.yml` de exemplo, testada a cada PR
- [ ] Publicação da imagem no GitHub Container Registry, com a tag da v1
- [ ] README bilíngue (inglês e português) com um GIF de demonstração do dashboard e um comando que funciona de primeira
- [ ] `SECURITY.md` com canal privado para relato de vulnerabilidades (*private vulnerability reporting* do GitHub)
- [ ] `CONTRIBUTING.md` definindo o que é aceito em contribuições e o ritmo de resposta
- [ ] Versionamento semântico e `CHANGELOG.md`, para que mudanças na CLI e no `frevo.config.ts` não quebrem quem já usa
- [ ] Artigo técnico sobre as decisões e o que foi aprendido

A v1 está pronta quando todas as fases acima estiverem concluídas, com testes, guia de uso e benchmarks publicados.

## Ideias futuras

Fora do roadmap e sem compromisso de implementação. Serão reavaliadas depois da v1, a partir do uso real.

- **HTTPS local:** TLS (via `node:tls`) com CA própria e domínios locais (`app.frevo.test`, `api.frevo.test`) para expor problemas de cookies, CORS e mixed content; cache de respostas e compressão gzip.
- **Laboratório de segurança:** análise passiva (cabeçalhos de segurança, cookies, CORS, vazamento de dados, JWT); testes ativos disparados manualmente (IDOR, injeção, autenticação) apenas contra alvos declarados pelo usuário; aplicação vulnerável de exemplo com desafios guiados; receptor de relatórios de CSP, forward auth e fuzzing de protocolo.
- **Painel:** o resumo de uma rota no último minuto (trocas, falhas e p95, calculados pelo servidor) no detalhe de uma troca.
- **Ferramentas de construção, no proxy:** mocks de rotas, gravação e reprodução (inclusive repetir uma requisição a partir do painel, que exige guardar o corpo), exportação HAR, espelhamento de tráfego (shadow traffic), mascaramento de dados pessoais em trânsito e túnel para webhooks.
- **Ferramentas de construção, no analisador:** validação contra OpenAPI, inferência de tipos TypeScript e Zod, detecção de breaking changes, geração de testes a partir de sessões, lint de HTTP (N+1, cascatas, payloads, compressão, cache) e detecção de dados pessoais (LGPD).

Arquitetura prevista para essas ideias: o que **altera ou desvia** a requisição fica no proxy; o que só **observa** o tráfego fica num analisador separado, que consome o fluxo de eventos da Fase 3. Proxy, analisador e dashboard ficariam em pacotes separados de um monorepo.

## Licença

MIT — veja [LICENSE](LICENSE).
