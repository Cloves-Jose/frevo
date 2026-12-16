// A referência do custo do próprio Node: o menor reverse proxy possível com o node:http, sem tratar nenhum erro, sem log
// e sem nada do que o frevo acrescenta. Abre uma conexão com o backend por requisição, como ele. Só serve para medir.
const http = require("node:http");

const BACKEND = { host: "backend", port: 80 };
const FREVO_PORT = 8080;

http.createServer((request, response) => {
    const { url: path, method, headers } = request;
    const outgoing = http.request({ ...BACKEND, path, method, headers, agent: false }, (incoming) => {
        response.writeHead(incoming.statusCode, incoming.headers);
        incoming.pipe(response);
    });
    request.pipe(outgoing);
}).listen(FREVO_PORT);
