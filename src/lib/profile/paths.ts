import path from "node:path";

export const PROFILE_DIR = path.join(process.cwd(), ".dev-profile");
export const MEMORY_LOG = path.join(PROFILE_DIR, "memory.log");
export const PRISMA_LOG = path.join(PROFILE_DIR, "prisma.log");

export const heapSnapshotPath = (label?: string) => {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const tag = label ? `-${label.replace(/[^a-z0-9-]/gi, "")}` : "";
  return path.join(PROFILE_DIR, `heap-${stamp}${tag}.heapsnapshot`);
};
