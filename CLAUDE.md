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
- **Informe sempre o caminho de cada arquivo** a partir da raiz do repositório (ex.: `packages/proxy/src/http/request.ts`), no título logo acima do bloco de código. Indique se o arquivo é novo ou se altera um existente. Mantenha a arquitetura de pastas do projeto e justifique qualquer pasta nova.
- Não proponha tarefas nem roteiros de experimentos ao fim de cada etapa: o autor estuda por vários livros e prefere avançar direto na implementação.
- Ao revisar o código do autor, aponte problemas e explique o motivo, mas deixe que ele faça a correção. Dê dicas progressivas antes de mostrar a solução.
- Se notar uma lacuna de base (sockets, buffers, encoding, formato HTTP), pare e explique o conceito antes de seguir. Indique leitura quando ajudar: MDN (HTTP), *Redes de Computadores* (Tanenbaum, capítulos de transporte e aplicação), *High Performance Browser Networking* (hpbn.co).
- Responda em português do Brasil.

## Progresso

- [x] **Etapa 1:** servidor TCP com `net.createServer`, inspeção dos bytes crus da requisição e resposta HTTP montada à mão (status line, cabeçalhos, linha em branco, corpo, `Content-Length` em bytes com `Buffer.byteLength`).
- [x] **Etapa 2:** parser da requisição (request line, cabeçalhos em `Map` com nomes em minúsculas, corpo pelo `Content-Length`), erros como valor (`Result`), `buildResponse(statusCode, body)` com status tipados, roteamento simples (`/`, `/health`, 404) e separação entre criar (`server.ts`) e iniciar (`index.ts`) o servidor.
- [x] **Etapa 6 (adiantada):** testes com Vitest, unitários (parser, resposta, roteador) e de integração via socket real em porta livre. A partir daqui, cada etapa atualiza e amplia os testes.
- [x] **Etapa 3:** parser incremental: requisições fragmentadas em vários eventos `data`, buffer acumulado por conexão (`RequestStream`), várias requisições no mesmo pacote (pipelining) e fechamento da conexão após requisição malformada.
- [x] **Etapa 4:** validação e erros de protocolo: erros com status (`ProtocolError`, `Result` genérico no tipo do erro), limites de 16 KiB para a cabeça (431, inclusive enquanto ela ainda chega) e de 1 MiB para o corpo (413, antes de o corpo chegar), 501 para método não suportado (e para `Transfer-Encoding`, até a 7.3), 505 para versão maior diferente de 1, e códigos de status em `src/http/status.ts`.
- [x] **Etapa 5:** conexões persistentes: regra de keep-alive da RFC 9112 §9.3 (`shouldKeepAlive`) e `Connection` explícito na resposta, HEAD (resposta sem corpo), `Host` obrigatório no HTTP/1.1 e único, resposta como modelo (`HttpResponse` + `serializeResponse`), ciclo de vida da conexão em `HttpConnection` e timeouts de ociosidade e de prazo da requisição (408, slowloris, half-open).
- [x] **Etapa 7.1, roteador:** alvo da requisição dividido em segmentos decodificados um a um e query (`parseTarget`, só a forma de origem), roteamento genérico com parâmetros (`createRouter`), primeira rota declarada vence, 404 e 405 com `Allow`, HEAD atendido pela rota GET, cabeçalhos próprios na resposta sem permitir forjar `Content-Length` nem `Connection`, e tabela de rotas da aplicação em `src/router.ts`.
- [x] **Etapa 7.2, arquivos estáticos:** corpo em três formas (texto, `Buffer` e stream com tamanho conhecido), escrita da resposta respeitando o *backpressure* (`write`/`drain`, `response-writer.ts`), MIME types pela extensão com `nosniff`, proteção contra *path traversal* por canonicalização (`realpath`) e checagem de que o caminho continua na pasta pública, rota curinga (`/static/*`), handlers assíncronos com respostas em ordem no pipelining (uma requisição por vez na `HttpConnection`), 500 para falha no handler e derrubada da conexão em falha no meio do corpo ou *slow read*.
- [x] **Etapa 7.3, chunked:** decodificação incremental do corpo `chunked` na requisição (tamanho em hexadecimal, extensões ignoradas, trailers descartados), limite de 1 MiB descoberto durante a leitura e contado com a moldura, escolha do leitor do corpo num lugar só (`chooseBodyReader`), 400 para `Transfer-Encoding` com `Content-Length`, em HTTP/1.0 ou sem `chunked` como última codificação, 501 para outra codificação antes do `chunked`, corpo de resposta sem tamanho conhecido (`OpenEndedBody`) e enquadramento da resposta polimórfico (`chooseBodyFraming`: `Content-Length`, `chunked` ou fechamento da conexão para HTTP/1.0), sem chunk para pedaços vazios e sem o último chunk quando o stream falha.
- [x] **Etapa 8.1, encaminhamento:**
  - [x] **Parte 1, leitura da resposta do backend:** moldura da cabeça, sintaxe de campos e leitores de corpo compartilhados entre requisição e resposta (`message-head.ts`, `fields.ts`, `message-body.ts`), status line, corpo pelas regras da RFC 9112 §6.3 (sem corpo para HEAD, 204 e 304; `chunked`; `Content-Length`; até o fechamento da conexão), limite do corpo como parâmetro do decodificador `chunked` (64 MiB para a resposta), recusa de 1xx, de `Transfer-Encoding` com `Content-Length` e de codificações além do `chunked`, e 502 para resposta truncada.
  - [x] **Parte 2, encaminhamento:** handler injetado na conexão (`RequestHandler`), sem contar como ociosidade a espera pelo handler; serialização da requisição de saída (`outgoing-request.ts`, `Content-Length` calculado pelo corpo) sem campos *hop-by-hop* nem `Expect` e com `Connection: close` e o `Host` do cliente; uma conexão com o backend por requisição; resposta repassada com status e reason livres, `Set-Cookie` numa linha por valor, cabeça em latin1, 204 e 304 sem `Content-Length` e sem `Content-Type` presumido para bytes; PUT, DELETE, PATCH e OPTIONS aceitos; 502 (backend fora do ar, conexão derrubada, resposta inválida) e 504 (30 s sem resposta) com mensagens educativas; `--target` na linha de comando, com mensagem de uso (e não *stack trace*) para argumento solto, opção desconhecida ou `--target` sem valor (`src/cli.ts`); texto recebido citado nas mensagens de erro com os acentos legíveis (`decodeForMessage`); e testes com um backend falso sobre TCP real. Limitações que ficam para a próxima etapa: HEAD repassado sai com `Content-Length: 0`, resposta inteira na memória (sem *streaming*) e sem pool de conexões (as duas primeiras resolvidas na 8.7).
- [x] **Etapa 8.2, `X-Forwarded-*` e reescrita de caminho:**
  - [x] **Parte 1, `X-Forwarded-*`:** o handler recebe, além da requisição, o endereço de onde veio a conexão (`ConnectionInfo`, "unknown" se o socket já fechou); `X-Forwarded-For` acrescido ao fim da lista recebida, com o IPv4 mapeado em IPv6 (`::ffff:127.0.0.1`) desfeito; `X-Forwarded-Proto` (sempre `http`) e `X-Forwarded-Host` (o `Host` pedido, omitido sem ele) substituídos, com os valores enviados pelo cliente descartados.
  - [x] **Parte 2, reescrita de caminho:** `--strip-prefix /api` remove o prefixo antes de encaminhar (`/api/users` → `/users`), só em limite de segmento (`/apis` segue igual), com `X-Forwarded-Prefix` contando ao backend o que foi removido; reescrita escolhida uma vez na partida (`PathRewrite`, `KEEP_PATH` como padrão); a CLI recusa `--strip-prefix` sem `--target`, sem valor ou inválido. O `Location` de um redirecionamento do backend não é reescrito: montar links com o prefixo cabe ao backend, a partir do `X-Forwarded-Prefix`.
- [x] **Etapa 8.3, balanceamento de carga:**
  - [x] **Parte 1, round-robin:** `--target` repetido lista vários backends (`BackendList`, uma lista não vazia pelo tipo, `NonEmptyArray`); o handler pede um backend emprestado ao `LoadBalancer` a cada requisição (`acquire`) e o devolve num `finally` (`release`), em qualquer desfecho; o round-robin percorre a ordem de vez (`Rotation`); um endereço inválido em qualquer `--target` recusa a linha de comando.
  - [x] **Parte 2, least-connections:** `--balance least-connections` (round-robin é o padrão) empresta o backend com menos requisições em andamento, com desempate pela ordem de vez (sem ele, requisições uma de cada vez iriam sempre ao primeiro) e devolução contada uma só vez (`releaseOnce`); estratégia escolhida num lugar só, por um mapa de nome para fábrica (`createLoadBalancer`); a CLI recusa `--balance` sem `--target`, sem valor ou com estratégia desconhecida. Um backend fora do ar continua recebendo a sua vez e responde 502: tirá-lo do rodízio fica para os health checks.
- [x] **Etapa 8.4, health checks:**
  - [x] **Parte 1, passivo e 503:** a saúde dos backends (`BackendHealth`) guarda quais estão de pé e o motivo dos que estão fora, e loga só as transições; todos começam de pé; o balanceador só empresta os de pé, com a vez contada sobre eles (o vizinho de um backend fora não recebe duas vezes) e `acquire` devolvendo `Result`; a falha da troca diz se a conexão chegou a abrir (`ExchangeFailure.connected`); sem conexão aberta, o backend sai do rodízio e a requisição vai para o próximo de pé (seguro até para POST; timeout e resposta inválida não são repetidos); sem nenhum de pé, 503 com o motivo de cada um; `BackendList` mudou para `backend-address.ts`, para evitar import circular.
  - [x] **Parte 2, sonda ativa:** `HealthProbes` abre uma conexão TCP com cada backend e a fecha sem enviar nada, na partida e a cada 2 s (prazo de 1 s, menor que o intervalo, para as rodadas não se sobreporem); traz de volta ao rodízio quem voltou a ouvir; timer com `unref` e `stop()`. Sonda HTTP num caminho (`GET /health`) ficou fora da v1.
- [x] **Etapa 8.5, rate limiting:** `TokenBucket` com reposição calculada a cada uso (sem timer), capacidade e taxa (`RateLimit`) e relógio monotônico injetado (`Clock`, `performance.now`), que os testes controlam com o `ManualClock`; `RateLimiter` com um balde por endereço da conexão (não pelo `X-Forwarded-For`, forjável) e limpeza dos baldes cheios a cada intervalo de uma reposição completa; 429 do proxy, antes de encaminhar, com `Retry-After` arredondado para cima e mensagem educativa; limite escolhido na partida como um decorador do handler (`RateLimiting`, `UNLIMITED` como padrão); `--rate-limit 10/s` ou `600/m` (a capacidade é o próprio número), recusado sem `--target`, sem valor ou inválido; opções do proxy lidas por um leitor só (`readOption`, `OptionReader`). Sem os cabeçalhos `RateLimit`/`RateLimit-Policy`, que ainda são rascunho da IETF.
- [x] **Etapa 8.6, erros do proxy identificáveis e prazos:**
  - [x] **Parte 1, `Proxy-Status` (RFC 9209):** toda resposta do modo proxy leva o `Proxy-Status`; a repassada, `received-status` e `next-hop` (qual backend respondeu), acrescentados depois do `Proxy-Status` que veio do backend; a gerada, o tipo do erro do vocabulário da RFC (`GatewayError`, `PROXY_ERROR`): `connection_refused`, `dns_error`, `connection_terminated`, `http_response_incomplete` (`isTruncation`), `http_protocol_error`, `http_response_header_section_size` (pelo status que o parser deu; o `http_response_body_size` saiu na 8.7, junto com o limite do corpo da resposta), `http_response_timeout`, `connection_timeout`, `destination_unavailable` e `http_request_denied` (429); o 503 conta o motivo da falha que tirou o último backend do rodízio, ou só `destination_unavailable` sem nenhuma tentativa; tentativas numa classe própria (`Forwarding`); strings dos Structured Fields (RFC 8941) escapadas e só ASCII, com a explicação em português no corpo.
  - [x] **Parte 2, prazos:** prazo de conexão (5 s, fixo) separado do de resposta (30 s), trocados no mesmo socket quando a conexão abre (`BackendTimeouts`, `DEFAULT_BACKEND_TIMEOUTS`); a conexão que não abre no prazo é inalcançável (sai do rodízio, requisição repetida no próximo); `--timeout` configura o de resposta (`parseDuration`: `ms`, `s` ou `m`, recusado acima do limite de 32 bits de um timer do Node); opções do proxy juntadas por `combineNamedResults`. O prazo de conexão e o limite do corpo são configuráveis desde a 10.3; o da cabeça (`src/http/limits.ts`) é fixo.
  - **Limitação resolvida na Etapa 9 (2.4):** as recusas da camada de conexão (400, 408, 413, 431, 501, 505) saíam sem `Proxy-Status`, porque a `HttpConnection` também atende sem proxy e não sabe que está na frente de um. Agora quem cria a conexão injeta como responder às recusas, e o modo proxy acrescenta o `Proxy-Status`.
- [x] **Etapa 8.7, resposta em stream (SSE e corpos grandes):** a troca com o backend termina na cabeça da resposta e entrega o corpo como stream (`BackendBodyStream`), lido do socket só enquanto o cliente consome (`pause`/`resume`: o *backpressure* chega ao backend pela janela do TCP), sem o teto de 64 MiB; decodificação aos poucos (`BodyDecoder`: tamanho fixo, até o fechamento e `ChunkedDecoder`, que agora também atende a requisição, com a linha de tamanho e os trailers limitados a 16 KiB); prazo de resposta só até a cabeça (o corpo não tem prazo, para um SSE em silêncio); ociosidade do cliente, durante uma resposta, só para quem parou de ler (`writableNeedDrain`), e não para a espera pelo handler ou por um stream em silêncio; corpo com `discard`, liberado pelo `ResponseWriter` em qualquer desfecho e quando o cliente fecha a conexão (o cliente que vai embora encerra a conexão com o backend); falha no meio do corpo derruba a conexão do cliente; `Content-Length` do backend mantido, inclusive na resposta a HEAD (`findDeclaredLength`); backend devolvido ao balanceador só quando o corpo termina de passar (um SSE conta como requisição em andamento no least-connections); descrições de falha do backend em `backend-failure.ts`.
  - **Limitação registrada:** o corpo da *requisição* continua inteiro na memória antes de ser encaminhado (limite de 1 MiB, com 413 acima dele): um upload grande não passa pelo proxy. Encaminhar a requisição em stream exige que a `HttpConnection` entregue o corpo ao handler enquanto ele chega, e não só depois de lido.
- [x] **Etapa 8.8, proxy de WebSocket:**
  - [x] **Parte 1, troca de protocolo na conexão:** o handler responde com uma resposta HTTP ou com a troca de protocolo (`HandlerResponse = HttpResponse | ProtocolSwitch`, distinguidos por `isProtocolSwitch`); a `HttpConnection` escreve o 101 (`serializeSwitchHead`, com `Connection: upgrade` e o `Upgrade` do protocolo) e entrega o socket a quem pediu a troca (`takeOver`), sem o próprio ouvinte de `data`, sem prazos e com os bytes que já tinham chegado depois da requisição (`RequestStream.takePendingBytes`); a troca descartada (`discardResponse`) libera o que ela segura quando o cliente foi embora antes do 101.
  - [x] **Parte 2, túnel no proxy:** pedido de WebSocket reconhecido (`requestsWebSocket`: `Connection: upgrade` e `Upgrade: websocket`, fora do HTTP/1.0) e encaminhado com os campos de upgrade refeitos pelo proxy e os `Sec-WebSocket-*` de ponta a ponta; pedido de troca para outro protocolo segue como requisição comum; 101 aceito só quando a requisição pediu e o backend escolheu o WebSocket (`offersWebSocket`), e senão recusado como antes; conexão com o backend entregue pausada, com os bytes que vieram depois da cabeça (`SwitchedConnection`); o 101 vai ao cliente com o `Proxy-Status`, e as duas conexões viram as pontas de um túnel (`openTunnel`: `pipe` nos dois sentidos, com *backpressure* e o fim propagado, e a falha de um lado derrubando o outro); backend devolvido ao balanceador quando a troca termina (`finished`: o corpo passou ou foi descartado, ou o túnel fechou), e um WebSocket aberto conta como requisição em andamento no least-connections. Com isso, a Fase 2 está completa.
