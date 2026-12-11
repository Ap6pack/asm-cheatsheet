import type { LabFigure as LabFigureData } from "@/lib/content/types";
import { cn } from "@/lib/utils/cn";

/**
 * A real incident's headline number on its lab card. The number comes from a
 * source the lab cites; validateLab() enforces that, and the content file
 * carries the source's own wording in `quote`.
 */
export function LabFigure({
  figure,
  className,
}: {
  figure: LabFigureData;
  className?: string;
}) {
  return (
    <p className={cn("flex items-baseline gap-2", className)}>
      <span className="text-2xl font-bold tabular-nums">{figure.value}</span>
      <span className="text-sm text-[var(--muted-foreground)]">
        {figure.label}
      </span>
    </p>
  );
}
