import type { HttpNodeData } from "@/components/canvas/types";
import {
  resolveTemplate,
  type ResolverContext,
  type SecretsMap,
} from "./template";

export type ResolvedRequest = {
  method: HttpNodeData["method"];
  url: string;
  headers: Record<string, string>;
  body: string;
};

export type ResolveRequestResult = {
  resolved: ResolvedRequest;
  missing: string[];
};

/**
 * Resolve all `{{ ... }}` tokens inside a node's HTTP request fields.
 * Returns the final request and the list of references that couldn't be
 * found in the context (deduped, in encounter order).
 */
export function resolveRequest(
  data: HttpNodeData,
  ctx: ResolverContext,
  secrets: SecretsMap = {}
): ResolveRequestResult {
  const missing: string[] = [];

  const urlOut = resolveTemplate(data.url, ctx, secrets);
  missing.push(...urlOut.missing);

  const headers: Record<string, string> = {};
  for (const entry of data.headers) {
    const keyOut = resolveTemplate(entry.key, ctx, secrets);
    const valOut = resolveTemplate(entry.value, ctx, secrets);
    missing.push(...keyOut.missing, ...valOut.missing);
    if (keyOut.value) headers[keyOut.value] = valOut.value;
  }

  const bodyOut = resolveTemplate(data.body, ctx, secrets);
  missing.push(...bodyOut.missing);

  return {
    resolved: {
      method: data.method,
      url: urlOut.value,
      headers,
      body: bodyOut.value,
    },
    missing: dedupe(missing),
  };
}

function dedupe(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    if (!seen.has(v)) {
      seen.add(v);
      out.push(v);
    }
  }
  return out;
}
