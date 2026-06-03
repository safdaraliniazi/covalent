"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  ArrowLeft,
  FileJson,
  Loader2,
  Search,
  X,
} from "lucide-react";
import {
  previewOpenApiUrl,
  previewOpenApiSpec,
  importSelectedFromOpenApi,
} from "@/app/actions/workflows";
import type { EndpointInfo } from "@/lib/openapi/parse";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { MethodBadge } from "@/components/ui/MethodBadge";
import { cn } from "@/lib/utils";

// ─── Types ────────────────────────────────────────────────────────────────────

type InputTab = "url" | "paste";
type Step = "input" | "select";

interface Group {
  tag: string;
  endpoints: EndpointInfo[];
}

// ─── Small helpers ────────────────────────────────────────────────────────────

/** True if the endpoint matches a case-insensitive search string. */
function matchesFilter(ep: EndpointInfo, q: string): boolean {
  const s = q.toLowerCase();
  return (
    ep.path.toLowerCase().includes(s) ||
    ep.label.toLowerCase().includes(s) ||
    ep.method.toLowerCase().includes(s) ||
    ep.tags.some((t) => t.toLowerCase().includes(s))
  );
}

/** Group a list of endpoints by their first tag (or "General"). */
function buildGroups(endpoints: EndpointInfo[], filter: string): Group[] {
  const map = new Map<string, EndpointInfo[]>();
  for (const ep of endpoints) {
    if (filter && !matchesFilter(ep, filter)) continue;
    const tag = ep.tags[0] ?? "General";
    if (!map.has(tag)) map.set(tag, []);
    map.get(tag)!.push(ep);
  }
  return Array.from(map.entries()).map(([tag, endpoints]) => ({ tag, endpoints }));
}

// ─── Group header checkbox (supports indeterminate state) ─────────────────────

