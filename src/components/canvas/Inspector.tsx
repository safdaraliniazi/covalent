"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import {
  Braces,
  Copy,
  Layers,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { METHODS, MethodBadge } from "@/components/ui/MethodBadge";
import { useCanvasStore } from "@/stores/canvasStore";
import { StepResultView } from "@/components/canvas/StepResultView";
import { SuggestionsPanel } from "@/components/canvas/SuggestionsPanel";
import { UrlSuggestions } from "@/components/canvas/UrlSuggestions";
import { VariablePicker } from "@/components/canvas/VariablePicker";
import {
  mergeRefs,
  useVariableAutocomplete,
} from "@/components/canvas/useVariableAutocomplete";
import {
  isHttpNode,
  newHeaderId,
  slugify,
  type HeaderEntry,
  type HttpNodeData,
} from "@/components/canvas/types";

// Inspector layout preferences. Width is clamped so the user can't drag the
// panel narrower than the form fields are usable (~320px) or wider than the
// canvas can spare. Collapsed view falls back to a 36px strip with an expand
// button so the user can still find their way back when they hide it.
const MIN_INSPECTOR_WIDTH = 320;
const MAX_INSPECTOR_WIDTH = 720;
const DEFAULT_INSPECTOR_WIDTH = 380;
const WIDTH_STORAGE_KEY = "covalent:inspector-width";
const COLLAPSED_STORAGE_KEY = "covalent:inspector-collapsed";

function useInspectorLayout() {
  const [width, setWidth] = useState(DEFAULT_INSPECTOR_WIDTH);
  const [collapsed, setCollapsed] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  // Hydrate after mount to avoid SSR/client mismatch — the Inspector only
  // renders after the user selects a node (a client-side action), so by the
  // time anything is visible this effect has already run.
  useEffect(() => {
    try {
      const sw = window.localStorage.getItem(WIDTH_STORAGE_KEY);
      if (sw) {
        const n = parseInt(sw, 10);
        if (Number.isFinite(n)) {
          setWidth(Math.max(MIN_INSPECTOR_WIDTH, Math.min(MAX_INSPECTOR_WIDTH, n)));
        }
      }
      const sc = window.localStorage.getItem(COLLAPSED_STORAGE_KEY);
      if (sc === "1") setCollapsed(true);
    } catch {
      // localStorage unavailable (private mode / SSR) — silently use defaults.
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(WIDTH_STORAGE_KEY, String(width));
    } catch {}
  }, [width, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(COLLAPSED_STORAGE_KEY, collapsed ? "1" : "0");
    } catch {}
  }, [collapsed, hydrated]);

  return { width, setWidth, collapsed, setCollapsed };
}

