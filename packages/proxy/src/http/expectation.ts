import { HEADER, HTTP_VERSION } from "./constants.js";
import type { RequestHead } from "./request-head.js";

// RFC 9110 §10.1.1: a única expectativa definida; as outras são ignoradas.
const CONTINUE_EXPECTATION = "100-continue";

// O cliente enviou só a cabeça e espera um 100 (Continue) para enviar o corpo. O 100 não existe no HTTP/1.0, e quem o
// recebe ali o tomaria pela resposta final.
export function expectsContinue(head: RequestHead): boolean {
    return head.version !== HTTP_VERSION.V1_0 && head.headers.get(HEADER.EXPECT)?.toLowerCase() === CONTINUE_EXPECTATION;
}
