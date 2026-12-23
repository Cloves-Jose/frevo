// Antes de um comando: publicar cabe só ao autor (ver .claude/skills/publicar/SKILL.md). É uma proteção contra enganos,
// e não uma barreira de segurança: um script que publique por dentro não é percebido.
import { readHookInput, sendToClaude } from "./hook-input.mjs";

const COMMAND_SEPARATOR = /&&|\|\||[;|\n]/;
const GIT_OPTIONS_WITH_VALUE = new Set(["-C", "-c"]);
const TAG_LISTING = /^(-l|--list|-n\d*|--contains|--points-at|--sort.*|--merged|--no-merged|-v|--verify)$/;
const PUBLISHING_REF = /^\+?(main|v\d\S*|refs\/tags\/\S+|\S+:(refs\/heads\/)?main|\S+:refs\/tags\/\S+)$/;
const PUBLISHING_PUSH_OPTIONS = new Set(["--tags", "--follow-tags", "--mirror", "--all"]);

const PUBLISHING_CHECKS = {
  npm: (words) => words.includes("publish") && !words.includes("run") && !words.includes("--dry-run"),
  docker: (words) => words[0] === "push" || words.includes("--push"),
  gh: ([area, action]) => (area === "release" && !["list", "view"].includes(action)) || (area === "workflow" && action === "run"),
  git: (words) => gitPublishes(skipGitOptions(words)),
};

const { tool_input: input } = readHookInput();
const publishing = String(input.command ?? "").split(COMMAND_SEPARATOR).map((part) => part.trim()).find(publishes);
if (publishing) sendToClaude(`Bloqueado: "${publishing}" publica algo ou altera a main, e isso cabe ao autor. Mostre o comando e peça que ele o rode.`);

function publishes(command) {
  const [program = "", ...words] = command.split(/\s+/).map((word) => word.replaceAll(/["']/g, ""));
  return PUBLISHING_CHECKS[program.replace(/\.(exe|cmd)$/, "")]?.(words) ?? false;
}

function skipGitOptions(words) {
  const [first] = words;
  return GIT_OPTIONS_WITH_VALUE.has(first) ? skipGitOptions(words.slice(2)) : words;
}

function gitPublishes([action, ...words]) {
  if (action === "tag") return words.length > 0 && !TAG_LISTING.test(words[0]);
  return action === "push" && words.some((word) => PUBLISHING_PUSH_OPTIONS.has(word) || PUBLISHING_REF.test(word));
}
