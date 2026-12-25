import { describe, expect, it } from "vitest";
import { COMMAND_TASKS, findTasks } from "@/lib/content/command-tasks";
import { extractCommands } from "@/lib/content/extractors";
import { copyableCommand, splitCommands } from "@/lib/content/split-commands";

describe("command tasks", () => {
  const blocks = extractCommands();

  it.each(COMMAND_TASKS)("$title only uses commands from its cheatsheet category", (task) => {
    const known = blocks
      .filter((b) => b.category === task.category)
      .flatMap((b) => splitCommands(b.code).map((e) => copyableCommand(e.code)));
    for (const step of task.steps) expect(known).toContain(step.code);
  });

  it("leads from each task to the next, through all of them", () => {
    const seen = new Set<string>();
    for (let id = COMMAND_TASKS[0].id; !seen.has(id); ) {
      seen.add(id);
      id = COMMAND_TASKS.find((t) => t.id === id)!.next;
    }
    expect(seen.size).toBe(COMMAND_TASKS.length);
  });
});

describe("findTasks", () => {
  it.each([
    ["open ports", "ports"],
    ["how do I check for an open port", "ports"],
    ["find subdomain", "subdomains"],
    ["who owns", "owner"],
    ["S3 bucket", "cloud"],
    ["live websites", "live"],
  ])("%s finds %s", (search, id) => {
    expect(findTasks(COMMAND_TASKS, search).map((t) => t.id)).toContain(id);
  });

  it.each(["", "find", "how do i", "jq", "crontab"])("%j finds nothing", (search) => {
    expect(findTasks(COMMAND_TASKS, search)).toEqual([]);
  });
});
