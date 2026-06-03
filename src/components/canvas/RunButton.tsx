"use client";

import { useState } from "react";
import { Loader2, Play, Square } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCanvasStore } from "@/stores/canvasStore";
import { runWorkflow } from "./runWorkflow";

export function RunButton() {
  const workflowId = useCanvasStore((s) => s.workflowId);
  const runStatus = useCanvasStore((s) => s.runStatus);
  const nodeCount = useCanvasStore((s) => s.nodes.length);
  const isSaving = useCanvasStore((s) => s.isSaving);
  const cancelRun = useCanvasStore((s) => s.cancelRun);
  const canCancel = useCanvasStore((s) => s.runCanceller !== null);
  const [pending, setPending] = useState(false);

  const busy = pending || runStatus === "running";
  const startDisabled = busy || isSaving || nodeCount === 0 || !workflowId;
  const disabledReason =
    nodeCount === 0
      ? "Add at least one node to run this workflow"
      : isSaving
        ? "Saving…"
        : undefined;

  const handleStart = async () => {
    if (!workflowId) return;
    setPending(true);
    try {
      await runWorkflow(workflowId);
    } catch (err) {
      console.error("run failed", err);
    } finally {
      setPending(false);
    }
  };

  if (busy && canCancel) {
    return (
      <button
        onClick={cancelRun}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
          "border border-border bg-background text-rose-600 hover:bg-rose-500/10"
        )}
      >
        <Square size={11} className="fill-current" />
        Stop
      </button>
    );
  }

  return (
    <button
      onClick={handleStart}
      disabled={startDisabled}
      title={disabledReason}
      aria-disabled={startDisabled}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
        "bg-foreground text-background hover:opacity-90",
        "disabled:cursor-not-allowed disabled:opacity-50"
      )}
    >
      {busy ? (
        <>
          <Loader2 size={12} className="animate-spin" />
          Running…
        </>
      ) : (
        <>
          <Play size={12} className="fill-current" />
          Run
        </>
      )}
    </button>
  );
}
