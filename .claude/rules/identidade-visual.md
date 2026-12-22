---
paths:
  - "packages/dashboard/src/**/*.tsx"
  - "packages/dashboard/src/**/*.css"
---

# Identidade visual (design system)

A fonte da verdade é o design system do frevo: https://claude.ai/artifact/VHBtknsdKBUdLwPCYSzHsX (tokens em `project/tokens.json` e regras em `project/README.md`). Esta seção é uma cópia de consulta; se os dois divergirem, vale o design system, e esta seção deve ser atualizada junto.

Use estes valores quando o autor pedir para aplicar a identidade (no dashboard, no README, na documentação ou em peças de divulgação). O tema de `packages/dashboard/src/app/styles/index.css` segue esta paleta desde a 3.4: os componentes usam os nomes dos tokens (`bg-surface`, `text-ink-muted`, `text-heading-1`), e um selo de status nunca usa a cor do acento (no escuro, `accent` e `warning` ficam a ΔE 11; no claro, `accent-ink` e `info` a ΔE 16). Mudar um valor é decisão do autor, no design system primeiro.

## Princípios

- **A marca não compete com o status.** Na interface, cor significa estado: `accent` (amarelo) é o único acento, e `success`, `info`, `warning` e `danger` ficam para os códigos HTTP.
- **Vermelho nunca é marca.** Na interface, vermelho é sempre `danger` (falha do proxy ou do backend).
- **Status nunca só por cor:** todo selo mostra o código (`502`, `504`) ou um ícone ao lado. `success` é teal, fora do eixo vermelho–verde.
- **Identidade fora da interface:** as cores `sombrinha-*` e `olinda-*` aparecem só no logo, na capa do README, em slides e nas redes sociais, nunca nas telas do dashboard.
- **No tema claro, o amarelo é só preenchimento**, com texto em `on-accent`; nunca como cor de texto (1.65:1 sobre o fundo).

## Cores da interface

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

## Cores de identidade (fora da interface)

`sombrinha-amarelo` `#FFC93C`, `sombrinha-azul` `#2E6BFF`, `sombrinha-vermelho` `#E5484D` (só detalhes pequenos), `sombrinha-verde` `#2BB673`, `olinda-terracota` `#C8553D`, `olinda-ocre` `#E0A43A`.

## Tipografia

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

## Espaçamento e forma

- Espaço: `space-1` 4px, `space-2` 8px, `space-3` 12px, `space-4` 16px, `space-6` 24px, `space-8` 32px, `space-12` 48px.
- Raios: `radius-sm` 4px (selos, código), `radius-md` 6px (botões, campos), `radius-lg` 10px (painéis, cartões), `radius-pill` 999px (chips de chaos).
- Linhas de requisição: padding `space-3` na vertical e `space-4` na horizontal; painéis em `surface` com `radius-lg` e padding `space-4`, separados por `space-6`.
- Sem sombras na interface: a separação vem de `surface`, `surface-raised` e `border`.

## Tom das mensagens

Português do Brasil, frases curtas, voz ativa. Erros dizem o que aconteceu, de onde veio (proxy ou backend) e o que fazer, nessa ordem, com um link "Entenda este erro". Rótulos e botões em caixa de frase, sem ponto final e sem emoji.
