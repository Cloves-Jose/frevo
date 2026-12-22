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

// No desenvolvimento, o Vite repassa o /api ao frevo: o navegador fala com uma origem só, sem CORS. O Host segue como o
// navegador o enviou (localhost:5173), e não como o do alvo, que o atalho em texto usaria (changeOrigin): o servidor do
// dashboard só aceita localhost no Host, contra DNS rebinding, e só atende um POST cujo Origin tem o mesmo host, contra
// CSRF.
export default defineConfig({
  // O Tailwind gera um arquivo .css estático no build: nenhum estilo é injetado em tempo de execução, o que a CSP da
  // 8081 (default-src 'self') bloquearia.
  plugins: [react(), tailwindcss()],
  resolve: { conditions: [SOURCE_CONDITION, ...defaultClientConditions] },
  build: { chunkSizeWarningLimit: CHUNK_SIZE_LIMIT },
  server: { port: DEV_PORT, strictPort: true, proxy: { "/api": { target: DASHBOARD_API, changeOrigin: false } } },
});
