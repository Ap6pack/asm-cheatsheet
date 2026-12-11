import { describe, it, expect } from "vitest";
import { extractLabs } from "@/lib/content/extractors";
import type { IncidentReplayLab, Lab } from "@/lib/content/types";
import {
  achievableResults,
  hasChallenge,
  incidentName,
  resultPath,
  resultShareUrl,
  shareIntentUrl,
  shareText,
  slugToTier,
  tierToSlug,
  TIER_ORDER,
} from "@/lib/share/result";

const labs = extractLabs();
const zeabur = labs.find(
  (l) => l.slug === "zeabur-shared-cluster-2026-08"
) as IncidentReplayLab;

describe("grade slugs", () => {
  it("round-trip every grade through its URL slug", () => {
    for (const tier of TIER_ORDER) {
      expect(slugToTier(tierToSlug(tier))).toBe(tier);
    }
    expect(tierToSlug("A+")).toBe("a-plus");
  });

  it("reject slugs that are not grades", () => {
    expect(slugToTier("a+")).toBeNull();
    expect(slugToTier("z")).toBeNull();
  });
});

describe("achievableResults", () => {
  it("lists only the grades the lab's controls can produce, best first", () => {
    // Zeabur: stopping the app gives A+, isolating tenant traffic or scoping the
    // keys gives A, removing the root key gives B, cutting the job's path to
    // production stops short of the data (C), and alerts alone don't cut it (F).
    expect(achievableResults(zeabur).map((r) => r.tier)).toEqual(["A+", "A", "B", "C", "F"]);
  });

  it("carries the headline the result card shows", () => {
    const aPlus = achievableResults(zeabur).find((r) => r.tier === "A+");
    expect(aPlus?.headline).toBe("Contained at the source");
  });

  it("gives every lab with a challenge at least one result page", () => {
    const withChallenge = labs.filter(hasChallenge);
    expect(withChallenge.length).toBeGreaterThan(0);
    for (const lab of withChallenge) {
      expect(achievableResults(lab).length).toBeGreaterThan(0);
    }
  });

  it("never counts triage labs as having a challenge", () => {
    for (const lab of labs.filter((l) => l.kind === "triage")) {
      expect(hasChallenge(lab)).toBe(false);
    }
  });
});

describe("share text and links", () => {
  it("uses the lab's share name, falling back to its title in quotes", () => {
    expect(incidentName(zeabur)).toBe("the August 2026 Zeabur breach");
    const unnamed = { ...zeabur, shareName: undefined } as Lab;
    expect(incidentName(unnamed)).toBe(`"${zeabur.title}"`);
  });

  it("words wins and losses differently", () => {
    expect(shareText(zeabur, "A+")).toBe(
      "I contained the August 2026 Zeabur breach at grade A+ in Break the Chain. Can you?"
    );
    expect(shareText(zeabur, "F")).toBe(
      "The August 2026 Zeabur breach got past my defences (grade F) in Break the Chain. Can you stop it?"
    );
  });

  it("links to the static result page, tagged with the share method", () => {
    expect(resultPath(zeabur.slug, "A+")).toBe(
      "/labs/zeabur-shared-cluster-2026-08/result/a-plus"
    );
    const url = new URL(resultShareUrl(zeabur.slug, "A+", "copy"));
    expect(url.pathname).toBe("/labs/zeabur-shared-cluster-2026-08/result/a-plus");
    expect(url.searchParams.get("utm_source")).toBe("copy");
    expect(url.searchParams.get("utm_campaign")).toBe("break-the-chain");
  });

  it("builds intent links that carry the text and the result URL", () => {
    const x = new URL(shareIntentUrl("x", zeabur, "C"));
    expect(x.hostname).toBe("x.com");
    expect(x.searchParams.get("text")).toBe(shareText(zeabur, "C"));
    expect(x.searchParams.get("url")).toContain("/result/c?utm_source=x");

    const linkedin = new URL(shareIntentUrl("linkedin", zeabur, "C"));
    expect(linkedin.searchParams.get("url")).toContain("utm_source=linkedin");

    const bluesky = new URL(shareIntentUrl("bluesky", zeabur, "C"));
    expect(bluesky.searchParams.get("text")).toContain("utm_source=bluesky");
  });
});
