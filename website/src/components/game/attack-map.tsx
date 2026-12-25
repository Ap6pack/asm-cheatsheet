"use client";

import * as React from "react";
import { cn } from "@/lib/utils/cn";
import type { GameWorld } from "@/lib/game/types";
import type { LevelRun } from "@/lib/game/level";
import { isShadow } from "@/lib/game/level";
import { bucketLabel } from "@/lib/game/world";

interface AttackMapProps {
  world: GameWorld;
  run: LevelRun;
  selected: string | null;
  /** Null when the player clicks a host that is still in the dark. */
  onSelect: (host: string | null) => void;
  /** Hosts whose call button is ready. */
  pendingCalls: string[];
  /** Host the attacker breached (race levels). */
  breached: string | null;
  reducedMotion: boolean;
  /** The world as it stands today (day-based worlds); layout still uses `world`. */
  today?: GameWorld;
}

const W = 640;
const H = 440;
const CX = W / 2;
const CY = H / 2;
const RX = 215;
const RY = 145;

function statusColour(status: number) {
  if (status < 300) return "#22c55e";
  if (status < 400) return "#38bdf8";
  if (status < 500) return "#f59e0b";
  return "#ef4444";
}

/** Round so the server and the browser print identical coordinates. */
const r2 = (v: number) => Math.round(v * 100) / 100;

/** Hosts under the primary root lose it; hosts under other roots keep their name, minus ".example". */
const short = (host: string, root: string) =>
  host.endsWith(`.${root}`) ? host.slice(0, -root.length - 1) : bucketLabel(host) ?? host.replace(/\.example$/, "");

/**
 * A host's slot on the ellipse. Busy worlds stagger alternate hosts inward
 * so neighbouring labels don't collide.
 */
function slot(i: number, n: number) {
  const a = (-90 + (i * 360) / n) * (Math.PI / 180);
  const k = n > 12 && i % 2 === 1 ? 0.8 : 1;
  return { x: r2(CX + RX * k * Math.cos(a)), y: r2(CY + RY * k * Math.sin(a)), a, k };
}

/**
 * The attack surface as a constellation around the root domain. Every host in
 * the world has a slot from the start, shown as fog until a command reveals
 * it, so the learner can see how much is still hidden.
 */