- [x] **Etapa 9, dashboard em tempo real:**
  - [x] **Parte 1, monorepo:** npm workspaces com dois pacotes, `packages/proxy` (o pacote `frevo`, com o `src/`, o `test/` e o `public/` de antes, sem mudança de comportamento) e `packages/events` (`@frevo/events`, o formato compartilhado, que começa pelo vocabulário de erros da RFC 9209, `PROXY_ERROR`, tirado do `proxy-status.ts`); regras de compilação comuns em `tsconfig.base.json`; o `events` compila sem os tipos do Node e sem os do navegador e só expõe a entrada pública (`exports`); nos testes, na verificação de tipos e no desenvolvimento, o proxy lê o `events` pela fonte (*condition* `@frevo/source`), e no build e em produção, pelo `dist/`; scripts da raiz delegam aos pacotes, e o build compila o `events` antes do proxy.
  - [x] **Parte 2, eventos de tráfego:**
    - [x] **2.1, o formato e a coleta:** o evento de uma troca no `@frevo/events` (`ExchangeEvent`, com `started` quando a cabeça da resposta fica pronta e `finished` quando a troca termina): a requisição como chegou e como foi enviada ao backend, as tentativas, a resposta e quem a produziu (`RESPONSE_ORIGIN`), o enquadramento, as durações a partir do fim da leitura da requisição, o desfecho (inteira, interrompida ou abandonada), os bytes e, num WebSocket, os bytes de cada sentido e quem fechou; o erro como código estável, com a origem e o salto (`FAILED_HOP`); `X-Request-Id` mantido do cliente quando aceitável, ou um UUID, enviado ao backend e devolvido na resposta; a coleta como decorador de qualquer handler (`recordTraffic`, por fora do limite de requisições), que mede o corpo enquanto passa (`BodyMeter`, com `pipeline`) e o túnel pelos contadores do socket, e nunca falha a requisição; o handler conta o que só ele sabe num relato anexado à resposta (`ResponseReport`), e o proxy relata tentativas, requisição enviada e os erros 502, 503, 504 e 429; relógio monotônico em `shared/clock.ts`.
    - [x] **2.2, o servidor do dashboard:** contrato da API no `@frevo/events` (`DASHBOARD_PATH`, `TrafficSnapshot`, `STREAM_EVENT`, `SINCE_PARAM`); os eventos dos dois modos (rotas da aplicação e proxy) chegam ao `TrafficHub`, que guarda o estado mais novo das últimas 500 trocas, no lugar em que cada uma chegou, e numera cada evento com uma posição no stream (o id do SSE, separado do id da troca); servidor próprio em `127.0.0.1:8081`, sobre a mesma `HttpConnection` e o mesmo `createRouter`, sem registrar o próprio tráfego: `GET /api/snapshot` (JSON com as trocas e a última posição), `GET /api/events` (SSE, `text/event-stream` com `no-cache`; reenvia o que veio depois do `Last-Event-ID` ou, na primeira conexão, do `?since=`, e depois cada evento novo, como um corpo sem fim, `EventSubscription`) e `GET /api/traffic.jsonl` (JSON Lines para baixar); uma posição à frente da última vem de um frevo reiniciado e recebe tudo; o painel que não lê no ritmo dos eventos passa do limite do buffer (4 MiB) e é desconectado, para reconectar pelo `Last-Event-ID`; a assinatura é cancelada quando o corpo é descartado ou o stream fecha; `Host` diferente de `localhost` ou `127.0.0.1` recebe 403, contra DNS rebinding; porta ocupada vira um aviso no log, e o proxy continua; serialização do `text/event-stream` em `http/server-sent-events.ts`.
    - [x] **2.3, backends e métricas:** tipos no `@frevo/events` (`BackendStatus`, `MetricsSample`, `DashboardConfiguration`) e o snapshot com `config`, `backends` e `metrics`; a saúde guarda o motivo da queda como frase (log e 503) e tipo da RFC 9209 (`BackendOutage`), desde quando cada backend está como está (relógio de parede, agora em `shared/clock.ts`) e avisa as transições (`watchTransitions`), e a sonda passa a falha inteira; o balanceador conta as requisições em andamento nas duas estratégias (`countInFlight`, base comum `LendingBalancer`: a base conta, e cada estratégia só escolhe); `BackendBoard` junta saúde e contagem no formato do evento; o evento `backend` sai só nas transições, com o motivo como código, guardado pelo endereço e reenviado na reconexão como as trocas; métricas numa janela de 60 s em baldes de 1 s (`TrafficMetrics`, mais um receptor dos eventos, ao lado do hub, por `recordToAll`): requisições por segundo divididas pelos segundos já passados (até 60), p50 e p95 do tempo até o primeiro byte (no máximo 1 000 latências por segundo; as contagens continuam exatas), 4xx e 5xx por origem da resposta (`backend`, `application`, `proxy`, `connection`), streams e túneis abertos, conexões de clientes (`trackOpenConnections`, sem as do painel) e requisições em andamento por backend; o evento `metrics` sai a cada 1 s, sem id do SSE (não é reenviado nem muda o `Last-Event-ID`), e só depois que a porta do dashboard abre; a reescrita de caminho e o limite de requisições carregam o que configuram (`strippedPrefix`, `limit`), descritos em `configuration.ts`; a escolha entre aplicação e proxy no `index.ts` devolve, num lugar só, o handler, os backends (`BackendSource`, `NO_BACKENDS` nas rotas da aplicação) e a configuração (`ServingMode`).
    - [x] **2.4, recusas da conexão:** toda recusa que recebe resposta (400, 408, 413, 431, 501, 505) vira uma troca com os dois eventos, com origem `connection`, salto `client-frevo` e o tipo `http_request_error` da RFC 9209 nos dois modos (o status diz qual caso); a conexão fechada sem resposta não é registrada; no evento, `request` passa a ser opcional e, na recusa, dá lugar ao `received` (a primeira linha, até 1 KiB e legível, mesmo sem ter terminado, e os bytes recebidos); a troca conta desde o primeiro byte da requisição; a conexão entrega a recusa a quem a criou (`RefusalHandler`, injetado como o handler, com `RESPOND_TO_REFUSAL` como padrão), com o erro, os bytes, o endereço e a espera, medida pelo prazo da requisição, agora um objeto (`RequestDeadline`, iniciado e nunca renovado, com relógio injetado); `createHttpServer` recebe as opções da conexão num objeto; decoradores da recusa: `recordRefusals` (no `traffic/`, com um `X-Request-Id` sempre novo) e `markRefusalsAsProxy` (no `proxy/`, com o `Proxy-Status`), escolhidos no `ServingMode`; ids das trocas numa sequência compartilhada pelo handler e pelas recusas (`createExchangeIds`, em `TrafficSettings`), para uma não substituir a outra no painel, e `recordSafely` reaproveitado; as recusas contam em `errors.connection` nas métricas.
    - [x] **2.5, logs estruturados e correlacionados:** um `Logger` em `shared/` (`log-entry.ts`, `log-formats.ts`, `logger.ts`), injetado pelas configurações de cada módulo, com os níveis `debug`, `info`, `warn` e `error` e os dados em campos; dois formatos: texto para o terminal (horário local, nível, mensagem e `req=` com o requestId; avisos e erros no stderr) e JSON Lines com `--log-format json` (`time`, `level`, `msg` e os campos, tudo no stdout); `--log-level` com `info` como padrão; as duas opções valem nos dois modos; uma linha de acesso por troca, gerada do evento `finished` (`AccessLog`, mais um receptor ao lado do hub e das métricas), com método e alvo (ou a primeira linha de uma recusa), status, erro e salto, duração, bytes (ou os de cada sentido de um túnel) e backend, aviso para a troca que falhou ou terminou em 4xx e 5xx; a conexão deixa de logar a linha da requisição (o id ainda não existia), e abertura, fechamento, erros de socket e recusas descem para o `debug`; a explicação de um 502, 503, 504 ou 429 vai ao log com o requestId (`withFields`, `scopeLoggerTo`); o `500` da falha do handler sai do `recordTraffic`, com o `X-Request-Id` na resposta e o erro no log com o requestId e o stack trace (a falha vira uma troca com os dois eventos, e o `describeFailure` sai); a conexão só responde 500 ao handler sem registro (o do dashboard), com a mesma `INTERNAL_ERROR_RESPONSE`; sem cabeçalhos nem corpo no log; a saúde dos backends recebe relógio e logger juntos (`HealthEnvironment`) e o limitador recebe o logger com o handler; a mensagem de uso da CLI continua no `console`, antes de o logger existir; `combineNamedResults` corrigido, que tipava todo valor como `never`. Com isso, a Parte 2 está completa.
  - [x] **Parte 3, painel:**
    - [x] **3.1, projeto e conexão com a API:** pacote `packages/dashboard` (`@frevo/dashboard`, privado) com React 19, Vite e TypeScript estrito (DOM, sem os tipos do Node), dependendo só do `@frevo/events`, lido pela fonte; sem bibliotecas de componentes, estilo, rotas ou estado (revogado na 3.3); Feature-Sliced Design enxuto, só com as camadas que já têm conteúdo (`app`, `entities/traffic`, `shared/api`), checado pelo steiger no `typecheck` (`--fail-on-warnings`); no desenvolvimento, o Vite na `localhost:5173` repassa `/api` à 8081 (uma origem só, sem CORS, com o `Host` local; `npm run dev:dashboard`); transporte em `shared/api` com o `fetch` e o `EventSource` injetados (`DashboardTransport`), cada evento do stream como uma mensagem tipada pelo nome (trocas e backends com a posição; métricas sem ela) e o erro do `EventSource` separado em interrupção (ele reconecta) e fechamento (ele desistiu); modelo puro em `entities/traffic` (o estado vem do snapshot, e cada evento o substitui por um novo, escolhido num mapa pelo nome; trocas pelo id, na ordem de chegada, até as últimas 500, `RETAINED_EXCHANGES`, agora no contrato do `@frevo/events`; backends pelo endereço; métricas inteiras); `TrafficConnection` carrega o snapshot, segue o stream a partir dele, avisa quem assina e mostra a conexão (`connecting`, `live`, `reconnecting`); uma posição que não avança vem de um frevo reiniciado e recarrega o snapshot; o `EventSource` que desiste ou o snapshot que falha tentam de novo em 2 s; para e recomeça (StrictMode); as telas leem o tráfego pelo `useTrafficState` (`useSyncExternalStore`), com a conexão aberta uma vez pelo `TrafficProvider` (segmento `app/traffic`); o `App` é só a casca, sem telas, que o autor projeta. Ficam para as telas: servir o build pela 8081 (feito na 3.2), mascarar os cabeçalhos sensíveis e o catálogo das mensagens educativas.
    - [x] **3.2, o painel servido pela 8081:** um processo só entrega o proxy, a API e o painel compilado (`npm run build && npm start`); o build da raiz grava o `vite build` do painel em `packages/proxy/dashboard-ui/` (fora do Git, como o `dist/`): o dashboard não sabe para onde vai, e o proxy não sabe de onde veio; o proxy acha a pasta pelo caminho relativo ao módulo (`src/dashboard` e `dist/dashboard` na mesma profundidade), injetada nas configurações do dashboard (`uiDirectory`); rotas da API primeiro, depois `/` com o `index.html` e `/*` com os arquivos do build (`dashboard-ui.ts`, sobre o `serveFileInside` dos arquivos estáticos); caminho desconhecido é 404, sem *fallback* de SPA, que só entra se as telas tiverem rotas (entrou na 3.3); arquivos do painel com `Content-Security-Policy: default-src 'self'; frame-ancestors 'none'` (a página mostra cabeçalhos reais) e `Cache-Control: no-cache` (`CACHE_DIRECTIVE`, agora no `http/constants.ts`); sem o build, a raiz responde 503 explicando como compilar, e a API continua no ar; a partida anuncia `Dashboard em http://localhost:8081`, ou só a API e como compilar, com a porta que de fato abriu (antes, a porta 0 aparecia como `localhost:0`); pasta pública ausente responde 404 em vez de lançar (`realpath` da raiz sem tratar a ausência); o pacote `frevo` declara `files` (`dist`, `public` e `dashboard-ui`), e o `npm pack` deixa de levar `src/` e `test/`.
    - [x] **3.3, casca do painel: sidebar, rotas e a visão geral em branco:** bibliotecas só no painel, pelos critérios das "Decisões do dashboard" (Tailwind com o plugin do Vite, que gera um `.css` estático; `tw-animate-css`; `react-router`; `lucide-react`; o tooltip do Radix; `jsdom` e Testing Library só no desenvolvimento), revogando o "sem bibliotecas" da 3.1; tema com as cores da sidebar de referência no `app/styles/index.css`, com o cinza do texto secundário escurecido para o WCAG AA; `Sidebar` genérica no `shared/ui` (reescrita, não copiada: o mesmo visual e o mesmo comportamento da referência, sem o logo nem o nome daquela plataforma), que começa recolhida e expande pelo botão na borda (`aria-expanded`), com o rótulo num tooltip quando recolhida, o item ativo pelo `NavLink` (`aria-current`) com fundo e barra, o rótulo longo que desliza e um aviso no rodapé (`SidebarNote`, `role="status"`); sem grupos expansíveis nem setas de rolagem, que só entram quando houver grupos ou itens que transbordem; classes condicionais pelo `joinClasses` (`shared/lib`), sem `clsx` nem `tailwind-merge`; rotas no navegador (`APP_ROUTES`, `createBrowserRouter`) numa moldura comum (`AppLayout`), com a conexão com o frevo por fora das rotas; caminhos das telas no `shared/config` (`ROUTE_PATH`); a visão geral (`/`) só com o título, e a página de não encontrado para um endereço desconhecido; a sidebar do frevo no widget `app-sidebar` (sem marca no topo por enquanto, nem logo nem nome, só os itens com tela, e o estado da conexão no lugar do "Sair": Conectando, Ao vivo ou Reconectando); *fallback* de SPA na 8081: o endereço de uma tela (sem extensão e fora da API) recebe o `index.html`, e um arquivo que falta ou um caminho desconhecido da API continuam 404 (`DASHBOARD_API_SEGMENT`, agora no contrato do `@frevo/events`); testes de componente em `.test.tsx` num projeto próprio do Vitest, no jsdom, e o modelo continua no Node.
    - [x] **3.4, identidade visual:** o tema do design system do frevo no `app/styles/index.css` (cores, tipografia, raios), no lugar das cores da sidebar de referência: Terminal noturno (escuro) como padrão e Ladeiras de Olinda (claro) pelo `data-theme="light"` no `<html>`; só os tokens do design system existem como cores (`--color-*: initial`, nada de `bg-slate-400`), e nenhuma sombra (`--shadow-*: initial`); estilos de texto como utilitários (`text-heading-1`, `text-body-sm`, `text-label`, `text-code`); anel de foco sólido de 2px no `focus` para o teclado; IBM Plex Sans e Mono pelo `@fontsource` (OFL), só o subconjunto latino e os pesos usados, empacotadas no build por causa da CSP; na sidebar, item ativo em `surface-raised` com a barra no amarelo do acento, tooltip invertido (`ink` sobre `bg`) e o ponto da conexão em `success`, `warning` ou `ink-muted`, sempre com o texto ao lado; troca de tema como no sistema de referência: um botão só com o ícone (`Contrast`), fixo no canto superior direito, com o nome da ação ("Ativar tema claro") e o tooltip, na fatia `features/theme-switch` (a primeira da camada `features`); a escolha fica no `localStorage` (`frevo-theme`) e é aplicada antes da primeira pintura por um script síncrono no `<head>` (`public/theme-init.js`, servido pela própria origem, então sem `unsafe-inline` na CSP), testado com a mesma chave do modelo; sem escolha guardada, vale o escuro.
    - [x] **3.5, visão geral:** a visão geral (`/`) passa a ser a fatia `pages/home` (a `pages/overview`, que só tinha o título, foi removida); moldura das telas no `AppLayout` (`ScreenFrame`: um painel com borda, sem sombra, e a animação de entrada a cada troca de rota, desligada para quem pediu menos movimento), valendo também para a página de não encontrado; título e subtítulo de cada tela pelo `PageTitle` (`shared/ui`), usado pelas duas páginas; resumo das métricas do último minuto (`MetricSummary`), lido do evento `metrics` pelo `useTrafficState`, numa lista de termos e valores (`<dl>`) com quatro colunas: requisições por segundo, p50 e p95 até o primeiro byte, erros 4xx e 5xx com as origens que os geraram e conexões abertas com os streams e túneis; um traço antes do primeiro snapshot, e na latência quando nenhuma troca terminou na janela; cada métrica com a explicação num tooltip, aberto por um botão ao lado do rótulo (também pelo teclado); a latência com no máximo três algarismos, em segundos a partir de 1000 ms (`describeLatency`), para o p50 e o p95 caberem na coluna; colunas descritas num lugar só (`METRIC_DESCRIPTIONS`: rótulo, explicação e o componente da medida), e números no formato brasileiro, total de erros e plural em funções puras (`lib/metric-numbers.ts`); o p95 sem cor de status até haver um limite que a justifique; tooltip com largura máxima, para as explicações longas; painel dos backends (`BackendList`, uma região com título e uma lista), ao lado do lugar reservado ao último erro, com altura fixa para três backends e, a partir do quarto, a lista rolando por dentro (focável, para rolar pelo teclado), com a barra fina do `scrollbar-panel` (utilidade no `index.css`: 6px, polegar arredondado em `border-strong` e trilho transparente, no modelo da barra dos componentes do react-fsd-rag; o nome evita o `scrollbar-thin` que o Tailwind já tem); cada backend com o endereço, desde quando (horário local, `formatClockTime`) e um selo do estado com o texto e as cores do design system, escolhido num mapa pelo estado (`BACKEND_STATE_BADGES`), atualizado pelo evento `backend`; "Aguardando o frevo" antes do primeiro snapshot e, sem `--target`, a explicação de que o frevo atende pelas rotas da aplicação; o título é "Backends", e não "Aplicações", que já nomeia a origem das rotas da aplicação no resumo; painel do último erro (`LastError`) ao lado dos backends, com a falha mais recente que o frevo detectou (só as trocas com `error`; um 404 ou 500 que o backend respondeu normalmente fica para a tela de tráfego): o selo do status (`warning` no 4xx, `danger` no resto, inclusive o 200 de uma falha no meio do corpo), a requisição (ou a primeira linha de uma recusa) e o horário; o caminho cliente → frevo → backend com um X no trecho que falhou, escolhido pelo salto num mapa (`FAILED_PART_BY_HOP`; no corpo, pela origem), desenhado só para quem vê e dito numa frase ao leitor de tela; quem gerou o erro (`ORIGIN_VERDICTS`) e a explicação do catálogo de mensagens educativas (`explainError`: pelo status quando ele já diz o caso, como o 503 e as recusas da conexão, e senão pelo tipo, com todo tipo do contrato coberto), com o link "Entenda este erro" para a página do status no MDN; sem tempo relativo nem "Ver todos no tráfego", que entra com a tela de tráfego; painel com região e título (`Panel`) e aviso de vazio (`EmptyNote`) compartilhados pelos painéis; últimas trocas (`RecentExchanges`) embaixo, numa tabela feita à mão (`<table>` com legenda, `<th scope="col">` e cabeçalho fixo), e não com o AG Grid, que pela decisão 6 entraria só por conveniência, injeta o CSS do tema em tempo de execução (barrado pela CSP) e traz visual próprio; altura fixa com rolagem por dentro, focável, e as mais recentes no topo; hora, requisição, status (cor pela classe, `statusClassOf`, e em `danger` numa troca que falhou), tipo, backend, duração ("em andamento" num stream aberto) e bytes (os dois sentidos de um túnel), em KiB e MiB como os limites do frevo (`formatBytes`, `formatDuration`); `requestLineOf` em módulo próprio, usado pelo último erro e pela tabela; a moldura tem a altura da janela, e a visão geral usa o `PageLayout` (`shared/ui`): o título fica parado, e só o conteúdo rola, com a barra fina por dentro da moldura, e não a página inteira com a barra na borda da janela.
      - **Revisto antes da tela de tráfego:** a última falha deixou de ser procurada pelo painel entre as trocas (`findLastFailure`, removido), o que contrariava a decisão 7 e a fazia sumir depois de 500 trocas sem erro; o `TrafficHub` guarda a última troca com `error` (o estado mais novo, até o frevo reiniciar), que vai no snapshot (`lastFailure`) e no evento `failure` do stream, com posição e reenvio pelo `Last-Event-ID` como as trocas e os backends; o painel só troca o valor (`TrafficData.lastFailure`), e o aviso vazio passa a ser "Nenhuma falha desde que o frevo começou".
    - [x] **3.6, tráfego ao vivo:**
      - [x] **Parte 1, a lista ao vivo:** a fatia `pages/traffic` em `/traffic`, com o item "Tráfego ao vivo" no menu; cada troca numa linha de uma tabela feita à mão, das mais antigas para as mais novas, com as novas embaixo (como o Network do DevTools): hora com milissegundos (`formatPreciseClockTime`), método em `accent-ink`, caminho (ou a primeira linha de uma recusa, `requestTargetOf`), status, backend (um traço sem backend), duração ("em andamento" até o fim), tamanho e tipo; o status no selo do design system, com o ícone da classe ao lado do código (✓, →, !, ×; `STATUS_BADGE_STYLES`), o selo de contorno "proxy" ou "conexão" quando o frevo gerou a resposta (`ORIGIN_TAGS`) e "interrompida" quando o corpo não chegou inteiro, mesmo num 200 (`COMPLETION_TAGS`); a lista ocupa a altura que sobra e rola por dentro, seguindo o fim enquanto a pessoa está nele e parando quando ela sobe, com o botão "Ir para o fim" (`useFollowEnd`, que rola antes da pintura); ações à direita do título (`PageTitle` com `actions`, deixando o canto da troca de tema livre): Exportar (o `/api/traffic.jsonl` do servidor), Limpar (esconde o que estava na tela; um recarregamento traz de volta) e Pausar stream, que congela só a lista (a conexão continua, e o resto do painel segue ao vivo) e conta as trocas que chegaram desde a pausa; o botão diz a ação (Pausar ou Retomar), como a troca de tema; tudo isso só no navegador (`useLiveList`); estados: "Aguardando o frevo", sem trocas com um `curl` de exemplo, a lista limpa e o aviso de reconexão; peças que a visão geral e o tráfego usam saíram da `pages/home`: a classe do status, o horário, as quantidades, o número no formato brasileiro e o plural para o `shared/lib`, o `EmptyNote` para o `shared/ui`, e a linha e o alvo da requisição, a duração e os bytes de uma troca e os nomes dos tipos para a `entities/traffic`.
      - [x] **Parte 2, filtros:** uma barra de filtros entre os avisos e a lista (`FilterBar`, com `role="search"`), no visual do filtro de referência do autor (um cartão em `surface`, sem borda nem sombra, com os campos em linha à esquerda e a contagem e "Limpar filtros" à direita, desativado sem filtro ativo; campos sem rótulo visível, com o nome no `aria-label`, a busca com placeholder e cada select mostrando a opção de todos, como "Todos os status"), um `<select>` nativo por filtro, acessível sem biblioteca, sem a aparência do sistema e com a seta própria: status (2xx a 5xx, ou "Com falha", a troca em que o frevo detectou um erro, inclusive o 200 que parou no meio do corpo), origem (o seu código, que junta backend e rotas da aplicação, proxy ou conexão), método e backend (escondido nas rotas da aplicação), e a busca no caminho, sem diferenciar maiúsculas (numa recusa, na primeira linha); as opções de método e de backend vêm prontas do snapshot (a configuração passa a trazer os métodos aceitos, `methods`, do `SUPPORTED_METHODS` do proxy), e não das trocas na tela; os filtros ficam na URL (`/traffic?status=5xx&q=orders`), para sobreviver a um recarregamento e ir num link, com um valor desconhecido valendo como "todos"; escolher num select cria uma entrada no histórico, e a busca substitui a atual; cada filtro é uma checagem numa lista (`FILTER_CHECKS`), e os de status e de origem, mapas; os filtros valem sobre o que pausar e limpar deixaram, e a contagem da pausa continua contando todas as trocas; o contador mostra "N de M trocas" só com algum filtro ativo (sem filtro, o total pararia nas 500 guardadas e pareceria tudo o que o frevo atendeu), sem ser anunciado a cada troca e com dígitos de largura igual, com "Limpar filtros" desativado sem filtro; a barra fica numa linha só, e quem cede quando falta espaço é a busca (os selects têm largura fixa); e a lista vazia diz "Nenhuma troca com estes filtros".
    - [x] **3.7, desempenho do painel:** com o tráfego passando, cada evento do stream redesenhava o painel inteiro (todo componente lia o estado todo) e as 500 linhas de cada tabela, e o seguir o fim recalculava o layout da tabela inteira; agora o `TrafficConnection` avisa quem assina uma vez por quadro (`requestAnimationFrame`, injetado como `NotificationSchedule`, síncrono nos testes): o estado muda a cada evento, e uma rajada (o reenvio depois de uma reconexão) redesenha uma vez só, com a aba escondida esperando a pessoa voltar; cada componente lê só a sua parte pelo `useTrafficSelector`, com um seletor nomeado por parte (`selectMetrics`, `selectBackends`, `selectExchanges`, `selectLastFailure`, `selectHasSnapshot`, `selectConfiguration`, `selectConnectionStatus`), no lugar do `useTrafficState`, e só redesenha quando ela muda (o seletor devolve o que já está no estado, sem montar objeto novo); as linhas das duas tabelas são memorizadas (`memo`), e só a da troca nova ou da que terminou redesenha, porque o modelo preserva a referência das outras; a lista do tráfego ao vivo é virtualizada pelo `@tanstack/react-virtual` (MIT, headless, sem CSS em tempo de execução, pelos critérios da decisão 6): linhas de altura fixa (`h-12`, `ROW_HEIGHT_PX`), só as que cabem na área e mais 10 de cada lado no DOM, espaçadores com a altura das outras (pelo `style` do React, que a CSP permite) e `aria-rowcount`/`aria-rowindex` para o leitor de tela saber o tamanho da lista; a tabela da visão geral mostra só as últimas 50 trocas (a lista inteira está no tráfego ao vivo); os ids da lista pausada são calculados uma vez por pausa (`useMemo`). No servidor, nada mudou: o volume do gerador de teste (uns 15 trocas por segundo) é pouco para o frevo, e serializar cada evento uma vez no hub, em vez de uma por painel, só vale com vários painéis abertos.
    - [x] **3.8, detalhe de uma troca:** uma página própria (`/traffic/:exchangeId`), pelo desenho do autor; o resumo da rota no último minuto e "Repetir requisição" foram para as Ideias futuras, e o "Copiar como curl" só leva os valores sensíveis que estiverem revelados.
      - [x] **Parte 1, o que o evento conta:** a resposta passa a ser gravada como foi ao cliente, com os campos de enquadramento e de conexão (`listHeadFields`, a partir do mesmo plano do writer, `planHead`, com as opções de escrita escolhidas num lugar só, `chooseWriteOptions` e `CLOSE_AFTER_RESPONSE`, agora no `response-writer.ts`), nas trocas, no 101 e nas recusas; no proxy, a cabeça que o backend respondeu, com as linhas como chegaram (`fromBackend`); o cliente com a porta (`ClientAddress`); os tempos de cada passo: quanto a requisição levou para chegar (`receiveMs`, medido pelo prazo da requisição e entregue ao handler no `ConnectionInfo`), e, da última tentativa, a conexão aberta e a requisição enviada (`connectMs` e `sentMs`, também numa tentativa que falhou depois de conectar, `AttemptTimings`); a regra de "há corpo a enviar" lida das opções de escrita (`sendsBody`), a mesma para o registro e para o medidor. A requisição já era gravada antes do `X-Request-Id` acrescentado pelo frevo, e nada mudou nela.
      - [x] **Parte 2, a tela:** a fatia `pages/exchange`, aberta pelos links das duas listas e do último erro (`ExchangeLink`), com o caminho de volta mantendo os filtros da lista (pelo estado da navegação, e não pela URL do detalhe); no título, a requisição (ou a primeira linha de uma recusa) e o status com o que o código sozinho não diz ("502 · gerado pelo proxy", "200 · interrompida", este com a cor de falha); "O que aconteceu" (só quando o frevo detectou uma falha), com o caminho, a explicação e o que fazer separados (o catálogo passou para a `entities/traffic`), e o horário, o `X-Request-Id` e a rota para procurar no log do backend; as tentativas, quando houve mais de uma; a linha do tempo, com a chegada da requisição antes do zero, o passo que falhou marcado também para o leitor de tela e uma nota dizendo se foi um timeout (várias tentativas viram um passo só, porque o evento não diz quando cada uma começou); o resumo, com os dois sentidos de um túnel; os cabeçalhos da requisição nos dois saltos, com o que mudou e por quê; a resposta do backend ao lado da enviada ao cliente; sem backend (rotas da aplicação, 429 e recusas), só o que existe. A linha do tempo fica ao lado da explicação, quando há uma só, e na largura toda quando não há nenhuma ou quando a falha e o bloqueio de CORS (parte 3) ficam lado a lado em cima dela, e o resumo, ao lado da resposta enviada ao cliente; abaixo de 1280 px, um painel embaixo do outro. Cabeçalhos sensíveis mascarados (`Authorization`, `Proxy-Authorization`, `Cookie`, `Set-Cookie`), com o esquema à vista, e revelados um a um para a tela inteira, sem guardar a escolha; "Copiar como curl" leva `<oculto>` no que está mascarado, avisa que o corpo não é gravado, deixa de fora os campos que o curl escreve e protege as aspas para o shell. A troca aberta continua na tela depois de sair das 500 guardadas, e não é substituída por outra de mesmo id de um frevo que reiniciou (`useExchange`, pelo `requestId`). Corrigidos junto: o registro do tráfego passa a descrever a requisição com os campos que de fato saem, com o `Content-Length` calculado (`listRequestFields`); e o painel fecha o stream ao sair da página (`pagehide`) e recomeça na volta (`pageshow`), porque o navegador mantinha aberto o da página anterior e, com o limite de seis conexões por servidor do HTTP/1.1, travava depois de seis navegações completas na mesma aba.
      - [x] **Parte 3, CORS e a fonte do protocolo:** o bloqueio de CORS, que só o navegador percebe, deduzido no painel dos cabeçalhos da troca (`corsBlockOf`, pelas regras do padrão Fetch), sem mudar o proxy nem o evento: o preflight recusado, a origem ausente ou diferente, o curinga com cookies, as credenciais, o método e os cabeçalhos não liberados, e o erro gerado pelo frevo que aparece como CORS e esconde o verdadeiro; não vale para a própria origem, formulários e `no-cors` (`Sec-Fetch-Mode`), WebSocket e 304; a troca ganha o selo "CORS" no tráfego ao vivo, e o detalhe explica o que falta e o que configurar, com o link para o MDN; não conta como falha do frevo (nem no último erro, nem no filtro "Com falha"). `text-code` e `text-code-sm` passam a trazer a IBM Plex Mono junto com o tamanho, como no design system: antes, só os elementos `<code>` saíam em mono. Com isso, a Fase 3 está completa.
