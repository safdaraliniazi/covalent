"use client";

import { isHttpNode, type CanvasNode } from "@/components/canvas/types";
import type { StepDetails } from "@/stores/canvasStore";

export type CandidateSection = "body" | "headers" | "status" | "cookies";

export type VariableCandidate = {
  // Token path as inserted — uses the node's stable slug, e.g.
  // "LoginAPI.body.users[0].email". The resolver indexes by slug AND nodeId
  // so legacy `n_xxx.body.…` tokens keep resolving.
  path: string;
  // Same path but with the leading slug stripped, for display under each
  // node's section ("body.users[0].email").
  trailing: string;
  // Slug of the owning node — used for grouping in the picker.
  slug: string;
  nodeId: string;
  label: string;
  section: CandidateSection;
  // Sample value text, or "" if not known (no run yet).
  preview: string;
};

export type CandidateGroup = {
  nodeId: string;
  slug: string;
  label: string;
  hasResponse: boolean;
  candidates: VariableCandidate[];
};

const MAX_DEPTH = 4;
const MAX_PATHS_PER_NODE = 120;

// Flatten the bits of a step response that resolveTemplate's lookup() can
// actually traverse: status, statusText, body, headers, plus a synthesized
// "cookies" view of Set-Cookie (response-level only).
export function buildVariableCandidates(
  nodes: CanvasNode[],
  lastSteps: Record<string, StepDetails>,
  excludeNodeId: string | null
): VariableCandidate[] {
  return groupVariableCandidates(nodes, lastSteps, excludeNodeId).flatMap(
    (g) => g.candidates
  );
}

export function groupVariableCandidates(
  nodes: CanvasNode[],
  lastSteps: Record<string, StepDetails>,
  excludeNodeId: string | null
): CandidateGroup[] {
  const groups: CandidateGroup[] = [];
  for (const node of nodes) {
    if (node.id === excludeNodeId) continue;
    if (!isHttpNode(node)) continue;
    const slug = node.data.slug || node.id;
    const label = node.data.label || slug;
    const step = lastSteps[node.id];
    const resp = step?.response;

    const candidates: VariableCandidate[] = [];

    if (!resp) {
      // No recorded response yet — surface the top-level shape so the user
      // can still autocomplete before the first run.
      for (const section of ["body", "status", "statusText", "headers"] as const) {
        const trailing = section;
        candidates.push({
          path: `${slug}.${trailing}`,
          trailing,
          slug,
          nodeId: node.id,
          label,
          section: sectionFor(trailing),
          preview: "",
        });
      }
      groups.push({
        nodeId: node.id,
        slug,
        label,
        hasResponse: false,
        candidates,
      });
      continue;
    }

    let count = 0;
    const root: Record<string, unknown> = {
      status: resp.status,
      statusText: resp.statusText,
      body: resp.body,
      headers: resp.headers,
    };

    const visit = (value: unknown, prefix: string, depth: number) => {
      if (count >= MAX_PATHS_PER_NODE) return;
      candidates.push({
        path: `${slug}.${prefix}`,
        trailing: prefix,
        slug,
        nodeId: node.id,
        label,
        section: sectionFor(prefix),
        preview: previewOf(value),
      });
      count += 1;
      if (depth >= MAX_DEPTH) return;
      if (value === null || typeof value !== "object") return;
      const entries: Array<[string, unknown]> = Array.isArray(value)
        ? value.map((v, i) => [String(i), v])
        : Object.entries(value as Record<string, unknown>);
      for (const [k, v] of entries) {
        if (count >= MAX_PATHS_PER_NODE) return;
        const next = Array.isArray(value) ? `${prefix}[${k}]` : `${prefix}.${k}`;
        visit(v, next, depth + 1);
      }
    };

    for (const k of ["body", "status", "statusText", "headers"] as const) {
      visit(root[k], k, 1);
    }

    // Synthesize a "cookies" view from set-cookie headers so users can
    // discover session cookies the same way they browse body fields.
    const setCookieHeader = findHeaderCaseInsensitive(resp.headers, "set-cookie");
    if (setCookieHeader) {
      const cookies = parseSetCookiePairs(setCookieHeader);
      for (const [name, value] of Object.entries(cookies)) {
        candidates.push({
          path: `${slug}.cookies.${name}`,
          trailing: `cookies.${name}`,
          slug,
          nodeId: node.id,
          label,
          section: "cookies",
          preview: previewOf(value),
        });
      }
    }

    groups.push({
      nodeId: node.id,
      slug,
      label,
      hasResponse: true,
      candidates,
    });
  }
  return groups;
}

// Scan back from `cursor` looking for an unclosed `{{`. Returns the start
// position of the `{{` and the query text the user has typed after it, or
// null if the cursor isn't inside an open token.
export function detectOpenToken(
  text: string,
  cursor: number
): { start: number; query: string } | null {
  const before = text.slice(0, cursor);
  const open = before.lastIndexOf("{{");
  if (open === -1) return null;
  const between = before.slice(open + 2);
  if (between.includes("}}")) return null;
  if (/[\r\n]/.test(between)) return null;
  return { start: open, query: between };
}

function sectionFor(trailing: string): CandidateSection {
  if (trailing.startsWith("body")) return "body";
  if (trailing.startsWith("headers")) return "headers";
  if (trailing.startsWith("cookies")) return "cookies";
  return "status";
}

function previewOf(v: unknown): string {
  if (v === null) return "null";
  if (typeof v === "string") return v.length > 28 ? `"${v.slice(0, 26)}…"` : `"${v}"`;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return `[${v.length}]`;
  if (typeof v === "object") return `{${Object.keys(v as object).length}}`;
  return "";
}

function findHeaderCaseInsensitive(
  headers: Record<string, string>,
  key: string
): string | null {
  const lower = key.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) return v;
  }
  return null;
}

// Light parse of one or more Set-Cookie headers into { name: value }. We
// don't try to be a real cookie parser — just enough to surface the leading
// `name=value` pair of each comma-joined entry for autocompletion.
function parseSetCookiePairs(header: string): Record<string, string> {
  const out: Record<string, string> = {};
  // Conservative split: only split on commas that are followed by a token=,
  // to avoid splitting Expires=... date strings.
  const parts = header.split(/,(?=\s*[A-Za-z0-9!#$%&'*+\-.^_`|~]+=)/);
  for (const raw of parts) {
    const segment = raw.split(";")[0].trim();
    const eq = segment.indexOf("=");
    if (eq <= 0) continue;
    const name = segment.slice(0, eq).trim();
    const value = segment.slice(eq + 1).trim();
    if (name) out[name] = value;
  }
  return out;
}

// Returns the candidates that match the query as a case-insensitive prefix
// or substring against either the trailing path or the slug. Prefix matches
// rank above substring matches.
export function filterCandidates(
  candidates: VariableCandidate[],
  query: string,
  limit = 50
): VariableCandidate[] {
  if (!query) return candidates.slice(0, limit);
  const lower = query.toLowerCase();
  const prefix: VariableCandidate[] = [];
  const substr: VariableCandidate[] = [];
  for (const c of candidates) {
    const path = c.path.toLowerCase();
    const slug = c.slug.toLowerCase();
    if (path.startsWith(lower) || slug.startsWith(lower)) prefix.push(c);
    else if (
      path.includes(lower) ||
      slug.includes(lower) ||
      c.label.toLowerCase().includes(lower)
    ) {
      substr.push(c);
    }
  }
  return [...prefix, ...substr].slice(0, limit);
}
