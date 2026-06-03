import type { CanvasEdge } from "@/components/canvas/types";
import type { StepResponse } from "./runStep";

export type SessionSnapshot = {
  cookies: Record<string, string>;
};

export function captureSession(response: StepResponse): SessionSnapshot {
  const cookies: Record<string, string> = {};
  for (const value of response.setCookies) {
    const parsed = parseSetCookie(value);
    if (parsed) cookies[parsed.name] = parsed.value;
  }
  return { cookies };
}

export function buildCookieHeader(cookies: Record<string, string>): string | null {
  const parts = Object.entries(cookies).map(([name, value]) => `${name}=${value}`);
  return parts.length > 0 ? parts.join("; ") : null;
}

export function findNearestSessionSource(
  nodeId: string,
  edges: CanvasEdge[],
  sessions: Record<string, SessionSnapshot>
): SessionSnapshot | null {
  const incoming = new Map<string, string[]>();
  for (const edge of edges) {
    const list = incoming.get(edge.target) ?? [];
    list.push(edge.source);
    incoming.set(edge.target, list);
  }

  const seen = new Set<string>();
  const queue = [...(incoming.get(nodeId) ?? [])];

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (seen.has(current)) continue;
    seen.add(current);

    const session = sessions[current];
    if (session && Object.keys(session.cookies).length > 0) return session;

    queue.push(...(incoming.get(current) ?? []));
  }

  return null;
}

function parseSetCookie(value: string) {
  const first = value.split(";")[0]?.trim();
  if (!first) return null;
  const eq = first.indexOf("=");
  if (eq <= 0) return null;
  return {
    name: first.slice(0, eq).trim(),
    value: first.slice(eq + 1).trim(),
  };
}
