import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defaultClientConditions, defineConfig } from "vite";

// Como no tsconfig.json: no desenvolvimento, o @frevo/events é lido pelo código-fonte, sem build.
const SOURCE_CONDITION = "@frevo/source";
// O servidor do dashboard, que o frevo sobe ao lado do proxy.
const DASHBOARD_API = "http://127.0.0.1:8081";
const DEV_PORT = 5173;
// Em kB: os três idiomas vão no mesmo arquivo, servido pela própria máquina. Acima disso, o aviso do Vite volta.
const CHUNK_SIZE_LIMIT = 650;

// No desenvolvimento, o Vite repassa o /api ao frevo: o navegador fala com uma origem só, sem CORS, e o Host continua
// localhost, o único que o servidor do dashboard aceita (proteção contra DNS rebinding).
export default defineConfig({
  // O Tailwind gera um arquivo .css estático no build: nenhum estilo é injetado em tempo de execução, o que a CSP da
  // 8081 (default-src 'self') bloquearia.
  plugins: [react(), tailwindcss()],
  resolve: { conditions: [SOURCE_CONDITION, ...defaultClientConditions] },
  build: { chunkSizeWarningLimit: CHUNK_SIZE_LIMIT },
  server: { port: DEV_PORT, strictPort: true, proxy: { "/api": DASHBOARD_API } },
});
