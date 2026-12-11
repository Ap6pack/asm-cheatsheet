import { ImageResponse } from "next/og";
import type { ContainmentTier } from "@/lib/labs/break-the-chain";

/**
 * Open Graph preview images for labs and shared results, rendered at build
 * time (the site is a static export). They follow the site-wide card in
 * app/opengraph-image.tsx: near-black background and a red accent rule.
 */

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_CONTENT_TYPE = "image/png";

const BG = "#0a0d12";
const CARD = "#111827";
const BORDER = "#1e293b";
const FG = "#e2e8f0";
const MUTED = "#94a3b8";
const ACCENT = "#ef4444";

const TIER_COLOR: Record<ContainmentTier, string> = {
  "A+": "#4ade80",
  A: "#4ade80",
  B: "#fbbf24",
  C: "#fb923c",
  F: "#f87171",
};

function Frame({
  kicker,
  footer,
  children,
}: {
  kicker: string;
  footer: string;
  children: React.ReactNode;
}) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: BG,
        color: FG,
        padding: "56px 64px",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div
          style={{
            display: "flex",
            width: 160,
            height: 8,
            background: ACCENT,
            borderRadius: 4,
            marginBottom: 24,
          }}
        />
        <div
          style={{
            display: "flex",
            fontSize: 24,
            letterSpacing: 3,
            color: ACCENT,
            textTransform: "uppercase",
          }}
        >
          {kicker}
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, justifyContent: "center" }}>
        {children}
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: 26,
          color: MUTED,
          borderTop: `1px solid ${BORDER}`,
          paddingTop: 24,
        }}
      >
        <span style={{ color: FG }}>ASM Cheatsheet</span>
        <span>{footer}</span>
      </div>
    </div>
  );
}

/** Shorter titles get bigger type, so long ones still fit on two lines. */
function titleSize(title: string): number {
  if (title.length <= 32) return 72;
  if (title.length <= 52) return 60;
  return 50;
}

export function labCard(lab: {
  title: string;
  subtitle: string;
  category: string;
  difficulty: string;
  estimatedMinutes: number;
  fictional: boolean;
}): ImageResponse {
  const kicker = [
    lab.fictional ? "Fictional scenario" : "Real incident",
    lab.difficulty,
    `${lab.estimatedMinutes} min`,
  ].join(" · ");
  return new ImageResponse(
    (
      <Frame kicker={kicker} footer={lab.category}>
        <div
          style={{
            display: "flex",
            fontSize: titleSize(lab.title),
            lineHeight: 1.1,
            fontWeight: 700,
          }}
        >
          {lab.title}
        </div>
        <div style={{ display: "flex", fontSize: 32, color: MUTED, marginTop: 28 }}>
          {lab.subtitle}
        </div>
      </Frame>
    ),
    OG_SIZE
  );
}

export function resultCard({
  labTitle,
  tier,
  headline,
}: {
  labTitle: string;
  tier: ContainmentTier;
  headline: string;
}): ImageResponse {
  const color = TIER_COLOR[tier];
  return new ImageResponse(
    (
      <Frame kicker="Break the Chain · shared result" footer="Can you break the chain?">
        <div style={{ display: "flex", alignItems: "center" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 220,
              height: 220,
              flexShrink: 0,
              borderRadius: 28,
              border: `8px solid ${color}`,
              background: CARD,
              color,
              fontSize: tier.length > 1 ? 112 : 136,
              fontWeight: 700,
            }}
          >
            {tier}
          </div>
          <div style={{ display: "flex", flexDirection: "column", marginLeft: 56, width: 796 }}>
            <div style={{ display: "flex", fontSize: 52, fontWeight: 700, color }}>
              {headline}
            </div>
            <div
              style={{
                display: "flex",
                fontSize: labTitle.length > 44 ? 36 : 42,
                lineHeight: 1.2,
                marginTop: 20,
                color: FG,
              }}
            >
              {labTitle}
            </div>
          </div>
        </div>
      </Frame>
    ),
    OG_SIZE
  );
}
