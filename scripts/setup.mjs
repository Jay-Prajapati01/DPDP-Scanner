import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, symlinkSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const frontend = resolve(root, "frontend");
const backend = resolve(root, "backend");
const npm = process.platform === "win32" ? "npm.cmd" : "npm";

for (const [label, cwd, args] of [
  ["frontend", frontend, ["install"]],
  ["backend", backend, ["install", "--legacy-peer-deps"]],
]) {
  process.stdout.write(`Installing ${label} dependencies…\n`);
  const result = spawnSync(npm, args, { cwd, stdio: "inherit", shell: process.platform === "win32" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

// Share only the Start runtime so request context and cookies stay consistent.
const startPackage = resolve(frontend, "node_modules/@tanstack/react-start");
const backendStartPackage = resolve(backend, "node_modules/@tanstack/react-start");
if (!existsSync(startPackage)) throw new Error("Frontend TanStack Start package was not installed.");
mkdirSync(dirname(backendStartPackage), { recursive: true });
if (existsSync(backendStartPackage)) rmSync(backendStartPackage, { recursive: true, force: true });
symlinkSync(startPackage, backendStartPackage, process.platform === "win32" ? "junction" : "dir");
process.stdout.write("Frontend and backend dependencies are ready.\n");
