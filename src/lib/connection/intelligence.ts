import {
  isHttpNode,
  newHeaderId,
  type CanvasEdge,
  type CanvasNode,
  type HttpNodeData,
} from "@/components/canvas/types";

const URL_PLACEHOLDERS = new Set([
  "",
  "https://",
  "http://",
  "https:",
  "http:",
]);

export function isUrlEmpty(url: string): boolean {
  return URL_PLACEHOLDERS.has(url.trim());
}

export type ParsedUrl = {
  origin: string;
  pathname: string;
  search: string;
  valid: boolean;
};

/**
 * URL.parse but tolerant of {{ template tokens }}. Tokens are swapped for a
 * stub so the URL constructor doesn't reject the string; the parsed origin
 * still reflects whatever the user actually typed.
 */
export function parseTemplateUrl(raw: string): ParsedUrl {
  if (isUrlEmpty(raw)) {
    return { origin: "", pathname: "", search: "", valid: false };
  }
  const stub = raw.replace(/\{\{[^}]+\}\}/g, "tpl");
  try {
    const u = new URL(stub);
    return {
      origin: u.origin === "null" ? "" : u.origin,
      pathname: u.pathname,
      search: u.search,
      valid: true,
    };
  } catch {
    return { origin: "", pathname: "", search: "", valid: false };
  }
}

export function parentsOf(
  nodeId: string,
  edges: CanvasEdge[],
  all: CanvasNode[]
): CanvasNode[] {
  const ids = edges.filter((e) => e.target === nodeId).map((e) => e.source);
  const seen = new Set<string>();
  const out: CanvasNode[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const node = all.find((n) => n.id === id);
    if (node) out.push(node);
  }
  return out;
}

/**
 * Compute a new child URL that adopts the parent's origin. Returns null when
 * there's nothing useful to inherit (parent has no origin, or child already
 * shares it).
 */
export function inheritOrigin(
  parentUrl: string,
  childUrl: string
): string | null {
  const parent = parseTemplateUrl(parentUrl);
  if (!parent.valid || !parent.origin) return null;
  if (isUrlEmpty(childUrl)) return `${parent.origin}/`;
  const child = parseTemplateUrl(childUrl);
  if (!child.valid) return null;
  if (child.origin === parent.origin) return null;
  return `${parent.origin}${child.pathname}${child.search}`;
}

export type FieldSuggestion = {
  id: string;
  kind: "url-origin" | "header" | "method" | "session";
  label: string;
  detail: string;
  sourceNodeId: string;
  apply: (data: HttpNodeData) => Partial<HttpNodeData>;
};

/**
 * Build the list of per-field suggestions shown in the Inspector when a node
 * has upstream parents. Only non-destructive suggestions — they fill gaps or
 * propose changes the user must accept; nothing is auto-applied.
 */
export function buildFieldSuggestions(
  child: CanvasNode,
  parents: CanvasNode[]
): FieldSuggestion[] {
  if (!isHttpNode(child)) return [];
  const out: FieldSuggestion[] = [];
  const childOrigin = parseTemplateUrl(child.data.url).origin;
  const childHeaderKeys = new Set(
    child.data.headers
      .map((h) => h.key.trim().toLowerCase())
      .filter(Boolean)
  );

  for (const p of parents) {
    if (!isHttpNode(p)) continue;
    const parentOrigin = parseTemplateUrl(p.data.url).origin;
    if (parentOrigin && parentOrigin !== childOrigin) {
      out.push({
        id: `origin-${p.id}`,
        kind: "url-origin",
        label: `Use ${p.data.label}'s base URL`,
        detail: parentOrigin,
        sourceNodeId: p.id,
        apply: (data) => {
          const merged = inheritOrigin(p.data.url, data.url);
          return merged ? { url: merged } : {};
        },
      });
    }

    for (const h of p.data.headers) {
      const key = h.key.trim();
      if (!key) continue;
      if (childHeaderKeys.has(key.toLowerCase())) continue;
      const value = h.value;
      out.push({
        id: `header-${p.id}-${h.id}`,
        kind: "header",
        label: `Inherit header: ${key}`,
        detail: `From ${p.data.label}`,
        sourceNodeId: p.id,
        apply: (data) => {
          // Re-check at apply time so multiple suggestions don't duplicate
          // the same key when chained through "Apply all".
          const exists = data.headers.some(
            (h2) => h2.key.trim().toLowerCase() === key.toLowerCase()
          );
          if (exists) return {};
          return {
            headers: [
              ...data.headers,
              { id: newHeaderId(), key, value },
            ],
          };
        },
      });
    }

    if (p.data.sessionMode === "cookies" && child.data.sessionMode !== "cookies") {
      out.push({
        id: `session-${p.id}`,
        kind: "session",
        label: "Match session: cookies",
        detail: `From ${p.data.label}`,
        sourceNodeId: p.id,
        apply: () => ({ sessionMode: "cookies" }),
      });
    }
  }

  const seen = new Set<string>();
  return out.filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)));
}

export type UrlSuggestion = {
  id: string;
  url: string;
  hint: string;
};

/**
 * URL chips shown under the URL field. We try parent paths first (most
 * relevant), then siblings sharing the same origin (workflow patterns).
 */
export function buildUrlSuggestions(
  child: CanvasNode,
  parents: CanvasNode[],
  allNodes: CanvasNode[]
): UrlSuggestion[] {
  if (!isHttpNode(child)) return [];
  const out: UrlSuggestion[] = [];
  const currentUrl = child.data.url;

  for (const p of parents) {
    if (!isHttpNode(p)) continue;
    const parsed = parseTemplateUrl(p.data.url);
    if (!parsed.valid || !parsed.origin) continue;
    const trimmed = p.data.url.replace(/\/+$/, "");

    out.push({
      id: `p-${p.id}-same`,
      url: trimmed,
      hint: `Same path as ${p.data.label}`,
    });
    // Template suggestions reference the user-facing slug, not the internal
    // nodeId — otherwise a user who renamed `Login API` would see a chip
    // like `{{n_abc123.body.id}}` and have to know to swap it for the slug
    // they just typed. normalizeGraph guarantees `slug` is non-empty.
    out.push({
      id: `p-${p.id}-by-id`,
      url: `${trimmed}/{{${p.data.slug}.body.id}}`,
      hint: `${p.data.label} item by id`,
    });
    if (parsed.pathname && parsed.pathname !== "/") {
      out.push({
        id: `p-${p.id}-origin`,
        url: `${parsed.origin}/`,
        hint: `Base URL of ${p.data.label}`,
      });
    }
  }

  const parentOrigins = new Set<string>();
  for (const p of parents) {
    if (!isHttpNode(p)) continue;
    const o = parseTemplateUrl(p.data.url).origin;
    if (o) parentOrigins.add(o);
  }
  if (parentOrigins.size > 0) {
    for (const n of allNodes) {
      if (!isHttpNode(n)) continue;
      if (n.id === child.id) continue;
      if (parents.some((p) => p.id === n.id)) continue;
      const parsed = parseTemplateUrl(n.data.url);
      if (!parsed.valid || !parsed.origin) continue;
      if (!parentOrigins.has(parsed.origin)) continue;
      if (parsed.pathname === "/" || !parsed.pathname) continue;
      out.push({
        id: `sib-${n.id}`,
        url: n.data.url,
        hint: `Pattern from ${n.data.label}`,
      });
    }
  }

  const seenUrl = new Set<string>();
  return out.filter((s) => {
    if (s.url === currentUrl) return false;
    if (seenUrl.has(s.url)) return false;
    seenUrl.add(s.url);
    return true;
  });
}