- [x] **Etapa 10, paridade com produção:**
  - [x] **10.1, chaos** (só o que o frevo faz melhor por estar no caminho da requisição; ver "Decisão de escopo: chaos"):
    - [x] **Parte 1, latência:** `--chaos latency=200ms,jitter=50ms` (padrão desligado; recusado sem `--target`, com parâmetro desconhecido ou repetido, com jitter maior que a latência ou acima de 5 min); pasta `chaos/`, com um decorador do handler (`applyChaos`) por fora do limite de requisições, que sem chaos devolve o próprio handler; a espera vem antes do encaminhamento, para os tempos do backend continuarem os verdadeiros, e junta a ida e a volta numa só; acaso e espera injetados (`Random`, `Wait`); o chaos sempre se identifica: `X-Frevo-Chaos` na resposta, `chaos` no evento da troca (`InjectedChaos`), a latência na linha de acesso, um aviso na partida, o selo "chaos" no tráfego ao vivo e, no detalhe, o passo na linha do tempo e a linha no resumo. O tempo até o primeiro byte e as métricas incluem a latência simulada, porque é o que o cliente espera. Num WebSocket ou num stream, só a abertura atrasa.
    - [x] **Parte 2, falhas do backend:** `error` (um 500 no lugar da resposta), `drop` (um 502 `connection_terminated`, como se a conexão tivesse caído) e `cut` (o corpo cortado na metade ou, sem tamanho conhecido, na metade do primeiro pedaço), cada uma com a sua porcentagem (inteira, de 1% a 100%, com a soma até 100%, porque cada resposta sofre no máximo uma, num sorteio só); o cenário pronto `--chaos unstable-backend` (latência de 300 ms ± 200 ms, `error` 10%, `drop` 5% e `cut` 5%). A falha age sobre a resposta que o backend deu de verdade, no mesmo decorador da latência, sem mudar o `proxy/`: a requisição foi atendida (um POST repetido pode gravar duas vezes, o caso que um cliente com novas tentativas precisa tratar), os tempos são os verdadeiros e o evento guarda a cabeça original no `fromBackend`; o 500 mantém o `Proxy-Status` verdadeiro e os campos de CORS, para o navegador não esconder o erro. Um erro do próprio frevo, um WebSocket e, no `cut`, uma resposta sem corpo passam sem falha e sem marca. No evento, `chaos.fault` (`SIMULATED_FAULT`); no painel, a explicação diz que a falha foi simulada e não manda procurar no log do backend (`explainError` recebe a troca, e o veredito vem com a explicação), inclusive no 500, que não conta como falha detectada pelo frevo. A saúde do backend não muda.

  - [x] **10.2, encerramento ordenado:** no primeiro Ctrl+C ou `SIGTERM` (`shutDownOnSignals`, com o processo injetado nos testes), o frevo para de aceitar conexões, termina o que está em andamento e sai com 0; no segundo, sai na hora com 1. O servidor (`HttpServer`, um `net.Server` que guarda as conexões abertas) pede a cada uma que feche quando puder (`closeWhenDone`): a parada fecha já; a que está respondendo fecha depois da resposta, que leva `Connection: close` se a cabeça ainda não saiu, sem atender a próxima da fila; e a que recebeu só parte da requisição espera o resto. Em 5 s (`SHUTDOWN_DEADLINE_MS`, menor que os 10 s do `docker stop`), o que sobrou (streams e túneis, que não terminam sozinhos) é cortado (`cut`) e contado num aviso. O dashboard encerra por último e sem prazo, porque o stream dele nunca acaba. As sondas seguem até o fim: uma requisição em andamento ainda pode precisar de outro backend. Corrigido junto: um túnel com um lado destruído sem erro deixava o outro aberto. Diferença aceita: o registro de uma troca que termina durante o encerramento mostra o `Connection` que ela teria sem ele, porque a coleta não sabe que o servidor está encerrando. A simulação de deploy saiu da v1 (ver "Decisão de escopo: simulação de deploy").

  - [x] **10.3, `frevo.config.ts`** (ver "Decisões do `frevo.config.ts`"):
    - [x] **Parte 1, arquivo, perfis e portas:** cada fonte (o arquivo, o perfil e a linha de comando) vira uma camada de opções já interpretadas (`ParsedOptions`), lida pela mesma tabela de interpretadores (`VALUE_PARSERS`, em `config/options.ts`), com o erro dizendo o nome da opção como a fonte a chama (`--timeout`, ou `timeout` no arquivo); `resolveSettings` junta as camadas, da mais fraca para a mais forte, e só então aplica os padrões e as regras que dependem do conjunto (opção de proxy sem backend, a mesma porta para o frevo e o painel); o arquivo é importado pelo próprio Node (`frevo.config.ts` ou `.mts` na pasta atual, ou `--config`), e o conteúdo é conferido em execução, com todos os perfis, e não só o escolhido; `--profile`, `--port` e `--dashboard-port` na linha de comando; `maxBody` (até 50 MB, levado da conexão ao parser) e `connectTimeout` só no arquivo; a porta ocupada vira uma mensagem, e não um *stack trace*; o pacote `frevo` passa a expor só os tipos do arquivo (`exports`), para o `import type` não iniciar o servidor. O `RequestStream` deixa de copiar tudo a cada pacote: o bloco dobra de tamanho (49 MB passaram de uns 5 s para uns 0,25 s). O corpo `chunked` era decodificado desde o começo a cada pacote, o que foi corrigido na rodada 1 de estabilização.
    - [x] **Parte 2, rotas:** `routes` no arquivo, um grupo de backends por prefixo (`targets` e, se quiser, `balance`), no lugar do `targets`; vence o prefixo mais longo, em qualquer ordem e só em limite de segmento, `"/"` recebe o resto, e sem rota para o caminho o frevo responde 404 (`destination_not_found`, da RFC 9209) dizendo quais existem; a escolha é um handler por fora do encaminhamento (`createRoutedProxy`: um `createProxyHandler` e um balanceador por rota), e o `proxy-handler.ts` não sabe das rotas; o `targets` e o `--target` viram a rota `"/"` na leitura das opções, e por isso substituem todas as rotas de uma fonte mais fraca; `targets` e `routes` na mesma fonte são recusados. A saúde, a sonda e as requisições em andamento são do endereço, e não da rota (`InFlightRequests`, uma contagem só; `BackendHealth.poolOf`, os backends de uma rota): um backend em duas rotas cai nas duas e é sondado uma vez, e o least-connections pesa as requisições das duas; com os backends da rota fora do ar, 503, sem recorrer aos de outra. No painel, cada backend diz as suas rotas, quando há alguma além da `"/"`, e a configuração as descreve (`RouteConfiguration`). O `stripPrefix` é geral, e vale nas rotas sem `rewriteTo` (parte 3).
    - [x] **Parte 3, reescrita por rota:** `rewriteTo` na rota diz o que o backend recebe no lugar do prefixo (`/api` → `/v1`; `"/"` só o remove; na rota `"/"`, acrescenta), e vale sobre o `stripPrefix` geral; uma troca (`PathMapping`) aplicada na requisição (`createPathReplacer`) e desfeita na resposta por um decorador do handler da rota (`restoreResponsePaths`), sem mudar o `proxy-handler.ts`. No `Location`, o caminho, a URL com o `Host` do cliente (mantendo a origem) e a do próprio backend (só o caminho); outro site, caminho relativo e caminho fora do prefixo seguem como estão, e o resultado nunca vira `//outro-site`. No `Set-Cookie`, o `Path`, menos o `Path=/`, que já vale para a rota e que, estreitado, quebraria um cookie de sessão compartilhado. O `X-Forwarded-Prefix` só vai quando o prefixo é removido (com outro no lugar, um framework que o usa montaria o link errado), e um caminho que já volta com o prefixo do cliente não o recebe duas vezes. O corpo não é reescrito. O `--strip-prefix` continua sem mexer na resposta, de propósito: reproduz o redirecionamento quebrado atrás de um proxy que não o corrige. Com isso, a Fase 4 está completa.

- [ ] **Etapa 11, entrega da v1** (ver "Decisões da entrega"):
  - [x] **11.1, pacote do npm e integração contínua:** o pacote passa a se chamar `frevo-proxy`, com o comando `frevo` (`bin`, com o *shebang* no `index.ts`); `--help` e `--version` (`cli-information.ts`), respondidos antes de ler as opções e valendo mesmo com um erro no resto da linha, com uma explicação por opção garantida pelo tipo; sem `--target`, a partida avisa que só atende as rotas de exemplo; o build limpa o `dist/` e embute nele o `@frevo/events` (`scripts/embed-events.ts` copia o formato compilado e troca o nome do pacote pelo caminho), e o pacote instala sem nenhuma dependência; o `prepack` recusa um pacote sem build completo e copia o README e a LICENSE da raiz; `npm run test:package` empacota, instala numa pasta vazia e testa o frevo instalado (o conteúdo, o comando, o encaminhamento, o painel e os tipos do `frevo.config.ts`), fora do `npm test`, porque precisa do build; GitHub Actions (`.github/workflows/ci.yml`, só com leitura do repositório) com a verificação de tipos e todos os testes em Linux, macOS e Windows, e no Node mínimo (22.18).
  - [x] **11.2, imagem Docker:** `Dockerfile` em duas fases: a compilação roda na arquitetura de quem compila e gera o mesmo pacote do npm, só extraído na fase final, que não tem nenhum `RUN` (a imagem arm64 é montada sem emulação); roda como o usuário `node`, sobre o `node:26-alpine` (do registro público da AWS, porque o Docker Hub limita os downloads por IP e recusava o CI), com `/config` como a pasta do `frevo.config.ts`. `--dashboard-host` (`dashboardHost` no arquivo, só um IP) escolhe onde o painel escuta: o padrão continua `127.0.0.1`, a imagem usa `0.0.0.0`, e qualquer endereço que não seja local gera um aviso na partida, com a forma de publicar a porta só na própria máquina; o `Host` continua conferido. `examples/docker-compose.yml` com duas instâncias de uma API. `npm run test:image` constrói a imagem e testa o comando, o usuário, o encaminhamento, o painel, o arquivo montado, backends parados e o `docker stop`; o CI o roda e monta a arm64. `release-image.yml` publica no GitHub Container Registry só com uma tag `v*.*.*` igual à versão do `package.json`, e uma prévia (`v1.0.0-rc.1`) não vira `latest`. **Corrigido junto:** o DNS do Docker leva segundos para dizer que um contêiner parado não existe, e o Node só resolve dois nomes lentos ao mesmo tempo: as sondas de um backend parado ocupavam as duas vagas, e os saudáveis saíam do rodízio (503 em metade das respostas). Consultas simultâneas ao mesmo nome viram uma só (`backend-connection.ts`), e a imagem usa mais threads (`UV_THREADPOOL_SIZE`), para vários parados. **Limitação registrada:** fora da imagem, dois ou mais nomes lentos ao mesmo tempo ainda ocupam as vagas; a mesma variável resolve.
  - [x] **11.3, benchmarks:** pasta `benchmarks/`, fora dos pacotes (`npm run benchmark`, uns 11 minutos, com o Docker e 8 CPUs): o frevo, o Nginx com uma conexão por requisição (o regime do frevo) e com conexões reaproveitadas, um proxy mínimo com `node:http` (o custo do próprio Node) e o backend sem proxy, cada um com uma CPU só dele, em 3 rodadas alternadas, com a mediana; máximo de requisições, latência numa taxa fixa abaixo da capacidade de todos e corpo de 10 MB, com o `oha`; uma medição com qualquer falha é recusada. Resultado em `benchmarks/README.md` e `results.json`, refeito na 13 (parte 3). Na época, o frevo fazia 979 requisições por segundo, com p50 de 1,4 ms, contra 1.341 do proxy mínimo, 4.042 e 7.578 do Nginx. O perfil de CPU não mostrou gargalo no código: o tempo vai para as chamadas de sistema, e o maior ganho possível é um pool de conexões com o backend, fora da v1.
  - [x] **11.4, documentação:** o `README.md` passa a ser em inglês, curto e com links absolutos (ele vai no pacote do npm, onde um link relativo quebraria), com o `README.pt-BR.md` equivalente e um GIF do painel (`docs/images/dashboard.gif`); o guia completo sai do README para o `docs/`, nos dois idiomas (`guide.md` e `guia.md`), com a comparação com o proxy do Vite (`vite-proxy.md` e `proxy-do-vite.md`); `CONTRIBUTING.md` (o que é aceito, como rodar e conferir) e `SECURITY.md` (o que conta como vulnerabilidade, com o formulário privado do GitHub), num arquivo cada, em inglês e depois em português; `CHANGELOG.md` em inglês, com o que será a 1.0.0. Até a publicação, o README e o guia avisam que o pacote e a imagem ainda não existem: os avisos saem na 11.5. **Corrigido junto:** aberta pelo menu, com as trocas já carregadas, a lista do tráfego ao vivo ficava no começo e não seguia o fim, porque o virtualizador rolava para o topo depois do `useFollowEnd`; agora o hook roda depois dele.
  - [ ] **11.5, artigo técnico e publicação da 1.0.0:**
    - [x] **Preparação:** a versão 1.0.0 no pacote `frevo-proxy` e no `CHANGELOG.md`; saem do README e do guia os avisos de que nada foi publicado; o `@frevo/events` marcado como privado, para nunca ser publicado por engano; o artigo em português (`docs/artigo.md`), sobre o que o protocolo, o *backpressure* e o bug do DNS ensinaram; o artigo e o README dizem que o frevo foi desenvolvido com a ajuda do Claude Code.
    - [x] **1.0.0 no npm:** publicada e testada pelo `npx frevo-proxy`, baixada do registro numa pasta vazia. Sem tag nem imagem Docker: a primeira versão com as duas é a 1.0.1, que só acrescenta ao README como instalar o pacote.
    - [x] **1.0.1:** no npm, na imagem Docker `ghcr.io/cloves-jose/frevo` (pública, amd64 e arm64) e na *release* `v1.0.1` do GitHub. Baixados dos registros e testados: o `npx`, a instalação do README, o `docker run` do guia e o `docker-compose.yml` de exemplo, com a queda e a volta de uma instância. A imagem arm64 ainda não foi executada, só construída.
    - [x] **Publicação pela tag:** `release-npm.yml` publica no npm sem token (*Trusted Publisher*), com a aprovação do autor; a `main` só recebe PRs com o CI verde, e as tags `v*` não podem ser movidas nem apagadas. Usada pela primeira vez na 1.1.0.
    - [ ] **Artigo:** falta o autor publicar o `docs/artigo.md`, depois da leitura final.

