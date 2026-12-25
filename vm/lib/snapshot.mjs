// Boot the image once, warm it up and save the running machine, so players
// start at a prompt instead of watching a boot. Usage: snapshot.mjs <work-dir>
import { copyFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { constants, zstdCompressSync } from "node:zlib";
import { start, v86Dir } from "./machine.mjs";

const work = process.argv[2];
const dist = join(work, "dist");
const m = await start({ dist, boot: join(work, "www"), run: "warm" });
await m.message("ready", 90000);

// A throwaway level. Running the small tools once keeps their files in the
// machine's memory; the big Go tools stay out, and download when first used.
const blank = { roots: [], hosts: [], apex: {}, passive: {}, ct: [], files: { "a.txt": "a\n" }, readOnly: [], help: "", target: "" };
await m.level(blank);
const warm = [
  "ls -la; cat a.txt | grep a | sort -u | head -1 | wc -l | cut -c1; awk 1 a.txt; sed s/a/b/ a.txt; find . -name a.txt",
  "dig +short crt.sh; curl -s https://crt.sh/?q=x\\&output=json | jq length",
  "nmap -sV -p 1,443 crt.sh > /dev/null",
  "help; clear",
];
for (const c of warm) {
  const r = await m.run(c, 170000);
  console.log(`  ${r.seconds.toFixed(1)}s exit ${r.exit}  ${c.slice(0, 60)}`);
}
await m.level(blank);
await new Promise((r) => setTimeout(r, 1500));
await m.emulator.stop();
const state = Buffer.from(await m.emulator.save_state());
const z = zstdCompressSync(state, {
  params: { [constants.ZSTD_c_compressionLevel]: 19, [constants.ZSTD_c_enableLongDistanceMatching]: 1, [constants.ZSTD_c_windowLog]: 27 },
  pledgedSrcSize: state.length,
});
writeFileSync(join(dist, "state.bin.zst"), z);
console.log(`snapshot ${(state.length / 1e6).toFixed(0)} MB → ${(z.length / 1e6).toFixed(1)} MB`);
// A snapshot only loads in the v86 version that made it, so they travel together.
for (const f of ["libv86.mjs", "v86.wasm"]) copyFileSync(join(v86Dir, "build", f), join(dist, f));
copyFileSync(join(v86Dir, "LICENSE"), join(dist, "LICENSE.v86.txt"));
process.exit(0);
