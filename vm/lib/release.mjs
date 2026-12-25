// Put dist/ in the website, under a version taken from its contents.
// Usage: release.mjs <work-dir>
import { createHash } from "node:crypto";
import { cpSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dist = join(process.argv[2], "dist");
const website = join(dirname(fileURLToPath(import.meta.url)), "../../website");

const hash = createHash("sha256");
for (const f of readdirSync(dist, { recursive: true }).sort()) {
  if (statSync(join(dist, f)).isFile()) hash.update(f).update(readFileSync(join(dist, f)));
}
const version = hash.digest("hex").slice(0, 12);

// Big program files the page fetches ahead of time, so the first run isn't a wait.
const index = JSON.parse(readFileSync(join(dist, "fs.json"), "utf8"));
const at = (path) => path.split("/").reduce((dir, name) => dir.find((e) => e[0] === name)[6], index.fsroot);
const preload = ["subfinder", "httpx", "dnsx"].map((t) => `fs/${at(`usr/local/bin/${t}`)}`);
const megabytes = (files) => Math.round(files.reduce((n, f) => n + statSync(join(dist, f)).size, 0) / 1e6);
const image = {
  version,
  startMB: megabytes(["state.bin.zst", "v86.wasm", "libv86.mjs", "fs.json"]),
  toolsMB: megabytes(preload),
  preload,
};

rmSync(join(website, "public/linux"), { recursive: true, force: true });
cpSync(dist, join(website, "public/linux", version), { recursive: true });
writeFileSync(join(website, "src/lib/game/linux/image.json"), `${JSON.stringify(image, null, 2)}\n`);
console.log(image);
