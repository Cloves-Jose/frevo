# Idiomas

1. **Idiomas:** português do Brasil, inglês e espanhol.
2. **No painel:** o idioma do navegador, com um seletor ao lado da troca de tema. O seletor mostra o idioma atual: só o ícone não parecia uma escolha, e um modal, para três idiomas, seria um clique a mais. Ele não muda o terminal nem as respostas de erro (`--lang`), porque a API do painel só lê.
3. **No terminal e nas respostas de erro:** o idioma do sistema, com `--lang` (ou `lang` no arquivo) para escolher outro. Nunca o `Accept-Language` do cliente: a resposta e o log do mesmo erro sairiam em idiomas diferentes.
4. **Qualquer outro idioma recebe o inglês**, inclusive um contêiner sem idioma configurado.
5. **Não se traduz** o que outra ferramenta lê: cabeçalhos, códigos de erro (`connection_refused`), campos do log em JSON e nomes das opções.
6. **Sem biblioteca**, nem no painel: dicionários tipados, em que uma tradução que falta não compila.
7. **Documentação nos três idiomas:** o README, o guia, a comparação com o proxy do Vite, o `CONTRIBUTING.md` e o `SECURITY.md`. A página do npm mostra um README só, o `README.md` em inglês, com os links para os outros no topo. O `CHANGELOG.md` continua só em inglês, e o artigo, em português.

O chinês simplificado chegou a ser traduzido e saiu antes da 1.1.0, porque ninguém do projeto consegue revisá-lo: no painel, uma explicação errada manda a pessoa procurar no lugar errado (ver as [ideias futuras](escopo.md#ideias-futuras)).
