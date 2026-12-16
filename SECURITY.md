# Security policy

English · [Português](#português)

## Reporting a vulnerability

Please do not open a public issue. Use the private form: **[Report a vulnerability](https://github.com/Cloves-Jose/frevo/security/advisories/new)**, in English or Portuguese.

Tell us the version, the command or configuration you used and the steps to reproduce it. Remove real credentials from what you send.

frevo is maintained by one person. Expect a first answer within 7 days. The fix is published before the details, and you are credited unless you prefer not to be.

## Supported versions

Only the latest version gets security fixes.

## What counts

frevo is a development tool that runs on your own machine and sees real credentials. These are vulnerabilities:

- another site or another machine reading the dashboard or its API with the default options (including DNS rebinding);
- the client and the backend disagreeing about where a request ends (request smuggling);
- reading files outside the public folder;
- credentials written to the log, or shown on the dashboard without being asked for;
- a request that crashes frevo or makes it use unlimited memory.

These are not:

- exposing frevo to the Internet or using it in production, which it is not made for;
- opening the dashboard to the network with `--dashboard-host` or Docker's `-p 8081:8081`, which frevo warns about;
- `frevo.config.ts` running code: it is a program you wrote, like `vite.config.ts`;
- credentials present in the dashboard API and in the exported file, which is documented;
- failures caused by `--chaos`.

---

## Português

### Como relatar uma vulnerabilidade

Por favor, não abra uma issue pública. Use o formulário privado: **[Report a vulnerability](https://github.com/Cloves-Jose/frevo/security/advisories/new)**, em português ou em inglês.

Diga a versão, o comando ou a configuração usada e os passos para reproduzir. Tire as credenciais reais do que enviar.

O frevo é mantido por uma pessoa só. Espere uma primeira resposta em até 7 dias. A correção é publicada antes dos detalhes, com o crédito a quem relatou, a não ser que a pessoa prefira o contrário.

### Versões atendidas

Só a versão mais recente recebe correções de segurança.

### O que conta

O frevo é uma ferramenta de desenvolvimento, que roda na sua máquina e vê credenciais reais. São vulnerabilidades:

- outro site ou outra máquina conseguir ler o painel ou a API dele com as opções padrão (inclusive por DNS rebinding);
- o cliente e o backend discordarem de onde uma requisição termina (request smuggling);
- a leitura de arquivos fora da pasta pública;
- credenciais escritas no log, ou mostradas no painel sem que a pessoa peça;
- uma requisição que derruba o frevo ou o faz usar memória sem limite.

Não são:

- expor o frevo à Internet ou usá-lo em produção, para o que ele não foi feito;
- abrir o painel para a rede com o `--dashboard-host` ou com o `-p 8081:8081` do Docker, sobre o que o frevo avisa;
- o `frevo.config.ts` executar código: ele é um programa que você escreveu, como o `vite.config.ts`;
- as credenciais presentes na API do painel e no arquivo exportado, o que está documentado;
- as falhas provocadas pelo `--chaos`.
