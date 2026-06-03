"use client";

import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  type Connection,
  type EdgeChange,
  type NodeChange,
} from "@xyflow/react";
import { create } from "zustand";
import type {
  CanvasEdge,
  CanvasGraph,
  CanvasNode,
  HttpCanvasNode,
  HttpNodeData,
  NoteCanvasNode,
} from "@/components/canvas/types";
import { ensureUniqueSlug, isHttpNode, slugify } from "@/components/canvas/types";
import { inheritOrigin } from "@/lib/connection/intelligence";

export type InheritanceHint = {
  nodeId: string;
  sourceNodeId: string;
  sourceLabel: string;
  previousUrl: string;
  nextUrl: string;
  at: number;
};

export type StepStatus =
  | "pending"
  | "running"
  | "success"
  | "failed"
  | "skipped";

export type StepDetails = {
  status: StepStatus;
  request: {
    method: string;
    url: string;
    headers: Record<string, string>;
    body: string | null;
  } | null;
  response: {
    status: number;
    statusText: string;
    headers: Record<string, string>;
    body: unknown;
    contentType: string | null;
    bodyBytes: number;
    truncated?: boolean;
  } | null;
  error: string | null;
  durationMs: number | null;
};

type GraphSnapshot = {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
};

const MAX_HISTORY = 50;
// Rapid same-key edits (e.g. typing in a URL) coalesce into one undo step.
const COALESCE_MS = 500;
// Module-level coalescing memo — the store is a singleton so this is safe.
let lastSnapshotKey: string | null = null;
let lastSnapshotAt = 0;

type State = {
  workflowId: string | null;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  selectedNodeId: string | null;
  isDirty: boolean;
  isSaving: boolean;
  lastSavedAt: number | null;

  // Connection intelligence: nodes that have never been edited by the user.
  // Pristine nodes auto-inherit their parent's base URL on first connection.
  // Reset on every load — once a workflow is reloaded, all nodes are owned.
  pristineNodes: Record<string, true>;
  // Transient hint shown to the user after an auto-inheritance happened, so
  // they can undo it.
  inheritanceHint: InheritanceHint | null;

  // Undo/redo history. Each snapshot captures nodes + edges before a
  // persistent mutation, so undoing restores the previous stable state.
  past: GraphSnapshot[];
  future: GraphSnapshot[];
  // Internal clipboard for Ctrl/Cmd+C / Ctrl/Cmd+V on the canvas.
  clipboard: GraphSnapshot | null;
  // Tracks whether a node drag is in progress so we only snapshot once
  // per drag (at the start), not on every intermediate position frame.
  isDraggingNodes: boolean;

  runStatus: "idle" | "running" | "success" | "failed" | "cancelled";
  currentRunId: string | null;
  stepStatuses: Record<string, StepStatus>;
  stepHttpStatus: Record<string, number>;
  stepDurations: Record<string, number>;
  stepErrors: Record<string, string>;
  lastSteps: Record<string, StepDetails>;
  // Set while a run is in flight; calling it aborts the streaming fetch
  // (closing it server-side), which in turn cancels the in-flight HTTP step.
  runCanceller: (() => void) | null;
  // Last user-facing error from a run-start attempt (cycle, empty workflow,
  // concurrent run, etc.). Cleared at the next run start or when dismissed.
  runError: string | null;

  // Names of secrets defined for the current workflow. Loaded by the
  // SecretsManager on open and used by VariablePicker to surface
  // `{{secrets.NAME}}` as a completion. Values are never exposed to the
  // client — only names.
  secretNames: string[];
};

