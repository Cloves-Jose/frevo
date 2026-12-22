# Simulação de deploy fora do escopo

O frevo não gerencia processos do backend: subir, reiniciar e encerrar instâncias fica de fora em definitivo (não é ideia futura), pelo mesmo critério do chaos.

- **O que o frevo faz melhor já existe:** com dois `--target`, reiniciar uma instância já exercita o rodízio, a repetição no próximo backend e a volta pela sonda, e o painel mostra a queda e cada falha. Medido com duas instâncias de 200 ms: reinício ordenado, nenhum erro em 161 requisições; reinício abrupto, 4 respostas 502 em 162.
- **O que faltaria é trabalho de outra ferramenta:** o Docker Compose e o PM2 já sobem e reiniciam processos. No frevo, exigiria comando de partida, portas, logs e limpeza de processos órfãos.
- **No Windows não funcionaria:** um processo não consegue enviar a outro um `SIGTERM` que ele possa tratar, e o caso ordenado, o que interessa, não daria para simular.
- Fica no lugar dela um guia em `docs/` (o ensaio de deploy com dois `--target`) e o encerramento ordenado do próprio frevo (10.2).
