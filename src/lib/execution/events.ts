export type RunEvent =
  | { type: "run:start"; runId: string; order: string[] }
  | { type: "step:start"; nodeId: string; stepId: string }
  | {
      type: "step:end";
      nodeId: string;
      stepId: string;
      status: "success" | "failed";
      durationMs: number;
      httpStatus: number | null;
      error: string | null;
    }
  | {
      type: "step:skipped";
      nodeId: string;
      reason: string;
    }
  | {
      type: "run:end";
      status: "success" | "failed" | "cancelled";
      durationMs: number;
    }
  | { type: "error"; message: string };
