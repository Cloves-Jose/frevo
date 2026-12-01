import net from "node:net";

const PORT = 8080;
const CRLF = "\r\n";

const server = net.createServer((socket) => {
    console.log("Nova conexão de", socket.remoteAddress);

    socket.on("data", (chunk: Buffer) => {
        console.log("--- bytes recebidos ---");
        console.log(JSON.stringify(chunk.toString("latin1")));

        const body = "Olá, frevo\n";

        const response = 
            "HTTP/1.1 200 OK" + CRLF +
            "Content-Type: text/plain; charset=utf-8" + CRLF +
            `Content-Length: ${Buffer.byteLength(body)}` + CRLF +
            CRLF + 
            body

        socket.write(response, (error) => {
            if (error) {
                console.error("Falha ao enviar", error);
                return;
            }
            console.log("Resposta enviada");
        })
    });

    socket.on("error", (error) => {
        console.error("Erro no socket", error.message);
    })


    socket.on("end", () => console.log("Cliente encerrou a conexão"));
});

server.listen(PORT, () => console.log(`Ouvindo na porta ${PORT}`));