import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const clientDir = join(root, "dist", "client");
const www = join(root, "www");

if (!existsSync(clientDir)) {
  console.error("لم يُبنَ مجلد dist/client. شغّل npm run build أولاً.");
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
  console.error("البناء لم يُخرج index.html ولا _shell.html.");
  process.exit(1);
}

console.log("مجلد www جاهز لنسخة أندرويد.");