function GroupCheckbox({
  allSelected,
  someSelected,
  onChange,
}: {
  allSelected: boolean;
  someSelected: boolean;
  onChange: (checked: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.indeterminate = someSelected && !allSelected;
    }
  }, [allSelected, someSelected]);

  return (
    <input
      ref={ref}
      type="checkbox"
      checked={allSelected}
      onChange={(e) => onChange(e.target.checked)}
      className="h-3.5 w-3.5 cursor-pointer rounded border-border accent-accent"
    />
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export function ImportOpenApiButton() {
  // ── Dialog open/close ───────────────────────────────────────────────────────
  const [open, setOpen] = useState(false);

  // ── Step 1 — input ──────────────────────────────────────────────────────────
  const [step, setStep] = useState<Step>("input");
  const [inputTab, setInputTab] = useState<InputTab>("url");
  const [url, setUrl] = useState("");
  const [jsonText, setJsonText] = useState("");

  // ── Step 2 — selection ──────────────────────────────────────────────────────
  const [specTitle, setSpecTitle] = useState("");
  /** Raw spec JSON — stored so we can send it back for import without re-fetching. */
  const [rawSpec, setRawSpec] = useState("");
  const [allEndpoints, setAllEndpoints] = useState<EndpointInfo[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState("");

  // ── Shared ──────────────────────────────────────────────────────────────────
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const urlInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open && step === "input" && inputTab === "url") {
      setTimeout(() => urlInputRef.current?.focus(), 0);
    }
  }, [open, step, inputTab]);

  // Escape to close (but not while a transition is in flight).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") handleClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, isPending]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Derived: filtered + grouped endpoints ───────────────────────────────────
  const groups = useMemo(
    () => buildGroups(allEndpoints, filter),
    [allEndpoints, filter]
  );

  // IDs visible in the current filtered view.
  const visibleIds = useMemo(
    () => new Set(groups.flatMap((g) => g.endpoints.map((e) => e.id))),
    [groups]
  );

  const selectedCount = selectedIds.size;
  const totalCount = allEndpoints.length;

  // ── Handlers ────────────────────────────────────────────────────────────────

  function handleClose() {
    if (isPending) return;
    setOpen(false);
    // Reset everything a beat after close so the animation doesn't flicker.
    setTimeout(() => {
      setStep("input");
      setInputTab("url");
      setUrl("");
      setJsonText("");
      setSpecTitle("");
      setRawSpec("");
      setAllEndpoints([]);
      setSelectedIds(new Set());
      setFilter("");
      setError(null);
    }, 150);
  }

  /** Step 1 → Step 2: fetch/parse spec and go to selection screen. */
  function handlePreview() {
    setError(null);
    startTransition(async () => {
      try {
        if (inputTab === "url") {
          const { title, endpoints, rawSpec: rs } = await previewOpenApiUrl(url);
          setSpecTitle(title);
          setRawSpec(rs);
          setAllEndpoints(endpoints);
          setSelectedIds(new Set(endpoints.map((e) => e.id))); // select all by default
        } else {
          const { title, endpoints } = await previewOpenApiSpec(jsonText);
          setSpecTitle(title);
          setRawSpec(jsonText);
          setAllEndpoints(endpoints);
          setSelectedIds(new Set(endpoints.map((e) => e.id)));
        }
        setFilter("");
        setStep("select");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Preview failed.");
      }
    });
  }

  /** Step 2: import only the selected endpoints. */
  function handleImport() {
    setError(null);
    startTransition(async () => {
      try {
        await importSelectedFromOpenApi(rawSpec, Array.from(selectedIds));
        // On success the server redirects — this line is never reached.
      } catch (err) {
        setError(err instanceof Error ? err.message : "Import failed.");
      }
    });
  }

  // ── Selection toggles ────────────────────────────────────────────────────────

  function toggleEndpoint(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleGroup(groupEndpoints: EndpointInfo[], targetChecked: boolean) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const ep of groupEndpoints) {
        if (targetChecked) next.add(ep.id); else next.delete(ep.id);
      }
      return next;
    });
  }

  function selectAllVisible() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of visibleIds) next.add(id);
      return next;
    });
  }

  function clearAll() {
    setSelectedIds(new Set());
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <>
      {/* ── Trigger ── */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium transition-colors hover:bg-muted"
      >
        <FileJson size={16} />
        Import from OpenAPI
      </button>

      {/* ── Modal overlay ── */}
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={(e) => { if (e.target === e.currentTarget) handleClose(); }}
        >
          <div
            className={cn(
              "relative flex max-h-[90vh] w-full flex-col rounded-xl border border-border bg-background shadow-xl",
              step === "select" ? "max-w-2xl" : "max-w-lg"
            )}
          >
            {/* ── Header ── */}
            <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-4">
              <div className="flex items-center gap-3">
                {step === "select" && (
                  <button
                    type="button"
                    onClick={() => { setStep("input"); setError(null); }}
                    disabled={isPending}
                    className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
                    aria-label="Back"
                  >
                    <ArrowLeft size={15} />
                  </button>
                )}
                <div>
                  <h2 className="text-sm font-semibold">
                    {step === "input" ? "Import from OpenAPI" : specTitle}
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {step === "input"
                      ? "Supports OpenAPI 3.x and Swagger 2.x (JSON format)"
                      : `${totalCount} endpoint${totalCount !== 1 ? "s" : ""} found · ${selectedCount} selected`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleClose}
                disabled={isPending}
                className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            {/* ── Body ── */}
            {step === "input" ? (
              /* ────────────── STEP 1: Input ────────────── */
              <div className="px-5 py-5">
                {/* Tab bar */}
                <div className="mb-4 flex border-b border-border">
                  {(["url", "paste"] as InputTab[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => { setInputTab(t); setError(null); }}
                      className={cn(
                        "mr-4 pb-2.5 text-xs font-medium transition-colors",
                        inputTab === t
                          ? "border-b-2 border-accent text-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {t === "url" ? "From URL" : "Paste JSON"}
                    </button>
                  ))}
                </div>

                {inputTab === "url" ? (
                  <div className="space-y-3">
                    <label className="text-xs font-medium text-muted-foreground">
                      Spec URL
                    </label>
                    <Input
                      ref={urlInputRef}
                      type="url"
                      placeholder="http://localhost:8000/openapi.json"
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") handlePreview(); }}
                      disabled={isPending}
                    />
                    <p className="text-[11px] text-muted-foreground">
                      FastAPI →{" "}
                      <code className="rounded bg-muted px-1 py-0.5 font-mono">/openapi.json</code>
                      &nbsp;·&nbsp; Fastify →{" "}
                      <code className="rounded bg-muted px-1 py-0.5 font-mono">/documentation/json</code>
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Running locally?{" "}
                      <button
                        type="button"
                        className="text-accent underline-offset-2 hover:underline"
                        onClick={() => setInputTab("paste")}
                      >
                        Paste the JSON instead
                      </button>
                      {" "}— the server can only reach public URLs in production.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <label className="text-xs font-medium text-muted-foreground">
                      Paste the contents of{" "}
                      <code className="rounded bg-muted px-1 py-0.5 font-mono">/openapi.json</code>
                    </label>
                    <Textarea
                      placeholder='{ "openapi": "3.0.0", "paths": { ... } }'
                      value={jsonText}
                      onChange={(e) => setJsonText(e.target.value)}
                      disabled={isPending}
                      className="min-h-[160px] text-xs"
                    />
                  </div>
                )}

                {error && <ErrorBanner message={error} />}
              </div>
            ) : (
              /* ────────────── STEP 2: Select ────────────── */
              <div className="flex min-h-0 flex-1 flex-col">
                {/* Filter + bulk-action bar */}
                <div className="flex shrink-0 items-center gap-2 border-b border-border px-5 py-3">
                  <div className="relative flex-1">
                    <Search
                      size={13}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                    />
                    <Input
                      placeholder="Filter endpoints…"
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                      className="h-8 pl-8 text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={selectAllVisible}
                    className="shrink-0 rounded px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    onClick={clearAll}
                    className="shrink-0 rounded px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    Clear
                  </button>
                </div>

                {/* Endpoint list */}
                <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
                  {groups.length === 0 ? (
                    <p className="py-8 text-center text-xs text-muted-foreground">
                      No endpoints match "{filter}"
                    </p>
                  ) : (
                    <div className="space-y-4">
                      {groups.map((group) => {
                        const groupIds = group.endpoints.map((e) => e.id);
                        const allSelected = groupIds.every((id) => selectedIds.has(id));
                        const someSelected = groupIds.some((id) => selectedIds.has(id));

                        return (
                          <div key={group.tag}>
                            {/* Group header */}
                            <label className="mb-1.5 flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted/50">
                              <GroupCheckbox
                                allSelected={allSelected}
                                someSelected={someSelected}
                                onChange={(checked) => toggleGroup(group.endpoints, checked)}
                              />
                              <span className="text-xs font-semibold capitalize text-foreground">
                                {group.tag}
                              </span>
                              <span className="ml-auto text-[11px] text-muted-foreground">
                                {groupIds.filter((id) => selectedIds.has(id)).length} / {groupIds.length}
                              </span>
                            </label>

                            {/* Endpoints in group */}
                            <div className="space-y-px pl-2">
                              {group.endpoints.map((ep) => {
                                const checked = selectedIds.has(ep.id);
                                return (
                                  <label
                                    key={ep.id}
                                    className={cn(
                                      "flex cursor-pointer select-none items-center gap-3 rounded-md px-2 py-1.5 transition-colors hover:bg-muted/50",
                                      checked && "bg-muted/30"
                                    )}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleEndpoint(ep.id)}
                                      className="h-3.5 w-3.5 shrink-0 cursor-pointer rounded border-border accent-accent"
                                    />
                                    <MethodBadge method={ep.method} className="shrink-0" />
                                    <span className="flex-1 truncate font-mono text-[11px] text-muted-foreground">
                                      {ep.path}
                                    </span>
                                    <span className="truncate text-xs text-foreground/80 max-w-[180px]">
                                      {ep.label}
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {error && (
                  <div className="shrink-0 px-5 pb-2">
                    <ErrorBanner message={error} />
                  </div>
                )}
              </div>
            )}

            {/* ── Footer ── */}
            <div className="flex shrink-0 justify-end gap-2 border-t border-border px-5 py-4">
              <button
                type="button"
                onClick={handleClose}
                disabled={isPending}
                className="rounded-md border border-border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-muted disabled:opacity-40"
              >
                Cancel
              </button>

              {step === "input" ? (
                <button
                  type="button"
                  disabled={isPending || (inputTab === "url" ? !url.trim() : !jsonText.trim())}
                  onClick={handlePreview}
                  className="inline-flex items-center gap-2 rounded-md bg-foreground px-3 py-1.5 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-40"
                >
                  {isPending && <Loader2 size={13} className="animate-spin" />}
                  {isPending ? "Loading…" : "Preview →"}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isPending || selectedCount === 0}
                  onClick={handleImport}
                  className="inline-flex items-center gap-2 rounded-md bg-foreground px-3 py-1.5 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-40"
                >
                  {isPending && <Loader2 size={13} className="animate-spin" />}
                  {isPending
                    ? "Importing…"
                    : `Import ${selectedCount} endpoint${selectedCount !== 1 ? "s" : ""}`}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ─── Shared sub-component ─────────────────────────────────────────────────────

function ErrorBanner({ message }: { message: string }) {
  return (
    <p
      role="alert"
      className="mt-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-400"
    >
      {message}
    </p>
  );
}
