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
- [x] **Etapa 5:** conexões persistentes: regra de keep-alive da RFC 9112 §9.3 (`shouldKeepAlive`) e `Connection` explícito na resposta, HEAD (resposta sem corpo), `Host` obrigatório no HTTP/1.1 e único, resposta como modelo (`HttpResponse` + `serializeResponse`), ciclo de vida da conexão em `HttpConnection` e timeouts de ociosidade e de prazo da requisição (408, slowloris, half-open).
- [x] **Etapa 7.1, roteador:** alvo da requisição dividido em segmentos decodificados um a um e query (`parseTarget`, só a forma de origem), roteamento genérico com parâmetros (`createRouter`), primeira rota declarada vence, 404 e 405 com `Allow`, HEAD atendido pela rota GET, cabeçalhos próprios na resposta sem permitir forjar `Content-Length` nem `Connection`, e tabela de rotas da aplicação em `src/router.ts`.
- [x] **Etapa 7.2, arquivos estáticos:** corpo em três formas (texto, `Buffer` e stream com tamanho conhecido), escrita da resposta respeitando o *backpressure* (`write`/`drain`, `response-writer.ts`), MIME types pela extensão com `nosniff`, proteção contra *path traversal* por canonicalização (`realpath`) e checagem de que o caminho continua na pasta pública, rota curinga (`/static/*`), handlers assíncronos com respostas em ordem no pipelining (uma requisição por vez na `HttpConnection`), 500 para falha no handler e derrubada da conexão em falha no meio do corpo ou *slow read*.

## Próximas etapas

7. Parte restante, com branch e PR próprios (a 7.1, roteador, e a 7.2, arquivos estáticos, já foram concluídas):
    - **7.3 Chunked** (`etapa-7/chunked`): decodificação incremental de `Transfer-Encoding: chunked` na requisição, limite do corpo descoberto durante a leitura, `Transfer-Encoding` junto com `Content-Length` (RFC 9112 §6.3) e resposta *chunked*, base do SSE da Fase 3.
8. Fase 2, reverse proxy: encaminhamento, load balancing (round-robin, least-connections), health checks e rate limiting (token bucket).
9. Fase 3, dashboard em tempo real (React + WebSocket/SSE).
10. Fase 4: benchmarks contra o Nginx, cache, gzip e TLS.
11. Fase 5, laboratório de segurança integrado ao desenvolvimento local:
    - análise passiva do tráfego: cabeçalhos de segurança, flags de cookies, CORS, vazamento de dados sensíveis, inspeção de JWT;
    - testes ativos disparados manualmente: IDOR, payloads de injeção (SQL, XSS), rate limiting, autenticação;
    - modo laboratório: aplicação vulnerável de exemplo com desafios guiados e correções;
    - testes ativos só contra alvos declarados explicitamente pelo usuário (ex.: `localhost`).
    Começa somente depois do proxy (Fase 2) e do dashboard (Fase 3) funcionando.
12. Fase 6, paridade com produção (reproduzir localmente bugs que só aparecem em produção):
    - HTTPS e domínios reais: TLS local com CA própria, domínios como `app.frevo.test` e `api.frevo.test` (cookies, CORS, mixed content);
    - comportamento de proxy: `X-Forwarded-For`/`-Proto`/`-Host`, reescrita de caminho, proxy de WebSocket e SSE;
    - limites e timeouts configuráveis, distinguindo erros do proxy (`502`, `503`, `504`) dos erros do backend;
    - chaos local: latência, jitter, banda limitada, perda de pacotes e injeção de falhas;
    - múltiplas instâncias com load balancing e simulação de deploy (graceful shutdown);
    - observabilidade: `X-Request-Id`, logs estruturados correlacionados, exportação HAR e reprodução de requisições;
    - segurança: receptor de relatórios de CSP, forward auth e fuzzing de protocolo contra o backend;
    - configuração como código: `frevo.config.ts` com perfis.
    Prioridade interna: HTTPS/domínios, comportamento de proxy e limites/timeouts primeiro (boa parte nasce da Fase 2); chaos e múltiplas instâncias são o maior diferencial.

Atualize esta seção quando uma etapa for concluída, **somente se o autor pedir**.

## Arquitetura

