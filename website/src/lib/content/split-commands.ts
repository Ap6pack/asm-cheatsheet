/** One runnable command from a cheatsheet block, or a note that has none. */
export interface CommandEntry {
  /** The comment lines above the command, without their `#`. */
  notes: string[];
  /** The command as written; empty when the block only holds a note. */
  code: string;
}

/**
 * Lines that only work together: a continued line, a shell script, or a file
 * built up by appending to it.
 */
const BELONGS_TOGETHER = /\\$|^\s+\S|^(for|while|if|read)\b|>>/m;

/** A note after a command. Two spaces keep it apart from a # in the command. */
const TRAILING_COMMENT = /\s{2,}#\s.*$/gm;

/** Split a cheatsheet code block into the separate commands it lists. */
export function splitCommands(code: string): CommandEntry[] {
  const entries: CommandEntry[] = [];
  for (const chunk of code.split(/\n\s*\n/)) {
    const lines = chunk.split("\n").filter((line) => line.trim());
    if (lines.length === 0) continue;
    const firstCommand = lines.findIndex((line) => !line.startsWith("#"));
    const comments = firstCommand === -1 ? lines : lines.slice(0, firstCommand);
    const notes = comments.map((line) => line.replace(/^#+\s*/, ""));
    const commands = firstCommand === -1 ? [] : lines.slice(firstCommand);
    const body = commands.join("\n");
    if (commands.length < 2 || BELONGS_TOGETHER.test(body)) {
      entries.push({ notes, code: body });
    } else {
      commands.forEach((line, i) => entries.push({ notes: i === 0 ? notes : [], code: line }));
    }
  }
  return entries;
}

/**
 * What the copy button copies. Pasted at a zsh prompt (the macOS default), a
 * trailing `# note` is passed to the command as arguments, so leave it out.
 */
export function copyableCommand(code: string): string {
  return code.replace(TRAILING_COMMENT, "");
}

export function countCommands(blocks: { code: string }[]): number {
  return blocks.reduce((n, b) => n + splitCommands(b.code).filter((e) => e.code).length, 0);
}