- [x] **Etapa 12, idiomas** (ver "Decisões dos idiomas"):
  - [x] **12.1, o painel:** português, inglês e espanhol, sem biblioteca: `shared/i18n` com os idiomas (`LOCALE`), o tipo `Localized<T>` (um valor por idioma: o que faltar não compila) e os textos lidos por `useMessages`; cada fatia com os seus dicionários no segmento `i18n/`, atrás de uma interface, e o `config/` só com o que não muda com o idioma; nas funções puras, o idioma é o último parâmetro; abre no idioma do navegador (`chooseLocale`, sem olhar a região, com o inglês para o resto) e troca pelo seletor ao lado do tema (`features/language-switch`, um `<select>` nativo com o idioma atual à vista, e cada um escrito nele mesmo), guardado no `localStorage` (`frevo-locale`) e repassado ao `lang` do `<html>`; números, horários e plural pelo idioma (relógio de 24 horas em todos); o MDN de cada idioma, e o inglês nas páginas que o espanhol não tem (429, 431 e 501); testes conferem que nenhum texto ficou por traduzir. O aviso de tamanho do Vite passou para 650 kB: os três idiomas vão no mesmo arquivo (de 491 para 533 kB), servido pela própria máquina. O GIF dos READMEs foi regravado em inglês, com a troca de idioma no fim, num arquivo novo.
  - [x] **12.2, o proxy:** o `--help`, o log, os erros de configuração e as respostas de erro nos três idiomas. Os idiomas (`LOCALE`, `Localized`, `chooseLocale`) passaram para o `@frevo/events`, porque o painel e o proxy falam os mesmos. Uma mensagem é um dado com todas as traduções (`LocalizedText`), num `messages.ts` por pasta, e o idioma só é escolhido na saída: o logger, o terminal e o corpo de uma resposta. Assim, quem encontra um erro não sabe o idioma, e ele não é global: vai nas configurações de cada módulo (`locale`). Um erro lançado que pode acabar no log leva as traduções (`LocalizedError`), inclusive para o *stack trace*. O idioma do sistema vem do `Intl` (no Linux, do `LANG`), e é a fonte mais fraca: o arquivo, o perfil e o `--lang` valem sobre ele. Um erro na linha de comando já sai no idioma do `--lang`, mesmo que o erro esteja em outra opção (`findRequestedLocale`), e um erro no conjunto das opções, no idioma do arquivo. `messages.test.ts` confere o catálogo inteiro: tudo traduzido, sem português nas traduções e com os mesmos dados em cada idioma. O painel continua seguindo o navegador, e as respostas das rotas de exemplo (`/`, `/greet`) continuam como eram.
  - [x] **12.3, documentação:** o README, o guia e a comparação com o proxy do Vite em espanhol (`README.es.md`, `docs/guia.es.md` e `docs/proxy-de-vite.md`), e o `CONTRIBUTING.md` e o `SECURITY.md` com uma terceira seção; issues e relatos de vulnerabilidade aceitos também em espanhol. `docs/documentation.test.ts` (no `npm test`) confere que as versões de um documento têm as mesmas partes (títulos, blocos de código, linhas de tabela, itens e opções da linha de comando), que os links para o repositório levam a algum lugar, inclusive às seções, e que o `README.md`, que vai no npm, só tem links absolutos. Com isso, a Etapa 12 está completa.
  - [x] **1.1.0:** a primeira versão publicada pela tag, no npm (com a *provenance*) e na imagem Docker. Baixados dos registros e testados: o `npx`, o pacote numa pasta vazia, os três idiomas e o `docker-compose.yml` de exemplo, com a queda e a volta de uma instância. A imagem arm64 ainda não foi executada, só construída.

- [x] **Estabilização, antes de novas evoluções:**
  - [x] **Rodada 1, protocolo:** três defeitos, cada um reproduzido primeiro num teste.
    - **Respostas provisórias (1xx) do backend:** davam 502. A troca com o backend as lê em laço até a resposta final (`isInterim`) e as repassa ao cliente (`sendInterim`, no `ConnectionInfo`), só com os campos de ponta a ponta. O 100 não é repassado, porque o `Expect` não chega ao backend; um cliente HTTP/1.0 não recebe nenhuma, e a um que não está lendo elas são dispensadas. Um 101 que ninguém pediu continua 502. Elas não aparecem no painel.
    - **`Expect: 100-continue`:** a conexão responde `100 Continue` quando a cabeça foi aceita, nenhum byte do corpo chegou e é a vez da requisição (`expectation.ts`). Um corpo acima do limite recebe o 413 sem ser pedido. Outras expectativas são ignoradas.
    - **Corpo `chunked` da requisição:** o `RequestReader` guarda a cabeça e o leitor do corpo entre os pacotes, e cada byte é decodificado uma vez só: 49 MB passaram de 10 s para 0,2 s. O bloqueio era pior que a demora: atrasava a sonda, e um backend saudável saía do rodízio.
  - [x] **Rodada 2, projetos reais:** Vite e Next.js (desenvolvimento e produção) num Chrome de verdade, com HMR, *server actions*, SSR em stream e upload; Express, comparando 41 respostas diretas com as que passam pelo frevo, além de sessão, SSE, socket.io e WebSocket; Nest, Fastify (3000 requisições em paralelo, com *pipelining*) e servidores Python, um deles com respostas cruas fora do comum. Dois ajustes:
    - **Caminho com codificação percentual fora do UTF-8** (`/caf%e9`) recebia 400 do frevo: decodificar passou do parser para o roteador (`decodePathSegments`, `RoutedRequest`), e o proxy repassa o alvo como chegou. Nas rotas da aplicação, o 400 continua, agora como a resposta de uma troca, e não como uma recusa da conexão.
    - **Cliente que vai embora no meio da resposta** (`ClientClosedError`) vai ao log no `debug`, e não como aviso; a falha do backend no meio do corpo continua sendo um aviso.
    - **Diferenças mantidas:** os trailers da resposta são descartados (a RFC permite); um método fora dos aceitos (`PROPFIND`) recebe 501; e uma resposta do backend com campo em várias linhas (*obs-fold*), `Content-Length` repetido, linhas só com LF ou cabeça acima de 16 KiB recebe 502.
  - [x] **Rodada 3, resistência:** 440 mil mensagens aleatórias no parser, inteiras e partidas, sem exceção; memória estável sob requisições comuns (66 mil em 4 min, com o heap entre 11,4 e 12 MB), clientes que abandonam, WebSockets e lixo na porta, sem sobrar conexão, túnel nem requisição em andamento; e backends que caem e voltam, em ordem e na marra, sem requisição presa. Dois defeitos:
    - **CR, LF ou NUL soltos na cabeça** eram repassados (*request smuggling*, RFC 9110 §5.5): agora a mensagem é recusada em `message-head.ts`, nos dois sentidos. Outros caracteres de controle num valor continuam passando, o que a RFC permite.
    - **Falha do próprio frevo ao abrir uma conexão** (`EADDRINUSE`, `EADDRNOTAVAIL`, `EMFILE`, `ENOBUFS`) tirava um backend saudável do rodízio: agora é um 500 com `proxy_internal_error` (RFC 9209), sem mudar a saúde (`blamesBackend`). A causa é uma conexão por requisição: no Windows, as 16 mil portas presas por até 2 minutos se esgotam com pouco mais de 130 requisições por segundo sustentadas. Só um pool de conexões resolve de vez (Etapa 13).
  - [x] **1.1.1:** as correções das rodadas 1 a 3, sem esperar a 4, por causa da correção de segurança (CR, LF e NUL soltos). Publicada pela tag, no npm e na imagem Docker, e testada a partir dos registros: o `npx` nos três idiomas, o `docker-compose.yml` de exemplo, com a queda e a volta de uma instância, e as correções, comparadas com a 1.1.0.
  - [x] **Rodada 4, ambientes:** a 1.1.1 como publicada, sem nenhum defeito. A imagem arm64 passou em todos os testes da imagem, emulada. O pacote do npm foi testado em Linux com glibc (Node 22.18, 24 e 26) e com musl, em x64 e em arm64: idiomas, `frevo.config.ts`, rodízio, queda e volta de um backend, painel e encerramento. O macOS, o arm64 sem emulação e o Windows ficam com o `published.yml`, que roda as suítes do pacote e da imagem sobre o que está publicado (`FREVO_PACKAGE` e `FREVO_IMAGE`); a do pacote ganhou o encerramento pelo `SIGTERM`.

- [x] **Etapa 13, pool de conexões com o backend** (ver "Decisões do pool de conexões"):
  - [x] **Parte 1, o pool e a repetição:** a conexão com o backend passa a ser um objeto próprio (`PersistentConnection`), que ouve os eventos do socket uma vez só e os entrega a quem a está usando: a troca, o corpo ou o pool. O `ConnectionPool` guarda as paradas e as fecha no fim do prazo, quando o backend as fecha, quando chegam bytes que ninguém pediu e quando o backend cai ou volta. A conexão é devolvida no fim do corpo, e não no fim da leitura pelo cliente. `connection-choice.ts` escolhe entre uma parada e uma nova, e repete a requisição quando a reaproveitada já não servia (`ExchangeFailure.stale`). Numa carga local de `GET`, de 1.144 para 3.346 requisições por segundo, com 24 conexões em vez de 9 mil, e nenhum 502 com o backend reiniciando 4 vezes.
  - [x] **Parte 2, o painel e a opção:** cada tentativa do evento diz por qual conexão foi feita (`CONNECTION_USE`): nova, reaproveitada ou trocada, quando a reaproveitada já não servia e a requisição saiu de novo. A trocada é uma tentativa só, com os tempos desde o começo da primeira conexão. No detalhe de uma troca, o passo "Conexão reaproveitada" fica na linha do tempo com 0 ms, e a trocada leva uma nota, porque o log do backend pode mostrar a requisição duas vezes. `reuseConnections: false`, só no arquivo (`parseFlag`), abre uma conexão por requisição (`NO_REUSE`) e volta a enviar `Connection: close`, que a RFC 9112 §9.3 pede a quem não mantém conexões. A configuração do snapshot também diz se elas são reaproveitadas.
  - [x] **Parte 3, validação:** nenhum defeito no pool, e um mais antigo, encontrado pelos benchmarks.
    - **Nagle com ACK atrasado:** os sockets não usavam `noDelay`, e no Linux o corpo de uma resposta esperava uns 40 ms pela confirmação da cabeça, numa conexão persistente (de 44 para 0,5 ms por requisição, uma de cada vez). Agora as conexões com o cliente e com o backend o usam. No Windows, o `localhost` não era afetado.
    - **Projetos reais:** os da rodada 2 (Express, Fastify, Nest, Vite e Next.js), com os mesmos resultados e a maioria das conexões reaproveitada.
    - **Resistência:** memória estável e nada preso; com backends reiniciados em ordem, nenhum erro; derrubados na marra, 502 só em `POST`, que não se repete.
    - **Uma conexão por vez:** PHP, Flask, Django, Gunicorn, Waitress, Puma e WEBrick, mesmo com uma thread, não travam com o pool; só um servidor escrito sobre o `HTTPServer` do Python, com HTTP/1.1. Por isso o painel não tem um aviso para isso: o guia explica o `reuseConnections: false`.
    - **Benchmarks:** o proxy mínimo também reaproveita conexões, o frevo sem o pool entrou na tabela, e a latência é medida em 6 conexões (em 50, o atraso do Nagle não aparecia).
  - [x] **1.2.0:** o pool de conexões e a correção do Nagle, sem esperar o artigo, porque a 1.1.1 atrasa cada requisição em uns 40 ms no Linux. Publicada pela tag, no npm e na imagem Docker, e testada a partir dos registros: o `npx` nos três idiomas, as suítes do pacote e da imagem, o `docker-compose.yml` de exemplo, com a queda e a volta de uma instância, e a latência no Docker, de 44 ms na 1.1.1 para 1 ms. O macOS e o arm64 ficam com o `published.yml`.

- [x] **Etapa 14, trocas novas no topo:** o tráfego ao vivo mostra as trocas das mais novas para as mais antigas, como as últimas trocas da visão geral (`newestFirst`; o servidor e o estado do painel continuam na ordem de chegada, e a exportação também). Enquanto a pessoa está no topo, a troca nova aparece nele; quando ela desce para ler, a rolagem desce pela altura das linhas que entraram em cima (`useFollowTop`, `countRowsAddedAbove`, pela posição da que era a primeira), e as linhas à vista não saem do lugar; uma troca que termina não mexe na rolagem. A ancoragem de rolagem do navegador fica desligada na área (`overflow-anchor: none`), para não descer a rolagem duas vezes. O botão "Ir para o topo" fica logo abaixo do cabeçalho da tabela. Conferido num Chrome de verdade, além dos testes no jsdom.

## Escopo da v1

A v1 do frevo é um **reverse proxy para desenvolvimento local com paridade de produção**. Tudo o que não serve a esse escopo fica em "Ideias futuras".

- Ao propor ou avaliar uma funcionalidade nova, verifique se ela serve ao escopo da v1. Se não servir, sugira registrá-la em "Ideias futuras" em vez de implementá-la.
- Não puxe itens de "Ideias futuras" antes de a v1 estar pronta, a menos que o autor peça.

### Público e princípios de produto

O público inclui desenvolvedores back-end júnior e pleno, não só sênior. Considere estes princípios ao projetar qualquer etapa:

1. **Zero configuração para começar:** `npx frevo-proxy --target localhost:3000` precisa funcionar sem ler documentação. Todo recurso novo tem um padrão sensato. O `frevo.config.ts` continua existindo como opção para desenvolvedores experientes configurarem rotas, backends, limites, timeouts e perfis de chaos; quando presente, ele sobrescreve os padrões. Todo recurso configurável deve funcionar nos dois caminhos: padrão sem configuração e personalizado pelo arquivo.
2. **Mensagens educativas:** cada erro exibido no dashboard tem uma explicação curta e um link para aprofundar. Os eventos de tráfego (Fase 3) devem carregar informação suficiente para gerar essas explicações, como qual salto falhou e se o erro veio do proxy ou do backend.
3. **Chaos com um cenário pronto:** `--chaos unstable-backend` mostra como o cliente reage a um backend lento e instável, sem exigir que a pessoa conheça os parâmetros (latência, jitter, probabilidade de cada falha).

## Próximas etapas (v1)

8. Fase 2, reverse proxy: encaminhamento, `X-Forwarded-For`/`-Proto`/`-Host` e reescrita de caminho, load balancing (round-robin, least-connections), health checks, rate limiting (token bucket), limites e timeouts configuráveis distinguindo erros do proxy (`502`, `503`, `504`) dos do backend, resposta em stream com SSE e proxy de WebSocket (feitos).
9. Fase 3, dashboard em tempo real: monorepo com o pacote do formato compartilhado, fluxo de eventos de tráfego em formato aberto (JSON Lines, com snapshot e SSE na 8081) `X-Request-Id`, eventos de backends e métricas, recusas da conexão como trocas e logs estruturados correlacionados, projeto do painel (React, Vite e FSD), a conexão dele com a API e a casca com a sidebar e as rotas, a identidade visual e a visão geral, com o resumo das métricas, os backends, o último erro com a mensagem educativa e as últimas trocas, e o tráfego ao vivo, seguindo o fim, com pausar, limpar, exportar e os filtros, e a tela de detalhe de uma troca, com a mensagem educativa de cada erro, a linha do tempo e os cabeçalhos nos dois saltos e a explicação dos bloqueios de CORS (feitos).
10. Fase 4, paridade com produção: chaos (latência, jitter, falhas do backend e o cenário `unstable-backend`, feitos), encerramento ordenado do frevo (feito) e `frevo.config.ts` opcional, com perfis, portas, limite do corpo, prazo de conexão, rotas e reescrita de caminho por rota, com o `Location` dos redirecionamentos e o `Path` dos cookies reescritos na resposta (feitos; na CLI fica só o `--strip-prefix`, e o caminho no `--target` é recusado).
11. Fase 5, entrega da v1:
    - benchmarks contra o Nginx (feitos, 11.3) e artigo técnico (escrito, falta publicar);
    - CLI no npm com zero configuração (`npx frevo-proxy --target localhost:3000`): publicado (1.2.0);
    - imagem Docker multiarquitetura (amd64 e arm64) no GitHub Container Registry, com `docker-compose.yml` de exemplo: publicada (1.2.0);
    - README bilíngue (inglês e português) com GIF de demonstração do dashboard, e o guia em `docs/` (feitos, 11.4);
    - `SECURITY.md` com canal privado para vulnerabilidades e `CONTRIBUTING.md` com o que é aceito e o ritmo de resposta (feitos, 11.4);
    - versionamento semântico e `CHANGELOG.md` (feito, 11.4); a partir da v1, mudanças incompatíveis na CLI ou no `frevo.config.ts` exigem versão major.
12. Idiomas (Etapa 12): o painel, o proxy e a documentação (feitos), publicados na 1.1.0.
13. Pool de conexões com o backend (Etapa 13): o pool, a repetição, o painel, a opção no arquivo e a validação (feitos), publicados na 1.2.0.
14. Tráfego ao vivo com as trocas novas no topo (feito).

Critério de pronto da v1: todas as fases concluídas, com testes, guia de uso e benchmarks publicados. Atingido na 1.0.1.

Mantenha esta seção, o Progresso, o mapa de arquitetura e o README sempre atualizados: cada conjunto de mudanças de código vem acompanhado de um commit `docs:` que reflete o novo estado. O que muda para quem usa o frevo vai nos três idiomas do README e do guia (`docs/`) e no `CHANGELOG.md`.

## Ideias futuras (fora do escopo da v1)

Registradas para reavaliação depois da v1; não fazem parte do roadmap.

- Chinês simplificado no painel, nas mensagens e na documentação: só com uma pessoa fluente para revisar. A IBM Plex não tem os caracteres, que saem na fonte do sistema, e não há espaço entre as frases.
- Imagem também no Docker Hub, além do GitHub Container Registry, que continuaria como o endereço principal: ajuda quem procura imagens por lá, mas exige guardar um token de acesso no GitHub (hoje nenhuma publicação tem segredo fixo), e o Docker Hub limita os downloads sem login. Reavaliar se alguém pedir ou se os downloads da imagem crescerem.
- HTTPS local com `node:tls`, CA própria e domínios `.test`; cache de respostas e gzip.
- No painel: o resumo de uma rota no último minuto no detalhe de uma troca (trocas, falhas por tipo e p95, com "Ver estas trocas no tráfego"), que pela decisão 7 exige métricas por rota no servidor e a definição de rota (método e caminho exato); e "Repetir requisição", que exige guardar o corpo (decisão 3) e é um caso da gravação e reprodução.
- Laboratório de segurança: análise passiva, testes ativos só contra alvos declarados pelo usuário, aplicação vulnerável de exemplo, receptor de CSP, forward auth e fuzzing de protocolo.
- Ferramentas de construção no proxy: mocks, gravação e reprodução, exportação HAR, shadow traffic, mascaramento de dados pessoais e túnel para webhooks.
- Ferramentas de construção no analisador: validação contra OpenAPI, inferência de tipos TypeScript/Zod, breaking changes, geração de testes, lint de HTTP e detecção de dados pessoais (LGPD).

## Decisão de arquitetura: proxy e analisador separados

- Critério: funcionalidade que precisa **alterar ou desviar** a requisição fica no proxy; funcionalidade que só **observa** o tráfego fica no analisador.
- Motivos: manter análises pesadas fora do caminho crítico (latência), dependências diferentes (OpenAPI, Zod, Playwright não entram no proxy), menor superfície de ataque no proxy, testabilidade isolada e reaproveitamento do analisador com HAR de outras fontes.
- A fronteira entre os dois é o fluxo de eventos de tráfego em formato aberto, criado na Fase 3 da v1 para o dashboard. Projete esse formato pensando em consumidores futuros.
- Separação no código (monorepo com pacotes de proxy, analisador e dashboard), integração na experiência do usuário (uma instalação, um dashboard). O monorepo foi antecipado para a Fase 3, porque o dashboard já precisa de um contrato compartilhado com o proxy (`@frevo/events`); o analisador, quando sair das ideias futuras, entra como mais um pacote que depende só do `events`.
- O mesmo critério vale para o laboratório de segurança: análise passiva vai para o analisador; testes ativos e filtros em trânsito ficam no proxy.

## Decisão de escopo: chaos

- Critério: entra o que o frevo faz melhor **por já estar no caminho da requisição e por mostrar no painel o que aconteceu**. O que outra ferramenta já faz bem, sem que o painel acrescente nada, fica de fora.
- Fica: latência e jitter, `500` intermitente, conexão derrubada e corpo cortado. O Toxiproxy e o WireMock também provocam esses problemas, mas aqui não há outra ferramenta para configurar, e a troca mostra onde falhou, por quê e que foi simulado.
- Fora, em definitivo (não são ideias futuras):
  - **banda limitada e cenários de rede ("3G"):** o DevTools e o Toxiproxy já fazem;
  - **perda de pacotes:** acima do TCP, o frevo não consegue descartar um pacote; o kernel retransmite, e a perda viraria só mais uma pausa, quase o mesmo que o jitter;
  - **backend fora do ar simulado:** parar o backend é mais simples e mais fiel, e o painel já mostra a queda e o 503;
  - **ligar e desligar pelo painel:** exigiria estado mutável, uma rota de escrita na 8081 e uma tela nova, só para evitar reiniciar o frevo.

## Decisão de escopo: simulação de deploy

O frevo não gerencia processos do backend: subir, reiniciar e encerrar instâncias fica de fora em definitivo (não é ideia futura), pelo mesmo critério do chaos.

- **O que o frevo faz melhor já existe:** com dois `--target`, reiniciar uma instância já exercita o rodízio, a repetição no próximo backend e a volta pela sonda, e o painel mostra a queda e cada falha. Medido com duas instâncias de 200 ms: reinício ordenado, nenhum erro em 161 requisições; reinício abrupto, 4 respostas 502 em 162.
- **O que faltaria é trabalho de outra ferramenta:** o Docker Compose e o PM2 já sobem e reiniciam processos. No frevo, exigiria comando de partida, portas, logs e limpeza de processos órfãos.
- **No Windows não funcionaria:** um processo não consegue enviar a outro um `SIGTERM` que ele possa tratar, e o caso ordenado, o que interessa, não daria para simular.
- Fica no lugar dela um guia em `docs/` (o ensaio de deploy com dois `--target`) e o encerramento ordenado do próprio frevo (10.2).

