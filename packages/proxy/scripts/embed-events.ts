import { DIST_DIRECTORY, EVENTS_DIST_DIRECTORY } from "./package-paths.ts";
import { embedEvents } from "./event-embedding.ts";

// O pacote publicado leva o formato dos eventos dentro dele: instala sem nenhuma dependência, e ninguém precisa
// publicar, nem confiar em, um @frevo/events à parte.
embedEvents({ distDirectory: DIST_DIRECTORY, eventsDirectory: EVENTS_DIST_DIRECTORY });
