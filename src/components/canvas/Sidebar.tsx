"use client";

import { useMemo, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Globe,
  GripVertical,
  Plus,
  Search,
} from "lucide-react";
import { listEndpoints, parseOpenApiSpec, type EndpointInfo } from "@/lib/openapi/parse";
import { MethodBadge } from "@/components/ui/MethodBadge";
import { useCanvasStore } from "@/stores/canvasStore";

type Props = {
  collection?: string | null;
};

export function Sidebar({ collection }: Props) {
  const [tab, setTab] = useState<"nodes" | "collection">(
    collection ? "collection" : "nodes"
  );
  const [search, setSearch] = useState("");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const addEndpointNode = useCanvasStore((s) => s.addEndpointNode);

  const { raw, endpoints, title } = useMemo(() => {
    if (!collection) return { raw: null, endpoints: [] as EndpointInfo[], title: "" };
    try {
      const parsed = JSON.parse(collection) as unknown;
      const { title, endpoints } = listEndpoints(parsed);
      return { raw: parsed, endpoints, title };
    } catch {
      return { raw: null, endpoints: [] as EndpointInfo[], title: "" };
    }
  }, [collection]);

  const filtered = useMemo(() => {
    if (!search.trim()) return endpoints;
    const q = search.toLowerCase();
    return endpoints.filter(
      (e) =>
        e.label.toLowerCase().includes(q) ||
        e.path.toLowerCase().includes(q) ||
        e.method.toLowerCase().includes(q)
    );
  }, [endpoints, search]);

  const groups = useMemo(() => {
    const map = new Map<string, EndpointInfo[]>();
    for (const ep of filtered) {
      const tag = ep.tags[0] ?? "General";
      if (!map.has(tag)) map.set(tag, []);
      map.get(tag)!.push(ep);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const handleAdd = (endpoint: EndpointInfo) => {
    if (!raw) return;
    try {
      const result = parseOpenApiSpec(raw, new Set([endpoint.id]));
      const first = result.graph.nodes[0];
      if (first?.type === "http") addEndpointNode(first.data);
    } catch {
      // ignore
    }
  };

  const onDragStart = (e: React.DragEvent<HTMLDivElement>) => {
    e.dataTransfer.setData("application/covalent-node", "http");
    e.dataTransfer.effectAllowed = "move";
  };

  const toggleGroup = (tag: string) =>
    setCollapsed((p) => ({ ...p, [tag]: !p[tag] }));

  return (
    <aside className="flex w-56 flex-col border-r border-border bg-background">
      {/* Tab bar */}
      <div className="flex shrink-0 border-b border-border">
        <button
          type="button"
          onClick={() => setTab("nodes")}
          className={`flex-1 py-2.5 text-xs font-medium transition-colors ${
            tab === "nodes"
              ? "border-b-2 border-foreground text-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Nodes
        </button>
        {collection && (
          <button
            type="button"
            onClick={() => setTab("collection")}
            className={`flex-1 py-2.5 text-xs font-medium transition-colors ${
              tab === "collection"
                ? "border-b-2 border-foreground text-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Collection
            {endpoints.length > 0 && (
              <span className="ml-1 rounded-full bg-muted px-1 text-[10px] text-muted-foreground">
                {endpoints.length}
              </span>
            )}
          </button>
        )}
      </div>

      {tab === "nodes" ? (
        <>
          <div className="flex-1 p-3">
            <div
              draggable
              onDragStart={onDragStart}
              className="group flex cursor-grab items-center gap-2 rounded-lg border border-border bg-background p-2 transition-colors hover:border-foreground/30 active:cursor-grabbing"
            >
              <GripVertical
                size={14}
                className="text-muted-foreground/60 group-hover:text-muted-foreground"
              />
              <div className="flex h-7 w-7 items-center justify-center rounded-md bg-accent/15 text-accent">
                <Globe size={14} />
              </div>
              <div className="flex-1">
                <div className="text-xs font-medium">HTTP Request</div>
                <div className="text-[10px] text-muted-foreground">Call any API</div>
              </div>
            </div>
          </div>
          <div className="shrink-0 border-t border-border px-4 py-3">
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Drag onto the canvas. Connect outputs to feed the next step.
            </p>
          </div>
        </>
      ) : (
        <>
          {/* Search */}
          <div className="shrink-0 border-b border-border p-2">
            <div className="relative">
              <Search
                size={11}
                className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search endpoints…"
                className="w-full rounded-md border border-border bg-muted/30 py-1.5 pl-6 pr-2 text-[11px] outline-none placeholder:text-muted-foreground focus:border-foreground/30"
              />
            </div>
          </div>

          {/* API title */}
          {title && (
            <div className="shrink-0 border-b border-border px-3 py-2">
              <div className="flex items-center gap-1.5">
                <BookOpen size={11} className="shrink-0 text-muted-foreground" />
                <span className="truncate text-[10px] text-muted-foreground">
                  {title}
                </span>
              </div>
            </div>
          )}

          {/* Endpoint list — stopPropagation prevents wheel events reaching React Flow */}
          <div
            className="flex-1 overflow-y-auto"
            onWheel={(e) => e.stopPropagation()}
          >
            {groups.length === 0 ? (
              <p className="px-4 py-6 text-center text-[11px] text-muted-foreground">
                No endpoints found
              </p>
            ) : (
              groups.map(([tag, eps], idx) => {
                const isCollapsed = collapsed[tag] ?? idx !== 0;
                return (
                  <div key={tag}>
                    <button
                      type="button"
                      onClick={() => toggleGroup(tag)}
                      className="flex w-full items-center gap-1.5 px-3 py-1.5 text-left hover:bg-muted/50"
                    >
                      {isCollapsed ? (
                        <ChevronRight size={11} className="shrink-0 text-muted-foreground" />
                      ) : (
                        <ChevronDown size={11} className="shrink-0 text-muted-foreground" />
                      )}
                      <span className="flex-1 truncate text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {tag}
                      </span>
                      <span className="text-[9px] text-muted-foreground/50">
                        {eps.length}
                      </span>
                    </button>

                    {!isCollapsed &&
                      eps.map((ep) => (
                        <div
                          key={ep.id}
                          className="group flex items-center gap-1.5 px-3 py-1.5 hover:bg-muted/30"
                        >
                          <MethodBadge method={ep.method} className="shrink-0" />
                          <span
                            className="flex-1 truncate text-[10px] text-muted-foreground group-hover:text-foreground"
                            title={ep.label}
                          >
                            {ep.label}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleAdd(ep)}
                            title="Add to canvas"
                            className="shrink-0 rounded p-0.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:bg-muted hover:text-foreground"
                          >
                            <Plus size={12} />
                          </button>
                        </div>
                      ))}
                  </div>
                );
              })
            )}
          </div>
        </>
      )}
    </aside>
  );
}