## Decisões do `frevo.config.ts`

1. **Carregamento pelo próprio Node**, que apaga os tipos, sem dependências: o Node mínimo é o 22.18. Sem `defineConfig`, porque com `npx` o pacote não está instalado no projeto e o import falharia; o `import type` é apagado e funciona.
2. **Os mesmos textos da linha de comando** (`"30s"`, `"10/s"`), pelos mesmos interpretadores e com as mesmas mensagens.
3. **Precedência:** linha de comando, perfil, opções gerais, padrões. Um `--target` substitui os backends do arquivo e, com a parte 2, todas as rotas dele.
4. **Escolha da rota (parte 2):** vence o prefixo mais longo, sem depender da ordem; sem rota para o caminho, 404 do frevo dizendo quais existem.
5. **Onde cada opção vale:** balanceamento e reescrita são por rota; limite de requisições, chaos e prazos são gerais. O `balance` e o `rewriteTo` de uma rota valem sobre o `balance` e o `stripPrefix` gerais, mesmo os da linha de comando, por serem mais específicos.
6. **O arquivo é código e roda na partida:** só é procurado na pasta atual ou no `--config`, e o log diz qual foi lido.

Fora da v1: limite da cabeça configurável (16 KiB já é o padrão do Node), sonda HTTP num caminho (a sonda TCP já tira e devolve o backend ao rodízio) e recarregar o arquivo ao salvar (exigiria trocar o estado com requisições em andamento).

## Decisões da entrega (Fase 5)

1. **Nome no npm: `frevo-proxy`**, porque `frevo` já é o pacote de outra pessoa (um gerador de código para front-end): `npx frevo` baixaria e rodaria o código dela. O comando instalado, o projeto e o painel continuam se chamando frevo.
2. **Um pacote publicado só:** o `@frevo/events` vai dentro do `frevo-proxy`, copiado no build, e não como dependência: um nome que não é nosso no npm poderia ser registrado por outra pessoa. Ele só sai à parte quando o analisador existir.
3. **Integração contínua** em Linux, macOS e Windows, com as actions oficiais e permissão só de leitura; só os workflows de publicação escrevem, e só nos registros de pacotes, com o `docker` da própria máquina, sem actions de terceiros.

Nada é publicado (npm, imagem) sem um pedido explícito do autor.

## Decisões dos idiomas (Etapa 12)

1. **Idiomas:** português do Brasil, inglês e espanhol.
2. **No painel:** o idioma do navegador, com um seletor ao lado da troca de tema. O seletor mostra o idioma atual: só o ícone não parecia uma escolha, e um modal, para três idiomas, seria um clique a mais. Ele não muda o terminal nem as respostas de erro (`--lang`), porque a API do painel só lê.
3. **No terminal e nas respostas de erro:** o idioma do sistema, com `--lang` (ou `lang` no arquivo) para escolher outro. Nunca o `Accept-Language` do cliente: a resposta e o log do mesmo erro sairiam em idiomas diferentes.
4. **Qualquer outro idioma recebe o inglês**, inclusive um contêiner sem idioma configurado.
5. **Não se traduz** o que outra ferramenta lê: cabeçalhos, códigos de erro (`connection_refused`), campos do log em JSON e nomes das opções.
6. **Sem biblioteca**, nem no painel: dicionários tipados, em que uma tradução que falta não compila.
7. **Documentação nos três idiomas:** o README, o guia, a comparação com o proxy do Vite, o `CONTRIBUTING.md` e o `SECURITY.md`. A página do npm mostra um README só, o `README.md` em inglês, com os links para os outros no topo. O `CHANGELOG.md` continua só em inglês, e o artigo, em português.

O chinês simplificado chegou a ser traduzido e saiu antes da 1.1.0, porque ninguém do projeto consegue revisá-lo: no painel, uma explicação errada manda a pessoa procurar no lugar errado (ver "Ideias futuras").

## Decisões do pool de conexões (Etapa 13)

1. **Um pool só, por endereço de backend**, para todas as rotas, como a saúde e as requisições em andamento.
2. **Ligado por padrão**, com `reuseConnections: false` só no `frevo.config.ts`, para um backend que se dê mal com ele.
3. **Só volta ao pool a conexão limpa:** requisição enviada inteira, resposta lida até o fim, sem bytes sobrando e sem o backend pedir para fechar.
4. **Uma parada vive 4 s**, ou 1 s a menos que o `Keep-Alive: timeout` do backend: o Node fecha as dele em 5 s, e quem desiste primeiro deve ser o frevo.
5. **Até 64 paradas por backend**, sem limite para as em uso (nenhuma requisição espera numa fila); a usada por último sai primeiro.
6. **`POST` e `PATCH` sempre por uma conexão nova**, que depois vai para o pool. Uma conexão parada pode estar sendo fechada pelo backend no instante em que a requisição sai por ela, e não há como saber se ele a processou: repetir poderia gravar duas vezes, e não repetir daria um 502 aleatório. O custo aceito é que uma carga só de `POST` ainda abre uma conexão por requisição. Alternativa, se um dia incomodar: aceitar no `POST` as paradas há menos de 1 s, com um 502 raro quando o backend reinicia.
7. **Os métodos idempotentes são repetidos uma vez** (RFC 9110 §9.2.2), por uma conexão nova com o mesmo backend, se a reaproveitada cair antes do primeiro byte da resposta. Um timeout nunca é repetido.
8. **Uma parada que fecha não muda a saúde do backend**; um backend que cai ou volta perde as paradas dele.
9. **WebSocket fora do pool.**
10. **O painel diz quando a conexão foi reaproveitada.**

Fora do escopo: limite de conexões simultâneas com fila, reaproveitamento nas sondas, prazos configuráveis e HTTP/2.

## Decisões do dashboard (Fase 3)

Confirmadas antes do design das telas; a especificação completa está no PDF de referência do autor (fora do repositório).

1. **Porta própria:** o dashboard roda em `localhost:8081` por padrão (o `--dashboard-host` o abre, para o contêiner), separado do proxy (um prefixo na 8080 tomaria rotas da aplicação e misturaria o tráfego do painel ao observado).
2. **Snapshot + SSE:** `GET /api/snapshot` ao abrir (configuração, backends, métricas, as últimas trocas, num buffer circular, e a última falha) e `GET /api/events` em SSE depois, com os eventos `exchange` (`started` e `finished`), `backend` (transições), `failure` (a troca que falhou por último, a cada falha nova) e `metrics` (a cada 1 s), e reconexão pelo `Last-Event-ID`. A API só lê: o chaos é escolhido na linha de comando.
3. **Sem corpos na v1:** só os tamanhos da requisição e da resposta.
4. **Cabeçalhos sensíveis mascarados** por padrão (`Authorization`, `Cookie`, `Set-Cookie`), com a opção de revelar.
5. **Telas:** visão geral, tráfego ao vivo, detalhe de uma troca e os estados especiais; o chaos não tem tela própria, e aparece nas trocas em que agiu.
6. **Bibliotecas só no painel:** o `packages/dashboard` pode usar bibliotecas; o `proxy` e o `events` continuam sem dependências de runtime, porque o "do zero" do frevo está no protocolo, e não na interface. As do painel vão empacotadas no `dashboard-ui/` e nunca viram dependência do pacote `frevo-proxy` publicado. Cada uma precisa:
   - entrar por usabilidade ou acessibilidade, e não por conveniência (por isso nada de `clsx` nem `tailwind-merge`);
   - funcionar com a CSP da 8081 (`default-src 'self'`): nada de CSS-in-JS em tempo de execução nem de fontes ou ícones de CDN;
   - não repetir o `TrafficConnection` (nada de React Query nem Zustand), já que os dados chegam prontos do servidor;
   - ter licença permissiva (MIT, ISC) e manutenção ativa, de preferência sem visual próprio (*headless*).

   Ficam de fora os kits completos (MUI, Ant Design) e, enquanto as telas não tiverem gráficos, as bibliotecas de gráfico. O painel mostra cabeçalhos reais, inclusive `Authorization`: cada dependência é código de terceiros nessa página, então poucas e conhecidas.

7. **Dados prontos do servidor:** séries e agregados do painel (a janela de 60 s, a última falha) vêm prontos no snapshot e no stream; o painel não guarda histórico nem calcula agregados, só espelha o último estado recebido e formata a exibição (como o tempo relativo a partir de `since`). Assim, um painel recarregado mostra a mesma coisa na hora, e nada se perde quando a troca sai das últimas 500.

O erro de um evento é um código estável (`type`, `origin`, `hop`, `status`); o texto e o link de cada erro ficam num catálogo no dashboard.

## Identidade visual (design system)

A fonte da verdade é o design system do frevo: https://claude.ai/artifact/VHBtknsdKBUdLwPCYSzHsX (tokens em `project/tokens.json` e regras em `project/README.md`). Esta seção é uma cópia de consulta; se os dois divergirem, vale o design system, e esta seção deve ser atualizada junto.

Use estes valores quando o autor pedir para aplicar a identidade (no dashboard, no README, na documentação ou em peças de divulgação). O tema de `packages/dashboard/src/app/styles/index.css` segue esta paleta desde a 3.4: os componentes usam os nomes dos tokens (`bg-surface`, `text-ink-muted`, `text-heading-1`), e um selo de status nunca usa a cor do acento (no escuro, `accent` e `warning` ficam a ΔE 11; no claro, `accent-ink` e `info` a ΔE 16). Mudar um valor é decisão do autor, no design system primeiro.

### Princípios

- **A marca não compete com o status.** Na interface, cor significa estado: `accent` (amarelo) é o único acento, e `success`, `info`, `warning` e `danger` ficam para os códigos HTTP.
- **Vermelho nunca é marca.** Na interface, vermelho é sempre `danger` (falha do proxy ou do backend).
- **Status nunca só por cor:** todo selo mostra o código (`502`, `504`) ou um ícone ao lado. `success` é teal, fora do eixo vermelho–verde.
- **Identidade fora da interface:** as cores `sombrinha-*` e `olinda-*` aparecem só no logo, na capa do README, em slides e nas redes sociais, nunca nas telas do dashboard.
- **No tema claro, o amarelo é só preenchimento**, com texto em `on-accent`; nunca como cor de texto (1.65:1 sobre o fundo).

### Cores da interface

Dois temas: **Terminal noturno** (`dark`, o padrão) e **Ladeiras de Olinda** (`light`). Todo texto atinge 4.5:1 nas superfícies indicadas, nos dois temas.

| Token | Escuro | Claro | Uso |
|---|---|---|---|
| `bg` | `#0E1116` | `#FAF6EE` | Fundo da página |
| `surface` | `#161B22` | `#FFFFFF` | Painéis, linhas de requisição, cartões |
| `surface-raised` | `#1C2129` | `#F3EDE2` | Linha selecionada, hover, cabeçalho de tabela |
| `border` | `#2A313B` | `#E6DDCB` | Divisórias decorativas (não usar em controles) |
| `border-strong` | `#636D78` | `#8C8276` | Bordas de campos e controles (3:1) |
| `ink` | `#E6EDF3` | `#2A2522` | Texto principal |
| `ink-muted` | `#9AA4AF` | `#6B625B` | Texto secundário, tempos, rótulos |
| `accent` | `#FFB400` | `#FFB400` | Preenchimento do único acento |
| `on-accent` | `#1A1300` | `#1A1300` | Texto e ícones sobre `accent` |
| `accent-ink` | `#FFB400` | `#1F5AA6` | Links, método HTTP, texto em destaque |
| `focus` | `#FFB400` | `#1F5AA6` | Anel de foco sólido de 2px |
| `success` / `success-bg` | `#2DD4BF` / `#0F2E2A` | `#0F766E` / `#E3F3F1` | Status 2xx, backend saudável |
| `info` | `#58A6FF` | `#075BC2` | Status 3xx, mensagens educativas neutras |
| `warning` / `warning-bg` | `#E3A008` / `#33270A` | `#8A5A00` / `#F6ECD6` | Status 4xx, timeout perto do limite, chaos ativo |
| `danger` / `danger-bg` | `#F85149` / `#3A1518` | `#C4262E` / `#F8E3E3` | Status 5xx, backend fora do ar, falha do proxy |

### Cores de identidade (fora da interface)

`sombrinha-amarelo` `#FFC93C`, `sombrinha-azul` `#2E6BFF`, `sombrinha-vermelho` `#E5484D` (só detalhes pequenos), `sombrinha-verde` `#2BB673`, `olinda-terracota` `#C8553D`, `olinda-ocre` `#E0A43A`.

### Tipografia

- `sans`: **IBM Plex Sans** para a interface; `mono`: **IBM Plex Mono** para tudo que é protocolo (método, caminho, cabeçalhos, corpo, tempos, IDs).
- Por causa da CSP da 8081 (`default-src 'self'`), as fontes do dashboard são servidas pelo próprio pacote (por exemplo, `@fontsource/ibm-plex-sans` e `@fontsource/ibm-plex-mono` empacotados no build), nunca pelo Google Fonts.

| Estilo | Família | Tamanho / altura | Peso | Uso |
|---|---|---|---|---|
| `display` | sans | 40 / 44 px | 600 | Nome do frevo, um número-chave por painel |
| `heading-1` | sans | 24 / 32 px | 600 | Título de página |
| `heading-2` | sans | 18 / 26 px | 600 | Título de painel e de seção |
| `body` | sans | 15 / 22 px | 400 | Texto corrido, mensagens educativas |
| `body-sm` | sans | 13 / 20 px | 400 | Texto de apoio |
| `label` | sans | 12 / 16 px | 500 | Rótulos, cabeçalhos de tabela, selos |
| `code` | mono | 13 / 20 px | 400 | Requisições: método, caminho, cabeçalhos |
| `code-sm` | mono | 12 / 18 px | 400 | Tempos, `X-Request-Id`, bytes (alinhados à direita) |

### Espaçamento e forma

- Espaço: `space-1` 4px, `space-2` 8px, `space-3` 12px, `space-4` 16px, `space-6` 24px, `space-8` 32px, `space-12` 48px.
- Raios: `radius-sm` 4px (selos, código), `radius-md` 6px (botões, campos), `radius-lg` 10px (painéis, cartões), `radius-pill` 999px (chips de chaos).
- Linhas de requisição: padding `space-3` na vertical e `space-4` na horizontal; painéis em `surface` com `radius-lg` e padding `space-4`, separados por `space-6`.
- Sem sombras na interface: a separação vem de `surface`, `surface-raised` e `border`.

### Tom das mensagens

Português do Brasil, frases curtas, voz ativa. Erros dizem o que aconteceu, de onde veio (proxy ou backend) e o que fazer, nessa ordem, com um link "Entenda este erro". Rótulos e botões em caixa de frase, sem ponto final e sem emoji.

## Arquitetura

### Pacotes

```
frevo/
├── .github/workflows/   ci.yml: a verificação de tipos e todos os testes, inclusive os da imagem, em cada push na main e em cada PR; release-image.yml e release-npm.yml: a publicação da imagem e do pacote, só com uma tag de versão; published.yml: os testes do que foi publicado, iniciados à mão
├── Dockerfile           a imagem do frevo: o pacote do npm extraído sobre o node:26-alpine
├── benchmarks/          o frevo contra o Nginx, em contêineres (npm run benchmark): run.ts (as rodadas), targets.ts (quem é medido e em quais CPUs), load.ts (as cargas e a leitura do oha), report.ts (a mediana e a tabela), node-proxy.cjs (o proxy mínimo), no-reuse.config.ts (o frevo sem o pool), nginx/ (as configurações) e README.md (os resultados e o método)
├── README.md, README.pt-BR.md, README.es.md   a apresentação, em inglês (a que vai no npm, com links absolutos), português e espanhol
├── CONTRIBUTING.md, SECURITY.md, CHANGELOG.md   como contribuir, como relatar uma vulnerabilidade e o que mudou em cada versão
├── docs/                o guia de uso (guide.md, guia.md, guia.es.md), a comparação com o proxy do Vite (vite-proxy.md, proxy-do-vite.md, proxy-de-vite.md), o teste que compara os idiomas e confere os links (documentation.test.ts, com a leitura em markdown.ts), o artigo técnico (artigo.md) e os GIFs do painel (images/): o dashboard-languages.gif, dos READMEs, e o dashboard.gif, que a página da 1.0.1 no npm e o artigo mostram direto da main
├── examples/            docker-compose.yml: o frevo na frente de duas instâncias de uma API
├── package.json         raiz privada: workspaces e scripts que delegam aos pacotes
├── tsconfig.base.json   regras de compilação comuns a todos os pacotes
├── vitest.config.ts     roda os testes de todos os pacotes (projects)
└── packages/
    ├── events/          @frevo/events: o formato aberto dos eventos de tráfego, e os idiomas que o painel e o proxy falam, sem Node e sem DOM
    │   └── src/
    │       ├── index.ts        a entrada pública: só o que o pacote expõe
    │       ├── locale.ts       os idiomas do painel e do proxy: LOCALE, Localized<T> (um valor por idioma), chooseLocale e createPerLocale
    │       ├── exchange.ts     o evento de uma troca (ExchangeEvent): fases, tipos, origem, salto da falha, enquadramento, desfecho e túnel; o que o chaos provocou (InjectedChaos); o cliente com a porta, a resposta como foi ao cliente e a cabeça do backend como chegou, e os tempos de cada passo; numa recusa da conexão, o que chegou da requisição no lugar dela (ReceivedRequest); a troca com uma falha (FailedExchange)
    │       ├── dashboard-api.ts  a API que o servidor do dashboard atende e o painel chama: caminhos (todos sob DASHBOARD_API_SEGMENT), snapshot (com a última falha), nomes dos eventos do stream, o ?since e quantas trocas são guardadas (RETAINED_EXCHANGES)
    │       ├── backend-status.ts  um backend como o painel o mostra (BackendStatus): estado, desde quando, motivo da queda, requisições em andamento e as rotas que atende
    │       ├── metrics.ts      as métricas de cada segundo (MetricsSample): taxa, latência, erros por origem e o que está aberto
    │       ├── configuration.ts  a configuração ativa (DashboardConfiguration): modo, limites de tamanho, os métodos aceitos e, no proxy, backends, rotas (com a estratégia e a reescrita de cada uma), prefixo, limite, prazos e chaos
    │       └── proxy-error.ts  tipos de erro do proxy (RFC 9209 §2.3), inclusive o http_request_error das recusas da conexão, escritos no Proxy-Status e usados pelo painel
    ├── proxy/           frevo-proxy: o servidor e o reverse proxy, o pacote publicado no npm, com o comando frevo (mapa abaixo)
    └── dashboard/       @frevo/dashboard: o painel em React, privado, com DOM e sem Node (mapa abaixo)
```

- **Dependências entre pacotes:** `proxy → events` e `dashboard → events`; o analisador, quando vier, também só depende do `events`. O `events` não depende de nenhum, e o proxy nunca importa o dashboard: ele só serve a pasta do build.
- **Fronteiras:** imports entre pacotes sempre pelo nome (`@frevo/events`), nunca por caminho relativo; cada pacote expõe só a sua entrada pública (`exports`); cada `tsconfig` declara o ambiente do pacote (`events` sem Node nem DOM, `proxy` com Node, o dashboard com DOM).
- **Dependências de runtime:** nenhuma no `events` e no `proxy`; o painel tem as suas, pelos critérios da decisão 6 do dashboard.
- **Fonte × build:** nos testes, na verificação de tipos e no `npm run dev`, os pacotes se leem pela fonte (*condition* `@frevo/source`, no `exports`, no `tsconfig.json` e no `vitest.config.ts`); no build e em produção, pelo `dist/` de cada um (o do `events` copiado para dentro do `dist/` do proxy).
- Um pacote novo precisa de justificativa, como uma pasta nova.

### Pacote do proxy (`packages/proxy`)

Os caminhos abaixo, e as menções a `src/` e `test/` no resto deste arquivo, são relativos a `packages/proxy`.

