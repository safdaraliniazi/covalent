"use client";

import { useEffect } from "react";
import { useCanvasStore } from "@/stores/canvasStore";

// Don't hijack shortcuts when the user is typing into the inspector,
// the workflow name input, or any other editable surface.
function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return target.closest('input, textarea, select, [contenteditable="true"]') !==
    null;
}

/**
 * Binds keyboard shortcuts to the canvas store:
 *   Ctrl/Cmd+C        → copy selected node(s)
 *   Ctrl/Cmd+V        → paste from clipboard
 *   Ctrl/Cmd+D        → duplicate selected node(s) in place
 *   Ctrl/Cmd+A        → select all nodes
 *   Ctrl/Cmd+Z        → undo
 *   Ctrl/Cmd+Shift+Z, Ctrl/Cmd+Y → redo
 *
 * Shortcuts are no-ops while the focus is inside an editable element so the
 * browser's native text editing (copy/paste/undo/select-all of text) still
 * works.
 */
export function useCanvasShortcuts() {
  const undo = useCanvasStore((s) => s.undo);
  const redo = useCanvasStore((s) => s.redo);
  const copySelection = useCanvasStore((s) => s.copySelection);
  const paste = useCanvasStore((s) => s.paste);
  const selectAll = useCanvasStore((s) => s.selectAll);
  const duplicateSelection = useCanvasStore((s) => s.duplicateSelection);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      if (isEditableTarget(e.target)) return;

      const key = e.key.toLowerCase();

      if (key === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
        return;
      }
      if ((key === "z" && e.shiftKey) || key === "y") {
        e.preventDefault();
        redo();
        return;
      }
      if (key === "c") {
        e.preventDefault();
        copySelection();
        return;
      }
      if (key === "v") {
        e.preventDefault();
        paste();
        return;
      }
      if (key === "a") {
        e.preventDefault();
        selectAll();
        return;
      }
      if (key === "d") {
        e.preventDefault();
        duplicateSelection();
        return;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [undo, redo, copySelection, paste, selectAll, duplicateSelection]);
}
