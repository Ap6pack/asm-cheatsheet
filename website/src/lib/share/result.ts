import type { IncidentReplayLab, Lab } from "@/lib/content/types";
import {
  computeContainment,
  type ContainmentTier,
} from "@/lib/labs/break-the-chain";
import { SITE_URL } from "@/lib/site";

/**
 * Sharing a Break the Chain result.
 *
 * The site is a static export, so a shared result cannot be rendered on
 * demand. Instead every grade a lab can actually produce gets its own static
 * page, /labs/<slug>/result/<grade>, with its own preview image. A share links
 * there; the page shows the grade and sends the visitor into the lab.
 */

const TIER_TO_SLUG: Record<ContainmentTier, string> = {
  "A+": "a-plus",
  A: "a",
  B: "b",
  C: "c",
  F: "f",
};

export const TIER_ORDER: ContainmentTier[] = ["A+", "A", "B", "C", "F"];

export function tierToSlug(tier: ContainmentTier): string {
  return TIER_TO_SLUG[tier];
}

export function slugToTier(slug: string): ContainmentTier | null {
  const match = TIER_ORDER.find((t) => TIER_TO_SLUG[t] === slug);
  return match ?? null;
}

export function isWin(tier: ContainmentTier): boolean {
  return tier === "A+" || tier === "A";
}

export interface ShareableResult {
  tier: ContainmentTier;
  headline: string;
  detail: string;
}

/** Labs with a Break the Chain challenge. */
export function hasChallenge(lab: Lab): lab is IncidentReplayLab {
  return lab.kind !== "triage" && (lab.controls?.length ?? 0) > 0;
}

/**
 * Every grade this lab can produce, with the headline and detail the result
 * card shows for it. Found by trying every set of controls within the
 * defender's budget, so no page exists for a grade nobody can get.
 */
export function achievableResults(lab: IncidentReplayLab): ShareableResult[] {
  const ids = (lab.controls ?? []).map((c) => c.id);
  const budget = Math.min(lab.defenderBudget ?? ids.length, ids.length);
  const found = new Map<ContainmentTier, ShareableResult>();

  const visit = (start: number, chosen: string[]) => {
    if (chosen.length > 0) {
      const r = computeContainment(lab, chosen);
      if (!found.has(r.tier)) {
        found.set(r.tier, { tier: r.tier, headline: r.headline, detail: r.detail });
      }
    }
    if (chosen.length === budget) return;
    for (let i = start; i < ids.length; i++) visit(i + 1, [...chosen, ids[i]]);
  };
  visit(0, []);

  return TIER_ORDER.filter((t) => found.has(t)).map((t) => found.get(t)!);
}

/** How share text names the incident. */
export function incidentName(lab: Lab): string {
  return lab.shareName ?? `"${lab.title}"`;
}

export function resultPath(labSlug: string, tier: ContainmentTier): string {
  return `/labs/${labSlug}/result/${tierToSlug(tier)}`;
}

export type ShareMethod = "native" | "copy" | "x" | "linkedin" | "bluesky";

/**
 * The link to share. utm_source records which button was used, so analytics
 * can show where visitors from shared results come from.
 */
export function resultShareUrl(
  labSlug: string,
  tier: ContainmentTier,
  method: ShareMethod
): string {
  const params = new URLSearchParams({
    utm_source: method,
    utm_medium: "share",
    utm_campaign: "break-the-chain",
  });
  return `${SITE_URL}${resultPath(labSlug, tier)}?${params}`;
}

export function shareText(lab: Lab, tier: ContainmentTier): string {
  const name = incidentName(lab);
  return isWin(tier)
    ? `I contained ${name} at grade ${tier} in Break the Chain. Can you?`
    : `${capitalize(name)} got past my defences (grade ${tier}) in Break the Chain. Can you stop it?`;
}

/** Links for the share buttons that open another site. */
export function shareIntentUrl(
  method: "x" | "linkedin" | "bluesky",
  lab: Lab,
  tier: ContainmentTier
): string {
  const url = resultShareUrl(lab.slug, tier, method);
  const text = shareText(lab, tier);
  switch (method) {
    case "x":
      return `https://x.com/intent/post?${new URLSearchParams({ text, url })}`;
    case "linkedin":
      // LinkedIn takes only the URL; the post text comes from the preview.
      return `https://www.linkedin.com/sharing/share-offsite/?${new URLSearchParams({ url })}`;
    case "bluesky":
      return `https://bsky.app/intent/compose?${new URLSearchParams({
        text: `${text} ${url}`,
      })}`;
  }
}

export function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
