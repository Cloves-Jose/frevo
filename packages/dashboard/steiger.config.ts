import fsd from "@feature-sliced/steiger-plugin";
import { defineConfig } from "steiger";

// As regras do Feature-Sliced Design checadas, e não só combinadas: cada camada só importa das de baixo, e cada slice
// só pela sua API pública.
export default defineConfig([...fsd.configs.recommended]);
