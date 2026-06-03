"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Copy, ClipboardPaste, MousePointer2, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCanvasStore } from "@/stores/canvasStore";

export type ContextMenuState =
  | { kind: "node"; x: number; y: number; nodeId: string }
  | { kind: "pane"; x: number; y: number; flowX: number; flowY: number };

type Props = {
  state: ContextMenuState;
  onClose: () => void;
};

export function ContextMenu({ state, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const setSelected = useCanvasStore((s) => s.setSelected);
  const duplicateSelection = useCanvasStore((s) => s.duplicateSelection);
  const copySelection = useCanvasStore((s) => s.copySelection);
  const paste = useCanvasStore((s) => s.paste);
  const selectAll = useCanvasStore((s) => s.selectAll);
  const addHttpNode = useCanvasStore((s) => s.addHttpNode);
  const deleteSelection = useCanvasStore((s) => s.deleteSelection);
  const clipboard = useCanvasStore((s) => s.clipboard);
  const nodeCount = useCanvasStore((s) => s.nodes.length);

  // Dismiss on outside click, Esc, or scroll — same dismissal mode as a
  // native OS context menu.
  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onClose, true);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onClose, true);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  const fire = (fn: () => void) => () => {
    fn();
    onClose();
  };

  return (
    <div
      ref={ref}
      role="menu"
      style={{ left: state.x, top: state.y }}
      className="fixed z-50 min-w-[180px] overflow-hidden rounded-md border border-border bg-background py-1 text-sm shadow-lg"
    >
      {state.kind === "node" ? (
        <>
          <Item
            icon={<Copy size={12} />}
            label="Duplicate"
            shortcut="Ctrl+D"
            onClick={fire(() => {
              // Right-click on a node should treat that node as the target
              // regardless of what the canvas had previously selected.
              setSelected(state.nodeId);
              duplicateSelection();
            })}
          />
          <Item
            icon={<Copy size={12} />}
            label="Copy"
            shortcut="Ctrl+C"
            onClick={fire(() => {
              setSelected(state.nodeId);
              copySelection();
            })}
          />
          <Divider />
          <Item
            icon={<Trash2 size={12} />}
            label="Delete"
            shortcut="Del"
            danger
            onClick={fire(() => {
              setSelected(state.nodeId);
              deleteSelection();
            })}
          />
        </>
      ) : (
        <>
          <Item
            icon={<Plus size={12} />}
            label="Add HTTP node here"
            onClick={fire(() =>
              addHttpNode({ x: state.flowX, y: state.flowY })
            )}
          />
          <Item
            icon={<ClipboardPaste size={12} />}
            label="Paste"
            shortcut="Ctrl+V"
            disabled={!clipboard || clipboard.nodes.length === 0}
            onClick={fire(paste)}
          />
          <Divider />
          <Item
            icon={<MousePointer2 size={12} />}
            label="Select all"
            shortcut="Ctrl+A"
            disabled={nodeCount === 0}
            onClick={fire(selectAll)}
          />
        </>
      )}
    </div>
  );
}

function Item({
  icon,
  label,
  shortcut,
  onClick,
  disabled,
  danger,
}: {
  icon: ReactNode;
  label: string;
  shortcut?: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs transition-colors",
        "hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent",
        danger && "text-rose-600 hover:bg-rose-500/10"
      )}
    >
      <span className="text-muted-foreground">{icon}</span>
      <span className="flex-1">{label}</span>
      {shortcut && (
        <span className="font-mono text-[10px] text-muted-foreground">
          {shortcut}
        </span>
      )}
    </button>
  );
}

function Divider() {
  return <div className="my-1 h-px bg-border" />;
}
