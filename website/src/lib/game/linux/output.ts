/** Terminal control sequences: colours, cursor moves, window titles. */
const CONTROL = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-_]|[\x00-\x08\x0b-\x1a]/g;
const PROMPT = /^analyst@asm-lab:[^$]*\$ ?/;

/** What a command printed, as plain lines, from the raw terminal output around it. */
export function plainOutput(raw: string): string[] {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(CONTROL, "")
    .split("\n")
    .filter((line) => !PROMPT.test(line))
    .slice(-200)
    .join("\n")
    .replace(/^\n+|\n+$/g, "")
    .split("\n")
    .filter((line, i, all) => all.length > 1 || line !== "");
}
