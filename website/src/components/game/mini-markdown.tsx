import * as React from "react";

/** Paragraphs, **bold** and `code`: all the level text needs, without a parser. */
export function MiniMarkdown({ text, className }: { text: string; className?: string }) {
  return (
    <div className={className}>
      {text.split(/\n{2,}/).map((para, i) => (
        <p key={i} className="mb-2 last:mb-0">
          {para.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((part, j) => {
            if (part.startsWith("**")) return <strong key={j}>{part.slice(2, -2)}</strong>;
            if (part.startsWith("`"))
              return (
                <code key={j} className="rounded bg-[var(--background-elevated)] px-1 py-0.5 font-mono text-[0.9em]">
                  {part.slice(1, -1)}
                </code>
              );
            return <React.Fragment key={j}>{part}</React.Fragment>;
          })}
        </p>
      ))}
    </div>
  );
}