export function Inspector() {
  const selectedNodeId = useCanvasStore((s) => s.selectedNodeId);
  const node = useCanvasStore((s) =>
    s.nodes.find((n) => n.id === s.selectedNodeId)
  );
  // React Flow tracks multi-selection on each node's `.selected` flag.
  // `selectedNodeId` only holds the last-clicked node, so we need a separate
  // count to decide between the single-node editor and the multi-select panel.
  const selectedCount = useCanvasStore(
    (s) => s.nodes.filter((n) => n.selected).length
  );
  const updateNodeData = useCanvasStore((s) => s.updateNodeData);
  const setNodeSlug = useCanvasStore((s) => s.setNodeSlug);
  const setSelected = useCanvasStore((s) => s.setSelected);
  const duplicateNode = useCanvasStore((s) => s.duplicateNode);
  const duplicateSelection = useCanvasStore((s) => s.duplicateSelection);
  const clearSelection = useCanvasStore((s) => s.clearSelection);
  const deleteSelection = useCanvasStore((s) => s.deleteSelection);
  const onNodesChange = useCanvasStore((s) => s.onNodesChange);
  const step = useCanvasStore((s) =>
    s.selectedNodeId ? s.lastSteps[s.selectedNodeId] : undefined
  );
  const inheritanceHint = useCanvasStore((s) =>
    s.inheritanceHint && s.inheritanceHint.nodeId === s.selectedNodeId
      ? s.inheritanceHint
      : null
  );
  const undoInheritance = useCanvasStore((s) => s.undoInheritance);
  const dismissInheritanceHint = useCanvasStore(
    (s) => s.dismissInheritanceHint
  );

  const urlRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const { width, setWidth, collapsed, setCollapsed } = useInspectorLayout();

  // Drag-to-resize: capture the start position/width on pointerdown, then
  // track the delta on the window so the cursor can stray off the handle
  // without losing the drag. Setting body cursor/userSelect prevents flicker
  // and accidental text selection during the drag.
  const onResizePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const startX = e.clientX;
      const startW = width;
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";

      const onMove = (ev: PointerEvent) => {
        const dx = startX - ev.clientX;
        const next = Math.max(
          MIN_INSPECTOR_WIDTH,
          Math.min(MAX_INSPECTOR_WIDTH, startW + dx)
        );
        setWidth(next);
      };
      const onUp = () => {
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [width, setWidth]
  );

  const resizeHandle = (
    <div
      role="separator"
      aria-label="Resize inspector"
      aria-orientation="vertical"
      onPointerDown={onResizePointerDown}
      onDoubleClick={() => setWidth(DEFAULT_INSPECTOR_WIDTH)}
      title="Drag to resize • Double-click to reset"
      className="group absolute left-0 top-0 bottom-0 z-20 w-1.5 -translate-x-1/2 cursor-col-resize"
    >
      <div className="h-full w-full bg-transparent transition-colors group-hover:bg-accent/40" />
    </div>
  );

  const collapseButton = (
    <button
      type="button"
      aria-label="Collapse inspector"
      onClick={() => setCollapsed(true)}
      title="Collapse panel"
      className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      <PanelRightClose size={14} />
    </button>
  );

  // Inline `{{…}}` autocomplete for the URL and body fields. Each hook owns
  // its own popup + DOM listeners and exposes a callback ref that we compose
  // with the picker-dialog ref so the existing "Insert variable" button on
  // each field keeps working.
  const urlAutocomplete = useVariableAutocomplete<HTMLInputElement>();
  const bodyAutocomplete = useVariableAutocomplete<HTMLTextAreaElement>();

  // Bail before rendering the collapsed strip or panel when nothing is
  // selected — the Inspector has no content to show in that state.
  const hasSelection = selectedCount > 1 || (selectedNodeId && node);
  if (!hasSelection) return null;

  // Collapsed view: a thin strip with just an expand affordance. We still
  // remember the previous width so re-expanding restores the user's sizing.
  if (collapsed) {
    return (
      <aside className="flex w-9 flex-col items-center border-l border-border bg-background py-2">
        <button
          type="button"
          aria-label="Expand inspector"
          onClick={() => setCollapsed(false)}
          title="Expand panel"
          className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <PanelRightOpen size={14} />
        </button>
      </aside>
    );
  }

  // Multi-select: show a summary panel with bulk actions instead of editing
  // the last-clicked node only (which used to silently mislead the user about
  // which node their edits were affecting).
  if (selectedCount > 1) {
    return (
      <aside
        className="relative flex flex-col border-l border-border bg-background"
        style={{ width }}
      >
        {resizeHandle}
        <header className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <Layers size={14} className="text-muted-foreground" />
            <span className="text-sm font-medium">
              {selectedCount} nodes selected
            </span>
          </div>
          <div className="flex items-center gap-0.5">
            {collapseButton}
            <button
              aria-label="Clear selection"
              onClick={clearSelection}
              className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X size={14} />
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 text-xs text-muted-foreground">
          <p>Select a single node to edit it.</p>
          <ul className="space-y-1 text-[11px]">
            <li>
              <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                Ctrl/Cmd+D
              </kbd>{" "}
              duplicate
            </li>
            <li>
              <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                Backspace
              </kbd>{" "}
              delete
            </li>
            <li>
              <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                Esc
              </kbd>{" "}
              clear selection
            </li>
          </ul>
        </div>

        <footer className="flex items-center gap-2 border-t border-border px-4 py-3">
          <button
            onClick={duplicateSelection}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium hover:bg-muted"
          >
            <Copy size={12} /> Duplicate
          </button>
          <button
            onClick={deleteSelection}
            className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-500/10"
          >
            <Trash2 size={12} /> Delete
          </button>
        </footer>
      </aside>
    );
  }

  // Guarded by `hasSelection` above; this narrows the types for the rest of
  // the function so TypeScript knows selectedNodeId/node are non-null.
  if (!selectedNodeId || !node) return null;
  // Note nodes have no editable fields — clicking one closes the inspector.
  if (!isHttpNode(node)) return null;

  const update = (patch: Partial<HttpNodeData>) =>
    updateNodeData(selectedNodeId, patch);

  const headerEntries = node.data.headers;

  const stopCanvasDeleteShortcut = (e: KeyboardEvent) => {
    e.stopPropagation();
  };

  const updateHeader = (id: string, patch: Partial<HeaderEntry>) => {
    const next = node.data.headers.map((header) =>
      header.id === id ? { ...header, ...patch } : header
    );
    update({ headers: next });
  };

  const addHeader = () => {
    const taken = new Set(
      node.data.headers.map((header) => header.key).filter(Boolean)
    );
    let i = 1;
    let key = "X-Header";
    while (taken.has(key)) key = `X-Header-${i++}`;
    const next = [...node.data.headers, { id: newHeaderId(), key, value: "" }];
    update({ headers: next });
  };

  const removeHeader = (id: string) => {
    const next = node.data.headers.filter((header) => header.id !== id);
    update({ headers: next });
  };

  return (
    <aside
      className="relative flex flex-col border-l border-border bg-background"
      style={{ width }}
    >
      {resizeHandle}
      <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <MethodBadge method={node.data.method} />
          <span className="truncate text-sm font-medium">
            {node.data.label}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {collapseButton}
          <button
            aria-label="Close inspector"
            onClick={() => setSelected(null)}
            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X size={14} />
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
        {inheritanceHint && (
          <div className="flex items-start gap-2 rounded-md border border-accent/40 bg-accent/5 px-2.5 py-2">
            <Sparkles size={12} className="mt-0.5 shrink-0 text-accent" />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-medium">
                Inherited base URL from {inheritanceHint.sourceLabel}
              </p>
              <p className="truncate font-mono text-[10px] text-muted-foreground">
                {inheritanceHint.nextUrl}
              </p>
            </div>
            <button
              onClick={undoInheritance}
              title="Restore previous URL"
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground hover:bg-background hover:text-foreground"
            >
              <Undo2 size={10} /> Undo
            </button>
            <button
              aria-label="Dismiss"
              onClick={dismissInheritanceHint}
              className="rounded p-1 text-muted-foreground hover:bg-background hover:text-foreground"
            >
              <X size={10} />
            </button>
          </div>
        )}

        <SuggestionsPanel />

        <Field label="Label">
          <Input
            value={node.data.label}
            onChange={(e) => update({ label: e.target.value })}
            onKeyDown={stopCanvasDeleteShortcut}
            placeholder="Create teacher"
          />
        </Field>

        <SlugField
          key={selectedNodeId}
          slug={node.data.slug}
          label={node.data.label}
          onCommit={(raw) => setNodeSlug(selectedNodeId, raw)}
          onKeyDown={stopCanvasDeleteShortcut}
        />

        <Field label="Method">
          <div className="grid grid-cols-5 gap-1">
            {METHODS.map((m) => (
              <button
                key={m}
                onClick={() => update({ method: m })}
                className={cn(
                  "rounded-md py-1.5 text-[11px] font-semibold tracking-wide transition-colors",
                  m === node.data.method
                    ? "bg-foreground text-background"
                    : "bg-muted text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                )}
              >
                {m}
              </button>
            ))}
          </div>
        </Field>

        <Field label="Session">
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-1">
              {([
                ["off", "Off"],
                ["cookies", "Cookies"],
              ] as const).map(([mode, label]) => (
                <button
                  key={mode}
                  onClick={() => update({ sessionMode: mode })}
                  className={cn(
                    "rounded-md py-1.5 text-[11px] font-semibold tracking-wide transition-colors",
                    mode === node.data.sessionMode
                      ? "bg-foreground text-background"
                      : "bg-muted text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground">
              Sends cookies from the nearest upstream response — useful for
              steps that follow a login or auth request.
            </p>
          </div>
        </Field>

        <Field label="URL" action={<VariablePicker targetRef={urlRef} />}>
          <Input
            ref={mergeRefs(urlRef, urlAutocomplete.ref)}
            value={node.data.url}
            onChange={(e) => update({ url: e.target.value })}
            onKeyDown={(e) => {
              urlAutocomplete.onKeyDown(e);
              if (!e.defaultPrevented) stopCanvasDeleteShortcut(e);
            }}
            placeholder="https://api.example.com/teachers/{{n_x.body.id}}"
            className="font-mono"
          />
          {urlAutocomplete.popup}
          <UrlSuggestions onPick={(url) => update({ url })} />
        </Field>

        <Field
          label="Headers"
          action={
            <button
              onClick={addHeader}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Plus size={12} /> Add
            </button>
          }
        >
          {headerEntries.length === 0 ? (
            <p className="text-xs text-muted-foreground">No headers.</p>
          ) : (
            <div className="space-y-1.5">
              {headerEntries.map((header) => (
                <div key={header.id} className="flex items-center gap-1.5">
                  <Input
                    value={header.key}
                    onChange={(e) =>
                      updateHeader(header.id, { key: e.target.value })
                    }
                    onKeyDown={stopCanvasDeleteShortcut}
                    placeholder="Key"
                    className="font-mono text-xs h-8"
                  />
                  <Input
                    value={header.value}
                    onChange={(e) =>
                      updateHeader(header.id, { value: e.target.value })
                    }
                    onKeyDown={stopCanvasDeleteShortcut}
                    placeholder="Value"
                    className="font-mono text-xs h-8"
                  />
                  <button
                    aria-label="Remove header"
                    onClick={() => removeHeader(header.id)}
                    className="shrink-0 rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-rose-500"
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </Field>

        {node.data.method !== "GET" && (
          <Field
            label="Body (JSON)"
            action={<VariablePicker targetRef={bodyRef} />}
          >
            <Textarea
              ref={mergeRefs(bodyRef, bodyAutocomplete.ref)}
              value={node.data.body}
              onChange={(e) => update({ body: e.target.value })}
              onKeyDown={(e) => {
                bodyAutocomplete.onKeyDown(e);
                if (!e.defaultPrevented) stopCanvasDeleteShortcut(e);
              }}
              placeholder={`{\n  "teacherId": "{{n_x.body.id}}"\n}`}
              rows={6}
              className="resize-y"
            />
            {bodyAutocomplete.popup}
          </Field>
        )}

        {step && (
          <Field label="Last execution">
            <StepResultView step={step} />
          </Field>
        )}
      </div>

      <footer className="flex items-center gap-2 border-t border-border px-4 py-3">
        <button
          onClick={() => duplicateNode(selectedNodeId)}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium hover:bg-muted"
        >
          <Copy size={12} /> Duplicate
        </button>
        <button
          onClick={() => {
            onNodesChange([{ type: "remove", id: selectedNodeId }]);
            setSelected(null);
          }}
          className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-500/10"
        >
          <Trash2 size={12} /> Delete
        </button>
      </footer>
    </aside>
  );
}

function Field({
  label,
  action,
  children,
}: {
  label: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          {label}
        </label>
        {action}
      </div>
      {children}
    </div>
  );
}

// Local editor for the node's stable token slug. Keeps a draft buffer while
// typing so the user can hit space/symbols freely; the store-side setNodeSlug
// slugifies + de-duplicates on commit (blur / Enter). A reset-from-label
// button rebuilds the slug from the current label, which is the right move
// after the user renames the request and wants tokens to match again.
function SlugField({
  slug,
  label,
  onCommit,
  onKeyDown,
}: {
  slug: string;
  label: string;
  onCommit: (raw: string) => string;
  onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void;
}) {
  const [draft, setDraft] = useState(slug);
  const [focused, setFocused] = useState(false);
  // While the input isn't focused, mirror the store. While focused, leave
  // the draft alone so the user's keystrokes aren't fought.
  const display = focused ? draft : slug;

  const commit = () => {
    onCommit(draft);
    setFocused(false);
  };

  const resetFromLabel = () => {
    const next = slugify(label);
    setDraft(next);
    onCommit(next);
  };

  const slugIsLabelDerived = slug === slugify(label);

  return (
    <Field
      label="Variable name"
      action={
        <button
          type="button"
          onClick={resetFromLabel}
          disabled={slugIsLabelDerived}
          title="Rebuild from label"
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-muted-foreground"
        >
          <RotateCcw size={10} /> From label
        </button>
      }
    >
      <div className="flex items-center gap-1.5">
        <span
          className="inline-flex h-9 items-center gap-1 rounded-md border border-border bg-muted/40 px-2 text-[11px] text-muted-foreground"
          title="Reference these in templates as {{slug.path}}"
        >
          <Braces size={11} />
        </span>
        <Input
          value={display}
          onChange={(e) => {
            setDraft(e.target.value);
            setFocused(true);
          }}
          onFocus={() => {
            setDraft(slug);
            setFocused(true);
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              (e.target as HTMLInputElement).blur();
              return;
            }
            if (e.key === "Escape") {
              e.preventDefault();
              setDraft(slug);
              setFocused(false);
              (e.target as HTMLInputElement).blur();
              return;
            }
            onKeyDown(e);
          }}
          placeholder="LoginAPI"
          className="font-mono"
        />
      </div>
      <p className="text-[11px] text-muted-foreground">
        This is the ID other nodes use to read this response:{" "}
        <code className="font-mono">{`{{${slug || "ref"}.body.field}}`}</code>
      </p>
    </Field>
  );
}
