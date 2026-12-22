---
name: publicar
description: Prepara e publica uma versão do frevo no npm e na imagem Docker, e confere o que foi publicado.
disable-model-invocation: true
---

# Publicar uma versão

Ao Claude cabem a preparação (a versão no `packages/proxy/package.json`, o `CHANGELOG.md`, o `npm run check` e o `npm run test:package`) e a conferência do que saiu. **A tag e a aprovação no GitHub são do autor**: mostre os comandos e espere.

Só o autor publica, com uma tag. Com a versão no `packages/proxy/package.json` e no `CHANGELOG.md` já na `main`, e o CI verde:

```bash
git switch main && git pull
git tag vX.Y.Z && git push origin vX.Y.Z
```

A tag aciona dois workflows, que conferem a versão e testam antes de publicar:

- **`release-image.yml`:** publica a imagem Docker.
- **`release-npm.yml`:** publica o pacote, depois que o autor aprova no ambiente `npm` do GitHub (na página da execução, "Review deployments"). Ele entra no npm pela *Trusted Publisher*, sem token guardado, e o pacote sai com a *provenance*. No npm, a ligação pede `Cloves-Jose`, `frevo`, `release-npm.yml`, o ambiente `npm` e a ação `npm publish` permitida; **uma ligação nova expira se não publicar em 2 dias**, e então é preciso recriá-la: cadastre-a só na hora da versão.

Um `E404` no `npm publish` do workflow quer dizer que o npm não aceitou a ligação, e não que o pacote não existe. O npm não confere os campos ao salvar, diferencia maiúsculas e não deixa editá-los: apague a ligação, crie outra e rode de novo só o job que falhou ("Re-run failed jobs"), com a mesma tag.

Se o workflow do npm continuar falhando, dá para publicar à mão, com o 2FA da conta: `npm ci && npm run test:package`, `npm login` e `npm publish --workspace frevo-proxy`.

Uma versão publicada não pode ser trocada, só sucedida por outra, e a tag dela não pode ser movida nem apagada (regra do repositório). O npm leva alguns minutos para processar uma versão nova, e o `npx` desta máquina pode guardar a lista antiga por mais alguns (`npm view frevo-proxy version --prefer-online` a atualiza). A página do pacote mostra o `README.md` da última versão publicada, e só muda com outra.

Depois, teste o que foi publicado em macOS, Linux e Windows, x64 e arm64: no GitHub, Actions → "Publicados" → "Run workflow" (ele usa a versão do `package.json` da `main`). Por último, crie a *release* da tag, com o texto do `CHANGELOG.md`.
