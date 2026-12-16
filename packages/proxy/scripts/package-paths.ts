import path from "node:path";

// As pastas que os scripts do pacote leem e escrevem, a partir da deles.
export const PACKAGE_DIRECTORY = path.resolve(import.meta.dirname, "..");
export const REPOSITORY_DIRECTORY = path.resolve(PACKAGE_DIRECTORY, "../..");
export const DIST_DIRECTORY = path.join(PACKAGE_DIRECTORY, "dist");
export const EVENTS_DIST_DIRECTORY = path.resolve(PACKAGE_DIRECTORY, "../events/dist");
export const EMBEDDED_EVENTS_DIRECTORY = "events";
