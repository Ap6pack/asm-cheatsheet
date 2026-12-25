"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { CheckCircle2, Circle, Lightbulb, RotateCcw, Star, Volume2, VolumeX, Lock, Compass, Keyboard, Server, Skull, Swords } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGameStore, usePreferencesStore, totalXp, useHydration } from "@/lib/stores";
import type { GameStyle } from "@/lib/stores/preferences-store";
import { usePrefersReducedMotion } from "@/lib/utils/use-prefers-reduced-motion";
import { createShellState, runCommand, COMMANDS } from "@/lib/game/shell";
import {
  applyEvents,
  callAvailable,
  levelStatus,
  makeCall,
  newRun,
  raceState,
  rankFor,
  XP,
  type LevelRun,
  type Reward,
} from "@/lib/game/level";
import { DOWNLOAD_MB } from "@/lib/game/linux/machine";
import { applyReport, type CommandReport } from "@/lib/game/linux/report";
import { supportsLinux } from "@/lib/game/linux/spec";
import { nextMove } from "@/lib/game/guide";
import { GuidePanel } from "./guide-panel";
import { ScoreBreakdown, type EarnedBadge } from "./score-breakdown";
import { masteredWorlds, scoreRun, WORLD_MASTERY_XP } from "@/lib/game/scoring";
import { ACHIEVEMENTS } from "@/lib/game/achievements";
import { toolCard } from "@/lib/game/tools/catalog";
import { playSfx, type Sfx } from "@/lib/game/sound";
import type { GameLevel, GameWorld } from "@/lib/game/types";
import { dayView, findHost, roots } from "@/lib/game/world";
import { track } from "@/lib/utils/track";
import type { LinuxTerminalHandle } from "./linux-terminal";
import { Terminal, type TerminalEntry } from "./terminal";
import { AttackMap } from "./attack-map";
import { HostPanel } from "./host-panel";
import { MiniMarkdown } from "./mini-markdown";
import { ToolCardView } from "./tool-card";

export interface LevelSummary {
  slug: string;
  number: number;
  title: string;
  world: string;
}

interface Toast {
  id: number;
  text: string;
  xp: number;
  tone: "good" | "shadow" | "bad" | "gold" | "danger";
}

// Only players who start the real machine download it and its terminal.
const LinuxTerminal = dynamic(() => import("./linux-terminal").then((m) => m.LinuxTerminal), { ssr: false });

const PLAY_STYLES = [
  { value: "guided", title: "Guide me", text: "Pick each move from a few choices. No commands to know.", icon: Compass },
  { value: "typing", title: "I'll type", text: "Work out the commands yourself, with hints if you want them.", icon: Keyboard },
] as const;

let toastId = 0;

function summarise(rewards: Reward[]): Toast[] {
  const toasts: Toast[] = [];
  const assets = rewards.filter((r) => r.kind === "asset");
  const shadows = rewards.filter((r) => r.kind === "shadow");
  if (assets.length) {
    toasts.push({ id: ++toastId, tone: "good", xp: assets.length * XP.asset, text: assets.length === 1 ? `New asset: ${assets[0].host}` : `${assets.length} new assets` });
  }
  if (shadows.length) {
    toasts.push({ id: ++toastId, tone: "shadow", xp: shadows.length * XP.shadow, text: shadows.length === 1 ? "Shadow asset!" : `${shadows.length} shadow assets!` });
  }
  for (const r of rewards) {
    if (r.kind === "asset" || r.kind === "shadow") continue;
    const tone = r.kind === "penalty" || r.kind === "wrong" ? "bad" : r.kind === "objective" ? "gold" : "good";
    const text = r.kind === "objective" ? `Objective: ${r.label}` : r.kind === "wrong" ? "Wrong call · one star maximum" : r.label;
    toasts.push({ id: ++toastId, tone, xp: r.xp, text });
  }
  return toasts;
}

const TOAST_CLASS: Record<Toast["tone"], string> = {
  good: "border-cyan-400/60 bg-cyan-950/90 text-cyan-100",
  shadow: "border-purple-400/60 bg-purple-950/90 text-purple-100",
  bad: "border-rose-400/60 bg-rose-950/90 text-rose-100",
  gold: "border-amber-400/70 bg-amber-950/90 text-amber-100",
  danger: "border-red-500/70 bg-red-950/95 text-red-100",
};

