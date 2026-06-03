// Node-only boot hooks. instrumentation.ts dispatches to this file via
// require() so Turbopack's static analyzer doesn't try to compile the
// node:fs / @prisma/client imports against the Edge runtime.
import { mkdir, appendFile } from "node:fs/promises";
import { PROFILE_DIR, MEMORY_LOG } from "./lib/profile/paths";
import { db } from "./lib/db";

// A Run row stays "running" only until the request handler that created it
// transitions it to success/failed/cancelled. If the process is killed mid-run
// (crash, OOM, redeploy, SIGKILL), neither the normal path nor the catch
// inside /api/runs/route.ts gets to run, and the row is stuck — the 409 guard
// in POST /api/runs would then refuse every subsequent run for that workflow.
//
// Anything still "running" at boot is by definition orphaned from a prior
// process (single-process SQLite app), so we can safely mark it cancelled.
// StepResult rows get the same treatment so the inspector doesn't show a
// stuck spinner for a step that will never finish.
export async function reconcileStaleRuns() {
  const finishedAt = new Date();
  const [runs, steps] = await Promise.all([
    db.run.updateMany({
      where: { status: "running" },
      data: { status: "cancelled", finishedAt },
    }),
    db.stepResult.updateMany({
      where: { status: "running" },
      data: { status: "cancelled", finishedAt },
    }),
  ]);
  if (runs.count > 0 || steps.count > 0) {
    console.log(
      `[reconcile] marked ${runs.count} run(s) and ${steps.count} step(s) cancelled (orphaned at boot)`
    );
  }
}

export async function startMemoryProbe() {
  if (process.env.NODE_ENV !== "development") return;

  await mkdir(PROFILE_DIR, { recursive: true });

  const fmt = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)}MB`;
  const start = Date.now();

  const writeLine = async (tag: string) => {
    const m = process.memoryUsage();
    const elapsedMin = ((Date.now() - start) / 60_000).toFixed(2);
    const line =
      `${new Date().toISOString()} t+${elapsedMin}m ${tag} ` +
      `rss=${fmt(m.rss)} heapUsed=${fmt(m.heapUsed)} heapTotal=${fmt(m.heapTotal)} ` +
      `external=${fmt(m.external)} arrayBuffers=${fmt(m.arrayBuffers)}\n`;
    try {
      await appendFile(MEMORY_LOG, line);
    } catch {
      // best-effort — never crash the dev server because of a probe write.
    }
  };

  await writeLine("boot");
  const handle = setInterval(() => {
    void writeLine("tick");
  }, 60_000);
  handle.unref?.();
}
