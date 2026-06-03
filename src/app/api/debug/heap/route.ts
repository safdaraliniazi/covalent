import { NextResponse } from "next/server";
import v8 from "node:v8";
import { mkdir } from "node:fs/promises";
import { PROFILE_DIR, heapSnapshotPath } from "@/lib/profile/paths";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Dev-only: writes a V8 heap snapshot to .dev-profile/heap-<timestamp>.heapsnapshot.
// Load it in Chrome DevTools → Memory → "Load" to inspect retained objects.
// Take two snapshots a few minutes apart and use the comparison view to see
// what grew. Forces a GC first (when --expose-gc is on) so transient
// allocations don't pollute the snapshot.
export async function GET(req: Request) {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ error: "dev only" }, { status: 404 });
  }

  const url = new URL(req.url);
  const label = url.searchParams.get("label") ?? undefined;

  await mkdir(PROFILE_DIR, { recursive: true });

  const maybeGc = (globalThis as { gc?: () => void }).gc;
  if (typeof maybeGc === "function") maybeGc();

  const filePath = heapSnapshotPath(label);
  const written = v8.writeHeapSnapshot(filePath);

  const m = process.memoryUsage();
  return NextResponse.json({
    file: written,
    memory: {
      rss: m.rss,
      heapUsed: m.heapUsed,
      heapTotal: m.heapTotal,
      external: m.external,
      arrayBuffers: m.arrayBuffers,
    },
  });
}
