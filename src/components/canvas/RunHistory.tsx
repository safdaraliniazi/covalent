"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { History, Loader2, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCanvasStore } from "@/stores/canvasStore";
import {
  fetchRunHistory,
  loadHistoricalRun,
  type RunSummary,
} from "./loadRunHistory";

export function RunHistory() {
  const workflowId = useCanvasStore((s) => s.workflowId);
  const currentRunId = useCanvasStore((s) => s.currentRunId);
  const runStatus = useCanvasStore((s) => s.runStatus);

  const [open, setOpen] = useState(false);
  const [runs, setRuns] = useState<RunSummary[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingRunId, setLoadingRunId] = useState<string | null>(null);

  const wrapperRef = useRef<HTMLDivElement>(null);

  const reload = useCallback(async () => {
    if (!workflowId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchRunHistory(workflowId);
      setRuns(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [workflowId]);

  // Open dropdown ⇒ refetch. Also refresh when the live run finishes so the
  // most recent entry shows up without the user reopening the panel.
  useEffect(() => {
    if (open) void reload();
  }, [open, reload]);

  useEffect(() => {
    if (runStatus === "success" || runStatus === "failed" || runStatus === "cancelled") {
      if (open) void reload();
    }
    // Only re-run on terminal transitions of the live run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runStatus]);

  // Click-outside closes the popover.
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (!wrapperRef.current) return;
      if (!wrapperRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", onClick);
    return () => window.removeEventListener("mousedown", onClick);
  }, [open]);

  const handleSelect = async (runId: string) => {
    setLoadingRunId(runId);
    try {
      await loadHistoricalRun(runId);
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoadingRunId(null);
    }
  };

  if (!workflowId) return null;

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        aria-label="Run history"
        title="Run history"
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-muted-foreground transition-colors",
          "hover:bg-muted hover:text-foreground",
          open && "bg-muted text-foreground"
        )}
      >
        <History size={14} />
        History
      </button>

      {open && (
        <div className="absolute right-0 top-full z-20 mt-1 w-80 overflow-hidden rounded-md border border-border bg-background shadow-lg">
          <header className="flex items-center justify-between border-b border-border px-3 py-2">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Recent runs
            </span>
            <button
              type="button"
              aria-label="Refresh"
              title="Refresh"
              onClick={reload}
              disabled={loading}
              className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
            >
              {loading ? (
                <Loader2 size={12} className="animate-spin" />
              ) : (
                <RefreshCw size={12} />
              )}
            </button>
          </header>

          <div className="max-h-80 overflow-y-auto">
            {error ? (
              <p className="px-3 py-4 text-xs text-rose-600">{error}</p>
            ) : runs === null ? (
              <p className="px-3 py-4 text-xs text-muted-foreground">Loading…</p>
            ) : runs.length === 0 ? (
              <p className="px-3 py-4 text-xs text-muted-foreground">
                No runs yet.
              </p>
            ) : (
              <ul>
                {runs.map((run) => (
                  <li key={run.id}>
                    <button
                      type="button"
                      onClick={() => handleSelect(run.id)}
                      disabled={loadingRunId !== null}
                      className={cn(
                        "flex w-full items-center gap-2 border-b border-border px-3 py-2 text-left transition-colors",
                        "hover:bg-muted",
                        currentRunId === run.id && "bg-muted",
                        loadingRunId === run.id && "opacity-60"
                      )}
                    >
                      <StatusDot status={run.status} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium">
                          {formatStartedAt(run.startedAt)}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          {run.status}
                          {run.finishedAt && (
                            <>
                              {" · "}
                              {formatDuration(run.startedAt, run.finishedAt)}
                            </>
                          )}
                        </div>
                      </div>
                      {loadingRunId === run.id && (
                        <Loader2 size={12} className="animate-spin text-muted-foreground" />
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function StatusDot({ status }: { status: string }) {
  const cls =
    status === "success"
      ? "bg-emerald-500"
      : status === "failed"
        ? "bg-rose-500"
        : status === "cancelled"
          ? "bg-muted-foreground"
          : status === "running"
            ? "bg-amber-500 animate-pulse"
            : "bg-muted-foreground";
  return <span className={cn("h-2 w-2 shrink-0 rounded-full", cls)} />;
}

function formatStartedAt(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const time = d.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  if (sameDay) return `Today ${time}`;
  const date = d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
  return `${date} ${time}`;
}

function formatDuration(startedIso: string, finishedIso: string) {
  const ms =
    new Date(finishedIso).getTime() - new Date(startedIso).getTime();
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}
