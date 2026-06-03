/**
 * Converts an OpenAPI 3.x or Swagger 2.x JSON document into a Covalent
 * CanvasGraph ready to persist. No network calls — pure data transformation.
 *
 * Supported spec shapes:
 *   - OpenAPI 3.x  (openapi: "3.x.x", servers[].url for the base URL)
 *   - Swagger 2.x  (swagger: "2.0",  host + basePath for the base URL)
 *
 * Two-step import flow:
 *   1. `listEndpoints(raw)`  — returns every endpoint for the selection UI
 *   2. `parseOpenApiSpec(raw, selectedIds)` — builds nodes only for the chosen set
 */

import type {
  CanvasEdge,
  CanvasGraph,
  CanvasNode,
  HttpNodeData,
} from "@/components/canvas/types";
import {
  ensureUniqueSlug,
  newHeaderId,
  slugify,
} from "@/components/canvas/types";

// ─── Minimal spec types (only what we need) ──────────────────────────────────

type OAMethod = "get" | "post" | "put" | "patch" | "delete";
const OA_METHODS: OAMethod[] = ["get", "post", "put", "patch", "delete"];

interface OAOperation {
  summary?: string;
  operationId?: string;
  tags?: string[];
  requestBody?: {
    content?: {
      "application/json"?: {
        schema?: unknown;
        example?: unknown;
        examples?: Record<string, { value?: unknown }>;
      };
      [mime: string]: unknown;
    };
  };
}

interface OASpec3 {
  openapi: string;
  info?: { title?: string };
  servers?: Array<{ url: string }>;
  paths?: Record<string, Record<string, unknown>>;
}

interface OASpec2 {
  swagger: string;
  info?: { title?: string };
  host?: string;
  basePath?: string;
  schemes?: string[];
  paths?: Record<string, Record<string, unknown>>;
}

// ─── Layout constants ─────────────────────────────────────────────────────────

/** Horizontal stride between nodes (node is 240 px wide). */
const COL_STRIDE = 300;
/** Vertical stride between rows. */
const ROW_STRIDE = 150;
/** Number of columns before wrapping to the next row. */
const COLS = 4;

// ─── Public types ─────────────────────────────────────────────────────────────

/**
 * A flat description of a single API operation, safe to serialise and send to
 * the browser for the selection UI — no canvas-specific fields.
 */
export interface EndpointInfo {
  /** Stable key: "METHOD:path" e.g. "GET:/users/{id}" */
  id: string;
  method: HttpNodeData["method"];
  /** Raw path string, e.g. "/users/{id}" */
  path: string;
  /** Human label: summary → operationId → "METHOD /path" */
  label: string;
  /**
   * OpenAPI tags on this operation. The first tag is used for grouping in the
   * UI; operations with no tags appear under "General".
   */
  tags: string[];
}

// ─── Internal helpers ─────────────────────────────────────────────────────────

function assertValidSpec(raw: unknown): asserts raw is OASpec3 | OASpec2 {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Not a valid OpenAPI/Swagger document — expected a JSON object.");
  }
  const doc = raw as Record<string, unknown>;
  if (!("openapi" in doc) && !("swagger" in doc)) {
    throw new Error(
      'Not a valid OpenAPI/Swagger document — missing "openapi" or "swagger" field.\n' +
        "For FastAPI use /openapi.json · For Fastify use /documentation/json"
    );
  }
}

function extractTitle(spec: OASpec3 | OASpec2): string {
  return spec.info?.title?.trim() || "Imported API";
}

function extractBaseUrl(spec: OASpec3 | OASpec2): string {
  if ("openapi" in spec) {
    const url = (spec as OASpec3).servers?.[0]?.url ?? "";
    return url.replace(/\/$/, "");
  }
  const s = spec as OASpec2;
  const scheme = s.schemes?.[0] ?? "https";
  const host = s.host ?? "";
  const base = (s.basePath ?? "").replace(/\/$/, "");
  return host ? `${scheme}://${host}${base}` : base;
}

/**
 * Attempt to pull a stringified example body from a requestBody.
 * Returns "" when nothing useful is available.
 */
function extractBody(op: OAOperation): string {
  const json = op.requestBody?.content?.["application/json"] as
    | { schema?: unknown; example?: unknown; examples?: Record<string, { value?: unknown }> }
    | undefined;
  if (!json) return "";

  if (json.example !== undefined) {
    try { return JSON.stringify(json.example, null, 2); } catch { /* ignore */ }
  }
  if (json.examples) {
    for (const ex of Object.values(json.examples)) {
      if (ex?.value !== undefined) {
        try { return JSON.stringify(ex.value, null, 2); } catch { /* ignore */ }
      }
    }
  }
  return "{}";
}

