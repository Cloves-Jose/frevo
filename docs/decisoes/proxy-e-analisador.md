# Proxy e analisador separados

- Critério: funcionalidade que precisa **alterar ou desviar** a requisição fica no proxy; funcionalidade que só **observa** o tráfego fica no analisador.
- Motivos: manter análises pesadas fora do caminho crítico (latência), dependências diferentes (OpenAPI, Zod, Playwright não entram no proxy), menor superfície de ataque no proxy, testabilidade isolada e reaproveitamento do analisador com HAR de outras fontes.
- A fronteira entre os dois é o fluxo de eventos de tráfego em formato aberto, criado na Fase 3 da v1 para o dashboard. Projete esse formato pensando em consumidores futuros.
- Separação no código (monorepo com pacotes de proxy, analisador e dashboard), integração na experiência do usuário (uma instalação, um dashboard). O monorepo foi antecipado para a Fase 3, porque o dashboard já precisa de um contrato compartilhado com o proxy (`@frevo/events`); o analisador, quando sair das ideias futuras, entra como mais um pacote que depende só do `events`.
- O mesmo critério vale para o laboratório de segurança: análise passiva vai para o analisador; testes ativos e filtros em trânsito ficam no proxy.
