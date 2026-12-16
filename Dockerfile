# A imagem oficial do Node, do registro público da AWS, e não do Docker Hub: ele limita os downloads por IP, e as máquinas
# do GitHub Actions dividem os delas com outros projetos.
ARG NODE_IMAGE=public.ecr.aws/docker/library/node:26-alpine

# A compilação roda na arquitetura de quem compila: o resultado é só JavaScript, o mesmo para amd64 e arm64.
FROM --platform=$BUILDPLATFORM $NODE_IMAGE AS build
WORKDIR /repository
COPY package.json package-lock.json ./
COPY packages/dashboard/package.json packages/dashboard/
COPY packages/events/package.json packages/events/
COPY packages/proxy/package.json packages/proxy/
RUN npm ci
COPY . .
# O mesmo pacote publicado no npm, só extraído: a imagem e o npx rodam os mesmos arquivos.
RUN npm run build \
    && npm pack --workspace frevo-proxy --pack-destination /tmp \
    && mkdir /package \
    && tar --extract --gzip --file /tmp/frevo-proxy-*.tgz --directory /package --strip-components 1

# Sem nenhum RUN daqui para baixo: assim a imagem arm64 é montada num computador amd64, sem emulação.
FROM $NODE_IMAGE
LABEL org.opencontainers.image.title="frevo" \
      org.opencontainers.image.description="Reverse proxy for local development with production parity" \
      org.opencontainers.image.source="https://github.com/Cloves-Jose/frevo" \
      org.opencontainers.image.licenses="MIT"
COPY --from=build /package /app
# A pasta em que o frevo procura o frevo.config.ts: monte o seu aqui.
WORKDIR /config
USER node
# O Node resolve nomes em metade destas threads (4 por padrão), e o nome de um contêiner parado leva segundos para
# falhar: com poucas, alguns backends parados atrasariam a consulta dos que estão de pé.
ENV UV_THREADPOOL_SIZE=32
EXPOSE 8080 8081
# Dentro do contêiner, o 127.0.0.1 só alcança o próprio contêiner. Quem protege o painel é a forma de publicar a porta:
# -p 127.0.0.1:8081:8081.
ENTRYPOINT ["node", "/app/dist/index.js", "--dashboard-host", "0.0.0.0"]
