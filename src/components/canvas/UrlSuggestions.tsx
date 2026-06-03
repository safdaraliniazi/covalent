"use client";

import { useMemo } from "react";
import { useCanvasStore } from "@/stores/canvasStore";
import {
  buildUrlSuggestions,
  parentsOf,
  type UrlSuggestion,
} from "@/lib/connection/intelligence";

type Props = {
  onPick: (url: string) => void;
};

const MAX_VISIBLE = 4;

export function UrlSuggestions({ onPick }: Props) {
  const node = useCanvasStore((s) =>
    s.nodes.find((n) => n.id === s.selectedNodeId)
  );
  const nodes = useCanvasStore((s) => s.nodes);
  const edges = useCanvasStore((s) => s.edges);

  const suggestions = useMemo(() => {
    if (!node) return [] as UrlSuggestion[];
    const parents = parentsOf(node.id, edges, nodes);
    if (parents.length === 0) return [];
    return buildUrlSuggestions(node, parents, nodes).slice(0, MAX_VISIBLE);
  }, [node, nodes, edges]);

  if (suggestions.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1">
      {suggestions.map((s) => (
        <button
          key={s.id}
          type="button"
          onClick={() => onPick(s.url)}
          title={s.url}
          className="inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-background px-1.5 py-0.5 text-[10px] text-muted-foreground transition-colors hover:border-accent/40 hover:text-foreground"
        >
          <span className="truncate">{s.hint}</span>
        </button>
      ))}
    </div>
  );
}
