import { db } from "@/lib/db";
import { createWorkflow, createExampleWorkflow } from "@/app/actions/workflows";
import { Plus, Workflow as WorkflowIcon, Zap } from "lucide-react";
import { WorkflowCard } from "@/components/home/WorkflowCard";
import { FloatingWords } from "@/components/home/FloatingWords";
import { AcrosticTagline } from "@/components/home/AcrosticTagline";
import { CovalentBackground } from "@/components/home/CovalentBackground";
import { ImportWorkflowButton } from "@/components/home/ImportWorkflowButton";
import { ImportOpenApiButton } from "@/components/home/ImportOpenApiButton";
import { requireSession } from "@/lib/dal";
import { UserMenu } from "@/components/auth/UserMenu";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const session = await requireSession();
  const workflows = await db.workflow.findMany({
    where: { userId: session.user.id },
    orderBy: { updatedAt: "desc" },
    take: 50,
  });

  return (
    <main className="relative flex flex-1 flex-col">
      <CovalentBackground />
      <FloatingWords />
      <header className="border-b border-border px-8 py-6">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-white">
              <WorkflowIcon size={18} />
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight">
                <AcrosticTagline />
              </h1>
            </div>
          </div>
          <UserMenu
            name={session.user.name ?? ""}
            email={session.user.email}
            image={session.user.image}
          />
        </div>
      </header>

      <section className="mx-auto w-full max-w-5xl flex-1 px-8 py-10">
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
            Workflows
          </h2>
          <div className="flex items-center gap-2">
            <ImportWorkflowButton />
            <ImportOpenApiButton />
            <form action={createWorkflow}>
              <input type="hidden" name="name" value="Untitled workflow" />
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-md bg-foreground px-3 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90"
              >
                <Plus size={16} /> New workflow
              </button>
            </form>
          </div>
        </div>

        {workflows.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-16 text-center">
            <WorkflowIcon
              size={32}
              className="mb-3 text-muted-foreground"
              strokeWidth={1.5}
            />
            <p className="text-sm font-medium">No workflows yet</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Chain API calls together — pass data from one response into the next request.
            </p>
            <div className="mt-5 flex items-center gap-3">
              <form action={createExampleWorkflow}>
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-md bg-foreground px-3 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90"
                >
                  <Zap size={15} /> Try an example
                </button>
              </form>
              <form action={createWorkflow}>
                <input type="hidden" name="name" value="Untitled workflow" />
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium transition-colors hover:bg-muted"
                >
                  <Plus size={15} /> Start from scratch
                </button>
              </form>
            </div>
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {workflows.map((w) => (
              <li key={w.id}>
                <WorkflowCard
                  id={w.id}
                  name={w.name}
                  updatedAt={w.updatedAt.toISOString()}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
