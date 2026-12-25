// Pack dist/ into one archive for hosting and record it in the website, which
// downloads it at build time. Usage: release.mjs <work-dir>
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const work = process.argv[2];
const dist = join(work, "dist");
const target = join(dirname(fileURLToPath(import.meta.url)), "../../website/src/lib/game/linux/image.json");
const archive = join(work, "linux-image.tar");
execFileSync("tar", ["--sort=name", "--mtime=@0", "--owner=0", "--group=0", "--numeric-owner", "-cf", archive, "-C", dist, "."]);
const sha256 = createHash("sha256").update(readFileSync(archive)).digest("hex");
const version = sha256.slice(0, 12);

// Big program files the page fetches ahead of time, so the first run isn't a wait.
const index = JSON.parse(readFileSync(join(dist, "fs.json"), "utf8"));
const at = (path) => path.split("/").reduce((dir, name) => dir.find((e) => e[0] === name)[6], index.fsroot);
const preload = ["subfinder", "httpx", "dnsx"].map((t) => `fs/${at(`usr/local/bin/${t}`)}`);
const size = (f) => statSync(join(dist, f)).size;
const image = {
  version,
  url: `https://github.com/Ap6pack/asm-cheatsheet/releases/download/linux-image-${version}/linux-image.tar`,
  sha256,
  startMB: Math.round((size("state.bin.zst") + size("v86.wasm") + size("libv86.mjs") + size("fs.json")) / 1e6),
  toolsMB: Math.round(preload.reduce((n, f) => n + size(f), 0) / 1e6),
  preload,
};
writeFileSync(target, `${JSON.stringify(image, null, 2)}\n`);
console.log(`${archive}: ${(statSync(archive).size / 1e6).toFixed(0)} MB, ${readdirSync(join(dist, "fs")).length} files\n`, image);
