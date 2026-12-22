# O `frevo.config.ts`

1. **Carregamento pelo próprio Node**, que apaga os tipos, sem dependências: o Node mínimo é o 22.18. Sem `defineConfig`, porque com `npx` o pacote não está instalado no projeto e o import falharia; o `import type` é apagado e funciona.
2. **Os mesmos textos da linha de comando** (`"30s"`, `"10/s"`), pelos mesmos interpretadores e com as mesmas mensagens.
3. **Precedência:** linha de comando, perfil, opções gerais, padrões. Um `--target` substitui os backends do arquivo e todas as rotas dele.
4. **Escolha da rota:** vence o prefixo mais longo, sem depender da ordem; sem rota para o caminho, 404 do frevo dizendo quais existem.
5. **Onde cada opção vale:** balanceamento e reescrita são por rota; limite de requisições, chaos e prazos são gerais. O `balance` e o `rewriteTo` de uma rota valem sobre o `balance` e o `stripPrefix` gerais, mesmo os da linha de comando, por serem mais específicos.
6. **O arquivo é código e roda na partida:** só é procurado na pasta atual ou no `--config`, e o log diz qual foi lido.

Fora da v1: limite da cabeça configurável (16 KiB já é o padrão do Node), sonda HTTP num caminho (a sonda TCP já tira e devolve o backend ao rodízio) e recarregar o arquivo ao salvar (exigiria trocar o estado com requisições em andamento).
