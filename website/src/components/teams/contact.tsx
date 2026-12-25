"use client";

import { Mail, MessageSquare } from "lucide-react";
import { track } from "@/lib/utils/track";

const EMAIL = process.env.NEXT_PUBLIC_TEAMS_EMAIL;
const DISCUSSIONS = "https://github.com/Ap6pack/asm-cheatsheet/discussions";
const button =
  "inline-flex items-center gap-2 rounded-md bg-[var(--primary)] px-5 py-2.5 text-sm font-semibold text-[var(--primary-foreground)] transition-opacity hover:opacity-90";

/** Email when an address is configured, otherwise the project's public discussions. */
export function TeamsContact() {
  if (EMAIL) {
    return (
      <div>
        <a
          href={`mailto:${EMAIL}?subject=${encodeURIComponent("ASM training for our team")}`}
          onClick={() => track("Teams Contact Clicked", { by: "email" })}
          className={button}
        >
          <Mail className="h-4 w-4" aria-hidden /> Email us
        </a>
        <p className="mt-2 text-xs text-[var(--muted-foreground)]">
          Or write to <span className="select-all font-mono">{EMAIL}</span>
        </p>
      </div>
    );
  }
  return (
    <div>
      <a
        href={DISCUSSIONS}
        target="_blank"
        rel="noreferrer"
        onClick={() => track("Teams Contact Clicked", { by: "github" })}
        className={button}
      >
        <MessageSquare className="h-4 w-4" aria-hidden /> Start a discussion on GitHub
      </a>
      <p className="mt-2 text-xs text-[var(--muted-foreground)]">
        You&apos;ll need a GitHub account. Discussions are public, so leave out anything private about your company.
      </p>
    </div>
  );
}
