"use client";

import { useMemo } from "react";
import { Sparkles } from "lucide-react";
import { useCanvasStore } from "@/stores/canvasStore";
import {
  buildFieldSuggestions,
  parentsOf,
  type FieldSuggestion,
} from "@/lib/connection/intelligence";
import { isHttpNode, type HttpNodeData } from "@/components/canvas/types";

export function SuggestionsPanel() {
  const selectedNodeId = useCanvasStore((s) => s.selectedNodeId);
  const node = useCanvasStore((s) =>
    s.nodes.find((n) => n.id === s.selectedNodeId)
  );
  const nodes = useCanvasStore((s) => s.nodes);
  const edges = useCanvasStore((s) => s.edges);
  const updateNodeData = useCanvasStore((s) => s.updateNodeData);

  const suggestions = useMemo(() => {
    if (!node || !isHttpNode(node)) return [] as FieldSuggestion[];
    const parents = parentsOf(node.id, edges, nodes);
    return buildFieldSuggestions(node, parents);
  }, [node, nodes, edges]);

  if (!selectedNodeId || !node || !isHttpNode(node) || suggestions.length === 0) return null;

  const applyOne = (s: FieldSuggestion) => {
    const patch = s.apply(node.data);
    if (Object.keys(patch).length === 0) return;
    updateNodeData(selectedNodeId, patch);
  };

  const applyAll = () => {
    let working: HttpNodeData = node.data;
    let touched = false;
    for (const s of suggestions) {
      const patch = s.apply(working);
      if (Object.keys(patch).length === 0) continue;
      working = { ...working, ...patch };
      touched = true;
    }
    if (touched) updateNodeData(selectedNodeId, working);
  };

  return (
    <div className="rounded-md border border-dashed border-accent/40 bg-accent/5 p-2.5">
      <div className="mb-2 flex items-center gap-1.5">
        <Sparkles size={11} className="text-accent" />
        <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          Suggested from upstream
        </span>
        {suggestions.length > 1 && (
          <button
            onClick={applyAll}
            className="ml-auto rounded px-1.5 py-0.5 text-[10px] font-semibold text-accent hover:bg-accent/10"
          >
            Apply all
          </button>
        )}
      </div>
      <ul className="space-y-1">
        {suggestions.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => applyOne(s)}
              className="flex w-full items-center gap-2 rounded px-1.5 py-1 text-left hover:bg-background"
            >
              <span className="truncate text-xs">{s.label}</span>
              <span className="ml-auto truncate font-mono text-[10px] text-muted-foreground">
                {s.detail}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
