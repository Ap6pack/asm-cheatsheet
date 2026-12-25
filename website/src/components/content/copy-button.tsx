"use client";

import * as React from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { Button } from "@/components/ui/button";
import { track } from "@/lib/utils/track";

interface CopyButtonProps {
  code: string;
  className?: string;
  /** Says what is copied, where a page has many copy buttons. */
  label?: string;
  /** Show the word "Copy" beside the icon */
  showText?: boolean;
}

export function CopyButton({ code, className, label = "Copy code", showText = false }: CopyButtonProps) {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = React.useCallback(async () => {
    // Plausible and Umami both record the page with the event, which says what
    // was copied.
    track("Code Copied");
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for older browsers
      const textArea = document.createElement("textarea");
      textArea.value = code;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand("copy");
      document.body.removeChild(textArea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }, [code]);

  return (
    <Button
      variant="ghost"
      size="icon"
      className={cn(showText ? "h-7 w-auto gap-1.5 px-2 text-xs" : "h-7 w-7", className)}
      onClick={handleCopy}
      aria-label={copied ? "Copied" : label}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-[var(--success)]" />
      ) : (
        <Copy className="h-3.5 w-3.5" />
      )}
      {showText && (copied ? "Copied" : "Copy")}
    </Button>
  );
}
