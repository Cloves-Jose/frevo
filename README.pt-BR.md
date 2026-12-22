# frevo

[English](README.md) · Português · [Español](README.es.md)

**Um reverse proxy para desenvolvimento local que se comporta como o de produção e mostra o que aconteceu com cada requisição.**

Em desenvolvimento, o seu front-end fala direto com a API. Em produção, sempre existe alguém no meio: um proxy que aplica prazos e limites de tamanho, distribui a carga e devolve erros que o seu código nunca gerou. O frevo põe esse alguém na sua máquina, para esses bugs aparecerem antes do deploy.

![O painel do frevo: o tráfego ao vivo, um 504, a explicação de onde a requisição falhou, a repetição dela respondida com 200 e a mesma tela em português e espanhol](docs/images/dashboard-languages.gif)

## Comece em um comando

Com uma API rodando na porta 3000 e o Node.js 22.18 ou mais novo:

```bash
npx frevo-proxy --target localhost:3000
```

- Envie as requisições para **http://localhost:8080**, no lugar da porta 3000.
- Acompanhe cada uma no painel, em **http://localhost:8081**.

Sem arquivo de configuração e sem dependências. O `--help` explica todas as opções.

O frevo fala português, inglês e espanhol: o painel segue o navegador, e o terminal e as respostas de erro seguem o sistema. O `--lang en` escolhe outro idioma para os dois últimos.

## Instalação

O `npx` dispensa a instalação. Para manter o frevo no seu projeto e ter os tipos do `frevo.config.ts`:

```bash
npm install --save-dev frevo-proxy
```

O comando instalado se chama `frevo`. Use-o nos scripts do `package.json`:

```json
"scripts": {
  "proxy": "frevo --target localhost:3000"
}
```

Para ter o comando `frevo` em qualquer pasta, instale com `npm install --global frevo-proxy`.

> O pacote é o `frevo-proxy`. O pacote `frevo` do npm é de outro projeto.

## O que ele faz

| | |
|---|---|
| **Diz quem falhou** | Cada erro diz se veio do proxy ou do seu código, em qual trecho do caminho, e o que fazer |
| **Aplica limites** | Prazo de resposta (`504`), tamanho do corpo (`413`) e limite de requisições (`429`), como um proxy de produção |
| **Distribui a carga** | Repita o `--target` para round-robin ou least-connections, com health checks. Um estado guardado na memória de uma instância aparece na hora |
| **Quebra de propósito** | `--chaos unstable-backend` deixa o backend lento e instável, para você ver como o seu cliente reage |
| **Mostra cada cabeçalho** | O que o cliente enviou, o que o backend recebeu e por que cada um mudou, com as credenciais mascaradas |
| **Repete uma requisição** | Do painel, com o mesmo corpo e os mesmos cabeçalhos, para conferir uma correção sem refazer o caminho no front |
| **Explica bloqueios de CORS** | Qual cabeçalho falta, algo que só o navegador sabe e o backend nunca percebe |
| **Repassa streams** | Server-Sent Events, WebSocket e downloads grandes, sem acumular nada |

```bash
frevo --target localhost:3000 --chaos unstable-backend
frevo --target localhost:3000 --target localhost:3001 --balance least-connections
frevo --target localhost:3000 --strip-prefix /api --timeout 10s --rate-limit 10/s
```

Para atender mais de um serviço na mesma origem, ou guardar as opções junto com o projeto, crie um `frevo.config.ts`:

```ts
import type { FrevoConfig } from "frevo-proxy";

export default {
  routes: {
    "/api": { targets: ["localhost:3000"] },
    "/": { targets: ["localhost:5173"] },
  },
  profiles: {
    instavel: { chaos: "unstable-backend" }, // frevo --profile instavel
  },
} satisfies FrevoConfig;
```

## Documentação

- [Guia](docs/guia.md): todos os recursos, o arquivo de configuração, o Docker, os logs e a API do painel
- [Por que não usar só o proxy do Vite?](docs/proxy-do-vite.md): quais bugs de produção cada um reproduz, e quais o frevo não reproduz
- [Benchmarks](benchmarks/README.md): o método, os resultados e os limites deles
- [Changelog](CHANGELOG.md) (em inglês), [como contribuir](CONTRIBUTING.md#português) e [segurança](SECURITY.md#português)

## Não é para produção

O frevo é uma ferramenta de desenvolvimento. Ele não tem TLS, e o Nginx é cerca de 5 vezes mais rápido: com uma CPU para cada, o frevo atende cerca de 1.300 requisições por segundo, e o Nginx, 6.600. Na sua máquina, ele acrescenta menos de 1 ms a uma requisição típica.

## Feito do zero

Não há Express aqui, nem o `node:http`: o frevo lê e escreve HTTP/1.1 sobre sockets TCP crus (`node:net`), seguindo a [RFC 9112](https://www.rfc-editor.org/rfc/rfc9112). O parser, o keep-alive, o chunked, o backpressure, o balanceamento e o túnel de WebSocket estão todos neste repositório, e o pacote não tem dependências de runtime. O projeto nasceu para entender o que acontece entre os bytes que chegam a um socket e a resposta que sai dele.

Foi desenvolvido com a ajuda do Claude Code, com as decisões finais e a aprovação do autor.

O nome vem do [frevo](https://pt.wikipedia.org/wiki/Frevo), o ritmo de Recife conhecido pela velocidade e pelo movimento constante.

## Licença

[MIT](LICENSE)
