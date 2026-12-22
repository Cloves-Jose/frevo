# Pacote do painel (`@frevo/dashboard`)

Os caminhos são relativos a esta pasta. As regras gerais estão no `CLAUDE.md` da raiz, e as decisões, em [docs/decisoes/dashboard.md](../../docs/decisoes/dashboard.md).

## Estrutura

Feature-Sliced Design 2.1, conferido pelo steiger no `typecheck`: `app` → `pages` → `widgets` → `features` → `entities` → `shared`, cada camada importando só as de baixo. As fatias de uma camada não se importam, e quem está fora só usa o `index.ts` da fatia. Só existem as camadas que têm conteúdo. Os segmentos são `model`, `api`, `ui`, `lib`, `config` e `i18n`.

## Dados

- O painel só espelha o servidor: não guarda histórico nem calcula agregados. Uma métrica nova vem pronta no snapshot e no stream.
- Leia o tráfego com `useTrafficSelector` e um seletor nomeado de `traffic-selectors.ts`. O seletor devolve o que já está no estado, sem montar objeto novo, senão o componente redesenha a cada evento.
- As linhas das tabelas são memorizadas, e a lista do tráfego ao vivo é virtualizada, com linhas de altura fixa.
- Cabeçalhos com credenciais ficam mascarados até a pessoa revelar, inclusive no "Copiar como curl".

## Interface

- A CSP da 8081 é `default-src 'self'`: nada de CSS-in-JS em tempo de execução, script embutido, nem fonte ou ícone de CDN.
- Biblioteca nova só por usabilidade ou acessibilidade, pelos critérios da decisão 6. Nada de `clsx`, `tailwind-merge`, React Query ou Zustand.
- Só os tokens do design system existem como cores (`bg-surface`, `text-ink-muted`), e não há sombras. As regras estão em `.claude/rules/identidade-visual.md`.
- Os textos ficam no `i18n/` da fatia, em português, inglês e espanhol, lidos por `useMessages`; uma tradução que falta não compila.
- Um filtro ou estado que vale guardar vai na URL; o `localStorage` só tem o tema e o idioma.

## Testes

`.test.ts` roda no Node (modelo, transporte e contas), e `.test.tsx`, no jsdom. Componentes são testados pelo que a pessoa e o leitor de tela percebem (papéis, nomes, `aria-*`), e não pelas classes. Rolagem e layout não existem no jsdom: confira num navegador.
