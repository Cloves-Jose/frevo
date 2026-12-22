# Pool de conexões com o backend

1. **Um pool só, por endereço de backend**, para todas as rotas, como a saúde e as requisições em andamento.
2. **Ligado por padrão**, com `reuseConnections: false` só no `frevo.config.ts`, para um backend que se dê mal com ele.
3. **Só volta ao pool a conexão limpa:** requisição enviada inteira, resposta lida até o fim, sem bytes sobrando e sem o backend pedir para fechar.
4. **Uma parada vive 4 s**, ou 1 s a menos que o `Keep-Alive: timeout` do backend: o Node fecha as dele em 5 s, e quem desiste primeiro deve ser o frevo.
5. **Até 64 paradas por backend**, sem limite para as em uso (nenhuma requisição espera numa fila); a usada por último sai primeiro.
6. **`POST` e `PATCH` sempre por uma conexão nova**, que depois vai para o pool. Uma conexão parada pode estar sendo fechada pelo backend no instante em que a requisição sai por ela, e não há como saber se ele a processou: repetir poderia gravar duas vezes, e não repetir daria um 502 aleatório. O custo aceito é que uma carga só de `POST` ainda abre uma conexão por requisição. Alternativa, se um dia incomodar: aceitar no `POST` as paradas há menos de 1 s, com um 502 raro quando o backend reinicia.
7. **Os métodos idempotentes são repetidos uma vez** (RFC 9110 §9.2.2), por uma conexão nova com o mesmo backend, se a reaproveitada cair antes do primeiro byte da resposta. Um timeout nunca é repetido.
8. **Uma parada que fecha não muda a saúde do backend**; um backend que cai ou volta perde as paradas dele.
9. **WebSocket fora do pool.**
10. **O painel diz quando a conexão foi reaproveitada.**

Fora do escopo: limite de conexões simultâneas com fila, reaproveitamento nas sondas, prazos configuráveis e HTTP/2.