```
src/
├── shared/              utilitários genéricos, sem conhecimento de HTTP nem da aplicação
│   ├── result.ts        tipo Result (sucesso ou falha), os construtores succeed/fail e a junção de vários (combineResults, combineNamedResults)
│   ├── clock.ts         Clock: milissegundos de um relógio monotônico (MONOTONIC_CLOCK), injetado para os testes controlarem; WallClock, o horário para exibir
│   ├── optional-field.ts  optionalField: um campo opcional só entra no objeto quando tem valor (exactOptionalPropertyTypes)
│   ├── random.ts        Random: um número em [0, 1), injetado para os testes não dependerem do acaso
│   ├── wait.ts          Wait: uma pausa em milissegundos, injetada para os testes não esperarem de verdade
│   ├── ip-address.ts    endereço IP escrito por uma pessoa, sem aceitar nomes
│   ├── language.ts      idioma escrito por uma pessoa (--lang) → Locale, e o idioma do sistema (detectSystemLocale)
│   ├── localized-text.ts  LocalizedText: uma mensagem em todos os idiomas, escolhida só na saída; LocalizedError, o erro lançado com uma
│   ├── messages.ts      as mensagens da pasta em cada idioma; chaos/, config/, dashboard/, http/, proxy/ e traffic/ têm o seu
│   ├── flag.ts          valor lógico escrito por uma pessoa ("true" ou "false") → boolean
│   ├── port.ts          porta escrita por uma pessoa → número de 1 a 65535
│   ├── byte-size.ts     tamanho escrito por uma pessoa ("512kb", "10mb") → bytes, em potências de 1024
│   ├── duration.ts      duração escrita por uma pessoa ("500ms", "30s", "5m") → milissegundos, dentro do limite de um timer do Node
│   ├── non-empty-array.ts  NonEmptyArray: lista com pelo menos um item garantida pelo tipo, e o isNonEmpty que a prova
│   ├── log-entry.ts     uma linha de log: os níveis (e o --log-level lido como texto), os campos (traduzidos por translateFields), as saídas e o formato (LogFormat)
│   ├── log-formats.ts   os formatos: texto para o terminal (com o requestId como req=) e JSON Lines para ferramentas, escolhidos pelo nome (--log-format)
│   └── logger.ts        Logger: o que os módulos chamam, criado na partida com o formato, o nível e o idioma; withFields (campos fixos em toda linha) e describeError
├── http/                protocolo HTTP/1.1, reaproveitável pelo servidor e pelo proxy
│   ├── constants.ts     constantes do protocolo (CRLF, codificação da cabeça, versões, nomes de cabeçalho, inclusive o X-Request-Id, os do SSE e a CSP, opções de Connection, inclusive upgrade, a diretiva no-cache, os métodos e os aceitos, SUPPORTED_METHODS)
│   ├── limits.ts        limites de tamanho da cabeça e do corpo da requisição
│   ├── parse-result.ts  vocabulário do parse incremental: completo, incompleto ou inválido (ProtocolError)
│   ├── received-text.ts texto da cabeça lido em latin1 → UTF-8, para citá-lo legível nas mensagens de erro
│   ├── request.ts       RequestReader: lê uma requisição conforme ela chega, sem recomeçar a cada pacote: cabeça e corpo → completa, incompleta ou inválida; e se o cliente espera um 100 para enviar o corpo
│   ├── expectation.ts   se a cabeça pede um 100 (Continue) antes do corpo (Expect, RFC 9110 §10.1.1)
│   ├── message-head.ts  moldura da cabeça comum a requisição e resposta: linha vazia, limite de 16 KiB, recusa de CR, LF e NUL soltos e parser da primeira linha
│   ├── fields.ts        sintaxe de campos comum a requisição e resposta: token, linhas de cabeçalho, campos combinados ou agrupados por linha
│   ├── message-body.ts  leitores de corpo compartilhados: tamanho fixo, Content-Length e lista de Transfer-Encoding; decodificadores aos poucos (BodyDecoder) de tamanho fixo e até o fechamento
│   ├── request-head.ts  cabeça da requisição: request line, alvo e regras do Host
│   ├── request-body.ts  escolhe o leitor do corpo: Content-Length ou chunked (recusa os dois juntos), limite de 1 MiB
│   ├── chunked.ts       formato chunked: decodifica aos poucos (ChunkedDecoder; createChunkedReader, para o corpo inteiro da requisição), com ou sem limite, e codifica os chunks da resposta
│   ├── incoming-response.ts  resposta recebida do backend: status line, cabeçalhos, o decodificador do corpo pelas regras da RFC 9112 §6.3 e o tamanho anunciado
│   ├── target.ts        alvo da requisição → caminho como chegou + query; decodePathSegments, os segmentos decodificados, para quem interpreta o caminho
│   ├── request-stream.ts  buffer por conexão: acumula bytes num bloco que dobra de tamanho, extrai requisições completas e entrega os bytes pendentes numa troca de protocolo ou numa recusa
│   ├── request-deadline.ts  RequestDeadline: o prazo para a requisição chegar inteira (slowloris), iniciado no primeiro byte e nunca renovado, e quanto ela já esperou
│   ├── upgrade.ts       pedido de troca para WebSocket (RFC 9110 §7.8): Connection com upgrade e o protocolo entre os do Upgrade
│   ├── keep-alive.ts    regra de persistência (a conexão continua depois desta requisição?) e leitura das opções do Connection
│   ├── hop-by-hop.ts    separa os campos de ponta a ponta dos que só valem para uma conexão (RFC 9110 §7.6.1)
│   ├── outgoing-request.ts  requisição que o frevo envia como cliente: os campos como saem, com o Content-Length calculado pelo corpo (listRequestFields), e a serialização
│   ├── status.ts        códigos de status (inclusive o 101, o 403 do dashboard e os do proxy: 429, 502, 503, 504), reason phrases (vazia para um status desconhecido) e status sem corpo (204, 304)
│   ├── handler.ts       RequestHandler: quem atende a requisição já lida (rotas da aplicação ou proxy), com o que só a conexão sabe (ConnectionInfo: o endereço, a porta e quanto a requisição levou para chegar; e como enviar uma resposta provisória, 1xx), e responde com HTTP ou com a troca de protocolo; scopeLoggerTo, o logger com o X-Request-Id da requisição
│   ├── refusal.ts       RefusalHandler: quem responde às recusas da conexão (Refusal: o erro, os bytes recebidos, o endereço e a espera), injetado por quem cria a conexão; respondToRefusalsIn, o padrão, no idioma escolhido
│   ├── server-sent-events.ts  formato text/event-stream (WHATWG HTML §9.2): um evento com id, nome e dados em várias linhas
│   ├── routing.ts       roteamento genérico (Router, que ignora a conexão e entrega à rota os segmentos decodificados, RoutedRequest): padrões com parâmetros e curinga, 404, 405 com Allow, HEAD via GET
│   ├── response.ts      modelo da resposta (status livre, campos com vários valores, corpo em memória ou em stream, com discard), a troca de protocolo (ProtocolSwitch, com takeOver), o relato do handler para o registro do tráfego (ResponseReport), a resposta a uma falha inesperada (buildInternalErrorResponse) e as duas cabeças: os campos na ordem em que saem (listHeadFields, listSwitchHeadFields) e a serialização
│   ├── response-framing.ts  enquadramento da resposta: sem corpo (204, 304), Content-Length, chunked ou fechamento da conexão, escolhido num lugar só
│   └── response-writer.ts  as opções de escrita de uma requisição (chooseWriteOptions; CLOSE_AFTER_RESPONSE nas recusas) e a cabeça planejada (planHead: enquadramento e persistência), que o registro do tráfego descreve sem escrever; ResponseWriter, um por conexão: escreve cabeça e corpo no socket respeitando o backpressure (write/drain) e libera o corpo em qualquer desfecho, inclusive quando o cliente fecha a conexão (ClientClosedError); na troca de protocolo, escreve o 101
├── static/              servir arquivos do disco: caminho seguro, MIME types e envio em pedaços
│   ├── mime-types.ts    extensão → Content-Type
│   └── static-files.ts  handler de arquivos estáticos com proteção contra path traversal; findFileInside acha um arquivo pelos segmentos, ausente quando ele ou a pasta não existem
├── chaos/               problemas provocados de propósito (--chaos), por fora do proxy, que não sabe que ele existe
│   ├── chaos-settings.ts  ChaosSettings: o que provocar, os cenários prontos e o --chaos lido como texto
│   ├── percentage.ts    uma porcentagem escrita por uma pessoa ("10%") → número
│   ├── apply-chaos.ts   applyChaos: espera a latência sorteada antes do handler, sorteia a falha depois dele e marca a resposta (X-Frevo-Chaos e o relato)
│   ├── fault-injection.ts  as falhas sobre a resposta verdadeira do backend: o sorteio, quais respostas podem sofrê-las, o 500 e o 502 simulados
│   └── cut-body.ts      cutBody: o mesmo corpo, que falha no meio
├── config/              as opções do frevo, venham da linha de comando ou do frevo.config.ts
│   ├── frevo-config.ts  FrevoConfig: o formato do arquivo, e a entrada pública do pacote (só tipos)
│   ├── options.ts       como interpretar cada opção (VALUE_PARSERS) e as opções de uma fonte, escritas (OptionTexts) e interpretadas (ParsedOptions)
│   ├── option-flags.ts  o nome de cada opção na linha de comando, para lê-la e para as mensagens
│   ├── max-body.ts      o maxBody, com o teto de 50 MB
│   ├── config-file.ts   acha o arquivo e o importa pelo Node, com as dicas para CommonJS e Node antigo
│   ├── content-shapes.ts  os campos de um objeto do arquivo, conferidos em execução: o nome conhecido e o tipo do valor
│   ├── route-options.ts  as rotas do arquivo (e o targets, que vira a rota "/"): lidas, interpretadas e sem prefixo repetido
│   ├── config-reader.ts o conteúdo importado → opções gerais e perfis, conferidos em execução; a escolha do perfil
│   └── resolve-settings.ts  junta as fontes pela força, aplica os padrões e as regras do conjunto → FrevoSettings
├── proxy/               reverse proxy: decisões de encaminhamento e conexão com o backend, sobre o protocolo de http/
│   ├── backend-address.ts  endereço do --target ("3000", "localhost:3000" ou "http://...") → host e porta; BackendList, a lista não vazia de backends
│   ├── forwarded-request.ts  requisição do cliente reescrita para o backend: sem campos de salto, Expect nem X-Forwarded-* do cliente; Connection: close (ou o pedido de WebSocket refeito), Host
│   ├── forwarding-fields.ts  X-Forwarded-For (acrescido), -Proto e -Host (substituídos): o que a conexão própria do proxy esconde do backend
│   ├── path-prefix.ts   um prefixo de caminho: escrito por uma pessoa, e casado com o alvo só em limite de segmento
│   ├── route.ts         ProxyRoute: um grupo de backends e o prefixo que ele atende; a ordem de escolha, e os backends sem repetição
│   ├── routed-proxy.ts  createRoutedProxy: um proxy por rota, a reescrita de ida e volta, a escolha pelo prefixo mais longo e o 404 de um caminho sem rota
│   ├── path-mapping.ts  PathMapping: a troca de um começo de caminho por outro, e a inversa
│   ├── path-rewrite.ts  reescrita do caminho escolhida na partida: manter (padrão), remover um prefixo, com X-Forwarded-Prefix, ou trocá-lo por outro; a função carrega o prefixo removido
│   ├── response-paths.ts  restoreResponsePaths: desfaz a troca na resposta, no Location e no Path dos cookies
│   ├── backend-health.ts  BackendHealth: quais backends estão de pé, pelo endereço, e os de uma rota (BackendPool, o que o balanceador consulta), o motivo dos que estão fora (frase e tipo de erro), desde quando, as transições no log (HealthEnvironment: relógio e logger) e para quem as observa, e a explicação do 503
│   ├── health-probe.ts  HealthProbes: sonda TCP de cada backend na partida e a cada 2 s, marcando-o de pé ou fora com a falha que encontrou
│   ├── token-bucket.ts  TokenBucket: fichas gastas por requisição e repostas a uma taxa fixa, com relógio monotônico injetado (Clock)
│   ├── rate-limiter.ts  limite de requisições escolhido na partida (RateLimiting, UNLIMITED): um balde por cliente, 429 com Retry-After, o relato da recusa e a explicação no log com o requestId (o logger chega com o handler), e o --rate-limit lido como texto; a função carrega o limite
│   ├── load-balancer.ts  LoadBalancer de uma rota, escolhido na partida: empresta um backend de pé por requisição (round-robin ou least-connections)
│   ├── in-flight-requests.ts  InFlightRequests: os empréstimos em andamento de cada backend, contados juntos para todas as rotas, e a devolução contada uma vez só
│   ├── backend-board.ts  BackendBoard: os backends no formato do evento, com o estado da saúde, as requisições em andamento e as rotas de cada um, e as transições
│   ├── proxy-status.ts  Proxy-Status (RFC 9209): o erro de uma resposta gerada (GatewayError, com o tipo do @frevo/events), a serialização da resposta gerada ou repassada e a marca nas recusas da conexão (markRefusalsAsProxy)
│   ├── backend-failure.ts  falhas com o backend: a frase educativa, o status (502 ou 504) e o tipo de erro da RFC 9209; e a falha do próprio frevo, sem portas ou arquivos do sistema (500), que não é atribuída ao backend (blamesBackend)
│   ├── backend-body.ts  BackendBodyStream: o corpo da resposta do backend como stream, lido do socket só enquanto o cliente consome
│   ├── backend-connection.ts  a conexão TCP com um backend, para uma requisição ou uma sonda, com as consultas simultâneas ao mesmo nome juntadas numa só (shareLookups)
│   ├── persistent-connection.ts  PersistentConnection: uma conexão com um backend, que atende uma requisição por vez e pode atender várias; entrega os eventos do socket a quem a está usando
│   ├── connection-pool.ts  ConnectionPool: as conexões paradas de cada backend, até o prazo, o backend fechá-las ou ele cair
│   ├── connection-choice.ts  exchangeWithBackend: por uma conexão parada, se a requisição puder ser repetida, ou por uma nova; e a repetição quando a parada já não servia
│   ├── backend-exchange.ts  uma requisição e a resposta dela por uma conexão com o backend, com prazos de conexão e de resposta até a cabeça (BackendTimeouts): envia, lê a cabeça, entrega o corpo em stream ou, num 101 pedido, a conexão pausada, e traduz falhas em 502 ou 504 com o tipo de erro, dizendo se a conexão chegou a abrir; nos dois desfechos, quanto a conexão levou para abrir e a requisição para sair (AttemptProgress)
│   ├── tunnel.ts        túnel depois do 101: copia os bytes entre o cliente e o backend nos dois sentidos, com backpressure, e derruba um lado quando o outro falha ou é cortado
│   ├── forwarding-report.ts  o relato do proxy para o registro do tráfego: cada tentativa com os tempos, os da última, a última requisição enviada (com os campos como saíram), e quem respondeu (com a cabeça como chegou) ou o erro do gateway
│   └── proxy-handler.ts  RequestHandler do proxy (ProxySettings): pega um backend do balanceador, encaminha com o caminho reescrito (no próximo de pé, se a conexão nem abrir), repassa a resposta de ponta a ponta com o Proxy-Status e o corpo em stream, ou o 101 com o túnel (devolvendo o backend quando a troca termina), e loga os erros do gateway (502, 503, 504) com o requestId
├── traffic/             registro do tráfego de qualquer handler (rotas da aplicação ou proxy): o evento de cada troca e o X-Request-Id
│   ├── traffic-settings.ts  TrafficSettings: quem recebe os eventos (TrafficRecorder, ou vários com recordToAll) e o logger (TrafficOutput; recordSafely nunca falha e loga a falha do receptor), a sequência de ids das trocas (createExchangeIds), a origem padrão e os relógios
│   ├── traffic-recording.ts  recordTraffic: o decorador que dá o X-Request-Id, responde 500 à falha do handler (com o id e o erro no log) e entrega a resposta ao ExchangeTrace
│   ├── access-log.ts    AccessLog: uma linha de log por troca terminada, com o requestId, o status, o erro, a duração, os bytes e o backend
│   ├── refusal-recording.ts  recordRefusals: o decorador da resposta às recusas da conexão, com um X-Request-Id novo e a troca registrada com o que chegou da requisição
│   ├── exchange-trace.ts  ExchangeTrace: uma troca, do fim da leitura da requisição ao fim da resposta; monta os eventos e nunca deixa o registro falhar a requisição
│   ├── request-id.ts    X-Request-Id: o do cliente, se aceitável, ou um UUID; acrescentado à requisição e à resposta
│   ├── recorded-message.ts  requisição e resposta como entram no evento: o cliente com a porta, campos em pares (os da resposta como vão ao cliente, e as linhas como chegaram do backend), enquadramento, se há corpo a enviar (sendsBody) e o tipo da troca
│   ├── response-meter.ts  escolhe o medidor: túnel, corpo, ou nenhum quando não há corpo a enviar (HEAD, 204, 304)
│   ├── body-meter.ts    BodyMeter: conta os bytes do corpo enquanto passam e percebe se terminou inteiro, interrompido ou abandonado
│   └── tunnel-meter.ts  TunnelMeter: bytes de cada sentido de um túnel, pelos contadores do socket, e quem o fechou
├── dashboard/           o servidor do dashboard, na porta 8081: entrega o painel compilado e, a ele, o tráfego registrado
│   ├── traffic-hub.ts   TrafficHub: as últimas 500 trocas, a transição mais nova de cada backend e a última falha (guardada mesmo depois que a troca dela sai das 500), a posição de cada evento no stream, as métricas sem posição e quem assina
│   ├── traffic-metrics.ts  TrafficMetrics: o último minuto em baldes de 1 s (taxa, p50 e p95 até o primeiro byte, erros por origem) e os streams e túneis abertos
│   ├── dashboard-sources.ts  DashboardSources: tudo o que o painel lê, escolhido na partida (hub, métricas, backends, conexões, configuração); a amostra de métricas e o snapshot
│   ├── event-stream.ts  EventSubscription: o corpo sem fim do /api/events, com o reenvio do que o painel perdeu e a desconexão de quem ficou para trás
│   ├── dashboard-routes.ts  as rotas da API: snapshot em JSON, eventos em SSE (Last-Event-ID ou since) e exportação em JSON Lines; depois delas, as do painel
│   ├── dashboard-ui.ts  o painel compilado (DASHBOARD_UI_DIRECTORY): a página na raiz e no endereço de cada tela (fallback de SPA), os assets, a CSP e o no-cache, e o 503 que explica como compilá-lo
│   └── dashboard-server.ts  o handler só para Host local (403 contra DNS rebinding) e a partida em 127.0.0.1:8081, que não derruba o proxy se a porta estiver ocupada, anuncia o painel (ou só a API, sem o build) e, com a porta aberta, alimenta o stream com os backends e as métricas
├── router.ts            tabela de rotas da aplicação e seus handlers
├── configuration.ts     as configurações resolvidas, descritas para o painel (DashboardConfiguration), com os limites e os métodos aceitos
├── cli.ts               argumentos da linha de comando (--target repetível, --strip-prefix, --balance, --rate-limit, --timeout, --chaos, e --port, --dashboard-port, --dashboard-host, --log-format, --log-level e --lang nos dois modos) → opções interpretadas e a escolha do arquivo e do perfil (--config, --profile), ou mensagem de uso; findRequestedLocale, o idioma pedido mesmo numa linha com erro
├── cli-messages.ts      a forma de uso e a explicação de cada opção, em cada idioma
├── messages.ts          o que o processo diz de si mesmo, da partida ao encerramento, e de cada conexão, em cada idioma
├── cli-information.ts   o --help, com uma explicação por opção, e o --version, lido do package.json
├── startup.ts           o idioma do sistema, o arquivo e a linha de comando → as configurações da partida e de onde vieram, ou o erro com o idioma em que dizê-lo
├── connection.ts        ciclo de vida de uma conexão: buffer, uma resposta por vez pelo handler recebido (com o endereço, a porta e quanto a requisição levou para chegar), recusas respondidas por quem a criou, o detalhe de cada conexão no debug, keep-alive, timeouts (durante uma resposta, só para o cliente que parou de ler) e entrega do socket numa troca de protocolo; no encerramento, fecha quando a resposta em andamento termina (closeWhenDone) ou na hora (cut)
├── server.ts            aceita conexões TCP e entrega cada uma a uma HttpConnection com o handler escolhido e as opções da conexão (recusa, prazos, relógio, logger), e conta as abertas (trackOpenConnections); HttpServer encerra em ordem (shutDown): espera cada conexão terminar e corta o resto no fim do prazo
├── shutdown.ts          o encerramento do processo: o primeiro SIGINT ou SIGTERM encerra o proxy em ordem e depois o dashboard, e o segundo sai na hora
└── index.ts             ponto de entrada: lê a linha de comando, cria o logger, escolhe entre proxy e rotas da aplicação, envolve o handler no registro do tráfego, entregue ao dashboard, às métricas e ao log de acesso, inicia os dois servidores e os encerra nos sinais do processo

test/                    espelha src/ (ex.: src/http/request.ts → test/http/request.test.ts)
├── support/             helpers compartilhados pelos testes, sem equivalente em src/
│   ├── http-request.ts  requisições de teste: buildRequest, rawRequest, HOST e expectDecoded (os segmentos de um caminho)
│   ├── http-response.ts respostas cruas: rawResponse para montá-las; splitResponses, statusOf e bodyOf para lê-las
│   ├── parse-result.ts  parseRequest, que lê uma requisição de uma vez, e as asserções do parse: expectComplete e expectInvalid
│   ├── response-body.ts leitura do corpo em stream: expectStreamedBody, expectOpenEndedBody, readStreamedBody e readBodyStream
│   ├── bytes.ts         ALL_BYTE_VALUES, para testar conteúdo binário
│   ├── chunked.ts       corpos chunked como texto, para requisições de teste: serializeChunk e serializeChunkedBody; e decodeChunkedBody, que lê um corpo de uma vez
│   ├── tcp-server.ts    sobe e derruba o servidor em porta livre, silencia os logs
│   ├── tcp-client.ts    cliente TCP de teste: converse, sendRaw, receiveUntilClosed, receiveUntilContains, connectAndReset
│   ├── handler-response.ts  o que o handler respondeu: expectingHttpResponses, expectHttpResponse e expectProtocolSwitch
│   ├── backend-pool.ts  wholePoolOf e availableIn: todos os backends da saúde num grupo só
│   ├── path-rewrite.ts  stripperOf: uma reescrita de prefixo pronta, para os testes
│   ├── proxy-settings.ts  configurações do proxy para os testes: prazos curtos, um backend ou vários, balanceador de teste (lendingOnce)
│   ├── settings.ts      as configurações de uma linha de comando (settingsOf) ou de várias fontes de opções (resolved)
│   ├── language.ts      o idioma das asserções (TEST_LOCALE) e as mensagens conferidas por um trecho (saying, failingWith)
│   ├── placeholder.ts   um argumento de mentira para qualquer mensagem, que o messages.test.ts procura em cada tradução
│   ├── log-book.ts      LogBook: um Logger que guarda as linhas (nível, mensagem e campos), para conferir o que foi logado
│   ├── manual-clock.ts  ManualClock: relógio que só anda quando o teste manda, para o token bucket, o limitador e as durações do tráfego
│   ├── exchange-event.ts  buildExchangeEvent: um evento de troca completo, sem passar pela coleta, para quem os consome
│   ├── dashboard-sources.ts  sourcesFor (o que o painel lê, com valores fixos), FakeBackends, e eventos de backend e de métricas prontos
│   ├── dashboard-ui.ts  DashboardUiFixture: um build do painel de exemplo numa pasta temporária, e uma pasta que nunca foi compilada
│   ├── backend-outage.ts  refusedBecause: o motivo de uma queda, para tirar um backend do rodízio nos testes
│   ├── refusal.ts       buildRefusal: uma recusa da conexão pronta, com o cliente de exemplo (REFUSED_CLIENT)
│   ├── traffic.ts       TrafficLog, que guarda os eventos registrados, e settingsRecordingTo, com horário fixo e relógio manual
│   └── fake-backend.ts  backend falso sobre TCP: lê com o parser do frevo e responde (de uma vez ou em pedaços, como um stream de eventos), aceita um WebSocket, trava ou derruba a conexão
├── config/              espelha src/config/; config-file.test.ts escreve arquivos de verdade numa pasta temporária e lê a partida inteira
├── shared/              espelha src/shared/ (ex.: combineResults, isNonEmpty, parseDuration, o logger e os formatos)
├── chaos/               espelha src/chaos/: o --chaos lido, a espera, a marca na resposta e no evento e, com um backend falso, cada falha vista pelo cliente
├── traffic/             espelha src/traffic/; tunnel-meter.test.ts mede um túnel de eco sobre TCP real
├── dashboard/           espelha src/dashboard/; dashboard-server.test.ts sobe a aplicação e o dashboard e lê pelo SSE a troca que passou e a requisição recusada, e dashboard-ui.test.ts o painel servido, com e sem o build
├── proxy/               espelha src/proxy/; proxy-handler.test.ts inclui a integração cliente → frevo → backend falso, backend-exchange.test.ts o corpo em stream e o 101, tunnel.test.ts o WebSocket pelo proxy, e forwarding-report.test.ts o relato do proxy ao registro do tráfego
├── configuration.test.ts  a configuração descrita para o painel: os padrões e o que a linha de comando escolheu
├── cli-information.test.ts  o --help, que explica todas as opções em cada idioma, e o --version
├── messages.test.ts     o catálogo de mensagens: tudo traduzido, e com os mesmos dados em cada idioma
├── localized-responses.test.ts  integração: as respostas de erro em inglês e em espanhol
├── scripts/             espelha scripts/: o formato dos eventos embutido
├── cli.test.ts          linha de comando: --target (um ou vários), --strip-prefix, --balance, --rate-limit, --timeout, --chaos, --log-format, --log-level, argumento solto, opção desconhecida e opções sem valor
├── connection.test.ts   conexão com um handler de teste injetado: 500, ordem, corpo defeituoso, handler lento, slow read, troca de protocolo
├── connection-refusals.test.ts  conexão com uma recusa de teste injetada: o que ela recebe (erro, bytes, endereço, espera) e a resposta que ela escolhe
├── server.test.ts       integração: sobe o servidor em porta livre e conversa via socket TCP (caminho feliz)
├── server-shutdown.test.ts  integração: o encerramento com uma resposta em andamento, conexões paradas, uma requisição pela metade, pipelining, um stream e um WebSocket
├── shutdown.test.ts     os sinais: a ordem do encerramento, o código de saída e o segundo sinal, com um processo falso
└── server-rejections.test.ts  integração: requisições malformadas, recusas por limite e timeouts

scripts/                 rodam direto no Node, no build e ao empacotar
├── package-paths.ts     as pastas que os scripts leem e escrevem
├── clean-dist.ts        apaga o build anterior, para um módulo removido não ir no pacote
├── event-embedding.ts   embedEvents: copia o @frevo/events compilado para um dist/ e aponta os imports para a cópia
├── embed-events.ts      o passo do build que o chama
└── prepare-package.ts   o prepack: recusa um build incompleto e copia o README e a LICENSE da raiz

test-package/            o pacote instalado numa pasta vazia, como alguém o recebe (npm run test:package, com vitest.package.config.ts)
├── installed-package.ts  InstalledPackage: empacota (ou usa o publicado, com o FREVO_PACKAGE), instala, roda o comando, inicia o frevo e verifica os tipos de um frevo.config.ts
└── installed-package.test.ts

test-image/              a imagem Docker rodando, com backends numa rede própria (npm run test:image, com vitest.image.config.ts)
├── containers.ts        Containers: a rede, os backends e o frevo de um teste, removidos no fim
└── image.test.ts

public/                  arquivos servidos em /static/* pelas rotas da aplicação
dashboard-ui/            o build do painel, gravado pelo npm run build da raiz e servido pela 8081 (fora do Git)
```