export function AttackMap({
  world,
  run,
  selected,
  onSelect,
  pendingCalls,
  breached,
  reducedMotion,
  today,
}: AttackMapProps) {
  // Lay out every host the world will ever have, so nodes keep their places as
  // days pass; draw only those that exist today, or that the player found.
  const n = world.hosts.length;
  const present = new Set((today ?? world).hosts.map((h) => h.name));
  const hosts = world.hosts.map((h, i) => ({ h, i })).filter(({ h }) => present.has(h.name) || run.revealed.includes(h.name));
  const hidden = hosts.filter(({ h }) => !run.revealed.includes(h.name)).length;

  return (
    <div className="relative h-full w-full overflow-hidden rounded-lg border border-slate-700 bg-[radial-gradient(ellipse_at_center,#0f2a3a_0%,#0b1121_55%,#060912_100%)]">
      <div className="pointer-events-none absolute left-3 top-2 z-10 text-xs font-medium text-slate-400">
        Attack surface ·{" "}
        <span className="text-cyan-300">{run.revealed.length}</span> found ·{" "}
        <span className="text-slate-500">{hidden} in the dark</span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-full w-full"
        role="group"
        aria-label="Attack surface map"
      >
        <defs>
          <radialGradient id="fog" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#94a3b8" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#94a3b8" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Edges first, so nodes draw over them. */}
        {hosts.map(({ h, i }) => {
          if (!run.revealed.includes(h.name)) return null;
          const { x, y, a, k } = slot(i, n);
          const resolvedCname = run.resolved.includes(h.name) && h.dns.cname;
          const vx = r2(CX + RX * (k + 0.3) * Math.cos(a));
          const vy = r2(CY + RY * (k + 0.36) * Math.sin(a));
          return (
            <g key={`edge-${h.name}`}>
              <line
                x1={CX}
                y1={CY}
                x2={x}
                y2={y}
                stroke="#22d3ee"
                strokeOpacity={0.25}
                strokeWidth={1}
              />
              {resolvedCname && (
                <g>
                  <line
                    x1={x}
                    y1={y}
                    x2={vx}
                    y2={vy}
                    stroke="#a78bfa"
                    strokeDasharray="4 3"
                    strokeWidth={1.2}
                  />
                  <text
                    x={vx}
                    y={vy + (vy > CY ? 12 : -6)}
                    textAnchor="middle"
                    className="fill-violet-300"
                    fontSize={10}
                  >
                    {h.vendor ?? h.dns.cname}
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {/* Root */}
        <g aria-hidden>
          <circle
            cx={CX}
            cy={CY}
            r={40}
            fill="#0e7490"
            fillOpacity={0.35}
            stroke="#22d3ee"
            strokeWidth={2}
          />
          <text
            x={CX}
            y={CY + 4}
            textAnchor="middle"
            fontSize={Math.min(11, r2(68 / (world.rootDomain.split(".")[0].length * 0.6)))}
            className="fill-cyan-100 font-semibold"
          >
            {world.rootDomain.split(".")[0]}
          </text>
        </g>

        {hosts.map(({ h, i }) => {
          const { x, y, a } = slot(i, n);
          // Labels go above or below a node, except at the sides of a busy
          // map, where the neighbours sit above and below: there they go beside it.
          const side = n > 12 && Math.abs(Math.cos(a)) > 0.75 ? (Math.cos(a) > 0 ? 1 : -1) : 0;
          const labelX = side ? x + side * 24 : x;
          const labelY = side ? y + 4 : y + (y > CY ? 34 : -26);
          const tagY = side ? y + 15 : y + (y > CY ? 46 : -38);
          const anchor = side > 0 ? "start" : side < 0 ? "end" : "middle";
          const revealed = run.revealed.includes(h.name);
          if (!revealed) {
            return (
              // Mouse and touch only: the panel says the same thing in text.
              <g key={h.name} aria-hidden className="cursor-help" onClick={() => onSelect(null)}>
                <circle cx={x} cy={y} r={26} fill="url(#fog)" />
                <circle
                  cx={x}
                  cy={y}
                  r={9}
                  fill="none"
                  stroke="#475569"
                  strokeDasharray="2 3"
                />
                <text
                  x={x}
                  y={y + 4}
                  textAnchor="middle"
                  fontSize={10}
                  className="fill-slate-600"
                >
                  ?
                </text>
              </g>
            );
          }
          const shadow = isShadow(world, h.name);
          const probed = run.probed.includes(h.name) && h.http;
          const scanned = run.scanned.includes(h.name);
          const call = run.calls[h.name];
          const pending = pendingCalls.includes(h.name);
          const isBreached = breached === h.name;
          const isSelected = selected === h.name;
          const dead = run.resolved.includes(h.name) && h.dns.nxdomain;
          const stroke = isBreached
            ? "#ef4444"
            : shadow
              ? "#c084fc"
              : "#22d3ee";
          const label = [
            h.name,
            shadow ? "shadow asset" : "on the register",
            probed ? `HTTP ${h.http!.status} ${h.http!.title}` : null,
            dead ? "does not resolve" : null,
            scanned ? `${h.ports?.length ?? 0} open ports` : null,
            call
              ? `you called it: ${call.verdict}`
              : pending
                ? "ready for your call"
                : null,
          ]
            .filter(Boolean)
            .join(", ");
          return (
            <React.Fragment key={h.name}>
              {pending && !call && (
                <circle
                  cx={x}
                  cy={y}
                  r={24}
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth={2}
                  pointerEvents="none"
                  aria-hidden
                  className={cn(!reducedMotion && "game-pulse")}
                  style={{ transformOrigin: `${x}px ${y}px` }}
                />
              )}
              <g
                role="button"
                tabIndex={0}
                aria-label={label}
                aria-pressed={isSelected}
                onClick={() => onSelect(h.name)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelect(h.name);
                  }
                }}
                className={cn(
                  "cursor-pointer outline-none [&:focus-visible>circle.ring]:stroke-white",
                  !reducedMotion && "game-pop",
                )}
                style={{ transformOrigin: `${x}px ${y}px` }}
              >
                <circle
                  className="ring"
                  cx={x}
                  cy={y}
                  r={isSelected ? 20 : 17}
                  fill={isBreached ? "#7f1d1d" : dead ? "#1e293b" : "#0f172a"}
                  stroke={isSelected ? "#ffffff" : stroke}
                  strokeWidth={isSelected ? 3 : 2}
                  strokeDasharray={h.vendor ? "5 3" : undefined}
                />
                <text
                  x={x}
                  y={y + 4}
                  textAnchor="middle"
                  fontSize={12}
                  aria-hidden
                >
                  {isBreached
                    ? "💥"
                    : call
                      ? call.verdict === "finding"
                        ? "🚩"
                        : "✅"
                      : pending
                        ? "❗"
                        : dead
                          ? "💀"
                          : scanned
                            ? "🔍"
                            : probed
                              ? "🌐"
                              : "•"}
                </text>
                <text
                  x={labelX}
                  y={labelY}
                  textAnchor={anchor}
                  fontSize={11}
                  className={shadow ? "fill-purple-200" : "fill-slate-200"}
                  aria-hidden
                >
                  {short(h.name, world.rootDomain)}
                </text>
                {shadow && (
                  <text
                    x={labelX}
                    y={tagY}
                    textAnchor={anchor}
                    fontSize={8}
                    className="fill-purple-400 font-semibold tracking-wider"
                    aria-hidden
                  >
                    SHADOW
                  </text>
                )}
                {probed && (
                  <g aria-hidden>
                    <rect
                      x={x + 12}
                      y={y - 24}
                      width={28}
                      height={13}
                      rx={6}
                      fill={statusColour(h.http!.status)}
                    />
                    <text
                      x={x + 26}
                      y={y - 14.5}
                      textAnchor="middle"
                      fontSize={9}
                      className="fill-slate-950 font-bold"
                    >
                      {h.http!.status}
                    </text>
                  </g>
                )}
              </g>
            </React.Fragment>
          );
        })}
      </svg>
    </div>
  );
}
