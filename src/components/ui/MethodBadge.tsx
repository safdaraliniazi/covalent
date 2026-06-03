import { cn } from "@/lib/utils";
import type { HttpNodeData } from "@/components/canvas/types";

const methodStyles: Record<HttpNodeData["method"], string> = {
  GET: "bg-sky-500/15 text-sky-700 ring-sky-500/30",
  POST: "bg-emerald-500/15 text-emerald-700 ring-emerald-500/30",
  PUT: "bg-amber-500/15 text-amber-700 ring-amber-500/30",
  PATCH: "bg-violet-500/15 text-violet-700 ring-violet-500/30",
  DELETE: "bg-rose-500/15 text-rose-700 ring-rose-500/30",
};

export function MethodBadge({
  method,
  className,
}: {
  method: HttpNodeData["method"];
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-wide ring-1 ring-inset",
        methodStyles[method],
        className
      )}
    >
      {method}
    </span>
  );
}

export const METHODS: HttpNodeData["method"][] = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
];
