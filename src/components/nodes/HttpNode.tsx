"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { CheckCircle2, CircleDashed, Globe, Loader2, MinusCircle, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { MethodBadge } from "@/components/ui/MethodBadge";
import { useCanvasStore, type StepStatus } from "@/stores/canvasStore";
import type { HttpCanvasNode } from "@/components/canvas/types";

function HttpNodeInner({ id, data, selected }: NodeProps<HttpCanvasNode>) {
  const status = useCanvasStore((s) => s.stepStatuses[id]);
  const httpStatus = useCanvasStore((s) => s.stepHttpStatus[id]);
  const duration = useCanvasStore((s) => s.stepDurations[id]);

  return (
    <div
      className={cn(
        "group relative w-[240px] rounded-xl border bg-background shadow-sm transition-all",
        "border-border hover:border-foreground/30",
        selected && "border-accent ring-2 ring-accent/30",
        statusRing(status)
      )}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!h-3 !w-3 !border-2 !border-background !bg-muted-foreground"
      />

      <div className="flex items-center gap-2 px-3 py-2 border-b border-border">
        <Globe size={14} className="text-muted-foreground" />
        <span className="truncate text-xs font-medium">{data.label}</span>
        <StatusIcon status={status} />
      </div>

      <div className="flex items-center gap-2 px-3 py-2">
        <MethodBadge method={data.method} />
        <span
          className="flex-1 truncate text-xs font-mono text-muted-foreground"
          title={data.url}
        >
          {data.url || "—"}
        </span>
      </div>

      {(httpStatus !== undefined || duration !== undefined) && (
        <div className="flex items-center gap-2 border-t border-border bg-muted/40 px-3 py-1.5">
          {httpStatus !== undefined && (
            <span className={cn("text-[10px] font-mono", httpColor(httpStatus))}>
              {httpStatus}
            </span>
          )}
          {duration !== undefined && (
            <span className="ml-auto text-[10px] text-muted-foreground">
              {formatDuration(duration)}
            </span>
          )}
        </div>
      )}

      <Handle
        type="source"
        position={Position.Right}
        className="!h-3 !w-3 !border-2 !border-background !bg-accent"
      />
    </div>
  );
}

export const HttpNode = memo(HttpNodeInner);

function StatusIcon({ status }: { status: StepStatus | undefined }) {
  if (!status) return null;
  if (status === "pending")
    return (
      <CircleDashed
        size={12}
        className="ml-auto text-muted-foreground/60"
        strokeWidth={2}
      />
    );
  if (status === "running")
    return (
      <Loader2 size={12} className="ml-auto animate-spin text-amber-500" />
    );
  if (status === "success")
    return <CheckCircle2 size={12} className="ml-auto text-emerald-500" />;
  if (status === "failed")
    return <XCircle size={12} className="ml-auto text-rose-500" />;
  if (status === "skipped")
    return (
      <MinusCircle size={12} className="ml-auto text-muted-foreground/60" />
    );
  return null;
}

function statusRing(status: StepStatus | undefined) {
  switch (status) {
    case "running":
      return "ring-2 ring-amber-400/50 border-amber-400/60";
    case "success":
      return "ring-1 ring-emerald-400/40 border-emerald-400/50";
    case "failed":
      return "ring-1 ring-rose-400/50 border-rose-400/60";
    case "skipped":
      return "opacity-60";
    default:
      return "";
  }
}

function httpColor(status: number) {
  if (status >= 200 && status < 300) return "text-emerald-600";
  if (status >= 300 && status < 400) return "text-sky-600";
  if (status >= 400 && status < 500) return "text-amber-600";
  return "text-rose-600";
}

function formatDuration(ms: number) {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}
