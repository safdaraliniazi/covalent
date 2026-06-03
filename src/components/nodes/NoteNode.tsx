"use client";

import { memo } from "react";
import type { NodeProps } from "@xyflow/react";
import type { NoteCanvasNode } from "@/components/canvas/types";

function NoteNodeInner({ data }: NodeProps<NoteCanvasNode>) {
  return (
    <div className="max-w-[210px] rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-[11px] leading-relaxed text-amber-900 shadow-sm dark:border-amber-600/40 dark:bg-amber-950/30 dark:text-amber-300">
      {data.content}
    </div>
  );
}

export const NoteNode = memo(NoteNodeInner);
