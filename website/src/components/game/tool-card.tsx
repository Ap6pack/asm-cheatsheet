import { cn } from "@/lib/utils/cn";
import type { ToolCard as Card } from "@/lib/game/tools/catalog";

const KIND: Record<Card["kind"], { label: string; cls: string }> = {
  passive: { label: "Passive", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40" },
  active: { label: "Active", cls: "bg-rose-500/15 text-rose-300 border-rose-500/40" },
  utility: { label: "Utility", cls: "bg-sky-500/15 text-sky-300 border-sky-500/40" },
};

/** A collectible tool card: what it is, how loud it is, what to type. */
export function ToolCardView({ card, locked, className }: { card: Card; locked?: boolean; className?: string }) {
  const kind = KIND[card.kind];
  return (
    <div
      className={cn(
        "relative flex flex-col gap-2 rounded-xl border-2 bg-gradient-to-b from-slate-900 to-slate-950 p-4 text-slate-100 shadow-lg",
        locked ? "border-slate-700 opacity-60" : "border-cyan-500/60",
        className
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-lg font-bold">{locked ? "???" : card.name}</span>
        <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide", locked ? "border-slate-600 text-slate-400" : kind.cls)}>
          {locked ? "Locked" : kind.label}
        </span>
      </div>
      {locked ? (
        <p className="text-sm text-slate-400">🔒 Unlocks in a later level.</p>
      ) : (
        <>
          <p className="text-sm text-slate-300">{card.summary}</p>
          <div className="text-xs text-slate-400">
            Noise{" "}
            <span aria-label={`${card.noise} of 3`} className="tracking-widest text-amber-300">
              {"▮".repeat(card.noise)}
              <span className="text-slate-600">{"▯".repeat(3 - card.noise)}</span>
            </span>
          </div>
          <code className="block overflow-x-auto whitespace-nowrap rounded bg-black/40 px-2 py-1 font-mono text-[11px] text-emerald-300">
            {card.example}
          </code>
          {card.why && <p className="text-xs leading-snug text-slate-400">{card.why}</p>}
        </>
      )}
    </div>
  );
}
