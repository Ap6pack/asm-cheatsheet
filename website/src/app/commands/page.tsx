import { getAllCommands } from "@/lib/content/loader";
import { highlightCode } from "@/lib/content/highlight";
import { copyableCommand, countCommands, splitCommands } from "@/lib/content/split-commands";
import { COMMAND_TASKS } from "@/lib/content/command-tasks";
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

  const tasks = await Promise.all(
    COMMAND_TASKS.map(async (task) => ({
      ...task,
      steps: await Promise.all(
        task.steps.map(async (step) => ({ ...step, html: await highlightCode(step.code, "bash") }))
      ),
    }))
  );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold">Command Reference</h1>
        <p className="mt-2 text-[var(--muted-foreground)]">
          {countCommands(commands)} commands for finding and checking what a company has
          online. Pick a task to see where to start, or search for a tool.
        </p>
      </div>
      <CommandsExplorer commands={commandsWithHtml} tasks={tasks} />
    </div>
  );
}
