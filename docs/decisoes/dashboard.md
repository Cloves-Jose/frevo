# Dashboard

Confirmadas antes do design das telas; a especificação completa está no PDF de referência do autor (fora do repositório).

1. **Porta própria:** o dashboard roda em `localhost:8081` por padrão (o `--dashboard-host` o abre, para o contêiner), separado do proxy (um prefixo na 8080 tomaria rotas da aplicação e misturaria o tráfego do painel ao observado).
2. **Snapshot + SSE:** `GET /api/snapshot` ao abrir (configuração, backends, métricas, as últimas trocas, num buffer circular, e a última falha) e `GET /api/events` em SSE depois, com os eventos `exchange` (`started` e `finished`), `backend` (transições), `failure` (a troca que falhou por último, a cada falha nova) e `metrics` (a cada 1 s), e reconexão pelo `Last-Event-ID`. A API só lê, com uma exceção: `POST /api/exchanges/:id/replay`, que repete uma troca (Etapa 15). O chaos continua escolhido na linha de comando. Contra CSRF, a 8081 recusa um `Origin` que não seja o dela: uma página de outro site, aberta no navegador de quem usa o frevo, repetiria as requisições dele, com os cookies. Quem expõe a porta além da própria máquina assume o risco, como já assume ao expor os cabeçalhos.
3. **Sem corpos no painel:** só os tamanhos da requisição e da resposta. Para repetir uma troca, o servidor guarda o corpo da requisição na memória, até 64 KiB (no pior caso, 32 MiB nas últimas 500), sem mandá-lo ao painel; acima disso, e num pedido de WebSocket, a troca não pode ser repetida (`request.replayable`). A repetição passa pelo mesmo handler, com o limite e o chaos, e é uma troca nova, com `replayOf` e um `X-Request-Id` dela. Ela é uma cópia fiel, com o endereço do cliente da original: gasta a cota dele no limite (se o front levou 429, a repetição também leva), e o backend vê o mesmo `X-Forwarded-For`. A alternativa, o frevo como um cliente à parte, poupava a cota do front, mas mudava o IP que o backend vê sem ninguém perceber.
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
