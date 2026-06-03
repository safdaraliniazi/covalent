"use client";

import { useRef, useState, useTransition } from "react";
import { Upload } from "lucide-react";
import { importWorkflow } from "@/app/actions/workflows";

const MAX_BYTES = 1024 * 1024; // Mirror Next's default server-action limit (1MB)

export function ImportWorkflowButton() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const onPick = () => {
    setError(null);
    inputRef.current?.click();
  };

  const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset so picking the same file again still triggers onChange.
    e.target.value = "";
    if (!file) return;

    if (file.size > MAX_BYTES) {
      setError(
        `File is too large (${Math.round(file.size / 1024)}KB) — limit is 1MB`
      );
      return;
    }

    startTransition(async () => {
      try {
        const text = await file.text();
        // On success importWorkflow redirects to the new editor and this
        // promise never resolves; on failure it throws and we surface the
        // message inline.
        await importWorkflow(text);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Import failed");
      }
    });
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={onPick}
        disabled={isPending}
        className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium transition-colors hover:bg-muted disabled:opacity-50"
      >
        <Upload size={16} /> {isPending ? "Importing…" : "Import"}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={onChange}
      />
      {error && (
        <p role="alert" className="text-[11px] text-rose-600">
          {error}
        </p>
      )}
    </div>
  );
}
