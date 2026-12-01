import { createHttpServer } from "./server.js";

const PORT = 8080;
const server = createHttpServer();
server.listen(PORT, () => console.log(`Ouvindo na porta ${PORT}`));
