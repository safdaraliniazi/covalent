"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, CircleDot } from "lucide-react";
import { useCanvasStore } from "@/stores/canvasStore";

export function SaveStatus() {
  const isDirty = useCanvasStore((s) => s.isDirty);
  const isSaving = useCanvasStore((s) => s.isSaving);
  const lastSavedAt = useCanvasStore((s) => s.lastSavedAt);
  const [, force] = useState(0);

  // Re-render every 30s so "saved 1m ago" updates
  useEffect(() => {
    const id = setInterval(() => force((v) => v + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  if (isSaving) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <Loader2 size={12} className="animate-spin" />
        Saving…
      </span>
    );
  }
  if (isDirty) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-amber-600">
        <CircleDot size={12} />
        Unsaved
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <Check size={12} className="text-emerald-500" />
      Saved{lastSavedAt ? ` ${formatAgo(lastSavedAt)}` : ""}
    </span>
  );
}

function formatAgo(ts: number) {
  const sec = Math.floor((Date.now() - ts) / 1000);
  if (sec < 5) return "just now";
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  return `${hr}h ago`;
}
