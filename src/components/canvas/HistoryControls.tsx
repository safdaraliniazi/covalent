"use client";

import { Redo2, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCanvasStore } from "@/stores/canvasStore";

// Visible affordance for the undo/redo shortcuts. Without these, the
// Ctrl/Cmd+Z bindings are invisible — and the disabled states tell the
// user when there's nothing left to undo/redo.
export function HistoryControls() {
  const undo = useCanvasStore((s) => s.undo);
  const redo = useCanvasStore((s) => s.redo);
  const canUndo = useCanvasStore((s) => s.past.length > 0);
  const canRedo = useCanvasStore((s) => s.future.length > 0);

  return (
    <div className="inline-flex items-center gap-0.5">
      <ToolbarButton
        label="Undo"
        shortcut="Ctrl+Z"
        disabled={!canUndo}
        onClick={undo}
      >
        <Undo2 size={14} />
      </ToolbarButton>
      <ToolbarButton
        label="Redo"
        shortcut="Ctrl+Shift+Z"
        disabled={!canRedo}
        onClick={redo}
      >
        <Redo2 size={14} />
      </ToolbarButton>
    </div>
  );
}

function ToolbarButton({
  label,
  shortcut,
  disabled,
  onClick,
  children,
}: {
  label: string;
  shortcut: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={`${label} (${shortcut})`}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors",
        "hover:bg-muted hover:text-foreground",
        "disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-muted-foreground"
      )}
    >
      {children}
    </button>
  );
}
