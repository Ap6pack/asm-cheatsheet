"use client";

import { useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ProgressCatalog } from "@/lib/stores/steps";

export function ProgressBackup({ catalog }: { catalog: ProgressCatalog }) {
  const picker = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function download() {
    setBusy(true);
    try {
      const { exportProgress } = await import("@/lib/stores/backup");
      const blob = new Blob([JSON.stringify(exportProgress())], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `asm-progress-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus("Backup download started.");
    } catch {
      setStatus("Could not create a backup. Check browser storage and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function restore(file: File) {
    if (file.size > 1024 * 1024) {
      setStatus("Choose a backup smaller than 1 MB.");
      return;
    }
    setBusy(true);
    try {
      const { importProgress } = await import("@/lib/stores/backup");
      importProgress(await file.text(), catalog);
      setStatus("Backup merged with your saved progress.");
    } catch {
      setStatus("Could not import. Check the backup file and available browser storage.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="backup" className="scroll-mt-20 rounded-lg border border-[var(--border)] p-5">
      <h2 className="text-lg font-semibold">Back up your progress</h2>
      <p className="mt-1 max-w-2xl text-sm text-[var(--muted-foreground)]">
        Save your learning progress, Shadow Hunt records and bookmarks as a JSON file.
        Importing merges them with this browser’s data and keeps your best scores.
        The file stays on your device.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Button onClick={download} disabled={busy}>
          <Download className="mr-2 size-4" aria-hidden /> Export progress
        </Button>
        <Button variant="outline" onClick={() => picker.current?.click()} disabled={busy}>
          <Upload className="mr-2 size-4" aria-hidden /> Import progress
        </Button>
        <input ref={picker} hidden type="file" accept=".json,application/json"
          aria-label="Progress backup file"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void restore(file);
          }}
        />
      </div>
      <p role="status" className="text-sm empty:hidden mt-3">{status}</p>
    </section>
  );
}
