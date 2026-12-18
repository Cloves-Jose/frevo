import { LOCALE } from "@frevo/events";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { answerInformationRequest } from "../src/cli-information.js";
import { CONFIG_FLAG, OPTION_FLAGS, PROFILE_FLAG } from "../src/config/option-flags.js";
import { TEST_LOCALE } from "./support/language.js";

const PACKAGE = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };

describe("answerInformationRequest", () => {
  it("não responde a uma linha que inicia o frevo", () => {
    expect(answerInformationRequest(["--target", "localhost:3000"], TEST_LOCALE)).toBeUndefined();
  });

  it.each(["--version", "-v"])("responde a %s com a versão do pacote", (flag) => {
    expect(answerInformationRequest([flag], TEST_LOCALE)).toBe(PACKAGE.version);
  });

  it.each(["--help", "-h"])("responde a %s com a forma de usar", (flag) => {
    expect(answerInformationRequest([flag], TEST_LOCALE)).toContain("Uso: frevo --target");
  });

  it.each([...Object.values(OPTION_FLAGS), CONFIG_FLAG, PROFILE_FLAG])("explica --%s na ajuda", (flag) => {
    expect(answerInformationRequest(["--help"], TEST_LOCALE)).toMatch(new RegExp(`^  --${flag} <.+>  +\\S`, "m"));
  });

  it.each([
    { locale: LOCALE.PT_BR, usage: "Uso: frevo --target <endereço do backend> [opções]" },
    { locale: LOCALE.EN, usage: "Usage: frevo --target <backend address> [options]" },
    { locale: LOCALE.ES, usage: "Uso: frevo --target <dirección del backend> [opciones]" },
  ])("escreve a ajuda em $locale", ({ locale, usage }) => {
    expect(answerInformationRequest(["--help"], locale)).toContain(usage);
  });

  it("mostra a ajuda mesmo com um erro no resto da linha", () => {
    expect(answerInformationRequest(["--tagret", "3000", "--help"], TEST_LOCALE)).toContain("--target");
  });
});
