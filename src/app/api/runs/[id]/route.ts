import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionOrNull } from "@/lib/dal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSessionOrNull();
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  // Filter the Run lookup through the workflow's ownership in one query so a
  // foreign run id returns 404 without a second round-trip.
  const run = await db.run.findFirst({
    where: { id, workflow: { userId: session.user.id } },
    include: {
      steps: { orderBy: { startedAt: "asc" } },
    },
  });
  if (!run) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  return NextResponse.json({
    id: run.id,
    workflowId: run.workflowId,
    status: run.status,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    steps: run.steps.map((s) => ({
      id: s.id,
      nodeId: s.nodeId,
      status: s.status,
      request: s.request ? safeJSON(s.request) : null,
      response: s.response ? safeJSON(s.response) : null,
      error: s.error,
      startedAt: s.startedAt,
      finishedAt: s.finishedAt,
      durationMs: s.durationMs,
    })),
  });
}

function safeJSON(value: string) {
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}
