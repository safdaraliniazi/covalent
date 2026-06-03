import type { Edge, Node } from "@xyflow/react";

export type HeaderEntry = {
  id: string;
  key: string;
  value: string;
};

export type SessionMode = "off" | "cookies";

export type HttpNodeData = {
  // Human-readable name shown in the canvas + everywhere a user sees the node.
  label: string;
  // Stable, user-editable identifier used inside template tokens
  // (`{{LoginAPI.body.token}}`). Decoupled from `label` so renaming the label
  // doesn't silently break references inside other nodes. Auto-derived from
  // `label` at create time and on first migration of legacy graphs; from then
  // on it only changes when the user explicitly edits it (or resets it).
  slug: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  url: string;
  headers: HeaderEntry[];
  body: string;
  sessionMode: SessionMode;
};

export type NoteNodeData = {
  content: string;
};

export type HttpCanvasNode = Node<HttpNodeData, "http">;
export type NoteCanvasNode = Node<NoteNodeData, "note">;
export type CanvasNode = HttpCanvasNode | NoteCanvasNode;

export function isHttpNode(n: CanvasNode): n is HttpCanvasNode {
  return n.type === "http";
}
export type CanvasEdge = Edge;

export type CanvasGraph = {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
};

export function newHeaderId(): string {
  return `h_${
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10)
  }`;
}

/**
 * Accept either the legacy `Record<string, string>` shape or the current
 * `HeaderEntry[]` shape and return entries with stable ids. Used when
 * loading saved workflows so older graphs keep working.
 */
export function normalizeHeaders(input: unknown): HeaderEntry[] {
  if (Array.isArray(input)) {
    return input
      .map((e) => {
        if (!e || typeof e !== "object") return null;
        const obj = e as Record<string, unknown>;
        return {
          id: typeof obj.id === "string" && obj.id ? obj.id : newHeaderId(),
          key: typeof obj.key === "string" ? obj.key : "",
          value: typeof obj.value === "string" ? obj.value : "",
        };
      })
      .filter((e): e is HeaderEntry => e !== null);
  }
  if (input && typeof input === "object") {
    return Object.entries(input as Record<string, unknown>).map(([key, v]) => ({
      id: newHeaderId(),
      key,
      value: typeof v === "string" ? v : String(v ?? ""),
    }));
  }
  return [];
}

/**
 * Convert a free-form label into a token-safe identifier.
 *
 *   "Login API"          -> "LoginAPI"
 *   "Get user profile"   -> "GetUserProfile"
 *   "  POST /v1/orders"  -> "POSTV1Orders"
 *   ""                   -> "Request"
 *
 * Constraints: must be usable inside `{{slug.body.foo}}`, so we strip
 * everything that isn't `[A-Za-z0-9_]` and avoid leading digits.
 */
export function slugify(label: string): string {
  const cleaned = (label ?? "")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
  if (!cleaned) return "Request";
  return /^[0-9]/.test(cleaned) ? `_${cleaned}` : cleaned;
}

/**
 * Append `_2`, `_3`, … to `slug` until it isn't in `taken`. Used both at
 * node creation time and during legacy-graph migration to guarantee that
 * `{{slug.path}}` references resolve to exactly one node.
 */
export function ensureUniqueSlug(slug: string, taken: Set<string>): string {
  if (!taken.has(slug)) return slug;
  let i = 2;
  while (taken.has(`${slug}_${i}`)) i += 1;
  return `${slug}_${i}`;
}

export function normalizeGraph(graph: CanvasGraph): CanvasGraph {
  // Track slugs as we go so older graphs that pre-date the field still come
  // out the other side with unique, well-formed slugs.
  const seenSlugs = new Set<string>();
  return {
    nodes: graph.nodes.map((n): CanvasNode => {
      if (n.type !== "http") return n as NoteCanvasNode;
      const d = n.data as HttpNodeData;
      const rawSlug =
        typeof d.slug === "string" && d.slug.trim()
          ? d.slug.trim()
          : slugify(d.label ?? "");
      const slug = ensureUniqueSlug(rawSlug, seenSlugs);
      seenSlugs.add(slug);
      return {
        ...n,
        data: {
          ...d,
          slug,
          headers: normalizeHeaders(d.headers),
          sessionMode: d.sessionMode === "cookies" ? "cookies" : "off",
        },
      } as HttpCanvasNode;
    }),
    edges: graph.edges,
  };
}
