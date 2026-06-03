"use client";

import type { RunEvent } from "@/lib/execution/events";
import { useCanvasStore, type StepDetails } from "@/stores/canvasStore";

type StepRecord = {
  id: string;
  nodeId: string;
  status: string;
  request: StepDetails["request"];
  response: StepDetails["response"];
  error: string | null;
  durationMs: number | null;
};

type RunFetchResponse = {
  id: string;
  status: string;
  steps: StepRecord[];
};

export async function runWorkflow(workflowId: string) {
  const store = useCanvasStore.getState();

  // Optimistically clear previous run badges
  store.resetRun();

  // Cancel handle: the AbortController is exposed on the store so the
  // RunButton (and the unmount cleanup) can stop a run in flight. Aborting
  // closes the streaming response, which fires req.signal on the server and
  // marks the Run row "cancelled" instead of leaving it stuck in "running".
  const controller = new AbortController();
  store.setRunCanceller(() => controller.abort());

  let resp: Response;
  try {
    resp = await fetch("/api/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workflowId }),
      signal: controller.signal,
    });
  } catch (err) {
    useCanvasStore.getState().setRunCanceller(null);
    if (controller.signal.aborted) {
      useCanvasStore.getState().endRun("cancelled");
      return;
    }
    throw err;
  }

  if (!resp.ok || !resp.body) {
    useCanvasStore.getState().setRunCanceller(null);
    const message = await extractRunStartError(resp);
    useCanvasStore.getState().setRunError(message);
    useCanvasStore.getState().endRun("failed");
    throw new Error(message);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let runId: string | null = null;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        let event: RunEvent;
        try {
          event = JSON.parse(line) as RunEvent;
        } catch {
          continue;
        }
        handleEvent(event);
        if (event.type === "run:start") runId = event.runId;
      }
    }
  } catch (err) {
    // Reader.read() rejects with AbortError when the controller fires.
    if (controller.signal.aborted) {
      useCanvasStore.getState().endRun("cancelled");
    } else {
      throw err;
    }
  } finally {
    useCanvasStore.getState().setRunCanceller(null);
  }

  // After the stream closes, pull full step details (request/response bodies)
  // for the Inspector. The DB has them; the stream didn't (too large).
  if (runId) {
    try {
      const detail = (await fetch(`/api/runs/${runId}`).then((r) =>
        r.json()
      )) as RunFetchResponse;
      const byNodeId: Record<string, StepDetails> = {};
      for (const s of detail.steps) {
        byNodeId[s.nodeId] = {
          status: s.status as StepDetails["status"],
          request: s.request,
          response: s.response,
          error: s.error,
          durationMs: s.durationMs,
        };
      }
      useCanvasStore.getState().setStepDetails(byNodeId);
    } catch {
      // Not fatal — node badges still reflect status.
    }
  }
}

// Maps the run-start API response to a user-facing message. The server
// returns `{ error, cycleNodeIds? }` on 400 (cycle, empty workflow) and
// `{ error, runId? }` on 409 (concurrent run). Falls back to raw text for
// unexpected shapes so we never display "undefined" to the user.
async function extractRunStartError(resp: Response): Promise<string> {
  let payload: unknown = null;
  try {
    payload = await resp.json();
  } catch {
    try {
      const text = await resp.text();
      if (text) return text;
    } catch {
      /* empty body */
    }
  }
  const body = payload as
    | { error?: string; cycleNodeIds?: string[] }
    | null;
  const base = body?.error ?? `Run failed to start (${resp.status})`;
  if (resp.status === 400 && body?.cycleNodeIds?.length) {
    return `${base}: ${body.cycleNodeIds.join(" → ")}`;
  }
  if (resp.status === 409) {
    return base;
  }
  return base;
}

function handleEvent(event: RunEvent) {
  const store = useCanvasStore.getState();
  switch (event.type) {
    case "run:start":
      store.startRun(event.runId, event.order);
      break;
    case "step:start":
      store.setStepStatus(event.nodeId, "running");
      break;
    case "step:end":
      store.setStepStatus(event.nodeId, event.status, {
        durationMs: event.durationMs,
        httpStatus: event.httpStatus,
        error: event.error,
      });
      break;
    case "step:skipped":
      store.setStepStatus(event.nodeId, "skipped", { error: event.reason });
      break;
    case "run:end":
      store.endRun(event.status);
      break;
    case "error":
      store.endRun("failed");
      break;
  }
}