```
src/
├── shared/              utilitários genéricos, sem conhecimento de HTTP nem da aplicação
│   └── result.ts        tipo Result (sucesso ou falha) e os construtores succeed/fail
├── http/                protocolo HTTP/1.1, reaproveitável pelo servidor e pelo proxy
│   ├── constants.ts     constantes do protocolo (CRLF, versões, nomes de cabeçalho, opções de Connection e métodos)
│   ├── limits.ts        limites de tamanho da cabeça e do corpo, compartilhados pelo parser e pelos testes
│   ├── parse-result.ts  vocabulário do parse incremental: completo, incompleto ou inválido (ProtocolError)
│   ├── request.ts       orquestra cabeça e corpo: bytes → requisição completa, incompleta ou inválida
│   ├── request-head.ts  cabeça: request line, cabeçalhos, Host obrigatório e único, limite de 16 KiB
│   ├── request-body.ts  enquadramento do corpo: Content-Length, Transfer-Encoding recusado, limite de 1 MiB
│   ├── target.ts        alvo da requisição → segmentos do caminho decodificados + query
│   ├── request-stream.ts  buffer por conexão: acumula bytes e extrai requisições completas
│   ├── keep-alive.ts    regra de persistência: a conexão continua depois desta requisição?
│   ├── status.ts        códigos de status e reason phrases, compartilhados por parser, serializer e roteador
│   ├── routing.ts       roteamento genérico: padrões com parâmetros e curinga, 404, 405 com Allow, HEAD via GET
│   ├── response.ts      modelo da resposta (corpo em texto, Buffer ou stream) e serialização da cabeça
│   └── response-writer.ts  ResponseWriter, um por conexão: escreve cabeça e corpo no socket respeitando o backpressure (write/drain)
├── static/              servir arquivos do disco: caminho seguro, MIME types e envio em pedaços
│   ├── mime-types.ts    extensão → Content-Type
│   └── static-files.ts  handler de arquivos estáticos com proteção contra path traversal
├── router.ts            tabela de rotas da aplicação e seus handlers
├── connection.ts        ciclo de vida de uma conexão: buffer, uma resposta por vez, keep-alive e timeouts
├── server.ts            aceita conexões TCP e entrega cada uma a uma HttpConnection
└── index.ts             ponto de entrada: inicia o servidor na porta configurada

test/                    espelha src/ (ex.: src/http/request.ts → test/http/request.test.ts)
├── support/             helpers compartilhados pelos testes, sem equivalente em src/
│   ├── http-request.ts  requisições de teste: buildRequest, rawRequest e HOST
│   ├── http-response.ts leitura de respostas cruas: splitResponses, statusOf e bodyOf
│   ├── parse-result.ts  asserções do parse: expectComplete e expectInvalid
│   ├── response-body.ts leitura do corpo em stream: expectStreamedBody e readStreamedBody
│   ├── bytes.ts         ALL_BYTE_VALUES, para testar conteúdo binário
│   ├── tcp-server.ts    sobe e derruba o servidor em porta livre, silencia os logs
│   └── tcp-client.ts    cliente TCP de teste: converse, sendRaw, receiveUntilClosed, connectAndReset
├── shared/              espelha src/shared/ (ex.: combineResults)
├── connection.test.ts   conexão com as rotas substituídas por um mock: 500, ordem, corpo defeituoso, slow read
├── server.test.ts       integração: sobe o servidor em porta livre e conversa via socket TCP (caminho feliz)
└── server-rejections.test.ts  integração: requisições malformadas, recusas por limite e timeouts

public/                  arquivos servidos em /static/* (futuro build do dashboard)
```

- As dependências apontam para dentro: `index.ts` → `server.ts` → `connection.ts` → `router.ts` → `static/` → `http/` → `shared/`. Nunca o contrário (ex.: `http/` não importa `router.ts`).
- Todo arquivo novo deve se encaixar em uma dessas pastas. Se não se encaixar, proponha a pasta nova com justificativa.
- Ao criar um módulo novo, proponha também a atualização deste mapa.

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
npm run dev        # tsx watch src/index.ts (porta 8080)
npm test           # Vitest
npm run typecheck  # tsc --noEmit
npm run build      # compila para dist/
```

No Windows, rode o Vitest a partir de `D:\Projetos\frevo` (drive em maiúsculo): com `d:\` o Node carrega duas cópias do Vitest e todos os testes falham com "failed to find the runner".

Ambiente: Windows, Node.js 22+, TypeScript em modo estrito (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`).