// ─── Exports ──────────────────────────────────────────────────────────────────

/**
 * Parse the spec and return a flat list of every available endpoint.
 * Used by the selection UI — does NOT create any canvas nodes.
 * Throws a human-readable Error on invalid input.
 */
export function listEndpoints(raw: unknown): { title: string; endpoints: EndpointInfo[] } {
  assertValidSpec(raw);
  const spec = raw as OASpec3 | OASpec2;
  const title = extractTitle(spec);
  const paths = spec.paths ?? {};
  const endpoints: EndpointInfo[] = [];

  for (const [path, pathItem] of Object.entries(paths)) {
    if (!pathItem || typeof pathItem !== "object") continue;
    const item = pathItem as Record<string, unknown>;

    for (const method of OA_METHODS) {
      const opRaw = item[method];
      if (!opRaw || typeof opRaw !== "object") continue;
      const op = opRaw as OAOperation;

      const label =
        op.summary?.trim() ||
        op.operationId?.trim() ||
        `${method.toUpperCase()} ${path}`;

      endpoints.push({
        id: `${method.toUpperCase()}:${path}`,
        method: method.toUpperCase() as HttpNodeData["method"],
        path,
        label,
        tags: Array.isArray(op.tags) ? op.tags.filter((t) => typeof t === "string") : [],
      });
    }
  }

  return { title, endpoints };
}

export interface ParseResult {
  /** Suggested workflow name, derived from the spec's info.title */
  title: string;
  graph: CanvasGraph;
}

/**
 * Build a CanvasGraph from the spec.
 *
 * @param raw        - The parsed JSON document (OpenAPI 3.x or Swagger 2.x).
 * @param selectedIds - When provided, only endpoints whose `id` is in this set
 *                     are included. Pass `undefined` to include everything.
 *
 * Throws a human-readable Error if the input is invalid or no endpoints match.
 */
export function parseOpenApiSpec(
  raw: unknown,
  selectedIds?: ReadonlySet<string>
): ParseResult {
  assertValidSpec(raw);
  const spec = raw as OASpec3 | OASpec2;
  const title = extractTitle(spec);
  const baseUrl = extractBaseUrl(spec);
  const paths = spec.paths ?? {};

  const nodes: CanvasNode[] = [];
  const edges: CanvasEdge[] = [];
  const slugsUsed = new Set<string>();
  let index = 0;

  for (const [path, pathItem] of Object.entries(paths)) {
    if (!pathItem || typeof pathItem !== "object") continue;
    const item = pathItem as Record<string, unknown>;

    for (const method of OA_METHODS) {
      const opRaw = item[method];
      if (!opRaw || typeof opRaw !== "object") continue;
      const op = opRaw as OAOperation;

      const id = `${method.toUpperCase()}:${path}`;
      // Skip if the caller requested a specific subset and this isn't in it.
      if (selectedIds && !selectedIds.has(id)) continue;

      const label =
        op.summary?.trim() ||
        op.operationId?.trim() ||
        `${method.toUpperCase()} ${path}`;

      const slug = ensureUniqueSlug(slugify(label), slugsUsed);
      slugsUsed.add(slug);

      const hasJsonBody = Boolean(op.requestBody?.content?.["application/json"]);
      const headers = hasJsonBody
        ? [{ id: newHeaderId(), key: "Content-Type", value: "application/json" }]
        : [];
      const body = extractBody(op);

      const col = index % COLS;
      const row = Math.floor(index / COLS);

      const data: HttpNodeData = {
        label,
        slug,
        method: method.toUpperCase() as HttpNodeData["method"],
        url: `${baseUrl}${path}`,
        headers,
        body,
        sessionMode: "off",
      };

      nodes.push({
        id: `n_import_${index}`,
        type: "http",
        position: { x: col * COL_STRIDE, y: row * ROW_STRIDE },
        data,
      } as CanvasNode);

      index++;
    }
  }

  if (nodes.length === 0) {
    throw new Error(
      selectedIds
        ? "None of the selected endpoints were found in this spec."
        : 'No API endpoints found in this spec — make sure "paths" is non-empty.'
    );
  }

  return { title, graph: { nodes, edges } };
}
