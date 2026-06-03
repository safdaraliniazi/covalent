"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionOrNull } from "@/lib/dal";
import { listEndpoints, parseOpenApiSpec, type EndpointInfo } from "@/lib/openapi/parse";
import { assertSafeUrl } from "@/lib/execution/ssrfGuard";

// Every action in this file is a public-facing mutation surface (Next exposes
// server actions over POST). They MUST verify the session and the caller's
// ownership of the target workflow — the UI restricting access is not a
// security boundary. `assertOwner` is the choke point: a workflow that doesn't
// belong to the caller is reported as 404, not 403, so the action can't be
// used to probe for the existence of other users' IDs.

async function requireUserId() {
  const session = await getSessionOrNull();
  if (!session) throw new Error("Unauthorized");
  return session.user.id;
}

async function assertOwner(workflowId: string, userId: string) {
  const row = await db.workflow.findFirst({
    where: { id: workflowId, userId },
    select: { id: true },
  });
  if (!row) throw new Error("Workflow not found");
}

export async function createWorkflow(formData: FormData) {
  const userId = await requireUserId();
  const name = String(formData.get("name") ?? "").trim() || "Untitled workflow";
  const workflow = await db.workflow.create({ data: { name, userId } });
  revalidatePath("/dashboard");
  redirect(`/workflows/${workflow.id}`);
}

// Pre-built two-node workflow that chains two JSONPlaceholder calls — the
// second request uses {{FetchPost.body.userId}} from the first response.
// Requires no auth or setup, so new users can run it immediately.
// Note nodes are annotation-only: they render on the canvas but are skipped
// during execution.
const EXAMPLE_GRAPH = JSON.stringify({
  nodes: [
    {
      id: "ex1",
      type: "http",
      position: { x: 100, y: 180 },
      data: {
        label: "Fetch Post",
        slug: "FetchPost",
        method: "GET",
        url: "https://jsonplaceholder.typicode.com/posts/1",
        headers: [],
        body: "",
        sessionMode: "off",
      },
    },
    {
      id: "ex2",
      type: "http",
      position: { x: 500, y: 180 },
      data: {
        label: "Fetch Author",
        slug: "FetchAuthor",
        method: "GET",
        url: "https://jsonplaceholder.typicode.com/users/{{FetchPost.body.userId}}",
        headers: [],
        body: "",
        sessionMode: "off",
      },
    },
    {
      id: "ex_note1",
      type: "note",
      position: { x: 100, y: 60 },
      data: {
        content: "Step 1 — Click this node to open the Inspector on the right and see the full request.",
      },
    },
    {
      id: "ex_note2",
      type: "note",
      position: { x: 280, y: 310 },
      data: {
        content: "The arrow means Step 2 runs after Step 1 and can use its response data.",
      },
    },
    {
      id: "ex_note3",
      type: "note",
      position: { x: 500, y: 60 },
      data: {
        content: "{{FetchPost.body.userId}} — reads the userId field from Step 1's JSON response. Try selecting this node to see it in the URL.",
      },
    },
  ],
  edges: [{ id: "ex_e1", source: "ex1", target: "ex2" }],
});

export async function createExampleWorkflow() {
  const userId = await requireUserId();
  const workflow = await db.workflow.create({
    data: { name: "Example: Chain two API calls", graph: EXAMPLE_GRAPH, userId },
  });
  revalidatePath("/dashboard");
  redirect(`/workflows/${workflow.id}`);
}

export async function duplicateWorkflow(id: string) {
  const userId = await requireUserId();
  const workflow = await db.workflow.findFirst({ where: { id, userId } });
  if (!workflow) return;

  await db.workflow.create({
    data: {
      name: `${workflow.name} (copy)`,
      graph: workflow.graph,
      collection: workflow.collection,
      userId,
    },
  });

  revalidatePath("/dashboard");
}

export async function deleteWorkflow(id: string) {
  const userId = await requireUserId();
  await assertOwner(id, userId);
  await db.workflow.delete({ where: { id } });
  revalidatePath("/dashboard");
}

export async function renameWorkflow(id: string, name: string) {
  const userId = await requireUserId();
  await assertOwner(id, userId);
  const trimmed = name.trim();
  // Throwing — rather than silently no-op'ing — gives the editor's catch
  // path a chance to restore the previous name. A silent return looked like
  // success to the caller and left the optimistic UI ahead of the DB.
  if (!trimmed) {
    throw new Error("Workflow name cannot be empty");
  }
  await db.workflow.update({ where: { id }, data: { name: trimmed } });
  revalidatePath(`/workflows/${id}`);
  revalidatePath("/dashboard");
}

export async function saveGraph(id: string, graph: string) {
  const userId = await requireUserId();
  await assertOwner(id, userId);
  // graph is a JSON string of { nodes, edges } — caller serializes before sending
  await db.workflow.update({
    where: { id },
    data: { graph },
  });
}

// Portable JSON envelope for moving workflows between environments. Bumping
// the version is the contract — importers must refuse a payload they don't
// know how to read rather than guessing. Kept local because Next forbids
// non-function exports from "use server" files.
const WORKFLOW_EXPORT_VERSION = 1;

