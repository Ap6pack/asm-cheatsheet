// Put the Real Linux image (built by vm/build.sh) in public/linux/<version>/.
// It is too big for the repository, so it is a release download, checked
// against the hash in image.json. Skipped when it is already there.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const site = join(dirname(fileURLToPath(import.meta.url)), "..");
const image = JSON.parse(readFileSync(join(site, "src/lib/game/linux/image.json"), "utf8"));
const root = join(site, "public/linux");
const target = join(root, image.version);

async function main() {
  if (existsSync(join(target, "state.bin.zst"))) return;
  const local = process.env.LINUX_IMAGE;
  let data;
  if (local) data = readFileSync(local);
  else {
    const res = await fetch(image.url);
    if (!res.ok) throw new Error(`${image.url}: HTTP ${res.status}`);
    data = Buffer.from(await res.arrayBuffer());
  }
  const sha256 = createHash("sha256").update(data).digest("hex");
  if (sha256 !== image.sha256) {
    process.exitCode = 1;
    throw new Error(`the image's hash is ${sha256}, expected ${image.sha256}`);
  }
  mkdirSync(root, { recursive: true });
  for (const old of readdirSync(root)) rmSync(join(root, old), { recursive: true });
  const tmp = mkdtempSync(join(root, ".unpack-"));
  writeFileSync(join(tmp, "image.tar"), data);
  execFileSync("tar", ["--no-same-owner", "-xf", "image.tar"], { cwd: tmp });
  rmSync(join(tmp, "image.tar"));
  execFileSync("chmod", ["-R", "a+rX", tmp]);
  renameSync(tmp, target);
  console.log(`Real Linux image ${image.version} is ready`);
}

main().catch((error) => {
  console.error(`Real Linux image: ${error.message}`);
  // next.config.ts sees that it is missing and the game doesn't offer it.
  if (!process.exitCode) console.error("Building without it: the game will only offer its built-in terminal.");
});