export function LevelPlayer({ level, world, levels }: { level: GameLevel; world: GameWorld; levels: LevelSummary[] }) {
  const hydrated = useHydration();
  const reducedMotion = usePrefersReducedMotion();
  const store = useGameStore();
  const index = levels.findIndex((l) => l.slug === level.slug);
  const prevLevel = index > 0 ? levels[index - 1] : null;
  const nextLevel = levels[index + 1] ?? null;
  const locked = hydrated && prevLevel !== null && !store.levels[prevLevel.slug];
  const worldLevels = levels.filter((l) => l.world === level.world).map((l) => l.slug);

  const fresh = React.useCallback(
    () => ({
      shell: createShellState(world, level.tools, level.files, level.writable, level.startDay),
      run: newRun(level),
      entries: [
        {
          id: 0,
          command: "",
          lines: [
            { text: `Level ${level.number}: ${level.title}. Type help to see your tools.`, kind: "info" as const },
          ],
        },
      ] as TerminalEntry[],
    }),
    [world, level]
  );

  const [game, setGameState] = React.useState(fresh);
  // Reports from the Linux machine arrive between renders, so they build on this.
  const latest = React.useRef(game);
  const setGame = (next: typeof game) => {
    latest.current = next;
    setGameState(next);
  };
  const [selected, setSelected] = React.useState<string | null>(null);
  const [dark, setDark] = React.useState(false);
  const hostPanelRef = React.useRef<HTMLDivElement>(null);
  const onSelect = (host: string | null) => {
    setSelected(host);
    setDark(!host);
    // On a phone the panel is below the screen, and a click would seem to do nothing.
    requestAnimationFrame(() => hostPanelRef.current?.scrollIntoView({ block: "nearest", behavior: reducedMotion ? "auto" : "smooth" }));
  };
  const [draft, setDraft] = React.useState<{ text: string; nonce: number } | null>(null);
  const [toasts, setToasts] = React.useState<Toast[]>([]);
  const [showIntro, setShowIntro] = React.useState(true);
  const [showResult, setShowResult] = React.useState(false);
  const [hints, setHints] = React.useState<string[]>([]);
  const [newBadges, setNewBadges] = React.useState<EarnedBadge[]>([]);
  const [previousXp, setPreviousXp] = React.useState(0);
  // The host judged last in guided mode, kept on screen until Continue.
  const [judged, setJudged] = React.useState<string | null>(null);
  const entryId = React.useRef(1);

  // New players get the guide; anyone who already finished levels by typing
  // keeps what they're used to until they choose.
  const { gameStyle, setGameStyle, gameTerminal, setGameTerminal } = usePreferencesStore();
  const style: GameStyle = gameStyle ?? (Object.keys(store.levels).length > 0 ? "typing" : "guided");
  const guided = hydrated && style === "guided";

  // The real machine starts once the briefing is closed.
  const linuxOffered = hydrated && supportsLinux(world, level);
  const linux = linuxOffered && gameTerminal === "linux" && !showIntro;
  const linuxRef = React.useRef<LinuxTerminalHandle>(null);
  const [linuxReady, setLinuxReady] = React.useState(false);
  const [running, setRunning] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);

  const { shell, run, entries } = game;
  const status = levelStatus(level, run);
  const race = raceState(level, run);
  const score = scoreRun(level, run, status);
  // The rank uses banked XP only. An unfinished attempt can still be lost.
  const displayXp = hydrated ? totalXp(store, levels) : 0;
  const rank = rankFor(displayXp);

  const sfx = (s: Sfx) => {
    if (!store.muted) playSfx(s);
  };

  const pushToasts = (items: Toast[]) => {
    if (items.length === 0) return;
    setToasts((t) => [...t, ...items].slice(-6));
    for (const item of items) {
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== item.id)), reducedMotion ? 4000 : 2600);
    }
  };

  /** Everything that happens after the run changes: badges, ranks, the end. */
  const settle = (prevRun: LevelRun, nextRun: LevelRun, rewards: Reward[]) => {
    const before = levelStatus(level, prevRun);
    const after = levelStatus(level, nextRun);
    const toastsOut = summarise(rewards);

    // Race ticker.
    const prevRace = raceState(level, prevRun);
    const nextRace = raceState(level, nextRun);
    if (level.race && prevRace && nextRace && nextRace.done > prevRace.done) {
      for (const step of level.race.steps.slice(prevRace.done, nextRace.done)) {
        toastsOut.push({ id: ++toastId, tone: "danger", xp: 0, text: `⚔ ${step.text}` });
      }
    }

    // Save the run before checking badges so today's streak and stars count
    // on the finishing action, including when a level takes only one move.
    const fresh: EarnedBadge[] = [];
    if (after.complete && !before.complete) {
      const previous = useGameStore.getState().levels;
      setPreviousXp(previous[level.slug]?.xp ?? 0);
      const result = scoreRun(level, nextRun, after);
      store.completeLevel(level.slug, {
        stars: after.stars,
        xp: result.xp,
        mastery: result.mastery,
        commands: nextRun.commandCount,
      });
      if (!masteredWorlds(levels, previous).has(world.id) &&
          masteredWorlds(levels, useGameStore.getState().levels).has(world.id)) {
        fresh.push({
          id: `mastery-${world.id}`, title: `${world.name} mastery`, icon: "🏅", xp: WORLD_MASTERY_XP,
        });
      }
    }

    const current = useGameStore.getState();
    const stars = Object.fromEntries(Object.entries(current.levels).map(([k, v]) => [k, v.stars]));
    const ctx = { level, world, run: nextRun, status: after, stars, worldLevels, streak: current.streak.count };
    for (const badge of ACHIEVEMENTS) {
      if (!current.achievements[badge.id] && badge.check(ctx) && store.award(badge.id)) fresh.push(badge);
    }
    if (fresh.length) setNewBadges((badges) => [...badges, ...fresh]);
    for (const a of fresh) toastsOut.push({ id: ++toastId, tone: "gold", xp: a.xp, text: `${a.icon} Badge: ${a.title}` });

    const nextRank = rankFor(totalXp(useGameStore.getState(), levels));
    if (hydrated && nextRank.index > rank.index) {
      toastsOut.push({ id: ++toastId, tone: "gold", xp: 0, text: `⬆ Rank up! You're now ${nextRank.title}` });
    }

    pushToasts(toastsOut);

    if (after.lost && !before.lost) {
      sfx("lose");
      setShowResult(true);
    } else if (after.complete && !before.complete) {
      track("Game Level Completed", { level: level.slug, stars: after.stars, style, terminal: linux ? "linux" : "builtin" });
      sfx("win");
      setShowResult(true);
    } else {
      if (nextRank.index > rank.index) sfx("levelup");
      else if (rewards.some((r) => r.kind === "objective")) sfx("objective");
      else if (rewards.some((r) => r.kind === "penalty" || r.kind === "wrong")) sfx("wrong");
      else if (rewards.some((r) => r.kind === "shadow" || r.kind === "combo" || r.kind === "call")) sfx("xp");
      else if (rewards.some((r) => r.kind === "asset")) sfx("reveal");
    }
  };

  const finished = status.complete || status.lost;

  /** A command finished on the Linux machine. */
  const onLinuxCommand = (report: CommandReport, output: string[]) => {
    setRunning(false);
    const now = latest.current;
    const before = levelStatus(level, now.run);
    if (before.complete || before.lost) return;
    const res = applyReport(now.shell, report);
    const applied = applyEvents(world, level, now.run, res.events, res.state);
    const lines = output.map((text) => ({ text, kind: "out" as const }));
    const entry: TerminalEntry = { id: entryId.current++, command: report.command, lines };
    setGame({ shell: res.state, run: applied.run, entries: [...now.entries, entry] });
    settle(now.run, applied.run, applied.rewards);
  };

  const onRun = (input: string) => {
    if (finished) return;
    if (linux) {
      setRunning(true);
      linuxRef.current?.type(input, true);
      return;
    }
    const res = runCommand(world, shell, input);
    const applied = applyEvents(world, level, run, res.events, res.state);
    const entry: TerminalEntry = { id: entryId.current++, command: input, lines: res.lines };
    setGame({ shell: res.state, run: applied.run, entries: res.clear ? [] : [...entries, entry] });
    settle(run, applied.run, applied.rewards);
  };

  const onCall = (host: string, verdict: "finding" | "fine") => {
    if (finished) return;
    const made = makeCall(level, run, host, verdict, shell);
    if (!made) return;
    setGame({ ...game, run: made.run });
    settle(run, made.run, made.rewards);
  };

  const restart = () => {
    setGame(fresh());
    setAttempt((n) => n + 1);
    setRunning(false);
    setSelected(null);
    setDark(false);
    setJudged(null);
    setHints([]);
    setShowResult(false);
    setNewBadges([]);
    setPreviousXp(0);
    setToasts([]);
  };

  const onGuidedCall = (host: string, verdict: "finding" | "fine") => {
    setJudged(host);
    setSelected(host);
    onCall(host, verdict);
  };

  // The two terminals keep separate files, so changing over starts the level again.
  const switchTerminal = (terminal: "builtin" | "linux") => {
    restart();
    setLinuxReady(false);
    setGameTerminal(terminal);
    if (terminal === "linux") track("Real Linux Started", { level: level.slug });
  };

  const type = (text: string) => setDraft((d) => ({ text, nonce: (d?.nonce ?? 0) + 1 }));

  const view = dayView(world, shell.day);
  const pendingCalls = (level.calls ?? []).filter((c) => !run.calls[c.host] && callAvailable(c, run)).map((c) => c.host);
  const completions = [
    ...Object.keys(COMMANDS),
    ...Object.keys(shell.files),
    ...run.revealed,
    ...roots(world),
  ];

  const move = guided && !finished ? nextMove(world, level, shell, run) : null;
  const lastCall = judged ? level.calls?.find((c) => c.host === judged) : undefined;
  const deciding = judged ?? (move?.kind === "call" ? move.host : null);

  const closeIntro = () => {
    setShowIntro(false);
    // Keep the choice, or finishing this level would change the default.
    setGameStyle(style);
  };

  if (locked) {
    return (
      <div className="mx-auto max-w-md space-y-4 rounded-xl border border-[var(--border)] bg-[var(--background-card)] p-8 text-center">
        <Lock className="mx-auto h-10 w-10 text-[var(--muted-foreground)]" aria-hidden />
        <h1 className="text-2xl font-bold">Level {level.number} is locked</h1>
        <p className="text-[var(--muted-foreground)]">Finish {prevLevel!.title} first.</p>
        <Button asChild>
          <Link href={`/play/${prevLevel!.slug}`}>Play {prevLevel!.title}</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* HUD */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-[var(--border)] bg-[var(--background-card)] px-4 py-2">
        <div className="min-w-0">
          <div className="text-xs uppercase tracking-wide text-[var(--muted-foreground)]">
            <Link href="/play" className="hover:underline">World {world.order}: {world.name}</Link> · Level {level.number}
          </div>
          <h1 className="truncate text-lg font-bold leading-tight">{level.title}</h1>
        </div>
        <div className="flex min-w-[180px] flex-1 items-center gap-2" title={`${displayXp} XP`}>
          <span className="whitespace-nowrap rounded-full bg-[var(--primary)]/15 px-2 py-0.5 text-xs font-semibold text-[var(--primary)]">
            {hydrated ? rank.title : "…"}
          </span>
          <div
            className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--background-elevated)]"
            role="progressbar"
            aria-label="XP towards next rank"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(rank.progress * 100)}
          >
            <div className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all duration-500" style={{ width: `${rank.progress * 100}%` }} />
          </div>
          <span className="whitespace-nowrap font-mono text-xs tabular-nums">{displayXp} XP</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {world.days ? (
            <span className="font-mono tabular-nums" title="Days in this world: sleep 1d moves to tomorrow morning">
              ☀ Day {shell.day}/{world.days}
            </span>
          ) : null}
          <span className="whitespace-nowrap font-mono tabular-nums" title="Commands run / par for three stars">
            ⌨ {shell.commandCount}/{level.par}
          </span>
          {!finished && <span className="whitespace-nowrap text-xs tabular-nums">{run.xp} base XP</span>}
          <span className="flex" aria-label={`${status.availableStars} stars ${finished ? "earned" : "available"}`}>
            {status.starChecks.map((s, i) => (
              <Star
                key={i}
                aria-hidden
                className={cn(
                  "h-4 w-4",
                  i >= status.availableStars
                    ? "text-slate-600"
                    : "fill-amber-400 text-amber-400"
                )}
              />
            ))}
          </span>
          {hydrated && (
            <Button
              variant="outline"
              size="sm"
              aria-pressed={guided}
              onClick={() => {
                setJudged(null);
                setGameStyle(guided ? "typing" : "guided");
              }}
            >
              <Compass className="mr-1.5 h-4 w-4" aria-hidden /> Guide {guided ? "on" : "off"}
            </Button>
          )}
          <Button variant="ghost" size="icon" onClick={store.toggleMuted} aria-label={store.muted ? "Unmute sound" : "Mute sound"}>
            {store.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </Button>
          <Button variant="ghost" size="icon" onClick={restart} aria-label="Restart level">
            <RotateCcw className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {race && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-2 text-sm text-red-100" aria-live="polite">
          <div className="mb-1 flex items-center gap-2 font-semibold">
            <Swords className="h-4 w-4" aria-hidden /> Attacker progress
          </div>
          <div className="flex gap-1" aria-hidden>
            {level.race!.steps.map((s, i) => (
              <div key={i} className={cn("h-2 flex-1 rounded", i < race.done ? (s.exploits ? "bg-red-500" : "bg-red-400/70") : "bg-red-900/60")} />
            ))}
          </div>
          <p className="mt-1 text-xs text-red-200">
            {race.breached
              ? `Breached: ${race.breached}`
              : race.next
                ? `Next move ${race.next.day !== undefined ? `on day ${race.next.day}` : `after command ${race.next.at}`}: ${race.next.text.replace(/…$/, "")}`
                : "The attacker is out of moves."}
          </p>
        </div>
      )}

      {guided && !finished && (
        <GuidePanel
          move={move}
          lastEntry={entries.at(-1) ?? null}
          onRun={onRun}
          waiting={linux && !linuxReady ? "Your Linux machine is starting…" : running ? "Running on your Linux machine. Real tools can take up to 30 seconds…" : undefined}
          decision={
            deciding && (
              <HostPanel
                world={findHost(view, deciding) ? view : world}
                level={level}
                run={run}
                host={deciding}
                tools={level.tools}
                onType={type}
                onCall={onGuidedCall}
                disabled={finished}
                guided
              />
            )
          }
          onContinue={judged ? () => setJudged(null) : undefined}
        />
      )}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="relative h-[340px] sm:h-[420px]">
          <Toasts toasts={toasts} reducedMotion={reducedMotion} />
          <AttackMap
            world={world}
            today={view}
            run={run}
            selected={selected}
            onSelect={onSelect}
            pendingCalls={pendingCalls}
            breached={race?.breached ?? null}
            reducedMotion={reducedMotion}
          />
        </div>
        <div className="flex flex-col gap-3">
          <section aria-labelledby="objectives-heading" className="rounded-lg border border-[var(--border)] bg-[var(--background-card)] p-3">
            <h2 id="objectives-heading" className="mb-2 text-sm font-semibold">
              Objectives {status.objectivesDone}/{level.objectives.length}
            </h2>
            <ul className="space-y-2">
              {level.objectives.map((o) => {
                const done = run.completed.includes(o.id);
                const hintOpen = hints.includes(o.id);
                return (
                  <li key={o.id} className="text-sm">
                    <div className="flex items-start gap-2">
                      {done ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" aria-label="Done" />
                      ) : (
                        <Circle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--muted-foreground)]" aria-label="Not done" />
                      )}
                      <span className={cn("flex-1", done && "text-[var(--muted-foreground)] line-through")}>{o.text}</span>
                      <span className="font-mono text-xs text-amber-500">+{o.xp}</span>
                    </div>
                    {!done && (
                      <div className="ml-6 mt-1">
                        {hintOpen ? (
                          <div className="rounded bg-[var(--background-elevated)] p-2 text-xs">
                            <p>{o.hint}</p>
                            {o.command && (
                              <button type="button" className="mt-1 font-medium text-[var(--primary)] hover:underline" onClick={() => type(o.command!)}>
                                Type it for me
                              </button>
                            )}
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                            onClick={() => setHints((h) => [...h, o.id])}
                          >
                            <Lightbulb className="h-3 w-3" aria-hidden /> Hint
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
          <div ref={hostPanelRef} className="scroll-mb-4 scroll-mt-20">
            <HostPanel
              world={selected && !findHost(view, selected) ? world : view}
              level={level}
              run={run}
              host={selected}
              dark={dark}
              tools={level.tools}
              onType={type}
              onCall={onCall}
              disabled={finished}
            />
          </div>
        </div>
      </div>

      {linuxOffered && !linux && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-[var(--border)] bg-[var(--background-card)] px-4 py-3 text-sm">
          <Server className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden />
          <p className="min-w-0 flex-1 basis-64">
            <strong>Want the real thing?</strong> Play this level on a real Linux machine with the real tools, running
            inside your browser.{" "}
            <span className="text-[var(--muted-foreground)]">
              Downloads about {DOWNLOAD_MB.start} MB to start and {DOWNLOAD_MB.tools} MB of tools.
              {shell.commandCount > 0 && " Switching starts the level again."}
            </span>
          </p>
          <Button variant="outline" size="sm" onClick={() => switchTerminal("linux")}>
            Start real Linux
          </Button>
        </div>
      )}
      <div className={linux ? "h-[380px] sm:h-[440px]" : "h-[300px] sm:h-[340px]"}>
        {linux ? (
          <LinuxTerminal
            ref={linuxRef}
            world={world}
            level={level}
            attempt={attempt}
            draft={draft}
            onCommand={onLinuxCommand}
            onReady={setLinuxReady}
            onLeave={() => switchTerminal("builtin")}
          />
        ) : (
        <Terminal entries={entries} onRun={onRun} completions={completions} history={shell.history} draft={draft} disabled={finished} />
        )}
      </div>

      {/* Briefing */}
      <Dialog open={showIntro} onOpenChange={(open) => (open ? setShowIntro(true) : closeIntro())}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Level {level.number}: {level.title}
            </DialogTitle>
            <DialogDescription>{level.tagline}</DialogDescription>
          </DialogHeader>
          <p className="text-sm">
            <strong>{score.tier.title} · ×{score.tier.percent / 100} base XP</strong> · Par {level.par}.
            {" "}A wrong decision limits this run to one star.
          </p>
          <MiniMarkdown text={level.briefing} className="text-sm leading-relaxed" />
          {level.unlocks && level.unlocks.length > 0 && (
            <div>
              <p className="mb-2 text-sm font-semibold text-amber-500">✨ New tool{level.unlocks.length > 1 ? "s" : ""} unlocked!</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {level.unlocks.map((name) => {
                  const card = toolCard(name);
                  return card ? <ToolCardView key={name} card={card} className={cn(!reducedMotion && "game-pop")} /> : null;
                })}
              </div>
            </div>
          )}
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">How do you want to play?</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {PLAY_STYLES.map(({ value, title, text, icon: Icon }) => (
                <label
                  key={value}
                  className="flex cursor-pointer gap-3 rounded-lg border border-[var(--border-bright)] p-3 text-sm has-checked:border-[var(--primary)] has-checked:bg-[var(--primary)]/10 has-focus-visible:ring-2 has-focus-visible:ring-[var(--ring)]"
                >
                  <input
                    type="radio"
                    name="play-style"
                    value={value}
                    checked={style === value}
                    onChange={() => setGameStyle(value)}
                    className="sr-only"
                  />
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" aria-hidden />
                  <span>
                    <span className="block font-semibold">{title}</span>
                    <span className="text-[var(--muted-foreground)]">{text}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <p className="text-xs text-[var(--muted-foreground)]">
            {world.name} is fictional. Everything runs in your browser against a simulated internet; nothing is sent anywhere.
          </p>
          <DialogFooter>
            <Button
              onClick={() => {
                closeIntro();
                if (style === "typing") setTimeout(() => document.getElementById("game-terminal-input")?.focus(), 50);
              }}
            >
              Start hunting
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Results */}
      <Dialog open={showResult} onOpenChange={setShowResult}>
        <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
          {status.lost ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Skull className="h-5 w-5 text-red-500" aria-hidden /> The attacker got there first
                </DialogTitle>
                <DialogDescription>
                  They reached {race?.breached} before you reported it.{" "}
                  {level.race?.steps.some((s) => s.day !== undefined)
                    ? "Each morning gives them a move: judge every alert on the day it arrives, before you sleep again."
                    : "Every command buys them a move: discover and probe in as few commands as you can, then make your calls."}
                </DialogDescription>
              </DialogHeader>
              <ScoreBreakdown run={run} status={status} score={score} previousXp={previousXp} badges={newBadges} />
              <DialogFooter>
                <Button onClick={restart}>
                  <RotateCcw className="mr-2 h-4 w-4" aria-hidden /> Try again
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Level complete!</DialogTitle>
                <DialogDescription>
                  {score.xp} XP this run · Best {store.levels[level.slug]?.xp ?? score.xp} XP
                </DialogDescription>
              </DialogHeader>
              <div className="flex justify-center gap-3 py-2" aria-label={`${status.stars} of 3 stars`}>
                {[0, 1, 2].map((i) => (
                  <Star
                    key={i}
                    aria-hidden
                    className={cn("h-12 w-12", i < status.stars ? "fill-amber-400 text-amber-400" : "text-slate-600", i < status.stars && !reducedMotion && "game-star")}
                    style={{ animationDelay: `${i * 0.25}s` }}
                  />
                ))}
              </div>
              <ul className="space-y-1 text-sm">
                {status.starChecks.map((s) => (
                  <li key={s.label} className="flex items-center gap-2">
                    {s.met ? <CheckCircle2 className="h-4 w-4 text-emerald-500" aria-label="Met" /> : <Circle className="h-4 w-4 text-slate-500" aria-label="Not met" />}
                    {s.label}
                  </li>
                ))}
              </ul>
              <ScoreBreakdown run={run} status={status} score={score} previousXp={previousXp} badges={newBadges} />
              {/* The results cover the guide, which was showing why this was right or wrong. */}
              {lastCall && (
                <p className="text-sm">
                  <strong>
                    Your last decision was {run.calls[lastCall.host]?.verdict === lastCall.verdict ? "right" : "wrong"}:
                  </strong>{" "}
                  <span className="break-all font-mono text-xs">{lastCall.host}</span> is{" "}
                  {lastCall.verdict === "finding" ? "a finding" : "fine"}. {lastCall.why}
                </p>
              )}
              <MiniMarkdown text={level.debrief} className="rounded-lg bg-[var(--background-elevated)] p-3 text-sm leading-relaxed" />
              {level.learnMore.length > 0 && (
                <p className="text-sm">
                  Learn more:{" "}
                  {level.learnMore.map((m, i) => (
                    <React.Fragment key={m.href}>
                      {i > 0 && " · "}
                      <Link href={m.href} className="text-[var(--primary)] hover:underline">
                        {m.label}
                      </Link>
                    </React.Fragment>
                  ))}
                </p>
              )}
              <DialogFooter className="gap-2">
                <Button variant="outline" onClick={restart}>
                  Replay level
                </Button>
                {nextLevel ? (
                  <Button asChild>
                    <Link href={`/play/${nextLevel.slug}`}>Next: {nextLevel.title}</Link>
                  </Button>
                ) : (
                  <Button asChild>
                    <Link href="/play">Back to the campaign</Link>
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Toasts({ toasts, reducedMotion }: { toasts: Toast[]; reducedMotion: boolean }) {
  return (
    <div className="pointer-events-none absolute right-2 top-7 z-20 flex w-64 flex-col items-end gap-1.5" aria-live="polite" role="status">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cn(
            "flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium shadow-xl backdrop-blur",
            TOAST_CLASS[t.tone],
            !reducedMotion && "game-rise"
          )}
        >
          <span>{t.text}</span>
          {t.xp > 0 && <span className="font-mono font-bold text-amber-300">+{t.xp}</span>}
        </div>
      ))}
    </div>
  );
}
