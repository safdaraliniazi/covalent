"use client";

import { AlertCircle, X } from "lucide-react";
import { useCanvasStore } from "@/stores/canvasStore";

// Surfaces run-start failures (cycle, empty workflow, concurrent run, etc.)
// that previously bubbled out of runWorkflow only as a console.error and the
// generic "run failed" label on the RunButton.
export function RunErrorBanner() {
  const runError = useCanvasStore((s) => s.runError);
  const setRunError = useCanvasStore((s) => s.setRunError);

  if (!runError) return null;

  return (
    <div
      role="alert"
      className="flex items-start gap-2 border-b border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-700"
    >
      <AlertCircle size={14} className="mt-0.5 shrink-0" />
      <span className="flex-1 font-mono">{runError}</span>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => setRunError(null)}
        className="rounded p-0.5 text-rose-700/70 hover:bg-rose-500/15 hover:text-rose-700"
      >
        <X size={12} />
      </button>
    </div>
  );
}
