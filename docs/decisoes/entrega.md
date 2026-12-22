# Entrega: npm, imagem e integração contínua

1. **Nome no npm: `frevo-proxy`**, porque `frevo` já é o pacote de outra pessoa (um gerador de código para front-end): `npx frevo` baixaria e rodaria o código dela. O comando instalado, o projeto e o painel continuam se chamando frevo.
2. **Um pacote publicado só:** o `@frevo/events` vai dentro do `frevo-proxy`, copiado no build, e não como dependência: um nome que não é nosso no npm poderia ser registrado por outra pessoa. Ele só sai à parte quando o analisador existir.
3. **Integração contínua** em Linux, macOS e Windows, com as actions oficiais e permissão só de leitura; só os workflows de publicação escrevem, e só nos registros de pacotes, com o `docker` da própria máquina, sem actions de terceiros.

Nada é publicado (npm, imagem) sem um pedido explícito do autor.
