import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { CycleError, topoSort } from "@/lib/execution/topo";
import { runHttpStep } from "@/lib/execution/runStep";
import { resolveRequest } from "@/lib/execution/resolveRequest";
import {
  buildCookieHeader,
  captureSession,
  findNearestSessionSource,
  type SessionSnapshot,
} from "@/lib/execution/session";
import type { ResolverContext } from "@/lib/execution/template";
import type { RunEvent } from "@/lib/execution/events";
import {
  normalizeGraph,
  type CanvasGraph,
  type HttpCanvasNode,
} from "@/components/canvas/types";
import { getSessionOrNull } from "@/lib/dal";
import { decryptSecret } from "@/lib/crypto";
import { redactSecrets } from "@/lib/execution/redact";

// Defense-in-depth CSRF check for mutating handlers. Better Auth's session
// cookie is SameSite=Lax, which already blocks the cross-site POST scenario
// the original report flagged — but Lax can be relaxed in some browsers and
// future config drift is easy. An explicit origin check on top costs nothing.
function assertSameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return true; // Same-origin top-level navs don't always send Origin
  try {
    const reqOrigin = new URL(req.url).origin;
    return new URL(origin).origin === reqOrigin;
  } catch {
    return false;
  }
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/runs?workflowId=… — recent runs for a workflow, newest first.
// Used by the in-editor RunHistory panel; step details are loaded lazily via
// /api/runs/[id] when a row is clicked.
const HISTORY_LIMIT = 10;

// Hard cap on persisted runs per workflow. Each Run carries N StepResult rows
// with full request/response payloads, so the table grows fast without a
// retention policy. We keep 2× the display limit as buffer for users who want
// to inspect history beyond what the panel shows, then drop the rest.
// StepResult rows are removed automatically via the onDelete: Cascade on the
// schema's `run` relation.
const RUN_RETENTION_PER_WORKFLOW = 20;

async function pruneOldRuns(workflowId: string) {
  const keep = await db.run.findMany({
    where: { workflowId },
    orderBy: { startedAt: "desc" },
    take: RUN_RETENTION_PER_WORKFLOW,
    select: { id: true },
  });
  if (keep.length < RUN_RETENTION_PER_WORKFLOW) return;
  await db.run.deleteMany({
    where: {
      workflowId,
      id: { notIn: keep.map((r) => r.id) },
    },
  });
}

export async function GET(req: Request) {
  const session = await getSessionOrNull();
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const workflowId = url.searchParams.get("workflowId");
  if (!workflowId) {
    return NextResponse.json(
      { error: "workflowId required" },
      { status: 400 }
    );
  }

  // Verify ownership via a single scoped query — cheaper than a separate
  // workflow lookup and avoids leaking the existence of other users' rows.
  const workflow = await db.workflow.findFirst({
    where: { id: workflowId, userId: session.user.id },
    select: { id: true },
  });
  if (!workflow) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const runs = await db.run.findMany({
    where: { workflowId },
    orderBy: { startedAt: "desc" },
    take: HISTORY_LIMIT,
    select: {
      id: true,
      status: true,
      startedAt: true,
      finishedAt: true,
    },
  });

  return NextResponse.json({ runs });
}

