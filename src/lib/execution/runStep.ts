import { fetch } from "undici";
import type { HttpNodeData } from "@/components/canvas/types";
import type { ResolvedRequest } from "./resolveRequest";
import {
  assertSafeUrl,
  findGuardError,
  ssrfSafeDispatcher,
} from "./ssrfGuard";

export type StepRequest = {
  method: HttpNodeData["method"];
  url: string;
  headers: Record<string, string>;
  body: string | null;
};

export type StepResponse = {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  setCookies: string[];
  body: unknown;
  contentType: string | null;
  bodyBytes: number;
  // True when the body was cut off at MAX_RESPONSE_BYTES. `body` then holds the
  // (possibly UTF-8-clipped) prefix; downstream JSON.parse will usually fall
  // through to the raw text since cut-mid-message JSON is invalid.
  truncated: boolean;
};

export type StepOutcome = {
  request: StepRequest;
  response: StepResponse | null;
  error: string | null;
  startedAt: Date;
  finishedAt: Date;
  durationMs: number;
};

export type RunStepOptions = {
  // Wall-clock cap on a single HTTP call. A hung endpoint without this would
  // peg the entire run with no way to recover; the user-facing run also has
  // no cancel signal it can rely on without this floor.
  timeoutMs?: number;
  // External cancel signal — currently the per-run AbortSignal from the
  // /api/runs route, which aborts when the client disconnects.
  signal?: AbortSignal;
};

const DEFAULT_TIMEOUT_MS = 30_000;

// Cap response bodies to keep one bad endpoint from OOM'ing the server and
// bloating the SQLite TEXT column the response is stored in. We truncate and
// flag rather than throw so the user still sees the prefix — useful when the
// endpoint legitimately returns something large and they just want to spot
// the issue.
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;

async function readBoundedBody(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number
): Promise<{ text: string; bytes: number; truncated: boolean }> {
  if (!body) return { text: "", bytes: 0, truncated: false };

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value) continue;

      const remaining = maxBytes - total;
      if (value.length > remaining) {
        // Keep the slice that fits within the budget, then walk away from the
        // rest of the stream. cancel() can reject if the connection is already
        // torn down — that's fine, we have what we need.
        if (remaining > 0) {
          chunks.push(value.subarray(0, remaining));
          total += remaining;
        }
        truncated = true;
        await reader.cancel().catch(() => undefined);
        break;
      }

      chunks.push(value);
      total += value.length;
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      /* lock may already be released after cancel() */
    }
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  // `fatal: false` (default) replaces a UTF-8 sequence clipped at the
  // truncation boundary with U+FFFD rather than throwing.
  return { text: new TextDecoder().decode(merged), bytes: total, truncated };
}