- As dependências apontam para dentro: `index.ts` → `server.ts` → `connection.ts` → `http/` → `shared/`. O `index.ts` também lê as configurações (`startup.ts` → `cli.ts` → `config/` → `chaos/`, `proxy/`, `http/` e `shared/`; o `config/` pega do `dashboard/` só a porta padrão) e as descreve ao painel (`configuration.ts` → `config/`, `proxy/` e `http/`), escolhe o handler (`router.ts` → `static/` → `http/`, ou `proxy/` → `http/` → `shared/`), o envolve no chaos (`chaos/` → `proxy/`, `traffic/` e `http/` → `shared/`) e no registro do tráfego (`traffic/` → `http/` → `shared/`), que entrega os eventos ao dashboard (`dashboard/` → `traffic/`, `http/` e `server.ts`). O `dashboard/` não importa o `proxy/`: os backends chegam por uma interface dele (`BackendSource`), que o `BackendBoard` atende. O `proxy/` usa o `traffic/` só para descrever os campos no formato do evento. Nunca o contrário (ex.: `http/` não importa `router.ts`, `proxy/` nem `traffic/`, o `traffic/` não importa `proxy/` nem `dashboard/`, e a `connection.ts` não sabe qual handler recebeu).
- Todo arquivo novo deve se encaixar em uma dessas pastas. Se não se encaixar, proponha a pasta nova com justificativa.
- Ao criar um módulo novo, proponha também a atualização deste mapa.

### Pacote do dashboard (`packages/dashboard`)

Os caminhos abaixo são relativos a `packages/dashboard`. O painel segue o Feature-Sliced Design (FSD 2.1), checado pelo steiger: camadas `app` → `pages` → `widgets` → `features` → `entities` → `shared`, cada uma importando só as de baixo; dentro de uma camada, fatias (`entities/traffic`) que não importam umas às outras; em cada fatia, segmentos nomeados pelo propósito (`model`, `api`, `ui`, `lib`, `config`); e quem está fora de uma fatia só importa a entrada pública dela (`index.ts`). Só existem as camadas que já têm conteúdo.

```
index.html             a página que o Vite serve, com o #root e o theme-init.js no <head>
public/
└── theme-init.js      o tema guardado aplicado antes da primeira pintura, fora do bundle
vite.config.ts         React, o Tailwind, o @frevo/events pela fonte e, no desenvolvimento, /api repassado à 8081
vitest.config.ts       dois projetos de teste: o modelo e o transporte (.test.ts) no Node, e os componentes (.test.tsx) no jsdom
steiger.config.ts      as regras do FSD (recommended)
src/
├── app/               a inicialização: o que vale para o painel inteiro
│   ├── main.tsx       monta o App no #root, em StrictMode, com o tema
│   ├── App.tsx        a conexão com o frevo por fora e o roteador do navegador dentro dela, com o idioma entre os dois
│   ├── i18n/LocaleProvider.tsx  o idioma do painel: o guardado ou o do navegador, a escolha nova e o lang do <html>
│   ├── styles/
│   │   └── index.css  o Tailwind, as fontes e o tema do design system: cores, tipografia e raios por nome (bg-surface, text-ink, text-heading-1), escuro por padrão e claro pelo data-theme, e a barra de rolagem fina dos painéis (scrollbar-panel)
│   ├── routes/
│   │   ├── app-routes.tsx  APP_ROUTES: as telas, todas dentro da moldura, e a página de não encontrado para o resto
│   │   ├── AppLayout.tsx   a moldura: a sidebar à esquerda, a tela da rota atual ao lado, e o idioma e a troca de tema no canto
│   │   └── ScreenFrame.tsx o painel em volta de cada tela, da altura da janela, com a animação de entrada a cada troca de rota
│   └── traffic/
│       └── TrafficProvider.tsx  abre a conexão com o servidor do dashboard uma vez e a entrega às telas; fecha o stream ao sair da página e recomeça na volta
├── pages/
│   ├── home/          a visão geral (/)
│   │   ├── index.ts
│   │   ├── i18n/                          os textos da tela em cada idioma, atrás de uma interface (HOME_MESSAGES)
│   │   ├── config/metrics.ts               METRIC: os nomes das colunas do resumo, na ordem
│   │   ├── config/metric-measurements.ts   METRIC_COLUMNS: o componente da medida de cada coluna
│   │   ├── config/backend-states.ts       as cores do selo de cada estado de um backend
│   │   ├── lib/metric-numbers.ts          a latência em ms ou em segundos, o total de erros e as origens com erro
│   │   └── ui/
│   │       ├── HomePage.tsx       o título, o resumo das métricas, os backends e o último erro lado a lado e as últimas trocas
│   │       ├── RecentExchanges.tsx  as 50 últimas trocas numa tabela de altura fixa, das mais recentes para as mais antigas, com as linhas memorizadas
│   │       ├── LastError.tsx      o último erro, como o servidor o guardou: status, requisição, horário, o caminho e a explicação, ou o aviso sem snapshot ou sem falhas desde a partida
│   │       ├── BackendList.tsx    os backends numa altura fixa, que rola a partir do quarto: endereço, desde quando, as rotas (se houver) e o selo do estado, ou o aviso sem snapshot ou sem --target
│   │       ├── MetricSummary.tsx  o resumo do último minuto: uma coluna por métrica, ou um traço antes do primeiro snapshot
│   │       ├── MetricValue.tsx    uma coluna: o rótulo com o botão da explicação (<dt>) e o valor (<dd>)
│   │       └── Measurements.tsx   a medida de cada métrica (taxa, latência, erros, abertos) e as peças comuns (número, unidade, detalhamento)
│   ├── traffic/       o tráfego ao vivo (/traffic)
│   │   ├── index.ts
│   │   ├── config/status-tags.ts  os selos de quem gerou a resposta, do corpo que não chegou inteiro, do bloqueio de CORS e do chaos
│   │   ├── i18n/                  os textos da tela em cada idioma (TRAFFIC_PAGE_MESSAGES)
│   │   ├── config/exchange-columns.ts  EXCHANGE_COLUMN: os nomes das colunas da lista
│   │   ├── config/filter-options.ts  as opções dos filtros de status e de origem, e as de método e backend a partir dos valores
│   │   ├── model/
│   │   │   ├── exchange-filters.ts      os filtros (status, origem, método, backend e busca), uma checagem por filtro, e se algum está ativo
│   │   │   ├── filter-params.ts         os filtros na URL: lidos (o valor desconhecido vale como todos), trocados um a um e tirados
│   │   │   ├── use-exchange-filters.ts  useExchangeFilters: os filtros da URL e os comandos de escolher, buscar e limpar
│   │   │   ├── live-list.ts       as trocas sem as escondidas, as mais novas primeiro, as que chegaram desde a pausa e os ids de várias listas
│   │   │   └── use-live-list.ts   useLiveList: a lista ao vivo ou pausada, sem o que foi limpo, e os comandos de pausar, retomar e limpar
│   │   ├── lib/
│   │   │   ├── scroll-top.ts      se a área está no topo da rolagem, com uma folga, a rolagem até o topo e a descida pela altura do que entrou em cima
│   │   │   ├── rows-added-above.ts  countRowsAddedAbove: quantas linhas entraram acima da que era a primeira
│   │   │   └── use-follow-top.ts  useFollowTop: seguir o topo enquanto a pessoa está nele e, quando ela desce, manter paradas as linhas à vista; roda depois do virtualizador, que mexe na rolagem ao montar
│   │   └── ui/
│   │       ├── TrafficPage.tsx    o título com as ações, os avisos, os filtros e a lista, ou o aviso sem snapshot, sem trocas, com a lista limpa ou sem trocas nos filtros
│   │       ├── FilterBar.tsx      a barra de filtros num cartão, numa linha só: a busca no caminho (que encolhe) e os selects à esquerda, o contador (só com filtro ativo) e o "Limpar filtros" à direita
│   │       ├── FilterSelect.tsx   um filtro de uma opção por vez: o select do navegador com o nome no aria-label, a opção de todos e a seta própria
│   │       ├── filter-styles.ts   as classes dos campos da barra de filtros: o select e a busca
│   │       ├── TrafficActions.tsx Exportar, Limpar e Pausar ou Retomar stream
│   │       ├── TrafficNotices.tsx os avisos de por que a lista não se mexe: reconectando ou pausada, com as trocas que chegaram
│   │       ├── LiveExchanges.tsx  a tabela numa área que rola por dentro e segue o topo, sem a ancoragem do navegador, com o botão "Ir para o topo", e as linhas à vista pelo virtualizador
│   │       ├── ExchangeTable.tsx  as trocas da mais nova para a mais antiga (hora, método, caminho, status, backend, duração, tamanho e tipo): só as linhas à vista, memorizadas e de altura fixa, entre espaçadores, com o aria-rowcount da lista inteira
│   │       └── StatusCell.tsx     o selo do status com o ícone, o selo da origem e o do corpo interrompido
│   ├── exchange/      o detalhe de uma troca (/traffic/:exchangeId)
│   │   ├── index.ts
│   │   ├── i18n/                       os textos da tela em cada idioma (EXCHANGE_MESSAGES); .tsx porque há frases com um trecho de código no meio
│   │   ├── config/status-notes.ts      o que acompanha o status no título, a aparência de um 200 interrompido e o nome de cada desfecho
│   │   ├── config/failure-notes.ts     por que o frevo parou de esperar: se foi um timeout, e qual prazo
│   │   ├── config/connection-notes.ts  o aviso de que o backend pode ter visto a requisição duas vezes
│   │   ├── config/attempt-outcomes.ts  o desfecho de cada tentativa em palavras
│   │   ├── config/cors-explanations.ts o que falta na resposta bloqueada por CORS e o que configurar no backend
│   │   ├── config/header-changes.ts    por que cada cabeçalho mudou no caminho, com o link para a norma nos campos de salto
│   │   ├── model/use-exchange.ts          useExchange: a troca no estado mais novo, mantida depois de sair das guardadas
│   │   ├── model/use-revealed-headers.ts  useRevealedHeaders: quais cabeçalhos sensíveis estão à vista, para a tela inteira
│   │   ├── lib/timeline.ts           os passos da troca, inclusive a latência simulada, o que falhou e a posição de cada barra
│   │   ├── lib/summary.ts            as linhas do resumo e o backend da troca
│   │   ├── lib/header-comparison.ts  cada cabeçalho nos dois saltos (igual, alterado, adicionado ou removido) e o caminho reescrito
│   │   ├── lib/sensitive-headers.ts  quais cabeçalhos levam credenciais, e a máscara
│   │   ├── lib/curl-command.ts       a requisição como um comando curl, com os valores mascarados ocultos e as aspas protegidas
│   │   └── ui/
│   │       ├── ExchangePage.tsx     a tela, ou o aviso de que a troca não está mais guardada
│   │       ├── Breadcrumb.tsx       o caminho de volta, com os filtros da lista
│   │       ├── ExchangeHeading.tsx  o título (a requisição e o status) e o subtítulo
│   │       ├── CopyAsCurl.tsx       o botão que copia o comando, com o aviso do que ficou de fora
│   │       ├── ExchangeContent.tsx  os painéis, só os que a troca tem
│   │       ├── WhatHappened.tsx     a falha: o caminho, a explicação, o que fazer e o que procurar no log; ou o 500 simulado pelo chaos
│   │       ├── CorsWarning.tsx      o bloqueio de CORS: a origem da página, o que falta e o que fazer
│   │       ├── WhatToDo.tsx         o que fazer, com o rótulo em destaque: na falha e no bloqueio de CORS
│   │       ├── Attempts.tsx         os backends procurados, quando houve mais de um
│   │       ├── Timeline.tsx         as barras de cada passo, com a duração e a nota da falha
│   │       ├── Summary.tsx          o resumo, numa lista de termos e valores
│   │       ├── RequestHeaders.tsx   os cabeçalhos nos dois saltos, ou só os recebidos
│   │       ├── HeaderTable.tsx      a moldura das tabelas de cabeçalhos e as células comuns
│   │       ├── HeaderValue.tsx      um valor, mascarado ou não, e o botão que o revela
│   │       ├── ReceivedLine.tsx     o que chegou de uma requisição recusada
│   │       └── Responses.tsx        a resposta do backend e a enviada ao cliente
│   └── not-found/     um endereço que o painel não conhece, com o caminho de volta
├── widgets/
│   └── app-sidebar/   a sidebar do frevo
│       ├── config/
│       │   ├── navigation.tsx       a marca e os itens do menu (só as telas que existem)
│       │   └── connection-dots.ts   a cor do ponto em cada estado da conexão
│       ├── i18n/messages.ts         o nome de cada tela e de cada estado da conexão, em cada idioma
│       └── ui/
│           ├── AppSidebar.tsx            a Sidebar com a marca, os itens e o estado da conexão no rodapé
│           └── ConnectionStatusNote.tsx  o estado da conexão, lido do useTrafficState
├── features/
│   ├── language-switch/  a escolha do idioma
│   │   ├── model/preferred-locale.ts  o idioma guardado no localStorage ou o do navegador
│   │   └── ui/LanguageSelect.tsx      o select do navegador, com o idioma atual à vista e cada um escrito nele mesmo
│   └── theme-switch/  a troca entre o tema escuro e o claro
│       ├── model/theme.ts      THEME, a chave do localStorage, o tema aplicado e a escolha guardada
│       └── ui/ThemeToggle.tsx  o botão com o ícone, o nome da ação e o tooltip
├── entities/
│   └── traffic/       o tráfego do frevo como o painel o mostra
│       ├── index.ts   a entrada pública da fatia
│       ├── i18n/  os textos da fatia em cada idioma (TRAFFIC_MESSAGES), inclusive o catálogo dos erros
│       ├── config/error-explanations.ts  o catálogo das mensagens educativas: quem gerou o erro, o que aconteceu e o que fazer, pelo status, pelo tipo ou pela falha que o chaos simulou, e o link para o MDN
│       ├── config/exchange-kinds.ts  EXCHANGE_KIND_LABELS: o nome de cada tipo de troca (HTTP, Stream, WebSocket)
│       ├── lib/
│       │   ├── cors.ts                corsBlockOf: por que o navegador bloqueia a resposta, pelos cabeçalhos da troca
│       │   ├── failure-path.ts        o trecho do caminho cliente → frevo → backend que falhou, a frase dele e o backend que entra no desenho
│       │   ├── request-line.ts        requestLineOf e requestTargetOf: o método e o alvo, ou só o alvo, e a primeira linha de uma recusa
│       │   └── exchange-quantities.ts formatExchangeDuration e formatExchangeBytes: "em andamento" até o fim, e os dois sentidos de um túnel
│       ├── ui/
│       │   ├── ExchangeLink.tsx  o link de uma troca para o detalhe, com os filtros da lista para a volta
│       │   ├── WaitingNote.tsx   o aviso de antes do primeiro snapshot
│       │   └── FailurePath.tsx   o caminho cliente → frevo → backend com o X no trecho que falhou
│       └── model/
│           ├── traffic-state.ts       TrafficState: o estado da conexão e o tráfego (configuração, backends, métricas, trocas, a última falha e a última posição), lido do snapshot
│           ├── stream-messages.ts     applyStreamMessage: o tráfego depois de um evento do stream, escolhido num mapa pelo nome; e o evento de um frevo reiniciado
│           ├── traffic-connection.ts  TrafficConnection: o snapshot, o stream a partir dele, as novas tentativas e quem assina, avisado uma vez por quadro; para e recomeça
│           ├── traffic-context.ts     useTrafficSelector: uma parte do tráfego para os componentes, pelo useSyncExternalStore, redesenhando só quando ela muda
│           └── traffic-selectors.ts   as partes que as telas leem: conexão, snapshot, configuração, backends, métricas, trocas, uma troca pelo id e a última falha
└── shared/
    ├── api/           o transporte até o servidor do dashboard
    │   ├── index.ts
    │   └── dashboard-api.ts  fetch do snapshot e o EventSource do stream, injetados (DashboardTransport), com cada evento lido como uma mensagem tipada
    ├── config/
    │   └── routes.ts  ROUTE_PATH: os caminhos das telas, lidos pelas rotas e pelo menu; exchangePathOf, o do detalhe de uma troca
    ├── lib/
    │   ├── join-classes.ts  joinClasses: as classes de um elemento, sem as de um estado que não vale
    │   ├── clock-time.ts    formatClockTime, formatPreciseClockTime e formatDayAndTime: o horário local, com ou sem os milissegundos, ou com o dia
    │   ├── http-status.ts   statusClassOf: a classe de um status (2xx a 5xx, ou neutra)
    │   ├── quantities.ts    formatNumber, formatDuration e formatBytes: "42,6", "23 ms", "1,2 s", "4,1 KiB"; e o traço de uma medida ausente (NO_VALUE)
    │   ├── mdn-url.ts       mdnStatusUrl e mdnCorsUrl: a página do MDN no idioma, ou em inglês quando ele não a tem
    │   └── pluralize.ts     pluralize: a forma da palavra para a contagem
    ├── i18n/
    │   ├── locale.ts          o nome de cada idioma, escrito nele mesmo; os idiomas vêm do @frevo/events
    │   └── locale-context.ts  o idioma para os componentes: useLocale, useLocaleChoice e useMessages
    └── ui/
        ├── tooltip/   Tooltip: o do Radix, sem atraso, com a seta, a animação do tema e uma largura máxima
        ├── page-title/  PageTitle: o título de uma tela (o único <h1>), a frase sobre o que ela mostra, o caminho até ela e as ações à direita
        ├── empty-note/  EmptyNote: o aviso de uma tela ou de um painel sem o que mostrar
        ├── panel/     Panel: uma região com título e, à direita, uma observação
        ├── status-badge/ StatusBadge: o status com o ícone e as cores da classe, e o que o acompanha
        ├── page-layout/ PageLayout: o título parado em cima e o conteúdo da tela rolando embaixo, por dentro da moldura
        └── sidebar/   Sidebar: recolhível, com a marca, os itens (SidebarLink, com tooltip quando recolhida e o ativo pelo NavLink) e um aviso no rodapé (SidebarNote)

test/                  espelha src/
├── support/
│   ├── dom-setup.ts          o jsdom dos testes de componente: um ResizeObserver mudo e a limpeza depois de cada teste
│   ├── fake-dashboard.ts     FakeDashboard: uma TrafficConnection de verdade sobre um servidor falso, que o teste conduz
│   ├── fake-event-source.ts  FakeEventSource, que o teste abre, alimenta, interrompe e fecha, e EventSources, que guarda os abertos
│   ├── traffic-snapshot.ts   snapshot, troca, backend e métricas prontos
│   ├── exchange-page.tsx     ExchangePageHarness: a tela de detalhe num roteador em memória, e uma requisição encaminhada pronta
│   └── traffic-page.tsx      TrafficPageHarness: a tela de tráfego num roteador em memória (com a URL dos filtros) e uma altura para a área da lista virtualizada, e as linhas da tabela
├── app/routes/        as rotas: a visão geral na raiz, com o resumo das métricas, o tráfego ao vivo, o detalhe de uma troca, a página de não encontrado e a troca de tela dentro da moldura
├── app/traffic/       o stream fechado ao sair da página e reaberto na volta
├── pages/home/        o resumo das métricas (cada coluna, o traço sem dados, o tooltip), os backends (estado, desde quando, o evento que muda o estado, os avisos), o último erro (o que mostra, a frase do caminho, a explicação e o link, a falha nova do stream), as últimas trocas (cada coluna, em andamento, a ordem, a troca nova no topo, o nome da tabela) e, em lib/ e config/, as contas dos erros, o trecho que falhou e o catálogo, no Node
├── app/i18n/          o idioma do navegador, a escolha guardada, o lang da página e as traduções: os mesmos textos em todos os idiomas, e nenhum por traduzir
├── features/theme-switch/  o botão (aplica, guarda e alterna) e o theme-init.js, rodado sobre o DOM do teste
├── pages/traffic/     a lista ao vivo (cada coluna, os selos de origem e de interrompida, a troca nova em cima, seguir o topo, as linhas paradas para quem desceu e o botão de voltar ao topo, exportar, pausar com a contagem, retomar, limpar, os avisos), os filtros (cada um, combinados, a URL, o valor desconhecido, o contador, limpar filtros, a troca que chega depois, sem backend nas rotas da aplicação) e, em model/ e lib/, a lista sem as escondidas e invertida, as trocas novas, o topo da rolagem, as linhas acrescentadas em cima, as checagens dos filtros e a URL, no Node
├── pages/exchange/    o detalhe (cada painel e quando ele aparece, a troca que termina, a que saiu das guardadas, a de mesmo id depois de um reinício, a volta com os filtros), os cabeçalhos (a comparação, o revelar na tela inteira, o copiar e os avisos) e, em lib/ e config/, a comparação, a máscara, a linha do tempo, o resumo, o curl e as notas, no Node
├── widgets/app-sidebar/  o menu e o estado da conexão no rodapé, conforme a conexão muda
├── shared/            o transporte com o fetch e o EventSource falsos, o joinClasses, o horário, a classe do status, as quantidades, o plural e a Sidebar (recolher, expandir, item ativo, tooltip)
└── entities/traffic/  o modelo e a conexão, com relógio falso para as novas tentativas e o aviso por quadro, o seletor que só redesenha pela sua parte, e, em lib/, a linha e o alvo da requisição, a duração e os bytes de uma troca, o trecho que falhou e, em config/, o catálogo das mensagens
```