export async function POST(req: Request) {
  if (!assertSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const session = await getSessionOrNull();
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let workflowId: string;
  try {
    const body = (await req.json()) as { workflowId?: string };
    workflowId = String(body.workflowId ?? "");
  } catch {
    return NextResponse.json({ error: "invalid body" }, { status: 400 });
  }
  if (!workflowId) {
    return NextResponse.json({ error: "workflowId required" }, { status: 400 });
  }

  // Ownership-scoped lookup — foreign workflows are 404, not 403.
  const workflow = await db.workflow.findFirst({
    where: { id: workflowId, userId: session.user.id },
  });
  if (!workflow) {
    return NextResponse.json({ error: "workflow not found" }, { status: 404 });
  }

  // Refuse a second concurrent run for the same workflow. The UI already
  // disables Run while a stream is open, but a stale tab, a duplicate click,
  // or an external POST would otherwise interleave StepResult rows from two
  // runs in the DB.
  const existing = await db.run.findFirst({
    where: { workflowId, status: "running" },
    select: { id: true },
  });
  if (existing) {
    return NextResponse.json(
      { error: "A run for this workflow is already in progress", runId: existing.id },
      { status: 409 }
    );
  }

  let graph: CanvasGraph;
  try {
    const parsed = JSON.parse(workflow.graph) as Partial<CanvasGraph>;
    graph = normalizeGraph({ nodes: parsed.nodes ?? [], edges: parsed.edges ?? [] });
  } catch {
    return NextResponse.json({ error: "graph corrupted" }, { status: 500 });
  }

  const executableNodes = graph.nodes.filter(
    (n): n is HttpCanvasNode => n.type === "http"
  );

  if (executableNodes.length === 0) {
    return NextResponse.json({ error: "workflow is empty" }, { status: 400 });
  }

  let order: string[];
  try {
    order = topoSort(executableNodes, graph.edges);
  } catch (e) {
    if (e instanceof CycleError) {
      return NextResponse.json(
        { error: e.message, cycleNodeIds: e.cycleNodeIds },
        { status: 400 }
      );
    }
    throw e;
  }

  // Load + decrypt all secrets for this workflow once up front. The map is
  // passed through every resolveRequest call below; an empty object is fine
  // when there are no secrets defined. Decryption can throw if a secret's
  // ciphertext was tampered with (auth-tag mismatch) — surface that early
  // rather than mid-run, when a step is already in flight.
  const secretRows = await db.secret.findMany({
    where: { workflowId },
    select: { name: true, ciphertext: true, iv: true, authTag: true },
  });
  const secrets: Record<string, string> = {};
  try {
    for (const r of secretRows) {
      secrets[r.name] = decryptSecret({
        ciphertext: r.ciphertext,
        iv: r.iv,
        authTag: r.authTag,
      });
    }
  } catch {
    return NextResponse.json(
      { error: "Failed to decrypt secrets — has BETTER_AUTH_SECRET changed?" },
      { status: 500 }
    );
  }

  const run = await db.run.create({
    data: { workflowId, status: "running" },
  });

  // Best-effort prune — a transient DB error here shouldn't block the run.
  // The new row is the newest by startedAt and is therefore safe from the
  // delete window.
  await pruneOldRuns(workflowId).catch((e) => {
    console.error(`[prune] failed for workflow ${workflowId}:`, e);
  });

  const nodeMap = new Map<string, HttpCanvasNode>(
    executableNodes.map((n) => [n.id, n])
  );

  // req.signal aborts when the client disconnects (tab closed, fetch aborted,
  // navigation). We use it to:
  //   - cancel the in-flight HTTP call inside runHttpStep
  //   - mark the Run row as "cancelled" so it doesn't linger in "running"
  const runSignal = req.signal;

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: RunEvent) => {
        // Once the client is gone the stream is closed; ignore enqueue errors
        // rather than crashing the run loop before we can finalize the DB row.
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        } catch {
          /* stream closed — finalize via DB only */
        }
      };

      const runStartedAt = performance.now();
      let runStatus: "success" | "failed" | "cancelled" = "success";
      const ctx: ResolverContext = {};
      const sessions: Record<string, SessionSnapshot> = {};

      try {
        emit({ type: "run:start", runId: run.id, order });

        for (const nodeId of order) {
          const node = nodeMap.get(nodeId);
          if (!node) continue;

          if (runSignal.aborted) {
            runStatus = "cancelled";
            await db.stepResult.create({
              data: {
                runId: run.id,
                nodeId,
                status: "skipped",
                error: "Run cancelled",
              },
            });
            emit({ type: "step:skipped", nodeId, reason: "Run cancelled" });
            continue;
          }

          if (runStatus === "failed") {
            // Skip remaining nodes once a prior step has failed.
            await db.stepResult.create({
              data: {
                runId: run.id,
                nodeId,
                status: "skipped",
                error: "Upstream step failed",
              },
            });
            emit({
              type: "step:skipped",
              nodeId,
              reason: "Upstream step failed",
            });
            continue;
          }

          // Resolve {{...}} templates against successful upstream steps and
          // the workflow's secrets vault. Secret values land inside `resolved`
          // — we redact them out of any payload we're about to persist or
          // emit downstream.
          const { resolved, missing } = resolveRequest(node.data, ctx, secrets);
          const cookieHeaderKey = findHeaderKey(resolved.headers, "cookie");
          if (!cookieHeaderKey && node.data.sessionMode === "cookies") {
            const inherited = findNearestSessionSource(nodeId, graph.edges, sessions);
            const cookieHeader = inherited
              ? buildCookieHeader(inherited.cookies)
              : null;
            if (cookieHeader) resolved.headers.Cookie = cookieHeader;
          }

          const stepRow = await db.stepResult.create({
            data: {
              runId: run.id,
              nodeId,
              status: "running",
              startedAt: new Date(),
            },
          });
          emit({ type: "step:start", nodeId, stepId: stepRow.id });

          if (missing.length > 0) {
            const error =
              `Unresolved variable${missing.length > 1 ? "s" : ""}: ` +
              missing.map((m) => `{{ ${m} }}`).join(", ");
            const finishedAt = new Date();
            await db.stepResult.update({
              where: { id: stepRow.id },
              data: {
                status: "failed",
                request: JSON.stringify({
                  method: resolved.method,
                  url: node.data.url,
                  headers: node.data.headers,
                  body: node.data.body,
                }),
                error,
                finishedAt,
                durationMs: 0,
              },
            });
            emit({
              type: "step:end",
              nodeId,
              stepId: stepRow.id,
              status: "failed",
              durationMs: 0,
              httpStatus: null,
              error,
            });
            runStatus = "failed";
            continue;
          }

          const outcome = await runHttpStep(resolved, { signal: runSignal });
          const isHttpSuccess =
            outcome.response !== null &&
            outcome.response.status >= 200 &&
            outcome.response.status < 400;
          // If the client disconnected while the fetch was in flight the
          // outcome carries an abort error — surface that as a cancellation
          // rather than a generic failure.
          const wasCancelled =
            runSignal.aborted && !outcome.response;
          const stepStatus =
            wasCancelled
              ? "cancelled"
              : outcome.error || !outcome.response || !isHttpSuccess
                ? "failed"
                : "success";

          // Redact secret values out of both the request (where templates
          // resolved into headers/body/url) and the response (which can echo
          // an Authorization header back). The error string gets the same
          // treatment because some upstreams put auth context into error
          // messages.
          const requestJson = redactSecrets(JSON.stringify(outcome.request), secrets);
          const responseJson = outcome.response
            ? redactSecrets(JSON.stringify(outcome.response), secrets)
            : null;
          const errorRedacted = outcome.error
            ? redactSecrets(outcome.error, secrets)
            : outcome.error;

          await db.stepResult.update({
            where: { id: stepRow.id },
            data: {
              status: stepStatus,
              request: requestJson,
              response: responseJson,
              error: errorRedacted,
              startedAt: outcome.startedAt,
              finishedAt: outcome.finishedAt,
              durationMs: outcome.durationMs,
            },
          });

          if (stepStatus === "cancelled") {
            emit({ type: "step:skipped", nodeId, reason: "Run cancelled" });
          } else {
            emit({
              type: "step:end",
              nodeId,
              stepId: stepRow.id,
              status: stepStatus,
              durationMs: outcome.durationMs,
              httpStatus: outcome.response?.status ?? null,
              error: errorRedacted,
            });
          }

          if (stepStatus === "cancelled") {
            runStatus = "cancelled";
          } else if (stepStatus === "failed") {
            runStatus = "failed";
          } else if (outcome.response) {
            // Expose the outcome to downstream templates under both the
            // stable nodeId AND the user-editable slug. Tokens can be either
            // `{{n_xxx.body.id}}` (legacy) or `{{LoginAPI.body.id}}`. The
            // entries point at the same object, so a later edit to the slug
            // doesn't double-bill ctx.
            const entry = {
              status: outcome.response.status,
              statusText: outcome.response.statusText,
              body: outcome.response.body,
              headers: outcome.response.headers,
            };
            ctx[nodeId] = entry;
            if (node.data.slug && node.data.slug !== nodeId) {
              ctx[node.data.slug] = entry;
            }
            sessions[nodeId] = captureSession(outcome.response);
          }
        }

        const runDuration = Math.round(performance.now() - runStartedAt);
        await db.run.update({
          where: { id: run.id },
          data: { status: runStatus, finishedAt: new Date() },
        });
        emit({ type: "run:end", status: runStatus, durationMs: runDuration });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        emit({ type: "error", message });
        await db.run
          .update({
            where: { id: run.id },
            data: { status: "failed", finishedAt: new Date() },
          })
          .catch(() => undefined);
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}

function findHeaderKey(headers: Record<string, string>, key: string) {
  const lower = key.toLowerCase();
  return Object.keys(headers).find((k) => k.toLowerCase() === lower);
}
