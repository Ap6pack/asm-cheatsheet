import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

function check(name, files, limitKiB) {
  if (!files.length) throw new Error(`No files found for ${name}`);
  const bytes = files.reduce((sum, file) => sum + gzipSync(readFileSync(file)).length, 0);
  console.log(`${name} — ${(bytes / 1024).toFixed(1)} KiB gzip (budget ${limitKiB} KiB)`);
  if (bytes > limitKiB * 1024) process.exitCode = 1;
}

// Count each initial script once. Lazy chunks and route prefetches are excluded.
for (const page of ["index", "learn", "play"]) {
  const html = readFileSync(`out/${page}.html`, "utf8");
  const scripts = new Set(Array.from(
    html.matchAll(/<script\b[^>]*\bsrc="(\/_next\/static\/[^"?]+\.js)(?:\?[^"]*)?"/g),
    (match) => "out" + match[1]
  ));
  check(`${page} scripts`, [...scripts], 320);
  check(`${page} HTML`, [`out/${page}.html`], 80);
}
check("Search data", ["out/search-data.json"], 80);
