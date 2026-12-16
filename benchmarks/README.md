# Benchmarks

Quanto o frevo custa, comparado ao Nginx e ao mínimo que um proxy em Node custa. O frevo é um proxy para desenvolvimento local: a pergunta aqui não é se ele vence o Nginx, e sim se ele atrapalha quem o usa.

## Resultados

Medido em 16/12/2026, num Intel Core i5-10300H com Windows 11 e Docker 29.3.1 (WSL2). Cada número é a mediana de 3 rodadas; todas estão em [results.json](results.json).

| | Requisições por segundo | p50 | p99 | Corpo de 10 MB | Memória |
|---|---:|---:|---:|---:|---:|
| Sem proxy | 39.289 | 0,2 ms | 0,5 ms | 7.343 MB/s | — |
| **frevo** | **979** | **1,4 ms** | **34,9 ms** | **307 MB/s** | **204 MiB** |
| Proxy mínimo com node:http | 1.341 | 1,2 ms | 11,9 ms | 293 MB/s | 204 MiB |
| Nginx, uma conexão por requisição | 4.042 | 0,5 ms | 1,4 ms | 422 MB/s | 18 MiB |
| Nginx, conexões reaproveitadas | 7.578 | 0,4 ms | 0,9 ms | 450 MB/s | 23 MiB |

## Como ler

- **Para desenvolver, sobra.** O frevo acrescenta cerca de 1 ms a uma requisição típica, e quase mil por segundo é bem mais do que um navegador e uma API em desenvolvimento geram.
- **O Nginx é muito mais rápido:** 4 vezes no mesmo regime de conexões, e quase 8 na configuração recomendada. Para produção, use o Nginx ou um load balancer.
- **Boa parte da distância é o Node.** Um proxy de 20 linhas com o `node:http`, sem log, sem métricas e sem tratar erros, fica em 1.341. O frevo faz 27% menos que ele, e é esse o preço do registro de cada troca, das métricas, do log e do protocolo escrito em TypeScript.
- **Reaproveitar conexões vale quase o dobro** no Nginx. O frevo abre uma conexão com o backend por requisição; um pool é o ganho mais óbvio que resta.
- **O p99 do frevo varia** de 31 a 46 ms entre as rodadas, e o do proxy mínimo, de 5 a 64. Com uma CPU só, a coleta de lixo do Node para o atendimento.
- **Corpos grandes passam em stream**, sem serem guardados: a vazão fica a 70% da do Nginx.

## Como foi medido

- **Uma CPU por proxy**, só dele (`--cpuset-cpus`), com a outra metade do núcleo físico parada. O backend e o gerador de carga ficam em outras CPUs.
- **Um proxy de cada vez**, num contêiner novo a cada rodada, depois de 5 s de aquecimento. As rodadas alternam os alvos, para o que a máquina fizer no meio atingir a todos.
- **O backend** é um Nginx que só entrega arquivos, muito mais rápido que qualquer proxy da tabela.
- **O frevo na configuração padrão**, com log, métricas e painel ligados (sem ninguém com o painel aberto). O Nginx, com o log de acesso, que também é o padrão dele. As configurações estão em [nginx/](nginx/).
- **A carga** vem do [oha](https://github.com/hatoo/oha). Uma medição com qualquer resposta diferente de 200 é recusada.

| Coluna | Carga |
|---|---|
| Requisições por segundo | 50 conexões, o mais rápido possível, por 10 s, com uma resposta de 1 KB |
| p50 e p99 | 500 requisições por segundo, por 10 s, com uma resposta de 1 KB; abaixo da capacidade de todos, com o atraso das requisições em espera contado |
| Corpo de 10 MB | 4 conexões, por 10 s |
| Memória | o maior uso do contêiner em todas as cargas acima |

## O que estes números não dizem

- **Valem para esta máquina.** O WSL2 e um processador de notebook deixam tudo mais lento que um servidor Linux. Compare as linhas entre si, e não com benchmarks de outras fontes.
- **Uma CPU só** favorece a comparação por núcleo. O Nginx usa todos os núcleos com mais workers; o frevo é um processo só.
- **Não medem** HTTPS, HTTP/2, WebSocket nem corpos de requisição.

## Como repetir

Com o Docker rodando e pelo menos 8 CPUs, na raiz do repositório:

```bash
npm install
npm run benchmark   # cerca de 11 minutos; feche o que puder antes
```
