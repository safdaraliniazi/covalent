"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { useCanvasStore } from "@/stores/canvasStore";
import { cn } from "@/lib/utils";
import {
  buildVariableCandidates,
  detectOpenToken,
  filterCandidates,
  type VariableCandidate,
} from "./variableCandidates";

type Target = HTMLInputElement | HTMLTextAreaElement;

// Drives an inline {{…}} autocomplete on a text field. The consumer attaches
// the returned callback ref to the input/textarea; the hook re-binds DOM
// listeners whenever the underlying element changes (so a conditionally
// rendered Body textarea still works once it mounts). Returns the popup
// element to render and a keydown handler to compose with the field's own.
export function useVariableAutocomplete<T extends Target = Target>() {
  const nodes = useCanvasStore((s) => s.nodes);
  const lastSteps = useCanvasStore((s) => s.lastSteps);
  const selectedNodeId = useCanvasStore((s) => s.selectedNodeId);

  const candidates = useMemo(
    () => buildVariableCandidates(nodes, lastSteps, selectedNodeId),
    [nodes, lastSteps, selectedNodeId]
  );

  const [element, setElement] = useState<T | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [tokenStart, setTokenStart] = useState<number | null>(null);
  const [anchor, setAnchor] = useState<{ left: number; top: number } | null>(
    null
  );
  const [activeIndex, setActiveIndex] = useState(0);

  const close = useCallback(() => {
    setOpen(false);
    setTokenStart(null);
  }, []);

  const recompute = useCallback(() => {
    if (!element) return;
    const cursor = element.selectionStart ?? element.value.length;
    const match = detectOpenToken(element.value, cursor);
    if (!match) {
      close();
      return;
    }
    const rect = element.getBoundingClientRect();
    setOpen(true);
    setQuery(match.query);
    setTokenStart(match.start);
    setActiveIndex(0);
    // Anchor under the field's bottom-left edge. Computing the exact caret
    // position would need a mirror node; under-field positioning is good
    // enough and matches how most inline editors render lookups.
    setAnchor({ left: rect.left, top: rect.bottom + 4 });
  }, [element, close]);

  // Subscribe / unsubscribe DOM events when the bound element changes.
  useEffect(() => {
    if (!element) return;
    const onInput: EventListener = () => recompute();
    const onClick: EventListener = () => recompute();
    const onKeyUp: EventListener = (e) => {
      // Only react to caret-moving keys; typing already fires input.
      const ke = e as KeyboardEvent;
      if (
        ke.key === "ArrowLeft" ||
        ke.key === "ArrowRight" ||
        ke.key === "Home" ||
        ke.key === "End"
      ) {
        recompute();
      }
    };
    const onBlur: EventListener = () => {
      // Delay so a click on a menu item lands before we close.
      setTimeout(close, 100);
    };
    element.addEventListener("input", onInput);
    element.addEventListener("click", onClick);
    element.addEventListener("keyup", onKeyUp);
    element.addEventListener("blur", onBlur);
    return () => {
      element.removeEventListener("input", onInput);
      element.removeEventListener("click", onClick);
      element.removeEventListener("keyup", onKeyUp);
      element.removeEventListener("blur", onBlur);
    };
  }, [element, recompute, close]);

  const filtered = useMemo(
    () => filterCandidates(candidates, query),
    [candidates, query]
  );

  // Clamp the active index when filtering changes the list length.
  useEffect(() => {
    if (activeIndex >= filtered.length) setActiveIndex(0);
  }, [filtered.length, activeIndex]);

  const insert = useCallback(
    (candidate: VariableCandidate) => {
      if (!element || tokenStart === null) return;
      const cursor = element.selectionStart ?? element.value.length;
      // Replace from the `{{` through the user-typed query with the full
      // `{{path}}` token.
      const before = element.value.slice(0, tokenStart);
      const after = element.value.slice(cursor);
      const insertion = `{{${candidate.path}}}`;
      const next = before + insertion + after;

      // Bypass React's value tracking so its onChange fires.
      const proto =
        element.tagName === "TEXTAREA"
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
      setter?.call(element, next);
      element.dispatchEvent(new Event("input", { bubbles: true }));

      const caret = (before + insertion).length;
      element.setSelectionRange(caret, caret);
      element.focus();
      close();
    },
    [element, tokenStart, close]
  );

  const onKeyDown = useCallback(
    (e: ReactKeyboardEvent<Target>) => {
      if (!open || filtered.length === 0) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((i) => (i + 1) % filtered.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((i) => (i - 1 + filtered.length) % filtered.length);
      } else if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        insert(filtered[activeIndex]);
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    },
    [open, filtered, activeIndex, insert, close]
  );

  const refCallback = useCallback((node: T | null) => {
    setElement(node);
  }, []);

  const popup =
    open && anchor && filtered.length > 0 ? (
      <VariableAutocompletePopup
        anchor={anchor}
        candidates={filtered}
        activeIndex={activeIndex}
        onHover={setActiveIndex}
        onPick={insert}
      />
    ) : null;

  return { ref: refCallback, onKeyDown, popup };
}

