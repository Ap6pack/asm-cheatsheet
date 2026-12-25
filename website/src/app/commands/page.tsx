import { getAllCommands } from "@/lib/content/loader";
import { highlightCode } from "@/lib/content/highlight";
import { copyableCommand, countCommands, splitCommands } from "@/lib/content/split-commands";
import { CommandsExplorer } from "@/components/commands/commands-explorer";

export const metadata = {
  title: "Command Reference - ASM Cheatsheet",
  description:
    "Searchable command cheatsheet for Attack Surface Management tools.",
};

export default async function CommandsPage() {
  const commands = await getAllCommands();

  // Pre-render every command with Shiki on the server
  const commandsWithHtml = await Promise.all(
    commands.map(async (cmd) => {
      const entries = await Promise.all(
        splitCommands(cmd.code).map(async ({ notes, code }) => ({
          notes,
          code: copyableCommand(code),
          searchText: [...notes, code].join("\n").toLowerCase(),
          html: code && (await highlightCode(code, cmd.language || "bash")),
        }))
      );
      return {
        id: cmd.id,
        name: cmd.name,
        kind: cmd.kind,
        category: cmd.category,
        description: cmd.description,
        entries,
      };
    })
  );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold">Command Reference</h1>
        <p className="mt-2 text-[var(--muted-foreground)]">
          {countCommands(commands)} commands for finding and checking what a company has
          online. Search for a tool or a task, then copy the command you need.
        </p>
      </div>
      <CommandsExplorer commands={commandsWithHtml} />
    </div>
  );
}
