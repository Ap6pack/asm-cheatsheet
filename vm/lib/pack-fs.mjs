// Turn a directory into v86's 9p format: an index of names and metadata, and
// one compressed file per distinct content, named by hash. The browser only
// downloads a file when something in the machine first reads it.
// Usage: pack-fs.mjs <root> <dist>
import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { constants, zstdCompressSync } from "node:zlib";

const [root, dist] = process.argv.slice(2);
mkdirSync(join(dist, "fs"), { recursive: true });
let total = 0;
let packed = 0;
const written = new Set();

function store(data) {
  const name = `${createHash("sha256").update(data).digest("hex").slice(0, 16)}.bin.zst`;
  if (!written.has(name)) {
    const z = zstdCompressSync(data, {
      params: { [constants.ZSTD_c_compressionLevel]: 19 },
      pledgedSrcSize: data.length,
    });
    writeFileSync(join(dist, "fs", name), z);
    written.add(name);
    packed += z.length;
  }
  return name;
}

function walk(dir) {
  return readdirSync(dir).sort().map((name) => {
    const path = join(dir, name);
    const st = lstatSync(path);
    const entry = [name, st.size, Math.floor(st.mtimeMs / 1000), st.mode, st.uid, st.gid];
    if (st.isSymbolicLink()) entry.push(readlinkSync(path));
    else if (st.isDirectory()) entry.push(walk(path));
    else if (st.isFile()) {
      total += st.size;
      entry.push(st.size ? store(readFileSync(path)) : "");
    }
    return entry;
  });
}

const fsroot = walk(root);
writeFileSync(join(dist, "fs.json"), JSON.stringify({ fsroot, version: 3, size: total }));
console.log(`${written.size} files, ${(total / 1e6).toFixed(1)} MB → ${(packed / 1e6).toFixed(1)} MB`);
