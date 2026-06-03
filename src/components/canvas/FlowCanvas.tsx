"use client";

import { useCallback, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  useReactFlow,
  type Node,
} from "@xyflow/react";
import { MousePointerClick } from "lucide-react";
import { HttpNode } from "@/components/nodes/HttpNode";
import { NoteNode } from "@/components/nodes/NoteNode";
import { useCanvasStore } from "@/stores/canvasStore";
import { ContextMenu, type ContextMenuState } from "./ContextMenu";

const nodeTypes = { http: HttpNode, note: NoteNode };

export function FlowCanvas() {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const { screenToFlowPosition } = useReactFlow();

  const nodes = useCanvasStore((s) => s.nodes);
  const edges = useCanvasStore((s) => s.edges);
  const isEmpty = nodes.length === 0;
  const onNodesChange = useCanvasStore((s) => s.onNodesChange);
  const onEdgesChange = useCanvasStore((s) => s.onEdgesChange);
  const onConnect = useCanvasStore((s) => s.onConnect);
  const addHttpNode = useCanvasStore((s) => s.addHttpNode);

  const [menu, setMenu] = useState<ContextMenuState | null>(null);

  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  }, []);

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const type = e.dataTransfer.getData("application/covalent-node");
      if (type !== "http") return;
      const position = screenToFlowPosition({
        x: e.clientX,
        y: e.clientY,
      });
      addHttpNode(position);
    },
    [screenToFlowPosition, addHttpNode]
  );

  const onNodeContextMenu = useCallback(
    (e: ReactMouseEvent, node: Node) => {
      e.preventDefault();
      setMenu({ kind: "node", x: e.clientX, y: e.clientY, nodeId: node.id });
    },
    []
  );

  const onPaneContextMenu = useCallback(
    (e: ReactMouseEvent | MouseEvent) => {
      e.preventDefault();
      const flow = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      setMenu({
        kind: "pane",
        x: e.clientX,
        y: e.clientY,
        flowX: flow.x,
        flowY: flow.y,
      });
    },
    [screenToFlowPosition]
  );

  return (
    <div
      ref={wrapperRef}
      className="h-full w-full"
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeContextMenu={onNodeContextMenu}
        onPaneContextMenu={onPaneContextMenu}
        fitView
        fitViewOptions={{ padding: 0.3 }}
        proOptions={{ hideAttribution: true }}
        className="workflow-board bg-muted"
        deleteKeyCode={["Backspace", "Delete"]}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} />
        <Controls
          className="!bg-background !border !border-border !rounded-md !shadow-sm overflow-hidden"
          showInteractive={false}
        />
        <MiniMap
          pannable
          zoomable
          className="!bg-background !border-border !rounded-md overflow-hidden"
          maskColor="rgba(0,0,0,0.05)"
        />
      </ReactFlow>

      {isEmpty && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="flex flex-col items-center gap-2 text-center">
            <MousePointerClick size={28} className="text-muted-foreground/40" strokeWidth={1.5} />
            <p className="text-sm font-medium text-muted-foreground">
              Drag an HTTP Request from the sidebar to begin
            </p>
            <p className="text-xs text-muted-foreground/60">
              Or right-click anywhere on the canvas
            </p>
          </div>
        </div>
      )}

      {menu && <ContextMenu state={menu} onClose={() => setMenu(null)} />}
    </div>
  );
}
