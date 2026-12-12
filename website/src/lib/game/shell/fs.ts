import type { ShellState } from "./types";

/**
 * The analyst's home directory: a flat set of text files. There are no
 * subdirectories; every path resolves to a name in `state.files`.
 */

export const HOME = "/home/analyst";

const MAX_FILES = 60;
const MAX_FILE_BYTES = 256 * 1024;

export type PathResolution =
  | { kind: "file"; name: string }
  | { kind: "devnull" }
  | { kind: "error"; message: string };

export function resolvePath(raw: string): PathResolution {
  if (raw === "/dev/null") return { kind: "devnull" };
  let name = raw;
  for (const prefix of [`${HOME}/`, "~/", "./"]) {
    if (name.startsWith(prefix)) name = name.slice(prefix.length);
  }
  if (name.includes("/") || name === "" || name === "." || name === "..") {
    return { kind: "error", message: "No such file or directory" };
  }
  if (!/^[A-Za-z0-9._@+-]+$/.test(name)) {
    return { kind: "error", message: "No such file or directory" };
  }
  return { kind: "file", name };
}

export function textToLines(text: string): string[] {
  if (text === "") return [];
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

export function linesToText(lines: string[]): string {
  return lines.length === 0 ? "" : `${lines.join("\n")}\n`;
}

export function readFileLines(
  state: ShellState,
  raw: string
): { lines: string[] } | { error: string } {
  const path = resolvePath(raw);
  if (path.kind === "devnull") return { lines: [] };
  if (path.kind === "error") return { error: `${raw}: ${path.message}` };
  const content = state.files[path.name];
  if (content === undefined) {
    return { error: `${raw}: No such file or directory` };
  }
  return { lines: textToLines(content) };
}

/** Write (or append) lines to a file. Returns an error message on failure. */
export function writeFileLines(
  state: ShellState,
  raw: string,
  lines: string[],
  append: boolean
): string | null {
  const path = resolvePath(raw);
  if (path.kind === "devnull") return null;
  if (path.kind === "error") return `${raw}: ${path.message}`;
  if (state.seedFiles.includes(path.name)) {
    return `${raw}: Permission denied (case files are read-only)`;
  }
  const exists = state.files[path.name] !== undefined;
  if (!exists && Object.keys(state.files).length >= MAX_FILES) {
    return `${raw}: No space left on device`;
  }
  const next =
    (append && exists ? state.files[path.name] : "") + linesToText(lines);
  if (next.length > MAX_FILE_BYTES) return `${raw}: File too large`;
  state.files[path.name] = next;
  return null;
}