type Actions = {
  load: (workflowId: string, graph: CanvasGraph) => void;
  onNodesChange: (changes: NodeChange[]) => void;
  onEdgesChange: (changes: EdgeChange[]) => void;
  onConnect: (conn: Connection) => void;
  addHttpNode: (position: { x: number; y: number }) => void;
  addEndpointNode: (data: HttpNodeData) => void;
  updateNodeData: (id: string, patch: Partial<HttpNodeData>) => void;
  // Edits the slug of a single node, slugifying the raw input and ensuring it
  // doesn't collide with another node's slug. Returns the canonical slug that
  // ended up stored, so the Inspector can reflect any uniqueness suffix.
  setNodeSlug: (id: string, raw: string) => string;
  duplicateNode: (id: string) => void;
  setSelected: (id: string | null) => void;
  setSaving: (saving: boolean) => void;
  // Pass the snapshot that was actually serialized to the server. The store
  // uses reference identity on nodes/edges as its dirty version — any mutation
  // creates new arrays, so if either ref has moved we know edits landed during
  // the save and must NOT mark the graph clean.
  markSaved: (snapshot: GraphSnapshot) => void;

  undo: () => void;
  redo: () => void;
  copySelection: () => void;
  paste: () => void;
  selectAll: () => void;
  duplicateSelection: () => void;
  clearSelection: () => void;
  deleteSelection: () => void;

  startRun: (runId: string, order: string[]) => void;
  setStepStatus: (
    nodeId: string,
    status: StepStatus,
    extra?: {
      durationMs?: number;
      httpStatus?: number | null;
      error?: string | null;
    }
  ) => void;
  endRun: (status: "success" | "failed" | "cancelled") => void;
  resetRun: () => void;
  setStepDetails: (byNodeId: Record<string, StepDetails>) => void;
  setRunCanceller: (canceller: (() => void) | null) => void;
  cancelRun: () => void;
  setRunError: (msg: string | null) => void;
  setSecretNames: (names: string[]) => void;
  // Populate the canvas with a historical run's step results, mirroring the
  // post-stream state of a fresh run. Used by the RunHistory panel.
  applyHistoricalRun: (input: {
    runId: string;
    runStatus: string;
    statusByNode: Record<string, StepStatus>;
    durationByNode: Record<string, number>;
    httpByNode: Record<string, number>;
    errorByNode: Record<string, string>;
    detailsByNode: Record<string, StepDetails>;
  }) => void;

  dismissInheritanceHint: () => void;
  undoInheritance: () => void;
};

const isPersistentNodeChange = (c: NodeChange) =>
  c.type !== "select" && c.type !== "dimensions";

const isPersistentEdgeChange = (c: EdgeChange) => c.type !== "select";

const defaultHttpData = (slug: string): HttpNodeData => ({
  label: "New request",
  slug,
  method: "GET",
  url: "https://",
  headers: [],
  body: "",
  sessionMode: "off",
});

// Snapshot the slugs currently in use on the canvas so callers can pass them
// into `ensureUniqueSlug` and pick a non-colliding identifier.
const collectSlugs = (nodes: CanvasNode[]): Set<string> => {
  const out = new Set<string>();
  for (const n of nodes) {
    if (isHttpNode(n)) out.add(n.data.slug);
  }
  return out;
};

const newNodeId = () => `n_${crypto.randomUUID().slice(0, 8)}`;
const newEdgeId = () => `e_${crypto.randomUUID().slice(0, 8)}`;

