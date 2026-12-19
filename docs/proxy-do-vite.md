[English](vite-proxy.md) · Português · [Español](proxy-de-vite.md)

# Por que não usar só o proxy do Vite?

O proxy do Vite (`server.proxy`) e o frevo ficam no mesmo lugar, entre o front-end e o back-end, mas resolvem problemas diferentes. O proxy do Vite é uma conveniência: faz o front em `localhost:5173` conversar com a API sem esbarrar em CORS e tenta interferir o mínimo possível. O frevo faz o contrário: aplica prazos e limites, como um proxy de produção, e mostra o que aconteceu. Por ser transparente demais, o proxy do Vite esconde bugs que só aparecem depois do deploy. A última coluna diz quais deles o frevo reproduz:

| Comportamento | Proxy do Vite (padrão) | Produção (nginx, load balancer) | O bug escondido | No frevo |
| --- | --- | --- | --- | --- |
| Timeouts | Sem limite de tempo | Corte por volta de 60 s | Uma requisição longa funciona localmente e vira 504 em produção | **Reproduz:** 504 depois de 30 s (`--timeout 60s` para imitar a produção) |
| Reaproveitamento de conexão | Uma conexão nova por requisição | Conexões keep-alive reaproveitadas | Se o back-end fecha a conexão ociosa antes do proxy (o `keepAliveTimeout` padrão do Node é 5 s), surgem 502 intermitentes | **Não reproduz:** reaproveita as conexões, mas desiste delas antes do back-end (em 4 s) e refaz a requisição quando uma cai |
| Buffering | Repassa em streaming | O nginx acumula a resposta por padrão | Um SSE que chega evento por evento localmente chega em bloco, ou não chega, em produção | **Não reproduz:** também repassa em streaming |
| Tamanho do corpo | Sem limite | 1 MB por padrão no nginx (`client_max_body_size`) | Um upload funciona localmente e vira 413 | **Reproduz:** 413 acima de 1 MB (configurável com `maxBody`) |
| Tamanho dos cabeçalhos | Limite do Node (16 KB) | Limites menores por campo no nginx | Cookies ou JWT grandes viram 400 | **Não reproduz:** o limite também é de 16 KB, com 431 acima dele |
| `Host` e `X-Forwarded-*` | O `Host` do navegador passa intacto (o `changeOrigin` o troca pelo do back-end), e os `X-Forwarded-*` só vão com `xfwd` | Enviados pelo proxy, com o TLS terminando nele | O back-end acha que está em `http`: redirects errados, cookies `Secure` não enviados e `redirect_uri` de OAuth quebrado | **Em parte:** mantém o `Host` e envia os `X-Forwarded-*`, mas sem TLS: o `X-Forwarded-Proto` é sempre `http` |
| Back-end fora do ar | Erro no terminal e resposta genérica | 502 ou 504 com uma página HTML | O front que faz `response.json()` quebra ao ler a página de erro | **Em parte:** 503 com uma explicação em texto, que também quebra o `response.json()` |
| Várias instâncias | Um back-end só | Balanceamento de carga | Sessão guardada em memória e WebSocket preso a uma instância deixam de funcionar | **Reproduz:** repita o `--target` |
| WebSocket ocioso | Fica aberto indefinidamente | Derrubado pelo timeout de ociosidade | Sem ping periódico, o socket morre e o front não percebe | **Não reproduz:** também fica aberto |

Para provocar problemas que um back-end local quase nunca tem, o frevo tem o `--chaos`: latência, respostas `500`, conexões derrubadas e respostas cortadas no meio. O que está como "não reproduz" continua escondido também com o frevo: teste num ambiente com o mesmo proxy da produção.

## E do lado do back-end?

Quem desenvolve o back-end normalmente nem usa o proxy do Vite: testa a API direto, com curl, Postman, testes de integração ou o front apontado para `localhost:3000`. Para o back-end, o "transparente demais" é a ausência total de proxy. Em desenvolvimento, ele conversa direto com o cliente; em produção, sempre existe alguém no meio, e esse intermediário muda o que o back-end vê e o que acontece com as respostas dele:

| Situação | Sem proxy (desenvolvimento) | Atrás de um proxy (produção) | O bug escondido | No frevo |
| --- | --- | --- | --- | --- |
| IP do cliente | `remoteAddress` é o IP real | `remoteAddress` é sempre o IP do proxy | O rate limiting bloqueia todo mundo junto e os logs mostram um único IP; ou, confiando em qualquer `X-Forwarded-For`, o cliente falsifica o próprio IP | **Reproduz:** o IP de quem conectou vai ao fim do `X-Forwarded-For` |
| HTTPS | O back-end recebe o protocolo que o cliente usou | O TLS termina no proxy e o back-end recebe `http` | Loop de redirect no middleware que força HTTPS, URLs absolutas com `http://` e problemas com cookies `Secure` | **Não reproduz:** sem TLS, o `X-Forwarded-Proto` é sempre `http` |
| Prefixo de caminho | O caminho chega como foi pedido | O proxy recebe `/api/users` e entrega `/users` | Redirects e o cabeçalho `Location` saem sem o prefixo e quebram | **Reproduz:** `--strip-prefix /api`, com o prefixo no `X-Forwarded-Prefix` |
| Keep-alive | Cada cliente abre as próprias conexões | O proxy reaproveita conexões por mais tempo que o back-end (o `keepAliveTimeout` padrão do Node é 5 s) | 502 intermitentes que nunca aparecem nos logs da aplicação | **Não reproduz:** reaproveita as conexões, mas desiste delas antes do back-end (em 4 s) e refaz a requisição quando uma cai |
| Timeouts | O cliente espera o tempo que for preciso | O proxy corta a requisição, mas o back-end continua processando | Trabalho feito para ninguém e, se o cliente tentar de novo, um POST executado duas vezes | **Reproduz:** 504 no fim do prazo (`--timeout`) |
| Erros do intermediário | Todo erro passa pelo back-end | 413, 400 e 502/504 são gerados pelo proxy | O front vê o erro e o log do back-end não tem nada | **Reproduz:** e o `Proxy-Status`, o log e o painel dizem quem gerou o erro |
| Várias instâncias | Um processo só | Balanceamento de carga entre instâncias | Sessões, cache, contadores, salas de WebSocket e tarefas agendadas em memória divergem ou rodam duas vezes | **Reproduz:** repita o `--target` |
| Deploy e health checks | Reiniciar o processo não afeta ninguém | O balanceador continua mandando tráfego para a instância que está saindo | Sem desligamento gracioso, cada deploy derruba requisições em andamento; um health check que sempre responde 200 mantém uma instância quebrada recebendo tráfego | **Em parte:** com dois `--target`, reiniciar um deles mostra o que se perde; a sonda só abre uma conexão TCP, sem ler uma resposta HTTP |
| Streaming | O SSE chega evento por evento | O proxy pode acumular a resposta e derrubar conexões ociosas | Sem desligar o buffering (`X-Accel-Buffering: no` no nginx) e sem heartbeat, o SSE trava ou cai | **Não reproduz:** repassa em streaming e não derruba um stream em silêncio |

No painel, cada troca mostra a linha e os cabeçalhos da requisição como o frevo os recebeu e como os enviou ao back-end, com as credenciais mascaradas. Do corpo, só o tamanho é registrado.
