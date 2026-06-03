"use client";

import { useCanvasStore, type StepDetails, type StepStatus } from "@/stores/canvasStore";

export type RunSummary = {
  id: string;
  status: string;
  startedAt: string;
  finishedAt: string | null;
};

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
  workflowId: string;
  status: string;
  steps: StepRecord[];
};

export async function fetchRunHistory(workflowId: string): Promise<RunSummary[]> {
  const resp = await fetch(
    `/api/runs?workflowId=${encodeURIComponent(workflowId)}`,
    { cache: "no-store" }
  );
  if (!resp.ok) {
    throw new Error(`Failed to load run history (${resp.status})`);
  }
  const json = (await resp.json()) as { runs: RunSummary[] };
  return json.runs;
}

// Load a historical run into the canvas store so node pills and the inspector
// reflect what happened — same payload shape that runWorkflow uses after the
// live stream closes, just without re-streaming events.
export async function loadHistoricalRun(runId: string): Promise<void> {
  const resp = await fetch(`/api/runs/${runId}`, { cache: "no-store" });
  if (!resp.ok) {
    throw new Error(`Failed to load run (${resp.status})`);
  }
  const detail = (await resp.json()) as RunFetchResponse;

  const statusByNode: Record<string, StepStatus> = {};
  const durationByNode: Record<string, number> = {};
  const httpByNode: Record<string, number> = {};
  const errorByNode: Record<string, string> = {};
  const detailsByNode: Record<string, StepDetails> = {};

  for (const s of detail.steps) {
    const status = s.status as StepStatus;
    statusByNode[s.nodeId] = status;
    if (s.durationMs !== null) durationByNode[s.nodeId] = s.durationMs;
    if (s.response?.status !== undefined) {
      httpByNode[s.nodeId] = s.response.status;
    }
    if (s.error) errorByNode[s.nodeId] = s.error;
    detailsByNode[s.nodeId] = {
      status,
      request: s.request,
      response: s.response,
      error: s.error,
      durationMs: s.durationMs,
    };
  }

  useCanvasStore.getState().applyHistoricalRun({
    runId: detail.id,
    runStatus: detail.status,
    statusByNode,
    durationByNode,
    httpByNode,
    errorByNode,
    detailsByNode,
  });
}
