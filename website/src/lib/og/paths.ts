import type { ContainmentTier } from "@/lib/labs/break-the-chain";
import { tierToSlug } from "@/lib/share/result";

/**
 * Where the preview images live. They are .png route handlers under app/og/
 * (see app/og/site.png/route.tsx for why), so pages name them explicitly in
 * their metadata rather than relying on the opengraph-image convention.
 */

export const SITE_IMAGE_PATH = "/og/site.png";

export function labImagePath(labSlug: string): string {
  return `/og/labs/${labSlug}.png`;
}

export function resultImagePath(labSlug: string, tier: ContainmentTier): string {
  return `/og/results/${labSlug}/${tierToSlug(tier)}.png`;
}

/** An Open Graph image entry; every card is 1200x630 PNG. */
export function ogImage(url: string, alt: string) {
  return { url, width: 1200, height: 630, alt, type: "image/png" };
}
