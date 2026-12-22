# Escopo do chaos

- Critério: entra o que o frevo faz melhor **por já estar no caminho da requisição e por mostrar no painel o que aconteceu**. O que outra ferramenta já faz bem, sem que o painel acrescente nada, fica de fora.
- Fica: latência e jitter, `500` intermitente, conexão derrubada e corpo cortado. O Toxiproxy e o WireMock também provocam esses problemas, mas aqui não há outra ferramenta para configurar, e a troca mostra onde falhou, por quê e que foi simulado.
- Fora, em definitivo (não são ideias futuras):
  - **banda limitada e cenários de rede ("3G"):** o DevTools e o Toxiproxy já fazem;
  - **perda de pacotes:** acima do TCP, o frevo não consegue descartar um pacote; o kernel retransmite, e a perda viraria só mais uma pausa, quase o mesmo que o jitter;
  - **backend fora do ar simulado:** parar o backend é mais simples e mais fiel, e o painel já mostra a queda e o 503;
  - **ligar e desligar pelo painel:** exigiria estado mutável, uma rota de escrita na 8081 e uma tela nova, só para evitar reiniciar o frevo.