- Componentes React em arquivos `.tsx` com o nome do componente (`App.tsx`, `TrafficProvider.tsx`); o resto segue o padrão do projeto (`kebab-case.ts`).
- O modelo e o transporte não dependem do React (só o `traffic-context.ts`), e os testes deles rodam no Node, sem DOM; os componentes são testados pelo que a pessoa e o leitor de tela percebem (papéis, nomes, `aria-*`), e não pelas classes.
- Estilo pelas classes do Tailwind, com as cores pelos nomes do tema; classes longas ou repetidas viram constantes no módulo.
- As regras de código valem igual; num componente, o JSX conta como as instruções da função.

## Padrões de código

As regras seguem o *Clean Code* (Robert C. Martin); entre parênteses, o capítulo ou a heurística do cap. 17.

### Nomes (cap. 2)

- Nomes descritivos e pronunciáveis, sem abreviações nem codificações de tipo.
- Classes e tipos são substantivos (`RequestStream`, `HttpResponse`); funções e métodos são verbos (`parseRequest`, `writeResponse`).
- **Uma palavra por conceito:** a mesma ideia tem sempre o mesmo verbo em todo o projeto. Hoje: `parse` interpreta texto do protocolo, `decode` desfaz uma codificação (percentual, chunked), `read` extrai bytes de um buffer, `serialize` produz texto do protocolo e `write` envia ao socket.
- Se a função tem efeito colateral, o nome diz qual (N7): `appendAndProcess`, e não `handle`.

### Funções (cap. 3)

#### Tamanho e estrutura

- **Pequenas: no máximo 20 linhas**, da assinatura à chave de fechamento. Se passar disso, extraia funções menores com nomes que expliquem o passo.
- **Blocos de uma linha:** o corpo de um `if`, `else`, `for`, `while` ou `catch` tem uma única instrução, de preferência a chamada de uma função com nome descritivo (ou o `return`/`continue` de um early return). Assim a função fica pequena, o nome da função chamada documenta o bloco e a indentação não passa de um ou dois níveis.
- **Faça uma coisa só, e bem:** se dá para extrair dela outra função com um nome que não seja apenas a reformulação da implementação, ela faz mais de uma coisa. Uma função dividida em "fases" separadas por linhas em branco é outro sinal.
- **Um só nível de abstração por função** (G34): é a forma de confirmar a regra anterior. Uma função que orquestra passos (`parseHead`, `readBody`) não manipula bytes, índices nem `subarray` ao mesmo tempo; o detalhe vai para uma função de nível mais baixo.
- **Instruções `switch`:** um `switch` faz N coisas por natureza, então só é aceito se estiver numa função ou classe de baixo nível, escondido atrás de uma interface, e **nunca repetido**: o mesmo critério de escolha (o mesmo `kind`, tipo ou valor) é decidido em um único lugar do projeto, tipicamente onde o objeto é criado. Se a mesma escolha aparecer uma segunda vez, use polimorfismo: cada variante vira um objeto (ou um mapa de funções indexado pelo `kind`) com o comportamento próprio, e o chamador só chama o método. A regra vale também para cadeias de `if`/`else` que fazem o papel de um `switch`.
- **Leitura de cima para baixo (regra decrescente, *stepdown*):** o código se lê como uma narrativa. Cada função é seguida pelas que ela chama, um nível de abstração abaixo, de modo que o arquivo desce um nível de cada vez.

#### Nomes de funções

- **Descritivos, mesmo que longos:** um nome longo e claro é melhor que um curto e enigmático, e melhor que um comentário explicando o nome curto.
- **Consistentes:** as mesmas frases, substantivos e verbos em todas as funções do módulo e do projeto (ver "uma palavra por conceito" em Nomes): `parseRequestLine`, `parseHeaders`, `parseHeaderLine`.
- **Verbos e palavras-chave:** o nome explica o propósito e, quando ajuda, a ordem e a finalidade dos argumentos. Numa mônade, função e argumento formam um par verbo/substantivo: `writeResponse(response)`, `parseTarget(target)`, `encodeChunk(data)`.

#### Parâmetros

- **Quanto menos, melhor:** o ideal é nenhum (nulo); depois, um (mônade) e dois (díade). **Três (tríade): evite sempre que possível**, e só com um motivo que o agrupamento não resolva. **Mais de três (políade): nunca.** Cada parâmetro é um conceito a mais que o leitor precisa segurar.
- **Sem parâmetros lógicos** (F3): passar um `boolean` declara que a função faz duas coisas, uma quando é verdadeiro e outra quando é falso. Divida-a em duas ou receba um objeto de opções com campo nomeado.
- **Objetos como parâmetros:** variáveis que sempre andam juntas são parte de um conceito que merece nome próprio. Agrupá-las num objeto (`{ keepAlive, includeBody }`) ou numa `interface` não é trapaça: dá nome ao conceito.

#### Efeitos colaterais

- **Sem efeitos colaterais escondidos:** a função não altera nada além do que o nome promete; nem campos da própria classe, nem parâmetros recebidos, nem estado global. Efeito escondido é uma mentira e costuma criar acoplamento temporal (uma função que só funciona se outra rodou antes). Se o efeito é inevitável, o nome o declara (N7).
- **Separação entre comando e consulta:** uma função ou faz algo (altera estado), ou responde algo (devolve informação), nunca as duas coisas. Exceção aceita: métodos de leitura incremental cujo contrato é consumir e devolver (ex.: `RequestStream.next()`), com o efeito documentado no nome ou no tipo.
- Funções puras quando possível.

#### Tratamento de erros

- **Comandos não devolvem código de erro:** um comando que falha lança exceção, para que o chamador não precise testar o retorno num `if` e aninhar o caminho normal dentro dele. No frevo, a exceção fica para a falha inesperada (disco, socket, bug).
- **Consultas que interpretam dados de fora devolvem `Result`:** o erro de protocolo (requisição malformada, tamanho de chunk inválido) é a resposta esperada da consulta, não um código de status de um comando, e vira `Result` ou união com `kind` (ver "Objetos e tratamento de erros"). O chamador trata a falha com um early return de uma linha, sem aninhar: `if (!head.ok) return invalid(head.error);`.
- **Extraia os blocos `try`/`catch`:** o corpo do `try` é a chamada de uma função com o processamento normal; o tratamento do erro fica em outra. Assim o tratamento não se mistura ao caminho feliz.
- **Tratamento de erro é uma coisa só:** a função que tem `try` não faz mais nada. O `try` é a primeira instrução dela, e nada vem depois do `catch`/`finally`.

#### Repetição

- **Evite repetições:** duplicação é a raiz de boa parte dos problemas de software; cada repetição é um lugar a mais para mudar e para errar. Um trecho repetido em duas funções vira uma terceira, com nome. A regra vale para constantes e módulos também (G5, em "Condicionais e duplicação").

### Condicionais e duplicação (cap. 17)

- **Encapsule condicionais** (G28): uma expressão booleana com mais de uma condição, ou com significado de domínio, vira uma função ou constante com nome (ex.: `isUnservableSegment(segment)` em vez da expressão solta no `if`).
- **Evite condicionais negativas** (G29): prefira `isComplete(result)` a `!isIncomplete(result)`, e nomes afirmativos para booleanos.
- **Nenhuma duplicação** (G5, DRY): constantes, helpers e regras repetidos em mais de um módulo vão para um lugar só (ex.: `CRLF_BYTES` e `NOT_FOUND_INDEX` em `src/http/constants.ts`). Nos testes, helpers repetidos vão para `test/support/`.
- **Mensagens para pessoas** (log, terminal, resposta de erro) ficam no `messages.ts` da pasta, em todos os idiomas, e o módulo as passa adiante inteiras: quem escolhe o idioma é a saída.
- **Nenhum número ou string mágica** (G25): todo literal com significado vira constante nomeada (ex.: `CRLF`, `NOT_FOUND_INDEX = -1`, limites de tamanho, nomes de cabeçalho como `"content-length"`). `0`, `1` e `""` óbvios são aceitos.

### Módulos, classes e formatação (cap. 5 e 10)

- **Cada módulo (arquivo) tem uma única responsabilidade** (SRP): um só motivo para mudar. Ex.: protocolo HTTP em `src/http/`, utilitários sem domínio em `src/shared/`, regras da aplicação fora dessas pastas. Se um arquivo começa a fazer duas coisas, divida-o.
- **Arquivos com cerca de 200 linhas e no máximo 500.** Ao se aproximar das 200, procure uma responsabilidade que possa sair para um módulo próprio.
- **Classes pequenas e coesas:** cada método usa a maior parte dos campos da classe. Métodos que só usam um campo, ou nenhum, indicam uma responsabilidade que pode sair da classe.
- Tipagem explícita; nunca `any` (use `unknown`). `interface` para modelos de domínio, `type` para uniões.

### Objetos e tratamento de erros (cap. 6 e 7)

- **Lei de Deméter** (G36): um módulo conversa só com seus colaboradores diretos; nada de navegar por objetos alheios em cadeia (`a.b().c().d`). Se precisa de algo distante, peça a quem está perto.
- **Não retorne nem passe `null` ou `undefined` como sinal de erro:** use `Result` (`src/shared/result.ts`) ou uma união discriminada com `kind`. `undefined` só é aceito para "ausente" quando a ausência não é um erro (ex.: `Map.get`), e com um nome que deixe isso claro (ex.: `realpathIfExists`).

### Comentários (cap. 4)

- O código deve se explicar sozinho. Antes de comentar, tente um nome melhor ou extrair uma função.
- Comente apenas o **porquê** que o código não consegue expressar: intenção, decisão não óbvia, referência à RFC (ex.: `// RFC 9112 §5.1: ...`) ou alerta de consequência.
- Nada de comentários redundantes que repetem o que o código diz, código comentado, comentários de diário/autoria, ruído ou marcadores de fechamento (`// fim do if`).

### Testes (cap. 9)

- Vitest, focados em comportamento: caminho feliz, casos-limite e erros.
- **F.I.R.S.T.:** rápidos (*Fast*), independentes entre si (*Independent*), repetíveis em qualquer ambiente (*Repeatable*), com resultado verificado pelo próprio teste (*Self-validating*) e escritos junto com o código (*Timely*).
- **Um conceito por teste:** cada teste verifica um único comportamento; vários `expect` só quando descrevem o mesmo conceito.
- O código de teste segue as mesmas regras de qualidade do código de produção.

### Atitude

- **Regra do escoteiro:** ao tocar num arquivo, deixe-o um pouco melhor do que estava (um nome mais claro, uma duplicação a menos), sem desviar o foco da tarefa.
- A solução mais simples que funcione, sem over-engineering.

## Comandos

```bash
npm run dev        # tsx watch do proxy (porta 8080, rotas da aplicação; API do dashboard na 8081), lendo os outros pacotes pela fonte
npm run dev -- --target localhost:3000  # reverse proxy para o backend em localhost:3000
npm run dev -- --log-format json --log-level debug  # log em JSON Lines, com o detalhe de cada conexão
npm run dev -- --target localhost:3000 --lang es  # o log e as respostas de erro em espanhol
npm run dev -- --target localhost:3000 --chaos latency=200ms,jitter=50ms  # cada requisição espera de 150 a 250 ms
npm run dev -- --target localhost:3000 --chaos unstable-backend  # um backend lento, que às vezes falha
npm run dev -- --profile instavel --port 9000  # um perfil do packages/proxy/frevo.config.ts, noutra porta
npm run dev:dashboard  # Vite do painel em localhost:5173, com /api repassado à 8081 (rode junto com o npm run dev)
npm test           # Vitest, os testes de todos os pacotes, dos benchmarks e da documentação
npm run test:package  # compila, empacota, instala numa pasta vazia e testa o frevo instalado
npm run test:image  # constrói a imagem Docker e a testa (precisa do Docker rodando)
npm run benchmark  # mede o frevo e o Nginx em contêineres (uns 13 minutos)
npm run typecheck  # tsc --noEmit em cada pacote, com o ambiente de cada um, e o steiger no painel
npm run build      # compila o @frevo/events, o painel (para packages/proxy/dashboard-ui) e o proxy
npm start          # roda o proxy compilado, com o painel em http://localhost:8081
npm start -- --target localhost:3000  # o mesmo, como reverse proxy
```

Para usar o frevo, `npm run build && npm start` (um processo só). Para desenvolver o proxy, `npm run dev`. Para desenvolver o painel, `npm run dev` e `npm run dev:dashboard` em dois terminais, abrindo a 5173: a 8081 serve o último build, que só muda com um novo `npm run build`.

Os comandos rodam a partir da raiz; para um pacote só, use `--workspace` (ex.: `npm run typecheck --workspace @frevo/events`) ou rode dentro da pasta dele.

### Publicar uma versão

Só o autor publica, com uma tag. Com a versão no `packages/proxy/package.json` e no `CHANGELOG.md` já na `main`, e o CI verde:

```bash
git switch main && git pull
git tag vX.Y.Z && git push origin vX.Y.Z
```

A tag aciona dois workflows, que conferem a versão e testam antes de publicar:

- **`release-image.yml`:** publica a imagem Docker.
- **`release-npm.yml`:** publica o pacote, depois que o autor aprova no ambiente `npm` do GitHub (na página da execução, "Review deployments"). Ele entra no npm pela *Trusted Publisher*, sem token guardado, e o pacote sai com a *provenance*. No npm, a ligação pede `Cloves-Jose`, `frevo`, `release-npm.yml`, o ambiente `npm` e a ação `npm publish` permitida; **uma ligação nova expira se não publicar em 2 dias**, e então é preciso recriá-la: cadastre-a só na hora da versão.

Um `E404` no `npm publish` do workflow quer dizer que o npm não aceitou a ligação, e não que o pacote não existe. O npm não confere os campos ao salvar, diferencia maiúsculas e não deixa editá-los: apague a ligação, crie outra e rode de novo só o job que falhou ("Re-run failed jobs"), com a mesma tag.

Se o workflow do npm continuar falhando, dá para publicar à mão, com o 2FA da conta: `npm ci && npm run test:package`, `npm login` e `npm publish --workspace frevo-proxy`.

Uma versão publicada não pode ser trocada, só sucedida por outra, e a tag dela não pode ser movida nem apagada (regra do repositório). O npm leva alguns minutos para processar uma versão nova, e o `npx` desta máquina pode guardar a lista antiga por mais alguns (`npm view frevo-proxy version --prefer-online` a atualiza). A página do pacote mostra o `README.md` da última versão publicada, e só muda com outra.

Depois, teste o que foi publicado em macOS, Linux e Windows, x64 e arm64: no GitHub, Actions → "Publicados" → "Run workflow" (ele usa a versão do `package.json` da `main`). Por último, crie a *release* da tag, com o texto do `CHANGELOG.md`.

No Windows, rode o Vitest a partir de `D:\Projetos\frevo` (drive em maiúsculo): com `d:\` o Node carrega duas cópias do Vitest e todos os testes falham com "failed to find the runner".

Ambiente: Windows, Node.js 22.18+, TypeScript em modo estrito (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`).
