"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  Braces,
  ChevronDown,
  ChevronRight,
  Cookie,
  FileJson,
  Hash,
  KeyRound,
  ListTree,
  Search,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useCanvasStore } from "@/stores/canvasStore";
import { MethodBadge } from "@/components/ui/MethodBadge";
import { isHttpNode } from "@/components/canvas/types";
import {
  filterCandidates,
  groupVariableCandidates,
  type CandidateGroup,
  type CandidateSection,
  type VariableCandidate,
} from "./variableCandidates";

type TextTarget = HTMLInputElement | HTMLTextAreaElement;

type Props = {
  /** Ref to the input/textarea the picker should write into. */
  targetRef: RefObject<TextTarget | null>;
};

export function VariablePicker({ targetRef }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const nodes = useCanvasStore((s) => s.nodes);
  const selectedNodeId = useCanvasStore((s) => s.selectedNodeId);
  const lastSteps = useCanvasStore((s) => s.lastSteps);
  const secretNames = useCanvasStore((s) => s.secretNames);

  const groups = useMemo(
    () => groupVariableCandidates(nodes, lastSteps, selectedNodeId),
    [nodes, lastSteps, selectedNodeId]
  );

  // When a query is active, flatten + rank cross-request matches so a user
  // searching for "token" sees every node's matching paths together.
  const flatMatches = useMemo(() => {
    if (!query.trim()) return null;
    const all = groups.flatMap((g) => g.candidates);
    return filterCandidates(all, query.trim(), 80);
  }, [groups, query]);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const insert = (candidate: VariableCandidate) => {
    const el = targetRef.current;
    if (!el) return;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const token = `{{${candidate.path}}}`;
    const next = el.value.slice(0, start) + token + el.value.slice(end);

    // Native setter so React's onChange path fires.
    const proto =
      el.tagName === "TEXTAREA"
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    setter?.call(el, next);
    el.dispatchEvent(new Event("input", { bubbles: true }));

    const cursor = start + token.length;
    el.setSelectionRange(cursor, cursor);
    el.focus();
    setOpen(false);
    setQuery("");
  };

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Insert variable"
        title="Insert variable from a previous response"
        className={cn(
          "inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors",
          "hover:bg-muted hover:text-foreground",
          open && "bg-muted text-foreground"
        )}
      >
        <Braces size={13} />
      </button>

      {open && (
        <div
          role="dialog"
          className="absolute right-0 z-50 mt-1 w-96 origin-top-right overflow-hidden rounded-lg border border-border bg-background shadow-lg"
        >
          <header className="border-b border-border px-3 py-2">
            <div className="flex items-center gap-2">
              <Search size={12} className="text-muted-foreground" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search requests or fields…"
                className="w-full bg-transparent text-xs outline-none placeholder:text-muted-foreground"
              />
            </div>
            <p className="mt-1 text-[10px] text-muted-foreground">
              Click a field to insert {"{{Request.path}}"} at cursor.
            </p>
          </header>

          <div className="max-h-96 overflow-y-auto p-1">
            <SecretsSection
              names={secretNames}
              query={query.trim()}
              onPick={(name) =>
                insert({
                  nodeId: "__secrets__",
                  slug: "secrets",
                  label: "Secrets",
                  path: `secrets.${name}`,
                  trailing: name,
                  section: "body",
                  preview: "",
                })
              }
            />
            {groups.length === 0 ? (
              secretNames.length === 0 ? (
                <EmptyState message="No other requests on this canvas yet." />
              ) : null
            ) : flatMatches !== null ? (
              <SearchResults
                candidates={flatMatches}
                groups={groups}
                onPick={insert}
              />
            ) : (
              groups.map((g) => (
                <GroupView
                  key={g.nodeId}
                  group={g}
                  methodForNode={methodOf(nodes, g.nodeId)}
                  onPick={insert}
                />
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function methodOf(
  nodes: ReturnType<typeof useCanvasStore.getState>["nodes"],
  nodeId: string
): "GET" | "POST" | "PUT" | "PATCH" | "DELETE" {
  const n = nodes.find((n) => n.id === nodeId);
  return n && isHttpNode(n) ? n.data.method : "GET";
}

function SearchResults({
  candidates,
  groups,
  onPick,
}: {
  candidates: VariableCandidate[];
  groups: CandidateGroup[];
  onPick: (c: VariableCandidate) => void;
}) {
  if (candidates.length === 0) {
    return <EmptyState message="No matches. Try a different search." />;
  }
  const labelByNode = new Map(groups.map((g) => [g.nodeId, g.label]));
  return (
    <div className="space-y-0.5">
      {candidates.map((c) => (
        <button
          key={`${c.nodeId}:${c.path}`}
          type="button"
          onClick={() => onPick(c)}
          className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-muted"
        >
          <SectionIcon section={c.section} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs">
              <span className="text-muted-foreground">
                {labelByNode.get(c.nodeId) ?? c.label}
              </span>
              <span className="text-muted-foreground"> → </span>
              <span className="font-mono">{c.trailing}</span>
            </div>
            <div className="truncate font-mono text-[10px] text-muted-foreground">
              {`{{${c.path}}}`}
            </div>
          </div>
          {c.preview && (
            <span className="ml-auto shrink-0 truncate font-mono text-[10px] text-muted-foreground">
              {c.preview}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

function GroupView({
  group,
  methodForNode,
  onPick,
}: {
  group: CandidateGroup;
  methodForNode: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  onPick: (c: VariableCandidate) => void;
}) {
  const [open, setOpen] = useState(group.hasResponse);
  const sections = useMemo(() => splitBySection(group.candidates), [group]);

  return (
    <div className="mb-1 rounded border border-transparent hover:border-border/60">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-muted"
      >
        {open ? (
          <ChevronDown size={11} className="shrink-0 text-muted-foreground" />
        ) : (
          <ChevronRight size={11} className="shrink-0 text-muted-foreground" />
        )}
        <MethodBadge method={methodForNode} />
        <span className="truncate text-xs font-medium">{group.label}</span>
        <span className="ml-auto shrink-0 truncate font-mono text-[10px] text-muted-foreground">
          {`{{${group.slug}}}`}
        </span>
      </button>

      {open && (
        <div className="space-y-1 px-2 pb-2">
          {!group.hasResponse && (
            <p className="rounded bg-muted/60 px-2 py-1 text-[10px] text-muted-foreground">
              Run the workflow once to browse this response.
            </p>
          )}
          {(["body", "headers", "cookies", "status"] as const).map((sec) => {
            const list = sections[sec];
            if (!list || list.length === 0) return null;
            return (
              <SectionGroup
                key={sec}
                section={sec}
                candidates={list}
                onPick={onPick}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

function SectionGroup({
  section,
  candidates,
  onPick,
}: {
  section: CandidateSection;
  candidates: VariableCandidate[];
  onPick: (c: VariableCandidate) => void;
}) {
  const [open, setOpen] = useState(section === "body");
  return (
    <div className="rounded">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left hover:bg-muted"
      >
        {open ? (
          <ChevronDown size={10} className="text-muted-foreground" />
        ) : (
          <ChevronRight size={10} className="text-muted-foreground" />
        )}
        <SectionIcon section={section} />
        <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          {sectionLabel(section)}
        </span>
        <span className="ml-auto text-[10px] text-muted-foreground">
          {candidates.length}
        </span>
      </button>
      {open && (
        <ul className="ml-3 border-l border-border/60 pl-1">
          {candidates.map((c) => (
            <li key={c.path}>
              <button
                type="button"
                onClick={() => onPick(c)}
                className="group flex w-full items-center gap-2 rounded px-1.5 py-0.5 text-left hover:bg-accent/10"
                title={`Insert {{${c.path}}}`}
              >
                <span className="truncate font-mono text-[11px]">
                  {c.trailing.replace(/^(body|headers|status|statusText|cookies)\.?/, "") || c.trailing}
                </span>
                {c.preview && (
                  <span className="ml-auto shrink-0 truncate font-mono text-[10px] text-muted-foreground group-hover:text-foreground">
                    {c.preview}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SectionIcon({ section }: { section: CandidateSection }) {
  if (section === "body") return <FileJson size={11} className="text-muted-foreground" />;
  if (section === "headers") return <ListTree size={11} className="text-muted-foreground" />;
  if (section === "cookies") return <Cookie size={11} className="text-muted-foreground" />;
  return <Hash size={11} className="text-muted-foreground" />;
}

function sectionLabel(section: CandidateSection) {
  if (section === "body") return "Body";
  if (section === "headers") return "Headers";
  if (section === "cookies") return "Cookies";
  return "Status";
}

function splitBySection(
  candidates: VariableCandidate[]
): Record<CandidateSection, VariableCandidate[]> {
  const out: Record<CandidateSection, VariableCandidate[]> = {
    body: [],
    headers: [],
    cookies: [],
    status: [],
  };
  for (const c of candidates) out[c.section].push(c);
  return out;
}

function SecretsSection({
  names,
  query,
  onPick,
}: {
  names: string[];
  query: string;
  onPick: (name: string) => void;
}) {
  // Render nothing rather than an empty header when the workflow has no
  // secrets yet. Keeps the dropdown noise-free for users who don't use them.
  if (names.length === 0) return null;
  const filtered = query
    ? names.filter((n) => n.toLowerCase().includes(query.toLowerCase()))
    : names;
  if (filtered.length === 0) return null;
  return (
    <div className="mb-1 rounded border border-transparent">
      <div className="flex items-center gap-2 px-2 py-1.5">
        <KeyRound size={11} className="text-muted-foreground" />
        <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          Secrets
        </span>
        <span className="ml-auto text-[10px] text-muted-foreground">
          {filtered.length}
        </span>
      </div>
      <ul className="ml-3 border-l border-border/60 pl-1">
        {filtered.map((name) => (
          <li key={name}>
            <button
              type="button"
              onClick={() => onPick(name)}
              className="group flex w-full items-center gap-2 rounded px-1.5 py-0.5 text-left hover:bg-accent/10"
              title={`Insert {{secrets.${name}}}`}
            >
              <span className="truncate font-mono text-[11px]">{name}</span>
              <span className="ml-auto shrink-0 truncate font-mono text-[10px] text-muted-foreground group-hover:text-foreground">
                {"{{secrets." + name + "}}"}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="px-3 py-6 text-center text-xs text-muted-foreground">
      {message}
    </div>
  );
}
