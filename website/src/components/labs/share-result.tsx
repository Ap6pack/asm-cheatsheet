"use client";

import * as React from "react";
import { Check, Copy, Share2 } from "lucide-react";
import type { IncidentReplayLab } from "@/lib/content/types";
import type { ContainmentTier } from "@/lib/labs/break-the-chain";
import {
  resultShareUrl,
  shareIntentUrl,
  shareText,
  type ShareMethod,
} from "@/lib/share/result";
import { track } from "@/lib/utils/track";

const NETWORKS = [
  { method: "x", label: "X" },
  { method: "linkedin", label: "LinkedIn" },
  { method: "bluesky", label: "Bluesky" },
] as const;

// Browser support for sharing never changes while the page is open.
const noopSubscribe = () => () => {};

const buttonClass =
  "flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--background-card)] px-3 py-1.5 text-sm transition-colors hover:border-[var(--primary)]";

/**
 * Share a Break the Chain result. Links point at the static result page for
 * this grade, whose preview image is the share card.
 */
export function ShareResult({
  lab,
  tier,
}: {
  lab: IncidentReplayLab;
  tier: ContainmentTier;
}) {
  const [copied, setCopied] = React.useState(false);
  // The Web Share API exists only in some browsers (mostly mobile). The server
  // snapshot is false, so the button never appears in server-rendered HTML.
  const canNativeShare = React.useSyncExternalStore(
    noopSubscribe,
    () => "share" in navigator,
    () => false
  );

  const text = shareText(lab, tier);
  const record = (method: ShareMethod) =>
    track("Result Shared", { lab: lab.slug, tier, method });

  const nativeShare = async () => {
    try {
      await navigator.share({
        title: lab.title,
        text,
        url: resultShareUrl(lab.slug, tier, "native"),
      });
      record("native");
    } catch {
      // Cancelled by the user, or refused by the browser: nothing to do.
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        `${text} ${resultShareUrl(lab.slug, tier, "copy")}`
      );
      record("copy");
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked (e.g. insecure context): leave the button as it was.
    }
  };

  return (
    <div className="mt-4 border-t border-[var(--border)] pt-4">
      <p className="text-sm font-medium">Share your result</p>
      <p className="mt-1 text-xs text-[var(--muted-foreground)]">{text}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {canNativeShare && (
          <button type="button" onClick={nativeShare} className={buttonClass}>
            <Share2 className="h-4 w-4" />
            Share…
          </button>
        )}
        <button type="button" onClick={copy} className={buttonClass}>
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied ? "Copied" : "Copy link"}
        </button>
        {NETWORKS.map(({ method, label }) => (
          <a
            key={method}
            href={shareIntentUrl(method, lab, tier)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => record(method)}
            className={buttonClass}
          >
            {label}
          </a>
        ))}
      </div>
    </div>
  );
}
