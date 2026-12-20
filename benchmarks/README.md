# Benchmarks

Quanto o frevo custa, comparado ao Nginx e ao mínimo que um proxy em Node custa. O frevo é um proxy para desenvolvimento local: a pergunta aqui não é se ele vence o Nginx, e sim se ele atrapalha quem o usa.

## Resultados

Medido em 20/12/2026, num Intel Core i5-10300H com Windows 11 e Docker 29.3.1 (WSL2). Cada número é a mediana de 3 rodadas; todas estão em [results.json](results.json).

| | Requisições por segundo | p50 | p99 | Corpo de 10 MB | Memória |
|---|---:|---:|---:|---:|---:|
| Sem proxy | 32.673 | 0,2 ms | 0,5 ms | 6.817 MB/s | — |
| **frevo** | **1.334** | **0,7 ms** | **32,2 ms** | **342 MB/s** | **199 MiB** |
| Proxy mínimo com node:http | 4.822 | 0,6 ms | 1,9 ms | 332 MB/s | 178 MiB |
| Nginx | 6.594 | 0,4 ms | 0,7 ms | 404 MB/s | 21 MiB |
| frevo, uma conexão por requisição | 1.209 | 1,4 ms | 44,4 ms | 276 MB/s | 201 MiB |
| Nginx, uma conexão por requisição | 3.608 | 0,4 ms | 1,8 ms | 396 MB/s | 19 MiB |

As quatro primeiras linhas reaproveitam as conexões com o backend, o padrão do frevo. As duas últimas abrem uma por requisição, o que o frevo faz com `reuseConnections: false` e em todo `POST` e `PATCH`.

## Como ler

- **Para desenvolver, sobra.** O frevo acrescenta cerca de meio milissegundo a uma requisição típica, e mais de mil por segundo é bem mais do que um navegador e uma API em desenvolvimento geram.
- **O Nginx é muito mais rápido:** cerca de 5 vezes. Para produção, use o Nginx ou um load balancer.
- **A maior parte da distância é do frevo, e não do Node.** Um proxy de 20 linhas com o `node:http`, sem log, sem métricas e sem tratar erros, faz 4.822. O frevo faz 28% disso: é o preço do registro de cada troca, das métricas, do log e do protocolo escrito em TypeScript. Na latência típica, que é o que se sente ao desenvolver, os dois quase empatam.
- **Reaproveitar conexões corta a latência do frevo pela metade**, de 1,4 para 0,7 ms, mas acrescenta só uns 10% de vazão: com a CPU no limite, o que pesa é o trabalho de cada requisição.
- **O p99 do frevo fica entre 24 e 37 ms.** Com uma CPU só, a coleta de lixo do Node para o atendimento por uns 10 ms, às vezes 20, cerca de duas vezes por segundo nesta carga.
- **Corpos grandes passam em stream**, sem serem guardados: a vazão fica a 85% da do Nginx.

## Como foi medido

- **Uma CPU por proxy**, só dele (`--cpuset-cpus`), com a outra metade do núcleo físico parada. O backend e o gerador de carga ficam em outras CPUs.
- **Um proxy de cada vez**, num contêiner novo a cada rodada, depois de 5 s de aquecimento. As rodadas alternam os alvos, para o que a máquina fizer no meio atingir a todos.
- **O backend** é um Nginx que só entrega arquivos, muito mais rápido que qualquer proxy da tabela.
- **O frevo na configuração padrão**, com log, métricas e painel ligados (sem ninguém com o painel aberto). O Nginx, com o log de acesso, que também é o padrão dele. As configurações estão em [nginx/](nginx/).
- **A carga** vem do [oha](https://github.com/hatoo/oha). Uma medição com qualquer resposta diferente de 200 é recusada.

| Coluna | Carga |
|---|---|
| Requisições por segundo | 50 conexões, o mais rápido possível, por 10 s, com uma resposta de 1 KB |
| p50 e p99 | 500 requisições por segundo em 6 conexões, as que um navegador abre por servidor, por 10 s, com uma resposta de 1 KB; abaixo da capacidade de todos, com o atraso das requisições em espera contado |
| Corpo de 10 MB | 4 conexões, por 10 s |
| Memória | o maior uso do contêiner em todas as cargas acima |

## O que estes números não dizem

- **Valem para esta máquina.** O WSL2 e um processador de notebook deixam tudo mais lento que um servidor Linux. Compare as linhas entre si, e não com benchmarks de outras fontes.
- **O computador varia entre medições.** Um notebook aquece e perde velocidade: até o backend sem proxy mudou entre as rodadas. Por isso elas alternam os alvos, e só vale comparar linhas da mesma tabela.
- **Uma CPU só** favorece a comparação por núcleo. O Nginx usa todos os núcleos com mais workers; o frevo é um processo só.
- **Não medem** HTTPS, HTTP/2, WebSocket nem corpos de requisição.

## Como repetir

Com o Docker rodando e pelo menos 8 CPUs, na raiz do repositório:

```bash
npm install
npm run benchmark   # cerca de 13 minutos; feche o que puder antes
```
