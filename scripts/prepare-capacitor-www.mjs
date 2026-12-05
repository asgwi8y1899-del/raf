import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const vercelStatic = join(root, ".vercel", "output", "static");
const clientDir = existsSync(vercelStatic) ? vercelStatic : join(root, "dist", "client");
const www = join(root, "www");

if (!existsSync(clientDir)) {
  console.error("Build output not found. Run npm run build first.");
  process.exit(1);
}

rmSync(www, { recursive: true, force: true });
mkdirSync(www, { recursive: true });
cpSync(clientDir, www, { recursive: true });

const indexPath = join(www, "index.html");
const shellPath = join(www, "_shell.html");
if (!existsSync(indexPath) && existsSync(shellPath)) {
  writeFileSync(indexPath, readFileSync(shellPath));
}
if (!existsSync(indexPath)) {
  console.error("Build produced neither index.html nor _shell.html.");
  process.exit(1);
}

console.log("www folder is ready for the Android build.");
