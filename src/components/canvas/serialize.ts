import type { CanvasEdge, CanvasGraph, CanvasNode } from "./types";

/**
 * Strip React Flow runtime fields before saving so the persisted graph
 * is deterministic (no leftover `selected`, `dragging`, or `measured`).
 */
export function serializeGraph(
  nodes: CanvasNode[],
  edges: CanvasEdge[]
): string {
  const clean: CanvasGraph = {
    nodes: nodes.map((n) => ({
      id: n.id,
      type: n.type,
      position: n.position,
      data: n.data,
    })) as CanvasNode[],
    edges: edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle ?? undefined,
      targetHandle: e.targetHandle ?? undefined,
      animated: e.animated,
      label: e.label,
    })) as CanvasEdge[],
  };
  return JSON.stringify(clean);
}
