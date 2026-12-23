// Depois de uma edição: roda o lint só no arquivo editado e devolve ao Claude o que encontrar.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { readHookInput, sendToClaude } from "./hook-input.mjs";

const PROJECT = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const OXLINT = path.join(PROJECT, "node_modules", "oxlint", "bin", "oxlint");
const LINTED_FILE = /\.(ts|tsx|js|mjs)$/;

const { tool_input: input } = readHookInput();
const file = path.relative(PROJECT, path.resolve(PROJECT, String(input.file_path ?? "")));
if (LINTED_FILE.test(file) && !file.startsWith("..") && existsSync(OXLINT)) lint(file);

function lint(target) {
  const { status, stdout } = spawnSync(process.execPath, [OXLINT, "--deny-warnings", "--format", "unix", target], { cwd: PROJECT, encoding: "utf8" });
  if (status === 1 && stdout.includes(path.basename(target))) sendToClaude(`O lint encontrou problemas em ${target}:\n${stdout.trim()}`);
}
