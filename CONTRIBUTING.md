# Contributing to frevo

English · [Português](#português) · [Español](#español)

frevo is maintained by one person, in their spare time. Issues and pull requests are usually answered within two weeks. Issues and pull requests are welcome in English, Portuguese or Spanish.

Found a vulnerability? Do not open an issue: see [SECURITY.md](SECURITY.md).

## What is welcome

- **Bug reports** with the command or `frevo.config.ts` you used, what you expected and what happened. The `Proxy-Status` header and the output of `--log-level debug` help a lot. Remove credentials before pasting anything.
- **Bug fixes** with a test that fails without them.
- **Documentation** fixes and clearer error messages.
- **Features:** open an issue first. frevo is a reverse proxy for local development, and what does not serve that purpose stays out, even when it is a good idea.

## What is not accepted

- Runtime dependencies in `packages/proxy` or `packages/events`, or the use of `node:http`. Implementing the protocol from scratch is the point of the project.
- TLS, HTTP/2 and caching, for now: they are outside the scope of version 1.
- Process management, bandwidth limits and packet loss simulation: Docker Compose, DevTools and Toxiproxy already do them well.

## Running it

You need Node.js 22.18 or newer.

```bash
npm install
npm run build && npm start -- --target localhost:3000   # the compiled frevo, with the dashboard on 8081
npm run dev -- --target localhost:3000                  # the proxy, restarted on every change
npm run dev:dashboard                                   # the dashboard on 5173, next to the command above
```

The dashboard on 8081 is the last build; while working on it, use 5173. When running from the repository, `frevo.config.ts` is read from `packages/proxy`.

## Checking a change

```bash
npm run typecheck      # the types of every package, and the dashboard's architecture
npm test               # every test
npm run test:package   # packs, installs in an empty folder and tests it
npm run test:image     # builds and tests the Docker image (needs Docker)
npm run benchmark      # about 11 minutes, needs Docker and 8 CPUs
```

Run the first two before opening a pull request. CI runs all but the benchmark, on Linux, macOS and Windows (the image, only on Linux).

## Where things are

| Folder | What it has |
|---|---|
| `packages/proxy` | the server and the proxy, published as `frevo-proxy` |
| `packages/events` | the format of the traffic events, shared by the proxy and the dashboard |
| `packages/dashboard` | the dashboard, in React |
| `benchmarks` | frevo against Nginx |
| `docs` | the guide and the Vite comparison, in the three languages, and the test that compares them |

[CLAUDE.md](CLAUDE.md) (in Portuguese) has the full map, the design decisions and the code standards.

## Conventions

- Code comments, test names and commit messages are in Portuguese, following [Conventional Commits](https://www.conventionalcommits.org) (`fix: ...`, `feat: ...`). If you do not write Portuguese, use English, and it will be translated.
- Small functions, descriptive names, and comments only for what the code cannot say.
- When a change affects who uses frevo, update the README and the guide in the three languages, and the [CHANGELOG](CHANGELOG.md). Not fluent in one of them? Write the ones you know and say so in the pull request.

---

## Português

O frevo é mantido por uma pessoa só, no tempo livre. Issues e pull requests costumam ter resposta em até duas semanas, e podem ser escritos em português, inglês ou espanhol.

Encontrou uma vulnerabilidade? Não abra uma issue: veja o [SECURITY.md](SECURITY.md#português).

### O que é bem-vindo

- **Relatos de bugs** com o comando ou o `frevo.config.ts` usado, o que você esperava e o que aconteceu. O cabeçalho `Proxy-Status` e a saída do `--log-level debug` ajudam muito. Tire as credenciais antes de colar qualquer coisa.
- **Correções de bugs** com um teste que falha sem elas.
- **Documentação** corrigida e mensagens de erro mais claras.
- **Funcionalidades:** abra uma issue antes. O frevo é um reverse proxy para desenvolvimento local, e o que não serve a isso fica de fora, mesmo sendo uma boa ideia.

### O que não é aceito

- Dependências de runtime no `packages/proxy` ou no `packages/events`, ou o uso do `node:http`. Implementar o protocolo do zero é a razão do projeto.
- TLS, HTTP/2 e cache, por enquanto: estão fora do escopo da versão 1.
- Gerência de processos, limite de banda e simulação de perda de pacotes: o Docker Compose, o DevTools e o Toxiproxy já fazem bem.

### Como rodar

É preciso o Node.js 22.18 ou mais novo.

```bash
npm install
npm run build && npm start -- --target localhost:3000   # o frevo compilado, com o painel na 8081
npm run dev -- --target localhost:3000                  # o proxy, reiniciado a cada mudança
npm run dev:dashboard                                   # o painel na 5173, junto com o comando acima
```

O painel da 8081 é o do último build; para mexer nele, use a 5173. A partir do repositório, o `frevo.config.ts` é lido da pasta `packages/proxy`.

### Como conferir uma mudança

```bash
npm run typecheck      # os tipos de todos os pacotes e a arquitetura do painel
npm test               # todos os testes
npm run test:package   # empacota, instala numa pasta vazia e testa
npm run test:image     # constrói e testa a imagem Docker (precisa do Docker)
npm run benchmark      # uns 11 minutos, precisa do Docker e de 8 CPUs
```

Rode os dois primeiros antes de abrir um pull request. O CI roda todos, menos o benchmark, em Linux, macOS e Windows (a imagem, só no Linux).

### Onde está cada coisa

| Pasta | O que tem |
|---|---|
| `packages/proxy` | o servidor e o proxy, publicado como `frevo-proxy` |
| `packages/events` | o formato dos eventos de tráfego, comum ao proxy e ao painel |
| `packages/dashboard` | o painel, em React |
| `benchmarks` | o frevo contra o Nginx |
| `docs` | o guia e a comparação com o Vite, nos três idiomas, e o teste que os compara |

O [CLAUDE.md](CLAUDE.md) tem o mapa completo, as decisões de projeto e os padrões de código.

### Convenções

- Comentários, nomes de testes e mensagens de commit em português, no formato [Conventional Commits](https://www.conventionalcommits.org/pt-br) (`fix: ...`, `feat: ...`).
- Funções pequenas, nomes descritivos e comentários só para o que o código não consegue dizer.
- Quando a mudança afeta quem usa o frevo, atualize o README e o guia nos três idiomas, e o [CHANGELOG](CHANGELOG.md). Não domina um deles? Escreva os que souber e avise no pull request.

---

## Español

A frevo lo mantiene una sola persona, en su tiempo libre. Las issues y los pull requests suelen tener respuesta en un plazo de dos semanas, y pueden escribirse en español, inglés o portugués.

¿Encontraste una vulnerabilidad? No abras una issue: mira [SECURITY.md](SECURITY.md#español).

### Qué es bienvenido

- **Informes de bugs** con el comando o el `frevo.config.ts` que usaste, qué esperabas y qué pasó. La cabecera `Proxy-Status` y la salida de `--log-level debug` ayudan mucho. Quita las credenciales antes de pegar nada.
- **Correcciones de bugs** con un test que falla sin ellas.
- **Documentación** corregida y mensajes de error más claros.
- **Funciones nuevas:** abre antes una issue. frevo es un reverse proxy para desarrollo local, y lo que no sirve a ese propósito queda fuera, aunque sea una buena idea.

### Qué no se acepta

- Dependencias de runtime en `packages/proxy` o `packages/events`, o el uso de `node:http`. Implementar el protocolo desde cero es la razón de ser del proyecto.
- TLS, HTTP/2 y caché, por ahora: están fuera del alcance de la versión 1.
- Gestión de procesos, límites de ancho de banda y simulación de pérdida de paquetes: Docker Compose, DevTools y Toxiproxy ya lo hacen bien.

### Cómo ejecutarlo

Necesitas Node.js 22.18 o más reciente.

```bash
npm install
npm run build && npm start -- --target localhost:3000   # el frevo compilado, con el panel en el 8081
npm run dev -- --target localhost:3000                  # el proxy, reiniciado con cada cambio
npm run dev:dashboard                                   # el panel en el 5173, junto con el comando anterior
```

El panel del 8081 es el del último build; para trabajar en él, usa el 5173. Desde el repositorio, `frevo.config.ts` se lee de la carpeta `packages/proxy`.

### Cómo revisar un cambio

```bash
npm run typecheck      # los tipos de todos los paquetes y la arquitectura del panel
npm test               # todos los tests
npm run test:package   # empaqueta, instala en una carpeta vacía y prueba
npm run test:image     # construye y prueba la imagen Docker (necesita Docker)
npm run benchmark      # unos 11 minutos, necesita Docker y 8 CPU
```

Ejecuta los dos primeros antes de abrir un pull request. El CI los ejecuta todos, menos el benchmark, en Linux, macOS y Windows (la imagen, solo en Linux).

### Dónde está cada cosa

| Carpeta | Qué tiene |
|---|---|
| `packages/proxy` | el servidor y el proxy, publicado como `frevo-proxy` |
| `packages/events` | el formato de los eventos de tráfico, común al proxy y al panel |
| `packages/dashboard` | el panel, en React |
| `benchmarks` | frevo contra Nginx |
| `docs` | la guía y la comparación con Vite, en los tres idiomas, y el test que los compara |

[CLAUDE.md](CLAUDE.md) (en portugués) tiene el mapa completo, las decisiones de diseño y las normas del código.

### Convenciones

- Los comentarios, los nombres de los tests y los mensajes de commit están en portugués, en el formato [Conventional Commits](https://www.conventionalcommits.org/es) (`fix: ...`, `feat: ...`). Si no escribes portugués, usa el inglés, y se traducirán.
- Funciones pequeñas, nombres descriptivos y comentarios solo para lo que el código no puede decir.
- Cuando un cambio afecta a quien usa frevo, actualiza el README y la guía en los tres idiomas, y el [CHANGELOG](CHANGELOG.md). ¿No dominas alguno? Escribe los que sepas y dilo en el pull request.
