# Escopo e ideias futuras

O frevo é um **reverse proxy para desenvolvimento local com paridade de produção**. O que não serve a isso fica de fora ou em "Ideias futuras".

## Público e princípios de produto

O público inclui desenvolvedores back-end júnior e pleno, não só sênior. Considere estes princípios ao projetar qualquer mudança:

1. **Zero configuração para começar:** `npx frevo-proxy --target localhost:3000` precisa funcionar sem ler documentação. Todo recurso novo tem um padrão sensato. O `frevo.config.ts` continua existindo como opção para desenvolvedores experientes configurarem rotas, backends, limites, timeouts e perfis de chaos; quando presente, ele sobrescreve os padrões. Todo recurso configurável deve funcionar nos dois caminhos: padrão sem configuração e personalizado pelo arquivo.
2. **Mensagens educativas:** cada erro exibido no dashboard tem uma explicação curta e um link para aprofundar. Os eventos de tráfego devem carregar informação suficiente para gerar essas explicações, como qual salto falhou e se o erro veio do proxy ou do backend.
3. **Chaos com um cenário pronto:** `--chaos unstable-backend` mostra como o cliente reage a um backend lento e instável, sem exigir que a pessoa conheça os parâmetros (latência, jitter, probabilidade de cada falha).

## Ideias futuras

Registradas para reavaliação; nenhuma está planejada, e só começam a pedido do autor.

- Chinês simplificado no painel, nas mensagens e na documentação: só com uma pessoa fluente para revisar. A IBM Plex não tem os caracteres, que saem na fonte do sistema, e não há espaço entre as frases.
- Imagem também no Docker Hub, além do GitHub Container Registry, que continuaria como o endereço principal: ajuda quem procura imagens por lá, mas exige guardar um token de acesso no GitHub (hoje nenhuma publicação tem segredo fixo), e o Docker Hub limita os downloads sem login. Reavaliar se alguém pedir ou se os downloads da imagem crescerem.
- HTTPS local com `node:tls`, CA própria e domínios `.test`; cache de respostas e gzip.
- No painel: o resumo de uma rota no último minuto no detalhe de uma troca (trocas, falhas por tipo e p95, com "Ver estas trocas no tráfego"), que pela [decisão 7 do dashboard](dashboard.md) exige métricas por rota no servidor e a definição de rota (método e caminho exato). A gravação e a reprodução de sessões inteiras continuam nas ferramentas de construção; a repetição de uma troca entrou na Etapa 15.
- Laboratório de segurança: análise passiva, testes ativos só contra alvos declarados pelo usuário, aplicação vulnerável de exemplo, receptor de CSP, forward auth e fuzzing de protocolo.
- Ferramentas de construção no proxy: mocks, gravação e reprodução, exportação HAR, shadow traffic, mascaramento de dados pessoais e túnel para webhooks.
- Ferramentas de construção no analisador: validação contra OpenAPI, inferência de tipos TypeScript/Zod, breaking changes, geração de testes, lint de HTTP e detecção de dados pessoais (LGPD).