export async function exportWorkflow(id: string): Promise<string> {
  const userId = await requireUserId();
  const workflow = await db.workflow.findFirst({ where: { id, userId } });
  if (!workflow) throw new Error("Workflow not found");

  // Parse-then-restringify so the envelope is pretty-printed JSON, not a
  // single-line blob jammed into a field. Users will read this in editors
  // and diff tools.
  let graph: { nodes: unknown[]; edges: unknown[] };
  try {
    const parsed = JSON.parse(workflow.graph) as Partial<{
      nodes: unknown[];
      edges: unknown[];
    }>;
    graph = {
      nodes: Array.isArray(parsed.nodes) ? parsed.nodes : [],
      edges: Array.isArray(parsed.edges) ? parsed.edges : [],
    };
  } catch {
    throw new Error("Workflow graph is corrupted and cannot be exported");
  }

  return JSON.stringify(
    {
      schemaVersion: WORKFLOW_EXPORT_VERSION,
      exportedAt: new Date().toISOString(),
      name: workflow.name,
      graph,
    },
    null,
    2
  );
}

// Accept a JSON envelope produced by `exportWorkflow` and create a new
// workflow. We don't trust the payload — every field is validated and the
// graph is re-stringified from known-shape fields so an attacker can't
// stuff extra columns or executable strings into the row.
export async function importWorkflow(payload: string) {
  const userId = await requireUserId();
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload);
  } catch {
    throw new Error("Import file is not valid JSON");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Import file must be a JSON object");
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.schemaVersion !== WORKFLOW_EXPORT_VERSION) {
    throw new Error(
      `Unsupported schemaVersion: ${JSON.stringify(obj.schemaVersion)} (expected ${WORKFLOW_EXPORT_VERSION})`
    );
  }

  const rawName = typeof obj.name === "string" ? obj.name.trim() : "";
  const name = rawName || "Imported workflow";

  if (!obj.graph || typeof obj.graph !== "object" || Array.isArray(obj.graph)) {
    throw new Error("Import is missing a graph object");
  }
  const g = obj.graph as Record<string, unknown>;
  if (!Array.isArray(g.nodes) || !Array.isArray(g.edges)) {
    throw new Error("Graph must contain nodes[] and edges[] arrays");
  }

  // Re-serialize from the validated fields only. The editor's normalizeGraph
  // pass handles slug/header migration when the workflow is opened.
  const graphString = JSON.stringify({ nodes: g.nodes, edges: g.edges });

  const created = await db.workflow.create({
    data: { name, graph: graphString, userId },
  });

  revalidatePath("/dashboard");
  redirect(`/workflows/${created.id}`);
}

// ─── OpenAPI / Swagger importers ──────────────────────────────────────────────
//
// The import flow is two steps:
//   1. preview* actions  — validate + list endpoints, return to client for selection
//   2. importSelectedFromOpenApi — build nodes only for the chosen subset + redirect


// ── Step 1: preview ──────────────────────────────────────────────────────────

async function fetchAndValidateSpec(url: string): Promise<{ raw: unknown; rawSpec: string }> {
  const trimmed = url.trim();
  if (!trimmed) throw new Error("Please enter a URL.");

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`"${trimmed}" is not a valid URL.`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// and https:// URLs are supported.");
  }

  // SSRF guard — no-ops in development, active in production.
  await assertSafeUrl(trimmed);

  let rawSpec: string;
  let raw: unknown;
  try {
    const res = await fetch(trimmed, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Server returned ${res.status} ${res.statusText}.`);
    rawSpec = await res.text();
    raw = JSON.parse(rawSpec);
  } catch (err) {
    if (err instanceof Error) throw err;
    throw new Error("Failed to fetch the spec URL.");
  }

  return { raw, rawSpec };
}

/**
 * Fetch a spec from `url` and return the endpoint list for the selection UI.
 * Also returns the raw spec JSON string so the client can pass it back for import
 * without another network round-trip.
 */
export async function previewOpenApiUrl(
  url: string
): Promise<{ title: string; endpoints: EndpointInfo[]; rawSpec: string }> {
  await requireUserId();
  const { raw, rawSpec } = await fetchAndValidateSpec(url);
  const { title, endpoints } = listEndpoints(raw);
  return { title, endpoints, rawSpec };
}

/**
 * Parse a pasted JSON string and return the endpoint list for the selection UI.
 */
export async function previewOpenApiSpec(
  jsonString: string
): Promise<{ title: string; endpoints: EndpointInfo[] }> {
  await requireUserId();

  if (!jsonString.trim()) throw new Error("Please paste a JSON spec.");

  let raw: unknown;
  try {
    raw = JSON.parse(jsonString);
  } catch {
    throw new Error(
      "The pasted text is not valid JSON. " +
        "Make sure you copied the full contents of /openapi.json."
    );
  }

  return listEndpoints(raw);
}

// ── Step 2: import ───────────────────────────────────────────────────────────

/**
 * Build a workflow from a previously-previewed spec, including only the
 * endpoints the user selected. Redirects to the new workflow on success.
 *
 * @param rawSpec     - The raw JSON string of the spec (returned by preview*).
 * @param selectedIds - The `id` values of the endpoints to include.
 */
export async function importSelectedFromOpenApi(
  rawSpec: string,
  selectedIds: string[]
): Promise<void> {
  const userId = await requireUserId();

  if (!selectedIds.length) throw new Error("Please select at least one endpoint.");

  let raw: unknown;
  try {
    raw = JSON.parse(rawSpec);
  } catch {
    throw new Error("Spec data is corrupted — please start the import again.");
  }

  const { title, graph } = parseOpenApiSpec(raw, new Set(selectedIds));
  const graphString = JSON.stringify(graph);

  const created = await db.workflow.create({
    data: { name: title, graph: graphString, collection: rawSpec, userId },
  });

  revalidatePath("/dashboard");
  redirect(`/workflows/${created.id}`);
}
