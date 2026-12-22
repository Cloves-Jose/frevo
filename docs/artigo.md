# Um contêiner parado derrubava os saudáveis: o que aprendi construindo um reverse proxy do zero

Estudo redes e sistemas operacionais pelos livros do Tanenbaum. Eles explicam o controle de fluxo do TCP, os sockets e as chamadas de sistema, mas eu queria ver isso acontecendo: o que existe, na prática, entre os bytes que chegam num socket e a resposta que sai dele?

Para descobrir, construí, com a ajuda de inteligência artificial, um servidor HTTP e um reverse proxy em TypeScript sem Express e sem o módulo `http` do Node: só o `node:net`, que entrega bytes, e a [RFC 9112](https://www.rfc-editor.org/rfc/rfc9112), que diz o que eles significam.

O resultado é o [frevo](https://github.com/Cloves-Jose/frevo), um proxy para desenvolvimento local que se comporta como o de produção e mostra o que aconteceu com cada requisição. Este texto conta seis coisas que aprendi no caminho. A última é a do título: um contêiner parado que derrubava os que estavam funcionando.

![O painel do frevo: o tráfego ao vivo, um 504 e a explicação de onde a requisição falhou](https://raw.githubusercontent.com/Cloves-Jose/frevo/main/docs/images/dashboard.gif)

## 1. Um evento `data` não é uma requisição

O primeiro servidor que todo mundo escreve com `node:net` é assim:

```ts
socket.on("data", (chunk) => {
  const request = parse(chunk.toString());
  socket.write(respond(request));
});
```

Funciona no primeiro teste com o `curl`, e está errado. O TCP entrega uma sequência de bytes, sem nenhuma marca de onde uma mensagem acaba. Uma requisição pode chegar em dez pedaços, um deles terminando no meio de `Content-Len`. E um pedaço pode trazer duas requisições e meia.

Quem dá a fronteira é o HTTP: a linha em branco encerra os cabeçalhos, e o `Content-Length` (ou o último chunk) encerra o corpo. Por isso o parser precisa de três respostas, e não de duas:

- **completa:** aqui está a requisição, e tantos bytes foram usados;
- **inválida:** recuse e feche a conexão;
- **incompleta:** ainda não dá para saber, espere mais bytes.

"Incompleta" não é um erro. Quando entendi isso, o resto do protocolo ficou mais simples.

A mesma ideia explica por que uma requisição malformada obriga a fechar a conexão: se não dá para saber onde ela termina, não dá para saber onde começa a próxima. É também a raiz do *request smuggling*, em que o proxy e o backend discordam sobre essa fronteira. Uma requisição com `Content-Length` e `Transfer-Encoding` ao mesmo tempo recebe um `400` no frevo, sem tentar adivinhar.

## 2. O buffer óbvio é quadrático

Para juntar os pedaços, o código natural é este:

```ts
this.pending = Buffer.concat([this.pending, chunk]);
```

Cada `concat` copia tudo o que já chegou. Com requisições pequenas, ninguém percebe. Quando permiti corpos maiores, um de 49 MB levava uns **5 segundos** só para ser acumulado, com o cliente e o servidor na mesma máquina.

A solução é a dos vetores dinâmicos: quando o espaço acaba, aloque o dobro e copie uma vez. Cada byte passa a ser copiado poucas vezes, e os mesmos 49 MB caíram para uns **0,25 segundo**.

## 3. Um prazo renovado não é um prazo

Um cliente que abre a conexão e não manda nada ocupa recursos do servidor. A primeira defesa é um prazo de ociosidade, renovado a cada byte que chega.

O ataque *slowloris* faz exatamente o que esse prazo permite: manda um byte a cada poucos segundos, para sempre. A conexão nunca fica ociosa, e a requisição nunca termina.

São necessários dois prazos. O de ociosidade é renovado. O da requisição começa no primeiro byte dela e **nunca** é renovado: ou ela chega inteira a tempo, ou recebe um `408`.

## 4. Backpressure atravessa o proxy inteiro

Um backend rápido manda um arquivo de 1 GB para um cliente numa rede lenta. Onde esse arquivo fica enquanto o cliente não o recebe? Se a resposta for "na memória do proxy", há um problema.

O Node avisa: `socket.write()` devolve `false` quando o buffer de envio passa do limite. Num proxy, não basta parar de escrever. É preciso parar de **ler** do backend:

```ts
if (!this.push(data)) {
  backendSocket.pause(); // quem lê está lento
}
```

Com o socket pausado, o Node para de ler, o buffer de recepção do sistema operacional enche, e a janela anunciada pelo TCP se fecha. O backend deixa de conseguir enviar. A lentidão do cliente chegou até ele sem nenhuma mensagem extra entre os dois: quem fez o trabalho foi o controle de fluxo do TCP, o mesmo que o Tanenbaum explica com diagramas.

Com isso, a memória usada não depende do tamanho da resposta: um download de 1 GB passa pelo proxy sem nunca estar inteiro nele.

## 5. "502" não diz quem falhou

Você recebe um `502`. Foi o proxy que não conseguiu falar com o backend, ou o backend que respondeu `502` porque *ele* não conseguiu falar com outro serviço? Só pelo status, não dá para saber.

Existe uma norma para isso, pouco conhecida: a [RFC 9209](https://www.rfc-editor.org/rfc/rfc9209), do cabeçalho `Proxy-Status`.

```
Proxy-Status: frevo; error=connection_refused; next-hop="localhost:3000"
Proxy-Status: frevo; received-status=502; next-hop="localhost:3000"
```

Na primeira linha, o proxy gerou o erro. Na segunda, ele só repassou o que o backend disse. O painel do frevo parte dessa distinção para mostrar em que trecho do caminho a requisição falhou.

Outra distinção útil é **quando** a falha aconteceu. Se a conexão com o backend nem abriu, ele não recebeu nada, e repetir em outra instância é seguro até para um `POST`. Se a conexão caiu depois, não dá para saber se o pedido foi gravado, e o frevo não repete.

## 6. O backend parado que derrubava os saudáveis

Este foi o bug mais interessante, e só apareceu no Docker.

O cenário: o frevo na frente de vários contêineres, sondando cada um a cada 2 segundos. Parei um deles. O esperado era ele sair do rodízio, e os outros seguirem. O que aconteceu foi um `503` em **metade das respostas**: os backends saudáveis também saíam.

A sonda era só uma conexão TCP, com 1 segundo de prazo. Só que, antes de conectar, é preciso descobrir o IP:

1. O nome de um contêiner parado deixa de existir, e o DNS do Docker leva **segundos** para dizer isso.
2. O Node resolve nomes com a `getaddrinfo`, uma função bloqueante do sistema, que por isso roda no *thread pool* da libuv. Ele tem 4 threads.
3. A libuv trata a resolução de nomes como trabalho lento, e só deixa esse tipo ocupar **metade** do pool: 2 vagas.
4. A sonda desistia depois de 1 segundo, mas a `getaddrinfo` não pode ser cancelada, e continuava ocupando a vaga. Dois segundos depois, vinha outra sonda, e outra vaga ocupada.

Com as duas vagas presas pelo contêiner parado, a consulta dos saudáveis esperava na fila, passava do prazo de 1 segundo, e o frevo concluía que eles estavam fora do ar.

A correção foi fazer consultas simultâneas ao mesmo nome virarem uma só:

```ts
return (hostname, options, callback) => {
  const others = waiting.get(hostname);
  waiting.set(hostname, [...(others ?? []), callback]);
  if (others === undefined) {
    resolve(hostname, options, (...answer) => answerAll(hostname, answer));
  }
};
```

Um nome lento passa a ocupar no máximo uma vaga. Para vários contêineres parados ao mesmo tempo, a imagem Docker também aumenta o pool, com `UV_THREADPOOL_SIZE=32`.

A lição que ficou: "assíncrono" descreve a interface, não a implementação. Por baixo de um `callback` pode haver uma fila com duas vagas.

## Quanto custa

Comparei com o Nginx, uma CPU para cada um, numa resposta de 1 KB:

| | Requisições por segundo | p50 | p99 |
|---|---:|---:|---:|
| frevo | 1.334 | 0,7 ms | 32,2 ms |
| Proxy mínimo com `node:http` | 4.822 | 0,6 ms | 1,9 ms |
| Nginx | 6.594 | 0,4 ms | 0,7 ms |

O Nginx é cerca de 5 vezes mais rápido, e é ele que você deve usar em produção. O dado que mais me interessou é a segunda linha: um proxy de menos de 20 linhas com o `http` do próprio Node faz 4.822. O meu, que escreve o protocolo em TypeScript e ainda registra cada troca para o painel, faz 28% disso.

O p99 também conta: uma em cada cem requisições leva 32 ms ou mais, porque, com uma CPU só, a coleta de lixo do Node para o atendimento. Para desenvolvimento local, menos de 1 ms na requisição típica não atrapalha. Para produção, seria um problema.

O método, as configurações e os limites desses números estão [no repositório](https://github.com/Cloves-Jose/frevo/blob/main/benchmarks/README.md).

## Como a IA entrou nisso

O frevo foi desenvolvido com o Claude Code. Boa parte do código, dos testes e da documentação, inclusive o rascunho deste artigo, foi gerada por ele. As decisões finais foram minhas: o que o frevo faz, o que fica de fora e como ele deve se comportar. Nada entrou sem a minha aprovação, com os testes passando.

Para mim, a IA é uma ferramenta que acelera a produção do código. Ela não dispensa entender o que foi produzido, e entender era o motivo do projeto. As regras que ela seguiu estão no [CLAUDE.md](https://github.com/Cloves-Jose/frevo/blob/main/CLAUDE.md) do repositório, e o que foi decidido em cada etapa, no [histórico](https://github.com/Cloves-Jose/frevo/blob/main/docs/historico.md).

## Para experimentar

Com uma API na porta 3000 e o Node.js 22.18 ou mais novo:

```bash
npx frevo-proxy --target localhost:3000 --chaos unstable-backend
```

Envie as requisições para a 8080 e abra o painel na 8081. O `--chaos` deixa o backend lento e instável de propósito: é um bom jeito de descobrir o que o seu front-end faz quando a API falha. As mensagens saem no idioma do seu sistema, e o painel, no do navegador: português, inglês ou espanhol.

O código está em [github.com/Cloves-Jose/frevo](https://github.com/Cloves-Jose/frevo), com a licença MIT. Se você estuda redes, recomendo o exercício: comece com o `net.createServer`, imprima os bytes que o `curl` envia e responda à mão. O resto vem da pergunta seguinte.
