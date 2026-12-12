"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  GraduationCap,
  Terminal,
  Wrench,
  GitBranch,
  Shield,
  FileText,
  BookOpen,
  FlaskConical,
  Gamepad2,
  Library,
  Search,
  Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils/cn";
import {
  createSearchIndex,
  type ClientSearchIndex,
} from "@/lib/search/client-search";
import type { SearchEntry } from "@/lib/content/types";

const typeIcons: Record<SearchEntry["type"], React.ElementType> = {
  module: GraduationCap,
  command: Terminal,
  tool: Wrench,
  workflow: GitBranch,
  scenario: Shield,
  "case-study": FileText,
  guide: BookOpen,
  lab: FlaskConical,
  game: Gamepad2,
  reference: Library,
};

const typeLabels: Record<SearchEntry["type"], string> = {
  module: "Module",
  command: "Command",
  tool: "Tool",
  workflow: "Workflow",
  scenario: "Scenario",
  "case-study": "Case Study",
  guide: "Guide",
  lab: "Lab",
  game: "Game",
  reference: "Reference",
};

export function SearchDialog() {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [loaded, setLoaded] = React.useState<{
    entries: SearchEntry[];
    searchIndex: ClientSearchIndex;
  } | null>(null);
  const [failed, setFailed] = React.useState(false);
  const inFlight = React.useRef(false);

  // Derived rather than stored: loading is simply "open, no index yet, and
  // the last attempt didn't fail".
  const loading = open && loaded === null && !failed;
  const entryCount = loaded?.entries.length ?? 0;

  // Reopening the dialog after a failed load tries again. Adjusting state in
  // response to a change during render avoids an extra effect pass.
  const [prevOpen, setPrevOpen] = React.useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open && failed) setFailed(false);
  }

  // Fetch search data and build the FlexSearch index on first open. State is
  // only set from the async callbacks. A failure sets `failed`, which stops
  // the effect re-firing — previously a failed fetch reset `loading`, which
  // re-ran the effect and refetched in a loop while the dialog stayed open.
  React.useEffect(() => {
    if (!open || loaded !== null || failed || inFlight.current) return;
    inFlight.current = true;
    fetch("/search-data.json")
      .then((res) => {
        if (!res.ok) throw new Error(`search index: HTTP ${res.status}`);
        return res.json() as Promise<SearchEntry[]>;
      })
      .then((entries) =>
        setLoaded({ entries, searchIndex: createSearchIndex(entries) })
      )
      .catch(() => setFailed(true))
      .finally(() => {
        inFlight.current = false;
      });
  }, [open, loaded, failed]);

  // Cmd+K listener
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  const searchIndex = loaded?.searchIndex ?? null;
  const results = React.useMemo(
    () => (searchIndex ? searchIndex.search(query) : []),
    [searchIndex, query]
  );

  // The highlighted row is tied to the result list it was chosen in, so a new
  // result list (new query, or the index finishing loading) starts back at
  // the first row — derived from identity, with no reset effect.
  const [selection, setSelection] = React.useState({ results, index: 0 });
  const selectedIndex = selection.results === results ? selection.index : 0;
  const setSelectedIndex = (update: (current: number) => number) =>
    setSelection({ results, index: update(selectedIndex) });

  const handleSelect = (url: string) => {
    setOpen(false);
    setQuery("");
    router.push(url);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      // Clamp at 0 too: with no results, length - 1 would be -1
      setSelectedIndex((prev) =>
        Math.max(0, Math.min(prev + 1, results.length - 1))
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === "Enter" && results[selectedIndex]) {
      e.preventDefault();
      handleSelect(results[selectedIndex].url);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="overflow-hidden p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">Search</DialogTitle>
        <div className="flex items-center border-b border-[var(--border)] px-3">
          <Search className="mr-2 h-4 w-4 shrink-0 text-[var(--muted-foreground)]" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search commands, tools, modules..."
            className="flex h-12 w-full bg-transparent text-sm outline-none placeholder:text-[var(--muted-foreground)]"
            autoFocus
            aria-label="Search commands, tools, modules"
            aria-autocomplete="list"
            aria-controls="search-results-list"
            aria-activedescendant={results[selectedIndex] ? `search-result-${results[selectedIndex].id}` : undefined}
            role="combobox"
            aria-expanded={results.length > 0}
          />
          {loading && <Loader2 className="h-4 w-4 animate-spin text-[var(--muted-foreground)]" aria-label="Loading search results" />}
        </div>

        {/* Screen reader announcement for result count */}
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {query.length > 1 && !loading && results.length > 0 && `${results.length} results found`}
          {query.length > 1 && !loading && results.length === 0 && `No results found for ${query}`}
        </div>

        <div className="max-h-[300px] overflow-y-auto px-2 py-2">
          {failed && (
            <div className="py-6 text-center text-sm text-[var(--muted-foreground)]" role="alert">
              <p>Search is unavailable — the search index couldn&apos;t be loaded.</p>
              <button
                type="button"
                onClick={() => setFailed(false)}
                className="mt-2 underline underline-offset-4 hover:text-[var(--foreground)]"
              >
                Try again
              </button>
            </div>
          )}

          {query.length > 1 && results.length === 0 && !loading && !failed && (
            <p className="py-6 text-center text-sm text-[var(--muted-foreground)]">
              No results found for &quot;{query}&quot;
            </p>
          )}

          {results.length > 0 && (
            <ul id="search-results-list" role="listbox" aria-label="Search results">
              {results.map((result, index) => {
                const Icon = typeIcons[result.type];
                return (
                  <li
                    key={result.id}
                    id={`search-result-${result.id}`}
                    role="option"
                    aria-selected={index === selectedIndex}
                  >
                    <button
                      onClick={() => handleSelect(result.url)}
                      onMouseEnter={() => setSelectedIndex(() => index)}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm transition-colors",
                        index === selectedIndex
                          ? "bg-[var(--background-elevated)] text-[var(--foreground-accent)]"
                          : "text-[var(--foreground)]"
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0 text-[var(--muted-foreground)]" />
                      <div className="flex-1 overflow-hidden">
                        <p className="truncate font-medium">{result.title}</p>
                        {result.category && (
                          <p className="truncate text-xs text-[var(--muted-foreground)]">
                            {result.category}
                          </p>
                        )}
                      </div>
                      <span className="shrink-0 rounded-md bg-[var(--muted)] px-1.5 py-0.5 text-xs text-[var(--muted-foreground)]">
                        {typeLabels[result.type]}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {query.length <= 1 && !loading && entryCount > 0 && (
            <p className="py-6 text-center text-sm text-[var(--muted-foreground)]">
              Type to search across {entryCount} items...
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
