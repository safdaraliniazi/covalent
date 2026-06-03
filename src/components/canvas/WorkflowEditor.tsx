"use client";

import { useEffect, useState, useTransition, type KeyboardEvent } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, PencilLine } from "lucide-react";
import { ReactFlowProvider } from "@xyflow/react";
import { renameWorkflow, saveGraph } from "@/app/actions/workflows";
import { useCanvasStore } from "@/stores/canvasStore";
import { FlowCanvas } from "./FlowCanvas";
import { HistoryControls } from "./HistoryControls";
import { Sidebar } from "./Sidebar";
import { Inspector } from "./Inspector";
import { RunButton } from "./RunButton";
import { RunErrorBanner } from "./RunErrorBanner";
import { RunHistory } from "./RunHistory";
import { SaveStatus } from "./SaveStatus";
import { SecretsManager } from "./SecretsManager";
import { serializeGraph } from "./serialize";
import type { CanvasGraph } from "./types";
import { useCanvasShortcuts } from "./useCanvasShortcuts";
import { Input } from "@/components/ui/Input";

type Props = {
  workflowId: string;
  workflowName: string;
  initialGraph: CanvasGraph;
  collection?: string | null;
};

export function WorkflowEditor({
  workflowId,
  workflowName,
  initialGraph,
  collection,
}: Props) {
  const load = useCanvasStore((s) => s.load);
  const nodes = useCanvasStore((s) => s.nodes);
  const edges = useCanvasStore((s) => s.edges);
  const isDirty = useCanvasStore((s) => s.isDirty);
  const setSaving = useCanvasStore((s) => s.setSaving);
  const markSaved = useCanvasStore((s) => s.markSaved);
  useCanvasShortcuts();
  const [name, setName] = useState(workflowName);
  const [editingName, setEditingName] = useState(false);
  const [isRenaming, startRename] = useTransition();

  // Initialize store from server-loaded data
  useEffect(() => {
    load(workflowId, initialGraph);
  }, [workflowId, initialGraph, load]);

  // Debounced auto-save. Two correctness concerns:
  //  1. Edits arriving while a save is in flight must NOT be lost. We pass the
  //     exact nodes/edges snapshot to markSaved; it only clears isDirty when
  //     the live store still points at the same refs (i.e. nothing was edited
  //     during the save). If a keystroke landed mid-save the refs have moved,
  //     isDirty stays true, and the next effect run picks up the newer state.
  //  2. Closing the tab / following the Back link within the 700ms debounce
  //     window must not drop the pending save. We flush immediately on unmount
  //     and refuse tab close via beforeunload while dirty.
  useEffect(() => {
    if (!isDirty) return;
    const snapshot = { nodes, edges };

    const runSave = async () => {
      setSaving(true);
      try {
        await saveGraph(workflowId, serializeGraph(snapshot.nodes, snapshot.edges));
        markSaved(snapshot);
      } catch (err) {
        console.error("saveGraph failed", err);
        setSaving(false);
      }
    };

    const handle = setTimeout(runSave, 700);
    return () => clearTimeout(handle);
  }, [isDirty, nodes, edges, workflowId, setSaving, markSaved]);

  // Flush on unmount: if a debounced save is pending, fire it synchronously so
  // the user doesn't silently lose work by clicking "Back" within 700ms. The
  // promise is intentionally unawaited — for client-side navigation the page
  // session survives the unmount and the request completes normally.
  useEffect(() => {
    return () => {
      const store = useCanvasStore.getState();
      if (!store.isDirty || !store.workflowId) return;
      const snapshot = { nodes: store.nodes, edges: store.edges };
      void saveGraph(store.workflowId, serializeGraph(snapshot.nodes, snapshot.edges))
        .then(() => useCanvasStore.getState().markSaved(snapshot))
        .catch((err) => console.error("flush saveGraph on unmount failed", err));
    };
  }, []);

  // Tab close / hard navigation: warn the user instead of silently dropping
  // unsaved edits OR abandoning an in-flight run. beforeunload can't await a
  // save, so we prevent the unload and let the user retry once the in-memory
  // save completes (or cancel/finish the run).
  const runStatus = useCanvasStore((s) => s.runStatus);
  const needsUnloadGuard = isDirty || runStatus === "running";
  useEffect(() => {
    if (!needsUnloadGuard) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Legacy browsers still read returnValue; modern browsers ignore the
      // string and show their own generic prompt.
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [needsUnloadGuard]);

  const commitName = () => {
    const trimmed = name.trim();
    const fallback = workflowName.trim() || "Untitled workflow";
    const next = trimmed || fallback;
    setName(next);
    setEditingName(false);
    if (next === workflowName) return;

    startRename(async () => {
      try {
        await renameWorkflow(workflowId, next);
      } catch (err) {
        console.error("renameWorkflow failed", err);
        setName(workflowName);
      }
    });
  };

  const onNameKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commitName();
    } else if (e.key === "Escape") {
      setName(workflowName);
      setEditingName(false);
    }
  };

  return (
    <div className="flex h-screen flex-1 flex-col">
      <header className="flex items-center gap-4 border-b border-border bg-background px-4 py-3">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <ArrowLeft size={14} />
          Back
        </Link>
        <div className="h-4 w-px bg-border" />
        <div className="min-w-0 flex-1">
          {editingName ? (
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={commitName}
              onKeyDown={onNameKeyDown}
              autoFocus
              maxLength={120}
              className="h-8 max-w-md text-sm font-medium"
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditingName(true)}
              className="group inline-flex max-w-full items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-muted"
            >
              <h1 className="truncate text-sm font-medium">{name}</h1>
              {isRenaming ? (
                <Loader2 size={12} className="shrink-0 animate-spin text-muted-foreground" />
              ) : (
                <PencilLine
                  size={12}
                  className="shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
                />
              )}
            </button>
          )}
        </div>
        <span className="ml-auto" />
        <HistoryControls />
        <div className="mx-1 h-4 w-px bg-border" />
        <SaveStatus />
        <SecretsManager workflowId={workflowId} />
        <RunHistory />
        <RunButton />
      </header>
      <RunErrorBanner />
      <ReactFlowProvider>
        <div className="flex flex-1 overflow-hidden">
          <Sidebar collection={collection} />
          <div className="relative flex-1">
            <FlowCanvas />
          </div>
          <Inspector />
        </div>
      </ReactFlowProvider>
    </div>
  );
}