// Compose multiple refs (callback or RefObject) onto a single React ref prop.
export function mergeRefs<T>(
  ...refs: Array<React.Ref<T> | undefined>
): React.RefCallback<T> {
  return (node: T) => {
    for (const ref of refs) {
      if (!ref) continue;
      if (typeof ref === "function") ref(node);
      else (ref as React.MutableRefObject<T | null>).current = node;
    }
  };
}

function VariableAutocompletePopup({
  anchor,
  candidates,
  activeIndex,
  onHover,
  onPick,
}: {
  anchor: { left: number; top: number };
  candidates: VariableCandidate[];
  activeIndex: number;
  onHover: (i: number) => void;
  onPick: (c: VariableCandidate) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);

  // Keep the active item in view when navigating with arrow keys.
  useEffect(() => {
    const el = listRef.current?.children[activeIndex] as
      | HTMLElement
      | undefined;
    el?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  return (
    <div
      role="listbox"
      style={{
        position: "fixed",
        left: anchor.left,
        top: anchor.top,
        width: 320,
      }}
      // mousedown is swallowed so the input's onBlur fires *after* the click
      // lands. Otherwise the popup vanishes before the pick registers.
      onMouseDown={(e) => e.preventDefault()}
      className="z-50 overflow-hidden rounded-md border border-border bg-background shadow-lg"
    >
      <div ref={listRef} className="max-h-72 overflow-y-auto py-1">
        {candidates.map((c, i) => (
          <button
            key={`${c.nodeId}:${c.path}`}
            type="button"
            role="option"
            aria-selected={i === activeIndex}
            onMouseEnter={() => onHover(i)}
            onClick={() => onPick(c)}
            className={cn(
              "flex w-full items-start gap-2 px-2 py-1.5 text-left text-xs",
              i === activeIndex && "bg-muted"
            )}
          >
            <div className="min-w-0 flex-1">
              <div className="truncate">
                <span className="text-muted-foreground">{c.label}</span>
                <span className="text-muted-foreground"> → </span>
                <span className="font-mono">{c.trailing}</span>
              </div>
              <div className="truncate font-mono text-[10px] text-muted-foreground">
                {`{{${c.path}}}`}
              </div>
            </div>
            {c.preview && (
              <span className="ml-2 shrink-0 truncate font-mono text-[10px] text-muted-foreground">
                {c.preview}
              </span>
            )}
          </button>
        ))}
      </div>
      <div className="flex items-center justify-between border-t border-border bg-muted/40 px-2 py-1 text-[10px] text-muted-foreground">
        <span>
          <kbd className="rounded border border-border bg-background px-1 py-0.5 font-mono">
            ↑↓
          </kbd>{" "}
          navigate
        </span>
        <span>
          <kbd className="rounded border border-border bg-background px-1 py-0.5 font-mono">
            Tab
          </kbd>{" "}
          insert
        </span>
        <span>
          <kbd className="rounded border border-border bg-background px-1 py-0.5 font-mono">
            Esc
          </kbd>{" "}
          close
        </span>
      </div>
    </div>
  );
}
