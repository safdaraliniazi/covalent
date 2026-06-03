import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Monitor } from "lucide-react";
import { db } from "@/lib/db";
import { WorkflowEditor } from "@/components/canvas/WorkflowEditor";
import { normalizeGraph, type CanvasGraph } from "@/components/canvas/types";
import { requireSession } from "@/lib/dal";

export const dynamic = "force-dynamic";

export default async function WorkflowPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession();
  const { id } = await params;
  // Scope the lookup by userId so foreign workflows are 404, not 403 — that
  // avoids leaking the existence of other users' IDs through the response.
  const workflow = await db.workflow.findFirst({
    where: { id, userId: session.user.id },
  });
  if (!workflow) notFound();

  let graph: CanvasGraph = { nodes: [], edges: [] };
  try {
    const parsed = JSON.parse(workflow.graph) as Partial<CanvasGraph>;
    graph = normalizeGraph({
      nodes: parsed.nodes ?? [],
      edges: parsed.edges ?? [],
    });
  } catch {
    // corrupted graph string — fall back to empty
  }

  // The editor is desktop-only by design: three-column layout, drag-to-canvas,
  // and a draggable Inspector divider don't translate to a phone screen. Show
  // a "use desktop" interstitial below the md breakpoint instead of letting
  // the layout collapse into something unusable. We still render the editor
  // in the DOM (with `hidden md:flex`) so a desktop resize from a small
  // window doesn't require a navigation to mount it.
  return (
    <>
      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-12 text-center md:hidden">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Monitor size={22} strokeWidth={1.5} />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-base font-semibold">Open on a desktop</h1>
          <p className="max-w-sm text-sm text-muted-foreground">
            The workflow editor needs more screen than a phone offers. Reopen
            this URL on a desktop browser to keep going.
          </p>
        </div>
        <Link
          href="/dashboard"
          className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft size={14} /> Back to workflows
        </Link>
      </div>

      <div className="hidden flex-1 md:flex md:flex-col">
        <WorkflowEditor
          workflowId={workflow.id}
          workflowName={workflow.name}
          initialGraph={graph}
          collection={workflow.collection}
        />
      </div>
    </>
  );
}
