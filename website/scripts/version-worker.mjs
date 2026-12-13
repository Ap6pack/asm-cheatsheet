import { readFileSync, writeFileSync } from "node:fs";

const id = readFileSync(".next/BUILD_ID", "utf8").trim();
if (!/^[\w-]+$/.test(id)) throw new Error("Invalid Next build ID");
const worker = readFileSync("public/sw.js", "utf8");
writeFileSync("out/sw.js", worker.replace("__NEXT_BUILD_ID__", id));
