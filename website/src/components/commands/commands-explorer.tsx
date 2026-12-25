"use client";

import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/content/copy-button";
import { BookmarkButton } from "@/components/content/bookmark-button";
import { ArrowRight, Search, X } from "lucide-react";
import { findTasks } from "@/lib/content/command-tasks";
import { TaskPicker, type TaskData } from "./task-picker";

interface CommandEntryData {
  notes: string[];
  /** The text the copy button copies; empty for a note with no command */
  code: string;
  /** Notes and command as written, in lower case */
  searchText: string;
  /** Server-rendered Shiki HTML */
  html: string;
}

interface CommandData {
  id: string;
  name: string;
  kind: "tool" | "technique";
  category: string;
  description: string;
  entries: CommandEntryData[];
}

interface CommandsExplorerProps {
  commands: CommandData[];
  tasks: TaskData[];
}

export function CommandsExplorer({ commands, tasks }: CommandsExplorerProps) {
  const [search, setSearch] = React.useState("");
  const [activeCategory, setActiveCategory] = React.useState<string>("all");
  const [activeTool, setActiveTool] = React.useState<string>("all");

  const [activeTask, setActiveTask] = React.useState<string | null>(null);
  const taskHeading = React.useRef<HTMLHeadingElement>(null);
  const listHeading = React.useRef<HTMLHeadingElement>(null);
  // Where to move the page and focus once the change below has rendered
  const moveTo = React.useRef<React.RefObject<HTMLHeadingElement | null> | null>(null);
  React.useEffect(() => {
    const heading = moveTo.current?.current;
    moveTo.current = null;
    heading?.scrollIntoView({ block: "start" });
    heading?.focus({ preventScroll: true });
  });

  const jumpToTask = (id: string) => {
    moveTo.current = taskHeading;
    setActiveTask(id);
  };
  const seeAll = (category: string) => {
    moveTo.current = listHeading;
    setSearch("");
    setActiveTool("all");
    setActiveCategory(category);
  };

  const suggested = React.useMemo(() => findTasks(tasks, search), [tasks, search]);

  // Derive categories and tools
  const categories = React.useMemo(() => {
    return Array.from(new Set(commands.map((cmd) => cmd.category)));
  }, [commands]);

  const sections = React.useMemo(() => {
    const set = new Set<string>();
    for (const cmd of commands) set.add(cmd.name);
    return Array.from(set).sort();
  }, [commands]);

  // Filter
  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const inFilters = commands.filter(
      (cmd) =>
        (activeCategory === "all" || cmd.category === activeCategory) &&
        (activeTool === "all" || cmd.name === activeTool)
    );
    const found = inFilters.flatMap((cmd) => {
      // A match on the section shows all of it
      if (!q || [cmd.name, cmd.description, cmd.category].some((t) => t.toLowerCase().includes(q))) return [cmd];
      const matches = (e: CommandEntryData) => e.searchText.includes(q);
      if (!cmd.entries.some(matches)) return [];
      // Otherwise only the commands that match, still with the section's warnings
      return [{ ...cmd, entries: cmd.entries.filter((e) => !e.code || matches(e)) }];
    });
    if (found.length > 0) return found;
    // No command says it in those words, but a task might: "open ports"
    return inFilters.filter((cmd) => suggested.some((task) => task.category === cmd.category));
  }, [commands, search, activeCategory, activeTool, suggested]);

  const count = (list: CommandData[]) =>
    list.reduce((n, cmd) => n + cmd.entries.filter((e) => e.code).length, 0);

  // Group filtered results by category → tool
  const grouped = React.useMemo(() => {
    const map = new Map<
      string,
      { tools: Map<string, CommandData[]> }
    >();
    for (const cmd of filtered) {
      if (!map.has(cmd.category)) {
        map.set(cmd.category, { tools: new Map() });
      }
      const cat = map.get(cmd.category)!;
      if (!cat.tools.has(cmd.name)) {
        cat.tools.set(cmd.name, []);
      }
      cat.tools.get(cmd.name)!.push(cmd);
    }
    return map;
  }, [filtered]);

  return (
    <div className="space-y-6">
      <TaskPicker
        tasks={tasks}
        activeId={activeTask}
        onPick={setActiveTask}
        onJump={jumpToTask}
        onSeeAll={seeAll}
        headingRef={taskHeading}
      />

      <h2 ref={listHeading} tabIndex={-1} className="scroll-mt-24 pt-6 text-xl font-semibold outline-none">
        All commands
      </h2>

      {/* Search + Filters */}
      <div className="space-y-4">
        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search commands"
            placeholder="Search by tool or task, e.g. open ports"
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] py-2 pl-10 pr-10 text-sm outline-none focus:border-[var(--primary)] focus:ring-1 focus:ring-[var(--primary)]"
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {suggested.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="text-[var(--muted-foreground)]">Not sure where to start?</span>
            {suggested.map((task) => (
              <button
                key={task.id}
                type="button"
                onClick={() => jumpToTask(task.id)}
                className="inline-flex items-center gap-1 text-[var(--primary)] hover:underline"
              >
                {task.title} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </button>
            ))}
          </div>
        )}

        {/* Category pills */}
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setActiveCategory("all")}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              activeCategory === "all"
                ? "bg-[var(--primary)] text-[var(--primary-foreground)]"
                : "bg-[var(--muted)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            }`}
          >
            All Categories
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() =>
                setActiveCategory(activeCategory === cat ? "all" : cat)
              }
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                activeCategory === cat
                  ? "bg-[var(--primary)] text-[var(--primary-foreground)]"
                  : "bg-[var(--muted)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Tool filter + count */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <select
            aria-label="Section"
            value={activeTool}
            onChange={(e) => setActiveTool(e.target.value)}
            className="min-w-0 max-w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-sm outline-none focus:border-[var(--primary)]"
          >
            <option value="all">All Sections</option>
            {sections.map((section) => (
              <option key={section} value={section}>
                {section}
              </option>
            ))}
          </select>
          <span className="text-sm text-[var(--muted-foreground)]">
            {count(filtered)} of {count(commands)} commands
          </span>
        </div>
      </div>

      {/* Results */}
      {filtered.length === 0 ? (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--background-card)] p-8 text-center">
          <p className="text-[var(--muted-foreground)]">
            No commands match your filters.
          </p>
          <button
            onClick={() => {
              setSearch("");
              setActiveCategory("all");
              setActiveTool("all");
            }}
            className="mt-2 text-sm text-[var(--primary)] hover:underline"
          >
            Clear all filters
          </button>
        </div>
      ) : (
        Array.from(grouped.entries()).map(([category, data]) => (
          <section
            key={category}
            id={category.toLowerCase().replace(/\s+/g, "-")}
          >
            <h2 className="text-2xl font-semibold mb-4">
              {category}
            </h2>
            {Array.from(data.tools.entries()).map(([name, cmds]) => (
              <div
                key={name}
                className="mb-8"
                id={name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}
              >
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <h3 className="text-xl font-medium">{name}</h3>
                  {cmds[0]?.kind === "technique" && (
                    <Badge variant="outline">Technique</Badge>
                  )}
                  <BookmarkButton
                    id={`cmd-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
                    type="command"
                    title={name}
                    category={category}
                  />
                </div>
                {cmds[0]?.description && (
                  <p className="mt-1.5 mb-3 max-w-3xl text-sm text-[var(--muted-foreground)]">
                    <WithInlineCode text={cmds[0].description} />
                  </p>
                )}
                <div className="divide-y divide-[var(--border-bright)] rounded-lg border border-[var(--border)] bg-[var(--muted)]">
                  {cmds.flatMap((cmd) =>
                    cmd.entries.map((entry, i) => (
                      <CommandRow key={`${cmd.id}-${i}`} entry={entry} />
                    ))
                  )}
                </div>
              </div>
            ))}
          </section>
        ))
      )}
    </div>
  );
}

function CommandRow({ entry }: { entry: CommandEntryData }) {
  return (
    <div className="flex items-start gap-2 py-3 pl-4 pr-2">
      <div className="min-w-0 flex-1 space-y-1.5">
        {entry.notes.map((note) => (
          <p key={note} className="text-sm text-[var(--muted-foreground)]">
            {note}
          </p>
        ))}
        {entry.code && (
          <div
            className="text-sm [&_pre]:overflow-x-auto [&_pre]:!bg-transparent [&_pre]:!p-0"
            dangerouslySetInnerHTML={{ __html: entry.html }}
          />
        )}
      </div>
      {entry.code && (
        <CopyButton code={entry.code} label={`Copy: ${entry.code.split("\n")[0]}`} className="shrink-0" />
      )}
    </div>
  );
}

/** Description text, with `code` marked up as code. */
function WithInlineCode({ text }: { text: string }) {
  return text.split(/`([^`]+)`/).map((part, i) =>
    i % 2 ? (
      <code key={i} className="rounded bg-[var(--muted)] px-1 py-0.5 font-mono text-[0.9em]">
        {part}
      </code>
    ) : (
      part
    )
  );
}
