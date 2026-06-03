// Dispatcher only. The actual probe lives in ./instrumentation-node so
// Turbopack's static analyzer never tries to compile node:fs imports for
// the Edge runtime. Per Next.js docs:
//   https://nextjs.org/docs/app/api-reference/file-conventions/instrumentation
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const mod = (await import("./instrumentation-node")) as {
    startMemoryProbe: () => Promise<void>;
    reconcileStaleRuns: () => Promise<void>;
  };
  // Reconcile before serving traffic so the first POST /api/runs after a
  // crash doesn't 409 against an orphaned "running" row.
  await mod.reconcileStaleRuns();
  await mod.startMemoryProbe();
}