export const useCanvasStore = create<State & Actions>((set, get) => {
  // Pushes a snapshot of the *current* state onto the undo stack, then clears
  // the redo stack (a new branch invalidates redo history). `key` enables
  // coalescing — repeated calls with the same key within COALESCE_MS are
  // merged into one history entry, so typing doesn't pollute history.
  const pushHistory = (key: string | null = null) => {
    const now = Date.now();
    if (
      key !== null &&
      key === lastSnapshotKey &&
      now - lastSnapshotAt < COALESCE_MS
    ) {
      lastSnapshotAt = now;
      return;
    }
    set((s) => {
      const snap: GraphSnapshot = { nodes: s.nodes, edges: s.edges };
      const past = [...s.past, snap];
      if (past.length > MAX_HISTORY) past.splice(0, past.length - MAX_HISTORY);
      return { past, future: [] };
    });
    lastSnapshotKey = key;
    lastSnapshotAt = now;
  };

  const resetCoalesce = () => {
    lastSnapshotKey = null;
    lastSnapshotAt = 0;
  };

  return {
    workflowId: null,
    nodes: [],
    edges: [],
    selectedNodeId: null,
    isDirty: false,
    isSaving: false,
    lastSavedAt: null,

    pristineNodes: {},
    inheritanceHint: null,

    past: [],
    future: [],
    clipboard: null,
    isDraggingNodes: false,

    runStatus: "idle",
    currentRunId: null,
    stepStatuses: {},
    stepHttpStatus: {},
    stepDurations: {},
    stepErrors: {},
    lastSteps: {},
    runCanceller: null,
    runError: null,
    secretNames: [],

    load: (workflowId, graph) => {
      resetCoalesce();
      // If a run was in flight when we navigated, cancel it; the new workflow
      // load owns the canvas now and shouldn't inherit a stale canceller.
      const prevCanceller = get().runCanceller;
      if (prevCanceller) prevCanceller();
      set({
        workflowId,
        nodes: graph.nodes,
        edges: graph.edges,
        selectedNodeId: null,
        isDirty: false,
        isSaving: false,
        lastSavedAt: Date.now(),
        pristineNodes: {},
        inheritanceHint: null,
        past: [],
        future: [],
        clipboard: null,
        isDraggingNodes: false,
        runStatus: "idle",
        currentRunId: null,
        stepStatuses: {},
        stepHttpStatus: {},
        stepDurations: {},
        stepErrors: {},
        lastSteps: {},
        runCanceller: null,
        secretNames: [],
        runError: null,
      });
    },

    onNodesChange: (changes) => {
      // Snapshot before applying for persistent, history-worthy changes.
      // Position changes are special: a single drag fires many `position`
      // events. We snapshot once at drag start (first event with
      // dragging=true) and reset the flag when the drag commits
      // (dragging=false).
      const state = get();
      const positionEvents = changes.filter(
        (c): c is Extract<NodeChange, { type: "position" }> =>
          c.type === "position"
      );
      const dragStarting =
        !state.isDraggingNodes && positionEvents.some((c) => c.dragging);
      const dragEnding =
        state.isDraggingNodes && positionEvents.some((c) => c.dragging === false);
      const nonPositionPersistent = changes.some(
        (c) => isPersistentNodeChange(c) && c.type !== "position"
      );

      if (dragStarting) {
        pushHistory(null);
      }
      if (nonPositionPersistent) {
        pushHistory(null);
      }

      const nextNodes = applyNodeChanges(changes, state.nodes) as CanvasNode[];
      const persistent = changes.some(isPersistentNodeChange);
      const removedIds = changes
        .filter(
          (c): c is Extract<NodeChange, { type: "remove" }> =>
            c.type === "remove"
        )
        .map((c) => c.id);

      // Drop edges that touched a removed node. React Flow's Delete-key path
      // emits matching edge removes already, so this filter is idempotent for
      // that case. The fix is for callers (e.g. the Inspector's Delete button)
      // that only send node removes — otherwise the graph would persist with
      // dangling edges referencing nodes that no longer exist.
      let nextEdges = state.edges;
      if (removedIds.length > 0) {
        const removedSet = new Set(removedIds);
        nextEdges = state.edges.filter(
          (e) => !removedSet.has(e.source) && !removedSet.has(e.target)
        );
      }

      // When clicking a different node, React Flow batches a deselect of the
      // current node and a select of the new one in the same changes array.
      // Walk every select change so a later "select=true" wins over an earlier
      // "select=false" (and vice versa).
      set((s) => {
        let nextSelected = s.selectedNodeId;
        for (const c of changes) {
          if (c.type !== "select") continue;
          if (c.selected) {
            nextSelected = c.id;
          } else if (nextSelected === c.id) {
            nextSelected = null;
          }
        }
        let nextPristine = s.pristineNodes;
        if (removedIds.length > 0) {
          nextPristine = { ...s.pristineNodes };
          for (const id of removedIds) delete nextPristine[id];
        }
        const hintNodeId = s.inheritanceHint?.nodeId;
        const nextHint =
          hintNodeId && removedIds.includes(hintNodeId)
            ? null
            : s.inheritanceHint;
        let nextDragging = s.isDraggingNodes;
        if (dragStarting) nextDragging = true;
        if (dragEnding) nextDragging = false;
        return {
          nodes: nextNodes,
          edges: nextEdges,
          isDirty: s.isDirty || persistent,
          selectedNodeId: nextSelected,
          pristineNodes: nextPristine,
          inheritanceHint: nextHint,
          isDraggingNodes: nextDragging,
        };
      });
    },

    onEdgesChange: (changes) => {
      const persistent = changes.some(isPersistentEdgeChange);
      if (persistent) pushHistory(null);
      const nextEdges = applyEdgeChanges(changes, get().edges) as CanvasEdge[];
      set((s) => ({
        edges: nextEdges,
        isDirty: s.isDirty || persistent,
      }));
    },

    onConnect: (conn) => {
      pushHistory(null);
      set((s) => {
        const nextEdges = addEdge(
          { ...conn, animated: true },
          s.edges
        ) as CanvasEdge[];
        const sourceId = conn.source;
        const targetId = conn.target;

        // Only nodes the user hasn't customized yet may auto-inherit. Pristine
        // is cleared by Inspector edits, by a successful inheritance, or by an
        // explicit user undo.
        if (
          !sourceId ||
          !targetId ||
          sourceId === targetId ||
          !s.pristineNodes[targetId]
        ) {
          return { edges: nextEdges, isDirty: true };
        }

        const source = s.nodes.find((n) => n.id === sourceId);
        const target = s.nodes.find((n) => n.id === targetId);
        if (!source || !target || !isHttpNode(source) || !isHttpNode(target)) {
          return { edges: nextEdges, isDirty: true };
        }

        const merged = inheritOrigin(source.data.url, target.data.url);
        const remainingPristine = { ...s.pristineNodes };
        delete remainingPristine[targetId];

        if (!merged) {
          // Nothing to inherit, but connecting still counts as user intent —
          // drop pristine so we don't auto-fill on a later reconnection.
          return {
            edges: nextEdges,
            isDirty: true,
            pristineNodes: remainingPristine,
          };
        }

        const previousUrl = target.data.url;
        const nextNodes = s.nodes.map((n) =>
          n.id === targetId ? { ...n, data: { ...n.data, url: merged } } : n
        ) as CanvasNode[];
        return {
          edges: nextEdges,
          nodes: nextNodes,
          isDirty: true,
          pristineNodes: remainingPristine,
          inheritanceHint: {
            nodeId: targetId,
            sourceNodeId: sourceId,
            sourceLabel: source.data.label,
            previousUrl,
            nextUrl: merged,
            at: Date.now(),
          },
        };
      });
    },

    addHttpNode: (position) => {
      pushHistory(null);
      const id = newNodeId();
      const slug = ensureUniqueSlug(
        slugify("New request"),
        collectSlugs(get().nodes)
      );
      const node: CanvasNode = {
        id,
        type: "http",
        position,
        data: defaultHttpData(slug),
      };
      set((s) => ({
        nodes: [...s.nodes, node],
        selectedNodeId: id,
        isDirty: true,
        pristineNodes: { ...s.pristineNodes, [id]: true },
      }));
    },

    addEndpointNode: (data) => {
      pushHistory(null);
      const id = newNodeId();
      const { nodes } = get();
      const slug = ensureUniqueSlug(slugify(data.label || "Request"), collectSlugs(nodes));
      const col = nodes.length % 4;
      const row = Math.floor(nodes.length / 4);
      const node: CanvasNode = {
        id,
        type: "http",
        position: { x: 60 + col * 300, y: 60 + row * 150 },
        data: { ...data, slug },
      };
      set((s) => ({
        nodes: [...s.nodes, node],
        selectedNodeId: id,
        isDirty: true,
        pristineNodes: { ...s.pristineNodes, [id]: true },
      }));
    },

    updateNodeData: (id, patch) => {
      // Coalesce rapid edits to the same node so a long URL or body edit
      // produces a single undo step rather than one per keystroke.
      pushHistory(`update:${id}:${Object.keys(patch).sort().join(",")}`);
      set((s) => {
        const remainingPristine = { ...s.pristineNodes };
        delete remainingPristine[id];
        return {
          nodes: s.nodes.map((n) =>
            n.id === id ? { ...n, data: { ...n.data, ...patch } } : n
          ) as CanvasNode[],
          isDirty: true,
          pristineNodes: remainingPristine,
          // Any explicit edit invalidates the standing inheritance hint —
          // the user has now intentionally taken ownership.
          inheritanceHint:
            s.inheritanceHint?.nodeId === id ? null : s.inheritanceHint,
        };
      });
    },

    setNodeSlug: (id, raw) => {
      const slugified = slugify(raw);
      const others = get()
        .nodes.filter((n): n is HttpCanvasNode => n.id !== id && isHttpNode(n))
        .map((n) => n.data.slug)
        .filter(Boolean);
      const finalSlug = ensureUniqueSlug(slugified, new Set(others));
      // Coalesce with the previous slug edit on the same node so typing in
      // the slug field produces one undo entry, not one per keystroke.
      pushHistory(`slug:${id}`);
      set((s) => ({
        nodes: s.nodes.map((n) =>
          n.id === id ? { ...n, data: { ...n.data, slug: finalSlug } } : n
        ) as CanvasNode[],
        isDirty: true,
      }));
      return finalSlug;
    },

    duplicateNode: (id) => {
      const original = get().nodes.find((n) => n.id === id);
      if (!original || !isHttpNode(original)) return;
      pushHistory(null);
      const newId = newNodeId();
      const newLabel = `${original.data.label} (copy)`;
      const newSlug = ensureUniqueSlug(
        slugify(newLabel),
        collectSlugs(get().nodes)
      );
      const copy: CanvasNode = {
        ...original,
        id: newId,
        position: {
          x: original.position.x + 48,
          y: original.position.y + 48,
        },
        selected: false,
        data: { ...original.data, label: newLabel, slug: newSlug },
      } as HttpCanvasNode;
      set((s) => ({
        nodes: [...s.nodes, copy],
        selectedNodeId: newId,
        isDirty: true,
      }));
    },

    copySelection: () => {
      const { nodes, edges, selectedNodeId } = get();
      // Multi-select lives on each node's `.selected`; fall back to the
      // single tracked selectedNodeId if nothing has the React Flow flag.
      let picked = nodes.filter((n) => n.selected);
      if (picked.length === 0 && selectedNodeId) {
        const single = nodes.find((n) => n.id === selectedNodeId);
        if (single) picked = [single];
      }
      if (picked.length === 0) {
        set({ clipboard: null });
        return;
      }
      const ids = new Set(picked.map((n) => n.id));
      // Only carry edges whose endpoints are both in the selection — that
      // preserves internal connectivity but skips dangling references.
      const carried = edges.filter(
        (e) => ids.has(e.source) && ids.has(e.target)
      );
      set({
        clipboard: {
          nodes: picked.map((n) => ({ ...n, selected: false })),
          edges: carried,
        },
      });
    },

    paste: () => {
      const { clipboard } = get();
      if (!clipboard || clipboard.nodes.length === 0) return;
      pushHistory(null);

      const idMap = new Map<string, string>();
      const OFFSET = 48;
      // Snapshot the slugs already in use on the canvas, then grow the set as
      // we assign new ones so pasted nodes don't collide with each other.
      const slugsInUse = collectSlugs(get().nodes);
      const pastedNodes: CanvasNode[] = clipboard.nodes.map((n): CanvasNode => {
        const newId = newNodeId();
        idMap.set(n.id, newId);
        const offset = { x: n.position.x + OFFSET, y: n.position.y + OFFSET };
        if (!isHttpNode(n)) {
          return { ...n, id: newId, position: offset, selected: true } as NoteCanvasNode;
        }
        const newSlug = ensureUniqueSlug(
          n.data.slug || slugify(n.data.label),
          slugsInUse
        );
        slugsInUse.add(newSlug);
        return {
          ...n,
          id: newId,
          position: offset,
          selected: true,
          // Deep-enough copy of node data so future edits don't reach back
          // into the clipboard snapshot.
          data: {
            ...n.data,
            slug: newSlug,
            headers: n.data.headers.map((h) => ({ ...h })),
          },
        } as HttpCanvasNode;
      });

      const pastedEdges: CanvasEdge[] = [];
      for (const e of clipboard.edges) {
        const source = idMap.get(e.source);
        const target = idMap.get(e.target);
        if (!source || !target) continue;
        pastedEdges.push({
          ...e,
          id: newEdgeId(),
          source,
          target,
          selected: false,
        });
      }

      set((s) => {
        // Deselect previously selected nodes so only the new paste is
        // selected — matches how design tools behave.
        const cleared = s.nodes.map((n) =>
          n.selected ? { ...n, selected: false } : n
        );
        const focus =
          pastedNodes.length === 1 ? pastedNodes[0].id : s.selectedNodeId;
        return {
          nodes: [...cleared, ...pastedNodes],
          edges: [...s.edges, ...pastedEdges],
          selectedNodeId: focus,
          isDirty: true,
        };
      });
    },

    undo: () => {
      resetCoalesce();
      set((s) => {
        if (s.past.length === 0) return {};
        const prev = s.past[s.past.length - 1];
        const past = s.past.slice(0, -1);
        const present: GraphSnapshot = { nodes: s.nodes, edges: s.edges };
        const future = [...s.future, present];
        const stillExists =
          s.selectedNodeId !== null &&
          prev.nodes.some((n) => n.id === s.selectedNodeId);
        return {
          nodes: prev.nodes,
          edges: prev.edges,
          past,
          future,
          isDirty: true,
          selectedNodeId: stillExists ? s.selectedNodeId : null,
          // A pending hint refers to a connection that may no longer exist
          // after undo, so clear it.
          inheritanceHint: null,
        };
      });
    },

    redo: () => {
      resetCoalesce();
      set((s) => {
        if (s.future.length === 0) return {};
        const next = s.future[s.future.length - 1];
        const future = s.future.slice(0, -1);
        const present: GraphSnapshot = { nodes: s.nodes, edges: s.edges };
        const past = [...s.past, present];
        const stillExists =
          s.selectedNodeId !== null &&
          next.nodes.some((n) => n.id === s.selectedNodeId);
        return {
          nodes: next.nodes,
          edges: next.edges,
          past,
          future,
          isDirty: true,
          selectedNodeId: stillExists ? s.selectedNodeId : null,
          inheritanceHint: null,
        };
      });
    },

    dismissInheritanceHint: () => set({ inheritanceHint: null }),

    undoInheritance: () =>
      set((s) => {
        const hint = s.inheritanceHint;
        if (!hint) return {};
        const nodes = s.nodes.map((n) =>
          n.id === hint.nodeId
            ? { ...n, data: { ...n.data, url: hint.previousUrl } }
            : n
        ) as CanvasNode[];
        // Put the node back into the pristine set so the user can try a
        // different parent and have inheritance run again.
        return {
          nodes,
          inheritanceHint: null,
          isDirty: true,
          pristineNodes: { ...s.pristineNodes, [hint.nodeId]: true },
        };
      }),

    setSelected: (id) => set({ selectedNodeId: id }),
    setSaving: (saving) => set({ isSaving: saving }),
    markSaved: (snapshot) =>
      set((s) => {
        const stillCurrent =
          s.nodes === snapshot.nodes && s.edges === snapshot.edges;
        if (!stillCurrent) {
          // Edits landed after the save started; leave isDirty so the
          // autosave effect re-runs and persists the newer state.
          return { isSaving: false };
        }
        return { isDirty: false, isSaving: false, lastSavedAt: Date.now() };
      }),

    startRun: (runId, order) => {
      const statuses: Record<string, StepStatus> = {};
      for (const id of order) statuses[id] = "pending";
      set({
        runStatus: "running",
        currentRunId: runId,
        stepStatuses: statuses,
        stepHttpStatus: {},
        stepDurations: {},
        stepErrors: {},
        lastSteps: {},
        runError: null,
      });
    },

    setStepStatus: (nodeId, status, extra) =>
      set((s) => ({
        stepStatuses: { ...s.stepStatuses, [nodeId]: status },
        stepDurations:
          extra?.durationMs !== undefined
            ? { ...s.stepDurations, [nodeId]: extra.durationMs }
            : s.stepDurations,
        stepHttpStatus:
          extra?.httpStatus !== undefined && extra.httpStatus !== null
            ? { ...s.stepHttpStatus, [nodeId]: extra.httpStatus }
            : s.stepHttpStatus,
        stepErrors:
          extra?.error
            ? { ...s.stepErrors, [nodeId]: extra.error }
            : s.stepErrors,
      })),

    endRun: (status) => set({ runStatus: status }),

    resetRun: () =>
      set({
        runStatus: "idle",
        currentRunId: null,
        stepStatuses: {},
        stepHttpStatus: {},
        stepDurations: {},
        stepErrors: {},
        lastSteps: {},
        runError: null,
      }),

    setStepDetails: (byNodeId) =>
      set((s) => ({ lastSteps: { ...s.lastSteps, ...byNodeId } })),

    selectAll: () =>
      set((s) => {
        if (s.nodes.length === 0) return {};
        const allAlreadySelected = s.nodes.every((n) => n.selected);
        if (allAlreadySelected) return {};
        return {
          nodes: s.nodes.map((n) => (n.selected ? n : { ...n, selected: true })),
        };
      }),

    clearSelection: () =>
      set((s) => ({
        nodes: s.nodes.map((n) =>
          n.selected ? { ...n, selected: false } : n
        ),
        selectedNodeId: null,
      })),

    deleteSelection: () => {
      const { nodes, selectedNodeId, onNodesChange } = get();
      const ids = nodes.filter((n) => n.selected).map((n) => n.id);
      if (ids.length === 0 && selectedNodeId) ids.push(selectedNodeId);
      if (ids.length === 0) return;
      // Funnel through onNodesChange so history-snapshotting and the orphan
      // edge cleanup both run, matching the Backspace path on the canvas.
      onNodesChange(ids.map((id) => ({ type: "remove", id })));
    },

    duplicateSelection: () => {
      const { nodes, edges, selectedNodeId } = get();
      // Source set: prefer the multi-selection (React Flow's per-node flag),
      // fall back to the inspector's single selectedNodeId so Ctrl+D still
      // works when nothing is shift-clicked.
      let source = nodes.filter((n) => n.selected);
      if (source.length === 0 && selectedNodeId) {
        const single = nodes.find((n) => n.id === selectedNodeId);
        if (single) source = [single];
      }
      if (source.length === 0) return;

      pushHistory(null);

      const sourceIds = new Set(source.map((n) => n.id));
      const idMap = new Map<string, string>();
      const OFFSET = 48;
      const isSingle = source.length === 1;
      const slugsInUse = collectSlugs(nodes);

      const dupNodes: CanvasNode[] = source.map((n): CanvasNode => {
        const newId = newNodeId();
        idMap.set(n.id, newId);
        const offset = { x: n.position.x + OFFSET, y: n.position.y + OFFSET };
        if (!isHttpNode(n)) {
          return { ...n, id: newId, position: offset, selected: true } as NoteCanvasNode;
        }
        const newLabel = isSingle ? `${n.data.label} (copy)` : n.data.label;
        const newSlug = ensureUniqueSlug(slugify(newLabel), slugsInUse);
        slugsInUse.add(newSlug);
        return {
          ...n,
          id: newId,
          position: offset,
          selected: true,
          data: {
            ...n.data,
            slug: newSlug,
            label: newLabel,
            headers: n.data.headers.map((h) => ({ ...h })),
          },
        } as HttpCanvasNode;
      });

      // Carry edges that lie entirely inside the selection so internal
      // connectivity survives the duplicate. Edges to outside nodes drop.
      const dupEdges: CanvasEdge[] = [];
      for (const e of edges) {
        if (!sourceIds.has(e.source) || !sourceIds.has(e.target)) continue;
        const dupSource = idMap.get(e.source);
        const dupTarget = idMap.get(e.target);
        if (!dupSource || !dupTarget) continue;
        dupEdges.push({
          ...e,
          id: newEdgeId(),
          source: dupSource,
          target: dupTarget,
          selected: false,
        });
      }

      set((s) => {
        const cleared = s.nodes.map((n) =>
          n.selected ? { ...n, selected: false } : n
        );
        return {
          nodes: [...cleared, ...dupNodes],
          edges: [...s.edges, ...dupEdges],
          selectedNodeId: isSingle ? dupNodes[0].id : s.selectedNodeId,
          isDirty: true,
        };
      });
    },

    setRunCanceller: (canceller) => set({ runCanceller: canceller }),

    cancelRun: () => {
      const { runCanceller } = get();
      if (runCanceller) runCanceller();
    },

    setRunError: (msg) => set({ runError: msg }),

    setSecretNames: (names) => set({ secretNames: names }),

    applyHistoricalRun: ({
      runId,
      runStatus,
      statusByNode,
      durationByNode,
      httpByNode,
      errorByNode,
      detailsByNode,
    }) => {
      // Cancel an in-flight live run first — viewing a past run replaces the
      // canvas badges, so leaving the live one going would race the load.
      const prev = get().runCanceller;
      if (prev) prev();
      const mapped: "idle" | "running" | "success" | "failed" | "cancelled" =
        runStatus === "running"
          ? "running"
          : runStatus === "success"
            ? "success"
            : runStatus === "cancelled"
              ? "cancelled"
              : "failed";
      set({
        currentRunId: runId,
        runStatus: mapped,
        stepStatuses: statusByNode,
        stepDurations: durationByNode,
        stepHttpStatus: httpByNode,
        stepErrors: errorByNode,
        lastSteps: detailsByNode,
        runCanceller: null,
      });
    },
  };
});
