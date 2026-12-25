#!/usr/bin/env node
// Write a newc cpio archive, the format Linux unpacks as an initramfs.
// Usage: find . | cpio.mjs <root> > archive
import { lstatSync, readFileSync, readlinkSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2];
const names = readFileSync(0, "utf8").split("\n").filter((n) => n && n !== ".").sort();
const hex = (n) => (n >>> 0).toString(16).padStart(8, "0");
const pad = (b) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
const parts = [];
let ino = 1;

function entry(name, mode, data, rdev = [0, 0]) {
  const n = Buffer.from(`${name}\0`);
  const fields = [ino++, mode, 0, 0, 1, 0, data.length, 0, 0, ...rdev, n.length, 0];
  parts.push(pad(Buffer.concat([Buffer.from(`070701${fields.map(hex).join("")}`), n])), pad(data));
}

for (const raw of names) {
  const name = raw.replace(/^\.\//, "");
  const st = lstatSync(join(root, name));
  const data = st.isSymbolicLink() ? Buffer.from(readlinkSync(join(root, name))) : st.isFile() ? readFileSync(join(root, name)) : Buffer.alloc(0);
  entry(name, st.mode, data);
}
entry("dev/console", 0o020600, Buffer.alloc(0), [5, 1]);
entry("TRAILER!!!", 0, Buffer.alloc(0));
process.stdout.write(Buffer.concat(parts));
