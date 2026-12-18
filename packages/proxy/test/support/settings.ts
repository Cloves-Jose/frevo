import { parseCommandLine } from "../../src/cli.js";
import { parseOptions, type OptionTexts, type ParsedOptions } from "../../src/config/options.js";
import { resolveSettings, type FrevoSettings, type ProxyOptions } from "../../src/config/resolve-settings.js";
import type { LocalizedText } from "../../src/shared/localized-text.js";
import type { LogOptions } from "../../src/shared/logger.js";
import type { Result } from "../../src/shared/result.js";
import { TEST_LOCALE } from "./language.js";

// Como a partida faz com o idioma do sistema: a fonte mais fraca.
const IN_TEST_LOCALE: ParsedOptions = { lang: TEST_LOCALE };

// As configurações de uma linha de comando, sem arquivo.
export function settingsOf(args: string[]): FrevoSettings {
  const { options } = expectSuccess(parseCommandLine(args));
  return expectSuccess(resolveSettings([IN_TEST_LOCALE, options]));
}

// As das opções dadas, uma fonte sobre a outra, como o arquivo, o perfil e a linha de comando.
export function resolved(...sources: OptionTexts[]): FrevoSettings {
  return expectSuccess(resolveSettings([IN_TEST_LOCALE, ...sources.map((texts) => expectSuccess(parseOptions(texts, (name) => name)))]));
}

export function proxyOptionsOf(args: string[]): ProxyOptions {
  const { proxy } = settingsOf(args);
  if (proxy === undefined) {
    throw new Error(`Esperava as opções do proxy para ${args.join(" ")}`);
  }
  return proxy;
}

export function logOptionsOf(args: string[]): LogOptions {
  return settingsOf(args).log;
}

function expectSuccess<Value>(result: Result<Value, LocalizedText>): Value {
  if (!result.ok) {
    throw new Error(`Esperava uma configuração válida: ${result.error[TEST_LOCALE]}`);
  }
  return result.value;
}
