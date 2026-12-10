import react from "@vitejs/plugin-react";
import { defaultClientConditions, defineConfig } from "vite";

// Como no tsconfig.json: no desenvolvimento, o @frevo/events é lido pelo código-fonte, sem build.
const SOURCE_CONDITION = "@frevo/source";
// O servidor do dashboard, que o frevo sobe ao lado do proxy.
const DASHBOARD_API = "http://127.0.0.1:8081";
const DEV_PORT = 5173;

// No desenvolvimento, o Vite repassa o /api ao frevo: o navegador fala com uma origem só, sem CORS, e o Host continua
// localhost, o único que o servidor do dashboard aceita (proteção contra DNS rebinding).
export default defineConfig({
  plugins: [react()],
  resolve: { conditions: [SOURCE_CONDITION, ...defaultClientConditions] },
  server: { port: DEV_PORT, strictPort: true, proxy: { "/api": DASHBOARD_API } },
});