export async function runHttpStep(
  resolved: ResolvedRequest,
  options: RunStepOptions = {}
): Promise<StepOutcome> {
  const startedAt = new Date();
  const t0 = performance.now();
  const sendsBody =
    resolved.method !== "GET" && resolved.body.trim().length > 0;
  const request: StepRequest = {
    method: resolved.method,
    url: resolved.url,
    headers: { ...resolved.headers },
    body: sendsBody ? resolved.body : null,
  };

  if (sendsBody && !findHeaderKey(request.headers, "content-type")) {
    request.headers["Content-Type"] = "application/json";
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  let timedOut = false;
  let externallyAborted = false;

  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const external = options.signal;
  const onExternalAbort = () => {
    externallyAborted = true;
    controller.abort();
  };
  if (external) {
    if (external.aborted) onExternalAbort();
    else external.addEventListener("abort", onExternalAbort);
  }

  let response: StepResponse | null = null;
  let error: string | null = null;

  try {
    if (!resolved.url || !/^https?:\/\//i.test(resolved.url)) {
      throw new Error(`Invalid URL: "${resolved.url}"`);
    }

    // Pre-flight DNS + IP-range check. ssrfSafeDispatcher below re-validates
    // at connect time, which also covers redirect targets and closes the
    // DNS-rebinding gap. Both layers are needed: pre-flight gives a clean
    // error before any socket opens, dispatcher catches what changes after.
    await assertSafeUrl(resolved.url);

    const resp = await fetch(request.url, {
      method: request.method,
      headers: request.headers,
      body: sendsBody ? request.body ?? undefined : undefined,
      signal: controller.signal,
      dispatcher: ssrfSafeDispatcher,
    });

    const headersOut: Record<string, string> = {};
    resp.headers.forEach((v, k) => {
      headersOut[k] = v;
    });
    const setCookies = getSetCookies(resp.headers);

    const contentType = resp.headers.get("content-type");

    const { text, bytes, truncated } = await readBoundedBody(
      resp.body as ReadableStream<Uint8Array> | null,
      MAX_RESPONSE_BYTES
    );
    let body: unknown = text;
    // A truncated body almost certainly won't parse as JSON (cut mid-message),
    // but the try/catch below already falls back to the raw text, so leaving
    // the attempt in costs nothing.
    if (contentType?.toLowerCase().includes("application/json") && text) {
      try {
        body = JSON.parse(text);
      } catch {
        // keep text fallback
      }
    }

    response = {
      status: resp.status,
      statusText: resp.statusText,
      headers: headersOut,
      setCookies,
      body,
      contentType,
      bodyBytes: bytes,
      truncated,
    };
  } catch (e) {
    if (timedOut) {
      error = `Request timed out after ${timeoutMs}ms`;
    } else if (externallyAborted) {
      error = "Request cancelled";
    } else {
      const blocked = findGuardError(e);
      error = blocked ? blocked.message : classifyFetchError(e, request.url);
    }
  } finally {
    clearTimeout(timeoutId);
    if (external) external.removeEventListener("abort", onExternalAbort);
  }

  const finishedAt = new Date();
  const durationMs = Math.round(performance.now() - t0);

  return { request, response, error, startedAt, finishedAt, durationMs };
}

function findHeaderKey(headers: Record<string, string>, key: string) {
  const lower = key.toLowerCase();
  return Object.keys(headers).find((k) => k.toLowerCase() === lower);
}

// Node's fetch surfaces low-level network failures as `TypeError: fetch failed`
// with the real cause buried in `.cause.code`. Map the common ones to a
// human-readable string so the inspector pill says something useful instead
// of the same opaque "fetch failed" for every kind of network problem.
function classifyFetchError(e: unknown, url: string): string {
  const original = e instanceof Error ? e.message : String(e);

  let host = "";
  try {
    host = new URL(url).host;
  } catch {
    /* malformed URL is caught earlier; classify by code regardless */
  }

  const codes = collectErrorCodes(e);

  if (codes.has("ENOTFOUND") || codes.has("EAI_AGAIN")) {
    return host ? `DNS lookup failed for ${host}` : "DNS lookup failed";
  }
  if (codes.has("ECONNREFUSED")) {
    return host ? `Connection refused by ${host}` : "Connection refused";
  }
  if (codes.has("ECONNRESET")) {
    return "Connection reset by remote host";
  }
  if (codes.has("ETIMEDOUT") || codes.has("UND_ERR_CONNECT_TIMEOUT")) {
    return host ? `Connection to ${host} timed out` : "Connection timed out";
  }
  if (codes.has("EHOSTUNREACH") || codes.has("ENETUNREACH")) {
    return host ? `Host ${host} unreachable` : "Host unreachable";
  }
  if (codes.has("CERT_HAS_EXPIRED")) {
    return "TLS certificate expired";
  }
  if (
    codes.has("UNABLE_TO_VERIFY_LEAF_SIGNATURE") ||
    codes.has("DEPTH_ZERO_SELF_SIGNED_CERT") ||
    codes.has("SELF_SIGNED_CERT_IN_CHAIN")
  ) {
    return "TLS certificate verification failed";
  }
  if (codes.has("UND_ERR_SOCKET")) {
    return "Network socket error";
  }

  return original;
}

function collectErrorCodes(e: unknown): Set<string> {
  const codes = new Set<string>();
  let cur: unknown = e;
  // Walk the .cause chain — undici nests the real ECONNREFUSED-style code one
  // or two levels deep beneath the outer `fetch failed` TypeError.
  for (let depth = 0; depth < 5 && cur; depth += 1) {
    if (typeof cur === "object" && cur !== null) {
      const obj = cur as { code?: unknown; errno?: unknown; cause?: unknown };
      if (typeof obj.code === "string") codes.add(obj.code);
      if (typeof obj.errno === "string") codes.add(obj.errno);
      cur = obj.cause;
    } else {
      break;
    }
  }
  return codes;
}

type HeadersLike = {
  get(name: string): string | null;
  getSetCookie?: () => string[];
};

function getSetCookies(headers: HeadersLike): string[] {
  if (typeof headers.getSetCookie === "function") {
    return headers.getSetCookie();
  }
  const single = headers.get("set-cookie");
  return single ? splitSetCookieHeader(single) : [];
}

function splitSetCookieHeader(value: string): string[] {
  const out: string[] = [];
  let start = 0;
  let inExpires = false;

  for (let i = 0; i < value.length; i += 1) {
    const char = value[i];
    if (value.slice(i, i + 8).toLowerCase() === "expires=") {
      inExpires = true;
    } else if (inExpires && char === ";") {
      inExpires = false;
    } else if (!inExpires && char === ",") {
      out.push(value.slice(start, i).trim());
      start = i + 1;
    }
  }

  const last = value.slice(start).trim();
  if (last) out.push(last);
  return out;
}
