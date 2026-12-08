import { route } from "./router.js";
import { createHttpServer } from "./server.js";

const PORT = 8080;
const server = createHttpServer(route);
server.listen(PORT, () => console.log(`Ouvindo na porta ${PORT}`));
