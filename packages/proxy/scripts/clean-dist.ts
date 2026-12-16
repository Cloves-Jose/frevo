import { rmSync } from "node:fs";
import { DIST_DIRECTORY } from "./package-paths.ts";

// O tsc não apaga o que um build anterior deixou, e um módulo removido do src/ iria no pacote.
rmSync(DIST_DIRECTORY, { recursive: true, force: true });
