import type { CanvasEdge, CanvasNode } from "@/components/canvas/types";

export class CycleError extends Error {
  constructor(public readonly cycleNodeIds: string[]) {
    super(`Cycle detected in workflow: ${cycleNodeIds.join(" → ")}`);
    this.name = "CycleError";
  }
}

/**
 * Kahn's topological sort. Returns node ids in execution order.
 * Disconnected nodes are included (they have in-degree 0).
 * Throws CycleError if the graph contains a cycle.
 */
export function topoSort(
  nodes: CanvasNode[],
  edges: CanvasEdge[]
): string[] {
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();

  for (const n of nodes) {
    inDegree.set(n.id, 0);
    adj.set(n.id, []);
  }

  for (const e of edges) {
    if (!inDegree.has(e.target) || !adj.has(e.source)) continue;
    adj.get(e.source)!.push(e.target);
    inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
  }

  // Stable order: process nodes in their declared order so the user's
  // visual top-to-bottom intent is preserved when ties exist.
  const queue: string[] = [];
  for (const n of nodes) {
    if ((inDegree.get(n.id) ?? 0) === 0) queue.push(n.id);
  }

  const result: string[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    result.push(id);
    for (const next of adj.get(id) ?? []) {
      const d = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, d);
      if (d === 0) queue.push(next);
    }
  }

  if (result.length !== nodes.length) {
    const unresolved = nodes
      .filter((n) => !result.includes(n.id))
      .map((n) => n.id);
    throw new CycleError(unresolved);
  }

  return result;
}
